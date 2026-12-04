/**
 * Every t()/tt() key a screen asks for must exist in English, French AND
 * Portuguese.
 *
 * dict-parity.mjs proves the three dictionaries are the same size. That is not
 * the same question: a key can be absent from all three and the parity check
 * stays green while the page falls back to the English written at the call
 * site. "Don't have an account?" sat under a fully translated French login
 * form for months for exactly this reason.
 *
 *   node scripts/check-keys.mjs [file ...]
 *
 * With no arguments it walks every .js under src/.
 */
import fs from 'node:fs';
import path from 'node:path';

import { dictionaries } from '../src/i18n/dictionaries.js';
// Record-page metadata keeps its own en/fr/pt table (src/lib/seoRecordCopy.js,
// inbox 380), read on the server where the dictionaries are not loaded. A key
// there counts, and the table must carry every key in all three languages:
// recordCopy falls back to English for a missing one, which is silent.
import { RECORD_COPY } from '../src/lib/seoRecordCopy.js';
const inRecordCopy = (lang, key) => Boolean(
  RECORD_COPY[lang]?.[key] || (RECORD_COPY[lang]?.[`${key}.one`] && RECORD_COPY[lang]?.[`${key}.other`]));

const LANGS = ['en', 'fr', 'pt'];

const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
  const full = path.join(dir, e.name);
  if (e.isDirectory()) return walk(full);
  return e.name.endsWith('.js') || e.name.endsWith('.jsx') ? [full] : [];
});

const files = process.argv.slice(2).length ? process.argv.slice(2) : walk('src');

// Both quote styles, because a key containing an apostrophe has to be written
// double-quoted, and that is precisely the one that got missed.
const CALL = /\b(?:tt|t)\(\s*(?:"([^"]+)"|'([^']+)')/g;

// A key held in a table rather than written at the call.
//
//   const ROWS = [
//     { field: 'won', key: 'studio.rv.statWins', fallback: 'Wins' },
//   ];
//   ... tt(row.key, row.fallback)
//
// The call site says `tt(row.key, ...)`, which carries no literal, so CALL
// above sees nothing and the checker reports clean while four labels are
// English in French and Portuguese. That is the SECOND time a key has been
// invisible to this checker: the first was a key containing an apostrophe,
// which had to be double quoted. A shape that hides a key twice gets caught
// rather than remembered.
//
// Deliberately narrow: a `key` naming a dotted identifier, with a `fallback`
// beside it on the same line, which is the shape this codebase writes and not
// a generic property called key.
const TABLE = /\bkey:\s*(?:"([^"]+)"|'([^']+)')\s*,\s*fallback:/g;

// The THIRD shape that hid a key: `apiMessage(tt, err, 'mk.notListed', '...')`.
// The key is the third argument, so CALL above never sees it, and a refusal
// then falls back to English in French and Portuguese without anybody
// noticing. Found on 12 September when 25 raw server strings were moved
// through apiMessage and two of the keys written for them did not exist.
const API_MESSAGE = /\bapiMessage\(\s*\w+\s*,\s*[^,]+,\s*(?:"([^"]+)"|'([^']+)')/g;

// The FOURTH shape: a key and its English closing an array, handed to tt()
// through variables: `[['paste', 'intake.paste', 'Paste rows'], ...].map(([v, key,
// fallback]) => tt(key, fallback))`. The import panel's three source chips were
// English on every French and Portuguese page (translation pass, 4 December
// 2026) while this checker read 0 missing. The English must start with a capital
// so a file name or a CSS class beside a dotted string is not read as one.
const PAIR = /[[,]\s*(?:"([^"\s]+)"|'([^'\s]+)')\s*,\s*(?:"[A-Z][^"]*"|'[A-Z][^']*')\s*\]/g;

// A key written inside a comment is documentation, not a call. Without this
// the checker reports its own examples as missing translations, which is how a
// checker teaches people to ignore it.
const stripComments = (src) => src
  .split('\n')
  .map((line) => {
    const at = line.indexOf('//');
    if (at === -1) return line;
    if (at > 0 && line[at - 1] === ':') return line;   // a URL, not a comment
    return line.slice(0, at);
  })
  .join('\n')
  .replace(/\/\*[\s\S]*?\*\//g, '');

let gaps = 0;
let checked = 0;
for (const file of files) {
  const src = stripComments(fs.readFileSync(file, 'utf8'));
  for (const m of [...src.matchAll(CALL), ...src.matchAll(TABLE), ...src.matchAll(API_MESSAGE), ...src.matchAll(PAIR)]) {
    const key = m[1] ?? m[2];
    // A key is a dotted identifier with no whitespace: `ui.x.y`, `api.CODE`,
    // `tEdit.name`. A sentence caught by the regex is some other function
    // called `t`, and every sentence has a space in it.
    //
    // This was a prefix allowlist, which is why it reported 0 missing while
    // skipping every namespace nobody had thought to add: tEdit, club,
    // eventEdit, org, safety, req, needsAccount. An allowlist of prefixes
    // silently stops covering the code the moment somebody names a new one,
    // and the check that says "0 missing" is the one nobody re-reads.
    if (!/^[A-Za-z][\w-]*(\.[\w-]+)+$/.test(key)) continue;
    checked += 1;
    const missing = LANGS.filter(l => !dictionaries[l][key] && !inRecordCopy(l, key));
    if (missing.length) {
      gaps += 1;
      console.log(`MISSING ${missing.join(',')}  ${key}   (${file})`);
    }
  }
}

for (const key of Object.keys(RECORD_COPY.en)) {
  for (const l of LANGS) {
    if (!RECORD_COPY[l]?.[key]) {
      gaps += 1;
      console.log(`MISSING ${l}  ${key}   (src/lib/seoRecordCopy.js)`);
    }
  }
}

console.log(`${checked} keys checked, ${gaps} missing`);
process.exit(gaps ? 1 : 0);
