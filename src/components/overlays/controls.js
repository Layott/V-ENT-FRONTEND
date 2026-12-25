'use client';

// The small controls of the look editor: chips, colours (one or several with
// stops), fonts and numbers. Every colour and font offered is handed in from
// what the server and the page say; none is written here.

import { useState } from 'react';
import { useT } from '@/i18n/LanguageProvider';
import { addStop, hexOf, isGradient, paintFrom, removeStop, setStop, stopsOf } from './lookModel';
import chips from '@/components/studio/on-air-picker.module.css';
import styles from './look.module.css';

const HEX = /^#[0-9a-f]{6}$/i;

export function Chip({ on, children, ...rest }) {
  return (
    <button type="button" className={on ? chips.chipOn : chips.chip} aria-pressed={!!on} {...rest}>
      {children}
    </button>
  );
}

export function Group({ label, children }) {
  return (
    <div className={styles.group} role="group" aria-label={label}>
      <span className={chips.label}>{label}</span>
      {children}
    </div>
  );
}

export function Swatch({ colour }) {
  return <span className={styles.swatch} style={colour ? { backgroundColor: colour } : undefined} aria-hidden="true" />;
}

function HexField({ value, onChange, label }) {
  const [typed, setTyped] = useState(null);
  return (
    <input className={styles.hex} maxLength={7} aria-label={label}
           // What is being typed, until the value is changed from somewhere else.
           value={typed !== null && (!HEX.test(typed) || typed.toUpperCase() === String(value).toUpperCase()) ? typed : value}
           spellCheck={false} autoComplete="off" placeholder="#RRGGBB"
           onChange={(e) => {
             const text = e.target.value.trim();
             setTyped(text);
             if (HEX.test(text)) onChange(text.toUpperCase());
           }}
           onBlur={() => setTyped(null)} />
  );
}

/** One colour: the design's own, a kit colour, one already on the page, or any. */
export function ColourChoice({ value, onChange, kit, looks, pageColours = [], label, ownLabel, allowOwn = true }) {
  const tt = useT();
  const shown = hexOf(value, looks, kit);
  const found = pageColours.filter((c) => HEX.test(c.value)).slice(0, 8);
  return (
    <div className={styles.choice}>
      <div className={chips.chips}>
        {allowOwn && (
          <Chip on={!value} onClick={() => onChange('')}>{ownLabel || tt('look.designsOwn', 'As designed')}</Chip>
        )}
        {(kit?.colours || []).map((c) => (
          <Chip key={c.key} on={value === `kit:${c.key}`} onClick={() => onChange(`kit:${c.key}`)}>
            <Swatch colour={hexOf(`kit:${c.key}`, looks, kit)} />{c.name}
          </Chip>
        ))}
        {found.map((c) => (
          <Chip key={c.value} on={value === c.value} aria-label={`${label} ${c.value}`}
                onClick={() => onChange(c.value)}>
            <Swatch colour={c.value} />
          </Chip>
        ))}
      </div>
      <div className={styles.any}>
        <input type="color" className={styles.picker} value={HEX.test(shown) ? shown : '#000000'}
               aria-label={tt('look.anyColourFor', 'Any colour: {what}').replace('{what}', label)}
               onChange={(e) => onChange(e.target.value.toUpperCase())} />
        <HexField value={HEX.test(value || '') ? value : ''} onChange={onChange}
                  label={tt('look.hexFor', 'Colour code: {what}').replace('{what}', label)} />
      </div>
    </div>
  );
}

