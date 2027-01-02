// Every beat of every crowd game, drawn from what the server really sends.
//
//   node scripts/test-crowd-scene.mjs [beats.json]
//
// scripts/fixtures/crowd-beats.json is written by the backend's own test:
//   CROWD_BEATS=<file> manage.py test vent_crowd.tests_every_beat
//
// The stage is run on a stand-in canvas that fails on a NaN, an undefined or the
// word "undefined" being drawn, which is how a missing field looks on air.
import { readFileSync } from 'node:fs';
import '../public/crowd/stage.js';
import { prizeOffer, prizeWon, twitchNote } from '../src/lib/crowd/prizes.js';
import { climb, embedOf, meOf, phaseNow, sceneOf, standingOf, wheelOf, SPIN, REST } from '../src/lib/crowd/scene.js';

const { CrowdStage } = globalThis;
const file = process.argv[2] || new URL('./fixtures/crowd-beats.json', import.meta.url);
const beats = JSON.parse(readFileSync(file, 'utf8'));
let passed = 0;
const faults = new Map();
const check = (name, ok, got) => {
  if (ok) passed += 1;
  else if (!faults.has(name)) faults.set(name, got);
};
globalThis.Path2D = class {};

/** A canvas that writes down every bad value it is handed. */
function paper(bad, words) {
  const own = { globalAlpha: 1 };
  return new Proxy(own, {
    get(_, name) {
      if (name === 'measureText') return (s) => ({ width: String(s).length * 20 });
      if (name in own) return own[name];
      return (...args) => {
        args.forEach((a) => {
          if (a === undefined || (typeof a === 'number' && !Number.isFinite(a))) bad.push(`${String(name)}(${args.join(', ')})`);
        });
        if (name === 'fillText') {
          words.add(String(args[0]));
          if (/undefined|NaN|null|\{\w+\}/.test(args[0])) bad.push(`drew "${args[0]}"`);
        }
      };
    },
    set(_, name, value) {
      if (value === undefined || Number.isNaN(value)) bad.push(`${String(name)} = ${value}`);
      own[name] = value;
      return true;
    },
  });
}

const dress = { how: () => 'How it is played', address: 'v-ent.co/play', qr: { size: 25, d: '' } };
const said = {};
for (const { name, state, mine } of beats) {
  // The server stamps a shown answer with its own clock; the test's clock ran ahead.
  const from = Date.parse(['revealed', 'done'].includes(state.game?.phase) ? state.game.beat_at : state.now);
  const bad = [];
  const words = new Set();
  const stage = CrowdStage.create(paper(bad, words));
  let before = null;
  let key = '';
  for (let s = 0; s < 40; s += 0.25) {
    const now = from + s * 1000;
    let beat;
    try {
      beat = sceneOf(state, now, dress);
      if (beat.key !== key) { before = null; key = beat.key; }
      stage.draw(beat.scene, beat.t, before);
      stage.me(meOf(state, mine, now, { n: Math.round(s * 4), hits: [now / 1000 - 0.1] }), 390, 220);
    } catch (e) { bad.push(`${e.message} at ${s}s`); break; }
    if (bad.length) { bad.push(`at ${s}s, t ${beat.t}`); break; }
  }
  check(`draws: ${name}`, bad.length === 0, bad.slice(0, 4));
  (said[name] ||= []).push(words);
}
const drew = (name, text, at = 0) => [...(said[name]?.[at] || [])].some((w) => w.includes(text));
check('a rope nobody pulled says level', drew('tug_of_war done', 'Dead level'), said['tug_of_war done']?.[0]);
check('a won rope names the side', drew('tug_of_war done', 'Side wins', 1), said['tug_of_war done']?.[1]);
check('a level rope names nobody', !drew('tug_of_war done', 'wins', 2));
check('six answers all show', drew('trivia shown', 'Six'));
check('the wheel lists the others picked', drew('wheel', 'Also picked', 1));
check('a long wheel says how many were in it', drew('wheel', 'Picked from 300', 2));
check('the lobby names the next game', drew('lobby with a next game', 'trivia'));

