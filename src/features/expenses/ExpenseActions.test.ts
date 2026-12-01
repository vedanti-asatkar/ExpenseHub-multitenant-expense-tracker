/**
 * Tenant-isolation evidence for the ExpenseHub write path.
 *
 * The project's central claim is that an organization's data can only be
 * written by, and deleted for, that same organization — and that a caller can
 * never choose the tenant, even by crafting extra form fields. This suite is
 * the executable evidence for that claim on the server actions: it drives the
 * production `createExpenseAction` / `deleteExpenseAction` with real `FormData`
 * against a real in-memory PostgreSQL (PGlite) built from the production
 * migrations. If the actions ever trusted a submitted `organizationId` /
 * `ownerId`, or the delete stopped scoping by organization, these tests fail.
 */
import type { PgliteDatabase } from 'drizzle-orm/pglite';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as schema from '@/models/Schema';
import { ORG_ROLE } from '@/types/Auth';
import { createExpenseAction, deleteExpenseAction } from './ExpenseActions';

const ORGANIZATION_A = 'org_alpha';
const ORGANIZATION_B = 'org_beta';
const ADMIN_A = 'user_admin_a';
const MEMBER_A = 'user_member_a';
const ADMIN_B = 'user_admin_b';

// Mutable holders read lazily by the mocked modules, so each test decides which
// tenant is signed in and what the receipt upload does.
const actionState = vi.hoisted(() => ({
  db: undefined as unknown,
  auth: {
    userId: null as string | null,
    orgId: null as string | null,
    orgRole: null as string | null,
  },
  saveReceipt: vi.fn(),
  revalidatePath: vi.fn(),
  loggerError: vi.fn(),
}));

vi.mock('@/libs/DB', () => ({
  get db() {
    return actionState.db;
  },
}));

vi.mock('@clerk/nextjs/server', () => ({
  auth: async () => actionState.auth,
}));

vi.mock('next/cache', () => ({
  revalidatePath: actionState.revalidatePath,
}));

vi.mock('@/libs/Logger', () => ({
  logger: { error: actionState.loggerError },
}));

vi.mock('./ReceiptStorage', () => ({
  saveReceipt: actionState.saveReceipt,
}));

const today = new Date();
const toDateInput = (date: Date) => date.toISOString().slice(0, 10);
const validDate = toDateInput(
  new Date(today.getFullYear(), today.getMonth(), 15, 12, 0, 0, 0),
);

let client: PGlite;
let testDb: PgliteDatabase<typeof schema>;

const applyMigrations = async (database: PGlite) => {
  const migrationsDirectory = path.join(process.cwd(), 'migrations');
  const files = readdirSync(migrationsDirectory)
    .filter(file => file.endsWith('.sql'))
    .sort();

  for (const file of files) {
    const sql = readFileSync(path.join(migrationsDirectory, file), 'utf8');

    for (const statement of sql.split('--> statement-breakpoint')) {
      if (statement.trim()) {
        await database.exec(statement);
      }
    }
  }
};

const signInAs = (userId: string, orgId: string, orgRole: string) => {
  actionState.auth.userId = userId;
  actionState.auth.orgId = orgId;
  actionState.auth.orgRole = orgRole;
};

const signInAsAdminA = () =>
  signInAs(ADMIN_A, ORGANIZATION_A, ORG_ROLE.ADMIN);

const signInAsMemberA = () =>
  signInAs(MEMBER_A, ORGANIZATION_A, ORG_ROLE.MEMBER);

const buildFormData = (fields: Record<string, string | File>) => {
  const formData = new FormData();

  for (const [name, value] of Object.entries(fields)) {
    formData.set(name, value);
  }

  return formData;
};

const validFields = () => ({
  amount: '42.50',
  category: 'Travel',
  description: 'taxi',
  date: validDate,
});

const listStoredExpenses = () =>
  testDb.select().from(schema.expenseSchema);

const insertExpense = async (row: {
  organizationId: string;
  ownerId: string;
  amount: string;
  category: string;
  description: string;
  date: Date;
}) => {
  const [created] = await testDb
    .insert(schema.expenseSchema)
    .values(row)
    .returning({ id: schema.expenseSchema.id });

  if (!created) {
    throw new Error('Failed to seed an expense row.');
  }

  return created;
};

beforeAll(async () => {
  client = new PGlite();
  await applyMigrations(client);
  testDb = drizzle(client, { schema });
  actionState.db = testDb;
});

beforeEach(async () => {
  await testDb.delete(schema.expenseSchema);
  actionState.saveReceipt.mockReset();
  actionState.saveReceipt.mockResolvedValue(
    's3://receipts-bucket/receipts/org_alpha/receipt.png',
  );
  actionState.revalidatePath.mockReset();
  actionState.loggerError.mockReset();
});

afterAll(async () => {
  await client.close();
});

