// This page's connection where WebSockets do not get through (imports/api/common/socket-fallback.mjs). Fetched beside the
// first attempt, well before it runs out of time (10 s); at once where this tab already knows that they do not.
import { Meteor } from 'meteor/meteor'

const WAIT_MS = 3000
let storage = null
let known = null
try { storage = window.sessionStorage; known = storage.getItem('sb.plainRequests') } catch { /* no storage: this page only */ }
const bring = () => import('../common/socket-fallback.mjs').then(({ plainWhenDropped }) => plainWhenDropped(Meteor.connection?._stream, { storage, onLine: () => window.navigator.onLine }), // eslint-disable-line no-underscore-dangle
  () => { setTimeout(bring, WAIT_MS) })
if (Meteor.isClient) setTimeout(bring, known ? 0 : WAIT_MS)