const game = { kind: 'trivia', phase: 'step', opens_at: '2027-01-01T10:00:03Z', closes_at: '2027-01-01T10:00:13Z', beat_at: '2027-01-01T10:00:00Z', step: 1 };
const t = (s) => Date.parse('2027-01-01T10:00:00Z') + s * 1000;
check('phases by the clock', [1, 5, 14].map((s) => phaseNow(game, t(s))).join() === 'ready,open,closed');
const wheel = { kind: 'wheel', phase: 'done', beat_at: '2027-01-01T10:00:00Z' };
check('a wheel still turning is not done', phaseNow(wheel, t(SPIN - 1)) === 'spinning' && phaseNow(wheel, t(SPIN + 1)) === 'done');
check('a result gives way to the next game', sceneOf({ slug: 'x', status: 'live', players: 3, code: 'ABCDEF', game: { ...wheel, result: { entries: ['a', 'b'], picked: [1] } } }, t(SPIN + REST + 1), dress).scene.beat === 'lobby');
const rows = climb([{ name: 'a', number: 1, points: 900, gained: 800 }, { name: 'b', number: 2, points: 700, gained: 0 }]);
check('the climb knows who was ahead', rows[0].from === 1 && rows[1].from === 0 && rows[0].was === 100, rows);
const long = wheelOf({ entries: Array.from({ length: 300 }, (_, i) => `N${i}`), picked: [299, 4] });
check('a long wheel holds the one picked', long.names[long.won] === 'N299' && long.also[0] === 'N4' && long.names.length === 48, long);
const state = { game_id: 4, game: { ...game, phase: 'revealed' } };
const mine = (over) => ({ game_id: 4, answer: { step: 1, correct: true }, ...over });
check('right is said once it is known', standingOf(state, mine(), t(9)) === 'right');
check('before the phone has heard, it only says sent', standingOf(state, mine({ answer: { step: 1, correct: null } }), t(9)) === 'picked');
check('an answer to another game is not this one', standingOf(state, mine({ game_id: 3 }), t(9)) === 'wait');
const tt = (_, english) => english;
const fifty = { place: 1, what: '', coins: 50, share: 0, each: 50, winners: [{ name: 'Ada' }] };
check('one prize', prizeOffer(tt, String, [fifty], null) === 'Win 50 VC', prizeOffer(tt, String, [fifty], null));
check('a sponsor is named', prizeOffer(tt, String, [{ ...fifty, what: 'A headset' }, fifty], { name: 'MTN' }) === '1st place wins A headset and 50 VC, from MTN');
check('a share of the entries', prizeOffer(tt, String, [{ ...fifty, coins: 0, share: 60 }], null) === 'Win 60% of the entries');
check('no prize says nothing', prizeOffer(tt, String, [], null) === '' && prizeWon(tt, String, [{ ...fifty, winners: [] }]) === '');
check('the winner and the prize', prizeWon(tt, String, [fifty]) === 'Ada wins 50 VC');
check('a side shares it', prizeWon(tt, String, [{ ...fifty, each: 2.5, winners: [{ name: 'Ada' }, { name: 'Ben' }] }]) === '2 winners get 2.5 VC each');
check('Twitch gets its own words', twitchNote('Tolu') === 'This is a promotion by Tolu. Twitch does not sponsor or endorse this promotion and is not responsible for it.');
for (const [link, want] of [
  ['https://youtu.be/dQw4w9WgXcQ', 'https://www.youtube.com/embed/dQw4w9WgXcQ?autoplay=1&mute=1&playsinline=1'],
  ['https://www.youtube.com/live/abc_DEF-123?si=x', 'https://www.youtube.com/embed/abc_DEF-123?autoplay=1&mute=1&playsinline=1'],
  ['https://twitch.tv/vent', 'https://player.twitch.tv/?channel=vent&parent=v-ent.co&muted=true'],
  ['https://kick.com/vent', 'https://player.kick.com/vent?autoplay=true&muted=true'],
  ['https://tiktok.com/@vent/live', null], ['https://youtube.com/@vent', null], ['https://youtube.com.evil.co/live/abcdef', null], ['nonsense', null],
]) check(`stream ${link}`, embedOf(link, 'v-ent.co') === want, embedOf(link, 'v-ent.co'));

for (const [name, got] of faults) console.log(`FAIL ${name}:`, got);
console.log(`crowd scene: ${passed} passed, ${faults.size} failed`);
process.exit(faults.size ? 1 : 0);
