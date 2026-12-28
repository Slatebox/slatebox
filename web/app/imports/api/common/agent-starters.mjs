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
import { MESSAGE_MAX, fitsWords } from './words-limit.mjs'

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
  // growth tick 60: when the agent's two tries both fail, the board's ready-made example waits instead (never a refusal)
  autoFallbackHeading: 'Here is a ready-made example on your board',
  autoFallbackBody: 'It has dashed outlines and is not kept yet. Keep it to start from it, or discard it and ask the agent for your own.',
  fallbackReply: 'Here is a ready-made example, so you can see how this board works. Keep it or discard it, then ask for your own.',
  fallbackKeep: 'This is a ready-made example. Keep it on your board?',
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
  // a design picked on "What should we make?": Ask Slatebox says what it did with their words (make/starters.mjs toldOf)
  if (options.made) return null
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
  // Growth tick 60 (test, 1 of 3): "add two made-up people where they fit" was declined ("this board keeps the cards it came
  // with"): the agent knew no way to put a card under a manager. It is told now (lane-chat.mjs 'Move CARD under CARD'), and
  // the request names where they go.
  'builtin-reorg-sandbox': starter('fill', 'Make this an example for a team of twelve: add two made-up people, each under the manager they report to'),
  'builtin-team-board': example('a team of five'),
  'builtin-retro': example('a two-week sprint'),
  'builtin-pros-cons': example('moving our team to a four-day week'),
  // Growth tick 60 (2026-12-05): "Fill this in with five ideas for growing a newsletter" was declined on test (tick 55's
  // headless run) and otherwise parked the ideas in Not scored yet: the board already holds nine product ideas, its Do now
  // square already holds the 3 its rule allows, and the agent was never told how to score a card. A rename to the case
  // keeps every score where it is (so no square overfills) and fills the matrix, like the incident review.
  'builtin-impact-effort': starter('fill', 'Make this board about growing a newsletter: rename each idea to fit'),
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

// Growth tick 60 (2026-12-05): the example must end in a preview, every time. On test the agent once declined its own
// example (impact × effort), and the guest saw an empty board with a refusal: the worst first minute. So an example that
// comes back as words only (a refusal, a question), as no change, or as an error is asked once more in plainer words
// (exampleRetryRequest), and if that fails too, the board's own ready-made example (EXAMPLE_FALLBACKS) is previewed in its
// place, made by the board's own sentences with no agent call: the same dashed preview with Keep and Discard, nothing kept
// without a press. Each such run is counted (growth side step example-failed, exampleFailedKind).

/** How an example's answer ended: 'preview' (something to keep), 'refused' (words only), or 'no-ops' (no change). */
export function exampleOutcome(proposal, model = null) {
  if (!proposal || typeof proposal !== 'object') return 'refused'
  if (proposal.drawing) return 'preview'
  if (!proposal.workshop) return 'refused'
  if (model && JSON.stringify(proposal.workshop) === JSON.stringify(model)) return 'no-ops'
  return 'preview'
}

// The second try: the same request, with what an example may do said plainly (made-up content is fine, the board's
// limits hold, no questions back). Lowercase prose, never a placeholder token (it is the agent's turn on the page).
const RETRY_WORDS = 'This is an example to show how the board works, so make up believable content yourself and do not ask questions. ' +
  'Keep within the board’s rules: put no more cards in a column or square than it holds, and rename the cards it already has where the request says so. ' +
  'Propose the change with the board’s own commands.'
/** The request asked once more after a refusal, no change or an error: the board's own request, then RETRY_WORDS. */
export const exampleRetryRequest = (text) => `${String(text ?? '').trim().replace(/[.\s]+$/, '')}. ${RETRY_WORDS}`

