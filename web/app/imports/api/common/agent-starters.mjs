// Agent starters: on a guest's first look at a slate that opened filled (a library copy, an example, a
// template), two or three things the agent can do with it, each one click away (AgentStarters.jsx).
// Growth tick 10 (2026-11-30): guests opened library copies and examples and left them untouched, and none
// asked the agent, though the free agent allowance covers guests (server/metering/agent-allowance.mjs).
//
// - For a guest, on their own slate, never on a phone, never over Ask Slatebox (inside it when it is open,
//   a small card near its button when it is closed, nothing while it is minimised) and never while Slatebox
//   Live's listening UI is on the slate.
// - Once per slate in this browser (marked as they show), and dismissible.
// - A blank slate gets none: it already opens Ask Slatebox on "What are you working on?" (the library's
//   first turn and its cards), and a starter about "this slate" has nothing there to work on.
// - A first-run slate (its planned starters), a slate made from a brief ("Draft from this brief"), a builder
//   or review slate of the library and the full-page creative boards (no conversation) keep what they have.
// - The words say "agent", never "AI". Each starter is a whole request the conversation sends as it stands:
//   it is drafted by the agent (needsDrafting), never read as notes typed out, a board, a workshop, a recipe
//   or a library entry (scripts/agent-starters.test.mjs checks each against those readers).
// Plain data, shared by the page and the tests.

export const STARTER_SEEN_PREFIX = 'slatebox:agent-starters:'
export const starterSeenKey = (shareId) => STARTER_SEEN_PREFIX + shareId

export const STARTER_COPY = Object.freeze({
  heading: 'Try the agent on this slate',
  body: 'Pick one and the agent does it here. Free to try.',
  later: 'Not now',
  close: 'Close',
  // the one request the agent runs by itself on a guest's first library board (autoStarter)
  autoHeading: 'The agent is trying this on your board',
  autoBody: 'Nothing changes until you press Keep changes. Discard puts the board back.',
  // Once its preview waits (growth tick 25, 2026-12-02: 4 of 4 real guests left with it waiting): what the agent made,
  // that it is theirs to keep, and what Keep does, above the conversation and again beside Keep changes.
  autoReadyHeading: 'The agent made an example on your board',
  autoReadyBody: 'It has dashed outlines and is not kept yet. Keep changes adds it to your board. Discard puts the board back.',
  autoKeep: 'The agent made this example for you. Keep it on your board?',
  // the note's own Keep and Discard (growth tick 55): the decision where the guest reads first, not only at the foot
  // of the conversation (worded apart from the message box's Keep changes and Discard preview, which stay)
  autoKeepButton: 'Keep it on my board',
  autoDiscardButton: 'Discard',
})

// Growth side steps (imports/api/common/growth.mjs AGENT_STEPS): reported by the page, counted once per account.
export const STARTER_SHOWN = 'starter-shown'
export const STARTER_USED = 'starter-used'

// Where a slate came from, as far as starters go (null: no starters).
//   library-board: a component copied from the library (a board); library-presentation, library-slate: a deck
//   or a slate copied from it; filled: any other slate that opened with notes (an example, a template).
export const ORIGINS = Object.freeze(['library-board', 'library-presentation', 'library-slate', 'filled'])

/**
 * Where the slate came from, or null when it gets no starters.
 * slate: the slate as the canvas page loaded it; openNotes: its notes (comments left out) when it opened.
 */
export function starterOrigin(slate, { openNotes = 0 } = {}) {
  if (!slate || typeof slate !== 'object') return null
  const options = slate.options || {}
  // a start conversation's slate (firstSlate.open) gets starters once its plan is built, like any slate that opened filled
  const talkBuilt = options.startTalk?.state === 'built'
  if (options.firstRun || (options.creationBrief && !talkBuilt) || slate.library?.mode) return null
  const kind = slate.creative?.model?.kind ?? null
  // the full-page creative boards (a listening room, a darkroom) have no conversation
  if (kind && kind !== 'workshop') return null
  const library = slate.libraryOrigin && typeof slate.libraryOrigin === 'object' ? slate.libraryOrigin : null
  if (library) {
    if (kind === 'workshop') return 'library-board'
    return library.kind === 'presentation' ? 'library-presentation' : 'library-slate'
  }
  // a board the guest made, or a blank slate: nothing to start from yet
  if (kind === 'workshop') return null
  return openNotes > 0 ? 'filled' : null
}

