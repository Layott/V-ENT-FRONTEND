'use client';

import { appLocale } from '@/lib/appLocale';
import { apiMessage } from '@/lib/apiMessage';
import { useState, useEffect, useMemo, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useSession } from 'next-auth/react';
import TournamentAccess from '@/components/view-tournament/access/TournamentAccess';
import VenuePanel from '@/components/tournament-manage/VenuePanel';
import PrizePlan from '@/components/tournament-prizes/PrizePlan';
import { LuTrophy, LuUsers, LuCalendar, LuShuffle, LuPencil, LuEye, LuTriangleAlert, LuX, LuChevronUp, LuChevronDown } from 'react-icons/lu';
import Header from '@/components/header/Header';
import MobileHeader from '@/components/mobile-header/MobileHeader';
import Sidebar from '@/components/sidebar/Sidebar';
import BottomMenu from '@/components/bottom-menu/BottomMenu';
import RulesEditor from '@/components/rules-editor/RulesEditor';
import EntryRequirements from '@/components/entry-requirements/EntryRequirements';
import { ventFetch, API, tokenFrom, toTournament, tournamentStatus, ApiError } from '@/components/tournament-lib/tournamentApi';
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
  onChanged
}) => {
  const tx = useTx();
  const tt = useT();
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
  const [busyAction, setBusyAction] = useState(null); // 'bracket' | 'cancel' | null
  // Drawing the bracket closes registration and cannot be undone, so it asks
  // first (walk, 28 September 2026: it went live on one press).
  const [confirmDraw, setConfirmDraw] = useState(false);
  const [prizesOpen, setPrizesOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  // How the field is seeded when the bracket is drawn. Defaults to results,
  // because that is the answer that is right whenever there is anything to go
  // on, and harmlessly falls back when there is not.
  const [seedStrategy, setSeedStrategy] = useState('ranked');
  const [manualOrder, setManualOrder] = useState([]);
  // The entrants in the order the organiser has arranged them, with anybody
  // who registered after the arrangement appended rather than dropped.
  const orderedEntrants = useMemo(() => {
    const rows = participants.map((p, i) => ({
      id: p?.registration_id ?? p?.id ?? i,
      name: participantName(p),
    }));
    if (manualOrder.length === 0) return rows;
    const byId = new Map(rows.map(r => [String(r.id), r]));
    const picked = manualOrder.map(id => byId.get(String(id))).filter(Boolean);
    const rest = rows.filter(r => !manualOrder.some(id => String(id) === String(r.id)));
    return [...picked, ...rest];
  }, [participants, manualOrder]);

  const moveEntrant = (index, by) => {
    const list = orderedEntrants.map(r => r.id);
    const to = index + by;
    if (to < 0 || to >= list.length) return;
    [list[index], list[to]] = [list[to], list[index]];
    setManualOrder(list);
  };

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
        if (!cancelled) setError(err instanceof ApiError ? err : new ApiError(apiMessage(tt, err, "api.failedToLoadThisTournament", "Failed to load this tournament.")));
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [id, token, retryKey]);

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
  const handleGenerateBracket = async () => {
    if (!id || busyAction) return;
    setBusyAction('bracket');
    try {
      await ventFetch(API.TOURNAMENT.GENERATE_BRACKET(id), {
        method: 'POST',
        token,
        body: {
          seed_strategy: seedStrategy,
          // Only meaningful for manual_order; harmless otherwise, and sending
          // it always keeps the request shape stable.
          manual_order: manualOrder
        }
      });
      showToast(tt("msg.bracketGeneratedRegistrationClosed", "Bracket generated - registration closed."));
      setRetryKey(k => k + 1);
      if (onChanged) onChanged();
    } catch (err) {
      {
        showToast(apiMessage(tt, err, "api.couldNotGenerateTheBracket", "Could not generate the bracket."));
      }
    } finally {
      setBusyAction(null);
    }
  };
  const openCancelModal = () => {
    setCancelReason('');
    setCancelOpen(true);
  };
  const handleCancel = async () => {
    if (!id || !cancelReason.trim() || busyAction) return;
    setBusyAction('cancel');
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
        showToast(apiMessage(tt, err, "api.couldNotCancelThisTournament", "Could not cancel this tournament."));
      }
    } finally {
      setBusyAction(null);
    }
  };
  // Opens the plan rather than paying. This press used to send the money on
  // the spot: wallets credited, nothing shown first, and the organiser reading
  // the transactions afterwards to find out what had moved. The server refuses
  // without `confirm` now, and the confirmation is a list of names and amounts
  // rather than a question.
  const handleDistributePrizes = () => {
    if (!id || busyAction) return;
    setPrizesOpen(true);
  };
  const status = tournamentStatus(tournament);
  const statusLabel = tournamentStatusLabel(tt, status === 'published' ? 'upcoming' : (status || 'upcoming'));
  const badgeClass = styles[STATUS_BADGE_CLASS[status]] || styles.status_upcoming;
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
                <TournamentAccess tournamentId={tournament?.tournament_id || tournament?.id || id}
                  token={token} visibility={tournament?.tournament_visibility} />
                {/* The venue fallback (B15): copy down before play, send back after. */}
                {/* A quiet refresh only: a full reload remounted the panel and
                    wiped the outcome of the send back (B15 walk). */}
                <VenuePanel tournamentRef={tournament?.slug || tournament?.tournament_id || id} token={token}
                  onChanged={() => { if (onChanged) onChanged(); }} />

                {/* How the field is seeded, chosen before it is drawn.
                    Seeding decides who meets whom, and it used to be random
                    with no way to say otherwise - which is fine for a kickabout
                    and wrong for anything with a group stage behind it. */}
                <div className={styles.seedBlock}>
                  <p className={styles.seedTitle}>{tt('seed.title', 'How to seed the field')}</p>
                  <div className={styles.seedChoices}>
                    {[
                      ['ranked', 'seed.ranked', 'By results',
                       'seed.rankedHint', 'Best record first, from what has been played. Falls back to any seeds you set, then to alphabetical.'],
                      ['rating', 'seed.rating', 'By rating (Elo)',
                       'seed.ratingHint', 'From every match played on V-ENT in this game, strongest first. Anybody new starts level, in sign up order.'],
                      ['manual_order', 'seed.manual', 'The order I set',
                       'seed.manualHint', 'Yours exactly. Anybody you leave out is added at the end rather than dropped.'],
                      ['registration', 'seed.registration', 'Who signed up first',
                       'seed.registrationHint', 'First come, first seeded.'],
                      ['random', 'seed.random', 'Draw at random',
                       'seed.randomHint', 'Out of a hat. Nothing carries over from anything.'],
                    ].map(([value, key, label, hintKey, hint]) => (
                      <label key={value}
                             className={`${styles.seedChoice} ${seedStrategy === value ? styles.seedOn : ''}`}>
                        <input type="radio" name="seed_strategy" value={value}
                               checked={seedStrategy === value}
                               onChange={() => setSeedStrategy(value)} />
                        <span>
                          <strong>{tt(key, label)}</strong>
                          <span className={styles.seedHint}>{tt(hintKey, hint)}</span>
                        </span>
                      </label>
                    ))}
                  </div>

                  {seedStrategy === 'manual_order' && <div className={styles.seedOrder}>
                    <p className={styles.seedHint}>
                      {tt('seed.manualPick', 'Move entrants into the order you want. Top of the list is the top seed.')}
                    </p>
                    <ol className={styles.seedList}>
                      {orderedEntrants.map((entrant, index) => (
                        <li key={entrant.id} className={styles.seedRow}>
                          <span className={styles.seedRank}>{index + 1}</span>
                          <span className={styles.seedName}>{entrant.name}</span>
                          <span className={styles.seedMove}>
                            <button type="button" className={styles.seedBtn} disabled={index === 0}
                                    onClick={() => moveEntrant(index, -1)}
                                    aria-label={tt('league.moveUp', 'Move up')}>
                              <LuChevronUp aria-hidden="true" />
                            </button>
                            <button type="button" className={styles.seedBtn}
                                    disabled={index === orderedEntrants.length - 1}
                                    onClick={() => moveEntrant(index, 1)}
                                    aria-label={tt('league.moveDown', 'Move down')}>
                              <LuChevronDown aria-hidden="true" />
                            </button>
                          </span>
                        </li>
                      ))}
                    </ol>
                    {orderedEntrants.length === 0 && <p className={styles.seedHint}>
                      {tt('seed.noEntrants', 'Nobody has registered yet.')}
                    </p>}
                  </div>}
                </div>

                <div className={styles.actionsRow}>
                  {/* Only before there is a bracket. Once one is drawn the
                      server refuses a second (409), and a control that can
                      only be refused is not offered (second bracket walk,
                      28 September 2026). */}
                  {['live', 'completed', 'cancelled'].includes(status) ? (
                    <p className={styles.seedHint}>
                      {tt('actions.bracketDrawn', 'The bracket is drawn. Results go in under Match Control and Brackets.')}
                    </p>
                  ) : !confirmDraw ? (
                    <button className={`${styles.btn} redBTN`} onClick={() => setConfirmDraw(true)} disabled={!!busyAction}>
                      <LuShuffle /> {tx("Close Registration & Generate Bracket")}
                    </button>
                  ) : <>
                    <p className={styles.seedHint}>
                      {tt('actions.drawAsk', 'Nobody else can register once the bracket is drawn, and it cannot be drawn again.')}
                    </p>
                    <button className={`${styles.btn} redBTN`} disabled={!!busyAction}
                            onClick={() => { setConfirmDraw(false); handleGenerateBracket(); }}>
                      <LuShuffle /> {busyAction === 'bracket' ? tx("Generating…") : tt('actions.drawYes', 'Yes, close registration and draw')}
                    </button>
                    <button className={styles.outlineBtn} disabled={!!busyAction}
                            onClick={() => setConfirmDraw(false)}>
                      {tt('slots.keep', 'Keep it')}
                    </button>
                  </>}
                  {status === 'completed' && <button className={`${styles.btn} quietBTN`} onClick={handleDistributePrizes} disabled={!!busyAction}>
                      <LuTrophy /> {tt("prizes.open", "Prizes")}
                    </button>}
                  <button className={`${styles.btn} ${styles.dangerBtn}`} onClick={openCancelModal} disabled={!!busyAction}>
                    <LuX /> {tt("ui.cancel.refund.336c", "Cancel & Refund")}
                  </button>
                </div>

                {prizesOpen && <PrizePlan
                  tournamentRef={id}
                  token={token}
                  showToast={showToast}
                  onClose={paid => {
                    setPrizesOpen(false);
                    if (paid) { setRetryKey(k => k + 1); if (onChanged) onChanged(); }
                  }}
                />}
              </div>

              {/* Registrations */}
              {/* Points, the placement table and the order of the tie-breakers,
                  all editable, because an organiser's league is theirs. */}
              <div className={styles.section}>
                <RulesEditor
                  tournamentId={tournament?.id}
                  token={token}
                  canEdit={Boolean(token)}
                />
              </div>

              {/* Who may enter at all. Composed as a list rather than a set of
                  toggles, because "follow these three accounts and give me your
                  Riot ID" is not something four booleans can say. */}
              {tournament?.id && <div className={styles.section}>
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