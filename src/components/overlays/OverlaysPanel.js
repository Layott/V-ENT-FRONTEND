'use client';

// Uploading a stream overlay, and the URL that goes into OBS.
//
// CEO, 29 August 2026: "if users can upload html files, we should be able to
// get links to paste inside obs or vmix or any streaming software of choice",
// and "the prompt will be on the production page and should cover everything
// needed by the platform for the html that will be generated to work and to
// also keep the original design."
//
// And on 2 September: "pick from existing stream element templates for
// tournaments and events". So this panel serves both, from one component.
// A second copy for events would have drifted from this one inside a week,
// which is the whole of the one-model rule in miniature.
//
// The prompt is NOT written out here. It used to be, and the backend then
// grew its own copy with different field names, which is exactly the fault
// this feature cannot survive: a prompt that promises names the feed does not
// send produces an overlay that fills with blanks on air and reports nothing.
// One list, on the server, next to the feed that has to satisfy it.

import { apiMessage } from '@/lib/apiMessage';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useT } from '@/i18n/LanguageProvider';
import OverlayPreview from '@/components/studio/OverlayPreview';
import TextLayerEditor from '@/components/studio/TextLayerEditor';
import DesignBinder from './DesignBinder';
import styles from './overlays-panel.module.css';

const API = process.env.NEXT_PUBLIC_API_URL;

//: How often a preview plays its load-in again. Long enough to watch an entry
//: animation finish and read the graphic, short enough that somebody who just
//: changed a picture sees it without wondering whether it worked.
const PREVIEW_REPLAY_MS = 10000;


//: The nine places, in the CEO's own words for them. The VALUES come from the
//: server so this keeps no list of its own; these are only the labels, and a
//: place the server adds later shows as its raw name rather than vanishing.
const PLACE = {
  as_designed: { key: 'overlay.placeAsDesigned', fallback: 'Where it was designed' },
  top_left: { key: 'overlay.placeTopLeft', fallback: 'Top left' },
  top_centre: { key: 'overlay.placeTopCentre', fallback: 'Top centre' },
  top_right: { key: 'overlay.placeTopRight', fallback: 'Top right' },
  middle_left: { key: 'overlay.placeMiddleLeft', fallback: 'Middle left' },
  centre: { key: 'overlay.placeCentre', fallback: 'Centre' },
  middle_right: { key: 'overlay.placeMiddleRight', fallback: 'Middle right' },
  bottom_left: { key: 'overlay.placeBottomLeft', fallback: 'Bottom left' },
  bottom_centre: { key: 'overlay.placeBottomCentre', fallback: 'Bottom centre' },
  bottom_right: { key: 'overlay.placeBottomRight', fallback: 'Bottom right' },
};

// Notes whose sentence never changes, so the screen can translate them by code.
// The others carry the file's own names in the sentence and are shown as sent.
const NOTE_KEYS = new Set(['not_driven', 'stage_size', 'loops_forever']);

