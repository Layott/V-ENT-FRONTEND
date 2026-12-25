'use client';

// Players from anybody else's list: a file or a paste, any columns in any
// order (CEO, 3 December 2026, inbox 608-8: "very flexible enough to be able to
// woek with all types of APIs or even anytype of export, arranged in any
// manner").
//
// From an address too (build list B4): another app's export link or its API,
// with whatever headers it wants. The server fetches it and from there it is
// the same table and the same three steps; saved, the same address is pulled
// again on a press or a timer, through the same mapping, and nobody already in
// is added twice. The headers are kept locked on the server; only their names
// come back.
//
// Three steps, each one a request: read the list, say which column is which,
// then check and import. The check and the import run the same code on the
// server (vent_tournament/intake.py), so what the check says is what the
// import does. Nothing is written until "Import" is pressed.

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useT } from '@/i18n/LanguageProvider';
import { apiMessage } from '@/lib/apiMessage';
import UserChip from '@/components/user-chip/UserChip';
import { formatDateTime } from '@/lib/datetime';
import { useUnsaved } from '@/components/overlays/leaveGuard';
import styles from './import-panel.module.css';

const API = process.env.NEXT_PUBLIC_API_URL;

// What each outcome is called on screen, by the code the server sends.
const OUTCOME = {
  NEW_PLACEHOLDER: ['intake.out.new', 'New player'],
  ACCOUNT_FOUND: ['intake.out.match', 'Has an account'],
  ALREADY_IN: ['intake.out.alreadyIn', 'Already in'],
  DUPLICATE_IN_LIST: ['intake.out.duplicate', 'In the list twice'],
  NO_NAME: ['intake.out.noName', 'No name in this row'],
  USERNAME_NOT_FOUND: ['intake.out.noUser', 'No account with that username'],
  COULD_NOT_ADD: ['intake.out.failed', 'Could not be added'],
};
const GOOD = new Set(['NEW_PLACEHOLDER', 'ACCOUNT_FOUND']);

