import type { ExpenseTenant } from './ExpenseTenant';
import type { CreateExpenseInput } from './ExpenseValidation';
import { and, desc, eq, gte, ilike, lt, or, sql } from 'drizzle-orm';
import { db } from '@/libs/DB';
import { expenseSchema } from '@/models/Schema';
import { getExpenseTenant } from './ExpenseTenant';

/**
 * Builds the row filter for what the caller is allowed to see.
 *
 * Every tenant is limited to its own organization. On top of that, admins see
 * all of the organization's expenses while members only see the ones they
 * created themselves.
 * @param tenant The session-derived tenant from `getExpenseTenant()`.
 * @returns The Drizzle `where` condition.
 */
const visibleExpenses = (tenant: ExpenseTenant) =>
  tenant.isAdmin
    ? eq(expenseSchema.organizationId, tenant.organizationId)
    : and(
        eq(expenseSchema.organizationId, tenant.organizationId),
        eq(expenseSchema.ownerId, tenant.userId),
      );

/**
 * Lists the expenses visible to the caller, newest first.
 *
 * The `organizationId` filter comes from the Clerk session, so this query can
 * never return rows belonging to another tenant.
 * @param options Optional free-text filter and row limit.
 * @returns The organization's expenses for admins, the caller's own for members.
 */
export const getOrganizationExpenses = async (options?: {
  search?: string;
  limit?: number;
}) => {
  const tenant = await getExpenseTenant();
  const search = options?.search?.trim();

  const filters = [visibleExpenses(tenant)];

  if (search) {
    const pattern = `%${search}%`;
    const match = or(
      ilike(expenseSchema.description, pattern),
      ilike(expenseSchema.category, pattern),
    );

    if (match) {
      filters.push(match);
    }
  }

  const query = db
    .select()
    .from(expenseSchema)
    .where(and(...filters))
    .orderBy(desc(expenseSchema.date), desc(expenseSchema.id));

  return options?.limit ? query.limit(options.limit) : query;
};

/**
 * Deletes one expense of the caller's organization. Admins only.
 *
 * The row is matched on both `id` and `organizationId`, so guessing another
 * organization's expense id deletes nothing (no IDOR).
 * @param id The expense id submitted by the client.
 * @returns Whether a row was deleted.
 * @throws When the caller is not an admin of the active organization.
 */
export const deleteOrganizationExpense = async (id: number) => {
  const { organizationId, isAdmin } = await getExpenseTenant();

  if (!isAdmin) {
    throw new Error('Forbidden: only organization admins can delete expenses.');
  }

  const deleted = await db
    .delete(expenseSchema)
    .where(
      and(
        eq(expenseSchema.id, id),
        eq(expenseSchema.organizationId, organizationId),
      ),
    )
    .returning({ id: expenseSchema.id });

  return deleted.length > 0;
};

/**
 * Inserts an expense for the caller's organization.
 * @param input The validated, user-supplied fields of the expense.
 * @returns The created expense row.
 */
export const insertOrganizationExpense = async (
  input: CreateExpenseInput & { receiptUrl?: string },
) => {
  const { organizationId, userId } = await getExpenseTenant();

  const [expense] = await db
    .insert(expenseSchema)
    .values({
      // Session-derived, not part of `input`.
      organizationId,
      ownerId: userId,
      amount: input.amount,
      category: input.category,
      description: input.description,
      receiptUrl: input.receiptUrl,
      date: new Date(input.date),
    })
    .returning();

  return expense;
};

type ExpenseCategoryTotal = {
  category: string;
  amount: number;
};

export type ExpenseMonthSummary = {
  totalAmount: number;
  count: number;
  byCategory: ExpenseCategoryTotal[];
};

/**
 * Summarizes the expenses visible to the caller for the current calendar month.
 *
 * Scoped the same way as `getOrganizationExpenses`: the `organizationId`
 * filter comes from the Clerk session, so the aggregate can never mix in
 * another tenant's data, and members only see their own spending.
 * @returns The current month's total amount, expense count, and per-category totals.
 */
export const getOrganizationExpenseSummary = async (): Promise<ExpenseMonthSummary> => {
  const tenant = await getExpenseTenant();

  const now = new Date();
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const startOfNextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1);

  const monthExpenses = await db
    .select()
    .from(expenseSchema)
    .where(
      and(
        visibleExpenses(tenant),
        gte(expenseSchema.date, startOfMonth),
        lt(expenseSchema.date, startOfNextMonth),
      ),
    );

  const totalsByCategory = new Map<string, number>();
  let totalAmount = 0;

  for (const expense of monthExpenses) {
    const amount = Number(expense.amount);
    totalAmount += amount;
    totalsByCategory.set(
      expense.category,
      (totalsByCategory.get(expense.category) ?? 0) + amount,
    );
  }

  const byCategory = [...totalsByCategory.entries()]
    .map(([category, amount]) => ({ category, amount }))
    .sort((a, b) => b.amount - a.amount);

  return {
    totalAmount,
    count: monthExpenses.length,
    byCategory,
  };
};

