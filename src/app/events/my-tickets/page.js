'use client';

import { appLocale } from '@/lib/appLocale';
import { formatPrice, isForeign } from '@/lib/eventMoney';
import { formatDate as libFormatDate } from '@/lib/datetime';
import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useSession } from 'next-auth/react';
import { apiMessage } from '@/lib/apiMessage';
import ErrorState from '@/components/error-state/ErrorState';
import Link from 'next/link';
import { FaTicketAlt, FaQrcode, FaCheckCircle, FaTimesCircle, FaRegClock } from 'react-icons/fa';
import { IoCalendarOutline, IoLocationOutline } from 'react-icons/io5';
import { MdOutlineClose } from 'react-icons/md';
import Header from '@/components/header/Header';
import MobileHeader from '@/components/mobile-header/MobileHeader';
import BottomMenu from '@/components/bottom-menu/BottomMenu';
import Sidebar from '@/components/sidebar/Sidebar';
import styles from './my-tickets.module.css';
import { useT } from '@/i18n/LanguageProvider';
import { useTx } from '@/i18n/LanguageProvider';
import UserChip from '@/components/user-chip/UserChip';
import VendorOrders from '@/components/vendor-orders/VendorOrders';
import { fuzzyMatches } from '@/lib/fuzzy';
import BackLink from '@/components/back-link/BackLink';
import WaitingReviews from '@/components/reviews/WaitingReviews';
import { markScrimDown, isScrimClick } from '@/lib/scrim';
const STATUS_FILTERS = [{
  id: 'all'
}, {
  id: 'active'
}, {
  id: 'used'
}, {
  id: 'refunded'
}];
// A calendar date (the day a ticket admits) is the same day everywhere;
// the shared formatter knows a date-only string and draws it in UTC.
const formatCalendarDate = day => libFormatDate(day, { fallback: '-' });
const formatDate = iso => {
  if (!iso) return '-';
  return new Date(iso).toLocaleDateString(appLocale(), {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  });
};
const formatDateTime = iso => {
  if (!iso) return '-';
  return new Date(iso).toLocaleString(appLocale(), {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
};
const tierClass = (tier = '') => {
  const t = tier.toLowerCase();
  if (t.includes('vip')) return 'vip';
  if (t.includes('back')) return 'backstage';
  return 'general';
};

// A REAL scannable QR of the ticket code. The previous implementation drew a
// decorative grid from a seed - it looked like a QR but encoded nothing, so it
// could never be scanned at the door.
const TicketQr = ({
  value,
  size = 220,
  className
}) => {
  const tt = useT();
  const canvasRef = useRef(null);
  useEffect(() => {
    if (!canvasRef.current || !value) return;
    let cancelled = false;
    (async () => {
      try {
        const QRCode = (await import('qrcode')).default;
        if (cancelled || !canvasRef.current) return;
        await QRCode.toCanvas(canvasRef.current, value, {
          width: size,
          margin: 1,
          color: {
            dark: '#000000',
            light: '#ffffff'
          },
          errorCorrectionLevel: 'M'
        });
      } catch {
        // Leave the canvas blank - the code is always shown as text beneath it.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [value, size]);
  return <canvas ref={canvasRef} className={className} width={size} height={size} aria-label={tt('tickets.codeLabel', 'Ticket {code}').replace('{code}', value)} />;
};

// GET /event/my-tickets/ returns nested event/tier objects and the API's own
// status vocabulary. Flatten it into what this page renders.
const STATUS_MAP = {
  valid: 'active',
  checked_in: 'used',
  refunded: 'refunded',
  cancelled: 'refunded'
};
const normaliseTicket = t => ({
  ...t,
  id: t.id,
  code: t.code,
  // The sealed payload when the server has one, else the bare code. Only the QR
  // reads this; the code printed under it stays the bare code.
  qr: t.qr || t.code,
  status: STATUS_MAP[t.status] || t.status,
  tier: t.tier?.name || t.tier || '',
  event_id: t.event?.event_id ?? t.event?.id,
  event_name: t.event?.name || '',
  // start_date carries the time; event_date is the legacy date-only column.
  event_date: t.event?.start_date || t.event?.event_date || null,
  // The day THIS ticket admits, when the tier is for one day of several.
  // A Day 2 pass read the event's first day here (18 September 2026).
  ticket_day: t.tier?.day || null,
  ticket_day_label: t.tier?.day_label || '',
  location: t.event?.location || t.event?.event_link || '',
  price_vc: t.price_vc,
  attendee_name: t.attendee_name || '',
  // Whether this event lets people admit themselves, so the control below is
  // offered only where pressing it will work.
  self_check_in: !!t.event?.self_check_in
});
const MyTickets = () => {
  const tx = useTx();
  const tt = useT();
  const {
    data: session
  } = useSession();

  const closeTicket = () => {
    setActiveTicket(null);
    setGiveOpen(false);
    setGiveTo('');
    setGiveName('');
    setGiveError('');
    setGiveDone('');
  };

  const giveItAway = async () => {
    if (!activeTicket || !giveTo.trim()) return;
    setGiveBusy(true);
    setGiveError('');
    let body = {};
    try {
      const res = await fetch(
        `${process.env.NEXT_PUBLIC_API_URL}/event/ticket/${encodeURIComponent(activeTicket.code)}/transfer/`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session?.user?.sessionToken}`
          },
          body: JSON.stringify({ to: giveTo.trim(), name: giveName.trim() })
        });
      body = await res.json();
      if (!res.ok || body.status !== 'success') {
        setGiveError(apiMessage(tt, body, 'api.couldNotTransfer',
          'That ticket could not be transferred.'));
        setGiveBusy(false);
        return;
      }
    } catch {
      setGiveError(tt('api.networkProblem', 'The network is not answering. Try again.'));
      setGiveBusy(false);
      return;
    }
    setGiveBusy(false);
    setGiveDone(tt('tickets.gaveItAway', 'It is theirs now, and it has a new code. Yours no longer opens the gate.'));
    // The open card says so too: it read "Active" with a live "Check myself
    // in" under a sentence saying the code no longer opens the gate.
    setActiveTicket(current => (current ? { ...current, status: 'transferred', self_check_in: false } : current));
    // The ticket is somebody else's, so it leaves this list. Reloading rather
    // than editing the row in place: a ticket given to an address that is not
    // this account is gone, and a row edited in place would still be sitting
    // there looking usable.
    await fetchTicketsRef.current({ quiet: true });
  };

  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [activeTicket, setActiveTicket] = useState(null);
  // The counts the API computed from the same rows it sent. Kept apart from
  // the list so the two can never disagree about how many there are.
  const [serverCounts, setServerCounts] = useState(null);
  // Giving a ticket away. Held here rather than in the modal so the panel
  // closes when the modal does, and a half-typed address never survives to
  // reappear against a different ticket.
  const [giveOpen, setGiveOpen] = useState(false);
  const [giveTo, setGiveTo] = useState('');
  const [giveName, setGiveName] = useState('');
  const [giveBusy, setGiveBusy] = useState(false);
  const [giveError, setGiveError] = useState('');
  const [giveDone, setGiveDone] = useState('');
  const authHeaders = useCallback(() => ({
    Authorization: `Bearer ${session?.user?.sessionToken || ''}`,
    'Content-Type': 'application/json'
  }), [session?.user?.sessionToken]);
  // A request that did not come back is not "No tickets yet." The empty state
  // is for a real empty list; a failure says so and offers the loader again.
  const [loadError, setLoadError] = useState(null);
  const fetchTickets = useCallback(async ({ quiet = false } = {}) => {
    if (!session?.user?.sessionToken) return;
    if (!quiet) setLoading(true);
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/event/my-tickets/`, {
        headers: authHeaders()
      });
      const data = await res.json();
      if (data.status === 'success') {
        setTickets((data.data.tickets || []).map(normaliseTicket));
        setServerCounts(data.data.counts || null);
        setLoadError(null);
      } else {
        setLoadError(apiMessage(tt, data, 'tickets.loadFailed', 'Your tickets did not load.'));
      }
    } catch (err) {
      setLoadError(apiMessage(tt, err, 'tickets.loadFailed', 'Your tickets did not load.'));
    } finally {
      if (!quiet) setLoading(false);
    }
  }, [authHeaders, session?.user?.sessionToken, tt]);
  useEffect(() => {
    fetchTickets();
  }, [fetchTickets]);

  // A ticket changes state at a door, not in this tab. Coming back to the page
  // is the moment somebody wants the truth, and a slow poll covers the case of
  // watching it while a friend is scanned in. Both are quiet: a refresh that
  // blanks the list to a spinner would be worse than a stale number.
  // Through a ref: naming `fetchTickets` here re-armed the 30 second interval
  // on every render, so it rarely reached 30 seconds and the page's own
  // comment about a slow poll was not describing what ran. Found by
  // `scripts/check-live-updates.mjs`.
  const fetchTicketsRef = useRef(fetchTickets);
  useEffect(() => { fetchTicketsRef.current = fetchTickets; }, [fetchTickets]);

  useEffect(() => {
    if (!session?.user?.sessionToken) return undefined;
    const again = () => {
      if (document.visibilityState === 'visible') fetchTicketsRef.current({ quiet: true });
    };
    document.addEventListener('visibilitychange', again);
    window.addEventListener('focus', again);
    const timer = setInterval(again, 30000);
    return () => {
      document.removeEventListener('visibilitychange', again);
      window.removeEventListener('focus', again);
      clearInterval(timer);
    };
  }, [session?.user?.sessionToken]);
  const filtered = useMemo(() => {
    let out = [...tickets];
    if (statusFilter !== 'all') {
      out = out.filter(t => t.status === statusFilter);
    }
    if (search.trim()) {
      const q = search.toLowerCase();
      out = out.filter(t => fuzzyMatches(q, t.event_name) || fuzzyMatches(q, t.location) || fuzzyMatches(q, t.qr_code));
    }
    return out;
  }, [tickets, statusFilter, search]);
  const counts = useMemo(() => {
    if (serverCounts) return serverCounts;
    const c = {
      all: tickets.length,
      active: 0,
      used: 0,
      refunded: 0
    };
    tickets.forEach(t => {
      if (c[t.status] !== undefined) c[t.status] += 1;
    });
    return c;
  }, [tickets, serverCounts]);
  // Four literal keys, not tx(label) and not an interpolated key.
  //
  // tx() looks a key up by its English TEXT, and two different keys can share
  // one word: "Used" resolved to the config page's `cfg.used`, whose French is
  // "Occasion" - second-hand, not "already scanned". An interpolated key would
  // have been just as wrong and additionally invisible to check-keys.
  const filterLabel = id => ({
    all: tt("ui.all.6a72", "All"),
    active: tt("ui.active.a733", "Active"),
    used: tt("ui.ticket.used.4c72", "Used"),
    refunded: tt("ui.refunded.d6fb", "Refunded"),
    cancelled: tt('tickets.statusCancelled', 'Cancelled'),
    transferred: tt('tickets.statusGivenAway', 'Given away')
  }[id] || id);
  const statusIcon = s => {
    if (s === 'active') return <FaCheckCircle />;
    if (s === 'used') return <FaRegClock />;
    return <FaTimesCircle />;
  };
  return <div className={styles.pageContainer}>
      <Header />
      <MobileHeader />

      <main className={styles.mainContainer}>
        <Sidebar />

        <div className={styles.rightPaneContainer}>
          <BackLink href="/events">{tt('back.toEvents', 'Back to events')}</BackLink>
          <div className={styles.headerRow}>
            <div>
              <h1 className={styles.pageTitle}>
                <FaTicketAlt className={styles.titleIcon} /> {tt("ui.my.tickets.4ff2", "My Tickets")}
              </h1>
              <p className={styles.pageSub}>
                {tt("ui.purchased.event.passes.show.be01", "Your purchased event passes - show the QR at the door.")}
              </p>
            </div>
            <Link href="/events" className={styles.browseBtn}>
              {tt("ui.browse.events.2251", "Browse events")}
            </Link>
          </div>

          <WaitingReviews />

          <div className={styles.controlsRow}>
            <div className={styles.filterRow}>
              {STATUS_FILTERS.map(f => <button key={f.id} className={`${styles.filterBtn} ${statusFilter === f.id ? styles.filterBtnActive : ''}`} aria-pressed={statusFilter === f.id} onClick={() => setStatusFilter(f.id)} type="button">
                  {filterLabel(f.id)}
                  {/* A count is a fact about the tickets; a failed load has none to state. */}
                  {tickets.length > 0 && <span className={styles.filterCount}>{counts[f.id] || 0}</span>}
                </button>)}
            </div>
            <input type="text" placeholder={tt("ui.search.event.code.venue.0a2f", "Search by event, code, venue…")} className={styles.searchInput} value={search} onChange={e => setSearch(e.target.value)} />
          </div>

          {loading ? <p className={styles.stateText}>{tt("ui.loading.tickets.7d1b", "Loading your tickets…")}</p> : loadError && tickets.length === 0 ? <ErrorState message={loadError} onRetry={() => fetchTickets()} /> : filtered.length === 0 ? <div className={styles.emptyState}>
              <FaTicketAlt className={styles.emptyIcon} />
              <p className={styles.emptyTitle}>
                {tickets.length === 0 ? tx("No tickets yet.") : tx("No tickets match.")}
              </p>
              <p className={styles.emptySub}>
                {tickets.length === 0 ? tx("Buy a ticket to see it here.") : tx("Try a different filter.")}
              </p>
              <Link href="/events" className={`${styles.emptyBtn} redBTN`}>
                {tt("ui.browse.events.2251", "Browse events")}
              </Link>
            </div> : <div className={styles.ticketGrid}>
              {filtered.map(t => {
            const tCls = tierClass(t.tier);
            return <button key={t.id} className={styles.ticketCard} onClick={() => setActiveTicket(t)} type="button">
                    <div className={`${styles.ticketLeft} ${styles['leftTier_' + tCls]}`}>
                      <div className={styles.qrThumb}>
                        <TicketQr value={t.qr || t.code} size={92} className={styles.qrCanvasSmall} />
                        <FaQrcode />
                      </div>
                      <p className={styles.ticketCode}>{t.qr_code}</p>
                    </div>

                    <div className={styles.ticketBody}>
                      <div className={styles.ticketHeader}>
                        <span className={`${styles.tierBadge} ${styles['tier_' + tCls]}`}>
                          {t.tier}
                        </span>
                        <span className={`${styles.statusBadge} ${styles['status_' + t.status]}`}>
                          {statusIcon(t.status)} {filterLabel(t.status)}
                        </span>
                      </div>

                      <h2 className={styles.eventName}>{t.event_name}</h2>

                      <div className={styles.metaRow}>
                        <span className={styles.metaItem}>
                          <IoCalendarOutline /> {t.ticket_day
                            ? `${formatCalendarDate(t.ticket_day)}${t.ticket_day_label ? ` · ${t.ticket_day_label}` : ''}`
                            : formatDate(t.event_date)}
                        </span>
                        <span className={styles.metaItem}>
                          <IoLocationOutline /> {t.location}
                        </span>
                      </div>

                      <p className={styles.attendee}>
                        {tt("ui.attendee.7124", "Attendee:")}{' '}
                        {t.holder
                          ? <UserChip user={t.holder} size={20} />
                          : (t.attendee_name || '-')}
                      </p>

                      <span className={styles.viewHint}>{tt("ui.tap.view.full.qr.337d", "Tap to view full QR →")}</span>
                    </div>
                  </button>;
          })}
            </div>}

          {/* What was bought at the stalls, under the tickets, because it is
              the same question asked at the same moment: what am I holding for
              this event. It draws nothing when there are no orders. */}
          <VendorOrders token={session?.user?.sessionToken} />
        </div>
      </main>

      <BottomMenu />

      {/* Full QR modal */}
      {activeTicket && <div className={styles.modalOverlay} onPointerDown={markScrimDown} data-scrim="" onClick={e => {
      if (isScrimClick(e)) closeTicket();
    }}>
          <div className={styles.qrModal}>
            <div className={styles.qrModalHeader}>
              <div>
                <p className={styles.qrModalTitle}>{activeTicket.event_name}</p>
                <p className={styles.qrModalSub}>
                  {activeTicket.ticket_day
                    ? `${formatCalendarDate(activeTicket.ticket_day)}${activeTicket.ticket_day_label ? ` · ${activeTicket.ticket_day_label}` : ''}`
                    : formatDateTime(activeTicket.event_date)} • {activeTicket.location}
                </p>
              </div>
              <button className={styles.qrModalClose} onClick={closeTicket} type="button" aria-label={tt("ui.close.bbfa", "Close")}>
                <MdOutlineClose />
              </button>
            </div>

            <div className={styles.qrModalBody}>
              <div className={styles.qrLargeWrap}>
                <TicketQr value={activeTicket.qr || activeTicket.code} size={220} className={styles.qrCanvas} />
                <p className={styles.qrLargeCode}>{activeTicket.code}</p>
              </div>

              <div className={styles.qrFacts}>
                <div className={styles.qrFact}>
                  <span className={styles.qrFactLabel}>{tt("ui.tier.5bd4", "Tier")}</span>
                  <span className={styles.qrFactValue}>{activeTicket.tier}</span>
                </div>
                <div className={styles.qrFact}>
                  <span className={styles.qrFactLabel}>{tt("ui.status.bae7", "Status")}</span>
                  <span className={`${styles.qrFactValue} ${styles['status_' + activeTicket.status]}`}>
                    {filterLabel(activeTicket.status)}
                  </span>
                </div>
                <div className={styles.qrFact}>
                  <span className={styles.qrFactLabel}>{tt("ui.attendee.aabc", "Attendee")}</span>
                  <span className={styles.qrFactValue}>
                    {/* A ticket holder may be a guest with no account at all,
                        and UserChip draws exactly that: plain text, no link,
                        because there is no profile to open. */}
                    {activeTicket.holder
                      ? <UserChip user={activeTicket.holder} size={24} />
                      : (activeTicket.attendee_name || '-')}
                  </span>
                </div>
                <div className={styles.qrFact}>
                  <span className={styles.qrFactLabel}>{tt("ui.purchased.8b70", "Purchased")}</span>
                  <span className={styles.qrFactValue}>
                    {formatDate(activeTicket.purchased_at)}
                  </span>
                </div>

              {/* CHECKING YOURSELF IN.
                  The page at /events/check-in/<code> has been built and
                  correct for days and nothing linked to it, so in practice
                  nobody could reach it. Same fault as the scanner staff could
                  not find. It is offered only where the organiser has turned
                  self check-in on, and only while the ticket is still unused. */}
              {activeTicket.self_check_in && activeTicket.status === 'active' && (
                <Link href={`/events/check-in/${encodeURIComponent(activeTicket.code)}`}
                      className={`${styles.selfCheckInBtn} grnBTN`}>
                  {tt('tickets.checkMyselfIn', 'Check myself in')}
                </Link>
              )}
                <div className={styles.qrFact}>
                  <span className={styles.qrFactLabel}>{tt("ui.price.3e82", "Price")}</span>
                  <span className={styles.qrFactValue}>
                    {/* In the currency it was bought in (inbox 642): a GBP ticket
                        cost GBP, and its naira value is not what anybody paid. */}
                    {isForeign(activeTicket.price_currency)
                      ? formatPrice(activeTicket.price_local, activeTicket.price_currency, appLocale())
                      : `₦${Number(activeTicket.price_ngn || activeTicket.price || 0).toLocaleString()}`}
                  </span>
                </div>
              </div>

              {/* Giving it away. Only while it is still unused: a ticket
                  that has already been through a gate cannot move, because
                  moving it would make the attendance figures name somebody who
                  was not there. */}
              {activeTicket.status !== 'checked_in' && activeTicket.status !== 'cancelled' && <div className={styles.giveBlock}>
                {giveDone
                  ? <p className={styles.giveDone}>{giveDone}</p>
                  : giveOpen
                    ? <>
                      <p className={styles.giveHint}>
                        {tt('tickets.giveHint', 'They get a new code by email and yours stops working straight away, so tell them before you send any screenshot you have already shared.')}
                      </p>
                      <label className={styles.giveLabel} htmlFor="give-to">
                        {tt('tickets.giveTo', 'Their email address or @username')}
                      </label>
                      <input id="give-to" name="give-to" className={styles.giveInput}
                             value={giveTo} autoComplete="off"
                             onChange={e => setGiveTo(e.target.value)}
                             placeholder="ada@example.com" />
                      <label className={styles.giveLabel} htmlFor="give-name">
                        {tt('tickets.giveName', 'The name for the door (optional)')}
                      </label>
                      <input id="give-name" name="give-name" className={styles.giveInput}
                             value={giveName} autoComplete="off"
                             onChange={e => setGiveName(e.target.value)} />
                      {giveError && <p className={styles.giveError}>{giveError}</p>}
                      <button type="button" className={`${styles.giveBtn} redBTN`}
                              disabled={giveBusy || !giveTo.trim()} onClick={giveItAway}>
                        {giveBusy
                          ? tt('tickets.giving', 'Transferring...')
                          : tt('tickets.giveConfirm', 'Give it to them')}
                      </button>
                      <button type="button" className={styles.giveCancel}
                              onClick={() => { setGiveOpen(false); setGiveError(''); }}>
                        {tt('ui.cancel', 'Cancel')}
                      </button>
                    </>
                    : <button type="button" className={styles.giveBtn}
                              onClick={() => setGiveOpen(true)}>
                        {tt('tickets.giveAway', 'Give this ticket to somebody else')}
                      </button>}
              </div>}

              {/* One filled button: when Check myself in is offered it is the
                  thing to press, and View event steps back (audit 557, M8). */}
              <Link href={`/events/${activeTicket.slug || activeTicket.event_id}`}
                    className={`${styles.viewEventBtn} ${activeTicket.self_check_in && activeTicket.status === 'active' ? styles.viewEventQuiet : 'redBTN'}`}>
                {tt("ui.view.event.7c27", "View event")}
              </Link>
            </div>
          </div>
        </div>}
    </div>;
};
export default MyTickets;