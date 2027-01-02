'use client';

import { useAutoRefresh } from '@/lib/useLiveData';
import LeagueScoring from '@/components/view-tournament/standings/LeagueScoring';
import { apiMessage } from '@/lib/apiMessage';
import { useState, useMemo, useEffect, useCallback, useRef, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useViewer, sameUser, usernameOf } from '@/lib/gating';
import { useAdminCapabilities } from '@/components/admin-bar/AdminBar';
import StaffPanel from '@/components/tournament-manage/StaffPanel';
import PlayerPicturesPanel from '@/components/player-pictures/PlayerPicturesPanel';
import ActionsList from '@/components/tournament-manage/ActionsList';
import RepeatsPanel from '@/components/tournament-manage/RepeatsPanel';
import { can, tabsFor } from '@/lib/tournamentAccess';
import BlueprintForm, { defaultName } from '@/components/blueprints/BlueprintForm';
import blueprintStyles from '@/components/blueprints/blueprints.module.css';
import BattleRoyaleConsole from '@/components/tournament-manage/br/BattleRoyaleConsole';
import { formatKey } from '@/lib/formatLabel';
import { capacityOf, slotsText } from '@/lib/slots';
import { matchTitles } from '@/lib/matchTitles';
import { sideLabel } from '@/lib/slotLabel';
import { LuRadio, LuCheck, LuEye, LuArrowRight, LuTrophy, LuExternalLink, LuPencil, LuCopy, LuRotateCw } from 'react-icons/lu';
import Header from '@/components/header/Header';
import MobileHeader from '@/components/mobile-header/MobileHeader';
import Sidebar from '@/components/sidebar/Sidebar';
import BottomMenu from '@/components/bottom-menu/BottomMenu';
// The thin organiser page, which is now this console's first tab rather
// than a second screen at another address.
import { ManageContent as ActionsPanel } from '../my-tournaments/manage/page';
import InvitationsPanel from '@/components/tournament-manage/InvitationsPanel';
import SquadsPanel from '@/components/tournament-manage/SquadsPanel';
import ImportPanel from '@/components/tournament-manage/ImportPanel';
import StagesPanel from '@/components/tournament-manage/StagesPanel';
import BracketEditTools from '@/components/tournament-manage/BracketEditTools';
import BracketVisualizer from '@/components/view-tournament/bracket-visualizer/BracketVisualizer';
import MatchRoom from '@/components/view-tournament/match-room/MatchRoom';
import MatchControlPanel from '@/components/tournament-manage/MatchControlPanel';
import DrawBox from '@/components/tournament-manage/DrawBox';
import EndBox from '@/components/tournament-manage/EndBox';
import RunningOrder from '@/components/view-tournament/running-order/RunningOrder';
import { drawBoxState, drawIsDue, toRecord } from '@/lib/consoleState';
import LineupPicker from '@/components/cards/LineupPicker';
import LineupRulesPanel from '@/components/cards/LineupRulesPanel';
import DiscordChannels from '@/components/discord/DiscordChannels';
import SquadRulesPanel from '@/components/cards/SquadRulesPanel';
import SubmittedLineups from '@/components/cards/SubmittedLineups';
import CrowdGamesLink from '@/components/crowd/CrowdGamesLink';
import StudioPanel from '@/components/studio/StudioPanel';
import { LeaveAsk, askToLeave, useUnsaved } from '@/components/overlays/leaveGuard';
import FeedsReady from '@/components/tournament-manage/FeedsReady';
import bringIntoView from '@/lib/bringIntoView';
import { dropMatchFromAddress } from '@/lib/matchAddress';
import RunOfShowPanel from '@/components/run-of-show/RunOfShowPanel';
import MoneyPanel from '@/components/tournament-manage/MoneyPanel';
import StudioConnectPanel from '@/components/studio-connect/StudioConnectPanel';
import TournamentEmbedPanel from '@/components/embed-sites/TournamentEmbedPanel';
import styles from './manage.module.css';
import { tournamentStatusLabel } from '@/lib/tournamentStatus';
import { useT } from '@/i18n/LanguageProvider';
import { metricLabel } from '@/lib/metricLabel';
import { useTx } from '@/i18n/LanguageProvider';
import Tag from '@/components/tag/Tag';
import LegacyIdRoute from '@/components/legacy-id-route/LegacyIdRoute';
import { formatDateTime } from '@/lib/datetime';
import { ENTRY_ENDED, entryStatusLabel } from '@/lib/labels';
import UserPicker from '@/components/user-picker/UserPicker';
import { prizeText } from '@/lib/prize';
import BackLink from '@/components/back-link/BackLink';
import StationsPanel from '@/components/tournament-manage/StationsPanel';
import GameSettingsPanel from '@/components/tournament-manage/GameSettingsPanel';
import ClaimsQueue from '@/components/view-tournament/access/ClaimsQueue';
import { authHeader } from '@/lib/authHeader';
const API = process.env.NEXT_PUBLIC_API_URL;
const TABS = [{
  // The thin `/tournaments/<slug>/manage` page, which every organiser link used
  // to land on. It is a tab here rather than a second screen, because two
  // screens for one tournament is how the Reminders panel ended up unreachable.
  id: 'actions',
  label: 'Actions'
}, {
  id: 'match-control',
  label: 'Match Control'
}, {
  id: 'participants',
  label: 'Participants'
}, {
  // Taking and framing player pictures. Open to anyone on the staff (inbox 660).
  id: 'pictures',
  label: 'Player pictures'
}, {
  // A player's EAFC squad for this tournament. Its own tab because it is the
  // one thing on this console a PLAYER does rather than an organiser, and the
  // deadline that governs it is set here too.
  id: 'lineup',
  label: 'Lineup'
}, {
  // Asking named players and teams, as opposed to the invite codes on the
  // Actions tab which anybody holding one can spend.
  id: 'invitations',
  label: 'Invitations'
}, {
  id: 'brackets',
  label: 'Brackets'
}, {
  // The minute by minute for the day. Beside Production because it is the
  // document the gallery and the desk both read off, and the same panel an
  // event console renders.
  id: 'run-of-show',
  label: 'Run of show'
}, {
  id: 'production',
  label: 'Production'
}, {
  // Putting the tournament on the organiser's own website: a snippet per
  // widget (P8, inbox 480). Beside Production because both are about where
  // the tournament is seen.
  id: 'website',
  label: 'On your website'
}, {
  id: 'reminders',
  label: 'Reminders'
}, {
  // What the entries earned, who bears the fee, and paying it out. The
  // same panel the event console has as its Money tab (13 September 2026).
  id: 'money',
  label: 'Money'
}, {
  id: 'stats',
  label: 'Player stats'
}, {
  // Matches played in a studio's game: lobbies opened by the game and its
  // results recorded here (game studios, design section 14).
  id: 'game',
  label: 'Game integration'
}];
// A bracket match, flattened for the match list / scoreboard.
const flattenMatches = (rounds = []) => rounds.flatMap(r => (r.matches || []).map(m => ({
  id: m.match_id,
  round: r.round,
  round_label: `R${r.round}`,
  group: r.group_number || m.group_number || null,
  side: r.bracket_side || m.bracket_side || 'winners',
  pens_p1: m.penalties_p1 ?? null,
  pens_p2: m.penalties_p2 ?? null,
  match_number: m.match_number,
  status: m.status || 'scheduled',
  score_p1: m.score_p1 ?? 0,
  score_p2: m.score_p2 ?? 0,
  p1: m.participant_1 || null,
  p2: m.participant_2 || null,
  // Where each side comes from (P1a), so an empty seat reads "Winner of
  // Round 1, match 2" here as on the bracket, not "TBD".
  slots: m.slots || [],
  winner: m.winner || null,
  scheduled_at: m.scheduled_at || null,
  // What may be pressed about its start, and when it began (inbox 758).
  start: m.start || null,
  started_at: m.started_at || null,
  station: m.station || '',
  wave: m.wave || '',
  forfeit_reason: m.forfeit_reason || null,
  // What the match is for, so the console can name it the way the bracket
  // does: a stepladder's final, a match for places 5 and 6.
  is_final: Boolean(m.is_final),
  winner_place: m.winner_place ?? null,
  loser_place: m.loser_place ?? null,
  places: m.places || null
})));
const regIdOf = p => p?.registration_id ?? p?.id ?? null;

