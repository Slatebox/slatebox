// A request to take a note's border or its shadow off, said in plain words and read as it stands (no drafting):
//   “no border”, “can you remove the border?”, “make it borderless”, “border none”, “take the borders off all the
//   notes”  → borderWidth 0
//   “take the shadow off”, “no shadow”, “remove the sticky note effect”      → no effect
// The notes are the ones selected on the canvas; without a selection, the slate's only note, or every note when the
// words say so. A line shape is drawn by its border alone, so it always keeps it (drawn-line.mjs). “Edges” and “frames”
// are a diagram's own words (its lines, the notes that hold others), never a note's border.
// Each becomes one canvas plan for slates.applyOperations, as a line request does (line-requests.mjs).
import { isLineShape } from './drawn-line.mjs'
import { isBorderless } from './note-style.mjs'

const politely = /^(?:(?:can|could|would|will) (?:you|we)(?: please)?\s+|please\s+|i(?:'|’)?d like (?:you to\s+)?|i want (?:you to\s+)?|let(?:'|’)?s\s+)/i
const BORDER = '(?:borders?|outlines?)'
// How a border looks, said before it: “the black border”, “the thick dashed outline”.
const LOOK = '(?:(?:black|white|gr[ae]y|silver|red|orange|yellow|gold|green|teal|blue|navy|purple|violet|pink|brown|dark|light|thin|thick|heavy|bold|dashed|dotted|solid)\\s+)'
const SHADOW = '(?:(?:drop\\s+|post-?it\\s+|sticky\\s+note\\s+|sticky\\s+)?(?:shadows?|shadow\\s+effects?|effects?))'
const pair = (border) => `(${border}|${SHADOW})(?:\\s+(?:and|or)\\s+(?:the\\s+|its\\s+|their\\s+|any\\s+)?(${border}|${SHADOW}))?`
const THING = pair(`${LOOK}{0,3}${BORDER}`)
const PLAIN = pair(BORDER) // (“no thick border” asks for another border, not for none)
const EVERY = '(?:everything|(?:all|every|each)(?:\\s+(?:of\\s+)?(?:them|one|(?:the\\s+|my\\s+|these\\s+|those\\s+)?(?:selected\\s+)?(?:sticky\\s+)?notes?))?)'
const NOTES = `(${EVERY}|it|them|this|these|that|those|(?:the|this|that|these|those|my|selected)\\s+(?:selected\\s+)?(?:sticky\\s+)?notes?)`
const WHOSE = `(?:\\s+(?:from|of|on|off|around|under|for|to)\\s+${NOTES})?`
const OFF = `(?:\\s+(?:from\\s+|of\\s+|on\\s+)?${NOTES})?` // “take the border off this note”
const ARTICLE = '(?:the\\s+|its\\s+|their\\s+|this\\s+|these\\s+|any\\s+|all\\s+(?:the\\s+|of\\s+the\\s+)?|a\\s+)?'
const FORMS = [
  // (“drop shadow” is the name of a shadow, not a request to drop one: the agent answers it)
  new RegExp(`^(?!drop\\s+shadow)(?:remove|delete|drop|clear|lose|hide|turn\\s+off|get\\s+rid\\s+of|take\\s+(?:off|away))\\s+(${ARTICLE})${THING}${WHOSE}$`, 'i'),
  new RegExp(`^take\\s+(${ARTICLE})${THING}\\s+(?:off|away)${OFF}$`, 'i'),
  new RegExp(`^turn\\s+(${ARTICLE})${THING}\\s+off${OFF}$`, 'i'),
  new RegExp(`^(?:make|set)\\s+(${ARTICLE})${THING}${WHOSE}\\s+(?:to\\s+)?(?:none|nothing|zero|0)$`, 'i'),
  new RegExp(`^(?:(?:make|give|set)\\s+(?:it|them|this|these|the\\s+notes?)\\s+)?(?:(?:have|with)\\s+)?(no\\s+|without\\s+(?:a\\s+|any\\s+|the\\s+)?|(?:i\\s+)?(?:don(?:'|’)?t|do\\s+not)\\s+want\\s+(?:a\\s+|any\\s+|the\\s+)?)${PLAIN}${WHOSE}$`, 'i'),
  new RegExp(`^(${ARTICLE})${PLAIN}${WHOSE}[\\s:=]+(?:to\\s+)?(?:none|nothing|zero|0|off)$`, 'i'),
]
const BORDERLESS = new RegExp(`^(?:(?:make|set|turn)\\s+)?(?:${NOTES}\\s+)?borderless$`, 'i')
const PLURAL = /(?:borders|outlines|shadows|effects)$/i
const LOOKS = new RegExp(`^${LOOK}`, 'i')

