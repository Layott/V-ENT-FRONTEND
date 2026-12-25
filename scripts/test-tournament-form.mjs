// What the create wizard sends for a given form, and what a saved draft reads
// back as (inbox 720, package B2).
//
//   node scripts/test-tournament-form.mjs
//   node scripts/test-tournament-form.mjs --self-test
//
// The self-test feeds the payload as it shipped through the first case's checks.
// The first block is the publish that was walked on 24 December: Teams, 4
// teams, Duo, winner takes all 5000 after choosing naira. It went out as team
// size 1, fewest 8, `teams`, `virtual`.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import { register } from 'node:module';
import path from 'node:path';
import {
  draftToForm, readStored, runsAlone, tiebreakerWords, toCoins, uses, wizardPayload,
} from '../src/lib/tournamentChoices.js';
import { onNumberTyped } from '../src/lib/numberBox.js';

// The screens import `@/...` with no extension; node needs telling.
const SRC = new URL('../src/', import.meta.url);
register(`data:text/javascript,${encodeURIComponent(`
export async function resolve(spec, context, next) {
  const to = spec.startsWith('@/') ? new URL(spec.slice(2), ${JSON.stringify(SRC.href)}).href : spec;
  try { return await next(to, context); } catch (err) {
    if (!to.startsWith('.') && !to.startsWith('file:')) throw err;
    return next(to + '.js', context);
  }
}`)}`);

const english = (key, fallback) => fallback;
const slots = await import('../src/lib/slots.js');
const review = await import('../src/components/create-tournament-component/review/reviewFields.js');

// Every .js file under src, for what a screen must not draw.
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const full = path.join(dir, entry.name);
  if (entry.isDirectory()) return walk(full);
  return /\.jsx?$/.test(entry.name) ? [full] : [];
});
// A capacity drawn as it is stored: `{x.player_size}`, never `value={...}`.
const RAW_CAPACITY = /(?<![=$])\{\s*\w+(\??\.\w+)*\??\.(player_size|max_number_of_teams|max_participants)(\s*\|\|\s*['"][^'"]*['"])?\s*\}/;

const toISO = (value) => (value ? `${value}:00.000Z` : '');
const toLocal = (value) => (value ? String(value).slice(0, 16) : '');
const sent = (form) => {
  const { fields, logos } = wizardPayload(form, { toISO });
  return { body: Object.fromEntries(fields), logos };
};

const walked = {
  tournament_title: 'Walk', game: 'EA FC', tournament_type: 'online',
  tournament_access: 'team', number_of_teams: '4', team_size: '2',
  entry_type: 'Free', prize_distribution_type: 'winner_takes_all',
  prize_currency: 'NGN', winner_prize: '5000',
  start_date_and_time: '2026-12-30T18:00', end_date_and_time: '2026-12-30T21:00',
};

const checkWalked = (body) => {
    assert.equal(body.team_size, '2');
    // Teams have no fewest box: left out means unchanged, blank means reset.
    assert.equal('min_number_of_participants' in body, false, 'the fewest is not sent for teams');
    assert.equal(body.max_number_of_participants, '4');
    assert.equal(body.tournament_access, 'team');
    assert.equal(body.tournament_type, 'online');
    assert.equal(body.prize_type, 'winner_takes_all');
    assert.equal(body.prize_currency, 'NGN');
    assert.equal(body.winner_prize, '5000');
    assert.equal(body.start_date_and_time, '2026-12-30T18:00:00.000Z');
    assert.equal('prize_data' in body, false, 'no empty prize table beside a winner figure');
};

