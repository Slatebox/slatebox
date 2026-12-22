// Independent, one-time opt-in. No background send, registration, telemetry ID or owner email.
import { randomBytes } from 'node:crypto'
import { lookup } from 'node:dns/promises'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { BlockList, isIP } from 'node:net'
import { join } from 'node:path'
import { DEFAULT_CLOUD } from './cloud.mjs'
import { EXIT, InstallError } from './errors.mjs'
import { runAs } from './invocation.mjs'

const endpoint = DEFAULT_CLOUD + '/api/install-hostname'
const reportFile = (home, name) => join(home, 'hostname-reports', name + '.json')

// Accept only a bare, normalized DNS name. Never accept IP literals, local
// namespaces, Slatebox team addresses, credentials, ports, paths or query strings.
export function shareableName(host) {
  if (typeof host !== 'string' || host.length > 253 || !host.includes('.')) return false
  if (/(^|\.)(localhost|localdomain|local|internal|intranet|corp|home|lan|private|localnet|test|example|invalid|onion|arpa|alt|ts\.net|slatebox\.team|example\.(com|net|org))$/.test(host)) return false
  return /\.[a-z]{2,63}$/.test(host) && host.split('.').every(part => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(part))
}

const nonPublic = new BlockList()
for (const range of [
  '0.0.0.0/8', '10.0.0.0/8', '100.64.0.0/10', '127.0.0.0/8', '169.254.0.0/16',
  '172.16.0.0/12', '192.0.0.0/24', '192.0.2.0/24', '192.88.99.0/24', '192.168.0.0/16',
  '198.18.0.0/15', '198.51.100.0/24', '203.0.113.0/24', '224.0.0.0/3',
  '2001::/23', '2001:db8::/32', '2002::/16', '3fff::/20',
]) {
  const [address, prefix] = range.split('/')
  nonPublic.addSubnet(address, Number(prefix), isIP(address) === 6 ? 'ipv6' : 'ipv4')
}

export function publicAddress(address) {
  if (isIP(address) === 4) return !nonPublic.check(address)
  return isIP(address) === 6 && /^[23]/.test(address) && !nonPublic.check(address, 'ipv6')
}

function candidate(record) {
  if (!record || record.target === 'export' || record.address?.team || record.telemetry === 'off') return null
  try {
    const url = new URL(record.address.url)
    if (url.protocol === 'https:' && !url.username && !url.password && shareableName(url.hostname)) return url.hostname
  } catch { /* no public address */ }
  return null
}

function tell(ctx, message) {
  if (ctx.rich) ctx.prompt.note('info', message)
  else if (!ctx.json) ctx.out.say(message)
}

async function send(ctx, key, hostname) {
  try {
    const response = await ctx.fetch(endpoint, {
      method: hostname ? 'POST' : 'DELETE',
      headers: { authorization: 'Bearer ' + key, ...(hostname ? { 'content-type': 'application/json' } : {}) },
      ...(hostname ? { body: JSON.stringify({ hostname }) } : {}),
      redirect: 'error', signal: AbortSignal.timeout(8000),
    })
    return response.status === 204
  } catch { return false }
}

function removal(name) {
  return runAs() + ' hostname --off' + (name === 'slatebox' ? '' : ' --name ' + name)
}

export async function offerHostname(ctx, record, resolve = lookup) {
  if (!ctx.interactive || ctx.agentMode || ctx.yes || ctx.json || !ctx.telemetry?.on ||
      ctx.cliFlags?.noRegister || ctx.flags?.['dry-run'] || ctx.env?.CI || ctx.closingStopped) return false
  const hostname = candidate(record)
  if (!hostname || !/^[a-z][a-z0-9-]{0,30}$/.test(record.name)) return false
  const file = reportFile(ctx.home, record.name)
  const off = removal(record.name)
  if (existsSync(file)) {
    tell(ctx, 'A previous hostname report may still be on file. To remove it, run ' + off)
    return false
  }
  tell(ctx, 'Optional. Slatebox administrators use the hostname privately to understand adoption. It may identify your organization. Kept for up to 180 days. Remove with ' + off)
  if (!await ctx.prompt.confirm('Share only ' + hostname + ' with Slatebox once?', { default: false, label: 'Share hostname' })) return false
  // Check the exact FQDN locally, including split DNS. Fail closed on mixed or missing answers.
  const answers = await resolve(hostname + '.', { all: true }).catch(() => [])
  if (!answers.length || !answers.every(r => publicAddress(r.address))) {
    tell(ctx, 'Could not verify a public address. No hostname was sent.')
    return false
  }
  // Retain the removal key even on lost responses. Never put it in the install record or logs.
  const key = randomBytes(32).toString('hex')
  mkdirSync(join(ctx.home, 'hostname-reports'), { recursive: true, mode: 0o700 })
  writeFileSync(file, JSON.stringify({ key }), { flag: 'wx', mode: 0o600 })
  const ok = await send(ctx, key, hostname)
  tell(ctx, (ok ? 'Hostname shared. ' : 'Could not confirm receipt. ') + 'To remove the report, run ' + off)
  return ok
}

export async function hostnameCommand(ctx, name, record) {
  if (!/^[a-z][a-z0-9-]{0,30}$/.test(name) || ctx.flags['dry-run']) throw new InstallError(EXIT.USAGE, 'Use hostname [--off] [--name <install>].')
  if (!ctx.flags.off) {
    if (!ctx.interactive || ctx.agentMode || ctx.yes || ctx.json) throw new InstallError(EXIT.NEEDS_INPUT, 'Sharing requires an interactive confirmation.')
    if (!await offerHostname(ctx, record)) tell(ctx, 'No new report confirmed. Sharing requires a public HTTPS hostname and an explicit yes.')
    return 0
  }
  const file = reportFile(ctx.home, name)
  const exists = existsSync(file)
  if (exists) {
    const { key } = JSON.parse(readFileSync(file, 'utf8'))
    if (!/^[a-f0-9]{64}$/.test(key) || !await send(ctx, key)) throw new InstallError(EXIT.PRECONDITION, 'Removal could not be confirmed. The key is still here. Retry ' + removal(name))
    rmSync(file)
  }
  ctx.out.event({ event: 'done', removed: exists })
  tell(ctx, exists ? 'Hostname report removed.' : 'No hostname report key on this computer for that install.')
  return 0
}