export default function OverlaysPanel({ kind = 'tournament', ownerRef, token, showToast }) {
  const tt = useT();
  const [rows, setRows] = useState([]);
  const [prompt, setPrompt] = useState('');
  const [fieldHelp, setFieldHelp] = useState([]);
  const [repeatHelp, setRepeatHelp] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState('');

  // How many times the previews have replayed.
  //
  // CEO, 3 September 2026: "THE PREVIEW SHOULD BE REPLAYING IN A LOOP AND ONCE
  // SOMETHING IS EDITED THE PREVIEW UPDATES WITH IT AND CONTINUES PREVIEWING IN
  // A LOOP. IT SHOULD SHOW HOW IT'LL LOAD ON THE LIVE."
  //
  // The overlay polls the feed by itself, so its NUMBERS were already live in
  // the preview. What that does not show is the thing an operator actually
  // wants to judge: how it arrives. A browser source loads the page once and
  // the entry animation plays once, so the only way to see the load-in again
  // is to load it again. Bumping this remounts every frame, which is a real
  // page load and therefore a real rehearsal.
  const [replay, setReplay] = useState(0);
  const [showPrompt, setShowPrompt] = useState(false);
  const [showFields, setShowFields] = useState(false);
  // Which row is one press from losing its URL, and how. Remove and New
  // URL both retire the address sitting in somebody's OBS scene, and each
  // was a single press (walk, 18 September 2026).
  const [confirming, setConfirming] = useState(null);
  // Which rows have their settings open, and whether the templates are. A row
  // is a thumbnail and a line; everything else opens on request.
  const [openRows, setOpenRows] = useState({});
  const [showTemplates, setShowTemplates] = useState(false);
  const picker = useRef(null);

  const base = `${API}/${kind}/${ownerRef}/overlays/`;

  const load = useCallback(async () => {
    if (!ownerRef || !token) return;
    try {
      const res = await fetch(`${API}/${kind}/${ownerRef}/overlays/`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json().catch(() => ({}));
      if (data?.status === 'success') {
        setRows(data.data?.overlays || []);
        setPrompt(data.data?.prompt || '');
        setFieldHelp(data.data?.field_help || []);
        setRepeatHelp(data.data?.repeat_help || []);
        setTemplates(data.data?.templates || []);
      } else {
        setError(apiMessage(tt, data, 'overlay.loadFailed', 'Could not load your overlays.'));
      }
    } catch {
      setError(tt('overlay.loadFailed', 'Could not load your overlays.'));
    } finally {
      // Always, so a failure shows the message instead of spinning for ever.
      setLoading(false);
    }
  }, [kind, ownerRef, token, tt]);

  useEffect(() => { load(); }, [load]);

  // The loop. Paused while the tab is in the background, because a stack of
  // overlays reloading behind a tab nobody is looking at is a laptop fan and
  // an organiser's data allowance.
  useEffect(() => {
    const id = setInterval(() => {
      if (!document.hidden) setReplay((n) => n + 1);
    }, PREVIEW_REPLAY_MS);
    return () => clearInterval(id);
  }, []);

  // "once something is edited the preview updates with it": an upload, a
  // re-upload or a removal changes this list, and the previews start again
  // from the new file rather than waiting out the rest of the cycle.
  useEffect(() => {
    setReplay((n) => n + 1);
  }, [rows.map((r) => `${r.id}:${r.url}`).join('|')]); // eslint-disable-line react-hooks/exhaustive-deps

  const upload = async (file) => {
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      const body = new FormData();
      body.append('file', file);
      body.append('name', file.name);
      const res = await fetch(base, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body,
      });
      const data = await res.json().catch(() => ({}));
      if (data?.status !== 'success') {
        setError(apiMessage(tt, data, 'overlay.failed', 'That did not upload.'));
        return;
      }
      // Its notes arrive with the listing, on this file's own card.
      showToast?.(tt('overlay.uploaded', 'Overlay uploaded.'));
      await load();
    } catch {
      setError(tt('overlay.failed', 'That did not upload.'));
    } finally {
      setBusy(false);
      if (picker.current) picker.current.value = '';
    }
  };

  const copy = async (text, mark) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(mark);
      setTimeout(() => setCopied(''), 2000);
    } catch {
      setError(tt('overlay.copyFailed', 'Could not copy. Select it and copy by hand.'));
    }
  };

  const act = async (id, what) => {
    setConfirming(null);
    setBusy(true);
    try {
      await fetch(`${base}${id}/${what === 'rotate' ? 'rotate/' : ''}`, {
        method: what === 'rotate' ? 'POST' : 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      await load();
    } finally {
      setBusy(false);
    }
  };

  // Where an uploaded file sits on the frame.
  //
  // CEO, 4 September 2026: "should be able to change position even for the
  // overlays you upload". The same nine places and the same nudge a V-ENT
  // graphic uses, because they are the same list on the server.
  //
  // `as_designed` is the default and it means untouched: the file is served
  // byte for byte as it was uploaded and the runtime never measures it. An
  // overlay already pasted into a machine at a venue must not move because
  // this control appeared.
  const sit = async (row, patch) => {
    setBusy(true);
    setError('');
    try {
      const res = await fetch(`${base}${row.id}/`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          options: { ...(row.presentation || {}), ...patch },
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || body.status !== 'success') {
        setError(apiMessage(tt, body, 'api.failed', 'Failed.'));
        return;
      }
      await load();
    } finally {
      setBusy(false);
    }
  };

  const startFrom = async (key) => {
    setBusy(true);
    setError('');
    try {
      const res = await fetch(base, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ template: key }),
      });
      const data = await res.json().catch(() => ({}));
      if (data?.status !== 'success') {
        setError(apiMessage(tt, data, 'overlay.templateFailed', 'That template did not load.'));
        return;
      }
      showToast?.(tt('overlay.templateAdded', 'Added. Copy its URL into OBS.'));
      await load();
    } catch {
      setError(tt('overlay.templateFailed', 'That template did not load.'));
    } finally {
      setBusy(false);
    }
  };

  const binding = {
    marked: kind === 'event'
      ? tt('overlay.bindingMarkedEvent', 'Follows the event')
      : tt('overlay.bindingMarked', 'Follows the tournament'),
    scripted: tt('overlay.bindingScripted', 'Draws itself from the data'),
    none: tt('overlay.bindingNone', 'Nothing on it will change'),
  };

  const hint = kind === 'event'
    ? tt('overlay.hintEvent',
      'Upload an HTML overlay and you get a URL. Paste it into OBS or vMix as a browser source and it fills itself from this event while you stream: what is on now, what is next, the door count and your sponsors.')
    : tt('overlay.hint',
      'Upload an HTML overlay and you get a URL. Paste it into OBS or vMix as a browser source and it fills itself from this tournament while you stream. Add ?t=TAG to point one at a particular team.');

  return (
    <div className={styles.panel}>
      <h3 className={styles.title}>{tt('overlay.title', 'Stream overlays')}</h3>
      <p className={styles.hint}>{hint}</p>

      <div className={styles.actions}>
        <input
          ref={picker}
          className={styles.file}
          type="file"
          accept=".html,.htm"
          aria-label={tt('overlay.choose', 'Choose an HTML file')}
          onChange={(e) => upload(e.target.files?.[0])}
          disabled={busy}
        />
        <button
          type="button"
          className={styles.ghost}
          onClick={() => setShowPrompt((was) => !was)}
        >
          {showPrompt
            ? tt('overlay.hidePrompt', 'Hide the prompt')
            : tt('overlay.showPrompt', 'Get the prompt')}
        </button>
        <button
          type="button"
          className={styles.ghost}
          onClick={() => setShowFields((was) => !was)}
        >
          {showFields
            ? tt('overlay.hideFields', 'Hide the names')
            : tt('overlay.showFields', 'What it can show')}
        </button>
      </div>

      {error && <p className={styles.error} role="alert">{error}</p>}

      {showPrompt && (
        <div className={styles.promptBox}>
          <p className={styles.promptIntro}>
            {tt('overlay.promptIntro',
              'Paste this into any AI assistant together with your design file. It says everything the platform needs and tells the assistant to leave your design alone.')}
          </p>
          <textarea className={styles.prompt} readOnly rows={16} value={prompt} />
          <button
            type="button"
            className={styles.copy}
            onClick={() => copy(prompt, 'prompt')}
            disabled={!prompt}
          >
            {copied === 'prompt'
              ? tt('overlay.copied', 'Copied')
              : tt('overlay.copyPrompt', 'Copy the prompt')}
          </button>
        </div>
      )}

      {showFields && (
        <div className={styles.fieldBox}>
          <p className={styles.promptIntro}>
            {tt('overlay.fieldsIntro',
              'These are the only names the runtime fills. Anything else stays exactly as you drew it.')}
          </p>
          <div className={styles.fieldRows}>
            {fieldHelp.map((f) => (
              <div key={f.name} className={styles.fieldRow}>
                <code className={styles.fieldName}>{f.name}</code>
                <span className={styles.fieldDetail}>{f.detail}</span>
              </div>
            ))}
          </div>
          {repeatHelp.length > 0 && (
            <>
              <h5 className={styles.subTitle}>
                {tt('overlay.repeats', 'Lists you can repeat a row over')}
              </h5>
              <div className={styles.fieldRows}>
                {repeatHelp.map((r) => (
                  <div key={r.name} className={styles.fieldRow}>
                    <code className={styles.fieldName}>{r.name}</code>
                    <span className={styles.fieldDetail}>
                      {r.detail}
                      {' '}
                      <span className={styles.muted}>({r.fields.join(', ')})</span>
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {templates.length > 0 && (
        <>
          <div className={styles.rowTop}>
            <h4 className={styles.subTitle}>
              {tt('overlay.templates', 'Start from one of ours')}
            </h4>
            <button type="button" className={showTemplates ? styles.chipOn : styles.ghostSmall}
                    aria-expanded={showTemplates} onClick={() => setShowTemplates((v) => !v)}>
              {showTemplates ? tt('overlay.hideTemplates', 'Hide') : tt('overlay.showTemplates', 'Show')}
            </button>
          </div>
          {showTemplates && <div className={styles.templates}>
            {templates.map((t) => (
              <button
                key={t.key}
                type="button"
                className={styles.template}
                disabled={busy}
                onClick={() => startFrom(t.key)}
              >
                {/* The server sends its words in English; each template reads in the
                    reader's language by its key, the server's text the fallback
                    (walk, 17 October 2026). */}
                <span className={styles.templateName}>{tt(`overlay.tpl.${kind}.${t.key}.name`, t.name)}</span>
                <span className={styles.templateDetail}>{tt(`overlay.tpl.${kind}.${t.key}.detail`, t.detail)}</span>
              </button>
            ))}
          </div>}
        </>
      )}

      <h4 className={styles.subTitle}>{tt('overlay.yours', 'Your overlays')}</h4>
      {loading
        ? <p className={styles.muted}>{tt('overlay.loading', 'Loading your overlays.')}</p>
        : rows.length === 0
          ? <p className={styles.muted}>{tt('overlay.none', 'Nothing uploaded yet.')}</p>
          : <div className={styles.rows}>
              {rows.map((row) => (
                <div key={row.id} className={styles.row}>
                  <div className={styles.rowHead}>
                    <div className={styles.rowThumb}>
                      <OverlayPreview url={row.url} title={row.name} replay={replay} slotGroup="uploaded-overlays" maxLive={4} slotId={String(row.id)} />
                    </div>
                    <div className={styles.rowInfo}>
                      <div className={styles.rowTop}>
                        <span className={styles.name}>{row.name}</span>
                        <span className={`${styles.binding} ${styles[`binding_${row.binding}`] || ''}`}>
                          {binding[row.binding] || row.binding}
                        </span>
                      </div>
                      {row.bound_to && (
                        <p className={styles.boundTo}>
                          {row.bound_to_kind === 'event'
                            ? tt('overlay.boundToEvent', 'Bound to the event')
                            : tt('overlay.boundToTournament', 'Bound to the tournament')}
                          {': '}
                          <strong>{row.bound_to}</strong>
                        </p>
                      )}
                      <div className={styles.rowActions}>
                        <button type="button" className={styles.copySmall}
                                onClick={() => copy(row.url, row.id)}>
                          {copied === row.id
                            ? tt('overlay.copied', 'Copied')
                            : tt('overlay.copyUrl', 'Copy the URL')}
                        </button>
                        <button type="button"
                                className={openRows[row.id] ? styles.chipOn : styles.ghostSmall}
                                aria-expanded={!!openRows[row.id]}
                                onClick={() => setOpenRows((o) => ({ ...o, [row.id]: !o[row.id] }))}>
                          {openRows[row.id]
                            ? tt('overlay.lessSettings', 'Hide settings')
                            : tt('overlay.moreSettings', 'Settings')}
                        </button>
                      </div>
                    </div>
                  </div>
                  {row.notes?.length > 0 && (
                    <div className={styles.notes}>
                      {row.notes.map((n, i) => (
                        <p key={`${n.code}-${i}`}
                           className={n.level === 'warning' ? styles.warning : styles.note}>
                          {NOTE_KEYS.has(n.code)
                            ? tt(`overlay.note.${n.code}`, n.text)
                            : n.text}
                        </p>
                      ))}
                    </div>
                  )}
                  {openRows[row.id] && (
                  <div className={styles.rowMore}>
                  {row.bound_fields?.length > 0 && (
                    <p className={styles.boundFields}>
                      {tt('overlay.fills', 'Fills')}
                      {': '}
                      {row.bound_fields.join(', ')}
                    </p>
                  )}
                  <code className={styles.url}>{row.url}</code>
                  <div className={styles.rowActions}>
                    {confirming?.id === row.id
                      ? <>
                          <button type="button" className={styles.copySmall} disabled={busy}
                                  onClick={() => act(row.id, confirming.what)}>
                            {confirming.what === 'rotate'
                              ? tt('overlay.rotateConfirm', 'New URL? The old one stops working.')
                              : tt('overlay.removeConfirm', 'Remove it? Its URL stops working.')}
                          </button>
                          <button type="button" className={styles.ghostSmall}
                                  onClick={() => setConfirming(null)}>
                            {tt('overlay.keep', 'Keep it')}
                          </button>
                        </>
                      : <>
                          <button type="button" className={styles.ghostSmall} disabled={busy}
                                  onClick={() => setConfirming({ id: row.id, what: 'rotate' })}>
                            {tt('overlay.rotate', 'New URL')}
                          </button>
                          <button type="button" className={styles.ghostSmall} disabled={busy}
                                  onClick={() => setConfirming({ id: row.id, what: 'delete' })}>
                            {tt('overlay.remove', 'Remove')}
                          </button>
                        </>}
                  </div>
                  {/* Where it sits on the frame. Only the places, and only
                      the nudge once it has been moved: a nudge on a file
                      sitting where its designer put it does nothing, and a
                      control that does nothing is worse than none. */}
                  <div className={styles.sits}>
                    <label className={styles.sitField}>
                      <span className={styles.sitLabel}>{tt('overlay.sits', 'Sits')}</span>
                      <select className={styles.select}
                              value={row.presentation?.position || 'as_designed'}
                              disabled={busy}
                              onChange={(e) => sit(row, { position: e.target.value })}>
                        {(row.presentation_options?.positions || []).map((value) => (
                          <option key={value} value={value}>
                            {PLACE[value] ? tt(PLACE[value].key, PLACE[value].fallback) : value}
                          </option>
                        ))}
                      </select>
                    </label>
                    {row.presentation?.position
                      && row.presentation.position !== 'as_designed' && (
                      <label className={styles.sitField}>
                        <span className={styles.sitLabel}>
                          {tt('overlay.nudge', 'Nudge, in pixels')}
                        </span>
                        <span className={styles.nudge}>
                          <input className={styles.nudgeInput} inputMode="numeric"
                                 aria-label={tt('overlay.nudgeX', 'Across')}
                                 defaultValue={row.presentation?.offset_x ?? 0}
                                 onBlur={(e) => sit(row, { offset_x: Number(e.target.value) || 0 })} />
                          <input className={styles.nudgeInput} inputMode="numeric"
                                 aria-label={tt('overlay.nudgeY', 'Down')}
                                 defaultValue={row.presentation?.offset_y ?? 0}
                                 onBlur={(e) => sit(row, { offset_y: Number(e.target.value) || 0 })} />
                        </span>
                      </label>
                    )}
                  </div>

                  {/* Words on top of a file somebody designed themselves. The
                      same control the studio graphics use: an uploaded overlay
                      and a built in one differ only in the address a layer is
                      saved to, and building this for one of them and not the
                      other is the fault the parity checker exists for. A file
                      with no layers has nothing injected into it at all. */}
                  <TextLayerEditor ownerKind={kind} ownerRef={ownerRef}
                                   overlayId={row.id} />

                  {/* Element by element wiring to the tournament, and the
                      design's own animation run from here (B9). */}
                  {kind === 'tournament' && token && (
                    <DesignBinder ownerRef={ownerRef} overlayId={row.id} token={token}
                                  url={row.url} scripted={row.binding === 'scripted'} onSaved={() => setReplay((n) => n + 1)} />
                  )}
                  </div>
                  )}
                </div>
              ))}
            </div>}
    </div>
  );
}
