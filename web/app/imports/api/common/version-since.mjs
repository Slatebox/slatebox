// Whose work goes when an earlier version is put back: the one quiet line under "Restore this version" (ui/components/slate/
// SlateSnapshots.jsx), from what the server says of it (server/slate-versions/core.mjs changedSince). No Meteor.
export const KEPT_AS_BEFORE = 'The slate as it is now is kept in this list as “Before the restore”.'
export const NOT_CONNECTED = 'You are not connected. This version can be restored once you are.'
const NAMED = 3
const SETTLES_MS = 700

/**
 * Whether a press on "Restore this version" is the second half of a double press on the picture that opened it: the button comes to
 * stand where a picture was. detail: how many presses in a row this one is (0: a key), ms: how long the version has been open.
 */
export const isSlip = ({ detail, ms }) => detail > 0 && (detail > 1 || ms < SETTLES_MS)

const joined = (all) => (all.length < 2 ? all.join('') : `${all.slice(0, -1).join(', ')} and ${all.at(-1)}`)
// (inside a sentence)
const inner = (name) => name.replace(/^(Your agent|A guest|A former teammate|A recipe|Somebody else)/, (one) => one[0].toLowerCase() + one.slice(1))

/**
 * since: { you, others, names }: whether this person changed the slate since that version, how many others did, and what they are
 * called here, the latest first (null: this person is told no names here). Null: it could not be read.
 */
export function sinceWords(since) {
  if (!since) return 'Who has changed the slate since then could not be read.'
  const { you = false, others = 0, names = null } = since
  if (!others) return you ? 'Only you have changed the slate since then.' : 'Nobody has changed the slate since then.'
  if (!names?.length) return `${you ? 'You and other' : 'Other'} people have changed the slate since then.`
  const more = Math.max(0, others - NAMED)
  const said = [...(you ? ['You'] : []), ...names.slice(0, NAMED), ...(more ? [`${more} more`] : [])].map((name, i) => (i ? inner(name) : name))
  return `${joined(said)} ${said.length > 1 ? 'have' : 'has'} changed the slate since then.`
}
