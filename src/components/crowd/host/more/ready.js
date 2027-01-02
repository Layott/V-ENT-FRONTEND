// One short ready set for each game that asks: load it, then change anything.
// No brands, no song lines, nobody real.

export const predictions = (tt) => ({
  text: tt('crowd.ready.predText', 'Who takes the next match?'),
  options: [tt('crowd.ready.predRed', 'Red side'), tt('crowd.ready.predGold', 'Gold side')],
});

const choice = (text, ...options) => ({ text, options: options.map((o) => ({ text: o, picture: '' })) });

export const thisOrThat = (tt) => [
  choice(tt('crowd.ready.totRice', 'At a party, which rice?'), tt('crowd.ready.totJollof', 'Jollof'), tt('crowd.ready.totFried', 'Fried rice')),
  choice(tt('crowd.ready.totSwallow', 'Pick your swallow'), tt('crowd.ready.totEba', 'Eba'), tt('crowd.ready.totPounded', 'Pounded yam')),
  choice(tt('crowd.ready.totPlay', 'You would rather'), tt('crowd.ready.totAttack', 'Attack'), tt('crowd.ready.totDefend', 'Defend')),
  choice(tt('crowd.ready.totHow', 'Playing tonight'), tt('crowd.ready.totSquad', 'With my squad'), tt('crowd.ready.totSolo', 'On my own')),
];

/** The right ending is said first, and put at `answer` in the list. */
const line = (answer, before, right, ...others) => {
  const options = [...others];
  options.splice(answer, 0, right);
  return { before, after: '', options, answer };
};

export const finishIt = (tt) => [
  line(1, tt('crowd.ready.finEarly', 'The early bird'), tt('crowd.ready.finWorm', 'catches the worm'),
    tt('crowd.ready.finSleeps', 'sleeps all day'), tt('crowd.ready.finSings', 'sings first')),
  line(0, tt('crowd.ready.finRome', 'Rome was not built in'), tt('crowd.ready.finDay', 'a day'),
    tt('crowd.ready.finWeek', 'a week'), tt('crowd.ready.finYear', 'a year')),
  line(2, tt('crowd.ready.finPatient', 'The patient dog eats the'), tt('crowd.ready.finFat', 'fattest bone'),
    tt('crowd.ready.finLast', 'last crumb'), tt('crowd.ready.finCold', 'cold soup')),
  line(1, tt('crowd.ready.finWater', 'No matter how far you throw a stone, it will'), tt('crowd.ready.finLand', 'land somewhere'),
    tt('crowd.ready.finFly', 'keep flying'), tt('crowd.ready.finBack', 'come back to you')),
];

export const imposter = (tt) => [
  { topic: tt('crowd.ready.impFood', 'Food'), word: tt('crowd.ready.impSuya', 'Suya') },
  { topic: tt('crowd.ready.impPlace', 'A place'), word: tt('crowd.ready.impMarket', 'Market') },
  { topic: tt('crowd.ready.impGames', 'Games'), word: tt('crowd.ready.impController', 'Controller') },
];

export const bingoWords = (tt) => [
  ['crowd.ready.b1', 'Headshot'], ['crowd.ready.b2', 'Respawn'], ['crowd.ready.b3', 'Lag'], ['crowd.ready.b4', 'Combo'], ['crowd.ready.b5', 'Clutch'],
  ['crowd.ready.b6', 'Revive'], ['crowd.ready.b7', 'Camping'], ['crowd.ready.b8', 'Rush'], ['crowd.ready.b9', 'Snipe'], ['crowd.ready.b10', 'Rematch'],
  ['crowd.ready.b11', 'Overtime'], ['crowd.ready.b12', 'Comeback'], ['crowd.ready.b13', 'First blood'], ['crowd.ready.b14', 'Draw'], ['crowd.ready.b15', 'Penalty'],
  ['crowd.ready.b16', 'Own goal'], ['crowd.ready.b17', 'Power up'], ['crowd.ready.b18', 'Boss fight'], ['crowd.ready.b19', 'High score'], ['crowd.ready.b20', 'Last life'],
  ['crowd.ready.b21', 'Team wipe'], ['crowd.ready.b22', 'Ambush'], ['crowd.ready.b23', 'Shield'], ['crowd.ready.b24', 'Reload'], ['crowd.ready.b25', 'Victory lap'],
].map((words) => tt(...words));
