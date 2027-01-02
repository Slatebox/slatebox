// Ask Slatebox's Connect card, rendered (the app's own JSX, React and MUI, under jsdom): its four
// states (connected, connect, add, unset) as the link from integrations.connectLink says, what each
// offers, and what a click runs: Connect starts the sign-in window (the enterprise slot's runner) with
// the link's own plan, then the tools are chosen here and saved with integrations.connect; Add puts a
// no-sign-in vendor onto the slate; unset offers nothing to click. Also the disconnect card's
// Confirm and Cancel, and the connected list.
// Run: node --test scripts/chat-cards-render.test.mjs
import './pay-sheet-render-hooks.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire, registerHooks } from 'node:module'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { none } from './dom-assert.mjs'

// The app's root paths ('/imports/...'), as Meteor resolves them (VendorLogo.jsx imports one).
const app = fileURLToPath(new URL('../web/app', import.meta.url))
registerHooks({
  resolve(specifier, context, next) {
    // (the cut-out's upload asks it for the login token; nothing here uploads)
    if (specifier === 'meteor/accounts-base') return { url: 'data:text/javascript,export const Accounts = { _storedLoginToken: () => null }', shortCircuit: true }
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
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/canvas/x', pretendToBeVisual: true })
const win = dom.window
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MouseEvent']) {
  Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
}
win.matchMedia = (query) => ({ matches: false, media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
globalThis.matchMedia = win.matchMedia

const calls = []
let answers = {}
globalThis.__paySheetTest = {
  settings: { public: {} }, userId: () => 'ana', user: () => null, subscribe: () => ({ ready: () => true }), watch: () => () => {},
  call: async (name, args) => {
    calls.push({ name, args })
    const answer = answers[name]
    if (answer === undefined) throw Object.assign(new Error(`no answer for ${name}`), { reason: `no answer for ${name}` })
    return typeof answer === 'function' ? answer(args) : structuredClone(answer)
  },
}

const React = (await import('app:react')).default
const { createRoot } = await import('app:react-dom/client')
const { act } = await import('app:react')
const { default: ChatIntentCard, CHAT_CARDS } = await import('../web/app/imports/ui/components/chat-cards/index.jsx')
const { enterpriseSlots } = await import('../web/app/imports/api/client/enterprise-slots.mjs')
const h = React.createElement
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const signIns = []
enterpriseSlots.api.fill('chat.connectSignIn', async (plan) => {
  signIns.push(plan)
  return { ok: true }
})

const settle = async () => {
  for (let i = 0; i < 4; i++) await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)) })
}
async function mount(node) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  await act(async () => { root.render(node) })
  await settle()
  return { host, done: async () => { await act(async () => root.unmount()); host.remove() } }
}
const click = async (el) => {
  assert.ok(el, 'a button to click')
  await act(async () => { el.dispatchEvent(new win.MouseEvent('click', { bubbles: true })) })
  await settle()
}

const POSTHOG = { name: 'PostHog', job: 'Product numbers', lands: 'Brings product trends, funnels, feature flags and experiments onto the slate.', cost: 'Uses your PostHog account', kind: 'mcp', signIn: 'oauth' }
const linkOf = (cardId, card, extra) => ({ cardId, url: `https://app.slatebox.test/integrations?connect=${cardId}`, needsApp: null, signIn: card.signIn, card: { id: cardId, ...card }, integrationId: null, onSlate: null, connect: null, consent: null, disconnect: null, invite: null, ...extra })
const intent = (card, cardId, vendor, extra = {}) => ({ intent: `integrations.${card}`, actionId: 'integrations.connectLink', card, args: { cardId, vendor, ...extra }, confirm: card === 'disconnect', personOnly: true, mcpTool: 'get_connect_link' })

test('the card registry maps each kind to its component', () => {
  // Restated (conversational parity u3, 2026-12-04): export, download, Mermaid and embed cards (scripts/chat-cards-export-render.test.mjs).
  // Restated (course from your own posts, 2026-12-05): the Make it a course card (chat-intents/course.mjs).
  // Restated (My courses, 2026-12-05): the My courses card ("show my courses", "continue my course"; scripts/my-courses.test.mjs).
  // Restated (free Pro for teachers, 2026-12-05): the Free for teachers card (chat-intents/education.mjs).
  // Restated (show my classes, 2026-12-06): the Classes card (chat-intents/classes.mjs; scripts/classes-intent.test.mjs).
  // Restated (Team from a shared slate, 2026-12-10): the worked-together card (chat-intents/team.mjs; scripts/together-card-render.test.mjs).
  // Restated (pictures anyone may use, 2026-12-21): the Find a picture card (chat-intents/pictures.mjs).
  // Restated (your own photos, 2026-12-21): the photos card (chat-intents/photos.mjs), off with the studio's setting.
  // Restated (a page of a design checked, and its file, 2026-12-22): design/PageCards.jsx, in a chunk of their own.
  // Restated (cut out a photo, 2026-12-26): which photo, when a request can mean more than one (chat-intents/cutout.mjs).
  // Restated (notes copied to another slate, 2026-12-28): the copy card (chat-intents/copy-notes.mjs).
  // Restated (a presentation as a video, 2026-12-28): the Save as video card (chat-intents/export.mjs; scripts/presentation-video-ask.test.mjs).
  // Restated (finished pages to look through, 2026-12-27): the page gallery's card ("show me your newsletters"), scripts/design-gallery.test.mjs.
  assert.deepEqual(Object.keys(CHAT_CARDS).sort(), ['classes', 'connect', 'connected', 'copy-notes', 'course', 'cut-out', 'design-check', 'design-file', 'disconnect', 'download', 'embed', 'invite', 'mermaid', 'my-courses', 'photos', 'pictures', 'ready', 'save-to', 'teach', 'together-team', 'video'])
})

