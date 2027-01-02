import { buildMetadata, clamp, currentLocale, fetchRecordForMetadata, titleFromSlug, unavailableMetadata } from '@/lib/seo';
import { recordCopy } from '@/lib/seoRecordCopy';
import PlayClient from './PlayClient';

// `/play/<slug>`: one show on a player's phone. Server component so a shared
// link says which show it is before any script has run.
const load = (slug) => fetchRecordForMetadata(`/crowd/show/${encodeURIComponent(slug)}/`, { revalidate: 60 });

export async function generateMetadata(props) {
  const slug = decodeURIComponent((await props.params).slug);
  const show = await load(slug);
  const path = `/play/${slug}`;
  if (!show?.name) return { ...(await unavailableMetadata(slug, path)), robots: { index: false, follow: false } };
  const locale = await currentLocale();
  const { t } = recordCopy(locale);
  return buildMetadata({
    title: t('crowdGames.playTitle', { name: show.name }),
    description: clamp(t('crowdGames.play', { name: show.name, host: show.host, code: show.code })),
    path: `/play/${show.slug}`,
    locale,
  });
}

export default async function PlayShowPage(props) {
  const slug = decodeURIComponent((await props.params).slug);
  const show = await load(slug);
  return <PlayClient slug={slug} title={show?.name || titleFromSlug(slug)} />;
}
