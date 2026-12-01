'use client';

import { usePathname } from '@/libs/I18nNavigation';

/**
 * Page title shown in the top bar. Derived from the pathname so the layout does
 * not have to know which page is rendering.
 */
export const TopbarTitle = (props: {
  labels: Record<string, string>;
}) => {
  const pathname = usePathname();
  const match = Object.keys(props.labels)
    .filter(href => (href === '/dashboard' ? pathname === '/dashboard' : pathname.startsWith(href)))
    .sort((a, b) => b.length - a.length)[0];

  return (
    <h1 className="truncate text-[15px] font-semibold tracking-[-0.01em]">
      {match ? props.labels[match] : props.labels['/dashboard']}
    </h1>
  );
};