test('the Find a picture card shows what was asked for with its source and license, and a press adds one to this slate', async () => {
  const { default: PicturesCard } = await import('../web/app/imports/ui/components/chat-cards/PicturesCard.jsx')
  const credit = { source: 'Art Institute of Chicago', license: 'CC0 1.0' }
  const picture = (id, title) => ({ id, title, credit, preview: 'data:image/webp;base64,AA' })
  const intent = { intent: 'pictures.find', actionId: 'pictures.search', card: 'pictures', args: { query: 'lighthouse' }, confirm: false, personOnly: true, mcpTool: null }
  const settled = []
  calls.length = 0
  answers = {
    'pictures.search': ({ page }) => (page ? { pictures: [picture('aic:2', 'Harbor')], more: false } : { pictures: [picture('aic:1', 'Lighthouse')], more: true }),
    'slates.addPicture': { message: 'Added "Lighthouse". Art Institute of Chicago, CC0 1.0.', revision: 7, nodeId: 'pic' },
  }
  const { canvasOpened, isOwnRun } = await import('../web/app/imports/api/client/ownRuns.mjs')
  const slate = {}, closed = canvasOpened('s1', slate)
  const { host, done } = await mount(h(PicturesCard, { intent, shareId: 's1', onSettled: (text) => settled.push(text) }))
  assert.deepEqual(calls, [{ name: 'pictures.search', args: { q: 'lighthouse', page: 0, shareId: 's1', previews: true } }])
  assert.equal(host.querySelector('[data-picture-id]').getAttribute('aria-label'), 'Add Lighthouse, Art Institute of Chicago, CC0 1.0')
  assert.match(host.textContent, /Press one to add it\./)
  await click([...host.querySelectorAll('button')].find((b) => b.textContent === 'More pictures'))
  assert.deepEqual([...host.querySelectorAll('[data-picture-id]')].map((b) => b.dataset.pictureId), ['aic:1', 'aic:2'])
  await click(host.querySelector('[data-picture-id="aic:1"]'))
  assert.deepEqual(calls.at(-1), { name: 'slates.addPicture', args: { shareId: 's1', pictureId: 'aic:1' } })
  assert.deepEqual(settled, ['Added "Lighthouse". Art Institute of Chicago, CC0 1.0. It is beside your notes.'])
  // on a slate with nothing on it, it stands in the middle, and that is what is said
  const bare = canvasOpened('s-bare', { nodes: { allNodes: [] } }), first = []
  const bareCard = await mount(h(PicturesCard, { intent, shareId: 's-bare', onSettled: (text) => first.push(text) }))
  await click(bareCard.host.querySelector('[data-picture-id="aic:1"]'))
  assert.deepEqual(first, ['Added "Lighthouse". Art Institute of Chicago, CC0 1.0. It is in the middle of your slate.'])
  bare(); await bareCard.done()
  // the canvas on this page takes it as this person's own step, so their Undo takes it off; nobody else's run is
  assert.equal(await isOwnRun(slate, { revision: 7 }), true)
  assert.equal(await isOwnRun(slate, { revision: 8 }), false)
  closed()
  await done()
  // the pictures come after the conversation scrolled to the turn: it goes on to them
  answers = { 'pictures.search': { pictures: [picture('aic:1', 'Lighthouse')], more: false } }
  const place = win.Element.prototype.getBoundingClientRect
  win.Element.prototype.getBoundingClientRect = function () { return this.matches('[data-turn-choices]') ? { top: 150, height: 90 } : { top: 0, height: 0 } }
  Object.defineProperties(win.HTMLElement.prototype, { clientHeight: { configurable: true, get: () => 190 }, scrollHeight: { configurable: true, get: () => 600 } })
  const inPanel = () => mount(h('div', { 'data-conversation-history': 'bottom' }, h('div', { 'data-chat-turn': 'slatebox' }, h(PicturesCard, { intent, shareId: 's1' }))))
  const area = await inPanel()
  // and where there are none, to the words that say why: nothing found, or no answer
  answers = { 'pictures.search': { pictures: [], more: false } }
  const bareArea = await inPanel()
  answers = { 'pictures.search': () => { throw Object.assign(new Error('x'), { reason: 'The picture collections did not answer just now.' }) } }
  const downArea = await inPanel()
  win.Element.prototype.getBoundingClientRect = place
  delete win.HTMLElement.prototype.clientHeight
  delete win.HTMLElement.prototype.scrollHeight
  assert.equal(area.host.querySelector('[data-conversation-history]').scrollTop, 58)
  await area.done()
  for (const one of [bareArea, downArea]) {
    assert.equal(one.host.querySelector('[data-turn-choices]')?.dataset.picturesSaid, '')
    assert.equal(one.host.querySelector('[data-conversation-history]').scrollTop, 58)
    await one.done()
  }
  // nothing found, and a failure: said calmly in words, with the search box still there
  answers = { 'pictures.search': { pictures: [], more: false } }
  const empty = await mount(h(PicturesCard, { intent, shareId: 's1' }))
  assert.match(empty.host.querySelector('[data-pictures-said]').textContent, /\w/)
  assert.ok(empty.host.querySelector('[data-pictures-words]'))
  await empty.done()
  answers = { 'pictures.search': () => { throw Object.assign(new Error('x'), { reason: 'The picture collections did not answer just now. Try again in a moment, or upload a picture.' }) } }
  const failed = await mount(h(PicturesCard, { intent, shareId: 's1' }))
  assert.match(failed.host.textContent, /did not answer just now/)
  // no pictures: neither the card nor the words above it ask for a press on one
  const { intentReply } = await import('../web/app/imports/api/common/chat-intents/index.mjs')
  const { PICTURE_ROWS } = await import('../web/app/imports/api/common/chat-intents/pictures.mjs'), above = intentReply(intent, PICTURE_ROWS)
  for (const words of [failed.host.textContent, above]) assert.doesNotMatch(words, /press/i)
  assert.match(above, /lighthouse/)
  await failed.done()
  // none, and the server says why: that is what stands there
  answers = { 'pictures.search': { pictures: [], more: false, notice: 'One collection did not answer.' } }
  const noticed = await mount(h(PicturesCard, { intent, shareId: 's1' }))
  assert.match(noticed.host.textContent, /One collection did not answer\./)
  await noticed.done()
})

