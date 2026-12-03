#!/usr/bin/env node
// Makes a certificate signing key (Ed25519) for Slatebox Cloud. The owner runs it on their own
// computer, never on a server and never in CI:
//
//   node scripts/credentials-keygen.mjs --out ~/.config/slatebox-private/credentials/key-2026.json [--id key-2026]
//
// It writes the key file (readable only by you, never overwritten) and prints ONLY the key id, the
// public key and its fingerprint. The private key is never printed. Then put the file's one line into
// the sealed prod secret as SLATEBOX_CREDENTIAL_SIGNING_KEY and publish the public half in
// slatebox.com/.well-known/did.json (docs/credentials-signing.md has every step).
// No packages: Node 20 or later is enough.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fingerprint, generateIssuerKey } from '../web/app/server/credentials/keys.mjs'

const args = process.argv.slice(2)
const value = (flag) => {
  const at = args.indexOf(flag)
  return at >= 0 ? args[at + 1] : undefined
}
const out = value('--out')
if (!out) {
  console.error('usage: node scripts/credentials-keygen.mjs --out <file> [--id key-YYYY]')
  process.exit(2)
}
const file = resolve(out.replace(/^~(?=\/)/, process.env.HOME || '~'))
if (existsSync(file)) {
  console.error(`${file} already exists. A key is never overwritten: pick a new file name.`)
  process.exit(1)
}
const now = new Date()
const key = generateIssuerKey({ id: value('--id') || `key-${now.getUTCFullYear()}`, now })
mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
writeFileSync(file, JSON.stringify(key) + '\n', { mode: 0o600, flag: 'wx' })

console.log(`Key written to ${file} (mode 600). Keep it sealed; never paste it into a chat, a ticket or the repository.`)
console.log('')
console.log(`key id:       ${key.id}`)
console.log(`public key:   ${key.publicKeyMultibase}`)
console.log(`fingerprint:  ${fingerprint(key.publicKeyMultibase)}`)
console.log('')
console.log('Next: docs/credentials-signing.md, "Place the key" and "Publish did.json".')
