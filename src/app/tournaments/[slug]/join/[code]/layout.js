import { absolute, currentLocale, languageAlternates, tournamentMetadata } from '@/lib/seo';
import { privateTitle } from '@/lib/seoCopy';
import { inviteJoinPath } from '@/lib/invites';
import { mediaUrl } from '@/lib/mediaUrl';
import { loadJoinLink } from './joinLink';

// The page is a client component and cannot export metadata, so it lives here.
//
// An organiser sends this address to the people they want in, mostly in a chat,
// so its preview names the tournament. It carries their code, so it is noindex
// here as well as disallowed in robots.js.
const PRIVATE = { index: false, follow: false };

export async function generateMetadata(props) {
  const params = await props.params;
  const slug = decodeURIComponent(params.slug);
  const code = decodeURIComponent(params.code);
  const link = await loadJoinLink(slug, code);
  const t = link?.tournament;
  if (!t) {
    return { title: privateTitle('tournaments/[slug]/join/[code]', await currentLocale()), robots: PRIVATE };
  }
  const described = await tournamentMetadata({
    slug: t.slug,
    tournament_title: t.title,
    game: t.game,
    start_date_and_time: t.starts_at,
    entry_fee: t.entry_fee_vc > 0 ? 'Paid' : 'Free',
    entry_fee_price: t.entry_fee_vc,
    tournament_logo: mediaUrl(t.logo),
  }, slug);
  // Its own address, not the tournament's: some apps open the address a preview
  // names, and that one would have lost the code.
  const path = inviteJoinPath(t.slug, code);
  return {
    ...described,
    robots: PRIVATE,
    alternates: languageAlternates(path, await currentLocale()),
    openGraph: { ...described.openGraph, url: absolute(path) },
  };
}

export default function Layout({ children }) {
  return children;
}