const starter = (id, text) => Object.freeze({ id, text })

// The library's own boards (slateboxjs/catalog builtin-*): one request that fills the board in for a
// believable case, so the guest sees the agent work on the board they picked.
// Growth tick 15 (2026-12-01): "Fill this in for a team of five" came back as questions on prod ("I don't want to
// invent tasks"); "Make this an example for <case>: add four made-up cards where they fit" came back as a preview with
// Keep and Discard in 3 to 10 seconds on test on each board in EXAMPLE_BOARDS. The words say the cards are made up, so
// the agent may write them. Not every board takes them: the budget's own reader wants a cost on an added line, and the
// incident review keeps the cards it came with, so boards not measured keep their own words.
export const exampleRequest = (topic) => `Make this an example for ${topic}: add four made-up cards where they fit`
const example = (topic) => starter('fill', exampleRequest(topic))
// The boards whose example request was measured to come back as a preview (growth tick 15, on test, one try each:
// team board 7 s, hiring plan 8 s, retro 6 s, pros and cons 3 s, triage 4 s, now next later 5 s, break down a problem 10 s).
// The hiring plan left them in growth tick 26: its "four made-up cards" came back as four engineers all called "… Example",
// all starting the same week, for "hiring two".
export const EXAMPLE_BOARDS = Object.freeze(['builtin-team-board', 'builtin-retro', 'builtin-pros-cons',
  'builtin-triage', 'builtin-now-next-later', 'builtin-break-down-problem'])
export const BOARD_CASES = Object.freeze({
  // A launch plan keeps the tasks it came with (see KEEPS_TASKS): its case renames them, never adds.
  'builtin-launch-plan': starter('fill', 'Make this plan about launching a mobile app: rename each task to fit'),
  'builtin-customer-go-live': starter('fill', 'Make this plan about a customer with 50 seats going live: rename each task to fit'),
  // real job titles across its teams (tick 26, prod: "Frontend Engineer", "Product Manager", "Customer Success Manager", 4 s)
  'builtin-hiring-plan': starter('fill', 'Make this an example for a startup growing its team this year: add three made-up hires where they fit, each with a real job title'),
  // Growth tick 26 (2026-12-02, prod): "Add three goals with an owner for each" came back as questions, or (tick 25) as
  // "Growth goal / Platform goal / Sales goal". A case and measurable targets, one per team: 3 of 3 previews of real goals
  // ("Increase free-trial conversion by 15%", "Sales: $500k qualified pipeline per quarter") in 8 to 14 s.
  'builtin-goals-owners': starter('fill', 'Make this an example for a small software company: add three made-up goals where they fit, each a measurable target, and give one each to Growth, Platform and Sales'),
  'builtin-now-next-later': example('a small product team'),
  // a product to write features for (tick 26: "a first version" gave "User accounts", "Payments", "Search")
  'builtin-must-should-could': starter('fill', 'Fill this in with ten features for the first version of a meal-planning app'),
  // a case and an amount for each deal (tick 26: "Add five example deals" gave "Vertex", "Nimbus" with no amount yet)
  'builtin-sales-pipeline': starter('fill', 'Make this an example for a design agency: add five made-up client deals where they fit, each for an amount like $18k'),
  'builtin-budget': starter('fill', 'Fill this in for a team offsite'),
  // tick 26 (prod): "Fill this in for a team of twelve" came back as questions; made-up people came back as a preview in 24 s
  'builtin-reorg-sandbox': starter('fill', 'Make this an example for a team of twelve: add two made-up people where they fit'),
  'builtin-team-board': example('a team of five'),
  'builtin-retro': example('a two-week sprint'),
  'builtin-pros-cons': example('moving our team to a four-day week'),
  'builtin-impact-effort': starter('fill', 'Fill this in with five ideas for growing a newsletter'),
  'builtin-triage': example('bugs in a new mobile app'),
  // a tree that keeps the cards it came with (growth tick 15): renamed to the case, like a launch plan (growth tick 18)
  'builtin-incident-review': starter('fill', 'Make this review about a 30-minute checkout outage: rename each card to fit'),
  // its own "Fill this in" only renamed the board's title (growth tick 18); a rename of its cards fills the tree in
  'builtin-discovery-tree': starter('fill', 'Make this tree about why customers leave during a free trial: rename each card to fit'),
  'builtin-break-down-problem': example('why customers leave during a free trial'),
  // a map renamed to its case, like the discovery tree (tick 26, prod: "Fill this in …" only set the title and the question;
  // "about choosing a billing system" gave "Provider A" and "Provider B"; this one 4.8 s, all four steps)
  'builtin-decision-path': starter('fill', 'Make this map about choosing how a small online shop takes payments: rename each step to fit'),
  'builtin-sort-evidence': starter('fill', 'Fill this in with evidence on why free trials stall'),
})
// Growth tick 18 (2026-12-01): the first three real guests after the auto-run shipped copied impact × effort, incident
// review and goals & owners, none in EXAMPLE_BOARDS, so the agent ran nothing for them. Each board's own first request
// below was measured to come back as a preview with Keep and Discard (one try each, fresh marked guests): on test the
// launch plan 7 s, customer go-live 4 s, goals & owners 16 s, must/should/could 9 s, sales pipeline 4 s, impact × effort
// 5 s, decision path 5 s; on prod the incident review's rename 4 s (all seven cards). The budget, reorg sandbox, sort the
// Then on prod (marked guests, after the ship): the reorg sandbox's own request 15 s, and the discovery tree renamed to its
// case 4 s (all nine cards). The budget and sort the evidence answered in words with no change, so they keep the choices only.
export const AUTO_BOARDS = Object.freeze([...EXAMPLE_BOARDS, 'builtin-hiring-plan', 'builtin-launch-plan', 'builtin-customer-go-live', 'builtin-goals-owners',
  'builtin-must-should-could', 'builtin-sales-pipeline', 'builtin-impact-effort', 'builtin-decision-path', 'builtin-incident-review',
  'builtin-reorg-sandbox', 'builtin-discovery-tree'])

