// What a draft still needs before it can be published. The server decides, with
// the rule that publishing itself is held to (`missing` on each draft); a screen
// only words it, so a draft can never read ready here and be refused there.
const LABELS = {
  tournament_title: ['draft.need.title', 'a name'],
  game: ['draft.need.game', 'the game'],
  dates: ['draft.need.dates', 'start and end dates'],
  tournament_type: ['draft.need.type', 'online or in person'],
  tournament_access: ['draft.need.access', 'teams or single players'],
  entry_fee: ['draft.need.entry', 'free or paid entry'],
  team_size: ['draft.need.teamSize', 'team size'],
};

/** The words for what is missing, or null when the server did not say. */
export function draftNeeds(draft, tt) {
  if (!Array.isArray(draft?.missing)) return null;
  return draft.missing.map(key => (LABELS[key] ? tt(...LABELS[key]) : key));
}

/** One sentence for a card or a row. Empty when the server did not say. */
export function draftNeedsLine(draft, tt) {
  const needs = draftNeeds(draft, tt);
  if (!needs) return '';
  if (!needs.length) return tt('draft.ready', 'Ready to publish');
  return tt('draft.stillNeeds', 'Still needs: {list}').replace('{list}', needs.join(', '));
}
