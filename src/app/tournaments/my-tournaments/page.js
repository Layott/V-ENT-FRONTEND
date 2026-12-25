'use client';

import { appLocale } from '@/lib/appLocale';
import { apiMessage } from '@/lib/apiMessage';
import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useSession } from 'next-auth/react';
import { LuPlus, LuSettings, LuRadio, LuTrophy, LuCalendar, LuUsers, LuPencil, LuTriangleAlert, LuTrash2, LuEye, LuX, LuRotateCw, LuPlay } from 'react-icons/lu';
import { useRouter } from 'next/navigation';
import Header from '@/components/header/Header';
import MobileHeader from '@/components/mobile-header/MobileHeader';
import Sidebar from '@/components/sidebar/Sidebar';
import BottomMenu from '@/components/bottom-menu/BottomMenu';
import DeleteControl from '@/components/delete-control/DeleteControl';
import RowMenu from '@/components/admin/RowMenu';
import { ventFetch, API, tokenFrom, toTournamentArray, tournamentStatus, ApiError } from '@/components/tournament-lib/tournamentApi';
import { bannerStyle } from '@/lib/mediaUrl';
import { draftNeedsLine } from '@/lib/draftNeeds';
import styles from './my-tournaments.module.css';
import { useT } from '@/i18n/LanguageProvider';
import { tournamentStatusLabel } from '@/lib/tournamentStatus';
import WaitingReviews from '@/components/reviews/WaitingReviews';
import { useTx } from '@/i18n/LanguageProvider';
import { slotsText } from '@/lib/slots';
import { plural } from '@/lib/plural';
import { prizeText } from '@/lib/prize';
import BackLink from '@/components/back-link/BackLink';
import ResumeCard from '@/components/registration-draft/ResumeCard';
import { useMyDrafts } from '@/lib/registrationDraft';
import BlueprintsPanel from '@/components/blueprints/BlueprintsPanel';
const TABS = [{
  id: 'active',
  label: 'Active'
}, {
  id: 'drafts',
  label: 'Drafts'
}, {
  id: 'completed',
  label: 'Finished'
}, {
  // Tournaments that make their next edition by themselves (P7).
  id: 'blueprints',
  label: 'Templates',
  key: 'blueprint.tab'
}];

// Status values are tolerant of both the mock shape (`upcoming` / `in_progress`
// / `completed`) and the real M1 contract (`registration_open` / `published` /
// `ongoing` / `live` / `completed`).
// `registration_closed` belongs here: entries have shut but the tournament is
// still yours to run, and it was in no bucket at all.
const ACTIVE_STATUSES = ['upcoming', 'registration_open', 'registration_closed', 'published', 'ongoing', 'live', 'in_progress'];

