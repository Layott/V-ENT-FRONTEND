'use client';

import { useState } from 'react';
import { crowd, showPath } from '@/lib/crowd/api';
import { downloadWithToken } from '@/lib/download';
import { formatNumber } from '@/lib/datetime';
import { hideBroken, mediaUrl } from '@/lib/mediaUrl';
import useLiveData from '@/lib/useLiveData';
import ErrorState from '@/components/error-state/ErrorState';
import { useT } from '@/i18n/LanguageProvider';
import { AskFirst, Problem, useAction } from './ui';
import styles from './host.module.css';

const API = process.env.NEXT_PUBLIC_API_URL;

export default function PlayersTab({ slug, token, data }) {
  const tt = useT();
  const [q, setQ] = useState('');
  const { busy, said, run } = useAction();
  // 200 at a time, newest first; `after` is the last number already read.
  const [pages, setPages] = useState(1);
  const list = useLiveData(async ({ signal }) => {
    const base = `players/?q=${encodeURIComponent(q.trim())}`;
    let got = await crowd(showPath(slug, base), { token, signal });
    for (let i = 1; i < pages && got.more; i += 1) {
      const after = got.players[got.players.length - 1].number;
      const next = await crowd(showPath(slug, `${base}&after=${after}`), { token, signal });
      got = { ...next, players: [...got.players, ...next.players] };
    }
    return got;
  }, [slug, token, q, pages], { interval: 5000 });
  const act = (player, body) => run(async () => {
    await crowd(showPath(slug, `players/${player}/`), { token, body });
    list.refresh();
  }, String(player));
  const download = () => run(async () => {
    const why = await downloadWithToken(`${API}/crowd/${showPath(slug, 'players.csv')}`, token, `${slug}-players.csv`);
    if (why) throw { status: 'error', code: why === 'NETWORK' ? 'NETWORK_UNREACHABLE' : why };
  }, 'csv', ['crowd.players.downloadFailed', 'The list could not be downloaded. Try again.']);
  const players = list.data?.players;

  return (
    <section className={styles.panel}>
      <div className={styles.row}>
        <input className={styles.input} value={q} maxLength={20} type="search"
          aria-label={tt('crowd.players.search', 'Search by name')}
          placeholder={tt('crowd.players.search', 'Search by name')}
          onChange={(e) => { setQ(e.target.value); setPages(1); }} />
        <button type="button" className={styles.btn} disabled={busy}
          onClick={download}>
          {tt('crowd.players.download', 'Download the list')}
        </button>
      </div>
      <p className={styles.muted}>{tt('crowd.players.count', '{n} in this show').replace('{n}', formatNumber(data.live.players))}</p>
      <Problem text={said('csv')} />
      {q.trim() && list.data && <p className={styles.muted}>{tt('crowd.players.found', '{n} found').replace('{n}', formatNumber(list.data.total))}</p>}
      {!players && list.loading && <p className={styles.muted}>{tt('crowd.players.loading', 'Loading the players...')}</p>}
      {!players && list.error && <ErrorState message={list.error} onRetry={list.refresh} compact />}
      {players?.length === 0 && (
        <p className={styles.empty}>
          {q.trim() ? tt('crowd.players.noMatch', 'Nobody by that name.') : tt('crowd.players.none', 'Nobody has joined yet.')}
        </p>
      )}
      {players?.map((p) => (
        <div key={p.player} className={styles.inner}>
          <div className={styles.personRow}>
            {p.picture
              // eslint-disable-next-line @next/next/no-img-element
              ? <img className={styles.face} src={mediaUrl(p.picture)} onError={hideBroken} alt={tt('crowd.run.pictureOf', 'Picture sent by {name}').replace('{name}', p.nickname)} />
              : <span className={styles.face} aria-hidden="true">{p.nickname.slice(0, 1)}</span>}
            <span className={styles.strong}>{p.nickname}</span>
            <span className={styles.muted}>
              {tt('crowd.players.number', 'Number {n}').replace('{n}', p.number)}
              {p.account ? ` · @${p.account}` : ''}
            </span>
          </div>
          {data.asks.map((f) => (p.answers?.[f.id] !== undefined && p.answers[f.id] !== ''
            ? <p key={f.id} className={styles.muted}>{f.label}: {String(p.answers[f.id])}</p> : null))}
          <div className={styles.row}>
            {data.teams.length > 0 && (
              <label className={styles.inline}>
                <span>{tt('crowd.players.group', 'Group')}</span>
                <select className={styles.select} value={p.team ?? ''} disabled={busy}
                  onChange={(e) => act(p.player, { do: 'move', team: Number(e.target.value) })}>
                  {p.team == null && <option value="">{tt('crowd.players.noGroup', 'Not placed')}</option>}
                  {data.teams.map((t, i) => <option key={t.name} value={i}>{t.name}</option>)}
                </select>
              </label>
            )}
            {p.picture_state === 'waiting' && (
              <>
                <button type="button" className={styles.goldBtn} disabled={busy} onClick={() => act(p.player, { do: 'approve' })}>{tt('crowd.run.approve', 'Approve')}</button>
                <button type="button" className={styles.btn} disabled={busy} onClick={() => act(p.player, { do: 'refuse' })}>{tt('crowd.run.refuse', 'Do not use')}</button>
              </>
            )}
            {p.picture_state === 'approved' && (
              <button type="button" className={styles.quiet} disabled={busy} onClick={() => act(p.player, { do: 'refuse' })}>{tt('crowd.players.takeDown', 'Take the picture down')}</button>
            )}
            <AskFirst label={tt('crowd.players.remove', 'Remove')} busy={busy}
              question={(p.account
                ? tt('crowd.players.removeAsk', 'Remove {name} from the show? They cannot come back with this account.')
                : tt('crowd.players.removeAskGuest', 'Remove {name} from the show? They joined without an account, so they could join again.')
              ).replace('{name}', p.nickname)}
              yes={tt('crowd.players.removeYes', 'Yes, remove them')} onYes={() => act(p.player, { do: 'remove' })} />
          </div>
          <Problem text={said(String(p.player))} />
        </div>
      ))}
      {list.data?.more && (
        <button type="button" className={styles.btn} onClick={() => setPages(pages + 1)}>
          {tt('crowd.players.more', 'Show more')}
        </button>
      )}
    </section>
  );
}
