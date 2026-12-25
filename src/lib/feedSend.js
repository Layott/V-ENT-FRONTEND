// Places going from one tournament into another: which door sends them, and
// whether they can go now. One definition for the feeds panel and for the box
// "Needs you" leads to (B4a review, finding 3). A circuit's ranking has no
// stage of its own, so its door is on the tournament it fills; every other
// feed leaves from the stage of the tournament it comes from.

export function feedDoor(api, tournamentRef, feed) {
  return feed.source.circuit
    ? `${api}/tournament/${tournamentRef}/feeds/${feed.id}/pull/`
    : `${api}/tournament/${feed.source.tournament.slug}/stages/${feed.source.stage_id}/lines/${feed.id}/pull/`;
}

/** Whether a feed joins two tournaments (a circuit's ranking counts). */
export const crosses = feed => Boolean(feed.source.circuit)
  || feed.source.tournament?.slug !== feed.target.tournament?.slug;

/** Still to be sent, and its source has finished. `due` holds the line ids the
 *  server's "Needs you" says are waiting for a press. */
export function readyToSend(feed, due = []) {
  return !feed.fired_at && !feed.source.circuit
    && (feed.source.status === 'complete' || due.includes(feed.id));
}
