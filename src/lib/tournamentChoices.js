/**
 * What a tournament can be set to, one list for the create wizard and Edit,
 * and the two readings of the wizard's form (inbox 720, package B2).
 *
 * The values are the server model's own. Plain functions with no imports, so
 * `node scripts/test-tournament-form.mjs` runs them.
 */

// [value, translation key, English]
export const PLAY_TYPES = [
  ['online', 'tEdit.typeOnline', 'Online'],
  ['physical', 'tEdit.typePhysical', 'In person'],
  ['hybrid', 'tEdit.typeHybrid', 'Both'],
];

// [value, key, English, what it means key, what it means]
export const PLAY_TYPE_HINTS = {
  online: ['tChoice.onlineHint', 'Played only over the internet.'],
  physical: ['tChoice.physicalHint', 'Played in a real place.'],
  hybrid: ['tChoice.hybridHint', 'Played both online and in a real place.'],
};

export const ACCESS = [
  ['team', 'tEdit.accessTeam', 'Teams enter'],
  ['individual', 'tEdit.accessIndividual', 'Players enter on their own'],
  ['team_and_individual', 'tEdit.accessBoth', 'Either'],
];

export const ACCESS_NAMES = [
  ['team', 'ui.access.teams', 'Teams'],
  ['individual', 'ui.access.individuals', 'Individuals'],
  ['team_and_individual', 'ui.access.both', 'Both'],
];

export const ACCESS_HINTS = {
  team: ['ui.access.teams.blurb', 'Only teams can register for this tournament.'],
  individual: ['ui.access.individuals.blurb', 'Only single players can register.'],
  team_and_individual: ['ui.access.both.blurb', 'Teams and single players can both register.'],
};

export const VISIBILITY = [
  ['public', 'tEdit.visPublic', 'Anyone can find it'],
  ['private', 'tChoice.visPrivate', 'Not listed, entry needs an invite code'],
  ['protected', 'tChoice.visProtected', 'Listed, entry needs an invite code'],
];

// The one-word names on the wizard's cards and the review.
export const VISIBILITY_NAMES = [
  ['public', 'ui.public.dc5e', 'Public'],
  ['private', 'ui.private.237d', 'Private'],
  ['protected', 'ui.protected.2853', 'Protected'],
];

export const VISIBILITY_HINTS = {
  public: ['tChoice.publicHint', 'Listed on V-ENT. Anyone can see it and register.'],
  private: ['tChoice.privateHint', 'Not listed. People open it from your link and need an invite code to register.'],
  protected: ['tChoice.protectedHint', 'Listed, so anyone can see it. An invite code is needed to register.'],
};

export const SCORE_MODES = [
  ['both_players_confirm', 'tEdit.scoreBoth', 'Both players confirm the score'],
  ['organizer_only', 'tEdit.scoreOrganizer', 'Only the organiser sets scores'],
  ['screenshot_required', 'tChoice.scoreScreenshot', 'A screenshot is required with the score'],
];

export const PRIZE_TYPES = [
  ['distributed', 'tEdit.prizeDistributed', 'Split between places'],
  ['winner_takes_all', 'tEdit.prizeWinner', 'Winner takes all'],
  ['no_prize', 'tEdit.prizeNone', 'No prize'],
];

// The wizard's prize cards: [value, name key, name, hint key, hint].
export const PRIZE_CARDS = [
  ['distributed', 'tChoice.prizeSplit', 'Distributed', 'tChoice.prizeSplitHint', 'Reward is distributed between winners.'],
  ['winner_takes_all', 'tChoice.prizeOne', 'Winner takes all', 'tChoice.prizeOneHint', 'Winner takes the whole reward.'],
  ['no_prize', 'tChoice.prizeNone', 'No Prize', 'tChoice.prizeNoneHint', 'No reward is given to winners.'],
];

export const TEAM_SIZES = [
  ['2', 'ui.duo.players.15f8', 'Duo (2 players)'],
  ['3', 'ui.trio.players.7ebc', 'Trio (3 players)'],
  ['4', 'ui.quad.players.dc17', 'Quad (4 players)'],
];

export const SOCIAL_KEYS = ['facebook_link', 'twitter_link', 'instagram_link', 'youtube_link',
  'twitch_link', 'kick_link', 'tiktok_link', 'bigolive_link'];

