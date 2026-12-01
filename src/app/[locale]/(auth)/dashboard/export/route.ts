import { getOrganizationExpenses } from '@/features/expenses/ExpenseQueries';

export const dynamic = 'force-dynamic';

/**
 * Escapes one CSV field and neutralises spreadsheet formula injection.
 *
 * A description beginning with `=`, `+`, `-` or `@` is executed as a formula by
 * Excel and Sheets, so those values are prefixed with a single quote.
 */
const escapeField = (value: unknown) => {
  const text = value === null || value === undefined ? '' : String(value);
  const guarded = /^[=+\-@]/.test(text) ? `'${text}` : text;

  return /[",\n\r]/.test(guarded) ? `"${guarded.replace(/"/g, '""')}"` : guarded;
};

/**
 * Downloads the expenses the caller is allowed to see as CSV.
 *
 * It reuses `getOrganizationExpenses()`, so the file is scoped by the same
 * tenant filter as the UI: an admin exports the organization, a member exports
 * only their own rows.
 */
export async function GET() {
  const rows = await getOrganizationExpenses();

  const lines = [
    ['Date', 'Category', 'Description', 'Owner', 'Amount', 'Receipt'].join(','),
    ...rows.map(row => [
      row.date.toISOString().slice(0, 10),
      row.category,
      row.description ?? '',
      row.ownerId,
      row.amount,
      row.receiptUrl ?? '',
    ].map(escapeField).join(',')),
  ];

  // The BOM keeps Excel from mangling accented descriptions.
  return new Response(`\uFEFF${lines.join('\n')}\n`, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="expensehub-expenses-${new Date().toISOString().slice(0, 10)}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
}
