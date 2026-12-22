// The evidence an architecture is built from (owner 2026-12-01, Living architecture redesign S1):
// Dockerfiles, compose details, entry points, Meteor names, environment key names, outside vendors
// and READMEs, as names only, never values or code. The last test reads a frozen copy of this
// repository's facts (scripts/fixtures/architecture/slatebox-main.facts.json).
// Run: node --test scripts/architecture-evidence.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { buildModel, scanFiles, wantedPath } from '../web/app/imports/api/common/architecture/model.mjs'
import { scanConfigKey } from '../web/app/imports/api/common/architecture/scan.mjs'
import { VENDORS, vendorDrawing, vendorFor } from '../web/app/imports/api/common/architecture/vendor-catalog.mjs'
import { LOGOS } from '../web/app/imports/api/common/vendor-logos.mjs'
import { vendorIcon } from '../web/app/imports/api/common/vendor-icons/index.mjs'
import * as dockerfile from '../web/app/imports/api/common/architecture/extract/dockerfile.mjs'
import * as meteor from '../web/app/imports/api/common/architecture/extract/meteor.mjs'
import * as envkeys from '../web/app/imports/api/common/architecture/extract/envkeys.mjs'
import * as entrypoints from '../web/app/imports/api/common/architecture/extract/entrypoints.mjs'

const SECRET = 'value-that-must-never-be-kept-7d1f9a'

function tinyRepo() {
  return new Map(Object.entries({
    'package.json': JSON.stringify({ name: 'tiny', private: true, workspaces: ['apps/*'] }),
    'apps/web/package.json': JSON.stringify({ name: '@tiny/web', main: './server.js', bin: { tiny: 'bin/tiny.mjs' }, scripts: { start: 'node --enable-source-maps server.js' }, meteor: { mainModule: { client: 'client/main.jsx', server: 'server/main.js' } }, dependencies: { stripe: '1', react: '19', '@daily-co/daily-js': '1', openai: '5' } }),
    'apps/web/server.js': `import Stripe from 'stripe'\nimport { join } from './lib/join.js'\nconst stripe = new Stripe(process.env.STRIPE_SECRET_KEY || '${SECRET}')\nfetch('https://api.stripe.com/v1/charges?key=${SECRET}')\nfetch('https://docs.daily.co/reference')\n`,
    'apps/web/lib/join.js': `export const join = () => fetch('https://api.daily.co/v1/rooms/' + process.env['DAILY_API_KEY'])\n`,
    'apps/web/server/main.js': `import { Meteor } from 'meteor/meteor'\nimport { Mongo } from 'meteor/mongo'\nexport const Slates = new Mongo.Collection('slates')\nMeteor.methods({\n  async 'slates.create'(name) {},\n  [CONSTANTS.methods.billing.charge]: charge,\n  'slates.remove': remove,\n})\nMeteor.publish('slates.mine', function () {})\nWebApp.connectHandlers.use('/api/v1', handler)\n`,
    'apps/web/client/main.jsx': `import '../lib/join.js'\n`,
    'apps/web/.env.example': `STRIPE_SECRET_KEY=${SECRET}\nOPENAI_API_KEY=\nexport DAILY_API_KEY="abc"\n`,
    'apps/web/.env': `STRIPE_SECRET_KEY=${SECRET}\n`,
    'apps/web/README.md': '# Tiny web\n\n```js\nconst code = 1\n```\n\nThe web app people use to plan their week, with payments and video calls.\n',
    'apps/web/Dockerfile': `FROM node:22-alpine AS build\nENV STRIPE_SECRET_KEY=${SECRET}\nRUN npm ci\nFROM node:22-alpine\nEXPOSE 3000/tcp 9229\nENTRYPOINT ["/usr/bin/tini", "--"]\nCMD ["node", "--secret=${SECRET}", "server.js"]\n`,
    'compose.yaml': `services:\n  app:\n    build: ./apps/web\n    environment:\n      STRIPE_SECRET_KEY: ${SECRET}\n      MONGO_URL: mongodb://app:${SECRET}@db:27017/x\n    ports:\n      - "8080:3000"\n    profiles: [web]\n  db:\n    image: mongo:8\n`,
  }))
}

