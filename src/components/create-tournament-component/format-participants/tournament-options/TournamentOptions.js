import { useCallback, useMemo, useState } from 'react';
import InfoTip from '@/components/info-tip/InfoTip';
import createTournamentStyles from '@/styles/create-tournament/create-tournament.module.css';
import styles from './tournament-options.module.css';
import { useT } from '@/i18n/LanguageProvider';
import { useTx } from '@/i18n/LanguageProvider';
import { useVerification } from '@/lib/platformModules';
import { formatKey } from '@/lib/formatLabel';
import { COUNTRIES, isKnownCountry } from '@/constants/countries';
import Fold from '@/components/fold/Fold';
import useGames from '@/hooks/useGames';
import { useFormatShape } from '@/lib/formatCatalogue';
import { uses } from '@/lib/tournamentChoices';
import { plannedCount, plannedSeats } from '../tournament-format/TournamentFormat';

// The settings an organiser configures beyond the headline fields. Every one of
// these changes what the platform does: who is refused at registration, how the
// draw is made, who forfeits for not turning up. Nothing here is decorative.
//
// Grouped by the question it answers rather than by data type, because an
// organiser thinks "who can enter" and "what happens if they do not show up",
// not "booleans" and "integers".

const CHECK_IN_CHOICES = [{
  value: 0,
  label: 'No check-in'
}, {
  value: 10,
  label: '10 minutes before'
}, {
  value: 15,
  label: '15 minutes before'
}, {
  value: 30,
  label: '30 minutes before'
}, {
  value: 60,
  label: '1 hour before'
}];
// How long a score one side reports waits for the other side before it stands
// on its own (P4b). The server takes 1 to 1440 minutes, or 0 for off; a time
// that is not one of these is a custom one (inbox 652, CEO 10 December 2026).
const AUTO_CONFIRM_MAX = 1440;
const AUTO_CONFIRM_CHOICES = [{
  value: 0,
  key: 'opts.autoConfirmOff',
  label: 'Off'
}, {
  value: 15,
  key: 'opts.autoConfirm15',
  label: '15 minutes'
}, {
  value: 30,
  key: 'opts.autoConfirm30',
  label: '30 minutes'
}, {
  value: 60,
  key: 'opts.autoConfirm60',
  label: '1 hour'
}, {
  value: 1440,
  key: 'opts.autoConfirm1440',
  label: '1 day'
}];
const AUTO_CONFIRM_PRESETS = new Set(AUTO_CONFIRM_CHOICES.map(c => c.value));
const SEEDING_CHOICES = [{
  value: 'registration',
  label: 'Registration order',
  hint: 'First to sign up gets the first seed.'
}, {
  value: 'random',
  label: 'Random draw',
  hint: 'Shuffled when the bracket is generated.'
}, {
  value: 'ranked',
  label: 'By ranking',
  hint: 'Strongest entrants are kept apart until late rounds.'
}, {
  value: 'rating',
  label: 'By rating (Elo)',
  hint: 'From every match played on V-ENT in this game. Anybody new starts level.'
}, {
  value: 'manual_order',
  label: 'I will seed it myself',
  hint: 'You set the order before generating.'
}];
export const DEFAULT_OPTIONS = {
  check_in_minutes: 15,
  forfeit_without_check_in: true,
  // 0 is off: the opponent confirms, or the organiser records the score.
  auto_confirm_minutes: 0,
  // 0: counted in minutes. On a football game, 1 or 2 halves (inbox 652).
  auto_confirm_halves: 0,
  refund_no_shows: false,
  seeding_method: 'registration',
  third_place_match: false,
  every_place: false,
  streak_target: 0,
  // 0: the format's own answer (League home and away, round robin once).
  legs: 0,
  best_of_mode: 'fixed',
  best_of: 1,
  best_of_final: 3,
  match_interval_minutes: 30,
  restrict_country: '',
  min_age: 0,
  require_verified_email: true,
  require_kyc: false,
  require_screenshot: false,
  // Football only: half-time scores are recorded too (inbox 653).
  half_time_scores: false,
  dispute_window_minutes: 1440
};
// One line per group of settings: the closed groups on the edit screen say it,
// and so does the wizard's review step (K152).
// `verification`: a saved identity rule is not said while nobody is verified (752).
// `entry` is the format's catalogue entry: a setting it does not use is not said (K123).
export const sayOptions = (tt, tx, options, bracketType, entry, halves = options.auto_confirm_halves || 0, verification = false) => {
  const fmt = formatKey(bracketType);
  const labelOf = (list, value) => {
    const row = list.find(c => c.value === value);
    return row ? (row.key ? tt(row.key, row.label) : tx(row.label)) : '';
  };
  const join = (...parts) => parts.filter(Boolean).join(', ');
  return {
    checkIn: options.check_in_minutes > 0
      ? join(labelOf(CHECK_IN_CHOICES, options.check_in_minutes),
        options.forfeit_without_check_in ? tt('opts.sumForfeit', 'no-shows forfeited') : tt('opts.sumNoForfeit', 'nobody forfeited'))
      : tx('No check-in'),
    seeding: join(uses(entry, 'seeding') ? labelOf(SEEDING_CHOICES, options.seeding_method) : '',
      options.every_place && uses(entry, 'every_place') ? tt('opts.everyPlace', 'Play for every place')
        : options.third_place_match && uses(entry, 'third_place') ? tt('opts.sumThird', 'a third-place match') : ''),
    legs: (options.legs || (fmt === 'league' ? 2 : 1)) === 2 ? tt('opts.legsHomeAway', 'Home and away') : tt('opts.legsOnce', 'Once'),
    matches: join(
      fmt === 'battle_royale' || !uses(entry, 'best_of') ? ''
        : options.best_of_mode === 'escalating' && uses(entry, 'final_length')
          ? tt('opts.sumBestOfRise', 'Best of {a}, final best of {b}').replace('{a}', options.best_of).replace('{b}', options.best_of_final)
          : tt('opts.sumBestOf', 'Best of {n}').replace('{n}', options.best_of),
      tt('opts.sumBreak', '{n} minute breaks').replace('{n}', options.match_interval_minutes),
      halves === 1 ? tt('opts.sumAutoConfirmHalf1', 'scores confirm on their own after 1 half')
        : halves > 1 ? tt('opts.sumAutoConfirmHalves', 'scores confirm on their own after {n} halves').replace('{n}', halves)
          : Number(options.auto_confirm_minutes) > 0 ? tt('opts.sumAutoConfirm', 'scores confirm on their own after {n} minutes').replace('{n}', options.auto_confirm_minutes) : '',
      options.require_screenshot ? tt('opts.sumScreenshot', 'screenshot with every result') : '',
      options.half_time_scores ? tt('opts.sumHalfTime', 'half-time scores recorded') : ''),
    who: join(options.restrict_country || tt('ui.open.everyone.4558', 'Open to everyone'),
      options.min_age > 0 ? tt('opts.sumMinAge', '{n} and over').replace('{n}', options.min_age) : '',
      verification && options.require_kyc ? tt('opts.sumKyc', 'verified identity') : options.require_verified_email ? tt('opts.sumEmail', 'verified email') : ''),
  };
};
// The whole row used to be one <button> with the InfoTip's own <button> inside
// it. That is invalid HTML, React logs a hydration error for it on every load,
// and pressing the tip flipped the switch instead of explaining it. The row is
// a container now, the switch is the button, and the tip sits beside it.
const Toggle = ({
  id,
  label,
  hint,
  checked,
  onChange,
  // Held by the server: shown as it is, and the hint says why.
  held = false,
  tip
}) => <div className={`${styles.toggleRow} ${checked ? styles.toggleRowOn : ''}`}>
    <button type="button" id={id} role="switch" aria-checked={checked} className={styles.toggleHit} disabled={held} onClick={() => onChange(!checked)}>
      <span className={styles.toggleText}>
        <span className={styles.toggleLabel}>{label}</span>
        {hint ? <span className={styles.toggleHint}>{hint}</span> : null}
      </span>
      <span className={`${styles.toggleTrack} ${checked ? styles.toggleTrackOn : ''}`}>
        <span className={styles.toggleKnob} />
      </span>
    </button>
    {tip ? <InfoTip id={tip} className={styles.toggleTip} /> : null}
  </div>;