/** The wizard's answers that have no column on the tournament. */
const ANSWER_KEYS = ['scheduleType', 'recurrenceFrequency', 'endCriteria', 'number_cycle'];

const word = (value) => String(value ?? '').trim().toLowerCase().replace(/-/g, '_');

export const playType = (value) => (word(value) === 'virtual' ? 'online' : word(value));

export const accessKind = (value) => ({
  teams: 'team', individuals: 'individual', both: 'team_and_individual',
}[word(value)] || word(value));

export const prizeType = (value) => word(value);

export const takesTeams = (access) => ['team', 'team_and_individual'].includes(accessKind(access));
export const takesPlayers = (access) => ['individual', 'team_and_individual'].includes(accessKind(access));

/** Whether a format reads an option. A catalogue that does not say shows it. */
export const uses = (format, name) => (Array.isArray(format?.uses) ? format.uses.includes(name) : true);

/** Whether a format can be a whole tournament by itself. */
export const runsAlone = (format) => format?.runs_alone !== false;

const TIEBREAK_WORDS = {
  goal_difference: {
    football: ['league.tbGoalDifference', 'Goal difference'],
    other: ['tChoice.tbScoreDifference', 'Score difference'],
  },
  goals_for: {
    football: ['league.tbGoalsFor', 'Goals scored'],
    other: ['tChoice.tbPointsScored', 'Points scored'],
  },
  head_to_head: {
    football: ['league.tbHeadToHead', 'Head to head'],
    other: ['league.tbHeadToHead', 'Head to head'],
  },
  wins: {
    football: ['league.tbWins', 'Most wins'],
    other: ['league.tbWins', 'Most wins'],
  },
};

/** [key, English] for a tie-breaker, in the words of the game being played. */
export const tiebreakerWords = (code, football) =>
  TIEBREAK_WORDS[code]?.[football ? 'football' : 'other'] || null;

/** Coins for a typed amount, rounded as `money.to_coins` does (whole, half up). */
export function toCoins(amount, currency, rates) {
  const value = parseFloat(amount);
  if (!value || value <= 0) return 0;
  if (currency === 'NGN') return Math.round(value / rates.ngn_per_coin);
  if (currency === 'USD') return Math.round((value * rates.ngn_per_usd) / rates.ngn_per_coin);
  return Math.round(value);
}

const OLD_SIZES = { duo: '2', trio: '3', quad: '4' };

/** A form kept in this browser from before the wizard used the model's words. */
export function readStored(form = {}) {
  const out = { ...form };
  if (out.tournament_type) out.tournament_type = playType(out.tournament_type);
  if (out.tournament_access) out.tournament_access = accessKind(out.tournament_access);
  if (out.prize_distribution_type) out.prize_distribution_type = prizeType(out.prize_distribution_type);
  if (OLD_SIZES[out.team_size]) out.team_size = OLD_SIZES[out.team_size];
  // The linked event is kept by its address now; an old database number is dropped.
  if (/^[0-9]+$/.test(String(out.event ?? ''))) out.event = '';
  return out;
}

const text = (value) => (value === undefined || value === null ? '' : String(value));

/** How many can enter: teams count teams, otherwise it is the places box. */
export const placesOf = (form = {}) => text(accessKind(form.tournament_access) === 'team'
  ? (form.number_of_teams ?? form.max_number_of_participants)
  : form.max_number_of_participants);

/**
 * What the wizard sends for `form`, as [name, value] pairs plus the sponsor
 * logo files in the order `sponsor_logo_index` names them. Nothing is defaulted
 * on the organiser's behalf: a blank stays blank and the server decides.
 */
