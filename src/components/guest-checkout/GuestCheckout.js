'use client';

// Buying a ticket without an account.
//
// Somebody buying a ticket to a one-off event should not have to make an
// account to do it. A platform that insists loses the sale rather than gaining
// a member, and the member it would have gained never comes back anyway.
//
// The fields come from the organiser, not from here. A five-a-side needs a
// shirt size, a conference needs a dietary requirement, a convention needs to
// know which day, and none of those is a field anybody could have guessed in
// advance. Email is the one thing always asked and never optional: a ticket
// with no way to reach the holder is not a ticket.
//
// Signing in is offered rather than required, and offered AFTER the form rather
// than in front of it, because a sign-in wall at the top of a checkout is the
// thing this exists to remove.

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { LuCheck, LuTicket } from 'react-icons/lu';
import { apiMessage } from '@/lib/apiMessage';
import { usePayProviders, onlyOption, providerName } from '@/lib/payMethods';
import { useT } from '@/i18n/LanguageProvider';
import { useCheckoutFields, CheckoutFieldList, quantityCeiling }
  from '@/components/checkout-fields/CheckoutFields';
import styles from './guest-checkout.module.css';
import { refFor } from '@/lib/referral';
import { formatNumber } from '@/lib/datetime';
import CurrencyChoice from '@/components/pay/CurrencyChoice';
import CheckoutGames, { GamesJoinedNote, recallPicks, rememberPicks } from '@/components/party-games/CheckoutGames';
import { QUOTE_CODES, useCurrencyQuotes } from '@/lib/payCurrency';
import { formatPrice, isForeign, tierIsFree } from '@/lib/eventMoney';
import { appLocale } from '@/lib/appLocale';
import { Promises } from '@/components/ladder/Ladder';

const API = process.env.NEXT_PUBLIC_API_URL;

