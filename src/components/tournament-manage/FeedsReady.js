'use client';

/**
 * Places ready to go from one tournament into another, at the top of the
 * Brackets tab on BOTH sides (B4a review, finding 3): the tournament that
 * sends and the one that receives. "Needs you" leads here. The feeds panel
 * sits inside the stage plan, which a finished tournament no longer shows, so
 * a finished qualifier had no way to send at all. Nothing to send, no box.
 */
import { useState } from 'react';
import { useT } from '@/i18n/LanguageProvider';
import { apiMessage } from '@/lib/apiMessage';
import useLiveData from '@/lib/useLiveData';
import { crosses, feedDoor, readyToSend } from '@/lib/feedSend';
import { feedSentence } from '@/lib/feedWords';
import styles from './stages-panel.module.css';

const API = process.env.NEXT_PUBLIC_API_URL;

async function read(url, token) {
  const res = await fetch(url, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || body.status !== 'success') throw new Error(body.message || `${res.status}`);
  return body.data;
}

export default function FeedsReady({ tournamentRef, token, over = false, showToast, onChanged }) {
  const tt = useT();
  const [busy, setBusy] = useState(0);
  const [problem, setProblem] = useState(null);
  const [said, setSaid] = useState('');
  // Sent from here: the row goes at once, before the next read answers.
  const [gone, setGone] = useState([]);
  const { data, refresh } = useLiveData(
    async () => {
      const [feeds, list] = await Promise.all([
        read(`${API}/tournament/${tournamentRef}/feeds/`, token),
        read(`${API}/tournament/${tournamentRef}/actions-list/`, token).catch(() => ({ items: [] })),
      ]);
      const due = (list.items || []).map(i => i.detail?.line_id).filter(Boolean);
      // A finished tournament takes nobody in; it can still send.
      const rows = [
        ...(over ? [] : (feeds.incoming || []).map(f => ({ ...f, way: 'in' }))),
        ...(feeds.outgoing || []).map(f => ({ ...f, way: 'out' })),
      ].filter(f => crosses(f) && readyToSend(f, due));
      return Promise.all(rows.map(async feed => {
        // Who would go, so it can be checked before it is pressed.
        const table = await read(
          `${API}/tournament/get-tournament-brackets/${feed.source.tournament.slug}/?stage=${feed.source.stage_id}`,
          token,
        ).catch(() => null);
        const who = (table?.standings || [])
          .filter(r => r.rank >= feed.place_from && r.rank <= feed.place_to
            && (feed.group == null || r.group === feed.group))
          .map(r => r.name);
        return { ...feed, who };
      }));
    },
    [tournamentRef, token, over],
  );

  const send = async feed => {
    setBusy(feed.id);
    setProblem(null);
    setSaid('');
    try {
      const res = await fetch(feedDoor(API, tournamentRef, feed), {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: '{}',
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok && body.status === 'success') {
        const text = tt('feeds.sentToast', 'Sent to {tournament}.')
          .replace('{tournament}', () => feed.target.tournament.title);
        setSaid(text);
        setGone(list => [...list, feed.id]);
        showToast?.(text);
        await refresh();
        onChanged?.();
        return;
      }
      setProblem({ id: feed.id, text: apiMessage(tt, body, 'feeds.sendFailed', 'Those places were not sent.') });
    } catch {
      setProblem({ id: feed.id, text: tt('api.NETWORK_UNREACHABLE', 'Could not reach the server. Check the connection and try again.') });
    } finally {
      setBusy(0);
    }
  };

  const rows = (data || []).filter(f => !gone.includes(f.id));
  if (!rows.length && !said) return null;
  return (
    <section className={styles.panel} data-goto="feeds-ready">
      <h3 className={styles.title}>{tt('feeds.readyTitle', 'Places ready to send')}</h3>
      {said && <p className={styles.said} role="status">{said}</p>}
      {rows.map(feed => (
        <div key={feed.id} className={styles.feedRow} data-feed={feed.id}>
          <p className={styles.stageLine}>{feedSentence(tt, feed, feed.way)}</p>
          <p className={styles.note}>
            {tt('feeds.isFinished', '{tournament} has finished {stage}.')
              .replace('{tournament}', () => feed.source.tournament.title)
              .replace('{stage}', () => feed.source.stage)}
            {feed.who.length > 0 && ` ${tt('feeds.whoGoes', 'Going through: {names}.')
              .replace('{names}', () => feed.who.join(', '))}`}
          </p>
          <button type="button" className={styles.save} disabled={Boolean(busy)} onClick={() => send(feed)}>
            {tt('feeds.sendNow', 'Send now')}
          </button>
          {problem?.id === feed.id && <p className={styles.problem} role="alert">{problem.text}</p>}
        </div>
      ))}
    </section>
  );
}