test('the words above the pictures say that they were looked for once they were, and a refused search says only why', async () => {
  const { default: RoutedIntentCard } = await import('../web/app/imports/ui/components/chat-cards/RoutedIntentCard.jsx')
  const { intentReply } = await import('../web/app/imports/api/common/chat-intents/index.mjs')
  const { PICTURE_ROWS } = await import('../web/app/imports/api/common/chat-intents/pictures.mjs')
  const intent = { intent: 'pictures.find', actionId: 'pictures.search', card: 'pictures', args: { query: 'lighthouse' }, confirm: false, personOnly: true, mcpTool: null }
  const type = async (host, words) => {
    const box = host.querySelector('[data-pictures-words]')
    Object.getOwnPropertyDescriptor(win.HTMLInputElement.prototype, 'value').set.call(box, words)
    await act(async () => { box.dispatchEvent(new win.Event('input', { bubbles: true })) })
    await click([...host.querySelectorAll('button')].find((b) => b.textContent === 'Search'))
  }
  // a turn as the conversations draw it: its words, and the card under them
  const seen = []
  const Turn = () => {
    const [turn, setTurn] = React.useState({ reply: intentReply(intent, PICTURE_ROWS), attach: { type: 'intent', intent } })
    seen.push(turn.reply)
    return h('div', {}, h('p', { 'data-words': '' }, turn.reply), turn.attach && h(RoutedIntentCard, { routed: turn.attach, shareId: 's1', onChange: setTurn }))
  }
  const words = (host) => host.querySelector('[data-words]').textContent
  const PRO = 'Image search and image generation come with Slatebox Pro or a balance. Get Pro or top up in your profile.'
  const pay = () => { throw Object.assign(new Error('x'), { error: 'pro-required', reason: PRO, details: { pay: { action: 'pro' } } }) }
  const { settings } = globalThis.__paySheetTest
  settings.public.metered = true
  answers = { 'pictures.search': pay }
  const refused = await mount(h(Turn))
  assert.equal(words(refused.host), PRO)
  assert.equal(refused.host.textContent.split('Slatebox Pro or a balance').length, 2, 'said once')
  assert.doesNotMatch(refused.host.textContent, /looked for|Looking for|Public domain|Nothing found/)
  assert.doesNotMatch(seen.join(' '), /I looked for/)
  assert.ok(refused.host.querySelector('[data-inline-pay] [data-pay-action]'), 'the way on stands under it')
  // the next one is answered: now it was looked for, by the words asked last
  answers = { 'pictures.search': { pictures: [], more: false } }
  await type(refused.host, 'harbor')
  assert.equal(words(refused.host), 'I looked for public domain and CC0 pictures of harbor.')
  assert.match(refused.host.querySelector('[data-pictures-said]').textContent, /Nothing found for "harbor"/)
  // and refused again, the old words go
  answers = { 'pictures.search': pay }
  await type(refused.host, 'boat')
  assert.equal(words(refused.host), PRO)
  await refused.done()
  // the collections did not answer: why, and once
  answers = { 'pictures.search': () => { throw Object.assign(new Error('x'), { reason: 'The picture collections did not answer just now.' }) } }
  const down = await mount(h(Turn))
  assert.equal(words(down.host), 'The picture collections did not answer just now.')
  assert.equal(down.host.textContent.split('did not answer').length, 2)
  assert.doesNotMatch(down.host.textContent, /looked for|Looking for/)
  await down.done()
  delete settings.public.metered
  // the slate's own conversation takes the words the same way, and keeps the card
  const native = readFileSync(new URL('../web/app/imports/ui/components/NativeCanvasConversation.jsx', import.meta.url), 'utf8')
  assert.match(native, /onReply=\{said=>\{const row=historyNow\.current\.find\(one=>one\.id===turn\.id\);if\(row && row\.reply!==said\) remember\(\{\.\.\.row,reply:said\}\)\}\}/)
})