export function wizardPayload(input = {}, { toISO, league = false } = {}) {
  const form = readStored(input);
  const type = form.tournament_type || '';
  const access = form.tournament_access || '';
  const venue = type === 'physical' || type === 'hybrid';
  const online = type === 'online' || type === 'hybrid';
  const prize = form.prize_distribution_type || 'no_prize'; // no card pressed promises nothing
  const fields = [];
  const add = (name, value) => fields.push([name, text(value)]);
  const iso = (value) => (value ? toISO(value) : '');

  add('tournament_title', form.tournament_title);
  add('game', form.game);
  if (form.game_id) add('game_id', form.game_id);
  add('game_mode', form.game_mode);
  add('series_id', form.series_id);
  add('organization', form.organization);
  add('tournament_description', form.tournament_description);
  add('tournament_type', type);
  add('start_date_and_time', iso(form.start_date_and_time));
  add('end_date_and_time', iso(form.end_date_and_time));
  add('reg_start_date_and_time', iso(form.reg_start_date_and_time));
  add('reg_end_date_and_time', iso(form.reg_end_date_and_time));
  const hidden = venue && (form.hide_location === true || form.hide_location === 'true');
  add('tournament_location', venue ? form.tournament_location : '');
  add('virtual_link', online ? form.virtual_link : '');
  add('hide_location', hidden ? 'true' : 'false');
  add('tournament_visibility', form.tournament_visibility || 'public');
  add('entry_type', form.entry_type);
  add('entry_fee_price', form.entry_type === 'Paid' ? form.entry_fee || '0' : '0');
  add('tournament_access', access);
  add('team_size', takesTeams(access) ? form.team_size : '');
  // Only players have this box. Left out, the server keeps what is stored; a
  // blank would put it back to the format's minimum.
  if (takesPlayers(access)) add('min_number_of_participants', form.min_number_of_participants);
  add('max_number_of_participants', placesOf(form));
  add('bracket_type', form.bracket_type);
  add('tournament_rules', form.tournament_rules);
  add('options', JSON.stringify(form.options || {}));

  add('prize_type', prize);
  add('prize_currency', form.prize_currency || 'VC');
  add('prize_pool_total', form.prize_pool_total);
  if (prize === 'winner_takes_all') {
    add('winner_prize', form.winner_prize || '0');
  } else {
    const rows = prize === 'distributed' && Array.isArray(form.prize_distribution)
      ? form.prize_distribution : [];
    add('prize_data', JSON.stringify(rows.map((row, index) => ({
      position: row.position || index + 1,
      amount: row.amount ?? row.prize ?? null,
      currency: form.prize_currency || row.currency || 'VC',
      extras: row.extras ?? '',
      extras_amount: row.extras_amount ?? null,
    }))));
  }

  const sponsors = (Array.isArray(form.sponsors) ? form.sponsors : [])
    .filter((s) => String(s?.name || '').trim());
  const logos = [];
  const logoIndex = [];
  sponsors.forEach((sponsor, index) => {
    if (sponsor.logoFile && typeof sponsor.logoFile === 'object') {
      logos.push(sponsor.logoFile);
      logoIndex.push(index);
    }
  });
  add('sponsor_names', JSON.stringify(sponsors.map((s) => s.name)));
  add('sponsor_types', JSON.stringify(sponsors.map((s) => (
    s.type && s.type !== 'individual' ? s.type : s.username ? 'user' : 'individual'))));
  add('sponsor_usernames', JSON.stringify(sponsors.map((s) => s.username || '')));
  // An id asks the server to keep that sponsor's logo, so a logo taken off
  // goes without one.
  add('sponsor_ids', JSON.stringify(sponsors.map((s) => (
    s.hadLogo && s.logo === null ? '' : s.id ?? ''))));
  add('sponsor_logo_index', JSON.stringify(logoIndex));

  const links = form.webSocialLinks || form;
  SOCIAL_KEYS.forEach((key) => add(key, links[key]));

  if (league) {
    add('points_win', form.points_win ?? 3);
    add('points_draw', form.points_draw ?? 1);
    add('points_loss', form.points_loss ?? 0);
    add('players_per_team', takesTeams(access) ? form.players_per_team || form.team_size || 1 : 1);
    add('tiebreakers', JSON.stringify(Array.isArray(form.tiebreakers) ? form.tiebreakers : []));
  }

  if (Array.isArray(form.game_settings)) {
    add('game_settings', JSON.stringify(form.game_settings
      .filter((r) => (r.label || '').trim())
      .map((r) => ({ label: r.label.trim(), value: (r.value || '').trim(), shown: r.shown !== false }))));
  }
  const helpers = (Array.isArray(form.staff) ? form.staff : [])
    .filter((r) => (r.who || '').trim())
    .map((r) => ({ who: r.who.trim(), permissions: r.permissions?.length ? r.permissions : ['report'] }));
  if (helpers.length) add('staff', JSON.stringify(helpers));

  const answers = {};
  if (hidden) answers.hide_location = true;
  ANSWER_KEYS.forEach((key) => { if (form[key]) answers[key] = String(form[key]); });
  if (form.event) answers.linked_event = String(form.event);
  add('wizard_answers', JSON.stringify(answers));

  return { fields, logos };
}

