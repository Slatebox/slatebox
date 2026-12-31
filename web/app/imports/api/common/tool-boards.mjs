// A board that names a tool the person connected (GitHub, Linear, Jira) holds that tool's real items, each with its link,
// or it is empty and says plainly why: never items made up for it (owner, 2026-12-26). Pure rules, shared by the server
// (server/tool-boards) and the pages: which tool and subject some words are about, the board's lanes, its cards from what
// was read, and the sentences beside it.
//
// What each tool can be read for today is WORK_TOOLS. A board about anything else a connected tool holds opens with its
// lanes, no cards, and the sentence that says so.
//
// Where a board's cards came from is kept on its slate as options.boardSource[boardId], server-written and its owner's
// alone (makers-words.mjs, protected-options.mjs):
//   { from: 'tool', ref, name, subject, state, readAt, count, more, partial, scope, scopes, scopeKind, held, shared, keep }
//   { from: 'examples', cards: { <card id>: <its label> }, drafted }    cards the agent wrote as examples on a general subject.
//   drafted: [{ id, as }], each as it was drafted and in that order, so that one somebody has worked on since is never cleared
//   with some: 'de'    the person's own are among them (and the language they wrote in): said, and never cleared together
import { fingerprint } from './learn/opaque-chips.mjs'
import { tidyText } from './personal-facts.mjs'

/** The most cards one read puts on a board: a board of lanes holds 24, and the person's own keep their place. */
export const READ_CARDS = 24
const LABEL = 80
const DAYS = 14

const lane = (id, label) => Object.freeze({ id, label })
const subject = (value) => Object.freeze({ ...value, lanes: Object.freeze(value.lanes) })
// GitHub has no "tasks": a checklist of them is not its issues
const ISSUES = /\b(issues?|tickets?|bugs?|sprints?|backlogs?|triage|stand-?ups?|assigned)\b/i
const TICKETS = /\b(issues?|tickets?|bugs?|sprints?|cycles?|backlogs?|triage|stand-?ups?|tasks?|stories|assigned)\b/i

/**
 * ref: the tool's gallery card (enterprise/common/gallery.mjs). is: its own name; say: how people name it among other words. subjects: what it can be read
 * for: `is`, the words that mean it; `what`, one and many; `lanes`, by each item's real state.
 */
export const WORK_TOOLS = Object.freeze({
  github: Object.freeze({
    name: 'GitHub', is: /^git ?hub\b/i, say: /\bgit ?hub\b/i, scopeWord: 'repositories',
    subjects: Object.freeze({
      prs: subject({
        is: /\b(prs?|pull[- ]requests?|code reviews?|ready to (?:merge|ship)|merge queue|review queue)\b/i, what: ['pull request', 'pull requests'],
        reads: 'Reads your open pull requests from GitHub',
        none: 'You have no open pull requests on GitHub, and none wait for your review.',
        lanes: [lane('draft', 'Draft'), lane('review', 'In review'), lane('checks', 'Checks passing'), lane('approved', 'Approved'), lane('merged', 'Merged lately')],
      }),
      issues: subject({
        is: ISSUES, what: ['issue', 'issues'],
        reads: 'Reads your open issues from GitHub',
        none: 'You have no open issues on GitHub: none assigned to you, and none you opened.',
        lanes: [lane('assigned', 'Assigned to me'), lane('opened', 'Opened by me'), lane('closed', 'Closed lately')],
      }),
    }),
  }),
  linear: Object.freeze({
    name: 'Linear', is: /^linear\b/i,
    // "linear" is an ordinary word too: the name is Linear, or linear beside what Linear holds
    say: /\bLinear\b|\blinear (?:issues?|tickets?|cycles?|sprints?|backlog|projects?|board|triage)\b|\b(?:in|from|on) linear\b/,
    subjects: Object.freeze({
      issues: subject({
        is: TICKETS, what: ['issue', 'issues'],
        reads: 'Reads the issues assigned to you in Linear',
        none: 'No open issues are assigned to you in Linear.',
        lanes: [lane('backlog', 'Backlog'), lane('todo', 'To do'), lane('doing', 'In progress'), lane('done', 'Done lately')],
      }),
    }),
  }),
  atlassian: Object.freeze({
    // its card is Jira, Confluence and Loom: a board about the other two is not one of issues
    name: 'Jira', not: /\b(confluence|loom)\b/i, is: /^(?:jira|atlassian)\b/i, say: /\bjira\b/i,
    subjects: Object.freeze({
      issues: subject({
        is: TICKETS, what: ['issue', 'issues'],
        reads: 'Reads the issues assigned to you in Jira',
        none: 'No open issues are assigned to you in Jira.',
        lanes: [lane('todo', 'To do'), lane('doing', 'In progress'), lane('done', 'Done lately')],
      }),
    }),
  }),
})
/** How far back "lately" goes, in days. */
export const LATELY_DAYS = DAYS

