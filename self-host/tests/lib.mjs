// Helpers shared by the image tests. Every container, volume and network a
// test creates carries the prefix below and is removed when the test ends.
import { spawn } from 'node:child_process'
import { linkSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export const IMAGE = process.env.SLATEBOX_IMAGE
if (!IMAGE) throw new Error('Set SLATEBOX_IMAGE to the image under test, for example the tag printed by build-image.sh')

export const PREFIX = `slatebox-one-${process.env.SLATEBOX_TEST_RUN || process.pid}`
const created = { containers: new Set(), volumes: new Set(), networks: new Set(), ports: new Set() }
let counter = 0

/** Run docker and return { code, stdout, stderr }. A non-zero exit is a result, not an exception. */
export async function docker(args, { input, encoding = 'utf8', timeout = 600_000 } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn('docker', args, { stdio: ['pipe', 'pipe', 'pipe'] })
    const out = [], err = []
    const timer = setTimeout(() => child.kill('SIGKILL'), timeout)
    child.stdout.on('data', chunk => out.push(chunk))
    child.stderr.on('data', chunk => err.push(chunk))
    child.on('error', reject)
    child.on('close', code => {
      clearTimeout(timer)
      const stdout = Buffer.concat(out)
      resolve({ code, stdout: encoding ? stdout.toString(encoding) : stdout, stderr: Buffer.concat(err).toString('utf8') })
    })
    child.stdin.end(input)
  })
}

/** Run docker and fail loudly unless it exits 0. */
export async function ok(args, options) {
  const result = await docker(args, options)
  if (result.code !== 0) throw new Error(`docker ${args.join(' ')} exited ${result.code}\n${result.stderr}`)
  return typeof result.stdout === 'string' ? result.stdout.trim() : result.stdout
}

export function name(kind) {
  counter += 1
  return `${PREFIX}-${kind}-${counter}`
}

export async function volume() {
  const id = name('data')
  await ok(['volume', 'create', id])
  created.volumes.add(id)
  return id
}

export async function network() {
  const id = name('net')
  await ok(['network', 'create', id])
  created.networks.add(id)
  return id
}

const running = pid => {
  try { process.kill(pid, 0); return true } catch (error) { return error.code === 'EPERM' }
}

/**
 * Keep a port for this process: a file `<port>.<n>` that holds the process id, in one folder all test files share.
 * linkSync() makes it whole or not at all, so of several processes only one gets it. When the process of the newest
 * file is gone, `<port>.<n+1>` takes the port over. Returns the file, or null when somebody has the port.
 */
function reserve(port) {
  const folder = join(tmpdir(), 'slatebox-one-ports')
  mkdirSync(folder, { recursive: true })
  const numbers = readdirSync(folder).filter(file => file.startsWith(`${port}.`)).map(file => Number(file.split('.')[1]))
  const last = Math.max(0, ...numbers)
  const file = n => join(folder, `${port}.${n}`)
  const mine = join(folder, `new-${process.pid}-${port}`)
  try {
    if (last && running(Number(readFileSync(file(last), 'utf8')))) return null
    writeFileSync(mine, String(process.pid))
    linkSync(mine, file(last + 1))
  } catch (error) {
    if (error.code === 'EEXIST' || error.code === 'ENOENT') return null // taken, or given back, while we looked
    throw error
  } finally {
    rmSync(mine, { force: true })
  }
  for (const n of numbers) rmSync(file(n), { force: true })
  return file(last + 1)
}

/** A free port in the range reserved for these tests, kept for this process until cleanup() or its end. */
export async function freePort() {
  const first = Math.floor(Math.random() * 1000)
  for (let step = 0; step < 1000; step++) {
    const port = 17000 + (first + step) % 1000
    const kept = reserve(port)
    if (!kept) continue
    const free = await new Promise(resolve => {
      const server = createServer()
      server.once('error', () => resolve(false))
      server.listen(port, '0.0.0.0', () => server.close(() => resolve(true)))
    })
    if (free) {
      created.ports.add(kept)
      return port
    }
    rmSync(kept, { force: true })
  }
  throw new Error('No free port between 17000 and 17999')
}

