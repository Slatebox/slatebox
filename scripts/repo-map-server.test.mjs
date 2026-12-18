// /map on the server: one kept map for a repository and commit, the limits, the blocklist, and the pages themselves.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createHash } from 'node:crypto'
import { createWindowQuota } from '../web/app/server/actions/rate-limit.mjs'
import { MAP_QUOTAS, blockedRepos, isBlocked, quotasOf, repoMapOn } from '../web/app/imports/api/common/repo-map/setting.mjs'
import { repoOf } from '../web/app/imports/api/common/repo-map/address.mjs'
import { KEEP, createRepoMaps } from '../web/app/server/repo-map/core.mjs'
import { SourceError } from '../web/app/server/repo-map/git-source.mjs'
import { createMapRoutes, keepPictures } from '../web/app/server/repo-map/routes.mjs'
import { embedPage, indexPage, inlineJson, mapPage, pageHeaders } from '../web/app/server/repo-map/page.mjs'
import { pictureSvg } from '../web/app/server/repo-map/picture.mjs'
import { readMap } from '../web/app/server/repo-map/worker.mjs'
import { openRepo } from '../web/app/server/repo-map/git-source.mjs'
import { createGrowthFunnel } from '../web/app/server/growth/funnel-core.mjs'
import { fakeGitHub, repository } from './lib/fake-git.mjs'

const value = (have, want) => {
  if (want && typeof want === 'object' && !(want instanceof Date)) {
    return Object.entries(want).every(([op, v]) => ({ $exists: () => (have !== undefined) === v, $lt: () => have < v, $gte: () => have >= v, $gt: () => have > v, $ne: () => have !== v, $in: () => v.includes(have) })[op]())
  }
  return want === null ? have === null || have === undefined : have === want
}
const matches = (doc, filter) => Object.entries(filter).every(([k, v]) => (k === '$or' ? v.some((f) => matches(doc, f)) : value(doc[k], v)))
function collection() {
  const docs = new Map()
  const apply = (doc, u) => { Object.assign(doc, u.$set); for (const [k, n] of Object.entries(u.$inc || {})) doc[k] = (doc[k] || 0) + n; return doc }
  const find = (filter) => [...docs.values()].filter((d) => matches(d, filter))
  return {
    docs,
    findOne: async (filter) => structuredClone(find(filter)[0]) ?? null,
    async findOneAndUpdate(filter, update, { upsert } = {}) {
      const doc = find(filter)[0]
      if (doc) return structuredClone(apply(doc, update))
      if (!upsert) return null
      if (docs.has(filter._id)) throw Object.assign(new Error('E11000'), { code: 11000 })
      const made = apply({ _id: filter._id, ...update.$setOnInsert }, update)
      docs.set(made._id, made)
      return structuredClone(made)
    },
    async updateOne(filter, update, { upsert } = {}) { const doc = find(filter)[0]; if (doc) apply(doc, update); else if (upsert) docs.set(filter._id, apply({ _id: filter._id }, update)) },
    async updateMany(filter, update) { for (const d of find(filter)) apply(d, update) },
    async deleteMany(filter) { for (const d of find(filter)) docs.delete(d._id) },
  }
}

const FILES = {
  'README.md': '# Shop\n\nA small shop with a web page and an API.\n',
  'package.json': JSON.stringify({ name: 'shop', workspaces: ['packages/*'] }),
  'packages/web/package.json': JSON.stringify({ name: '@shop/web', dependencies: { react: '1', '@shop/core': '*' } }),
  'packages/web/src/app.jsx': "import React from 'react'\nimport { price } from '@shop/core'\nexport default () => price()\n",
  'packages/api/package.json': JSON.stringify({ name: '@shop/api', dependencies: { express: '4', pg: '8', '@shop/core': '*' } }),
  'packages/api/src/server.js': "import express from 'express'\nimport pg from 'pg'\nimport { price } from '@shop/core'\nconst app = express()\napp.get('/x', () => price(new pg.Pool()))\n",
  'packages/core/package.json': JSON.stringify({ name: '@shop/core' }),
  'packages/core/src/index.js': 'export const price = () => 1\n',
}
const NAME = { owner: 'acme', name: 'shop', repo: 'acme/shop' }
const made = async (files = FILES, at = NAME) => {
  const git = repository(files)
  const post = fakeGitHub({ [at.repo]: git })
  return readMap({ ...at, sha: git.sha, branch: 'main' }, { open: (a, o) => openRepo(a, { ...o, post }), deadline: Date.now() + 5000 })
}
const SHA = (n) => createHash('sha1').update(String(n)).digest('hex')

