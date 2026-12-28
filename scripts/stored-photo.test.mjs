// /stored-photo?of=<address> (server/media/stored-photo.mjs): a picture this app keeps, handed to its own page so an
// export can read it where files live on another address. Real requests against a real server; the store is a stand-in
// that keeps fileStore.js's own rules for a key.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { createServer, request } from 'node:http'
import { connect } from 'node:net'
import { createRequire } from 'node:module'
import { createDesk, createStoredPhoto, MAX_PHOTO, PHOTO_DESK, PHOTO_RATE, photoType } from '../web/app/server/media/stored-photo.mjs'
import { LINE_HEADER, STORED_PHOTO_PATH, isOldPhotoKey, isStoredPhotoKey, oldPhotoKeyOf, storedPhotoAddress } from '../web/app/imports/api/common/stored-photo.mjs'
import { uploadKey } from '../web/app/server/common/upload-keys.mjs'
import { uploadKeysIn } from '../web/app/server/common/upload-removal.mjs'
import { createAddressLimit } from '../web/app/server/address-limit.mjs'

const express = createRequire(new URL('../web/app/package.json', import.meta.url))('express')
const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const BASE = 'https://files.example.com'
const A = 'AAAAAAAAAAAAAAAAA', B = 'BBBBBBBBBBBBBBBBB'
const key = (ext, kind = 'u') => `2026/12/22/${kind}_${A}_${B}.${ext}`
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(40, 1)])
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(40, 2)])
const GIF = Buffer.concat([Buffer.from('GIF89a'), Buffer.alloc(40, 3)])
const WEBP = Buffer.concat([Buffer.from('RIFF\0\0\0\0WEBP'), Buffer.alloc(40, 4)])

// fileStore.js: the key of an address, and the plain names a key is made of
const fileStore = read('web/app/server/common/fileStore.js')
const KEY = new RegExp(/const KEY = \/(.+)\/\n/.exec(fileStore)[1])
const keyOf = (url) => {
  if (typeof url !== 'string' || !url.startsWith(`${BASE}/`)) return null
  const found = url.slice(BASE.length + 1)
  return found.length <= 300 && KEY.test(found) ? found : null
}

// a stored file as the store hands it over: its size, and its bytes in parts
const PART = 64 * 1024
const inParts = (bytes) => ({ size: bytes.length, tag: String(bytes.length), body: (async function* parts() { for (let at = 0; at < bytes.length; at += PART) yield bytes.subarray(at, at + PART) })() })
const opened = (bytes) => (bytes ? inParts(bytes) : null)

async function serve(t, { files = {}, open: opener, ...more } = {}) {
  const asked = []
  const app = express()
  const photo = createStoredPhoto({
    keyOf, isUpload: isStoredPhotoKey, addressOf: (req) => req.headers['x-from'] || 'one',
    open: opener || (async (name) => { asked.push(name); return opened(files[name]) }), ...more,
  })
  app.get(STORED_PHOTO_PATH, (req, res, next) => { photo(req, res).catch(next) })
  const server = createServer(app)
  await new Promise((done) => server.listen(0, '127.0.0.1', done))
  t.after(() => { server.closeAllConnections(); server.close() })
  const origin = `http://127.0.0.1:${server.address().port}`
  return { origin, asked, get: (of, init) => fetch(`${origin}${STORED_PHOTO_PATH}?of=${encodeURIComponent(of)}`, init) }
}