// Statuses with no tab ON PURPOSE, so the omission is a decision somebody
// wrote down rather than one they forgot. Drafts have their own tab, fed by a
// different endpoint.
const DELIBERATELY_HIDDEN = ['draft'];
// A tournament that is over, however it ended.
//
// `cancelled` was in NEITHER list, so a cancelled tournament belonged to no
// tab and vanished from the page that exists to list everything you organise.
// The CEO had three tournaments and all three were cancelled; My Tournaments
// showed Active 0, Drafts 0, Completed 0 and an empty state, as though he had
// never made anything. Nothing was lost - the rows were all there - and the
// page simply had nowhere to put them.
//
// Cancelled sits here rather than in a fourth tab: it is finished, the badge
// on the row already says which kind of finished, and an organiser looking for
// something they cancelled looks under the things that are over.
const COMPLETED_STATUSES = ['completed', 'cancelled'];
const STATUS_BADGE_CLASS = {
  upcoming: 'status_upcoming',
  registration_open: 'status_upcoming',
  published: 'status_upcoming',
  ongoing: 'status_in_progress',
  live: 'status_in_progress',
  in_progress: 'status_in_progress',
  completed: 'status_completed'
};
const formatDate = d => d ? new Date(d).toLocaleDateString(appLocale(), {
  day: 'numeric',
  month: 'short',
  year: 'numeric'
}) : '-';
const draftTitle = d => d?.title || d?.name || d?.tournament_title || 'Untitled draft';
const MyTournaments = () => {
  const tx = useTx();
  const tt = useT();
  const {
    data: session
  } = useSession();
  const token = tokenFrom(session);
  // Registrations this person left part done, as an entrant (inbox 436).
  const { drafts: unfinished, forget: forgetUnfinished } = useMyDrafts(token);
  const [tab, setTab] = useState('active');
  // Linked from the console's Run it again: ?tab=blueprints opens that tab.
  // Read after mount, so the page renders the same on the server and here.
  useEffect(() => {
    try {
      if (new URLSearchParams(window.location.search).get('tab') === 'blueprints') setTab('blueprints');
    } catch {
      // No window (never on this page), or an address it cannot read: Active.
    }
  }, []);
  const [tournaments, setTournaments] = useState([]);
  const [drafts, setDrafts] = useState([]);
  // Tournaments this person helps run (inbox 684, 685): their own staff rows,
  // kept apart from the ones they organise. Best effort; the page's own list
  // is what drives loading and error.
  const [helping, setHelping] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [retryKey, setRetryKey] = useState(0);
  // Deleting a draft. `confirmId` is the row that has been asked and is waiting
  // for a second press: an inline question rather than window.confirm, which is
  // untranslatable, unstyled, and blocks the whole tab.
  const [confirmId, setConfirmId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [note, setNote] = useState('');
  const router = useRouter();
  // Duplicate (inbox 446): the copy is a new draft, opened straight away.
  const [copyingId, setCopyingId] = useState(null);
  // The row whose Delete question is open, opened from its row menu.
  const [askDelete, setAskDelete] = useState(null);
  const duplicate = async (t) => {
    const ref = t?.slug || t?.id;
    if (!ref || !token) return;
    setCopyingId(t?.id ?? ref);
    try {
      // The page's own helper: the same address base and the same refusals
      // as every other call here (a raw fetch to `${API}` posted to
      // "[object Object]/...", because API on this page is the endpoint map).
      const made = await ventFetch(`/tournament/${encodeURIComponent(ref)}/duplicate/`, { method: 'POST', token });
      router.push(`/tournaments/create-tournament?draft_id=${encodeURIComponent(made.slug)}`);
    } catch (err) {
      setNote(apiMessage(tt, err, 'dup.failed', 'Could not duplicate this tournament.'));
      setTimeout(() => setNote(''), 4000);
    } finally {
      setCopyingId(null);
    }
  };

  const deleteDraft = async (draft) => {
    if (deletingId) return;
    setDeletingId(draft.id);
    try {
      await ventFetch(API.TOURNAMENT.DELETE_DRAFT(draft.id), { method: 'DELETE', token });
      setDrafts((all) => all.filter((x) => x.id !== draft.id));
      setNote(tt('msg.draftDeleted', 'Draft deleted'));
      setTimeout(() => setNote(''), 2500);
    } catch (err) {
      setNote(apiMessage(tt, err, 'api.couldNotDeleteThisDraft', 'Could not delete this draft.'));
      setTimeout(() => setNote(''), 4000);
    } finally {
      setDeletingId(null);
      setConfirmId(null);
    }
  };

  // Primary data for this page - organizer's own tournaments. Drives the
  // loading/error state; the drafts fetch below is best-effort/secondary.
  useEffect(() => {
    let cancelled = false;
    // Organizer list is per-user - a tokenless call 400s on first paint.
    if (!token) return;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const data = await ventFetch(API.TOURNAMENT.ORGANIZER_LIST, {
          token
        });
        if (!cancelled) setTournaments(toTournamentArray(data));
      } catch (err) {
        if (!cancelled) setError(err instanceof ApiError ? err : new ApiError(apiMessage(tt, err, "api.failedToLoadYourTournaments", "Failed to load your tournaments.")));
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [token, retryKey]);
  useEffect(() => {
    let cancelled = false;
    if (!token) return;
    (async () => {
      try {
        const data = await ventFetch(API.TOURNAMENT.DRAFTS, {
          token
        });
        if (cancelled) return;
        const list = Array.isArray(data) ? data : data?.drafts || data?.tournaments || [];
        setDrafts(Array.isArray(list) ? list : []);
      } catch {
        if (!cancelled) setDrafts([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token, retryKey]);
  useEffect(() => {
    let cancelled = false;
    if (!token) return undefined;
    (async () => {
      try {
        const data = await ventFetch(API.TOURNAMENT.HELPING_LIST, { token });
        if (!cancelled) setHelping(toTournamentArray(data));
      } catch {
        if (!cancelled) setHelping([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token, retryKey]);
  const handleRetry = () => setRetryKey(k => k + 1);
  const filtered = useMemo(() => {
    if (tab === 'active') return tournaments.filter(t => ACTIVE_STATUSES.includes(tournamentStatus(t)));
    if (tab === 'completed') return tournaments.filter(t => COMPLETED_STATUSES.includes(tournamentStatus(t)));
    return [];
  }, [tab, tournaments]);
  // Drafts of an organisation this person runs tournaments for (inbox 645).
  // Their own drafts come from the drafts list, which the wizard resumes.
  const orgDrafts = useMemo(() => tournaments.filter(t => t?.role === 'org' && t?.is_draft), [tournaments]);
  const activeCount = useMemo(() => tournaments.filter(t => ACTIVE_STATUSES.includes(tournamentStatus(t))).length, [tournaments]);
  const completedCount = useMemo(() => tournaments.filter(t => COMPLETED_STATUSES.includes(tournamentStatus(t))).length, [tournaments]);
  return <div className={styles.pageContainer}>
      <Header />
      <MobileHeader />

      <main className={styles.mainContainer}>
        <Sidebar />

        <div className={styles.rightPaneContainer}>
          <div className={styles.pageHeader}>
            <div>
              <BackLink href="/tournaments" className={styles.backLink}>{tt("ui.all.tournaments.4a37", "All Tournaments")}</BackLink>
              <h1 className={styles.pageTitle}>{tt("ui.my.tournaments.3780", "My Tournaments")}</h1>
              <p className={styles.pageSub}>{tt("ui.tournaments.organize.b1ff", "Tournaments you organize.")}</p>
            </div>
            <Link href="/tournaments/create-tournament">
              <button className={`${styles.btn} redBTN`}><LuPlus /> {tt("ui.create.tournament.4440", "Create Tournament")}</button>
            </Link>
          </div>

          <WaitingReviews />

          {unfinished.length > 0 && <section className={styles.unfinished} aria-labelledby="unfinished-registrations">
              <h2 id="unfinished-registrations" className={styles.unfinishedTitle}>
                {tt('regDraft.unfinishedTitle', 'Registrations you have not finished')}
              </h2>
              {unfinished.map(d => <ResumeCard key={d.tournament.slug} draft={d} token={token} onGone={forgetUnfinished} />)}
            </section>}

          {/* What this person helps run, with the parts they hold. Each row
              opens the console, which shows a helper only their own tabs. */}
          {helping.length > 0 && <section className={styles.unfinished} aria-labelledby="helping-tournaments">
              <h2 id="helping-tournaments" className={styles.unfinishedTitle}>
                {tt('helping.title', 'Tournaments you help run')}
              </h2>
              <div className={styles.tournamentList}>
                {helping.map((t, i) => {
                  const ref = t?.slug || t?.id || '';
                  const name = t?.name || t?.title || tx("Untitled Tournament");
                  const held = Array.isArray(t?.permissions) ? t.permissions : [];
                  return <div key={t?.id ?? i} className={styles.tournamentRow}>
                    <div className={styles.tournamentInfo}>
                      <div className={styles.titleLine}>
                        <p className={styles.tournamentName}>{name}</p>
                        <span className={styles.roleTag}>{tt('helping.roleTag', 'Helper')}</span>
                        {t?.status === 'draft' && <span className={styles.roleTag}>{tt('helping.draftTag', 'Not published yet')}</span>}
                      </div>
                      <p className={styles.tournamentMeta}>
                        <span>{t?.game || '-'}</span>
                        <span>·</span>
                        <span><LuCalendar /> {formatDate(t?.start_date)}</span>
                        {held.length > 0 && <>
                          <span>·</span>
                          <span>{held.map(k => tt(`helping.perm.${k}`, k)).join(', ')}</span>
                        </>}
                      </p>
                    </div>
                    <div className={styles.rowActions}>
                      {t?.status !== 'draft' && <Link href={`/tournaments/${ref}`} className={styles.actionBtn}>
                        <LuEye aria-hidden="true" /> {tt('myTournaments.view', 'View')}
                      </Link>}
                      <Link href={`/tournaments/${ref}/manage`} className={styles.actionBtn}>
                        <LuSettings aria-hidden="true" /> {tt('helper.openConsole', 'Help run this tournament')}
                      </Link>
                    </div>
                  </div>;
                })}
              </div>
            </section>}

          {/* Tab nav */}
          <div className={styles.tabBar}>
            {TABS.map(t => <button key={t.id} type="button" aria-pressed={tab === t.id} className={`${styles.tabBtn} ${tab === t.id ? styles.tabBtnActive : ''}`} onClick={() => setTab(t.id)}>
                {t.key ? tt(t.key, t.label) : tx(t.label)}
                {/* Blueprints has no count, and its empty pill drew as a stray line
                    beside the word (audit 557, M6). */}
                {t.id !== 'blueprints' && <span className={styles.tabCount}>
                  {t.id === 'active' && activeCount}
                  {t.id === 'drafts' && drafts.length + orgDrafts.length}
                  {t.id === 'completed' && completedCount}
                </span>}
              </button>)}
          </div>

          {/* Loading */}
          {/* A blueprint that makes an edition adds a draft (or a published
              tournament): the other tabs read again so it is there without a
              reload (walk, 17 October 2026). */}
          {tab === 'blueprints' ? <BlueprintsPanel token={token} onEditionMade={handleRetry}
              sources={[...tournaments, ...drafts]
                // A blueprint copies a tournament its owner made.
                .filter(t => t && t.slug && t.role !== 'org')
                .map(t => ({ slug: t.slug, title: t.name || t.tournament_title || t.title || t.slug }))} />
            : loading ? <div className={styles.tournamentList} aria-hidden="true">
              {Array.from({
            length: 4
          }).map((_, i) => <div key={i} className={styles.skeletonRow} />)}
            </div> : error ? <div className={styles.inlineErrorCard}>
              <LuTriangleAlert className={styles.inlineErrorIcon} />
              <p className={styles.inlineErrorTitle}>{tt("ui.couldn't.load.tournaments.78d7", "Couldn't load your tournaments")}</p>
              <p className={styles.inlineErrorSub}>{tx("We could not load your tournaments just now.")}</p>
              <button className={`${styles.btn} quietBTN`} onClick={handleRetry}><LuRotateCw aria-hidden="true" /> {tt("ui.retry.9f5c", "Retry")}</button>
            </div> : tab === 'drafts' ? drafts.length + orgDrafts.length === 0 ? <div className={styles.emptyState}>
                <LuTrophy className={styles.emptyIcon} />
                <p className={styles.emptyTitle}>{tt("ui.no.drafts.d770", "No drafts")}</p>
                <Link href="/tournaments/create-tournament" className={`${styles.btn} redBTN`}>
                  <LuPlus aria-hidden="true" /> {tt("ui.create.tournament.4440", "Create Tournament")}
                </Link>
              </div> : <div className={styles.tournamentList}>
                {orgDrafts.map(t => <div key={t.id} className={styles.tournamentRow}>
                    <div className={styles.tournamentInfo}>
                      <div className={styles.titleLine}>
                        <p className={styles.tournamentName}>{draftTitle(t)}</p>
                        <span className={`${styles.statusBadge} ${styles.status_draft}`}>{tt("ui.draft.6a38", "DRAFT")}</span>
                        <span className={styles.roleTag}>{tt('myEvents.youHelpRun', 'You help run this')}</span>
                      </div>
                      <p className={styles.tournamentMeta}>
                        <span>{t.organization}</span>
                        <span>·</span>
                        <span>{t.game || '-'}</span>
                      </p>
                    </div>
                    <div className={styles.rowActions}>
                      <Link href={`/tournaments/${t.slug}/edit`} className={styles.actionBtn}>
                        <LuPencil aria-hidden="true" /> {tt('tEdit.edit', 'Edit')}
                      </Link>
                      <Link href={`/tournaments/${t.slug}/manage`} className={styles.actionBtn}>
                        <LuSettings aria-hidden="true" /> {tt("ui.manage.bf58", "Manage")}
                      </Link>
                    </div>
                  </div>)}
                {drafts.map(d => <div key={d.id} className={styles.tournamentRow}>
                    <div className={styles.tournamentInfo}>
                      <div className={styles.titleLine}>
                        <p className={styles.tournamentName}>{draftTitle(d)}</p>
                        <span className={`${styles.statusBadge} ${styles.status_draft}`}>{tt("ui.draft.6a38", "DRAFT")}</span>
                      </div>
                      <p className={styles.tournamentMeta}>
                        <span>{d.game || '-'}</span>
                        <span>·</span>
                        <span>{draftNeedsLine(d, tt)}</span>
                      </p>
                    </div>
                    <div className={styles.rowActions}>
                      <Link href={`/tournaments/create-tournament?draft_id=${d.slug || d.id}`} className={styles.actionBtn}>
                        <LuPlay aria-hidden="true" /> {tt("ui.resume.b3bd", "Resume")}
                      </Link>
                      {/* Asked once, in place. A draft is somebody's unfinished
                          work and there is no undo, so it takes two presses -
                          but it is not worth typing a name for, the way a club
                          with a year of messages in it is. */}
                      {confirmId === d.id ? <>
                        <button type="button" className={`${styles.actionBtn} ${styles.dangerBtn}`}
                                disabled={deletingId === d.id}
                                onClick={() => deleteDraft(d)}>
                          <LuTrash2 /> {deletingId === d.id
                            ? tt('draft.deleting', 'Deleting...')
                            : tt('draft.confirmDelete', 'Delete for good')}
                        </button>
                        <button type="button" className={styles.actionBtn}
                                onClick={() => setConfirmId(null)}>
                          <LuX aria-hidden="true" /> {tt('ui.cancel.77df', 'Cancel')}
                        </button>
                      </> : <button type="button" className={`${styles.actionBtn} ${styles.dangerText}`}
                                    onClick={() => setConfirmId(d.id)}>
                        <LuTrash2 /> {tt('draft.delete', 'Delete')}
                      </button>}
                    </div>
                  </div>)}
              </div> : filtered.length === 0 ? <div className={styles.emptyState}>
              <LuTrophy className={styles.emptyIcon} />
              <p className={styles.emptyTitle}>{tab === 'active' && tournaments.length === 0 ? tx("You haven't created any tournaments yet") : tx("Nothing here yet")}</p>
              <p className={styles.emptySub}>{tab === 'active' ? tx("Create your first tournament to get started.") : tx("Nothing finished yet. Tournaments you complete or cancel show up here.")}</p>
              <Link href="/tournaments/create-tournament" className={`${styles.btn} redBTN`}>
                <LuPlus aria-hidden="true" /> {tt("ui.create.tournament.4440", "Create Tournament")}
              </Link>
            </div> : <div className={styles.tournamentList}>
              {filtered.map((t, i) => {
            const status = tournamentStatus(t);
            // Published reads as upcoming here, as it always did; the words come
            // from the one status model, translated (4 December).
            const statusLabel = tournamentStatusLabel(tt, status === 'published' ? 'upcoming' : (status || 'upcoming'), t.registration_closes_at).toUpperCase();
            const badgeClass = styles[STATUS_BADGE_CLASS[status]] || styles.status_upcoming;
            const name = t?.name || t?.title || tx("Untitled Tournament");
            const current = t?.current_participants ?? t?.reg_count ?? 0;
            const disputeCount = Number(t?.dispute_count || 0);
            return <div key={t?.id ?? i} className={styles.tournamentRow}>
                    <div className={styles.bannerThumb} style={bannerStyle(t)} />
                    <div className={styles.tournamentInfo}>
                      <div className={styles.titleLine}>
                        <p className={styles.tournamentName}>{name}</p>
                        <span className={`${styles.statusBadge} ${badgeClass}`}>
                          {status === 'in_progress' || status === 'live' || status === 'ongoing' ? <LuRadio /> : null} {statusLabel}
                        </span>
                        {t?.role === 'org' && <span className={styles.roleTag}>{tt('myEvents.youHelpRun', 'You help run this')}</span>}
                        {t?.reg_count != null && <span className={styles.regBadge}><LuUsers /> {t.reg_count} {tt("ui.registered.6248", "registered")}</span>}
                        {disputeCount > 0 && <span className={styles.disputeBadge}><LuTriangleAlert /> {plural(tt, disputeCount, 'count.disputeOne', '{n} dispute', 'count.dispute', '{n} disputes')}</span>}
                      </div>
                      <p className={styles.tournamentMeta}>
                        <span>{t?.game || '-'}</span>
                        <span>·</span>
                        <span><LuCalendar /> {formatDate(t?.start_date)}</span>
                        <span>·</span>
                        <span><LuUsers /> {slotsText(tt, current, t?.max_participants)}</span>
                        <span>·</span>
                        <span><LuTrophy /> {prizeText(t)}</span>
                        {t?.organization && <>
                          <span>·</span>
                          <span>{t.organization}</span>
                        </>}
                      </p>
                    </div>
                    {/* View and Manage on the row; Edit, Duplicate and Delete in
                        its menu (CEO, 12 November 2026, inbox 594-11). Five
                        actions made every row busy and put Delete one press
                        away. A finished tournament has no console to manage,
                        so its second button is Edit. */}
                    <div className={styles.rowActions}>
                      <Link href={`/tournaments/${t?.slug || t?.id || ''}`} className={styles.actionBtn}>
                        <LuEye aria-hidden="true" /> {tt('myTournaments.view', 'View')}
                      </Link>
                      {/* By slug, not by id: a number in an address somebody
                          can see is the one thing the slug rule forbids. */}
                      {status !== 'completed'
                        ? <Link href={`/tournaments/${t?.slug || t?.id || ''}/manage`} className={styles.actionBtn}>
                            <LuSettings aria-hidden="true" /> {tt("ui.manage.bf58", "Manage")}
                          </Link>
                        : <Link href={`/tournaments/${t?.slug || t?.id || ''}/edit`} className={styles.actionBtn}>
                            <LuPencil aria-hidden="true" /> {tt('tEdit.edit', 'Edit')}
                          </Link>}
                      {(t?.role !== 'org' || status !== 'completed') && <RowMenu label={tt('myTournaments.moreFor', 'More for {name}').replace('{name}', name)}>
                        {/* Edit was reachable from nowhere at all once, which is
                            the same as a tournament being uneditable. */}
                        {status !== 'completed' && <button type="button" role="menuitem" onClick={() => router.push(`/tournaments/${t?.slug || t?.id || ''}/edit`)}>
                            {tt('tEdit.edit', 'Edit')}
                          </button>}
                        {/* A new draft set up the same way (inbox 446). */}
                        {/* Copying and deleting are the organiser's alone. */}
                        {t?.role !== 'org' && <>
                        <button type="button" role="menuitem"
                                disabled={copyingId === (t?.id ?? (t?.slug || t?.id))}
                                onClick={() => duplicate(t)}>
                          {copyingId === (t?.id ?? (t?.slug || t?.id))
                            ? tt('dup.working', 'Copying...') : tt('dup.button', 'Duplicate')}
                        </button>
                        <button type="button" role="menuitem" data-danger="" onClick={() => setAskDelete(t?.id ?? t?.slug)}>
                          {tt('del.delete', 'Delete')}
                        </button>
                        </>}
                      </RowMenu>}
                    </div>
                    {/* Deleting a published tournament, which nothing on the
                        platform could do: the only path was the draft one,
                        which refuses anything published. Soft, so an admin
                        can still see it and put it back. */}
                    {askDelete === (t?.id ?? t?.slug) && <div className={styles.confirmRow}>
                        <DeleteControl kind="tournament" startAsking
                                       reference={t?.slug || t?.id}
                                       name={name} token={token}
                                       onClose={() => setAskDelete(null)}
                                       onDeleted={() => {
                                         setAskDelete(null);
                                         setTournaments(all => all.filter(
                                           x => (x?.id ?? x?.slug) !== (t?.id ?? t?.slug)));
                                         setNote(tt('del.tournamentGone', 'Deleted. An admin can restore it.'));
                                         setTimeout(() => setNote(''), 4000);
                                       }} />
                      </div>}
                  </div>;
          })}
            </div>}
        </div>
      </main>

      {note && <div className={styles.note} role="status">{note}</div>}

      <BottomMenu />
    </div>;
};
export default MyTournaments;