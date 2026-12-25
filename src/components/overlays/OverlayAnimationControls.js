'use client';

// Running an uploaded design's animation from the panel: play again, hide or
// show, hold still, play again when the data changes (B9, inbox 608-10 and
// 719). It loads its own state when it mounts, so the buttons are there before
// anybody opens the wiring.

import { useEffect, useState } from 'react';
import { useT } from '@/i18n/LanguageProvider';
import { apiMessage } from '@/lib/apiMessage';
import styles from '@/components/studio/on-air-picker.module.css';
import { overlayAddress } from './bindingModel';
import own from './design-binder.module.css';

const API = process.env.NEXT_PUBLIC_API_URL;

export default function OverlayAnimationControls({ kind = 'tournament', ownerRef, overlayId, token, onAir, onAnimation }) {
  const tt = useT();
  const [animation, setAnimation] = useState(null);
  const [busy, setBusy] = useState(false);
  // {body} is the server's refusal; {} means the request never arrived.
  const [problem, setProblem] = useState(null);
  const [attempt, setAttempt] = useState(0);

  const base = overlayAddress(API, kind, ownerRef, overlayId);

  useEffect(() => {
    if (!token) return undefined;
    let gone = false;
    setProblem(null);
    (async () => {
      try {
        const res = await fetch(`${base}/elements/`, { headers: { Authorization: `Bearer ${token}` } });
        const body = await res.json();
        if (gone) return;
        if (!res.ok || body.status !== 'success') setProblem({ body });
        else setAnimation(body.data.animation || {});
      } catch {
        if (!gone) setProblem({});
      }
    })();
    return () => { gone = true; };
  }, [base, token, attempt]);

  // The card's own on or off button changes the same thing: follow it.
  useEffect(() => {
    if (onAir === undefined) return;
    setAnimation(a => (a && Boolean(a.hidden) === onAir ? { ...a, hidden: !onAir } : a));
  }, [onAir]);

  const run = async (change) => {
    setBusy(true);
    setProblem(null);
    try {
      const res = await fetch(`${base}/animation/`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(change),
      });
      const body = await res.json();
      if (!res.ok || body.status !== 'success') setProblem({ body });
      else {
        setAnimation(body.data.animation);
        if (onAnimation) onAnimation(body.data.animation);
      }
    } catch {
      setProblem({});
    } finally {
      setBusy(false);
    }
  };

  const said = problem && (problem.body
    ? apiMessage(tt, problem.body, 'design.animationFailed', 'The animation did not answer. Try again.')
    : tt('api.networkProblem', 'The network is not answering. Try again.'));

  return (
    <div className={own.animation}>
      {!animation && !problem && (
        <p className={styles.sub}>{tt('design.animationLoading', 'Loading the animation controls...')}</p>
      )}
      {animation && (
        <div className={styles.chips} role="group" aria-label={tt('design.animation', 'The animation')}>
          <button type="button" className={styles.chip} disabled={busy} onClick={() => run({ action: 'play' })}>
            {tt('design.play', 'Play again')}
          </button>
          <button type="button" className={animation.hidden ? styles.chipOn : styles.chip} disabled={busy}
                  aria-pressed={!!animation.hidden} onClick={() => run({ action: animation.hidden ? 'show' : 'hide' })}>
            {animation.hidden ? tt('design.show', 'Hidden: show it') : tt('design.hide', 'Hide')}
          </button>
          <button type="button" className={animation.hold ? styles.chipOn : styles.chip} disabled={busy}
                  aria-pressed={!!animation.hold} onClick={() => run({ action: animation.hold ? 'release' : 'hold' })}>
            {animation.hold ? tt('design.held', 'Held: let it move') : tt('design.hold', 'Hold still')}
          </button>
          <label className={own.check}>
            <input type="checkbox" checked={!!animation.replay_on_change} disabled={busy}
                   onChange={e => run({ replay_on_change: e.target.checked })} />
            <span>{tt('design.replayOnChange', 'Play again when the data changes')}</span>
          </label>
        </div>
      )}
      {said && <p className={styles.problem} role="alert">{said}</p>}
      {said && !animation && (
        <div className={styles.chips}>
          <button type="button" className={styles.chip} onClick={() => setAttempt(n => n + 1)}>
            {tt('design.tryAgain', 'Try again')}
          </button>
        </div>
      )}
    </div>
  );
}
