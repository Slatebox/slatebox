// Reporting a slate, in the page: the form, the administrators' tab, the teacher's list, the blocked people and what a
// checked slate's address shows. The real components render in jsdom (the pay sheet's render hooks).
import './pay-sheet-render-hooks.mjs'
import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/canvas/x', pretendToBeVisual: true })
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'HTMLInputElement', 'HTMLTextAreaElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MutationObserver', 'Event', 'CustomEvent', 'KeyboardEvent', 'MouseEvent', 'FocusEvent', 'InputEvent']) {
  Object.defineProperty(globalThis, k, { value: dom.window[k], configurable: true, writable: true })
}
dom.window.matchMedia = (query) => ({ matches: false, media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
globalThis.matchMedia = dom.window.matchMedia
globalThis.IS_REACT_ACT_ENVIRONMENT = true
globalThis.__paySheetTest = { settings: { public: {} }, userId: () => 'me', user: () => ({ _id: 'me' }), subscribe() {}, call: async () => null, watch: () => () => {} }

const React = (await import('app:react')).default
const { createRoot } = await import('app:react-dom/client')
const { act } = await import('app:react')
const ui = '../web/app/imports/ui/'
const load = async (file) => (await import(new URL(ui + file, import.meta.url).href)).default
const ReportSlateDialog = await load('components/report/ReportSlateDialog.jsx')
const ReportedSlates = await load('pages/admin/ReportedSlates.jsx')
const ClassReports = await load('components/report/ClassReports.jsx')
const BlockedPeople = await load('components/report/BlockedPeople.jsx')
const { offersReport } = await import('../web/app/imports/api/common/slate-reports/offer.mjs')
const h = React.createElement
const { MemoryRouter } = await import(new URL(ui + 'router.js', import.meta.url).href)

const roots = []
async function render(element) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  roots.push(root)
  await act(async () => { root.render(element) })
  return host
}
async function clear() {
  for (const root of roots.splice(0)) await act(async () => root.unmount())
  document.body.innerHTML = ''
}
after(async () => { await clear(); dom.window.close() })
const click = (node) => act(async () => { node.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true })) })
const type = async (node, value) => {
  const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(node), 'value').set
  await act(async () => { setter.call(node, value); node.dispatchEvent(new dom.window.Event('input', { bubbles: true })) })
}
const button = (text) => [...document.querySelectorAll('button')].find((one) => one.textContent.trim() === text)
const submit = () => act(async () => { document.querySelector('form').dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true })) })
const words = () => document.body.textContent

test('over a presentation the form wears the app’s own theme, where its buttons can be read', async () => {
  const { ThemeProvider, createTheme } = await import('app:@mui/material/styles')
  // the player's own (pages/Present.jsx): its buttons are black, and so is its paper
  const player = createTheme({ palette: { mode: 'dark', primary: { main: '#121212' }, background: { paper: '#121212' } } })
  const api = { may: async () => ({ report: true, block: true }) }
  await render(h(ThemeProvider, { theme: player }, h(ReportSlateDialog, { where: { key: 'abc', presenting: true }, api, onClose() {} })))
  // (jsdom does not work out a button's own color: the sheet and its letters say whose theme it is; a walk measured the buttons)
  assert.equal(getComputedStyle(document.querySelector('.MuiDialog-paper')).backgroundColor, 'rgb(255, 254, 248)')
  assert.match(getComputedStyle(button('Cancel')).fontFamily, /Manrope/)
  await clear()
})

test('the form: seven reasons, a short note, the block in plain words, Send, thanks', async () => {
  const sent = []
  const closed = []
  await render(h(ReportSlateDialog, { where: { key: 'abc' }, cloud: true, onClose: (out) => closed.push(out), api: { may: async () => ({ report: true, block: true }), report: async (input) => { sent.push(input); return { reported: true, blocked: true, klass: false } } } }))
  const dialog = document.querySelector('[role="dialog"]')
  assert.equal(document.getElementById(dialog.getAttribute('aria-labelledby')).textContent, 'Report this slate')
  assert.equal(document.querySelectorAll('input[type="radio"]').length, 7)
  assert.equal(document.querySelector('legend').textContent, 'What is wrong?')
  assert.match(words(), /Also block this person\..*Their slates stop opening for you, and they can’t invite or mention you\. Undo it in your Profile\. They are not told\./)
  await submit()
  assert.equal(sent.length, 0)
  assert.match(document.querySelector('[role="alert"]').textContent, /Choose what is wrong/)
  assert.equal(Boolean(document.querySelector('[data-report-child]')), false)
  await click(document.querySelector('input[value="sexual"]'))
  assert.equal(Boolean(document.querySelector('[data-report-child]')), true, 'asked with that reason only')
  await click(document.querySelector('input[value="scam"]'))
  await type(document.querySelector('textarea'), 'asks for passwords')
  await click(document.querySelector('[data-report-block] input') || document.querySelector('input[data-report-block]') || [...document.querySelectorAll('input[type="checkbox"]')].at(-1))
  await submit()
  assert.deepEqual(sent, [{ key: 'abc', reason: 'scam', note: 'asks for passwords', child: false, block: true }])
  assert.match(document.querySelector('[role="status"]').textContent, /^Thanks\. We will look at it\.$/)
  assert.equal(document.activeElement === button('Close'), true, 'the keyboard goes on from Close')
  await click(button('Close'))
  assert.deepEqual(closed, [{ blocked: true }])
  await clear()
})

