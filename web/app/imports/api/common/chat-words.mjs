// What Ask Slatebox says when something is kept, in sentences a person would say: "Added a retro:
// Went well, Change and Try, up to three cards each." rather than a log line ("Added Retro · Went
// well holds 3. Change holds 3."). Pure, so the words are tested (scripts/first-minute.test.mjs).
import { heldLine } from './design/held-question.mjs'

import replyLanguage from './reply-language.mjs'
import { agentOutWords, SAYS_OUT } from './agent-out-words.mjs'

const NUMBERS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']
const numberWord = (n) => NUMBERS[n] ?? String(n)
const plural = (n, word) => `${n === 1 ? word : `${word}s`}`
// A route or drawing with more steps than this is counted, not listed.
const LISTED = 5

/** "A", "A and B", "A, B and C". */
export function listWords(items) {
  const words = items.filter(Boolean)
  if (words.length < 2) return words.join('')
  return `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`
}

const stop = (text) => (/[.!?…]$/.test(text) ? text : `${text}.`)

/**
 * A server's "Added a launch plan · Product → Engineering · launch day 14" as a sentence:
 * "Added a launch plan: Product → Engineering, launch day 14." Anything already a sentence stays.
 */
export function asSentence(said) {
  const parts = String(said ?? '').split(' · ').map((part) => part.trim()).filter(Boolean)
  if (!parts.length) return ''
  const [head, ...rest] = parts
  return stop(rest.length ? `${head}: ${rest.join(', ')}` : head)
}

// "Retro" → "a retro", "Pros and cons" → "pros and cons", "Impact × effort" → "an impact × effort".
function named(title) {
  const name = /^[A-Z][a-z]/.test(title) && !/ \/ /.test(title) ? title.toLowerCase() : title
  if (/^pros\b/i.test(name)) return name
  return `${/^[aeiou]/i.test(name) ? 'an' : 'a'} ${name}`
}

// A rule line about a lane's limit: "Went well holds 3."
const LIMIT = /^(.+?) holds (\d+)\.$/
const plainRule = (line) => line.replace(/^No rules:\s*/, '').replace(/^./, (c) => c.toUpperCase())

/** What the board's rule lines add to its lanes: "up to three cards each", or the lines as they are, in the board's order. */
function laneWords(labels, rules = [], capacities = []) {
  const limits = new Map(capacities.map(({ label, capacity }) => [label, capacity]))
  // A limit from `capacities` first, then the rules (a lane's limit said once).
  const lines = [...limits].map(([label, cap]) => `${label} holds ${cap}.`)
  rules.forEach((line) => {
    const m = LIMIT.exec(line)
    if (m && labels.includes(m[1]) && limits.has(m[1])) return
    if (m && labels.includes(m[1])) limits.set(m[1], Number(m[2]))
    lines.push(m ? line : plainRule(line))
  })
  const caps = [...limits.values()]
  // Every lane holds the same: said once, with the lanes ("up to three cards each").
  const same = caps.length === labels.length && caps.length > 0 && caps.every((cap) => cap === caps[0])
  if (same) return { inline: `, up to ${numberWord(caps[0])} ${plural(caps[0], 'card')} each`, after: lines.filter((line) => !LIMIT.test(line)) }
  return { inline: '', after: lines }
}

function route(labels) {
  if (labels.length > LISTED) return ` with ${labels.length} steps, from ${labels[0]} to ${labels.at(-1)}`
  return labels.length ? `: ${labels.join(' → ')}` : ''
}

function componentReply(draft, labels, addSay) {
  const what = addSay ? addSay.replace(/^Add\s+/i, '') : named(draft.title ?? 'board')
  if (draft.format !== 'lanes') return stop(`Added ${what}${route(labels)}`)
  const { inline, after } = laneWords(labels, draft.rules, draft.capacities)
  return [stop(`Added ${what}${labels.length ? `: ${listWords(labels)}${inline}` : ''}`), ...after].join(' ')
}

function workshopReply(draft, labels) {
  const limits = (draft.capacities ?? []).map(({ label, capacity }) => `${label} holds up to ${capacity} ${plural(capacity, 'card')}`)
  return [stop(`Added a board${labels.length ? `: ${listWords(labels)}` : ''}`), ...(limits.length ? [stop(listWords(limits))] : [])].join(' ')
}

