// A stage in words: the line on its row, the link under it, and what each
// closed group of options holds now. Every word goes through tt.

import { formatLabel } from '@/lib/formatLabel';
import { plural } from '@/lib/plural';
import { formatWithZone, localInputToISO } from '@/lib/datetime';
import { presetButton, roomText } from '@/components/view-tournament/match-room/matchWords';
import { lineWords } from '@/lib/stageGraph';
import { titleOf } from '@/lib/formatDecision';
import { BERGER, GROUPABLE, KNOCKOUT, TABLE, UNDECIDED, defaultSettings } from './model';
import { groupCount, groupSizes, hasGroups } from './options';

export { presetButton, roomText };

export const PLACE_WORDS = {
  online: 'Online',
  physical: 'At a venue',
  hybrid: 'Online and at a venue',
};

export const SWISS_PAIRINGS = [
  ['monrad', 'stages.pairMonrad', 'Monrad'],
  ['dutch', 'stages.pairDutch', 'Dutch'],
  ['valve', 'stages.pairValve', 'Valve'],
];

const fill = (text, values) => Object.entries(values)
  .reduce((out, [key, value]) => out.replace(`{${key}}`, () => String(value)), text);

export const countOf = (tt, n, teams) => (teams
  ? plural(tt, n, 'stages.teamsOne', '{n} team', 'stages.teamsMany', '{n} teams')
  : plural(tt, n, 'stages.playersOne', '{n} player', 'stages.playersMany', '{n} players')).replace('{n}', n);

export const matchesOf = (tt, n) => plural(tt, n, 'stages.matchCountOne', '{n} match', 'stages.matchCount', '{n} matches')
  .replace('{n}', n);

/** "4 groups of 4", "2 groups of 6 or 7", or "3 groups" when the field is unknown. */
export const groupsWords = (tt, groups, field) => {
  if (field === null || field === undefined || field < groups) {
    return tt('stages.groupsN', '{g} groups').replace('{g}', groups);
  }
  const { low, high } = groupSizes(field, groups);
  return low === high
    ? fill(tt('stages.groupsOf', '{g} groups of {a}'), { g: groups, a: low })
    : fill(tt('stages.groupsOfOr', '{g} groups of {a} or {b}'), { g: groups, a: low, b: high });
};

const tableWords = (tt, row) => {
  const legs = Number(row.settings?.legs || (row.format === 'league' ? 2 : 1));
  if (row.format === 'round_robin' || row.format === 'league' || row.format === 'ladder') {
    return legs > 1 ? tt('stages.wordsTwice', 'everybody plays everybody twice')
      : tt('stages.wordsOnce', 'everybody plays everybody once');
  }
  return null;
};

/** The one line of a stage: format and groups, how many, best of, matches. */
export const rowLine = (tt, row, { field = null, matches = null, teams = false, decides = false } = {}) => {
  if (row.format === UNDECIDED) return '';
  const s = row.settings || {};
  const name = formatLabel(tt, row.format, row.format_label);
  const bits = [];
  const groups = hasGroups(row) ? groupCount(row, field) : null;
  if (groups && groups > 1) {
    bits.push(`${groupsWords(tt, groups, field)}, ${tableWords(tt, row) || name}`);
  } else if (row.format === 'gsl' || row.format === 'bracket_groups') {
    bits.push(name);
    if (field) bits.push(countOf(tt, field, teams));
  } else {
    const words = tableWords(tt, row);
    bits.push(words ? words.charAt(0).toUpperCase() + words.slice(1) : name);
    if (field) bits.push(countOf(tt, field, teams));
  }
  if (row.format === 'battle_royale') {
    bits.push(tt('stages.brLobbies', 'lobbies of up to {n}').replace('{n}', s.lobby_size || 12));
    bits.push(plural(tt, s.maps || 6, 'stages.brMapsOne', '{n} match each', 'stages.brMapsMany', '{n} matches each')
      .replace('{n}', s.maps || 6));
  } else if (KNOCKOUT.has(row.format) || Number(s.best_of) > 1) {
    bits.push(Number(s.knockout_legs) > 1 ? tt('stages.twoLegs', 'two legs')
      : tt('stages.bestOfN', 'best of {n}').replace('{n}', s.best_of || 1));
  }
  let out = `${bits.join(', ')}.`;
  if (matches) out += ` ${matchesOf(tt, matches)}.`;
  if (decides) out += ` ${tt('stages.winnerWins', 'Its winner wins the tournament.')}`;
  return out;
};

