import { Suspense } from 'react';
import ServedSummary from '@/components/seo/ServedSummary';
import CodeEntry from '@/components/crowd/phone/CodeEntry';
import { buildMetadata, currentLocale } from '@/lib/seo';

// `/play`: the short address on the stream. Public and indexed.
const TITLE = 'Join a crowd game';
const WHAT = 'Type the code shown on the stream and play on your phone: trivia, tug of war, sprint, penalty shoot-out and more.';

export async function generateMetadata() {
  return buildMetadata({ title: TITLE, description: WHAT, path: '/play', locale: await currentLocale() });
}

export default function PlayPage() {
  return (
    <Suspense fallback={<ServedSummary title={TITLE} description={WHAT} />}>
      <CodeEntry />
    </Suspense>
  );
}
