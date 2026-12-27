// Ask Slatebox's export cards, rendered (the app's own JSX, React and MUI, under jsdom): the Save to card is the
// Export dialog's own card (PlaceCard, the same component and the same words, inline in the chat) and its button
// runs the entry's own action only on the person's click; the Download card's chips and Download call
// exports.slate / exports.presentation; the Mermaid card shows the text with Copy; the Embed card shows the code
// with Copy, and says so for a private slate; a pending card an agent asked for shows who asked, and Approve
// settles it before the same action runs.
// Run: node --test scripts/chat-cards-export-render.test.mjs
import './pay-sheet-render-hooks.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire, registerHooks } from 'node:module'
import { existsSync, statSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'

// The app's root paths ('/imports/...'), as Meteor resolves them; the slate drawer is a stand-in (it draws on a
// real canvas page).
const app = fileURLToPath(new URL('../web/app', import.meta.url))
registerHooks({
  resolve(specifier, context, next) {
    if (/\/slate\/placeDraw(\.js)?$/.test(specifier)) return { url: 'data:text/javascript,export const placeDrawer = () => async (f) => (f === "slides" ? [{ title: "One", image: "data:image/png;base64,AA" }] : "data:image/png;base64,AA")', shortCircuit: true }
    if (specifier.startsWith('/imports/')) {
      for (const ext of ['', '.mjs', '.js', '.jsx']) {
        const file = app + specifier + ext
        if (existsSync(file) && statSync(file).isFile()) return { url: pathToFileURL(file).href, shortCircuit: true }
      }
    }
    return next(specifier, context)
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
const copied = []
Object.defineProperty(win.navigator, 'clipboard', { value: { writeText: async (text) => { copied.push(text) } }, configurable: true })
// the result tab a built-in save opens inside the click (exportWindow.mjs): blocked here, as a browser may (the card copes)
const tabs = []
win.open = () => { tabs.push('opened'); return null }
globalThis.open = win.open

const calls = []
let answers = {}
globalThis.__paySheetTest = {
  settings: { public: {} }, userId: () => 'ada', user: () => null, subscribe: () => ({ ready: () => true }), watch: () => () => {},
  call: async (name, args) => {
    calls.push({ name, args })
    const answer = answers[name]
    if (answer === undefined) throw Object.assign(new Error(`no answer for ${name}`), { reason: `no answer for ${name}`, error: 'unknown' })
    return typeof answer === 'function' ? answer(args) : structuredClone(answer)
  },
}

const React = (await import('app:react')).default
const { createRoot } = await import('app:react-dom/client')
const { act } = await import('app:react')
const { getDefaultStore } = await import('app:jotai')
const { default: ChatIntentCard } = await import('../web/app/imports/ui/components/chat-cards/index.jsx')
const { enterpriseSlots } = await import('../web/app/imports/api/client/enterprise-slots.mjs')
const { currentSlate } = await import('../web/app/imports/ui/jotai/atoms.js')
const { default: ChatSaveTo } = await import('../enterprise/client/places/ChatSaveTo.jsx')
const { default: ChatPendingPlaces } = await import('../enterprise/client/places/ChatPendingPlaces.jsx')
const { default: PlaceCard } = await import('../enterprise/client/places/PlaceCard.jsx')
const { readEntry } = await import('../enterprise/client/places/place-model.mjs')
const { matchChatIntent } = await import('../web/app/imports/api/common/chat-intents/index.mjs')
const h = React.createElement
globalThis.IS_REACT_ACT_ENVIRONMENT = true
enterpriseSlots.api.fill('chat.saveTo', ChatSaveTo)
// the Save to entries' own names, as enterprise/client/index.jsx registers them from the gallery's data
const { registerSaveToNames } = await import('../web/app/imports/api/common/chat-intents/export.mjs')
registerSaveToNames(['Gamma doc', 'Gamma webpage', 'Google Drive', 'Google Docs', 'Google Slides', 'Canva design', 'Canva graphic'])

const settle = async () => {
  for (let i = 0; i < 6; i++) await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)) })
}
async function mount(node) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  await act(async () => { root.render(node) })
  await settle()
  return { host, q: (sel) => host.querySelector(sel), done: async () => { await act(async () => root.unmount()); host.remove() } }
}
const click = async (el) => {
  assert.ok(el, 'a button to click')
  await act(async () => { el.dispatchEvent(new win.MouseEvent('click', { bubbles: true })) })
  await settle()
}
const card = (say) => h(ChatIntentCard, { intent: matchChatIntent(say), shareId: 'shareX', onSettled: () => {} })

