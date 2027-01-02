'use client';

// The way into a show: a name, what the host asks, and the fee if there is one.
import { useCallback, useState } from 'react';
import Link from 'next/link';
import { useT } from '@/i18n/LanguageProvider';
import { apiMessage } from '@/lib/apiMessage';
import useLiveData from '@/lib/useLiveData';
import { useViewer } from '@/lib/gating';
import { crowd, showPath } from '@/lib/crowd/api';
import NeedsAccount from '@/components/needs-account/NeedsAccount';
import { CheckoutFieldList } from '@/components/checkout-fields/CheckoutFields';
import { peekResume } from '@/components/pay/PayShortfall';
import { prizeName } from '@/lib/crowd/prizes';
import { formatNumber } from '@/lib/datetime';
import { kindName } from '../words';
import { nth } from './words';
import Money, { coins } from './Money';
import Picture from './Picture';
import styles from './phone.module.css';

/** What was typed before a card payment took them away and back. */
const before = (slug) => {
  const kept = typeof window === 'undefined' ? null : peekResume();
  return kept?.door === 'crowd' && kept.slug === slug ? kept : {};
};

export default function JoinForm({ slug, front, state, onJoined, notice }) {
  const tt = useT();
  const viewer = useViewer();
  const [typed] = useState(() => before(slug));
  const [name, setName] = useState(typed.name || '');
  const [team, setTeam] = useState(typed.team ?? null);
  const [answers, setAnswers] = useState(typed.answers || {});
  const [ticket, setTicket] = useState(typed.ticket || '');
  const [file, setFile] = useState(null);
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(null);
  const [walletKey, setWalletKey] = useState(0);

  const fee = Number(front.fee_vc || 0);
  const forMoney = fee > 0 || Number(front.prizes_total_vc || 0) > 0;
  const needAccount = forMoney || front.access === 'account';
  const price = useLiveData(
    async ({ signal }) => crowd(showPath(slug, 'price/'), { token: viewer.token, signal }),
    [slug, viewer.token], { enabled: !viewer.loading && (viewer.signedIn || fee > 0), interval: 30000 });
  // This account has its place already: nothing to fill in or pay.
  const inShow = Boolean(viewer.token && price.data?.in_show);

  const join = useCallback(async (e) => {
    e.preventDefault();
    if (!inShow && fee > 0 && pin.length < 4) {
      setProblem({ status: 'error', code: 'CROWD_PIN_NEEDED', message: tt('crowd.play.pinNeeded', 'Enter your wallet PIN to pay the entry fee.') });
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      const got = await crowd(showPath(slug, 'join/'), {
        token: viewer.token,
        body: inShow ? {} : { name, team, answers, ticket: ticket || undefined, pin: fee > 0 ? pin : undefined },
      });
      onJoined(got, inShow ? null : file);
    } catch (err) {
      setProblem(err);
      setBusy(false);
      if (err.code === 'INSUFFICIENT_BALANCE') { price.refresh(); setWalletKey((k) => k + 1); }
    }
  }, [slug, viewer.token, name, team, answers, ticket, pin, fee, file, inShow, onJoined, price, tt]);

  const teams = state?.teams?.length ? state.teams : front.teams || [];
  const asks = (front.asks || []).filter((f) => f.when === 'join');
  const winners = (front.asks || []).some((f) => f.when === 'win');
  // Somebody who may not play is told before they type anything.
  const refused = price.data?.refused;
  const offers = front.on_offer || [];

  return (
    <form className={styles.page} onSubmit={join}>
      <h1 className={styles.title}>{front.name}</h1>
      <p className={styles.meta}>
        {front.belongs_to ? front.belongs_to.name : tt('crowd.play.hostedBy', 'Hosted by {name}').replace('{name}', front.host)}
      </p>
      {notice && <p className={styles.problem} role="status">{notice}</p>}
      {front.sponsor?.name && (
        <p className={styles.meta}>{tt('crowd.play.sponsoredBy', 'Sponsored by {name}').replace('{name}', front.sponsor.name)}</p>
      )}

      {offers.length > 0 && (
        <div className={styles.field}>
          {tt('crowd.play.canWin', 'What you can win')}
          <dl className={styles.rows}>
            {offers.flatMap((game, g) => game.prizes.map((prize) => (
              <div key={`${g}:${prize.place}`} className={styles.row}>
                <dt>{game.title || kindName(tt, game.kind)}{game.prizes.length > 1 && `, ${nth(tt, prize.place)}`}</dt>
                <dd><b>{prizeName(tt, formatNumber, prize)}</b></dd>
              </div>
            )))}
          </dl>
        </div>
      )}

      {viewer.loading && <p className={styles.meta} role="status">{tt('crowd.play.loading', 'Loading…')}</p>}
      {!viewer.loading && !viewer.signedIn && fee > 0 && (
        <dl className={styles.rows}>
          <div className={styles.row}>
            <dt>{tt('crowd.play.toJoin', 'To join')}</dt>
            <dd><b>{coins(tt, price.data?.total_vc ?? fee)}</b></dd>
          </div>
        </dl>
      )}
      {!viewer.loading && needAccount && !viewer.signedIn && (
        <NeedsAccount action={tt('crowd.play.action', 'play this show')} returnTo={`/play/${slug}`} />
      )}
      {!viewer.loading && inShow && (
        <>
          <p className={styles.meta} role="status">{tt('crowd.play.alreadyIn', 'You are already in this show.')}</p>
          {problem && (
            <p className={styles.problem} role="alert">
              {apiMessage(tt, problem, 'crowd.play.joinFailed', 'You could not join. Try again.')}
            </p>
          )}
          <button type="submit" className={`${styles.main} ${styles.bottom}`} disabled={busy}>
            {busy ? tt('crowd.play.joining', 'Joining…') : tt('crowd.play.goBackIn', 'Go back in')}
          </button>
        </>
      )}
      {!viewer.loading && !inShow && refused && (
        <>
          <p className={styles.problem} role="alert">
            {apiMessage(tt, { status: 'error', ...refused }, 'crowd.play.joinFailed', 'You could not join. Try again.')}
          </p>
          {refused.code === 'CROWD_NEEDS_BIRTHDAY' && (
            <Link href="/edit-user-profile" className={styles.main}>{tt('crowd.play.addBirthday', 'Add your date of birth')}</Link>
          )}
        </>
      )}
      {!viewer.loading && !inShow && !refused && (!needAccount || viewer.signedIn) && (
        <>
          <label className={styles.field}>
            {tt('crowd.play.name', 'Your name on screen')}
            <input className={styles.input} value={name} maxLength={20} autoComplete="nickname" required
              onChange={(e) => setName(e.target.value)} />
          </label>

          {teams.length > 1 && (
            <div className={styles.field}>
              {tt('crowd.play.side', 'Your side')}
              {front.grouping === 'pick' ? (
                <div className={styles.chips}>
                  {teams.map((side, i) => (
                    <button key={side.name} type="button" className={styles.chip} aria-pressed={team === i}
                      onClick={() => setTeam(i)}>
                      {side.name} ({side.players})
                    </button>
                  ))}
                </div>
              ) : (
                <p className={styles.meta}>
                  {front.grouping === 'random' ? tt('crowd.play.sideRandom', 'You get a side at random when you join.')
                    : tt('crowd.play.sideHost', 'The host gives you a side.')}
                </p>
              )}
            </div>
          )}

          {front.pictures === 'upload' && (
            <Picture file={file} onPick={setFile} onRemove={() => setFile(null)} />
          )}
          {front.pictures === 'profile' && (
            <p className={styles.meta}>{tt('crowd.play.profilePicture', 'Your V-ENT profile picture shows on the stream if you sign in.')}</p>
          )}

          {front.access === 'ticket' && (
            <label className={styles.field}>
              {tt('crowd.play.ticket', 'Ticket code')}
              <input className={styles.input} value={ticket} maxLength={40} autoComplete="off" autoCapitalize="characters"
                onChange={(e) => setTicket(e.target.value)} />
              <span className={styles.meta}>{tt('crowd.play.ticketHint', 'Leave it empty if your ticket is on your V-ENT account.')}</span>
            </label>
          )}

          <CheckoutFieldList fields={asks} values={answers}
            onChange={(id, value) => setAnswers((had) => ({ ...had, [id]: value }))} />

          {forMoney && price.loading && <p className={styles.meta} role="status">{tt('crowd.play.loading', 'Loading…')}</p>}
          {forMoney && price.error && <p className={styles.problem} role="alert">{price.error}</p>}
          {fee > 0 && price.data && (
            <Money price={price.data} fee={fee} pin={pin} setPin={setPin} token={viewer.token} walletKey={walletKey}
              resume={{ door: 'crowd', slug, name, team, answers, ticket }} onPaid={() => { setProblem(null); price.refresh(); }} />
          )}

          <p className={`${styles.meta} ${styles.bottom}`}>
            {!needAccount && tt('crowd.play.free', 'Free to play. No account needed.')}
            {winners && ` ${tt('crowd.play.winnersAsked', 'The host asks winners for a few more details.')}`}
          </p>
          {problem && (
            <p className={styles.problem} role="alert">
              {apiMessage(tt, problem, 'crowd.play.joinFailed', 'You could not join. Try again.')}
            </p>
          )}
          <button type="submit" className={styles.main} disabled={busy || name.trim().length < 2}>
            {busy ? tt('crowd.play.joining', 'Joining…') : tt('crowd.play.join', 'Join')}
          </button>
        </>
      )}
    </form>
  );
}