test('an uploaded photo comes back as it is stored, for this app\'s own pages only', async (t) => {
  const { get } = await serve(t, { files: { [key('png')]: PNG, [key('jpg')]: JPG, [key('gif')]: GIF, [key('webp', 'ai')]: WEBP, [`2026/12/presentation_${A}_${B}.img`]: PNG, 'media-posters/youtube/dQw4w9WgXcQ.jpg': JPG } })
  for (const [name, bytes, type] of [[key('png'), PNG, 'image/png'], [key('jpg'), JPG, 'image/jpeg'], [key('gif'), GIF, 'image/gif'], [key('webp', 'ai'), WEBP, 'image/webp'], [`2026/12/presentation_${A}_${B}.img`, PNG, 'image/png'], ['media-posters/youtube/dQw4w9WgXcQ.jpg', JPG, 'image/jpeg']]) {
    const res = await get(`${BASE}/${name}`)
    assert.equal(res.status, 200, name)
    assert.deepEqual(Buffer.from(await res.arrayBuffer()), bytes, name)
    assert.equal(res.headers.get('content-type'), type)
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff')
    assert.equal(res.headers.get('cross-origin-resource-policy'), 'same-origin')
    assert.equal(res.headers.get('content-security-policy'), "default-src 'none'; sandbox")
    assert.equal(res.headers.get('cache-control'), 'private, max-age=3600')
    assert.equal(res.headers.get('access-control-allow-origin'), null)
  }
})

test('the same photo again is not sent again; HEAD says what there is and sends nothing', async (t) => {
  const { origin, get } = await serve(t, { files: { [key('png')]: PNG } })
  const etag = (await get(`${BASE}/${key('png')}`)).headers.get('etag')
  const again = await get(`${BASE}/${key('png')}`, { headers: { 'if-none-match': etag } })
  assert.equal(again.status, 304)
  assert.equal((await again.arrayBuffer()).byteLength, 0)
  const head = await new Promise((done, no) => {
    const req = request(`${origin}${STORED_PHOTO_PATH}?of=${encodeURIComponent(`${BASE}/${key('png')}`)}`, { method: 'HEAD' }, (res) => { let n = 0; res.on('data', (d) => { n += d.length }); res.on('end', () => done({ status: res.statusCode, length: res.headers['content-length'], n })) })
    req.on('error', no)
    req.end()
  })
  assert.deepEqual(head, { status: 200, length: String(PNG.length), n: 0 })
})

test('nothing but this app\'s own pictures: no other site, no path, no other kind of file, and the store is never asked', async (t) => {
  const { origin, get, asked } = await serve(t, { open: async (name) => { asked.push(name); return opened(PNG) } })
  const good = key('png')
  for (const of of [
    '', good, `/${good}`, `http://files.example.com/${good}`, `https://evil.example/${good}`, `//files.example.com/${good}`,
    `${BASE}.evil.example/${good}`, `${BASE}@evil.example/${good}`, `https://evil.example/?${BASE}/${good}`,
    `${BASE}/../${good}`, `${BASE}/2026/12/22/../../${good}`, `${BASE}/${good}/..`, `${BASE}/..%2f${good}`, `${BASE}/${good.replaceAll('/', '%2F')}`, `${BASE}/${good.replaceAll('/', '\\')}`,
    `${BASE}/${good}?x=1`, `${BASE}/${good}#x`, `${BASE}/${good}%00.png`, `${BASE}/${good}\n`, `${BASE}//${good}`, `${BASE}/x/${good}`,
    'file:///etc/passwd', 'http://169.254.169.254/latest/meta-data/', 'http://127.0.0.1:3000/files/a.png',
    // other kinds the store holds: a document, a text, a drawing, a slate's own export, a team's archive
    `${BASE}/${key('pdf')}`, `${BASE}/${key('txt')}`, `${BASE}/${key('svg')}`, `${BASE}/${key('html')}`, `${BASE}/abcdefghijkl_1700000000000.svg`, `${BASE}/2026/12/22/abcdefghijkl_1700000000000.png`,
    `${BASE}/exports/team.zip`, `${BASE}/media-posters/youtube/../../${good}`, `${BASE}/media-posters/evil/x.jpg`,
  ]) assert.equal((await get(of)).status, 404, JSON.stringify(of))
  // asked twice, asked as an object, not asked at all
  for (const query of [`?of=${encodeURIComponent(`${BASE}/${good}`)}&of=x`, `?of[a]=${encodeURIComponent(`${BASE}/${good}`)}`, '']) assert.equal((await fetch(`${origin}${STORED_PHOTO_PATH}${query}`)).status, 404, query)
  assert.deepEqual(asked, [])
})

