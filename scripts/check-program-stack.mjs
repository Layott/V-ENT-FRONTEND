// The Program page keeps what is on air mounted (production audit P6, decision
// 21): loading a graphic into a layer, or taking the layer down, restacks it and
// never draws it again from nothing, so it never enters twice on air.
//
//   node scripts/check-program-stack.mjs              the rules
//   node scripts/check-program-stack.mjs --self-test  the rules catch the old way

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (p) => readFileSync(`${root}/${p}`, 'utf8');

async function load(source) {
  return import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
}

const bar = { type: 'element', kind: 'scorebar' };
const file = { type: 'overlay', id: 7, url: '/overlay/x/' };
const inLayer = (entry, slot) => ({ ...entry, slot });
const feed = (...program) => ({ program });

export function failures({ mergeStack }) {
  const found = [];
  const must = (ok, what) => { if (!ok) found.push(what); };
  const at = (items, key) => items.find((i) => i.key === key);

  for (const [entry, key] of [[bar, 'element:scorebar'], [file, 'overlay:7']]) {
    const loose = mergeStack([], feed(entry));
    const loaded = mergeStack(loose, feed(inLayer(entry, 'full')));
    must(at(loaded, key) && !at(loaded, key).leaving, `${key}: loaded into a layer, still mounted`);
    const down = mergeStack(loaded, feed(entry));
    must(at(down, key) && !at(down, key).leaving, `${key}: layer taken down, still mounted`);
    must(at(mergeStack(down, feed()), key)?.leaving === true, `${key}: taken off, leaves`);
  }
  // Order is the server's, and a mounted thing is never moved in the array.
  const first = mergeStack([], feed(file, bar));
  const swapped = mergeStack(first, feed(inLayer(bar, 'full'), file));
  must(swapped.map((i) => i.key).join() === first.map((i) => i.key).join(), 'nothing is moved');
  must(at(swapped, 'element:scorebar')?.z < at(swapped, 'overlay:7')?.z, 'the layer is stacked first');
  return found;
}

/** The page draws one stack: a second list of layers would draw them twice. */
export function pageFailures(page) {
  const program = page.slice(page.indexOf('function Program('), page.indexOf('function ProgramUpload('));
  return /feed\.slots/.test(program) ? ['Program draws the layers apart from the stack'] : [];
}

const source = read('src/app/studio/[...parts]/programStack.js');

if (process.argv.includes('--self-test')) {
  const old = source.replace('list.map(', 'list.filter((e) => !e.slot).map(');
  const broken = old === source ? [] : failures(await load(old));
  const page = pageFailures('function Program( { Object.keys(feed.slots) } function ProgramUpload(');
  if (!broken.length || !page.length) {
    console.error('program stack self-test: FAILED to catch the old way');
    process.exit(1);
  }
  console.log('program stack self-test: ok');
} else {
  const found = [...failures(await load(source)),
    ...pageFailures(read('src/app/studio/[...parts]/page.js'))];
  for (const f of found) console.error(`  ${f}`);
  console.log(`program stack: ${found.length} problem(s)`);
  process.exit(found.length ? 1 : 0);
}
