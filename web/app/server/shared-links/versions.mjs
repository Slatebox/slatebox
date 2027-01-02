// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// What a shared link shows: the slate as it was when somebody said yes to sharing it (core.mjs). Made from the slate and
// one of its presentations, then never changed: a note added later is not in it. It holds only what the page, the player
// and the files draw. Nothing else of the slate goes in: no comments, no settings, no links to other slates, no speaker
// notes, no person's own photos, no note a board shows only once it is answered: answered or not, since the board can be
// cleared after the link was made, and nobody can answer it on a link. A quiz has no answer on it (unanswered.mjs). Pure: no Meteor.
import { slateOfDeck } from '../common/slate-of-deck.mjs'
import { slatePicture } from '../common/slate-picture.mjs'
import { drawnSlate } from '../actions/slate-view.mjs'
import { deckFileSteps } from '../actions/presentations.mjs'
import { problem } from '../actions/errors.mjs'
import { PLAYER_NOTES, PLAYER_NOTE_LINES, playerSlate, sanitizeBakedDeck, withPieces } from '../methods/presentationDeck.mjs'
import { decksWithoutHidden } from '../methods/hidden-decks.mjs'
import { withoutTheseNotes } from '../../imports/api/common/hidden-copy.mjs'
import { withoutPlaceWords } from '../../imports/api/common/design/empty-place.mjs'
import { stepGivenOut } from '../../imports/api/common/presentation-lift.mjs'
import { heldNotes, waitingNotes } from '../../imports/api/common/waiting-notes.mjs'
import { cameraDeck, isBakedDeck } from '../../imports/ui/components/presentations/presentationBake.mjs'
import { changedByHand } from '../../imports/ui/components/presentations/presentationPlan.mjs'
import { plainBackground } from '../../imports/api/common/svg-values.mjs'
import { askedCards, quizNotDrawn, unansweredDeck, unansweredSlate, unstyledQuiz } from './unanswered.mjs'

/** The largest slate copy and drawing a version keeps (characters of JSON): a published deck's limit. */
export const MAX_VERSION_JSON = 5_000_000
/** The most bytes of all a version keeps together: one database row holds 16 MB. */
export const MAX_VERSION_BYTES = 15 * 1024 * 1024
/** The words of a slate its page lists: so many letters of one note, and of all of them. */
export const MAX_PAGE_WORD = 600
export const MAX_PAGE_WORDS = 60_000
export const NOTHING_TO_SHARE = 'This slate has no notes to share yet.'
export const TOO_LARGE_TO_SHARE = 'This slate is too large for a link. Put the part you want to share on a slate of its own, and share that one.'
export const NO_DECK = 'This slate has no presentation yet. Make one first, or share it without the presentation and PowerPoint.'
export const QUIZ_NOT_DRAWN = 'A quiz on this slate cannot be shown without the answers that lie on it, so there is no link yet. Move its answers back where they started, then share again.'
export const DECK_NOT_READY = 'This presentation is an older one. Press Present once to prepare it, then share again.'

// Saves that change nothing a link shows: the window somebody last had the slate open in, and who may open the slate.
const UNSEEN = ['options.viewPort', 'options.isPublic', 'options.isUnlisted', 'options.isPrivate']
const unseen = (touch) => !touch.all && !touch.properties?.length && (touch.fields || []).every((path) => UNSEEN.some((field) => path === field || path.startsWith(`${field}.`)))

/**
 * The revision that last changed what a link shows. Opening a slate on another screen is a save too (its window), and a
 * link is no older for it. Read from the slate's own list of recent saves; past what that remembers, its own revision.
 */
export function shownRevision(slate) {
  const saves = new Map((slate?.recentTouches || []).map((touch) => [touch.revision, touch]))
  let revision = slate?.revision ?? 0
  while (saves.has(revision) && unseen(saves.get(revision))) revision -= 1
  return revision
}

/** How many notes show a person's own photo, which a shared link leaves out. */
export const photosIn = (slate) => (Array.isArray(slate?.nodes) ? slate.nodes : []).filter((node) => node?.options?.image && !node.options.styleRole).length

/** Which presentation a version was made from, so a later one is seen as newer. */
export const deckKeyOf = (row) => (row ? `${row._id ?? ''}:${row.version ?? 1}:${+new Date(row.updated ?? row.timestamp ?? 0) || 0}` : null)

/**
 * The deck as the player plays it over the version's own slate copy, or null when it can't be played: a styled deck as it
 * was saved, any other as the camera over the notes. The ways into other slates (a drill step) are left out, and so are the
 * names of the steps and whose words they are, which their author's own pages alone know (stepGivenOut).
 */
function playedDeck(row, slateJSON) {
  if (isBakedDeck(row.deck)) {
    const { stack: _otherSlates, learn: _course, ...own } = { ...row.deck, steps: row.deck.steps.map(stepGivenOut) }
    return sanitizeBakedDeck(own)
  }
  if (!Array.isArray(row.viewpoints) || !row.viewpoints.length) return null
  const { version, style, decor, steps } = cameraDeck(slateJSON, row.viewpoints.map(stepGivenOut))
  return steps.length ? { version, style, decor, steps } : null
}

