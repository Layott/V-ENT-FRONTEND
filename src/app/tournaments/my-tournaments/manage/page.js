'use client';

import { appLocale } from '@/lib/appLocale';
import { apiMessage } from '@/lib/apiMessage';
import { useState, useEffect, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useSession } from 'next-auth/react';
import TournamentAccess from '@/components/view-tournament/access/TournamentAccess';
import VenuePanel from '@/components/tournament-manage/VenuePanel';
import { LuTrophy, LuUsers, LuCalendar, LuPencil, LuEye, LuTriangleAlert, LuX } from 'react-icons/lu';
import Header from '@/components/header/Header';
import MobileHeader from '@/components/mobile-header/MobileHeader';
import Sidebar from '@/components/sidebar/Sidebar';
import BottomMenu from '@/components/bottom-menu/BottomMenu';
import RulesEditor from '@/components/rules-editor/RulesEditor';
import EntryRequirements from '@/components/entry-requirements/EntryRequirements';
import { ventFetch, API, tokenFrom, toTournament, tournamentStatus, followRename, ApiError } from '@/components/tournament-lib/tournamentApi';
import styles from './manage.module.css';
import { useT } from '@/i18n/LanguageProvider';
import { useTx } from '@/i18n/LanguageProvider';
import Tag from '@/components/tag/Tag';
import { slotsText } from '@/lib/slots';
import { tournamentStatusLabel } from '@/lib/tournamentStatus';
import { prizeText } from '@/lib/prize';
import BackLink from '@/components/back-link/BackLink';
import { markScrimDown, isScrimClick } from '@/lib/scrim';
const formatDate = d => d ? new Date(d).toLocaleDateString(appLocale(), {
  day: 'numeric',
  month: 'short',
  year: 'numeric'
}) : '-';
const formatDateTime = d => d ? new Date(d).toLocaleString(appLocale(), {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit'
}) : '-';

// The words come from the one tournament status model (lib/tournamentStatus),
// which translates them; this page kept its own English copy, so the console
// read "Registration Open" on a French page (translation pass, 4 December).
const STATUS_BADGE_CLASS = {
  upcoming: 'status_upcoming',
  registration_open: 'status_upcoming',
  published: 'status_upcoming',
  ongoing: 'status_in_progress',
  live: 'status_in_progress',
  in_progress: 'status_in_progress',
  completed: 'status_completed',
  cancelled: 'status_completed',
  draft: 'status_upcoming'
};

// Registrations arrive in different shapes depending on participant type
// (team vs individual) and backend maturity - guard every field.
// The participants endpoint nests the entrant under `participant`, which this
// did not read - so every team on the registrations table said "Unknown
// entrant" while the name sat one level down in the payload it was handed.
const participantName = p => p?.participant?.name
  || p?.participant?.username
  || p?.team?.name || p?.team_name
  || p?.user?.full_name || p?.user?.username
  || p?.username || p?.player_name || p?.name || p?.full_name
  || 'Unknown entrant';