/** What happens to the people in a plain "top N go on" link. */
export const plainLinkWords = (tt, source, target, advances) => {
  const n = Number(advances) || 0;
  if (!n) return tt('stages.linkNobody', 'Nobody goes on from here.');
  let out;
  if (source.format === 'gsl') {
    out = tt('stages.linkGsl', 'The top 2 of each group go through.');
  } else if (hasGroups(source)) {
    out = plural(tt, n, 'stages.linkEachOne', 'The winner of each group goes through.',
      'stages.linkEach', 'The top {n} of each group go through.').replace('{n}', n);
  } else if (source.format === 'battle_royale' && source.settings?.advance_by === 'lobby') {
    out = plural(tt, n, 'stages.linkLobbyOne', 'The winner of each lobby goes through.',
      'stages.linkLobby', 'The top {n} of each lobby go through.').replace('{n}', n);
  } else {
    out = plural(tt, n, 'stages.linkTopOne', 'The winner goes through.',
      'stages.linkTop', 'The top {n} go through.').replace('{n}', n);
  }
  if (hasGroups(source) && n > 1 && target && !TABLE.has(target.format) && target.format !== 'battle_royale'
      && (target.placement || 'cross') === 'cross') {
    out += ` ${tt('stages.linkCross', 'Winners meet runners-up from another group.')}`;
  }
  return out;
};

/** One link in words. A link that has sent its people no longer "goes when you
 *  press send". */
export const linkWords = (tt, line, source, targetName) => (line.fired_at || line.fired
  ? `${lineWords(tt, { ...line, fire: 'after_preview' }, source, targetName)} ${tt('stages.lines.sentAlready', 'Sent.')}`
  : lineWords(tt, line, source, targetName));

// The settings a change of format can lose, as the server names them.
const DROPPED = {
  seeding: ['stages.dropped.seeding', 'your choice of seeding (the stage before decides the order)'],
  best_of: ['stages.dropped.bestOf', 'the best of'],
  final_best_of: ['stages.dropped.finalBestOf', 'the longer final'],
  knockout_legs: ['stages.dropped.knockoutLegs', 'two-legged ties'],
  decisive_best_of: ['stages.dropped.decisive', 'longer deciding matches'],
  third_place: ['stages.dropped.thirdPlace', 'the third-place match'],
  every_place: ['stages.dropped.everyPlace', 'a match for every place'],
  threshold: ['stages.dropped.threshold', 'stopping when a set number are left'],
  reseed: ['stages.dropped.reseed', 'pairing again by seed each round'],
  grand_final: ['stages.dropped.grandFinal', 'the grand final setting'],
  draws: ['stages.dropped.draws', 'what happens when a match ends level'],
  legs: ['stages.dropped.legs', 'how often everybody plays everybody'],
  pairing: ['stages.dropped.pairing', 'the pairing or fixture order'],
  rounds: ['stages.dropped.rounds', 'the number of rounds'],
  win_target: ['stages.dropped.winTarget', 'wins to qualify'],
  loss_limit: ['stages.dropped.lossLimit', 'losses to be out'],
  mcmahon_bands: ['stages.dropped.mcmahon', 'McMahon starting scores'],
  tie_rule: ['stages.dropped.tieRule', 'how each tie is decided'],
  team_game: ['stages.dropped.teamGame', 'the team game'],
  pots: ['stages.dropped.pots', 'the pots'],
  per_pot: ['stages.dropped.perPot', 'opponents from each pot'],
  shape: ['stages.dropped.shape', 'ladder or pyramid'],
  reach: ['stages.dropped.reach', 'how far up a challenge reaches'],
  streak_target: ['stages.dropped.streak', 'the winning streak that ends it'],
  max_matches: ['stages.dropped.maxMatches', 'the most matches'],
  bracket: ['stages.dropped.bracket', 'what each group plays'],
  group_size: ['stages.dropped.groupSize', 'the group size'],
  preset: ['stages.dropped.preset', 'the ready-made bracket'],
  room_host: ['stages.dropped.roomHost', 'who makes the room'],
  room_settings: ['stages.dropped.roomSettings', 'the game setup you wrote'],
  check_in_minutes: ['stages.dropped.checkIn', 'the check-in time'],
};

/** "The change also drops: ..." or '' when nothing is lost. */
export const droppedWords = (tt, names = []) => (names.length
  ? tt('stages.droppedLine', 'This change also drops: {list}.').replace('{list}', () => names
    .map(n => (DROPPED[n] ? tt(...DROPPED[n]) : n.replace(/_/g, ' '))).join(', '))
  : '');

