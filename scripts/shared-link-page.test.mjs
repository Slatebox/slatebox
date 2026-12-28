// The page of a shared link (server/shared-links/page.mjs): the drawing first and nothing over it, one bar with what the
// link really gives, no app code, and words that cannot become markup.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { Agent, request } from 'node:http'
import { pageHeaders, pageOf, sayPage, sharedPage } from '../web/app/server/shared-links/page.mjs'
import { mongoUnavailable } from './rooms-mongo.mjs'
import { makeLinksWorld, person } from './shared-links-world.mjs'

const skip = mongoUnavailable()
const ORIGIN = 'https://slatebox.test'
const ID = 'AbCdEfGhJkLmNpQrStWxYz'
const STEPS = [{ kicker: 'Start', caption: 'How it works' }]
const link = (extra = {}) => ({ _id: ID, forms: ['view', 'png', 'svg', 'pdf', 'present', 'pptx'], version: 2, copy: true, agentMade: false, endsAt: null, ...extra })
const version = (extra = {}) => ({ name: 'Checkout', page: { words: ['Web shop', 'Ledger'], steps: STEPS }, background: '#fffbe8', files: { png: { width: 2000, height: 800 } }, ...extra })
const show = (options = {}) => sharedPage(pageOf({ link: link(options.link), version: version(options.version), copy: true, origin: ORIGIN, ...options.page }))
const at = (html, text) => { const i = html.indexOf(text); assert.notEqual(i, -1, `${text} is on the page`); return i }

