'use client';

// Everything about the look of one chosen piece: what it says or shows, colour,
// font, size, weight, side, place, hidden, picture, the words inside it, and for
// a piece that was added, its own settings. Every change goes through `edit`,
// which is one step of undo.

import { useState } from 'react';
import { useT } from '@/i18n/LanguageProvider';
import FieldChooser from './FieldChooser';
import PartsEditor from './PartsEditor';
import PicturePick from './PicturePick';
import useFieldGroups from './fieldGroups';
import { Chip, FontSelect, Group, NumberField, PaintPicker, Swatch, ColourChoice } from './controls';
import {
  addedSelector, hexOf, moveBy, setAdded, setPiece, setSwap,
} from './lookModel';
import chips from '@/components/studio/on-air-picker.module.css';
import styles from './look.module.css';

const WEIGHTS = [100, 200, 300, 400, 500, 600, 700, 800, 900];
const HEX = /^#[0-9a-f]{6}$/i;

export default function PiecePanel({
  piece, row, looks, wiring, fields, values, ownWords, pieces, palette, show,
  upload, edit, onRemoveAdded, pieceName, startChoosing, isMarked, unwired, graphic,
}) {
  const tt = useT();
  const [choosing, setChoosing] = useState(!!startChoosing);
  const [coarse, setCoarse] = useState(false);
  const { selector } = piece;
  const own = looks.pieces?.[selector] || {};
  const wired = wiring[selector];
  const { groups, labelOf } = useFieldGroups(fields, values, ownWords);
  const added = !!row;
  const kind = added ? { picture: 'src', words: 'text', shape: 'shape' }[row.kind] : piece.kind;
  const look = piece.look || {};
  const step = coarse ? 10 : 1;

  const set = (patch, tag) => edit((now) => ({ ...now, looks: setPiece(now.looks, selector, patch) }),
    tag ? `${tag}:${selector}` : '');
  const setRow = (patch, tag) => edit((now) => ({ ...now, looks: setAdded(now.looks, row.id, patch) }),
    tag ? `${tag}:${selector}` : '');
  const move = (x, y) => edit((now) => ({ ...now, looks: moveBy(now.looks, selector, x, y) }), `move:${selector}`);

  const wire = (patch, tag) => edit((now) => {
    const next = { ...now.wiring };
    if (patch) next[selector] = { ...(next[selector] || {}), kind, ...patch };
    else delete next[selector];
    return { ...now, wiring: next };
  }, tag ? `${tag}:${selector}` : '');
  const choose = (field) => {
    setChoosing(false);
    if (!field) wire(null);
    else if (ownWords && field === ownWords.key) wire({ field, words: wired?.words ?? said });
    else wire({ field, words: undefined });
  };

  const ownText = !!ownWords && wired?.field === ownWords.key;
  const fromData = !!wired?.field && !ownText;
  const setting = !added ? graphic?.words(piece) : null;
  const said = setting ? setting.value : ownText ? wired.words ?? '' : added ? row.words ?? '' : piece.empty ? '' : String(piece.sample || '');
  const write = (words) => {
    if (added && !ownText) setRow({ words }, 'words');
    else wire({ field: ownWords.key, words }, 'words');
  };

  const connectable = !!fields.length && (kind === 'text' || kind === 'src') && !piece.part;
  const connection = connectable && (
    <Group label={tt('look.connectedTo', 'Connected to')}>
      <p className={wired?.field ? styles.from : chips.sub}>
        {wired?.field ? labelOf(wired.field) : unwired?.(selector) || tt('design.notConnected', 'Not connected')}
      </p>
      {choosing
        ? <FieldChooser groups={groups(kind)} value={wired?.field || ''} label={tt('look.connectedTo', 'Connected to')}
                        onChoose={choose} onClose={() => setChoosing(false)} />
        : (
          <div className={chips.chips}>
            <button type="button" className={chips.chip} aria-expanded="false" onClick={() => setChoosing(true)}>
              {tt('design.change', 'Change')}
            </button>
          </div>
        )}
    </Group>
  );

  // A single line of words with one colour is what the picker above already changes.
  const least = kind === 'text' ? 2 : 1;
  const inside = !added && kind !== 'src'
    && ((palette?.colours?.length || 0) >= least || (palette?.fonts?.length || 0) >= least);

  return (
    <div className={styles.piece}>
      <h5 className={styles.heading}>{pieceName(piece)}</h5>

      {added && piece.lost_group && (
        <p className={chips.problem} role="status">
          {tt('look.lostGroup', 'It followed a piece this file no longer has, so it is not shown. Choose what it goes with again, or nothing.')}
        </p>
      )}
      {added && piece.stretch > 1.2 && (
        <p className={styles.note} role="status">
          {tt('look.stretched', 'This picture is drawn at {n} times its own size, so it will look soft. Make the box smaller or use a bigger picture.')
            .replace('{n}', piece.stretch)}
        </p>
      )}

      {/* A new piece opens on what it shows. */}
      {connection}

      {kind === 'text' && !piece.part && (!graphic || added || setting) && (
        fromData ? (
          <div className={chips.chips}>
            {ownWords && <Chip onClick={() => wire({ field: ownWords.key, words: said })}>{tt('design.ownWords', 'Write my own words')}</Chip>}
          </div>
        ) : (
          <label className={chips.field}>
            <span className={chips.label}>{tt('look.says', 'Says')}</span>
            <input className={chips.select} value={said} maxLength={ownWords?.max}
                   onChange={(e) => (setting ? setting.onChange(e.target.value) : write(e.target.value))} />
          </label>
        )
      )}

      {kind === 'src' && !(added && wired?.field) && (
        <>
          <PicturePick label={tt('look.picture', 'Picture')} assets={show.assets} upload={upload}
                       value={added ? row.picture || own.picture || '' : own.picture || ''}
                       fit={own.fit || ''}
                       onChange={(v) => (added ? setRow({ picture: v }) : set({ picture: v }))}
                       onFit={(v) => set({ fit: v })} />
          {!added && wired?.field && own.picture && (
            <p className={chips.sub}>{tt('look.pictureWins', 'This picture is shown instead of what the piece is connected to.')}</p>
          )}
        </>
      )}

      {(kind === 'text' || kind === 'repeat') && (
        <PaintPicker label={tt('look.colour', 'Colour of the words')} value={own.colour}
                     onChange={(v) => set({ colour: v }, 'colour')} {...show} />
      )}
      {kind !== 'src' && (
        <PaintPicker label={kind === 'shape' ? tt('look.fillShape', 'Fill') : tt('look.fill', 'Background')}
                     value={own.fill} onChange={(v) => set({ fill: v }, 'fill')} {...show} />
      )}
      {kind === 'shape' && !added && (
        <PaintPicker label={tt('look.stroke', 'Edge of the shape')} value={own.stroke}
                     onChange={(v) => set({ stroke: v }, 'stroke')} {...show} />
      )}

      {kind !== 'src' && kind !== 'shape' && (
        <>
          <FontSelect label={tt('look.font', 'Font')} value={own.font || ''}
                      onChange={(v) => set({ font: v })} {...show} />
          <NumberField label={tt('look.size', 'Size')} value={own.size ?? ''} from={look.size || 40} step={2}
                       onChange={(v) => set({ size: v }, 'size')} />
          {/* The graphics' typefaces come in one weight each. */}
          {!graphic && <label className={chips.field}>
            <span className={chips.label}>{tt('look.weight', 'Weight')}</span>
            <select className={chips.select} value={own.weight || ''}
                    onChange={(e) => set({ weight: e.target.value ? Number(e.target.value) : '' })}>
              <option value="">{tt('look.designsOwn', 'As designed')}</option>
              {WEIGHTS.map((w) => <option key={w} value={w}>{w}</option>)}
            </select>
          </label>}
          <Group label={tt('look.side', 'Side')}>
            <div className={chips.chips}>
              <Chip on={!own.align} onClick={() => set({ align: '' })}>{tt('look.designsOwn', 'As designed')}</Chip>
              <Chip on={own.align === 'left'} onClick={() => set({ align: 'left' })}>{tt('look.left', 'Left')}</Chip>
              <Chip on={own.align === 'center'} onClick={() => set({ align: 'center' })}>{tt('look.centre', 'Centre')}</Chip>
              <Chip on={own.align === 'right'} onClick={() => set({ align: 'right' })}>{tt('look.right', 'Right')}</Chip>
            </div>
          </Group>
        </>
      )}

      <Group label={tt('look.place', 'Position')}>
        <p className={chips.sub}>{tt('look.placeHint', 'Drag it in the picture, use the arrows, or type the numbers.')}</p>
        {/* The arrow keys of a keyboard work on any of these buttons. */}
        <div className={chips.chips} onKeyDown={(e) => {
          const by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
          if (!by) return;
          e.preventDefault();
          move(by[0] * (e.shiftKey ? 10 : step), by[1] * (e.shiftKey ? 10 : step));
        }}>
          <Chip onClick={() => move(-step, 0)}>{tt('look.moveLeft', 'Move left')}</Chip>
          <Chip onClick={() => move(0, -step)}>{tt('look.moveUp', 'Move up')}</Chip>
          <Chip onClick={() => move(0, step)}>{tt('look.moveDown', 'Move down')}</Chip>
          <Chip onClick={() => move(step, 0)}>{tt('look.moveRight', 'Move right')}</Chip>
          <Chip on={coarse} onClick={() => setCoarse((v) => !v)}>{tt('look.byTen', 'Ten at a time')}</Chip>
        </div>
        <div className={styles.pair}>
          <NumberField label={tt('look.across', 'Across')} value={own.dx ?? ''} step={step} onChange={(v) => set({ dx: v || 0 }, 'move')} />
          <NumberField label={tt('look.down', 'Down')} value={own.dy ?? ''} step={step} onChange={(v) => set({ dy: v || 0 }, 'move')} />
          <NumberField label={tt('look.scale', 'Times its size')} value={own.scale ?? ''} from={1} step={0.1} onChange={(v) => set({ scale: v }, 'scale')} />
        </div>
      </Group>

      {added && (
        <Group label={tt('look.thisPiece', 'The piece you added')}>
          <label className={chips.field}>
            <span className={chips.label}>{tt('look.name', 'Name')}</span>
            <input className={chips.select} value={row.name || ''} maxLength={60}
                   onChange={(e) => setRow({ name: e.target.value }, 'name')} />
          </label>
          <div className={styles.pair}>
            <NumberField label={tt('look.width', 'Width')} value={row.box[2]} step={10}
                         onChange={(v) => setRow({ box: [row.box[0], row.box[1], v || 1, row.box[3]] }, 'box')} />
            <NumberField label={tt('look.height', 'Height')} value={row.box[3]} step={10}
                         onChange={(v) => setRow({ box: [row.box[0], row.box[1], row.box[2], v || 1] }, 'box')} />
          </div>
          <div className={chips.chips}>
            <Chip on={row.over !== false} onClick={() => setRow({ over: true })}>{tt('look.inFront', 'In front of the design')}</Chip>
            <Chip on={row.over === false} onClick={() => setRow({ over: false })}>{tt('look.behind', 'Behind the design')}</Chip>
          </div>
          <div className={chips.chips}>
            <Chip on={!row.shape || row.shape === 'box'} onClick={() => setRow({ shape: row.kind === 'shape' ? 'box' : '' })}>{tt('look.shapeBox', 'Square corners')}</Chip>
            <Chip on={row.shape === 'round'} onClick={() => setRow({ shape: 'round' })}>{tt('look.shapeRound', 'Rounded corners')}</Chip>
            <Chip on={row.shape === 'circle'} onClick={() => setRow({ shape: 'circle' })}>{tt('look.shapeCircle', 'Circle')}</Chip>
          </div>
          <label className={chips.field}>
            <span className={chips.label}>{tt('look.goesWith', 'Goes with (moves in, leaves and hides with it)')}</span>
            <select className={chips.select} value={row.group || ''} onChange={(e) => setRow({ group: e.target.value })}>
              <option value="">{tt('look.nothing', 'Nothing: it comes and goes with the overlay')}</option>
              {pieces.filter((p) => p.selector !== addedSelector(row.id)).map((p) => (
                <option key={p.selector} value={p.selector}>{pieceName(p)}</option>
              ))}
              {row.group && !pieces.some((p) => p.selector === row.group) && (
                <option value={row.group}>{tt('look.gonePiece', 'A piece that is not there')}</option>
              )}
            </select>
          </label>
        </Group>
      )}

      {inside && (
        <Group label={tt('look.insidePiece', 'Colours and fonts inside this piece only')}>
          {(palette.colours || []).filter((c) => HEX.test(c.value)).slice(0, 8).map((c) => (
            <div key={c.value} className={styles.inset}>
              <span className={chips.label}><Swatch colour={c.value} />{c.value}</span>
              <ColourChoice label={c.value} value={own.swap?.colours?.[c.value.toLowerCase()] || ''} {...show} pageColours={[]}
                            onChange={(v) => edit((now) => ({ ...now, looks: setSwap(now.looks, 'colours', c.value, v, selector) }), `swap:${selector}:${c.value}`)} />
            </div>
          ))}
          {(palette.fonts || []).filter((f) => !f.name.startsWith('kit:')).map((f) => (
            <FontSelect key={f.name} label={f.name} value={own.swap?.fonts?.[f.name.toLowerCase()] || ''} {...show}
                        onChange={(v) => edit((now) => ({ ...now, looks: setSwap(now.looks, 'fonts', f.name, v, selector) }))} />
          ))}
        </Group>
      )}

      {kind === 'text' && (setting ? piece.sample || said : said) && (
        <div data-words className={styles.words}>
          {/* A row's part and a data-vent piece change with the data, wired here or not. */}
          <PartsEditor key={selector} text={setting ? String(piece.sample || said) : said}
                       connected={(!!graphic && !added) || fromData || !!piece.part || !!isMarked?.(selector)}
                       typed={!!graphic && !added && !fromData && !piece.part && !isMarked?.(selector)} parts={own.parts || []}
                       show={{ ...show, size: look.size, noWeight: !!graphic }}
                       onChange={(parts) => set({ parts }, 'parts')} />
        </div>
      )}

      <div className={chips.chips}>
        <Chip on={!!own.hidden} onClick={() => set({ hidden: !own.hidden })}>{tt('look.hide', 'Hide it')}</Chip>
        <Chip disabled={!looks.pieces?.[selector]} onClick={() => edit((now) => {
          const next = { ...now.looks, pieces: { ...now.looks.pieces } };
          delete next.pieces[selector];
          return { ...now, looks: next };
        })}>{tt('look.pieceBack', 'Undo all changes to this piece')}</Chip>
        {added && <Chip onClick={() => onRemoveAdded(row.id)}>{tt('look.takeOff', 'Take it off this design')}</Chip>}
      </div>
      {own.fill && !hexOf(own.fill, looks, show.kit) && typeof own.fill === 'string' && (
        <p className={chips.sub}>{tt('look.kitEmpty', 'That kit colour is empty, so the design keeps its own.')}</p>
      )}
    </div>
  );
}
