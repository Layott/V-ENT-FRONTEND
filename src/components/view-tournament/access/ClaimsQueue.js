'use client';

// Players saying which of the typed names is theirs (743). Drawn like the
// approval queue, and only when somebody is waiting. The organiser sees it on
// the Actions tab, a helper who may place entrants on the Invitations tab.

import { useCallback, useEffect, useState } from 'react';
import { LuCheck, LuX } from 'react-icons/lu';
import Avatar from '@/components/avatar/Avatar';
import { ventFetch } from '@/components/tournament-lib/tournamentApi';
import { apiMessage } from '@/lib/apiMessage';
import { useT } from '@/i18n/LanguageProvider';
import { useAutoRefresh } from '@/lib/useLiveData';
import styles from './tournament-access.module.css';

export default function ClaimsQueue({ tournamentId, token, onChanged }) {
  const tt = useT();
  const [claims, setClaims] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!tournamentId || !token) return;
    try {
      // Plain fetch: a decision has to be seen at once, not from a shared GET.
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/tournament/${tournamentId}/claims/`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok && body.status === 'success') setClaims(body.data.claims || []);
    } catch {
      // The block keeps what it has and asks again.
    }
  }, [tournamentId, token]);

  useEffect(() => { load(); }, [load]);
  useAutoRefresh(load, [tournamentId, token]);

  const decide = async (claim, decision) => {
    setBusy(true);
    setError('');
    try {
      await ventFetch(`/tournament/${tournamentId}/claims/${encodeURIComponent(claim.token)}/`, {
        method: 'POST', token, body: { decision },
      });
      if (onChanged) onChanged();
    } catch (err) {
      // The server's sentence for this one speaks to the player.
      setError(err?.code === 'ALREADY_REGISTERED'
        ? tt('claims.alreadyIn', 'They are already registered for this tournament.')
        : apiMessage(tt, err, 'claims.failed', 'That did not go through. Try again.'));
    }
    await load();
    setBusy(false);
  };

  const who = (claim) => claim.claimant?.username || claim.claimant?.full_name || '';
  const waiting = claims.filter((c) => c.status === 'pending');
  if (waiting.length === 0 && !error) return null;

  return (
    <div className={styles.block}>
      <p className={styles.title}>
        {tt('claims.title', 'Players picking their names')}
        {waiting.length > 0 && <span className={styles.count}>{waiting.length}</span>}
      </p>
      {error && <p className={styles.error} role="alert">{error}</p>}
      <ul className={styles.list}>
        {waiting.map((claim) => (
          <li key={claim.token} className={styles.row}>
            <Avatar src={claim.claimant?.picture} name={who(claim)} size={36} />
            <span className={styles.rowName}>
              {tt('claims.says', '{username} says they are {name}')
                .replace('{username}', () => who(claim))
                .replace('{name}', () => claim.name)}
              {claim.rivals?.length > 0 && (
                <span className={styles.rowNote}>
                  {tt('claims.rivals', 'Also asking for this name: {names}. Accepting one declines the others.')
                    .replace('{names}', () => claim.rivals.map(who).join(', '))}
                </span>
              )}
            </span>
            <span className={styles.rowActions}>
              <button type="button" className={styles.accept} disabled={busy}
                      onClick={() => decide(claim, 'approve')}>
                <LuCheck aria-hidden="true" /> {tt('access.accept', 'Accept')}
              </button>
              <button type="button" className={styles.decline} disabled={busy}
                      onClick={() => decide(claim, 'refuse')}>
                <LuX aria-hidden="true" /> {tt('access.decline', 'Decline')}
              </button>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
