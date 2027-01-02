// The use-case interview on the start page (/new, "Talk it through with Slatebox"): the person says
// what they want Slatebox to make, the agent asks a few specific questions (who, how often, the
// stages, the numbers, the rules), one at a time, and ends with a plan: a title, a one-line blurb,
// an icon from the start page's set, and one to four boards, each a smart component or a printable
// page with its brief and why. The plan is kept as the person's own tile (personal-tiles.mjs), so
// they can make the same slate again whenever they like.
//
// Pure rules only (no Meteor, no database), shared by the server (server/start/interview-core.mjs)
// and the start page (imports/ui/components/start/StartInterview.jsx): the bounds, the history a
// turn sends, reading the agent's ask and propose_plan calls, and the plan's checks (kinds, bounds,
// the icon set, nothing sensitive). One turn is one call and the transcript is text, so a voice mode
// can later drive the same turns from the same composer.
import { tidyText } from './personal-facts.mjs'
import { sensitive, questionCount } from './interview.mjs'
import { designHere } from './design/flag.mjs'
import { languageName } from './plan-language.mjs'
import { infographicsHere } from './infographics/flag.mjs'
import { WORDS_MAX, fitsWords } from './words-limit.mjs'
import { agentOutWords } from './agent-out-words.mjs'

export const START_LIMITS = Object.freeze({
  // what the person writes in one answer, and what the agent asks in one question
  message: WORDS_MAX,
  question: 400,
  // answers in one talk: from planBy the agent is asked for the plan, and no answer past `answers` is taken
  planBy: 6,
  answers: 8,
  // the earlier turns a turn sends (the person's first answer first, the agent's latest question last)
  historyEntries: 15,
  // a plan
  title: 60,
  blurb: 140,
  summary: 1200,
  boards: 4,
  boardNameMin: 3,
  boardName: 40,
  briefMin: 20,
  brief: 1200,
  why: 200,
  // the conversation on a new slate (slate mode, start.talk): the plan is due sooner, and the talk is shorter
  talkPlanBy: 3,
  talkAnswers: 6,
  talkBoards: 3,
  slateBoards: 1,
  // an ask's suggested answers (chips the person can tap; a tap is their own words)
  suggestions: 4,
  suggestion: 40,
  // a plan's optional line on what the site says, and its one refining question
  read: 200,
  next: 400,
})

/** The kinds of board a plan holds: a smart component (lanes and cards), or a printable page (a grid sheet). */
export const BOARD_KINDS = Object.freeze(['component', 'grid'])
/**
 * On a new slate's conversation a plan may also hold one drawing: kind slate (notes and connectors on the canvas) or
 * kind infographic (a one-page visual of facts and numbers, made by infographics.create; server/infographics).
 */
export const SLATE_BOARD_KINDS = Object.freeze(['component', 'grid', 'slate', 'infographic'])
/** The kinds that are the slate's one drawing. */
export const DRAWING_KINDS = Object.freeze(['slate', 'infographic'])
/** The slate board kinds a plan may hold here: infographic only where infographics are turned on (infographics/flag.mjs). */
export const slateBoardKinds = (on = infographicsHere()) => (on ? SLATE_BOARD_KINDS : SLATE_BOARD_KINDS.filter((kind) => kind !== 'infographic'))
export const BOARD_KIND_LABELS = Object.freeze({ component: 'Smart component', grid: 'Printable page', slate: 'Drawing', infographic: 'Infographic' })

/**
 * The start page's icon set (FirstSlate.jsx draws each one), with what each stands for, as the
 * agent chooses from it for a plan's tile: the eight jobs' own icons, so a tile sits among them, and
 * a few general ones for whatever else a person makes (a league, a club, a checklist, a hobby).
 */