describe('createExpenseAction', () => {
  it('inserts a row scoped to the session organization and reports success', async () => {
    signInAsAdminA();

    const result = await createExpenseAction(
      { status: 'idle' },
      buildFormData(validFields()),
    );

    expect(result).toEqual({ status: 'success' });

    const stored = await listStoredExpenses();

    expect(stored).toHaveLength(1);
    expect(stored[0]?.organizationId).toBe(ORGANIZATION_A);
    expect(stored[0]?.ownerId).toBe(ADMIN_A);
    expect(stored[0]?.amount).toBe('42.50');
    expect(stored[0]?.category).toBe('Travel');
    expect(stored[0]?.description).toBe('taxi');
    expect(actionState.revalidatePath).toHaveBeenCalledWith('/dashboard/expenses');
  });

  it('ignores hostile organizationId and ownerId form fields', async () => {
    signInAsMemberA();

    const result = await createExpenseAction(
      { status: 'idle' },
      buildFormData({
        ...validFields(),
        organizationId: ORGANIZATION_B,
        ownerId: ADMIN_B,
      }),
    );

    expect(result).toEqual({ status: 'success' });

    const stored = await listStoredExpenses();

    expect(stored).toHaveLength(1);
    expect(stored[0]?.organizationId).toBe(ORGANIZATION_A);
    expect(stored[0]?.ownerId).toBe(MEMBER_A);
  });

  it.each(['12.345', 'abc'])(
    'rejects the invalid amount %s and inserts nothing',
    async (amount) => {
      signInAsAdminA();

      const result = await createExpenseAction(
        { status: 'idle' },
        buildFormData({ ...validFields(), amount }),
      );

      expect(result).toEqual({ status: 'error' });
      expect(await listStoredExpenses()).toHaveLength(0);
      expect(actionState.revalidatePath).not.toHaveBeenCalled();
    },
  );

  it('saves the receipt under the session organization and persists the returned reference', async () => {
    signInAsMemberA();
    const receipt = new File([new Uint8Array([1, 2, 3])], 'receipt.png', {
      type: 'image/png',
    });

    const result = await createExpenseAction(
      { status: 'idle' },
      buildFormData({ ...validFields(), receipt }),
    );

    expect(result).toEqual({ status: 'success' });
    expect(actionState.saveReceipt).toHaveBeenCalledTimes(1);
    expect(actionState.saveReceipt).toHaveBeenCalledWith(receipt, ORGANIZATION_A);

    const stored = await listStoredExpenses();

    expect(stored).toHaveLength(1);
    expect(stored[0]?.receiptUrl).toBe(
      's3://receipts-bucket/receipts/org_alpha/receipt.png',
    );
  });

  it('reports an error and inserts nothing when the receipt upload fails', async () => {
    signInAsAdminA();
    actionState.saveReceipt.mockRejectedValue(
      new Error('Receipts must be a JPG, PNG, or WebP image.'),
    );
    const receipt = new File([new Uint8Array([1, 2, 3])], 'receipt.pdf', {
      type: 'application/pdf',
    });

    const result = await createExpenseAction(
      { status: 'idle' },
      buildFormData({ ...validFields(), receipt }),
    );

    expect(result).toEqual({ status: 'error' });
    expect(await listStoredExpenses()).toHaveLength(0);
    expect(actionState.loggerError).toHaveBeenCalledTimes(1);
    expect(actionState.revalidatePath).not.toHaveBeenCalled();
  });
});

describe('deleteExpenseAction', () => {
  it('performs no deletion when a member submits a delete', async () => {
    signInAsMemberA();
    const target = await insertExpense({
      organizationId: ORGANIZATION_A,
      ownerId: MEMBER_A,
      amount: '10.00',
      category: 'Travel',
      description: 'member own row',
      date: new Date(),
    });

    await deleteExpenseAction(buildFormData({ id: String(target.id) }));

    const stored = await listStoredExpenses();

    expect(stored).toHaveLength(1);
    expect(stored[0]?.id).toBe(target.id);
    expect(actionState.loggerError).toHaveBeenCalledTimes(1);
    expect(actionState.revalidatePath).not.toHaveBeenCalled();
  });

  it('lets an admin delete the target row', async () => {
    signInAsAdminA();
    const target = await insertExpense({
      organizationId: ORGANIZATION_A,
      ownerId: ADMIN_A,
      amount: '10.00',
      category: 'Travel',
      description: 'target row',
      date: new Date(),
    });

    await deleteExpenseAction(buildFormData({ id: String(target.id) }));

    const stored = await listStoredExpenses();

    expect(stored).toHaveLength(0);
    expect(actionState.revalidatePath).toHaveBeenCalledWith('/dashboard/expenses');
    expect(actionState.revalidatePath).toHaveBeenCalledWith('/dashboard');
  });

  it('deletes nothing when an admin submits another organization row id', async () => {
    signInAsAdminA();
    const foreignRow = await insertExpense({
      organizationId: ORGANIZATION_B,
      ownerId: ADMIN_B,
      amount: '10.00',
      category: 'Travel',
      description: 'foreign row',
      date: new Date(),
    });

    await deleteExpenseAction(buildFormData({ id: String(foreignRow.id) }));

    const stillStored = await testDb
      .select({ id: schema.expenseSchema.id })
      .from(schema.expenseSchema)
      .where(eq(schema.expenseSchema.id, foreignRow.id));

    expect(stillStored).toHaveLength(1);
  });
});
