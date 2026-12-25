// The half-time score of a football match (inbox 653): one reader of the
// match's `half_time` list, [{ game, p1, p2 }], so the bracket card, the match
// page and the match room say it the same way.

/** "1 - 0", or "1 - 0, 0 - 2" for two legs; '' when there is none. */
export const halfTimeScores = match => (match?.half_time || [])
  .map(row => `${row.p1}-${row.p2}`)
  .join(', ');

/** "HT 1-0", or '' when there is none. */
export const halfTimeLine = (tt, match) => {
  const scores = halfTimeScores(match);
  return scores ? tt('match.htShort', 'HT {score}').replace('{score}', () => scores) : '';
};

/** How many games or legs the match has, each with its own half time. */
export const halfTimeGames = match => Math.max(Number(match?.legs) || 1, Number(match?.best_of) || 1);
