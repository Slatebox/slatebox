// A student account reaches no app outside Slatebox, and somebody in a class sends nothing out from its slates
// (web/app/server/classroom/outside-apps.mjs). The first tests run every path the enterprise code adds, through its own
// register() and the app's loader, with what each action would do counted: a path added later fails here until it is sorted.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'
import { STUDENT_APP_ASKS, STUDENT_LOCKS } from '../web/app/imports/api/common/classroom.mjs'
import { CLASS_SLATE_APPS_WORDS, NOT_THERE_WORDS } from '../web/app/server/classroom/outside-apps.mjs'
import { createEnterpriseHost, loadEnterprise } from '../web/app/server/enterprise-loader.mjs'
import { APART, BRINGS_IN, DOORS, DOORS_ASK, DOORS_WITHOUT_STUDENTS, PLACES_IN_INPUT, STUDENTS_MAY, STUDENTS_MAY_BECAUSE } from '../enterprise/server/student-apps.mjs'
import { createSlots } from '../web/app/imports/api/client/enterprise-slots.mjs'
import { CLASS_SLATE_SLOTS, outsideAppsFor, outsideAppsTold, STUDENT_SLOTS } from '../web/app/imports/api/client/outside-apps.mjs'
import { withoutCards } from '../web/app/imports/api/common/suggestion-view.mjs'

const { db } = meteor
const { findRow, outsideApps, appsHeld, appsRefusal, savesQuietly, slatesRefused, outsideAppsOffered } = await import('../web/app/server/classroom/outside-apps-meteor.js')
const enterprise = await import('../enterprise/server/index.js')
const { sendFileToCanva } = await import('../web/app/server/canva/send.mjs')

// The enterprise module as it registers itself, each action's own work replaced by a note that it ran.
const ran = []
const declared = [] // [id, its own work], actions and methods, as the module hands them over
const host = createEnterpriseHost()
loadEnterprise({
  settings: { public: { edition: 'cloud' }, infra: { kubernetes: { enabled: true } } },
  host, log() {}, access: () => ({ unlocked: true, via: 'cloud' }),
  students: { refusal: outsideApps.refusal, find: findRow },
  load: () => ({
    ...enterprise,
    register(api, context) {
      const work = (id) => async () => { ran.push(id); return { id } }
      enterprise.register({
        ...api,
        addActions: (list) => declared.push(...list.map((definition) => [definition.id, definition.handler])) && api.addActions(list.map((definition) => ({ ...definition, handler: work(definition.id), precheck: undefined }))),
        addMethods: (map) => declared.push(...Object.entries(map)) && api.addMethods(Object.fromEntries(Object.keys(map).map((name) => [name, work(name)]))),
      }, context)
    },
  }),
})
const person = (userId) => ({ kind: 'person', userId })
const refusedWith = (words) => (error) => error.status === 403 && error.code === 'classroom_blocked' && error.message === words
const placesOf = (action) => Object.keys(action.input?.properties || {}).filter((name) => PLACES_IN_INPUT.includes(name))

beforeEach(async () => {
  meteor.resetDb()
  ran.length = 0
  await db.users.insertMany([
    { _id: 'sam', classroom: { student: true, ageBand: '13-17', agents: ['generation'] } },
    { _id: 'joy', teams: [{ orgId: 'class-team', role: 'student' }] },
    { _id: 'tess', orgId: 'class-team' },
    { _id: 'held', accountHold: { at: new Date() } },
  ])
  await db.organizations.insertMany([{ _id: 'class-team', classroom: { teacherId: 'tess' } }, { _id: 'other-team' }])
  await db.projects.insertMany([{ _id: 'class-1', orgId: 'other-team', rootId: 'class-1', roster: { classId: 'c1' } }, { _id: 'own', orgId: null, rootId: 'own' }])
  await db.slates.insertMany([{ _id: 's1', shareId: 'in-class', userId: 'tess', projectId: 'class-1' }, { _id: 's2', shareId: 'members-own', userId: 'joy', projectId: 'own' }, { _id: 's3', shareId: 'students-own', userId: 'sam' }])
  // one row of each kind an action's input can name, in a class and not
  for (const [place, slateId, projectId] of [['class', 's1', 'class-1'], ['own', 's2', 'own']]) {
    await db.mcpConnections.insertOne({ _id: `${place}-connection`, slateId })
    await db.mcpOutsideActions.insertOne({ _id: `${place}-card`, slateId })
    await db.slateAttestations.insertOne({ _id: `${place}-attestation`, slateId })
    await db.recipeInstances.insertOne({ _id: `${place}-instance`, projectId })
    await db.recipeHooks.insertOne({ _id: `${place}-hook`, instanceId: `${place}-instance` })
    await db.recipeRuns.insertOne({ _id: `${place}-run`, instanceId: `${place}-instance` })
    await db.recipeInstalls.insertOne({ _id: `${place}-install`, projectId })
    await db.liveSessions.insertOne({ _id: `${place}-session`, slateId })
    await db.recipeCards.insertOne({ _id: `${place}-recipe-card`, instanceId: `${place}-instance` })
  }
})