test('the pictures sheet tells a guest what finding pictures takes before they type a word, and once', async () => {
  const { default: PicturePanel } = await import('../web/app/imports/ui/components/stylebar/PicturePanel.jsx')
  const { outsideSearchTold } = await import('../web/app/imports/ui/components/stylebar/useOutsideSearch.js')
  const asGuest = globalThis.__paySheetTest.user
  const line = (host) => host.querySelector('[data-pictures-first]')?.textContent
  for (const [needPro, says] of [[true, 'Finding pictures comes with Slatebox Pro or a balance. Signing in is the first step.'], [false, 'Finding pictures needs an account. Sign in to search.']]) {
    globalThis.__paySheetTest.user = () => ({ _id: 'ana', isAnonymous: true })
    outsideSearchTold('x', { outsideSearch: true, picturesNeedPro: needPro })
    let asked = 0
    answers = { 'images.search': () => { throw Object.assign(new Error('x'), { error: 'register', reason: says }) } }
    const { host, done } = await mount(h(PicturePanel, { onPick() {}, onRemove() {}, onRegister: () => { asked += 1 } }))
    assert.equal(line(host), says)
    const box = host.querySelector('input[type="search"]')
    Object.getOwnPropertyDescriptor(win.HTMLInputElement.prototype, 'value').set.call(box, 'lighthouse')
    await act(async () => { box.dispatchEvent(new win.Event('input', { bubbles: true })) })
    await act(async () => { box.closest('form').dispatchEvent(new win.Event('submit', { bubbles: true, cancelable: true })) })
    await settle()
    assert.equal(asked, 1)
    assert.equal(host.querySelector('[role="alert"]').textContent, says)
    assert.equal(line(host), undefined)
    await done()
  }
  globalThis.__paySheetTest.user = () => ({ _id: 'ana' })
  const member = await mount(h(PicturePanel, { onPick() {}, onRemove() {} }))
  assert.equal(line(member.host), 'A search counts as agent use.')
  await member.done()
  globalThis.__paySheetTest.user = asGuest
})

test('the Classes card ("show my classes") lists the classes from classes.list and opens the Classes page; it changes nothing', async () => {
  const { default: ClassesCard } = await import('../web/app/imports/ui/components/chat-cards/ClassesCard.jsx')
  const { MemoryRouter } = await import('../web/app/imports/ui/router.js')
  const card = (intent) => h(MemoryRouter, null, h(ClassesCard, { intent }))
  calls.length = 0
  answers = { 'classes.list': { classes: [
    { classId: 'c1', name: 'Biology', period: 'Period 2', studentCount: 24, teacher: true },
    // as classes.create names it (classProjectName): the period is in the name, so it is not said again
    { classId: 'c4', name: 'Physics · P3', period: '3', studentCount: 18, teacher: true },
    { classId: 'c2', name: 'Chemistry', studentCount: 1, teacher: true, lastTerm: true },
    { classId: 'c3', name: 'Old club', archived: true },
  ] } }
  const intent = { intent: 'classes.mine', actionId: 'classes.list', card: 'classes', args: {}, confirm: false, personOnly: false, mcpTool: 'list_classes' }
  const { host, done } = await mount(card(intent))
  assert.deepEqual(calls.map((c) => c.name), ['classes.list'])
  assert.match(host.textContent, /Here are your 3 classes\./)
  assert.deepEqual([...host.querySelectorAll('[data-classes-card-class]')].map((li) => li.textContent), ['Biology · Period 2 · 24 students', 'Physics · P3 · 18 students', 'Chemistry · 1 student · Last term'])
  assert.equal(host.querySelector('[data-classes-card-open]').getAttribute('href'), '/classes')
  await done()
  answers = { 'classes.list': { classes: [] } }
  const empty = await mount(card(intent))
  assert.match(empty.host.textContent, /You have no classes yet\. Add one on the Classes page\./)
  assert.equal(empty.host.querySelector('[data-classes-card-open]').getAttribute('href'), '/classes')
  await empty.done()
  answers = {}
  const failed = await mount(card(intent))
  assert.ok(failed.host.querySelector('[data-chat-card-error]'), 'a failed read says so')
  assert.equal(failed.host.querySelector('[data-classes-card-open]').getAttribute('href'), '/classes', 'and still opens Classes')
  await failed.done()
  answers = {}
})

test('the Make it a course card opens the builder with what was named; nothing runs before the click', async () => {
  calls.length = 0
  const intent = { intent: 'courses.fromResources', actionId: 'courses.resources.add', card: 'course', args: { urls: 'https://blog.slatebox.com/a/', slate: true, go: true }, confirm: false, personOnly: false, mcpTool: 'add_course_resource' }
  const { host, done } = await mount(h(CHAT_CARDS.course, { intent, shareId: 'sh1' }))
  const open = host.querySelector('[data-course-card-open]')
  assert.equal(open.textContent, 'Build it now')
  assert.equal(open.getAttribute('href'), '/courses/new?from=https%3A%2F%2Fblog.slatebox.com%2Fa%2F&slate=sh1&go=1')
  assert.match(host.textContent, /This slate/)
  assert.equal(calls.length, 0, 'no call until the person presses it')
  await done()
})

