'use client';

// "You have been invited", with the two buttons that answer it.
//
// The organiser could send an invitation and the person receiving it had
// nowhere to say yes. `tools/endpoint-callers.py` caught it: the accept and
// decline endpoint had no caller, which is the machine-readable form of a
// feature that is half built. The notification links to the tournament, so the
// tournament is where the answer belongs.
//
// Accepting deliberately does not register anybody. Registration is the path
// that checks the entry requirements and takes the entry fee, and an
// invitation that quietly did both would be one that quietly charged somebody.
// So a yes sends them to registration with the reason stated.

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useT } from '@/i18n/LanguageProvider';
import { useViewer } from '@/lib/gating';
import { apiMessage } from '@/lib/apiMessage';
import styles from './invitation-banner.module.css';
import { useAutoRefresh } from '@/lib/useLiveData';

const API = process.env.NEXT_PUBLIC_API_URL;

export default function InvitationBanner({ tournamentRef, token, closed = false }) {
  const tt = useT();
  const router = useRouter();
  const viewer = useViewer();
  const [invitation, setInvitation] = useState(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState('');
  const [problem, setProblem] = useState('');

  const load = useCallback(async ({ quiet = false } = {}) => {
    if (!tournamentRef || !token) return;
    try {
      const res = await fetch(`${API}/tournament/${tournamentRef}/invitations/mine/`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json().catch(() => ({}));
      if (data?.status === 'success') setInvitation(data.data?.invitation || null);
    } catch {
      // No banner is the right failure: it is an addition to the page, not the
      // page.
    }
  }, [tournamentRef, token]);

  useEffect(() => { load(); }, [load]);
  // Current without a reload: on a timer, and at once after any save on this
  // page (CEO, 28 September 2026, inbox 312: "all page should be like this").
  useAutoRefresh(() => load({ quiet: true }));

  // An invitation is addressed to an account, so a stranger never has one to
  // answer. Said on the identity rather than left to the missing token.
  // Once entry has closed there is nothing left to say yes to (K111).
  if (!viewer.signedIn || !invitation || closed || done === 'declined') return null;

  const answer = async (choice) => {
    setBusy(true);
    setProblem('');
    try {
      const res = await fetch(
        `${API}/tournament/${tournamentRef}/invitations/${invitation.id}/respond/`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ answer: choice }),
        });
      const data = await res.json().catch(() => ({}));
      // A refusal is said, never swallowed (K144).
      if (data?.status !== 'success') {
        setProblem(apiMessage(tt, data, 'invite.failed', 'Your answer was not saved.'));
        return;
      }
      setDone(choice === 'accept' ? 'accepted' : 'declined');
      const next = data.data?.next;
      if (choice === 'accept' && next) router.push(next);
    } catch {
      setProblem(tt('api.NETWORK_UNREACHABLE', 'Could not reach the server. Check the connection and try again.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={styles.banner}>
      <div className={styles.words}>
        <strong className={styles.title}>
          {invitation.team
            ? tt('invite.bannerTeam', 'The organiser invited {team} to this tournament')
              .replace('{team}', invitation.team.name)
            : tt('invite.bannerYou', 'The organiser invited you to this tournament')}
        </strong>
        {invitation.message && <p className={styles.message}>{invitation.message}</p>}
        <p className={styles.note}>
          {tt('invite.bannerNote',
            'Saying yes does not enter you. You still go through registration, which is where the entry requirements are checked and any entry fee is taken.')}
        </p>
        {problem && <p className={styles.message} role="alert">{problem}</p>}
      </div>

      {done === 'accepted'
        ? <span className={styles.done}>{tt('invite.accepted', 'Accepted')}</span>
        : <div className={styles.actions}>
            <button type="button" className={styles.decline} disabled={busy}
                    onClick={() => answer('decline')}>
              {tt('invite.declineIt', 'No thanks')}
            </button>
            <button type="button" className={styles.accept} disabled={busy}
                    onClick={() => answer('accept')}>
              {tt('invite.acceptIt', 'Yes, I am in')}
            </button>
          </div>}
    </div>
  );
}
