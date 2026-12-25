// node src/components/overlays/shelfModel.test.mjs
import assert from 'node:assert/strict';
import {
  byMoment, forGame, gameOfTournament, gamesFor, kindFor, otherGame, searchFormats, twinOf,
} from './shelfModel.js';
import { fillWords, missingGroups, sampleFor } from './needsWords.js';

const f = (slug, games, moments, for_ = ['tournament']) => ({
  slug, games, moments, for: for_, name: slug, says: '',
});
const list = [
  f('bar', ['any'], ['match']),
  f('goal', ['football'], ['match', 'extras']),
  f('sponsors', ['any', 'event'], ['sponsors'], ['tournament', 'event']),
  f('doors', ['event'], ['before'], ['event']),
];
const slugs = (rows) => rows.map((r) => r.slug);
const games = ['any', 'football', 'event'].map((key) => ({ key, label: key }));

assert.deepEqual(slugs(forGame(list, 'any')), ['bar', 'goal', 'sponsors', 'doors']);
assert.deepEqual(slugs(forGame(list, 'football')), ['bar', 'goal', 'sponsors']);
assert.deepEqual(slugs(forGame(list, 'shooter')), ['bar', 'sponsors'], 'any fits every game, events never');
assert.deepEqual(slugs(forGame(list, 'event')), ['sponsors', 'doors']);

const moments = [{ key: 'before' }, { key: 'match' }, { key: 'extras' }, { key: 'sponsors' }];
const grouped = byMoment(forGame(list, 'football'), moments, 'football');
assert.deepEqual(grouped.map((g) => g.key), ['match', 'sponsors'], 'empty moments are left out, one place each');
assert.deepEqual(slugs(grouped[0].formats), ['goal', 'bar'], 'made for this game first');

assert.deepEqual(gamesFor(games, list, 'tournament').map((g) => g.key), ['any', 'football']);
assert.equal(gamesFor(games, list, null).length, 3);
assert.deepEqual(gamesFor(games, [list[3]], 'event'), []);
assert.deepEqual(gamesFor(games, list.slice(2), 'event'), [], 'a shared design does not bring games to an event');

assert.equal(gameOfTournament(null), 'any');
assert.equal(gameOfTournament({ game_kind: 'football', participant_type: 'individual' }), 'football');
assert.equal(gameOfTournament({ format: 'battle_royale', participant_type: 'team' }), 'battle_royale');
assert.equal(gameOfTournament({ game_kind: 'fighting', participant_type: 'individual' }), 'fighting');
assert.equal(gameOfTournament({ game_kind: '', participant_type: 'individual' }), 'one_v_one');
assert.equal(gameOfTournament({ participant_type: 'team' }), 'any');

const named = (name, says = '', moment = 'match') => ({ ...f(name, ['any'], [moment]), name, says });
const searched = [
  named('Starting soon', 'Before the winner is known.', 'before'),
  named('Standings', 'The table.', 'tables'),
  named('Versus card', 'Two names.'),
  named('Champion', 'Who won.', 'finish'),
  named('Bracket of 8', '', 'tables'),
];
const places = [{ key: 'tables', label: 'Tables and brackets' }, { key: 'finish', label: 'The finish' }];
const find = (q) => slugs(searchFormats(searched, q, games, places));
assert.equal(find('vs')[0], 'Versus card');
assert.equal(find('winner')[0], 'Champion', 'the word people use beats a description');
assert.deepEqual(find('bracket').slice(0, 2), ['Bracket of 8', 'Standings'], 'names before moments');
assert.deepEqual(find('zzzqqq'), []);
assert.equal(find('').length, 5);
assert.deepEqual(slugs(searchFormats([named('Score attack leaderboard'), named('Score bug'), named('Score bar')],
  'scoreboard', games, places)), ['Score bar', 'Score bug', 'Score attack leaderboard']);

const kinds = [{ key: 'battle_royale', label: 'Battle royale' }, { key: 'football', label: 'Football' }];
const br = f('br', ['battle_royale'], ['tables']);
const footy = { game_kind: 'football', participant_type: 'team', format: 'Single Elimination' };
assert.equal(otherGame(br, footy, kinds), 'battle royale');
assert.equal(otherGame(list[0], footy, kinds), '', 'any game fits');
assert.equal(otherGame(br, { game_kind: 'battle_royale' }, kinds), '');
assert.equal(otherGame(br, null, kinds), '');
assert.equal(otherGame(list[1], { participant_type: 'individual' }, kinds), '', 'kind not known');

assert.equal(twinOf({ slug: 'a', name: 'Ticker', for: ['event'] }, [{ slug: 'b', name: 'Ticker' }]), 'event');
assert.equal(twinOf(list[0], list), '');

const tt = (k, words) => words;
assert.deepEqual(missingGroups(['match.home.name', 'standings', 'tournament.title', 'name'],
  { match: null, teams: [1], tournament: {} }), ['match']);
assert.deepEqual(missingGroups(['knockout.final.winner'], { knockout: { rounds: [], note: '' } }), ['knockout']);
assert.deepEqual(missingGroups(['match.home.name'], null), []);
const off = { battle_royale: { enabled: false, score_by: 'points' }, groups: [], tournament: { format: 'single_elimination' } };
assert.deepEqual(missingGroups(['battle_royale.rows', 'groups'], off), ['groups'], 'a football cup never waits for battle royale');
assert.deepEqual(missingGroups(['battle_royale.rows', 'groups'], { ...off, tournament: { format: 'battle_royale' } }), ['battle_royale']);
assert.deepEqual(missingGroups(['battle_royale.rows'], off), ['battle_royale'], 'a design that reads nothing else still gets its sample');
assert.deepEqual(sampleFor(['team', 'match'], { teams: [1], match: { a: 1 }, knockout: {} }), { teams: [1], match: { a: 1 } });
assert.deepEqual(sampleFor(['programme'], { programme: [1], event: { now_on: 'x' } }), { programme: [1], event: { now_on: 'x' } });
assert.deepEqual(fillWords(['match.home.logo', 'name', 'standings'],
  [{ name: 'match.home.logo', label: 'Home picture', detail: 'the home logo, on an img' }, { name: 'standings', detail: 'the table' }], tt),
['Home picture', 'the table']);
assert.equal(kindFor(list[2], null), 'tournament');
assert.equal(kindFor(list[3], null), 'event');
assert.equal(kindFor(list[2], 'event'), 'event');
console.log('shelfModel ok');
