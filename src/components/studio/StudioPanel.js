'use client';

// The operator's console: start a broadcast, copy the URLs, put graphics on air.
//
// CEO, 1 September 2026: "it'll be like a production studio for any organizer
// who can pay for it." And on 2 September, after the audit found it built for
// tournaments only: "i want the production studio built with a very strong
// background."
//
// One panel for both things V-ENT runs. `kind` is 'tournament' or 'event';
// the routes, the session, the URLs and the feed are the same shape, and the
// server says which graphics this broadcast may use. A second copy of this
// for events would have drifted from this one inside a week.
//
// ## What this screen is for
//
// Somebody is running a live broadcast. They are watching a match or a stage,
// not this page. So: what is on air comes first, the one link OBS needs sits
// beside it, every overlay (ours and uploaded) is a tile in one grid, and what
// is used once in a while stays closed (production audit, inbox 715 to 719).

import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { useSession } from 'next-auth/react';
import { useT } from '@/i18n/LanguageProvider';
import { EXPLAINER_KEYS } from '@/lib/explainers';
import { explainerWords } from '@/components/format-explainer/FormatExplainer';
import { apiMessage } from '@/lib/apiMessage';
import OverlayPreview from './OverlayPreview';
import { PAGE_PREVIEWS } from '@/lib/previewSlots';
import StudioMedia from './StudioMedia';
import GraphicSettings from './GraphicSettings';
import Fold from './Fold';
import Tile from './Tile';
import { OnAirNow, ObsCard } from './OnAirNow';
import PinLinkMenu from '@/components/overlays/PinLinkMenu';
import PromptBox from '@/components/overlays/PromptBox';
import { AddOverlay, UploadSettings, Vocabulary, useOverlays, warningsOf } from '@/components/overlays/OverlaysPanel';
import KitScreen from '@/components/overlays/KitScreen';
import ConsoleShelf from '@/components/overlays/ConsoleShelf';
import { takeAsked } from '@/components/overlays/addTemplate';
import { LeaveAsk, askToLeave } from '@/components/overlays/leaveGuard';
import DesignedCanvas from './DesignedCanvas';
import { groupKinds } from './studioGroups';
import { fuzzyMatches } from '@/lib/fuzzy';
import { isDesigned } from '@/lib/overlays';
import styles from './studio-panel.module.css';
import grid from './production.module.css';
import { formatDate, formatDateTime } from '@/lib/datetime';

const API = process.env.NEXT_PUBLIC_API_URL;

/** One permanent address with its Copy button. */
function LinkRow({ name, url, copied, onCopy, copyLabel, copiedLabel }) {
  return (
    <div className={styles.layerUrlRow}>
      {name ? <span className={styles.layerName}>{name}</span> : null}
      <p className={styles.elUrl}>{url}</p>
      <button type="button" className={styles.copyBtn} onClick={() => onCopy(url)}>
        {copied ? copiedLabel : copyLabel}
      </button>
    </div>
  );
}

//: How often a preview plays its load-in again. Matches the uploaded overlays
//: deliberately: two panels on one screen replaying at different rates reads
//: as one of them being broken.
const PREVIEW_REPLAY_MS = 10000;

/** `target` with the permanent links of `from`: a session or a links answer. */
const withLinks = (target, from) => (target ? {
  ...target,
  program_url: from.program_url,
  permanent_urls: from.permanent_urls,
  permanent_slot_urls: from.permanent_slot_urls,
  permanent_portrait_slot_urls: from.permanent_portrait_slot_urls,
} : target);

