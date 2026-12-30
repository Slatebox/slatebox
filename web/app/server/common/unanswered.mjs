// A quiz as somebody finds it who comes to it: no answer on it. Its author may have tried it, and what was made while they had
// (a presentation) says where the chips lay: in its words, in which notes a step names and in what order, in how many steps
// there are. So nothing of that is carried over: a step over a quiz shows the whole quiz as it stands untried and says the
// quiz's own words. A board without a right answer (a team's ranking, its own timeline, a poll) stays as it lies: that is
// everybody's. Read by the library, by a reader's and a student's copy (hidden-decks.mjs deckForReader). Pure.
import { workshopNodeIds } from 'slateboxjs/workshops/model'
import { askedBoards, boardNotes } from '../../imports/api/common/learn/asked-boards.mjs'
import { checkQuestions } from '../../imports/api/common/learn/check-taking.mjs'
import { answersIn, isEverybodys, wordsOf } from '../../imports/api/common/answer-words.mjs'
import { numbersIn, withDigits } from '../../imports/api/common/number-words.mjs'
import { drawingTree } from '../../imports/api/common/drawing-parts.mjs'
import { finish } from '../../imports/api/common/steps.mjs'
import { withoutTags } from '../../imports/api/common/mermaid/text-scan.mjs'
import { slateBoards } from '../../imports/api/common/slate-boards.mjs'
import { presentedSlateLayout, storedSlateLayout } from '../../imports/api/common/slate-layout.mjs'
import { slatePreview } from '../../imports/api/common/slate-preview.mjs'
import { withoutWaitingNotes } from '../../imports/api/common/waiting-notes.mjs'
import { blanked } from '../../imports/ui/components/presentations/untold.mjs'
import buildFallbackPresentation from '../../imports/ui/components/presentations/buildFallbackPresentation.mjs'
import { isBakedDeck, isStyleArt, ownLayout } from '../../imports/ui/components/presentations/presentationBake.mjs'
import { viewpointFrame } from '../../imports/ui/components/presentations/presentationFraming.mjs'
import { headingOf, isTrivialLayout, workshopDeck } from '../../imports/ui/components/presentations/presentationPlan.mjs'
import { workshopScenes } from '../../imports/ui/components/presentations/workshopScenes.mjs'
import { asStarted } from '../learn/check-copy.mjs'
import { playerSlateCopy } from '../methods/presentationDeck.mjs'
import { sanitizeLayout } from '../methods/presentationRequest.mjs'
import { gradedOn, madeOfPast } from './past-quizzes.mjs'
import { slateOfDeck } from './slate-of-deck.mjs'

export const holdsGraded = (slate) => gradedOn(slate).length > 0

export const plain = (text) => withoutTags(String(text ?? '')).replace(/\s+/g, ' ').trim()
const low = (text) => plain(text).toLowerCase()
const textsOf = (slate) => (slate.nodes || []).filter((node) => !isStyleArt(node)).map((node) => String(node?.options?.text ?? '')).filter((text) => text.trim())

/**
 * A label of one letter (a column "B") or of a word everybody uses ("True", "No") tells only by itself: the letter as a letter of
 * its own, an "A" that is no article and such a word where the phrase ends.
 */
const byItself = (label) => (/^\p{L}$/u.test(label) && label !== 'A' ? new RegExp(String.raw`(?<![\p{L}\p{N}])${label}(?![\p{L}\p{N}])`, 'u') : new RegExp(String.raw`(?<![\p{L}\p{N}])${label}(?=\s*(?:$|[.,;:!?)]))`, label === 'A' ? 'u' : 'iu'))
const isByItself = (label) => /^\p{Lu}$/u.test(label) || (/^\p{L}+$/u.test(label) && label.length > 1 && isEverybodys(label.toLowerCase()))

// What a number beside a line (an estimate, a timeline) counts or names when it is no place on the line: "3 mills", "Chapter 3", "since 1920", "4 May".
const NAMED = /\b(?:chapter|part|step|section|page|slide|question|version|day|week|phase|stage|room|unit|lesson|figure|act|level|round)\s*$/i
const MONTHS = '(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*'
const isDay = ({ before, after }) => new RegExp(`^(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTHS}\\b`, 'i').test(after) || new RegExp(`\\b${MONTHS}\\s*$`, 'i').test(before)
const NO_PLURAL = new Set(['is', 'was', 'as', 'has', 'does', 'this', 'us', 'its', 'his', 'yes', 'plus', 'minus', 'times', 'always', 'perhaps', 'across', 'thus', 'versus', 'years', 'days', 'weeks', 'months', 'hours', 'minutes', 'seconds', 'points', 'percents'])
const counted = (after) => { const [, noun] = after.match(/^[\s-]+([\p{L}]+)/u) ?? []; const word = noun?.toLowerCase(); return word && !NO_PLURAL.has(word) && (/^(?:people|men|women|children|persons?)$/.test(word) || /[^s]s$/.test(word)) ? word : null }