test('connect: logo, what it is for, what lands, how to sign in, the cost; Connect runs the link\'s plan in the sign-in window, then the tools are chosen here', async () => {
  calls.length = 0
  answers = {
    'integrations.connectLink': linkOf('posthog', POSTHOG, { state: 'connect', connect: { actionId: 'connectors.signIn', args: { address: 'https://mcp.posthog.com/mcp' } }, consent: { discover: 'integrations.discover', save: 'integrations.connect', address: 'https://mcp.posthog.com/mcp' } }),
    'integrations.discover': { tools: [{ name: 'query-run', title: 'Run a query', group: 'lookup', hash: 'a'.repeat(64), policy: 'allow' }, { name: 'feature-flag-update', title: 'Update a flag', group: 'change', hash: 'b'.repeat(64), policy: 'off' }] },
    'integrations.connect': { integrationId: 'int-ph', name: 'PostHog', status: 'active' },
  }
  const settled = []
  const card = await mount(h(ChatIntentCard, { intent: intent('connect', 'posthog', 'PostHog'), shareId: 'slate-1', onSettled: (said) => settled.push(said) }))
  const q = (sel) => card.host.querySelector(sel)
  assert.deepEqual(calls[0], { name: 'integrations.connectLink', args: { cardId: 'posthog', shareId: 'slate-1' } })
  assert.equal(q('[data-connect-state]').getAttribute('data-connect-state'), 'connect')
  assert.ok(q('[data-vendor-logo="posthog"]'), 'PostHog\'s logo')
  assert.match(card.host.textContent, /Connect PostHog/)
  assert.match(card.host.textContent, /Product numbers/)
  assert.match(card.host.textContent, /funnels, feature flags/)
  assert.match(q('[data-connect-signin]').textContent, /Sign in on PostHog's own page/)
  assert.equal(q('[data-connect-cost]').textContent, 'Uses your PostHog account')
  assert.equal(q('[data-connect-link]').getAttribute('href'), 'https://app.slatebox.test/integrations?connect=posthog')
  // nothing has been asked of PostHog until the person clicks
  assert.equal(signIns.length, 0)
  await click(q('[data-connect-go="connect"]'))
  assert.deepEqual(signIns.at(-1), { actionId: 'connectors.signIn', args: { address: 'https://mcp.posthog.com/mcp' }, cardId: 'posthog' })
  assert.equal(q('[data-connect-state]').getAttribute('data-connect-state'), 'consent')
  assert.match(card.host.textContent, /Choose what PostHog may do/)
  assert.match(card.host.textContent, /Update a flag \(makes changes, each on a card you approve\)/)
  calls.length = 0
  answers['integrations.connectLink'] = linkOf('posthog', POSTHOG, { state: 'connected', integrationId: 'int-ph' })
  await click(q('[data-connect-allow]'))
  assert.deepEqual(calls[0], { name: 'integrations.connect', args: { address: 'https://mcp.posthog.com/mcp', name: 'PostHog', tools: [{ name: 'query-run', hash: 'a'.repeat(64), policy: 'allow' }, { name: 'feature-flag-update', hash: 'b'.repeat(64), policy: 'off' }], rule: 'ask' } })
  assert.deepEqual(settled, ['PostHog is connected.'])
  assert.equal(q('[data-connect-state]').getAttribute('data-connect-state'), 'connected')
  await card.done()
})

test('add: a vendor with no sign-in goes straight onto this slate', async () => {
  calls.length = 0
  answers = {
    'integrations.connectLink': linkOf('context7', { name: 'Context7', job: 'Library docs', lands: 'Adds current docs for the libraries named in your notes.', cost: 'Free tier', kind: 'mcp', signIn: null }, { state: 'connect', connect: { actionId: 'connectors.connect', args: { shareId: 'slate-1', address: 'https://mcp.context7.com/mcp', name: 'Context7', contextLevel: 'request' } } }),
    'connectors.discover': { tools: [{ name: 'query-docs', hash: 'c'.repeat(64), policy: 'allow' }] },
    'connectors.connect': { connectionId: 'c-1' },
  }
  const card = await mount(h(ChatIntentCard, { intent: intent('connect', 'context7', 'Context7'), shareId: 'slate-1' }))
  assert.equal(card.host.querySelector('[data-connect-state]').getAttribute('data-connect-state'), 'add')
  assert.match(card.host.textContent, /No sign-in/)
  const before = signIns.length
  await click(card.host.querySelector('[data-connect-go="add"]'))
  assert.equal(signIns.length, before, 'no sign-in window')
  assert.deepEqual(calls.slice(1).map((c) => c.name), ['connectors.discover', 'connectors.connect', 'integrations.connectLink'])
  assert.deepEqual(calls[2].args.tools, [{ name: 'query-docs', hash: 'c'.repeat(64), policy: 'allow' }])
  await card.done()
})

test('unset: "not set up on this server", and nothing to click', async () => {
  answers = { 'integrations.connectLink': linkOf('canva', { name: 'Canva', job: 'Designs', lands: 'Saves a slate to your Canva.', cost: 'Uses your Canva account', kind: 'native', signIn: 'canva' }, { state: 'unset', message: 'Canva isn\'t set up on this server yet.' }) }
  const card = await mount(h(ChatIntentCard, { intent: intent('connect', 'canva', 'Canva') }))
  assert.equal(card.host.querySelector('[data-connect-state]').getAttribute('data-connect-state'), 'unset')
  assert.match(card.host.textContent, /Canva isn't set up on this server/)
  assert.equal(card.host.querySelectorAll('button').length, 0)
  none(card.host.querySelector('[data-connect-cost]'))
  await card.done()
})

test('connected: says so, offers Invite here on a slate it is not on, and Manage in Integrations', async () => {
  calls.length = 0
  answers = {
    'integrations.connectLink': linkOf('github', { name: 'GitHub', job: 'Code and issues', lands: 'Adds your commits.', cost: 'Uses your GitHub account', kind: 'mcp', signIn: 'oauth' }, { state: 'connected', integrationId: 'int-gh', invite: { actionId: 'integrations.invite', args: { shareId: 'slate-1', integrationId: 'int-gh' } }, disconnect: { actionId: 'integrations.disconnect', args: { integrationId: 'int-gh' } } }),
    'integrations.invite': { connectionId: 'c-2' },
  }
  const card = await mount(h(ChatIntentCard, { intent: intent('connect', 'github', 'GitHub'), shareId: 'slate-1' }))
  assert.equal(card.host.querySelector('[data-connect-state]').getAttribute('data-connect-state'), 'connected')
  assert.match(card.host.textContent, /GitHub is connected/)
  assert.match(card.host.querySelector('[data-connect-link]').textContent, /Manage in Integrations/)
  await click(card.host.querySelector('[data-connect-invite]'))
  assert.deepEqual(calls.find((c) => c.name === 'integrations.invite').args, { shareId: 'slate-1', integrationId: 'int-gh' })
  await card.done()
})

test('invite: a connected integration with no agent to invite (Canva) says so, with no dead button', async () => {
  calls.length = 0
  answers = { 'integrations.connectLink': linkOf('canva', { name: 'Canva', job: 'Designs', lands: '', cost: '', kind: 'native', signIn: 'canva' }, { state: 'connected', disconnect: { actionId: 'canva.disconnect', args: {} } }) }
  const card = await mount(h(ChatIntentCard, { intent: intent('invite', 'canva', 'Canva'), shareId: 'slate-1' }))
  assert.ok(card.host.querySelector('[data-invite-none]'))
  assert.match(card.host.textContent, /no agent to invite/)
  none(card.host.querySelector('[data-invite-go]'))
  none(card.host.querySelector('button[disabled]'))
  await card.done()
})

test('disconnect from this slate: Cancel keeps it on this slate', async () => {
  answers = { 'integrations.connectLink': linkOf('github', { name: 'GitHub', job: '', lands: '', cost: '', kind: 'mcp', signIn: 'oauth' }, { state: 'connected', integrationId: 'int-gh', onSlate: { connectionId: 'c-1', name: 'GitHub' } }) }
  calls.length = 0
  const kept = []
  const card = await mount(h(ChatIntentCard, { intent: intent('disconnect', 'github', 'GitHub', { from: 'slate' }), shareId: 'slate-1', onSettled: (said) => kept.push(said) }))
  await click(card.host.querySelector('[data-disconnect-cancel]'))
  assert.deepEqual(calls.map((c) => c.name), ['integrations.connectLink'])
  assert.deepEqual(kept, ['Kept GitHub on this slate.'])
  await card.done()
})

test('disconnect from this slate by chat: Confirm removes its agent and its menus card stays gone, as Remove does', async () => {
  // removedAgentCards reads the page's localStorage (jsdom's here); the stub's userId is 'ana'
  Object.defineProperty(globalThis, 'localStorage', { value: win.localStorage, configurable: true, writable: true })
  win.localStorage.clear()
  const { removedAgentCards } = await import('../web/app/imports/ui/components/presence/removedAgentCards.mjs')
  const { getDefaultStore } = await import('app:jotai')
  const { removedIntegrationsAtom } = await import('../web/app/imports/ui/components/agentPresenceAtoms.mjs')
  const store = getDefaultStore()
  store.set(removedIntegrationsAtom, [])
  answers = {
    'integrations.connectLink': linkOf('github', { name: 'GitHub', job: '', lands: '', cost: '', kind: 'mcp', signIn: 'oauth' }, { state: 'connected', integrationId: 'int-gh', onSlate: { connectionId: 'c-1', name: 'GitHub', integrationId: 'int-gh' }, disconnect: { actionId: 'integrations.disconnect', args: { integrationId: 'int-gh' } } }),
    'connectors.disconnect': { ok: true },
    'integrations.disconnect': { ok: true },
  }
  calls.length = 0
  const card = await mount(h(ChatIntentCard, { intent: intent('disconnect', 'github', 'GitHub', { from: 'slate' }), shareId: 'slate-1' }))
  await click(card.host.querySelector('[data-disconnect-confirm]'))
  assert.deepEqual(calls.map((c) => c.name), ['integrations.connectLink', 'connectors.disconnect'])
  assert.deepEqual(calls[1].args, { connectionId: 'c-1' })
  assert.match(card.host.textContent, /GitHub left this slate/)
  assert.deepEqual(store.get(removedIntegrationsAtom), ['int-gh'], 'gone on this page at once')
  assert.deepEqual(removedAgentCards('ana'), ['int-gh'], 'and kept for after a reload')
  await card.done()
  // disconnecting the whole connection is not a slate removal: nothing is kept for the menus card
  win.localStorage.clear()
  store.set(removedIntegrationsAtom, [])
  const account = await mount(h(ChatIntentCard, { intent: intent('disconnect', 'github', 'GitHub', { from: 'account' }) }))
  await click(account.host.querySelector('[data-disconnect-confirm]'))
  assert.match(account.host.textContent, /GitHub is disconnected/)
  assert.deepEqual(store.get(removedIntegrationsAtom), [])
  assert.deepEqual(removedAgentCards('ana'), [])
  await account.done()
})

// r2w4-1213 walk B: a custom MCP agent ("remove Walk Ideas from this slate") has no gallery card, so its removal card
// is the agent's own connection: no gallery read, Remove takes it off and its menus card stays gone.
test('remove a custom agent from this slate by chat: no gallery read; Remove runs connectors.disconnect on its connection', async () => {
  Object.defineProperty(globalThis, 'localStorage', { value: win.localStorage, configurable: true, writable: true })
  win.localStorage.clear()
  const { removedAgentCards } = await import('../web/app/imports/ui/components/presence/removedAgentCards.mjs')
  const { getDefaultStore } = await import('app:jotai')
  const { removedIntegrationsAtom } = await import('../web/app/imports/ui/components/agentPresenceAtoms.mjs')
  const store = getDefaultStore()
  store.set(removedIntegrationsAtom, [])
  answers = { 'connectors.disconnect': { ok: true } }
  calls.length = 0
  const agent = { intent: 'integrations.disconnect', actionId: 'connectors.disconnect', card: 'disconnect', args: { vendor: 'Walk Ideas', connectionId: 'c-w', integrationId: 'i-w', from: 'slate' }, confirm: true, personOnly: true, mcpTool: 'remove_agent' }
  const card = await mount(h(ChatIntentCard, { intent: agent, shareId: 'slate-1' }))
  assert.deepEqual(calls, [], 'nothing read or run before the click')
  assert.match(card.host.textContent, /Remove Walk Ideas from this slate\?/)
  assert.ok(card.host.querySelector('[data-disconnect-agent]'))
  await click(card.host.querySelector('[data-disconnect-confirm]'))
  assert.deepEqual(calls, [{ name: 'connectors.disconnect', args: { connectionId: 'c-w' } }])
  assert.match(card.host.textContent, /Walk Ideas left this slate/)
  assert.deepEqual(store.get(removedIntegrationsAtom), ['i-w'])
  assert.deepEqual(removedAgentCards('ana'), ['i-w'])
  await card.done()
  // Cancel runs nothing; a refusal is said on the card
  calls.length = 0
  const kept = []
  const cancel = await mount(h(ChatIntentCard, { intent: agent, shareId: 'slate-1', onSettled: (said) => kept.push(said) }))
  await click(cancel.host.querySelector('[data-disconnect-cancel]'))
  assert.deepEqual(calls, [])
  assert.deepEqual(kept, ['Kept Walk Ideas on this slate.'])
  await cancel.done()
  answers = { 'connectors.disconnect': () => { throw Object.assign(new Error('x'), { reason: 'That agent is not on this slate any more.' }) } }
  const gone = await mount(h(ChatIntentCard, { intent: agent, shareId: 'slate-1' }))
  await click(gone.host.querySelector('[data-disconnect-confirm]'))
  assert.match(gone.host.textContent, /That agent is not on this slate any more\./)
  await gone.done()
})

test('disconnect: nothing runs until Confirm; Cancel runs nothing', async () => {
  const link = linkOf('github', { name: 'GitHub', job: 'Code and issues', lands: '', cost: '', kind: 'mcp', signIn: 'oauth' }, { state: 'connected', integrationId: 'int-gh', disconnect: { actionId: 'integrations.disconnect', args: { integrationId: 'int-gh' } } })
  answers = { 'integrations.connectLink': link, 'integrations.disconnect': { ok: true } }
  calls.length = 0
  const kept = []
  const cancel = await mount(h(ChatIntentCard, { intent: intent('disconnect', 'github', 'GitHub', { from: 'account' }), onSettled: (said) => kept.push(said) }))
  assert.match(cancel.host.textContent, /Disconnect GitHub\?/)
  await click(cancel.host.querySelector('[data-disconnect-cancel]'))
  assert.deepEqual(calls.map((c) => c.name), ['integrations.connectLink'])
  assert.deepEqual(kept, ['Kept GitHub connected.'])
  await cancel.done()
  calls.length = 0
  const confirm = await mount(h(ChatIntentCard, { intent: intent('disconnect', 'github', 'GitHub', { from: 'account' }) }))
  await click(confirm.host.querySelector('[data-disconnect-confirm]'))
  assert.deepEqual(calls.map((c) => c.name), ['integrations.connectLink', 'integrations.disconnect'])
  assert.deepEqual(calls[1].args, { integrationId: 'int-gh' })
  assert.match(confirm.host.textContent, /GitHub is disconnected/)
  await confirm.done()
})

test('what\'s connected: each integration, where it is, and one that needs signing in again', async () => {
  answers = {
    'integrations.list': { integrations: [{ integrationId: 'int-gh', galleryId: 'github', name: 'GitHub', status: 'active', slateCount: 3 }, { integrationId: 'int-ln', galleryId: 'linear', name: 'Linear', status: 'needs_sign_in', slateCount: 1 }] },
    'connectors.list': { connections: [{ connectionId: 'c-1', integrationId: 'int-gh' }] },
  }
  const card = await mount(h(ChatIntentCard, { intent: { intent: 'integrations.list', actionId: 'integrations.list', card: 'connected', args: {} }, shareId: 'slate-1' }))
  assert.match(card.host.querySelector('[data-connected-row="github"]').textContent, /On this slate, on 3 slates/)
  assert.match(card.host.querySelector('[data-connected-row="linear"]').textContent, /Needs you to sign in again/)
  await card.done()
})

test('the Cut out card shows the photo that was named, and waits for a canvas that comes after it', async () => {
  const { default: CutOutCard } = await import('../web/app/imports/ui/components/chat-cards/CutOutCard.jsx')
  const { setCutOutHost } = await import('../web/app/imports/ui/components/design/cutout/cutoutBus.mjs')
  const { host, done } = await mount(h(CutOutCard, { what: 'dog' }))
  assert.match(host.textContent, /no photo to cut out/)
  const opened = []
  let leave
  await act(async () => {
    leave = setCutOutHost({
      notes: () => [{ id: 'cat', image: '/a.jpg', photo: { alt: 'A cat' } }, { id: 'dog', image: '/b.jpg', photo: { alt: 'A pale dog' } }, { id: 'words', text: 'dog' }],
      selected: () => [], open: (id, more) => opened.push([id, more.what]),
    })
  })
  assert.deepEqual([...host.querySelectorAll('[data-cut-out-photo]')].map((b) => b.dataset.cutOutPhoto), ['dog'])
  await act(async () => { host.querySelector('[data-cut-out-open]').click() })
  assert.deepEqual(opened, [['dog', 'dog']])
  leave()
  await done()
})

test('with more photos than the Cut out card shows, it says so and how to get to the others', async () => {
  const { default: CutOutCard } = await import('../web/app/imports/ui/components/chat-cards/CutOutCard.jsx')
  const { setCutOutHost } = await import('../web/app/imports/ui/components/design/cutout/cutoutBus.mjs')
  const some = (n) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, image: `/${i}.jpg` }))
  for (const [count, said] of [[6, false], [9, true]]) {
    const leave = setCutOutHost({ notes: () => some(count), selected: () => [], open: () => {} })
    const { host, done } = await mount(h(CutOutCard, { what: '' }))
    assert.equal(host.querySelectorAll('[data-cut-out-photo]').length, 6)
    assert.equal(/6 of 9 photos.*select it on the slate/i.test(host.textContent), said, `${count}`)
    await done()
    leave()
  }
})

