'use client';

import { apiMessage } from '@/lib/apiMessage';
import { plural } from '@/lib/plural';
import { formatNumber } from '@/lib/datetime';
import { useViewer } from '@/lib/gating';
import NeedsAccount from '@/components/needs-account/NeedsAccount';
import { useAutoRefresh } from '@/lib/useLiveData';
import { mediaUrl } from '@/lib/mediaUrl';
import InfoTip from '@/components/info-tip/InfoTip';
import PayShortfall from '@/components/pay/PayShortfall';
import { CollectCode, pickupSummary, refundSummary } from '@/components/vendor-orders/CollectCode';
import { useState, useEffect, useCallback, useRef, Suspense, useMemo } from 'react';
import Image from '@/components/media-image/MediaImage';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { track } from '@/lib/track';
import { useSession } from 'next-auth/react';
import { FaStore, FaCheckCircle, FaShoppingCart, FaMapPin } from 'react-icons/fa';
import ReviewsSection from '@/components/reviews/ReviewsSection';
import RatingLine from '@/components/reviews/RatingLine';
import { keepRating } from '@/lib/reviews';
import { Lead, Promises } from '@/components/ladder/Ladder';
import ladder from '@/components/ladder/ladder.module.css';
import { stallPromises } from '@/lib/promises';
import { stallGets } from '@/lib/whatYouGet';
import { IoArrowBack, IoLocationOutline, IoChatbubblesOutline } from 'react-icons/io5';
import { MdOutlineClose } from 'react-icons/md';
import Header from '@/components/header/Header';
import MobileHeader from '@/components/mobile-header/MobileHeader';
import BottomMenu from '@/components/bottom-menu/BottomMenu';
import Sidebar from '@/components/sidebar/Sidebar';
import styles from './vendor.module.css';
import { useT } from '@/i18n/LanguageProvider';
import { useTx } from '@/i18n/LanguageProvider';
import { markScrimDown, isScrimClick } from '@/lib/scrim';
import PinInput from '@/components/pin-input/PinInput';
const CART_STORAGE_KEY = eventId => `vendor_cart_${eventId || 'unknown'}`;
// `eventSlug` and `stallSlug` come from the named address
// (/events/<event>/stall/<stall>); the query string is the address links
// carried before 18 September 2026, and it still resolves.
export const VendorStallContent = ({ eventSlug = '', stallSlug = '' } = {}) => {
  const tx = useTx();
  const tt = useT();
  const {
    data: session
  } = useSession();
  const searchParams = useSearchParams();
  const eventId = eventSlug || searchParams.get('event') || '';
  const viewer = useViewer();
  const vendorId = stallSlug || searchParams.get('vendor') || searchParams.get('id') || '';
  const [vendor, setVendor] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [cart, setCart] = useState([]);
  const [activeProduct, setActiveProduct] = useState(null);
  const [contactOpen, setContactOpen] = useState(false);
  const [contactSent, setContactSent] = useState(false);
  const [contactMsg, setContactMsg] = useState('');
  const [contactBusy, setContactBusy] = useState(false);
  const [contactError, setContactError] = useState('');
  const [pickedVariant, setPickedVariant] = useState('');
  const [fulfilment, setFulfilment] = useState('collect');
  // What this basket would cost, from the same function the order charges
  // through: the platform's fee on every unit and, when the stallholder has
  // put it on the buyer, the whole coins of it added to the total.
  const [quote, setQuote] = useState(null);
  const [delivery, setDelivery] = useState({ name: '', phone: '', address: '', note: '' });
  const [cartOpen, setCartOpen] = useState(false);
  const [pin, setPin] = useState('');
  const [placing, setPlacing] = useState(false);
  const [orderError, setOrderError] = useState('');
  const [placedOrder, setPlacedOrder] = useState(null);
  const [categoryFilter, setCategoryFilter] = useState('');
  // The code as typed, and the code the basket is priced with. Typing does not
  // reprice anything; Apply does, and the quote is the one that answers.
  const [promoInput, setPromoInput] = useState('');
  const [promoCode, setPromoCode] = useState('');
  const [promoError, setPromoError] = useState('');
  const [quoteError, setQuoteError] = useState('');
  const authHeaders = useCallback(() => ({
    Authorization: `Bearer ${session?.user?.sessionToken || ''}`,
    'Content-Type': 'application/json'
  }), [session?.user?.sessionToken]);

  // Fetch vendor
  // Keeps itself current. The loader lives inside its effect and shares a
  // closure with it, so the loop bumps a counter the effect depends on rather
  // than the loader being hoisted out. `quiet` is the important half: without
  // it a refresh would put the loading state back over content somebody is
  // reading, every interval, for ever.
  const [refreshTick, setRefreshTick] = useState(0);
  useAutoRefresh(() => setRefreshTick(t => t + 1), [], { interval: 30000 });

  // Which stall people actually walked to. Recorded HERE rather than on each
  // link that reaches it: there are three of those already (the event's vendor
  // tab, the shop listing, and a product card), and instrumenting links means
  // the fourth one somebody adds is silently uncounted.
  useEffect(() => {
    if (!eventId || !vendorId) return;
    track(eventId, 'vendor_stall', { ref: vendorId, fromEffect: true });
  }, [eventId, vendorId]);

  useEffect(() => {
    if (!vendorId) {
      setError(tt('msg.vendorIdMissing2', 'This stall link is missing the stall name. Open the stall from the list of stalls.'));
      setLoading(false);
      return;
    }
    const quiet = refreshTick > 0;
    const fetchVendor = async () => {
      if (!quiet) setLoading(true);
      setError(null);
      try {
        const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/event/${eventId}/vendor/${vendorId}/`, {
          headers: authHeaders()
        });
        const data = await res.json();
        if (data.status === 'success') {
          setVendor(data.data.vendor);
        } else {
          setError(apiMessage(tt, data, "api.vendorNotFound", "Stall not found."));
        }
      } catch (err) {
        console.error('Vendor fetch error:', err);
        setError(tt("msg.networkError", "Network error"));
      } finally {
        setLoading(false);
      }
    };
    fetchVendor();
  }, [eventId, vendorId, authHeaders, refreshTick, tt]);

  // Hydrate cart for this event. The persist effect runs in the SAME commit
  // with the first render's empty cart; a flag set here and consumed there
  // skips exactly that write. The older "hydrated" flag was set before the
  // persist ran, so it still wrote [] under React's development double-run.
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
  // A line is one product in one option: a medium hoodie and a large one are
  // two lines, and the API is told which is which. Baskets saved before
  // options existed have no `variant`, and read as the plain product.
  const lineKey = i => `${i.id}:${i.variant || ''}`;
  const addToCart = (p, variant = '') => {
    if ((p.variants || []).length && !variant) return;
    setCart(prev => {
      const key = `${p.id}:${variant}`;
      const existing = prev.find(i => lineKey(i) === key);
      if (existing) {
        return prev.map(i => lineKey(i) === key ? {
          ...i,
          qty: i.qty + 1
        } : i);
      }
      return [...prev, {
        ...p,
        variant,
        qty: 1,
        vendor_id: vendor?.id,
        vendor_name: vendor?.name,
        price_ngn: p.price_ngn ?? 0
      }];
    });
    setActiveProduct(null);
    setPickedVariant('');
  };
  const cartCount = cart.reduce((s, i) => s + i.qty, 0);
  // The event's own shop is collected at the event, never posted, so it never
  // offers delivery whatever its products say.
  const isOrganiser = vendor?.kind === 'organiser';
  // Delivery is offered only when every line can be delivered: an order is
  // fulfilled once, and the API refuses a delivery carrying a collect-only item.
  const deliverable = !isOrganiser && cart.length > 0 && cart.every(i => i.can_deliver);
  // Every total on this page is the quote's. Until it answers there is no
  // total, and the pay button waits for one.
  const payTotalVc = quote ? quote.total_vc : null;
  const delivering = deliverable && fulfilment === 'deliver';
  const viewerToken = viewer.token;
  useEffect(() => {
    if (!cartOpen || !cart.length || !viewerToken || !vendorId) { setQuote(null); return undefined; }
    // The old total is not payable while the new one is being worked out:
    // the button waits, so what it says is what is charged.
    setQuote(null);
    const controller = new AbortController();
    setQuoteError('');
    (async () => {
      try {
        const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/event/vendor/${encodeURIComponent(vendorId)}/quote/`, {
          method: 'POST', signal: controller.signal,
          headers: { Authorization: `Bearer ${viewerToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            items: cart.map(i => ({ product_id: i.id, quantity: i.qty, variant: i.variant || '' })),
            promo_code: promoCode || undefined,
          })
        });
        const body = await res.json().catch(() => ({}));
        if (body?.status === 'success') {
          setQuote(body.data);
          return;
        }
        setQuote(null);
        if (String(body?.code || '').startsWith('PROMO_')) {
          // The code is refused, so the basket is priced without it and the
          // reason stays on screen until the code is changed.
          setPromoError(apiMessage(tt, body, 'promo.refused', 'That promo code cannot be used.'));
          setPromoCode('');
        } else {
          setQuoteError(apiMessage(tt, body, 'stall.quoteFailed', 'Could not work out the total.'));
        }
      } catch (err) {
        if (err?.name !== 'AbortError') {
          setQuote(null);
          setQuoteError(tt('api.NETWORK_UNREACHABLE', 'Could not reach the server. Check the connection and try again.'));
        }
      }
    })();
    return () => controller.abort();
  }, [cartOpen, cart, viewerToken, vendorId, promoCode, tt]);
  const applyPromo = () => {
    setPromoError('');
    setPromoCode(promoInput.trim());
  };
  const removePromo = () => {
    setPromoInput('');
    setPromoCode('');
    setPromoError('');
  };
  const changeQty = (key, delta) => {
    setCart(prev => prev.map(i => lineKey(i) === key ? {
      ...i,
      qty: Math.max(0, i.qty + delta)
    } : i).filter(i => i.qty > 0));
  };
  const placeOrder = async () => {
    if (!cart.length || !quote) return;
    if (payTotalVc > 0 && pin.length < 4) {
      setOrderError(tt('stall.pinNeeded', 'Enter your 4-digit wallet PIN to authorise this payment.'));
      return;
    }
    const wantsDelivery = deliverable && fulfilment === 'deliver';
    if (wantsDelivery && !(delivery.name.trim() && delivery.phone.trim() && delivery.address.trim())) {
      setOrderError(tt('stall.deliveryNeeded', 'A delivery needs a name, a phone number and an address.'));
      return;
    }
    setPlacing(true);
    setOrderError('');
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/event/vendor/${vendorId}/order/`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          items: cart.map(i => ({
            product_id: i.id,
            quantity: i.qty,
            variant: i.variant || ''
          })),
          pin,
          promo_code: promoCode || undefined,
          fulfilment: wantsDelivery ? 'deliver' : 'collect',
          delivery: wantsDelivery ? delivery : undefined
        })
      });
      const data = await res.json();
      if (data.status !== 'success') {
        if (String(data?.code || '').startsWith('PROMO_')) {
          // The code ran out or closed between the quote and the order: drop
          // it, say why under the field, and the basket is quoted again without it.
          setPromoError(apiMessage(tt, data, 'promo.refused', 'That promo code cannot be used.'));
          setPromoCode('');
          return;
        }
        setOrderError(apiMessage(tt, data, "api.couldNotPlaceTheOrder", "Could not place the order."));
        return;
      }
      setPlacedOrder(data.data.order);
      setCart([]);
      setPin('');
      setPromoCode('');
      setPromoInput('');
      setPromoError('');
      try {
        localStorage.removeItem(CART_STORAGE_KEY(eventId));
      } catch {}
    } catch {
      setOrderError(tt('stall.connectionError', 'Connection error. Please try again.'));
    } finally {
      setPlacing(false);
    }
  };
  // A real request. Until 12 September this set a flag and showed "Message
  // sent" with nothing leaving the browser; the network tab was empty.
  const submitContact = async () => {
    if (!contactMsg.trim() || contactBusy) return;
    setContactBusy(true);
    setContactError('');
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/event/vendor/${encodeURIComponent(vendorId)}/contact/`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ message: contactMsg.trim() })
      });
      const data = await res.json().catch(() => ({}));
      if (data.status !== 'success') {
        setContactError(apiMessage(tt, data, 'stall.contactFailed', 'That did not send. Try again.'));
        return;
      }
      setContactSent(true);
      setContactMsg('');
    } catch {
      setContactError(tt('stall.connectionError', 'Connection error. Please try again.'));
    } finally {
      setContactBusy(false);
    }
  };
  const closeContact = () => {
    setContactOpen(false);
    setContactSent(false);
    setContactMsg('');
    setContactError('');
  };
  const productInCartQty = useMemo(() => {
    const map = {};
    cart.forEach(i => {
      map[i.id] = (map[i.id] || 0) + i.qty;
    });
    return map;
  }, [cart]);
  // Category chips come from the stall; a product belongs to one by name.
  const categories = vendor?.categories || [];
  const shownProducts = (vendor?.products || []).filter(p => !categoryFilter || p.category === categoryFilter);
  // On sale only when the sale price is below the full price.
  const onSale = p => p.sale_price_vc != null && p.sale_price_vc < Number(p.price || 0);
  const renderShell = content => <div className={styles.pageContainer}>
      <Header />
      <MobileHeader />
      <main className={styles.mainContainer}>
        <Sidebar />
        <div className={styles.rightPaneContainer}>{content}</div>
      </main>
      <BottomMenu />
    </div>;
  // A closed stall, or any stall at an event that was called off, sells nothing.
  const selling = ['approved', 'live'].includes(vendor?.status) && !vendor?.event_cancelled;

  if (loading) return renderShell(<p className={styles.stateText}>{tt("ui.loading.vendor.stall.0650", "Loading the stall…")}</p>);
  if (error || !vendor) return renderShell(<div className={styles.errorState}>
        <h1 className={styles.errorTitle}>{tt('stall.couldNotOpen', 'That stall could not be opened')}</h1>
        <p className={styles.errorSub}>{error || tx("Stall not found.")}</p>
        <Link href={eventId ? `/events/${eventId}/stalls` : '/events'} className={`${styles.errorBtn} quietBTN`}>
          {tt("ui.back.vendor.shop.9b5d", "Back to the stalls")}
        </Link>
      </div>);
  return <div className={styles.pageContainer}>
      <Header />
      <MobileHeader />

      <main className={styles.mainContainer}>
        <Sidebar />

        <div className={styles.rightPaneContainer}>
          <div className={styles.topRow}>
            <Link href={`/events/${eventId}/stalls`} className={styles.backLink}>
              <IoArrowBack /> {tt("ui.back.vendors.5aba", "Back to the stalls")}
            </Link>
            {/* A cart is for somebody who can check out (Apple review P067-6). */}
            {viewer.signedIn && <Link href={`/events/${eventId}/stalls`} className={styles.cartChip}>
              <FaShoppingCart /> {cartCount} {tt("ui.cart.91c0", "in cart")}
            </Link>}
          </div>

          {/* Banner */}
          <div className={styles.bannerWrap}>
            {vendor.banner ? <Image src={mediaUrl(vendor.banner)} alt={`${vendor.name} banner`} fill sizes="(min-width: 1024px) 70vw, 100vw" style={{
            objectFit: 'cover'
          }} unoptimized priority /> : <div className={styles.bannerFallback}><FaStore /></div>}
            <div className={styles.bannerOverlay} />
          </div>

          {/* Header block */}
          <div className={styles.headerBlock}>
            <div className={styles.headerLeft}>
              <div className={styles.logoWrap}>
                {vendor.logo ? <Image src={mediaUrl(vendor.logo)} alt={vendor.name} width={84} height={84} className={styles.vendorLogo} unoptimized /> : <div className={styles.vendorLogoPlaceholder}><FaStore /></div>}
              </div>
              <div>
                <div className={styles.titleRow}>
                  <h1 className={styles.vendorName}>{vendor.name}</h1>
                  {/* Only a stall that is NOT open wears a word: a shopper
                      landing on a closed stall's link should be told. An
                      open one wore "APPROVED", the organiser's word, until
                      18 September 2026. */}
                  {!selling && (
                    <span className={`${styles.statusPill} ${styles['status_' + vendor.status]}`}>
                      {vendor.event_cancelled ? tt('stall.eventCancelled', 'Event cancelled')
                        : vendor.status === 'pending' ? tt('stall.notOpenYet', 'Not open yet')
                        : tt('stall.closed', 'Closed')}
                    </span>
                  )}
                </div>
                {selling && <Lead gets={stallGets(vendor)} />}
                <div className={styles.metaRow}>
                  {(vendor.booth_number || vendor.booth) && <span className={styles.metaItem}>
                    <IoLocationOutline /> {tt('stall.boothAtVenue', 'Stall {n} at the venue').replace('{n}', vendor.booth_number || vendor.booth)}
                  </span>}
                  {vendor.category && <span className={styles.category}>{vendor.category}</span>}
                  <RatingLine rating={vendor.rating} href="#reviews" />
                </div>
              </div>
            </div>

            <div className={styles.headerActions}>
              <button className={styles.contactBtn} onClick={() => setContactOpen(true)} type="button">
                <IoChatbubblesOutline /> {tt("ui.contact.b374", "Contact")}
              </button>
              {!vendor.event_cancelled && <Link href={`/events/${eventId}?tab=map`} className={`${styles.mapBtn} quietBTN`}>
                <FaMapPin /> {tt("ui.visit.booth.venue.68db", "Visit the stall at the venue")}
              </Link>}
            </div>
          </div>

          {vendor.description && <p className={styles.description}>{tx(vendor.description)}</p>}

          {/* What happens to the money, before anything goes in a cart (723). */}
          {selling && <div className={ladder.under}>
            <Promises list={stallPromises(vendor)} />
          </div>}

          <h2 className={styles.sectionTitle}>{tt("ui.products.fe0a", "Products")}</h2>

          {categories.length > 0 && <div className={`${styles.optionRow} ${styles.categoryRow}`} role="group" aria-label={tt('stall.categories', 'Categories')}>
              <button type="button" className={styles.optionChip} aria-pressed={categoryFilter === ''} onClick={() => setCategoryFilter('')}>{tt('stall.allCategories', 'All')}</button>
              {categories.map(c => <button key={c} type="button" className={styles.optionChip} aria-pressed={categoryFilter === c} onClick={() => setCategoryFilter(c)}>{c}</button>)}
            </div>}

          {!vendor.products || vendor.products.length === 0 ? <p className={styles.stateText}>{tt("ui.no.products.available.yet.33c5", "No products available yet.")}</p> : shownProducts.length === 0 ? <p className={styles.stateText}>{tt('stall.noneInCategory', 'Nothing in this category yet.')}</p> : <div className={styles.productGrid}>
              {shownProducts.map(p => <button key={p.id} className={styles.productCard} onClick={() => setActiveProduct(p)} type="button">
                  <div className={styles.productImgWrap}>
                    {p.image ? <Image src={mediaUrl(p.image)} alt={p.name} fill sizes="(min-width: 1024px) 25vw, 50vw" style={{
                objectFit: 'cover'
              }} unoptimized /> : <div className={styles.productImgFallback}><FaStore /></div>}
                    {!p.in_stock && <span className={styles.oosBadge}>{tt("ui.sold.out.02ff", "Sold out")}</span>}
                    {productInCartQty[p.id] > 0 && <span className={styles.inCartBadge}>
                        <FaCheckCircle /> {productInCartQty[p.id]} {tt("ui.cart.91c0", "in cart")}
                      </span>}
                  </div>
                  <div className={styles.productBody}>
                    <p className={styles.productName}>{p.name}</p>
                    <p className={styles.productPrice}>
                      {onSale(p) && <s className={styles.priceWas}>{formatNumber(Number(p.price || 0))} VC</s>}{' '}
                      {formatNumber(Number(onSale(p) ? p.sale_price_vc : p.price || 0))} VC
                    </p>
                    {(p.variants || []).length > 0 && <p className={styles.productOptions}>{p.variants.join(' · ')}</p>}
                    <span className={styles.addBtn}>
                      {!p.in_stock || !selling ? tt('stall.unavailable', 'Unavailable') : viewer.signedIn ? tx("Add to cart") : tt('stall.signInToBuy', 'Sign in to buy')}
                    </span>
                  </div>
                </button>)}
            </div>}

          <ReviewsSection kind="stall" refId={vendor.slug || vendor.id}
            title={tt('reviews.stallTitle', 'Reviews of this stall')}
            onSummary={keepRating(setVendor)} />
        </div>
      </main>

      <BottomMenu />

      {/* Product modal */}
      {activeProduct && <div className={styles.modalOverlay} onPointerDown={markScrimDown} data-scrim="" onClick={e => {
      if (isScrimClick(e)) { setActiveProduct(null); setPickedVariant(''); }
    }}>
          <div className={styles.productModal}>
            <button className={styles.modalCloseAbs} onClick={() => { setActiveProduct(null); setPickedVariant(''); }} type="button" aria-label={tt("ui.close.bbfa", "Close")}>
              <MdOutlineClose />
            </button>
            <div className={styles.productModalImgWrap}>
              {activeProduct.image ? <Image src={mediaUrl(activeProduct.image)} alt={activeProduct.name} fill sizes="500px" style={{
            objectFit: 'cover'
          }} unoptimized /> : <div className={styles.productImgFallback}><FaStore /></div>}
            </div>
            <div className={styles.productModalBody}>
              <p className={styles.productModalVendor}>{vendor.name}</p>
              <h2 className={styles.productModalName}>{activeProduct.name}</h2>
              <p className={styles.productModalPrice}>
                {onSale(activeProduct) && <s className={styles.priceWas}>{formatNumber(Number(activeProduct.price || 0))} VC</s>}{' '}
                {formatNumber(Number(onSale(activeProduct) ? activeProduct.sale_price_vc : activeProduct.price || 0))} VC
              </p>
              <RatingLine rating={activeProduct.rating} />
              {activeProduct.description && <p className={styles.productModalDesc}>{activeProduct.description}</p>}
              <p className={styles.stockHint}>
                {activeProduct.in_stock
                  ? plural(tt, Number(activeProduct.stock || 0),
                      'stall.availableAtBoothOne', '{n} available at stall {booth}',
                      'stall.availableAtBooth', '{n} available at stall {booth}',
                      formatNumber(Number(activeProduct.stock || 0)))
                      .replace('{booth}', vendor.booth_number || vendor.booth || '-')
                  : tx("Currently sold out - check back later.")}
                {activeProduct.in_stock && activeProduct.can_deliver && !isOrganiser && ` · ${tt('stall.canDeliver', 'Can be delivered')}`}
              </p>
              {(activeProduct.variants || []).length > 0 && <div className={styles.optionBlock}>
                  <p className={styles.optionLabel}>{tt('stall.pickOption', 'Pick one')}</p>
                  <div className={styles.optionRow} role="group" aria-label={tt('stall.pickOption', 'Pick one')}>
                    {activeProduct.variants.map(v => <button key={v} type="button" className={styles.optionChip} aria-pressed={pickedVariant === v} onClick={() => setPickedVariant(v)}>{v}</button>)}
                  </div>
                </div>}
              {!viewer.loading && !viewer.signedIn && activeProduct.in_stock ? <button type="button" className={`${styles.addToCartBtn} redBTN`}
                  onClick={() => window.location.assign(`/login?next=${encodeURIComponent(window.location.pathname)}`)}>
                  {tt('stall.signInToBuy', 'Sign in to buy')}
                </button> : <button className={`${styles.addToCartBtn} ${activeProduct.in_stock ? 'goldBTN' : ''}`} onClick={() => addToCart(activeProduct, pickedVariant)} disabled={!selling || !activeProduct.in_stock || ((activeProduct.variants || []).length > 0 && !pickedVariant)} type="button">
                {!selling ? tt('stall.unavailable', 'Unavailable') : !activeProduct.in_stock ? tx("Sold out") : ((activeProduct.variants || []).length > 0 && !pickedVariant) ? tt('stall.pickOptionFirst', 'Pick an option first') : tx("Add to cart")}
              </button>}
              <ReviewsSection key={activeProduct.id} kind="product" refId={activeProduct.id} anchor={null}
                onSummary={keepRating(setActiveProduct)} />
            </div>
          </div>
        </div>}

      {/* Contact modal */}
      {contactOpen && <div className={styles.modalOverlay} onPointerDown={markScrimDown} data-scrim="" onClick={e => {
      if (isScrimClick(e)) closeContact();
    }}>
          <div className={styles.contactModal}>
            <div className={styles.contactHeader}>
              <h2 className={styles.contactTitle}>{tt("ui.contact.b374", "Contact")} {vendor.name}</h2>
              <button className={styles.modalCloseAbs} style={{
            position: 'static'
          }} onClick={closeContact} type="button" aria-label={tt("ui.close.bbfa", "Close")}>
                <MdOutlineClose />
              </button>
            </div>
            <div className={styles.contactBody}>
              {!contactSent ? <NeedsAccount action={tt('stall.contactAction', 'message a stallholder')}>
                  <p className={styles.contactSub}>
                    {tt('stall.contactHow', 'Ask a quick question. The stallholder gets it as a notification with your username, and can find you at the stall or on your profile.')}
                  </p>
                  <textarea className={styles.contactInput} rows={4} maxLength={400} placeholder={tt("ui.e.g.do.have.c6e0", "e.g. Do you have the Limited Tee in size XL?")} value={contactMsg} onChange={e => setContactMsg(e.target.value)} />
                  {contactError && <p className={styles.orderError} role="alert">{contactError}</p>}
                  <button className={`${styles.contactSendBtn} redBTN`} onClick={submitContact} disabled={!contactMsg.trim() || contactBusy} type="button">
                    {contactBusy ? tt('stall.sending', 'Sending...') : tt("ui.send.message.c70a", "Send message")}
                  </button>
                </NeedsAccount> : <div className={styles.contactSuccess}>
                  <FaCheckCircle className={styles.successIcon} />
                  <p className={styles.successTitle}>{tt("ui.message.sent.9cf1", "Message sent")}</p>
                  <p className={styles.successSub}>
                    {tt('stall.contactSentHow', '{name} has it as a notification with your username.').replace('{name}', vendor.name)}
                  </p>
                  <button className={`${styles.contactSendBtn} quietBTN`} onClick={closeContact} type="button">
                    {tt("ui.done.e9b4", "Done")}
                  </button>
                </div>}
            </div>
          </div>
        </div>}

      {/* Sticky checkout bar: the cart chip only links back to the shop index,
          so ordering needs its own control. */}
      {cart.length > 0 && !cartOpen && <div className={styles.checkoutBar}>
          <div className={styles.checkoutBarInfo}>
            <span className={styles.checkoutBarCount}>{plural(tt, cartCount, 'count.itemOne', '{n} item', 'count.item', '{n} items')}</span>
          </div>
          <button type="button" className={`${styles.checkoutBarBtn} goldBTN`} onClick={() => {
        setCartOpen(true);
        setPlacedOrder(null);
        setOrderError('');
      }}>
            {tt("ui.review.order.cd4d", "Review order")}
          </button>
        </div>}

      {/* ── Cart / checkout ── */}
      {cartOpen && <div className={styles.modalOverlay} onPointerDown={markScrimDown} data-scrim="" onClick={e => {
      if (isScrimClick(e)) setCartOpen(false);
    }}>
          <div className={styles.cartPanel}>
            <div className={styles.cartHeader}>
              <h2 className={styles.cartTitle}>
                {placedOrder ? tx("Order placed") : `Your order · ${vendor?.name || ''}`}
              </h2>
              <button className={styles.cartClose} onClick={() => setCartOpen(false)} aria-label={tt("ui.close.bbfa", "Close")}>
                <MdOutlineClose />
              </button>
            </div>

            {placedOrder ? <div className={styles.cartBody}>
                {placedOrder.fulfilment !== 'deliver'
                  ? <CollectCode code={placedOrder.code} pickup={placedOrder.pickup || vendor?.pickup} tt={tt} />
                  : <p className={styles.orderCode}>{placedOrder.code}</p>}
                <p className={styles.orderHint}>
                  {placedOrder.fulfilment === 'deliver'
                    ? tt('stall.deliveryOnItsWay', 'It will be delivered to {name}. The stallholder marks it sent with a tracking number, and you see that in your orders.').replace('{name}', placedOrder.delivery_name || delivery.name)
                    : `${tt("ui.show.this.code.at.f5ec", "Show this code at the stall")} ${vendor?.booth || vendor?.booth_number || '-'} ${tt("ui.collect.af4d", "to collect.")}`}
                </p>
                <ul className={styles.orderLines}>
                  {placedOrder.items.map(i => <li key={`${i.product_id}:${i.variant || ''}`} className={styles.orderLine}>
                      <span>{i.quantity} × {i.name}{i.variant ? ` (${i.variant})` : ''}</span>
                      <span>{formatNumber(i.line_vc)} VC</span>
                    </li>)}
                </ul>
                {placedOrder.buyer_fee_vc > 0 && (
                  <div className={styles.cartTotalRow}>
                    <span>{tt('stall.cartFeePaid', 'Service fee')}</span>
                    <span>{formatNumber(placedOrder.buyer_fee_vc)} VC</span>
                  </div>
                )}
                <div className={styles.cartTotalRow}>
                  <span>{tt("ui.paid.dc9d", "Paid")}</span>
                  <span className={styles.cartTotalVal}>{formatNumber(placedOrder.total_vc)} VC</span>
                </div>
              </div> : cart.length === 0 ? <div className={styles.cartBody}>
                <p className={styles.stateText}>{tt("ui.order.empty.add.something.1970", "Your order is empty. Add something from the stall.")}</p>
              </div> : <div className={styles.cartBody}>
                <ul className={styles.orderLines}>
                  {cart.map(i => <li key={lineKey(i)} className={styles.orderLine}>
                      <span className={styles.cartItemName}>{i.name}{i.variant ? ` (${i.variant})` : ''}</span>
                      <span className={styles.qtyControls}>
                        <button type="button" onClick={() => changeQty(lineKey(i), -1)} aria-label={tt("ui.remove.one.afbc", "Remove one")}>-</button>
                        <span>{i.qty}</span>
                        <button type="button" onClick={() => changeQty(lineKey(i), 1)} aria-label={tt("ui.add.one.bb49", "Add one")}>+</button>
                      </span>
                      <span>{(() => {
                        // Today's price from the stall, not the one saved in the cart.
                        const live = (vendor?.products || []).find(p => p.id === i.id) || i;
                        return formatNumber(Number(onSale(live) ? live.sale_price_vc : live.price || 0));
                      })()} VC {tt('stall.each', 'each')}</span>
                    </li>)}
                </ul>

                {/* A promo code is priced by the quote, never by this page, and
                    only a signed-in buyer gets a quote: a stranger sees the
                    lines and the sign-in prompt below, never a box that does
                    nothing or a total that never arrives. */}
                {viewerToken && <>
                <div className={styles.promoBlock}>
                  <label className={styles.pinLabel} htmlFor="vendor-promo">{tt('stall.promoLabel', 'Promo code')}</label>
                  <div className={styles.promoRow}>
                    <input id="vendor-promo" className={styles.pinInputPlain} value={promoInput} onChange={e => setPromoInput(e.target.value)} placeholder={tt('stall.promoPlaceholder', 'Have a code?')} autoComplete="off" maxLength={40} />
                    <button type="button" className={styles.promoApply} onClick={applyPromo} disabled={!promoInput.trim()}>{tt('stall.promoApply', 'Apply')}</button>
                  </div>
                  {promoCode && <div className={styles.promoApplied}>
                      <span>{tt('stall.promoApplied', 'Code {code} applied').replace('{code}', promoCode)}</span>
                      <button type="button" className={styles.promoRemove} onClick={removePromo}>{tt('stall.promoRemove', 'Remove')}</button>
                    </div>}
                  {promoError && <p className={styles.orderError} role="alert">{promoError}</p>}
                </div>

                {quoteError && <p className={styles.orderError} role="alert">{quoteError}</p>}
                {!quote && !quoteError && <p className={styles.stateText}>{tt('stall.quoting', 'Working out your total…')}</p>}

                {quote && <>
                  <div className={styles.cartTotalRow}>
                    <span>{tt('stall.itemsTotal', 'Items')}</span>
                    <span>{formatNumber(quote.items_vc)} VC</span>
                  </div>
                  {quote.discount_ngn > 0 && <div className={styles.cartTotalRow}>
                      <span>{tt('stall.promoSaves', 'Discount')}</span>
                      <span>{tt('stall.nairaAmount', '{amount} naira').replace('{amount}', formatNumber(quote.discount_ngn))}</span>
                    </div>}
                  {quote.buyer_fee_vc > 0 && (
                    <div className={styles.cartTotalRow}>
                      <span>{tt('stall.cartFee', 'Service fee ({pct}% + {flat} naira a unit)')
                        .replace('{pct}', String(quote.fee_pct)).replace('{flat}', formatNumber(quote.fee_flat_ngn))}</span>
                      <span>{formatNumber(quote.buyer_fee_vc)} VC</span>
                    </div>
                  )}
                  <div className={styles.cartTotalRow}>
                    <span>{tt("ui.total.b259", "Total")}</span>
                    <span className={styles.cartTotalVal}>{formatNumber(quote.total_vc)} VC</span>
                  </div>
                </>}
                </>}

                {/* Paying needs a wallet, so a stranger is told that here rather
                    than after typing a PIN. */}
                <NeedsAccount action={tt('stall.payAction', 'pay for an order from your wallet')}>
                  {deliverable && <div className={styles.optionBlock}>
                      <p className={styles.optionLabel}>{tt('stall.howToGetIt', 'How do you want it?')}</p>
                      <div className={styles.optionRow} role="group" aria-label={tt('stall.howToGetIt', 'How do you want it?')}>
                        <button type="button" className={styles.optionChip} aria-pressed={fulfilment === 'collect'} onClick={() => setFulfilment('collect')}>{tt('stall.collectAtBooth', 'Collect at the stall')}</button>
                        <button type="button" className={styles.optionChip} aria-pressed={fulfilment === 'deliver'} onClick={() => setFulfilment('deliver')}>{tt('stall.deliverToMe', 'Deliver to me')}</button>
                      </div>
                    </div>}
                  {deliverable && fulfilment === 'deliver' && <div className={styles.deliveryBlock}>
                      <input className={styles.pinInputPlain} placeholder={tt('stall.deliveryName', 'Name on the parcel')} value={delivery.name} onChange={e => setDelivery({ ...delivery, name: e.target.value })} autoComplete="name" aria-label={tt('stall.deliveryName', 'Name on the parcel')} />
                      <input className={styles.pinInputPlain} placeholder={tt('stall.deliveryPhone', 'Phone number')} value={delivery.phone} onChange={e => setDelivery({ ...delivery, phone: e.target.value })} inputMode="tel" autoComplete="tel" aria-label={tt('stall.deliveryPhone', 'Phone number')} />
                      <textarea className={styles.pinInputPlain} rows={2} placeholder={tt('stall.deliveryAddress', 'Delivery address')} value={delivery.address} onChange={e => setDelivery({ ...delivery, address: e.target.value })} autoComplete="street-address" aria-label={tt('stall.deliveryAddress', 'Delivery address')} />
                      <input className={styles.pinInputPlain} placeholder={tt('stall.deliveryNote', 'Anything the rider should know (optional)')} value={delivery.note} onChange={e => setDelivery({ ...delivery, note: e.target.value })} maxLength={200} aria-label={tt('stall.deliveryNote', 'Anything the rider should know (optional)')} />
                    </div>}
                  {!deliverable && !isOrganiser && cart.some(i => i.can_deliver) && <p className={styles.stateText}>{tt('stall.collectOnlyMixed', 'Something in this order can only be collected, so the whole order is collected at the stall.')}</p>}

                  {/* Before the PIN: where and when to collect, and what cancelling
                      would get back, each in one plain line. */}
                  {quote && <div className={styles.policyBlock}>
                      {!delivering && <p className={styles.policyLine}>
                        {pickupSummary(vendor.pickup, tt)
                          ? tt('stall.collectWhen', 'Collect: {when}').replace('{when}', pickupSummary(vendor.pickup, tt))
                          : tt('stall.collectNotSet', 'The stallholder has not said where or when to collect yet.')}
                      </p>}
                      <p className={styles.policyLine}>
                        {refundSummary(vendor.refund_policy, tt) || tt('stall.refundUnknown', 'Ask the stallholder about refunds before you pay.')}
                      </p>
                    </div>}

                  {payTotalVc > 0 && <div className={styles.pinBlock}>
                      <label className={styles.pinLabel} htmlFor="vendor-pin"><span className="fieldLabelRow">{tt("ui.wallet.pin.2cdf", "Wallet PIN")} <InfoTip id="walletPin" /></span></label>
                      <PinInput id="vendor-pin" maxLength={6} className={styles.pinInput} placeholder="••••" value={pin} onChange={e => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))} />
                    </div>}

                  {orderError && <p className={styles.orderError} role="alert">{orderError}</p>}

                  {/* CEO, 13 September 2026: nobody has to go and buy VENT
                      COINS before they can buy from a stall. */}
                  <PayShortfall needVc={payTotalVc || 0} purpose="stall_order"
                    token={session?.user?.sessionToken}
                    resume={{ door: 'stall' }}
                    onPaid={() => setOrderError('')} />

                  <button className={`${styles.checkoutBtn} goldBTN`} onClick={placeOrder} disabled={placing || !quote} type="button">
                    {placing ? tx("Placing order…") : quote ? `${tt('stall.pay', 'Pay')} ${formatNumber(quote.total_vc)} VC` : tt('stall.pay', 'Pay')}
                  </button>
                </NeedsAccount>
              </div>}
          </div>
        </div>}
    </div>;
};
const VendorStall = () => {
  const tt = useT();
  return <Suspense fallback={<div className={styles.pageContainer}>
        <Header />
        <MobileHeader />
        <main className={styles.mainContainer}>
          <Sidebar />
          <div className={styles.rightPaneContainer}>
            <p className={styles.stateText}>{tt("ui.loading.33ce", "Loading…")}</p>
          </div>
        </main>
        <BottomMenu />
      </div>}>
    <VendorStallContent />
  </Suspense>;
};
export default VendorStall;