test('the type is told by the bytes: a drawing, a page or a script under a photo\'s name is refused', async (t) => {
  const bodies = { [key('png')]: '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>', [key('jpg')]: '<!doctype html><script>alert(1)</script>', [key('gif')]: 'GIF8', [key('webp')]: 'RIFF1234WAVEfmt ' }
  const { get } = await serve(t, { files: Object.fromEntries(Object.entries(bodies).map(([k, v]) => [k, Buffer.from(v)])) })
  for (const name of Object.keys(bodies)) {
    const res = await get(`${BASE}/${name}`)
    assert.equal(res.status, 404, name)
    assert.equal(await res.text(), '')
    assert.equal(res.headers.get('cache-control'), 'no-store', 'a refusal is not remembered')
  }
  assert.equal(photoType(Buffer.from('GIF87a123456')), 'image/gif')
  assert.equal(photoType(Buffer.alloc(3)), null)
})

test('gone, too large, a store that fails or never answers', async (t) => {
  const seen = []
  const { get } = await serve(t, {
    limits: { ...PHOTO_DESK, readMs: 60 },
    open: async (name, { signal }) => {
      if (name === key('png')) return null
      if (name === key('jpg')) return { size: MAX_PHOTO + 1, body: (async function* body() { seen.push('read'); yield JPG })() }
      if (name === key('gif')) throw new Error('store down')
      return new Promise(() => { signal.addEventListener('abort', () => seen.push('let go')) })
    },
  })
  assert.equal((await get(`${BASE}/${key('png')}`)).status, 404)
  assert.equal((await get(`${BASE}/${key('jpg')}`)).status, 404, 'too large reads like not there')
  assert.equal((await get(`${BASE}/${key('gif')}`)).status, 502)
  assert.equal((await get(`${BASE}/${key('webp')}`)).status, 502, 'the page is told, not kept waiting')
  assert.deepEqual(seen, ['let go'], 'what is too large is not read, and a store that hangs is not left open')
  // one that answers once it has been given up on is closed again
  let shut
  const closed = new Promise((done) => { shut = done })
  const late = await serve(t, { limits: { ...PHOTO_DESK, readMs: 40 }, open: async () => { await new Promise((done) => { setTimeout(done, 120) }); return { size: 60, body: { destroy: () => shut('closed') } } } })
  assert.equal((await late.get(`${BASE}/${key('png')}`)).status, 502)
  assert.equal(await Promise.race([closed, new Promise((done) => { setTimeout(() => done('left open'), 2000) })]), 'closed')
})

test('a photo is passed on as it is read: the store is asked for more only when a part has been taken', async (t) => {
  let given = 0, closed = 0
  const big = Buffer.concat([JPG, Buffer.alloc(24 * 1024 * 1024)])
  const { origin } = await serve(t, { limits: { ...PHOTO_DESK, stallMs: 150 }, open: async () => ({ size: big.length, body: (async function* body() { try { for (let at = 0; at < big.length; at += PART) { given += 1; yield big.subarray(at, at + PART) } } finally { closed += 1 } })() }) })
  const over = await new Promise((done, no) => {
    request(`${origin}${STORED_PHOTO_PATH}?of=${encodeURIComponent(`${BASE}/${key('jpg')}`)}`, (res) => { res.pause(); res.on('error', () => {}); res.on('close', () => done(res.complete)); setTimeout(() => res.resume(), 600) }).on('error', no).end()
  })
  assert.equal(over, false, 'who stops reading is cut off')
  assert.ok(given * PART < big.length / 2, `${given} parts read for somebody who reads nothing`)
  assert.equal(closed, 1, 'and the store is let go')
})

