'use client';

import { useVerification } from '@/lib/platformModules';
import InfoTip from '@/components/info-tip/InfoTip';
import { useState, useEffect, useCallback } from 'react';
import { useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import shared from './settingsShared.module.css';
import styles from './PaymentsPanel.module.css';
import { useT } from '@/i18n/LanguageProvider';
import { useTx } from '@/i18n/LanguageProvider';
import { markScrimDown, isScrimClick } from '@/lib/scrim';
import { apiMessage } from '@/lib/apiMessage';
import { loadPinStatus, pinDigits, pinProblem, savePin } from '@/lib/walletPin';
const METHODS = [{
  v: 'wallet',
  label: 'V-ENT Wallet (VC)'
}, {
  v: 'card',
  label: 'Saved card'
}, {
  v: 'bank',
  label: 'Bank transfer'
}, {
  v: 'paystack',
  label: 'Paystack at checkout'
}];
const BRAND_COLORS = {
  Visa: '#1a1f71',
  Mastercard: '#eb001b',
  Verve: '#00b14f',
  Amex: '#006fcf'
};
const PaymentsPanel = ({
  payments = {},
  user = {},
  onSave,
  showToast
}) => {
  const tx = useTx();
  const tt = useT();
  const verification = useVerification();
  const {
    data: session
  } = useSession();
  const router = useRouter();
  const [defaultMethod, setDefaultMethod] = useState(payments.default_method || 'wallet');
  const [savedCards, setSavedCards] = useState(payments.saved_cards || []);
  const [savedBanks, setSavedBanks] = useState(payments.saved_banks || []);
  const [showAddCard, setShowAddCard] = useState(false);
  // The card whose Remove has been pressed once.
  const [removingCard, setRemovingCard] = useState(null);
  const [showPinModal, setShowPinModal] = useState(false);
  const [currentPin, setCurrentPin] = useState('');
  const [pinValue, setPinValue] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [pinError, setPinError] = useState('');
  const [pinBusy, setPinBusy] = useState(false);
  // Whether the wallet has a PIN, asked of the wallet itself (inbox 636).
  // This read a `wallet_pin_set` flag out of the settings blob, which the PIN
  // never touched: Save wrote the flag, sent no PIN, and the reload said
  // "No PIN set yet". Null until the wallet answers.
  const [hasPin, setHasPin] = useState(null);
  useEffect(() => {
    setDefaultMethod(payments.default_method || 'wallet');
    setSavedCards(payments.saved_cards || []);
    setSavedBanks(payments.saved_banks || []);
  }, [payments]);
  const pinToken = session?.user?.sessionToken;
  useEffect(() => {
    if (!pinToken) return undefined;
    let cancelled = false;
    loadPinStatus(pinToken).then(answer => {
      if (!cancelled) setHasPin(answer);
    });
    return () => {
      cancelled = true;
    };
  }, [pinToken]);
  const persist = async next => {
    await onSave?.(next);
  };
  // Only what the payments settings own. Cards live on SavedCard rows and were
  // resent with every save, which the server dropped quietly; it now refuses a
  // name it does not own (inbox 636), so the save sends the one field it sets.
  const setMethod = async v => {
    setDefaultMethod(v);
    await persist({
      default_method: v
    });
  };
  // The default card lives on the server, on the SavedCard row, because it is
  // what the next renewal charges. Until 12 September this wrote the choice
  // into the settings blob and left the row alone: the badge moved, the page
  // reloaded from the server, and the badge moved back. The endpoint that
  // actually sets it had no caller.
  const setDefaultCard = async id => {
    const {
      res,
      body
    } = await cardAction(`/auth/wallet/cards/${id}/default/`);
    showToast?.(body.message || (res.ok
      ? tt('payments.defaultCardSet', 'Default card updated')
      : tt('payments.defaultCardFailed', 'That card could not be made the default')));
    if (res.ok) await loadCards();
  };
  const removeCard = async id => {
    const {
      res,
      body
    } = await cardAction(`/auth/wallet/cards/${id}/remove/`);
    showToast?.(body.message || (res.ok
      ? tt('payments.cardRemoved', 'Card removed')
      : tt('payments.cardRemoveFailed', 'Could not remove it')));
    if (res.ok) await loadCards();
  };

  // Cards are read from the server, not from a settings blob, because a saved
  // card is an authorization Paystack holds rather than a preference.
  const loadCards = useCallback(async () => {
    const token = session?.user?.sessionToken;
    if (!token) return;
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/auth/wallet/cards/`, {
        headers: {
          Authorization: `Bearer ${token}`
        }
      });
      if (!res.ok) return;
      const body = await res.json();
      setSavedCards(body?.data?.cards || []);
    } catch {
      /* the panel still renders what it was handed */
    }
  }, [session]);
  useEffect(() => {
    loadCards();
  }, [loadCards]);
  const cardAction = async (path, body) => {
    const token = session?.user?.sessionToken;
    const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}${path}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(body || {})
    });
    return {
      res,
      body: await res.json()
    };
  };

  // Saving a card happens by using it: a top-up carries "save this card", and
  // Paystack hands back an authorization plus the brand and last four. There is
  // no form here that could ask for a card number, which is the point.
  const startCardTopUp = () => {
    router.push('/wallets/topup?save_card=1');
  };
  const closePinModal = () => {
    setShowPinModal(false);
    setCurrentPin('');
    setPinValue('');
    setConfirmPin('');
    setPinError('');
  };
  // The PIN goes to the wallet, the one place it is kept and the one every
  // send, withdrawal and coin payment checks (wallets.check_pin).
  const submitPin = async e => {
    e.preventDefault();
    const changing = hasPin === true;
    const problem = pinProblem(tt, {
      changing,
      currentPin,
      newPin: pinValue,
      confirmPin
    });
    if (problem) {
      setPinError(problem);
      return;
    }
    setPinBusy(true);
    setPinError('');
    const body = await savePin(pinToken, {
      newPin: pinValue,
      currentPin: changing ? currentPin : ''
    });
    setPinBusy(false);
    if (body?.status !== 'success') {
      setPinError(apiMessage(tt, body, 'walletPin.saveFailed', 'Your wallet PIN was not saved. Try again.'));
      return;
    }
    // Read back from the wallet rather than assumed, so the card says what
    // the server holds.
    setHasPin((await loadPinStatus(pinToken)) ?? true);
    closePinModal();
    showToast?.(changing ? tt('walletPin.changed', 'Wallet PIN changed.') : tt('walletPin.saved', 'Wallet PIN saved.'));
  };
  return <div className={shared.formStack}>
      {/* Default payment method */}
      <div className={shared.card}>
        <h3 className={shared.cardTitle}>{tt("ui.default.payment.method.37f8", "Default payment method")}<InfoTip id="defaultPayment" /></h3>
        <p className={shared.cardSub}>{tt("ui.used.tournament.fees.ticket.d847", "Used for tournament fees, ticket purchases, and marketplace orders.")}</p>

        <div className={shared.formGroup}>
          <select className={shared.formSelect} value={defaultMethod} onChange={e => setMethod(e.target.value)}>
            {METHODS.map(m => <option key={m.v} value={m.v}>{tx(m.label)}</option>)}
          </select>
        </div>
      </div>

      {/* Saved cards */}
      <div className={shared.card}>
        <div className={styles.cardHeaderRow}>
          <div>
            <h3 className={shared.cardTitle}>{tt("ui.saved.cards.2a2f", "Saved cards")}<InfoTip id="savedCards" /></h3>
            <p className={shared.cardSub}>{tt("ui.manage.cards.used.top.4456", "Manage cards used to top up your V-ENT wallet.")}</p>
          </div>
          <button type="button" className={`${shared.btn} ${shared.btnSm} ${shared.goldBTN}`} onClick={() => setShowAddCard(true)}>
            {tt("ui.add.card.8ebb", "+ Add card")}
          </button>
        </div>

        {savedCards.length === 0 ? <div className={styles.emptyCard}>
            {tt("ui.no.saved.cards.yet.091f", "No saved cards yet. Add one to enable one-tap top-ups.")}
          </div> : <div className={styles.cardList}>
            {savedCards.map(c => <div key={c.id} className={styles.cardItem}>
                <div className={styles.cardChip} style={{
            background: BRAND_COLORS[c.brand] || '#303136'
          }}>
                  {c.brand}
                </div>
                <div className={styles.cardMeta}>
                  <span className={styles.cardNum}>•••• •••• •••• {c.last4}</span>
                  <span className={styles.cardExp}>
                    {tt("ui.exp.5871", "Exp")} {String(c.exp_month).padStart(2, '0')}/{String(c.exp_year).slice(-2)}
                  </span>
                </div>
                <div className={styles.cardActions}>
                  {c.is_default ? <span className={`${shared.verifyBadge} ${shared.verifyBadgeOk}`}>{tt("ui.default.808d", "Default")}</span> : <button type="button" className={`${shared.btn} ${shared.btnSm} ${shared.ghostBTN}`} onClick={() => setDefaultCard(c.id)}>
                      {tt("ui.set.default.cddb", "Set default")}
                    </button>}
                  {removingCard !== c.id && <button type="button" className={`${shared.btn} ${shared.btnSm} ${shared.ghostBTN} ${styles.removeBtn}`} onClick={() => setRemovingCard(c.id)} aria-label={tt("ui.remove.card.872f", "Remove card")}>
                    {tt("ui.remove.e963", "Remove")}
                  </button>}
                  {removingCard === c.id && <>
                    <button type="button" className={`${shared.btn} ${shared.btnSm} ${shared.ghostBTN} ${styles.removeBtn}`} onClick={() => { setRemovingCard(null); removeCard(c.id); }}>
                      {tt('payments.removeCardConfirm', 'Remove this card?')}
                    </button>
                    <button type="button" className={`${shared.btn} ${shared.btnSm} ${shared.ghostBTN}`} onClick={() => setRemovingCard(null)}>
                      {tt('payments.keepCard', 'Keep it')}
                    </button>
                  </>}
                </div>
              </div>)}
          </div>}
      </div>

      {/* Saved banks */}
      <div className={shared.card}>
        <div className={styles.cardHeaderRow}>
          <div>
            <h3 className={shared.cardTitle}>{tt("ui.saved.bank.accounts.e863", "Saved bank accounts")}<InfoTip id="savedBanks" /></h3>
            <p className={shared.cardSub}>{tt("ui.used.withdrawals.local.banks.418e", "Used for withdrawals to local banks.")}</p>
          </div>
        </div>

        {verification && !user?.kyc_verified ? <div className={styles.kycGate}>
            <div className={styles.kycGateIcon}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <rect x="3" y="11" width="18" height="11" rx="2" />
                <path d="M7 11V7a5 5 0 0 1 10 0v4" />
              </svg>
            </div>
            <div>
              <p className={styles.kycGateTitle}>{tt("ui.kyc.verification.required.a664", "KYC verification required")}</p>
              <p className={styles.kycGateSub}>
                {tt("ui.complete.identity.verification.add.62de", "Complete identity verification to add bank accounts and withdraw to local banks.")}
              </p>
            </div>
            <button type="button" className={`${shared.btn} ${shared.btnSm} ${'redBTN'}`} onClick={() => showToast?.('KYC flow coming soon')}>
              {tt("ui.verify.identity.c88b", "Verify identity")}
            </button>
          </div> : savedBanks.length === 0 ? <div className={styles.emptyCard}>{tt("ui.no.bank.accounts.linked.1f77", "No bank accounts linked yet.")}</div> : <div className={styles.bankList}>
            {savedBanks.map(b => <div key={b.id} className={styles.bankItem}>
                <div className={styles.bankMeta}>
                  <span className={styles.bankName}>{b.bank_name}</span>
                  <span className={styles.bankNum}>•••• {String(b.account_number).slice(-4)}</span>
                  <span className={styles.bankHolder}>{b.account_name}</span>
                </div>
                {b.is_default && <span className={`${shared.verifyBadge} ${shared.verifyBadgeOk}`}>{tt("ui.default.808d", "Default")}</span>}
              </div>)}
          </div>}
      </div>

      {/* Wallet PIN */}
      <div className={shared.card}>
        <h3 className={shared.cardTitle}>{tt("ui.wallet.pin.2cdf", "Wallet PIN")}<InfoTip id="walletPin" /></h3>
        <p className={shared.cardSub}>
          {tt("ui.required.outgoing.transfers.withdrawals.3b52", "Required for outgoing transfers and withdrawals. Choose a 4-digit PIN you can remember.")}
        </p>

        <div className={shared.toggleRow}>
          <div className={shared.toggleRowLabel}>
            {hasPin === null ? <span className={shared.toggleRowSub}>{tt("ui.checking.pin.status.40ca", "Checking your PIN status.")}</span> : <>
            <span className={shared.toggleRowTitle}>
              {hasPin ? tx("PIN is set") : tx("No PIN set yet")}{' '}
              <span className={`${shared.verifyBadge} ${hasPin ? shared.verifyBadgeOk : shared.verifyBadgeWarn}`}>
                {hasPin ? tt('walletPin.active', 'Active') : tt('walletPin.required', 'Required')}
              </span>
            </span>
            <span className={shared.toggleRowSub}>
              {hasPin ? tx("You can change your PIN at any time.") : tx("You will not be able to send or withdraw VC until you set a PIN.")}
            </span>
            </>}
          </div>
          {hasPin !== null && <button type="button" className={`${shared.btn} ${shared.btnSm} ${hasPin ? shared.ghostBTN : 'quietBTN'}`} onClick={() => setShowPinModal(true)}>
            {hasPin ? tx("Change PIN") : tx("Set PIN")}
          </button>}
        </div>
      </div>

      {/* Add card modal */}
      {showAddCard && <div className={shared.modalBackdrop} onPointerDown={markScrimDown} data-scrim="" onClick={(e) => isScrimClick(e) && (setShowAddCard(false))}>
          <div className={shared.modal} onClick={e => e.stopPropagation()}>
            <h3 className={shared.modalTitle}>{tt("ui.add.card.5e8c", "Add a card")}</h3>
            <p className={shared.modalSub}>
              {tt("ui.v.ent.never.sees.d494", "V-ENT never sees your card number. You add a card by using it once: make a top-up,\n              tick \"save this card\", and Paystack hands back a token we can charge again.\n              The brand, the last four digits and the expiry come from them, so they are right.")}
            </p>
            <div className={shared.modalActions}>
              <button type="button" className={`${shared.btn} ${shared.ghostBTN}`} onClick={() => setShowAddCard(false)}>
                {tt("ui.cancel.77df", "Cancel")}
              </button>
              <button type="button" className={`${shared.btn} ${shared.goldBTN}`} onClick={startCardTopUp}>
                {tt("ui.top.up.save.card.f475", "Top up and save the card")}
              </button>
            </div>
          </div>
        </div>}

      {showPinModal && <div className={shared.modalBackdrop} onPointerDown={markScrimDown} data-scrim="" onClick={(e) => isScrimClick(e) && closePinModal()}>
          <div className={shared.modal} onClick={e => e.stopPropagation()}>
            <h3 className={shared.modalTitle}>{hasPin ? tx("Change wallet PIN") : tx("Set wallet PIN")}</h3>
            <p className={shared.modalSub}>
              {tt("ui.choose.digit.pin.avoid.d227", "Choose a 4-digit PIN. Avoid easy combinations like 1234 or your birth year.")}
            </p>

            <form onSubmit={submitPin}>
              {hasPin && <div className={shared.formGroup}>
                <label className={shared.formLabel} htmlFor="curpin"><span className="fieldLabelRow">{tt("ui.current.pin.91fe", "Current PIN")} <InfoTip id="currentPin" /></span></label>
                <input id="curpin" type="password" inputMode="numeric" autoComplete="off" maxLength={4} className={shared.formInput} value={currentPin} onChange={e => { setCurrentPin(pinDigits(e.target.value)); setPinError(''); }} placeholder="••••" />
              </div>}
              <div className={shared.formGroup}>
                <label className={shared.formLabel} htmlFor="pin"><span className="fieldLabelRow">{tt("ui.new.pin.bd54", "New PIN")} <InfoTip id="walletPin" /></span></label>
                <input id="pin" type="password" inputMode="numeric" autoComplete="off" maxLength={4} className={shared.formInput} value={pinValue} onChange={e => { setPinValue(pinDigits(e.target.value)); setPinError(''); }} placeholder="••••" />
              </div>
              <div className={shared.formGroup}>
                <label className={shared.formLabel} htmlFor="cpin"><span className="fieldLabelRow">{tt("ui.confirm.pin.96b3", "Confirm PIN")} <InfoTip id="confirmPin" /></span></label>
                <input id="cpin" type="password" inputMode="numeric" autoComplete="off" maxLength={4} className={shared.formInput} value={confirmPin} onChange={e => { setConfirmPin(pinDigits(e.target.value)); setPinError(''); }} placeholder="••••" />
              </div>

              {pinError && <p className={styles.pinError} role="alert">{pinError}</p>}

              <div className={shared.modalActions}>
                <button type="button" className={`${shared.btn} ${shared.ghostBTN}`} onClick={closePinModal}>
                  {tt("ui.cancel.77df", "Cancel")}
                </button>
                <button type="submit" className={`${shared.btn} ${'redBTN'}`} disabled={pinBusy}>
                  {pinBusy ? tx("Saving…") : hasPin ? tx("Update PIN") : tx("Set PIN")}
                </button>
              </div>
            </form>
          </div>
        </div>}
    </div>;
};
export default PaymentsPanel;