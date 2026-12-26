// The worked-together card, rendered (the app's own JSX, React and MUI, under jsdom): the owner's view lists who is
// here now (a member's name; Guest with Ask them to sign up) and its buttons run team.fromSlate; its inline X is the
// canvas's own and its only close (no second Dismiss, Not now or Done); the canvas dock holds it during a call, a talk or
// listening and shows it once that ends; a guest invited from the slate sees "Join Ana's team to keep working here" with Sign up to join, and
// once saved, Join the team runs teams.accept with their invitation. Ask Slatebox's card reads team.fromSlate in
// mode preview first and saves nothing until a button is pressed.
// Run: node --max-old-space-size=1024 --test scripts/together-card-render.test.mjs
// Assert on booleans, never on an element: a failing assert.equal(element, …) makes node print the element with React's
// links to the whole tree, and that never ends (2026-12-23: tens of GB before it was stopped).
import './pay-sheet-render-hooks.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire, registerHooks } from 'node:module'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'

const app = fileURLToPath(new URL('../web/app', import.meta.url))
registerHooks({
  resolve(specifier, context, next) {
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
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/canvas/share1', pretendToBeVisual: true })
const win = dom.window
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MouseEvent']) {
  Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
}
win.matchMedia = (query) => ({ matches: false, media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
globalThis.matchMedia = win.matchMedia

const calls = []
let answers = {}
globalThis.__paySheetTest = {
  settings: { public: {} }, userId: () => 'own1', user: () => null, subscribe: () => ({ ready: () => true }), watch: () => () => {},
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
const { Provider, createStore } = await import('app:jotai')
const { default: TogetherTeamCard } = await import('../web/app/imports/ui/components/TogetherTeamCard.jsx')
const { default: ChatIntentCard } = await import('../web/app/imports/ui/components/chat-cards/index.jsx')
const { registrationDetails, collaborationUsers, huddleEnabled, presentersOnScreen } = await import('../web/app/imports/ui/jotai/atoms.js')
const { default: TogetherCardDock } = await import('../web/app/imports/ui/components/TogetherCardDock.jsx')
const { MemoryRouter } = await import('../web/app/imports/ui/router.js')
const { togetherHeld, TOGETHER_COPY } = await import('../web/app/imports/api/common/together-card.mjs')
const h = React.createElement
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const settle = async () => {
  for (let i = 0; i < 4; i++) await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)) })
}
async function mount(node, store = createStore()) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  await act(async () => { root.render(h(Provider, { store }, node)) })
  await settle()
  return { host, store, done: async () => { await act(async () => root.unmount()); host.remove() } }
}
const click = async (el) => {
  assert.ok(el, 'a button to click')
  await act(async () => { el.dispatchEvent(new win.MouseEvent('click', { bubbles: true })) })
  await settle()
}

const OWNER = { view: 'owner', count: 3, people: [{ kind: 'member', name: 'Bo Lee' }, { kind: 'guest', name: 'Guest' }] }

