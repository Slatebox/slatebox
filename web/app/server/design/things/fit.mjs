// Which of the designs made for one request are offered: the best three that differ. Pure.
import { distance } from '../color.mjs'

/** What a design is of, for telling two apart: a thing of ours, "pattern", "type", or what the model's drawing says it is. */
export const subjectOf = ({ shape, drawing, idea }) => (shape ? (shape.includes(':') ? shape.split(':')[0] : 'pattern') : drawing ? String(drawing.says || idea.picture).toLowerCase() : 'type')
const wayOf = ({ shape }) => shape?.split(':')[1] ?? null

/** Whether a design may stand beside those on show: another page color and another subject. strict: false when nothing else is left. */
export function differs(version, shown, { strict = true } = {}) {
  return shown.every((other) => {
    const near = distance(version.idea.colors.page, other.idea.colors.page) < 60, same = subjectOf(version) === subjectOf(other)
    return strict ? !near && !same : !(near && same) && !(same && wayOf(version) === wayOf(other))
  })
}
/** The best of them that may be offered next, or null. all: [{ version, stands, taken }]; least: how it stands with a stranger (look.mjs standing). */
export function nextToOffer(all, { least = 0, strict = true } = {}) {
  const shown = all.filter(({ taken }) => taken).map(({ version }) => version)
  // a picture before type alone and before a pattern, where they stand alike: most who ask want to see something
  const rank = ({ stands, version }) => stands * 100 - version.faults.length * 6 - ({ type: 9, pattern: 5 }[subjectOf(version)] ?? 0)
  return all.filter((one) => !one.taken && one.stands >= least && differs(one.version, shown, { strict })).sort((a, b) => rank(b) - rank(a))[0] ?? null
}
