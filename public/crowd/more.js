/* The eight games added after the first seven, drawn from the pieces stage.js hands over.
 *
 * The same laws as stage.js: every frame follows from the scene and the time only, no random
 * numbers, no network, and never the computer's reduced motion setting. A scene holds only what
 * the server has said, so nothing secret can be drawn early.
 */
(function (root) {
  const PI = Math.PI;

  Object.assign(root.CrowdStage.WORDS, {
    predictions: 'Predictions', thisOrThat: 'This or that', finishIt: 'Finish it', findIt: 'Find it', pairsTitle: 'Match the pairs', bingoTitle: 'Bingo', imposterTitle: 'Imposter', handsTitle: 'Empty hands',
    waitingResult: 'Waiting for the result', noResult: 'No result', calledPct: '{n}% called it', paidEach: '{n} points each', pictureComing: 'The picture is on its way',
    pairsFound: '{n} of {total}', allFound: '{n} have them all', timeLeft: '{time} left', joinAt: '{address} and type {code}',
    firstBall: 'The first ball is coming', ballsOut: '{n} of {total} out', hasBingo: '{name} has bingo', nHaveBingo: '{n} have bingo', noBingo: 'No bingo this time',
    topic: 'Topic: {topic}', givesClue: '{name} gives a clue', saidAloud: 'Say it out loud', voteImposter: 'Vote for the imposter', wasImposter: '{name} was the imposter', theWord: 'The word was {word}', roundVoid: 'The imposter left. Nobody scores.', nVotes: '{n} votes', oneVote: '1 vote', roundOf: 'Round {n} of {total}',
    turnOf: '{name} to play', nBacking: '{n} backing', backNow: 'Watching? Back somebody on your phone', nToDraw: '{n} to draw', follow: 'Follow {shape}', drum: 'Drum', leaf: 'Leaf', sun: 'Sun', wave: 'Wave', wild: 'Wild',
    didDraw: '{name} drew a card', didPlay: '{name} played', didTimeOut: '{name} ran out of time, and drew', handsWin: '{name} wins', alsoWon: 'Also: {names}', handsWinMany: 'Winners: {name}', nCards: '{n} cards',
  });

  root.CrowdStage.more = function (k) {
    const { ctx, C, W, H, say, box, poly, font, text, wrap, fitted, rise, around, slam, at, out, inn, both, back, clamp, mix, hash, count, number,
      person, idle, walk, cheer, flail, shirtOf, slot, shown, confetti, joinPanel, ring, answers, podium, soft, pill } = k;
    const paths = new Map();
    const path = d => { if (!paths.has(d)) paths.set(d, new Path2D(d)); return paths.get(d); };
    function shape(d, x, y, size, fill) { ctx.save(); ctx.translate(x - size / 2, y - size / 2); ctx.scale(size / 100, size / 100); ctx.fillStyle = fill; ctx.fill(path(d)); ctx.restore(); }
    const disc = (x, y, rx, ry, fill) => { ctx.fillStyle = fill; ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, PI * 2); ctx.fill(); };
    const mmss = s => { const n = Math.max(0, Math.ceil(s)); return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`; };
    /* A picture filling a box, cut to it, never stretched. */
    function cover(img, x, y, w, h, r = 16) {
      const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height, m = Math.max(w / iw, h / ih);
      ctx.save(); ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.clip(); ctx.drawImage(img, (iw - w / m) / 2, (ih - h / m) / 2, w / m, h / m, x, y, w, h); ctx.restore();
    }
    /* Words over several lines, centred on x,y. */
    function block(str, x, y, max, size, lines, o = {}) {
      const f = fitted(str, max, size, lines, o.face); f.lines.forEach((l, i) => text(l, x, y + (i - (f.lines.length - 1) / 2) * f.size * 1.12, f.size, { align: 'center', base: 'middle', weight: 700, max, ...o }));
    }
    /* The game's name lands, then leaves and the game arrives. Returns the time the content counts from. */
    function enter(s, t, title) {
      const te = s.beat === 'open' && s.p.first !== false ? t : 99, go = at(te, .95, .3, inn);
      if (go < 1) { ctx.save(); ctx.translate(0, -go * 700); slam(title, s.wide / 2, 500, 170, clamp(te / .4), { face: 'Fraunces, Georgia, serif', weight: 700, max: s.wide - 200 }); ctx.restore(); }
      return te;
    }
    const SERIF = 'Fraunces, Georgia, serif';
    function asked(str, te, max, size, y = 200) {
      const f = fitted(str, max, size, 2, SERIF); f.lines.forEach((l, i) => rise(l, 90, y + i * f.size * 1.12, f.size, at(te, 1.15 + i * .13, .6), { face: SERIF, weight: 700 }));
    }
    const clockRing = (s, te, x, y) => { if (s.beat !== 'open' && s.beat !== 'closed') return; const q = at(te, 1.5, .45, back); if (q > 0) around(x, y, q, 0, () => ring(0, 0, 84, s)); };
    const joinLine = s => text(s.tiktok ? `${say('searchAndType')} ${s.code}` : say('joinAt', s), W / 2, 1052, 34, { align: 'center', fill: C.muted });
    const joined = s => { s.wide = 1440; joinPanel(s, 99); };

    // ---- predictions ---------------------------------------------------------------------
    function predictions(s, t) {
      joined(s); const p = s.p, c = s.clock, rv = s.beat === 'shown' ? t : -1, te = enter(s, t, say('predictions'));
      asked(p.ask, te, 1080, 80); clockRing(s, te, 1265, 165);
      const n = p.opts.length, cols = n <= 3 ? n : n === 4 ? 2 : 3, rows = Math.ceil(n / cols), cw = (1260 - (cols - 1) * 24) / cols, ch = rows > 1 ? 210 : 380;
      const total = s.counts ? s.counts.reduce((a, b) => a + b, 0) || 1 : 1, known = rv >= 0 && p.right != null;
      p.opts.forEach((label, i) => {
        const q = at(te, 1.55 + i * .11, .5, back); if (q <= 0) return; const x = 90 + (i % cols) * (cw + 24), y = 440 + Math.floor(i / cols) * (ch + 24), win = known && i === p.right && rv > 1.2, share = s.counts ? s.counts[i] / total : 0;
        ctx.save(); ctx.globalAlpha = known && rv > 1.2 && !win ? .45 : 1;
        around(x + cw / 2, y + ch / 2 + (1 - q) * 400, win ? mix(1, 1.05, back(clamp((rv - 1.2) / .5))) : 1, 0, () => {
          box(-cw / 2, -ch / 2, cw, ch, 20, win ? C.green : C.step);
          if (rv >= 0 && !win) { const h = ch * share * at(rv, .1, .9); ctx.save(); ctx.beginPath(); ctx.roundRect(-cw / 2, -ch / 2, cw, ch, 20); ctx.clip(); ctx.fillStyle = C.fillA; ctx.fillRect(-cw / 2, ch / 2 - h, cw, h); ctx.restore(); }
          const ink = win ? C.greenInk : C.text; block(label, 0, rv >= 0 ? -24 : 0, cw - 40, 58, 2, { fill: ink });
          if (rv >= 0 && s.counts) text(`${count(0, share * 100, at(rv, .1, .9))}%`, 0, ch / 2 - 30, 48, { align: 'center', weight: 700, fill: ink });
        }); ctx.restore();
      });
      if (s.beat === 'held') pill(say('waitingResult'), 720, 985, 48 * (1 + .03 * Math.sin(c * 3)), C.gold, C.onGold);
      else if (rv < 0) { if (te > 2) answers(s, 90, 950, 1260); }
      else if (!known) rise(say('noResult'), 720, 980, 66, at(rv, .6, .5), { align: 'center', weight: 700 });
      else if (rv > 1.2 && s.counts) {
        rise(say('calledPct', { n: Math.round(s.counts[p.right] / total * 100) }), 720, 950, 66, at(rv, 1.3, .5), { align: 'center', weight: 700 });
        if (p.paid > 0) rise(say('paidEach', { n: number(p.paid) }), 720, 1030, 46, at(rv, 1.6, .5), { align: 'center', fill: C.gold });
        confetti(rv - 1.3, 70, { colours: [C.green, C.gold, C.paper] });
      }
    }

    // ---- this or that --------------------------------------------------------------------
    const SPLIT = () => [C.redDeep, C.goldDeep, C.step2, C.fillB];
    function thisOrThat(s, t) {
      joined(s); const p = s.p, c = s.clock, rv = s.beat === 'shown' ? t : -1, te = enter(s, t, say('thisOrThat'));
      asked(p.ask, te, 1080, 76, 150); clockRing(s, te, 1310, 130);
      const n = p.opts.length, total = s.counts ? s.counts.reduce((a, b) => a + b, 0) : 0, open = rv >= 0 ? at(rv, .15, .9, both) : 0;
      const parts = p.opts.map((_, i) => mix(1 / n, total ? .12 + (1 - .12 * n) * s.counts[i] / total : 1 / n, open)), most = s.counts ? Math.max(...s.counts) : 0;
      let x = 90;
      p.opts.forEach((label, i) => {
        const w = 1260 * parts[i], q = at(te, 1.4 + i * .12, .55, back), left = x; x += w; if (q <= 0) return;
        const y = 290 + (1 - q) * 800, h = 620, best = rv > 1.1 && total > 0 && s.counts[i] === most, img = p.images[i];
        box(left + 6, y, w - 12, h, 20, SPLIT()[i % 4]);
        const ink = i % 4 < 2 ? C.paper : C.text;
        if (img) cover(img, left + 26, y + 20, w - 52, 330);
        block(label, left + w / 2, y + (img ? 420 : 250), w - 40, img ? 52 : 76, 2, { fill: ink });
        if (rv >= 0 && total) {
          text(`${count(0, s.counts[i] / total * 100, at(rv, .15, .9))}%`, left + w / 2, y + (img ? 540 : 440), best ? 84 : 60, { align: 'center', weight: 700, fill: ink, max: w - 30 });
          const many = shown(s.counts[i], total, 40);
          for (let m = many - 1; m >= 0; m--) { const to = slot(m, many, left + 20, left + w - 20, 1058, 96), go = at(rv, .2 + hash(m + i * 50) * .6, 1, both), from = 720 + (hash(m + i * 9) - .5) * 300;
            if (go > 0) person(mix(from, to.x, go), to.y, 96, m + i * 31, { shirt: shirtOf(m + i * 31), flip: go < 1 && to.x < from, pose: go < 1 ? walk(c, m) : best ? cheer(c, m) : idle(c, m) }); }
        }
      });
      if (rv < 0 && te > 2) answers(s, 90, 950, 1260);
    }

    // ---- finish it -------------------------------------------------------------------------
    function finishIt(s, t) {
      joined(s); const p = s.p, rv = s.beat === 'shown' ? t : -1, te = enter(s, t, say('finishIt')), known = rv >= 0 && p.right != null;
      clockRing(s, te, 1310, 130);
      const size = p.before.length + p.after.length > 70 ? 64 : 80; font(size, 700, SERIF);
      const space = ctx.measureText(' ').width, answer = known ? p.opts[p.right] : '', land = known ? at(rv, 1.1, .7, both) : 0;
      const gapW = known ? mix(300, Math.min(1200, ctx.measureText(answer).width + 40), land) : 300;
      const words = [...p.before.split(' ').filter(Boolean), null, ...p.after.split(' ').filter(Boolean)];
      let x = 90, y = 240, gx = 90, gy = 240;
      words.forEach((word, i) => {
        font(size, 700, SERIF); const w = word == null ? gapW : ctx.measureText(word).width;
        if (x + w > 1350 && x > 90) { x = 90; y += size * 1.35; }
        const q = at(te, 1.15 + i * .09, .45);
        if (word == null) { gx = x; gy = y; if (q > 0) box(x, y + 10, w * q, 12, 6, land >= 1 ? C.green : C.gold); }
        else if (q > 0) rise(word, x, y, size, q, { face: SERIF, weight: 700 });
        x += w + space;
      });
      const cw = 615, two = i => ({ x: 90 + (i % 2) * (cw + 30), y: 560 + Math.floor(i / 2) * 128 });
      const total = s.counts ? s.counts.reduce((a, b) => a + b, 0) || 1 : 1;
      p.opts.forEach((label, i) => {
        const q = at(te, 1.7 + i * .11, .5, back); if (q <= 0) return; const { x: bx, y: by } = two(i), win = known && i === p.right, share = s.counts ? s.counts[i] / total : 0;
        ctx.save(); ctx.globalAlpha = known && !win ? 1 - .6 * at(rv, .9, .4) : 1;
        around(bx + cw / 2, by + 56 + (1 - q) * 400, 1, 0, () => {
          box(-cw / 2, -56, cw, 112, 18, win && rv > .9 ? C.green : C.step);
          if (rv >= 0 && !(win && rv > .9)) { ctx.save(); ctx.beginPath(); ctx.roundRect(-cw / 2, -56, cw, 112, 18); ctx.clip(); ctx.fillStyle = C.fillA; ctx.fillRect(-cw / 2, -56, cw * share * at(rv, .1, .9), 112); ctx.restore(); }
          const ink = win && rv > .9 ? C.greenInk : C.text; box(-cw / 2 + 18, -38, 76, 76, 12, win && rv > .9 ? C.greenInk : C.gold); text('ABCDEF'[i], -cw / 2 + 56, 4, 46, { align: 'center', base: 'middle', weight: 700, fill: win && rv > .9 ? C.text : C.onGold });
          text(label, -cw / 2 + 112, 4, 46, { base: 'middle', weight: 600, fill: ink, max: cw - (rv >= 0 ? 260 : 130) });
          if (rv >= 0 && s.counts) text(`${count(0, share * 100, at(rv, .1, .9))}%`, cw / 2 - 24, 4, 44, { base: 'middle', align: 'right', weight: 700, fill: ink });
        }); ctx.restore();
      });
      if (known && rv > 1.1) {
        const from = two(p.right), fx = from.x + 112, fy = from.y + 72, k2 = land;
        text(answer, mix(fx, gx + 20, k2), mix(fy, gy, k2) - Math.sin(k2 * PI) * 90, size, { face: SERIF, weight: 700, fill: k2 >= 1 ? C.green : C.text, max: 1200 });
        confetti(rv - 1.8, 60, { from: [gx + gapW / 2, gy - 30], spread: .05, colours: [C.green, C.gold, C.paper] });
      }
      if (rv < 0 && te > 2) answers(s, 90, 975, 1260);
    }

    // ---- find it -----------------------------------------------------------------------
    function findIt(s, t) {
      joined(s); const p = s.p, rv = s.beat === 'shown' ? t : -1, te = enter(s, t, say('findIt'));
      rise(p.ask, 90, 128, 68, at(te, 1.15, .6), { face: SERIF, weight: 700, max: 1080 }); clockRing(s, te, 1310, 110);
      if (te > 1.4) {
        const img = p.image, ar = img ? (img.naturalWidth || img.width) / (img.naturalHeight || img.height) : 16 / 9, w = Math.min(1260, 740 * ar), h = w / ar, x = 90 + (1260 - w) / 2, y = 210 + (740 - h) / 2;
        const spot = rv >= 0 ? p.spot : null, z = spot ? at(rv, 1.4, 1.1, both) : 0, scale = 1 + z;
        /* Zoom towards the spot, never past the edge of the picture. */
        const mid = v => clamp(v, .5 / scale, 1 - .5 / scale), cx = spot ? mid(mix(.5, spot.x / 100, z)) : .5, cy = spot ? mid(mix(.5, spot.y / 100, z)) : .5;
        ctx.save(); ctx.globalAlpha = at(te, 1.4, .5); box(x, y, w, h, 18, C.step); ctx.beginPath(); ctx.roundRect(x, y, w, h, 18); ctx.clip();
        ctx.translate(x + w / 2, y + h / 2); ctx.scale(scale, scale); ctx.translate(-cx * w, -cy * h);
        if (img) ctx.drawImage(img, 0, 0, w, h); else text(say('pictureComing'), w / 2, h / 2, 48, { align: 'center', fill: C.muted });
        if (rv >= 0 && s.counts) { const most = Math.max(1, ...s.counts.map(c => c.n)); s.counts.forEach((cell, i) => { const q = at(rv, .2 + hash(i) * .8, .4); if (q <= 0) return; ctx.globalAlpha = (.3 + .5 * cell.n / most) * q; box(cell.x / 100 * w, cell.y / 100 * h, w * .05, h * .05, 4, C.gold); }); ctx.globalAlpha = 1; }
        if (spot) { const q = at(rv, 1, .5, back); if (q > 0) { ctx.strokeStyle = C.green; ctx.lineWidth = 12 / scale; ctx.beginPath(); ctx.ellipse(spot.x / 100 * w, spot.y / 100 * h, spot.r / 100 * w * q, spot.r / 100 * h * q, 0, 0, PI * 2); ctx.stroke(); } }
        ctx.restore();
      }
      if (rv < 0 && te > 2) answers(s, 90, 975, 1260);
      else if (rv > 2.6) confetti(rv - 2.6, 50, { colours: [C.green, C.gold, C.paper] });
    }

    // ---- match the pairs -----------------------------------------------------------------
    function pairs(s, t) {
      s.wide = W; const p = s.p, te = enter(s, t, say('pairsTitle')); if (te < 1.15) return;
      rise(say('pairsTitle'), 90, 150, 90, at(te, 1.15, .5), { face: SERIF, weight: 700 });
      const many = p.pairs * 2, cols = 4, rows = Math.ceil(many / cols), cw = Math.min(270, (720 - (rows - 1) * 22) / rows / 1.15), ch = cw * 1.15, x0 = 90 + (1200 - cols * cw - (cols - 1) * 22) / 2, y0 = 220 + (720 - rows * ch - (rows - 1) * 22) / 2;
      const places = Array.from({ length: many }, (_, i) => i).sort((a, b) => hash(a + s.seed) - hash(b + s.seed));
      places.forEach((place, i) => {
        const pair = Math.floor(i / 2), turned = soft('turn' + place, pair < p.open ? 1 : 0, 7), face = Math.cos(turned * PI), q = at(te, 1.2 + place * .05, .45, back); if (q <= 0) return;
        const x = x0 + (place % cols) * (cw + 22) + cw / 2, y = y0 + Math.floor(place / cols) * (ch + 22) + ch / 2;
        ctx.save(); ctx.translate(x, y); ctx.scale(q * Math.max(.04, Math.abs(face)), q);
        if (face > 0) { box(-cw / 2, -ch / 2, cw, ch, 16, C.red); text('V', 0, 4, cw * .45, { align: 'center', base: 'middle', weight: 700, fill: C.onRed }); }
        else { box(-cw / 2, -ch / 2, cw, ch, 16, C.paper); if (p.words) block(p.words[pair], 0, 0, cw - 20, 40, 2, { fill: C.dark }); else shape(p.faces[pair % p.faces.length], 0, 0, cw * .62, pair % 2 ? C.redDark : C.dark); }
        ctx.restore();
      });
      text(mmss(s.left), 1830, 150, 100, { align: 'right', weight: 700, fill: s.left <= 10 ? C.red : C.gold });
      s.rows.filter(r => r.now > 0).slice(0, 5).forEach((r, i) => {
        const y = 240 + i * 128; box(1360, y, 470, 108, 16, C.step); text(r.name, 1388, y + 56, 44, { base: 'middle', weight: 700, max: 280 }); text(say('pairsFound', { n: Math.round(r.now / 100), total: p.pairs }), 1806, y + 56, 40, { base: 'middle', align: 'right', fill: C.gold });
      });
      if (p.finished > 0) text(say('allFound', { n: number(p.finished) }), 1360, 940, 40, { weight: 600 });
      joinLine(s);
    }

    // ---- bingo ----------------------------------------------------------------------------
    function ball(value, x, y, r) { disc(x, y, r, r, C.paper); disc(x, y, r * .74, r * .74, C.red); disc(x, y, r * .6, r * .6, C.paper); block(String(value), x, y + r * .03, r * 1.05, r * .68, 2, { fill: C.dark }); }
    /* The first winner's card, three rows of five, the filled rows struck. */
    function winningCard(s, t) {
      const [first, ...others] = s.p.won, cw = 280, ch = 180, gap = 18, x0 = (W - 5 * cw - 4 * gap) / 2, y0 = 310;
      rise(say('hasBingo', { name: first.name }), W / 2, 200, 100, at(t, .2, .5), { align: 'center', face: SERIF, weight: 700, max: 1700 });
      first.card.forEach((cell, i) => {
        const row = Math.floor(i / 5), q = at(t, .4 + i * .04, .45, back), on = first.rows.includes(row); if (q <= 0) return;
        const x = x0 + (i % 5) * (cw + gap) + cw / 2, y = y0 + row * (ch + gap) + ch / 2;
        around(x, y, q, 0, () => { box(-cw / 2, -ch / 2, cw, ch, 18, on ? C.gold : C.step); block(String(cell), 0, 0, cw - 30, 64, 2, { fill: on ? C.onGold : C.text }); });
      });
      first.rows.forEach((row, i) => { const w = (5 * cw + 4 * gap + 60) * at(t, 1.2 + i * .25, .5); if (w > 0) box(x0 - 30, y0 + row * (ch + gap) + ch * .76, w, 16, 8, C.red); });
      if (others.length) text(say('alsoWon', { names: others.map(r => r.name).join(', ') }), W / 2, 980, 52, { align: 'center', max: 1700 });
      confetti(t - 1.4, 150);
    }
    function winners(s, t, line) {
      const won = s.rows.filter(r => r.now > 0);
      rise(won.length > 1 ? say('nHaveBingo', { n: won.length }) : won.length ? say(line, { name: won[0].name }) : say('noBingo'), W / 2, 220, 100, at(t, .2, .5), { align: 'center', face: SERIF, weight: 700 });
      won.forEach((r, i) => { const x = W / 2 + (i - (won.length - 1) / 2) * 340, q = at(t, .5 + i * .15, .6); if (q <= 0) return; person(x, mix(1500, 880, q), i ? 300 : 420, r.look, { photo: r.photo, shirt: i % 2 ? C.gold : C.red, pose: cheer(s.clock, i) }); text(r.name, x, 960, 48, { align: 'center', weight: 700, max: 320 }); });
      if (won.length) confetti(t - .8, 170);
    }
    function bingo(s, t) {
      s.wide = W; const p = s.p;
      /* Once no more can win, the card takes the screen. */
      if (p.won.length && (s.beat === 'done' || p.full)) return winningCard(s, s.beat === 'done' ? t : 99);
      if (s.beat === 'done') return winners(s, t, 'hasBingo');
      const te = enter(s, t, say('bingoTitle')); if (te < 1.15) return;
      rise(say('bingoTitle'), 90, 130, 80, at(te, 1.15, .5), { face: SERIF, weight: 700 }); text(say('ballsOut', { n: p.balls.length, total: p.total }), 1830, 110, 40, { align: 'right', fill: C.muted });
      /* Every number behind, the ones called filled in. Words are listed as they are called. */
      if (p.numbers) { const called = new Set(p.balls); for (let n = 1; n <= p.total; n++) { const x = 120 + (n - 1) % 15 * 112, y = 600 + Math.floor((n - 1) / 15) * 86, on = called.has(n); box(x, y, 100, 74, 12, on ? C.gold : C.step); text(n, x + 50, y + 40, 38, { align: 'center', base: 'middle', weight: 700, fill: on ? C.onGold : C.muted }); } }
      else p.balls.slice(-40).forEach((word, i) => { const x = 100 + i % 8 * 216, y = 600 + Math.floor(i / 8) * 86; box(x, y, 204, 74, 12, C.step); text(word, x + 102, y + 40, 34, { align: 'center', base: 'middle', weight: 600, max: 184 }); });
      const now = p.balls[p.balls.length - 1];
      if (now == null) text(say('firstBall'), W / 2, 370, 60, { align: 'center', fill: C.muted });
      else {
        const drop = clamp(p.age / .6); ball(now, 400, mix(-260, 360, drop < 1 ? back(drop) : 1), 190);
        p.balls.slice(-6, -1).reverse().forEach((v, i) => ball(v, 730 + i * 196 - (1 - at(p.age, .1, .4)) * 196, 360, 86));
      }
      const won = s.rows.filter(r => r.now > 0);
      if (won.length) pill(won.length > 2 ? say('nHaveBingo', { n: p.claimed }) : won.map(r => say('hasBingo', { name: r.name })).join('  '), W / 2, 535, 44, C.green, C.greenInk);
      joinLine(s);
    }

    // ---- imposter ----------------------------------------------------------------------------
    function imposter(s, t) {
      joined(s); const p = s.p, c = s.clock, rv = s.beat === 'shown' ? t : -1, te = enter(s, t, say('imposterTitle'));
      text(say('roundOf', { n: p.n, total: p.rounds }), 90, 70, 36, { fill: C.muted }); rise(say('topic', { topic: p.topic }), 90, 130, 56, at(te, 1.15, .5), { weight: 700, max: 520 });
      const n = p.chairs.length, cx = 720, cy = 570, caught = rv > 1.4 && p.imposter != null;
      p.chairs.forEach((chair, i) => {
        const a = -PI / 2 + i * PI * 2 / n, x = cx + Math.cos(a) * 500, y = cy + Math.sin(a) * 270, q = at(te, 1.2 + i * .1, .5, back), turn = p.turn === chair.chair && s.beat !== 'shown', it = caught && chair.chair === p.imposter; if (q <= 0) return;
        disc(x, y + 70, 110 * q, 30 * q, it ? C.red : turn ? C.gold : C.step2);
        ctx.save(); ctx.globalAlpha = chair.gone ? .35 : 1;
        person(x, y + 70, 170 * q, chair.look, { photo: chair.photo, shirt: it ? C.red : shirtOf(chair.look), pose: it ? flail(c, i) : turn ? { ...idle(c, i), armA: [2.6, .2] } : idle(c, i) });
        text(chair.name, x, y + 134, 38, { align: 'center', weight: 700, max: 250 });
        const clue = p.clues.find(row => row.chair === chair.chair);
        if (clue) { font(34, 700); const w = Math.min(300, ctx.measureText(clue.text).width + 44); box(x - w / 2, y - 176, w, 60, 14, C.paper); text(clue.text, x, y - 144, 34, { align: 'center', base: 'middle', weight: 700, fill: C.dark, max: w - 30 }); }
        if (rv > .4 && s.counts) pill(s.counts[chair.chair] === 1 ? say('oneVote') : say('nVotes', { n: s.counts[chair.chair] || 0 }), x, y + 174, 28, C.step, C.text);
        ctx.restore();
      });
      if (rv < 0) {
        const who = p.chairs.find(chair => chair.chair === p.turn);
        block(p.vote ? say('voteImposter') : who ? say('givesClue', { name: who.name }) : '', cx, cy - 40, 520, 56, 2);
        if (!p.vote && !p.typed) text(say('saidAloud'), cx, cy + 40, 36, { align: 'center', fill: C.muted });
        if (s.beat === 'open') around(cx, cy + 130, .8, 0, () => ring(0, 0, 70, s));
        if (p.vote) answers(s, 300, 980, 840);
      } else if (caught) {
        const it = p.chairs.find(chair => chair.chair === p.imposter);
        if (p.voided) block(say('roundVoid'), cx, cy, 520, 56, 3);
        else { slam(say('wasImposter', { name: it?.name || '' }), cx, cy - 30, 60, clamp((rv - 1.4) / .45), { max: 560 }); if (rv > 2) block(say('theWord', { word: p.word }), cx, cy + 40, 520, 50, 2, { fill: C.gold }); confetti(rv - 1.6, 80); }
      }
    }

    // ---- empty hands ---------------------------------------------------------------------------
    function face(card, shapes, x, y, w) {
      const h = w * 1.44; box(x - w / 2, y - h / 2, w, h, w * .09, C.paper);
      if (card.shape === 'wild') ['drum', 'leaf', 'sun', 'wave'].forEach((name, i) => shape(shapes[name], x + (i % 2 ? 1 : -1) * w * .2, y + (i > 1 ? 1 : -1) * w * .26, w * .34, i % 3 ? C.redDark : C.dark));
      else { shape(shapes[card.shape], x, y - h * .14, w * .52, card.shape === 'drum' || card.shape === 'sun' ? C.redDark : C.dark); text(card.n, x, y + h * .26, w * .48, { align: 'center', base: 'middle', weight: 700, fill: C.dark }); }
    }
    function table(s, t) {
      s.wide = W; const p = s.p, c = s.clock, done = s.beat === 'done', te = done ? 99 : enter(s, t, say('handsTitle')); if (te < 1.15) return;
      const n = p.chairs.length;
      if (done) {
        const won = p.chairs.filter(chair => p.winners.includes(chair.chair));
        rise(say(won.length > 1 ? 'handsWinMany' : 'handsWin', { name: won.map(chair => chair.name).join(', ') }), W / 2, 200, 96, at(t, .2, .5), { align: 'center', face: SERIF, weight: 700, max: 1700 });
        p.chairs.forEach((chair, i) => { const x = W / 2 + (i - (n - 1) / 2) * 290, q = at(t, .4 + i * .1, .6), win = p.winners.includes(chair.chair); if (q <= 0) return; person(x, mix(1500, 840, q), win ? 400 : 260, chair.look, { photo: chair.photo, shirt: win ? C.red : shirtOf(chair.look), pose: win ? cheer(c, i) : idle(c, i) }); text(chair.name, x, 920, 44, { align: 'center', weight: 700, max: 270 }); text(say('nCards', { n: chair.cards }), x, 980, 36, { align: 'center', fill: C.muted }); });
        return confetti(t - .8, 170);
      }
      text(say('handsTitle'), 60, 90, 60, { face: SERIF, weight: 700 }); text(say('timeLeft', { time: mmss(s.left) }), 1860, 90, 44, { align: 'right', fill: C.muted });
      disc(960, 540, 640, 330, C.step);
      /* Chairs down the two sides, so nothing sits on the cards in the middle. */
      const onLeft = Math.ceil(n / 2);
      p.chairs.forEach((chair, i) => {
        const side = i < onLeft ? 0 : 1, here = side ? n - onLeft : onLeft, x = side ? 1630 : 290, y = 535 + ((side ? i - onLeft : i) - (here - 1) / 2) * 290, q = at(te, 1.2 + i * .1, .5, back), turn = p.turn === chair.chair; if (q <= 0) return;
        ctx.save(); ctx.globalAlpha = chair.gone ? .35 : 1;
        if (turn) disc(x, y, 90, 26, C.gold);
        person(x, y, 120 * q, chair.look, { photo: chair.photo, shirt: shirtOf(chair.look), pose: turn ? { ...idle(c, i), armA: [1.6, .8] } : idle(c, i) });
        pill(chair.name.length > 14 ? `${chair.name.slice(0, 13)}…` : chair.name, x, y + 40, 34, turn ? C.gold : C.bg, turn ? C.onGold : C.text);
        const held = Math.min(10, chair.cards); for (let j = 0; j < held; j++) box(x - (held - 1) * 11 - 22 + j * 22, y + 78, 40, 58, 6, j % 2 ? C.redDeep : C.red);
        pill(String(chair.cards), x + 165, y + 108, 34, C.paper, C.dark);
        if (chair.backers > 0) text(say('nBacking', { n: number(chair.backers) }), x, y + 162, 28, { align: 'center', fill: C.muted });
        ctx.restore();
      });
      for (let i = 2; i >= 0; i--) box(690 + i * 8, 450 + i * 8, 120, 172, 12, i ? C.redDark : C.red);
      text(say('nToDraw', { n: p.pile }), 750, 672, 30, { align: 'center', fill: C.muted });
      face(p.top, p.shapes, 960, 530, 200);
      pill(say('follow', { shape: say(p.shape) }), 960, 728, 36, C.bg, C.text);
      if (p.turn != null) text(Math.ceil(p.due), 1170, 545, 110, { align: 'center', base: 'middle', weight: 700, fill: p.due <= 5 ? C.red : C.gold });
      const chairOf = id => p.chairs.find(chair => chair.chair === id);
      const did = p.last && chairOf(p.last.chair), up = p.turn != null && chairOf(p.turn);
      if (did) text(say(p.last.do === 'play' ? 'didPlay' : p.last.do === 'draw' ? 'didDraw' : 'didTimeOut', { name: did.name }), 960, 795, 32, { align: 'center', fill: C.muted, max: 600 });
      if (up) text(say('turnOf', { name: up.name }), 960, 360, 48, { align: 'center', weight: 700, max: 560 });
      if (p.backing > 0) text(say('backNow'), 1860, 150, 34, { align: 'right', fill: C.gold });
      joinLine(s);
    }

    const plain = { pairs, bingo, card_table: table };
    const asking = { predictions, this_or_that: thisOrThat, finish_it: finishIt, find_it: findIt, imposter };
    /* A finished question game goes to the podium when somebody scored, and stays on its
     * answer when nobody did. */
    const ended = view => (s, t) => (s.beat !== 'done' ? view(s, t) : s.rows.some(r => r.now > 0) ? podium(s, t) : view({ ...s, beat: 'shown' }, t));
    const views = {};
    for (const [name, view] of Object.entries(asking)) views[name] = ended(view);
    Object.assign(views, plain, { pairs: ended(pairs) });
    return views;
  };
})(typeof window === 'undefined' ? globalThis : window);
