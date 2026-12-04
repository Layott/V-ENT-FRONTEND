'use client';

import { apiMessage } from '@/lib/apiMessage';
import InfoTip from '@/components/info-tip/InfoTip';
import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useSession } from 'next-auth/react';
import Header from '@/components/header/Header';
import MobileHeader from '@/components/mobile-header/MobileHeader';
import BottomMenu from '@/components/bottom-menu/BottomMenu';
import Sidebar from '@/components/sidebar/Sidebar';
import styles from '../wallets.module.css';
import pinStyles from './pin.module.css';
import { useT } from '@/i18n/LanguageProvider';
import { useTx } from '@/i18n/LanguageProvider';
import BackLink from '@/components/back-link/BackLink';
import { loadPinStatus, pinDigits as clean4, pinProblem, savePin } from '@/lib/walletPin';
const PinPage = () => {
  const tx = useTx();
  const tt = useT();
  const {
    data: session,
    status
  } = useSession();
  const token = session?.user?.sessionToken;
  const [loading, setLoading] = useState(true);
  const [hasPin, setHasPin] = useState(null); // null until balance loads

  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Load balance → has_pin (only once the token exists).
  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    (async () => {
      setLoading(true);
      // Asked of the wallet through the one helper every PIN screen uses
      // (src/lib/walletPin.js, inbox 636).
      const answer = await loadPinStatus(token);
      if (cancelled) return;
      if (answer === null) setError(tt("api.couldNotLoadYourWallet", "Could not load your wallet."));
      else setHasPin(answer);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);
  const inputType = showPin ? 'text' : 'password';
  const changing = hasPin === true;
  const handleSubmit = async () => {
    setError('');
    setSuccess('');

    // Client validation before hitting the backend: the same rule settings
    // and onboarding use.
    const wrong = pinProblem(tt, { changing, currentPin, newPin, confirmPin });
    if (wrong) {
      setError(wrong);
      return;
    }
    setSubmitting(true);
    try {
      const data = await savePin(token, {
        newPin,
        currentPin: changing ? currentPin : ''
      });
      if (data?.status !== 'success') {
        setError(apiMessage(tt, data, "api.couldNotUpdateYourWallet", "Could not update your wallet PIN."));
        setSubmitting(false);
        return;
      }
      // Success → clear fields and flip to change-mode.
      setSuccess(changing ? tt('walletPin.changed', 'Wallet PIN changed.') : tt('walletPin.saved', 'Wallet PIN saved.'));
      setCurrentPin('');
      setNewPin('');
      setConfirmPin('');
      setHasPin(true);
    } catch (err) {
      console.error('PIN update error:', err);
      setError(tt("msg.networkErrorPleaseTryAgain", "Network error. Please try again."));
    } finally {
      setSubmitting(false);
    }
  };

  // Decide what renders inside the right pane.
  let content;
  if (status === 'loading' || !token && status !== 'unauthenticated' || loading && hasPin === null && !error) {
    // Loading / token-not-ready state.
    content = <div className={styles.formCard}>
        <div className={styles.processingState}>
          <div className={styles.spinner} />
          <p className={styles.processingTitle}>{tt("ui.loading.wallet.8518", "Loading wallet…")}</p>
          <p className={styles.processingSub}>{tt("ui.checking.pin.status.40ca", "Checking your PIN status.")}</p>
        </div>
      </div>;
  } else if (!token && status === 'unauthenticated') {
    // Signed-out fallback.
    content = <div className={styles.formCard}>
        <div className={styles.successCenter}>
          <h3 className={styles.successTitle}>{tt("ui.sign.required.934d", "Sign in required")}</h3>
          <p className={styles.successSub}>
            {tt("ui.log.set.change.wallet.d33d", "Log in to set or change your wallet PIN.")}
          </p>
          <Link href="/login" className={`${styles.btn} ${styles.btnRed} ${styles.btnFull}`}>
            {tt("ui.go.login.376d", "Go to login")}
          </Link>
        </div>
      </div>;
  } else {
    // Set / change PIN form.
    content = <div className={styles.formCard}>
        <div className={styles.formCardHeader}>
          <p className={styles.formCardSub}>
            {changing ? tx("Enter your current PIN, then choose a new 4-digit PIN.") : tx("Choose a 4-digit PIN. You will use it to authorise sends and withdrawals.")}
          </p>
        </div>

        {changing && <div className={styles.formGroup}>
            <label className={styles.formLabel} htmlFor="currentPin"><span className="fieldLabelRow">{tt("ui.current.pin.91fe", "Current PIN")} <InfoTip id="currentPin" /></span></label>
            <input id="currentPin" className={`${styles.formInput} ${pinStyles.pinField}`} type={inputType} inputMode="numeric" autoComplete="off" maxLength={4} placeholder="••••" value={currentPin} onChange={e => {
          setCurrentPin(clean4(e.target.value));
          setError('');
          setSuccess('');
        }} />
          </div>}

        <div className={styles.formGroup}>
          <label className={styles.formLabel} htmlFor="newPin"><span className="fieldLabelRow">{tt("ui.new.pin.bd54", "New PIN")} <InfoTip id="walletPin" /></span></label>
          <input id="newPin" className={`${styles.formInput} ${pinStyles.pinField}`} type={inputType} inputMode="numeric" autoComplete="off" maxLength={4} placeholder="••••" value={newPin} onChange={e => {
          setNewPin(clean4(e.target.value));
          setError('');
          setSuccess('');
        }} />
          <p className={pinStyles.helperText}>
            {tt("ui.use.digits.you'll.remember.ede1", "Use 4 digits you'll remember. Avoid 1234 or your birth year.")}
          </p>
        </div>

        <div className={styles.formGroup}>
          <label className={styles.formLabel} htmlFor="confirmPin"><span className="fieldLabelRow">{tt("ui.confirm.pin.96b3", "Confirm PIN")} <InfoTip id="confirmPin" /></span></label>
          <input id="confirmPin" className={`${styles.formInput} ${pinStyles.pinField}`} type={inputType} inputMode="numeric" autoComplete="off" maxLength={4} placeholder="••••" value={confirmPin} onChange={e => {
          setConfirmPin(clean4(e.target.value));
          setError('');
          setSuccess('');
        }} />
        </div>

        <label className={styles.checkboxRow}>
          <input type="checkbox" checked={showPin} onChange={e => setShowPin(e.target.checked)} />
          {tt("ui.show.pin.6ffb", "Show PIN")}
        <InfoTip id="showPin" /></label>

        <div className={`${styles.notice} ${styles.noticeInfo}`}>
          {tt("ui.pin.protects.wallet.spends.84a2", "Your PIN protects wallet spends. Never share it - V-ENT staff will never ask for it.")}
        </div>

        {success && <div className={`${styles.notice} ${pinStyles.noticeSuccess}`}>{success}</div>}
        {error && <div className={`${styles.notice} ${styles.noticeError}`}>{error}</div>}

        <div className={`${styles.btnRow} ${pinStyles.pinActions}`}>
          <Link href="/wallets" className={`${styles.btn} ${styles.btnGhost}`}>
            {tt("ui.cancel.77df", "Cancel")}
          </Link>
          <button type="button" className={`${styles.btn} ${styles.btnRed}`} onClick={handleSubmit} disabled={submitting}>
            {submitting ? tx("Saving…") : changing ? tx("Update PIN") : tx("Set PIN")}
          </button>
        </div>
      </div>;
  }
  return <div className={styles.pageContainer}>
      <Header />
      <MobileHeader />

      <main className={styles.mainContainer}>
        <Sidebar />

        <div className={styles.rightPaneContainer}>
          <div className={styles.pageHeader}>
            <div className={styles.pageHeaderLeft}>
              <h1 className={styles.pageTitle}>{tt("ui.wallet.pin.2cdf", "Wallet PIN")}</h1>
              <p className={styles.pageSubtitle}>
                {tt("ui.secure.sends.withdrawals.digit.1db8", "Secure your sends and withdrawals with a 4-digit PIN.")}
              </p>
            </div>
            <BackLink href="/wallets" className={styles.sectionLink}>
              {tt("ui.back.wallet.f0f5", "Back to wallet")}
            </BackLink>
          </div>

          {content}
        </div>
      </main>

      <BottomMenu />
    </div>;
};
export default PinPage;