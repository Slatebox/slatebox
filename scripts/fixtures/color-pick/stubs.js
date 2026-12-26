// What the bars ask of Meteor, for color-pick.spec.mjs: someone signed in, nothing sent anywhere.
import { useSyncExternalStore } from 'react'

export const useTracker = (read) => { useSyncExternalStore(() => () => {}, () => 0); return read() }
export const Tracker = { nonreactive: (read) => read(), autorun: () => ({ stop() {} }) }
const design = new URLSearchParams(window.location.search).get('design') !== '0'
export const Meteor = {
  isClient: true, isServer: false, settings: { public: { design: { on: design } } }, startup() {}, status: () => ({ connected: true }),
  user: () => ({ _id: 'someone', profile: {} }), userId: () => 'someone', call() {}, defer: (run) => setTimeout(run, 0),
  subscribe: () => ({ ready: () => true, stop() {} }), callAsync: async () => null,
}
globalThis.Meteor = Meteor
const none = { findOne: () => undefined, find: () => ({ fetch: () => [] }), findOneAsync: async () => undefined }
export const Mongo = { Collection: class { constructor() { Object.assign(this, none, { attachSchema() {}, allow() {}, deny() {} }) } } }
export const Random = { id: () => Math.random().toString(36).slice(2) }
export const Accounts = {}
export const OAuth = {}
export const ServiceConfiguration = {}
export const check = () => {}
export const Match = {}
export const fetch = window.fetch.bind(window)
export const EJSON = JSON
export const WebApp = {}
export default {}
