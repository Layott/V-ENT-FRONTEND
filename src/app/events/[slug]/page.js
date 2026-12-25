import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import ServedSummary from '@/components/seo/ServedSummary';
import JsonLd from '@/components/seo/JsonLd';
import {
  breadcrumbLd, buildMetadata, clamp, eventLd, eventMetadata, fetchForMetadata,
  fetchRecordForMetadata,
} from '@/lib/seo';
import EventBySlugClient from './EventBySlugClient';
import { toSlugAddress } from '@/lib/slugAddress';
import { reviewsPath, withReviews } from '@/lib/reviews';
import gameWords from '@/lib/partyGames/words/en';

// `/events/lagos-anime-con`. Server component so the event is described in the
// HTML rather than after the JavaScript runs - see the note in the tournament
// route for why that mattered.

export const revalidate = 900;

const load = (slug) => fetchRecordForMetadata(`/event/view-event/${encodeURIComponent(slug)}/`);

const pick = (data) => (data?.__moved ? data : (data?.event || data));

export async function generateMetadata(props) {
  const params = await props.params;
  const slug = decodeURIComponent(params.slug);
  // One builder, shared with the short-link route, so a second address for this
  // event describes it identically. See `eventMetadata` for why.
  const e = pick(await load(slug));
  await toSlugAddress(slug, e, '/events', await props.searchParams);
  return eventMetadata(e, slug);
}

const EventBySlug = async props => {
  const params = await props.params;
  const slug = decodeURIComponent(params.slug);
  const raw = await load(slug);
  const e = pick(raw);

  if (e?.__moved) redirect(e.__moved);
  // Opened by its number: the address bar gets the name (inbox 381).
  await toSlugAddress(slug, e, '/events', await props.searchParams);

  const path = `/events/${e?.slug || slug}`;
  // The party games with a time go into the markup as sub-events (inbox 434).
  const games = e && !e.__moved ? await fetchRecordForMetadata(`/event/${encodeURIComponent(e.slug || slug)}/games/`) : null;
  const gameNames = Object.fromEntries(Object.entries(gameWords).map(([k, w]) => [k, w.name]));

  // The served HTML names the record and says what it is (inbox 517): the same
  // words the route gives a search result, under the record's own h1.
  const described = await generateMetadata(props);

  const reviews = e && !e.__moved
    ? await fetchForMetadata(reviewsPath('event', e.slug || slug)) : null;

  return (
    <>
      <JsonLd
        data={[
          withReviews(eventLd(e, path, games?.games, gameNames), reviews),
          breadcrumbLd([
            { name: 'Home', path: '/' },
            { name: 'Events', path: '/events' },
            { name: e?.name || e?.title || 'Event', path },
          ]),
        ]}
      />
      <Suspense fallback={<ServedSummary title={e?.name || e?.title} description={described?.description} />}>
        <EventBySlugClient slug={slug} />
      </Suspense>
    </>
  );
};

export default EventBySlug;
