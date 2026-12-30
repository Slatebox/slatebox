// Every screen that asks for something in the team's name sends the team it shows. The person was in team A as the page
// opened and is in team B by the time they press (another tab): what goes to the server still says A, and the server
// answers that they switched (scripts/named-team.test.mjs, scripts/named-team-money.test.mjs).
// The real components in jsdom, inside the app's own InitSubscriptions, which tells the page which team it shows. The pages
// that client/main.jsx draws outside <App/> are drawn without it, for an account as it comes there: with no team field.
import './pay-sheet-render-hooks.mjs'
import assert from 'node:assert/strict'
import { createRequire, registerHooks } from 'node:module'
import { beforeEach, test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { absent } from './dom-assert.mjs'
import { NAMED, flat } from './named-team.table.mjs'
import { reachedOutside } from './pages-outside-app.mjs'

const appParent = new URL('../web/app/package.json', import.meta.url).href
const { JSDOM, VirtualConsole } = await import(pathToFileURL(createRequire(appParent).resolve('jsdom')).href)
// jsdom goes nowhere: a page that reloads or leaves is only noted there
const { window: win } = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/team', pretendToBeVisual: true, virtualConsole: new VirtualConsole() })
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'HTMLInputElement', 'HTMLTextAreaElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'Event', 'MouseEvent', 'KeyboardEvent', 'MutationObserver', 'sessionStorage', 'localStorage']) {
  Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
}
win.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} })
globalThis.matchMedia = win.matchMedia
win.confirm = () => true
win.open = () => null
win.HTMLFormElement.prototype.submit = () => {}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const watchers = new Set()
// me: whether the account's own fields have come (the subscription users.me); userId: who is signed in
const START = { calls: [], answers: {}, team: 'A', cloud: false, me: true, userId: 'ana' }
const world = { ...START }
globalThis.__paySheetTest = {
  get settings() { return { public: { payments: { cloud: world.cloud }, baseUrl: 'http://localhost' } } },
  collections: {
    organizationSettings: ({ orgId }) => (orgId === 'A' ? [{ _id: 'style', orgId: 'A', type: 'preset', intentionId: 'default', value: { presentationMenuBgColorKey: '#112233' } }] : []),
  },
  userId: () => world.userId,
  user: () => world.userId && ({ _id: world.userId, ...(world.me && { orgId: world.team, isOrgOwner: true }), isAnonymous: false, emails: [{ address: 'ana@x.example', verified: true }] }),
  subscribe(name) { if (name === 'users.me') world.me = true; return { ready: () => true, stop() {} } },
  watch(f) { watchers.add(f); return () => watchers.delete(f) },
  async call(name, ...args) {
    world.calls.push([name, ...args])
    const answer = world.answers[name]
    return typeof answer === 'function' ? answer(...args) : answer ?? null
  },
}

const React = (await import('app:react')).default
const { act } = await import('app:react')
const { createRoot } = await import('app:react-dom/client')
const { MemoryRouter } = await import('app:react-router')
const h = React.createElement
const ui = (path) => import(`../web/app/imports/ui/${path}`)
const { default: InitSubscriptions } = await ui('InitSubscriptions.jsx')
const { default: AuthManager } = await import('../web/app/imports/api/common/AuthManager.js')
AuthManager.userHasClaim = async () => true
test.after(() => win.close())
beforeEach(() => Object.assign(world, START, { calls: [], answers: {} }))