export default function ImportPanel({ tournamentRef, token, showToast, onChanged }) {
  const tt = useT();
  const [source, setSource] = useState('paste');
  const [text, setText] = useState('');
  const [file, setFile] = useState(null);
  const [hasHeadings, setHasHeadings] = useState(true);
  const [mappings, setMappings] = useState([]);
  const [mappingId, setMappingId] = useState('');
  const [table, setTable] = useState(null);        // {headings, rows, fields}
  const [columns, setColumns] = useState({});
  const [check, setCheck] = useState(null);         // the preview
  const [done, setDone] = useState(null);           // the import
  const [saveAs, setSaveAs] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // From an address (B4).
  const [url, setUrl] = useState('');
  const [listPath, setListPath] = useState('');
  const [headers, setHeaders] = useState([{ name: '', value: '' }]);
  const [every, setEvery] = useState('0');
  const [sourceName, setSourceName] = useState('');
  const [saved, setSaved] = useState(null);         // the address just saved
  const [sources, setSources] = useState([]);
  const [pulling, setPulling] = useState(null);     // id of the source being pulled
  const [pulled, setPulled] = useState({});         // id -> message from its last press
  useUnsaved(Boolean((text.trim() || file || url.trim()) && !done && !saved));

  const base = `${API}/tournament/${tournamentRef}/intake/`;
  const auth = useMemo(() => ({ Authorization: `Bearer ${token}` }), [token]);

  const loadMappings = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch(`${API}/tournament/intake/mappings/`, { headers: auth });
      const body = await res.json().catch(() => ({}));
      if (body?.status === 'success') setMappings(body.data?.mappings || []);
    } catch {
      // The list of saved mappings is a convenience; the import works without it.
    }
  }, [auth, token]);

  useEffect(() => { loadMappings(); }, [loadMappings]);

  const loadSources = useCallback(async () => {
    if (!token || !tournamentRef) return;
    try {
      const res = await fetch(`${API}/tournament/${tournamentRef}/intake/sources/`, { headers: auth });
      const body = await res.json().catch(() => ({}));
      if (body?.status === 'success') setSources(body.data?.sources || []);
    } catch {
      // The saved addresses are listed when they can be; importing does not need them.
    }
  }, [auth, token, tournamentRef]);

  useEffect(() => { loadSources(); }, [loadSources]);

  // The headers as the server takes them: named ones only.
  const headerList = () => headers.filter((h) => h.name.trim()).map((h) => ({ name: h.name.trim(), value: h.value }));

  const send = async (step, init, fallbackKey, fallback) => {
    setBusy(true);
    setError('');
    try {
      const res = await fetch(`${base}${step}/`, { ...init, headers: { ...auth, ...(init.headers || {}) } });
      const body = await res.json().catch(() => ({}));
      if (body?.status !== 'success') {
        setError(apiMessage(tt, body, fallbackKey, fallback));
        return null;
      }
      return body;
    } catch (err) {
      setError(apiMessage(tt, err, fallbackKey, fallback));
      return null;
    } finally {
      setBusy(false);
    }
  };

  const read = async () => {
    let init;
    let step = 'read';
    if (source === 'address') {
      if (!url.trim()) return;
      step = 'fetch';
      init = {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: url.trim(), headers: headerList(), path: listPath.trim(),
          mapping_id: mappingId || null }),
      };
    } else if (source === 'file') {
      if (!file) return;
      const form = new FormData();
      form.append('file', file);
      form.append('has_headings', hasHeadings ? 'true' : 'false');
      if (mappingId) form.append('mapping_id', mappingId);
      init = { method: 'POST', body: form };
    } else {
      if (!text.trim()) return;
      init = {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, has_headings: hasHeadings, mapping_id: mappingId || null }),
      };
    }
    const body = await send(step, init, 'intake.readFailed', 'That list could not be read.');
    if (!body) return;
    setTable(body.data);
    setColumns(body.data.columns || {});
    setCheck(null);
    setDone(null);
  };

  const json = (data) => ({
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });

  const runCheck = async () => {
    const body = await send('preview', json({ rows: table.rows, columns }),
      'intake.checkFailed', 'The list could not be checked.');
    if (body) setCheck(body.data);
  };

  const runImport = async () => {
    const body = await send('import', json({ rows: table.rows, columns, save_as: saveAs.trim() }),
      'intake.importFailed', 'The import did not finish.');
    if (!body) return;
    setDone(body.data);
    setCheck(null);
    showToast?.(body.message);
    onChanged?.();
    if (saveAs.trim()) loadMappings();
  };

  const startOver = () => {
    setTable(null); setCheck(null); setDone(null); setText(''); setFile(null); setSaveAs(''); setError('');
    setSaved(null);
  };

  // Keep the address: pulled again on a press or a timer, through this mapping.
  const keepAddress = async () => {
    const body = await send('sources', json({
      name: sourceName.trim() || saveAs.trim() || tt('intake.sourceDefaultName', 'Registrations'),
      url: url.trim(), headers: headerList(), path: listPath.trim(), columns,
      every_minutes: Number(every),
    }), 'intake.sourceSaveFailed', 'The address could not be saved.');
    if (!body) return;
    setSaved(body.data);
    showToast?.(body.message);
    loadSources();
  };

  const pullNow = async (item) => {
    setPulling(item.id);
    const body = await send(`sources/${item.id}/pull`, json({}),
      'intake.pullFailed', 'That address could not be pulled.');
    setPulling(null);
    if (!body) return;
    setPulled((p) => ({ ...p, [item.id]: body.message }));
    onChanged?.();
    loadSources();
  };

  const changeEvery = async (item, value) => {
    const res = await fetch(`${base}sources/${item.id}/`, {
      method: 'PATCH', headers: { ...auth, 'Content-Type': 'application/json' },
      body: JSON.stringify({ every_minutes: Number(value) }),
    }).catch(() => null);
    const body = res ? await res.json().catch(() => ({})) : {};
    if (body?.status !== 'success') {
      setError(apiMessage(tt, body, 'intake.sourceSaveFailed', 'The address could not be saved.'));
      return;
    }
    loadSources();
  };

  const removeSource = async (item) => {
    const res = await fetch(`${base}sources/${item.id}/`, { method: 'DELETE', headers: auth }).catch(() => null);
    const body = res ? await res.json().catch(() => ({})) : {};
    if (body?.status !== 'success') {
      setError(apiMessage(tt, body, 'intake.sourceRemoveFailed', 'The address could not be removed.'));
      return;
    }
    loadSources();
  };

  const everyLabel = (minutes) => (Number(minutes) === 0
    ? tt('intake.everyPress', 'Only when I press Pull now')
    : tt('intake.everyN', 'Every {n} minutes').replace('{n}', String(minutes)));

  const lastLine = (item) => {
    const last = item.last_result || {};
    if (!item.last_pulled_at) return tt('intake.neverPulled', 'Not pulled yet');
    const when = formatDateTime(item.last_pulled_at);
    if (last.error) {
      return tt('intake.lastFailed', 'Last pull {when}: {why}')
        .replace('{when}', when).replace('{why}', apiMessage(tt, { code: last.error }, 'intake.pullFailed', 'That address could not be pulled.'));
    }
    const counts = last.counts || {};
    return tt('intake.lastPulled', 'Last pull {when}: {n} added')
      .replace('{when}', when).replace('{n}', String((counts.new || 0) + (counts.match || 0)));
  };

  const sample = (heading) => {
    const row = (table?.rows || []).find((r) => String(r[heading] || '').trim());
    return row ? String(row[heading]) : '';
  };

  const outcome = (row) => {
    const [key, fallback] = OUTCOME[row.code] || ['intake.out.other', 'Skipped'];
    return tt(key, fallback);
  };

  const result = done || check;
  const willAdd = check ? (check.counts?.new || 0) + (check.counts?.match || 0) : 0;
  const added = done ? done.rows.filter((r) => r.done).length : 0;

  return (
    <div className={styles.panel}>
      <h3 className={styles.title}>{tt('intake.title', 'Import players from a list')}</h3>
      <p className={styles.hint}>
        {tt('intake.hint2', 'Bring in players registered somewhere else: paste rows from a sheet, upload a CSV, Excel or JSON file, or give the address of another app\'s list. The columns can be in any order; you say which is which. Players with no V-ENT account get one made for them, which they can take over later with their email.')}
      </p>

      {!table && <>
        <div className={styles.kindRow} role="group" aria-label={tt('intake.sourceLabel', 'Where the list comes from')}>
          {[['paste', 'intake.paste', 'Paste rows'], ['file', 'intake.upload', 'Upload a file'],
            ['address', 'intake.address', 'From an address']].map(([value, key, fallback]) => (
            <button key={value} type="button" aria-pressed={source === value}
                    className={source === value ? styles.kindChipOn : styles.kindChip}
                    onClick={() => setSource(value)}>
              {tt(key, fallback)}
            </button>
          ))}
        </div>

        {source === 'address' ? <>
          <p className={styles.muted}>
            {tt('intake.addressHint', 'The other app\'s export link or API address. It must start with https://. A key goes in a header, never in the address; V-ENT keeps headers locked and never shows their values again.')}
          </p>
          <label className={styles.field}>
            <span className={styles.fieldLabel}>{tt('intake.addressLabel', 'Address')}</span>
            <input className={styles.input} value={url} maxLength={500} inputMode="url"
                   onChange={(e) => setUrl(e.target.value)}
                   placeholder="https://" />
          </label>
          <div className={styles.field}>
            <span className={styles.fieldLabel}>{tt('intake.headersLabel', 'Headers (optional)')}</span>
            {headers.map((h, i) => (
              <div key={i} className={styles.headerRow}>
                <input className={styles.input} value={h.name} maxLength={60}
                       aria-label={tt('intake.headerName', 'Header name')}
                       placeholder={tt('intake.headerNamePlaceholder', 'For example Authorization')}
                       onChange={(e) => setHeaders((all) => all.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
                <input className={styles.input} value={h.value} maxLength={2000} type="password" autoComplete="off"
                       aria-label={tt('intake.headerValue', 'Header value')}
                       placeholder={tt('intake.headerValuePlaceholder', 'Its value')}
                       onChange={(e) => setHeaders((all) => all.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))} />
                <button type="button" className={styles.ghost}
                        onClick={() => setHeaders((all) => (all.length > 1 ? all.filter((_, j) => j !== i) : [{ name: '', value: '' }]))}>
                  {tt('intake.headerRemove', 'Remove')}
                </button>
              </div>
            ))}
            {headers.length < 10 && (
              <button type="button" className={styles.ghost}
                      onClick={() => setHeaders((all) => [...all, { name: '', value: '' }])}>
                {tt('intake.headerAdd', 'Add a header')}
              </button>
            )}
          </div>
          <label className={styles.field}>
            <span className={styles.fieldLabel}>{tt('intake.pathLabel', 'Where the list sits in the answer (optional)')}</span>
            <input className={styles.input} value={listPath} maxLength={200}
                   onChange={(e) => setListPath(e.target.value)}
                   placeholder={tt('intake.pathPlaceholder', 'For example data.players. Left empty, the first list is used')} />
          </label>
        </> : source === 'paste'
          ? <textarea className={styles.area} value={text} onChange={(e) => setText(e.target.value)}
                      aria-label={tt('intake.pasteLabel', 'The rows, pasted')}
                      placeholder={tt('intake.pastePlaceholder', 'Copy the rows from Google Sheets or Excel, headings included, and paste them here')} />
          : <label className={styles.fileRow}>
              <span className={styles.fileName}>{file ? file.name : tt('intake.noFile', 'No file chosen')}</span>
              <span className={styles.fileButton}>{tt('intake.chooseFile', 'Choose a file')}</span>
              <input type="file" className={styles.fileInput}
                     accept=".csv,.tsv,.txt,.xlsx,.xlsm,.json,text/csv,application/json"
                     onChange={(e) => setFile(e.target.files?.[0] || null)} />
            </label>}

        {source !== 'address' && (
          <label className={styles.check}>
            <input type="checkbox" checked={hasHeadings} onChange={(e) => setHasHeadings(e.target.checked)} />
            <span>{tt('intake.hasHeadings', 'The first row holds the column headings')}</span>
          </label>
        )}

        {mappings.length > 0 && (
          <label className={styles.field}>
            <span className={styles.fieldLabel}>{tt('intake.useMapping', 'Use a saved mapping')}</span>
            <select className={styles.select} value={mappingId} onChange={(e) => setMappingId(e.target.value)}>
              <option value="">{tt('intake.noMapping', 'None, guess from the headings')}</option>
              {mappings.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          </label>
        )}

        <div className={styles.actions}>
          <button type="button" className={styles.primary} onClick={read}
                  disabled={busy || (source === 'paste' ? !text.trim() : source === 'file' ? !file : !url.trim())}>
            {busy ? tt('intake.reading', 'Reading...') : tt('intake.read', 'Read the list')}
          </button>
        </div>
      </>}

      {table && !done && <>
        <p className={styles.muted}>
          {tt('intake.readCount', '{n} rows read. Say what each column is.').replace('{n}', String(table.row_count))}
        </p>
        <div className={styles.mapList}>
          {table.headings.map((heading) => (
            <div key={heading} className={styles.mapRow}>
              <div className={styles.mapHead}>
                <span className={styles.heading}>{heading}</span>
                {sample(heading) && <span className={styles.sample}>{sample(heading)}</span>}
              </div>
              <select className={styles.select} value={columns[heading] || 'keep'}
                      aria-label={tt('intake.columnIs', 'What the column {h} is').replace('{h}', heading)}
                      onChange={(e) => { setColumns((c) => ({ ...c, [heading]: e.target.value })); setCheck(null); }}>
                {(table.fields || []).map((f) => (
                  <option key={f.key} value={f.key}>{tt(`intake.field.${f.key}`, f.label)}</option>
                ))}
              </select>
            </div>
          ))}
        </div>
        <div className={styles.actions}>
          {/* One red button at a time: once checked, the next step is Import. */}
          <button type="button" className={check ? styles.secondary : styles.primary} onClick={runCheck} disabled={busy}>
            {busy && !check ? tt('intake.checking', 'Checking...') : tt('intake.check', 'Check the list')}
          </button>
          <button type="button" className={styles.ghost} onClick={startOver} disabled={busy}>
            {tt('intake.startOver', 'Start over')}
          </button>
        </div>
      </>}

      {error && <p className={styles.error} role="alert">{error}</p>}

      {result && <>
        <h4 className={styles.subtitle}>
          {done
            ? tt('intake.doneTitle', '{n} added').replace('{n}', String(added))
            : tt('intake.checkTitle', '{n} will be added').replace('{n}', String(willAdd))}
        </h4>
        {!done && <p className={styles.muted}>{tt('intake.nothingYet', 'Nothing has been saved yet.')}</p>}
        {(result.warnings || []).map((w) => w.code === 'OVER_CAPACITY' && (
          <p key={w.code} className={styles.warn}>
            {tt('intake.overCapacity', 'The tournament holds {cap}; this makes {total}. They are added anyway; raise the limit or remove some.')
              .replace('{cap}', String(w.cap)).replace('{total}', String(w.total))}
          </p>
        ))}
        <ol className={styles.rows}>
          {result.rows.map((row) => (
            <li key={row.row} className={GOOD.has(row.code) ? styles.rowGood : styles.row}>
              <span className={styles.rowNum}>{row.row}</span>
              <span className={styles.rowName}>{row.name || tt('intake.noNameShort', 'No name')}</span>
              <span className={styles.rowWhat}>
                {outcome(row)}
                {/* The account, as a chip: it opens the profile once the account
                    exists. A new player in the check has no profile yet. */}
                {row.username && (
                  <span className={styles.handle}>
                    <UserChip user={{ username: row.username }} size={24}
                              link={row.code !== 'NEW_PLACEHOLDER' || Boolean(row.done)} />
                  </span>
                )}
                {row.note === 'NAME_TAKEN' && (
                  <span className={styles.note}> {tt('intake.nameTaken', '(the name was taken by another account)')}</span>
                )}
              </span>
            </li>
          ))}
        </ol>
        {check && !done && (
          <div className={styles.actions}>
            <input className={styles.input} value={saveAs} maxLength={80}
                   onChange={(e) => setSaveAs(e.target.value)}
                   aria-label={tt('intake.saveAsLabel', 'Save this mapping as')}
                   placeholder={tt('intake.saveAsPlaceholder', 'Save the mapping as, for example CADE app (optional)')} />
            <button type="button" className={styles.primary} onClick={runImport} disabled={busy || willAdd === 0}>
              {busy ? tt('intake.importing', 'Importing...')
                : willAdd === 1 ? tt('intake.importOne', 'Import 1 player')
                  : tt('intake.importN', 'Import {n} players').replace('{n}', String(willAdd))}
            </button>
          </div>
        )}
        {done && source === 'address' && !saved && (
          <div className={styles.keep}>
            <h4 className={styles.subtitle}>{tt('intake.keepTitle', 'Keep this list in step')}</h4>
            <p className={styles.muted}>
              {tt('intake.keepHint', 'Save the address with this mapping. V-ENT pulls it again when you press Pull now, or on a timer; anybody already in is not added twice.')}
            </p>
            <div className={styles.actions}>
              <input className={styles.input} value={sourceName} maxLength={80}
                     onChange={(e) => setSourceName(e.target.value)}
                     aria-label={tt('intake.sourceNameLabel', 'Name for this address')}
                     placeholder={tt('intake.sourceNamePlaceholder', 'A name, for example CADE app')} />
              <select className={styles.select} value={every} onChange={(e) => setEvery(e.target.value)}
                      aria-label={tt('intake.everyLabel', 'How often to pull it')}>
                {[0, 5, 15, 30, 60].map((m) => <option key={m} value={String(m)}>{everyLabel(m)}</option>)}
              </select>
              <button type="button" className={styles.primary} onClick={keepAddress} disabled={busy}>
                {tt('intake.keepSave', 'Save the address')}
              </button>
            </div>
          </div>
        )}
        {done && (
          <div className={styles.actions}>
            <button type="button" className={styles.secondary} onClick={startOver}>
              {tt('intake.another', 'Import another list')}
            </button>
          </div>
        )}
      </>}

      {sources.length > 0 && (
        <section className={styles.sources} aria-label={tt('intake.sourcesTitle', 'Saved addresses')}>
          <h4 className={styles.subtitle}>{tt('intake.sourcesTitle', 'Saved addresses')}</h4>
          <ul className={styles.sourceList}>
            {sources.map((item) => (
              <li key={item.id} className={styles.sourceRow}>
                <div className={styles.sourceHead}>
                  <span className={styles.heading}>{item.name}</span>
                  <span className={styles.sample}>{item.url}</span>
                  <span className={styles.muted}>{pulled[item.id] || lastLine(item)}</span>
                </div>
                <div className={styles.sourceActions}>
                  <select className={styles.select} value={String(item.every_minutes)}
                          aria-label={tt('intake.everyLabel', 'How often to pull it')}
                          onChange={(e) => changeEvery(item, e.target.value)}>
                    {[0, 5, 15, 30, 60].map((m) => <option key={m} value={String(m)}>{everyLabel(m)}</option>)}
                  </select>
                  <button type="button" className={styles.secondary} onClick={() => pullNow(item)}
                          disabled={busy || pulling === item.id}>
                    {pulling === item.id ? tt('intake.pulling', 'Pulling...') : tt('intake.pullNow', 'Pull now')}
                  </button>
                  <button type="button" className={styles.ghost} onClick={() => removeSource(item)} disabled={busy}>
                    {tt('intake.sourceRemove', 'Remove')}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
