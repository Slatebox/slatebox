// The unsubscribe link in a tip stops the tips to that address, whichever account has it now, also after the account the
// tip was for is gone; nothing is kept for that, the link carries it. The tip is a real one: opted in, sent by the
// worker, its link read from the email and pressed on the real page.
// Run: node --import ./scripts/one-engine.mjs --test scripts/tips-unsubscribe.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { createMemoryDb } from './fakes/mongo-memory.mjs'
import { makeTips } from '../web/app/server/tips/worker.mjs'
import { unsubscribeHandler } from '../web/app/server/tips/unsubscribe.mjs'
import { createUnsubscribeCodes } from '../web/app/server/tips/unsubscribe-code.mjs'
import { createSignupKeys } from '../web/app/server/growth/signup-keys.mjs'
import { CARDS, HOUR } from '../web/app/server/tips/series.mjs'
import { SETS } from '../web/app/server/tips/features.mjs'
import { renderTip } from '../web/app/server/tips/mail.mjs'

const MASTER = Buffer.alloc(32, 7)
const keyOf = (address) => createSignupKeys(MASTER)({ emails: [{ address }] })[0]
const CLICK = { 'sec-fetch-user': '?1', 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'document' }
const ADDRESS = 'sam@real.org'

// Sam's account opted in and was sent a tip; `link` is the unsubscribe code in it.
async function world() {
  const rows = createMemoryDb().personalizedTips
  // the worker reads its queue with `for await`, as the driver's cursors allow
  const { find } = rows
  rows.find = (...given) => { const cursor = find.apply(rows, given); return Object.assign(cursor, { async* [Symbol.asyncIterator]() { yield* await cursor.toArray() } }) }
  const accounts = { sam: ADDRESS, other: 'other@real.org' }
  const sent = []
  const clock = { t: Date.UTC(2026, 11, 28) }
  const tips = makeTips({
    rows, live: () => true, clock: () => clock.t, arm: () => 'mail', address: 'Example Street 1', codes: createUnsubscribeCodes(MASTER),
    account: async (id) => (accounts[id] ? { identity: keyOf(accounts[id]), to: accounts[id] } : null),
    state: async () => ({}), owned: async () => null,
    send: async (to, mail) => { sent.push({ to, ...mail }) },
  })
  const page = unsubscribeHandler(tips.unsubscribe)
  const press = async (code, req) => {
    const res = { statusCode: 200, setHeader() {}, end(html) { this.html = html } }
    await page({ url: `/${code}`, ...req }, res)
    return { status: res.statusCode, html: String(res.html ?? '').replace(/nonce-?="?[\w+/=]+/g, '') }
  }
  const on = async (id) => { const row = await rows.findOne({ _id: id }); return Boolean(row && !row.stopped) }
  const tick = async () => { clock.t += HOUR; await tips.tick() }
  assert.equal(await tips.preference('sam', true), 'joined')
  assert.equal(await tips.preference('other', true), 'joined')
  await tick()
  const mail = sent.find((one) => one.to === ADDRESS)
  const link = /tips-off\/([^>]+)>/.exec(mail.headers['List-Unsubscribe'])[1]
  // Sam's account goes, and its row with it; a new account has the address and says yes to tips
  const again = async () => {
    await tips.forget('sam')
    delete accounts.sam
    accounts.sam2 = ADDRESS
    assert.equal(await tips.preference('sam2', true), 'joined')
  }
  return { rows, tips, sent, mail, link, press, on, tick, again, accounts }
}
const click = { method: 'GET', headers: CLICK }
const oneClick = { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' } }

test('the link carries the address only as its key, signed, the same in the email\'s header, button and text', async () => {
  const { mail, link } = await world()
  assert.match(link, /^[a-f0-9]{48}-[a-f0-9]{32}-[a-f0-9]{32}$/)
  assert.ok(link.includes(keyOf(ADDRESS)))
  for (const part of [mail.html, mail.text, mail.headers['List-Unsubscribe']]) assert.ok(part.includes(`/tips-off/${link}`) && !part.includes(ADDRESS))
  assert.match(readFileSync(new URL('../web/app/server/tips/meteor.js', import.meta.url), 'utf8'), /codes: createUnsubscribeCodes\(loadMasterKey\(\)\?\.key\)/)
})

test('every combination a tip can have carries that link and no other; a preview has none', async () => {
  const { link } = await world()
  const linksOf = (part) => [...part.matchAll(/\/tips-off\/([a-f0-9-]+)/g)].map((found) => found[1])
  for (const [key, [lead, ...rest]] of Object.entries(SETS)) {
    if (!CARDS[key].preview) {
      for (const a of rest) {
        for (const b of rest) {
          if (a !== b) {
            const mail = renderTip({ key, ids: [lead, a, b], link: 'c'.repeat(48), remove: link, address: 'Example Street 1' })
            for (const part of [mail.html, mail.text, mail.headers['List-Unsubscribe']]) assert.deepEqual(linksOf(part), [link], `${lead}, ${a}, ${b}`)
          }
        }
      }
    }
    // what an administrator sees of it, and what a mail program would get from that
    const shown = renderTip({ key, address: 'Example Street 1', preview: true })
    assert.deepEqual(linksOf(JSON.stringify(shown)), [], `${key}: a preview unsubscribes nobody`)
  }
})

test('while the campaign is off nothing is sent, reviewed or written, also to someone who said yes before', async () => {
  const { rows } = await world()
  const before = await rows.find({}).toArray()
  const did = []
  const off = makeTips({
    rows, live: () => false, clock: () => Date.UTC(2027, 0, 3), address: 'Example Street 1', codes: createUnsubscribeCodes(MASTER),
    account: async () => ({ identity: keyOf(ADDRESS), to: ADDRESS }), state: async () => ({}), owned: async () => null,
    send: async () => { did.push('sent') }, review: async () => { did.push('reviewed') },
  })
  await off.tick()
  assert.equal(await off.preference('new', true), null, 'nobody can join')
  assert.deepEqual(did, [])
  assert.deepEqual(await rows.find({}).toArray(), before)
})

for (const [name, req] of [['pressed on the page', click], ['the one-click request of a mail program', oneClick]]) {
  test(`${name}: an old account's link stops the tips of whoever has the address now, and only theirs`, async () => {
    const w = await world()
    await w.again()
    const { status, html } = await w.press(w.link, req)
    assert.deepEqual([status, /You’re unsubscribed/.test(html)], [200, true])
    assert.deepEqual([await w.on('sam2'), await w.on('other')], [false, true])
    const before = w.sent.length
    await w.tick()
    assert.equal(w.sent.slice(before).filter((mail) => mail.to === ADDRESS).length, 0, 'no further tip to the address')
  })
}

test('a changed or invented link does nothing, and answers the same whether or not anyone has the address', async () => {
  const w = await world()
  await w.again()
  const [token, , signature] = w.link.split('-')
  const invented = '0'.repeat(48)
  const answers = []
  for (const code of [`${token}-${keyOf('other@real.org')}-${signature}`, `${token}-${keyOf('nobody@real.org')}-${signature}`, `${invented}-${keyOf(ADDRESS)}-${signature}`,
    `${token}-${keyOf(ADDRESS)}-${'0'.repeat(32)}`, `${invented}-${keyOf('nobody@real.org')}-${'0'.repeat(32)}`]) {
    for (const req of [click, oneClick]) answers.push(JSON.stringify(await w.press(code, req)))
  }
  assert.equal(new Set(answers).size, 1, 'one answer to all of them')
  assert.match(answers[0], /"status":404.*This link doesn’t work/)
  assert.deepEqual([await w.on('sam2'), await w.on('other')], [true, true])
  // and a signed one says the same for an address nobody has any more
  const had = await w.press(w.link, click)
  await w.tips.forget('sam2')
  assert.deepEqual(await w.press(w.link, click), had)
  // without the server's key no signed link is ours
  assert.equal(createUnsubscribeCodes(null).read(w.link), null)
})

test('it only ever turns tips off: no row is made, none is turned on, and nothing but tips is written', async () => {
  const w = await world()
  // every write a press makes: an end to rows that are there, never one made for it (no upsert)
  const writes = []
  for (const name of ['updateOne', 'updateMany', 'insertOne', 'deleteOne', 'deleteMany', 'replaceOne', 'findOneAndUpdate']) {
    const real = w.rows[name]
    w.rows[name] = (...given) => { writes.push([name, ...given]); return real.apply(w.rows, given) }
  }
  await w.press(w.link, click)
  assert.deepEqual(writes.map(([name]) => name), ['updateOne', 'updateMany'])
  for (const [, query, update, options] of writes) {
    assert.deepEqual([query.stopped, Object.keys(update.$set), Object.keys(update.$unset), options], [{ $exists: false }, ['stopped', 'reason'], ['due', 'identity'], undefined])
  }
  const stopped = await w.rows.find({}).toArray()
  await w.press(w.link, click)
  await w.press(w.link, oneClick)
  assert.deepEqual(await w.rows.find({}).toArray(), stopped, 'pressed again: nothing changes')
  await w.tips.forget('sam')
  await w.press(w.link, click)
  assert.deepEqual((await w.rows.find({}).toArray()).map((row) => row._id), ['other'], 'no row for an address without one')
})

test('a link whose enrollment is still there works as before, also one with only its token', async () => {
  for (const pick of [(link) => link, (link) => link.split('-')[0]]) {
    const w = await world()
    assert.match((await w.press(pick(w.link), click)).html, /You’re unsubscribed/)
    const row = await w.rows.findOne({ _id: 'sam' })
    assert.deepEqual([Boolean(row.stopped), row.reason, row.due], [true, 'unsubscribe', undefined])
    assert.equal(await w.on('other'), true)
  }
})

test('a yes given after the link was pressed counts', async () => {
  const w = await world()
  await w.tips.forget('sam')
  delete w.accounts.sam
  await w.press(w.link, click)
  w.accounts.sam2 = ADDRESS
  assert.equal(await w.tips.preference('sam2', true), 'joined')
  const before = w.sent.length
  await w.tick()
  assert.deepEqual(w.sent.slice(before).filter((mail) => mail.to === ADDRESS).length, 1, 'their tip goes out')
})
