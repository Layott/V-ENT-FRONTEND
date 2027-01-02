'use client';

// One show on one phone: the way in, then the game. The public state is asked
// for again and again; what only this player may know is asked for when the
// game, its step or its phase changes.
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useT } from '@/i18n/LanguageProvider';
import { apiMessage } from '@/lib/apiMessage';
import useLiveData, { useAutoRefresh } from '@/lib/useLiveData';
import { crowd, keepSecret, keptSecret, showPath } from '@/lib/crowd/api';
import useCrowdLive from '@/components/crowd/useCrowdLive';
import Game from '@/components/crowd/phone/Game';
import JoinForm from '@/components/crowd/phone/JoinForm';
import Shell, { Notice } from '@/components/crowd/phone/Shell';
import ReviewsSection from '@/components/reviews/ReviewsSection';
import styles from '@/components/crowd/phone/phone.module.css';

export default function PlayClient({ slug, title }) {
  const tt = useT();
  const router = useRouter();
  // undefined until the phone has been looked in.
  const [secret, setSecret] = useState(undefined);
  const [mine, setMine] = useState(null);
  const [mineProblem, setMineProblem] = useState(null);
  const [gone, setGone] = useState('');
  const [pictureProblem, setPictureProblem] = useState(null);
  const [over, setOver] = useState(false);
  // Which answer about this player is newest: a slow one never covers it.
  const newest = useRef(0);
  const held = useRef(secret);
  const wait = useRef(0);
  useEffect(() => { held.current = secret; });
  useEffect(() => { setSecret(keptSecret(slug)); }, [slug]);
  // Another tab of this show joined, left or took a new secret: follow it.
  useEffect(() => {
    const follow = () => {
      const next = keptSecret(slug);
      if (next === held.current) return;
      held.current = next;
      newest.current += 1;
      setMine(null);
      setSecret(next);
    };
    window.addEventListener('storage', follow);
    return () => window.removeEventListener('storage', follow);
  }, [slug]);

  const front = useLiveData(async ({ signal }) => {
    try {
      return await crowd(showPath(slug), { signal });
    } catch (err) {
      if (err.code === 'CROWD_NO_SHOW') return { missing: true };
      throw err;
    }
  }, [slug], { interval: 15000, enabled: !over });
  const show = front.data;
  const here = Boolean(show && !show.missing && !show.moved);

  useEffect(() => {
    if (!show?.moved) return;
    // The place in the show moves with its address.
    const had = keptSecret(slug);
    if (had) keepSecret(show.moved, had);
    router.replace(`/play/${show.moved}`);
  }, [show?.moved, slug, router]);

  const live = useCrowdLive(slug, { enabled: here && !over });
  const state = live.state?.moved ? null : live.state;
  // A show that is over changes no more: stop asking, keep what came last.
  const closed = state?.status === 'ended' || state?.status === 'cancelled';
  useEffect(() => { if (closed) setOver(true); }, [closed]);

  const take = useCallback((got) => {
    newest.current += 1;
    setMine(got);
    setMineProblem(null);
  }, []);

  /** Drop the secret that was refused, and only that one: another tab may have
   *  put a newer one in its place. */
  const forget = useCallback((why, used) => {
    const kept = keptSecret(slug);
    const next = kept && kept !== used ? kept : null;
    if (!next) keepSecret(slug, null);
    held.current = next;
    take(null);
    setSecret(next);
    setGone(next ? '' : why);
  }, [slug, take]);

  const loadMine = useCallback(async () => {
    if (!secret) return;
    const asked = ++newest.current;
    try {
      const got = await crowd(showPath(slug, 'me/'), { player: secret });
      if (asked !== newest.current) return;
      wait.current = 0;
      setMineProblem(null);
      if (got.removed) forget('removed', secret);
      else setMine(got);
    } catch (err) {
      if (asked !== newest.current) return;
      if (err.code === 'CROWD_NOT_IN') forget('removed', secret);
      else setMineProblem(err);
    }
  }, [slug, secret, forget]);

  // A lost answer is asked for again, less and less often, until one arrives.
  useEffect(() => {
    if (!mineProblem) return undefined;
    wait.current = Math.min(15000, (wait.current || 500) * 2);
    const id = setTimeout(loadMine, wait.current);
    return () => clearTimeout(id);
  }, [mineProblem, loadMine]);

  // Taken out by the host: ask once, and the answer says so.
  const takenOut = Boolean(mine && state?.gone?.includes(mine.player));
  useEffect(() => { if (takenOut) loadMine(); }, [takenOut, loadMine]);

  const game = state?.game;
  // What else changes what only this player holds: at the card table another
  // player's move (take two, a turn that timed out), and a bingo claim being
  // counted down.
  const myCards = game?.play?.chairs?.find((c) => c.chair === mine?.play?.chair)?.cards;
  const changes = game?.kind === 'card_table' ? `${game.play?.turn}:${JSON.stringify(game.play?.last)}:${myCards}`
    : game?.kind === 'bingo' ? (mine?.play?.wait > 0 ? game.play?.balls.length : game.play?.claimed) : '';
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { loadMine(); }, [loadMine, state?.status, state?.game_id, game?.step, game?.phase, changes]);
  // The host decides on a picture, or gives a side, at any moment.
  const waiting = mine?.picture_state === 'waiting' || Boolean(mine && mine.team == null && state?.teams?.length);
  // An approved picture can still be taken down, so that is asked too, but seldom.
  const shown = mine?.picture_state === 'approved';
  useAutoRefresh(loadMine, [slug, secret], {
    enabled: (waiting || shown) && !over, interval: waiting ? 8000 : 30000, maxInterval: waiting ? 20000 : 60000,
  });

  const joined = useCallback(async (got, file) => {
    const { secret: given, ...rest } = got;
    keepSecret(slug, given);
    setGone('');
    setMineProblem(null);
    setPictureProblem(null);
    held.current = given;
    take(rest);
    setSecret(given);
    if (!file) return;
    const body = new FormData();
    body.append('picture', file);
    try {
      take(await crowd(showPath(slug, 'picture/'), { body, player: given }));
    } catch (err) {
      // They are in either way; the picture can be sent again from "You".
      setPictureProblem(err);
    }
  }, [slug, take]);

  const heading = show?.name || title;

  if (front.error) {
    return (
      <Notice title={heading} text={front.error}>
        <button type="button" className={styles.main} onClick={() => window.location.reload()}>{tt('crowd.play.tryAgain', 'Try again')}</button>
      </Notice>
    );
  }
  if (!show || show.moved || secret === undefined) {
    return <Notice title={heading} text={tt('crowd.play.loading', 'Loading…')} />;
  }
  if (show.missing) {
    return (
      <Notice title={tt('crowd.play.noShow', 'No show here')}
        text={tt('crowd.play.noShowText', 'There is no show at this address. If the host gave you this link, it opens when they start.')}>
        <Link href="/play" className={styles.main}>{tt('crowd.play.typeCode', 'Type a code')}</Link>
      </Notice>
    );
  }

  const status = state?.status || show.status;
  // `key`: who may write changes when the show ends.
  const reviews = <ReviewsSection key={status} kind="crowd_show" refId={slug} className={styles.reviews} />;
  if (status === 'cancelled' || (status === 'ended' && !secret)) {
    return (
      <Notice title={show.name} colours={show.colours}
        text={status === 'cancelled'
          ? `${tt('crowd.play.cancelled', 'This show was cancelled.')}${Number(show.fee_vc) > 0 ? ` ${tt('crowd.play.refunded', 'Entry fees have been returned.')}` : ''}`
          : tt('crowd.play.ended', 'This show has ended.')}>
        <Link href="/play" className={styles.btn}>{tt('crowd.play.typeCode', 'Type a code')}</Link>
        {status === 'ended' && reviews}
      </Notice>
    );
  }

  if (!secret) {
    return (
      <Shell colours={state?.colours || show.colours} long>
        <JoinForm slug={slug} front={show} state={state} onJoined={joined}
          notice={gone === 'removed' ? tt('crowd.play.removed', 'You are no longer in this show.')
            : gone === 'left' ? tt('crowd.play.left', 'You have left the show.') : ''} />
        {reviews}
      </Shell>
    );
  }

  if (!mine || !state) {
    const failed = mineProblem || null;
    return (
      <Notice title={show.name} colours={show.colours}
        text={failed ? apiMessage(tt, failed, 'crowd.play.loadFailed', 'Your place could not be loaded.')
          : live.error || tt('crowd.play.loading', 'Loading…')}>
        {failed && <button type="button" className={styles.main} onClick={loadMine}>{tt('crowd.play.tryAgain', 'Try again')}</button>}
      </Notice>
    );
  }

  return (
    <Shell colours={state.colours} long={status === 'ended'}>
      {status === 'ended' && <p className={styles.problem} role="status">{tt('crowd.play.ended', 'This show has ended.')}</p>}
      {mineProblem && (
        <p className={styles.problem} role="alert">{apiMessage(tt, mineProblem, 'crowd.play.changeFailed', 'That did not go through. Try again.')}</p>
      )}
      {pictureProblem && (
        <p className={styles.problem} role="alert">
          {apiMessage(tt, pictureProblem, 'crowd.play.pictureFailed', 'Your picture was not saved. Add it again under You.')}
        </p>
      )}
      <Game slug={slug} secret={secret} front={show} state={state} mine={mine} now={live.now}
        onMine={take} onReload={loadMine} onPictureTry={() => setPictureProblem(null)}
        onLeft={() => forget('left', secret)} />
      {status === 'ended' && reviews}
    </Shell>
  );
}