/** "5000.00" as it was typed: "5000". */
const figure = (value) => (value === undefined || value === null || value === ''
  ? '' : String(value).replace(/\.0+$/, ''));

/** A fetched draft as the wizard's form, every field it was saved with. */
export function draftToForm(t, { toLocal } = {}) {
  if (!t) return {};
  const local = (value) => (value ? toLocal(value) : '');
  const answers = t.wizard_answers || {};
  const links = {};
  SOCIAL_KEYS.forEach((key) => { if (t[key]) links[key] = t[key]; });
  const places = text(t.max_number_of_teams || t.player_size || '');
  const size = Number(t.team_size) > 0 ? String(t.team_size) : '';
  const league = t.league || {};
  return {
    tournament_title: t.tournament_title ?? t.title ?? t.name ?? '',
    game: t.game ?? t.tournament_game ?? '',
    game_id: t.game_id ?? null,
    game_mode: t.game_mode ?? '',
    series_id: t.series_id ?? '',
    tournament_description: t.tournament_description ?? '',
    tournament_type: playType(t.tournament_type),
    tournament_location: t.tournament_location ?? '',
    virtual_link: t.virtual_link ?? '',
    hide_location: answers.hide_location === true,
    start_date_and_time: local(t.start_date_and_time),
    end_date_and_time: local(t.end_date_and_time),
    reg_start_date_and_time: local(t.reg_start_date_and_time),
    reg_end_date_and_time: local(t.reg_end_date_and_time),
    tournament_visibility: t.tournament_visibility || 'public',
    entry_type: t.entry_fee || '',
    entry_fee: t.entry_fee === 'Paid' ? figure(t.entry_fee_price) : '',
    tournament_access: accessKind(t.tournament_access),
    team_size: size,
    min_number_of_participants: text(t.min_number_of_teams || ''),
    max_number_of_participants: places,
    number_of_teams: places,
    bracket_type: t.bracket_type ?? '',
    tournament_rules: t.tournament_rules ?? '',
    options: t.options && typeof t.options === 'object' ? t.options : {},
    refund_locked: Boolean(t.check_in?.refund_no_shows_locked),
    prize_distribution_type: prizeType(t.prize_type),
    prize_currency: t.prize_currency || 'VC',
    prize_pool_total: figure(t.prize_pool_total),
    winner_prize: figure(t.winner_prize),
    // The figure typed, not the coins it pays (inbox 403).
    prize_distribution: (Array.isArray(t.prize_distribution) ? t.prize_distribution : [])
      .map((row) => ({
        position: row.position,
        prize: row.amount ?? row.prize,
        amount: row.amount ?? row.prize,
        currency: row.currency || t.prize_currency || 'VC',
        extras: row.extras ?? '',
        extras_amount: row.extras_amount ?? null,
      })),
    sponsors: (Array.isArray(t.sponsors) ? t.sponsors : []).map((s) => ({
      id: s.id,
      name: s.name || '',
      type: s.type || 'individual',
      username: s.username || '',
      logo: s.logo || null,
      hadLogo: Boolean(s.logo),
    })),
    scheduleType: answers.scheduleType || '',
    recurrenceFrequency: answers.recurrenceFrequency || '',
    endCriteria: answers.endCriteria || '',
    number_cycle: answers.number_cycle || '',
    event: answers.linked_event || '',
    organization: t.organization?.slug ?? (typeof t.organization === 'string' ? t.organization : ''),
    organization_name: t.organization?.name || '',
    points_win: league.points_win ?? 3,
    points_draw: league.points_draw ?? 1,
    points_loss: league.points_loss ?? 0,
    players_per_team: league.players_per_team ?? '',
    tiebreakers: Array.isArray(league.tiebreakers) ? league.tiebreakers : [],
    game_settings: Array.isArray(t.game_settings) ? t.game_settings : [],
    existing_logo: t.tournament_logo ?? null,
    existing_banner: t.tournament_banner ?? null,
    webSocialLinks: links,
    ...links,
  };
}
