// The wallet PIN, asked about and set from one place (inbox 636, 4 December 2026).
//
// The PIN lives on the wallet (UserWallet.pin_hash on the server), and
// wallets.check_pin is the only thing that ever compares it, at every door
// coins leave by. Settings kept its own copy instead: a `wallet_pin_set` flag
// in the settings blob, written when Save was pressed, with the PIN itself sent
// nowhere. It said "Wallet PIN saved" and the card read "No PIN set yet" on the
// next load, and the wallet still refused every send for want of a PIN.
//
// So every screen that shows whether a PIN exists, or sets one, comes through
// here: the settings card, /wallets/pin and onboarding.

import { jsonHeaders } from '@/lib/authHeader';

const API = process.env.NEXT_PUBLIC_API_URL;

/** Keep only digits, at most four. */
export const pinDigits = (value) => String(value || '').replace(/\D/g, '').slice(0, 4);

/**
 * Whether this account's wallet has a PIN: true, false, or null when the
 * wallet could not be asked (signed out, offline, an error). Null is not
 * "no PIN": a screen shows nothing rather than "No PIN set yet" on a guess.
 */
export async function loadPinStatus(token) {
  if (!token) return null;
  try {
    const res = await fetch(`${API}/auth/wallet/balance/`, { headers: jsonHeaders(token) });
    const body = await res.json().catch(() => ({}));
    if (body?.status !== 'success') return null;
    return Boolean(body.data?.has_pin);
  } catch {
    return null;
  }
}

/**
 * The first thing wrong with what was typed, as a translated sentence, or ''.
 * `changing` is true when a PIN already exists: the current one is then needed.
 */
export function pinProblem(tt, { changing, currentPin = '', newPin = '', confirmPin = '' }) {
  if (changing && !/^\d{4}$/.test(currentPin)) {
    return tt('msg.enterYourCurrentDigitPin', 'Enter your current 4-digit PIN.');
  }
  if (!/^\d{4}$/.test(newPin)) {
    return tt('msg.pinMustBeExactlyDigits', 'PIN must be exactly 4 digits.');
  }
  if (newPin !== confirmPin) {
    return tt('msg.newPinAndConfirmationDo', 'New PIN and confirmation do not match.');
  }
  if (changing && currentPin === newPin) {
    return tt('msg.yourNewPinMustBe', 'Your new PIN must be different from your current PIN.');
  }
  return '';
}

/**
 * Set the PIN, or change it when `currentPin` is given. Returns the server's
 * envelope, or {status: 'error'} when the request never arrived; the caller
 * turns a refusal into words with apiMessage.
 */
export async function savePin(token, { newPin, currentPin }) {
  try {
    const res = await fetch(`${API}/auth/wallet/pin/set/`, {
      method: 'POST',
      headers: jsonHeaders(token),
      body: JSON.stringify(currentPin ? { new_pin: newPin, current_pin: currentPin } : { new_pin: newPin }),
    });
    return await res.json().catch(() => ({ status: 'error' }));
  } catch {
    return { status: 'error', code: 'NETWORK' };
  }
}

/**
 * Whether a refusal is one the PIN prompt answers: the door wants the PIN
 * (PIN_NEEDED, sent when none came and not counted as a wrong try), or the one
 * typed was wrong, or the wallet is locked for a while. A screen presses
 * without a PIN, opens the prompt on these, and presses again with it, so it
 * never needs to know beforehand whether the wallet or a card is paying
 * (inbox 636: Premium, a subscription's first charge, a prize top-up).
 */
const PIN_ASKS = ['PIN_NEEDED', 'INVALID_PIN', 'PIN_LOCKED'];
export const asksForPin = (body) => PIN_ASKS.includes(body?.code);