/**
 * Start a Slatebox container the way the documentation does, on a test port.
 * freePort() keeps test files apart, but any other program can take the port before Docker binds it. Unless
 * the test named the port, that container is removed and another port is tried, at most five times.
 * Returns { id, port, url, data }.
 */
export async function start({ data, port, env = {}, args = [], image = IMAGE, publish, containerName } = {}) {
  data ||= await volume()
  const named = Boolean(port || publish)
  const id = containerName || name('box')
  created.containers.add(id)
  for (let others = 0; ; others++) {
    if (!named) port = await freePort() // never one we had before: those stay kept
    const url = env.SLATEBOX_URL || `http://localhost:${port}`
    // A test container never sends the anonymous install count (DO_NOT_TRACK: any image takes it).
    const envArgs = Object.entries({ SLATEBOX_URL: url, DO_NOT_TRACK: '1', ...env })
      .filter(([, value]) => value !== undefined)
      .flatMap(([key, value]) => ['-e', `${key}=${value}`])
    const ports = (publish || [`${port}:7070`]).flatMap(mapping => ['-p', mapping])
    try {
      await ok(['run', '-d', '--name', id, ...ports, '-v', `${data}:/data`, ...envArgs, ...args, image])
      return { id, port, url, data }
    } catch (error) {
      if (named || others === 5 || !/port is already allocated/.test(error.message)) throw error
      await ok(['rm', '-f', '-v', id])
    }
  }
}

/** Have cleanup() remove a container this test started by other means, before its networks. */
export function adopt(id) {
  created.containers.add(id)
  return id
}

export async function inspect(id, format) {
  return ok(['inspect', '--format', format, id])
}

export const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

/** Wait for Docker's own verdict from the image's HEALTHCHECK. Returns seconds waited. */
export async function healthy(id, { timeout = 900 } = {}) {
  const started = Date.now()
  for (;;) {
    const state = await docker(['inspect', '--format', '{{.State.Status}} {{if .State.Health}}{{.State.Health.Status}}{{end}}', id])
    const [status, health] = state.stdout.trim().split(' ')
    if (status === 'running' && health === 'healthy') return (Date.now() - started) / 1000
    if (status === 'exited' || status === 'dead' || state.code !== 0) {
      throw new Error(`${id} stopped while starting:\n${await logs(id)}`)
    }
    if (Date.now() - started > timeout * 1000) throw new Error(`${id} was not healthy after ${timeout}s:\n${await logs(id)}`)
    await sleep(1000)
  }
}

/** A new one-time setup link from the container (`slatebox setup-link`), as the operator gets it. */
export async function setupLink(box) {
  const result = await docker(['exec', box.id, 'slatebox', 'setup-link'])
  if (result.code !== 0) throw new Error(`slatebox setup-link exited ${result.code}: ${result.stderr}`)
  return result.stdout.trim()
}

export const FIRST_ADMIN = Object.freeze({ firstName: 'Ada', lastName: 'Admin', email: 'first-admin@example.test', password: 'first admin password 42', team: 'Test team' })

/**
 * Set a new installation up the way its first admin does: open the setup link and send its form.
 * Nobody can sign up before this (not even a guest), so every test that uses the app calls it once
 * per data volume. The form is posted to the app on its loopback port inside the container, so it
 * works at any SLATEBOX_URL, including host names this machine cannot resolve.
 */
export async function setUp(box, admin = FIRST_ADMIN) {
  const { pathname } = new URL(await setupLink(box))
  const result = await docker(['exec', '-i', box.id, 'node', '--input-type=module', '-'], {
    input: `
      const response = await fetch('http://127.0.0.1:3000' + ${JSON.stringify(pathname)}, {
        method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams(${JSON.stringify(admin)}),
      })
      const page = await response.text()
      if (response.status !== 200 || !page.includes('Slatebox is set up')) { console.error(response.status, page.slice(0, 400)); process.exit(1) }
    `,
  })
  if (result.code !== 0) throw new Error(`the setup form was refused: ${result.stderr}`)
  return admin
}

