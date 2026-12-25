'use client';

import { onNumberTyped } from '@/lib/numberBox';
import {formatDate, withLocalDatesAsISO, formatNumber } from '@/lib/datetime';
import { plural } from '@/lib/plural';
import { useAutoRefresh } from '@/lib/useLiveData';
import { apiMessage } from '@/lib/apiMessage';
import InfoTip from '@/components/info-tip/InfoTip';
import { useEffect, useState, useCallback } from 'react';
import AdminNav from '@/components/admin/AdminNav';
import AdminHeader from '@/components/admin/AdminHeader';
import { useAdminAuth } from '@/components/admin/useAdminAuth';
import { AdminToastProvider, useAdminToast } from '@/components/admin/AdminToast';
import shared from '@/components/admin/admin.module.css';
import styles from './tournaments.module.css';
import { useT } from '@/i18n/LanguageProvider';
import { stageName } from '@/lib/formatLabel';
import { useTx } from '@/i18n/LanguageProvider';
import DateField from '@/components/date-field/DateField';
import RulesEditor from '@/components/rules-editor/RulesEditor';
import { adminToken } from '@/lib/adminToken'
import { prizeText } from '@/lib/prize';
import PagerArrow from '@/components/pager-arrow/PagerArrow';
import { markScrimDown, isScrimClick } from '@/lib/scrim';
import { ENTRY_ENDED } from '@/lib/labels';
const PAGE_SIZE = 20;
function statusBadgeClass(s) {
  if (s === 'active') return shared.sActive;
  if (s === 'ongoing') return shared.sOngoing;
  if (s === 'draft') return shared.sDraft;
  if (s === 'cancelled') return shared.sCancelled;
  if (s === 'deleted') return shared.sRejected;
  if (s === 'completed') return shared.sApproved;
  return shared.sDraft;
}
function TournamentsInner() {
  const tx = useTx();
  const tt = useT();
  const {
    admin,
    loading: authLoading,
    logout
  } = useAdminAuth();
  const toast = useAdminToast();
  const mayEdit = !!admin?.permissions?.cancel_tournament;
  const [tournaments, setTournaments] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [sortBy, setSortBy] = useState('-created_at');
  const [dataLoading, setDataLoading] = useState(true);
  const [error, setError] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelReason, setCancelReason] = useState('');
  const [overrideTarget, setOverrideTarget] = useState(null);
  const [editTarget, setEditTarget] = useState(null);
  const [disqTarget, setDisqTarget] = useState(null);
  // The two things the admin spec asks for that the console could not do:
  // read a tournament's numbers, and tell the people in it something.
  const [numbersTarget, setNumbersTarget] = useState(null);
  const [announceTarget, setAnnounceTarget] = useState(null);
  const mayAnnounce = !!admin?.permissions?.send_notifications;
  const [actionLoading, setActionLoading] = useState({});
  const fetchTournaments = useCallback(async ({ quiet = false } = {}) => {
    const token = adminToken();
    if (!quiet) setDataLoading(true);
    if (!quiet) setError('');
    try {
      const params = new URLSearchParams({
        page,
        page_size: PAGE_SIZE,
        ordering: sortBy
      });
      if (search) params.set('search', search);
      if (statusFilter) params.set('status', statusFilter);
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/auth/admin/tournaments/?${params}`, {
        headers: {
          Authorization: `Bearer ${token}`
        }
      });
      const data = await res.json();
      if (data.status === 'success') {
        setTournaments(data.data?.results || []);
        setTotal(data.data?.count ?? (data.data?.results || []).length);
      } else {
        setError(apiMessage(tt, data, "api.failedToLoadTournaments", "Failed to load tournaments."));
      }
    } catch {
      setError(tt("msg.connectionError", "Connection error."));
    } finally {
      setDataLoading(false);
    }
  }, [page, search, statusFilter, sortBy]);

  // Keeps itself current. See useAutoRefresh: quiet stops a refresh
  // flashing the loading state over content somebody is reading.
  useAutoRefresh(() => fetchTournaments({ quiet: true }));
  useEffect(() => {
    if (!authLoading && admin) fetchTournaments();
  }, [authLoading, admin, fetchTournaments]);
  useEffect(() => {
    setPage(1);
  }, [search, statusFilter, sortBy]);
  // Putting a deleted tournament back. Admin only on the server too: an
  // organiser who could delete and restore at will could hide something and
  // return it with nothing recorded in between.
  async function restoreTournament(row) {
    const token = adminToken();
    setActionLoading(p => ({ ...p, [row.id]: true }));
    try {
      const res = await fetch(
        `${process.env.NEXT_PUBLIC_API_URL}/tournament/${row.slug || row.id}/restore/`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json',
                     Authorization: `Bearer ${token}` },
        });
      const data = await res.json();
      if (data.status === 'success') {
        toast.push(tt('admin.restored', 'Restored. It is back where it was.'), 'success');
        fetchTournaments();
      } else toast.push(apiMessage(tt, data, 'api.failed', 'Failed.'), 'error');
    } catch {
      toast.push(tt('msg.connectionError', 'Connection error.'), 'error');
    }
    setActionLoading(p => ({ ...p, [row.id]: false }));
  }

  async function cancelTournament(id) {
    const token = adminToken();
    setActionLoading(p => ({
      ...p,
      [id]: true
    }));
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/auth/admin/tournaments/${id}/cancel/`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ reason: cancelReason.trim() })
      });
      const data = await res.json();
      if (data.status === 'success') {
        toast.push(tt("msg.tournamentCancelled", "Tournament cancelled."), 'success');
        setCancelTarget(null);
        fetchTournaments();
      } else toast.push(apiMessage(tt, data, "api.failed", "Failed."), 'error');
    } catch {
      toast.push(tt("msg.connectionError", "Connection error."), 'error');
    }
    setActionLoading(p => ({
      ...p,
      [id]: false
    }));
  }
  async function saveTournament(id, payload) {
    const token = adminToken();
    setActionLoading(p => ({
      ...p,
      [id]: true
    }));
    try {
      // The organiser's own endpoint. An admin who is not the owner is allowed
      // through by the server's permission check, and the edit is written to
      // the audit log so the organiser can find out who changed their tournament.
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/tournament/edit-tournament/${id}/`, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(withLocalDatesAsISO(payload, ['start_date_and_time', 'end_date_and_time']))
      });
      const data = await res.json();
      if (data.status === 'success') {
        toast.push(tt("admin.tournamentSaved", "Tournament updated."), 'success');
        setEditTarget(null);
        fetchTournaments();
      } else toast.push(apiMessage(tt, data, "api.failed", "Failed."), 'error');
    } catch {
      toast.push(tt("msg.connectionError", "Connection error."), 'error');
    }
    setActionLoading(p => ({
      ...p,
      [id]: false
    }));
  }
  async function overrideScore(id, payload) {
    const token = adminToken();
    setActionLoading(p => ({
      ...p,
      [id]: true
    }));
    try {
      // Score override is keyed on the MATCH id, not the tournament id.
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/auth/admin/matches/${payload.match_id}/score/`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          score_p1: payload.score_p1,
          score_p2: payload.score_p2,
          winner_registration_id: payload.winner_registration_id || null,
          penalties_p1: payload.penalties_p1 ?? null,
          penalties_p2: payload.penalties_p2 ?? null,
          reason: payload.reason
        })
      });
      const data = await res.json();
      if (data.status === 'success') {
        // Named by who played, never by a database number (second bracket
        // walk, 28 September 2026: "Score corrected for match 217").
        toast.push(tt('admin.scoreCorrectedNamed', 'Result recorded: {a} {x} - {y} {b}.')
          .replace('{a}', payload.side_1 || '').replace('{b}', payload.side_2 || '')
          .replace('{x}', payload.score_p1).replace('{y}', payload.score_p2), 'success');
        setOverrideTarget(null);
      } else toast.push(apiMessage(tt, data, "api.failed", "Failed."), 'error');
    } catch {
      toast.push(tt("msg.connectionError", "Connection error."), 'error');
    }
    setActionLoading(p => ({
      ...p,
      [id]: false
    }));
  }
  // Takes what the picker chose - a registration id and a reason - rather than
  // a typed team name that may match nothing.
  async function disqualifyTeam(id, choice) {
    const token = adminToken();
    setActionLoading(p => ({
      ...p,
      [id]: true
    }));
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/auth/admin/tournaments/${id}/disqualify/`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(choice)
      });
      const data = await res.json();
      if (data.status === 'success') {
        // The server says how many matches it forfeited, which is the part an
        // admin needs to know and could not previously find out.
        toast.push(data.message || tt('admin.disqualifiedDone', 'Disqualified.'), 'success');
        setDisqTarget(null);
        await fetchTournaments();
      } else toast.push(apiMessage(tt, data, "api.failed", "Failed."), 'error');
    } catch {
      toast.push(tt("msg.connectionError", "Connection error."), 'error');
    }
    setActionLoading(p => ({
      ...p,
      [id]: false
    }));
  }
  const totalPages = Math.ceil(total / PAGE_SIZE) || 1;
  if (authLoading) return null;
  return <div className={shared.pageContainer}>
      <div className={`${shared.sidebarOverlay} ${sidebarOpen ? shared.open : ''}`} onPointerDown={markScrimDown} data-scrim="" onClick={(e) => isScrimClick(e) && (setSidebarOpen(false))} />
      <AdminNav admin={admin} onLogout={logout} sidebarOpen={sidebarOpen} badges={{}} />
      <div className={shared.mainContainer}>
        <AdminHeader admin={admin} onLogout={logout} onMenuOpen={() => setSidebarOpen(true)} searchValue={search} onSearch={setSearch} />
        <main className={shared.contentArea}>
          <div className={shared.pageHeader}>
            <div>
              <h1 className={shared.pageTitle}>{tt("ui.tournaments.fee2", "Tournaments")}</h1>
              <p className={shared.pageSubtitle}>{tt("ui.oversee.all.platform.tournaments.a1c4", "Oversee all platform tournaments.")}</p>
            </div>
          </div>

          {error && <p className={shared.errorText}>{error}</p>}

          <div className={shared.card}>
            <div className={shared.filtersRow}>
              <select className={shared.filterSelect} value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
                <option value="">{tt("ui.all.statuses.9cb2", "All Statuses")}</option>
                <option value="active">{tt("ui.active.a733", "Active")}</option>
                <option value="ongoing">{tt("ui.ongoing.2e02", "Ongoing")}</option>
                <option value="draft">{tt("ui.draft.23d3", "Draft")}</option>
                <option value="cancelled">{tt("ui.cancelled.a1bf", "Cancelled")}</option>
                {/* Deleted has a bucket. A row belonging to no tab has
                    vanished rather than been filtered, which is how three
                    cancelled tournaments were lost in August. */}
                <option value="deleted">{tt("admin.deleted", "Deleted")}</option>
                <option value="completed">{tt("ui.completed.1798", "Completed")}</option>
              </select>
              <select className={shared.filterSelect} value={sortBy} onChange={e => setSortBy(e.target.value)}>
                <option value="-created_at">{tt("ui.newest.first.a40b", "Newest First")}</option>
                <option value="created_at">{tt("ui.oldest.first.06dc", "Oldest First")}</option>
                <option value="name">{tt("ui.name.z.257c", "Name A-Z")}</option>
                <option value="-prize_pool">{tt("ui.prize.high.low.7215", "Prize (High-Low)")}</option>
                <option value="-participants_count">{tt("ui.participants.high.low.d433", "Participants (High-Low)")}</option>
              </select>
              <span className={shared.resultsCount}>{(total === 1 ? tt('admin.countTournamentsOne', '{n} tournament') : tt('admin.countTournamentsMany', '{n} tournaments')).replace('{n}', formatNumber(total))}</span>
            </div>

            {dataLoading ? <p className={shared.stateText}>{tt("ui.loading.33ce", "Loading…")}</p> : tournaments.length === 0 ? <p className={shared.stateText}>{tt("ui.no.tournaments.found.6976", "No tournaments found.")}</p> : <div className={shared.tableWrap}>
                <table className={shared.table}>
                  <thead>
                    <tr>
                      <th>{tt("ui.tournament.a2c1", "Tournament")}</th>
                      <th className={shared.hideMobile}>{tt("ui.organizer.debd", "Organizer")}</th>
                      <th>{tt("ui.status.bae7", "Status")}</th>
                      <th className={shared.hideMobile}>{tt("ui.participants.cd56", "Participants")}</th>
                      <th className={shared.hideMobile}>{tt("ui.prize.pool.548a", "Prize Pool")}</th>
                      <th className={shared.hideMobile}>{tt('admin.fieldStart', 'Starts')}</th>
                      <th>{tt("ui.actions.c3cd", "Actions")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {tournaments.map(t => <tr key={t.id}>
                        <td>
                          <div>
                            <p className={styles.tName}>{t.name || t.title}</p>
                            <p className={styles.tGame}>{t.game || '-'}</p>
                          </div>
                        </td>
                        <td className={shared.hideMobile}>{t.organizer_username || '-'}</td>
                        <td>
                          <span className={`${shared.badge} ${statusBadgeClass(t.status)}`}>
                            {t.status || 'draft'}
                          </span>
                        </td>
                        <td className={shared.hideMobile}>{t.participants_count || 0}</td>
                        <td className={shared.hideMobile}>
                          {t.prize_pool ? prizeText(t) : '-'}
                        </td>
                        <td className={shared.hideMobile}>
                          {t.start_date ? formatDate(t.start_date) : '-'}
                        </td>
                        <td>
                          <div className={shared.actGroup}>
                            {/* A deleted tournament offers nothing but its
                                numbers and Restore. Found by walking the
                                Deleted tab: it was still offering Edit, Score,
                                DQ and Announce on a row that is not on the
                                site, and announcing to the entrants of a
                                deleted tournament is a message nobody can
                                explain. The events console already did this;
                                this is the half that was forgotten. */}
                            {mayEdit && !t.deleted_at && <button className={`${shared.actBtn} ${shared.actView}`} onClick={() => setEditTarget(t)} disabled={!!actionLoading[t.id]} title={tt("admin.editAsAdmin", "Edit this tournament as an admin. The organiser is told it changed.")}>
                              {tt("admin.editTournament", "Edit")}
                            </button>}
                            {!t.deleted_at && <button className={`${shared.actBtn} ${shared.actView}`} onClick={() => setOverrideTarget(t)} disabled={!!actionLoading[t.id]} title={tt("ui.override.match.score.b227", "Override match score")}>
                              {tt("ui.score.489f", "Score")}
                            </button>}
                            {!t.deleted_at && <button className={`${shared.actBtn} ${shared.actView}`} onClick={() => setDisqTarget(t)} disabled={!!actionLoading[t.id]} title={tt("ui.disqualify.team.b320", "Disqualify team")}>
                              {tt('admin.disqualify', 'Disqualify')}
                            </button>}
                            <button className={`${shared.actBtn} ${shared.actView}`}
                                    onClick={() => setNumbersTarget(t)}
                                    title={tt('admin.tournamentNumbers', 'Entries, money and matches for this tournament')}>
                              {tt('admin.seeNumbers', 'Entries and money')}
                            </button>
                            {mayAnnounce && !t.deleted_at && <button className={`${shared.actBtn} ${shared.actApprove}`}
                                    onClick={() => setAnnounceTarget(t)}
                                    title={tt('admin.announceTitle', 'Tell everybody registered something')}>
                              {tt('admin.announce', 'Announce')}
                            </button>}
                            {!['cancelled', 'completed', 'deleted', 'draft'].includes(t.status) && <button className={`${shared.actBtn} ${shared.actReject}`} onClick={() => { setCancelReason(''); setCancelTarget(t); }} disabled={!!actionLoading[t.id]}>
                                {tt("ui.cancel.77df", "Cancel")}
                              </button>}
                            {t.deleted_at && <button className={`${shared.actBtn} ${shared.actApprove}`}
                                    onClick={() => restoreTournament(t)}
                                    disabled={!!actionLoading[t.id]}
                                    title={tt('admin.restoreWho', 'Deleted by {who}')
                                      .replace('{who}', t.deleted_by || '-')}>
                              {tt('admin.restore', 'Restore')}
                            </button>}
                          </div>
                        </td>
                      </tr>)}
                  </tbody>
                </table>
              </div>}

            {totalPages > 1 && <div className={shared.pagination}>
                <span className={shared.paginationInfo}>{tt("ui.page.fb06", "Page")} {page} of {totalPages}</span>
                <div className={shared.paginationBtns}>
                  <button className={shared.pageBtn} onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1}><PagerArrow dir="prev" /></button>
                  {Array.from({
                length: Math.min(5, totalPages)
              }, (_, i) => {
                const p = Math.max(1, Math.min(page - 2, totalPages - 4)) + i;
                return <button key={p} className={`${shared.pageBtn} ${p === page ? shared.pageBtnActive : ''}`} onClick={() => setPage(p)}>{p}</button>;
              })}
                  <button className={shared.pageBtn} onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page === totalPages}><PagerArrow dir="next" /></button>
                </div>
              </div>}
          </div>
        </main>
      </div>

      {/* Cancel modal */}
      {cancelTarget && <div className={styles.modalOverlay} onPointerDown={markScrimDown} data-scrim="" onClick={(e) => isScrimClick(e) && (setCancelTarget(null))}>
          <div className={styles.modal} onClick={e => e.stopPropagation()}>
            <p className={styles.modalTitle}>{tt("ui.cancel.tournament.0324", "Cancel Tournament?")}</p>
            <p className={styles.modalSub}>
              &ldquo;{cancelTarget.name}{tt("ui.will.be.cancelled.participants.e2ae", "” will be cancelled and participants notified. This cannot be undone.")}
            </p>
            <div className={styles.formRow}>
              <label className={styles.formLabel} htmlFor="cancel-reason">{tt("ui.reason.f219", "Reason")}</label>
              <textarea id="cancel-reason" className={styles.formInput} rows={3} maxLength={500} value={cancelReason}
                        onChange={e => setCancelReason(e.target.value)}
                        placeholder={tt('admin.cancelReason', 'The organiser and the players read this')} />
            </div>
            <div className={styles.modalBtns}>
              <button className={`${shared.actBtn} ${shared.actView}`} onClick={() => setCancelTarget(null)}>{tt("ui.back.b52b", "Back")}</button>
              <button className={`${shared.actBtn} ${shared.actReject}`} onClick={() => cancelTournament(cancelTarget.id)} disabled={!!actionLoading[cancelTarget.id] || !cancelReason.trim()}>
                {actionLoading[cancelTarget.id] ? tx("Cancelling…") : tx("Confirm Cancel")}
              </button>
            </div>
          </div>
        </div>}

      {/* Override score modal */}
      {overrideTarget && <OverrideScoreModal tournament={overrideTarget} onCancel={() => setOverrideTarget(null)} onSubmit={payload => overrideScore(overrideTarget.id, payload)} loading={!!actionLoading[overrideTarget.id]} />}

      {editTarget && <EditTournamentModal tournament={editTarget} onCancel={() => setEditTarget(null)} onSubmit={payload => saveTournament(editTarget.id, payload)} loading={!!actionLoading[editTarget.id]} />}

      {/* Disqualify modal */}
      {disqTarget && <DisqualifyModal tournament={disqTarget} onCancel={() => setDisqTarget(null)} onSubmit={choice => disqualifyTeam(disqTarget.id, choice)} loading={!!actionLoading[disqTarget.id]} />}

      {numbersTarget && <TournamentNumbersModal tournament={numbersTarget} onCancel={() => setNumbersTarget(null)} />}

      {announceTarget && <AnnounceModal tournament={announceTarget} onCancel={() => setAnnounceTarget(null)} />}
    </div>;
}

/** What a tournament came to: entries, money and matches.
 *
 *  Every number is counted from rows by the API rather than read from a stored
 *  counter, because a counter drifts the first time somebody is refunded and
 *  then nobody can say which of the two numbers is true.
 */
function TournamentNumbersModal({ tournament, onCancel }) {
  const tt = useT();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const token = adminToken();
      try {
        const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/auth/admin/tournaments/${tournament.slug || tournament.id}/analytics/`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        const body = await res.json();
        if (cancelled) return;
        if (!res.ok || body.status !== 'success') {
          setError(apiMessage(tt, body, 'api.couldNotLoad', 'Could not load the numbers.'));
        } else {
          setData(body.data);
        }
      } catch {
        // Never a bare await. A network failure with no catch leaves a
        // spinner running for ever with nothing to press.
        if (!cancelled) setError(tt('api.networkProblem', 'The network is not answering. Try again.'));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [tournament, tt]);

  return <div className={shared.modalOverlay} onPointerDown={markScrimDown} data-scrim="" onClick={(e) => { if (isScrimClick(e)) onCancel(); }}>
      <div className={shared.modal}>
        <p className={shared.modalTitle}>{tournament.name}</p>
        {loading ? <p className={shared.stateText}>{tt('ui.loading', 'Loading...')}</p>
          : error ? <p className={shared.errorText}>{error}</p>
          : <div className={styles.numbers}>
              <div className={styles.numberRow}>
                <span>{tt('admin.entered', 'Entered')}</span>
                <strong>{formatNumber(data.participation.entered)}
                  {data.participation.capacity ? ` / ${formatNumber(data.participation.capacity)}` : ''}</strong>
              </div>
              <div className={styles.numberRow}>
                <span>{tt('admin.confirmedEntries', 'Confirmed')}</span>
                <strong>{formatNumber(data.participation.confirmed)}</strong>
              </div>
              <div className={styles.numberRow}>
                <span>{tt('admin.checkedIn', 'Checked in')}</span>
                <strong>{formatNumber(data.participation.checked_in)}</strong>
              </div>
              <div className={styles.numberRow}>
                <span>{tt('admin.disqualifiedLabel', 'Disqualified')}</span>
                <strong>{formatNumber(data.participation.disqualified)}</strong>
              </div>
              <div className={styles.numberRow}>
                <span>{tt('admin.takenIn', 'Entry fees taken')}</span>
                <strong>{formatNumber(data.revenue.taken_vc)} VC</strong>
              </div>
              <div className={styles.numberRow}>
                <span>{tt('admin.givenBack', 'Refunded')}</span>
                <strong>{formatNumber(data.revenue.returned_vc)} VC</strong>
              </div>
              <div className={styles.numberRow}>
                <span>{tt('admin.matchesPlayed', 'Matches finished')}</span>
                <strong>{formatNumber(data.matches.completed)} / {formatNumber(data.matches.total)}</strong>
              </div>
              <div className={styles.numberRow}>
                <span>{tt('admin.openDisputes', 'Disputes open')}</span>
                <strong>{formatNumber(data.matches.open_disputes)}</strong>
              </div>
            </div>}
        <div className={shared.modalActions}>
          <button className={`${shared.actBtn} ${shared.actView}`} onClick={onCancel}>
            {tt('ui.close', 'Close')}
          </button>
        </div>
      </div>
    </div>;
}

