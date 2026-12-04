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
import { ERA_PALETTES } from './course-script.mjs'
import { writeRule } from './component-taking.mjs'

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

/** Every gated component of the tour with what the learner's saved answers say of it. */
export function gatesOf(tour, components = {}) {
  const out = {}
  for (const step of tour?.steps || []) {
    const id = step.gate?.component
    if (!id || out[id]) continue
    out[id] = componentGate(components?.[id] || null, step.gate.need)
  }
  return out
}

/** The palette stop `step` wears: its era's, else the course's first era's, else the opening palette. */
export function eraPalette(script, step) {
  const eras = script?.eras || []
  const era = eras.find((e) => e.id === step?.era) || eras[0]
  return era?.palette || ERA_PALETTES.opening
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
  return slates?.slates?.[key]?.shareId || null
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
 * ({ open: verifyUrl }); a guest is asked to make a free account, which keeps their progress ({ say, signup: true });
 * a learner who finished but got no certificate hears why (progress.certificateHeld, the server's words: e.g. the
 * author must change a badge the certificate rules refuse); anyone else hears what is left ({ say }).
 */
export function claimAction({ progress = null, guest = false, criteria = null, path = null } = {}) {
  const url = progress?.credential?.verifyUrl
  if (typeof url === 'string' && /^https?:\/\//.test(url)) return { open: url }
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
