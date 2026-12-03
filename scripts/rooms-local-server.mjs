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
import { randomBytes } from 'node:crypto'
import { problem } from '../web/app/server/actions/errors.mjs'
import { mountPhonePage, phoneScript, PHONE_SCRIPT_FILES } from '../web/app/server/rooms/phone-page.mjs'
import { openDatabase, roomCollectionsOf } from './rooms-mongo.mjs'

export const LOCAL_TOKEN = 'sbx_local_rooms_host'
export const LOCAL_SHARE_ID = 'load'
const HOST = 'local-host'
/** The scopes the load test's host token needs (scripts/load/join-by-phone.mjs TOKEN_SCOPES). */
export const LOCAL_TOKEN_SCOPES = Object.freeze(['slates:read', 'slates:write'])

/**
 * Cloud's hold on an API token's destructive save (server/exec/gate.mjs directCall), for the one destructive call the
 * load test makes (rooms.end): 409 confirmation_required with a confirmation id, then the same call again with
 * Slatebox-Confirm. A person's calls and every other action go straight through, as on Cloud.
 */
function holdingEnds(registry) {
  const held = new Map() // confirmation id -> the call it was given for
  return {
    ...registry,
    async run(principal, id, input, options = {}) {
      const { confirm, ...rest } = options
      if (id === 'rooms.end' && principal?.kind === 'agent') {
        const call = JSON.stringify([id, input])
        if (confirm === undefined) {
          const confirmationId = 'cf_' + randomBytes(18).toString('base64url').replace(/[^A-Za-z0-9]/g, 'x').slice(0, 24)
          held.set(confirmationId, call)
          throw problem(409, 'confirmation_required', 'This change needs the person to agree first.', { details: { confirmationId, reasons: ['removes'] } })
        }
        if (held.get(confirm) !== call) throw problem(409, 'confirmation_invalid', 'That confirmation is used, or for a different change.')
        held.delete(confirm)
      } else if (confirm !== undefined) {
        throw problem(400, 'invalid_request', 'Send Slatebox-Confirm only to save a change an agent was asked to confirm.')
      }
      return registry.run(principal, id, input, rest)
    },
  }
}

/** The phone page's script as the server serves it, from web/app/private (what Meteor reads as Assets). */
export const localPhoneScript = () =>
  phoneScript(...PHONE_SCRIPT_FILES.map((file) => readFileSync(new URL(`../web/app/private/${file}`, import.meta.url), 'utf8')))

/** One pod on a database: { base, close() }. */
// scopes: the host token's (LOCAL_TOKEN_SCOPES by default; fewer to test a token that lacks one).
// holdEnds: hold the token's rooms.end for a confirmation, as Cloud does (holdingEnds).
export async function startPod(db, { port = 0, timing, feedTiming, limits, scopes = LOCAL_TOKEN_SCOPES, holdEnds = false } = {}) {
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
  const appRegistry = createAppRegistry({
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
  const registry = holdEnds ? holdingEnds(appRegistry) : appRegistry
  const app = express()
  app.use(ROOMS_PATH, createRoomsRouter({ store: rooms, feeds, on: () => true, ...(timing && { timing }) }))
  mountPhonePage(app, { on: () => true, script: localPhoneScript })
  mountHttp(app, registry, {
    express,
    authenticate: async (req) =>
      req.get('authorization') === `Bearer ${LOCAL_TOKEN}`
        ? { kind: 'agent', userId: HOST, tokenId: 'local-token', tokenName: 'local', scopes: [...scopes] }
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
