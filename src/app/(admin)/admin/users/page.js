'use client';

import { useVerification } from '@/lib/platformModules';
import { apiMessage } from '@/lib/apiMessage';
import { useAutoRefresh } from '@/lib/useLiveData';
import { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import AdminNav from '@/components/admin/AdminNav';
import AdminHeader from '@/components/admin/AdminHeader';
import { useAdminAuth } from '@/components/admin/useAdminAuth';
import { AdminToastProvider, useAdminToast } from '@/components/admin/AdminToast';
import shared from '@/components/admin/admin.module.css';
import styles from './users.module.css';
import { useT } from '@/i18n/LanguageProvider';
import { useTx } from '@/i18n/LanguageProvider';
import DateField from '@/components/date-field/DateField';
import { formatDate, formatNumber } from '@/lib/datetime';
import Avatar from '@/components/avatar/Avatar';
import { mediaUrl } from '@/lib/mediaUrl';
import { adminToken } from '@/lib/adminToken'
import { COUNTRIES } from '@/constants/countries';
import PagerArrow from '@/components/pager-arrow/PagerArrow';
import { markScrimDown, isScrimClick } from '@/lib/scrim';
import RowMenu from '@/components/admin/RowMenu';
const PAGE_SIZE = 20;
// The one country list, alphabetical (inbox 443). The filter had eight of its
// own, in no order, and could not find a member from anywhere else.
const STATUSES = [{
  value: '',
  label: 'All Statuses'
}, {
  value: 'active',
  label: 'Active'
}, {
  value: 'banned',
  label: 'Banned'
}, {
  value: 'suspended',
  label: 'Suspended'
}, {
  value: 'kyc_pending',
  label: 'KYC Pending',
  needs: 'verification'
}, {
  // Not a status of the account, but the question somebody actually opens
  // this page to ask: who has premium, and did we mean to give it to them.
  // The endpoint has answered it since the control shipped; without this
  // option nothing could ask.
  value: 'premium',
  label: 'Premium'
}, {
  // Everybody who pressed "I want premium" while there was no price set. The
  // list is the answer to the question the refusal used to send people to a
  // member of staff with.
  value: 'wants_premium',
  label: 'Wants premium'
}];
function statusBadgeClass(s) {
  if (s === 'active') return shared.sActive;
  if (s === 'banned') return shared.sBanned;
  if (s === 'suspended') return shared.sSuspended;
  if (s === 'kyc_pending') return shared.sKyc;
  return shared.sDraft;
}
function UsersInner() {
  const tx = useTx();
  const tt = useT();
  const verification = useVerification();
  const {
    admin,
    loading: authLoading,
    logout
  } = useAdminAuth();
  const toast = useAdminToast();
  const [users, setUsers] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [countryFilter, setCountryFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sortBy, setSortBy] = useState('-date_joined');
  const [dataLoading, setDataLoading] = useState(true);
  const [error, setError] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [selected, setSelected] = useState(new Set());
  const [bulkLoading, setBulkLoading] = useState(false);
  const fetchUsers = useCallback(async ({ quiet = false } = {}) => {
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
      if (countryFilter) params.set('country', countryFilter);
      if (dateFrom) params.set('date_from', dateFrom);
      if (dateTo) params.set('date_to', dateTo);
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/auth/admin/users/?${params}`, {
        headers: {
          Authorization: `Bearer ${token}`
        }
      });
      const data = await res.json();
      if (data.status === 'success') {
        let list = data.data?.results || [];
        // Client-side date filter (the mock layer doesn't enforce this)
        if (dateFrom) list = list.filter(u => new Date(u.date_joined) >= new Date(dateFrom));
        if (dateTo) list = list.filter(u => new Date(u.date_joined) <= new Date(dateTo + 'T23:59:59'));
        setUsers(list);
        setTotal(data.data?.count ?? list.length);
      } else {
        setError(apiMessage(tt, data, "api.failedToLoadUsers", "Failed to load users."));
      }
    } catch {
      setError(tt("msg.connectionError", "Connection error."));
    } finally {
      setDataLoading(false);
    }
  }, [page, search, statusFilter, countryFilter, dateFrom, dateTo, sortBy]);

  // Keeps itself current. One line, because fetchUsers already exists and the
  // loop lives in useAutoRefresh. `quiet` is what stops a refresh flashing
  // the loading state over content somebody is reading.
  useAutoRefresh(() => fetchUsers({ quiet: true }));
  useEffect(() => {
    if (!authLoading && admin) fetchUsers();
  }, [authLoading, admin, fetchUsers]);
  useEffect(() => {
    setPage(1);
  }, [search, statusFilter, countryFilter, dateFrom, dateTo, sortBy]);
  // Who is about to be banned, and why. Null when the dialog is closed.
  const [banTarget, setBanTarget] = useState(null);
  const [banReason, setBanReason] = useState('');

  async function actOnUser(userId, action, reason) {
    const token = adminToken();
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/auth/admin/users/${userId}/ban/`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          ban: action === 'ban',
          reason: reason || ''
        })
      });
      const data = await res.json();
      if (data.status === 'success') {
        toast.push(action === 'ban'
          ? tt('admin.userBanned', 'User banned.')
          : tt('admin.userUnbanned', 'User unbanned.'), 'success');
        fetchUsers();
      } else {
        toast.push(apiMessage(tt, data, "api.actionFailed", "Action failed."), 'error');
      }
    } catch {
      toast.push(tt("msg.connectionError", "Connection error."), 'error');
    }
  }
  async function applyBulkAction(action) {
    if (selected.size === 0) {
      toast.push(tt("msg.selectAtLeastOneUser", "Select at least one user first."), 'warn');
      return;
    }
    const token = adminToken();
    setBulkLoading(true);
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/auth/admin/users/bulk/`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          action,
          ids: [...selected]
        })
      });
      const data = await res.json();
      if (data.status === 'success') {
        toast.push((action === 'ban' ? tt('admin.bulkBanned', 'Banned {n} users.') : tt('admin.bulkUnbanned', 'Unbanned {n} users.')).replace('{n}', data.data.count), 'success');
        setSelected(new Set());
        fetchUsers();
      } else {
        toast.push(apiMessage(tt, data, "api.bulkActionFailed", "Bulk action failed."), 'error');
      }
    } catch {
      toast.push(tt("msg.connectionError", "Connection error."), 'error');
    } finally {
      setBulkLoading(false);
    }
  }
  const totalPages = Math.ceil(total / PAGE_SIZE) || 1;
  const allSelected = users.length > 0 && users.every(u => selected.has(u.id));
  function toggleSelectAll() {
    if (allSelected) setSelected(new Set());else setSelected(new Set(users.map(u => u.id)));
  }
  function toggleSelect(id) {
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);else next.add(id);
      return next;
    });
  }
  if (authLoading) return null;
  return <div className={shared.pageContainer}>
      <div className={`${shared.sidebarOverlay} ${sidebarOpen ? shared.open : ''}`} onPointerDown={markScrimDown} data-scrim="" onClick={(e) => isScrimClick(e) && (setSidebarOpen(false))} />
      <AdminNav admin={admin} onLogout={logout} sidebarOpen={sidebarOpen} badges={{}} />
      <div className={shared.mainContainer}>
        <AdminHeader admin={admin} onLogout={logout} onMenuOpen={() => setSidebarOpen(true)} searchValue={search} onSearch={setSearch} />
        <main className={shared.contentArea}>
          <div className={shared.pageHeader}>
            <div>
              <h1 className={shared.pageTitle}>{tt("ui.users.57f2", "Users")}</h1>
              <p className={shared.pageSubtitle}>{tt("ui.manage.registered.platform.users.82a1", "Manage registered platform users.")}</p>
            </div>
          </div>

          {error && <p className={shared.errorText}>{error}</p>}

          <div className={shared.card}>
            {/* Filters */}
            <div className={shared.filtersRow}>
              <select className={shared.filterSelect} value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
                {STATUSES.filter(s => s.needs !== 'verification' || verification).map(s => <option key={s.value} value={s.value}>{tx(s.label)}</option>)}
              </select>
              <select className={shared.filterSelect} value={countryFilter} onChange={e => setCountryFilter(e.target.value)}>
                <option value="">{tt("ui.all.countries.0b31", "All Countries")}</option>
                {COUNTRIES.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
              <DateField value={dateFrom} onChange={e => setDateFrom(e.target.value)} ariaLabel={tt("ui.joined.from.d813", "Joined from")} className={shared.filterSelect} />
              <DateField value={dateTo} onChange={e => setDateTo(e.target.value)} ariaLabel={tt("ui.joined.0aeb", "Joined to")} className={shared.filterSelect} />
              <select className={shared.filterSelect} value={sortBy} onChange={e => setSortBy(e.target.value)}>
                <option value="-date_joined">{tt("ui.newest.first.a40b", "Newest First")}</option>
                <option value="date_joined">{tt("ui.oldest.first.06dc", "Oldest First")}</option>
                <option value="username">{tt("ui.username.z.fd1c", "Username A-Z")}</option>
                <option value="-wallet_vc">{tt("ui.wallet.high.low.7287", "Wallet (High-Low)")}</option>
              </select>
              <span className={shared.resultsCount}>{(total === 1 ? tt('admin.countUsersOne', '{n} user') : tt('admin.countUsersMany', '{n} users')).replace('{n}', formatNumber(total))}</span>
            </div>

            {/* Bulk action bar */}
            {selected.size > 0 && <div className={styles.bulkBar}>
                <span className={styles.bulkCount}>{selected.size} {tt("ui.selected.835f", "selected")}</span>
                <button className={`${shared.actBtn} ${shared.actBan}`} onClick={() => applyBulkAction('ban')} disabled={bulkLoading}>
                  {tt("ui.ban.bfa1", "Ban")}
                </button>
                <button className={`${shared.actBtn} ${shared.actApprove}`} onClick={() => applyBulkAction('unban')} disabled={bulkLoading}>
                  {tt("ui.unban.d267", "Unban")}
                </button>
                <button className={`${shared.actBtn} ${shared.actView}`} onClick={() => setSelected(new Set())}>
                  {tt("ui.clear.719e", "Clear")}
                </button>
              </div>}

            {/* Table */}
            {dataLoading ? <p className={shared.stateText}>{tt("ui.loading.33ce", "Loading…")}</p> : users.length === 0 ? <p className={shared.stateText}>{tt("ui.no.users.found.e611", "No users found.")}</p> : <div className={shared.tableWrap}>
                <table className={shared.table}>
                  <thead>
                    <tr>
                      <th style={{
                    width: 36
                  }}>
                        <input type="checkbox" checked={allSelected} onChange={toggleSelectAll} className="ventCheck" aria-label={tt("ui.select.all.913a", "Select all")} />
                      </th>
                      <th>{tt("ui.user.9f8a", "User")}</th>
                      <th className={shared.hideMobile}>{tt("ui.email.84ad", "Email")}</th>
                      <th className={shared.hideMobile}>{tt("ui.country.d523", "Country")}</th>
                      <th>{tt("ui.status.bae7", "Status")}</th>
                      <th className={shared.hideMobile}>{tt("ui.wallet.vc.221b", "Wallet VC")}</th>
                      <th className={shared.hideMobile}>{tt("ui.joined.43a1", "Joined")}</th>
                      <th>{tt("ui.actions.c3cd", "Actions")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {users.map(u => <tr key={u.id}>
                        <td>
                          <input type="checkbox" checked={selected.has(u.id)} onChange={() => toggleSelect(u.id)} className="ventCheck" aria-label={`Select ${u.username}`} />
                        </td>
                        <td>
                          <Link href={`/admin/users/${encodeURIComponent(u.username)}`} className={styles.userLink}>
                            <div className={shared.userCell}>
                              <div className={shared.userAvatar}>
                                <Avatar src={mediaUrl(u.avatar)} name={u.username} size={36} />
                              </div>
                              <div>
                                <span className={styles.userName}>{u.username}</span>
                                <span className={styles.userId}>#{String(u.id).slice(-4)}</span>
                              </div>
                            </div>
                          </Link>
                        </td>
                        <td className={shared.hideMobile}>{u.email}</td>
                        <td className={shared.hideMobile}>{u.country}</td>
                        <td>
                          <span className={`${shared.badge} ${statusBadgeClass(u.status)}`}>
                            {u.status?.replace('_', ' ')}
                          </span>
                          {/* Premium is a second fact about the same account
                              rather than a status, so it sits beside the badge
                              instead of replacing it. On the row as well as on
                              the detail page: a field that lands on one of the
                              two is the same bug in slower motion. */}
                          {u.is_premium && <span className={`${shared.badge} ${shared.sApproved}`}>
                              {tt('adminUser.premium', 'Premium')}
                            </span>}
                          {!u.is_premium && u.wants_premium && <span className={`${shared.badge} ${shared.sPending}`}
                                title={u.wants_premium.surface || ''}>
                              {tt('adminUser.wantsPremium', 'Wants premium')}
                              {u.wants_premium.times > 1 ? ` ${u.wants_premium.times}` : ''}
                            </span>}
                        </td>
                        <td className={shared.hideMobile}>
                          {u.wallet_vc ? Number(u.wallet_vc).toLocaleString() : '0'}
                        </td>
                        <td className={shared.hideMobile}>
                          {u.date_joined ? formatDate(u.date_joined) : '-'}
                        </td>
                        <td>
                          <div className={shared.actGroup}>
                            <Link href={`/admin/users/${encodeURIComponent(u.username)}`} className={`${shared.actBtn} ${shared.actView} ${styles.rowAction}`}>
                              {tt('admin.openUser', 'Open user')}
                            </Link>
                            {/* Ban behind a menu, last (Apple review S12). */}
                            <RowMenu>
                              {u.status === 'banned' ? <button type="button" role="menuitem" onClick={() => actOnUser(u.id, 'unban')}>
                                  {tt("ui.unban.d267", "Unban")}
                                </button> : <button type="button" role="menuitem" data-danger="" onClick={() => setBanTarget(u)}>
                                  {tt("ui.ban.bfa1", "Ban")}
                                </button>}
                            </RowMenu>
                          </div>
                        </td>
                      </tr>)}
                  </tbody>
                </table>
              </div>}

            {/* Pagination */}
            {totalPages > 1 && <div className={shared.pagination}>
                <span className={shared.paginationInfo}>{tt("ui.page.fb06", "Page")} {page} of {totalPages}</span>
                <div className={shared.paginationBtns}>
                  <button className={shared.pageBtn} onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1}><PagerArrow dir="prev" /></button>
                  {Array.from({
                length: Math.min(5, totalPages)
              }, (_, i) => {
                const p = Math.max(1, Math.min(page - 2, totalPages - 4)) + i;
                return <button key={p} className={`${shared.pageBtn} ${p === page ? shared.pageBtnActive : ''}`} onClick={() => setPage(p)}>
                        {p}
                      </button>;
              })}
                  <button className={shared.pageBtn} onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page === totalPages}><PagerArrow dir="next" /></button>
                </div>
              </div>}
          </div>
        </main>
      </div>

      {banTarget && <div className={shared.modalOverlay} onPointerDown={markScrimDown} data-scrim="" onClick={(e) => isScrimClick(e) && (setBanTarget(null))}>
          <div className={shared.modal} onClick={e => e.stopPropagation()}>
            <p className={shared.modalTitle}>{tt('admin.banTitle', 'Ban this account?')}</p>
            <p className={shared.modalSub}>
              {tt('admin.banSub', 'They lose access immediately. The reason is written to the audit log.')}
            </p>
            <p className={shared.modalSub}><strong>{banTarget.username}</strong></p>
            <input
              type="text"
              className={shared.modalInput}
              placeholder={tt('admin.banReasonPlaceholder', 'Why? For example: repeated no-shows')}
              value={banReason}
              onChange={e => setBanReason(e.target.value)}
              maxLength={120}
            />
            <div className={shared.modalActions}>
              <button className={`${shared.actBtn} ${shared.actView}`} onClick={() => { setBanTarget(null); setBanReason(''); }}>
                {tt('admin.cancel', 'Cancel')}
              </button>
              <button
                className={`${shared.actBtn} ${shared.actBan}`}
                disabled={!banReason.trim()}
                onClick={() => {
                  actOnUser(banTarget.id, 'ban', banReason.trim());
                  setBanTarget(null);
                  setBanReason('');
                }}
              >
                {tt('admin.banConfirm', 'Ban account')}
              </button>
            </div>
          </div>
        </div>}
    </div>;
}
export default function AdminUsersPage() {
  return <AdminToastProvider>
      <UsersInner />
    </AdminToastProvider>;
}