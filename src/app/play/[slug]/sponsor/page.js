import { buildMetadata, currentLocale, titleFromSlug } from '@/lib/seo';
import { recordCopy } from '@/lib/seoRecordCopy';
import SponsorClient from './SponsorClient';

// The link a host sends to whoever is paying the prizes. Not for search.
export async function generateMetadata(props) {
  const slug = decodeURIComponent((await props.params).slug);
  const locale = await currentLocale();
  const { t } = recordCopy(locale);
  return buildMetadata({
    title: t('crowdGames.sponsorTitle', { name: titleFromSlug(slug) }),
    description: t('crowdGames.sponsor'),
    path: `/play/${slug}/sponsor`,
    noindex: true,
    locale,
  });
}

export default async function SponsorPage(props) {
  const slug = decodeURIComponent((await props.params).slug);
  return <SponsorClient slug={slug} />;
}
