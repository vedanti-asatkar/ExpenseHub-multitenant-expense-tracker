import { UserButton } from '@clerk/nextjs';
import { Bell } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { LocaleSwitcher } from '@/components/LocaleSwitcher';
import { Link } from '@/libs/I18nNavigation';
import { getI18nPath } from '@/utils/Helpers';
import { BrandMark } from './BrandMark';
import { DashboardSearch } from './DashboardSearch';
import { OrganizationMenu } from './OrganizationMenu';
import { TopbarTitle } from './TopbarTitle';

/**
 * Top bar: page title, working search, a notification count derived from real
 * rows, the Clerk organization switcher and the user menu.
 *
 * The page title and search are client components; everything they need is
 * resolved on the server and passed down as plain props.
 */
export const DashboardTopbar = async (props: {
  locale: string;
  searchQuery?: string;
  recentCount: number;
}) => {
  const t = await getTranslations({ locale: props.locale, namespace: 'DashboardLayout' });

  return (
    <header
      className="
        sticky top-0 z-30 flex h-16 shrink-0 items-center gap-3 border-b
        border-[#e7ecf2] bg-white/85 px-4 backdrop-blur-md
        lg:px-6
      "
    >
      <Link href="/dashboard" className="lg:hidden" aria-label={t('brand_home')}>
        <BrandMark className="size-7" />
      </Link>

      <div className="
        hidden min-w-0
        sm:block
      "
      >
        <TopbarTitle
          labels={{
            '/dashboard/expenses': t('expenses'),
            '/dashboard/organization-profile/organization-members': t('members'),
            '/dashboard/organization-profile': t('settings'),
            '/dashboard/user-profile': t('settings'),
            '/dashboard': t('home'),
          }}
        />
      </div>

      <div className="ml-auto flex items-center gap-2.5">
        <div className="
          hidden
          md:block
        "
        >
          <DashboardSearch
            placeholder={t('search_placeholder')}
            defaultValue={props.searchQuery}
          />
        </div>

        <Link
          href="/dashboard/expenses"
          className="
            relative flex size-9 items-center justify-center rounded-lg border
            border-[#e7ecf2] text-muted-foreground transition-colors
            hover:bg-[#f5f8fb] hover:text-foreground
          "
          aria-label={
            props.recentCount > 0
              ? t('notifications_aria', { count: props.recentCount })
              : t('notifications_none_aria')
          }
        >
          <Bell className="size-[17px]" strokeWidth={1.9} />
          {props.recentCount > 0 && (
            <span
              className="
                absolute -top-1 -right-1 flex h-4 min-w-4 items-center
                justify-center rounded-full bg-[#3b82f6] px-1 text-[10px]
                font-semibold text-white
              "
            >
              {props.recentCount > 9 ? '9+' : props.recentCount}
            </span>
          )}
        </Link>

        <div className="
          hidden
          sm:block
        "
        >
          <OrganizationMenu />
        </div>

        <LocaleSwitcher />

        <UserButton
          userProfileMode="navigation"
          userProfileUrl={getI18nPath('/dashboard/user-profile', props.locale)}
          afterSwitchSessionUrl="/dashboard"
          appearance={{
            elements: {
              rootBox: 'flex size-9 items-center',
              avatarBox: 'size-8',
            },
          }}
        />
      </div>
    </header>
  );
};
