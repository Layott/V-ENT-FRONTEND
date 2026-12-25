'use client';

// Where Paystack sends a guest back to after paying.
//
// The tickets are issued HERE, from the reference, rather than when the payment
// was started. A ticket that exists before the money does is a ticket somebody
// can screenshot, and a payment abandoned halfway leaves nothing to clean up.
//
// Safe to open twice: the browser returning and Paystack calling back are two
// arrivals for one payment, and the endpoint answers the second one with the
// tickets it already made rather than making more.

import { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { LuCheck, LuTicket, LuTriangleAlert } from 'react-icons/lu';
import { apiMessage } from '@/lib/apiMessage';
import { useT } from '@/i18n/LanguageProvider';
import Header from '@/components/header/Header';
import MobileHeader from '@/components/mobile-header/MobileHeader';
import Sidebar from '@/components/sidebar/Sidebar';
import BottomMenu from '@/components/bottom-menu/BottomMenu';
import { GamesJoinedNote } from '@/components/party-games/CheckoutGames';
import styles from './confirmed.module.css';
import { returnReference } from '@/lib/payReturn';
import BackLink from '@/components/back-link/BackLink';

const API = process.env.NEXT_PUBLIC_API_URL;

function Confirmed() {
  const tt = useT();
  const params = useSearchParams();
  // Paystack's `reference` or `trxref`, Flutterwave's `tx_ref`.
  const reference = returnReference(params);

  const [state, setState] = useState('working');
  const [tickets, setTickets] = useState([]);
  const [games, setGames] = useState([]);
  const [error, setError] = useState('');
  // Paid, but the event was called off meanwhile: the money is going back.
  const [calledOff, setCalledOff] = useState(false);

  const verify = useCallback(async () => {
    if (!reference) {
      setState('failed');
      setError(tt('confirmed.noReference',
        'There is no payment reference in this address, so there is nothing to confirm.'));
      return;
    }
    try {
      const res = await fetch(`${API}/event/guest-verify/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reference }),
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok && body.status === 'success') {
        setTickets(body.data.tickets || []);
        // The party games ticked before paying (inbox 434, G2), joined by the
        // server as the tickets were issued.
        setGames(body.data.games || []);
        setState('done');
        return;
      }
      setCalledOff(body.code === 'PAID_EVENT_CANCELLED');
      setError(apiMessage(tt, body, 'api.PAYMENT_NOT_COMPLETE',
        'That payment has not gone through.'));
      setState('failed');
    } catch {
      setError(tt('api.NETWORK_UNREACHABLE',
        'Could not reach the server. Check the connection and try again.'));
      setState('failed');
    }
  }, [reference]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { verify(); }, [verify]);

  return (
    <div className={styles.page}>
      <Header />
      <MobileHeader />
      {/* The header leaves the sidebar's column on a desktop whether or not
          a sidebar is drawn; without one it read as a broken page (audit 557).
          The signed-out sidebar serves a guest holding a ticket just as well. */}
      <Sidebar />

      <main className={styles.main}>
        <BackLink href="/events">{tt('back.toEvents', 'Back to events')}</BackLink>
        {state === 'working' && <>
          <h1 className={styles.title}>{tt('confirmed.checking', 'Checking the payment')}</h1>
          <p className={styles.sub}>
            {tt('confirmed.wait', 'This takes a moment. Do not close the page.')}
          </p>
        </>}

        {state === 'done' && <>
          <h1 className={styles.title}>
            <LuCheck aria-hidden="true" /> {tt('confirmed.done', 'Paid. That is booked')}
          </h1>
          <p className={styles.sub}>
            {tt('confirmed.sent', 'The ticket has been emailed to you. Bring the code below, or the email, to the door.')}
          </p>
          <ul className={styles.codes}>
            {tickets.map(t => <li key={t.code} className={styles.code}>
              <LuTicket aria-hidden="true" />
              <strong>{t.code}</strong>
              {t.attendee_name && <span>{t.attendee_name}</span>}
            </li>)}
          </ul>
          <GamesJoinedNote rows={games} eventSlug={tickets[0]?.event_slug} />
          <p className={styles.sub}>
            {tt('guest.findAgain', 'You can find it again with your email address and the code, without an account.')}
            {' '}
            <Link href="/events/find-ticket" className={styles.link}>
              {tt('guest.findLink', 'Find a ticket')}
            </Link>
          </p>
        </>}

        {state === 'failed' && <>
          <h1 className={styles.title}>
            <LuTriangleAlert aria-hidden="true" />
            {calledOff ? tt('confirmed.calledOff', 'This event was cancelled')
              : tt('confirmed.failed', 'That did not go through')}
          </h1>
          <p className={styles.sub}>{error}</p>
          {/* Said plainly, because the first fear is having been charged. With
              no reference in the address there is nothing below to quote, so
              the page says where the ticket can be found instead (audit 557). */}
          {reference ? <>
            <p className={styles.sub}>
              {calledOff ? tt('confirmed.calledOffRef', 'Your payment reference, if you need to ask about the refund:')
                : tt('confirmed.noCharge', 'No ticket has been issued. If money did leave your account, keep this page and contact the organiser with the reference below.')}
            </p>
            <p className={styles.code}><strong>{reference}</strong></p>
          </> : <p className={styles.sub}>
            {tt('confirmed.noChargeNoRef', 'No ticket has been issued. If you did pay, your ticket can be found with your email address.')}
            {' '}
            <Link href="/events/find-ticket" className={styles.link}>
              {tt('guest.findLink', 'Find a ticket')}
            </Link>
          </p>}
        </>}
      </main>

      <BottomMenu />
    </div>
  );
}

export default function TicketConfirmed() {
  return (
    <Suspense fallback={<div style={{ minHeight: '100vh', backgroundColor: '#131316' }} />}>
      <Confirmed />
    </Suspense>
  );
}