export const TILE_ICONS = Object.freeze({
  ship: 'a rocket: a launch, a deadline, shipping something by a date',
  week: 'columns of cards: running a week, a queue, a team board',
  deals: 'a rising line: a pipeline, a target, a score or standings',
  golive: 'a handshake: working with a client, a customer or a partner',
  feedback: 'a quote mark: feedback, notes, ideas, voices',
  lookback: 'a clock turning back: a review, a retro, a look back',
  money: 'a wallet: a budget, money, costs, hires',
  plan: 'a calendar page: a plan, a schedule, a season, a term',
  trophy: 'a trophy: a league, a game, a contest, a draft, a tournament',
  group: 'a group of people: a club, a class, a household, a crew, members',
  checklist: 'a checklist: steps to tick off, chores, a routine, an inspection',
  leaf: 'a leaf: a garden, a hobby, the outdoors, care for something living',
})
export const TILE_ICON_IDS = Object.freeze(Object.keys(TILE_ICONS))
export const DEFAULT_TILE_ICON = 'plan'

/** The question the start page opens the talk with (the agent's first turn, shown before any model is asked). */
export const START_OPENING = 'What do you want Slatebox to make? A board for your fantasy football league, your team’s launch calendar, a weekly review: anything.'

export const ASK_TOOL_NAME = 'ask'
/**
 * What a question on a new slate may be asked for: the thing itself is not here. Such a question waits for its answer, for
 * as long as it takes. Anything else is no reason to ask: the drawing is made at once, with what was taken said after it.
 */
export const ASK_FOR = Object.freeze(['the text or file', 'the list or its parts', 'the numbers', 'which one they mean', 'which site', 'what they want made'])
export const PLAN_TOOL_NAME = 'propose_plan'

export class StartError extends Error {
  constructor(code, message, status = 400, details) {
    super(message)
    this.code = code
    this.status = status
    if (details !== undefined) this.details = details
  }
}

const said = (value, max) => typeof value === 'string' && value.trim().length > 0 && fitsWords(value, max)

// What a plan may hold that the shared check (interview.mjs sensitive) reads as a person's own: a team's or a
// group's numbers ("our income statement", "our savings target", "our debt and cash runway", "pay-per-click",
// "operating income", "the winner gets paid $400"). A plan is about the thing the person runs, so these are
// read as that thing's; a person's own pay, debts, accounts, cards, sign-in details, health and identity numbers
// ("my salary", "my bank password", "your medication") still are not kept.
const GROUP_WORDS = [
  [/\bour\b/gi, 'the'],
  [/\bpay-per-[a-z]+\b/gi, 'ad spend'],
  [/\b(?:income|cash[- ]flow|profit and loss|p&l) statements?\b/gi, 'statement'],
  [/\b(?:operating|net|gross|business|company|team|quarterly|annual|monthly) (?:income|savings|debts?|loans?)\b/gi, 'figure'],
  [/\bdebt covenants?\b/gi, 'covenant'],
  [/\b(?:savings|revenue|cost|spend|budget) targets?\b/gi, 'target'],
  [/\b(?:winners?|managers?|teams?|players?|members?|everyone|places?|first|second|third|champions?|runners?-up)\s+(?:gets?|are|is|will be)\s+paid\b/gi, 'wins'],
  [/\bpaid (?:out|back) to\b/gi, 'given to'],
]
/** Whether a plan's words hold something sensitive of the person's own (the shared check, with a group's numbers read as the group's). */
export function planSensitive(text) {
  let value = String(text ?? '')
  for (const [pattern, plain] of GROUP_WORDS) value = value.replace(pattern, plain)
  return sensitive(value)
}
const STALE = 'Close this talk and start a new one.'

/**
 * The earlier turns as a turn sends them: { role: 'user' | 'assistant', content }, alternating, the
 * person's first answer first (the page asked the opening question) and the agent's latest question
 * last (the new message answers it). [] for the first answer. Throws StartError('invalid-history').
 */
