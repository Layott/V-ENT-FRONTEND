'use client';

// Asking a named player or a named team to enter.
//
// CEO, 29 August 2026: "tournament organizers, should be able to invite people
// or teams to their events."
//
// There were already invite codes, and they are a different thing: sixty-four
// strings an organiser hands out, spendable by whoever holds one. That works
// for "the Lagos lot" and not for "I want these four teams", where the organiser
// ends up keeping a spreadsheet of which code went to whom.
//
// This is addressed. It names who it is for, tells them, and shows what they
// said. The list is the answer to "who have I asked and what came back", which
// is the question an organiser actually has.

import { apiMessage } from '@/lib/apiMessage';
import { useCallback, useEffect, useState } from 'react';
import { useT } from '@/i18n/LanguageProvider';
import { useUnsaved } from '@/components/overlays/leaveGuard';
import styles from './invitations-panel.module.css';
import NamePicker from '@/components/name-picker/NamePicker';
import { useAutoRefresh } from '@/lib/useLiveData';

const API = process.env.NEXT_PUBLIC_API_URL;

// Pasted addresses separated by commas, spaces, semicolons or new lines. The
// server collapses duplicates again; this is so the count shown is the count sent.
const splitAddresses = (text) => {
  const seen = new Set();
  const out = [];
  for (const part of String(text || '').split(/[\s,;]+/)) {
    const a = part.trim().toLowerCase();
    if (a && !seen.has(a)) { seen.add(a); out.push(a); }
  }
  return out;
};