const AT = {
  shareId: ['in-class', 'members-own'], slateId: ['s1', 's2'], projectId: ['class-1', 'own'], connectionId: ['class-connection', 'own-connection'], cardId: ['class-card', 'own-card'],
  attestationId: ['class-attestation', 'own-attestation'], instanceId: ['class-instance', 'own-instance'], hookId: ['class-hook', 'own-hook'], runId: ['class-run', 'own-run'], installId: ['class-install', 'own-install'], sessionId: ['class-session', 'own-session'],
}
const valueAt = (action, name, own) => (name === 'cardId' && action.id.startsWith('recipes.') ? `${own ? 'own' : 'class'}-recipe-card` : AT[name][Number(own)])

// What acts for the whole account, on no slate and in no project: a person in a class with an account of their own keeps it.
const ACCOUNT_WIDE = [
  'learn.evidence.controls', 'learn.evidence.send', 'recipes.catalog', 'recipes.admin.status', 'recipes.team.get', 'recipes.team.set', 'recipes.admin.pauseAll', 'recipes.admin.setEnabled',
  'connectors.githubApp.get', 'connectors.githubApp.set', 'connectors.githubApp.clear', 'connectors.githubApp.manifest', 'live.zoom.state', 'live.zoom.slates', 'live.zoom.importReady', 'live.zoom.meetings',
  'live.zoom.signInCode', 'live.me.set', 'live.team.set', 'live.admin.set', 'canva.connect', 'canva.designs', 'connectors.gallery', 'connectors.signInStatus', 'integrations.discover', 'integrations.useKey', 'integrations.connect', 'integrations.review',
  'integrations.setRule', 'integrations.setActing', 'integrations.allowChanges', 'integrations.connectables', 'places.hide', 'places.suggested', 'places.keepSuggested', 'places.notNowSuggested',
  'places.restore', 'places.resumeTake', 'places.listLibrary', 'google.connect', 'miro.connect', 'miro.boards', 'microsoft.browse', 'vanta.connect', 'evidence.connect', 'evidence.targets',
  'infra.kubernetes.connect', 'infra.kubernetes.installCommand',
  'ai.agents.gallery.list', 'ai.agents.gallery.save', 'ai.agents.gallery.reorder', 'connectors.apps.list', 'connectors.apps.set', 'connectors.apps.slackManifest', 'connectors.apps.clear',
]

test('the short list, and why each is on it', (t) => {
  for (const [why, ids] of Object.entries(STUDENTS_MAY_BECAUSE)) {
    assert.match(why, /^It [a-z][^.]{12,}/, 'a reason in words')
    t.diagnostic(`${why}`)
    for (const id of ids) t.diagnostic(`    ${id}: ${host.actions.find((action) => action.id === id)?.title}`)
  }
  assert.equal(new Set(STUDENTS_MAY).size, STUDENTS_MAY.length, 'one reason each')
  assert.equal(STUDENTS_MAY.length, Object.values(STUDENTS_MAY_BECAUSE).flat().length)
  // what is said to read only reads; of Slatebox Live nothing else is there but what stops, ends or deletes
  const of = (id) => host.actions.find((action) => action.id === id)
  for (const [why, ids] of Object.entries(STUDENTS_MAY_BECAUSE)) if (/^It reads/.test(why)) for (const id of ids) assert.equal(of(id).kind, 'read', id)
  assert.deepEqual(STUDENTS_MAY.filter((id) => id.startsWith('live.') && of(id).kind !== 'read').sort(), ['live.transcript.delete', 'live.zoom.forget', 'live.zoom.stop', 'live.zoom.unpair'])
})

test('every action: refused to a student account before it does anything, unless it is on the short list', async () => {
  const ids = host.actions.map((action) => action.id)
  assert.ok(ids.length > 180, `${ids.length} actions`)
  for (const id of [...STUDENTS_MAY, ...BRINGS_IN, ...ACCOUNT_WIDE]) assert.ok(ids.includes(id), `${id} is listed and is no action`)
  // what may reach outside (openWorld) and is on the short list only ends a sign-in; nothing that connects, sends or asks is on it
  for (const action of host.actions.filter((one) => STUDENTS_MAY.includes(one.id))) {
    assert.ok(action.openWorld !== true || action.id.endsWith('.disconnect'), `${action.id} reaches outside`)
    assert.equal(STUDENTS_MAY_BECAUSE['It ends a connection.'].includes(action.id), action.id.endsWith('.disconnect'), action.id)
    assert.doesNotMatch(action.id, /\.(connect|signIn|useKey|discover|call|run|approve|invite|send|sync|bind|import|export|save)([A-Z]|$)/, action.id)
  }
  for (const action of host.actions) {
    ran.length = 0
    const input = Object.fromEntries(placesOf(action).map((name) => [name, valueAt(action, name, true)]))
    if (STUDENTS_MAY.includes(action.id)) {
      await action.handler(person('sam'), input)
      assert.deepEqual(ran, [action.id])
      continue
    }
    await assert.rejects(action.handler(person('sam'), input), refusedWith(STUDENT_LOCKS.mcp), action.id)
    // an agent's change that would be held for the person's yes is refused before it is held
    await assert.rejects(action.precheck(person('sam'), input), refusedWith(STUDENT_LOCKS.mcp), action.id)
    assert.deepEqual(ran, [], action.id)
  }
})

