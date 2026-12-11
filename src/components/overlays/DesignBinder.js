'use client';

// Wiring a designer's file to the tournament, element by element, and running
// its animation from the panel (build list B9, inbox 608-9 and 608-10).
//
// Layo: "decide where first goes, where mvp goes, where the image of the player
// goes, control the animation". The server reads the uploaded file and lists
// what in it can carry data: each text (with what it says now, so the organiser
// can recognise it), each picture, and each block that repeats (a leaderboard's
// rows). Each is pointed at a field; a repeating block at a list, and the parts
// of its first row at fields of each row. Nothing is written into the file.

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useT } from '@/i18n/LanguageProvider';
import { apiMessage } from '@/lib/apiMessage';
import styles from '@/components/studio/on-air-picker.module.css';
import own from './design-binder.module.css';

const API = process.env.NEXT_PUBLIC_API_URL;

const KIND_OF_FIELD = { text: 'text', src: 'picture', repeat: 'list' };

// The server groups its fields in English; each group reads in the reader's
// language by its key, the server's own word the fallback.
const GROUP_TEXT = {
  'Match on air': ['design.group.onAir', 'Match on air'],
  'Up next': ['design.group.upNext', 'Up next'],
  'Tournament': ['design.group.tournament', 'Tournament'],
  'Clock': ['design.group.clock', 'Clock'],
  'Champion and MVP': ['design.group.champion', 'Champion and MVP'],
  'Final places': ['design.group.places', 'Final places'],
  'Lists and tables': ['design.group.lists', 'Lists and tables'],
};

