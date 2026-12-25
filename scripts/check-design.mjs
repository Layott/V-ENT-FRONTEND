// The design bans, actually checked.
//
// CEO, 3 September 2026, quoting an AFC session's own account of its weak spot:
//
//   "'Matches the constants' is checked by eye, not by anything. The bans are
//   all grep-able... and nothing greps them... so compliance depends on me
//   remembering, which is exactly the thing that fails at 2am."
//
// So this greps them. Every rule below is already a hard rule in CLAUDE.md and
// has been for weeks; what was missing was anything that could tell whether the
// code obeyed it.
//
//   node scripts/check-design.mjs
//   node scripts/check-design.mjs --self-test
//
// CALIBRATION IS THE WHOLE JOB HERE. A design lint that reports four hundred
// things is a design lint nobody runs. Two decisions keep it honest:
//
//   1. It checks CSS Modules and JSX in `src/`, and only the properties the
//      bans actually name. It does not have opinions of its own.
//   2. Every rule carries the exceptions the rules themselves grant:
//      `:focus-visible` outlines are REQUIRED for accessibility, native form
//      controls draw their own borders, and a checkerboard made of
//      `linear-gradient` is a transparency indicator rather than a decorative
//      wash. Those are in the self-test, not in somebody's head.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(HERE, '..', 'src');

/** A line that is allowed to break a rule, and why.
 *
 * These are exceptions the RULES THEMSELVES grant, not taste. Each is in the
 * self-test so it cannot quietly widen.
 */
const ALLOWED = [
  // Accessibility. The rules require a visible focus ring.
  /:focus-visible/,
  /outline:\s*2px/,
  // A comment explaining a ban is not a breach of it. Deliberately NOT applied
  // to the em dash rule: that one bans the character everywhere, comments and
  // commit messages included, so a comment gets no pass.
  /^\s*(\/\/|\/\*|\*)/,
  // The transparency checkerboard behind a broadcast preview: four gradients
  // making a chequer, not a decorative wash.
  /34353b|checkerboard/,
  // A loading spinner. The rules allow motion for real feedback and name
  // loading as an example, and a spinner is drawn with a ring and a rotation:
  // banning it would ban the loading state the same rules REQUIRE.
  /animation:\s*spin\b|@keyframes\s+spin\b|\bspinner\b|\bloader\b/i,
];

//: Rules that no comment exemption applies to.
const NO_COMMENT_PASS = new Set(['em-dash']);

