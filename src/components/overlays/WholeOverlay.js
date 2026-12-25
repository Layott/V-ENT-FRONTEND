'use client';

// The whole overlay: the colours and fonts the design uses and its logo, each
// saying where it comes from, and a change for this overlay only.

import { useState } from 'react';
import { useT } from '@/i18n/LanguageProvider';
import { ColourChoice, FontSelect, Group, Swatch } from './controls';
import { hexOf, setKit, setSwap, sourceOfColour, sourceOfFont } from './lookModel';
import chips from '@/components/studio/on-air-picker.module.css';
import styles from './look.module.css';

export default function WholeOverlay({ palette, looks, show, edit }) {
  const tt = useT();
  const [open, setOpen] = useState('');
  const { kit, builtin, assets } = show;
  const colours = palette?.colours || [];
  const fonts = palette?.fonts || [];
  const from = {
    design: tt('look.fromDesign', 'From the design'),
    kit: tt('look.fromTheKit', 'From the kit'),
    overlay: tt('look.fromOverlay', 'Changed on this overlay'),
  };
  const fontName = (key) => (key.startsWith('asset:')
    ? (assets || []).find((a) => `asset:${a.id}` === key)?.name
    : (builtin || []).find((f) => f.key === key)?.label) || key;

  return (
    <>
      <Group label={tt('look.coloursHere', 'Colours in this design')}>
        {colours.length === 0 && <p className={chips.sub}>{tt('look.noColours', 'The picture has not listed its colours yet.')}</p>}
        {colours.map((c) => {
          const source = sourceOfColour(c.value, looks, kit);
          const id = `colour:${c.value}`;
          const viaKit = c.value.startsWith('kit:');
          return (
            <div key={c.value} className={styles.entry}>
              <button type="button" className={styles.pieceRow} aria-expanded={open === id}
                      onClick={() => setOpen(open === id ? '' : id)}>
                <span className={styles.pieceName}><Swatch colour={hexOf(source.value, looks, kit)} />{source.name || c.value}</span>
                <span className={styles.from}>{from[source.from]}</span>
              </button>
              {open === id && (
                <ColourChoice label={source.name || c.value}
                              value={viaKit ? looks.kit?.[source.key] || '' : looks.swap?.colours?.[c.value.toLowerCase()] || ''}
                              kit={viaKit ? null : kit} looks={looks}
                              ownLabel={viaKit ? tt('look.followKit', 'Follow the kit') : ''}
                              onChange={(v) => edit((now) => ({
                                ...now,
                                looks: viaKit ? setKit(now.looks, source.key, v) : setSwap(now.looks, 'colours', c.value, v),
                              }), id)} />
              )}
            </div>
          );
        })}
      </Group>

      <Group label={tt('look.fontsHere', 'Fonts in this design')}>
        {fonts.length === 0 && <p className={chips.sub}>{tt('look.noFonts', 'The picture has not listed its fonts yet.')}</p>}
        {fonts.map((f) => {
          const source = sourceOfFont(f.name, looks, kit);
          const viaKit = f.name.startsWith('kit:');
          return (
            <div key={f.name} className={styles.entry}>
              <FontSelect label={`${source.name || f.name}: ${from[source.from]}${source.value ? `, ${fontName(source.value)}` : ''}`}
                          value={viaKit ? looks.kit?.[source.key] || '' : looks.swap?.fonts?.[f.name.toLowerCase()] || ''}
                          kit={viaKit ? null : kit} builtin={builtin} assets={assets}
                          ownLabel={viaKit ? tt('look.followKit', 'Follow the kit') : ''}
                          onChange={(v) => edit((now) => ({
                            ...now,
                            looks: viaKit ? setKit(now.looks, source.key, v) : setSwap(now.looks, 'fonts', f.name, v),
                          }))} />
            </div>
          );
        })}
      </Group>

      <Group label={tt('look.logo', 'Logo')}>
        {Object.entries(show.logos || {}).filter(([, url]) => url).map(([key, url]) => (
          <div key={key} className={styles.logoRow}>
            <img className={styles.logo} src={url} alt="" />
            <span className={styles.from}>
              {key === 'logo' ? tt('look.kitLogo', 'The logo from the kit') : tt('look.kitSecondLogo', 'The second logo from the kit')}
            </span>
          </div>
        ))}
        <p className={chips.sub}>{tt('look.logoHint', 'The kit logo changes on the kit screen, for the whole show. To use another picture on this overlay only, choose the logo in the picture.')}</p>
      </Group>
    </>
  );
}