const CANVA_D = { entryId: 'canva.canva-design', place: 'export.saveTo', cardId: 'canva', system: 'Canva', label: 'Canva design', icon: 'canva', verb: 'deck', state: 'ready', runs: 'action', action: 'slates.saveToCanva', formats: ['design'], lands: 'link-note', sendsWords: 'This slate\'s notes as a PowerPoint file (its presentation\'s slides, when it has one)', costWords: 'Uses your Canva account' }
const CANVA_G = { ...CANVA_D, entryId: 'canva.canva-graphic', label: 'Canva graphic', verb: 'picture', formats: ['graphic'], sendsWords: 'A picture of this slate' }
const GAMMA_DOC = { entryId: 'gamma.gamma-doc', place: 'export.saveTo', cardId: 'gamma', system: 'Gamma', label: 'Gamma doc', icon: 'gamma', verb: 'doc', state: 'ready', runs: 'card', lands: ['embed-note'], sendsWords: 'The text of this slate' }
const GDOC = { entryId: 'googledrive.gdocs', place: 'export.saveTo', cardId: 'googledrive', system: 'Google Drive', label: 'Google Docs', icon: 'googledrive', verb: 'doc', state: 'ready', runs: 'action', action: 'google.exportDoc', client: 'render', lands: 'file', sendsWords: 'The text of this slate\'s notes and a picture of it' }