/**
 * Whether a line says a place on one of these lines (nobody here knows which is the right one): a number between its ends, unless
 * it counts something the question does not ask about, names a chapter or a day, or is a year beside a line of something else.
 */
function places(workshop) {
  const { min = -Infinity, max = Infinity, unit } = workshop.axis ?? {}
  const asked = new Set(wordsOf([workshop.title, workshop.callout?.text, ...(checkQuestions(workshop) ?? []).map(({ prompt }) => prompt), ...workshop.cards.map(({ label }) => label)].filter((text) => typeof text === 'string').join(' . ')))
  const isYear = ({ plain: digits, percent }) => /^\d{4}$/.test(digits) && !percent
  return (line) => numbersIn(line).some((one) => {
    const { value, percent, before, after } = one, on = value >= min && value <= max
    if (unit === 'year') return isYear(one) && on
    if (unit === 'month') return isYear(one) && value >= Math.floor(min / 12) && value <= Math.floor(max / 12)
    if (!on || (percent && unit !== 'percent')) return false
    if (unit === 'percent' && percent) return true
    if (NAMED.test(before) || isDay(one) || (isYear(one) && /\b(?:in|since|by|from|until|till|after|before)\s*$/i.test(before))) return false
    if (/^\s+of\s+(?!\d)/i.test(after)) return false
    const noun = counted(after)
    return !noun || asked.has(noun) || asked.has(noun.replace(/s$/, ''))
  })
}

/**
 * → tells(line): whether a line somebody wrote about something else names an answer of one of these quizzes: a chip, or a column
 * or a choice a chip can be put on; beside a line (a timeline, an estimate) a place on it. What only holds the chips ("Your
 * answer", "To rank") and a chip that is put on a choice ("My guess") name none.
 */
export function telling(quizzes) {
  const labels = quizzes.flatMap(({ model: { workshop } }) => {
    const { cards = [], lanes = [], kind, axis } = workshop, choosing = (checkQuestions(workshop) ?? []).filter((question) => question.lanes?.length > 1)
    const choices = new Set(choosing.flatMap((question) => question.lanes)), markers = new Set(choosing.filter((question) => question.cards?.length === 1).flatMap((question) => question.cards))
    return [...(kind === 'axis' && axis?.mode === 'estimate' ? [] : cards.filter(({ id }) => !markers.has(id)).map(({ label }) => label)), ...lanes.filter(({ id }) => choices.has(id)).map(({ label }) => label), ...choosing.flatMap((question) => question.labels ?? [])]
  }).map((label) => withDigits(plain(label))).filter(Boolean)
  const alone = [...new Set(labels.filter(isByItself))].map(byItself), told = answersIn(labels.filter((label) => !isByItself(label)), [], { named: true })
  const lines = quizzes.filter(({ model }) => model.workshop.kind === 'axis').map(({ model }) => places(model.workshop))
  return (line) => { const words = plain(line), digits = withDigits(words); return told(digits) || alone.some((one) => one.test(words)) || lines.some((says) => says(words)) }
}

// What the plan Slatebox makes says of any slate (presentationPlan.mjs), and what it said until 2.92.0: kept presentations still do.
const ANY_SLATE = ['the whole slate', 'back to the whole picture', 'the board']
const OF_A_GROUP = /^(?:these \d+ notes together|a note on its own)$/, HOW_MANY = / — with \d+ related notes?$/
/** → says(line, { counted }): whether a line is one of these texts, whole, its first line, the clause of it a step is headed with, or cut short with "…". counted: with how many notes go with it. */
function saying(texts) {
  const all = new Set(texts.flatMap((text) => [low(text), low(String(text ?? '').split('\n').find((line) => line.trim())), low(headingOf(text))]).filter(Boolean))
  return (line, { counted = false } = {}) => {
    const words = low(line), one = counted ? words.replace(HOW_MANY, '') : words
    return !one || all.has(one) || (counted && OF_A_GROUP.test(one)) || (one.length > 4 && one.endsWith('…') && [...all].some((text) => text.startsWith(one.slice(0, -1).trimEnd())))
  }
}

/** A quiz's notes as the untried board lists them: each column, then the chips in it. parts: every note it draws; all: the ones a step names. */
function partsOf(workshop, id, note = null) {
  const names = workshopNodeIds.of(id), first = note ? [note] : []
  const all = [...first, ...workshop.lanes.flatMap((lane) => [names.lane(lane.id), ...(lane.station?.image ? [names.image(lane.id)] : []), ...workshop.cards.filter((card) => card.laneId === lane.id).map((card) => names.card(card.id))])]
  return { all, parts: new Set([...first, ...boardNotes(workshop, id)]) }
}
const idsOf = (list) => (Array.isArray(list) ? list : list == null ? [] : [list]).map(String)
/** What a step lights, shows as its own or hides: some of a quiz's notes and not the others would say as much. */
const LISTS = ['lit', 'own', 'hide']

