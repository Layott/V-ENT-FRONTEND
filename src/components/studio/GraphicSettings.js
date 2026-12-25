'use client';

// One V-ENT graphic's settings, opened under its tile: what it says, how it
// moves, and words on top. A designed overlay has its own editor.

import { useT } from '@/i18n/LanguageProvider';
import { isDesigned } from '@/lib/overlays';
import TextLayerEditor from './TextLayerEditor';
import OverlayDesigner from './OverlayDesigner';
import styles from './studio-panel.module.css';

export default function GraphicSettings({
  kind, ownerRef, token, live, elementKind, label, fields, auto, entries, exits, places,
  draft, setDraft, busy, push, saveDesign, numberFrom,
}) {
  const tt = useT();
  const el = live.elements?.[elementKind] || {};
  const values = { ...(el.payload || {}), ...(draft[elementKind] || {}) };
  const dirty = Boolean(draft[elementKind] && Object.keys(draft[elementKind]).length);
  const AUTO = auto;
  const ENTRY = entries;
  const EXIT = exits;
  const PLACE = places;
  const ref = ownerRef;

  if (isDesigned(elementKind)) {
    return (
    <OverlayDesigner
      kind={elementKind}
      element={el}
      style={live.style}
      live={el.active}
      mayDownload={Boolean(live.may_download_overlays)}
      token={token}
      ownerKind={kind}
      ownerRef={ref}
      name={`${live.name || ''} ${label}`.trim()}
      onSave={({ design, version }) => saveDesign(elementKind, design, version)}
      onPlayOnAir={() => push(elementKind, { payload: { play: (Number(el.payload?.play) || 0) + 1 } })}
    />
    );
  }

  return (
    <>
      <p className={styles.elUrl}>{live.permanent_urls?.[elementKind]}</p>
      {fields.length === 0 && AUTO[elementKind] && (
        <p className={styles.hint}>{AUTO[elementKind]}</p>
      )}

      {fields.length > 0 && (
        <div className={styles.fields}>
          {fields.map((f) => (
            <label key={f.key} className={styles.field}>
              <span className={styles.fieldLabel}>
                {f.label}
              </span>
              {/* A field with a fixed set of answers is a choice,
                  not a text box. An operator mid-broadcast should
                  not be able to put "playerz" in a payload and
                  spend the next two minutes wondering why the
                  graphic will not change. */}
              {f.choices ? (
                <select className={styles.select}
                        value={values[f.key] ?? ''}
                        onChange={(e) => setDraft((d) => ({
                          ...d,
                          [elementKind]: { ...(d[elementKind] || {}), [f.key]: e.target.value },
                        }))}>
                  {f.choices.map((c) => (
                    <option key={c.value} value={c.value}>{c.label}</option>
                  ))}
                </select>
              ) : (
                <input className={styles.input}
                       inputMode={f.numeric ? 'numeric' : undefined}
                       placeholder={f.placeholder}
                       value={values[f.key] ?? ''}
                       onChange={(e) => setDraft((d) => ({
                         ...d,
                         [elementKind]: { ...(d[elementKind] || {}), [f.key]: e.target.value },
                       }))} />
              )}
            </label>
          ))}
          <div className={styles.fieldActions}>
            <button type="button" className={styles.primary}
                    disabled={busy || !dirty}
                    onClick={() => push(elementKind, { payload: draft[elementKind] })
                      .then((ok) => ok && setDraft((d) => ({ ...d, [elementKind]: {} })))}>
              {el.active
                ? tt('studio.update', 'Update on air')
                : tt('studio.save', 'Save')}
            </button>
            {dirty && (
              <button type="button" className={styles.ghost}
                      onClick={() => setDraft((d) => ({ ...d, [elementKind]: {} }))}>
                {tt('ui.cancel.77df', 'Cancel')}
              </button>
            )}
          </div>
        </div>
      )}

      {/* How this one arrives and leaves. Starts from the
          broadcast's house style below, and overrides it. */}
      <div className={styles.look}>
        <label className={styles.lookField}>
          <span className={styles.fieldLabel}>{tt('studio.entry', 'Arrives')}</span>
          <select className={styles.select} value={el.presentation?.entry || 'rise'}
                  onChange={(e) => push(elementKind, {
                    payload: { options: { ...(el.payload?.options || {}), entry: e.target.value } },
                  })}>
            {Object.entries(ENTRY).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </label>
        <label className={styles.lookField}>
          <span className={styles.fieldLabel}>{tt('studio.exit', 'Leaves')}</span>
          <select className={styles.select} value={el.presentation?.exit || 'fade'}
                  onChange={(e) => push(elementKind, {
                    payload: { options: { ...(el.payload?.options || {}), exit: e.target.value } },
                  })}>
            {Object.entries(EXIT).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </label>
        <label className={styles.lookField}>
          <span className={styles.fieldLabel}>{tt('studio.position', 'Sits')}</span>
          <select className={styles.select}
                  value={el.presentation?.position || 'as_designed'}
                  onChange={(e) => push(elementKind, {
                    payload: { options: { ...(el.payload?.options || {}), position: e.target.value } },
                  })}>
            {(live.presentation_options?.positions || []).map((value) => (
              <option key={value} value={value}>{PLACE[value] || value}</option>
            ))}
          </select>
        </label>
        {/* Only once it has been moved. A nudge on a graphic
            sitting where its design put it does nothing, and a
            control that does nothing is worse than none. */}
        {el.presentation?.position && el.presentation.position !== 'as_designed' && (
          <label className={styles.lookField}>
            <span className={styles.fieldLabel}>
              {tt('studio.nudge', 'Nudge, in pixels')}
            </span>
            <span className={styles.nudge}>
              <input className={styles.nudgeInput} inputMode="numeric"
                     aria-label={tt('studio.nudgeX', 'Across')}
                     value={el.presentation?.offset_x ?? 0}
                     onChange={(e) => push(elementKind, {
                       payload: { options: { ...(el.payload?.options || {}), offset_x: numberFrom(e.target.value) } },
                     })} />
              <input className={styles.nudgeInput} inputMode="numeric"
                     aria-label={tt('studio.nudgeY', 'Down')}
                     value={el.presentation?.offset_y ?? 0}
                     onChange={(e) => push(elementKind, {
                       payload: { options: { ...(el.payload?.options || {}), offset_y: numberFrom(e.target.value) } },
                     })} />
            </span>
          </label>
        )}
        <label className={styles.lookCheck}>
          <input type="checkbox" checked={Boolean(el.presentation?.hold)}
                 onChange={(e) => push(elementKind, {
                   payload: { options: { ...(el.payload?.options || {}), hold: e.target.checked } },
                 })} />
          <span>{tt('studio.hold', 'Leave the surface on screen')}</span>
        </label>
      </div>

      {/* Words on top of this graphic. CEO, 4 September: "also
          should be able to add text, change the font size, color,
          position, animation of that text also on any overlay."
          The same control serves an uploaded overlay, in
          OverlaysPanel, because the two differ only in the
          address they save to. */}
      <TextLayerEditor
        ownerKind={kind}
        ownerRef={ref}
        sessionId={live.id}
        elementKind={elementKind}
        positions={live.presentation_options?.positions}
        entrances={live.presentation_options?.entrances}
        exits={live.presentation_options?.exits}
      />
    </>
  );
}
