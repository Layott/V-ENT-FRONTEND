'use client';

// An organiser's own overlay files: their data, and the pieces the Production
// grid mounts (the upload box, one file's settings, the names a file can show).
//
// CEO, 29 August 2026: "if users can upload html files, we should be able to
// get links to paste inside obs or vmix or any streaming software of choice".
// One hook and one set of pieces for tournaments and events alike.
//
// The names and the prompt are NOT written out here: both come from the server,
// next to the feed that has to satisfy them.

import { apiMessage } from '@/lib/apiMessage';
import { useCallback, useEffect, useRef, useState } from 'react';
import { askToLeave } from '@/lib/unsaved';
import { useT } from '@/i18n/LanguageProvider';
import { fuzzyMatches } from '@/lib/fuzzy';
import TextLayerEditor from '@/components/studio/TextLayerEditor';
import DesignBinder from './DesignBinder';
import OverlayAnimationControls from './OverlayAnimationControls';
import { fillWords } from './needsWords';
import styles from './overlays-panel.module.css';

const API = process.env.NEXT_PUBLIC_API_URL;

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
const NOTE_KEYS = new Set(['not_driven', 'stage_size', 'loops_forever', 'reduced_motion']);

// What one line of an upload says while it goes.
const LINE_STATUS = {
  waiting: { key: 'overlay.batch.waiting', fallback: 'Waiting' },
  sending: { key: 'overlay.batch.sending', fallback: 'Sending' },
  done: { key: 'overlay.batch.done', fallback: 'Done' },
  refused: { key: 'overlay.batch.refused', fallback: 'Refused' },
};

/** The notes that ask something of the organiser. The rest are not shown. */
export const warningsOf = (notes) => (notes || []).filter((n) => n.level === 'warning');

// What the server said about one file: the same rows on an upload's line and in
// its settings.
function Notes({ notes, tt }) {
  const shown = warningsOf(notes);
  if (!shown.length) return null;
  return (
    <div className={styles.notes}>
      {shown.map((n, i) => (
        <p key={`${n.code}-${i}`} className={styles.warning}>
          {NOTE_KEYS.has(n.code) ? tt(`overlay.note.${n.code}`, n.text) : n.text}
        </p>
      ))}
    </div>
  );
}

/** The organiser's files and every press on them. `onChanged` is told when
 * what is on air may have moved. */