async function world({ quotas = MAP_QUOTAS, blocked = [], keep = KEEP } = {}) {
  const ready = await made()
  const w = { time: 1_800_000_000_000, sha: SHA(1), heads: 0, scans: 0, fail: null, gate: null, blocked: new Set(blocked), counted: 0 }
  w.rows = collection()
  w.maps = createRepoMaps({
    rows: w.rows, now: () => w.time, keep, quotas: () => quotas, blocked: () => w.blocked, onMade: () => { w.counted += 1 },
    quota: createWindowQuota({ collection: collection(), now: () => w.time }),
    head: async (at) => { w.heads += 1; if (w.fail) throw new SourceError(w.fail); return { ...(w.renamed || at), sha: w.sha, branch: 'main' } },
    scan: async (at) => { w.scans += 1; if (w.gate) await w.gate; return { ...ready, map: { ...ready.map, repo: at.repo, sha: at.sha } } },
  })
  return w
}
const at = (repo) => repoOf(...repo.split('/'))
const settle = () => new Promise((r) => setTimeout(r, 15))

test('the switch: on for a self-hosted server, off on Cloud until turned on, the environment first', () => {
  assert.equal(repoMapOn({}, {}, { cloud: true }), false)
  assert.equal(repoMapOn({}, {}, { cloud: false }), true)
  assert.equal(repoMapOn({}, { repoMap: { on: true } }, { cloud: true }), true)
  assert.equal(repoMapOn({}, { repoMap: { on: false } }, { cloud: false }), false)
  assert.equal(repoMapOn({ SLATEBOX_REPO_MAP: 'off' }, { repoMap: { on: true } }), false)
  assert.equal(repoMapOn({ SLATEBOX_REPO_MAP: '1' }, { repoMap: { on: false } }), true)
  const list = blockedRepos({ SLATEBOX_REPO_MAP_BLOCKED: 'Env/Repo, whole-owner' }, { repoMap: { blocked: ['https://github.com/Acme/Shop', '', null, '<x>'] } })
  assert.deepEqual([...list].sort(), ['acme/shop', 'env/repo', 'whole-owner'])
  assert.ok(isBlocked(list, at('ACME/shop')) && isBlocked(list, at('Whole-Owner/any')) && !isBlocked(list, at('acme/other')))
  assert.deepEqual(quotasOf({ repoMap: { limits: { perDay: 9, perMinute: -1, perAddressHour: 'x' } } }), { ...MAP_QUOTAS, perDay: 9 })
})

test('one reading for a repository and commit, however many ask at once or later', async () => {
  const w = await world()
  const all = await Promise.all(Array.from({ length: 12 }, (_, i) => w.maps.get(at(i % 2 ? 'acme/shop' : 'Acme/Shop'), { address: `a${i}`, waitMs: 1000 })))
  assert.ok(all.every((r) => r.state === 'ready'))
  await w.maps.get(at('acme/shop'))
  assert.deepEqual([w.heads, w.scans, w.counted], [1, 1, 1])
  // a visit later than fresh is answered with the kept map at once, and the repository asked behind it
  w.time += KEEP.fresh + 1
  w.sha = SHA(2)
  assert.equal((await w.maps.get(at('acme/shop'))).value.map.sha, SHA(1))
  await settle()
  assert.equal((await w.maps.get(at('acme/shop'))).value.map.sha, SHA(2))
  assert.equal(w.scans, 2)
  assert.equal([...w.rows.docs.keys()].filter((k) => k.startsWith('map:')).length, 1, 'the commit before is not kept')
})

test('another server reading the same repository: this one waits, and takes over when that one died', async () => {
  const w = await world()
  w.rows.docs.set('repo:acme/shop', { _id: 'repo:acme/shop', repo: 'acme/shop', busyUntil: w.time + 1000 })
  assert.equal((await w.maps.get(at('acme/shop'), { waitMs: 200 })).state, 'working')
  assert.equal(w.heads, 0)
  w.time += 1001
  assert.equal((await w.maps.get(at('acme/shop'), { waitMs: 200 })).state, 'ready')
})

