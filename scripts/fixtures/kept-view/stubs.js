// What the page's hooks ask of Meteor and of the app's client, for kept-view.spec.mjs: a board's live record is what the
// spec last set (`set`), and nothing is sent anywhere.
import { useSyncExternalStore } from 'react'

const store = { records: new Map(), watchers: new Set(), changes: 0 }
export const set = (id, record) => { store.records.set(id, { _id: id, ...record }); store.changes += 1; for (const heard of [...store.watchers]) heard() }
const watch = (heard) => { store.watchers.add(heard); return () => store.watchers.delete(heard) }

export const useTracker = (read) => { useSyncExternalStore(watch, () => store.changes); return read() }
export const Tracker = { nonreactive: (read) => read(), autorun: () => ({ stop() {} }) }
export const Meteor = {
  isClient: true, settings: { public: {} }, startup() {}, status: () => ({ connected: true }),
  user: () => ({ _id: 'someone', profile: {} }), userId: () => 'someone',
  subscribe: () => ({ ready: () => true, stop() {} }), callAsync: async () => ({}),
}
export const CreativeStates = { findOne: (id) => store.records.get(id) }
// The slate's own record (which boards it lists): none has come, as on a slate whose list was not sent.
export const NativePresentationStates = { findOne: () => undefined }
export const recalledLearning = () => null
export const cheer = () => {}
export default () => {}
