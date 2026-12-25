'use client';

// Who may enter: the codes that open a closed tournament, and the queue of
// people waiting to be let in.
//
// Both existed as settings with nothing behind them. "Protected" was a choice
// in the creation wizard that changed how the tournament was listed and not who
// could register, so an organiser who picked it believed they had closed a door
// that was never shut. And "accept or decline teams" had no queue to accept
// anybody from.
//
// The codes are shown in full and downloadable, because the next thing that
// happens to them is being pasted into a WhatsApp message one at a time.

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { LuCheck, LuChevronDown, LuDownload, LuX } from 'react-icons/lu';
import ClaimsQueue from './ClaimsQueue';
import InviteCodes from './InviteCodes';
import { apiMessage } from '@/lib/apiMessage';
import { downloadWithToken } from '@/lib/download';
import { formatNumber } from '@/lib/datetime';
import { useT } from '@/i18n/LanguageProvider';
import styles from './tournament-access.module.css';
import { useAutoRefresh } from '@/lib/useLiveData';

const API = process.env.NEXT_PUBLIC_API_URL;

export default function TournamentAccess({ tournamentId, tournamentSlug, token, visibility, over = false }) {
  const tt = useT();
  const [queue, setQueue] = useState([]);
  const [approvalRequired, setApprovalRequired] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [premiumBlocked, setPremiumBlocked] = useState(false);
  // The download row a refusal belongs to, so it is said beside that button.
  const [at, setAt] = useState('');
  const [notice, setNotice] = useState('');
  // The sheets with something in them, as the server says; null until it has.
  const [ready, setReady] = useState(null);
  // The row whose kinds of file are showing.
  const [menu, setMenu] = useState('');
  // The entry whose decline is being asked about.
  const [declining, setDeclining] = useState(null);

  const auth = { Authorization: `Bearer ${token}` };

  const load = useCallback(async ({ quiet = false } = {}) => {
    if (!tournamentId || !token) { setLoading(false); return; }
    try {
      const [queueRes, sheetsRes] = await Promise.all([
        fetch(`${API}/tournament/${tournamentId}/registrations/`, { headers: auth }),
        fetch(`${API}/tournament/${tournamentId}/export/?sheet=available`, { headers: auth }),
      ]);
      const regs = await queueRes.json().catch(() => ({}));
      const sheets = await sheetsRes.json().catch(() => ({}));
      if (sheetsRes.ok && Array.isArray(sheets.data?.sheets)) setReady(sheets.data.sheets);
      if (queueRes.ok && regs.status === 'success') {
        setQueue(regs.data.registrations || []);
        if (!quiet) setApprovalRequired(Boolean(regs.data.approval_required));
      }
    } catch {
      if (!quiet) setError(tt('api.NETWORK_UNREACHABLE',
        'Could not reach the server. Check the connection and try again.'));
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tournamentId, token, tt]);

  useEffect(() => { load(); }, [load]);
  // Current without a reload: on a timer, and at once after any save on this
  // page (CEO, 28 September 2026, inbox 312: "all page should be like this").
  useAutoRefresh(() => load({ quiet: true }));

  useEffect(() => {
    if (!notice) return undefined;
    const timer = setTimeout(() => setNotice(''), 6000);
    return () => clearTimeout(timer);
  }, [notice]);

  const post = async (path, body) => {
    setBusy(true);
    setError('');
    setAt('');
    setPremiumBlocked(false);
    try {
      const res = await fetch(`${API}/tournament/${tournamentId}/${path}`, {
        method: 'POST',
        headers: { ...auth, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const payload = await res.json().catch(() => ({}));
      if (res.ok && payload.status === 'success') {
        setNotice(apiMessage(tt, payload, 'access.done', 'Done.'));
        load();
        return payload.data || {};
      }
      setError(apiMessage(tt, payload, 'api.failed', 'Failed.'));
      return false;
    } catch {
      setError(tt('api.NETWORK_UNREACHABLE',
        'Could not reach the server. Check the connection and try again.'));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const decide = async (ids, decision) => {
    const data = await post('registrations/', { decision, registration_ids: ids });
    if (!data) return;
    setDeclining(null);
    if (Number(data.refunded_vc) > 0) {
      setNotice(tt('access.declinedRefund', 'Declined. {n} VENT COINS went back to them.')
        .replace('{n}', () => formatNumber(data.refunded_vc)));
    }
  };

  // Fetched with the token and saved from a blob. It used to be a
  // `window.open`, with a comment claiming the token was in the address: it was
  // not, and a navigation cannot carry a header, so every one of these buttons
  // opened a tab showing a JSON refusal.
  const save = async (url, fallbackName, where) => {
    setError('');
    setAt(where);
    setPremiumBlocked(false);
    setBusy(true);
    try {
      const problem = await downloadWithToken(url, token, fallbackName);
      if (problem === 'PREMIUM_REQUIRED') {
        // Refused, and told where to go about it. The old sentence ended at
        // "ask a V-ENT admin", which is a dead end with instructions.
        setError(tt('api.PREMIUM_REQUIRED',
          'That is a premium feature. Open the premium page to see what it costs.'));
        setPremiumBlocked(true);
      } else if (problem) {
        setError(tt('export.failed', 'That file could not be downloaded.'));
      }
    } finally {
      setBusy(false);
    }
  };

  const refusal = error && (
    <p className={styles.error} role="alert">
      {error}
      {premiumBlocked && <>
        {' '}
        <Link href="/premium" className={styles.errorLink}>
          {tt('premium.seeWhatItCosts', 'See what premium costs')}
        </Link>
      </>}
    </p>
  );

  const exportUrl = sheet => as => `${API}/tournament/${tournamentId}/export/?sheet=${sheet}&as=${as}`;

  // One button a row; the kinds of file are inside it.
  const sheetRow = (sheet, label, kinds, urlFor = exportUrl(sheet)) => {
    const open = menu === sheet;
    return (
      <div key={sheet} className={styles.sheetRow}
           onKeyDown={e => { if (e.key === 'Escape') setMenu(''); }}>
        <span className={styles.sheetName}>{label}</span>
        <button type="button" className={styles.ghost} disabled={busy} aria-expanded={open}
                aria-label={`${tt('export.download', 'Download')}: ${label}`}
                onClick={() => setMenu(open ? '' : sheet)}>
          <LuDownload aria-hidden="true" /> {tt('export.download', 'Download')}
          <LuChevronDown aria-hidden="true" />
        </button>
        {open && <span className={styles.sheetFormats}>
          {kinds.map(([as, ext, fkey, flabel]) => (
            <button key={as} type="button" className={styles.kind} disabled={busy}
                    onClick={() => {
                      setMenu('');
                      save(urlFor(as), `${sheet}.${ext}`, sheet);
                    }}>
              {tt(fkey, flabel)}
            </button>
          ))}
        </span>}
        {at === sheet && refusal}
      </div>
    );
  };

  if (loading) return <p className={styles.state}>{tt('ui.loading', 'Loading…')}</p>;

  const closed = visibility === 'protected' || visibility === 'private';
  const waiting = queue.filter(r => r.status === 'pending');

  return (
    <section className={styles.wrap}>
      {/* The queue first: somebody is waiting. */}
      {!over && <ClaimsQueue tournamentId={tournamentId} token={token} />}
      {approvalRequired && !over && (
        <div className={styles.block}>
          <p className={styles.title}>
            {tt('access.queueTitle', 'Waiting to be let in')}
            {waiting.length > 0 && <span className={styles.count}>{waiting.length}</span>}
          </p>
          {waiting.length === 0
            ? <p className={styles.hint}>
                {tt('access.queueEmpty', 'Nobody is waiting. New entrants land here for you to accept.')}
              </p>
            : <>
                <ul className={styles.list}>
                  {waiting.map(row => (
                    <li key={row.id} className={styles.row}>
                      <span className={styles.rowName}>{row.name}</span>
                      <span className={styles.rowActions}>
                        <button type="button" className={styles.accept} disabled={busy}
                                onClick={() => decide([row.id], 'accept')}>
                          <LuCheck aria-hidden="true" />
                          {tt('access.accept', 'Accept')}
                        </button>
                        {/* Declining a paid entry pays it back: the organiser's. */}
                        {row.can_decline && <button type="button" className={styles.decline} disabled={busy}
                                aria-expanded={declining === row.id}
                                onClick={() => setDeclining(declining === row.id ? null : row.id)}>
                          <LuX aria-hidden="true" />
                          {tt('access.decline', 'Decline')}
                        </button>}
                      </span>
                      {declining === row.id && (
                        <div className={styles.ask}>
                          <p className={styles.hint}>
                            {row.entry_fee_paid
                              ? tt('access.declineAskPaid', 'Decline {name}? What they paid to enter goes back to their wallet, and they cannot enter again.')
                                .replace('{name}', () => row.name)
                              : tt('access.declineAsk', 'Decline {name}? They cannot enter again.')
                                .replace('{name}', () => row.name)}
                          </p>
                          <span className={styles.rowActions}>
                            <button type="button" className={styles.decline} disabled={busy}
                                    onClick={() => decide([row.id], 'decline')}>
                              {tt('access.declineSure', 'Yes, decline')}
                            </button>
                            <button type="button" className={styles.ghost} disabled={busy}
                                    onClick={() => setDeclining(null)}>
                              {tt('ui.cancel.0f8e', 'Cancel')}
                            </button>
                          </span>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
                <button type="button" className={styles.ghost} disabled={busy}
                        onClick={() => decide(waiting.map(r => r.id), 'accept')}>
                  {tt('access.acceptAll', 'Accept everybody waiting')}
                </button>
              </>}
        </div>
      )}

      {/* The codes: how to get in, so gone once it is over. */}
      {!over && <InviteCodes tournamentId={tournamentId} tournamentSlug={tournamentSlug}
        token={token} closed={closed}
        fileRow={sheetRow('codes', tt('access.codesFile', 'The list of codes'),
          [['txt', 'txt', 'access.txt', 'Text file'],
            ['csv', 'csv', 'access.csv', 'Spreadsheet'],
            ['pdf', 'pdf', 'access.pdf', 'PDF'],
            ['docx', 'docx', 'access.docx', 'Word']],
          as => `${API}/tournament/${tournamentId}/invites/download/?as=${as}`)} />}

      {/* The data out. CSV because the next step is a pivot table or a mail
          merge, and every spreadsheet on earth opens it. */}
      <div className={styles.block}>
        <p className={styles.title}>{tt('export.title', 'Download results')}</p>
        {ready?.length === 0 && (
          <p className={styles.hint}>
            {tt('export.nothingYet', 'Nothing to download yet. The list of entrants appears here once somebody enters, and the results once a match is played.')}
          </p>
        )}
        {ready?.length > 0 && <>
        <p className={styles.hint}>
          {tt('export.hint2', 'A spreadsheet to work on, or a document to send. The results sheet has a row per match, so an aggregate fixture is not collapsed into one line. Excel, Word and PDF are premium.')}
        </p>
        <div className={styles.sheets}>
          {/* The sheets the server builds (views_export SHEETS). Places and
              activity came with build list B11: who finished where with the
              prize, and every result entered or taken back, with who and when. */}
          {[['participants', 'export.participants', 'Entrants'],
            ['results', 'export.results', 'Results'],
            ['places', 'export.places', 'Places and prizes'],
            ['standings', 'export.standings', 'Standings'],
            ['activity', 'export.activity', 'Activity: every result and correction']]
            .filter(([sheet]) => ready.includes(sheet))
            .map(([sheet, key, label]) => sheetRow(sheet, tt(key, label),
              [['csv', 'csv', 'export.asCsv', 'Spreadsheet'],
                ['xlsx', 'xlsx', 'export.asXlsx', 'Excel'],
                ['docx', 'docx', 'export.asDocx', 'Word'],
                ['pdf', 'pdf', 'export.asPdf', 'PDF']]))}
          {/* One download for everything: a zip with a spreadsheet per sheet,
              or one Excel workbook with a tab each. */}
          {ready.length > 1 && sheetRow('everything', tt('export.everything', 'Everything, in one file'),
            [['csv', 'zip', 'export.asZip', 'Spreadsheets (zip)'],
              ['xlsx', 'xlsx', 'export.asWorkbook', 'Excel workbook']])}
        </div>
        </>}
      </div>

      {!at && refusal}
      {notice && <p className={styles.notice}>{notice}</p>}
    </section>
  );
}
