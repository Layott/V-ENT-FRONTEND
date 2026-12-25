'use client';

// One guard for unsaved work, for every screen that holds some. A screen says
// it has unsaved work (`useUnsaved`); whatever would take that work away asks
// first (`askToLeave`). `<LeaveAsk />` draws the question in the page and
// watches the ways out it can see itself: a link, the search box, Back, and a
// reload or a closed tab (the one case where only the browser may ask).
//
// Using it from any panel: `const id = useUnsaved(dirty, { save, discard });`
// (`save` resolves true when it saved; leave it out if there is none) and render
// `<LeaveAsk />` once in the panel. A button of the panel's own that would drop
// the work calls `askToLeave(() => drop(), [id])`.

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useT } from '@/i18n/LanguageProvider';
import { askToLeave, unsaved, useUnsaved, watcher } from '@/lib/unsaved';
import chips from '@/components/studio/on-air-picker.module.css';
import styles from './leave-guard.module.css';

export { askToLeave, useUnsaved };

const next = new Set(); // LeaveAsks mounted beside the watching one

export function LeaveAsk() {
  const tt = useT();
  const [pending, setPending] = useState(null);
  const [busy, setBusy] = useState(false);
  const stay = useRef(null);
  const history_ = useRef({ waiting: null, leaving: false, saving: false, sync: () => {} });

  const [turn, setTurn] = useState(0);
  useEffect(() => {
    // One panel's question at a time does the watching; another takes over
    // when that panel goes.
    if (watcher.ask) {
      const takeOver = () => setTurn((n) => n + 1);
      next.add(takeOver);
      return () => next.delete(takeOver);
    }
    const state = history_.current;
    let bypass = false;
    // While there is unsaved work one extra history entry stands on the same
    // address, so Back lands on this page again and can be asked about.
    const sync = () => {
      if (state.waiting || state.leaving || state.saving) return;
      const want = unsaved().length > 0;
      const has = !!window.history.state?.ventGuard;
      if (want && !has) window.history.pushState({ ...(window.history.state || {}), ventGuard: true }, '');
      else if (!want && has) {
        state.waiting = () => {};
        window.history.back();
      }
    };
    state.sync = sync;
    watcher.changed = () => window.setTimeout(sync, 0);
    watcher.ask = setPending;

    const onPop = () => {
      if (state.waiting) {
        const then = state.waiting;
        state.waiting = null;
        window.setTimeout(() => { then(); sync(); }, 0);
        return;
      }
      if (state.leaving || window.history.state?.ventGuard || !unsaved().length) return;
      // Back was pressed: stand on the page again and ask.
      sync();
      setPending({ proceed: () => window.history.back() });
    };
    const leave = (event, proceed) => {
      event.preventDefault();
      event.stopPropagation();
      setPending({ proceed: () => { bypass = true; try { proceed(); } finally { bypass = false; } } });
    };
    const onClick = (event) => {
      if (bypass || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey
          || event.shiftKey || event.altKey) return;
      const link = event.target.closest?.('a[href]');
      if (!link || link.hasAttribute('download') || (link.target && link.target !== '_self')) return;
      const to = new URL(link.href, window.location.href);
      // Another site is a full load, which the browser's own warning covers.
      if (to.origin !== window.location.origin || !unsaved().length) return;
      if (to.pathname === window.location.pathname && to.search === window.location.search) return;
      leave(event, () => (link.isConnected ? link.click() : window.location.assign(to.href)));
    };
    const onSubmit = (event) => {
      const form = event.target;
      if (bypass || form.getAttribute?.('role') !== 'search' || !unsaved().length) return;
      leave(event, () => form.requestSubmit());
    };
    const onUnload = (event) => {
      if (state.leaving || !unsaved().length) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('popstate', onPop);
    window.addEventListener('click', onClick, true);
    window.addEventListener('submit', onSubmit, true);
    window.addEventListener('beforeunload', onUnload);
    sync();
    return () => {
      watcher.ask = null;
      watcher.changed = () => {};
      window.removeEventListener('popstate', onPop);
      window.removeEventListener('click', onClick, true);
      window.removeEventListener('submit', onSubmit, true);
      window.removeEventListener('beforeunload', onUnload);
      next.values().next().value?.();
    };
  }, [turn]);

  useEffect(() => { if (pending) stay.current?.focus(); }, [pending]);

  const keep = useCallback(() => setPending(null), []);

  // The work has been saved or dropped: take the extra entry off, then go.
  const go = () => {
    const state = history_.current;
    const { proceed, ids } = pending;
    setPending(null);
    if (ids) { proceed(); state.sync(); return; }
    state.leaving = true;
    const run = () => {
      proceed();
      window.setTimeout(() => { state.leaving = false; state.sync(); }, 1000);
    };
    // One step back takes the extra entry off. Where one is already on its way
    // this waits for it: a second would undo the leaving itself.
    const stepping = Boolean(state.waiting);
    if (stepping || window.history.state?.ventGuard) {
      state.waiting = run;
      if (!stepping) window.history.back();
    } else run();
  };

  const save = async () => {
    const state = history_.current;
    setBusy(true);
    // The extra history entry stays until every save has answered.
    state.saving = true;
    const results = await Promise.all(unsaved(pending.ids).map((ref) => ref.current.save()));
    state.saving = false;
    setBusy(false);
    // A refused save says why where it was made; the person stays there.
    if (results.every(Boolean)) go();
    else { setPending(null); state.sync(); }
  };

  const drop = () => {
    unsaved(pending.ids).forEach((ref) => {
      ref.current.discard?.();
      ref.current = { ...ref.current, dirty: false };
    });
    go();
  };

  if (!pending) return null;
  const canSave = !pending.mayNotSave && unsaved(pending.ids).every((ref) => ref.current.save);
  const said = tt('leave.ask', 'Your changes are not saved.');
  return createPortal(
    <div className={styles.shade}>
      <div className={styles.box} role="alertdialog" aria-modal="true" aria-label={said}
           onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); keep(); } }}>
        <p className={styles.text}>{said}</p>
        <div className={chips.chips}>
          {canSave && (
            <button type="button" className={chips.chipOn} disabled={busy} onClick={save}>
              {busy ? tt('design.saving', 'Saving...') : tt('leave.save', 'Save and leave')}
            </button>
          )}
          <button type="button" className={chips.chip} disabled={busy} onClick={drop}>
            {tt('leave.drop', 'Leave without saving')}
          </button>
          <button type="button" ref={stay} className={chips.chip} disabled={busy} onClick={keep}>
            {tt('design.keepEditing', 'Keep editing')}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