const fieldsFor = (tt) => ({
  scorebar: [
    { key: 'home', label: tt('studio.f.home', 'Home team'), placeholder: 'Nigeria' },
    { key: 'away', label: tt('studio.f.away', 'Away team'), placeholder: 'Ghana' },
    { key: 'home_score', label: tt('studio.f.homeScore', 'Home score'), placeholder: '0', numeric: true },
    { key: 'away_score', label: tt('studio.f.awayScore', 'Away score'), placeholder: '0', numeric: true },
    { key: 'caption', label: tt('studio.f.captionLabel', 'Caption'), placeholder: 'Aggregate, leg 2' },
    // The running aggregate beside the live score, and which of the two
    // match-ups this is. Both are left blank by default and worked out from
    // the fixture that is live, because during a fixture that is the answer
    // the operator wants and typing it again every twenty minutes is how a
    // wrong seat number ends up on air.
    { key: 'seat',
      label: tt('studio.f.seat', 'Which seat'),
      choices: [
        { value: '', label: tt('studio.opt.auto', 'Work it out') },
        { value: '1', label: tt('studio.opt.seat1', 'Seat 1') },
        { value: '2', label: tt('studio.opt.seat2', 'Seat 2') },
      ] },
    { key: 'show_aggregate',
      label: tt('studio.f.showAggregate', 'Show the aggregate'),
      choices: [
        { value: '', label: tt('studio.opt.auto', 'Work it out') },
        { value: 'yes', label: tt('studio.opt.yes', 'Yes') },
        { value: 'no', label: tt('studio.opt.no', 'No') },
      ] },
  ],
  standings: [
    // Which of the two live tables. An aggregate format keeps a nations table
    // and a players table at once and they are different shapes, so this is a
    // choice rather than a text box: an operator mid-broadcast should not be
    // able to mistype the name of a table.
    { key: 'table',
      label: tt('studio.f.whichTable', 'Which table'),
      choices: [
        { value: 'nations', label: tt('studio.opt.nations', 'Nations') },
        { value: 'players', label: tt('studio.opt.players', 'Players') },
      ] },
    { key: 'title', label: tt('studio.f.heading', 'Heading'), placeholder: 'Group standings' },
    { key: 'limit', label: tt('studio.f.rows', 'How many rows'), placeholder: '10', numeric: true },
  ],
  lower_third: [
    { key: 'title', label: tt('studio.f.name', 'Name'), placeholder: 'Temi Adeyemi' },
    { key: 'subtitle', label: tt('studio.f.underIt', 'Under it'), placeholder: 'Nigeria, seat 1' },
  ],
  player_card: [
    { key: 'player', label: tt('studio.f.player', 'Player'), placeholder: 'demo_zainab' },
  ],
  sponsors: [
    { key: 'title', label: tt('studio.f.heading', 'Heading'), placeholder: 'With thanks to' },
  ],
  programme: [
    { key: 'title', label: tt('studio.f.heading', 'Heading'), placeholder: 'Today' },
    { key: 'limit', label: tt('studio.f.rows', 'How many rows'), placeholder: '6', numeric: true },
  ],
  media: [
    { key: 'tag', label: tt('studio.f.mediaTag', 'Or a word to find it by'), placeholder: 'walkon' },
    { key: 'caption', label: tt('studio.f.caption', 'Words on top of it'), placeholder: 'Goal of the week' },
    { key: 'caption_from', label: tt('studio.f.captionFrom', 'Or a live value'), placeholder: 'team.name' },
    { key: 'caption_after_ms', label: tt('studio.f.captionAfter', 'Words appear after (ms)'), placeholder: '0', numeric: true },
  ],
  squad_depth: [
    { key: 'player', label: tt('studio.f.whosSquad', 'Whose squad'), placeholder: 'demo_zainab' },
  ],
  now_next: [],
  doors: [],
  // What the ticker reads: the table or the programme as before, or the list
  // of what just happened (P1e).
  ticker: [
    { key: 'source',
      label: tt('studio.f.tickerReads', 'What it reads'),
      choices: [
        { value: '', label: tt('studio.opt.tableOrProgramme', 'The table, or the programme') },
        { value: 'happenings', label: tt('studio.opt.happenings', 'What just happened') },
      ] },
  ],
  // Blank is the stage being played. A name picks another (P1e).
  bracket: [
    { key: 'stage', label: tt('studio.f.whichStage', 'Which stage'), placeholder: 'Playoff' },
  ],
  // Which format the explainer plays (inbox 476): the tournament's own by
  // default, read from the feed, or any of them picked here. An event has no
  // format of its own, so this is how an event's stream explains one.
  explainer: [
    { key: 'format',
      label: tt('explainer.f.format', 'Which format'),
      choices: [
        { value: '', label: tt('explainer.opt.own', 'This tournament’s format') },
        ...EXPLAINER_KEYS.map((k) => ({ value: k, label: explainerWords(tt, k).title })),
      ] },
    { key: 'loop',
      label: tt('explainer.f.loop', 'When it ends'),
      choices: [
        { value: '', label: tt('explainer.opt.again', 'Play it again after a pause') },
        { value: 'no', label: tt('explainer.opt.once', 'Stay on the last picture') },
      ] },
  ],
  // The Rivalry Series set. Every fixture field is optional on purpose: blank
  // means the fixture that is live, which is what somebody with one hand on
  // the mixer wants, and what the graphics work out for themselves.
  fixture_card: [
    { key: 'fixture_id', label: tt('studio.f.fixture', 'Which fixture'), placeholder: tt('studio.opt.auto', 'Work it out') },
    { key: 'title', label: tt('studio.f.heading', 'Heading'), placeholder: 'Matchday 3' },
  ],
  fixture_result: [
    { key: 'fixture_id', label: tt('studio.f.fixture', 'Which fixture'), placeholder: tt('studio.opt.auto', 'Work it out') },
  ],
  match_result: [
    { key: 'fixture_id', label: tt('studio.f.fixture', 'Which fixture'), placeholder: tt('studio.opt.auto', 'Work it out') },
    { key: 'seat',
      label: tt('studio.f.seat', 'Which seat'),
      choices: [
        { value: '', label: tt('studio.opt.auto', 'Work it out') },
        { value: '1', label: tt('studio.opt.seat1', 'Seat 1') },
        { value: '2', label: tt('studio.opt.seat2', 'Seat 2') },
      ] },
  ],
  head_to_head: [
    { key: 'left', label: tt('studio.f.leftPlayer', 'Player on the left'), placeholder: 'demo_zainab' },
    { key: 'right', label: tt('studio.f.rightPlayer', 'Player on the right'), placeholder: 'demo_kwame' },
  ],
  // The four off the CEO's stream elements sheet, 4 September. The desk names a
  // caster rather than a competitor, so the role comes first: on a desk the
  // role is what identifies the person.
  desk_lower_third: [
    { key: 'role', label: tt('studio.f.role', 'Role'), placeholder: 'Analyst' },
    { key: 'name', label: tt('studio.f.name', 'Name'), placeholder: 'Temi Adeyemi' },
    { key: 'nation', label: tt('studio.f.nation', 'Where they are from'), placeholder: 'Nigeria' },
  ],
  matchday: [
    { key: 'day', label: tt('studio.f.whichDay', 'Which day'), placeholder: tt('studio.opt.auto', 'Work it out') },
    { key: 'results',
      label: tt('studio.f.showResults', 'With the results'),
      choices: [
        { value: '', label: tt('studio.opt.auto', 'Work it out') },
        { value: 'yes', label: tt('studio.opt.yes', 'Yes') },
        { value: 'no', label: tt('studio.opt.no', 'No') },
      ] },
    { key: 'rows', label: tt('studio.f.rows', 'How many rows'), placeholder: '5', numeric: true },
  ],
  analyst_desk: [
    { key: 'label', label: tt('studio.f.frameLabel', 'Label'), placeholder: 'The desk' },
    { key: 'note', label: tt('studio.f.frameNote', 'Under it'), placeholder: 'Analysts' },
  ],
  play_area: [
    { key: 'label', label: tt('studio.f.frameLabel', 'Label'), placeholder: 'Live play' },
    { key: 'note', label: tt('studio.f.frameNote', 'Under it'), placeholder: 'Seat 1' },
  ],
  // Edited in OverlayDesigner, not with these fields.
  starting_soon: [],
  transition: [],
  brb: [],
  stream_ended: [],
  champions: [],
  streamer_single: [],
  streamer_double: [],
  streamer_gameplay: [],
  name_tag: [],
  match_lower_third: [],
  title_card: [],
  versus_card: [],
  award_card: [],
  corner_bug: [],
  stat_counter: [],
  crowd_game: [],
  social_post: [],
  break_screen: [
    { key: 'title', label: tt('studio.f.title', 'Title'), placeholder: 'Be right back' },
    { key: 'subtitle', label: tt('studio.f.underIt', 'Under it'), placeholder: 'Group B starts shortly' },
    { key: 'until', label: tt('studio.f.until', 'Counting down to'), placeholder: '2026-09-04T18:30' },
  ],
  award: [
    { key: 'title', label: tt('studio.f.title', 'Title'), placeholder: 'Player of the day' },
    { key: 'name', label: tt('studio.f.awardName', 'Who won it'), placeholder: 'Temi Adeyemi' },
    { key: 'detail', label: tt('studio.f.awardDetail', 'Why they won it'), placeholder: '7 goals, 3 wins' },
    { key: 'picture', label: tt('studio.f.awardPicture', 'Picture address'), placeholder: 'https://' },
  ],
  intro: [
    { key: 'title', label: tt('studio.f.title', 'Title'), placeholder: 'Rivalry Series' },
    { key: 'subtitle', label: tt('studio.f.underIt', 'Under it'), placeholder: 'Day 1' },
  ],
  outro: [
    { key: 'title', label: tt('studio.f.title', 'Title'), placeholder: 'Thanks for watching' },
    { key: 'subtitle', label: tt('studio.f.underIt', 'Under it'), placeholder: 'Back tomorrow, 4pm' },
  ],
});