// An infographic's title, from the picker its preview offers (its content as compiled), else none.
const infographicTitle = (draft) => {
  const title = draft.picker?.content?.title
  return typeof title === 'string' ? title.replace(/\s+/g, ' ').trim().replace(/[.!?]+$/, '') : ''
}

const plainTitle = (title) => String(title || 'a drawing').replace(/[.!?]+$/, '')

/** The end of what the agent said of its own drawing, in the language it said it in. */
export const ON_THE_SLATE = Object.freeze({ en: 'It’s on your slate now.', de: 'Es steht jetzt auf deinem Slate.', es: 'Ya está en tu slate.', fr: 'C’est sur votre slate.', pt: 'Já está no seu slate.' })
// how much was drawn, where the notes are in another language than English and the agent said nothing itself
const DREW = {
  de: (n, links) => `${n} ${n === 1 ? 'Notiz' : 'Notizen'} gezeichnet${links ? `, mit ${links} ${links === 1 ? 'Verbindung' : 'Verbindungen'}` : ''}`,
  es: (n, links) => `${n} ${n === 1 ? 'nota dibujada' : 'notas dibujadas'}${links ? `, con ${links} ${links === 1 ? 'conexión' : 'conexiones'}` : ''}`,
  fr: (n, links) => `${n} ${n === 1 ? 'note dessinée' : 'notes dessinées'}${links ? `, avec ${links} ${links === 1 ? 'lien' : 'liens'}` : ''}`,
  pt: (n, links) => `${n} ${n === 1 ? 'nota desenhada' : 'notas desenhadas'}${links ? `, com ${links} ${links === 1 ? 'conexão' : 'conexões'}` : ''}`,
}

// the same beside a board, where the notes are in another language: beside which board, and what the person can do next
const BESIDE = {
  de: { near: (board) => `Neben deinem Board „${board}“.`, next: 'Sag mir, was ich ändern soll, oder verschiebe sie selbst.' },
  es: { near: (board) => `Junto a tu tablero “${board}”.`, next: 'Dime qué cambiar o muévelas tú.' },
  fr: { near: (board) => `À côté de votre tableau « ${board} ».`, next: 'Dites-moi ce qu’il faut changer, ou déplacez-les vous-même.' },
  pt: { near: (board) => `Ao lado do seu quadro “${board}”.`, next: 'Diga o que mudar ou mova você mesmo.' },
}

// A note's words as its name: its first line, and no more of that than a line of the talk holds, cut between words.
const NAME_MAX = 60
function noteName(text) {
  const line = String(text ?? '').split('\n').map((part) => part.replace(/\s+/g, ' ').trim()).find(Boolean) ?? ''
  if (line.length <= NAME_MAX) return line
  const cut = line.slice(0, NAME_MAX), at = cut.lastIndexOf(' ')
  return `${(at > NAME_MAX / 2 ? cut.slice(0, at) : cut).replace(/[\s,;:–—-]+$/, '')}…`
}

function drawingReply(draft, labels) {
  // an infographic is named by its title, never listed note by note (its notes are its sections' words)
  const title = infographicTitle(draft)
  if (draft.relaid) return `Laid out "${draft.relaid}" again.`
  if (draft.picker) return stop(title ? `Drew an infographic: ${title}` : 'Drew the infographic on the slate')
  const links = draft.links ?? 0
  // nothing named to list (notes without words): how many notes, never an empty "Drew ."
  const notes = draft.stands ?? (Array.isArray(draft.canvas?.nodes) ? draft.canvas.nodes.length : 0)
  // (stands: how many of them are on the page, ui/components/useLanded.jsx asItStands)
  const many = draft.stands ?? labels.length
  const other = labels.length > LISTED ? DREW[replyLanguage(labels.join(' '))] : null
  if (other) return stop(other(many, links))
  const drew = labels.length > LISTED ? `${many} ${plural(many, 'note')}` : labels.length ? (links ? labels.map(noteName).join(' → ') : listWords(labels.map(noteName))) : notes ? `${notes} ${plural(notes, 'note')}` : 'it on the slate'
  return stop(`Drew ${drew}${links ? `, with ${links} ${plural(links, 'connection')}` : ''}`)
}

