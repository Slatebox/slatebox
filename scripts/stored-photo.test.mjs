// /stored-photo?of=<address> (server/media/stored-photo.mjs): a picture this app keeps, handed to its own page so an
// export can read it where files live on another address. Real requests against a real server; the store is a stand-in
// that keeps fileStore.js's own rules for a key.
import assert from 'node:assert/strict'
import test from 'node:test'
import { EventEmitter } from 'node:events'
import { readFileSync } from 'node:fs'
import { createServer, request } from 'node:http'
import { createRequire } from 'node:module'
import { createDesk, createStoredPhoto, MAX_PHOTO, PHOTO_DESK, PHOTO_RATE, photoType } from '../web/app/server/media/stored-photo.mjs'
import { STORED_PHOTO_PATH, isStoredPhotoKey, storedPhotoAddress } from '../web/app/imports/api/common/stored-photo.mjs'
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

async function serve(t, { files = {}, read: reader, ...more } = {}) {
  const asked = []
  const app = express()
  const photo = createStoredPhoto({
    keyOf, isUpload: isStoredPhotoKey, addressOf: (req) => req.headers['x-from'] || 'one',
    read: reader || (async (name, max) => { asked.push([name, max]); return files[name] ?? null }), ...more,
  })
  app.get(STORED_PHOTO_PATH, (req, res, next) => { photo(req, res).catch(next) })
  const server = createServer(app)
  await new Promise((done) => server.listen(0, '127.0.0.1', done))
  t.after(() => { server.closeAllConnections(); server.close() })
  const origin = `http://127.0.0.1:${server.address().port}`
  return { origin, asked, get: (of, init) => fetch(`${origin}${STORED_PHOTO_PATH}?of=${encodeURIComponent(of)}`, init) }
}

test('an uploaded photo comes back as it is stored, for this app\'s own pages only', async (t) => {
  const { get, asked } = await serve(t, { files: { [key('png')]: PNG, [key('jpg')]: JPG, [key('gif')]: GIF, [key('webp', 'ai')]: WEBP, [`2026/12/presentation_${A}_${B}.img`]: PNG, 'media-posters/youtube/dQw4w9WgXcQ.jpg': JPG } })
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
  assert.ok(asked.every(([, max]) => max === MAX_PHOTO))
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
  const { origin, get, asked } = await serve(t, { read: async (name) => { asked.push(name); return PNG } })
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
  const { get } = await serve(t, {
    limits: { ...PHOTO_DESK, readMs: 60 },
    read: async (name, max) => {
      if (name === key('png')) return null
      if (name === key('jpg')) return Buffer.alloc(max + 1, 0xff)
      if (name === key('gif')) throw new Error('store down')
      return new Promise((done) => { setTimeout(() => done(PNG), 400) })
    },
  })
  assert.equal((await get(`${BASE}/${key('png')}`)).status, 404)
  assert.equal((await get(`${BASE}/${key('jpg')}`)).status, 404, 'too large reads like not there')
  assert.equal((await get(`${BASE}/${key('gif')}`)).status, 502)
  const at = Date.now()
  assert.equal((await get(`${BASE}/${key('webp')}`)).status, 502)
  assert.ok(Date.now() - at < 350, 'the page is told, not kept waiting')
})

