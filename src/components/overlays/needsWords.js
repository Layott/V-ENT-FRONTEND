// What a design waits for, in plain words, from the feed groups the server
// lists in `needs`. The tournament or event itself is always there, so those
// two are not said.

const WORDS = {
  team: 'the teams',
  teams: 'the competitors',
  player: 'a player to show',
  match: 'a match',
  next: 'an upcoming match',
  last: 'a finished match',
  live: 'matches being played or coming up',
  standings: 'a standings table',
  groups: 'groups',
  knockout: 'a knockout bracket',
  lineups: 'picked squads',
  battle_royale: 'battle royale results',
  clock: 'a countdown',
  sponsors: 'sponsors',
  programme: 'a running order',
};

const ALWAYS = new Set(['tournament', 'event']);

//: The first part of a filled name, where it says which feed group it reads.
const GROUP_OF = { teams: 'teams', now: 'live', last: 'last', next: 'next' };

const groupOf = (name) => {
  const head = String(name).split('|')[0].trim().split('.')[0];
  return GROUP_OF[head] || head;
};

/** The groups a design reads that have nothing in them in this feed. */
export function missingGroups(names, feed) {
  if (!feed) return [];
  const bare = (v) => (v && typeof v === 'object'
    ? v.enabled === false || Object.values(v).every(bare) : !v);
  // Where the feed keeps a group under another name.
  const reads = [...new Set((names || []).map(groupOf))].filter((g) => WORDS[g] && !ALWAYS.has(g));
  // A table that draws battle royale or the usual kind waits for the one this
  // tournament plays.
  const royale = feed.tournament?.format === 'battle_royale'
    || (feed.tournament?.stage_formats || []).includes('battle_royale');
  const other = reads.some((g) => GAME.has(g) && g !== 'battle_royale');
  return reads.filter((g) => bare(feed[AT[g] || g])
    && !(other && GAME.has(g) && (g === 'battle_royale') !== royale));
}

const AT = { team: 'teams', player: 'teams', standings: 'teams' };
const GAME = new Set(['match', 'next', 'last', 'live', 'groups', 'knockout', 'battle_royale']);

/** The part of the sample feed that stands in for what is missing. */
export function sampleFor(missing, sample) {
  const out = {};
  (missing || []).forEach((g) => {
    const key = AT[g] || g;
    if (sample?.[key]) out[key] = sample[key];
  });
  if (out.programme && sample.event) out.event = sample.event;
  return out;
}

/** What a file fills, in the labels of the vocabulary (`help`: the server's
    name and detail rows). A name the list does not carry is said by its group;
    a bare field of a row is covered by the list it sits in. */
export function fillWords(names, help, tt) {
  const known = new Map((help || []).map((h) => [h.name, h.label || h.detail]));
  const said = (names || []).map((raw) => {
    const name = String(raw).split('|')[0].trim();
    if (known.has(name)) return known.get(name).replace(/, on an img$/, '');
    if (!name.includes('.')) return '';
    if (name.startsWith('asset.')) return tt('library.need.asset', 'pictures you added to the studio');
    const group = groupOf(name);
    return WORDS[group] ? tt(`library.need.${group}`, WORDS[group]) : '';
  });
  return [...new Set(said.filter(Boolean))];
}

export function needsLine(needs, tt) {
  const words = (needs || []).filter((n) => !ALWAYS.has(n)).map((n) => (
    WORDS[n] ? tt(`library.need.${n}`, WORDS[n]) : tt('library.need.other', 'more details')));
  if (!words.length) return '';
  return tt('library.needs', 'Waits for {things}.').replace('{things}', () => [...new Set(words)].join(', '));
}
