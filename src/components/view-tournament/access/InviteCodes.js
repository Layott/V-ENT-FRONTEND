'use client';

// The codes that let people in, each with its link (742): how many people it
// takes, when it opens and closes, and whether the players the organiser typed
// by name may pick themselves through it (743).

import { useCallback, useEffect, useState } from 'react';
import { LuCheck, LuCopy, LuLink, LuPencil, LuTrash2 } from 'react-icons/lu';
import DateField from '@/components/date-field/DateField';
import { ventFetch } from '@/components/tournament-lib/tournamentApi';
import { formatNumber, formatWithZone, isoToLocalInput, localInputToISO } from '@/lib/datetime';
import { inviteJoinPath, inviteMessage } from '@/lib/invites';
import { useT } from '@/i18n/LanguageProvider';
import { useAutoRefresh } from '@/lib/useLiveData';
import styles from './tournament-access.module.css';

const BLANK = { opens: '', closes: '', uses: '1', claim: false, approve: true };

const formOf = (invite) => ({
  opens: isoToLocalInput(invite.opens_at),
  closes: isoToLocalInput(invite.closes_at),
  uses: String(invite.max_uses),
  claim: Boolean(invite.lets_claim),
  approve: invite.approve_claims !== false,
});

const bodyOf = (form) => ({
  opens_at: form.opens ? localInputToISO(form.opens) : null,
  closes_at: form.closes ? localInputToISO(form.closes) : null,
  max_uses: Number(form.uses) || 1,
  lets_claim: form.claim,
  approve_claims: form.approve,
});

function stateWords(tt, invite) {
  const say = (key, english, when) => tt(key, english).replace('{when}', () => formatWithZone(when));
  if (invite.state === 'spent') return tt('access.stateSpent', 'Used up');
  if (invite.state === 'over') return say('access.stateOver', 'Closed {when}', invite.closes_at);
  const parts = [invite.state === 'not_yet'
    ? say('access.stateNotYet', 'Opens {when}', invite.opens_at)
    : tt('access.stateOpen', 'Open')];
  if (invite.closes_at) parts.push(say('access.stateCloses', 'closes {when}', invite.closes_at));
  return parts.join(', ');
}

/** The fields behind "More options" and on a code being changed. */
function Fields({ form, set, tt, idBase }) {
  const change = (key) => (e) => set({ ...form, [key]: e.target.value });
  return (
    <div className={styles.fields}>
      <div className={styles.field}>
        <span>{tt('access.opens', 'Opens (optional)')}</span>
        <DateField id={`${idBase}-opens`} withTime className={styles.input} value={form.opens} onChange={change('opens')}
                   ariaLabel={tt('access.opens', 'Opens (optional)')} />
      </div>
      <div className={styles.field}>
        <span>{tt('access.closes', 'Closes (optional)')}</span>
        <DateField id={`${idBase}-closes`} withTime className={styles.input} value={form.closes} onChange={change('closes')}
                   ariaLabel={tt('access.closes', 'Closes (optional)')} />
      </div>
      <label className={styles.field}>
        <span>{tt('access.peopleEach', 'People each code takes')}</span>
        <input className={styles.input} type="number" min="1" inputMode="numeric" value={form.uses}
               onChange={(e) => set({ ...form, uses: e.target.value.replace(/[^0-9]/g, '') })} />
      </label>
      <label className={styles.check}>
        <input type="checkbox" checked={form.claim} onChange={(e) => set({ ...form, claim: e.target.checked })} />
        <span>{tt('access.letsClaim', 'People pick the name you typed')}</span>
      </label>
      {form.claim && (
        <label className={`${styles.check} ${styles.under}`}>
          <input type="checkbox" checked={form.approve} onChange={(e) => set({ ...form, approve: e.target.checked })} />
          <span>{tt('access.approveClaims', 'I approve each one')}</span>
        </label>
      )}
    </div>
  );
}

// What `removing` holds while "Clear unused" waits for its second press. A code
// has no space in it, so this can never be one.
const CLEAR_ALL = 'clear all';