/**
 * What is said of notes, a drawing or a route put beside a board: how much was made, and what it is called. A few short notes are
 * named; more are counted, with the first one's words (a drawing's title stands there). Every note's whole text is on the slate.
 * board: the title of the board made in the same go, which the view may not show: said, so nobody takes it for a leftover.
 */
export function besideReply(draft, { board = '' } = {}) {
  const names = (draft.labels ?? []).map(noteName).filter(Boolean), count = draft.stands ?? ((draft.labels ?? []).length || (draft.canvas?.nodes?.length ?? 0))
  const language = draft.drawing || draft.mode === 'play' || !names.length ? 'en' : replyLanguage([draft.tell, ...(draft.labels ?? [])].join(' ')), own = BESIDE[language]
  // (it ends as what the agent says of its own drawing does: by that the talk knows it is done, talk-sent.mjs isDone)
  if (own) return [`${DREW[language](count, 0)} · ${stop(names.slice(0, count > LISTED ? 1 : LISTED).join(', '))}`, board && own.near(noteName(board)), count > LISTED && own.next, ON_THE_SLATE[language]].filter(Boolean).join(' ')
  const what = draft.drawing ? (draft.drawing.change ? 'Changed the drawing' : 'Added a drawing') : draft.mode === 'play' ? 'Added a playable route' : count === 1 ? 'Added a note' : count ? `Added ${count} notes` : 'It is on your slate'
  const near = board ? `It stands beside your board “${noteName(board)}”.` : ''
  if (!names.length) return [stop(what), near].filter(Boolean).join(' ')
  if (count <= LISTED) return near ? `${what} · ${stop(names.join(', '))} ${near}` : `${what} · ${names.join(', ')}`
  return [`${what} · ${stop(names[0])}`, near, 'Tell me what to change, or move any of them yourself.'].filter(Boolean).join(' ')
}

/**
 * The reply kept in the conversation for a preview that was kept. `addSay` is the library entry's
 * own add message ("Add a retro"), when the catalogue is to hand: it names the board as people say it.
 */
export function keptReply(draft, more = {}) {
  // (a question about a number on the page is not over with Keep)
  const said = keptSaid(draft, more), held = heldLine(draft.tell)
  return held && !said.includes(held) ? `${said} ${held}` : said
}
function keptSaid(draft, { addSay = null } = {}) {
  if (draft.format === 'design') return `Added the ${draft.title || 'design'}. Every word and shape on it can be changed.`
  // a change of what was there is said by what changed (what-changed.mjs), never as if notes had been drawn
  if (draft.what?.length && !draft.repaints && !draft.said && !draft.canvas?.nodes?.length && (!draft.drawing || draft.drawing.change)) return `Done. ${draft.what.join(' ')}${draft.tell ? ` ${stop(draft.tell)}` : ''}`
  // (what the agent said of it while it waited, server/exec/tell.mjs: the talk keeps that)
  if (draft.tell && !draft.canvas?.workshop && !draft.repaints && !draft.drawing) return `${stop(draft.tell)} ${ON_THE_SLATE[replyLanguage(draft.tell)]}`
  const labels = draft.labels ?? []
  if (draft.repaints) return stop(`Gave ${draft.repaints} ${plural(draft.repaints, 'drawing')} the design’s colors${labels.length ? `: ${labels.length > LISTED ? `${labels.slice(0, LISTED).join(', ')} and ${labels.length - LISTED} more` : listWords(labels)}` : ''}`)
  if (draft.drawing) return stop(draft.drawing.change ? `Changed the drawing: ${plainTitle(labels[0])}` : `Added a drawing: ${plainTitle(labels[0])}`)
  if (draft.component) return componentReply(draft, labels, addSay)
  if (draft.said) return asSentence(draft.said)
  if (draft.format === 'lanes') return workshopReply(draft, labels)
  if (draft.mode === 'play') return stop(`Added a playable route${route(labels)}`)
  return drawingReply(draft, labels)
}

/** What a person reads when Slatebox's own server failed; the error itself is in the log. */
export const SERVER_FAILED_WORDS = 'Something went wrong on our side, so your slate is as it was. Try again in a moment.'

// Words that say what to do next themselves.
const SAYS_NEXT = /\b(try again|say it another way|say more|ask again|ask for|by your administrator|choose another|until tomorrow|look at your slate|look in my slates|reload the slate)\b/i

