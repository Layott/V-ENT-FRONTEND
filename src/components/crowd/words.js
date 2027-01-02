// The words of a crowd game: what the stage draws, and each game's name and rule.
// Each pair is [key, English], handed to tt() so the dictionary finds them.

const STAGE = {
  playOnPhone: ['crowdStage.playOnPhone', 'Play on your phone'],
  searchAndType: ['crowdStage.searchAndType', 'Search V-ENT and type'],
  playing: ['crowdStage.playing', '{n} playing'],
  question: ['crowdStage.question', 'Question {n}'],
  ofTotal: ['crowdStage.ofTotal', 'of {total}'],
  questionOf: ['crowdStage.questionOf', 'Question {n} of {total}'],
  stillIn: ['crowdStage.stillIn', 'still in'],
  nStillIn: ['crowdStage.nStillIn', '{n} still in'],
  haveAnswered: ['crowdStage.haveAnswered', '{n} have answered'],
  scores: ['crowdStage.scores', 'Scores'],
  finalResult: ['crowdStage.finalResult', 'Final result'],
  lastOne: ['crowdStage.lastOne', 'Last one standing'],
  outlasted: ['crowdStage.outlasted', 'Outlasted {n} people'],
  mostPoints: ['crowdStage.mostPoints', '{n} were still in. Most points wins.'],
  nPulling: ['crowdStage.nPulling', '{n} pulling'],
  rate: ['crowdStage.rate', '{n} pulls a second each'],
  least: ['crowdStage.least', 'Pulling least: {name}, {n}'],
  pull: ['crowdStage.pull', 'PULL'],
  level: ['crowdStage.level', 'Level'],
  winning: ['crowdStage.winning', '{name} is winning'],
  wins: ['crowdStage.wins', '{name} wins'],
  pulledMost: ['crowdStage.pulledMost', '{name} pulled the most: {n}'],
  dead: ['crowdStage.dead', 'Dead level'],
  sprint: ['crowdStage.sprint', 'Sprint'],
  neck: ['crowdStage.neck', 'Neck and neck'],
  leads: ['crowdStage.leads', '{name} leads by {n}'],
  running: ['crowdStage.running', '{n} running'],
  atBack: ['crowdStage.atBack', 'At the back: {name}, {n}'],
  go: ['crowdStage.go', 'GO'],
  areIn: ['crowdStage.areIn', '{n} of {total} are in'],
  isIn: ['crowdStage.isIn', '{name} is in'],
  whoIsIt: ['crowdStage.whoIsIt', 'Who is it?'],
  alsoPicked: ['crowdStage.alsoPicked', 'Also picked'],
  outOf: ['crowdStage.outOf', 'Picked from {n}'],
  kickOf: ['crowdStage.kickOf', 'Kick {n} of {total}'],
  shoots: ['crowdStage.shoots', '{name} shoots'],
  saved: ['crowdStage.saved', 'SAVED'],
  goal: ['crowdStage.goal', 'GOAL'],
  aimed: ['crowdStage.aimed', '{n}% of {name} aimed there'],
  cardOf: ['crowdStage.cardOf', 'Card {n} of {total}'],
  higherOrLower: ['crowdStage.higherOrLower', 'Higher or lower?'],
  higher: ['crowdStage.higher', 'Higher'],
  lower: ['crowdStage.lower', 'Lower'],
  calledIt: ['crowdStage.calledIt', '{n} called it'],
  left: ['crowdStage.left', 'Left'],
  middle: ['crowdStage.middle', 'Middle'],
  right: ['crowdStage.right', 'Right'],
};

/** The stage's word table in the viewer's language. */
export const stageWords = (tt) => Object.fromEntries(
  Object.entries(STAGE).map(([key, pair]) => [key, tt(...pair)]));

export const KIND_WORDS = {
  trivia: {
    name: ['crowd.kind.trivia', 'Live trivia'],
    how: ['crowd.how.trivia', 'Answer on your phone. Faster answers score more.'],
  },
  last_standing: {
    name: ['crowd.kind.last_standing', 'Last one standing'],
    how: ['crowd.how.last_standing', 'One wrong answer and you are out.'],
  },
  tug_of_war: {
    name: ['crowd.kind.tug_of_war', 'Tug of war'],
    how: ['crowd.how.tug_of_war', 'Tap as fast as you can to pull your side over.'],
  },
  sprint: {
    name: ['crowd.kind.sprint', 'Sprint'],
    how: ['crowd.how.sprint', 'Tap to run. First to the line wins.'],
  },
  penalty: {
    name: ['crowd.kind.penalty', 'Penalty shoot-out'],
    how: ['crowd.how.penalty', 'One side shoots, the other dives. Then you swap.'],
  },
  higher_lower: {
    name: ['crowd.kind.higher_lower', 'Higher or lower'],
    how: ['crowd.how.higher_lower', 'Call whether the next card is higher or lower. Level on points, the faster calls win.'],
  },
  wheel: {
    name: ['crowd.kind.wheel', 'Picker wheel'],
    how: ['crowd.how.wheel', 'Everybody in the show is on the wheel.'],
  },
};

export const kindName = (tt, kind) => (KIND_WORDS[kind] ? tt(...KIND_WORDS[kind].name) : kind);
