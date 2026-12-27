// How big a library course is, from its own data, and the check that a board is drawn when a move needs it.
//
// Since 0a2c190024 (2026-12-13) the course player draws a board just before the camera moves to a stop that shows it, so
// the notes on the page at the first stop are no longer the whole course. Specs that need a really big course
// (course-player-perf, learn-view-cull) read its size here, from the same compile the library publishes.
import { expect } from '@playwright/test'
import { LIBRARY_COURSES } from '../../web/app/imports/api/common/learn/library-courses/index.mjs'
import { openingFirst } from '../../web/app/imports/api/common/learn/course-opening.mjs'
import { compiledCourse } from '../../web/app/server/learn/course-pack.mjs'
import { slatePreview } from '../../web/app/imports/api/common/slate-preview.mjs'

/** The library course a player address plays (/library/<slug>/play), or `usual` (the player harness names none). */
export const courseSlug = (path, usual) => /\/library\/([^/?#]+)\/play/.exec(path)?.[1] || usual

/** The notes a board makes on its slate, laid out by the engine from its model alone. */
function boardNotes(board) {
  const made = slatePreview({ nodes: [], options: {}, creative: { model: { kind: 'workshop', workshop: board.model } } })
  if (!made.drawnFromModel) throw new Error(`The board ${board.id} could not be laid out.`)
  return made.nodes.length
}

/**
 * The course's root slate in numbers: `own` (the slate's own notes, all on the page from the start), `boards`
 * ([{ id, scope, notes }]) and `notes`, all of them together. A board's kit may draw a few more than `notes` says.
 * `steps`: the stops as the player walks them, the question that opens the course first (course-opening.mjs).
 */
export function courseNotes(slug) {
  const entry = LIBRARY_COURSES.find((one) => one.slug === slug)
  if (!entry) throw new Error(`The library has no course ${slug}.`)
  const { slates, tour } = compiledCourse(entry)
  const [slate] = slates
  const boards = slate.boards.map((board) => ({ id: board.id, scope: board.scope, notes: boardNotes(board) }))
  return { slug, own: slate.nodes.length, boards, notes: slate.nodes.length + boards.reduce((sum, board) => sum + board.notes, 0), steps: openingFirst(tour).steps }
}

const stopBoard = (step) => step?.gate?.component || step?.boards?.[0] || null

/** The first stop with a board whose stop before has none, so Next is free there. → { before, stop, board } */
export function boardAhead(course) {
  const at = course.steps.findIndex((step, i) => i > 0 && stopBoard(step) && !stopBoard(course.steps[i - 1]))
  if (at < 0) throw new Error(`${course.slug} has no board with a free stop before it.`)
  return { before: course.steps[at - 1].id, stop: course.steps[at].id, board: course.boards.find((board) => board.id === stopBoard(course.steps[at])) }
}

const notesOf = (page, scope) => page.evaluate((scope) => {
  const own = document.querySelector('.sbp-host').sbpSlate.nodes.allNodes.filter((note) => String(note.options.id).startsWith(`${scope}:`))
  return { made: own.length, laidOut: own.filter((note) => { const g = note.svgGroup?.node; return g && !g.hasAttribute('data-sb-culled') && g.getBoundingClientRect().width > 0 }).length }
}, scope)

/** On the stop before a board: the board is not drawn; Next goes to it, and it is there with every note; the last one is not. */
export async function expectDrawnOnTheWay(page, course) {
  const { stop, board } = boardAhead(course)
  const last = course.boards.at(-1)
  expect(last.id, 'another board, far from this stop').not.toBe(board.id)
  expect((await notesOf(page, board.scope)).made, 'a board not yet reached is not drawn').toBe(0)
  const here = () => new URL(page.url()).searchParams.get('step')
  // a stop may have a few camera beats: Next goes through them first
  for (let i = 0; i < 8 && here() !== stop; i++) {
    await page.locator('[data-learn-next]').first().click({ timeout: 15000, force: true })
    await page.waitForTimeout(1500)
  }
  expect(here(), 'Next leads to the stop with the board').toBe(stop)
  await expect.poll(async () => (await notesOf(page, board.scope)).laidOut, { message: 'the board is drawn once its move needs it', timeout: 30000 }).toBeGreaterThanOrEqual(board.notes)
  expect((await notesOf(page, last.scope)).made, 'a board no move needed yet is still not drawn').toBe(0)
}
