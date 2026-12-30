'use client';

// The exchange rates, and how old each one is.
//
// They were seeded by hand and went stale immediately: the seeded cedi rate was
// 0.0098 when the real one was 0.00827, a 15 per cent error on every price a
// Ghanaian reader saw. Nothing on the platform showed that, because a stale rate
// looks exactly like a good one.
//
// Since 30 December 2026 (inbox 761) they keep themselves: the Central Bank of
// Nigeria's dollar every fifteen minutes, plus the margin set at the top of this
// page, and every other currency worked out through it. Typing a rate pins that
// one currency until "Follow the CBN rate" is pressed.
//
// These change what somebody READS. Money moves in naira, and the page says so,
// because an admin who thinks they are setting a charge would be setting the
// wrong thing entirely.

import { apiMessage } from '@/lib/apiMessage';
import { useAutoRefresh } from '@/lib/useLiveData';
import { useState, useEffect, useCallback } from 'react';
import { appLocale } from '@/lib/appLocale';
import { formatDate, formatDateTime } from '@/lib/datetime';
import AdminNav from '@/components/admin/AdminNav';
import AdminHeader from '@/components/admin/AdminHeader';
import { useAdminAuth } from '@/components/admin/useAdminAuth';
import { AdminToastProvider, useAdminToast } from '@/components/admin/AdminToast';
import shared from '@/components/admin/admin.module.css';
import styles from './rates.module.css';
import { useT } from '@/i18n/LanguageProvider';
import { adminToken } from '@/lib/adminToken'
import { markScrimDown, isScrimClick } from '@/lib/scrim';
const DAY = 24 * 60 * 60 * 1000;
const naira = value => `₦${Number(value).toLocaleString(appLocale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
function RatesInner() {
  const tt = useT();
  const {
    admin,
    loading: authLoading,
    logout
  } = useAdminAuth();
  const toast = useAdminToast();
  const [rows, setRows] = useState([]);
  const [dollar, setDollar] = useState(null);
  // What is being typed, or null while the saved margin is shown.
  const [margin, setMargin] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const call = useCallback(async (path, options = {}) => {
    const token = adminToken();
    let res;
    try {
      res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/auth/admin${path}`, {
      ...options,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(options.body ? {
          'Content-Type': 'application/json'
        } : {}),
        ...(options.headers || {})
      }
      });
    } catch {
      // A request that never arrives has to end somewhere, or the page sits on
      // "Loading..." for ever and reads as a slow server rather than a broken
      // connection.
      return {
        ok: false,
        body: { status: 'error', code: 'NETWORK_UNREACHABLE', message: 'Could not reach the server.' },
      };
    }
    let body = {};
    try {
      body = await res.json();
    } catch {
      body = {};
    }
    return {
      ok: res.ok && body.status === 'success',
      body
    };
  }, []);
  const load = useCallback(async ({ quiet = false } = {}) => {
    if (!quiet) setLoading(true);
    if (!quiet) setError('');
    const {
      ok,
      body
    } = await call('/rates/');
    if (ok) {
      setRows(body.data?.results || []);
      setDollar(body.data?.dollar || null);
    } else setError(apiMessage(tt, body, 'api.failedToLoadRates', 'Could not load the rates.'));
    setLoading(false);
  }, [call]);

  // Keeps itself current. See useAutoRefresh: quiet stops a refresh
  // flashing the loading state over content somebody is reading.
  useAutoRefresh(() => load({ quiet: true }));
  useEffect(() => {
    if (!authLoading && admin) load();
  }, [authLoading, admin, load]);
  const refresh = async () => {
    setBusy(true);
    const {
      ok,
      body
    } = await call('/rates/refresh/', {
      method: 'POST'
    });
    setBusy(false);
    if (ok) {
      // The server's own wording is English. It is a count, so it translates
      // here rather than arriving already-worded.
      const n = body.data?.updated ?? 0;
      toast.push(tt('admin.ratesRefreshed', '{n} rates updated.').replace('{n}', n), 'success');
      (body.data?.skipped || []).forEach(s => toast.push(s, 'error'));
      await load();
      return;
    }
    // A failed refresh is not a broken page: the old rates are still there and
    // still shown, so say what happened and leave them be.
    toast.push(apiMessage(tt, body, 'api.ratesFeedUnavailable', 'The rates service could not be reached. The rates already here have been left alone.'), 'error');
    await load({ quiet: true });
  };
  const saveMargin = async e => {
    e.preventDefault();
    setBusy(true);
    const { ok, body } = await call('/rates/margin/', {
      method: 'PATCH',
      body: JSON.stringify({ margin_pct: margin })
    });
    setBusy(false);
    if (!ok) {
      toast.push(apiMessage(tt, body, 'api.failed', 'Failed.'), 'error');
      return;
    }
    toast.push(tt('admin.marginSaved', 'Margin saved. Every price in another currency now uses it.'), 'success');
    setMargin(null);
    await load({ quiet: true });
  };
  const follow = async row => {
    setBusy(true);
    const { ok, body } = await call(`/rates/${row.code}/`, {
      method: 'PATCH',
      body: JSON.stringify({ follow: true })
    });
    setBusy(false);
    if (ok) {
      toast.push(tt('admin.rateFollows', '{code} follows the CBN rate again.').replace('{code}', row.code), 'success');
      await load({ quiet: true });
    } else toast.push(apiMessage(tt, body, 'api.failed', 'Failed.'), 'error');
  };
  const setRate = async (row, value) => {
    setBusy(true);
    const {
      ok,
      body
    } = await call(`/rates/${row.code}/`, {
      method: 'PATCH',
      body: JSON.stringify({
        rate_from_ngn: value
      })
    });
    setBusy(false);
    if (ok) {
      toast.push(tt('admin.rateSaved', 'Rate saved.'), 'success');
      await load();
    } else toast.push(apiMessage(tt, body, 'api.failed', 'Failed.'), 'error');
  };
  const toggle = async row => {
    setBusy(true);
    const {
      ok,
      body
    } = await call(`/rates/${row.code}/`, {
      method: 'PATCH',
      body: JSON.stringify({
        is_active: !row.is_active
      })
    });
    setBusy(false);
    if (ok) {
      await load();
    } else toast.push(apiMessage(tt, body, 'api.failed', 'Failed.'), 'error');
  };

  /** How old a rate is, said plainly. A number nobody can date is a number
   *  nobody can trust. */
  const age = iso => {
    if (!iso) return tt('admin.rateNever', 'never');
    const then = new Date(iso).getTime();
    const days = Math.floor((Date.now() - then) / DAY);
    if (days <= 0) return tt('admin.rateToday', 'today');
    if (days === 1) return tt('admin.rateYesterday', 'yesterday');
    return tt('admin.rateDaysAgo', '{n} days ago').replace('{n}', days);
  };
  const isStale = iso => !iso || Date.now() - new Date(iso).getTime() > 3 * DAY;
  if (authLoading) return null;
  return <div className={shared.pageContainer}>
      <div className={`${shared.sidebarOverlay} ${sidebarOpen ? shared.open : ''}`} onPointerDown={markScrimDown} data-scrim="" onClick={(e) => isScrimClick(e) && (setSidebarOpen(false))} />
      <AdminNav admin={admin} onLogout={logout} sidebarOpen={sidebarOpen} badges={{}} />
      <div className={shared.mainContainer}>
        <AdminHeader admin={admin} onLogout={logout} onMenuOpen={() => setSidebarOpen(true)} />
        <main className={shared.contentArea}>
          <div className={shared.pageHeader}>
            <div>
              <h1 className={shared.pageTitle}>{tt('admin.ratesTitle', 'Exchange rates')}</h1>
              <p className={shared.pageSubtitle}>
                {tt('admin.ratesSubtitle', 'What one naira buys, for showing prices in other currencies.')}
              </p>
            </div>
            <button type="button" className={styles.refreshBtn} disabled={busy || loading} onClick={refresh}>
              {busy ? tt('admin.ratesRefreshing', 'Fetching…') : tt('admin.ratesReadNow', 'Read the rates now')}
            </button>
          </div>

          {error && <p className={shared.errorText}>{error}</p>}

          {dollar && <section className={`${shared.card} ${styles.dollar}`}>
              <div className={styles.dollarNow}>
                <h2 className={styles.dollarTitle}>{tt('admin.dollarTitle', 'One dollar')}</h2>
                {dollar.naira ? <>
                    <p className={styles.dollarFigure}>{naira(dollar.naira_with_margin)}</p>
                    <p className={styles.dollarNote}>
                      {(dollar.source === 'cbn'
                        ? tt('admin.dollarCbn', 'The CBN rate of {day} is {rate}. Last read {when}.')
                        : tt('admin.dollarFeed', 'The CBN has not been read yet, so this is the published feed of {day}: {rate}. Last read {when}.'))
                        .replace('{day}', formatDate(dollar.day))
                        .replace('{rate}', naira(dollar.naira))
                        .replace('{when}', formatDateTime(dollar.checked_at))}
                    </p>
                  </> : <p className={styles.dollarNote}>{tt('admin.dollarNone', 'No dollar rate has been read yet. Press "Read the rates now".')}</p>}
                {(dollar.waiting || []).map(w => <p key={w.day} className={`${styles.dollarNote} ${styles.stale}`}>
                    {tt('admin.dollarHeld', 'The CBN rate of {day} ({rate}) is more than 20% away from the one in use, so it is held until the next day agrees with it.')
                      .replace('{day}', formatDate(w.day)).replace('{rate}', naira(w.naira))}
                  </p>)}
                <p className={styles.dollarNote}>{tt('money.rateSource', 'Source: Central Bank of Nigeria (www.cbn.gov.ng)')}</p>
              </div>
              <form className={styles.marginForm} onSubmit={saveMargin}>
                <label className={styles.marginLabel} htmlFor="margin">{tt('admin.margin', 'Margin added to the CBN rate, in percent')}</label>
                <div className={styles.marginRow}>
                  <input id="margin" className={styles.marginInput} type="number" inputMode="decimal" min="0" max="100" step="0.01" required
                    value={margin ?? dollar.margin_pct} disabled={busy} onChange={e => setMargin(e.target.value)} />
                  <button type="submit" className={styles.refreshBtn}
                    disabled={busy || margin === null || margin === '' || Number(margin) === Number(dollar.margin_pct)}>
                    {tt('admin.marginSave', 'Save margin')}
                  </button>
                </div>
              </form>
            </section>}

          <div className={shared.card}>
            <p className={styles.hint}>
              {tt('admin.ratesHintCbn', 'These change what people read, never what they are charged: V-ENT is paid in naira, and a card in another currency is charged at Flutterwave\'s own rate. The CBN is read every 15 minutes. How many of each currency a dollar buys is read every night. A rate you type stays until you press "Follow the CBN rate".')}
            </p>

            {loading ? <p className={shared.stateText}>{tt('ui.loading.33ce', 'Loading…')}</p> : <div className={styles.rows}>
                  {rows.map(row => <div key={row.code} className={`${styles.row} ${row.is_active ? '' : styles.off}`}>
                      <div className={styles.who}>
                        <strong className={styles.code}>{row.code}</strong>
                        <span className={styles.name}>{row.name}</span>
                        <span className={styles.symbol}>{row.symbol}</span>
                      </div>

                      <div className={styles.rateBox}>
                        {row.code === 'NGN' ? <span className={styles.baseNote}>{tt('admin.rateBase', 'the base')}</span> : <input key={row.rate_from_ngn} aria-label={tt('admin.rateFor', 'What one naira buys in {code}').replace('{code}', row.code)} className={styles.rateInput} type="number" step="0.00000001" min="0" defaultValue={row.rate_from_ngn} disabled={busy} onBlur={e => {
                    const next = e.target.value;
                    if (next && Number(next) !== Number(row.rate_from_ngn)) setRate(row, next);
                  }} />}
                      </div>

                      <span className={`${styles.age} ${isStale(row.rate_updated) && row.code !== 'NGN' ? styles.stale : ''}`}>
                        {tt('admin.rateUpdated', 'updated {when}').replace('{when}', age(row.rate_updated))}
                      </span>

                      <span className={styles.example}>
                        {row.set_by_hand && <strong className={styles.byHand}>{tt('admin.rateByHand', 'Set by hand')}</strong>}
                        {row.code !== 'NGN' && tt('admin.rateExample', '₦10,000 reads as {amount}').replace('{amount}', `${row.symbol}${(10000 * Number(row.rate_from_ngn)).toLocaleString(appLocale(), {
                    maximumFractionDigits: 2
                  })}`)}
                      </span>

                      {row.code !== 'NGN' && <div className={styles.rowActions}>
                          {row.set_by_hand && row.can_follow && <button type="button" className={styles.ghostBtn} disabled={busy} onClick={() => follow(row)}>
                              {tt('admin.rateFollow', 'Follow the CBN rate')}
                            </button>}
                          <button type="button" className={styles.ghostBtn} disabled={busy} onClick={() => toggle(row)}>
                            {row.is_active ? tt('admin.rateHide', 'Hide') : tt('admin.rateShow', 'Show')}
                          </button>
                        </div>}
                    </div>)}
                </div>}
          </div>
        </main>
      </div>
    </div>;
}
export default function AdminRatesPage() {
  return <AdminToastProvider>
      <RatesInner />
    </AdminToastProvider>;
}