// `currency` is what the event's prices are in (inbox 642). An event priced in
// pounds is bought here by everybody, signed in or not, because coins cannot
// pay it: `token` attaches the tickets to the account of whoever is signed
// in, and `defaultEmail` saves them typing the address they already gave.
export default function GuestCheckout({ eventRef, tier, code, onDone, onClose, onOpenGames,
                                        currency = 'NGN', token = '', defaultEmail = '',
                                        promises = [] }) {
  const tt = useT();

  const { perOrder, perTicket, maxPerEmail } = useCheckoutFields(eventRef);
  const [email, setEmail] = useState(defaultEmail || '');
  const [quantity, setQuantity] = useState(1);
  const [orderAnswers, setOrderAnswers] = useState({});
  const [people, setPeople] = useState([{ name: '', answers: {} }]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [issued, setIssued] = useState(null);
  // Party games ticked here (inbox 434, G2). They travel with the order, through
  // the card page too, and the ticket is signed up for them when it is issued.
  const [games, setGames] = useState(() => recallPicks(eventRef));
  // What this costs, from the endpoint the checkout itself charges through. A
  // guest used to see the amount for the first time on the payment page, and
  // a group rate the organiser had set was never mentioned at all.
  const [quote, setQuote] = useState(null);
  // A promo code, quoted as it is typed and sent only once the quote took it.
  const [promoCode, setPromoCode] = useState('');
  // Where a paid ticket is paid: Paystack or Flutterwave, from the server, so
  // a gateway without keys is never offered (CEO, 29 September 2026).
  // Nothing chosen until the server has said what exists; the only option
  // is chosen for them (CEO, 29 September 2026). This used to start on
  // Paystack, which a press before the list arrived would send.
  const payProviders = usePayProviders();
  const providers = payProviders.providers;
  const [provider, setProvider] = useState('');
  const providerKeys = providers.map(p => p.key).join('|');
  useEffect(() => {
    if (payProviders.status !== 'ready') return;
    const keys = providerKeys ? providerKeys.split('|') : [];
    if (!keys.includes(provider)) setProvider(onlyOption(keys));
  }, [payProviders.status, providerKeys, provider]);
  const paid = !tierIsFree(tier);


  // One answer set per ticket, so the size on ticket two is not the size on
  // ticket one.
  const ceiling = quantityCeiling(tier, maxPerEmail);
  useEffect(() => {
    if (quantity > ceiling.max) setQuantity(ceiling.max);
  }, [ceiling.max, quantity]);

  useEffect(() => {
    setPeople(prev => {
      const next = [...prev];
      while (next.length < quantity) next.push({ name: '', answers: {} });
      return next.slice(0, quantity);
    });
  }, [quantity]);

  useEffect(() => {
    if (!eventRef || !tier?.id) return undefined;
    const controller = new AbortController();
    (async () => {
      try {
        // A guest pays naira at the card, so the quote is asked for that
        // channel: with the fee on the buyer it rides on top there, exactly.
        const params = new URLSearchParams({ tier: String(tier.id),
                                             quantity: String(quantity),
                                             channel: 'naira' });
        if (code) params.set('code', code);
        if (promoCode.trim()) params.set('promo', promoCode.trim());
        const res = await fetch(`${API}/event/${eventRef}/quote/?${params}`,
                                { signal: controller.signal });
        const body = await res.json();
        setQuote(body?.status === 'success' ? body.data : null);
      } catch (err) {
        if (err?.name !== 'AbortError') setQuote(null);
      }
    })();
    return () => controller.abort();
  }, [eventRef, tier?.id, quantity, code, promoCode]);

  const priced = (quote && quote.tier_id === tier?.id
                  && quote.quantity === quantity) ? quote : null;
  // Priced in another currency (inbox 642): the card is charged that exact
  // price in that currency, always through Flutterwave, so there is nothing
  // to choose: no gateway chips, no currency picker.
  const code3 = String(priced?.currency || currency || 'NGN').toUpperCase();
  const foreign = isForeign(code3);
  const payWith = foreign ? 'flutterwave' : provider;
  const cardTakesIt = !foreign || providers.some(p => p.key === 'flutterwave');
  const money = (ngn, local) => (foreign
    ? formatPrice(local, code3, appLocale())
    : `₦${formatNumber(ngn)}`);
  // A guest paying in their own currency (inbox 361): quoted for the total
  // the server priced, shown before paying, charged exactly.
  const quotes = useCurrencyQuotes(priced?.total_ngn || 0, {
    active: !foreign && paid && provider === 'flutterwave' && Number(priced?.total_ngn) > 0,
  });

  const setPerson = (index, patch) => setPeople(prev => prev.map(
    (p, i) => (i === index ? { ...p, ...patch } : p)));

  const setAnswer = (index, id, value) => setPeople(prev => prev.map(
    (p, i) => (i === index ? { ...p, answers: { ...p.answers, [id]: value } } : p)));

  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      const res = await fetch(`${API}/event/${eventRef}/guest-buy/`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          tier_id: tier.id,
          quantity,
          email,
          // A hidden tier is checked again here. Without the code the guest is
          // refused at the last step, after filling the whole form in.
          ...(code ? { code } : {}),
          ...(priced?.promo?.applied ? { promo: promoCode.trim() } : {}),
          answers: orderAnswers,
          attendees: people.map(p => ({ name: p.name, answers: p.answers })),
          ...(games.length ? { games } : {}),
          callback_url: typeof window === 'undefined' ? ''
            : `${window.location.origin}/events/ticket-confirmed`,
          // The influencer link this buyer arrived through. A guest is the
          // common case for a link posted publicly, so this is the path that
          // matters most for crediting one.
          ref: refFor(eventRef),
          provider: payWith,
          ...(!foreign && provider === 'flutterwave' ? quotes.choice : {}),
        }),
      });
      const body = await res.json().catch(() => ({}));

      if (res.ok && body.status === 'success') {
        // A paid ticket goes to the card page. A free one is already issued.
        // The picks are with the order now, on the server, either way.
        rememberPicks(eventRef, []);
        if (body.data.authorization_url) {
          window.location.href = body.data.authorization_url;
          return;
        }
        setIssued(body.data);
        if (onDone) onDone(body.data);
        return;
      }
      setError(foreign && body?.code === 'RATE_UNAVAILABLE'
        ? tt('eventMoney.rateDown', 'Card payments in {code} cannot be taken just now. Nothing was charged; try again in a few minutes.').replace('{code}', code3)
        : apiMessage(tt, body, 'api.failed', 'Failed.'));
      if (!foreign && QUOTE_CODES.includes(body?.code)) quotes.refresh();
    } catch {
      setError(tt('api.NETWORK_UNREACHABLE',
        'Could not reach the server. Check the connection and try again.'));
    } finally {
      setBusy(false);
    }
  };

  // ------------------------------------------------------------------ done

  if (issued) {
    return (
      <div className={styles.done}>
        <p className={styles.doneTitle}>
          <LuCheck aria-hidden="true" />
          {tt('guest.done', 'That is booked')}
        </p>
        <p className={styles.help}>
          {tt('guest.sentTo', 'Sent to {email}. Bring the code below, or the email, to the door.')
            .replace('{email}', issued.email)}
        </p>
        <ul className={styles.codes}>
          {(issued.tickets || []).map(t => (
            <li key={t.code} className={styles.code}>
              <LuTicket aria-hidden="true" />
              <strong>{t.code}</strong>
              {t.attendee_name && <span>{t.attendee_name}</span>}
            </li>
          ))}
        </ul>
        <GamesJoinedNote rows={issued.games} eventSlug={issued.tickets?.[0]?.event_slug} onOpenGames={onOpenGames} />
        <p className={styles.help}>
          {tt('guest.findAgain', 'You can find it again with your email address and the code, without an account.')}
          {' '}
          <Link href="/events/find-ticket" className={styles.link}>
            {tt('guest.findLink', 'Find a ticket')}
          </Link>
        </p>
        {onClose && <button type="button" className={styles.done_close} onClick={onClose}>
          {tt('guest.close', 'Done')}
        </button>}
      </div>
    );
  }

  // --------------------------------------------------------- nothing to sell

  // CEO, 2 September: "i also did not like how people had to input their
  // deails to find out tickets were sold out."
  //
  // They filled in an email, a quantity, a WhatsApp number and a name on the
  // ticket, pressed the button, and were told the event was sold out. That is
  // the same fault as a compose box that answers 401 after somebody has typed:
  // tell them what they need BEFORE they spend the effort, never after.
  //
  // So when nothing can be bought the form is not drawn at all. What is drawn
  // says which ceiling was hit, because "sold out" beside a type showing
  // thousands unsold reads as a broken site rather than a full room.
  const soldOut = tier?.sold_out
    || (tier?.remaining != null && Number(tier.remaining) <= 0);
  if (soldOut) {
    const venueFull = tier?.unavailable_reason === 'venue_full';
    return (
      <div className={styles.wrap}>
        <p className={styles.soldOutTitle}>
          {venueFull
            ? tt('guest.venueFull', 'This day is full.')
            : tt('guest.tierSoldOut', '{tier} has sold out.')
                .replace('{tier}', tier?.name || tt('guest.thisTicket', 'This ticket'))}
        </p>
        <p className={styles.help}>
          {venueFull
            ? tt('guest.venueFullBody', 'Every place for this date has gone. Another date may still have room.')
            : tt('guest.tierSoldOutBody', 'Join the waiting list and you will be offered a place if one comes back.')}
        </p>
        {onClose && <button type="button" className={styles.buy} onClick={onClose}>
          {tt('guest.backToTickets', 'See the other tickets')}
        </button>}
      </div>
    );
  }

  // ------------------------------------------------------------------ form

  return (
    <div className={styles.wrap}>
      <p className={styles.intro}>
        {token
          ? tt('guest.introSignedIn', 'The ticket is kept in My tickets on your account and sent to this email.')
          : tt('guest.intro', 'No account needed. We only need an email address to send the ticket to.')}
      </p>

      <label className={styles.field}>
        <span className={styles.label}>{tt('guest.email', 'Email address')} *</span>
        <input className={styles.input} type="email" value={email}
               onChange={e => setEmail(e.target.value)}
               placeholder="you@example.com" autoComplete="email" />
      </label>

      {/* One ticket allowed means there is nothing to choose, so the box is
          not drawn at all. Offering a number somebody cannot use, and refusing
          them for picking it, is the thing this replaces. */}
      {ceiling.max === 1
        ? <p className={styles.help}>
            {ceiling.reason === 'tier'
              ? tt('guest.oneOfTierHint', 'One {tier} ticket per email address.').replace('{tier}', tier?.name || '')
              : ceiling.reason === 'left'
                ? tt('guest.lastOneHint', 'The last one.')
                : tt('guest.oneEachHint', 'One ticket per email address for this event.')}
          </p>
        : <label className={styles.field}>
            <span className={styles.label}>{tt('guest.howMany', 'How many tickets')}</span>
            <input className={styles.input} type="number" min="1"
                   max={ceiling.max}
                   value={quantity}
                   onChange={e => setQuantity(Math.max(1, Math.min(
                     ceiling.max, Number(e.target.value) || 1)))} />
            {ceiling.reason === 'tier' && <span className={styles.help}>
              {tt('guest.maxOfTierHint', 'Up to {n} {tier} tickets per email address.')
                .replace('{n}', ceiling.max).replace('{tier}', tier?.name || '')}
            </span>}
            {ceiling.reason === 'event' && <span className={styles.help}>
              {tt('guest.maxEachHint', 'Up to {n} per email address for this event.')
                .replace('{n}', ceiling.max)}
            </span>}
            {ceiling.reason === 'left' && <span className={styles.help}>
              {tt('guest.onlyLeftHint', 'Only {n} left.').replace('{n}', ceiling.max)}
            </span>}
          </label>}

      <CheckoutFieldList fields={perOrder} values={orderAnswers}
        onChange={(id, value) => setOrderAnswers(a => ({ ...a, [id]: value }))} />

      {people.map((person, index) => (
        <div key={index} className={styles.person}>
          {quantity > 1 && <p className={styles.personTitle}>
            {tt('guest.ticketN', 'Ticket {n}').replace('{n}', index + 1)}
          </p>}

          <label className={styles.field}>
            <span className={styles.label}>{tt('guest.name', 'Name on the ticket')}</span>
            <input className={styles.input} value={person.name}
                   onChange={e => setPerson(index, { name: e.target.value })} />
          </label>

          <CheckoutFieldList fields={perTicket} values={person.answers}
            onChange={(id, value) => setAnswer(index, id, value)} />
        </div>
      ))}

      <CheckoutGames eventRef={eventRef} value={games} onChange={ids => {
        setGames(ids);
        rememberPicks(eventRef, ids);
      }} />

      <label className={styles.field}>
        <span className={styles.label}>{tt('buy.promoLabel', 'Promo code')}</span>
        <input className={styles.input} value={promoCode}
               placeholder={tt('buy.promoPlaceholder', 'If you have one')}
               autoCapitalize="characters" autoCorrect="off" spellCheck={false}
               onChange={e => setPromoCode(e.target.value)} />
        {priced?.promo && !priced.promo.applied && <span className={styles.help}>
          {tt(`api.${priced.promo.error}`, tt('buy.promoNotTaken', 'That code cannot be used here.'))}
        </span>}
      </label>
      {priced?.promo?.applied && <div className={styles.totalRow}>
        <span className={styles.label}>{priced.promo.code}</span>
        <span className={styles.totalValue}>-{money(priced.promo.saving_ngn, priced.promo.saving_local)}</span>
      </div>}
      {/* Which ticket, how many, and what they come to, before the fee and
          the total. The form showed a fee and a total and never named the
          ticket they were for (walk, 18 September 2026). */}
      {priced && <div className={styles.totalRow}>
        <span className={styles.label}>
          {`${priced.tier_name || tier?.name || ''} × ${formatNumber(quantity)}`}
          {priced.price_reason === 'group'
            ? ` · ${tt('guest.groupRate', 'group rate')}`
            : priced.price_reason === 'early_bird'
              ? ` · ${tt('guest.earlyBird', 'early bird')}`
              : ''}
        </span>
        <span className={styles.totalValue}>
          {priced.tickets_ngn > 0
            ? money(priced.tickets_ngn, priced.tickets_local)
            : tt('guest.free', 'Free')}
        </span>
      </div>}
      {/* The number, before the payment page rather than on it. A guest pays
          naira, so the fee (when the organiser has put it on the buyer) is a
          line of its own and the total is what the card is charged. */}
      {priced && priced.buyer_pays_fee && priced.fee_ngn > 0 && <div className={styles.totalRow}>
        <span className={styles.label}>
          {foreign
            ? tt('checkout.serviceFeeForeign', 'Service fee ({pct}% and a small amount per ticket)')
              .replace('{pct}', String(priced.fee_pct))
            : tt('checkout.serviceFee', 'Service fee ({pct}% + {flat} naira a ticket)')
              .replace('{pct}', String(priced.fee_pct))
              .replace('{flat}', formatNumber(priced.fee_flat_ngn))}
        </span>
        <span className={styles.totalValue}>{money(priced.fee_ngn, priced.buyer_fee_local)}</span>
      </div>}
      {priced && <div className={styles.totalRow}>
        <span className={styles.label}>{tt('ui.total.b259', 'Total')}</span>
        <strong className={styles.totalValue}>
          {priced.total_ngn > 0
            ? money(priced.total_ngn, priced.total_local)
            : foreign ? tt('guest.free', 'Free') : `${formatNumber(priced.total_vc)} VC`}
        </strong>
      </div>}
      {priced?.price_reason === 'group' && <p className={styles.help}>
        {foreign
          ? tt('buy.groupSavingMoney', 'Saves {amount}')
            .replace('{amount}', formatPrice(
              Math.max(0, (priced.list_unit_local - priced.unit_local) * quantity), code3, appLocale()))
          : tt('buy.groupSaving', 'Saves {amount} VC')
            .replace('{amount}', formatNumber(
              Math.max(0, (priced.list_unit_vc - priced.unit_vc) * quantity)))}
      </p>}

      {error && <p className={styles.error}>{error}</p>}

      {paid && payProviders.status === 'loading' && <p className={styles.help}>
        {tt('pay.methodsLoading', 'Finding the ways you can pay...')}
      </p>}
      {paid && payProviders.status === 'failed' && <p className={styles.error}>
        {tt('pay.methodsFailed', 'The ways to pay could not be loaded. Check your connection and try again.')}
        {' '}
        <button type="button" className={styles.link} onClick={payProviders.retry}>
          {tt('ui.retry.9f5c', 'Retry')}
        </button>
      </p>}
      {paid && foreign && payProviders.status === 'ready' && !cardTakesIt && <p className={styles.error}>
        {tt('eventMoney.noCard', 'Card payments in {code} are not available right now. Please try again later.').replace('{code}', code3)}
      </p>}
      {paid && foreign && cardTakesIt && payProviders.status === 'ready' && <p className={styles.help}>
        {tt('eventMoney.payIn', 'Paid by card in {code}, the currency this event is priced in. V-ENT charges no fee beyond what is shown; your bank may add its own.').replace('{code}', code3)}
      </p>}
      {paid && !foreign && payProviders.status === 'ready' && providers.length === 0 && <p className={styles.error}>
        {tt('pay.noneAvailable', 'Online payment is not available right now. Please try again later.')}
      </p>}
      {paid && !foreign && providers.length === 1 && <p className={styles.help}>
        {tt('pay.onlyOne', '{name} is the way to pay right now, so it is already chosen for you.')
          .replace('{name}', providerName(tt, providers[0].key))}
        {' '}
        {tt('pay.gatewayFeeShort', 'V-ENT charges no fee; {name} may add its own, shown on its page before you pay.')
          .replace('{name}', providerName(tt, providers[0].key))}
      </p>}

      {paid && !foreign && providers.length > 1 && <div className={styles.providers}
        role="group" aria-label={tt('pay.chooseProvider', 'Pay with')}>
        <span className={styles.label}>{tt('pay.chooseProvider', 'Pay with')}</span>
        <p className={styles.help}>{tt('pay.pickOne', 'Pick one of the options below, then press Pay.')}</p>
        <div className={styles.providerRow}>
          {providers.map(p => <button type="button" key={p.key}
            className={provider === p.key ? `${styles.providerChip} ${styles.providerChipOn}` : styles.providerChip}
            aria-pressed={provider === p.key} onClick={() => setProvider(p.key)}>
            <strong>{p.key === 'flutterwave' ? tt('pay.flutterwave', 'Flutterwave') : tt('ui.paystack.c851', 'Paystack')}</strong>
            <span className={styles.providerHint}>
              {p.key === 'flutterwave'
                ? tt('pay.flutterwaveMethods', 'Card, bank transfer, USSD, mobile money and more')
                : tt('ui.card.bank.transfer.ussd.334b', 'Card • Bank Transfer • USSD')}
            </span>
          </button>)}
        </div>
      </div>}

      {paid && !foreign && provider === 'flutterwave' && <CurrencyChoice quotes={quotes} />}

      {paid && <Promises list={promises} />}
      <button type="button" className={styles.buy} disabled={busy || !email.trim() || (paid && (!payWith || !cardTakesIt))}
              onClick={submit}>
        {busy ? tt('ui.saving.8f2a', 'Saving…')
          : paid && !payWith ? tt('pay.chooseToPay', 'Choose how to pay')
          /* The card mapper on the event page renames price_vc to price, so
             reading only one of them told somebody paying 3 VC that they were
             about to "get the ticket". Whichever the caller passes. */
          : paid
            ? tt('guest.payNow', 'Pay and get the ticket')
            : tt('guest.getFree', 'Get the ticket')}
      </button>

      {/* Offered, not required, and after the form rather than in front of it.
          A sign-in wall at the top of a checkout is the thing this removes. */}
      {!token && <p className={styles.help}>
        {foreign
          ? tt('guest.haveAccountForeign', 'Have a V-ENT account? Log in first and this ticket is kept with your others.')
          : tt('guest.haveAccount', 'Have a V-ENT account? Sign in to pay with your wallet and keep all your tickets in one place.')}
        {' '}
        <Link href="/login" className={styles.link}>
          {tt('ui.login.7b3c', 'Log in')}
        </Link>
      </p>}
    </div>
  );
}
