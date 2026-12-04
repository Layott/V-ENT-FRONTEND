'use client';

import { useState, useEffect, Suspense } from 'react';
import { useAutoRefresh } from '@/lib/useLiveData';
import { useSession } from 'next-auth/react';
import { useRouter, useSearchParams } from 'next/navigation';
import Header from '@/components/header/Header';
import MobileHeader from '@/components/mobile-header/MobileHeader';
import BottomMenu from '@/components/bottom-menu/BottomMenu';
import Sidebar from '@/components/sidebar/Sidebar';
import TransactionTable from '@/components/wallet/TransactionTable';
import styles from '../wallets.module.css';
import { useT } from '@/i18n/LanguageProvider';
import BackLink from '@/components/back-link/BackLink';
const HistoryContent = () => {
  const tt = useT();
  const {
    data: session
  } = useSession();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(true);
  const authHeaders = () => ({
    'Content-Type': 'application/json',
    ...(session?.user?.sessionToken ? {
      Authorization: `Bearer ${session.user.sessionToken}`
    } : {})
  });
  const [liveTick, setLiveTick] = useState(0);
  useAutoRefresh(() => setLiveTick(t => t + 1), [], { interval: 30000 });

  useEffect(() => {
    const quiet = liveTick > 0;
    let cancelled = false;
    // The wallet API is mounted under /auth/ - without the prefix this 404s and
    // the page silently renders "No transactions match your filters."
    if (!session?.user?.sessionToken) return;
    (async () => {
      if (!quiet) setLoading(true);
      try {
        const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/auth/wallet/transactions/`, {
          headers: authHeaders()
        });
        const data = await res.json();
        if (!cancelled && data?.status === 'success') {
          setTransactions(data.data?.transactions || []);
        }
      } catch (err) {
        console.error('History fetch error:', err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.user?.sessionToken, liveTick]);
  // Whether the address carries a filter (check-empty-blame).
  const filtersSet = ['type', 'status', 'q', 'from', 'to'].some(k => searchParams?.get(k));
  return <div className={styles.pageContainer}>
      <Header />
      <MobileHeader />

      <main className={styles.mainContainer}>
        <Sidebar />

        <div className={styles.rightPaneContainer}>
          <BackLink href="/wallets">{tt('back.toWallets', 'Back to wallets')}</BackLink>
          <div className={styles.pageHeader}>
            <div className={styles.pageHeaderLeft}>
              <h1 className={styles.pageTitle}>{tt("ui.transaction.history.4ed3", "Transaction History")}</h1>
              <p className={styles.pageSubtitle}>{tt("ui.every.wallet.movement.full.1d32", "Every wallet movement, with full filters and detail.")}</p>
            </div>
          </div>

          <TransactionTable transactions={transactions} loading={loading} showFilters showAdvancedFilters rowsPerPage={12} initial={{
          type: searchParams?.get('type') || '',
          status: searchParams?.get('status') || '',
          search: searchParams?.get('q') || '',
          from: searchParams?.get('from') || '',
          to: searchParams?.get('to') || ''
        }} onFiltersChange={f => {
          const params = new URLSearchParams();
          if (f.type) params.set('type', f.type);
          if (f.status) params.set('status', f.status);
          if (f.search) params.set('q', f.search);
          if (f.from) params.set('from', f.from);
          if (f.to) params.set('to', f.to);
          const qs = params.toString();
          router.replace(`/wallets/history${qs ? `?${qs}` : ''}`, {
            scroll: false
          });
        }} emptyText={filtersSet
          ? tt("wallet.noMatchingTransactions", "No transactions match your filters.")
          : tt("wallet.noTransactions", "No transactions yet. Top up your wallet to get started.")} />
        </div>
      </main>

      <BottomMenu />
    </div>;
};
const HistoryPage = () => {
  const tt = useT();
  return <Suspense fallback={<div style={{
    minHeight: '100vh',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    background: '#131316'
  }}>
      <p style={{
      color: 'rgba(255,255,255,0.4)',
      fontFamily: 'sans-serif'
    }}>{tt("ui.loading.33ce", "Loading…")}</p>
    </div>}>
    <HistoryContent />
  </Suspense>;
};
export default HistoryPage;