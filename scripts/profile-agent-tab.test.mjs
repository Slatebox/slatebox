// Profile › Models (the AI settings tab), cleaned up 2026-12-02: one list of features with a status
// chip each, no administrator wording for members, one primary action where no key is connected,
// choosers only once there is something to choose. The browser half is profile-agent-tab.spec.mjs.
import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { featureStatus, ownKeyNote, serverChip, showChoosers, shownParts } from '../web/app/imports/ui/components/profile/agent-status.mjs'
import { createAISettings } from '../web/app/server/methods/ai/ai-settings-core.mjs'
import { loadMasterKey } from '../web/app/server/metering/vault.mjs'
import { React, renderToStaticMarkup } from './jsx-render.mjs'
import { PROFILE_WORDS } from '../web/app/imports/ui/common/page-words.mjs'

const { default: ModelsInUse } = await import('../web/app/imports/ui/components/profile/ModelsInUse.jsx')

const app = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')
const SELF_HOST_PAYMENT_WORDS = /credit|\bPro\b|top[- ]?up|balance|pay|charge|price|Stripe/i
const ADMIN_WORDS = /Admin →|Admin ›|administrator chooses|AI control/

// ---------- the status of one feature ----------

test('featureStatus: every state the server sends gets a chip, a model line and no administrator wording for members', () => {
  const member = { hosted: true, admin: false, canConnect: true }
  const cases = {
    own: [{ state: 'own', model: 'gpt-5', provider: 'OpenAI', scope: 'me', own: true }, 'Your key', 'primary'],
    team: [{ state: 'team', model: 'desk', scope: 'team', own: true }, 'Team key', 'primary'],
    server: [{ state: 'server', model: 'Muse Ember', provider: null }, 'Slatebox', 'default'],
    'builtin-aux': [{ state: 'builtin-aux', model: 'Stability AI' }, 'Slatebox', 'default'],
    off: [{ state: 'off', label: 'Turned off by your administrator' }, 'Turned off', 'default'],
    unset: [{ state: 'unset', gap: 'No model is set for this part of Slatebox. An administrator chooses one in Admin → AI control.' }, 'Not set up', 'warning'],
    error: [{ state: 'error', gap: 'The AI settings could not be read. Try again in a minute.' }, 'Couldn\'t load', 'warning'],
  }
  for (const [state, [effective, chip, color]] of Object.entries(cases)) {
    const s = featureStatus(effective, member)
    assert.equal(s.state, state)
    assert.equal(s.chip, chip, state)
    assert.equal(s.color, color, state)
    assert.ok(s.model, `${state} has a model line`)
    assert.doesNotMatch(JSON.stringify(s), ADMIN_WORDS, `${state} shows a member no administrator wording`)
  }
  assert.equal(featureStatus(cases['builtin-aux'][0], member).model, 'Stability AI')
  assert.equal(featureStatus(cases.unset[0], member).model, 'Not available yet')
  assert.equal(featureStatus(cases.unset[0], member).note, 'Connect your own model below to use it now.')
  assert.equal(featureStatus(cases.unset[0], { ...member, canConnect: false }).note, null, 'no hint where own keys cannot be added')
  assert.equal(featureStatus(cases.error[0], member).note, 'Try again in a minute.')
  // voice needs a voice model, which the connect dialog does not offer: no hint there, and a quiet chip
  const voice = featureStatus(cases.unset[0], { ...member, talks: true })
  assert.equal(voice.note, null, 'no promise the page cannot keep')
  assert.equal(voice.color, 'default', 'nothing for the member to act on: not orange')
  assert.equal(featureStatus(cases.unset[0], { ...member, talks: true, admin: true }).color, 'warning', 'an administrator can act on it')
})

