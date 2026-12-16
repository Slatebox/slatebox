// Only the trusted chooser can request these operations. The renderer supplies no
// executable, Docker arguments, paths, or credentials.
const { execFile } = require('node:child_process')
const { promisify } = require('node:util')
const { setTimeout: wait } = require('node:timers/promises')
const { homedir } = require('node:os')
const { delimiter, join } = require('node:path')
const exec = promisify(execFile)

const IMAGE = 'ghcr.io/slatebox/slatebox:2.55.0@sha256:ce961360f1a9af92ff98825eaaad77b2852287c9f366ef22d3f72b64eaeec736'
const NAME = 'slatebox-desktop'
const VOLUME = 'slatebox-desktop-data'
const LABEL = 'com.slatebox.desktop'
const PORT = '17770'
const LOCAL = 'http://127.0.0.1:' + PORT
const CLOUD = 'https://app.slatebox.com'

class UserError extends Error {}

// Pasting a sign-in or invitation link is an explicit native menu action.
// Only a workspace already open for that exact origin may receive it.
function workspaceLink(input, origin) {
  try {
    const url = new URL(input.trim())
    if (url.origin === origin && ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password) {
      return url.href
    }
  } catch {}
  return null
}

function server(input) {
  const msg = 'Enter the HTTPS address of your Slatebox server, without a path. HTTP works on localhost.'
  if (typeof input !== 'string' || input.length > 2048) throw new UserError(msg)
  const value = input.trim()
  if (!value || /[\s\\?#@]/.test(value)) throw new UserError(msg)
  let url
  try {
    url = new URL(value.includes('://') ? value : 'https://' + value)
  } catch { throw new UserError(msg) }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  if ((url.protocol !== 'https:' && !(local && url.protocol === 'http:')) ||
    url.username || url.password || url.pathname !== '/' || url.port === '0') throw new UserError(msg)
  if (url.origin === LOCAL) throw new UserError('Choose Run locally to open this desktop server.')
  return url.origin
}

// Finder-launched apps do not inherit the interactive shell's PATH.
const env = { ...process.env, PATH: [process.env.PATH, '/usr/local/bin', '/opt/homebrew/bin',
  join(homedir(), '.docker', 'bin'), join(homedir(), '.orbstack', 'bin')].join(delimiter) }

async function docker(args, timeout = 30000) {
  try {
    const { stdout } = await exec('docker', args, { env, timeout, windowsHide: true, maxBuffer: 4096 * 1024 })
    return stdout.trim()
  } catch (e) {
    // Never propagate raw docker output (setup links in particular) to the window or log.
    if (e.code === 'ENOENT') throw new UserError('Install Docker and start its engine, then try again. You can also connect to an existing server.')
    if (/address already in use|port is already allocated/i.test(e.stderr)) throw new UserError('Local port ' + PORT + ' is in use. Free it and try again.')
    if (args[0] === 'pull') throw new UserError('Could not download the Slatebox server. Check your connection and available disk space, then retry.')
    if (['context', 'ps'].includes(args[0])) throw new UserError('Start your Docker engine and check that docker ps works locally, then retry.')
    throw new UserError('Could not ' + args[0] + ' the local server. Check Docker and the ' + NAME + ' container.')
  }
}

const binding = '127.0.0.1:' + PORT + ':7070'
const createArgs = ['run', '--detach', '--name', NAME, '--label', LABEL + '=1',
  '--publish', binding, '--env', 'SLATEBOX_URL=' + LOCAL, '--volume', VOLUME + ':/data', IMAGE]

// Don't take over an unrelated installation, inspect its environment or run
// setup-link against an arbitrary local container.
async function status(run) {
  if (process.env.DOCKER_HOST || !/^(unix|npipe):\/\//.test(await run(['context', 'inspect', '--format', '{{.Endpoints.docker.Host}}']))) {
    throw new UserError('Select a local Docker context with no DOCKER_HOST override before running locally.')
  }
  const result = await run(['ps', '--all', '--filter', 'name=^/' + NAME + '$', '--format', '{{.ID}}'])
  if (!result) return null
  const format = '{{index .Config.Labels "' + LABEL + '"}} {{.Config.Image}} {{.State.Status}} {{json .HostConfig.PortBindings}}'
  const [owner, image, state, ports] = (await run(['inspect', '--format', format, result])).split(' ')
  const bindings = JSON.parse(ports || '{}')?.['7070/tcp']
  if (owner !== '1' || image !== IMAGE || bindings?.length !== 1 ||
      bindings[0].HostIp !== '127.0.0.1' || bindings[0].HostPort !== PORT) {
    throw new UserError('A different container is using the name ' + NAME + '. It has been left untouched.')
  }
  return { id: result, running: state === 'running' }
}

async function ready() {
  try {
    const res = await fetch(LOCAL + '/readyz', { signal: AbortSignal.timeout(2000), redirect: 'error' })
    await res.body?.cancel()
    return res.ok
  } catch { return false }
}

async function start(notify, run = docker, check = ready) {
  notify('Checking Docker…')
  const current = await status(run)
  if (!current) {
    const present = await run(['image', 'inspect', '--format', '{{.ID}}', IMAGE]).catch(() => null)
    if (!present) {
      notify('Downloading Slatebox for this computer. The first start can take several minutes…')
      await run(['pull', IMAGE], 1200000)
    }
    notify('Creating your local workspace…')
    await run(createArgs)
  } else if (!current.running) {
    await run(['start', current.id])
  }
  notify('Starting the database, collaboration service and canvas…')
  const until = Date.now() + 150000
  while (!(await check())) {
    if (Date.now() >= until) throw new UserError('Slatebox is still starting. Check docker logs ' + NAME + ' and try again.')
    await wait(1200)
  }
  const active = await status(run)
  if (!active?.running) throw new UserError('The local server stopped during startup. Check Docker and retry.')
  const setup = flag => run(['exec', active.id, 'slatebox', 'setup-link', flag]).then(JSON.parse)
  if ((await setup('--check')).setUp) return LOCAL + '/login'
  notify('Opening first account setup…')
  const url = new URL((await setup('--json')).url)
  if (url.origin !== LOCAL || !/^\/setup\/[a-zA-Z0-9_-]+$/.test(url.pathname)) throw new UserError('Unexpected setup address from the local server.')
  return LOCAL + url.pathname
}

async function stop(run = docker) {
  const current = await status(run)
  if (current?.running) await run(['stop', '--time', '30', current.id], 45000)
}

module.exports = { start, stop, server, workspaceLink, CLOUD, LOCAL, IMAGE, NAME, UserError }
