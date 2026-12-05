#!/usr/bin/env node
// Writes the JSON-LD contexts that certificates are signed and checked with into
// web/app/server/credentials/contexts/, so the server never fetches a context at run time.
// Run it only to update a context, from a folder where the context packages are installed:
//
//   mkdir /tmp/ctx && cd /tmp/ctx && npm init -y >/dev/null && \
//     npm install --ignore-scripts @digitalbazaar/credentials-context@3.2.0 \
//       @digitalcredentials/open-badges-context@3.0.0 @digitalbazaar/multikey-context@2.0.1
//   node scripts/credentials-vendor-contexts.mjs /tmp/ctx/node_modules
//
// Then update the pinned hashes in scripts/credentials.test.mjs (the test prints the new ones).
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'

const from = process.argv[2]
if (!from) {
  console.error('usage: node scripts/credentials-vendor-contexts.mjs <node_modules folder>')
  process.exit(2)
}
const require = createRequire(join(from, 'noop.js'))
const json = (path) => JSON.parse(readFileSync(join(from, path), 'utf8'))
const pkg = (name) => json(join(name, 'package.json')).version

const sources = [
  {
    file: 'credentials-v2.mjs',
    url: 'https://www.w3.org/ns/credentials/v2',
    source: `@digitalbazaar/credentials-context@${pkg('@digitalbazaar/credentials-context')} contexts/v2.jsonld`,
    context: json('@digitalbazaar/credentials-context/contexts/v2.jsonld'),
  },
  {
    file: 'open-badges-v3p0-3.0.3.mjs',
    url: 'https://purl.imsglobal.org/spec/ob/v3p0/context-3.0.3.json',
    source: `@digitalcredentials/open-badges-context@${pkg('@digitalcredentials/open-badges-context')} js/contexts/context-3.0.3.js`,
    context: require('@digitalcredentials/open-badges-context/js/contexts/context-3.0.3.js'),
  },
  {
    file: 'open-badges-v3p0-extensions.mjs',
    url: 'https://purl.imsglobal.org/spec/ob/v3p0/extensions.json',
    source: `@digitalcredentials/open-badges-context@${pkg('@digitalcredentials/open-badges-context')} js/contexts/context-extensions.js`,
    context: require('@digitalcredentials/open-badges-context/js/contexts/context-extensions.js'),
  },
  {
    file: 'multikey-v1.mjs',
    url: 'https://w3id.org/security/multikey/v1',
    source: `@digitalbazaar/multikey-context@${pkg('@digitalbazaar/multikey-context')} contexts/multikey-v1.jsonld`,
    context: json('@digitalbazaar/multikey-context/contexts/multikey-v1.jsonld'),
  },
]

for (const { file, url, source, context } of sources) {
  const body = JSON.stringify(context, null, 2)
  const sha256 = createHash('sha256').update(JSON.stringify(context)).digest('hex')
  writeFileSync(new URL(`../web/app/server/credentials/contexts/${file}`, import.meta.url), `// Vendored JSON-LD context: ${url}
// From ${source}. Written by scripts/credentials-vendor-contexts.mjs; do not edit by hand.
// SHA-256 of JSON.stringify(context): ${sha256}
export const url = ${JSON.stringify(url)}
export const sha256 = ${JSON.stringify(sha256)}
export const context = ${body}
`)
  console.log(file, sha256)
}