// Each match's name, the bracket's own words for its round (roundTitle), with
// the group in front and the match number where the round holds more than one.
const titledMatches = (tt, rounds, format) => {
  const titles = matchTitles(tt, rounds, format);
  return flattenMatches(rounds).map(m => ({ ...m, title: titles.get(m.id) }));
};
const ManageContent = ({ slug }) => {
  const tx = useTx();
  const tt = useT();
  const searchParams = useSearchParams();
  // Branch on session STATUS, never on session data. `data` alone cannot
  // tell "signed out" from "still asking", and the first render's fetch ran
  // without a token, then ran again with one: eight duplicate requests on
  // every console open.
  const viewer = useViewer();
  const token = viewer.token;
  const caps = useAdminCapabilities();
  // The address is the slug. `?id=` still resolves, because it is what this
  // page answered to before it had a route of its own and links exist.
  const id = slug || searchParams.get('id');
  const [tournament, setTournament] = useState(null);
  const [participants, setParticipants] = useState([]);
  const [rounds, setRounds] = useState([]);
  const router = useRouter();
  // A numeric address (an old ?id= link, or /tournaments/3/manage from the
  // retired Actions page) becomes the slug as soon as the slug is known:
  // sequential ids in an address let anybody count through the table.
  useEffect(() => {
    const real = tournament?.slug;
    if (!real || !id || String(id) === real || !/^\d+$/.test(String(id))) return;
    const tab = searchParams.get('tab');
    router.replace(`/tournaments/${real}/manage${tab ? `?tab=${encodeURIComponent(tab)}` : ''}`);
  }, [tournament?.slug, id, router, searchParams]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  // Opens on Actions, because that is the screen every organiser link used
  // to reach and the one they will look for.
  // Seeded from the address, and written back to it. Without this the console
  // could not be linked into: every card on the edit hub would have landed on
  // Actions whatever it said, and a reload lost the tab you were on.
  const [tab, setTab] = useState(() => {
    const asked = searchParams.get('tab');
    return TABS.some(t => t.id === asked) ? asked : 'actions';
  });
  const tabsRef = useRef(null);
  const openTab = useCallback((next) => askToLeave(() => {
    setTab(next);
    if (typeof window === 'undefined') return;
    // Built from the current address rather than a literal, so the two routes
    // this page answers on do not diverge.
    const url = new URL(window.location.href);
    url.searchParams.set('tab', next);
    window.history.replaceState(null, '', url.toString());
    // Pressing the tab already open takes nothing away.
  }, next === tab ? [] : undefined), [tab]);
  const [toast, setToast] = useState(null);
  // Bumped when the organiser changes the lineup deadline, so the picker below
  // remounts and reads the new window instead of the one it loaded on mount.
  const [lineupEpoch, setLineupEpoch] = useState(0);
  const showToast = msg => {
    setToast(msg);
    setTimeout(() => setToast(null), 2200);
  };
  // One read at a time. A save on a panel asks for a reload AND wakes every
  // live view on the page through the change signal, so two identical reads
  // went out in the same millisecond (inbox 487). Both start after the write
  // has answered, so the one already running is fresh; the second waits on it.
  const inFlight = useRef(null);
  const load = useCallback(async (options) => {
    if (inFlight.current) return inFlight.current;
    inFlight.current = loadOnce(options).finally(() => { inFlight.current = null; });
    return inFlight.current;
  }, [id, token, router]); // eslint-disable-line react-hooks/exhaustive-deps
  const loadOnce = async ({ quiet = false } = {}) => {
    if (!id) {
      setError(tt("msg.noTournamentSelected", "No tournament selected."));
      setLoading(false);
      return;
    }
    if (!quiet) setLoading(true);
    setError(null);
    try {
      const headers = token ? {
        Authorization: `Bearer ${token}`
      } : {};
      const [tRes, pRes, bRes] = await Promise.all([fetch(`${API}/tournament/view-tournament/${id}/`, {
        headers
      }), fetch(`${API}/tournament/get-tournament-participants/${id}/`, {
        headers
      }), fetch(`${API}/tournament/get-tournament-brackets/${id}/`, {
        headers
      })]);
      if (!tRes.ok) throw new Error(`Tournament not found (${tRes.status})`);
      const tBody = await tRes.json();
      // Renamed: the console follows it to the new address, keeping the tab,
      // as the public page does. It used to read the "moved" answer as the
      // tournament itself and tell its own organiser "this console is not
      // yours" (walk, 29 September 2026).
      if (tBody?.status === 'moved' && tBody?.data?.url) {
        const query = typeof window !== 'undefined' ? window.location.search : '';
        router.replace(`${tBody.data.url}/manage${query}`);
        return;
      }
      setTournament(tBody?.data || null);
      const pBody = pRes.ok ? await pRes.json() : null;
      setParticipants(pBody?.data?.participants || []);
      const bBody = bRes.ok ? await bRes.json() : null;
      setRounds(bBody?.data?.rounds || []);
    } catch (err) {
      // A failed background refresh keeps what is on screen; only a load
      // somebody asked for may replace the console with the error.
      if (!quiet) setError(apiMessage(tt, err, "api.failedToLoadThisTournament", "Failed to load this tournament."));
    } finally {
      setLoading(false);
    }
  };

  // The organiser console during a live tournament. Scores, registrations
  // and check-ins all move while this is open, and it only ever loaded once.
  useAutoRefresh(() => load({ quiet: true }));
  useEffect(() => {
    if (viewer.loading) return;
    load();
  }, [viewer.loading, load]);
  const matches = useMemo(
    () => titledMatches(tt, rounds, tournament?.bracket_type || tournament?.format),
    [tt, rounds, tournament?.bracket_type, tournament?.format]);

  // One match room for the page: Needs you, the list, the diagram and a
  // notification's `?match=` all open the same one.
  const askedMatch = Number(searchParams.get('match')) || null;
  const [openMatch, setOpenMatch] = useState(askedMatch);
  useEffect(() => { if (askedMatch) setOpenMatch(askedMatch); }, [askedMatch]);
  const closeMatch = () => {
    setOpenMatch(null);
    dropMatchFromAddress();
  };

  // A draw changes what comes next: say so and show the bracket, whichever
  // button drew it.
  const isDrawn = tournament ? Boolean(tournament.bracket_drawn) || matches.length > 0 : null;
  const lastDrawn = useRef(null);
  const [justDrawn, setJustDrawn] = useState(false);
  useEffect(() => {
    if (isDrawn === null) return;
    if (isDrawn && lastDrawn.current === false) {
      setJustDrawn(true);
      bringIntoView('[data-goto="drawn"]');
    }
    if (!isDrawn) setJustDrawn(false);
    lastDrawn.current = isDrawn;
  }, [isDrawn]);

  // A result corrected after the end can open the tournament again, and the
  // end box then goes: say why.
  const status = tournament?.status;
  const lastStatus = useRef(null);
  const [reopened, setReopened] = useState(false);
  useEffect(() => {
    if (!status) return;
    if (status === 'completed' || status === 'cancelled') {
      setReopened(false);
      // It ended while this page was open: show how.
      if (lastStatus.current && lastStatus.current !== status) bringIntoView('[data-goto="end"]');
    } else if (lastStatus.current === 'completed') setReopened(true);
    lastStatus.current = status;
  }, [status]);

  // What this viewer may do here, from the server. One code path for the
  // organiser, a scorekeeper they named, an admin and a stranger; the API
  // answers 200 to everybody with every flag false for a stranger.
  const [access, setAccess] = useState(null);
  useEffect(() => {
    if (!id || viewer.loading) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`${API}/tournament/${id}/access/`, {
          headers: viewer.token ? { Authorization: `Bearer ${viewer.token}` } : {},
        });
        const body = await res.json();
        if (!cancelled && body?.status === 'success') setAccess(body.data);
        else if (!cancelled) setAccess({ role: null, can_manage: false, can_record_results: false, permissions: [] });
      } catch {
        if (!cancelled) setAccess({ role: null, can_manage: false, can_record_results: false, permissions: [] });
      }
    })();
    return () => { cancelled = true; };
  // Asked again when the tournament moves on: what is refused changes with it.
  }, [id, viewer.loading, viewer.token, tournament?.status, tournament?.bracket_drawn]);

  // Whether the viewer runs this tournament. Compared both ways because
  // session.user.id can be a username on some accounts, and never with
  // optional chaining on both sides: undefined === undefined is true.
  const creator = tournament?.tournament_creator;
  const runsIt = viewer.signedIn && (
    sameUser(viewer.username, usernameOf(creator))
    || sameUser(viewer.id, creator?.user_id ?? creator?.id)
    || sameUser(viewer.id, usernameOf(creator))
    || caps?.permissions?.manage_tournaments === true
  );
  const decided = !viewer.loading && (!viewer.signedIn || !!viewer.username)
    && caps !== null && access !== null;
  // The tabs this viewer may open (P7). The organiser, known from the session,
  // and an admin, known from their capabilities, see all of them at once; a
  // helper sees the tabs their permissions open, from /access/, and nothing
  // while it is still answering. src/lib/tournamentAccess.js decides.
  // The same two ways the battle royale console finds one to run: the whole
  // tournament is one, or one of its stages is.
  const battleRoyale = formatKey(tournament?.bracket_type || tournament?.format) === 'battle_royale'
    || (tournament?.stages || []).some(s => formatKey(s.format) === 'battle_royale');
  // Over: nobody is invited or reminded any more.
  const over = tournament?.status === 'completed' || tournament?.status === 'cancelled';
  // Running it: the organiser, an admin, or the organisation's tournaments
  // people (inbox 645). Its money, cancel and helpers stay the organiser's and
  // an admin's (`may_own`).
  const runsAll = runsIt || access?.can_manage === true;
  const mayOwn = runsIt || access?.may_own === true;
  const visibleTabs = (runsAll ? TABS.map(t => t.id)
    : tabsFor(access, { battleRoyale, lineups: tournament?.lineups !== 'off' }))
    .filter(t => t !== 'money' || mayOwn)
    .filter(t => !(over && (t === 'invitations' || t === 'reminders')))
    // Over and it never used lineups: there is nothing to pick or to set.
    .filter(t => !(over && t === 'lineup' && tournament?.lineups === 'off'));
  const holds = permission => runsIt || can(access, permission);
  // A helper: somebody the organiser gave part of the tournament to.
  const helps = !runsIt && (access?.permissions || []).length > 0;
  // A player opens it for their EAFC lineup and sees that one tab. The picker
  // was put here for players on 3 September and the refusal below, added the
  // same day, turned every player away from it (16 October 2026).
  const playsIn = !runsIt && !helps && Boolean(access?.is_entrant);
  // Only the person who made it may copy it (inbox 446); an admin running it
  // from the console is not offered a copy under their own name.
  const ownsIt = viewer.signedIn && (
    sameUser(viewer.username, usernameOf(creator))
    || sameUser(viewer.id, creator?.user_id ?? creator?.id)
  );
  const [copying, setCopying] = useState(false);
  // Run it again (P7): this tournament as a blueprint that makes its next
  // editions. Its owner's alone, like Duplicate.
  const [blueprinting, setBlueprinting] = useState(false);
  const [blueprintBusy, setBlueprintBusy] = useState(false);
  const [blueprintProblem, setBlueprintProblem] = useState('');
  const [blueprintSaved, setBlueprintSaved] = useState('');
  const saveBlueprint = async (body) => {
    const ref = tournament?.slug || tournament?.tournament_id;
    if (!ref || !token) return;
    setBlueprintBusy(true);
    setBlueprintProblem('');
    try {
      const res = await fetch(`${API}/tournament/blueprints/`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...body, tournament: ref }),
      });
      const answer = await res.json().catch(() => ({}));
      if (!res.ok || answer.status !== 'success') {
        setBlueprintProblem(apiMessage(tt, answer, 'blueprint.createFailed', 'That blueprint was not saved.'));
        return;
      }
      setBlueprinting(false);
      setBlueprintSaved(answer.data.blueprint.name);
    } catch {
      setBlueprintProblem(tt('api.networkProblem', 'The network is not answering. Try again.'));
    } finally {
      setBlueprintBusy(false);
    }
  };
  const duplicate = async () => {
    const ref = tournament?.slug || tournament?.tournament_id;
    if (!ref || !token) return;
    setCopying(true);
    try {
      const res = await fetch(`${API}/tournament/${ref}/duplicate/`, {
        method: 'POST', headers: { Authorization: `Bearer ${token}` },
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || body.status !== 'success') {
        showToast(apiMessage(tt, body, 'dup.failed', 'Could not duplicate this tournament.'));
        return;
      }
      router.push(`/tournaments/create-tournament?draft_id=${encodeURIComponent(body.data.slug)}`);
    } catch {
      showToast(tt('api.networkProblem', 'The network is not answering. Try again.'));
    } finally {
      setCopying(false);
    }
  };
  // And the body follows: the page opens on Actions, and a scorekeeper was
  // shown the whole Actions panel (codes, cancel and refund, the rules)
  // under a tab row offering Match Control alone (walk, 28 September 2026).
  // A tab the viewer may not open is never shown, even when the address asks
  // for it: they land on the first tab that is theirs.
  const shown = visibleTabs.includes(tab) ? tab : (visibleTabs[0] || null);
  // The seat-by-seat screen is for a tie made of several matches (an
  // aggregate league, or any table with more than one seat a side). A plain
  // round robin match is one score: it was sent to the seat screen, which
  // had nothing to enter and read a 1-1 draw as "aggregate 0-0, settled"
  // (27 September 2026). It gets the match room like any other match.
  const seats = Number(tournament?.players_per_team ?? tournament?.league?.players_per_team ?? 1) || 1;
  const isLeague = formatKey(tournament?.bracket_type || tournament?.format) === 'aggregate_2v2'
    || (seats > 1 && ['round_robin', 'league', 'ladder'].includes(formatKey(tournament?.bracket_type || tournament?.format)));
  // Only the first load may stand in for the console. A reload after a save
  // put this in place of every panel, so each one unmounted, mounted again and
  // read its own data again: six reads of the stage list for one plan saved
  // (inbox 487), and any editor left open on another panel was lost.
  if (loading && !tournament) {
    return <div className={styles.pageContainer}>
        <Header /><MobileHeader />
        <main className={styles.mainContainer}>
          <Sidebar />
          <div className={styles.rightPaneContainer}>
            <p className={styles.panelSub}>{tt("ui.loading.tournament.7024", "Loading tournament…")}</p>
          </div>
        </main>
        <BottomMenu />
      </div>;
  }
  if (error || !tournament) {
    return <div className={styles.pageContainer}>
        <Header /><MobileHeader />
        <main className={styles.mainContainer}>
          <Sidebar />
          <div className={styles.rightPaneContainer}>
            <BackLink href="/tournaments/my-tournaments" className={styles.backLink}>{tt("ui.my.tournaments.053d", "My Tournaments")}</BackLink>
            <h1 className={styles.pageTitle}>{tt("ui.can.t.open.this.8089", "Can’t open this tournament")}</h1>
            <p className={styles.panelSub}>{error || tx("Tournament not found.")}</p>
          </div>
        </main>
        <BottomMenu />
      </div>;
  }
  // A refusal, not a failure. Every panel below is a control whose save the
  // API has already decided, and rendering Start a broadcast or Choose File to
  // somebody who will get a 403 on press is the fault the signed-out rule
  // exists to stop, one step in. Decided only once the session and the admin
  // capabilities have answered, so the organiser is never refused their own
  // console for a moment while those load.
  if (decided && !runsIt && visibleTabs.length === 0) {
    const ref = tournament.slug || tournament.tournament_id;
    return <div className={styles.pageContainer}>
        <Header /><MobileHeader />
        <main className={styles.mainContainer}>
          <Sidebar />
          <div className={styles.rightPaneContainer}>
            <Link href={`/tournaments/${ref}`} className={styles.backLink}>{tt("ui.view.public.page.13b1", "View Public Page")}</Link>
            <h1 className={styles.pageTitle}>{access?.is_entrant
              ? tt('manage.entrantNothingTitle', 'Nothing for you in this console')
              : tt("manage.tournamentRefusedTitle", "This console is not yours")}</h1>
            <p className={styles.panelSub}>{access?.is_entrant
              ? tt('manage.entrantNothingHere', 'There is nothing for you to do in this console. Your matches are on the tournament page.')
              : tt("manage.tournamentRefusedHint", "Only the person running this tournament can open its console. The tournament page itself is open to everybody.")}</p>
            <Link href={`/tournaments/${ref}`} className={styles.outlineBtn}>{tt("manage.viewTournamentPage", "View the tournament page")}</Link>
          </div>
        </main>
        <BottomMenu />
      </div>;
  }
  const statusLabel = tournamentStatusLabel(tt, tournament.status || 'draft', tournament.registration_closes_at);
  const reference = tournament.slug || tournament.tournament_id;
  const staged = (tournament.stages || []).length > 0;
  const drawn = Boolean(tournament.bracket_drawn) || matches.length > 0;
  // Lobbies are drawn too, and there is no bracket to show for them.
  const hasBracket = matches.length > 0 || (drawn && !battleRoyale);
  const boxState = drawBoxState({ status: tournament.status, drawn, staged, battleRoyale });
  // What the server's list does not carry: the draw, and results to record.
  const extra = [];
  if (holds('place') && !battleRoyale && drawIsDue({
    status: tournament.status, drawn, confirmed: participants.filter(p => p.status === 'confirmed').length,
    capacity: capacityOf(tournament), closesAt: tournament.registration_end_date,
  })) {
    extra.push({
      key: 'draw',
      text: tt('todo.draw', 'Entries are in and the bracket is not drawn yet.'),
      // A plan in stages is drawn by the stage's own button: one name and
      // one colour for it.
      label: staged ? tt('stages.drawNow', 'Draw this stage') : tt('draw.title', 'Draw the bracket'),
      tone: staged ? 'green' : undefined,
      onPress: () => {
        openTab('brackets');
        bringIntoView(staged ? '[data-press="draw"] || [data-stage-id]' : '[data-goto="draw"]');
      },
    });
  }
  const lobbiesDue = battleRoyale && holds('place') && drawIsDue({
    status: tournament.status, drawn, confirmed: participants.filter(p => p.status === 'confirmed').length,
    capacity: capacityOf(tournament), closesAt: tournament.registration_end_date,
  });
  const records = holds('report') && !over ? toRecord(matches) : [];
  if (records.length) {
    const first = records[0];
    const names = [1, 2].map(n => sideLabel(tt, first, n, tournament.bracket_type || tournament.format, n === 1 ? first.p1 : first.p2));
    extra.push({
      key: 'record',
      text: records.length === 1
        ? tt('todo.recordOne', '1 match is waiting for its result.')
        : tt('todo.recordMany', '{n} matches are waiting for their results.').replace('{n}', () => records.length),
      label: tt('todo.recordFirst', 'Record {a} v {b}').replace('{a}', () => names[0]).replace('{b}', () => names[1]),
      onPress: () => {
        if (!isLeague) { setOpenMatch(first.id); return; }
        openTab('match-control');
        bringIntoView('[data-goto="tie-score"] || [data-goto="matches"]');
      },
    });
  }
  return <div className={styles.pageContainer}>
      <Header />
      <MobileHeader />

      <main className={styles.mainContainer}>
        <Sidebar />

        <div className={styles.rightPaneContainer}>
          <div className={styles.pageHeader}>
            <div>
              {playsIn
                ? <BackLink href={`/tournaments/${tournament.slug || tournament.tournament_id}`} className={styles.backLink}>{tt("manage.viewTournamentPage", "View the tournament page")}</BackLink>
                : <BackLink href="/tournaments/my-tournaments" className={styles.backLink}>{tt("ui.my.tournaments.053d", "My Tournaments")}</BackLink>}
              <h1 className={styles.pageTitle}>{tournament.name || tournament.tournament_title}</h1>
              <div className={styles.headerMeta}>
                {tournament.game && <Tag on="card">{tournament.game}</Tag>}
                <span className={styles.statusBadge}><LuRadio /> {statusLabel}</span>
                <span className={styles.metaText}>
                  {/* No cap set is "16 participants", not "16/0": a zero there
                      read as a full tournament. */}
                  {slotsText(tt, tournament.current_participants, tournament.max_participants, 'entrant')}
                </span>
                <span className={styles.metaText}><LuTrophy /> {prizeText(tournament)}</span>
              </div>
            </div>
            <div className={styles.headerActions}>
              <Link href={`/tournaments/${tournament.slug || tournament.tournament_id}`} className={styles.outlineBtn}>
                <LuEye aria-hidden="true" /> {tt("ui.view.public.page.13b1", "View Public Page")}
              </Link>
              {/* Every detail chosen at creation, editable again (inbox 665):
                  name, dates, rules, location, pictures, prizes, sponsors. */}
              {runsAll && <Link href={`/tournaments/${tournament.slug || tournament.tournament_id}/edit`} className={styles.outlineBtn}>
                <LuPencil aria-hidden="true" /> {tt('manage.editDetails', 'Edit details')}
              </Link>}
              {ownsIt && <button type="button" className={styles.outlineBtn} disabled={copying} onClick={duplicate}>
                <LuCopy aria-hidden="true" /> {copying ? tt('dup.working', 'Copying...') : tt('dup.button', 'Duplicate')}
              </button>}
              {ownsIt && <button type="button" className={styles.outlineBtn} aria-expanded={blueprinting}
                                 onClick={() => { setBlueprinting(v => !v); setBlueprintSaved(''); }}>
                <LuRotateCw aria-hidden="true" /> {tt('blueprint.runAgain', 'Run it again')}
              </button>}
              {/* Opens the Production tab below. This was a disabled button
                  titled "Production is not available yet", beside the tab
                  that worked. */}
              {/* Only for somebody who runs production: the organiser, or a
                  helper given the caster's part. Anybody else is never shown
                  the tab it opens. */}
              {holds('caster') && <button type="button" className={`${styles.btn} quietBTN`} onClick={() => openTab('production')}>
                <LuRadio /> {tt("ui.production.panel.ccb3", "Production Panel")}
              </button>}
            </div>
          </div>

          {/* Run it again (P7): a blueprint of this tournament. */}
          {ownsIt && blueprinting && <section className={blueprintStyles.card} aria-labelledby="run-again-title">
              <h2 id="run-again-title" className={blueprintStyles.cardTitle}>{tt('blueprint.runAgainTitle', 'Run this tournament again')}</h2>
              <p className={blueprintStyles.help}>
                {tt('blueprint.runAgainHelp', 'Each edition copies how this tournament is set up when the edition is made: format, stages, rules, entry, prizes as typed. Nobody who entered and nothing that happened is copied. Change this tournament and the editions still to come change with it.')}
              </p>
              {blueprintProblem && <p className={blueprintStyles.problem} role="alert">{blueprintProblem}</p>}
              <BlueprintForm busy={blueprintBusy}
                             initial={{ name: defaultName(tournament.name || tournament.tournament_title) }}
                             submitLabel={tt('blueprint.createIt', 'Save the blueprint')}
                             onCancel={() => setBlueprinting(false)} onSubmit={saveBlueprint} />
            </section>}
          {blueprintSaved && <p className={blueprintStyles.note} role="status">
              {tt('blueprint.savedFromConsole', 'Saved. {name} makes its editions from now on.').replace('{name}', blueprintSaved)}{' '}
              <Link href="/tournaments/my-tournaments?tab=blueprints">{tt('blueprint.seeThem', 'See your blueprints')}</Link>
            </p>}

          {/* Needs you (P4a): what the people running this must settle, above
              the tabs that settle it. Only for somebody who runs something here;
              the server sends each helper the kinds their permissions reach. */}
          {decided && (runsIt || helps) && over && <EndBox
            tournament={tournament} participants={participants} tournamentRef={reference} token={token}
            canPrize={mayOwn} canCorrect={holds('report') && !battleRoyale} showToast={showToast} onOpenTab={openTab}
            onChanged={() => load({ quiet: true })} />}
          {reopened && <p className={blueprintStyles.note} role="status">
              {battleRoyale
                ? tt('console.reopenedRoyale', 'The tournament is open again. Finish it again once the results are right.')
                : tt('console.reopenedAgain', 'The tournament is open again. It ends once every match has a result.')}
            </p>}
          {decided && (runsIt || helps) && <ActionsList
            tournamentRef={tournament.tournament_id || tournament.id}
            token={token} slug={tournament.slug} onOpenTab={openTab}
            onOpenMatch={isLeague ? undefined : setOpenMatch}
            extra={extra} battleRoyale={battleRoyale}
            canPlace={holds('place') && !over} lobbiesDue={lobbiesDue} />}

          {/* Sub-tab nav. A helper sees the tabs their permissions open: a tab
              they cannot use is a control the API would refuse. */}
          <div className={styles.tabBar} ref={tabsRef}>
            {TABS.filter(t => visibleTabs.includes(t.id))
              .map(t => <button key={t.id} type="button" aria-pressed={shown === t.id} className={`${styles.tabBtn} ${shown === t.id ? styles.tabBtnActive : ''}`} onClick={() => openTab(t.id)}>{tx(t.label)}</button>)}
          </div>

          {/* Every tab's panels in one column with one gap. Each panel used to
              bring its own margin or none, so some tabs butted two panels
              together (CEO, 4 December 2026, inbox 612: "shouldnt there be
              proper spacing?"). The spacing between panels is the tab's. */}
          <div className={styles.tabBody}>
            {/* Read again when the tournament moves on: it keeps its own copy. */}
            {shown === 'actions' && <ActionsPanel key={tournament.status} slug={slug} embedded onChanged={() => load({ quiet: true })}
                onOpenTab={openTab} drawn={drawn} battleRoyale={battleRoyale} cancelRefusal={access?.cancel_refusal || null}
                mayOwn={mayOwn}>
              {/* Who helps run it, and with what (P7). The organiser's alone:
                  a helper never adds or changes another. */}
              {access?.may_own && (
                <StaffPanel tournamentRef={tournament.slug || tournament.tournament_id} token={token} />
              )}
              {/* Repeats (inbox 665): the same blueprint the create wizard makes. */}
              {ownsIt && <RepeatsPanel slug={tournament.slug} token={token} />}
            </ActionsPanel>}
            {shown === 'match-control' && <>
              {/* Entering results, and who may. A league tie is one game per
                  seat and is decided on total goals, so it gets its own
                  screen; a knockout match is one score. Both are here, and a
                  scorekeeper the organiser named sees this tab and no other. */}
              {/* A battle royale's lobbies, rooms and results (CEO, 28 September
                  2026). Renders nothing for a tournament with no battle royale. */}
              <BattleRoyaleConsole tournamentRef={tournament.slug || tournament.tournament_id} token={token}
                                   gameTitle={tournament.game || ''} showToast={showToast}
                                   cancelled={tournament.status === 'cancelled'}
                                   onChanged={() => load({ quiet: true })} />
              {/* Entering results is the results desk's part ('report'); a
                  helper here for the battle royale's lobbies or seats alone
                  is not shown it. */}
              {holds('report') && (
                <MatchControlPanel tournamentRef={reference} matches={matches} token={token} showToast={showToast} onSaved={() => load({ quiet: true })} isLeague={isLeague}
                                   onOpenMatch={setOpenMatch} over={over}
                                   hideWhenEmpty={formatKey(tournament.bracket_type || tournament.format) === 'battle_royale'}
                                   format={tournament.bracket_type || tournament.format} />
              )}
              {/* The venue's running order: the organiser's, once there are
                  matches to put in it. */}
              {access?.can_manage && matches.length > 0 && !over && (
                <RunningOrder tournamentId={tournament.tournament_id} token={token} />
              )}
              {/* The stations matches are played on, and each one's phone page
                  (build list B6): one line under the matches. */}
              {!over && <StationsPanel tournamentRef={tournament.slug || tournament.tournament_id}
                                       tournamentSlug={tournament.slug || tournament.tournament_id}
                                       token={token} showToast={showToast} canRecord={holds('report')}
                                       canManage={Boolean(access?.can_manage)} />}
            </>}
            {shown === 'lineup' && <>
              {/* The organiser's half: when lineups open and close. Above the
                  picker because the deadline governs it. */}
              {access?.can_manage && !over && (
                <LineupRulesPanel tournamentRef={tournament.slug || tournament.tournament_id}
                                  token={token} showToast={showToast}
                                  onChanged={() => setLineupEpoch((n) => n + 1)} />
              )}
              {/* And WHAT a squad must satisfy, which is a different thing from
                  when it is due. Until this is saved once, the API refuses
                  every submission and says the organiser has not set the rules
                  yet - so with no screen here, EAFC squads could not be
                  submitted on any tournament at all. */}
              {access?.can_manage && !over && (
                <SquadRulesPanel tournamentRef={tournament.slug || tournament.tournament_id}
                                 token={token} showToast={showToast} />
              )}
              {/* Who has submitted and who has not, which is the question worth
                  asking in the hour before a deadline, and accepting or sending
                  back what came in. `key` so a decision here reopens the
                  organiser's own picker below: an organiser who also plays
                  would otherwise go on seeing "waiting for the organiser" after
                  they had just decided it. */}
              {access?.can_manage && (
                <SubmittedLineups key={`squads-${lineupEpoch}`}
                                  tournamentRef={tournament.slug || tournament.tournament_id}
                                  token={token} showToast={showToast}
                                  onDecided={() => setLineupEpoch((n) => n + 1)} />
              )}
              {/* `key` so turning lineups on above genuinely reopens this,
                  rather than leaving a picker that says the tournament is not
                  using lineups next to the switch that just enabled them. */}
              <LineupPicker key={`lineup-${lineupEpoch}`}
                            tournamentRef={tournament.slug || tournament.tournament_id}
                            token={token} showToast={showToast}
                            onSubmitted={() => setLineupEpoch((n) => n + 1)} />
            </>}
            {shown === 'participants' && <ParticipantsPanel participants={participants}
                                                         onDecide={visibleTabs.includes('actions') ? () => openTab('actions') : null} />}
            {shown === 'pictures' && <PlayerPicturesPanel tournamentRef={tournament.slug || tournament.tournament_id}
                                                         token={token} participants={participants} />}
            {shown === 'invitations' && <>
              {/* A helper who places entrants has no Actions tab, where the
                  organiser answers these (743). */}
              {!visibleTabs.includes('actions') && <ClaimsQueue tournamentId={tournament.slug || tournament.tournament_id}
                                                              token={token} onChanged={() => load({ quiet: true })} />}
              <InvitationsPanel tournamentRef={tournament.slug || tournament.tournament_id} token={token} showToast={showToast} />
              {/* Putting somebody in directly, and squads made of players from
                  several clubs. On this tab because it is the same job: an
                  organiser deciding who is in. */}
              <SquadsPanel tournamentRef={tournament.slug || tournament.tournament_id} token={token} showToast={showToast} onChanged={() => load({ quiet: true })} />
              {/* Players registered somewhere else, from a file or a paste
                  (inbox 608-8). Same job, same tab. */}
              <ImportPanel tournamentRef={tournament.slug || tournament.tournament_id} token={token} showToast={showToast} onChanged={() => load({ quiet: true })} />
            </>}
            {shown === 'brackets' && <>
              {/* Places waiting to go to, or come from, another tournament. */}
              {holds('place') && <FeedsReady tournamentRef={reference} token={token} over={over}
                                             showToast={showToast} onChanged={() => load({ quiet: true })} />}
              {battleRoyale && !staged && !drawn && !over && <p className={blueprintStyles.note}>
                  {tt('br.onMatchControl', 'Lobbies are set up and drawn on Match Control.')}{' '}
                  <button type="button" className={styles.outlineBtn} onClick={() => {
                    openTab('match-control');
                    bringIntoView('[data-goto="br-setup"] || [data-goto="br"]');
                  }}>{tt('actions.toMatches', 'Open Match Control')}</button>
                </p>}
              {/* Where a one-format bracket is made, and nowhere else. */}
              {boxState && holds('place') && (
                <DrawBox tournament={tournament} participants={participants} tournamentRef={reference}
                         token={token} isDraft={boxState === 'draft'} canEdit={runsAll}
                         onDrawn={() => load({ quiet: true })} />
              )}
              {/* What shape the whole thing is, above the bracket it produces:
                  groups into a playoff, Swiss into a top cut. The backend has
                  composed tournaments out of stages since the catalogue learned
                  which format can feed which, and no screen ever read it. */}
              {/* A cancelled one that was never drawn has no plan to read. */}
              {tournament.status === 'cancelled' && !drawn
                ? <p className={styles.panelSub}>{tt('match.nonePlayed', 'Nothing was played here.')}</p>
                : <StagesPanel tournamentRef={tournament.slug || tournament.tournament_id}
                               token={token}
                               can={{ structure: can(access, 'structure'), place: can(access, 'place'),
                                      manage: Boolean(access?.can_manage) }}
                               showToast={showToast} onChanged={() => load({ quiet: true })} />}
              {/* The organiser's game settings (B5): half length, team rating,
                  shown to players or kept to the staff, and a different
                  value for a stage or round. The structure's job. */}
              {can(access, 'structure') && (
                <GameSettingsPanel tournamentRef={tournament.slug || tournament.tournament_id}
                                   token={token} showToast={showToast} over={over} />
              )}
              {/* Who is where inside the drawn bracket: swap, replace, and the
                  record of every change after the start (inbox 452). Placing
                  entrants ('place'); the doors refuse anybody else too. */}
              {can(access, 'place') && drawn && !battleRoyale && (
                <BracketEditTools tournamentRef={tournament.slug || tournament.tournament_id}
                                  token={token} showToast={showToast} over={over}
                                  onChanged={() => load({ quiet: true })} />
              )}
              {/* A result recorded here can finish the tournament; the
                  header has to hear about it (it kept "live" until a reload). */}
              {justDrawn && hasBracket && !over && <p className={blueprintStyles.note} role="status" data-goto="drawn">
                  {tt('console.drawn', 'The bracket is drawn. Results are recorded on Match Control.')}{' '}
                  <button type="button" className={styles.outlineBtn} onClick={() => {
                    openTab('match-control');
                    bringIntoView('[data-goto="matches"]');
                  }}>{tt('actions.toMatches', 'Open Match Control')}</button>
                </p>}
              {hasBracket && <BracketVisualizer tournamentId={tournament.slug || tournament.tournament_id}
                                 tournamentRef={tournament.slug || tournament.tournament_id} token={token}
                                 onChanged={() => load({ quiet: true })} path={false} />}
            </>}
            {shown === 'run-of-show' && (
              <RunOfShowPanel kind="tournament"
                              ownerRef={tournament.slug || tournament.tournament_id}
                              token={token} showToast={showToast} />
            )}
            {shown === 'production' && <>
              <CrowdGamesLink tournament={tournament.slug || tournament.tournament_id} />
              {/* The studio and the organiser's own overlay files, in one grid. */}
              <StudioPanel tournamentRef={tournament.slug || tournament.tournament_id}
                           showToast={showToast} tabsRef={tabsRef} />
            </>}
            {shown === 'website' && <TournamentEmbedPanel tournament={tournament} token={token}
                                                          showToast={showToast} canManage={!!access?.can_manage} />}
            {shown === 'reminders' && <>
              <RemindersPanel tournamentId={tournament.tournament_id} token={token} showToast={showToast} />
              {/* Discord announcements, beside the reminders, because they are
                  the same job: telling people something is happening. Same
                  component the event console mounts. */}
              {access?.can_manage && (
                <DiscordChannels kind="tournament"
                                 reference={tournament.slug || tournament.tournament_id}
                                 token={token} showToast={showToast} />
              )}
            </>}
            {shown === 'money' && (
              mayOwn
                ? <MoneyPanel tournamentRef={tournament.slug || tournament.tournament_id} token={token} showToast={showToast} />
                : <p className={styles.panelSub}>{tt('money.organiserOnly', 'Only the organiser can see the money on this tournament.')}</p>
            )}
            {shown === 'stats' && <>
                {/* How the league table is worked out, above the MVP metrics:
                    the table is what everybody looks at, the awards are what
                    an organiser decides afterwards. */}
                <LeagueScoring tournamentId={tournament.tournament_id} token={token}
                               entrants={(participants || []).map(p => p.name || p.team_name || p.username).filter(Boolean)} />
                <StatsPanel tournamentId={tournament.tournament_id} matches={matches} token={token} showToast={showToast} />
              </>}
            {shown === 'game' && (
              access?.can_manage
                ? <StudioConnectPanel tournamentRef={tournament.slug || tournament.tournament_id} showToast={showToast} />
                : <p className={styles.panelSub}>{tt('partners.studioConnect.organiserOnly', 'Only the organiser can connect this tournament to a game.')}</p>
            )}
          </div>
        </div>
      </main>

      <BottomMenu />
      <LeaveAsk />

      {openMatch && decided && <MatchRoom matchId={openMatch} tournamentRef={reference} token={token}
                                          canRecord={holds('report')} onClose={closeMatch}
                                          // Quiet, so the console refreshes underneath
                                          // the room instead of blanking it away.
                                          onChanged={() => { load({ quiet: true }); }} />}

      {toast && <div className={styles.toast}>{toast}</div>}
    </div>;
};

