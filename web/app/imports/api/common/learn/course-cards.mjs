// The two cards of a course that say where the learner stands (owner 2026-12-25: "this end is confusing ... i don't know
// if i 'earned' the badge", "i need more guidance ... on the things I got wrong"). Pure: the player draws them
// (ui/components/learn/CourseCards.jsx), the tests read them.
//
//   endCard     the end of the course or of the quick run. In this order: did I earn the badge, what is left (each with
//               its button and about how long it takes), is it kept. Progress is counted in steps, never in percent: a
//               percent beside a pass mark of 80% read as a grade
//   checkCard   a badge check between two attempts: the stops to look at again, there and back, then the next attempt;
//               after a pass, every question with its answer and its reason
//   askedBoard  a badge check's board as this attempt asks it (learn.checkCard boards)
//
// UI copy: short, kind, plain; US spelling; "agent" not "AI".
import { agentWords, retryClock, seeded } from './assessment.mjs'
import { stepsWords } from './course-finish.mjs'

const list = (value) => (Array.isArray(value) ? value : [])
const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
const whole = (value) => Math.max(0, Math.floor(Number(value) || 0))

const dayOf = (at, locale = 'en-US') => new Date(at).toLocaleDateString(locale, { month: 'short', day: 'numeric', year: 'numeric' })

/** The most rows "What is left" shows before "and 3 more". */
export const LEFT_ROWS = 4

export const CARD_WORDS = Object.freeze({
  notYet: 'Badge: not yet',
  didAll: 'You did all of it',
  earned: 'You earned the badge',
  left: 'What is left',
  goOn: 'Go on now',
  later: 'Save for later',
  close: 'Close for now',
  account: 'Create a free account',
  saved: 'Saved. Go on any time from My courses.',
  oldQuestion: 'The question for this attempt could not be shown. Check your connection, then open the course again.',
  unsaved: 'This last step is not saved yet. Check your connection, then open the course again.',
  savedGuest: 'Saved in this browser only. Make a free account and it comes with you.',
  kept: 'It is on your profile and in My courses.',
  badge: 'See my badge',
  share: 'Share',
  shareCourse: 'Share this course',
  rate: 'Rate this course',
  back: 'Back',
  reopen: 'See where you stand',
  myCourses: 'See My courses',
  team: 'Run it with your team',
  teamMeta: 'You get a copy to share, and it counts for everyone who takes part.',
  teamGuest: 'You need a free account to share it.',
  notPassed: 'Not passed yet',
  byAgent: 'Your own try is open',
  passed: 'Passed',
  again: 'Look at these again',
  againOne: 'Look at this again',
  againAll: 'Look at the lessons for this check again',
  stopMeta: 'About 2 min, with one short question',
  stopMetaPlain: 'About 2 min',
  take: 'Take me there',
  lookAgain: 'Look again',
  done: 'Done',
  why: 'We don’t say which answers were wrong until you pass. That keeps the badge worth having. Then you see every answer and why.',
  checkLater: 'Do this check later',
  onward: 'Go on with the course',
  whyOwn: 'The badge stands for what you know, so it counts only answers you gave yourself. You see every answer, and why, once you pass.',
  answers: 'Every answer, and why',
  reopenLine: 'You can open this again from this stop.',
  next: 'Go on',
})

// ---- the end of the course ----------------------------------------------------------------------------------------------

const GO = Object.freeze({ check: 'Go to the check', read: 'Go to the lesson', present: 'Go to the overview' })
const minutesWords = (n) => (whole(n) ? `about ${whole(n)} min` : '')

/** How many questions the badge check of path step `stepId` asks, read off the course's own tour. */
export function questionsOf(stepId, { tour, script } = {}) {
  const own = list(script?.steps).filter((s) => s?.kind === 'eraCheck' && s.pathStepId === stepId)
  const stops = list(tour?.steps).filter((s) => own.some((o) => s?.id === o.id || String(s?.id || '').startsWith(`${o.id}~q`))).length
  return stops > 1 ? stops : own.reduce((n, o) => Math.max(n, list(o.questions).length), stops)
}

