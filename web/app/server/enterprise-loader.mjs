// The one door between the MIT app and the code in the repository's enterprise/ directory
// (enterprise/LICENSE). Runs without Meteor and is tested that way
// (scripts/enterprise-carveout.test.mjs); server/enterprise.js is its Meteor side.
//
// Enterprise code (integrations: free everywhere, owner 2026-11-26) runs on every self-hosted
// install, with no key, and on Slatebox Cloud once Cloud's own key proves it is Cloud
// (server/enterprise-license.mjs). A build that carries no enterprise code (or a stub) still runs,
// without integrations. Where it runs the module's register(api, context) is called once, at server
// start, and may only add to the app through the api below:
//   api.addActions([definition, ...])  actions for the one registry (server/actions/registry.mjs),
//                                      so each is a Meteor method, an /api/v1 route, an exec call
//                                      and an MCP tool with the same permission checks
//   api.addMethods({ name: fn })       plain Meteor methods (prefer actions)
//   api.addRoute({ method, path, handler })  an Express route on the app (OAuth callbacks)
//   api.onStartup(fn)                  run inside Meteor.startup
//   api.audit(entry, options)          an entry in the activity log (server/audit/recorder.mjs),
//                                      for what happens outside an action (its actions are
//                                      recorded by the registry)
//   api.onProjectDeleted(fn)           fn(projectId) after a drive is deleted (its slates have gone
//                                      back to their owners or been deleted by then)
//   api.onProjectAccessLost(fn)        fn({ projectId, userId, orgId }) after someone loses their
//                                      role in a drive (unshared, lowered, left the team, deleted)
//   api.addSocket({ path, createSession, sessionDeps, perPod, perPerson, openElsewhere })
//                                      a WebSocket door of its own on the app's HTTP server, under
//                                      /live/ only (Slatebox Live's listen-only socket): the voice
//                                      relay (server/voice/relay.mjs) with its origin check, waiting
//                                      limits and drain, built by server/enterprise.js (mountSockets)
// and reads projects (drives of slates) through context.projects (server/projects/api.mjs).
// On Slatebox Cloud every action, method and route is checked again when it is called, so a Cloud
// key that ends while the server runs locks them then, not at the next restart (a self-hosted
// install has no key to end). context.isUnlocked() lets enterprise code check the same for what the
// api does not carry (its publication and its background sweep).
import { agentInviteKilled, editionOf } from '../imports/api/common/edition.mjs'
import { enterpriseAccess, LICENSE_WORDS } from './enterprise-license.mjs'
import { problem } from './actions/errors.mjs'
import { audit } from './audit/recorder.mjs'
import { projectsHost } from './projects/host.mjs'

const ROUTE_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']
// Enterprise sockets live under one prefix, so none can take the voice relay's /voice/ws, DDP's
// /websocket and /sockjs, or any path the MIT app answers.
export const SOCKET_PREFIX = '/live/'
const SOCKET_PATH = /^\/live\/[a-z0-9][a-z0-9/-]{0,62}$/

