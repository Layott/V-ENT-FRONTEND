'use client';

import RatingLine from '@/components/reviews/RatingLine';
import { appLocale } from '@/lib/appLocale';
import { eventCurrency, formatPrice } from '@/lib/eventMoney';
import { useAutoRefresh } from '@/lib/useLiveData';
import { apiMessage } from '@/lib/apiMessage';
import ErrorState from '@/components/error-state/ErrorState';
import { mediaUrl } from '@/lib/mediaUrl';
import { useState, useEffect, useMemo, useCallback, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { useViewer } from '@/lib/gating';
import Link from 'next/link';
import Image from '@/components/media-image/MediaImage';
import { CiSearch } from 'react-icons/ci';
import { TiArrowSortedDown } from 'react-icons/ti';
import { HiPlus } from 'react-icons/hi';
import { MdOutlineClose, MdOutlineEvent } from 'react-icons/md';
import { IoCalendarOutline, IoGlobeOutline, IoLocationOutline, IoTicketOutline } from 'react-icons/io5';
import { FaUsers, FaFire } from 'react-icons/fa';
import Header from '@/components/header/Header';
import MobileHeader from '@/components/mobile-header/MobileHeader';
import Sidebar from '@/components/sidebar/Sidebar';
import BottomMenu from '@/components/bottom-menu/BottomMenu';
import { extractEventList } from '@/components/events/normalizeEvents';
import styles from './events.module.css';
import { useT } from '@/i18n/LanguageProvider';
import { useTx } from '@/i18n/LanguageProvider';
import DateField from '@/components/date-field/DateField';
import Tag from '@/components/tag/Tag';
import { eventTypeLabel } from '@/lib/labels';
import { plural } from '@/lib/plural';
import { fuzzyMatches } from '@/lib/fuzzy';
import { formatNumber } from '@/lib/datetime';
const TABS = [{
  id: 'all',
  label: 'All'
}, {
  id: 'featured',
  label: 'Featured'
}, {
  id: 'upcoming',
  label: 'Upcoming'
}, {
  id: 'weekend',
  label: 'This Weekend'
}, {
  id: 'anime',
  label: 'Anime'
}, {
  id: 'esports',
  label: 'Esports'
}, {
  id: 'concerts',
  label: 'Concerts'
}];
const TYPE_OPTIONS = [{
  id: '',
  label: 'All types'
}, {
  id: 'virtual',
  label: 'Virtual'
}, {
  id: 'physical',
  label: 'Physical'
}, {
  id: 'hybrid',
  label: 'Hybrid'
}];
const PRICE_OPTIONS = [{
  id: '',
  label: 'Any price'
}, {
  id: 'free',
  label: 'Free'
}, {
  id: 'low',
  label: 'Under 5,000'
}, {
  id: 'mid',
  label: '5,000 - 25,000'
}, {
  id: 'high',
  label: '25,000+'
}];
const isThisWeekend = iso => {
  if (!iso) return false;
  const d = new Date(iso);
  const day = d.getDay();
  const today = new Date();
  const diff = (d.getTime() - today.getTime()) / (1000 * 60 * 60 * 24);
  return diff >= -1 && diff <= 9 && (day === 5 || day === 6 || day === 0);
};
const formatDate = iso => {
  if (!iso) return '-';
  return new Date(iso).toLocaleDateString(appLocale(), {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  });
};
const priceTier = event => {
  const tiers = event.ticket_types || [];
  if (!tiers.length) return {
    lo: 0,
    hi: 0,
    label: 'Free'
  };
  const prices = tiers.map(t => Number(t.price || 0));
  const lo = Math.min(...prices);
  const hi = Math.max(...prices);
  if (lo === 0 && hi === 0) return {
    lo: 0,
    hi: 0,
    label: 'Free'
  };
  // In the currency the event is priced in (inbox 642): a Glasgow event
  // reads in pounds, a Lagos one in naira.
  const code = eventCurrency(event);
  if (lo === hi) return {
    lo,
    hi,
    label: formatPrice(lo, code, appLocale())
  };
  return {
    lo,
    hi,
    label: `${formatPrice(lo, code, appLocale())} - ${formatPrice(hi, code, appLocale())}`
  };
};
const tagFor = event => {
  const name = (event.name || '').toLowerCase();
  if (name.includes('anime') || name.includes('manga')) return 'anime';
  if (name.includes('concert') || name.includes('music') || name.includes('live')) return 'concerts';
  return 'esports';
};
const EventsListingContent = () => {
  const tx = useTx();
  const tt = useT();
  const viewer = useViewer();
  const router = useRouter();
  const searchParams = useSearchParams();
  const {
    data: session
  } = useSession();
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  // "No events match these filters" is for an empty list, never for a request
  // that did not come back.
  const [loadError, setLoadError] = useState(null);
  const initialTab = searchParams.get('tab') || 'all';
  const initialType = searchParams.get('type') || '';
  const initialQuery = searchParams.get('q') || '';
  const initialLocation = searchParams.get('loc') || '';
  const initialPrice = searchParams.get('price') || '';
  const initialFrom = searchParams.get('from') || '';
  const initialTo = searchParams.get('to') || '';
  const [activeTab, setActiveTab] = useState(initialTab);
  const [typeFilter, setTypeFilter] = useState(initialType);
  const [searchQuery, setSearchQuery] = useState(initialQuery);
  const [locationFilter, setLocationFilter] = useState(initialLocation);
  const [priceFilter, setPriceFilter] = useState(initialPrice);
  const [dateFrom, setDateFrom] = useState(initialFrom);
  const [dateTo, setDateTo] = useState(initialTo);
  const [showFilters, setShowFilters] = useState(false);
  const authHeaders = useCallback(() => ({
    Authorization: `Bearer ${session?.user?.sessionToken || ''}`,
    'Content-Type': 'application/json'
  }), [session?.user?.sessionToken]);

  // Fetch events
  // Keeps itself current. The loader lives inside its effect and shares a
  // closure with it, so the loop bumps a counter the effect depends on rather
  // than the loader being hoisted out. `quiet` is the important half: without
  // it a refresh would put the loading state back over content somebody is
  // reading, every interval, for ever.
  const [refreshTick, setRefreshTick] = useState(0);
  useAutoRefresh(() => setRefreshTick(t => t + 1), [], { interval: 30000 });

  const fetchEvents = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/event/get-all-events/`, {
        headers: authHeaders()
      });
      const data = await res.json();
      if (data.status === 'success') {
        // Handles both the mock shape ({ events, featured, upcoming, by_game })
        // and the real backend shape ({ featured, upcoming, by_game } with thin
        // field names). extractEventList merges + normalizes to the canonical
        // shape the cards below expect.
        setEvents(extractEventList(data.data));
        setLoadError(null);
      } else {
        setLoadError(apiMessage(tt, data, 'events.loadFailed', 'The events did not load.'));
      }
    } catch (err) {
      setLoadError(apiMessage(tt, err, 'events.loadFailed', 'The events did not load.'));
    } finally {
      setLoading(false);
    }
  }, [authHeaders, tt]);
  useEffect(() => {
    fetchEvents(refreshTick > 0);
  }, [fetchEvents, refreshTick]);

  // Sync URL params when filters change
  useEffect(() => {
    const params = new URLSearchParams();
    if (activeTab && activeTab !== 'all') params.set('tab', activeTab);
    if (typeFilter) params.set('type', typeFilter);
    if (searchQuery) params.set('q', searchQuery);
    if (locationFilter) params.set('loc', locationFilter);
    if (priceFilter) params.set('price', priceFilter);
    if (dateFrom) params.set('from', dateFrom);
    if (dateTo) params.set('to', dateTo);
    const qs = params.toString();
    router.replace(qs ? `/events?${qs}` : '/events', {
      scroll: false
    });
  }, [activeTab, typeFilter, searchQuery, locationFilter, priceFilter, dateFrom, dateTo, router]);
  const filtered = useMemo(() => {
    let out = [...events];

    // Tab filtering
    if (activeTab === 'featured') {
      out = out.filter((e, i) => i < 3 || e.is_featured);
    } else if (activeTab === 'upcoming') {
      out = out.filter(e => e.status === 'upcoming' || new Date(e.start_date) > new Date());
    } else if (activeTab === 'weekend') {
      out = out.filter(e => isThisWeekend(e.start_date));
    } else if (activeTab === 'anime' || activeTab === 'esports' || activeTab === 'concerts') {
      out = out.filter(e => tagFor(e) === activeTab);
    }

    // Type filter
    if (typeFilter) out = out.filter(e => e.event_type === typeFilter);

    // Location filter
    if (locationFilter) {
      const q = locationFilter.toLowerCase();
      out = out.filter(e => fuzzyMatches(q, e.location));
    }

    // Date range
    if (dateFrom) {
      const from = new Date(dateFrom).getTime();
      out = out.filter(e => new Date(e.start_date).getTime() >= from);
    }
    if (dateTo) {
      const to = new Date(dateTo).getTime();
      out = out.filter(e => new Date(e.start_date).getTime() <= to);
    }

    // Price filter
    if (priceFilter) {
      out = out.filter(e => {
        const {
          lo,
          hi
        } = priceTier(e);
        if (priceFilter === 'free') return lo === 0 && hi === 0;
        if (priceFilter === 'low') return lo < 5000;
        if (priceFilter === 'mid') return lo >= 5000 && lo <= 25000;
        if (priceFilter === 'high') return lo > 25000;
        return true;
      });
    }

    // Search
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      out = out.filter(e => fuzzyMatches(q, e.name) || fuzzyMatches(q, e.location) || fuzzyMatches(q, e.description));
    }
    return out;
  }, [events, activeTab, typeFilter, locationFilter, priceFilter, dateFrom, dateTo, searchQuery]);
  const featured = useMemo(() => events.slice(0, 3), [events]);
  // A short list first, then "Show more" (CEO, 12 November 2026, inbox 594-6):
  // on a phone the whole list ran to 3,021px on a first visit. Any change of
  // tab, filter or search starts the count again.
  const PAGE = 8;
  const [shown, setShown] = useState(PAGE);
  useEffect(() => {
    setShown(PAGE);
  }, [activeTab, typeFilter, searchQuery, locationFilter, priceFilter, dateFrom, dateTo]);
  const visible = useMemo(() => filtered.slice(0, shown), [filtered, shown]);
  // A picture, or nothing: a card for an event with no banner leads with its
  // type and name instead of drawing an empty dark block (inbox 594-5). A
  // banner whose file does not load is treated the same: the first walk found
  // four stored paths with nothing behind them, each still a dark block.
  const [failedPics, setFailedPics] = useState({});
  const pictureOf = e => failedPics[e.id] ? null : e.banner_image || e.banner || null;
  const pictureFailed = e => () => setFailedPics(f => ({ ...f, [e.id]: true }));
  const clearFilters = () => {
    setTypeFilter('');
    setLocationFilter('');
    setPriceFilter('');
    setDateFrom('');
    setDateTo('');
    setSearchQuery('');
  };
  const hasActiveFilters = typeFilter || locationFilter || priceFilter || dateFrom || dateTo || searchQuery;
  return <div className={styles.pageContainer}>
      <Header />
      <MobileHeader />

      <main className={styles.mainContainer}>
        <Sidebar />

        <div className={styles.rightPaneContainer}>
          {/* Page header */}
          <div className={styles.pageHeader}>
            <div>
              <h1 className={styles.pageTitle}>
                <MdOutlineEvent className={styles.titleIcon} /> {tt("ui.events.c549", "Events")}
              </h1>
              <p className={styles.pageSub}>
                {tt('events.pageSub2', 'Concerts, anime cons, esports finals and conventions: find your next event.')}
              </p>
            </div>

            {/* What needs an account is shown to somebody who has one; a
                stranger gets one plain way in (Apple review P060-10). Nothing
                is decided while the session is still resolving. */}
            {viewer.signedIn && <div className={styles.headerActions}>
              <Link href="/events/my-tickets" className={styles.ticketsBtn}>
                <IoTicketOutline /> {tt("ui.my.tickets.5394", "My tickets")}
              </Link>
              <Link href="/events/my-events" className={styles.ticketsBtn}>
                {tt("myEvents.title", "My events")}
              </Link>
              <Link href="/events/create-event" className={`${styles.createBtn} redBTN`}>
                <HiPlus /> {tt("ui.create.event.b8d8", "Create event")}
              </Link>
            </div>}
            {!viewer.loading && !viewer.signedIn && <div className={styles.headerActions}>
              <Link href="/login?next=/events/create-event" className={styles.ticketsBtn}>
                {tt('events.signInToCreate', 'Sign in to create an event')}
              </Link>
            </div>}
          </div>

          {/* Featured spotlight */}
          {featured.length > 0 && <div className={styles.featuredSection}>
              <div className={styles.featuredHeader}>
                <h2 className={styles.sectionTitle}>
                  <FaFire className={styles.fireIcon} /> {tt("ui.featured.ae31", "Featured")}
                </h2>
              </div>
              <div className={styles.featuredGrid}>
                {featured.map((e, i) => {
              const tier = priceTier(e);
              const picture = pictureOf(e);
              return <Link key={e.id} href={`/events/${e.slug || e.id}`} className={`${styles.featuredCard} ${i === 0 ? styles.featuredCardLarge : ''} ${picture ? '' : styles.featuredCardText}`}>
                      {picture ? <div className={styles.featuredImgWrap}>
                        <Image src={mediaUrl(picture)} alt={e.name} fill sizes="(min-width: 1024px) 33vw, 100vw" style={{
                    objectFit: 'cover'
                  }} unoptimized onError={pictureFailed(e)} />
                        <div className={styles.featuredOverlay} />
                        <Tag className={styles.typeTag} on="card">{eventTypeLabel(tt, e.event_type)}</Tag>
                      </div> : null}
                      <div className={styles.featuredBody}>
                        {!picture && <Tag className={styles.typeTagInline} on="card">{eventTypeLabel(tt, e.event_type)}</Tag>}
                        <h2 className={styles.featuredTitle}>{e.name}</h2>
                        <div className={styles.featuredMeta}>
                          <span className={styles.metaItem}>
                            <IoCalendarOutline /> {formatDate(e.start_date)}
                          </span>
                          {/* Where, or that it is online: an online event has no pin (inbox 588). */}
                          {e.location ? <span className={styles.metaItem}>
                            <IoLocationOutline /> {e.location}
                          </span> : e.event_type === 'virtual' && <span className={styles.metaItem}>
                            <IoGlobeOutline /> {tt('site.online', 'Online')}
                          </span>}
                        </div>
                        <div className={styles.featuredFooter}>
                          <span className={styles.priceLabel}>{tx(tier.label)}</span>
                          <RatingLine rating={e.rating} />
                          {/* A count of nobody is noise; it shows once somebody is
                              going (design review, inbox 629). */}
                          {Number(e.attendees_count) > 0 && <span className={styles.attendingChip}>
                            <FaUsers /> {formatNumber(e.attendees_count)} {tt("ui.attending.5ae7", "attending")}
                          </span>}
                        </div>
                      </div>
                    </Link>;
            })}
              </div>
            </div>}

          {/* Tabs */}
          <div className={styles.tabRow} data-edge-fade="" suppressHydrationWarning>
            {TABS.map(t => <button key={t.id} className={`${styles.tabBtn} ${activeTab === t.id ? styles.tabBtnActive : ''}`} onClick={() => setActiveTab(t.id)} type="button">
                {tx(t.label)}
              </button>)}
          </div>

          {/* Search + filter toggle */}
          <div className={styles.controlsRow}>
            <div className={styles.searchBar}>
              <CiSearch className={styles.searchIcon} />
              <input type="text" placeholder={tt("ui.search.events.venues.descriptions.4ce1", "Search events, venues, descriptions…")} value={searchQuery} onChange={e => setSearchQuery(e.target.value)} className={styles.searchInput} />
            </div>
            <button className={`${styles.filterToggle} ${showFilters ? styles.filterToggleActive : ''}`} onClick={() => setShowFilters(s => !s)} type="button">
              {tt("ui.filters.96e5", "Filters")}
              {hasActiveFilters ? <span className={styles.filterDot} /> : null}
            </button>
            {hasActiveFilters && <button className={styles.clearBtn} onClick={clearFilters} type="button">
                <MdOutlineClose /> {tt("ui.clear.719e", "Clear")}
              </button>}
          </div>

          {/* Filter panel */}
          {showFilters && <div className={styles.filterPanel}>
              <div className={styles.filterField}>
                <label className={styles.filterLabel}>{tt("ui.type.3deb", "Type")}</label>
                <div className={styles.selectWrap}>
                  <select value={typeFilter} onChange={e => setTypeFilter(e.target.value)} className={styles.select}>
                    {TYPE_OPTIONS.map(o => <option key={o.id} value={o.id}>{tx(o.label)}</option>)}
                  </select>
                  <TiArrowSortedDown className={styles.selectCaret} />
                </div>
              </div>

              <div className={styles.filterField}>
                <label className={styles.filterLabel}>{tt("ui.location.d219", "Location")}</label>
                <input type="text" placeholder={tt("ui.e.g.lagos.81a0", "e.g. Lagos")} className={styles.filterInput} value={locationFilter} onChange={e => setLocationFilter(e.target.value)} />
              </div>

              <div className={styles.filterField}>
                <label className={styles.filterLabel}>{tt("ui.price.3e82", "Price")}</label>
                <div className={styles.selectWrap}>
                  <select value={priceFilter} onChange={e => setPriceFilter(e.target.value)} className={styles.select}>
                    {PRICE_OPTIONS.map(o => <option key={o.id} value={o.id}>{tx(o.label)}</option>)}
                  </select>
                  <TiArrowSortedDown className={styles.selectCaret} />
                </div>
              </div>

              <div className={styles.filterField}>
                <label className={styles.filterLabel}>{tt("ui.from.3f66", "From")}</label>
                <DateField value={dateFrom} onChange={e => setDateFrom(e.target.value)} className={styles.filterInput} />
              </div>

              <div className={styles.filterField}>
                <label className={styles.filterLabel}>{tt("ui.text.ae79", "To")}</label>
                <DateField value={dateTo} onChange={e => setDateTo(e.target.value)} className={styles.filterInput} />
              </div>
            </div>}

          {/* Card grid */}
          <div className={styles.gridSection}>
            <div className={styles.gridHeader}>
              <h2 className={styles.sectionTitle}>
                {/* One sentence per tab: a label glued to a translated word read "All événements" (inbox 380). */}
                {tt(`events.heading.${activeTab}`, `${TABS.find(t => t.id === activeTab)?.label || 'All'} events`)}
              </h2>
              <span className={styles.resultCount}>
                {loading ? tx("Loading…") : loadError && events.length === 0 ? '' : plural(tt, filtered.length, 'count.resultOne', '{n} result', 'count.result', '{n} results')}
              </span>
            </div>

            {loading ? <div className={styles.skeletonGrid}>
                {Array.from({
              length: 6
            }).map((_, i) => <div key={i} className={styles.skeletonCard} />)}
              </div> : loadError && events.length === 0 ? <ErrorState message={loadError} onRetry={() => fetchEvents()} /> : filtered.length === 0 ? <div className={styles.emptyState}>
                <MdOutlineEvent className={styles.emptyIcon} />
                {/* Three different empties. "No events match these filters"
                    with nothing filtered told a first visitor they had done
                    something (seen on the Android emulator, inbox 629; the
                    tournaments list had the same fault). */}
                {hasActiveFilters ? <>
                  <p className={styles.emptyTitle}>{tt("ui.no.events.match.these.5242", "No events match these filters.")}</p>
                  <p className={styles.emptySub}>{tt("ui.try.clearing.filters.pick.db0d", "Try clearing filters or pick a different tab.")}</p>
                  <button className={`${styles.emptyBtn} quietBTN`} onClick={clearFilters} type="button">
                    {tt("ui.clear.filters.4122", "Clear filters")}
                  </button>
                </> : activeTab && activeTab !== 'all' ? <>
                  <p className={styles.emptyTitle}>{tt('events.noneOnTab', 'Nothing on this tab yet')}</p>
                  <p className={styles.emptySub}>{tt('events.noneOnTabSub', 'Pick All to see every published event.')}</p>
                </> : <>
                  <p className={styles.emptyTitle}>{tt('events.noneYet', 'No events here yet')}</p>
                  <p className={styles.emptySub}>{tt('events.noneYetSub', 'When an organiser publishes one, it shows here. You can also run your own.')}</p>
                </>}
              </div> : <>
              <div className={styles.cardGrid}>
                {visible.map(e => {
              const tier = priceTier(e);
              const picture = pictureOf(e);
              return <Link key={e.id} href={`/events/${e.slug || e.id}`} className={`${styles.eventCard} ${picture ? '' : styles.eventCardText}`}>
                      {picture ? <div className={styles.cardImgWrap}>
                        <Image src={mediaUrl(picture)} alt={e.name} fill sizes="(min-width: 1440px) 25vw, (min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw" style={{
                    objectFit: 'cover'
                  }} unoptimized onError={pictureFailed(e)} />
                        <Tag className={styles.typeTag} on="card">{eventTypeLabel(tt, e.event_type)}</Tag>
                      </div> : null}
                      <div className={styles.cardBody}>
                        {!picture && <Tag className={styles.typeTagInline} on="card">{eventTypeLabel(tt, e.event_type)}</Tag>}
                        <h2 className={styles.cardTitle}>{e.name}</h2>
                        <div className={styles.cardMetaRow}>
                          <span className={styles.metaItem}>
                            <IoCalendarOutline /> {formatDate(e.start_date)}
                          </span>
                          {/* Where, or that it is online: an online event has no pin (inbox 588). */}
                          {e.location ? <span className={styles.metaItem}>
                            <IoLocationOutline /> {e.location}
                          </span> : e.event_type === 'virtual' && <span className={styles.metaItem}>
                            <IoGlobeOutline /> {tt('site.online', 'Online')}
                          </span>}
                        </div>
                        <div className={styles.cardFooter}>
                          <span className={styles.priceLabel}>{tx(tier.label)}</span>
                          <RatingLine rating={e.rating} />
                          {Number(e.attendees_count) > 0 && <span className={styles.attendingChip}>
                            <FaUsers /> {formatNumber(e.attendees_count)} {tt("ui.attending.5ae7", "attending")}
                          </span>}
                        </div>
                      </div>
                    </Link>;
            })}
              </div>
              {filtered.length > visible.length && <div className={styles.moreRow}>
                  <span className={styles.resultCount}>
                    {tt('events.showingOf', 'Showing {n} of {total}').replace('{n}', visible.length).replace('{total}', filtered.length)}
                  </span>
                  <button type="button" className={`${styles.moreBtn} quietBTN`} onClick={() => setShown(n => n + PAGE)}>
                    {tt('events.showMore', 'Show more')}
                  </button>
                </div>}
              </>}
          </div>
        </div>
      </main>

      <BottomMenu />
    </div>;
};
const Events = () => {
  const tt = useT();
  return <Suspense fallback={<div className={styles.pageContainer}>
        <Header />
        <MobileHeader />
        <main className={styles.mainContainer}>
          <Sidebar />
          <div className={styles.rightPaneContainer}>
            <p className={styles.stateText}>{tt("ui.loading.events.b467", "Loading events…")}</p>
          </div>
        </main>
        <BottomMenu />
      </div>}>
    <EventsListingContent />
  </Suspense>;
};
export default Events;