export function checkStartHistory(history) {
  if (!Array.isArray(history) || history.length > START_LIMITS.historyEntries) throw new StartError('invalid-history', STALE)
  const out = []
  for (const [index, turn] of history.entries()) {
    const role = index % 2 === 0 ? 'user' : 'assistant'
    const max = role === 'assistant' ? START_LIMITS.question : START_LIMITS.message
    if (turn?.role !== role || !said(turn.content, max)) throw new StartError('invalid-history', STALE)
    out.push({ role, content: turn.content })
  }
  if (out.length && out.at(-1).role !== 'assistant') throw new StartError('invalid-history', STALE)
  return out
}

/** The history a page sends from its transcript ([{ role, content }], the person's first answer first). */
export function startHistoryFor(transcript) {
  const turns = (Array.isArray(transcript) ? transcript : []).filter((turn) => turn && (turn.role === 'user' || turn.role === 'assistant') && typeof turn.content === 'string' && turn.content.trim())
  let end = turns.length
  while (end > 0 && turns[end - 1].role !== 'assistant') end -= 1
  let start = Math.max(0, end - START_LIMITS.historyEntries)
  while (start < end && turns[start].role !== 'user') start += 1
  return turns.slice(start, end).map(({ role, content }) => ({ role, content }))
}

/** How many answers a turn makes, counting the new one. */
export const answersSoFar = (history) => (Array.isArray(history) ? history.filter((turn) => turn?.role === 'user').length : 0) + 1

/** Whether this turn must end with the plan: the person asked for it, or the talk reached START_LIMITS.planBy answers. */
export const mustPlan = (history, planNow = false, { slateMode = false } = {}) => Boolean(planNow) || answersSoFar(history) >= (slateMode ? START_LIMITS.talkPlanBy : START_LIMITS.planBy)

const readJSON = (value) => {
  if (typeof value !== 'string') return value
  try { return JSON.parse(value) } catch { return value }
}
const oneLine = (value, max) => tidyText(typeof value === 'string' ? value.replace(/\s*\n+\s*/g, ' ') : value, max)

/**
 * A plan as the agent proposed it, checked: { plan: { title, blurb, icon, boards: [{ kind, name, brief, why }] },
 * summary, problems }. `problems` says, in words for the agent's retry, what made it unusable (an empty
 * list: it is usable). Nothing sensitive is ever kept in a plan: a plan that holds any is a problem.
 */
