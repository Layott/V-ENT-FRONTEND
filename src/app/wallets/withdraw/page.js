'use client';

import { useVerification } from '@/lib/platformModules';
import { apiMessage } from '@/lib/apiMessage';
import InfoTip from '@/components/info-tip/InfoTip';
import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useSession } from 'next-auth/react';
import Header from '@/components/header/Header';
import MobileHeader from '@/components/mobile-header/MobileHeader';
import BottomMenu from '@/components/bottom-menu/BottomMenu';
import Sidebar from '@/components/sidebar/Sidebar';
import { formatNumber, ngnFromVc, NIGERIAN_BANKS } from '@/components/wallet/walletHelpers';
import PinPrompt from '@/components/wallet/PinPrompt';
import UsdtDestination from '@/components/wallet/UsdtDestination';
import { useUsdtPayouts } from '@/lib/platformModules';
import styles from '../wallets.module.css';
import segment from './withdraw.module.css';
import { useT } from '@/i18n/LanguageProvider';
import { useTx } from '@/i18n/LanguageProvider';
import BackLink from '@/components/back-link/BackLink';
const STEPS = [{
  n: 1,
  lbl: 'Details'
}, {
  n: 2,
  lbl: 'Review'
}, {
  n: 3,
  lbl: 'Done'
}];
const Stepper = ({
  step
}) => {
  // Bound here rather than in the page: this is its own component, defined at
  // module scope, so the page's translator is not in scope for it. That is
  // what threw "tx is not defined" at prerender.
  const tx = useTx();
  return <div className={styles.steps}>
    {STEPS.map((s, i) => {
    const status = step > s.n ? 'stepDone' : step === s.n ? 'stepActive' : 'stepWait';
    return <div key={`wrap-${s.n}`} style={{
      display: 'contents'
    }}>
          <div className={`${styles.step} ${styles[status]}`}>
            <div className={styles.stepCircle}>{step > s.n ? '✓' : s.n}</div>
            <div className={styles.stepLbl}>{tx(s.lbl)}</div>
          </div>
          {i < STEPS.length - 1 && <div className={`${styles.stepLine} ${step > s.n ? styles.stepLineDone : ''}`} />}
        </div>;
  })}
  </div>;
};

// Use a localStorage key so "saved bank" persists across the mock session.