/** Healthy, then set up: what a test that opens the app needs first. */
export async function ready(box, options) {
  const seconds = await healthy(box.id, options)
  await setUp(box)
  return seconds
}

export async function waitFor(check, { timeout = 120, every = 500, what = 'condition' } = {}) {
  const started = Date.now()
  for (;;) {
    const value = await check()
    if (value) return value
    if (Date.now() - started > timeout * 1000) throw new Error(`Timed out after ${timeout}s waiting for ${what}`)
    await sleep(every)
  }
}

export async function logs(id) {
  const result = await docker(['logs', id])
  return result.stdout + result.stderr
}

export async function remove(id) {
  await docker(['rm', '-f', id])
  created.containers.delete(id)
}

export async function removeVolume(id) {
  await docker(['volume', 'rm', '-f', id])
  created.volumes.delete(id)
}

/** Remove everything these tests created, and nothing else. */
export async function cleanup() {
  for (const id of created.containers) await docker(['rm', '-f', '-v', id])
  for (const id of created.volumes) await docker(['volume', 'rm', '-f', id])
  for (const id of created.networks) await docker(['network', 'rm', id])
  for (const file of created.ports) rmSync(file, { force: true })
  created.containers.clear(); created.volumes.clear(); created.networks.clear(); created.ports.clear()
}

/** The secrets of a running installation, read from its volume for comparison only. Never print them. */
export async function secrets(id) {
  return JSON.parse(await ok(['exec', id, 'cat', '/data/secrets/secrets.json']))
}

/**
 * Playwright comes from a checkout that already has it installed. Point
 * PLAYWRIGHT_FROM at a package.json whose dependencies include @playwright/test.
 */
export function playwright() {
  const from = process.env.PLAYWRIGHT_FROM
  if (!from) throw new Error('Set PLAYWRIGHT_FROM to a package.json that can resolve @playwright/test (for example the SlateboxJS checkout)')
  return createRequire(from)('@playwright/test')
}

// Names under slatebox-one.test stand for a public host name and resolve to this machine.
export async function browser(args = ['--host-resolver-rules=MAP *.slatebox-one.test 127.0.0.1']) {
  const { chromium } = playwright()
  return chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome', headless: true, args })
}

/** A mail server that accepts everything and keeps it. */
export async function mailSink() {
  const messages = []
  const server = createServer(socket => {
    let buffer = '', data = null
    socket.write('220 sink ESMTP\r\n')
    socket.on('error', () => {})
    socket.on('data', chunk => {
      buffer += chunk.toString('utf8')
      for (;;) {
        if (data !== null) {
          const end = buffer.indexOf('\r\n.\r\n')
          if (end < 0) return
          messages.push(data + buffer.slice(0, end))
          buffer = buffer.slice(end + 5)
          data = null
          socket.write('250 kept\r\n')
          continue
        }
        const line = buffer.indexOf('\r\n')
        if (line < 0) return
        const command = buffer.slice(0, line).toUpperCase()
        buffer = buffer.slice(line + 2)
        if (command.startsWith('EHLO') || command.startsWith('HELO')) socket.write('250 sink\r\n')
        else if (command.startsWith('DATA')) { data = ''; socket.write('354 go on\r\n') }
        else if (command.startsWith('QUIT')) { socket.write('221 bye\r\n'); socket.end() }
        else socket.write('250 ok\r\n')
      }
    })
  })
  const port = await freePort()
  await new Promise(resolve => server.listen(port, '0.0.0.0', resolve))
  return { port, messages, close: () => new Promise(resolve => server.close(resolve)) }
}
