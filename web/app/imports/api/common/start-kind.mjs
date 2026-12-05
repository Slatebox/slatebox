// The kind of thing a person names in their own words ("a mind map for our team offsite", "an org chart of the
// support team", "a kanban for the hiring pipeline"). A kind they name wins over what the topic's words suggest: the
// offsite's agenda, budget and travel are what the mind map holds, never a reason to build a board of lanes instead
// (launch walk, 2026-12-05: "Mind map for our team offsite: goals, agenda, budget, travel and activities" built a kanban).
// Pure: no Meteor, no engine. Read by the /new routing (first-slate.mjs), the start page's talk (StartInterview.jsx)
// and the conversation on a new slate (server/start/interview-core.mjs), so all three agree on one reading.

/**
 * The kinds a person may name, each with the plan board that makes it: a drawing on the slate (slate) or a smart
 * component (component). `weak` kinds (a bare "diagram") count only when nothing more specific is named.
 */
export const NAMED_KINDS = Object.freeze([
  { id: 'mindmap', label: 'mind map', board: 'slate', pattern: /\bmind[\s-]?maps?\b|\bmindmaps?\b|\bmind[\s-]?mapping\b/gi },
  { id: 'conceptmap', label: 'concept map', board: 'slate', pattern: /\bconcept maps?\b|\bspider (?:diagram|map)s?\b/gi },
  { id: 'orgchart', label: 'org chart', board: 'slate', pattern: /\borg(?:ani[sz]ation(?:al)?)?\.?[\s-]?charts?\b|\borgcharts?\b/gi },
  { id: 'flowchart', label: 'flowchart', board: 'slate', pattern: /\bflow[\s-]?charts?\b|\bflow diagrams?\b|\bprocess (?:flow|map|diagram)s?\b|\bdecision trees?\b|\bswim[\s-]?lane diagrams?\b/gi },
  { id: 'gantt', label: 'Gantt chart', board: 'slate', pattern: /\bgantt(?:\s+charts?)?\b/gi },
  { id: 'timeline', label: 'timeline', board: 'slate', pattern: /\btime[\s-]?lines?\b/gi },
  { id: 'journey', label: 'journey map', board: 'slate', pattern: /\b(?:user|customer|buyer|patient|student) journey(?:\s+maps?)?\b|\bjourney maps?\b/gi },
  { id: 'presentation', label: 'presentation', board: 'slate', pattern: /\bpresentations?\b|\b(?:slide|pitch|investor|sales) ?decks?\b|\bslides\b|\bslideshows?\b/gi },
  { id: 'kanban', label: 'kanban board', board: 'component', pattern: /\bkanban(?:\s+boards?)?\b|\b(?:task|scrum|sprint) boards?\b/gi },
  { id: 'retro', label: 'retro', board: 'component', pattern: /\bretros?\b(?![-\s]?(?:themed|style|games?|gaming|look|vibes?|party|music|fashion))|\bretrospectives?\b/gi },
  { id: 'diagram', label: 'diagram', board: 'slate', weak: true, pattern: /\bdiagrams?\b/gi },
])

const BY_ID = Object.freeze(Object.fromEntries(NAMED_KINDS.map((kind) => [kind.id, kind])))
export const namedKindById = (id) => BY_ID[id] ?? null

// "not a kanban", "instead of a timeline", "rather than slides": a kind they turn down is not the one they want
const TURNED_DOWN = /\b(?:not|no|instead of|rather than|without|than|other than)\s+(?:an?\s+|the\s+|just\s+|another\s+)?(?:\w+\s+)?$/i
// "turn our retro notes into a mind map", "show it as a timeline": the kind they want it to become
const TARGET = /\b(?:into|as)\s+(?:an?\s+|the\s+|one\s+|our\s+)?(?:\w+\s+)?$/i

/** Every kind named in the words, in order, with where it is and whether it is their target or turned down. */
function mentions(text) {
  const words = String(text ?? '')
  return NAMED_KINDS.flatMap((kind) => [...words.matchAll(kind.pattern)].map((match) => {
    const before = words.slice(Math.max(0, match.index - 40), match.index)
    return { kind, index: match.index, text: match[0], target: TARGET.test(before), turnedDown: TURNED_DOWN.test(before) }
  })).filter((item) => !item.turnedDown).sort((a, b) => a.index - b.index)
}

/**
 * The kind the person names, or null: { id, label, board }. The one they ask it to become ("into a mind map") first,
 * else the first they name ("a mind map of our kanban process" is a mind map); a bare "diagram" only when nothing more
 * specific is named; a kind they turn down ("not a kanban") never.
 */
export function namedKind(text) {
  const found = mentions(text)
  if (!found.length) return null
  const strong = found.filter((item) => !item.kind.weak)
  const pool = strong.length ? strong : found
  const pick = pool.find((item) => item.target) ?? pool[0]
  const { id, label, board } = pick.kind
  return { id, label, board }
}