/**
 * A presentation (its row) made of the untried quizzes: { row, left } (left: whether words or steps somebody could miss are left out).
 * slate: with its quizzes untried. Every step over a part of a quiz gives way to one step over all of it, where the first of them stood;
 * a step that shows something else too keeps that. The camera goes to the notes: a style's own frames and titles were laid out
 * around the answers. quizzes: the boards it is asked about (slateBoards).
 */
export function unansweredDeck(row, slate, quizzes) {
  if (!quizzes.length) return { row, left: false }
  const units = quizzes.flatMap(({ id, model: { workshop } }) => {
    const asked = askedBoards(workshop, id).map((one) => ({ ...partsOf(one.board, one.scope, one.nodeIds[0]), words: one.label }))
    return [{ ...partsOf(workshop, id), words: plain(workshop.title), asked }, ...asked]
  })
  const baked = isBakedDeck(row.deck), given = (baked ? row.deck.steps : row.viewpoints) ?? [], steps = given.filter((step) => step && typeof step === 'object')
  const seen = steps.map((step) => { const ids = idsOf(step.nodeIds); return { step, ids, over: units.filter(({ parts }) => ids.some((id) => parts.has(id))) } })
  const whole = ({ all }, ids) => all.every((id) => ids.includes(id)), partly = ({ over, ids }) => over.some((unit) => !whole(unit, ids))
  const name = String(slate.options?.name ?? '').trim(), notes = textsOf(slate), tells = telling(quizzes)
  const own = saying([...ANY_SLATE, name, `${name}: the whole slate`, ...quizzes.flatMap(({ model: { workshop } }) => [workshop.title, ...(checkQuestions(workshop) ?? []).map(({ prompt }) => prompt)]), ...units.map(({ words }) => words), ...notes])
  let left = false
  const without = (step, told) => blanked(step, (line) => { const gone = told(line); left ||= gone && Boolean(line.trim()); return gone })
  const inQuiz = new Set(units.flatMap(({ parts }) => [...parts]))
  /** The step with none of a quiz's notes in what it lights or hides. */
  const clear = (step) => ({ ...step, ...Object.fromEntries(LISTS.filter((key) => idsOf(step[key]).some((id) => inQuiz.has(id))).map((key) => [key, idsOf(step[key]).filter((id) => !inQuiz.has(id))])) })
  // (a step over a quiz says nothing but what the quiz, its slate or a note on it says itself: "the second one" names no chip)
  const over = (step) => { const one = without(clear(step), (line) => !own(line)); return (step.title || step.layout === 'title') && !one.narrative && row.showNarrative === true ? { ...one, narrative: name } : one }
  const cut = seen.some(partly), shown = new Set(), out = []
  for (const one of seen) {
    const { step, ids } = one, rest = ids.filter((id) => !inQuiz.has(id)), ends = step.layout === 'title' || step.layout === 'finale'
    // (Slatebox puts pull-backs and close-ups between the steps by itself: how many and where hangs on which columns held a chip)
    if (cut && step.wrapper && !ends) continue
    if (!one.over.length) { out.push(ids.length ? without(clear(step), (line) => !own(line, { counted: true }) && tells(line)) : over(step)); continue }
    if (!partly(one)) { out.push({ ...over(step), nodeIds: [...one.over.flatMap(({ all }) => all), ...rest] }); continue }
    for (const unit of one.over) {
      if (shown.has(unit) || unit.asked?.some(({ all }) => seen.some((other) => other.ids.includes(all[0])))) continue
      shown.add(unit)
      out.push({ layout: 'group', nodeIds: unit.all, kicker: '', narrative: row.showNarrative === true ? unit.words : '', duration: 3000 })
    }
    if (rest.length) out.push({ ...over(step), nodeIds: rest, duration: 3000 })
    else left ||= !own(String(step.narrative ?? '')) || !own(String(step.kicker ?? ''))
  }
  const called = String(row.name ?? '').trim()
  return { row: { ...row, ...(called && !own(called.replace(/ — automatic$/, '')) && tells(called) && { name }), viewpoints: out, deck: null }, left: left || baked }
}

const read = (stored) => { try { return typeof stored === 'string' ? JSON.parse(stored) : stored ?? null } catch { return null } }
/** The same kind of value as the one in its place: as text where that was text. */
const like = (was, value) => (typeof was === 'string' ? JSON.stringify(value) : value)
/** What a presentation says beside its steps that was written about them, and the pictures made of them. */
const MADE_OF_IT = ['direction', 'deck', 'quality', 'speakerNotes', 'viewpointsManuallyChanged', 'timetable', 'svg', 'imageUrl', 'imageWidth', 'imageHeight']