export function readPlan(args, { slateMode = false } = {}) {
  const raw = readJSON(args)
  const kinds = slateMode ? slateBoardKinds() : BOARD_KINDS
  const maxBoards = slateMode ? START_LIMITS.talkBoards : START_LIMITS.boards
  const problems = []
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { plan: null, summary: '', problems: ['The plan was not an object.'] }
  const title = oneLine(raw.title, START_LIMITS.title)
  const blurb = oneLine(raw.blurb, START_LIMITS.blurb)
  const summary = tidyText(raw.summary, START_LIMITS.summary)
  if (!title) problems.push(`Give the plan a title of up to ${START_LIMITS.title} characters.`)
  if (!blurb) problems.push(`Give the plan a one-line blurb of up to ${START_LIMITS.blurb} characters.`)
  if (!summary) problems.push(`Sum up what the person said in up to ${START_LIMITS.summary} characters.`)
  const icon = typeof raw.icon === 'string' ? raw.icon.trim() : ''
  if (!TILE_ICON_IDS.includes(icon)) problems.push(`Choose the icon from ${TILE_ICON_IDS.join(', ')}.`)
  const list = readJSON(raw.boards)
  const boards = []
  if (!Array.isArray(list) || !list.length || list.length > maxBoards) problems.push(`Give 1 to ${maxBoards} boards.`)
  for (const item of Array.isArray(list) ? list.slice(0, maxBoards) : []) {
    const board = readJSON(item)
    const kind = kinds.includes(board?.kind) ? board.kind : null
    const name = oneLine(board?.name, START_LIMITS.boardName + 1)
    const brief = tidyText(board?.brief, START_LIMITS.brief)
    const why = oneLine(board?.why, START_LIMITS.why)
    if (!kind) { problems.push(`Each board's kind is ${kinds.join(' or ')}.`); continue }
    if (!name || name.length < START_LIMITS.boardNameMin || name.length > START_LIMITS.boardName) { problems.push(`Each board has a name of ${START_LIMITS.boardNameMin} to ${START_LIMITS.boardName} characters in the person's words, such as Draft board or Weekly lineup.`); continue }
    if (!brief || brief.length < START_LIMITS.briefMin) { problems.push(`Each board's brief says what to build in ${START_LIMITS.briefMin} to ${START_LIMITS.brief} characters.`); continue }
    if (!why) { problems.push('Each board has a why: one line on what the person said that it fits.'); continue }
    // a drawing's brief goes to the drawing model as it stands: plain words only, no markup
    if (DRAWING_KINDS.includes(kind) && /[<>]/.test(brief)) { problems.push(`A ${kind} board's brief is plain words, with no < or >.`); continue }
    // the design the agent says this drawing is: "flyer", or several (design/request.mjs designOf)
    const design = slateMode && designHere() && kind === 'slate' ? [readJSON(board.design)].flat().filter((label) => typeof label === 'string' && label.trim()).slice(0, 4) : []
    boards.push({ kind, name, brief, why, ...(design.length && { design }) })
  }
  if (boards.filter((board) => DRAWING_KINDS.includes(board.kind)).length > START_LIMITS.slateBoards) problems.push('A plan holds at most one slate board (one drawing): a slate or an infographic.')
  const readLine = slateMode ? oneLine(raw.read, START_LIMITS.read + 1) : ''
  if (readLine && readLine.length > START_LIMITS.read) problems.push(`Keep read to one line of up to ${START_LIMITS.read} characters.`)
  const next = slateMode ? oneLine(raw.next, START_LIMITS.next + 1) : ''
  if (next && next.length > START_LIMITS.next) problems.push(`Keep next to one question of up to ${START_LIMITS.next} characters.`)
  // The retry names each field that holds something of the person's own, so the agent can leave just that out.
  const fields = [['the title', title], ['the blurb', blurb], ['the summary', summary], ...(readLine ? [['read', readLine]] : []), ...(next ? [['next', next]] : []),
    ...boards.flatMap((board, index) => [[`board ${index + 1}'s name`, board.name], [`board ${index + 1}'s brief`, board.brief], [`board ${index + 1}'s why`, board.why]])]
  const held = fields.filter(([, text]) => planSensitive(text)).map(([label]) => label)
  if (held.length) problems.push(`Leave out anything sensitive of the person's own (sign-in details, health, their own pay, debts, bank accounts or cards, identity numbers): ${held.join(', ')} ${held.length === 1 ? 'mentions' : 'mention'} some. A team's or a group's numbers (revenue, budgets, targets, dues, prizes) are fine.`)
  if (problems.length) return { plan: null, summary: '', problems: [...new Set(problems)] }
  const language = slateMode ? languageName(raw.language) : ''
  return { plan: { title, blurb, icon, boards, ...(language && { language }), ...(readLine && { read: readLine }), ...(next && { next }) }, summary, problems: [] }
}

/**
 * A model's answer as a turn: its next question (an ask call, or plain words), or its plan (a
 * propose_plan call). `planOnly`: the plan was asked for, so a question is not a usable turn.
 * Throws StartError('invalid-answer') for an answer that cannot be used.
 * → { kind: 'ask', question } | { kind: 'plan', plan, summary }
 */
