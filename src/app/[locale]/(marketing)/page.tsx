import type { Metadata } from 'next';
import { setRequestLocale } from 'next-intl/server';
import { Home } from '@/components/Home';
import { HomeRuntime } from '@/components/HomeRuntime';
import { siteJsonLd, siteUrl } from '@/config/site';

type IndexProps = {
  params: Promise<{ locale: string }>;
};

export const metadata: Metadata = {
  title: 'ExpenseHub — Multi-tenant expense tracking',
  description:
    'A multi-tenant SaaS expense tracker for teams: organization-scoped expenses, admin and member roles, receipt storage on S3, and monthly summaries.',
  alternates: { canonical: siteUrl('/') },
};

export default async function Index(props: IndexProps) {
  const { locale } = await props.params;
  setRequestLocale(locale);

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: siteJsonLd({ '@context': 'https://schema.org', '@type': 'SoftwareApplication', 'name': 'ExpenseHub' }) }}
      />
      <Home />
      <HomeRuntime />
    </>
  );
}
