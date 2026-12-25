// Keeping the pressed row where it was (N30). A save, a draw or a send changes
// what is above and below it, and the browser picked another box to hold still.

const scrollerOf = el => {
  for (let node = el?.parentElement; node; node = node.parentElement) {
    const flow = getComputedStyle(node).overflowY;
    if ((flow === 'auto' || flow === 'scroll') && node.scrollHeight > node.clientHeight) return node;
  }
  return document.scrollingElement;
};

/** `find` returns the row now on the page. Call `settle()` when the answer is in. */
export const holdPlace = find => {
  const first = find();
  if (!first) return { settle: () => {} };
  const height = window.innerHeight;
  // A row pressed while mostly off the screen is brought to where it can be read.
  const was = first.getBoundingClientRect().top;
  const top = was < 90 || was > height * 0.6 ? 120 : was;
  const scroller = scrollerOf(first);
  let until = Date.now() + 15000;
  const stop = () => { until = 0; };
  const events = ['wheel', 'touchstart', 'pointerdown', 'keydown'];
  events.forEach(name => window.addEventListener(name, stop, { passive: true, once: true }));
  const tick = () => {
    const row = find();
    if (row) {
      const moved = row.getBoundingClientRect().top - top;
      if (Math.abs(moved) > 1) scroller.scrollTop += moved;
    }
    if (Date.now() < until) requestAnimationFrame(tick);
    else events.forEach(name => window.removeEventListener(name, stop));
  };
  requestAnimationFrame(tick);
  return { settle: () => { if (until) until = Date.now() + 1500; } };
};