test('a store that breaks off, stops, or sends more or less than it said: the page sees that it is not whole', async (t) => {
  const body = (parts, then) => (async function* some() { yield* parts; await then?.() })()
  const whole = [JPG, Buffer.alloc(1000)], size = JPG.length + 1000
  const kinds = {
    fine: () => ({ size, body: body(whole) }), breaks: () => ({ size, body: body([JPG], () => { throw new Error('reset') }) }), stops: () => ({ size, body: body([JPG], () => new Promise(() => {})) }),
    less: () => ({ size: size + 1, body: body(whole) }), more: () => ({ size: size - 1, body: body(whole) }), tiny: () => ({ size, body: body([JPG.subarray(0, 3), JPG.subarray(3), whole[1]]) }),
  }
  for (const [kind, file] of Object.entries(kinds)) {
    const { get } = await serve(t, { limits: { ...PHOTO_DESK, readMs: 60 }, open: async () => file() })
    const read = get(`${BASE}/${key('jpg')}`).then((res) => res.arrayBuffer()).then((bytes) => bytes.byteLength, () => 'cut')
    // (at once, not when the connection has been idle for long enough)
    const said = await Promise.race([read, new Promise((done) => { setTimeout(() => done('waits'), 3000) })])
    assert.equal(said, ['fine', 'tiny'].includes(kind) ? size : 'cut', kind)
  }
})

test('a class behind one school address: 30 people export a slate of 45 photos at once, and again, and all of it comes', async (t) => {
  // small ones: large ones on 1,350 connections of one Mac, and Node itself sends some bytes twice (what a large one takes
  // is measured by the tests of a photo passed on as it is read)
  const photo = Buffer.concat([JPG, Buffer.alloc(2000)])
  let here = 0, most = 0, open = null, waiting = []
  const { origin } = await serve(t, {
    take: createAddressLimit(PHOTO_RATE), limits: { ...PHOTO_DESK, waitMs: 300_000, readMs: 300_000 },
    // the store holds the school's photos until it is opened, so what is measured is the order, not this machine's speed
    open: async (name) => {
      here += 1; most = Math.max(most, here)
      if (name === key('jpg') && open) await new Promise((done) => { waiting.push(done) })
      const { size, body } = inParts(photo)
      return { size, body: (async function* counted() { try { yield* body } finally { here -= 1 } })() }
    },
  })
  // Connections first, fifty at a time (this machine's own queue for new ones holds 128); then every request at once.
  const line = () => new Promise((done, no) => { const socket = connect(Number(new URL(origin).port), '127.0.0.1', () => done(socket)); socket.once('error', no) })
  const ask = (socket, from, name) => new Promise((done, no) => {
    request(`${origin}${STORED_PHOTO_PATH}?of=${encodeURIComponent(`${BASE}/${name}`)}`, { createConnection: () => socket, headers: { 'x-from': from, connection: 'close' } }, (res) => {
      let size = 0
      res.on('data', (part) => { size += part.length })
      res.on('end', () => done(res.statusCode === 200 && size === photo.length ? 'photo' : res.statusCode))
    }).on('error', no).end()
  })
  const lesson = async () => {
    open = true
    const sockets = []
    while (sockets.length < 30 * 45) sockets.push(...await Promise.all(Array.from({ length: 50 }, line)))
    const elsewhere = await line()
    let came = 0
    const all = Promise.all(sockets.map((socket) => ask(socket, 'school', key('jpg')).then((what) => { came += 1; return what })))
    while (waiting.length < PHOTO_DESK.perAddress) await new Promise((done) => { setTimeout(done, 5) })
    // the school has its share and 1,330 more in line, and none of them moves: somebody elsewhere gets theirs
    assert.equal(await ask(elsewhere, 'home', key('png')), 'photo')
    assert.equal(came, 0)
    open = false
    waiting.splice(0).forEach((go) => go())
    return [...new Set(await all)]
  }
  assert.deepEqual(await lesson(), ['photo'])
  assert.deepEqual(await lesson(), ['photo'])
  assert.equal(most, PHOTO_DESK.perAddress + 1, 'its share of the places, and the one elsewhere')
  assert.ok(PHOTO_DESK.perAddress * 6 <= PHOTO_DESK.places, 'a few addresses cannot have them all')
})

