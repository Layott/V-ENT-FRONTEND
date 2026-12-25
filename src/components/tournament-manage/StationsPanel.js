'use client';

// The stations a tournament is played on (build list B6, inbox 608-3: "a match
// can use two or one"). The organiser names each desk, says whether it has one
// console or two and whether the stream points at it, and names who runs it.
// Each station has a phone page for its moderator, linked from its row.
//
// Built from the staff panel's surfaces: a filled panel, rows one step up,
// filled chips with aria-pressed, no strokes, nothing moves.

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useT } from '@/i18n/LanguageProvider';
import { apiMessage } from '@/lib/apiMessage';
import { useAutoRefresh } from '@/lib/useLiveData';
import { useUnsaved } from '@/components/overlays/leaveGuard';
import GameHouses from '@/components/venue-shows/GameHouses';
import StationVenues from '@/components/venue-shows/StationVenues';
import base from './staff-panel.module.css';
import styles from './stations-panel.module.css';

const API = process.env.NEXT_PUBLIC_API_URL;

const EMPTY = { name: '', consoles: 1, streamed: false, moderators: '', note: '' };

function formFrom(station) {
  return {
    name: station.name,
    consoles: station.consoles,
    streamed: station.streamed,
    moderators: (station.moderators || []).map(m => m.username).join(', '),
    note: station.note || '',
  };
}

