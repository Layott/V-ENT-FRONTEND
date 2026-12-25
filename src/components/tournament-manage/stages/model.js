// The planner's data: what a stage row holds while it is edited, and what is
// sent when the plan is saved. Pure, so node can test it
// (scripts/test-stage-planner.mjs). The server holds every rule; this only
// keeps the shape.

import { stageName } from '../../../lib/formatLabel.js';

export const UNDECIDED = 'undecided';

/** The name somebody gave a stage. The server stores the format's own name
 *  when none is given, and any format's name reads as no name (`stageName`
 *  owns that list). */
export const ownName = label => stageName(() => '', label, 'single_elimination');

export const TABLE = new Set(['round_robin', 'league', 'ladder', 'aggregate_2v2', 'swiss', 'league_phase']);
// A knockout for the purpose of how a match is played: a final, two legs,
// a winner when it ends level. The placing formats are knockouts too.
export const KNOCKOUT = new Set(['single_elimination', 'double_elimination', 'stepladder',
  'page_playoff', 'winner_stays_on', 'bracket_groups']);
// The table formats whose fixtures can follow FIDE's Berger tables (P3 W1).
export const BERGER = new Set(['round_robin', 'league', 'ladder', 'aggregate_2v2']);
export const GROUPABLE = new Set(['round_robin', 'league', 'ladder', 'aggregate_2v2', 'bracket_groups']);

const POINT_FIELDS = ['points_win', 'points_draw', 'points_loss', 'points_bye'];

/** Drawn, or past drawn: what was played on it is fixed. */
export const isDrawn = row => Boolean(row?.drawn_at) || Boolean(row?.status && row.status !== 'pending');

/** `br` is the battle royale default for this tournament's game. */
export const defaultSettings = (format, br = {}) => (format === UNDECIDED
  ? { decide_by: 'vote', options: ['round_robin', 'single_elimination'], bands: [], apply: 'auto' }
  : format === 'battle_royale' ? { ...br }
  : format === 'challenge_ladder'
    ? { best_of: 1, draws: 'allowed', check_in_minutes: 0, room_host: 'p1', room_settings: '', reach: 3, shape: 'ladder' }
  : TABLE.has(format)
  ? { best_of: 1, draws: 'allowed', check_in_minutes: 0, room_host: 'p1', room_settings: '',
      ...(format === 'swiss' ? { rounds: 0, win_target: 0, loss_limit: 0, pairing: 'monrad', decisive_best_of: 0, mcmahon_bands: 0 }
        : format === 'league_phase' ? { legs: 1, pots: 4, per_pot: 2 }
        : { legs: format === 'league' ? 2 : 1, pairing: 'circle' }),
      ...(format === 'aggregate_2v2' ? { tie_rule: 'goals', team_game: false } : {}) }
  : { best_of: 1, final_best_of: 0, knockout_legs: 1, draws: 'penalties', check_in_minutes: 0,
      room_host: 'p1', room_settings: '',
      ...(format === 'single_elimination'
        ? { third_place: false, every_place: false, threshold: 0, reseed: false } : {}),
      ...(format === 'winner_stays_on' ? { streak_target: 0, max_matches: 0 } : {}),
      ...(format === 'double_elimination' ? { grand_final: 'reset', threshold: 0 } : {}),
      ...(format === 'bracket_groups'
        ? { bracket: 'double', threshold: 2, group_size: 4, grand_final: 'none' } : {}),
      ...(format === 'custom_bracket' ? { preset: '', schema_text: '' } : {}) });

/** A stage's scoring as the server reads it; null means the standard. */
export const rulesPayload = r => {
  if (!TABLE.has(r.format)) return null;
  const rules = r.rules || {};
  const out = {};
  POINT_FIELDS.forEach(key => {
    if (rules[key] !== '' && rules[key] !== undefined && rules[key] !== null) out[key] = Number(rules[key]);
  });
  if (Array.isArray(rules.tiebreakers) && rules.tiebreakers.length) out.tiebreakers = rules.tiebreakers;
  if (rules.buchholz) out.buchholz = rules.buchholz;
  if (rules.owp_floor !== '' && rules.owp_floor !== undefined && rules.owp_floor !== null) {
    out.owp_floor = Number(rules.owp_floor);
  }
  return Object.keys(out).length ? out : null;
};

