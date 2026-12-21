// The collaboration relay under a test's control, for access-change.spec.mjs: it runs the relay in RELAY_REPO as a child, and
// stands between the app and the relay's control address (settings.relay.controlUrl), so a test can lose a message or
// restart the relay. Local tests only; it listens on 127.0.0.1.
//   GET /mode/pass | /mode/drop | /mode/lose-answer | /mode/drop-ends
//                                                      what becomes of the app's access messages (drop-ends: those that end one)
//   GET /restart?down=30&next=1                        stops the relay and starts it again (its memory is gone), after
//                                                      so many seconds, from RELAY_REPO_NEXT instead
//   GET /                                              what passed
// The relay's own settings (API_KEYS, HOST, PORT) come from the environment.
//   RELAY_REPO=... CONTROL_PORT=3799 PORT=1122 node scripts/relay-test-control.mjs
import { spawn } from 'node:child_process'
import http from 'node:http'

const { RELAY_REPO, RELAY_REPO_NEXT, HOST = 'localhost', PORT = '1122', CONTROL_PORT = '3799' } = process.env
if (!RELAY_REPO) throw new Error('RELAY_REPO names the relay to run.')
const seen = { mode: 'pass', passed: 0, dropped: 0, bytes: 0, restarts: 0 }
let relay = null
const start = (repo = RELAY_REPO) => { relay = spawn(process.execPath, ['bin/server.js'], { cwd: repo, stdio: ['ignore', 'inherit', 'inherit'] }) }
const stop = () => new Promise((resolve) => { relay.once('exit', resolve); relay.kill('SIGKILL') })
start()
for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => { relay.kill('SIGKILL'); process.exit(0) })

http.createServer(async (request, response) => {
  if (request.method === 'GET') {
    const mode = /^\/mode\/(pass|drop|lose-answer|drop-ends)$/.exec(request.url)?.[1]
    if (mode) seen.mode = mode
    const { pathname, searchParams } = new URL(request.url, 'http://control.invalid')
    if (pathname === '/restart') {
      await stop()
      await new Promise((resolve) => setTimeout(resolve, Number(searchParams.get('down') || 0) * 1000))
      start((searchParams.get('next') && RELAY_REPO_NEXT) || RELAY_REPO)
      seen.restarts += 1
    }
    response.end(JSON.stringify(seen))
    return
  }
  const parts = []
  for await (const part of request) parts.push(part)
  const body = Buffer.concat(parts)
  const ends = () => Boolean(JSON.parse(Buffer.from(body.toString('utf8').split('.')[0], 'base64url').toString('utf8')).ends?.length)
  if (seen.mode === 'drop' || (seen.mode === 'drop-ends' && ends())) { seen.dropped += 1; request.socket.destroy(); return }
  seen.passed += 1
  seen.bytes += body.length
  const on = http.request({ host: HOST, port: PORT, path: request.url, method: request.method, headers: { ...request.headers, 'content-length': body.length } }, (answer) => {
    if (seen.mode === 'lose-answer') { answer.resume(); request.socket.destroy(); return }
    response.writeHead(answer.statusCode, answer.headers)
    answer.pipe(response)
  })
  on.on('error', () => request.socket.destroy())
  on.end(body)
}).listen(Number(CONTROL_PORT), '127.0.0.1')
