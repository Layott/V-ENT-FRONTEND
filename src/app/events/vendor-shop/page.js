'use client';

import RatingLine from '@/components/reviews/RatingLine';

import { appLocale } from '@/lib/appLocale';
import { useAutoRefresh } from '@/lib/useLiveData';
import { apiMessage } from '@/lib/apiMessage';
import ErrorState from '@/components/error-state/ErrorState';
import { mediaUrl } from '@/lib/mediaUrl';
import { useState, useEffect, useCallback, useMemo, useRef, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import Link from 'next/link';
import Image from '@/components/media-image/MediaImage';
import { FiShoppingCart, FiSearch } from 'react-icons/fi';
import { FaStore, FaFire, FaCheckCircle } from 'react-icons/fa';
import { IoLocationOutline, IoArrowBack } from 'react-icons/io5';
import { TiArrowSortedDown } from 'react-icons/ti';
import { MdOutlineClose } from 'react-icons/md';
import Header from '@/components/header/Header';
import MobileHeader from '@/components/mobile-header/MobileHeader';
import BottomMenu from '@/components/bottom-menu/BottomMenu';
import Sidebar from '@/components/sidebar/Sidebar';
import styles from './vendor-shop.module.css';
import { useT } from '@/i18n/LanguageProvider';
import { useTx } from '@/i18n/LanguageProvider';
import { fuzzyMatches } from '@/lib/fuzzy';
import { markScrimDown, isScrimClick } from '@/lib/scrim';
import { plural } from '@/lib/plural';
const CART_STORAGE_KEY = eventId => `vendor_cart_${eventId || 'unknown'}`;
const VendorShopContent = ({
  slug: slugFromPath
}) => {
  const tx = useTx();
  const tt = useT();
  const router = useRouter();
  const searchParams = useSearchParams();
  const {
    data: session
  } = useSession();
  const initialEventId = slugFromPath || searchParams.get('id') || '';
  const [events, setEvents] = useState([]);
  const [eventId, setEventId] = useState(initialEventId);
  const [vendors, setVendors] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');

  // Cart state - local to vendor-shop session, persisted in localStorage per event.
  const [cart, setCart] = useState([]);
  const [cartOpen, setCartOpen] = useState(false);
  // What just happened, on the page rather than in a browser alert.

  // Featured product modal
  const [activeProduct, setActiveProduct] = useState(null);
  const authHeaders = useCallback(() => ({
    Authorization: `Bearer ${session?.user?.sessionToken || ''}`,
    'Content-Type': 'application/json'
  }), [session?.user?.sessionToken]);

  // Load events for selector
  // Keeps itself current. The loader lives inside its effect and shares a
  // closure with it, so the loop bumps a counter the effect depends on rather
  // than the loader being hoisted out. `quiet` is the important half: without
  // it a refresh would put the loading state back over content somebody is
  // reading, every interval, for ever.
  const [refreshTick, setRefreshTick] = useState(0);
  useAutoRefresh(() => setRefreshTick(t => t + 1), [], { interval: 30000 });

  useEffect(() => {
    const quiet = refreshTick > 0;
    const fetchEvents = async () => {
      try {
        const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/event/get-all-events/`, {
          headers: authHeaders()
        });
        const data = await res.json();
        if (data.status === 'success') {
          const list = data.data.events || data.data.upcoming || (Array.isArray(data.data) ? data.data : []);
          setEvents(list);
          if (!eventId && list.length) {
            setEventId(list[0].slug || String(list[0].id));
          }
        }
      } catch (err) {
        console.error('Events fetch error:', err);
      }
    };
    fetchEvents();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Load vendors for selected event.
  //
  // `quiet` used to be read here from the OTHER effect's scope, where it was a
  // local const, so this threw "ReferenceError: quiet is not defined" on every
  // mount and the list sat on "Loading vendors..." for ever, on production,
  // since the refresh loop landed. The loader is a callback now, with its own
  // `quiet`, so a retry can call it and a failure has a sentence.
  const fetchVendors = useCallback(async (quiet = false) => {
    if (!eventId) return;
    if (!quiet) setLoading(true);
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/event/${eventId}/vendors/`, {
        headers: authHeaders()
      });
      const data = await res.json();
      if (data.status === 'success') {
        setVendors(data.data.vendors || []);
        setLoadError(null);
      } else {
        setLoadError(apiMessage(tt, data, 'vendorShop.loadFailed', 'The stalls did not load.'));
      }
    } catch (err) {
      setLoadError(apiMessage(tt, err, 'vendorShop.loadFailed', 'The stalls did not load.'));
    } finally {
      setLoading(false);
    }
  }, [eventId, authHeaders, tt]);
  useEffect(() => {
    fetchVendors(refreshTick > 0);
  }, [fetchVendors, refreshTick]);

  // Hydrate cart from localStorage. The persist effect below runs in the
  // SAME commit with the first render's empty cart, so without the flag it
  // wrote [] over the saved basket and every visit from a stall page
  // arrived at an empty cart (18 September 2026). The stall page had a
  // guard; this page, the other half of the same basket, did not.
  const skipPersist = useRef(false);
  useEffect(() => {
    if (!eventId || typeof window === 'undefined') return;
    skipPersist.current = true;
    try {
      const raw = localStorage.getItem(CART_STORAGE_KEY(eventId));
      setCart(raw ? JSON.parse(raw) : []);
    } catch {
      setCart([]);
    }
  }, [eventId]);

  // Persist cart, except on the commit that hydrated it.
  useEffect(() => {
    if (!eventId || typeof window === 'undefined') return;
    if (skipPersist.current) { skipPersist.current = false; return; }
    localStorage.setItem(CART_STORAGE_KEY(eventId), JSON.stringify(cart));
  }, [cart, eventId]);

  // The address follows the selection, by name. Only when it CHANGES: the
  // first version rewrote it on mount too, which turned every
  // /events/<slug>/vendor-shop visit into /events/vendor-shop?id=<slug> (the
  // slug rule bans that shape) and mounted the page a second time.
  const changeEvent = ref => {
    setEventId(ref);
    router.replace(`/events/${encodeURIComponent(ref)}/stalls`, { scroll: false });
  };
  const allProducts = useMemo(() => {
    const items = [];
    vendors.forEach(v => {
      (v.products || []).forEach(p => {
        items.push({
          ...p,
          vendor_id: v.id,
          // The stall's address is its slug; the cart links to the stall
          // page by it and never by the id (the slug rule).
          vendor_slug: p.vendor_slug || v.slug,
          vendor_name: v.name,
          category: p.category || v.category
        });
      });
    });
    return items;
  }, [vendors]);
  const featuredProducts = useMemo(() => allProducts.slice(0, 8), [allProducts]);
  const categories = useMemo(() => {
    const set = new Set();
    vendors.forEach(v => v.category && set.add(v.category));
    allProducts.forEach(p => p.category && set.add(p.category));
    return ['', ...Array.from(set)];
  }, [vendors, allProducts]);
  const filteredVendors = useMemo(() => {
    let out = [...vendors];
    if (category) out = out.filter(v => v.category === category);
    if (search.trim()) {
      const q = search.toLowerCase();
      out = out.filter(v => fuzzyMatches(q, v.name) || fuzzyMatches(q, v.category) || fuzzyMatches(q, v.description));
    }
    return out;
  }, [vendors, category, search]);
  const cartCount = cart.reduce((sum, i) => sum + i.qty, 0);
  const cartTotal = cart.reduce((sum, i) => sum + i.qty * Number(i.price || 0), 0);
  const addToCart = product => {
    setCart(prev => {
      const existing = prev.find(p => p.id === product.id);
      if (existing) {
        return prev.map(p => p.id === product.id ? {
          ...p,
          qty: p.qty + 1
        } : p);
      }
      return [...prev, {
        ...product,
        qty: 1
      }];
    });
    setActiveProduct(null);
  };
  const updateQty = (id, delta) => {
    setCart(prev => prev.map(p => p.id === id ? {
      ...p,
      qty: Math.max(0, p.qty + delta)
    } : p).filter(p => p.qty > 0));
  };
  const removeItem = id => {
    setCart(prev => prev.filter(p => p.id !== id));
  };
  const clearCart = () => setCart([]);
  // Events are addressed by slug here and by id in links shared before slugs
  // existed, so both resolve. Matching on `id` alone left the selector on the
  // first event in the list whenever the page was opened by name.
  const sameEvent = e => e.slug === eventId || String(e.id) === String(eventId);
  const currentEvent = events.find(sameEvent);
  const selectValue = currentEvent ? (currentEvent.slug || String(currentEvent.id)) : eventId;
  return <div className={styles.pageContainer}>
      <Header />
      <MobileHeader />

      <main className={styles.mainContainer}>
        <Sidebar />

        <div className={styles.rightPaneContainer}>
          {/* Header row with back link, title, cart */}
          <div className={styles.topRow}>
            <Link href="/events" className={styles.backLink}>
              <IoArrowBack /> {tt("ui.back.events.bd9a", "Back to events")}
            </Link>
            <button className={styles.cartBtn} onClick={() => setCartOpen(true)} type="button">
              <FiShoppingCart /> {tt("ui.cart.4465", "Cart")}
              {cartCount > 0 && <span className={styles.cartBadge}>{cartCount}</span>}
            </button>
          </div>

          <div className={styles.headerRow}>
            <div>
              <h1 className={styles.pageTitle}>
                <FaStore className={styles.titleIcon} /> {tt("ui.vendor.shop.5290", "Stalls")}
              </h1>
              <p className={styles.pageSub}>
                {tt('vendorShop.sub2', 'Food, merch and gear from the stalls at this event. Collect it there, or have it brought to you with a VIP ticket.')}
              </p>
            </div>

            {events.length > 0 && <div className={styles.eventPicker}>
                <label className={styles.eventLabel}>{tt("ui.event.ad89", "Event")}</label>
                <div className={styles.selectWrap}>
                  <select className={styles.eventSelect} value={selectValue} onChange={e => changeEvent(e.target.value)} aria-label={tt("ui.event.ad89", "Event")}>
                    {events.map(e => <option key={e.id} value={e.slug || String(e.id)}>{e.name}</option>)}
                  </select>
                  <TiArrowSortedDown className={styles.selectCaret} />
                </div>
              </div>}
          </div>

          {currentEvent && <div className={styles.eventMeta}>
              <IoLocationOutline /> {currentEvent.location} •{' '}
              {new Date(currentEvent.start_date).toLocaleDateString(appLocale(), {
            day: 'numeric',
            month: 'short',
            year: 'numeric'
          })}
            </div>}

          {/* Featured products row */}
          {featuredProducts.length > 0 && <div className={styles.featuredSection}>
              <h2 className={styles.sectionTitle}>
                <FaFire className={styles.fireIcon} /> {tt("ui.featured.drops.e2f3", "Featured drops")}
              </h2>
              <div className={styles.featuredScroll}>
                {featuredProducts.map(p => <button key={p.id} className={styles.featuredProduct} onClick={() => setActiveProduct(p)} type="button">
                    <div className={styles.featuredImgWrap}>
                      {p.image ? <Image src={mediaUrl(p.image)} alt={p.name} fill sizes="200px" style={{
                  objectFit: 'cover'
                }} unoptimized /> : <div className={styles.featuredImgFallback}><FaStore /></div>}
                      {!p.in_stock && <span className={styles.oosBadge}>{tt("ui.sold.out.02ff", "Sold out")}</span>}
                    </div>
                    <p className={styles.featuredName}>{p.name}</p>
                    <p className={styles.featuredVendor}>{p.vendor_name}</p>
                    <p className={styles.featuredPrice}>
                      {Number(p.price || 0).toLocaleString()} VC
                    </p>
                  </button>)}
              </div>
            </div>}

          {/* Search + category filters */}
          <div className={styles.controlsRow}>
            <div className={styles.searchBar}>
              <FiSearch className={styles.searchIcon} />
              <input type="text" placeholder={tt("ui.search.vendors.2237", "Search stalls…")} value={search} onChange={e => setSearch(e.target.value)} className={styles.searchInput} />
            </div>
            <div className={styles.categoryRow}>
              {categories.map(c => <button key={c || 'all'} className={`${styles.categoryBtn} ${category === c ? styles.categoryBtnActive : ''}`} onClick={() => setCategory(c)} type="button">
                  {c || 'All'}
                </button>)}
            </div>
          </div>

          {/* Vendor grid */}
          <div className={styles.gridSection}>
            <div className={styles.gridHeader}>
              <h2 className={styles.sectionTitle}>{tt("ui.vendors.event.e1c0", "Stalls at this event")}</h2>
              <span className={styles.resultCount}>
                {loading ? tx("Loading…") : filteredVendors.length === 1 ? tt('vendorShop.countOne', '1 stall') : tt('vendorShop.countMany', '{n} stalls').replace('{n}', filteredVendors.length)}
              </span>
            </div>

            {loading ? <p className={styles.stateText}>{tt("ui.loading.vendors.f958", "Loading the stalls…")}</p> : loadError && vendors.length === 0 ? <ErrorState message={loadError} onRetry={() => fetchVendors()} /> : filteredVendors.length === 0 ? (vendors.length === 0 ? <div className={styles.emptyState}>
                <FaStore className={styles.emptyIcon} />
                <p className={styles.emptyTitle}>{tt('vendorShop.noneOpenTitle', 'No stalls are open yet')}</p>
                <p className={styles.emptySub}>{tt('vendorShop.noneOpenSub', 'Each stall appears here once the organiser approves it, with its products and prices. Check back closer to the event, or browse other events in the meantime.')}</p>
                <Link href="/events" className={styles.emptyLink}>{tt('vendorShop.browseEvents', 'Browse events')}</Link>
              </div> : <div className={styles.emptyState}>
                <FaStore className={styles.emptyIcon} />
                <p className={styles.emptyTitle}>{tt("ui.no.vendors.match.d26c", "No stalls match.")}</p>
                <p className={styles.emptySub}>{tt("ui.try.different.category.clear.1b19", "Try a different category or clear the search.")}</p>
              </div>) : <div className={styles.vendorGrid}>
                {filteredVendors.map(v => <Link key={v.id} href={`/events/${eventId}/stall/${v.slug || v.id}`} className={styles.vendorCard}>
                    <div className={styles.vendorBannerWrap}>
                      {v.banner ? <Image src={mediaUrl(v.banner)} alt={v.name} fill sizes="(min-width: 1024px) 33vw, 100vw" style={{
                  objectFit: 'cover'
                }} unoptimized /> : <div className={styles.bannerFallback}><FaStore /></div>}
                      {/* No status badge: only open stalls are listed, and
                          "APPROVED" is the organiser's word, not the
                          shopper's (walk, 18 September 2026). */}
                    </div>
                    <div className={styles.vendorBody}>
                      <div className={styles.vendorHead}>
                        {v.logo ? <Image src={mediaUrl(v.logo)} alt={v.name} width={44} height={44} className={styles.vendorLogo} unoptimized /> : <div className={styles.vendorLogoPlaceholder}><FaStore /></div>}
                        <div>
                          <p className={styles.vendorName}>{v.name}</p>
                          <RatingLine rating={v.rating} />
                          <p className={styles.vendorMeta}>
                            {v.category} {tt("ui.booth.9c19", "• Stall")} {v.booth || v.booth_number}
                          </p>
                        </div>
                      </div>
                      <p className={styles.vendorDesc}>{tx(v.description)}</p>
                      <div className={styles.vendorFoot}>
                        <span className={styles.productCount}>
                          {plural(tt, v.products?.length || 0, 'vendorShop.productOne', '{n} product', 'vendorShop.productsN', '{n} products')}
                        </span>
                        <span className={styles.viewLink}>{tt('vendorShop.openStall', 'Open the stall')}</span>
                      </div>
                    </div>
                  </Link>)}
              </div>}
          </div>
        </div>
      </main>


      <BottomMenu />

      {/* Product modal */}
      {activeProduct && <div className={styles.modalOverlay} onPointerDown={markScrimDown} data-scrim="" onClick={e => {
      if (isScrimClick(e)) setActiveProduct(null);
    }}>
          <div className={styles.productModal}>
            <button className={styles.modalCloseAbs} onClick={() => setActiveProduct(null)} type="button" aria-label={tt("ui.close.bbfa", "Close")}>
              <MdOutlineClose />
            </button>
            <div className={styles.productModalImgWrap}>
              {activeProduct.image ? <Image src={mediaUrl(activeProduct.image)} alt={activeProduct.name} fill sizes="400px" style={{
            objectFit: 'cover'
          }} unoptimized /> : <div className={styles.featuredImgFallback}><FaStore /></div>}
            </div>
            <div className={styles.productModalBody}>
              <p className={styles.productModalVendor}>{activeProduct.vendor_name}</p>
              <h2 className={styles.productModalName}>{activeProduct.name}</h2>
              <p className={styles.productModalPrice}>
                {Number(activeProduct.price || 0).toLocaleString()} VC
              </p>
              <p className={styles.productModalDesc}>
                {activeProduct.description || tx("Sold only at this stall, at the event.")}
              </p>
              <div className={styles.productModalActions}>
                <button className={`${styles.addToCartBtn} goldBTN`} onClick={() => addToCart(activeProduct)} disabled={!activeProduct.in_stock} type="button">
                  {activeProduct.in_stock ? tx("Add to cart") : tx("Sold out")}
                </button>
                <Link href={`/events/${eventId}/stall/${activeProduct.vendor_slug}`} className={styles.viewVendorBtn}>
                  {tt("ui.visit.stall.f79e", "Visit stall")}
                </Link>
              </div>
            </div>
          </div>
        </div>}

      {/* Cart drawer */}
      {cartOpen && <div className={styles.modalOverlay} onPointerDown={markScrimDown} data-scrim="" onClick={e => {
      if (isScrimClick(e)) setCartOpen(false);
    }}>
          <aside className={styles.cartDrawer}>
            <div className={styles.cartHeader}>
              <h2 className={styles.cartTitle}>{tt("ui.cart.a543", "Your cart")}</h2>
              <button className={styles.modalCloseAbs} style={{
            position: 'static'
          }} onClick={() => setCartOpen(false)} type="button" aria-label={tt("ui.close.cart.42cb", "Close cart")}>
                <MdOutlineClose />
              </button>
            </div>

            <div className={styles.cartBody}>
              {cart.length === 0 ? <p className={styles.cartEmpty}>
                  {tt("ui.cart.empty.add.product.e7ac", "Your cart is empty. Add a product from any stall.")}
                </p> : <ul className={styles.cartList}>
                  {cart.map(item => <li key={item.id} className={styles.cartRow}>
                      <div className={styles.cartImgWrap}>
                        {item.image ? <Image src={mediaUrl(item.image)} alt={item.name} width={56} height={56} style={{
                  objectFit: 'cover'
                }} unoptimized /> : <div className={styles.featuredImgFallback}><FaStore /></div>}
                      </div>
                      <div className={styles.cartItemBody}>
                        <p className={styles.cartItemName}>{item.name}{item.variant ? ` · ${item.variant}` : ''}</p>
                        <p className={styles.cartItemVendor}>{item.vendor_name}</p>
                        <div className={styles.cartItemFoot}>
                          <div className={styles.qtyControl}>
                            <button onClick={() => updateQty(item.id, -1)} type="button" aria-label={tt("ui.decrease.quantity.6c02", "Decrease quantity")}>-</button>
                            <span>{item.qty}</span>
                            <button onClick={() => updateQty(item.id, 1)} type="button" aria-label={tt("ui.increase.quantity.062e", "Increase quantity")}>+</button>
                          </div>
                          <span className={styles.cartItemPrice}>
                            {(item.qty * Number(item.price || 0)).toLocaleString()} VC
                          </span>
                        </div>
                      </div>
                      <button className={styles.removeBtn} onClick={() => removeItem(item.id)} type="button" aria-label={tt("ui.remove.e963", "Remove")}>
                        <MdOutlineClose />
                      </button>
                    </li>)}
                </ul>}
            </div>

            <div className={styles.cartFooter}>
              <div className={styles.cartTotalRow}>
                <span>{tt("ui.subtotal.97f7", "Subtotal")}</span>
                <strong>{cartTotal.toLocaleString()} VC</strong>
              </div>
              {/* An order is one stall's, and the stall page's own panel places
                  it: quote, fee, PIN. The button that stood here cleared the
                  basket and said "reserved" having ordered nothing
                  (18 September 2026). */}
              {[...new Map(cart.filter(i => i.vendor_slug).map(i => [i.vendor_slug, i])).values()].map(i => (
                <Link key={i.vendor_slug}
                      href={`/events/${eventId}/stall/${i.vendor_slug}`}
                      className={`${styles.checkoutBtn} redBTN`}
                      onClick={() => setCartOpen(false)}>
                  <FaCheckCircle /> {tt('shop.orderFrom', 'Order from {stall}').replace('{stall}', i.vendor_name || '')}
                </Link>
              ))}
              {cart.length > 0 && <button className={styles.clearBtn} onClick={clearCart} type="button">
                  {tt("ui.clear.cart.40b6", "Clear cart")}
                </button>}
            </div>
          </aside>
        </div>}
    </div>;
};
const VendorShop = () => {
  const tt = useT();
  return <Suspense fallback={<div className={styles.pageContainer}>
        <Header />
        <MobileHeader />
        <main className={styles.mainContainer}>
          <Sidebar />
          <div className={styles.rightPaneContainer}>
            <p className={styles.stateText}>{tt("ui.loading.vendor.shop.8ec2", "Loading the stalls…")}</p>
          </div>
        </main>
        <BottomMenu />
      </div>}>
    <VendorShopContent />
  </Suspense>;
};
export default VendorShop;

// Exported so the slug route can render it. Everything a person
// clicks still lives here; the route file only supplies the address.
export { VendorShopContent };