test('a class behind one school address: 30 people export a slate of 45 photos at once, and again, and all of it comes', async () => {
  // 4 MB each: 5.4 GB in a round if they were all here together. The handler itself is asked, with no connections: what is
  // tried here is its line and its room. A photo takes the largest size while it is read, then its own until its answer is over.
  const big = Buffer.concat([JPG, Buffer.alloc(4 * 1024 * 1024 - JPG.length)])
  let here = 0, most = 0
  const takes = (bytes) => { here += bytes; most = Math.max(most, here) }
  const pause = (ms) => new Promise((done) => { setTimeout(done, ms) })
  const photo = createStoredPhoto({
    keyOf, isUpload: isStoredPhotoKey, addressOf: (req) => req.from, take: createAddressLimit(PHOTO_RATE),
    read: async () => { takes(MAX_PHOTO); await pause(5); takes(big.length - MAX_PHOTO); return big },
  })
  const ask = (from) => new Promise((done, no) => {
    const res = Object.assign(new EventEmitter(), {
      statusCode: 200, destroyed: false, setHeader() {},
      status(code) { res.statusCode = code; return res },
      end(bytes) { setTimeout(() => { if (bytes) takes(-bytes.length); res.emit('close'); done(res.statusCode === 200 && bytes === big ? 'photo' : res.statusCode) }, 25) },
    })
    photo({ method: 'GET', from, headers: {}, query: { of: `${BASE}/${key('jpg')}` } }, res).catch(no)
  })
  // A few rounds of what the room holds at once (a count, never a time): home, let straight in, answers while all but a
  // deskful of the school is still unfinished. "over" alone is too weak (home could finish second-to-last and still pass);
  // finishedFirst pins that home is near the front. A strictly first-come-first-served desk (no per-address reserve) makes
  // home answer last — finishedFirst ~= the whole class — and turns this red. Measured ~15-18 here, steady under load, vs 1350 FCFS.
  const soon = 4 * Math.ceil(PHOTO_DESK.room / MAX_PHOTO)
  const lesson = async () => {
    let over = false, schoolDone = 0
    const all = Promise.all(Array.from({ length: 30 * 45 }, () => ask('school').then((answer) => { schoolDone += 1; return answer }))).then((answers) => { over = true; return answers })
    await pause(20)
    const before = schoolDone
    assert.equal(await ask('home'), 'photo')
    const finishedFirst = schoolDone - before
    assert.equal(over, false, "somebody elsewhere does not stand in the school's line")
    assert.ok(finishedFirst < soon, `home answers within a few desk rounds, not behind the school's line (${finishedFirst} of ${30 * 45} finished first)`)
    return [...new Set(await all)]
  }
  assert.deepEqual(await lesson(), ['photo'])
  assert.deepEqual(await lesson(), ['photo'])
  assert.equal(here, 0)
  assert.ok(most <= PHOTO_DESK.room, `${most / 1024 / 1024} MB in memory at once`)
  assert.ok(PHOTO_DESK.room <= 256 * 1024 * 1024, 'however many addresses ask')
})

test('the photos in memory together stay within the room, each address has its share, and a line too long is told to come back', async (t) => {
  let now = 0, most = 0
  const { get } = await serve(t, {
    limits: { ...PHOTO_DESK, room: 3 * MAX_PHOTO, perAddress: 2 * MAX_PHOTO, waiting: 4, perAddressWaiting: 4, waitMs: 5000 },
    read: async () => { now += 1; most = Math.max(most, now); await new Promise((done) => { setTimeout(done, 40) }); now -= 1; return PNG },
  })
  const ask = async (from) => { const res = await get(`${BASE}/${key('png')}`, { headers: { 'x-from': from } }); await res.arrayBuffer(); return res }
  const one = await Promise.all(Array.from({ length: 6 }, () => ask('one')))
  assert.deepEqual(one.map((r) => r.status), Array(6).fill(200), 'all six get theirs, by turns')
  assert.equal(most, 2)
  const many = await Promise.all(Array.from({ length: 12 }, (_, i) => ask(`from-${i}`)))
  assert.equal(most, 3)
  const refused = many.filter((r) => r.status === 503)
  assert.equal(refused.length, 5, '3 in, 4 in line, the rest come back')
  assert.equal(refused[0].headers.get('retry-after'), '2')
  // everyone has left: there is room again
  assert.equal((await ask('one')).status, 200)
})