const MADE = /^It (is on your slate|was made), though/
// After many failures in a row (server/metering/unmade-limit.mjs pausedFor): a whole answer already.
const WAITS = /^Slatebox couldn't make (?:this one|your last pictures)\./
/** Words about a save whose answer was lost (server/infographics/budget.mjs failedWords): only the slate can say, so nothing else is said of it. */
export const ANSWER_LOST = /\bthe answer to saving it was lost\b/i

// What a drawing request that brought no change says (canvasConversation.preview): why, and what to
// try, never a bare "try again". reason: out (no answer came, through a fault of ours), no_change (its program changed nothing here), failed (with
// the server's words), else no_answer. A failure of the program itself (program: "not a function", its time, its
// memory) is never shown: the person reads that nothing was changed and what to do; the error is in the server's log.
// A plan the agent drafted that still broke the canvas's rules after its repairs (`problems`, grouped by
// exec-chat) is said in one plain sentence with what to try, never as the checker's list of operations.
// `builder`: the slate is building a smart component, whose first turn offers shapes to start from.
// What it cost comes last (error.nothingCharged, server/metering/context.mjs), unless the words say so already, or say that it may
// be on the slate all the same: then only the slate can tell.
export function chatUnavailableWords(error, options) {
  const words = whyNoChange(error, options), free = error?.nothingCharged
  return typeof free === 'string' && free && !SAYS_COST.test(words) && !ANSWER_LOST.test(words) && !ANSWER_LOST.test(error.message ?? '') ? `${words} ${free}` : words
}
const SAYS_COST = /\b(?:not charged|weren't charged|nothing was charged|didn't use any of)\b/i

function whyNoChange(error, { builder = false, design = null } = {}) {
  // no answer came, and the cause is ours (reason out, with the sentence as its message): said the same whatever was asked for
  if (error?.reason === 'out') return SAYS_OUT.test(error.message ?? '') ? error.message : agentOutWords()
  if (error?.reason === 'slow') return `${design ? `The ${design}` : 'That'} took longer than I wait for, so I stopped. Your words are still here: try again, or ask for a little less at once.`
  // a flyer, a menu, a card: what happened and what to do, with nothing about programs, plans or models
  if (design) return `I couldn't finish the ${design} this time. Your words are still here: try again, or tell me in one line what it must say.`
  if (error?.reason === 'placeholder') return 'I came up with only placeholder notes for that, so nothing was added. Tell me what the notes should say, for example "web app, API, database, queue and workers".'
  if (error?.reason === 'no_change') return 'I found nothing to change on this slate for that. Say what to add or change, for example "add three notes about the launch".'
  if (error?.reason === 'failed' && planRefusal(error)) {
    const next = builder ? 'Try saying it more simply, or start from one of the shapes.' : 'Try saying it more simply, for example "add five notes about the launch", or ask for fewer notes at once.'
    return `I couldn't fit that onto the canvas: my draft ${draftProblem(error)}, and trying again didn't help. ${next}`
  }
  // our own server failed (server: a 500): not the agent's doing, and nothing the person said
  if (error?.reason === 'failed' && error.server && !ANSWER_LOST.test(error.message ?? '')) return SERVER_FAILED_WORDS
  if (error?.reason === 'failed' && (error.program || programWords(error.message)))
    return `I made a mistake while drafting that change and couldn't fix it, so your slate is as it was. ${builder ? 'Try again, or start from one of the shapes.' : 'Try again, or ask for one thing at a time.'}`
  if (error?.reason === 'failed' && error.message) {
    const said = String(error.message).replace(/[.\s]+$/, '')
    // it is there: only the answer to saving it was lost (server/infographics/budget.mjs failedWords)
    if (MADE.test(said) || WAITS.test(said) || SAYS_OUT.test(said)) return `${said}.`
    // words that say what to do next are left to it: "wait until tomorrow" and "try saying it another way" are not both true
    return `I couldn't make that change: ${said}.${SAYS_NEXT.test(said) ? '' : ' Try saying it another way.'}`
  }
  return 'I couldn\'t turn that into a change on this slate. Try saying it another way. If it needs something from outside Slatebox, such as commits, issues or docs, ask an invited agent with @ and its name.'
}