export default function DesignBinder({ ownerRef, overlayId, token, url = '', onSaved, scripted = false }) {
  const tt = useT();
  const [open, setOpen] = useState(false);
  const [elements, setElements] = useState([]);
  const [fields, setFields] = useState([]);
  const [rowFields, setRowFields] = useState({});
  const [wiring, setWiring] = useState({});
  const [animation, setAnimation] = useState(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [said, setSaid] = useState('');
  // A scripted overlay draws itself; wiring a piece of it is the exception.
  const [override, setOverride] = useState(false);
  // Bumped each time the server confirms a save, so the preview reloads the
  // saved page from the address with a new version on it.
  const [savedVersion, setSavedVersion] = useState(0);
  const [scale, setScale] = useState(0.3);
  const saving = useRef(false);
  const stage = useRef(null);
  const frame = useRef(null);

  const base = `${API}/tournament/${ownerRef}/overlays/${overlayId}`;
  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

  const load = useCallback(async () => {
    setBusy(true);
    setProblem('');
    try {
      const res = await fetch(`${base}/elements/`, { headers: { Authorization: `Bearer ${token}` } });
      const body = await res.json();
      if (!res.ok || body.status !== 'success') {
        setProblem(apiMessage(tt, body, 'design.couldNotRead', 'The file could not be read.'));
        return;
      }
      const d = body.data;
      setElements(d.elements || []);
      setFields(d.fields || []);
      setRowFields(d.row_fields || {});
      setAnimation(d.animation || null);
      const now = {};
      (d.bindings || []).forEach(b => {
        now[b.selector] = {
          field: b.field, delay: b.delay_ms || 0,
          rows: Object.fromEntries((b.row_fields || []).map(r => [r.selector, r.field])),
          rowLook: Object.fromEntries((b.row_fields || []).map(r => [r.selector, { fit: r.fit || '', position: r.position || '' }])),
          fit: b.fit || '',
          position: b.position || '',
          limit: b.limit,
        };
      });
      setWiring(now);
    } catch {
      setProblem(tt('api.networkProblem', 'The network is not answering. Try again.'));
    } finally {
      setBusy(false);
    }
  }, [base, token, tt]);

  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (next) load();
  };

  const setOne = (selector, patch) => setWiring(w => ({ ...w, [selector]: { ...(w[selector] || {}), ...patch } }));

  // The wiring as the server and the preview both read it. One builder, so
  // what is previewed is exactly what is saved.
  const bindings = useMemo(() => elements
    .filter(e => wiring[e.selector]?.field)
    .map(e => {
      const w = wiring[e.selector];
      const b = { selector: e.selector, kind: e.kind, field: w.field, delay_ms: Number(w.delay || 0) };
      if (e.kind === 'src') {
        if (w.fit) b.fit = w.fit;
        if (w.position) b.position = w.position;
      }
      if (e.kind === 'repeat') {
        b.limit = Number(w.limit || e.rows || 1);
        b.row_fields = (e.row_fields || [])
          .filter(r => w.rows?.[r.selector])
          .map(r => {
            const look = w.rowLook?.[r.selector] || {};
            const sub = { selector: r.selector, kind: r.kind, field: w.rows[r.selector] };
            if (r.kind === 'src') {
              if (look.fit) sub.fit = look.fit;
              if (look.position) sub.position = look.position;
            }
            return sub;
          });
      }
      return b;
    }), [elements, wiring]);

  // Every change goes into the preview at once, unsaved. The overlay page
  // listens for this while it sits in a frame.
  const pushToPreview = useCallback(() => {
    const target = frame.current?.contentWindow;
    if (target) target.postMessage({ type: 'vent-bindings', bindings }, '*');
  }, [bindings]);

  useEffect(() => { if (open) pushToPreview(); }, [open, pushToPreview]);

  // The page tells us when it has started, so a reload (after a save, or the
  // frame's first load) is given the current wiring straight away.
  useEffect(() => {
    if (!open) return undefined;
    const onMessage = (event) => {
      if (event.source === frame.current?.contentWindow && event.data?.type === 'vent-bindings-ready') pushToPreview();
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [open, pushToPreview]);

  // The 1920 wide page scaled to whatever width the box has.
  useEffect(() => {
    if (!open || !stage.current) return undefined;
    const node = stage.current;
    const measure = () => setScale(Math.max(0.1, node.clientWidth / 1920));
    measure();
    const watcher = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    if (watcher) watcher.observe(node);
    return () => { if (watcher) watcher.disconnect(); };
  }, [open]);

  const save = async () => {
    // One save at a time: a second press while one is on its way does nothing,
    // rather than racing it.
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setProblem('');
    setSaid('');
    try {
      const res = await fetch(`${base}/bindings/`, { method: 'POST', headers, body: JSON.stringify({ bindings }) });
      const body = await res.json();
      if (!res.ok || body.status !== 'success') {
        setProblem(apiMessage(tt, body, 'design.couldNotSave', 'That wiring did not save.'));
        return;
      }
      setSaid(tt('design.saved', 'Saved. The design fills from the tournament now.'));
      setSavedVersion(v => v + 1);
      if (onSaved) onSaved();
    } catch {
      setProblem(tt('api.networkProblem', 'The network is not answering. Try again.'));
    } finally {
      saving.current = false;
      setBusy(false);
    }
  };

  const run = async (body) => {
    setBusy(true);
    setProblem('');
    try {
      const res = await fetch(`${base}/animation/`, { method: 'POST', headers, body: JSON.stringify(body) });
      const data = await res.json();
      if (!res.ok || data.status !== 'success') {
        setProblem(apiMessage(tt, data, 'design.couldNotSave', 'That wiring did not save.'));
        return;
      }
      setAnimation(data.data.animation);
    } catch {
      setProblem(tt('api.networkProblem', 'The network is not answering. Try again.'));
    } finally {
      setBusy(false);
    }
  };

  const fieldsFor = (kind) => fields.filter(f => f.kind === KIND_OF_FIELD[kind]);
  const describe = (e) => (e.kind === 'repeat'
    ? tt('design.repeatSample', 'A block that repeats ({rows})').replace('{rows}', e.sample)
    : e.kind === 'src'
      ? tt('design.pictureSample', 'A picture ({tag})').replace('{tag}', e.tag)
      : `"${e.sample}"`);

  // The fields of one kind, grouped the way the server grouped them, in the
  // order the groups first appear.
  const groupedFor = (kind) => {
    const groups = [];
    fieldsFor(kind).forEach(f => {
      let g = groups.find(x => x.name === (f.group || ''));
      if (!g) { g = { name: f.group || '', items: [] }; groups.push(g); }
      g.items.push(f);
    });
    return groups;
  };
  const options = (kind) => groupedFor(kind).map(g => (
    <optgroup key={g.name} label={GROUP_TEXT[g.name] ? tt(GROUP_TEXT[g.name][0], GROUP_TEXT[g.name][1]) : g.name}>
      {g.items.map(f => <option key={f.key} value={f.key}>{f.label}</option>)}
    </optgroup>
  ));

  const lookControls = (value, onChange) => (
    <>
      <label className={styles.field}>
        <span className={styles.label}>{tt('design.fit', 'Picture fit')}</span>
        <select className={styles.select} value={value.fit || ''} disabled={busy}
                onChange={ev => onChange({ fit: ev.target.value })}>
          <option value="">{tt('design.asDesignedShort', 'As designed')}</option>
          <option value="cover">{tt('design.fitCover', 'Fill the box (crop the edges)')}</option>
          <option value="contain">{tt('design.fitContain', 'Show all of it')}</option>
        </select>
      </label>
      <label className={styles.field}>
        <span className={styles.label}>{tt('design.position', 'Picture position')}</span>
        <select className={styles.select} value={value.position || ''} disabled={busy}
                onChange={ev => onChange({ position: ev.target.value })}>
          <option value="">{tt('design.asDesignedShort', 'As designed')}</option>
          <option value="center">{tt('design.posCenter', 'Centre')}</option>
          <option value="top">{tt('design.posTop', 'Top (faces stay in frame)')}</option>
        </select>
      </label>
    </>
  );

  const previewSrc = url ? `${url}${url.includes('?') ? '&' : '?'}vent_wv=${savedVersion}` : '';

  return (
    <section className={styles.picker}>
      <div className={own.head}>
        <h4 className={styles.title}>{tt('design.title', 'Connect to the tournament')}</h4>
        <button type="button" className={styles.chip} aria-expanded={open} onClick={toggle}>
          {open ? tt('design.close', 'Close') : tt('design.open', 'Connect to data')}
        </button>
      </div>

      {animation && (
        <div className={styles.chips} role="group" aria-label={tt('design.animation', 'The animation')}>
          <button type="button" className={styles.chip} disabled={busy} onClick={() => run({ action: 'play' })}>
            {tt('design.play', 'Play again')}
          </button>
          <button type="button" className={animation.hidden ? styles.chipOn : styles.chip} disabled={busy}
                  aria-pressed={!!animation.hidden} onClick={() => run({ action: animation.hidden ? 'show' : 'hide' })}>
            {animation.hidden ? tt('design.show', 'Hidden: show it') : tt('design.hide', 'Hide')}
          </button>
          <button type="button" className={animation.hold ? styles.chipOn : styles.chip} disabled={busy}
                  aria-pressed={!!animation.hold} onClick={() => run({ action: animation.hold ? 'release' : 'hold' })}>
            {animation.hold ? tt('design.held', 'Held: let it move') : tt('design.hold', 'Hold still')}
          </button>
          <label className={own.check}>
            <input type="checkbox" checked={!!animation.replay_on_change} disabled={busy}
                   onChange={e => run({ replay_on_change: e.target.checked })} />
            <span>{tt('design.replayOnChange', 'Play again when the data changes')}</span>
          </label>
        </div>
      )}

      {open && scripted && (
        <div className={own.explain}>
          <p className={own.explainText}>
            {tt('design.scriptedWhat', 'This overlay fills itself from the tournament: scores, names, pictures and the bracket update on their own. What it shows comes from Match Control (scores) and the On air picker in the studio (which match).')}
          </p>
          <div className={styles.chips}>
            <Link className={styles.chip} href={`/tournaments/${ownerRef}/manage?tab=match-control`}>
              {tt('design.openMatchControl', 'Open Match Control')}
            </Link>
            <Link className={styles.chip} href={`/tournaments/${ownerRef}/manage?tab=production`}>
              {tt('design.openOnAir', 'Open the On air picker')}
            </Link>
            <button type="button" className={override ? styles.chipOn : styles.chip}
                    aria-expanded={override} onClick={() => setOverride(o => !o)}>
              {tt('design.override', 'Override a piece (optional)')}
            </button>
          </div>
        </div>
      )}

      {open && (!scripted || override) && (
        <div className={own.workspace}>
          <div className={own.previewColumn}>
            <div className={own.previewStick}>
              <div className={own.stage} ref={stage}>
                {previewSrc
                  ? (
                    <iframe ref={frame} key={previewSrc} className={own.frame} style={{ transform: `scale(${scale})` }}
                            title={tt('design.previewTitle', 'Live preview of this wiring')} src={previewSrc}
                            scrolling="no" onLoad={pushToPreview} />
                  )
                  : <span className={own.resting}>{tt('design.noPreview', 'No preview address for this overlay.')}</span>}
              </div>
              <p className={own.previewNote}>
                {tt('design.previewNote', 'This preview shows every change as you make it, with the tournament\'s real data. Saving keeps it for the stream.')}
              </p>
              {elements.length > 0 && (
                <div className={styles.chips}>
                  <button type="button" className={styles.chipOn} disabled={busy} onClick={save}>
                    {busy ? tt('design.saving', 'Saving...') : tt('design.save', 'Save the wiring')}
                  </button>
                </div>
              )}
              {said && <p className={own.said} role="status">{said}</p>}
              {problem && <p className={styles.problem} role="alert">{problem}</p>}
            </div>
          </div>

          <div className={own.controls}>
            <p className={styles.sub}>
              {tt('design.sub', 'Each text, picture and repeating block in the file. Point it at what it should show. Leave one empty to keep what the designer put there.')}
            </p>
            {busy && !elements.length && <p className={styles.sub}>{tt('ui.loading', 'Loading...')}</p>}
            {!busy && elements.length === 0 && !problem && (
              <p className={styles.sub}>{tt('design.nothing', 'Nothing in this file can carry data: it has no text, pictures or repeating blocks.')}</p>
            )}
            <ul className={own.list}>
              {elements.map(e => {
                const w = wiring[e.selector] || {};
                return (
                  <li key={e.selector} className={own.item}>
                    <span className={own.what}>{describe(e)}</span>
                    <div className={styles.row}>
                      <label className={styles.field}>
                        <span className={styles.label}>{tt('design.shows', 'Shows')}</span>
                        <select className={styles.select} value={w.field || ''}
                                onChange={ev => setOne(e.selector, { field: ev.target.value })}>
                          <option value="">{tt('design.asDesigned', 'What the designer put there')}</option>
                          {options(e.kind)}
                        </select>
                      </label>
                      <label className={`${styles.field} ${own.delay}`}>
                        <span className={styles.label}>{tt('design.delay', 'Delay (ms)')}</span>
                        <input className={styles.select} inputMode="numeric" value={w.delay || ''}
                               onChange={ev => setOne(e.selector, { delay: ev.target.value.replace(/\D/g, '') })} />
                      </label>
                    </div>
                    {e.kind === 'src' && w.field && (
                      <div className={styles.row}>
                        {lookControls(w, patch => setOne(e.selector, patch))}
                      </div>
                    )}
                    {e.kind === 'repeat' && w.field && (e.row_fields || []).length > 0 && (
                      <div className={own.rowWiring}>
                        <label className={`${styles.field} ${own.delay}`}>
                          <span className={styles.label}>{tt('design.rowsShown', 'Rows shown')}</span>
                          <input className={styles.select} inputMode="numeric"
                                 value={w.limit ?? e.rows ?? ''}
                                 onChange={ev => setOne(e.selector, { limit: ev.target.value.replace(/\D/g, '') })} />
                        </label>
                        <span className={styles.label}>{tt('design.eachRow', 'In each row')}</span>
                        {(e.row_fields || []).map(r => (
                          <div key={r.selector} className={styles.row}>
                            <label className={styles.field}>
                              <span className={styles.label}>
                                {r.kind === 'src' ? tt('design.rowPicture', 'Picture') : `"${r.sample}"`}
                              </span>
                              <select className={styles.select} value={w.rows?.[r.selector] || ''}
                                      onChange={ev => setOne(e.selector, { rows: { ...(w.rows || {}), [r.selector]: ev.target.value } })}>
                                <option value="">{tt('design.asDesigned', 'What the designer put there')}</option>
                                {(rowFields[w.field] || []).map(k => <option key={k} value={k}>{k}</option>)}
                              </select>
                            </label>
                            {r.kind === 'src' && w.rows?.[r.selector] && lookControls(
                              w.rowLook?.[r.selector] || {},
                              patch => setOne(e.selector, {
                                rowLook: { ...(w.rowLook || {}), [r.selector]: { ...(w.rowLook?.[r.selector] || {}), ...patch } },
                              }),
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      )}
      {!open && said && <p className={styles.sub} role="status">{said}</p>}
      {!open && problem && <p className={styles.problem} role="alert">{problem}</p>}
    </section>
  );
}