export function useOverlays({ kind, ownerRef, token, showToast, onChanged }) {
  const tt = useT();
  const [rows, setRows] = useState([]);
  const [prompts, setPrompts] = useState(null);
  const [fieldHelp, setFieldHelp] = useState([]);
  const [repeatHelp, setRepeatHelp] = useState([]);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [loadFailed, setLoadFailed] = useState(false);
  const picker = useRef(null);
  // The files somebody just chose: one line each, from the plan to the answer.
  const [batch, setBatch] = useState(null);
  const [cardBusy, setCardBusy] = useState({});
  const [cardError, setCardError] = useState({});
  // Moves when a card's file is swapped, so its open wiring screen reads the
  // new one.
  const [fileRev, setFileRev] = useState({});
  const newFile = (id) => setFileRev((was) => ({ ...was, [id]: (was[id] || 0) + 1 }));
  // Moves when something a preview draws has changed, so it loads again.
  const [rev, setRev] = useState(0);
  const bump = () => setRev((n) => n + 1);
  // What a tile was just told to be, until the server has answered.
  const [pending, setPending] = useState({});
  const airing = useRef(new Set());

  const base = `${API}/${kind}/${ownerRef}/overlays/`;

  const load = useCallback(async () => {
    if (!ownerRef || !token) return;
    try {
      const res = await fetch(`${API}/${kind}/${ownerRef}/overlays/`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json().catch(() => ({}));
      setLoadFailed(data?.status !== 'success');
      if (data?.status === 'success') {
        setError('');
        setRows(data.data?.overlays || []);
        setPrompts(data.data?.prompts || null);
        setFieldHelp(data.data?.field_help || []);
        setRepeatHelp(data.data?.repeat_help || []);
      } else {
        setError(apiMessage(tt, data, 'overlay.loadFailed', 'Could not load your overlays.'));
      }
    } catch {
      setLoadFailed(true);
      setError(tt('overlay.loadFailed', 'Could not load your overlays.'));
    } finally {
      // Always, so a failure shows the message instead of spinning for ever.
      setLoading(false);
    }
  }, [kind, ownerRef, token, tt]);

  useEffect(() => { load(); }, [load]);

  const patchRow = (id, patch) => setRows((list) => list.map(
    (r) => (r.id === id ? { ...r, ...patch } : r)));
  const say = (id, text) => setCardError((was) => ({ ...was, [id]: text }));

  /** One press against one file: every answer is read, and a refusal is said
   * beside the thing pressed. */
  const press = async (id, path, options) => {
    say(id, '');
    try {
      const res = await fetch(`${base}${id}/${path}`, {
        ...options,
        headers: {
          Authorization: `Bearer ${token}`,
          ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        },
      });
      const data = await res.json().catch(() => ({}));
      if (data?.status === 'success') return data;
      say(id, apiMessage(tt, data, 'overlay.airFailed', 'That did not change. Try again.'));
    } catch {
      say(id, tt('overlay.airFailed', 'That did not change. Try again.'));
    }
    return null;
  };

  // On air means Program. The tile changes at once and settles with the server.
  const setOnAir = async (id, on) => {
    if (airing.current.has(id)) return;
    airing.current.add(id);
    setPending((was) => ({ ...was, [id]: on }));
    const answer = await press(id, 'on-air/', { method: 'POST', body: JSON.stringify({ on }) });
    if (answer?.data?.overlay) patchRow(id, answer.data.overlay);
    await onChanged?.();
    setPending((was) => { const next = { ...was }; delete next[id]; return next; });
    airing.current.delete(id);
  };

  // The file's own link, apart from Program.
  const setHidden = async (id, hidden) => {
    const answer = await press(id, 'animation/', {
      method: 'POST', body: JSON.stringify({ action: hidden ? 'hide' : 'show' }),
    });
    if (answer) { patchRow(id, { on_air: !hidden }); onChanged?.(); }
  };

  const remove = async (id) => {
    setBusy(true);
    const answer = await press(id, '', { method: 'DELETE' });
    if (answer) { await load(); onChanged?.(); }
    setBusy(false);
  };

  // Why a file would be refused, told before it is sent. The limits are the
  // plan's answer and the words are the ones the server's own refusal uses.
  const localRefusal = (file, plan) => {
    const name = file.name.toLowerCase();
    if (!(plan.accepted || []).some((ending) => name.endsWith(ending))) {
      return apiMessage(tt, { status: 'error', code: 'NOT_HTML' },
        'overlay.failed', 'That did not upload.');
    }
    if (plan.max_bytes && file.size > plan.max_bytes) {
      const max = Math.floor(plan.max_bytes / 1024 / 1024);
      return apiMessage(tt, { status: 'error', code: 'TOO_LARGE', data: { max_mb: max } },
        'overlay.failed', 'That did not upload.');
    }
    return '';
  };

  // One after another, never all at once: the API has a rate limit. A refused
  // file does not stop the rest.
  const send = async (lines) => {
    const list = lines.map((line) => ({ ...line }));
    const show = (state) => setBatch({ state, lines: list.map((line) => ({ ...line })) });
    setBusy(true);
    for (const line of list) {
      if (line.status !== 'waiting') continue;
      line.status = 'sending';
      show('sending');
      const replace = line.replaces && !line.asNew;
      const body = new FormData();
      body.append('file', line.file);
      if (!replace) body.append('name', line.name);
      try {
        const res = await fetch(replace ? `${base}${line.replaces.id}/file/` : base, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
          body,
        });
        const data = await res.json().catch(() => ({}));
        if (data?.status === 'success') {
          line.status = 'done';
          line.replaced = !!replace;
          if (replace) newFile(line.replaces.id);
          line.notes = data.data?.overlay?.notes || [];
        } else {
          line.status = 'refused';
          line.reason = apiMessage(tt, data, 'overlay.failed', 'That did not upload.');
        }
      } catch {
        line.status = 'refused';
        line.reason = tt('overlay.failed', 'That did not upload.');
      }
    }
    show('done');
    setBusy(false);
    await load();
    bump();
    onChanged?.();
  };

  // Ask the server which of these names replace an overlay, then send. When one
  // does, the organiser sees it first and can keep both instead.
  const choose = async (fileList) => {
    const files = Array.from(fileList || []);
    if (picker.current) picker.current.value = '';
    if (!files.length || busy || !token) return;
    setBusy(true);
    setError('');
    setBatch({ state: 'planning', lines: [] });
    let plan = null;
    let refusal = '';
    try {
      const res = await fetch(`${base}plan/`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ names: files.map((file) => file.name) }),
      });
      const data = await res.json().catch(() => ({}));
      if (data?.status === 'success') plan = data.data;
      else refusal = apiMessage(tt, data, 'overlay.failed', 'That did not upload.');
    } catch {
      refusal = tt('overlay.failed', 'That did not upload.');
    }
    setBusy(false);
    if (!plan) {
      setBatch(null);
      setError(refusal);
      return;
    }
    // Two chosen files with one name cannot both take the same link, so only
    // the first starts as the replacement.
    const taken = new Set();
    const lines = files.map((file, i) => {
      const replaces = plan.files?.[i]?.replaces || null;
      const reason = localRefusal(file, plan);
      const asNew = !!replaces && taken.has(replaces.id);
      if (replaces && !reason) taken.add(replaces.id);
      return { file, name: file.name, replaces, asNew, reason,
               status: reason ? 'refused' : 'waiting' };
    });
    if (lines.some((l) => l.status === 'waiting' && l.replaces)) {
      setBatch({ state: 'review', lines });
    } else {
      await send(lines);
    }
  };

  // Only one chosen file can take a link: switching one to replace moves every
  // other file aimed at the same overlay back to new.
  const keepBoth = (index) => setBatch((was) => {
    const picked = was.lines[index];
    return {
      ...was,
      lines: was.lines.map((l, i) => {
        if (i === index) return { ...l, asNew: !l.asNew };
        if (picked.asNew && l.replaces && l.replaces.id === picked.replaces.id) {
          return { ...l, asNew: true };
        }
        return l;
      }),
    };
  });

  // A new file behind the same link, or the old one put back.
  const changeFile = async (id, path, body, done) => {
    setCardBusy((was) => ({ ...was, [id]: true }));
    setCardError((was) => ({ ...was, [id]: '' }));
    let refusal = '';
    try {
      const res = await fetch(`${base}${id}/${path}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body,
      });
      const data = await res.json().catch(() => ({}));
      if (data?.status === 'success') {
        showToast?.(done);
        newFile(id);
        await load();
        bump();
        onChanged?.();
      } else {
        refusal = apiMessage(tt, data, 'overlay.failed', 'That did not upload.');
      }
    } catch {
      refusal = tt('overlay.failed', 'That did not upload.');
    }
    setCardBusy((was) => ({ ...was, [id]: false }));
    if (refusal) setCardError((was) => ({ ...was, [id]: refusal }));
  };

  // Where an uploaded file sits on the frame. `as_designed` means untouched:
  // the file is served byte for byte as it was uploaded.
  const sit = async (row, patch) => {
    setBusy(true);
    const answer = await press(row.id, '', {
      method: 'POST',
      body: JSON.stringify({ options: { ...(row.presentation || {}), ...patch } }),
    });
    if (answer) { await load(); bump(); }
    setBusy(false);
  };

  return {
    rows, prompts, fieldHelp, repeatHelp, busy, loading, error, loadFailed, load,
    picker, batch, setBatch, choose, send, keepBoth, cardBusy, cardError, fileRev, rev, bump,
    pending, patchRow, setOnAir, setHidden, remove, changeFile, sit, changed: onChanged,
  };
}

//: How many of the organiser's own are named before "Show all".
const OWN_FIRST = 6;

// The organiser's own overlays, ahead of the ready ones (inbox 725).
function Yours({ rows, onOpen }) {
  const tt = useT();
  const [all, setAll] = useState(false);
  const own = [...rows].sort((a, b) => b.id - a.id);
  if (!own.length) return null;
  return (
    <>
      <h4 className={styles.subTitle}>{tt('library.yours', 'Your overlays')}</h4>
      <div className={styles.rowActions}>
        {(all ? own : own.slice(0, OWN_FIRST)).map((row) => (
          <button key={row.id} type="button" className={styles.ghostSmall} onClick={() => onOpen(row.id)}>
            {row.name}
          </button>
        ))}
        {own.length > OWN_FIRST && (
          <button type="button" className={styles.ghostSmall} aria-expanded={all} onClick={() => setAll(!all)}>
            {all
              ? tt('library.showFewer', 'Show fewer')
              : tt('library.showAllCount', 'Show all {count}').replace('{count}', () => String(own.length))}
          </button>
        )}
      </div>
    </>
  );
}

/** Upload files. Under the box come the organiser's own, then `children`, the
 * shelf of ready ones. */
export function AddOverlay({ ov, kind, token, onOpen, children }) {
  const tt = useT();
  const [dragging, setDragging] = useState(false);
  const { batch, busy, picker, choose, send, keepBoth, setBatch } = ov;
  return (
    <div className={styles.addBox}>
      <p className={styles.hint}>
        {kind === 'event'
          ? tt('production.uploadHintEvent', 'An HTML file gets its own link and fills itself from this event.')
          : tt('production.uploadHint', 'An HTML file gets its own link and fills itself from this tournament. Add ?t=TAG to point one at a team.')}
      </p>
      <div
        className={dragging ? styles.dropOn : styles.drop}
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) setDragging(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          choose(e.dataTransfer.files);
        }}
      >
        <p className={styles.dropText}>
          {tt('overlay.dropHere', 'Drop your HTML files here, or choose them. Several at once is fine.')}
        </p>
        <input
          ref={picker}
          className={styles.file}
          type="file"
          multiple
          accept=".html,.htm"
          aria-label={tt('overlay.chooseMany', 'Choose HTML files')}
          onChange={(e) => choose(e.target.files)}
          disabled={busy || !token}
        />
      </div>

      {ov.error && <p className={styles.error} role="alert">{ov.error}</p>}

      {batch && (
        <div className={styles.batch} aria-live="polite">
          {batch.state === 'planning' && (
            <p className={styles.muted}>{tt('overlay.batch.planning', 'Checking your files.')}</p>
          )}
          {batch.lines.map((line, i) => {
            const replaces = line.replaces && !line.asNew;
            return (
              <div key={`${line.name}-${i}`} className={styles.line}>
                <div className={styles.lineHead}>
                  <span className={styles.lineName}>{line.name}</span>
                  <span className={styles[`status_${line.status}`]}>
                    {tt(LINE_STATUS[line.status].key, LINE_STATUS[line.status].fallback)}
                  </span>
                </div>
                <div className={styles.lineHead}>
                  <span className={styles.lineWhat}>
                    {replaces
                      ? tt('overlay.batch.replaces', 'Replaces {name} (its link stays)')
                        .replace('{name}', () => line.replaces.name)
                      : line.status === 'refused' ? '' : tt('overlay.batch.new', 'New')}
                  </span>
                  {batch.state === 'review' && line.replaces && line.status === 'waiting' && (
                    <button type="button"
                            className={line.asNew ? styles.chipOn : styles.ghostSmall}
                            aria-pressed={line.asNew}
                            onClick={() => keepBoth(i)}>
                      {tt('overlay.batch.asNew', 'Add as a new one instead')}
                    </button>
                  )}
                </div>
                {line.reason && <p className={styles.error}>{line.reason}</p>}
                <Notes notes={line.notes} tt={tt} />
              </div>
            );
          })}
          {batch.state === 'review' && (
            <div className={styles.rowActions}>
              <button type="button" className={styles.copySmall} onClick={() => send(batch.lines)}>
                {tt('overlay.batch.send', 'Upload these files')}
              </button>
              <button type="button" className={styles.ghostSmall} onClick={() => setBatch(null)}>
                {tt('overlay.batch.cancel', 'Cancel')}
              </button>
            </div>
          )}
          {batch.state === 'done' && (
            <div className={styles.lineHead}>
              <strong className={styles.lineName}>
                {tt('overlay.batch.summary', '{added} added, {replaced} replaced, {refused} refused')
                  .replace('{added}', batch.lines.filter((l) => l.status === 'done' && !l.replaced).length)
                  .replace('{replaced}', batch.lines.filter((l) => l.status === 'done' && l.replaced).length)
                  .replace('{refused}', batch.lines.filter((l) => l.status === 'refused').length)}
              </strong>
              <button type="button" className={styles.ghostSmall} onClick={() => setBatch(null)}>
                {tt('overlay.batch.clear', 'Clear the list')}
              </button>
            </div>
          )}
        </div>
      )}

      {onOpen && <Yours rows={ov.rows} onOpen={onOpen} />}

      {children && (
        <>
          <h4 className={styles.subTitle}>{tt('overlay.templates', 'Start from one of ours')}</h4>
          {children}
        </>
      )}
    </div>
  );
}

/** The names a file can show, in the vocabulary's own groups. */
export function Vocabulary({ fields, repeats }) {
  const tt = useT();
  const [find, setFind] = useState('');
  const [open, setOpen] = useState('');
  const all = [...fields, ...repeats];
  const found = all.filter((f) => !find.trim() || fuzzyMatches(find, `${f.detail} ${f.name}`));
  const groups = [...new Set(found.map((f) => f.group || ''))];
  return (
    <div className={styles.fieldBox}>
      <p className={styles.promptIntro}>
        {tt('production.namesIntro', 'You only need these if you write the file yourself. The prompt already carries them.')}
      </p>
      <input type="search" className={styles.find} value={find}
             placeholder={tt('production.namesFind', 'Find')}
             aria-label={tt('production.namesFind', 'Find')}
             onChange={(e) => setFind(e.target.value)} />
      {groups.map((group) => {
        const lines = found.filter((f) => (f.group || '') === group);
        const shown = Boolean(find.trim()) || open === group;
        return (
          <div key={group} className={styles.nameGroup}>
            <button type="button" className={styles.groupBtn} aria-expanded={shown}
                    onClick={() => setOpen(open === group ? '' : group)}>
              <span>{group}</span>
              <span className={styles.muted}>{lines.length}</span>
            </button>
            {shown && (
              <div className={styles.fieldRows}>
                {lines.map((f) => (
                  <div key={f.name} className={styles.fieldRow}>
                    <span className={styles.fieldDetail}>{f.detail}</span>
                    <code className={styles.fieldName}>{f.name}</code>
                    {f.fields && <span className={styles.muted}>{f.fields.join(', ')}</span>}
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })}
      {groups.length === 0 && (
        <p className={styles.muted}>{tt('production.namesNone', 'No name is called anything like that.')}</p>
      )}
    </div>
  );
}

// What the file fills, in the vocabulary's own words.
function Fills({ names, help }) {
  const tt = useT();
  const [all, setAll] = useState(false);
  const words = fillWords(names, help, tt);
  if (!words.length) return null;
  const more = words.length - OWN_FIRST;
  return (
    <p className={styles.boundFields}>
      {tt('overlay.fills', 'Fills')}
      {': '}
      {(all ? words : words.slice(0, OWN_FIRST)).join('; ')}
      {' '}
      {more > 0 && (
        <button type="button" className={styles.ghostSmall} aria-expanded={all} onClick={() => setAll(!all)}>
          {all
            ? tt('library.showFewer', 'Show fewer')
            : tt('overlay.fillsMore', 'and {count} more').replace('{count}', () => String(more))}
        </button>
      )}
    </p>
  );
}

/** Everything about one file, opened under its tile. */
export function UploadSettings({ ov, row, kind, ownerRef, token, onDirtyChange, startOpen = false }) {
  const tt = useT();
  const cardPicker = useRef(null);
  const [confirming, setConfirming] = useState(false);
  const { busy, cardBusy, sit } = ov;
  const waiting = busy || !!cardBusy[row.id];
  const binding = {
    marked: kind === 'event'
      ? tt('overlay.bindingMarkedEvent', 'Follows the event')
      : tt('overlay.bindingMarked', 'Follows the tournament'),
    scripted: tt('overlay.bindingScripted', 'Draws itself from the data'),
    none: tt('overlay.bindingNone', 'Not connected yet'),
  };
  // Another file opens the editor afresh, so unsaved work in it is asked about.
  const editor = useRef('');
  const anotherFile = (door, body, said) => askToLeave(
    () => ov.changeFile(row.id, door, body, said), [editor.current]);
  const replaceWith = (file) => {
    if (cardPicker.current) cardPicker.current.value = '';
    if (!file) return;
    const body = new FormData();
    body.append('file', file);
    anotherFile('file/', body, tt('overlay.replaced', 'File replaced. The link stays.'));
  };
  return (
    <div className={styles.settings}>
      <Notes notes={row.notes} tt={tt} />
      <p className={styles.boundTo}>
        {binding[row.binding] || row.binding}
        {row.bound_to ? `: ${row.bound_to}` : ''}
      </p>
      <Fills names={row.bound_fields} help={[...ov.fieldHelp, ...ov.repeatHelp]} />

      {/* Element by element wiring to the tournament or event (B9). */}
      {token && (
        <DesignBinder key={ov.fileRev[row.id] || 0} kind={kind} ownerRef={ownerRef} overlayId={row.id} token={token}
                      filled={row.bound_fields}
                      url={row.url} scripted={row.binding === 'scripted'} startOpen={startOpen} onSaved={() => { ov.bump(); ov.load(); }}
                      onAir={row.on_air} animationControls={false}
                      onDirtyChange={(d, id) => { editor.current = id; onDirtyChange?.(d, id); }} />
      )}
      <OverlayAnimationControls kind={kind} ownerRef={ownerRef} overlayId={row.id} token={token}
                                onAir={row.on_air}
                                onAnimation={(a) => { ov.patchRow(row.id, { on_air: !a?.hidden }); ov.changed?.(); }} />

      <input ref={cardPicker} type="file" accept=".html,.htm" hidden
             onChange={(e) => replaceWith(e.target.files?.[0])} />
      <div className={styles.rowActions}>
        <button type="button" className={styles.ghostSmall} disabled={waiting}
                onClick={() => cardPicker.current?.click()}>
          {cardBusy[row.id]
            ? tt('overlay.batch.sending', 'Sending')
            : tt('overlay.replaceFile', 'Replace the file (the link stays)')}
        </button>
        {row.can_undo && (
          <button type="button" className={styles.ghostSmall} disabled={waiting}
                  onClick={() => anotherFile('file/undo/', undefined,
                    tt('overlay.putBackDone', 'The previous file is back.'))}>
            {tt('overlay.putBack', 'Put the previous file back')}
          </button>
        )}
        {confirming
          ? <>
              <button type="button" className={styles.danger} disabled={busy}
                      onClick={() => { setConfirming(false); ov.remove(row.id); }}>
                {tt('overlay.removeConfirm', 'Remove it? Its URL stops working.')}
              </button>
              <button type="button" className={styles.ghostSmall} onClick={() => setConfirming(false)}>
                {tt('overlay.keep', 'Keep it')}
              </button>
            </>
          : <button type="button" className={styles.ghostSmall} disabled={busy}
                    onClick={() => setConfirming(true)}>
              {tt('overlay.remove', 'Remove')}
            </button>}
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


      {/* Words on top of a file somebody designed themselves. */}
      <TextLayerEditor ownerKind={kind} ownerRef={ownerRef} overlayId={row.id} />

      <div className={styles.linkBox}>
        <code className={styles.url}>{row.url}</code>
        <p className={styles.hint}>
          {tt('production.hideHint', 'Hiding the link blanks it in every source that shows it. Add ?always to a link that must never hide.')}
        </p>
        <button type="button" className={styles.ghostSmall}
                onClick={() => ov.setHidden(row.id, row.on_air !== false)}>
          {row.on_air !== false
            ? tt('production.hideLink', 'Hide its own link')
            : tt('production.showLink', 'Show it')}
        </button>
      </div>
    </div>
  );
}