const FIELD_WORDS = {
  label: ['stages.changed.label', 'name'], groups: ['stages.changed.groups', 'groups'],
  advances: ['stages.changed.advances', 'how many go through'], best_of: ['stages.changed.bestOf', 'best of'],
  rules: ['stages.changed.rules', 'points and ties'], when: ['stages.changed.when', 'dates'],
  where: ['stages.changed.where', 'place'], placement: ['stages.changed.placement', 'how arrivals are placed'],
  direct: ['stages.changed.direct', 'who is seeded straight in'],
  settings: ['stages.changed.settings', 'match rules or format options'],
};

/** What somebody else changed, one sentence each (changes.js). */
export const changeWords = (tt, changes, stages) => {
  const nameOf = row => titleOf(tt, row || {});
  const value = (field, row) => ({
    label: nameOf(row), groups: Number(row.groups) || tt('stages.oneGroup', 'One group'),
    advances: Number(row.advances) || 0, best_of: row.settings?.best_of || 1,
  }[field]);
  return changes.flatMap(change => {
    if (change.kind === 'added') {
      return [tt('stages.clash.added', 'They added stage {n}: {stage}.')
        .replace('{n}', change.at + 1).replace('{stage}', () => nameOf(change.row))];
    }
    if (change.kind === 'removed') {
      return [tt('stages.clash.removed', 'They removed {stage}.').replace('{stage}', () => nameOf(change.row))];
    }
    if (change.kind === 'order') return [tt('stages.clash.order', 'They changed the order of the stages.')];
    if (change.kind === 'links') {
      if (!change.lines.length) return [tt('stages.clash.noLinks', 'In their version nobody goes from one stage to another.')];
      return change.lines.map(l => {
        const source = stages.find(r => r.id === l.source);
        return tt('stages.clash.link', 'In their version, from {stage}: {link}')
          .replace('{stage}', () => nameOf(source))
          .replace('{link}', () => linkWords(tt, l, source, nameOf(stages.find(r => r.id === l.target))));
      });
    }
    const bits = change.fields.map(field => {
      if (field === 'format') {
        return fill(tt('stages.clash.formatFromTo', 'format, now {to} (was {from})'),
          { to: formatLabel(tt, change.row.format, ''), from: formatLabel(tt, change.old.format, '') });
      }
      const [key, english] = FIELD_WORDS[field];
      const now = value(field, change.row);
      return now === undefined ? tt(key, english) : fill(tt('stages.clash.nowValue', '{what}, now {to} (was {from})'),
        { what: tt(key, english), to: now, from: value(field, change.old) });
    });
    return [tt('stages.clash.changed', 'They changed stage {n}: {list}.')
      .replace('{n}', change.at + 1).replace('{list}', () => bits.join('; '))];
  });
};

/** How a stage's matches are played, for the open saved row. */
export const playedAs = (tt, row) => {
  const s = row.settings || {};
  if (row.format === 'battle_royale') {
    const bits = [tt('stages.brKill', '{n} a kill').replace('{n}', s.per_kill ?? 1)];
    if (s.match_point) bits.push(tt('stages.brMatchPoint', 'match point at {n}').replace('{n}', s.match_point));
    // The head start is part of how the stage is played (walk, 28 September).
    const carried = Object.entries(s.carry_over || {}).filter(([, v]) => Number(v) > 0)
      .sort((a, b) => Number(a[0]) - Number(b[0]));
    if (carried.length) {
      bits.push(tt('stages.brCarry', 'a head start in the next stage: {list}').replace('{list}', carried
        .map(([place, pts]) => fill(tt('stages.brCarryOne', 'place {n} +{pts}'), { n: place, pts }))
        .join(', ')));
    }
    return bits.join(', ');
  }
  return [...formatBits(tt, row), ...ruleBits(tt, row), ...dayBits(tt, row)].join(', ');
};

