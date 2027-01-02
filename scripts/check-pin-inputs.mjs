// A wallet PIN box is never a password box (found on the Android emulator, 2 January 2027).
//
// Chrome checks what is typed into type="password" against leaked passwords, and
// every four digit number has leaked: joining a paid crowd game put "Change your
// password" over the running game. The same box was built by hand in sixteen
// places. src/components/pin-input/PinInput.js is the one box; this fails on any
// <input> that is both numeric and a password.
//
//   node scripts/check-pin-inputs.mjs
//   node scripts/check-pin-inputs.mjs --self-test
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src');

/** Each <input ...> tag with where it starts; braces may hold arrows and tags' own ">". */
function inputs(text) {
  const out = [];
  for (const hit of text.matchAll(/<input\b/g)) {
    let depth = 0; let i = hit.index;
    for (; i < text.length; i += 1) {
      if (text[i] === '{') depth += 1;
      else if (text[i] === '}') depth -= 1;
      else if (text[i] === '>' && depth === 0) break;
    }
    out.push([hit.index, text.slice(hit.index, i + 1)]);
  }
  return out;
}

export function faults(text) {
  const byName = /const\s+(\w+)\s*=[^;\n]*'password'/g;
  const names = [...text.matchAll(byName)].map((m) => m[1]);
  return inputs(text).filter(([, tag]) => /inputMode=["{]["']?numeric/.test(tag)
    && (/type=["{]["']?password/.test(tag) || /type=\{[^}]*'password'/.test(tag)
      || names.some((n) => tag.includes(`type={${n}}`))))
    .map(([at]) => text.slice(0, at).split('\n').length);
}

if (process.argv.includes('--self-test')) {
  const cases = [
    ['a PIN as a password', '<input className={s.a} type="password" inputMode="numeric" maxLength={4} />', 1],
    ['the same over lines, with an arrow first', '<input\n  onChange={(e) => set(e.target.value)}\n  type="password"\n  inputMode="numeric" />', 1],
    ['the type kept in a name', "const kind = show ? 'text' : 'password';\n<input type={kind} inputMode=\"numeric\" />", 1],
    ['a real password', '<input type="password" autoComplete="current-password" />', 0],
    ['a code from an app', '<input type="text" inputMode="numeric" autoComplete="one-time-code" />', 0],
    ['the shared box', '<PinInput maxLength={4} value={pin} />', 0],
    ['two inputs, one each', '<input type="password" /><input type="text" inputMode="numeric" />', 0],
  ];
  const bad = cases.filter(([, text, want]) => faults(text).length !== want);
  bad.forEach(([name]) => console.log(`FAILED: ${name}`));
  console.log(`${bad.length} of ${cases.length} self-test case(s) failed`);
  process.exit(bad.length ? 1 : 0);
}

let found = 0; let read = 0;
for (const file of fs.readdirSync(SRC, { recursive: true })) {
  if (!file.endsWith('.js')) continue;
  read += 1;
  for (const line of faults(fs.readFileSync(path.join(SRC, file), 'utf8'))) {
    found += 1;
    console.log(`src/${file.replaceAll('\\', '/')}:${line}  a PIN box that browsers treat as a password. Use PinInput.`);
  }
}
console.log(`${read} file(s) read, ${found} PIN box(es) built as a password`);
process.exit(found ? 1 : 0);
