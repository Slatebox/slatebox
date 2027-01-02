// The slate as its canvas shows it, for an app that draws it and changes nothing (slates.get with drawn: the phone app). A
// board's columns and cards are kept in its model, never among the slate's notes, so `document` (include=full) has none of
// them; here they are notes, each where the canvas has it: a plan, a budget, a pipeline, a nested board, a sheet and a
// timeline by the kit that draws them there, every other board and map by the engine's own drawing.
// It is not the slate: `document` stays what it was, and no write takes this one.
// What a board keeps back until it is answered is left out for everyone, with every line that ends on it, as the canvas
// leaves it out for everyone (waiting-notes.mjs). Whoever only reads was given the slate without those notes already.
import 'slateboxjs/workshops/behaviour'
import 'slateboxjs/workshops/rules'
import { workshopScopedId, workshopStandInId, workshopToSlate } from 'slateboxjs/workshops/model'
import { toSlateDocument } from 'slateboxjs/operations'
import { kitFor } from 'slateboxjs/boards'
import 'slateboxjs/boards/nest'
import 'slateboxjs/boards/grid'
import 'slateboxjs/boards/axis'
import { slatePreview } from '../../imports/api/common/slate-preview.mjs'
import { waitingIn, withoutTheseNotes } from '../../imports/api/common/hidden-copy.mjs'
import { waitingNotes } from '../../imports/api/common/waiting-notes.mjs'
import { KIT_BOARD_KINDS } from '../../imports/api/common/workshop-phone-view.mjs'
import { groundOf, isPainted, noteWordsOn } from '../../imports/ui/common/boardGround.mjs'
import { boardPaint } from './board-paint.mjs'

const isColumn = (node) => node.options.id.startsWith('column-')

/** A board as its canvas shows it: its columns, what is painted on them (board-paint.mjs), then its names and cards. No grips: nothing here can be held. */
function boardNotes(stored, { origin, style, scope, beside = [], ground }) {
  // (how everyone answered is handed in where it may be seen, never read from the board)
  const { tally: _tally, ...workshop } = stored ?? {}
  const kit = KIT_BOARD_KINDS.includes(workshop?.kind) ? kitFor(workshop.kind) : null
  const nodes = (kit ? kit.notes(workshop, {}, origin, style) : workshopToSlate(workshop, { native: true, origin, style }).nodes).filter((node) => !node.options.id.startsWith('handle-'))
  const ends = nodes.map(({ options }) => [options.xPos + options.width - origin.x, options.yPos + options.height - origin.y])
  const size = kit ? kit.places(workshop, {}) : { width: Math.max(...ends.map(([right]) => right)), height: Math.max(...ends.map(([, bottom]) => bottom)) }
  const columns = nodes.filter(isColumn), places = columns.map(({ options: { xPos, yPos, width, height } }) => [xPos - origin.x, yPos - origin.y, xPos - origin.x + width, yPos - origin.y + height])
  const whole = [...columns, ...boardPaint(workshop, { origin, style, size, kit, columns: places, painted: places.filter((_, i) => isPainted(columns[i].options.backgroundColor)), ground }), ...nodes.filter((node) => !isColumn(node))]
  // named as the canvas names them: in the board's scope, and another name where a note of the slate has this one
  const theirs = new Set(beside), used = new Set(whole.map((node) => node.options.id))
  const named = (id) => (theirs.has(id) ? workshopStandInId(id, (other) => theirs.has(other) || used.has(other)) : workshopScopedId(id, scope))
  return whole.map((node) => ({ options: { ...node.options, id: named(node.options.id) },
    relationships: { ...node.relationships, associations: node.relationships.associations.map((line) => ({ ...line, ...(line.id !== undefined && { id: workshopScopedId(line.id, scope) }), parentId: named(line.parentId), childId: named(line.childId) })) } }))
}

/** What a tree's branches and a plan's arrows say, as lines from card to card: for a file that holds notes and lines and no drawing. */
function withCardLines(nodes, workshop, scope) {
  const from = (card) => (workshop.kind === 'nest' ? [card.parentId].filter(Boolean) : card.dependsOn ?? []), arrow = workshop.kind !== 'nest'
  const id = (card) => workshopScopedId(`card-${card}`, scope), there = new Set(nodes.map((node) => node.options.id)), lines = new Map()
  for (const card of workshop.cards) for (const parent of from(card)) if (there.has(id(parent)) && there.has(id(card.id))) {
    lines.set(id(parent), [...(lines.get(id(parent)) ?? []), { id: workshopScopedId(`line-${parent}-${card.id}`, scope), parentId: id(parent), childId: id(card.id), lineColor: '#667872', lineWidth: 2, showChildArrow: arrow, showParentArrow: false }])
  }
  return nodes.filter((node) => !node.options.svgContent).map((node) => (lines.has(node.options.id) ? { ...node, relationships: { ...node.relationships, associations: [...node.relationships.associations, ...lines.get(node.options.id)] } } : node))
}
const LINED = new Set(['nest', 'launch-plan', 'hiring-plan'])

/**
 * A slate's notes for a picture or a file of it (actions/slate-view.mjs drawnSlate): a board that a kit draws (a plan, a budget, a
 * tree, a timeline) as its canvas shows it, every other board as its columns and cards. Nothing is left out yet of what waits.
 * asLines: a tree's branches and a plan's arrows as lines between its cards, not as a drawing. ground: how much of the slate's
 * background the picture shows, 'all', 'file', 'color' (boardGround.mjs groundOf) or 'none'.
 */
export function picturedSlate(slate, { asLines = false, ground: shown = 'file' } = {}) {
  const ground = shown === 'none' ? null : groundOf(slate.options?.containerStyle, shown)
  return slatePreview(slate, { boardNotes: (workshop, more) => {
    if (!KIT_BOARD_KINDS.includes(workshop?.kind)) return ground ? noteWordsOn(workshopToSlate(workshop, { native: true, ...more }).nodes, ground) : null
    const nodes = noteWordsOn(boardNotes(workshop, { ...more, ground }), ground)
    return asLines && LINED.has(workshop.kind) ? withCardLines(nodes, workshop, more.scope) : nodes
  } })
}

/** { options, nodes, shareId }, as the engine loads it, of a slate as this reader has it (slateForReader). */
export function drawnDocument(slate) {
  const ground = groundOf(slate.options?.containerStyle), drawn = slatePreview(slate, { boardNotes: (workshop, more) => noteWordsOn(boardNotes(workshop, { ...more, ground }), ground) })
  return toSlateDocument(waitingNotes(slate).size ? withoutTheseNotes(drawn, waitingIn(slatePreview(slate))) : drawn)
}