function read(words) {
  for (const form of FORMS) {
    const m = form.exec(words)
    if (m) return { article: m[1] ?? '', things: [m[2], m[3]].filter(Boolean), whose: m[4] ?? '' }
  }
  const bare = BORDERLESS.exec(words)
  return bare && { article: '', things: ['border'], whose: bare[1] ?? '' }
}

const isBorder = (thing) => /(?:border|outline)s?$/i.test(thing)
const ids = (list) => ({ ids: list.map((node) => node.options.id) })

/** `{ plan }`, `{ problem }` (a sentence saying what to change), or null when the message is not such a request. */
export function lookRequest(board, message, selection = null) {
  let words = typeof message === 'string' ? message.trim().replace(/\s+/g, ' ').replace(/\s*[.!?]+$/, '') : ''
  if (!words || words.length > 160) return null
  words = words.replace(politely, '').replace(politely, '').replace(/,?\s+please$/i, '')
  const asked = read(words)
  if (!asked) return null
  const border = asked.things.some(isBorder)
  const shadow = !asked.things.every(isBorder)
  const all = (board?.nodes || []).filter((node) => node?.options?.id && !node.options.isComment)
  if (!all.length) return { problem: 'There are no notes on this slate yet.' }
  const bordered = (list) => (border ? list.filter((node) => !isLineShape(node.options)) : [])
  const notes = shadow ? all : bordered(all)
  const chosen = selection?.kind === 'notes' ? all.filter((node) => selection.ids.includes(node.options.id)) : []
  const every = new RegExp(`^${EVERY}$`, 'i').test(asked.whose) || /^all/i.test(asked.article)
  // “the borders” with nothing selected is the slate's; “the border” of several notes does not say which.
  const targets = every ? notes : chosen.length ? chosen : notes.length < 2 || asked.things.every((t) => PLURAL.test(t)) ? notes : null
  const what = border && shadow ? 'border and shadow' : border ? 'border' : 'shadow'
  if (!targets) return { problem: `Select the note first, or say “remove the ${what} from all the notes”.` }
  const bare = bordered(targets)
  if (!shadow && !bare.length) return { problem: 'A line is drawn by its border, so it keeps it. To take the line away, select it and delete it.' }
  // “The black borders” among borders that differ means some of them: that is not read here.
  const looks = new Set(bare.filter((node) => !isBorderless(node.options)).map(({ options: o }) => `${o.borderColor} ${o.borderWidth} ${o.borderStyle}`))
  if (looks.size > 1 && asked.things.some((t) => LOOKS.test(t))) return null
  const operations = bare.length === targets.length || !shadow
    ? [{ kind: 'update_nodes', target: ids(bare), changes: { borderWidth: 0, ...(shadow && { effect: null }) } }]
    : [...(bare.length ? [{ kind: 'update_nodes', target: ids(bare), changes: { borderWidth: 0 } }] : []), { kind: 'update_nodes', target: ids(targets), changes: { effect: null } }]
  const count = (shadow ? targets : bare).length
  return { plan: { message: `Took the ${what} off ${count === 1 ? 'the note' : `${count} notes`}.`, operations } }
}