/** The switches of the format itself that are not the usual ones. */
export const formatBits = (tt, row) => {
  const s = row.settings || {};
  const bits = [];
  if (s.every_place) bits.push(tt('stages.everyPlaceOn', 'a match for every place'));
  if (row.format === 'bracket_groups') {
    bits.push(tt('stages.perGroupOn', '{n} through from each group').replace('{n}', Number(s.threshold) > 1 ? s.threshold : 1));
    bits.push(formatLabel(tt, s.bracket === 'single' ? 'single_elimination' : 'double_elimination', ''));
  } else if (Number(s.threshold) > 1) {
    bits.push(tt('stages.thresholdOn', 'stops when {n} are left').replace('{n}', s.threshold));
  } else if (row.format === 'double_elimination' && s.grand_final === 'none') {
    bits.push(tt('stages.noGrandFinal', 'no grand final'));
  }
  if (s.reseed) bits.push(tt('stages.reseedOn', 'paired again by seed each round'));
  if (s.third_place) bits.push(tt('stages.thirdPlaceOn', 'a third-place match'));
  if (s.grand_final === 'reset' && row.format === 'double_elimination') bits.push(tt('stages.resetOn', 'grand final with a reset'));
  if (BERGER.has(row.format) && Number(s.legs) > 1) bits.push(tt('stages.homeAway', 'home and away'));
  if (s.pairing === 'berger') bits.push(tt('stages.bergerOn', 'in Berger order'));
  if (row.format === 'winner_stays_on') {
    bits.push(s.streak_target
      ? tt('stages.streakOn', 'until {n} wins in a row').replace('{n}', s.streak_target)
      : tt('stages.onePass', 'one challenge each'));
  }
  if (row.format === 'aggregate_2v2') {
    if (s.tie_rule === 'sub_wins') bits.push(tt('stages.decidedGamesWon', 'decided on games won'));
    if (s.tie_rule === 'crew') bits.push(tt('stages.decidedCrew', 'as a crew battle'));
    if (s.team_game && s.tie_rule !== 'crew') bits.push(tt('stages.plusTeamGame', 'plus a team game'));
  }
  if (row.format === 'league_phase') {
    bits.push(fill(tt('stages.potsLine', '{pots} pots, {n} from each'), { pots: s.pots || 4, n: s.per_pot || 2 }));
  }
  if (row.format === 'challenge_ladder') {
    bits.push((s.shape || 'ladder') === 'pyramid'
      ? tt('stages.pyramidLine', 'drawn as a pyramid')
      : plural(tt, s.reach || 3, 'stages.ladderReachOne', 'challenges up to 1 place',
        'stages.ladderReach', 'challenges up to {n} places').replace('{n}', s.reach || 3));
  }
  if (row.format === 'swiss') {
    if (s.rounds) bits.push(tt('stages.roundsN', '{n} rounds').replace('{n}', s.rounds));
    const found = SWISS_PAIRINGS.find(([v]) => v === s.pairing);
    if (found && s.pairing !== 'monrad') bits.push(tt('stages.pairedBy', 'paired {how}').replace('{how}', tt(found[1], found[2])));
    if (Number(s.mcmahon_bands) > 1) bits.push(tt('stages.mcmahonOn', 'McMahon, {n} bands by seed').replace('{n}', s.mcmahon_bands));
    if (Number(s.win_target)) bits.push(tt('stages.winTargetOn', '{n} wins to qualify').replace('{n}', s.win_target));
    if (Number(s.loss_limit)) bits.push(tt('stages.lossLimitOn', 'out after {n} losses').replace('{n}', s.loss_limit));
  }
  return bits;
};

export const ruleBits = (tt, row) => {
  const s = row.settings || {};
  const bits = [];
  if (Number(s.final_best_of)) bits.push(tt('stages.finalBestOfN', 'final best of {n}').replace('{n}', s.final_best_of));
  if (Number(s.knockout_legs) > 1) bits.push(tt('stages.twoLegs', 'two legs'));
  if (Number(s.decisive_best_of)) bits.push(tt('stages.decisiveOn', 'a match that decides is best of {n}').replace('{n}', s.decisive_best_of));
  if (s.draws === 'allowed') bits.push(tt('stages.drawsOn', 'draws count'));
  else if (s.draws === 'winner_named') bits.push(tt('stages.namedOn', 'the organiser names the winner of a level match'));
  else if (s.draws === 'penalties') bits.push(tt('stages.pensOn', 'level goes to penalties'));
  return bits;
};

export const dayBits = (tt, row) => {
  const s = row.settings || {};
  const bits = [s.check_in_minutes
    ? tt('stages.checkInN', '{n} minutes to check in').replace('{n}', s.check_in_minutes)
    : tt('stages.noCheckIn', 'no check-in')];
  bits.push(s.room_host === 'organiser' ? tt('stages.roomByOrganiser', 'the organiser makes the room')
    : s.room_host === 'p2' ? tt('stages.roomByP2', 'the second named side makes the room')
      : tt('stages.roomByP1', 'the first named side makes the room'));
  if (s.room_settings) bits.push(tt('stages.roomSet', 'game setup written'));
  return bits;
};