test('the owner\'s card: the words as asked, who is here now, and Add to my team runs team.fromSlate', async () => {
  calls.length = 0
  answers = { 'team.fromSlate': { shareId: 'share1', mode: 'save', count: 3, people: [{ kind: 'member', name: 'Bo Lee', state: 'invited' }, { kind: 'guest', name: 'Guest', state: 'invited' }], team: { name: 'Ana\'s team', made: false }, project: null } }
  let dismissed = 0
  const { host, done } = await mount(h(TogetherTeamCard, { shareId: 'share1', data: OWNER, onDismiss: () => { dismissed++ } }))
  assert.match(host.textContent, /3 people worked on this together\./)
  assert.match(host.textContent, /Add them to your team and keep it in a project\./)
  assert.match(host.textContent, /Bo Lee/)
  assert.match(host.textContent, /Guest\s*Ask them to sign up/)
  assert.deepEqual([...host.querySelectorAll('[data-together-person]')].map((li) => li.dataset.togetherPerson), ['member', 'guest'])
  assert.equal(calls.length, 0, 'nothing runs until a button is pressed')
  await click(host.querySelector('[data-together-add]'))
  assert.deepEqual(calls, [{ name: 'team.fromSlate', args: { shareId: 'share1', team: true, project: false } }])
  assert.match(host.textContent, /Invited 2 people to Ana's team\. They join when they accept\./)
  assert.match(host.textContent, /They join when they sign up and accept\./)
  assert.equal([...host.querySelectorAll('button')].some((b) => b.textContent === 'Done'), false, 'no Done: the X closes it')
  await click(host.querySelector(`button[aria-label="${TOGETHER_COPY.dismiss}"]`))
  assert.equal(dismissed, 1)
  await done()
})

test('Start a project with this slate runs team.fromSlate with project; the X is the canvas\'s own (no server call here)', async () => {
  calls.length = 0
  answers = { 'team.fromSlate': { shareId: 'share1', mode: 'save', count: 2, people: [], team: null, project: { projectId: 'p1', name: 'Launch plan', made: true } } }
  let dismissed = 0
  const { host, done } = await mount(h(TogetherTeamCard, { shareId: 'share1', data: OWNER, onDismiss: () => { dismissed++ } }))
  await click(host.querySelector(`button[aria-label="${TOGETHER_COPY.dismiss}"]`))
  assert.equal(dismissed, 1)
  assert.equal(calls.length, 0)
  await click(host.querySelector('[data-together-project]'))
  assert.deepEqual(calls, [{ name: 'team.fromSlate', args: { shareId: 'share1', team: false, project: true } }])
  assert.match(host.textContent, /Started the project Launch plan, with this slate in it\./)
  await done()
})

test('a refusal is said on the card, in the server\'s words', async () => {
  calls.length = 0
  answers = { 'team.fromSlate': () => { throw Object.assign(new Error('x'), { reason: 'Only a team admin can invite people to this team.' }) } }
  const { host, done } = await mount(h(TogetherTeamCard, { shareId: 'share1', data: OWNER }))
  await click(host.querySelector('[data-together-add]'))
  assert.match(host.querySelector('[role=alert]').textContent, /Only a team admin can invite people/)
  await done()
})

test('the guest\'s card: Join Ana\'s team to keep working here; a guest signs up first, a saved person accepts their invitation', async () => {
  calls.length = 0
  const guest = { view: 'guest', owner: 'Ana', team: 'Ana\'s team', invitationId: 'inv1', saved: false }
  const store = createStore()
  const first = await mount(h(TogetherTeamCard, { shareId: 'share1', data: guest }), store)
  assert.match(first.host.textContent, /Join Ana's team to keep working here/)
  assert.match(first.host.textContent, /Sign up, then accept the invitation\. You join only when you say so\./)
  assert.equal(Boolean(first.host.querySelector('[data-together-join]')), false, 'a guest cannot join before signing up')
  await click(first.host.querySelector('[data-together-signup]'))
  assert.deepEqual(calls, [], 'signing up opens the Save your work dialog; nothing joins')
  assert.equal(store.get(registrationDetails).registrationOpen, true)
  assert.equal(store.get(registrationDetails).returnAfterSave, true)
  await first.done()
  answers = { 'teams.accept': { orgId: 'org1', current: false } }
  const saved = await mount(h(TogetherTeamCard, { shareId: 'share1', data: { ...guest, saved: true } }))
  await click(saved.host.querySelector('[data-together-join]'))
  assert.deepEqual(calls, [{ name: 'teams.accept', args: 'inv1' }])
  assert.match(saved.host.textContent, /You joined Ana's team\./)
  await saved.done()
})

test('Ask Slatebox\'s card: team.fromSlate in mode preview first, the same card, nothing saved until pressed', async () => {
  calls.length = 0
  answers = { 'team.fromSlate': (args) => (args.mode === 'preview'
    ? { shareId: 'share1', mode: 'preview', count: 2, people: [{ kind: 'member', name: 'Bo Lee' }], team: { name: 'Ana\'s team', make: false, canInvite: true }, project: null }
    : { shareId: 'share1', mode: 'save', count: 2, people: [{ kind: 'member', name: 'Bo Lee', state: 'invited' }], team: { name: 'Ana\'s team', made: false }, project: null }) }
  const settled = []
  const intent = { intent: 'team.fromSlate', actionId: 'team.fromSlate', card: 'together-team', args: { focus: 'team' }, confirm: false, personOnly: false, mcpTool: 'team_from_slate' }
  const { host, done } = await mount(h(ChatIntentCard, { intent, shareId: 'share1', onSettled: (words) => settled.push(words) }))
  assert.deepEqual(calls, [{ name: 'team.fromSlate', args: { shareId: 'share1', mode: 'preview', team: true, project: false } }])
  assert.match(host.textContent, /2 people worked on this together\./)
  await click(host.querySelector('[data-together-add]'))
  assert.deepEqual(calls[1], { name: 'team.fromSlate', args: { shareId: 'share1', team: true, project: false } })
  assert.deepEqual(settled, ['Invited 1 person to Ana\'s team. They join when they accept.'])
  await done()
})

test('Ask Slatebox\'s "make a project for this" with no one else here: the project only', async () => {
  calls.length = 0
  answers = { 'team.fromSlate': { shareId: 'share1', mode: 'preview', count: 1, people: [], team: { name: 'Ana\'s team', make: false, canInvite: true }, project: { name: 'Launch plan', inProject: false } } }
  const intent = { intent: 'team.project', actionId: 'team.fromSlate', card: 'together-team', args: { focus: 'project' }, confirm: false, personOnly: false, mcpTool: 'team_from_slate' }
  const { host, done } = await mount(h(ChatIntentCard, { intent, shareId: 'share1' }))
  assert.match(host.textContent, /Start a project with this slate/)
  assert.equal(Boolean(host.querySelector('[data-together-add]')), false)
  assert.ok(host.querySelector('[data-together-project]'))
  await done()
})

test('addTeam false (one team per person here, or no invite permission): no Add to my team, the project is the button', async () => {
  calls.length = 0
  answers = {}
  const { host, done } = await mount(h(TogetherTeamCard, { shareId: 'share1', data: { ...OWNER, addTeam: false }, onDismiss: () => {} }))
  assert.equal(Boolean(host.querySelector('[data-together-add]')), false)
  assert.ok(host.querySelector('[data-together-project]'))
  assert.match(host.textContent, /invite them from Team settings/)
  assert.doesNotMatch(host.textContent, /Add them to your team and keep it in a project\./)
  assert.equal(calls.length, 0)
  await done()
})

const closes = (host) => [...host.querySelectorAll('button')].filter((b) => b.getAttribute('aria-label') === TOGETHER_COPY.dismiss || /^(Dismiss|Not now|Done)$/.test(b.textContent.trim()))

test('one close only: the inline X, on the owner\'s card, the guest\'s card and after a save', async () => {
  calls.length = 0
  answers = { 'team.fromSlate': { shareId: 'share1', mode: 'save', count: 2, people: [], team: null, project: { projectId: 'p1', name: 'Plan', made: true } } }
  for (const data of [OWNER, { view: 'guest', owner: 'Ana', team: 'Ana\'s team', invitationId: 'inv1', saved: false }, { view: 'guest', owner: 'Ana', invitationId: 'inv1', saved: true }]) {
    const { host, done } = await mount(h(TogetherTeamCard, { shareId: 'share1', data, onDismiss: () => {} }))
    assert.deepEqual(closes(host).map((b) => b.getAttribute('aria-label') || b.textContent), [TOGETHER_COPY.dismiss], `${data.view}: the X alone`)
    if (data.view === 'owner') {
      await click(host.querySelector('[data-together-project]'))
      assert.deepEqual(closes(host).map((b) => b.getAttribute('aria-label') || b.textContent), [TOGETHER_COPY.dismiss], 'after a save: the X alone')
    }
    await done()
  }
})

test('the action buttons share one row when both fit, else each takes the full width (they grow, they never shrink)', async () => {
  const { host, done } = await mount(h(TogetherTeamCard, { shareId: 'share1', data: OWNER, onDismiss: () => {} }))
  const row = host.querySelector('[data-together-actions]')
  assert.ok(row)
  assert.equal(row.querySelectorAll('button').length, 2, 'two actions, no close among them')
  const look = win.getComputedStyle(row)
  assert.equal(look.display, 'flex')
  assert.equal(look.flexWrap, 'wrap')
  for (const b of row.querySelectorAll('button')) {
    const own = win.getComputedStyle(b)
    assert.match(own.flex || `${own.flexGrow} ${own.flexShrink} ${own.flexBasis}`, /^1 1 auto$/, 'each grows into its line')
    assert.equal(own.whiteSpace, 'nowrap')
  }
  await done()
})

test('togetherHeld: waits during a call, a talk or listening, and only then', () => {
  assert.equal(togetherHeld({}), false)
  assert.equal(togetherHeld({ huddle: true }), true)
  assert.equal(togetherHeld({ presenting: true }), true)
  assert.equal(togetherHeld({ listening: true }), true)
})

async function mountDock(store) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  await act(async () => { root.render(h(Provider, { store }, h(MemoryRouter, { initialEntries: ['/canvas/share1'] }, h(TogetherCardDock)))) })
  await settle()
  return async () => {
    document.querySelectorAll('[data-live-bar]').forEach((el) => el.remove())
    await act(async () => root.unmount())
    host.remove()
  }
}
const asks = () => calls.filter((c) => c.name === 'team.togetherCard' && c.args?.step === 'check').length

test('the canvas dock: never asks during a call (the first answer marks the card shown); asks when it ends, also with everyone gone', { timeout: 20000 }, async () => {
  calls.length = 0
  answers = { 'team.togetherCard': { view: 'owner', count: 2, people: [{ kind: 'member', name: 'Bo Lee' }] } }
  const store = createStore()
  store.set(collaborationUsers, [{ id: 'bo' }])
  store.set(huddleEnabled, true)
  const done = await mountDock(store)
  try {
    assert.equal(asks(), 0, 'not asked while in a call')
    // Bo leaves before the call ends: the page asks anyway (the server counts them live for 20 minutes)
    await act(async () => { store.set(collaborationUsers, []) })
    await settle()
    assert.equal(asks(), 0)
    await act(async () => { store.set(huddleEnabled, false) })
    await settle()
    assert.equal(asks(), 1, 'asked once the call ended, with nobody else left')
    assert.equal(Boolean(document.querySelector('[data-together-card="owner"]')), true, 'shown once the call ends')
  } finally {
    await done()
  }
})

test('the canvas dock: an answer that shows nothing yet, or none, is asked again the next minute though nothing on the page changes', { timeout: 20000 }, async () => {
  for (const [what, first] of Object.entries({
    'a guest not invited yet': { view: 'none' },
    'the owner, the server counts nobody yet': { view: 'none', reason: 'alone' },
    'no answer': () => Promise.reject(new Error('offline')),
  })) {
    calls.length = 0
    answers = { 'team.togetherCard': first }
    const store = createStore()
    store.set(collaborationUsers, [{ id: 'bo' }])
    // (the page's minute, made short: its clock runs 200 times as fast for the timers it sets)
    const wait = globalThis.setTimeout, clock = Date.now, began = clock()
    globalThis.setTimeout = (run, ms, ...more) => wait(run, ms >= 1000 ? ms / 200 : ms, ...more)
    Date.now = () => began + (clock() - began) * 200
    const done = await mountDock(store)
    try {
      assert.equal(asks(), 1, what)
      answers = { 'team.togetherCard': { view: 'owner', count: 2, people: [{ kind: 'member', name: 'Bo Lee' }] } }
      await act(async () => { await new Promise((resolve) => wait(resolve, 900)) })
      assert.equal(asks(), 2, `${what}: asked once more, and no more once the card is here`)
      assert.equal(Boolean(document.querySelector('[data-together-card="owner"]')), true, what)
    } finally {
      globalThis.setTimeout = wait
      Date.now = clock
      await done()
    }
  }
})

test('the canvas dock: Live already listening when someone arrives: no ask, no flash; asked when it stops', { timeout: 20000 }, async () => {
  calls.length = 0
  answers = { 'team.togetherCard': { view: 'owner', count: 2, people: [{ kind: 'member', name: 'Bo Lee' }] } }
  const bar = document.createElement('div')
  bar.setAttribute('data-live-bar', '')
  document.body.appendChild(bar)
  const store = createStore()
  const done = await mountDock(store)
  try {
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 50)) })
    await act(async () => { store.set(collaborationUsers, [{ id: 'bo' }]) })
    await settle()
    assert.equal(asks(), 0, 'not asked while Live listens')
    assert.equal(Boolean(document.querySelector('[data-together-card]')), false)
    bar.remove()
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 1100)) })
    await settle()
    assert.equal(asks(), 1)
    assert.equal(Boolean(document.querySelector('[data-together-card="owner"]')), true)
  } finally {
    await done()
  }
})

