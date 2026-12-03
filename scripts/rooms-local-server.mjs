// A local Join by phone server for load runs (~/Projects/sbload sse-seats) and the integration tests: the phones'
// routes (/j/api, server/rooms/http.mjs), the phone page (/j, server/rooms/phone-page.mjs) and the host actions (/api/v1/rooms..., the action registry), on a real
// MongoDB (scripts/rooms-mongo.mjs), with the switch on. No Meteor, no accounts: one token (printed) is the host's
// agent and may present the slate "load". One process is one pod; run two on one database for two pods.
//
//   node scripts/rooms-local-server.mjs [--port 7311] [--pods 1]
// Prints one JSON line: { base, bases, token, shareId }.
import express from 'express'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { mountHttp } from '../web/app/server/actions/http.mjs'
import { createRooms } from '../web/app/server/rooms/core.mjs'
import { createRoomFeeds, pollWatch } from '../web/app/server/rooms/feed.mjs'
import { createRoomsRouter, ROOMS_PATH } from '../web/app/server/rooms/http.mjs'
import { readFileSync } from 'node:fs'
import { mountPhonePage, phoneScript, PHONE_SCRIPT_FILES } from '../web/app/server/rooms/phone-page.mjs'
import { openDatabase, roomCollectionsOf } from './rooms-mongo.mjs'

export const LOCAL_TOKEN = 'sbx_local_rooms_host'
export const LOCAL_SHARE_ID = 'load'
const HOST = 'local-host'

/** The phone page's script as the server serves it, from web/app/private (what Meteor reads as Assets). */
export const localPhoneScript = () =>
  phoneScript(...PHONE_SCRIPT_FILES.map((file) => readFileSync(new URL(`../web/app/private/${file}`, import.meta.url), 'utf8')))

/** One pod on a database: { base, close() }. */
export async function startPod(db, { port = 0, timing, feedTiming, limits } = {}) {
  const collections = roomCollectionsOf(db)
  let base = ''
  const rooms = createRooms({ collections, serverKey: 'local-rooms-key', origin: () => base, ...(limits && { limits }) })
  await rooms.ensureIndexes()
  const feeds = createRoomFeeds({
    store: rooms,
    // A pod without Meteor's observers reads the room's rev every 100 ms.
    watch: pollWatch(async (roomId) => (await collections.rooms.findOne({ _id: roomId }, { projection: { rev: 1 } }))?.rev ?? null, { intervalMs: 100 }),
    ...(feedTiming && { timing: feedTiming }),
  })
  const slate = { _id: 'load-slate', shareId: LOCAL_SHARE_ID, orgId: null, nodes: [] }
  const registry = createAppRegistry({
    rooms: true,
    deps: {
      rooms,
      roomFeeds: feeds,
      async authorizeTokenForSlate(token, shareId) {
        if (shareId !== LOCAL_SHARE_ID) return { slate: null, authorized: false }
        return { slate, authorized: token.userId === HOST, access: { canEdit: true, role: 'EDIT' } }
      },
    },
  })
  const app = express()
  app.use(ROOMS_PATH, createRoomsRouter({ store: rooms, feeds, on: () => true, ...(timing && { timing }) }))
  mountPhonePage(app, { on: () => true, script: localPhoneScript })
  mountHttp(app, registry, {
    express,
    authenticate: async (req) =>
      req.get('authorization') === `Bearer ${LOCAL_TOKEN}`
        ? { kind: 'agent', userId: HOST, tokenId: 'local-token', tokenName: 'local', scopes: ['slates:read', 'slates:write'] }
        : null,
  })
  const server = app.listen(port, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  base = `http://127.0.0.1:${server.address().port}`
  return {
    base,
    rooms,
    feeds,
    close: () =>
      new Promise((resolve) => {
        feeds.stop()
        server.closeAllConnections?.()
        server.close(resolve)
      }),
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const arg = (name, fallback) => {
    const i = process.argv.indexOf(`--${name}`)
    return i > 0 ? process.argv[i + 1] : fallback
  }
  const { db, close } = await openDatabase('slatebox_rooms_local_')
  const port = Number(arg('port', 7311))
  const pods = []
  for (let i = 0; i < Number(arg('pods', 1)); i += 1) pods.push(await startPod(db, { port: port ? port + i : 0 }))
  console.log(JSON.stringify({ base: pods[0].base, bases: pods.map((p) => p.base), token: LOCAL_TOKEN, shareId: LOCAL_SHARE_ID }))
  const stop = async () => {
    for (const pod of pods) await pod.close()
    await close()
    process.exit(0)
  }
  process.on('SIGINT', stop)
  process.on('SIGTERM', stop)
}