test('so many at once, each address has its share, and a line too long is told to come back', async (t) => {
  let now = 0, most = 0, hold = null
  const { get } = await serve(t, {
    limits: { ...PHOTO_DESK, places: 3, perAddress: 2, waiting: 4, perAddressWaiting: 4, waitMs: 60_000, readMs: 60_000 },
    open: async () => { now += 1; most = Math.max(most, now); await hold; await new Promise((done) => { setTimeout(done, 40) }); now -= 1; return opened(PNG) },
  })
  const ask = async (from) => { const res = await get(`${BASE}/${key('png')}`, { headers: { 'x-from': from } }); await res.arrayBuffer(); return res }
  const one = await Promise.all(Array.from({ length: 6 }, () => ask('one')))
  assert.deepEqual(one.map((r) => r.status), Array(6).fill(200), 'all six get theirs, by turns')
  assert.equal(most, 2)
  // nobody is done before the five for whom there is no room have heard so
  let go, over = 0
  hold = new Promise((done) => { go = done })
  const many = await Promise.all(Array.from({ length: 12 }, (_, i) => ask(`from-${i}`).then((res) => { over += 1; if (over === 5) go(); return res })))
  assert.equal(most, 3)
  const refused = many.filter((r) => r.status === 503)
  assert.equal(refused.length, 5, '3 in, 4 in line, the rest come back')
  assert.equal(refused[0].headers.get('retry-after'), '2')
  // everyone has left: there is room again
  assert.equal((await ask('one')).status, 200)
})

test('the desk: a free place goes to who has the fewest, a wait too long is given up, and who has gone leaves the line', async () => {
  let clock = 0
  const desk = createDesk({ places: 4, perAddress: 2, waiting: 9, perAddressWaiting: 2, waitMs: 500, now: () => clock })
  const soon = (promise) => Promise.race([promise.then((got) => got ?? null), new Promise((done) => { setTimeout(() => done('waits'), 5) })])
  const [a1, a2, b1] = [await desk.enter('a'), await desk.enter('a'), await desk.enter('b')]
  const a3 = desk.enter('a')
  assert.equal(await soon(a3), 'waits', 'a has its share, though there is a place')
  const b2 = await desk.enter('b')
  const [a4, b3, c1] = [desk.enter('a'), desk.enter('b'), desk.enter('c')]
  assert.equal(await soon(desk.enter('a')).then((got) => got.leave), undefined, 'one address cannot fill the line')
  a1.leave()
  const inside = await soon(c1)
  assert.ok(inside.leave, 'c came last, and has none')
  assert.equal(await soon(a3), 'waits')
  a2.leave(); a2.leave()
  assert.ok((await soon(a3)).leave, 'then the first of those with as few')
  assert.equal(await soon(b3), 'waits', 'leaving twice gives one place back')
  clock = 1001
  assert.deepEqual([await a4, await b3], [{ moving: false }, { moving: false }], 'waited too long, and nobody was let in meanwhile')
  let go
  const left = desk.enter('b', new Promise((done) => { go = done }))
  go()
  assert.equal((await soon(left)).leave, undefined)
  b1.leave(); b2.leave()
  const again = [await desk.enter('b'), await desk.enter('b')]
  assert.deepEqual(await desk.enter('b'), { moving: true }, 'its line moves: worth asking again')
  assert.ok(again.every((one) => one.leave))
})

