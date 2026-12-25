'use client';

// One thing on the page that can carry data: what it is in plain words, what it
// is connected to, and, when chosen, the chooser and the settings under it
// (inbox 719).

import { useT } from '@/i18n/LanguageProvider';
import { softPictureText } from '@/lib/pictureSize';
import FieldChooser from './FieldChooser';
import useFieldGroups from './fieldGroups';
import { FIELD_KIND, elementHint, secondsToMs } from './bindingModel';
import styles from '@/components/studio/on-air-picker.module.css';
import own from './design-binder.module.css';

export default function ElementRow({
  element: e, wired, fields, rowFields, rowLabels, values, suggestion, selected, choosing,
  disabled, onToggle, onOpen, onChoose, onChooseRow, onChange, ownWords,
  matched, added, onConnect, onUndo, unwired,
}) {
  const tt = useT();
  const w = wired || {};
  const { groups, live, labelOf } = useFieldGroups(fields, values, ownWords);

  const what = () => {
    if (e.added && e.name) return e.name; // a piece added here
    if (e.kind === 'repeat') {
      return tt('design.listRows', 'List, {count} rows').replace('{count}', e.rows ?? (parseInt(e.sample, 10) || ''));
    }
    if (e.kind === 'src') return tt('design.picture', 'Picture');
    if (e.empty || !e.sample) return tt('design.emptyBox', 'Empty box ({name})').replace('{name}', elementHint(e));
    return `"${e.sample}"`;
  };

  const rowGroups = kind => [{
    name: '',
    items: (rowFields[w.field] || []).map(k => ({
      key: k, label: rowLabels[w.field]?.[k] || k, live: live(`${w.field}.0.${k}`, FIELD_KIND[kind]),
    })),
  }];

  const lookControls = (value, change) => (
    <div className={styles.row}>
      <label className={styles.field}>
        <span className={styles.label}>{tt('design.fit', 'Picture fit')}</span>
        <select className={styles.select} value={value.fit || ''} disabled={disabled}
                onChange={ev => change({ fit: ev.target.value })}>
          <option value="">{tt('design.asDesignedShort', 'As designed')}</option>
          <option value="cover">{tt('design.fitCover', 'Fill the box (crop the edges)')}</option>
          <option value="contain">{tt('design.fitContain', 'Show all of it')}</option>
        </select>
      </label>
      <label className={styles.field}>
        <span className={styles.label}>{tt('design.position', 'Picture position')}</span>
        <select className={styles.select} value={value.position || ''} disabled={disabled}
                onChange={ev => change({ position: ev.target.value })}>
          <option value="">{tt('design.asDesignedShort', 'As designed')}</option>
          <option value="center">{tt('design.posCenter', 'Centre')}</option>
          <option value="top">{tt('design.posTop', 'Top (faces stay in frame)')}</option>
        </select>
      </label>
    </div>
  );

  return (
    <li data-row={e.selector} className={selected ? own.itemOn : own.item}>
      <button type="button" className={own.rowButton} aria-expanded={selected} onClick={onToggle}>
        <span className={own.what}>
          {what()}
          {e.kind === 'src' && !e.added && <span className={own.hint}> {elementHint(e)}</span>}
        </span>
        <span className={w.field ? own.connected : own.unconnected}>
          {w.field ? labelOf(w.field) : unwired(e.selector)}
        </span>
      </button>

      {suggestion && (
        <div className={own.suggestRow}>
          <span className={own.quiet}>{suggestion.label}</span>
          <button type="button" className={styles.chip} disabled={disabled}
                  onClick={() => onChoose(suggestion.field)}>
            {tt('design.use', 'Use')}
          </button>
        </div>
      )}

      {selected && choosing === e.selector && (
        <FieldChooser groups={groups(e.kind)} value={w.field || ''} label={what()}
                      onChoose={onChoose} onClose={() => onOpen(null)} />
      )}

      {selected && w.field && (
        <div className={own.settings}>
          {choosing !== e.selector && (
            <div className={styles.chips}>
              <button type="button" className={styles.chip} disabled={disabled} onClick={() => onOpen(e.selector)}>
                {tt('design.change', 'Change')}
              </button>
            </div>
          )}
          {ownWords && w.field === ownWords.key && (
            <label className={styles.field}>
              <span className={styles.label}>{tt('design.yourWords', 'Your words')}</span>
              <input className={styles.select} type="text" maxLength={ownWords.max} disabled={disabled}
                     value={w.words ?? ''} onChange={ev => onChange({ words: ev.target.value })} />
            </label>
          )}
          <label className={`${styles.field} ${own.delay}`}>
            <span className={styles.label}>{tt('design.arrivesAfter', 'Arrives after (seconds)')}</span>
            <input className={styles.select} type="number" inputMode="decimal" min="0" max="10" step="0.1"
                   disabled={disabled} value={w.delayText ?? (w.delay ? w.delay / 1000 : '')}
                   onChange={ev => onChange({ delayText: ev.target.value, delay: secondsToMs(ev.target.value) })}
                   onBlur={() => onChange({ delayText: undefined })} />
          </label>
          {softPictureText(tt, e) && <p className={own.explainText} role="status">{softPictureText(tt, e)}</p>}
          {e.kind === 'src' && lookControls(w, onChange)}
          {e.kind === 'repeat' && (
            <>
              <label className={`${styles.field} ${own.delay}`}>
                <span className={styles.label}>{tt('design.rowsShown', 'Rows shown')}</span>
                <input className={styles.select} inputMode="numeric" disabled={disabled}
                       value={w.limit ?? e.rows ?? ''}
                       onChange={ev => onChange({ limit: ev.target.value.replace(/\D/g, '') })} />
              </label>
              {added > 0 && (
                <div className={own.suggest} role="status">
                  <p className={own.explainText}>
                    {added === 1
                      ? tt('design.connectedOne', 'Connected 1 column')
                      : tt('design.connectedMany', 'Connected {count} columns').replace('{count}', added)}
                  </p>
                  <div className={styles.chips}>
                    <button type="button" className={styles.chip} disabled={disabled} onClick={onUndo}>
                      {tt('design.undo', 'Undo')}
                    </button>
                  </div>
                </div>
              )}
              {!added && matched > 0 && (
                <div className={own.suggest}>
                  <p className={own.explainText}>
                    {((e.row_fields || []).length === 1
                      ? tt('design.matchedOne', 'We matched 1 of 1 column')
                      : tt('design.matchedMany', 'We matched {count} of {total} columns'))
                      .replace('{count}', matched)
                      .replace('{total}', (e.row_fields || []).length)}
                  </p>
                  <div className={styles.chips}>
                    <button type="button" className={styles.chipOn} disabled={disabled} onClick={onConnect}>
                      {tt('design.useThem', 'Use them')}
                    </button>
                  </div>
                </div>
              )}
              {(e.row_fields || []).length > 0 && (
                <span className={styles.label}>{tt('design.eachRow', 'In each row')}</span>
              )}
              {(e.row_fields || []).map(r => {
                const id = `${e.selector}|${r.selector}`;
                const chosen = w.rows?.[r.selector] || '';
                const part = r.kind === 'src'
                  ? tt('design.rowPicture', 'Picture')
                  : r.sample ? `"${r.sample}"` : tt('design.emptyBox', 'Empty box ({name})').replace('{name}', elementHint(r));
                return (
                  <div key={r.selector} className={own.rowPart}>
                    <button type="button" className={own.rowButton} aria-expanded={choosing === id}
                            onClick={() => onOpen(choosing === id ? null : id)}>
                      <span className={own.what}>
                        {r.heading && <span className={own.heading}>{r.heading} </span>}
                        {part}
                      </span>
                      <span className={chosen ? own.connected : own.unconnected}>
                        {chosen
                          ? rowLabels[w.field]?.[chosen] || chosen
                          : tt('design.partAlone', 'Not connected: shows the same on every row')}
                      </span>
                    </button>
                    {choosing === id && (
                      <FieldChooser groups={rowGroups(r.kind)} value={chosen}
                                    label={r.heading ? `${r.heading} ${part}` : part}
                                    onChoose={key => onChooseRow(r, key)} onClose={() => onOpen(null)} />
                    )}
                    {chosen && softPictureText(tt, r) && (
                      <p className={own.explainText} role="status">{softPictureText(tt, r)}</p>
                    )}
                    {r.kind === 'src' && chosen && lookControls(
                      w.rowLook?.[r.selector] || {},
                      patch => onChange({
                        rowLook: { ...(w.rowLook || {}), [r.selector]: { ...(w.rowLook?.[r.selector] || {}), ...patch } },
                      }),
                    )}
                  </div>
                );
              })}
            </>
          )}
        </div>
      )}
    </li>
  );
}