const labelsFor = (tt) => ({
  squad_depth: tt('studio.l.squadDepth', 'Squad depth'),
  scorebar: tt('studio.kind.scorebar', 'Score bar'),
  standings: tt('studio.kind.standings', 'Standings'),
  lower_third: tt('studio.kind.lowerThird', 'Lower third'),
  player_card: tt('studio.kind.playerCard', 'Player card'),
  bracket: tt('studio.kind.bracket', 'Bracket'),
  sponsors: tt('studio.kind.sponsors', 'Sponsor wall'),
  ticker: tt('studio.kind.ticker', 'Ticker'),
  intro: tt('studio.kind.intro', 'Intro'),
  outro: tt('studio.kind.outro', 'Outro'),
  now_next: tt('studio.kind.nowNext', 'Now and next'),
  programme: tt('studio.kind.programme', 'Programme'),
  doors: tt('studio.kind.doors', 'Doors'),
  media: tt('studio.kind.media', 'Clip or picture'),
  fixture_card: tt('studio.kind.fixtureCard', 'Fixture card'),
  fixture_result: tt('studio.kind.fixtureResult', 'Fixture result'),
  match_result: tt('studio.kind.matchResult', 'Match result'),
  head_to_head: tt('studio.kind.headToHead', 'Head to head'),
  break_screen: tt('studio.kind.breakScreen', 'Break screen'),
  award: tt('studio.kind.award', 'Award'),
  explainer: tt('explainer.kind', 'Format explainer'),
  // The four off the CEO's stream elements sheet. They had payload editors and
  // no NAMES, so the console listed them as desk_lower_third and play_area
  // among Score bar and Now and next, which is a machine name in front of an
  // operator mid-show.
  desk_lower_third: tt('studio.kind.deskLowerThird', 'Desk lower third'),
  matchday: tt('studio.kind.matchday', 'Matchday'),
  analyst_desk: tt('studio.kind.analystDesk', 'Analyst desk'),
  play_area: tt('studio.kind.playArea', 'Play area'),
  // The designed overlays (inbox 390, 394), edited in OverlayDesigner.
  starting_soon: tt('studio.kind.startingSoon', 'Starting soon'),
  transition: tt('studio.kind.transition', 'Transition'),
  brb: tt('studio.kind.brb', 'Be right back'),
  stream_ended: tt('studio.kind.streamEnded', 'Stream ended'),
  champions: tt('studio.kind.champions', 'Champions'),
  streamer_single: tt('studio.kind.streamerSingle', 'Streamer frame'),
  streamer_double: tt('studio.kind.streamerDouble', 'Two streamers frame'),
  streamer_gameplay: tt('studio.kind.streamerGameplay', 'Streamer and game frame'),
  name_tag: tt('studio.kind.nameTag', 'Name tag'),
  match_lower_third: tt('studio.kind.matchLowerThird', 'Match lower third'),
  // The asset library families (inbox 396).
  title_card: tt('studio.kind.titleCard', 'Title card'),
  versus_card: tt('studio.kind.versusCard', 'Versus card'),
  award_card: tt('studio.kind.awardCard', 'Award card'),
  corner_bug: tt('studio.kind.cornerBug', 'Corner logo, handle or QR'),
  stat_counter: tt('studio.kind.statCounter', 'Stat counter'),
  crowd_game: tt('studio.kind.crowdGame', 'Crowd game'),
  social_post: tt('studio.kind.socialPost', 'Social post or thumbnail'),
});

// How a graphic arrives and leaves. The server owns the list; these are its
// words said in the reader's language.
const entryLabels = (tt) => ({
  rise: tt('studio.entry.rise', 'Rises in'),
  fade: tt('studio.entry.fade', 'Fades in'),
  slide_left: tt('studio.entry.slideLeft', 'Slides in from the left'),
  slide_right: tt('studio.entry.slideRight', 'Slides in from the right'),
  none: tt('studio.entry.none', 'Just appears'),
});

// Where on the frame a graphic sits. The LIST comes from the server's own
// catalogue; only the words are here, and a name with no word falls back to the
// name. A second list in the console is a position an operator can pick and the
// server then refuses.
//
// CEO, 4 September 2026: "SHould also be able to move the position of
// overlays... this mostly affect lower thirds."
/** A pixel nudge from a text box, kept a number the API will accept.
 *
 *  Empty means zero rather than nothing: an operator clearing the box is
 *  saying "no nudge", and sending '' would be refused as not a number.
 */
const numberFrom = (text) => {
  const cleaned = String(text).replace(/[^0-9-]/g, '').replace(/(?!^)-/g, '');
  if (cleaned === '' || cleaned === '-') return 0;
  return Math.max(-800, Math.min(800, Number(cleaned)));
};

const positionLabels = (tt) => ({
  as_designed: tt('studio.pos.asDesigned', 'Where the design puts it'),
  top_left: tt('studio.pos.topLeft', 'Top left'),
  top_centre: tt('studio.pos.topCentre', 'Top centre'),
  top_right: tt('studio.pos.topRight', 'Top right'),
  middle_left: tt('studio.pos.middleLeft', 'Middle left'),
  centre: tt('studio.pos.centre', 'Middle'),
  middle_right: tt('studio.pos.middleRight', 'Middle right'),
  bottom_left: tt('studio.pos.bottomLeft', 'Bottom left'),
  bottom_centre: tt('studio.pos.bottomCentre', 'Bottom centre'),
  bottom_right: tt('studio.pos.bottomRight', 'Bottom right'),
});

const exitLabels = (tt) => ({
  fade: tt('studio.exit.fade', 'Fades out'),
  drop: tt('studio.exit.drop', 'Drops away'),
  slide_left: tt('studio.exit.slideLeft', 'Slides out left'),
  slide_right: tt('studio.exit.slideRight', 'Slides out right'),
  none: tt('studio.exit.none', 'Just goes'),
});

// What each graphic draws from when it has no fields, so the operator knows
// why there is nothing to type.
const autoFor = (tt) => ({
  now_next: tt('studio.auto.nowNext', 'Reads the programme: what is on now, and what follows.'),
  doors: tt('studio.auto.doors', 'Reads the door: how many are in, how many the room holds.'),
  ticker: tt('studio.auto.ticker', 'Reads the table, the programme, or what just happened.'),
  bracket: tt('studio.auto.bracket', 'Reads the bracket. A seat nobody has reached says where its player comes from.'),
  explainer: tt('explainer.auto', 'Plays how this tournament’s format works, as a short moving bracket with captions. A Rivalry Series tournament shows its three rules instead.'),
});

