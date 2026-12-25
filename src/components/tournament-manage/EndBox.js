'use client';

/**
 * What the console opens with once a tournament is over (inbox 720, B4: K50,
 * K127, K128): the winner, second and third, every final place, and the way
 * to the prizes. A cancelled tournament says it was cancelled.
 */
import { useState } from 'react';
import { LuTrophy } from 'react-icons/lu';
import PrizePlan from '@/components/tournament-prizes/PrizePlan';
import bringIntoView from '@/lib/bringIntoView';
import { useT } from '@/i18n/LanguageProvider';
import { finalPlaces } from '@/lib/consoleState';
import { podium } from '@/lib/playerState';
import { prizeOf } from '@/lib/prize';
import styles from './end-box.module.css';

export default function EndBox({
  tournament, participants, tournamentRef, token, canPrize = false, canCorrect = false, showToast, onChanged, onOpenTab,
}) {
  const tt = useT();
  const [all, setAll] = useState(false);
  const [prizes, setPrizes] = useState(false);
  const name = tournament.name || tournament.tournament_title;

  if (tournament.status === 'cancelled') {
    return (
      <section className={styles.box} data-goto="end">
        <h2 className={styles.title}>{tt('end.cancelled', '{name} was cancelled').replace('{name}', () => name)}</h2>
        <p className={styles.say}>{tt('end.cancelledHint', 'Nothing more is played here.')}</p>
      </section>
    );
  }

  const top = podium(participants);
  const places = finalPlaces(participants);
  const who = row => row.participant?.name || tt('draw.noName', 'No name');
  const steps = top ? [
    ['first', top.first.length > 1 ? tt('end.jointWinners', 'Joint winners') : tt('end.winner', 'Winner'), top.first],
    ['second', top.second.length > 1 ? tt('end.joinSecond', 'Joint second') : tt('end.second', 'Second'), top.second],
    ['third', top.third.length > 1 ? tt('end.joinThird', 'Joint third') : tt('end.third', 'Third'), top.third],
  ].filter(([, , rows]) => rows.length) : [];

  return (
    <section className={styles.box} aria-labelledby="end-title" data-goto="end">
      <h2 id="end-title" className={styles.title}>{tt('end.finished', '{name} is finished').replace('{name}', () => name)}</h2>
      {steps.length > 0 ? (
        <div className={styles.podium}>
          {steps.map(([step, label, rows]) => (
            <div key={step} className={`${styles.step} ${styles[step]}`}>
              <span className={styles.stepLabel}>{label}</span>
              {rows.map(row => <strong key={row.registration_id} className={styles.stepName}>{who(row)}</strong>)}
            </div>
          ))}
        </div>
      ) : (
        <p className={styles.say}>{tt('end.noPlaces', 'No final places were written for this tournament.')}</p>
      )}
      {top && top.first.length > 1 && (
        <p className={styles.say}>
          {(canCorrect
            ? tt('end.shared', '{n} share first place: they are level on every tie-break. Places cannot be put in order by hand. To separate them, a result has to be corrected: open the match on Match Control.')
            : tt('end.sharedOnly', '{n} share first place: they are level on every tie-break.'))
            .replace('{n}', () => top.first.length)}
        </p>
      )}
      <div className={styles.buttons}>
        {canCorrect && top && top.first.length > 1 && onOpenTab && (
          <button type="button" className={styles.quiet} onClick={() => {
            onOpenTab('match-control');
            bringIntoView('[data-goto="matches"]');
          }}>
            {tt('actions.toMatches', 'Open Match Control')}
          </button>
        )}
        {canPrize && prizeOf(tournament).vc > 0 && (
          <button type="button" className={styles.main} onClick={() => {
            setPrizes(true);
            bringIntoView('[data-goto="prizes"]');
          }}>
            <LuTrophy aria-hidden="true" /> {tt('prizes.open', 'Prizes')}
          </button>
        )}
        {places.length > 0 && (
          <button type="button" className={styles.quiet} aria-expanded={all} onClick={() => setAll(v => !v)}>
            {all ? tt('end.hidePlaces', 'Hide final places') : tt('end.places', 'Final places')}
          </button>
        )}
      </div>
      {all && (
        <ol className={styles.places}>
          {places.map(row => (
            <li key={row.registration_id} className={styles.place}>
              <span className={styles.rank}>{row.final_position}</span>
              <span className={styles.placeName}>{who(row)}</span>
            </li>
          ))}
        </ol>
      )}
      {prizes && (
        <div data-goto="prizes">
          <PrizePlan tournamentRef={tournamentRef} token={token} showToast={showToast}
                     onClose={paid => { setPrizes(false); if (paid) onChanged?.(); }} />
        </div>
      )}
    </section>
  );
}