// Boards that hold a plan: the agent can point out what could go wrong.
const PLAN_BOARDS = new Set(['builtin-hiring-plan', 'builtin-goals-owners',
  'builtin-now-next-later', 'builtin-must-should-could', 'builtin-budget', 'builtin-reorg-sandbox', 'builtin-team-board'])

// What a drawing is about, read from its name and its notes' words.
const THEMES = [
  ['plan', /\b(?:plans?|planning|launch(?:es|ing)?|roadmap|goals?|month|bets?|update|hiring|go-live|onboarding|week|quarter|milestones?|timeline)\b/i],
  ['decision', /\b(?:decisions?|decide|pros?|cons?|options?|choices?|choose|compare|versus|vs\.?|trade-?offs?|advantages?|disadvantages?)\b/i],
  ['review', /\b(?:outage|incident|post-?mortem|stall(?:s|ed)?|research|answers|survey|interviews?|findings?|lessons?|retro(?:spective)?|why)\b/i],
]
const NATIVE = Object.freeze({
  plan: [starter('risks', 'Add three risks to this plan'), starter('next-steps', 'Add next steps with an owner for each')],
  decision: [starter('options', 'Add two more options to weigh'), starter('strongest', 'Which option looks strongest, and why?')],
  review: [starter('follow-ups', 'Add three follow-up actions'), starter('takeaways', 'What are the three biggest takeaways here?')],
  other: [starter('build-on', 'Add three ideas that build on this'), starter('missing', 'What is missing from this slate?')],
})
const SUMMARY = starter('summary', 'Summarize this slate in three sentences')

// Boards that keep the cards they came with: a launch plan's tasks can be renamed, moved and timed, never added
// (lane-conversation.mjs: "Choose a lane workshop to add lanes or cards"). Growth tick 13 (2026-12-01): on prod and
// test, "Fill this in …", "Add three risks to this plan" and "What should I add to this board?" on the library's
// launch plan came back as a refusal naming the board's ids, or as questions; a rename to a case and a question
// about risks came back as a preview on the canvas and a real answer. So these boards get only what they can do.
export const KEEPS_TASKS = Object.freeze(['launch-plan'])
const KEEPS_TASKS_ITEMS = new Set(['builtin-launch-plan', 'builtin-customer-go-live'])
const RISKS_ASK = starter('risks-ask', 'What could go wrong with this plan?')

/** The theme of a slate's words: 'plan', 'decision', 'review' or 'other' (the first that fits, name first). */
export function slateTheme(title = '', texts = []) {
  const name = String(title ?? '')
  for (const [theme, words] of THEMES) if (words.test(name)) return theme
  const body = (Array.isArray(texts) ? texts : []).map(text => String(text ?? '')).join(' ').slice(0, 4000)
  for (const [theme, words] of THEMES) if (words.test(body)) return theme
  return 'other'
}

