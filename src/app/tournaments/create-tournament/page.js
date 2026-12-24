'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useSession } from 'next-auth/react';
import Header from '@/components/header/Header';
import MobileHeader from '@/components/mobile-header/MobileHeader';
import Sidebar from '@/components/sidebar/Sidebar';
import BottomMenu from '@/components/bottom-menu/BottomMenu';
import CreateTournamentComponent from '@/components/create-tournament-component/CreateTournamentComponent';
import { ventFetch, API, tokenFrom, toTournament } from '@/components/tournament-lib/tournamentApi';
import { clearDraft, readDraft, writeDraft } from '@/lib/wizardDraft';
import styles from './create-tournament.module.css';
import { useT } from '@/i18n/LanguageProvider';
const SOCIAL_LINK_KEYS = ['facebook_link', 'twitter_link', 'instagram_link', 'youtube_link', 'twitch_link', 'kick_link', 'tiktok_link', 'bigolive_link'];

// Maps a fetched tournament/draft payload back into the flat shape the
// wizard persists under localStorage's 'createTournamentData' key, so
// re-opening a draft (?draft_id=…) pre-fills every step. Field names mirror
// what CreateTournamentComponent's submit already sends - see
// tournamentWizardValidation.js for the same field-naming contract.
const mapTournamentToFormData = t => {
  if (!t) return {};
  const webSocialLinks = {};
  SOCIAL_LINK_KEYS.forEach(key => {
    if (t[key]) webSocialLinks[key] = t[key];
  });
  return {
    tournament_title: t.tournament_title ?? t.title ?? t.name ?? '',
    game: t.game ?? t.game_name ?? '',
    game_id: t.game_id ?? null,
    game_mode: t.game_mode ?? '',
    tournament_description: t.tournament_description ?? t.description ?? '',
    tournament_type: t.tournament_type ?? '',
    tournament_location: t.tournament_location ?? t.location ?? '',
    virtual_link: t.virtual_link ?? '',
    hide_location: t.hide_location === true || t.hide_location === 'true',
    start_date_and_time: t.start_date_and_time ?? t.start_date ?? '',
    end_date_and_time: t.end_date_and_time ?? t.end_date ?? '',
    reg_start_date_and_time: t.reg_start_date_and_time ?? '',
    reg_end_date_and_time: t.reg_end_date_and_time ?? '',
    tournament_visibility: t.tournament_visibility ?? t.visibility ?? 'public',
    entry_type: t.entry_type ?? '',
    entry_fee: t.entry_fee ?? t.entry_fee_price ?? '',
    tournament_access: t.tournament_access ?? '',
    team_size: t.team_size ?? '',
    // The wizard says *_participants; the API answers *_teams, and there is
    // no *_participants key on the payload at all. Reading only the wizard's
    // own name meant re-opening a draft found nothing, drew an empty box, and
    // sent the default 32 back - which is why a tournament set to 5 teams
    // went on reporting 0/32.
    min_number_of_participants:
      t.min_number_of_participants ?? t.min_number_of_teams ?? '',
    max_number_of_participants:
      t.max_number_of_participants ?? t.max_number_of_teams ?? t.player_size ?? '',
    number_of_teams:
      t.max_number_of_participants ?? t.max_number_of_teams ?? t.player_size ?? '',
    bracket_type: t.bracket_type ?? '',
    tournament_rules: t.tournament_rules ?? t.rules ?? '',
    prize_distribution_type: t.prize_type ?? t.prize_distribution_type ?? '',
    // The figure the organiser typed and its currency (inbox 403). `prize` on
    // the payload is the coins that pay out; reopening a draft drew those beside
    // the organiser's naira, and saving converted them again.
    prize_currency: t.prize_currency || 'VC',
    prize_pool_total: t.prize_pool_total ?? '',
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
    winner_prize: t.winner_prize ?? '',
    sponsors: Array.isArray(t.sponsors) ? t.sponsors : [],

    // Everything below was collected by the wizard and dropped on the way
    // back in, so re-opening a draft asked for it all again.
    //
    // `options` is the whole of step 2 - who may enter, check-in, rosters,
    // the country restriction. `series_id` is the game edition. `event` is the
    // event this tournament belongs to. The league block is what makes an
    // aggregate table score correctly. The two image URLs are so the step can
    // show what is already saved rather than an empty box, which reads as
    // "your upload was lost".
    options: t.options && typeof t.options === 'object' ? t.options : {},
    // Refunds for no-shows promised to people who have already paid: the
    // switch is shown held on (the server keeps it on regardless).
    refund_locked: Boolean(t.check_in?.refund_no_shows_locked),
    series_id: t.series_id ?? t.tournament_series_id ?? '',
    event: t.event ?? t.event_id ?? '',
    // Whose name it runs in. The mapper had no key for it, and the wizard
    // appends `organization` on every submit with `|| ''` behind it - so
    // re-opening a draft posted an empty organisation and CLEARED whichever
    // one the organiser had chosen. The API reads a slug here, and the
    // detail payload spells it `tournament_organization`.
    organization: t.organization ?? t.tournament_organization?.slug
      ?? t.tournament_organization ?? '',
    points_win: t.points_win ?? t.league?.points_win ?? 3,
    points_draw: t.points_draw ?? t.league?.points_draw ?? 1,
    points_loss: t.points_loss ?? t.league?.points_loss ?? 0,
    players_per_team: t.players_per_team ?? t.league?.players_per_team ?? '',
    tiebreakers: Array.isArray(t.tiebreakers) ? t.tiebreakers
      : (Array.isArray(t.league?.tiebreakers) ? t.league.tiebreakers : []),
    // The organiser's game settings (B5), every one: the owner reads them all.
    game_settings: Array.isArray(t.game_settings) ? t.game_settings : [],
    existing_logo: t.tournament_logo ?? null,
    existing_banner: t.tournament_banner ?? null,

    webSocialLinks,
    ...webSocialLinks
  };
};
function CreateTournamentPageInner() {
  const tt = useT();
  const searchParams = useSearchParams();
  const draftId = searchParams.get('draft_id');
  const router = useRouter();
  const {
    data: session,
    status
  } = useSession();
  // The form reads the draft this browser holds, which the server cannot see.
  // Drawn on the server it is an empty form that is thrown away a moment later
  // with whatever was typed into it, so it waits for the browser.
  const [ready, setReady] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  useEffect(() => {
    if (!draftId) {
      // Anything stamped for a draft is refused by readDraft anyway, but
      // clearing it here means a browser that has been carrying somebody's
      // half-finished draft since before the stamp existed stops carrying it.
      const held = readDraft(localStorage, null);
      if (!Object.keys(held).length) clearDraft(localStorage);
      setReady(true);
      return undefined;
    }
    if (status === 'loading') return undefined;
    let cancelled = false;
    (async () => {
      try {
        clearDraft(localStorage);
        const token = tokenFrom(session);
        const data = await ventFetch(API.TOURNAMENT.VIEW(draftId), {
          token
        });
        const tournament = toTournament(data);
        // Who already helps run it (B5): shown on the wizard's staff step
        // so it never says "nobody yet" about a draft with helpers. Read
        // only there; a change to them is the console's (Actions tab).
        let existingStaff = [];
        try {
          const staffData = await ventFetch(`/tournament/${encodeURIComponent(draftId)}/staff/`, { token });
          existingStaff = [
            ...(staffData?.staff || []).map(p => ({ who: p.username, permissions: p.permissions || [] })),
            ...(staffData?.invites || []).map(i => ({ who: i.email, permissions: i.permissions || [], invited: true })),
          ];
        } catch {
          existingStaff = [];
        }
        if (tournament && !cancelled) {
          // Stamped with the draft it belongs to, so the "start a new
          // tournament" route cannot open pre-filled with it and POST a
          // second row - which is how one tournament became two.
          writeDraft(localStorage, { ...mapTournamentToFormData(tournament), existing_staff: existingStaff }, draftId);
        }
      } catch (err) {
        // Renamed since the link was saved: reopen the draft at its new name.
        if (err?.code === 'SLUG_CHANGED' && err?.data?.slug && !cancelled) {
          router.replace(`/tournaments/create-tournament?draft_id=${encodeURIComponent(err.data.slug)}`);
          return;
        }
        // Do NOT fall through to the wizard. It reads its opening values from
        // localStorage, and that still holds the LAST tournament edited - so a
        // failed load here does not open an empty form, it opens somebody
        // else's tournament under this one's id, and Save writes it over the
        // real record. Stop and offer a retry instead.
        if (!cancelled) setLoadFailed(true);
      } finally {
        if (!cancelled) setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [draftId, session, status, router]);
  return <div className={styles.pageContainer}>
      <Header />
      <MobileHeader />
      <main className={styles.mainContainer}>
        <Sidebar />
        <h1 className={styles.srOnlyTitle}>
          {tt("createTournament.title", "Create a tournament")}
        </h1>
        {loadFailed ? <div className={styles.loadingState}>
            <div className={styles.loadingCard}>
              <span>{tt("createTournament.loadFailed", "This tournament could not be opened, so the form was left closed rather than risk saving over it.")}</span>
              <button type="button" className="btn grnBTN" onClick={() => window.location.reload()}>
                {tt("ui.tryAgain", "Try again")}
              </button>
            </div>
          </div> : ready ? <CreateTournamentComponent draftId={draftId} orgRef={draftId ? null : searchParams.get('org')} /> : <div className={styles.loadingState}>
            <div className={styles.loadingCard}>
              <div className={styles.spinner} />
              <span>{draftId ? tt("ui.loading.draft.b83b", "Loading your draft…") : tt("createTournament.opening", "Opening the form")}</span>
            </div>
          </div>}
      </main>
      <BottomMenu />
    </div>;
}
const CreateTournament = () => <Suspense fallback={<div className={styles.pageContainer} />}>
    <CreateTournamentPageInner />
  </Suspense>;
export default CreateTournament;