test('the form on a self-hosted server and in a class says who will look; a failure keeps what was typed', async () => {
  let fail = true
  const api = { may: async () => ({ report: true, block: false }), report: async () => { if (fail) throw Object.assign(new Error('x'), { reason: 'You have sent a lot of reports today.' }); return { reported: true, klass: false } } }
  await render(h(ReportSlateDialog, { where: { key: 'abc' }, cloud: false, onClose() {}, api }))
  await click(document.querySelector('input[value="other"]'))
  await type(document.querySelector('textarea'), 'words')
  await submit()
  assert.match(document.querySelector('[role="alert"]').textContent, /a lot of reports today/)
  assert.equal(document.querySelector('textarea').value, 'words')
  fail = false
  await submit()
  assert.match(words(), /An administrator of this server will look at it/)
  await clear()
})

test('the page stays under the answer of a report: it is led away once the answer is put away, and never after a block', async () => {
  const { waitsForReport } = await import(new URL(ui + 'components/report/report-hold.mjs', import.meta.url).href)
  const { useReportSlate } = await import(new URL(ui + 'components/report/ReportSlate.jsx', import.meta.url).href)
  const { default: api } = await import(new URL('../web/app/imports/api/client/slateReports.js', import.meta.url).href)
  const left = []
  const leave = () => left.push('left')
  const real = { may: api.may, report: api.report }
  let answer
  api.may = async () => ({ report: true, block: true })
  api.report = () => answer()
  const Page = () => { const report = useReportSlate({ key: 'abc' }); return h('div', {}, h('button', { onClick: report.open }, 'Open it'), report.view) }
  const open = async (ask) => {
    answer = ask
    await render(h(MemoryRouter, {}, h(Page)))
    await click(button('Open it'))
    for (let i = 0; i < 100 && !document.querySelector('input[value="other"]'); i += 1) await act(async () => { await new Promise((r) => { setTimeout(r, 20) }) })
    await click(document.querySelector('input[value="other"]'))
  }
  try {
    // nothing sent: nothing waits
    await open(async () => ({ reported: true }))
    assert.equal(waitsForReport(leave), false)
    // the server closes the slate while the report is on its way, or while its answer is read
    await submit()
    assert.match(words(), /Report sent/)
    assert.equal(waitsForReport(leave), true)
    assert.deepEqual(left, [])
    await click(button('Close'))
    assert.deepEqual(left, ['left'])
    assert.equal(waitsForReport(leave), false)
    await clear()
    // after a block the page goes home by itself, and is not led away from there
    await open(async () => ({ reported: true, blocked: true }))
    await submit()
    assert.equal(waitsForReport(leave), true)
    await click(button('Close'))
    assert.equal(waitsForReport(leave), true)
    await clear()
    assert.equal(waitsForReport(leave), false)
    assert.deepEqual(left, ['left'])
    // a report that was not taken holds nothing
    await open(async () => { assert.equal(waitsForReport(leave), true); throw new Error('no') })
    await submit()
    assert.deepEqual(left, ['left', 'left'])
    assert.equal(waitsForReport(leave), false)
  } finally {
    Object.assign(api, real)
    await clear()
  }
})

test('who is offered it', () => {
  const slate = { shareId: 's', userId: 'owner', orgId: 't', options: {} }
  assert.equal(offersReport({ on: false, slate, user: null }), false)
  assert.equal(offersReport({ on: true, slate, user: null }), true)
  assert.equal(offersReport({ on: true, slate, user: { _id: 'g', isAnonymous: true } }), true)
  assert.equal(offersReport({ on: true, slate, user: { _id: 'owner' } }), false)
  assert.equal(offersReport({ on: true, slate, user: { _id: 'm', orgId: 't' } }), false)
  assert.equal(offersReport({ on: true, slate: { ...slate, options: { learn: {} } }, user: null }), false)
  assert.equal(offersReport({ on: true, slate: { ...slate, userId: null }, user: null }), false)
})

