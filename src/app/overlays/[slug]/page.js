import { notFound } from 'next/navigation';
import JsonLd from '@/components/seo/JsonLd';
import {
  absolute, breadcrumbLd, buildMetadata, clamp, currentLocale, fetchRecordForMetadata, unavailableMetadata,
} from '@/lib/seo';
import { recordCopy } from '@/lib/seoRecordCopy';
import { twinOf } from '@/components/overlays/shelfModel';
import FormatClient from './FormatClient';

// `/overlays/<slug>` - one ready overlay: what it is, playing, and the way to
// put it on your own broadcast. The list is the server's, so a new design has a
// page the day it is added.

const listing = () => fetchRecordForMetadata('/tournament/overlay-library/', { revalidate: 300 });

/** `{library, format}`; `format` is undefined only when the list did not come. */
async function read(slug) {
  const got = await listing();
  if (!got?.formats) return { library: null };
  const format = got.formats.find((f) => f.slug === slug);
  if (!format) notFound();
  return { library: got, format };
}

const TWIN = { event: 'overlays.nameForEvents', tournament: 'overlays.nameForTournaments' };

/** The page's own name: two designs can share one, for each kind of owner. */
function pageName(format, library, copy) {
  const twin = twinOf(format, library.formats);
  return twin ? copy.t(TWIN[twin], { name: format.name }) : format.name;
}

const labels = (keys, list) => keys.map((k) => list.find((x) => x.key === k)?.label).filter(Boolean);

export async function generateMetadata({ params }) {
  const { slug } = await params;
  const { library, format } = await read(slug);
  if (!format) return unavailableMetadata(slug, `/overlays/${slug}`);
  const locale = await currentLocale();
  const copy = recordCopy(locale);
  return buildMetadata({
    title: copy.t('overlays.formatTitle', { name: pageName(format, library, copy) }),
    description: clamp(copy.t('overlays.formatWhat', {
      says: format.says,
      // "Any game" already covers what "Events" would add.
      games: labels(format.games.filter((g) => !(g === 'event' && format.games.includes('any'))), library.games)
        .join(', ').toLowerCase(),
      where: copy.t(`overlays.where.${format.for.length > 1 ? 'both' : format.for[0]}`),
    })),
    path: `/overlays/${slug}`,
    type: 'website',
    locale,
  });
}

const formatLd = (format, library, name) => (format ? {
  '@context': 'https://schema.org',
  '@type': 'CreativeWork',
  name,
  description: format.says,
  url: absolute(`/overlays/${format.slug}`),
  encodingFormat: 'text/html',
  width: `${format.size[0]} px`,
  height: `${format.size[1]} px`,
  genre: labels(format.moments, library.moments),
  keywords: labels(format.games, library.games).join(', '),
} : null);

export default async function OverlayPage({ params }) {
  const { slug } = await params;
  const { library, format } = await read(slug);
  const name = format ? pageName(format, library, recordCopy(await currentLocale())) : '';
  return (
    <>
      <JsonLd data={[formatLd(format, library, name), format ? breadcrumbLd([
        { name: 'V-ENT', path: '/' },
        { name: 'Overlays', path: '/overlays' },
        { name, path: `/overlays/${slug}` },
      ]) : null]} />
      <FormatClient slug={slug} initial={library} />
    </>
  );
}
