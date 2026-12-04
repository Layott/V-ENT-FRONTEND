#!/usr/bin/env node
/* eslint-disable no-console */
/**
 * Where things touch that should not (inbox 629, CEO, 4 December 2026).
 *
 * "especidally plenty parts that the spacong is not done well like i had shown
 * you befiore, theres sveral places that dont have proper spaciong please fix
 * thoroughly." The page he had shown: /signup's "You are already signed in."
 * card, its sentence sitting on its button with no space between.
 *
 * Spacing is measured here, not eyeballed. Every route under src/app is loaded in
 * Chrome at 1440 and at 390, and four shapes are named:
 *
 *   touching      a sentence and a button (or a field) stacked with under 4px
 *                 between them (2px for a label over its own field)
 *   glued         two controls side by side with under 4px between them
 *   butted        two filled surfaces stacked or side by side with under 4px
 *                 between them, so they read as one (table rows excepted: a zebra
 *                 table is meant to touch)
 *   overlapping   a control covering 1 to 12px of a sentence in the same layer
 *   cramped       a filled surface at least 120 x 48 whose text sits under 6px
 *                 from its edge (no inner padding)
 *
 * Usage:
 *   node scripts/check-spacing.mjs --self-test           fixtures, both ways
 *   node scripts/check-spacing.mjs                       every route, 1440, signed out
 *   VIEW=mobile AS=user USER=demo_organizer PASS=... node scripts/check-spacing.mjs
 *   ONLY=/signup,/tournaments node scripts/check-spacing.mjs
 *
 * Output: scripts/audit-out/spacing-<view>-<as>/report.json, report.md and a
 * picture of each route's first faults, outlined, for reading by hand.
 * Prints "N spacing fault(s) on M route(s)"; exits 1 while any remain. A route
 * that could not be loaded is NOT clean: it is counted and printed as
 * unmeasured, and any unmeasured route fails the run (a server that died
 * halfway through once read as 0 faults on 164 routes).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP = path.join(HERE, '..', 'src', 'app');
const BASE = process.env.AUDIT_BASE || 'http://localhost:3005';
const API = process.env.AUDIT_API || 'http://127.0.0.1:8000';
const VIEW = process.env.VIEW || 'desktop';
const AS = process.env.AS || 'anon';
const CHROME = process.env.CHROME_BIN || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const SIZES = { desktop: { width: 1440, height: 900 }, mobile: { width: 390, height: 844, isMobile: true, hasTouch: true } };
const OUT = path.join(HERE, 'audit-out', `spacing-${VIEW}-${AS}`);
const SKIP = [/^\/api\//, /^\/email-verified/, /^\/wallet-topup-callback/, /^\/logout/];

// ---------------------------------------------------------------------------
// The measure. Runs inside the page, so it carries everything it needs.
// ---------------------------------------------------------------------------
export function measureSpacing() {
  const MAX = 60;
  const isVisible = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none' || Number(cs.opacity) < 0.05) return false;
    // Inside a collapsed panel (overflow hidden, squeezed to nothing) it is
    // not on screen, whatever its own box says (/rankings details at 390).
    for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) {
      const ps = getComputedStyle(n);
      if (ps.overflow !== 'visible' && n.getBoundingClientRect().height < 2) return false;
    }
    return true;
  };
  const alpha = (c) => {
    const m = /rgba?\(([^)]+)\)/.exec(c || '');
    if (!m) return 0;
    const parts = m[1].split(',').map((x) => parseFloat(x));
    return parts.length === 4 ? parts[3] : 1;
  };
  const CONTROL = 'button, a[role="button"], [role="tab"], input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]), select, textarea';
  const isField = (el) => /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName);
  const ownText = (el) => Array.from(el.childNodes)
    .filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').trim();
  const where = (el) => {
    const cls = (typeof el.className === 'string' ? el.className : '').split(/\s+/).filter(Boolean)
      .slice(0, 2).map((c) => c.replace(/__[A-Za-z0-9_-]+$/, '').replace(/_[A-Za-z0-9]{5}$/, '')).join('.');
    const text = (el.innerText || el.value || el.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 40);
    return `${el.tagName.toLowerCase()}${cls ? '.' + cls : ''}${text ? ` "${text}"` : ''}`;
  };
  const inTable = (el) => !!el.closest('table, [role="table"], [role="grid"], [role="row"]');
  const all = Array.from(document.body.querySelectorAll('*')).filter((el) => !el.closest('[data-spacing-ignore], svg, nextjs-portal'));
  const controls = all.filter((el) => el.matches(CONTROL) && isVisible(el));
  const texts = all.filter((el) => !el.matches(CONTROL) && !el.closest(CONTROL) && ownText(el).length >= 2 && isVisible(el));
  const filled = all.filter((el) => {
    if (el.matches(CONTROL) || !isVisible(el)) return false;
    const cs = getComputedStyle(el);
    if (alpha(cs.backgroundColor) < 0.05) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 60 || r.height < 24) return false;
    const parent = el.parentElement;
    if (parent && getComputedStyle(parent).backgroundColor === cs.backgroundColor) return false;
    return true;
  });
  const rect = (el) => el.getBoundingClientRect();
  // What a reader sees: a sentence's own glyphs, and a control's filled box
  // (or its glyphs when it has no fill). A menu row padded inside reads as
  // spaced even when the rows' boxes meet; a sentence on a filled button does
  // not, however the boxes are drawn (calibration, 4 December 2026).
  const glyphs = (el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    const r = range.getBoundingClientRect();
    return r.width > 0 && r.height > 0 ? r : el.getBoundingClientRect();
  };
  const seen = (el) => {
    const cs = getComputedStyle(el);
    const drawn = alpha(cs.backgroundColor) >= 0.05 || isField(el);
    return drawn ? el.getBoundingClientRect() : glyphs(el);
  };
  const floating = (el) => {
    for (let n = el; n && n !== document.body; n = n.parentElement) {
      if (getComputedStyle(n).position === 'fixed') return true;
    }
    return false;
  };
  const xOverlap = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left);
  const yOverlap = (a, b) => Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  // A dialog and the page under it are different layers, never neighbours
  // (calibration, 4 December 2026: the help panel's heading "touched" the
  // search box it was drawn over).
  const layer = (el) => el.closest('[role="dialog"], [aria-modal="true"]');
  const related = (a, b) => a.contains(b) || b.contains(a) || layer(a) !== layer(b);
  const faults = [];
  const add = (kind, a, b, gap) => {
    if (faults.length >= MAX) return;
    const ra = rect(a);
    const rb = b ? rect(b) : ra;
    faults.push({ kind, a: where(a), b: b ? where(b) : '', gap: Math.round(gap * 10) / 10,
      pinned: floating(a) || (b ? floating(b) : false),
      box: { x: Math.min(ra.left, rb.left) + scrollX, y: Math.min(ra.top, rb.top) + scrollY,
        w: Math.max(ra.right, rb.right) - Math.min(ra.left, rb.left),
        h: Math.max(ra.bottom, rb.bottom) - Math.min(ra.top, rb.top) } });
  };

  // touching: a sentence and a control stacked with no room between them.
  for (const c of controls) {
    if (floating(c) && !c.closest('[role="dialog"]')) continue;
    const cPinned = floating(c);
    const rc = seen(c);
    for (const t of texts) {
      if (related(c, t)) continue;
      // Fixed chrome (the bottom menu) drawn over a page control is a layer,
      // not a neighbour (calibration, 4 December 2026, /search at 390).
      if (floating(t) !== cPinned) continue;
      // An info mark inside a label row belongs to the label; the label's own
      // description under it is a pair, not a collision (/teams/create-team).
      if (c.parentElement && ownText(c.parentElement).length >= 2) continue;
      const rt = glyphs(t);
      if (xOverlap(rc, rt) < Math.min(rc.width, rt.width) * 0.3) continue;
      const gap = rt.top >= rc.top ? rt.top - rc.bottom : rc.top - rt.bottom;
      if (gap < -12) continue;
      // A control over the edge of a sentence in the same layer covers it:
      // the partner docs' Copy button sat 8px over its code at 390, and the
      // first version of this checker read any overlap as "not neighbours"
      // and said nothing (4 December 2026).
      if (gap < -1) { add('overlapping', t, c, gap); continue; }
      const labelled = isField(c) && (t.tagName === 'LABEL' || !!t.closest('label'));
      // Under 4px reads as touching; a label 5 or 6px over its chips reads as
      // its label (calibration, 4 December 2026: three such on /community/scrim/create).
      const floor = labelled ? 2 : 4;
      if (gap < floor) add('touching', t, c, gap);
    }
  }
  // glued: two controls side by side with no room between them.
  for (let i = 0; i < controls.length; i += 1) {
    for (let j = i + 1; j < controls.length; j += 1) {
      const a = controls[i]; const b = controls[j];
      if (related(a, b)) continue;
      // Steps or segments sharing one filled track are one control by design
      // (the creation wizard's step strip).
      const par = a.parentElement === b.parentElement ? a.parentElement : null;
      const track = !!par && alpha(getComputedStyle(par).backgroundColor) >= 0.05
        && parseFloat(getComputedStyle(par).paddingLeft) <= 6
        && Array.from(par.children).every((k) => k.matches(CONTROL));
      if (track) continue;
      const ra = seen(a); const rb = seen(b);
      if (yOverlap(ra, rb) < Math.min(ra.height, rb.height) * 0.5) continue;
      const gap = ra.left >= rb.left ? ra.left - rb.right : rb.left - ra.right;
      if (gap >= -1 && gap < 4) add('glued', a, b, gap);
    }
  }
  // butted: two filled surfaces with no room between them. The app's own
  // chrome (sidebar, header, bottom menu) is pinned and meets edge to edge by
  // design, so anything fixed or sticky is left out of this one.
  const pinned = (el) => {
    for (let n = el; n && n !== document.body; n = n.parentElement) {
      const p = getComputedStyle(n).position;
      if (p === 'fixed' || p === 'sticky') return true;
    }
    return false;
  };
  for (let i = 0; i < filled.length; i += 1) {
    for (let j = i + 1; j < filled.length; j += 1) {
      const a = filled[i]; const b = filled[j];
      if (related(a, b) || (inTable(a) && inTable(b)) || pinned(a) || pinned(b)) continue;
      // Square rows of one list with alternating fills are a zebra list and
      // touch by design (/pricing). Same-fill strips that touch (the tournament
      // page's check-in and Part of) and rounded cards still need room.
      const square = (el) => parseFloat(getComputedStyle(el).borderTopLeftRadius) === 0;
      const zebra = a.parentElement === b.parentElement && square(a) && square(b)
        && getComputedStyle(a).backgroundColor !== getComputedStyle(b).backgroundColor;
      if (zebra) continue;
      const ra = rect(a); const rb = rect(b);
      const stacked = xOverlap(ra, rb) > Math.min(ra.width, rb.width) * 0.5;
      const sideBySide = yOverlap(ra, rb) > Math.min(ra.height, rb.height) * 0.5;
      let gap = null;
      if (stacked) gap = ra.top >= rb.top ? ra.top - rb.bottom : rb.top - ra.bottom;
      else if (sideBySide) gap = ra.left >= rb.left ? ra.left - rb.right : rb.left - ra.right;
      if (gap !== null && gap >= -1 && gap < 4) add('butted', a, b, gap);
    }
  }
  // cramped: text with no inner padding inside a filled surface.
  for (const f of filled) {
    const rf = rect(f);
    if (rf.width < 120 || rf.height < 48 || inTable(f)) continue;
    // A box that scrolls its content sideways (code, a wide table) runs its
    // text to the edge by design; so does a map with its own controls.
    if (f.scrollWidth > f.clientWidth + 1 || f.querySelector('table') || f.classList.contains('leaflet-container')) continue;
    for (const t of texts) {
      if (!f.contains(t) || t === f) continue;
      const nearestFill = filled.find((g) => g !== f && f.contains(g) && g.contains(t));
      if (nearestFill) continue;
      // Text pinned over the surface (a badge, an attribution) is an overlay.
      let overlay = false;
      for (let n = t; n && n !== f; n = n.parentElement) {
        if (getComputedStyle(n).position === 'absolute') { overlay = true; break; }
      }
      if (overlay) continue;
      const rt = rect(t);
      const range = document.createRange();
      range.selectNodeContents(t);
      const rr = range.getBoundingClientRect();
      const box = rr.width > 0 ? rr : rt;
      const d = Math.min(box.left - rf.left, rf.right - box.right, box.top - rf.top, rf.bottom - box.bottom);
      if (d < 6 && d > -2) { add('cramped', f, t, d); break; }
    }
  }
  return faults;
}

// ---------------------------------------------------------------------------
// The self-test: each shape caught, each near miss left alone.
// ---------------------------------------------------------------------------
const PAGE = (body) => `<!doctype html><html><body style="margin:0;background:#151518;color:#eee;font:16px sans-serif">${body}</body></html>`;
const CASES = [
  ['text touching a button is caught', 'touching',
    '<div style="background:#212225;padding:16px;width:360px"><p style="margin:0">You are already signed in.</p><button style="display:block;padding:10px">Go home</button></div>'],
  ['the same with a gap passes', null,
    '<div style="background:#212225;padding:16px;width:360px"><p style="margin:0 0 12px">You are already signed in.</p><button style="display:block;padding:10px">Go home</button></div>'],
  ['a label over its own field passes', null,
    '<div style="background:#212225;padding:16px;width:360px"><label style="display:block;margin-bottom:4px">Name</label><input style="display:block;width:300px;height:40px"></div>'],
  ['two buttons glued are caught', 'glued',
    '<div style="background:#212225;padding:16px;width:360px"><button style="padding:10px;margin:0">One</button><button style="padding:10px;margin:0">Two</button></div>'],
  ['two buttons with a gap pass', null,
    '<div style="background:#212225;padding:16px;width:360px;display:flex;gap:8px"><button style="padding:10px">One</button><button style="padding:10px">Two</button></div>'],
  ['filled panels butted are caught', 'butted',
    '<div style="padding:16px"><div style="background:#26272b;height:60px;width:300px;padding:12px">Check-in</div><div style="background:#26272b;height:60px;width:300px;padding:12px">Part of</div></div>'],
  ['filled panels with a gap pass', null,
    '<div style="padding:16px;display:flex;flex-direction:column;gap:12px"><div style="background:#2a2b30;height:60px;width:300px;padding:12px">A</div><div style="background:#33343a;height:60px;width:300px;padding:12px">B</div></div>'],
  ['a filled surface with no inner padding is caught', 'cramped',
    '<div style="padding:16px"><div style="background:#2a2b30;border-radius:12px;width:300px;height:80px;padding:0"><p style="margin:0">Text on the edge of its card</p></div></div>'],
  ['a small chip with tight padding is left alone', null,
    '<div style="padding:16px"><span style="background:#2a2b30;border-radius:8px;padding:4px 10px">Chip</span></div>'],
  ['menu rows padded inside pass though their boxes meet', null,
    '<nav style="padding:16px;width:240px"><a href="#" style="display:block;padding:8px 12px;color:#eee">Send feedback</a><button style="display:block;width:100%;text-align:left;padding:8px 12px;background:none;border:0;color:#eee;font:inherit">Logout</button></nav>'],
  ['a sentence on a filled button is caught however its row is padded', 'touching',
    '<div style="background:#212225;padding:16px;width:360px"><p style="margin:0;padding:0">You are already signed in.</p><a href="#" role="button" style="display:block;background:#e11;padding:10px;color:#fff">Go home</a></div>'],
  ['a dialog drawn over a page is not touching the page', null,
    '<div style="padding:16px"><input style="display:block;width:300px;height:40px" placeholder="Search"></div><div role="dialog" style="position:fixed;left:16px;top:16px;width:320px;background:#1b1c1f;padding:16px"><p style="margin:0 0 12px">What is this page?</p><button style="padding:10px">Close</button></div>'],
  ['square rows of one list touch by design', null,
    '<div style="padding:16px;width:360px"><div style="border-radius:12px;overflow:hidden"><div style="background:#212225;padding:12px">01 Hosting</div><div style="background:#26272b;padding:12px">02 Studio</div></div></div>'],
  ['rounded cards that touch are still caught', 'butted',
    '<div style="padding:16px;width:360px"><div style="background:#212225;border-radius:14px;padding:16px;height:60px">A</div><div style="background:#26272b;border-radius:14px;padding:16px;height:60px">B</div></div>'],
  ['a fixed menu over a page button is not touching it', null,
    '<div style="padding:16px;height:900px"><button style="margin-top:560px;padding:10px">Lagos</button></div><nav style="position:fixed;left:0;right:0;top:584px;height:60px"><a href="#" style="color:#eee">Teams</a></nav>'],
  ['a button over the edge of a code block is caught', 'overlapping',
    '<div style="position:relative;padding:16px;width:340px"><pre style="margin:28px 0 0;padding:12px;background:#14141a"><code>curl https://api.example.co/api/v1/whoami/ -H Authorization</code></pre><button style="position:absolute;top:16px;right:16px;height:44px">Copy</button></div>'],
  ['content clipped inside a collapsed panel is not measured', null,
    '<div style="padding:16px;width:340px"><div style="max-height:0;overflow:hidden"><span>Nigeria</span><button style="display:block;margin-top:-6px;padding:10px">Follow</button></div></div>'],
  ['an info mark inside a label row with its hint under it passes', null,
    '<div style="padding:16px;width:340px"><span style="display:block">Open to join <button style="padding:2px;height:20px">i</button></span><span style="display:block;margin-top:2px">Anyone can request to join.</span></div>'],
  ['steps sharing one filled track pass', null,
    '<div style="padding:16px"><div style="display:flex;background:#2a2b30;border-radius:10px;width:360px"><button style="flex:1;padding:10px;background:#e11">1 Basic</button><button style="flex:1;padding:10px;background:#2a2b30">2 Format</button></div></div>'],
  ['code that scrolls sideways is not cramped', null,
    '<div style="padding:16px"><pre style="width:260px;overflow-x:auto;background:#14141a;padding:12px;height:60px"><code>const verifier = base64url(randomBytes(32)); const challenge = sha256(verifier);</code></pre></div>'],
  ['zebra table rows are meant to touch', null,
    '<div style="padding:16px"><table style="border-collapse:collapse;width:300px"><tr style="background:#2a2b30"><td style="padding:10px">Row one</td></tr><tr style="background:#33343a"><td style="padding:10px">Row two</td></tr></table></div>'],
];

async function launch() {
  return puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--no-sandbox', '--disable-gpu'] });
}

async function selfTest() {
  const browser = await launch();
  const page = await browser.newPage();
  await page.setViewport({ width: 800, height: 600 });
  let pass = 0;
  const failed = [];
  for (const [name, expect, html] of CASES) {
    await page.setContent(PAGE(html));
    const faults = await page.evaluate(measureSpacing);
    const kinds = new Set(faults.map((f) => f.kind));
    const ok = expect ? kinds.has(expect) : faults.length === 0;
    if (ok) pass += 1; else failed.push(`${name}: got ${JSON.stringify(faults.map((f) => `${f.kind} ${f.a} / ${f.b} ${f.gap}`))}`);
  }
  await browser.close();
  failed.forEach((f) => console.log('  FAIL', f));
  console.log(`self-test: ${pass} of ${CASES.length} cases pass, ${failed.length} fail`);
  process.exit(failed.length ? 1 : 0);
}

// ---------------------------------------------------------------------------
// The walk.
// ---------------------------------------------------------------------------
function discoverRoutes() {
  const routes = [];
  const walk = (dir, rel) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const abs = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(abs, /^\(.*\)$/.test(entry.name) ? rel : `${rel}/${entry.name}`);
      else if (entry.name === 'page.js') routes.push(rel === '' ? '/' : rel);
    }
  };
  walk(APP, '');
  return routes.map((r) => r.replace(/\\/g, '/')).filter((r) => !SKIP.some((re) => re.test(r))).sort();
}

async function seedSlugs() {
  const get = async (p) => { try { return await (await fetch(`${API}${p}`)).json(); } catch { return {}; } };
  const t = await get('/tournament/get-all-tournaments/');
  const e = await get('/event/get-all-events/');
  const listOf = (j) => (Array.isArray(j?.data) ? j.data : j?.data?.results || j?.data?.tournaments || j?.data?.events || []);
  const firstSlug = (j) => (listOf(j).find((x) => x && x.slug) || {}).slug;
  return {
    tournaments: firstSlug(t) || 'pubg-mobile-naija-open',
    events: firstSlug(e) || 'x',
  };
}

function fill(route, slugs) {
  const top = route.split('/')[1];
  return route
    .replace(/\[slug\]/, slugs[top] || 'x')
    .replace(/\[username\]/, 'demo_temi')
    .replace(/\[[^\]]+\]/g, 'x');
}

async function signIn(page) {
  if (AS !== 'user') return 'anon';
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle2', timeout: 60000 });
  await page.waitForSelector('input[type="password"]', { timeout: 20000 });
  await page.type('input[type="text"], input[type="email"], input:not([type])', process.env.USER_NAME || 'demo_organizer', { delay: 10 });
  await page.type('input[type="password"]', process.env.PASS || '', { delay: 10 });
  await page.evaluate(() => {
    const b = Array.from(document.querySelectorAll('button')).find((x) => /^log\s?in$/i.test((x.textContent || '').trim()));
    if (b) b.click();
  });
  await page.waitForNavigation({ waitUntil: 'networkidle2', timeout: 45000 }).catch(() => {});
  return /\/login/.test(page.url()) ? 'login-FAILED' : 'user';
}

async function walk() {
  fs.mkdirSync(OUT, { recursive: true });
  const only = (process.env.ONLY || '').split(',').filter(Boolean);
  const routes = only.length ? only : discoverRoutes();
  const slugs = await seedSlugs();
  const browser = await launch();
  const page = await browser.newPage();
  await page.setViewport({ deviceScaleFactor: 1, ...SIZES[VIEW] });
  const who = await signIn(page);
  console.log(`[spacing] ${routes.length} routes, ${VIEW}, ${who}`);
  const results = [];
  for (const route of routes) {
    const url = BASE + fill(route, slugs);
    let faults = [];
    let landed = url;
    try {
      for (let attempt = 0; ; attempt += 1) {
        try {
          await page.goto(url, { waitUntil: 'networkidle2', timeout: 45000 });
          break;
        } catch (err) {
          if (attempt >= 3 || !/ERR_CONNECTION_REFUSED|ERR_CONNECTION_RESET|ERR_EMPTY_RESPONSE/.test(err.message)) throw err;
          await new Promise((r) => setTimeout(r, 8000));
        }
      }
      await new Promise((r) => setTimeout(r, 1200));
      // A page still showing its loader is not the page yet.
      await page.waitForFunction(() => !document.querySelector('[class*="RouteLoading"], [aria-busy="true"], [class*="skeleton" i]'),
        { timeout: 12000 }).catch(() => {});
      await new Promise((r) => setTimeout(r, 400));
      landed = page.url();
      faults = await page.evaluate(measureSpacing);
      if (faults.length) {
        await page.evaluate((list) => {
          for (const f of list.filter((x) => !x.pinned).slice(0, 6)) {
            const d = document.createElement('div');
            d.setAttribute('data-spacing-ignore', '');
            Object.assign(d.style, { position: 'absolute', left: `${f.box.x - 3}px`, top: `${f.box.y - 3}px`,
              width: `${f.box.w + 6}px`, height: `${f.box.h + 6}px`, outline: '2px solid #ff00aa', zIndex: 2147483647, pointerEvents: 'none' });
            document.body.appendChild(d);
          }
        }, faults);
        const first = faults[0].box;
        const vh = SIZES[VIEW].height;
        await page.evaluate((y) => window.scrollTo(0, Math.max(0, y - 120)), first.y);
        await page.screenshot({ path: path.join(OUT, `${route.replace(/[^a-z0-9]+/gi, '_') || 'root'}.png`),
          clip: { x: 0, y: Math.max(0, first.y - 120), width: SIZES[VIEW].width, height: Math.min(vh, 700) }, captureBeyondViewport: true }).catch(() => {});
      }
    } catch (err) {
      faults = [];
      landed = `ERROR ${err.message.slice(0, 80)}`;
    }
    results.push({ route, url, landed, faults });
    if (faults.length) console.log(`  ${route}: ${faults.length}`);
  }
  await browser.close();
  const total = results.reduce((n, r) => n + r.faults.length, 0);
  const pages = results.filter((r) => r.faults.length).length;
  const unmeasured = results.filter((r) => /^ERROR/.test(r.landed));
  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify({ view: VIEW, as: who, results }, null, 1));
  const md = [`# Spacing, ${VIEW}, ${who}`, '', `${total} fault(s) on ${pages} route(s); ${unmeasured.length} unmeasured`, ''];
  for (const r of unmeasured) md.push(`- UNMEASURED ${r.route}: ${r.landed}`);
  for (const r of results.filter((x) => x.faults.length)) {
    md.push(`## ${r.route}`, '');
    for (const f of r.faults) md.push(`- ${f.kind} (${f.gap}px): ${f.a}${f.b ? ` / ${f.b}` : ''}`);
    md.push('');
  }
  fs.writeFileSync(path.join(OUT, 'report.md'), md.join('\n'));
  if (unmeasured.length) console.log(`${unmeasured.length} route(s) could not be measured (first: ${unmeasured[0].route}: ${unmeasured[0].landed})`);
  console.log(`${total} spacing fault(s) on ${pages} route(s)`);
  process.exit(total || unmeasured.length || who === 'login-FAILED' ? 1 : 0);
}

if (process.argv.includes('--self-test')) selfTest();
else walk();
