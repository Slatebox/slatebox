// The kind of thing a person names in their own words ("a mind map for our team offsite", "an org chart of the
// support team", "a kanban for the hiring pipeline"). A kind they name wins over what the topic's words suggest: the
// offsite's agenda, budget and travel are what the mind map holds, never a reason to build a board of lanes instead
// (launch walk, 2026-12-05: "Mind map for our team offsite: goals, agenda, budget, travel and activities" built a kanban).
// Pure: no Meteor, no engine (infographics/flag.mjs reads a published setting or the environment). Read by the /new routing (first-slate.mjs), the start page's talk (StartInterview.jsx)
// and the conversation on a new slate (server/start/interview-core.mjs), so all three agree on one reading.

import { infographicsHere } from './infographics/flag.mjs'
import { designHere } from './design/flag.mjs'
import { MESSAGE_MAX } from './words-limit.mjs'

/**
 * The kinds a person may name, each with the plan board that makes it: a drawing on the slate (slate) or a smart
 * component (component). `weak` kinds (a bare "diagram") count only when nothing more specific is named. Each also
 * reads the names people type in other languages (review, 2026-12-05: "Un mapa mental para nuestro offsite: metas,
 * agenda, presupuesto" still built a kanban): Spanish, Portuguese, French, German, Italian, Dutch and Polish words
 * (JS \b is ASCII-only, so a name with accents carries its own ending), and Japanese, Chinese and Korean ones, which
 * have no word boundaries at all.
 */
