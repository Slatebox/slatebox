// A class behind one school address downloads its certificates together (the letters walk, 2026-12-28: the 13th PDF in a
// minute read "Too many requests"). Requests count per certificate, with a much higher limit for an address; the drawing
// goes through a short line that keeps what it made, so whoever is early waits a moment and gets the file.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createBudget, mountAttestationRoutes } from '../web/app/server/attestations/routes.mjs'
import { createFileLine } from '../web/app/server/attestations/file-line.mjs'
import { loadFaces } from '../web/app/server/learn/course-og.mjs'

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')
const record = (n, more = {}) => ({
  kind: 'certificate', certificateId: `cert${n}`, learner: { name: `Student ${n}` }, course: { projectId: 'p', title: 'Data safety', version: 1 }, badge: { name: 'Data safety', color: '#2b6cb0' },
  checks: [], issuer: 'School', issuedBy: { name: 'School' }, issuedAt: '2026-12-27T10:00:00Z', verifyUrl: `https://app.example/verify/cert${n}`, badgeUrls: {}, chainOk: true, ...more,
})
const soon = (ms = 1) => new Promise((done) => { setTimeout(done, ms) })

function server({ people = 40, addressOf = () => '10.0.0.1', budget = createBudget(), ...more } = {}) {
  const map = new Map(), rows = new Map(Array.from({ length: people }, (_, i) => [`cert${i}`, record(i)]))
  const read = { whole: 0, one: 0 }
  const drawn = { pictures: 0, together: 0, most: 0 }
  mountAttestationRoutes({ get: (path, handler) => map.set(path, handler) }, {
    attestations: { get: async () => { throw Object.assign(new Error('nope'), { status: 404 }) } },
    certificates: { publicRecord: async (id) => { read.whole += 1; return rows.get(id) ?? null }, fileRecord: async (id) => { read.one += 1; return rows.get(id) ?? null }, forPicture: async (id) => (rows.has(id) ? { record: rows.get(id), name: rows.get(id).learner.name } : null) }, addressOf, budget, nonce: () => 'n', log: () => {},
    certificatePng: async () => { drawn.pictures += 1; drawn.together += 1; drawn.most = Math.max(drawn.most, drawn.together); await soon(3); drawn.together -= 1; return PNG }, badgePng: async () => PNG, ...more,
  })
  const call = async (path, params, headers = {}, query = {}) => {
    const res = { headers: {}, statusCode: 0, body: null }
    Object.assign(res, {
      setHeader: (k, v) => { res.headers[k] = v }, set: (h) => Object.assign(res.headers, h), status: (code) => { res.statusCode = code; return res },
      json: (body) => { res.body = body; return res }, send: (body) => { res.body = body; return res }, type: () => res, end: () => res,
    })
    await map.get(path)({ params, query, headers }, res)
    return res
  }
  return { call, rows, drawn, read }
}

test('forty people behind one address open their certificate and press PDF and PNG twice within a minute: each gets every file', async () => {
  const { call, drawn } = server()
  const answers = await Promise.all(Array.from({ length: 40 }, async (_, i) => {
    const id = `cert${i}`, out = [await call('/verify/:id', { id }), await call('/verify/:id/certificate.:ext', { id, ext: 'svg' })]
    for (let press = 0; press < 2; press++) for (const ext of ['pdf', 'png']) out.push(await call('/verify/:id/certificate.:ext', { id, ext })) // eslint-disable-line no-await-in-loop
    return out
  }))
  assert.deepEqual([...new Set(answers.flat().map((a) => a.statusCode))], [200])
  assert.ok(answers.every((a) => String(a[2].body.subarray(0, 5)) === '%PDF-' && a[2].body === a[4].body && a[5].body === PNG), 'each their own file, the second press the kept one')
  assert.equal(new Set(answers.map((a) => a[2].body)).size, 40)
  assert.equal(drawn.pictures, 40, 'each picture drawn once')
  assert.ok(drawn.most <= 3, `${drawn.most} pictures drawn at a time`)
})

test('a certificate file reads its own certificate alone: the course\'s whole chain is for the page and the JSON that speak of it', async () => {
  const { call, read } = server({ people: 1 })
  for (const ext of ['svg', 'pdf', 'png']) assert.equal((await call('/verify/:id/certificate.:ext', { id: 'cert0', ext })).statusCode, 200) // eslint-disable-line no-await-in-loop
  for (const ext of ['svg', 'png']) assert.equal((await call('/verify/:id/badge.:ext', { id: 'cert0', ext })).statusCode, 200) // eslint-disable-line no-await-in-loop
  assert.deepEqual(read, { whole: 0, one: 5 })
  await call('/verify/:id', { id: 'cert0' }); await call('/verify/:id.json', { id: 'cert0' })
  assert.deepEqual(read, { whole: 2, one: 5 })
})

