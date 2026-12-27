// Slates a finished move to Slatebox Cloud left out, in words: the one notice its administrator gets (MovedBanner.jsx) and the
// place they are sent from again (SendSlates.jsx). left: what selfhost-options/service.mjs leftSlates answers.
const FIRST = 20
export const AT_ONCE = 500 // (service.mjs)
export const nameOr = (slate) => slate.name || 'Untitled slate'
export const slateCount = (n) => `${n} ${n === 1 ? 'slate' : 'slates'}`

/** { line, still, again, names } of the notice, or null when there is nothing to say. names: only of slates this person may open. */
export function leftNotice(left) {
  if (!left?.notice || !left.total) return null
  const named = left.slates.slice(0, FIRST).map(nameOr)
  const lead = named.length === left.total ? '' : named.length === FIRST ? `The first ${FIRST}: ` : 'Among them: '
  return {
    line: `${slateCount(left.total)} didn't come along when ${left.team || 'your team'} moved to Slatebox Cloud.`,
    still: left.total === 1 ? 'It is still here.' : 'They are still here.',
    again: left.total === 1 ? 'Send it again' : 'Send them again',
    names: named.length ? `${lead}${named.join(', ')}.` : '',
  }
}

/** What is said over the list. all: every slate that was left out is in it, so nobody has to look for one. */
export function pickWords(left) {
  const one = left.total === 1
  const all = left.known && !left.more
  const closed = all ? left.total - left.slates.length : 0
  return {
    all,
    line: all
      ? `${slateCount(left.total)} ${one ? 'is' : 'are'} still only on this server.`
      : `${slateCount(left.total)} ${one ? 'was' : 'were'} skipped, and this server can't name them all. Pick those that are missing on Slatebox Cloud. One that is there already comes a second time.`,
    closed: closed ? `${closed === left.total ? (one ? "You can't open it" : "You can't open any of them") : `You can't open ${closed} of them`} on this server, or ${closed === 1 ? 'it is' : 'they are'} in the trash.` : '',
  }
}

export const AGAIN_STEPS = Object.freeze({
  exporting: 'Packing up the slates',
  uploading: 'Sending them to Slatebox Cloud',
  review: 'Ready to go live on Slatebox Cloud',
  confirming: 'Making them live on Slatebox Cloud',
  moved: 'On Slatebox Cloud',
})