test('featureStatus: an administrator gets the provider and a link for an unset feature; self-host says This server', () => {
  const admin = { hosted: false, admin: true, canConnect: true }
  const unset = featureStatus({ state: 'unset' }, admin)
  assert.equal(unset.link, true)
  assert.equal(unset.note, null, 'the link replaces the hint')
  assert.equal(featureStatus({ state: 'unset' }, { hosted: false, admin: false }).link, false)
  const server = featureStatus({ state: 'server', model: 'Muse Ember', provider: 'Meta (Muse)' }, admin)
  assert.deepEqual([server.chip, server.model, server.provider], ['This server', 'Muse Ember', 'Meta (Muse)'])
  assert.equal(serverChip(true), 'Slatebox')
  assert.equal(serverChip(false), 'This server')
  // an own connection that cannot do what the feature needs: a second chip and the gap, which the person can act on
  const gap = featureStatus({ state: 'own', model: 'tiny', gap: 'tiny cannot call tools.' }, admin)
  assert.deepEqual([gap.chip, gap.warning, gap.note], ['Your key', 'Check model', 'tiny cannot call tools.'])
  // an administrator's own off message is kept; the default one is not repeated beside the chip
  assert.equal(featureStatus({ state: 'off', label: 'Voice is paused this week' }, admin).note, 'Voice is paused this week')
  assert.equal(featureStatus({ state: 'off', label: 'Turned off by your administrator' }, admin).note, null)
  // a route that could not be read: the administrator gets the reason, a member only the retry line
  assert.equal(featureStatus({ state: 'error', gap: 'The provider of X is no longer in Admin → AI control.' }, admin).note, 'The provider of X is no longer in Admin → AI control.')
  assert.equal(featureStatus({ state: 'error', gap: 'The provider of X is no longer in Admin → AI control.' }, { hosted: true }).note, 'Try again in a minute.')
  assert.doesNotMatch(ownKeyNote(false), SELF_HOST_PAYMENT_WORDS)
  assert.match(ownKeyNote(true), /no Slatebox credits/)
})

test('showChoosers: the per-feature selects only once there is something to choose, or a choice is saved', () => {
  assert.equal(showChoosers(2, {}), false, 'Not set and this server\'s model only: nothing to choose')
  assert.equal(showChoosers(2, { chat: null }), false)
  assert.equal(showChoosers(3, {}), true, 'one own or team connection')
  assert.equal(showChoosers(2, { voice: 'builtin' }), true, 'a saved choice is never hidden')
})

test('shownParts: only parts answered by another model than the feature they follow', () => {
  const settings = {
    surfaces: [
      { id: 'chat', follows: 'default', inBuild: true },
      { id: 'canvas', follows: 'chat', inBuild: true },
      { id: 'agent.slatebox', follows: 'canvas', inBuild: true },
      { id: 'later', follows: 'chat', inBuild: false },
    ],
    effective: { chat: { ref: 'builtin' }, canvas: { ref: 'builtin' }, 'agent.slatebox': { ref: 'me:desk' }, later: { ref: 'me:x' } },
  }
  assert.deepEqual(shownParts(settings).map((s) => s.id), ['agent.slatebox'])
})

// ---------- the server's view: state, model, provider ----------

function memoryStore() {
  const keys = [], uses = new Map()
  const match = (owner) => (doc) => doc.ownerType === owner.type && doc.ownerId === owner.id
  return {
    async listConnections(owner) { return keys.filter(match(owner)).map((doc) => ({ ...doc })) },
    async saveConnection(owner, doc) {
      const i = keys.findIndex((k) => match(owner)(k) && k.name === doc.name)
      if (i >= 0) keys[i] = { ...doc, ownerType: owner.type, ownerId: owner.id }
      else keys.push({ ...doc, ownerType: owner.type, ownerId: owner.id })
    },
    async removeConnection(owner, name) {
      const i = keys.findIndex((k) => match(owner)(k) && k.name === name)
      if (i >= 0) keys.splice(i, 1)
    },
    async getUse(owner) { return uses.get(`${owner.type}:${owner.id}`) || { use: {} } },
    async setUse(owner, value) { uses.set(`${owner.type}:${owner.id}`, value) },
  }
}