test('the canvas dock: after Add to my team, a call and its end bring back what was saved, not the buttons', { timeout: 20000 }, async () => {
  calls.length = 0
  answers = {
    'team.togetherCard': { view: 'owner', count: 2, people: [{ kind: 'member', name: 'Bo Lee' }] },
    'team.fromSlate': { team: { name: 'Ana\'s team' }, people: [{ kind: 'member', name: 'Bo Lee', state: 'invited' }] },
  }
  const store = createStore()
  store.set(collaborationUsers, [{ id: 'bo' }])
  const done = await mountDock(store)
  const addButton = () => [...document.querySelectorAll('[data-together-card] button')].find((b) => b.textContent.includes(TOGETHER_COPY.addTeam))
  try {
    assert.equal(Boolean(addButton()), true)
    await click(addButton())
    assert.match(document.querySelector('[data-together-card]').textContent, /Invited 1 person/)
    await act(async () => { store.set(huddleEnabled, true) })
    await settle()
    assert.equal(Boolean(document.querySelector('[data-together-card]')), false, 'off screen in the call')
    await act(async () => { store.set(huddleEnabled, false) })
    await settle()
    assert.equal(Boolean(document.querySelector('[data-together-card]')), true, 'back after the call')
    assert.equal(Boolean(addButton()), false, 'no Add to my team again')
    assert.match(document.querySelector('[data-together-card]').textContent, /Invited 1 person/)
    assert.equal(calls.filter((c) => c.name === 'team.fromSlate').length, 1)
  } finally {
    await done()
  }
})