const participantSeed = (p, i) => p?.seed ?? i + 1;
const participantStatus = p => p?.status ? String(p.status).toLowerCase() : null;
const participantWhen = p => p?.registered_at || p?.created_at || p?.joined_at || null;
const ManageContent = ({
  slug: slugFromPath,
  // Drawn as the Actions tab of the tournament console, which already carries
  // the back link, the title and View Public Page. Rendering them again put the
  // same heading on the page twice with a gap between the copies. Still a page
  // in its own right at /tournaments/my-tournaments/manage, where it needs one.
  embedded = false,
  // Told when this panel changed the tournament (drew the bracket, cancelled
  // it, paid prizes), so the console around it reloads. Drawing here left
  // Match Control saying "No bracket has been generated" until a reload
  // (walk, 28 September 2026).
  onChanged,
  // From the console: open another of its tabs; whether anything is drawn;
  // why Cancel would be refused (null when it would not); and the organiser's
  // own panels, which sit above the Cancel box.
  onOpenTab,
  drawn = false,
  battleRoyale = false,
  cancelRefusal = null,
  // Cancel and decline give money back: the organiser's alone. False until
  // the console says otherwise.
  mayOwn = false,
  children
}) => {
  const tx = useTx();
  const tt = useT();
  const router = useRouter();
  const searchParams = useSearchParams();
  const id = slugFromPath || searchParams.get('id');
  const {
    data: session
  } = useSession();
  const token = tokenFrom(session);
  const [tournament, setTournament] = useState(null);
  const [participants, setParticipants] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [retryKey, setRetryKey] = useState(0);
  const [toast, setToast] = useState(null);
  const [busyAction, setBusyAction] = useState(null); // 'cancel' | null
  const [cancelProblem, setCancelProblem] = useState('');
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');

  const showToast = msg => {
    setToast(msg);
    setTimeout(() => setToast(null), 2400);
  };

  // Primary fetch - the tournament itself. Drives loading/error state.
  useEffect(() => {
    if (!id) {
      setLoading(false);
      setError(new ApiError(tt("msg.noTournamentSelected", "No tournament selected."), {
        code: 'MISSING_ID'
      }));
      return;
    }
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const data = await ventFetch(API.TOURNAMENT.VIEW(id), {
          token
        });
        if (!cancelled) setTournament(toTournament(data));
      } catch (err) {
        if (cancelled || followRename(err, router)) return;
        if (!cancelled) setError(err instanceof ApiError ? err : new ApiError(apiMessage(tt, err, "api.failedToLoadThisTournament", "Failed to load this tournament.")));
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [id, token, retryKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Secondary fetch - registrations. Best-effort; never blocks the page or
  // surfaces the top-level error state on its own.
  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    (async () => {
      try {
        const data = await ventFetch(API.TOURNAMENT.PARTICIPANTS(id), {
          token
        });
        if (cancelled) return;
        const list = Array.isArray(data) ? data : data?.participants || data?.registrations || [];
        setParticipants(Array.isArray(list) ? list : []);
      } catch {
        if (!cancelled) setParticipants([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id, token, retryKey]);
  const handleRetry = () => setRetryKey(k => k + 1);
  const openCancelModal = () => {
    setCancelReason('');
    setCancelProblem('');
    setCancelOpen(true);
  };
  const handleCancel = async () => {
    if (!id || !cancelReason.trim() || busyAction) return;
    setBusyAction('cancel');
    setCancelProblem('');
    try {
      await ventFetch(API.TOURNAMENT.CANCEL(id), {
        method: 'POST',
        token,
        body: {
          reason: cancelReason.trim()
        }
      });
      showToast(tt("msg.tournamentCancelledRefundsInitiated", "Tournament cancelled - refunds initiated."));
      if (onChanged) onChanged();
      setCancelOpen(false);
      setRetryKey(k => k + 1);
    } catch (err) {
      {
        // Said beside the button that was pressed.
        setCancelProblem(apiMessage(tt, err, "api.couldNotCancelThisTournament", "Could not cancel this tournament."));
      }
    } finally {
      setBusyAction(null);
    }
  };
  const status = tournamentStatus(tournament);
  const statusLabel = tournamentStatusLabel(tt, status === 'published' ? 'upcoming' : (status || 'upcoming'));
  const badgeClass = styles[STATUS_BADGE_CLASS[status]] || styles.status_upcoming;
  const over = status === 'completed' || status === 'cancelled';
  // Cancel is there only while it can be done.
  const canCancel = mayOwn && !over && status !== 'draft' && !cancelRefusal;
  // As the console's Actions tab this is one panel inside a page that already
  // has a header, a sidebar and a bottom menu. Drawing its own put a second
  // sidebar beside the first and pushed the content off the screen; the tab
  // only ever wanted the panel, not the page around it.
  return <div className={embedded ? undefined : styles.pageContainer}>
      {!embedded && <Header />}
      {!embedded && <MobileHeader />}

      <main className={embedded ? undefined : styles.mainContainer}>
        {!embedded && <Sidebar />}

        <div className={embedded ? undefined : styles.rightPaneContainer}>
          {!embedded && <div className={styles.pageHeader}>
            <div>
              <BackLink href="/tournaments/my-tournaments" className={styles.backLink}>{tt("ui.my.tournaments.053d", "My Tournaments")}</BackLink>
              <h1 className={styles.pageTitle}>
                {loading ? tx("Loading…") : tournament?.name || tournament?.title || tx("Manage Tournament")}
              </h1>
              {tournament?.id && <div className={styles.headerActions}>
                  <Link href={`/tournaments/${tournament.slug || tournament.id}`}>
                    <button className={styles.outlineBtn}><LuEye /> {tt("ui.view.public.page.13b1", "View Public Page")}</button>
                  </Link>
                  <Link href={`/tournaments/create-tournament?draft_id=${tournament.slug || tournament.id}`}>
                    <button className={`${styles.btn} quietBTN`}><LuPencil /> {tt("ui.edit.5301", "Edit")}</button>
                  </Link>
                </div>}
            </div>
          </div>}

          {loading ? <div aria-hidden="true">
              <div className={styles.skeletonBlock} style={{
            height: '120px',
            marginBottom: '1.75rem'
          }} />
              <div className={styles.skeletonBlock} style={{
            height: '48px',
            width: '60%',
            marginBottom: '1rem'
          }} />
              <div className={styles.skeletonBlock} style={{
            height: '220px'
          }} />
            </div> : error ? <div className={styles.inlineErrorCard}>
              <LuTriangleAlert className={styles.inlineErrorIcon} />
              <p className={styles.inlineErrorTitle}>{tt("ui.couldn't.load.this.tournament.207c", "Couldn't load this tournament")}</p>
              <p className={styles.inlineErrorSub}>{tx("We could not load this tournament just now.")}</p>
              <button className={`${styles.btn} quietBTN`} onClick={handleRetry}>{tt("ui.retry.9f5c", "Retry")}</button>
            </div> : <>

              {/* Summary card */}
              <div className={styles.summaryCard}>
                <div className={styles.summaryTop}>
                  <Tag on="card">{tournament?.game || '-'}</Tag>
                  <span className={`${styles.statusBadge} ${badgeClass}`}>{statusLabel}</span>
                </div>
                <div className={styles.summaryMeta}>
                  <span><LuCalendar /> {formatDate(tournament?.start_date)} - {formatDate(tournament?.end_date)}</span>
                  <span><LuUsers /> {slotsText(tt, tournament?.current_participants ?? participants.length, tournament?.max_participants)}</span>
                  <span><LuTrophy /> {prizeText(tournament)}</span>
                </div>
              </div>

              {/* Actions */}
              <div className={styles.section}>
                <h2 className={styles.sectionTitle}>{tt("ui.actions.c3cd", "Actions")}</h2>
                {/* Who may enter at all: the codes that open a closed
                    tournament, and the queue waiting to be accepted. */}
                <TournamentAccess tournamentId={tournament?.tournament_id || tournament?.id || id} tournamentSlug={tournament?.slug}
                  token={token} visibility={tournament?.tournament_visibility} over={over} />
                {/* The venue fallback (B15): copy down before play, send back after. */}
                {/* A quiet refresh only: a full reload remounted the panel and
                    wiped the outcome of the send back (B15 walk). */}
                {!over && <VenuePanel tournamentRef={tournament?.slug || tournament?.tournament_id || id} token={token}
                  onChanged={() => { if (onChanged) onChanged(); }} />}

                {/* The bracket is made and run on its own tabs. */}
                {onOpenTab && !over && <div className={styles.actionsRow}>
                  {drawn ? <>
                    <button type="button" className={styles.outlineBtn} onClick={() => onOpenTab('match-control')}>
                      {tt('actions.toMatches', 'Open Match Control')}
                    </button>
                    <button type="button" className={styles.outlineBtn} onClick={() => onOpenTab('brackets')}>
                      {tt('actions.toBracket', 'See the bracket')}
                    </button>
                  </> : <button type="button" className={styles.outlineBtn} onClick={() => onOpenTab('brackets')}>
                    {battleRoyale ? tt('actions.toDrawLobbies', 'Draw the lobbies on the Brackets tab')
                      : tournament?.stages?.length ? tt('actions.toDrawStage', 'Draw the first stage on the Brackets tab')
                        : tt('actions.toDraw', 'Draw the bracket on the Brackets tab')}
                  </button>}
                </div>}
              </div>

              {/* Registrations */}
              {/* Points, the placement table and the order of the tie-breakers,
                  all editable, because an organiser's league is theirs. */}
              <div className={styles.section}>
                <RulesEditor
                  tournamentId={tournament?.id}
                  token={token}
                  canEdit={Boolean(token) && !over}
                />
              </div>

              {/* Who may enter at all. Composed as a list rather than a set of
                  toggles, because "follow these three accounts and give me your
                  Riot ID" is not something four booleans can say. */}
              {tournament?.id && !over && <div className={styles.section}>
                <EntryRequirements
                  tournamentId={tournament.id}
                  token={token}
                  canEdit={Boolean(token)}
                />
              </div>}

              <div className={styles.section}>
                <h2 className={styles.sectionTitle}>{tt("ui.registrations.5fbc", "Registrations (")}{participants.length})</h2>
                {participants.length === 0 ? <div className={styles.emptyState}>
                    <LuUsers className={styles.emptyIcon} />
                    <p className={styles.emptyTitle}>{tt("ui.no.registrations.yet.f671", "No registrations yet")}</p>
                    <p className={styles.emptySub}>{tt("ui.players.teams.will.show.0060", "Players and teams will show up here as they register.")}</p>
                  </div> : <div className={styles.partTable}>
                    <div className={styles.partTableHeader}>
                      <span>{tt("ui.seed.32fe", "Seed")}</span>
                      <span>{tt("ui.entrant.82fd", "Entrant")}</span>
                      <span>{tt("ui.status.bae7", "Status")}</span>
                      <span>{tt("ui.registered.a844", "Registered")}</span>
                    </div>
                    {participants.map((p, i) => <div key={p?.id ?? i} className={styles.partTableRow}>
                        <span className={styles.seedCell}>#{participantSeed(p, i)}</span>
                        <span className={styles.partTeamName}>{participantName(p)}</span>
                        <span>
                          {participantStatus(p) ? <span className={styles.partStatusBadge}>{participantStatus(p)}</span> : '-'}
                        </span>
                        <span>{formatDateTime(participantWhen(p))}</span>
                      </div>)}
                  </div>}
              </div>

              {children}

              {canCancel && <div className={styles.section}>
                <h2 className={styles.sectionTitle}>{tt('ui.cancel.tournament.34b3', 'Cancel Tournament')}</h2>
                <p className={styles.seedHint}>{tt("ui.all.paid.entries.will.435e", "All paid entries will be refunded to participants' wallets. This cannot be undone.")}</p>
                <div className={styles.actionsRow}>
                  <button type="button" className={`${styles.btn} ${styles.dangerBtn}`} onClick={openCancelModal} disabled={!!busyAction}>
                    <LuX /> {tt("ui.cancel.refund.336c", "Cancel & Refund")}
                  </button>
                </div>
              </div>}
            </>}
        </div>
      </main>

      {!embedded && <BottomMenu />}

      {toast && <div className={styles.toast}>{toast}</div>}

      {cancelOpen && <div className={styles.modalOverlay} onPointerDown={markScrimDown} data-scrim="" onClick={e => isScrimClick(e) && setCancelOpen(false)}>
          <div className={styles.modal}>
            <div className={styles.modalHeader}>
              <h2 className={styles.modalTitle}>{tt("ui.cancel.tournament.34b3", "Cancel Tournament")}</h2>
              <button aria-label={tt('ui.close', 'Close')} className={styles.modalClose} onClick={() => setCancelOpen(false)}><LuX /></button>
            </div>
            <div className={styles.modalBody}>
              <p className={styles.modalSub}>{tt("ui.all.paid.entries.will.435e", "All paid entries will be refunded to participants' wallets. This cannot be undone.")}</p>
              <textarea className={styles.modalInput} rows="4" placeholder={tt("ui.reason.cancellation.495b", "Reason for cancellation…")} value={cancelReason} onChange={e => setCancelReason(e.target.value)} />
              {cancelProblem && <p className={styles.seedHint} role="alert">{cancelProblem}</p>}
              <div className={styles.modalActions}>
                <button className={styles.outlineBtn} onClick={() => setCancelOpen(false)}>{tt("ui.back.b52b", "Back")}</button>
                <button className={`${styles.btn} ${styles.dangerBtn}`} onClick={handleCancel} disabled={!cancelReason.trim() || !!busyAction}>
                  {busyAction === 'cancel' ? tx("Cancelling…") : tx("Confirm Cancel & Refund")}
                </button>
              </div>
            </div>
          </div>
        </div>}
    </div>;
};
// This address is retired. Its body lives on as the console's Actions tab
// (ActionsPanel in /tournaments/manage), and the console is where the "is this
// yours" guard lives. Rendered here on its own, the old page had no guard: on
// 28 September a plain player opening ?id=3 got somebody else's tournament
// with Edit, access codes and every export live. Every old link still works;
// it lands on the one console, which refuses a stranger in a sentence.
const RetiredManage = () => {
  const router = useRouter();
  const searchParams = useSearchParams();
  const ref = searchParams.get('id');
  useEffect(() => {
    router.replace(ref ? `/tournaments/${encodeURIComponent(ref)}/manage` : '/tournaments/my-tournaments');
  }, [ref, router]);
  return <div style={{ minHeight: '100vh', backgroundColor: '#131316' }} />;
};
const Manage = () => <Suspense fallback={<div style={{
  minHeight: '100vh',
  backgroundColor: '#131316'
}} />}>
    <RetiredManage />
  </Suspense>;
export default Manage;

// Exported so the slug route can render it.
export { ManageContent };