/**
 * The presentation as its audience has it: with its captions switched off (Show narratives in scenes), without the words of
 * its steps, which nobody is shown then. They are in nothing a link holds: not on its page, not in what the player is sent,
 * not in the PowerPoint file, not in a copy.
 */
function asShown(row) {
  if (!row || row.showNarrative === true) return row
  const unsaid = (steps) => (Array.isArray(steps) ? steps.map((step) => (step && typeof step === 'object' ? { ...step, kicker: '', caption: '', narrative: '' } : step)) : steps)
  return { ...row, viewpoints: unsaid(row.viewpoints), ...(row.deck && { deck: { ...row.deck, steps: unsaid(row.deck.steps) } }) }
}

/** What the drawing leaves out of a large slate (one picture holds so many notes and lines: mcp/slate-view.mjs): { notes, lines }, each { shown, of }, or null when it has them all. */
function missingIn(view, nodes) {
  const ids = new Set(nodes.map((node) => String(node.options.id)))
  const lines = new Set(nodes.flatMap((node) => (node.relationships?.associations || []).filter((line) => ids.has(String(line?.parentId)) && ids.has(String(line?.childId))).map((line) => (line.id ? `id:${line.id}` : `${line.parentId}->${line.childId}`))))
  const out = { notes: { shown: view.nodes.length, of: ids.size }, lines: { shown: view.lines.length, of: lines.size } }
  return Object.values(out).some(({ shown, of }) => shown < of) ? out : null
}

const fits = (nodes) => nodes.length <= PLAYER_NOTES && !nodes.some((node) => node.relationships?.associations?.length > PLAYER_NOTE_LINES)

/** The slate as every file draws it: a design's place that still waits for a photo without its words, and without the lines that end on what is left out, which have words of their own. */
function asDrawn(slate, hidden) {
  const shown = withoutPlaceWords(drawnSlate(slate, hidden, { ground: 'all' })), stay = new Set((shown.nodes || []).map((node) => node?.options?.id))
  return withoutTheseNotes(shown, new Set((slate.nodes || []).map((node) => node?.options?.id).filter((id) => !stay.has(id))))
}

/** A presentation whose steps show none of these notes. */
function stepsWithout(row, ids) {
  if (!row || !ids.size) return row
  const less = (steps) => (Array.isArray(steps) ? steps.map((step) => (Array.isArray(step?.nodeIds) ? { ...step, nodeIds: step.nodeIds.filter((id) => !ids.has(id)) } : step)) : steps)
  return { ...row, viewpoints: less(row.viewpoints), ...(row.deck && { deck: { ...row.deck, steps: less(row.deck.steps) } }) }
}

/**
 * slate: the slate as stored (its values plain, common/plain-stored.mjs). row: the presentation to share with it, or null.
 * → { name, slate, picture, page, deck, slides, background, photos, shortened, missing, waiting, cleared, untold } (cleared: whether a quiz on it has an answer that is left out; untold: whether steps, titles or captions made around a quiz are left out, since they could say an answer; shortened: how many notes have only the beginning of their words in the copy; missing: what the drawing leaves out of a large slate (missingIn); waiting: how many notes a board shows only once it is answered; slate and picture as JSON; page is all the link's page
 * shows of them, so opening it reads neither), or a refusal is thrown.
 */
