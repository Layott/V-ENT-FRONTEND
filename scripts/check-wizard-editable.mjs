// Everything the create wizard sends can be changed again on the edit page.
//
// CEO, 12 November 2026: "everything set at creation is editable after". Said
// again on 11 December 2026 (inbox 665): "basically everything that i had to do
// while creating the tournament should still be editable, every single thing".
// The wizard grew fields (series, hide location, prize rows, sponsors, league
// points) and the edit page did not follow. A fault seen twice gets a catcher.
//
// Reads the field list the wizard appends to its request, and fails on any
// field the edit page neither handles nor has listed below as edited
// elsewhere, with the reason. Comments are stripped first: a field named only
// in a comment is not handled (the same trap as a checker reading a list).
//
//   node scripts/check-wizard-editable.mjs
//   node scripts/check-wizard-editable.mjs --self-test

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WIZARD = path.join(HERE, '..', 'src', 'components', 'create-tournament-component', 'CreateTournamentComponent.js');
const EDIT = path.join(HERE, '..', 'src', 'app', 'tournaments', 'edit-tournament', 'page.js');

// The wizard says one thing and the edit page sends another for these.
export const ALIASES = {
  game: 'tournament_game',
  game_id: 'tournament_game',               // the game is picked by name
  min_number_of_participants: 'min_number_of_teams',
  max_number_of_participants: 'max_number_of_teams',
  entry_type: 'entry_fee',                  // Free or Paid
  // Hiding the venue stores no venue (create writes location = null), so the
  // edit page's venue field, emptied, is the same act. No separate flag exists.
  hide_location: 'tournament_location',
};

// Edited somewhere else on purpose, each with where.
export const EDITED_ELSEWHERE = {
  game_settings: 'the Game settings panel in the manage console (GameSettingsPanel)',
  staff: 'the Staff panel in the manage console (StaffPanel)',
  is_draft: 'publishing a draft is an action, not a detail',
};

export function stripComments(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}

/** The names the wizard appends: `formDataToSend.append('name', ...)`. */
export function wizardFields(source) {
  const own = stripComments(source);
  return [...new Set([...own.matchAll(/formDataToSend\.append\(\s*'([a-z0-9_]+)'/g)].map((m) => m[1]))];
}

/** The text between the braces that open at `from`, braces balanced. */
function block(source, from) {
  const open = source.indexOf('{', from);
  if (open < 0) return '';
  let depth = 0;
  for (let i = open; i < source.length; i += 1) {
    if (source[i] === '{') depth += 1;
    else if (source[i] === '}') { depth -= 1; if (depth === 0) return source.slice(open + 1, i); }
  }
  return '';
}

/**
 * What the edit page really submits, read from where it builds the request:
 * the keys of the form it loads (`const shaped = {...}`), the keys it sets on
 * the extra parts (`more.name =`), what it appends to the FormData
 * (`fd.append('name'`), what it sets on the JSON body (`payload.name =`) and
 * the social link names it lists. A name in a label, a hint or a comment is
 * none of these, so it does not count.
 */
export function editSends(editSource) {
  const src = stripComments(editSource);
  const sent = new Set();
  const shapedAt = src.indexOf('const shaped');
  if (shapedAt >= 0) {
    // Top-level keys only: depth 0 inside the object.
    const body = block(src, shapedAt);
    let depth = 0; let line = '';
    for (const ch of body) {
      if (ch === '{' || ch === '(' || ch === '[') depth += 1;
      if (ch === '}' || ch === ')' || ch === ']') depth -= 1;
      if (ch === '\n' && depth === 0) { const m = /^\s*([a-z_][a-z0-9_]*)\s*:/.exec(line); if (m) sent.add(m[1]); line = ''; } else line += ch;
    }
    const m = /^\s*([a-z_][a-z0-9_]*)\s*:/.exec(line); if (m) sent.add(m[1]);
  }
  for (const m of src.matchAll(/\bmore\.([a-z0-9_]+)\s*=/g)) sent.add(m[1]);
  for (const m of src.matchAll(/\bpayload\.([a-z0-9_]+)\s*=/g)) sent.add(m[1]);
  for (const m of src.matchAll(/\bfd\.append\(\s*'([a-z0-9_]+)'/g)) sent.add(m[1]);
  for (const m of src.matchAll(/\[\s*'([a-z0-9_]+_link)'\s*,/g)) sent.add(m[1]);
  return sent;
}

export function missing(wizardSource, editSource, aliases = ALIASES, elsewhere = EDITED_ELSEWHERE) {
  const sent = editSends(editSource);
  return wizardFields(wizardSource).filter((field) => {
    if (elsewhere[field]) return false;
    return !sent.has(aliases[field] || field);
  });
}

function selfTest() {
  const wizard = "formDataToSend.append('tournament_title', a);\nformDataToSend.append('brand_new_field', b);\nformDataToSend.append('game_settings', c);";
  const shaped = (extra = '') => `const shaped = {\n  tournament_title: t.x || '',\n${extra}};\n`;
  let bad = 0;
  const fail = (m) => { console.log('FAIL: ' + m); bad += 1; };
  const eq = (got, want, why) => { if (got.join() !== want) fail(`${why}: wanted [${want}] got [${got.join()}]`); };
  eq(missing(wizard, shaped()), 'brand_new_field', 'a field the edit page does not send is named');
  eq(missing(wizard, shaped() + "// brand_new_field is handled\n/* brand_new_field */"), 'brand_new_field', 'a comment does not count');
  eq(missing(wizard, shaped() + "<span className={styles.label}>{tt('k', 'brand_new_field')}</span>"), 'brand_new_field', 'a label does not count');
  eq(missing(wizard, shaped() + "const w = { brand_new_field: 1 };"), 'brand_new_field', 'an unrelated object key does not count');
  eq(missing(wizard, shaped("  brand_new_field: '',\n")), '', 'a key of the loaded form counts');
  eq(missing(wizard, shaped() + "more.brand_new_field = 1;"), '', 'a key set on the extra parts counts');
  eq(missing(wizard, shaped() + "fd.append('brand_new_field', x);"), '', 'a FormData append counts');
  eq(missing("formDataToSend.append('game', a);", shaped("  tournament_game: '',\n")), '', 'an alias counts');
  eq(missing("formDataToSend.append('game_settings', a);", ''), '', 'a field edited elsewhere is allowed');
  eq(missing("formDataToSend.append('tournament_titlex', a);", shaped()), 'tournament_titlex', 'a longer name does not match a shorter one');
  eq(missing("formDataToSend.append('facebook_link', a);", shaped() + "const S = [['facebook_link', 'Facebook']];"), '', 'a listed social link counts');
  if (bad) process.exit(1);
  console.log('wizard-editable self-test: 11 cases pass');
}

if (process.argv.includes('--self-test')) {
  selfTest();
} else {
  const left = missing(fs.readFileSync(WIZARD, 'utf8'), fs.readFileSync(EDIT, 'utf8'));
  if (left.length) {
    console.log(`wizard-editable: ${left.length} wizard field(s) cannot be changed on the edit page: ${left.join(', ')}`);
    console.log('Add the field to src/app/tournaments/edit-tournament/page.js, or list it in EDITED_ELSEWHERE with where it is edited.');
    process.exit(1);
  }
  console.log(`wizard-editable: all ${wizardFields(fs.readFileSync(WIZARD, 'utf8')).length} wizard fields can be changed after creation (0 missing)`);
}
