/**
 * Tenant-isolation evidence for ExpenseHub.
 *
 * The central claim of this project is that one Clerk organization can never
 * read, delete or aggregate another organization's expenses, and that a member
 * of an organization only sees the rows they created themselves. This suite is
 * the executable evidence for that claim: it runs the production query module
 * against a real in-memory PostgreSQL (PGlite) built from the production
 * migrations, so what is proven is the SQL `WHERE` clauses — not that a mock
 * was called. If `visibleExpenses()` lost its `organizationId` predicate, or if
 * the by-id delete stopped filtering on `organizationId`, the isolation tests
 * below would fail.
 */
import type { PgliteDatabase } from 'drizzle-orm/pglite';
import type { CreateExpenseInput } from './ExpenseValidation';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as schema from '@/models/Schema';
import { ORG_ROLE } from '@/types/Auth';
import {
  deleteOrganizationExpense,
  getOrganizationExpenses,
  getOrganizationExpenseSummary,
  insertOrganizationExpense,
} from './ExpenseQueries';

const ORGANIZATION_A = 'org_alpha';
const ORGANIZATION_B = 'org_beta';
const ADMIN_A = 'user_admin_a';
const MEMBER_A = 'user_member_a';
const ADMIN_B = 'user_admin_b';

// `db` is read lazily through these getters: the real module is replaced by the
// test database only once `beforeAll` has created it, while the query module
// under test is still the production one.
const tenantState = vi.hoisted(() => ({
  db: undefined as unknown,
  auth: {
    userId: null as string | null,
    orgId: null as string | null,
    orgRole: null as string | null,
  },
}));

vi.mock('@/libs/DB', () => ({
  get db() {
    return tenantState.db;
  },
}));

vi.mock('@clerk/nextjs/server', () => ({
  auth: async () => tenantState.auth,
}));

const today = new Date();
const currentMonthDay = (day: number) =>
  new Date(today.getFullYear(), today.getMonth(), day, 12, 0, 0, 0);
const previousMonthDay = (day: number) =>
  new Date(today.getFullYear(), today.getMonth() - 1, day, 12, 0, 0, 0);

const toDateInput = (date: Date) => date.toISOString().slice(0, 10);

type Fixture = {
  organizationId: string;
  ownerId: string;
  amount: string;
  category: string;
  description: string;
  date: Date;
};

// Six rows across two tenants. The intentionally awkward ones are the last two:
// `b-member-cross-org` is owned by a member of org A but belongs to org B, and
// `a-admin-travel-previous` is a large org A row in the previous month, so an
// aggregation that forgets either the tenant or the month window is visible in
// the numbers rather than only in a boolean.
const fixtures: Fixture[] = [
  {
    organizationId: ORGANIZATION_A,
    ownerId: ADMIN_A,
    amount: '10.25',
    category: 'Travel',
    description: 'a-admin-travel-current',
    date: currentMonthDay(5),
  },
  {
    organizationId: ORGANIZATION_A,
    ownerId: ADMIN_A,
    amount: '20.50',
    category: 'Meals',
    description: 'a-admin-meals-current',
    date: currentMonthDay(10),
  },
  {
    organizationId: ORGANIZATION_A,
    ownerId: MEMBER_A,
    amount: '30.75',
    category: 'Travel',
    description: 'a-member-travel-current',
    date: currentMonthDay(15),
  },
  {
    organizationId: ORGANIZATION_A,
    ownerId: ADMIN_A,
    amount: '999.00',
    category: 'Travel',
    description: 'a-admin-travel-previous',
    date: previousMonthDay(15),
  },
  {
    organizationId: ORGANIZATION_B,
    ownerId: ADMIN_B,
    amount: '50.00',
    category: 'Travel',
    description: 'b-admin-travel-current',
    date: currentMonthDay(5),
  },
  {
    organizationId: ORGANIZATION_B,
    ownerId: MEMBER_A,
    amount: '70.00',
    category: 'Meals',
    description: 'b-member-cross-org',
    date: currentMonthDay(12),
  },
];

let client: PGlite;
let testDb: PgliteDatabase<typeof schema>;
let seeded: {
  id: number;
  organizationId: string;
  ownerId: string;
  description: string | null;
}[];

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
  tenantState.auth.userId = userId;
  tenantState.auth.orgId = orgId;
  tenantState.auth.orgRole = orgRole;
};

const signInAsAdminA = () =>
  signInAs(ADMIN_A, ORGANIZATION_A, ORG_ROLE.ADMIN);

const signInAsMemberA = () =>
  signInAs(MEMBER_A, ORGANIZATION_A, ORG_ROLE.MEMBER);

const rowWithDescription = (description: string) => {
  const row = seeded.find(candidate => candidate.description === description);

  if (!row) {
    throw new Error(`Fixture "${description}" was not seeded.`);
  }

  return row;
};

const countStoredRows = async () => {
  const rows = await testDb.select({ id: schema.expenseSchema.id }).from(schema.expenseSchema);

  return rows.length;
};

beforeAll(async () => {
  client = new PGlite();
  await applyMigrations(client);
  testDb = drizzle(client, { schema });
  tenantState.db = testDb;
});

beforeEach(async () => {
  await testDb.delete(schema.expenseSchema);
  seeded = await testDb
    .insert(schema.expenseSchema)
    .values(fixtures)
    .returning({
      id: schema.expenseSchema.id,
      organizationId: schema.expenseSchema.organizationId,
      ownerId: schema.expenseSchema.ownerId,
      description: schema.expenseSchema.description,
    });
});

afterAll(async () => {
  await client.close();
});

