'use client';

// A move inside a game: a card turned, a Bingo called, a card played. The server
// answers with what this player now holds, and that is what is shown.
import { useEffect, useState } from 'react';
import { useT } from '@/i18n/LanguageProvider';
import { apiMessage } from '@/lib/apiMessage';
import { crowd, showPath } from '@/lib/crowd/api';
import styles from './more.module.css';

export default function useAct({ slug, secret, game, play, phase, onReload, onPlay }) {
  const tt = useT();
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState(null);
  // The cards are dealt when they are first asked for, once the game is open.
  const missing = !play;
  useEffect(() => { if (phase === 'open' && missing) onReload(); }, [phase, missing, onReload]);

  const act = async (move, value) => {
    if (busy) return null;
    setBusy(true);
    setRefused(null);
    try {
      const got = await crowd(showPath(slug, 'act/'), { body: { step: game.step, do: move, value }, player: secret });
      // Kept by the page, so it is still there after "You" or the stream view.
      onPlay(got.play);
      return got.play;
    } catch (err) {
      setRefused(err);
      onReload();
      return null;
    } finally {
      setBusy(false);
    }
  };
  const problem = refused && (
    <p className={styles.problem} role="alert">{apiMessage(tt, refused, 'crowd.play.sendFailed', 'That did not reach the show. Press again.')}</p>
  );
  return { mine: play, act, busy, problem };
}
