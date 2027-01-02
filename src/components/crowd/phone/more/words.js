// What came of a pick, in the four games where one thing is chosen and sent.
export function waitLine(tt, phase, picked) {
  if (phase === 'ready') return tt('crowd.play.getReady', 'Get ready');
  if (phase === 'open') return picked == null ? '' : tt('crowd.play.sent', 'Sent.');
  return tt('crowd.play.timeUp', 'Time is up.');
}

export function scored(tt, answer) {
  if (!answer) return tt('crowd.play.noAnswer', 'No answer this time.');
  // Shown, and this phone has not been told yet.
  if (answer.correct == null && answer.points == null) return '';
  if (!answer.correct) return tt('crowd.play.notThis', 'Not this one.');
  return answer.points ? tt('crowd.play.rightPoints', 'Right. {n} points.').replace('{n}', answer.points)
    : tt('crowd.play.right', 'Right.');
}
