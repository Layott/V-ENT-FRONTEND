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

// The wizard says one thing and the edit page another for these; the edit
// name must appear on the edit page.
export const ALIASES = {
  game: 'tournament_game',
  game_id: 'tournament_game',               // the game is picked by name
  min_number_of_participants: 'min_number_of_teams',
  max_number_of_participants: 'max_number_of_teams',
  entry_type: 'entry_fee',                  // Free or Paid
  prize_data: 'prize_distribution',         // the rows, edited by the prize step
  hide_location: 'hide_location',
};

// Edited somewhere else on purpose, each with where.
export const EDITED_ELSEWHERE = {
  game_settings: 'the Game settings panel in the manage console (GameSettingsPanel)',
  staff: 'the Staff panel in the manage console (StaffPanel)',
  is_draft: 'publishing a draft is an action, not a detail',
};

export function stripComments(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, '');
}

/** The names the wizard appends: `formDataToSend.append('name', ...)`. */
export function wizardFields(source) {
  const own = stripComments(source);
  return [...new Set([...own.matchAll(/formDataToSend\.append\(\s*'([a-z0-9_]+)'/g)].map((m) => m[1]))];
}

export function missing(wizardSource, editSource, aliases = ALIASES, elsewhere = EDITED_ELSEWHERE) {
  const edit = stripComments(editSource);
  const handled = (name) => new RegExp(`(^|[^a-zA-Z0-9_])${name}([^a-zA-Z0-9_]|$)`).test(edit);
  return wizardFields(wizardSource).filter((field) => {
    if (elsewhere[field]) return false;
    if (field === 'sponsor_names' || field === 'sponsor_types' || field === 'sponsor_usernames') return !handled(field);
    return !handled(aliases[field] || field);
  });
}

function selfTest() {
  const wizard = "formDataToSend.append('tournament_title', a);\nformDataToSend.append('brand_new_field', b);\nformDataToSend.append('game_settings', c);";
  const editOk = "const form = { tournament_title: '' };";
  let bad = 0;
  const fail = (m) => { console.log('FAIL: ' + m); bad += 1; };
  const a = missing(wizard, editOk);
  if (a.join() !== 'brand_new_field') fail('a field the edit page lacks must be named, got ' + a.join());
  const b = missing(wizard, editOk + "\n// brand_new_field is handled\n/* brand_new_field */");
  if (b.join() !== 'brand_new_field') fail('a field named only in a comment is not handled');
  const c = missing(wizard, editOk + "\nconst x = { brand_new_field: 1 };");
  if (c.length) fail('a handled field must pass, got ' + c.join());
  const d = missing("formDataToSend.append('game', a);", "tournament_game: ''");
  if (d.length) fail('an alias must pass, got ' + d.join());
  const e = missing("formDataToSend.append('game_settings', a);", '');
  if (e.length) fail('a field edited elsewhere must pass');
  const f = missing("formDataToSend.append('tournament_titlex', a);", "tournament_title: ''");
  if (f.join() !== 'tournament_titlex') fail('a longer name must not match a shorter one');
  if (bad) process.exit(1);
  console.log('wizard-editable self-test: 6 cases pass');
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