test('the page and the JSON, which read a whole chain, keep the address limit they had', async () => {
  const { call } = server({ people: 200 })
  const codes = []
  for (let i = 0; i < 130; i++) codes.push((await call(i % 2 ? '/verify/:id' : '/verify/:id.json', { id: `cert${i}` })).statusCode) // eslint-disable-line no-await-in-loop
  assert.deepEqual([codes.slice(0, 120).every((c) => c === 200), codes.slice(120).every((c) => c === 429)], [true, true])
  // and they do not take from the files of the same address
  assert.equal((await call('/verify/:id/certificate.:ext', { id: 'cert150', ext: 'pdf' })).statusCode, 200)
})

test('one certificate asked for over and over is still held, and says when to come back; a browser is told in a page that comes back by itself', async () => {
  const { call } = server()
  const codes = []
  for (let i = 0; i < 130; i++) codes.push((await call('/verify/:id/certificate.:ext', { id: 'cert1', ext: 'svg' })).statusCode) // eslint-disable-line no-await-in-loop
  assert.deepEqual([codes.slice(0, 120).every((c) => c === 200), codes.at(-1)], [true, 429])
  const held = await call('/verify/:id/certificate.:ext', { id: 'cert1', ext: 'pdf' }, { accept: 'text/html,*/*' })
  assert.equal(held.statusCode, 429)
  assert.ok(Number(held.headers['Retry-After']) > 0 && Number(held.headers.Refresh) > 0, JSON.stringify(held.headers))
  assert.match(held.body, /comes by itself/)
  // and nobody else behind that address is
  assert.equal((await call('/verify/:id/certificate.:ext', { id: 'cert2', ext: 'svg' })).statusCode, 200)
})

test('one address cannot ask without end, whatever it asks for', async () => {
  const { call } = server({ people: 2 })
  let held = 0
  for (let i = 0; i < 1300; i++) if ((await call('/verify/:id', { id: `made-up-${i}` })).statusCode === 429) held += 1 // eslint-disable-line no-await-in-loop
  assert.ok(held >= 600, `${held} of 1,300 held`)
})

test('the line: turns go round between addresses, a busy renderer is asked again, a long line or a wait too long says busy, somebody who has gone is not drawn for', async () => {
  let now = 0
  const line = createFileLine({ atOnce: 1, most: 6, waitMs: 1000, pauseMs: 1, now: () => now })
  const order = [], gate = {}
  const first = line.get('a0', () => new Promise((done) => { gate.open = done }), { who: 'a' })
  const rest = [['a1', 'a'], ['a2', 'a'], ['b1', 'b']].map(([key, who]) => line.get(key, async () => { order.push(key); return key }, { who }))
  gate.open('x'); await Promise.all([first, ...rest])
  assert.deepEqual(order, ['b1', 'a1', 'a2'], 'b is not behind all of a')
  // a renderer that is busy twice
  let tries = 0
  assert.equal(await line.get('c', async () => { tries += 1; if (tries < 3) throw Object.assign(new Error('x'), { code: 'busy' }); return 'made' }, { who: 'c' }), 'made')
  // too long a line
  const stuck = line.get('d0', () => new Promise((done) => { gate.open = done }), { who: 'd' })
  let gone = false
  const waiting = Array.from({ length: 6 }, (_, i) => line.get(`d${i + 1}`, async () => { order.push(`d${i + 1}`); return i }, { who: 'd', left: () => i === 0 && gone }).then(() => 'made', (error) => error.code))
  await assert.rejects(line.get('d9', async () => 1, { who: 'd' }), { code: 'busy' })
  gone = true; now = 500; gate.open('x'); await stuck
  assert.deepEqual(await Promise.all(waiting), ['gone', 'made', 'made', 'made', 'made', 'made'])
  assert.ok(!order.includes('d1'))
  // a wait too long
  const slow = line.get('e0', () => new Promise((done) => { gate.open = done }), { who: 'e' }), late = line.get('e1', async () => 1, { who: 'e' }).catch((error) => error.code)
  now = 5000; gate.open('x'); await slow
  assert.equal(await late, 'busy')
  // an error is never kept
  await assert.rejects(line.get('f', async () => { throw new Error('no') }, { who: 'f' }), /no/)
  assert.equal(await line.get('f', async () => 'yes', { who: 'f' }), 'yes')
})