/** A board's lanes where nothing says better. */
export const PLAIN_LANES = Object.freeze([lane('todo', 'To do'), lane('doing', 'In progress'), lane('done', 'Done')])
const own = (object, key) => (typeof key === 'string' && Object.hasOwn(object, key) ? object[key] : null)
export const workTool = (ref) => own(WORK_TOOLS, ref)
export const workSubject = (ref, name) => own(workTool(ref)?.subjects ?? {}, name)

const escaped = (words) => words.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const named = (words, name) => Boolean(name) && new RegExp(`(^|[^\\p{L}\\p{N}])${escaped(name)}(?![\\p{L}\\p{N}])`, 'u').test(words)

/**
 * The connected tool some words for a board are about, or null for a general subject.
 *   tools     the person's connected tools: [{ name, cardId }]
 *   uses      the names of those the idea or plan says it uses
 *   words     its title, why and brief, the most telling first
 *   asked     true where the words are the person's own request: "a board of my open PRs" then means GitHub's even where
 *             GitHub is not named, or not connected yet (the board opens empty, with Connect)
 * → { ref, name, subject | null, connected }
 */
export function toolOfBoard({ tools = [], uses = [], words = [], asked = false } = {}) {
  const lines = words.map((line) => String(line || '')).filter(Boolean)
  const text = lines.join('\n')
  const used = new Set(uses.map((name) => String(name).toLowerCase()))
  const about = (ref) => {
    const known = workTool(ref)
    if (!known || (known.not?.test(text) && !known.say.test(text))) return null
    const subjects = Object.entries(known.subjects)
    for (const line of lines) for (const [key, value] of subjects) if (value.is.test(line)) return key
    return null
  }
  const found = []
  for (const tool of Array.isArray(tools) ? tools : []) {
    const name = tidyText(tool?.name, 60)
    const known = workTool(tool?.cardId)
    if (!name || !(used.has(name.toLowerCase()) || named(text, name) || known?.say.test(text))) continue
    found.push({ ref: tool.cardId ?? null, name: known?.name ?? name, subject: about(tool.cardId), connected: true })
  }
  const first = found.find((tool) => tool.subject) ?? found[0]
  if (first) return first
  if (!asked) return null
  const mine = /\b(my|mine|our|me)\b/i.test(text)
  for (const [ref, tool] of Object.entries(WORK_TOOLS)) {
    const key = about(ref)
    // named with what it holds; "my open PRs" are GitHub's without its name, where issues could be any tool's
    if (key && (tool.say.test(text) || (mine && ref === 'github' && key === 'prs'))) {
      return { ref, name: tool.name, subject: key, connected: tools.some((item) => item?.cardId === ref) }
    }
  }
  return null
}

/** Its board before anything is read: the lanes, no cards. */
export const lanesBoard = ({ ref, subject: key }, title) => ({
  version: 1, title: tidyText(title, 120) || workTool(ref)?.name || 'Board',
  lanes: (workSubject(ref, key)?.lanes ?? PLAIN_LANES).map(({ id, label }) => ({ id, label })), cards: [],
})

/** What a board from a tool says it is, before it is read. */
export const toolSource = ({ ref, name, subject: key }) => ({ from: 'tool', ref: ref ?? null, name, subject: key ?? null, state: key ? 'unread' : 'unsupported' })
/** Beside a board that holds the person's own cards and may hold made-up ones, in the language they wrote in (tongue.mjs). */
export const SOME_WORDS = Object.freeze({
  en: 'Some of these cards may be made up by the agent. Check them.',
  de: 'Einige dieser Karten hat sich vielleicht der Agent ausgedacht. Bitte prüfe sie.',
  es: 'Puede que el agente haya inventado algunas de estas tarjetas. Revísalas.',
  fr: 'Certaines de ces cartes ont peut-être été inventées par l’agent. Vérifiez-les.',
  pt: 'Alguns destes cartões podem ter sido inventados pelo agente. Confira.',
})
// a card with all it holds and the lines it is joined by, whatever order its fields come in
const inOrder = (value) => (Array.isArray(value) ? value.map(inOrder) : value && typeof value === 'object' ? Object.keys(value).sort().filter((key) => value[key] !== undefined).map((key) => [key, inOrder(value[key])]) : value)
const asItStands = ({ lines = [] }, card) => fingerprint(JSON.stringify(inOrder([card, lines.filter((line) => line.parentId === card.id || line.childId === card.id)])))
/**
 * The example cards nobody has worked on since they were drafted: not renamed, moved, restyled, joined by a line or put in another
 * order in their lane (then all the examples that changed places with each other stay). A source from before `drafted` knows the words alone.
 */
