// What a project's page asks of Meteor, for project-phone.spec.mjs: the server's answers come from `window.world` (set by
// the spec), in the public API's own words, and what the page asks for is kept in `window.asked`.
import { useEffect, useState } from 'react'

const world = window.world
const asked = (window.asked = [])
const driveAnswer = () => ({
  projectId: 'drive', driveId: 'drive', kind: 'drive', parentId: null, depth: 0, name: world.name, description: world.description || '', role: world.role,
  slateCount: world.slates.filter((s) => s.projectId === 'drive').length, totalCount: world.slates.length, course: world.course || null,
  driveFolders: world.folders.map((f) => ({ ...f, driveId: 'drive', kind: 'folder' })), view: world.view || null, ownerName: 'Sam Ortiz',
})
// world.linkKey: this person has only the project's link. As the server has it (project-role.mjs), its key, sent with each
// question, is all that gives them a role; without it, or once the link is changed, the project is not there for them.
const mayOpen = (input) => !world.linkKey || input?.linkKey === world.linkKey
const answers = {
  'projects.get': (input) => {
    const { projectId } = input
    if (!mayOpen(input)) throw new MeteorError('not_found', 'Project not found or unavailable.')
    if (projectId === 'drive') return driveAnswer()
    const folder = world.folders.find((f) => f.projectId === projectId)
    return { ...folder, driveId: 'drive', kind: 'folder', role: world.role, slateCount: world.slates.filter((s) => s.projectId === projectId).length }
  },
  'projects.view.set': (input) => { world.view = { ...world.view, ...input }; return {} },
  'projects.create': ({ name, parentId }) => { const made = { projectId: `made${world.folders.length}`, parentId, name, depth: 1, slateCount: 0, totalCount: 0 }; world.folders.push(made); return { ...made, driveId: 'drive', kind: 'folder' } },
  'projects.organize.moveSlates': ({ moves }) => ({ projectId: 'drive', moved: moves.length, slates: moves.map((m) => { const s = world.slates.find((x) => x.shareId === m.shareId); const from = s.projectId; s.projectId = m.projectId; return { ...m, from, moved: true } }) }),
}
class MeteorError extends Error { constructor(error, reason) { super(reason); this.error = error; this.reason = reason } }
const me = { _id: 'me', isAnonymous: world.guest === true, profile: { firstName: 'Sam', lastName: 'Ortiz', projectsDragLearned: world.learned }, emails: [{ address: 'sam@example.invalid', verified: true }] }
export const Meteor = {
  isClient: true, isServer: false, isProduction: true, isDevelopment: false, isCordova: false, settings: { public: {} }, release: '',
  Error: MeteorError, users: { findOne: () => me, updateAsync: async () => { me.profile.projectsDragLearned = true }, find: () => ({ fetch: () => [me] }) },
  userId: () => 'me', user: () => me, startup() {}, status: () => ({ connected: true, status: 'connected' }), absoluteUrl: (path = '') => `/${path}`,
  subscribe: () => ({ ready: () => true, stop() {} }), defer: (run) => setTimeout(run, 0),
  callAsync: async (method, input) => { asked.push([method, input]); return structuredClone(answers[method]?.(input) ?? {}) },
  call(method, input, done) {
    asked.push([method, input])
    if (method !== 'slates.open') { done?.(null, {}); return }
    const inside = (id) => id === input.projectId || (input.nested && (input.projectId === 'drive' || under(id, input.projectId)))
    const all = !mayOpen(input) ? [] : world.slates.filter((s) => inside(s.projectId) && (!input.filterString || s.options.name.toLowerCase().includes(input.filterString.toLowerCase())))
    setTimeout(() => done(null, { slates: structuredClone(all.slice(input.skip, input.skip + input.limit)), counts: { total: all.length } }), 5)
  },
}
function under(id, above) { let at = world.folders.find((f) => f.projectId === id); while (at) { if (at.parentId === above) return true; at = world.folders.find((f) => f.projectId === at.parentId) } return false }
const nothing = { find: () => ({ fetch: () => [], count: () => 0, countAsync: async () => 0, fetchAsync: async () => [], observeChanges: () => ({ stop() {} }) }), findOne: () => undefined, findOneAsync: async () => undefined, allow() {}, deny() {}, insertAsync: async () => 'x', updateAsync: async () => 1, removeAsync: async () => 1, attachSchema() {} }
export const Mongo = { Collection: function Collection() { return nothing } }
export const Random = { id: () => Math.random().toString(36).slice(2, 19), secret: () => 'x', fraction: Math.random, choice: (list) => list[0] }
export const Tracker = { autorun: (run) => { run({ stop() {} }); return { stop() {} } }, nonreactive: (run) => run(), flush() {}, Dependency: class { depend() {} changed() {} } }
export const useTracker = (read, deps) => { const [, again] = useState(0); useEffect(() => { again((n) => n + 1) }, deps || []); return read() }
export const useSubscribe = () => () => false
export const Accounts = { onLogin: () => ({ stop() {} }), onLogout: () => ({ stop() {} }), userId: () => 'me', _storedLoginToken: () => null }
export const Session = { get() {}, set() {} }
export const ReactiveVar = class { constructor(value) { this.value = value } get() { return this.value } set(value) { this.value = value } }
export const EJSON = { clone: structuredClone, stringify: JSON.stringify, parse: JSON.parse }
export const check = () => {}
export const Match = { Maybe: (x) => x, Optional: (x) => x, OneOf: (...x) => x, Where: (x) => x, Any: null, Integer: Number }
export const WebApp = {}
export const fetch = window.fetch.bind(window)
export const i18n = { __: (key) => key, getTranslation: (key) => key, createTranslator: () => (key) => key, getLocale: () => 'en-US', setLocale: async () => {}, onChangeLocale() {}, offChangeLocale() {} }
export default {}
