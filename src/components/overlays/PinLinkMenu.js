'use client';

// "Link for...": the same overlay link, pinned to what one browser source
// should show (inbox 715). A day of sources was once pinned by typing `?m=223`
// by hand. The pin is written by `pinnedLink`, never by joining strings.

import { useEffect, useId, useRef, useState } from 'react';
import { useT } from '@/i18n/LanguageProvider';
import { pinnedLink } from '@/lib/overlayLinks';
import MatchChooser, { allMatches, matchTitle, matchWhere, useStudioMatches } from '@/components/studio/MatchChooser';
import styles from './pin-link-menu.module.css';

// With `onClose` it is already open and its host owns the button that opened
// it: the grid draws the panel across the row, under the tile.
export default function PinLinkMenu({ url, ownerRef, token, startOpen = false, onClose }) {
  const tt = useT();
  const panelId = useId();
  const [open, setOpen] = useState(startOpen);
  const [kind, setKind] = useState('plain');
  const [station, setStation] = useState(null);
  const [match, setMatch] = useState(null);
  const [copied, setCopied] = useState(false);
  const [byHand, setByHand] = useState(false);
  const wrap = useRef(null);
  const trigger = useRef(null);
  const first = useRef(null);
  const linkBox = useRef(null);
  // Asked for only once the panel is opened, not once per card on the page.
  const { data, problem, reload } = useStudioMatches(open ? ownerRef : null, token);

  const matches = allMatches(data);
  // A drawn knockout with a final and no match for third will never have one.
  const noThird = matches.some((m) => m.is_final) && !matches.some((m) => m.is_third_place);
  const stations = data?.stations || [];

  const pin = {
    plain: {},
    station: station && { station },
    final: { m: 'final' },
    third: { m: 'third' },
    match: match && { m: match.match_id },
  }[kind];
  const link = pin ? pinnedLink(url, pin) : '';

  const close = () => {
    setOpen(false);
    trigger.current?.focus();
    onClose?.();
  };

  // Once per opening. Apart from the listener below, whose `onClose` is a new
  // function on every redraw of the console: together, they took the focus back
  // from whoever was typing, every few seconds.
  useEffect(() => { if (open) first.current?.focus(); }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    // A press elsewhere closes it, and leaves focus where that press put it.
    // Hosted, the host closes it: a press on its button must not close twice.
    if (onClose) return undefined;
    const away = (e) => { if (wrap.current && !wrap.current.contains(e.target)) setOpen(false); };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open, onClose]);

  useEffect(() => { setCopied(false); setByHand(false); }, [link]);
  useEffect(() => {
    if (!copied) return undefined;
    const timer = setTimeout(() => setCopied(false), 2500);
    return () => clearTimeout(timer);
  }, [copied]);

  const copy = async () => {
    setByHand(false);
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      // The browser refused the clipboard: select the link and say how.
      const node = linkBox.current;
      if (node) {
        const range = document.createRange();
        range.selectNodeContents(node);
        window.getSelection().removeAllRanges();
        window.getSelection().addRange(range);
      }
      setByHand(true);
    }
  };

  const choices = [
    { id: 'plain', label: tt('pinLink.onAir', 'What is on air') },
    { id: 'station', label: tt('pinLink.station', 'A station') },
    { id: 'final', label: tt('pinLink.final', 'The final') },
    !noThird && { id: 'third', label: tt('pinLink.third', 'The third place match') },
    { id: 'match', label: tt('pinLink.oneMatch', 'One match') },
  ].filter(Boolean);

  const chip = (on) => (on ? styles.chipOn : styles.chip);

  return (
    <div className={styles.wrap} ref={wrap}
         onKeyDown={(e) => { if (open && e.key === 'Escape') { e.stopPropagation(); close(); } }}>
      {!onClose && (
        <button type="button" ref={trigger} className={chip(open)} aria-expanded={open}
                aria-controls={open ? panelId : undefined}
                onClick={() => setOpen((v) => !v)}>
          {tt('pinLink.open', 'Link for...')}
        </button>
      )}
      {open && (
        <div className={styles.panel} id={panelId} role="group" aria-labelledby={`${panelId}-q`}>
          <p className={styles.question} id={`${panelId}-q`}>
            {tt('pinLink.question', 'What should this link show?')}
          </p>
          <div className={styles.chips}>
            {choices.map((c, i) => (
              <button key={c.id} type="button" ref={i === 0 ? first : undefined}
                      className={chip(kind === c.id)} aria-pressed={kind === c.id}
                      onClick={() => setKind(c.id)}>
                {c.label}
              </button>
            ))}
          </div>

          {kind === 'station' && (
            stations.length > 0 ? (
              <div className={styles.chips} role="group" aria-label={tt('pinLink.station', 'A station')}>
                {stations.map((s) => (
                  <button key={s.slug} type="button" className={chip(station === s.slug)}
                          aria-pressed={station === s.slug} onClick={() => setStation(s.slug)}>
                    {s.name}
                  </button>
                ))}
              </div>
            ) : problem && !data ? (
              <>
                <p className={styles.note} role="alert">{problem}</p>
                <div className={styles.actions}>
                  <button type="button" className={styles.chip} onClick={reload}>
                    {tt('matchChooser.retry', 'Try again')}
                  </button>
                </div>
              </>
            ) : (
              <p className={styles.note} role="status">
                {data
                  ? tt('onAir.noStations', 'No stations yet. Stations are made in Match Control.')
                  : tt('matchChooser.loading', 'Loading matches')}
              </p>
            )
          )}
          {kind === 'match' && (
            <>
              <MatchChooser ownerRef={ownerRef} token={token} value={match?.match_id}
                            onChoose={setMatch} />
              {match && (
                <p className={styles.note} role="status">
                  {[matchWhere(match), matchTitle(tt, match)].filter(Boolean).join(', ')}
                </p>
              )}
            </>
          )}

          {link ? (
            <code className={styles.url} ref={linkBox}>{link}</code>
          ) : (
            <p className={styles.note}>
              {kind === 'station'
                ? tt('pinLink.pickStation', 'Pick a station to get its link.')
                : tt('pinLink.pickMatch', 'Pick a match to get its link.')}
            </p>
          )}
          {byHand && (
            <p className={styles.note} role="status">
              {tt('pinLink.copyByHand', 'Your browser did not let V-ENT copy it. The link is selected: press Ctrl+C, or Cmd+C on a Mac, or hold it and choose Copy on a phone.')}
            </p>
          )}
          <div className={styles.actions}>
            {link && (
              <button type="button" className={styles.copy} onClick={copy}>
                {copied ? tt('pinLink.copied', 'Copied') : tt('pinLink.copy', 'Copy link')}
              </button>
            )}
            <button type="button" className={styles.chip} onClick={close}>
              {tt('pinLink.close', 'Close')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
