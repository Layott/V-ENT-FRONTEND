'use client';

// Editing a tournament you already created.
//
// CEO, 2 September: "Users should be able to edit everry single thing about a
// tournament they created, cause i did not even see where to edit tournament
// name or banner or image, or game or bracket and all of thst stuff".
//
// There was no screen. `PUT /tournament/edit-tournament/<id>/` existed and was
// tested, and nothing anywhere called it, which from an organiser's side is the
// same as a tournament being uneditable: build it, notice the game is wrong,
// and there is nothing to press. The endpoint also could not change the game
// at all until now, so the only fix was to build the whole thing again.
//
// The endpoint is partial: a field that is not sent is not touched. So this
// page sends only what actually changed. A tournament carries about thirty
// columns and this form shows twenty, and sending the whole form would blank
// the ten it does not know about.

import { onNumberTyped } from '@/lib/numberBox';
import { apiMessage } from '@/lib/apiMessage';
import { plural } from '@/lib/plural';
import { useState, useEffect, useCallback, useMemo, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { LuTriangleAlert } from 'react-icons/lu';
import Header from '@/components/header/Header';
import MobileHeader from '@/components/mobile-header/MobileHeader';
import Sidebar from '@/components/sidebar/Sidebar';
import BottomMenu from '@/components/bottom-menu/BottomMenu';
import DateField from '@/components/date-field/DateField';
import useGames from '@/hooks/useGames';
import { mediaUrl, hideBroken } from '@/lib/mediaUrl';
import styles from './edit-tournament.module.css';
import { useT } from '@/i18n/LanguageProvider';
import LegacyIdRoute from '@/components/legacy-id-route/LegacyIdRoute';
import BackLink from '@/components/back-link/BackLink';
import { authHeader } from '@/lib/authHeader';
import { placesText } from '@/lib/slots';
import TournamentOptions from '@/components/create-tournament-component/format-participants/tournament-options/TournamentOptions';
import Fold from '@/components/fold/Fold';
import VenueShows from '@/components/venue-shows/VenueShows';
// The wizard's own pieces, reused so a prize table, a sponsor row and the league
// points are one component whether they are made or changed (inbox 665).
import PrizeDistributionInside from '@/components/create-tournament-component/prize-distribution/prize-distribution-inside/PrizeDistributionInside';
import Sponsors from '@/components/create-tournament-component/sponsors-links/sponsors/Sponsors';
import LeagueSetup, { isLeagueFormat } from '@/components/create-tournament-component/format-participants/league-setup/LeagueSetup';
import { formatNumber, formatWithZone, localInputToISO } from '@/lib/datetime';
import {
  ACCESS, PLAY_TYPES as TYPES, PRIZE_TYPES, SCORE_MODES, VISIBILITY,
  accessKind, playType, prizeType, runsAlone, takesPlayers, takesTeams,
} from '@/lib/tournamentChoices';

const API = process.env.NEXT_PUBLIC_API_URL;

const SOCIALS = [
  ['facebook_link', 'Facebook'], ['twitter_link', 'X'],
  ['instagram_link', 'Instagram'], ['youtube_link', 'YouTube'],
  ['twitch_link', 'Twitch'], ['kick_link', 'Kick'],
  ['tiktok_link', 'TikTok'], ['bigolive_link', 'Bigo Live'],
];
// Three link fields show; the rest open on demand (inbox 594-10). One that
// already holds a link always shows, so nothing saved is ever out of sight.
const SOCIALS_FIRST = 3;

// The stored dates carry a zone; the control wants "YYYY-MM-DDTHH:mm" in local
// time. Slicing the ISO string would shift the tournament by the offset, which
// on a 7pm start is the difference between right and wrong.
// The four instants the page edits. The picker gives local wall time with no
// zone; the server runs on UTC and would read 09:30 as 09:30 UTC, an hour late
// in Lagos. Sent through localInputToISO like the wizard does (timing model,
// inbox 675).
const DATE_KEYS = new Set(['start_date_and_time', 'end_date_and_time', 'reg_start_date_and_time', 'reg_end_date_and_time']);
const outValue = (key, value) => (DATE_KEYS.has(key) && value ? localInputToISO(value) : value);

const forInput = (value) => {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
    + `T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

export const EditTournamentContent = ({ slug: slugFromPath }) => {
  const tt = useT();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { data: session, status } = useSession();
  const { games, gameTitles } = useGames();
  const token = session?.user?.sessionToken;
  const ref = slugFromPath || searchParams.get('id');

  const [tournamentId, setTournamentId] = useState(null);
  const [original, setOriginal] = useState(null);
  const [form, setForm] = useState(null);
  // The 22 organiser settings (auto-confirm, check-in, no-shows ...), editable
  // once the tournament is live too (inbox 549, CEO 25 October 2026: "i thought
  // we had done already"). The endpoint merges them onto what is stored, so a
  // change to one never wipes the others.
  const [options, setOptions] = useState(null);
  const [originalOptions, setOriginalOptions] = useState(null);
  // How long a half is, as the server read it from the game settings, for the
  // auto-confirm counted in halves (inbox 652). null: none written.
  const [halfMinutes, setHalfMinutes] = useState(null);
  // What the server holds fixed: a drawn format, a finished tournament, a
  // refund promise people have already paid on.
  const [held, setHeld] = useState({ drawn: false, finished: false, refunds: false });
  const [formats, setFormats] = useState([]);
  // The organisations this person may run a tournament in the name of. The
  // same short list both wizards and the event console fill their picker from,
  // and empty for most people, who then never see the field.
  const [myOrgs, setMyOrgs] = useState([]);
  // The one it is under now, listed even when this person could not attach it.
  const [currentOrg, setCurrentOrg] = useState(null);
  // False for the organisation's tournaments people (inbox 645): they edit it,
  // and the fee, the prizes and whose name it runs in stay the organiser's.
  const [mayOwn, setMayOwn] = useState(true);
  const [current, setCurrent] = useState({ logo: '', banner: '', rules: '' });
  // Taking a picture or the rules file off again. A file field cannot be
  // emptied by sending nothing, so removal is its own flag.
  const [removed, setRemoved] = useState({ logo: false, banner: false, rules: false });
  // What the wizard's own pieces keep: the prize rows, the sponsors, the league
  // scoring. Each is sent only once the person has touched that section, so a
  // title change never rewrites them.
  const [extra, setExtra] = useState(null);
  const [touched, setTouched] = useState({ prize: false, sponsors: false, league: false });
  const [epoch, setEpoch] = useState(0);
  // After the box's own handler, never in the capture phase: a state change
  // there redraws the box with its old value and the key just pressed is lost.
  const touch = (group) => () => setTouched((t) => (t[group] ? t : { ...t, [group]: true }));
  const [logo, setLogo] = useState(null);
  const [banner, setBanner] = useState(null);
  const [rulesDoc, setRulesDoc] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState(() => (searchParams.get('renamed')
    ? tt('tEdit.renamed', 'Saved. The address changed with the name, and the old one still leads here.') : ''));

  // Object URLs, not data URLs: a data URL of a 4MB banner in state is a 5MB
  // string re-rendered on every keystroke elsewhere on the form.
  const [logoPreview, setLogoPreview] = useState('');
  const [bannerPreview, setBannerPreview] = useState('');
  const [allLinks, setAllLinks] = useState(false);
  useEffect(() => {
    if (!logo) { setLogoPreview(''); return undefined; }
    const url = URL.createObjectURL(logo);
    setLogoPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [logo]);
  useEffect(() => {
    if (!banner) { setBannerPreview(''); return undefined; }
    const url = URL.createObjectURL(banner);
    setBannerPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [banner]);

  const load = useCallback(async () => {
    if (!ref) {
      setLoading(false);
      setError(tt('tEdit.noTournament', 'No tournament named.'));
      return;
    }
    setLoading(true);
    setError('');
    try {
      const [res, fmt, orgs, mine] = await Promise.all([
        fetch(`${API}/tournament/view-tournament/${ref}/`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        }),
        fetch(`${API}/tournament/formats/`).catch(() => null),
        token
          ? fetch(`${API}/organization/mine/?for=tournaments`, {
              headers: { Authorization: `Bearer ${token}` },
            }).catch(() => null)
          : null,
        token
          ? fetch(`${API}/tournament/${ref}/access/`, {
              headers: { Authorization: `Bearer ${token}` },
            }).catch(() => null)
          : null,
      ]);
      if (mine && mine.ok) {
        const who = (await mine.json().catch(() => ({})))?.data;
        setMayOwn(!(who?.role === 'org' && !who?.may_own));
      }
      const body = await res.json().catch(() => ({}));
      if (fmt && fmt.ok) {
        const fb = await fmt.json().catch(() => ({}));
        setFormats(fb?.data?.formats || []);
      }
      // A list that will not load leaves the field out and the rest of the
      // form still opens. This is never the reason an edit screen fails.
      if (orgs && orgs.ok) {
        const ob = await orgs.json().catch(() => ({}));
        setMyOrgs(ob?.data?.organizations || []);
      }
      if (body.status === 'moved' && body.data?.slug && body.data.slug !== ref) {
        router.replace(`/tournaments/${body.data.slug}/edit`);
        return;
      }
      if (!res.ok || body.status !== 'success') {
        setError(apiMessage(tt, body, 'api.couldNotLoadTournament',
          'That tournament could not be opened.'));
        return;
      }
      const t = body.data?.tournament || body.data;
      setTournamentId(t.tournament_id ?? t.id ?? null);
      setCurrent({
        logo: t.tournament_logo || t.logo || '',
        banner: t.tournament_banner || t.banner || '',
        rules: t.rules_document || '',
      });
      setRemoved({ logo: false, banner: false, rules: false });
      setTouched({ prize: false, sponsors: false, league: false });
      setHeld({
        drawn: Boolean(t.bracket_drawn),
        finished: t.status === 'completed' || t.status === 'cancelled',
        cancelled: t.status === 'cancelled',
        refunds: Boolean(t.check_in?.refund_no_shows_locked),
      });
      setExtra({
        prize_distribution: Array.isArray(t.prize_distribution)
          ? t.prize_distribution.map((row) => ({
            position: row.position,
            prize: row.amount ?? row.prize,
            amount: row.amount ?? row.prize,
            currency: row.currency || t.prize_currency || 'VC',
            extras: row.extras ?? '',
            extras_amount: row.extras_amount ?? null,
          }))
          : [],
        winner_prize: t.winner_prize != null ? String(t.winner_prize).replace(/\.0+$/, '') : '',
        sponsors: Array.isArray(t.sponsors)
          ? t.sponsors.map((s) => ({ id: s.id, name: s.name || '', type: s.type || '', username: s.username || '', logo: s.logo || null, hadLogo: !!s.logo }))
          : [],
        points_win: t.league?.points_win ?? 3,
        points_draw: t.league?.points_draw ?? 1,
        points_loss: t.league?.points_loss ?? 0,
        players_per_team: t.league?.players_per_team ?? '',
        tiebreakers: Array.isArray(t.league?.tiebreakers) ? t.league.tiebreakers : [],
      });
      setEpoch((n) => n + 1);
      const shaped = {
        tournament_title: t.tournament_title || t.title || t.name || '',
        tournament_description: t.tournament_description || '',
        tournament_rules: t.tournament_rules || '',
        welcome_message: t.welcome_message || '',
        tournament_game: t.game || '',
        game_mode: t.game_mode || '',
        series_id: t.series_id != null ? String(t.series_id) : '',
        bracket_type: t.bracket_type || t.format || '',
        // Blank stays blank: a draft with nothing chosen says so.
        tournament_type: playType(t.tournament_type),
        tournament_visibility: t.tournament_visibility || 'public',
        tournament_access: accessKind(t.tournament_access),
        tournament_location: t.tournament_location || '',
        virtual_link: t.virtual_link || '',
        start_date_and_time: forInput(t.start_date_and_time || t.start_date),
        end_date_and_time: forInput(t.end_date_and_time || t.end_date),
        reg_start_date_and_time: forInput(t.registration_opens_at || t.reg_start_date_and_time),
        reg_end_date_and_time: forInput(t.registration_closes_at || t.reg_end_date_and_time),
        team_size: Number(t.team_size) > 0 ? String(t.team_size) : '',
        // One capacity box. The server keeps it under two names.
        player_size: String(t.max_number_of_teams || t.player_size || ''),
        min_number_of_participants: t.min_number_of_teams != null ? String(t.min_number_of_teams) : '',
        entry_fee: t.entry_fee || '',
        entry_fee_price: t.entry_fee_price != null ? String(t.entry_fee_price) : '',
        prize_type: prizeType(t.prize_type),
        prize_pool_total: t.prize_pool_total != null ? String(t.prize_pool_total) : '',
        prize_currency: t.prize_currency || 'VC',
        approve_registrations: !!t.approve_registrations,
        score_confirmation_mode: t.score_confirmation_mode || 'both_players_confirm',
        // Whose name it runs in. Blank is a real answer and the common one:
        // most tournaments belong to a person rather than an organisation.
        organization: t.organization?.id != null ? String(t.organization.id) : '',
        ...Object.fromEntries(SOCIALS.map(([k]) => [k, t[k] || ''])),
      };
      setCurrentOrg(t.organization?.id != null ? t.organization : null);
      setOriginal(shaped);
      setForm(shaped);
      setOriginalOptions(t.options || {});
      setOptions(t.options || {});
      setHalfMinutes(t.half_minutes ?? null);
    } catch (err) {
      console.error('Load tournament error:', err);
      setError(tt('api.networkError', 'Could not reach the server.'));
    } finally {
      setLoading(false);
    }
  }, [ref, token, tt, router]);

  useEffect(() => {
    if (status === 'loading') return;
    load();
  }, [status, load]);

  const set = (key, value) => setForm((f) => ({ ...f, [key]: value }));

  const changed = useMemo(() => {
    if (!form || !original) return [];
    return Object.keys(form).filter((k) => form[k] !== original[k]);
  }, [form, original]);

  const optionsChanged = useMemo(
    () => !!options && JSON.stringify(options) !== JSON.stringify(originalOptions || {}),
    [options, originalOptions]);

  const removalCount = Object.values(removed).filter(Boolean).length;
  const touchedCount = Object.values(touched).filter(Boolean).length;
  const dirty = changed.length > 0 || optionsChanged || !!logo || !!banner || !!rulesDoc
    || removalCount > 0 || touchedCount > 0;

  // The wizard's pieces report through one adapter. Stable on purpose: each of
  // them runs an effect that lists it as a dependency.
  const setExtraKey = useCallback((key, value) => setExtra((e) => (e ? { ...e, [key]: value } : e)), []);
  const prizeUpdate = useCallback((key, value) => {
    if (key === 'prize_distribution_type') setForm((f) => (f ? { ...f, prize_type: value || f.prize_type } : f));
    else if (key === 'prize_currency') setForm((f) => (f ? { ...f, prize_currency: value } : f));
    else if (key === 'prize_pool_total') setForm((f) => (f ? { ...f, prize_pool_total: value === null ? '' : String(value) } : f));
    else setExtraKey(key, value);
  }, [setExtraKey]);
  const sponsorsUpdate = useCallback((key, value) => { if (key === 'sponsors') setExtraKey('sponsors', value); }, [setExtraKey]);
  const leagueUpdate = useCallback((key, value) => setExtraKey(key, value), [setExtraKey]);

  const save = async () => {
    if (saving || !tournamentId) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      // Only what moved. The endpoint treats absent as unchanged, so sending
      // the whole form would write the ten columns this screen cannot show.
      const sponsorRows = touched.sponsors ? (extra?.sponsors || []) : [];
      const sponsorFiles = sponsorRows.some((s) => s?.logoFile instanceof File);
      const hasFiles = !!(logo || banner || rulesDoc || sponsorFiles);

      // The parts that are not plain form fields, as the API reads them.
      const more = {};
      if (removed.logo && !logo) more.clear_tournament_logo = true;
      if (removed.banner && !banner) more.clear_tournament_banner = true;
      if (removed.rules && !rulesDoc) more.clear_rules_document = true;
      if (touched.prize && extra) {
        // A winner-takes-all prize is one row the server writes from
        // winner_prize; sending the table as well would wipe it.
        if (form.prize_type === 'winner_takes_all') {
          more.winner_prize = parseFloat(extra.winner_prize) || 0;
          more.prize_currency = form.prize_currency || 'VC';
        }
        else {
          more.prize_data = (extra.prize_distribution || []).map((prize, index) => ({
            position: prize.position || index + 1,
            amount: prize.amount ?? prize.prize ?? null,
            currency: prize.currency || form.prize_currency || 'VC',
            extras: prize.extras ?? prize.extra ?? '',
            extras_amount: prize.extras_amount ?? null,
          }));
          more.prize_currency = form.prize_currency || 'VC';
        }
      }
      if (touched.league && extra) {
        more.points_win = String(extra.points_win ?? 3);
        more.points_draw = String(extra.points_draw ?? 1);
        more.points_loss = String(extra.points_loss ?? 0);
        more.players_per_team = String(extra.players_per_team || form.team_size || 1);
        more.tiebreakers = Array.isArray(extra.tiebreakers) ? extra.tiebreakers : [];
      }
      if (touched.sponsors) {
        more.sponsor_names = sponsorRows.map((s) => s.name || '');
        // The link to an account needs a type the server knows.
        more.sponsor_types = sponsorRows.map((s) => (
          s.type && s.type !== 'individual' ? s.type : s.username ? 'user' : ''));
        more.sponsor_usernames = sponsorRows.map((s) => s.username || '');
        // A kept sponsor keeps its logo, unless the logo was cancelled.
        more.sponsor_ids = sponsorRows.map((s) => (s.id && (s.logo || !s.hadLogo) ? String(s.id) : ''));
      }
      let init;
      if (hasFiles) {
        const fd = new FormData();
        changed.forEach((k) => fd.append(k, form[k] === null ? '' : String(outValue(k, form[k]))));
        if (optionsChanged) fd.append('options', JSON.stringify(options));
        Object.entries(more).forEach(([k, v]) => fd.append(k, typeof v === 'object' ? JSON.stringify(v) : String(v)));
        if (touched.sponsors) {
          // Only the logos really chosen, each with the index of its sponsor:
          // an empty file part is dropped by the server's parser, so a blank
          // slot cannot hold a place and position would shift the logos.
          const where = [];
          sponsorRows.forEach((s, i) => {
            if (s?.logoFile instanceof File) {
              fd.append('sponsor_logos', s.logoFile);
              where.push(i);
            }
          });
          fd.append('sponsor_logo_index', JSON.stringify(where));
        }
        if (logo) fd.append('tournament_logo', logo);
        if (banner) fd.append('tournament_banner', banner);
        if (rulesDoc) fd.append('rules_document', rulesDoc);
        init = { method: 'PUT', headers: { Authorization: `Bearer ${token}` }, body: fd };
      } else {
        const payload = {};
        changed.forEach((k) => { payload[k] = outValue(k, form[k]); });
        if (optionsChanged) payload.options = options;
        Object.assign(payload, more);
        init = {
          method: 'PUT',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        };
      }
      const res = await fetch(`${API}/tournament/edit-tournament/${tournamentId}/`, init);
      const body = await res.json().catch(() => ({}));
      if (!res.ok || body.status !== 'success') {
        setError(apiMessage(tt, body, 'api.couldNotSaveTournament',
          'That could not be saved.'));
        return;
      }
      setNotice(tt('tEdit.saved', 'Saved.'));
      setLogo(null);
      setBanner(null);
      setRulesDoc(null);
      // A rename moves the address. Reloading against the old slug would work
      // through SlugHistory, but the bar would keep showing last month's name.
      const movedTo = body.data?.slug;
      if (movedTo && movedTo !== ref) router.replace(`/tournaments/${movedTo}/edit?renamed=1`);
      else await load();
    } catch (err) {
      console.error('Save tournament error:', err);
      setError(tt('api.networkError', 'Could not reach the server.'));
    } finally {
      setSaving(false);
    }
  };

  const hubCards = [
    ['', 'tEdit.hubActions', 'Run it', 'tEdit.hubActionsSub', 'Open check-in, start it, cancel it'],
    ['match-control', 'tEdit.hubMatches', 'Scores and matches', 'tEdit.hubMatchesSub', 'Enter results, correct one, settle a dispute'],
    ['participants', 'tEdit.hubParticipants', 'Who is playing', 'tEdit.hubParticipantsSub', 'Entrants, check-in, remove somebody'],
    ['invitations', 'tEdit.hubInvites', 'Invitations', 'tEdit.hubInvitesSub', 'Ask people in directly'],
    ['brackets', 'tEdit.hubBrackets', 'Bracket', 'tEdit.hubBracketsSub', 'Generate it, seed it, fix a pairing'],
    ['production', 'tEdit.hubProduction', 'Stream and overlays', 'tEdit.hubProductionSub', 'Graphics bound to this tournament'],
    ['reminders', 'tEdit.hubReminders', 'Reminders', 'tEdit.hubRemindersSub', 'What players are told, and when'],
    ['stats', 'tEdit.hubStats', 'Player stats', 'tEdit.hubStatsSub', 'What is counted, and what it is worth'],
  ];

  // What each closed section says (CEO, 12 November 2026, inbox 594-9): the
  // page reads as a summary of the tournament, and a section opens only to
  // change something in it.
  const pick = (list, value) => {
    const row = list.find(([v]) => v === value);
    return row ? tt(row[1], row[2]) : '';
  };
  const join = (...parts) => parts.filter(Boolean).join(' \u00b7 ');
  // Offered only while the stored value is blank; a choice cannot be unmade.
  const unchosen = (key) => !original?.[key]
    && <option value="">{tt('tEdit.notChosen', 'Not chosen')}</option>;
  const atVenue = ['physical', 'hybrid'].includes(form?.tournament_type);
  const playedOnline = ['online', 'hybrid'].includes(form?.tournament_type);
  const summaries = form ? {
    what: join(form.tournament_title, form.tournament_game, form.game_mode),
    art: (logoPreview || current.logo) && (bannerPreview || current.banner)
      ? tt('tEdit.sumArtBoth', 'Logo and banner set')
      : (logoPreview || current.logo)
        ? tt('tEdit.sumArtLogo', 'Logo set, no banner yet')
        : (bannerPreview || current.banner)
          ? tt('tEdit.sumArtBanner', 'Banner set, no logo yet')
          : tt('tEdit.sumArtNone', 'No logo or banner yet'),
    format: join(
      (formats.find((f) => (f.key || f.id) === form.bracket_type) || {}).label || form.bracket_type,
      pick(ACCESS, form.tournament_access),
      held.finished ? tt('tEdit.finishedShort', 'Finished') : '',
      form.player_size ? tt('tEdit.sumPlaces', '{n} places').replace('{n}', form.player_size)
        : placesText(tt, null)),
    when: join(
      form.start_date_and_time ? formatWithZone(form.start_date_and_time) : tt('tEdit.sumNoStart', 'No start set'),
      pick(TYPES, form.tournament_type),
      atVenue ? form.tournament_location : ''),
    money: join(
      form.entry_fee === 'Paid'
        ? tt('tEdit.sumEntryPaid', '{n} VENT COINS to enter').replace('{n}', formatNumber(Number(form.entry_fee_price) || 0))
        : form.entry_fee === 'Free' ? tt('tEdit.entryFree', 'Free') : '',
      pick(PRIZE_TYPES, form.prize_type)),
    sponsors: extra && extra.sponsors.filter((x) => (x.name || '').trim()).length > 0
      ? extra.sponsors.filter((x) => (x.name || '').trim()).map((x) => x.name).join(', ')
      : tt('tEdit.sumNoSponsors', 'No sponsors yet'),
    links: (() => {
      const n = SOCIALS.filter(([k]) => (form[k] || '').trim()).length;
      return n === 0 ? tt('tEdit.sumNoLinks', 'No links yet')
        : plural(tt, n, 'tEdit.sumLinksOne', '{n} link', 'tEdit.sumLinks', '{n} links');
    })(),
  } : {};
  const chosenSeries = (games.find((g) => (g.name || g.game_title) === form?.tournament_game)?.series) || [];
  const formatName = (key) => {
    const found = formats.find((f) => (f.key || f.id) === key);
    return found?.label || found?.name || key;
  };
  const socialsShown = SOCIALS.filter(([k], i) => allLinks || i < SOCIALS_FIRST || (form?.[k] || '').trim());

  return (
    <div className={styles.pageContainer}>
      <Header />
      <MobileHeader />
      <main className={styles.mainContainer}>
        <Sidebar />
        <div className={styles.rightPane}>
          <div className={styles.headRow}>
            <div>
              {/* The shared link: arrow and words one aligned target (audit L39). */}
              <BackLink href="/tournaments/my-tournaments">
                {tt('tEdit.back', 'My tournaments')}
              </BackLink>
              <h1 className={styles.pageTitle}>{tt('tEdit.title', 'Edit tournament')}</h1>
              <p className={styles.pageSub}>
                {tt('tEdit.sub', 'Change what needs changing. Only what you touch is sent, so nothing else on the tournament moves.')}
              </p>
            </div>
            {ref && <Link href={`/tournaments/${ref}`} className={styles.ghostBtn}>
              {tt('tEdit.view', 'View the public page')}
            </Link>}
          </div>

          {/* Everything else about this tournament, named for what it opens
              rather than for the screen it happens to live on. */}
          {ref && <div className={styles.hub}>
            <p className={styles.hubTitle}>{tt('tEdit.hubTitle', 'Run this tournament')}</p>
            <div className={styles.hubGrid}>
              {hubCards.map(([tab, nameKey, name, subKey, sub]) => (
                <Link key={nameKey}
                      href={`/tournaments/${ref}/manage${tab ? `?tab=${tab}` : ''}`}
                      className={styles.hubCard}>
                  <span className={styles.hubName}>{tt(nameKey, name)}</span>
                  <span className={styles.hubSub}>{tt(subKey, sub)}</span>
                </Link>
              ))}
            </div>
          </div>}

          {loading ? (
            <p className={styles.muted}>{tt('ui.loading.33ce', 'Loading…')}</p>
          ) : !form ? (
            <div className={styles.errorCard}>
              <LuTriangleAlert aria-hidden="true" />
              <p>{error || tt('tEdit.notFound', 'That tournament could not be opened.')}</p>
            </div>
          ) : (
            <div className={styles.form}>
              <Fold title={tt('tEdit.secWhat', 'What it is')} summary={summaries.what}>

              <label className={styles.field}>
                <span className={styles.label}>{tt('tEdit.name', 'Name')}</span>
                <input className={styles.input} value={form.tournament_title}
                       onChange={(e) => set('tournament_title', e.target.value)} />
                <span className={styles.hint}>
                  {tt('tEdit.nameHint', 'Renaming changes the address. Every link already shared keeps working.')}
                </span>
              </label>

              <label className={styles.field}>
                <span className={styles.label}>{tt('tEdit.game', 'Game')}</span>
                <select className={styles.input} value={form.tournament_game}
                        onChange={(e) => { set('tournament_game', e.target.value); set('series_id', ''); }}>
                  <option value="">{tt('tEdit.gameNone', 'Not set')}</option>
                  {gameTitles.map((g) => <option key={g} value={g}>{g}</option>)}
                </select>
                <span className={styles.hint}>
                  {tt('tEdit.gameHint', 'Changing the game clears a series chosen under the old one, and any requirement that was about that game.')}
                </span>
              </label>

              {/* The edition of the game, for the titles that have editions. */}
              {chosenSeries.length > 0 && (
                <label className={styles.field}>
                  <span className={styles.label}>{tt('tEdit.edition', 'Edition')}</span>
                  <select className={styles.input} value={form.series_id}
                          onChange={(e) => set('series_id', e.target.value)}>
                    <option value="">{tt('tEdit.anyEdition', 'Any edition')}</option>
                    {chosenSeries.map((sr) => (
                      <option key={sr.id} value={String(sr.id)}>
                        {sr.name}{sr.release_year ? ` (${sr.release_year})` : ''}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              {/* Whose name it runs in.
                  CEO, 4 September 2026: "how to add events or tournaments to
                  an organization? i dont see that path". There was none: the
                  column and both endpoints have accepted this the whole time
                  and no screen ever sent it. Hidden entirely for the many
                  people who are in no organisation. */}
              {myOrgs.length > 0 && (
                <label className={styles.field}>
                  <span className={styles.label}>{tt('tEdit.org', 'Run by')}</span>
                  <select className={styles.input} value={form.organization} disabled={!mayOwn}
                          onChange={(e) => set('organization', e.target.value)}>
                    <option value="">{tt('tEdit.orgNone', 'Just me')}</option>
                    {currentOrg && !myOrgs.some((org) => org.id === currentOrg.id)
                      && <option value={currentOrg.id}>{currentOrg.name}</option>}
                    {myOrgs.map((org) => (
                      <option key={org.id} value={org.id}>{org.name}</option>
                    ))}
                  </select>
                  <span className={styles.hint}>
                    {tt('tEdit.orgHint', 'A tournament run by an organisation appears on its page and in the feed of everybody following it.')}
                  </span>
                </label>
              )}

              <label className={styles.field}>
                <span className={styles.label}>{tt('tEdit.mode', 'Mode')}</span>
                <input className={styles.input} value={form.game_mode}
                       placeholder={tt('tEdit.modePlaceholder', 'Squads, 1v1, Ultimate Team...')}
                       onChange={(e) => set('game_mode', e.target.value)} />
              </label>

              <label className={styles.field}>
                <span className={styles.label}>{tt('tEdit.description', 'Description')}</span>
                <textarea className={styles.area} rows={4} value={form.tournament_description}
                          onChange={(e) => set('tournament_description', e.target.value)} />
              </label>

              <label className={styles.field}>
                <span className={styles.label}>{tt('tEdit.rules', 'Rules')}</span>
                <textarea className={styles.area} rows={5} value={form.tournament_rules}
                          onChange={(e) => set('tournament_rules', e.target.value)} />
              </label>

              <label className={styles.field}>
                <span className={styles.label}>{tt('tEdit.welcome', 'Welcome message')}</span>
                <textarea className={styles.area} rows={3} maxLength={1000} value={form.welcome_message}
                          onChange={(e) => set('welcome_message', e.target.value)} />
                <span className={styles.hint}>{tt('tEdit.welcomeHint', 'Sent to every entrant when their place is confirmed, and shown on the tournament page. Leave it empty to send the standard welcome with the start time.')}</span>
              </label>

              <label className={styles.field}>
                <span className={styles.label}>{tt('tEdit.rulesDoc', 'Rules document')}</span>
                {current.rules && !removed.rules && !rulesDoc && (
                  <span className={styles.hint}>
                    <a href={mediaUrl(current.rules)} target="_blank" rel="noreferrer">
                      {tt('tEdit.rulesDocCurrent', 'Current file')}
                    </a>
                  </span>
                )}
                <input className={styles.file} type="file" accept=".pdf,.doc,.docx"
                       onChange={(e) => { setRulesDoc(e.target.files?.[0] || null); setRemoved((r) => ({ ...r, rules: false })); }} />
                {rulesDoc && <span className={styles.hint}>{rulesDoc.name}</span>}
                {current.rules && !removed.rules && !rulesDoc && (
                  <button type="button" className={`${styles.moreLinks} quietBTN`}
                          onClick={() => setRemoved((r) => ({ ...r, rules: true }))}>
                    {tt('tEdit.rulesDocRemove', 'Remove the file')}
                  </button>
                )}
                {removed.rules && !rulesDoc && <span className={styles.hint}>{tt('tEdit.rulesDocRemoved', 'The file comes off when you save.')}</span>}
              </label>

              </Fold>

              <Fold title={tt('tEdit.secArt', 'Logo and banner')} summary={summaries.art}>
              <div className={styles.artRow}>
                <div className={styles.artBox}>
                  <span className={styles.label}>{tt('tEdit.logo', 'Logo')}</span>
                  {(logoPreview || (current.logo && !removed.logo)) && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img onError={hideBroken} className={styles.artLogo}
                         src={logoPreview || mediaUrl(current.logo)}
                         alt={tt('tEdit.logoAlt', 'The tournament logo')} />
                  )}
                  <input className={styles.file} type="file" accept="image/*"
                         onChange={(e) => { setLogo(e.target.files?.[0] || null); setRemoved((r) => ({ ...r, logo: false })); }} />
                  {(logoPreview || current.logo) && !removed.logo && (
                    <button type="button" className={`${styles.moreLinks} quietBTN`}
                            onClick={() => { setLogo(null); setRemoved((r) => ({ ...r, logo: true })); }}>
                      {tt('tEdit.removeLogo', 'Remove the logo')}
                    </button>
                  )}
                </div>
                <div className={styles.artBox}>
                  <span className={styles.label}>{tt('tEdit.banner', 'Banner')}</span>
                  {(bannerPreview || (current.banner && !removed.banner)) && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img onError={hideBroken} className={styles.artBanner}
                         src={bannerPreview || mediaUrl(current.banner)}
                         alt={tt('tEdit.bannerAlt', 'The tournament banner')} />
                  )}
                  <input className={styles.file} type="file" accept="image/*"
                         onChange={(e) => { setBanner(e.target.files?.[0] || null); setRemoved((r) => ({ ...r, banner: false })); }} />
                  {(bannerPreview || current.banner) && !removed.banner && (
                    <button type="button" className={`${styles.moreLinks} quietBTN`}
                            onClick={() => { setBanner(null); setRemoved((r) => ({ ...r, banner: true })); }}>
                      {tt('tEdit.removeBanner', 'Remove the banner')}
                    </button>
                  )}
                </div>
              </div>

              </Fold>

              <Fold title={tt('tEdit.secFormat', 'Format and entry')} summary={summaries.format}>

              {held.finished && (
                <p className={styles.hint}>{held.cancelled
                  ? tt('tEdit.cancelled', 'This tournament was cancelled.')
                  : tt('tEdit.finished', 'This tournament has finished.')}</p>
              )}

              {held.drawn || held.finished ? (
                <div className={styles.field}>
                  <span className={styles.label}>{tt('tEdit.format', 'Format')}</span>
                  <p>{formatName(form.bracket_type)}</p>
                  {held.drawn && !held.finished && ref && (
                    <Link href={`/tournaments/${ref}/manage?tab=brackets`} className={styles.ghostBtn}>
                      {tt('tEdit.changeFormatThere', 'Change it under Brackets')}
                    </Link>
                  )}
                </div>
              ) : (
                <label className={styles.field}>
                  <span className={styles.label}>{tt('tEdit.format', 'Format')}</span>
                  <select className={styles.input} value={form.bracket_type}
                          onChange={(e) => set('bracket_type', e.target.value)}>
                    {unchosen('bracket_type')}
                    {formats.length === 0 && form.bracket_type
                      && <option value={form.bracket_type}>{form.bracket_type}</option>}
                    {formats
                      .filter((f) => runsAlone(f) || (f.key || f.id) === form.bracket_type)
                      .map((f) => (
                        <option key={f.key || f.id} value={f.key || f.id}>
                          {f.label || f.name || f.key}
                        </option>
                      ))}
                  </select>
                </label>
              )}

              <div className={styles.pair}>
                <label className={styles.field}>
                  <span className={styles.label}>{tt('tEdit.access', 'Who enters')}</span>
                  <select className={styles.input} value={form.tournament_access} disabled={held.finished}
                          onChange={(e) => set('tournament_access', e.target.value)}>
                    {unchosen('tournament_access')}
                    {ACCESS.map(([v, k, d]) => <option key={v} value={v}>{tt(k, d)}</option>)}
                  </select>
                </label>
                <label className={styles.field}>
                  <span className={styles.label}>{tt('tEdit.visibility', 'Who can see it')}</span>
                  <select className={styles.input} value={form.tournament_visibility}
                          onChange={(e) => set('tournament_visibility', e.target.value)}>
                    {VISIBILITY.map(([v, k, d]) => <option key={v} value={v}>{tt(k, d)}</option>)}
                  </select>
                </label>
              </div>

              {/* A private one: which venues may still show it (inbox 651).
                  On the saved value, which is what the server answers by. */}
              {original?.tournament_visibility === 'private' && token && (
                <VenueShows kind="tournament" recordRef={tournamentId} token={token} />
              )}

              <div className={styles.pair}>
                {/* A team size only where teams enter (inbox 588). */}
                {takesTeams(form.tournament_access) && <label className={styles.field}>
                  <span className={styles.label}>{tt('tEdit.teamSize', 'Players per team')}</span>
                  <input className={styles.input} type="number" min="1" value={form.team_size}
                         disabled={held.finished}
                         onChange={onNumberTyped((v) => set('team_size', v))} />
                </label>}
                <label className={styles.field}>
                  <span className={styles.label}>{tt('tChoice.places', 'Places')}</span>
                  <input className={styles.input} type="number" min="2" value={form.player_size}
                         disabled={held.finished}
                         onChange={onNumberTyped((v) => set('player_size', v))} />
                  <span className={styles.hint}>{tt('tChoice.emptyNoLimit', 'Leave empty for no limit')}</span>
                </label>
              </div>

              <div className={styles.pair}>
                <label className={styles.field}>
                  <span className={styles.label}>{tt('tChoice.fewestToStart', 'Fewest needed to start')}</span>
                  <input className={styles.input} type="number" min="2" value={form.min_number_of_participants}
                         disabled={held.finished}
                         onChange={onNumberTyped((v) => set('min_number_of_participants', v))} />
                  {takesPlayers(form.tournament_access) && takesTeams(form.tournament_access) && (
                    <span className={styles.hint}>
                      {tt('tChoice.placesBoth', 'A team takes one place and a single player takes one place.')}
                    </span>
                  )}
                </label>
              </div>

              <label className={styles.check}>
                <input type="checkbox" checked={form.approve_registrations}
                       onChange={(e) => set('approve_registrations', e.target.checked)} />
                <span>{tt('tEdit.approve', 'I approve each entry myself')}</span>
              </label>

              <label className={styles.field}>
                <span className={styles.label}>{tt('tEdit.scoreMode', 'How a score becomes final')}</span>
                <select className={styles.input} value={form.score_confirmation_mode}
                        onChange={(e) => set('score_confirmation_mode', e.target.value)}>
                  {SCORE_MODES.map(([v, k, d]) => <option key={v} value={v}>{tt(k, d)}</option>)}
                </select>
              </label>

              </Fold>

              <Fold title={tt('tEdit.secWhen', 'When and where')} summary={summaries.when}>

              <div className={styles.pair}>
                <label className={styles.field}>
                  <span className={styles.label}>{tt('tEdit.start', 'Starts')}</span>
                  <DateField value={form.start_date_and_time} withTime defaultTime="18:00"
                             onChange={(e) => set('start_date_and_time', e?.target ? e.target.value : e)} />
                </label>
                <label className={styles.field}>
                  <span className={styles.label}>{tt('tEdit.end', 'Ends')}</span>
                  <DateField value={form.end_date_and_time} withTime defaultTime="21:00"
                             onChange={(e) => set('end_date_and_time', e?.target ? e.target.value : e)} />
                </label>
              </div>

              <div className={styles.pair}>
                <label className={styles.field}>
                  <span className={styles.label}>{tt('tEdit.regOpens', 'Registration opens')}</span>
                  <DateField value={form.reg_start_date_and_time} withTime defaultTime="18:00"
                             onChange={(e) => set('reg_start_date_and_time', e?.target ? e.target.value : e)} />
                </label>
                <label className={styles.field}>
                  <span className={styles.label}>{tt('tEdit.regCloses', 'Registration closes')}</span>
                  <DateField value={form.reg_end_date_and_time} withTime defaultTime="21:00"
                             onChange={(e) => set('reg_end_date_and_time', e?.target ? e.target.value : e)} />
                </label>
              </div>

              <label className={styles.field}>
                <span className={styles.label}>{tt('tEdit.where', 'Where it happens')}</span>
                <select className={styles.input} value={form.tournament_type}
                        onChange={(e) => set('tournament_type', e.target.value)}>
                  {unchosen('tournament_type')}
                  {TYPES.map(([v, k, d]) => <option key={v} value={v}>{tt(k, d)}</option>)}
                </select>
              </label>

              {atVenue && (
                <label className={styles.field}>
                  <span className={styles.label}>{tt('tEdit.location', 'Venue')}</span>
                  <input className={styles.input} value={form.tournament_location}
                         onChange={(e) => set('tournament_location', e.target.value)} />
                </label>
              )}

              {/* The wizard's "hide the location" stores no venue at all, so an
                  empty venue IS the hidden state: there is nothing else saved to
                  show or to tick. */}
              {atVenue && (
                <p className={styles.hint}>
                  {tt('tEdit.locationEmptyHides', 'Leave the venue empty to keep it private. Nothing is shown to the public.')}
                </p>
              )}

              {playedOnline && (
                <label className={styles.field}>
                  <span className={styles.label}>{tt('tEdit.link', 'Link for people joining online')}</span>
                  <input className={styles.input} value={form.virtual_link}
                         onChange={(e) => set('virtual_link', e.target.value)} />
                </label>
              )}

              </Fold>

              <Fold title={tt('tEdit.secMoney', 'Money')} summary={summaries.money}>

              <div className={styles.pair}>
                <label className={styles.field}>
                  <span className={styles.label}>{tt('tEdit.entryFee', 'Entry')}</span>
                  <select className={styles.input} value={form.entry_fee} disabled={held.finished || !mayOwn}
                          onChange={(e) => set('entry_fee', e.target.value)}>
                    {unchosen('entry_fee')}
                    <option value="Free">{tt('tEdit.entryFree', 'Free')}</option>
                    <option value="Paid">{tt('tEdit.entryPaid', 'Paid')}</option>
                  </select>
                </label>
                {form.entry_fee === 'Paid' && (
                  <label className={styles.field}>
                    <span className={styles.label}>{tt('tEdit.entryPrice', 'Entry fee in VENT COINS')}</span>
                    <input className={styles.input} type="number" min="0" value={form.entry_fee_price}
                           disabled={held.finished || !mayOwn}
                           onChange={onNumberTyped((v) => set('entry_fee_price', v))} />
                  </label>
                )}
              </div>

              {/* The wizard's own prize step: type, currency, announced pool and
                  every place. Sent only once somebody touches it. */}
              {!mayOwn && <p className={styles.hint}>
                {tt('tEdit.moneyOrganiserOnly', 'Only the organiser can change the entry fee, the prizes and whose name this runs in.')}
              </p>}
              {extra && mayOwn && (
                <div onInput={touch('prize')} onClick={touch('prize')}>
                  <PrizeDistributionInside key={`prize-${epoch}`}
                    formData={{
                      prize_distribution_type: form.prize_type,
                      prize_distribution: extra.prize_distribution,
                      prize_currency: form.prize_currency,
                      prize_pool_total: form.prize_pool_total,
                      winner_prize: extra.winner_prize,
                    }}
                    updateFormData={prizeUpdate} />
                </div>
              )}

              </Fold>

              {/* The format, who enters and the fee go in too: without them the
                  format's own settings (every place, the streak, home and away)
                  could be set in the wizard and never changed (inbox 588). */}
              <TournamentOptions formData={{
                options: options || {},
                bracket_type: form.bracket_type,
                tournament_game: form.tournament_game,
                half_minutes: halfMinutes,
                tournament_access: form.tournament_access,
                entry_fee: form.entry_fee === 'Paid' ? Number(form.entry_fee_price) || 0 : 0,
                score_confirmation_mode: form.score_confirmation_mode,
                refund_locked: held.refunds,
                money_locked: !mayOwn,
                max_number_of_participants: form.player_size,
                team_size: form.team_size,
              }} live
                                 updateFormData={(key, value) => { if (key === 'options') setOptions(value); }} />

              {extra && isLeagueFormat(form.bracket_type) && (
                <Fold title={tt('tEdit.secLeague', 'How the table is scored')}
                      summary={`${extra.points_win}-${extra.points_draw}-${extra.points_loss}`}>
                  <div onInput={touch('league')} onClick={touch('league')}>
                    <LeagueSetup key={`league-${epoch}`}
                      formData={{
                        points_win: extra.points_win, points_draw: extra.points_draw,
                        points_loss: extra.points_loss, players_per_team: extra.players_per_team,
                        tiebreakers: extra.tiebreakers, team_size: form.team_size,
                        max_number_of_participants: form.player_size,
                        tournament_access: form.tournament_access,
                        game: form.tournament_game,
                      }}
                      updateFormData={leagueUpdate} />
                  </div>
                </Fold>
              )}

              {extra && (
                <Fold title={tt('tEdit.secSponsors', 'Sponsors')} summary={summaries.sponsors}>
                  <div onInput={touch('sponsors')} onClick={touch('sponsors')}>
                    <Sponsors key={`sponsors-${epoch}`}
                      formData={{ sponsors: extra.sponsors }}
                      updateFormData={sponsorsUpdate} />
                  </div>
                </Fold>
              )}

              <Fold title={tt('tEdit.secLinks', 'Where people can follow it')} summary={summaries.links}>
                <div className={styles.socialGrid}>
                  {socialsShown.map(([key, label]) => (
                    <label key={key} className={styles.field}>
                      <span className={styles.label}>{label}</span>
                      <input className={styles.input} value={form[key]} inputMode="url"
                             onChange={(e) => set(key, e.target.value)} />
                    </label>
                  ))}
                </div>
                {socialsShown.length < SOCIALS.length && (
                  <button type="button" className={`${styles.moreLinks} quietBTN`} onClick={() => setAllLinks(true)}>
                    {tt('tEdit.moreLinks', 'More links ({n})').replace('{n}', SOCIALS.length - socialsShown.length)}
                  </button>
                )}
              </Fold>

              {error && <p className={styles.problem} role="alert">{error}</p>}
              {notice && <p className={styles.notice} role="status">{notice}</p>}

              <div className={styles.actions}>
                <button type="button" className={`${styles.primaryBtn} redBTN`}
                        onClick={save} disabled={saving || !dirty}>
                  {saving ? tt('ui.saving', 'Saving...') : tt('ui.save', 'Save')}
                </button>
                {dirty && <span className={styles.hint}>
                  {plural(tt, changed.length + (optionsChanged ? 1 : 0) + (logo ? 1 : 0) + (banner ? 1 : 0) + (rulesDoc ? 1 : 0) + removalCount + touchedCount,
                    'tEdit.pendingOne', '{n} change not saved yet',
                    'tEdit.pending', '{n} changes not saved yet')}
                </span>}
              </div>
            </div>
          )}
        </div>
      </main>
      <BottomMenu />
    </div>
  );
};

const EditTournamentPage = () => (
  <Suspense fallback={<div style={{ minHeight: '100vh', backgroundColor: '#131316' }} />}>
    <EditTournamentContent />
  </Suspense>
);

// The old `?id=` address. It renders nothing itself any more: it resolves the
// record, learns its name, and replaces itself with the named address. The
// component above is still the one implementation - `/tournaments/[slug]/edit` imports it.
//
// Kept rather than deleted because this address has been shared and
// bookmarked, and the slug rule says every address a thing has ever had keeps
// working. See src/components/legacy-id-route/LegacyIdRoute.js.
const EditTournamentPageLegacy = () => (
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
      to={slug => `/tournaments/${encodeURIComponent(slug)}/edit`}
      fallback="/tournaments/my-tournaments"
    />
  </Suspense>
);

export default EditTournamentPageLegacy;