test('the canvas dock: a save whose answer comes after another slate opened is never shown on that slate', { timeout: 20000 }, async () => {
  calls.length = 0
  let answerSave
  answers = {
    'team.togetherCard': (args) => ({ view: 'owner', count: 2, people: [{ kind: 'member', name: args.shareId === 'share1' ? 'Bo Lee' : 'Cy Moe' }] }),
    'team.fromSlate': () => new Promise((resolve) => { answerSave = resolve }),
  }
  const { useNavigate } = await import('../web/app/imports/ui/router.js')
  let go = null
  function Nav() { go = useNavigate(); return null }
  const store = createStore()
  store.set(collaborationUsers, [{ id: 'bo' }])
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  await act(async () => { root.render(h(Provider, { store }, h(MemoryRouter, { initialEntries: ['/canvas/share1'] }, h(Nav), h(TogetherCardDock)))) })
  try {
    await settle()
    const add = [...document.querySelectorAll('[data-together-card] button')].find((b) => b.textContent.includes(TOGETHER_COPY.addTeam))
    assert.equal(Boolean(add), true)
    await act(async () => { add.dispatchEvent(new win.MouseEvent('click', { bubbles: true })) })
    // another slate opens before the answer, with nobody else on it yet; the late answer comes; then someone arrives
    // and that slate's own card shows
    await act(async () => { store.set(collaborationUsers, []); go('/canvas/share2') })
    await settle()
    await act(async () => { answerSave({ team: { name: 'Ana\'s team' }, people: [{ kind: 'member', name: 'Bo Lee', state: 'invited' }] }) })
    await settle()
    await act(async () => { store.set(collaborationUsers, [{ id: 'cy' }]) })
    await settle()
    const card = document.querySelector('[data-together-card="owner"]')
    assert.equal(Boolean(card), true, 'the new slate\'s own card')
    assert.equal(/Invited 1 person/.test(card.textContent), false, 'not the other slate\'s answer')
    assert.equal(Boolean([...card.querySelectorAll('button')].find((b) => b.textContent.includes(TOGETHER_COPY.addTeam))), true, 'its own buttons')
  } finally {
    await act(async () => root.unmount())
    host.remove()
  }
})