export function createEnterpriseHost({ projectHooks = { deleted: [], accessLost: [] } } = {}) {
  const actions = []
  const methods = {}
  const routes = []
  const startups = []
  const sockets = []
  const api = Object.freeze({
    addActions(definitions) {
      if (!Array.isArray(definitions)) throw new Error('enterprise: addActions takes a list of action definitions')
      actions.push(...definitions)
    },
    addMethods(map) {
      for (const [name, fn] of Object.entries(map || {})) {
        if (typeof fn !== 'function') throw new Error(`enterprise: method ${name} needs a function`)
        if (Object.hasOwn(methods, name)) throw new Error(`enterprise: method ${name} is registered twice`)
        methods[name] = fn
      }
    },
    addRoute({ method, path, handler } = {}) {
      if (!ROUTE_METHODS.includes(method)) throw new Error(`enterprise: route method ${method} is not supported`)
      if (typeof path !== 'string' || !path.startsWith('/')) throw new Error('enterprise: route path must start with /')
      if (typeof handler !== 'function') throw new Error(`enterprise: route ${method} ${path} needs a handler`)
      routes.push({ method, path, handler })
    },
    onStartup(fn) {
      if (typeof fn !== 'function') throw new Error('enterprise: onStartup takes a function')
      startups.push(fn)
    },
    audit: (entry, options) => audit.record(entry, options),
    onProjectDeleted(fn) {
      if (typeof fn !== 'function') throw new Error('enterprise: onProjectDeleted takes a function')
      projectHooks.deleted.push(fn)
    },
    onProjectAccessLost(fn) {
      if (typeof fn !== 'function') throw new Error('enterprise: onProjectAccessLost takes a function')
      projectHooks.accessLost.push(fn)
    },
    addSocket({ path, createSession, sessionDeps = {}, perPod, perPerson, openElsewhere } = {}) {
      if (typeof path !== 'string' || !path.startsWith(SOCKET_PREFIX) || !SOCKET_PATH.test(path)) throw new Error(`enterprise: a socket's path is under ${SOCKET_PREFIX} (lowercase letters, digits, dashes and slashes)`)
      if (sockets.some((socket) => socket.path === path)) throw new Error(`enterprise: socket ${path} is registered twice`)
      if (typeof createSession !== 'function') throw new Error(`enterprise: socket ${path} needs createSession`)
      if (!sessionDeps || typeof sessionDeps !== 'object') throw new Error(`enterprise: socket ${path} takes sessionDeps as an object`)
      for (const [name, fn] of Object.entries({ perPod, perPerson, openElsewhere })) {
        if (fn !== undefined && typeof fn !== 'function') throw new Error(`enterprise: socket ${path} takes ${name} as a function`)
      }
      sockets.push(Object.freeze({ path, createSession, sessionDeps, perPod, perPerson, openElsewhere }))
    },
  })
  const isEmpty = () => !actions.length && !Object.keys(methods).length && !routes.length && !startups.length && !sockets.length
  return { actions, methods, routes, startups, sockets, api, isEmpty }
}

// What a socket's session factory answers when Cloud's key ended while the server ran: the socket is
// closed with a plain reason, and the relay counts it as done at once.
function lockedSession({ client }, reason) {
  try {
    client?.close?.(1008, (LICENSE_WORDS[reason] || LICENSE_WORDS.cloud_no_key).slice(0, 120))
  } catch { /* already gone */ }
  return { id: null, done: Promise.resolve(), admitted: () => false, state: () => 'closed', userId: () => null, moving: async () => {} }
}

/**
 * Builds one relay per enterprise socket on the app's HTTP server (server/enterprise.js, at startup).
 * createRelay: server/voice/relay.mjs createVoiceRelay; onTerminate: server/shutdown.mjs's, so a
 * rollout's SIGTERM drains each one (every open session is handed on) before the process exits.
 * → the relays, by path
 */
export function mountSockets({ host = enterpriseHost, server, origins, createRelay, onTerminate, log = console }) {
  if (typeof createRelay !== 'function') throw new Error('enterprise: mountSockets needs createRelay')
  const relays = {}
  for (const socket of host.sockets) {
    const relay = createRelay({
      server, origins, path: socket.path, createSession: socket.createSession, sessionDeps: socket.sessionDeps, log,
      ...(socket.perPod && { perPod: socket.perPod }), ...(socket.perPerson && { perPerson: socket.perPerson }), ...(socket.openElsewhere && { openElsewhere: socket.openElsewhere }),
    })
    relays[socket.path] = relay
    onTerminate?.(() => relay.drain())
  }
  return relays
}

// The server's one host. server/enterprise.js fills it; server/actions/mount.js adds its actions
// to the app registry. Both run at import time, enterprise.js first (server/main.js).
export const enterpriseHost = createEnterpriseHost({ projectHooks: projectsHost.hooks })

