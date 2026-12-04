'use client';
import { useEffect } from 'react';
import { signOut } from 'next-auth/react';
import { clearSessionCookies } from '@/lib/logout';
import { isGatedPath } from '@/lib/gatedRoutes';
import { splitLocale } from '@/lib/locale';

/**
 * Global session-expiry handler.
 *
 * The backend uses a single, short-lived `login_session_token` (regenerated on
 * every login, 120-min timeout). When it dies, authed API calls come back 401.
 * Without this guard the app keeps rendering stale/blank data (0 VC, wrong
 * identity) instead of sending the user to re-authenticate.
 *
 * Rule: sign out ONLY when a request that CARRIED an `Authorization: Bearer`
 * header comes back 401 - i.e. "the token I sent is dead". A 401 on a tokenless
 * request (a race before the session hydrates) is ignored, so we never
 * false-logout a still-valid session. Non-API and NextAuth (/api/auth/*) traffic
 * is excluded by the API_BASE prefix check.
 */
const API_BASE = process.env.NEXT_PUBLIC_API_URL || '';
const AUTH_PATH = /^\/(login|signup|forgot-password|reset-password|verify-email|email-verified|onboarding)/;

// Module-level latch so concurrent 401s trigger exactly one signOut.
let signingOut = false;

function bearerOf(input, init) {
  try {
    let raw = init && init.headers;
    if (!raw && input && typeof input === 'object' && 'headers' in input) raw = input.headers;
    if (!raw) return '';
    const auth = new Headers(raw).get('authorization') || '';
    const m = auth.match(/^bearer\s+(\S+)/i);
    return m ? m[1] : '';
  } catch {
    return '';
  }
}

function hadBearer(input, init) {
  return Boolean(bearerOf(input, init));
}

// Whether the session still carries the token that just came back 401.
//
// Signing in again replaces the session while requests made with the old token
// are still in flight. One of those answering 401 used to sign the person out
// AFTER the new session was in place, and the sign-out told the server to end
// the session it now held: the NEW one. Every sign-in that passes two-factor,
// Google, Discord or AFC lands on /auth/external, so somebody whose token had
// expired was signed straight back out (B15 walk, 4 December 2026). A token
// that is no longer the session's is somebody else's problem, not a reason to
// sign anybody out.
async function stillTheSessionToken(sent) {
  try {
    const res = await fetch('/api/auth/session', { cache: 'no-store' });
    const session = await res.json();
    const current = session?.user?.sessionToken || '';
    return !current || current === sent;
  } catch {
    return true;
  }
}

export default function SessionExpiryGuard() {
  useEffect(() => {
    if (typeof window === 'undefined' || !window.fetch) return;

    const orig = window.fetch;
    if (orig.__ventExpiryWrapped) return;

    const wrapped = async (...args) => {
      const res = await orig(...args);
      try {
        const [input, init] = args;
        const url = typeof input === 'string' ? input : (input && input.url) || '';
        if (
          res.status === 401 &&
          API_BASE &&
          url.startsWith(API_BASE) &&
          !signingOut &&
          hadBearer(input, init)
        ) {
          // The locale prefix has to come off first. This test read
          // `/fr/admin` and `startsWith('/admin')` was false, so a dead admin
          // token fell through to the branch below and signed the admin out of
          // the entire site - the opposite of what the next comment promises.
          const path = splitLocale(window.location.pathname).path;
          // The console used to have an identity of its own and a login screen
          // of its own, and a dead token there had to be kept away from the
          // main app. It reads the site session now, so an expired token in the
          // console is the same expired token everywhere: it goes to the one
          // sign-in, and comes back to the console afterwards.
          if (path.startsWith('/admin')) {
            try {
              localStorage.removeItem('adminUser');
              localStorage.removeItem('adminToken');
            } catch {}
            window.location.replace('/login?next=/admin&expired=1');
          } else if (!AUTH_PATH.test(path) && !path.startsWith('/auth/external')) {
            signingOut = true;
            // Checked off the response path: the caller has its answer at once.
            const sent = bearerOf(input, init);
            stillTheSessionToken(sent).then((same) => {
            if (!same) { signingOut = false; return; }
            // Drop the stale identity cache so the next login paints fresh.
            try {
              localStorage.removeItem('userProfile');
              localStorage.removeItem('authToken');
            } catch {}
            // Absolute URL on purpose. NEXTAUTH_URL is a server-only variable,
            // so it is not inlined into the browser bundle and next-auth's client
            // falls back to http://localhost:3000 - which is what a relative
            // callbackUrl resolves against in production.
            // Through the shared helper, which also expires the httpOnly
            // `session` cookie. signOut() alone leaves it, and the middleware
            // accepts it on its own, so an expired token used to leave the
            // browser still holding a credential the app would take.
            // A dead token on a PUBLIC page leaves the reader on the page,
            // as a stranger. Only a page that needs an account goes to the
            // sign-in, and it says why and where to come back to. Found on
            // the emulator: a stale cookie turned the event page into
            // "Your session expired".
            const back = isGatedPath(path)
              ? `${window.location.origin}/login?expired=1&next=${encodeURIComponent(path)}`
              : window.location.href;
            clearSessionCookies().then(() => {
              signOut({ callbackUrl: back });
            });
            });
          }
        }
      } catch {
        /* never let the guard break a real response */
      }
      return res;
    };
    wrapped.__ventExpiryWrapped = true;
    window.fetch = wrapped;

    return () => {
      // Only unpatch if nothing re-wrapped on top of us.
      if (window.fetch === wrapped) window.fetch = orig;
    };
  }, []);

  return null;
}
