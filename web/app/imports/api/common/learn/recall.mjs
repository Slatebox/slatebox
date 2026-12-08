// Coming back to a course (Slatebox Learn, public courses): a quick recall a few days after, the finale's rating and the
// next course to take. Pure: no Meteor, no database, no clock of its own (the server passes now).
//
// A course IS a slate, and so is its recall: the recall plays the course's own check boards again, on the course's
// own slate, in learn mode under the course bar (recallTour picks those stops out of the course's tour). There is no
// separate quiz renderer, on the page or anywhere else.
//
//   recallDeck   a 3-question recall at +3 and +10 days, made from the learner's OWN check items: the check
//                questions of the course they answered, the ones they missed first. Shown under Continue learning
//                and on the course page. Never emailed.
//   recallTour   the stops a recall plays: those check stops of the course's tour, one after another
//   nextCourse   the finale's "Next course": same topic, 15 minutes or less, public and not hidden, not one the learner
//                has already started, the best rated first; none fits, the course's related courses in order, then
//                the topic's best course of any length.
//   starsOfPlacements  the finale's "Was this worth your time?" board: its chip's column, 1 to 5 (kept by courses.rate,
//                public courses u06: public-course-model.mjs readStars is the one reader of a rating).
import { questionChoices } from './course-script.mjs'

/** The days after the course a recall comes due, in order. */
export const RECALL_DAYS = Object.freeze([3, 10])
/** Questions in one recall. */
export const RECALL_SIZE = 3
/** "Next course" is a quick hit: this many minutes or less. */
export const NEXT_COURSE_MINUTES = 15
/** The finale's question, and the words of its rating board's columns, one per point. */
export const RATING_PROMPT = 'Was this worth your time?'
export const RATING_WORDS = Object.freeze(['Not really', 'A little', 'Somewhat', 'Yes', 'Very much'])

const DAY_MS = 24 * 60 * 60 * 1000
const time = (value) => {
  if (value === null || value === undefined || value === '') return null
  const t = value instanceof Date ? value.getTime() : typeof value === 'number' ? value : Date.parse(value)
  return Number.isFinite(t) ? t : null
}
const iso = (t) => new Date(t).toISOString()

// A small stable hash (FNV-1a), so the same learner gets the same questions every time they look.
function hash(value) {
  let h = 0x811c9dc5
  for (const ch of String(value)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 0x01000193) >>> 0 }
  return h
}

/**
 * The check items a learner may be asked again: each check step of the script they answered, in script order, with
 * how they did the first time. answers: by interaction id, { kind, correct, firstCorrect?, at } (a course slate's
 * check component row and an older row read the same).
 */
export function recallItems(script, answers = {}) {
  const out = []
  for (const step of script?.steps || []) {
    if (step?.kind !== 'check' || !step.interactionId || !step.question) continue
    const answer = answers[step.interactionId]
    if (!answer || (answer.kind && answer.kind !== 'check')) continue
    const first = answer.firstCorrect ?? answer.correct
    out.push({ step, missed: first === false, at: time(answer.at) })
  }
  return out
}

/** One question as the recall asks it: the check's prompt and choices and the stop it is on, never its answer. */
export const recallQuestion = (step) => ({
  stepId: step.id, stopId: step.id, interactionId: step.interactionId, prompt: step.question.prompt, type: step.question.type, choices: questionChoices(step.question),
})

// Up to RECALL_SIZE items: missed first, then the rest, each group in a stable order of its own for this learner.
function choose(items, seed, { prefer = [], avoid = new Set() } = {}) {
  const order = (list) => [...list].sort((a, b) => hash(seed + ':' + a.step.interactionId) - hash(seed + ':' + b.step.interactionId))
  const fresh = items.filter((item) => !avoid.has(item.step.interactionId))
  const picked = []
  const add = (list) => { for (const item of list) if (picked.length < RECALL_SIZE && !picked.includes(item)) picked.push(item) }
  add(order(items.filter((item) => prefer.includes(item.step.interactionId))))
  add(order(fresh.filter((item) => item.missed)))
  add(order(fresh.filter((item) => !item.missed)))
  add(order(items.filter((item) => item.missed)))
  add(order(items))
  // asked in the order the course asked them
  return picked.sort((a, b) => items.indexOf(a) - items.indexOf(b))
}

/**
 * The learner's recall for one course. → { anchorAt, rounds: [{ day, dueAt, state, questions, answered, score?, max?,
 * doneAt? }], due, nextAt } or null when there is nothing to recall (no check answered).
 *   anchorAt  when the clock starts: kept once a recall was begun (done.anchorAt), else the learner's last check answer
 *   state     'later' (not yet), 'due' (take it now: begun or not), 'done' (every question answered), or 'missed' (a
 *             later recall came due first: only the latest due recall is offered, never two at once)
 *   answered  the interaction ids already answered in this round (a recall is answered a board at a time)
 *   due       the round to take now, or null; nextAt: when the next one comes due (ISO), or null
 * done: what the learner took, { anchorAt?, [day]: { asked: [interactionId], results: { [interactionId]: correct },
 * doneAt? } }. The +10 recall asks what +3 did not (and anything +3 found missed), so the two cover more of the course.
 */
