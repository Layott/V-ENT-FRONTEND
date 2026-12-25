'use client';

// The editor for one of V-ENT's own graphics (inbox 390, 725 to 728).
//
// CEO, 30 September 2026: "they can upload a logo and make it the offical logo
// on the overlay and it will join the animation, or text, or change the color
// of the overlay or design to what they want or edit what shows where."
//
// Every change redraws the preview at once, from the same template the browser
// source uses (inbox 392). Nothing reaches the air until Save. The look is
// changed with the same parts as an uploaded overlay's editor: choose a piece
// in the picture or in the list, or add one. The downloads are made here, in
// the organiser's browser: a PNG of the resting frame, and a WebM with a real
// alpha channel, which OBS takes as a stinger transition.
//
// A setting that follows the broadcast's overlay style (inbox 393) says so, and
// once changed here it offers the way back.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useT } from '@/i18n/LanguageProvider';
import { formatNumber } from '@/lib/datetime';
import DesignedCanvas from './DesignedCanvas';
import { DESIGNS } from '@/lib/overlays';
import { paramsFor, prepare, recordWebm, saveBlob, sizeOf, stillPng, timing } from '@/lib/overlays/engine';
import { Field, FieldControl } from './designFields';
import {
  canvasPoint, designForSave, graphicPieces, hitPiece, originalLook, sameDesign, wordsField,
} from './designerModel';
import LookPanel from '@/components/overlays/LookPanel';
import { ColourChoice, FontSelect, Group } from '@/components/overlays/controls';
import { newPiece, pieceNameOf } from '@/components/overlays/editorPieces';
import useShowKit from '@/components/overlays/useShowKit';
import { commit, mapHistory, start, undo } from '@/components/overlays/history';
import {
  addedSelector, adoptSaved, kitStyle, moveBy, rebase, removeAdded,
} from '@/components/overlays/lookModel';
import { refusalText } from '@/components/overlays/refusal';
import { useUnsaved } from '@/components/overlays/leaveGuard';
import chips from './on-air-picker.module.css';
import panel from './studio-panel.module.css';
import styles from './overlay-designer.module.css';

