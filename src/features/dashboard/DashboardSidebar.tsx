import { ArrowUpRight } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { Link } from '@/libs/I18nNavigation';
import { BrandMark } from './BrandMark';
import { SidebarNav } from './SidebarNav';

/**
 * The dark navigation rail. Hidden below `lg`, where the top bar carries the
 * same destinations as a horizontal strip.
 */
export const DashboardSidebar = async (props: { locale: string }) => {
  const t = await getTranslations({ locale: props.locale, namespace: 'DashboardLayout' });

  return (
    <aside className="
      sticky top-0 hidden h-screen w-[236px] shrink-0 flex-col justify-between
      bg-[#0b0b0d] px-3.5 py-5
      lg:flex
    "
    >
      <div>
        <Link
          href="/dashboard"
          className="mb-7 flex items-center gap-2.5 px-2"
          aria-label={t('brand_home')}
        >
          <BrandMark />
          <span className="
            text-[15px] font-semibold tracking-[-0.01em] text-white
          "
          >
            ExpenseHub
          </span>
        </Link>

        <SidebarNav
          items={[
            { href: '/dashboard', label: t('home'), icon: 'dashboard' },
            { href: '/dashboard/expenses', label: t('expenses'), icon: 'expenses' },
            {
              href: '/dashboard/organization-profile/organization-members',
              label: t('members'),
              icon: 'members',
            },
            {
              href: '/dashboard/organization-profile',
              label: t('settings'),
              icon: 'settings',
            },
          ]}
        />
      </div>

      {/*
        No fake "upgrade to PRO": this product has no paid tier, so the card
        states what is actually true and links to the working surface.
      */}
      <div className="rounded-2xl border border-white/10 bg-white/4.5 p-3.5">
        <div className="
          mb-2 flex size-8 items-center justify-center rounded-full
          bg-linear-to-br from-[#4f8df7] to-[#2f6bd8] text-[13px]
        "
        >
          <span aria-hidden="true">✓</span>
        </div>
        <p className="text-[12.5px] leading-snug font-medium text-white">
          {t('sidebar_card_title')}
        </p>
        <p className="mt-1 text-[11.5px] leading-snug text-white/55">
          {t('sidebar_card_body')}
        </p>
        <Link
          href="/dashboard/expenses"
          className="
            mt-3 flex items-center justify-center gap-1 rounded-lg bg-white px-3
            py-1.5 text-[12px] font-semibold text-[#101012] transition-opacity
            hover:opacity-90
          "
        >
          {t('sidebar_card_cta')}
          <ArrowUpRight className="size-3.5" strokeWidth={2.2} />
        </Link>
      </div>
    </aside>
  );
};
