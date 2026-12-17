// The anonymous install count. On by default, off with --no-telemetry, SLATEBOX_TELEMETRY=0 or
// DO_NOT_TRACK=1, and never from a copy of the installer that did not come from npm (a git
// checkout, its tests) unless SLATEBOX_TELEMETRY=1 says so. The plan shows one line about it
// before anything is sent (TELEMETRY_LINE).
//
// What is sent, to POST https://app.slatebox.com/api/install-ping, and nothing else (pingBody):
//   install_previewed  when the plan of an install is shown, before anyone approves it (not for a plan
//                      only run: --dry-run or slatebox plan), so the count says how many looked and stopped
//   install_started    after the person approved the plan of an install
//   install_completed  when it finished: outcome ok, or fail with the failing step's name
//   upgrade_completed  after slatebox upgrade: outcome ok, or fail with the failing step's name
// A fail also carries why, as one code from a fixed list (failure.mjs REASONS: docker_missing,
// pull_timeout, disk_full, ...), the Docker version as major.minor and the free disk as a range
// (0-5, 5-20, 20-100, 100+ GB). Never the error's text, a path, a host name or an address.
// each with the Slatebox version, this installer's version, method npx, this computer's operating
// system and processor type, and a random install id made here (kept in
// ~/.slatebox/installs/<name>/telemetry.json, never derived from the computer). No email, host
// name, address, team or anything about slates. The server stores no IP address.
//
// Each send is fire-and-forget with a short timeout: it never blocks, slows or fails an install.
// An install made with it off also tells its container (SLATEBOX_TELEMETRY=off, render/settings.mjs),
// so the server's own weekly ping is off too.
import { randomUUID } from 'node:crypto'
import { chmodSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { cloudBase } from './cloud.mjs'
import { DEFAULT_IMAGE, PINNED_TAG, isPinnedImage } from './image.mjs'
import { DISK_BUCKETS, REASONS, diskBucket, dockerVersionBucket } from './failure.mjs'
import { installDir } from './record.mjs'

export const PING_PATH = '/api/install-ping'
export const TELEMETRY_FILE = 'telemetry.json'
export const TIMEOUT_MS = 3_000
export const FLUSH_MS = 2_500
/** The plan's one line. Also in the README, the docs and slatebox --help. */
export const TELEMETRY_LINE = 'Sends an anonymous install count (version, OS, a random id). Turn off: --no-telemetry.'
export const TELEMETRY_OFF_LINE = 'Off: this install sends no install count.'

const OFF = /^(0|off|false|no)$/i
const ON = /^(1|on|true|yes)$/i
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
const VERSION = /^[0-9A-Za-z.+-]{1,40}$/

/** DO_NOT_TRACK as the convention reads it: any value but empty, 0 or false. */
export const doNotTrack = value => typeof value === 'string' && value.trim() !== '' && !/^(0|false)$/i.test(value.trim())
/** SLATEBOX_TELEMETRY=0 (off, false, no) or DO_NOT_TRACK=1 in this environment. */
export const envSaysOff = (env = {}) => (typeof env.SLATEBOX_TELEMETRY === 'string' && OFF.test(env.SLATEBOX_TELEMETRY.trim())) || doNotTrack(env.DO_NOT_TRACK)

/** Whether this copy of the installer came from npm (npx, npm i -g): it sits in a node_modules folder. */
export function fromNpm(path = fileURLToPath(import.meta.url)) {
  return path.split(sep).includes('node_modules') || path.split('/').includes('node_modules')
}

/**
 * Whether this run sends the install count, and why not.
 * → { on: boolean, why: null | 'flag' | 'answers' | 'env' | 'development', shown: boolean }
 *   shown: the plan says so (a development run says nothing: nothing would be sent anyway).
 */
export function telemetryChoice(ctx, answers = null) {
  const env = ctx.env || {}
  const typed = ctx.cliFlags?.telemetry
  if (typed === false) return { on: false, why: 'flag', shown: true }
  if (envSaysOff(env)) return { on: false, why: 'env', shown: true }
  // A development copy before the answers: it records the count off for its server (cli.mjs
  // prepareAnswers), and still says nothing about it in the plan.
  const npm = ctx.fromNpm ?? fromNpm()
  if (!npm && !(typeof env.SLATEBOX_TELEMETRY === 'string' && ON.test(env.SLATEBOX_TELEMETRY.trim()))) return { on: false, why: 'development', shown: false }
  if (answers?.telemetry === 'off' && typed !== true) return { on: false, why: 'answers', shown: true }
  return { on: true, why: null, shown: true }
}

/** The plan's line for this run, or null (a development run). */
export function planLine(choice) {
  if (!choice?.shown) return null
  return choice.on ? TELEMETRY_LINE : TELEMETRY_OFF_LINE
}

/** The Slatebox version an image reference installs: the pinned release, a version tag, or custom. */
export function slateboxVersionOf(ref) {
  if (!ref || ref === DEFAULT_IMAGE || isPinnedImage(ref)) return PINNED_TAG
  const tag = /:([^/:@]+)$/.exec(String(ref).replace(/@sha256:[a-f0-9]{64}$/, ''))?.[1]
  if (tag && /^v?\d+\.\d+\.\d+([.+-][0-9A-Za-z.+-]*)?$/.test(tag)) return tag.replace(/^v/, '').slice(0, 40)
  return 'custom'
}

/** A step id as the server takes it: lowercase letters, digits and hyphens, at most 40. */
export function stepName(id) {
  const name = String(id || '').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^[^a-z]+/, '').replace(/-+$/, '').slice(0, 40)
  return name || 'unknown'
}