// Whether `error` says the enterprise code itself is not in this build: the module that could not be
// found is the enterprise entry ('/enterprise/server'). Any other missing module is a broken build, not
// an MIT-only one: it was found while the enterprise code was loading, so some of the app's own modules
// had started and stopped half-way (the actions it imports among them), and a server that went on would
// later read those half-made modules (under Rspack: "Cannot access … before initialization" at
// server/actions/index.mjs, 2026-12-05). That one is thrown, so the boot stops at its real cause.
export const ENTERPRISE_ENTRY = '/enterprise/server'
const missingName = (error) => /Cannot find module ['"]([^'"]+)['"]/.exec(String(error?.message || ''))?.[1] ?? null
export const isMissingModule = (error, entry = ENTERPRISE_ENTRY) => {
  if (error?.code !== 'MODULE_NOT_FOUND' && !/Cannot find module/.test(String(error?.message || ''))) return false
  const name = missingName(error)?.replace(/\/index(\.[cm]?js)?$/, '').replace(/\.[cm]?js$/, '')
  // the entry itself, at any root ('/enterprise/server', './enterprise/server', '/built_app/…/enterprise/server'),
  // never a package whose name only ends the same way ('foo-enterprise/server')
  const bare = entry.replace(/^\//, '')
  return name != null && (name === bare || name.endsWith(`/${bare}`))
}

// What a call to locked enterprise code answers (Cloud's key ended while the server ran).
export class EnterpriseLocked extends Error {
  constructor(reason) {
    super(LICENSE_WORDS[reason] || LICENSE_WORDS.cloud_no_key)
    this.status = 403
    this.code = 'enterprise_locked'
    this.error = 'enterprise_locked'
    this.reason = this.message
  }
}

// students: { refusal, find } (server/classroom/outside-apps-meteor.js) with what the module says of its actions
// ({ STUDENTS_MAY, BRINGS_IN, DOORS, placeOfCall }: enterprise/server/student-apps.mjs). An action not named there is refused to a
// student account, whoever calls it (a page, the chat, the API, an agent), before it does anything.
function studentGate(students) {
  if (!students) return async () => {}
  const { refusal, find, STUDENTS_MAY, BRINGS_IN, placeOfCall } = students
  const may = new Set(STUDENTS_MAY)
  const bringsIn = new Set(BRINGS_IN)
  return async (id, userId, input = null) => {
    if (!userId || may.has(id)) return
    const words = await refusal({ userId, where: input && !bringsIn.has(id) ? () => placeOfCall(id, input, find) : null })
    if (words) throw problem(403, 'classroom_blocked', words)
  }
}

// The api enterprise code registers through, with every entry point checked against `current()`
// (the key as it stands when the call comes).
function guardedApi(api, current, students = null) {
  const askStudents = studentGate(students)
  // A route or a socket is asked by nobody here (who comes by it only it can tell), so it has to say what it does about a
  // student account: that it asks, and where, or why none comes there. One that says nothing is not registered.
  const answered = new Set(students?.DOORS || [])
  const mustAnswer = (door) => {
    if (students && !answered.has(door)) throw new Error(`enterprise: ${door} does not say how it treats a student account (DOORS_ASK or DOORS_WITHOUT_STUDENTS, enterprise/server/student-apps.mjs)`)
  }
  const check = () => {
    const now = current()
    if (!now.unlocked) throw new EnterpriseLocked(now.reason)
  }
  const guard = (fn) =>
    function guarded(...args) {
      check()
      return fn.apply(this, args)
    }
  return Object.freeze({
    addActions(definitions) {
      if (!Array.isArray(definitions)) return api.addActions(definitions)
      return api.addActions(definitions.map((definition) => (typeof definition?.handler === 'function' ? {
        ...definition,
        // asked before a change is held for a person's agreement (exec), and again as it is made
        ...(students && {
          async precheck(principal, input, ...rest) {
            await askStudents(definition.id, principal?.userId, input)
            return definition.precheck ? definition.precheck(principal, input, ...rest) : null
          },
        }),
        handler: guard(async (principal, input, ...rest) => {
          await askStudents(definition.id, principal?.userId, input)
          return definition.handler(principal, input, ...rest)
        }),
      } : definition)))
    },
    addMethods(map) {
      return api.addMethods(Object.fromEntries(Object.entries(map || {}).map(([name, fn]) => [name, typeof fn === 'function' ? guard(students ? async function method(...args) {
        await askStudents(name, this?.userId)
        return fn.apply(this, args)
      } : fn) : fn])))
    },
    addRoute(route = {}) {
      mustAnswer(`${route.method} ${route.path}`)
      if (typeof route.handler !== 'function') return api.addRoute(route)
      return api.addRoute({
        ...route,
        handler(req, res, next) {
          const now = current()
          if (!now.unlocked) {
            res.statusCode = 403
            res.setHeader?.('Content-Type', 'application/json')
            return res.end(JSON.stringify({ error: 'enterprise_locked', message: LICENSE_WORDS[now.reason] || LICENSE_WORDS.cloud_no_key }))
          }
          return route.handler(req, res, next)
        },
      })
    },
    onStartup: (fn) => api.onStartup(fn),
    audit: guard((entry, options) => api.audit(entry, options)),
    // A hook does nothing while Cloud's key has ended (it never fails the delete that fires it).
    onProjectDeleted: (fn) => api.onProjectDeleted((...args) => (current().unlocked ? fn(...args) : undefined)),
    onProjectAccessLost: (fn) => api.onProjectAccessLost((...args) => (current().unlocked ? fn(...args) : undefined)),
    // each connection is checked when it comes: a socket opened after Cloud's key ended is closed at once
    addSocket(socket = {}) {
      mustAnswer(`SOCKET ${socket.path}`)
      return api.addSocket(typeof socket.createSession !== 'function' ? socket : {
        ...socket,
        createSession(deps) {
          const now = current()
          return now.unlocked ? socket.createSession(deps) : lockedSession(deps, now.reason)
        },
      })
    },
  })
}

/**
 * Loads and registers the enterprise module where it may run.
 * @param {object} options
 * @param {object} options.settings  Meteor.settings
 * @param {() => object} options.load  returns the enterprise server module (a synchronous require)
 * @param {ReturnType<typeof createEnterpriseHost>} [options.host]
 * @param {(text: string) => void} [options.log]
 * @param {object} [options.projects]  what enterprise code reads of projects (context.projects;
 *   server/projects/api.mjs), bound to the core at start
 * @param {(now?: number) => ReturnType<typeof enterpriseAccess>} [options.access]
 *   whether enterprise code is unlocked now (server/enterprise-license.mjs; the install's own
 *   settings, environment and Slatebox LLC's keys by default)
 * @param {{ refusal: Function, find: Function }} [options.students]  the rule that keeps student accounts from outside apps
 *   (server/classroom/outside-apps-meteor.js); the module's own lists come with it (its studentApps)
 * @returns {{ edition: 'cloud'|'self-host', loaded: boolean, reason?: string, name?: string,
 *             access: ReturnType<typeof enterpriseAccess>, features: string[] }}
 */
export function loadEnterprise({ settings, load, host = enterpriseHost, log = () => {}, access = (now) => enterpriseAccess({ settings, env: process.env, now }), projects = projectsHost.api, students = null }) {
  const edition = editionOf(settings)
  const first = access()
  if (!first.unlocked) return { edition, loaded: false, reason: 'locked', access: first, features: [] }
  let mod
  try {
    mod = load()
  } catch (error) {
    if (!isMissingModule(error)) {
      if (/Cannot find module/.test(String(error?.message || ''))) log(`the enterprise code is in this build but cannot load: ${missingName(error) ?? 'a module'} is missing`)
      throw error
    }
    log('this build carries no enterprise code (scripts/enterprise-stage.mjs): integrations are off')
    return { edition, loaded: false, reason: 'missing', access: first, features: [] }
  }
  if (typeof mod?.register !== 'function') {
    log('this build carries a stub in place of the enterprise code: integrations are off')
    return { edition, loaded: false, reason: 'stub', access: first, features: [] }
  }
  // Invited agents are on wherever enterprise code runs; settings.connectors.off is the kill switch.
  const features = agentInviteKilled(settings) ? [] : ['agents.invite']
  // The key is read again at most once an hour while the server runs.
  let checked = { at: Date.now(), state: first }
  const current = () => {
    if (Date.now() - checked.at > 3_600_000) checked = { at: Date.now(), state: access() }
    return checked.state
  }
  if (students && !mod.studentApps) throw new Error('enterprise: the module says nothing of student accounts (studentApps)')
  const api = guardedApi(host.api, current, students && { ...students, ...mod.studentApps })
  const isUnlocked = () => current().unlocked === true
  mod.register(api, { edition, settings, unlocked: true, via: first.via, features, agentInvite: features.includes('agents.invite'), isUnlocked, projects, ...(students && { appsRefusal: students.refusal }) })
  return { edition, loaded: true, name: mod.manifest?.name || 'enterprise', access: first, features }
}
