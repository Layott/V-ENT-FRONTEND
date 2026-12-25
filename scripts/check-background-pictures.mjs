#!/usr/bin/env node
// A record's picture as a background is written one way: bannerStyle(record).
//
// The API answers "/media/...", which is an address on the API's host. Written
// by hand into `url(${t.banner})` the browser asks the SITE for it and gets a
// 404, silently: the card is just grey. It happened on the home page (fixed by
// mapping there), then on "My tournaments" and search (25 December 2026).
// `url(${undefined})` is the same fault again: it asks for a page called
// "undefined".
//
//   node scripts/check-background-pictures.mjs
//   node scripts/check-background-pictures.mjs --self-test

import fs from 'node:fs';
import path from 'node:path';

const HAND_WRITTEN = /background(?:Image)?\s*:\s*`[^`]*url\((["']?)\$\{([^}]+)\}/g;
/** A bundled import carries its own address. */
const bundled = (expr) => /^\w+\.src$/.test(expr.trim());

export const faults = (source) => [...source.matchAll(HAND_WRITTEN)]
  .filter((m) => !bundled(m[2]))
  .map((m) => ({ line: source.slice(0, m.index).split('\n').length, expr: m[2].trim() }));

if (process.argv.includes('--self-test')) {
  const cases = [
    ['the My tournaments row', 'style={banner ? {\n backgroundImage: `url(${banner})`\n} : undefined}', 1],
    ['the search card', 'style={{ backgroundImage: `url(${t.banner_image})` }}', 1],
    ['a quoted address', 'style={{ backgroundImage: `url("${o.banner}")` }}', 1],
    ['the short property', 'style={{ background: `#111 url(${x}) center` }}', 1],
    ['the helper', 'style={bannerStyle(t)}', 0],
    ['a bundled picture', 'style={{ backgroundImage: `url(${joinThousandsGamers.src})` }}', 0],
    ['a font face', '`src: url("${a.url}")`', 0],
  ];
  const bad = cases.filter(([, code, want]) => faults(code).length !== want);
  bad.forEach(([name]) => console.error('  wrong on: ' + name));
  console.log(`${cases.length - bad.length} of ${cases.length} cases pass`);
  process.exit(bad.length ? 1 : 0);
}

const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const at = path.join(dir, e.name);
  return e.isDirectory() ? walk(at) : /\.jsx?$/.test(e.name) ? [at] : [];
});
const found = walk('src').filter((f) => !f.replace(/\\/g, '/').endsWith('src/lib/mediaUrl.js'))
  .flatMap((f) => faults(fs.readFileSync(f, 'utf8')).map((x) => `${f}:${x.line}  ${x.expr}`));
found.forEach((f) => console.error('  ' + f + '  use bannerStyle(record) from src/lib/mediaUrl.js'));
console.log(`background pictures: ${found.length} written by hand`);
process.exit(found.length ? 1 : 0);
