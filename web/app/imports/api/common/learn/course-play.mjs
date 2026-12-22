// Playing a library course: a course IS a slate. The page (/library/<slug>/play, pages/CoursePlayer.jsx) mounts the
// course's real slates in the core presenter's learn mode (livePresenter.mjs, liveDeckStack.mjs) under the course bar,
// and every feedback piece is the slate's own smart component board, answered in answering mode
// (useComponentTaking). There is no other player: no React quiz widget, no DOM step renderer. Pure: the page and the
// tests read it.
//
//   coursePlayable(state)            whether an enrollment's version plays as slates, or must move to the latest
//   stopComponent(tour, index)       the smart component a stop asks about (its gate's, else the first it names)
//   componentGate(saved, need)       what the presenter's gate knows of a component from the learner's saved answer
//   gatesOf(tour, components)        every gated component's state, for setGate when the course opens
//   eraPalette(script, step)         the palette a stop's controls and board wear (its era's)
//   courseBoardSpecs(boards)         a course slate's boards as learn mode attaches them
//   slateShareOf(slates, key)        the shareId of a course slate the tour names by its key
//   answerOfChange(model, change)    what a learner's move on a board is: { write } words, { move } a chip, a ranked
//                                    card or a round 2 drag (edits), or null
//   askedStart(tour, asked)          the stop an address's ?step= opens (a stop id, or the first stop of a path step)
//   claimNotes(tour, noteId)         the finale's "Claim your badge" notes, by note id (course-layout.mjs noteId)
//   claimAction({ progress, guest, criteria, path }) what pressing that note does: open the certificate, or say what is
//                                    left in the badge's own words (its criteria, as the finale card says) and what is next
//   mapNotes(tour)                   the map's cards (the ~map stop's `map`): every note of a card, by id, with its stop
//   mapWords(tour, to)               what a map card is called, and what is said when its stop is not reached yet
//   nextNotes(tour, noteId)          the finale's "Next course" slots, note id -> its finale stop (the player draws the
//                                    learner's next course into them: a link for them alone)
//   practiceBoard(spec)              whether a course board is practice: graded for feedback, counted toward nothing
//   finaleFill({ stop, progress, path, script, title, noteId }) the finale card's words for this learner: done, or how
//                                    far they are and what is left (never "Course complete" before the badge's rules)
//   finaleJump(tour, progress)       the stop where what is left starts (the claim note leads there), or null
//   courseSignupPath(slug, stopId)   the sign-up address that comes back to this stop of the course (login-return.mjs)
import { ERA_PALETTES } from './course-script.mjs'
import { isGraded, writeRule } from './component-taking.mjs'
import { badgePercent } from './course-finish.mjs'
import { plainColors } from '../svg-values.mjs'

/**
 * → 'play' (the version's slates and tour are here), 'latest' (an older version that predates its slates: move to the
 * latest, the place comes along) or 'unavailable' (nothing to play yet: the course could not be published as slates).
 */
export function coursePlayable(state) {
  const slates = state?.slates
  if (slates?.tour?.steps?.length && slates.root) return 'play'
  const enrollment = state?.enrollment
  if (enrollment && enrollment.latestVersion && enrollment.version !== enrollment.latestVersion) return 'latest'
  return 'unavailable'
}

/** The smart component stop `index` asks about: its gate's component, else the first board it names, else null. */
export function stopComponent(tour, index) {
  const step = tour?.steps?.[index]
  if (!step) return null
  if (step.gate?.component) return String(step.gate.component)
  const first = Array.isArray(step.boards) ? step.boards.find(Boolean) : null
  return first ? String(first) : null
}

/**
 * What a gate knows of a component from the learner's saved answer (learn.course components[id], or a result
 * learn.respond answered with): answered once there is an answer; passed once a graded answer is right (an ungraded
 * one, a poll or a reflection, passes by being answered).
 */
export function componentGate(saved, need = 'answered') {
  if (!saved) return { answered: false, passed: false }
  const graded = saved.correct === true || saved.correct === false
  const passed = graded ? saved.correct === true : need !== 'passed'
  return { answered: true, passed }
}

// What an object keeps under a name that was saved, never what every object has (constructor).
const own = (object, name) => (object && Object.hasOwn(object, name) ? object[name] : null)

