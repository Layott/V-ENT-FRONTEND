'use client';

// The Look side of the overlay editor: add a piece, choose one (in the picture
// or in this list) and change it, or change the whole overlay.

import { useState } from 'react';
import { useT } from '@/i18n/LanguageProvider';
import PiecePanel from './PiecePanel';
import WholeOverlay from './WholeOverlay';
import { Chip, Group } from './controls';
import chips from '@/components/studio/on-air-picker.module.css';
import styles from './look.module.css';

export default function LookPanel({
  pieces, selected, onSelect, onAdd, pieceName, pagePalette, piecePalette, looks, wiring, show, edit,
  upload, fields, values, ownWords, onRemoveAdded, onReset, fresh, isMarked, unwired,
  // V-ENT's own graphics: how a piece's words are one of its settings, the
  // settings shown for the whole overlay, and what going back takes off.
  graphic, whole, backAsk,
}) {
  const tt = useT();
  const [confirming, setConfirming] = useState(false);
  const ask = backAsk || tt('look.backAsk', 'Go back to the original look? Every change to colours, fonts, words, positions and the pieces you added comes off.');
  const piece = pieces.find((p) => p.selector === selected);
  const row = piece?.added ? (looks.added || []).find((r) => r.id === piece.added) : null;

  return (
    <div className={styles.panel}>
      <Group label={tt('look.add', 'Add to this design')}>
        <div className={chips.chips}>
          <Chip onClick={() => onAdd('player')}>{tt('look.addPlayer', 'Player image')}</Chip>
          <Chip onClick={() => onAdd('logo')}>{tt('look.addLogo', 'Logo')}</Chip>
          <Chip onClick={() => onAdd('words')}>{tt('look.addWords', 'Words')}</Chip>
          <Chip onClick={() => onAdd('shape')}>{tt('look.addShape', 'Shape')}</Chip>
        </div>
      </Group>

      {piece ? (
        <>
          <div className={chips.chips}>
            <Chip onClick={() => onSelect(null)}>{tt('look.allPieces', 'All pieces and the whole overlay')}</Chip>
          </div>
          <PiecePanel key={piece.selector} startChoosing={fresh === piece.selector} piece={piece} row={row} pieces={pieces} pieceName={pieceName}
                      palette={piecePalette} looks={looks} wiring={wiring} show={show} edit={edit} upload={upload}
                      fields={fields} values={values} ownWords={ownWords} onRemoveAdded={onRemoveAdded} isMarked={isMarked} unwired={unwired} graphic={graphic} />
        </>
      ) : (
        <>
          <Group label={tt('look.pieces', 'Pieces in this design')}>
            {pieces.length === 0 && (
              <p className={chips.sub}>{tt('look.noPieces', 'The picture has not listed any piece yet. You can still change the whole overlay below, or add a piece.')}</p>
            )}
            <div className={styles.pieces}>
              {pieces.map((p) => (
                <button key={p.selector} type="button" className={styles.pieceRow} onClick={() => onSelect(p.selector)}>
                  <span className={styles.pieceName}>{pieceName(p)}</span>
                  {looks.pieces?.[p.selector] && <span className={styles.from}>{tt('look.changed', 'Changed')}</span>}
                </button>
              ))}
            </div>
          </Group>
          {whole || <WholeOverlay palette={pagePalette} looks={looks} show={show} edit={edit} />}
        </>
      )}

      {confirming ? (
        <div className={styles.inset} role="alertdialog" aria-label={ask}>
          <p className={chips.sub}>{ask}</p>
          <div className={chips.chips}>
            <Chip onClick={() => { setConfirming(false); onReset(); }}>{tt('look.backYes', 'Yes, take them off')}</Chip>
            <Chip onClick={() => setConfirming(false)}>{tt('look.backNo', 'Keep my changes')}</Chip>
          </div>
        </div>
      ) : (
        <div className={chips.chips}>
          <Chip onClick={() => setConfirming(true)}>{tt('look.back', 'Back to the original look')}</Chip>
        </div>
      )}
    </div>
  );
}
