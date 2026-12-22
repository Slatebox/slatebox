// The "›" at the end of a line of a note that opens another slate: a mark, not part of the words. MIT, no Meteor.

/** A line without the "›" at its end, and the spaces around it. */
export function withoutDrillMark(line) {
  const whole = line.trimEnd()
  return whole.endsWith('›') ? whole.slice(0, -1).trimEnd() : line
}