export default function InviteCodes({ tournamentId, tournamentSlug, token, closed, fileRow }) {
  const tt = useT();
  const [invites, setInvites] = useState(null);
  // The places this tournament has, or null when it has no size.
  const [limit, setLimit] = useState(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [howMany, setHowMany] = useState('8');
  const [more, setMore] = useState(false);
  const [form, setForm] = useState(BLANK);
  const [editing, setEditing] = useState(null); // { code, form, was }
  const [removing, setRemoving] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [copied, setCopied] = useState('');

  const load = useCallback(async () => {
    if (!tournamentId || !token) return;
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/tournament/${tournamentId}/invites/`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok && body.status === 'success') {
        setInvites(body.data.invites || []);
        setLimit(body.data.limit ?? null);
        setLoadFailed(false);
      } else {
        setLoadFailed(true);
      }
    } catch {
      setLoadFailed(true);
    }
  }, [tournamentId, token]);

  useEffect(() => { load(); }, [load]);
  useAutoRefresh(load, [tournamentId, token]);

  useEffect(() => {
    if (!copied) return undefined;
    const timer = setTimeout(() => setCopied(''), 1800);
    return () => clearTimeout(timer);
  }, [copied]);

  const run = async (path, options) => {
    setBusy(true);
    setProblem('');
    let done = false;
    try {
      await ventFetch(`/tournament/${tournamentId}/invites/${path}`, { token, ...options });
      done = true;
    } catch (err) {
      setProblem(inviteMessage(tt, err, 'access.codeFailed', 'That did not go through. Try again.'));
    }
    await load();
    setBusy(false);
    return done;
  };

  const mint = async () => {
    const count = Number(howMany) || 0;
    if (count < 1) return;
    await run('', { method: 'POST', body: { count, ...bodyOf(form) } });
  };

  // Only what was changed is sent: a closing time already gone, left as it is,
  // must not refuse the change beside it.
  const saveChange = async () => {
    const now = bodyOf(editing.form);
    const before = bodyOf(editing.was);
    const body = Object.fromEntries(Object.entries(now).filter(([key, value]) => value !== before[key]));
    if (Object.keys(body).length === 0) { setEditing(null); return; }
    if (await run(`${encodeURIComponent(editing.code)}/`, { method: 'POST', body })) setEditing(null);
  };

  const remove = async (code) => {
    await run(`${encodeURIComponent(code)}/`, { method: 'DELETE' });
    setRemoving('');
  };

  const copy = async (what, text) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
    } catch {
      // Clipboard is blocked in some in-app browsers. The code is on screen.
      setProblem(tt('access.copyBlocked', 'This browser would not copy it. The link is {link}')
        .replace('{link}', () => text));
    }
  };

  const linkOf = (invite) => `${window.location.origin}${invite.path || inviteJoinPath(tournamentSlug || tournamentId, invite.code)}`;

  return (
    <div className={styles.block}>
      <p className={styles.title}>
        {tt('access.codesTitle', 'Invite codes')}
        {invites && <span className={styles.count}>{limit ? `${invites.length}/${limit}` : invites.length}</span>}
      </p>
      <p className={styles.hint}>
        {closed
          ? tt('access.codesClosedLink', 'This tournament is closed, so a code is the only way in. Send each team its link.')
          : tt('access.codesOpen', 'Anybody can register while this tournament is public. Codes matter once you set it to protected or private.')}
      </p>

      <div className={styles.mint}>
        <input className={styles.input} type="number" min="1" max={limit || 1000} value={howMany}
               aria-label={tt('access.howMany', 'How many codes')}
               onChange={(e) => setHowMany(e.target.value.replace(/[^0-9]/g, ''))} />
        <button type="button" className={styles.primary} disabled={busy} onClick={mint}>
          {tt('access.mint', 'Make codes')}
        </button>
        <button type="button" className={styles.ghost} aria-expanded={more} onClick={() => setMore(!more)}>
          {tt('access.moreOptions', 'More options')}
        </button>
        {invites?.length > 0 && (
          <button type="button" className={styles.ghost} disabled={busy}
                  onClick={() => {
                    if (removing !== CLEAR_ALL) { setRemoving(CLEAR_ALL); return; }
                    setRemoving('');
                    run('', { method: 'DELETE' });
                  }}>
            {removing === CLEAR_ALL
              ? tt('access.clearSure', 'Yes, remove every unused code')
              : tt('access.clear', 'Clear unused')}
          </button>
        )}
      </div>
      {more && <Fields form={form} set={setForm} tt={tt} idBase="new-code" />}
      {problem && <p className={styles.error} role="alert">{problem}</p>}

      {invites?.length > 0 && fileRow}

      {invites === null
        ? (loadFailed
          ? <p className={styles.error} role="alert">
              {tt('access.codesLoadFailed', 'The codes could not be loaded.')}{' '}
              <button type="button" className={styles.ghost} onClick={load}>{tt('ui.tryAgain', 'Try again')}</button>
            </p>
          : <p className={styles.hint}>{tt('ui.loading', 'Loading…')}</p>)
        : invites.length === 0
          ? <p className={styles.hint}>{tt('access.noCodes', 'No codes yet.')}</p>
          : <ul className={styles.list}>
              {invites.map((invite) => (
                <li key={invite.id} className={styles.row}>
                  <span className={`${styles.codeInfo} ${invite.state === 'over' || invite.spent ? styles.spent : ''}`}>
                    <span className={styles.codeText}>{invite.code}</span>
                    <span className={styles.rowNote}>
                      {[stateWords(tt, invite),
                        tt('access.usedOf', '{used} of {max} used')
                          .replace('{used}', formatNumber(invite.used_count))
                          .replace('{max}', formatNumber(invite.max_uses)),
                        invite.lets_claim && (invite.approve_claims
                          ? tt('access.rowClaimsApprove', 'names can be picked, you approve')
                          : tt('access.rowClaims', 'names can be picked')),
                      ].filter(Boolean).join(' · ')}
                    </span>
                  </span>
                  <span className={styles.codeActions}>
                    <button type="button" className={styles.accept}
                            onClick={() => copy(`link:${invite.code}`, linkOf(invite))}>
                      {copied === `link:${invite.code}` ? <LuCheck aria-hidden="true" /> : <LuLink aria-hidden="true" />}
                      {copied === `link:${invite.code}` ? tt('access.copied', 'Copied') : tt('share.copy', 'Copy link')}
                    </button>
                    <button type="button" className={styles.ghost}
                            onClick={() => copy(`code:${invite.code}`, invite.code)}>
                      {copied === `code:${invite.code}` ? <LuCheck aria-hidden="true" /> : <LuCopy aria-hidden="true" />}
                      {tt('access.copyCode', 'Copy code')}
                    </button>
                    <button type="button" className={styles.ghost}
                            aria-expanded={editing?.code === invite.code}
                            onClick={() => {
                              setProblem('');
                              setEditing(editing?.code === invite.code
                                ? null : { code: invite.code, form: formOf(invite), was: formOf(invite) });
                            }}>
                      <LuPencil aria-hidden="true" /> {tt('access.change', 'Change')}
                    </button>
                    {invite.used_count === 0 && (
                      <button type="button" className={styles.decline} disabled={busy}
                              onClick={() => (removing === invite.code ? remove(invite.code) : setRemoving(invite.code))}>
                        <LuTrash2 aria-hidden="true" />
                        {removing === invite.code
                          ? tt('access.removeSure', 'Yes, remove it')
                          : tt('access.remove', 'Remove')}
                      </button>
                    )}
                  </span>
                  {editing?.code === invite.code && (
                    <div className={styles.ask}>
                      <Fields form={editing.form} tt={tt} idBase={`code-${invite.id}`}
                              set={(next) => setEditing({ ...editing, form: next })} />
                      {problem && <p className={styles.error} role="alert">{problem}</p>}
                      <span className={styles.rowActions}>
                        <button type="button" className={styles.primary} disabled={busy} onClick={saveChange}>
                          {tt('access.save', 'Save')}
                        </button>
                        <button type="button" className={styles.ghost} disabled={busy} onClick={() => setEditing(null)}>
                          {tt('ui.cancel.0f8e', 'Cancel')}
                        </button>
                      </span>
                    </div>
                  )}
                </li>
              ))}
            </ul>}
    </div>
  );
}
