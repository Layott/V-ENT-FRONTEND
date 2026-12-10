// A page file that failed to download: a dropped connection, or a server that
// refused it under load (the Challengers Cup invite link, 10 December 2026,
// inbox 658). React's reset() re-renders what is already in memory and never
// fetches the file again, so "Try again" looked dead (inbox 659). Only a fresh
// load recovers it.
//
// Kept apart from ErrorScreen on purpose: the root error page must not import
// the dictionaries, and both pages ask this one question the same way.
const CHUNK_FAILURE = /ChunkLoadError|Loading (CSS )?chunk|Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/i;

export function isChunkFailure(error) {
  return Boolean(error) && CHUNK_FAILURE.test(`${error.name || ''} ${error.message || ''}`);
}

const RELOADED_KEY = 'vent:chunk-reload';

// Reload once per address per minute, so a file that is really missing shows
// the error page instead of reloading for ever. True when it reloaded.
export function reloadOnce() {
  try {
    const last = JSON.parse(sessionStorage.getItem(RELOADED_KEY) || 'null');
    if (last && last.path === window.location.pathname && Date.now() - last.at < 60000) return false;
    sessionStorage.setItem(RELOADED_KEY, JSON.stringify({ path: window.location.pathname, at: Date.now() }));
  } catch {
    // No storage (private mode): still reload, the guard is a courtesy.
  }
  window.location.reload();
  return true;
}

// "Try again": always a fresh load. Nothing on an error page is lost by it.
export function reloadNow() {
  try { sessionStorage.removeItem(RELOADED_KEY); } catch { /* none */ }
  window.location.reload();
}
