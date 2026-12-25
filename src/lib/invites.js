// What an invite link says about itself, in one place: the join page, the
// registration and the organiser's list of codes all read it here (742).

import { apiMessage } from '@/lib/apiMessage';
import { formatWithZone } from '@/lib/datetime';

const CODE_SHAPE = /^[A-Za-z0-9_-]{1,64}$/;

/** The code out of an address or a box, or '' when it cannot be one. */
export function cleanInviteCode(value) {
  const code = String(value || '').trim();
  return CODE_SHAPE.test(code) ? code : '';
}

export const inviteJoinPath = (slug, code) =>
  `/tournaments/${encodeURIComponent(slug)}/join/${encodeURIComponent(code)}`;

/** A refusal in words, with its times written in the reader's own zone. */
export function inviteMessage(tt, source, key, english) {
  // A browser's own failure has no code, and apiMessage knows what to do.
  if (!source?.code) return apiMessage(tt, source, key, english);
  const data = source.data || {};
  return apiMessage(tt, {
    status: 'error',
    code: source.code,
    message: source.message,
    data: {
      ...data,
      opens_at: data.opens_at ? formatWithZone(data.opens_at) : '',
      closes_at: data.closes_at ? formatWithZone(data.closes_at) : '',
    },
  }, key, english);
}

const REFUSAL_FOR_STATE = { not_yet: 'INVITE_NOT_OPEN', over: 'INVITE_OVER', spent: 'INVITE_SPENT' };

/** Why a link that answers cannot be used right now, or '' when it can. */
export function inviteStateProblem(tt, link) {
  const code = REFUSAL_FOR_STATE[link?.state];
  if (!code) return '';
  return inviteMessage(tt, {
    code, data: { opens_at: link.opens_at, closes_at: link.closes_at },
  }, 'invite.notUsable', 'This link cannot be used.');
}

// The code is kept on this device while somebody registers: the address loses
// it after a card payment, and a saved registration is picked up later.
const storeKey = (slug) => `ventInvite:${slug}`;

export function rememberInvite(slug, code) {
  if (!slug || typeof window === 'undefined') return;
  try {
    if (code) window.localStorage.setItem(storeKey(slug), code);
    else window.localStorage.removeItem(storeKey(slug));
  } catch {
    // Storage is blocked: the registration asks for the code again.
  }
}

export function recallInvite(slug) {
  if (!slug || typeof window === 'undefined') return '';
  try {
    return cleanInviteCode(window.localStorage.getItem(storeKey(slug)));
  } catch {
    return '';
  }
}