test('limits: new maps for an address and for everyone, questions about unknown names, readings at once', async () => {
  const w = await world({ quotas: { ...MAP_QUOTAS, perAddressHour: 2 } })
  for (const n of [1, 2]) assert.equal((await w.maps.get(at(`acme/r${n}`), { address: 'x', waitMs: 500 })).state, 'ready')
  const third = await w.maps.get(at('acme/r3'), { address: 'x', waitMs: 500 })
  assert.deepEqual([third.state, third.code, third.retryAfter > 0], ['problem', 'many', true])
  assert.equal((await w.maps.get(at('acme/r1'), { address: 'x' })).state, 'ready', 'maps already made still open')
  assert.equal((await w.maps.get(at('acme/r3'), { address: 'y', waitMs: 500 })).state, 'ready', 'another address is not held to it')
  const all = await world({ quotas: { ...MAP_QUOTAS, perMinute: 1 } })
  assert.equal((await all.maps.get(at('acme/r1'), { address: 'x', waitMs: 500 })).state, 'ready')
  assert.equal((await all.maps.get(at('acme/r2'), { address: 'y', waitMs: 500 })).code, 'crowded')
  // names nobody has: each costs GitHub a question, so they are counted too
  const names = await world({ quotas: { ...MAP_QUOTAS, perAddressHour: 2 } })
  names.fail = 'not_found'
  const codes = []
  for (let i = 0; i < 12; i++) codes.push((await names.maps.get(at(`acme/none${i}`), { address: 'x', waitMs: 500 })).code)
  assert.deepEqual([names.heads, codes.at(-1)], [8, 'many'])
  const busy = await world({ keep: { ...KEEP, running: 1 } })
  let open
  busy.gate = new Promise((r) => { open = r })
  const first = busy.maps.get(at('acme/r1'), { address: 'x', waitMs: 1000 })
  await settle()
  assert.equal((await busy.maps.get(at('acme/r2'), { address: 'y', waitMs: 500 })).code, 'crowded')
  open()
  assert.equal((await first).state, 'ready')
})

test('a problem is remembered for a while; a repository that goes private loses its map, a GitHub outage does not take one', async () => {
  const w = await world()
  w.fail = 'not_found'
  for (let i = 0; i < 3; i++) assert.equal((await w.maps.get(at('acme/shop'), { waitMs: 200 })).code, 'not_found')
  assert.equal(w.heads, 1)
  w.fail = null
  w.time += KEEP.wrong.not_found + 1
  assert.equal((await w.maps.get(at('acme/shop'), { waitMs: 500 })).state, 'ready')
  for (const code of ['offline', 'busy', 'failed']) {
    w.fail = code
    w.time += KEEP.fresh + 1
    await w.maps.get(at('acme/shop'))
    await settle()
    assert.equal((await w.maps.get(at('acme/shop'))).state, 'ready', code)
  }
  w.time += KEEP.unchecked
  assert.notEqual((await w.maps.get(at('acme/shop'), { waitMs: 200 })).state, 'ready', 'a week with no word from GitHub: not shown')
  assert.equal(await w.maps.peek(at('acme/shop')), null)
  w.fail = null
  w.time += KEEP.fresh
  assert.equal((await w.maps.get(at('acme/shop'), { waitMs: 500 })).state, 'ready')
  w.fail = 'not_found'
  w.time += KEEP.fresh + 1
  await w.maps.get(at('acme/shop'))
  await settle()
  assert.equal((await w.maps.get(at('acme/shop'))).code, 'not_found')
  assert.equal([...w.rows.docs.keys()].filter((k) => k.startsWith('map:')).length, 0, 'deleted, not hidden')
})

test('a blocked repository: no reading, no page, no badge, no copy, under its old name too, and what was kept is deleted', async () => {
  const w = await world()
  await w.maps.get(at('acme/shop'), { waitMs: 500 })
  w.blocked = new Set(['acme/shop'])
  const before = w.heads
  assert.equal((await w.maps.get(at('Acme/Shop'), { waitMs: 100 })).code, 'blocked')
  assert.equal(await w.maps.peek(at('acme/shop')), null)
  await w.maps.dropBlocked()
  assert.equal([...w.rows.docs.keys()].length, 0)
  w.renamed = at('acme/shop')
  assert.equal((await w.maps.get(at('old/name'), { waitMs: 500 })).code, 'blocked')
  assert.equal(w.heads, before + 1)
  assert.equal(w.scans, 1)
  const owner = await world({ blocked: ['acme'] })
  assert.equal((await owner.maps.get(at('acme/anything'), { waitMs: 100 })).code, 'blocked')
  assert.equal(owner.heads, 0, 'GitHub is not asked about it')
})