test('two addresses that ask for large photos and read none do not hold up anyone else', async (t) => {
  const big = Buffer.concat([JPG, Buffer.alloc(20 * 1024 * 1024)])
  const { origin, get } = await serve(t, { limits: { ...PHOTO_DESK, stallMs: 200, waitMs: 4000 }, take: createAddressLimit(PHOTO_RATE), open: async (name) => opened(name === key('jpg') ? big : PNG) })
  const never = (from) => new Promise((done) => { const socket = connect(Number(new URL(origin).port), '127.0.0.1', () => { socket.write(`GET ${STORED_PHOTO_PATH}?of=${encodeURIComponent(`${BASE}/${key('jpg')}`)} HTTP/1.1\r\nHost: x\r\nX-From: ${from}\r\n\r\n`); socket.pause(); done(socket) }); socket.on('error', () => {}) })
  const sockets = await Promise.all(Array.from({ length: 60 }, (_, i) => never(`idle-${i % 2}`)))
  await new Promise((done) => { setTimeout(done, 50) })
  const others = await Promise.all(Array.from({ length: 10 }, () => get(`${BASE}/${key('png')}`, { headers: { 'x-from': 'home' } }).then((res) => res.status)))
  assert.deepEqual(others, Array(10).fill(200))
  // and their own places are free again once they have read nothing for a while
  assert.equal((await get(`${BASE}/${key('png')}`, { headers: { 'x-from': 'idle-0' } })).status, 200)
  sockets.forEach((socket) => socket.destroy())
})

test('told to come back, the page hears whether its line moves', async (t) => {
  let hold = true
  const { get } = await serve(t, { limits: { ...PHOTO_DESK, places: 1, perAddress: 1, waitMs: 300, readMs: 20_000 }, open: async () => { while (hold) await new Promise((done) => { setTimeout(done, 5) }); return opened(PNG) } })
  const first = get(`${BASE}/${key('png')}`)
  await new Promise((done) => { setTimeout(done, 400) })
  const stuck = await get(`${BASE}/${key('png')}`)
  assert.deepEqual([stuck.status, stuck.headers.get(LINE_HEADER)], [503, null])
  hold = false
  assert.equal((await first).status, 200)
  hold = true
  const second = get(`${BASE}/${key('png')}`)
  await new Promise((done) => { setTimeout(done, 5) })
  const behind = await get(`${BASE}/${key('png')}`)
  assert.deepEqual([behind.status, behind.headers.get(LINE_HEADER)], [503, 'moving'])
  hold = false
  assert.equal((await second).status, 200)
})

test('so many a minute for one address, a large photo counting for more', async (t) => {
  const take = createAddressLimit({ perAddress: 8 })
  const { get } = await serve(t, { take, files: { [key('png')]: PNG, [key('jpg')]: Buffer.concat([JPG, Buffer.alloc(15 * 1024 * 1024)]) } })
  const ask = async (name) => { const res = await get(`${BASE}/${name}`); await res.arrayBuffer(); return res }
  assert.equal((await ask(key('jpg'))).status, 200) // 15 MB: 4 of 8
  for (let i = 0; i < 4; i += 1) assert.equal((await ask(key('png'))).status, 200)
  const over = await ask(key('png'))
  assert.equal(over.status, 429)
  assert.ok(Number(over.headers.get('retry-after')) > 0)
})

test('the page asks only for what looks like one of this app\'s pictures on another address', () => {
  const origin = 'https://app.example.com'
  assert.equal(storedPhotoAddress(`${BASE}/${key('jpg')}`, origin), `${origin}/stored-photo?of=${encodeURIComponent(`${BASE}/${key('jpg')}`)}`)
  assert.equal(storedPhotoAddress(`${origin}/files/${key('jpg')}`, origin), null, 'a self-hosted app reads its own files as they are')
  assert.ok(storedPhotoAddress(`http://localhost:3000/files/${key('jpg')}`, origin), 'opened at its second address, it asks')
  for (const other of ['https://images.example/a.jpg', `${BASE}/${key('pdf')}`, `${BASE}/${key('jpg')}?w=2`, 'data:image/png;base64,AA', 'nonsense']) assert.equal(storedPhotoAddress(other, origin), null, other)
})

