// What the page's hooks and bars ask of Meteor, for board-away.spec.mjs: a board's live record is what page.jsx last set, and
// the three methods of a board's delete are answered by page.jsx (`answers`), by the rules the server saves by.
import { useSyncExternalStore } from 'react'

const store = { records: new Map(), watchers: new Set(), changes: 0 }
const told = () => { store.changes += 1; for (const heard of [...store.watchers]) heard() }
export const set = (id, record) => { if (record) store.records.set(id, { _id: id, ...record }); else store.records.delete(id); told() }
const watch = (heard) => { store.watchers.add(heard); return () => store.watchers.delete(heard) }
export const answers = {}

export const useTracker = (read) => { useSyncExternalStore(watch, () => store.changes); return read() }
export const Tracker = { nonreactive: (read) => read(), autorun: () => ({ stop() {} }) }
export const Meteor = {
  isClient: true, isServer: false, settings: { public: {} }, startup() {}, status: () => ({ connected: true }),
  user: () => ({ _id: 'someone', profile: {} }), userId: () => 'someone', call() {}, defer: (run) => setTimeout(run, 0),
  subscribe: () => ({ ready: () => true, stop() {} }), callAsync: async (method, ...args) => (answers[method] ? answers[method](...args) : {}),
}
globalThis.Meteor = Meteor
const none = { findOne: () => undefined, find: () => ({ fetch: () => [] }), findOneAsync: async () => undefined }
export const Mongo = { Collection: class { constructor() { Object.assign(this, none, { attachSchema() {}, allow() {}, deny() {} }) } } }
export const Random = { id: () => Math.random().toString(36).slice(2) }
export const Accounts = {}, OAuth = {}, ServiceConfiguration = {}, Match = {}, WebApp = {}
export const check = () => {}
export const fetch = window.fetch.bind(window)
export const EJSON = JSON
export const CreativeStates = { findOne: (id) => store.records.get(id) }
export const NativePresentationStates = { findOne: () => answers.state?.() }
export const recalledLearning = () => null
export const cheer = () => {}
export default () => {}