// A JavaScript engine's own words, whichever way they arrive ("not a function", "x is not defined", "TypeError: ...").
export const programWords = (message) => /\bnot a function\b|\bis not defined\b|\bis not iterable\b|\bcannot (?:read|set|convert|access)\b.*\b(?:propert|undefined|null|object|before)|\bunexpected (?:token|end of|identifier|string|number)\b|\bnot an object\b|^(?:Type|Reference|Syntax|Range|Eval|URI|Internal)Error\b/i.test(String(message ?? ''))

// Whether a failure is a refused plan: its code, its grouped problems, or a message in the checker's words.
const planRefusal = (error) => error?.code === 'invalid_operation_plan' || (Array.isArray(error?.problems) && error.problems.length > 0) || /\bOperation \d+ /.test(String(error?.message ?? ''))

// What was wrong with the draft, in a person's words: the most common problem, counted ("left out how many
// notes to add in 23 places"), or a general phrase when the problems are of many kinds.
function draftProblem(error) {
  const groups = Array.isArray(error?.problems) ? error.problems : []
  const places = (group) => Math.max(1, group.operations?.length || 0)
  const top = [...groups].sort((a, b) => places(b) - places(a))[0]
  if (!top) return 'didn\'t follow the canvas\'s rules'
  const n = places(top)
  const where = n === 1 ? 'in one place' : `in ${n} places`
  if (/^count must be/.test(top.problem)) return `left out how many notes to add ${where}`
  if (/unknown field/.test(top.problem)) return `used a setting the canvas doesn't have ${where}`
  if (/shape must be/.test(top.problem)) return `used a shape the canvas doesn't have ${where}`
  if (/not in the slate/.test(top.problem)) return `pointed at notes that aren't on the slate ${where}`
  return 'didn\'t follow the canvas\'s rules'
}

// What Ask Slatebox says while a design is made in steps (server/design), by the step it is at. `shown`: a whole one is on
// the canvas already, and may be kept at any moment.
const DESIGN_STEPS = { idea: 'Finding an idea…', draw: 'Trying a few ideas…', look: 'Looking at them side by side…', finish: 'Finishing the best one…', repair: 'Looking once more…' }
export const designStepWords = (step, { shown = false } = {}) => `${DESIGN_STEPS[step] ?? 'Finishing…'}${shown ? ' You can keep this one now.' : ''}`

// (French has a space before its colon)
const NOT_ON_IT = {
  en: ['Not on it', 'from what you gave', 'Add it after you keep this, or ask again.'], es: ['No está en la página', 'de lo que me diste', 'Añádelo después de conservarla o pídelo otra vez.'], pt: ['Não está na página', 'do que você me deu', 'Adicione depois de guardá-la ou peça de novo.'],
  fr: ['Ne figure pas sur la page ', 'parmi ce que vous avez donné ', 'Ajoutez-le après l’avoir gardée ou redemandez.'], de: ['Nicht auf der Seite', 'von dem, was du geschrieben hast', 'Füge es nach dem Behalten hinzu oder frag noch einmal.'],
}
/** What of theirs is not on a design, in the language they asked in: "Not on it: Dana Reyes; No dogs allowed." */
export const notOnIt = (left, lang = 'en') => `${(NOT_ON_IT[lang] ?? NOT_ON_IT.en)[0]}: ${left.join('; ')}.`

const NOT_YET = {
  en: (what) => `Not made yet: ${what}. Ask for it after this.`, es: (what) => `Aún no está hecho: ${what}. Pídelo después de esto.`, pt: (what) => `Ainda não foi feito: ${what}. Peça depois disto.`,
  fr: (what) => `Pas encore fait : ${what}. Demandez-le ensuite.`, de: (what) => `Noch nicht gemacht: ${what}. Frag danach, wenn das hier fertig ist.`,
}
const AND_THE = { en: 'and', es: 'y', pt: 'e', fr: 'et', de: 'und' }
/** What they asked for beside a design (make/pair.mjs askedOf), one thing or a list, where only the design is made, in their own words and language; '' for nothing. */
export function notMadeYet(part, lang = 'en') {
  const its = NOT_YET[lang] ? lang : 'en'
  const all = [part].flat().map((one) => String(one ?? '').trim().replace(/[.!?]+$/, '')).filter(Boolean).map((one) => one.charAt(0).toLowerCase() + one.slice(1)).map((one) => (its === 'de' ? one.replace(/^eine?n?\s+/i, '') : one))
  return all.length ? NOT_YET[its](all.length > 1 ? `${all.slice(0, -1).join(', ')} ${AND_THE[its]} ${all.at(-1)}` : all[0]) : ''
}