function leftRow(step, { tour, script, assessments, guest, now }) {
  const view = assessments?.[step.stepId] || null
  if (step.kind === 'exercise') {
    const people = Math.max(2, whole(step.exercise?.minPeople) || 2)
    return { stepId: step.stepId, kind: 'exercise', title: step.title, meta: [`Takes ${people} or more people.`, CARD_WORDS.teamMeta, guest && CARD_WORDS.teamGuest].filter(Boolean).join(' '), go: CARD_WORDS.team, waits: false }
  }
  if (step.kind !== 'check') return { stepId: step.stepId, kind: step.kind, title: step.title, meta: minutesWords(step.minutes).replace(/^a/, 'A'), go: GO[step.kind] || GO.read, waits: false }
  const asks = questionsOf(step.stepId, { tour, script })
  const waits = Boolean(view?.locked && Date.parse(view.retryAt) > now)
  const tries = waits ? `The next attempt opens ${dayClock(view.retryAt, now)}.` : view?.used && !view.locked ? `${count(whole(view.left), 'attempt')} left.` : ''
  const long = asks ? `${count(asks, 'question')}, ${minutesWords(asks)}` : ''
  return { stepId: step.stepId, kind: 'check', title: step.title, meta: [long, tries].filter(Boolean).join('. '), go: GO.check, waits }
}

/**
 * `read()` until it gives something, a few times with longer waits between. → what it gave, or null when it never did or
 * nobody is there any more (`gone`). `late()` is told once: nothing came within `limit`, or every try failed. A read still
 * on its way then is not asked a second time: a call made while the page is offline neither fails nor answers, it is kept
 * and sent when the line is back, and its answer is taken then.
 */
export async function untilRead(read, { late = () => {}, limit = 8000, waits = [2000, 6000, 15000], gone = () => false, pause = (ms) => new Promise((done) => setTimeout(done, ms)) } = {}) {
  let open = true
  const end = (got) => { open = false; return got }
  const tell = () => { if (open && !gone()) { open = false; late() } }
  pause(limit).then(tell)
  for (const wait of [0, ...waits]) {
    if (wait) await pause(wait)
    if (gone()) return end(null)
    const got = await read()
    if (got) return end(got)
  }
  tell()
  return null
}

/**
 * The end card. `path` the course's path, `progress` the server's, `quick` the quick run, `guest` nobody's account yet.
 * → { state: 'earned' | 'account' | 'waiting' | 'left', earned, headline, line, steps: { done, of, words } | null, left:
 *     [{ stepId, kind, title, meta, go, first }], more, done: [title], saved, badge: { verifyUrl, linkedInUrl, issuer } | null }
 */
