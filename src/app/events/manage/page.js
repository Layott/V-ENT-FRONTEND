'use client';

// Where an organiser runs the commercial side of an event: the influencers
// selling for them, the promo codes those influencers hand out, and the people
// allowed to help.
//
// All three were API-only until now. The endpoints existed and were tested and
// there was no screen, which from the organiser's side is the same as not
// existing.
//
// Adding a manager is the one control that is not always offered. An event can
// only be shared when it belongs to an organisation, and the listing endpoint
// says whether that is true, so the page can explain why rather than showing a
// control whose save is refused.

import { apiMessage } from '@/lib/apiMessage';
import { downloadWithToken } from '@/lib/download';
import DiscordChannels from '@/components/discord/DiscordChannels';
import { useState, useEffect, useCallback, useRef, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { FaTrash, FaPlus } from 'react-icons/fa6';
import Header from '@/components/header/Header';
import MobileHeader from '@/components/mobile-header/MobileHeader';
import Sidebar from '@/components/sidebar/Sidebar';
import BottomMenu from '@/components/bottom-menu/BottomMenu';
import DateField from '@/components/date-field/DateField';
import { appLocale } from '@/lib/appLocale';
import { formatPrice, isForeign, tierIsFree } from '@/lib/eventMoney';
import styles from './manage-event.module.css';
import { useT } from '@/i18n/LanguageProvider';
import EventConsoleTabs from '@/components/event-console-tabs/EventConsoleTabs';
import DoorScannerLink from '@/components/door-scanner-link/DoorScannerLink';
import UserChip from '@/components/user-chip/UserChip';
// The same panel the tournament console uses. An event has a programme, a
// door count, ticket sales and sponsors, all of which somebody wants on a
// screen behind a stage, and a second copy of this would have drifted.
import OverlaysPanel from '@/components/overlays/OverlaysPanel';
import StudioPanel from '@/components/studio/StudioPanel';
import EventTournamentsPanel from '@/components/events/EventTournamentsPanel';
import RunOfShowPanel from '@/components/run-of-show/RunOfShowPanel';
import EventGamesPanel from '@/components/party-games/EventGamesPanel';
import EventSitePanel from '@/components/event-site/EventSitePanel';
import VendorSlotsPanel from '@/components/vendor-slots/VendorSlotsPanel';
import EventShopPanel from '@/components/event-shop/EventShopPanel';
import StallsReviewPanel from '@/components/vendor-slots/StallsReviewPanel';
import UserPicker from '@/components/user-picker/UserPicker';
import PendingInvites from '@/components/invitations/PendingInvites';
import { formatWithZone, formatNumber, isoToLocalInput, withLocalDatesAsISO } from '@/lib/datetime';
import LegacyIdRoute from '@/components/legacy-id-route/LegacyIdRoute';
import BackLink from '@/components/back-link/BackLink';
import { scrollBehavior } from '@/lib/scrollMotion';
const API = process.env.NEXT_PUBLIC_API_URL;

// The site's language, not the browser's.
const formatDateTime = value => (value
  ? new Date(value).toLocaleString(appLocale(), {
    day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
  })
  : '');
// Step keys to translation keys. A table rather than a switch because the
// server sends step KEYS and never a sentence: a sentence built in Python
// cannot be translated, and this list is the only place the words live.
const FUNNEL_LABELS = {
  page_open: ['manage.stepPageOpen', 'Opened the event'],
  ticket_open: ['manage.stepTicketOpen', 'Looked at tickets'],
  buy_tap: ['manage.stepBuyTap', 'Tapped Buy'],
  checkout_start: ['manage.stepCheckoutStart', 'Reached the checkout'],
  vendor_open: ['manage.stepVendorOpen', 'Opened the stall list'],
  vendor_stall: ['manage.stepVendorStall', 'Opened a stall'],
  share: ['manage.stepShare', 'Shared the event'],
  directions: ['manage.stepDirections', 'Asked for directions'],
  sold: ['manage.stepSold', 'Bought a ticket'],
};

const TABS = ['tickets', 'money', 'numbers', 'messages', 'polls', 'games', 'holds',
  'programme', 'run-of-show', 'queue', 'influencers', 'promos', 'vendors', 'shop',
  'production', 'website', 'team'];
// The tab used to be called overlays, before the studio existed for events.
// Links carrying the old name still open the right place.
const TAB_ALIASES = { overlays: 'production' };
export const ManageEventContent = ({
  slug: slugFromPath
}) => {
  const tt = useT();
  const router = useRouter();
  const searchParams = useSearchParams();
  const {
    data: session
  } = useSession();
  const token = session?.user?.sessionToken;
  const eventRef = slugFromPath || searchParams.get('id');
  // The tab comes from the address, so a link can open the console on the part
  // it is about: /events/<slug>/manage?tab=promos. Without this the eleven tabs
  // were reachable only by pressing them, which is why the whole console was
  // hiding behind a button labelled "Influencers and promo codes".
  const [tab, setTab] = useState(() => {
    const asked = TAB_ALIASES[searchParams.get('tab')] || searchParams.get('tab');
    return TABS.includes(asked) ? asked : 'tickets';
  });

  // And written back, built from the route this page is ON rather than a
  // literal. A tab that rewrites the URL from a literal throws away whose page
  // it is: /events/<slug>/manage became /events/manage and the event was lost.
  const openTab = useCallback((next) => {
    setTab(next);
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    if (next === 'tickets') url.searchParams.delete('tab');
    else url.searchParams.set('tab', next);
    window.history.replaceState(null, '', url.toString());
  }, []);
  const [tiers, setTiers] = useState([]);
  const [money, setMoney] = useState(null);
  const [holds, setHolds] = useState([]);
  const [newHold, setNewHold] = useState({ name: '', quantity: '', tier: '', kind: 'guest' });
  const [issuing, setIssuing] = useState(null);
  const [issueNames, setIssueNames] = useState('');
  const [sessions, setSessions] = useState([]);
  const [newSession, setNewSession] = useState({ title: '', starts_at: '', stage: '', capacity: '' });
  const [queue, setQueue] = useState(null);
  const [newTier, setNewTier] = useState({ name: '', price: '', quantity: '', perks: '', day: '' });
  const [priceCode, setPriceCode] = useState('NGN');
  const [pricing, setPricing] = useState(null);   // tier id being priced
  // Every rule about how many tickets one address may hold: across the event,
  // per ticket type, and per day. One payload because the three are edited on
  // one screen and stack rather than override.
  // The days the event actually runs, from the server rather than worked out
  // here, so this screen and the creation wizard cannot disagree about how many
  // days an event has.
  const [eventDays, setEventDays] = useState([]);
  // The venue ceiling. A second limit on top of each type's own quantity,
  // which silently wins when it is lower and was shown nowhere on this screen.
  const [capacity, setCapacity] = useState(null);
  const [capacityDraft, setCapacityDraft] = useState('');
  // What that number counts. Never inferred: guess "total" and half the
  // tickets never go on sale, guess "per day" and the room is oversold.
  const [capacityModeDraft, setCapacityModeDraft] = useState('per_day');
  const [savingCapacity, setSavingCapacity] = useState(false);
  const [limits, setLimits] = useState(null);
  // What is typed but not yet saved, keyed the way the API takes it, so
  // pressing Save sends exactly what changed and nothing else.
  const [limitDraft, setLimitDraft] = useState({});
  const [askFields, setAskFields] = useState([]);
  const [newField, setNewField] = useState({ label: '', kind: 'text', required: false, per_ticket: true, options: '' });
  const [editing, setEditing] = useState(null);
  // Which tier's Remove has been pressed once. A ticket type carries its
  // price, its day and its rules, and one press used to delete it; the
  // second press is the confirmation (no native dialogs on this platform).
  const [removing, setRemoving] = useState(null);
  const [referrals, setReferrals] = useState([]);
  // Which link the organiser just copied, so the button can say so. Held here
  // rather than per row because only one can be the most recent.
  const [copiedLink, setCopiedLink] = useState('');
  const [promos, setPromos] = useState([]);
  const [managers, setManagers] = useState([]);
  // Invited by email and not here yet (inbox 455).
  const [managerInvites, setManagerInvites] = useState([]);
  const [canAddManagers, setCanAddManagers] = useState(false);
  // The organisations this person may run something in the name of, and which
  // one this event is in. Most people are in none, and then the control says
  // so rather than showing an empty menu.
  const [myOrgs, setMyOrgs] = useState([]);
  const [eventOrg, setEventOrg] = useState(null);
  const [savingOrg, setSavingOrg] = useState(false);
  // Where the event actually is. The map on the public page says "the
  // organiser has not pinned this venue" when there is no coordinate, and
  // until now there was nowhere to pin one: the edit endpoint has taken
  // `map_link` all along and no screen sent it.
  const [venueDraft, setVenueDraft] = useState({ venue_name: '', map_link: '', directions: '' });
  const [venueLoaded, setVenueLoaded] = useState(null);
  // Whether people may admit themselves, and how early the window opens.
  //
  // The whole feature existed and could not be switched on by anybody: the
  // column defaults to False and the settings endpoint was GET only, so 194
  // lines of working self check-in were unreachable code. This is the control
  // that reaches it.
  const [selfCheckIn, setSelfCheckIn] = useState(null);
  const [savingSelfCheckIn, setSavingSelfCheckIn] = useState(false);
  const [savingVenue, setSavingVenue] = useState(false);
  const [metrics, setMetrics] = useState(null);
  // Who reached the payment page and never paid. Loaded with the rest so the
  // number is there when the tab opens rather than after a second wait.
  const [abandoned, setAbandoned] = useState(null);
  const [reminding, setReminding] = useState(false);
  const [announcements, setAnnouncements] = useState([]);
  const [audience, setAudience] = useState(null);
  const [draftMessage, setDraftMessage] = useState({ subject: '', body: '', audience: 'all' });
  const [polls, setPolls] = useState([]);
  // The six kinds a poll can ask, and what each one needs from the form.
  // `needsOptions` is what decides whether the option rows are drawn at all: an
  // option list on a question answered in words is a control that does nothing.
  const POLL_KINDS = [
    { id: 'single', label: tt('manage.pollKindSingle', 'Pick one'),
      hint: tt('manage.pollKindSingleHint', 'One answer from a list.'), needsOptions: true },
    { id: 'multiple', label: tt('manage.pollKindMultiple', 'Pick several'),
      hint: tt('manage.pollKindMultipleHint', 'Any number from a list, or a number you set.'), needsOptions: true },
    { id: 'scale', label: tt('manage.pollKindScale', 'Rate it'),
      hint: tt('manage.pollKindScaleHint', 'A number on a scale, with a word at each end.'), needsOptions: false },
    { id: 'ranking', label: tt('manage.pollKindRanking', 'Put in order'),
      hint: tt('manage.pollKindRankingHint', 'Everything on the list, in the order they choose.'), needsOptions: true },
    { id: 'short_text', label: tt('manage.pollKindShort', 'Short answer'),
      hint: tt('manage.pollKindShortHint', 'A line of text. Only you read the answers.'), needsOptions: false },
    { id: 'long_text', label: tt('manage.pollKindLong', 'Long answer'),
      hint: tt('manage.pollKindLongHint', 'A paragraph. Only you read the answers.'), needsOptions: false },
  ];

  const [draftPoll, setDraftPoll] = useState({
    question: '', kind: 'single', help_text: '',
    options: ['', ''], show_results_before_voting: false,
    min_choices: 0, max_choices: 0,
    scale_min: 1, scale_max: 5, scale_min_label: '', scale_max_label: '',
    // Which earlier question reveals this one, and on which answer.
    depends_on: '', depends_on_option: '', depends_on_max: '',
  });
  // Only a question that can gate another: one answered by picking an option,
  // or one with a scale. There is nothing sensible to branch on in a paragraph
  // somebody typed.
  const gateable = polls.filter(p => ['single', 'multiple', 'ranking', 'scale'].includes(p.kind));
  const gate = gateable.find(p => String(p.id) === String(draftPoll.depends_on));
  const pollKind = POLL_KINDS.find(k => k.id === draftPoll.kind) || POLL_KINDS[0];

  // Tickets handed out rather than sold.
  const [compTier, setCompTier] = useState('');
  const [compEmails, setCompEmails] = useState('');
  const [compNote, setCompNote] = useState('');
  const [compResult, setCompResult] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  // Set when the event exists and this person may not run it. Kept apart from
  // `error`, which also covers a network failure: one is a refusal and the
  // other is a retry, and the page owes a different sentence for each.
  const [refused, setRefused] = useState(false);
  // A panel the server refused or could not answer, by name, with the
  // sentence to show. A refusal's `data` is `{}`, and reading `.taken.count`
  // off it took the whole console down for a manager (18 September).
  const [panelRefused, setPanelRefused] = useState({});
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  // New-row drafts, one per section.
  const [newReferral, setNewReferral] = useState({
    name: '',
    code: '',
    url: '',
    allocation: '',
    commission_pct: '',
    payee: ''
  });
  const [newPromo, setNewPromo] = useState({
    scope: 'tickets',
    code: '',
    kind: 'percent',
    value: '',
    max_tickets: '',
    referral_id: ''
  });
  const [newManager, setNewManager] = useState({
    username: '',
    role: 'manager'
  });
  // Who is owed what out of every ticket sold, and what has already been paid.
  // Separate from `money` above, which counts what the TICKETS were worth:
  // these are the same sales seen from the other side, after the platform fee
  // and any affiliate commission.
  const [earnings, setEarnings] = useState(null);
  const [settling, setSettling] = useState(false);
  const [settleSaid, setSettleSaid] = useState('');
  const call = useCallback(async (path, options = {}) => {
    const res = await fetch(`${API}/event/${eventRef}${path}`, {
      ...options,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(options.body ? {
          'Content-Type': 'application/json'
        } : {}),
        ...(options.headers || {})
      }
    });
    let body = {};
    try {
      body = await res.json();
    } catch {
      // Not JSON: a server error page. Carry the status as a code so the
      // screen can say "the server hit an error" rather than "Failed",
      // which is what a 500 on Add ticket type read as on 18 September.
      body = { status: 'error', code: `HTTP_${res.status}` };
    }
    return {
      ok: res.ok && body.status === 'success',
      body
    };
  }, [eventRef, token]);
  // `quiet` is what the refresh loop passes. Without it every tick put the
  // loading line back over the whole console (unmounting the form somebody
  // was typing into), wiped the refusal they had just been shown, and threw
  // away the draft limits. Seen in Chrome on 12 September: a price refused
  // as not whole coins, and thirty seconds later no refusal and no form.
  const load = useCallback(async ({ quiet = false } = {}) => {
    // Returning here without clearing the spinner is how a page hangs on
    // "Loading..." forever: the flag starts true and nothing ever turns it
    // off. Somebody who opened this without an event, or before signing in,
    // is owed a sentence rather than a spinner that never resolves.
    if (!token || !eventRef) {
      setLoading(false);
      return;
    }
    if (!quiet) {
      setLoading(true);
      if (!quiet) setError('');
      setRefused(false);
    }
    // Permission first (Apple review S25): the three panels that only a
    // manager may read decide whether this person is a manager at all. Asked
    // alone, so a stranger, a ticket holder or door staff gets the refusal
    // after three requests instead of sixteen, thirteen of them refused.
    const [r, p, m] = await Promise.all([
      call('/referrals/'), call('/promos/'), call('/managers/'),
    ]);
    if (!r.ok && !p.ok && !m.ok) {
      setError(apiMessage(tt, r.body, 'api.couldNotLoadThisEvent', 'Could not load this event.'));
      // A refusal, not a failure. Every panel below is an editing form, and
      // rendering them under a "only the organiser can edit this" line offers
      // somebody controls whose save is already decided - the same fault as a
      // compose box that answers 401 after they have typed.
      setRefused(['NOT_ORGANIZER', 'ONLY_EVENT_ORGANIZER_CAN', 'FORBIDDEN']
        .includes(r.body?.code || p.body?.code || m.body?.code));
      setLoading(false);
      return;
    }
    const [ti, mo, ho, se, qu, cf, me, an, au, po, el, ea, ab] = await Promise.all([
      call('/tiers/'),
      call('/money/'), call('/holds/'), call('/sessions/manage/'), call('/waitlist/all/'),
      call('/checkout-fields/manage/'),
      call('/metrics/'), call('/announcements/'), call('/announcements/audience/'),
      call('/polls/'), call('/email-limits/'),
      call('/earnings/'),
      call('/abandoned/'),
    ]);
    setTiers(ti.body?.data?.tiers || []);
    setEventDays(ti.body?.data?.days || []);
    const cap = ti.body?.data?.capacity || null;
    setCapacity(cap);
    setCapacityDraft(cap?.capacity != null ? String(cap.capacity) : '');
    setCapacityModeDraft(cap?.mode || 'per_day');
    // Only a successful answer is a payload. Anything else stores null and
    // the reason, so the tab can say why rather than crash or spin.
    const payload = r => (r.ok && r.body?.status === 'success') ? (r.body.data ?? null) : null;
    const reason = (r, key, fallback) => (r.ok && r.body?.status === 'success')
      ? null : apiMessage(tt, r.body, key, fallback);
    setPanelRefused({
      money: reason(mo, 'api.couldNotLoadMoney', 'The money for this event could not be loaded.'),
      earnings: reason(ea, 'api.couldNotLoadMoney', 'The money for this event could not be loaded.'),
      queue: reason(qu, 'api.couldNotLoadQueue', 'The waiting list could not be loaded.'),
      metrics: reason(me, 'api.couldNotLoadMetrics', 'The numbers for this event could not be loaded.'),
    });
    setMoney(payload(mo));
    setEarnings(payload(ea));
    setHolds(ho.body?.data?.holds || []);
    setSessions(se.body?.data?.sessions || []);
    setQueue(payload(qu));
    setAskFields(cf.body?.data?.fields || []);
    setReferrals(r.body?.data?.results || []);
    setPromos(p.body?.data?.results || []);
    setManagers(m.body?.data?.results || []);
    setManagerInvites(m.body?.data?.invites || []);
    setCanAddManagers(!!m.body?.data?.can_add);
    setEventOrg(m.body?.data?.organization || null);

    // The venue, read from the event itself. The console asks fourteen
    // endpoints about the tickets and none of them about where the thing is.
    fetch(`${API}/event/view-event/${eventRef}/`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
      .then(res => res.json())
      .then(body => {
        // Renamed since this address was shared. Every endpoint below
        // answers at the old slug regardless; this moves the address bar
        // to the current one, as the public page does (18 September 2026).
        if (body?.status === 'moved' && body.data?.url) {
          const query = typeof window !== 'undefined' ? window.location.search : '';
          router.replace(`${body.data.url}/manage${query}`);
          return;
        }
        const ev = body?.data?.event || body?.data || {};
        // What the ticket prices are in (inbox 642), for the add-a-type form,
        // which has no tier yet to read it from.
        setPriceCode(String(ev.currency || 'NGN').toUpperCase());
        setVenueLoaded({
          // The kind decides whether there is a venue at all (inbox 588).
          kind: ev.event_type || '',
          latitude: ev.latitude ?? null,
          longitude: ev.longitude ?? null,
          location: ev.location || '',
        });
        setVenueDraft({
          venue_name: ev.venue_name || '',
          map_link: ev.map_link || '',
          directions: ev.directions || '',
        });
      })
      .catch(() => setVenueLoaded(null));

    // The organisations this person may put an event under. A separate request
    // because it is not about this event: it is about them, and it is the same
    // short list both wizards fill their picker from.
    fetch(`${API}/organization/mine/`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(res => res.json())
      .then(body => setMyOrgs(body?.data?.organizations || []))
      // A control that cannot list them draws its empty state and the rest of
      // the console still loads. This is never the reason a console fails.
      .catch(() => setMyOrgs([]));

    // Whether this event lets people admit themselves.
    fetch(`${API}/event/${eventRef}/self-check-in/settings/`)
      .then(res => res.json())
      .then(body => setSelfCheckIn(body?.data || null))
      .catch(() => setSelfCheckIn(null));
    setMetrics(payload(me));
    setAbandoned(ab.ok ? ab.body?.data || null : null);
    setAnnouncements(an.body?.data?.announcements || []);
    setAudience(au.body?.data || null);
    setPolls(po.body?.data?.polls || []);
    setLimits(el.body?.data || null);
    // Cleared on every load so a saved value is read back from the server
    // rather than from what somebody typed. A draft that survives its own save
    // is how a field goes on showing a number the database refused. Not on a
    // quiet refresh, which is nobody's save.
    if (!quiet) setLimitDraft({});
    setLoading(false);
  }, [call, token, eventRef, tt]);
  useEffect(() => {
    load();
  }, [load]);

  // The console keeps itself current while a door is running.
  //
  // CEO, 6 September 2026: "i want all pages on the site to be updating
  // automatically on its own without users having to refresh", and before that
  // "especiallyywhen new people areregisteringfor an eventwhen checdk in is
  // ongoing". An organiser watching the numbers during their own event should
  // not have to reload to see them move.
  //
  // Through a ref and depending only on the event, so a re-render cannot tear
  // the timer down before it fires. That fault shipped on the door list and is
  // now caught by `scripts/check-live-updates.mjs`.
  //
  // Thirty seconds rather than ten: this is somebody watching a dashboard, not
  // somebody standing at a gate, and the console pulls several endpoints per
  // load. It backs off to two minutes when nothing is changing and stops while
  // the tab is hidden.
  const loadRef = useRef(load);
  useEffect(() => { loadRef.current = load; }, [load]);

  useEffect(() => {
    if (!token || !eventRef) return undefined;
    let stopped = false;
    let timer = null;
    let wait = 30000;
    const tick = async () => {
      if (stopped) return;
      if (typeof document !== 'undefined' && document.hidden) {
        timer = setTimeout(tick, wait);
        return;
      }
      await loadRef.current({ quiet: true });
      if (stopped) return;
      wait = Math.min(Math.round(wait * 1.5), 120000);
      timer = setTimeout(tick, wait);
    };
    timer = setTimeout(tick, wait);
    const wake = () => {
      if (typeof document !== 'undefined' && !document.hidden && !stopped) {
        wait = 30000;
        if (timer) clearTimeout(timer);
        timer = setTimeout(tick, 0);
      }
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', wake);
    }
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', wake);
      }
    };
  }, [token, eventRef]);
  // The one reminder. `id` sends to a single row; nothing sends to everybody
  // still open who has not had theirs. Never automatic: the address was given
  // in order to pay for a ticket, and a person choosing to send one message
  // about that same purchase is the most it was given for.
  const remindAbandoned = async (id) => {
    setReminding(true);
    setNotice('');
    setError('');
    const { ok, body } = await call('/abandoned/remind/', {
      method: 'POST',
      body: JSON.stringify(id ? { id } : {}),
    });
    setReminding(false);
    if (!ok) {
      setError(apiMessage(tt, body, 'api.failed', 'Failed.'));
      return;
    }
    const sent = body?.data?.sent || 0;
    const failed = body?.data?.failed || 0;
    // Three outcomes, and they are not interchangeable. A send that FAILED
    // reported as "everybody has already had theirs" is a mail outage nobody
    // chases: both halves of that sentence are false and the row is still
    // waiting. Only the failure needs somebody to do something, so only the
    // failure gets said loudly.
    if (failed) {
      setError(tt('manage.abandonedFailed', 'The mail did not go out for {n} of them, so they are still waiting and you can try again.').replace('{n}', String(failed)));
    }
    if (sent) {
      setNotice(tt('manage.abandonedSent', '{n} reminder sent.').replace('{n}', String(sent)));
    } else if (!failed) {
      setNotice(tt('manage.abandonedNoneSent', 'Nothing was sent. Everybody open has already had their one reminder.'));
    }
    await load();
  };

  // Money on this tab is NAIRA (the ledger keeps it exact) with the whole
  // coins beside it, which is what a payout can actually move.
  const moneyLine = (ngn, vc) => `₦${formatNumber(Number(ngn || 0))} (${formatNumber(Number(vc || 0))} VC)`;

  const run = async (fn, successKey, successText) => {
    setBusy(true);
    setNotice('');
    setError('');
    const {
      ok,
      body
    } = await fn();
    setBusy(false);
    if (ok) {
      // The translated string wins, and the server's sentence is only the
      // fallback. It was the other way round, so every success on this page
      // showed English on a French one: the server writes "Link added." in
      // Python and Python cannot be translated. Same rule as the error path,
      // which already goes through apiMessage for exactly this reason.
      setNotice(successKey ? tt(successKey, successText) : (body.message || ''));
      await load();
      return true;
    }
    setError(apiMessage(tt, body, 'api.failed', 'Failed.'));
    return false;
  };

  // The refusal is printed at the top of the page and the form that was
  // refused is often a screen below it. Bring the sentence to the person,
  // once it is on the page.
  useEffect(() => {
    if (!error) return;
    document.querySelector('[data-console-error]')?.scrollIntoView({ block: 'center', behavior: scrollBehavior() });
  }, [error]);

  // ------------------------------------------------------ messages and polls

  // The sheet comes back as a file rather than as JSON, so it is fetched with
  // the token and saved from a blob. `downloadWithToken` is that, in one place:
  // the tournament side had the same three buttons written as `window.open`,
  // which cannot carry a header, and every one of them opened a tab showing a
  // refusal.
  const downloadSheet = async sheet => {
    setBusy(true);
    setError('');
    try {
      const problem = await downloadWithToken(
        `${API}/event/${eventRef}/metrics/export/?sheet=${sheet}`,
        token, `${eventRef}-${sheet}.csv`);
      if (problem) {
        setError(tt('manage.downloadFailed', 'That sheet could not be downloaded.'));
      }
    } finally {
      setBusy(false);
    }
  };

  const sendMessage = async () => {
    const done = await run(() => call('/announcements/', {
      method: 'POST',
      body: JSON.stringify(draftMessage),
    }), 'manage.messageSent', 'Sent.');
    if (done) setDraftMessage({ subject: '', body: '', audience: 'all' });
  };

  // Tickets handed out by typing addresses. The response names which were
  // skipped and which could not be emailed, and both are said out loud: an
  // organiser needs to know who is still waiting for a ticket that exists.
  const sendComps = async () => {
    setBusy(true);
    setCompResult('');
    try {
      const res = await fetch(`${API}/event/${eventRef}/comp-tickets/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          tier_id: compTier,
          emails: compEmails,
          note: compNote,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (data?.status !== 'success') {
        setCompResult(apiMessage(tt, data, 'manage.compFailed', 'That did not go through.'));
        return;
      }
      const out = data.data || {};
      const parts = [
        tt('manage.compSent', '{n} sent.').replace('{n}', out.issued_count ?? 0),
      ];
      if (out.skipped_already_had_one?.length) {
        parts.push(tt('manage.compSkipped', '{n} already had one.')
          .replace('{n}', out.skipped_already_had_one.length));
      }
      if (out.not_emailed?.length) {
        parts.push(tt('manage.compNotEmailed', '{n} could not be emailed: {who}')
          .replace('{n}', out.not_emailed.length)
          .replace('{who}', out.not_emailed.join(', ')));
      }
      setCompResult(parts.join(' '));
      setCompEmails('');
      await load();
    } catch {
      setCompResult(tt('manage.compFailed', 'That did not go through.'));
    } finally {
      setBusy(false);
    }
  };

  const addPoll = async () => {
    const done = await run(() => call('/polls/', {
      method: 'POST',
      body: JSON.stringify({
        question: draftPoll.question,
        kind: draftPoll.kind,
        help_text: draftPoll.help_text,
        // Only for the kinds that have them. Sending options with a text
        // question would be sending something the server discards.
        options: pollKind.needsOptions ? draftPoll.options.filter(o => o.trim()) : [],
        min_choices: Number(draftPoll.min_choices) || 0,
        max_choices: Number(draftPoll.max_choices) || 0,
        scale_min: Number(draftPoll.scale_min) || 1,
        scale_max: Number(draftPoll.scale_max) || 5,
        scale_min_label: draftPoll.scale_min_label,
        scale_max_label: draftPoll.scale_max_label,
        show_results_before_voting: draftPoll.show_results_before_voting,
        depends_on: draftPoll.depends_on || null,
        depends_on_option: draftPoll.depends_on_option || null,
        depends_on_max: draftPoll.depends_on_max === '' ? null : draftPoll.depends_on_max,
      }),
    }), 'manage.pollAdded', 'Poll added.');
    if (done) setDraftPoll({ question: '', options: ['', ''], show_results_before_voting: false });
  };

  const setPollOpen = (poll, isOpen) => run(() => call(`/polls/${poll.id}/`, {
    method: 'PATCH',
    body: JSON.stringify({ is_open: isOpen }),
  }), 'manage.pollUpdated', 'Poll updated.');

  const removePoll = poll => run(() => call(`/polls/${poll.id}/`, {
    method: 'DELETE',
  }), 'manage.pollRemoved', 'Poll removed.');

  // ------------------------------------------------------------- influencers
  const addReferral = async () => {
    const done = await run(() => call('/referrals/', {
      method: 'POST',
      body: JSON.stringify({
        ...newReferral,
        allocation: Number(newReferral.allocation) || 0,
        commission_pct: Number(newReferral.commission_pct) || 0,
        payee: newReferral.payee.trim()
      })
    }), 'manage.linkAdded', 'Link added.');
    if (done) setNewReferral({
      name: '',
      code: '',
      url: '',
      allocation: '',
      commission_pct: '',
      payee: ''
    });
  };
  // The organiser copies this and sends it to the influencer, so it has to be
  // the whole address rather than the code alone. Falls back to selecting the
  // text where the clipboard is refused, which is any page not on https and
  // any browser where the user has denied it.
  const copyShare = async url => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(url);
      setTimeout(() => setCopiedLink(''), 2000);
    } catch {
      setError(tt('manage.copyFailed', 'Copying was blocked. Select the link and copy it.'));
    }
  };

  const saveReferral = (row, patch) => run(() => call(`/referrals/${row.id}/`, {
    method: 'PATCH',
    body: JSON.stringify(patch)
  }), 'manage.saved', 'Saved.');
  const removeReferral = row => run(() => call(`/referrals/${row.id}/`, {
    method: 'DELETE'
  }), 'manage.removed', 'Removed.');

  // ------------------------------------------------------------------ promos
  const addPromo = async () => {
    const done = await run(() => call('/promos/', {
      method: 'POST',
      body: JSON.stringify({
        ...newPromo,
        value: Number(newPromo.value) || 0,
        max_tickets: Number(newPromo.max_tickets) || 0,
        // A shop code is not credited to an influencer from this form.
        referral_id: newPromo.scope === 'shop' ? null : (newPromo.referral_id || null)
      })
    }), 'manage.promoCreated', 'Promo created.');
    if (done) setNewPromo({
      scope: 'tickets',
      code: '',
      kind: 'percent',
      value: '',
      max_tickets: '',
      referral_id: ''
    });
  };
  const savePromo = (row, patch) => run(() => call(`/promos/${row.id}/`, {
    method: 'PATCH',
    body: JSON.stringify(patch)
  }), 'manage.saved', 'Saved.');
  const removePromo = row => run(() => call(`/promos/${row.id}/`, {
    method: 'DELETE'
  }), 'manage.removed', 'Removed.');

  // ------------------------------------------------------------------- team
  const addManager = async () => {
    setBusy(true);
    setNotice('');
    setError('');
    const { ok, body } = await call('/managers/', {
      method: 'POST',
      body: JSON.stringify(newManager)
    });
    setBusy(false);
    if (!ok) {
      setError(apiMessage(tt, body, 'api.failed', 'Failed.'));
      return;
    }
    // Somebody with no account yet is emailed an invitation rather than added
    // (inbox 455), and the notice says which happened.
    setNotice(body?.data?.awaiting_signup
      ? tt('manage.invitedByEmail', 'Invitation sent to {email}. They join once they make an account and accept.')
        .replace('{email}', body.data.invited || '')
      : tt('manage.managerAdded', 'Added.'));
    setNewManager({ username: '', role: 'manager' });
    await load();
  };
  const removeManager = row => run(() => call(`/managers/${row.id}/`, {
    method: 'DELETE'
  }), 'manage.removed', 'Removed.');
  // Ticket types on an event that already exists.
  const addTier = () => {
    if (!newTier.name.trim()) return;
    return run(() => call('/tiers/', {
      method: 'POST',
      body: JSON.stringify({
        name: newTier.name.trim(),
        price: newTier.price || 0,
        quantity: newTier.quantity || 0,
        perks: newTier.perks,
        // The day it admits on, as the wizard asks at creation. The console
        // used to take a type with no day and leave the organiser to find
        // the day select on the edit row afterwards.
        ...(newTier.day ? {
          day: newTier.day,
          day_label: tt('createEvent.dayN', 'Day {n}').replace(
            '{n}', eventDays.find(d => d.day === newTier.day)?.n || ''),
        } : {}),
      }),
    }), 'manage.tierAdded', 'Ticket type added.')
      .then(ok => { if (ok) setNewTier({ name: '', price: '', quantity: '', perks: '', day: '' }); });
  };

  const saveTier = (row, patch) => run(() => call(`/tiers/${row.id}/`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  }), 'manage.tierUpdated', 'Ticket type updated.').then(ok => { if (ok) setEditing(null); });

  const removeTier = row => run(() => call(`/tiers/${row.id}/delete/`, {
    method: 'DELETE',
  }), 'manage.tierRemoved', 'Ticket type removed.');

  const savePricing = (row, patch) => run(() => call(`/tiers/${row.id}/`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  }), 'manage.tierUpdated', 'Ticket type updated.').then(ok => { if (ok) setPricing(null); });

  // ------------------------------------------------- tickets per email address
  //
  // CEO, 1 September: "if there is several different days or types of ticket,
  // the option to set this for each ticket type and day should be available.
  // for all tickets and days at once also."
  //
  // The three scopes stack: a purchase has to satisfy every one that carries a
  // number. So an empty box means "this scope sets no rule", never "unlimited",
  // and the copy on screen says so in those words.

  // What a box currently shows: the unsaved draft if there is one, otherwise
  // whatever is saved. Kept as a string so an empty box is empty rather than a
  // zero, which the API would refuse and the reader would misread.
  const limitValue = (key, saved) => (
    limitDraft[key] !== undefined ? limitDraft[key]
      : (saved == null ? '' : String(saved)));

  const setLimitField = (key, raw) =>
    setLimitDraft(d => ({ ...d, [key]: raw.replace(/[^0-9]/g, '') }));

  // Only what was touched is sent. A payload carrying every scope would rewrite
  // rules the organiser never opened, and clearing one by not mentioning it is
  // exactly the accident this avoids.
  // The venue ceiling goes through the ordinary event edit endpoint, because
  // capacity is a property of the event and not of its ticketing. One model
  // per thing: a second capacity column owned by this screen is how two
  // numbers start disagreeing.
  const saveCapacity = async () => {
    if (savingCapacity) return;
    setSavingCapacity(true);
    setNotice('');
    setError('');
    const raw = capacityDraft.trim();
    const res = await fetch(`${API}/event/edit-event/${eventRef}/`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      // Empty means "no limit", which is a real setting and not the same as
      // leaving it alone, so it is sent as null rather than skipped.
      body: JSON.stringify({
        capacity: raw === '' ? null : Number(raw),
        capacity_mode: capacityModeDraft,
      }),
    });
    const body = await res.json().catch(() => ({}));
    setSavingCapacity(false);
    if (!res.ok || body.status !== 'success') {
      setError(apiMessage(tt, body, 'api.failed', 'Failed.'));
      return;
    }
    setNotice(tt('manage.capacitySaved', 'Venue capacity saved.'));
    await load();
  };

  // Where the event is, and the pin the public map needs.
  //
  // CEO, 4 September 2026: "what does it also mean by organizer has not
  // pinned?" It means latitude and longitude are unset, which nobody could do
  // anything about: `map_link` has been accepted by the edit endpoint the
  // whole time and no screen ever sent it. Pasting the link is the whole
  // interaction, because `Event.save()` reads the coordinate out of it. Typing
  // two numbers by hand is the step where a venue ends up in the Gulf of
  // Guinea, so this asks for the link instead.
  const saveVenue = async () => {
    if (savingVenue) return;
    setSavingVenue(true);
    setNotice('');
    setError('');
    const res = await fetch(`${API}/event/edit-event/${eventRef}/`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        venue_name: venueDraft.venue_name,
        map_link: venueDraft.map_link,
        directions: venueDraft.directions,
      }),
    });
    const body = await res.json().catch(() => ({}));
    setSavingVenue(false);
    if (!res.ok || body.status !== 'success') {
      setError(apiMessage(tt, body, 'api.failed', 'Failed.'));
      return;
    }
    setNotice(tt('manage.venueSaved', 'Venue saved.'));
    await load();
  };

  /**
   * Turning self check-in on, and choosing how early it opens.
   *
   * CEO, 5 September 2026: "allow useers tocheck in fro,m thheir ed, but it
   * shold not e like the main oe, the organizer oe wherethey still have to
   * scanned forthe perso to be checked in shouldbe there, the theyca see
   * people, who check in themselves."
   *
   * Additional to the door, never a replacement. The scanner and this list are
   * untouched; this only lets somebody holding a ticket mark themselves as
   * arrived, and the attendee list says which of the two it was.
   */
  const saveSelfCheckIn = async (patch) => {
    if (savingSelfCheckIn) return;
    setSavingSelfCheckIn(true);
    setNotice('');
    setError('');
    try {
      const res = await fetch(`${API}/event/${eventRef}/self-check-in/settings/`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || body.status !== 'success') {
        setError(apiMessage(tt, body, 'api.failed', 'Failed.'));
        return;
      }
      setSelfCheckIn(body.data);
      setNotice(body.data.enabled
        ? tt('manage.selfCheckInOn', 'People can now check themselves in.')
        : tt('manage.selfCheckInOff', 'Only your door staff can check people in now.'));
    } catch {
      setError(tt('msg.connectionError', 'Connection error.'));
    } finally {
      setSavingSelfCheckIn(false);
    }
  };

  // Move this event into an organisation.
  //
  // CEO, 4 September 2026: "there is no way to add events to an organization",
  // and then "do a way to add events to an oganizatio and the whe ou add
  // people to your organization you can then have them manage events ad they
  // will see everyrthing". The backend has taken the field at create and at
  // edit since organisations were built; no screen ever sent it, so an event
  // that belonged to one person stayed that way and could be shared with
  // nobody. That is the trap this control opens.
  const saveOrganization = async value => {
    if (savingOrg) return;
    setSavingOrg(true);
    setNotice('');
    setError('');
    const res = await fetch(`${API}/event/edit-event/${eventRef}/`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      // Blank means take it back out, which is a real choice and not the same
      // as leaving it alone.
      body: JSON.stringify({ organization: value || '' }),
    });
    const body = await res.json().catch(() => ({}));
    setSavingOrg(false);
    if (!res.ok || body.status !== 'success') {
      setError(apiMessage(tt, body, 'api.failed', 'Failed.'));
      return;
    }
    setNotice(value
      ? tt('manage.orgSaved', 'This event now runs in your organisation, and you can share it below.')
      : tt('manage.orgCleared', 'This event is yours again.'));
    await load();
  };

  const saveLimits = () => {
    const payload = {};
    const tiersPatch = {};
    const daysPatch = {};
    Object.entries(limitDraft).forEach(([key, raw]) => {
      const value = raw === '' ? null : Number(raw);
      if (key === 'event' || key === 'all_tiers' || key === 'all_days') {
        payload[key] = value;
      } else if (key.startsWith('tier:')) {
        tiersPatch[key.slice(5)] = value;
      } else if (key.startsWith('day:')) {
        daysPatch[key.slice(4)] = value;
      }
    });
    if (Object.keys(tiersPatch).length) payload.tiers = tiersPatch;
    if (Object.keys(daysPatch).length) payload.days = daysPatch;
    if (!Object.keys(payload).length) return Promise.resolve();
    return run(() => call('/email-limits/', {
      method: 'POST',
      body: JSON.stringify(payload),
    }), 'manage.limitsSaved', 'Ticket limits saved.');
  };

  const limitsChanged = Object.keys(limitDraft).length > 0;

  // What a buyer is asked for. The organiser decides, because a five-a-side
  // needs a shirt size and a conference needs a dietary requirement, and
  // neither is a column anybody could have guessed.
  //
  // Email is not in this list and cannot be: a ticket with no way to reach the
  // holder is not a ticket.
  const saveFields = next => run(() => call('/checkout-fields/manage/', {
    method: 'PUT',
    body: JSON.stringify({
      fields: next.map(f => ({
        label: f.label,
        kind: f.kind,
        help_text: f.help_text || '',
        required: f.required,
        per_ticket: f.per_ticket,
        options: Array.isArray(f.options) ? f.options
          : String(f.options || '').split(',').map(o => o.trim()).filter(Boolean),
      })),
    }),
  }), 'manage.fieldsSaved', 'Saved.');

  const addField = async () => {
    if (!newField.label.trim()) return;
    const done = await saveFields([...askFields, newField]);
    if (done) setNewField({ label: '', kind: 'text', required: false, per_ticket: true, options: '' });
  };

  const removeField = row => saveFields(askFields.filter(f => f.id !== row.id));

  // ------------------------------------------------------------------ holds
  const addHold = () => {
    if (!newHold.name.trim()) return;
    return run(() => call('/holds/', {
      method: 'POST',
      body: JSON.stringify({
        name: newHold.name.trim(),
        quantity: newHold.quantity || 1,
        kind: newHold.kind,
        tier: newHold.tier || null,
      }),
    }), 'manage.holdAdded', 'Tickets held.')
      .then(ok => { if (ok) setNewHold({ name: '', quantity: '', tier: '', kind: 'guest' }); });
  };

  const releaseHold = row => run(() => call(`/holds/${row.id}/release/`, {
    method: 'POST', body: JSON.stringify({}),
  }), 'manage.holdReleased', 'Back on sale.');

  const issueHold = row => {
    const names = issueNames.split('\n').map(n => n.trim()).filter(Boolean);
    if (!names.length) return;
    return run(() => call(`/holds/${row.id}/issue/`, {
      method: 'POST', body: JSON.stringify({ names }),
    }), 'manage.holdIssued', 'Tickets issued.')
      .then(() => { setIssuing(null); setIssueNames(''); });
  };

  // -------------------------------------------------------------- programme
  const addSession = () => {
    if (!newSession.title.trim() || !newSession.starts_at) return;
    return run(() => call('/sessions/manage/', {
      method: 'POST',
      body: JSON.stringify({
        title: newSession.title.trim(),
        starts_at: newSession.starts_at,
        stage: newSession.stage,
        capacity: newSession.capacity || 0,
      }),
    }), 'manage.sessionAdded', 'Added to the programme.')
      .then(ok => { if (ok) setNewSession({ title: '', starts_at: '', stage: '', capacity: '' }); });
  };

  // Which session is being edited, and the edit. PATCH existed with no
  // screen: moving a session by half an hour meant Remove and type it
  // again (walk, 18 September 2026).
  const [editingSession, setEditingSession] = useState(null);
  const [sessionEdit, setSessionEdit] = useState({});
  const saveSession = row => run(() => call(`/sessions/${row.id}/`, {
    method: 'PATCH',
    body: JSON.stringify(withLocalDatesAsISO({
      ...(sessionEdit.title !== undefined ? { title: sessionEdit.title } : {}),
      ...(sessionEdit.starts_at !== undefined ? { starts_at: sessionEdit.starts_at } : {}),
      ...(sessionEdit.stage !== undefined ? { stage: sessionEdit.stage } : {}),
      ...(sessionEdit.capacity !== undefined ? { capacity: sessionEdit.capacity || null } : {}),
    }, ['starts_at'])),
  }), 'manage.sessionSaved', 'Session changed.')
    .then(ok => { if (ok) { setEditingSession(null); setSessionEdit({}); } });
  const removeSession = row => run(() => call(`/sessions/${row.id}/`, {
    method: 'DELETE',
  }), 'manage.sessionRemoved', 'Taken off the programme.');

  const tabLabel = key => ({
    tickets: tt('manage.tabTickets', 'Tickets'),
    money: tt('manage.tabMoney', 'Money'),
    holds: tt('manage.tabHolds', 'Holds'),
    programme: tt('manage.tabProgramme', 'Programme'),
    queue: tt('manage.tabQueue', 'Waiting list'),
    influencers: tt('manage.tabInfluencers', 'Influencers'),
    promos: tt('manage.tabPromos', 'Promo codes'),
    team: tt('manage.tabTeam', 'Team'),
    numbers: tt('manage.tabNumbers', 'Sales and attendance'),
    messages: tt('manage.tabMessages', 'Messages'),
    polls: tt('manage.tabPolls', 'Polls'),
    games: tt('console.tabGames', 'Games'),
    shop: tt('console.tabShop', 'Shop'),
    production: tt('manage.tabProduction', 'Production')
  })[key];
  return <div className={styles.pageContainer}>
      <Header />
      <MobileHeader />
      <main className={styles.mainContainer}>
        <Sidebar />
        <div className={styles.rightPane}>
          <BackLink href={`/events/${eventRef}`} className={styles.backLink}>
            {tt('manage.backToEvent', 'Back to the event')}
          </BackLink>
          {/* `pageHead` rather than `rowBetween`: on a phone this wraps, and
              `rowBetween` carries no bottom margin, so the button landed flush
              against the sentence below it and read as overlapping text. The
              CEO reported exactly that from an emulator screenshot on
              7 September. */}
          <div className={styles.pageHead}>
            <h1 className={styles.pageTitle}>{tt('manage.title', 'Manage this event')}</h1>
            {/* Not beside a refusal: a signed-in stranger was handed the
                scanner on the page that told them they may not be here. Door
                staff reach it from their invitation and from My events. */}
            {/* A door scanner is for a door; an online event has none (inbox 588). */}
            {!refused && venueLoaded?.kind !== 'virtual' && <DoorScannerLink eventRef={eventRef} />}
          </div>
          <p className={styles.pageSub}>
            {tt('manage.sub', 'What you sell, the people selling it for you, the codes they hand out, and who else can help.')}
          </p>

          {/* The same strip the edit page draws, with Details as its first
              tab. Two screens that manage one event should not look like two
              places, and nothing here led back to the details form. */}
          {/* Not to somebody the console refuses: fifteen tabs above a
              sentence saying they may not open any of them is fifteen
              controls they cannot use. */}
          {!refused && <EventConsoleTabs eventRef={eventRef} active={tab} onSelect={openTab}
                                         eventType={venueLoaded?.kind} />}

          {error && <p className={styles.error} role="alert" data-console-error>{error}</p>}
          {notice && <p className={styles.notice}>{notice}</p>}
          {refused ? <p className={styles.muted}>
              {tt('manage.refusedHint', 'Only the person running this event can open its workspace. The event page itself is open to everybody.')}
              {' '}
              <BackLink href={`/events/${eventRef}`}>
                {tt('manage.backToEvent', 'Back to the event')}
              </BackLink>
            </p>
            : loading ? <p className={styles.muted}>{tt('ui.loading', 'Loading…')}</p>
            : !eventRef ? <p className={styles.muted}>
                {tt('manage.pickEvent', 'Open this from the event you want to manage.')}
                {' '}
                <Link href="/events/my-events">
                  {tt('manage.myEvents', 'My events')}
                </Link>
              </p>
            : !token ? <p className={styles.muted}>
                {tt('manage.signIn', 'Sign in to manage an event you run.')}
                {' '}
                <Link href="/login">
                  {tt('ui.login.7b3c', 'Log in')}
                </Link>
              </p>
            : <>
              {/* ---------------------------------------------------- tickets */}
              {tab === 'tickets' && <section className={styles.card}>
                  <p className={styles.cardHint}>
                    {tt('manage.tierHint', 'What people can buy. Add a type at any time, correct a price, or open more when one sells out. How many are sold is counted from the tickets themselves and cannot be typed.')}
                  </p>

                  {/* Where it is, and the pin the public map needs.
                      CEO, 4 September 2026: "what does it also mean by
                      organizer has not pinned?" */}
                  {venueLoaded && venueLoaded.kind !== 'virtual' && <div className={styles.capacityBox}>
                    <p className={styles.capacityTitle}>
                      {tt('manage.venueTitle', 'Where it is')}
                    </p>
                    <p className={styles.cardHint}>
                      {venueLoaded.latitude != null && venueLoaded.longitude != null
                        ? tt('manage.venuePinned', 'This venue is pinned, so the event page draws a map of it.')
                        : tt('manage.venueNotPinned', 'The event page cannot draw a map yet. Paste the venue link from Google Maps below and the pin is taken from it, so nobody has to type coordinates.')}
                    </p>
                    <div className={styles.capacityRow}>
                      <label className={styles.capacityField}>
                        <span>{tt('manage.venueName', 'Venue name')}</span>
                        <input className={styles.input} value={venueDraft.venue_name}
                               placeholder={venueLoaded.location || tt('manage.venueNamePlaceholder', 'The Celebr8 Centre')}
                               onChange={e => setVenueDraft(v => ({ ...v, venue_name: e.target.value }))} />
                      </label>
                      <label className={styles.capacityField}>
                        <span>{tt('manage.venueMapLink', 'Google Maps link')}</span>
                        <input className={styles.input} value={venueDraft.map_link}
                               placeholder="https://maps.app.goo.gl/..."
                               onChange={e => setVenueDraft(v => ({ ...v, map_link: e.target.value }))} />
                      </label>
                      <button type="button" className={styles.primaryBtn}
                              disabled={savingVenue} onClick={saveVenue}>
                        {savingVenue ? tt('ui.saving', 'Saving...') : tt('ui.save', 'Save')}
                      </button>
                    </div>
                    <label className={styles.capacityField}>
                      <span>{tt('manage.venueDirections', 'How to find it')}</span>
                      <input className={styles.input} value={venueDraft.directions}
                             placeholder={tt('manage.venueDirectionsPlaceholder', 'Second gate on Vori Close, parking behind the hall')}
                             onChange={e => setVenueDraft(v => ({ ...v, directions: e.target.value }))} />
                    </label>
                  </div>}

                  {/* Letting people admit themselves.
                      CEO, 5 September 2026, and it is ADDITIONAL to the door:
                      "it shold not e like the main oe, the organizer oe
                      wherethey still have to scanned forthe perso to be
                      checked in shouldbe there". */}
                  {/* Checking yourself in at the door: an online event has no door. */}
                  {selfCheckIn && venueLoaded?.kind !== 'virtual' && <div className={styles.capacityBox}>
                    <p className={styles.capacityTitle}>
                      {tt('manage.selfCheckInTitle', 'Letting people check themselves in')}
                    </p>
                    <p className={styles.cardHint}>
                      {selfCheckIn.enabled
                        ? tt('manage.selfCheckInOnHint', 'Anybody holding a ticket can mark themselves as arrived from their own phone, inside the window below. Your door staff and the scanner carry on exactly as they do now, and the attendee list says which of the two admitted each person.')
                        : tt('manage.selfCheckInOffHint', 'Only your door staff can admit people. Turning this on lets somebody holding a ticket mark themselves as arrived from their own phone. It does not replace the door: a guest still has to give the email their ticket was sent to.')}
                    </p>
                    <div className={styles.capacityRow}>
                      <button type="button"
                              className={selfCheckIn.enabled ? styles.textDangerBtn : `${styles.primaryBtn} ${styles.quietBtn}`}
                              disabled={savingSelfCheckIn}
                              onClick={() => saveSelfCheckIn({ enabled: !selfCheckIn.enabled })}>
                        {savingSelfCheckIn ? tt('ui.saving', 'Saving...')
                          : selfCheckIn.enabled
                            ? tt('manage.selfCheckInTurnOff', 'Turn it off')
                            : tt('manage.selfCheckInTurnOn', 'Let people check themselves in')}
                      </button>
                      {selfCheckIn.enabled && <label className={styles.capacityField}>
                        <span>
                          {tt('manage.selfCheckInOpens', 'Opens this many minutes before')}
                        </span>
                        <input className={styles.input} type="number" min="0" max="1440"
                               defaultValue={selfCheckIn.opens_minutes_before}
                               onBlur={e => {
                                 const minutes = Number(e.target.value);
                                 if (!Number.isNaN(minutes)
                                     && minutes !== selfCheckIn.opens_minutes_before) {
                                   saveSelfCheckIn({ opens_minutes_before: minutes });
                                 }
                               }} />
                      </label>}
                    </div>
                    {/* The window as real times rather than a number of
                        minutes, because minutes are not something anybody can
                        picture. Rendered through the timing model, so an
                        organiser in Accra reads their own clock. */}
                    {selfCheckIn.enabled && selfCheckIn.opens_at && <p className={styles.cardHint}>
                      {tt('manage.selfCheckInWindow', 'People can check themselves in from {from} until {to}.')
                        .replace('{from}', formatWithZone(selfCheckIn.opens_at))
                        .replace('{to}', formatWithZone(selfCheckIn.closes_at))}
                    </p>}
                  </div>}

                  {capacity && <div className={capacity.over_capacity
                      ? styles.capacityWarn : styles.capacityBox}>
                    <p className={styles.capacityTitle}>
                      {venueLoaded?.kind === 'virtual'
                        ? tt('manage.capacityTitleOnline', 'How many places there are')
                        : tt('manage.capacityTitle', 'How many the venue will take')}
                    </p>
                    <p className={styles.cardHint}>
                      {tt('manage.capacityHint', 'How many people the room holds. It is a second limit on top of each ticket type, and the smaller of the two is what somebody can actually buy.')}
                    </p>
                    <div className={styles.capacityRow}>
                      <label className={styles.capacityField}>
                        <span>{venueLoaded?.kind === 'virtual'
                          ? tt('manage.capacityFieldOnline', 'Places')
                          : tt('manage.capacityField', 'Venue capacity')}</span>
                        <input className={styles.input} type="number" min="0"
                               value={capacityDraft}
                               placeholder={tt('manage.capacityNone', 'No limit')}
                               onChange={e => setCapacityDraft(e.target.value)} />
                      </label>
                      {/* Each day or the whole event only means something
                          over two days or more (inbox 588). */}
                      {(capacity.day_count || 0) > 1 && <label className={styles.capacityField}>
                        <span>{tt('manage.capacityMode', 'And that number is')}</span>
                        <select className={styles.input} value={capacityModeDraft}
                                onChange={e => setCapacityModeDraft(e.target.value)}>
                          <option value="per_day">{tt('manage.capacityPerDay', 'How many each day holds')}</option>
                          <option value="total">{tt('manage.capacityTotal', 'How many the whole event holds')}</option>
                        </select>
                      </label>}
                      <button type="button" className={styles.primaryBtn}
                              disabled={savingCapacity}
                              onClick={saveCapacity}>
                        {savingCapacity ? tt('ui.saving', 'Saving...') : tt('ui.save', 'Save')}
                      </button>
                    </div>
                    {(capacity.day_count || 0) > 1 && <p className={styles.capacityLine}>
                      {capacityModeDraft === 'per_day'
                        ? tt('manage.capacityPerDayNote', 'Each day starts afresh: the same room fills again with different people, so {days} days at {cap} sells {total} tickets in all.')
                            .replace('{days}', String(capacity.day_count))
                            .replace('{cap}', String(capacity.capacity ?? ''))
                            .replace('{total}', String((capacity.capacity || 0) * (capacity.day_count || 1)))
                        : tt('manage.capacityTotalNote', 'Counted across the whole event: the same people stay, so once {cap} are in nothing more sells on any day.')
                            .replace('{cap}', String(capacity.capacity ?? ''))}
                    </p>}
                    <p className={styles.capacityLine}>
                      {tt('manage.capacityState', '{sold} sold, {held} held, {room} left')
                        .replace('{sold}', String(capacity.sold ?? 0))
                        .replace('{held}', String(capacity.held ?? 0))
                        .replace('{room}', capacity.room == null
                          ? tt('manage.capacityNoLimit', 'no limit')
                          : String(capacity.room))}
                    </p>
                    {capacity.over_capacity && <p className={styles.capacityAlert}>
                      {/* Judged the way THIS event counts. Two days of 5000
                          against a 5000 room is correct, and calling that an
                          error taught people to ignore the warning. */}
                      {capacity.mode === 'per_day'
                        ? tt('manage.capacityOverDay', 'On its busiest day your ticket types offer {worst} places but the room holds {cap}. Buyers are refused once {cap} are in on that day.')
                            .replace('{worst}', String(capacity.offered_worst_day))
                            .replaceAll('{cap}', String(capacity.capacity))
                        : tt('manage.capacityOverTotal', 'Your ticket types offer {offered} tickets but the event is capped at {cap} across all days. Buyers are refused once {cap} are gone.')
                            .replace('{offered}', String(capacity.offered_by_tiers))
                            .replaceAll('{cap}', String(capacity.capacity))}
                    </p>}
                  </div>}

                  {tiers.length === 0 ? <p className={styles.muted}>
                      {tt('manage.noTiers', 'No ticket types yet, so nobody can buy anything for this event.')}
                    </p> : <div className={styles.rows}>
                      {tiers.map(row => <div key={row.id} className={styles.row}>
                          <div className={styles.rowMain}>
                            <strong className={styles.rowName}>{row.name}</strong>
                            <span className={styles.code}>
                              {/* In the currency the event is priced in (inbox 642). */}
                              {tierIsFree(row)
                                ? tt('manage.tierFree', 'Free')
                                : isForeign(row.currency)
                                  ? formatPrice(row.price_local, row.currency, appLocale())
                                  : `${row.price_vc} VC`}
                            </span>
                            <span className={styles.muted}>
                              {tt('manage.tierSold', '{sold} of {total} sold')
                                .replace('{sold}', row.sold)
                                .replace('{total}', row.quantity || '-')}
                            </span>
                            {/* When it admits, and a plain warning when a type
                                named for a day carries no date. The buyer's
                                card showed nothing at all for those, so the
                                organiser had no way to know it was wrong. */}
                            <span className={styles.muted}>
                              {row.day
                                ? `${row.day}${row.day_label ? ` · ${row.day_label}` : ''}`
                                : eventDays.length > 1
                                  ? tt('manage.tierAllDays', 'All days')
                                  : ''}
                            </span>
                            {!row.day && eventDays.length > 1
                              && /\b(day|jour|dia)\s*\d/i.test(row.name)
                              && <span className={styles.warnBadge}>
                                {tt('manage.tierNoDate', 'No date set')}
                              </span>}
                            {row.sold_out && <span className={styles.offBadge}>
                              {tt('manage.tierSoldOut', 'Sold out')}
                            </span>}
                            {/* The rules on it, so the organiser can see them
                                without opening the panel. Saved rules used to
                                leave the row reading exactly as before, which
                                looked like the save had not happened. */}
                            {row.early_bird_quantity > 0 && row.early_bird_price != null && <span className={styles.muted}>
                              {isForeign(row.currency)
                                ? tt('manage.tierRuleEarlyMoney', 'First {n} at {now}, then {after}')
                                  .replace('{n}', row.early_bird_quantity)
                                  .replace('{now}', formatPrice(row.price_local, row.currency, appLocale()))
                                  .replace('{after}', formatPrice(row.early_bird_price, row.currency, appLocale()))
                                : tt('manage.tierRuleEarly', 'First {n} at {now} VC, then {after} VC')
                                  .replace('{n}', row.early_bird_quantity)
                                  .replace('{now}', row.price_vc)
                                  .replace('{after}', row.early_bird_price_vc)}
                            </span>}
                            {row.group_min > 0 && row.group_price != null && <span className={styles.muted}>
                              {isForeign(row.currency)
                                ? tt('manage.tierRuleGroupMoney', 'Groups of {n} or more at {price} each')
                                  .replace('{n}', row.group_min)
                                  .replace('{price}', formatPrice(row.group_price, row.currency, appLocale()))
                                : tt('manage.tierRuleGroup', 'Groups of {n} or more at {price} VC each')
                                  .replace('{n}', row.group_min)
                                  .replace('{price}', row.group_price_vc)}
                            </span>}
                            {row.is_hidden && <span className={styles.offBadge}>
                              {tt('manage.tierRuleCode', 'Needs the access code')}
                            </span>}
                          </div>

                          {pricing === row.id ? <div className={styles.editRow}>
                              <input className={styles.input} type="number" min="0"
                                     defaultValue={row.early_bird_quantity || ''}
                                     placeholder={tt('manage.earlyQuantity', 'Early bird: first how many')}
                                     onChange={e => { row._ebq = e.target.value; }} />
                              <input className={styles.input} type="number" min="0"
                                     defaultValue={row.early_bird_price ?? ''}
                                     placeholder={tt('manage.earlyPrice', 'Price after that')}
                                     onChange={e => { row._ebp = e.target.value; }} />
                              <input className={styles.input} type="number" min="0"
                                     defaultValue={row.group_min || ''}
                                     placeholder={tt('manage.groupMin', 'Group: from how many')}
                                     onChange={e => { row._gm = e.target.value; }} />
                              <input className={styles.input} type="number" min="0"
                                     defaultValue={row.group_price ?? ''}
                                     placeholder={tt('manage.groupPrice', 'Price each')}
                                     onChange={e => { row._gp = e.target.value; }} />
                              <input className={styles.input}
                                     defaultValue={row.access_code || ''}
                                     placeholder={tt('manage.accessCode', 'Access code, to hide it')}
                                     onChange={e => { row._ac = e.target.value; }} />
                              <button type="button" className={styles.primaryBtn} disabled={busy}
                                      onClick={() => savePricing(row, {
                                        ...(row._ebq !== undefined ? { early_bird_quantity: row._ebq } : {}),
                                        ...(row._ebp !== undefined ? { early_bird_price: row._ebp } : {}),
                                        ...(row._gm !== undefined ? { group_min: row._gm } : {}),
                                        ...(row._gp !== undefined ? { group_price: row._gp } : {}),
                                        ...(row._ac !== undefined ? { access_code: row._ac } : {}),
                                      })}>
                                {tt('manage.save', 'Save')}
                              </button>
                              <button type="button" className={styles.ghostBtn}
                                      onClick={() => setPricing(null)}>
                                {tt('ui.cancel.77df', 'Cancel')}
                              </button>
                            </div> : editing === row.id ? <div className={styles.editRow}>
                              <input className={styles.input} type="number" min="0"
                                     step={isForeign(row.currency) ? '0.01' : undefined}
                                     defaultValue={isForeign(row.currency) ? row.price_local : row.price_ngn}
                                     placeholder={isForeign(row.currency)
                                       ? tt('manage.tierPriceIn', 'Price in {code}').replace('{code}', row.currency)
                                       : tt('manage.tierPriceNgn', 'Price in naira')}
                                     onChange={e => { row._price = e.target.value; }} />
                              <input className={styles.input} type="number" min={row.sold}
                                     defaultValue={row.quantity}
                                     placeholder={tt('manage.tierQuantity', 'How many')}
                                     onChange={e => { row._quantity = e.target.value; }} />
                              {/* Which day it admits on. The wizard could set
                                  this and nothing could ever correct it, which
                                  is how a type called "Day 2" ended up with no
                                  date and told the buyer nothing. */}
                              {eventDays.length > 1 && <select className={styles.input}
                                      defaultValue={row.day || ''}
                                      onChange={e => { row._day = e.target.value; }}>
                                <option value="">
                                  {tt('manage.tierAllDaysOption', 'All days (full pass)')}
                                </option>
                                {eventDays.map(d => <option key={d.day} value={d.day}>
                                  {tt('createEvent.dayN', 'Day {n}').replace('{n}', d.n)}
                                  {' · '}{d.day}
                                </option>)}
                              </select>}
                              <button type="button" className={styles.primaryBtn} disabled={busy}
                                      onClick={() => saveTier(row, {
                                        ...(row._price !== undefined ? { price: row._price } : {}),
                                        ...(row._quantity !== undefined ? { quantity: row._quantity } : {}),
                                        // The label follows the day rather than
                                        // being typed separately, so a type
                                        // cannot end up reading "Day 2" while
                                        // admitting on day one.
                                        ...(row._day !== undefined ? {
                                          day: row._day || null,
                                          day_label: row._day
                                            ? tt('createEvent.dayN', 'Day {n}').replace(
                                              '{n}',
                                              eventDays.find(d => d.day === row._day)?.n || '')
                                            : '',
                                        } : {}),
                                      })}>
                                {tt('manage.save', 'Save')}
                              </button>
                              <button type="button" className={styles.ghostBtn}
                                      onClick={() => setEditing(null)}>
                                {tt('ui.cancel.77df', 'Cancel')}
                              </button>
                            </div> : <div className={styles.rowActions}>
                              <button type="button" className={styles.ghostBtn} disabled={busy}
                                      onClick={() => setEditing(row.id)}>
                                {tt('manage.tierEdit', 'Change price or how many')}
                              </button>
                              <button type="button" className={styles.ghostBtn} disabled={busy}
                                      onClick={() => setPricing(row.id)}>
                                {tt('manage.tierPricing', 'Early bird, groups, access code')}
                              </button>
                              {row.sold === 0 && removing !== row.id && <button type="button" className={styles.ghostBtn}
                                      disabled={busy} onClick={() => setRemoving(row.id)}>
                                {tt('manage.tierRemove', 'Remove')}
                              </button>}
                              {row.sold === 0 && removing === row.id && <>
                                <button type="button" className={styles.dangerBtn}
                                        disabled={busy} onClick={() => { setRemoving(null); removeTier(row); }}>
                                  {tt('manage.tierRemoveConfirm', 'Remove {name}?').replace('{name}', row.name)}
                                </button>
                                <button type="button" className={styles.ghostBtn}
                                        onClick={() => setRemoving(null)}>
                                  {tt('manage.tierRemoveKeep', 'Keep it')}
                                </button>
                              </>}
                            </div>}
                        </div>)}
                    </div>}

                  {/* How many tickets one email address may hold.
                      Three scopes, and they stack: a purchase has to satisfy
                      every rule that carries a number. */}
                  <h3 className={styles.subTitle}>
                    {tt('manage.limitsTitle', 'Tickets per email address')}
                  </h3>
                  <p className={styles.cardHint}>
                    {tt('manage.limitsHint2', 'Leave a box empty for no limit. Limits add up: one VIP each and four per day are both checked, so somebody holding a VIP is refused a second whatever the day allows. Retyping an address after a refresh does not get round them.')}
                  </p>

                  <div className={styles.limitRows}>
                    <label className={styles.limitRow}>
                      <span className={styles.limitName}>
                        {tt('manage.limitEvent', 'Across the whole event')}
                        <span className={styles.limitNote}>
                          {tt('manage.limitEventNote', 'All tickets and all days at once.')}
                        </span>
                      </span>
                      <input className={styles.limitInput} type="number" min="1" max="999"
                             inputMode="numeric"
                             placeholder={tt('manage.limitNone', 'No limit')}
                             value={limitValue('event', limits?.event)}
                             onChange={e => setLimitField('event', e.target.value)} />
                    </label>

                    {(limits?.tiers?.length || 0) > 1 && <label className={styles.limitRow}>
                      <span className={styles.limitName}>
                        {tt('manage.limitAllTiers', 'Every ticket type')}
                        <span className={styles.limitNote}>
                          {tt('manage.limitAllTiersNote', 'Sets the same number on each type below, so it does not have to be typed once per type.')}
                        </span>
                      </span>
                      <input className={styles.limitInput} type="number" min="1" max="999"
                             inputMode="numeric"
                             placeholder={tt('manage.limitLeave', 'Leave alone')}
                             value={limitValue('all_tiers', null)}
                             onChange={e => setLimitField('all_tiers', e.target.value)} />
                    </label>}

                    {limits?.has_days && (limits?.days?.length || 0) > 1
                      && <label className={styles.limitRow}>
                      <span className={styles.limitName}>
                        {tt('manage.limitAllDays', 'Every day')}
                        <span className={styles.limitNote}>
                          {tt('manage.limitAllDaysNote', 'Sets the same number on each day below.')}
                        </span>
                      </span>
                      <input className={styles.limitInput} type="number" min="1" max="999"
                             inputMode="numeric"
                             placeholder={tt('manage.limitLeave', 'Leave alone')}
                             value={limitValue('all_days', null)}
                             onChange={e => setLimitField('all_days', e.target.value)} />
                    </label>}
                  </div>

                  {(limits?.tiers?.length || 0) > 0 && <>
                    <p className={styles.limitGroup}>
                      {tt('manage.limitPerType', 'Per ticket type')}
                    </p>
                    <div className={styles.limitRows}>
                      {limits.tiers.map(row => <label key={row.id} className={styles.limitRow}>
                        <span className={styles.limitName}>
                          {row.name}
                          {row.day && <span className={styles.limitNote}>
                            {row.day_label || row.day}
                          </span>}
                        </span>
                        <input className={styles.limitInput} type="number" min="1" max="999"
                               inputMode="numeric"
                               placeholder={tt('manage.limitNoneOwn', 'No rule of its own')}
                               value={limitValue(`tier:${row.id}`, row.max_tickets_per_email)}
                               onChange={e => setLimitField(`tier:${row.id}`, e.target.value)} />
                      </label>)}
                    </div>
                  </>}

                  {limits?.has_days && <>
                    <p className={styles.limitGroup}>
                      {tt('manage.limitPerDay', 'Per day')}
                    </p>
                    <p className={styles.cardHint}>
                      {tt('manage.limitPerDayHint', 'Counted across every type admitting on that day, so somebody holding a Standard and a VIP for Saturday holds two tickets for Saturday.')}
                    </p>
                    <div className={styles.limitRows}>
                      {limits.days.map(row => <label key={row.day} className={styles.limitRow}>
                        <span className={styles.limitName}>
                          {row.label || row.day}
                          {row.label && <span className={styles.limitNote}>{row.day}</span>}
                        </span>
                        <input className={styles.limitInput} type="number" min="1" max="999"
                               inputMode="numeric"
                               placeholder={tt('manage.limitNoneOwn', 'No rule of its own')}
                               value={limitValue(`day:${row.day}`, row.max_tickets_per_email)}
                               onChange={e => setLimitField(`day:${row.day}`, e.target.value)} />
                      </label>)}
                    </div>
                  </>}

                  <div className={styles.limitActions}>
                    <button type="button" className={styles.primaryBtn}
                            disabled={busy || !limitsChanged} onClick={saveLimits}>
                      {tt('manage.limitsSave', 'Save ticket limits')}
                    </button>
                    {limitsChanged && <button type="button" className={styles.ghostBtn}
                            onClick={() => setLimitDraft({})}>
                      {tt('ui.cancel.77df', 'Cancel')}
                    </button>}
                  </div>

                  {/* What a buyer is asked for at checkout. */}
                  <h3 className={styles.subTitle}>
                    {tt('manage.askTitle', 'What buyers are asked for')}
                  </h3>
                  <p className={styles.cardHint}>
                    {tt('manage.askHint', 'An email address is always collected and cannot be turned off, because a ticket with no way to reach the holder is not a ticket. Anything else is up to you: a shirt size, a dietary requirement, which day they are coming.')}
                  </p>

                  {askFields.length === 0 ? <p className={styles.muted}>
                      {tt('manage.noFields', 'Just an email address. Buyers can check out in one step.')}
                    </p> : <div className={styles.rows}>
                      {askFields.map(row => <div key={row.id} className={styles.row}>
                          <div className={styles.rowMain}>
                            <strong className={styles.rowName}>{row.label}</strong>
                            {/* The kind by its label, not its storage word: the
                                row read "choice" and "phone" beside the same
                                select that says "One of a list". */}
                            <span className={styles.muted}>
                              {({
                                text: tt('manage.kindText', 'Text'),
                                phone: tt('manage.kindPhone', 'Phone number'),
                                number: tt('manage.kindNumber', 'A number'),
                                choice: tt('manage.kindChoice', 'One of a list'),
                                checkbox: tt('manage.kindCheckbox', 'A yes or no'),
                              })[row.kind] || row.kind}
                              {row.kind === 'choice' && Array.isArray(row.options) && row.options.length > 0
                                ? `: ${row.options.join(', ')}` : ''}
                            </span>
                            {row.required && <span className={styles.muted}>
                              {tt('manage.fieldRequired', 'required')}
                            </span>}
                            {!row.per_ticket && <span className={styles.muted}>
                              {tt('manage.fieldPerOrder', 'once per order')}
                            </span>}
                          </div>
                          <div className={styles.rowActions}>
                            <button type="button" className={styles.ghostBtn} disabled={busy}
                                    onClick={() => removeField(row)}>
                              {tt('manage.fieldRemove', 'Remove')}
                            </button>
                          </div>
                        </div>)}
                    </div>}

                  <div className={styles.newRow}>
                    <input className={styles.input} value={newField.label}
                           placeholder={tt('manage.fieldLabel', 'What to ask, e.g. Shirt size')}
                           onChange={e => setNewField(v => ({ ...v, label: e.target.value }))} />
                    <select className={styles.input} value={newField.kind}
                            onChange={e => setNewField(v => ({ ...v, kind: e.target.value }))}>
                      <option value="text">{tt('manage.kindText', 'Text')}</option>
                      <option value="phone">{tt('manage.kindPhone', 'Phone number')}</option>
                      <option value="number">{tt('manage.kindNumber', 'A number')}</option>
                      <option value="choice">{tt('manage.kindChoice', 'One of a list')}</option>
                      <option value="checkbox">{tt('manage.kindCheckbox', 'A yes or no')}</option>
                    </select>
                    {newField.kind === 'choice' && <input className={styles.input}
                           value={newField.options}
                           placeholder={tt('manage.fieldOptions', 'The options, separated by commas')}
                           onChange={e => setNewField(v => ({ ...v, options: e.target.value }))} />}
                    <label className={styles.checkInline}>
                      <input type="checkbox" checked={newField.required}
                             onChange={e => setNewField(v => ({ ...v, required: e.target.checked }))} />
                      <span>{tt('manage.fieldRequiredLabel', 'Must be answered')}</span>
                    </label>
                    <label className={styles.checkInline}>
                      <input type="checkbox" checked={!newField.per_ticket}
                             onChange={e => setNewField(v => ({ ...v, per_ticket: !e.target.checked }))} />
                      <span>{tt('manage.fieldOnceLabel', 'Ask once per order')}</span>
                    </label>
                    <button type="button" className={styles.primaryBtn}
                            disabled={busy || !newField.label.trim()} onClick={addField}>
                      {tt('manage.addField', 'Add the question')}
                    </button>
                  </div>

                  <h3 className={styles.subTitle}>
                    {tt('manage.addTierTitle', 'Add a ticket type')}
                  </h3>
                  <div className={styles.newRow}>
                    <input className={styles.input} value={newTier.name}
                           placeholder={tt('manage.tierName', 'Name, e.g. VIP')}
                           onChange={e => setNewTier(v => ({ ...v, name: e.target.value }))} />
                    <input className={styles.input} type="number" min="0" step={isForeign(priceCode) ? '0.01' : '1000'} value={newTier.price}
                           placeholder={isForeign(priceCode)
                             ? tt('manage.tierPriceIn', 'Price in {code}').replace('{code}', priceCode)
                             : tt('manage.tierPriceNgn', 'Price in naira')}
                           title={isForeign(priceCode)
                             ? tt('createEvent.priceForeignHint', 'In {code}, to the penny. 0 makes it free.').replace('{code}', priceCode)
                             : tt('createEvent.priceWholeCoins', 'Whole thousands: 1,000 naira is one VENT COIN, and a wallet pays in whole coins.')}
                           onChange={e => setNewTier(v => ({ ...v, price: e.target.value }))} />
                    <input className={styles.input} type="number" min="0" value={newTier.quantity}
                           placeholder={tt('manage.tierQuantity', 'How many')}
                           onChange={e => setNewTier(v => ({ ...v, quantity: e.target.value }))} />
                    <input className={styles.input} value={newTier.perks}
                           placeholder={tt('manage.tierPerks', 'What it includes, separated by commas')}
                           onChange={e => setNewTier(v => ({ ...v, perks: e.target.value }))} />
                    {eventDays.length > 1 && <select className={styles.input} value={newTier.day}
                            onChange={e => setNewTier(v => ({ ...v, day: e.target.value }))}>
                      <option value="">{tt('manage.tierAllDaysOption', 'All days (full pass)')}</option>
                      {eventDays.map(d => <option key={d.day} value={d.day}>
                        {tt('createEvent.dayN', 'Day {n}').replace('{n}', d.n)}{' · '}{d.day}
                      </option>)}
                    </select>}
                    <button type="button" className={styles.primaryBtn}
                            disabled={busy || !newTier.name.trim()} onClick={addTier}>
                      {tt('manage.addTier', 'Add ticket type')}
                    </button>
                  </div>
                </section>}

              {/* ------------------------------------------------------ money */}
              {tab === 'money' && <section className={styles.card}>
                  <p className={styles.cardHint}>
                    {tt('manage.moneyHint', 'Counted from the tickets themselves, so it reconciles: what is owed is what was taken less what went back.')}
                  </p>
                  {!money ? <p className={styles.muted}>{panelRefused.money || tt('ui.loading', 'Loading…')}</p> : <>
                    <div className={styles.rows}>
                      <div className={styles.row}>
                        <div className={styles.rowMain}>
                          <strong className={styles.rowName}>{tt('manage.moneyTaken', 'Taken')}</strong>
                          <span className={styles.muted}>
                            {tt('manage.moneyTickets', '{n} tickets').replace('{n}', money.taken.count)}
                          </span>
                        </div>
                        <span className={styles.code}>{money.taken.vc} VC</span>
                      </div>
                      <div className={styles.row}>
                        <div className={styles.rowMain}>
                          <strong className={styles.rowName}>{tt('manage.moneyReturned', 'Refunded or cancelled')}</strong>
                          <span className={styles.muted}>
                            {tt('manage.moneyTickets', '{n} tickets').replace('{n}', money.returned.count)}
                          </span>
                        </div>
                        <span className={styles.code}>{money.returned.vc} VC</span>
                      </div>
                      <div className={styles.row}>
                        <div className={styles.rowMain}>
                          <strong className={styles.rowName}>{tt('manage.moneyOwed', 'Owed to you')}</strong>
                        </div>
                        <span className={styles.code}>{money.owed.vc} VC</span>
                      </div>
                      <div className={styles.row}>
                        <div className={styles.rowMain}>
                          <strong className={styles.rowName}>{tt('manage.moneyDoor', 'Checked in')}</strong>
                          <span className={styles.muted}>
                            {tt('manage.moneyFree', '{n} of them free').replace('{n}', money.free_tickets)}
                          </span>
                        </div>
                        <span className={styles.code}>{money.checked_in}</span>
                      </div>
                    </div>


                    {/* CEO, 7 September 2026, from the ticketing research: who
                        bears the platform fee, affiliates that actually get
                        paid, and a settlement run rather than a one-at-a-time
                        payout queue.

                        `money` above counts what the TICKETS were worth. This
                        is the same sales seen from the other side: after the
                        platform cut and anybody commission, which is the
                        number that reaches a bank account. */}
                    {earnings && <>
                      <h3 className={styles.subTitle}>{tt('manage.whoPaysTheFee', 'Who pays the service fee')}</h3>
                      {(earnings.fee_pct > 0 || earnings.fee_flat_ngn > 0)
                        ? <>
                          <div className={styles.rowActions}>
                            {[['organiser', 'manage.feeOnMe', 'I absorb it'],
                              ['buyer', 'manage.feeOnBuyer', 'The buyer pays it on top']].map(([value, key, fallback]) => <button
                                key={value}
                                type="button"
                                className={earnings.fee_bearer === value
                                  ? `${styles.ghostBtn} ${styles.ghostBtnOn}`
                                  : styles.ghostBtn}
                                aria-pressed={earnings.fee_bearer === value}
                                disabled={busy || earnings.fee_bearer === value}
                                onClick={() => run(() => call('/fee-bearer/', {
                                  method: 'POST',
                                  body: JSON.stringify({ fee_bearer: value }),
                                }), 'manage.feeBearerSaved', 'Saved. It applies to tickets sold from now on.')}>
                                {tt(key, fallback)}
                              </button>)}
                          </div>
                          <p className={styles.cardHint}>
                            {tt('manage.feeExplainedFlat', 'V-ENT takes {pct}% plus {flat} naira on each paid ticket. Whichever you pick applies to tickets sold from now on, never to what has already sold. Free tickets carry no fee either way.')
                              .replace('{pct}', earnings.fee_pct)
                              .replace('{flat}', formatNumber(earnings.fee_flat_ngn))}
                            {' '}
                            {tt('manage.feeWalletNote', 'A wallet pays in whole VENT COINS, so with the fee on the buyer the whole coins of it are added to their total and the part under a coin still comes out of yours. A card payment adds the whole fee.')}
                          </p>
                        </>
                        : <p className={styles.muted}>{tt('manage.noFeeAtAll', 'V-ENT is not taking a fee on tickets, so there is nothing to pass on.')}</p>}

                      <h3 className={styles.subTitle}>{tt('manage.settlement', 'Paying it out')}</h3>
                      <div className={styles.rows}>
                        <div className={styles.row}>
                          <div className={styles.rowMain}>
                            <strong className={styles.rowName}>{tt('manage.owedToYou', 'Waiting to be paid to you')}</strong>
                          </div>
                          <span className={styles.code}>{moneyLine(earnings.organiser_owed_ngn, earnings.organiser_owed_vc)}</span>
                        </div>
                        <div className={styles.row}>
                          <div className={styles.rowMain}>
                            <strong className={styles.rowName}>{tt('manage.alreadyPaidYou', 'Already paid to you')}</strong>
                          </div>
                          <span className={styles.code}>{moneyLine(earnings.organiser_paid_ngn, earnings.organiser_paid_vc)}</span>
                        </div>
                        {earnings.affiliates_owed_ngn > 0 && <div className={styles.row}>
                          <div className={styles.rowMain}>
                            <strong className={styles.rowName}>{tt('manage.owedToAffiliates', 'Waiting to be paid to affiliates')}</strong>
                          </div>
                          <span className={styles.code}>{moneyLine(earnings.affiliates_owed_ngn, earnings.affiliates_owed_vc)}</span>
                        </div>}
                        {earnings.platform_fee_ngn > 0 && <div className={styles.row}>
                          <div className={styles.rowMain}>
                            <strong className={styles.rowName}>{tt('manage.platformTook', 'V-ENT service fee')}</strong>
                          </div>
                          <span className={styles.code}>₦{formatNumber(earnings.platform_fee_ngn)}</span>
                        </div>}
                      </div>
                      <p className={styles.cardHint}>
                        {tt('manage.carryExplained', 'The ledger keeps naira. A payout moves the whole VENT COINS the naira has reached into the wallet, and the rest waits for the next payout; nothing under a coin is lost.')}
                      </p>

                      {earnings.unclaimed_ngn > 0 && <p className={styles.cardHint}>
                        {tt('manage.unclaimedCommissionNgn', '{n} naira is owed to an affiliate link nobody has claimed yet. It is paid the day they make an account, and a payout will not include it before then.')
                          .replace('{n}', formatNumber(earnings.unclaimed_ngn))}
                      </p>}

                      <div className={styles.rowActions}>
                        <button
                          type="button"
                          className={`${styles.ghostBtn} grnBTN`}
                          disabled={busy || settling
                            || (earnings.organiser_owed_vc <= 0 && earnings.affiliates_owed_vc <= 0)}
                          title={earnings.organiser_owed_vc <= 0 && earnings.organiser_owed_ngn > 0
                            ? tt('manage.underACoin', 'Under one VENT COIN so far; it is paid when it reaches one.') : undefined}
                          onClick={async () => {
                            setSettling(true);
                            setSettleSaid('');
                            const { ok, body } = await call('/settle/', { method: 'POST', body: JSON.stringify({}) });
                            setSettling(false);
                            if (ok) {
                              const linesPaid = Number(body?.data?.lines_paid ?? 0);
                              setSettleSaid((linesPaid === 1
                                ? tt('manage.settledSaidOne', 'Paid {n} VC, in one payout.')
                                : tt('manage.settledSaid', 'Paid {n} VC, in {lines} payouts.'))
                                .replace('{n}', Number(body?.data?.amount_vc || 0).toLocaleString(appLocale()))
                                .replace('{lines}', linesPaid));
                              await load();
                            } else {
                              setError(apiMessage(tt, body, 'api.couldNotSettle', 'Could not pay this out.'));
                            }
                          }}>
                          {settling ? tt('manage.settling', 'Paying...') : tt('manage.settleNow', 'Pay everybody now')}
                        </button>
                      </div>
                      {settleSaid && <p className={styles.cardHint}>{settleSaid}</p>}
                      <p className={styles.cardHint}>
                        {tt('manage.settleExplained', 'One pass pays you and every affiliate into your V-ENT wallets. Running it again pays nothing twice, so it is safe to press if you are unsure whether it went through.')}
                      </p>

                      {earnings.settlements.filter(paid => paid.lines_paid > 0).length > 0 && <>
                        <h3 className={styles.subTitle}>{tt('manage.pastSettlements', 'Paid out so far')}</h3>
                        <div className={styles.rows}>
                          {earnings.settlements.filter(paid => paid.lines_paid > 0).map(paid => <div key={paid.id} className={styles.row}>
                            <div className={styles.rowMain}>
                              <strong className={styles.rowName}>{formatDateTime(paid.at)}</strong>
                            </div>
                            <span className={styles.code}>{Number(paid.amount_vc).toLocaleString(appLocale())} VC</span>
                          </div>)}
                        </div>
                      </>}
                    </>}

                    <h3 className={styles.subTitle}>{tt('manage.moneyByType', 'By ticket type')}</h3>
                    <div className={styles.rows}>
                      {money.by_tier.map(row => <div key={row.id} className={styles.row}>
                          <div className={styles.rowMain}>
                            <strong className={styles.rowName}>{row.name}</strong>
                            <span className={styles.muted}>
                              {tt('manage.moneyTickets', '{n} tickets').replace('{n}', row.count)}
                            </span>
                          </div>
                          <span className={styles.code}>{row.vc} VC</span>
                        </div>)}
                    </div>
                  </>}
                </section>}

              {/* ------------------------------------------------------ holds */}
              {tab === 'holds' && <section className={styles.card}>
                  <p className={styles.cardHint}>
                    {tt('manage.holdHint', 'Tickets taken off sale without being sold: the guest list, press, the venue. Release them back, or issue them to named people as free tickets. This is what to use instead of buying your own tickets, which would put them in your sales figures.')}
                  </p>

                  {holds.length === 0 ? <p className={styles.muted}>
                      {tt('manage.noHolds', 'Nothing held back.')}
                    </p> : <div className={styles.rows}>
                      {holds.map(row => <div key={row.id} className={styles.row}>
                          <div className={styles.rowMain}>
                            <strong className={styles.rowName}>{row.name}</strong>
                            <span className={styles.code}>
                              {tt('manage.holdCount', '{held} held, {issued} issued')
                                .replace('{held}', row.outstanding)
                                .replace('{issued}', row.issued)}
                            </span>
                            {row.tier_name && <span className={styles.muted}>{row.tier_name}</span>}
                            {row.released && <span className={styles.offBadge}>{tt('manage.holdReleasedBadge', 'Released')}</span>}
                          </div>

                          {issuing === row.id ? <div className={styles.editRow}>
                              <textarea className={styles.input} rows={3} value={issueNames}
                                        placeholder={tt('manage.holdNames', 'One per line: a name, or a name and email address (they get the ticket by mail)')}
                                        onChange={e => setIssueNames(e.target.value)} />
                              <button type="button" className={styles.primaryBtn} disabled={busy}
                                      onClick={() => issueHold(row)}>
                                {tt('manage.holdIssue', 'Issue')}
                              </button>
                              <button type="button" className={styles.ghostBtn}
                                      onClick={() => { setIssuing(null); setIssueNames(''); }}>
                                {tt('ui.cancel.77df', 'Cancel')}
                              </button>
                            </div> : !row.released && <div className={styles.rowActions}>
                              <button type="button" className={styles.ghostBtn} disabled={busy}
                                      onClick={() => setIssuing(row.id)}>
                                {tt('manage.holdIssue', 'Issue')}
                              </button>
                              <button type="button" className={styles.ghostBtn} disabled={busy}
                                      onClick={() => releaseHold(row)}>
                                {tt('manage.holdRelease', 'Back on sale')}
                              </button>
                            </div>}
                        </div>)}
                    </div>}

                  <div className={styles.newRow}>
                    <input className={styles.input} value={newHold.name}
                           placeholder={tt('manage.holdName', 'Who for, e.g. Guest list')}
                           onChange={e => setNewHold(v => ({ ...v, name: e.target.value }))} />
                    <input className={styles.input} type="number" min="1" value={newHold.quantity}
                           placeholder={tt('manage.holdQuantity', 'How many')}
                           onChange={e => setNewHold(v => ({ ...v, quantity: e.target.value }))} />
                    <select className={styles.input} value={newHold.tier}
                            onChange={e => setNewHold(v => ({ ...v, tier: e.target.value }))}>
                      <option value="">{tt('manage.holdAnyType', 'Against the whole event')}</option>
                      {tiers.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
                    </select>
                    <button type="button" className={styles.primaryBtn}
                            disabled={busy || !newHold.name.trim()} onClick={addHold}>
                      {tt('manage.addHold', 'Hold tickets')}
                    </button>
                  </div>
                </section>}

              {/* -------------------------------------------------- programme */}
              {tab === 'programme' && <section className={styles.card}>
                  <p className={styles.cardHint}>
                    {tt('manage.programmeHint', 'What is happening, when, and where in the venue. A session can carry its own capacity, for a room that holds fewer people than the event does. Nothing is shown publicly until you add something here.')}
                  </p>

                  {sessions.length === 0 ? <p className={styles.muted}>
                      {tt('manage.noSessions', 'Nothing on the programme yet, so the schedule is not shown on the event page.')}
                    </p> : <div className={styles.rows}>
                      {sessions.map(row => <div key={row.id} className={styles.row}>
                          <div className={styles.rowMain}>
                            <strong className={styles.rowName}>{row.title}</strong>
                            <span className={styles.code}>{formatDateTime(row.starts_at)}</span>
                            {row.stage && <span className={styles.muted}>{row.stage}</span>}
                            {row.capacity && <span className={styles.muted}>
                              {tt('manage.sessionCap', 'holds {n}').replace('{n}', row.capacity)}
                            </span>}
                          </div>
                          {editingSession === row.id ? <div className={styles.editRow}>
                            <input className={styles.input} defaultValue={row.title}
                                   placeholder={tt('manage.sessionTitle', 'What is happening')}
                                   onChange={e => setSessionEdit(v => ({ ...v, title: e.target.value }))} />
                            <DateField withTime className={styles.input}
                                       value={isoToLocalInput(row.starts_at)}
                                       onChange={e => setSessionEdit(v => ({ ...v, starts_at: e.target.value }))} />
                            <input className={styles.input} defaultValue={row.stage || ''}
                                   placeholder={tt('manage.sessionStage', 'Where, e.g. Main Hall')}
                                   onChange={e => setSessionEdit(v => ({ ...v, stage: e.target.value }))} />
                            <input className={styles.input} type="number" min="1" defaultValue={row.capacity || ''}
                                   placeholder={tt('manage.sessionCapacity', 'Room capacity')}
                                   onChange={e => setSessionEdit(v => ({ ...v, capacity: e.target.value }))} />
                            <button type="button" className={styles.primaryBtn} disabled={busy}
                                    onClick={() => saveSession(row)}>
                              {tt('manage.save', 'Save')}
                            </button>
                            <button type="button" className={styles.ghostBtn}
                                    onClick={() => { setEditingSession(null); setSessionEdit({}); }}>
                              {tt('ui.cancel.77df', 'Cancel')}
                            </button>
                          </div> : <div className={styles.rowActions}>
                            <button type="button" className={styles.ghostBtn} disabled={busy}
                                    onClick={() => { setEditingSession(row.id); setSessionEdit({}); }}>
                              {tt('manage.sessionEdit', 'Change')}
                            </button>
                            <button type="button" className={styles.ghostBtn} disabled={busy}
                                    onClick={() => removeSession(row)}>
                              {tt('manage.sessionRemove', 'Remove')}
                            </button>
                          </div>}
                        </div>)}
                    </div>}

                  <div className={styles.newRow}>
                    <input className={styles.input} value={newSession.title}
                           placeholder={tt('manage.sessionTitle', 'What is happening')}
                           onChange={e => setNewSession(v => ({ ...v, title: e.target.value }))} />
                    <DateField withTime className={styles.input} name="session_start"
                               value={newSession.starts_at}
                               onChange={e => setNewSession(v => ({ ...v, starts_at: e.target.value }))} />
                    <input className={styles.input} value={newSession.stage}
                           placeholder={tt('manage.sessionStage', 'Where, e.g. Main Hall')}
                           onChange={e => setNewSession(v => ({ ...v, stage: e.target.value }))} />
                    <input className={styles.input} type="number" min="0" value={newSession.capacity}
                           placeholder={tt('manage.sessionCapacity', 'Room capacity')}
                           onChange={e => setNewSession(v => ({ ...v, capacity: e.target.value }))} />
                    <button type="button" className={styles.primaryBtn}
                            disabled={busy || !newSession.title.trim() || !newSession.starts_at}
                            onClick={addSession}>
                      {tt('manage.addSession', 'Add to the programme')}
                    </button>
                  </div>
                </section>}

              {/* ------------------------------------------------------ queue */}
              {tab === 'queue' && <section className={styles.card}>
                  <p className={styles.cardHint}>
                    {tt('manage.queueHint', 'Who is waiting for a ticket to come back. When one does, the first person in the queue is offered it at the price it was always sold at, and has half a day to take it before it passes on.')}
                  </p>

                  {!queue ? <p className={styles.muted}>{panelRefused.queue || tt('ui.loading', 'Loading…')}</p>
                    : queue.waitlist.length === 0 ? <p className={styles.muted}>
                        {tt('manage.noQueue', 'Nobody is waiting.')}
                      </p> : <div className={styles.rows}>
                      {queue.waitlist.map(row => <div key={row.id} className={styles.row}>
                          <div className={styles.rowMain}>
                            <strong className={styles.rowName}>#{row.position} {row.user}</strong>
                            {row.status === 'offered' && <span className={styles.code}>
                              {tt('manage.queueOffered', 'Offered, expires {when}')
                                .replace('{when}', formatDateTime(row.offer_expires_at))}
                            </span>}
                          </div>
                        </div>)}
                    </div>}
                </section>}

              {/* ------------------------------------------- sales and attendance */}
              {tab === 'numbers' && <section className={styles.card}>
                  <p className={styles.cardHint}>
                    {tt('manage.numbersHint', 'What sold, who turned up, and what is left. Refunded tickets are counted on their own, because a refund is not a sale that happened.')}
                  </p>

                  {!metrics ? <p className={styles.muted}>{panelRefused.metrics || tt('ui.loading', 'Loading...')}</p>
                    : <>
                      <div className={styles.figureGrid}>
                        <div className={styles.figure}>
                          <strong className={styles.figureValue}>{metrics.tickets.issued}</strong>
                          <span className={styles.figureLabel}>{tt('manage.figureIssued', 'Tickets out')}</span>
                        </div>
                        <div className={styles.figure}>
                          <strong className={styles.figureValue}>{metrics.tickets.checked_in}</strong>
                          <span className={styles.figureLabel}>{tt('manage.figureArrived', 'Turned up')}</span>
                        </div>
                        <div className={styles.figure}>
                          <strong className={styles.figureValue}>
                            {metrics.tickets.attendance_rate === null
                              ? tt('manage.noneYet', 'None yet')
                              : `${metrics.tickets.attendance_rate}%`}
                          </strong>
                          <span className={styles.figureLabel}>{tt('manage.figureAttendance', 'Attendance')}</span>
                        </div>
                        <div className={styles.figure}>
                          <strong className={styles.figureValue}>{Number(metrics.revenue.vc).toLocaleString(appLocale())}</strong>
                          <span className={styles.figureLabel}>{tt('manage.figureTaken', 'VENT COINS taken')}</span>
                        </div>
                      </div>

                      <p className={styles.cardHint}>
                        {tt('manage.checkInSplit', '{door} scanned at a gate, {self} marked themselves present, {refunded} refunded.')
                          .replace('{door}', metrics.tickets.at_door)
                          .replace('{self}', metrics.tickets.self_checked_in)
                          .replace('{refunded}', metrics.tickets.refunded)}
                      </p>

                      <h3 className={styles.subTitle}>{tt('manage.byTier', 'By ticket type')}</h3>
                      {metrics.tiers.length === 0
                        ? <p className={styles.muted}>{tt('manage.noTiersYet', 'No ticket types yet.')}</p>
                        : <div className={styles.rows}>
                          {metrics.tiers.map(row => <div key={row.tier_id} className={styles.row}>
                              <div className={styles.rowMain}>
                                <strong className={styles.rowName}>{row.name}</strong>
                              </div>
                              <div className={styles.rowStats}>
                                <span>{tt('manage.sold', 'Sold')}: <strong>{row.sold}</strong></span>
                                <span>
                                  {tt('manage.left', 'Left')}:{' '}
                                  <strong>{row.remaining === null ? tt('manage.uncapped', 'No cap') : row.remaining}</strong>
                                </span>
                                <span>{tt('manage.figureArrived', 'Turned up')}: <strong>{row.checked_in}</strong></span>
                              </div>
                            </div>)}
                        </div>}

                      {/* Everything else about the event, in the same place as
                          the tickets. Each of these was already counted on the
                          tab that owned it, so an organiser wanting the whole
                          picture opened six tabs and added up in their head. A
                          section stays visible at zero rather than disappearing:
                          a block that vanishes when empty makes the page jump
                          and reads as broken. */}
                      {/* CEO, 7 September 2026: "how many clicks, how many
                          people opened it up, how many tapped buy, how many
                          check out vendor".

                          Everything else on this tab counts what happened.
                          This counts what nearly happened, which is the only
                          half that says WHERE the event is losing people:
                          nine tickets from forty taps is a checkout problem,
                          nine from eleven opens is a marketing problem, and
                          the tickets table reads identically in both.

                          The last row is the only one that did not come from
                          a browser. It is said on the page rather than left
                          for somebody to work out, because a reader who
                          treats all six as equally solid will over-trust the
                          top five. */}
                      {metrics.funnel && <>
                        <h3 className={styles.subTitle}>{tt('manage.funnel', 'Before the ticket')}</h3>
                        {metrics.funnel.steps.every(step => step.count === 0)
                          ? <p className={styles.muted}>{tt('manage.funnelEmpty', 'Nothing counted yet. Numbers appear here as people open the event page, look at prices and reach the checkout.')}</p>
                          : <>
                            <div className={styles.funnel}>
                              {metrics.funnel.steps.map(step => {
                                const top = Math.max(...metrics.funnel.steps.map(x => x.count), 1);
                                return <div key={step.step} className={`${styles.funnelRow} ${step.step === 'sold' ? styles.funnelRowSold : ''}`}>
                                    <span className={styles.funnelFill} style={{ width: Math.round(step.count * 100 / top) + '%' }} aria-hidden="true" />
                                    <span className={styles.funnelLabel}>
                                      {FUNNEL_LABELS[step.step] ? tt(FUNNEL_LABELS[step.step][0], FUNNEL_LABELS[step.step][1]) : step.step}
                                      {step.step === 'sold' && <span className={styles.funnelHint}>{tt('manage.funnelCounted', 'Counted from the tickets that exist')}</span>}
                                      {step.step === 'sold' && step.count > 0 && <span className={styles.funnelHint}>
                                        {tt('manage.funnelBuyers', 'Paying buyers: {n}').replace('{n}', Number(step.people).toLocaleString(appLocale()))}
                                      </span>}
                                    </span>
                                    <span className={styles.funnelCount}>
                                      {Number(step.count).toLocaleString(appLocale())}
                                      {step.people > 0 && step.step !== 'sold' && <span className={styles.funnelPeople}>
                                        {tt('manage.funnelPeople', '{n} first time').replace('{n}', Number(step.people).toLocaleString(appLocale()))}
                                      </span>}
                                    </span>
                                  </div>;
                              })}
                            </div>
                            {metrics.funnel.sales_predate_tracking && <p className={styles.cardHint}>
                              {tt('manage.funnelPredates', 'More people paid than the steps above counted, so some of these sales happened before this counting started, or through a link that never opened the event page. A rate that this makes meaningless reads Not all counted rather than a figure over 100%.')}
                            </p>}
                            <div className={styles.figureGrid}>
                              {[['open_to_buy', 'manage.rateOpenBuy', 'Opened, then tapped Buy'],
                                ['buy_to_checkout', 'manage.rateBuyCheckout', 'Tapped Buy, then reached checkout'],
                                ['checkout_to_sold', 'manage.rateCheckoutSold', 'Reached checkout, then paid'],
                                ['open_to_sold', 'manage.rateOpenSold', 'Opened, then paid']].map(([key, tkey, fallback]) => <div key={key} className={styles.figure}>
                                  <strong className={styles.figureValue}>
                                    {(metrics.funnel.untracked || []).includes(key)
                                      ? tt('manage.rateUntracked', 'Not all counted')
                                      : metrics.funnel.conversion[key] === null
                                      ? tt('manage.notYetKnown', 'Not yet')
                                      : `${metrics.funnel.conversion[key]}%`}
                                  </strong>
                                  <span className={styles.figureLabel}>{tt(tkey, fallback)}</span>
                                </div>)}
                            </div>
                          </>}

                        {metrics.funnel.stalls.length > 0 && <>
                          <h3 className={styles.subTitle}>{tt('manage.stallsWalkedTo', 'Stalls people opened')}</h3>
                          <div className={styles.rows}>
                            {metrics.funnel.stalls.map(stall => <div key={stall.stall} className={styles.row}>
                                <div className={styles.rowMain}>
                                  <span className={styles.rowName}>{stall.name}</span>
                                </div>
                                <div className={styles.rowStats}>
                                  {tt('manage.stallVisits', '{n} opens').replace('{n}', Number(stall.visits).toLocaleString(appLocale()))}
                                </div>
                              </div>)}
                          </div>
                        </>}
                      </>}

                      {/* The bottom of the funnel, made actionable. An organiser
                          reading "412 reached the checkout, 88 bought" is
                          already asking who the other 324 were. */}
                      {abandoned && (abandoned.open > 0 || abandoned.recovered > 0) && <>
                        <h3 className={styles.subTitle}>{tt('manage.abandoned', 'Started paying and stopped')}</h3>
                        <p className={styles.cardHint}>
                          {tt('manage.abandonedWhat', '{n} people reached the payment page and never paid, worth {ngn}. {r} came back on their own. Each address gets one reminder, only when you send it, and the list is deleted after {d} days.')
                            .replace('{n}', Number(abandoned.open).toLocaleString(appLocale()))
                            .replace('{ngn}', '₦' + formatNumber(abandoned.open_ngn))
                            .replace('{r}', Number(abandoned.recovered).toLocaleString(appLocale()))
                            .replace('{d}', String(abandoned.kept_days))}
                        </p>

                        {abandoned.open === 0
                          ? <p className={styles.muted}>{tt('manage.abandonedNoneOpen', 'Nobody is waiting. Everybody who started paying finished.')}</p>
                          : <>
                            <div className={styles.rows}>
                              {abandoned.results.map(row => <div key={row.id} className={styles.row}>
                                  <div className={styles.rowMain}>
                                    <span className={styles.rowName}>{row.email}</span>
                                    <span className={styles.rowStats}>
                                      {row.tier ? `${row.tier} x${row.quantity}` : `x${row.quantity}`}
                                      {' \u00b7 '}
                                      {formatDateTime(row.started_at)}
                                    </span>
                                  </div>
                                  <div className={styles.rowActions}>
                                    {row.reminded_at
                                      ? <span className={styles.rowStats}>{tt('manage.abandonedReminded', 'Reminded')}</span>
                                      : <button type="button" className={styles.ghostBtn} disabled={reminding}
                                                onClick={() => remindAbandoned(row.id)}>
                                          {tt('manage.abandonedRemindOne', 'Remind them')}
                                        </button>}
                                  </div>
                                </div>)}
                            </div>

                            <button type="button" className={styles.primaryBtn}
                                    disabled={reminding || abandoned.remindable === 0}
                                    onClick={() => remindAbandoned()}>
                              {abandoned.remindable === 0
                                ? tt('manage.abandonedAllReminded', 'Everybody has had their one reminder')
                                : tt('manage.abandonedRemindAll', 'Remind all {n}').replace('{n}', String(abandoned.remindable))}
                            </button>
                          </>}
                      </>}

                      {metrics.arrivals_by_hour && <>
                        <h3 className={styles.subTitle}>{tt('manage.whenTheyCame', 'When they arrived')}</h3>
                        {metrics.arrivals_by_hour.length === 0
                          ? <p className={styles.muted}>{tt('manage.nobodyArrivedYet', 'Nobody has been checked in yet.')}</p>
                          : <div className={styles.hourBars}>
                              {metrics.arrivals_by_hour.map(h => {
                                const peak = Math.max(...metrics.arrivals_by_hour.map(x => x.arrivals), 1);
                                return <div key={h.hour} className={styles.hourBar}>
                                    <span className={styles.hourCount}>{h.arrivals}</span>
                                    <span className={styles.hourFill} style={{ height: Math.round(h.arrivals * 100 / peak) + '%' }} />
                                    <span className={styles.hourLabel}>{h.hour.slice(11, 16)}</span>
                                  </div>;
                              })}
                            </div>}
                      </>}

                      {metrics.referrals && <>
                        <h3 className={styles.subTitle}>{tt('manage.whoBroughtThem', 'Who brought them')}</h3>
                        {metrics.referrals.links.length === 0
                          ? <p className={styles.muted}>{tt('manage.noLinksYet', 'No influencer links on this event yet. Add one on the Influencers tab and the visits and sales it brings will show here.')}</p>
                          : <>
                            <div className={styles.figureGrid}>
                              <div className={styles.figure}>
                                <strong className={styles.figureValue}>{Number(metrics.referrals.total_visits).toLocaleString(appLocale())}</strong>
                                <span className={styles.figureLabel}>{tt('manage.figureLinkVisits', 'Arrived by a link')}</span>
                              </div>
                              <div className={styles.figure}>
                                <strong className={styles.figureValue}>{Number(metrics.referrals.total_sold).toLocaleString(appLocale())}</strong>
                                <span className={styles.figureLabel}>{tt('manage.figureLinkSold', 'Tickets from links')}</span>
                              </div>
                              <div className={styles.figure}>
                                <strong className={styles.figureValue}>{metrics.referrals.best || tt('manage.noneYet', 'None yet')}</strong>
                                <span className={styles.figureLabel}>{tt('manage.figureBestLink', 'Best link')}</span>
                              </div>
                            </div>
                            <div className={styles.rows}>
                              {metrics.referrals.links.map(link => <div key={link.id} className={styles.row}>
                                  <div className={styles.rowMain}>
                                    <strong className={styles.rowName}>{link.name}</strong>
                                    <span className={styles.code}>{link.code}</span>
                                  </div>
                                  <div className={styles.rowStats}>
                                    <span>{tt('manage.visits', 'Visits')}: <strong>{Number(link.visits).toLocaleString(appLocale())}</strong></span>
                                    <span>{tt('manage.sold', 'Sold')}: <strong>{Number(link.tickets_sold).toLocaleString(appLocale())}</strong></span>
                                    <span>
                                      {tt('manage.conversion', 'Converted')}:{' '}
                                      <strong>{link.conversion == null ? tt('manage.noVisitsYet', 'nobody yet') : link.conversion + '%'}</strong>
                                    </span>
                                  </div>
                                </div>)}
                            </div>
                          </>}
                      </>}

                      {metrics.engagement && <>
                        <h3 className={styles.subTitle}>{tt('manage.attention', 'Whether they are listening')}</h3>
                        <div className={styles.figureGrid}>
                          <div className={styles.figure}>
                            <strong className={styles.figureValue}>{metrics.engagement.announcements}</strong>
                            <span className={styles.figureLabel}>{tt('manage.figureAnnouncements', 'Announcements sent')}</span>
                          </div>
                          <div className={styles.figure}>
                            <strong className={styles.figureValue}>{metrics.engagement.polls}</strong>
                            <span className={styles.figureLabel}>{tt('manage.figurePolls', 'Polls asked')}</span>
                          </div>
                          <div className={styles.figure}>
                            <strong className={styles.figureValue}>{Number(metrics.engagement.poll_answers).toLocaleString(appLocale())}</strong>
                            <span className={styles.figureLabel}>{tt('manage.figurePollAnswers', 'Answers given')}</span>
                          </div>
                        </div>
                      </>}

                      {metrics.shop && <>
                        <h3 className={styles.subTitle}>{tt('manage.merch', 'Sold at the event')}</h3>
                        <div className={styles.figureGrid}>
                          <div className={styles.figure}>
                            <strong className={styles.figureValue}>{Number(metrics.shop.orders).toLocaleString(appLocale())}</strong>
                            <span className={styles.figureLabel}>{tt('manage.figureShopOrders', 'Stall orders')}</span>
                          </div>
                          <div className={styles.figure}>
                            <strong className={styles.figureValue}>{Number(metrics.shop.revenue_vc).toLocaleString(appLocale())}</strong>
                            <span className={styles.figureLabel}>{tt('manage.figureShopTaken', 'VENT COINS from the stalls')}</span>
                          </div>
                          <div className={styles.figure}>
                            <strong className={styles.figureValue}>{Number(metrics.shop.collected).toLocaleString(appLocale())}</strong>
                            <span className={styles.figureLabel}>{tt('manage.figureShopCollected', 'Collected at the stall')}</span>
                          </div>
                        </div>
                      </>}

                      <h3 className={styles.subTitle}>{tt('manage.download', 'Download')}</h3>
                      <div className={styles.rowActions}>
                        <button type="button" className={styles.ghostBtn} disabled={busy} onClick={() => downloadSheet('attendees')}>
                          {tt('manage.sheetAttendees', 'Attendee list')}
                        </button>
                        <button type="button" className={styles.ghostBtn} disabled={busy} onClick={() => downloadSheet('tiers')}>
                          {tt('manage.sheetTiers', 'Sales by ticket type')}
                        </button>
                        <button type="button" className={styles.ghostBtn} disabled={busy} onClick={() => downloadSheet('sales')}>
                          {tt('manage.sheetSales', 'Sales by day')}
                        </button>
                        <button type="button" className={styles.ghostBtn} disabled={busy} onClick={() => downloadSheet('funnel')}>
                          {tt('manage.sheetFunnel', 'What people did, by day')}
                        </button>
                      </div>
                    </>}
                </section>}

              {/* ---------------------------------------------------- messages */}
              {/* `eventRef` is the slug in the address. This read `event`,
                  which nothing in this component declares, so it resolved
                  to window.event and posted to /webhooks/event/undefined/:
                  every Connect on the events console was a 404 (walk,
                  18 September 2026). The tournament console passes its
                  own record; this one has the reference already. */}
              {tab === 'messages' && eventRef && (
                <DiscordChannels kind="event"
                                 reference={eventRef}
                                 token={token} showToast={setNotice} />
              )}
              {tab === 'messages' && <section className={styles.card}>
                  <p className={styles.cardHint}>
                    {tt('manage.messagesHint', 'One email to everybody holding a ticket, guests included. Each person is written to on their own, so nobody sees anybody else on the list, and somebody holding four tickets is told once.')}
                  </p>

                  <div className={styles.newRow}>
                    <input className={styles.input} placeholder={tt('manage.messageSubject', 'Subject')} maxLength={140} value={draftMessage.subject} onChange={e => setDraftMessage({ ...draftMessage, subject: e.target.value })} />
                    <select className={styles.audienceSelect} value={draftMessage.audience} onChange={e => setDraftMessage({ ...draftMessage, audience: e.target.value })} aria-label={tt('manage.messageAudience', 'Who gets it')}>
                      <option value="all">
                        {tt('manage.audienceAll', 'Everybody with a ticket')}
                        {audience ? ` (${audience.audiences.all})` : ''}
                      </option>
                      <option value="not_checked_in">
                        {tt('manage.audienceNotArrived', 'Not arrived yet')}
                        {audience ? ` (${audience.audiences.not_checked_in})` : ''}
                      </option>
                      <option value="checked_in">
                        {tt('manage.audienceArrived', 'Already inside')}
                        {audience ? ` (${audience.audiences.checked_in})` : ''}
                      </option>
                    </select>
                  </div>
                  <textarea className={styles.textarea} rows={5} maxLength={2000} placeholder={tt('manage.messageBody', 'What do they need to know?')} value={draftMessage.body} onChange={e => setDraftMessage({ ...draftMessage, body: e.target.value })} />
                  <div className={styles.rowBetween}>
                    <span className={styles.muted}>
                      {audience
                        ? tt('manage.sentToday', '{sent} of {limit} messages sent today.')
                          .replace('{sent}', audience.sent_today).replace('{limit}', audience.daily_limit)
                        : ''}
                    </span>
                    <button type="button" className={styles.addBtn} disabled={busy || !draftMessage.subject.trim() || !draftMessage.body.trim()} onClick={sendMessage}>
                      {tt('manage.sendMessage', 'Send it')}
                    </button>
                  </div>

                  <h3 className={styles.subTitle}>{tt('manage.messagesSent', 'Already sent')}</h3>
                  {announcements.length === 0
                    ? <p className={styles.muted}>{tt('manage.noMessages', 'You have not sent anything yet.')}</p>
                    : <div className={styles.rows}>
                      {announcements.map(row => <div key={row.id} className={styles.row}>
                          <div className={styles.rowMain}>
                            <strong className={styles.rowName}>{row.subject}</strong>
                            <span className={styles.code}>{formatDateTime(row.sent_at)}</span>
                            {row.email_error && <span className={styles.offBadge}>{row.email_error}</span>}
                          </div>
                          <div className={styles.rowStats}>
                            <span>{tt('manage.reached', 'Reached')}: <strong>{row.recipients}</strong></span>
                          </div>
                        </div>)}
                    </div>}
                </section>}

              {/* ------------------------------------------------------- polls */}
              {/* Tickets an organiser hands out. Its own card on the Tickets
                  tab, because it is the same object as a sale and belongs next
                  to the types it is issued from. */}
              {tab === 'tickets' && tiers.length > 0 && <section className={styles.card}>
                  <h3 className={styles.subTitle}>{tt('manage.compTitle', 'Send tickets to people')}</h3>
                  <p className={styles.cardHint}>
                    {tt('manage.compHint', 'For the guest list, the press, the sponsor\'s people. They get a real ticket with a real code, emailed to them, and it comes out of the same stock as a sale. Somebody who already has one of that type is skipped.')}
                  </p>
                  <div className={styles.newRow}>
                    <select className={styles.input} aria-label={tt('manage.compTier', 'Which type')} value={compTier} onChange={e => setCompTier(e.target.value)}>
                      <option value="">{tt('manage.compTier', 'Which type')}</option>
                      {tiers.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                    </select>
                  </div>
                  <div className={styles.newRow}>
                    <textarea className={styles.input} rows={3} placeholder={tt('manage.compEmails', 'Email addresses, one per line or separated by commas')} value={compEmails} onChange={e => setCompEmails(e.target.value)} />
                  </div>
                  <div className={styles.newRow}>
                    <input className={styles.input} maxLength={280} placeholder={tt('manage.compNote', 'A line to go with it (optional)')} value={compNote} onChange={e => setCompNote(e.target.value)} />
                  </div>
                  <div className={styles.rowBetween}>
                    <span className={styles.muted}>{compResult}</span>
                    <button type="button" className={styles.addBtn} disabled={busy || !compTier || !compEmails.trim()} onClick={sendComps}>
                      {tt('manage.compSend', 'Send them')}
                    </button>
                  </div>
                </section>}

              {tab === 'polls' && <section className={styles.card}>
                  <p className={styles.cardHint}>
                    {tt('manage.pollsHint', 'Ask the room. One ticket is one answer, so people without an account can still take part. The count stays hidden until somebody has answered, because a visible tally pulls later answers toward whatever is winning.')}
                  </p>

                  <div className={styles.newRow}>
                    <input className={styles.input} placeholder={tt('manage.pollQuestion', 'What do you want to ask?')} maxLength={200} value={draftPoll.question} onChange={e => setDraftPoll({ ...draftPoll, question: e.target.value })} />
                  </div>

                  {/* What kind of question. Chips rather than a select: the
                      difference between them needs a sentence, and a native
                      select on a phone hides five of the six. */}
                  <div className={styles.pollKindRow}>
                    {POLL_KINDS.map(kind => <button
                      key={kind.id}
                      type="button"
                      className={`${styles.pollKindChip} ${draftPoll.kind === kind.id ? styles.pollKindChipOn : ''}`}
                      aria-pressed={draftPoll.kind === kind.id}
                      onClick={() => setDraftPoll({ ...draftPoll, kind: kind.id })}
                    >{kind.label}</button>)}
                  </div>
                  <p className={styles.muted}>{pollKind.hint}</p>

                  <div className={styles.newRow}>
                    <input className={styles.input} placeholder={tt('manage.pollHelp', 'A note under the question, if it needs one (optional)')} maxLength={280} value={draftPoll.help_text} onChange={e => setDraftPoll({ ...draftPoll, help_text: e.target.value })} />
                  </div>

                  {draftPoll.kind === 'scale' && <>
                    <div className={styles.newRow}>
                      <input className={styles.input} type="number" min={0} max={9} aria-label={tt('manage.pollScaleFrom', 'Scale starts at')} value={draftPoll.scale_min} onChange={e => setDraftPoll({ ...draftPoll, scale_min: e.target.value })} />
                      <input className={styles.input} type="number" min={1} max={10} aria-label={tt('manage.pollScaleTo', 'Scale ends at')} value={draftPoll.scale_max} onChange={e => setDraftPoll({ ...draftPoll, scale_max: e.target.value })} />
                    </div>
                    <div className={styles.newRow}>
                      <input className={styles.input} placeholder={tt('manage.pollScaleLow', 'Word for the low end, e.g. Poor')} maxLength={40} value={draftPoll.scale_min_label} onChange={e => setDraftPoll({ ...draftPoll, scale_min_label: e.target.value })} />
                      <input className={styles.input} placeholder={tt('manage.pollScaleHigh', 'Word for the high end, e.g. Excellent')} maxLength={40} value={draftPoll.scale_max_label} onChange={e => setDraftPoll({ ...draftPoll, scale_max_label: e.target.value })} />
                    </div>
                  </>}

                  {draftPoll.kind === 'multiple' && <div className={styles.newRow}>
                    <input className={styles.input} type="number" min={0} aria-label={tt('manage.pollMin', 'Fewest they may pick (0 for no limit)')} placeholder={tt('manage.pollMin', 'Fewest they may pick (0 for no limit)')} value={draftPoll.min_choices} onChange={e => setDraftPoll({ ...draftPoll, min_choices: e.target.value })} />
                    <input className={styles.input} type="number" min={0} aria-label={tt('manage.pollMax', 'Most they may pick (0 for no limit)')} placeholder={tt('manage.pollMax', 'Most they may pick (0 for no limit)')} value={draftPoll.max_choices} onChange={e => setDraftPoll({ ...draftPoll, max_choices: e.target.value })} />
                  </div>}

                  {pollKind.needsOptions && draftPoll.options.map((option, index) => <div key={index} className={styles.newRow}>
                      <input className={styles.input} placeholder={tt('manage.pollOption', 'Option {n}').replace('{n}', index + 1)} maxLength={140} value={option} onChange={e => {
                        const next = [...draftPoll.options];
                        next[index] = e.target.value;
                        setDraftPoll({ ...draftPoll, options: next });
                      }} />
                      {draftPoll.options.length > 2 && <button type="button" className={styles.iconBtn} aria-label={tt('manage.removeOption', 'Remove this option')} onClick={() => setDraftPoll({ ...draftPoll, options: draftPoll.options.filter((_, i) => i !== index) })}>
                        <FaTrash />
                      </button>}
                    </div>)}
                  {/* Linking one question to an earlier answer. Only shown once
                      there is an earlier question that can gate anything. */}
                  {gateable.length > 0 && <div className={styles.newRow}>
                    <select
                      className={styles.input}
                      aria-label={tt('manage.pollAfter', 'Show this only after')}
                      value={draftPoll.depends_on}
                      onChange={e => setDraftPoll({ ...draftPoll, depends_on: e.target.value, depends_on_option: '', depends_on_max: '' })}
                    >
                      <option value="">{tt('manage.pollAlways', 'Always show this question')}</option>
                      {gateable.map(p => <option key={p.id} value={p.id}>
                        {tt('manage.pollAfterOne', 'Only after: {q}').replace('{q}', p.question)}
                      </option>)}
                    </select>

                    {gate && gate.kind !== 'scale' && <select
                      className={styles.input}
                      aria-label={tt('manage.pollAfterAnswer', 'And only if they answered')}
                      value={draftPoll.depends_on_option}
                      onChange={e => setDraftPoll({ ...draftPoll, depends_on_option: e.target.value })}
                    >
                      <option value="">{tt('manage.pollAnyAnswer', 'Whatever they answered')}</option>
                      {(gate.options || []).map(o => <option key={o.id} value={o.id}>
                        {tt('manage.pollIfAnswered', 'If they answered: {a}').replace('{a}', o.text)}
                      </option>)}
                    </select>}

                    {gate && gate.kind === 'scale' && <input
                      className={styles.input} type="number"
                      aria-label={tt('manage.pollIfAtMost', 'Only if they rated it at most')}
                      placeholder={tt('manage.pollIfAtMost', 'Only if they rated it at most')}
                      value={draftPoll.depends_on_max}
                      onChange={e => setDraftPoll({ ...draftPoll, depends_on_max: e.target.value })} />}
                  </div>}

                  <div className={styles.rowBetween}>
                    {pollKind.needsOptions && <button type="button" className={styles.ghostBtn} disabled={draftPoll.options.length >= 10} onClick={() => setDraftPoll({ ...draftPoll, options: [...draftPoll.options, ''] })}>
                      <FaPlus /> {tt('manage.addOption', 'Another option')}
                    </button>}
                    <label className={styles.checkInline}>
                      <input type="checkbox" checked={draftPoll.show_results_before_voting} onChange={e => setDraftPoll({ ...draftPoll, show_results_before_voting: e.target.checked })} />
                      {tt('manage.pollShowEarly', 'Show the count before people answer')}
                    </label>
                    <button type="button" className={styles.addBtn} disabled={busy || !draftPoll.question.trim() || (pollKind.needsOptions && draftPoll.options.filter(o => o.trim()).length < 2)} onClick={addPoll}>
                      {tt('manage.addPoll', 'Ask it')}
                    </button>
                  </div>

                  <h3 className={styles.subTitle}>{tt('manage.pollsAsked', 'Your polls')}</h3>
                  {polls.length === 0
                    ? <p className={styles.muted}>{tt('manage.noPolls', 'You have not asked anything yet.')}</p>
                    : <div className={styles.rows}>
                      {polls.map(poll => <div key={poll.id} className={styles.row}>
                          <div className={styles.rowMain}>
                            <strong className={styles.rowName}>{poll.question}</strong>
                            {/* Kind, scale and branching, so a list of six
                                questions does not read as six of the same.
                                A poll shown only after another one used to
                                look exactly like one shown to everybody. */}
                            <span className={styles.muted}>
                              {(POLL_KINDS.find(k => k.id === poll.kind) || {}).label || poll.kind}
                              {poll.kind === 'scale' && poll.scale_min != null
                                ? ` ${poll.scale_min}${poll.scale_min_label ? ` (${poll.scale_min_label})` : ''} to ${poll.scale_max}${poll.scale_max_label ? ` (${poll.scale_max_label})` : ''}`
                                : ''}
                            </span>
                            {poll.depends_on && <span className={styles.muted}>
                              {tt('manage.pollOnlyAfter', 'Only after: {question}')
                                .replace('{question}', (polls.find(q => q.id === poll.depends_on) || {}).question || '')}
                            </span>}
                            {!poll.is_open && <span className={styles.offBadge}>
                                {poll.closed_reason === 'event_ended'
                                  ? tt('manage.pollClosedEnded', 'Closed: the event has ended')
                                  : tt('manage.pollClosed', 'Closed')}
                              </span>}
                            <span className={styles.code}>
                              {tt('manage.pollAnswers', '{n} answers').replace('{n}', poll.total_votes ?? 0)}
                            </span>
                          </div>
                          <div className={styles.rowStats}>
                            {poll.options.map(option => <span key={option.id}>
                              {option.text}: <strong>{option.votes ?? 0}</strong>
                              {option.share === null ? '' : ` (${option.share}%)`}
                            </span>)}
                          </div>
                          <div className={styles.rowActions}>
                            {/* Closed because the event ended and the event
                                stops polls then (inbox 590): reopening the poll
                                would change nothing, so the control is the
                                setting that would. */}
                            {poll.closed_reason === 'event_ended'
                              ? <Link href={`/events/${eventRef}/edit`} className={styles.ghostBtn}>
                                  {tt('manage.pollAfterEndSetting', 'Change in event settings')}
                                </Link>
                              : <button type="button" className={styles.ghostBtn} disabled={busy} onClick={() => setPollOpen(poll, !poll.is_open)}>
                                  {poll.is_open ? tt('manage.closePoll', 'Close it') : tt('manage.reopenPoll', 'Reopen it')}
                                </button>}
                            {(poll.total_votes ?? 0) === 0 && <button type="button" className={styles.iconBtn} aria-label={tt('manage.removePoll', 'Remove this poll')} disabled={busy} onClick={() => removePoll(poll)}>
                              <FaTrash />
                            </button>}
                          </div>
                        </div>)}
                    </div>}
                </section>}

              {/* ------------------------------------------------ influencers */}
              {tab === 'influencers' && <section className={styles.card}>
                  <p className={styles.cardHint}>
                    {tt('manage.influencerHint2', 'Give somebody a code and their link becomes /events/…?ref=CODE. An allocation holds tickets for them; a commission pays them a share of every ticket their link sells, into their V-ENT wallet when you settle. Leave both at zero and the link only tracks.')}
                  </p>

                  {referrals.length === 0 ? <p className={styles.muted}>{tt('manage.noInfluencers', 'Nobody is selling for you yet.')}</p> : <div className={styles.rows}>
                      {referrals.map(row => <div key={row.id} className={styles.row}>
                          <div className={styles.rowMain}>
                            <strong className={styles.rowName}>{row.name}</strong>
                            <span className={styles.code}>{row.code}</span>
                            {!row.is_active && <span className={styles.offBadge}>{tt('manage.switchedOff', 'Switched off')}</span>}
                          </div>
                          <div className={styles.rowStats}>
                            {/* Counted from the tickets that carry this link,
                                not from a counter, so a refund corrects itself.
                                Visits come first because a link that brought a
                                thousand people and sold nothing is a different
                                problem from one nobody clicked. */}
                            <span>{tt('manage.visits', 'Visits')}: <strong>{(row.visits ?? 0).toLocaleString(appLocale())}</strong></span>
                            <span>{tt('manage.sold', 'Sold')}: <strong>{(row.tickets_sold ?? row.sold ?? 0).toLocaleString(appLocale())}</strong></span>
                            <span>
                              {tt('manage.conversion', 'Converted')}:{' '}
                              <strong>{row.conversion == null
                                ? tt('manage.noVisitsYet', 'nobody yet')
                                : `${row.conversion}%`}</strong>
                            </span>
                            <span>
                              {tt('manage.allocation', 'Allocation')}:{' '}
                              <strong>{row.allocation ? `${row.remaining} / ${row.allocation}` : tt('manage.uncapped', 'No cap')}</strong>
                              {row.commission_pct > 0 && <>
                                {' · '}
                                {tt('manage.commission', 'Commission')}:{' '}
                                <strong>{row.commission_pct}%</strong>
                                {!row.has_payee && <> {' · '}
                                  <span className={styles.muted}>
                                    {tt('manage.noPayeeYet', 'nobody to pay yet')}
                                  </span>
                                </>}
                              </>}
                            </span>
                          </div>
                          {row.share_url && <div className={styles.shareRow}>
                              <code className={styles.shareLink}>{row.share_url}</code>
                              <button type="button" className={styles.ghostBtn} onClick={() => copyShare(row.share_url)}>
                                {copiedLink === row.share_url
                                  ? tt('manage.copied', 'Copied')
                                  : tt('manage.copyLink', 'Copy link')}
                              </button>
                            </div>}
                          <div className={styles.rowActions}>
                            <input className={styles.smallInput} type="number" min={row.sold} defaultValue={row.allocation} aria-label={tt('manage.allocation', 'Allocation')} onBlur={e => {
                      const next = Number(e.target.value) || 0;
                      if (next !== row.allocation) saveReferral(row, {
                        allocation: next
                      });
                    }} />
                            <button type="button" className={styles.ghostBtn} disabled={busy} onClick={() => saveReferral(row, {
                      is_active: !row.is_active
                    })}>
                              {row.is_active ? tt('manage.switchOff', 'Switch off') : tt('manage.switchOn', 'Switch on')}
                            </button>
                            <button type="button" className={styles.iconBtn} disabled={busy} onClick={() => removeReferral(row)} aria-label={tt('manage.remove', 'Remove')}>
                              <FaTrash />
                            </button>
                          </div>
                        </div>)}
                    </div>}

                  <div className={styles.newRow}>
                    <input className={styles.input} placeholder={tt('manage.influencerName', 'Name')} value={newReferral.name} onChange={e => setNewReferral(p => ({
                  ...p,
                  name: e.target.value
                }))} />
                    <input className={styles.input} placeholder={tt('manage.code', 'Code')} value={newReferral.code} onChange={e => setNewReferral(p => ({
                  ...p,
                  code: e.target.value.toUpperCase()
                }))} />
                    <input className={styles.input} type="url" placeholder={tt('manage.channel', 'Their channel (optional)')} value={newReferral.url} onChange={e => setNewReferral(p => ({
                  ...p,
                  url: e.target.value
                }))} />
                    <input className={styles.input} type="number" min={0} max={100} step="0.5" placeholder={tt('manage.commissionPlaceholder', 'Commission % (0 = tracking only)')} value={newReferral.commission_pct} onChange={e => setNewReferral(p => ({
                ...p,
                commission_pct: e.target.value
              }))} />
                    <UserPicker
                      value={newReferral.payee}
                      onChange={value => setNewReferral(p => ({ ...p, payee: value }))}
                      token={token}
                      allowEmail
                      placeholder={tt('manage.payeePlaceholder', 'Pay it to (email or @username)')}
                    />
                    <input className={styles.input} type="number" min={0} placeholder={tt('manage.allocationPlaceholder', 'Tickets held (0 = none)')} value={newReferral.allocation} onChange={e => setNewReferral(p => ({
                  ...p,
                  allocation: e.target.value
                }))} />
                    <button type="button" className={styles.addBtn} disabled={busy || !newReferral.name.trim() || !newReferral.code.trim()} onClick={addReferral}>
                      <FaPlus /> {tt('manage.addInfluencer', 'Add')}
                    </button>
                  </div>
                </section>}

              {/* ----------------------------------------------------- promos */}
              {tab === 'promos' && <section className={styles.card}>
                  <p className={styles.cardHint}>
                    {tt('manage.promoHint', 'The limit counts tickets, not uses, because one order can carry several. Credit a code to an influencer to see what their audience bought.')}
                  </p>

                  {promos.length === 0 ? <p className={styles.muted}>{tt('manage.noPromos', 'No promo codes yet.')}</p> : <div className={styles.rows}>
                      {promos.map(row => <div key={row.id} className={styles.row}>
                          <div className={styles.rowMain}>
                            <strong className={styles.rowName}>{row.code}</strong>
                            <span className={styles.code}>
                              {row.kind === 'percent' ? `${Number(row.value)}%` : `-${Number(row.value)}`}
                            </span>
                            {row.scope === 'shop' && <span className={styles.shopBadge}>
                                {row.vendor_name ? `${tt('manage.promoShop', 'Shop')} · ${row.vendor_name}` : tt('manage.promoShop', 'Shop')}
                              </span>}
                            {row.referral_name && <span className={styles.creditedTo}>
                                {tt('manage.creditedTo', 'credited to {name}').replace('{name}', row.referral_name)}
                              </span>}
                            {!row.is_active && <span className={styles.offBadge}>{tt('manage.switchedOff', 'Switched off')}</span>}
                          </div>
                          <div className={styles.rowStats}>
                            <span>
                              {tt('manage.used', 'Used')}:{' '}
                              <strong>{row.max_tickets ? `${row.used_tickets} / ${row.max_tickets}` : row.used_tickets}</strong>
                            </span>
                          </div>
                          <div className={styles.rowActions}>
                            <button type="button" className={styles.ghostBtn} disabled={busy} onClick={() => savePromo(row, {
                      is_active: !row.is_active
                    })}>
                              {row.is_active ? tt('manage.switchOff', 'Switch off') : tt('manage.switchOn', 'Switch on')}
                            </button>
                            <button type="button" className={styles.iconBtn} disabled={busy} onClick={() => removePromo(row)} aria-label={tt('manage.remove', 'Remove')}>
                              <FaTrash />
                            </button>
                          </div>
                        </div>)}
                    </div>}

                  {/* Where the code works. A shop code takes off what people
                      buy from the event's own shop, not the tickets. */}
                  <div className={styles.scopeRow} role="group" aria-label={tt('manage.promoScope', 'Where the code works')}>
                    {[['tickets', 'manage.promoScopeTickets', 'Tickets'], ['shop', 'manage.promoScopeShop', 'Shop']].map(([value, key, fallback]) => (
                      <button key={value} type="button" aria-pressed={newPromo.scope === value}
                              className={newPromo.scope === value ? styles.scopeChipOn : styles.scopeChip}
                              onClick={() => setNewPromo(p => ({ ...p, scope: value }))}>
                        {tt(key, fallback)}
                      </button>
                    ))}
                  </div>
                  <div className={styles.newRow}>
                    <input className={styles.input} placeholder={tt('manage.code', 'Code')} value={newPromo.code} onChange={e => setNewPromo(p => ({
                  ...p,
                  code: e.target.value.toUpperCase()
                }))} />
                    <select className={styles.input} value={newPromo.kind} onChange={e => setNewPromo(p => ({
                  ...p,
                  kind: e.target.value
                }))}>
                      <option value="percent">{tt('manage.percentOff', 'Percent off')}</option>
                      <option value="amount">{tt('manage.amountOff', 'Amount off')}</option>
                    </select>
                    <input className={styles.input} type="number" min={0} placeholder={tt('manage.value', 'Value')} value={newPromo.value} onChange={e => setNewPromo(p => ({
                  ...p,
                  value: e.target.value
                }))} />
                    <input className={styles.input} type="number" min={0} placeholder={newPromo.scope === 'shop' ? tt('manage.maxItems', 'Item limit (0 = none)') : tt('manage.maxTickets', 'Ticket limit (0 = none)')} value={newPromo.max_tickets} onChange={e => setNewPromo(p => ({
                  ...p,
                  max_tickets: e.target.value
                }))} />
                    {newPromo.scope !== 'shop' && <select className={styles.input} value={newPromo.referral_id} onChange={e => setNewPromo(p => ({
                  ...p,
                  referral_id: e.target.value
                }))}>
                      <option value="">{tt('manage.noCredit', 'Not credited to anybody')}</option>
                      {referrals.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
                    </select>}
                    <button type="button" className={styles.addBtn} disabled={busy || !newPromo.code.trim() || !newPromo.value} onClick={addPromo}>
                      <FaPlus /> {tt('manage.addPromo', 'Create')}
                    </button>
                  </div>
                </section>}

              {/* ------------------------------------------------------- team */}
              {/* Its own website and the code for somebody else's
                  (inbox 360). */}
              {tab === 'website' && <EventSitePanel
                eventRef={eventRef}
                token={token}
                showToast={setNotice}
              />}

              {/* Party games at the event (inbox 434, 439): the catalogue of
                  fifty, the organiser's own, who wants to play. */}
              {tab === 'games' && <EventGamesPanel
                eventRef={eventRef}
                token={token}
                showToast={setNotice}
              />}

              {tab === 'run-of-show' && <RunOfShowPanel
                kind="event"
                ownerRef={eventRef}
                token={token}
                showToast={setNotice}
              />}

              {/* Pitches for sale. Somebody who buys one gets a shop on
                  V-ENT straight away; inviting a trader directly is the other
                  door into the same room. */}
              {tab === 'vendors' && <section className={styles.card}>
                  <h3>{tt('console.tabVendors', 'Pitches and stalls')}</h3>
                  {/* The stalls first: who is trading and who is waiting for
                      a yes. "Approve each stall before it opens" had no
                      screen until 18 September 2026. */}
                  <StallsReviewPanel eventRef={eventRef} token={token} onNotice={setNotice} />
                  <VendorSlotsPanel eventRef={eventRef} token={token} onNotice={setNotice} />
                </section>}

              {tab === 'shop' && <EventShopPanel eventRef={eventRef} token={token} />}

              {tab === 'production' && <section className={styles.card}>
                {/* The studio: V-ENT's own graphics for an event, bound to the
                    programme and the door, each with a URL for a browser
                    source. The same panel the tournament console renders. */}
                <StudioPanel kind="event" ownerRef={eventRef} />
                <OverlaysPanel
                  kind="event"
                  ownerRef={eventRef}
                  token={token}
                  showToast={setNotice}
                />
              </section>}

              {/* The way into the tournament running inside this event, where
                  entrants, mixed squads and putting a team straight in live.
                  An event has ticket holders; it has no competitors of its
                  own. Without this an organiser looking for "add a team" on
                  the event console has nowhere to go. */}
              {tab === 'team' && (
                <EventTournamentsPanel eventRef={eventRef} token={token} canManage />
              )}
              {/* Whose name this event runs in.
                  CEO, 4 September 2026: "there is no way to add events to an
                  organization". The field has been on the model and accepted
                  by the edit endpoint since organisations were built, and no
                  screen ever sent it, so an event that belonged to one person
                  stayed that way and could be shared with nobody. */}
              {tab === 'team' && <section className={styles.card}>
                  <h3>
                    {tt('manage.orgTitle', 'Who runs this event')}
                  </h3>
                  {myOrgs.length === 0 ? <p className={styles.muted}>
                      {tt('manage.noOrgsYet', 'This event is yours. Once you belong to an organisation you can move it there, and everybody in that organisation who runs events will see it.')}
                    </p> : <>
                      <p className={styles.cardHint}>
                        {tt('manage.orgHint', 'An event in an organisation is run by everybody in it who handles events: they see it in their own list, work the door and read the numbers, with nothing to set up per person.')}
                      </p>
                      <div className={styles.newRow}>
                        <select className={styles.input}
                                value={eventOrg?.id || ''}
                                disabled={savingOrg}
                                onChange={e => saveOrganization(e.target.value)}>
                          <option value="">{tt('manage.orgNone', 'Just me')}</option>
                          {myOrgs.map(org => (
                            <option key={org.id} value={org.id}>{org.name}</option>
                          ))}
                        </select>
                      </div>
                    </>}
                </section>}

              {tab === 'team' && <section className={styles.card}>
                  {/* Only the organiser adds people; a manager sees the list.
                      CEO, 7 September 2026: people are added to an event
                      without an organisation; an organisation is for the
                      people who should see EVERY event without being added
                      to each. */}
                  {!canAddManagers ? <p className={styles.muted}>
                      {tt('manage.onlyOrganiserAdds', 'Only the organiser adds people to this event.')}
                    </p> : <p className={styles.cardHint}>
                      {tt('manage.teamHint', 'A manager can do everything here except delete the event or add more managers. Door staff can only check tickets in.')}
                    </p>}

                  {managers.length === 0 ? <p className={styles.muted}>{tt('manage.noManagers', 'Nobody else is helping run this yet.')}</p> : <div className={styles.rows}>
                      {managers.map(row => <div key={row.id} className={styles.row}>
                          <div className={styles.rowMain}>
                            <UserChip user={row} size={32}
                                      nameClassName={styles.rowName} />
                            <span className={styles.code}>
                              {row.role === 'door' ? tt('manage.roleDoor', 'Door staff') : tt('manage.roleManager', 'Manager')}
                            </span>
                          </div>
                          <div className={styles.rowActions}>
                            <button type="button" className={styles.iconBtn} disabled={busy} onClick={() => removeManager(row)} aria-label={tt('manage.remove', 'Remove')}>
                              <FaTrash />
                            </button>
                          </div>
                        </div>)}
                    </div>}

                  {canAddManagers && <PendingInvites invites={managerInvites} token={token} onChanged={() => load({ quiet: true })} />}

                  {canAddManagers && <div className={styles.newRow}>
                      {/* Picked from the platform, with their picture. Door
                          staff typed one letter wrong is somebody who cannot
                          open the scanner on the morning of the show. */}
                      <UserPicker
                        value={newManager.username}
                        onChange={value => setNewManager(p => ({ ...p, username: value }))}
                        token={token}
                        allowEmail
                        placeholder={tt('picker.findSomeoneOrEmail', 'A name, a handle or an email address')}
                      />
                      <select className={styles.input} value={newManager.role} onChange={e => setNewManager(p => ({
                  ...p,
                  role: e.target.value
                }))}>
                        <option value="manager">{tt('manage.roleManager', 'Manager')}</option>
                        <option value="door">{tt('manage.roleDoor', 'Door staff')}</option>
                      </select>
                      <button type="button" className={styles.addBtn} disabled={busy || !newManager.username.trim()} onClick={addManager}>
                        <FaPlus /> {tt('manage.addManager', 'Add')}
                      </button>
                    </div>}
                </section>}
            </>}
        </div>
      </main>
      <BottomMenu />
    </div>;
};
const ManageEventPage = () => <Suspense fallback={<div style={{
  minHeight: '100vh',
  backgroundColor: '#131316'
}} />}>
    <ManageEventContent />
  </Suspense>;
// The old `?id=` address. It renders nothing itself any more: it resolves the
// record, learns its name, and replaces itself with the named address. The
// component above is still the one implementation - `/events/[slug]/manage` imports it.
//
// Kept rather than deleted because this address has been shared and
// bookmarked, and the slug rule says every address a thing has ever had keeps
// working. See src/components/legacy-id-route/LegacyIdRoute.js.
const ManageEventPageLegacy = () => (
  <Suspense fallback={<div style={{ minHeight: '100vh', backgroundColor: '#131316' }} />}>
    <LegacyIdRoute
      resolve={async id => {
        const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/event/view-event/${id}/`);
      const body = await res.json().catch(() => null);
      // See the tournament note below: an event nests under `data.event`.
      return body?.data?.event?.slug || body?.data?.slug || null;
      }}
      to={slug => `/events/${encodeURIComponent(slug)}/manage`}
      fallback="/events/my-events"
    />
  </Suspense>
);

export default ManageEventPageLegacy;