const COMES = {
  en: ['Next, once one is on your slate', 'Next'], es: ['Después, cuando una esté en tu slate', 'Ahora'], pt: ['Depois, quando uma estiver no seu slate', 'Agora'],
  fr: ['Ensuite, dès que l’une est sur votre slate ', 'Maintenant '], de: ['Danach, sobald eine auf deinem Slate ist', 'Jetzt'],
}
/** The same where it is made by itself as soon as the design is on their slate; now: it is there, and this is made next. */
export function comesNext(part, lang = 'en', { now = false } = {}) {
  const one = String(part ?? '').trim().replace(/[.!?]+$/, '')
  return one ? `${(COMES[lang] ?? COMES.en)[now ? 1 : 0]}: ${one.charAt(0).toLowerCase() + one.slice(1)}.` : ''
}

/** What the person is told about a design's words: the line written for them, and what of theirs is not on it. landed: it is on the slate, no Keep is ahead. */
export const designWordNotes = ({ ours = null, left = [], lang = 'en', say = '' } = {}, { landed = false } = {}) => {
  const [missing, given, add] = NOT_ON_IT[lang] ?? NOT_ON_IT.en
  return [
    ...(ours ? [`I wrote one line for you: “${ours}”`] : []),
    ...(left?.length ? [landed ? notOnIt(left, lang) : `${missing.trim()}, ${given}: ${left.join('; ')}. ${add}`] : []),
    // (what was put right in their words: "I wrote mom's and January.")
    ...(say ? [say] : []),
  ]
}

/** Kept a second time while the first Keep is still saving. */
export const DESIGN_LANDING = 'That design is being put on the slate now. Give it a moment.'

// (server/design/steps.mjs: no answer came, the time was up, or the run itself broke)
const OUT_OF_OURS = ['out', 'time', 'failed']

/** What it says when none was made: they stopped it, it asks for what is missing, or it did not come out. */
export function designEndWords({ state, reason, question, label = 'design' } = {}) {
  if (state === 'question' && question) return question
  if (reason === 'stopped') return 'Stopped. Nothing was added.'
  return chatUnavailableWords(OUT_OF_OURS.includes(reason) ? { reason: 'out' } : null, { design: label })
}

/**
 * What Ask Slatebox says while the next drawing or board waits for the draft burst to free up (canvasConversation.preview
 * refuses with retryAfterMs): a moment, counted down in seconds, never a dead "please wait a minute".
 */
export function draftWaitWords(ms) {
  const s = Math.max(1, Math.ceil((Number(ms) || 0) / 1000))
  return `One moment: I can start the next one in ${s} ${plural(s, 'second')}.`
}

// How many times in a row the conversation waits out the draft burst and asks again by itself before it stops and
// offers Try again (another tab or device of the same person taking each freed slot never loops it forever).
export const DRAFT_WAIT_TRIES = 3

// A drawing that was waiting for the burst to free up, given way to a newer request (it is not sent by itself then).
export const DRAFT_WAIT_GAVE_WAY = 'I didn\'t start this one: your newer request went first. Try again when you want it.'

/**
 * When the words of a wait change while a preview is drafted (canvasConversation.preview): an agent drawing takes
 * 15 to 60 s on the models Cloud runs (launch walk 2026-12-07: a URL shortener's architecture took 28 s, then 65 s), an
 * infographic about two minutes (PROD 2027-01-02: 78 and 138 s), and one line that never changes for a minute reads as stuck.
 * Only past the last step is it longer than usual: a drawing is given three minutes (exec-chat.mjs DRAFT_MOST_MS), an
 * infographic a time of its own.
 */
export const PREVIEW_WAIT_STEPS = Object.freeze([8000, 25000, 50000, 150000])
const LONGER = 'This is taking longer than usual, and I\'m still on it. Press Stop if you don\'t want to wait.'
const last = (ms) => (Number(ms) || 0) >= PREVIEW_WAIT_STEPS[3]

/** The same while the agent draws a picture asked for in words (drawings.mjs drawingAsk). */
export const drawingWaitWords = (ms) => (last(ms) ? LONGER : (Number(ms) || 0) < PREVIEW_WAIT_STEPS[2] ? 'Drawing it. This can take up to a minute.' : 'Still drawing. A detailed one takes longer. Press Stop if you don\'t want to wait.')