/** Every gated component of the tour with what the learner's saved answers say of it. */
export function gatesOf(tour, components = {}) {
  const out = {}
  for (const step of tour?.steps || []) {
    const id = step.gate?.component
    if (!id || Object.hasOwn(out, id)) continue
    out[id] = componentGate(own(components, id), step.gate.need)
  }
  return out
}

/**
 * The tour with every question of a badge check holding Next until it is answered (r7 TEST walk 2026-12-14). A check
 * group's questions before its last carry their board in `boards`, not a gate (course-compile.mjs groupCell), so Next
 * was lit on questions 1 and 2 and a learner could walk past them unanswered to the last, which holds for the group's
 * pass. Each of them now carries a gate of its own, `answered` (the group is graded once every board has an answer, so
 * no question can be right or wrong before then): `question` names the group it belongs to, and the group's own gate
 * (`group`, on its last question) is as it was. The tour is played as it was stored, so a course published before
 * holds the same way. A tour with nothing to hold comes back as it was (the same object).
 */
export function heldQuestions(tour) {
  const list = Array.isArray(tour?.steps) ? tour.steps : null
  if (!list) return tour
  const groups = new Set(list.map((s) => s?.gate?.group).filter((g) => typeof g === 'string' && g))
  if (!groups.size) return tour
  let held = false
  const steps = list.map((stop) => {
    if (!stop || stop.gate || !Array.isArray(stop.boards) || !stop.boards[0]) return stop
    const group = String(stop.id ?? '').replace(/~q\d+$/, '')
    if (!groups.has(group)) return stop
    held = true
    return { ...stop, gate: { component: String(stop.boards[0]), need: 'answered', question: group } }
  })
  return held ? { ...tour, steps } : tour
}

/** The palette stop `step` wears: its era's, else the course's first era's, else the opening palette. */
export function eraPalette(script, step) {
  const eras = script?.eras || []
  const era = eras.find((e) => e.id === step?.era) || eras[0]
  return plainColors(era?.palette) || ERA_PALETTES.opening
}

/** A course slate's boards (presentations.stepSlate boards) as learn mode attaches them: an id and a model each. */
export function courseBoardSpecs(boards) {
  return (Array.isArray(boards) ? boards : [])
    .filter((b) => b && typeof b.id === 'string' && b.model && typeof b.model === 'object')
    .map((b) => ({ ...b, id: b.id }))
}

/** The shareId of the course slate the tour names `key` (the enrollment's slates), else null. */
export function slateShareOf(slates, key) {
  if (!key) return null
  return own(slates?.slates, key)?.shareId || null
}

/** The edits a learner's own answer is made of (round 2 boards report a drag as edits): a marker placed on a line or
 * set to a range, a card nested under another in a tree, a card moved between columns. Anything else (a renamed lane,
 * a rule, the axis itself) is not an answer. */
export const ANSWER_EDITS = Object.freeze(['place_card', 'set_value', 'nest_card', 'move_card'])

const cardOfEdit = (edit) => {
  const card = edit?.card
  if (typeof card === 'string') return card
  if (card && typeof card === 'object' && typeof card.id === 'string') return card.id
  return null
}

/**
 * A learner's move on a board, as the presenter reports it (onAnswer(componentId, model, change)): words written in
 * their own card ({ write: text }), a move ({ move: { cardId, laneId?, index?, edits? }, model }), or null (anything
 * else is not an answer: a learner never edits the board itself). A move is a chip moved between columns, a card
 * taking a place in a ranking (`index`), or a round 2 board's drag reported as edits (a marker placed on a timeline,
 * an estimate's range set, a card nested in a tree: ANSWER_EDITS); `model` is the board as the learner now has it,
 * which the answer is read off (component-taking.mjs responseOfBoard).
 */