/** The note texts of a slate (comments left out), for slateTheme. */
export const slateTexts = (slate) => (Array.isArray(slate?.nodes) ? slate.nodes : [])
  .filter(node => node && !node.isComment && !node.options?.isComment)
  .map(node => String(node.options?.text ?? '').replace(/\s+/g, ' ').trim()).filter(Boolean)

/**
 * The two or three starters for a slate of this origin, worked out from what is on it.
 * { origin, itemId (the library item, for a board), map (the board is a map of steps: its own sentences read "Add …"
 *   as a step), kind (the board's own kind, such as launch-plan), title (the slate's name), texts (its notes' words) }
 *   → [{ id, text }]
 */
export function agentStarters({ origin, itemId = null, map = false, kind = null, title = '', texts = [] } = {}) {
  if (!ORIGINS.includes(origin)) return []
  if (origin === 'library-board') {
    const known = BOARD_CASES[itemId]
    // a board that keeps its cards: its case (a rename) and a question, never "add"
    if (KEEPS_TASKS.includes(kind) || KEEPS_TASKS_ITEMS.has(itemId)) return known ? [known, RISKS_ASK] : [RISKS_ASK, SUMMARY]
    const out = [known ?? (map ? starter('example', 'Fill this in with a real example') : starter('example-cards', 'Fill each lane with an example card'))]
    if (PLAN_BOARDS.has(itemId) || (!known && !map && slateTheme(title) === 'plan')) out.push(starter('risks', 'Add three risks to this plan'))
    out.push(starter('what-to-add', 'What should I add to this board?'))
    return out.slice(0, 3)
  }
  return [...NATIVE[slateTheme(title, texts)], SUMMARY]
}

/**
 * Whether starters show now.
 *   guest: the person is a guest; own: the slate is theirs; phone: a phone-sized screen; live: Slatebox Live's
 *   listening UI is on the slate; seen: this slate's starters were shown before (this browser); talked: the
 *   conversation on this slate already holds a turn; origin: starterOrigin's answer.
 */
export function startersDue({ guest, own, phone = false, live = false, seen = false, talked = false, origin = null }) {
  return Boolean(guest && own && !phone && !live && !seen && !talked && ORIGINS.includes(origin))
}

/**
 * Where they show: 'panel' inside Ask Slatebox while it is open and in sight, 'chip' near its button while it is
 * closed, null while it is minimised to the bar under a narrow canvas (nothing is drawn over it).
 */
export function starterPlace({ conversationOpen = false, minimised = false } = {}) {
  if (conversationOpen) return minimised ? null : 'panel'
  return 'chip'
}

// Growth tick 15 (2026-12-01): starters were shown 6 times and used 0 times, and no real guest asked the agent in 7
// days, though they were in sight above the fold in the open Ask Slatebox. So on a guest's FIRST library board (this
// browser), the board's own example request runs by itself, once: a preview on the canvas with Keep and Discard, nothing
// saved until kept, said so above the conversation (STARTER_COPY.autoHeading). Only the board requests measured to
// preview (AUTO_BOARDS), only inside Ask Slatebox already open (never opened over a board by itself), only while
// the free agent allowance has a request left, never for an automated browser. One per browser, ever.
export const STARTER_AUTO_KEY = 'slatebox:agent-starters:auto'
// the growth side step's kind for a request the agent ran by itself (kept apart from a starter a guest picked)
export const autoKind = (id) => `auto-${id}`

/**
 * The starter the agent runs by itself now, or null.
 *   origin: starterOrigin's answer; itemId: the library item; starters: agentStarters' answer; place: starterPlace's answer; done: this browser
 *   already had its one; left: free agent requests left today (meter.agentAllowance; null when not known);
 *   automated: an automated browser (growth.mjs automatedBrowser: navigator.webdriver, or a crawler or headless user agent).
 */
export function autoStarter({ origin = null, itemId = null, starters = [], place = null, done = false, left = null, automated = false } = {}) {
  if (origin !== 'library-board' || !AUTO_BOARDS.includes(itemId) || place !== 'panel' || done || automated) return null
  if (!(Number.isInteger(left) && left > 0)) return null
  const first = Array.isArray(starters) ? starters[0] : null
  return first && first.id === 'fill' && first.text === BOARD_CASES[itemId]?.text ? first : null
}