const pointsWords = (tt, row, offered) => {
  const r = row.rules || {};
  const value = (key, standard) => (r[key] !== '' && r[key] !== undefined && r[key] !== null ? r[key] : standard);
  const chosen = Array.isArray(r.tiebreakers) ? r.tiebreakers : [];
  const names = chosen.map(key => tt(`tiebreak.${key}`,
    (offered.find(o => o.key === key) || {}).label || key.replace(/_/g, ' ')));
  return fill(tt('stages.pointsLine', '{w} for a win, {d} for a draw, then {ties}'),
    { w: value('points_win', 3), d: value('points_draw', 1),
      ties: names.length ? names.join(', ') : tt('stages.usualOrder', 'the usual order') });
};

const datesWords = (tt, row) => {
  const bits = [];
  if (row.starts_at) bits.push(formatWithZone(localInputToISO(row.starts_at)));
  if (row.place_type) {
    bits.push(row.location || tt(`stages.place.${row.place_type}`, PLACE_WORDS[row.place_type] || ''));
  }
  if (row.ends_at && !row.starts_at) bits.push(formatWithZone(localInputToISO(row.ends_at)));
  return bits.join(', ');
};

const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const FORMAT_KEYS = ['third_place', 'every_place', 'threshold', 'reseed', 'grand_final', 'legs', 'pairing', 'rounds',
  'win_target', 'loss_limit', 'mcmahon_bands', 'tie_rule', 'team_game', 'pots', 'per_pot', 'shape', 'reach',
  'streak_target', 'max_matches', 'bracket', 'group_size', 'preset', 'schema_text'];
const RULE_KEYS = ['final_best_of', 'knockout_legs', 'draws', 'decisive_best_of'];
const DAY_KEYS = ['check_in_minutes', 'room_host', 'room_settings'];
const BR_DAY = ['check_in_minutes', 'room_settings'];

/**
 * The named groups under "More options", for one stage: key, title, what is
 * set now in one line, and whether that differs from the usual.
 */
export const optionGroups = (tt, row, { br = {}, offered = [], lines = 0, direct = 0 } = {}) => {
  const usual = defaultSettings(row.format, br);
  // A setting this format has no usual for is stored as nothing (0, off,
  // empty): that is nothing changed.
  const nothing = v => !v || (Array.isArray(v) && !v.length);
  const differs = keys => keys.some(k => k in (row.settings || {}) && !same(row.settings[k], usual[k])
    && !(usual[k] === undefined && nothing(row.settings[k])));
  const asUsual = tt('stages.asUsual', 'As usual');
  const sentence = bits => {
    const text = bits.filter(Boolean).join(', ');
    return text ? text.charAt(0).toUpperCase() + text.slice(1) : asUsual;
  };
  const isBR = row.format === 'battle_royale';
  const open = row.format !== UNDECIDED;
  const formatChanged = isBR ? differs(Object.keys(usual).filter(k => !BR_DAY.includes(k))) : differs(FORMAT_KEYS);
  const out = [{
    key: 'format', title: tt('stages.foldFormat', 'Format'),
    now: sentence([row.label, ...(open && !isBR ? formatBits(tt, row) : []),
      direct ? tt('stages.directCount', '{n} seeded straight in').replace('{n}', direct) : '',
      lines > 1 ? tt('stages.linkCount', '{n} links out').replace('{n}', lines) : '']),
    changed: formatChanged || Boolean(row.label) || direct > 0 || lines > 1,
  }];
  if (open && !isBR) {
    const level = TABLE.has(row.format) ? tt('stages.levelDraws', 'level matches are draws') : null;
    out.push({
      key: 'rules', title: tt('stages.foldRules', 'Match rules'),
      now: sentence([level, ...ruleBits(tt, row).filter(() => !level)]),
      changed: differs(RULE_KEYS),
    });
    out.push({ key: 'day', title: tt('stages.matchDay', 'Match day'), now: sentence(dayBits(tt, row)), changed: differs(DAY_KEYS) });
  }
  if (open && TABLE.has(row.format)) {
    out.push({
      key: 'points', title: tt('stages.foldPoints', 'Points and ties'), now: pointsWords(tt, row, offered),
      changed: Object.values(row.rules || {}).some(v => (Array.isArray(v) ? v.length : v !== '' && v !== null)),
    });
  }
  const dates = datesWords(tt, row);
  out.push({
    key: 'dates', title: tt('stages.foldDates', 'Dates and place'),
    now: dates || tt('stages.sameAsTournament', 'Same as the tournament'), changed: Boolean(dates),
  });
  return out;
};

export { GROUPABLE };
