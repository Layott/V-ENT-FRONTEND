'use client';

// The Standings tab of a tournament that runs in stages, or in Swiss rounds
// (inbox 720, N23, K106): one table per stage a table decides, each worked out
// from that stage's own matches, the same rows the bracket reads. Where the
// bracket has no table to give, `fallback` draws the tournament's own.

import { useCallback, useEffect, useState } from 'react';
import { useT } from '@/i18n/LanguageProvider';
import { API, ventFetch } from '@/components/tournament-lib/tournamentApi';
import { StandingsTable } from '@/components/view-tournament/bracket-visualizer/BracketVisualizer';
import { stageName } from '@/lib/formatLabel';
import { formatOf } from '@/lib/playerState';
import { useAutoRefresh } from '@/lib/useLiveData';
import styles from './standings.module.css';

export const TABLE_STAGES = new Set(['round_robin', 'swiss', 'swiss_system', 'league', 'league_phase',
  'aggregate_2v2', 'ladder']);

export default function StageTables({ tournamentRef, fallback = null }) {
  const tt = useT();
  const [tables, setTables] = useState(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async ({ quiet = false } = {}) => {
    if (!quiet) setFailed(false);
    try {
      const url = API.TOURNAMENT.BRACKETS(tournamentRef);
      const first = await ventFetch(url);
      const stages = (first?.stages || []).filter(s => TABLE_STAGES.has(formatOf(s.format)));
      const list = await Promise.all(stages.map(async stage => {
        const data = stage.id === first.stage_id ? first : await ventFetch(`${url}?stage=${stage.id}`);
        return { stage, rows: data?.standings || [], format: stage.format };
      }));
      setTables(list.filter(t => t.rows.length));
    } catch {
      if (!quiet) setFailed(true);
    }
  }, [tournamentRef]);

  useEffect(() => { load(); }, [load]);
  useAutoRefresh(() => load({ quiet: true }));

  if (failed) {
    return (
      <div className={styles.state} role="alert">
        <p>{tt('table.failed', 'Could not load the table.')}</p>
        <button type="button" className={styles.toggleOff} onClick={() => load()}>
          {tt('common.tryAgain', 'Try again')}
        </button>
      </div>
    );
  }
  if (!tables) return <p className={styles.state}>{tt('ui.loading', 'Loading…')}</p>;
  if (!tables.length) {
    return fallback || (
      <p className={styles.state}>{tt('table.empty', 'Nothing played yet. The table fills in as results are recorded.')}</p>
    );
  }
  return (
    <div className={styles.wrap}>
      {tables.map(({ stage, rows, format }) => {
        const groups = [...new Set(rows.map(r => r.group).filter(Boolean))].sort((a, b) => a - b);
        return (
          <section key={stage.id} className={styles.block}>
            <h3 className={styles.blockTitle}>{stageName(tt, stage.label, format)}</h3>
            {(groups.length ? groups : [null]).map(group => (
              <div key={group || 'all'}>
                {group && <p className={styles.blockSub}>
                  {tt('bracket.groupN', 'Group {g}').replace('{g}', String.fromCharCode(64 + Number(group)))}
                </p>}
                <StandingsTable rows={group ? rows.filter(r => r.group === group) : rows}
                                format={format} tt={tt} settled={stage.status === 'complete'} />
              </div>
            ))}
          </section>
        );
      })}
    </div>
  );
}
