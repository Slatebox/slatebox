// Registration: opt-in only. At the end of `slatebox install`, after the health checks, a person
// at the terminal is asked once for an email (and a company): Enter skips, and skipping is the
// default. Nothing is sent without an email typed there or given with --register <email> on the
// command line. Consent never comes from the environment or an answers file; --yes, --json, an
// agent and every run with nobody to ask skip it.
//
// What is sent, once, to Slatebox Cloud (POST /api/v1/install-registrations):
//   email, company (optional), the installer version, how it was installed (local, ssh, k8s), the
//   installing computer's operating system and processor type, the install size, and a random
//   install id made here.
// It is sent again only by `slatebox upgrade` (the new version), while registered. The running
// server never sends it (its anonymous weekly install count is apart: telemetry.mjs): the installer
// records the registration in the server's database
// for Admin > Registration, which only shows it (and removes it, from the admin's browser).
//
// Removal: `slatebox register --off`, Admin > Registration, or the link in any email from Slatebox.
// The removal token (good only for removing or updating this one registration) is kept in
// ~/.slatebox/installs/<name>/registration.json (mode 0600) and in the server's record.
import { randomUUID } from 'node:crypto'
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { cloudBase } from './cloud.mjs'
import { EXIT, InstallError } from './errors.mjs'
import { installDir } from './record.mjs'
import { runAs } from './invocation.mjs'

export const REGISTRATION_FILE = 'registration.json'
export const REGISTRATIONS_PATH = '/api/v1/install-registrations'
export const SERVER_ROW = 'installRegistration'
export const TIMEOUT_MS = 15_000
export const METHODS = Object.freeze(['local', 'ssh', 'k8s'])
const EMAIL = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/
const SIZES = ['small', 'team', 'large']

export const emailProblem = email => (EMAIL.test(String(email)) && String(email).length <= 254 ? null : 'Enter an email address, like you@example.com.')
export const companyProblem = company => (String(company).length > 120 ? 'Use at most 120 characters.' : null)

/** The question's words, also in the docs and the privacy policy. */
export const WHAT_IS_SENT = 'your email, a company if you give one, the installer version, how it was installed, this computer\'s operating system and processor type, the install size and a random install id'

/**
 * What this run does about registering, from the command line only (cliFlags: what was typed).
 * → { mode: 'register', email, company } | { mode: 'ask', company } | { mode: 'skip', why }
 */
export function registrationChoice(ctx) {
  const typed = ctx.cliFlags || {}
  // --no-register is its own switch (cli.mjs parse: noRegister); --register takes the email.
  const argv = ctx.argv || []
  const no = typed.noRegister === true
  const email = typeof typed.register === 'string' ? typed.register : undefined
  const company = typed['register-company']
  if (no && (argv.some(arg => arg === '--register' || arg.startsWith('--register=')) || company !== undefined)) throw new InstallError(EXIT.USAGE, '--no-register cannot go with --register or --register-company.')
  if (company !== undefined && email === undefined) throw new InstallError(EXIT.USAGE, '--register-company goes with --register <email>.')
  if (company !== undefined && companyProblem(company)) throw new InstallError(EXIT.USAGE, `--register-company: ${companyProblem(company)}`)
  if (email !== undefined) {
    const problem = emailProblem(email)
    if (problem) throw new InstallError(EXIT.USAGE, `--register: ${problem}`)
    return { mode: 'register', email: String(email).trim().toLowerCase(), company: company ? String(company).trim() : '' }
  }
  if (no) return { mode: 'skip', why: 'no-register' }
  if (ctx.interactive && !ctx.yes && !ctx.json && !ctx.agentMode) return { mode: 'ask' }
  return { mode: 'skip', why: 'nobody-asked' }
}

/** The install size, as a bucket: small, team, large or custom. */
export function sizeBucket(size) {
  if (typeof size === 'string') return SIZES.includes(size) ? size : 'custom'
  if (size && typeof size === 'object') {
    const named = Object.entries({ small: '1Gi', team: '2Gi', large: '4Gi' }).find(([, memory]) => memory === size.memory)
    return named && ['1', '2', '4'][SIZES.indexOf(named[0])] === String(size.cpu) ? named[0] : 'custom'
  }
  return 'small'
}