export async function versionContent({ slate: given, row: kept = null }) {
  // (comments are not part of the copy, and no step counts them)
  const comments = new Set((given.nodes || []).filter((node) => node?.options?.isComment === true).map((node) => node.options.id)), stored = withoutTheseNotes(given, comments)
  const untried = unansweredSlate(stored), { slate, left: plainer } = unstyledQuiz(untried)
  // (a presentation planned while the board was answered says the words of those notes itself)
  const { row, left: shorter } = unansweredDeck(asShown(decksWithoutHidden([stepsWithout(kept, comments)], untried, { ever: true })[0]), slate)
  const drawn = asDrawn(slate, heldNotes(slate))
  if (quizNotDrawn(stored, untried, drawn, () => drawnSlate(stored, undefined, { ground: 'all' }))) throw problem(409, 'quiz_not_drawn', QUIZ_NOT_DRAWN)
  // The copy has every note and line of the slate, or there is no link: a visitor's own copy would lack the others without a
  // word, and a step of the presentation would show nothing.
  const nodes = (drawn.nodes || []).filter((node) => node?.options?.id != null)
  if (!fits(nodes)) throw problem(413, 'too_large', TOO_LARGE_TO_SHARE)
  // the picture every file the server makes is drawn from, with the whole of each note's words
  const view = await slatePicture(drawn)
  if (!view.nodes.length) throw problem(422, 'empty', NOTHING_TO_SHARE)
  const { slateJSON: copied, shortened } = playerSlate(drawn) ?? {}
  // (a design in several sizes says so, as a published one: a visitor gets each piece once, in the size for their screen)
  const slateJSON = withPieces(copied, drawn)
  const picture = JSON.stringify(view)
  if (!slateJSON || slateJSON.length > MAX_VERSION_JSON || picture.length > MAX_VERSION_JSON) throw problem(413, 'too_large', TOO_LARGE_TO_SHARE)
  const name = String(slate.options?.name || '').trim().slice(0, 200) || 'Untitled slate'
  const out = { name, slate: slateJSON, picture, background: plainBackground(drawn.options?.containerStyle?.backgroundColor) || null, photos: photosIn(drawn), shortened: shortened.notes, missing: missingIn(view, nodes), waiting: drawn.waiting || 0, cleared: untried !== stored, untold: plainer || shorter, noteIds: drawn.nodes.flatMap((node) => (node?.options?.id == null ? [] : [String(node.options.id)])), untried: askedCards(slate), page: { words: wordsOf(view), steps: [] }, deck: null, slides: null }
  if (!row) return whole(out)
  // (a quiz is presented one question at a time, each on a board of its own: the presentation has a drawing of its own then)
  const staged = slateOfDeck(slate, row), asked = staged === slate ? null : asDrawn(staged, heldNotes(slate))
  if (asked && !fits(asked.nodes)) throw problem(413, 'too_large', TOO_LARGE_TO_SHARE)
  const playedJSON = asked ? playerSlate(asked)?.slateJSON : slateJSON
  if (!playedJSON || playedJSON.length > MAX_VERSION_JSON) throw problem(413, 'too_large', TOO_LARGE_TO_SHARE)
  const deck = playedDeck(row, playedJSON)
  if (!deck) throw problem(409, 'presentation_not_ready', DECK_NOT_READY)
  out.deck = {
    name: String(row.name || '').slice(0, 200) || name,
    // the style as the deck wears it, made safe with it (a person's own background picture is not in it)
    style: deck.style ?? null,
    showNarrative: row.showNarrative === true,
    // (what its steps say stands over the stage, where the presentation wears no style: published-deck.mjs)
    ...(row.stepWords === true && { words: true }),
    // (steps somebody changed play as they made them; any other design goes page by page: designPlay.mjs)
    byHand: changedByHand(row),
    deck,
    ...(asked && { slate: playedJSON }),
  }
  // each slide's frame and words for the PowerPoint file, and nothing of what the presenter says
  out.slides = { steps: deckFileSteps(row, asked ?? drawn), ...(asked && { picture: JSON.stringify(await slatePicture(asked)) }) }
  if (JSON.stringify(out.slides).length > MAX_VERSION_JSON) throw problem(413, 'too_large', TOO_LARGE_TO_SHARE)
  out.page.steps = deck.steps.map((step) => ({ kicker: String(step.kicker || ''), caption: String(step.narrative || '') }))
  return whole(out)
}

/** What of these notes a board hides now: a link that shows one of them is shut until it is brought up to date (core.mjs open). */
export const hiddenNow = (slate) => [...waitingNotes({ ...slate, nodes: [] })].map(String)

function whole(out) {
  const bytes = Buffer.byteLength(out.slate) + Buffer.byteLength(out.picture) + Buffer.byteLength(JSON.stringify([out.deck, out.slides, out.page]))
  if (bytes > MAX_VERSION_BYTES) throw problem(413, 'too_large', TOO_LARGE_TO_SHARE)
  return out
}

/**
 * The version as the published player takes a deck (presentations.forPlayer's presentation), or null without one. It says
 * nothing of who made it, and nothing plays by itself.
 */
export function playerRow(version) {
  if (!version?.deck?.deck) return null
  const { name, style, showNarrative, words, byHand, deck } = version.deck
  return { name, style, deck, viewpoints: deck.steps, ...(words && { stepWords: true }), ...(byHand && { viewpointsManuallyChanged: { updated: [true], deleted: [] } }), slateJSON: version.deck.slate ?? version.slate, background: version.background, showNarrative, isPublished: true, isPublic: false, isEmbedded: false, autoplayOnPublish: false, playOnHover: false }
}

/** The words on the drawing in reading order, for a screen reader and an agent, each once: as many as a page lists. */
export function wordsOf(picture, { max = 400 } = {}) {
  const line = (text) => {
    const said = String(text || '').slice(0, MAX_PAGE_WORD * 4).replace(/\s+/g, ' ').trim()
    return said.length > MAX_PAGE_WORD ? `${said.slice(0, MAX_PAGE_WORD - 1).toWellFormed().trimEnd()}…` : said
  }
  const notes = (picture?.nodes || []).map((node) => ({ x: node.x, row: Math.round(node.y / 40), text: line(node.text) })).filter((node) => node.text).sort((a, b) => a.row - b.row || a.x - b.x)
  const out = []
  let left = MAX_PAGE_WORDS
  for (const text of new Set(notes.map((node) => node.text))) {
    if (out.length === max || text.length > left) break
    out.push(text)
    left -= text.length
  }
  return out
}