describe('getOrganizationExpenses', () => {
  it('returns every row of the admin own organization and no row of another organization', async () => {
    signInAsAdminA();

    const expenses = await getOrganizationExpenses();

    expect(expenses).toHaveLength(4);
    expect(expenses.every(expense => expense.organizationId === ORGANIZATION_A)).toBe(true);
    expect(expenses.map(expense => expense.organizationId)).not.toContain(ORGANIZATION_B);
    expect(expenses.map(expense => expense.description)).toEqual([
      'a-member-travel-current',
      'a-admin-meals-current',
      'a-admin-travel-current',
      'a-admin-travel-previous',
    ]);
  });

  it('returns only the member own rows, not the admin rows and not another organization rows', async () => {
    signInAsMemberA();

    const expenses = await getOrganizationExpenses();

    expect(expenses).toHaveLength(1);
    expect(expenses.map(expense => expense.description)).toEqual([
      'a-member-travel-current',
    ]);
    expect(expenses.every(expense => expense.ownerId === MEMBER_A)).toBe(true);
    expect(expenses.every(expense => expense.organizationId === ORGANIZATION_A)).toBe(true);
  });
});

describe('deleteOrganizationExpense', () => {
  it('lets an admin delete a row of their own organization and removes exactly that row', async () => {
    signInAsAdminA();
    const target = rowWithDescription('a-admin-meals-current');
    const rowsBefore = await countStoredRows();

    const deleted = await deleteOrganizationExpense(target.id);

    expect(deleted).toBe(true);

    const remaining = await testDb
      .select({ id: schema.expenseSchema.id })
      .from(schema.expenseSchema);

    expect(remaining).toHaveLength(rowsBefore - 1);
    expect(remaining.map(row => row.id)).not.toContain(target.id);
    expect(remaining.map(row => row.id)).toContain(
      rowWithDescription('a-member-travel-current').id,
    );
    expect(remaining.map(row => row.id)).toContain(
      rowWithDescription('b-admin-travel-current').id,
    );
  });

  it('deletes nothing and returns false when an admin targets another organization row id', async () => {
    signInAsAdminA();
    const foreignRow = rowWithDescription('b-admin-travel-current');

    const deleted = await deleteOrganizationExpense(foreignRow.id);

    expect(deleted).toBe(false);

    const stillStored = await testDb
      .select({ id: schema.expenseSchema.id })
      .from(schema.expenseSchema)
      .where(eq(schema.expenseSchema.id, foreignRow.id));

    expect(stillStored).toHaveLength(1);
  });

  it('throws Forbidden for a member even when the row is their own', async () => {
    signInAsMemberA();
    const ownRow = rowWithDescription('a-member-travel-current');

    await expect(deleteOrganizationExpense(ownRow.id)).rejects.toThrow('Forbidden');

    const stillStored = await testDb
      .select({ id: schema.expenseSchema.id })
      .from(schema.expenseSchema)
      .where(eq(schema.expenseSchema.id, ownRow.id));

    expect(stillStored).toHaveLength(1);
  });
});

describe('insertOrganizationExpense', () => {
  it('stores the session organization and user even when the input carries organizationId and ownerId', async () => {
    signInAsMemberA();

    // Mass assignment attempt: a caller that spreads unvalidated form data into
    // the query input. The query must ignore these two fields entirely.
    const hostileInput = {
      amount: '12.25',
      category: 'Travel',
      description: 'mass-assignment-attempt',
      date: toDateInput(currentMonthDay(5)),
      organizationId: ORGANIZATION_B,
      ownerId: ADMIN_B,
    } as unknown as CreateExpenseInput;

    const created = await insertOrganizationExpense(hostileInput);

    if (!created) {
      throw new Error('insertOrganizationExpense returned no row.');
    }

    const [stored] = await testDb
      .select()
      .from(schema.expenseSchema)
      .where(eq(schema.expenseSchema.id, created.id));

    if (!stored) {
      throw new Error('The inserted expense was not found.');
    }

    expect(stored.organizationId).toBe(ORGANIZATION_A);
    expect(stored.ownerId).toBe(MEMBER_A);
    expect(stored.amount).toBe('12.25');
    expect(stored.category).toBe('Travel');
  });
});

describe('getOrganizationExpenseSummary', () => {
  it('totals every current-month row of the admin organization only', async () => {
    signInAsAdminA();

    const summary = await getOrganizationExpenseSummary();

    // 10.25 + 20.50 + 30.75 from org A's current month. Org B's rows (50.00,
    // 70.00) and the previous month's 999.00 row must not contribute.
    expect(summary.totalAmount).toBe(61.5);
    expect(summary.count).toBe(3);
    expect(summary.byCategory).toEqual([
      { category: 'Travel', amount: 41 },
      { category: 'Meals', amount: 20.5 },
    ]);
  });

  it('totals only the member own current-month rows', async () => {
    signInAsMemberA();

    const summary = await getOrganizationExpenseSummary();

    // The member owns one org A row (30.75) and one org B row (70.00); only the
    // first is visible, so the tenant filter has to be applied here too.
    expect(summary.totalAmount).toBe(30.75);
    expect(summary.count).toBe(1);
    expect(summary.byCategory).toEqual([{ category: 'Travel', amount: 30.75 }]);
  });

  it('excludes a row dated in the previous month', async () => {
    signInAsAdminA();

    const summary = await getOrganizationExpenseSummary();
    const storedOrgARows = await testDb
      .select({ id: schema.expenseSchema.id })
      .from(schema.expenseSchema)
      .where(eq(schema.expenseSchema.organizationId, ORGANIZATION_A));

    expect(storedOrgARows).toHaveLength(4);
    expect(summary.count).toBe(3);
    expect(summary.totalAmount).toBe(61.5);
  });
});
