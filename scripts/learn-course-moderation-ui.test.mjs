import './pay-sheet-render-hooks.mjs'
import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

// Public course moderation in the app (public courses u06): the course page's Report this course dialog, a course row's
// chips and decisions in Library review (Reported and New courses tabs), and the notice a hidden course's page shows.
// The real components render in jsdom (the pay sheet's render hooks: the app's JSX through babel, MUI's CommonJS build).

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const appImport = (name) => import(pathToFileURL(appRequire.resolve(name)).href)
const { JSDOM } = await appImport('jsdom')
const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'http://localhost/library/x', pretendToBeVisual: true })
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'HTMLInputElement', 'HTMLTextAreaElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MutationObserver', 'Event', 'CustomEvent', 'KeyboardEvent', 'MouseEvent', 'FocusEvent', 'InputEvent']) {
  Object.defineProperty(globalThis, k, { value: dom.window[k], configurable: true, writable: true })
}
dom.window.matchMedia = (query) => ({ matches: false, media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
globalThis.matchMedia = dom.window.matchMedia
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const React = (await import('app:react')).default
const { createRoot } = await import('app:react-dom/client')
const { act } = await import('app:react')
const dir = '../web/app/imports/ui/components/learn/coursePage/'
const { default: CourseReportDialog } = await import(new URL(dir + 'CourseReportDialog.jsx', import.meta.url).href)
const { default: CourseModerationBar } = await import(new URL(dir + 'CourseModerationBar.jsx', import.meta.url).href)
const { default: CourseChecking } = await import(new URL(dir + 'CourseChecking.jsx', import.meta.url).href)
const model = await import(new URL(dir + 'courseModeration.mjs', import.meta.url).href)

const roots = []
async function render(element) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  roots.push(root)
  await act(async () => { root.render(element) })
  return { host, rerender: (next) => act(async () => { root.render(next) }) }
}
// unmount every render (a dialog's focus trap keeps a timer until it is unmounted), then start from an empty page
async function clear() {
  for (const root of roots.splice(0)) await act(async () => root.unmount())
  document.body.innerHTML = ''
}
after(async () => {
  await clear()
  dom.window.close()
})
const click = (node) => act(async () => { node.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })) })
const type = async (node, value) => {
  const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(node), 'value').set
  await act(async () => { setter.call(node, value); node.dispatchEvent(new dom.window.Event('input', { bubbles: true })) })
}
const buttons = (root = document) => [...root.querySelectorAll('button')].map((b) => b.textContent.trim())

test('Report this course: pick a reason (send waits for one), add a short note, and hear back in plain words', async () => {
  const sent = []
  await render(React.createElement(CourseReportDialog, { open: true, title: 'Bread basics', onClose() {}, onSend: async (input) => { sent.push(input); return { itemId: 'c1', reported: true, already: false, checking: false } } }))
  const dialog = document.querySelector('[data-course-report]') || document.body
  assert.match(document.body.textContent, /Report “Bread basics”/)
  const labels = [...document.querySelectorAll('[role="dialog"] label')].map((l) => l.textContent.trim())
  for (const word of ['Wrong facts', 'Harmful', 'Spam', 'Copyright', 'Something else']) assert.ok(labels.includes(word), word)
  const send = document.querySelector('[data-course-report-send]')
  assert.equal(send.disabled, true, 'nothing to send before a reason')
  await click(document.querySelector('input[value="wrong_facts"]'))
  assert.equal(document.querySelector('[data-course-report-send]').disabled, false)
  await type(document.querySelector('[role="dialog"] textarea'), 'The first mill date is wrong.')
  assert.match(document.body.textContent, /29 of 500/)
  await click(document.querySelector('[data-course-report-send]'))
  assert.deepEqual(sent, [{ reason: 'wrong_facts', note: 'The first mill date is wrong.' }])
  assert.match(document.querySelector('[data-course-report-done]').textContent, /Thanks\. An administrator will look at it\./)
  assert.ok(buttons(dialog.ownerDocument).includes('Done'))
})

test('a report that hides the course says it is being checked; a refusal shows its own words', async () => {
  assert.match(model.reportResultWords({ checking: true }), /This course is being checked\./)
  assert.match(model.reportResultWords({ already: true }), /already reported/)
  await clear()
  await render(React.createElement(CourseReportDialog, {
    open: true, title: 'Bread basics', onClose() {},
    onSend: async () => { throw Object.assign(new Error('x'), { error: 'course_reports', reason: 'You have sent all the reports you can today.' }) },
  }))
  await click(document.querySelector('input[value="spam"]'))
  await click(document.querySelector('[data-course-report-send]'))
  assert.match(document.body.textContent, /You have sent all the reports you can today\./)
})