// One finding per line, the most specific rule first. A divider is also a
// border with a width, and counting it as both made one line two breaches: the
// self-test said so ("a divider rule: expected 1, got 2") and nothing ran the
// self-test, so the count was double for weeks (found 10 October 2026).
const RULES = [
  {
    id: 'divider',
    why: 'a divider line. Use whitespace, or a background step.',
    test: /<hr\b|border-bottom:\s*1px|border-top:\s*1px/i,
  },
  {
    id: 'dashed',
    why: 'a dashed outline. An empty state is a filled surface or plain text.',
    test: /border[^;]*\bdashed\b/i,
  },
  {
    id: 'hairline',
    why: 'structure built from a 1px stroke. Use a filled surface and space.',
    // A border with a visible width. `border: none` and `border: 0` are the fix,
    // not the fault, so they are not matched.
    test: /(^|[^-\w])border(-(top|right|bottom|left))?\s*:\s*(?!none|0\b|0px)[^;]*\b\d+px\b/i,
  },
  {
    id: 'glow',
    why: 'a glow or halo. Emphasis is colour, weight, size and fill.',
    // `box-shadow: 0 0 <n>` is a glow. A downward elevation shadow is not.
    test: /box-shadow:\s*(inset\s+)?0\s+0\s+\d|drop-shadow\(\s*0\s+0\s/i,
  },
  {
    id: 'ambient-motion',
    why: 'something that shimmers, sparkles or loops for ever. A flat pulse is allowed; these are not.',
    // A pulse, ping, breath or blink may repeat on a live dot (owner, 22
    // December 2026: "remove the no pulse rule"). globals.css stops every
    // animation under prefers-reduced-motion, so it stops there too. The dot
    // itself stays flat: a pulse WITH a glow ring is still caught by `glow`.
    test: {
      test(line) {
        if (/@keyframes\s+[\w-]*(glow|shimmer|sparkle)/i.test(line)) return true;
        const m = /animation:([^;]*)/i.exec(line);
        if (!m) return false;
        if (/(glow|shimmer|sparkle)/i.test(m[1])) return true;
        // Capitals matter for ping: `livePing` is a ping, `typing` is not.
        const pulses = /pulse|breath|blink/i.test(m[1])
          || /(^|[\s_-])ping\b|[a-z]Ping\b/.test(m[1]);
        return /\binfinite\b/i.test(m[1]) && !pulses;
      },
    },
  },
  {
    id: 'pure-black-or-white',
    why: 'a pure black or pure white surface. Use an off-white or a real dark.',
    test: /background(-color)?:\s*(#fff\b|#ffffff\b|#000\b|#000000\b|white\b|black\b)/i,
  },
  {
    id: 'decorative-blur',
    why: 'a blurred shape, which is glow. Blur the background behind an overlay (backdrop-filter) instead.',
    // Background blur behind a modal, sheet, menu or sticky bar is allowed
    // since 22 December 2026 (owner: "remove the no blur background rule").
    test: /(^|[^-\w])filter:\s*[^;]*\bblur\(/i,
  },
  {
    id: 'banned-typeface',
    why: 'Inter, Geist or Space Grotesk. This platform is Clash Grotesk.',
    test: /font-family:[^;]*\b(Inter|Geist|Space Grotesk)\b/i,
  },
  {
    id: 'em-dash',
    why: 'an em or en dash. Use a hyphen, a comma, a colon or parentheses.',
    // Written as ESCAPES rather than as the characters themselves.
    //
    // On 7 September 2026 a sweep that replaced every em and en dash in the
    // repository reached into this line and replaced the two inside the
    // character class, turning it into the range `[ - - ]` - which matches
    // almost everything, and reported 169,170 breaches on the next run.
    //
    // A checker that contains the thing it looks for is a checker that any
    // bulk edit can disarm. The escapes are immune, and the file is now on
    // that sweep's leave-alone list as well: both, because either alone has
    // already failed once.
    test: new RegExp("[" + String.fromCharCode(0x2014, 0x2013) + "]"),
  },
];

//: An exception written at the place it applies, with the reason attached:
//
//    /* design-allow pure-black-or-white: the white plate a client's badge is
//       drawn on. A logo made for white disappears on a dark row. */
//    background: #fff;
//
// Preferred over adding a pattern to ALLOWED, which widens the rule for the
// whole codebase to excuse one line. The rule id is required and the reason is
// required: an exception nobody can read is an exception nobody can review.
const ALLOW_HERE = /design-allow\s+([a-z-]+)\s*:\s*(?!\*\/)\S/;

export function findingsIn(source, file = '<source>') {
  const out = [];
  const lines = source.split(/\r?\n/);
  // Which rule the comment above this line excuses, if any. Cleared by the
  // first line that is not blank and not part of that comment, so an exception
  // covers the one declaration it was written for and not the rest of the file.
  let allowHere = '';
  // A reason worth writing rarely fits on one line, so the exception is allowed
  // to run over. Nothing between the marker and the closing `*\/` clears it.
  let stillReading = false;
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const asked = ALLOW_HERE.exec(line);
    if (asked) {
      allowHere = asked[1];
      stillReading = !line.includes('*/');
      continue;
    }
    if (stillReading) {
      if (line.includes('*/')) stillReading = false;
      continue;
    }
    const excused = ALLOWED.some((ok) => ok.test(line));
    for (const rule of RULES) {
      if (excused && !NO_COMMENT_PASS.has(rule.id)) continue;
      if (allowHere === rule.id) continue;
      if (rule.test.test(line)) {
        out.push({ file, line: i + 1, id: rule.id, why: rule.why,
                   text: line.trim().slice(0, 90) });
        break;
      }
    }
    if (line.trim() && !line.trim().startsWith('*')) allowHere = '';
  }
  out.push(...stripesIn(source, file, lines));
  return out;
}

//: A coloured stripe down the left edge of a card or hero, the "accent bar"
// the vibecoded-look rule bans. It is a whole rule block rather than one
// line (an absolutely placed element, at the left, a few pixels wide, the
// full height, with a fill), so the line rules above cannot see it. Found
// twice on 10 October 2026, on the marketplace hero and the shop hero.
const STRIPE = {
  id: 'accent-stripe',
  why: 'a coloured stripe down the left edge. Emphasis is fill, colour and weight.',
};
function stripesIn(source, file, lines) {
  const out = [];
  const block = /\{([^{}]*)\}/g;
  let m;
  while ((m = block.exec(source))) {
    const body = m[1];
    if (!/position:\s*absolute/i.test(body)) continue;
    if (!/(^|[;\s])left:\s*0(px)?\s*;/i.test(body)) continue;
    if (!/(^|[;\s])width:\s*[1-8]px\s*;/i.test(body)) continue;
    if (!/(^|[;\s])height:\s*100%/i.test(body)) continue;
    if (!/background(-color)?:/i.test(body)) continue;
    const at = source.slice(0, m.index).split(/\r?\n/).length;
    // The same written exception as the line rules, on the line above the block.
    let above = at - 2;
    while (above >= 0 && !lines[above].trim()) above -= 1;
    const asked = above >= 0 ? ALLOW_HERE.exec(lines[above]) : null;
    if (asked && asked[1] === STRIPE.id) continue;
    out.push({ file, line: at, id: STRIPE.id, why: STRIPE.why, text: lines[at - 1].trim().slice(0, 90) });
  }
  return out;
}

function walk(dir, files = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, files);
    else if (/\.(css|js|jsx)$/.test(entry.name)) files.push(full);
  }
  return files;
}