test('a place waited for too long is given up, one given back goes to who can take it, and who has gone leaves the line', async () => {
  const desk = createDesk({ room: 20, perAddress: 10, waiting: 5, perAddressWaiting: 2, waitMs: 40 })
  const a = await desk.enter('a', 10)
  const b = await desk.enter('b', 10)
  const second = desk.enter('a', 10)
  const c = desk.enter('c', 10)
  b.leave()
  const inside = await c
  assert.ok(inside, 'c takes b\'s place: a has its share')
  assert.equal(await second, null, 'a\'s second waited too long')
  // it is smaller than it might have been: the next one fits beside it
  a.fits(4)
  assert.ok(await desk.enter('a', 5))
  a.fits(9)
  assert.ok(await desk.enter('a', 1), 'a place never grows')
  const line = [desk.enter('a', 1), desk.enter('a', 1)]
  assert.equal(await Promise.race([desk.enter('a', 1), 'waits']), null, 'one address cannot fill the line')
  assert.deepEqual(await Promise.all(line), [null, null])
  let go
  const left = desk.enter('a', 1, new Promise((done) => { go = done }))
  go()
  assert.equal(await Promise.race([left, new Promise((done) => { setTimeout(() => done('waits'), 10) })]), null)
  a.leave(); a.leave(); inside.leave()
  assert.ok(await desk.enter('d', 10))
  assert.equal(await desk.enter('e', 10), null, 'leaving twice gives one place back')
})

test('a store that never answers gives its places back', async (t) => {
  let dead = true
  const { get } = await serve(t, { limits: { ...PHOTO_DESK, room: MAX_PHOTO, perAddress: MAX_PHOTO, waitMs: 1000, readMs: 40 }, read: async () => (dead ? new Promise(() => {}) : PNG) })
  assert.equal((await get(`${BASE}/${key('png')}`)).status, 502)
  dead = false
  assert.equal((await get(`${BASE}/${key('png')}`)).status, 200)
})

test('somebody who reads slowly does not keep the photo in memory', async (t) => {
  const big = Buffer.concat([PNG, Buffer.alloc(20 * 1024 * 1024)])
  const { origin, get } = await serve(t, { limits: { ...PHOTO_DESK, room: MAX_PHOTO, perAddress: MAX_PHOTO, sendMs: 150 }, read: async () => big })
  const closed = new Promise((done) => {
    const req = request(`${origin}${STORED_PHOTO_PATH}?of=${encodeURIComponent(`${BASE}/${key('png')}`)}`, (res) => { res.pause(); res.on('close', done); res.on('error', () => {}); setTimeout(() => res.resume(), 600) })
    req.on('error', done)
    req.end()
  })
  await new Promise((done) => { setTimeout(done, 40) })
  const at = Date.now()
  const next = await get(`${BASE}/${key('png')}`)
  await next.body.cancel()
  assert.equal(next.status, 200)
  assert.ok(Date.now() - at < 500, 'its place was taken back')
  await closed
})

test('a photo takes only its own size once that is known, so others come in beside one still being sent', async (t) => {
  const some = Buffer.concat([PNG, Buffer.alloc(12 * 1024 * 1024)])
  const room = MAX_PHOTO + some.length
  const { origin, get } = await serve(t, { limits: { ...PHOTO_DESK, room, perAddress: room }, read: async () => some })
  const slow = await new Promise((done, no) => { request(`${origin}${STORED_PHOTO_PATH}?of=${encodeURIComponent(`${BASE}/${key('png')}`)}`, (res) => { res.pause(); done(res) }).on('error', no).end() })
  slow.on('error', () => {})
  const next = await Promise.race([get(`${BASE}/${key('png')}`), new Promise((done) => { setTimeout(() => done({ status: 'waits' }), 1500) })])
  assert.equal(next.status, 200)
  await next.body.cancel()
  slow.destroy()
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

test('what the route takes is what uploads are named, and it is there on every install', () => {
  for (const ext of ['png', 'jpg', 'gif', 'webp']) {
    const name = uploadKey(A, B, ext)
    assert.ok(isStoredPhotoKey(name), name)
    assert.ok(uploadKeysIn(name).has(name), name)
  }
  assert.match(read('web/app/server/main.js'), /import '\.\/media\/stored-photo-route'/)
  const route = read('web/app/server/media/stored-photo-route.js')
  assert.match(route, /keyOf: storedFileKey, isUpload: isStoredPhotoKey, read: readStoredObject, addressOf: requestBucket, take/)
  assert.doesNotMatch(route, /settings|design/i)
  assert.match(read('web/app/public/sw.js'), /\/\^\\\/stored-photo\$\//)
})
