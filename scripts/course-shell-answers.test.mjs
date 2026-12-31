// What the first view of a slate or a course player holds, on the library's own courses: a note a board shows only once it
// is answered is neither drawn nor written in the page before the canvas takes over, and nothing else moves for it.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isDeepStrictEqual } from 'node:util'
import 'slateboxjs/workshops/behaviour'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { revealRule } from 'slateboxjs/workshops/model'
import { COURSE_SHELL, courseShellHtml, courseShellView } from '../web/app/server/first-load/course-shell.mjs'
import { createCourseShellReader } from '../web/app/server/first-load/course-shell-read.mjs'
import { SHELL_BOARD, canvasShellBoard, canvasShellBoardHtml } from '../web/app/server/first-load/canvas-shell-board.mjs'
import { courseSlateDoc } from '../web/app/server/learn/course-publish.mjs'
import { courseSlateId } from '../web/app/server/learn/course-mark.mjs'
import { compiledCourse } from '../web/app/server/learn/course-pack.mjs'
import { courseSlateBoards } from '../web/app/server/methods/presentationStepSlateRead.mjs'
import { LIBRARY_COURSES } from '../web/app/imports/api/common/learn/library-courses/index.mjs'

const plain = (text) => String(text ?? '').replace(/\s+/g, ' ').trim()
const slates = LIBRARY_COURSES.flatMap((entry) => {
  const compiled = compiledCourse(entry)
  return compiled.slates.map((slate) => {
    const doc = courseSlateDoc(slate, { ids: { slateId: 'c', shareId: 'c' }, itemId: 'i', version: 1, now: 0, applyPlan: applyPlanToJSON })
    const boards = courseSlateBoards(doc)
    const ids = new Set(boards.flatMap((board) => revealRule(board.model)?.notes || []))
    return { entry, compiled, doc, boards, ids, held: doc.nodes.filter((node) => ids.has(node.options.id)) }
  })
}).filter((one) => one.held.length)

test('the library has courses with such notes', () => assert.ok(slates.reduce((n, one) => n + one.held.length, 0) > 20))

// The shell's notes carry no id: one of these is known by its words.
const isHeld = (held) => { const said = new Set(held.map(({ options: o }) => plain(o.text))); return (note) => said.has(plain(note.text)) }
const wordsOf = (html) => plain(html.replace(/<[^>]*>/g, ' '))

test('a course player opened on any stop holds none of them, and everything else stands where it did', () => {
  let left = 0
  for (const { entry, compiled, doc, boards, held } of slates) {
    const slate = { options: { containerStyle: doc.options.containerStyle || {} }, nodes: doc.nodes }
    const open = (step, rules) => courseShellView({ title: entry.title, minutes: 40, tour: compiled.tour, script: entry.script, slate, boards: rules, search: `?step=${step}` })
    const noRules = boards.map((board) => ({ ...board, model: { ...board.model, behaviour: undefined } }))
    for (const { id } of compiled.tour.steps) {
      const view = open(id, boards), all = open(id, noRules), at = `${entry.slug} ${id}`
      for (const area of ['wide', 'phone']) {
        assert.equal(Boolean(view[area]), Boolean(all[area]), at)
        if (!all[area]) continue
        const gone = all[area].notes.filter(isHeld(held))
        left += gone.length
        // (a stop with more notes than the first view draws has room for others then: the rest still stand where they did)
        const rest = all[area].notes.filter((note) => !gone.includes(note)), full = all[area].notes.length === COURSE_SHELL.maxNotes
        const notes = full ? view[area].notes.filter((note) => rest.some((was) => isDeepStrictEqual(was, note))) : view[area].notes
        assert.deepEqual({ ...view[area], notes }, { ...all[area], notes: rest }, `${at} ${area}`)
        assert.equal(view[area].notes.filter(isHeld(held)).length, 0, `${at} ${area}`)
        if (!gone.length) continue
        const said = wordsOf(courseShellHtml({ ...view, slug: entry.slug }))
        for (const note of gone) assert.ok(!said.includes(plain(note.text)), `${at} ${area}: ${note.text}`)
      }
    }
  }
  assert.ok(left > 20, `${left} drawn without the rule`)
})