test('Report is offered on a person\'s public course to anyone but its author and administrators', () => {
  assert.equal(model.canReport({ kind: 'course', origin: 'user' }), true)
  assert.equal(model.canReport({ kind: 'course', origin: 'user', status: 'published' }), false, 'the author and administrators read status')
  assert.equal(model.canReport({ kind: 'course', origin: 'builtin' }), false, 'Slatebox\'s own courses take feedback')
  assert.equal(model.canReport({ kind: 'slate', origin: 'user' }), false)
  const page = readFileSync(new URL(dir + 'CoursePage.jsx', import.meta.url), 'utf8')
  assert.match(page, /canReport\(item\) &&/)
  assert.match(page, /coursesApi\.report\(\{ itemId: item\.id, \.\.\.input \}\)/)
  const client = readFileSync(new URL('../web/app/imports/api/client/courses.js', import.meta.url), 'utf8')
  assert.match(client, /report: async \(input\) => \{\n\s+await asSomeone\(\)/, 'a visitor becomes a guest before reporting')
})

test('a reported, hidden course offers only Restore; a new course offers Index, Staff pick and Hide', async () => {
  await clear()
  const decided = []
  const hidden = { id: 'c1', kind: 'course', title: 'Bread', status: 'hidden', reviewStatus: 'reported', course: { topic: 'history', visibility: 'public', indexable: false, staffPick: false, rating: { average: null, count: 0 } }, moderation: { openReports: 3, hidden: true, sourcesFailed: 0 } }
  const { host } = await render(React.createElement(CourseModerationBar, { item: hidden, onFeature: (action) => decided.push(action) }))
  assert.deepEqual(buttons(host), ['Restore'])
  assert.match(host.textContent, /History/)
  assert.match(host.textContent, /Hidden while checked/)
  assert.match(host.textContent, /3 open reports/)
  await click(host.querySelector('[data-course-feature="restore"]'))
  assert.deepEqual(decided, ['restore'])

  const fresh = { id: 'c2', kind: 'course', title: 'Bread', status: 'published', reviewStatus: 'auto_published', course: { topic: 'science', visibility: 'public', indexable: false, staffPick: false, rating: { average: 4.5, count: 12 } }, moderation: { openReports: 0, hidden: false, sourcesFailed: 0 } }
  const second = await render(React.createElement(CourseModerationBar, { item: fresh, onFeature: (action) => decided.push(action) }))
  assert.deepEqual(buttons(second.host), ['Index', 'Staff pick', 'Hide'])
  assert.match(second.host.textContent, /Rated 4\.5 by 12/)
})

test('a course row never offers what the server would refuse', () => {
  const base = { kind: 'course', status: 'published', course: { visibility: 'public', indexable: false, staffPick: false }, moderation: { openReports: 0 } }
  const actions = (over) => model.queueCourseActions({ ...base, ...over, course: { ...base.course, ...over.course }, moderation: { ...base.moderation, ...over.moderation } }).map((a) => a.action)
  assert.deepEqual(actions({}), ['index', 'staff_pick', 'hide'])
  assert.deepEqual(actions({ course: { indexable: true } }), ['staff_pick', 'unindex', 'hide'])
  assert.deepEqual(actions({ course: { indexable: true, staffPick: true } }), ['unindex', 'hide'])
  assert.deepEqual(actions({ course: { visibility: 'unlisted' } }), ['hide'], 'an unlisted course is never indexed')
  assert.deepEqual(actions({ reviewStatus: 'reported', moderation: { openReports: 1 } }), ['index', 'staff_pick', 'restore', 'hide'])
  assert.deepEqual(actions({ status: 'hidden', moderation: { hidden: true } }), ['restore'])
  assert.deepEqual(model.queueCourseChips({ ...base, course: { ...base.course, indexable: true }, moderation: { indexedBy: 'rule', sourcesFailed: 2 } }).map((c) => c.label), ['2 sources to check', 'Indexed by the rule'])
  for (const action of ['index', 'staff_pick', 'unindex', 'hide', 'restore']) assert.ok(model.FEATURE_DONE[action], action)
})

test('a hidden course\'s page says it is being checked', async () => {
  await clear()
  const { host } = await render(React.createElement(CourseChecking))
  assert.match(host.textContent, /^This course is being checked\./)
  const page = readFileSync(new URL('../web/app/imports/ui/pages/LibraryItem.jsx', import.meta.url), 'utf8')
  assert.match(page, /err\?\.error === 'course_checking'\) setChecking\(true\)/)
  assert.match(page, /checking \? <CourseChecking/)
})

test('Library review lists public courses in Reported, Catalog requests and New courses, with their decisions', () => {
  const review = readFileSync(new URL('../web/app/imports/ui/pages/LibraryReview.jsx', import.meta.url), 'utf8')
  // Catalog requests (owner 2026-12-05: the quality bar governs only the catalog; below-bar work goes to review)
  assert.match(review, /const COURSE_TABS = \['reported', 'catalog_review', 'auto_published'\]/)
  assert.match(review, /libraryApi\.review\.feature\(\{ itemId: item\.id, action \}\)/)
  assert.match(review, /<CourseModerationBar item=\{item\}/)
  const client = readFileSync(new URL('../web/app/imports/api/client/library.js', import.meta.url), 'utf8')
  // Restated (owner 2026-12-06): one decision action for courses, presentations and infographics (library.review.feature
  // hands a course to courses.feature's work).
  assert.match(client, /feature: \(input\) => call\('library\.review\.feature', input\)/)
})

test('a catalog request (a course under the quality bar its author asked to list) offers List and Keep link only, with the bar\'s notes', () => {
  const row = { kind: 'course', status: 'published', reviewStatus: 'catalog_review', course: { visibility: 'unlisted', catalog: 'in_review' }, moderation: { openReports: 0, catalogRequest: { notes: ['Lowest in the quality review: sources.'] } } }
  assert.deepEqual(model.queueCourseActions(row).map((a) => a.action).slice(0, 2), ['list', 'keep_link_only'])
  assert.ok(model.queueCourseChips(row).some((chip) => chip.label === 'Asked for the catalog'))
  assert.equal(model.queueCourseChips(row).some((chip) => chip.label === 'Link only'), false)
  assert.match(model.FEATURE_DONE.list, /Listed in the public catalog/)
  assert.match(model.FEATURE_DONE.keep_link_only, /still share/)
  const plain = { kind: 'course', status: 'published', reviewStatus: 'auto_published', course: { visibility: 'public', catalog: 'listed' }, moderation: { openReports: 0 } }
  assert.equal(model.queueCourseActions(plain).some((a) => a.action === 'list'), false, 'no catalog decision on a course nobody asked to list')
})