test('each extractor keeps names only: stages, ports, commands, methods, keys and hosts, never a value', () => {
  const d = dockerfile.extract('apps/web/Dockerfile', tinyRepo().get('apps/web/Dockerfile')).dockerfile
  assert.deepEqual(d.stages, [{ image: 'node:22-alpine', name: 'build' }, { image: 'node:22-alpine' }])
  assert.deepEqual(d.expose, [3000, 9229])
  assert.deepEqual(d.cmd, ['node', 'server.js'], 'the program and its file, no flag')
  assert.deepEqual(d.entrypoint, ['tini'])
  const m = meteor.extract('a.js', tinyRepo().get('apps/web/server/main.js')).meteor
  assert.deepEqual(m, { methods: ['billing.charge', 'slates.create', 'slates.remove'], publications: ['slates.mine'], collections: ['slates'], http: ['/api/v1'] })
  const e = envkeys.extract('apps/web/server.js', tinyRepo().get('apps/web/server.js'))
  assert.deepEqual(e, { env: ['STRIPE_SECRET_KEY'], hosts: ['api.stripe.com'] }, 'a docs link is not a call; no path or query is kept')
  assert.deepEqual(envkeys.extract('apps/web/.env.example', tinyRepo().get('apps/web/.env.example')), { env: ['DAILY_API_KEY', 'OPENAI_API_KEY', 'STRIPE_SECRET_KEY'] })
})

test('a Java repository, whose extractor names each file\'s package, is read like any other', () => {
  const { facts, context } = scanFiles(new Map(Object.entries({
    'pom.xml': '<project><artifactId>shop</artifactId><dependencies><dependency><groupId>org.postgresql</groupId><artifactId>postgresql</artifactId></dependency></dependencies></project>',
    'src/main/java/org/acme/shop/Shop.java': 'package org.acme.shop;\n\nimport org.acme.shop.cart.Cart;\n\npublic class Shop { public static void main(String[] args) { new Cart(); } }\n',
    'src/main/java/org/acme/shop/cart/Cart.java': 'package org.acme.shop.cart;\n\npublic class Cart {}\n',
  })))
  const model = buildModel({ repo: 'acme/shop', facts, context })
  assert.ok(model.evidence.packages.every((p) => p && typeof p === 'object' && Array.isArray(p.entries)), 'a package is a manifest\'s, never a word')
})

test('a start script names its first file, whatever flags come before it', () => {
  const file = (start) => entrypoints.extract('package.json', JSON.stringify({ name: 'x', scripts: { start } })).package.entries.map((entry) => entry.path)
  assert.deepEqual(file('node server.js'), ['server.js'])
  assert.deepEqual(file(`NODE_ENV=production node ${'--a -b '.repeat(2000)}src/server.mjs --port 80`), ['src/server.mjs'])
  assert.deepEqual(file(`node ${'--a '.repeat(2000)}`), [])
})

test('a scan gathers the evidence: entry points, deploy units, Meteor names, env keys and vendors (STRIPE_SECRET_KEY is Stripe, its value is nowhere)', () => {
  assert.equal(wantedPath('apps/web/.env'), false, 'a real .env file is never read')
  assert.equal(wantedPath('apps/web/README.md'), false, 'READMEs only with readDocs')
  assert.equal(wantedPath('apps/web/README.md', { readDocs: true }), true)
  const { facts, context } = scanFiles(tinyRepo(), { readDocs: true })
  const model = buildModel({ repo: 'acme/tiny', facts, context })
  const ev = model.evidence
  assert.deepEqual(ev.packages.find((p) => p.name === '@tiny/web').entries, [
    { kind: 'main', path: 'apps/web/server.js' },
    { kind: 'bin', path: 'apps/web/bin/tiny.mjs', name: 'tiny' },
    { kind: 'start', path: 'apps/web/server.js' },
    { kind: 'meteor-client', path: 'apps/web/client/main.jsx' },
    { kind: 'meteor-server', path: 'apps/web/server/main.js' },
  ])
  assert.deepEqual(ev.packages.find((p) => p.name === '@tiny/web').sdks, ['@daily-co/daily-js', 'openai', 'stripe'])
  const app = ev.services.find((s) => s.name === 'app')
  assert.deepEqual([app.envKeys, app.ports, app.profiles, app.build, app.refs], [['MONGO_URL', 'STRIPE_SECRET_KEY'], [3000], ['web'], 'apps/web', ['db']])
  assert.deepEqual(ev.dockerfiles.map((x) => x.file), ['apps/web/Dockerfile'])
  assert.deepEqual(Object.keys(ev.meteor.methods), ['billing', 'slates'])
  assert.deepEqual(Object.keys(ev.meteor.collections), ['slates'])
  assert.deepEqual(Object.keys(ev.env), ['DAILY_API_KEY', 'MONGO_URL', 'OPENAI_API_KEY', 'STRIPE_SECRET_KEY'])
  assert.deepEqual(ev.vendors.map((v) => `${v.id}:${v.category}`), ['daily:video', 'openai:model', 'stripe:payments'])
  const stripe = ev.vendors.find((v) => v.id === 'stripe')
  assert.deepEqual(stripe.evidence, [{ kind: 'env', ref: 'STRIPE_SECRET_KEY' }, { kind: 'host', ref: 'api.stripe.com' }, { kind: 'sdk', ref: 'stripe' }])
  assert.deepEqual(ev.readmes['apps/web'], { title: 'Tiny web', excerpt: 'The web app people use to plan their week, with payments and video calls.' })
  // file-to-file imports come back with the model
  assert.deepEqual(model.fileEdges.filter((x) => x.to === 'apps/web/lib/join.js').map((x) => x.from), ['apps/web/client/main.jsx', 'apps/web/server.js'])
  // never a value: not in the facts, not in the model
  const kept = JSON.stringify({ facts, context, model })
  assert.ok(!kept.includes(SECRET), 'no secret value is kept anywhere')
  assert.ok(!kept.includes('const code'), 'no code from a README')
  assert.ok(!kept.includes('/v1/charges'), 'no URL path')
})

