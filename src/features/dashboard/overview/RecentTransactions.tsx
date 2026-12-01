import { FileText } from 'lucide-react';
import { Link } from '@/libs/I18nNavigation';

const DOT_COLORS = ['#3b82f6', '#14b8a6', '#f59e0b', '#8b5cf6', '#f43f5e', '#94a3b8'];

const dotColor = (value: string) => {
  let hash = 0;
  for (const char of value) {
    hash = (hash + char.charCodeAt(0)) % DOT_COLORS.length;
  }

  return DOT_COLORS[hash];
};

const initials = (name: string) =>
  name
    .split(/\s+/)
    .slice(0, 2)
    .map(part => part.charAt(0).toUpperCase())
    .join('');

/**
 * Latest expenses. Server-rendered; every row comes from the tenant-scoped
 * query, and receipt links are already-resolved presigned URLs.
 */
export const RecentTransactions = (props: {
  rows: {
    id: number;
    date: string;
    category: string;
    description: string | null;
    member: string | null;
    receiptUrl: string | null;
    amount: string;
  }[];
  labels: {
    title: string;
    subtitle: string;
    viewAll: string;
    empty: string;
    emptyCta: string;
    columns: {
      date: string;
      category: string;
      description: string;
      member: string;
      receipt: string;
      amount: string;
    };
  };
}) => (
  <section className="
    rounded-2xl border border-[#e7ecf2] bg-white
    shadow-[0_1px_2px_rgba(16,24,40,0.04)]
  "
  >
    <div className="flex items-start justify-between gap-3 px-5 pt-5">
      <div>
        <h2 className="text-[14.5px] font-semibold tracking-[-0.01em]">{props.labels.title}</h2>
        <p className="mt-0.5 text-[12px] text-muted-foreground">{props.labels.subtitle}</p>
      </div>
      <Link
        href="/dashboard/expenses"
        className="
          shrink-0 rounded-lg border border-[#e7ecf2] px-2.5 py-1.5 text-[12px]
          font-medium text-muted-foreground transition-colors
          hover:bg-[#f7f9fb] hover:text-foreground
        "
      >
        {props.labels.viewAll}
      </Link>
    </div>

    {props.rows.length === 0
      ? (
          <div className="flex flex-col items-center gap-2 px-5 py-12 text-center">
            <p className="text-[13px] font-medium text-muted-foreground">{props.labels.empty}</p>
            <Link
              href="/dashboard/expenses"
              className="text-[12.5px] font-semibold text-[#2563eb] hover:underline"
            >
              {props.labels.emptyCta}
            </Link>
          </div>
        )
      : (
          <div className="mt-4 overflow-x-auto px-2 pb-2">
            <table className="w-full min-w-[560px] text-left">
              <thead>
                <tr className="
                  text-[11px] font-medium tracking-[0.02em] text-muted-foreground uppercase
                  [&_th]:px-3 [&_th]:pb-2
                "
                >
                  <th scope="col">{props.labels.columns.date}</th>
                  <th scope="col">{props.labels.columns.category}</th>
                  <th scope="col" className="hidden md:table-cell">{props.labels.columns.description}</th>
                  <th scope="col" className="hidden lg:table-cell">{props.labels.columns.member}</th>
                  <th scope="col" className="hidden sm:table-cell">{props.labels.columns.receipt}</th>
                  <th scope="col" className="text-right">{props.labels.columns.amount}</th>
                </tr>
              </thead>
              <tbody>
                {props.rows.map(row => (
                  <tr
                    key={row.id}
                    className="
                      border-t border-[#f0f4f8] text-[12.5px] transition-colors
                      hover:bg-[#fafcfe]
                      [&_td]:px-3 [&_td]:py-2.5
                    "
                  >
                    <td className="whitespace-nowrap text-muted-foreground tabular-nums">
                      {row.date}
                    </td>
                    <td>
                      <span className="
                        inline-flex items-center gap-1.5 rounded-md border border-[#eef2f7]
                        bg-[#f9fbfd] px-2 py-1 text-[11.5px] font-medium
                      "
                      >
                        <span
                          className="size-1.5 rounded-full"
                          style={{ backgroundColor: dotColor(row.category) }}
                          aria-hidden="true"
                        />
                        {row.category}
                      </span>
                    </td>
                    <td className="hidden max-w-[240px] truncate text-muted-foreground md:table-cell">
                      {row.description ?? '—'}
                    </td>
                    <td className="hidden lg:table-cell">
                      {row.member
                        ? (
                            <span className="flex items-center gap-1.5">
                              <span className="
                                flex size-5 items-center justify-center rounded-full
                                bg-[#eef2f7] text-[9px] font-semibold text-[#475467]
                              "
                              >
                                {initials(row.member)}
                              </span>
                              <span className="max-w-[120px] truncate text-muted-foreground">
                                {row.member}
                              </span>
                            </span>
                          )
                        : <span className="text-muted-foreground/60">—</span>}
                    </td>
                    <td className="hidden sm:table-cell">
                      {row.receiptUrl
                        ? (
                            <a
                              href={row.receiptUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="
                                inline-flex items-center gap-1 rounded-md px-1.5 py-1
                                text-[11.5px] font-medium text-[#2563eb] hover:bg-[#eff5ff]
                              "
                            >
                              <FileText className="size-3.5" />
                              View
                            </a>
                          )
                        : <span className="text-muted-foreground/60">—</span>}
                    </td>
                    <td className="text-right font-semibold whitespace-nowrap tabular-nums">
                      {row.amount}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
  </section>
);
