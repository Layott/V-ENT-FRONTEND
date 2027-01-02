'use client';

// The two pictures a crowd game draws, as React components over the one drawing
// file, public/crowd/stage.js. Nothing is decided here: `sceneOf` and `meOf` in
// lib/crowd/scene.js turn the server's answer into what is drawn.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useT } from '@/i18n/LanguageProvider';
import { formatNumber } from '@/lib/datetime';
import { mediaUrl } from '@/lib/mediaUrl';
import { meOf, sceneOf } from '@/lib/crowd/scene';
import { prizeOffer, prizeWon, twitchNote } from '@/lib/crowd/prizes';
import { KIND_WORDS, stageWords } from './words';

let loading = null;
const ready = () => Boolean(window.CrowdStage?.more);
/** One drawing file, added to the page. */
const script = (src) => new Promise((resolve, reject) => {
  const tag = document.createElement('script');
  const failed = () => { tag.remove(); reject(new Error('stage')); };
  // A venue's network can hang without ever failing: give up, so it is tried again.
  const late = setTimeout(failed, 20000);
  tag.src = src;
  tag.onload = () => { clearTimeout(late); resolve(); };
  tag.onerror = () => { clearTimeout(late); failed(); };
  document.head.appendChild(tag);
});
/** The drawing files, once per page: the first seven games, then the rest. */
export function loadStage() {
  if (typeof window === 'undefined') return new Promise(() => {});
  if (ready()) return Promise.resolve(window.CrowdStage);
  loading ||= (window.CrowdStage ? Promise.resolve() : script('/crowd/stage.js'))
    .then(() => script('/crowd/more.js'))
    .then(() => window.CrowdStage)
    .catch((err) => { loading = null; throw err; });
  return loading;
}

/** Pictures by address: null until loaded, so a face never blocks a frame. */
const photos = new Map();
export function photoOf(address) {
  if (!address) return null;
  const url = mediaUrl(address);
  if (!photos.has(url)) {
    const img = new Image();
    photos.set(url, null);
    img.onload = () => photos.set(url, img);
    img.src = url;
  }
  return photos.get(url);
}

function useStage(canvas, colours) {
  const tt = useT();
  const [stage, setStage] = useState(null);
  const paint = JSON.stringify(colours || {});
  useEffect(() => {
    let here = true;
    const fonts = document.fonts?.ready || Promise.resolve();
    Promise.all([loadStage(), fonts]).then(([api]) => {
      const ctx = canvas.current?.getContext('2d');
      if (here && ctx) setStage(api.create(ctx, stageWords(tt), JSON.parse(paint)));
    }).catch(() => {});
    return () => { here = false; };
  // The words follow the language, which reloads the page's tree.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canvas, paint]);
  return stage;
}

/** Runs `frame` every frame, always the newest one, until unmounted. */
function useFrames(frame, on) {
  const latest = useRef(frame);
  useEffect(() => { latest.current = frame; });
  useEffect(() => {
    if (!on) return undefined;
    let id = 0;
    const go = () => { latest.current(); id = requestAnimationFrame(go); };
    id = requestAnimationFrame(go);
    return () => cancelAnimationFrame(id);
  }, [on]);
}

/**
 * What the stream shows. `state` and `now` come from `useCrowdLive`, `qr` is
 * `{size, d}` from lib/crowd/qr.js, `address` the words under it.
 */
export function StageCanvas({ state, now, qr = null, address = '', className, label }) {
  const tt = useT();
  const canvas = useRef(null);
  const stage = useStage(canvas, state?.colours);
  const beat = useRef({ key: '', was: null });
  const dress = useMemo(() => ({
    qr, address, photo: photoOf,
    prize: (prizes, sponsor) => prizeOffer(tt, formatNumber, prizes, sponsor), won: (prizes) => prizeWon(tt, formatNumber, prizes),
    note: (s) => (s.platform === 'twitch' && (s.next?.prizes?.length || s.game?.prizes?.length) ? twitchNote(s.host) : ''),
    how: (kind) => (KIND_WORDS[kind] ? tt(...KIND_WORDS[kind].how) : tt('crowd.waitNext', 'The next game starts soon.')),
  }), [qr, address, tt]);
  useFrames(() => {
    const ctx = canvas.current?.getContext('2d');
    if (!stage || !state || !ctx) return;
    const at = now();
    const got = sceneOf(state, at, dress);
    const last = beat.current;
    if (got.key !== last.key) {
      const cuts = last.scene && !window.CrowdStage.joins(last.scene, got.scene);
      beat.current = { key: got.key, was: cuts ? { scene: last.scene, t: last.t, at } : null };
    }
    Object.assign(beat.current, { scene: got.scene, t: got.t });
    const { was } = beat.current;
    const gone = was && { scene: { ...was.scene, clock: at / 1000 }, t: was.t + (at - was.at) / 1000 };
    stage.draw(got.scene, got.t, gone && at - was.at < 1000 ? gone : null);
  }, Boolean(stage && state));
  return (
    <canvas ref={canvas} width={1920} height={1080} className={className} role="img"
      aria-label={label || tt('crowd.stageLabel', 'What the stream shows')} />
  );
}

/**
 * The player on their own phone, moving as they tap. `own` is a ref holding
 * `{n, hits, near, photo}`: the thumb writes it and the frame reads it, so a tap
 * shows on the next frame without a render.
 */
export function MeCanvas({ state, mine, now, own, className }) {
  const tt = useT();
  const canvas = useRef(null);
  const stage = useStage(canvas, state?.colours);
  const box = useRef({ w: 0, h: 0 });
  useEffect(() => {
    const el = canvas.current;
    const watch = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      const sharp = Math.min(2, window.devicePixelRatio || 1);
      box.current = { w: Math.round(width * sharp), h: Math.round(height * sharp) };
    });
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  useFrames(() => {
    const el = canvas.current;
    const { w, h } = box.current;
    if (!el || !stage || !w || !h) return;
    if (el.width !== w || el.height !== h) { el.width = w; el.height = h; }
    el.getContext('2d').clearRect(0, 0, w, h);
    stage.me(meOf(state, mine, now(), { ...own.current, photoOf }), w, h);
  }, Boolean(stage && state));
  return (
    <canvas ref={canvas} className={className} role="img"
      aria-label={tt('crowd.youLabel', 'You, moving as you tap')} />
  );
}