/** The fields sent, and nothing else. */
export function registrationFields(ctx, { email, company, target, size, installId }) {
  return {
    installId,
    email,
    ...(company ? { company } : {}),
    version: ctx.version,
    method: target,
    os: ctx.platform || process.platform,
    arch: ctx.arch || process.arch,
    teamSize: sizeBucket(size),
  }
}

// ------------------------------------------------------------------ the local file

const fileOf = (home, name) => join(installDir(home, name), REGISTRATION_FILE)

export function readRegistration(home, name) {
  try {
    const parsed = JSON.parse(readFileSync(fileOf(home, name), 'utf8'))
    return parsed && typeof parsed === 'object' && typeof parsed.installId === 'string' ? parsed : null
  } catch {
    return null
  }
}

export function writeRegistration(home, name, value) {
  const dir = installDir(home, name)
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  const file = fileOf(home, name)
  const temp = `${file}.${process.pid}.tmp`
  writeFileSync(temp, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 })
  chmodSync(temp, 0o600)
  renameSync(temp, file)
}

export function removeRegistration(home, name) {
  rmSync(fileOf(home, name), { force: true })
}

// ------------------------------------------------------------------ Slatebox Cloud

async function call(ctx, method, path, { body, token } = {}) {
  const base = cloudBase(ctx)
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), ctx.registrationTimeout ?? TIMEOUT_MS)
  try {
    const response = await (ctx.fetch || globalThis.fetch)(`${base}${path}`, {
      method,
      headers: { accept: 'application/json', 'user-agent': `slatebox/${ctx.version}`, ...(body ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: controller.signal,
      redirect: 'error',
    })
    const text = await response.text().catch(() => '')
    let json = null
    try { json = text ? JSON.parse(text) : null } catch { /* not JSON */ }
    return { status: response.status, json, base }
  } catch (error) {
    return { status: 0, why: error?.cause?.code || error?.code || error?.name || 'no answer', base }
  } finally {
    clearTimeout(timer)
  }
}
const why = answer => answer.json?.error?.message || answer.why || `HTTP ${answer.status}`

// ------------------------------------------------------------------ the server's record

const serverScript = op => `
import { mongodb } from '/opt/slatebox/lib/common.mjs'
const op = ${JSON.stringify(op)}
const { MongoClient } = mongodb()
const client = new MongoClient(process.env.MONGO_URL)
await client.connect()
try {
  const rows = client.db().collection('systemSettings')
  const id = ${JSON.stringify(SERVER_ROW)}
  if (op.read) {
    const doc = await rows.findOne({ _id: id })
    process.stdout.write(JSON.stringify(doc ? { state: doc.state, installId: doc.installId || null, removeToken: doc.removeToken || null, cloud: doc.cloud || null, removedAtCloud: doc.removedAtCloud === true } : null) + '\\n')
  } else if (op.set) {
    await rows.replaceOne({ _id: id }, { _id: id, ...op.set, registeredAt: new Date(op.set.registeredAt), lastSentAt: new Date(op.set.lastSentAt) }, { upsert: true })
    process.stdout.write('{"ok":true}\\n')
  } else if (op.removed) {
    await rows.replaceOne({ _id: id }, { _id: id, state: 'removed', removedAt: new Date(), removedAtCloud: true }, { upsert: true })
    process.stdout.write('{"ok":true}\\n')
  }
} finally {
  await client.close()
}
`

/** Run op ({ read } | { set } | { removed }) against the server's record. → parsed last line, or { error }. */
export async function serverRecord(ctx, record, op) {
  if (!record || record.target === 'export') return { error: 'no server' }
  let exec = ctx.registrationExec
  if (!exec) {
    if (record.target === 'k8s') exec = (await import('./targets/k8s.mjs')).execAppNodeK8s
    else exec = (await import('./targets/docker.mjs')).execAppNode
  }
  try {
    const result = await exec(ctx, record, serverScript(op))
    if (result.code !== 0) return { error: String(result.stderr || '').trim().split('\n').pop() || `exit ${result.code}` }
    return { value: JSON.parse(String(result.stdout).trim().split('\n').pop() || 'null') }
  } catch (error) {
    return { error: error?.message || 'failed' }
  }
}

// ------------------------------------------------------------------ the steps

/** Send a new registration and record it here and on the server. → { ok, installId } | { ok: false, why } */
export async function register(ctx, record, { email, company }) {
  if (!record || !METHODS.includes(record.target)) return { ok: false, why: 'Only an install that runs (here, over SSH or on Kubernetes) can be registered.' }
  const installId = randomUUID()
  const fields = registrationFields(ctx, { email, company, target: record.target, size: record.size, installId })
  const answer = await call(ctx, 'POST', REGISTRATIONS_PATH, { body: fields })
  if (answer.status !== 201 && answer.status !== 200) return { ok: false, why: why(answer) }
  const token = answer.json?.removeToken
  if (typeof token !== 'string' || !token) return { ok: false, why: 'Slatebox Cloud did not answer as expected.' }
  const now = new Date().toISOString()
  const saved = { installId, cloud: answer.base, removeToken: token, removeUrl: answer.json.removeUrl || '', sent: fields, registeredAt: now, lastSentAt: now }
  writeRegistration(ctx.home, record.name, saved)
  const marked = await serverRecord(ctx, record, { set: serverRow(saved) })
  return { ok: true, installId, removeUrl: saved.removeUrl, serverRecorded: !marked.error, confirmation: answer.json.confirmation || null }
}

const serverRow = saved => ({
  state: 'registered', installId: saved.installId, cloud: saved.cloud, removeToken: saved.removeToken, removeUrl: saved.removeUrl,
  email: saved.sent.email, company: saved.sent.company || '', version: saved.sent.version, method: saved.sent.method, os: saved.sent.os, arch: saved.sent.arch, teamSize: saved.sent.teamSize,
  registeredAt: saved.registeredAt, lastSentAt: saved.lastSentAt,
})

/** Remove at Slatebox Cloud, here and on the server. → { ok, removed } | { ok: false, why } */
export async function unregister(ctx, record, name) {
  const saved = readRegistration(ctx.home, name)
  const server = record ? await serverRecord(ctx, record, { read: true }) : { error: 'no record' }
  const installId = saved?.installId || null
  if (!saved) {
    const row = server.value
    // Removed in Admin › Registration while the browser could not reach Slatebox: the server kept
    // the install id and its token, so the removal is finished from here, with or without this
    // computer's own file.
    if (row?.state === 'removed' && row.removedAtCloud !== true && row.installId && row.removeToken) {
      const answer = await call(ctx, 'DELETE', `${REGISTRATIONS_PATH}/${encodeURIComponent(row.installId)}`, { token: row.removeToken })
      if (answer.status !== 204 && answer.status !== 404) return { ok: false, why: why(answer) }
      await serverRecord(ctx, record, { removed: true })
      return { ok: true, removed: true }
    }
    // Nothing here; the server may still show one made from another computer.
    if (row?.state === 'registered') return { ok: false, why: `This install was registered from another computer. Remove it in Admin › Registration, or run ${runAs()} register --off there.` }
    return { ok: true, removed: false }
  }
  const answer = await call(ctx, 'DELETE', `${REGISTRATIONS_PATH}/${encodeURIComponent(installId)}`, { token: saved.removeToken })
  if (answer.status !== 204 && answer.status !== 404) return { ok: false, why: why(answer) }
  removeRegistration(ctx.home, name)
  if (record) await serverRecord(ctx, record, { removed: true })
  return { ok: true, removed: true }
}

/**
 * After `slatebox upgrade`, while registered: send the new version once. A registration removed in
 * Admin › Registration is finished here (removed at Slatebox Cloud if the browser could not) and
 * never sent again. → { sent } | { removed } | { skipped } | { failed: why }
 */
export async function refreshAfterUpgrade(ctx, record) {
  const saved = readRegistration(ctx.home, record.name)
  const server = await serverRecord(ctx, record, { read: true })
  if (!saved) {
    // This computer has no file, but a removal may be waiting on the server (Admin › Registration
    // could not reach Slatebox): finish it.
    if (server.value?.state === 'removed' && server.value.removedAtCloud !== true && server.value.installId && server.value.removeToken) {
      const done = await unregister(ctx, record, record.name)
      return done.ok ? { removed: done.removed } : { failed: done.why }
    }
    return { skipped: 'not registered' }
  }
  if (server.error) return { skipped: 'the server record could not be read' }
  if (server.value?.state === 'removed') {
    const done = await unregister(ctx, record, record.name)
    return done.ok ? { removed: true } : { failed: done.why }
  }
  const fields = registrationFields(ctx, { email: saved.sent.email, company: saved.sent.company, target: record.target, size: record.size, installId: saved.installId })
  const { installId, email, ...rest } = fields
  // The company is always sent, empty when there is none, so one cleared here is cleared there.
  const update = { ...rest, company: rest.company ?? '' }
  const answer = await call(ctx, 'PUT', `${REGISTRATIONS_PATH}/${encodeURIComponent(installId)}`, { body: update, token: saved.removeToken })
  if (answer.status === 404) {
    // Removed at Slatebox Cloud (the link in an email, or Cloud's own retention): not sent again.
    removeRegistration(ctx.home, record.name)
    await serverRecord(ctx, record, { removed: true })
    return { removed: true }
  }
  if (answer.status !== 200) return { failed: why(answer) }
  const next = { ...saved, sent: { ...saved.sent, ...update }, lastSentAt: new Date().toISOString() }
  writeRegistration(ctx.home, record.name, next)
  await serverRecord(ctx, record, { set: serverRow(next) })
  return { sent: true }
}

/** The question at the end of the install: Enter skips. → { email, company } | null */
export async function askToRegister(ctx) {
  const p = ctx.prompt
  const rich = Boolean(ctx.rich)
  const intro = [
    'Register this install with Slatebox? This is optional, and Enter skips.',
    `We send ${WHAT_IS_SENT}.`,
    `We send it now, and again only when you run ${runAs()} upgrade. The server never sends it.`,
    `Remove it any time with ${runAs()} register --off.`,
  ]
  if (rich) for (const line of intro) p.note('info', line)
  else ctx.out.say(`\n${intro.join('\n')}`)
  try {
    const email = (await p.text(rich ? 'Email' : 'Email for the registration', { optional: true, label: 'Register', validate: emailProblem, normalize: value => value.trim().toLowerCase() })).trim().toLowerCase()
    if (!email) return null
    const company = (await p.text('Company', { optional: true, label: 'Company', validate: companyProblem })).trim()
    return { email, company }
  } catch (error) {
    if (error instanceof InstallError && error.exitCode === EXIT.CANCELLED) return null
    throw error
  }
}

/** The whole step at the end of an install. Never fails the install. */
export async function registrationStep(ctx, done, record) {
  if (done.planned || done.target === 'export' || !record) return { skipped: 'nothing installed' }
  // Run again with nothing to change: not asked again (slatebox register asks any time).
  if (done.nothingToChange && registrationChoice(ctx).mode === 'ask') return { skipped: 'nothing changed' }
  const choice = registrationChoice(ctx)
  if (choice.mode === 'skip') return { skipped: choice.why }
  const existing = readRegistration(ctx.home, record.name)
  if (existing) {
    // Already registered from here: the install's settings changed, not the person's choice.
    return { skipped: 'already registered' }
  }
  const answers = choice.mode === 'register' ? choice : await askToRegister(ctx)
  if (!answers) {
    say(ctx, 'info', `Not registered. Nothing was sent. To register later: ${runAs()} register you@example.com`)
    return { skipped: 'declined' }
  }
  const result = await register(ctx, record, answers)
  ctx.out.event({ event: 'registration', status: result.ok ? 'ok' : 'failed', ...(result.ok ? { installId: result.installId } : { message: result.why }) })
  if (result.ok) say(ctx, 'ok', `Registered ${answers.email}.${confirmLine(result)} Remove it any time: ${runAs()} register --off${record.name === 'slatebox' ? '' : ` --name ${record.name}`}`)
  else say(ctx, 'warn', `Not registered: ${result.why} Nothing else changed. Try again later with ${runAs()} register ${answers.email}`)
  return result
}

// Slatebox emails the address once to confirm it is yours, and nothing else until you do.
const confirmLine = result => (result.confirmation === 'sent' ? ' Check your email and confirm it: until you do, nothing else is sent to it, and it is deleted after a week.' : '')

function say(ctx, kind, text) {
  if (ctx.rich) return ctx.prompt.note(kind, text)
  if (ctx.json) return undefined
  return ctx.out.say(kind === 'ok' ? `✓ ${text}` : kind === 'warn' ? `! ${text}` : text)
}

export const REGISTER_USAGE = 'register [<email> [--register-company <name>]] | register --off'

/** `slatebox register`: show it, register (an email on the command line, or asked), or --off. */
export async function registerCommand(ctx, record, email, flags) {
  const name = record.name
  if (flags.off) {
    if (email) throw new InstallError(EXIT.USAGE, `${runAs()} register --off takes no email.`)
    const done = await unregister(ctx, record, name)
    if (!done.ok) throw new InstallError(EXIT.PRECONDITION, `Not removed: ${done.why}`)
    ctx.out.event({ event: 'done', name, registered: false, removed: done.removed })
    if (!ctx.json) ctx.out.say(done.removed ? 'Removed. Slatebox deleted the registration, and nothing is sent again.' : 'This install is not registered. Nothing to remove.')
    return 0
  }
  const saved = readRegistration(ctx.home, name)
  const given = email ?? (typeof ctx.cliFlags?.register === 'string' ? ctx.cliFlags.register : undefined)
  if (!given) {
    if (saved) {
      ctx.out.event({ event: 'done', name, registered: true, installId: saved.installId, sent: saved.sent })
      if (!ctx.json) ctx.out.say(`Registered as ${saved.sent.email}${saved.sent.company ? ` (${saved.sent.company})` : ''} since ${saved.registeredAt.slice(0, 10)}. Remove it: ${runAs()} register --off`)
      return 0
    }
    if (!(ctx.interactive && !ctx.agentMode && !ctx.json)) {
      ctx.out.event({ event: 'done', name, registered: false })
      if (!ctx.json) ctx.out.say(`Not registered. To register: ${runAs()} register you@example.com`)
      return 0
    }
    const answers = await askToRegister(ctx)
    if (!answers) { ctx.out.say('Not registered. Nothing was sent.'); return 0 }
    return finishRegister(ctx, record, answers)
  }
  if (saved) throw new InstallError(EXIT.PRECONDITION, `Already registered as ${saved.sent.email}. To change it: ${runAs()} register --off, then ${runAs()} register <email>.`)
  const problem = emailProblem(given)
  if (problem) throw new InstallError(EXIT.USAGE, problem)
  const company = ctx.cliFlags?.['register-company'] ?? ''
  if (companyProblem(company)) throw new InstallError(EXIT.USAGE, `--register-company: ${companyProblem(company)}`)
  return finishRegister(ctx, record, { email: String(given).trim().toLowerCase(), company: String(company).trim() })
}

async function finishRegister(ctx, record, answers) {
  const result = await register(ctx, record, answers)
  if (!result.ok) throw new InstallError(EXIT.PRECONDITION, `Not registered: ${result.why}`)
  ctx.out.event({ event: 'done', name: record.name, registered: true, installId: result.installId })
  if (!ctx.json) ctx.out.say(`Registered ${answers.email}.${confirmLine(result)} Sent: ${WHAT_IS_SENT}. Remove it any time: ${runAs()} register --off`)
  return 0
}

export const registrationFileExists = (home, name) => existsSync(fileOf(home, name))
