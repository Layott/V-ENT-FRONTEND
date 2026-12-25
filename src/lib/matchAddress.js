// Takes ?match= off the address when a match room closes, or a reload opens it
// again. A pop-up has its own history entry on top of the link's: cleaning the
// address there leaves ?match= underneath, and Back opens the room again. The
// dialog manager steps back off that entry, so the one under it is cleaned then.
export function dropMatchFromAddress() {
  const strip = () => {
    const url = new URL(window.location.href);
    if (!url.searchParams.has('match')) return;
    url.searchParams.delete('match');
    // null, never history.state: that carries the router's own mark, and the
    // router then keeps the old address and writes it back.
    window.history.replaceState(null, '', url);
  };
  if (window.history.state?.ventDialog) {
    window.addEventListener('popstate', () => window.setTimeout(strip, 0), { once: true });
  } else strip();
}