test('Cut out leaves alone what its bar does: a note a board or a recipe keeps', async () => {
  const { MemoryRouter } = await import('../web/app/imports/ui/router.js')
  const { default: CutOutHost } = await import('../web/app/imports/ui/components/design/cutout/CutOutHost.jsx')
  const { askCutOut, photosFor } = await import('../web/app/imports/ui/components/design/cutout/cutoutBus.mjs')
  const { Provider, createStore } = await import('app:jotai')
  const { globalMessage, maintainedNoteIds } = await import('../web/app/imports/ui/jotai/atoms.js')
  const was = globalThis.Meteor
  globalThis.Meteor = { settings: { public: { design: { on: true, cutOut: true } } } }
  const nodes = ['own', 'board', 'recipe'].map((id) => ({ id, options: { id, image: `/files/${id}.jpg` } }))
  const slate = { v2: { nodes: { allNodes: nodes }, getNode: (id) => nodes.find((n) => n.id === id) ?? null, governanceOf: (n) => (n.id === 'board' ? { capabilities: {} } : null) } }
  const store = createStore()
  store.set(maintainedNoteIds, new Set(['recipe']))
  const { done } = await mount(h(Provider, { store }, h(MemoryRouter, { initialEntries: ['/canvas/s?cutout=board'] }, h(CutOutHost, { slate, editable: true, selected: () => [], updateNode: () => {} }))))
  assert.equal(Boolean(document.body.querySelector('[data-cut-out]')), false, 'a link to such a note opens nothing')
  assert.match(store.get(globalMessage)?.text ?? '', /no photo to cut out/)
  assert.deepEqual(photosFor('').map((o) => o.id), ['own'])
  for (const id of ['board', 'recipe']) assert.match(askCutOut(id), /cannot be cut out/)
  await done()
  globalThis.Meteor = was
})

