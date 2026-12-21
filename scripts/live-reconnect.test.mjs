// The live connection goes on past its token's end (web/app/imports/api/client/liveReconnect.js), with the y-websocket the
// app ships and a server that closes as the relay does.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { staysLive } from '../web/app/imports/api/client/liveReconnect.js'

const app = createRequire(new URL('../web/app/package.json', import.meta.url))
const load = (name) => import(pathToFileURL(app.resolve(name)))
const { WebsocketProvider } = await load('y-websocket')
const Y = await load('yjs')
const { WebSocketServer, WebSocket } = await load('ws').then((ws) => ({ WebSocketServer: ws.WebSocketServer ?? ws.default.WebSocketServer, WebSocket: ws.WebSocket ?? ws.default.WebSocket }))

async function page(t) {
  const server = new WebSocketServer({ port: 0, host: '127.0.0.1' })
  await new Promise((resolve) => server.once('listening', resolve))
  const opened = []
  server.on('connection', (socket, request) => opened.push({ socket, token: new URL(request.url, 'http://relay.invalid').searchParams.get('token') }))
  const provider = new WebsocketProvider(`ws://127.0.0.1:${server.address().port}`, 'room', new Y.Doc(), { WebSocketPolyfill: WebSocket, disableBc: true, params: { token: 'first' } })
  t.after(() => { provider.destroy(); provider.awareness.destroy(); for (const socket of server.clients) socket.terminate(); server.close() })
  const until = async (count) => { for (let i = 0; i < 150 && opened.length < count; i += 1) await new Promise((resolve) => setTimeout(resolve, 10)); return opened.length } // eslint-disable-line no-await-in-loop
  assert.equal(await until(1), 1)
  return { provider, opened, until }
}

for (const code of [4401, 4403]) {
  test(`closed with ${code}: opened again, with the newest token`, async (t) => {
    const { provider, opened, until } = await page(t)
    staysLive({ provider })
    provider.params = { token: 'second' }
    opened[0].socket.close(code, 'token_expired')
    assert.equal(await until(2), 2)
    assert.equal(opened[1].token, 'second')
  })
}

test('stopped by the engine, it stays stopped', async (t) => {
  const { provider, opened, until } = await page(t)
  staysLive({ provider })
  provider.on('connection-close', () => queueMicrotask(() => provider.disconnect()))
  opened[0].socket.close(4403, 'access_ended')
  assert.equal(await until(2), 1)
})

test('no room yet: nothing to do', () => { staysLive(null); staysLive({}) })

test('the canvas and a slate\'s picture say so each time they renew', () => {
  for (const path of ['pages/Canvas.jsx', 'components/SnapSlate.jsx']) {
    const source = readFileSync(new URL(`../web/app/imports/ui/${path}`, import.meta.url), 'utf8')
    assert.match(source, /^import \{ staysLive \} from /m, path)
    assert.match(source, /refreshWebsocketParams: async \(\) => \{\s*staysLive\(/, path)
  }
})
