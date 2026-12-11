#!/usr/bin/env node
// The course finish line on PROD, read-only (2026-12-11, claims P1-3: course certificates are claimed everywhere, and
// nothing proved PROD can issue one that checks). For the ship's read-only PROD verify (after the deploy) and
// launch-watch. GETs only: it never signs, enrolls, posts or writes anything.
//
//   1. the published DID document (https://slatebox.com/.well-known/did.json, what a verifier reads) is well formed,
//      for did:web:slatebox.com, with Ed25519 keys only;
//   2. the app's own issuer document (/credentials/issuer/did.json) answers: a 503 not_ready there means the app has
//      no signing key (the KEK or the sealed key is missing) and no learner can earn a certificate;
//   3. the app's current key (its first) is one the published document lists, so what it signs checks for anyone;
//   4. with a probe certificate (--certificate <id> or SLATEBOX_PROBE_CERTIFICATE: one a staff probe account earned on
//      PROD), its signed credential (/credentials/<id>) is checked HERE, offline, against the published document's keys
//      (the eddsa-rdfc-2022 proof, the same check any wallet makes), and the app's own check (/credentials/<id>/check.json)
//      must say ok and not revoked.
//
//   node scripts/certificate-probe.mjs                         (https://app.slatebox.com, https://slatebox.com)
//   node scripts/certificate-probe.mjs --certificate <id>      (and check that certificate end to end)
//   node scripts/certificate-probe.mjs --require-certificate   (fail when no probe certificate is named)
//   SLATEBOX_ORIGIN=https://test.slatebox.com node scripts/certificate-probe.mjs
// Prints one line per check, then PASS or FAIL; exits 1 on FAIL. --json prints the result as JSON.
import { pathToFileURL } from 'node:url'
import { didDocumentProblems } from '../web/app/server/credentials/did.mjs'

export const PROBE_DEFAULTS = Object.freeze({
  origin: 'https://app.slatebox.com',
  didUrl: 'https://slatebox.com/.well-known/did.json',
  did: 'did:web:slatebox.com',
})
const CERTIFICATE_ID = /^[A-Za-z0-9_-]{6,80}$/

/** The public keys a DID document lists, as the key ring names them ({ id: the part after #, publicKeyMultibase }). */
export function publicKeysOf(doc) {
  const did = doc?.id
  return (Array.isArray(doc?.verificationMethod) ? doc.verificationMethod : [])
    .filter((m) => typeof m?.id === 'string' && m.id.startsWith(`${did}#`) && typeof m.publicKeyMultibase === 'string')
    .map((m) => ({ id: m.id.slice(did.length + 1), publicKeyMultibase: m.publicKeyMultibase }))
}

/**
 * The probe. `getJson(url)` → { status, body } (a GET; never throws for an HTTP status, throws when unreachable).
 * `checkProof(credential, { did, publicKeys })` → { verified, error? } (server/credentials/proofs.mjs, passed in so
 * the tests can run it with a fake). → { ok, checks: [{ id, ok, detail }], warnings: [] }
 */
