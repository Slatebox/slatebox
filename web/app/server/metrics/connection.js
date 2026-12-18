// Connections this server opened and closed, and the browsers' reports of each disconnect, one
// [connections] line per 5-minute window (server/metrics/connection-metrics.mjs has the shape). Always on:
// only counts and durations are kept, never a user, an address or a slate. The window being counted when
// the server stops is written as it stops, so a rollout's closes are in the log too.
import { Meteor } from 'meteor/meteor'
import { DDPRateLimiter } from 'meteor/ddp-rate-limiter'
import CONSTANTS from '../../imports/api/common/constants'
import { createConnectionMetrics, WINDOW_MS } from './connection-metrics.mjs'
import { isStopping, onTerminate, ROLLOUT } from '../shutdown.mjs'

const metrics = createConnectionMetrics({ isMethod: (name) => Object.hasOwn(Meteor.server.method_handlers, name) })

Meteor.onConnection((connection) => {
  metrics.opened()
  connection.onClose(() => metrics.closed(isStopping()))
})

Meteor.methods({
  // A browser, once connected again: how its disconnect went (imports/api/client/connectionWatch.js).
  // Guests and people signed in alike; nothing about who is kept. Or { start }: a slate's opening that stalled, which
  // step and what was unanswered (imports/api/client/startWait.js).
  async [CONSTANTS.methods.connection.report](report) {
    metrics.report(report)
    return null
  },
})
DDPRateLimiter.addRule({ type: 'method', name: CONSTANTS.methods.connection.report, connectionId: () => true }, 6, 60000)

Meteor.setInterval(() => metrics.flush(), WINDOW_MS) // per-pod: flushes this server's own connection counts
// After the connections are closed (shutdown.mjs: hold, then spread), before the process exits.
onTerminate(() => new Promise((resolve) => {
  setTimeout(() => { metrics.flush(); resolve() }, Meteor.isProduction ? ROLLOUT.holdMs + ROLLOUT.spreadMs + 200 : 0)
}))