// (a board somebody has used: each of its answers somewhere)
const used = (board) => {
  if (board.kind === 'axis') return { ...board, cards: board.cards.map((card) => (card.at === undefined ? { ...card, laneId: board.lanes[0].id, at: (board.axis.min + board.axis.max) / 2 } : card)) }
  const tray = board.quiz?.tray, lane = board.lanes.find(({ id }) => id !== tray)
  return tray ? { ...board, cards: board.cards.map((card) => (card.laneId === tray ? { ...card, laneId: board.quiz.questions?.find((question) => question.cards?.includes(card.id))?.lanes?.[0] ?? lane.id } : card)) } : board
}
const usedSlate = (slate) => {
  const one = (record) => (record?.model?.workshop ? { ...record, model: { ...record.model, workshop: used(record.model.workshop) } } : record)
  return { ...slate, creative: one(slate.creative), ...(slate.boards && { boards: Object.fromEntries(Object.entries(slate.boards).map(([id, record]) => [id, one(record)])) }) }
}

test('a course player opens on its boards as a learner starts them', async () => {
  let moved = 0, drawn = 0
  for (const { entry, compiled, doc: { ...doc }, boards } of slates) {
    doc._id = courseSlateId('i', 1, doc.options.learn.key)
    const readerOf = (slate) => createCourseShellReader({
      findItem: async () => ({ _id: 'i', kind: 'course', status: 'published', title: entry.title, publishedVersion: 1 }),
      findVersion: async () => ({ content: { kind: 'course', course: { minutes: 40 }, script: entry.script }, compiled: { presentationId: 'p', slates: Object.fromEntries(compiled.slates.map(({ key }) => [key, { shareId: 'c' }])) } }),
      findDeck: async () => ({ deck: compiled.tour }), findSlate: async () => slate,
    })
    const after = usedSlate(doc), first = readerOf(doc), then = readerOf(after)
    if (!isDeepStrictEqual(courseSlateBoards(after), boards)) moved += 1
    for (const { id } of compiled.tour.steps) {
      const view = await first.read(entry.slug, `?step=${id}`)
      drawn += Boolean(view.wide)
      assert.ok(isDeepStrictEqual(await then.read(entry.slug, `?step=${id}`), view), `${entry.slug} ${id}`)
    }
  }
  assert.ok(moved > 10 && drawn > 500, `${moved} slates, ${drawn} stops drawn`)
})

test('a public copy of a stop with such a note holds none of them either, framed as the canvas frames it', () => {
  let left = 0
  for (const { entry, doc, held } of slates) for (const one of held) {
    const near = ({ options: o }) => Math.abs(o.xPos - one.options.xPos) < 2000 && Math.abs(o.yPos - one.options.yPos) < 2000
    const copy = { ...doc, nodes: doc.nodes.filter(near), options: { ...doc.options, isPublic: true, isUnlisted: false } }
    const board = canvasShellBoard(copy), all = canvasShellBoard(JSON.parse(JSON.stringify(copy, (key, value) => (key === 'rules' && Array.isArray(value) ? value.filter((rule) => rule.kind !== 'reveal') : value))))
    const gone = all.notes.filter(isHeld(held))
    left += gone.length
    const { notes, phone: _p, ...frame } = board, { notes: was, phone: _q, ...frameWas } = all
    assert.deepEqual(frame, frameWas, entry.slug)
    assert.equal(notes.filter(isHeld(held)).length, 0, entry.slug)
    if (was.length < SHELL_BOARD.maxNotes) assert.deepEqual(notes, was.filter((note) => !gone.includes(note)), entry.slug)
    assert.ok(!wordsOf(canvasShellBoardHtml(board)).includes(plain(one.options.text)), entry.slug)
  }
  assert.ok(left > 20, `${left} drawn without the rule`)
})
