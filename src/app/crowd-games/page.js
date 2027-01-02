import JsonLd from '@/components/seo/JsonLd';
import { breadcrumbLd, buildMetadata, currentLocale } from '@/lib/seo';
import { recordCopy } from '@/lib/seoRecordCopy';
import CrowdGamesClient from './CrowdGamesClient';

// `/crowd-games`: what they are, a running demo, and the signed-in person's shows.

export async function generateMetadata() {
  const locale = await currentLocale();
  const copy = recordCopy(locale);
  return buildMetadata({
    title: copy.t('crowdGames.title'),
    description: copy.t('crowdGames.what'),
    path: '/crowd-games',
    locale,
  });
}

export default async function CrowdGamesPage({ searchParams }) {
  const { event = '', tournament = '' } = await searchParams;
  return (
    <>
      <JsonLd data={[breadcrumbLd([
        { name: 'V-ENT', path: '/' },
        { name: 'Crowd games', path: '/crowd-games' },
      ])]} />
      <CrowdGamesClient event={String(event)} tournament={String(tournament)} />
    </>
  );
}
