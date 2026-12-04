#!/usr/bin/env node
/**
 * A date range is the timing model's, never a screen's (design review, inbox 629).
 *
 * `formatDateRange` in src/lib/datetime.js says a one-day thing once ("Dec 9,
 * 2026") and follows the reader's chosen date format. Six places wrote their own
 * `${formatDate(a)} - ${formatDate(b)}`, so every one-day tournament on the
 * listing read "Nov 20, 2026 - Nov 20, 2026". This names any hand-built range.
 *
 * A line that has to build one itself (it already handled the one-day case above
 * it) says so with `// range-ok: <reason>` on the same line or the line before.
 *
 *   node scripts/check-date-ranges.mjs
 *   node scripts/check-date-ranges.mjs --self-test
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(HERE, '..', 'src');
const SHAPE = /\$\{\s*(?:formatDate|fmtDate|formatDay)\([^`]*?\}\s*(?:-|to|\u2013)\s*\$\{\s*(?:formatDate|fmtDate|formatDay)\(/;
const HOME = path.join('src', 'lib', 'datetime.js');

export function findRanges(text) {
  const lines = text.split(/\r?\n/);
  const hits = [];
  lines.forEach((line, i) => {
    if (!SHAPE.test(line)) return;
    if (/range-ok:/.test(line) || /range-ok:/.test(lines[i - 1] || '')) return;
    if (/^\s*(\/\/|\*)/.test(line)) return;
    hits.push(i + 1);
  });
  return hits;
}

function selfTest() {
  const cases = [
    ['a hand-built range is caught', 'const r = `${formatDate(s)} - ${formatDate(e)}`;', 1],
    ['the shared one passes', 'const r = formatDateRange(s, e);', 0],
    ['a marked line passes', '// range-ok: one-day handled above\nconst r = `${formatDate(a)} - ${formatDate(b)}`;', 0],
    ['a comment that shows the shape passes', '// was `${formatDate(s)} - ${formatDate(e)}`', 0],
  ];
  let fail = 0;
  for (const [name, text, want] of cases) {
    const got = findRanges(text).length;
    if (got !== want) { fail += 1; console.log(`  FAIL ${name}: ${got}, wanted ${want}`); }
  }
  console.log(`self-test: ${cases.length - fail} of ${cases.length} cases pass, ${fail} fail`);
  process.exit(fail ? 1 : 0);
}

function walk(dir, out) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, e.name);
    if (e.isDirectory()) walk(abs, out);
    else if (/\.(js|jsx)$/.test(e.name)) out.push(abs);
  }
  return out;
}

if (process.argv.includes('--self-test')) selfTest();
else {
  const found = [];
  for (const file of walk(SRC, [])) {
    const rel = path.relative(path.join(HERE, '..'), file);
    if (rel === HOME) continue;
    for (const line of findRanges(fs.readFileSync(file, 'utf8'))) found.push(`${rel}:${line}`);
  }
  found.forEach((f) => console.log(`  ${f}`));
  console.log(`${found.length} hand-built date range(s)`);
  process.exit(found.length ? 1 : 0);
}
