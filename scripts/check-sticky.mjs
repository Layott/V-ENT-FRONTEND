/**
 * check-sticky.mjs - a page wrapper that hides its sideways overflow stops everything sticky inside it.
 *
 * `overflow-x: hidden` makes the browser compute `overflow-y: auto`, so the wrapper becomes a scroll box
 * of its own. It never scrolls (the page does), and a `position: sticky` bar inside it sticks to a box that
 * does not move: it simply scrolls away. Found twice: `html, body` in globals.css, then 65 page wrappers
 * (inbox 724, 24 December 2026). `overflow-x: clip` cuts the same overflow and makes no scroll box.
 *
 *   node scripts/check-sticky.mjs             0 expected
 *   node scripts/check-sticky.mjs --self-test
 *
 * Left alone: a rule that really scrolls downwards (`overflow-y: auto | scroll` beside it), and one that
 * states `overflow-y: hidden`, which is a box cut on both sides on purpose. In globals.css `html, body` may
 * keep `hidden` for browsers without `clip` as long as a later `body` rule says `clip`.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const blank = (css) => css.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' '));

export function faults(css) {
  const text = blank(css);
  const bodyClips = /(^|[}\s])body\s*\{[^{}]*overflow-x\s*:\s*clip/.test(text);
  const found = [];
  for (const m of text.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const [, selector, rules] = m;
    // The last value wins, so `hidden` with `clip` after it is the fallback written properly.
    const across = [...rules.matchAll(/overflow-x\s*:\s*([a-z]+)/g)].map((x) => x[1]).pop();
    if (across !== 'hidden') continue;
    if (/overflow-y\s*:\s*(auto|scroll|hidden)/.test(rules)) continue;
    const name = selector.trim().replace(/\s+/g, ' ');
    if (/^html\s*,\s*body$/.test(name) && bodyClips) continue;
    const start = m.index + selector.length - selector.trimStart().length;
    found.push({ line: text.slice(0, start).split('\n').length, name });
  }
  return found;
}

const CASES = [
  ['a page wrapper that hides', '.pageContainer { min-height: 100vh; overflow-x: hidden; }', 1],
  ['the same inside a media query', '@media (max-width: 720px) { .page { overflow-x: hidden; } }', 1],
  ['clip', '.pageContainer { overflow-x: clip; }', 0],
  ['hidden with clip after it', '.page { overflow-x: hidden; overflow-x: clip; }', 0],
  ['clip undone by hidden after it', '.page { overflow-x: clip; overflow-x: hidden; }', 1],
  ['a side menu that really scrolls', '.side { overflow-y: auto; overflow-x: hidden; }', 0],
  ['a box cut on both sides', '.crop { overflow-x: hidden; overflow-y: hidden; }', 0],
  ['only named in a comment', '/* .page { overflow-x: hidden; } */ .page { color: red; }', 0],
  ['html and body with the body rule', 'html,\nbody { overflow-x: hidden; }\nbody { overflow-x: clip; }', 0],
  ['html and body without it', 'html, body { overflow-x: hidden; }', 1],
];

if (process.argv.includes('--self-test')) {
  let bad = 0;
  for (const [what, css, want] of CASES) {
    const got = faults(css).length;
    if (got !== want) { bad += 1; console.log(`FAIL ${what}: wanted ${want}, got ${got}`); }
  }
  console.log(`${CASES.length - bad} of ${CASES.length} cases hold`);
  process.exit(bad ? 1 : 0);
}

const files = readdirSync('src', { recursive: true }).filter((f) => f.endsWith('.css'));
let count = 0;
for (const file of files) {
  for (const f of faults(readFileSync(join('src', file), 'utf8'))) {
    count += 1;
    console.log(`src/${file.replaceAll('\\', '/')}:${f.line} ${f.name} hides sideways overflow: use overflow-x: clip`);
  }
}
console.log(`${count} wrapper(s) that stop sticky bars, ${files.length} stylesheets read`);
process.exit(count ? 1 : 0);
