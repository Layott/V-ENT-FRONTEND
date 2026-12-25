import FloorBoard from '@/components/tournament-stations/FloorBoard';
import { privateMetadata } from '@/lib/seo';

// `/tournaments/challengers-cup/floor`
//
// Which station each open match is played on, set from one list by the people
// running the tournament and by the game house it is played at (inbox 753). A
// working page, so it is kept out of search (robots.js).

export async function generateMetadata() {
  return privateMetadata('tournaments/[slug]/floor');
}

const FloorPage = async props => {
  const params = await props.params;
  return <FloorBoard tournamentRef={decodeURIComponent(params.slug)} />;
};

export default FloorPage;
