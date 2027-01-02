// The whole recipes runtime wired over fakes, for its tests (MIT, test support): one in-memory
// database, the fake Projects interface, the fake app side (slates with the real engine applier),
// a recorded fetch for webhooks, a fixed clock, and the real queue, scheduler, runner, permissions,
// webhooks and service. One world may run several "pods" (createPod) over the same database.
import { createRecipeStore } from '../../enterprise/server/recipes/store.mjs'
import { createRecipeQueue, createScheduler } from '../../enterprise/server/recipes/queue.mjs'
import { createRunner } from '../../enterprise/server/recipes/runner.mjs'
import { createPermissions } from '../../enterprise/server/recipes/permissions.mjs'
import { createPublicGate } from '../../enterprise/server/recipes/public-gate.mjs'
import { createOutbound } from '../../enterprise/server/recipes/webhooks/outbound.mjs'
import { createTeller } from '../../enterprise/server/recipes/sight.mjs'
import { createInbound } from '../../enterprise/server/recipes/webhooks/inbound.mjs'
import { createIntercepts } from '../../enterprise/server/recipes/webhooks/intercept.mjs'
import { createHookAuthority } from '../../enterprise/server/recipes/webhooks/authority.mjs'
import { createRecipeService } from '../../enterprise/server/recipes/service.mjs'
import { createRunUndo } from '../../enterprise/server/recipes/run-undo.mjs'
import { takenOn } from '../../enterprise/server/recipes/ownership.mjs'
import { createSlateSaveListener } from '../../enterprise/server/recipes/slate-saves.mjs'
import { createRecipeFor } from '../../enterprise/server/recipes/recipe-for.mjs'
import custom from '../../enterprise/recipes/custom/index.mjs'
import { createMemoryDb } from './mongo-memory.mjs'
import { createFakeProjectsApi } from './projects-api.mjs'
import { createFakeSlates } from './recipe-slates.mjs'

