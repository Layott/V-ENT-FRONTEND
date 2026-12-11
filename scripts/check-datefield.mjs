// A DateField hands its onChange an event-shaped object, never the value.
//
// src/components/date-field/DateField.js calls
//   onChange({ target: { value, id, name } })
// so a caller reads `e.target.value`, the same as a native input. Written as
// `onChange={v => set('start', v)}` or `onChange={setStart}`, the caller stores
// the whole object, the field shows nothing, and the save sends "[object
// Object]" or a 500.
//
// It happened twice: a wizard first, then the Challengers Cup's edit page on
// 11 December 2026 (inbox 675: "the date pickers do not move", then a server
// error on save). Inbox 696 is this catcher (R28: a fault seen twice).
//
// For every <DateField ...> in src it reads the onChange expression:
//   ok        an arrow whose argument is read as `arg.target...`, or a handler
//             in the same file that does, or a handler factory call whose
//             inner function does
//   passed on a prop handed through (`onChange={onChange}`): the parent sees
//             the same event, which the parent's own DateField-shaped
//             contract already says
//   FAULT     a state setter, an arrow that uses its argument as the value,
//             or a handler that never reads `.target`
//
//   node scripts/check-datefield.mjs
//   node scripts/check-datefield.mjs --self-test

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(HERE, '..', 'src');

/** Every opening tag `<DateField ...>`, braces and quotes honoured. */
export function dateFieldTags(source) {
  const out = [];
  let i = 0;
  while ((i = source.indexOf('<DateField', i)) !== -1) {
    if (!/[\s/>]/.test(source[i + 10] || '')) { i += 10; continue; }
    let depth = 0;
    let quote = null;
    let j = i + 10;
    for (; j < source.length; j += 1) {
      const c = source[j];
      if (quote) {
        if (c === quote && source[j - 1] !== '\\') quote = null;
        continue;
      }
      if (c === '"' || c === "'" || c === '`') { quote = c; continue; }
      if (c === '{') depth += 1;
      else if (c === '}') depth -= 1;
      else if (c === '>' && depth === 0) break;
    }
    out.push({ at: i, text: source.slice(i, j + 1) });
    i = j;
  }
  return out;
}

/** The expression inside `onChange={...}`, or null. */
export function onChangeOf(tag) {
  const k = tag.indexOf('onChange={');
  if (k === -1) return null;
  let depth = 0;
  for (let j = k + 9; j < tag.length; j += 1) {
    if (tag[j] === '{') depth += 1;
    else if (tag[j] === '}') {
      depth -= 1;
      if (depth === 0) return tag.slice(k + 10, j).trim();
    }
  }
  return null;
}

const ID = '[A-Za-z_$][\\w$]*';
const readsTarget = (body, param) => new RegExp(`\\b${param}\\s*\\??\\.\\s*target\\b`).test(body)
  // Destructured in the signature: ({ target }) => target.value
  || false;