export function readStartTurn({ toolCall = null, text = '' } = {}, { planOnly = false, slateMode = false } = {}) {
  const plain = typeof text === 'string' ? text.trim() : ''
  const name = toolCall?.name
  if (name === PLAN_TOOL_NAME) {
    const read = readPlan(toolCall.arguments, { slateMode })
    if (!read.plan) throw new StartError('invalid-answer', read.problems.join(' '))
    return { kind: 'plan', plan: read.plan, summary: read.summary }
  }
  if (planOnly) throw new StartError('invalid-answer', `Call ${PLAN_TOOL_NAME} now.`)
  if (toolCall && name !== ASK_TOOL_NAME) throw new StartError('invalid-answer', `Call ${ASK_TOOL_NAME} or ${PLAN_TOOL_NAME}, not ${String(name).slice(0, 40)}.`)
  const args = toolCall ? readJSON(toolCall.arguments) : null
  const question = (toolCall ? (typeof args?.question === 'string' ? args.question.trim() : '') : plain) || (toolCall ? plain : '')
  if (!said(question, START_LIMITS.question)) throw new StartError('invalid-answer', `Ask one short question of up to ${START_LIMITS.question} characters.`)
  if (questionCount(question) > 1) throw new StartError('invalid-answer', 'Ask one question at a time, not two.')
  const suggestions = slateMode ? readSuggestions(args?.suggestions) : []
  return { kind: 'ask', question, ...(suggestions.length && { suggestions }), ...(slateMode && ASK_FOR.includes(args?.missing) && { missing: args.missing }) }
}

/**
 * An ask's suggested answers, as the page shows them (chips): up to four short lines, each one line of up to
 * 40 characters, nothing sensitive, no repeats. Anything else is dropped, never refused: the question stands.
 */
export function readSuggestions(value) {
  const list = readJSON(value)
  if (!Array.isArray(list)) return []
  const out = []
  for (const item of list) {
    if (typeof item !== 'string') continue
    const line = item.replace(/\s+/g, ' ').trim()
    if (!line || line.length > START_LIMITS.suggestion || /[<>]/.test(line) || planSensitive(line)) continue
    if (!out.some((kept) => kept.toLowerCase() === line.toLowerCase())) out.push(line)
    if (out.length >= START_LIMITS.suggestions) break
  }
  return out
}

/**
 * The plan as the talk's history carries it once it is proposed (the agent's own turn, so a revision turn
 * knows what it proposed): its title and each board's name, kind and why, in one bounded line.
 */
export function planTurnText(plan) {
  const boards = (plan?.boards || []).map((board) => `${board.name} (${board.design?.join(', ') || BOARD_KIND_LABELS[board.kind] || board.kind}): ${board.why}`)
  return `I proposed this plan: ${plan?.title || 'your slate'}. Boards: ${boards.join('; ')}. What would you change?`.slice(0, START_LIMITS.question)
}

/** The icons as the prompt lists them: one '- id: what it stands for' a line. */
export const iconLines = () => TILE_ICON_IDS.map((id) => `- ${id}: ${TILE_ICONS[id]}`).join('\n')

/** The person's own words as one block of text (the eval and the tile read it): their answers, one a line. */
export const saidText = (history = [], message = '') => [...(Array.isArray(history) ? history : []).filter((turn) => turn?.role === 'user').map((turn) => turn.content), message || ''].filter(Boolean).join('\n')

/** What the page says while the agent answers, and once the plan is here. */
export const START_WORDS = Object.freeze({
  thinking: 'Slatebox is thinking of the next question…',
  planning: 'Slatebox is putting your plan together…',
  message: `Write up to ${START_LIMITS.message.toLocaleString('en-US')} characters.`,
  busy: 'Slatebox is still answering. Try again in a moment.',
  failed: agentOutWords(),
  // (nothing typed: the microphone, a call)
  failedCall: agentOutWords({ words: false }),
  off: 'Talking it through with Slatebox is off on this server.',
  noModel: 'No agent model is set up on this server yet, so Slatebox cannot talk it through right now. An administrator chooses one in Admin › AI.',
  guestOnly: 'Save your account to talk it through with Slatebox on this server.',
  done: 'That is all the questions for this talk. Build it, or start over.',
  revise: 'Change anything? Say it here, or build it.',
})

