import StationBoard from '@/components/tournament-stations/StationBoard';
import { privateMetadata } from '@/lib/seo';

// `/tournaments/challengers-cup/stations/station-3`
//
// A station's desk screen (build list B6): the match being played there, what is
// next, the latest results, and for the people running the tournament the result
// box. A working page for a phone at the venue, so it is kept out of search
// (robots.js) and carries the private title.

export async function generateMetadata() {
  return privateMetadata('tournaments/[slug]/stations/[station]');
}

const StationPage = async props => {
  const params = await props.params;
  return <StationBoard tournamentRef={decodeURIComponent(params.slug)}
                       stationSlug={decodeURIComponent(params.station)} />;
};

export default StationPage;