const SAVED_BANKS_KEY = 'v-ent.wallet.savedBanks';
const WithdrawPage = () => {
  const tx = useTx();
  const tt = useT();
  const router = useRouter();
  const {
    data: session
  } = useSession();
  const [step, setStep] = useState(1);
  const [balance, setBalance] = useState(null);
  const [requires2fa, setRequires2fa] = useState(false);
  const [kycVerified, setKycVerified] = useState(true);
  const verification = useVerification();
  // Which rail the money leaves by. Two destinations, one queue: the hold on
  // the balance, the approval and the return on a denial are identical either
  // way, and only where it goes differs.
  const [rail, setRail] = useState('bank');
  const usdtOffered = useUsdtPayouts();
  const [usdtAddress, setUsdtAddress] = useState(null);
  const [usdtOpen, setUsdtOpen] = useState(null);
  const [tab, setTab] = useState('saved');
  const [savedBanks, setSavedBanks] = useState([]);
  const [selectedBankIdx, setSelectedBankIdx] = useState(0);
  const [vc, setVc] = useState('');
  const [bank, setBank] = useState('');
  const [accNum, setAccNum] = useState('');
  const [accName, setAccName] = useState('');
  const [savePref, setSavePref] = useState(true);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [reference, setReference] = useState('');
  // What the server says this payout lands as. The screen used to compute
  // "2% + 50 naira" itself while the server took nothing, so the number a
  // person saw was not the number they got. The rate is an admin setting and
  // only the server knows it; this asks, a moment after the amount settles.
  const [quote, setQuote] = useState(null);
  const authHeaders = () => ({
    'Content-Type': 'application/json',
    ...(session?.user?.sessionToken ? {
      Authorization: `Bearer ${session.user.sessionToken}`
    } : {})
  });

  // Load balance + KYC + saved banks
  useEffect(() => {
    let cancelled = false;
    // Wait for the NextAuth token - a tokenless call 400s and shows a 0 balance.
    if (!session?.user?.sessionToken) return;
    (async () => {
      try {
        const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/auth/wallet/balance/`, {
          headers: authHeaders()
        });
        const data = await res.json();
        if (!cancelled && data?.status === 'success') {
          setBalance(Number(data.data?.balance ?? 0));
          setKycVerified(data.data?.kyc_verified ?? true);
          setRequires2fa(Boolean(data.data?.requires_2fa));
        }
      } catch (err) {
        console.error('Balance fetch error:', err);
      }
    })();
    if (typeof window !== 'undefined') {
      try {
        const raw = localStorage.getItem(SAVED_BANKS_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setSavedBanks(parsed);
            setTab('saved');
          } else {
            setTab('new');
          }
        } else {
          setTab('new');
        }
      } catch {
        setTab('new');
      }
    }
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.user?.sessionToken]);

  // The account holder's name is typed by the user. It used to be "auto-resolved"
  // by a helper that returned the same hardcoded name for every account number,
  // so every payout confirmation showed a name nobody had verified. Real
  // resolution needs Paystack's resolve-account API behind a backend endpoint;
  // until that exists, an honest text field beats a confident fake.

  const numericVc = Number(vc) || 0;
  const grossNgn = ngnFromVc(numericVc);
  const fee = quote && quote.amount_vc === numericVc ? quote.fee_ngn : 0;
  const netNgn = quote && quote.amount_vc === numericVc ? quote.payout_ngn : grossNgn;
  const feeLabel = quote && (quote.fee_pct > 0 || quote.fee_flat_ngn > 0)
    ? tt('wallet.withdrawFeeRate', 'Service fee ({pct}% + {flat} naira)')
        .replace('{pct}', String(quote.fee_pct)).replace('{flat}', formatNumber(quote.fee_flat_ngn))
    : tt('ui.withdrawal.fee.ebcf', 'Withdrawal fee');

  useEffect(() => {
    if (!session?.user?.sessionToken || !numericVc || numericVc < 1) {
      setQuote(null);
      return undefined;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/auth/wallet/withdraw/quote/?amount=${numericVc}`, {
          headers: authHeaders()
        });
        const data = await res.json();
        if (!cancelled && data.status === 'success') setQuote(data.data);
      } catch {
        if (!cancelled) setQuote(null);
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [numericVc, session?.user?.sessionToken]);
  const activeBank = tab === 'saved' ? savedBanks[selectedBankIdx] : {
    bank_name: bank,
    account_number: accNum,
    account_name: accName
  };
  const validateAndReview = () => {
    setError('');
    if (!numericVc || numericVc < 1) {
      setError(tt("msg.enterHowManyVcYou", "Enter how many VC you want to withdraw."));
      return;
    }
    // A balance can hold hundredths of a coin since 30 September 2026, so
    // somebody can have 12.5 VC. A payout is still whole coins; the part under
    // a coin stays in the wallet to spend or send, and saying so here beats
    // the server's refusal after the PIN.
    if (!Number.isInteger(numericVc)) {
      setError(tt('wallet.withdrawWhole', 'Withdrawals go in whole coins, like 12. Anything under 1 VC stays in your wallet to spend or send.'));
      return;
    }
    if (balance != null && numericVc > balance) {
      setError(tt("msg.insufficientBalance", "Insufficient balance."));
      return;
    }
    if (rail === 'usdt') {
      if (usdtOpen === false) {
        setError(tt('wallet.usdtNotOpenShort', 'USDT payouts are not open yet. Use a bank transfer.'));
        return;
      }
      if (!usdtAddress) {
        setError(tt('wallet.pickAnAddress', 'Choose a confirmed crypto address to be paid to.'));
        return;
      }
      setStep(2);
      return;
    }
    if (tab === 'saved') {
      if (!savedBanks.length) {
        setError(tt("msg.noSavedBankYetAdd", "No saved bank yet - add a new one."));
        return;
      }
    } else {
      if (!bank) {
        setError(tt("msg.selectABank", "Select a bank."));
        return;
      }
      if (accNum.length !== 10) {
        setError(tt("msg.enterAValidDigitAccount", "Enter a valid 10-digit account number."));
        return;
      }
      if (!accName.trim()) {
        setError(tt("msg.enterTheAccountNameExactly", "Enter the account name exactly as your bank has it."));
        return;
      }
    }
    setStep(2);
  };
  // The endpoint has always required a PIN and this page never asked for one,
  // so every withdrawal came back "amount, bank_name, account_number,
  // account_name, and pin are required" and read like a form validation error.
  const [pinOpen, setPinOpen] = useState(false);
  const [pinError, setPinError] = useState('');

  const handleSubmit = async (pin, code) => {
    setSubmitting(true);
    setError('');
    setPinError('');
    const payload = rail === 'usdt' ? {
      amount: numericVc,
      amount_vc: numericVc,
      pin,
      ...(code ? { code } : {}),
      method: 'usdt',
      // The address is named by its reference, never re-typed here. A
      // destination typed into the payout form is how a compromised account
      // empties a wallet, and a chain payment does not reverse.
      address_ref: usdtAddress?.ref
    } : {
      amount: numericVc,
      amount_vc: numericVc,
      pin,
      ...(code ? { code } : {}),
      method: 'bank',
      bank_name: activeBank.bank_name,
      account_number: activeBank.account_number,
      account_name: activeBank.account_name
    };
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/auth/wallet/withdraw/initiate/`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (data?.status !== 'success') {
        const message = apiMessage(tt, data, "api.withdrawalRequestFailed", "Withdrawal request failed.");
        // A refused PIN is answered where it was typed.
        const failedCode = String(data?.code || '');
        if (/PIN/i.test(failedCode) || /pin/i.test(message)
            || failedCode === 'TWO_FACTOR_REQUIRED' || failedCode === 'INVALID_CODE') {
          setPinError(message);
        } else {
          setPinOpen(false);
          setError(message);
        }
        setSubmitting(false);
        return;
      }
      setPinOpen(false);
      setReference(data.data?.reference || `WDR-${Date.now().toString().slice(-8)}`);

      // Save bank for future if requested + on a "new" submission
      if (rail === 'bank' && tab === 'new' && savePref && typeof window !== 'undefined') {
        try {
          const raw = localStorage.getItem(SAVED_BANKS_KEY);
          const list = raw ? JSON.parse(raw) : [];
          const exists = list.some(b => b.account_number === accNum && b.bank_name === bank);
          if (!exists) {
            list.unshift({
              bank_name: bank,
              account_number: accNum,
              account_name: accName,
              is_default: list.length === 0
            });
            localStorage.setItem(SAVED_BANKS_KEY, JSON.stringify(list));
          }
        } catch {
          /* ignore */
        }
      }
      setStep(3);
    } catch (err) {
      console.error(err);
      setPinError(tt("msg.networkErrorPleaseTryAgain", "Network error. Please try again."));
    } finally {
      setSubmitting(false);
    }
  };

  // KYC gate. Paired with the server's own check this made withdrawing
  // impossible rather than merely discouraged, for a requirement that has been
  // dropped.
  if (verification && kycVerified === false) {
    return <div className={styles.pageContainer}>
        <Header />
        <MobileHeader />
        <main className={styles.mainContainer}>
          <Sidebar />
          <div className={styles.rightPaneContainer}>
            <div className={styles.pageHeader}>
              <div className={styles.pageHeaderLeft}>
                <h1 className={styles.pageTitle}>{tt("ui.withdraw.bank.ee6a", "Withdraw to Bank")}</h1>
                <p className={styles.pageSubtitle}>{tt("ui.identity.verification.required.5395", "Identity verification required.")}</p>
              </div>
            </div>
            <div className={styles.blockedCard}>
              <div className={styles.warnIcon}>
                <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
                  <line x1="12" y1="9" x2="12" y2="13" />
                  <line x1="12" y1="17" x2="12.01" y2="17" />
                </svg>
              </div>
              <h2 className={styles.successTitle}>{tt("ui.verify.identity.first.4504", "Verify your identity first")}</h2>
              <p className={styles.successSub}>
                {tt("ui.withdrawals.require.kyc.verification.73df", "Withdrawals require KYC verification. It takes about 24 hours and unlocks higher limits too.")}
              </p>
              <div className={styles.btnRow}>
                <Link href="/wallets" className={`${styles.btn} ${styles.btnGhost}`}>{tt("ui.back.wallet.0358", "Back to wallet")}</Link>
                <Link href="/settings" className={`${styles.btn} ${styles.btnRed}`}>{tt("ui.verify.identity.c88b", "Verify identity")}</Link>
              </div>
            </div>
          </div>
        </main>
        <BottomMenu />
      </div>;
  }
  return <div className={styles.pageContainer}>
      <Header />
      <MobileHeader />

      <main className={styles.mainContainer}>
        <Sidebar />

        <div className={styles.rightPaneContainer}>
          <BackLink href="/wallets">{tt('back.toWallets', 'Back to wallets')}</BackLink>
          <div className={styles.pageHeader}>
            <div className={styles.pageHeaderLeft}>
              <h1 className={styles.pageTitle}>{tt('wallet.withdrawTitle', 'Withdraw')}</h1>
              <p className={styles.pageSubtitle}>{usdtOffered
                ? tt('wallet.withdrawSubtitle', 'Turn VENT COINS into naira in your bank, or USDT in your own crypto wallet.')
                : tt('wallet.withdrawSubtitleBank', 'Turn VENT COINS into naira in your bank.')}</p>
            </div>
          </div>

          <div className={styles.formCard}>
            <Stepper step={step} />

            {step === 1 && <>
                <div className={styles.infoRow}>
                  <span className={styles.infoRowLabel}>{tt("ui.balance.ec62", "Your balance")}</span>
                  <span className={styles.infoRowVal}>{formatNumber(balance ?? 0)} VC</span>
                </div>

                <div className={styles.formGroup}>
                  <label className={styles.formLabel}><span className="fieldLabelRow">{tt("ui.amount.vent.coins.a1db", "Amount (VENT COINS)")} <InfoTip id="withdrawAmount" /></span></label>
                  <div className={styles.inputPrefixWrap}>
                    <span className={styles.prefixTag}>VC</span>
                    <input type="number" placeholder="e.g. 100" min="1" max={balance ?? undefined} value={vc} onChange={e => {
                  setVc(e.target.value);
                  setError('');
                }} />
                  </div>
                </div>

                {/* A USDT payout has no naira figure to show, because there
                    is no USDT rate on this platform that anybody transacts
                    on. Printing one would be a number nobody can stand
                    behind, so the coins are stated and nothing is invented. */}
                {rail === 'usdt' && numericVc > 0 && <div className={styles.summaryList}>
                    <div className={styles.summaryRow}>
                      <span className={styles.summaryKey}>{tt('wallet.youAreAskingFor', 'You are asking for')}</span>
                      <span className={styles.summaryVal}>{formatNumber(numericVc)} VC</span>
                    </div>
                    <div className={styles.summaryRow}>
                      <span className={styles.summaryKey}>{tt('wallet.usdtAmount', 'Amount in USDT')}</span>
                      <span className={styles.summaryVal}>{tt('wallet.setAtApproval', 'Set when the payout is approved')}</span>
                    </div>
                  </div>}

                {rail === 'bank' && numericVc > 0 && <div className={styles.summaryList}>
                    <div className={styles.summaryRow}>
                      <span className={styles.summaryKey}>{tt("ui.ngn.value.fcb0", "Value in naira")}</span>
                      <span className={styles.summaryVal}>₦{formatNumber(grossNgn)}</span>
                    </div>
                    {fee > 0 && <div className={styles.summaryRow}>
                      <span className={styles.summaryKey}>{feeLabel}</span>
                      <span className={`${styles.summaryVal} ${styles.summaryRed}`}>-₦{formatNumber(fee)}</span>
                    </div>}
                    <div className={styles.summaryHr} />
                    <div className={styles.summaryRow}>
                      <span className={styles.summaryKey}>{tt("ui.will.receive.4eef", "You will receive")}</span>
                      <span className={`${styles.summaryVal} ${styles.summaryGrn}`}>₦{formatNumber(netNgn)}</span>
                    </div>
                  </div>}

                {/* Where it goes, when there is a choice. Filled chips, the same shape as the bank
                    tabs below, because they are the same kind of choice. */}
                {usdtOffered && <div className={styles.modalTabs}>
                  <button type="button" className={`${segment.segment} ${rail === 'bank' ? segment.segmentOn : ''}`}
                          aria-pressed={rail === 'bank'}
                          onClick={() => { setRail('bank'); setError(''); }}>
                    {tt('wallet.railBank', 'Bank, in naira')}
                  </button>
                  <button type="button" className={`${segment.segment} ${rail === 'usdt' ? segment.segmentOn : ''}`}
                          aria-pressed={rail === 'usdt'}
                          onClick={() => { setRail('usdt'); setError(''); }}>
                    {tt('wallet.railUsdt', 'USDT, to a crypto wallet')}
                  </button>
                </div>}

                {rail === 'usdt' && <UsdtDestination
                  styles={styles}
                  token={session?.user?.sessionToken}
                  selected={usdtAddress}
                  onSelect={setUsdtAddress}
                  onEnabledChange={setUsdtOpen} />}

                {rail === 'bank' && <div className={styles.modalTabs}>
                  <button type="button" className={`${segment.segment} ${tab === 'saved' ? segment.segmentOn : ''}`} onClick={() => setTab('saved')}>
                    {tt("ui.saved.bank.486d", "Saved Bank")}
                  </button>
                  <button type="button" className={`${segment.segment} ${tab === 'new' ? segment.segmentOn : ''}`} onClick={() => setTab('new')}>
                    {tt("ui.new.bank.2327", "New Bank")}
                  </button>
                </div>}

                {rail === 'bank' && tab === 'saved' && (savedBanks.length > 0 ? <>
                      {savedBanks.map((b, idx) => <div key={`${b.bank_name}-${b.account_number}`} className={`${styles.bankRow} ${idx === selectedBankIdx ? styles.bankRowActive : ''}`} onClick={() => setSelectedBankIdx(idx)}>
                          <div>
                            <div className={styles.bankName}>
                              {b.bank_name} - ****{String(b.account_number).slice(-4)}
                            </div>
                            <div className={styles.bankHolder}>{b.account_name}</div>
                          </div>
                          {idx === selectedBankIdx && <span className={styles.bankDefault}>{tt("ui.selected.b0ec", "✓ Selected")}</span>}
                        </div>)}
                    </> : <p className={styles.txEmpty} style={{
              padding: '0.85rem 0'
            }}>
                      {tt("ui.no.saved.bank.accounts.ca46", "No saved bank accounts yet - switch to")} <strong style={{
                color: 'var(--primary-bg)'
              }}>{tt("ui.new.bank.2327", "New Bank")}</strong> {tt("ui.add.one.90a6", "to add one.")}
                    </p>)}

                {rail === 'bank' && tab === 'new' && <>
                    <div className={styles.formGroup}>
                      <label className={styles.formLabel}><span className="fieldLabelRow">{tt("ui.bank.name.3126", "Bank Name")} <InfoTip id="bankName" /></span></label>
                      <select className={styles.formInput} value={bank} onChange={e => setBank(e.target.value)} style={{
                  cursor: 'pointer'
                }}>
                        <option value="">{tt("ui.select.bank.f256", "Select bank…")}</option>
                        {NIGERIAN_BANKS.map(b => <option key={b} value={b}>{b}</option>)}
                      </select>
                    </div>
                    <div className={styles.formGroup}>
                      <label className={styles.formLabel}><span className="fieldLabelRow">{tt("ui.account.number.0bd6", "Account Number")} <InfoTip id="accountNumber" /></span></label>
                      <input type="text" className={styles.formInput} placeholder={tt("ui.digit.account.number.4683", "10-digit account number")} maxLength={10} value={accNum} onChange={e => setAccNum(e.target.value.replace(/\D/g, '').slice(0, 10))} inputMode="numeric" />
                    </div>
                    <div className={styles.formGroup}>
                      <label className={styles.formLabel}><span className="fieldLabelRow">{tt("ui.account.name.db3b", "Account Name")} <InfoTip id="accountName" /></span></label>
                      <input type="text" className={styles.formInput} placeholder={tt("ui.exactly.as.bank.has.4cee", "Exactly as your bank has it")} value={accName} onChange={e => setAccName(e.target.value)} maxLength={100} />
                    </div>
                    <label className={styles.checkboxRow}>
                      <input type="checkbox" checked={savePref} onChange={e => setSavePref(e.target.checked)} />
                      {tt("ui.save.bank.future.withdrawals.e4ac", "Save this bank for future withdrawals")}
                    <InfoTip id="saveBank" /></label>
                  </>}

                <div className={`${styles.notice} ${styles.noticeWarn}`}>
                  {tt("ui.withdrawals.processed.within.business.16db", "Withdrawals are processed within 1-3 business days after admin approval.")}
                </div>

                {error && <div className={`${styles.notice} ${styles.noticeError}`}>{error}</div>}

                <div className={styles.btnRow}>
                  <Link href="/wallets" className={`${styles.btn} ${styles.btnGhost}`}>{tt("ui.cancel.77df", "Cancel")}</Link>
                  <button type="button" className={`${styles.btn} ${styles.btnRed}`} onClick={validateAndReview}>
                    {tt("ui.review.e29a", "Review")}
                  </button>
                </div>
              </>}

            {step === 2 && (rail === 'usdt' ? usdtAddress : activeBank) && <>
                <h2 style={{
              fontSize: '1rem',
              margin: '0 0 0.4rem'
            }}>{tt("ui.review.withdrawal.cab0", "Review withdrawal")}</h2>
                <p style={{
              fontSize: '0.82rem',
              color: 'rgba(255,255,255,0.5)',
              marginBottom: '1rem',
              fontFamily: 'ClashGrotesk-Variable, sans-serif'
            }}>
                  {tt("ui.confirm.destination.bank.amount.1698", "Confirm the destination bank and amount before submitting for review.")}
                </p>

                <div className={styles.bankRow}>
                  {rail === 'usdt' ? <div>
                    <div className={styles.bankName}>{usdtAddress.network_label}</div>
                    <div className={styles.bankHolder}>
                      {usdtAddress.label ? `${usdtAddress.label} - ` : ''}{usdtAddress.short}
                    </div>
                  </div> : <div>
                    <div className={styles.bankName}>
                      {activeBank.bank_name} - ****{String(activeBank.account_number || '').slice(-4)}
                    </div>
                    <div className={styles.bankHolder}>{activeBank.account_name}</div>
                  </div>}
                </div>

                <div className={styles.summaryList}>
                  <div className={styles.summaryRow}>
                    <span className={styles.summaryKey}>{tt("ui.amount.43dc", "Amount")}</span>
                    <span className={`${styles.summaryVal} ${styles.summaryRed}`}>-{formatNumber(numericVc)} VC</span>
                  </div>
                  {rail === 'usdt' ? <div className={styles.summaryRow}>
                    <span className={styles.summaryKey}>{tt('wallet.usdtAmount', 'Amount in USDT')}</span>
                    <span className={styles.summaryVal}>{tt('wallet.setAtApproval', 'Set when the payout is approved')}</span>
                  </div> : <>
                  <div className={styles.summaryRow}>
                    <span className={styles.summaryKey}>{tt("ui.ngn.value.fcb0", "Value in naira")}</span>
                    <span className={styles.summaryVal}>₦{formatNumber(grossNgn)}</span>
                  </div>
                  {fee > 0 && <div className={styles.summaryRow}>
                    <span className={styles.summaryKey}>{feeLabel}</span>
                    <span className={`${styles.summaryVal} ${styles.summaryRed}`}>-₦{formatNumber(fee)}</span>
                  </div>}
                  <div className={styles.summaryHr} />
                  <div className={styles.summaryRow}>
                    <span className={styles.summaryKey}>{tt("ui.net.payout.ba12", "Net payout")}</span>
                    <span className={`${styles.summaryVal} ${styles.summaryGrn}`}>₦{formatNumber(netNgn)}</span>
                  </div>
                  </>}
                </div>

                {error && <div className={`${styles.notice} ${styles.noticeError}`}>{error}</div>}

                <div className={styles.btnRow}>
                  <button type="button" className={`${styles.btn} ${styles.btnGhost}`} onClick={() => setStep(1)} disabled={submitting}>
                    {tt("ui.back.b52b", "Back")}
                  </button>
                  <button type="button" className={`${styles.btn} ${styles.btnGrn}`} onClick={() => { setPinError(''); setPinOpen(true); }} disabled={submitting}>
                    {submitting ? tx("Submitting…") : tx("Submit Request")}
                  </button>
                </div>
              </>}

            {step === 3 && <div className={styles.successCenter}>
                <div className={styles.warnIcon}>
                  <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <circle cx="12" cy="12" r="10" />
                    <polyline points="12 6 12 12 16 14" />
                  </svg>
                </div>
                <h2 className={styles.successTitle}>{tt("ui.withdrawal.requested.4881", "Withdrawal Requested")}</h2>
                <p className={styles.successSub}>
                  {tt("ui.request.1204", "Your request for")} <strong style={{
                color: 'var(--primary-bg)'
              }}>{formatNumber(numericVc)} VC</strong>{rail === 'bank' ? ` (₦${formatNumber(netNgn)} ` : ' '}{rail === 'bank' ? tt("ui.net.now.f6e0", "net) is now") : tt('wallet.isNow', 'is now')} <strong style={{
                color: 'rgba(251,198,75,0.95)'
              }}>{tt("ui.pending.admin.approval.b741", "pending admin approval")}</strong>.
                </p>

                <div className={styles.summaryList} style={{
              textAlign: 'left'
            }}>
                  <div className={styles.summaryRow}>
                    <span className={styles.summaryKey}>{tt("ui.reference.db1c", "Reference")}</span>
                    <span className={`${styles.summaryVal} ${styles.summaryRef}`}>{reference}</span>
                  </div>
                  <div className={styles.summaryRow}>
                    <span className={styles.summaryKey}>{tt("ui.destination.d427", "Destination")}</span>
                    <span className={styles.summaryVal}>
                      {rail === 'usdt'
                        ? `${usdtAddress?.network_label} ${usdtAddress?.short}`
                        : `${activeBank?.bank_name} ****${String(activeBank?.account_number || '').slice(-4)}`}
                    </span>
                  </div>
                  <div className={styles.summaryRow}>
                    <span className={styles.summaryKey}>{tt("ui.status.bae7", "Status")}</span>
                    <span className={styles.summaryVal} style={{
                  color: 'rgba(251,198,75,0.95)'
                }}>{tt("ui.pending.approval.25d1", "Pending approval")}</span>
                  </div>
                </div>

                <button type="button" className={`${styles.btn} ${styles.btnRed} ${styles.btnFull}`} onClick={() => router.push('/wallets')}>
                  {tt("ui.back.wallet.4f88", "Back to Wallet")}
                </button>
              </div>}
          </div>
        </div>
      </main>

      <BottomMenu />

      <PinPrompt
        open={pinOpen}
        busy={submitting}
        error={pinError}
        onCancel={() => { setPinOpen(false); setPinError(''); }}
        onConfirm={handleSubmit}
        requires2fa={requires2fa}
        title={tt('wallet.withdraw.pinTitle', 'Confirm this payout')}
        detail={rail === 'usdt'
          ? (usdtAddress
            ? tt('wallet.withdrawSummaryUsdt', '{amount} VC to {network} {address}. It leaves your balance now and is returned if the payout is denied.')
                .replace('{amount}', formatNumber(numericVc))
                .replace('{network}', usdtAddress.network_label)
                .replace('{address}', usdtAddress.short)
            : '')
          : (activeBank
            ? tt('wallet.withdrawSummary', '{amount} VC to {bank} {account}. It leaves your balance now and is returned if the payout is denied.')
                .replace('{amount}', formatNumber(numericVc))
                .replace('{bank}', activeBank.bank_name)
                .replace('{account}', activeBank.account_number)
            : '')}
      />
    </div>;
};
export default WithdrawPage;