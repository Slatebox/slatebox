// Connections this server opened and closed, and the browsers' reports of each disconnect, one
// [connections] line per 5-minute window (server/metrics/connection-metrics.mjs has the shape). Always on:
// only counts and durations are kept, never a user, an address or a slate. The window being counted when
// the server stops is written as it stops, so a rollout's closes are in the log too.
import { Meteor } from 'meteor/meteor'
import { DDPRateLimiter } from 'meteor/ddp-rate-limiter'
import CONSTANTS from '../../imports/api/common/constants'
import { privacySignalFromHeaders } from '../../imports/api/common/privacy-signal.mjs'
import { createConnectionMetrics, WINDOW_MS } from './connection-metrics.mjs'
import { createPageErrors } from './page-errors.mjs'
import { growthBroke } from '../growth/meteor'
import { isStopping, onTerminate, ROLLOUT } from '../shutdown.mjs'

const metrics = createConnectionMetrics({ isMethod: (name) => Object.hasOwn(Meteor.server.method_handlers, name) })
const pageErrors = createPageErrors()

Meteor.onConnection((connection) => {
  metrics.opened()
  connection.onClose(() => metrics.closed(isStopping()))
})

Meteor.methods({
  // A browser, once connected again: how its disconnect went (imports/api/client/connectionWatch.js).
  // Guests and people signed in alike; nothing about who is kept. Or { start }: a slate's opening that stalled, which
  // step and what was unanswered (imports/api/client/startWait.js). Or { broke }: a page that broke, and in which file
  // (imports/api/client/page-errors.js), nothing with Do Not Track on. Or { landing }: a saved drawing the page had to fetch
  // itself (imports/api/client/standsHere.mjs, drawStored.mjs), in numbers.
  async [CONSTANTS.methods.connection.report](report) {
    if (report?.broke) {
      if (!privacySignalFromHeaders(this.connection?.httpHeaders)) pageErrors.report(report.broke, this.connection)
    } else metrics.report(report)
    // and by the day for this server's administrators: which sort, never where (own-counts.mjs)
    if (report?.broke) growthBroke({ userId: this.userId, broke: report.broke, headers: this.connection?.httpHeaders })
    return null
  },
})
DDPRateLimiter.addRule({ type: 'method', name: CONSTANTS.methods.connection.report, connectionId: () => true }, 6, 60000)

const flush = () => { metrics.flush(); pageErrors.flush() }
Meteor.setInterval(flush, WINDOW_MS) // per-pod: flushes this server's own connection counts
// After the connections are closed (shutdown.mjs: hold, then spread), before the process exits.
onTerminate(() => new Promise((resolve) => {
  setTimeout(() => { flush(); resolve() }, Meteor.isProduction ? ROLLOUT.holdMs + ROLLOUT.spreadMs + 200 : 0)
}))