/** Beside Keep while another take of a drawing, or a change to it, is being made: Keep waits for it. */
export const REDRAWING_WORDS = 'Drawing the next one. Keep the one you want when it is done.'

/** The same while the agent chooses between notes and a picture, and makes the one it chose (drawings.mjs drawingRead 'unsure'). */
export const eitherWaitWords = (ms) => (last(ms) ? LONGER : (Number(ms) || 0) < PREVIEW_WAIT_STEPS[0] ? 'Working on it…' : (Number(ms) || 0) < PREVIEW_WAIT_STEPS[2] ? 'Putting it together. This can take a minute or two.' : 'Still at it. A big one can take up to three minutes.')

/** What Ask Slatebox says after ms of drafting a preview: what is happening, then that a big drawing takes longer. */
export function previewWaitWords(ms) {
  const waited = Number(ms) || 0
  if (waited < PREVIEW_WAIT_STEPS[0]) return 'Working on it…'
  if (waited < PREVIEW_WAIT_STEPS[1]) return 'Putting it together. You can write the next thing meanwhile.'
  if (waited < PREVIEW_WAIT_STEPS[2]) return 'Still at it. A bigger one can take a minute or two.'
  return last(waited) ? LONGER : 'Still at it. A big one can take up to three minutes.'
}

// The steps an infographic goes through, as the server says them (canvasConversation.making), and how long one takes (19 to 35
// seconds, measured 2027-01-02), in the language it was asked for in.
const INFOGRAPHIC_WAIT = {
  en: { read: 'Reading what you gave me…', facts: 'Finding the facts…', plan: 'Planning the page…', draw: 'Drawing it…', any: 'Making your infographic.', soon: 'Usually under a minute.', more: 'This one takes a little longer.', last: LONGER },
  es: { read: 'Leo lo que me diste…', facts: 'Busco los datos…', plan: 'Planifico la página…', draw: 'La dibujo…', any: 'Hago tu infografía.', soon: 'Suele tardar menos de un minuto.', more: 'Esta tarda un poco más.', last: 'Tarda más de lo normal y sigo en ello. Pulsa Stop si no quieres esperar.' },
  de: { read: 'Ich lese, was du mir gegeben hast…', facts: 'Ich suche die Fakten…', plan: 'Ich plane die Seite…', draw: 'Ich zeichne sie…', any: 'Ich mache deine Infografik.', soon: 'Meist dauert es keine Minute.', more: 'Diese dauert etwas länger.', last: 'Das dauert länger als sonst, ich bin noch dran. Drück Stop, wenn du nicht warten willst.' },
  fr: { read: 'Je lis ce que vous m’avez donné…', facts: 'Je cherche les faits…', plan: 'Je prépare la page…', draw: 'Je la dessine…', any: 'Je fais votre infographie.', soon: 'Moins d’une minute en général.', more: 'Celle-ci prend un peu plus de temps.', last: 'Cela prend plus de temps que d’habitude, et je continue. Appuyez sur Stop si vous ne voulez pas attendre.' },
  pt: { read: 'Lendo o que você me deu…', facts: 'Procurando os fatos…', plan: 'Planejando a página…', draw: 'Desenhando…', any: 'Fazendo seu infográfico.', soon: 'Costuma levar menos de um minuto.', more: 'Este leva um pouco mais.', last: 'Está demorando mais que o normal, e continuo nele. Aperte Stop se não quiser esperar.' },
}
/** The same while an infographic is made: the step it is at, when the server says it, and how long one takes. said: the words it was asked for in. */
export function infographicWaitWords(ms, step = null, said = '') {
  const words = INFOGRAPHIC_WAIT[replyLanguage(said)]
  return last(ms) ? words.last : `${(['read', 'facts', 'plan', 'draw'].includes(step) && words[step]) || words.any} ${(Number(ms) || 0) < PREVIEW_WAIT_STEPS[2] ? words.soon : words.more}`
}

/** While what was made goes on the slate (busy 'keeping'): the words its turn last waited with, { turn, words }, so they stay until its reply stands. */
export const landingWaitWords = (last, { turn, busy }) => (busy === 'keeping' && last?.turn === turn ? last.words : null)
