'use client';

// Upload a picture, tap where the answer is, drag the size. No numbers are typed.
import { useT } from '@/i18n/LanguageProvider';
import { NumberBox, Rows } from '../parts';
import { usePictures } from './usePicture';
import styles from '../host.module.css';
import more from './more.module.css';

const blank = () => ({ text: '', picture: '', spot: {} });
const listOf = (config) => config.questions || [blank()];
const within = (n) => Math.max(0, Math.min(100, Math.round(n)));
const STEPS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

function Spot({ url, spot, onSpot, limits }) {
  const tt = useT();
  const set = spot && spot.x != null;
  const r = spot?.r ?? limits.radius?.default ?? 8;
  const place = (e) => {
    const box = e.currentTarget.getBoundingClientRect();
    onSpot({ r, x: within(((e.clientX - box.left) / box.width) * 100), y: within(((e.clientY - box.top) / box.height) * 100) });
  };
  const keys = (e) => {
    const step = STEPS[e.key];
    if (!step) return;
    e.preventDefault();
    const from = set ? spot : { x: 50, y: 50 };
    const size = e.shiftKey ? 10 : 2;
    onSpot({ r, x: within(from.x + step[0] * size), y: within(from.y + step[1] * size) });
  };
  return (
    <>
      <p className={styles.muted}>{tt('crowd.form.spotHow', 'Tap the picture where the answer is. Arrow keys move it too.')}</p>
      <div className={more.picture} tabIndex={0} role="group" aria-label={tt('crowd.form.spot', 'Where the answer is')}
        onPointerDown={place} onKeyDown={keys}>
        {/* Our own media: the tap is measured on the picture itself. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={url} alt={tt('crowd.form.spot', 'Where the answer is')} draggable={false} />
        {set && <span className={more.spot} style={{ left: `${spot.x}%`, top: `${spot.y}%`, width: `${r * 2}%`, height: `${r * 2}%` }} />}
      </div>
      <label className={styles.field}>
        {tt('crowd.form.spotSize', 'Size of the spot')}
        <input type="range" className={more.range} min={limits.radius?.min} max={limits.radius?.max} value={r} disabled={!set}
          onChange={(e) => onSpot({ ...spot, r: Number(e.target.value) })} />
      </label>
    </>
  );
}

export default function FindIt({ config, setConfig, limits, game, slug, token }) {
  const tt = useT();
  const { picker, urlOf, problem } = usePictures({ slug, token, game });
  const keepPicture = (at) => (picture) => setConfig((was) => ({
    ...was, questions: listOf(was).map((q, i) => (i === at ? { ...q, picture, spot: {} } : q)),
  }));
  return (
    <>
      <NumberBox name="seconds" words={tt('crowd.form.secondsFind', 'Seconds to find it')} limits={limits} config={config} setConfig={setConfig} />
      {!game && <p className={styles.muted}>{tt('crowd.form.findLater', 'Add the game with its questions first, then edit it to add each picture and mark the spot.')}</p>}
      <Rows rows={listOf(config)} onChange={(questions) => setConfig({ ...config, questions })} blank={blank} most={limits.questions?.max}>
        {(q, set, at) => (
          <>
            <input className={styles.input} value={q.text} maxLength={limits.text?.max} required
              aria-label={tt('crowd.form.question', 'Question {n}').replace('{n}', at + 1)}
              onChange={(e) => set({ text: e.target.value })} />
            {picker(q.picture, keepPicture(at), tt('crowd.form.questionPicture', 'Picture for question {n}').replace('{n}', at + 1))}
            {urlOf(q.picture) && <Spot url={urlOf(q.picture)} spot={q.spot} onSpot={(spot) => set({ spot })} limits={limits} />}
          </>
        )}
      </Rows>
      {problem}
    </>
  );
}

FindIt.clean = (config) => ({ seconds: config.seconds, questions: listOf(config).map((q) => ({ ...q, spot: q.spot || {} })) });
