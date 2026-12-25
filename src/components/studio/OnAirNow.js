'use client';

// The top of the Production tab: what is on air, and the one link OBS needs.
// It lists nothing itself: `items` is the server's `on_air_now`.

import { useEffect, useState } from 'react';
import { useT } from '@/i18n/LanguageProvider';
import { formatTime } from '@/lib/datetime';
import OnAirPicker from './OnAirPicker';
import MatchDayControls from './MatchDayControls';
import styles from './production.module.css';

/** What the server's clock reads now: it ticks here between answers. */
function Clock({ clock }) {
  const [since, setSince] = useState(0);
  useEffect(() => {
    setSince(0);
    if (!clock?.running) return undefined;
    const started = Date.now();
    const timer = setInterval(() => setSince(Math.floor((Date.now() - started) / 1000)), 500);
    return () => clearInterval(timer);
  }, [clock?.running, clock?.seconds, clock?.server_now]);
  if (!clock || (!clock.running && !clock.seconds)) return null;
  const s = Math.max(0, clock.seconds + (clock.mode === 'down' ? -since : since));
  return (
    <span className={styles.clock}>
      {clock.label ? `${clock.label} ` : ''}
      {String(Math.floor(s / 60)).padStart(2, '0')}:{String(s % 60).padStart(2, '0')}
    </span>
  );
}

export function OnAirNow({
  kind, ownerRef, token, live, items, busy, errors, onTakeOff, onStart, onEnd, onChanged,
}) {
  const tt = useT();
  // Ending is two presses: one slip mid-show blanks every browser source.
  const [ending, setEnding] = useState(false);
  const [clockOpen, setClockOpen] = useState(false);
  const match = kind === 'tournament';
  return (
    <section className={styles.panel} aria-labelledby="on-air-now">
      <div className={styles.row}>
        <h2 className={styles.title} id="on-air-now">
          {items.length > 0 && <span className={styles.dot} aria-hidden="true" />}
          {tt('production.onAirNow', 'On air now')}
        </h2>
        {live && (
          <span className={styles.muted}>
            {tt('production.liveSince', 'Broadcast live since {t}').replace('{t}', formatTime(live.started_at))}
          </span>
        )}
        {live && <Clock clock={live.clock} />}
      </div>

      {items.length > 0 ? (
        <div className={styles.onAirList}>
          {items.map((item) => {
            const key = item.type === 'element' ? item.kind : `u${item.id}`;
            return (
              <div key={key} className={styles.onAirRow}>
                <span className={styles.onAirName}>
                  {item.name}
                  <span className={styles.where}>
                    {' '}{item.where || (item.type === 'overlay' ? tt('production.yourUpload', 'Your upload') : '')}
                  </span>
                  {errors[key] && <span className={styles.error} role="alert"> {errors[key]}</span>}
                </span>
                <button type="button" className={styles.btn} onClick={() => onTakeOff(item)}>
                  {tt('studio.take', 'Take off')}
                </button>
              </div>
            );
          })}
        </div>
      ) : (
        <p className={styles.muted}>{tt('production.nothingOnAir', 'Nothing is on air.')}</p>
      )}

      {!live && (
        <>
          <p className={styles.muted}>
            {match
              ? tt('production.noBroadcast', "Your uploads and pinned links work now. A broadcast adds V-ENT's graphics, the clock, MVP and the choice of match.")
              : tt('production.noBroadcastEvent', "Your uploads work now. A broadcast adds V-ENT's graphics.")}
          </p>
          <div className={styles.row}>
            <button type="button" className={styles.go} disabled={busy} onClick={onStart}>
              {tt('studio.start', 'Start a broadcast')}
            </button>
          </div>
        </>
      )}

      {/* The match the score bar and the versus card show, in words. */}
      {live && match && (
        <OnAirPicker tournamentRef={ownerRef} sessionId={live.id} token={token}
                     setting={live.on_air_setting} onChanged={onChanged} />
      )}

      {live && (
        <div className={styles.row}>
          {match && (
            <button type="button" className={clockOpen ? styles.chipOn : styles.btn}
                    aria-expanded={clockOpen}
                    onClick={() => { if (clockOpen) onChanged(); setClockOpen((v) => !v); }}>
              {tt('matchDay.title', 'Clock and MVP')}
            </button>
          )}
          {ending ? (
            <>
              <span className={styles.muted}>
                {tt('production.endConfirm', "End it? Every V-ENT graphic goes off. Your links stay the same.")}
              </span>
              <button type="button" className={styles.mainOn} disabled={busy}
                      onClick={() => { setEnding(false); onEnd(); }}>
                {tt('studio.end', 'End broadcast')}
              </button>
              <button type="button" className={styles.btn} onClick={() => setEnding(false)}>
                {tt('studio.endKeep', 'Keep going')}
              </button>
            </>
          ) : (
            <button type="button" className={styles.btn} disabled={busy} onClick={() => setEnding(true)}>
              {tt('studio.end', 'End broadcast')}
            </button>
          )}
        </div>
      )}
      {live && match && clockOpen && (
        <MatchDayControls tournamentRef={ownerRef} sessionId={live.id} token={token} />
      )}
    </section>
  );
}

export function ObsCard({ url, copied, onCopy, onOtherLinks }) {
  const tt = useT();
  return (
    <section className={styles.panel} aria-labelledby="add-to-obs">
      <h2 className={styles.title} id="add-to-obs">{tt('production.addToObs', 'Add to OBS once')}</h2>
      <p className={styles.muted}>
        {tt('production.addToObsHint', 'Everything on air, in one link. Add it as a browser source on top of your cameras.')}
      </p>
      {url && <code className={styles.url}>{url}</code>}
      <div className={styles.row}>
        <button type="button" className={styles.go} disabled={!url} onClick={onCopy}>
          {copied ? tt('studio.copied', 'Copied') : tt('production.copyLink', 'Copy link')}
        </button>
        <button type="button" className={styles.btn} onClick={onOtherLinks}>
          {tt('production.otherLinks', 'Other links')}
        </button>
      </div>
    </section>
  );
}
