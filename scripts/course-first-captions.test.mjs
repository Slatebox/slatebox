// A course's first screen, drawn by the server from the fields it reads, treats a style's words as a public slate's first screen does.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import 'slateboxjs/workshops/behaviour'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { revealRule } from 'slateboxjs/workshops/model'
import { courseShellHtml, courseShellView } from '../web/app/server/first-load/course-shell.mjs'
import { createCourseShellReader } from '../web/app/server/first-load/course-shell-read.mjs'
import { courseSlateDoc } from '../web/app/server/learn/course-publish.mjs'
import { courseSlateId } from '../web/app/server/learn/course-mark.mjs'
import { compiledCourse } from '../web/app/server/learn/course-pack.mjs'
import { courseSlateBoards } from '../web/app/server/methods/presentationStepSlateRead.mjs'
import { LIBRARY_COURSES } from '../web/app/imports/api/common/learn/library-courses/index.mjs'

/** A document as the database reads it with those fields: only them, in every row of a list. */
function withFields(doc, fields) {
  const tree = { _id: true }
  for (const path of Object.keys(fields)) { const keys = path.split('.'), last = keys.pop(); keys.reduce((at, key) => (at[key] ||= {}), tree)[last] = true }
  const read = (value, want) => {
    if (want === true) return value
    if (Array.isArray(value)) return value.filter((one) => one && typeof one === 'object').map((one) => read(one, want))
    if (!value || typeof value !== 'object') return undefined
    return Object.fromEntries(Object.keys(want).filter((key) => key in value).map((key) => [key, read(value[key], want[key])]).filter(([, one]) => one !== undefined))
  }
  return read(JSON.parse(JSON.stringify(doc)), tree)
}

const COURSES = LIBRARY_COURSES.map((entry) => {
  const compiled = compiledCourse(entry)
  return { entry, compiled, docs: compiled.slates.map((slate) => ({ key: slate.key, doc: courseSlateDoc(slate, { ids: { slateId: courseSlateId('i', 1, slate.key), shareId: slate.key }, itemId: 'i', version: 1, now: 0, applyPlan: applyPlanToJSON }) })) }
})
const drawn = ({ entry, compiled }, doc, step) => courseShellView({ title: entry.title, minutes: 40, tour: compiled.tour, script: entry.script, search: `?step=${step}`,
  slate: { options: { containerStyle: doc.options.containerStyle || {} }, nodes: doc.nodes }, boards: courseSlateBoards(doc) })
/** The page's own way: the course read by its address, its slate with the fields asked for. */
const opened = (course, docs, step) => createCourseShellReader({
  findItem: async () => ({ _id: 'i', slug: course.entry.slug, kind: 'course', status: 'published', title: course.entry.title, publishedVersion: 1 }),
  findVersion: async () => ({ content: { kind: 'course', script: course.entry.script, course: { minutes: 40 } }, compiled: { presentationId: 'p', slates: Object.fromEntries(docs.map(({ key }) => [key, { shareId: key }])) } }),
  findDeck: async () => ({ deck: course.compiled.tour }),
  findSlate: async (shareId, fields) => { const one = docs.find(({ key }) => key === shareId); return one ? withFields(one.doc, fields) : null },
}).read(course.entry.slug, `?step=${step}`)

// a stop further in, on the course's own slate, with one more note in its middle
async function withNote(options, pick = () => true) {
  for (const course of COURSES) for (const { key, doc } of course.docs) for (const step of course.compiled.tour.steps.slice(1)) {
    if ((step.slate || course.compiled.tour.steps[0].slate) !== key || !pick({ doc, step })) continue
    const view = drawn(course, doc, step.id)
    if (!view?.wide || view.wide.notes.length > 50) continue
    const b = step.box, more = typeof options === 'function' ? options({ doc, step }) : options
    const note = { options: { id: 'extra-note', xPos: b.x + b.width / 2 - 40, yPos: b.y + b.height / 2 - 20, width: 80, height: 40, fontSize: 14, ...more }, relationships: { associations: [] } }
    const docs = course.docs.map((one) => (one.key === key ? { key, doc: { ...doc, nodes: [...doc.nodes, note] } } : one))
    return { view: await opened(course, docs, step.id), slug: course.entry.slug }
  }
  throw new Error('no such stop')
}
const page = ({ view, slug }) => courseShellHtml({ ...view, slug })

test('a style\'s words on a course\'s first screen', async () => {
  const held = (doc) => { const ids = new Set(courseSlateBoards(doc).flatMap((board) => revealRule(board.model)?.notes || [])); return doc.nodes.find((node) => ids.has(node.options.id) && String(node.options.text || '').length > 40) }
  let words = ''
  const one = await withNote(({ doc }) => { words = String(held(doc).options.text).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim(); return { text: words, styleRole: 'caption' } }, ({ doc }) => Boolean(held(doc)))
  assert.ok(words.length > 40)
  assert.ok(one.view.wide.notes.length > 0)
  assert.ok(!page(one).includes(words.slice(0, 40)))
  // the same words with no style's mark are the slate's own, and stay
  const said = (view) => [view.wide, view.phone].flatMap((area) => area?.notes || []).map((note) => note.text.replace(/\s+/g, ' ')).join(' ')
  const own = await withNote({ text: words }, ({ doc }) => Boolean(held(doc)))
  assert.equal(said(one.view).includes(words.slice(0, 40)), false)
  assert.equal(said(own.view).includes(words.slice(0, 40)), true)
})