// A request the person typed that asks for a change (audit t60, 2026-12-06: on the reorg sandbox "Make this an example for a
// team of twelve: add two made-up people, each under the manager they report to" came back once as words only, "Adding
// these two brings the 10 named people to twelve, each under a manager …", an explanation where a draft was asked for).
// Such a request, answered by the board's agent in words with no change, is asked once more (changeRetryRequest) before
// the words are shown. A question ("what …?", "how would I …", "should we …") is never asked again: words are its answer.
const CHANGE_VERB = /^(?:please\s+)?(?:(?:can|could|would|will)\s+you\s+(?:please\s+)?)?(?:add|put|move|place|make|create|draft|fill|give|rename|retitle|change|swap|set|turn|build|sandbox|reorg(?:anise|anize)?|restructure|split|merge|insert|assign|reassign|nest|regroup|reorder|sort|rank|score|schedule|write|populate|seed|show\s+(?:me\s+)?(?:an?\s+)?example)\b/i
const QUESTION = /^(?:what|why|how|which|who|whom|whose|when|where|is|are|was|were|do|does|did|should|shall|may|might|must|have|has|had)\b/i
/** Whether a typed message asks the board for a change (an imperative, not a question). */
export function asksForChange(message) {
  const words = String(message ?? '').trim().replace(/^["'“‘]+/, '')
  if (!words || !fitsWords(words, MESSAGE_MAX)) return false
  // "Can you add …" asks for a change; a sentence ending with a question mark that is not one ("what if we …?") does not
  if (QUESTION.test(words)) return false
  if (/\?\s*$/.test(words) && !/^(?:please\s+)?(?:can|could|would|will)\s+you\b/i.test(words)) return false
  return CHANGE_VERB.test(words)
}
const CHANGE_RETRY_WORDS = 'Draft this as a change to the board now, with the board’s own commands, rather than describing it. ' +
  'Where the request asks for made-up people or content, make up believable ones yourself, and do not ask questions. ' +
  'Keep within the board’s rules.'
/** A typed change request asked once more after the agent answered it in words only (asksForChange). */
export const changeRetryRequest = (text) => `${String(text ?? '').trim().replace(/(?<![.\s])[.\s]+$/, '')}. ${CHANGE_RETRY_WORDS}`
/**
 * Whether a board's answer to a typed request is words only, worth asking again: the agent answered (not the board's own
 * sentences), nothing is proposed (no board, no drawing, no cards, catalog or moves), and the request asked for a change.
 */
export function wordsOnlyChange(message, proposal, { agent = false, model = null } = {}) {
  if (!agent || !asksForChange(message) || !proposal || typeof proposal !== 'object') return false
  if (proposal.moves || proposal.catalog || proposal.opens || proposal.adds || proposal.action || proposal.recommend) return false
  return exampleOutcome(proposal, model) !== 'preview'
}

// The board's ready-made example, previewed when the agent's two tries both fail: the case its request names, written
// in the board's own sentences (lane-conversation.mjs, nest-chat.mjs, board-chat.mjs; a map's map-direct-edits.mjs), so
// the board's rules decide it as they decide a drag (scripts/example-reliable.test.mjs applies each one).
const ready = (...commands) => Object.freeze(commands)
export const EXAMPLE_FALLBACKS = Object.freeze({
  'builtin-team-board': ready('Add card Plan the team offsite to To do', 'Add card Write the quarterly update to Doing',
    'Add card Onboarding checklist for Sam to Review', 'Add card Move standup to 9:30 to Done'),
  'builtin-retro': ready('Add card Shipped search on time to Went well', 'Add card Pairing on the API work to Went well',
    'Add card Too many meetings on Thursdays to Change', 'Add card Demo work in progress on Fridays to Try'),
  'builtin-pros-cons': ready('Add card More time to rest and recharge to Pros', 'Add card Easier hiring to Pros',
    'Add card Harder to cover customer support to Cons', 'Add card Output stays the same to Criteria', 'Add card Rework the support rota to Costs'),
  'builtin-triage': ready('Add card Login button hidden on small phones to New', 'Add card App crashes on large photos to Today',
    'Add card Push alerts arrive twice to Waiting', 'Add card Dark mode text unreadable to Done'),
  'builtin-now-next-later': ready('Add card Fix onboarding drop-off to Now', 'Add card Team workspaces to Next',
    'Add card Offline mode to Later', 'Add card Public API to Later'),
  'builtin-break-down-problem': ready('Rename card Churn rose in Q3 to Trial users leave before day 7',
    'Rename card Onboarding drop-off to They never invite a teammate', 'Rename card Price rise in July to The pricing page is confusing',
    'Rename card A competitor’s free tier to A rival offers a longer trial', 'Rename card Setup needs an engineer to Setup needs an admin',
    'Rename card Ship guided setup to Ship a guided first project', 'Rename card Survey churned accounts to Interview five lapsed trials'),
  'builtin-hiring-plan': ready('Rename card Senior eng to Senior backend engineer', 'Rename card Senior eng #2 to Mobile engineer',
    'Rename card Designer to Product designer', 'Rename card AE to Account executive', 'Rename card AE #2 to Sales development rep'),
  'builtin-launch-plan': ready('Rename card Design to App store screenshots', 'Rename card Build to Build the iOS app',
    'Rename card QA to Beta test with 50 users', 'Rename card Copy to Store listing copy', 'Rename card Launch post to Launch announcement'),
  'builtin-customer-go-live': ready('Rename card Kickoff to Kickoff with the 50-seat team', 'Rename card Send data to Send the user list',
    'Rename card Configure to Set up single sign-on', 'Rename card Security review to Security questionnaire',
    'Rename card Train admins to Train the five admins', 'Rename card Sign-off to Go-live sign-off'),
  'builtin-goals-owners': ready('Rename card Activation to 40% to Free-trial conversion up 15%', 'Rename card 99.9% uptime to 99.95% uptime',
    'Rename card Partner channel live to $500k qualified pipeline a quarter', 'Give Free-trial conversion up 15% to Growth',
    'Give 99.95% uptime to Platform', 'Give $500k qualified pipeline a quarter to Sales'),
  'builtin-must-should-could': ready('Add card Weekly meal plan to Must', 'Add card Shopping list from the plan to Must',
    'Add card Dietary filters to Should', 'Add card Share a plan with family to Could'),
  'builtin-sales-pipeline': ready('Add deal Riverside Dental website for $18k to Lead', 'Add deal Fern & Co rebrand for $24k to Qualified',
    'Add deal Atlas Gym app for $32k to Lead'),
  'builtin-impact-effort': ready('Rename card Faster search to Referral rewards', 'Rename card SSO to Welcome email series',
    'Rename card Exports to Share buttons in each issue', 'Rename card Mobile app to Launch a podcast', 'Rename card @summaries to Paid ads',
    'Rename card Dark mode to New header design', 'Rename card Rewrite billing to Rebuild the website', 'Rename card Slack alerts to Guest writers',
    'Rename card Audit log to Swap mentions with other newsletters'),
  'builtin-decision-path': ready('Rename board to How should our shop take payments?', 'Option A should be called Card payments through a processor',
    'Option B should be called Checkout through a marketplace', 'Decide should be called Pick one by Friday'),
  'builtin-incident-review': ready('Rename card Sign-in outage, 14 Nov to Checkout down for 30 minutes',
    'Rename card Expired certificate to Payment provider timeouts', 'Rename card Renewal alert went to an old inbox to Timeout set too low in config',
    'Rename card Send alerts to the on-call rota to Alert on payment errors'),
  'builtin-reorg-sandbox': ready('Rename card Account exec 1 to Jamie Fox, Account exec', 'Rename card Account exec 2 to Noor Ali, Account exec'),
  'builtin-discovery-tree': ready('Rename card Activation to 40% to Trial to paid at 20%', 'Rename card Onboarding is slow to Setup takes too long',
    'Rename card Data trust to Unsure their data is safe', 'Rename card Hard to share results to Hard to show the team',
    'Rename card Guided setup to Guided first project', 'Rename card CSV import to Import from spreadsheets',
    'Rename card Reconcile with finance to Security page and badges', 'Rename card Templates gallery to Ready-made templates',
    'Rename card Slack digest to Weekly results email'),
})

/**
 * The board's ready-made example applied to `model` by the board's own readers, or null when it has none or one of its
 * sentences is refused (the board changed since it opened). read(model, sentence) → { workshop } is the board's reader:
 * proposeLaneReply for a lane board, proposeDirectMapEdit for a map. → the proposed board
 */
export function applyExampleFallback(itemId, model, read) {
  const commands = EXAMPLE_FALLBACKS[itemId]
  if (!commands || !model || typeof read !== 'function') return null
  let next
  try {
    next = commands.reduce((board, command) => {
      if (!board) return null
      const made = read(board, command)
      // a move the rules refuse unless the person says so is never part of a ready-made example
      return made?.workshop && !made.override ? made.workshop : null
    }, model)
  } catch { return null }
  return next && next !== model ? next : null
}

// The growth side step for an example that did not come back as a preview the first time (growth.mjs STARTER_STEPS):
// kind '<board>.<how it failed>.<what showed>', such as impact-effort.refused.fallback. Reasons: refused, no-ops, error.
// What showed: retry (the second try made a preview), fallback (the ready-made example), none (neither: the refusal shows).
export const EXAMPLE_FAILED = 'example-failed'
export const EXAMPLE_FAIL_REASONS = Object.freeze(['refused', 'no-ops', 'error'])
export const EXAMPLE_THEN = Object.freeze(['retry', 'fallback', 'none'])
export function exampleFailedKind(itemId, reason, then) {
  const board = String(itemId ?? '').replace(/^builtin-/, '').replace(/[^a-z0-9-]/g, '').slice(0, 22) || 'board'
  return `${board}.${EXAMPLE_FAIL_REASONS.includes(reason) ? reason : 'error'}.${EXAMPLE_THEN.includes(then) ? then : 'none'}`
}

/**
 * The agent's own example, run so it ends in a preview (growth tick 60). The first answer that is words only, no change or
 * an error is asked once more in plainer words (exampleRetryRequest); if that fails too, the board's ready-made example.
 *   ask(text) → the conversation's answer to a request (as submit sends it); model: the board as it is; board: the library
 *   item; message: the example's request; stops(err): an error that keeps its own turn (the allowance's refusals), thrown
 *   from the first try as before; fallback() → the ready-made example's proposed board, or null; failed(kind): counts it.
 * → the answer to show ({ reply, workshop, fallback: true, … } for the ready-made one); throws the first error when nothing
 *   else could be shown.
 */
export async function runExample({ ask, model, board, message, stops = () => false, fallback = async () => null, failed = () => {} }) {
  const attempt = async (text) => {
    try {
      const answer = await ask(text)
      const how = exampleOutcome(answer, model)
      return how === 'preview' ? { answer } : { answer, how }
    } catch (err) { return { err, how: 'error' } }
  }
  const first = await attempt(message)
  if (!first.how) return first.answer
  if (first.err && stops(first.err)) throw first.err
  const again = await attempt(exampleRetryRequest(message))
  if (!again.how) { failed(exampleFailedKind(board, first.how, 'retry')); return again.answer }
  let madeUp = null
  try { madeUp = await fallback() } catch { madeUp = null }
  failed(exampleFailedKind(board, first.how, madeUp ? 'fallback' : 'none'))
  if (madeUp) return { reply: STARTER_COPY.fallbackReply, workshop: madeUp, fallback: true }
  // no ready-made example for this board: the first answer stands, as before
  if (first.err) throw first.err
  return first.answer
}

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
 *   as a step), kind (the board's own kind, such as launch-plan), title (the slate's name), texts (its notes' words), page (it has a page of a design) }
 *   → [{ id, text }]
 */
export function agentStarters({ origin, itemId = null, map = false, kind = null, title = '', texts = [], page = false } = {}) {
  if (!ORIGINS.includes(origin)) return []
  // a page of a design: Ask Slatebox itself says what to try on it (canvasStarters, sentencesFor), so no second card says it too
  if (page && origin !== 'library-board') return []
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
 *   conversation on this slate already holds a turn; held: its first look is still the person's (firstLook);
 *   origin: starterOrigin's answer.
 */
export function startersDue({ guest, own, phone = false, live = false, seen = false, talked = false, held = false, origin = null }) {
  return Boolean(guest && own && !phone && !live && !seen && !talked && !held && ORIGINS.includes(origin))
}

/**
 * Whether the card beside the canvas waits until the person has done something on this slate: a copy of a repository's
 * map (repo-map/slate.mjs signs it with a note of this id) fills the window as it opens, and the map is what they came for.
 */
export const MAP_SIGNATURE = 'map-source'
export const firstLook = (slate) => (Array.isArray(slate?.nodes) ? slate.nodes : []).some(node => node?.options?.id === MAP_SIGNATURE)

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