/* ------------------------------------------------------------------ self-test */

const CASES = [
  ['an outlined card', '.card { border: 1px solid #333; }', 1],
  ['border none is the fix, not the fault', '.card { border: none; }', 0],
  ['border 0 is also the fix', '.btn { border: 0; }', 0],
  ['a focus ring is required', '.btn:focus-visible { outline: 2px solid #fff; }', 0],
  ['a divider rule', '.row { border-bottom: 1px solid #222; }', 1],
  ['an hr', '  return <hr className={styles.line} />;', 1],
  ['a dashed empty box', '.empty { border: 2px dashed #444; }', 1],
  ['a glow', '.dot { box-shadow: 0 0 12px #4caf50; }', 1],
  ['an elevation shadow is fine', '.card { box-shadow: 0 6px 18px rgba(0,0,0,0.4); }', 0],
  ['a flat pulsing live dot is allowed', '.dot { animation: pulse 2s infinite; }', 0],
  ['and so are a ping, a breath and a blink', '.a { animation: livePing 1s infinite; }\n.b { animation: breathe 3s ease infinite; }\n.c { animation: st_blink 1s infinite; }', 0],
  ['its keyframes are allowed too', '@keyframes pulse {', 0],
  ['a pulsing dot WITH a glow ring is still a glow', '.dot { animation: pulse 2s infinite; }\n.dot { box-shadow: 0 0 12px #4caf50; }', 1],
  ['a shimmer is not a pulse', '.bar { animation: shimmer 1.4s infinite; }', 1],
  ['nor are shimmer keyframes', '@keyframes cardShimmer {', 1],
  ['a glow by keyframes', '@keyframes glow {', 1],
  ['a word that only contains ping is not a ping', '.caret { animation: typing 1s infinite; }', 1],
  ['a marching arrow that never stops', '.arrow { animation: march 1s linear infinite; }', 1],
  ['a one-shot animation is fine', '.in { animation: st_rise 340ms ease-out; }', 0],
  ['pure white background', '.page { background: #fff; }', 1],
  ['an off-white is fine', '.page { background-color: #f6f5f2; }', 0],
  ['background blur behind a sheet is allowed', '.sheet { backdrop-filter: blur(12px); }', 0],
  ['with its vendor prefix as well', '.sheet { -webkit-backdrop-filter: blur(12px); }', 0],
  ['a blurred orb is glow', '.orb { filter: blur(80px); }', 1],
  ['a banned typeface', "  font-family: 'Inter', sans-serif;", 1],
  ['Clash Grotesk is the house font', "  font-family: 'ClashGrotesk-Variable', sans-serif;", 0],
  // Built from the code point: a dash sweep turned the literal here into a
  // hyphen, and this case then expected a hyphen to fail.
  ['an em dash in a comment', `/* one thing ${String.fromCharCode(0x2014)} then another */`, 1],
  ['a hyphen is fine', '/* one thing - then another */', 0],
  ['a comment naming a ban is not a ban', '// never use border: 1px solid here', 0],
  ['a loading spinner is the motion the rules require',
   '.spinner { animation: spin 0.7s linear infinite; }', 0],
  ['a spinner ring is how a spinner is drawn',
   '.spinner { border: 3px solid rgba(255,255,255,0.1); }', 0],
  ['an exception written at the place it applies, with a reason',
   '/* design-allow pure-black-or-white: the plate a badge is drawn on */\n'
   + '  background: #fff;', 0],
  ['and it covers one declaration, not the rest of the file',
   '/* design-allow pure-black-or-white: the plate a badge is drawn on */\n'
   + '  background: #fff;\n  color: #222;\n  background: #fff;', 1],
  ['an exception naming a different rule does not excuse this one',
   '/* design-allow hairline: something else entirely */\n'
   + '  background: #fff;', 1],
  ['an exception with no reason is not an exception',
   '/* design-allow pure-black-or-white: */\n  background: #fff;', 1],
  ['a reason that runs over several lines still excuses the line it is for',
   '/* design-allow pure-black-or-white: the plate a badge is drawn on.\n'
   + '   A logo drawn for white disappears on a dark row. */\n'
   + '  background: #fff;', 0],
  ['a coloured stripe down the left of a hero',
   '.heroAccent {\n  position: absolute;\n  top: 0;\n  left: 0;\n  width: 4px;\n'
   + '  height: 100%;\n  background-color: var(--v-ent-red);\n}', 1],
  ['a checkbox tick is not a stripe',
   '.box:checked::after {\n  position: absolute;\n  left: 3px;\n  width: 4px;\n'
   + '  height: 8px;\n  background-color: red;\n}', 0],
  ['a bar along the top is not a left stripe',
   '.bar {\n  position: absolute;\n  left: 0;\n  width: 100%;\n  height: 4px;\n'
   + '  background: red;\n}', 0],
  ['and it still stops at the declaration it was written for',
   '/* design-allow pure-black-or-white: the plate a badge is drawn on.\n'
   + '   A logo drawn for white disappears on a dark row. */\n'
   + '  background: #fff;\n  color: #222;\n  background: #fff;', 1],
];