/** A colour, or several with stops. */
export function PaintPicker({ value, onChange, label, gradient = true, ...rest }) {
  const tt = useT();
  const many = isGradient(value);
  if (!many) {
    return (
      <Group label={label}>
        <ColourChoice value={value || ''} onChange={onChange} label={label} {...rest} />
        {gradient && (
          <div className={chips.chips}>
            <Chip onClick={() => onChange(paintFrom(value || '#FFFFFF', '#000000'))}>
              {tt('look.severalColours', 'Several colours')}
            </Chip>
          </div>
        )}
      </Group>
    );
  }
  return (
    <Group label={label}>
      {stopsOf(value).map(([colour, at], i) => (
        // eslint-disable-next-line react/no-array-index-key
        <div key={i} className={styles.stop}>
          <ColourChoice value={colour} allowOwn={false} {...rest}
                        label={tt('look.stopNumber', '{what}, colour {n}').replace('{what}', label).replace('{n}', i + 1)}
                        onChange={(c) => { if (c) onChange(setStop(value, i, { colour: c })); }} />
          <div className={styles.stopPlace}>
            <NumberField label={tt('look.stopAt', 'Where it sits, 0 to 100')} value={at} step={5}
                         onChange={(n) => onChange(setStop(value, i, { at: n === '' ? 0 : n }))} />
            <Chip onClick={() => onChange(removeStop(value, i))}>{tt('look.removeColour', 'Take this colour out')}</Chip>
          </div>
        </div>
      ))}
      <NumberField label={tt('look.angle', 'Direction in degrees')} value={value.angle} step={15}
                   onChange={(n) => onChange({ ...value, angle: n === '' ? 0 : n })} />
      <div className={chips.chips}>
        <Chip onClick={() => onChange(addStop(value))}>{tt('look.addColour', 'Add another colour')}</Chip>
        <Chip onClick={() => onChange(stopsOf(value)[0][0])}>{tt('look.oneColour', 'Back to one colour')}</Chip>
        <Chip onClick={() => onChange('')}>{tt('look.designsOwn', 'As designed')}</Chip>
      </div>
    </Group>
  );
}

export function FontSelect({ label, value = '', onChange, kit, builtin, assets, ownLabel }) {
  const tt = useT();
  const uploaded = (assets || []).filter((a) => a.kind === 'font');
  return (
    <label className={chips.field}>
      <span className={chips.label}>{label}</span>
      <select className={chips.select} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{ownLabel || tt('look.designsOwn', 'As designed')}</option>
        {kit && (
          <optgroup label={tt('look.fromKit', 'From the kit')}>
            {kit.fonts.map((f) => <option key={f.key} value={`kit:${f.key}`}>{f.name}</option>)}
          </optgroup>
        )}
        <optgroup label={tt('look.builtIn', 'Built in')}>
          {(builtin || []).map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
        </optgroup>
        {uploaded.length > 0 && (
          <optgroup label={tt('look.uploaded', 'Uploaded')}>
            {uploaded.map((a) => <option key={a.id} value={`asset:${a.id}`}>{a.name}</option>)}
          </optgroup>
        )}
      </select>
    </label>
  );
}

/** A number with a step down and a step up, so nothing needs a keyboard. The
    server holds the limits and says so when one is passed. */
export function NumberField({ label, value, onChange, step = 1, from = 0 }) {
  const tt = useT();
  const [typed, setTyped] = useState(null);
  const now = value === '' || value === undefined ? from : value;
  // An emptied box holds nothing and changes nothing until a number is typed.
  const set = (text) => {
    const n = Number(text);
    if (text !== '' && Number.isFinite(n)) onChange(n);
  };
  const by = (d) => { setTyped(null); onChange(Math.round((Number(now) + d) * 100) / 100); };
  return (
    <div className={styles.number}>
      <span className={chips.label}>{label}</span>
      <span className={styles.numberRow}>
        <button type="button" className={`${chips.chip} ${styles.step}`} onClick={() => by(-step)}
                aria-label={tt('look.less', 'Less: {what}').replace('{what}', label)}>-</button>
        <input className={styles.hex} inputMode="decimal" aria-label={label}
               value={typed ?? (value ?? '')}
               onChange={(e) => {
                 const text = e.target.value;
                 if (!/^-?\d*\.?\d*$/.test(text)) return;
                 setTyped(text);
                 if (text !== '-' && !text.endsWith('.')) set(text);
               }}
               onBlur={() => setTyped(null)} />
        <button type="button" className={`${chips.chip} ${styles.step}`} onClick={() => by(step)}
                aria-label={tt('look.more', 'More: {what}').replace('{what}', label)}>+</button>
      </span>
    </div>
  );
}