/* ──────────────── PLAYER STATS AND THE MVP ──────────────── */

// What counts as a good game here, what each player did, and who wins.
//
// The weights are shown while the organiser edits them, because the score is
// the sum of value times weight and somebody setting a weight of 0.001 for
// damage should see why: damage is counted in thousands and would otherwise
// drown every other metric.
//
// An award that goes against the table has to carry a reason. "The numbers
// said X and the organiser chose Y" is a fact somebody will ask about, and the
// reason is what makes it a decision rather than a surprise.
const StatsPanel = ({ tournamentId, matches, token, showToast }) => {
  const tt = useT();
  const [metrics, setMetrics] = useState([]);
  const [isDefault, setIsDefault] = useState(true);
  const [catalogue, setCatalogue] = useState([]);
  const [table, setTable] = useState([]);
  const [award, setAward] = useState(null);
  const [busy, setBusy] = useState(false);
  const [matchId, setMatchId] = useState('');
  const [player, setPlayer] = useState('');
  const [entry, setEntry] = useState({});
  const [overrideTo, setOverrideTo] = useState('');
  const [overrideWhy, setOverrideWhy] = useState('');

  useUnsaved(Boolean(player.trim() || overrideTo.trim() || Object.values(entry).some(v => v !== '')),
    { discard: () => { setPlayer(''); setEntry({}); setOverrideTo(''); setOverrideWhy(''); } });

  const load = useCallback(async ({ quiet = false } = {}) => {
    if (!token || !tournamentId) return;
    try {
      const [m, v] = await Promise.all([
        fetch(`${API}/tournament/${tournamentId}/metrics/`, {
          headers: { Authorization: `Bearer ${token}` },
        }).then(r => r.json()).catch(() => ({})),
        fetch(`${API}/tournament/${tournamentId}/mvp/`)
          .then(r => r.json()).catch(() => ({})),
      ]);
      setMetrics(m?.data?.metrics || []);
      setIsDefault(m?.data?.is_default !== false);
      setCatalogue(m?.data?.catalogue || []);
      setTable(v?.data?.table || []);
      setAward(v?.data?.award || null);
    } catch {
      // A panel that cannot load still has to render rather than spin.
      setMetrics([]);
    }
  }, [tournamentId, token]);

  // The organiser console during a live tournament. Scores, registrations
  // and check-ins all move while this is open, and it only ever loaded once.
  useAutoRefresh(() => load({ quiet: true }));

  useEffect(() => { load(); }, [load]);

  const saveMetrics = async next => {
    setBusy(true);
    try {
      const res = await fetch(`${API}/tournament/${tournamentId}/metrics/`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ metrics: next }),
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok && body.status === 'success') { await load(); return true; }
      showToast(apiMessage(tt, body, 'api.failed', 'Failed.'));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const addMetric = key => saveMetrics([
    ...metrics.map(m => ({ key: m.key, weight: m.weight })),
    { key },
  ]);

  const removeMetric = key => saveMetrics(
    metrics.filter(m => m.key !== key).map(m => ({ key: m.key, weight: m.weight })));

  const setWeight = (key, weight) => saveMetrics(
    metrics.map(m => ({ key: m.key, weight: m.key === key ? weight : m.weight })));

  // The order is the tiebreak, so moving a row up is a real setting and not a
  // cosmetic sort.
  const move = (index, by) => {
    const next = [...metrics];
    const target = index + by;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    saveMetrics(next.map(m => ({ key: m.key, weight: m.weight })));
  };

  const recordLine = async () => {
    const stats = {};
    Object.entries(entry).forEach(([key, value]) => {
      if (value !== '' && value !== null && value !== undefined) {
        stats[key] = Number(value);
      }
    });
    if (!matchId || !player.trim() || !Object.keys(stats).length) return;
    setBusy(true);
    try {
      const res = await fetch(
        `${API}/tournament/${tournamentId}/matches/${matchId}/stats/`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ players: [{ player: player.trim(), stats }] }),
        });
      const body = await res.json().catch(() => ({}));
      if (res.ok && body.status === 'success') {
        showToast(tt('stats.recorded', 'Recorded.'));
        setPlayer('');
        setEntry({});
        await load();
        return;
      }
      showToast(apiMessage(tt, body, 'api.failed', 'Failed.'));
    } finally {
      setBusy(false);
    }
  };

  const makeAward = async () => {
    setBusy(true);
    try {
      const payload = overrideTo.trim()
        ? { player: overrideTo.trim(), reason: overrideWhy.trim() }
        : {};
      const res = await fetch(`${API}/tournament/${tournamentId}/mvp/award/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(payload),
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok && body.status === 'success') {
        showToast(tt('stats.awarded', 'Award recorded.'));
        setOverrideTo('');
        setOverrideWhy('');
        await load();
        return;
      }
      showToast(apiMessage(tt, body, 'api.failed', 'Failed.'));
    } finally {
      setBusy(false);
    }
  };

  const unused = catalogue.filter(c => !metrics.some(m => m.key === c.key));
  const overriding = overrideTo.trim()
    && (!table.length || table[0].username !== overrideTo.trim());

  return <div>
      <h2 className={styles.panelTitle}>{tt('stats.title', 'Player stats')}</h2>
      <p className={styles.panelSub}>
        {tt('stats.hint', 'What counts as a good game here, what each player did, and who wins. The score is every number times what you said it is worth, so the answer to "why them" is a row of figures rather than an opinion.')}
      </p>

      {/* -------------------------------------------------- what counts */}
      <h3 className={styles.statsHeading}>{tt('stats.whatCounts', 'What counts')}</h3>
      {isDefault && <p className={styles.remindCount}>
        {tt('stats.usingDefaults', 'These are suggestions for this game. Change any of them and they become yours.')}
      </p>}

      <div className={styles.statMetrics}>
        {metrics.map((m, index) => <div key={m.key} className={styles.statMetric}>
            <span className={styles.statMetricName}>{metricLabel(tt, m)}</span>
            <input
              className={styles.statWeight}
              type="number"
              step="0.001"
              defaultValue={m.weight}
              aria-label={tt('stats.weightFor', 'What one {metric} is worth').replace('{metric}', metricLabel(tt, m))}
              onBlur={e => {
                const next = Number(e.target.value);
                if (!Number.isNaN(next) && next !== m.weight) setWeight(m.key, next);
              }} />
            <button type="button" className={styles.smallBtn} disabled={busy || index === 0}
                    aria-label={tt('stats.moveUp', 'Move up')}
                    onClick={() => move(index, -1)}>↑</button>
            <button type="button" className={styles.smallBtn} disabled={busy || index === metrics.length - 1}
                    aria-label={tt('stats.moveDown', 'Move down')}
                    onClick={() => move(index, 1)}>↓</button>
            <button type="button" className={styles.smallBtnRed} disabled={busy}
                    aria-label={tt('stats.remove', 'Stop counting this')}
                    onClick={() => removeMetric(m.key)}>×</button>
          </div>)}
      </div>
      <p className={styles.remindCount}>
        {tt('stats.orderIsTiebreak', 'The order is the tiebreak: two players level on score are separated by the first metric in this list, then the second.')}
      </p>

      {unused.length > 0 && <div className={styles.newRowInline}>
        <select className={styles.modalInput} value="" disabled={busy}
                aria-label={tt('stats.addMetric', 'Count something else')}
                onChange={e => e.target.value && addMetric(e.target.value)}>
          <option value="">{tt('stats.addMetric', 'Count something else')}</option>
          {unused.map(c => <option key={c.key} value={c.key}>{metricLabel(tt, c)}</option>)}
        </select>
      </div>}

      {/* ------------------------------------------------- record a line */}
      <h3 className={styles.statsHeading}>{tt('stats.record', 'Record a stat line')}</h3>
      <div className={styles.newRowInline}>
        <select className={styles.modalInput} value={matchId}
                aria-label={tt('stats.match', 'Match')}
                onChange={e => setMatchId(e.target.value)}>
          <option value="">{tt('stats.pickMatch', 'Which match')}</option>
          {(matches || []).map(m => <option key={m.id} value={m.id}>
            {`R${m.round} M${m.match_number}: ${sideLabel(tt, m, 1, undefined, m.p1)} v ${sideLabel(tt, m, 2, undefined, m.p2)}`}
          </option>)}
        </select>
        <div className={styles.pickerCell}>
          <UserPicker value={player} onChange={setPlayer} token={token}
                      placeholder={tt('stats.player', 'Player username')} />
        </div>
      </div>
      <div className={styles.statEntry}>
        {metrics.map(m => <label key={m.key} className={styles.statField}>
            <span className={styles.statFieldLabel}>{metricLabel(tt, m)}</span>
            <input className={styles.statWeight} type="number"
                   step={m.decimals ? '0.1' : '1'}
                   value={entry[m.key] ?? ''}
                   onChange={e => setEntry({ ...entry, [m.key]: e.target.value })} />
          </label>)}
      </div>
      <button type="button" className={styles.btn}
              disabled={busy || !matchId || !player.trim()}
              onClick={recordLine}>
        {tt('stats.save', 'Record it')}
      </button>

      {/* -------------------------------------------------------- award */}
      <h3 className={styles.statsHeading}>{tt('stats.mvp', 'Most valuable player')}</h3>
      {award && <p className={styles.remindCount}>
        {tt('stats.currentAward', 'Currently {name}, on {score} points.')
          .replace('{name}', award.username)
          .replace('{score}', Number(award.score).toFixed(1))}
        {award.overridden ? ` ${tt('stats.wasOverridden', 'Chosen by you rather than by the table.')}` : ''}
      </p>}
      {!table.length ? <p className={styles.remindCount}>
          {tt('stats.noStatsYet', 'Record some stat lines and the table will fill in.')}
        </p>
        : <>
          <p className={styles.remindCount}>
            {tt('stats.topOfTable', 'Top of the table: {name}, {score} points.')
              .replace('{name}', table[0].username)
              .replace('{score}', Number(table[0].score).toFixed(1))}
          </p>
          <div className={styles.newRowInline}>
            <div className={styles.pickerCell}>
              <UserPicker value={overrideTo} onChange={setOverrideTo} token={token}
                          placeholder={tt('stats.orSomebodyElse', 'Or somebody else, by username')} />
            </div>
            {overriding && <input className={styles.modalInput} value={overrideWhy}
                   placeholder={tt('stats.why', 'Why them?')}
                   onChange={e => setOverrideWhy(e.target.value)} />}
          </div>
          {overriding && <p className={styles.remindCount}>
            {tt('stats.whyNeeded', 'A reason is required when the award does not go to the top of the table. It is what makes it a decision rather than a surprise.')}
          </p>}
          <button type="button" className={styles.btn}
                  disabled={busy || (overriding && !overrideWhy.trim())}
                  onClick={makeAward}>
            {tt('stats.award', 'Record the award')}
          </button>
        </>}
    </div>;
};

/* ──────────────── REMINDERS ──────────────── */

// Nudging entrants before they miss something.
//
// The counts are fetched before anything is offered, so an organiser sees "0
// entrants have not checked in" rather than pressing a button that reaches
// nobody. That is the same rule as everywhere else here: say what will happen
// before somebody spends the effort, not after.
const RemindersPanel = ({ tournamentId, token, showToast }) => {
  const tt = useT();
  const [audience, setAudience] = useState(null);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState({ subject: '', body: '' });
  // The diary: reminders set now for the platform to send later.
  const [scheduled, setScheduled] = useState([]);
  const [anchors, setAnchors] = useState([]);
  // Words typed and not sent or scheduled yet.
  const planned = useRef(null);
  const [plan, setPlan] = useState({
    kind: 'check_in', anchor: 'check_in_opens', offset_minutes: 60,
    subject: '', body: '',
  });

  if (!planned.current) planned.current = plan;
  useUnsaved(Boolean(draft.subject.trim() || draft.body.trim()
    || plan.subject !== planned.current.subject || plan.body !== planned.current.body),
    { discard: () => { setDraft({ subject: '', body: '' }); setPlan(planned.current); } });

  const load = useCallback(async ({ quiet = false } = {}) => {
    if (!token || !tournamentId) return;
    const auth = { Authorization: `Bearer ${token}` };
    try {
      const [a, s] = await Promise.all([
        fetch(`${API}/tournament/${tournamentId}/remind/audience/`, { headers: auth })
          .then(r => r.json()).catch(() => ({})),
        fetch(`${API}/tournament/${tournamentId}/remind/scheduled/`, { headers: auth })
          .then(r => r.json()).catch(() => ({})),
      ]);
      setAudience(a?.status === 'success' ? a.data : null);
      setScheduled(s?.data?.scheduled || []);
      setAnchors(s?.data?.anchors || []);
    } catch {
      // A panel that cannot count its audience still has to render, and the
      // buttons below explain themselves without it.
      setAudience(null);
    }
  }, [tournamentId, token]);

  // The organiser console during a live tournament. Scores, registrations
  // and check-ins all move while this is open, and it only ever loaded once.
  useAutoRefresh(() => load({ quiet: true }));

  useEffect(() => { load(); }, [load]);

  const send = async payload => {
    setBusy(true);
    try {
      const res = await fetch(`${API}/tournament/${tournamentId}/remind/`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok && body.status === 'success') {
        showToast(tt('run.remindSent', 'Sent to {n} people.')
          .replace('{n}', body.data.people));
        if (payload.kind === 'custom') setDraft({ subject: '', body: '' });
        await load();
        return;
      }
      showToast(apiMessage(tt, body, 'api.failed', 'Failed.'));
    } finally {
      setBusy(false);
    }
  };

  const schedule = async () => {
    setBusy(true);
    try {
      const res = await fetch(`${API}/tournament/${tournamentId}/remind/scheduled/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(plan),
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok && body.status === 'success') {
        showToast(tt('run.scheduled', 'Scheduled.'));
        setPlan({ ...plan, subject: '', body: '' });
        await load();
        return;
      }
      showToast(apiMessage(tt, body, 'api.failed', 'Failed.'));
    } finally {
      setBusy(false);
    }
  };

  const cancelScheduled = async (id) => {
    setBusy(true);
    try {
      const res = await fetch(
        `${API}/tournament/${tournamentId}/remind/scheduled/${id}/`,
        { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
      const body = await res.json().catch(() => ({}));
      if (res.ok && body.status === 'success') {
        showToast(tt('run.scheduleCancelled', 'Called off.'));
        await load();
        return;
      }
      showToast(apiMessage(tt, body, 'api.failed', 'Failed.'));
    } finally {
      setBusy(false);
    }
  };

  const checkInCount = audience?.check_in?.entrants ?? 0;
  const matchCount = audience?.match?.sides ?? 0;
  const usesCheckIn = audience?.check_in?.used !== false;

  return <div>
      <h2 className={styles.panelTitle}>{tt('run.tabReminders', 'Reminders')}</h2>
      <p className={styles.panelSub}>
        {tt('run.remindersHint', 'Nudge entrants before they miss something. Check-in skips anybody who has already checked in, and a match reminder names the opponent, the round and the time.')}
      </p>

      <div className={styles.remindGrid}>
        <div className={styles.remindCard}>
          <strong className={styles.remindTitle}>
            {tt('run.remindCheckIn', 'Remind them to check in')}
          </strong>
          <span className={styles.remindCount}>
            {!usesCheckIn
              ? tt('run.remindNoCheckIn', 'This tournament does not use check-in.')
              : tt('run.remindCheckInCount', '{n} entrants have not checked in')
                .replace('{n}', checkInCount)}
          </span>
          <button type="button" className={styles.btn} disabled={busy || !usesCheckIn || checkInCount === 0}
                  onClick={() => send({ kind: 'check_in' })}>
            {checkInCount === 0 && usesCheckIn
              ? tt('run.remindNobody', 'Nobody needs this one right now.')
              : tt('run.remindCheckIn', 'Remind them to check in')}
          </button>
        </div>

        <div className={styles.remindCard}>
          <strong className={styles.remindTitle}>
            {tt('run.remindMatch', 'Tell them who they play')}
          </strong>
          <span className={styles.remindCount}>
            {tt('run.remindMatchCount', '{n} sides still to play').replace('{n}', matchCount)}
          </span>
          <button type="button" className={styles.btn} disabled={busy || matchCount === 0}
                  onClick={() => send({ kind: 'match' })}>
            {matchCount === 0
              ? tt('run.remindNobody', 'Nobody needs this one right now.')
              : tt('run.remindMatch', 'Tell them who they play')}
          </button>
        </div>
      </div>

      {/* ------------------------------------------------ the diary ------ */}
      <div className={styles.remindCard} style={{ marginTop: '1rem' }}>
        <strong className={styles.remindTitle}>
          {tt('run.scheduleTitle', 'Set one to go out later')}
        </strong>
        <span className={styles.remindCount}>
          {tt('run.scheduleHint', 'Measured from the tournament rather than pinned to a date, so if you move the tournament the reminder moves with it.')}
        </span>

        <div className={styles.remindRow}>
          <select className={styles.modalInput} value={plan.kind}
                  aria-label={tt('run.scheduleWhat', 'What to send')}
                  onChange={e => setPlan({ ...plan, kind: e.target.value })}>
            <option value="check_in">{tt('run.remindCheckIn', 'Remind them to check in')}</option>
            <option value="match">{tt('run.remindMatch', 'Tell them who they play')}</option>
            <option value="custom">{tt('run.remindCustom', 'Send your own message')}</option>
          </select>

          <input className={styles.remindOffset} type="number" step="5"
                 aria-label={tt('run.scheduleMinutes', 'Minutes before')}
                 value={plan.offset_minutes}
                 disabled={plan.anchor === 'fixed'}
                 onChange={e => setPlan({ ...plan, offset_minutes: Number(e.target.value) })} />

          <select className={styles.modalInput} value={plan.anchor}
                  aria-label={tt('run.scheduleWhen', 'Measured from')}
                  onChange={e => setPlan({ ...plan, anchor: e.target.value })}>
            {(anchors.length ? anchors : [
              { value: 'check_in_opens', label: 'Check-in opening' },
              { value: 'check_in_closes', label: 'Check-in closing' },
              { value: 'tournament_start', label: 'The tournament start' },
            ]).filter(a => a.value !== 'fixed').map(a => (
              <option key={a.value} value={a.value}>
                {tt(`run.anchor_${a.value}`, a.label)}
              </option>
            ))}
          </select>
        </div>

        {plan.kind === 'custom' && <div className={styles.remindRow}>
          <input className={styles.modalInput} maxLength={140}
                 placeholder={tt('run.remindSubject', 'Subject')}
                 value={plan.subject}
                 onChange={e => setPlan({ ...plan, subject: e.target.value })} />
        </div>}
        {plan.kind === 'custom' && <textarea className={styles.remindBody} rows={3}
                  maxLength={2000}
                  placeholder={tt('run.remindBody', 'What do they need to know?')}
                  value={plan.body}
                  onChange={e => setPlan({ ...plan, body: e.target.value })} />}

        <button type="button" className={styles.btn}
                disabled={busy || (plan.kind === 'custom' && (!plan.subject.trim() || !plan.body.trim()))}
                onClick={schedule}>
          {tt('run.scheduleIt', 'Schedule it')}
        </button>

        {scheduled.length > 0 && <div className={styles.scheduleList}>
          {scheduled.map(row => <div key={row.id} className={styles.scheduleRow}>
            <span className={styles.scheduleWhat}>
              {row.kind === 'custom' ? row.subject
                : row.kind === 'match' ? tt('run.remindMatch', 'Tell them who they play')
                  : tt('run.remindCheckIn', 'Remind them to check in')}
            </span>
            <span className={styles.remindCount}>
              {row.cancelled_at ? tt('run.scheduleOff', 'Called off')
                : row.skipped_reason ? row.skipped_reason
                  : row.sent_at ? tt('run.scheduleSent', 'Sent to {n}').replace('{n}', row.people_reached)
                    : row.schedulable ? formatDateTime(row.due_at)
                      : tt('run.scheduleNoTime', 'Waiting for a start time')}
            </span>
            {!row.sent_at && !row.cancelled_at && <button type="button"
                    className={styles.smallBtnRed} disabled={busy}
                    aria-label={tt('run.scheduleCancel', 'Call it off')}
                    onClick={() => cancelScheduled(row.id)}>×</button>}
          </div>)}
        </div>}
      </div>

      <div className={styles.remindCard} style={{ marginTop: '1rem' }}>
        <strong className={styles.remindTitle}>
          {tt('run.remindCustom', 'Send your own message')}
        </strong>
        <input className={styles.modalInput} maxLength={140}
               placeholder={tt('run.remindSubject', 'Subject')}
               value={draft.subject}
               onChange={e => setDraft({ ...draft, subject: e.target.value })} />
        <textarea className={styles.remindBody} rows={4} maxLength={2000}
                  placeholder={tt('run.remindBody', 'What do they need to know?')}
                  value={draft.body}
                  onChange={e => setDraft({ ...draft, body: e.target.value })} />
        <span className={styles.remindCount}>
          {audience
            ? tt('run.remindToday', '{sent} of {limit} reminders sent today.')
              .replace('{sent}', audience.sent_today)
              .replace('{limit}', audience.daily_limit)
            : ''}
        </span>
        <button type="button" className={styles.btn}
                disabled={busy || !draft.subject.trim() || !draft.body.trim()}
                onClick={() => send({ kind: 'custom', ...draft })}>
          {tt('run.remindCustom', 'Send your own message')}
        </button>
      </div>
    </div>;
};

/* ──────────────── PARTICIPANTS ──────────────── */
const ParticipantsPanel = ({
  participants, onDecide
}) => {
  const tx = useTx();
  const tt = useT();
  if (!participants.length) {
    return <div>
        <h2 className={styles.panelTitle}>{tt("ui.participants.cd56", "Participants")}</h2>
        <p className={styles.panelSub}>{tt("ui.nobody.has.registered.tournament.50e0", "Nobody has registered for this tournament yet.")}</p>
      </div>;
  }
  return <div>
      <h2 className={styles.panelTitle}>{tt("ui.participants.1fd9", "Participants (")}{participants.filter((p) => !ENTRY_ENDED.includes(p.status)).length})</h2>
      {/* The list says who is waiting, so it opens the place that lets them in. */}
      {onDecide && participants.some((p) => p.status === 'pending') && (
        <button type="button" className={`${styles.btn} ${styles.decideBtn} grnBTN`} onClick={onDecide}>
          {tt('participants.decide', 'Accept or decline who is waiting')}
        </button>
      )}
      <div className={styles.partTable}>
        <div className={styles.partTableHeader}>
          <span>{tt("ui.seed.32fe", "Seed")}</span>
          <span>{tt("ui.participant.a773", "Participant")}</span>
          <span>{tt("ui.type.3deb", "Type")}</span>
          <span>{tt("ui.status.bae7", "Status")}</span>
          <span>{tt("ui.entry.fee.28b4", "Entry fee")}</span>
        </div>
        {participants.map((p, i) => <div key={p.registration_id} className={styles.partTableRow}>
            <span className={styles.seedCell}>#{i + 1}</span>
            <span className={styles.partTeamName}>{p.participant?.name || '-'}</span>
            <span className={styles.partCaptain}>{p.type}</span>
            <span className={`${styles.partStatusBadge} ${styles[`partStatus_${p.status}`] || ''}`}>{entryStatusLabel(tt, p.status_said || p.status)}</span>
            <span className={styles.partCaptain}>{p.entry_fee_paid ? 'Paid' : tx("Not paid")}</span>
          </div>)}
      </div>
      <p className={styles.panelSub} style={{
      marginTop: '1rem'
    }}>
        {tt("ui.disqualifications.are.handled.by.3733", "Disqualifications are handled by platform admins from the admin console, so they are\n        recorded in the audit trail.")}
      </p>
    </div>;
};