const settle = () => act(async () => { await new Promise((done) => { setTimeout(done, 30) }) })
const all = (selector) => [...win.document.querySelectorAll(selector)]
const button = (label) => all('button').find((one) => (one.getAttribute('aria-label') || one.textContent) === label)
const click = async (what) => {
  const one = typeof what === 'function' ? what() : win.document.querySelector(what) || button(what)
  assert.ok(one, `${what} is on the page`)
  assert.equal(one.disabled ?? false, false, `${what} can be pressed`)
  await act(async () => one.click())
  await settle()
}
const type = async (selector, words) => {
  const field = win.document.querySelector(selector)
  assert.ok(field, `${selector} is on the page`)
  const proto = field.tagName === 'TEXTAREA' ? win.HTMLTextAreaElement : win.HTMLInputElement
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto.prototype, 'value').set.call(field, words)
    field.dispatchEvent(new win.Event('input', { bubbles: true }))
  })
}
/** The page, opened while its person is in team A. outside: as client/main.jsx draws it, beside <App/>. */
async function open(t, path, props = {}, { at = '/team', part = 'default', outside = false } = {}) {
  if (outside) world.me = false
  const page = (await ui(path))[part]
  const root = createRoot(win.document.body.appendChild(win.document.createElement('div')))
  t.after(async () => { await act(async () => root.unmount()) })
  await act(async () => root.render(h(MemoryRouter, { initialEntries: [at] }, outside ? h(page, props) : h(InitSubscriptions, null, h(page, props)))))
  await settle()
}
/** Another tab: the person's current team is B now. */
async function switchTeam(to = 'B') {
  world.team = to
  await act(async () => { watchers.forEach((f) => f()) })
  await settle()
  world.calls = []
}
const sent = (name) => world.calls.filter(([one]) => one === name)

const scim = { available: true, domains: ['x.example'], maxTokens: 2, baseUrl: 'http://localhost/scim/v2', tokens: [{ tokenId: 't1', name: 'SCIM', prefix: 'ab', createdAt: new Date() }], groups: [], recipients: [], recipient: null }
const sso = { available: true, secretsAvailable: true, canChange: true, connections: [{ id: 'c1', label: 'Okta', preset: 'okta', protocol: 'oidc', enabled: true, domains: [], managed: false, policy: { requireSso: false, breakGlass: [], joinRule: 'domain' } }], admins: [] }
const lms = { id: 'l1', name: 'Canvas', issuer: 'https://canvas.example', clientId: '7', deploymentIds: ['1'], authLoginUrl: 'https://canvas.example/a', authTokenUrl: 'https://canvas.example/t', keysetUrl: 'https://canvas.example/k', enabled: true, via: 'manual' }
const models = { hosted: false, ownProviders: true, features: [], surfaces: [], mine: { connections: [], use: {} }, team: { editable: true, connections: [{ name: 'desk', model: 'm', hasKey: true }], use: {} }, server: { editable: true } }
// what the server says of a request to whoever asks: also the team they are in then
const teamNow = () => (world.userId ? { team: world.team && { id: world.team, name: `Team ${world.team}` } } : {})
const consent = () => ({ client: { name: 'Claude', redirectHost: 'claude.example' }, scopes: ['slates:read'], held: [], ...teamNow() })
const command = () => ({ client: 'slatebox', grants: ['read your slates'], cannot: '', ...teamNow() })

// a registry action: the input, then the team beside it
const beside = (name) => () => assert.deepEqual(sent(name).map(([, , beside_]) => beside_), [{ teamId: 'A' }], name)
// the other methods: the team inside the input
const inside = (name, key = 'teamId') => () => assert.deepEqual(sent(name).map(([, input]) => input[key]), ['A'], name)