const caseRow = {
  slateId: 's1', shareId: 'share1', name: 'Price list', status: 'open', hidden: 'checking', why: 'reports', urgent: true, child: false, again: false, className: null, automatic: null,
  owner: { name: 'Olive', email: 'o@x.example', guest: false, student: false, suspended: false }, teacher: null, decision: null,
  reports: [{ id: 'r1', reason: 'scam', note: '<img src=x onerror=alert(1)>', child: false, at: '2026-12-23T12:00:00.000Z', who: 'A guest', counts: false }],
}
test('the administrators’ tab: what is closed, who reported by kind, the picture as a picture, and the three decisions', async () => {
  const decided = []
  let cases = [caseRow]
  const api = {
    list: async ({ tab }) => ({ on: true, cases: tab === 'waiting' ? cases : [] }),
    open: async () => ({ slateId: 's1', gone: false, svg: '<svg xmlns="http://www.w3.org/2000/svg"><script>1</script></svg>', attached: { files: [{ href: 'https://files.example/a.png', from: null }, { href: 'https://pictures.example/b.png', from: 'pictures.example' }], more: 0, closed: 2, inside: 1 }, words: 'Hello\nhidden words' }),
    decide: async (input) => { decided.push(input); cases = []; return { action: input.action, suspended: input.action === 'suspend' } },
  }
  await render(h(ReportedSlates, { api }))
  assert.match(words(), /Price list.*Made by Olive.*Closed: several people reported it.*A scam or malware.*A guest/s)
  assert.equal(document.querySelectorAll('img[src="x"]').length, 0, 'a note is text')
  await click(button('Look at it'))
  assert.match(document.querySelector('[role="dialog"] img').getAttribute('src'), /^data:image\/svg\+xml/)
  assert.equal(document.querySelectorAll('[role="dialog"] script').length, 0)
  assert.match(document.querySelector('[role="dialog"] pre').textContent, /hidden words/)
  assert.deepEqual([...document.querySelectorAll('[data-reported-files] a')].map((a) => [a.textContent, a.getAttribute('href'), a.rel]),
    [['File 1', 'https://files.example/a.png', 'noopener noreferrer'], ['File 2, from pictures.example', 'https://pictures.example/b.png', 'noopener noreferrer']])
  assert.match(document.querySelector('[data-reported-files]').textContent, /that site sees that somebody opened it.*2 are closed with the slate, and open again when you restore it.*1 picture is part of the slate itself/)
  assert.equal(document.querySelectorAll('[data-reported-files] img').length, 0, 'nothing is fetched until it is chosen')
  await clear()
  await render(h(ReportedSlates, { api }))
  assert.equal(Boolean(button('Restore')), true)
  await click(button('Remove'))
  assert.match(document.querySelector('[role="dialog"]').textContent, /It was a scam or led to malware/, 'the reason people gave is chosen')
  await click([...document.querySelectorAll('[role="dialog"] button')].at(-1))
  assert.deepEqual(decided, [{ slateId: 's1', action: 'remove', reason: 'scam' }])
  assert.match(words(), /“Price list” is removed\./)
  await clear()
})

test('a slate that is open says Nothing wrong; a student’s account is never offered to be turned off', async () => {
  const student = { ...caseRow, hidden: null, why: null, owner: { ...caseRow.owner, student: true } }
  const api = { list: async () => ({ on: false, cases: [student] }) }
  await render(h(ReportedSlates, { api }))
  assert.equal(Boolean(button('Nothing wrong')), true)
  assert.equal(Boolean(button('Remove and suspend the account')), false)
  assert.match(words(), /Reporting is off on this server/)
  await clear()
})

test('a teacher reads the reports of their classes and answers; nothing shows while none waits', async () => {
  const empty = await render(h(ClassReports, { api: { forTeacher: async () => ({ cases: [] }) } }))
  assert.equal(empty.textContent, '')
  const done = []
  await render(h(MemoryRouter, null, h(ClassReports, { api: { forTeacher: async () => ({ cases: [{ slateId: 'k1', shareId: 'k', name: 'Volcano', className: 'Science', author: 'Pip', hidden: false, reports: [{ id: 'r', reason: 'other', note: 'Not nice' }] }] }), teacherDecide: async (input) => { done.push(input); return { waits: false } } } })))
  assert.match(words(), /Reported slates.*Volcano.*Made by Pip · Science.*Something else: “Not nice”/s)
  await click(button('Nothing wrong'))
  assert.deepEqual(done, [{ slateId: 'k1', action: 'fine' }])
  assert.match(words(), /“Volcano” stays as it is\./)
  await clear()
})

test('blocked people: each by the slate, never a name, with Undo; nothing while there is nobody', async () => {
  const empty = await render(h(BlockedPeople, { api: { blocked: async () => [] } }))
  assert.equal(empty.textContent, '')
  const undone = []
  await render(h(BlockedPeople, { api: { blocked: async () => [{ id: 'b1', slate: 'Price list', at: '2026-12-23T12:00:00.000Z' }], unblock: async (id) => undone.push(id) } }))
  assert.match(words(), /The person who made “Price list”/)
  await click(button('Undo'))
  assert.deepEqual(undone, ['b1'])
  assert.match(words(), /Undone\./)
  await clear()
})
