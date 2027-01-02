/* The crowd games stage: what the stream shows, drawn on one 1920x1080 canvas.
 *
 * Every frame is worked out from the scene and the time since its beat began, and from
 * nothing else. So a screen that opens late, or an OBS source that was refreshed, lands on the
 * frame everybody else is on. No library, no network, no random numbers.
 *
 * A screen people watch never reads the computer's reduced motion setting (owner, 11 December
 * 2026: a venue PC with Windows animations off froze the pack on air). Phones and pages do.
 */
(function (root) {
  const W = 1920, H = 1080, PI = Math.PI;
  const BASE = { bg: '#18181b', band: '#1d1d21', panel: '#212225', step: '#2a2b30', step2: '#33343a', text: '#F2F2F3', muted: '#b4b4b8',
    red: '#ED1C24', redDeep: '#7d1519', redDark: '#8f1218', redPale: '#ff8a8e', onRed: '#F2F2F3', gold: '#D4AF37', goldDeep: '#75601d', goldPale: '#f0dc9a', onGold: '#17140a',
    green: '#4caf50', greenInk: '#0c1d0d', dark: '#17140a', paper: '#f4f1ea', hall: '#26262b', pit: '#121215', pit2: '#101013', fillA: '#44454d', fillB: '#4c4d56', seat: '#3a3b42', seat2: '#55565e' };
  const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  /* Towards white above 0, towards black below it. */
  const shade = (hex, k) => `#${rgb(hex).map(v => Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k).toString(16).padStart(2, '0')).join('')}`;
  const light = hex => rgb(hex).map(v => v / 255).map(v => (v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)).reduce((a, v, i) => a + v * [.2126, .7152, .0722][i], 0);
  const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((m, n) => n - m); return (x + .05) / (y + .05); };
  const inkOn = hex => (contrast(hex, BASE.text) >= contrast(hex, BASE.dark) ? BASE.text : BASE.dark);
  const isHex = v => /^#[0-9a-f]{6}$/i.test(v || '');
  /* The show's own colours (inbox 777): `main` is the accent and the first side, `second` the
   * highlight and the second side, `back` the background. One left out keeps V-ENT's. */
  function palette(own) {
    const c = { ...BASE }, o = own || {};
    if (isHex(o.main)) Object.assign(c, { red: o.main, redDeep: shade(o.main, -.48), redDark: shade(o.main, -.4), redPale: shade(o.main, .5), onRed: inkOn(o.main) });
    if (isHex(o.second)) Object.assign(c, { gold: o.second, goldDeep: shade(o.second, -.45), goldPale: shade(o.second, .5), onGold: inkOn(o.second) });
    if (isHex(o.back)) Object.assign(c, { bg: o.back, band: shade(o.back, .025), panel: shade(o.back, .045), step: shade(o.back, .09), step2: shade(o.back, .13), hall: shade(o.back, .06), pit: shade(o.back, -.25), pit2: shade(o.back, -.35), fillA: shade(o.back, .2), fillB: shade(o.back, .24), seat: shade(o.back, .15), seat2: shade(o.back, .27), muted: shade(o.back, .7) });
    return c;
  }
  const SANS = '"ClashGrotesk-Variable", Arial, sans-serif', SERIF = 'Fraunces, Georgia, serif';
  const SKIN = ['#8d5a3a', '#6f4229', '#a86f47', '#5b3420', '#c08a5e'], HAIR = ['#1c1410', '#2a1a12', '#120d0b'];

  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), mix = (a, b, k) => a + (b - a) * k;
  const out = k => 1 - Math.pow(1 - k, 3), inn = k => k * k * k, both = k => (k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
  const back = k => 1 + 2.4 * Math.pow(k - 1, 3) + 1.4 * Math.pow(k - 1, 2);
  const at = (t, from, len, ease = out) => ease(clamp((t - from) / len));
  const hash = n => { const x = Math.sin(n * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };
  const count = (a, b, k) => Math.round(mix(a, b, k)).toLocaleString('en-NG');

  /* Every word the stage draws. A page hands in the same keys in the viewer's language. */
  const WORDS = { playOnPhone: 'Play on your phone', searchAndType: 'Search V-ENT and type', playing: '{n} playing', question: 'Question {n}', ofTotal: 'of {total}', questionOf: 'Question {n} of {total}',
    stillIn: 'still in', nStillIn: '{n} still in', haveAnswered: '{n} have answered', scores: 'Scores', finalResult: 'Final result', lastOne: 'Last one standing', outlasted: 'Outlasted {n} people', mostPoints: '{n} were still in. Most points wins.',
    nPulling: '{n} pulling', rate: '{n} pulls a second each', least: 'Pulling least: {name}, {n}', pull: 'PULL', level: 'Level', winning: '{name} is winning', wins: '{name} wins', pulledMost: '{name} pulled the most: {n}', dead: 'Dead level',
    sprint: 'Sprint', neck: 'Neck and neck', leads: '{name} leads by {n}', running: '{n} running', atBack: 'At the back: {name}, {n}', go: 'GO', areIn: '{n} of {total} are in', isIn: '{name} is in', whoIsIt: 'Who is it?', alsoPicked: 'Also picked', outOf: 'Picked from {n}',
    kickOf: 'Kick {n} of {total}', shoots: '{name} shoots', saved: 'SAVED', goal: 'GOAL', aimed: '{n}% of {name} aimed there', cardOf: 'Card {n} of {total}', higherOrLower: 'Higher or lower?', higher: 'Higher', lower: 'Lower', calledIt: '{n} called it', left: 'Left', middle: 'Middle', right: 'Right' };
  const number = n => Number(n).toLocaleString('en-NG');

  function create(ctx, words, colours) {
    const C = palette(colours);
    const say = (key, v) => ((words && words[key]) || WORDS[key]).replace(/\{(\w+)\}/g, (_, k) => v[k]);
    const box = (x, y, w, h, r, fill) => { ctx.beginPath(); ctx.roundRect(x, y, Math.max(0, w), Math.max(0, h), r); ctx.fillStyle = fill; ctx.fill(); };
    const poly = (pts, fill) => { ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); };
    const font = (size, weight = 600, face = SANS) => { ctx.font = `${weight} ${size}px ${face}`; };
    function text(str, x, y, size, o = {}) {
      font(size, o.weight, o.face); str = String(str);
      const w = ctx.measureText(str).width;
      if (o.max && w > o.max) font(size * o.max / w, o.weight, o.face);
      ctx.textAlign = o.align || 'left'; ctx.textBaseline = o.base || 'alphabetic'; ctx.fillStyle = o.fill || C.text; ctx.fillText(str, x, y);
    }
    function wrap(str, max, size, weight, face) {
      font(size, weight, face); const lines = ['']; 
      for (const w of String(str).split(' ')) { const next = (lines[lines.length - 1] + ' ' + w).trim(); if (ctx.measureText(next).width > max && lines[lines.length - 1]) lines.push(w); else lines[lines.length - 1] = next; }
      return lines;
    }
    /* The biggest size at which the words fit both the width and the number of lines. */
    function fitted(str, max, size, lines, face) { let got; do { got = wrap(str, max, size, 700, face); size -= 4; } while (got.length > lines && size > 36); return { lines: got, size: size + 4 }; }
    /* A line of type that climbs out from behind an edge. */
    function rise(str, x, y, size, k, o = {}) {
      if (k <= 0) return; ctx.save(); ctx.beginPath(); ctx.rect(0, y - size * 1.05, W, size * 1.4); ctx.clip(); text(str, x, y + (1 - k) * size * 1.4, size, o); ctx.restore();
    }
    const around = (x, y, scale, rot, fn) => { ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(scale, scale); fn(); ctx.restore(); };
    /* A word that lands hard: comes in big, hits, settles. */
    function slam(str, x, y, size, k, o = {}) { if (k <= 0) return; ctx.save(); ctx.globalAlpha *= clamp(k * 4); around(x, y, mix(1.9, 1, back(k)), 0, () => text(str, 0, 0, size, { base: 'middle', align: 'center', ...o })); ctx.restore(); }

    // ---- people -------------------------------------------------------------------------
    function limb(x, y, a, b, len, width, c1, c2) {
      const x1 = x + Math.sin(a) * len, y1 = y + Math.cos(a) * len, x2 = x1 + Math.sin(a + b) * len, y2 = y1 + Math.cos(a + b) * len;
      ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = width;
      ctx.strokeStyle = c2; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      ctx.strokeStyle = c1; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x1, y1); ctx.stroke(); return [x2, y2];
    }
    /* One person, feet at x,y. Angles are from straight down, in radians. */
    function person(x, y, h, i, o) {
      const skin = SKIN[Math.floor(hash(i) * 5)], hair = HAIR[Math.floor(hash(i + 90) * 3)], shirt = o.shirt, shorts = o.shorts || '#3b3c43', p = { lean: 0, armA: [.35, .2], armB: [-.35, -.2], legA: [.1, 0], legB: [-.1, 0], lift: 0, rot: 0, ...o.pose };
      ctx.save(); ctx.translate(x, y - p.lift * h); ctx.rotate(p.rot); if (o.flip) ctx.scale(-1, 1);
      const leg = .2 * h, hipY = -.42 * h, sx = Math.sin(p.lean) * .3 * h, sy = hipY - Math.cos(p.lean) * .3 * h;
      for (const [l, s] of [[p.legB, -1], [p.legA, 1]]) { const [fx, fy] = limb(s * .045 * h, hipY, l[0], l[1], leg, .085 * h, shorts, skin); ctx.strokeStyle = C.paper; ctx.lineWidth = .075 * h; ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(fx + .05 * h, fy); ctx.stroke(); }
      limb(sx, sy + .03 * h, p.armB[0], p.armB[1], .155 * h, .07 * h, shirt, skin);
      ctx.strokeStyle = shirt; ctx.lineWidth = .2 * h; ctx.beginPath(); ctx.moveTo(0, hipY - .03 * h); ctx.lineTo(sx, sy + .07 * h); ctx.stroke();
      const hx = sx + Math.sin(p.lean) * .15 * h, hy = sy - .14 * h;
      ctx.fillStyle = skin; ctx.beginPath(); ctx.arc(hx, hy, .115 * h, 0, PI * 2); ctx.fill();
      ctx.fillStyle = hair; ctx.beginPath(); ctx.arc(hx, hy - .012 * h, .123 * h, PI * 1.02, PI * 1.98); ctx.fill();
      if (hash(i + 7) > .6) { ctx.beginPath(); ctx.arc(hx - .05 * h, hy - .11 * h, .065 * h, 0, PI * 2); ctx.fill(); }
      if (h > 150) {
        ctx.fillStyle = C.dark; for (const e of [.02, .075]) { ctx.beginPath(); ctx.arc(hx + e * h, hy + .01 * h, .012 * h, 0, PI * 2); ctx.fill(); }
        ctx.lineWidth = .012 * h; ctx.strokeStyle = C.dark; ctx.beginPath(); if (p.glad) ctx.arc(hx + .048 * h, hy + .045 * h, .03 * h, 0, PI); else { ctx.moveTo(hx + .025 * h, hy + .06 * h); ctx.lineTo(hx + .07 * h, hy + .06 * h); } ctx.stroke();
      }
      if (o.photo) { const R = .17 * h, w = o.photo.naturalWidth || o.photo.width, k = o.photo.naturalHeight || o.photo.height, m = Math.min(w, k); ctx.save(); if (o.flip) { ctx.translate(hx, 0); ctx.scale(-1, 1); ctx.translate(-hx, 0); } ctx.fillStyle = C.paper; ctx.beginPath(); ctx.arc(hx, hy - .03 * h, R * 1.1, 0, PI * 2); ctx.fill(); ctx.beginPath(); ctx.arc(hx, hy - .03 * h, R, 0, PI * 2); ctx.clip(); ctx.drawImage(o.photo, (w - m) / 2, (k - m) / 2, m, m, hx - R, hy - .03 * h - R, R * 2, R * 2); ctx.restore(); }
      const hand = limb(sx, sy + .03 * h, p.armA[0], p.armA[1], .155 * h, .07 * h, shirt, skin);
      ctx.restore(); return hand;
    }
    const idle = (c, i) => { const b = Math.sin(c * 3 + i * 1.7); return { lean: b * .04, armA: [.3 + b * .06, .25], armB: [-.3 - b * .06, -.25] }; };
    const walk = (c, i) => { const b = Math.sin(c * 11 + i); return { lean: .12, lift: Math.abs(b) * .03, legA: [b * .6, -.3], legB: [-b * .6, -.3], armA: [-b * .7, .7], armB: [b * .7, .7] }; };
    const cheer = (c, i) => { const j = Math.abs(Math.sin(c * 4.6 + i * 1.3)), w = Math.sin(c * 9 + i); return { lift: j * .17, glad: true, armA: [2.25 + w * .14, .5], armB: [-2.25 + w * .14, -.5], legA: [.18 + j * .25, -j * .7], legB: [-.18 - j * .1, j * .2] }; };
    const flail = (c, i) => { const w = Math.sin(c * 22 + i); return { armA: [2.3 + w * .5, .3], armB: [-2.3 + w * .5, -.3], legA: [.5 + w * .4, .2], legB: [-.5 + w * .4, -.2] }; };
    const SHIRTS = [C.red, C.gold, C.paper, '#4a4b52', C.red, C.redDark, C.gold];
    const shirtOf = i => SHIRTS[Math.floor(hash(i + 31) * SHIRTS.length)];

    /* Where person n of `total` stands. Rows fill from the front, and stay centred. */
    function slot(n, total, x0, x1, yFront, h) {
      const per = Math.max(1, Math.floor((x1 - x0) / (h * .5))), row = Math.floor(n / per), inRow = Math.min(per, total - row * per), col = n - row * per;
      return { x: (x0 + x1) / 2 + (col - (inRow - 1) / 2) * h * .5 + (row % 2) * h * .2, y: yFront - row * h * .36, row };
    }
    const crowdSize = n => (n <= 90 ? 120 : 104);
    const shown = (n, total, cap = 130) => (total <= cap ? n : Math.max(n ? 1 : 0, Math.round(n / total * cap)));

    function confetti(t, n, o = {}) {
      if (t <= 0 || t > 8) return; const cols = o.colours || [C.red, C.gold, C.paper];
      for (let i = 0; i < n; i++) {
        const born = hash(i + 400) * (o.spread ?? 1.6), age = t - born; if (age < 0) continue;
        let x, y; if (o.from) { const a = hash(i) * PI * 2, v = 300 + hash(i + 50) * 620; x = o.from[0] + Math.cos(a) * v * age * 1.25; y = o.from[1] + Math.sin(a) * v * age * .75 + 900 * age * age; }
        else { x = hash(i) * W + Math.sin(age * 2.4 + i) * 46; y = -50 + (270 + hash(i + 50) * 260) * age; }
        if (y > H + 40) continue;
        ctx.save(); ctx.translate(x, y); ctx.rotate(age * (2 + hash(i + 9) * 5)); ctx.scale(1, Math.cos(age * (5 + hash(i + 3) * 6))); ctx.fillStyle = cols[i % cols.length]; const s = 12 + hash(i + 77) * 14; ctx.fillRect(-s / 2, -s / 3.4, s, s / 1.7); ctx.restore();
      }
    }
    function backdrop(c) { ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H); for (let i = -1; i < 4; i++) { const x = i * 760 + (c * 26) % 760; poly([[x + 340, 0], [x + 660, 0], [x + 320, H], [x, H]], C.band); } }

    // ---- shared pieces --------------------------------------------------------------------
    function joinPanel(s, t) {
      const k = at(t, .15, .6), x = mix(W + 20, 1440, k); if (k <= 0) return;
      poly([[x - 50 * (1 - k), 0], [W, 0], [W, H], [x - 160 * (1 - k), H]], C.red);
      const cx = x + 240; text(say('playOnPhone'), cx, 112, 46, { align: 'center', weight: 700, max: 420 });
      if (s.tiktok) text(say('searchAndType'), cx, 480, 38, { align: 'center', weight: 500 });
      else { around(cx, 400, back(clamp((t - .5) / .5)), 0, () => { box(-165, -165, 330, 330, 22, C.paper); const m = 290 / s.qr.size; ctx.scale(m, m); ctx.translate(-s.qr.size / 2, -s.qr.size / 2); ctx.fillStyle = '#131316'; ctx.fill(s.qr.path || (s.qr.path = new Path2D(s.qr.d))); }); text(s.address, cx, 672, 38, { align: 'center', weight: 500 }); }
      const y = s.tiktok ? 580 : 760, code = [...s.code]; font(82, 700); const wide = code.map(ch => ctx.measureText(ch).width + 10), all = wide.reduce((a, b) => a + b, 0), fit = Math.min(1, 410 / all); let left = cx - all * fit / 2; code.forEach((ch, i) => { const q = back(clamp((t - .8 - i * .07) / .4)), at0 = left + wide[i] * fit / 2; left += wide[i] * fit; if (q > 0) around(at0, y - 26, q * fit, 0, () => text(ch, 0, 0, 82, { align: 'center', base: 'middle', weight: 700 })); });
      text(say('playing', { n: count(0, s.players, at(t, .6, 1)) }), cx, 1000, 38, { align: 'center', weight: 600 });
    }
    function ring(x, y, r, s) {
      const k = clamp(s.left / s.dur), n = Math.ceil(s.left), hot = s.left <= 3 && s.left > 0, beat = hot ? 1 + .22 * Math.pow(1 - (n - s.left), 4) : 1;
      around(x, y, beat, 0, () => { ctx.lineCap = 'butt'; ctx.lineWidth = 16; ctx.strokeStyle = C.step2; ctx.beginPath(); ctx.arc(0, 0, r, 0, PI * 2); ctx.stroke(); ctx.strokeStyle = hot ? C.red : C.gold; ctx.beginPath(); ctx.arc(0, 0, r, -PI / 2, -PI / 2 + PI * 2 * k); ctx.stroke(); text(n, 0, 4, 76, { align: 'center', base: 'middle', weight: 700 }); });
    }

    // ---- beats ------------------------------------------------------------------------------
    function lobby(s, t) {
      const c = s.clock, title = fitted(s.title, 1180, 170, 2, SERIF);
      text(s.sub, 90 - (1 - at(t, .1, .5)) * 300, 130, 42, { fill: C.muted });
      title.lines.forEach((l, i) => rise(l, 90, 290 + i * title.size * 1.05, title.size, at(t, .2 + i * .12, .7), { face: SERIF, weight: 700 }));
      const y = 290 + (title.lines.length - 1) * title.size * 1.05; rise(s.how, 90, y + 90, 46, at(t, .55, .6), { weight: 500, fill: C.muted, max: 1260 });
      if (s.prize) { const k = at(t, .8, .5, back); if (k > 0) around(90, y + 185, k, 0, () => { font(42, 700); const w = ctx.measureText(s.prize).width + 60; box(0, -42, w, 84, 14, C.gold); text(s.prize, 30, 3, 42, { weight: 700, fill: C.onGold, base: 'middle' }); }); }
      const n = shown(s.players, s.players, 64), h = 128;
      for (let i = n - 1; i >= 0; i--) { const g = slot(i, n, 90, 1350, 1040, h), from = .7 + i * .035, k = clamp((t - from) / 1.3); if (k <= 0) continue; const x = mix(-120, g.x, k < 1 ? k : 1), hop = Math.max(0, Math.sin(c * 2.1 + hash(i) * 40) - .93) * 1.6; person(x, g.y, h, i, { shirt: shirtOf(i), pose: k < 1 ? walk(c, i) : { ...idle(c, i), lift: hop } }); }
      joinPanel(s, t);
    }

    function question(s, t) {
      const many = s.q.opts.length > 4, last = s.game === 'last', mw = last ? W : 1440, te = s.beat === 'open' ? t : 99, rv = s.beat === 'shown' ? t : -1, q = s.q, c = s.clock;
      if (!last) joinPanel(s, 99);
      const go = at(te, .95, .3, inn); // the number card leaves, the question arrives
      if (go < 1) { ctx.save(); ctx.translate(0, -go * 700); slam(say('question', { n: q.n }), mw / 2, 470, 190, clamp(te / .4), { face: SERIF, weight: 700 }); text(say('ofTotal', { total: q.total }), mw / 2, 640, 54, { align: 'center', fill: C.muted }); ctx.restore(); }
      text(say('questionOf', { n: q.n, total: q.total }), 90 - (1 - at(te, 1.1, .4)) * 500, 112, 40, { fill: C.muted });
      const fq = fitted(q.text, mw - 420, last ? 78 : many ? 84 : 96, last ? 2 : 3, SERIF);
      fq.lines.forEach((l, i) => rise(l, 90, (last ? 205 : 235) + i * fq.size * 1.12, fq.size, at(te, 1.15 + i * .13, .6), { face: SERIF, weight: 700 }));
      if (s.beat !== 'shown') { const k = at(te, 1.5, .45, back); if (k > 0) around(mw - 175, 165, k, 0, () => ring(0, 0, 84, s)); }
      const total = q.counts.reduce((a, b) => a + b, 0) || 1, order = q.counts.map((n, i) => i).filter(i => i !== q.right).sort((a, b) => q.counts[a] - q.counts[b]);
      const two = q.opts.length > 1, cw = (mw - 180 - 30) / 2, gapY = many && last ? 14 : 26, oh = last ? (many ? 86 : 122) : many ? 118 : 170, oy = last ? 380 : many ? 548 : 600;
      const card = i => {
        const k = at(te, 1.55 + i * .11, .5, back); if (k <= 0) return; const x = 90 + (i % 2) * (cw + 30), y = oy + Math.floor(i / 2) * (oh + gapY) + (1 - k) * 420, right = i === q.right, share = q.counts[i] / total;
        const gone = rv >= 0 && !right ? at(rv, 1.1 + order.indexOf(i) * .28, .35) : 0, win = rv >= 0 && right ? clamp((rv - 2.15) / .55) : 0;
        const wait = s.beat === 'closed' ? Math.max(0, Math.sin(c * 5 - i * .9)) * .018 : 0;
        ctx.save(); ctx.globalAlpha = 1 - gone * .68; around(x + cw / 2, y + oh / 2 + gone * 10, (win ? mix(1, 1.05, back(win)) : 1 - gone * .05) + wait, 0, () => {
          const l = -cw / 2, u = -oh / 2; box(l, u, cw, oh, 20, win > .02 ? C.green : C.step);
          if (rv >= 0 && win <= .02) { ctx.save(); ctx.beginPath(); ctx.roundRect(l, u, cw, oh, 20); ctx.clip(); ctx.fillStyle = C.fillA; ctx.fillRect(l, u, cw * share * at(rv, .1, .9), oh); ctx.restore(); }
          box(l + 22, u + 22, oh - 44, oh - 44, 14, win > .02 ? C.greenInk : C.gold); text('ABCDEF'[i], l + oh / 2, 4, oh * .42, { align: 'center', base: 'middle', weight: 700, fill: win > .02 ? C.text : C.onGold });
          const ink = win > .02 ? C.greenInk : C.text; text(q.opts[i], l + oh + 14, 4, last ? 48 : 58, { base: 'middle', weight: 600, fill: ink, max: cw - oh - (rv >= 0 ? 180 : 50) });
          if (rv >= 0) text(`${count(0, share * 100, at(rv, .1, .9))}%`, cw / 2 - 30, 4, last ? 48 : 56, { base: 'middle', align: 'right', weight: 700, fill: ink });
        }); ctx.restore();
      };
      if (two) { q.opts.forEach((_, i) => i !== q.right && card(i)); if (q.right != null) card(q.right); }
      const bx = 90 + (q.right % 2) * (cw + 30) + cw / 2, by = oy + Math.floor(q.right / 2) * (oh + gapY) + oh / 2;
      if (last) standing(s, te, rv); else if (te > 2) answers(s, 90, 990, mw - 180); confetti(rv - 2.15, 60, { from: [bx, by], spread: .05, colours: [C.green, C.gold, C.paper] });
    }
    /* Last one standing: the whole crowd on the floor, and the floor opens. */
    function standing(s, te, rv) {
      const fates = s.fates || (mem.get('fates')?.key === s.seed + s.before ? mem.get('fates').list : (mem.set('fates', { key: s.seed + s.before, list: falling(shown(s.before, s.entered), hash(s.seed) * 997) }), mem.get('fates').list));
      const c = s.clock, before = shown(s.before, s.entered), after = shown(s.after, s.entered), was = shown(s.earlier, s.entered), h = before > 60 ? 118 : before > 24 ? 150 : 200;
      poly([[0, 690], [W, 690], [W, H], [0, H]], C.pit);
      for (let n = before - 1; n >= 0; n--) {
        const to = slot(n, before, 70, W - 70, 1046, h); let x = to.x, pose = idle(c, n);
        if (was > before && te < 2.2) { const a = slot(n, was, 70, W - 70, 1046, h), k = at(te, .9 + hash(n) * .3, .9, both); x = mix(a.x, to.x, k); if (k > 0 && k < 1) pose = walk(c, n); }
        /* Who goes is scattered through the crowd, and the same on every screen. */
        const rank = fates[n], out_ = rv >= 0 && rank >= after, drop = out_ ? 2.9 + hash(n + 13) * 1.5 : 1e9, age = rv - drop;
        if (age < 0) { if (rv < 0 && s.answered && hash(n + 61) < soft('in' + s.n, s.answered.count, 8) / (s.answered.total || 1)) pose = { ...pose, armA: [2.75 + Math.sin(c * 5 + n) * .1, .15] }; const worry = out_ && age > -.35 ? Math.sin(c * 50) * 3 : 0; if (rv > 4.9) pose = cheer(c, n); else if (rv > 2.2 && !out_) pose = { ...idle(c, n), glad: true, lift: Math.abs(Math.sin(c * 6 + n)) * .05 }; person(x + worry, to.y, h, n, { shirt: shirtOf(n), pose }); continue; }
        if (age > 1.1) continue; const open = Math.min(1, age / .12) * (1 - clamp((age - .7) / .35));
        ctx.fillStyle = '#000'; ctx.beginPath(); ctx.ellipse(x, to.y - 2, h * .3 * open, h * .085 * open, 0, 0, PI * 2); ctx.fill();
        if (age < .75) { ctx.save(); ctx.beginPath(); ctx.rect(x - h, to.y - h * 3, h * 2, h * 3); ctx.clip(); person(x, to.y + Math.max(0, age - .08) ** 2 * 2400, h, n, { shirt: shirtOf(n), pose: flail(c, n) }); ctx.restore(); }
      }
      const k = at(te, 1.3, .5), fall = rv >= 0 ? at(rv, 2.9, 1.6) : 0, num = count(s.before, s.after, fall), hit = rv > 2.9 && rv < 4.6 ? 1 + Math.abs(Math.sin(c * 16)) * .05 : 1;
      if (rv >= 0) { around(W - 90, 185, hit * back(clamp(rv / .4)), 0, () => { text(num, 0, 0, 150, { align: 'right', weight: 700, fill: C.gold }); text(say('stillIn'), 0, 56, 40, { align: 'right', fill: C.muted }); }); }
      else if (k > 0) text(say('nStillIn', { n: number(s.before) }), W - 320, 150, 48, { align: 'right', weight: 700, fill: C.gold }); if (rv < 0 && te > 2 && s.answered) text(say('haveAnswered', { n: Math.round(soft('in' + s.n, s.answered.count, 8)) }), W - 320, 212, 40, { align: 'right', fill: C.muted });
    }

    function board(s, t) {
      joinPanel(s, 99); rise(say('scores'), 90, 190, 110, at(t, .1, .6), { face: SERIF, weight: 700 }); const swap = at(t, 1.5, .8, both);
      [...s.rows].sort((a, b) => b.to - a.to).forEach(r => { const k = at(t, .35 + r.to * .1, .55), y = 270 + mix(r.from, r.to, swap) * 150, up = r.to < r.from, pop = up ? 1 + Math.sin(swap * PI) * .05 : 1; if (k <= 0) return;
        around(720 - (1 - k) * 1500, y + 62, pop, 0, () => { box(-630, -62, 1260, 124, 18, up && swap > .02 ? C.step2 : C.step); text(swap > .5 ? r.to + 1 : r.from + 1, -575, 4, 60, { base: 'middle', align: 'center', weight: 700, fill: C.gold }); text(r.name, -510, 4, 56, { base: 'middle', max: 720 }); text(count(r.was, r.now, at(t, .9, 1)), 590, 4, 60, { base: 'middle', align: 'right', weight: 700 }); }); });
    }
    /* The quiz ends on a podium: third, second, a wait, then first. */
    function podium(s, t) {
      const c = s.clock, seat = [[960, 470, 1.9], [520, 370, 1.1], [1400, 310, .5]]; rise(say('finalResult'), 90, 130, 64, at(t, .1, .5), { face: SERIF, weight: 700 });
      [2, 1, 0].forEach(n => { const r = s.rows.find(x => x.to === n); if (!r) return; const [x, hgt, from] = seat[n], k = at(t, from, .55), top = H - hgt * k, land = from + .45, fall = clamp((t - land) / .35), w = 400;
        box(x - w / 2, top, w, hgt + 40, 18, n === 0 ? C.gold : n === 1 ? C.step2 : C.step); if (k > .5) text(n + 1, x, top + (n ? 105 : 130), n ? 100 : 130, { align: 'center', weight: 700, fill: n === 0 ? C.onGold : C.muted });
        if (fall > 0) person(x, mix(top - 700, top, inn(fall)), n === 0 ? 290 : 230, r.look ?? n * 5 + 3, { photo: r.photo, shirt: n === 0 ? C.red : n === 1 ? C.paper : C.redDark, pose: fall < 1 ? flail(c, n) : t > land + .7 ? cheer(c, n) : { lean: .2, legA: [.5, -.9], legB: [-.5, .9] } });
        const label = at(t, land + .5, .45, back); if (label > 0) around(x, top + (n === 0 ? 220 : 175), label, 0, () => { text(r.name, 0, 0, n === 0 ? 66 : 50, { align: 'center', weight: 700, max: 350, fill: n === 0 ? C.onGold : C.text }); text(count(0, r.now, at(t, land + .5, .9)), 0, 62, 44, { align: 'center', fill: n === 0 ? C.onGold : C.muted }); }); });
      confetti(t - 2.5, 170);
    }
    function survivor(s, t) {
      const c = s.clock, k = at(t, .3, .35), x = 560; if (!s.winner) return rise(say('finalResult'), 90, 130, 64, 1, { face: SERIF, weight: 700 }); poly([[x - 60, 0], [x + 60, 0], [x + mix(60, 380, k), 1000], [x - mix(60, 380, k), 1000]], C.hall); ctx.fillStyle = '#35363d'; ctx.beginPath(); ctx.ellipse(x, 985, 380 * k, 62 * k, 0, 0, PI * 2); ctx.fill();
      person(x, 985, 620, 3, { photo: s.winner.photo, shirt: C.red, pose: t > 1.5 ? cheer(c * .8, 0) : { ...idle(c, 0), lean: t > .7 ? .1 : 0 } });
      confetti(t - 1.5, 170); rise(say('lastOne'), 960, 400, 62, at(t, .9, .5), { fill: C.muted, weight: 600 }); const n = s.winner.name; ctx.save(); font(170, 700); const w = ctx.measureText(n).width, size = Math.min(170, 170 * 860 / w); slam(n, 960, 520, size, clamp((t - 1.4) / .45), { align: 'left', weight: 700 }); ctx.restore();
      rise(s.after > 1 ? say('mostPoints', { n: number(s.after) }) : say('outlasted', { n: number(Math.max(0, s.entered - 1)) }), 960, 690, 54, at(t, 2, .5), { weight: 600, fill: C.gold });
    }

    /* Live numbers arrive twice a second. These two carry them smoothly in between; a screen that
     * has just opened starts on the true value. */
    const mem = new Map(); let dt = 0, last = null;
    const soft = (key, to, speed = 6, from = to) => { const v = mem.has(key) ? mem.get(key) : from, n = v + (to - v) * (1 - Math.exp(-dt * speed)); mem.set(key, n); return n; };
    const roll = (key, speed) => { const v = (mem.get(key) || 0) + dt * speed; mem.set(key, v); return v; };
    const pill = (str, x, y, size, fill, ink) => { font(size, 700); const w = ctx.measureText(str).width + size * 1.1; box(x - w / 2, y - size * .85, w, size * 1.7, size * .4, fill); text(str, x, y + 2, size, { align: 'center', base: 'middle', weight: 700, fill: ink }); };

    function level(s, t) {
      const c = s.clock; for (let n = 0; n < 6; n++) { const k = at(t, .2 + Math.abs(n - 2.5) * .12, .8), x = 960 + (n - 2.5) * 250; person(mix(n < 3 ? -200 : W + 200, x, k), 980, 380, n * 3 + 11, { shirt: n < 3 ? C.red : C.gold, flip: k < 1 && n >= 3, pose: k < 1 ? walk(c, n) : idle(c, n) }); }
      slam(say('dead'), 960, 260, 210, clamp((t - .6) / .45), { weight: 700 });
    }
    /* Tug of war. The five strongest on each side are on the rope, strongest at the front, and
     * each one leans and steps as hard as that person is really tapping. */
    function tug(s, t) {
      if (s.beat === 'done' && s.tie) return level(s, t);
      const c = s.clock, over = s.beat === 'done', lead = over ? 99 : t, pulling = lead > s.lead, redWins = s.place >= 50, yank = over ? at(t, 0, .5) : 0, place = soft('place', s.place, 5);
      const shift = -(place - 50) * 2.5 + (redWins ? -1 : 1) * yank * 250, mid = 960 + shift, end = s.left < 5 && pulling && !over ? 1 : 0, ahead = Math.abs(s.place - 50) < 1.5 ? -1 : redWins ? 0 : 1;
      ctx.save(); if (end) ctx.translate(Math.sin(c * 61) * 4, Math.cos(c * 53) * 3);
      ctx.fillStyle = C.goldDeep; ctx.fillRect(-20, -20, W + 40, H + 40); const swing = mid - (place - 50) * -9, edge = over ? mix(swing, redWins ? W + 260 : -260, at(t, .1, .6)) : swing; poly([[-20, -20], [edge + 110, -20], [edge - 110, H + 20], [-20, H + 20]], C.redDeep);
      ctx.fillStyle = 'rgba(0,0,0,.4)'; ctx.fillRect(-20, 860, W + 40, 260); ctx.fillStyle = C.text; ctx.fillRect(956, 860, 8, 60);
      const ropeY = 672, feet = 890, sag = pulling ? Math.sin(c * 30) * 2 : 14; ctx.lineCap = 'round';
      const spot = (side, n) => 960 + side * (200 + n * 146) + shift, men = [];
      s.teams.forEach((team, i) => team.top.slice(0, 5).forEach((who, n) => men.push({ who, n, side: i ? 1 : -1, slot: soft('slot' + who.id, n, 5), force: soft('force' + who.id, clamp(who.rate / 9), 5), got: soft('got' + who.id, who.n, 9), best: n === 0 })));
      men.sort((a, b) => b.slot - a.slot);
      const draw = m => { const { side, n } = m, lost = over && (side < 0) !== redWins, won = over && !lost, id = m.who.look, x = spot(side, m.slot), shirt = side < 0 ? C.red : C.gold, inK = at(t, .1 + n * .1, .6), e = pulling ? m.force : 0, step = Math.sin(roll('step' + m.who.id, e * 15 + (pulling ? 1.5 : 0)));
        if (lost) { const k = at(t, .1 + n * .09, .5, inn); return person(x + side * -120 * k, feet - 24 * k, 350, id, { photo: m.who.photo, shirt, flip: side > 0, pose: { ...(k < 1 ? flail(c, n) : { armA: [2.6, .2], armB: [2.2, .4], legA: [.1, .1], legB: [-.2, .2] }), rot: 1.45 * k * -side } }); }
        if (won && t > .8 + n * .08) { const k = at(t, .8 + n * .08, .6, both); return person(mix(x, 960 + side * (190 + n * 165), k), feet, 350, id, { photo: m.who.photo, shirt, flip: k < 1 ? side < 0 : side > 0, pose: k < 1 ? walk(c, n) : cheer(c, n) }); }
        const str = .12 + e * .5 + step * .05 * e; person(x + side * (1 - (over ? 1 : inK)) * 1100 + side * step * 7 * e, feet, 350, id, { photo: m.who.photo, shirt, flip: side > 0, pose: { lean: -str, armA: [1.5 - str * .2, .12], armB: [1.35 - str * .2, .2], legA: [.35 + str * .6 + step * .28 * e, -.15], legB: [-.1 + str * .6 - step * .28 * e, -.5] } });
        if (e > .15) for (let q = 0; q < 3; q++) { const life = (c * 1.9 + hash(id + q)) % 1; ctx.globalAlpha = (1 - life) * e * .5; ctx.fillStyle = C.paper; ctx.beginPath(); ctx.arc(x - side * (life * 60 - 20), feet - life * 30, 5 + life * 22 * e, 0, PI * 2); ctx.fill(); } ctx.globalAlpha = 1;
        if (e > .72) for (let q = 0; q < 3; q++) { const life = (c * 1.6 + q / 3) % 1; ctx.globalAlpha = 1 - life; ctx.fillStyle = '#9fd3ee'; ctx.beginPath(); ctx.ellipse(x + side * (70 + str * 120 + life * 70), 530 - Math.sin(life * PI) * 40 + life * 60, 5, 9, .5, 0, PI * 2); ctx.fill(); } ctx.globalAlpha = 1; };
      men.filter(m => m.n % 2).forEach(draw);
      const a = spot(-1, 4) - 110, b = spot(1, 4) + 110, gone = over ? at(t, .75, .4, inn) * 190 : 0; ctx.strokeStyle = '#c9a877'; ctx.lineWidth = 20; ctx.beginPath(); ctx.moveTo(a, ropeY + 30 + gone); ctx.quadraticCurveTo(mid, ropeY + sag + gone, b, ropeY + 30 + gone); ctx.stroke();
      ctx.strokeStyle = '#8f7448'; ctx.lineWidth = 4; for (let x = a + 20; x < b; x += 34) { const y = ropeY + gone + sag / 2 + Math.abs(x - mid) * .016; ctx.beginPath(); ctx.moveTo(x - 6, y + 8); ctx.lineTo(x + 6, y + 22); ctx.stroke(); }
      const wave = Math.sin(c * 7) * 10; poly([[mid - 30, ropeY + gone], [mid + 30, ropeY + gone], [mid + 30 + wave, ropeY + 124 + gone], [mid + wave, ropeY + 92 + gone], [mid - 30 + wave, ropeY + 124 + gone]], C.paper);
      men.filter(m => !(m.n % 2)).forEach(draw);
      // under each puller: who it is, what they have pulled, how hard right now
      if (!over) men.forEach(m => { const k = at(t, .7 + m.n * .08, .4); if (k <= 0) return; ctx.save(); ctx.globalAlpha = k * (1 - clamp((Math.abs(m.slot - m.n) - .12) * 3) * .9); const x = spot(m.side, m.slot), best = m.best && pulling && m.who.n > 0; if (best) box(x - 70, 916, 140, 148, 12, m.side < 0 ? C.red : C.gold); const ink = best && m.side > 0 ? C.onGold : best ? C.onRed : C.text;
        text(m.who.name, x, 952, 30, { align: 'center', weight: 600, max: 124, fill: ink }); text(Math.round(m.got), x, 1006, 50, { align: 'center', weight: 700, fill: ink }); box(x - 56, 1026, 112, 18, 9, 'rgba(0,0,0,.4)'); if (m.force > .03) box(x - 56, 1026, Math.max(18, 112 * m.force), 18, 9, best ? ink : C.text); ctx.restore(); });
      ctx.restore();
      if (!over) { const k = at(t, .2, .5); s.teams.forEach((m, i) => { const x = i ? W - 90 + (1 - k) * 800 : 90 - (1 - k) * 800, al = i ? 'right' : 'left'; text(m.name, x, 140, 86, { align: al, weight: 700, max: 640 }); if (!pulling) text(say('nPulling', { n: m.size }), x, 204, 42, { align: al, fill: '#e2dcd0', weight: 500 }); else { text(say('rate', { n: soft('rate' + i, m.rate, 3).toFixed(1) }), x, 204, 44, { align: al, weight: 600 }); if (m.least) text(say('least', m.least), x, 262, 36, { align: al, fill: '#e2dcd0', weight: 500, max: 640 }); } });
        if (pulling) { around(960, 155, back(clamp((lead - s.lead) / .3)), 0, () => { ctx.fillStyle = C.bg; ctx.beginPath(); ctx.arc(0, 0, 122, 0, PI * 2); ctx.fill(); ring(0, 0, 92, s); }); const g = lead - s.lead; if (g < .8) { ctx.save(); ctx.globalAlpha = 1 - clamp((g - .5) / .3); slam(say('pull'), 960, 440, 300, clamp(g / .3), { weight: 700 }); ctx.restore(); }
          if (g > 1) { if (mem.get('ahead') !== ahead) { mem.set('ahead', ahead); mem.set('aheadAt', c); } around(960, 350, mix(1.35, 1, back(clamp((c - mem.get('aheadAt')) / .35))), 0, () => pill(ahead < 0 ? say('level') : say('winning', s.teams[ahead]), 0, 0, 54, ahead < 0 ? C.bg : ahead ? C.gold : C.red, ahead < 0 ? C.text : ahead ? C.onGold : C.onRed)); } }
        else { const left = s.lead - lead, n = Math.ceil(left); if (n <= 3 && n > 0) { const f = n - left; ctx.save(); ctx.globalAlpha = 1 - clamp((f - .75) / .25); slam(n, 960, 420, 320, clamp(f / .35), { weight: 700 }); ctx.restore(); } } }
      else { const i = redWins ? 0 : 1, w = s.teams[i], hero = w.top[0]; confetti(t - .9, 170, { colours: redWins ? [C.red, C.paper, C.redPale] : [C.gold, C.paper, C.goldPale] }); slam(say('wins', w), 960, 230, Math.min(200, 3000 / (w.name.length + 5)), clamp((t - .75) / .45), { weight: 700 }); if (hero) rise(say('pulledMost', hero), 960, 400, 60, at(t, 1.5, .5), { align: 'center', weight: 700 }); }
    }

    /* The sprint. The six in front have a lane each and run as fast as they are tapping. Somebody
     * who breaks into the six comes up from behind and takes the lane of whoever dropped out. */
    function sprint(s, t) {
      const c = s.clock, over = s.beat === 'done', lead = over ? 99 : t, go = lead > s.lead, r = s.race, x0 = 190, x1 = 1560, top = 300, lh = 122;
      ctx.fillStyle = C.pit2; ctx.fillRect(0, 0, W, 300); for (let n = 79; n >= 0; n--) { const g = slot(n, 80, -40, W + 40, 330, 120); person(g.x, g.y, 120, n + 300, { shirt: shirtOf(n), pose: go && hash(n + Math.floor(c / 2)) > .55 ? cheer(c, n) : idle(c, n) }); }
      ctx.fillStyle = 'rgba(16,16,19,.72)'; ctx.fillRect(0, 0, W, 190); ctx.fillStyle = C.hall; ctx.fillRect(0, 262, W, 40);
      for (let i = 0; i < 6; i++) { ctx.fillStyle = i % 2 ? '#8f2a22' : '#9c3027'; ctx.fillRect(0, top + i * lh, W, lh); } ctx.fillStyle = C.hall; ctx.fillRect(0, top + 6 * lh, W, H); ctx.fillStyle = 'rgba(242,242,243,.8)'; for (let i = 0; i <= 6; i++) ctx.fillRect(0, top + i * lh - 2, W, 4); ctx.fillRect(x0 + 34, top, 8, lh * 6);
      for (let i = 0; i < 24; i++) for (let j = 0; j < 2; j++) { ctx.fillStyle = (i + j) % 2 ? C.dark : C.paper; ctx.fillRect(x1 + 40 + j * 30, top + i * lh / 4, 30, lh / 4); }
      const lanes = mem.get('lanes') || [], ids = r.runners.map(x => x.id), fresh = !lanes.length; for (let i = 0; i < 6; i++) if (lanes[i] && !ids.includes(lanes[i])) lanes[i] = null; ids.forEach(id => { if (!lanes.includes(id)) { const f = [0, 1, 2, 3, 4, 5].find(i => !lanes[i]); if (f != null) lanes[f] = id; } }); mem.set('lanes', lanes);
      const order = fresh ? null : 1, draws = [];
      r.runners.forEach((who, rank) => { const lane = lanes.indexOf(who.id); if (lane < 0) return; const y = top + lane * lh, x = soft('run' + who.id, x0 + (x1 - x0) * clamp(who.n / r.goal), 6, order ? -160 : undefined), e = go ? soft('pace' + who.id, clamp(who.rate / 10), 5) : 0; draws.push({ who, rank, lane, y, x, e }); });
      draws.sort((a, b) => a.lane - b.lane).forEach(d => { const { who, rank, y, e } = d, first = rank === 0 && who.n > 0; text(who.name, 34, y + 74, 46, { weight: 700, max: 400, fill: 'rgba(255,255,255,.9)' });
        if (e > .2) { ctx.fillStyle = C.paper; for (let q = 0; q < 3; q++) { const life = (c * 2.4 + q / 3 + hash(d.lane)) % 1; ctx.globalAlpha = (1 - life) * .35 * e; ctx.beginPath(); ctx.arc(d.x - 30 - life * 90 * e, y + lh - 14 - life * 18, 6 + life * 16, 0, PI * 2); ctx.fill(); } ctx.globalAlpha = 1; }
        const ph = roll('leg' + who.id, e * 17 + (e > .02 ? 4 : 0)), b = Math.sin(ph), crossed = over && rank === 0; person(d.x + (crossed ? at(t, 0, .5) * 150 : 0), y + lh - 12, 168, who.look, { photo: who.photo, shirt: [C.red, C.gold, C.paper, '#4a4b52', '#2f7d4a', '#3a6ea5'][d.lane], pose: crossed ? cheer(c, 0) : e > .03 ? { lean: .1 + e * .28, lift: Math.abs(b) * .07 * e, legA: [b * (.5 + e * .6), -.2 - Math.max(0, -b) * 1.1], legB: [-b * (.5 + e * .6), -.2 - Math.max(0, b) * 1.1], armA: [-b * (.4 + e * .7), 1.2], armB: [b * (.4 + e * .7), 1.2] } : { lean: .35, legA: [.5, -.5], legB: [-.4, -.3], armA: [.5, .4], armB: [-.3, .3] } });
        const bump = mem.get('rk' + who.id) === rank ? 1 : (mem.set('rk' + who.id, rank), mem.set('rkAt' + who.id, c), 1), pop = mix(1.35, 1, back(clamp((c - (mem.get('rkAt' + who.id) ?? c)) / .35))) * bump; around(1740, y + lh / 2, go ? pop : 1, 0, () => { box(-52, -46, 104, 92, 14, first ? C.gold : C.bg); text(go ? rank + 1 : '', 0, 4, 64, { align: 'center', base: 'middle', weight: 700, fill: first ? C.onGold : C.text }); }); text(Math.round(soft('cnt' + who.id, who.n, 9)), 1895, y + lh / 2 + 4, 44, { align: 'right', base: 'middle', weight: 700 }); });
      const k = at(t, .1, .5); rise(say('sprint'), 60, 120, 96, over ? 1 : k, { face: SERIF, weight: 700 }); const a = r.runners[0], b = r.runners[1];
      if (go && !over && a) { const gap = b ? a.n - b.n : 0; text(gap < 2 ? say('neck') : say('leads', { name: a.name, n: gap }), 960, 112, 62, { align: 'center', weight: 700, max: 900 }); around(W - 130, 96, 1, 0, () => ring(0, 0, 70, s)); text(say('running', { n: r.size }), 60, 1060, 34, { fill: C.muted }); if (r.least) text(say('atBack', r.least), W - 60, 1060, 34, { align: 'right', fill: C.muted }); }
      if (!go) { const left = s.lead - lead, n = Math.ceil(left); if (n <= 3 && n > 0) { const f = n - left; ctx.save(); ctx.globalAlpha = 1 - clamp((f - .75) / .25); slam(n, 960, 620, 360, clamp(f / .35), { weight: 700 }); ctx.restore(); } } else if (!over && lead - s.lead < .8) { ctx.save(); ctx.globalAlpha = 1 - clamp((lead - s.lead - .5) / .3); slam(say('go'), 960, 620, 360, clamp((lead - s.lead) / .3), { weight: 700 }); ctx.restore(); }
      if (over && a) { confetti(t - .2, 120); slam(say('wins', a), 960, 120, 120, clamp((t - .2) / .4), { weight: 700, max: 1100 }); }
    }

    /* How many have answered, and who just did. Never what they picked. */
    function answers(s, x, y, w) {
      if (s.beat === 'shown' || !s.answered || (s.beat === 'open' && s.left >= s.dur && !s.answered.count)) return; const a = s.answered, got = soft('in' + s.n, a.count, 8), share = clamp(got / (a.total || 1));
      box(x, y, w, 64, 16, C.step); if (share > .01) { ctx.save(); ctx.beginPath(); ctx.roundRect(x, y, w, 64, 16); ctx.clip(); ctx.fillStyle = C.fillB; ctx.fillRect(x, y, w * share, 64); ctx.restore(); } text(say('areIn', { n: Math.round(got), total: a.total }), x + 24, y + 34, 36, { base: 'middle', weight: 700 });
      if (a.latest) { if (mem.get('late') !== a.latest) { mem.set('late', a.latest); mem.set('lateAt', s.clock); } const k = out(clamp((s.clock - mem.get('lateAt')) / .25)); ctx.save(); ctx.globalAlpha = k; text(say('isIn', { name: a.latest }), x + w - 24 + (1 - k) * 60, y + 34, 36, { base: 'middle', align: 'right', weight: 600, fill: C.gold, max: w * .45 }); ctx.restore(); }
    }

    function wheel(s, t) {
      const c = s.clock, done = s.beat === 'done', n = s.names.length, seg = PI * 2 / n, R = 400, cx = 560, cy = 560, k = done ? 1 : clamp(t / s.spin), e = k < .05 ? -k * .12 : mix(-.006, 1, 1 - Math.pow(1 - (k - .05) / .95, 3.6));
      const stop = PI * 2 - (s.won + .5) * seg + (hash(s.won + 5) - .5) * .7 * seg, turn = (PI * 2 * 7 + stop) * e, under = ((Math.floor(((PI * 2 - (turn % (PI * 2))) % (PI * 2)) / seg) % n) + n) % n;
      const cols = [C.red, C.seat, C.gold, C.seat2], ent = at(t, done ? -9 : -.3, .5), pop = done ? back(clamp((t - .15) / .5)) : 0;
      ctx.fillStyle = C.pit2; ctx.beginPath(); ctx.arc(cx, cy, (R + 34) * ent, 0, PI * 2); ctx.fill();
      const wedge = (i, r, dim) => { ctx.save(); ctx.translate(cx, cy); ctx.rotate(turn - PI / 2); ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, r, i * seg, (i + 1) * seg); ctx.fillStyle = cols[n % 4 === 1 && i === n - 1 ? 1 : i % 4]; ctx.fill(); ctx.rotate((i + .5) * seg); text(s.names[i], r - 30, 0, clamp(R * seg * .42, 16, 46), { align: 'right', base: 'middle', weight: 700, max: R * .68, fill: i % 4 === 2 ? C.onGold : i % 4 === 0 ? C.onRed : C.text }); if (dim) { ctx.rotate(-(i + .5) * seg); ctx.fillStyle = `rgba(24,24,27,${dim})`; ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, r + 1, i * seg, (i + 1) * seg); ctx.fill(); } ctx.restore(); };
      for (let i = 0; i < n; i++) if (!(done && i === s.won)) wedge(i, R * ent, done ? .66 * clamp(t / .4) : 0);
      for (let i = 0; i < n; i++) { const a = turn - PI / 2 + i * seg; ctx.fillStyle = C.paper; ctx.beginPath(); ctx.arc(cx + Math.cos(a) * (R + 16), cy + Math.sin(a) * (R + 16), 8 * ent, 0, PI * 2); ctx.fill(); }
      if (done) wedge(s.won, R * (1 + .1 * pop), 0);
      ctx.fillStyle = C.pit2; ctx.beginPath(); ctx.arc(cx, cy, 62, 0, PI * 2); ctx.fill(); ctx.fillStyle = C.paper; ctx.beginPath(); ctx.arc(cx, cy, 40, 0, PI * 2); ctx.fill();
      const frac = ((turn % seg) + seg) % seg / seg, speed = done ? 0 : Math.pow(1 - k, 2.6), flick = k > .01 && !done ? (speed > .25 ? -.5 + Math.sin(c * 70) * .12 : -.62 * Math.pow(1 - frac, 3)) : 0;
      ctx.save(); ctx.translate(cx, cy - R - 66); ctx.rotate(flick); poly([[-34, -14], [34, -14], [0, 88]], C.text); ctx.restore();
      if (!done) { rise(say('whoIsIt'), 1080, 400, 70, at(t, .1, .5), { face: SERIF, weight: 700, fill: C.muted }); const bump = 1 + .06 * Math.pow(1 - frac, 4) * (1 - speed); around(1080, 540, bump, 0, () => text(s.names[under], 0, 0, 150, { base: 'middle', weight: 700, max: 740 })); }
      else { confetti(t - .5, 170); rise(s.pickedFor || say('outOf', { n: number(s.outOf || n) }), 1060, 330, 60, at(t, .3, .5), { fill: C.muted }); if (s.also && s.also.length) { rise(say('alsoPicked'), 1060, 640, 44, at(t, 1.2, .4), { fill: C.muted }); const two = s.also.length > 6; s.also.slice(0, 20).forEach((name, i) => rise(name, 1060 + (two ? (i % 2) * 400 : 0), 706 + Math.floor(i / (two ? 2 : 1)) * (two ? 40 : 58), two ? 34 : 48, at(t, 1.4 + i * .1, .4), { weight: 600, max: two ? 380 : 760 })); } ctx.save(); font(180, 700); const size = Math.min(180, 180 * 760 / ctx.measureText(s.names[s.won]).width); slam(s.names[s.won], 1060, 440, size, clamp((t - .35) / .45), { align: 'left', weight: 700 }); ctx.restore();
        const r = s.also && s.also.length ? 0 : clamp((t - .6) / .9); if (r > 0) person(mix(W + 200, 1420, out(r)), 1030, 440, 17, { shirt: C.red, flip: r < 1, pose: r < 1 ? walk(c, 0) : cheer(c, 0) }); }
    }

    // ---- penalty shoot-out --------------------------------------------------------------------
    const TEAM = [C.red, C.gold], ZONES = [-1, 0, 1], AIMS = ['left', 'middle', 'right'];
    function penalty(s, t) {
      const c = s.clock, p = s.pen, rv = s.beat === 'shown' ? t : -1, te = s.beat === 'open' ? t : 99, KICK = 1.15, LAND = 1.55, gx = 960, top = 262, line = 660, gw = 1040, saved = p.shot === p.dive, hit = clamp((rv - KICK) / (LAND - KICK)), after = rv - LAND;
      ctx.fillStyle = C.pit2; ctx.fillRect(0, 0, W, 480);
      for (let n = 109; n >= 0; n--) { const g = slot(n, 110, -40, W + 40, 540, 134), side = g.x < 960 ? 0 : 1, happy = after > .1 && (saved ? side !== p.shooter : side === p.shooter), sad = after > .1 && !happy; person(g.x, g.y, 134, n + 200, { shirt: TEAM[side], pose: happy ? cheer(c, n) : sad ? { lean: .25, armA: [2.6, -2.2], armB: [-2.6, 2.2] } : idle(c, n) }); }
      ctx.fillStyle = C.hall; ctx.fillRect(0, 470, W, 130); for (let i = 0; i < 8; i++) { const a = (i - 4) * 250, b = (i - 3) * 250; poly([[960 + a, 600], [960 + b, 600], [960 + b * 1.9, H], [960 + a * 1.9, H]], i % 2 ? '#2b6a35' : '#317840'); }
      ctx.strokeStyle = C.paper; ctx.lineWidth = 7; ctx.lineCap = 'butt'; ctx.beginPath(); ctx.moveTo(0, line); ctx.lineTo(W, line); ctx.moveTo(190, line); ctx.lineTo(20, 850); ctx.lineTo(W - 20, 850); ctx.lineTo(W - 190, line); ctx.stroke();
      // the net gives where the ball goes in
      const tx = gx + p.shot * 350, ty = p.shot ? 430 : 350, push = !saved && after > 0 ? Math.exp(-after * 3) * Math.cos(after * 16) * 34 + 10 : 0, L = gx - gw / 2, Rr = gx + gw / 2;
      ctx.fillStyle = 'rgba(242,242,243,.07)'; ctx.fillRect(L, top, gw, line - top); ctx.strokeStyle = 'rgba(242,242,243,.34)'; ctx.lineWidth = 2;
      const give = (x, y) => { const d = Math.hypot(x - tx, y - ty); return push * Math.exp(-(d * d) / 16000); };
      for (let x = L; x <= Rr; x += 40) { ctx.beginPath(); for (let y = top; y <= line; y += 20) ctx.lineTo(x + give(x, y) * Math.sign(x - tx || 1), y - give(x, y) * .7); ctx.stroke(); }
      for (let y = top; y <= line; y += 40) { ctx.beginPath(); for (let x = L; x <= Rr; x += 20) ctx.lineTo(x + give(x, y) * Math.sign(x - tx || 1), y - give(x, y) * .7); ctx.stroke(); }
      ctx.strokeStyle = C.paper; ctx.lineWidth = 16; ctx.beginPath(); ctx.moveTo(L, line); ctx.lineTo(L, top); ctx.lineTo(Rr, top); ctx.lineTo(Rr, line); ctx.stroke();
      if (rv < 0) ZONES.forEach((z, i) => { const k = at(te, 1.3 + i * .12, .45, back); if (k > 0) around(gx + z * 350, 318, k * (s.beat === 'closed' ? 1 + Math.max(0, Math.sin(c * 5 - i)) * .05 : 1), 0, () => { box(-112, -38, 224, 76, 14, C.gold); text(say(AIMS[i]), 0, 3, 46, { align: 'center', base: 'middle', weight: 700, fill: C.onGold }); }); });
      const ball = (x, y, r, turn) => around(x, y, r / 40, turn, () => { ctx.fillStyle = C.text; ctx.beginPath(); ctx.arc(0, 0, 40, 0, PI * 2); ctx.fill(); ctx.fillStyle = C.dark; for (let i = 0; i < 6; i++) { const a = i * PI * 2 / 5, q = i === 5 ? 0 : 31; ctx.beginPath(); ctx.arc(Math.cos(a) * q, Math.sin(a) * q, i === 5 ? 12 : 8, 0, PI * 2); ctx.fill(); } });
      const fromX = 960, fromY = 930; let bx = fromX, by = fromY, br = 40, spin = 0;
      if (hit > 0) { bx = mix(fromX, tx, out(hit)); by = mix(fromY, ty, out(hit)) - Math.sin(hit * PI) * 40; br = mix(40, 24, hit); spin = hit * 9; }
      if (after > 0) { if (saved) { bx = tx + (p.shot || .6) * 420 * after; by = ty - 190 * after + 620 * after * after; br = 24 + after * 9; spin = 9 + after * 9; } else { bx = tx; by = Math.min(line - 24, ty + 760 * after * after); } }
      const behind = !saved && after > 0; if (behind) ball(bx, by, br, spin);
      const dv = at(rv, KICK + .02, LAND - KICK + .05), down = at(rv, LAND + .25, .4, inn), keep = TEAM[1 - p.shooter], sway = rv < KICK ? Math.sin(c * 4.4) * 46 * (rv >= 0 ? 1 : .6) : 0;
      if (p.dive) { const x = gx + p.dive * 350 * dv, lift = Math.sin(dv * PI / 2) * .5 * (1 - down); person(x - p.dive * 175 * dv + sway * (1 - dv), 664, 320, 61, { shirt: keep, flip: p.dive < 0, pose: dv > 0 ? { rot: 1.25 * dv + .25 * down, lift, armA: [2.9, .1], armB: [2.6, .2], legA: [.3, -.3], legB: [-.5, .2] } : { ...idle(c, 1), legA: [.3, -.3], legB: [-.3, .3], armA: [1.1, .5], armB: [-1.1, -.5] } }); }
      else person(gx + sway * (1 - dv), 664, 320, 61, { shirt: keep, pose: dv > 0 ? { lift: Math.sin(Math.min(1, dv) * PI / 2) * .12 * (1 - down), armA: [2.6, .3], armB: [-2.6, -.3], legA: [.3, -.1], legB: [-.3, .1] } : { ...idle(c, 1), legA: [.3, -.3], legB: [-.3, .3], armA: [1.1, .5], armB: [-1.1, -.5] } });
      if (!behind) { if (hit <= 0) { ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.beginPath(); ctx.ellipse(bx, by + 38, 44, 12, 0, 0, PI * 2); ctx.fill(); } ball(bx, by, br, spin); }
      const run = at(rv, .25, KICK - .25, k => k * k), sxx = mix(470, 850, run) - (1 - at(te, .2, .9)) * 900, swing = clamp((rv - KICK + .2) / .75), won = after > .25 && !saved, lost = after > .25 && saved;
      person(sxx, 1000, 430, 72, { shirt: TEAM[p.shooter], pose: won ? cheer(c, 2) : lost ? { lean: .3, armA: [2.7, -2.3], armB: [2.5, -2.2] } : swing > 0 && swing < 1 ? { lean: -.16, legA: [mix(-1, 1.35, Math.sin(Math.min(1, swing * 2.2) * PI / 2)), mix(-.9, 0, Math.min(1, swing * 2.2))], legB: [-.1, -.1], armA: [-.9, .4], armB: [1, .4] } : (rv > .25 && rv < KICK) || te < 1.1 ? walk(c * 1.1, 0) : idle(c, 2) });
      // the score, and what just happened
      const shown_ = after > .35 ? p.goals : p.before; text(s.teams[0].name, 690, 112, 62, { align: 'right', weight: 700, max: 560 }); text(s.teams[1].name, 1230, 112, 62, { weight: 700, max: 560 });
      box(730, 34, 210, 116, 16, C.red); box(980, 34, 210, 116, 16, C.gold); [0, 1].forEach(i => { const bump = after > .35 && p.goals[i] !== p.before[i] ? mix(1.8, 1, back(clamp((after - .35) / .4))) : 1; around(i ? 1085 : 835, 94, bump, 0, () => text(shown_[i], 0, 4, 96, { align: 'center', base: 'middle', weight: 700, fill: i ? C.onGold : C.onRed })); });
      text(say('kickOf', p), 960, 200, 38, { align: 'center', fill: C.muted });
      if (te < 1.3) { ctx.save(); ctx.globalAlpha = 1 - at(te, 1, .3); slam(say('shoots', s.teams[p.shooter]), 960, 480, 150, clamp((te - .1) / .4), { weight: 700, max: 1700 }); ctx.restore(); }
      if (rv < 0 && te > 1.5) { around(W - 170, 190, 1, 0, () => ring(0, 0, 84, s)); answers(s, 480, 990, 960); }
      if (after > .12) { confetti(after - .1, 90, { from: [tx, ty], spread: .05, colours: [saved ? keep : TEAM[p.shooter], C.paper] }); slam(say(saved ? 'saved' : 'goal'), 960, 480, 330, clamp((after - .1) / .4), { weight: 700 }); }
      if (after > 1) { const sh = Math.round(p.aim[p.shot + 1] / (p.aim.reduce((a, b) => a + b, 0) || 1) * 100), k = at(after, 1, .5); ctx.save(); ctx.globalAlpha = k; box(420, 905, 1080, 92, 16, C.bg); text(say('aimed', { n: sh, name: s.teams[p.shooter].name }), 960, 954, 46, { align: 'center', base: 'middle', max: 1020 }); ctx.restore(); }
    }
    function teamWin(s, t) {
      const c = s.clock, [a, b] = s.pen.goals, w = a === b ? -1 : a > b ? 0 : 1; if (w >= 0) { ctx.fillStyle = w ? C.goldDeep : C.redDeep; ctx.fillRect(0, 0, W, H); } ctx.fillStyle = 'rgba(0,0,0,.34)'; ctx.fillRect(0, 930, W, 150);
      for (let n = 0; n < 7; n++) { const side = w < 0 ? n % 2 : w, k = at(t, .2 + Math.abs(n - 3) * .12, .8), x = 960 + (n - 3) * 225; person(mix(n < 3 ? -200 : W + 200, x, k), 980, 380, n * 3 + 11, { shirt: TEAM[side], flip: k < 1 && n >= 3, pose: k < 1 ? walk(c, n) : w < 0 ? idle(c, n) : cheer(c, n) }); }
      if (w >= 0) confetti(t - .9, 170, { colours: [TEAM[w], C.paper] });
      slam(w < 0 ? say('level') : say('wins', s.teams[w]), 960, 200, w < 0 ? 200 : Math.min(190, 3000 / (s.teams[w].name.length + 5)), clamp((t - .6) / .45), { weight: 700 }); const k = back(clamp((t - 1.1) / .45)); if (k > 0) around(960, 400, k, 0, () => text(`${a} : ${b}`, 0, 0, 170, { align: 'center', base: 'middle', weight: 700 }));
    }

    // ---- higher or lower ------------------------------------------------------------------------
    function suit(kind, x, y, r, fill) {
      ctx.save(); ctx.translate(x, y); ctx.scale(r, r); ctx.fillStyle = fill; ctx.beginPath();
      if (kind === 'D') { ctx.moveTo(0, -1); ctx.quadraticCurveTo(.3, -.4, .78, 0); ctx.quadraticCurveTo(.3, .4, 0, 1); ctx.quadraticCurveTo(-.3, .4, -.78, 0); ctx.quadraticCurveTo(-.3, -.4, 0, -1); }
      else if (kind === 'C') { for (const [a, b] of [[0, -.48], [-.48, .18], [.48, .18]]) { ctx.moveTo(a + .44, b); ctx.arc(a, b, .44, 0, PI * 2); } ctx.moveTo(0, -.2); ctx.lineTo(.3, 1); ctx.lineTo(-.3, 1); }
      else { if (kind === 'S') ctx.scale(1, -1); ctx.moveTo(0, .95); ctx.bezierCurveTo(-.5, .45, -1, .1, -1, -.35); ctx.bezierCurveTo(-1, -.9, -.25, -1, 0, -.45); ctx.bezierCurveTo(.25, -1, 1, -.9, 1, -.35); ctx.bezierCurveTo(1, .1, .5, .45, 0, .95); if (kind === 'S') { ctx.fill(); ctx.beginPath(); ctx.moveTo(0, .1); ctx.lineTo(.3, -1); ctx.lineTo(-.3, -1); } }
      ctx.closePath(); ctx.fill(); ctx.restore();
    }
    const RANK = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };
    function card(cd, x, y, w, o = {}) {
      const h = w * 1.4, f = o.face ?? 1; if (Math.abs(f) < .01) return; ctx.save(); ctx.translate(x, y); ctx.rotate(o.rot || 0); ctx.scale(Math.abs(f), 1);
      box(-w / 2 + 6, -h / 2 + 10, w, h, w * .07, 'rgba(0,0,0,.35)'); box(-w / 2, -h / 2, w, h, w * .07, C.paper);
      if (f < 0 || !cd) { box(-w * .44, -h * .457, w * .88, h * .914, w * .05, C.red); ctx.save(); ctx.beginPath(); ctx.roundRect(-w * .44, -h * .457, w * .88, h * .914, w * .05); ctx.clip(); for (let i = -6; i < 9; i++) poly([[i * w * .16, -h / 2], [i * w * .16 + w * .07, -h / 2], [i * w * .16 - h * .3 + w * .07, h / 2], [i * w * .16 - h * .3, h / 2]], '#c8141b'); ctx.restore(); text('V', 0, w * .03, w * .5, { align: 'center', base: 'middle', weight: 700 }); }
      else { const ink = cd.s === 'H' || cd.s === 'D' ? '#d4141b' : C.dark, r = RANK[cd.r] || cd.r; text(r, 0, -h * .14, w * .62, { align: 'center', base: 'middle', weight: 700, fill: ink }); suit(cd.s, 0, h * .24, w * .2, ink); text(r, -w * .36, -h * .375, w * .15, { align: 'center', base: 'middle', weight: 700, fill: ink }); }
      ctx.restore();
    }
    function hilo(s, t) {
      const g = s.hl, c = s.clock, te = s.beat === 'open' ? t : 99, rv = s.beat === 'shown' ? t : -1, first = g.n === 1, flip = rv >= 0 ? clamp((rv - 1.15) / .6) : 0, sum = g.counts[0] + g.counts[1] || 1, known = rv > 1.75; joinPanel(s, 99);
      text(say('cardOf', g), 90, 112, 40, { fill: C.muted }); rise(say('higherOrLower'), 90, 210, 92, first ? at(te, .3, .6) : 1, { face: SERIF, weight: 700 }); if (rv < 0) { const k = first ? at(te, 1.4, .45, back) : 1; if (k > 0) around(1265, 165, k, 0, () => ring(0, 0, 84, s)); }
      g.trail.forEach((cd, i) => { card(cd, 150 + i * 62, 970, 110, { rot: (hash(i) - .5) * .12 }); });
      // the card that was turned over slides across to be the one to beat
      const k = at(te, .1, .6, both), cx = 330, nx = 1110, y = 570, w = 400; if (first) card(g.card, mix(-400, cx, at(te, .5, .6)), y, w, { rot: mix(-.5, -.03, at(te, .5, .6)) }); else card(g.card, mix(nx, cx, k), y - Math.sin(k * PI) * 60, w, { rot: mix(.03, -.03, k) });
      const deal = at(te, first ? .9 : .6, .55), shake = s.beat === 'closed' || (rv >= 0 && rv < 1.15) ? Math.sin(c * 34) * 5 * (rv > 0 ? 1.6 : 1) : 0; if (deal > 0) card(flip > .5 ? g.next : null, mix(1700, nx, deal) + shake, y - Math.sin(flip * PI) * 70, w * (1 + Math.sin(flip * PI) * .08), { rot: mix(.6, .03, deal), face: flip > 0 ? -Math.cos(flip * PI) : -1 });
      [say('higher'), say('lower')].forEach((word, i) => { const q = at(te, (first ? 1.2 : .65) + i * .12, .45, back); if (q <= 0) return; const right = known && g.right === i, wrong = known && !right, share = g.counts[i] / sum; ctx.save(); ctx.globalAlpha = wrong ? .35 : 1;
        around(720, 480 + i * 180, q * (right ? mix(1.12, 1, back(clamp((rv - 1.75) / .4))) : 1), 0, () => { box(-150, -75, 300, 150, 20, right ? C.green : C.step2); if (rv >= 0 && !right) { ctx.save(); ctx.beginPath(); ctx.roundRect(-150, -75, 300, 150, 20); ctx.clip(); ctx.fillStyle = C.fillB; ctx.fillRect(-150, -75, 300 * share * at(rv, .1, .8), 150); ctx.restore(); }
          const ink = right ? C.greenInk : C.text, up = i ? 1 : -1, ay = rv >= 0 ? 0 : Math.sin(c * 4 + i * PI) * 4; poly([[-118, ay - up * 14], [-66, ay - up * 14], [-92, ay + up * 24]], ink); text(word, -44, rv >= 0 ? -20 : 4, 50, { base: 'middle', weight: 700, fill: ink }); if (rv >= 0) text(`${count(0, share * 100, at(rv, .1, .8))}%`, -44, 32, 44, { base: 'middle', weight: 600, fill: ink }); }); ctx.restore(); });
      if (te > 1.6) answers(s, 500, 938, 850);
      if (known) { confetti(rv - 1.75, 60, { from: [nx, y], spread: .05 }); rise(say('calledIt', { n: number(g.counts[g.right]) }), 720, 830, 46, at(rv, 1.9, .4), { align: 'center', weight: 700, fill: C.gold }); }
    }

    // ---- the whole picture --------------------------------------------------------------------
    /* The eight games drawn in more.js, from the same pieces. */
    const more = root.CrowdStage.more ? root.CrowdStage.more({ ctx, C, W, H, say, box, poly, font, text, wrap, fitted, rise, around, slam, at, out, inn, both, back, clamp, mix, hash, count, number,
      person, idle, walk, cheer, flail, shirtOf, slot, shown, confetti, joinPanel, ring, answers, podium, soft, pill }) : {};
    function picture(s, t) {
      backdrop(s.clock);
      if (s.beat === 'lobby') return lobby(s, t);
      if (more[s.game]) return more[s.game](s, t);
      if (s.game === 'tug') return tug(s, t); if (s.game === 'sprint') return s.beat === 'done' && t > 2.6 ? cut(t - 2.6, () => sprint(s, t), () => podium(s, t - 2.9)) : sprint(s, t); if (s.game === 'wheel') return wheel(s, t);
      if (s.game === 'penalty') return s.beat === 'done' ? teamWin(s, t) : penalty(s, t); if (s.game === 'hilo' && s.beat !== 'done') return hilo(s, t);
      if (s.beat === 'done') return s.game === 'last' ? survivor(s, t) : podium(s, t);
      if (s.game === 'trivia' && s.beat === 'shown' && t > BOARD && s.q.n < s.q.total) return cut(t - BOARD, () => question(s, t), () => board(s, t - BOARD - .3));
      return question(s, t);
    }
    const BOARD = 4.8, CUT = .7;
    /* A red edge sweeps across and the next scene is already there behind it. */
    function cut(t, before, after) {
      const k = both(clamp(t / CUT)); if (k >= 1) { backdrop(0); return after(); }
      before(); const x = mix(-420, W + 420, k); ctx.save(); ctx.beginPath(); ctx.moveTo(-10, -10); ctx.lineTo(x + 130, -10); ctx.lineTo(x - 130, H + 10); ctx.lineTo(-10, H + 10); ctx.clip(); backdrop(0); after(); ctx.restore();
      poly([[x - 60, 0], [x + 330, 0], [x + 70, H], [x - 320, H]], C.red); poly([[x - 130, 0], [x - 60, 0], [x - 320, H], [x - 390, H]], C.gold);
    }
    /* `before` is the scene that was on, with its own time, when the change needs a cut. */
    function tick(clock) { dt = last == null ? 0 : clock - last; if (dt < 0 || dt > 1.5) { mem.clear(); dt = 0; } last = clock; }
    /* What was won, and the words a platform asks for, over whatever is playing. */
    function said(s, t) {
      if (s.won) { const k = at(t, s.game === 'wheel' ? 1.2 : 3, .5, back); if (k > 0) around(W / 2, 1010, k, 0, () => { font(44, 700); const w = ctx.measureText(s.won).width + 72; box(-w / 2, -46, w, 92, 14, C.gold); text(s.won, 0, 3, 44, { weight: 700, fill: C.onGold, base: 'middle', align: 'center' }); }); }
      if (s.note) { font(24, 500); const w = ctx.measureText(s.note).width + 40; box(0, 0, w, 44, 0, C.dark); text(s.note, 20, 23, 24, { weight: 500, base: 'middle' }); }
    }
    function draw(s, t, before) { tick(s.clock); if (s.beat === 'lobby') mem.clear(); ctx.save(); if (before && t < CUT) cut(t, () => picture(before.scene, before.t), () => picture(s, Math.max(0, t - .3))); else picture(s, before ? t - .3 : t); ctx.restore(); said(s, t); }

    // ---- the player's own phone ---------------------------------------------------------
    /* You, close up, in a picture of any shape. `m.n` is the phone's own count and `m.hits` the
     * times of your last taps, so you move the moment you tap. `m.near` is who is around you, from
     * the server. Drawn 360 units high; `wide` is however many units fit across. */
    function me(m, w, h) {
      tick(m.clock); const u = h / 360, wide = w / u, c = m.clock, shirt = m.side ? C.gold : C.red;
      const kick = clamp((m.hits || []).reduce((a, x) => a + (c >= x ? Math.exp((x - c) * 9) : 0), 0) * .55), n = soft('mine', m.n, 16), race = m.game === 'sprint', pull = m.game === 'tug';
      const won = m.state === 'won' || m.state === 'right', lost = m.state === 'lost' || m.state === 'wrong', since = c - (mem.get('mine.state') === m.state ? mem.get('mine.at') : (mem.set('mine.state', m.state), mem.set('mine.at', c), c));
      ctx.save(); ctx.scale(u, u); ctx.beginPath(); ctx.rect(0, 0, wide, 360); ctx.clip();
      const you = (x, y, size, o) => person(x, y, size, m.look, { photo: m.photo, shirt, ...o });
      const plus = (x, y) => (m.hits || []).forEach(q => { const k = (c - q) / .7; if (k < 0 || k > 1) return; ctx.globalAlpha = 1 - k; text('+1', x + (hash(q) - .5) * 90, y - out(k) * 90, 46, { align: 'center', weight: 700 }); ctx.globalAlpha = 1; });
      if (pull) {
        const dir = m.side ? 1 : -1, place = soft('mine.place', m.place, 5), gain = (place - 50) * (m.side ? -1 : 1), flag = wide / 2 - dir * (wide * .24 - gain * 5), x = wide / 2 + dir * wide * .04 + dir * gain * 2, feet = 318;
        ctx.fillStyle = m.side ? C.goldDeep : C.redDeep; ctx.fillRect(0, 0, wide, 360); const e = flag; poly(dir < 0 ? [[e + 40, 0], [wide, 0], [wide, 360], [e - 40, 360]] : [[0, 0], [e + 40, 0], [e - 40, 360], [0, 360]], m.side ? C.redDeep : C.goldDeep);
        ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(0, 300, wide, 60);
        const body = (who, px, size, side, force, step) => person(px, feet, size, who.look, { photo: who.photo, shirt: side ? C.gold : C.red, flip: side > 0, pose: { lean: -(.14 + force * .5), armA: [1.5, .12], armB: [1.35, .2], legA: [.4 + force * .5 + step * .3, -.15], legB: [-.1 + force * .5 - step * .3, -.5] } });
        const mates = m.near.filter(k => k.team === m.side).slice(0, Math.ceil(wide / 420)), foes = m.near.filter(k => k.team !== m.side).slice(0, Math.ceil(wide / 420));
        const swing = k => Math.sin(roll('near' + k.id, m.state === 'play' ? 2 + clamp(k.rate / 9) * 14 : 0)), force = k => (m.state === 'play' ? soft('nf' + k.id, clamp(k.rate / 9), 5) : 0);
        ctx.globalAlpha = .55; if (!won && !lost) { mates.forEach((k, i) => body(k, x + dir * (150 + i * 130), 220, m.side, force(k), swing(k))); foes.forEach((k, i) => body(k, flag - dir * (120 + i * 130), 220, 1 - m.side, force(k), swing(k))); } ctx.globalAlpha = 1;
        const drop = won || lost ? at(since, 0, .4, inn) * 150 : 0; ctx.lineCap = 'round'; ctx.strokeStyle = '#c9a877'; ctx.lineWidth = 13; ctx.beginPath(); ctx.moveTo(-20, 176 + drop); ctx.lineTo(wide + 20, 176 + drop); ctx.stroke();
        poly([[flag - 15, 172 + drop], [flag + 15, 172 + drop], [flag + 19, 242 + drop], [flag, 226 + drop], [flag - 15, 242 + drop]], C.paper);
        if (won) you(x, feet, 232, { pose: cheer(c, 0) }); else if (lost) { const k = clamp(since / .5); you(x - dir * 60 * k, feet - 14 * k, 290, { flip: m.side > 0, pose: { ...(k < 1 ? flail(c, 1) : { armA: [2.6, .2], armB: [2.2, .4] }), rot: -dir * 1.45 * inn(k) } }); }
        else { const s1 = Math.sin(n * PI / 2), f = .25 + kick * .75; you(x + dir * kick * 16, feet, 290, { flip: m.side > 0, pose: { lean: -(.14 + f * .5 * (m.state === 'play' ? 1 : .2)), armA: [1.45, .12], armB: [1.3, .2], legA: [.4 + f * .4 + s1 * .34, -.15], legB: [-.1 + f * .4 - s1 * .34, -.5] } }); }
        plus(x + dir * -70, 130);
      } else if (race) {
        const base = 300, left = m.goal - n, px = 13, x = wide * .42; ctx.fillStyle = C.band; ctx.fillRect(0, 0, wide, 360); const off = (n * px * .4) % 74; for (let i = -1; i < wide / 74 + 2; i++) { const id = i + Math.floor(n * px * .4 / 74) + 500; person(i * 74 - off, 158, 120, id, { shirt: shirtOf(id), pose: hash(id) > .5 && m.state === 'play' ? cheer(c, id) : idle(c, id) }); }
        ctx.fillStyle = C.hall; ctx.fillRect(0, 138, wide, 26); ctx.fillStyle = '#9c3027'; ctx.fillRect(0, 164, wide, 200); ctx.fillStyle = 'rgba(242,242,243,.75)'; ctx.fillRect(0, 228, wide, 4); ctx.fillRect(0, 330, wide, 4); for (let i = -1; i < wide / 200 + 2; i++) ctx.fillRect(i * 200 - (n * px) % 200, 346, 90, 6);
        const fin = x + left * px + 40; if (fin < wide + 60) for (let i = 0; i < 16; i++) for (let j = 0; j < 2; j++) { ctx.fillStyle = (i + j) % 2 ? C.dark : C.paper; ctx.fillRect(fin + j * 14, 164 + i * 12.3, 14, 12.3); }
        const run = (ph, e) => { const b = Math.sin(ph); return e > .02 ? { lean: .1 + e * .28, lift: Math.abs(b) * .08 * e, legA: [b * (.5 + e * .6), -.2 - Math.max(0, -b) * 1.1], legB: [-b * (.5 + e * .6), -.2 - Math.max(0, b) * 1.1], armA: [-b * (.4 + e * .7), 1.2], armB: [b * (.4 + e * .7), 1.2] } : { lean: .35, legA: [.5, -.5], legB: [-.4, -.3], armA: [.5, .4], armB: [-.3, .3] }; };
        /* The two just ahead and the two just behind; only the closest of each is named. */
        const gap = k => k.n - m.n, front = m.near.filter(k => gap(k) >= 0).sort((a, b) => gap(a) - gap(b)).slice(0, 2), rear = m.near.filter(k => gap(k) < 0).sort((a, b) => gap(b) - gap(a)).slice(0, 2);
        [...front, ...rear].forEach((k, i) => { const kx = x + (soft('nn' + k.id, k.n, 6) - n) * px; if (kx < -80 || kx > wide + 80) return; ctx.globalAlpha = .6; const e = m.state === 'play' ? clamp(k.rate / 10) : 0; person(kx, k.look % 2 ? 232 : 246, 150, k.look, { photo: k.photo, shirt: [C.paper, '#4a4b52', '#2f7d4a', '#3a6ea5'][k.look % 4], pose: run(roll('nl' + k.id, e * 17 + (e ? 4 : 0)), e) }); ctx.globalAlpha = 1; if (k === front[0] && kx > x + 70 || k === rear[0] && kx < x - 70) { box(kx - 62, 42, 124, 36, 8, C.bg); text(k.name, kx, 69, 26, { align: 'center', weight: 600, max: 108 }); } });
        you(x, base + 22, won ? 205 : 230, { shirt: C.red, pose: won ? cheer(c, 0) : run(n * PI / 1.5, m.state === 'play' ? .25 + kick * .75 : 0) }); plus(x + 70, 150);
      } else {
        ctx.fillStyle = C.band; ctx.fillRect(0, 0, wide, 360); poly([[wide * .5 - 150, 0], [wide * .5 + 190, 0], [wide * .5 + 130, 360], [wide * .5 - 210, 360]], C.panel); const x = wide / 2, fall = m.state === 'out' ? inn(clamp(since / .6)) * 420 : 0;
        ctx.fillStyle = C.step2; ctx.fillRect(0, 322, m.state === 'out' ? x - 90 : wide, 38); if (m.state === 'out') ctx.fillRect(x + 90, 322, wide, 38);
        const pose = won ? cheer(c, 0) : m.state === 'out' ? flail(c, 1) : lost ? { lean: .16, armA: [.1, .05], armB: [-.05, -.05] } : m.state === 'picked' ? { ...idle(c, 2), armA: [2.7, .1 + Math.sin(c * 5) * .08], glad: true } : m.state === 'play' ? { ...idle(c, 2), armA: [1.1, 1.9] } : idle(c, 2);
        you(x, 326 + fall, won ? 236 : 276, { shirt: C.red, pose }); if (won && since < 3) { ctx.save(); ctx.scale(wide / W, 360 / H); confetti(since, 60, { spread: .5 }); ctx.restore(); }
      }
      ctx.restore();
    }
    return { draw, me };
  }
  /* Who falls and when is fixed by the show's code, so every screen agrees. */
  function falling(n, seed) { const ids = Array.from({ length: n }, (_, i) => i).sort((a, b) => hash(a + seed) - hash(b + seed)), rank = []; ids.forEach((id, r) => { rank[id] = r; }); return rank; }
  const joins = (a, b) => a.game === b.game && a.beat !== 'lobby' && b.beat !== 'lobby' && ((a.game === 'tug' || a.game === 'wheel' || a.game === 'sprint') ? b.beat === 'done' : b.beat !== 'done' && (a.game === 'hilo' || a.n === b.n));
  root.CrowdStage = { create, palette, contrast, WORDS, fates: falling, joins, W, H };
})(typeof window === 'undefined' ? globalThis : window);
