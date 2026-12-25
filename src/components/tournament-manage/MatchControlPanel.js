'use client';

/**
 * Match Control: what can be played now on top, then what waits for a side,
 * then everything finished, folded (inbox 720, B4: N13, K44, K102, K132). A
 * row opens its match in the one room the console holds. A league tie made of
 * seats is scored beside the list instead.
 */
import { useEffect, useMemo, useState } from 'react';
import MatchStart from '@/components/match-start/MatchStart';
import MatchDiagram from '@/components/tournament-manage/MatchDiagram';
import TieScoring from '@/components/tournament-manage/TieScoring';
import { statusWord } from '@/components/view-tournament/match-room/matchWords';
import { useT } from '@/i18n/LanguageProvider';
import { sortMatches } from '@/lib/consoleState';
import { formatWithZone } from '@/lib/datetime';
import { sideLabel } from '@/lib/slotLabel';
import styles from './match-control.module.css';

const VIEWS = ['bracket', 'play', 'diagram'];
const SCORED = new Set(['in_progress', 'pending_opponent_confirm', 'completed', 'disputed']);

export default function MatchControlPanel({
  tournamentRef, matches, token, showToast, onSaved, onOpenMatch, isLeague = false,
  hideWhenEmpty = false, format = '', over = false,
}) {
  const tt = useT();
  const [selected, setSelected] = useState(null);
  const [showFinished, setShowFinished] = useState(false);
  // Bracket order, play order (time, wave, station) or the diagram (inbox
  // 682). Kept for the tab, so a reload comes back to it.
  const [view, setViewState] = useState('bracket');
  const viewKey = `vent.matchControl.view.${tournamentRef}`;
  useEffect(() => {
    try {
      const kept = window.sessionStorage.getItem(viewKey);
      if (VIEWS.includes(kept)) setViewState(kept);
    } catch { /* not kept */ }
  }, [viewKey]);
  const setView = next => {
    setViewState(next);
    try { window.sessionStorage.setItem(viewKey, next); } catch { /* not kept */ }
  };
  // Changes whenever a result, a side or a status does, so the diagram reads
  // its own data again at once after a save.
  const revision = useMemo(() => matches.map(m => `${m.id}:${m.status}:${m.score_p1}-${m.score_p2}:${m.p1?.registration_id ?? ''}:${m.p2?.registration_id ?? ''}`).join('|'), [matches]);
  const piles = useMemo(() => sortMatches(matches, view === 'play'), [matches, view]);
  const live = matches.find(m => m.id === selected)
    || piles.ready[0] || piles.waiting[0] || piles.finished[0] || null;
  // A battle royale has no head-to-head matches until a knockout follows it;
  // the console above runs it (walk, 28 September 2026).
  if (!matches.length && hideWhenEmpty) return null;

  const press = id => {
    if (isLeague) setSelected(id);
    else onOpenMatch(id);
  };

  const toggle = (
    <div className={styles.views}>
      {[['bracket', tt('match.sortBracket', 'Bracket order')], ['play', tt('match.sortPlay', 'Play order')],
        ['diagram', tt('match.viewDiagram', 'Diagram')]].map(([id, label]) => (
        <button key={id} type="button" className={styles.view} aria-pressed={view === id}
                onClick={() => setView(id)}>{label}</button>
      ))}
    </div>
  );

  const row = m => {
    // Won without playing: the words say it; "0 - 0" would say a match was played.
    const scored = SCORED.has(m.status) && !m.forfeit_reason;
    const side = n => {
      const who = sideLabel(tt, m, n, format, n === 1 ? m.p1 : m.p2);
      const regId = (n === 1 ? m.p1 : m.p2)?.registration_id;
      const won = m.winner && regId && (m.winner.registration_id ?? m.winner) === regId;
      return (
        <span className={`${styles.side} ${won ? styles.won : ''}`}>
          <span className={styles.who}>{who}</span>
          {scored && (
            <span className={styles.score}>
              {n === 1 ? m.score_p1 : m.score_p2}
              {m.pens_p1 != null && m.pens_p2 != null ? ` (${n === 1 ? m.pens_p1 : m.pens_p2})` : ''}
            </span>
          )}
        </span>
      );
    };
    const where = [m.scheduled_at ? formatWithZone(m.scheduled_at) : '', m.wave, m.station].filter(Boolean).join(' · ');
    return (
      <li key={m.id} className={m.start && !over ? styles.startable : undefined}>
        <button type="button" className={`${styles.match} ${isLeague && live?.id === m.id ? styles.picked : ''}`}
                onClick={() => press(m.id)}>
          <span className={styles.top}>
            <span className={styles.round}>{m.title}</span>
            <span className={`${styles.badge} ${styles[`badge_${m.status}`] || ''}`}>
              {m.forfeit_reason === 'both_no_show'
                ? tt('bracket.neitherTurnedUp', 'Neither side turned up')
                : statusWord(tt, m.status)}
            </span>
          </span>
          {side(1)}
          {side(2)}
          {where && <span className={styles.where}>{where}</span>}
        </button>
        {/* Several can be started, each with its own press, without opening any. */}
        {!over && m.start && (
          <div className={styles.starting}>
            <MatchStart path={`/tournament/match/${m.id}/start/`} token={token} start={m.start}
                        startedAt={m.started_at} name={m.title} onDone={onSaved} onRefused={onSaved} />
          </div>
        )}
      </li>
    );
  };

  const list = (
    <div className={styles.lists}>
      {piles.ready.length > 0 && (
        <>
          <h3 className={styles.pile}>{tt('match.pileReady', 'To play now')}</h3>
          <ul className={styles.list}>{piles.ready.map(row)}</ul>
        </>
      )}
      {piles.waiting.length > 0 && (
        <>
          <h3 className={styles.pile}>{tt('match.pileWaiting', 'Waiting for who plays')}</h3>
          <ul className={styles.list}>{piles.waiting.map(row)}</ul>
        </>
      )}
      {piles.finished.length > 0 && (
        <>
          <button type="button" className={styles.fold} aria-expanded={showFinished}
                  onClick={() => setShowFinished(v => !v)}>
            {tt('match.pileFinished', 'Finished ({n})').replace('{n}', () => piles.finished.length)}
          </button>
          {showFinished && <ul className={styles.list}>{piles.finished.map(row)}</ul>}
        </>
      )}
    </div>
  );

  const scoring = isLeague && live && (
    <div data-goto="tie-score">
      <TieScoring tie={{ tie_id: live.id }} token={token} showToast={showToast} onRecorded={onSaved} />
    </div>
  );

  // The diagram: never remounted by a refresh, so where the person moved it
  // stays put while the scores change underneath. It takes the whole width.
  if (view === 'diagram') {
    return (
      <div className={styles.panel}>
        <h2 className={styles.title}>{tt('match.diagramTitle', 'Competition diagram')}</h2>
        {toggle}
        <MatchDiagram tournamentRef={tournamentRef} token={token} revision={revision}
                      onPressMatch={m => press(m.match_id)} />
        {scoring}
      </div>
    );
  }

  return (
    <div className={styles.panel} data-goto="matches">
      <h2 className={styles.title}>{tt('ui.match.control.9540', 'Match Control')}</h2>
      {toggle}
      {!matches.length ? (
        <p className={styles.empty}>
          {over ? tt('match.nonePlayed', 'Nothing was played here.')
            : tt('match.noneYet', 'No matches yet. They appear here once the bracket is drawn.')}
        </p>
      ) : isLeague ? (
        <div className={styles.withTie}>{list}{scoring}</div>
      ) : list}
    </div>
  );
}
