// What a stage row offers: only what its format uses, and only choices that
// can be saved. Pure (scripts/test-stage-planner.mjs).
//
// What a format reads is the server's catalogue (`uses`); the narrowing by a
// stage's own switches below is the same as `stage_settings.uses_of`, because
// a draft has not been asked about yet.

import { GROUPABLE, TABLE, UNDECIDED } from './model.js';

const thresholded = (format, settings) => ['single_elimination', 'double_elimination', 'bracket_groups'].includes(format)
  && Number(settings?.threshold) > 1;

export const usesOf = (catalogue, row, { fed = false, field = null } = {}) => {
  const entry = catalogue.find(f => f.key === row.format);
  const out = new Set(entry?.uses || []);
  const s = row.settings || {};
  if (thresholded(row.format, s)) ['final_length', 'third_place', 'every_place'].forEach(u => out.delete(u));
  if (s.every_place || (field !== null && field < 4)) out.delete('third_place');
  if (fed) out.delete('seeding');
  return out;
};

export const hasGroups = row => (row.format === 'gsl' || row.format === 'bracket_groups' || Number(row.groups) > 1);

/** How many groups a stage of `field` entrants is played in; null unknown. */
export const groupCount = (row, field) => {
  if (row.format === 'gsl') return field === null ? null : Math.max(Math.floor(field / 4), 1);
  const groups = Number(row.groups) || 0;
  if (row.format === 'bracket_groups' && groups < 2) {
    if (field === null) return null;
    return Math.max(1, Math.ceil(field / (Number(row.settings?.group_size) || 4)));
  }
  return Math.max(groups, 1);
};

export const groupSizes = (field, groups) => {
  const low = Math.floor(field / groups);
  return { low, high: Math.ceil(field / groups) };
};

/** The Groups box: 0 is one group, then every count that leaves two or more
 *  in each, and whatever the stage already holds. */
export const groupChoices = (row, field) => {
  if (!GROUPABLE.has(row.format)) return [];
  const current = Number(row.groups) || 0;
  const top = field === null ? 16 : Math.min(64, Math.floor(field / 2));
  const counts = [];
  for (let g = 2; g <= Math.min(top, 16); g += 1) counts.push(g);
  if (top >= 32) counts.push(32);
  if (current > 1 && !counts.includes(current)) counts.push(current);
  return [0, ...counts.sort((a, b) => a - b)];
};

/** The "How many go through" box, per group (or lobby) where there are some. */
export const throughChoices = (row, field, current) => {
  if (row.format === 'gsl') return [2];
  const groups = hasGroups(row) ? (groupCount(row, field) || 1) : 1;
  const most = field === null ? 32 : Math.floor(field / groups);
  const out = [];
  if (hasGroups(row)) {
    for (let n = 1; n <= Math.min(most, 8); n += 1) out.push(n);
  } else {
    for (let n = 1; n <= most && n <= 128; n *= 2) out.push(n);
    if (field !== null && field <= 128 && TABLE.has(row.format) && !out.includes(field)) out.push(field);
  }
  const now = Number(current) || 0;
  if (now && !out.includes(now)) out.push(now);
  return out.sort((a, b) => a - b);
};

/** A link that says nothing but "the top N go on to the next stage". */
export const isPlainLine = (line, sourceIndex, targetIndex) => targetIndex === sourceIndex + 1
  && Number(line.place_from) === 1 && (line.group === null || line.group === undefined || line.group === '')
  && line.side === 'any' && !line.carry_points && line.fire === 'after_preview';

/** A plan that is only a chain reads as a list; anything else gets the map. */
export const plainChain = (stages, lines, key) => lines.every(l => {
  const si = stages.findIndex(r => String(r[key]) === String(l.source));
  const ti = stages.findIndex(r => String(r[key]) === String(l.target));
  return isPlainLine(l, si, ti);
}) && stages.every(r => lines.filter(l => String(l.source) === String(r[key])).length <= 1);

/**
 * Trade stage `index` with its neighbour. In a plain chain the numbers belong
 * to the step, not to the stage: the top 4 still go from the first to the
 * second, whichever two those now are. A link left behind would have the first
 * stage waiting for the one after it.
 */
export const tradeStages = (stages, lines, index, to) => {
  const next = [...stages];
  [next[index], next[to]] = [next[to], next[index]];
  if (!plainChain(stages, lines, 'key')) return { stages: next, lines };
  const at = key => stages.findIndex(r => r.key === key);
  return {
    stages: next.map((r, i) => (i === index || i === to ? { ...r, advances: stages[i].advances } : r)),
    lines: lines.map(l => ({ ...l, source: next[at(l.source)].key, target: next[at(l.target)].key })),
  };
};

/** Take a stage out. In a plain chain the one before it then feeds the one after. */
export const dropStage = (stages, lines, index) => {
  const { key } = stages[index];
  const into = lines.find(l => l.target === key);
  const out = lines.find(l => l.source === key);
  const joined = into && out && !into.fired && plainChain(stages, lines, 'key');
  return {
    stages: stages.filter((_, i) => i !== index),
    lines: lines.filter(l => l.source !== key && (l.target !== key || joined))
      .map(l => (l.target === key ? { ...l, target: out.target } : l)),
  };
};

/** Whether a trade keeps every link pointing at a later stage. */
export const mayTrade = (stages, lines, index, to) => {
  if (!stages[index] || !stages[to] || stages[index].drawn || stages[to].drawn) return false;
  if (plainChain(stages, lines, 'key')) return true;
  const [first, second] = index < to ? [index, to] : [to, index];
  return !lines.some(l => l.source === stages[first].key && l.target === stages[second].key);
};

/**
 * The formats a stage can be (K64): everything, unless the stages that feed it
 * only lead into some formats. A source whose list is empty (a knockout that
 * stops early can still feed) narrows nothing; the server checks the save.
 */
export const formatChoices = (catalogue, row, sources = []) => catalogue.filter(f => {
  if (f.key === row.format) return true;
  return sources.every(source => {
    const list = catalogue.find(c => c.key === source.format)?.can_feed_into || [];
    return !list.length || list.includes(f.key);
  });
});

/** Where a link out of stage `index` may go (K63): only later stages, and only
 *  formats this one leads into. */
export const linkTargets = (catalogue, draft, index) => {
  const list = catalogue.find(f => f.key === draft[index]?.format)?.can_feed_into || [];
  return draft.filter((r, i) => i > index
    && (r.format === UNDECIDED || !list.length || list.includes(r.format)));
};
