// The ready shapes a plan can start from, worked out for the field in front of
// the organiser, and how many matches a plan comes to. Pure
// (scripts/test-stage-planner.mjs). Match counts per group are the server's
// (GET /tournament/formats/?participants=), handed in as `shapeOf`.

import { GROUPABLE, KNOCKOUT, UNDECIDED } from './model.js';
import { groupCount, groupSizes } from './options.js';

const powerOfTwo = n => n > 0 && (n & (n - 1)) === 0;

/** Groups of 3 to 6 whose top two make a knockout with no byes. */
export const groupPlan = field => {
  let best = null;
  for (let g = 2; g <= 64; g *= 2) {
    const { low, high } = groupSizes(field, g);
    if (low < 3 || high > 6) continue;
    const away = Math.abs(field / g - 4);
    if (!best || away < best.away) best = { groups: g, low, high, cut: g * 2, away };
  }
  if (!best) return null;
  return { groups: best.groups, low: best.low, high: best.high, cut: best.cut };
};

/** How many places of a Swiss play the knockout after it. */
export const swissCut = field => {
  if (field < 8) return null;
  return field >= 32 ? 16 : field >= 16 ? 8 : 4;
};

/** GSL groups are exactly four, and two of each go on. */
export const gslPlan = field => {
  const groups = field / 4;
  return field >= 8 && Number.isInteger(groups) && powerOfTwo(groups) ? { groups, cut: groups * 2 } : null;
};

export const splitPlan = field => (field >= 6 && field <= 40 ? { top: Math.floor(field / 2) } : null);

export const ffaPlan = (field, lobby) => (lobby > 1 && field > lobby
  ? { lobby, through: Math.max(1, Math.floor(lobby / 3)) } : null);

/** Which shapes a field can take. A battle royale plays lobbies and nothing else. */
export const fitShapes = (field, { br = false, lobby = 0 } = {}) => {
  if (!field || field < 2) return [];
  if (br) {
    const ffa = ffaPlan(field, lobby);
    return ffa ? [{ key: 'ffa', ...ffa }] : [];
  }
  const out = [];
  const groups = groupPlan(field);
  if (groups) out.push({ key: 'groups', ...groups });
  const cut = swissCut(field);
  if (cut) out.push({ key: 'swiss', cut, rounds: Math.ceil(Math.log2(field)) });
  const gsl = gslPlan(field);
  if (gsl) out.push({ key: 'gsl', ...gsl });
  const split = splitPlan(field);
  if (split) out.push({ key: 'split', field, ...split });
  return out;
};

/** How many come into each stage of a plan; null where it cannot be known. */
export const stageFields = (stages, lines, field, key) => {
  const sizes = [];
  stages.forEach((stage, index) => {
    const direct = (stage.direct_entrants || []).length;
    const into = lines.filter(l => String(l.target) === String(stage[key]));
    if (!into.length) {
      // Nobody is sent here: the field, less whoever skips straight ahead.
      const skipping = stages.reduce((sum, s, i) => sum + (i === index ? 0 : (s.direct_entrants || []).length), 0);
      sizes.push(index === 0 && field !== null ? Math.max(field - skipping, 0) : null);
      return;
    }
    let total = direct;
    for (const line of into) {
      const at = stages.findIndex(s => String(s[key]) === String(line.source));
      const source = stages[at];
      const from = Number(line.place_from) || 1;
      let count = Math.max((Number(line.place_to) || 0) - from + 1, 0);
      if (source?.format === 'battle_royale' && source.settings?.advance_by === 'lobby') {
        if ((sizes[at] ?? null) === null) { total = null; break; }
        count *= Math.ceil(sizes[at] / (Number(source.settings.lobby_size) || 12));
      } else if (source && (source.format === 'gsl' || source.format === 'bracket_groups' || Number(source.groups) > 1)
          && (line.group === null || line.group === undefined || line.group === '')) {
        const groups = groupCount(source, sizes[at] ?? null);
        if (groups === null) { total = null; break; }
        count *= groups;
      }
      total += count;
    }
    sizes.push(total);
  });
  return sizes;
};