export function answerOfChange(model, change) {
  if (!change || typeof change !== 'object') return null
  if (typeof change.write === 'string') return { write: change.write }
  if (change.write && typeof change.write === 'object' && typeof change.write.text === 'string') return { write: change.write.text }
  if (change.cardToNote || change.noteToCard || change.rename || change.line) return null
  const edits = Array.isArray(change.edits) ? change.edits : null
  if (edits) {
    if (!edits.length || !edits.every((edit) => ANSWER_EDITS.includes(edit?.kind))) return null
    const cardId = change.cardId ? String(change.cardId) : cardOfEdit(edits.find(cardOfEdit))
    if (!cardId) return null
    return { move: { cardId, ...(change.laneId && { laneId: String(change.laneId) }), edits }, model }
  }
  if (change.cardId && change.laneId) {
    return { move: { cardId: String(change.cardId), laneId: String(change.laneId), ...(Number.isInteger(change.index) && { index: change.index }) }, model }
  }
  return null
}

/**
 * The stop an address's ?step= opens: a stop of the tour by its id (the player writes these), else the first stop that
 * plays that script or path step (the course page links a path step). null: none asked, or none in this version.
 */
export function askedStart(tour, asked) {
  if (typeof asked !== 'string' || !asked) return null
  const steps = tour?.steps || []
  if (steps.some((s) => s.id === asked)) return asked
  return steps.find((s) => s.pathStepId === asked)?.id || null
}

/**
 * The finale's "Claim your badge" notes (course-compile.mjs finaleCell: noteId(<finale stop>, 'claim')), as a Set.
 * `noteId` is course-layout.mjs's, handed in so the player loads the layout code with the engine, not up front.
 */
export function claimNotes(tour, noteId) {
  if (typeof noteId !== 'function') return new Set()
  return new Set((tour?.steps || []).filter((s) => s.kind === 'finale' && s.id).map((s) => noteId(s.id, 'claim')))
}

/**
 * The finale's "Next course" slots (course-compile.mjs finaleCell: noteId(<finale stop>, 'next')), as a Map of note id
 * to the finale stop it sits on. Empty and clear on the slate; the player fills one for the learner on landing there.
 */
export function nextNotes(tour, noteId) {
  if (typeof noteId !== 'function') return new Map()
  return new Map((tour?.steps || []).filter((s) => s.kind === 'finale' && s.id).map((s) => [noteId(s.id, 'next'), s.id]))
}

/**
 * What pressing the finale's "Claim your badge" note does, so it is never a dead control: the earned certificate opens
 * ({ open: verifyUrl }, with its Add to LinkedIn address, linkedInUrl and issuer, when it has one); a guest is asked to make a free account, which keeps their progress ({ say, signup: true });
 * a learner who finished but got no certificate hears why (progress.certificateHeld, the server's words: e.g. the
 * author must change a badge the certificate rules refuse); anyone else hears what is left ({ say }).
 */
export function claimAction({ progress = null, guest = false, criteria = null, path = null } = {}) {
  const url = progress?.credential?.verifyUrl
  if (typeof url === 'string' && /^https?:\/\//.test(url)) {
    const linkedIn = progress.credential.linkedInUrl
    return {
      open: url,
      ...(typeof linkedIn === 'string' && linkedIn.startsWith('https://www.linkedin.com/profile/add?') && { linkedInUrl: linkedIn, issuer: String(progress.credential.issuer || 'Slatebox') }),
    }
  }
  if (guest) return { say: 'Make a free account to claim your badge. Your progress comes with you.', signup: true }
  const held = progress?.certificateHeld?.message
  if (progress?.complete && typeof held === 'string' && held.trim()) return { say: held.trim().slice(0, 400), held: String(progress.certificateHeld.code || '') }
  if (progress?.complete) return { say: 'You finished the course. Your certificate opens here once it is issued.' }
  const percent = Math.max(0, Math.min(100, Math.round(Number(progress?.percent) || 0)))
  // the badge's own words (the finale card and the certificate say the same), then what the meter counts and what is next
  const rule = typeof criteria === 'string' && criteria.trim() ? `The badge says: "${criteria.trim().slice(0, 300)}"` : 'Finish every lesson and pass each knowledge check to earn the badge.'
  const next = progress?.next && Array.isArray(path) ? path.find((step) => step?.stepId === progress.next)?.title : null
  return { say: `${rule} You are ${percent}% of the way there.${typeof next === 'string' && next.trim() ? ` Next: ${next.trim().slice(0, 120)}.` : ''}` }
}

/**
 * The course map's cards (course-compile.mjs: the ~map stop's `map`, [{ to, notes }]): a Map of every note of every
 * card, by note id, to { to (the stop it goes to), first (the card's first note: the one in the keyboard's tab order) }.
 */