export function recallDeck({ script, answers = {}, done = {}, now, seed = '' } = {}) {
  const items = recallItems(script, answers)
  if (!items.length) return null
  const kept = done && typeof done === 'object' ? done : {}
  const last = Math.max(...items.map((item) => item.at ?? 0))
  const anchor = time(kept.anchorAt) ?? (last || null)
  if (!anchor) return null
  const at = time(now) ?? 0
  const rounds = []
  let asked = new Set()
  let missedBefore = []
  for (const day of RECALL_DAYS) {
    const took = kept[day] || kept[String(day)] || null
    const keptIds = Array.isArray(took?.asked) && took.asked.length ? took.asked : took?.results ? Object.keys(took.results) : null
    const chosen = keptIds
      ? items.filter((item) => keptIds.includes(item.step.interactionId))
      : choose(items, `${seed}:${day}`, { prefer: missedBefore, avoid: asked })
    const results = took?.results && typeof took.results === 'object' ? took.results : {}
    const dueAt = anchor + day * DAY_MS
    const finished = Boolean(took?.doneAt)
    const round = {
      day, dueAt: iso(dueAt), state: finished ? 'done' : at >= dueAt ? 'due' : 'later', questions: chosen.map((item) => recallQuestion(item.step)),
      answered: chosen.map((item) => item.step.interactionId).filter((id) => id in results),
    }
    if (finished) {
      const marks = Object.values(results)
      round.score = marks.filter((r) => r === true).length
      round.max = marks.length
      round.doneAt = time(took.doneAt) !== null ? iso(time(took.doneAt)) : null
    }
    if (Object.keys(results).length) missedBefore = Object.entries(results).filter(([, r]) => r !== true).map(([id]) => id)
    asked = new Set([...asked, ...chosen.map((item) => item.step.interactionId)])
    rounds.push(round)
  }
  // only the latest due recall is offered; one passed by is missed
  const dueRounds = rounds.filter((r) => r.state === 'due')
  for (const r of dueRounds.slice(0, -1)) r.state = 'missed'
  const due = dueRounds.at(-1) || null
  const upcoming = rounds.find((r) => r.state === 'later')
  return { anchorAt: iso(anchor), rounds, due, nextAt: upcoming ? upcoming.dueAt : null }
}

/**
 * The stops a recall plays, on the course's own slate (a course IS a slate): each question still to answer is its
 * check's stop from the course's tour, cut to one after another (the course's doors and frames are left out, so a stop
 * on another slate of a split course is shown at once), its gate asking only for an answer. → a version 5 deck, or
 * null when none of the round's stops is in this tour.
 */
export function recallTour(tour, round) {
  const steps = []
  const left = (round?.questions || []).filter((q) => !(round.answered || []).includes(q.interactionId))
  for (const q of left) {
    const stop = (tour?.steps || []).find((s) => s.id === q.stopId)
    if (!stop) continue
    const { drill: _drill, deep: _deep, explore: _explore, ...rest } = stop
    steps.push({
      ...rest, via: 'cut', kicker: `Quick recall · day ${round.day}`, title: q.prompt || stop.title,
      ...(stop.gate && { gate: { ...stop.gate, need: 'answered' } }),
    })
  }
  return steps.length ? { version: 5, decor: [], steps } : null
}

/** When a recall is, in plain words: "Due now", "Tomorrow", "In 3 days". dueAt: ISO; now: ms. */
export function recallWhen(dueAt, now) {
  const due = time(dueAt)
  if (due === null) return ''
  const days = Math.ceil((due - (time(now) ?? 0)) / DAY_MS)
  if (days <= 0) return 'Due now'
  if (days === 1) return 'Tomorrow'
  return `In ${days} days`
}

/** Where a recall plays: the course's player on the recall's day. */
export const recallPath = (slug, day) => `/library/${encodeURIComponent(slug)}/play?recall=${encodeURIComponent(day)}`

/**
 * A recall due now as a Continue learning card (course-continue.mjs entries): the course's name, how many questions
 * are left and where it plays. → entry or null (nothing due).
 */
export function recallEntry(recall) {
  const due = recall?.due
  if (!due || !recall.slug) return null
  const left = due.questions.length - (due.answered || []).length
  if (left <= 0) return null
  return {
    itemId: recall.itemId, slug: recall.slug, title: recall.title || 'Course', recall: due.day, percent: 0,
    span: 'Quick recall', step: `${left} ${left === 1 ? 'question' : 'questions'}`, era: '', stop: '',
    line: `${left} quick ${left === 1 ? 'question' : 'questions'} on what you learned`, palette: recall.palette || null,
    along: Math.round((((due.answered || []).length) / Math.max(1, due.questions.length)) * 100), to: recallPath(recall.slug, due.day),
  }
}

/** What a screen reader hears for a recall card (the card is one link). */
export const recallLabel = (entry) => `Quick recall for ${entry.title}: ${entry.line}`

