// What holds a page before a newer release loads by itself, in the parts that say so: a course step on the canvas, an open
// knowledge check (with a course or without) and the two questions asked once after sign-up. The app's own components under
// jsdom, and every way a file leaves the page; release-reload.test.mjs has the rule. A class was put back to question 1 by a release (2026-12-25).
// Run: node --import ./scripts/one-engine.mjs --test scripts/release-hold-parts.test.mjs
import './pay-sheet-render-hooks.mjs'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import test from 'node:test'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const win = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/canvas/a1?learn=p1', pretendToBeVisual: true }).window
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'sessionStorage', 'localStorage']) {
  Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
}
win.matchMedia = (query) => ({ matches: false, media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
globalThis.matchMedia = win.matchMedia
globalThis.IS_REACT_ACT_ENVIRONMENT = true
let answers = {}
globalThis.__paySheetTest = {
  settings: { public: { personalizedTips: true, growth: { on: true } } }, userId: () => 'm', user: () => ({ _id: 'm', isAnonymous: false, foundUsAsk: null }), subscribe: () => ({ ready: () => true }), watch: () => () => {},
  call: async (name) => answers[name]?.() ?? null,
}
const React = (await import('app:react')).default
const { act } = await import('app:react')
const { createRoot } = await import('app:react-dom/client')
const { MemoryRouter } = await import('../web/app/imports/ui/router.js')
const { releaseHeld, stageHeld } = await import('../web/app/imports/api/client/release-hold.mjs')
const { default: LearnBar } = await import('../web/app/imports/ui/components/learn/LearnBar.jsx')
const { default: useComponentTaking } = await import('../web/app/imports/ui/components/learn/useComponentTaking.js')
const { default: SignupTips } = await import('../web/app/imports/ui/components/SignupTips.jsx')
const h = React.createElement
const settle = (ms = 0) => act(async () => { await new Promise((resolve) => { setTimeout(resolve, ms) }) })
async function mount(node) {
  const at = document.body.appendChild(document.createElement('div'))
  const root = createRoot(at)
  await act(async () => { root.render(h(MemoryRouter, null, node)) })
  await settle()
  return { at, done: () => act(async () => { root.unmount(); at.remove() }) }
}
const mode = (place) => ({ projectId: 'p1', linkKey: null, answer: { course: { projectId: 'p1', title: 'Era', canEdit: false }, progress: { steps: [] } }, setAnswer() {}, place, leave() {} })

test('a course step on the canvas is a stage, whatever its address says by then', async () => {
  const page = await mount(h(LearnBar, { shareId: 'a1', mode: mode({ text: 'Step 1 of 2', step: { stepId: 's1', kind: 'read' }, prev: null, next: null }) }))
  assert.ok(page.at.querySelector('[data-learn-bar]'))
  assert.equal(stageHeld(), true)
  await page.done()
  assert.equal(stageHeld(), false, 'the course is left')
  const none = await mount(h(LearnBar, { shareId: 'a1', mode: mode(null) }))
  assert.equal(stageHeld(), false, 'a slate that is in no course')
  await none.done()
})

test('an open knowledge check holds the page, and a slate with none does not', async () => {
  const board = { title: 'Which?', lanes: [{ id: 'tray', title: 'Answers' }, { id: 'a', title: 'A' }, { id: 'b', title: 'B' }], cards: [{ id: 'c1', text: 'me', laneId: 'tray' }], quiz: { tray: 'tray', questions: [{ qid: 'q1', lanes: ['a', 'b'], cards: ['c1'] }] } }
  const Check = ({ enabled }) => { const check = useComponentTaking({ enabled, source: { kind: 'course', itemId: 'i', componentId: 'c', board } }); return h('p', null, String(check.taking)) }
  const page = await mount(h(Check, { enabled: true }))
  assert.equal(page.at.textContent, 'true')
  assert.equal(releaseHeld(), true)
  await page.done()
  const none = await mount(h(Check, { enabled: false }))
  assert.equal(releaseHeld(), false)
  await none.done()
})

test('the questions asked once after sign-up hold the page while they are open', async () => {
  answers = { 'tips.preference': () => 'confirm' }
  const page = await mount(h(SignupTips, null, h('i')))
  await settle(1300)
  assert.ok(page.at.querySelector('[data-signup-tips=ask]') ?? document.querySelector('[data-signup-tips=ask]'))
  assert.equal(releaseHeld(), true)
  await page.done()
  assert.equal(releaseHeld(), false)
})

test('a file chosen in Ask Slatebox\'s import card holds the page until it was sent, read and answered', async () => {
  const sent = []
  const was = globalThis.XMLHttpRequest
  globalThis.XMLHttpRequest = class { upload = {}; open(_, to) { this.to = to } setRequestHeader() {} getResponseHeader() { return 'application/json' } send() { sent.push(this) } }
  const { default: FileImportCard } = await import('../web/app/imports/ui/components/chat-cards/FileImportCard.jsx')
  ;(await import('meteor/accounts-base')).Accounts._storedLoginToken = () => 'a-session'
  let outcome = null
  const page = await mount(h(FileImportCard, { call: async () => null, shareId: 'a1', onDone: (one) => { outcome = one } }))
  assert.equal(releaseHeld(), false, 'the card alone')
  const input = page.at.querySelector('[data-file-import-input]')
  let read
  const file = new File(['%PDF-1.7 a plan'], 'plan.png', { type: 'image/png' })
  file.slice = () => ({ arrayBuffer: () => new Promise((resolve) => { read = () => resolve(new TextEncoder().encode('%PDF-').buffer) }) }) // (a slow disk)
  Object.defineProperty(input, 'files', { value: [file] })
  await act(async () => { input.dispatchEvent(new win.Event('change', { bubbles: true })) })
  for (let i = 0; i < 50 && !read; i += 1) await settle(20)
  assert.deepEqual([sent.length, releaseHeld()], [0, true], 'being made ready')
  await act(async () => { read() })
  for (let i = 0; i < 50 && !sent.length; i += 1) await settle(20)
  assert.equal(sent[0]?.to, '/sbupload/import')
  assert.equal(releaseHeld(), true, 'on its way')
  Object.assign(sent[0], { status: 422, responseText: JSON.stringify({ error: { error: 'unreadable', reason: 'Nothing in it.' } }) })
  await act(async () => { sent[0].onload() })
  await settle(20)
  assert.equal(outcome, null)
  assert.match(page.at.querySelector('[data-file-import-note]').textContent, /Nothing in it/)
  assert.equal(releaseHeld(), false)
  await page.done()
  globalThis.XMLHttpRequest = was
})

test('sending a file holds the page by itself, whoever asked for it', async () => {
  const { sendImport } = await import('../web/app/imports/api/client/importUpload.js')
  let answer
  const going = sendImport({ body: new Blob(['x']) }, {}, { headers: () => ({}), fetcher: () => new Promise((resolve) => { answer = resolve }) })
  assert.equal(releaseHeld(), true)
  answer({ ok: true, status: 200, json: async () => ({ result: { ok: 1 } }) })
  assert.deepEqual(await going, { ok: 1 })
  assert.equal(releaseHeld(), false)
  await assert.rejects(sendImport({ body: new Blob(['x']) }, {}, { headers: () => ({}), fetcher: async () => { throw new TypeError('gone') } }))
  assert.equal(releaseHeld(), false, 'one that could not be sent')
})

// Found by the code, so a new one is never forgotten: where a person hands the page a file, and where the page sends one by
// itself (a Meteor call on its way is counted anyway: release-reload.js `working`).
test('every way a file comes to the page or leaves it holds the page: by itself, by the helper that sends it, or in a dialog', () => {
  const root = new URL('../', import.meta.url)
  const files = ['web/app/imports/ui', 'web/app/imports/api/client', 'web/app/client', 'enterprise/client'].flatMap((folder) => readdirSync(new URL(folder, root), { recursive: true })
    .filter((name) => /\.(?:jsx?|mjs)$/.test(name) && !/\.(?:vendor|test)\./.test(name)).map((name) => `${folder}/${name}`))
  const codeOf = (path) => readFileSync(new URL(path, root), 'utf8').replace(/^\s*(?:\/\/|\*|\/\*).*$/gm, '')
  const TAKES = /<input\b[^<]*?\btype="file"|(?:dataTransfer|clipboardData)(?:\?\.|\.)(?:files|items)\b|(?:dataTransfer|clipboardData)\)/
  const SENDS = /new XMLHttpRequest|new FormData\b|new Dropzone\b|'application\/octet-stream'(?=,)/
  const HOLDS = /\b(?:useReleaseHold|holdRelease|useStageHold)\(|<ReleaseHold\b/
  const DIALOG = /<Dialog\b/
  const doors = files.filter((path) => { const code = codeOf(path); return TAKES.test(code) || SENDS.test(code) })
  for (const known of ['chat-cards/FileImportCard.jsx', 'client/importUpload.js', 'client/uploadImage.js', 'client/uploadPhoto.js', 'photos/PhotoLayer.jsx', 'slate/ImportDiagramDialog.jsx', 'profile/ExportUpload.jsx', 'components/ConversationPanel.jsx', 'components/useChatFiles.js', 'admin/TeamImports.jsx', 'brand/LogoField.jsx']) assert.ok(doors.some((path) => path.endsWith(known)), `${known} is found`)
  const near = (path) => [...codeOf(path).matchAll(/(?:from |import\()'(\.[^']+)'/g)].map((one) => new URL(one[1], new URL(path, root)).pathname.slice(root.pathname.length))
    .flatMap((to) => files.filter((file) => file === to || file.replace(/\.\w+$/, '') === to))
  const open = doors.filter((path) => {
    const code = codeOf(path)
    if (HOLDS.test(code)) return false
    // (a paperclip hands what is picked to the chat's files, which hold until they are sent)
    if (/\bfiles\.add\(/.test(code) && HOLDS.test(codeOf('web/app/imports/ui/components/useChatFiles.js'))) return false
    // (what sends has to hold by itself: a dialog can be closed while it goes on)
    if (SENDS.test(code) && !/new Dropzone\b/.test(code)) return true
    return !DIALOG.test(code) && !near(path).some((to) => !to.endsWith('/release-hold.mjs') && HOLDS.test(codeOf(to)))
  })
  assert.deepEqual(open, [], 'hold the page while the file is on its way (release-hold.mjs)')
})