/** The body of PUT stages/set/. `toISO` turns a typed local time into an instant. */
export const planBody = (draft, draftLines, toISO) => ({
  stages: draft.map((r, index) => ({
    ...(r.id ? { id: r.id } : {}),
    format: r.format,
    label: r.label || '',
    // What the screen shows, not what the row last held: the last stage reads
    // "Nobody advances" (0) and GSL "fixed at two" (production walk, 28
    // September 2026).
    advances: index === draft.length - 1 ? 0
      : r.format === 'gsl' ? 2 : (Number(r.advances) || 0),
    groups: GROUPABLE.has(r.format) ? (Number(r.groups) || 0) : 0,
    // Converted before it leaves the browser, which is the only side that
    // knows which zone the organiser typed in.
    starts_at: r.starts_at ? toISO(r.starts_at) : '',
    ends_at: r.ends_at ? toISO(r.ends_at) : '',
    place_type: r.place_type || '',
    location: r.location || '',
    virtual_link: r.virtual_link || '',
    placement: index === 0 ? 'cross' : r.placement,
    direct_entrants: index === 0 ? [] : r.direct_entrants,
    settings: r.settings,
    rules: rulesPayload(r),
  })),
  // The links, naming their stages by position in this plan.
  progressions: draftLines
    .map((l, order) => ({ l, order, source: draft.findIndex(r => r.key === l.source),
                          target: draft.findIndex(r => r.key === l.target) }))
    .filter(x => x.source >= 0 && x.target >= 0)
    .map(({ l, order, source, target }) => ({
      ...(l.id ? { id: l.id } : {}), source, target,
      group: l.group === null || l.group === '' || l.group === undefined ? null : Number(l.group),
      place_from: Number(l.place_from) || 1, place_to: Number(l.place_to) || 0,
      side: l.side, carry_points: Boolean(l.carry_points), fire: l.fire, order,
    })),
});

export const blankRow = (key, format, br) => ({
  key, format, label: '', advances: format === 'round_robin' ? 2 : 0, groups: 0,
  starts_at: '', ends_at: '', place_type: '', location: '', virtual_link: '',
  placement: 'cross', direct_entrants: [], settings: defaultSettings(format, br),
  rules: {},
});

export const newLine = (k, source, target, placeTo = 2) => ({
  k, id: null, source, target, group: null, place_from: 1, place_to: placeTo,
  side: 'any', carry_points: false, fire: 'after_preview', fired: false,
});

/** The saved plan as the editor holds it. `toLocal` is the date field's shape. */
export const draftFromRows = (rows, br, toLocal) => rows.map(r => ({
  key: String(r.id),
  // The id is how the server knows a drawn stage is still the same stage (it
  // keeps what was played on it); a new row has none.
  id: r.id,
  drawn: isDrawn(r),
  closed: r.status === 'complete',
  format: r.format, label: ownName(r.label),
  advances: r.advances, groups: r.groups,
  // Read back what was SET on the stage, never what it inherited.
  starts_at: toLocal(r.starts_at) || '',
  ends_at: toLocal(r.ends_at) || '',
  place_type: r.place_type || '',
  location: r.location || '',
  virtual_link: r.virtual_link || '',
  placement: r.placement || 'cross',
  direct_entrants: r.direct_entrants || [],
  settings: { ...defaultSettings(r.format, br), ...(r.settings || {}) },
  // The stage's own scoring. It was never sent back, so saving the plan wiped
  // whatever a stage had (P0, 16 October 2026).
  rules: r.rules || {},
}));

export const draftLinesFrom = (lines, newKey) => lines.map(l => ({
  k: newKey(), id: l.id || null, source: String(l.source), target: String(l.target),
  group: l.group ?? null, place_from: l.place_from, place_to: l.place_to, side: l.side,
  carry_points: Boolean(l.carry_points), fire: l.fire, fired: Boolean(l.fired_at),
}));