/** The kind named in a talk: the person's latest turn that names one (they may change their mind), else null. */
export function namedKindOf(turns = []) {
  const theirs = (Array.isArray(turns) ? turns : []).filter((turn) => turn?.role === 'user' && typeof turn.content === 'string')
  for (let index = theirs.length - 1; index >= 0; index -= 1) {
    const kind = namedKind(theirs[index].content)
    if (kind) return kind
  }
  return null
}

/** Whether the words name a kind that is drawn on the slate (a mind map, a flowchart, an org chart, a timeline...). */
export const namesDrawing = (text) => namedKind(text)?.board === 'slate'

// what their words are about, with the kind and the asking taken off: "Make a mind map for our team offsite: goals"
// → "our team offsite: goals"
const ASKING = /^(?:(?:please|can you|could you|i need|we need|i want|we want|help me|let'?s|give me|show me)\s+)*(?:(?:make|create|build|draw|start|sketch|design|map out|put together|do|prepare|generate)\s+)?(?:me\s+|us\s+)?(?:an?\s+|the\s+|our\s+|my\s+|one\s+|simple\s+|quick\s+|clear\s+|visual\s+)*/i
export function kindTopic(text, kind) {
  const words = String(text ?? '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim()
  const named = kind ? BY_ID[kind.id] : null
  if (!named) return words
  const rest = words.replace(ASKING, '')
  const pattern = new RegExp(`^(?:${named.pattern.source})\\s*(?:of|for|about|on|showing|to show|that shows|covering|with|:|-|–)?\\s*`, 'i')
  const topic = rest.replace(pattern, '').trim()
  return topic && topic !== rest ? topic : words
}

const MAX_BRIEF = 1200
const cut = (text, max) => (text.length > max ? `${text.slice(0, max - 1).replace(/\s+\S*$/, '')}…` : text)
const BOARD_NAME = { min: 3, max: 40 }
const nameFor = (plan, kind) => {
  const title = String(plan?.title ?? '').trim()
  const name = title.length >= BOARD_NAME.min ? cut(title, BOARD_NAME.max) : kind.label.charAt(0).toUpperCase() + kind.label.slice(1)
  return name
}
// a component brief the drafting reads as the board they named
const COMPONENT_BRIEF = {
  kanban: (topic) => `A kanban board for ${topic}: lanes To do, Doing and Done, Doing holds 3, with a card for each piece of the work.`,
  retro: (topic) => `A retro board for ${topic}: lanes Went well, To improve and Actions, with a few starting cards in their words.`,
}
const mentionsKind = (text, kind) => new RegExp(BY_ID[kind.id].pattern.source, 'i').test(String(text ?? ''))

/**
 * What is wrong with a plan for the kind they named, in words for the agent's retry, or null when it fits: a drawing
 * they named is a slate board whose brief names it; a kanban or a retro is a smart component.
 */
export function planKindProblem(plan, kind) {
  if (!plan || !kind) return null
  const boards = Array.isArray(plan.boards) ? plan.boards : []
  if (kind.board === 'slate') {
    const slate = boards.find((board) => board.kind === 'slate')
    if (!slate) return `They asked for a ${kind.label}: make it one board of kind slate whose brief starts with "Draw a ${kind.label}", not lanes and cards.`
    if (!mentionsKind(slate.brief, kind)) return `They asked for a ${kind.label}: start the slate board's brief with "Draw a ${kind.label}".`
    return null
  }
  if (!boards.some((board) => board.kind === 'component')) return `They asked for a ${kind.label}: make it a board of kind component (lanes and cards).`
  return null
}

/**
 * The plan made to fit the kind they named, when the agent's did not (planKindProblem): the drawing they asked for as
 * the plan's first board (its brief naming the kind, from their words), or the component they asked for. A plan that
 * fits comes back as it is. → { plan, changed }
 */
export function fitPlanToKind(plan, kind, words) {
  if (!plan || !kind || !planKindProblem(plan, kind)) return { plan, changed: false }
  const boards = Array.isArray(plan.boards) ? plan.boards : []
  const topic = kindTopic(words, kind) || String(plan.title ?? '')
  const why = `You asked for a ${kind.label}.`
  if (kind.board === 'slate') {
    const slate = boards.find((board) => board.kind === 'slate')
    if (slate) {
      const rest = String(slate.brief).replace(/^draw\s+/i, '')
      const brief = cut(`Draw a ${kind.label}: ${rest}`, MAX_BRIEF)
      return { plan: { ...plan, boards: [{ ...slate, brief }, ...boards.filter((board) => board !== slate)] }, changed: true }
    }
    // the drawing they named, alone: the boards the agent planned instead are what the topic's words suggested
    const brief = cut(`Draw a ${kind.label} of ${topic}`, MAX_BRIEF)
    return { plan: { ...plan, boards: [{ kind: 'slate', name: nameFor(plan, kind), brief, why }] }, changed: true }
  }
  const make = COMPONENT_BRIEF[kind.id] ?? ((text) => `A board of lanes and cards for ${text}.`)
  return { plan: { ...plan, boards: [{ kind: 'component', name: nameFor(plan, kind), brief: cut(make(topic), MAX_BRIEF), why }] }, changed: true }
}