export const NAMED_KINDS = Object.freeze([
  { id: 'mindmap', label: 'mind map', board: 'slate', pattern: /\bmind[\s-]?maps?\b|\bmindmaps?\b|\bmind[\s-]?mapping\b|\bmapas? mentai?s\b|\bmapas? mentales\b|\bmapa mental\b|\bcartes? mentales?\b|\bcartes? heuristiques?\b|\bmapp[ae] mental[ei]\b|\bmapa my\u015bli\b|\bmapy my\u015bli\b|\u30de\u30a4\u30f3\u30c9\u30de\u30c3\u30d7|\u601d\u7ef4\u5bfc\u56fe|\u5fc3\u667a\u5716|\u5fc3\u667a\u56fe|\u601d\u7dad\u5c0e\u5716|\ub9c8\uc778\ub4dc\s?\ub9f5/gi },
  { id: 'conceptmap', label: 'concept map', board: 'slate', pattern: /\bconcept maps?\b|\bspider (?:diagram|map)s?\b|\bmapas? conceptua(?:l|les)\b|\bmapas? conceitua(?:l|is)\b|\bcartes? conceptuelles?\b/gi },
  { id: 'orgchart', label: 'org chart', board: 'slate', pattern: /\borg(?:ani[sz]ation(?:al)?)?\.?[\s-]?charts?\b|\borgcharts?\b|\borganigram(?:a|as|ma|me|mes|m)?\b|\borganogramas?\b|\u7d44\u7e54\u56f3|\u7ec4\u7ec7(?:\u67b6\u6784|\u7ed3\u6784)\u56fe|\u7d44\u7e54(?:\u67b6\u69cb|\u7d50\u69cb)\u5716|\uc870\uc9c1\ub3c4/gi },
  { id: 'flowchart', label: 'flowchart', board: 'slate', pattern: /\bflow[\s-]?charts?\b|\bflow diagrams?\b|\bprocess (?:flow|map|diagram)s?\b|\bdecision trees?\b|\bswim[\s-]?lane diagrams?\b|\bdiagramas? de flu(?:jo|xo)\b|\bfluxogramas?\b|\blogigrammes?\b|\bdiagrammes? de flux\b|\b(?:fluss|ablauf)diagramm(?:e|en)?\b|\bdiagramm[ai] di flusso\b|\bstroomdiagram(?:men)?\b|\u30d5\u30ed\u30fc\u30c1\u30e3\u30fc\u30c8|\u6d41\u7a0b\u56fe|\u6d41\u7a0b\u5716|\uc21c\uc11c\ub3c4|\ud50c\ub85c\uc6b0\s?\ucc28\ud2b8/gi },
  { id: 'gantt', label: 'Gantt chart', board: 'slate', pattern: /\bgantt(?:\s+charts?)?\b/gi },
  { id: 'timeline', label: 'timeline', board: 'slate', pattern: /\btime[\s-]?lines?\b|\bl\u00ednea(?:s)? de(?:l)? tiempo\b|\blinea de tiempo\b|\blinha do tempo\b|\bfrises? chronologiques?\b|\bzeit(?:leiste|strahl)(?:e|en|s)?\b|\blinea (?:del )?tempo(?:rale)?\b|\btijdlijn(?:en)?\b|\u30bf\u30a4\u30e0\u30e9\u30a4\u30f3|\u5e74\u8868|\u65f6\u95f4(?:\u7ebf|\u8f74)|\u6642\u9593(?:\u7dda|\u8ef8)|\ud0c0\uc784\ub77c\uc778/gi },
  { id: 'journey', label: 'journey map', board: 'slate', pattern: /\b(?:user|customer|buyer|patient|student) journey(?:\s+maps?)?\b|\bjourney maps?\b/gi },
  { id: 'presentation', label: 'presentation', board: 'slate', pattern: /\bpresentations?\b|\b(?:slide|pitch|investor|sales) ?decks?\b|\bslides\b|\bslideshows?\b|\bpr(?:\u00e9|\u00e4|e)sentation(?:s|en)?\b|\bpresentaci(?:\u00f3|o)n(?:es)?\b|\bapresenta(?:\u00e7|c)(?:\u00e3|a)o\b|\bpresentazion[ei]\b|\u30d7\u30ec\u30bc\u30f3(?:\u30c6\u30fc\u30b7\u30e7\u30f3)?|\u6f14\u793a\u6587\u7a3f|\u7c21\u5831|\ud504\ub808\uc820\ud14c\uc774\uc158/gi },
  // An architecture they ask to see drawn ("Draw the architecture of a mobile app: iOS and Android clients, API gateway, auth
  // service...", "an architecture diagram of our web app", "our system architecture") is a drawing, whatever list follows it
  // (PROD v2.13.1 walk, 2026-12-06: that prompt's commas made it the generic kanban). Ask Slatebox draws it with role shapes
  // and icons (architecture-look.mjs). Only an architecture they ask for: "our architecture review" is a topic, not a drawing.
  { id: 'architecture', label: 'architecture diagram', board: 'slate', pattern: /\barchitecture\s+(?:diagrams?|drawings?|maps?|sketch(?:es)?|overviews?)\b|\b(?:system|software|solution|cloud|technical|tech|infrastructure|infra|application|app|platform|network|data|microservices?|backend|service|aws|azure|gcp|serverless|event[\s-]driven)\s+architectures?\b(?!\s+(?:reviews?|meetings?|decisions?|teams?|guild|docs?|backlog|tasks?|work)\b)|\barchitectures?\s+of\b|\b(?:draw|sketch|diagram|map out|show)\s+(?:me\s+|us\s+)?(?:the\s+|our\s+|my\s+|an?\s+|its\s+|their\s+)?architecture\b|\barquitecturas? de\b|\barquitetura de\b|\barchitektur (?:von|der|des)\b/gi },
  { id: 'kanban', label: 'kanban board', board: 'component', pattern: /\bkanban(?:\s+boards?)?\b|\b(?:task|scrum|sprint) boards?\b|\u30ab\u30f3\u30d0\u30f3|\uce78\ubc18/gi },
  { id: 'retro', label: 'retro', board: 'component', pattern: /\bretros?\b(?![-\s]?(?:themed|style|games?|gaming|look|vibes?|party|music|fashion))|\bretrospectives?\b|\bretrospectivas?\b|\br(?:\u00e9|e)trospectives?\b|\bretrospektiven?\b|\bretrospettiv[ae]\b|\u632f\u308a\u8fd4\u308a|\u56de\u987e\u4f1a|\u56de\u9867\u6703|\ud68c\uace0/gi },
  // An infographic (a one-pager, a poster, a fact sheet), and a comparison of named things ("Compare Excalidraw, tldraw and
  // Slatebox: license, self-hosting, MCP"; "Slatebox vs Miro"), are made by the infographics agent where infographics are
  // on (TEST v2.10.11, 2026-12-05: that comparison's commas made it a kanban of four cards). A comparison is weak: a
  // kind more specific than it ("a flowchart comparing ...", "a kanban to compare vendors") wins.
  { id: 'infographic', label: 'infographic', board: 'infographic', pattern: /\binfographics?\b|\bone[\s-]?pagers?\b|\bposters?\b|\bfact[\s-]?sheets?\b|\binfograf(?:\u00ed|i)as?\b|\binfogr(?:a|\u00e1)ficos?\b|\binfographies?\b|\binfografi(?:k|ken|ca|che)\b/gi },
  { id: 'comparison', label: 'comparison', board: 'infographic', weak: true, pattern: /\bcompar(?:e|es|ed|ing|ison|isons)\b|\bversus\b|\bvs\.?(?=\s)/gi },
  { id: 'diagram', label: 'diagram', board: 'slate', weak: true, pattern: /\bdiagrams?\b|\bdiagramas?\b|\bdiagrammes?\b|\bdiagramm(?:e|en)?\b|\bdiagramm[ai]\b|\u56f3\u89e3|\ub2e4\uc774\uc5b4\uadf8\ub7a8/gi },
])

