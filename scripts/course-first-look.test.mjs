// A course's first screen is drawn by the server from the fields it reads of the course slate, never the whole slate. Every
// stop is drawn as it would be from the whole one: the same list of note fields as a public slate's first screen, words in
// capitals, no border where the slate shows none, no gray box where a drawing belongs. Nothing a board still hides is in it,
// no answer and no reason, and the page stays small. Every stop of the library's own courses, as the server gives them.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import 'slateboxjs/workshops/behaviour'
import { DRAWN_NOTE_PATHS, SHELL_BOARD_FIELDS } from '../web/app/server/first-load/canvas-shell-board.mjs'
import { courseShellHtml, courseShellView } from '../web/app/server/first-load/course-shell.mjs'
import { SHELL_SLATE_FIELDS } from '../web/app/server/first-load/course-shell-read.mjs'
import { compiledCourse } from '../web/app/server/learn/course-pack.mjs'
import { waitingOn } from '../web/app/imports/api/common/waiting-notes.mjs'
import { LIBRARY_COURSES } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { courseAsGiven, withFields } from './lib/as-given.mjs'

/** The most any stop's first screen may add to its page, in characters: the heaviest of ours is just under 50,000. */
const MOST = 52000
const COURSES = LIBRARY_COURSES.map((entry) => ({ entry, ...courseAsGiven(entry), releases: compiledCourse(entry).releases }))
/** Each stop of a course, with the slate it stands on. */
const stopsOf = (course) => course.tour.steps.map((step) => ({ step, slate: course.slates.find(({ key }) => key === (step.slate || course.tour.steps[0].slate)) })).filter(({ slate }) => slate)
const drawn = (course, slate, step, { json, boards } = slate.shell) => courseShellView({ title: course.entry.title, minutes: 40, tour: course.tour, script: course.script, search: `?step=${step.id}`, slate: json, boards })
const plain = (text) => String(text ?? '').replace(/<[^>]*>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().toLowerCase()
/** What a page says, its notes' words and its markup both. */
const says = (view, slug) => `${plain([view.wide, view.phone].flatMap((area) => area?.notes || []).map((note) => note.text).join(' '))} ${plain(courseShellHtml({ ...view, slug }))}`

test('one list of note fields for a course and a public slate', () => {
  for (const path of DRAWN_NOTE_PATHS) assert.equal(SHELL_SLATE_FIELDS[path], 1, path)
  const notes = (fields) => Object.keys(fields).filter((path) => path.startsWith('nodes.')).sort()
  assert.deepEqual(notes(SHELL_SLATE_FIELDS), notes(SHELL_BOARD_FIELDS))
})

test('every stop is drawn from the fields read as it is from the whole slate, and its page stays small', () => {
  const wrong = [], sizes = []
  for (const course of COURSES) for (const { step, slate } of stopsOf(course)) {
    const whole = drawn(course, slate, step, slate), given = drawn(course, slate, step), name = `${course.entry.slug} ${step.id}`
    for (const area of ['wide', 'phone']) if (JSON.stringify(whole[area]) !== JSON.stringify(given[area])) wrong.push(`${name} ${area}`)
    sizes.push([courseShellHtml({ ...given, slug: course.entry.slug }).length, name])
  }
  sizes.sort((a, b) => b[0] - a[0])
  console.log(`${sizes.length} stops; the ten heaviest: ${sizes.slice(0, 10).map(([size, name]) => `${name} ${size}`).join(', ')}`)
  assert.ok(sizes.length > 400, `${sizes.length} stops`)
  assert.deepEqual(wrong.slice(0, 8), [], `${wrong.length} drawn otherwise`)
  assert.deepEqual(sizes.filter(([size]) => size >= MOST), [])
})

test('nothing a board still hides, no answer\'s explanation and no reason is in a first screen', () => {
  const wrong = []
  let kept = 0, held = 0
  for (const course of COURSES) for (const { step, slate } of stopsOf(course)) {
    const words = says(drawn(course, slate, step), course.entry.slug), name = `${course.entry.slug} ${step.id}`
    // (the words may stand on the slate for all to read as well: a lesson teaches what is asked after it)
    const waiting = new Set(slate.boards.flatMap((board) => waitingOn(board.model))), open = plain(slate.json.nodes.filter(({ options }) => !waiting.has(options.id)).map(({ options }) => options.text).join(' '))
    const secret = (text) => { const said = plain(text); return said.length > 24 && !open.includes(said) ? said : null }
    for (const { options } of slate.json.nodes) if (waiting.has(options.id) && secret(options.text)) { held += 1; if (words.includes(secret(options.text))) wrong.push(`${name}: the hidden note ${options.id}`) }
    for (const id of [step.gate?.component, ...(step.boards || [])]) {
      const { reveal, explain } = course.releases[id] || {}
      for (const text of [reveal, ...Object.values(explain || {})]) if (secret(text)) { kept += 1; if (words.includes(secret(text))) wrong.push(`${name}: ${String(text).slice(0, 60)}`) }
    }
  }
  console.log(`${kept} explanations and reasons, ${held} hidden notes looked for`)
  assert.ok(kept > 300, `${kept} looked for`)
  assert.deepEqual(wrong, [])
})

/** A stop further in with `more` notes in its middle, from the fields the server reads. */
function withNotes(more, { boards = (all) => all } = {}) {
  const course = COURSES[0], { step, slate } = stopsOf(course).slice(1).find((one) => { const view = drawn(course, one.slate, one.step); return view.wide && view.wide.notes.length < 40 })
  const b = step.box, row = (options, i) => ({ options: { id: `more-${i}`, xPos: b.x + b.width / 2 - 40, yPos: b.y + b.height / 2 - 20, width: 80, height: 40, fontSize: 14, ...options }, relationships: { associations: [] } })
  const doc = { ...slate.json, options: { ...slate.json.options }, nodes: [...slate.json.nodes, ...more.map(row)] }, read = withFields(doc, SHELL_SLATE_FIELDS)
  return drawn(course, slate, step, { json: { options: slate.shell.json.options, nodes: read.nodes }, boards: boards(slate.shell.boards) })
}

test('capitals, a border the slate does not show, the place of a drawing', () => {
  const view = withNotes([{ text: 'quiet words here', textTransform: 'uppercase' }, { text: 'no line around me', borderOpacity: 0, borderColor: '#ff0000', borderWidth: 4 }, { text: '', artwork: { fit: 'contain' }, svgContent: '<svg/>', backgroundColor: '#123456' }])
  const { notes } = view.wide
  assert.ok(notes.some((note) => note.text === 'QUIET WORDS HERE'))
  assert.ok(!courseShellHtml({ ...view, slug: 'a' }).includes('quiet words here'))
  assert.equal(notes.find((note) => note.text === 'no line around me').strokeWidth, 0)
  assert.ok(!notes.some((note) => note.fill === '#123456'), 'no gray box where a drawing belongs')
})

test('the look for hidden words finds them: a note is left out while its board hides it, and is there once nothing does', () => {
  const words = 'forty two percent of the harbor walls were rebuilt'
  const hiding = COURSES.flatMap(({ slates }) => slates.flatMap((slate) => slate.boards)).find((one) => waitingOn(one.model).length)
  assert.ok(hiding, 'a board of our courses that hides a note until it is answered')
  const id = 'held-note', board = JSON.parse(JSON.stringify(hiding).replaceAll(`"${waitingOn(hiding.model)[0]}"`, `"${id}"`))
  assert.ok(waitingOn(board.model).includes(id))
  assert.equal(says(withNotes([{ id, text: words }], { boards: (all) => [...all, { ...board, id: 'hides' }] }), 'a').includes(words), false)
  assert.equal(says(withNotes([{ id, text: words }]), 'a').includes(words), true, 'the same note with no board that hides it')
})