function service() {
  const people = { ana: { _id: 'ana', orgId: 'team1' }, root: { _id: 'root' } }
  const ai = createAISettings({
    store: memoryStore(), master: loadMasterKey({ SLATEBOX_KEY_ENCRYPTION_KEY: randomBytes(32).toString('base64') }),
    settings: { public: { env: 'selfhost' } }, hosted: false,
    loadUser: async (id) => people[id] || null,
    isAdmin: async (id) => id === 'root',
    isTeamAdmin: async () => false,
    check: async () => ({ ok: true, message: 'ok' }),
  })
  // one answer per state: a server model, the built-in image service, off, unset (voice), a broken read
  ai.setRouteSource(async ({ surface }) => {
    if (surface === 'images') return { enabled: true, route: { label: 'Stability AI (built in)', aux: true } }
    if (surface === 'shape') return { enabled: false, disabledMessage: 'Shapes are paused' }
    if (surface === 'voice' || surface.startsWith('voice.')) return { enabled: true, route: null }
    if (surface === 'vision') return { enabled: true, route: { error: 'The AI settings could not be read. Try again in a minute.' } }
    return { enabled: true, route: { label: 'Muse Ember', providerLabel: 'Meta (Muse)' } }
  })
  return ai
}

test('view(): effective carries state, model and provider (provider for an administrator only); label and gap stay as they were', async () => {
  const ai = service()
  await ai.update('ana', { level: 'me', connections: [{ name: 'desk', type: 'openai-compatible', baseUrl: 'https://desk.example.com/v1', model: 'desk-model' }], use: { chat: 'me:desk' } })
  const member = (await ai.view('ana')).effective
  assert.deepEqual([member.chat.state, member.chat.model, member.chat.scope], ['own', 'desk-model', 'me'])
  assert.deepEqual([member.generation.state, member.generation.model, member.generation.provider], ['server', 'Muse Ember', null])
  assert.equal(member.generation.label, 'Muse Ember (this server\'s model)', 'label unchanged for exec, MCP and the CLI')
  assert.deepEqual([member.images.state, member.images.model], ['builtin-aux', 'Stability AI'])
  assert.deepEqual([member.shape.state, member.shape.label], ['off', 'Shapes are paused'])
  assert.equal(member.voice.state, 'unset')
  assert.match(member.voice.gap, /No model is set/, 'gap unchanged for other consumers; the page never shows it for unset')
  assert.equal(member.vision.state, 'error')
  assert.equal(member.library.state, 'own', 'library follows chat, which is on the person\'s key')
  const admin = (await ai.view('root')).effective
  assert.deepEqual([admin.generation.state, admin.generation.model, admin.generation.provider], ['server', 'Muse Ember', 'Meta (Muse)'])
  // and the page's helper turns each into a chip with no administrator wording for the member
  for (const [id, e] of Object.entries(member)) {
    const s = featureStatus(e, { hosted: false, admin: false, canConnect: true })
    assert.doesNotMatch(`${s.chip} ${s.model} ${s.provider ?? ''} ${s.note ?? ''}`, ADMIN_WORDS, id)
    assert.doesNotMatch(`${s.chip} ${s.model} ${s.note ?? ''}`, SELF_HOST_PAYMENT_WORDS, `${id} on self-host`)
  }
})

// ---------- the page's source ----------

