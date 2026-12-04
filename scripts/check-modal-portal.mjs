#!/usr/bin/env node
/**
 * A modal is drawn at the end of <body>, never inside the page (4 December 2026).
 *
 * Twice a dialog rendered inside a page container was caught by it: the image
 * viewer under the bottom menu, then the share sheet under the event banner
 * (the event page's side card had become sticky, and a sticky box is a layer of
 * its own) with the tournament page's hero-actions rule stretching its close
 * button to 264px. A dialog rendered through createPortal to document.body
 * cannot be trapped or restyled by whatever it was opened from.
 *
 * Counts files that render aria-modal without createPortal. Exits 1 while any
 * remain; check-all keeps the count as debt, so it can fall and never rise.
 *
 *   node scripts/check-modal-portal.mjs
 *   node scripts/check-modal-portal.mjs --self-test
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(HERE, '..', 'src');
const MODAL = /aria-modal=(?:"true"|\{true\})/;

export function inPlace(text) {
  return MODAL.test(text) && !/\bcreatePortal\b/.test(text);
}

function selfTest() {
  const cases = [
    ['a modal with no portal is counted', '<div role="dialog" aria-modal="true">x</div>', true],
    ['a modal through createPortal passes', "import { createPortal } from 'react-dom';\nreturn createPortal(<div aria-modal={true} />, document.body);", false],
    ['a file with no modal passes', '<div role="region">x</div>', false],
  ];
  let fail = 0;
  for (const [name, text, want] of cases) {
    if (inPlace(text) !== want) { fail += 1; console.log('  FAIL', name); }
  }
  console.log(`self-test: ${cases.length - fail} of ${cases.length} cases pass, ${fail} fail`);
  process.exit(fail ? 1 : 0);
}

function walk(dir, out) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, e.name);
    if (e.isDirectory()) walk(abs, out);
    else if (/\.(js|jsx)$/.test(e.name)) out.push(abs);
  }
  return out;
}

if (process.argv.includes('--self-test')) selfTest();
else {
  const found = walk(SRC, []).filter((f) => inPlace(fs.readFileSync(f, 'utf8')))
    .map((f) => path.relative(path.join(HERE, '..'), f).replace(/\\/g, '/'));
  found.forEach((f) => console.log(`  ${f}`));
  console.log(`${found.length} modal(s) drawn inside the page instead of at the end of <body>`);
  process.exit(found.length ? 1 : 0);
}
