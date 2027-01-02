'use client';

import { withLocalDatesAsISO, formatNumber } from '@/lib/datetime';
import { usePrice } from '@/lib/money';
import RateSource from '@/components/rate-source/RateSource';
import { eventCurrency, formatPrice, isForeign, tierIsFree } from '@/lib/eventMoney';
import { useLanguage } from '@/i18n/LanguageProvider';
import { apiMessage } from '@/lib/apiMessage';
import ErrorState from '@/components/error-state/ErrorState';
import { mediaUrl } from '@/lib/mediaUrl';
import { recordArrival, refFor } from '@/lib/referral';
import { track } from '@/lib/track';
import { useState, useEffect, useCallback, useRef, Suspense, useMemo } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import AdminBar, { adminSaveResult } from '@/components/admin-bar/AdminBar';
import PayShortfall from '@/components/pay/PayShortfall';
import EventSchedule from '@/components/event-schedule/EventSchedule';
import EventWaitlist from '@/components/event-schedule/EventWaitlist';
import GuestCheckout from '@/components/guest-checkout/GuestCheckout';
import CheckoutGames, { GamesJoinedNote, recallPicks, rememberPicks } from '@/components/party-games/CheckoutGames';
import ResumeCard from '@/components/registration-draft/ResumeCard';
import { useMyDrafts } from '@/lib/registrationDraft';
import ShareCard from '@/components/share/ShareCard';
import { useCheckoutFields, CheckoutFieldList, missingRequired, quantityCeiling }
  from '@/components/checkout-fields/CheckoutFields';
import Link from 'next/link';
import Image from '@/components/media-image/MediaImage';
import { IoCalendarOutline, IoGlobeOutline, IoLocationOutline, IoTicketOutline } from 'react-icons/io5';
import { eventAsks } from '@/lib/eventAsks';
import { FaUsers, FaCheckCircle, FaCrown, FaStore, FaTrophy } from 'react-icons/fa';
import { MdOutlineClose } from 'react-icons/md';
import { FiExternalLink } from 'react-icons/fi';
import { BsTwitter, BsInstagram, BsYoutube, BsFacebook, BsTwitch } from 'react-icons/bs';

// The Connect row and the sponsor chips were hardcoded: five links pointing at
// "#" and four invented sponsor names on every event, whoever ran it. Both now
// come from the event itself and disappear when the organizer has not set them.
const SOCIAL_ICONS = {
  twitter: BsTwitter,
  x: BsTwitter,
  instagram: BsInstagram,
  youtube: BsYoutube,
  facebook: BsFacebook,
  twitch: BsTwitch
};
import Sidebar from '@/components/sidebar/Sidebar';
import Header from '@/components/header/Header';
import MobileHeader from '@/components/mobile-header/MobileHeader';
import BottomMenu from '@/components/bottom-menu/BottomMenu';
import { normalizeEvent, findEventInList } from '@/components/events/normalizeEvents';
import styles from './view-event.module.css';
import PollAnswer from '@/components/view-event/poll/PollAnswer';
import dynamic from 'next/dynamic';
// Leaflet touches `window` on import, so the map is loaded in the browser
// only. The fallback is the page's own surface at the map's height, so the
// section does not jump when it arrives.
const VenueMap = dynamic(
  () => import('@/components/view-event/venue-map/VenueMap'),
  { ssr: false, loading: () => <div style={{ height: 300, borderRadius: 14, backgroundColor: '#212225' }} /> },
);
import { useT } from '@/i18n/LanguageProvider';
import { useTx } from '@/i18n/LanguageProvider';
import { appLocale } from '@/lib/appLocale';
import UserChip from '@/components/user-chip/UserChip';
import LegacyIdRoute from '@/components/legacy-id-route/LegacyIdRoute';
import TradeHere from '@/components/vendor-slots/TradeHere';
import { slotsText } from '@/lib/slots';
import GoingTogether from '@/components/going-together/GoingTogether';
import EventGames from '@/components/party-games/EventGames';
import { eventTypeLabel } from '@/lib/labels';
import { plural } from '@/lib/plural';
import { prizeText } from '@/lib/prize';
import BackLink from '@/components/back-link/BackLink';
import ReviewsSection from '@/components/reviews/ReviewsSection';
import RatingLine from '@/components/reviews/RatingLine';
import { keepRating } from '@/lib/reviews';
import BuyBox, { Lead, MainButton, Promises } from '@/components/ladder/Ladder';
import BuyBar from '@/components/ladder/BuyBar';
import ladder from '@/components/ladder/ladder.module.css';
import PinInput from '@/components/pin-input/PinInput';
import { eventPromises } from '@/lib/promises';
import { cheapestTier, eventGets } from '@/lib/whatYouGet';
import { coinsToNgn, formatNgn } from '@/lib/currency';
import { markScrimDown, isScrimClick } from '@/lib/scrim';
const TABS = [{
  id: 'overview',
  label: 'Overview'
}, {
  id: 'tickets',
  label: 'Tickets'
}, {
  // Only offered when the organiser has actually published a programme. The
  // version of this tab that was removed drew an invented two-day schedule on
  // every event on the platform, which is worse than no tab: no tab says
  // nothing has been published, an invented one says the organiser published
  // THIS.
  id: 'schedule',
  label: 'Schedule',
  needsProgramme: true
}, {
  // The Schedule tab is hidden until it is real.
  //
  // It was drawn by SCHEDULE_BLUEPRINT below: a function that invents a two day
  // programme from the event's start date, so EVERY event on the platform
  // showed the same "Doors open + stalls open", "Cosplay parade" and
  // "After-party + DJ set" whoever ran it and whatever it was about.
  //
  // That is worse than no tab. No tab says nothing has been published; an
  // invented one says the organiser published THIS, and somebody turns up at
  // 8pm for a DJ set that was never going to happen. The EventSession model
  // exists now; this comes back when the organiser can fill it in.
  id: 'vendors',
  label: 'Stalls',
  // Stalls are places at a venue (inbox 588): not on an online event.
  asks: 'vendors'
}, {
  id: 'tournaments',
  label: 'Tournaments'
}, {
  // Party games the organiser runs at the event (inbox 434). Public to read;
  // playing takes a ticket.
  id: 'games',
  label: 'Games',
  key: 'games.tab'
}, {
  // Inbox 305: ticket holders show they are going, share where they leave
  // from, and ping people to meet up. The rules are the server's.
  id: 'together',
  label: 'Going together',
  key: 'together.title',
  // Travelling to a venue together: not on an online event (inbox 588).
  asks: 'goingTogether'
}
// The Map tab draws VENUE_BOOTHS, a fixed floor plan with a main stage, a food
// court and a VIP lounge. It is the same plan for every event, and no event
// has ever supplied one, so it was showing attendees a layout of a venue that
// does not exist. Restore this tab when events can carry a real floor plan.
];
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
const formatDate = iso => {
  if (!iso) return '-';
  return new Date(iso).toLocaleDateString(appLocale(), {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  });
};

// Ticket tiers come from GET /event/<id>/ticket-types/. This used to fall back
// to three invented tiers (GA 2,500 / VIP 10,000 / Backstage 25,000) whenever
// the event had none, so every event appeared to sell tickets it did not have.
const normaliseTier = t => {
  const name = t.name || 'General';
  const tier = /vip/i.test(name) ? 'vip' : /backstage/i.test(name) ? 'backstage' : 'general';
  return {
    id: t.id,
    name,
    tier,
    // What one ticket costs NOW: the list price until an early bird ends,
    // then the standard price. The checkout quotes the same function.
    price: Number(t.price_now_vc ?? t.price_vc ?? t.price ?? 0),
    list_price: Number(t.price_vc ?? t.price ?? 0),
    // In the currency the event is priced in (inbox 642): what a buyer of a
    // GBP event pays, exactly. For a naira event it is the naira price.
    currency: t.currency || 'NGN',
    price_local: Number(t.price_now_local ?? t.price_local ?? 0),
    is_free: tierIsFree(t),
    group_price_local: t.group_price == null ? null : Number(t.group_price),
    early_bird_price_local: t.early_bird_price == null ? null : Number(t.early_bird_price),
    early_bird_ended: !!t.early_bird_ended,
    // VENT COINS
    price_ngn: Number(t.price_ngn ?? 0),
    available: Number(t.remaining ?? 0),
    // The tier's own per-address limit, so the quantity box stops where
    // the server will (walk, 18 September 2026).
    max_tickets_per_email: t.max_tickets_per_email == null ? null : Number(t.max_tickets_per_email),
    sold_out: !!t.sold_out,
    perks: Array.isArray(t.perks) ? t.perks : [],
    // Which day this ticket is for. Without it a multi-day event shows two
    // cards reading "Day 1" and "Day 2" and nothing that says which dates
    // those are, so somebody buys the wrong one and finds out at the gate.
    day: t.day || null,
    day_label: t.day_label || '',
    // What moves the price. The organiser has been able to set all three since
    // the tier model was written and no buyer screen read any of them, so a
    // group rate was charged without ever being offered.
    group_min: Number(t.group_min || 0),
    group_price: t.group_price_vc == null ? null : Number(t.group_price_vc),
    early_bird_quantity: Number(t.early_bird_quantity || 0),
    early_bird_price: t.early_bird_price_vc == null ? null : Number(t.early_bird_price_vc),
    sold: Number(t.sold || 0),
    is_hidden: !!t.is_hidden
  };
};
const VENUE_BOOTHS = [{
  id: 'b1',
  name: 'Main Stage',
  x: 50,
  y: 18,
  w: 40,
  h: 12,
  type: 'stage'
}, {
  id: 'b2',
  name: 'Esports Arena',
  x: 8,
  y: 38,
  w: 30,
  h: 18,
  type: 'esports'
}, {
  id: 'b3',
  name: 'Stall row A',
  x: 45,
  y: 38,
  w: 22,
  h: 8,
  type: 'vendor'
}, {
  id: 'b4',
  name: 'Stall row B',
  x: 70,
  y: 38,
  w: 22,
  h: 8,
  type: 'vendor'
}, {
  id: 'b5',
  name: 'Food Court',
  x: 8,
  y: 62,
  w: 26,
  h: 12,
  type: 'food'
}, {
  id: 'b6',
  name: 'Cosplay Studio',
  x: 40,
  y: 62,
  w: 20,
  h: 12,
  type: 'studio'
}, {
  id: 'b7',
  name: 'VIP Lounge',
  x: 65,
  y: 62,
  w: 27,
  h: 12,
  type: 'vip'
}, {
  id: 'b8',
  name: 'Entry / Check-in',
  x: 38,
  y: 82,
  w: 24,
  h: 8,
  type: 'entry'
}];