export function endCard({ progress, path = [], tour = null, script = null, assessments = null, quick = false, guest = false, unsaved = false, passMark = 80, now = Date.now() } = {}) {
  if (!progress) return null
  const doneIds = new Set(list(progress.steps).filter((s) => s?.done).map((s) => s.stepId))
  const needed = list(path).filter((s) => s?.stepId && s.required !== false)
  const of = whole(progress.required) || needed.length
  const done = progress.complete ? of : Math.min(of, whole(progress.done))
  const card = {
    earned: false, steps: of ? { done, of, words: `${done} of ${count(of, 'step')} done` } : null, left: [], more: 0,
    done: needed.filter((s) => progress.complete || doneIds.has(s.stepId)).map((s) => s.title), saved: unsaved ? CARD_WORDS.unsaved : guest ? CARD_WORDS.savedGuest : CARD_WORDS.saved, badge: null,
  }
  const cert = progress.credential
  if (progress.complete && typeof cert?.verifyUrl === 'string' && /^https?:\/\//.test(cert.verifyUrl)) {
    const checks = needed.filter((s) => s.kind === 'check').length
    const team = needed.some((s) => s.kind === 'exercise')
    const how = checks ? `Every check passed at ${passMark}% or more${team ? ', and you took part with your team' : ''}.` : 'You did every step.'
    const until = cert.expiresAt ? ` Good until ${dayOf(cert.expiresAt)}.` : ''
    return { ...card, state: 'earned', earned: true, headline: CARD_WORDS.earned, line: how + until, saved: CARD_WORDS.kept, badge: { verifyUrl: cert.verifyUrl, linkedInUrl: cert.linkedInUrl || null, issuer: String(cert.issuer || 'Slatebox') } }
  }
  if (progress.complete && guest) return { ...card, state: 'account', headline: CARD_WORDS.didAll, line: 'One thing is left: a badge needs a name on it. Make a free account and it is yours right away.' }
  if (progress.complete) {
    const held = typeof progress.certificateHeld?.message === 'string' ? progress.certificateHeld.message.trim().slice(0, 400) : ''
    return { ...card, state: 'waiting', headline: CARD_WORDS.didAll, line: held || 'Your badge is being made. It shows in My courses in a moment.' }
  }
  const open = needed.filter((s) => !doneIds.has(s.stepId))
  const alone = open.filter((s) => s.kind !== 'exercise')
  // what can be done now comes first: a check in its wait, or one that takes a team, never holds the first button alone
  const rows = open.map((step) => leftRow(step, { tour, script, assessments, guest, now }))
  const at = Math.max(0, rows.findIndex((r) => !r.waits && (r.kind !== 'exercise' || !alone.length)))
  const ordered = [rows[at], ...rows.filter((_, i) => i !== at)].filter(Boolean)
  const teamLeft = open.length > 0 && !alone.length
  const n = open.length
  const steps = `${count(n, 'step')} ${n === 1 ? 'is' : 'are'} left`
  const teamSaid = `${n === 1 ? 'One step is left, and it takes a team.' : `${n} steps are left, and they take a team.`}`
  // the quick run's end reached with no step done yet says that, never that something counted
  const ran = done ? 'You finished the quick run, and all of it counts.' : 'This is the end of the quick run. Its answers are kept.'
  const line = teamLeft ? `${quick ? ran : 'You have done all you can do alone.'} ${teamSaid}`
    : quick ? `${ran} The badge needs the full course: ${steps}.` : `${steps}.`
  const shown = ordered.length > LEFT_ROWS + 1 ? ordered.slice(0, LEFT_ROWS) : ordered
  return {
    ...card, state: 'left', headline: CARD_WORDS.notYet, line, teamLeft,
    left: shown.map((r, i) => ({ ...r, first: i === 0 && !r.waits, ...(i === 0 && !r.waits && r.kind !== 'exercise' && { go: CARD_WORDS.goOn }) })), more: ordered.length - shown.length,
  }
}

// ---- a badge check between two attempts ----------------------------------------------------------------------------------

