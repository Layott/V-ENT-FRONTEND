#!/usr/bin/env node
/**
 * An empty list blames the filters only when a filter is set (4 December 2026).
 *
 * "No tournaments match your filters", then "No events match these filters",
 * both shown to a first visitor who had filtered nothing (inbox 629, the second
 * one seen on the Android emulator). The sweep after found three more: the
 * community challenges list and the profile Activity tables. Telling somebody
 * they narrowed a list they never touched reads as a fault of theirs, and hides
 * the real answer, which is that nothing is there yet.
 *
 * Every "match these / your / the filters" message must sit on the true side
 * of a condition that names a filters flag (filtersSet, scrimFiltersSet,
 * hasActiveFilters, hasFilters). Where the message is honest for another reason,
 * say why in an `empty-blame: <reason>` comment just before it.
 *
 *   node scripts/check-empty-blame.mjs
 *   node scripts/check-empty-blame.mjs --self-test
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(HERE, '..', 'src');
const MESSAGE = /(["'`])[^"'`\n]*match (?:these|your|the) filters[^"'`\n]*\1/gi;
const FLAG = /(?:filtersSet|FiltersSet|hasActiveFilters|hasFilters)\b/;
const LOOKBACK = 400;

/** Blank out comments, keeping offsets and newlines, except empty-blame notes. */
function stripComments(text) {
  const blank = (m) => (/empty-blame:/.test(m) ? m : m.replace(/[^\n]/g, ' '));
  return text
    .replace(/\/\*[\s\S]*?\*\//g, blank)
    .replace(/(^|[^:"'`\\])\/\/[^\n]*/g, (m, pre) => pre + blank(m.slice(pre.length)));
}

/** The condition of the nearest ternary or && before `at`, as text. */
function guardBefore(text, at) {
  const before = text.slice(Math.max(0, at - LOOKBACK), at);
  // Last `?` that is a ternary, not `?.` or `??`.
  let q = -1;
  for (let i = before.length - 1; i >= 0; i -= 1) {
    if (before[i] === '?' && before[i + 1] !== '.' && before[i + 1] !== '?' && before[i - 1] !== '?') { q = i; break; }
  }
  const and = before.lastIndexOf('&&');
  const ifAt = before.lastIndexOf('if (');
  const cut = Math.max(q, and, ifAt === -1 ? -1 : before.indexOf(')', ifAt));
  if (cut < 0) return '';
  const head = before.slice(0, cut);
  const stop = Math.max(head.lastIndexOf('{'), head.lastIndexOf(':'), head.lastIndexOf(';'),
    head.lastIndexOf('=>'), ifAt);
  return head.slice(stop + 1);
}

export function faults(source) {
  const text = stripComments(source);
  const out = [];
  for (const m of text.matchAll(MESSAGE)) {
    const near = text.slice(Math.max(0, m.index - LOOKBACK), m.index);
    if (/empty-blame:/.test(near)) continue;
    if (FLAG.test(guardBefore(text, m.index))) continue;
    out.push({ line: text.slice(0, m.index).split('\n').length, message: m[0].slice(1, -1) });
  }
  return out;
}

function selfTest() {
  const cases = [
    ['an unguarded message is caught',
      'if (rows.length === 0) return <p>{tt("k", "No events match your filters.")}</p>;', 1],
    ['a message behind filtersSet passes',
      '{filtersSet ? <>\n<p className={s.t}>{tt("k", "No tournaments match your filters")}</p></> : null}', 0],
    ['a guard on the wrong thing is caught',
      "{status === 'past' ? tt('a', 'None played.') : tt('k', 'No challenges match your filters.')}", 1],
    ['a named flag in a nested ternary passes',
      "{status === 'past' ? tt('a', 'None.') : scrimFiltersSet ? tt('k', 'No challenges match your filters.') : tt('b', 'None yet.')}", 0],
    ['hasActiveFilters with && passes',
      '{hasActiveFilters && <p>{tt("k", "No events match these filters.")}</p>}', 0],
    ['the message inside a comment is not a fault',
      '// "No events match these filters" is for an empty list\nconst a = 1;', 0],
    ['a marked exception passes',
      '{/* empty-blame: results only exist after a query */}\n{n === 0 ? <div>{tt("k", "match your filters. Try again.")}</div> : null}', 0],
    ['optional chaining is not taken for a guard',
      '{rows?.length === 0 && filters?.x ? null : <p>{tt("k", "No rows match your filters")}</p>}', 1],
  ];
  let fail = 0;
  for (const [name, src, want] of cases) {
    const got = faults(src).length;
    if (got !== want) { fail += 1; console.log(`  FAIL ${name}: ${got} found, ${want} expected`); }
  }
  console.log(`self-test: ${cases.length - fail} of ${cases.length} cases pass, ${fail} fail`);
  process.exit(fail ? 1 : 0);
}

function walk(dir, out) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, e.name);
    if (e.isDirectory()) { if (e.name !== 'i18n') walk(abs, out); } else if (/\.(js|jsx)$/.test(e.name)) out.push(abs);
  }
  return out;
}

if (process.argv.includes('--self-test')) selfTest();
else {
  let n = 0;
  for (const file of walk(SRC, [])) {
    for (const f of faults(fs.readFileSync(file, 'utf8'))) {
      n += 1;
      console.log(`  ${path.relative(path.join(HERE, '..'), file).replace(/\\/g, '/')}:${f.line}  "${f.message}"`);
    }
  }
  console.log(`${n} empty state(s) blaming filters that may not be set`);
  process.exit(n ? 1 : 0);
}