/**
 * Read a recall's answers by choice index against its round: only the round's own questions still to answer, each an
 * index (a multi question: a list of indexes). → { [interactionId]: answer } or throws { status 400 | 409 }.
 */
export function readRecallAnswers(round, answers) {
  const fail = (message, status = 400, code = 'invalid_request') => Object.assign(new Error(message), { status, code })
  if (!answers || typeof answers !== 'object' || Array.isArray(answers)) throw fail('Answer the recall\'s questions.')
  const out = {}
  for (const id of Object.keys(answers)) if (!round.questions.some((q) => q.interactionId === id)) throw fail('That question is not in this recall.')
  for (const q of round.questions) {
    const a = answers[q.interactionId]
    if (a === undefined || a === null) continue
    if ((round.answered || []).includes(q.interactionId)) throw fail('You answered that question in this recall already.', 409, 'already_answered')
    const n = q.choices.length
    if (q.type === 'multi') {
      if (!Array.isArray(a) || !a.length || a.some((x) => !Number.isInteger(x) || x < 0 || x >= n)) throw fail('Pick at least one of the choices.')
      out[q.interactionId] = [...new Set(a)].sort((x, y) => x - y)
    } else {
      if (!Number.isInteger(a) || a < 0 || a >= n) throw fail('Pick one of the choices.')
      out[q.interactionId] = a
    }
  }
  if (!Object.keys(out).length) throw fail('Answer at least one question.')
  return out
}

/**
 * A choice index (or a multi question's indexes) as chips on the check's board (course-compile.mjs stationBoard: the
 * columns c1, c2 ... are the choices in order; a multi check has one pick chip per column). → placements.
 */
export function choicePlacements(board, answer) {
  const q = board?.quiz?.questions?.[0]
  if (!q) return []
  const picks = Array.isArray(answer) ? answer : [answer]
  if (q.cards.length > 1) return picks.map((i) => ({ cardId: q.cards[i], laneId: q.lanes[i], index: 0 })).filter((p) => p.cardId && p.laneId)
  return q.lanes[picks[0]] ? [{ cardId: q.cards[0], laneId: q.lanes[picks[0]], index: 0 }] : []
}

/** The stars a chip on the finale's rating board stands for: its column c1..c5 is 1..5. → 1..5 or null. */
export function starsOfPlacements(placements) {
  const lane = (Array.isArray(placements) ? placements : []).map((p) => /^c([1-5])$/.exec(p?.laneId || '')?.[1]).find(Boolean)
  return lane ? Number(lane) : null
}

/** A course's rating as people see it: the mean to one decimal and how many rated, or null before anyone has. */
export function ratingOf(stats) {
  const count = Number(stats?.ratingCount) || 0
  if (count <= 0) return null
  return { mean: Math.round(((Number(stats.ratingSum) || 0) / count) * 10) / 10, count }
}

/**
 * The finale's "Next course": a course on the same topic, NEXT_COURSE_MINUTES or less, published, public (not
 * unlisted), not hidden, not this one and not one the learner has started; the best rated first, then the most taken,
 * then the shortest. → { id, slug, title, minutes, topic } or null (the finale then shows no Next course at all).
 * candidates: [{ id, slug, title, topic, minutes, status, visibility, hidden, stats }].
 */
export function nextCourse({ current, candidates = [], started = [], maxMinutes = NEXT_COURSE_MINUTES, related = [] } = {}) {
  const topic = current?.topic
  if (!topic && !related.length) return null
  const skip = new Set([current?.id, ...started])
  const open = candidates.filter((c) => c && c.id && !skip.has(c.id) && c.status === 'published' && c.visibility !== 'unlisted' && !c.hidden)
  const score = (c) => ratingOf(c.stats)?.mean ?? 0
  const order = (a, b) => score(b) - score(a) || (Number(b.stats?.enrollments) || 0) - (Number(a.stats?.enrollments) || 0) || a.minutes - b.minutes || String(a.slug).localeCompare(String(b.slug))
  const pick = (c) => ({ id: c.id, slug: c.slug, title: c.title, minutes: c.minutes, topic: c.topic ?? topic ?? null })
  const quick = topic ? open.filter((c) => c.topic === topic && Number.isFinite(c.minutes) && c.minutes > 0 && c.minutes <= maxMinutes).sort(order) : []
  if (quick[0]) return pick(quick[0])
  // no quick one (no built-in course is 15 minutes or less, so a built-in finale never had a Next course: corpus audit
  // 2026-12-08): the course's own related courses (library-courses/related.mjs, ids in order), then the topic's best
  const mine = related.map((id) => open.find((c) => c.id === id)).find(Boolean)
  if (mine) return pick(mine)
  const any = topic ? open.filter((c) => c.topic === topic).sort(order) : []
  return any[0] ? pick(any[0]) : null
}

/** The words the finale's "Next course" note shows for this learner (drawn into its slot, never saved on the slate). */
export const nextCourseWords = (next) => (next?.title ? `Next course: ${next.title}${next.minutes ? ` · ${next.minutes} min` : ''} →` : '')