export function untouched({ cards = {}, drafted = null } = {}, workshop) {
  const held = workshop?.cards ?? [], still = held.filter((card) => Object.hasOwn(cards, card.id) && cards[card.id] === card.label)
  if (!drafted) return still.map((card) => card.id)
  const was = new Map(drafted.map(({ id, as }, place) => [id, { as, place }]))
  const same = still.filter((card) => was.get(card.id)?.as === asItStands(workshop, card)), place = (card) => was.get(card.id).place
  const swapped = (card, at) => same.some((other, i) => other.laneId === card.laneId && (i - at) * (place(other) - place(card)) < 0)
  return same.filter((card, at) => !swapped(card, at)).map((card) => card.id)
}
/** What a board's source says of these of its cards alone, or null for none of them. */
export const sourceOf = (source, ids) => (!ids.length ? null
  : { ...source, cards: Object.fromEntries(ids.map((id) => [id, source.cards[id]])), ...(source.drafted && { drafted: source.drafted.filter(({ id }) => ids.includes(id)) }) })
/** The cards the agent wrote on a general subject: examples, told by their id, what they said and how they stood. */
export function exampleSource(workshop, { some = null } = {}) {
  const made = (workshop?.cards ?? []).filter((card) => card.label)
  return made.length ? { from: 'examples', cards: Object.fromEntries(made.map((card) => [card.id, card.label])), drafted: made.map((card) => ({ id: card.id, as: asItStands(workshop, card) })), ...(some && { some: Object.hasOwn(SOME_WORDS, some) ? some : 'en' }) } : null
}
// never half an emoji (a cut through its two halves)
const shorten = (words, max) => (words.length <= max ? words : `${words.slice(0, max - 1).replace(/[\uD800-\uDBFF]$/, '').replace(/\s+\S{0,12}$/, '')}…`)
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
// a day of about the last year, else the month and its year
const dated = (on, now) => {
  const at = new Date(on ?? NaN)
  if (!Number.isFinite(at.getTime())) return null
  return `${MONTHS[at.getUTCMonth()]} ${now - at.getTime() > 330 * 86_400_000 ? at.getUTCFullYear() : at.getUTCDate()}`
}

/** An item as its card says it: its title, where it is, whose, and the day it was opened, in the 80 characters a card holds. */
export function itemLabel({ title, where, by, on, asked = false }, now = Date.now()) {
  const tail = [where && shorten(where, 28), by && shorten(by, 18), dated(on, now)].filter(Boolean).join(' · ')
  const head = `${asked ? 'Review: ' : ''}${String(title || '').replace(/\s+/g, ' ').trim()}`
  return `${shorten(head, LABEL - tail.length - 3)} · ${tail}`
}
/** The cards of what was read, newest first, as many as `room` holds: { cards, open }, open the number not finished. */
export function itemCards({ items = [], room = READ_CARDS }) {
  const late = new Set(['merged', 'closed', 'done'])
  const lately = items.filter((item) => late.has(item.lane)).slice(0, 5)
  const open = items.filter((item) => !late.has(item.lane)).slice(0, Math.max(0, room - lately.length))
  return { open: open.length, cards: [...open, ...lately].slice(0, room).map((item) => ({ id: `tw${item.id}`, label: itemLabel(item), laneId: item.lane, asNote: { link: { type: 'url', data: item.url, show: true } } })) }
}

/** What tells which tool an idea is about: its title and brief; why it was suggested only where it says it uses one. */
export const ideaWords = ({ title, why, brief, tools = [] }) => [title, brief, ...(tools?.length ? [why] : [])]

/** What the idea's card says Build it will do, before the press; null for a general subject. */
export function readsLine(idea = {}) {
  const uses = idea.tools ?? []
  const connected = uses.map((name) => ({ name, cardId: Object.keys(WORK_TOOLS).find((ref) => WORK_TOOLS[ref].is.test(name)) ?? null }))
  const tool = toolOfBoard({ tools: connected, uses, words: ideaWords(idea) })
  if (!tool) return null
  return workSubject(tool.ref, tool.subject)?.reads ?? `Opens with its lanes and no cards: Slatebox cannot fill a board from ${tool.name} yet`
}

