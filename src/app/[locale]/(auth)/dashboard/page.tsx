import { auth, currentUser } from '@clerk/nextjs/server';
import { CalendarRange, Download, Plus, ReceiptText, TrendingUp, Wallet } from 'lucide-react';
import { getFormatter, getTranslations, setRequestLocale } from 'next-intl/server';
import { resolveMemberNames } from '@/features/dashboard/memberNames';
import { CategoryDonut } from '@/features/dashboard/overview/CategoryDonut';
import { RecentTransactions } from '@/features/dashboard/overview/RecentTransactions';
import { SpendingTrend } from '@/features/dashboard/overview/SpendingTrend';
import { StatCard } from '@/features/dashboard/overview/StatCard';
import { getDashboardOverview } from '@/features/expenses/ExpenseQueries';
import { getExpenseTenant } from '@/features/expenses/ExpenseTenant';
import { resolveReceiptUrl } from '@/features/expenses/ReceiptStorage';
import { Link } from '@/libs/I18nNavigation';
import { getI18nPath } from '@/utils/Helpers';

/**
 * Organization (admin) or personal (member) spending overview.
 *
 * Every number on this page comes from `getDashboardOverview()`, which runs
 * SQL aggregates behind the same tenant filter as the expense list. Nothing here
 * is hardcoded and nothing is computed in the browser.
 */