test('every action: a person in a class, with an account of their own, not from a class\'s slate; elsewhere, and a teacher anywhere, as before', async () => {
  for (const action of host.actions) {
    const places = placesOf(action)
    const free = STUDENTS_MAY.includes(action.id) || BRINGS_IN.includes(action.id)
    assert.ok(free || places.length || ACCOUNT_WIDE.includes(action.id), `${action.id} is new: say in enterprise/server/student-apps.mjs where it acts, or here that it is the whole account's`)
    ran.length = 0
    for (const name of places) {
      const [inClass, own] = [{ [name]: valueAt(action, name, false) }, { [name]: valueAt(action, name, true) }]
      if (free) await action.handler(person('joy'), inClass)
      else await assert.rejects(action.handler(person('joy'), inClass), refusedWith(CLASS_SLATE_APPS_WORDS), `${action.id} by ${name}`)
      await action.handler(person('joy'), own)
      await action.handler(person('tess'), inClass)
    }
    if (!places.length) for (const id of ['joy', 'tess']) await action.handler(person(id), {})
    assert.equal(ran.length, places.length ? places.length * (free ? 3 : 2) : 2, action.id)
  }
})

// What a call names is asked about whole: a place that is nobody's class does not hide a row that is, nor the other way round.
test('a call that names a slate or a project and a row: both are asked about, and a place that is not the row\'s own is refused', async () => {
  const pairs = host.actions.filter((action) => !STUDENTS_MAY.includes(action.id) && !BRINGS_IN.includes(action.id) && placesOf(action).length > 1)
  assert.ok(pairs.length > 10, `${pairs.length} actions name more than one`)
  for (const action of pairs) {
    const names = placesOf(action)
    for (const one of names) {
      // everything own but this one, and everything the class's but this one
      for (const swapped of [false, true]) {
        ran.length = 0
        const input = Object.fromEntries(names.map((name) => [name, valueAt(action, name, (name === one) === swapped)]))
        await assert.rejects(action.handler(person('joy'), input), refusedWith(CLASS_SLATE_APPS_WORDS), `${action.id} ${JSON.stringify(input)}`)
        assert.deepEqual(ran, [], action.id)
      }
    }
    await action.handler(person('joy'), Object.fromEntries(names.map((name) => [name, valueAt(action, name, true)])))
    assert.deepEqual(ran, [action.id], 'all of it her own')
  }
  // the one that was asked for: her own slate named beside a connection on the class's
  const outside = host.actions.find((action) => action.id === 'connectors.outsideActions')
  await assert.rejects(outside.handler(person('joy'), { shareId: 'members-own', connectionId: 'class-connection' }), refusedWith(CLASS_SLATE_APPS_WORDS))
  // no class in it at all, and still not the row's own; or a slate that is not there
  await db.slates.insertOne({ _id: 's4', shareId: 'other-own', userId: 'joy', projectId: 'other' })
  await db.projects.insertOne({ _id: 'other', orgId: null, rootId: 'other' })
  for (const shareId of ['other-own', 'nowhere']) await assert.rejects(outside.handler(person('joy'), { shareId, connectionId: 'own-connection' }), refusedWith(NOT_THERE_WORDS), shareId)
  const save = host.actions.find((action) => action.id === 'recipes.saveNow')
  await save.handler(person('joy'), { shareId: 'members-own', instanceId: 'own-instance' })
  await assert.rejects(save.handler(person('joy'), { shareId: 'other-own', instanceId: 'own-instance' }), refusedWith(NOT_THERE_WORDS))
  // a copy goes from one project to another; never from or to a class's
  assert.deepEqual(APART, ['recipes.copyTo'])
  const copy = host.actions.find((action) => action.id === 'recipes.copyTo')
  await copy.handler(person('joy'), { instanceId: 'own-instance', projectId: 'other' })
  // a teacher, and anybody in no class, is asked nothing of this
  await outside.handler(person('tess'), { shareId: 'members-own', connectionId: 'class-connection' })
})

// Each door that asks (DOORS_ASK), and the test that comes to it as a student account and is refused. A door added there
// without one here fails; so does a test that is gone.
const PROOFS = {
  'POST /connectors/oauth/start': ['connector-cancel', 'the sign-in\'s own addresses, come to by a student account'],
  'GET /connectors/oauth/callback': ['connector-cancel', 'the sign-in\'s own addresses, come to by a student account'],
  'POST /connectors/oauth/again': ['connector-cancel', 'the sign-in\'s own addresses, come to by a student account'],
  'POST /connectors/oauth/claim': ['connector-cancel', 'the sign-in\'s own addresses, come to by a student account'],
  'POST /connectors/connect/start': ['connect-broker', 'the two addresses a connection through Cloud comes by, as a student account'],
  'GET /connectors/connect/return': ['connect-broker', 'the two addresses a connection through Cloud comes by, as a student account'],
  'POST /integrations/github/installed': ['recipe-github-vendor', 'back from installing the GitHub App: a student account is linked to nothing'],
  'POST /hooks/recipes/:hookId': ['student-outside-apps', 'a webhook into a student account\'s recipe'],
  'POST /integrations/github/events': ['recipe-github-runtime', 'ownerPaused.run.skippedReason'],
  'POST /integrations/google/watch': ['student-outside-apps', 'a run that a vendor\'s event queued'],
  'POST /integrations/linear/events': ['student-outside-apps', 'a run that a vendor\'s event queued'],
  'POST /integrations/microsoft/notify': ['student-outside-apps', 'a run that a vendor\'s event queued'],
  'POST /integrations/microsoft/lifecycle': ['student-outside-apps', 'a run that a vendor\'s event queued'],
  'POST /integrations/slack/events': ['student-outside-apps', 'a run that a vendor\'s event queued'],
  'POST /integrations/slack/interactive': ['slack', 'what Slack sends for a student account'],
  'POST /integrations/slack/commands': ['slack', 'what Slack sends for a student account'],
  'POST /infra/k8s/snapshots': ['student-outside-apps', 'a cluster a student account connected'],
  'POST /integrations/zoom/events': ['live-open', 'a student account and somebody in a class'],
  'SOCKET /live/ws': ['live-open', 'a student account and somebody in a class'],
}