const Manage = () => <Suspense fallback={<div style={{
  minHeight: '100vh',
  backgroundColor: '#131316'
}} />}>
    <ManageContent />
  </Suspense>;
// The old `?id=` address. It renders nothing itself any more: it resolves the
// record, learns its name, and replaces itself with the named address. The
// component above is still the one implementation - `/tournaments/[slug]/manage` imports it.
//
// Kept rather than deleted because this address has been shared and
// bookmarked, and the slug rule says every address a thing has ever had keeps
// working. See src/components/legacy-id-route/LegacyIdRoute.js.
const ManageLegacy = () => (
  <Suspense fallback={<div style={{ minHeight: '100vh', backgroundColor: '#131316' }} />}>
    <LegacyIdRoute
      resolve={async (id, token) => {
        const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/tournament/view-tournament/${id}/`, { headers: authHeader(token) });
      const body = await res.json().catch(() => null);
      // Two shapes, because the two endpoints answer differently: an event
      // nests under `data.event`, a tournament sits directly on `data`.
      // Reading only the nested one sent every tournament to the fallback
      // listing instead of to the tournament, which is a redirect that looks
      // like it worked.
      return body?.data?.slug || body?.data?.tournament?.slug || null;
      }}
      to={slug => `/tournaments/${encodeURIComponent(slug)}/manage`}
      fallback="/tournaments/my-tournaments"
    />
  </Suspense>
);

export default ManageLegacy;

// Rendered by `/tournaments/<slug>/manage`, which is where every organiser link
// in the app actually points.
export { ManageContent };