/** The arrow's parameter and body, or null when it is not an arrow. */
function arrow(expr) {
  const m = new RegExp(`^(?:async\\s*)?(?:\\(\\s*(${ID})?\\s*\\)|(${ID})|\\(\\s*\\{\\s*target\\s*\\}\\s*\\))\\s*=>\\s*([\\s\\S]*)$`).exec(expr);
  if (!m) return null;
  if (/^\(\s*\{\s*target/.test(expr)) return { param: null, destructured: true, body: m[3] };
  return { param: m[1] || m[2] || '', body: m[3] };
}

/** How a handler defined in this file treats its argument. */
function handlerIn(source, name, depth = 0) {
  if (depth > 2) return 'unknown';
  const setter = new RegExp(`const\\s*\\[\\s*${ID}\\s*,\\s*${name}\\s*\\]\\s*=\\s*(?:React\\.)?useState`);
  if (setter.test(source)) return 'setter';
  // const name = useCallback((e) => ..., [...]) | const name = (e) => ... | function name(e) {...}
  const def = new RegExp(`(?:const|let)\\s+${name}\\s*=\\s*(?:useCallback\\(\\s*)?([\\s\\S]{0,900})`).exec(source)
    || new RegExp(`function\\s+${name}\\s*\\(([\\s\\S]{0,900})`).exec(source);
  if (!def) {
    // A prop handed through: function X({ onChange, ... }) or props.onChange.
    if (new RegExp(`[({,]\\s*${name}\\s*[,}=]`).test(source)) return 'passed';
    return 'unknown';
  }
  let text = def[1];
  if (def[0].startsWith('function')) text = `(${text}`;
  const a = arrow(text.replace(/^\s+/, ''));
  if (a) {
    // A factory: const set = (key) => (e) => ...: the inner function is the handler.
    const inner = arrow(a.body.replace(/^\s+/, ''));
    if (inner) return classifyArrow(inner, source, depth + 1, 'factory');
    return classifyArrow(a, source, depth + 1);
  }
  const fn = new RegExp(`^\\(\\s*(${ID})\\s*\\)\\s*\\{([\\s\\S]*)$`).exec(text);
  if (fn) return readsTarget(fn[2], fn[1]) ? 'ok' : 'value';
  return 'unknown';
}

function classifyArrow(a, source, depth, kind = 'arrow') {
  if (a.destructured) return 'ok';
  if (!a.param) return 'ignores';
  if (readsTarget(a.body, a.param)) return kind === 'factory' ? 'ok' : 'ok';
  // Handing the whole event on: e => handle(e) / e => props.onChange(e)
  const handed = new RegExp(`^\\{?\\s*(?:return\\s+)?(${ID}(?:\\.${ID})?)\\(\\s*${a.param}\\s*\\)`).exec(a.body.trim());
  if (handed) {
    const target = handed[1];
    if (target.includes('.')) return 'passed';
    // Handed whole to something that reads `.target` (or hands it on again)
    // is fine; handed to a setter or anything this file cannot show reading
    // `.target` is the 675 shape: `v => setStart(v)`.
    const how = handlerIn(source, target, depth);
    return how === 'ok' || how === 'passed' ? how : 'value';
  }
  return 'value';
}

/** One verdict per <DateField> in a file: [{ line, expr, verdict }]. */
export function verdictsIn(source) {
  const out = [];
  for (const tag of dateFieldTags(source)) {
    const expr = onChangeOf(tag.text);
    const line = source.slice(0, tag.at).split('\n').length;
    if (expr === null) { out.push({ line, expr: '(none)', verdict: 'ok' }); continue; }
    let verdict;
    const a = arrow(expr);
    if (a) verdict = classifyArrow(a, source, 0);
    else if (new RegExp(`^${ID}$`).test(expr)) {
      const how = handlerIn(source, expr);
      verdict = how === 'setter' ? 'setter' : how;
    } else if (new RegExp(`^${ID}\\(`).test(expr)) {
      verdict = handlerIn(source, expr.slice(0, expr.indexOf('(')).trim());
      if (verdict === 'setter') verdict = 'value';
    } else if (new RegExp(`^${ID}\\.${ID}$`).test(expr)) verdict = 'passed';
    else verdict = 'unknown';
    out.push({ line, expr, verdict });
  }
  return out;
}

const FAULTS = new Set(['setter', 'value', 'ignores']);
const WHY = {
  setter: 'a state setter stores the whole { target } object',
  value: 'the argument is used as the value; read e.target.value',
  ignores: 'the new date is thrown away',
};

/* ------------------------------------------------------------------ self-test */

const CASES = [
  ['reads e.target.value', `<DateField value={a} onChange={e => setA(e.target.value)} />`, 0],
  ['parenthesised, optional chain', `<DateField onChange={(e) => set('end', e?.target?.value)} />`, 0],
  ['the 675 shape: the argument is the value', `<DateField value={f.start} onChange={v => set('start', v)} />`, 1],
  ['a state setter handed the event',
    `const [when, setWhen] = useState('');\n<DateField value={when} onChange={setWhen} />`, 1],
  ['a handler that reads target',
    `const pick = useCallback((e) => { setWhen(e.target.value); }, []);\n<DateField onChange={pick} />`, 0],
  ['a handler that does not',
    `const pick = (d) => { setWhen(d); };\n<DateField onChange={pick} />`, 1],
  ['a handler factory reading target',
    `const set = (key) => (e) => setForm(f => ({ ...f, [key]: e.target.value }));\n<DateField onChange={set('to')} />`, 0],
  ['a handler factory using the value',
    `const set = (key) => (value) => setForm(f => ({ ...f, [key]: value }));\n<DateField onChange={set('to')} />`, 1],
  ['a prop handed through', `function Row({ value, onChange }) {\n  return <DateField value={value} onChange={onChange} />;\n}`, 0],
  ['the event handed to a handler that reads it',
    `function go(e) { save(e.target.value); }\n<DateField onChange={e => go(e)} />`, 0],
  ['a > inside the braces does not end the tag',
    `<DateField min={a > b ? a : b} onChange={v => setA(v)} />`, 1],
  ['two fields, one right one wrong',
    `<DateField onChange={e => setA(e.target.value)} />\n<DateField onChange={v => setB(v)} />`, 1],
];

if (process.argv.includes('--self-test')) {
  let bad = 0;
  for (const [what, src, expected] of CASES) {
    const got = verdictsIn(src).filter(v => FAULTS.has(v.verdict)).length;
    if (got !== expected) { console.error(`SELF-TEST ${what}: expected ${expected}, got ${got}`); bad += 1; }
    else console.log(`ok: ${what} -> ${got}`);
  }
  if (bad) process.exit(1);
  console.log(`self-test: ${CASES.length} case(s), catches the 675 shape and leaves the right ones alone`);
  process.exit(0);
}

/* ---------------------------------------------------------------- the sweep */

function* jsFiles(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* jsFiles(p);
    else if (/\.(js|jsx|mjs)$/.test(entry.name)) yield p;
  }
}

let fields = 0;
let passed = 0;
const unknown = [];
const faults = [];
for (const file of jsFiles(SRC)) {
  if (file.endsWith(path.join('date-field', 'DateField.js'))) continue;
  const source = fs.readFileSync(file, 'utf8');
  if (!source.includes('<DateField')) continue;
  for (const v of verdictsIn(source)) {
    fields += 1;
    const where = `${path.relative(path.join(HERE, '..'), file).replace(/\\/g, '/')}:${v.line}`;
    if (FAULTS.has(v.verdict)) faults.push(`${where}  onChange={${v.expr.slice(0, 70)}}  ${WHY[v.verdict]}`);
    else if (v.verdict === 'passed') passed += 1;
    else if (v.verdict === 'unknown') unknown.push(`${where}  onChange={${v.expr.slice(0, 70)}}`);
  }
}

if (fields === 0) {
  console.error('NOTHING WAS CHECKED: no <DateField> found under src. The search is wrong, not the code.');
  process.exit(1);
}
if (unknown.length) {
  console.log(`${unknown.length} onChange(s) this check cannot read (read them by hand):`);
  for (const u of unknown) console.log(`  ? ${u}`);
}
if (faults.length) {
  console.error(`${faults.length} DateField onChange fault(s) of ${fields} field(s):\n`);
  for (const f of faults) console.error(`  - ${f}`);
  console.error('\nDateField calls onChange({ target: { value } }). Read e.target.value.');
  process.exit(1);
}
console.log(`${fields} DateField(s) checked, 0 fault(s) (${passed} handed through a prop)`);