test('every route and socket has said how it treats a student account: that it asks, with a test for it, or why none comes there', (t) => {
  assert.equal(new Set(DOORS).size, DOORS.length, 'one answer each')
  assert.deepEqual(Object.keys(PROOFS).sort(), Object.keys(DOORS_ASK).sort(), 'a test for each that asks')
  for (const [door, [file, words]] of Object.entries(PROOFS)) assert.ok(readFileSync(new URL(`./${file}.test.mjs`, import.meta.url), 'utf8').replaceAll("\\'", "'").replace(/const PROOFS = [\s\S]*?\n}\n/, '').includes(words), `${door}: ${file} has no such test`)
  for (const [door, asks] of Object.entries(DOORS_ASK)) t.diagnostic(`asks: ${door}: ${asks}`)
  for (const [why, doors] of Object.entries(DOORS_WITHOUT_STUDENTS)) {
    assert.match(why, /^(It|Another) [^.]{20,}/)
    t.diagnostic(why)
    for (const door of doors) t.diagnostic(`    ${door}`)
  }
  // what is there on Cloud and on a self-hosted server, and nothing that is gone
  const there = (one) => [...one.routes.map((route) => `${route.method} ${route.path}`), ...one.sockets.map((socket) => `SOCKET ${socket.path}`)]
  const selfHosted = createEnterpriseHost()
  loadEnterprise({ settings: { public: { edition: 'self-host' } }, host: selfHosted, log() {}, access: () => ({ unlocked: true, via: 'self-host' }), students: { refusal: outsideApps.refusal, find: findRow }, load: () => enterprise })
  assert.deepEqual([...new Set([...there(host), ...there(selfHosted)])].sort(), [...DOORS].sort())
})

test('a route or a socket that says nothing of student accounts is not registered, whatever else it is', () => {
  const load = (register, doors) => loadEnterprise({
    settings: { public: { edition: 'cloud' } }, host: createEnterpriseHost(), log() {}, access: () => ({ unlocked: true, via: 'cloud' }),
    students: { refusal: outsideApps.refusal, find: findRow }, load: () => ({ studentApps: { STUDENTS_MAY, BRINGS_IN, DOORS: doors, placeOfCall: () => null }, register }),
  })
  const route = (api) => api.addRoute({ method: 'POST', path: '/new/door', handler() {} })
  const socket = (api) => api.addSocket({ path: '/live/new', createSession() {} })
  for (const doors of [undefined, [], ['GET /new/door', 'SOCKET /live/ws']]) {
    assert.throws(() => load(route, doors), /POST \/new\/door does not say how it treats a student account/)
    assert.throws(() => load(socket, doors), /SOCKET \/live\/new does not say/)
  }
  load((api) => { route(api); socket(api) }, ['POST /new/door', 'SOCKET /live/new'])
})

