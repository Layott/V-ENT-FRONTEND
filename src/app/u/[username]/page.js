import ServedSummary from '@/components/seo/ServedSummary';
import { Suspense } from 'react';
import JsonLd from '@/components/seo/JsonLd';
import { breadcrumbLd, buildMetadata, clamp, fetchRecordForMetadata, unavailableMetadata, missingMetadata, currentLocale } from '@/lib/seo';
import ProfileClient from './ProfileClient';
import { recordCopy } from '@/lib/seoRecordCopy';

// `/u/temi` - a person's profile at their username, which is the readable,
// stable address for a person and the one they would give somebody.
//
// A server component, for the same reason the tournament route is one. The page
// underneath is `'use client'` and loads the profile in an effect, so the HTML
// the server sent carried no title, no description and no picture: every
// profile looked identical to a crawler, and a shared profile link previewed as
// the generic site card - which, until tonight, was itself a 404.
//
// The person's own avatar is the share image. A profile link that previews with
// somebody's face is the difference between a link worth sending and a bare URL.

export const revalidate = 900;

const load = (username) =>
  fetchRecordForMetadata(`/user/${encodeURIComponent(username)}/profile/`);

export async function generateMetadata(props) {
  const params = await props.params;
  const username = decodeURIComponent(params.username);
  const profile = await load(username);

  if (profile?.__failed) return unavailableMetadata(username, `/u/${username}`);
  if (!profile) return missingMetadata('player', `/u/${username}`);

  const locale = await currentLocale();
  const { t } = recordCopy(locale);
  const name = profile.full_name || profile.username || username;

  return buildMetadata({
    locale,
    title: name,
    description: clamp(
      profile.description
      || (profile.country ? t('player.from', { name, country: profile.country }) : t('player.plain', { name })),
    ),
    path: `/u/${profile.username || username}`,
    // Their own picture, not the site card.
    image: profile.profile_picture || profile.avatar || null,
    // Settings > Privacy > "Indexable in search" (inbox 399). Stored and read
    // by nothing until 1 October 2026; switched off, the page now asks search
    // engines to leave it out.
    noindex: profile.indexable === false,
  });
}

export default async function ProfileByUsername(props) {
  const params = await props.params;
  const username = decodeURIComponent(params.username);
  const profile = await load(username);
  // The served HTML names the person and says who they are (inbox 517): the
  // words the route gives a search result, under its own h1.
  const described = await generateMetadata(props);

  return (
    <>
      {profile && !profile.__failed && (
        <JsonLd
          data={[
            {
              '@context': 'https://schema.org',
              '@type': 'Person',
              name: profile.full_name || profile.username || username,
              alternateName: profile.username,
              url: `https://v-ent.co/u/${profile.username || username}`,
              image: profile.profile_picture || undefined,
              nationality: profile.country || undefined,
            },
            breadcrumbLd([
              { name: 'Players', path: '/rankings' },
              {
                name: profile.username || username,
                path: `/u/${profile.username || username}`,
              },
            ]),
          ]}
        />
      )}
      <Suspense
        fallback={<ServedSummary kind="profile" title={described?.title} description={described?.description} />}
      >
        <ProfileClient username={username} />
      </Suspense>
    </>
  );
}