const PAGES = {
  'Export everything': {
    path: 'components/teams/ExportEverything.jsx',
    async before() { await type('[data-testid=export-passphrase]', 'correct horse battery'); await type('[data-testid=export-passphrase-again]', 'correct horse battery') },
    answers: { 'team.export': { downloadUrl: 'http://localhost/api/v1/team-export/x', team: { name: 'A' }, slates: 1, members: 1 } },
    press: '[data-testid=export-start]', check: beside('team.export'),
  },
  'a directory token made': { path: 'components/teams/security/ScimCard.jsx', answers: { 'teamScim.get': scim }, press: '[data-testid=scim-create]', check: beside('teamScim.createToken') },
  'a directory token revoked': { path: 'components/teams/security/ScimCard.jsx', answers: { 'teamScim.get': scim }, press: '[data-testid=scim-revoke]', check: beside('teamScim.revokeToken') },
  'a sign-in connection removed': { path: 'components/teams/security/SignInSecurity.jsx', props: { noun: 'team' }, answers: { 'teamSso.get': sso }, press: 'Remove', check: beside('teamSso.removeConnection') },
  'an API token made': {
    path: 'components/profile/DeveloperAccess.jsx', at: '/profile?tab=developer',
    answers: { 'apiTokens.list': { tokens: [] }, 'apiTokens.create': { token: 'sbx_made' } },
    press: 'Create token', check: beside('apiTokens.create'),
  },
  'the team\'s model connection removed': { path: 'components/profile/AISettings.jsx', answers: { 'ai.get': models, 'ai.update': models }, press: 'Remove desk', check: beside('ai.update') },
  'the team\'s model connection tested': { path: 'components/profile/AISettings.jsx', answers: { 'ai.get': models, 'ai.check': { ok: true, message: 'Works.' } }, press: 'Test desk', check: beside('ai.check') },
  'an LMS turned off': { path: 'pages/admin/ai/LtiPlatforms.jsx', answers: { 'ltiPlatforms.get': { available: true, platforms: [lms], tool: {} }, 'ltiPlatforms.names': { asks: [] }, 'ltiPlatforms.save': { available: true, platforms: [], tool: {} } }, press: 'Turn off', check: beside('ltiPlatforms.save') },
  'a registration link for an LMS': { path: 'pages/admin/ai/LtiPlatforms.jsx', answers: { 'ltiPlatforms.get': { available: true, platforms: [], tool: {} }, 'ltiPlatforms.makeLink': { url: 'https://x.example/r' } }, press: '[data-lti-make-link]', check: beside('ltiPlatforms.makeLink') },
  'the team\'s own key removed': {
    path: 'components/billing/OwnKeys.jsx', props: { owner: 'team' },
    answers: { 'keys.list': { available: true, canEditTeam: true, personal: [], team: [{ provider: 'deepinfra', label: '…1234' }, { provider: 'daily', label: '…5678' }] } },
    press: 'Remove', check: inside('keys.remove'),
  },
  'an app allowed': { outside: true, path: 'pages/OAuthConsent.jsx', at: '/oauth/consent?request=r1', answers: { 'oauth.describe': consent, 'oauth.decide': { redirectTo: 'https://claude.example/back' } }, press: 'Allow', check: inside('oauth.decide') },
  'a command allowed': {
    outside: true, path: 'pages/DeviceSignIn.jsx', at: '/device?code=WDJB-MJHT',
    answers: { 'oauth.deviceDescribe': command, 'oauth.deviceDecide': {} },
    before: () => click('[data-testid=device-continue]'), press: '[data-testid=device-approve]', check: inside('oauth.deviceDecide'),
  },
  'the brand style reset': { path: 'components/brand/BrandKitEditor.jsx', before: () => click('[data-brand-reset]'), press: '[data-brand-reset-confirm]', check: inside('organizationSettings.deletePreset', 'orgId') },
  'a shape shared with the team': {
    path: 'components/shapes/ShapeMaker.jsx', props: { open: true, onClose() {}, onApply() {} }, at: '/canvas/x',
    answers: { 'shapes.list': { shapes: [{ id: 's1', name: 'Heart', d: 'M0 0L100 0L50 100Z', aspect: 1, mine: true, visibility: 'private' }] }, 'shapes.update': { id: 's1', visibility: 'team' } },
    press: 'Share Heart with your team', check: inside('shapes.update'),
  },
  'a drawing shared with the team': {
    path: 'components/shapes/DesignDrawingPane.jsx', props: { slate: null, signedIn: true, hasTeam: true, onDone() {}, onSaid() {} }, at: '/canvas/x',
    answers: { 'designDrawings.run': (name) => (name === 'list' ? { drawings: [{ id: 'lib:fox', title: 'Fox', mine: true, visibility: 'private', width: 10, height: 10, tokens: {}, svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><path d="M0 0h10v10z"/></svg>' }] } : { id: 'lib:fox', visibility: 'team' }) },
    async before() { await click('Your drawings'); await click('Fox') },
    press: 'Share with team', check: () => assert.deepEqual(sent('designDrawings.run').map(([, ...args]) => args), [['update', { id: 'lib:fox', visibility: 'team' }, { teamId: 'A' }]]),
  },
  'a recipe shared with the team': {
    path: '../../../../enterprise/client/recipes/SaveToLibrary.jsx', props: { instanceId: 'r1' },
    answers: { 'library.saveDraft': { itemId: 'i1' }, 'library.setAudience': { itemId: 'i1', audience: 'team' } },
    press: '[data-recipe-audience=team]', check: beside('library.setAudience'),
  },
  'the people on a slate added to the team': {
    path: 'components/TogetherTeamCard.jsx', props: { shareId: 'share1', data: { view: 'owner', count: 2, people: [{ kind: 'member', name: 'Bo' }], addTeam: true } },
    answers: { 'team.fromSlate': { shareId: 'share1', mode: 'save', count: 2, people: [{ kind: 'member', name: 'Bo', state: 'invited' }], team: { name: 'A' }, project: null } },
    press: '[data-together-add]', check: beside('team.fromSlate'),
  },
  'the team moved to Cloud': {
    path: 'components/selfhost/MoveToCloudPanel.jsx', props: { open: true, onClose() {}, status: { teamAdmin: true, team: { name: 'A', members: 1, slates: 1 } } },
    press: '[data-testid=start-move]', check: inside('selfhost.startMove'),
  },
}

for (const [name, { path, props, at, outside, answers = {}, before, press, check }] of Object.entries(PAGES)) {
  test(`${name}: the page sends the team it shows, also after a switch in another tab`, async (t) => {
    world.answers = answers
    await open(t, path, props, { at, outside })
    await before?.()
    await switchTeam()
    await click(press)
    check()
  })
}

test('people invited from a dialog go to the team the dialog was opened on', async (t) => {
  let done = false
  await open(t, 'components/teams/InvitePeopleDialog.jsx', { teamId: 'A', teamName: 'Team A', taken: [], own: ['ana@x.example'], onClose() {}, onSent() { done = true } })
  await type('#team-invite-emails', 'bea.berg@x.example')
  await click('Add')
  await switchTeam()
  await click('[data-team-invite-send]')
  assert.equal(done, true)
  inside('users.invite', 'orgId')()
})

test('a permission turned on goes to the team whose members the dialog shows', async (t) => {
  const { default: CONSTANTS } = await import('../web/app/imports/api/common/constants.js')
  const claim = Object.values(CONSTANTS.claims).find(({ _id }) => _id !== CONSTANTS.claims.admin._id && _id !== CONSTANTS.claims.uberMensch._id)
  world.answers = { 'users.changeRoles': true }
  await open(t, 'components/teams/MemberDialogs.jsx', { member: { _id: 'bea', emails: [] }, teamId: 'A', claims: [claim], claimIds: [], canEdit: true, onClose() {}, say() {} }, { part: 'AdvancedPermissionsDialog' })
  await switchTeam()
  await click('[data-team-advanced] input[type=checkbox]')
  inside('users.changeRoles', 'orgId')()
})

test('a key of the person\'s own names no team', async (t) => {
  world.answers = { 'keys.list': { available: true, personal: [{ provider: 'deepinfra', label: '…1234' }], team: [] } }
  await open(t, 'components/billing/OwnKeys.jsx', { owner: 'me' })
  await click('Remove')
  assert.deepEqual(sent('keys.remove').map(([, input]) => input), [{ owner: 'me', provider: 'deepinfra' }])
})

// the shape pane keeps its own style cache, whose build of stylis the app's bundler reads by path
registerHooks({
  resolve: (specifier, context, next) => (specifier === 'stylis/dist/umd/stylis.js'
    ? { url: new URL('../web/app/node_modules/stylis/dist/umd/stylis.js', import.meta.url).href, format: 'commonjs', shortCircuit: true } : next(specifier, context)),
})
const refused = () => { throw Object.assign(new Error('refused'), { error: 'team_switched', reason: 'You switched to another team. Load this page again.' }) }
const warnings = () => all('[role=alert]').map((one) => one.textContent)

test('a key that was not removed: the page says why, and the words go with the next try', async (t) => {
  world.answers = { 'keys.list': { available: true, canEditTeam: true, personal: [], team: [{ provider: 'deepinfra', label: '…1234' }] }, 'keys.remove': refused }
  await open(t, 'components/billing/OwnKeys.jsx', { owner: 'team' })
  assert.deepEqual(warnings(), [])
  await click('Remove')
  assert.deepEqual(warnings(), ['You switched to another team. Load this page again.'])
  world.answers['keys.remove'] = () => { throw new Error('the network') }
  await click('Remove')
  assert.deepEqual(warnings(), ['The key was not removed. Try again.'])
  world.answers['keys.remove'] = true
  await click('Remove')
  assert.deepEqual(warnings(), [])
})

test('an icon pack that was not made: its window stays open and says why', async (t) => {
  const { getDefaultStore } = await import('app:jotai')
  const { getSVGCheckmarks, nodeShapeDetails, globalMessage } = await ui('jotai/atoms.js')
  const store = getDefaultStore()
  store.set(nodeShapeDetails, { ...store.get(nodeShapeDetails), shapeItems: [{ id: 'i1', path: 'M0 0L9 9', title: 'Heart', width: 9, height: 9 }], iconPackIconIds: [] })
  store.set(getSVGCheckmarks, [{ id: 'i1' }])
  t.after(() => store.set(getSVGCheckmarks, []))
  world.answers = { 'iconPacks.update': refused }
  await open(t, 'components/node/NodeShape.jsx', { iconDiscoveryMode: true, isMU: true, height: 400, onChange() {} })
  await act(async () => win.document.querySelector('#slate-icon-packs').focus())
  await type('#slate-icon-packs', 'Ours')
  await settle()
  await click(() => all('[role=option]').find((one) => one.textContent === 'Add "Ours"'))
  await click('Add')
  assert.deepEqual(warnings(), ['You switched to another team. Load this page again.'])
  assert.equal(win.document.querySelector('#name').value, 'Ours', 'what was typed stays')
  world.answers['iconPacks.update'] = null
  await click('Add')
  assert.deepEqual(warnings(), [])
  assert.match(store.get(globalMessage).text, /^Successfully created the Ours icon pack/)
})

test('a style still waiting to be saved goes to the team it was chosen for', async (t) => {
  await open(t, 'components/brand/BrandKitEditor.jsx')
  await click('[data-brand-reset]')
  await click('[data-brand-reset-confirm]')
  await switchTeam()
  await click('[data-brand-undo]')
  assert.deepEqual(sent('organizationSettings.save').map(([, input]) => input.orgId), ['A'])
})

test('the first team someone gets is taken as it comes: no reload, and the page names it', async (t) => {
  const { pageTeam } = await ui('common/page-team.js')
  world.team = null
  await open(t, 'components/teams/ExportEverything.jsx')
  assert.equal(pageTeam(), null)
  await switchTeam('A')
  assert.equal(pageTeam(), 'A')
  await switchTeam('B')
  assert.equal(pageTeam(), 'A', 'until the page has loaded again')
})

// ─── connected apps ───────────────────────────────────────────────────────────────────────────────────────────────────
const connected = (_id, name) => ({ _id, name, kind: 'oauth', prefix: 'ab', scopes: ['slates:read'], createdAt: 1, lastUsedAt: null, refreshExpiresAt: Date.now() + 600_000 })
const appsAnswer = (needs) => ({ 'apiTokens.list': { tokens: [connected('c1', 'Claude'), connected('c2', 'Cursor')] }, 'oauth.needsAccess': needs, 'oauth.updateAccess': { consentPath: 'http://localhost/#consent' } })
const developer = (t, needs) => { world.answers = appsAnswer(needs); return open(t, 'components/profile/DeveloperAccess.jsx', {}, { at: '/profile?tab=developer' }) }

test('an app connected in no team has one button, for the team its row names, also after a switch in another tab', async (t) => {
  await developer(t, [{ id: 'c1', name: 'Claude', missing: [], team: { id: 'A', name: 'Team A', why: null } }])
  assert.equal(all('[data-app-without-team]').length, 1)
  assert.match(win.document.querySelector('[data-app-without-team=c1]').textContent, /^Claude was connected before you joined Team A, so it can't share things with the team or change its settings\./)
  assert.ok(!button('Update access'))
  await switchTeam()
  await click('Allow for Team A')
  assert.deepEqual(sent('oauth.updateAccess').map(([, input]) => input), [{ connectionId: 'c1', teamId: 'A' }])
})

test('a token refused far down the page: the reason comes into view, each time', async (t) => {
  const seen = []
  win.HTMLElement.prototype.scrollIntoView = function () { seen.push(this.textContent) }
  t.after(() => { delete win.HTMLElement.prototype.scrollIntoView })
  world.answers = { 'apiTokens.list': { tokens: [] }, 'apiTokens.create': () => { throw Object.assign(new Error('refused'), { reason: 'Not now.' }) } }
  await open(t, 'components/profile/DeveloperAccess.jsx', {}, { at: '/profile?tab=developer' })
  assert.deepEqual(seen, [])
  await click('Create token')
  await click('Create token')
  assert.deepEqual(seen, ['Not now.', 'Not now.'])
})

test('where the team\'s rule keeps it out, the row says so and has no button', async (t) => {
  await developer(t, [{ id: 'c1', name: 'Claude', missing: [], team: { id: 'A', name: 'Team A', why: 'Outside apps are for teachers here.' } }])
  assert.match(win.document.querySelector('[data-app-without-team=c1]').textContent, /Outside apps are for teachers here\.$/)
  assert.ok(!button('Allow for Team A'))
})

test('an app that lacks a permission is updated as before, with no team named', async (t) => {
  await developer(t, [{ id: 'c1', name: 'Claude', missing: ['slates:share'] }])
  assert.equal(all('[data-app-without-team]').length, 0)
  await click('Update access')
  assert.deepEqual(sent('oauth.updateAccess').map(([, input]) => input), [{ connectionId: 'c1' }])
})

// ─── pages outside <App/> ─────────────────────────────────────────────────────────────────────────────────────────────
const said = () => win.document.querySelector('[data-signed-in-as]')?.textContent
const SIGN_INS = {
  app: { path: 'pages/OAuthConsent.jsx', at: '/oauth/consent?request=r1', describe: 'oauth.describe', told: consent, decide: 'oauth.decide', yes: 'Allow', look: async () => {} },
  command: { path: 'pages/DeviceSignIn.jsx', at: '/device?code=WDJB-MJHT', describe: 'oauth.deviceDescribe', told: command, decide: 'oauth.deviceDecide', yes: 'Approve', look: () => click('[data-testid=device-continue]') },
}
for (const [what, { path, at, describe, told, decide, yes, look }] of Object.entries(SIGN_INS)) {
  // as the server takes it (server/teams/named-team.mjs): only for the team they are in
  const answers = () => ({ [describe]: told, [decide]: ({ teamId }) => { if (teamId !== world.team) throw Object.assign(new Error('switched'), { reason: 'You switched to another team.' }); return { redirectTo: 'http://localhost/#back', status: 'approved' } } })

  test(`${what}: someone in a team lets it in, for the team the page says`, async (t) => {
    world.answers = answers()
    await open(t, path, {}, { at, outside: true })
    await look()
    assert.equal(said(), 'Signed in as ana@x.example, for Team A.')
    await click(yes)
    assert.deepEqual(sent(decide).map(([, input]) => input.teamId), ['A'])
    assert.ok(!win.document.querySelector('[role=alert]'), 'it was taken')
  })

  test(`${what}: someone in no team lets it in too, and no team is said`, async (t) => {
    Object.assign(world, { team: null, answers: answers() })
    await open(t, path, {}, { at, outside: true })
    await look()
    assert.equal(said(), 'Signed in as ana@x.example.')
    await click(yes)
    assert.deepEqual(sent(decide).map(([, input]) => input.teamId), [null])
    assert.ok(!win.document.querySelector('[role=alert]'))
  })

  test(`${what}: there is nothing to press before the server has said what is asked, and for which team`, async (t) => {
    let answer
    world.answers = { ...answers(), [describe]: () => new Promise((done) => { answer = () => done(told()) }) }
    await open(t, path, {}, { at, outside: true })
    await look()
    assert.ok(!button(yes))
    await act(async () => answer())
    await settle()
    assert.equal(button(yes).disabled, false)
  })
}

test('an app: whoever signs in on the page is asked for their own team, never one from before', async (t) => {
  Object.assign(world, { userId: null, answers: { 'oauth.describe': consent, 'oauth.decide': { redirectTo: 'http://localhost/#back' } } })
  await open(t, 'pages/OAuthConsent.jsx', {}, { at: '/oauth/consent?request=r1', outside: true })
  assert.ok(!button('Allow'))
  world.userId = 'ana'
  await act(async () => { watchers.forEach((f) => f()) })
  await settle()
  assert.equal(said(), 'Signed in as ana@x.example, for Team A.')
  await click('Allow')
  assert.deepEqual(sent('oauth.decide').map(([, input]) => input.teamId), ['A'])
})

const forTeam = (why = null) => () => ({ client: { name: 'Claude' }, update: true, forTeam: true, held: ['slates:read'], scopes: [], team: { id: world.team, name: `Team ${world.team}`, why } })
test('an app asked about for a team: the page says what it may do there, and the answer names that team', async (t) => {
  world.answers = { 'oauth.describe': forTeam(), 'oauth.decide': { redirectTo: 'http://localhost/#back' } }
  await open(t, 'pages/OAuthConsent.jsx', {}, { at: '/oauth/consent?request=r1', outside: true })
  const words = win.document.body.textContent
  for (const part of [/Let Claude act for Team A\?/, /share things with everyone in Team A/, /never does more than you may do yourself/, /works only while Team A is the team you are in/]) assert.match(words, part)
  assert.equal(said(), 'Signed in as ana@x.example, for Team A.')
  await click('Allow')
  assert.deepEqual(sent('oauth.decide').map(([, { allow, teamId }]) => [allow, teamId]), [[true, 'A']])
})

test('an app the team\'s rule keeps out: the reason, and only a way back', async (t) => {
  world.answers = { 'oauth.describe': forTeam('Outside apps are for teachers here.'), 'oauth.decide': { redirectTo: 'http://localhost/#back' } }
  await open(t, 'pages/OAuthConsent.jsx', {}, { at: '/oauth/consent?request=r1', outside: true })
  assert.equal(win.document.querySelector('[data-team-rule]').textContent, 'Outside apps are for teachers here.')
  assert.ok(!button('Allow'))
  await click('Go back')
  assert.deepEqual(sent('oauth.decide').map(([, { allow }]) => allow), [false])
})

// Every page outside <App/> that can ask for something in a team's name, and where it has the team from.
const TEAM_OUTSIDE = {
  'pages/OAuthConsent.jsx': 'oauth.describe says it',
  'pages/DeviceSignIn.jsx': 'oauth.deviceDescribe says it',
  'components/billing/pay/pay-env.js': 'the pay sheet is drawn inside <App/> only (App.jsx PaySheetMount): the start page and sign-in reach its code by a refusal\'s words and by whether this server takes payments',
}
test('no other page outside the app names a team, or takes it from the page: there nothing says which one it is', async () => {
  const { default: CONSTANTS } = await import('../web/app/imports/api/common/constants.js')
  const wayTo = (methods, name, at = 'methods') => Object.entries(methods).flatMap(([key, value]) => (value === name ? [`${at}.${key}`] : value && typeof value === 'object' ? wayTo(value, name, `${at}.${key}`) : []))
  const ways = [...flat(NAMED.money), ...flat(NAMED.rights)].flatMap((name) => [`'${name}'`, ...wayTo(CONSTANTS.methods, name)])
  const asks = new RegExp(`(?:${ways.map((way) => way.replaceAll('.', '\\.')).join('|')})(?![\\w.])|\\/page-team['"]`)
  const reached = reachedOutside()
  assert.ok(reached.size > 300 && reached.has('pages/FirstSlate.jsx') && !reached.has('App.jsx'), 'the pages were read, and not the app')
  assert.deepEqual([...reached].filter(([path, code]) => !path.endsWith('common/constants.js') && asks.test(code)).map(([path]) => path).sort(), Object.keys(TEAM_OUTSIDE).sort())
  for (const path of ['pages/OAuthConsent.jsx', 'pages/DeviceSignIn.jsx']) assert.doesNotMatch(reached.get(path), /page-team/)
})

// ─── a move of another team, on the self-hosted server's own panel ─────────────────────────────────────────────────────
const stopped = (more) => ({ teamAdmin: true, team: { name: 'A', members: 1, slates: 1 }, move: { _id: 'f1', state: 'failed', updatedAt: 1, team: { name: 'Other' }, failure: { code: 'team_switched', message: 'Switch back, then try again.' }, ...more } })
test('a move that stopped goes on from its own team; in another one the panel says so and starts that team\'s own', async (t) => {
  await open(t, 'components/selfhost/MoveToCloudPanel.jsx', { open: true, onClose() {}, status: stopped({}) })
  assert.ok(!win.document.querySelector('[data-testid=start-move]'))
  await click('Try again')
  assert.deepEqual(sent('selfhost.resumeMove').map(([, id, input]) => [id, input.teamId]), [['f1', 'A']])
  assert.equal(sent('selfhost.startMove').length, 0)
})
test('the move page says whom its number of people leaves out, paid for or not', async (t) => {
  const team = { name: 'A', members: 3, slates: 1, notCharged: { count: 2, names: ['Bob B', 'cara@acme.test'] } }
  const line = (name) => win.document.querySelector(`[data-testid=${name}]`)?.textContent ?? null
  await open(t, 'components/selfhost/MoveToCloudPanel.jsx', { open: true, onClose() {}, status: { teamAdmin: true, team } })
  assert.match(line('move-team'), /3 people/)
  assert.equal(line('move-not-counted'), 'Turned off here, so not counted: Bob B, cara@acme.test.')
  assert.equal(line('move-not-charged'), null, 'nothing is paid here')
})
test('the move page names nobody when its number is everybody', async (t) => {
  await open(t, 'components/selfhost/MoveToCloudPanel.jsx', { open: true, onClose() {}, status: { teamAdmin: true, team: { name: 'A', members: 3, slates: 1, notCharged: { count: 0, names: [] } } } })
  absent(win.document, '[data-testid=move-not-counted]')
})
for (const whose of [{ otherTeam: true }, { other: true }]) {
  test(`a stopped move that is ${Object.keys(whose)[0] === 'other' ? 'another administrator\'s' : 'another team\'s'}: said, and a new one can start`, async (t) => {
    await open(t, 'components/selfhost/MoveToCloudPanel.jsx', { open: true, onClose() {}, status: stopped(whose) })
    assert.equal(win.document.querySelector('[data-testid=move-problem-elsewhere]').textContent, 'The move of Other stopped. Switch back, then try again.')
    assert.ok(!button('Try again'))
    await click('[data-testid=start-move]')
    assert.equal(sent('selfhost.resumeMove').length, 0)
    assert.deepEqual(sent('selfhost.startMove').map(([, input]) => input.teamId), ['A'])
  })
}