/** How long a wait in the start conversation says its first line. */
export const START_TALK_LONG_MS = 20000

/** What the talk says once its boards are on the slate, by their names. */
export function builtWords(plan, count) {
  const names = (plan?.boards ?? []).filter((board) => board.kind === 'component' || board.kind === 'grid').slice(0, count).map((board) => String(board.name ?? '').trim()).filter(Boolean)
  const what = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)} are` : names.length ? `${names[0]} is` : 'It is'
  return START_TALK_WORDS.built.replace('{what}', () => what)
}

/**
 * The start conversation's status lines (a slate opened from the person's own words on /new, talked through in Ask
 * Slatebox before anything is built). Written by Slatebox, never by the model. FIRST_RUN_GREETING is not used there.
 */
export const START_TALK_WORDS = Object.freeze({
  thinking: 'Thinking about what you asked…',
  reading: 'Reading {host}…',
  read: 'Read {host}: {n} pages ({names}).',
  unreachable: 'Couldn’t read {host} (it didn’t answer). I’ll go on with what you tell me.',
  robots: '{host} asks tools like Slatebox not to read it, so I didn’t.',
  notPublic: '{host} isn’t a public https site, so I didn’t read it.',
  capped: 'I’ve read as many sites as I can today. I’ll go on with what you tell me.',
  // the first turn when Slatebox found sites a name in their words may mean: the agent's question must name one of them
  guess: 'Do you mean {hosts}? Tap the site and I’ll read it before we plan.',
  // more than one design's brief holds: nothing of theirs is cut
  designLong: 'That is more than I can put on one {kind}. Send me the final words in one message of up to {max} characters, and I’ll use those.',
  guessOther: 'Something else',
  guessSkip: 'Skip',
  outOfTurns: 'You’ve used today’s free agent turns. Your words are saved here.',
  // refused (out of turns, or at Build), or the agent gave no answer, and a board is what they plainly asked for: it is on the slate, with no card
  emptyBoard: 'Your board is here, with its columns and no cards yet.',
  // refused as a guest: what was asked goes again by itself (useSentAgain.js)
  goesOn: 'Slatebox then goes on with what you asked.',
  // the agent could not answer (a junk answer twice, a timeout), and a board is what they asked for
  fallbackBoard: 'I couldn’t answer just now. Your board is here, with its columns and no cards yet. Tell me what goes on it.',
  drawFailed: 'The drawing didn’t come out. Ask again?',
  needsAccount: 'Make an account to talk it through with the agent.',
  building: 'Building your slate…',
  // a wait past START_TALK_LONG_MS: what is so then, never the first line for minutes
  thinkingLong: 'Still thinking. This can take up to a minute; you can add to it meanwhile, or press Stop.',
  buildingLong: 'Still building. A bigger one can take a minute or two, and it lands here by itself.',
  // the boards are on the slate: said once, so nobody has to find out by looking
  built: '{what} on your slate now. Tell me here what to change.',
  drawing: 'Drawing your slate…',
  drawingWithout: 'Drawing your slate… I couldn’t make this part: {names}. Ask for it here once the drawing is there.',
  // a proposed plan's own line (growth tick 48): the plan comes first and Build it is the next step; the agent's refining
  // question (plan.next) follows the card as optional, never as the turn's words (a question there read as a step to
  // answer before anything is built, and people left with the plan unbuilt)
  planLead: 'Here’s what I’d build. Build it now, or tell me more first.',
  // the agent gave no answer, and the plan is made of what they said (interview-core.mjs keepPlan): said before they build it
  planFromWords: 'The agent didn’t answer just now, so this plan comes straight from your own words. Build it now, or tell me more first.',
  planRefine: 'Optional, to fit it closer: {q}',
  // something on the slate within the first exchange (growth tick 61): on PROD every real start conversation stopped at
  // the agent's first question or at a plan nobody built, so the canvas held only their own words. A question waits a
  // few seconds for an answer, then the agent goes ahead with what they said; a plan builds itself after a short
  // countdown. Typing, a tap or Not yet stops either one; the talk goes on after the build.
  autoAsk: 'No answer needed. I’ll make a first draft from what you said in {n}s.',
  autoBuild: 'Building it in {n}s. Type to change it first.',
  autoWent: 'I went with {what}. Change it any time.',
  autoHold: 'Not yet',
  // under a question that waits for something of theirs (the email, the list, the numbers): the way on without it
  example: 'Just draw an example',
  full: 'That is all I need to ask. Build it, and go on from there.',
})

/** How long the start conversation waits before it goes on by itself (growth tick 61), in seconds. */
// A question waits 20 s (2026-12-21): 6 s ran out while people were still reading it. Once they reach for it (a press, the
// pointer moving over it, the keyboard arriving) no question counts again in that talk.
export const START_TALK_AUTO = Object.freeze({ askSeconds: 20, buildSeconds: 4 })
/** The answer sent for the person when a question's wait runs out: the history carries it as their turn. */
export const AUTO_GO = 'Go ahead with what I said so far.'
/** What the "make the plan now" button says for them (StartTalkPanel.jsx). */
export const PLAN_NOW = 'That is enough. Make the plan.'
/** What "Just draw an example" says for them, under a question that waits for something they do not have at hand. */
export const EXAMPLE_NOW = 'Just draw an example.'
/** Words the page sent for the person: they mean go on, and are never part of what they asked for. */
export const isGoOn = (text) => [AUTO_GO, PLAN_NOW, EXAMPLE_NOW].includes(String(text ?? '').trim())

// "Example" as a title may say it, in the languages people write in here.
const SAYS_EXAMPLE = /ex[ae]mpl|beispiel|ejempl|esempi|voorbeeld|przykład|příklad|példa|exempel|eksempel|esimerk|örnek|пример|приклад|παράδειγμα|उदाहरण|مثال|דוגמ|例|サンプル|示例|范例|예시|예제|ví dụ|contoh/iu
/** What a drawing made as an example is told, after its own brief: it says so on the slate. */
export const EXAMPLE_NOTE = 'This is an example, not their own material: its heading says that it is an example, in the language of this brief, and the names and numbers in it are made up.'
/** Whether a plan says by its title that it is an example. */
export const saysExample = (plan) => SAYS_EXAMPLE.test(String(plan?.title ?? ''))
/** The plan with every drawing's brief told that it is an example (a design keeps its words: it leaves a blank for what is not known). */
export const asExample = (plan) => ({ ...plan, boards: plan.boards.map((board) => (board.kind === 'slate' && !board.design
  ? { ...board, brief: `${board.brief.slice(0, START_LIMITS.brief - EXAMPLE_NOTE.length - 1).trim()} ${EXAMPLE_NOTE}` } : board)) })

/**
 * The words a #brief slate that WAITS shows in the composer for one click — but only before the talk has begun. Once the
 * talk has any turns (the words were sent, or it went on), the box opens EMPTY, so a reload cannot refill the brief and
 * send it a second time (that double-send also held the auto countdown). A slate that runs at once (not waits) never
 * prefills — its words go as the first turn. No brief, no prefill.
 * @param {{ brief?: string, waits?: boolean, turns?: unknown[] }} opts
 * @returns {string} the brief to seed the composer with, or ''.
 */
export const briefForBox = ({ brief = '', waits = false, turns = [] } = {}) =>
  (brief && waits && (Array.isArray(turns) ? turns.length : 0) === 0 ? brief : '')

/**
 * What the start conversation does next on its own (growth tick 61), or null: { kind: 'plan' | 'build', turnId, seconds }.
 * - A question (the latest turn is the agent's, with no plan) that nobody answers: the plan is asked for after
 *   askSeconds, once per talk (never after an earlier wait ran out), and never once the person reached for a question (touched).
 * - A question that waits (turn.waits: the thing itself is missing, every question on a new slate): never. Asked is asked.
 * - A plan nobody has built yet: Build it after buildSeconds, at once when the plan came from a wait that ran out
 *   (the person already saw one countdown).
 * Never while a turn or a build is under way, after an error or a refusal (no retries that spend turns), once built,
 * while the person is typing, or for a turn they held (Not yet, Change something, typing).
 * Nor before the person has said anything: the start page's talk (StartInterview.jsx) opens with its own question.
 * Shared by the start conversation on a slate and the start page's "Talk it through" (ui/components/start/useTalkAuto.js).
 * turns: the talk as the page keeps it ([{ id, role, content, plan?, auto? }], status lines among them).
 */
export function talkAutoStep({ turns = [], waiting = null, error = null, refusal = null, built = false, held = null, typing = false, touched = false } = {}) {
  if (waiting || error || refusal || built || typing) return null
  const spoken = (Array.isArray(turns) ? turns : []).filter((turn) => turn && (turn.role === 'user' || turn.role === 'assistant'))
  const last = spoken.at(-1)
  if (!last || last.role !== 'assistant' || !last.id || last.id === held) return null
  // the agent could not answer and a board from their words is on the slate instead: nothing goes ahead on its own
  if (last.fallback === true) return null
  // nothing of theirs to go ahead with yet: the start page's own opening question waits for their first answer
  if (!spoken.some((turn) => turn.role === 'user')) return null
  if (last.plan) return { kind: 'build', turnId: last.id, seconds: spoken.at(-2)?.auto === true ? 0 : START_TALK_AUTO.buildSeconds }
  if (last.waits === true || touched || spoken.some((turn) => turn.auto === true)) return null
  return { kind: 'plan', turnId: last.id, seconds: START_TALK_AUTO.askSeconds }
}

/** The line where a question's wait ran out (turns[index]): what was gone with, by its plan's name once there is one. */
export function wentWith(turns, index) {
  const next = turns.slice(index + 1).find((turn) => turn.plan)
  const title = next?.plan?.title || next?.title
  return START_TALK_WORDS.autoWent.replace('{what}', () => title || 'what you said')
}

/**
 * What a plan turn says (growth tick 48): { lead, refine }. lead is Slatebox's own line, never the model's; refine is the
 * agent's refining question (plan.next) as an optional line under the plan card, or '' when it asked none.
 */
export function planTurnLines(plan) {
  const next = typeof plan?.next === 'string' ? plan.next.replace(/\s+/g, ' ').trim() : ''
  return { lead: plan?.fromWords ? START_TALK_WORDS.planFromWords : START_TALK_WORDS.planLead, refine: next ? START_TALK_WORDS.planRefine.replace('{q}', next) : '' }
}

/** A status line with its values put in ({host}, {n}, {names}); one page reads "1 page". */
export function talkWords(key, values = {}) {
  let line = START_TALK_WORDS[key] ?? ''
  if (key === 'read' && values.n === 1) line = line.replace('{n} pages', '{n} page')
  return line.replace(/\{(\w+)\}/g, (whole, name) => (values[name] === undefined ? whole : String(values[name])))
}

/** What a guest reads when the meter refused them: whether their board is there, the day's reason and the way on, and that what they asked goes on then. */
export function refusedWords({ reason, details = null, goesOn = false }) {
  const why = reason || START_TALK_WORDS.outOfTurns
  return [details?.fallback && START_TALK_WORDS.emptyBoard, goesOn ? why.replace(/\s*Everything you made comes with you\.$/, '') : why, goesOn && START_TALK_WORDS.goesOn].filter(Boolean).join(' ')
}
