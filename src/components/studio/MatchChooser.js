'use client';

// Every match of the tournament, to choose one from (inbox 715): the on-air
// picker holds it on the broadcast, the link menu pins an overlay link to it.
// The list, its grouping and whether a match is to come, playing or played all
// come from `studio/matches/`; nothing about them is worked out here.

import { useCallback, useEffect, useRef, useState } from 'react';
import { useT } from '@/i18n/LanguageProvider';
import { apiMessage } from '@/lib/apiMessage';
import { fuzzyMatches } from '@/lib/fuzzy';
import styles from './match-chooser.module.css';

const API = process.env.NEXT_PUBLIC_API_URL;

/** The broadcast's list: stages, stations and what is on air. */
export function useStudioMatches(ownerRef, token) {
  const tt = useT();
  const [data, setData] = useState(null);
  const [problem, setProblem] = useState('');
  // Only the newest request may answer: a slow earlier one would put an older
  // list back on the screen.
  const latest = useRef(0);

  const reload = useCallback(async () => {
    if (!ownerRef || !token) return;
    const mine = latest.current + 1;
    latest.current = mine;
    const failed = (body) => apiMessage(tt, body, 'matchChooser.failed', 'The matches could not be loaded.');
    try {
      const res = await fetch(`${API}/tournament/${ownerRef}/studio/matches/`,
        { headers: { Authorization: `Bearer ${token}` } });
      const body = await res.json();
      if (latest.current !== mine) return;
      if (!res.ok || body.status !== 'success') {
        setProblem(failed(body));
        return;
      }
      setData(body.data);
      setProblem('');
    } catch {
      if (latest.current === mine) {
        setProblem(tt('api.networkProblem', 'The network is not answering. Try again.'));
      }
    }
  }, [ownerRef, token, tt]);

  useEffect(() => { reload(); }, [reload]);

  return { data, problem, reload };
}

export const allMatches = (data) => (data?.stages || [])
  .flatMap((stage) => stage.rounds.flatMap((round) => round.matches));

/** "Group A, Round 1", "Semi-finals", "Third place". */
export const matchWhere = (match) => [match.group_name, match.round_label].filter(Boolean).join(', ');

export const sideName = (tt, side) => side?.name || tt('station.tbd', 'To be decided');

export const matchTitle = (tt, match) =>
  `${sideName(tt, match.home)} ${tt('station.vs', 'vs')} ${sideName(tt, match.away)}`;

function scoreLine(tt, match) {
  if (match.phase === 'to_come') return '';
  if (String(match.status).startsWith('walkover')) return tt('match.status.walkover', 'Walkover');
  const { home, away } = match;
  const score = `${home.score ?? 0} : ${away.score ?? 0}`;
  if (home.penalties == null || away.penalties == null) return score;
  return `${score} (${tt('matchChooser.penalties', 'penalties {a} : {b}')
    .replace('{a}', home.penalties).replace('{b}', away.penalties)})`;
}

const PHASES = [
  { phase: 'to_come', key: 'matchChooser.toCome', fallback: 'To come' },
  { phase: 'playing', key: 'matchChooser.playing', fallback: 'Playing' },
  { phase: 'played', key: 'matchChooser.played', fallback: 'Played' },
];

const searchText = (match) => [match.home.name, match.away.name, match.home.tag, match.away.tag, match.station]
  .filter(Boolean).join(' ');

export default function MatchChooser({ ownerRef, token, value, onChoose }) {
  const tt = useT();
  const { data, problem, reload } = useStudioMatches(ownerRef, token);
  const [query, setQuery] = useState('');
  const [shown, setShown] = useState({ to_come: true, playing: true, played: true });
  const list = useRef(null);

  const stages = (data?.stages || [])
    .map((stage) => ({
      ...stage,
      rounds: stage.rounds
        .map((round) => ({
          ...round,
          matches: round.matches.filter((m) => shown[m.phase] && fuzzyMatches(query, searchText(m))),
        }))
        .filter((round) => round.matches.length),
    }))
    .filter((stage) => stage.rounds.length);
  const total = allMatches(data).length;

  // Arrow keys walk the list, from the search box into it and back.
  const move = (event) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const rows = Array.from(list.current?.querySelectorAll('button') || []);
    if (!rows.length) return;
    event.preventDefault();
    const at = rows.indexOf(document.activeElement);
    const next = event.key === 'ArrowDown' ? at + 1 : at - 1;
    if (next < 0) event.currentTarget.querySelector('input')?.focus();
    else rows[Math.min(next, rows.length - 1)].focus();
  };

  return (
    <div className={styles.chooser} onKeyDown={move}>
      <input type="search" className={styles.search} value={query}
             aria-label={tt('matchChooser.search', 'Find a player, a team, a station')}
             placeholder={tt('matchChooser.search', 'Find a player, a team, a station')}
             onChange={(e) => setQuery(e.target.value)}
             onKeyDown={(e) => {
               // Escape empties the box first; only an empty one lets it close what holds us.
               if (e.key === 'Escape' && query) {
                 e.preventDefault();
                 e.stopPropagation();
                 setQuery('');
               }
             }} />
      <div className={styles.chips} role="group" aria-label={tt('matchChooser.show', 'Matches to show')}>
        {PHASES.map(({ phase, key, fallback }) => (
          <button key={phase} type="button" aria-pressed={shown[phase]}
                  className={shown[phase] ? styles.chipOn : styles.chip}
                  onClick={() => setShown((s) => ({ ...s, [phase]: !s[phase] }))}>
            {tt(key, fallback)}
          </button>
        ))}
      </div>

      {problem && (
        <div className={styles.problem} role="alert">
          <p>{problem}</p>
          <button type="button" className={styles.chip} onClick={reload}>
            {tt('matchChooser.retry', 'Try again')}
          </button>
        </div>
      )}
      {!data && !problem && (
        <p className={styles.note} role="status">{tt('matchChooser.loading', 'Loading matches')}</p>
      )}
      {data && total === 0 && (
        <p className={styles.note}>{tt('matchChooser.empty', 'No matches yet. Draw the bracket first.')}</p>
      )}
      {total > 0 && stages.length === 0 && (
        <p className={styles.note} role="status">{tt('matchChooser.nothingFound', 'No match fits that.')}</p>
      )}

      {stages.length > 0 && (
        <div className={styles.list} ref={list}>
          {stages.map((stage) => (
            <div key={stage.stage_id ?? 'all'} className={styles.stage}>
              {stage.label && <h4 className={styles.stageName}>{stage.label}</h4>}
              {stage.rounds.map((round) => (
                <div key={`${round.group_name}|${round.label}|${round.matches[0].match_id}`}>
                  <h5 className={styles.roundName}>{matchWhere({ group_name: round.group_name, round_label: round.label })}</h5>
                  <ul className={styles.rows}>
                    {round.matches.map((m) => (
                      <li key={m.match_id}>
                        <button type="button" aria-pressed={value === m.match_id}
                                className={value === m.match_id ? styles.rowOn : styles.row}
                                onClick={() => onChoose(m)}>
                          <span className={styles.names}>{matchTitle(tt, m)}</span>
                          {scoreLine(tt, m) && <span className={styles.score}>{scoreLine(tt, m)}</span>}
                          <span className={styles.where}>
                            {[matchWhere(m), m.station].filter(Boolean).join(' · ')}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
