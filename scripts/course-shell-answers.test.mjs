// What the first view of a slate or a course player holds, on the library's own courses: a note a board shows only once it
// is answered is neither drawn nor written in the page before the canvas takes over, and nothing else moves for it.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isDeepStrictEqual } from 'node:util'
import 'slateboxjs/workshops/behaviour'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { revealRule } from 'slateboxjs/workshops/model'
import { COURSE_SHELL, courseShellHtml, courseShellView } from '../web/app/server/first-load/course-shell.mjs'
import { SHELL_BOARD, canvasShellBoard, canvasShellBoardHtml } from '../web/app/server/first-load/canvas-shell-board.mjs'
import { courseSlateDoc } from '../web/app/server/learn/course-publish.mjs'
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