// the kinds this server makes: an infographic only where infographics are turned on
const kindsHere = () => (infographicsHere() ? NAMED_KINDS : NAMED_KINDS.filter((kind) => kind.board !== 'infographic'))

const BY_ID = Object.freeze(Object.fromEntries(NAMED_KINDS.map((kind) => [kind.id, kind])))
export const namedKindById = (id) => BY_ID[id] ?? null

// "not a kanban", "instead of a timeline", "rather than slides", "I don't want a kanban", "not as a kanban": a kind they
// turn down is not the one they want
const TURNED_DOWN = /(?:\b(?:not|no|never|instead of|rather than|without|than|other than)|\b(?:don|doesn|didn|won|wouldn)['\u2019]?t\s+(?:want|need|like|make|build)(?:\s+it)?|\b(?:do|does|did) not\s+(?:want|need|like|make|build)(?:\s+it)?)\s+(?:(?:as|in|into|like)\s+)?(?:an?\s+|the\s+|just\s+|another\s+|any\s+)?(?:\w+\s+)?$/i
// "turn our retro notes into a mind map", "show it as a timeline": the kind they want it to become
const TARGET = /\b(?:into|as)\s+(?:an?\s+|the\s+|one\s+|our\s+)?(?:\w+\s+)?$/i

// An infographic word that only names what the work is about ("poster campaign tasks: design, print, hang", "a flowchart
// for our infographic review process", "org chart for the poster team") is the topic, not the kind they ask for: it is
// followed by the thing they mean. Review of fix/infographic-keep: those built an infographic, or a mix, instead of the
// board or drawing asked for.
const TOPIC_AFTER = /^[\s-]+(?:campaigns?|sessions?|teams?|print(?:ing|s|er|ers)?|launch(?:es)?|reviews?|process(?:es)?|plan(?:s|ning)?|tasks?|projects?|design(?:s|ers?)?|contests?|competitions?|sales?|boards?|walls?|ideas?|brainstorms?|budgets?|deadlines?|templates?|drafts?|rollouts?|workflows?|pipelines?|backlogs?|schedules?|trackers?|sizes?|frames?|shops?|stores?|updates?|refresh(?:es)?|approvals?|production|art|artists?|makers?|child(?:ren)?|kids?|collections?|library|libraries|writers?|writing|copy|owners?|requests?)\b/i
// "Sprint planning: frontend vs backend, bugs, docs", "Brainstorm: posters, flyers, emails": a word inside a list they
// wrote after a heading is one of the list's items, not the kind they ask for.
const HEADED_LIST = /^[^:\n]{1,80}:\s*(\S[\s\S]*)$/
function inHeadedList(words, index) {
  const found = HEADED_LIST.exec(words)
  if (!found) return false
  const start = words.length - found[1].length
  return index >= start && found[1].split(/\s*[,;]\s*/).filter(Boolean).length > 2
}
const onlyTopic = (kind, words, match) => kind.board === 'infographic' && (
  TOPIC_AFTER.test(words.slice(match.index + match[0].length, match.index + match[0].length + 30)) || inHeadedList(words, match.index))

/** Every kind named in the words, in order, with where it is and whether it is their target or turned down. */
function mentions(text) {
  const words = String(text ?? '')
  return kindsHere().flatMap((kind) => [...words.matchAll(kind.pattern)].filter((match) => !onlyTopic(kind, words, match)).map((match) => {
    const before = words.slice(Math.max(0, match.index - 40), match.index)
    return { kind, index: match.index, text: match[0], target: TARGET.test(before), turnedDown: TURNED_DOWN.test(before) }
  })).filter((item) => !item.turnedDown).sort((a, b) => a.index - b.index)
}

/**
 * The kind the person names, or null: { id, label, board }. The one they ask it to become ("into a mind map") first,
 * else the first they name ("a mind map of our kanban process" is a mind map); a bare "diagram" only when nothing more
 * specific is named; a kind they turn down ("not a kanban") never. With designs on, a poster is `open`: one of facts is an
 * infographic and one to hang up is a drawing, and the agent says which.
 */
export function namedKind(text) {
  const found = mentions(text)
  if (!found.length) return null
  const strong = found.filter((item) => !item.kind.weak)
  const pool = strong.length ? strong : found
  const pick = pool.find((item) => item.target) ?? pool[0]
  const { id, label, board } = pick.kind
  return { id, label, board, ...(designHere() && /^posters?$/i.test(pick.text) && { open: true }) }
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

/** Every kind they name and do not turn down, each once, in the order they name them: [{ id, label, board, weak }]. */
export function namedKinds(text) {
  const seen = new Set()
  return mentions(text).filter((item) => !seen.has(item.kind.id) && seen.add(item.kind.id)).map(({ kind }) => ({ id: kind.id, label: kind.label, board: kind.board, weak: Boolean(kind.weak) }))
}

/**
 * Whether the words name a kind that is drawn on the slate (a mind map, a flowchart, an org chart, a timeline...), on
 * its own or beside another ("a kanban and a mind map": the start page's talk cannot draw either half of that mix).
 */
export const namesDrawing = (text) => namedKind(text)?.board === 'slate' || namedKinds(text).some((kind) => kind.board === 'slate' && !kind.weak)

// what their words are about, with the kind and the asking taken off: "Make a mind map for our team offsite: goals"
// → "our team offsite: goals"
export const ASKING = /^(?:(?:please|can you|could you|i need|we need|i want|we want|help me|let'?s|give me|show me)\s+)*(?:(?:make|create|build|draw|start|sketch|design|map out|put together|do|prepare|generate)\s+)?(?:me\s+|us\s+)?(?:an?\s+|the\s+|our\s+|my\s+|one\s+|simple\s+|quick\s+|clear\s+|visual\s+)*/i
export function kindTopic(text, kind) {
  const words = String(text ?? '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim()
  const named = kind ? BY_ID[kind.id] : null
  if (!named) return words
  const rest = words.replace(ASKING, '')
  const pattern = new RegExp(`^(?:${named.pattern.source})\\s*(?:of|for|about|on|showing|to show|that shows|covering|with|:|-|–)?\\s*`, 'i')
  const topic = rest.replace(pattern, '').trim()
  return topic && topic !== rest ? topic : words
}

const MAX_BRIEF = MESSAGE_MAX
const cut = (text, max) => (text.length > max ? `${text.slice(0, max - 1).replace(/\s+\S*$/, '')}…` : text)
export const BOARD_NAME = { min: 3, max: 40 }
const nameFor = (plan, kind) => {
  const title = String(plan?.title ?? '').trim()
  const name = title.length >= BOARD_NAME.min ? cut(title, BOARD_NAME.max) : kind.label.charAt(0).toUpperCase() + kind.label.slice(1)
  return name
}
// a component brief the drafting reads as the board they named
const COMPONENT_BRIEF = {
  kanban: (topic) => `A kanban board for ${topic}: lanes To do, Doing and Done, Doing holds 3, with a card for each piece of the work.`,
  // the columns they name ("for our last project: start, stop, continue") are the lanes, and each card sits in the lane it
  // belongs to (PROD v2.13.1 walk, 2026-12-06: all nine cards landed in Start)
  retro: (topic) => {
    const found = /^([^:]{1,80}):\s*(.+)$/.exec(topic)
    const lanes = found ? found[2].split(/\s*(?:,|;|\band\b)\s*/i).map((lane) => lane.replace(/[.!]+$/, '').trim()).filter(Boolean) : []
    const named = lanes.length >= 2 && lanes.length <= 5 && lanes.every((lane) => lane.split(/\s+/).length <= 4)
    const list = (items) => items.length > 1 ? `${items.slice(0, -1).join(', ')} and ${items.at(-1)}` : items[0]
    return named
      ? `A retro board for ${found[1].trim()}: lanes ${list(lanes.map((lane) => lane.charAt(0).toUpperCase() + lane.slice(1)))}, with a few starting cards in their words, each in the lane it belongs to.`
      : `A retro board for ${topic}: lanes Went well, To improve and Actions, with a few starting cards in their words, each in the lane it belongs to.`
  },
}
// "a mind map", "an architecture diagram", "an org chart"
const aKind = (kind) => `${/^[aeio]/i.test(kind.label) ? 'an' : 'a'} ${kind.label}`
const mentionsKind = (text, kind) => new RegExp(BY_ID[kind.id].pattern.source, 'i').test(String(text ?? ''))

/**
 * What is wrong with a plan for the kind they named, in words for the agent's retry, or null when it fits: a drawing
 * they named is a slate board whose brief names it; a kanban or a retro is a smart component.
 */
export function planKindProblem(plan, kind) {
  if (!plan || !kind || kind.open) return null
  const boards = Array.isArray(plan.boards) ? plan.boards : []
  if (kind.board === 'infographic') {
    if (boards.some((board) => board.kind === 'infographic')) return null
    return `They asked for ${kind.id === 'comparison' ? 'a comparison' : `an ${kind.label}`}: make it one board of kind infographic whose brief starts with "Make an infographic"${kind.id === 'comparison' ? ' comparing what they named, side by side' : ''}, not lanes and cards or a drawing.`
  }
  if (kind.board === 'slate') {
    // a timeline (or a bare diagram) of facts and numbers to share is also what an infographic is for (start.talk.system, when they are on)
    if (['timeline', 'diagram'].includes(kind.id) && boards.some((board) => board.kind === 'infographic')) return null
    const slate = boards.find((board) => board.kind === 'slate')
    if (!slate) return `They asked for ${aKind(kind)}: make it one board of kind slate whose brief starts with "Draw ${aKind(kind)}", not lanes and cards.`
    if (!mentionsKind(slate.brief, kind)) return `They asked for ${aKind(kind)}: start the slate board's brief with "Draw ${aKind(kind)}".`
    return null
  }
  if (!boards.some((board) => board.kind === 'component')) return `They asked for ${aKind(kind)}: make it a board of kind component (lanes and cards).`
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
  const why = `You asked for ${aKind(kind)}.`
  if (kind.board === 'infographic') {
    // the infographic they asked for, alone, from their words: Ask Slatebox makes it with infographics.create
    const brief = cut(`Make ${kind.id === 'comparison' ? 'a comparison infographic' : 'an infographic'}: ${String(words ?? '').replace(/\s+/g, ' ').trim() || topic}`, MAX_BRIEF)
    return { plan: { ...plan, boards: [{ kind: 'infographic', name: nameFor(plan, kind), brief, why: kind.id === 'comparison' ? 'You asked for a comparison.' : `You asked for an ${kind.label}.` }] }, changed: true }
  }
  if (kind.board === 'slate') {
    const slate = boards.find((board) => board.kind === 'slate')
    if (slate) {
      const rest = String(slate.brief).replace(/^draw\s+/i, '')
      const brief = cut(`Draw ${aKind(kind)}: ${rest}`, MAX_BRIEF)
      return { plan: { ...plan, boards: [{ ...slate, brief }, ...boards.filter((board) => board !== slate)] }, changed: true }
    }
    // the drawing they named, alone: the boards the agent planned instead are what the topic's words suggested
    const brief = cut(`Draw ${aKind(kind)} of ${topic}`, MAX_BRIEF)
    return { plan: { ...plan, boards: [{ kind: 'slate', name: nameFor(plan, kind), brief, why }] }, changed: true }
  }
  const make = COMPONENT_BRIEF[kind.id] ?? ((text) => `A board of lanes and cards for ${text}.`)
  // "a retrospective board for our last project": the board word is theirs for the kind, not the topic's
  const about = topic.replace(/^boards?\s+(?:for|of|about|on)\s+/i, '')
  return { plan: { ...plan, boards: [{ kind: 'component', name: nameFor(plan, kind), brief: cut(make(about), MAX_BRIEF), why }] }, changed: true }
}
