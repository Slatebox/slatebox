// The real methods behind an empty slate (canvasConversation.*, nativeCanvas.*), as Meteor runs them (scripts/meteor-stubs.mjs), in a
// process of their own for a page's test: a page's stand-ins and a server's cannot share one (first-drawing-page.test.mjs).
//   const server = await realServer(); server.call(connection, method, ...args); server.slate(); server.close(connection); server.end()
import { fork } from 'node:child_process'
import { fileURLToPath } from 'node:url'

export async function realServer() {
  const { NODE_TEST_CONTEXT: _test, ...env } = process.env
  const child = fork(fileURLToPath(import.meta.url), ['serve'], { env, stdio: ['ignore', 'ignore', 'inherit', 'ipc'] })
  const waiting = new Map()
  let n = 0
  const ask = (what) => new Promise((resolve, reject) => { waiting.set(n += 1, { resolve, reject }); child.send({ n, ...what }) })
  const ready = new Promise((resolve, reject) => {
    child.on('exit', (code) => reject(new Error(`the server ended (${code})`)))
    child.on('message', ({ n: id, ready: here, value, error }) => {
      if (here) { resolve(); return }
      const { resolve: give, reject: refuse } = waiting.get(id)
      waiting.delete(id)
      if (error) refuse(Object.assign(new Error(error.reason || error.message), error)); else give(value)
    })
  })
  await ready
  return {
    call: (connection, method, ...args) => ask({ connection, method, args }),
    slate: () => ask({ slate: true }),
    fresh: () => ask({ fresh: true }),
    close: (connection) => ask({ close: connection }),
    end: () => { child.removeAllListeners('exit'); child.disconnect() },
  }
}

if (process.argv[2] === 'serve' && process.send) {
  process.chdir(fileURLToPath(new URL('../web/app', import.meta.url)))
  const { meteor } = await import('./meteor-stubs.mjs')
  const quiet = () => {}
  meteor.mock('server/cloud-lock-meteor', { cloudOn: () => false, paymentsOn: () => false, requireCloudLicense() {} })
  meteor.mock('server/growth/meteor', { growthStep: quiet, growthSaved: quiet, growthAgentSlateMade: quiet, growthFormatMade: quiet, growthMade: quiet, courseReminderFinished: quiet, growthPrompt: quiet, growthPrompts: {}, foundUs: {}, growthHandOver: quiet, courseDraftReady: quiet, growthArrive: quiet, growthAgentDoor: quiet, promptThrottle: quiet, growthTopUp: quiet, growthPay: quiet, forgetGrowthOf: quiet, growth: {}, funnel: {} })
  await import('../web/app/server/main.js').catch(() => {})
  await import('../web/app/server/methods/canvas-conversation.js')
  await import('../web/app/server/methods/native-conversation.js')
  const { db, Meteor } = meteor, connections = new Map()
  globalThis.Meteor = Meteor
  const connection = (id) => {
    if (!connections.has(id)) { const leaves = []; connections.set(id, { id, leaves, clientAddress: '127.0.0.1', httpHeaders: {}, onClose: (fn) => leaves.push(fn) }) }
    return connections.get(id)
  }
  const does = {
    async fresh() {
      meteor.resetDb()
      meteor.methods.set('workshops.account', async () => ({ canGenerate: false }))
      await db.users.insertOne({ _id: 'ada', isAnonymous: false, profile: { firstName: 'Ada' }, emails: [{ address: 'ada@example.com', verified: true }] })
      await db.slates.insertOne({ _id: 'd1', shareId: 'share1', userId: 'ada', orgId: null, revision: 0, nodes: [], options: { name: 'Untitled slate', isPrivate: true } })
    },
    slate: () => db.slates.findOne({ _id: 'd1' }),
    close: ({ close }) => { connection(close).leaves.splice(0).forEach((fn) => fn()) },
    call: ({ connection: id, method, args }) => meteor.call(method, { userId: 'ada', connection: connection(id) }, ...args),
  }
  process.on('disconnect', () => process.exit(0))
  process.on('message', async (message) => {
    const { n } = message, what = ['fresh', 'slate', 'close'].find((key) => key in message) ?? 'call'
    try { process.send({ n, value: await does[what](message) }) } catch (error) { process.send({ n, error: { error: error?.error, reason: error?.reason, message: String(error?.message) } }) }
  })
  process.send({ ready: true })
}
