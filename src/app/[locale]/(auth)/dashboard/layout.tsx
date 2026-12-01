import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { DashboardSidebar } from '@/features/dashboard/DashboardSidebar';
import { DashboardTopbar } from '@/features/dashboard/DashboardTopbar';
import { SidebarNav } from '@/features/dashboard/SidebarNav';
import { getRecentExpenseCount } from '@/features/expenses/ExpenseQueries';

type DashboardLayoutProps = {
  params: Promise<{ locale: string }>;
  children: React.ReactNode;
};

export async function generateMetadata(props: DashboardLayoutProps): Promise<Metadata> {
  const { locale } = await props.params;
  const t = await getTranslations({
    locale,
    namespace: 'DashboardLayout',
  });

  return {
    title: t('meta_title'),
    description: t('meta_description'),
  };
}

export default async function DashboardLayout(props: DashboardLayoutProps) {
  const { locale } = await props.params;
  setRequestLocale(locale);

  const t = await getTranslations({
    locale,
    namespace: 'DashboardLayout',
  });

  const recentCount = await getRecentExpenseCount();

  const items = [
    { href: '/dashboard', label: t('home'), icon: 'dashboard' as const },
    { href: '/dashboard/expenses', label: t('expenses'), icon: 'expenses' as const },
    {
      href: '/dashboard/organization-profile/organization-members',
      label: t('members'),
      icon: 'members' as const,
    },
    {
      href: '/dashboard/organization-profile',
      label: t('settings'),
      icon: 'settings' as const,
    },
  ];

  return (
    // The reference dashboard is set in Inter; the landing keeps Bricolage.
    <div
      className="flex min-h-screen bg-[#f6f8fb]"
      style={{ fontFamily: 'Inter, var(--font-sans)' }}
    >
      <DashboardSidebar locale={locale} />

      <div className="flex min-w-0 flex-1 flex-col">
        <DashboardTopbar locale={locale} recentCount={recentCount} />

        <div className="
          border-b border-[#e7ecf2] bg-white/70 px-2 py-1.5
          lg:hidden
        "
        >
          <SidebarNav items={items} variant="mobile" />
        </div>

        <main className="
          mx-auto w-full max-w-[1240px] flex-1 px-4 py-6
          lg:px-8
        "
        >
          {props.children}
        </main>
      </div>
    </div>
  );
}

export const dynamic = 'force-dynamic';