export async function probeCertificates({ getJson, checkProof, origin = PROBE_DEFAULTS.origin, didUrl = PROBE_DEFAULTS.didUrl, did = PROBE_DEFAULTS.did, certificate = null, requireCertificate = false }) {
  const checks = []
  const warnings = []
  const check = (id, ok, detail) => { checks.push({ id, ok: Boolean(ok), detail }); return Boolean(ok) }
  const read = async (url) => {
    try {
      return await getJson(url)
    } catch (error) {
      return { status: 0, body: null, error: error?.message || 'unreachable' }
    }
  }
  const base = String(origin).replace(/\/+$/, '')

  // 1. the published document
  const published = await read(didUrl)
  const problems = published.status === 200 ? didDocumentProblems(published.body, { did }) : []
  check('published-did', published.status === 200 && problems.length === 0,
    published.status !== 200 ? `${didUrl} answered ${published.status || published.error}` : problems.length ? problems.join(' ') : `${did}: ${publicKeysOf(published.body).map((k) => k.id).join(', ')}`)
  const keys = published.status === 200 && !problems.length ? publicKeysOf(published.body) : []

  // 2. the app holds a signing key
  const own = await read(`${base}/credentials/issuer/did.json`)
  const notReady = own.status === 503 || own.body?.error?.code === 'not_ready'
  check('app-signing-key', own.status === 200 && own.body?.id === did,
    notReady ? 'the app has no signing key (not_ready): the key or its KEK is missing, so no certificate can be issued'
      : own.status !== 200 ? `${base}/credentials/issuer/did.json answered ${own.status || own.error}`
        : own.body?.id !== did ? `the app issues as ${own.body?.id}, not ${did}` : `the app issues as ${did}`)

  // 3. the app's current key is published
  const current = own.status === 200 ? publicKeysOf(own.body)[0] : null
  if (current) {
    const listed = keys.find((k) => k.id === current.id)
    check('current-key-published', Boolean(listed && listed.publicKeyMultibase === current.publicKeyMultibase),
      !listed ? `the app signs with ${current.id}, which ${didUrl} does not list: its certificates would not check for anyone`
        : listed.publicKeyMultibase !== current.publicKeyMultibase ? `${current.id} differs between the app and ${didUrl}` : `${current.id} is published`)
  } else if (own.status === 200) check('current-key-published', false, 'the app\'s issuer document lists no key')

  // 4. a probe certificate, end to end
  const id = typeof certificate === 'string' ? certificate.trim() : ''
  if (id && !CERTIFICATE_ID.test(id)) check('probe-certificate', false, `${JSON.stringify(id)} is not a certificate id`)
  else if (id) {
    const signed = await read(`${base}/credentials/${encodeURIComponent(id)}`)
    if (signed.status !== 200 || !signed.body?.proof) check('probe-signature', false, `${base}/credentials/${id} answered ${signed.status || signed.error}${signed.status === 200 ? ' with no proof' : ''}`)
    else {
      const issuer = typeof signed.body.issuer === 'string' ? signed.body.issuer : signed.body.issuer?.id
      const proof = Array.isArray(signed.body.proof) ? signed.body.proof[0] : signed.body.proof
      const result = keys.length && issuer === did ? await checkProof(signed.body, { did, publicKeys: keys }) : { verified: false, error: issuer !== did ? `issued by ${issuer}, not ${did}` : 'no published keys to check against' }
      check('probe-signature', result.verified === true, result.verified ? `the Ed25519 proof (${proof?.verificationMethod}) checks against ${didUrl}` : `the proof does not check: ${result.error || 'not verified'}`)
    }
    const page = await read(`${base}/credentials/${encodeURIComponent(id)}/check.json`)
    const said = page.body?.check
    check('probe-app-check', page.status === 200 && said?.ok === true && said?.revoked !== true,
      page.status !== 200 ? `check.json answered ${page.status || page.error}` : said?.ok ? 'the app says ok, not revoked' : `the app says: ${(said?.problems || []).map((p) => p.message || p.code).join(' ') || 'not ok'}`)
  } else if (requireCertificate) check('probe-certificate', false, 'no probe certificate named (--certificate <id> or SLATEBOX_PROBE_CERTIFICATE)')
  else warnings.push('No probe certificate named: the keys were checked, not an issued certificate (--certificate <id> or SLATEBOX_PROBE_CERTIFICATE).')

  return { ok: checks.every((c) => c.ok), checks, warnings }
}

/** The CLI's options from argv and the environment. */
export function probeOptions(argv = [], env = {}) {
  const opt = { origin: env.SLATEBOX_ORIGIN || PROBE_DEFAULTS.origin, didUrl: env.SLATEBOX_DID_URL || PROBE_DEFAULTS.didUrl, did: env.SLATEBOX_DID || PROBE_DEFAULTS.did, certificate: env.SLATEBOX_PROBE_CERTIFICATE || null, requireCertificate: false, json: false }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--certificate') opt.certificate = argv[++i] || null
    else if (arg === '--origin') opt.origin = argv[++i] || opt.origin
    else if (arg === '--did-url') opt.didUrl = argv[++i] || opt.didUrl
    else if (arg === '--require-certificate') opt.requireCertificate = true
    else if (arg === '--json') opt.json = true
  }
  return opt
}

/** A plain GET for JSON, with a timeout: { status, body }. */
export async function getJson(url, { timeoutMs = 15_000 } = {}) {
  const res = await fetch(url, { headers: { accept: 'application/json, application/did+json, application/ld+json' }, redirect: 'follow', signal: AbortSignal.timeout(timeoutMs) })
  let body = null
  try { body = await res.json() } catch { body = null }
  return { status: res.status, body }
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const opt = probeOptions(process.argv.slice(2), process.env)
  const { checkProof } = await import('../web/app/server/credentials/proofs.mjs')
  const out = await probeCertificates({ ...opt, getJson, checkProof })
  if (opt.json) console.log(JSON.stringify(out, null, 2))
  else {
    for (const c of out.checks) console.log(`${c.ok ? 'ok  ' : 'FAIL'} ${c.id}: ${c.detail}`)
    for (const w of out.warnings) console.log(`note ${w}`)
    console.log(out.ok ? 'PASS certificate probe' : 'FAIL certificate probe')
  }
  process.exit(out.ok ? 0 : 1)
}