test('the canvas dock: a card it has waits while this person is in a call or at a presentation, and shows once that ends', { timeout: 20000 }, async () => {
  calls.length = 0
  answers = { 'team.togetherCard': { view: 'owner', count: 2, people: [{ kind: 'member', name: 'Bo Lee' }] } }
  const store = createStore()
  store.set(collaborationUsers, [{ id: 'bo' }])
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  await act(async () => { root.render(h(Provider, { store }, h(MemoryRouter, { initialEntries: ['/canvas/share1'] }, h(TogetherCardDock)))) })
  try {
    await settle()
    assert.equal(Boolean(document.querySelector('[data-together-card="owner"]')), true, 'shown')
    await act(async () => { store.set(huddleEnabled, true) })
    await settle()
    assert.equal(Boolean(document.querySelector('[data-together-card]')), false, 'not over the call')
    await act(async () => { store.set(huddleEnabled, false) })
    await settle()
    assert.equal(Boolean(document.querySelector('[data-together-card="owner"]')), true, 'shown once the call ends')
    await act(async () => { store.set(presentersOnScreen, 1) })
    await settle()
    assert.equal(Boolean(document.querySelector('[data-together-card]')), false, 'not over a presentation')
    await act(async () => { store.set(presentersOnScreen, 0) })
    await settle()
    assert.equal(Boolean(document.querySelector('[data-together-card="owner"]')), true, 'shown')
    // Slatebox Live's bar on the page: looked at within a second
    const bar = document.createElement('div')
    bar.setAttribute('data-live-bar', '')
    document.body.appendChild(bar)
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 1100)) })
    await settle()
    assert.equal(Boolean(document.querySelector('[data-together-card]')), false, 'not while Live is listening')
    bar.remove()
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 1100)) })
    await settle()
    assert.equal(Boolean(document.querySelector('[data-together-card="owner"]')), true, 'shown')
    assert.equal(calls.length, 1, 'held, never asked again')
  } finally {
    document.querySelectorAll('[data-live-bar]').forEach((el) => el.remove())
    await act(async () => root.unmount())
    host.remove()
  }
})