test('"export to Canva": the Save to card is the Export dialog\'s own card for Canva design, word for word; nothing runs until the click, which calls slates.saveToCanva', async () => {
  calls.length = 0
  answers = { 'places.saveTo': { entry: CANVA_D, others: [CANVA_G] }, 'slates.saveToCanva': { format: 'design', link: 'https://www.canva.com/design/D1/edit', what: 'slate', warnings: [] } }
  const chat = await mount(card('export to Canva'))
  assert.deepEqual(calls.map((c) => [c.name, c.args]), [['places.saveTo', { shareId: 'shareX', to: 'Canva', check: true }]], 'opening it only asks which entry')
  const inline = chat.q('[data-place-card]')
  assert.equal(inline.getAttribute('data-place-entry'), 'canva.canva-design')
  assert.ok(chat.q('[data-save-to-entry="canva.canva-graphic"]'), 'Canva graphic one click away')
  // the Export dialog's card for the same entry: the same component, the same words and buttons
  const dialog = await mount(h(PlaceCard, { entry: readEntry(CANVA_D), shareId: 'shareX', inline: true, onClose: () => {} }))
  const words = (host) => [...host.querySelectorAll('[data-place-card] [data-place-line], [data-place-card] h2, [data-place-card] button')].map((el) => el.textContent.trim())
  assert.deepEqual(words(chat.host), words(dialog.host))
  assert.match(inline.textContent, /Sends: This slate's notes as a PowerPoint file/)
  assert.match(inline.textContent, /Lands: In your own Canva, opened in a new tab, with its link in a note on this slate\./)
  await dialog.done()
  calls.length = 0
  await click(chat.q('[data-place-approve]'))
  assert.deepEqual(calls.map((c) => [c.name, c.args]), [['slates.saveToCanva', { shareId: 'shareX', format: 'design' }]])
  assert.equal(chat.q('[data-place-done]')?.textContent, 'Done. Open it below.', 'the browser blocked the tab, so none is spoken of')
  assert.equal(chat.q('[data-place-open]').getAttribute('href'), 'https://www.canva.com/design/D1/edit')
  await chat.done()
  // a browser that lets the tab open: it goes to the design, and the card says so
  const tab = { closed: false, document: null, location: { replace(url) { this.href = url } }, close() {} }
  const blocked = win.open
  win.open = () => tab
  try {
    const opens = await mount(h(PlaceCard, { entry: readEntry(CANVA_D), shareId: 'shareX', inline: true, onClose: () => {} }))
    await click(opens.q('[data-place-approve]'))
    assert.equal(opens.q('[data-place-done]')?.textContent, 'Done. It is open in a new tab.')
    await opens.done()
  } finally {
    win.open = blocked
  }
})

test('a Gamma doc: the card waits while Gamma makes it, speaks of no new tab, and finds the note that lands after the link', async () => {
  const waiting = { cardId: 'c1', connectionId: 'cg', state: 'waiting', mine: true, preview: { title: 'Q3 launch', body: 'Q3' } }
  const link = 'https://gamma.app/docs/abc123'
  let now = waiting
  answers = { 'places.run': { cards: [waiting] }, 'connectors.approve': () => ({ card: now }), 'connectors.outsideActions': () => ({ cards: [now] }) }
  // the card's 3 seconds between looks, run by hand; one it calls off is gone, as with the real timer
  const looks = []
  const real = { set: globalThis.setTimeout, clear: globalThis.clearTimeout }
  globalThis.setTimeout = (fn, ms, ...rest) => {
    if (ms !== 3000) return real.set(fn, ms, ...rest)
    looks.push(fn)
    return fn
  }
  globalThis.clearTimeout = (id) => (looks.includes(id) ? void looks.splice(looks.indexOf(id), 1) : real.clear(id))
  const look = async (card) => {
    now = card
    assert.ok(looks.length, 'the card looks again')
    await act(async () => { await looks.pop()() })
    await settle()
  }
  try {
    const card = await mount(h(PlaceCard, { entry: readEntry(GAMMA_DOC), shareId: 'shareX', inline: true, onClose: () => {} }))
    const step = () => card.q('[data-place-card]').getAttribute('data-place-card')
    now = { ...waiting, state: 'done', following: 'Gamma is still making it, so it isn\'t finished yet. Look again in a minute.' }
    await click(card.q('[data-place-approve]'))
    await look(now)
    assert.equal(step(), 'sending', 'still being made')
    await look({ ...waiting, state: 'done', link })
    assert.equal(card.q('[data-place-done]')?.textContent, 'Done. Open it below.')
    assert.equal(card.q('[data-place-open]').getAttribute('href'), link)
    await look({ ...waiting, state: 'done', link, resultNodeId: 'n9' })
    assert.equal(card.q('[data-place-done]').textContent, 'Made. It is on the slate.')
    await card.done()
    // the wait given up: why and where to look, and nothing that would make (and pay for) it once more
    now = waiting
    looks.length = 0
    const given = await mount(h(PlaceCard, { entry: readEntry(GAMMA_DOC), shareId: 'shareX', inline: true, onClose: () => {} }))
    await click(given.q('[data-place-approve]'))
    await look({ ...waiting, state: 'done', stopped: 'Slatebox stopped checking on it before Gamma finished it. Look for it in Gamma.' })
    assert.match(given.q('[data-place-failed]').textContent, /Look for it in Gamma\.$/)
    assert.deepEqual([...given.host.querySelectorAll('button')].map((b) => b.textContent), ['Close'])
    await given.done()
  } finally {
    globalThis.setTimeout = real.set
    globalThis.clearTimeout = real.clear
  }
})

test('"export to Canva" when Canva is not connected: the Connect card, which only reads the connect link (the person connects it)', async () => {
  calls.length = 0
  answers = {
    'places.saveTo': { entry: { ...CANVA_D, state: 'connect' }, others: [], connectUrl: 'https://app.slatebox.test/integrations?open=canva' },
    'integrations.connectLink': { cardId: 'canva', url: 'https://app.slatebox.test/integrations?connect=canva', needsApp: 'canva', signIn: 'oauth', state: 'connect', card: { id: 'canva', name: 'Canva', job: 'Designs', lands: 'Designs', cost: 'Uses your Canva account', kind: 'native', signIn: 'oauth' }, integrationId: null, onSlate: null, connect: { actionId: 'canva.connect', args: {} }, consent: null, disconnect: null, invite: null },
  }
  const chat = await mount(card('export to Canva'))
  assert.equal(chat.q('[data-chat-card="saveTo"]').getAttribute('data-state'), 'connect')
  assert.deepEqual(calls.map((c) => c.name), ['places.saveTo', 'integrations.connectLink'])
  assert.deepEqual(calls[1].args, { cardId: 'canva', shareId: 'shareX' })
  assert.match(chat.host.textContent, /Connect Canva/)
  assert.equal(chat.q('[data-place-approve]'), null, 'nothing to send before it is connected')
  await chat.done()
})

test('"save as a Google Doc": the card draws the slate\'s picture and calls google.exportDoc only on the click', async () => {
  calls.length = 0
  tabs.length = 0
  answers = { 'places.saveTo': { entry: GDOC, others: [] }, 'google.lastDoc': null, 'google.exportDoc': { link: 'https://docs.google.com/document/d/d1/edit' } }
  const chat = await mount(card('save as a Google Doc'))
  assert.deepEqual(calls.map((c) => c.name), ['places.saveTo', 'google.lastDoc'])
  calls.length = 0
  await click(chat.q('[data-place-approve]'))
  assert.deepEqual(calls.map((c) => [c.name, c.args]), [['google.exportDoc', { shareId: 'shareX', image: 'data:image/png;base64,AA' }]])
  await chat.done()
})

test('a name this slate cannot be saved to: what it can be saved to, one click each', async () => {
  calls.length = 0
  answers = { 'places.saveTo': () => { throw Object.assign(new Error('Slatebox can save this slate to Canva design, Google Docs.'), { reason: 'Slatebox can save this slate to Canva design, Google Docs.', error: 'not_found', details: { offered: ['Canva design', 'Google Docs'] } }) } }
  const chat = await mount(card('export to Notion'))
  assert.equal(chat.q('[data-chat-card="saveTo"]').getAttribute('data-state'), 'none')
  assert.ok(chat.q('[data-save-to-pick="Google Docs"]'))
  await chat.done()
})

test('"download as PDF": the Download card\'s chips; Download calls exports.slate; PowerPoint calls exports.presentation', async () => {
  calls.length = 0
  answers = { 'exports.slate': (a) => ({ url: `https://app.slatebox.test/exports/t/q1.${a.format}`, fileName: `q1.${a.format}` }), 'exports.presentation': (a) => ({ url: 'https://app.slatebox.test/exports/t/q1.pptx', fileName: 'q1.pptx' }) }
  const chat = await mount(card('download as PDF'))
  assert.deepEqual([...chat.host.querySelectorAll('[data-download-format]')].map((el) => el.textContent), ['PDF', 'PNG', 'SVG', 'PowerPoint', 'Excalidraw', 'draw.io', 'Mermaid'])
  assert.equal(calls.length, 0, 'nothing is made before Download')
  await click(chat.q('[data-download-go]'))
  assert.deepEqual(calls.map((c) => [c.name, c.args]), [['exports.slate', { shareId: 'shareX', format: 'pdf' }]])
  assert.match(chat.q('[data-download-done]').textContent, /Downloaded q1\.pdf/)
  await click(chat.q('[data-download-format="pptx"]'))
  calls.length = 0
  await click(chat.q('[data-download-go]'))
  assert.deepEqual(calls.map((c) => [c.name, c.args]), [['exports.presentation', { shareId: 'shareX', format: 'pptx' }]])
  await chat.done()
})

test('"give me the Mermaid": the text and Copy (slates.exportMermaid)', async () => {
  calls.length = 0
  copied.length = 0
  answers = { 'slates.exportMermaid': { name: 'Q1', mermaid: 'flowchart TD\n  A[Launch plan]', warnings: [] } }
  const chat = await mount(card('give me the Mermaid'))
  assert.deepEqual(calls.map((c) => [c.name, c.args]), [['slates.exportMermaid', { shareId: 'shareX' }]])
  assert.equal(chat.q('[data-mermaid-text]').textContent, 'flowchart TD\n  A[Launch plan]')
  await click(chat.q('[data-mermaid-copy]'))
  assert.deepEqual(copied, ['flowchart TD\n  A[Launch plan]'])
  await chat.done()
})

test('"make an embed": the code and Copy (embeds.get for the slate\'s own address); a private slate says so and asks nothing', async () => {
  const store = getDefaultStore()
  store.set(currentSlate, { shareId: 'shareX', options: { name: 'Q1', isPublic: true } })
  calls.length = 0
  copied.length = 0
  answers = { 'embeds.get': { html: '<iframe src="https://app.slatebox.test/embed/shareX"></iframe>', url: 'https://app.slatebox.test/canvas/shareX' } }
  const chat = await mount(card('make an embed'))
  assert.deepEqual(calls.map((c) => [c.name, c.args]), [['embeds.get', { url: 'https://app.slatebox.test/canvas/shareX' }]])
  await click(chat.q('[data-embed-copy]'))
  assert.deepEqual(copied, ['<iframe src="https://app.slatebox.test/embed/shareX"></iframe>'])
  await chat.done()
  store.set(currentSlate, { shareId: 'shareX', options: { name: 'Q1' } })
  calls.length = 0
  const priv = await mount(card('embed code'))
  assert.equal(calls.length, 0)
  assert.match(priv.q('[data-embed-warning="private"]').textContent, /private, so it does not embed/)
  await priv.done()
})

test('a pending card an agent asked for: who asked, the same card; Approve settles it as the person\'s, then slates.saveToCanva runs from the click', async () => {
  calls.length = 0
  answers = {
    'places.pending': { pending: [{ cardId: 'hPending12345', by: 'Claude', expiresAt: '2026-12-05T12:00:00.000Z', format: 'design', entry: CANVA_D }] },
    'places.settlePending': (a) => ({ ...a, state: a.outcome }),
    'slates.saveToCanva': { link: 'https://www.canva.com/design/D1/edit', format: 'design', what: 'slate', warnings: [] },
  }
  const chat = await mount(h(ChatPendingPlaces, { shareId: 'shareX' }))
  assert.match(chat.host.textContent, /An agent asked to save this slate\. It waits for you\./)
  assert.match(chat.q('[data-place-line="asked"]').textContent, /Asked by: Claude\. Nothing is sent until you approve it\./)
  calls.length = 0
  await click(chat.q('[data-place-approve]'))
  assert.deepEqual(calls.map((c) => [c.name, c.args]), [['places.settlePending', { cardId: 'hPending12345', outcome: 'approved' }], ['slates.saveToCanva', { shareId: 'shareX', format: 'design' }]])
  await chat.done()
})

// The cards keep reading (a pending card is read again every little while): the page closes when the tests end.
test.after(() => setTimeout(() => process.exit(), 20).unref?.())
