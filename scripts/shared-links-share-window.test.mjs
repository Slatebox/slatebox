// The Share window (slate/SlateSharing.jsx), opened for real: the slate's own invitation and its link for anyone are two
// things that stand side by side there, and making the slate private turns the link for anyone off too unless it is unticked.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/shared-links-share-window.test.mjs
import './pay-sheet-render-hooks.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { absent } from './dom-assert.mjs'
import { createRequire, registerHooks } from 'node:module'
import { pathToFileURL } from 'node:url'

// the guest's save nudge and the ways to sign in that it brings along: no part of this
const STAND_INS = [
  [/\/GuestSaveNudge$/, 'export const markShareAttempt = () => {}'],
  [/\/createAnonymousUser$/, 'export default async () => null'],
  [/\/saveYourWork$/, 'export const useSaveYourWork = () => () => {}'],
  // the app's own style cache is Meteor's build of it (scripts/emotion-cache.test.mjs)
  [/\/appEmotionCache\.mjs$/, `import createCache from '${pathToFileURL(createRequire(new URL('../web/app/package.json', import.meta.url)).resolve('@emotion/cache')).href}'; const cache = (createCache.default ?? createCache)({ key: 'css' }); export default () => cache`],
  // drawing a slate needs a real browser: here only that it is drawn and sent
  [/\/slatePicture\.mjs$/, "export const slatePictures = () => ({}); export const slatePng = async () => 'data:image/png;base64,AAAA'; export const slateSvg = async () => '<svg/>'; export const withPictures = async (svg) => svg"],
]
registerHooks({
  resolve(specifier, context, next) {
    const source = STAND_INS.find(([name]) => name.test(specifier))?.[1]
    return source ? { url: `data:text/javascript,${encodeURIComponent(source)}`, shortCircuit: true } : next(specifier, context)
  },
})

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'https://app.slatebox.test/canvas/shareX', pretendToBeVisual: true })
const win = dom.window
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MouseEvent']) {
  Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
}
win.matchMedia = (query) => ({ matches: false, media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
globalThis.matchMedia = win.matchMedia

const LINK = { linkId: 'Lk22shareWindowTest222', version: 1, forms: ['view', 'png'], copy: false, endsAt: null, opens: 0, outdated: false, createdAt: '2026-12-23T00:00:00.000Z', updatedAt: '2026-12-23T00:00:00.000Z' }
const file = (kind, more) => ({ kind, label: kind, url: `https://app.slatebox.test/s/${LINK.linkId}`, access: 'anyone_with_link', lasts: 'until_turned_off', ...more })
let linkOn = true
const calls = []
let looks = null // what links.get does instead of answering
const answers = {
  'links.get': () => looks?.() ?? ({ shareId: 'shareX', name: 'Plan', links: linkOn ? [file('view'), file('file', { format: 'png' })] : [], say: '', canShare: true, link: linkOn ? LINK : null }),
  'links.turnOff': () => { linkOn = false; return {} },
  'slateAccess.configureLink': () => { slate.options.isUnlisted = false; return {} },
  'slateAccess.recipients': () => [],
  'slateAccess.get': () => [],
}
const slate = { _id: 'slateX', shareId: 'shareX', userId: 'ada', options: { id: 'slateX', name: 'Plan', isUnlisted: true } }
globalThis.__paySheetTest = {
  settings: { public: { env: 'cloud' } }, userId: () => 'ada', user: () => ({ _id: 'ada', isAnonymous: false }), subscribe: () => ({ ready: () => true }), watch: () => () => {},
  collections: { slates: () => slate, slateAccess: () => [{ _id: 'slateX', slateId: 'slateX', type: 'unlisted', accessKey: 'keyX', slateAccessPermissionId: 'EDIT' }], permissions: () => [] },
  call: async (name, ...args) => { calls.push([name, args[0]]); return answers[name] ? answers[name](...args) : /^library\./.test(name) ? { items: [] } : null },
}
const { default: React, act } = await import('app:react')
const { createRoot } = await import('app:react-dom/client')
const { MemoryRouter } = await import('app:react-router')
const { getDefaultStore } = await import('app:jotai')
const { isShareDialogOpen } = await import('../web/app/imports/ui/jotai/atoms.js')
const { default: LinkForAnyone } = await import('../web/app/imports/ui/components/links/LinkForAnyone.jsx')
const { default: SlateSharing } = await import('../web/app/imports/ui/components/slate/SlateSharing.jsx')
globalThis.IS_REACT_ACT_ENVIRONMENT = true

test.after(() => win.close())
const settle = async () => { for (let i = 0; i < 20; i += 1) await act(async () => { await new Promise((resolve) => setTimeout(resolve, 5)) }) }
const click = async (el) => {
  assert.ok(el, 'something to click')
  await act(async () => { el.dispatchEvent(new win.MouseEvent('click', { bubbles: true })) })
  await settle()
}
const find = (what) => win.document.querySelector(what)
const button = (words) => [...win.document.querySelectorAll('button')].find((one) => one.textContent.trim() === words)
async function openShare(t, lookedUp = null) {
  linkOn = true
  looks = lookedUp
  slate.options.isUnlisted = true
  calls.length = 0
  const host = win.document.body.appendChild(win.document.createElement('div'))
  const root = createRoot(host)
  await act(async () => { getDefaultStore().set(isShareDialogOpen, true) })
  await act(async () => { root.render(React.createElement(MemoryRouter, null, React.createElement(SlateSharing, { slate: { shareId: 'shareX', options: { ...slate.options } } }))) })
  await settle()
  t.after(async () => { await act(async () => { root.unmount(); getDefaultStore().set(isShareDialogOpen, false) }); host.remove() })
}
const privateRow = () => [...win.document.querySelectorAll('.MuiAccordionSummary-root')].find((row) => /Private/.test(row.textContent))
const turnedOff = () => calls.filter(([name]) => name === 'links.turnOff').map(([, input]) => input.linkId)

test('Share opens with the invitation and the link for anyone, each its own', async (t) => {
  await openShare(t)
  assert.match(win.document.body.textContent, /Share this slate/)
  assert.ok(find('[data-link-for-anyone="on"]'), 'the link that is on')
  assert.ok(find('[data-link-copy="view"]'))
})

test('making the slate private turns the link for anyone off too, unless that is unticked', async (t) => {
  await openShare(t)
  await click(privateRow())
  assert.ok(find('[data-share-also-link]').checked)
  await click(button('Make private'))
  assert.deepEqual(turnedOff(), [LINK.linkId])
  assert.ok(find('[data-link-for-anyone="off"]'), 'the block says so')
})

test('unticked, the link for anyone stays on and the window says it still opens', async (t) => {
  await openShare(t)
  await click(privateRow())
  await click(find('[data-share-also-link]'))
  await click(button('Make private'))
  assert.deepEqual(turnedOff(), [])
  assert.ok(find('[data-link-for-anyone="on"]'))
  assert.match(privateRow().textContent, /Its link for anyone, below, still opens too/)
})

test('a paused link opens nothing: the Private row says so, as the block below it does', async (t) => {
  const paused = { ...answers['links.get'](), link: { ...LINK, paused: true } }
  await openShare(t, () => ({ ...paused, links: [file('view')] }))
  t.after(() => { looks = null })
  await click(privateRow())
  await click(find('[data-share-also-link]'))
  await click(button('Make private'))
  assert.match(block('on').textContent, /This link is paused/)
  assert.match(privateRow().textContent, /Its link for anyone, below, is paused/)
  assert.doesNotMatch(privateRow().textContent, /still opens/)
})

test('opened from Export, the block is never wider than its window: its one column gives way, whatever is ticked in it', async (t) => {
  linkOn = false
  const host = win.document.body.appendChild(win.document.createElement('div'))
  const root = createRoot(host)
  t.after(async () => { await act(async () => { root.unmount() }); host.remove() })
  await act(async () => { root.render(React.createElement(MemoryRouter, null, React.createElement(LinkForAnyone, { shareId: 'shareX', wants: 'png' }))) })
  await settle()
  const block = host.querySelector('[data-link-for-anyone="off"]')
  assert.ok(block.querySelector('[data-link-part="svg"]'), 'the choices are in it')
  // (the page has no layout here: the widths at 390 and 320 are measured in the browser walk)
  const rules = [...win.document.styleSheets].flatMap((sheet) => [...sheet.cssRules]).filter((rule) => [...block.classList].some((name) => rule.selectorText === `.${name}`)).map((rule) => rule.cssText).join('\n')
  assert.match(rules, /grid-template-columns:\s*minmax\(0,\s*1fr\)/)
})

const lost = () => { throw Object.assign(new Error('x'), { error: 503 }) }
const block = (state) => find(`[data-link-for-anyone="${state}"]`)

test('while the link is looked up the block says so, and when it could not be it says that and tries again', async (t) => {
  let answer = null
  await openShare(t, () => new Promise((resolve) => { answer = resolve }))
  assert.match(block('looking').textContent, /Looking for this slate’s link/)
  assert.ok(block('looking').querySelector('[role="status"]'))
  looks = null
  await act(async () => { answer(answers['links.get']()) })
  await settle()
  assert.ok(block('on'))
})

for (const wants of [null, 'png']) {
  test(`a link that could not be looked up is said, with Try again (${wants ? 'from Export' : 'in Share'})`, async (t) => {
    linkOn = true
    looks = lost
    const host = win.document.body.appendChild(win.document.createElement('div'))
    const root = createRoot(host)
    t.after(async () => { await act(async () => { root.unmount() }); host.remove() })
    await act(async () => { root.render(React.createElement(MemoryRouter, null, React.createElement(LinkForAnyone, { shareId: 'shareX', wants }))) })
    await settle()
    assert.match(host.textContent, /could not see whether this slate has a link/)
    looks = null
    await click(host.querySelector('[data-link-again]'))
    assert.ok(host.querySelector('[data-link-for-anyone="on"]'))
  })
}

test('the link could not be looked up when Share opened: Make private looks again, and asks before anything changes', async (t) => {
  await openShare(t, lost)
  looks = null
  await click(privateRow())
  calls.length = 0
  await click(button('Make private'))
  assert.deepEqual(calls.filter(([name]) => name === 'slateAccess.configureLink'), [], 'nothing yet')
  assert.match(win.document.body.textContent, /This slate also has a link that anyone can open/)
  assert.ok(find('[data-share-also-link]').checked)
  await click(button('Make private'))
  assert.deepEqual(turnedOff(), [LINK.linkId])
})

// A slate's menu, in My slates and in a project's list alike.
const { default: SlateMenu } = await import('../web/app/imports/ui/components/SlateMenu.jsx')
const { globalMessage } = await import('../web/app/imports/ui/jotai/atoms.js')
async function openMenu(t) {
  linkOn = true
  looks = null
  calls.length = 0
  getDefaultStore().set(globalMessage, { visible: false, text: '' })
  const host = win.document.body.appendChild(win.document.createElement('div'))
  const root = createRoot(host)
  t.after(async () => { await act(async () => { root.unmount() }); host.remove() })
  const listed = { ...slate, options: { ...slate.options, isUnlisted: false, isPublic: true } }
  await act(async () => { root.render(React.createElement(MemoryRouter, null, React.createElement(SlateMenu, { slate: listed }))) })
  await click(host.querySelector('button[aria-haspopup]'))
  await click([...win.document.querySelectorAll('[role="menuitem"]')].find((item) => item.textContent.trim() === 'Make private'))
}
const madePrivate = () => calls.filter(([name, input]) => name === 'slateAccess.configureLink' && input.type === 'private').length
const told = () => getDefaultStore().get(globalMessage).text

test('a slate’s menu asks about the link for anyone too, and turns both off', async (t) => {
  await openMenu(t)
  assert.equal(madePrivate(), 0, 'not before the answer')
  assert.match(find('[data-confirm-message]').textContent, /a link that anyone can open.*Also turn off the link for anyone/s)
  assert.ok(find('[data-confirm-message] [data-share-also-link]').checked)
  await click(find('#btnprivate'))
  assert.equal(madePrivate(), 1)
  assert.deepEqual(turnedOff(), [LINK.linkId])
  assert.equal(told(), 'The slate is private, and its link for anyone is turned off.')
})

test('unticked there, the link stays on and the person is told; Cancel changes nothing', async (t) => {
  await openMenu(t)
  await click(find('[data-confirm-message] [data-share-also-link]'))
  await click(find('#btnprivate'))
  assert.equal(madePrivate(), 1)
  assert.deepEqual(turnedOff(), [])
  assert.equal(told(), 'The slate is private. Its link for anyone is still on.')
  await openMenu(t)
  await click(find('#btncancel'))
  assert.equal(madePrivate(), 0)
  assert.deepEqual(turnedOff(), [])
})

test('with no such link nothing is asked, and one that could not be looked up is said', async (t) => {
  linkOn = false
  const menu = openMenu
  const off = async () => { const was = answers['links.get']; answers['links.get'] = () => ({ ...was(), link: null }); try { await menu(t) } finally { answers['links.get'] = was } }
  await off()
  assert.equal(madePrivate(), 1)
  assert.equal(told(), '')
  const was = answers['links.get']
  answers['links.get'] = lost
  try { await openMenu(t) } finally { answers['links.get'] = was }
  assert.equal(madePrivate(), 1)
  assert.match(told(), /could not see whether it also has a link for anyone/)
})

const SHADOWS = 'Effects such as shadows, glows and blur are left out (1 note).'
const sentPictures = () => calls.filter(([name]) => name === 'sharedLinks.setPictures').map(([, input]) => input)
const drawnOn = (nodes) => ({ options: { id: 'slateX' }, exportJSON: () => JSON.stringify({ nodes }) })

test("a slate with effects the server cannot draw sends this browser's own picture, as one with a photo does", async (t) => {
  const { shareLink } = await import('../web/app/imports/api/client/sharedLinks.js')
  const note = (options) => ({ options: { id: 'a', text: 'Plan', ...options } })
  const link = { ...LINK, forms: ['view', 'png', 'svg'] }
  linkOn = true
  looks = null
  t.after(() => { delete answers['links.share'] })
  for (const [what, leftOut, nodes, sends] of [
    ['a shadow', [SHADOWS], [note({ elevation: 'e3' })], true],
    ['a photo', [], [note({ image: 'https://files.slatebox.test/a.png' })], true],
    ['plain notes', [], [note({})], false],
  ]) {
    calls.length = 0
    answers['links.share'] = () => ({ shareId: 'shareX', links: [], say: '', canShare: true, link: { ...link, ...(leftOut.length && { leftOut }) } })
    const answer = await shareLink({ shareId: 'shareX', engine: drawnOn(nodes), forms: ['view', 'png', 'svg'] })
    assert.deepEqual(sentPictures(), sends ? [{ linkId: LINK.linkId, version: 1, drawnFrom: 'slateX', png: 'data:image/png;base64,AAAA', svg: '<svg/>' }] : [], what)
    // what the link says of itself is read again once those pictures stand
    assert.equal(answer.link.leftOut, undefined, what)
  }
  // a font that does not come: no picture in another one is kept with the link, the server's stay, and what they leave out is said
  const { fonts } = document
  Object.defineProperty(document, 'fonts', { configurable: true, value: { forEach: (each) => each({ family: 'Lora', status: 'error' }), load: () => Promise.reject(new Error('network')), ready: Promise.resolve() } })
  try {
    calls.length = 0
    answers['links.share'] = () => ({ shareId: 'shareX', links: [], say: '', canShare: true, link: { ...link, leftOut: [SHADOWS] } })
    const slate = [note({ elevation: 'e3', fontFamily: 'Lora' })], answer = await shareLink({ shareId: 'shareX', engine: { ...drawnOn(slate), nodes: { allNodes: slate } }, forms: ['view', 'png', 'svg'] })
    assert.deepEqual([sentPictures(), answer.link.leftOut], [[], [SHADOWS]])
  } finally { if (fonts) Object.defineProperty(document, 'fonts', { configurable: true, value: fonts }); else delete document.fonts }
  // with no slate open here only the server can draw, and the answer says what is left out
  calls.length = 0
  answers['links.share'] = () => ({ shareId: 'shareX', links: [], say: '', canShare: true, link: { ...link, leftOut: [SHADOWS] } })
  assert.deepEqual((await shareLink({ shareId: 'shareX' })).link.leftOut, [SHADOWS])
  assert.deepEqual(sentPictures(), [])
})

test('the block says what the files of the link leave out', async (t) => {
  await openShare(t, () => ({ shareId: 'shareX', name: 'Plan', links: [file('view'), file('file', { format: 'png' })], say: '', canShare: true, link: { ...LINK, leftOut: [`PDF: ${SHADOWS}`] } }))
  assert.equal(find('[data-link-left-out]')?.textContent, `PDF: ${SHADOWS}`)
})

// What goes to a link's readers is what the person saw as they said yes. A teammate's change is on this screen before the
// server has it, so the page looks too, and the server's own picture of what was agreed to stands (server: putPictures).
const ASKS = 'The slate changed just now. Publish it as it is now?'
const photo = (id, more) => ({ options: { id, text: id, image: 'https://files.slatebox.test/a.png', ...more } })
test("a teammate's change after the yes: no picture of it is sent, and the window asks once more", async (t) => {
  const { shareLink } = await import('../web/app/imports/api/client/sharedLinks.js')
  const { trackSave } = await import('../web/app/imports/api/client/connectionWatch.js')
  t.after(() => { delete answers['links.share']; delete answers['sharedLinks.setPictures'] })
  linkOn = true
  looks = null
  const nodes = [photo('a')]
  const share = () => shareLink({ shareId: 'shareX', engine: drawnOn(nodes), forms: ['view', 'png'] })
  const answer = () => ({ shareId: 'shareX', links: [], say: '', canShare: true, link: LINK })
  // while the link was made
  calls.length = 0
  answers['links.share'] = () => { nodes.push(photo('b')); return answer() }
  assert.equal((await share()).link.moved, true)
  assert.deepEqual(sentPictures(), [])
  // agreed to as it is now: sent, and nothing more is asked
  answers['links.share'] = answer
  assert.equal((await share()).link.moved, undefined)
  assert.equal(sentPictures().length, 1)
  // the server knew of a change this screen has not shown yet
  answers['sharedLinks.setPictures'] = () => { throw Object.assign(new Error('x'), { error: 'slate_changed' }) }
  assert.equal((await share()).link.moved, true)
  // any other trouble with the pictures is no question
  answers['sharedLinks.setPictures'] = lost
  assert.equal((await share()).link.moved, undefined)
  delete answers['sharedLinks.setPictures']
  // while a save of their own was waited for: asked before anything is made
  calls.length = 0
  trackSave(new Promise((done) => { setTimeout(() => { nodes[0] = photo('a', { text: 'rewritten' }); done() }, 20) }))
  await assert.rejects(share(), (error) => error.reason === ASKS)
  assert.deepEqual(calls.filter(([name]) => name === 'links.share'), [])
})

test('the question stands in the window with its button, and pressing it publishes the slate as it is now', async (t) => {
  linkOn = true
  looks = null
  const nodes = [photo('a')]
  const host = win.document.body.appendChild(win.document.createElement('div'))
  const root = createRoot(host)
  t.after(async () => { delete answers['links.share']; await act(async () => { root.unmount() }); host.remove() })
  await act(async () => { root.render(React.createElement(MemoryRouter, null, React.createElement(LinkForAnyone, { shareId: 'shareX', engine: drawnOn(nodes) }))) })
  await settle()
  await click(host.querySelector('[data-link-change]'))
  await click(host.querySelector('[data-link-part="svg"]'))
  answers['links.share'] = () => { if (nodes.length < 2) nodes.push(photo('b')); return answers['links.get']() }
  calls.length = 0
  await click(host.querySelector('[data-link-update]'))
  assert.equal(host.querySelector('[data-link-outdated]')?.textContent, ASKS)
  assert.deepEqual(sentPictures(), [])
  await click(host.querySelector('[data-link-update]'))
  absent(host, '[data-link-outdated]')
  assert.equal(sentPictures().length, 1)
})

test('Ask Slatebox asks the same question on its card, with Update link', async (t) => {
  const { runChatAction } = await import('../web/app/imports/api/client/chatActions.js')
  const { linkState, openLinksCard } = await import('../web/app/imports/api/common/chat-intents/links-card.mjs')
  t.after(() => { delete answers['chatActions.run']; delete win.slate })
  linkOn = true
  looks = null
  const nodes = [photo('a')]
  win.slate = drawnOn(nodes)
  answers['chatActions.run'] = () => { nodes.push(photo('b')); return answers['links.get']() }
  calls.length = 0
  const body = await runChatAction('links.share', { shareId: 'shareX' })
  assert.deepEqual(sentPictures(), [])
  const card = linkState(openLinksCard({ intent: 'links.share', data: { shareId: 'shareX' } }), body)
  assert.ok(card.words.includes(ASKS), card.words)
  assert.ok(card.buttons.some(({ id }) => id === 'update'))
})
