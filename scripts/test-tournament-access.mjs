// What the tournament console shows each kind of helper (P7), and the words
// for a blueprint's schedule.
//
//   node scripts/test-tournament-access.mjs               the console tabs
//   node scripts/test-tournament-access.mjs --blueprints  the schedule words
//
// Design section 16, P7: "granular roles (structure, report, place entrants,
// standings, caster)". The server answers /access/ with the permissions the
// viewer holds; this is the one place that turns them into tabs, so a helper
// never sees a tab whose doors refuse them, and never lands on Actions.

import assert from 'node:assert/strict';
import { can, tabsFor, PERMISSION_KEYS } from '../src/lib/tournamentAccess.js';
import { scheduleSentence, nextEditionLine, pausedWords } from '../src/lib/blueprintSchedule.js';

const blueprints = process.argv.includes('--blueprints');
let passed = 0;
let failures = 0;
const test = (name, fn) => {
  try {
    fn();
    passed += 1;
    console.log(`  ok   ${name}`);
  } catch (err) {
    failures += 1;
    console.log(`  FAIL ${name}\n       ${err.message}`);
  }
};

const ALL_TABS = ['actions', 'match-control', 'participants', 'pictures', 'lineup', 'invitations', 'brackets',
  'run-of-show', 'production', 'reminders', 'money', 'stats'];
const helper = (permissions, extra = {}) => ({
  role: 'staff', can_manage: false, can_record_results: permissions.includes('report'),
  is_entrant: false, permissions, ...extra,
});

if (!blueprints) {
  test('the five permissions in the order the server writes them', () => {
    assert.deepEqual(PERMISSION_KEYS, ['structure', 'place', 'report', 'standings', 'caster']);
  });

  test('the organiser sees every tab', () => {
    const organiser = { role: 'organiser', can_manage: true, may_own: true, can_record_results: true,
      is_entrant: false, permissions: PERMISSION_KEYS };
    assert.deepEqual(tabsFor(organiser), ALL_TABS);
  });

  // The organisation's tournaments people run it; its money stays the
  // organiser's (inbox 645).
  test('an area holder sees every tab but money', () => {
    const holder = { role: 'org', can_manage: true, may_own: false, can_record_results: true,
      is_entrant: false, permissions: PERMISSION_KEYS };
    assert.deepEqual(tabsFor(holder), ALL_TABS.filter((tab) => tab !== 'money'));
  });

  // Anybody on the staff may take player pictures (inbox 660).
  test('report only sees match control', () => {
    assert.deepEqual(tabsFor(helper(['report'])), ['match-control', 'pictures']);
  });

  test('caster only sees production and run of show', () => {
    assert.deepEqual(tabsFor(helper(['caster'])), ['pictures', 'run-of-show', 'production']);
  });

  test('structure sees brackets alone when there is no battle royale', () => {
    assert.deepEqual(tabsFor(helper(['structure'])), ['pictures', 'brackets']);
  });

  test('structure sees match control and brackets with a battle royale', () => {
    assert.deepEqual(tabsFor(helper(['structure']), { battleRoyale: true }), ['match-control', 'pictures', 'brackets']);
  });

  // Who is in is `place` too (inbox 633): invitations, putting somebody in,
  // squads and the import all sit on the Invitations tab.
  test('place sees invitations and brackets when there is no battle royale', () => {
    assert.deepEqual(tabsFor(helper(['place'])), ['pictures', 'invitations', 'brackets']);
  });

  test('place sees match control, invitations and brackets with a battle royale', () => {
    assert.deepEqual(tabsFor(helper(['place']), { battleRoyale: true }),
      ['match-control', 'pictures', 'invitations', 'brackets']);
  });

  test('no other permission opens invitations', () => {
    for (const permission of ['structure', 'report', 'standings', 'caster']) {
      assert.ok(!tabsFor(helper([permission]), { battleRoyale: true }).includes('invitations'), permission);
    }
  });

  test('a battle royale does not open match control to a caster or standings helper', () => {
    assert.deepEqual(tabsFor(helper(['caster']), { battleRoyale: true }), ['pictures', 'run-of-show', 'production']);
    assert.deepEqual(tabsFor(helper(['standings']), { battleRoyale: true }), ['pictures', 'stats']);
  });

  test('standings sees player stats', () => {
    assert.deepEqual(tabsFor(helper(['standings'])), ['pictures', 'stats']);
  });

  test('a helper who also plays adds the lineup tab', () => {
    assert.deepEqual(tabsFor(helper(['report'], { is_entrant: true })), ['match-control', 'pictures', 'lineup']);
  });

  test('a player with no permissions sees the lineup alone', () => {
    assert.deepEqual(tabsFor(helper([], { role: null, is_entrant: true })), ['lineup']);
  });

  test('a stranger sees none', () => {
    assert.deepEqual(tabsFor({ role: null, can_manage: false, permissions: [] }), []);
    assert.deepEqual(tabsFor(null), []);
  });

  test('can() with a missing access is false', () => {
    assert.equal(can(null, 'report'), false);
    assert.equal(can(undefined, 'manage'), false);
    assert.equal(can({}, 'caster'), false);
  });

  test('can() reads manage from can_manage and everything else from the list', () => {
    assert.equal(can(helper(['caster']), 'caster'), true);
    assert.equal(can(helper(['caster']), 'report'), false);
    assert.equal(can(helper(['caster']), 'manage'), false);
    assert.equal(can({ can_manage: true, permissions: [] }, 'standings'), true);
    assert.equal(can({ can_manage: true }, 'manage'), true);
  });

  test('a name the server never sends opens nothing', () => {
    assert.deepEqual(tabsFor(helper(['owner'])), ['pictures']);
  });
}

