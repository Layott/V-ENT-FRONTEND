// "Needs you" and the other doors of the console take a person to the control
// itself: found, scrolled clear of the header, and focused. The control may
// still be on its way (a tab just opened, a list still loading), so it is
// waited for. `open` names folds to press first when they are closed.

const HEADER = 96;

export default function bringIntoView(selector, { open = [], focus = true, tries = 80 } = {}) {
  if (typeof window === 'undefined') return;
  let left = tries;
  const look = () => {
    open.forEach(fold => document.querySelector(`${fold}[aria-expanded="false"]`)?.click());
    const el = selector.split('||').map(s => document.querySelector(s.trim())).find(Boolean);
    if (!el) {
      left -= 1;
      if (left > 0) window.setTimeout(look, 100);
      return;
    }
    let put = null;
    const settle = () => {
      // Somebody who has scrolled since is left where they are.
      if (!el.isConnected || (put !== null && Math.abs(window.scrollY - put) > 4)) return;
      const top = el.getBoundingClientRect().top + window.scrollY - HEADER;
      window.scrollTo({ top: Math.max(0, top) });
      put = window.scrollY;
      if (!focus) return;
      if (!el.matches('button, a, input, select, textarea, summary')) el.setAttribute('tabindex', '-1');
      el.focus({ preventScroll: true });
    };
    settle();
    // What sits around it may still be loading, and moves it.
    [600, 1600, 3000].forEach(wait => window.setTimeout(settle, wait));
  };
  window.setTimeout(look, 0);
}