export default function InvitationsPanel({ tournamentRef, token, showToast }) {
  const tt = useT();
  const [rows, setRows] = useState([]);
  const [who, setWho] = useState('');
  // 'player', 'team' or 'email'. CEO, 3 September 2026: "lets be able to
  // invite through email also". An organiser's list of who they want is a
  // list of addresses, and half those people have never heard of V-ENT.
  const [kind, setKind] = useState('player');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [report, setReport] = useState(null);
  // A failed load is not an empty list (CEO, 11 December 2026, inbox 671: the
  // list answered 429 and the panel said "Nobody yet."). Rows are kept, and
  // the panel says it could not load.
  const [loaded, setLoaded] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  useUnsaved(Boolean(who.trim() || message.trim()), { discard: () => { setWho(''); setMessage(''); } });

  const pickKind = (next) => { setKind(next); setReport(null); setError(''); };

  const load = useCallback(async ({ quiet = false } = {}) => {
    if (!tournamentRef || !token) return;
    try {
      const res = await fetch(`${API}/tournament/${tournamentRef}/invitations/`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.status === 'success') {
        setRows(data.data?.invitations || []);
        setLoaded(true);
        setLoadFailed(false);
      } else {
        setLoadFailed(true);
      }
    } catch {
      setLoadFailed(true);
    }
  }, [tournamentRef, token]);

  useEffect(() => { load(); }, [load]);
  // Current without a reload: on a timer, and at once after any save on this
  // page (CEO, 28 September 2026, inbox 312: "all page should be like this").
  useAutoRefresh(() => load({ quiet: true }));

  const send = async () => {
    const name = who.trim();
    if (!name) return;
    const addresses = kind === 'email' ? splitAddresses(name) : [];
    setBusy(true);
    setError('');
    setReport(null);
    try {
      const res = await fetch(`${API}/tournament/${tournamentRef}/invitations/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          ...(kind === 'team' ? { team: name }
            : kind === 'email' ? { emails: addresses }
              : { username: name }),
          message: message.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (data?.status !== 'success') {
        setError(apiMessage(tt, data, 'invite.failed', 'That did not go through.'));
        return;
      }
      setWho('');
      setMessage('');
      if (kind === 'email') {
        const counts = data.data?.counts || {};
        const refused = (data.data?.results || []).filter((r) => r.result === 'refused');
        setReport({
          sent: (counts.invited || 0) + (counts.reopened || 0),
          reminded: counts.reminded || 0,
          already: counts.already_invited || 0,
          refused,
        });
        await load();
        return;
      }
      showToast?.(data.data?.reminded
        ? tt('invite.reminded', 'They have been reminded.')
        : tt('invite.sent', 'Invitation sent.'));
      await load();
    } catch {
      setError(tt('invite.failed', 'That did not go through.'));
    } finally {
      setBusy(false);
    }
  };

  const withdraw = async (id) => {
    setBusy(true);
    try {
      const res = await fetch(`${API}/tournament/${tournamentRef}/invitations/${id}/`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) setError(tt('invite.failed', 'That did not go through.'));
      await load();
    } catch {
      setError(tt('invite.failed', 'That did not go through.'));
    } finally {
      setBusy(false);
    }
  };

  const label = {
    pending: tt('invite.pending', 'Waiting for an answer'),
    accepted: tt('invite.accepted', 'Accepted'),
    declined: tt('invite.declined', 'Declined'),
    withdrawn: tt('invite.withdrawn', 'Withdrawn'),
  };

  const addressCount = kind === 'email' ? splitAddresses(who).length : 0;
  const sendLabel = kind === 'email'
    ? (addressCount === 0
      ? tt('invite.sendNone', 'Send invitations')
      : addressCount === 1
      ? tt('invite.sendOne', 'Send 1 invitation')
      : tt('invite.sendMany', 'Send {n} invitations').replace('{n}', String(addressCount)))
    : tt('invite.send', 'Send the invitation');

  const placeholder = kind === 'team'
    ? tt('invite.teamName', 'Team name')
    : kind === 'email'
      ? tt('invite.emailAddresses', 'Paste email addresses, separated by commas, spaces or new lines')
      : tt('invite.username', 'Username');

  return (
    <div className={styles.panel}>
      <h3 className={styles.title}>{tt('invite.title', 'Invite players and teams')}</h3>
      <p className={styles.hint}>
        {tt('invite.hint',
          'Ask somebody by name. They are told, and they accept or decline here. Accepting does not register them: they still go through registration, which is where the entry requirements are checked and the entry fee is taken.')}
      </p>

      {/* Two chips rather than a select: it is one choice between two things,
          and a select on a phone hides the option not chosen. */}
      <div className={styles.kindRow}>
        <button
          type="button"
          className={`${styles.kindChip} ${kind === 'player' ? styles.kindChipOn : ''}`}
          aria-pressed={kind === 'player'}
          onClick={() => pickKind('player')}
        >{tt('invite.aPlayer', 'A player')}</button>
        <button
          type="button"
          className={`${styles.kindChip} ${kind === 'team' ? styles.kindChipOn : ''}`}
          aria-pressed={kind === 'team'}
          onClick={() => pickKind('team')}
        >{tt('invite.aTeam', 'A team')}</button>
        <button
          type="button"
          className={`${styles.kindChip} ${kind === 'email' ? styles.kindChipOn : ''}`}
          aria-pressed={kind === 'email'}
          onClick={() => pickKind('email')}
        >{tt('invite.anEmail', 'An email address')}</button>
      </div>

      {/* A player or a team is picked from a rough spelling (inbox 416); an
          email address is typed, because nobody can be listed for one. */}
      {kind === 'email'
        ? <>
            <textarea
              className={`${styles.input} ${styles.textarea}`}
              value={who}
              onChange={(e) => setWho(e.target.value)}
              rows={5}
              placeholder={placeholder}
              aria-label={placeholder}
            />
            <p className={styles.muted} aria-live="polite">
              {addressCount === 1
                ? tt('invite.oneAddress', '1 address')
                : tt('invite.nAddresses', '{n} addresses').replace('{n}', String(addressCount))}
              {addressCount > 50 && ` ${tt('invite.overCap', 'Send at most 50 at a time.')}`}
            </p>
          </>
        : <div className={styles.pickerCell}>
            <NamePicker kind={kind === 'team' ? 'team' : 'user'} value={who} onChange={setWho}
                        token={token} placeholder={placeholder} />
          </div>}
      <input
        className={styles.input}
        maxLength={280}
        value={message}
        onChange={(e) => setMessage(e.target.value)}
        placeholder={tt('invite.message', 'A line to go with it (optional)')}
        aria-label={tt('invite.message', 'A line to go with it (optional)')}
      />

      {error && <p className={styles.error} role="alert">{error}</p>}

      <button
        type="button"
        className={styles.send}
        disabled={busy || !who.trim() || (kind === 'email' && (addressCount < 1 || addressCount > 50))}
        onClick={send}
      >{busy ? tt('invite.sending', 'Sending...') : sendLabel}</button>

      {report && (
        <div className={styles.report} role="status">
          <p className={styles.reportLine}>
            {tt('invite.reportSent', '{n} sent.').replace('{n}', String(report.sent))}
            {report.already > 0 && ` ${tt('invite.reportAlready', '{n} already asked in the last day, not mailed again.').replace('{n}', String(report.already))}`}
            {report.reminded > 0 && ` ${tt('invite.reportReminded', '{n} reminded.').replace('{n}', String(report.reminded))}`}
            {report.refused.length > 0 && ` ${tt('invite.reportRefused', '{n} not sent.').replace('{n}', String(report.refused.length))}`}
          </p>
          {report.refused.map((r) => (
            <p key={r.email} className={styles.reportRefused}>
              {r.email}: {apiMessage(tt, r, 'invite.failed', 'That did not go through.')}
            </p>
          ))}
        </div>
      )}

      <h4 className={styles.subTitle}>{tt('invite.sentTitle', 'Who you have asked')}</h4>
      {loadFailed && (
        <p className={styles.error} role="alert">
          {tt('invite.loadFailed', 'Could not load the invitations just now.')}{' '}
          <button type="button" className={styles.withdraw} onClick={() => load()}>
            {tt('invite.tryAgain', 'Try again')}
          </button>
        </p>
      )}
      {rows.length === 0
        ? (loaded && !loadFailed
          ? <p className={styles.muted}>{tt('invite.none', 'Nobody yet.')}</p>
          : <p className={styles.muted} role="status">{loadFailed ? null : tt('invite.loading', 'Loading...')}</p>)
        : <div className={styles.rows}>
            {rows.map((row) => (
              <div key={row.id} className={styles.row}>
                <span className={styles.name}>
                  {row.team ? row.team.name
                    : row.player ? `@${row.player.username}`
                    : row.email}
                </span>
                <span className={`${styles.status} ${styles[`status_${row.status}`] || ''}`}>
                  {label[row.status] || row.status}
                </span>
                {row.status === 'pending' && (
                  <button
                    type="button"
                    className={styles.withdraw}
                    disabled={busy}
                    onClick={() => withdraw(row.id)}
                  >{tt('invite.withdrawIt', 'Withdraw')}</button>
                )}
              </div>
            ))}
          </div>}
    </div>
  );
}
