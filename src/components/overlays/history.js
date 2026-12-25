// Undo for the overlay editor: one change at a time over everything it holds
// (looks and wiring). Pure, tested with node (history.test.mjs).

const KEEP = 100;
// Typing, a drag and a colour wheel report many times; while they keep coming
// this close together they are one change.
const RUN_MS = 1000;

export function start(state) {
  return { past: [], now: state, last: null };
}

export function commit(history, next, tag = '', at = Date.now()) {
  if (JSON.stringify(next) === JSON.stringify(history.now)) return history;
  const { last } = history;
  const same = tag && last && last.tag === tag && at - last.at < RUN_MS;
  return {
    past: same ? history.past : [...history.past, history.now].slice(-KEEP),
    now: next,
    last: tag ? { tag, at } : null,
  };
}

export function undo(history) {
  if (!history.past.length) return history;
  return { past: history.past.slice(0, -1), now: history.past[history.past.length - 1], last: null };
}

/** Every step passed through `change`: a save gives new pieces their ids. */
export function mapHistory(history, change) {
  return { past: history.past.map(change), now: change(history.now), last: null };
}
