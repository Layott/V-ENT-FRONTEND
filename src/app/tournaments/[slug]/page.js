import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import JsonLd from '@/components/seo/JsonLd';
import {
  breadcrumbLd, buildMetadata, clamp, fetchForMetadata, fetchRecordForMetadata, tournamentLd,
  tournamentMetadata,
} from '@/lib/seo';
import ServedSummary from '@/components/seo/ServedSummary';
import TournamentBySlugClient from './TournamentBySlugClient';
import { toSlugAddress } from '@/lib/slugAddress';
import { reviewsPath, withReviews } from '@/lib/reviews';
import { cleanInviteCode, inviteJoinPath } from '@/lib/invites';

// `/tournaments/naija-free-fire-weekly-12`.
//
// A server component, deliberately. The page underneath is `'use client'` and
// loads the tournament in an effect, so the HTML the server sends carries no
// title, no description and no content - every tournament looked identical to
// a crawler and every shared link previewed as the generic site card. This
// wrapper fetches the same record on the server purely to describe it, then
// renders the interactive page underneath untouched.

export const revalidate = 900;

const load = (slug) =>
  fetchRecordForMetadata(`/tournament/view-tournament/${encodeURIComponent(slug)}/`);

export async function generateMetadata(props) {
  const params = await props.params;
  const slug = decodeURIComponent(params.slug);
  // Shared with the short-link route, so both addresses describe the same
  // tournament the same way.
  const t = await load(slug);
  await toSlugAddress(slug, t, '/tournaments', await props.searchParams);
  return tournamentMetadata(t, slug);
}

const TournamentBySlug = async props => {
  const params = await props.params;
  const slug = decodeURIComponent(params.slug);

  // `?invite=CODE` is the join link's older shape (742): the join page reads it.
  const invite = cleanInviteCode((await props.searchParams)?.invite);
  if (invite) redirect(inviteJoinPath(slug, invite));

  const t = await load(slug);

  // Renamed: send the browser to the current address before rendering, so the
  // address bar is right on the very first paint rather than correcting itself
  // a moment later.
  if (t?.__moved) redirect(t.__moved);
  // Opened by its number: the address bar gets the name (inbox 381).
  await toSlugAddress(slug, t, '/tournaments', await props.searchParams);

  const path = `/tournaments/${t?.slug || slug}`;

  // The served HTML names the record and says what it is (inbox 517): the same
  // words the route gives a search result, under the record's own h1.
  const described = await generateMetadata(props);

  const reviews = t ? await fetchForMetadata(reviewsPath('tournament', t.slug || slug)) : null;

  return (
    <>
      <JsonLd
        data={[
          withReviews(tournamentLd(t, path), reviews),
          breadcrumbLd([
            { name: 'Home', path: '/' },
            { name: 'Tournaments', path: '/tournaments' },
            { name: t?.tournament_title || 'Tournament', path },
          ]),
        ]}
      />
      <Suspense fallback={<ServedSummary title={t?.tournament_title} description={described?.description} />}>
        <TournamentBySlugClient slug={slug} />
      </Suspense>
    </>
  );
};

export default TournamentBySlug;