function browser(w, options = {}) {
  const counted = []
  const handler = createMapRoutes({ maps: w.maps, origin: () => 'https://box.test', contact: () => 'https://box.test/contact', picture: async () => Buffer.from('png'), blocked: (a) => isBlocked(w.blocked, a), count: (step, kind) => counted.push(kind ? `${step}:${kind}` : step), waitMs: 500, readerMs: 500, stateMs: 500, ...options })
  const open = async (url, { method = 'GET', headers = {} } = {}) => {
    const res = { headers: {}, setHeader(k, v) { this.headers[k.toLowerCase()] = v }, end(body) { this.body = body === undefined ? '' : String(body); this.done() } }
    const done = new Promise((r) => { res.done = r })
    let next = false
    await handler({ method, url, originalUrl: url, headers }, res, () => { next = true; res.done() })
    await done
    return { status: res.statusCode, headers: res.headers, body: res.body, next }
  }
  return { open, counted }
}

test('the pages: the map in the first answer, for a person, a program and a frame', async () => {
  const w = await world()
  const { open, counted } = browser(w)
  const page = await open('/map/acme/shop')
  assert.equal(page.status, 200)
  assert.match(page.body, /<svg[^>]*>.*<g class="rm-box"/s)
  assert.match(page.body, /<title>acme\/shop architecture map<\/title>/)
  assert.match(page.body, /property="og:image" content="https:\/\/box\.test\/map\/acme\/shop\/og\.png\?v=[0-9a-f]{7}"/)
  assert.match(page.body, /not made or endorsed by the owners of acme\/shop/)
  assert.match(page.body, /https:\/\/box\.test\/contact/)
  assert.match(page.body, /github\.com\/acme\/shop\/blob\/[0-9a-f]{40}\/packages\/api\/src\/server\.js#L2/, 'a line links to the file and line that show it')
  assert.match(page.body, /\[!\[Architecture map · Slatebox\]\(https:\/\/box\.test\/map\/acme\/shop\/badge\.svg\)\]\(https:\/\/box\.test\/map\/acme\/shop\)/)
  const policy = page.headers['content-security-policy']
  const script = page.body.match(/<script data-cfasync="false">([\s\S]*?)<\/script>/)[1]
  assert.ok(policy.includes(`script-src 'sha256-${createHash('sha256').update(script).digest('base64')}'`))
  assert.ok(policy.startsWith("default-src 'none'") && policy.includes("frame-ancestors 'none'") && !/script-src[^;]*unsafe/.test(policy))
  assert.equal(page.headers['set-cookie'], undefined)
  const frame = await open('/map/acme/shop/embed?theme=dark')
  assert.match(frame.body, /<html lang="en" data-theme="dark">/)
  assert.ok(frame.headers['content-security-policy'].includes('frame-ancestors *') && !frame.headers['x-frame-options'])
  assert.equal(frame.headers['x-robots-tag'], 'noindex')
  assert.doesNotMatch((await open('/map/acme/shop/embed?theme="><script>')).body, /data-theme="(?!light|dark)/)
  assert.equal((await open('/map/acme/shop', { headers: { 'user-agent': 'Slackbot-LinkExpanding 1.0' } })).status, 200)
  assert.deepEqual(counted, ['map-view:page', 'map-view:embed', 'map-view:embed'])
  const rows = w.rows.docs.size
  for (let i = 0; i < 5; i++) await open('/map/acme/shop')
  assert.equal(w.rows.docs.size, rows, 'a visit stores nothing')
  assert.equal((await open('/map/acme/shop', { method: 'POST' })).status, 405)
  assert.equal((await open('/map/acme/shop', { method: 'HEAD' })).body, '')
})

test('the badge reads nothing and caches; the picture; the state; the copy goes to the app', async () => {
  const w = await world()
  const { open, counted } = browser(w)
  const badge = await open('/map/acme/shop/badge.svg')
  assert.deepEqual([badge.status, badge.headers['content-type'], w.heads], [200, 'image/svg+xml; charset=utf-8', 0])
  assert.match(badge.headers['cache-control'], /public, max-age=\d{4,}/)
  assert.match(badge.body, /Architecture map · Slatebox/)
  assert.deepEqual(counted, ['map-badge'])
  assert.equal((await open('/map/acme/shop/og.png')).headers['content-type'], 'image/png')
  assert.deepEqual(JSON.parse((await open('/map/acme/shop/state')).body), { state: 'ready' })
  const copy = await open('/map/acme/shop/copy')
  assert.deepEqual([copy.next, copy.headers['x-robots-tag']], [true, 'noindex'])
  for (const other of ['/mapped', '/', '/map-x/a/b', '/canvas/map']) assert.equal((await open(other)).next, true, other)
  w.blocked = new Set(['acme'])
  for (const part of ['', '/badge.svg', '/og.png', '/copy', '/embed']) assert.equal((await open(`/map/acme/shop${part}`)).status, 404, part)
})

test('pasting an address, and addresses that are none', async () => {
  const w = await world()
  const { open } = browser(w, { examples: ['acme/example'] })
  assert.equal((await open('/map')).status, 200)
  const go = await open('/map?repo=https%3A%2F%2Fgithub.com%2Facme%2Fshop%2Ftree%2Fmain')
  assert.deepEqual([go.status, go.headers.location], [302, '/map/acme/shop'])
  const wrong = await open('/map?repo=%22%3E%3Cscript%3Ealert(1)%3C%2Fscript%3E')
  assert.equal(wrong.status, 400)
  assert.doesNotMatch(wrong.body, /<script>alert/)
  for (const bad of ['/map/acme', '/map/acme/shop/else', '/map/acme/shop/embed/x', '/map/%2e%2e/x', '/map/a%2fb/c', '/map/acme/..%2f..', '/map//x', '/map/<b>/x']) {
    const page = await open(bad)
    assert.ok(page.next || [404, 400].includes(page.status) || page.status === 200 && page.body.includes('See how any repo'), `${bad} ${page.status}`)
  }
  assert.equal(w.heads, 1, 'the example made behind the page, and nothing for an address that is none')
})

test('while it is made, when it cannot be, and when it is off', async () => {
  const w = await world()
  let go
  w.gate = new Promise((r) => { go = r })
  const { open } = browser(w, { waitMs: 20 })
  const waiting = await open('/map/acme/shop')
  assert.match(waiting.body, /data-wait="\/map\/acme\/shop\/state"/)
  assert.match(waiting.body, /<noscript><meta http-equiv="refresh"/)
  go()
  assert.match((await open('/map/acme/shop/state')).body, /ready/)
  for (const [code, status] of [['not_found', 404], ['empty', 200], ['too_large', 200], ['busy', 503], ['offline', 503], ['failed', 503]]) {
    const other = await world()
    other.fail = code
    const page = await browser(other).open('/map/acme/shop')
    assert.equal(page.status, status, code)
    assert.equal(page.headers['x-robots-tag'], 'noindex')
    assert.match(page.body, /acme\/shop/)
  }
  const off = browser(await world(), { on: () => false })
  assert.equal((await off.open('/map')).status, 404)
  assert.match((await off.open('/map/acme/shop')).body, /turned off on this server/)
  assert.equal((await off.open('/map/acme/shop/badge.svg')).status, 404)
  const many = browser(await world(), { allowed: () => false })
  assert.equal((await many.open('/map/acme/shop')).status, 429)
  const broken = browser({ maps: { get: async () => { throw new Error('secret detail') }, peek: async () => null }, blocked: new Set() })
  const page = await broken.open('/map/acme/shop')
  assert.equal(page.status, 503)
  assert.doesNotMatch(page.body, /secret detail/)
})

test('a renamed repository goes to its new address', async () => {
  const w = await world()
  w.renamed = at('acme/store')
  const { open } = browser(w)
  const page = await open('/map/acme/shop')
  assert.deepEqual([page.status, page.headers.location], [302, '/map/acme/store'])
})

test('hostile names and words never become markup, on any page or picture', async () => {
  const evil = '"><img src=x onerror=alert(1)><!--</script><script>alert(1)</script>'
  const files = {
    'README.md': `# ${evil}\n\n${evil} is a thing that does things for people.\n`,
    'a<script>alert(1)<!--/package.json': JSON.stringify({ name: evil, description: evil, dependencies: { pg: '1' } }),
    'a<script>alert(1)<!--/x.js': "import pg from 'pg'\nimport y from '../b&\"onload=/y.js'\n",
    'b&"onload=/package.json': JSON.stringify({ name: `b${evil}`, description: `javascript:alert(1) ${evil}` }),
    'b&"onload=/y.js': 'export default 1\n',
    'docker-compose.yml': `services:\n  "${evil.replace(/"/g, "'")}":\n    image: postgres\n`,
  }
  const value = await made(files)
  assert.ok(value.layouts, 'it draws something')
  const outs = [mapPage(value, { origin: 'https://box.test', contact: 'https://box.test/c' }), embedPage(value, { origin: 'https://box.test' }), pictureSvg(value, {}), indexPage({ origin: 'https://box.test', wrong: evil })]
  for (const out of outs) {
    assert.doesNotMatch(out, /<img src=x|onerror=alert\(1\)>|<script>alert/)
    // every tag is one of ours
    const tags = new Set([...out.matchAll(/<\/?([a-zA-Z][\w:-]*)/g)].map((m) => m[1].toLowerCase()))
    for (const tag of tags) assert.ok(!['iframe', 'object', 'embed', 'base', 'foreignobject', 'use', 'image'].includes(tag), tag)
  }
  const scripts = [...outs[0].matchAll(/<script\b/g)].length
  assert.equal(scripts, 2, 'the facts and the page script, and no other')
  assert.ok([...outs[0].matchAll(/ href="([^"]*)"/g)].every((m) => /^(https:\/\/(github\.com|box\.test)\/|\/|&)/.test(m[1])), 'no link elsewhere')
  assert.equal(JSON.parse(inlineJson({ a: '</script><!--\u2028' })).a, '</script><!--\u2028')
  assert.doesNotMatch(inlineJson({ a: '</script><!--\u2028' }), /[<>\u2028]/)
  assert.ok(pageHeaders()['Content-Security-Policy'].includes("base-uri 'none'"))
})

test('little or nothing found is said, and such a page asks not to be indexed', async () => {
  const none = await made({ 'README.md': '# Notes\n', 'notes/a.txt': 'x' })
  assert.match(mapPage(none, { origin: 'https://box.test' }), /Nothing to draw yet/)
  const few = await made({ 'README.md': '# One\n', 'index.js': 'console.log(1)\n', 'package.json': '{"name":"one"}' })
  const page = mapPage(few, { origin: 'https://box.test' })
  if (few.layouts) assert.match(page, /found only|too little to draw/)
  assert.match(page, /<meta name="robots" content="noindex">/)
})

test('a picture is drawn once for a commit, and again after a failure', async () => {
  let drawn = 0
  const picture = keepPictures(async () => { drawn += 1; if (drawn === 1) throw new Error('x'); return Buffer.from('p') }, { keep: 2 })
  const v = (sha) => ({ map: { repo: 'a/b', sha } })
  await assert.rejects(picture(v('1')))
  await Promise.all([picture(v('1')), picture(v('1')), picture(v('1'))])
  assert.equal(drawn, 2)
})

test('counted by the day with no account and no repository name; a badge though a program fetches it; not when asked not to', async () => {
  const bumps = []
  const days = { updateOne: async (filter, update) => { bumps.push({ ...filter, ...update.$setOnInsert, ...update.$set }) }, findOneAndUpdate: async (filter) => { bumps.push(filter) } }
  const none = { insertOne: async (row) => { bumps.push(row) }, findOne: async () => null, updateOne: async () => ({}), find: () => ({ toArray: async () => [] }) }
  const growth = createGrowthFunnel({ events: none, days, people: none, signups: none, io: {}, on: () => true })
  const camo = { 'user-agent': 'github-camo (876de43e)' }
  assert.equal(await growth.anonymousStep({ step: 'map-badge', headers: camo }), true)
  assert.equal(await growth.anonymousStep({ step: 'map-view', kind: 'page', headers: { 'user-agent': 'Mozilla/5.0 (Macintosh) AppleWebKit/537.36 Chrome/131 Safari/537.36' } }), true)
  assert.equal(await growth.anonymousStep({ step: 'map-view', kind: 'page', headers: { 'user-agent': 'Googlebot/2.1' } }), false)
  assert.equal(await growth.anonymousStep({ step: 'map-view', kind: 'page', headers: { 'sec-gpc': '1' } }), false)
  assert.equal(await growth.anonymousStep({ step: 'map-made' }), true)
  await growth.anonymousStep({ step: 'map-view', kind: 'acme/shop' })
  assert.doesNotMatch(JSON.stringify(bumps), /acme|shop/)
})