// `mayDownload` is the one switch for the downloads. CEO, 30 September 2026
// (inbox 391): downloading these will be a premium feature once the set-up is
// done, so the gate goes in the caller, in one place, when premium is ready.
export default function OverlayDesigner({ kind, element, style, ownerKind, ownerRef, token, name, onSave, onPlayOnAir, live, mayDownload = true }) {
  const tt = useT();
  const template = DESIGNS[kind];
  const stored = element?.payload?.design;
  const storedKey = JSON.stringify(stored || {});
  // What the draft was made from, and the version a save says it was made from.
  const [base, setBase] = useState(() => ({ design: stored || {}, version: element?.design_version || '' }));
  const [hist, setHist] = useState(() => start({ design: stored || {} }));
  const draft = hist.now.design;
  const [selected, setSelected] = useState(null);
  const [said, setSaid] = useState({});
  const [theirs, setTheirs] = useState(null); // somebody else saved since
  const [replay, setReplay] = useState(0);
  const [busy, setBusy] = useState('');
  const [progress, setProgress] = useState(0);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const uploadFor = useRef('');
  const fileRef = useRef(null);
  const boxes = useRef([]);
  const drag = useRef(null);
  const [uploading, setUploading] = useState(false);
  const show = useShowKit(ownerKind, ownerRef, token);
  const assets = show.assets;

  const dirty = !sameDesign(draft, base.design);
  // A save elsewhere (another operator, a second tab) lands here when nothing
  // has been changed; changes are never overwritten under somebody's hands.
  useEffect(() => {
    if (dirty || storedKey === JSON.stringify(base.design)) return;
    const design = JSON.parse(storedKey);
    setBase({ design, version: element?.design_version || '' });
    setHist(start({ design }));
  }, [storedKey, element?.design_version]); // eslint-disable-line react-hooks/exhaustive-deps

  const edit = useCallback((change, tag) => {
    setNote('');
    setHist((h) => commit(h, { design: change(h.now.design) }, tag));
  }, []);
  // The look panel speaks of looks and wiring; a graphic has no wiring.
  const editLooks = useCallback((change, tag) => edit((design) => designForSave({
    ...design, looks: change({ looks: design.looks || {}, wiring: {} }).looks,
  }), tag), [edit]);
  const set = useCallback((key, value, tag = key) => edit((d) => ({ ...d, [key]: value }), tag), [edit]);
  const unset = (key) => edit((d) => { const next = { ...d }; delete next[key]; return next; });

  const kitValues = useMemo(() => kitStyle(show.kit), [show.kit]);
  const params = useMemo(() => (template ? paramsFor(template, draft, style, kitValues) : {}), [template, draft, style, kitValues]);
  const looks = useMemo(() => draft.looks || {}, [draft]);
  const pieces = useMemo(() => (template ? graphicPieces(template, looks, said, params) : []), [template, looks, said, params]);

  const onDrawn = useCallback((drawn, lines) => {
    boxes.current = drawn;
    setSaid((now) => (JSON.stringify(now) === JSON.stringify(lines) ? now : lines));
  }, []);

  const save = async () => {
    setBusy('save'); setError(''); setNote('');
    const sent = designForSave(draft);
    const answer = await onSave({ design: sent, version: base.version });
    setBusy('');
    if (!answer.ok) {
      setError(refusalText(tt, { code: answer.body?.code, body: answer.body }, 'overlay.airFailed',
        'That did not change. Try again.', { pieces, pieceName }));
      setTheirs(answer.body?.code === 'CHANGED_SINCE_YOU_OPENED' ? answer.body.data?.detail || null : null);
      return false;
    }
    const row = answer.body.data?.session?.elements?.[kind] || {};
    const got = row.payload?.design || {};
    // The server numbers added pieces: every step of undo takes the numbers.
    const { rename, selectorOf } = adoptSaved(sent.looks || {}, got.looks || {}, {});
    setHist((h) => ({
      ...mapHistory(h, (step) => ({ design: designForSave({ ...step.design, looks: rename(step.design.looks || {}) }) })),
      now: { design: got },
    }));
    setSelected((x) => (x ? selectorOf(x) : x));
    setBase({ design: got, version: row.design_version || '' });
    setTheirs(null);
    setNote(live ? tt('overlay.savedLive', 'Saved. The overlay on air has changed.') : tt('overlay.saved', 'Saved.'));
    return true;
  };

  const bringIn = () => {
    const merged = designForSave(rebase(base.design, draft, theirs.design || {}));
    setBase({ design: theirs.design || {}, version: theirs.version });
    edit(() => merged);
    setTheirs(null);
    setError('');
  };

  const discard = () => { setHist(start({ design: base.design })); setError(''); setNote(''); setTheirs(null); };
  useUnsaved(dirty, { save, discard });

  if (!template) return null;
  const { total, rest } = timing(template, params);

  function pieceName(p) {
    if (p.added) return pieceNameOf(tt, p);
    const field = template.fields.find((f) => f.key === p.id);
    if (field) return tt(field.label[0], field.label[1]);
    if (p.id === 'note') return tt('overlay.piece.note', 'Panel under the words');
    if (p.id === 'word') return tt('overlay.piece.word', 'The big word');
    if (p.id === 'middle') return tt('overlay.piece.middle', 'Middle (VS or score)');
    return p.id;
  }

  const onFile = async (file) => {
    const key = uploadFor.current;
    if (fileRef.current) fileRef.current.value = '';
    if (!file || !key) return;
    setError(''); setNote(''); setUploading(true);
    const { asset, failed } = await show.upload(file);
    setUploading(false);
    if (asset) {
      set(key, String(asset.id));
      setNote(tt('overlay.designer.uploaded', 'Uploaded. It is in the preview; press Save to put it on the overlay.'));
    } else {
      setError(refusalText(tt, failed, 'media.addFailed', 'That file was not added.'));
    }
  };

  const exportAs = async (what) => {
    setBusy(what); setError(''); setNote(''); setProgress(0);
    try {
      const prepared = await prepare(template, params, assets);
      const file = name || kind;
      if (what === 'png') {
        saveBlob(await stillPng(template, params, prepared), `${file}.png`);
      } else {
        const blob = await recordWebm(template, params, prepared, { onProgress: setProgress });
        saveBlob(blob, `${file}.webm`);
        if (kind === 'transition') {
          setNote(tt('overlay.stingerNote', 'Saved. In OBS: Scene Transitions, add Stinger, pick this file, Transition Point {ms} milliseconds.')
            .replace('{ms}', formatNumber(rest)));
        }
      }
    } catch {
      setError(tt('overlay.exportFailed', 'That could not be made in this browser. Try Chrome, and keep this tab in front while it records.'));
    } finally {
      setBusy('');
    }
  };

  /* Choosing a piece in the picture, and dragging it. */
  const size = sizeOf(template, params);
  const at = (e) => canvasPoint(e.currentTarget.getBoundingClientRect(), size, e.clientX, e.clientY);
  const pointer = {
    onPointerDown: (e) => {
      const point = at(e);
      const hit = hitPiece(boxes.current, point.x, point.y);
      if (!hit) return;
      setSelected(hit);
      // A finger scrolls the page until the piece is chosen; the next press drags it.
      if (e.pointerType !== 'mouse' && hit !== selected) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      drag.current = { selector: hit, x: point.x, y: point.y };
    },
    onPointerMove: (e) => {
      const from = drag.current;
      if (!from) return;
      const point = at(e);
      const dx = Math.round(point.x - from.x);
      const dy = Math.round(point.y - from.y);
      if (!dx && !dy) return;
      drag.current = { ...from, x: from.x + dx, y: from.y + dy };
      editLooks((now) => ({ ...now, looks: moveBy(now.looks, from.selector, dx, dy) }), `drag:${from.selector}`);
    },
    onPointerUp: () => { drag.current = null; },
    onPointerCancel: () => { drag.current = null; },
  };

  const showKit = {
    kit: show.kit, builtin: show.builtin, assets, logos: show.logos, looks, size: undefined,
  };

  const setting = (f) => {
    const id = `ov-${kind}-${f.key}`;
    const label = tt(f.label[0], f.label[1]);
    const own = Object.prototype.hasOwnProperty.call(draft, f.key);
    const back = own
      ? <button type="button" className={styles.linkBtn} onClick={() => unset(f.key)}>{tt('overlay.useStyle', 'Use the overlay style')}</button>
      : <span className={styles.fromStyle}>{tt('overlay.fromStyle', 'From the overlay style')}</span>;
    if (f.type === 'colour') {
      return (
        <div key={f.key} className={styles.block}>
          <Group label={label}>
            <ColourChoice label={label} value={own ? draft[f.key] : ''} kit={show.kit} looks={looks}
                          ownLabel={f.role ? tt('overlay.fromStyle', 'From the overlay style') : ''}
                          onChange={(v) => (v ? set(f.key, v) : unset(f.key))} />
          </Group>
        </div>
      );
    }
    if (f.type === 'font') {
      return (
        <div key={f.key} className={styles.block}>
          <FontSelect label={label} value={own ? draft[f.key] : ''} kit={show.kit} builtin={show.builtin} assets={assets}
                      ownLabel={f.role ? tt('overlay.fromStyle', 'From the overlay style') : ''}
                      onChange={(v) => (v ? set(f.key, v) : unset(f.key))} />
        </div>
      );
    }
    return (
      <Field key={f.key} id={id} type={f.type} label={label} extra={f.role ? back : null}>
        <FieldControl id={id} type={f.type} value={params[f.key]} label={label} choices={f.choices}
                      assets={assets} uploading={uploading}
                      libraryError={show.failed ? tt('overlay.libraryFailed', 'Your uploaded pictures could not be loaded. The V-ENT logo still works; try again in a moment.') : ''}
                      onPickFile={() => { uploadFor.current = f.key; fileRef.current?.click(); }}
                      onChange={(v) => set(f.key, v)} />
      </Field>
    );
  };

  const graphic = {
    words: (piece) => {
      const field = wordsField(template, piece.id);
      return field ? { value: String(params[field.key] ?? ''), onChange: (v) => set(field.key, v, `words:${field.key}`) } : null;
    },
  };

  return (
    <div className={styles.designer}>
      <div className={styles.previewWrap}>
        <DesignedCanvas kind={kind} design={draft} style={style} assets={assets} kit={kitValues} playKey={replay}
                        className={selected ? styles.previewDrag : styles.preview} title={tt('overlay.preview', 'Preview')}
                        mark={selected || ''} onDrawn={onDrawn} on={pointer}
                        // A transition ends see-through: with a piece chosen, its
                        // covering frame is held so there is something to press.
                        still={kind === 'transition' && !!selected} />
      </div>
      <div className={styles.previewBar}>
        <button type="button" className={panel.ghost} onClick={() => { setSelected(null); setReplay((n) => n + 1); }}>
          {tt('overlay.replay', 'Play again')}
        </button>
        <button type="button" className={panel.ghost} disabled={!hist.past.length} onClick={() => setHist(undo)}>
          {tt('design.undo', 'Undo')}
        </button>
        <span className={styles.timing}>
          {kind === 'transition'
            ? tt('overlay.timingTransition', '{total} ms, covers the screen at {rest} ms')
              .replace('{total}', formatNumber(total)).replace('{rest}', formatNumber(rest))
            : tt('overlay.timing', 'Arrives in {total} ms').replace('{total}', formatNumber(total))}
        </span>
      </div>
      <p className={chips.sub}>{tt('overlay.pressPiece', 'Press a piece in the picture to change it, and drag it to move it.')}</p>

      <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" hidden
             onChange={(e) => onFile(e.target.files?.[0])} />

      <LookPanel
        pieces={pieces} selected={selected} onSelect={setSelected} pieceName={pieceName}
        onAdd={(what) => {
          const made = newPiece(tt, looks, what);
          editLooks((now) => ({ ...now, looks: made.looks }));
          setSelected(addedSelector(made.id));
        }}
        pagePalette={null} piecePalette={null} looks={looks} wiring={{}} show={showKit} edit={editLooks}
        upload={show.upload} fields={[]} values={{}} ownWords={null} fresh="" graphic={graphic}
        onRemoveAdded={(id) => {
          editLooks((now) => ({ ...now, ...removeAdded(now.looks, {}, id) }));
          setSelected(null);
        }}
        onReset={() => { edit((d) => originalLook(template, d)); setSelected(null); }}
        backAsk={tt('overlay.backAsk', 'Go back to the original look? Every change to colours, fonts, positions and the pieces you added comes off. Words and pictures stay.')}
        whole={<div className={panel.fields}>{template.fields.map(setting)}</div>}
      />

      {error && <p className={panel.error} role="alert">{error}</p>}
      {theirs && (
        <div className={chips.chips}>
          <button type="button" className={panel.ghost} onClick={bringIn}>
            {tt('overlay.bringIn', 'Bring in their changes and keep mine')}
          </button>
        </div>
      )}
      {note && <p className={styles.note} role="status">{note}</p>}

      <div className={styles.actions}>
        <button type="button" className={panel.primary} disabled={Boolean(busy) || !dirty} onClick={save}>
          {busy === 'save' ? tt('overlay.saving', 'Saving…') : (live ? tt('studio.update', 'Update on air') : tt('studio.save', 'Save'))}
        </button>
        {dirty && (
          <button type="button" className={panel.ghost} disabled={Boolean(busy)} onClick={discard}>
            {tt('ui.cancel.77df', 'Cancel')}
          </button>
        )}
        {kind === 'transition' && live && onPlayOnAir && (
          <button type="button" className={panel.ghost} disabled={Boolean(busy)} onClick={onPlayOnAir}>
            {tt('overlay.playOnAir', 'Play it on air')}
          </button>
        )}
        {!mayDownload && (
          <p className={styles.timing}>
            {tt('overlay.downloadsPremium', 'Downloading overlays as pictures and videos is part of V-ENT premium.')}{' '}
            <Link href="/premium" className={styles.linkBtn}>{tt('premium.seeWhatItCosts', 'See what premium costs')}</Link>
          </p>
        )}
        {mayDownload && <>
        <button type="button" className={panel.ghost} disabled={Boolean(busy)} onClick={() => exportAs('png')}>
          {busy === 'png' ? tt('overlay.making', 'Making…') : tt('overlay.downloadPng', 'Download picture (PNG)')}
        </button>
        <button type="button" className={panel.ghost} disabled={Boolean(busy)} onClick={() => exportAs('webm')}>
          {busy === 'webm'
            ? tt('overlay.recording', 'Recording {n}%').replace('{n}', String(Math.round(progress * 100)))
            : tt('overlay.downloadVideo', 'Download video (see-through WebM)')}
        </button>
        </>}
      </div>
    </div>
  );
}
