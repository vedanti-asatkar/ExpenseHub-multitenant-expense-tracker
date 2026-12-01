'use client';

import { LayoutDashboard, ReceiptText, Settings, Users } from 'lucide-react';
import { Link, usePathname } from '@/libs/I18nNavigation';
import { cn } from '@/utils/Helpers';

const ICONS = {
  dashboard: LayoutDashboard,
  expenses: ReceiptText,
  members: Users,
  settings: Settings,
};

export type SidebarItem = {
  href: string;
  label: string;
  icon: keyof typeof ICONS;
};

/**
 * Navigation shared by the desktop rail and the mobile strip.
 *
 * `href` values are app-relative; `Link` from `next-intl` applies the locale
 * prefix, so the same items work for `/dashboard` and `/fr/dashboard`.
 */
export const SidebarNav = (props: {
  items: SidebarItem[];
  variant?: 'sidebar' | 'mobile';
}) => {
  const pathname = usePathname();
  const isSidebar = props.variant !== 'mobile';

  // Longest match wins, otherwise `/dashboard/organization-profile` would also
  // light up while the user is on its `/organization-members` child.
  const activeHref = props.items
    .map(item => item.href)
    .filter(href => (href === '/dashboard' ? pathname === '/dashboard' : pathname.startsWith(href)))
    .sort((a, b) => b.length - a.length)[0];

  return (
    <nav aria-label="Dashboard">
      <ul
        className={
          isSidebar
            ? 'flex flex-col gap-1'
            : 'flex items-center gap-1 overflow-x-auto [scrollbar-width:none]'
        }
      >
        {props.items.map((item) => {
          const Icon = ICONS[item.icon];
          const isActive = item.href === activeHref;

          return (
            <li key={item.href} className={isSidebar ? undefined : 'shrink-0'}>
              <Link
                href={item.href}
                aria-current={isActive ? 'page' : undefined}
                className={cn(
                  'flex items-center rounded-xl font-medium transition-colors',
                  isSidebar ? 'gap-3 px-3 py-2.5 text-[13.5px]' : 'gap-2 px-2.5 py-2 text-[12.5px]',
                  isActive
                    ? isSidebar
                      ? 'bg-white text-[#101012] shadow-[0_1px_2px_rgba(0,0,0,0.35)]'
                      : 'border border-[#dde5ed] bg-white text-[#101012] shadow-sm'
                    : isSidebar
                      ? 'text-white/62 hover:bg-white/8 hover:text-white'
                      : 'text-muted-foreground hover:bg-white/70',
                )}
              >
                <Icon
                  className={cn(
                    'transition-colors',
                    isSidebar ? 'size-[18px]' : 'size-4',
                    isSidebar && (isActive ? 'text-[#101012]' : 'text-white/55 group-hover:text-white'),
                  )}
                  strokeWidth={1.9}
                />
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
};
