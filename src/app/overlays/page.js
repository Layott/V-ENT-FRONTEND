import JsonLd from '@/components/seo/JsonLd';
import { absolute, breadcrumbLd, buildMetadata, clamp, currentLocale, fetchRecordForMetadata } from '@/lib/seo';
import { recordCopy } from '@/lib/seoRecordCopy';
import OverlaysClient from './OverlaysClient';

// `/overlays` - every ready overlay, to look through before having an account
// (inbox 725: "properly categorized so anyone looking can easily find what they
// are looking for"). A server component so a crawler and a link preview get the
// title and the list itself in the HTML. Public and indexed.

const listing = () => fetchRecordForMetadata('/tournament/overlay-library/', { revalidate: 300 });

export async function generateMetadata() {
  const locale = await currentLocale();
  const copy = recordCopy(locale);
  return buildMetadata({
    title: copy.t('overlays.title'),
    description: clamp(copy.t('overlays.what')),
    path: '/overlays',
    type: 'website',
    locale,
  });
}

const listLd = (formats) => (formats?.length ? {
  '@context': 'https://schema.org',
  '@type': 'ItemList',
  name: 'Stream overlays ready to use on V-ENT',
  numberOfItems: formats.length,
  itemListElement: formats.map((f, i) => ({
    '@type': 'ListItem',
    position: i + 1,
    name: f.name,
    description: f.says,
    url: absolute(`/overlays/${f.slug}`),
  })),
} : null);

export default async function OverlaysPage() {
  const got = await listing();
  const library = got?.formats ? got : null;
  return (
    <>
      <JsonLd data={[listLd(library?.formats), breadcrumbLd([
        { name: 'V-ENT', path: '/' },
        { name: 'Overlays', path: '/overlays' },
      ])]} />
      <OverlaysClient initial={library} />
    </>
  );
}
