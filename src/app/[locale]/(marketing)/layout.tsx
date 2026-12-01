import type { ReactNode } from 'react';
// The marketing design ships its own reset and tokens. Importing them in this
// route-group layout keeps them off the dashboard, which uses the Tailwind
// theme in `src/styles/global.css`.
import '@/styles/landing/reset.css';
import '@/styles/landing/theme.css';

export default function MarketingLayout(props: { children: ReactNode }) {
  return props.children;
}
