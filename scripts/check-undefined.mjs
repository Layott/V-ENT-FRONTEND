#!/usr/bin/env node
// A name a screen calls that nothing defines.
//
// Found 29 September 2026: the tournament console's Money tab, and the two
// vendor stall panels on an event, called useAutoRefresh() without importing it.
// All three had shipped on 29 September and crashed to the error screen the
// moment they opened; a reminder scheduled on a tournament did the same to its
// console through formatDateTime(). Nothing caught any of them: the project's
// lint config does not turn on no-undef, and `pnpm build` compiles an undefined
// identifier happily because it only fails when the line runs.
//
// This is the same class as the tab that called three functions nobody wrote
// (memory: undefined functions ship), seen for the second and third time, so it
// is a catcher now. It runs ESLint's no-undef, and nothing else, over every file
// a page can reach (dead components are left out, as in check-inert-controls).
//
//   node scripts/check-undefined.mjs
//   node scripts/check-undefined.mjs --self-test

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { reachableFrom } from './check-literal-text.mjs';

const require = createRequire(import.meta.url);
const { ESLint } = require('eslint');

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');

// no-undef does not look at JSX tags: a component drawn and never imported
// (<GamePay /> on the Games tab, 13 October 2026) passes it and crashes the
// page to its error screen the moment the tag renders. react/jsx-no-undef does,
// and the plugin is already installed through eslint-config-next.
function reactPlugin() {
  const fromNext = createRequire(require.resolve('eslint-config-next'));
  return fromNext('eslint-plugin-react');
}

function linter() {
  return new ESLint({
    cwd: ROOT,
    useEslintrc: false,
    plugins: { react: reactPlugin() },
    overrideConfig: {
      parserOptions: { ecmaVersion: 2022, sourceType: 'module', ecmaFeatures: { jsx: true } },
      env: { browser: true, node: true, es2022: true },
      plugins: ['react'],
      rules: { 'no-undef': 'error', 'react/jsx-no-undef': 'error' },
    },
  });
}

const RULES = new Set(['no-undef', 'react/jsx-no-undef']);

/** The run's own path, self-test included: lint the files, keep what both rules
 *  said. The self-test once went round this and passed while the run threw the
 *  JSX rule away, so a component drawn and never imported read as 0 (inbox 721). */
export async function scan(eslint, targets) {
  const results = await eslint.lintFiles(targets);
  return results.flatMap((r) => r.messages
    .filter((m) => RULES.has(m.ruleId))
    .map((m) => ({ file: r.filePath, line: m.line, message: m.message })));
}

function walk(dir, acc = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name === 'node_modules') continue;
      walk(p, acc);
    } else if (/\.jsx?$/.test(e.name)) acc.push(p);
  }
  return acc;
}

async function selfTest() {
  const eslint = linter();
  const cases = [
    ['a hook called and never imported', 'export default function P(){ useAutoRefresh(() => 1); return null; }', 1],
    ['the same hook imported', "import { useAutoRefresh } from '@/lib/useLiveData';\nexport default function P(){ useAutoRefresh(() => 1); return null; }", 0],
    ['a helper called in JSX and never imported', 'export default function P(){ return <span>{formatDateTime(1)}</span>; }', 1],
    ['browser and node globals are known', 'export const a = () => [window.location, process.env.X, fetch, localStorage];', 0],
    ['a local function is known', 'function go(){ return 1; }\nexport default () => go();', 0],
    ['a component drawn and never imported', 'export default function P(){ return <GamePay x={1} />; }', 1],
    ['the same component imported', "import GamePay from './GamePay';\nexport default function P(){ return <GamePay x={1} />; }", 0],
    ['a state value read and never declared', 'export default function P(){ return paying ? 1 : 0; }', 1],
  ];
  let failed = 0;
  const dir = fs.mkdtempSync(path.join(ROOT, 'src', 'zz-undefined-selftest-'));
  const found = [];
  try {
    const written = cases.map(([, text], i) => {
      const file = path.join(dir, `case${i}.js`);
      fs.writeFileSync(file, text);
      return file;
    });
    const all = await scan(eslint, written);
    written.forEach((file) => found.push(all.filter((m) => path.resolve(m.file) === path.resolve(file)).length));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  for (const [i, [name, , want]] of cases.entries()) {
    const got = found[i];
    const ok = got === want;
    if (!ok) failed++;
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: ${got} (want ${want})`);
  }
  console.log(failed ? `${failed} self-test case(s) FAILED` : `${cases.length} self-test case(s) pass`);
  process.exit(failed ? 1 : 0);
}

async function main() {
  if (process.argv.includes('--self-test')) return selfTest();
  const files = walk(path.join(ROOT, 'src'));
  const reachable = reachableFrom(files);
  const targets = files.filter((f) => reachable.has(path.resolve(f)));
  const found = await scan(linter(), targets);
  for (const m of found) {
    console.log(`${path.relative(ROOT, m.file).split(path.sep).join('/')}:${m.line}  ${m.message}`);
  }
  const count = found.length;
  console.log(`${targets.length} reachable file(s) read, ${count} undefined name(s)`);
  process.exit(count ? 1 : 0);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
