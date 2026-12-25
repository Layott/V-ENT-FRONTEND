// Where each match of one side of a knockout sits, and which two are joined by
// a line (inbox 720, N17). Pure, so scripts/test-bracket-tree.mjs can hold it.
//
// A match is centred on the matches that feed it: read from the slots the
// server sends ("winner of match 41"), never guessed from the order, so a field
// of 5 or 13 with byes draws as truly as a field of 8. A match nothing feeds
// takes the next free row. Where a payload names no feeders at all, the old
// halving rule stands in.

const FEEDS = new Set(['winner', 'reset']);

export function bracketLayout(rounds, { height = 124, gap = 14 } = {}) {
  const cols = (rounds || []).map(r => r.matches || []);
  const byId = new Map();
  cols.forEach((col, c) => col.forEach((match, i) => byId.set(match.match_id, { match, col: c, index: i })));

  const feeders = new Map();
  const fed = new Set();
  byId.forEach((node, id) => {
    const list = [...(node.match.slots || [])]
      .sort((a, b) => Number(a.slot) - Number(b.slot))
      .filter(s => FEEDS.has(s.kind) && s.from && byId.has(s.from.match_id)
        && byId.get(s.from.match_id).col < node.col)
      .map(s => s.from.match_id);
    feeders.set(id, [...new Set(list)]);
    list.forEach(f => fed.add(f));
  });

  if (fed.size === 0) {
    cols.forEach((col, c) => {
      if (c === 0) return;
      const prev = cols[c - 1];
      col.forEach((match, i) => {
        const pair = col.length === prev.length ? [prev[i]] : [prev[2 * i], prev[2 * i + 1]];
        const ids = pair.filter(Boolean).map(m => m.match_id);
        feeders.set(match.match_id, ids);
        ids.forEach(f => fed.add(f));
      });
    });
  }

  const ys = new Map();
  let cursor = 0;
  const place = (id) => {
    if (ys.has(id)) return ys.get(id);
    ys.set(id, cursor);
    const from = feeders.get(id) || [];
    let y;
    if (from.length === 0) {
      y = cursor;
      cursor += height + gap;
    } else {
      const got = from.map(place);
      y = got.reduce((a, b) => a + b, 0) / got.length;
    }
    ys.set(id, y);
    return y;
  };

  // The deciding match first, so its tree sits at the top; a match for third
  // and anything else nothing feeds into follows below.
  [...byId.values()]
    .filter(n => !fed.has(n.match.match_id))
    .sort((a, b) => b.col - a.col || (feeders.get(b.match.match_id).length - feeders.get(a.match.match_id).length)
      || a.index - b.index)
    .forEach(n => place(n.match.match_id));

  const nodes = [...byId.values()].map(n => ({ match: n.match, col: n.col, y: ys.get(n.match.match_id) ?? 0 }));
  const links = [];
  feeders.forEach((list, to) => list.forEach(from => links.push({ from, to })));
  return {
    nodes,
    links,
    height: nodes.reduce((h, n) => Math.max(h, n.y + height), 0),
    columns: cols.length,
  };
}

/**
 * What kind of round this is, among the rounds of one side. The words are
 * `roundTitle`'s (BracketVisualizer), which every screen calls.
 */
export function lastRoundKind(formatKey, side, index, count) {
  if (count < 1 || index !== count - 1) return null;
  if (formatKey !== 'double_elimination' && formatKey !== 'bracket_groups') return null;
  if (side === 'winners') return 'winners_final';
  if (side === 'losers') return 'losers_final';
  return null;
}
