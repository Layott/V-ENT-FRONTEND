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

import { useCallback, useState } from 'react';
import { useT } from '@/i18n/LanguageProvider';
import { apiMessage } from '@/lib/apiMessage';
import styles from '@/components/studio/on-air-picker.module.css';
import own from './design-binder.module.css';

const API = process.env.NEXT_PUBLIC_API_URL;

const KIND_OF_FIELD = { text: 'text', src: 'picture', repeat: 'list' };

export default function DesignBinder({ ownerRef, overlayId, token }) {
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

  const save = async () => {
    setBusy(true);
    setProblem('');
    setSaid('');
    const bindings = elements
      .filter(e => wiring[e.selector]?.field)
      .map(e => {
        const w = wiring[e.selector];
        const b = { selector: e.selector, kind: e.kind, field: w.field, delay_ms: Number(w.delay || 0) };
        if (e.kind === 'repeat') b.limit = Number(w.limit || e.rows || 1);
        if (e.kind === 'repeat') {
          b.row_fields = (e.row_fields || [])
            .filter(r => w.rows?.[r.selector])
            .map(r => ({ selector: r.selector, kind: r.kind, field: w.rows[r.selector] }));
        }
        return b;
      });
    try {
      const res = await fetch(`${base}/bindings/`, { method: 'POST', headers, body: JSON.stringify({ bindings }) });
      const body = await res.json();
      if (!res.ok || body.status !== 'success') {
        setProblem(apiMessage(tt, body, 'design.couldNotSave', 'That wiring did not save.'));
        return;
      }
      setSaid(tt('design.saved', 'Saved. The design fills from the tournament now; reload its browser source once.'));
    } catch {
      setProblem(tt('api.networkProblem', 'The network is not answering. Try again.'));
    } finally {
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

      {open && (
        <>
          <p className={styles.sub}>
            {tt('design.sub', 'Each text, picture and repeating block in the file. Point it at what it should show. Leave one empty to keep what the designer put there.')}
          </p>
          {busy && !elements.length && <p className={styles.sub}>{tt('ui.loading', 'Loading...')}</p>}
          {!busy && open && elements.length === 0 && !problem && (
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
                      <select className={styles.select} value={w.field || ''} disabled={busy}
                              onChange={ev => setOne(e.selector, { field: ev.target.value })}>
                        <option value="">{tt('design.asDesigned', 'What the designer put there')}</option>
                        {fieldsFor(e.kind).map(f => <option key={f.key} value={f.key}>{f.label}</option>)}
                      </select>
                    </label>
                    <label className={`${styles.field} ${own.delay}`}>
                      <span className={styles.label}>{tt('design.delay', 'Delay (ms)')}</span>
                      <input className={styles.select} inputMode="numeric" value={w.delay || ''} disabled={busy}
                             onChange={ev => setOne(e.selector, { delay: ev.target.value.replace(/\D/g, '') })} />
                    </label>
                  </div>
                  {e.kind === 'repeat' && w.field && (e.row_fields || []).length > 0 && (
                    <div className={own.rowWiring}>
                      <label className={`${styles.field} ${own.delay}`}>
                        <span className={styles.label}>{tt('design.rowsShown', 'Rows shown')}</span>
                        <input className={styles.select} inputMode="numeric" disabled={busy}
                               value={w.limit ?? e.rows ?? ''}
                               onChange={ev => setOne(e.selector, { limit: ev.target.value.replace(/\D/g, '') })} />
                      </label>
                      <span className={styles.label}>{tt('design.eachRow', 'In each row')}</span>
                      {(e.row_fields || []).map(r => (
                        <label key={r.selector} className={styles.field}>
                          <span className={styles.label}>
                            {r.kind === 'src' ? tt('design.rowPicture', 'Picture') : `"${r.sample}"`}
                          </span>
                          <select className={styles.select} value={w.rows?.[r.selector] || ''} disabled={busy}
                                  onChange={ev => setOne(e.selector, { rows: { ...(w.rows || {}), [r.selector]: ev.target.value } })}>
                            <option value="">{tt('design.asDesigned', 'What the designer put there')}</option>
                            {(rowFields[w.field] || []).map(k => <option key={k} value={k}>{k}</option>)}
                          </select>
                        </label>
                      ))}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          {elements.length > 0 && (
            <div className={styles.chips}>
              <button type="button" className={styles.chipOn} disabled={busy} onClick={save}>
                {busy ? tt('design.saving', 'Saving...') : tt('design.save', 'Save the wiring')}
              </button>
            </div>
          )}
        </>
      )}
      {said && <p className={styles.sub} role="status">{said}</p>}
      {problem && <p className={styles.problem} role="alert">{problem}</p>}
    </section>
  );
}