test('what the line keeps: the same file for a while, by what stands on it; never more than its room', async () => {
  let now = 0, made = 0
  const line = createFileLine({ keepMs: 1000, keepBytes: 100, now: () => now })
  const file = (size) => async () => { made += 1; return Buffer.alloc(size) }
  const one = await line.get('a', file(60), {})
  assert.equal(await line.get('a', file(60), {}), one)
  await line.get('b', file(60), {}); await line.get('a', file(60), {})
  assert.equal(made, 3, 'b took the room of a')
  now = 2000; await line.get('a', file(60), {})
  assert.equal(made, 4)
  // a record that changed (its holder's name, its state) is another file
  const { call, rows } = server({ people: 1 })
  const ask = () => call('/verify/:id/certificate.:ext', { id: 'cert0', ext: 'pdf' })
  const before = (await ask()).body
  rows.set('cert0', record(0, { learner: { name: 'New Name' } }))
  assert.notEqual((await ask()).body, before)
  rows.set('cert0', record(0, { revoked: true }))
  assert.equal((await ask()).statusCode, 410, 'a revoked one is never given out of the line')
})

test('PDFs are kept apart from pictures: any number of pictures leaves the PDFs that were made', async () => {
  let made = 0
  const line = createFileLine({ keepBytes: 100, keepPdfBytes: 100 })
  const file = (size) => async () => { made += 1; return Buffer.alloc(size) }
  const pdf = await line.get('pdf', file(60), { pdf: true })
  for (let i = 0; i < 20; i++) await line.get(`picture ${i}`, file(60), {}) // eslint-disable-line no-await-in-loop
  assert.equal(await line.get('pdf', file(60), { pdf: true }), pdf)
  assert.equal(made, 21)
  await line.get('pdf 2', file(60), { pdf: true })
  assert.notEqual(await line.get('pdf', file(60), { pdf: true }), pdf, 'and they have a room of their own, no larger')
})

test('an address has so many files newly drawn a minute; files kept already, and other addresses, are not counted', async () => {
  let now = 0
  const line = createFileLine({ newPdfsEach: 3, newEach: 2, now: () => now })
  const ask = (key, more) => line.get(key, async () => Buffer.from(key), { who: 'a', ...more }).then(String, (error) => error.code)
  const all = async (keys, more) => { const out = []; for (const key of keys) out.push(await ask(key, more)); return out } // eslint-disable-line no-await-in-loop, no-restricted-syntax
  assert.deepEqual(await all(['1', '2', '1', '2', '3', '4', '5', '1'], { pdf: true }), ['1', '2', '1', '2', '3', 'often', 'often', '1'])
  assert.deepEqual(await all(['p1', 'p2', 'p3']), ['p1', 'p2', 'often'], 'pictures are counted by themselves')
  assert.deepEqual(await all(['4', 'p3'], { who: 'b' }), ['4', 'p3'])
  now = 60_001
  assert.deepEqual(await all(['6', 'p4'], { pdf: true }), ['6', 'p4'])
})

test('one address that knows 95 certificates cannot keep the server drawing; a class of forty has every file, on both papers, within the minute', async () => {
  const papers = ['letter', 'a4']
  let address = 'one', pdfs = 0
  const { call, drawn } = server({ people: 95, addressOf: () => address, files: createFileLine({ pauseMs: 1 }), sharePng: async () => PNG, faces: loadFaces(), certificatePdf: async (record) => { pdfs += 1; return Buffer.from(`%PDF- ${record.certificateId}`) } })
  const file = async (n, ext, paper) => (await call('/verify/:id/certificate.:ext', { id: `cert${n}`, ext }, {}, { paper })).statusCode
  const round = async () => { const codes = []; for (let n = 0; n < 95; n++) for (const paper of papers) for (const ext of ['pdf', 'png']) codes.push(await file(n, ext, paper)); return codes } // eslint-disable-line no-await-in-loop, no-restricted-syntax
  const codes = await round()
  assert.ok(drawn.pictures <= 130 && pdfs <= 90, `${drawn.pictures} pictures and ${pdfs} PDFs in a minute`)
  assert.deepEqual([...new Set(codes)].sort(), [200, 429])
  // a class behind another address, at the same time: the page, both files on both papers, the badge and the share card
  address = 'school'
  const got = await Promise.all(Array.from({ length: 40 }, async (_, n) => {
    const id = `cert${n}`, out = [(await call('/verify/:id', { id })).statusCode, (await call('/verify/:id/badge.:ext', { id, ext: 'png' })).statusCode, (await call('/verify/:id/share.png', { id })).statusCode]
    for (const paper of papers) for (const ext of ['pdf', 'png']) out.push(await file(n, ext, paper)) // eslint-disable-line no-await-in-loop, no-restricted-syntax
    return out
  }))
  assert.deepEqual([...new Set(got.flat())], [200])
})
