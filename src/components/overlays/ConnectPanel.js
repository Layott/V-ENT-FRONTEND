'use client';

// The Connect side of the overlay editor: what the server suggests, the pieces
// that can carry data, and wiring left pointing at something not on the page.

import { useT } from '@/i18n/LanguageProvider';
import ElementRow from './ElementRow';
import { elementHint, openParts, stillConnected } from './bindingModel';
import styles from '@/components/studio/on-air-picker.module.css';
import own from './design-binder.module.css';

export default function ConnectPanel({
  elements, listed, wiring, loaded, values, offered, missing, matchedFor, connected, selected,
  choosing, busy, labelOf, onUseAll, onConnect, onUndo, onToggle, onOpen, onChoose,
  onChooseRow, onChange, onRemove, unwired,
}) {
  const tt = useT();
  return (
    <>
      <p className={styles.sub}>
        {tt('design.subPick', 'Choose a piece, then what it should show. Leave one unconnected to keep what the designer put there.')}
      </p>
      {offered.length > 0 && (
        <div className={own.suggest}>
          <p className={own.explainText}>
            {(offered.length === 1
              ? tt('design.suggestOne', 'We think 1 of these is: {names}')
              : tt('design.suggestMany', 'We think {count} of these are: {names}'))
              .replace('{count}', offered.length)
              .replace('{names}', offered.map(s => s.label).join(', '))}
          </p>
          <div className={styles.chips}>
            <button type="button" className={styles.chipOn} disabled={busy} onClick={onUseAll}>
              {tt('design.useAll', 'Use all')}
            </button>
          </div>
        </div>
      )}
      {elements.length === 0 && listed && (
        <p className={styles.sub}>{tt('design.nothingOnPage', 'This page has nothing that can carry data yet')}</p>
      )}
      <ul className={own.list}>
        {elements.map(e => (
          <ElementRow
            key={e.selector} element={e} wired={wiring[e.selector]} fields={loaded.fields}
            rowFields={loaded.rowFields} rowLabels={loaded.rowLabels} values={values}
            ownWords={loaded.ownWords}
            matched={Object.keys(openParts(e, wiring[e.selector], matchedFor(e.selector))).length}
            added={stillConnected(wiring[e.selector], connected[e.selector])}
            onConnect={() => onConnect(e)} onUndo={() => onUndo(e)}
            unwired={unwired}
            suggestion={offered.find(s => s.selector === e.selector)}
            selected={selected === e.selector} choosing={choosing} disabled={busy}
            onToggle={() => onToggle(e)} onOpen={onOpen}
            onChoose={field => onChoose(e, field)}
            onChooseRow={(row, key) => onChooseRow(e, row, key)}
            onChange={patch => onChange(e, patch)}
          />
        ))}
        {missing.map(selector => (
          <li key={selector} className={own.item}>
            <span className={own.what}>
              {tt('design.notOnPage', 'Not on the page right now')}
              <span className={own.hint}> {elementHint({ selector })}</span>
            </span>
            <span className={own.connected}>{labelOf(wiring[selector].field)}</span>
            <div className={styles.chips}>
              <button type="button" className={styles.chip} disabled={busy} onClick={() => onRemove(selector)}>
                {tt('design.remove', 'Remove')}
              </button>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
