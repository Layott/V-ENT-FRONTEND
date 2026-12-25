'use client';

// Words inside one sentence: choose words here (or letters by selecting them in
// the box), then how those alone look. When the piece is connected the words
// will change, so "always the last word" and the like are offered.

import { useState } from 'react';
import { useT } from '@/i18n/LanguageProvider';
import { Chip, FontSelect, Group, NumberField, PaintPicker } from './controls';
import {
  lettersIn, letterCount, removePart, runs, samePlace, setPart, splitWords,
} from './lookModel';
import chips from '@/components/studio/on-air-picker.module.css';
import styles from './look.module.css';

export default function PartsEditor({ text, connected, typed, parts = [], onChange, show }) {
  const tt = useT();
  const words = splitWords(text);
  const [picked, setPicked] = useState([]);
  const [selection, setSelection] = useState(null); // letters chosen in the box
  const [rule, setRule] = useState('');
  const [chosen, setChosen] = useState(null); // the place being styled

  // The choices of which place is meant, in plain words.
  const choices = () => {
    const out = [];
    if (selection) {
      const total = letterCount(text);
      const count = selection.to - selection.from + 1;
      out.push({
        id: 'position', at: selection,
        label: count === 1
          ? tt('look.letterN', 'Letter {a} from the start').replace('{a}', selection.from + 1)
          : tt('look.lettersN', 'Letters {a} to {b} from the start').replace('{a}', selection.from + 1).replace('{b}', selection.to + 1),
      });
      if (selection.to === total - 1) {
        out.unshift({
          id: 'end', at: { by: 'letters', from: -count, to: -1 },
          label: count === 1
            ? tt('look.lastLetter', 'Always the last letter')
            : tt('look.lastLetters', 'Always the last {n} letters').replace('{n}', count),
        });
      }
    } else if (picked.length) {
      const stretches = runs(picked);
      if (stretches.length === 1) {
        const [from, to] = stretches[0];
        const count = to - from + 1;
        const said = words.slice(from, to + 1).join(' ');
        out.push({
          id: 'position', at: { by: 'words', from, to },
          label: from === 0 && count === 1 ? tt('look.firstWord', 'Always the first word')
            : from === 0 ? tt('look.firstWords', 'Always the first {n} words').replace('{n}', count)
              : count === 1
                ? tt('look.wordN', 'Word {a} from the start').replace('{a}', from + 1)
                : tt('look.wordsN', 'Words {a} to {b} from the start').replace('{a}', from + 1).replace('{b}', to + 1),
        });
        if (to === words.length - 1) {
          out.push({
            id: 'end', at: { by: 'words', from: -count, to: -1 },
            label: count === 1
              ? tt('look.lastWord', 'Always the last word')
              : tt('look.lastWords', 'Always the last {n} words').replace('{n}', count),
          });
        }
        out.push({
          id: 'text', at: { by: 'text', is: said },
          label: tt('look.everyTime', 'Every time it says {words}').replace('{words}', said),
        });
      }
    }
    return out;
  };

  const offered = choices();
  // Words that stand apart are one part each.
  const apart = !selection && runs(picked).length > 1 ? runs(picked).map(([from, to]) => ({ by: 'words', from, to })) : [];
  const fallback = offered.find((c) => connected && c.id === 'end') || offered.find((c) => c.id === 'position');
  const current = offered.find((c) => c.id === rule) || fallback;
  const places = chosen ? [chosen] : apart.length ? apart : current ? [current.at] : [];

  const value = (key) => parts.find((p) => places.some((at) => samePlace(p.at, at)))?.[key];
  const set = (patch) => onChange(places.reduce((list, at) => setPart(list, at, patch), parts));

  const toggle = (i) => {
    setChosen(null); setSelection(null); setRule('');
    setPicked((list) => (list.includes(i) ? list.filter((n) => n !== i) : [...list, i]));
  };

  const describe = (at) => {
    if (at.by === 'text') return tt('look.everyTime', 'Every time it says {words}').replace('{words}', at.is);
    const count = at.to - at.from + 1;
    const fromEnd = at.from < 0;
    if (at.by === 'words') {
      if (fromEnd && at.to === -1) {
        return count === 1 ? tt('look.lastWord', 'Always the last word')
          : tt('look.lastWords', 'Always the last {n} words').replace('{n}', count);
      }
      if (at.from === 0) {
        return count === 1 ? tt('look.firstWord', 'Always the first word')
          : tt('look.firstWords', 'Always the first {n} words').replace('{n}', count);
      }
      return count === 1 ? tt('look.wordN', 'Word {a} from the start').replace('{a}', at.from + 1)
        : tt('look.wordsN', 'Words {a} to {b} from the start').replace('{a}', at.from + 1).replace('{b}', at.to + 1);
    }
    if (fromEnd && at.to === -1) {
      return count === 1 ? tt('look.lastLetter', 'Always the last letter')
        : tt('look.lastLetters', 'Always the last {n} letters').replace('{n}', count);
    }
    return count === 1 ? tt('look.letterN', 'Letter {a} from the start').replace('{a}', at.from + 1)
      : tt('look.lettersN', 'Letters {a} to {b} from the start').replace('{a}', at.from + 1).replace('{b}', at.to + 1);
  };

  return (
    <Group label={tt('look.insideWords', 'Words inside the sentence')}>
      <p className={chips.sub}>{tt('look.pressWords', 'Press words to change only those')}</p>
      <div className={chips.chips}>
        {words.map((w, i) => (
          // eslint-disable-next-line react/no-array-index-key
          <Chip key={i} on={picked.includes(i)} onClick={() => toggle(i)}>{w}</Chip>
        ))}
      </div>
      <label className={chips.field}>
        <span className={chips.label}>{tt('look.selectLetters', 'Or select letters in this box')}</span>
        <input className={chips.select} readOnly value={text}
               onSelect={(e) => {
                 const found = lettersIn(text, e.target.selectionStart, e.target.selectionEnd);
                 if (!found) return;
                 setPicked([]); setChosen(null); setRule(''); setSelection(found);
               }} />
      </label>

      {!chosen && offered.length > 1 && (
        <div className={chips.chips} role="group" aria-label={tt('look.whichPlace', 'What happens when the words change')}>
          {offered.map((c) => <Chip key={c.id} on={c === current} onClick={() => setRule(c.id)}>{c.label}</Chip>)}
        </div>
      )}
      {connected && (
        <p className={chips.sub}>{typed
          ? tt('look.mayChange', 'These words can be typed again later. Choose the rule that should hold when they are.')
          : tt('look.willChange', 'This is connected, so the words will change. Choose the rule that should hold.')}</p>
      )}

      {places.length > 0 && (
        <div className={styles.inset}>
          <span className={chips.label}>{places.map(describe).join(', ')}</span>
          <PaintPicker label={tt('look.partColour', 'Colour of these')} value={value('colour')}
                       onChange={(v) => set({ colour: v })} {...show} />
          <FontSelect label={tt('look.partFont', 'Font of these')} value={value('font') || ''}
                      onChange={(v) => set({ font: v })} {...show} />
          <NumberField label={tt('look.partSize', 'Size of these')} value={value('size') ?? ''} from={show.size || 40} step={2}
                       onChange={(v) => set({ size: v })} />
          <NumberField label={tt('look.lift', 'Lift these up or down')} value={value('dy') ?? ''} step={2}
                       onChange={(v) => set({ dy: v })} />
          <div className={chips.chips}>
            {!show.noWeight && (
            <Chip on={value('weight') >= 700} onClick={() => set({ weight: value('weight') >= 700 ? '' : 800 })}>
              {tt('look.bolder', 'Heavy')}
            </Chip>
            )}
            <Chip on={!!value('italic')} onClick={() => set({ italic: !value('italic') })}>
              {tt('look.italic', 'Slanted')}
            </Chip>
          </div>
        </div>
      )}

      {parts.map((p) => (
        <div key={JSON.stringify(p.at)} className={chips.chips}>
          <Chip on={!!chosen && samePlace(chosen, p.at)}
                onClick={() => { setPicked([]); setSelection(null); setChosen(chosen && samePlace(chosen, p.at) ? null : p.at); }}>
            {describe(p.at)}
          </Chip>
          <Chip onClick={() => { setChosen(null); onChange(removePart(parts, p.at)); }}>
            {tt('look.removePart', 'Take it off')}
          </Chip>
        </div>
      ))}
    </Group>
  );
}
