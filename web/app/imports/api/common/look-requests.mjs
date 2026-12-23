// A request to take a note's border or its shadow off, said in plain words and read as it stands (no drafting):
//   “no border”, “remove the border”, “take the borders off all the notes”  → borderWidth 0
//   “take the shadow off”, “no shadow”, “remove the sticky note effect”      → no effect
// The notes are the ones selected on the canvas; without a selection, the slate's only note, or every note when the
// words say so. Each becomes one canvas plan for slates.applyOperations, as a line request does (line-requests.mjs).

const politely = /^(?:(?:can|could|would|will) you(?: please)?\s+|please\s+|i(?:'|’)?d like (?:you to\s+)?|i want (?:you to\s+)?|let(?:'|’)?s\s+)/i
const BORDER = '(?:borders?|outlines?|edges?|frames?)'
const SHADOW = '(?:(?:drop\\s+|post-?it\\s+|sticky\\s+note\\s+|sticky\\s+)?(?:shadows?|shadow\\s+effects?|effects?))'
const THING = `(${BORDER}|${SHADOW})(?:\\s+(?:and|or)\\s+(?:the\\s+|its\\s+|their\\s+|any\\s+)?(${BORDER}|${SHADOW}))?`
const EVERY = '(?:everything|(?:all|every|each)(?:\\s+(?:of\\s+)?(?:them|one|(?:the\\s+|my\\s+|these\\s+|those\\s+)?(?:selected\\s+)?(?:sticky\\s+)?notes?))?)'
const NOTES = `(${EVERY}|it|them|this|these|that|those|(?:the|this|that|these|those|my|selected)\\s+(?:selected\\s+)?(?:sticky\\s+)?notes?)`
const WHOSE = `(?:\\s+(?:from|of|on|off|around|under|for|to)\\s+${NOTES})?`
const OFF = `(?:\\s+(?:from\\s+|of\\s+|on\\s+)?${NOTES})?` // “take the border off this note”
const ARTICLE = '(?:the\\s+|its\\s+|their\\s+|this\\s+|these\\s+|any\\s+|all\\s+(?:the\\s+|of\\s+the\\s+)?|a\\s+)?'
const FORMS = [
  new RegExp(`^(?:remove|delete|drop|clear|lose|hide|turn\\s+off|get\\s+rid\\s+of|take\\s+(?:off|away))\\s+(${ARTICLE})${THING}${WHOSE}$`, 'i'),
  new RegExp(`^take\\s+(${ARTICLE})${THING}\\s+(?:off|away)${OFF}$`, 'i'),
  new RegExp(`^turn\\s+(${ARTICLE})${THING}\\s+off${OFF}$`, 'i'),
  new RegExp(`^(?:make|set)\\s+(${ARTICLE})${THING}${WHOSE}\\s+(?:to\\s+)?(?:none|nothing|zero|0)$`, 'i'),
  new RegExp(`^(?:(?:make|give|set)\\s+(?:it|them|this|these|the\\s+notes?)\\s+)?(?:(?:have|with)\\s+)?(no\\s+|without\\s+(?:a\\s+|any\\s+|the\\s+)?|(?:i\\s+)?(?:don(?:'|’)?t|do\\s+not)\\s+want\\s+(?:a\\s+|any\\s+|the\\s+)?)${THING}${WHOSE}$`, 'i'),
]
const PLURAL = /^(?:borders|outlines|edges|frames)$|shadows$|effects$/i

function read(words) {
  for (const form of FORMS) {
    const m = form.exec(words)
    if (m) return { article: m[1] ?? '', things: [m[2], m[3]].filter(Boolean), whose: m[4] ?? '' }
  }
  return null
}

/** `{ plan }`, `{ problem }` (a sentence saying what to change), or null when the message is not such a request. */
export function lookRequest(board, message, selection = null) {
  let words = typeof message === 'string' ? message.trim().replace(/\s+/g, ' ').replace(/[.!]+$/, '') : ''
  if (!words || words.length > 160) return null
  words = words.replace(politely, '').replace(politely, '').replace(/,?\s+please$/i, '')
  const asked = read(words)
  if (!asked) return null
  const border = asked.things.some((t) => new RegExp(`^${BORDER}$`, 'i').test(t))
  const shadow = asked.things.some((t) => new RegExp(`^${SHADOW}$`, 'i').test(t))
  const notes = (board?.nodes || []).filter((node) => node?.options?.id && !node.options.isComment)
  if (!notes.length) return { problem: 'There are no notes on this slate yet.' }
  const chosen = selection?.kind === 'notes' ? notes.filter((node) => selection.ids.includes(node.options.id)) : []
  const every = new RegExp(`^${EVERY}$`, 'i').test(asked.whose) || /^all/i.test(asked.article)
  // “the borders” with nothing selected is the slate's; “the border” of several notes does not say which.
  const targets = every ? notes : chosen.length ? chosen : notes.length === 1 || asked.things.every((t) => PLURAL.test(t)) ? notes : null
  const what = border && shadow ? 'border and shadow' : border ? 'border' : 'shadow'
  if (!targets) return { problem: `Select the note first, or say “remove the ${what} from all the notes”.` }
  const changes = { ...(border && { borderWidth: 0 }), ...(shadow && { effect: null }) }
  const who = targets.length === 1 ? 'the note' : `${targets.length} notes`
  return { plan: { message: `Took the ${what} off ${who}.`, operations: [{ kind: 'update_nodes', target: { ids: targets.map((node) => node.options.id) }, changes }] } }
}