if (blueprints) {
  const tt = (key, fallback) => fallback;
  const when = value => `<${value}>`;
  const row = extra => ({ every: 'week', first_start: 'A', next_start: 'B', active: true,
    paused_reason: '', ends_after: null, made: 0, next_number: 12, lead_days: 7, ...extra });

  test('weekly says how often and from when', () => {
    assert.equal(scheduleSentence(tt, row(), when), 'Every week, from <A>');
  });

  test('daily, fortnightly and monthly', () => {
    assert.equal(scheduleSentence(tt, row({ every: 'day' }), when), 'Every day, from <A>');
    assert.equal(scheduleSentence(tt, row({ every: 'fortnight' }), when), 'Every two weeks, from <A>');
    assert.equal(scheduleSentence(tt, row({ every: 'month' }), when), 'Every month, from <A>');
  });

  test('by hand says so', () => {
    assert.equal(scheduleSentence(tt, row({ every: 'none', first_start: null }), when),
      'Only when you press Make one now');
  });

  test('finished counts what it made', () => {
    assert.equal(scheduleSentence(tt, row({ ends_after: 3, made: 3 }), when),
      'Finished: it made all 3 editions');
  });

  test('the next edition, or nothing scheduled', () => {
    assert.equal(nextEditionLine(tt, row(), when), 'Next: #12 on <B>, made 7 days before it starts');
    assert.equal(nextEditionLine(tt, row({ lead_days: 1 }), when), 'Next: #12 on <B>, made 1 day before it starts');
    assert.equal(nextEditionLine(tt, row({ lead_days: 0 }), when), 'Next: #12 on <B>, made on the day');
    assert.equal(nextEditionLine(tt, row({ next_start: null }), when), 'Nothing scheduled');
  });

  test('paused by the owner, and paused by itself with the reason', () => {
    assert.equal(pausedWords(tt, row({ active: false })), 'Paused');
    assert.equal(pausedWords(tt, row({ active: false, paused_reason: 'BLUEPRINT_SOURCE_GONE' })),
      'Paused: the tournament it copies was deleted or is no longer yours. Point it at another tournament you run.');
    assert.equal(pausedWords(tt, row()), '');
  });
}

console.log(`\n${passed} passed, ${failures} failed`);
process.exit(failures || !passed ? 1 : 0);