test('a link an agent gave (?cutout=) waits for the slate to load, then opens that photo\'s card', async () => {
  const { MemoryRouter } = await import('../web/app/imports/ui/router.js')
  const { default: CutOutHost } = await import('../web/app/imports/ui/components/design/cutout/CutOutHost.jsx')
  const { Provider, createStore } = await import('app:jotai')
  const { globalMessage } = await import('../web/app/imports/ui/jotai/atoms.js')
  const was = globalThis.Meteor
  globalThis.Meteor = { settings: { public: { design: { on: true, cutOut: true } } } }
  const node = { options: { id: 'dog', image: '/files/dog.jpg' } }
  const slate = { v2: { nodes: { allNodes: [node] }, getNode: (id) => (id === 'dog' ? node : null) } }
  const store = createStore()
  let set
  function Canvas() {
    const [loaded, setLoaded] = React.useState(false)
    set = setLoaded
    return h(CutOutHost, { slate, ready: loaded, editable: loaded, selected: () => [], updateNode: () => {} })
  }
  const { done } = await mount(h(Provider, { store }, h(MemoryRouter, { initialEntries: ['/canvas/s?cutout=dog'] }, h(Canvas))))
  assert.equal(store.get(globalMessage)?.visible ?? false, false, 'its owner is not refused while it loads')
  await act(async () => { set(true); await import('../web/app/imports/ui/components/design/cutout/CutOutDialog.jsx') })
  await act(async () => { await new Promise((ok) => setTimeout(ok, 50)) })
  assert.ok(document.body.querySelector('[data-cut-out]'), 'the card is open')
  await done()
  globalThis.Meteor = was
})

test('the picture card says that pictures are free to use only of pictures whose license it has', async () => {
  const { default: PicturesCard } = await import('../web/app/imports/ui/components/chat-cards/PicturesCard.jsx')
  const { OPEN_PICTURES_LINE } = await import('../web/app/imports/api/common/picture-words.mjs')
  const intent = { intent: 'pictures.find', actionId: 'pictures.search', card: 'pictures', args: { query: 'lighthouse' }, confirm: false, personOnly: true, mcpTool: null }
  const of = async (pictures) => {
    answers = { 'pictures.search': { pictures, more: false } }
    const { host, done } = await mount(h(PicturesCard, { intent, shareId: 's1', onSettled: () => {} })), says = host.textContent.includes(OPEN_PICTURES_LINE)
    await done()
    return says
  }
  const found = (credit) => ({ id: 'a:1', title: 'Lighthouse', preview: 'data:image/webp;base64,AA', ...(credit && { credit }) }), known = found({ source: 'Art Institute of Chicago', license: 'CC0 1.0' })
  assert.deepEqual([await of([known]), await of([]), await of([found(null)]), await of([known, { ...found(null), id: 'g:2' }])], [true, false, false, false])
})
