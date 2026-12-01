'use client';

import { Search } from 'lucide-react';
import { useRouter } from '@/libs/I18nNavigation';

/**
 * Search that actually filters: it sends `?q=` to the expenses page, which
 * passes it to the tenant-scoped query. No client-side mock filtering.
 */
export const DashboardSearch = (props: {
  placeholder: string;
  defaultValue?: string;
}) => {
  const router = useRouter();

  return (
    <form
      role="search"
      className="relative w-full max-w-[360px]"
      onSubmit={(event) => {
        event.preventDefault();
        const value = new FormData(event.currentTarget).get('q');
        const query = typeof value === 'string' ? value.trim() : '';
        router.push(query ? `/dashboard/expenses?q=${encodeURIComponent(query)}` : '/dashboard/expenses');
      }}
    >
      <Search
        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
        strokeWidth={2}
        aria-hidden="true"
      />
      <input
        type="search"
        name="q"
        defaultValue={props.defaultValue}
        placeholder={props.placeholder}
        aria-label={props.placeholder}
        className="
          h-9 w-full rounded-lg border border-[#e3e9f0] bg-[#f7f9fb] pr-3 pl-9
          text-[13px] text-foreground placeholder:text-muted-foreground/80
          transition-colors outline-none
          focus:border-[#c9d7e6] focus:bg-white focus:ring-2 focus:ring-[#3b82f6]/12
        "
      />
    </form>
  );
};
