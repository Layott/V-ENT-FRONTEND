'use client';

// Choosing what an element shows: a search box over the fields it can take,
// grouped as the server groups them, each with what it reads right now.
// Arrows move, Enter chooses, Escape closes (inbox 719).

import { useEffect, useId, useRef, useState } from 'react';
import { useT } from '@/i18n/LanguageProvider';
import { enterKey, matchesSearch } from './bindingModel';
import own from './design-binder.module.css';

/** groups: [{name, items: [{key, label, live}]}]. value: the key chosen now. */
export default function FieldChooser({ groups, value = '', onChoose, onClose, label }) {
  const tt = useT();
  const id = useId();
  const input = useRef(null);
  const listbox = useRef(null);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(() => {
    const at = groups.flatMap(g => g.items).findIndex(f => f.key === value);
    return at + 1; // 0 is "Not connected"
  });

  const shown = groups
    .map(g => ({ name: g.name, items: g.items.filter(f => matchesSearch([f.label, g.name, f.live], query)) }))
    .filter(g => g.items.length);
  const flat = [{ key: '' }, ...shown.flatMap(g => g.items)];
  const current = Math.min(active, flat.length - 1);

  // The keyboard comes up on a phone only when the box is pressed, so it does
  // not cover the list the moment the chooser opens.
  useEffect(() => {
    if (window.matchMedia?.('(pointer: fine)').matches) input.current?.focus({ preventScroll: true });
  }, []);

  const move = (to) => {
    const next = (to + flat.length) % flat.length;
    setActive(next);
    const list = listbox.current;
    const node = list?.querySelector(`[data-index="${next}"]`);
    if (!node) return;
    const top = node.offsetTop;
    if (top < list.scrollTop) list.scrollTop = top;
    else if (top + node.offsetHeight > list.scrollTop + list.clientHeight) {
      list.scrollTop = top + node.offsetHeight - list.clientHeight;
    }
  };

  // The keyboard goes back to the row that opened the chooser.
  const back = () => input.current?.parentElement?.parentElement?.querySelector('button[aria-expanded]')?.focus();

  const onKeyDown = (event) => {
    if (event.key === 'ArrowDown') { event.preventDefault(); move(current + 1); }
    else if (event.key === 'ArrowUp') { event.preventDefault(); move(current - 1); }
    else if (event.key === 'Enter') {
      event.preventDefault();
      const key = enterKey(flat, current, query);
      if (key !== null) { back(); onChoose(key); }
    }
    else if (event.key === 'Escape') { event.preventDefault(); back(); onClose(); }
  };

  const option = (key, index, text, live) => (
    <button key={key || 'none'} type="button" role="option" id={`${id}-${index}`} data-index={index}
            tabIndex={-1} aria-selected={key === value}
            className={`${own.option} ${key === value ? own.optionOn : ''} ${index === current ? own.optionActive : ''}`}
            onClick={() => onChoose(key)}>
      <span className={own.optionLabel}>{text}</span>
      {live && <span className={own.optionLive}>{live}</span>}
    </button>
  );

  let index = 0;
  return (
    <div className={own.chooser}>
      <input ref={input} className={own.search} hidden={!groups.some(g => g.items.length)} type="search" role="combobox" aria-expanded="true"
             aria-controls={`${id}-list`} aria-activedescendant={`${id}-${current}`}
             aria-label={label} autoComplete="off"
             placeholder={tt('design.find', 'Find: score, name, clock...')}
             value={query} onKeyDown={onKeyDown}
             onChange={e => { setQuery(e.target.value); setActive(e.target.value.trim() ? 1 : 0); }} />
      <div ref={listbox} id={`${id}-list`} className={own.options} role="listbox" aria-label={label}>
        {option('', 0, tt('design.notConnectedKeep', 'Not connected (keep what the designer put)'))}
        {shown.map(g => (
          <div key={g.name} role="group" aria-label={g.name || undefined} className={own.optionGroup}>
            {g.name && <span className={own.groupName} aria-hidden="true">{g.name}</span>}
            {g.items.map(f => {
              index += 1;
              return option(f.key, index, f.label, f.live);
            })}
          </div>
        ))}
      </div>
      {!shown.length && (
        <p className={own.quiet}>
          {groups.some(g => g.items.length)
            ? tt('design.findNothing', 'No field matches that search.')
            : tt('design.nothingToConnect', 'There is nothing to connect this piece to here. You can still change it under Look.')}
        </p>
      )}
    </div>
  );
}