export default function StationsPanel({ tournamentRef, tournamentSlug, token, showToast, canRecord = false, canManage = true }) {
  const tt = useT();
  const [rows, setRows] = useState([]);
  const [mayEdit, setMayEdit] = useState(false);
  const [loading, setLoading] = useState(true);
  const [problem, setProblem] = useState('');
  const [editing, setEditing] = useState(null); // slug, or 'new'
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(null); // slug being asked about
  // Folded to one line with its count: the matches come first on this tab.
  const [shown, setShown] = useState(false);

  const load = useCallback(async ({ quiet = false } = {}) => {
    try {
      const res = await fetch(`${API}/tournament/${tournamentRef}/stations/`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const body = await res.json();
      if (!res.ok || body.status !== 'success') {
        if (!quiet) setProblem(apiMessage(tt, body, 'stations.couldNotLoad', 'Could not load the stations.'));
        return;
      }
      setRows(body.data.stations || []);
      setMayEdit(!!body.data.may_edit);
      // A quiet refresh never clears a refusal the organiser is still reading.
      if (!quiet) setProblem('');
    } catch {
      if (!quiet) setProblem(tt('api.networkProblem', 'The network is not answering. Try again.'));
    } finally {
      setLoading(false);
    }
  }, [tournamentRef, token, tt]);

  useEffect(() => { load(); }, [load]);
  // Another organiser's change shows up here without a reload; paused while
  // the form is open so a refresh never moves the row being edited.
  useAutoRefresh(() => load({ quiet: true }), [tournamentRef, token],
    { interval: 30000, enabled: editing === null });

  const open = (row) => {
    setEditing(row ? row.slug : 'new');
    setForm(row ? formFrom(row) : EMPTY);
    setProblem('');
  };

  const was = editing && editing !== 'new' ? rows.find(r => r.slug === editing) : null;
  useUnsaved(Boolean(editing) && JSON.stringify(form) !== JSON.stringify(was ? formFrom(was) : EMPTY),
    { discard: () => setEditing(null) });

  const save = async () => {
    setBusy(true);
    setProblem('');
    const path = editing === 'new'
      ? `${API}/tournament/${tournamentRef}/stations/`
      : `${API}/tournament/${tournamentRef}/stations/${editing}/`;
    try {
      const res = await fetch(path, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          // A house's station keeps the house's name and consoles, which may have changed since this opened.
          ...(was?.from_house ? {} : { name: form.name.trim(), consoles: form.consoles }),
          streamed: form.streamed,
          note: form.note.trim(),
          moderators: form.moderators.split(/[\s,]+/).map(s => s.replace(/^@/, '')).filter(Boolean),
        }),
      });
      const body = await res.json();
      if (!res.ok || body.status !== 'success') {
        setProblem(apiMessage(tt, body, 'stations.couldNotSave', 'That did not save.'));
        return;
      }
      setRows(body.data.stations || []);
      setEditing(null);
      showToast?.(editing === 'new' ? tt('stations.added', 'Station added.') : tt('stations.saved', 'Station saved.'));
    } catch {
      setProblem(tt('api.networkProblem', 'The network is not answering. Try again.'));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (row) => {
    setRemoving(null);
    setBusy(true);
    setProblem('');
    try {
      const res = await fetch(`${API}/tournament/${tournamentRef}/stations/${row.slug}/delete/`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: '{}',
      });
      const body = await res.json();
      if (!res.ok || body.status !== 'success') {
        setProblem(body?.code === 'STATION_IN_USE'
          ? tt('stations.inUse', '{name} still has an open match. Move it to another station first.')
            .replace('{name}', row.name)
          : apiMessage(tt, body, 'stations.couldNotSave', 'That did not save.'));
        return;
      }
      setRows(body.data.stations || []);
      showToast?.(tt('stations.removed', 'Station removed.'));
    } catch {
      setProblem(tt('api.networkProblem', 'The network is not answering. Try again.'));
    } finally {
      setBusy(false);
    }
  };

  const consolesWord = (n) => (n === 2
    ? tt('stations.twoConsoles', 'Two consoles')
    : tt('stations.oneConsole', 'One console'));

  const formBox = (
    <div className={base.add}>
      <p className={base.addTitle}>
        {editing === 'new' ? tt('stations.addTitle', 'Add a station') : tt('stations.editTitle', 'Change this station')}
      </p>
      <div className={base.addRow}>
        <label className={styles.field}>
          <span className={styles.fieldLabel}>{tt('stations.name', 'Name')}</span>
          <input className={styles.input} value={was?.from_house ? was.name : form.name} maxLength={40}
                 disabled={!!was?.from_house}
                 placeholder={tt('stations.namePlaceholder', 'Station 1')}
                 onChange={e => setForm({ ...form, name: e.target.value })} />
        </label>
        <label className={styles.field}>
          <span className={styles.fieldLabel}>{tt('stations.moderators', 'Who runs it (usernames)')}</span>
          <input className={styles.input} value={form.moderators}
                 placeholder={tt('stations.moderatorsPlaceholder', 'ada_plays, tunde')}
                 onChange={e => setForm({ ...form, moderators: e.target.value })} />
        </label>
      </div>
      {/* Naming somebody gives them no right to record (K133). */}
      <p className={base.muted}>
        {tt('stations.moderatorNoPower', 'Naming somebody here does not let them record results. Give them the results part on the Actions tab, under the people who help run it.')}
      </p>
      <div className={styles.choiceRow}>
        <span className={styles.fieldLabel}>{tt('stations.consoles', 'Consoles')}</span>
        <div className={base.chips}>
          {[1, 2].map(n => (
            <button key={n} type="button" aria-pressed={(was?.from_house ? was.consoles : form.consoles) === n}
                    disabled={!!was?.from_house}
                    className={`${base.chip} ${(was?.from_house ? was.consoles : form.consoles) === n ? base.chipOn : ''}`}
                    onClick={() => setForm({ ...form, consoles: n })}>
              {consolesWord(n)}
            </button>
          ))}
        </div>
      </div>
      {was?.from_house && <p className={base.muted}>
          {tt('stations.houseKeeps', '{house} keeps the name and the consoles of this station.').replace('{house}', () => was.from_house)}
        </p>}
      <label className={styles.check}>
        <input type="checkbox" checked={form.streamed}
               onChange={e => setForm({ ...form, streamed: e.target.checked })} />
        <span>{tt('stations.streamedLabel', 'The stream points at this station')}</span>
      </label>
      <label className={styles.field}>
        <span className={styles.fieldLabel}>{tt('stations.note', 'Note for the moderator (optional)')}</span>
        <input className={styles.input} value={form.note} maxLength={140}
               placeholder={tt('stations.notePlaceholder', 'Left side of the stage, by the window')}
               onChange={e => setForm({ ...form, note: e.target.value })} />
      </label>
      {problem && <p className={base.error} role="alert">{problem}</p>}
      <div className={styles.actions}>
        <button type="button" className={base.primary} disabled={busy || !(was?.from_house || form.name.trim())} onClick={save}>
          {busy ? tt('stations.saving', 'Saving...') : tt('stations.save', 'Save station')}
        </button>
        <button type="button" className={base.ghost} disabled={busy} onClick={() => setEditing(null)}>
          {tt('ui.cancel', 'Cancel')}
        </button>
      </div>
    </div>
  );

  if (!shown) {
    return (
      <button type="button" className={styles.fold} aria-expanded="false" onClick={() => setShown(true)}>
        <span>{tt('stations.title', 'Stations')}</span>
        <span className={styles.foldCount}>
          {loading ? '' : rows.length === 0 ? tt('stations.noneShort', 'None set up')
            : tt('stations.countShort', '{n} set up').replace('{n}', () => rows.length)}
        </span>
      </button>
    );
  }

  return (
    <section className={base.panel} aria-labelledby="stations-title">
      <button type="button" className={styles.fold} aria-expanded="true"
              onClick={() => { setShown(false); setEditing(null); }}>
        <span id="stations-title">{tt('stations.title', 'Stations')}</span>
        <span className={styles.foldCount}>{tt('ui.close', 'Close')}</span>
      </button>
      <p className={base.sub}>
        {tt('stations.sub', 'Where matches are played. Each station has one console or two, and its own page the moderator keeps open on their phone: the match being played, what is next, and the result box. Once a tournament has stations, a match can only be placed on one of them.')}
      </p>

      {loading ? <p className={base.muted}>{tt('ui.loading', 'Loading...')}</p>
        : rows.length === 0 && !mayEdit ? <p className={base.muted}>{tt('stations.none', 'No stations set up yet.')}</p>
        : null}

      {rows.length > 0 && <ul className={styles.list}>
        {rows.map(row => (
          <li key={row.slug} className={base.row}>
            {editing === row.slug ? formBox : <>
              <div className={base.rowHead}>
                <div className={base.rowMain}>
                  <span className={base.rowName}>{row.name}</span>
                  {row.working === false && <span className={styles.broken}>{tt('stations.outOfOrder', 'Out of order')}</span>}
                  {row.from_house && <span className={base.rowMeta}>{tt('stations.fromHouse', 'Kept by {house}').replace('{house}', () => row.from_house)}</span>}
                  <span className={base.rowMeta}>
                    {consolesWord(row.consoles)}
                    {row.streamed ? ` · ${tt('stations.streamed', 'On stream')}` : ''}
                    {row.moderators.length > 0
                      ? ` · ${row.moderators.map(m => '@' + m.username).join(', ')}`
                      : ` · ${tt('stations.noModerator', 'Nobody named to run it')}`}
                  </span>
                  {row.note && <span className={base.rowMeta}>{row.note}</span>}
                </div>
              </div>
              <div className={styles.actions}>
                {/* The phone page records results, so only for somebody who may (K100). */}
                {canRecord && <Link className={base.ghost} href={`/tournaments/${tournamentSlug}/stations/${row.slug}`}>
                  {tt('stations.openPhone', 'Open its phone page')}
                </Link>}
                {mayEdit && removing !== row.slug && <>
                  <button type="button" className={base.ghost} disabled={busy} onClick={() => open(row)}>
                    {tt('stations.edit', 'Change')}
                  </button>
                  <button type="button" className={base.ghost} disabled={busy}
                          onClick={() => { setProblem(''); setRemoving(row.slug); }}>
                    {tt('stations.remove', 'Remove')}
                  </button>
                </>}
              </div>
              {removing === row.slug && <div className={styles.actions}>
                <span className={base.rowMeta} role="alert">
                  {tt('stations.removeAsk', 'Remove {name}?').replace('{name}', () => row.name)}
                </span>
                <button type="button" className={base.primary} disabled={busy} onClick={() => remove(row)}>
                  {tt('stations.removeYes', 'Yes, remove it')}
                </button>
                <button type="button" className={base.ghost} disabled={busy} onClick={() => setRemoving(null)}>
                  {tt('slots.keep', 'Keep it')}
                </button>
              </div>}
            </>}
          </li>
        ))}
      </ul>}

      {problem && editing === null && <p className={base.error} role="alert">{problem}</p>}

      {mayEdit && editing === 'new' && formBox}
      {editing === null && <div className={styles.actions}>
          {mayEdit && <button type="button" className={base.primary} onClick={() => open(null)}>
              {tt('stations.add', 'Add a station')}
            </button>}
          {/* Every open match and its station in one list: the same screen a
              game house works from. */}
          {canRecord && rows.length > 0 && <Link className={base.ghost} href={`/tournaments/${tournamentSlug}/floor`}>
              {tt('stations.openFloor', 'Put matches on stations')}
            </Link>}
        </div>}

      {/* Both draw nothing for somebody who does not manage the tournament. */}
      {mayEdit && canManage && <GameHouses tournamentRef={tournamentRef} token={token}
        version={rows.map(r => r.slug).join(',')} onChanged={() => load({ quiet: true })} />}
      {mayEdit && canManage && <StationVenues tournamentRef={tournamentRef} token={token} />}
    </section>
  );
}