// Live means "started and not finished". Without the end date every past event
// claimed to be live forever.
const useCountdown = (target, endTarget) => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  if (!target) return null;
  const diff = new Date(target).getTime() - now;
  const endMs = endTarget ? new Date(endTarget).getTime() : null;
  if (diff <= 0) {
    const ended = endMs != null && now > endMs;
    return {
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      live: !ended,
      ended
    };
  }
  return {
    days: Math.floor(diff / (1000 * 60 * 60 * 24)),
    hours: Math.floor(diff / (1000 * 60 * 60) % 24),
    minutes: Math.floor(diff / (1000 * 60) % 60),
    seconds: Math.floor(diff / 1000 % 60),
    live: false
  };
};
export const ViewEventContent = ({
  slug
}) => {
  const tx = useTx();
  const tt = useT();
  const price = usePrice();
  const {
    language
  } = useLanguage();
  const router = useRouter();
  const searchParams = useSearchParams();
  // `/events/anime-night-lagos` passes the slug; `?id=` still resolves.
  const id = slug || searchParams.get('id');

  // Somebody arriving through an influencer's link. Counted once when the page
  // opens, and the code is remembered so that a purchase several screens later
  // still credits the person who sent them. `?ref=` is read here rather than in
  // the checkout, because most people who arrive never reach a checkout and the
  // organiser needs to know that too.
  useEffect(() => {
    if (!id) return;
    recordArrival(id, process.env.NEXT_PUBLIC_API_URL);
    // Everybody who opened the page, not only the ones who arrived through
    // somebody's link. Most people who open an event never reach a checkout,
    // and the organiser needs that number more than any other.
    track(id, 'page_open', { fromEffect: true });
  }, [id]);
  const tabParam = searchParams.get('tab');
  const {
    data: session,
    status: sessionStatus
  } = useSession();
  const [event, setEvent] = useState(null);
  const [fee, setFee] = useState({ bearer: 'organiser', pct: 0, flat: 0 });
  const [linkedTournaments, setLinkedTournaments] = useState([]);
  const [tournamentsLoading, setTournamentsLoading] = useState(true);
  const [linkable, setLinkable] = useState([]);
  const [linkableLoading, setLinkableLoading] = useState(false);
  const [linkPanelOpen, setLinkPanelOpen] = useState(false);
  const [linkBusyId, setLinkBusyId] = useState(null);
  const [linkError, setLinkError] = useState('');
  const [vendors, setVendors] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  // `error` is "this event does not exist"; `loadError` is "the request did not
  // come back". A server that is down is not an event that was deleted.
  const [loadError, setLoadError] = useState(null);
  const [activeTab, setActiveTab] = useState(tabParam || 'overview');

  // Where the tabs live, so a button that opens one can put it under the
  // reader's eyes. "Get tickets" sits in the hero and only switched the tab,
  // which is several screens further down - so pressing it looked like it did
  // nothing at all. The CEO reported it as exactly that.
  const tabsRef = useRef(null);
  // Only a press should move the page. Landing on ?tab=tickets from a link, or
  // the tab syncing itself to the URL, must not yank somebody who is reading.
  const scrollWanted = useRef(false);
  const openTab = id => {
    scrollWanted.current = true;
    setActiveTab(id);
  };

  // Whether the organiser has published a programme. The Schedule tab appears
  // only when they have, so an empty tab never shows.
  //
  // Asked on page load rather than by the tab's own component: that component
  // only mounts once the tab is open, and a tab that has to be opened before it
  // will appear can never be opened.
  const [hasProgramme, setHasProgramme] = useState(false);
  // What the organiser has said, and what they are asking. Both are public: a
  // reader deciding whether to buy benefits from seeing that the doors moved
  // twice, and a poll with the count hidden gives nothing away.
  const [announcements, setAnnouncements] = useState([]);
  const [polls, setPolls] = useState([]);
  // The ticket code a signed-out reader answers a poll with. Kept in the page
  // rather than asked per poll, because somebody with a ticket has one code and
  // typing it once is the whole interaction.
  const [pollCode, setPollCode] = useState('');
  const [pollBusy, setPollBusy] = useState(null);
  // Whether THIS reader holds a ticket, as the server sees it. Being signed in
  // is not the same thing: an account with no ticket, and somebody who bought
  // as a guest under another address, both reach this page.
  const [canAnswerPolls, setCanAnswerPolls] = useState(false);
  // Which tier a signed-out visitor is buying, if any.
  const [guestTier, setGuestTier] = useState(null);
  const [tierRefresh, setTierRefresh] = useState(0);

  // Announcements and polls, loaded on the page rather than by a tab's own
  // component, for the same reason the programme is: a section that only
  // appears once its data arrives cannot fetch that data from inside itself.
  const loadTalk = useCallback(async () => {
    if (!id) return;
    const url = `${process.env.NEXT_PUBLIC_API_URL}/event/${id}`;
    const query = pollCode.trim()
      ? `?ticket_code=${encodeURIComponent(pollCode.trim().toUpperCase())}`
      : '';
    // The token when there is one. Without it the server sees an anonymous
    // reader, so a signed-in ticket holder is told to answer a poll they have
    // already answered, and the organiser cannot see their own counts.
    const auth = session?.user?.sessionToken
      ? { Authorization: `Bearer ${session.user.sessionToken}` }
      : {};
    try {
      const [a, p] = await Promise.all([
        fetch(`${url}/announcements/`).then(r => r.json()).catch(() => ({})),
        fetch(`${url}/polls/${query}`, { headers: auth })
          .then(r => r.json()).catch(() => ({})),
      ]);
      setAnnouncements(a?.data?.announcements || []);
      setPolls(p?.data?.polls || []);
      setCanAnswerPolls(Boolean(p?.data?.can_answer));
    } catch {
      // A public page must not break because an optional section did not load.
      setAnnouncements([]);
      setPolls([]);
      setCanAnswerPolls(false);
    }
  }, [id, pollCode, session?.user?.sessionToken]);

  useEffect(() => { loadTalk(); }, [loadTalk]);

  // `answer` is whatever that kind of question needs: `{option_id}` for pick
  // one, `{option_ids}` for pick several and for a ranking, `{number}` for a
  // scale, `{text}` for the two written kinds. The server validates it; this
  // only has to pass it along.
  const answerPoll = async (poll, answer) => {
    const code = pollCode.trim().toUpperCase();
    setPollBusy(poll.id);
    try {
      await fetch(
        `${process.env.NEXT_PUBLIC_API_URL}/event/${id}/polls/${poll.id}/vote/`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(session?.user?.sessionToken
              ? { Authorization: `Bearer ${session.user.sessionToken}` }
              : {}),
          },
          body: JSON.stringify({ ...answer, ...(code ? { ticket_code: code } : {}) }),
        });
      await loadTalk();
    } finally {
      setPollBusy(null);
    }
  };

  useEffect(() => {
    if (!id) return undefined;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(
          `${process.env.NEXT_PUBLIC_API_URL}/event/${id}/sessions/`);
        const body = await res.json().catch(() => ({}));
        if (!cancelled && res.ok && body.status === 'success') {
          setHasProgramme(Boolean(body.data?.published));
        }
      } catch {
        // No programme is the normal case, and a failed probe reads the same
        // way: the tab simply does not appear.
      }
    })();
    return () => { cancelled = true; };
  }, [id]);
  const [walletBalance, setWalletBalance] = useState(null);

  // Ticket tiers (real, from the ticketing endpoint)
  const [tiers, setTiers] = useState([]);
  const [tiersLoading, setTiersLoading] = useState(true);
  // The body of a list that did not come back. A failed request used to clear
  // the tiers and draw the same empty grid as an event with nothing on sale,
  // so a dropped connection read as "no tickets" and the buyer left.
  const [tiersError, setTiersError] = useState(null);
  // A presale code. It is held here rather than in the panel because the LIST
  // is what it changes: a hidden tier does not appear until somebody types it.
  const [codeDraft, setCodeDraft] = useState('');
  const [unlockCode, setUnlockCode] = useState('');
  const [unlocked, setUnlocked] = useState(null);
  const [hiddenTypes, setHiddenTypes] = useState(0);
  // What this purchase costs, answered by the server. The panel used to work
  // it out as price times quantity, which is not the question the checkout
  // answers once a group rate or an early bird price is set.
  const [quote, setQuote] = useState(null);
  const [quoteError, setQuoteError] = useState(false);
  // A promo code, typed in the modal and quoted live. The organiser's
  // promo tab had no door on the buying side at all until 18 September
  // 2026: no checkout took a code.
  const [promoCode, setPromoCode] = useState('');
  const [buyPin, setBuyPin] = useState('');

  // Buy flow modal state
  const [buyOpen, setBuyOpen] = useState(false);
  const [buyStep, setBuyStep] = useState(1);
  const [buyTier, setBuyTier] = useState(null);
  // The organiser's questions. A signed-in buyer answers the same list a guest
  // does, drawn by the same component, because the questions belong to the
  // event and not to the way somebody happened to arrive at it.
  const { fields: askFields, perOrder: askPerOrder, perTicket: askPerTicket,
          maxPerEmail: askMaxPerEmail } =
    useCheckoutFields(id);
  const [buyAnswers, setBuyAnswers] = useState({});
  // Registrations for this event's tournaments left part done (inbox 436),
  // offered on the Tournaments tab where somebody comes back in.
  const { drafts: myDrafts, forget: forgetDraft } = useMyDrafts(session?.user?.sessionToken);
  // Party games ticked in checkout (inbox 434, G2). Kept across a card trip
  // for coins, so coming back to buy does not ask again.
  const [buyGames, setBuyGames] = useState([]);
  const [buyPeople, setBuyPeople] = useState([{ answers: {} }]);
  const [buyQty, setBuyQty] = useState(1);
  const [buyError, setBuyError] = useState('');
  const [buyLoading, setBuyLoading] = useState(false);
  const [buyResult, setBuyResult] = useState(null);
  const eventSponsors = Array.isArray(event?.sponsors) ? event.sponsors : [];
  // The API separates them, because the page shows two headings and should not
  // have to filter a mixed list itself.
  const eventPartners = Array.isArray(event?.partners) ? event.partners : [];
  // The names beside the icons (Apple review P061-5): a lone bird was a guess.
  const SOCIAL_NAMES = { twitter: 'X', x: 'X', instagram: 'Instagram', youtube: 'YouTube', facebook: 'Facebook', tiktok: 'TikTok', twitch: 'Twitch', discord: 'Discord', kick: 'Kick' };
  const eventSocials = Object.entries(event?.social_links || {}).filter(([platform, url]) => url && SOCIAL_ICONS[String(platform).toLowerCase()]).map(([platform, url]) => ({
    platform,
    url,
    Icon: SOCIAL_ICONS[String(platform).toLowerCase()]
  }));
  const authHeaders = useCallback(() => ({
    Authorization: `Bearer ${session?.user?.sessionToken || ''}`,
    'Content-Type': 'application/json'
  }), [session?.user?.sessionToken]);

  // Fetch event. Gated on the session having settled: without this the effect
  // runs once tokenless on mount and again when NextAuth resolves, doubling every
  // request on the page (measured: view-event, vendors and the events list were
  // each fetched four times per load).
  // sessionStatus is a dependency, not just a guard. Without it, a
  // signed-out visitor gets: first run while the session is still
  // resolving, return early; session resolves to no token, so
  // authHeaders keeps the same identity and this never runs again.
  // The page then sits on "Loading event..." for ever. It only looked
  // fine because whether the session resolves before the first effect
  // is a race, and signed-in visitors change authHeaders anyway.
  const fetchEvent = useCallback(async () => {
    if (!id) {
      setError(tt("msg.eventIdMissing", "Event ID missing"));
      setLoading(false);
      return;
    }
    if (sessionStatus === 'loading') return;
    setLoading(true);
    setError(null);
    setLoadError(null);
    try {
      // Primary: dedicated single-event endpoint. A 404 here means the event
      // does not exist; anything else that is not ok is a failure to report.
      let found = null;
      let failed = null;
      try {
        const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/event/view-event/${id}/`, {
          headers: authHeaders()
        });
        if (res.ok) {
          const data = await res.json();
          // Renamed since this link was shared. Swap the address for the
          // current one; the page reloads against it.
          if (data.status === 'moved' && data.data?.url) {
            router.replace(data.data.url);
            return;
          }
          if (data.status === 'success') {
            found = normalizeEvent(data.data.event || data.data);
          }
        } else if (res.status !== 404) {
          failed = await res.json().catch(() => ({}));
        }
      } catch (err) {
        failed = err;
      }

      // Fallback: locate the event inside `get-all-events`. Also covers the
      // thin real field shape.
      if (!found) {
        const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/event/get-all-events/`, {
          headers: authHeaders()
        });
        if (res.ok) {
          const data = await res.json();
          if (data.status === 'success') {
            found = findEventInList(data.data, id);
          }
        } else {
          failed = failed || await res.json().catch(() => ({}));
        }
      }
      if (found) setEvent(found);
      else if (failed) setLoadError(apiMessage(tt, failed, 'events.eventLoadFailed', 'This event did not load.'));
      else setError(tt("msg.thisEventDoesnTExist", "This event doesn\u2019t exist or is no longer available."));
    } catch (err) {
      setLoadError(apiMessage(tt, err, 'events.eventLoadFailed', 'This event did not load.'));
    } finally {
      setLoading(false);
    }
  }, [id, authHeaders, sessionStatus, router, tt]);
  useEffect(() => { fetchEvent(); }, [fetchEvent]);

  // Fetch wallet balance for ticket flow
  // Named, because a card payment inside the buy panel has to be able to ask
  // again once the coins land rather than waiting for a reload.
  const loadWallet = useCallback(async () => {
    if (!session?.user?.sessionToken) return;
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/auth/wallet/balance/`, {
        headers: authHeaders()
      });
      const data = await res.json();
      if (data.status === 'success') {
        setWalletBalance(Number(data.data.balance || 0));
      }
    } catch (err) {
      console.error('Balance fetch error:', err);
    }
  }, [session?.user?.sessionToken, authHeaders]);

  useEffect(() => { loadWallet(); }, [loadWallet]);

  // Fetch vendors (same session gate as above)
  useEffect(() => {
    if (!id || sessionStatus === 'loading') return;
    const fetchVendors = async () => {
      try {
        const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/event/${id}/vendors/`, {
          headers: authHeaders()
        });
        const data = await res.json();
        if (data.status === 'success') {
          setVendors(data.data.vendors || []);
        }
      } catch (err) {
        console.error('Vendors fetch error:', err);
      }
    };
    fetchVendors();
  }, [id, authHeaders, sessionStatus]);

  // Linked tournaments. The list carries per-viewer flags (does your ticket cover
  // entry, are you the organizer), so it has to wait for the session to resolve
  // or every flag comes back false.
  const loadTournaments = useCallback(async () => {
    if (!id) return;
    setTournamentsLoading(true);
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/event/${id}/tournaments/`, {
        headers: authHeaders()
      });
      const data = await res.json();
      setLinkedTournaments(data.status === 'success' ? data.data.tournaments || [] : []);
    } catch (err) {
      console.error('Linked tournaments fetch error:', err);
      setLinkedTournaments([]);
    } finally {
      setTournamentsLoading(false);
    }
  }, [id, authHeaders]);
  useEffect(() => {
    if (sessionStatus === 'loading') return;
    loadTournaments();
  }, [sessionStatus, loadTournaments]);

  // Whether this reader already holds a ticket here (inbox 723): the page
  // then says so, and buying another is the quiet press. Nothing is decided
  // while the session is loading or for a stranger.
  const [holdsTicket, setHoldsTicket] = useState(false);
  useEffect(() => {
    if (sessionStatus !== 'authenticated' || !event?.event_id) { setHoldsTicket(false); return undefined; }
    let gone = false;
    fetch(`${process.env.NEXT_PUBLIC_API_URL}/event/my-tickets/`, { headers: authHeaders() })
      .then(r => r.json())
      .then(body => {
        if (gone) return;
        setHoldsTicket((body?.data?.tickets || []).some(t => ['valid', 'checked_in'].includes(t.status)
          && String(t.event?.event_id) === String(event.event_id)));
      })
      .catch(() => { if (!gone) setHoldsTicket(false); });
    return () => { gone = true; };
  }, [sessionStatus, event?.event_id, authHeaders, tierRefresh]);

  // Organizer only: the tournaments this organizer can still attach.
  const loadLinkable = useCallback(async () => {
    if (!id) return;
    setLinkableLoading(true);
    setLinkError('');
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/event/${id}/linkable-tournaments/`, {
        headers: authHeaders()
      });
      const data = await res.json();
      if (data.status === 'success') setLinkable(data.data.tournaments || []);else {
        setLinkable([]);
        setLinkError(apiMessage(tt, data, "api.couldNotLoadYourTournaments", "Could not load your tournaments."));
      }
    } catch (err) {
      setLinkable([]);
      setLinkError(tt('msg.networkError', 'Network error'));
    } finally {
      setLinkableLoading(false);
    }
  }, [id, authHeaders, tt]);
  const openLinkPanel = () => {
    setLinkPanelOpen(true);
    loadLinkable();
  };
  const linkTournament = async tournamentId => {
    setLinkBusyId(tournamentId);
    setLinkError('');
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/event/${id}/link-tournament/`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          tournament_id: tournamentId,
          shared_ticketing: false
        })
      });
      const data = await res.json();
      if (data.status === 'success') {
        await loadTournaments();
        await loadLinkable();
      } else {
        setLinkError(apiMessage(tt, data, "api.couldNotLinkThatTournament", "Could not link that tournament."));
      }
    } catch (err) {
      setLinkError(tt('msg.linkFailed', 'Network error while linking.'));
    } finally {
      setLinkBusyId(null);
    }
  };
  const unlinkTournament = async tournamentId => {
    setLinkBusyId(tournamentId);
    setLinkError('');
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/event/${id}/unlink-tournament/`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          tournament_id: tournamentId
        })
      });
      const data = await res.json();
      if (data.status === 'success') {
        await loadTournaments();
        if (linkPanelOpen) await loadLinkable();
      } else {
        setLinkError(apiMessage(tt, data, "api.couldNotUnlinkThatTournament", "Could not unlink that tournament."));
      }
    } catch (err) {
      setLinkError(tt('msg.unlinkFailed', 'Network error while unlinking.'));
    } finally {
      setLinkBusyId(null);
    }
  };
  const setSharedTicketing = async (tournamentId, next) => {
    setLinkBusyId(tournamentId);
    setLinkError('');
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/event/${id}/tournament/${tournamentId}/ticketing/`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          shared_ticketing: next
        })
      });
      const data = await res.json();
      if (data.status === 'success') await loadTournaments();else setLinkError(apiMessage(tt, data, "api.couldNotChangeSharedTicketing", "Could not change shared ticketing."));
    } catch (err) {
      setLinkError(tt('msg.sharedTicketingFailed', 'Network error while changing shared ticketing.'));
    } finally {
      setLinkBusyId(null);
    }
  };

  // Sync tab to URL
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (activeTab && activeTab !== 'overview') params.set('tab', activeTab);else params.delete('tab');
    // A ticket type chosen from an embed belongs to the Tickets tab; carried
    // to another tab it reopened that checkout on a reload (walk, 13 October).
    if (activeTab !== 'tickets') params.delete('tier');
    // Keep whatever address the page was opened on. Rewriting to
    // /events/view-event?tab=... threw the event away when the page had been
    // reached by name, because the slug lives in the path there and not in the
    // query - so every tab on /events/<name> landed on "Event ID missing".
    params.delete('id');
    const qs = params.toString();
    router.replace(qs ? `/events/${id}?${qs}` : `/events/${id}`, {
      scroll: false
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab]);
  const countdown = useCountdown(event?.start_date, event?.end_date);
  // Cancelled by an admin. The payload says it twice (status and the flag)
  // so a stale card shape still reads right.
  const cancelled = event?.status === 'cancelled' || event?.is_active === false;
  const tickets = useMemo(() => tiers.map(normaliseTier), [tiers]);

  // After the commit, and again as the panel fills.
  //
  // One attempt is not enough, and the reason is worth writing down. The ticket
  // panel fetches its tiers, so at the moment the tab changes it is a spinner:
  // the page is barely taller than the window and there is nothing to scroll.
  // A single `scrollIntoView` there does nothing at all, which is precisely
  // what pressing the button looked like. The intent is held until the strip
  // has actually reached the top, or until the page admits it cannot scroll
  // any further - and it is dropped after a moment either way, so a slow
  // request cannot move the page under somebody who has started reading.
  useEffect(() => {
    if (!scrollWanted.current) return undefined;

    let stop = false;
    const settle = () => {
      if (stop || !scrollWanted.current) return;
      const strip = tabsRef.current;
      if (!strip) return;
      const top = strip.getBoundingClientRect().top;
      const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
      const atEnd = window.scrollY >= maxScroll - 2;
      // Close enough to the top, or the page has no more to give.
      if (top <= 96 || atEnd) {
        scrollWanted.current = false;
        return;
      }
      // `behavior: 'smooth'` is silently swallowed on this page - measured:
      // an instant scroll moves to the maximum, a smooth one leaves scrollY at
      // zero. Depending on it would have shipped a button that does nothing
      // again, which is the bug being fixed. Instant is also what somebody
      // pressing "Get tickets" wants: to be there, not to watch a journey. It
      // needs no reduced-motion branch for the same reason.
      strip.scrollIntoView({ block: 'start', behavior: 'auto' });
    };

    settle();
    const timers = [180, 420, 800, 1400].map(ms => window.setTimeout(settle, ms));
    // Give up rather than pull the page around later.
    const giveUp = window.setTimeout(() => { scrollWanted.current = false; }, 2000);
    return () => {
      stop = true;
      timers.forEach(window.clearTimeout);
      window.clearTimeout(giveUp);
    };
  }, [activeTab, tiersLoading, tiers.length]);

  // Which tabs people actually walk to. `page_open` says they arrived;
  // `ticket_open` says they went looking for a price, which is a different
  // person, and the gap between the two is the first place an event leaks.
  useEffect(() => {
    if (!id) return;
    if (activeTab === 'tickets') track(id, 'ticket_open', { fromEffect: true });
    if (activeTab === 'vendors') track(id, 'vendor_open', { fromEffect: true });
  }, [id, activeTab]);

  // Only the organizer gets the door list (the endpoint enforces it too).
  const isOrganizer = useMemo(() => {
    const me = session?.user;
    if (!me || !event?.organizer) return false;
    return String(event.organizer.user_id ?? event.organizer.id ?? '') === String(me.id ?? '') || event.organizer.username && event.organizer.username === me.username;
  }, [session?.user, event?.organizer]);

  // What the server says this viewer may do here (inbox 692, 11 December 2026,
  // the event twin of 685): a named manager, the organisation's events people
  // and door staff never matched the creator check above, so the page offered
  // them no way in but a pasted link. Asked once signed in; nothing is decided
  // while the session is loading or for a stranger.
  const [eventAccess, setEventAccess] = useState(null);
  useEffect(() => {
    if (sessionStatus !== 'authenticated' || !id) { setEventAccess(null); return undefined; }
    let gone = false;
    fetch(`${process.env.NEXT_PUBLIC_API_URL}/event/${id}/access/`, { headers: authHeaders() })
      .then(r => r.json())
      .then(body => { if (!gone) setEventAccess(body?.status === 'success' ? body.data : null); })
      .catch(() => { if (!gone) setEventAccess(null); });
    return () => { gone = true; };
  }, [sessionStatus, id, authHeaders]);
  // Runs the event: the creator, a named manager, the organisation's events
  // people, or an admin through the override. Every organiser control on this
  // page asks this, because the API behind each one asks may_run_event.
  const mayRun = isOrganizer || eventAccess?.may_run === true;
  // A helper's part, named the way My events names it. Door staff check
  // tickets in and nothing else, so they get the door and the scanner only.
  const helperRole = !isOrganizer && mayRun && (eventAccess?.role === 'manager' || eventAccess?.role === 'org');
  const doorOnly = !mayRun && eventAccess?.may_work_the_door === true;
  // Three separate places to go, so they are three rows rather than three
  // inline links running into each other on one line, which is what they were.
  // One list for the organiser and for everybody who runs the event with them.
  const ownerLinkList = <div className={styles.ownerLinks}>
      {/* Editing your own event. The endpoint existed with nothing calling it,
          so the only route to a mistyped venue was to create the event again. */}
      <Link href={`/events/${id}/edit`} className={styles.ownerLink}>
        <span>{tt("manage.editThisEventPlain", "Edit this event")}</span>
        <span className={styles.ownerArrow} aria-hidden="true">→</span>
      </Link>
      <Link href={`/events/${id}/attendees`} className={styles.ownerLink}>
        <span>{tt("manage.doorListPlain", "Door list and check-in")}</span>
        <span className={styles.ownerArrow} aria-hidden="true">→</span>
      </Link>
      {/* The commercial side: influencer links, promo codes, and who else may
          help run this. */}
      <Link href={`/events/${id}/manage`} className={styles.ownerLink}>
        <span>{tt("manage.runThisEventPlain", "Influencers, promos and team")}</span>
        <span className={styles.ownerArrow} aria-hidden="true">→</span>
      </Link>
    </div>;

  // The span this event runs over, as real dates rather than a count.
  const eventSpan = useMemo(() => {
    const from = event?.start_date ? new Date(event.start_date) : null;
    if (!from || Number.isNaN(from.getTime())) return null;
    const raw = event?.end_date ? new Date(event.end_date) : from;
    const to = Number.isNaN(raw.getTime()) ? from : raw;
    const a = new Date(from.getFullYear(), from.getMonth(), from.getDate());
    const b = new Date(to.getFullYear(), to.getMonth(), to.getDate());
    return { first: a, last: b, days: Math.max(Math.round((b - a) / 86400000) + 1, 1) };
  }, [event?.start_date, event?.end_date]);

  // What a ticket card says about when it lets you in. Every card says
  // something, which was the first fix: a type carrying no date printed
  // nothing at all, and beside a card that did print one it read as a loading
  // failure rather than as "this one covers everything".
  //
  // CEO, second look: "it should show the dates that ticket was assigned to".
  // Right, and "All days" was hiding exactly that. A full pass IS assigned to
  // dates - all of them - so it names them. A buyer deciding between a day
  // ticket and a full pass is comparing dates, and making them scroll up to
  // the header to find out what "all" covers is making them do arithmetic the
  // page already knows the answer to.
  const ticketWhen = useCallback((t) => {
    if (t.day) {
      return t.day_label ? `${formatDate(t.day)} · ${t.day_label}` : formatDate(t.day);
    }
    if (!eventSpan) return '';
    // A single day event: the ticket is for that day, and saying "all days" of
    // one day is a strange way to say a date.
    if (eventSpan.days < 2) return formatDate(eventSpan.first);

    // range-ok: the one-day case returned above; this is always two days or more.
    const span = `${formatDate(eventSpan.first)} - ${formatDate(eventSpan.last)}`;
    const all = tt('event.allDaysPass', 'All days');
    return t.day_label ? `${span} · ${t.day_label}` : `${span} · ${all}`;
  }, [eventSpan, tt]);

  // Shortening this event's ticket link.
  //
  // CEO, 1 September: "add an option for people to be able to shorten their
  // ticket links, so you create very short versions of the ticket links."
  //
  // Passed to ShareCard only when the viewer is the organiser, because only an
  // organiser may create one. An attendee sees the card without the control
  // rather than with a control that answers 403 after they press it.
  const shortenTicketLink = useCallback(async () => {
    const res = await fetch(
      `${process.env.NEXT_PUBLIC_API_URL}/event/${id}/short-links/`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session?.user?.sessionToken || ''}`,
        },
        body: JSON.stringify({ target: `/events/${id}?tab=tickets` }),
      });
    const body = await res.json().catch(() => null);
    if (!res.ok || body?.status !== 'success') throw new Error('shorten failed');
    return body.data.link.url;
  }, [id, session?.user?.sessionToken]);

  // Load the real tiers for this event. Re-read after a sale, because the
  // remaining count on every card moved the moment a ticket was issued.
  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    (async () => {
      setTiersLoading(true);
      setTiersError(null);
      try {
        // Asked for AS the viewer: a seat their own waitlist offer holds is
        // theirs to see and buy, and is sold out to everybody else.
        const res = await fetch(
          `${process.env.NEXT_PUBLIC_API_URL}/event/${id}/ticket-types/`
          + (unlockCode ? `?code=${encodeURIComponent(unlockCode)}` : ''),
          { signal: controller.signal,
            headers: session?.user?.sessionToken
              ? { Authorization: `Bearer ${session.user.sessionToken}` } : {} });
        const body = await res.json().catch(() => null);
        if (controller.signal.aborted) return;
        // The tiers already on screen stay: the minute refresh below failing
        // once is no reason to empty a grid somebody is reading.
        if (!res.ok || body?.status !== 'success') {
          setTiersError(body || {});
          return;
        }
        setTiers(body?.data?.tiers || []);
        // Whether the code did anything, so the screen can say so. Somebody who
        // types a code and sees no change cannot tell a wrong code from a page
        // that ignored them.
        setHiddenTypes(body?.data?.hidden_count || 0);
        if (unlockCode) setUnlocked(body?.data?.unlocked || []);
        // Who bears the platform fee, alongside the prices rather than
        // discovered at the checkout. The panel has to say the number before
        // somebody commits to a quantity, never as a surprise afterwards.
        setFee({ bearer: body?.data?.fee_bearer || 'organiser',
                 pct: Number(body?.data?.fee_pct || 0),
                 flat: Number(body?.data?.fee_flat_ngn || 0) });
      } catch {
        // An abort is the next request taking over, not a failure.
        if (!controller.signal.aborted) setTiersError({});
      } finally {
        if (!controller.signal.aborted) setTiersLoading(false);
      }
    })();
    return () => controller.abort();
  }, [id, tierRefresh, unlockCode, session?.user?.sessionToken]);

  // How many are left, kept current without anybody reloading.
  //
  // CEO, 6 September 2026: "i want all pages on the site to be updating
  // automatically on its own without users having to refresh." This is the
  // page where staleness actually costs something: somebody reads "12 left",
  // decides, fills in the form, and the tier sold out four minutes ago. Worse
  // in the other direction too - a tier that reads sold out when seats were
  // released is a sale that never happens.
  //
  // Quiet on purpose. Sixty seconds, backing off to five minutes, stopping
  // while the tab is hidden, and it only ever bumps the same counter the
  // existing loader already watches, so there is one fetch and one code path
  // rather than a second copy of it.
  useEffect(() => {
    if (!id) return undefined;
    let stopped = false;
    let timer = null;
    let wait = 60000;
    const tick = () => {
      if (stopped) return;
      if (typeof document === 'undefined' || !document.hidden) {
        setTierRefresh((n) => n + 1);
        wait = Math.min(Math.round(wait * 1.5), 300000);
      }
      timer = setTimeout(tick, wait);
    };
    timer = setTimeout(tick, wait);
    const wake = () => {
      if (typeof document !== 'undefined' && !document.hidden && !stopped) {
        wait = 60000;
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
  }, [id]);
  // The ladder around the main button (inbox 723). Who can buy is decided
  // once, here, and every copy of the button reads it.
  const over = cancelled || !!countdown?.ended;
  const soldOut = tickets.length > 0 && !tickets.some(t => t.available > 0);
  // The server's own rule: sales stop at the closing time, and open again for
  // people at the door once the event has started.
  const salesClosed = !!event?.reg_end_date && !countdown?.live
    && new Date(event.reg_end_date) < new Date();
  const canBuy = !!event && !over && !soldOut && !salesClosed && tickets.length > 0 && !mayRun
    && sessionStatus !== 'loading';
  // Every ticket is behind a code: no price to show, but there is a way in.
  const codeOnly = !over && !salesClosed && !mayRun && tickets.length === 0 && hiddenTypes > 0;
  const buyLabel = tt("ui.get.tickets.0b90", "Get tickets");
  const getTickets = () => openTab('tickets');
  const low = cheapestTier(tickets);
  const priceText = (() => {
    if (!low) return '';
    const { tier: t, several } = low;
    if (t.is_free) return several ? tt('ladder.fromFree', 'From free') : tt('tickets.free', 'Free');
    const amount = isForeign(t.currency)
      ? formatPrice(t.price_local, t.currency, language)
      // Coins beside naira only where they are the same money: a price
      // under or between whole coins is said in naira alone.
      : coinsToNgn(t.price) === t.price_local
        ? tt('ladder.coinsAndNaira', '{vc} VC, which is {naira}')
          .replace('{vc}', formatNumber(t.price)).replace('{naira}', formatNgn(t.price_local))
        : formatNgn(t.price_local);
    return several
      ? tt('ladder.fromPrice', 'From {price}').replace('{price}', amount)
      : tt('ladder.aTicket', '{price} a ticket').replace('{price}', amount);
  })();
  const againstText = low && !low.tier.is_free && fee.bearer === 'buyer' && (fee.pct > 0 || fee.flat > 0)
    ? tt('ladder.plusFee', 'A service fee may be added at checkout. You see it before you pay.') : '';
  const promises = eventPromises(event, tickets, { ended: !!countdown?.ended });
  const toReviews = () => {
    openTab('overview');
    setTimeout(() => document.getElementById('reviews')?.scrollIntoView(), 400);
  };
  // Nothing sits under the box for somebody who cannot buy, runs the event or
  // is looking at an event that is over.
  const mainAgain = canBuy && !holdsTicket
    ? <div className={ladder.again}><MainButton label={buyLabel} onPress={getTickets} /></div>
    : null;

  const openBuy = tier => {
    // A deliberate tap, so no revisit window: somebody who opens the buy panel
    // twice really did want a ticket twice, and `people` still counts them
    // once.
    track(id, 'buy_tap');
    setBuyTier(tier);
    setBuyPin('');
    setBuyQty(1);
    setBuyAnswers({});
    setBuyGames(recallPicks(id));
    setBuyPeople([{ answers: {} }]);
    setBuyStep(1);
    setBuyError('');
    setBuyResult(null);
    setBuyOpen(true);
  };
  const closeBuy = () => {
    setBuyOpen(false);
    setBuyResult(null);
  };
  // Arriving from an embed or the event's own website with a ticket type
  // already chosen (inbox 360): `?tab=tickets&tier=<id>` opens that type's
  // checkout once, after the types have loaded and the session has resolved,
  // so a signed-in buyer gets the wallet and a stranger gets the guest form,
  // exactly as if they had pressed Buy here.
  const tierParam = searchParams.get('tier');
  const tierOpened = useRef(false);
  useEffect(() => {
    if (!tierParam || tierOpened.current || sessionStatus === 'loading' || !tickets.length) return;
    tierOpened.current = true;
    const chosen = tickets.find(x => String(x.id) === String(tierParam));
    if (!chosen || chosen.available <= 0 || countdown?.ended) return;
    if (session?.user?.sessionToken) {
      openBuy(chosen);
      return;
    }
    setGuestTier(chosen);
    // The form draws below the hero and the tab strip; a buyer who pressed
    // Buy somewhere else should land on it, not on the top of the page.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      document.getElementById('guest-checkout')?.scrollIntoView({ block: 'start' });
    }));
    // openBuy is a plain function remade every render; the ref makes this run once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tierParam, sessionStatus, tickets, countdown?.ended, session?.user?.sessionToken]);
  useEffect(() => {
    setBuyPeople(prev => {
      const next = [...prev];
      while (next.length < buyQty) next.push({ answers: {} });
      return next.slice(0, buyQty);
    });
  }, [buyQty]);
  const setBuyAnswer = (index, id, value) => setBuyPeople(prev => prev.map(
    (person, i) => (i === index
      ? { ...person, answers: { ...person.answers, [id]: value } }
      : person)));
  // What this purchase costs, from the endpoint that reads the same function
  // the checkout charges with. The panel used to multiply the tier price by the
  // quantity, and on a tier with a group rate of 16 VC at four or more it said
  // "20 VC x 4, total 80" while the server took 64. Both were right about
  // different questions, which is the fault that once read as "sold out" with
  // 4814 tickets left.
  useEffect(() => {
    if (!buyOpen || !buyTier || !id) return undefined;
    const controller = new AbortController();
    setQuoteError(false);
    (async () => {
      try {
        const params = new URLSearchParams({ tier: String(buyTier.id),
                                             quantity: String(buyQty) });
        if (unlockCode) params.set('code', unlockCode);
        if (promoCode.trim()) params.set('promo', promoCode.trim());
        const res = await fetch(
          `${process.env.NEXT_PUBLIC_API_URL}/event/${id}/quote/?${params}`,
          { signal: controller.signal });
        const body = await res.json();
        if (body?.status === 'success') setQuote(body.data);
        else setQuoteError(true);
      } catch (err) {
        // An abort is this effect being replaced, not a failure.
        if (err?.name !== 'AbortError') setQuoteError(true);
      }
    })();
    return () => controller.abort();
  }, [buyOpen, buyTier, buyQty, id, unlockCode, promoCode]);

  // Only a quote for THIS tier at THIS quantity may price the screen. A stale
  // one from the previous quantity is worse than none, because it looks right.
  const priced = (quote && buyTier && quote.tier_id === buyTier.id
                  && quote.quantity === buyQty) ? quote : null;
  const unitCost = priced ? priced.unit_vc : (buyTier ? buyTier.price : 0);
  const ticketsCost = priced ? priced.tickets_vc : (buyTier ? buyTier.price * buyQty : 0);
  // This panel pays from the wallet, in whole VENT COINS, and a coin cannot
  // carry the fee (5% + 100 naira on a 2,000 naira ticket is 200 naira). So a
  // wallet buyer never pays it on top, whoever the organiser put it on; the
  // quote says so (`buyer_pays_fee`) and the guest checkout, which pays naira
  // at the card, is where it can ride on top.
  const feeCost = priced && priced.buyer_pays_fee ? priced.fee_vc : 0;
  const totalCost = priced ? priced.total_vc : ticketsCost + feeCost;
  const handleBuy = async () => {
    if (!buyTier) return;
    setBuyError('');
    if (quoteError && !priced) {
      // Never charge against a number nobody confirmed.
      setBuyError(tt('buy.quoteFailed',
        'We could not confirm the price just now. Try again in a moment.'));
      return;
    }
    if (totalCost > 0 && buyPin.length < 4) {
      setBuyError(tt('buy.pinNeeded',
        'Enter your 4-digit wallet PIN to authorise this payment.'));
      return;
    }
    if (walletBalance !== null && totalCost > walletBalance) {
      setBuyError(tt('buy.shortBalance',
        'This costs {need} VC and your balance is {have} VC.')
        .replace('{need}', formatNumber(totalCost))
        .replace('{have}', formatNumber(walletBalance)));
      return;
    }
    setBuyLoading(true);
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/event/${id}/buy-ticket/`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          tier_id: buyTier.id,
          quantity: buyQty,
          // A hidden tier is checked again at the purchase, so the code has to
          // travel with it. Without this the listing could unlock a presale
          // that the checkout then refused.
          ...(unlockCode ? { code: unlockCode } : {}),
          // Only a code the quote accepted is sent: the server refuses a
          // dead one, and the modal has already said so.
          ...(priced?.promo?.applied ? { promo: promoCode.trim() } : {}),
          pin: buyPin,
          answers: buyAnswers,
          attendees: buyPeople.map(person => ({ answers: person.answers })),
          // Signed up on the new ticket by the server, in the same request.
          ...(buyGames.length ? { games: buyGames } : {}),
          // Who sent them here, if anybody did. Empty is the ordinary case and
          // credits nobody.
          ref: refFor(id)
        })
      });
      const data = await res.json();
      if (data.status === 'success') {
        setBuyResult(data.data);
        rememberPicks(id, []);
        if (typeof data.data.new_balance === 'number') {
          setWalletBalance(data.data.new_balance);
        }
        setBuyStep(3);
      } else {
        setBuyError(apiMessage(tt, data, "api.failedToPurchaseTicket", "Failed to purchase ticket."));
      }
    } catch (err) {
      setBuyError(tt('buy.networkError', 'Network error. Please try again.'));
    } finally {
      setBuyLoading(false);
    }
  };
  const renderPage = content => <div className={styles.pageContainer}>
      <Header />
      <MobileHeader />
      <main className={styles.mainContainer}>
        <Sidebar />
        <div className={styles.rightPaneContainer}>{content}</div>
      </main>
      <BottomMenu />
    </div>;
  if (loading) return renderPage(<p className={styles.stateText}>{tt("ui.loading.event.8f12", "Loading event…")}</p>);
  if (loadError && !event) return renderPage(<ErrorState message={loadError} onRetry={fetchEvent} />);
  if (error || !event) return renderPage(<div className={styles.errorState}>
        <h2 className={styles.errorTitle}>{tt("ui.couldn't.load.event.e418", "Couldn't load event")}</h2>
        <p className={styles.errorSub}>{error || tx("Event not found.")}</p>
        <Link href="/events" className={`${styles.errorBtn} quietBTN`}>
          {tt("ui.back.events.bd9a", "Back to events")}
        </Link>
      </div>);
  return <div className={styles.pageContainer}>
      <Header />
      <MobileHeader />

      <main className={styles.mainContainer}>
        <Sidebar />

        <div className={styles.rightPaneContainer}>
          <BackLink href="/events" className={styles.backLink}>{tt('back.toEvents', 'Back to events')}</BackLink>
          {/* Nothing for an ordinary reader. For an admin, the same edit the
              console offers, through the same endpoint. */}
          {event?.id && <AdminBar permission="manage_events" consoleHref="/admin/events" title={tt('admin.editEventTitle', 'Edit event')} fields={[{
          key: 'name',
          label: tt('admin.fieldTitle', 'Title')
        }, {
          key: 'desc',
          label: tt('admin.fieldDescription', 'Description')
        }, {
          key: 'location',
          label: tt('admin.fieldLocation', 'Location')
        }, {
          key: 'event_link',
          label: tt('admin.eventLink', 'Online link')
        }, {
          key: 'capacity',
          label: tt('admin.eventCapacity', 'Capacity')
        }, {
          key: 'start_date',
          label: tt('admin.fieldStart', 'Starts'),
          type: 'datetime-local'
        }, {
          key: 'end_date',
          label: tt('admin.fieldEnd', 'Ends'),
          type: 'datetime-local'
        }]} load={async () => {
          const at = v => v ? String(v).slice(0, 16) : '';
          return {
            name: event.name || '',
            desc: event.desc || event.description || '',
            location: event.location || '',
            event_link: event.event_link || '',
            capacity: event.capacity != null ? String(event.capacity) : '',
            start_date: at(event.start_date),
            end_date: at(event.end_date)
          };
        }} save={async payload => {
          payload = withLocalDatesAsISO(payload, ['start_date', 'end_date']);
          const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/event/edit-event/${event.id}/`, {
            method: 'PUT',
            headers: {
              Authorization: `Bearer ${session?.user?.sessionToken}`,
              'Content-Type': 'application/json'
            },
            body: JSON.stringify(payload)
          });
          return adminSaveResult(tt, await res.json());
        }} />}

          {/* Hero banner - only render the image when a real banner exists.
              An empty src makes next/image emit a preload warning and bleed the
              alt text over the card; the hero's own dark background fills in. */}
          <div className={styles.hero}>
            {event.banner_image || event.banner ? <Image src={mediaUrl(event.banner_image || event.banner)} alt={event.name} fill sizes="(min-width: 1024px) 70vw, 100vw" style={{
            objectFit: 'cover'
          }} priority unoptimized /> : null}
            <div className={styles.heroOverlay} />
            <div className={styles.heroContent}>
              <span className={`${styles.heroType} ${styles['type_' + event.event_type]}`}>
                {eventTypeLabel(tt, event.event_type)}
              </span>
              {Number(event.min_age) >= 18 && <span className={`${styles.heroType} ${styles.adultsOnly}`}>
                  {tt('createEvent.adultsOnly', '18+ event')}
                </span>}
              <h1 className={styles.heroTitle}>{event.name}</h1>
              <Lead gets={eventGets(event)} />
              <div className={styles.heroMeta}>
                <span className={styles.metaItem}>
                  <IoCalendarOutline /> {formatDateTime(event.start_date)}
                </span>
                {/* Where, or that it is online: no empty pin (inbox 588). */}
                {event.location ? <span className={styles.metaItem}>
                  <IoLocationOutline /> {event.location}
                </span> : event.event_type === 'virtual' && <span className={styles.metaItem}>
                  <IoGlobeOutline /> {tt('site.online', 'Online')}
                </span>}
                <span className={styles.metaItem}>
                  <FaUsers /> {plural(tt, event.attendees_count, 'count.attendingOne', '{n} attending', 'count.attending', '{n} attending', formatNumber(event.attendees_count || 0))}
                </span>
              </div>

              {countdown && !countdown.live && !countdown.ended && !cancelled && <div className={styles.countdown}>
                  <span className={styles.countdownLabel}>{tt("ui.starts.4ce3", "Starts in")}</span>
                  <div className={styles.countdownValues}>
                    <div className={styles.countdownCell}>
                      <span className={styles.countdownNum}>{countdown.days}</span>
                      <span className={styles.countdownUnit}>{tt("ui.days.5548", "days")}</span>
                    </div>
                    <div className={styles.countdownCell}>
                      <span className={styles.countdownNum}>{String(countdown.hours).padStart(2, '0')}</span>
                      <span className={styles.countdownUnit}>{tt("ui.hrs.a23c", "hrs")}</span>
                    </div>
                    <div className={styles.countdownCell}>
                      <span className={styles.countdownNum}>{String(countdown.minutes).padStart(2, '0')}</span>
                      <span className={styles.countdownUnit}>{tt("ui.min.b6c9", "min")}</span>
                    </div>
                    <div className={styles.countdownCell}>
                      <span className={styles.countdownNum}>{String(countdown.seconds).padStart(2, '0')}</span>
                      <span className={styles.countdownUnit}>{tt("ui.sec.920a", "sec")}</span>
                    </div>
                  </div>
                </div>}
              {countdown?.live && !cancelled && <div className={styles.liveBadge}>
                  <span className={styles.liveDot} /> {tt("ui.event.live.now.178b", "Event is live now")}
                </div>}
              {countdown?.ended && !cancelled && <div className={styles.endedBadge}>{tt("ui.event.has.ended.2027", "This event has ended")}</div>}
              {/* Cancelled by an admin: the page keeps answering so ticket
                  holders find out here rather than at the door, and nothing
                  on it sells (walk, 18 September). */}
              {cancelled && <div className={styles.endedBadge}>
                {tt('event.cancelledNotice', 'This event was cancelled. Tickets no longer admit anybody, and what was paid is on its way back: to your V-ENT wallet, or to your card if you bought without an account.')}
              </div>}

              <div className={styles.heroActions}>
                {/* Nothing to buy once it has ended (Apple review P061-2, P125-3),
                    and My tickets only for somebody signed in (P061-9). */}
                {sessionStatus === 'authenticated' && <Link href="/events/my-tickets" className={styles.heroSecondaryBtn}>
                  {tt("ui.my.tickets.5394", "My tickets")}
                </Link>}
                {codeOnly && <button type="button" className={styles.heroSecondaryBtn} onClick={getTickets}>
                  {tt('event.haveCode', 'I have a ticket code')}
                </button>}
              </div>
            </div>
          </div>

          {/* Price, the score, the worries and the one button (inbox 723). */}
          {!over && tickets.length > 0 && <BuyBox
            price={soldOut ? tx("Sold out")
              : salesClosed ? tt('ladder.salesClosed', 'Ticket sales have closed') : priceText}
            against={canBuy ? againstText : ''}
            rating={event.rating}
            onRating={toReviews}
            promises={canBuy ? promises : []}>
            {mayRun ? <Link href={`/events/${id}/manage`} className={ladder.quiet}>
              {tt('ladder.manageEvent', 'Manage this event')}
            </Link> : holdsTicket ? <>
              <p className={ladder.against}>{tt('ladder.haveTicket', 'You have a ticket for this event.')}</p>
              <MainButton label={tt("ui.my.tickets.5394", "My tickets")} href="/events/my-tickets" />
              {canBuy && <button type="button" className={ladder.quiet} onClick={getTickets}>
                {tt('ladder.anotherTicket', 'Buy another ticket')}
              </button>}
            </> : canBuy ? <MainButton label={buyLabel} onPress={getTickets} />
              : soldOut ? <button type="button" className={ladder.quiet} onClick={getTickets}>
                {tt('ladder.seeTickets', 'See the tickets and the waiting list')}
              </button> : null}
          </BuyBox>}

          {/* Tabs */}
          <div className={styles.tabRow} data-edge-fade="" suppressHydrationWarning ref={tabsRef}>
            {TABS.filter(t => (!t.needsProgramme || hasProgramme) && (!t.asks || eventAsks(event || {}, 0)[t.asks])).map(t => <button key={t.id} className={`${styles.tabBtn} ${activeTab === t.id ? styles.tabBtnActive : ''}`} aria-pressed={activeTab === t.id} onClick={() => openTab(t.id)} type="button">
                {t.key ? tt(t.key, t.label) : tx(t.label)}
              </button>)}
          </div>

          <div className={styles.tabContent}>
            {/* OVERVIEW */}
            {activeTab === 'overview' && <div className={styles.overviewGrid}>
                <div>
                  <h2 className={styles.sectionTitle}>{tt("ui.about.event.c0b4", "About this event")}</h2>
                  <p className={styles.body}>
                    {event.description || event.desc || tx("The organizer has not written a description for this event yet.")}
                  </p>

                  {/* Getting there. `location` alone is a line somebody typed;
                      it is enough to print on a ticket and not enough to
                      travel to. */}
                  {(event.venue_name || event.directions || event.map_link
                    || event.map_search_url || event.latitude) && <>
                      <h2 className={styles.sectionTitle} style={{ marginTop: '1.75rem' }}>
                        {tt('event.gettingThere', 'Getting there')}
                      </h2>
                      {/* The address, in words. It used to be drawn only when
                          the organiser had filled in `venue_name`, so an event
                          carrying its whole address in `location` - which is
                          most of them - showed a heading and then a map and
                          never said where it was. Reported by the CEO from a
                          phone, with the address visible in the hero above and
                          nowhere near the map. */}
                      {(event.venue_name || event.location) && <p className={styles.body} data-testid="gettingThereAddress">
                        {event.venue_name
                          ? <><strong>{event.venue_name}</strong>{event.location ? `, ${event.location}` : ''}</>
                          : <strong>{event.location}</strong>}
                      </p>}
                      {event.directions && <p className={styles.body} style={{ whiteSpace: 'pre-line' }}>
                        {event.directions}
                      </p>}
                      {/* The map itself. "Open in maps" lives inside it, next
                          to the share control, because they are the two things
                          somebody does with a location. */}
                      <VenueMap
                        latitude={event.latitude}
                        longitude={event.longitude}
                        venueName={event.venue_name || event.location}
                        eventSlug={event.slug || id}
                        mapLink={event.map_link || event.map_search_url}
                        sessionToken={session?.user?.sessionToken}
                      />
                    </>}

                  {/* What the organiser has said since tickets went on sale. */}
                  {announcements.length > 0 && <>
                      <h2 className={styles.sectionTitle} style={{ marginTop: '1.75rem' }}>
                        {tt('event.announcements', 'From the organiser')}
                      </h2>
                      {announcements.map(row => <div key={row.id} className={styles.announcement}>
                          <strong className={styles.announcementSubject}>{row.subject}</strong>
                          <span className={styles.announcementWhen}>
                            {new Date(row.sent_at).toLocaleString(appLocale(), {
                              day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
                            })}
                          </span>
                          <p className={styles.announcementBody}>{row.body}</p>
                        </div>)}
                    </>}

                  {/* Polls. The control is only live for somebody who can
                      actually answer: a button that fails after they press it
                      is worse than one that explains itself first. */}
                  {polls.filter(p => p.visible !== false).length > 0 && <>
                      <h2 className={styles.sectionTitle} style={{ marginTop: '1.75rem' }}>
                        {tt('event.polls', 'Polls')}
                      </h2>
                      {/* Keyed on holding a ticket, not on being signed in. An
                          account is not a ticket, and a live button that
                          answers 403 tells somebody only after they have
                          chosen. */}
                      {!canAnswerPolls && <p className={styles.body}>
                        {tt('event.pollNeedsTicket', 'Answering needs a ticket. Enter your ticket code to take part.')}
                      </p>}
                      {!canAnswerPolls && <input
                        className={styles.pollCode}
                        value={pollCode}
                        placeholder={tt('event.pollCodeLabel', 'Ticket code')}
                        aria-label={tt('event.pollCodeLabel', 'Ticket code')}
                        onChange={e => setPollCode(e.target.value)} />}
                      {/* A question revealed by an earlier answer is not
                          drawn until it is. The server decides; the
                          endpoint refuses it too, so this is presentation
                          rather than the guard. */}
                      {polls.filter(poll => poll.visible !== false).map(poll => <PollAnswer
                        key={poll.id}
                        poll={poll}
                        canAnswer={canAnswerPolls}
                        busy={pollBusy === poll.id}
                        onAnswer={answer => answerPoll(poll, answer)} />)}
                    </>}

                  {eventSocials.length > 0 && <>
                      <h2 className={styles.sectionTitle} style={{
                  marginTop: '1.75rem'
                }}>
                        {tt("ui.connect.b654", "Connect")}
                      </h2>
                      <div className={styles.socialRow}>
                        {eventSocials.map(({
                    platform,
                    url,
                    Icon
                  }) => <a key={platform} href={url} target="_blank" rel="noopener noreferrer" className={styles.socialBtn}>
                            <Icon aria-hidden="true" />
                            <span>{SOCIAL_NAMES[String(platform).toLowerCase()] || platform}</span>
                          </a>)}
                      </div>
                    </>}
                </div>

                <aside className={styles.sideCard}>
                  {/* Anybody can pass the event on. The QR is the part that
                      matters here: most of how this spreads is a phone held up
                      at a venue or a screenshot in a WhatsApp group. */}
                  <ShareCard
                    url={`/events/${id}`}
                    title={event.name}
                    text={tt('share.eventText', 'Tickets and details for {name} on V-ENT.')
                      .replace('{name}', event.name || '')}
                    label={tt('share.event', 'Share this event')}
                    shorten={mayRun ? shortenTicketLink : null}
                    onShare={() => track(id, 'share')}
                    embed={event?.slug ? { kind: 'event', slug: event.slug } : null}
                  />

                  {/* A helper's own way in sits above the organiser's name, under
                      a label saying what they are here: below "Organizer" it
                      read as the organiser's links. */}
                  {!isOrganizer && mayRun && <>
                      {helperRole && <p className={styles.sideLabel}>{tt('myEvents.youHelpRun', 'You help run this')}</p>}
                      {ownerLinkList}
                    </>}
                  {/* Somebody put on the door for the day: the door list and
                      the scanner, the two things the API lets them reach. */}
                  {doorOnly && <>
                      <p className={styles.sideLabel}>{tt('myEvents.youWorkTheDoor', 'You work the door')}</p>
                      <div className={styles.ownerLinks}>
                        <Link href={`/events/${id}/attendees`} className={styles.ownerLink}>
                          <span>{tt("manage.doorListPlain", "Door list and check-in")}</span>
                          <span className={styles.ownerArrow} aria-hidden="true">→</span>
                        </Link>
                        <Link href={`/events/scan?event=${id}`} className={styles.ownerLink}>
                          <span>{tt('myEvents.scanner', 'Open the scanner')}</span>
                          <span className={styles.ownerArrow} aria-hidden="true">→</span>
                        </Link>
                      </div>
                    </>}

                  <p className={styles.sideLabel}>{tt("ui.organizer.debd", "Organizer")}</p>
                  {isOrganizer && ownerLinkList}

                  {/* The organiser's own face and their founder badge, from
                      UserChip, which is the one place a name is written.
                      This drew a hardcoded crown in place of the picture and
                      then wrote the handle out by hand underneath, with
                      `size={0}` telling the chip not to draw an avatar at all.
                      So the picture could never appear however good the
                      payload was, and the badge had nowhere to sit. */}
                  <div className={styles.organizerRow}>
                    {event.organizer
                      ? <UserChip user={event.organizer} size={44} secondary
                                  nameClassName={styles.organizerName}
                                  handleClassName={styles.organizerSub} />
                      : <>
                        <div className={styles.organizerAvatar}>
                          <FaCrown />
                        </div>
                        <p className={styles.organizerName}>{tx("V-ENT Live")}</p>
                      </>}
                  </div>

                  {[{
                key: 'sponsors',
                rows: eventSponsors,
                heading: tt("ui.sponsors.82ce", "Sponsors")
              }, {
                key: 'partners',
                rows: eventPartners,
                heading: tt("event.partnersHeading", "Partners")
              }].filter(group => group.rows.length > 0).map(group => <div key={group.key}>
                      <p className={styles.sideLabel} style={{
                  marginTop: '1.25rem'
                }}>
                        {group.heading}
                      </p>
                      <div className={styles.sponsorRow}>
                        {group.rows.map(sponsor => {
                    // Website first, then whatever social they gave. A logo
                    // that goes nowhere is a picture of a name.
                    const href = sponsor.website || sponsor.links?.[0]?.url || null;
                    // No logo: the name alone on a plain tile. A star beside the
                    // name read as a placeholder logo.
                    const inner = sponsor.logo ? <img src={sponsor.logo} alt={sponsor.name} className={styles.sponsorLogo} /> : <span className={styles.sponsorName}>
                              {sponsor.name}
                            </span>;
                    return href ? <a key={sponsor.id || sponsor.name} href={href} target="_blank" rel="noopener noreferrer nofollow" className={styles.sponsorLink} title={sponsor.name}>
                              {inner}
                            </a> : <span key={sponsor.id || sponsor.name} className={styles.sponsorLink} title={sponsor.name}>
                              {inner}
                            </span>;
                  })}
                      </div>
                    </div>)}

                  <p className={styles.sideLabel} style={{
                marginTop: '1.25rem'
              }}>
                    {tt("ui.quick.stats.26ab", "Quick stats")}
                  </p>
                  <div className={styles.miniStats}>
                    <div className={styles.miniStatRow}>
                      <span>{tt("ui.capacity.45bd", "Capacity")}</span>
                      <strong>{event.capacity ? event.capacity.toLocaleString() : 'Unlimited'}</strong>
                    </div>
                    <div className={styles.miniStatRow}>
                      <span>{tt("ui.attending.969a", "Attending")}</span>
                      <strong>{formatNumber(event.attendees_count || 0)}</strong>
                    </div>
                    <div className={styles.miniStatRow}>
                      <span>{tt("ui.type.3deb", "Type")}</span>
                      <strong style={{
                    textTransform: 'capitalize'
                  }}>{eventTypeLabel(tt, event.event_type)}</strong>
                    </div>
                    <div className={styles.miniStatRow}>
                      <span>{tt("ui.status.bae7", "Status")}</span>
                      <strong style={{
                    textTransform: 'capitalize'
                  }}>{event.status === 'cancelled' ? tt('event.cancelledTitle', 'Cancelled')
                    : event.status === 'live' ? tt('event.statusLive', 'Live')
                      : event.status === 'ended' ? tt('event.statusEnded', 'Ended')
                        : event.status === 'upcoming' ? tt('event.statusUpcoming', 'Upcoming')
                          : event.status}</strong>
                    </div>
                  </div>
                </aside>
              </div>}

            {activeTab === 'overview' && mainAgain}

            {activeTab === 'overview' && <ReviewsSection kind="event" refId={event.slug || id}
              onSummary={keepRating(setEvent)} />}

            {activeTab === 'overview' && mainAgain}

            {/* SCHEDULE - real sessions, or nothing at all */}
            {activeTab === 'schedule' && <div className={styles.scheduleTab}>
                <h2 className={styles.sectionTitle}>{tt("ui.event.schedule.1878", "Event schedule")}</h2>
                <EventSchedule eventRef={id} />
                {/* The run of show, when the organiser has published one. It
                    is a different document to the schedule above: minute by
                    minute, who owns each cue, what is on air right now. The
                    link appears only when there is something behind it, and
                    only when it is public - a link only sheet is unlisted by
                    definition and must not be advertised by its own event. */}
                {event?.has_run_of_show && (event?.slug || id) && <Link
                  className={styles.runOfShowLink}
                  href={`/events/${event?.slug || id}/run-of-show`}>
                  {tt('ros.openFromEvent', 'Open the run of show, minute by minute')}
                </Link>}
              </div>}

            {/* TICKETS */}
            {activeTab === 'tickets' && cancelled && <div className={styles.ticketTab}>
                <h2 className={styles.sectionTitle}>{tt('event.cancelledTitle', 'Cancelled')}</h2>
                <p className={styles.body}>
                  {tt('event.cancelledNotice', 'This event was cancelled. Tickets no longer admit anybody, and what was paid is on its way back: to your V-ENT wallet, or to your card if you bought without an account.')}
                </p>
              </div>}
            {activeTab === 'tickets' && !cancelled && <div className={styles.ticketTab}>
                <div className={styles.ticketHeaderRow}>
                  <div>
                    <h2 className={styles.sectionTitle}>{tt("ui.buy.tickets.029a", "Buy tickets")}</h2>
                    <RatingLine rating={event.rating} onPress={() => {
                      openTab('overview');
                      setTimeout(() => document.getElementById('reviews')?.scrollIntoView(), 400);
                    }} />
                    {/* Said here, beside the prices, and not only in the panel.
                        Somebody deciding between two tiers is deciding on the
                        number they can see, and finding out about a fee after
                        they have picked one is the kind of surprise that loses
                        the sale and the trust with it. */}
                    {fee.bearer === 'buyer' && fee.pct > 0 && <p className={styles.body}>
                      {tt('buy.feeNoticeCard', 'Paying by card adds a {pct}% + {flat} naira service fee a ticket; paying from your wallet does not.')
                        .replace('{pct}', fee.pct)
                        .replace('{flat}', formatNumber(fee.flat))}
                    </p>}
                    <p className={styles.body}>
                      {countdown?.ended
                  ? tx("This event has ended, so tickets are no longer on sale.")
                  : isForeign(eventCurrency(event))
                    ? tt('eventMoney.pickForeign', 'Pick your tier. You pay by card, in {code}.').replace('{code}', eventCurrency(event))
                  : session?.user?.sessionToken
                    ? tx("Pick your tier. Payment is deducted from your V-ENT wallet.")
                    /* Somebody signed out has no wallet, so promising one is a
                       lie about how they are about to be charged. */
                    : tx("Pick your tier. No account needed.")}
                    </p>
                  </div>
                  {walletBalance !== null && !isForeign(eventCurrency(event)) && <div className={styles.walletPill}>
                      {tt("ui.wallet.9ab9", "Wallet:")} <strong>{walletBalance.toLocaleString()} VC</strong>
                    </div>}
                </div>

                {/* A presale code. The organiser has been able to hide a tier
                    behind one since tiers were written, the listing endpoint has
                    always read `?code=`, and there was nowhere to type it, so
                    every hidden tier was unbuyable by everybody. */}
                <div className={styles.codeRow}>
                  <label className={styles.codeLabel} htmlFor="tier-code">
                    {tt('buy.codeLabel', 'Have an access code?')}
                  </label>
                  <input id="tier-code" className={styles.codeInput} type="text"
                    value={codeDraft} autoComplete="off"
                    placeholder={tt('buy.codePlaceholder', 'Enter it here')}
                    onChange={e => setCodeDraft(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter') setUnlockCode(codeDraft.trim()); }} />
                  <button className={`${styles.codeBtn} grnBTN`} type="button"
                    disabled={!codeDraft.trim() || codeDraft.trim() === unlockCode}
                    onClick={() => setUnlockCode(codeDraft.trim())}>
                    {tt('buy.codeApply', 'Apply')}
                  </button>
                </div>
                {unlocked !== null && <p className={styles.codeResult}>
                    {unlocked.length > 0
                      ? tt('buy.codeUnlocked', 'Unlocked: {names}').replace('{names}', unlocked.join(', '))
                      : tt('buy.codeNothing', 'That code does not open anything on this event.')}
                  </p>}

                {/* Sold out is where somebody needs the queue, so it is offered
                    here rather than on a page they would have to find. It draws
                    nothing at all while tickets are still on sale. */}
                <EventWaitlist
                  eventRef={id}
                  token={session?.user?.sessionToken}
                  soldOut={tiers.length > 0 && tiers.every(x => x.sold_out || x.available <= 0)}
                />

                {/* Signed out, buying anyway. A sign-in wall in front of a
                    checkout is how a one-off ticket sale is lost: the account
                    it would have gained never comes back, and the sale does not
                    happen either. Signing in is offered inside the form,
                    after it, for somebody who has a wallet. */}
                {guestTier && (!session?.user?.sessionToken || isForeign(eventCurrency(event))) && <div id="guest-checkout">
                  <GuestCheckout
                    eventRef={id}
                    tier={guestTier}
                    currency={eventCurrency(event)}
                    promises={promises}
                    token={session?.user?.sessionToken || ''}
                    defaultEmail={session?.user?.email || ''}
                    code={unlockCode}
                    onDone={() => setTierRefresh(n => n + 1)}
                    onClose={() => setGuestTier(null)}
                    onOpenGames={() => {
                      setGuestTier(null);
                      openTab('games');
                    }}
                  />
                </div>}

                {/* Three answers, kept apart: still asking, could not ask, and
                    nothing on sale. Each only while there is no list to show. */}
                {!tickets.length && (tiersError
                  ? <ErrorState
                      message={apiMessage(tt, tiersError, 'buy.tiersFailed', 'The tickets could not be loaded.')}
                      onRetry={() => setTierRefresh(n => n + 1)} />
                  : tiersLoading
                    ? <p className={styles.body}>{tt("ui.loading.tickets.0c96", "Loading tickets…")}</p>
                    : <div className={styles.emptyInner}>
                        <IoTicketOutline className={styles.emptyInnerIcon} />
                        <p className={styles.emptyInnerTitle}>{codeOnly ? tt('buy.codeOnly', 'Tickets for this event open with an access code.')
                          : tt('buy.tiersEmpty', 'No tickets are on sale for this event yet.')}</p>
                      </div>)}

                {tickets.length > 0 && <div className={styles.tierGrid}>
                  {tickets.map(t => <div key={t.id} className={`${styles.tierCard} ${styles['tierCard_' + t.tier]}`}>
                      <div className={styles.tierHeader}>
                        <span className={`${styles.tierBadge} ${styles['badge_' + t.tier]}`}>
                          {t.tier === 'vip' ? 'VIP' : t.tier === 'backstage' ? 'BACKSTAGE' : 'GA'}
                        </span>
                        <p className={styles.tierName}>{t.name}</p>
                      </div>
                      {/* When this ticket admits you. Every card says it.
                          CEO, 1 September, with a screenshot: "General
                          Admission Day 2" printed nothing at all while Day 1
                          printed its date, because a type with no `day` fell
                          through this block entirely.
                          A type with no date is not missing an answer - on a
                          multi-day event it is the full pass, and "All days" is
                          the answer. Saying nothing left the buyer to guess,
                          and next to a card that DID show a date it read as
                          though something had failed to load. */}
                      <p className={styles.tierDay}>{ticketWhen(t)}</p>
                      {/* Free is called Free (Apple review S24): "0 VC / ticket"
                          asked the reader to work out that nothing is owed. */}
                      {t.is_free ? <p className={styles.tierPrice}>{tt('tickets.free', 'Free')}</p> : isForeign(t.currency) ? <p className={styles.tierPrice}>
                        {formatPrice(t.price_local, t.currency, language)}
                        <span className={styles.tierUnit}>{tt("ui.ticket.de25", "/ ticket")}</span>
                      </p> : <p className={styles.tierPrice}>
                        {formatNumber(t.price)} VC
                        <span className={styles.tierUnit}>{tt("ui.ticket.de25", "/ ticket")}</span>
                        {/* What that is worth in the reader's own money. Shown as
                            an approximation on purpose: the charge is settled in
                            VENT COINS, and presenting this as the billed amount
                            would be a lie about somebody's money. */}
                        {(() => {
                    const {
                      converted
                    } = price(t.price_ngn, 'NGN', language);
                    return converted ? <span className={styles.tierAbout}>
                              {tt("money.approx", "about {amount}").replace('{amount}', converted)}
                            </span> : null;
                  })()}
                      </p>}
                      <ul className={styles.perkList}>
                        {t.perks.map(p => <li key={p}>
                            <FaCheckCircle className={styles.perkIcon} /> {p}
                          </li>)}
                      </ul>
                      {/* An offer nobody is told about is not an offer. Both
                          of these were settable by the organiser and readable
                          by no screen until 8 September. */}
                      {/* Offers are for tickets that can still be bought. A
                          sold-out type read "9 left at this price" (18
                          September 2026). */}
                      {t.available > 0 && t.group_min > 0 && t.group_price != null && <p className={styles.tierOffer}>
                          {isForeign(t.currency)
                            ? tt('tier.groupOfferMoney', '{n} or more: {price} each')
                              .replace('{n}', t.group_min)
                              .replace('{price}', formatPrice(t.group_price_local, t.currency, language))
                            : tt('tier.groupOffer', '{n} or more: {price} VC each')
                              .replace('{n}', t.group_min)
                              .replace('{price}', formatNumber(t.group_price))}
                        </p>}
                      {t.available > 0 && t.early_bird_quantity > 0 && t.early_bird_price != null
                        && t.sold < t.early_bird_quantity && <p className={styles.tierOffer}>
                          {isForeign(t.currency)
                            ? tt('tier.earlyBirdMoney', '{n} left at this price, then {price}')
                              .replace('{n}', Math.max(0, t.early_bird_quantity - t.sold))
                              .replace('{price}', formatPrice(t.early_bird_price_local, t.currency, language))
                            : tt('tier.earlyBird', '{n} left at this price, then {price} VC')
                              .replace('{n}', Math.max(0, t.early_bird_quantity - t.sold))
                              .replace('{price}', formatNumber(t.early_bird_price))}
                        </p>}
                      <p className={styles.tierStock}>
                        {t.available > 0
                          ? tt('tier.remaining', '{n} remaining').replace('{n}', formatNumber(t.available))
                          : tx("Sold out")}
                      </p>
                      <button className={`${styles.tierBuyBtn} goldBTN`} disabled={t.available === 0 || countdown?.ended || sessionStatus === 'loading'} onClick={() => {
                  // Which checkout somebody gets must not depend on a race.
                  // While the session is still resolving there is no token
                  // yet, and deciding on that would send a signed-in member to
                  // the guest form: asked for an email they already gave, and
                  // handed a ticket detached from the account they were logged
                  // into. Wait for the answer instead.
                  if (sessionStatus === 'loading') return;
                  // Priced in another currency (inbox 642): coins cannot pay it,
                  // so everybody buys at the card checkout, which keeps the
                  // ticket on the account of whoever is signed in.
                  if (session?.user?.sessionToken && !isForeign(t.currency)) openBuy(t);
                  else setGuestTier(t);
                }} type="button">
                        {countdown?.ended ? tx("Event over") : t.available === 0 ? tx("Sold out") : t.is_free ? tt('buy.getFreeTicket', 'Get a free ticket') : tx("Buy ticket")}
                      </button>
                    </div>)}
                </div>}
                {/* Only where a price above really was converted. */}
                {tickets.some(t => !t.is_free && !isForeign(t.currency)
                  && price(t.price_ngn, 'NGN', language).converted) && <RateSource className={styles.tierStock} />}
              </div>}

            {/* VENDORS */}
            {activeTab === 'vendors' && eventAsks(event || {}, 0).vendors && <div className={styles.vendorTab}>
                {/* Pitches the organiser is SELLING, above the stalls that
                    already exist. Somebody on this tab is either shopping or
                    thinking about trading here, and the second group had no
                    way in at all before today. Draws nothing when there is
                    nothing on sale. */}
                <TradeHere eventRef={event?.slug || id} eventName={event?.name} />
                <div className={styles.ticketHeaderRow}>
                  <div>
                    <h2 className={styles.sectionTitle}>{tt("ui.vendor.zone.2061", "Vendor zone")}</h2>
                    <p className={styles.body}>
                      {tt("ui.browse.site.vendors.click.9204", "Browse the stalls at this event. Open any stall to see what it sells and add to your order.")}
                    </p>
                  </div>
                  <Link href={`/events/${event.slug || event.id}/stalls`} className={styles.viewAllLink}>
                    {tt("ui.view.vendor.shop.2a70", "View the stalls")} <FiExternalLink />
                  </Link>
                </div>

                {vendors.length === 0 ? <p className={styles.body}>{tt("ui.no.vendors.confirmed.yet.d9c7", "No stalls confirmed yet.")}</p> : <div className={styles.vendorGrid}>
                    {vendors.map(v => <Link key={v.id} href={`/events/${event.slug || event.id}/stall/${v.slug || v.id}`} className={styles.vendorCard}>
                        <div className={styles.vendorLogoWrap}>
                          {v.logo ? <Image src={mediaUrl(v.logo)} alt={v.name} width={56} height={56} className={styles.vendorLogo} unoptimized /> : <div className={styles.vendorLogoFallback}><FaStore /></div>}
                        </div>
                        <div>
                          <p className={styles.vendorName}>{v.name}</p>
                          <p className={styles.vendorSub}>
                            {v.category} {tt("ui.booth.9c19", "• Stall")} {v.booth}
                          </p>
                        </div>
                      </Link>)}
                  </div>}
              </div>}

            {/* TOURNAMENTS */}
            {activeTab === 'together' && eventAsks(event || {}, 0).goingTogether && <GoingTogether eventRef={id} onOpenTickets={() => openTab('tickets')} />}

            {activeTab === 'games' && <EventGames eventRef={event?.slug || id} eventSlug={event?.slug || id} onOpenTickets={() => openTab('tickets')} />}

            {activeTab === 'tournaments' && <div className={styles.tournamentsTab}>
                <div className={styles.ticketHeaderRow}>
                  <div>
                    <h2 className={styles.sectionTitle}>{tt("ui.tournaments.event.9a0c", "Tournaments at this event")}</h2>
                    <p className={styles.body}>
                      {mayRun ? tx("Attach tournaments you run. Turn on shared ticketing and a ticket to this event pays the entry fee.") : tx("Brackets running inside the event. Entry is separate unless the organizer covers it with your ticket.")}
                    </p>
                  </div>
                  {mayRun && !linkPanelOpen && <button type="button" className={styles.linkOpenBtn} onClick={openLinkPanel}>
                      {tt("ui.link.tournament.4020", "Link a tournament")}
                    </button>}
                </div>

                {myDrafts.filter(d => linkedTournaments.some(t => t.slug === d.tournament?.slug))
                  .map(d => <ResumeCard key={d.tournament.slug} draft={d} token={session?.user?.sessionToken} onGone={forgetDraft} />)}

                {mayRun && linkPanelOpen && <div className={styles.linkPanel}>
                    <div className={styles.linkPanelHead}>
                      <p className={styles.linkPanelTitle}>{tt("ui.tournaments.6ffe", "Your tournaments")}</p>
                      <button type="button" className={styles.linkPanelClose} onClick={() => setLinkPanelOpen(false)} aria-label={tt("ui.close.tournament.picker.66b4", "Close the tournament picker")}>
                        <MdOutlineClose />
                      </button>
                    </div>
                    {linkableLoading ? <p className={styles.linkPanelNote}>{tt("ui.loading.tournaments.bd01", "Loading your tournaments...")}</p> : linkable.length === 0 ? <p className={styles.linkPanelNote}>
                        {tt("ui.nothing.available.published.tournaments.0d00", "Nothing available. Published tournaments you created that are not\n                        already part of an event show up here.")}
                      </p> : <ul className={styles.linkList}>
                        {linkable.map(t => <li key={t.id} className={styles.linkRow}>
                            <div>
                              <p className={styles.linkRowName}>{t.name}</p>
                              <p className={styles.linkRowMeta}>
                                {t.game} · {formatDate(t.start_date)} ·{' '}
                                {Number(t.entry_fee_vc || 0) > 0 ? `${Number(t.entry_fee_vc).toLocaleString()} VC entry` : tx("Free entry")}
                              </p>
                            </div>
                            <button type="button" className={styles.linkRowBtn} disabled={linkBusyId === t.id} onClick={() => linkTournament(t.id)}>
                              {linkBusyId === t.id ? tx("Linking...") : 'Link'}
                            </button>
                          </li>)}
                      </ul>}
                  </div>}

                {linkError && <p className={styles.linkError}>{linkError}</p>}

                {tournamentsLoading ? <p className={styles.body}>{tt("ui.loading.tournaments.9a49", "Loading tournaments...")}</p> : linkedTournaments.length === 0 ? <div className={styles.emptyInner}>
                    <FaTrophy className={styles.emptyInnerIcon} />
                    <p className={styles.emptyInnerTitle}>{tt("ui.no.tournaments.linked.091e", "No tournaments linked.")}</p>
                    <p className={styles.emptyInnerSub}>
                      {mayRun ? tx("Link one above and it shows up here for attendees.") : tx("This event is a showcase, panel or concert.")}
                    </p>
                  </div> : <div className={styles.tournamentGrid}>
                    {linkedTournaments.map(t => <div key={t.id} className={styles.tournamentCard}>
                        <Link href={`/tournaments/${t.slug || t.id}`} className={styles.tournamentCardLink}>
                          <div className={styles.tournamentImgWrap}>
                            {(t.banner_image || t.banner) && <Image src={mediaUrl(t.banner_image || t.banner)} alt={t.name} fill sizes="(min-width: 1024px) 30vw, 100vw" style={{
                      objectFit: 'cover'
                    }} unoptimized />}
                          </div>
                          <div className={styles.tournamentBody}>
                            <p className={styles.tournamentGame}>{t.game}</p>
                            <p className={styles.tournamentName}>{t.name}</p>
                            <div className={styles.tournamentStats}>
                              <span>
                                <FaTrophy /> {prizeText(t)}
                              </span>
                              <span>
                                <FaUsers /> {slotsText(tt, t.current_participants, t.max_participants)}
                              </span>
                            </div>
                            {t.entry_covered_by_ticket ? <p className={styles.coveredNote}>
                                <IoTicketOutline /> {tt("ui.event.ticket.covers.entry.9cea", "Your event ticket covers entry")}
                              </p> : t.shared_ticketing ? <p className={styles.sharedNote}>
                                <IoTicketOutline /> {tt("ui.entry.free.event.ticket.6628", "Entry is free with an event ticket")}
                              </p> : null}
                          </div>
                        </Link>
                        {mayRun && <div className={styles.tournamentAdminRow}>
                            <button type="button" className={t.shared_ticketing ? styles.sharedToggleOn : styles.sharedToggleOff} disabled={linkBusyId === t.id} onClick={() => setSharedTicketing(t.id, !t.shared_ticketing)}>
                              {t.shared_ticketing ? tx("Shared ticketing on") : tx("Shared ticketing off")}
                            </button>
                            <button type="button" className={styles.unlinkBtn} disabled={linkBusyId === t.id} onClick={() => unlinkTournament(t.id)}>
                              {linkBusyId === t.id ? tx("Working...") : 'Unlink'}
                            </button>
                          </div>}
                      </div>)}
                  </div>}
              </div>}

            {/* MAP */}
            {activeTab === 'map' && <div className={styles.mapTab}>
                <div className={styles.ticketHeaderRow}>
                  <div>
                    <h2 className={styles.sectionTitle}>{tt("ui.venue.map.6100", "Venue map")}</h2>
                    <p className={styles.body}>
                      {tt("ui.floor.plan.venue.booths.fef3", "Floor plan of the venue. Stalls are colour-coded by zone.")}
                    </p>
                  </div>
                </div>
                <div className={styles.mapWrap}>
                  <svg className={styles.mapSvg} viewBox="0 0 100 100" preserveAspectRatio="none">
                    <rect x="0" y="0" width="100" height="100" className={styles.mapBg} />
                    {VENUE_BOOTHS.map(b => <g key={b.id}>
                        <rect x={b.x} y={b.y} width={b.w} height={b.h} className={`${styles.booth} ${styles['booth_' + b.type]}`} rx="0.6" />
                        <text x={b.x + b.w / 2} y={b.y + b.h / 2 + 1} className={styles.boothLabel} textAnchor="middle" dominantBaseline="middle">
                          {b.name}
                        </text>
                      </g>)}
                  </svg>
                  <div className={styles.mapLegend}>
                    {[{
                  type: 'stage',
                  label: 'Stage'
                }, {
                  type: 'esports',
                  label: 'Esports'
                }, {
                  type: 'vendor',
                  label: 'Stall'
                }, {
                  type: 'food',
                  label: 'Food'
                }, {
                  type: 'studio',
                  label: 'Studio'
                }, {
                  type: 'vip',
                  label: 'VIP'
                }, {
                  type: 'entry',
                  label: 'Entry'
                }].map(l => <span key={l.type} className={styles.legendItem}>
                        <span className={`${styles.legendSwatch} ${styles['booth_' + l.type]}`} />
                        {tx(l.label)}
                      </span>)}
                  </div>
                </div>
              </div>}
          </div>
        </div>
      </main>

      {canBuy && !holdsTicket && activeTab !== 'tickets' && !buyOpen && <BuyBar
        watch={`${activeTab}:${tickets.length}`} price={priceText}
        label={buyLabel} onPress={getTickets} />}
      <BottomMenu />

      {/* Buy ticket modal */}
      {buyOpen && buyTier && <div className={styles.modalOverlay} onPointerDown={markScrimDown} data-scrim="" onClick={e => {
      if (isScrimClick(e)) closeBuy();
    }}>
          <div className={styles.modal}>
            <div className={styles.modalHeader}>
              <h2 className={styles.modalTitle}>
                {buyStep === 3 ? tx("Ticket secured")
                  : Number(buyTier.price) === 0
                    ? tt('buy.titleFree', 'Get {tier}').replace('{tier}', buyTier.name)
                    : tt('buy.title', 'Buy {tier}').replace('{tier}', buyTier.name)}
              </h2>
              <button aria-label={tt('ui.close', 'Close')} className={styles.modalClose} onClick={closeBuy} type="button">
                <MdOutlineClose />
              </button>
            </div>

            {buyStep === 1 && <div className={styles.modalBody}>
                <p className={styles.modalLabel}>{tt("ui.quantity.44f6", "Quantity")}</p>
                {/* Capped where the server will refuse: the tier's own
                    per-address limit, the event's, or what is left. */}
                {(() => {
                  const ceiling = quantityCeiling(buyTier, askMaxPerEmail);
                  return (
                    <>
                      <div className={styles.qtyRow}>
                        <button className={styles.qtyBtn} onClick={() => setBuyQty(q => Math.max(1, q - 1))} type="button">-</button>
                        <span className={styles.qtyValue}>{buyQty}</span>
                        <button className={styles.qtyBtn} disabled={buyQty >= ceiling.max}
                                onClick={() => setBuyQty(q => Math.min(ceiling.max, q + 1))} type="button">+</button>
                      </div>
                      {ceiling.reason === 'tier' && <p className={styles.modalHint}>
                        {ceiling.max === 1
                          ? tt('guest.oneOfTierHint', 'One {tier} ticket per email address.').replace('{tier}', buyTier.name)
                          : tt('guest.maxOfTierHint', 'Up to {n} {tier} tickets per email address.').replace('{n}', ceiling.max).replace('{tier}', buyTier.name)}
                      </p>}
                      {ceiling.reason === 'event' && <p className={styles.modalHint}>
                        {ceiling.max === 1
                          ? tt('guest.oneEachHint', 'One ticket per email address for this event.')
                          : tt('guest.maxEachHint', 'Up to {n} per email address for this event.').replace('{n}', ceiling.max)}
                      </p>}
                      {ceiling.reason === 'left' && <p className={styles.modalHint}>
                        {tt('guest.onlyLeftHint', 'Only {n} left.').replace('{n}', ceiling.max)}
                      </p>}
                    </>
                  );
                })()}

                <div className={styles.confirmRow}>
                  <span className={styles.confirmLabel}>{tt("ui.tier.5bd4", "Tier")}</span>
                  <span className={styles.confirmValue}>{buyTier.name}</span>
                </div>
                {/* Which day, on the screen where the money is confirmed. It is
                    the last chance to notice you picked Day 1 when you meant
                    Day 2, and the gate is where you would otherwise find out. */}
                {buyTier.day && <div className={styles.confirmRow}>
                    <span className={styles.confirmLabel}>{tt('ticket.day', 'Day')}</span>
                    <span className={styles.confirmValue}>{formatDate(buyTier.day)}</span>
                  </div>}
                <div className={styles.confirmRow}>
                  <span className={styles.confirmLabel}>{tt("ui.price.3e82", "Price")}</span>
                  <span className={styles.confirmValue}>
                    {unitCost === 0 ? tt('tickets.free', 'Free') : `${formatNumber(unitCost)} VC x ${buyQty}`}
                  </span>
                </div>
                {/* Why the unit price is not the one on the card. A discount
                    applied in silence is indistinguishable from a mistake. */}
                {priced?.price_reason === 'group' && <div className={styles.confirmRow}>
                    <span className={styles.confirmLabel}>{tt('buy.groupApplied', 'Group rate')}</span>
                    <span className={styles.confirmValue}>
                      {tt('buy.groupSaving', 'Saves {amount} VC')
                        .replace('{amount}', formatNumber(
                          Math.max(0, (priced.list_unit_vc - priced.unit_vc) * buyQty)))}
                    </span>
                  </div>}
                {priced?.price_reason === 'early_bird' && <div className={styles.confirmRow}>
                    <span className={styles.confirmLabel}>{tt('buy.earlyBirdOver', 'Early price')}</span>
                    <span className={styles.confirmValue}>{tt('buy.earlyBirdEnded', 'Ended')}</span>
                  </div>}
                {/* A membership discount, on its own row rather than folded
                    into `price_reason`, because it stacks on top of whatever
                    the tier rule already decided. Somebody paying for a
                    membership should see it working; a discount that arrives
                    silently reads as the price having been wrong before. */}
                {priced?.member_discount_pct > 0 && <div className={styles.confirmRow}>
                    <span className={styles.confirmLabel}>
                      {tt('buy.memberDiscount', 'Member discount')}
                    </span>
                    <span className={styles.confirmValue}>
                      {tt('buy.memberSaving', '{pct}% off, saves {amount} VC')
                        .replace('{pct}', formatNumber(priced.member_discount_pct))
                        .replace('{amount}', formatNumber(
                          Math.max(0, priced.member_saving_vc || 0)))}
                    </span>
                  </div>}
                {/* The promo code. Quoted as it is typed; the row says what it
                    took off, or why it did not take. */}
                <label className={styles.modalField}>
                  <span className={styles.modalLabel}>{tt('buy.promoLabel', 'Promo code')}</span>
                  <input className={styles.modalInput} value={promoCode}
                         placeholder={tt('buy.promoPlaceholder', 'If you have one')}
                         autoCapitalize="characters" autoCorrect="off" spellCheck={false}
                         onChange={e => setPromoCode(e.target.value)} />
                </label>
                {priced?.promo?.applied && <div className={styles.confirmRow}>
                    <span className={styles.confirmLabel}>{priced.promo.code}</span>
                    <span className={styles.confirmValue}>
                      {priced.promo.saving_vc > 0
                        ? tt('buy.promoSaving', 'Saves {amount} VC').replace('{amount}', formatNumber(priced.promo.saving_vc))
                        : tt('buy.promoNoCoin', '{ngn} naira off, under a whole coin at this quantity').replace('{ngn}', formatNumber(priced.promo.saving_ngn))}
                    </span>
                  </div>}
                {priced?.promo && !priced.promo.applied && <p className={styles.modalHint}>
                    {tt(`api.${priced.promo.error}`, tt('buy.promoNotTaken', 'That code cannot be used here.'))}
                  </p>}
                {fee.bearer === 'buyer' && feeCost > 0 && <div className={styles.confirmRow}>
                    <span className={styles.confirmLabel}>{tt('buy.serviceFee', 'Service fee')}</span>
                    <span className={styles.confirmValue}>{formatNumber(feeCost)} VC</span>
                  </div>}
                <div className={styles.confirmRow}>
                  <span className={styles.confirmLabel}>{tt("ui.total.b259", "Total")}</span>
                  <span className={`${styles.confirmValue} ${styles.confirmGreen}`}>
                    {totalCost === 0 ? tt('tickets.free', 'Free') : `${formatNumber(totalCost)} VC`}
                  </span>
                </div>
                {quoteError && !priced && <p className={styles.modalError}>
                    {tt('buy.quoteFailed',
                      'We could not confirm the price just now. Try again in a moment.')}
                  </p>}
                {walletBalance !== null && totalCost > 0 && <div className={styles.confirmRow}>
                    <span className={styles.confirmLabel}>{tt("ui.wallet.balance.f6c5", "Wallet balance")}</span>
                    <span className={styles.confirmValue}>
                      {walletBalance.toLocaleString()} VC
                    </span>
                  </div>}

                {askPerOrder.length > 0 && <div className={styles.askBlock}>
                    <CheckoutFieldList fields={askPerOrder} values={buyAnswers}
                      onChange={(fid, value) => setBuyAnswers(a => ({ ...a, [fid]: value }))} />
                  </div>}

                {askPerTicket.length > 0 && buyPeople.map((person, index) => <div key={index} className={styles.askBlock}>
                      {buyQty > 1 && <p className={styles.modalLabel}>
                        {tt('guest.ticketN', 'Ticket {n}').replace('{n}', index + 1)}
                      </p>}
                      <CheckoutFieldList fields={askPerTicket} values={person.answers}
                        onChange={(fid, value) => setBuyAnswer(index, fid, value)} />
                    </div>)}

                <CheckoutGames eventRef={id} value={buyGames} onChange={ids => {
                  setBuyGames(ids);
                  rememberPicks(id, ids);
                }} />

                {buyError && <p className={styles.modalError}>{buyError}</p>}

                <button className={`${styles.modalPrimaryBtn} redBTN`} onClick={() => {
              const missing = missingRequired(askFields, buyAnswers, buyPeople);
              if (missing) {
                setBuyError(tt('guest.answerNeeded', '{label} is needed.')
                  .replace('{label}', missing.label));
                return;
              }
              setBuyError('');
              // Past the questions and looking at the price. Everything before
              // this is interest; this is intent, and the drop from here to a
              // ticket is a checkout problem rather than a marketing one.
              track(id, 'checkout_start');
              setBuyStep(2);
            }} type="button">
                  {tt("ui.continue.2e02", "Continue")}
                </button>
              </div>}

            {buyStep === 2 && <div className={styles.modalBody}>
                <p className={styles.body} style={{
            marginBottom: '0.5rem'
          }}>
                  {totalCost === 0 ? tt('buy.confirmFree', 'Your free ticket for') : tt("ui.confirm.payment.19b4", "Confirm payment for")} <strong>{event.name}</strong> - {buyTier.name} × {buyQty}.
                </p>
                {feeCost > 0 && <>
                  <div className={styles.confirmRow}>
                    <span className={styles.confirmLabel}>{tt('buy.ticketsLine', 'Tickets')}</span>
                    <span className={styles.confirmValue}>{ticketsCost.toLocaleString(appLocale())} VC</span>
                  </div>
                  <div className={styles.confirmRow}>
                    <span className={styles.confirmLabel}>{tt('buy.serviceFee', 'Service fee')}</span>
                    <span className={styles.confirmValue}>{feeCost.toLocaleString(appLocale())} VC</span>
                  </div>
                </>}
                {totalCost > 0 && <>
                <div className={styles.confirmRow}>
                  <span className={styles.confirmLabel}>{tt("ui.pay.2d77", "You pay")}</span>
                  <span className={`${styles.confirmValue} ${styles.confirmGreen}`}>
                    {totalCost.toLocaleString()} VC
                  </span>
                </div>
                <div className={styles.confirmRow}>
                  <span className={styles.confirmLabel}>{tt("ui.method.8830", "Method")}</span>
                  <span className={styles.confirmValue}>{tt("ui.v.ent.wallet.2bc6", "V-ENT Wallet")}</span>
                </div>
                </>}
                {totalCost > 0 && <div className={styles.confirmRow} style={{
            display: 'block'
          }}>
                    <label className={styles.confirmLabel} htmlFor="event-buy-pin">{tt("ui.wallet.pin.2cdf", "Wallet PIN")}</label>
                    <PinInput id="event-buy-pin" maxLength={6} className={styles.pinInput} placeholder="••••" value={buyPin} onChange={e => setBuyPin(e.target.value.replace(/\D/g, '').slice(0, 6))} />
                  </div>}
                {buyError && <p className={styles.modalError}>{buyError}</p>}

                {/* CEO, 13 September 2026: nobody has to go and buy VENT COINS
                    before they can buy a ticket. The card covers whatever the
                    wallet is short, at the price confirmed above, and the buy
                    carries on here. */}
                {totalCost > 0 && <Promises list={promises} />}
                <PayShortfall needVc={totalCost} purpose="ticket"
                  token={session?.user?.sessionToken}
                  resume={{ door: 'ticket', tier: buyTier?.id, qty: buyQty }}
                  onPaid={() => {
                    setBuyError('');
                    loadWallet();
                  }} />

                <button className={`${styles.modalPrimaryBtn} redBTN`} onClick={handleBuy} disabled={buyLoading} type="button">
                  {buyLoading ? tx("Processing…") : totalCost === 0 ? tt('buy.getFree', 'Get my free ticket') : tx("Pay with wallet")}
                </button>
                <button className={styles.modalSecondaryBtn} onClick={() => setBuyStep(1)} type="button">
                  {tt("ui.back.b52b", "Back")}
                </button>
              </div>}

            {buyStep === 3 && <div className={styles.modalBody}>
                <div className={styles.successIcon}>
                  <FaCheckCircle />
                </div>
                <p className={styles.successTitle}>{totalCost === 0 ? tt('buy.ticketSecured', 'Ticket secured') : tt("ui.payment.successful.8ea2", "Payment successful")}</p>
                <p className={styles.successSub}>
                  {tt('buy.successLine', '{n} × {tier} for {event}')
                    .replace('{n}', formatNumber(buyQty))
                    .replace('{tier}', buyTier.name)
                    .replace('{event}', event.name)}
                </p>
                {buyResult?.qr_code && <p className={styles.qrCode}>QR: {buyResult.qr_code}</p>}
                {totalCost > 0 && typeof buyResult?.new_balance === 'number' && <p className={styles.successSub}>
                    {tt("ui.new.balance.7b25", "New balance:")} {Number(buyResult.new_balance).toLocaleString()} VC
                  </p>}
                <GamesJoinedNote rows={buyResult?.games} onOpenGames={() => {
                  closeBuy();
                  openTab('games');
                }} />
                <Link href="/events/my-tickets" className={`${styles.modalPrimaryBtn} redBTN`} style={{
            display: 'inline-flex',
            justifyContent: 'center',
            textDecoration: 'none'
          }}>
                  {tt("ui.view.my.tickets.af51", "View my tickets")}
                </Link>
                <button className={styles.modalSecondaryBtn} onClick={closeBuy} type="button">
                  {tt("ui.close.bbfa", "Close")}
                </button>
              </div>}
          </div>
        </div>}
    </div>;
};
const ViewEvent = () => {
  const tt = useT();
  return <Suspense fallback={<div className={styles.pageContainer}>
        <Header />
        <MobileHeader />
        <main className={styles.mainContainer}>
          <Sidebar />
          <div className={styles.rightPaneContainer}>
            <p className={styles.stateText}>{tt("ui.loading.event.8f12", "Loading event…")}</p>
          </div>
        </main>
        <BottomMenu />
      </div>}>
    <ViewEventContent />
  </Suspense>;
};
// The old `?id=` address. It renders nothing itself any more: it resolves the
// record, learns its name, and replaces itself with the named address. The
// component above is still the one implementation - `/events/[slug]` imports it.
//
// Kept rather than deleted because this address has been shared and
// bookmarked, and the slug rule says every address a thing has ever had keeps
// working. See src/components/legacy-id-route/LegacyIdRoute.js.
const ViewEventLegacy = () => (
  <Suspense fallback={<div style={{ minHeight: '100vh', backgroundColor: '#131316' }} />}>
    <LegacyIdRoute
      resolve={async id => {
        const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/event/view-event/${id}/`);
      const body = await res.json().catch(() => null);
      // See the tournament note below: an event nests under `data.event`.
      return body?.data?.event?.slug || body?.data?.slug || null;
      }}
      to={slug => `/events/${encodeURIComponent(slug)}`}
      fallback="/events"
    />
  </Suspense>
);

export default ViewEventLegacy;