/**
 * Everything the dashboard renders, computed by the database rather than by
 * pulling every row into the server process.
 *
 * Scoping is identical to the list queries above: admins aggregate the whole
 * organization, members aggregate only their own rows. Because every statement
 * carries `visibleExpenses(tenant)`, a member's totals can never include a
 * colleague's spending.
 */
export type DashboardOverview = {
  isAdmin: boolean;
  allTime: {
    total: number;
    count: number;
    average: number;
  };
  thisMonth: number;
  previousMonth: number;
  monthlyTrend: {
    /** `YYYY-MM`, formatted for display by the caller. */
    month: string;
    total: number;
  }[];
  categories: {
    category: string;
    total: number;
  }[];
  recentExpenses: {
    id: number;
    description: string | null;
    category: string;
    amount: string;
    date: Date;
    ownerId: string;
    receiptUrl: string | null;
  }[];
  /** Rows created in the last seven days, used for the notification badge. */
  recentCount: number;
};

/**
 * Reads the dashboard aggregates for the caller's tenant.
 * @returns Totals, a six-month trend, category split, recent rows and a recent count.
 */
export const getDashboardOverview = async (): Promise<DashboardOverview> => {
  const tenant = await getExpenseTenant();
  const scope = visibleExpenses(tenant);

  const now = new Date();
  const startOfTrend = new Date(now.getFullYear(), now.getMonth() - 5, 1);
  const sinceLastWeek = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

  const [totalsRow] = await db
    .select({
      total: sql<number>`coalesce(sum(${expenseSchema.amount}), 0)::float8`,
      count: sql<number>`count(*)::int`,
      average: sql<number>`coalesce(avg(${expenseSchema.amount}), 0)::float8`,
    })
    .from(expenseSchema)
    .where(scope);

  const monthRows = await db
    .select({
      month: sql<string>`to_char(date_trunc('month', ${expenseSchema.date}), 'YYYY-MM')`,
      total: sql<number>`coalesce(sum(${expenseSchema.amount}), 0)::float8`,
    })
    .from(expenseSchema)
    .where(and(scope, gte(expenseSchema.date, startOfTrend)))
    .groupBy(sql`date_trunc('month', ${expenseSchema.date})`)
    .orderBy(sql`date_trunc('month', ${expenseSchema.date})`);

  const categoryRows = await db
    .select({
      category: expenseSchema.category,
      total: sql<number>`coalesce(sum(${expenseSchema.amount}), 0)::float8`,
    })
    .from(expenseSchema)
    .where(scope)
    .groupBy(expenseSchema.category)
    .orderBy(sql`coalesce(sum(${expenseSchema.amount}), 0) desc`);

  const recentExpenses = await db
    .select({
      id: expenseSchema.id,
      description: expenseSchema.description,
      category: expenseSchema.category,
      amount: expenseSchema.amount,
      date: expenseSchema.date,
      ownerId: expenseSchema.ownerId,
      receiptUrl: expenseSchema.receiptUrl,
    })
    .from(expenseSchema)
    .where(scope)
    .orderBy(desc(expenseSchema.date), desc(expenseSchema.id))
    .limit(6);

  const [recentRow] = await db
    .select({ value: sql<number>`count(*)::int` })
    .from(expenseSchema)
    .where(and(scope, gte(expenseSchema.date, sinceLastWeek)));

  // SQL only returns months that have rows; the chart needs the gaps as zero.
  const totalsByMonth = new Map(monthRows.map(row => [row.month, Number(row.total)]));
  const monthlyTrend = Array.from({ length: 6 }, (_, index) => {
    const month = new Date(now.getFullYear(), now.getMonth() - 5 + index, 1);
    const key = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, '0')}`;

    return { month: key, total: totalsByMonth.get(key) ?? 0 };
  });

  return {
    isAdmin: tenant.isAdmin,
    allTime: {
      total: Number(totalsRow?.total ?? 0),
      count: Number(totalsRow?.count ?? 0),
      average: Number(totalsRow?.average ?? 0),
    },
    thisMonth: monthlyTrend.at(-1)?.total ?? 0,
    previousMonth: monthlyTrend.at(-2)?.total ?? 0,
    monthlyTrend,
    categories: categoryRows.map(row => ({
      category: row.category,
      total: Number(row.total),
    })),
    recentExpenses,
    recentCount: Number(recentRow?.value ?? 0),
  };
};

/**
 * Counts rows created in the last `days` days for the caller's tenant.
 *
 * Used by the top bar badge, so it stays a single indexed count rather than
 * loading rows.
 * @param days Look-back window in days.
 * @returns The number of visible expenses inside the window.
 */
export const getRecentExpenseCount = async (days = 7): Promise<number> => {
  const tenant = await getExpenseTenant();
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

  const [row] = await db
    .select({ value: sql<number>`count(*)::int` })
    .from(expenseSchema)
    .where(and(visibleExpenses(tenant), gte(expenseSchema.date, since)));

  return Number(row?.value ?? 0);
};
