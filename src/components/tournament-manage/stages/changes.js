// What somebody else did to the plan while it was open here: the plan as it was
// when the draft was made against the plan as it is stored now. Pure
// (scripts/test-stage-planner.mjs); words.js says it.

const FIELDS = [
  ['label', ['label']], ['format', ['format']], ['groups', ['groups']], ['advances', ['advances']],
  ['rules', ['rules']], ['when', ['starts_at', 'ends_at']],
  ['where', ['place_type', 'location', 'virtual_link']], ['placement', ['placement']],
  ['direct', ['direct_entrants']],
];

// The server stores objects in no fixed order, and nothing, '' and {} say the same.
const flat = value => {
  if (value === null || value === undefined || value === '') return null;
  if (Array.isArray(value)) return value.length ? value.map(flat) : null;
  if (typeof value !== 'object') return value;
  const keys = Object.keys(value).sort().filter(k => flat(value[k]) !== null);
  return keys.length ? keys.map(k => [k, flat(value[k])]) : null;
};
const same = (a, b) => JSON.stringify(flat(a)) === JSON.stringify(flat(b));

const linkShape = lines => lines.map(l => [l.source, l.target, l.group ?? null, l.place_from, l.place_to,
  l.side, Boolean(l.carry_points), l.fire].join('|')).sort().join(' ');

export const planChanges = (was, wasLines, now, nowLines) => {
  const out = [];
  now.forEach((row, at) => {
    const old = was.find(r => r.id === row.id);
    if (!old) {
      out.push({ kind: 'added', row, at });
      return;
    }
    const fields = FIELDS.filter(([, names]) => names.some(n => !same(old[n], row[n]))).map(([key]) => key);
    const before = old.settings || {};
    const after = row.settings || {};
    if (!same(before.best_of, after.best_of)) fields.push('best_of');
    if (!same({ ...before, best_of: null }, { ...after, best_of: null })) fields.push('settings');
    if (fields.length) out.push({ kind: 'changed', old, row, at, fields });
  });
  was.filter(old => !now.some(r => r.id === old.id)).forEach(row => out.push({ kind: 'removed', row }));
  const order = list => list.filter(r => was.some(o => o.id === r.id) && now.some(n => n.id === r.id))
    .map(r => r.id).join(',');
  if (order(was) !== order(now)) out.push({ kind: 'order' });
  if (linkShape(wasLines) !== linkShape(nowLines)) out.push({ kind: 'links', lines: nowLines });
  return out;
};