/** Tell everybody registered something.
 *
 *  It lands in their notification inbox and in their email, and the send is
 *  written down before either goes out, so a message that half delivers is a
 *  record with a count on it rather than an event nobody can prove happened.
 */
function AnnounceModal({ tournament, onCancel }) {
  const tt = useT();
  const toast = useAdminToast();
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [audience, setAudience] = useState('all');
  const [sending, setSending] = useState(false);

  const send = async () => {
    const token = adminToken();
    setSending(true);
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/auth/admin/tournaments/${tournament.slug || tournament.id}/announce/`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ subject: subject.trim(), body: body.trim(), audience })
      });
      const data = await res.json();
      if (!res.ok || data.status !== 'success') {
        toast.push(apiMessage(tt, data, 'api.failed', 'Failed.'), 'error');
        return;
      }
      toast.push(data.message || tt('admin.announced', 'Sent.'), 'success');
      onCancel();
    } catch {
      toast.push(tt('msg.connectionError', 'Connection error.'), 'error');
    } finally {
      setSending(false);
    }
  };

  return <div className={shared.modalOverlay} onPointerDown={markScrimDown} data-scrim="" onClick={(e) => { if (isScrimClick(e)) onCancel(); }}>
      <div className={shared.modal}>
        <p className={shared.modalTitle}>
          {tt('admin.announceTo', 'Message everybody in {name}').replace('{name}', tournament.name)}
        </p>
        <p className={shared.modalSub}>
          {tt('admin.announceSub', 'It goes to their inbox on the site and to their email address. Five a day, because people stop reading after that.')}
        </p>
        <select className={shared.modalInput} value={audience} onChange={(e) => setAudience(e.target.value)}>
          <option value="all">{tt('admin.audienceAll', 'Everybody registered')}</option>
          <option value="confirmed">{tt('admin.audienceConfirmed', 'Confirmed entries only')}</option>
          <option value="paid">{tt('admin.audiencePaid', 'People who paid an entry fee')}</option>
        </select>
        <input className={shared.modalInput} value={subject} maxLength={140}
               placeholder={tt('admin.announceSubject', 'What it is about')}
               onChange={(e) => setSubject(e.target.value)} />
        <textarea className={shared.modalInput} rows={4} value={body} maxLength={2000}
                  placeholder={tt('admin.announceBody', 'What you need them to know')}
                  onChange={(e) => setBody(e.target.value)} />
        <div className={shared.modalActions}>
          <button className={`${shared.actBtn} ${shared.actView}`} onClick={onCancel}>
            {tt('ui.cancel.77df', 'Cancel')}
          </button>
          <button className={`${shared.actBtn} ${shared.actApprove}`}
                  disabled={sending || !subject.trim() || !body.trim()} onClick={send}>
            {sending ? tt('admin.sending', 'Sending...') : tt('ui.send.9bc2', 'Send')}
          </button>
        </div>
      </div>
    </div>;
}
/** Correct somebody else's tournament from the console.

 *  Loads the record first and shows what is actually stored, rather than an
 *  empty form: an admin correcting a start time needs to see the wrong one. If
 *  the load fails the fields stay disabled, because a blank form submitted over
 *  a real tournament erases it.
 */
function EditTournamentModal({
  tournament,
  onCancel,
  onSubmit,
  loading
}) {
  const tt = useT();
  const [form, setForm] = useState(null);
  // What the server gave us, kept so submit can send the difference.
  const [loaded, setLoaded] = useState(null);
  const [loadError, setLoadError] = useState(false);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const token = adminToken();
      try {
        const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/tournament/view-tournament/${tournament.id}/`, {
          headers: {
            Authorization: `Bearer ${token}`
          }
        });
        const data = await res.json();
        if (cancelled) return;
        if (data.status !== 'success' || !data.data) {
          setLoadError(true);
          return;
        }
        const t = data.data.tournament || data.data;
        const at = v => v ? String(v).slice(0, 16) : '';
        // Every field the endpoint accepts and an admin would ever need to
        // correct. It showed seven, so the money, the size and the shape of a
        // tournament were all uneditable from the one screen whose purpose is
        // correcting somebody else's mistake.
        const num = v => (v === 0 || v ? String(v) : '');
        const initial = {
          tournament_title: t.tournament_title || t.name || '',
          tournament_description: t.tournament_description || '',
          tournament_rules: t.tournament_rules || '',
          tournament_location: t.tournament_location || '',
          virtual_link: t.virtual_link || '',
          tournament_visibility: t.tournament_visibility || 'public',
          tournament_type: t.tournament_type || 'online',
          tournament_access: t.tournament_access || 'individual',
          game_mode: t.game_mode || '',
          entry_fee: t.entry_fee || 'Free',
          entry_fee_price: num(t.entry_fee_price),
          prize_type: t.prize_type || 'no_prize',
          team_size: num(t.team_size),
          player_size: num(t.player_size),
          min_number_of_teams: num(t.min_number_of_teams),
          max_number_of_teams: num(t.max_number_of_teams),
          start_date_and_time: at(t.start_date_and_time),
          end_date_and_time: at(t.end_date_and_time)
        };
        setForm(initial);
        setLoaded(initial);
      } catch {
        if (!cancelled) setLoadError(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [tournament.id]);
  const set = (k, v) => setForm(f => ({
    ...f,
    [k]: v
  }));
  const submit = () => {
    // Only what actually differs from what was loaded. Sending every non-empty
    // field saved the right values, but the audit entry then listed four fields
    // for a one-word correction, and an audit log that overstates what an admin
    // touched cannot answer the question it exists for.
    const payload = {};
    Object.keys(form || {}).forEach(k => {
      const now = form[k];
      // Most entrants emptied means no limit; any other blank says nothing.
      if (now == null || (now === '' && k !== 'max_number_of_teams')) return;
      if (loaded && now === loaded[k]) return;
      payload[k] = now;
    });
    onSubmit(payload);
  };
  return <div className={styles.modalOverlay} onPointerDown={markScrimDown} data-scrim="" onClick={(e) => isScrimClick(e) && onCancel(e)}>
      <div className={styles.modal} onClick={e => e.stopPropagation()}>
        <p className={styles.modalTitle}>{tt("admin.editTournamentTitle", "Edit tournament")}</p>
        <p className={styles.modalSub}>
          {tt("admin.editTournamentSub", "Organised by {name}. The change is recorded in the audit log.").replace('{name}', tournament.organizer_username || '')}
        </p>

        {loadError ? <p className={styles.modalSub}>
            {tt("admin.editLoadFailed", "This tournament could not be loaded, so the form was left closed rather than risk saving over it.")}
          </p> : !form ? <p className={styles.modalSub}>{tt("ui.loading", "Loading…")}</p> : <>
            <div className={styles.formRow}>
              <label className={styles.formLabel}>{tt("admin.fieldTitle", "Title")}</label>
              <input className={styles.formInput} value={form.tournament_title} onChange={e => set('tournament_title', e.target.value)} />
            </div>
            <div className={styles.formRow}>
              <label className={styles.formLabel}>{tt("admin.fieldDescription", "Description")}</label>
              <input className={styles.formInput} value={form.tournament_description} onChange={e => set('tournament_description', e.target.value)} />
            </div>
            <div className={styles.formRow}>
              <label className={styles.formLabel}>{tt("admin.fieldRules", "Rules")}</label>
              <input className={styles.formInput} value={form.tournament_rules} onChange={e => set('tournament_rules', e.target.value)} />
            </div>
            <div className={styles.formRow}>
              <label className={styles.formLabel}>{tt("admin.fieldLocation", "Location")}</label>
              <input className={styles.formInput} value={form.tournament_location} onChange={e => set('tournament_location', e.target.value)} />
            </div>
            <div className={styles.formRow2}>
              <div>
                <label className={styles.formLabel}>{tt("admin.fieldStart", "Starts")}</label>
                <DateField value={form.start_date_and_time} onChange={e => set('start_date_and_time', e.target.value)} className={styles.formInput} withTime />
              </div>
              <div>
                <label className={styles.formLabel}>{tt("admin.fieldEnd", "Ends")}</label>
                <DateField value={form.end_date_and_time} onChange={e => set('end_date_and_time', e.target.value)} className={styles.formInput} withTime />
              </div>
            </div>
            <div className={styles.formRow2}>
              <div>
                <label className={styles.formLabel}>{tt("admin.fieldVisibility", "Visibility")}</label>
                <select className={styles.formInput} value={form.tournament_visibility} onChange={e => set('tournament_visibility', e.target.value)}>
                  <option value="public">{tt("admin.visibilityPublic", "Public")}</option>
                  <option value="private">{tt("admin.visibilityPrivate", "Private")}</option>
                </select>
              </div>
              <div>
                <label className={styles.formLabel}>{tt("admin.fieldType", "Where it is played")}</label>
                <select className={styles.formInput} value={form.tournament_type} onChange={e => set('tournament_type', e.target.value)}>
                  <option value="online">{tt("admin.typeOnline", "Online")}</option>
                  <option value="physical">{tt("admin.typePhysical", "In person")}</option>
                  <option value="hybrid">{tt("admin.typeHybrid", "Both")}</option>
                </select>
              </div>
            </div>

            <div className={styles.formRow}>
              <label className={styles.formLabel}>{tt("admin.fieldVirtualLink", "Link for people playing online")}</label>
              <input className={styles.formInput} value={form.virtual_link} onChange={e => set('virtual_link', e.target.value)} />
            </div>

            {/* The money. Uneditable until now, so an organiser who set the
                entry fee wrong had to be told to cancel and start again. */}
            <div className={styles.formRow2}>
              <div>
                <label className={styles.formLabel}>{tt("admin.fieldEntryFee", "Entry")}</label>
                <select className={styles.formInput} value={form.entry_fee} onChange={e => set('entry_fee', e.target.value)}>
                  <option value="Free">{tt("admin.entryFree", "Free")}</option>
                  <option value="Paid">{tt("admin.entryPaid", "Paid")}</option>
                </select>
              </div>
              <div>
                <label className={styles.formLabel}>{tt("admin.fieldEntryPrice", "Entry fee, in VENT COINS")}</label>
                <input className={styles.formInput} type="number" min="0" step="1"
                       value={form.entry_fee_price}
                       onChange={e => set('entry_fee_price', e.target.value)}
                       disabled={form.entry_fee !== 'Paid'} />
              </div>
            </div>

            <div className={styles.formRow2}>
              <div>
                <label className={styles.formLabel}>{tt("admin.fieldPrizeType", "Prize")}</label>
                <select className={styles.formInput} value={form.prize_type} onChange={e => set('prize_type', e.target.value)}>
                  <option value="no_prize">{tt("admin.prizeNone", "No prize")}</option>
                  <option value="distributed">{tt("admin.prizeDistributed", "Split across places")}</option>
                  <option value="winner_takes_all">{tt("admin.prizeWinnerTakesAll", "Winner takes all")}</option>
                </select>
              </div>
              <div>
                <label className={styles.formLabel}>{tt("admin.fieldAccess", "Who enters")}</label>
                <select className={styles.formInput} value={form.tournament_access} onChange={e => set('tournament_access', e.target.value)}>
                  <option value="individual">{tt("admin.accessIndividual", "Individuals")}</option>
                  <option value="team">{tt("admin.accessTeam", "Teams")}</option>
                  <option value="team_and_individual">{tt("admin.accessBoth", "Either")}</option>
                </select>
              </div>
            </div>

            {/* The size. Changing a cap below what is already registered is the
                organiser's call to make and ours to record, not ours to
                prevent - the registration path refuses the next entrant, and
                nobody already in is thrown out. */}
            <div className={styles.formRow2}>
              <div>
                <label className={styles.formLabel}>{tt("admin.fieldTeamSize", "Players a side")}</label>
                <input className={styles.formInput} type="number" min="1" step="1"
                       value={form.team_size} onChange={e => set('team_size', e.target.value)} />
              </div>
              <div>
                <label className={styles.formLabel}>{tt("admin.fieldGameMode", "Game mode")}</label>
                <input className={styles.formInput} value={form.game_mode}
                       onChange={e => set('game_mode', e.target.value)} />
              </div>
            </div>

            <div className={styles.formRow2}>
              <div>
                <label className={styles.formLabel}>{tt("admin.fieldMinTeams", "Fewest entrants")}</label>
                <input className={styles.formInput} type="number" min="2" step="1"
                       value={form.min_number_of_teams}
                       onChange={e => set('min_number_of_teams', e.target.value)} />
              </div>
              <div>
                <label className={styles.formLabel}>{tt("admin.fieldMaxTeams", "Most entrants")}</label>
                <input className={styles.formInput} type="number" min="2" step="1"
                       value={form.max_number_of_teams}
                       onChange={onNumberTyped(v => set('max_number_of_teams', v))} />
              </div>
            </div>
          </>}

        {/* The rules an admin may need to correct: the points, the placement
            table and the ORDER of the tie-breakers. The organiser's own editor,
            the same component, so the two cannot show different things. An
            admin can still change these after results, which the organiser
            cannot, and the change is recorded. */}
        {form && !loadError && <div className={styles.rulesBlock}>
            <RulesEditor
              tournamentId={tournament.id}
              token={adminToken()}
              canEdit
            />
          </div>}

        <div className={styles.modalBtns}>
          <button className={`${shared.actBtn}`} onClick={onCancel}>{tt("ui.cancel.77df", "Cancel")}</button>
          <button className={`${shared.actBtn} ${shared.actView}`} onClick={submit} disabled={loading || !form || loadError}>
            {loading ? tt("ui.saving", "Saving…") : tt("ui.save", "Save")}
          </button>
        </div>
      </div>
    </div>;
}
function OverrideScoreModal({
  tournament,
  onCancel,
  onSubmit,
  loading
}) {
  const tx = useTx();
  const tt = useT();

  // The list of real matches, named. Typing an id read off another tab is how
  // an override lands on the wrong game, and the wrong game is somebody's
  // result that they played and won.
  const [matches, setMatches] = useState(null);
  const [fixtures, setFixtures] = useState([]);
  const [loadError, setLoadError] = useState('');
  const [chosen, setChosen] = useState(null);

  const [scoreP1, setScoreP1] = useState(0);
  const [scoreP2, setScoreP2] = useState(0);
  const [winnerRegId, setWinnerRegId] = useState('');
  const [penP1, setPenP1] = useState('');
  const [penP2, setPenP2] = useState('');
  const [reason, setReason] = useState('');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const token = adminToken();
        const res = await fetch(
          `${process.env.NEXT_PUBLIC_API_URL}/auth/admin/tournaments/${tournament.id}/matches/`,
          { headers: { Authorization: `Bearer ${token}` } });
        const body = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (res.ok && body.status === 'success') {
          setMatches(body.data.matches || []);
          setFixtures(body.data.fixtures || []);
        } else {
          setMatches([]);
          setLoadError(apiMessage(tt, body, 'api.matchesLoadFailed',
            'Could not load the matches for this tournament.'));
        }
      } catch {
        if (!cancelled) {
          setMatches([]);
          setLoadError(tt('api.NETWORK_UNREACHABLE',
            'Could not reach the server. Check the connection and try again.'));
        }
      }
    })();
    return () => { cancelled = true; };
  }, [tournament.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Choosing a match brings its current score with it, so an override that only
  // means to correct one number does not silently zero the other.
  const choose = m => {
    setChosen(m);
    setScoreP1(m.score_1 ?? 0);
    setScoreP2(m.score_2 ?? 0);
    setWinnerRegId(m.winner_registration_id ? String(m.winner_registration_id) : '');
    setPenP1('');
    setPenP2('');
  };

  const playable = (matches || []).filter(m => m.side_1 && m.side_2);
  // The result decides the winner, as it does at every other door: a higher
  // score wins, a level table match is a draw, a level knockout goes to
  // penalties. The old modal only knew "who won", so it could record neither
  // a group draw nor a shoot-out (second bracket walk, 28 September 2026).
  const level = chosen && Number(scoreP1) === Number(scoreP2);
  const drawOk = Boolean(level && chosen?.draw_allowed);
  const needsPens = Boolean(level && chosen && !chosen.draw_allowed);
  const pensOk = needsPens && penP1 !== '' && penP2 !== '' && Number(penP1) !== Number(penP2);
  const decidedWinner = !chosen ? null
    : !level ? (Number(scoreP1) > Number(scoreP2) ? chosen.side_1 : chosen.side_2)
    : pensOk ? (Number(penP1) > Number(penP2) ? chosen.side_1 : chosen.side_2)
    : null;
  const canSubmit = Boolean(chosen && (!level || drawOk || pensOk));
  // Which stage and group, so two "Round 1, match 1" rows can be told apart.
  const whereOf = m => [
    stageName(tt, m.stage_label),
    m.group_number ? tt('bracket.groupN', 'Group {g}').replace('{g}', String.fromCharCode(64 + Number(m.group_number))) : null,
    m.bracket_side === 'losers' ? tt('bracket.losersBracket', 'Losers bracket')
      : m.bracket_side === 'grand_final' ? tt('bracket.grandFinal', 'Grand final') : null,
    tt('admin.roundMatch', 'Round {r}, match {m}').replace('{r}', m.round).replace('{m}', m.match_number),
  ].filter(Boolean).join(' · ');

  return <div className={styles.modalOverlay} onPointerDown={markScrimDown} data-scrim="" onClick={(e) => isScrimClick(e) && onCancel(e)}>
      <div className={styles.modal} onClick={e => e.stopPropagation()}>
        <p className={styles.modalTitle}>{tt("ui.override.match.score.4b28", "Override Match Score")}</p>
        <p className={styles.modalSub}>
          {tt("admin.overrideSub", "Pick the match, then set the result. The change is recorded in the audit log with your reason.")}
        </p>

        {matches === null ? <p className={styles.modalSub}>{tt("ui.loading", "Loading…")}</p>
          : loadError ? <p className={styles.modalSub}>{loadError}</p>
          : playable.length === 0 ? <p className={styles.modalSub}>
              {tt("admin.noMatchesYet", "This tournament has no playable matches yet. A bracket has to be generated before a result can be corrected.")}
            </p>
          : <>
            <div className={styles.matchPicker}>
              {playable.map(m => <button
                  key={m.id}
                  type="button"
                  className={`${styles.matchRow} ${chosen?.id === m.id ? styles.matchRowOn : ''}`}
                  onClick={() => choose(m)}>
                  <span className={styles.matchRound}>{whereOf(m)}</span>
                  <span className={styles.matchSides}>
                    {m.side_1?.name} <span className={styles.matchVs}>{tt("admin.versus", "v")}</span> {m.side_2?.name}
                  </span>
                  <span className={styles.matchScore}>
                    {m.status === 'completed' ? `${m.score_1} - ${m.score_2}` : tt("admin.notPlayed", "not played")}
                  </span>
                </button>)}
            </div>

            {chosen && <>
              <div className={styles.formRow2}>
                <div>
                  <label className={styles.formLabel}>{chosen.side_1?.name}</label>
                  <input type="number" className={styles.formInput} value={scoreP1}
                         onChange={e => setScoreP1(parseInt(e.target.value || '0', 10))} />
                </div>
                <div>
                  <label className={styles.formLabel}>{chosen.side_2?.name}</label>
                  <input type="number" className={styles.formInput} value={scoreP2}
                         onChange={e => setScoreP2(parseInt(e.target.value || '0', 10))} />
                </div>
              </div>

              {needsPens && <div className={styles.formRow2}>
                <div>
                  <label className={styles.formLabel}>{tt('match.pensFor', 'Penalties, {name}').replace('{name}', chosen.side_1?.name || '')}</label>
                  <input type="number" min="0" className={styles.formInput} value={penP1}
                         onChange={e => setPenP1(e.target.value === '' ? '' : parseInt(e.target.value, 10))} />
                </div>
                <div>
                  <label className={styles.formLabel}>{tt('match.pensFor', 'Penalties, {name}').replace('{name}', chosen.side_2?.name || '')}</label>
                  <input type="number" min="0" className={styles.formInput} value={penP2}
                         onChange={e => setPenP2(e.target.value === '' ? '' : parseInt(e.target.value, 10))} />
                </div>
              </div>}
              <p className={styles.modalSub}>
                {drawOk ? tt('admin.overrideDraw', 'A draw. Both sides take the draw points.')
                  : needsPens && !pensOk ? tt('admin.overrideNeedsPens', 'Level in a knockout, so it needs the penalty shoot-out.')
                  : decidedWinner ? tt('admin.overrideWinner', 'Winner: {name}').replace('{name}', decidedWinner.name) : null}
              </p>
            </>}
          </>}

        {fixtures.length > 0 && <p className={styles.modalSub}>
            {tt("admin.aggregateNote", "This tournament also has {n} aggregate fixtures. Those decide a tie on total goals, so they are corrected from the tie itself rather than here.").replace('{n}', fixtures.length)}
          </p>}

        <div className={styles.formRow}>
          <label className={styles.formLabel}>{tt("ui.reason.f219", "Reason")}</label>
          <textarea className={styles.formInput} rows={3} value={reason} onChange={e => setReason(e.target.value)} placeholder={tt("ui.reason.override.logged.audit.eaa9", "Reason for the override (logged in audit)")} />
        </div>

        <div className={styles.modalBtns}>
          <button className={`${shared.actBtn} ${shared.actView}`} onClick={onCancel}>{tt("ui.cancel.77df", "Cancel")}</button>
          <button className={`${shared.actBtn} ${shared.actApprove}`} onClick={() => onSubmit({
          match_id: chosen?.id,
          score_p1: scoreP1,
          score_p2: scoreP2,
          winner_registration_id: decidedWinner ? decidedWinner.registration_id : null,
          ...(needsPens ? { penalties_p1: penP1, penalties_p2: penP2 } : {}),
          side_1: chosen?.side_1?.name,
          side_2: chosen?.side_2?.name,
          reason
        })} disabled={loading || !canSubmit}>
            {loading ? tx("Saving…") : tx("Apply Override")}
          </button>
        </div>
      </div>
    </div>;
}
function DisqualifyModal({
  tournament,
  onCancel,
  onSubmit,
  loading
}) {
  const tx = useTx();
  const tt = useT();

  // The registered participants, by name. The old form asked for a team name as
  // free text with "e.g. Crimson Wolves" as the hint - type it and hope it
  // matches, and if it does not, nothing happens and nobody is told why.
  const [participants, setParticipants] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [chosen, setChosen] = useState(null);
  const [reason, setReason] = useState('');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const token = adminToken();
        const res = await fetch(
          `${process.env.NEXT_PUBLIC_API_URL}/auth/admin/tournaments/${tournament.id}/matches/`,
          { headers: { Authorization: `Bearer ${token}` } });
        const body = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (res.ok && body.status === 'success') {
          setParticipants(body.data.participants || []);
        } else {
          setParticipants([]);
          setLoadError(apiMessage(tt, body, 'api.participantsLoadFailed',
            'Could not load who is registered for this tournament.'));
        }
      } catch {
        if (!cancelled) {
          setParticipants([]);
          setLoadError(tt('api.NETWORK_UNREACHABLE',
            'Could not reach the server. Check the connection and try again.'));
        }
      }
    })();
    return () => { cancelled = true; };
  }, [tournament.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const live = (participants || []).filter(p => !ENTRY_ENDED.includes(p.status));

  return <div className={styles.modalOverlay} onPointerDown={markScrimDown} data-scrim="" onClick={(e) => isScrimClick(e) && onCancel(e)}>
      <div className={styles.modal} onClick={e => e.stopPropagation()}>
        <p className={styles.modalTitle}>{tt("admin.dqTitle", "Disqualify")}</p>
        <p className={styles.modalSub}>
          {tt("admin.dqSub", "Pick who is being disqualified. Matches they have already played stand; matches still to come are forfeited to their opponents.")}
        </p>

        {participants === null ? <p className={styles.modalSub}>{tt("ui.loading", "Loading…")}</p>
          : loadError ? <p className={styles.modalSub}>{loadError}</p>
          : live.length === 0 ? <p className={styles.modalSub}>
              {tt("admin.dqNobody", "Nobody is registered for this tournament yet.")}
            </p>
          : <div className={styles.matchPicker}>
              {live.map(p => <button
                  key={p.registration_id}
                  type="button"
                  className={`${styles.matchRow} ${chosen?.registration_id === p.registration_id ? styles.matchRowOn : ''}`}
                  onClick={() => setChosen(p)}>
                  <span className={styles.matchSides}>{p.name}</span>
                  <span className={styles.matchScore}>
                    {p.live_matches
                      ? plural(tt, p.live_matches, 'admin.dqWillForfeitOne', '{n} match will be forfeited',
                          'admin.dqWillForfeit', '{n} matches will be forfeited')
                      : tt("admin.dqNoMatches", "no matches to come")}
                  </span>
                </button>)}
            </div>}

        <div className={styles.formRow}>
          <label className={styles.formLabel}>{tt("ui.reason.f219", "Reason")}</label>
          <textarea className={styles.formInput} rows={3} value={reason}
                    onChange={e => setReason(e.target.value)}
                    placeholder={tt("ui.reason.disqualification.2336", "Reason for disqualification")} />
        </div>

        <div className={styles.modalBtns}>
          <button className={`${shared.actBtn} ${shared.actView}`} onClick={onCancel}>{tt("ui.cancel.77df", "Cancel")}</button>
          <button className={`${shared.actBtn} ${shared.actReject}`} onClick={() => onSubmit({
          registration_id: chosen?.registration_id,
          reason
        })} disabled={loading || !chosen}>
            {loading ? tx("Saving…") : tx("Disqualify")}
          </button>
        </div>
      </div>
    </div>;
}
export default function AdminTournamentsPage() {
  return <AdminToastProvider>
      <TournamentsInner />
    </AdminToastProvider>;
}