// The page's own lines (Canvas.jsx), run in a component as small as they allow: "+ Add" is held while the live line still has
// the old token, and the line tells nobody when a later try brings the new one.
test('"+ Add" is let go within a second after the line may write, with no other event, and nothing ticks after that', async (t) => {
  const page = readFileSync(app + '/imports/ui/pages/Canvas.jsx', 'utf8')
  const from = page.indexOf('const holdAdd = '), end = '}, [holdsForToken])', to = page.indexOf(end, from) + end.length
  assert.ok(from > 0 && to > from && to - from < 1200)
  const hold = new Function('React', 'awaitingWrite', 'boardEditable', 'slate', 'setBarTick', `${page.slice(from, to)}\nreturn holdAdd`)
  const line = { readOnly: true }, slate = { current: { v2: { collab: { isReadOnlyRole: () => line.readOnly } } } }
  let draws = 0
  function Bar() {
    const [, setBarTick] = React.useState(0)
    draws++
    return h('p', { 'data-held': String(hold(React, false, true, slate, setBarTick)) })
  }
  t.mock.timers.enable({ apis: ['setInterval'] })
  const host = document.body.appendChild(document.createElement('div')), root = createRoot(host)
  t.after(() => act(async () => root.unmount()))
  const held = () => host.querySelector('p').getAttribute('data-held'), later = (ms) => act(async () => t.mock.timers.tick(ms))
  await act(async () => root.render(h(Bar)))
  assert.equal(held(), 'true')
  await later(3000)
  assert.equal(held(), 'true', 'still the old token')
  line.readOnly = false
  await later(1000)
  assert.equal(held(), 'false')
  const drawn = draws
  await later(10000)
  assert.equal(draws, drawn)
})