/** The sentence beside a tool's board, and the one button that helps: { text, act: 'read'|'connect'|'integrations'|null }. */
export function sourceWords(source) {
  const name = source?.name || 'that tool'
  const [one, many] = workSubject(source?.ref, source?.subject)?.what ?? ['item', 'items']
  const none = workSubject(source?.ref, source?.subject)?.none
  // a board that was filled before keeps its cards when a later read fails
  // one organization or repository chosen: what is said is about that one
  const chosen = typeof source?.scope === 'string' && source.scope ? source.scope : null
  const left = source?.held > 0 ? 'its cards are from an earlier look' : 'this board is empty'
  switch (source?.state) {
    case 'filled': {
      const count = source.count ?? 0
      const more = source.more > 0 ? `, and ${source.more} more on ${name}` : ''
      const partial = source.partial ? ` ${name} left some of it out this time.` : ''
      const at = chosen ? ` in ${chosen}` : ''
      return { text: `${count} ${count === 1 ? one : many} from your ${name}${at}${more}.${partial}`, act: 'read' }
    }
    case 'none': return { text: chosen ? `No open ${many} for you in ${chosen} on ${name}.` : none ?? `${name} has nothing for this board.`, act: 'read' }
    case 'failed': return { text: `Slatebox could not read your ${name} just now, so ${left}.`, act: 'read' }
    case 'connect': return { text: `${name} is not connected, so ${left}.`, act: 'connect' }
    case 'sign_in': return { text: `${name} needs you to sign in again, so ${left}.`, act: 'connect' }
    case 'sign_up': return { text: `Sign up, and you can connect your ${name}. Until then this board is empty: nothing was made up.`, act: 'signup' }
    case 'not_allowed': return { text: `Slatebox may not look up ${many} in your ${name}, so ${left}. You can allow it under Integrations.`, act: 'integrations' }
    case 'unsupported': return { text: `Slatebox cannot fill a board from ${name} yet, so this one has its lanes and no cards. Nothing was made up.`, act: null }
    default: return source?.shared
      ? { text: `Others can open this slate, so Slatebox has not put your ${many} on it. Read your ${name} to show them here.`, act: 'read' }
      : { text: `This board holds no ${many} yet: Slatebox has not read your ${name}. Nothing was made up.`, act: 'read' }
  }
}
/** What a filled board's owner is told once: what moving a card does, and who sees the titles. */
export const FILLED_WORDS = Object.freeze({
  moves: (name) => `Moving a card here changes nothing on ${name}.`,
  private: 'Titles can come from private repositories and projects, and are now on this slate: whoever you share it with sees them.',
  privateHere: 'Some titles may be private.', more: 'Options',
  read: 'Read again', retry: 'Try again', first: (name) => `Read my ${name}`, connect: (name) => `Connect ${name}`, signIn: (name) => `Sign in to ${name}`, integrations: 'Open Integrations',
  keep: 'Keep this board up to date', keeps: (name) => `Reads your ${name} again when you open this slate. Whoever can open it sees what is new.`, signUp: 'Sign up',
  all: 'Everything', which: Object.freeze({ owner: 'Which organization?', repo: 'Which repository?' }),
})
/** Whether the tool people call by this name is among a person's connected ones: Jira's card is "Jira, Confluence and Loom". */
export const isConnected = (name, tools = []) => tools.some((tool) => tool?.name === name || workTool(tool?.cardId)?.name === name || String(tool?.name ?? '').split(/,\s+|\s+and\s+/).includes(name))
export const NOT_IN_CLASS = 'No tool is read on a class’s slate or for a student’s account.'
/** What an answer in a conversation says of a tool's board: what is on it, and that private titles are now on the slate. */
export const sourceReply = (source) => [sourceWords(source).text, ...(source?.state === 'filled' ? [FILLED_WORDS.private] : [])].join(' ')
export const EXAMPLE_WORDS = Object.freeze({
  text: 'These cards are examples, written by the agent. Clear them and add your own.',
  clear: 'Clear the examples', keep: 'Keep them',
  cleared: (n) => (n ? `${n} example ${n === 1 ? 'card' : 'cards'} cleared.` : 'Somebody has worked on each of these cards, so they stay.'),
  undo: 'Undo', step: 'Clear the example cards',
})