/** When something opens, for the learner's own clock: "today at 3:10 PM", "tomorrow, Dec 26, at 3:10 PM", "Dec 27 at 3:10 PM". */
export function dayClock(at, now = Date.now(), locale = 'en-US') {
  const when = new Date(at)
  if (Number.isNaN(when.getTime())) return retryClock(at) || 'later'
  const clock = when.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' })
  const day = when.toLocaleDateString(locale, { month: 'short', day: 'numeric' })
  const days = Math.round((new Date(when).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / 86_400_000)
  return days === 0 ? `today at ${clock}` : days === 1 ? `tomorrow, ${day}, at ${clock}` : `${day} at ${clock}`
}

/**
 * The card of a badge check, from learn.checkCard's answer. `progress` the course's, for the pass.
 * → a pass:  { kind: 'passed', headline, line, answers: [{ key, question, right: [..], yours: [..] | null, note, reason }], earned }
 *   an agent's answers reached the pass mark: { kind: 'review' } too, with no stops, and the person's own attempt open
 *   else:    { kind: 'review', headline, line, heading, rows: [{ stopId, title, meta, done, ask, first }], why, wait, start: { label, open } | null, exit }
 *   or null: nothing to say (no attempt graded yet)
 */
export function checkCard(card, { progress = null, now = Date.now() } = {}) {
  const view = card?.assessment
  if (!view || !card.last) return null
  const { last } = card
  if (card.state === 'passed') {
    const done = progress?.complete ? '' : stepsWords(progress)
    const earned = Boolean(progress?.complete && progress.credential?.verifyUrl)
    return {
      kind: 'passed', headline: CARD_WORDS.passed, earned,
      line: [`You got ${last.percent}%.`, earned ? 'That was the last step: the badge is yours.' : 'This check counts toward your badge.', done && `${done} done.`].filter(Boolean).join(' '),
      answers: list(card.answers).map((a, i) => ({ key: `${a.componentId || ''}:${a.question ?? i}:${i}`, question: a.prompt, right: list(a.right), yours: list(a.yours).length ? list(a.yours) : null, note: missedWords(a), reason: a.reason || '' })),
    }
  }
  const agent = view.agent || null
  const stops = agent ? [] : list(card.review?.stops)
  const left = card.review?.optional ? 0 : stops.filter((s) => !s.done).length
  // (its number counts every attempt so far: after the wait the count of three starts again, the numbers go on)
  const attempt = Math.max(1, whole(view.attempt) || whole(view.used) + 1)
  const locked = Boolean(view.locked && Date.parse(view.retryAt) > now)
  const used = whole(view.of) || 3
  const tries = view.locked ? `You have used your ${used} attempts.` : `You have ${count(whole(view.left), 'attempt')} left.`
  const todo = left === stops.length && left > 1 ? (left === 2 ? 'both' : `all ${left}`) : left === 1 ? (stops.length === 1 ? 'it' : 'the one that is left') : `the ${left} that are left`
  const wait = locked ? `Attempt ${attempt} opens ${dayClock(view.retryAt, now)}${left ? `, once you have done ${todo}` : ''}.`
    : left ? `Attempt ${attempt} opens when you have done ${todo}.`
      : `Attempt ${attempt} is ready. ${list(card.boards).some((b) => b.form) ? 'Some of its questions are new.' : list(card.boards).some((b) => b.order) ? 'Its answers are in a new order.' : ''}`.trim()
  const first = stops.findIndex((s) => !s.done)
  return {
    kind: 'review', headline: agent ? CARD_WORDS.byAgent : CARD_WORDS.notPassed,
    line: agent ? `${agentWords(agent)} ${tries}` : `${last.byAgent ? 'An agent answered this check: ' : 'You got '}${last.percent}%. The pass mark is ${view.passMark}%. ${tries}`,
    heading: stops.length > 1 ? (card.review.all ? CARD_WORDS.againAll : CARD_WORDS.again) : CARD_WORDS.againOne,
    rows: stops.map((s, i) => ({ stopId: s.stopId, title: s.title, done: Boolean(s.done), ask: s.ask || null, meta: s.done ? CARD_WORDS.done : s.ask ? CARD_WORDS.stopMeta : CARD_WORDS.stopMetaPlain, first: i === first && left > 0 })),
    left, optional: Boolean(card.review?.optional), why: agent ? CARD_WORDS.whyOwn : CARD_WORDS.why, wait, start: locked ? null : { label: `Start attempt ${attempt}`, open: left === 0 }, exit: locked ? CARD_WORDS.onward : CARD_WORDS.checkLater,
  }
}

/** Which attempts a question was missed in, in words; '' for one right every time. `earlier`: the pass did not ask it. */
export function missedWords({ missedIn = [], yours = null, earlier = false } = {}) {
  const at = list(missedIn)
  const now = earlier ? '' : list(yours).length ? 'Not fully right this time.' : at.length ? 'Right this time.' : ''
  return [now, at.length && `Missed in ${at.length > 1 ? `attempts ${at.slice(0, -1).join(', ')} and ${at.at(-1)}` : `attempt ${at[0]}`}.`].filter(Boolean).join(' ')
}

/** What is said of a stop to look at again: at the stop, and in its short practice. */
export const PRACTICE_CARD = Object.freeze({
  at: 'Looking again', then: 'Then one short question.', plain: 'Then go back to the check.', ask: 'I’m ready for the question', back: 'Back to the check', seen: 'I looked at it',
  see: 'See the stop again', check: 'Check and go back', quiet: 'Practice. It is not scored.', none: 'Pick one first.', wrong: 'That one is from another stop. Look at this one and pick again.',
  right: (title) => `Right. ${title} is done.`, looked: (title) => `${title} is done.`, failed: 'That did not go through. Try again.',
})

// ---- the board an attempt asks -------------------------------------------------------------------------------------------

/**
 * A board whose answers stand in the order this attempt shows them (order: { [qid]: [laneId] }); the ids stay, so the
 * grade does not change. Questions that share their answers move together (the first one's order).
 */
export function inOrder(model, order) {
  const stages = list(model?.quiz?.questions)
  let lanes = list(model?.lanes)
  const moved = new Set()
  for (const stage of stages) {
    const next = order?.[stage.qid]
    if (!Array.isArray(next) || next.length !== stage.lanes.length || !next.every((id) => stage.lanes.includes(id)) || stage.lanes.some((id) => moved.has(id))) continue
    const byId = new Map(lanes.map((lane) => [lane.id, lane]))
    const queue = [...next]
    lanes = lanes.map((lane) => (stage.lanes.includes(lane.id) ? byId.get(queue.shift()) : lane))
    for (const id of next) moved.add(id)
  }
  if (!moved.size) return model
  const at = new Map(lanes.map((lane, i) => [lane.id, i]))
  const questions = stages.map((stage) => {
    if (!stage.lanes.some((id) => moved.has(id))) return stage
    const now = [...stage.lanes].sort((a, b) => at.get(a) - at.get(b))
    return { ...stage, lanes: now, ...(Array.isArray(stage.labels) && { labels: now.map((id) => stage.labels[stage.lanes.indexOf(id)]) }) }
  })
  return { ...model, lanes, quiz: { ...model.quiz, questions } }
}

/** The kinds whose choices may stand in any order (an order's places, a scale, and True and False keep theirs). */
export const FREE_CHOICES = new Set(['single', 'multi', 'match'])
/**
 * The order a first attempt at a badge check shows a question's choices in: { [qid]: [laneId] }, or null where they keep
 * their places. Authors often write the right one first, so the author's order would tell. `seed`: the learner's own.
 * The ids stay, so nothing about the grade changes; later attempts have the server's order (check-guide.mjs laneOrder).
 */
export function firstOrder(model, seed) {
  const rules = (model?.behaviour?.rules || []).filter((r) => r.kind === 'answer').flatMap((r) => r.questions || [])
  const free = (model?.quiz?.questions || []).filter((q) => q.lanes?.length > 1 && FREE_CHOICES.has(rules.find((r) => r.qid === q.qid)?.type))
  if (!free.length) return null
  return Object.fromEntries(free.map((q) => {
    const random = seeded(`${seed}:${q.qid}`)
    return [q.qid, q.lanes.map((id) => [random(), id]).sort((a, b) => a[0] - b[0]).map(([, id]) => id)]
  }))
}

/** The board of one place of a check as this attempt asks it: another question's own (form), its answers in the attempt's order. */
export const askedBoard = (model, asked) => (asked ? inOrder(asked.model || model, asked.order) : model)
