// What the stream says about prizes, from the prizes the server sends. `num` is
// the site's formatNumber, handed in so a plain script can test this file.

const coins = (tt, num, n) => tt('crowd.play.coins', '{n} VC').replace('{n}', num(Number(n || 0)));

/** One prize in words: "50 VC", "PS5 controller", "PS5 controller and 50 VC". */
export function prizeName(tt, num, prize, amount = prize.coins) {
  const money = Number(amount) > 0 ? coins(tt, num, amount)
    : Number(prize.share) > 0
      ? tt('crowd.prize.share', '{n}% of the entries').replace('{n}', num(Number(prize.share))) : '';
  if (prize.what && money) return tt('crowd.prize.both', '{a} and {b}').replace('{a}', prize.what).replace('{b}', money);
  return prize.what || money;
}

/** What the next game can win, for the waiting screen. */
export function prizeOffer(tt, num, prizes, sponsor) {
  const [first] = prizes || [];
  if (!first) return '';
  const line = (prizes.length > 1 ? tt('crowd.prize.first', '1st place wins {prize}') : tt('crowd.prize.win', 'Win {prize}'))
    .replace('{prize}', prizeName(tt, num, first));
  return sponsor?.name ? tt('crowd.prize.from', '{line}, from {name}').replace('{line}', line).replace('{name}', sponsor.name) : line;
}

/** Who won the first prize, once a game is over. */
export function prizeWon(tt, num, prizes) {
  const first = (prizes || []).find((p) => p.winners?.length);
  if (!first) return '';
  const prize = prizeName(tt, num, first, first.each ?? first.coins);
  return first.winners.length === 1
    ? tt('crowd.prize.won', '{name} wins {prize}').replace('{name}', first.winners[0].name).replace('{prize}', prize)
    : tt('crowd.prize.wonEach', '{n} winners get {prize} each').replace('{n}', num(first.winners.length)).replace('{prize}', prize);
}

/** The words Twitch asks for whenever something can be won there
 *  (Terms of Service 8d, read 2 January 2027). Always in English, as written. */
export const twitchNote = (host) => `This is a promotion by ${host}. Twitch does not sponsor or endorse this promotion and is not responsible for it.`;