export default async function DashboardIndexPage(props: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await props.params;
  setRequestLocale(locale);

  const t = await getTranslations({ locale, namespace: 'DashboardIndexPage' });
  const format = await getFormatter();

  const [overview, { userId }, user, tenant] = await Promise.all([
    getDashboardOverview(),
    auth(),
    // Display name only: a Clerk outage degrades the greeting instead of
    // 500-ing the page. `auth()` above is deliberately NOT guarded — an
    // identity failure must fail closed, never render as anonymous.
    currentUser().catch(() => null),
    getExpenseTenant(),
  ]);

  // The overview query stores the durable `s3://` reference. The table needs a
  // short-lived presigned GET like the expenses page, otherwise the link
  // renders as a dead `s3://…` URL in the browser.
  const recentExpenses = await Promise.all(
    overview.recentExpenses.map(async expense => ({
      ...expense,
      receiptUrl: expense.receiptUrl
        ? await resolveReceiptUrl(expense.receiptUrl, tenant.organizationId)
        : null,
    })),
  );

  const memberNames = await resolveMemberNames(
    overview.recentExpenses.map(expense => expense.ownerId),
  );

  const money = (value: number) =>
    format.number(value, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const axis = (value: number) => {
    if (value >= 1000) {
      const thousands = value / 1000;

      return `${thousands >= 10 ? Math.round(thousands) : thousands.toFixed(1)}k`;
    }

    return String(Math.round(value));
  };

  const monthLabel = (key: string) => {
    const [year, month] = key.split('-').map(Number);

    return format.dateTime(new Date(year ?? 1970, (month ?? 1) - 1, 1), { month: 'short' });
  };

  const previousMonth = overview.previousMonth;
  const monthDelta = previousMonth > 0
    ? ((overview.thisMonth - previousMonth) / previousMonth) * 100
    : null;

  const name = user?.firstName ?? user?.username ?? '';
  const greeting = name ? t('welcome', { name }) : t('welcome_anonymous');

  // Literal keys per branch: the i18n checker resolves `t('…')` statically, so a
  // computed key would be reported as an unused translation.
  let comparison: string;
  if (monthDelta === null) {
    comparison = t('welcome_no_history');
  } else if (monthDelta >= 0) {
    comparison = t('welcome_change_up', { percent: `${Math.abs(monthDelta).toFixed(1)}%` });
  } else {
    comparison = t('welcome_change_down', { percent: `${Math.abs(monthDelta).toFixed(1)}%` });
  }

  // Keep the donut readable: five biggest categories plus an explicit "Other".
  const topSlices = overview.categories.slice(0, 5);
  const rest = overview.categories.slice(5);
  const categorySlices = [
    ...topSlices,
    ...(rest.length > 0
      ? [{ category: t('other_categories'), total: rest.reduce((sum, item) => sum + item.total, 0) }]
      : []),
  ].map(slice => ({
    label: slice.category,
    value: slice.total,
    formatted: money(slice.total),
  }));

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="
            text-[22px] leading-tight font-semibold tracking-[-0.02em]
          "
          >
            {t('financial_overview')}
          </h1>
          <p className="mt-1 text-[13px] text-muted-foreground">
            {greeting}
            {' '}
            {comparison}
          </p>
          <p className="
            mt-1.5 inline-flex items-center rounded-md bg-white px-2 py-1
            text-[11.5px] font-medium text-muted-foreground ring-1
            ring-[#e7ecf2]
          "
          >
            {overview.isAdmin ? t('scope_admin') : t('scope_member')}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <a
            href={getI18nPath('/dashboard/export', locale)}
            className="
              inline-flex items-center gap-1.5 rounded-lg border
              border-[#e7ecf2] bg-white px-3 py-2 text-[12.5px] font-medium
              text-foreground transition-colors
              hover:bg-[#f7f9fb]
            "
          >
            <Download className="size-4" strokeWidth={1.9} />
            {t('export_csv')}
          </a>
          <Link
            href="/dashboard/expenses"
            className="
              inline-flex items-center gap-1.5 rounded-lg bg-[#101012] px-3 py-2
              text-[12.5px] font-semibold text-white transition-opacity
              hover:opacity-90
            "
          >
            <Plus className="size-4" strokeWidth={2.2} />
            {t('add_expense')}
          </Link>
        </div>
      </header>

      <section className="
        grid gap-4
        sm:grid-cols-2
        xl:grid-cols-4
      "
      >
        <StatCard
          label={t('kpi_total_label')}
          value={money(overview.allTime.total)}
          icon={<Wallet className="size-[18px]" strokeWidth={1.9} />}
          tone="blue"
          footnote={t('kpi_total_hint', { count: overview.allTime.count })}
        />
        <StatCard
          label={t('kpi_month_label')}
          value={money(overview.thisMonth)}
          icon={<CalendarRange className="size-[18px]" strokeWidth={1.9} />}
          tone="teal"
          delta={monthDelta === null ? null : { percent: monthDelta, goodWhen: 'down' }}
          footnote={t('kpi_month_hint')}
        />
        <StatCard
          label={t('kpi_count_label')}
          value={format.number(overview.allTime.count)}
          icon={<ReceiptText className="size-[18px]" strokeWidth={1.9} />}
          tone="amber"
          footnote={t('kpi_count_hint')}
        />
        <StatCard
          label={t('kpi_average_label')}
          value={money(overview.allTime.average)}
          icon={<TrendingUp className="size-[18px]" strokeWidth={1.9} />}
          tone="rose"
          footnote={t('kpi_average_hint')}
        />
      </section>

      <section className="
        grid gap-4
        lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]
      "
      >
        <div className="
          rounded-2xl border border-[#e7ecf2] bg-white p-5
          shadow-[0_1px_2px_rgba(16,24,40,0.04)]
        "
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-[14.5px] font-semibold tracking-[-0.01em]">
                {t('chart_title')}
              </h2>
              <p className="mt-0.5 text-[12px] text-muted-foreground">{t('chart_subtitle')}</p>
            </div>
          </div>

          <div className="mt-4">
            <SpendingTrend
              labels={overview.monthlyTrend.map(point => monthLabel(point.month))}
              values={overview.monthlyTrend.map(point => point.total)}
              formatted={overview.monthlyTrend.map(point => money(point.total))}
              formatAxis={axis}
            />
          </div>
        </div>

        <div className="
          flex h-full flex-col rounded-2xl border border-[#e7ecf2] bg-white p-5
          shadow-[0_1px_2px_rgba(16,24,40,0.04)]
        "
        >
          <div>
            <h2 className="text-[14.5px] font-semibold tracking-[-0.01em]">{t('donut_title')}</h2>
            <p className="mt-0.5 text-[12px] text-muted-foreground">{t('donut_subtitle')}</p>
          </div>

          <div className="flex flex-1 items-center justify-center pt-5">
            <CategoryDonut
              slices={categorySlices}
              totalFormatted={money(overview.allTime.total)}
              totalLabel={t('donut_total')}
              emptyLabel={t('empty_state')}
            />
          </div>
        </div>
      </section>

      <RecentTransactions
        rows={recentExpenses.map(expense => ({
          id: expense.id,
          date: format.dateTime(expense.date, { month: 'short', day: 'numeric' }),
          category: expense.category,
          description: expense.description,
          member: expense.ownerId === userId
            ? t('you')
            : memberNames.get(expense.ownerId) ?? null,
          receiptUrl: expense.receiptUrl,
          amount: money(Number(expense.amount)),
        }))}
        labels={{
          title: t('recent_title'),
          subtitle: overview.isAdmin ? t('recent_subtitle_admin') : t('recent_subtitle_member'),
          viewAll: t('recent_view_all'),
          empty: t('empty_state'),
          emptyCta: t('empty_cta'),
          columns: {
            date: t('column_date'),
            category: t('column_category'),
            description: t('column_description'),
            member: t('column_member'),
            receipt: t('column_receipt'),
            amount: t('column_amount'),
          },
        }}
      />
    </div>
  );
}