if (process.argv.includes('--self-test')) {
  let bad = 0;
  for (const [what, source, expected] of CASES) {
    const got = findingsIn(source).length;
    if (got !== expected) {
      console.error(`SELF-TEST ${what}: expected ${expected}, got ${got}`);
      bad += 1;
    } else console.log(`ok: ${what} -> ${got}`);
  }
  if (bad) process.exit(1);
  console.log('self-test: catches each ban and grants each exception');
  process.exit(0);
}

/* ---------------------------------------------------------------- the sweep */

// Only when run directly. Without this the sweep fires on `import`, which makes
// the file impossible to probe from a REPL and impossible to reuse from another
// checker: the first thing I tried to do with it ran a full scan and printed
// 129 findings instead of answering the question.
const RUN_DIRECTLY = Boolean(process.argv[1]
  && process.argv[1].split(path.sep).join('/').endsWith('scripts/check-design.mjs'));

if (RUN_DIRECTLY) { main(); }

function main() {
const BASELINE = path.join(HERE, 'design-baseline.json');
const findings = [];
for (const file of walk(SRC)) {
  findings.push(...findingsIn(fs.readFileSync(file, 'utf8'),
                              path.relative(path.join(HERE, '..'), file)));
}

const key = (f) => `${f.file}:${f.id}`;
const now = new Set(findings.map(key));

if (process.argv.includes('--baseline')) {
  fs.writeFileSync(BASELINE, JSON.stringify([...now].sort(), null, 2));
  console.log(`Recorded ${now.size} existing design breaches as the baseline.`);
  console.log('New ones fail from here. The list itself is work to do.');
  process.exit(0);
}

let known = new Set();
try { known = new Set(JSON.parse(fs.readFileSync(BASELINE, 'utf8'))); } catch { /* none yet */ }

const fresh = findings.filter((f) => !known.has(key(f)));
const byRule = {};
for (const f of findings) byRule[f.id] = (byRule[f.id] || 0) + 1;

if (fresh.length) {
  console.error(`${fresh.length} NEW design breach(es):\n`);
  for (const f of fresh.slice(0, 40)) {
    console.error(`  ${f.file}:${f.line}  [${f.id}] ${f.why}`);
    console.error(`      ${f.text}`);
  }
  console.error('\nThese are hard rules in CLAUDE.md. Fix them, or if one is a');
  console.error('genuine exception, write a /* design-allow <rule>: why */');
  console.error('comment on the line above it, or add it to ALLOWED.');
  process.exit(1);
}

console.log(`0 new design breaches. ${findings.length} known, being worked down:`);
for (const [id, n] of Object.entries(byRule).sort((a, b) => b[1] - a[1])) {
  console.log(`  ${String(n).padStart(4)}  ${id}`);
}
}