export function mapNotes(tour) {
  const out = new Map()
  for (const step of tour?.steps || []) {
    for (const entry of Array.isArray(step.map) ? step.map : []) {
      if (!entry?.to || !Array.isArray(entry.notes)) continue
      entry.notes.forEach((id, i) => { if (typeof id === 'string' && !out.has(id)) out.set(id, { to: String(entry.to), first: i === 0 }) })
    }
  }
  return out
}

/** What a map card says to a screen reader, and what the learner hears when its stop is past where they have reached. */
export function mapWords(tour, to) {
  const stop = (tour?.steps || []).find((s) => s.id === to)
  const name = String(stop?.title || '').trim() || 'this part of the course'
  return { label: `Go to ${name}`, locked: `You reach ${name} by walking the path: press Next to go on.` }
}

/** A reflection's words around the learner's card: the prompt while it is unwritten or being changed, then saved. */
export const REFLECT_WORDS = Object.freeze({
  prompt: 'Write your answer here',
  lane: 'Your reflection',
  saved: 'Your answer, saved',
})

/**
 * A reflection board as this learner sees it (component-taking.mjs writeRule): once their words are saved, the card's
 * column reads "Your answer, saved" (the card shows the words themselves); unwritten, being changed or cleared, it is
 * the prompt again. Only the labels change, never the board's ids or rules; any other board comes back as it was.
 */
export function reflectView(model, saved) {
  const rule = writeRule(model)
  const card = rule?.card && model?.cards?.find((c) => c.id === rule.card)
  if (!card) return model
  return {
    ...model,
    lanes: (model.lanes || []).map((lane) => (lane.id === card.laneId ? { ...lane, label: saved ? REFLECT_WORDS.saved : REFLECT_WORDS.lane } : lane)),
    cards: model.cards.map((c) => (c.id === card.id ? { ...c, label: saved ? REFLECT_WORDS.saved : REFLECT_WORDS.prompt } : c)),
  }
}

/**
 * Whether a course board is practice: graded on the server for feedback (it has an answer rule) but counted toward
 * nothing, so it is checked, never "submitted to grade", and says nothing of passing. A board that counts says so by its
 * role (a check, an era check's question). A ranking, a tree or a flow on its own is built as practice (its quiz's mode,
 * course-stations.mjs asMode); a timeline on its own is always practice (interactions.mjs timeline: graded: false is
 * practice, graded timelines live in an era check). An estimate on its own stays a graded question.
 */
export function practiceBoard(spec) {
  const model = spec?.model
  if (!model || !isGraded(model) || spec.role) return false
  if (model.quiz) return model.quiz.mode === 'practice'
  return spec.kind === 'timeline'
}

