#!/usr/bin/env node
// Writes the did.json that slatebox.com publishes at /.well-known/did.json: the public keys Slatebox
// Cloud signs certificates with (did:web:slatebox.com). Public keys only; it never reads a private key.
//
//   From the public keys (the key script printed them):
//     node scripts/credentials-did.mjs --key key-2027=z6Mk… --retired key-2026=z6Mk…@2027-12-01 --out did.json
//   From the running app (what it signs with now), checked before it is written:
//     node scripts/credentials-did.mjs --from-app https://app.slatebox.com --out did.json
//   Check that slatebox.com publishes what the app signs with:
//     node scripts/credentials-did.mjs --check
//
// --did defaults to did:web:slatebox.com. The marketing site serves the file as is
// (docs/credentials-signing.md, "Publish did.json").
import { writeFileSync } from 'node:fs'
import { didDocument, didDocumentProblems, didWebDocumentUrl } from '../web/app/server/credentials/did.mjs'

const args = process.argv.slice(2)
const all = (flag) => args.flatMap((arg, i) => (arg === flag && args[i + 1] ? [args[i + 1]] : []))
const one = (flag) => all(flag)[0]
const did = one('--did') || 'did:web:slatebox.com'
const app = one('--from-app') || 'https://app.slatebox.com'

async function fetchJson(url) {
  const res = await fetch(url, { headers: { accept: 'application/did+json, application/json' }, redirect: 'error' })
  if (!res.ok) throw new Error(`${url} answered ${res.status}`)
  return res.json()
}

function fail(lines) {
  for (const line of [].concat(lines)) console.error(line)
  process.exit(1)
}

let doc
if (args.includes('--check')) {
  const [published, signing] = await Promise.all([fetchJson(didWebDocumentUrl(did)), fetchJson(`${app}/credentials/issuer/did.json`)])
  const problems = didDocumentProblems(published, { did })
  if (problems.length) fail([`${didWebDocumentUrl(did)} is not right:`, ...problems])
  const have = new Map(published.verificationMethod.map((m) => [m.id, m.publicKeyMultibase]))
  const missing = signing.verificationMethod.filter((m) => have.get(m.id) !== m.publicKeyMultibase).map((m) => m.id)
  if (missing.length) fail(`${didWebDocumentUrl(did)} does not publish ${missing.join(', ')}: certificates signed with them will not check elsewhere. Publish the app's did.json.`)
  console.log(`${didWebDocumentUrl(did)} publishes every key ${app} signs with (${signing.verificationMethod.map((m) => m.id).join(', ')}).`)
  process.exit(0)
} else if (one('--from-app')) {
  doc = await fetchJson(`${app}/credentials/issuer/did.json`)
} else {
  const parse = (entry, retired) => {
    const [id, rest] = entry.split('=')
    const [publicKeyMultibase, when] = String(rest || '').split('@')
    if (!id || !publicKeyMultibase) fail(`--key and --retired take id=publicKey (got ${entry})`)
    return { id, publicKeyMultibase, ...(retired && when && { retired: when }) }
  }
  const current = all('--key').map((entry) => parse(entry, false))
  if (current.length !== 1) fail('usage: node scripts/credentials-did.mjs --key id=z6Mk… [--retired id=z6Mk…@YYYY-MM-DD …] [--did did:web:…] [--out file]')
  doc = didDocument(did, [...current, ...all('--retired').map((entry) => parse(entry, true))])
}

const problems = didDocumentProblems(doc, { did })
if (problems.length) fail(['The DID document is not right:', ...problems])
const body = JSON.stringify(doc, null, 2) + '\n'
const out = one('--out')
if (out) {
  writeFileSync(out, body)
  console.log(`Wrote ${out} (${doc.verificationMethod.length} key${doc.verificationMethod.length === 1 ? '' : 's'}: ${doc.verificationMethod.map((m) => m.id).join(', ')}).`)
} else process.stdout.write(body)