const cases = [
  ['the walked publish sends what was chosen', () => checkWalked(sent(walked).body)],
  ['single players: a blank fewest is sent, so it can be taken off', () => {
    assert.equal(sent({ ...walked, tournament_access: 'individual' })
      .body.min_number_of_participants, '');
  }],
  ['blank places are said as no limit, in the review and on a card', () => {
    const row = review.formatRows(english, { tournament_access: 'team' })
      .find(([name]) => name === 'Places');
    assert.equal(row[1], 'No limit');
    assert.equal(slots.placesText(english, null), 'No limit');
    assert.equal(slots.placesText(english, 64), '64');
    assert.equal(slots.slotsText(english, 3, null), '3, no limit');
  }],
  ['a number box that cannot be read changes nothing, an emptied one does', () => {
    const got = [];
    const typed = onNumberTyped((v) => got.push(v));
    typed({ target: { value: '', validity: { badInput: true } } });
    typed({ target: { value: '', validity: { badInput: false } } });
    typed({ target: { value: '16', validity: { badInput: false } } });
    assert.deepEqual(got, ['', '16']);
  }],
  ['no screen draws a capacity as it is stored', () => {
    const found = walk(path.join(process.cwd(), 'src'))
      .filter((file) => RAW_CAPACITY.test(fs.readFileSync(file, 'utf8')))
      .map((file) => path.basename(file));
    assert.deepEqual(found, []);
  }],
  ['old words in a stored form are read as the model words', () => {
    const form = readStored({ tournament_access: 'both', tournament_type: 'virtual',
      prize_distribution_type: 'winner-takes-all', team_size: 'trio', event: '12' });
    assert.equal(form.tournament_access, 'team_and_individual');
    assert.equal(form.tournament_type, 'online');
    assert.equal(form.prize_distribution_type, 'winner_takes_all');
    assert.equal(form.team_size, '3');
    assert.equal(form.event, '');
  }],
  ['a team size that is not a number is sent as it is, never as 1', () => {
    assert.equal(sent({ ...walked, team_size: 'many' }).body.team_size, 'many');
    assert.equal(sent({ ...walked, team_size: '' }).body.team_size, '');
  }],
  ['both: the two counts do not share a key', () => {
    const { body } = sent({ ...walked, tournament_access: 'team_and_individual',
      number_of_teams: '4', max_number_of_participants: '20', min_number_of_participants: '6' });
    assert.equal(body.max_number_of_participants, '20');
    assert.equal(body.min_number_of_participants, '6');
  }],
  ['nothing that does not apply is sent', () => {
    const online = sent({ ...walked, tournament_location: 'Hall', hide_location: true,
      virtual_link: 'https://x.test' }).body;
    assert.equal(online.tournament_location, '');
    assert.equal(online.hide_location, 'false');
    assert.equal(online.virtual_link, 'https://x.test');
    assert.equal(sent({ ...walked, tournament_type: 'physical', virtual_link: 'https://x.test' })
      .body.virtual_link, '');
    assert.equal(sent({ ...walked, entry_type: 'Free', entry_fee: '9' }).body.entry_fee_price, '0');
  }],
  ['the places box of single players is what is sent, never a left over team count', () => {
    assert.equal(sent({ ...walked, tournament_access: 'individual', number_of_teams: '4' })
      .body.max_number_of_participants, '');
  }],
  ['a saved sponsor logo taken off is not asked to be kept', () => {
    const { body } = sent({ ...walked, sponsors: [
      { id: 1, name: 'Off', logo: null, hadLogo: true },
      { id: 2, name: 'Kept', logo: '/m/a.png', hadLogo: true },
      { id: 3, name: 'Never', logo: null, hadLogo: false },
      { id: 4, name: 'Reloaded', hadLogo: true },
    ] });
    assert.equal(body.sponsor_ids, '["",2,3,4]');
  }],
  ['sponsors keep their ids and each logo names its sponsor', () => {
    const file = { name: 'b.png', size: 3 };
    const { body, logos } = sent({ ...walked, sponsors: [
      { id: 7, name: 'Acme', username: '' },
      { name: 'Ada', username: 'ada', logoFile: file },
    ] });
    assert.equal(body.sponsor_ids, '[7,""]');
    assert.equal(body.sponsor_types, '["individual","user"]');
    assert.equal(body.sponsor_logo_index, '[1]');
    assert.deepEqual(logos, [file]);
  }],
  ['the wizard answers travel together, and every social link is sent', () => {
    const { body } = sent({ ...walked, tournament_type: 'hybrid', hide_location: true,
      scheduleType: 'recurring', recurrenceFrequency: 'weekly', endCriteria: 'indefinite',
      event: 'lagos-con', webSocialLinks: { kick_link: 'https://kick.com/a' } });
    assert.deepEqual(JSON.parse(body.wizard_answers), { hide_location: true, scheduleType: 'recurring',
      recurrenceFrequency: 'weekly', endCriteria: 'indefinite', linked_event: 'lagos-con' });
    assert.equal(body.kick_link, 'https://kick.com/a');
    assert.equal(body.tiktok_link, '');
  }],
  ['a saved draft reads back as it was typed', () => {
    const form = draftToForm({
      tournament_title: 'Walk', tournament_type: 'online', tournament_access: 'team',
      entry_fee: 'Paid', entry_fee_price: '5.00', prize_type: 'winner_takes_all',
      prize_currency: 'NGN', winner_prize: '5000.00', team_size: 4, max_number_of_teams: 16,
      start_date_and_time: '2026-12-30T18:00:00Z', tiktok_link: 'https://tiktok.com/@a',
      organization: { id: 1, name: 'O', slug: 'o-slug' },
      sponsors: [{ id: 3, name: 'Acme', type: 'individual', username: '', logo: '/m/a.png' }],
      wizard_answers: { scheduleType: 'recurring', recurrenceFrequency: 'weekly',
        linked_event: 'lagos-con', hide_location: true },
    }, { toLocal });
    assert.equal(form.entry_type, 'Paid');
    assert.equal(form.entry_fee, '5');
    assert.equal(form.prize_distribution_type, 'winner_takes_all');
    assert.equal(form.winner_prize, '5000');
    assert.equal(form.team_size, '4');
    assert.equal(form.number_of_teams, '16');
    assert.equal(form.max_number_of_participants, '16');
    assert.equal(form.start_date_and_time, '2026-12-30T18:00');
    assert.equal(form.organization, 'o-slug');
    assert.equal(form.sponsors[0].id, 3);
    assert.equal(form.sponsors[0].logo, '/m/a.png');
    assert.equal(form.webSocialLinks.tiktok_link, 'https://tiktok.com/@a');
    assert.equal(form.scheduleType, 'recurring');
    assert.equal(form.event, 'lagos-con');
    assert.equal(form.hide_location, true);
  }],
  ['a draft with nothing chosen reads back empty, not defaulted', () => {
    const form = draftToForm({ tournament_title: 'x', team_size: 0, entry_fee: '' }, { toLocal });
    assert.equal(form.team_size, '');
    assert.equal(form.entry_type, '');
    assert.equal(form.max_number_of_participants, '');
  }],
  ['coins are rounded as the server rounds them', () => {
    const rates = { ngn_per_coin: 1000, ngn_per_usd: 1500 };
    assert.equal(toCoins('5000', 'NGN', rates), 5);
    assert.equal(toCoins('2500', 'NGN', rates), 3);
    assert.equal(toCoins('3', 'USD', rates), 5);
    assert.equal(toCoins('7', 'VC', rates), 7);
    assert.equal(toCoins('', 'VC', rates), 0);
  }],
  ['only what a format reads is shown; an old catalogue shows all', () => {
    assert.equal(uses({ uses: ['legs'] }, 'third_place'), false);
    assert.equal(uses({ uses: ['legs'] }, 'legs'), true);
    assert.equal(uses({}, 'third_place'), true);
    assert.equal(uses(null, 'third_place'), true);
    assert.equal(runsAlone({ runs_alone: false }), false);
    assert.equal(runsAlone({}), true);
  }],
  ['tie-breaker names follow the game', () => {
    assert.equal(tiebreakerWords('goal_difference', true)[1], 'Goal difference');
    assert.equal(tiebreakerWords('goal_difference', false)[1], 'Score difference');
    assert.equal(tiebreakerWords('goals_for', false)[1], 'Points scored');
  }],
];

let failed = 0;
for (const [name, run] of cases) {
  try {
    run();
  } catch (err) {
    failed += 1;
    console.log(`FAIL ${name}: ${String(err.message).split('\n')[0]}`);
  }
}

if (process.argv.includes('--self-test')) {
  // The payload as it shipped on 24 December must fail the first case's checks.
  const shipped = { team_size: String(parseInt('duo', 10) || 1), min_number_of_participants: '8',
    max_number_of_participants: '4', tournament_access: 'teams', tournament_type: 'virtual',
    prize_type: 'winner_takes_all', prize_currency: 'NGN', winner_prize: '5000',
    start_date_and_time: '2026-12-30T18:00:00.000Z' };
  assert.throws(() => checkWalked(shipped), assert.AssertionError);
  assert.ok(RAW_CAPACITY.test('# {tournament.player_size} Players'));
  assert.ok(RAW_CAPACITY.test("{t.max_number_of_teams || 'N/A'}"));
  assert.ok(!RAW_CAPACITY.test('value={form.max_number_of_teams}'));
  console.log('self-test ok: the shipped payload and a raw capacity are refused');
}

console.log(`${cases.length - failed}/${cases.length} passed`);
process.exit(failed ? 1 : 0);
