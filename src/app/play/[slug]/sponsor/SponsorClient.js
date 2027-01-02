'use client';

// Paying a show's prizes as its sponsor. The coins are held until the winners
// are known; what is not won comes back.
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useT } from '@/i18n/LanguageProvider';
import { apiMessage } from '@/lib/apiMessage';
import useLiveData from '@/lib/useLiveData';
import { sameUser, useViewer } from '@/lib/gating';
import { crowd, showPath } from '@/lib/crowd/api';
import NeedsAccount from '@/components/needs-account/NeedsAccount';
import Money, { coins } from '@/components/crowd/phone/Money';
import { Notice } from '@/components/crowd/phone/Shell';
import styles from '@/components/crowd/phone/phone.module.css';

export default function SponsorClient({ slug }) {
  const tt = useT();
  const router = useRouter();
  const viewer = useViewer();
  const [typed, setTyped] = useState(null);
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(null);
  const [walletKey, setWalletKey] = useState(0);

  const asked = useLiveData(async ({ signal }) => {
    try {
      return await crowd(showPath(slug, 'sponsor/'), { token: viewer.token, signal });
    } catch (err) {
      if (err.code === 'CROWD_NO_SHOW') return { missing: true };
      throw err;
    }
  }, [slug, viewer.token], { enabled: !viewer.loading, interval: 15000 });
  const got = asked.data;
  useEffect(() => { if (got?.moved) router.replace(`/play/${got.moved}/sponsor`); }, [got?.moved, router]);

  if (asked.error) return <Notice title={tt('crowd.sponsor.title', 'Sponsor a show')} text={asked.error} />;
  if (viewer.loading || !got || got.moved) {
    return <Notice title={tt('crowd.sponsor.title', 'Sponsor a show')} text={tt('crowd.play.loading', 'Loading…')} />;
  }
  if (got.missing) {
    return (
      <Notice title={tt('crowd.play.noShow', 'No show here')} text={tt('crowd.sponsor.noShow', 'There is no show at this address.')}>
        <Link href="/play" className={styles.btn}>{tt('crowd.play.typeCode', 'Type a code')}</Link>
      </Notice>
    );
  }

  const total = Number(got.total_vc || 0);
  const name = typed ?? got.name ?? '';

  // Only a show that has not started can still be paid for.
  const shut = {
    live: got.paid ? '' : tt('crowd.sponsor.started', 'The show has started, so its prizes can no longer be sponsored.'),
    ended: tt('crowd.play.ended', 'This show has ended.'),
    cancelled: tt('crowd.play.cancelled', 'This show was cancelled.'),
  }[got.status];

  const pay = async (e) => {
    e.preventDefault();
    setBusy(true);
    setProblem(null);
    try {
      await crowd(showPath(slug, 'sponsor/'), { token: viewer.token, body: { pin, name, total_vc: got.total_vc } });
      asked.refresh();
    } catch (err) {
      setProblem(err);
      if (err.code === 'INSUFFICIENT_BALANCE') setWalletKey((k) => k + 1);
      if (err.code === 'CROWD_PRIZES_CHANGED') asked.refresh();
    }
    setBusy(false);
  };

  return (
    <Notice title={tt('crowd.sponsor.heading', 'Sponsor {show}').replace('{show}', got.show)}>
      {shut ? (
        <p className={styles.meta} role="status">{shut}</p>
      ) : got.paid ? (
        <p className={styles.said} role="status">
          {sameUser(got.paid_by, viewer.username)
            ? tt('crowd.sponsor.paidByYou', 'You have put {amount} aside for the prizes. Thank you.').replace('{amount}', coins(tt, total))
            : tt('crowd.sponsor.paid', 'The prizes are paid for by {name}. Thank you.').replace('{name}', got.paid_by || got.name)}
        </p>
      ) : total <= 0 ? (
        <p className={styles.meta} role="status">{tt('crowd.sponsor.nothing', 'This show has no prize money to pay yet.')}</p>
      ) : (
        <>
          <p className={styles.meta}>
            {tt('crowd.sponsor.what', 'The prizes add up to {amount}. V-ENT holds it and pays the winners. What is not won comes back to you.')
              .replace('{amount}', coins(tt, total))}
          </p>
          {!viewer.signedIn ? (
            <NeedsAccount action={tt('crowd.sponsor.action', 'sponsor a show')} returnTo={`/play/${slug}/sponsor`} />
          ) : (
            <form className={styles.field} onSubmit={pay}>
              <label className={styles.field}>
                {tt('crowd.sponsor.name', 'Name shown on the stream')}
                <input className={styles.input} value={name} maxLength={60} required onChange={(e) => setTyped(e.target.value)} />
              </label>
              <Money fee={total} pin={pin} setPin={setPin} token={viewer.token} walletKey={walletKey}
                resume={{ door: 'crowd-sponsor', slug }} onPaid={() => setProblem(null)} />
              {problem && <p className={styles.problem} role="alert">{apiMessage(tt, problem, 'crowd.sponsor.failed', 'That payment did not go through. Nothing was taken.')}</p>}
              <button type="submit" className={styles.main} disabled={busy || pin.length < 4 || !name.trim()}>
                {busy ? tt('crowd.sponsor.paying', 'Paying…') : tt('crowd.sponsor.pay', 'Pay {amount}').replace('{amount}', coins(tt, total))}
              </button>
            </form>
          )}
        </>
      )}
    </Notice>
  );
}
