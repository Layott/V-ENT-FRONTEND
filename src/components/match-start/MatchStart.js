'use client';

// Start a match, and take a wrong press back (inbox 758). The one button for
// it: Match Control, the match room, a station's desk and the floor all draw
// this. The server says what may be pressed (`start`: 'start', 'undo' or null)
// and refuses the rest; whoever draws it has already asked who the viewer is.

import { useState } from 'react';
import { call } from '@/components/venue-shows/VenueShows';
import { useT } from '@/i18n/LanguageProvider';
import { apiMessage } from '@/lib/apiMessage';
import { formatTime } from '@/lib/datetime';
import styles from './match-start.module.css';

/**
 * `path`: where the start is sent, ending in `/start/`; the undo is under it.
 * `name`: says which match it is to somebody who cannot see the row around it.
 * `onDone(data)`: the server's answer. `onRefused()`: something had changed.
 */
export default function MatchStart({ path, token, start, startedAt, name, strong = false, onDone, onRefused }) {
  const tt = useT();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [playing, setPlaying] = useState(null); // the match already on the station

  if (!start && !problem) return null;

  const send = async (to, body) => {
    setBusy(true);
    setProblem('');
    setPlaying(null);
    try {
      const { ok, data } = await call(to, token, body);
      if (ok) await onDone?.(data.data);
      else if (data?.code === 'STATION_BUSY') setPlaying(data.data?.playing || {});
      else {
        setProblem(apiMessage(tt, data, 'match.actionFailed', 'That did not go through.'));
        await onRefused?.();
      }
    } catch {
      setProblem(tt('api.networkProblem', 'The network is not answering. Try again.'));
    } finally {
      setBusy(false);
    }
  };
  const label = words => (name ? `${words}: ${name}` : undefined);
  const startWords = tt('matchStart.start', 'Start match');
  const undoWords = tt('matchStart.undo', 'Undo start');

  return (
    <div className={styles.wrap}>
      {start === 'start' && !playing && (
        <button type="button" className={strong ? styles.strong : styles.quiet} disabled={busy}
                aria-label={label(startWords)} onClick={() => send(path, {})}>
          {startWords}
        </button>
      )}
      {start === 'undo' && (
        <div className={styles.row}>
          {startedAt && <span className={styles.when}>
              {tt('matchStart.since', 'Started {time}').replace('{time}', () => formatTime(startedAt))}
            </span>}
          <button type="button" className={styles.quiet} disabled={busy}
                  aria-label={label(undoWords)} onClick={() => send(`${path}undo/`, {})}>
            {undoWords}
          </button>
        </div>
      )}
      {start === 'start' && playing && (
        <div className={styles.ask} role="alert">
          <p>{tt('matchStart.busy', '{match} is still being played on {station}. Record its result first, or start this one as well.')
            .replace('{match}', () => playing.label || tt('matchStart.another', 'Another match'))
            .replace('{station}', () => playing.station || tt('matchStart.thatStation', 'that station'))}</p>
          <div className={styles.row}>
            <button type="button" className={styles.quiet} disabled={busy} onClick={() => setPlaying(null)}>
              {tt('floor.leaveIt', 'Leave it')}
            </button>
            <button type="button" className={styles.quiet} disabled={busy}
                    onClick={() => send(path, { allow_clash: true })}>
              {tt('matchStart.anyway', 'Start it as well')}
            </button>
          </div>
        </div>
      )}
      {problem && <p className={styles.problem} role="alert">{problem}</p>}
    </div>
  );
}