test('the vendor catalog: names point at vendors, the longest stem wins, and each is drawn with a mark Slatebox carries', () => {
  assert.equal(vendorFor({ env: 'STRIPE_SECRET_KEY' }).id, 'stripe')
  assert.equal(vendorFor({ env: 'STRIPEY' }), null, 'a stem matches a whole word')
  assert.equal(vendorFor({ env: 'GOOGLE_CLOUD_PROJECT' }).id, 'gcp')
  assert.equal(vendorFor({ env: 'GOOGLE_CLIENT_ID' }).id, 'google')
  assert.equal(vendorFor({ pkg: '@daily-co/daily-react' }).id, 'daily')
  assert.equal(vendorFor({ pkg: '@aws-sdk/client-s3' }).id, 'aws')
  assert.equal(vendorFor({ host: 'api.anthropic.com' }).id, 'anthropic')
  assert.equal(vendorFor({ host: 'notstripe.com' }), null)
  for (const v of VENDORS) {
    const how = vendorDrawing(v)
    if (how.logo) assert.ok(LOGOS[how.logo], `${v.id}: logo ${how.logo} is one Slatebox carries`)
    if (how.pack) assert.ok(vendorIcon(how.pack), `${v.id}: icon ${how.pack} is in the installed packs`)
    assert.ok(how.logo || how.pack || how.icon, v.id)
  }
  assert.equal(new Set(VENDORS.map((v) => v.id)).size, VENDORS.length, 'ids are unique')
})

test('facts kept by an earlier version are read again in full once (the new extractors need every file)', () => {
  assert.match(scanConfigKey({}), /"v":3/)
  assert.notEqual(scanConfigKey({ readDocs: true }), scanConfigKey({}), 'turning READMEs on reads them')
})

test('this repository (frozen facts): its deploy units are proxy, mongo, mongo-init, collab and app, and it uses Stripe, Daily.co and model providers', () => {
  const snap = JSON.parse(readFileSync(new URL('./fixtures/architecture/slatebox-main.facts.json', import.meta.url)))
  const model = buildModel({ repo: snap.repo, sha: snap.sha, facts: snap.facts, context: snap.context })
  const ev = model.evidence
  assert.deepEqual([...new Set(ev.services.map((s) => s.name))].sort(), ['app', 'collab', 'mongo', 'mongo-init', 'proxy'])
  const ids = new Set(ev.vendors.map((v) => v.id))
  for (const id of ['stripe', 'daily', 'openai', 'anthropic']) assert.ok(ids.has(id), id)
  assert.ok(ev.vendors.filter((v) => v.category === 'model').length >= 2, 'model providers')
  assert.deepEqual(ev.packages.find((p) => p.dir === 'web/app').entries.map((e) => e.kind), ['meteor-client', 'meteor-server'])
  assert.ok(Object.keys(ev.meteor.collections).length > 50, 'the app\'s Mongo collections, by name')
  assert.ok(model.fileEdges.length > 3000, `${model.fileEdges.length} file imports`)
  // nothing in the snapshot is a value: no key=value, no connection string with a password
  const text = JSON.stringify(snap)
  assert.ok(!/mongodb:\/\/[^"]*:[^"]*@/.test(text) && !/sk_(live|test)_/.test(text))
})