// ------------------------------------------------------------------ the install id

const fileOf = (home, name) => join(installDir(home, name), TELEMETRY_FILE)

/** This install's kept random id, or null. Reads only: nothing is written before a plan is approved. */
export function savedInstallId(home, name) {
  try {
    const saved = JSON.parse(readFileSync(fileOf(home, name), 'utf8'))
    if (typeof saved?.installId === 'string' && UUID.test(saved.installId)) return saved.installId
  } catch { /* none kept */ }
  return null
}

/** The id an install's previewed ping carries: the kept one, else a new random one (kept only once the plan is approved). */
export function previewInstallId(home, name) {
  return savedInstallId(home, name) || randomUUID()
}

/**
 * This install's random id: read, or made once and kept (mode 0600). Never derived from the computer. preferred: the
 * id its install_previewed ping already carried, so both pings name the same install.
 */
export function installIdFor(home, name, preferred = null) {
  const saved = savedInstallId(home, name)
  if (saved) return saved
  const installId = typeof preferred === 'string' && UUID.test(preferred) ? preferred : randomUUID()
  try {
    const dir = installDir(home, name)
    mkdirSync(dir, { recursive: true, mode: 0o700 })
    const file = fileOf(home, name)
    const temp = `${file}.${process.pid}.tmp`
    writeFileSync(temp, `${JSON.stringify({ installId, note: 'A random id for the anonymous install count. Delete this file for a new one.' }, null, 2)}\n`, { mode: 0o600 })
    chmodSync(temp, 0o600)
    renameSync(temp, file)
  } catch { /* the id is still random; it just is not kept */ }
  return installId
}

// ------------------------------------------------------------------ the ping

// A fail's why (failure.mjs): sent only with outcome fail.
const WHY_FIELDS = ['reason', 'docker', 'disk']

/** The one body sent, and nothing else. */
export function pingBody({ event, version, installerVersion, installId, platform = process.platform, arch = process.arch, outcome, step, reason, docker, disk }) {
  const body = {
    event,
    version: VERSION.test(String(version || '')) ? String(version) : 'custom',
    installerVersion: String(installerVersion),
    method: 'npx',
    os: platform,
    arch,
    installId,
  }
  if (event === 'install_completed' || event === 'upgrade_completed') {
    body.outcome = outcome === 'ok' ? 'ok' : 'fail'
    if (body.outcome === 'fail') {
      body.step = stepName(step)
      // Why, from the fixed list only; the Docker version and free disk only as ranges.
      if (reason !== undefined && reason !== null) body.reason = REASONS.includes(reason) ? reason : 'unknown'
      const dockerVersion = dockerVersionBucket(docker)
      if (dockerVersion) body.docker = dockerVersion
      if (DISK_BUCKETS.includes(disk)) body.disk = disk
      else if (typeof disk === 'number') { const bucket = diskBucket(disk); if (bucket) body.disk = bucket }
    }
  }
  return body
}

/**
 * Send one ping, fire-and-forget: never throws, never waits past TIMEOUT_MS, and is a no-op while
 * the choice is off. The promise is kept on ctx so the run can give it FLUSH_MS before it ends.
 */
export function sendPing(ctx, fields) {
  if (!ctx.telemetry?.on) return Promise.resolve(false)
  let url
  try { url = `${cloudBase(ctx)}${PING_PATH}` } catch { return Promise.resolve(false) }
  const body = pingBody({ installerVersion: ctx.version, platform: ctx.platform || process.platform, arch: ctx.arch || process.arch, ...fields })
  const post = payload => (ctx.fetch || globalThis.fetch)(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'user-agent': `slatebox/${ctx.version}` },
    body: JSON.stringify(payload),
    redirect: 'error',
    signal: AbortSignal.timeout(ctx.telemetryTimeout ?? TIMEOUT_MS),
  })
  const sent = (async () => {
    try {
      let response = await post(body)
      // A Slatebox Cloud that does not take why yet (before 2026-12-17) refuses the fields: the plain fail is sent instead.
      const why = WHY_FIELDS.filter(field => field in body)
      if (response.status === 400 && why.length) {
        const plain = Object.fromEntries(Object.entries(body).filter(([field]) => !why.includes(field)))
        response = await post(plain)
      }
      ctx.out?.debug?.(`install count: ${body.event} answered ${response.status}`)
      return response.status >= 200 && response.status < 300
    } catch (error) {
      ctx.out?.debug?.(`install count: ${body.event} not sent (${error?.name || 'error'})`)
      return false
    }
  })()
  ;(ctx.telemetryPending ||= []).push(sent)
  return sent
}

/** Give the pings still on their way at most ms to finish. Never throws. */
export async function flushPings(ctx, ms = ctx.telemetryFlush ?? FLUSH_MS) {
  const pending = ctx.telemetryPending || []
  if (!pending.length) return
  let timer
  await Promise.race([Promise.allSettled(pending), new Promise(resolve => { timer = setTimeout(resolve, ms) })])
  clearTimeout(timer)
}
