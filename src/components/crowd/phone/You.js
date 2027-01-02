'use client';

// The player's own things: the picture, and leaving. Opened from the game so
// neither takes room from the button.
import { useState } from 'react';
import { useT } from '@/i18n/LanguageProvider';
import { apiMessage } from '@/lib/apiMessage';
import { crowd, showPath } from '@/lib/crowd/api';
import { coins } from './Money';
import Picture from './Picture';
import styles from './phone.module.css';

export default function You({
  slug, secret, front, mine, over, onMine, onAsk, onPictureTry, onLeft, onClose,
}) {
  const tt = useT();
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState(null);

  const call = async (work) => {
    setBusy(true);
    setProblem(null);
    try { await work(); } catch (err) { setProblem(err); }
    setBusy(false);
  };
  const send = (file) => call(async () => {
    onPictureTry();
    const body = new FormData();
    body.append('picture', file);
    onMine(await crowd(showPath(slug, 'picture/'), { body, player: secret }));
  });
  const drop = () => call(async () => {
    onPictureTry();
    onMine(await crowd(showPath(slug, 'picture/'), { method: 'DELETE', player: secret }));
  });
  const leave = () => call(async () => {
    await crowd(showPath(slug, 'me/'), { method: 'DELETE', player: secret });
    onLeft();
  });

  // What leaving does to their money and their place, from the server.
  const { refund_vc: refund, kept_vc: keptFee, back } = mine.leave || {};
  const terms = [
    tt('crowd.play.leaveAsk', 'Leave the show? Your place in it goes.'),
    Number(refund) > 0 && tt('crowd.play.leaveRefund', '{amount} comes back to your wallet.').replace('{amount}', coins(tt, refund)),
    Number(keptFee) > 0 && tt('crowd.play.leaveKept', '{amount} of your entry fee stays with the show.').replace('{amount}', coins(tt, keptFee)),
    back === true && tt('crowd.play.leaveBack', 'You can come back later with your account.'),
    back === false && tt('crowd.play.leaveNoBack', 'You cannot get this place back.'),
  ].filter(Boolean).join(' ');

  return (
    <main className={styles.page}>
      <h2 className={styles.title}>{mine.shown_as}</h2>
      {front.pictures === 'upload' && (
        <Picture kept={mine.picture} state={mine.picture_state} busy={busy} onPick={send} onRemove={drop} />
      )}
      {problem && <p className={styles.problem} role="alert">{apiMessage(tt, problem, 'crowd.play.changeFailed', 'That did not go through. Try again.')}</p>}
      <div className={`${styles.field} ${styles.bottom}`}>
        {over ? null : asking ? (
          <>
            <p className={styles.meta}>{terms}</p>
            <button type="button" className={styles.main} disabled={busy} onClick={leave}>
              {busy ? tt('crowd.play.leaving', 'Leaving…') : tt('crowd.play.leaveYes', 'Yes, leave')}
            </button>
          </>
        ) : (
          <button type="button" className={styles.btn} onClick={() => { setAsking(true); onAsk(); }}>{tt('crowd.play.leave', 'Leave the show')}</button>
        )}
        <button type="button" className={styles.btn} onClick={() => { setAsking(false); onClose(); }}>
          {tt('crowd.play.back', 'Back to the game')}
        </button>
      </div>
    </main>
  );
}
