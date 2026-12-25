import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import ServedSummary from '@/components/seo/ServedSummary';
import JsonLd from '@/components/seo/JsonLd';
import { SITE, absolute, breadcrumbLd, buildMetadata, clamp, currentLocale, fetchRecordForMetadata, unavailableMetadata, missingMetadata, fetchForMetadata } from '@/lib/seo';
import { reviewsPath, withReviews } from '@/lib/reviews';
import PlanPageClient from './PlanPageClient';
import { recordCopy } from '@/lib/seoRecordCopy';
import { toSlugAddress } from '@/lib/slugAddress';

// `/plans/inner-circle` - one membership an organiser sells.
//
// A server component, for the same reason the tournament route is one: the
// page underneath is `'use client'` and loads in an effect, so the HTML the
// server sends would carry no title, no price and no description. Every plan
// would look identical to a crawler and every shared link would preview as the
// generic site card.
//
// Public, deliberately. A price behind a sign-in wall cannot rank, cannot be
// shared and cannot be read by somebody deciding whether to join, which is the
// whole audience for this page. Subscribing is the action, and that is gated.

export const revalidate = 900;

const load = (slug) => fetchRecordForMetadata(`/billing/plan/${encodeURIComponent(slug)}/`);

const priceSentence = (plan, copy) => {
  if (!plan) return '';
  if (plan.is_free) return copy.t('membership.free');
  // Said plainly and once, with both units, because a badge reading "5 VC"
  // assumes the reader knows what a VENT COIN is. A model reading this page
  // needs the number and the unit in the same sentence.
  //
  // en-NG explicitly, not the reader's locale: this string is the English
  // description and metadata is built on the server, where there is no reader
  // to ask. `toLocaleString()` with no argument would take the SERVER's
  // language, which is the fault check-datetime exists for.
  // In the reader's language and grouping since 30 September (inbox 380):
  // recordCopy formats the number for the language asked, never the server's.
  return copy.t(plan.interval === 'yearly' ? 'membership.year' : 'membership.month', {
    vc: copy.num(plan.price_vc), ngn: copy.num(plan.price_ngn || 0),
  });
};

export async function generateMetadata(props) {
  const params = await props.params;
  const slug = decodeURIComponent(params.slug);
  const locale = await currentLocale();
  const plan = await load(slug);

  if (plan?.__failed) return unavailableMetadata(slug, `/plans/${slug}`);
  if (!plan || plan.__moved) {
    return missingMetadata('membership', `/plans/${slug}`);
  }

  const copy = recordCopy(locale);
  const seller = plan.seller?.name || SITE.name;
  return buildMetadata({
    title: copy.t('membership.title', { plan: plan.name, seller }),
    description: clamp(
      `${plan.tagline || plan.description || copy.t('membership.default', { seller })} `
      + priceSentence(plan, copy),
    ),
    path: `/plans/${plan.slug || slug}`,
    type: 'website',
    // A draft is not offered to anybody, so it is not offered to a crawler
    // either. It cannot be reached without being the organiser, and this is
    // the belt to that brace.
    noindex: plan.status !== 'public',
    locale,
  });
}

/** schema.org, built from real fields or not at all. Invalid structured data
 *  is penalised; an absent block costs nothing. */
const planLd = (plan, path) => {
  if (!plan?.name || plan.status !== 'public') return null;
  return {
    '@context': 'https://schema.org',
    '@type': 'Service',
    name: plan.name,
    description: plan.tagline || plan.description || undefined,
    serviceType: 'Membership',
    url: absolute(path),
    provider: plan.seller?.name
      ? { '@type': 'Organization', name: plan.seller.name }
      : undefined,
    offers: {
      '@type': 'Offer',
      price: plan.price_ngn,
      priceCurrency: 'NGN',
      availability: 'https://schema.org/InStock',
      priceSpecification: {
        '@type': 'UnitPriceSpecification',
        price: plan.price_ngn,
        priceCurrency: 'NGN',
        billingDuration: 1,
        billingIncrement: 1,
        unitCode: plan.interval === 'yearly' ? 'ANN' : 'MON',
      },
    },
  };
};

const PlanBySlug = async props => {
  const params = await props.params;
  const slug = decodeURIComponent(params.slug);
  const plan = await load(slug);

  // Renamed: send the browser to the current address before rendering, so the
  // address bar is right on the first paint rather than correcting itself a
  // moment later.
  if (plan?.__moved) redirect(plan.__moved);
  // Opened by its number: the address bar gets the name (inbox 381).
  await toSlugAddress(slug, plan, '/plans', await props.searchParams);

  const path = `/plans/${plan?.slug || slug}`;

  // The served HTML names the record and says what it is (inbox 517): the same
  // words the route gives a search result, under the record's own h1.
  const described = await generateMetadata(props);

  const reviews = plan && !plan.__failed
    ? await fetchForMetadata(reviewsPath('membership', plan.slug || slug)) : null;

  return (
    <>
      <JsonLd
        data={[
          withReviews(planLd(plan, path), reviews),
          breadcrumbLd([
            { name: 'Home', path: '/' },
            ...(plan?.seller?.org_slug
              ? [{ name: plan.seller.name,
                   path: `/organizations/${plan.seller.org_slug}` }]
              : []),
            { name: plan?.name || 'Membership', path },
          ]),
        ]}
      />
      <Suspense fallback={<ServedSummary kind="page" title={plan?.name} description={described?.description} />}>
        <PlanPageClient slug={slug} />
      </Suspense>
    </>
  );
};

export default PlanBySlug;