test('the drawing comes first, then one bar: Present, Download, a copy of one\'s own', () => {
  const html = show()
  const order = [`<img src="/s/${ID}/diagram.png?v=2"`, '<div class="bar"', '<h1>Checkout</h1>', `href="/s/${ID}/present">Present<`, '>Download<', `href="/s/${ID}/copy?ref=viewer-copy&#38;from=link"`.replace('&#38;', '&amp;'), '<footer'].map((text) => at(html, text))
  assert.deepEqual(order, [...order].sort((a, b) => a - b))
  assert.equal(html.match(/class="bar"/g).length, 1, 'one bar')
  assert.equal(html.match(/class="do first"/g).length, 1, 'one button stands out')
  assert.match(html, />Make your own copy<\/a>/)
  for (const file of ['diagram.png?dl=1', 'diagram.svg?dl=1', 'diagram.pdf?dl=1', 'slides.pptx']) at(html, `href="/s/${ID}/${file}"`)
  assert.match(html, /style="background:#fffbe8"/, 'the drawing stands on its own ground')
  assert.match(html, /<li>Web shop<\/li><li>Ledger<\/li>/, 'its words are text')
  assert.match(html, /<li>Start: How it works<\/li>/)
  assert.doesNotMatch(html, /dialog|popup|<script(?! data-cfasync="false">)|\.js"/i, 'nothing opens by itself, and none of the app')
  assert.ok(Buffer.byteLength(html) < 20_000, `${Buffer.byteLength(html)} bytes before it is packed`)
})

test('the bar offers only what the link gives', () => {
  const start = show({ link: { copy: false, agentMade: true }, page: { copy: false, start: true } })
  assert.match(start, /href="\/new\?ref=viewer-copy&amp;from=agentlink"[^>]*>Start your own slate</)
  assert.doesNotMatch(start, /Make your own copy|\/copy/)

  const plain = show({ page: { copy: false, start: false } })
  assert.doesNotMatch(plain, /Make your own copy|Start your own slate/, 'a self-hosted server offers neither')
  assert.match(plain, /class="do first" href="[^"]*\/present"/, 'then Present stands out')

  const one = show({ link: { forms: ['view', 'png'] } })
  assert.match(one, /class="do" href="[^"]*diagram\.png\?dl=1"[^>]*>Download PNG</, 'one file is a button, not a menu')
  assert.doesNotMatch(one, /class="files"|\/present|The presentation/)

  const bare = show({ link: { forms: ['view'] }, page: { copy: false } })
  assert.doesNotMatch(bare, /<nav|Download/)
})

test('Report and an end date are in the foot when there is one', () => {
  assert.doesNotMatch(show(), />Report<|works until/)
  const html = show({ link: { endsAt: new Date('2027-03-02T00:00:00Z') }, page: { report: 'https://slatebox.com/contact/' } })
  assert.match(html, /<a href="https:\/\/slatebox\.com\/contact\/"[^>]*>Report<\/a>/)
  assert.match(html, /This link works until March 2, 2027/)
})

test('a name, a word or a color from the slate stays text', () => {
  const bad = '"><script>alert(1)</script><img src=x onerror=alert(1)>'
  const html = show({ version: { name: bad, page: { words: [bad], steps: [{ kicker: bad, caption: bad }] }, background: 'red;background:url(https://evil.test/a.png)' } })
  assert.equal(html.match(/<script/g).length, 1)
  assert.equal(html.match(/<img/g).length, 1)
  assert.doesNotMatch(html, /evil\.test/)
  assert.match(html, /style="background:#fff"/)
})

test('the one script is the one the policy allows, and nothing may be loaded from elsewhere', () => {
  for (const html of [show(), sayPage('This link was turned off.')]) {
    const [, script] = html.match(/<script data-cfasync="false">([\s\S]*)<\/script>/)
    const policy = pageHeaders()['Content-Security-Policy']
    assert.ok(policy.includes(`script-src 'sha256-${createHash('sha256').update(script).digest('base64')}'`))
    assert.doesNotThrow(() => new Function(script)) // eslint-disable-line no-new-func
    assert.match(policy, /default-src 'none'/)
    assert.doesNotMatch(policy, /https?:|\*|unsafe-eval/)
  }
})

test('the page asks whether a file is made before it saves it, and that is not counted as a download', { skip }, async (t) => {
  const world = await makeLinksWorld(t)
  const server = await world.server({ routes: { waitMs: 1 } })
  const { _id } = await server.links.share(person('owner'), await world.slate())
  let status
  for (let i = 0; i < 100 && status !== 204; i += 1) {
    status = (await server.get(`/s/${_id}/slides.pptx?ready=1`, { headers: { accept: '*/*' } })).status
    assert.ok([202, 204].includes(status), String(status))
    if (status === 202) await new Promise((resolve) => { setTimeout(resolve, 100) })
  }
  assert.equal(status, 204)
  assert.deepEqual(world.counted.filter(([step]) => step === 'link-file'), [])
  assert.equal((await server.get(`/s/${_id}/slides.pptx`)).headers.get('content-type'), 'application/vnd.openxmlformats-officedocument.presentationml.presentation')
  assert.equal(world.counted.filter(([step]) => step === 'link-file').length, 1)
  await server.links.turnOff(person('owner'), _id)
  assert.equal((await server.get(`/s/${_id}/diagram.pdf?ready=1`)).status, 410)
})

test('present and copy are the app\'s pages, and only where the link gives them', { skip }, async (t) => {
  const world = await makeLinksWorld(t)
  const [cloud, own] = [await world.server(), await world.server({ copies: () => false })]
  const link = await cloud.links.share(person('owner'), await world.slate(), { copy: true, forms: ['view', 'png'] })
  const get = async (server, part) => { const response = await server.get(`/s/${link._id}/${part}`); return [response.status, /the app/.test(await response.text())] }
  assert.deepEqual(await get(cloud, 'copy'), [200, true])
  assert.deepEqual(await get(cloud, 'present'), [404, false], 'it has no presentation in it')
  assert.deepEqual(await get(own, 'copy'), [404, false], 'no copies on a self-hosted server')
  assert.doesNotMatch(await (await own.get(`/s/${link._id}`)).text(), /Make your own copy/)
  await assert.rejects(own.links.share(person('owner'), await world.slate(), { copy: true }), { status: 409, code: 'copy_off' })
  assert.equal((await own.links.share(person('owner'), await world.slate(), {})).copy, false)
  const response = await cloud.get(`/s/${link._id}`)
  assert.match(response.headers.get('x-robots-tag'), /noindex/)
})

test('five hundred people opening the page never read the slate, its picture or its presentation; a drawing is made by none', { skip }, async (t) => {
  const world = await makeLinksWorld(t)
  const server = await world.server()
  const { _id } = await server.links.share(person('owner'), await world.slate())
  world.asked.length = 0
  // 500 opens over 20 connections that are kept: a computer has only so many ports
  const kept = new Agent({ keepAlive: true, maxSockets: 20 })
  t.after(() => kept.destroy())
  const visit = () => new Promise((resolve, reject) => {
    request(`${server.base}/s/${_id}`, { agent: kept, headers: { accept: 'text/html' } }, async (response) => { let html = ''; for await (const part of response) html += part; resolve([response.statusCode, html]) }).on('error', reject).end()
  })
  const pages = (await Promise.all(Array.from({ length: 20 }, async () => { const seen = []; for (let i = 0; i < 25; i += 1) seen.push(await visit()); return seen }))).flat()
  assert.equal(pages.length, 500)
  assert.ok(pages.every(([status, html]) => status === 200 && html === pages[0][1]))
  assert.match(pages[0][1], /<li>Payments<\/li>[\s\S]*<li>Then: Payments charge the card<\/li>/)
  assert.ok(world.asked.length > 0 && world.asked.length <= 10, `${world.asked.length} reads for 500 opens`)
  assert.deepEqual([...new Set(world.asked.flat())].sort(), ['_id', 'background', 'files', 'name', 'page'], 'only what the page shows')
  assert.equal(world.drawings, 0)
  // sharing it again is seen at the next open, and off at the next one
  await world.db.collection('slates').updateOne({ shareId: 'plan' }, { $set: { 'nodes.1.options.text': 'Refunds' }, $inc: { revision: 1 } })
  await server.links.share(person('owner'), await world.slate())
  assert.match(await (await server.get(`/s/${_id}`)).text(), /<li>Refunds<\/li>/)
  await server.links.turnOff(person('owner'), _id)
  assert.equal((await server.get(`/s/${_id}`)).status, 410)
})
