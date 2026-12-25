import JoinTournamentClient from './JoinTournamentClient';
import { loadJoinLink } from './joinLink';

export default async function JoinTournamentPage(props) {
  const params = await props.params;
  const slug = decodeURIComponent(params.slug);
  const code = decodeURIComponent(params.code);
  const link = await loadJoinLink(slug, code);
  return <JoinTournamentClient slug={slug} code={code} served={link?.tournament?.title || ''} />;
}
