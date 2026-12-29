// The ports of the image tests. Test files run side by side and once got the same one ("Bind for 0.0.0.0:17024 failed:
// port is already allocated"), so freePort() keeps what it hands out; start() still takes another port when a program
// outside the tests was faster. No image and no Docker here: a stand-in answers.
import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'

const dir = mkdtempSync(join(tmpdir(), 'start-port-'))
test.after(() => rmSync(dir, { recursive: true, force: true }))
const calls = join(dir, 'calls'), refusals = join(dir, 'refusals'), answer = join(dir, 'answer')
// `docker run` is refused as many times as the file says, with the words in the other file.
writeFileSync(join(dir, 'docker'), `#!/usr/bin/env node
const fs = require('node:fs')
const args = process.argv.slice(2)
fs.appendFileSync(${JSON.stringify(calls)}, JSON.stringify(args) + '\\n')
const left = Number(fs.readFileSync(${JSON.stringify(refusals)}, 'utf8'))
if (args[0] === 'run' && left > 0) {
  fs.writeFileSync(${JSON.stringify(refusals)}, String(left - 1))
  console.error(fs.readFileSync(${JSON.stringify(answer)}, 'utf8'))
  process.exit(125)
}
`)
chmodSync(join(dir, 'docker'), 0o755)
process.env.PATH = dir + delimiter + process.env.PATH
process.env.SLATEBOX_IMAGE = 'stand-in:1'
process.env.TMPDIR = dir // the kept ports of this test only
const { cleanup, freePort, start } = await import('./lib.mjs')

const TAKEN = 'docker: Error response from daemon: failed to set up container networking: driver failed programming external connectivity on endpoint box: Bind for 0.0.0.0:17024 failed: port is already allocated'
async function attempt(options, times, words = TAKEN) {
  rmSync(calls, { force: true }); writeFileSync(refusals, String(times)); writeFileSync(answer, words)
  const result = await start({ data: 'a-volume', ...options }).then(box => ({ box }), error => ({ error }))
  const all = existsSync(calls) ? readFileSync(calls, 'utf8').trim().split('\n').map(line => JSON.parse(line)) : []
  const runs = all.filter(([command]) => command === 'run')
  return { ...result, all, runs, ports: runs.map(args => args[args.indexOf('-p') + 1]) }
}

test('a port taken in between: that container goes, and the next one gets another port and its address', async () => {
  const { box, error, all, runs, ports } = await attempt({}, 2)
  assert.ifError(error)
  assert.deepEqual(all.map(([command]) => command), ['run', 'rm', 'run', 'rm', 'run'])
  for (const args of all.filter(([command]) => command === 'rm')) assert.equal(args.at(-1), box.id)
  assert.equal(new Set(ports).size, 3, `three different ports: ${ports}`)
  assert.equal(ports[2], `${box.port}:7070`)
  assert.equal(box.url, `http://localhost:${box.port}`)
  assert.ok(runs[2].includes(`SLATEBOX_URL=${box.url}`), 'the container is told the address it really has')
})

test('it gives up after five other ports, with what Docker said', async () => {
  const { error, runs } = await attempt({}, 99)
  assert.match(error.message, /port is already allocated/)
  assert.equal(runs.length, 6)
})

test('a port the test named, and any other refusal, fail at once', async () => {
  for (const options of [{ port: 17555 }, { publish: ['17555:7070'] }]) {
    const { error, runs } = await attempt(options, 1)
    assert.match(error.message, /port is already allocated/)
    assert.equal(runs.length, 1)
  }
  const other = await attempt({}, 1, 'docker: Error response from daemon: No such image: stand-in:1')
  assert.match(other.error.message, /No such image/)
  assert.equal(other.runs.length, 1)
})

const kept = join(dir, 'slatebox-one-ports')
/** A process that takes `count` ports, prints them, and lives until its input ends. */
function taker(count) {
  const child = spawn(process.execPath, ['--input-type=module', '-e', `
    const { freePort } = await import(${JSON.stringify(new URL('./lib.mjs', import.meta.url).href)})
    const ports = await Promise.all(Array.from({ length: ${count} }, () => freePort()))
    console.log(JSON.stringify(ports))
    process.stdin.resume().on('end', () => process.exit())
  `], { stdio: ['pipe', 'pipe', 'inherit'] })
  const ports = new Promise((resolve, reject) => {
    let text = ''
    child.stdout.on('data', chunk => { text += chunk; if (text.endsWith('\n')) resolve(JSON.parse(text)) })
    child.on('error', reject); child.on('exit', code => reject(new Error(`ended early: ${code}`)))
  })
  return { ports, end: () => new Promise(resolve => { child.on('exit', resolve); child.stdin.end() }) }
}

test('many processes that ask at once never get the same port', async () => {
  const takers = Array.from({ length: 20 }, () => taker(15))
  try {
    const ports = (await Promise.all(takers.map(each => each.ports))).flat()
    assert.equal(ports.length, 300)
    assert.equal(new Set(ports).size, 300, 'the same port was handed out twice')
  } finally { await Promise.all(takers.map(each => each.end())) }
})

test('the ports of processes that are gone are taken over by one asker each; those of living ones are not', async () => {
  // every port but twenty belongs to this process; those twenty to one that is gone (no system gives that number)
  rmSync(kept, { recursive: true, force: true }); mkdirSync(kept)
  const open = Array.from({ length: 20 }, (_, i) => 17000 + i * 50)
  for (let port = 17000; port < 18000; port++) writeFileSync(join(kept, `${port}.3`), String(open.includes(port) ? 2 ** 30 : process.pid))
  const takers = Array.from({ length: 6 }, () => taker(3))
  try {
    const ports = (await Promise.all(takers.map(each => each.ports))).flat()
    assert.equal(new Set(ports).size, 18, `each once: ${ports}`)
    assert.ok(ports.every(port => open.includes(port)), 'a living process keeps its ports')
  } finally { await Promise.all(takers.map(each => each.end())) }
})

test('cleanup() gives the ports back', async () => {
  rmSync(kept, { recursive: true, force: true })
  await freePort(); await freePort()
  assert.equal(readdirSync(kept).length, 2)
  await cleanup()
  assert.deepEqual(readdirSync(kept), [])
})