/** Matches played in one stage of `n`; null where it is not a fixed number. */
export const stageMatches = (stage, n, shapeOf) => {
  if (n === null || n === undefined || n < 2) return null;
  const s = stage.settings || {};
  const format = stage.format;
  if (format === UNDECIDED || format === 'battle_royale' || format === 'custom_bracket'
      || format === 'challenge_ladder' || format === 'bracket_groups') return null;
  if (format === 'gsl') return n % 4 ? null : (n / 4) * 5;
  if (format === 'swiss') {
    if (Number(s.win_target) || Number(s.loss_limit)) return null;
    return (Number(s.rounds) || Math.ceil(Math.log2(n))) * Math.floor(n / 2);
  }
  if (format === 'league_phase') return (n * (Number(s.pots) || 4) * (Number(s.per_pot) || 2)) / 2;
  if (format === 'winner_stays_on' && Number(s.streak_target)) return null;
  if (KNOCKOUT.has(format)) {
    if (Number(s.knockout_legs) > 1 || Number(s.threshold) > 1 || s.every_place) return null;
  }
  const count = size => shapeOf(format, size, format === 'league' ? Number(s.legs) || 2 : Number(s.legs) || 1);
  const groups = GROUPABLE.has(format) ? Number(stage.groups) || 0 : 0;
  if (groups > 1) {
    const { low, high } = groupSizes(n, groups);
    const bigger = n - low * groups;
    const small = count(low);
    const big = bigger ? count(high) : 0;
    return small === null || big === null ? null : (groups - bigger) * small + bigger * big;
  }
  const games = count(n);
  if (games === null) return null;
  return games + (format === 'single_elimination' && s.third_place && n >= 4 ? 1 : 0);
};

/** The sizes the server has to be asked about to count these stages. */
export const sizesNeeded = (stages, sizes) => {
  const out = new Set();
  stages.forEach((stage, i) => {
    stageMatches(stage, sizes[i], (format, n, legs) => { out.add(`${n}:${legs}`); return 0; });
  });
  return [...out];
};

/**
 * The stages and links of a shape, without keys: what its match count is read
 * from, and what a shape the server has no preset for is built from. `links`
 * name stages by position.
 */
export const shapePlan = shape => {
  const stage = (format, extra = {}) => ({ format, settings: {}, groups: 0, ...extra });
  const link = (source, target, from, to) => ({ source, target, place_from: from, place_to: to });
  const knockout = stage('single_elimination');
  if (shape.key === 'groups') {
    return { stages: [stage('round_robin', { groups: shape.groups }), knockout], links: [link(0, 1, 1, 2)] };
  }
  if (shape.key === 'gsl') return { stages: [stage('gsl'), knockout], links: [link(0, 1, 1, 2)] };
  if (shape.key === 'swiss') {
    return { stages: [stage('swiss', { settings: { rounds: shape.rounds } }), knockout],
             links: [link(0, 1, 1, shape.cut)] };
  }
  if (shape.key === 'split') {
    const league = () => stage('round_robin', { settings: { legs: 1 } });
    return { stages: [league(), league(), league()],
             links: [link(0, 1, 1, shape.top), link(0, 2, shape.top + 1, shape.field)] };
  }
  return null;
};

/** The stage whose winner wins the tournament, or null when no single one does.
 *  The server's own order (progressions.placement_order): the deepest stage,
 *  and among those the one fed by the best places. The last row of a league
 *  that splits is the bottom half, and it said "its winner wins". */
export const decidingStage = (rows, lines, idOf = r => r.id) => {
  if (rows.length < 2) return null;
  const into = id => lines.filter(l => l.target === id);
  const depthOf = (id, seen = []) => (seen.includes(id) ? 0
    : Math.max(0, ...into(id).map(l => 1 + depthOf(l.source, [...seen, id]))));
  const ranked = rows.map(idOf).map(id => ({
    id, depth: depthOf(id), best: Math.min(...into(id).map(l => Number(l.place_from) || 1), Infinity),
  })).sort((a, b) => b.depth - a.depth || a.best - b.best);
  const [first, second] = ranked;
  return first.depth === 0 || (second.depth === first.depth && second.best === first.best) ? null : first.id;
};