/** What a path step is called when the finale counts what is left ("2 lessons and 1 knowledge check"). */
const LEFT_KINDS = Object.freeze({ read: ['lesson', 'lessons'], present: ['overview', 'overviews'], check: ['knowledge check', 'knowledge checks'], exercise: ['group exercise', 'group exercises'] })
const listWords = (parts) => (parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`)

/**
 * The path steps still to do for the badge, in path order ([{ stepId, kind }]), from the learner's progress
 * (progress.steps) and the course's path. The ONE answer the finale's "Still to do" and the course bar's unfinished
 * segments (stopsLeft) both read, so they always agree.
 */
export function stepsLeft(progress, path = []) {
  const done = new Map((progress?.steps || []).map((s) => [s.stepId, Boolean(s.done)]))
  return (Array.isArray(path) ? path : [])
    .filter((step) => step?.stepId && step.required !== false && !done.get(step.stepId))
    .map((step) => ({ stepId: step.stepId, kind: own(LEFT_KINDS, step.kind) ? step.kind : 'read' }))
}

/**
 * The path step each stop of the tour stands for (stop id -> pathStepId): a script step's own, and a check group's
 * later questions ('<step>~q2') their era check's. The compiler's own stops (the overview, the map, an era frame) stand
 * for none.
 */
export function stopPathSteps(tour, script) {
  const of = new Map((script?.steps || []).map((s) => [s.id, s.pathStepId]))
  const out = new Map()
  for (const stop of tour?.steps || []) {
    const id = String(stop?.id || '')
    const pathStepId = of.get(id) ?? of.get(id.replace(/~q\d+$/, ''))
    if (pathStepId) out.set(id, pathStepId)
  }
  return out
}

/**
 * What the course bar marks unfinished: ONE stop for each path step still to do (stepsLeft), so the bar's unfinished
 * marks count what the finale's "Still to do" counts, one for one (a lesson spread over a moment, its video and its
 * questions is one mark, an era check of four questions is one mark). The stop marked is the step's moment (its
 * exhibit) when it has one, else its first stop. A step's other stops are drawn as passed. → { stops: Set<stopId>,
 * steps: [{ stepId, kind }], count } or null before any progress.
 */
export function stopsLeft({ tour, script, progress, path = [] } = {}) {
  if (!progress) return null
  const steps = stepsLeft(progress, path)
  const left = new Set(steps.map((s) => s.stepId))
  const kindOf = new Map((script?.steps || []).map((s) => [s.id, s.kind]))
  const mark = new Map()
  for (const [stopId, pathStepId] of stopPathSteps(tour, script)) {
    if (!left.has(pathStepId)) continue
    if (!mark.has(pathStepId) || (kindOf.get(stopId) === 'exhibit' && kindOf.get(mark.get(pathStepId)) !== 'exhibit')) mark.set(pathStepId, stopId)
  }
  return { stops: new Set(mark.values()), steps, count: steps.length }
}

/**
 * A check group graded whole (learn.respond's `group`, complete): every board of the group now says what the group
 * says (passed or not), not what it said when it was answered, so a board answered again (or one answered before the
 * group was done) never keeps "Not passed yet" after the group passed. The group's boards are its stops: the era
 * check's own and '<step>~q2', '~q3'... (stopComponent names each one's board). → the learner's components, updated.
 */
export function regroupComponents(components = {}, tour, group) {
  if (!group?.complete || !group.checkStepId) return components
  const id = String(group.checkStepId)
  let out = components
  ;(tour?.steps || []).forEach((stop, i) => {
    const stopId = String(stop?.id || '')
    if (stopId !== id && !stopId.startsWith(`${id}~q`)) return
    const cid = stopComponent(tour, i)
    const mine = cid ? own(components, cid) : null
    if (!mine) return
    out = { ...out, [cid]: { ...mine, correct: group.passed === true, group: { ...(mine.group || {}), ...group } } }
  })
  return out
}

/** What is left for the badge, in words ("Still to do: 12 lessons and 2 knowledge checks."), from the learner's progress (progress.steps) and the course's path. */
export function leftWords(progress, path = []) {
  const counts = new Map()
  for (const { kind } of stepsLeft(progress, path)) counts.set(kind, (counts.get(kind) || 0) + 1)
  const parts = Object.keys(LEFT_KINDS).filter((k) => counts.get(k)).map((k) => `${counts.get(k)} ${LEFT_KINDS[k][counts.get(k) === 1 ? 0 : 1]}`)
  // one line on the finale's card (its body note is sized for one); what is next is said when the claim note is pressed
  return parts.length ? `Still to do: ${listWords(parts)}.` : 'A little is still to do for the badge.'
}

/** The words the finale's card says when the course is done (the slate's own), and its claim note's. */
export const FINALE_WORDS = Object.freeze({ kicker: 'Course complete', claim: 'Claim your badge', left: 'Go to what is left' })

/**
 * A group exercise in the library player (catalog walk 2026-12-05: the tabletop and the threat-modeling session): one
 * person taking the course cannot run it alone, and the player offered no way to run it at all, so the finale said
 * "Still to do: 1 group exercise" with nowhere to go. On an exercise stop the player says how and offers the way: the
 * course copied into a project of the learner's own (library.fork), where they share it with their team and start the
 * exercise from the course bar (ExerciseBar). An optional exercise (a retro) says it does not count toward the badge.
 */
export const TEAM_EXERCISE_WORDS = Object.freeze({
  required: 'This one is done together. Copy the course into a project of your own, share it with your team, and start the exercise from the course bar there. Taking part counts toward your badge.',
  optional: 'This one is done together, and it is optional. Copy the course into a project of your own, share it with your team, and start it from the course bar there.',
  action: 'Run it with your team',
  busy: 'Copying…',
})

/** What the player says on a group exercise stop, or null on any other stop. `path`: the course's path (state.course.path). */
export function teamExerciseNote(stop, path = []) {
  if (stop?.kind !== 'exercise') return null
  const own = (path || []).find((s) => s?.stepId === stop.pathStepId)
  const required = own ? own.required !== false : true
  return { say: required ? TEAM_EXERCISE_WORDS.required : TEAM_EXERCISE_WORDS.optional, action: TEAM_EXERCISE_WORDS.action }
}

/**
 * The finale card's words for this learner (course-compile.mjs finaleCell: its kicker, headline, body and claim notes),
 * as the presenter's fill takes them ([{ id, text }]). The slate's own words say the course is done; until the badge's
 * rules are met (progress.complete), the kicker says how far the learner is, the body says what is left and the claim
 * note leads there. Once complete, the slate's own words come back. A headline the compiler wrote to say the course was
 * walked ("You walked the whole of...", "You finished the course") is the course's title until then; an author's own
 * headline stays. [] when there is no finale stop or no progress yet.
 */
// quickCompact (posture 2026-12-11, edges B11): the quick run's finale on a phone. Its finish line already says the badge
// needs the full course, so the card drops its "Still to do" list there rather than stack two notes saying the same.
export function finaleFill({ stop, progress, path = [], script = null, title = '', noteId, quickCompact = false } = {}) {
  if (stop?.kind !== 'finale' || !stop.id || typeof noteId !== 'function' || !progress) return []
  const own = (script?.steps || []).find((s) => s.id === stop.id) || {}
  const headline = String(own.headline || own.title || stop.title || '')
  const claimed = /^You (walked|finished)\b/.test(headline)
  const body = typeof own.body === 'string' && own.body.trim() ? own.body : null
  const id = (part) => noteId(stop.id, part)
  if (progress.complete) {
    return [{ id: id('kicker'), text: FINALE_WORDS.kicker }, { id: id('claim'), text: FINALE_WORDS.claim },
      ...(claimed ? [{ id: id('headline'), text: headline }] : []), ...(body ? [{ id: id('body'), text: body }] : [])]
  }
  // the course bar's own number (course-finish.mjs badgePercent): the card and the bar never disagree
  const percent = badgePercent(progress) ?? 0
  return [{ id: id('kicker'), text: `${percent}% of the badge` }, { id: id('claim'), text: FINALE_WORDS.left },
    ...(claimed && title ? [{ id: id('headline'), text: String(title) }] : []), ...(body ? [{ id: id('body'), text: quickCompact ? '' : leftWords(progress, path) }] : [])]
}

/** The stop where what is left for the badge starts (the first stop of progress.next), or null once complete. */
export function finaleJump(tour, progress) {
  if (!progress || progress.complete) return null
  return askedStart(tour, progress.next)
}

/**
 * The sign-up address that comes back to this course at this stop once the account is made (login-return.mjs reads
 * ?course=&step=): a guest's progress comes with them (learn.claimGuest), so they carry on where they were. Plain
 * /signup for anything it cannot name.
 */
export function courseSignupPath(slug, stopId) {
  const course = String(slug || '')
  if (!/^[A-Za-z0-9_-]{1,120}$/.test(course)) return '/signup'
  const step = String(stopId || '')
  return `/signup?course=${course}${/^[A-Za-z0-9_.~-]{1,120}$/.test(step) ? `&step=${step}` : ''}`
}

/**
 * Whether what an answer shows (the stop's question, its reveal) is cut off on screen: any of `boxes` (screen rects
 * { left, right, top, bottom }) reaching past `frame`, the stage. A learner who zoomed or panned in while answering
 * (exploring) is then brought back to the stop's own framing once the answer comes back, so the question, the shake
 * and the reveal are seen whole (owner, 2026-12-05: the question was cut off on both sides after answering zoomed in).
 */
export function answerCutOff(boxes, frame, slack = 2) {
  if (!frame) return false
  return (Array.isArray(boxes) ? boxes : []).some((b) => b && b.right - b.left > 0 && b.bottom - b.top > 0
    && (b.left < frame.left - slack || b.right > frame.right + slack || b.top < frame.top - slack || b.bottom > frame.bottom + slack))
}
