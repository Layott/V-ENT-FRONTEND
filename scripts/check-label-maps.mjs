// A screen that writes its own list of English labels and renders it raw.
//
// The French and Portuguese pass (4 December 2026) found five of these on one
// walk: the tournament console's status ("Registration Open"), My tournaments,
// both disputes pages and the admin role names in the sidebar. Each was a
// `const STATUS_LABELS = { open: 'Open', ... }` read as `STATUS_LABELS[x]`, so
// the English went straight onto a French page while a translated model of the
// same words (lib/labels.js, lib/tournamentStatus.js) sat unused. The owner's
// model rule says screens ask the model and never keep a copy; this is what
// holds it.
//
// Flags a `const NAME_LABEL(S) = { key: 'Text', ... }` whose values are plain
// strings, read as `NAME[...]` anywhere outside a tt(...) call. A map of
// [key, English] pairs handed to tt() is fine, and so is a map of brand names
// (Facebook, TikTok), which read the same in every language.
//
//   node scripts/check-label-maps.mjs
//   node scripts/check-label-maps.mjs --self-test

import fs from 'node:fs';
import path from 'node:path';

const BRANDS = new Set(['Facebook', 'Twitter', 'Twitter / X', 'X', 'Instagram', 'YouTube', 'Twitch',
  'Kick', 'TikTok', 'Bigo Live', 'Discord', 'WhatsApp', 'Telegram', 'Snapchat', 'LinkedIn', 'Reddit']);

const MAP = /^const ([A-Z][A-Z0-9_]*_LABELS?) = \{([\s\S]*?)^\};?/gm;
const VALUE = /:\s*(['"])((?:\\.|(?!\1).)*)\1\s*,?\s*$/;

export function findingsIn(source, file = 'fixture.js') {
  const out = [];
  for (const m of source.matchAll(MAP)) {
    const [, name, body] = m;
    const values = body.split('\n').map((line) => line.match(VALUE)).filter(Boolean).map((v) => v[2]);
    if (!values.length) continue; // pairs or objects, not bare strings
    if (values.every((v) => BRANDS.has(v))) continue;
    const reads = [...source.matchAll(new RegExp(`${name}\\[`, 'g'))];
    for (const r of reads) {
      const lineStart = source.lastIndexOf('\n', r.index) + 1;
      const before = source.slice(lineStart, r.index);
      // Inside tt( ... ) on the same line: the map only supplies a fallback.
      if (/\btt\(\s*[^)]*$/.test(before) || /\btt\([^)]*,\s*$/.test(before)) continue;
      if (/^\s*\/\/|^\s*\*/.test(before)) continue; // a comment naming it
      const line = source.slice(0, r.index).split('\n').length;
      out.push({ file, line, name, sample: values.find((v) => !BRANDS.has(v)) });
      break;
    }
  }
  return out;
}

function* walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'i18n' || entry.name === 'node_modules') continue;
      yield* walk(full);
    } else if (entry.name.endsWith('.js')) yield full;
  }
}

if (process.argv.includes('--self-test')) {
  const cases = [
    ['a status list rendered raw', `const STATUS_LABELS = {\n  open: 'Open',\n  resolved: 'Resolved'\n};\nconst x = <b>{STATUS_LABELS[d.status] || d.status}</b>;\n`, 1],
    ['a role list read into a variable', `const ROLE_LABEL = {\n  owner: 'Owner',\n};\nconst r = ROLE_LABEL[role];\n`, 1],
    ['the list only feeds a tt() fallback', `const ROLE_LABEL = {\n  owner: 'Owner',\n};\nconst r = tt(\`role.\${role}\`, ROLE_LABEL[role] || 'Member');\n`, 0],
    ['key and English pairs handed to tt', `const SECTION_LABELS = {\n  about: ['site.about', 'About'],\n};\nconst [k, en] = SECTION_LABELS[s];\n`, 0],
    ['brand names read the same everywhere', `const SOCIAL_LABELS = {\n  twitter: 'Twitter',\n  youtube: 'YouTube'\n};\nconst x = SOCIAL_LABELS[k];\n`, 0],
    ['a comment naming the old map', `const STATUS_LABELS = {\n  open: 'Open',\n};\n// STATUS_LABELS[x] was English\n`, 0],
  ];
  let failed = 0;
  for (const [label, src, want] of cases) {
    const got = findingsIn(src).length;
    if (got !== want) { failed += 1; console.error(`FAIL ${label}: ${got} finding(s), wanted ${want}`); }
  }
  console.log(`self-test: ${cases.length - failed} of ${cases.length} cases pass, ${failed} fail`);
  process.exit(failed ? 1 : 0);
}

const root = path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..', 'src');
const findings = [];
for (const file of walk(root)) {
  findings.push(...findingsIn(fs.readFileSync(file, 'utf8'), path.relative(path.join(root, '..'), file)));
}
for (const f of findings) {
  console.log(`  ${f.file}:${f.line} ${f.name} renders its own English ("${f.sample}"); ask the label model (lib/labels.js) instead`);
}
console.log(`${findings.length} screen label list(s) rendered without translation`);
process.exit(findings.length ? 1 : 0);