// One settings group. On the edit page (`live`) it is a fold whose closed row
// says the group's current answer, "Check-in: 15 minutes before, no-shows
// forfeited" (CEO, 12 November 2026, inbox 594-9); in the wizard it stays an
// open panel, because there every group is being answered for the first time.
// Defined outside the component so a re-render never remounts the inputs.
const Group = ({
  live,
  title,
  tip,
  summary,
  children
}) => live ? <Fold as="h4" tone="inset" title={title} summary={summary} aside={tip ? <InfoTip id={tip} /> : null}>
      {children}
    </Fold> : <div className={styles.group}>
      <h4 className={styles.groupTitle}>{title}{tip ? <InfoTip id={tip} /> : null}</h4>
      {children}
    </div>;

// The formats decided by a table, which is where "each pair meets" means
// something. Same set the server schedules as a round robin.
const TABLE_KEYS = new Set(['round_robin', 'league', 'ladder', 'aggregate_2v2', 'league_phase']);
const TournamentOptions = ({
  formData = {},
  updateFormData,
  // On a tournament that already runs (the edit page): the same settings, and
  // the intro says when a change takes effect.
  live = false
}) => {
  const tx = useTx();
  const tt = useT();
  const verification = useVerification();
  const options = useMemo(() => ({
    ...DEFAULT_OPTIONS,
    ...(formData.options || {})
  }), [formData.options]);
  const set = useCallback((key, value) => {
    updateFormData('options', {
      ...options,
      [key]: value
    });
  }, [options, updateFormData]);
  const number = (key, value, fallback) => {
    const parsed = parseInt(value, 10);
    set(key, Number.isNaN(parsed) ? fallback : parsed);
  };
  // Auto-confirm: a preset, or a custom number of minutes (inbox 652). Custom
  // is pressed while the organiser is typing one, and whenever the saved time
  // is not a preset, so a custom time saved earlier opens as custom.
  // On a football game it may also be counted in halves (inbox 652): the
  // server says which games are football and how long a half is (from the
  // "Half length" game setting); this screen only asks.
  const { games } = useGames();
  const gameTitle = formData.game || formData.tournament_game || '';
  const football = Boolean(games.find(g => (g.game_title || g.name) === gameTitle)?.football);
  const halves = football ? Number(options.auto_confirm_halves) || 0 : 0;
  const [customConfirm, setCustomConfirm] = useState(false);
  const confirmMinutes = Number(options.auto_confirm_minutes) || 0;
  const customOn = !halves && (customConfirm || !AUTO_CONFIRM_PRESETS.has(confirmMinutes));
  const pickConfirm = value => {
    setCustomConfirm(false);
    updateFormData('options', { ...options, auto_confirm_minutes: value, auto_confirm_halves: 0 });
  };
  const openCustom = () => {
    setCustomConfirm(true);
    updateFormData('options', { ...options, auto_confirm_minutes: confirmMinutes || 10, auto_confirm_halves: 0 });
  };
  const pickHalves = n => {
    setCustomConfirm(false);
    set('auto_confirm_halves', n);
  };
  // undefined: the wizard, nothing saved yet; null: saved with no half length.
  const halfMinutes = formData.half_minutes;
  const halvesHint = typeof halfMinutes === 'number' && halfMinutes > 0
    ? tt('opts.halvesAre', 'A half is {m} minutes in your game settings, so this is {t} minutes.')
      .replace('{m}', halfMinutes).replace('{t}', halfMinutes * halves)
    : halfMinutes === null
      ? tt('opts.halvesNeedLength', 'Add a game setting named Half length (for example 6 minutes) so V-ENT knows how long a half is. Until then nothing is confirmed on its own.')
      : tt('opts.halvesFromSetting', 'V-ENT counts a half from the game setting named Half length (for example 6 minutes), further down this page. Without it nothing is confirmed on its own.');
  const typeCustom = raw => {
    const parsed = parseInt(raw, 10);
    set('auto_confirm_minutes', Number.isNaN(parsed) ? 0 : Math.min(AUTO_CONFIRM_MAX, Math.max(0, parsed)));
  };
  const fmt = formatKey(formData.bracket_type);
  // Only what the chosen format reads is offered, and nothing about scores
  // where the organiser is the only one who records them.
  const { entry } = useFormatShape(
    formData.bracket_type, plannedCount(formData), plannedSeats(formData), options.legs || 0);
  const battleRoyale = fmt === 'battle_royale';
  const organizerRecords = battleRoyale || formData.score_confirmation_mode === 'organizer_only';
  const listed = Array.isArray(entry?.uses);
  const showSeeding = uses(entry, 'seeding');
  const showThird = !options.every_place && uses(entry, 'third_place');
  const showEveryPlace = listed ? uses(entry, 'every_place') : fmt === 'single_elimination';
  const showStreak = listed ? uses(entry, 'streak') : fmt === 'winner_stays_on';
  const showLegs = listed ? uses(entry, 'legs') : TABLE_KEYS.has(fmt);
  const showBestOf = !battleRoyale && uses(entry, 'best_of');
  const showFinal = !battleRoyale && uses(entry, 'final_length');
  const escalating = showFinal && options.best_of_mode === 'escalating';
  // What each group says while it is closed (live only).
  const sum = sayOptions(tt, tx, options, formData.bracket_type, entry, halves, verification);
  return <div className={createTournamentStyles.createSubSectionContainer}>
      <div className={createTournamentStyles.innerCreateSubSectionContainer}>
        <h3 className={createTournamentStyles.tournamentTypeH3}>{tt("ui.tournament.settings.3aa2", "Tournament Settings")}</h3>
        <p className={styles.sectionIntro}>
          {live
            ? tt("opts.liveIntro", "Changes apply from the moment you save. A stage that is already drawn keeps its draw and seeding; check-in, timing, score and no-show rules apply to every match not finished yet.")
            : tt("ui.these.decide.who.can.4b61", "These decide who can enter, how the draw is made, and what happens when somebody\n          does not turn up. You can change them until the bracket is generated.")}
        </p>

        {/* ---------------------------------------------------- check-in */}
        <Group live={live} title={tt("ui.check.4843", "Check-in")} tip="checkInWindow" summary={sum.checkIn}>
          <p className={styles.groupHint}>
            {tt("ui.entrants.confirm.they.are.d80c", "Entrants confirm they are actually there before the bracket is built. Without it,\n            round one is full of people who signed up weeks ago and forgot.")}
          </p>

          <div className={styles.choiceRow}>
            {CHECK_IN_CHOICES.map(choice => <button type="button" key={choice.value} className={`${styles.chip} ${options.check_in_minutes === choice.value ? styles.chipOn : ''}`} onClick={() => set('check_in_minutes', choice.value)}>
                {tx(choice.label)}
              </button>)}
          </div>

          {options.check_in_minutes > 0 && <Toggle id="forfeit_without_check_in" tip="forfeitNoCheckIn" label={tt("ui.forfeit.anyone.who.does.41e7", "Forfeit anyone who does not check in")} hint={tt("opts.forfeitHint", "You press the button. Nothing is removed automatically.")} checked={options.forfeit_without_check_in} onChange={v => set('forfeit_without_check_in', v)} />}

          {/* Whether a paid entrant taken out for not checking in is refunded.
              Off keeps the fee (CEO decision D-1). Only on a paid tournament,
              and held on once somebody has paid on the promise of it. */}
          {options.check_in_minutes > 0 && options.forfeit_without_check_in && Number(formData.entry_fee) > 0 && <Toggle id="refund_no_shows" label={tt("opts.refundNoShows", "Refund anyone taken out for not checking in")} hint={formData.money_locked ? tt("tEdit.moneyOrganiserOnly", "Only the organiser can change the entry fee, the prizes and whose name this runs in.") : formData.refund_locked && options.refund_no_shows ? tt("opts.refundNoShowsLocked", "People have paid expecting a refund if they miss check-in, so this stays on.") : tt("opts.refundNoShowsHint", "Off: an entry fee paid by somebody who does not check in is kept. On: it goes back to their wallet when you close check-in.")} checked={Boolean(options.refund_no_shows)} held={Boolean(formData.money_locked || formData.refund_locked && options.refund_no_shows)} onChange={v => {
            if (formData.money_locked || !v && formData.refund_locked) return;
            set('refund_no_shows', v);
          }} />}
        </Group>

        {/* ----------------------------------------------------- seeding */}
        {(showSeeding || showThird || showEveryPlace || showStreak)
          && <Group live={live} title={tt("ui.seeding.2ac9", "Seeding")} tip="seedingMethod" summary={sum.seeding}>
          {showSeeding && <div className={styles.seedGrid}>
            {SEEDING_CHOICES.map(choice => <button type="button" key={choice.value} className={`${styles.seedCard} ${options.seeding_method === choice.value ? styles.seedCardOn : ''}`} onClick={() => set('seeding_method', choice.value)}>
                <span className={styles.seedLabel}>{tx(choice.label)}</span>
                <span className={styles.seedHint}>{tx(choice.hint)}</span>
              </button>)}
          </div>}

          {showThird && <Toggle id="third_place_match" tip="thirdPlaceMatch" label={tt("ui.play.third.place.match.f507", "Play a third-place match")} hint={tt("opts.thirdPlaceHint", "The two semi-final losers play for third. Needed if your prize table pays a third place.")} checked={options.third_place_match} onChange={v => set('third_place_match', v)} />}

          {/* Matches for every place: losers keep playing for fifth, seventh
              and every place below, so every entrant finishes somewhere of
              their own. Single elimination only (CEO, 28 September 2026). */}
          {showEveryPlace && <Toggle id="every_place" label={tt("opts.everyPlace", "Play for every place")} hint={tt("opts.everyPlaceHint", "Losers keep playing for the places below, so every entrant finishes in a place of their own. Replaces the third-place match.")} checked={Boolean(options.every_place)} onChange={v => updateFormData('options', { ...options, every_place: v, third_place_match: v ? false : options.third_place_match })} />}

          {/* Winner stays on: one pass, or run until a streak. */}
          {showStreak && <label className={styles.field} htmlFor="streak_target">
              <span className={styles.fieldLabel}>{tt("opts.streakTarget", "Wins in a row that end it")}</span>
              <select id="streak_target" className={`${createTournamentStyles.inputText} ${createTournamentStyles.inputWithDropdown} ${styles.select}`} value={options.streak_target || 0} onChange={e => number('streak_target', e.target.value, 0)}>
                <option value={0}>{tt("opts.streakOnePass", "None: everybody gets one challenge")}</option>
                {[2, 3, 4, 5, 7, 10].map(n => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>}
        </Group>}

        {/* A table: each pair meets once, or home and away (inbox 440). */}
        {showLegs && <Group live={live} title={tt("opts.legs", "Each pair meets")} summary={sum.legs}>
            <div className={styles.choiceRow}>
              {[[1, 'opts.legsOnce', 'Once'], [2, 'opts.legsHomeAway', 'Home and away']].map(([n, k, en]) => {
            const shown = options.legs || (formatKey(formData.bracket_type) === 'league' ? 2 : 1);
            return <button type="button" key={n} aria-pressed={shown === n} className={`${styles.chip} ${shown === n ? styles.chipOn : ''}`} onClick={() => set('legs', n)}>
                  {tt(k, en)}
                </button>;
          })}
            </div>
            <p className={styles.groupHint}>{tt("opts.legsHint", "Home and away plays every pair twice, sides swapped, so it doubles the matches.")}</p>
          </Group>}

        {/* ----------------------------------------------------- matches */}
        <Group live={live} title={tt("ui.matches.ee2d", "Matches")} tip="bestOfMode" summary={sum.matches}>

          {/* A battle royale is lobbies scored by placement, not a series of
              games between two sides, so it has no "best of" (inbox 588). */}
          {showFinal && <div className={styles.choiceRow}>
            <button type="button" className={`${styles.chip} ${options.best_of_mode === 'fixed' ? styles.chipOn : ''}`} onClick={() => set('best_of_mode', 'fixed')}>
              {tt("ui.same.length.every.round.62d4", "Same length every round")}
            </button>
            <button type="button" className={`${styles.chip} ${options.best_of_mode === 'escalating' ? styles.chipOn : ''}`} onClick={() => set('best_of_mode', 'escalating')}>
              {tt("ui.longer.as.progresses.f82f", "Longer as it progresses")}
            </button>
          </div>}

          <div className={styles.fieldRow}>
            {showBestOf && <label className={styles.field} htmlFor="best_of">
              <span className={styles.fieldLabel}>
                {escalating ? tx("First round is best of") : tx("Best of")}
              </span>
              <select id="best_of" className={`${createTournamentStyles.inputText} ${createTournamentStyles.inputWithDropdown} ${styles.select}`} value={options.best_of} onChange={e => number('best_of', e.target.value, 1)}>
                {[1, 3, 5, 7, 9].map(n => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>}

            {showBestOf && escalating && <label className={styles.field} htmlFor="best_of_final">
                <span className={styles.fieldLabel}>{tt("ui.final.best.ca0a", "Final is best of")}</span>
                <select id="best_of_final" className={`${createTournamentStyles.inputText} ${createTournamentStyles.inputWithDropdown} ${styles.select}`} value={options.best_of_final} onChange={e => number('best_of_final', e.target.value, 3)}>
                  {[1, 3, 5, 7, 9].map(n => <option key={n} value={n}>{n}</option>)}
                </select>
              </label>}

            <label className={styles.field} htmlFor="match_interval_minutes">
              <span className={styles.fieldLabel}>{tt("opts.breakMinutes", "Break between matches, in minutes")}<InfoTip id="matchInterval" /></span>
              <input id="match_interval_minutes" type="number" min="5" max="600" className={`${createTournamentStyles.inputNumber} ${styles.select}`} value={options.match_interval_minutes} onChange={e => number('match_interval_minutes', e.target.value, 30)} />
            </label>

            {/* How long a player has to dispute a result once it is in. It was
                saved as 30 minutes with no control and never read; 24 hours is
                what players always had (CEO, 27 September 2026). */}
            {!organizerRecords && <label className={styles.field} htmlFor="dispute_window_minutes">
              <span className={styles.fieldLabel}>{tt("opts.disputeWindow", "Time to dispute a result")}</span>
              <select id="dispute_window_minutes" className={`${createTournamentStyles.inputText} ${createTournamentStyles.inputWithDropdown} ${styles.select}`} value={options.dispute_window_minutes} onChange={e => number('dispute_window_minutes', e.target.value, 1440)}>
                <option value={30}>{tt("opts.dispute30", "30 minutes")}</option>
                <option value={120}>{tt("opts.dispute120", "2 hours")}</option>
                <option value={720}>{tt("opts.dispute720", "12 hours")}</option>
                <option value={1440}>{tt("opts.dispute1440", "24 hours")}</option>
                <option value={2880}>{tt("opts.dispute2880", "48 hours")}</option>
              </select>
            </label>}
          </div>

          {!organizerRecords && <>
          {/* A score one side reports that the other never answers is confirmed
              after this long, as if they had agreed (P4b). Off by default. */}
          <p className={styles.fieldLabel}>{tt("opts.autoConfirm", "Confirm a reported score on its own")}</p>
          <div className={styles.choiceRow}>
            {AUTO_CONFIRM_CHOICES.map(choice => {
            const on = !halves && !customOn && confirmMinutes === choice.value;
            return <button type="button" key={choice.value} aria-pressed={on} className={`${styles.chip} ${on ? styles.chipOn : ''}`} onClick={() => pickConfirm(choice.value)}>
                {tt(choice.key, choice.label)}
              </button>;
          })}
            <button type="button" aria-pressed={customOn} className={`${styles.chip} ${customOn ? styles.chipOn : ''}`} onClick={openCustom}>
              {tt('opts.autoConfirmCustom', 'Custom')}
            </button>
          </div>
          {customOn && <div className={styles.fieldRow}>
              <label className={styles.field} htmlFor="auto_confirm_minutes">
                <span className={styles.fieldLabel}>{tt('opts.autoConfirmMinutes', 'Minutes, from 1 to 1440')}</span>
                <input id="auto_confirm_minutes" type="number" inputMode="numeric" min="1" max={AUTO_CONFIRM_MAX} step="1" className={`${createTournamentStyles.inputNumber} ${styles.select}`} value={confirmMinutes || ''} onChange={e => typeCustom(e.target.value)} />
              </label>
            </div>}
          {football && <>
              <p className={styles.fieldLabel}>{tt('opts.autoConfirmHalves', 'Or count it in halves')}</p>
              <div className={styles.choiceRow}>
                {[[1, 'opts.autoConfirmHalf1', '1 half'], [2, 'opts.autoConfirmHalf2', '2 halves, a whole match']].map(([n, k, en]) => <button type="button" key={n} aria-pressed={halves === n} className={`${styles.chip} ${halves === n ? styles.chipOn : ''}`} onClick={() => pickHalves(n)}>
                    {tt(k, en)}
                  </button>)}
              </div>
              {halves > 0 && <p className={styles.groupHint}>{halvesHint}</p>}
            </>}
          <p className={styles.groupHint}>
            {tt("opts.autoConfirmHint", "A score one side reports is confirmed after this long if the other side does not answer.")}
          </p>

          <Toggle id="require_screenshot" tip="requireScreenshot" label={tt("ui.require.screenshot.every.result.bf3a", "Require a screenshot with every result")} hint={tt("opts.screenshotHint", "Disputes are far easier to settle when there is a picture attached.")} checked={options.require_screenshot} onChange={v => set('require_screenshot', v)} />
          </>}
          {/* Half-time scores (inbox 653): football only, and entered by
              staff even where players report nothing. */}
          {football && <Toggle id="half_time_scores" label={tt('opts.halfTimeScores', 'Record the half-time score')} hint={tt('opts.halfTimeHint', 'The sides, or whoever records results, can send the half-time score as well as the full-time one. It shows on the bracket and the stream, and never ends a match.')} checked={Boolean(options.half_time_scores)} onChange={v => set('half_time_scores', v)} />}
        </Group>

        {/* --------------------------------------------------- who enters */}
        <Group live={live} title={tt("ui.who.can.enter.a8dd", "Who can enter")} tip="restrictCountry" summary={sum.who}>
          <p className={styles.groupHint}>
            {tt("ui.anyone.who.does.not.2351", "Anyone who does not meet these is turned away at registration, before they pay\n            an entry fee.")}
          </p>

          <div className={styles.fieldRow}>
            <label className={styles.field} htmlFor="restrict_country">
              <span className={styles.fieldLabel}>{tt("ui.country.d523", "Country")}<InfoTip id="restrictCountry" /></span>
              {/* A list, not a text box. The value here is compared against
                  the entrant's own `user.country`, so free text on either side
                  meant an organiser could type "Naija" and turn away every
                  Nigerian on the platform without anything looking wrong. Both
                  ends now pick from src/constants/countries.js.

                  A value already saved that is not on the list stays
                  selectable, so an old restriction is never silently dropped. */}
              <select id="restrict_country" className={`${createTournamentStyles.inputText} ${styles.select}`} value={options.restrict_country || ''} onChange={e => set('restrict_country', e.target.value)}>
                <option value="">{tt("ui.open.everyone.4558", "Open to everyone")}</option>
                {options.restrict_country && !isKnownCountry(options.restrict_country) && <option value={options.restrict_country}>{options.restrict_country}</option>}
                {COUNTRIES.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </label>

            <label className={styles.field} htmlFor="min_age">
              <span className={styles.fieldLabel}>{tt("ui.minimum.age.6d60", "Minimum age")}<InfoTip id="minAge" /></span>
              <input id="min_age" type="number" min="0" max="99" className={`${createTournamentStyles.inputNumber} ${styles.select}`} value={options.min_age} onChange={e => number('min_age', e.target.value, 0)} />
            </label>
          </div>

          <Toggle id="require_verified_email" tip="requireVerifiedEmail" label={tt("ui.verified.email.address.required.4ad7", "Verified email address required")} checked={options.require_verified_email} onChange={v => set('require_verified_email', v)} />
          {verification && <Toggle id="require_kyc" tip="requireKyc" label={tt("ui.verified.identity.required.299c", "Verified identity required")} hint={tt("opts.kycHint", "Already required automatically on any tournament that charges entry or pays a prize.")} checked={options.require_kyc} onChange={v => set('require_kyc', v)} />}
        </Group>
      </div>
    </div>;
};
export default TournamentOptions;