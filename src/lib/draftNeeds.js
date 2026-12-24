// What a draft still needs before it can be published. The server refuses a
// publish without these (`_CHOICES_TO_PUBLISH`), and never stores a draft
// without a name, a game and its dates, so these two are the whole list.
const CHOICES = [
  ['tournament_type', 'draft.need.type', 'online or in person'],
  ['tournament_access', 'draft.need.access', 'teams or single players'],
];

export function draftNeeds(draft, tt) {
  return CHOICES.filter(([field]) => !draft?.[field]).map(([, key, english]) => tt(key, english));
}

/** One sentence for a card or a row. */
export function draftNeedsLine(draft, tt) {
  const needs = draftNeeds(draft, tt);
  if (!needs.length) return tt('draft.ready', 'Ready to publish');
  return tt('draft.stillNeeds', 'Still needs: {list}').replace('{list}', needs.join(', '));
}