test('the tab: plain title, "Models" label on the same id, status chips and test hooks, no raw gap shown', () => {
  const profile = app('imports/ui/pages/Profile.jsx')
  assert.match(profile, /<Tab label="Models" value="ai" id="scrollable-auto-tab-ai" aria-controls="scrollable-auto-tabpanel-ai" \/>/)
  assert.equal(PROFILE_WORDS.header, 'Your account')
  const ai = app('imports/ui/components/profile/AISettings.jsx')
  assert.match(ai, /title="Models in use"/)
  const list = app('imports/ui/components/profile/ModelsInUse.jsx')
  assert.match(ai, /<ModelsInUse settings=\{settings\} \/>/)
  for (const hook of ['data-ai-feature', 'data-ai-status', 'data-ai-unset-link']) assert.match(list, new RegExp(hook), hook)
  for (const hook of ['data-ai-level', 'data-ai-connect', 'data-ai-connection', 'data-ai-empty', 'data-ai-advanced']) assert.match(ai, new RegExp(hook), hook)
  assert.doesNotMatch(list, /\.gap\b/, 'the list reads the gap only through featureStatus')
  // the old run of "Feature: label" lines with the gap in orange is gone; the gap reaches the page only through featureStatus
  assert.doesNotMatch(ai, /effective\[f\.id\]\.gap/)
  assert.doesNotMatch(ai, /color="warning\.main"> \{settings/)
  assert.doesNotMatch(ai, /Connect an AI model|Which model each feature uses|Default for every feature/)
})

test('Level: an empty state with one contained button; selects only behind showChoosers; a member of a keyless team sees nothing', () => {
  const ai = app('imports/ui/components/profile/AISettings.jsx')
  const level = ai.slice(ai.indexOf('export function Level('), ai.indexOf('export default function AISettings('))
  // one primary action on the page: the person's own Connect a model; the team's is secondary
  assert.equal((level.match(/variant="contained"/g) || []).length, 0)
  assert.equal((level.match(/variant=\{level === 'me' \? 'contained' : 'outlined'\}/g) || []).length, 1, 'one primary action')
  // a saved choice never hides the way to connect a model (the empty state shows whenever there is no connection)
  assert.match(level, /\{connections\.length === 0 && \(canEdit \? \(/)
  // an unset choice reads "Automatic" in a field whose label stays above it, never an empty box
  assert.match(ai, /\{ value: '', label: 'Automatic' \}/)
  assert.match(level, /slotProps=\{\{ select: \{ displayEmpty: true \}, inputLabel: \{ shrink: true \} \}\}/)
  // a team admin with no key is told what connecting one does, not that members already use it
  assert.doesNotMatch(level, /Members use the team\\'s key unless/)
  assert.match(level, /\{canEdit && showChoosers\(choices\.length, use\) && \(/)
  // every TextField select in Level is made by select(), which is only called inside the showChoosers block
  const gated = level.slice(level.indexOf('showChoosers(choices.length, use)'))
  assert.equal((level.match(/select\('/g) || []).length + (level.match(/select\(f\.id/g) || []).length + (level.match(/select\(part\.id/g) || []).length,
    (gated.match(/select\('/g) || []).length + (gated.match(/select\(f\.id/g) || []).length + (gated.match(/select\(part\.id/g) || []).length)
  assert.match(level, /if \(hideIfEmpty && !canEdit && connections\.length === 0 && !anyUse\) return null/)
  assert.match(ai, /\{settings\.team && <Level[^\n]*hideIfEmpty \/>/)
  assert.match(level, /'Advanced: choose per feature'/)
})

test('self-host copy on the tab names no payments; Cloud copy names no Credits tab', () => {
  const ai = app('imports/ui/components/profile/AISettings.jsx')
  // every self-host branch of a hosted ternary (multi-line and one-line)
  const selfLines = [
    ...[...ai.matchAll(/settings\.hosted\n\s+\? '(?:[^'\\]|\\.)*'\n\s+: '((?:[^'\\]|\\.)*)'/g)].map((m) => m[1]),
    ...[...ai.matchAll(/settings\.hosted \? '(?:[^'\\]|\\.)*' : '((?:[^'\\]|\\.)*)'/g)].map((m) => m[1]),
  ]
  assert.ok(selfLines.length >= 3, `found ${selfLines.length} self-host lines`)
  for (const line of selfLines) assert.doesNotMatch(line, SELF_HOST_PAYMENT_WORDS, line)
  assert.doesNotMatch(ai, /Profile → Credits|Pro credits/)
  const status = app('imports/ui/components/profile/agent-status.mjs')
  for (const m of status.matchAll(/hosted \? '(?:[^'\\]|\\.)*' : '((?:[^'\\]|\\.)*)'/g)) assert.doesNotMatch(m[1], SELF_HOST_PAYMENT_WORDS, m[1])
})

// ---------- the list, rendered ----------

const FEATURES = [['chat', 'Conversation and edits'], ['images', 'Generating images'], ['shape', 'Drawing custom shapes'], ['vision', 'Reading images and diagrams'], ['voice', 'Talking with the agent (voice)']]
  .map(([id, title]) => ({ id, title, needs: id === 'voice' ? ['voice'] : [] }))
const fixture = ({ hosted, admin }) => ({
  hosted,
  features: FEATURES,
  mine: { connections: [], use: {} },
  server: { editable: admin, adminPage: admin ? '/admin/ai' : null },
  surfaces: [
    ...FEATURES.map((f) => ({ id: f.id, title: f.title, follows: 'default', inBuild: true })),
    { id: 'canvas', title: 'Canvas conversation (drawing chat)', follows: 'chat', inBuild: true },
    { id: 'agent.slatebox', title: 'The Slatebox agent', follows: 'canvas', inBuild: true },
  ],
  effective: {
    chat: { ref: 'builtin', state: 'server', model: 'Muse Ember', provider: admin ? 'Meta (Muse)' : null },
    canvas: { ref: 'builtin', state: 'server', model: 'Muse Ember' },
    'agent.slatebox': { ref: 'me:desk', state: 'own', model: 'desk-model', own: true, scope: 'me' },
    images: { ref: 'builtin', state: 'builtin-aux', model: 'Stability AI' },
    shape: { ref: 'builtin', state: 'off', label: 'Turned off by your administrator' },
    vision: { ref: 'builtin', state: 'error', gap: 'The AI settings could not be read. Try again in a minute.' },
    voice: { ref: 'builtin', state: 'unset', gap: 'No model is set for this part of Slatebox. An administrator chooses one in Admin → AI control.' },
  },
})
const render = (opts) => renderToStaticMarkup(React.createElement(ModelsInUse, { settings: fixture(opts) }))

test('Models in use renders a row and a chip per feature; a member reads no administrator wording and no provider', () => {
  const html = render({ hosted: true, admin: false })
  for (const id of ['chat', 'images', 'shape', 'vision', 'voice', 'agent.slatebox']) assert.match(html, new RegExp(`data-ai-feature="${id.replace('.', '\\.')}"`), id)
  assert.doesNotMatch(html, /data-ai-feature="canvas"/, 'a part on the same model as its feature is not repeated')
  // the agent follows canvas, which follows chat: listed under chat, before images
  assert.ok(html.indexOf('data-ai-feature="agent.slatebox"') < html.indexOf('data-ai-feature="images"'))
  for (const state of ['server', 'own', 'builtin-aux', 'off', 'error', 'unset']) assert.match(html, new RegExp(`data-ai-status="${state}"`), state)
  assert.doesNotMatch(html, /Admin →|administrator chooses|AI control|No model is set/)
  assert.doesNotMatch(html, /Meta \(Muse\)|data-ai-unset-link/)
  assert.match(html, />Not available yet</)
  // the unset feature here is voice, which the connect dialog cannot serve: no hint to connect one's own
  assert.doesNotMatch(html, /Connect your own model below to use it now\./)
  assert.match(html, /role="list"/)
  assert.match(html, />Slatebox</)
  assert.match(html, /title="Your own key, no Slatebox credits"/)
})

test('Models in use for an administrator on self-host: the provider, a Choose a model link, This server, no payment words', () => {
  const html = render({ hosted: false, admin: true })
  assert.match(html, /Muse Ember.*· Meta \(Muse\)/)
  assert.match(html, /<a[^>]*href="\/admin\/ai"[^>]*data-ai-unset-link=""[^>]*>Choose a model<\/a>/)
  assert.match(html, />This server</)
  assert.doesNotMatch(html, />Slatebox</)
  const text = html.replace(/<[^>]+>/g, ' ')
  assert.doesNotMatch(text, SELF_HOST_PAYMENT_WORDS)
})
