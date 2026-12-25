'use client';

// Which screens hold unsaved work, and the way to ask before taking it away.
// Apart from the question itself (components/overlays/leaveGuard.js) so the
// header and Logout, on every page, can ask without carrying the drawing.

import { useEffect, useId, useRef } from 'react';

const sources = new Map(); // id -> ref of {dirty, save, discard}

/** What the mounted question hears. `ask` is null when none is mounted. */
export const watcher = { ask: null, changed: () => {} };

export const unsaved = (ids) => [...sources]
  .filter(([id, ref]) => (!ids || ids.includes(id)) && ref.current.dirty)
  .map(([, ref]) => ref);

/** Say whether this screen holds unsaved work. `save` resolves true when it
    saved; `discard` drops the work. Returns the id `askToLeave` can name. */
export function useUnsaved(dirty, { save, discard } = {}) {
  const id = useId();
  const ref = useRef({});
  ref.current = { dirty, save, discard };
  useEffect(() => {
    sources.set(id, ref);
    return () => { sources.delete(id); watcher.changed(); };
  }, [id]);
  useEffect(() => { watcher.changed(); }, [dirty]);
  return id;
}

/** Run `proceed` now, or after the person has said what becomes of the unsaved
    work. `ids` limits the question to those screens. `save: false` leaves out
    "Save and leave", for a button that means drop it. */
export function askToLeave(proceed, ids, { save = true } = {}) {
  if (!watcher.ask || !unsaved(ids).length) proceed();
  else watcher.ask({ proceed, ids, mayNotSave: !save });
}