/** The lines of a stored value, in whatever it is kept: words in a drawing, and every text of a list or a copy of the slate. */
function linesIn(stored) {
  if (typeof stored === 'string') {
    if (/^\s*[[{]/.test(stored)) { const whole = read(stored); if (whole && typeof whole === 'object') return linesIn(whole) }
    return stored.replace(/<\/(?:text|p|div)\s*>/g, '\n').replace(/<[^>]*>/g, ' ').split('\n').filter((line) => line.trim())
  }
  return stored && typeof stored === 'object' ? Object.values(stored).flatMap(linesIn) : []
}
const HOLDS = ['viewpoints', 'direction', 'deck', 'quality', 'timetable', 'presentationData', 'slateJSON', 'svg']
/**
 * Whether a presentation has nothing of the quizzes at all: none of their notes is in its steps, its drawing or its copy of the
 * slate, and no line of it names an answer (one made before the quiz was put on the slate). What a note beside the quiz says
 * itself, everybody reads there.
 */
function madeWithout(row, slate, quizzes, tells) {
  // (a drawing whose notes have no names cannot be asked, nor can a picture with no drawing or copy beside it)
  if ((row.svg && !String(row.svg).includes('data-node-id')) || (row.imageUrl && !row.svg && !row.slateJSON)) return false
  const own = saying([slate.options?.name, ...textsOf(slate)]), names = (line) => !own(line) && tells(line)
  const held = HOLDS.filter((key) => row[key]), text = held.map((key) => (typeof row[key] === 'string' ? row[key] : JSON.stringify(row[key]))).join('\n').replace(/'|&quot;/g, '"')
  const ids = quizzes.flatMap(({ id, model: { workshop } }) => [...boardNotes(workshop, id), ...askedBoards(workshop, id).flatMap((one) => [...one.nodeIds, ...boardNotes(one.board, one.scope)])])
  return !ids.some((id) => text.includes(`"${id}"`) || text.includes(`"${id}\\`)) && ![row.name, row.description, ...held.map((key) => row[key])].some((value) => linesIn(value).some(names))
}

const same = (one, other) => JSON.stringify(one) === JSON.stringify(other)
/**
 * The notes of a drawing where they are drawn: [{ id, words, lines, x, y }] (lines: its words with a space between two lines), or null when it cannot be read or one of them does not say
 * where. A note is a group that names it, placed as the engine places it, with its words in the lines they were set in.
 */
function placedIn(svg) {
  const found = [], root = finish(drawingTree(svg))
  const go = (part) => {
    const said = part.attrs ? Object.fromEntries(part.attrs) : {}
    if (said['data-node-id'] !== undefined) {
      const place = /^\s*translate\(\s*(-?[\d.]+(?:e-?\d+)?)(?:[\s,]+(-?[\d.]+(?:e-?\d+)?))?\s*\)/.exec(said.transform ?? '')
      if (!place) return false
      found.push({ id: said['data-node-id'], words: wordsIn(part), lines: wordsIn(part, ' '), x: Number(place[1]), y: Number(place[2] ?? 0) })
    }
    return (part.children ?? []).every(go)
  }
  const wordsIn = (part, between = '') => part.text ?? part.textContent ?? part.children.map((one) => wordsIn(one, between)).join(between)
  return root && go(root) ? found : null
}
/**
 * A quiz on a line (a timeline, an estimate): the engine draws what is still to be placed in rows under the line, the server in a
 * column beside it. → of(notes): the same notes with these in one order, the line, the tray, what lies in it as it is read, then
 * the rest; null when one of them is not in the tray.
 */
function waitingOnLine(workshop, id) {
  const names = workshopNodeIds.of(id), [line, tray] = workshop.lanes, ofIt = new Set(boardNotes(workshop, id))
  const chips = new Set(workshop.cards.filter((card) => card.laneId === tray.id).map((card) => names.card(card.id)))
  return (notes) => {
    if (!notes?.some((note) => ofIt.has(note.id))) return notes
    const at = (nodeId) => notes.find((note) => note.id === nodeId), above = at(names.lane(line.id)), below = at(names.lane(tray.id)), waiting = notes.filter((note) => chips.has(note.id))
    const inTray = above && below && (below.y > above.y ? ({ y }) => y >= below.y : ({ x }) => below.x > above.x && x >= below.x)
    if (!inTray || !waiting.every(inTray)) return null
    const rest = notes.filter((note) => ofIt.has(note.id) && !chips.has(note.id) && note !== above && note !== below).sort((a, b) => (a.id < b.id ? -1 : 1))
    return [...notes.filter((note) => !ofIt.has(note.id)), above, below, ...waiting.sort((a, b) => a.y - b.y || a.x - b.x), ...rest]
  }
}
/** Every note a quiz can be drawn with: its own, and those of its questions, each on a board of its own. */
const notesOf = (quizzes) => new Set(quizzes.flatMap(({ id, model: { workshop } }) => [...boardNotes(workshop, id), ...askedBoards(workshop, id).flatMap((one) => [...one.nodeIds, ...boardNotes(one.board, one.scope)])]))
/** Every note of a stored layout, those under another one too. */
const notesIn = (layout) => { const found = [], go = (nodes) => (nodes || []).forEach((node) => { if (node?.nodeId != null) found.push(node); go(node?.childrenNodes) }); go(layout?.nodes); return found }

/**
 * Whether the drawing of a presentation, its layout and its copy of the slate show the quizzes just as they are untried: every
 * note of a quiz in its place, and no note beside it that has other words than the slate has now and says something of the quiz.
 */
function drawnUntried(row, slate, quizzes, { layouts, copies }) {
  if (isBakedDeck(row.deck) || Array.isArray(row.direction?.steps) || (row.svg && !row.presentationData)) return false
  const asked = quizzes.flatMap(({ id, model: { workshop } }) => askedBoards(workshop, id)), inQuiz = notesOf(quizzes)
  const lanes = [...quizzes.map(({ id, model }) => [id, model.workshop]), ...asked.map((one) => [one.scope, one.board])].flatMap(([id, workshop]) => workshop.lanes.map((lane) => [workshopNodeIds.of(id), lane.id]))
  const captions = new Set(lanes.map(([names, lane]) => names.caption(lane))), columns = new Set(lanes.map(([names, lane]) => names.column(lane)))
  // (as they are read, column by column: a browser's own measures are a little different from this server's)
  const lines = quizzes.filter(({ model: { workshop } }) => workshop.kind === 'axis').map(({ id, model: { workshop } }) => waitingOnLine(workshop, id))
  const sorted = (found) => { found.sort((a, b) => a.x - b.x || a.y - b.y); return lines.reduce((list, line) => line(list), found) }
  const across = (found) => sorted(found)?.map(({ id, words }) => [id, words.trim()]) ?? null
  const alikeNow = (one, other) => Boolean(one) && same(one, other)
  const inLayout = (stored) => notesIn(read(stored)).map(({ nodeId, description, metrics }) => ({ id: String(nodeId), words: String(description ?? ''), x: metrics?.bbox?.x, y: metrics?.bbox?.y }))
  const inCopy = (stored) => (read(stored)?.nodes || []).map(({ options }) => ({ id: String(options?.id), words: String(options?.text ?? ''), x: options?.xPos, y: options?.yPos }))
  const ofQuiz = (notes) => across(notes.filter(({ id }) => inQuiz.has(id)))
  // (a drawing: the same notes in the same order, and under each column's name how many cards are in it, as it says there)
  const seen = (notes) => (notes && sorted(notes.filter(({ id }) => inQuiz.has(id))))?.map(({ id, words }) => (captions.has(id) ? [id, words.replace(/\s+/g, '')] : [id])) ?? null
  const inDrawing = row.svg ? placedIn(String(row.svg)) : [], laid = row.presentationData ? inLayout(row.presentationData) : [], copied = row.slateJSON ? inCopy(row.slateJSON) : []
  if (!inDrawing) return false
  // (a browser's layout lists the columns and how many cards are in each, this server's only what stands in them)
  const standing = (notes) => ofQuiz(notes.filter(({ id }) => !captions.has(id) && !columns.has(id))), counts = (notes) => notes.filter(({ id }) => captions.has(id)).map(({ id, words }) => [id, words.replace(/\s+/g, '')])
  const counted = copies.map((copy) => new Map(counts(inCopy(copy))))
  const flat = (words) => plain(words).replace(/\s+/g, ''), now = new Set([...textsOf(slate), ...layouts.flatMap(inLayout).map(({ words }) => words)].map(flat)), tells = telling(quizzes)
  if ([...inDrawing, ...laid, ...copied].some(({ id, words, lines: set }) => !inQuiz.has(id) && !now.has(flat(words)) && tells(set ?? words))) return false
  return (!row.presentationData || (layouts.some((layout) => alikeNow(standing(laid), standing(inLayout(layout)))) && counted.some((all) => counts(laid).every(([id, words]) => all.get(id) === words)))) && (!row.slateJSON || copies.some((copy) => alikeNow(ofQuiz(copied), ofQuiz(inCopy(copy)))))
    && (!row.svg || copies.some((copy) => alikeNow(seen([...inDrawing]), seen(inCopy(copy)))))
}

const FRAME = ['x', 'y', 'width', 'height'], unframed = (step) => ({ ...step, x: 0, y: 0, width: 0, height: 0, scale: 0 })
/** Where the camera stands for a step over this layout, for one that says so. */
const frameOf = (step, layout) => { const frame = viewpointFrame(idsOf(step.nodeIds), layout); return frame && { x: frame.centerX, y: frame.centerY, width: frame.width, height: frame.height } }
/** Whether every step that says where the camera stands says it of this layout, for one screen. */
function framesFit(steps, layout) {
  const framed = steps.filter((step) => [...FRAME, 'scale'].some((key) => step[key] !== undefined)), wide = Math.max(...framed.map(({ scale, width }) => scale * width)), high = Math.max(...framed.map(({ scale, height }) => scale * height))
  const near = (one, other) => Math.abs(one - other) <= 0.01
  return framed.every((step) => { const frame = frameOf(step, layout); return frame && FRAME.every((key) => near(step[key], frame[key])) && near(step.scale, Math.min(wide / step.width, high / step.height)) })
}
/** The steps with the camera where it stands for them over this layout, as on a screen of a usual size. */
const reframed = (steps, layout) => steps.map((step) => {
  if (![...FRAME, 'scale'].some((key) => step[key] !== undefined)) return step
  const { x: _x, y: _y, width: _width, height: _height, scale: _scale, ...rest } = step, frame = frameOf(step, layout)
  return frame ? { ...rest, ...frame, scale: Math.min(1600 / frame.width, 900 / frame.height) } : rest
})

/** What a slate's boards are presented by, question by question (behaved) or column by column as a quiz was before. */
function scenesOf(slate, behaved = true) {
  const boards = slateBoards(slate).filter(({ model }) => model?.kind === 'workshop').map(({ id, model: { workshop } }) => ({ id, workshop: behaved ? workshop : { ...workshop, behaviour: undefined } }))
  const place = ({ id }) => (id === 'main' ? 0 : Number(id.slice(1)) || Infinity)
  return workshopScenes(boards.sort((a, b) => place(a) - place(b)))
}
/** The steps Slatebox makes by itself of a slate over this layout. */
function stepsBySelf(slate, layout, name, scenes) {
  const notes = new Map((slate.nodes || []).map((node) => [String(node?.options?.id), node.options])), style = slate.options?.style
  return workshopDeck(buildFallbackPresentation(ownLayout(layout, (id) => notes.get(id), { worn: Boolean(style?.id) }), name, { scenes }).viewpoints, layout, { name, scenes, style }).viewpoints
}
/** Whether the steps are the ones Slatebox makes by itself of the untried quizzes, over the layout they are kept with (PresentSlate.jsx: the local sequence). */
function plannedByItself(row, slate, layout) {
  if (!layout?.nodes?.length || isTrivialLayout(layout)) return false
  const names = [...new Set([slate.options?.name, String(row.name ?? '').replace(/ — automatic$/, '')])]
  return [true, false].map((behaved) => scenesOf(slate, behaved)).some((scenes) => names.some((name) => {
    const viewpoints = stepsBySelf(slate, layout, name, scenes)
    return viewpoints.length === row.viewpoints?.length && viewpoints.every((step, i) => alikeStep(row.viewpoints[i], step))
  }))
}
/** The same step, whatever order its own fields are in, wherever the camera stands for it. */
const alikeStep = (one, other) => { const inOrder = (step) => Object.entries(unframed(step)).sort(([a], [b]) => (a < b ? -1 : 1)); return Boolean(one) && typeof one === 'object' && same(inOrder(one), inOrder(other)) }

/** Whether the steps of a presentation show and say just what the untried quizzes do: they were made of them as they are now. */
function stepsUntried(row, made, slate, quizzes, layouts) {
  if (row.name !== made.name || row.description !== made.description) return false
  const own = row.presentationData ? read(row.presentationData) : layouts[0]
  if (!Array.isArray(row.viewpoints) || !framesFit(row.viewpoints, own)) return false
  const asked = quizzes.flatMap(({ id, model: { workshop } }) => askedBoards(workshop, id)), inQuiz = notesOf(quizzes)
  // (a plan lists the notes of a quiz as its questions do, or as they are drawn: either way in the order of the untried board)
  const orders = [asked.flatMap((one) => one.nodeIds), ...layouts.map((layout) => notesIn(layout).map(({ nodeId }) => String(nodeId)))].map((ids) => new Map(ids.map((id, at) => [id, at])))
  const inOrder = (ids) => orders.some((at) => { const places = ids.filter((id) => inQuiz.has(id)).map((id) => at.get(id) ?? -1); return places.every((place, i) => place >= 0 && (!i || places[i - 1] < place)) })
  const alike = (step, now) => { const ids = idsOf(step?.nodeIds); return same([...ids].sort(), idsOf(now.nodeIds).sort()) && (same(ids, idsOf(now.nodeIds)) || inOrder(ids)) && same({ ...step, nodeIds: 0 }, { ...now, nodeIds: 0 }) }
  if (row.viewpoints.length === made.viewpoints.length && made.viewpoints.every((now, i) => alike(row.viewpoints[i], now))) return true
  return plannedByItself(row, slate, own)
}

/** Without its picture: taken by itself, of the slate as it lay then, and nothing says how the quiz lay in it. */
function withoutPicture(row) {
  if (!row.imageUrl) return row
  const { imageUrl: _url, imageWidth: _width, imageHeight: _height, ...rest } = row
  return rest
}
/** The room a slate takes, as a presentation keeps it beside its drawing (how long the columns are says how many cards are in them). */
function roomOf(slate) {
  const boxes = (slatePreview(slate).nodes || []).map(({ options: { xPos = 0, yPos = 0, width = 0, height = 0 } }) => [xPos, yPos, xPos + width, yPos + height])
  const [left, top, right, bottom] = [Math.min, Math.min, Math.max, Math.max].map((of, i) => of(...boxes.map((box) => box[i])))
  const width = right - left + 20, height = bottom - top + 20 // (as the engine measures it, with a margin of 10)
  return { orientation: height > width ? 'portrait' : 'landscape', left: left - 10, top: top - 10, width, height }
}
/** Without the fields beside its steps that say something about a quiz: kept from other steps, or written about them. */
const BESIDE = ['direction', 'deck', 'quality', 'viewpointsManuallyChanged']
const withoutAsides = (row, tells) => { const gone = BESIDE.filter((key) => linesIn(row[key]).some((line) => tells(line))); return gone.length ? Object.fromEntries(Object.entries(row).filter(([key]) => !gone.includes(key))) : row }
const withoutTimetable = ({ timetable: _timetable, ...row }) => row
const withoutNotes = (row) => { if (!row.speakerNotes?.length) return row; const { speakerNotes: _notes, ...rest } = row; return rest }

/** The ids of every note a presentation names: in its steps, its layout and its drawing. */
function notesShown(row) {
  return [...(Array.isArray(row.viewpoints) ? row.viewpoints : []).flatMap((step) => idsOf(step?.nodeIds)), ...notesIn(read(row.presentationData)).map(({ nodeId }) => String(nodeId)), ...drawnIn(row.svg)]
}
const drawnIn = (svg) => [...String(svg ?? '').matchAll(/data-node-id="([^"]*)"/g)].map(([, id]) => id)
/** The board a note is a column or card of by its name, or null. A question's own board (asked-boards.mjs) counts as its quiz's. */
function boardOf(id) {
  const [note, n = 1] = /^(?:b(\d+):)?(?:lane|card)-/.exec(id) ?? []
  if (!note) return null
  const at = n < 1000 ? Number(n) : Math.floor(n / 1000)
  return at === 1 ? 'main' : `b${at}`
}
// the columns of a question (course-stations.mjs, quiz.mjs), and a card's own id
const ASKED_IN = /^(?:b\d+:)?lane-(?:tray|rank-tray|ranked|answers|line|c\d+)$/, CARD = /^(?:b\d+:)?card-(.+)$/, LANE = /^((?:b\d+:)?)lane-(.+)$/
/**
 * → stood([board, ids]): whether that board drew these notes, and none that somebody laid under such names (an agent calls its own
 * notes "card-1" too). A board's notes are drawn from the board and are never the slate's own, and it draws a column or its caption
 * beside each of its lanes, no notes of the slate either: the presentation's layout, drawing or copy of the slate shows that, in
 * whichever of them the board stands whole or question by question. Where the drawing or the copy has these notes without it, no
 * board stood there. A layout made on this server lists no columns: with that alone a board stood there when it shows cards and
 * none of its lanes is a note of the slate.
 */
function drawnByBoard(row, laid) {
  const inLayout = notesIn(read(row.presentationData)).map(({ nodeId }) => String(nodeId)), drawn = new Set([...drawnIn(row.svg), ...(read(row.slateJSON)?.nodes || []).map((node) => String(node?.options?.id))]), all = new Set([...inLayout, ...drawn])
  const beside = ([, scope, lane]) => ['column', 'caption'].some((part) => all.has(`${scope}${part}-${lane}`) && !laid.has(`${scope}${part}-${lane}`))
  const proven = new Set([...all].map((id) => LANE.exec(id)).filter((lane) => lane && beside(lane)).map(([id]) => boardOf(id)))
  return ([board, ids]) => {
    const lanes = ids.filter((id) => LANE.test(id))
    return proven.has(board) || (!ids.some((id) => drawn.has(id)) && lanes.length > 0 && ids.some((id) => CARD.test(id)) && !lanes.some((id) => laid.has(id)))
  }
}
/** The notes a presentation shows that are named like a board's, board by board: [[board, ids]]. */
function boardsShown(row) {
  const boards = new Map()
  for (const id of new Set(notesShown(row))) { const board = boardOf(id); if (board) boards.set(board, [...(boards.get(board) ?? []), id]) }
  return [...boards]
}
/** Whether a board that is there now took the place of one a presentation shows: that one asked questions, and none of the cards shown is on this one. */
function replaced(ids, { model }) {
  const now = new Set((model.workshop?.cards ?? []).map((card) => String(card.id))), cards = ids.map((id) => CARD.exec(id)?.[1]).filter(Boolean)
  return ids.some((id) => ASKED_IN.test(id)) && cards.length > 0 && !cards.some((id) => now.has(id))
}
/**
 * Whether a presentation was made while a quiz stood on the slate that is none there now, or gone. One that kept no word of it
 * (quizzesOn): whether a board it shows is gone, or questions it shows. slate: with its notes.
 */
export function deckOfPast(row, slate) {
  if (Array.isArray(row?.quizzes)) return madeOfPast(row.quizzes, slate)
  if (!row) return false
  const there = new Map(slateBoards(slate).map((board) => [board.id, board])), missing = boardsShown(row).filter(([id, ids]) => !there.has(id) || replaced(ids, there.get(id)))
  return missing.length > 0 && missing.some(drawnByBoard(row, new Set((slate?.nodes || []).map((node) => String(node?.options?.id)))))
}
/** The same asked of a slate read without its notes: whether it can be so, by the names alone. No: it is not. */
export const mayBeOfPast = (row, slate) => (Array.isArray(row?.quizzes) ? deckOfPast(row, slate) : Boolean(row) && notesShown(row).some((id) => boardOf(id)))
/** Such a presentation: the slate as it is now, as Slatebox presents it by itself. */
function presentedNow(row, stored) {
  const slate = asStarted(stored), { layout } = sanitizeLayout(presentedSlateLayout(slate)), name = String(slate.options?.name ?? '').trim() || 'Presentation', viewpoints = stepsBySelf(slate, layout, name, scenesOf(slate))
  const rest = Object.fromEntries(Object.entries(row).filter(([key]) => ![...MADE_OF_IT, 'quizzes', 'slateJSON', 'orientData', 'presentationData'].includes(key)))
  return { ...rest, name, ...(row.description !== undefined && { description: '' }), viewpoints, presentationData: like(row.presentationData ?? '', layout), orientData: like(row.orientData ?? '', roomOf(slate)),
    slateJSON: like(row.slateJSON ?? '', read(playerSlateCopy(slateOfDeck(slate, { viewpoints })))) }
}

/**
 * A stored presentation (its row, or a library version's deck) as somebody gets it who comes to the slate's quizzes unanswered:
 * its steps (unansweredDeck), its own copy of the slate and its layout, all made of the untried boards. The same row where the
 * slate has no graded quiz, and where the presentation tells nothing or has nothing of a quiz. slate: as they get it, with its options.
 */
export function rowUnanswered(stored, slate) {
  if (deckOfPast(stored, slate)) return presentedNow(stored, slate)
  if (!stored || !holdsGraded(slate)) return stored
  const untried = asStarted(slate), quizzes = gradedOn(untried), tells = telling(quizzes)
  // (its timetable by itself: a caption can say an answer, a hand can put a card where it belongs. Without it the presentation plays by its steps)
  const row = stored.timetable && !madeWithout({ timetable: stored.timetable }, untried, quizzes, tells) ? withoutTimetable(stored) : stored
  if (madeWithout(row, untried, quizzes, tells)) return withoutNotes(row)
  const { row: steps } = unansweredDeck(row, untried, quizzes)
  // (its questions each on a board of its own, where it is presented so; the slate itself draws them on one)
  const whole = playerSlateCopy(withoutWaitingNotes(slatePreview(untried), untried)), staged = slateOfDeck(untried, steps), copy = staged === untried ? whole : playerSlateCopy(staged)
  const layouts = [presentedSlateLayout, storedSlateLayout].map((of) => sanitizeLayout(of(untried)).layout), [layout] = layouts
  const made = {
    ...Object.fromEntries(Object.entries(steps).filter(([key]) => !MADE_OF_IT.includes(key))),
    ...(row.description !== undefined && { description: tells(row.description) ? '' : row.description }),
    // (one that tells nothing, as asked above; where these are other steps than it names, it goes as it goes out: withTimetable)
    ...(row.timetable !== undefined && { timetable: row.timetable }),
    ...(row.presentationData && { presentationData: like(row.presentationData, layout) }),
    ...(row.orientData && { orientData: like(row.orientData, roomOf(untried)) }),
    // (one that played as a drawing plays over the slate now)
    ...((row.slateJSON || row.svg) && { slateJSON: row.slateJSON && typeof row.slateJSON === 'object' ? read(copy) : copy }),
  }
  if (!drawnUntried(row, untried, quizzes, { layouts, copies: [copy, whole] })) return { ...made, viewpoints: reframed(steps.viewpoints, layout) }
  if (stepsUntried(row, { ...made, viewpoints: steps.viewpoints }, untried, quizzes, layouts)) return withoutAsides(withoutNotes(withoutPicture(row)), tells)
  // (its drawing shows the quizzes untried, and somebody changed its steps or an agent planned them: they play over it as they are made here)
  const { slateJSON: _copy, ...rest } = made, kept = Object.fromEntries(['svg', 'presentationData', 'orientData', 'slateJSON'].filter((key) => row[key] !== undefined).map((key) => [key, row[key]]))
  return { ...rest, ...kept, viewpoints: reframed(steps.viewpoints, row.presentationData ? read(row.presentationData) : layout) }
}