test('no action is there twice, nor under a second name: not by its id, its address, its tool or its work', () => {
  const once = (names, what) => assert.deepEqual(names.filter((name, at) => names.indexOf(name) !== at), [], `${what} twice`)
  once(host.actions.map((action) => action.id), 'an id')
  once([...host.actions.map((action) => action.id), ...Object.keys(host.methods)], 'an action and a method')
  once(host.actions.filter((action) => action.mounts?.http).map(({ mounts: { http } }) => `${http.method} ${http.path.replace(/\{[^}]+\}/g, '{}')}`), 'an address')
  once(host.actions.map((action) => action.tool?.name).filter(Boolean), 'a tool')
  once(host.routes.map((route) => `${route.method} ${route.path}`), 'a route')
  // the same function under two names
  assert.equal(declared.length, host.actions.length + Object.keys(host.methods).length)
  once(declared.map(([, work]) => work), 'the same work')
  // and the same work wrapped anew: what follows an action's `handler:` in the source. An action refused under one name and
  // on the short list under another would be open.
  const files = readdirSync(new URL('../enterprise/server/', import.meta.url), { recursive: true }).filter((file) => /\.m?js$/.test(file))
  assert.ok(files.length > 100)
  const works = new Map()
  const read = []
  for (const file of files) {
    for (const part of readFileSync(new URL(`../enterprise/server/${file}`, import.meta.url), 'utf8').split(/(?=\bid: '[a-z]\w*(?:\.\w+)+')/).slice(1)) {
      const [, id] = /^id: '([^']+)'/.exec(part)
      const work = /\bhandler: ([\s\S]{0,400}?)(?=\n\s*\}\)|\n\s*\},?\n|$)/.exec(part)?.[1]
      if (!work) continue
      read.push(id)
      const key = `${file} ${work.replace(/\s+/g, ' ').trim()}`
      works.set(key, [...(works.get(key) || []), id])
    }
  }
  // written another way there: looked at by hand; none of them is a student's
  const byHand = ['canva.designs', 'canva.importDesign', 'connectors.apps.clear', 'connectors.apps.set', 'live.startLink', 'live.zoom.import', 'microsoft.importFile', 'miro.importBoard', 'places.addStep']
  assert.deepEqual(host.actions.map((action) => action.id).filter((id) => !read.includes(id)).sort(), byHand, 'actions whose work this test does not find')
  assert.deepEqual(byHand.filter((id) => STUDENTS_MAY.includes(id)), [])
  const doubles = [...works.values()].filter((ids) => ids.length > 1)
  assert.deepEqual(doubles.map((ids) => ids.sort().join(' = ')).sort(), ['connectors.discover = integrations.discover', 'connectors.useKey = integrations.useKey'])
  assert.ok(doubles.flat().every((id) => !STUDENTS_MAY.includes(id)), 'refused under both names')
  // and nothing goes round the loader: what the module registers, it registers through the api it is handed
  for (const file of files) assert.doesNotMatch(readFileSync(new URL(`../enterprise/server/${file}`, import.meta.url), 'utf8').replace(/^\s*(\/\/|\*).*$/gm, ''), /Meteor\.methods\(|WebApp\.|enterpriseHost\b/, file)
})