test('the names pictures had before December 2026 are taken too, and only what could have been one', () => {
  const at = (y, m, d) => Date.UTC(y, m - 1, d, 15)
  const [may25, nov26, jan23, dec26] = [at(2025, 5, 2), at(2026, 11, 18), at(2023, 1, 9), at(2026, 12, 22)]
  const yes = [
    `2025/05/02/Screenshot_2025-05-02_at_10_${may25}.31`, `2026/11/18/holiday_photo_${nov26}.jpg`, `2025/05/02/café_(1)_${may25}.PNG`, `2025/05/02/zQm3kP9aLw_${may25}.png`,
    `2025/05/01/late_evening_${may25}.jpeg`, `IMG 0042.JPG_${jan23}.JPG`, `zQm3kP9aLw_${jan23}.png`,
  ]
  const no = [
    `2026/12/22/holiday_${dec26}.jpg`, `2025/05/09/holiday_${may25}.jpg`, `holiday_${dec26}.jpg`, `holiday_${nov26}.jpg`, `2025/05/02/holiday.jpg`, `2025/05/02/holiday_${may25}`, `2025/05/02/_${may25}.jpg`,
    `2025/05/02/x/holiday_${may25}.jpg`, `../holiday_${jan23}.jpg`, `2025/05/02/../a_${may25}.jpg`, `a\\b_${jan23}.jpg`, `a\nb_${jan23}.jpg`, `a%2fb_${jan23}.jpg`, `exports/team_${jan23}.zip`, `media-posters/a_${jan23}.jpg`,
    ...['svg', 'SVG', 'pdf', 'txt', 'html', 'js', 'zip'].flatMap((ext) => [`2025/05/02/holiday_${may25}.${ext}`, `holiday_${jan23}.${ext}`]),
  ]
  for (const name of yes) {
    assert.ok(isOldPhotoKey(name) && isStoredPhotoKey(name), name)
    const address = new URL(`${BASE}/${name}`).href
    assert.equal(oldPhotoKeyOf(address, BASE), name)
    assert.equal(storedPhotoAddress(address, 'https://app.example.com'), `https://app.example.com/stored-photo?of=${encodeURIComponent(address)}`)
  }
  for (const name of no) {
    assert.ok(!isStoredPhotoKey(name), name)
    assert.equal(oldPhotoKeyOf(`${BASE}/${name}`, BASE), null, name)
  }
  const good = `holiday_${jan23}.jpg`
  for (const address of [`https://evil.example/${good}`, `${BASE}.evil.example/${good}`, `${BASE}@evil.example/${good}`, `${BASE}/${good}?x=1`, `${BASE}/${good}#x`, `${BASE}/%2e%2e%2f${good}`, `${BASE}/%E0%A4%A_${jan23}.jpg`, `${BASE}/a%00_${jan23}.jpg`, good, null]) assert.equal(oldPhotoKeyOf(address, BASE), null, String(address))
})

test('what the route takes is what uploads are named, and it is there on every install', () => {
  for (const ext of ['png', 'jpg', 'gif', 'webp']) {
    const name = uploadKey(A, B, ext)
    assert.ok(isStoredPhotoKey(name), name)
    assert.ok(uploadKeysIn(name).has(name), name)
  }
  assert.match(read('web/app/server/main.js'), /import '\.\/media\/stored-photo-route'/)
  const route = read('web/app/server/media/stored-photo-route.js')
  assert.match(route, /keyOf, isUpload: isStoredPhotoKey, open: openStoredPhoto, addressOf: requestBucket, take/)
  assert.doesNotMatch(route, /settings|design/i)
  assert.match(read('web/app/public/sw.js'), /\/\^\\\/stored-photo\$\//)
})