// withAI: the metered action a run's agent work runs inside (meteor.js withRecipeAI, metering.mjs over a fake meter);
// a test passes one that refuses, as the meter does; else none.
// answer: (request, world) → the agent's answer ({ json, tokensIn, tokensOut }), for a test whose agent answers by
// what it is asked (or takes time: world.advance); else the ai list, in order.
// repoCheck: Sync to GitHub's check of a repository (vendors/github repoCheck), for a test that sets GitHub's answers.
// reader: runs the recipes that read a repository's files in a process of their own (server/recipes/reading/host.mjs).
export function createRecipeWorld({ recipes = [], now = Date.UTC(2026, 10, 27, 12), via = 'cloud', vendors = {}, realVendors = {}, ai = [], saveLimits, withAI, answer = null, repoCheck = null, fileNames = null, reader = null } = {}) {
  const db = createMemoryDb()
  const store = createRecipeStore((name) => db[name])
  let at = now
  const clock = () => at
  const projects = createFakeProjectsApi()
  // Every save is told to the first pod's listener, as the app tells this server's recipes.
  let listener = null
  const slates = createFakeSlates({ slates: projects.slates, onSave: (save) => listener?.slateSaved(save) })
  // slates people may open and not edit (undo asks for the edit right on each)
  const viewOnly = new Set()
  // agents people let only suggest (by token id), and accounts that are a guest's, a student's or turned off
  const suggestOnly = new Set()
  const notOwn = new Set()
  const audits = []
  const notices = []
  // what the person a recipe runs for is emailed when it pauses itself (pause-mail.mjs): [instanceId, reason, extra]
  const pauseMails = []
  const onPaused = async (instance, reason, extra) => { pauseMails.push([instance._id, reason, extra]) }
  const fetched = []
  const routes = new Map() // url → (request) => { status, body }
  const fetch = async (url, init) => {
    fetched.push({ url, ...init })
    const handler = routes.get(url)
    const answer = handler ? await handler(init) : { status: 404, body: '' }
    if (answer instanceof Error) throw answer
    return new Response(typeof answer.body === 'string' ? answer.body : JSON.stringify(answer.body ?? {}), { status: answer.status })
  }
  const sealer = { seal: (hookId, plain) => ({ hookId, plain: Buffer.from(plain).toString('base64') }), open: (hookId, sealed) => (sealed?.hookId === hookId ? Buffer.from(sealed.plain, 'base64').toString() : null) }
  // the built-ins a test brings, and recipes built from words (recipeId custom), as the server runs them
  const recipeFor = createRecipeFor([...recipes, custom])
  const state = { serverOff: false, installEnabled: via === 'cloud', orgOff: new Set(), ownerPaused: new Set(), members: new Set(), slatesClosed: () => null }
  const switches = {
    serverOff: async () => state.serverOff,
    installEnabled: async () => state.installEnabled,
    setInstallEnabled: async (on) => { state.installEnabled = on },
    orgRecipesOff: async (orgId) => state.orgOff.has(orgId),
    ownerPaused: async (userId) => state.ownerPaused.has(userId),
    slatesRefused: async (userId, slateIds) => state.slatesClosed(userId, slateIds),
    isMember: async (userId, orgId) => state.members.has(`${userId}:${orgId}`),
    isTeamAdmin: async (userId, orgId) => state.members.has(`${userId}:${orgId}:admin`),
    setOwnerPaused: async (userId, paused) => { if (paused) state.ownerPaused.add(userId); else state.ownerPaused.delete(userId) },
    setOrgRecipesOff: async (orgId, off) => { if (off) state.orgOff.add(orgId); else state.orgOff.delete(orgId) },
  }
  const performed = []
  const vendorPlugins = new Map()
  for (const [name, session] of Object.entries(vendors)) {
    vendorPlugins.set(name, {
      name,
      session: async () => (typeof session === 'function' ? session() : session),
      perform: async (write) => {
        performed.push(write)
        return { ref: `https://example.com/${write.kind}/${performed.length}` }
      },
      checkHardLimits: () => null,
    })
  }
  // Real vendor plug-ins (session, perform, checkHardLimits, resolveMatch as the server runs them), over fake APIs.
  for (const [name, plugin] of Object.entries(realVendors)) vendorPlugins.set(name, plugin)
  const answers = [...ai]
  const aiCalls = []
  const complete = async (request) => {
    aiCalls.push(request)
    if (answer) return answer(request, { advance: (ms) => { at += ms }, now: () => at })
    const next = answers.shift()
    if (next instanceof Error) throw next
    return { json: next ?? null, tokensIn: 100, tokensOut: 20 }
  }
  let n = 0
  const randomId = () => `id${++n}`

  function createPod(worker = 'a') {
    const queue = createRecipeQueue({ store, clock, worker, randomId, onOverLimit: (instance, extra) => onPaused(instance, 'budget', extra) })
    const scheduler = createScheduler({ store, clock, queue })
    const hookAllowed = createHookAuthority({ projects: projects.api })
    const slateIdFor = async (principal, shareId) => {
      const slate = [...projects.slates.values()].find((s) => s.shareId === shareId)
      if (!slate) return projects.wasOpenTo ? { slateId: null, gone: true, canRead: await projects.wasOpenTo(principal.userId, shareId), canEdit: false } : null
      const role = await projects.api.roleFor(principal.userId, slate.projectId)
      return { slateId: slate._id, canRead: Boolean(role), canEdit: ['editor', 'manager', 'owner'].includes(role), ...(projects.namesFor && { names: async () => projects.namesFor(principal.userId) }) }
    }
    const outbound = createOutbound({ store, clock, fetch, sealer, randomId, hookAllowed, mayTell: createTeller({ projects: projects.api, slateIdFor }), notify: async (u, m) => { notices.push({ to: u, ...m }) } })
    const intercepts = createIntercepts({ store, clock, fetch, sealer, randomId, hookAllowed })
    const audit = async (entry) => { audits.push(entry) }
    let runner = null
    let service = null
    const publicGate = createPublicGate({ store, projects: projects.api, slates: slates.adapter, accountsOf: async (userId, providers) => (await vendorPlugins.get('clouds')?.accountsOf?.(userId, providers)) || [] })
    const permissions = createPermissions({ publicGate, store, clock, audit, randomId, manifestFor: (instance) => recipeFor(instance)?.manifest, vendorOf: (kind) => vendorPlugins.get(kind.split('.')[0]), emit: (e) => outbound.emit(e), onRevoked: async (instance, grant) => { if (grant?.grantedFor && service && (await service.onKeeperGrantRevoked(instance, grant))) return; return runner.stopInstance(instance, 'paused', 'grant_revoked') } })
    runner = createRunner({
      publicGate, store, queue, clock, recipeFor, projects: projects.api, switches, vendors: vendorPlugins, slates: slates.adapter, permissions, outbound, intercepts, complete, reader,
      ...(withAI && { withAI }),
      audit, notify: async (u, m) => { notices.push({ to: u, ...m }) }, onPaused, firstName: async (id) => (id === 'ana' ? 'Ana' : null), origin: () => 'https://app.test',
      onRunDone: (instance) => (instance?.recipeId === 'github-architecture' ? service?.refreshCompanions(instance._id) : instance?.repoSync?.on ? service?.refreshKeepers(instance._id) : null),
      ...(withAI && { withAI }),
    })
    const slateSaves = createSlateSaveListener({ store, queue, clock, ...(saveLimits && { limits: saveLimits }) })
    const runUndo = createRunUndo({
      runs: store.runs, clock,
      findAction: (slateId, actionId) => slates.actions.findOne({ _id: actionId, slateId }),
      slateOf: async (principal, slateId) => {
        const read = await slates.adapter.read(slateId)
        if (!read) return null
        const role = await projects.api.roleFor(principal.userId, projects.slates.get(slateId).projectId)
        const refusal = principal.kind === 'agent' && suggestOnly.has(principal.tokenId) ? { status: 403, code: 'suggests_only', words: 'This agent may only suggest here.' } : null
        return { shareId: read.shareId, name: read.name, canEdit: ['editor', 'manager', 'owner'].includes(role) && !viewOnly.has(slateId) && !refusal, ...(refusal && { refusal }), slate: read.slate }
      },
      takenNotes: async (slateId) => (await store.notes.find(takenOn(slateId)).toArray()).map((row) => row.noteId),
      undoWork: slates.undoWork, applyPreview: slates.adapter.applyPreview,
    })
    service = createRecipeService({
      publicGate,
      runUndo, ownAccount: async (userId) => !notOwn.has(userId), store, queue, runner, clock, randomId, recipeFor, catalog: () => recipes.map((r) => r.manifest), projects: projects.api, switches, permissions, outbound, sealer,
      syncMapChanged: (shareIds) => slateSaves.forget(shareIds),
      checkHookUrl: (url) => { if (!/^https:\/\//.test(url)) throw new Error('Slatebox sends hooks only to https addresses.') },
      slateIdFor,
      slates: slates.adapter,
      connected: async () => true, firstName: async (id) => (id === 'ana' ? 'Ana' : null), namesFor: async (...asked) => (projects.firstNamesIn ? projects.firstNamesIn(...asked) : async (id) => (id === 'ana' ? 'Ana' : null)), isServerAdmin: async (id) => id === 'admin', audit,
      connectAgainBy: (instance) => (instance.match?.github ? vendorPlugins.get('github')?.connectAgainBy?.(instance) : null),
      resolveMatch: async (manifest, match, ownerId) => (vendorPlugins.get(manifest.integration)?.resolveMatch ? vendorPlugins.get(manifest.integration).resolveMatch(match, ownerId) : match),
      notify: async (u, m) => { notices.push({ to: u, ...m }) },
      ...(repoCheck && { repoCheck }),
      ...(fileNames && { fileNames }),
    })
    const inbound = createInbound({ store, clock, sealer, hookAllowed, manifestFor: (instance) => recipeFor(instance)?.manifest, enqueue: (instance, trigger) => queue.enqueue(instance, trigger), isOn: async () => !state.serverOff && state.installEnabled })
    /** Claims and runs everything due on this pod. → the outcomes */
    async function drain(max = 20) {
      const out = []
      for (let k = 0; k < max; k += 1) {
        const claimed = await queue.claim()
        if (!claimed) break
        const outcome = await runner.runOne(claimed)
        // the run as recorded (trigger, skippedReason, log), beside what runOne answered
        out.push({ ...outcome, run: await store.runs.findOne({ _id: claimed.run._id }) })
      }
      return out
    }
    return { queue, scheduler, outbound, intercepts, permissions, publicGate, runner, service, inbound, drain, slateSaves }
  }

  const pod = createPod('a')
  listener = pod.slateSaves
  return {
    viewOnly, suggestOnly, notOwn, store, db, clock, advance: (ms) => { at += ms }, projects, slates, audits, notices, pauseMails, fetched, routes, performed, aiCalls, state, sealer,
    createPod, ...pod,
    person: (userId) => ({ kind: 'person', userId }),
    agent: (userId, scopes = ['recipes:read', 'recipes:write', 'recipes:run']) => ({ kind: 'agent', userId, tokenId: `tok_${userId}`, scopes }),
  }
}
