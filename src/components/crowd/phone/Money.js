'use client';

// What something costs in this show, the wallet PIN, and the card for what the
// wallet is short. Used to join a paid show and to sponsor one.
import Link from 'next/link';
import { useT } from '@/i18n/LanguageProvider';
import { formatNumber } from '@/lib/datetime';
import PayShortfall from '@/components/pay/PayShortfall';
import styles from './phone.module.css';
import PinInput from '@/components/pin-input/PinInput';

export const coins = (tt, n) => tt('crowd.play.coins', '{n} VC').replace('{n}', formatNumber(Number(n || 0)));

export default function Money({ price, fee, pin, setPin, token, resume, walletKey, onPaid }) {
  const tt = useT();
  const total = Number(price?.total_vc ?? fee ?? 0);
  const service = Math.max(0, total - Number(fee || 0));
  return (
    <div className={styles.panel}>
      <dl className={styles.rows}>
        {service > 0 && (
          <div className={styles.row}><dt>{tt('crowd.play.serviceFee', 'Service fee')}</dt><dd>{coins(tt, service)}</dd></div>
        )}
        <div className={styles.row}><dt>{tt('crowd.play.youPay', 'You pay')}</dt><dd><b>{coins(tt, total)}</b></dd></div>
        {price?.balance_vc != null && (
          <div className={styles.row}><dt>{tt('crowd.play.inWallet', 'In your wallet')}</dt><dd>{coins(tt, price.balance_vc)}</dd></div>
        )}
      </dl>
      {price?.pin_set === false ? (
        <Link href="/wallets" className={styles.btn}>{tt('crowd.play.setPin', 'Set a wallet PIN first')}</Link>
      ) : (
        <label className={styles.field}>
          {tt('crowd.play.pin', 'Wallet PIN')}
          <PinInput className={styles.input} maxLength={6} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))} />
        </label>
      )}
      <PayShortfall key={walletKey} needVc={total} purpose="game" token={token} resume={resume} onPaid={onPaid} />
    </div>
  );
}