// What starts with the server is not run in a test: that it is handed the rule is read here, each place by its own words.
test('every part that asks the rule is handed it', () => {
  const wired = {
    'enterprise/server/meteor.js': [
      [/vault = createVault\(\{\n    held: appsHeld,\n    refusedTo: appsRefusal,/, 1],
      [/signIn = createSignIn\(\{[\s\S]{0,2500}?\n    refusedTo: appsRefusal,/, 1],
      [/createSlackService\(\{[\s\S]{0,2500}?\n    refusedTo: appsRefusal,/, 1],
      [/refusedTo: appsRefusal,/g, 3],
      [/createConnectorService\(\{[\s\S]{0,400}?\n    appsRefusal: outsideApps\.refusal,/, 1],
      // the profile's interview reads no app for them
      [/if \(await appsRefusal\(userId\)\) return \[\]/g, 2],
      [/if \(await outsideApps\.refusal\(\{ userId: this\.userId, where: \{ slateId: found\.slate\._id \} \}\)\) return this\.ready\(\)/, 1],
    ],
    'enterprise/server/recipes/meteor.js': [
      [/return Boolean\(user\?\.profile\?\.recipesPaused \|\| user\?\.accountHold \|\| user\?\.isDisabled === true \|\| \(await outsideApps\.refusal\(\{ userId, where: \{ projectId \} \}\)\)\)/, 1],
      [/const ownerWaits = async \(userId, hook = null\) => Boolean\(await appsHeld\(userId\)\)\n/, 1],
      [/createOutbound\(\{[^\n]*held: ownerWaits/, 1], [/createIntercepts\(\{[^\n]*held: ownerWaits/, 1], [/createInbound\(\{[^\n]*held: ownerWaits/, 1],
      [/refusedTo: \(userId\) => outsideApps\.refusal\(\{ userId \}\),/, 1],
      [/createSlateSaveListener\(\{ store, queue, clock, savesQuietly \}\)/, 1],
      [/const words = await outsideApps\.refusal\(\{ userId: principal\?\.userId, where: \{ projectId: input\?\.projectId \} \}\)\n\s+if \(words\) throw/, 1],
      [/setLibraryRecipes\(\{ \.\.\.libraryHooks, install: mayUseApps\(libraryHooks\.install\), on/, 1], [/setChatRecipes\(\{ draft: mayUseApps\([^\n]*, preview: mayUseApps\(/, 1],
    ],
    'enterprise/server/live/meteor.js': [[/createLiveSwitches\(\{ teamOf, isTeamAdmin, config: \(\) => current, appsRefusal: outsideApps\.refusal \}\)/, 1], [/\n    switches: teamSwitches\.switches,/g, 2]],
    'enterprise/server/recipes/vendors/github/factory.mjs': [[/\n    refusedTo,\n/, 1]],
    'enterprise/server/recipes/vendors/github/index.mjs': [[/refusedTo: \(userId\) => \(deps\.refusedTo \? deps\.refusedTo\(userId\) : null\),/, 1]],
    'enterprise/server/connect-hub/index.mjs': [[/\.\.\.\(context\.appsRefusal && \{ refusedTo: \(userId\) => context\.appsRefusal\(\{ userId \}\) \}\)/, 1]],
    'enterprise/server/infra/kubernetes/meteor.js': [[/createKubernetesService\(\{ held: appsHeld,/, 1]],
    'enterprise/server/synced-cards/meteor.js': [[/createSyncedCards\(\{\n    savesQuietly,\n/, 1]],
  }
  for (const [file, places] of Object.entries(wired)) {
    const code = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')
    for (const [words, times] of places) assert.equal((words.global ? [...code.matchAll(words)] : code.match(words) ? [1] : []).length, times, `${file}: ${words}`)
  }
})

test('the server loads the enterprise code with this rule, and a module that says nothing of students does not load', () => {
  assert.match(readFileSync(new URL('../web/app/server/enterprise.js', import.meta.url), 'utf8'), /loadEnterprise\(\{[^\n]*students: \{ refusal: outsideApps\.refusal, find: findRow \}/)
  assert.throws(() => loadEnterprise({ settings: { public: { edition: 'cloud' } }, host: createEnterpriseHost(), log() {}, access: () => ({ unlocked: true, via: 'cloud' }), students: {}, load: () => ({ register() {} }) }), /student accounts/)
})

test('every method: refused to a student account', async () => {
  assert.ok(Object.keys(host.methods).length > 0)
  for (const [name, method] of Object.entries(host.methods)) await assert.rejects(method.call({ userId: 'sam' }, {}), refusedWith(STUDENT_LOCKS.mcp), name)
  assert.deepEqual(ran, [])
})

test('in the background: what a student account has connected stands still, and its recipes; a class project\'s for a member of the class', async () => {
  assert.equal(await appsHeld('sam'), STUDENT_LOCKS.mcp)
  assert.equal(await appsHeld('held'), true, 'an account that waits for its person, as before')
  for (const userId of ['joy', 'tess', null, 'nobody']) assert.ok(!(await appsHeld(userId)), String(userId))
  assert.deepEqual([await appsRefusal('sam'), await appsRefusal('joy'), await appsRefusal('tess')], [STUDENT_LOCKS.mcp, null, null])
  assert.equal(await outsideApps.refusal({ userId: 'joy', where: { projectId: 'class-1' } }), CLASS_SLATE_APPS_WORDS)
  assert.equal(await outsideApps.refusal({ userId: 'joy', where: { projectId: 'own' } }), null)
  // the slates a recipe keeps, all in one question: two of different projects are no reason, one of a class is, in any place
  assert.deepEqual(await Promise.all([[], ['s2'], ['s2', 'nowhere'], ['s2', 's1'], ['s1']].map((ids) => slatesRefused('joy', ids))), [null, null, null, CLASS_SLATE_APPS_WORDS, CLASS_SLATE_APPS_WORDS])
  assert.deepEqual([await slatesRefused('tess', ['s1', 's2']), await slatesRefused('sam', ['s2'])], [null, STUDENT_LOCKS.mcp])
  // the token of a sign-in it once made is given to nobody
  const { createVault, HELD } = await import('../enterprise/server/credentials.mjs')
  const signedIn = (ownerId) => ({ ownerId, address: 'https://mcp.example/mcp', kind: 'oauth', status: 'active', access: 'sealed', expiresAt: null })
  let owner = null
  const vault = createVault({ store: { get: async () => signedIn(owner) }, master: { id: 'k', key: Buffer.alloc(32) }, fetch: async () => { throw new Error('sent') }, held: appsHeld })
  owner = 'sam'
  await assert.rejects(vault.tokenFor('sam', 'https://mcp.example/mcp'), (error) => error.code === 'held' && error.message === STUDENT_LOCKS.mcp)
  owner = 'held'
  await assert.rejects(vault.tokenFor('held', 'https://mcp.example/mcp'), (error) => error.code === 'held' && error.message === HELD)
})

test('an account that becomes a student\'s stands still from the next run on, and has everything back when the mark goes: nothing is written meanwhile', async () => {
  const { createVault } = await import('../enterprise/server/credentials.mjs')
  const written = []
  const ADDRESS = 'https://mcp.example/mcp'
  const master = { id: 'k', key: Buffer.alloc(32) }
  const rows = new Map()
  const store = {
    get: async (_id) => rows.get(_id) || null, put: async (doc) => { rows.set(doc._id, doc) },
    update: async (_id, set) => { written.push(set) },
  }
  const vault = createVault({ store, master, fetch: async () => { throw new Error('sent') }, held: appsHeld })
  await vault.save({ userId: 'tess', address: ADDRESS, kind: 'oauth', registration: { clientId: 'c' }, server: {}, tokens: { accessToken: 'the token' } })
  written.length = 0
  const now = () => vault.tokenFor('tess', ADDRESS).catch((error) => error.code)
  assert.equal(await now(), 'the token')
  await db.users.updateOne({ _id: 'tess' }, { $set: { classroom: { student: true, ageBand: '13-17' } } })
  assert.equal(await now(), 'held')
  assert.equal(await outsideApps.refusal({ userId: 'tess', where: { projectId: 'own' } }), STUDENT_LOCKS.mcp, 'its recipes, as the runner asks before a run')
  await db.users.updateOne({ _id: 'tess' }, { $unset: { classroom: 1 } })
  assert.equal(await now(), 'the token')
  assert.equal(await outsideApps.refusal({ userId: 'tess', where: { projectId: 'own' } }), null)
  assert.deepEqual(written, [])
})

test('where a student\'s change starts nothing, the page says so, on a class\'s alone', async () => {
  const { studentSavesLine } = await import('../enterprise/client/recipes/recipesModel.mjs')
  const { classSlates } = await import('../web/app/server/classroom/outside-apps-meteor.js')
  assert.deepEqual([await classSlates.inClassProject('class-1'), await classSlates.inClassProject('own')], [true, false])
  const onSave = [{ kind: 'manual' }, { kind: 'slate_saved', debounceMs: 1000 }]
  for (const [instance, says] of [[{ ofClass: true, triggers: onSave }, true], [{ ofClass: true, triggers: [], repoSync: { on: true } }, true], [{ ofClass: true, triggers: [{ kind: 'schedule' }] }, false], [{ triggers: onSave }, false], [null, false]])
    assert.equal(studentSavesLine(instance), says ? 'Changes by students don\'t start this recipe.' : '')
})

test('a save by a student starts nobody\'s recipe, and a teacher\'s does', async () => {
  assert.equal(await savesQuietly({ userId: 'sam', shareId: 'in-class' }), true)
  assert.equal(await savesQuietly({ userId: 'joy', shareId: 'in-class' }), true)
  for (const [userId, shareId] of [['joy', 'members-own'], ['tess', 'in-class'], [undefined, 'in-class']]) assert.equal(await savesQuietly({ userId, shareId }), false)
  const { createSlateSaveListener } = await import('../enterprise/server/recipes/slate-saves.mjs')
  const pushed = []
  const listener = createSlateSaveListener({
    store: { instances: { find: () => ({ toArray: async () => [{ _id: 'i1', triggers: [{ kind: 'slate_saved', debounceMs: 1000 }] }] }) } },
    queue: { slateSaved: async (id) => { pushed.push(id); return true } }, savesQuietly,
  })
  assert.equal(await listener.slateSaved({ shareId: 'in-class', actor: { kind: 'person', userId: 'sam' } }), 0)
  assert.deepEqual(pushed, [])
  assert.equal(await listener.slateSaved({ shareId: 'in-class', actor: { kind: 'person', userId: 'tess' } }), 1)
})

test('a webhook into a student account\'s recipe: nothing is queued, whoever made the webhook', async () => {
  const { createInbound } = await import('../enterprise/server/recipes/webhooks/inbound.mjs')
  const { signatureHeader } = await import('../enterprise/server/recipes/webhooks/sign.mjs')
  const at = Date.now()
  const rawBody = JSON.stringify({ data: {} })
  const post = async (hookOwner, recipeOwner) => {
    const queued = []
    const one = (doc) => ({ findOne: async () => doc, updateOne: async () => ({ modifiedCount: 1 }), insertOne: async () => {}, countDocuments: async () => 0 })
    const inbound = createInbound({
      store: {
        hooks: one({ _id: 'hook1', ownerId: hookOwner, state: 'active', direction: 'inbound', scope: { projectId: 'p', instanceId: 'i1' }, secrets: [{ id: 's', sealed: 'x', retiresAt: null }] }),
        instances: one({ _id: 'i1', ownerId: recipeOwner, projectId: 'p', state: 'active' }), runs: one(null), inbox: one(null),
      },
      clock: () => at, sealer: { open: () => 'secret' }, manifestFor: () => ({ inputSchema: { type: 'object' } }), enqueue: async () => { queued.push(1); return { _id: 'r1' } }, held: appsHeld,
    })
    const { status } = await inbound.handle({ hookId: 'hook1', rawBody, headers: { 'slatebox-signature': signatureHeader([{ plain: 'secret' }], rawBody, Math.floor(at / 1000)) } })
    return [status, queued.length]
  }
  assert.deepEqual([await post('sam', 'tess'), await post('tess', 'sam'), await post('tess', 'tess')], [[503, 0], [503, 0], [202, 1]])
})

test('a run that a vendor\'s event queued, of a student account\'s recipe: it does nothing, as the runner asks before each', async () => {
  // every vendor's event ends in the one trigger, and every run in the one runner (its answer: recipe-runtime.test.mjs)
  const index = readFileSync(new URL('../enterprise/server/recipes/index.mjs', import.meta.url), 'utf8')
  assert.match(index, /return handler\(req, res, \{\n\s+rawBody,\n\s+trigger: \(match, event\) => started\.trigger\(selectorOf\(match\), event\),\n\s+pause: [^\n]+\n\s+\}\)/)
  const runner = readFileSync(new URL('../enterprise/server/recipes/runner.mjs', import.meta.url), 'utf8')
  assert.match(runner, /if \(await switches\.ownerPaused\(instance\.ownerId, instance\.projectId\)\) return 'paused'/)
  // what the switch reads (its line in recipes/meteor.js is read above)
  assert.deepEqual([await outsideApps.refusal({ userId: 'sam', where: { projectId: 'own' } }), await outsideApps.refusal({ userId: 'joy', where: { projectId: 'class-1' } }), await outsideApps.refusal({ userId: 'tess', where: { projectId: 'class-1' } })], [STUDENT_LOCKS.mcp, CLASS_SLATE_APPS_WORDS, null])
})

test('a cluster a student account connected: its reporter is turned away, as with a token that ended', async () => {
  const { createIntake } = await import('../enterprise/server/infra/kubernetes/intake.mjs')
  const stored = []
  const store = { snapshots: { findOne: async () => { stored.push('read'); return null }, updateOne: async () => { stored.push('write') }, replaceOne: async () => { stored.push('write') } } }
  const intake = createIntake({ connections: { authenticate: async () => ({ _id: 'k1', ownerId: 'sam', state: 'connected' }) }, store, held: appsHeld })
  const answer = await intake.handle({ headers: { Authorization: 'Bearer x' }, rawBody: Buffer.from('{}'), ip: '198.51.100.7' })
  assert.equal(answer.status, 401)
  assert.deepEqual(stored, [])
})

test('Save to Canva, from a slate and an infographic: refused before Canva is asked anything', async () => {
  const made = { bytes: Buffer.from('x'), mimeType: 'image/svg+xml', fileName: 'a.svg' }
  const deps = { exportFiles: { put: async () => ({ ticket: 'T', expiresAt: null }) }, appOrigin: () => 'https://app.example' }
  const send = (userId, shareId) => sendFileToCanva({ principal: person(userId), slate: { shareId }, made, deps })
  await assert.rejects(send('sam', 'students-own'), refusedWith(STUDENT_LOCKS.mcp))
  await assert.rejects(send('joy', 'in-class'), refusedWith(CLASS_SLATE_APPS_WORDS))
  // Canva is not started in this test: whoever may send gets as far as that
  for (const [userId, shareId] of [['joy', 'members-own'], ['tess', 'in-class']]) assert.equal((await send(userId, shareId)).reason, 'not_configured')
})

test('an outside agent (ChatGPT, Claude, the command line) asks to work as a student account: no Allow, and no token', async () => {
  const { createOAuthCore } = await import('../web/app/server/oauth/core.mjs')
  const asked = []
  const core = createOAuthCore({
    clients: {}, requests: new Proxy({}, { get: (_t, name) => () => { asked.push(String(name)); return null } }), codes: {}, refreshFamily: {}, apiTokens: {}, users: {}, origin: 'https://app.example',
    errors: { InvalidGrantError: class extends Error {} },
  })
  const user = { _id: 'sam', classroom: { student: true } }
  await assert.rejects(core.decide({ requestId: 'a'.repeat(32), user, allow: true }), (error) => error.code === 'classroom_blocked' && error.message === STUDENT_APP_ASKS)
  await assert.rejects(core.requestUpdate({ user, connectionId: 'c1' }), (error) => error.code === 'classroom_blocked')
  assert.deepEqual(asked, [])
})

test('the page: a student account has only its Integrations page and Live\'s own controls, whatever fills a slot later', () => {
  const slots = createSlots()
  const Shown = () => null
  for (const name of ['integrations.page', 'canvas.live', 'canvas.agents', 'place.export.saveTo', 'chat.importSources']) slots.api.fill(name, Shown)
  const has = (name) => Boolean(slots.get(name))
  let told = 0
  slots.subscribe(() => { told += 1 })
  outsideAppsFor({ _id: 'tess' }, slots)
  assert.deepEqual([told, slots.limited(), has('canvas.agents')], [0, false, true])
  outsideAppsFor({ _id: 'sam', classroom: { student: true } }, slots)
  assert.deepEqual([told, slots.limited()], [1, true])
  assert.deepEqual(['integrations.page', 'canvas.live', 'canvas.agents', 'place.export.saveTo', 'chat.importSources'].map(has), [true, true, false, false, false])
  slots.api.fill('chat.newThing', Shown)
  assert.equal(has('chat.newThing'), false, 'one added later')
  outsideAppsFor(null, slots)
  assert.equal(has('chat.newThing'), true, 'signed out')
  // a class's slate, for somebody in the class: the imports stay; the next slate has everything again
  outsideAppsTold({ outsideApps: false }, slots)
  assert.deepEqual(['chat.importSources', 'place.export.saveTo', 'canvas.agents'].map(has), [true, false, false])
  outsideAppsTold({ outsideApps: true }, slots)
  assert.equal(slots.limited(), false)
  assert.ok(STUDENT_SLOTS.every((name) => CLASS_SLATE_SLOTS.includes(name)))
  const actions = [{ actionId: 'a', items: [{ id: 1, card: { id: 'c' } }, { id: 2 }] }, { actionId: 'b', items: [{ id: 3, card: { id: 'd' } }] }]
  assert.deepEqual(withoutCards(actions), [{ actionId: 'a', items: [{ id: 2 }] }])
})

test('a slate\'s first answer says whether the page offers outside apps', async () => {
  for (const [userId, shareId, offered] of [['sam', 'students-own', false], ['sam', null, false], ['joy', 'in-class', false], ['joy', 'members-own', true], ['tess', 'in-class', true]])
    assert.equal(await outsideAppsOffered({ userId, shareId }), offered, `${userId} on ${shareId}`)
})

test('signing in to Slatebox is not an outside app: Google and Microsoft for a student, and no class or roster action among those refused', async () => {
  const { studentSignInRefusal } = await import('../web/app/imports/api/common/classroom.mjs')
  const student = { classroom: { student: true, ageBand: '13-17', signIn: true } }
  for (const service of ['google', 'microsoft']) assert.equal(studentSignInRefusal(student, service), null)
  assert.deepEqual(host.actions.map((action) => action.id).filter((id) => /^(rosters|classes|classroom|lti|sso|signIn)/i.test(id)), [])
})
