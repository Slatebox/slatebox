// The worked-together card, rendered (the app's own JSX, React and MUI, under jsdom): the owner's view lists who is
// here now (a member's name; Guest with Ask them to sign up) and its buttons run team.fromSlate; Dismiss is the
// canvas's own; a guest invited from the slate sees "Join Ana's team to keep working here" with Sign up to join, and
// once saved, Join the team runs teams.accept with their invitation. Ask Slatebox's card reads team.fromSlate in
// mode preview first and saves nothing until a button is pressed.
// Run: node --test scripts/together-card-render.test.mjs
import './pay-sheet-render-hooks.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire, registerHooks } from 'node:module'
import { existsSync, statSync } from 'node:fs'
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
const { registrationDetails } = await import('../web/app/imports/ui/jotai/atoms.js')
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
  await click([...host.querySelectorAll('button')].find((b) => b.textContent === 'Done'))
  assert.equal(dismissed, 1)
  await done()
})

test('Start a project with this slate runs team.fromSlate with project; Dismiss is the canvas\'s own (no server call here)', async () => {
  calls.length = 0
  answers = { 'team.fromSlate': { shareId: 'share1', mode: 'save', count: 2, people: [], team: null, project: { projectId: 'p1', name: 'Launch plan', made: true } } }
  let dismissed = 0
  const { host, done } = await mount(h(TogetherTeamCard, { shareId: 'share1', data: OWNER, onDismiss: () => { dismissed++ } }))
  await click(host.querySelector('[data-together-dismiss]'))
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
  assert.equal(first.host.querySelector('[data-together-join]'), null, 'a guest cannot join before signing up')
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
  assert.equal(host.querySelector('[data-together-add]'), null)
  assert.ok(host.querySelector('[data-together-project]'))
  await done()
})

test('addTeam false (one team per person here, or no invite permission): no Add to my team, the project is the button', async () => {
  calls.length = 0
  answers = {}
  const { host, done } = await mount(h(TogetherTeamCard, { shareId: 'share1', data: { ...OWNER, addTeam: false }, onDismiss: () => {} }))
  assert.equal(host.querySelector('[data-together-add]'), null)
  assert.ok(host.querySelector('[data-together-project]'))
  assert.match(host.textContent, /invite them from Team settings/)
  assert.doesNotMatch(host.textContent, /Add them to your team and keep it in a project\./)
  assert.equal(calls.length, 0)
  await done()
})