export default function StudioPanel({
  kind = 'tournament', ownerRef, tournamentRef, showToast, tabsRef,
}) {
  const tt = useT();
  const { data: session } = useSession();
  const token = session?.user?.sessionToken;
  // `tournamentRef` is the name the tournament console has always passed.
  const ref = ownerRef || tournamentRef;

  const [live, setLive] = useState(null);
  const [past, setPast] = useState([]);
  const [kinds, setKinds] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  // End broadcast is two presses. One slip mid-show blanks every browser
  // source and retires the URLs for good (walk, 18 September 2026).
  const [ending, setEnding] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState('');
  // The links that never change, from the server, broadcast or none.
  const [links, setLinks] = useState(null);
  // New links are two presses: every source in OBS would need pasting again.
  const [renewing, setRenewing] = useState(false);
  // The kinds that draw a pinned match, as the server says.
  const [pinnable, setPinnable] = useState([]);
  // The one panel open under a tile: {id, what: 'settings' | 'link' | 'offer'}.
  const [open, setOpen] = useState(null);
  // Which tool is open, one at a time. All closed: each is used once in a while.
  const [folds, setFolds] = useState({});
  // Closing the Look fold hides an unsaved kit, so it asks about that alone:
  // an unsaved overlay stays where it is.
  const kitGuard = useRef('');
  const toggleFold = (id) => {
    const go = () => setFolds((f) => (f[id] ? {} : { [id]: true }));
    if (folds.look) askToLeave(go, [kitGuard.current]);
    else go();
  };
  const [filter, setFilter] = useState('all');
  const [find, setFind] = useState('');
  // Uploads whose wiring has unsaved changes stay mounted when closed.
  const [dirtyRows, setDirtyRows] = useState({});
  const editors = useRef({}); // tile id to its editor's name in the leave guard
  // What a graphic's tile was just told to be, and what was refused, by key.
  const [pending, setPending] = useState({});
  const [refused, setRefused] = useState({});

  // The preview loop. Same rule as the uploaded overlays: the feed keeps the
  // numbers live by itself, but the load-in only happens on a load, and how a
  // graphic ARRIVES is most of what an operator is judging. CEO, 3 September:
  // "IT SHOULD SHOW HOW IT'LL LOAD ON THE LIVE."
  const [replay, setReplay] = useState(0);
  // Typed but not yet sent, per element. Held apart from what is on air so the
  // panel never shows a value the audience is not seeing.
  const [draft, setDraft] = useState({});

  const FIELDS = fieldsFor(tt);
  const LABELS = labelsFor(tt);
  const AUTO = autoFor(tt);
  const ENTRY = entryLabels(tt);
  const EXIT = exitLabels(tt);
  const PLACE = positionLabels(tt);

  // One refresh in flight at a time, and a pause after a refusal. The console
  // asks every five seconds for the whole broadcast; on a venue connection
  // that is where a stack builds, and a 429 answered by asking again at the
  // same rate is how the admin console once reported itself as "connection
  // lost" (29 August) and the overlay feed starved this address (3 September).
  const inFlight = useRef(false);
  const pausedUntil = useRef(0);
  const failures = useRef(0);

  const call = useCallback(async (path, options = {}) => {
    // A dropped connection answers like a refusal. Thrown, it left a tile saying
    // ON AIR for something that was not, and stopped the refresh for good.
    try {
      const res = await fetch(`${API}/${kind}/${ref}/studio${path}`, {
        ...options,
        headers: {
          Authorization: `Bearer ${token}`,
          ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        },
      });
      const body = await res.json().catch(() => ({}));
      return { ok: res.ok && body.status === 'success', body };
    } catch {
      return { ok: false, body: {} };
    }
  }, [kind, ref, token]);

  // `quiet` is the five-second refresh while live. It must not touch the
  // loading state: doing so unmounted the whole panel every five seconds,
  // which flashed "Opening the studio..." on a desktop and threw a phone back
  // to the top of the page mid-scroll, every five seconds, for the whole
  // broadcast.
  const load = useCallback(async (quiet = false) => {
    if (!token || !ref) { setLoading(false); return; }
    if (quiet === true && (inFlight.current || Date.now() < pausedUntil.current)) return;
    if (!quiet) setLoading(true);
    inFlight.current = true;
    // The links are asked for once, with the first look; a new set arrives with
    // the answer to "Make new links".
    const [{ ok, body }, made] = await Promise.all([
      call('/sessions/'),
      quiet === true ? Promise.resolve(null) : call('/links/'),
    ]);
    inFlight.current = false;
    if (made?.ok) setLinks(made.body.data);
    if (!ok && (body?.status === undefined || body?.code === 'THROTTLED')) {
      // Refused or unreachable: wait longer each time, up to a minute, and
      // keep the board that is on screen rather than blanking it mid-show.
      failures.current += 1;
      pausedUntil.current = Date.now() + Math.min(60000, 5000 * (2 ** failures.current));
    }
    if (ok) {
      failures.current = 0;
      const rows = body.data.sessions || [];
      setLive(rows.find((s) => s.is_live) || null);
      setPast(rows.filter((s) => !s.is_live).slice(0, 5));
      // Every session carries the links as they are now. Keep the set shown
      // between broadcasts current, in case somebody else made new ones.
      // What is on air travels with them, or a broadcast ended by somebody else
      // leaves its graphics listed here as on air.
      if (rows[0]) {
        const latest = rows.find((r) => r.is_live) || rows[0];
        setLinks((current) => (current
          ? { ...withLinks(current, latest), on_air_now: latest.on_air_now || [] } : current));
      }
      // The server says which graphics this kind of broadcast has, and in
      // what order. The panel keeps no list of its own to drift.
      setKinds((body.data.kinds || []).map((k) => k.kind));
      setPinnable((body.data.kinds || []).filter((k) => k.follows_match).map((k) => k.kind));
      setError(made && !made.ok
        ? apiMessage(tt, made.body, 'api.couldNotLoad', 'Could not load the studio.')
        : '');
    } else {
      setError(apiMessage(tt, body, 'api.couldNotLoad', 'Could not load the studio.'));
    }
    setLoading(false);
  }, [call, token, ref]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { load(); }, [load]);

  // The loop, paused behind a background tab so eight frames are not reloading
  // for nobody.
  useEffect(() => {
    const id = setInterval(() => {
      if (!document.hidden) setReplay((n) => n + 1);
    }, PREVIEW_REPLAY_MS);
    return () => clearInterval(id);
  }, []);

  // And immediately when an element changes, so somebody who just edited the
  // wording sees it arrive rather than waiting out the rest of the cycle.
  // The element states themselves, not a version field: the session payload
  // does not carry one, and `live?.version` would have been undefined for ever
  // and this effect would have run exactly once. A dependency that is always
  // undefined is the quiet way an effect stops existing.
  const elementSignature = JSON.stringify(live?.elements ?? null);
  useEffect(() => {
    setReplay((n) => n + 1);
  }, [elementSignature]);

  // While a broadcast is live the panel refreshes itself, so a second operator
  // on another machine is not looking at a stale board.
  useEffect(() => {
    if (!live) return undefined;
    const timer = setInterval(() => load(true), 5000);
    return () => clearInterval(timer);
  }, [live, load]);

  const run = async (fn) => {
    setBusy(true);
    setError('');
    const { ok, body } = await fn();
    setBusy(false);
    if (ok) {
      const s = body.data.session;
      if (s) setLive(s.is_live ? s : null);
      if (!s?.is_live) load('after');
      return true;
    }
    setError(apiMessage(tt, body, 'overlay.airFailed', 'That did not change. Try again.'));
    return false;
  };

  const start = (name) => run(() => call('/sessions/', {
    method: 'POST', body: JSON.stringify({ name }),
  }));

  const renew = async () => {
    setRenewing(false);
    setBusy(true);
    setError('');
    const { ok, body } = await call('/links/rotate/', { method: 'POST' });
    setBusy(false);
    if (!ok) {
      setError(apiMessage(tt, body, 'overlay.airFailed', 'That did not change. Try again.'));
      return;
    }
    setLinks(body.data);
    setLive((current) => withLinks(current, body.data));
  };

  const end = () => {
    setEnding(false);
    return run(() => call(`/sessions/${live.id}/`, {
      method: 'POST', body: JSON.stringify({ end: true }),
    }));
  };

  const push = (elementKind, patch) => run(() => call(
    `/sessions/${live.id}/element/${elementKind}/`,
    { method: 'POST', body: JSON.stringify(patch) },
  ));

  // A graphic's design is saved from the version it was made from, and the
  // answer goes back to its editor, which says a refusal where it happened.
  const saveDesign = async (elementKind, design, version) => {
    const answer = await call(`/sessions/${live.id}/element/${elementKind}/`, {
      method: 'POST', body: JSON.stringify({ payload: { design }, version }),
    });
    const s = answer.ok ? answer.body.data?.session : null;
    if (s) setLive(s.is_live ? s : null);
    return answer;
  };

  // Cueing one of the four layers.
  //
  // The operator pastes four browser sources into OBS once, stacked bottom to
  // top, and from then on this is the only thing they touch. What occupies a
  // layer and whether it is on air are separate presses on purpose: load the
  // next graphic while the layer is dark, take it up on the cue. That is how a
  // gallery works, and it is why this is not just an on/off per graphic.
  const cue = (role, patch) => run(() => call(
    `/sessions/${live.id}/slot/${role}/`,
    { method: 'POST', body: JSON.stringify(patch) },
  ));

  // The broadcast's house style. Any one graphic may still differ.
  const setDefaults = (patch) => run(() => call(`/sessions/${live.id}/`, {
    method: 'POST',
    body: JSON.stringify({ defaults: { ...(live.defaults || {}), ...patch } }),
  }));

  // Which look the graphics are drawn in. One press, and every source already
  // pasted into OBS redraws on its next poll: the look is part of the feed
  // version, so nothing has to be reloaded at the machine.
  const setTheme = (value) => run(() => call(`/sessions/${live.id}/`, {
    method: 'POST', body: JSON.stringify({ theme: value }),
  }));

  // The vertical output (B14, inbox 608-7: "TikTok might or might not"). Off,
  // every portrait source draws nothing.
  const setPortrait = (on) => run(() => call(`/sessions/${live.id}/`, {
    method: 'POST', body: JSON.stringify({ portrait: on }),
  }));

  // One press from the media library: point the clip graphic at this asset and
  // put it on air. A clip takes itself off when it ends, so the operator is
  // not left with a frozen last frame.
  const playAsset = (asset) => push('media', {
    active: true,
    payload: { asset_id: String(asset.id), tag: '' },
  });

  const [copyFailed, setCopyFailed] = useState('');
  const copy = async (mark, url) => {
    setCopyFailed('');
    try {
      await navigator.clipboard.writeText(url);
      setCopied(mark);
      setTimeout(() => setCopied(''), 2000);
    } catch {
      // Blocked: outside a secure context, or the window does not have focus,
      // which is the ordinary case when somebody copies from a second monitor.
      // The address is shown, selectable, with what to do.
      setCopyFailed(url);
    }
  };

  // What is on air may have moved: ask again, links included, without the
  // loading state ('after' is quiet but not the five second poll).
  const refresh = () => load('after');
  const ov = useOverlays({ kind, ownerRef: ref, token, showToast, onChanged: refresh });

  // One press on a graphic: the tile changes at once and settles with the
  // server; a refusal is said beside it.
  const switchGraphic = async (elementKind, on) => {
    if (!live) return;
    setPending((was) => ({ ...was, [elementKind]: on }));
    setRefused((was) => ({ ...was, [elementKind]: '' }));
    const { ok, body } = await call(`/sessions/${live.id}/element/${elementKind}/`,
      { method: 'POST', body: JSON.stringify({ active: on }) });
    if (ok) setLive(body.data.session?.is_live ? body.data.session : null);
    else setRefused((was) => ({ ...was, [elementKind]: apiMessage(tt, body, 'overlay.airFailed', 'That did not change. Try again.') }));
    setPending((was) => { const next = { ...was }; delete next[elementKind]; return next; });
  };

  // Taking something off switches the thing itself off, never only its layer.
  const takeOff = (item) => (item.type === 'element'
    ? switchGraphic(item.kind, false)
    : ov.setOnAir(item.id, false));

  // An overlay just added from the shelf, here or on its public page, opens in
  // the editor and comes into view.
  const [fresh, setFresh] = useState('');
  const [wanted, setWanted] = useState(null);
  useEffect(() => { const asked = takeAsked(kind, ref); if (asked) setWanted(asked); }, [kind, ref]);
  const used = async (id) => {
    await ov.load();
    showToast?.(tt('overlay.templateAdded', 'Added. Copy its URL into OBS.'));
    refresh();
    setWanted(id);
  };
  useEffect(() => {
    if (!wanted || loading || ov.loading || !ov.rows.some((r) => r.id === wanted)) return;
    setWanted(null);
    setFolds({});
    setFilter('all');
    setFind('');
    setFresh(`u${wanted}`);
    show({ id: `u${wanted}`, what: 'settings' });
  }, [wanted, loading, ov.loading, ov.rows]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!fresh || open?.id !== fresh) return;
    const node = document.getElementById(`under-${fresh}`);
    node?.scrollIntoView({ block: 'start', behavior: 'instant' });
  }, [fresh, open]);

  // The tab strip comes up under the fixed header once per opening, instantly,
  // and never after the person has scrolled themselves.
  const scrolled = useRef(false);
  const brought = useRef(false);
  useEffect(() => {
    const mark = () => { scrolled.current = true; };
    const events = ['wheel', 'touchmove', 'keydown'];
    events.forEach((e) => window.addEventListener(e, mark, { passive: true }));
    return () => events.forEach((e) => window.removeEventListener(e, mark));
  }, []);
  useEffect(() => {
    const node = tabsRef?.current;
    if (loading || brought.current || scrolled.current || !node) return;
    brought.current = true;
    node.style.scrollMarginTop = '66px';
    node.scrollIntoView({ block: 'start', behavior: 'instant' });
  }, [loading, tabsRef]);

  if (loading) {
    return <p className={styles.muted}>{tt('studio.loading', 'Opening the studio...')}</p>;
  }

  // While live the broadcast carries them (so a second operator who makes new
  // ones reaches this screen on the next refresh); before that, `links`.
  const addresses = live || links;
  const copyWords = {
    copyLabel: tt('studio.copyUrl', 'Copy URL'),
    copiedLabel: tt('studio.copied', 'Copied'),
  };
  const onAirKinds = live ? Object.keys(live.urls || {}) : kinds;
  const orderedKinds = kinds.length ? kinds.filter((k) => onAirKinds.includes(k)) : onAirKinds;
  const allGroups = groupKinds(orderedKinds);
  const onAirNow = addresses?.on_air_now || [];
  // Off the list at the press; back on it, with the reason, if it was refused.
  const onAirShown = onAirNow.filter((i) => (
    (i.type === 'overlay' ? ov.pending[i.id] : pending[i.kind]) !== false));
  const errors = { ...refused };
  Object.entries(ov.cardError).forEach(([id, text]) => { errors[`u${id}`] = text; });

  // The server's on-air list decides, so another operator's press shows here.
  const uploadOn = (row) => ov.pending[row.id]
    ?? onAirNow.some((i) => i.type === 'overlay' && i.id === row.id);

  // One grid: the organiser's own files, newest first, then ours by group.
  const uploads = [...ov.rows].sort((a, b) => b.id - a.id).map((row) => ({
    id: `u${row.id}`, row, name: row.name, on: uploadOn(row), group: 'mine',
  }));
  const graphics = allGroups.flatMap((g) => g.kinds.map((k) => ({
    id: `g${k}`, kind: k, name: LABELS[k] || k, group: g.id,
    on: pending[k] ?? Boolean(live?.elements?.[k]?.active),
  })));
  const isShown = (t) => (filter === 'all' || (filter === 'on' ? t.on : filter === t.group))
    && (!find.trim() || fuzzyMatches(find, t.name));
  const shown = [...uploads, ...graphics].filter(isShown);
  // A file being wired, or with changes not saved, stays mounted whatever the
  // chips and the search say: unmounted, its unsaved wiring is gone unasked.
  const drawn = [...uploads, ...graphics].filter((t) => (
    isShown(t) || open?.id === t.id || (t.row && dirtyRows[t.row.id])));
  const chips = [
    { id: 'all', label: tt('production.filterAll', 'All') },
    { id: 'on', label: tt('studio.onAir', 'On air') },
    { id: 'mine', label: tt('production.filterMine', 'Mine') },
    ...allGroups.map((g) => ({ id: g.id, label: tt(g.label[0], g.label[1]) })),
  ];

  const isOpen = (id, what) => open?.id === id && open.what === what;
  // Opening something else puts an upload's settings out of sight: with unsaved
  // work in its editor, that asks first.
  const show = (next) => {
    const editor = open?.what === 'settings' ? editors.current[open.id] : null;
    if (editor && !(next?.id === open.id && next.what === 'settings')) askToLeave(() => setOpen(next), [editor]);
    else setOpen(next);
  };
  const toggle = (id, what) => {
    if (isOpen(id, what)) {
      if (what === 'settings' && id.startsWith('u')) ov.load();
      show(null);
    } else show({ id, what });
  };

  const tileOf = (t) => {
    if (t.row) {
      const row = t.row;
      return (
        <Tile
          preview={<OverlayPreview fill url={row.url} title={row.name} replay={replay + ov.rev}
                                   extraQuery="always" slotGroup={PAGE_PREVIEWS.group} maxLive={PAGE_PREVIEWS.most} slotId={t.id} />}
          name={row.name} mine warnings={warningsOf(row.notes).length}
          main={{
            on: t.on,
            label: t.on ? tt('production.takeOffAir', 'ON AIR, take off') : tt('studio.put', 'Put on air'),
            onPress: () => ov.setOnAir(row.id, !t.on),
          }}
          onCopy={() => copy(t.id, row.url)} copied={copied === t.id}
          link={kind === 'tournament' && token
            ? { open: isOpen(t.id, 'link'), onToggle: () => toggle(t.id, 'link') } : null}
          onWarnings={() => show({ id: t.id, what: 'settings' })}
          settings={{ open: isOpen(t.id, 'settings'), onToggle: () => toggle(t.id, 'settings') }}
          error={ov.cardError[row.id]}
        />
      );
    }
    const k = t.kind;
    const url = addresses?.permanent_urls?.[k];
    let preview;
    if (live) {
      preview = <OverlayPreview fill url={live.permanent_urls?.[k]} title={t.name} replay={replay}
                                extraQuery="preview=1&every=4000" slotGroup={PAGE_PREVIEWS.group} maxLive={PAGE_PREVIEWS.most} slotId={t.id} />;
    } else if (isDesigned(k)) {
      preview = <DesignedCanvas kind={k} assets={[]} still className={styles.thumbCanvas} />;
    } else {
      preview = <span>{tt('production.needsBroadcast', 'Shows once a broadcast is running')}</span>;
    }
    let label = tt('production.startToUse', 'Start broadcast to use');
    if (live) label = t.on ? tt('production.takeOffAir', 'ON AIR, take off') : tt('studio.put', 'Put on air');
    return (
      <Tile
        preview={preview} name={t.name}
        main={{
          on: Boolean(live) && t.on,
          label,
          onPress: () => (live ? switchGraphic(k, !t.on) : toggle(t.id, 'offer')),
        }}
        onCopy={() => copy(t.id, url)} copied={copied === t.id}
        link={live && kind === 'tournament' && token && pinnable.includes(k) && url
          ? { open: isOpen(t.id, 'link'), onToggle: () => toggle(t.id, 'link') } : null}
        settings={{ open: isOpen(t.id, 'settings'), onToggle: () => toggle(t.id, live ? 'settings' : 'offer') }}
        error={refused[k]}
      />
    );
  };

  const underOf = (t) => {
    const what = open?.id === t.id ? open.what : '';
    const dirty = t.row && dirtyRows[t.row.id];
    if (!what && !dirty) return null;
    const url = t.row ? t.row.url : addresses?.permanent_urls?.[t.kind];
    return (
      <>
        {what === 'link' && (
          <div className={grid.under}>
            <PinLinkMenu url={url} ownerRef={ref} token={token} startOpen onClose={() => setOpen(null)} />
          </div>
        )}
        {what === 'offer' && (
          <div className={grid.under}>
            <p className={grid.muted}>
              {tt('production.offer', "V-ENT's graphics need a broadcast. Your links stay the same when you start one.")}
            </p>
            <button type="button" className={grid.go} disabled={busy}
                    onClick={() => start(formatDate(new Date())).then((ok) => ok && setOpen({ id: t.id, what: 'settings' }))}>
              {tt('studio.start', 'Start a broadcast')}
            </button>
          </div>
        )}
        {(what === 'settings' || dirty) && (
          <div id={`under-${t.id}`} className={what === 'settings' ? grid.under : grid.hidden}>
            <div className={grid.row}>
              <h3 className={grid.title}>{tt('production.settingsOf', 'Settings: {name}').replace('{name}', () => t.name)}</h3>
              <button type="button" className={grid.btn} onClick={() => toggle(t.id, 'settings')}>
                {tt('production.close', 'Close')}
              </button>
            </div>
            {!t.row && said}
            {t.row ? (
              <UploadSettings ov={ov} row={t.row} kind={kind} ownerRef={ref} token={token}
                              startOpen={fresh === t.id}
                              onDirtyChange={(d, editor) => {
                                editors.current[t.id] = editor;
                                setDirtyRows((r) => (
                                  Boolean(r[t.row.id]) === d ? r : { ...r, [t.row.id]: d }));
                              }} />
            ) : live && (
              <GraphicSettings
                kind={kind} ownerRef={ref} token={token} live={live} elementKind={t.kind} label={t.name}
                fields={FIELDS[t.kind] || []} auto={AUTO} entries={ENTRY} exits={EXIT} places={PLACE}
                draft={draft} setDraft={setDraft} busy={busy} push={push} saveDesign={saveDesign} numberFrom={numberFrom} />
            )}
          </div>
        )}
      </>
    );
  };

  // A refused press is said where it was pressed, not only at the top.
  const said = error ? <p className={grid.error} role="alert">{error}</p> : null;

  return (
    <div className={grid.page}>
      <LeaveAsk />
      {error && (
        <div className={grid.row} role="alert">
          <p className={grid.error}>{error}</p>
          <button type="button" className={grid.btn} onClick={refresh}>
            {tt('overlay.retry', 'Try again')}
          </button>
        </div>
      )}
      {copyFailed && (
        <div role="alert">
          <p className={grid.error}>{tt('overlay.copyFailed', 'Could not copy. Select it and copy by hand.')}</p>
          <code className={grid.url}>{copyFailed}</code>
        </div>
      )}

      <div className={grid.head}>
        <OnAirNow
          kind={kind} ownerRef={ref} token={token} live={live} items={onAirShown} busy={busy}
          errors={errors} onTakeOff={takeOff} onStart={() => start(formatDate(new Date()))}
          onEnd={end} onChanged={() => load(true)} />
        <ObsCard url={addresses?.program_url} copied={copied === 'program'}
                 onCopy={() => copy('program', addresses.program_url)}
                 onOtherLinks={() => {
                   setFolds({ other: true });
                   requestAnimationFrame(() => document.getElementById('production-other')?.scrollIntoView({ block: 'start' }));
                 }} />
      </div>

      {/* The tools sit above the tiles: with forty uploads, anything under the
          grid is nine thousand pixels away. One is open at a time. */}
      <div className={grid.tools}>
        <Fold title={tt('production.addOverlay', 'Add an overlay')}
              what={tt('production.addWhat', 'Upload HTML files, or start from one of ours')}
              open={Boolean(folds.add || ov.batch)}
              onToggle={() => {
                const closing = Boolean(folds.add || ov.batch);
                if (closing) ov.setBatch(null);
                setFolds(closing ? {} : { add: true });
              }}>
          <AddOverlay ov={ov} kind={kind} token={token} onOpen={setWanted}>
            {token && (
              <ConsoleShelf kind={kind} ownerRef={ref} token={token} onUsed={used}
                            ask={(go) => askToLeave(go, Object.values(editors.current).filter(Boolean))} />
            )}
          </AddOverlay>
        </Fold>

        <Fold title={tt('production.promptFold', 'Turn a design into an overlay')}
              what={tt('production.promptWhat', 'The prompt to copy, and what an overlay can show')}
              open={Boolean(folds.prompt)} onToggle={() => toggleFold('prompt')}>
          <PromptBox prompts={ov.prompts} busy={ov.loading} />
          <Vocabulary fields={ov.fieldHelp} repeats={ov.repeatHelp} />
        </Fold>

        <Fold title={tt('production.lookFold', 'Look')}
              what={tt('production.lookWhat', 'Fonts, colours, logos and how graphics move')}
              open={Boolean(folds.look)} onToggle={() => toggleFold('look')}>
          {said}
          {/* The show's colours, fonts and logos (inbox 393, 727): one door. */}
          {token && (
            <KitScreen kind={kind} ownerRef={ref} token={token} overlays={ov.rows} labels={LABELS}
                       designs={live?.elements} saveDesign={live ? saveDesign : null} onGuard={(id) => { kitGuard.current = id; }}
                       onSaved={() => { ov.bump(); load('after'); }} />
          )}
          {!live && <p className={grid.muted}>{tt('production.motionNeeds', 'Start a broadcast to set how graphics arrive and leave.')}</p>}
          {live && (
            <>
            <div className={styles.defaults}>
              <h3 className={styles.section}>{tt('studio.house', 'How graphics behave by default')}</h3>
              <p className={styles.hint}>
                {tt('studio.houseHint', 'Every graphic starts from this. Change one above and it keeps its own.')}
              </p>
              <div className={styles.look}>
                {/* Which design the graphics are drawn in. The list comes from
                    the server, so a look added there appears here without a
                    second change. */}
                <label className={styles.lookField}>
                  <span className={styles.fieldLabel}>{tt('studio.theme', 'Design')}</span>
                  <select className={styles.select} value={live.theme || 'vent'}
                          onChange={(e) => setTheme(e.target.value)}>
                    {(live.themes || []).map((row) => (
                      <option key={row.value} value={row.value}>{row.label}</option>
                    ))}
                  </select>
                </label>
                <label className={styles.lookField}>
                  <span className={styles.fieldLabel}>{tt('studio.entry', 'Arrives')}</span>
                  <select className={styles.select} value={live.defaults?.entry || 'rise'}
                          onChange={(e) => setDefaults({ entry: e.target.value })}>
                    {Object.entries(ENTRY).map(([value, label]) => (
                      <option key={value} value={value}>{label}</option>
                    ))}
                  </select>
                </label>
                <label className={styles.lookField}>
                  <span className={styles.fieldLabel}>{tt('studio.exit', 'Leaves')}</span>
                  <select className={styles.select} value={live.defaults?.exit || 'fade'}
                          onChange={(e) => setDefaults({ exit: e.target.value })}>
                    {Object.entries(EXIT).map(([value, label]) => (
                      <option key={value} value={value}>{label}</option>
                    ))}
                  </select>
                </label>
                <label className={styles.lookField}>
                  <span className={styles.fieldLabel}>{tt('studio.position', 'Sits')}</span>
                  <select className={styles.select}
                          value={live.defaults?.position || 'as_designed'}
                          onChange={(e) => setDefaults({ position: e.target.value })}>
                    {(live.presentation_options?.positions || []).map((value) => (
                      <option key={value} value={value}>{PLACE[value] || value}</option>
                    ))}
                  </select>
                </label>
                {live.defaults?.position && live.defaults.position !== 'as_designed' && (
                  <label className={styles.lookField}>
                    <span className={styles.fieldLabel}>
                      {tt('studio.nudge', 'Nudge, in pixels')}
                    </span>
                    <span className={styles.nudge}>
                      <input className={styles.nudgeInput} inputMode="numeric"
                             aria-label={tt('studio.nudgeX', 'Across')}
                             value={live.defaults?.offset_x ?? 0}
                             onChange={(e) => setDefaults({ offset_x: numberFrom(e.target.value) })} />
                      <input className={styles.nudgeInput} inputMode="numeric"
                             aria-label={tt('studio.nudgeY', 'Down')}
                             value={live.defaults?.offset_y ?? 0}
                             onChange={(e) => setDefaults({ offset_y: numberFrom(e.target.value) })} />
                    </span>
                  </label>
                )}
                <label className={styles.lookCheck}>
                  <input type="checkbox" checked={Boolean(live.defaults?.hold)}
                         onChange={(e) => setDefaults({ hold: e.target.checked })} />
                  <span>{tt('studio.hold', 'Leave the surface on screen')}</span>
                </label>
              </div>
            </div>
            </>
          )}
        </Fold>

        <Fold title={tt('studio.secMedia', 'Clips and pictures')}
              what={tt('production.mediaWhat', 'Walk-ons, highlights, stills and fonts')}
              open={Boolean(folds.media)} onToggle={() => toggleFold('media')}>
          <StudioMedia kind={kind} ownerRef={ref} token={token} live={Boolean(live)} onPlay={playAsset} />
        </Fold>

        <Fold id="production-other" title={tt('production.otherFold', 'Other links and layers')}
              what={tt('production.otherWhat', 'Four layers, vertical video, new links')}
              open={Boolean(folds.other)} onToggle={() => toggleFold('other')}>
          {said}
          <p className={grid.muted}>
            {tt('studio.layersHint', 'Four browser sources, added to your scene once and never touched again. Stack them in this order from the back: background, full frame, lower third, corner. Then put whatever you like in each, and take it up when you want it.')}
          </p>
          {!live && links && (
            <div className={styles.layer}>
              {(links.slots || []).map((layer) => (
                <LinkRow key={layer.role} name={layer.label}
                         url={links.permanent_slot_urls?.[layer.role]}
                         copied={copied === `slot-${layer.role}`}
                         onCopy={(url) => copy(`slot-${layer.role}`, url)} {...copyWords} />
              ))}
            </div>
          )}
          {live && (
            <div className={styles.layers}>
              {Object.values(live.slots || {}).map((layer) => (
                <div key={layer.role} className={styles.layer}>
                  <div className={styles.layerHead}>
                    <span className={styles.layerName}>{layer.label}</span>
                    <button type="button"
                            className={layer.active ? styles.layerOn : styles.layerOff}
                            aria-pressed={!!layer.active}
                            disabled={busy || !layer.holds}
                            onClick={() => cue(layer.role, { active: !layer.active })}>
                      {layer.active
                        ? tt('studio.layerTakeDown', 'Take it down')
                        : tt('studio.layerTakeUp', 'Take it up')}
                    </button>
                  </div>

                  {/* What is in it. One control listing both what V-ENT draws
                      and what this organiser uploaded, because to an operator
                      they are the same decision: what goes in this layer. */}
                  <select className={styles.layerPick}
                          value={layer.holds === 'overlay'
                            ? `overlay:${layer.overlay_id}` : `kind:${layer.item_kind}`}
                          disabled={busy}
                          onChange={(e) => {
                            const [what, which] = e.target.value.split(':');
                            cue(layer.role, what === 'overlay'
                              ? { overlay_id: which }
                              : { item_kind: which });
                          }}>
                    <option value="kind:">{tt('studio.layerEmpty', 'Nothing')}</option>
                    {/* The same groups as the graphics list (inbox 395). */}
                    {allGroups.map((g) => (
                      <optgroup key={g.id} label={tt(g.label[0], g.label[1])}>
                        {g.kinds.map((k) => (
                          <option key={k} value={`kind:${k}`}>{LABELS[k] || k}</option>
                        ))}
                      </optgroup>
                    ))}
                    {(live.overlays || []).length > 0 && (
                      <optgroup label={tt('studio.layerUploaded', 'Your uploads')}>
                        {live.overlays.map((o) => (
                          <option key={o.id} value={`overlay:${o.id}`}>{o.name}</option>
                        ))}
                      </optgroup>
                    )}
                  </select>

                  {/* The address for this layer, copied once. */}
                  <div className={styles.layerUrlRow}>
                    <p className={styles.elUrl}>{live.permanent_slot_urls?.[layer.role]}</p>
                    <button type="button" className={styles.copyBtn}
                            onClick={() => copy(`slot-${layer.role}`, live.permanent_slot_urls?.[layer.role])}>
                      {copied === `slot-${layer.role}`
                        ? tt('studio.copied', 'Copied')
                        : tt('studio.copyUrl', 'Copy URL')}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
          {live && (
              <div className={styles.layers}>
                <div className={styles.layer}>
                <div className={styles.layerHead}>
                  <span className={styles.layerName}>{tt('studio.portraitTitle', 'Vertical output')}</span>
                  <button type="button" className={live.portrait ? styles.layerOn : styles.layerOff}
                          aria-pressed={!!live.portrait} disabled={busy}
                          onClick={() => setPortrait(!live.portrait)}>
                    {live.portrait ? tt('studio.portraitOn', 'On') : tt('studio.portraitOff', 'Off')}
                  </button>
                </div>
                <p className={styles.hint}>
                  {tt('studio.portraitHint', 'For a TikTok or Shorts stream. The same four layers as 1080 by 1920 browser sources: the corner layer at the top, the lower third at the bottom, a full frame in the middle, the background covering the frame. Switch it off and they all show nothing.')}
                </p>
                {live.portrait && Object.values(live.slots || {}).map((layer) => (
                  <div key={`p-${layer.role}`} className={styles.layerUrlRow}>
                    <p className={styles.elUrl}>{live.permanent_portrait_slot_urls?.[layer.role]}</p>
                    <button type="button" className={styles.copyBtn}
                            onClick={() => copy(`pslot-${layer.role}`, live.permanent_portrait_slot_urls?.[layer.role])}>
                      {copied === `pslot-${layer.role}`
                        ? tt('studio.copied', 'Copied')
                        : tt('studio.copyUrlVertical', 'Copy {layer} (vertical)').replace('{layer}', layer.label)}
                    </button>
                  </div>
                ))}
                </div>
              </div>
          )}

          <p className={grid.muted}>
            {tt('studio.urlsHint', 'One per graphic. Add each as a browser source at 1920 by 1080 with a transparent background. They show nothing until you put that graphic on air below.')}
          </p>
          {allGroups.map((g) => (
            <section key={g.id} className={styles.group}>
              <h4 className={styles.groupHead}>{tt(g.label[0], g.label[1])}</h4>
              <div className={styles.layer}>
                {g.kinds.map((k) => (
                  <LinkRow key={k} name={LABELS[k] || k} url={addresses?.permanent_urls?.[k]}
                           copied={copied === k} onCopy={(url) => copy(k, url)} {...copyWords} />
                ))}
              </div>
            </section>
          ))}

          {renewing ? (
            <>
              <p className={grid.muted}>
                {tt('studio.renewWarn', 'Make new links? The old ones stop working, and every source in OBS would need its link pasted again.')}
              </p>
              <div className={grid.row}>
                <button type="button" className={grid.mainOn} disabled={busy} onClick={renew}>
                  {tt('studio.renewConfirm', 'Yes, make new links')}
                </button>
                <button type="button" className={grid.btn} onClick={() => setRenewing(false)}>
                  {tt('studio.renewKeep', 'Keep these')}
                </button>
              </div>
            </>
          ) : (
            <button type="button" className={grid.btn} disabled={busy} onClick={() => setRenewing(true)}>
              {tt('studio.renew', 'Make new links')}
            </button>
          )}
        </Fold>

        <Fold title={tt('studio.past', 'Earlier broadcasts')}
              what={tt('production.pastWhat', 'The last five')}
              open={Boolean(folds.past)} onToggle={() => toggleFold('past')}>
          {past.length === 0 && <p className={grid.muted}>{tt('production.noPast', 'No broadcast has ended yet.')}</p>}
          <div className={styles.pastRows}>
            {past.map((s) => (
              <div key={s.id} className={styles.pastRow}>
                <span className={styles.pastName}>{s.name || tt('studio.broadcast', 'Broadcast')}</span>
                <span className={styles.muted}>{formatDateTime(s.started_at)}</span>
                <span className={styles.muted}>{tt('studio.broadcastEnded', 'Ended')}</span>
              </div>
            ))}
          </div>
        </Fold>
      </div>

      <div className={grid.filters} role="group" aria-label={tt('studio.groups', 'Groups of graphics')}>
        <div className={grid.strip}>
          {chips.map((c) => (
            <button key={c.id} type="button" className={filter === c.id ? grid.chipOn : grid.chip}
                    aria-pressed={filter === c.id} onClick={() => setFilter(c.id)}>
              {c.label}
            </button>
          ))}
        </div>
        <input type="search" className={grid.find} value={find}
               placeholder={tt('production.findOverlay', 'Find an overlay')}
               aria-label={tt('production.findOverlay', 'Find an overlay')}
               onChange={(e) => {
                 // A search looks everywhere, whatever chip was pressed before it.
                 setFind(e.target.value);
                 if (e.target.value.trim()) setFilter('all');
               }} />
      </div>

      {ov.loading && <p className={grid.muted}>{tt('overlay.loading', 'Loading your overlays.')}</p>}
      {ov.loadFailed && (
        <div className={grid.row} role="alert">
          <p className={grid.error}>{ov.error || tt('overlay.loadFailed', 'Could not load your overlays.')}</p>
          <button type="button" className={grid.btn} onClick={ov.load}>{tt('overlay.retry', 'Try again')}</button>
        </div>
      )}
      {!ov.loading && !ov.loadFailed && ov.rows.length === 0 && (
        <div className={grid.row}>
          <p className={grid.muted}>
            {tt('production.noUploads', "You have not uploaded any overlays yet. V-ENT's graphics are ready below.")}
          </p>
          <button type="button" className={grid.btn} onClick={() => setFolds({ add: true })}>
            {tt('production.addOverlay', 'Add an overlay')}
          </button>
        </div>
      )}

      <div className={grid.grid}>
        {drawn.map((t) => (
          <Fragment key={t.id}>
            {(isShown(t) || open?.id === t.id) && tileOf(t)}
            {underOf(t)}
          </Fragment>
        ))}
      </div>
      {shown.length === 0 && (filter === 'on' || find.trim()) && (
        <p className={grid.muted}>
          {filter === 'on' && !find.trim()
            ? tt('production.nothingOnAir', 'Nothing is on air.')
            : tt('production.noneFound', 'No overlay is called anything like that.')}
        </p>
      )}
    </div>
  );
}
