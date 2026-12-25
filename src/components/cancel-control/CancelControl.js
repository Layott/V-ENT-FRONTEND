'use client';

// Cancelling an event, and everybody who paid gets it back.
//
// CEO, 18 September 2026: "if an event is cancelled then refunds must
// happen." The delete control has pointed at "cancel the event first, which
// refunds the holders" since it was written, and the organiser had no cancel
// control at all. This is it: a reason (everybody holding a ticket is told
// why), a second press, and the summary of what came back.

import { useState } from 'react';
import { LuCircleOff } from 'react-icons/lu';
import { apiMessage } from '@/lib/apiMessage';
import { useT } from '@/i18n/LanguageProvider';
import { plural } from '@/lib/plural';
import styles from '@/components/delete-control/delete-control.module.css';

const API = process.env.NEXT_PUBLIC_API_URL;

/** What a cancel gave back and what still waits, in words. The one place that
 *  says it: the organiser's panel, My events and the admin console all ask. */
export function refundText(tt, refunds) {
  const failed = (refunds.failed || []).length;
  const said = [];
  if (refunds.refunded > 0) said.push(plural(tt, refunds.refunded,
    'cancelEvent.refundedOne', '{n} paid ticket refunded: {vc} VC back to V-ENT wallets. A card payment made without an account goes back to the card.',
    'cancelEvent.refunded', '{n} paid tickets refunded: {vc} VC back to V-ENT wallets. A card payment made without an account goes back to the card.')
    .replace('{vc}', String(refunds.coins || 0)));
  if (failed > 0) said.push(plural(tt, failed,
    'cancelEvent.failedOne', '{n} card refund was refused by the gateway; V-ENT will retry it.',
    'cancelEvent.failed', '{n} card refunds were refused by the gateway; V-ENT will retry them.'));
  if (refunds.no_way_back > 0) said.push(plural(tt, refunds.no_way_back,
    'cancelEvent.noWayBackOne', '{n} paid ticket has no wallet or card payment to refund. Contact V-ENT to settle it.',
    'cancelEvent.noWayBack', '{n} paid tickets have no wallet or card payment to refund. Contact V-ENT to settle them.'));
  if (refunds.orders > 0) said.push(tt('cancelEvent.extra',
    'Stall orders were refunded: {vc} VC.').replace('{vc}', String(refunds.orders_coins || 0)));
  if (refunds.pitches > 0) said.push(tt('cancelEvent.pitches',
    "Stall pitches were refunded from the organiser's wallet: {vc} VC.").replace('{vc}', String(refunds.pitches_coins || 0)));
  if (refunds.pitches_short > 0) said.push(tt('cancelEvent.pitchesShort',
    "The organiser's wallet could not cover {vc} VC of stall pitches. Once it is topped up, V-ENT refunds them.").replace('{vc}', String(refunds.pitches_short)));
  if (refunds.orders_short?.length > 0) said.push(tt('cancelEvent.short',
    'These orders wait for the stall to top up its wallet first: {codes}.').replace('{codes}', refunds.orders_short.join(', ')));
  return said.join(' ') || tt('cancelEvent.nothing', 'Nobody had paid, so there was nothing to refund.');
}

export default function CancelControl({
  reference,        // the event's slug
  name,
  token,
  onCancelled,      // (data) after the server says yes
  className = '',
  // Opened from a row menu (inbox 594): the question shows at once, and
  // stepping back hands control to the row again.
  startAsking = false,
  onClose,
}) {
  const tt = useT();
  const [asking, setAsking] = useState(!!startAsking);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [done, setDone] = useState(null);

  const send = async () => {
    setBusy(true);
    setProblem('');
    try {
      const res = await fetch(`${API}/event/${reference}/cancel/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json',
                   Authorization: `Bearer ${token || ''}` },
        body: JSON.stringify({ reason: reason.trim() }),
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok && body.status === 'success') {
        setDone(body.data?.refunds || {});
        if (onCancelled) onCancelled(body.data);
        return;
      }
      setProblem(apiMessage(tt, body, 'cancelEvent.failed', 'That could not be cancelled.'));
    } catch {
      setProblem(tt('api.NETWORK_UNREACHABLE',
        'Could not reach the server. Check the connection and try again.'));
    } finally {
      setBusy(false);
    }
  };

  const stop = () => { setAsking(false); setProblem(''); setReason(''); if (onClose) onClose(); };

  if (done) {
    return (
      <div className={styles.ask} role="status">
        <p className={styles.question}>
          {tt('cancelEvent.done', '{name} is cancelled.').replace('{name}', name || '')}
        </p>
        <p className={styles.reassure}>
          {refundText(tt, done)}
        </p>
      </div>
    );
  }

  if (!asking) {
    return (
      <button type="button" className={`${className} ${styles.trigger}`}
              onClick={() => setAsking(true)}>
        <LuCircleOff aria-hidden="true" /> {tt('cancelEvent.cancel', 'Cancel the event')}
      </button>
    );
  }

  return (
    <div className={styles.ask}>
      <p className={styles.question}>
        {tt('cancelEvent.ask', 'Cancel {name} and refund everybody?').replace('{name}', name || '')}
      </p>
      <p className={styles.reassure}>
        {tt('cancelEvent.reassure', 'It stops selling and leaves the listing; its page keeps answering with the notice. Every paid ticket is refunded: to the V-ENT wallet of whoever paid, or to the card when it was bought without an account. Orders waiting at a stall and stall pitches are refunded too; pitches come out of your wallet. Everybody holding a ticket is told, with your reason.')}
      </p>
      <label className={styles.reassure}>
        {tt('cancelEvent.why', 'Why is it being cancelled?')}
        <input type="text" className={styles.input} value={reason} maxLength={500}
               onChange={e => setReason(e.target.value)}
               placeholder={tt('cancelEvent.whyPlaceholder', 'The venue fell through')} />
      </label>
      {problem && <p className={styles.problem} role="alert">{problem}</p>}
      <div className={styles.actions}>
        {!problem && (
          <button type="button" className={styles.danger} disabled={busy || !reason.trim()}
                  onClick={send}>
            {busy ? tt('cancelEvent.cancelling', 'Cancelling and refunding...')
                  : tt('cancelEvent.yes', 'Yes, cancel it and refund everybody')}
          </button>
        )}
        <button type="button" className={styles.quiet} disabled={busy} onClick={stop}>
          {problem ? tt('ui.close.bbfa', 'Close') : tt('cancelEvent.keep', 'Keep it')}
        </button>
      </div>
    </div>
  );
}
