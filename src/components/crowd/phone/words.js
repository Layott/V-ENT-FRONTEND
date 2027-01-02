// Sentences the phone works out: places, cards, and what came of a pick.
const ORDINAL = {
  1: ['crowd.play.nthFirst', '{n}st'], 2: ['crowd.play.nthSecond', '{n}nd'],
  3: ['crowd.play.nthThird', '{n}rd'], 4: ['crowd.play.nthOther', '{n}th'],
};

export function nth(tt, n) {
  const last = n % 10;
  const teen = n % 100 >= 11 && n % 100 <= 13;
  return tt(...ORDINAL[!teen && last >= 1 && last <= 3 ? last : 4]).replace('{n}', n);
}

/** Seconds to go; over a minute as 3:44, so it is never read as a number in the game. */
export function timeLeft(seconds) {
  const n = Math.max(0, Math.ceil(seconds));
  return n > 60 ? `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}` : n;
}

export function cardName(tt, card) {
  const ranks = {
    11: tt('crowd.card.jack', 'Jack'), 12: tt('crowd.card.queen', 'Queen'),
    13: tt('crowd.card.king', 'King'), 14: tt('crowd.card.ace', 'Ace'),
  };
  const suits = {
    H: tt('crowd.card.hearts', 'hearts'), S: tt('crowd.card.spades', 'spades'),
    D: tt('crowd.card.diamonds', 'diamonds'), C: tt('crowd.card.clubs', 'clubs'),
  };
  return tt('crowd.card.of', '{rank} of {suit}')
    .replace('{rank}', ranks[card.r] || card.r).replace('{suit}', suits[card.s]);
}

/** The option that turned out right for this player, or null before it is told. */
export function rightPick(game, mine) {
  if (!game) return null;
  if (game.question) return game.question.answer ?? null;
  if (game.cards) return game.cards.answer ?? null;
  const shown = game.kick?.result;
  if (!shown) return null;
  if (mine?.team === game.kick.side) return null;
  return shown.shot;
}

/** The line under the answers. */
export function verdict(tt, game, mine, phase, picked) {
  const out = game.kind === 'last_standing' && mine.seat?.out;
  if (phase === 'ready') return tt('crowd.play.getReady', 'Get ready');
  if (phase === 'closed') return tt('crowd.play.timeUp', 'Time is up.');
  if (phase === 'open') {
    if (out) return tt('crowd.play.outWatch', 'You are out. Watch the rest and play the next game.');
    return picked == null ? '' : tt('crowd.play.sent', 'Sent.');
  }
  if (game.kick) {
    const shown = game.kick.result;
    if (picked == null || !shown) return tt('crowd.play.noAnswer', 'No answer this time.');
    if (mine.team === game.kick.side) {
      return picked !== shown.dive ? tt('crowd.play.beatKeeper', 'You beat the keeper.')
        : tt('crowd.play.keeperSaved', 'The keeper went your way.');
    }
    return picked === shown.shot ? tt('crowd.play.goodDive', 'You read it. Good dive.')
      : tt('crowd.play.wrongWay', 'Wrong way.');
  }
  if (game.cards) {
    const was = cardName(tt, game.cards.next);
    if (picked == null) return tt('crowd.play.noAnswer', 'No answer this time.');
    return (picked === game.cards.answer ? tt('crowd.play.rightCard', 'Right. It was the {card}.')
      : tt('crowd.play.wasCard', 'It was the {card}.')).replace('{card}', was);
  }
  if (picked == null) return tt('crowd.play.noAnswer', 'No answer this time.');
  if (picked === game.question?.answer) {
    const points = mine.answer?.points;
    return points ? tt('crowd.play.rightPoints', 'Right. {n} points.').replace('{n}', points)
      : tt('crowd.play.right', 'Right.');
  }
  if (game.kind !== 'last_standing') return tt('crowd.play.notThis', 'Not this one.');
  // Nobody goes out when everybody left gets it wrong.
  return out ? tt('crowd.play.wrongOut', 'Wrong. You are out, watch the rest.')
    : tt('crowd.play.wrongIn', 'Wrong, and so was everybody else. You are still in.');
}
