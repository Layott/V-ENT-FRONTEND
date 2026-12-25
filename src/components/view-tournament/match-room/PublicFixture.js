'use client';

// A match, for somebody with nothing to do in it, signed in or not: the same
// public view the Bracket tab opens. A link names only the match, so it is
// looked for in the public bracket, stage by stage.

import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { IoClose } from 'react-icons/io5';
import { useT } from '@/i18n/LanguageProvider';
import FixtureDetail from '@/components/view-tournament/bracket-visualizer/FixtureDetail';
import { markScrimDown, isScrimClick } from '@/lib/scrim';
import { matchesOf } from '@/lib/playerState';
import styles from './match-room.module.css';

const API = process.env.NEXT_PUBLIC_API_URL;

async function bracketOf(tournamentRef, stageId) {
  const res = await fetch(`${API}/tournament/get-tournament-brackets/${tournamentRef}/${stageId ? `?stage=${stageId}` : ''}`);
  const body = await res.json();
  if (!res.ok || body.status !== 'success') throw new Error('bracket');
  return body.data;
}

async function findMatch(tournamentRef, matchId) {
  const here = data => matchesOf(data).find(m => m.match_id === matchId);
  const first = await bracketOf(tournamentRef);
  if (here(first)) return { match: here(first), format: first.bracket_type };
  for (const stage of (first.stages || []).filter(s => s.id !== first.stage_id)) {
    const data = await bracketOf(tournamentRef, stage.id);
    if (here(data)) return { match: here(data), format: data.bracket_type };
  }
  return { match: null };
}

export default function PublicFixture({ matchId, tournamentRef, onClose }) {
  const tt = useT();
  const [found, setFound] = useState(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(() => {
    let gone = false;
    setFailed(false);
    findMatch(tournamentRef, matchId)
      .then(got => { if (!gone) setFound(got); })
      .catch(() => { if (!gone) setFailed(true); });
    return () => { gone = true; };
  }, [tournamentRef, matchId]);
  useEffect(() => load(), [load]);

  if (found?.match) return <FixtureDetail match={found.match} format={found.format} onClose={onClose} />;
  return createPortal(
    <div className={styles.overlay}
         onPointerDown={markScrimDown} data-scrim="" onClick={e => { if (isScrimClick(e)) onClose(); }}>
      <div className={styles.panel} role="dialog" aria-modal="true" aria-label={tt('match.title', 'Match')}>
        <div className={styles.head}>
          <p className={styles.title}>{tt('match.title', 'Match')}</p>
          <button type="button" className={styles.close} onClick={onClose}
                  aria-label={tt('ui.close.4c1a', 'Close')}>
            <IoClose />
          </button>
        </div>
        {failed ? (
          <>
            <p className={styles.problem} role="alert">{tt('match.loadFailed', 'This match could not be opened.')}</p>
            <button type="button" className={styles.quiet} onClick={load}>{tt('common.tryAgain', 'Try again')}</button>
          </>
        ) : (
          <p className={styles.muted} role="status">
            {found ? tt('match.noneHere', 'There is no such match in this tournament.')
              : tt('ui.loading.33ce', 'Loading…')}
          </p>
        )}
      </div>
    </div>,
    document.body,
  );
}
