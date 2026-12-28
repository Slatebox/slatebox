// The photos in a picture of the slate (web/app/imports/ui/common/exportPictures.mjs through slatePicture.mjs), written by
// the engine's own inlinePictures. Slatebox Cloud keeps uploads at files.slatebox.com, which lets a page show a photo but
// not read it: every export came out with the browser's broken-picture icon (2026-12-22).
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { createPictures, missingPicturesWords, PICTURE_LIMITS, pictureSizes, placeholder, shrinkBy } from '../web/app/imports/ui/common/exportPictures.mjs'
import { loadInlinePictures, onceFound } from '../web/app/imports/ui/common/slatePicture.mjs'
import { sanitizeExportSvg } from '../web/app/imports/api/common/export-svg-sanitize.mjs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

// what the engine reads a picture with, in a browser
globalThis.FileReader ??= class {
  readAsDataURL(blob) {
    blob.arrayBuffer().then((bytes) => { this.result = `data:${blob.type};base64,${Buffer.from(bytes).toString('base64')}`; this.onload?.() }, () => this.onerror?.())
  }
}

const APP = 'https://app.slatebox.com'
const CLOUD = 'https://files.slatebox.com'
const id = (n) => String(n).padStart(17, '0')
const upload = (n, ext = 'jpg') => `${CLOUD}/2026/12/22/u_${id(1)}_${id(n)}.${ext}`
const through = (address) => `${APP}/stored-photo?of=${encodeURIComponent(address)}`
const escaped = (s) => s.replace(/&/g, '&amp;')
// a note's photo as the engine exports it: a pattern the note's shape is filled with
const svgOf = (addresses, { fill = addresses } = {}) => `<?xml version="1.0"?>\n<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 400 200"><defs>${addresses.map((a, i) =>
  `<pattern x="0" y="0" width="100%" height="100%" patternUnits="objectBoundingBox" id="SvgjsPattern${i}" viewBox="0 0 1 0.5"><image width="1" height="0.5" xlink:href="${escaped(a)}" preserveAspectRatio="xMidYMid slice"></image></pattern>`).join('')}</defs>${addresses.map((a, i) => (fill.includes(a) ? `<g data-node-id="n${i}"><path d="M0 0h9v9z" fill="url(&quot;#SvgjsPattern${i}&quot;)"/></g>` : '')).join('')}</svg>`
const addressesIn = (svg) => [...svg.matchAll(/<image\b[^>]*?href="([^"]*)"/g)].map((m) => m[1])
const isGray = (address) => address.startsWith('data:image/svg+xml;base64,')

/** A browser's fetch: what each address answers; a site that does not allow reading throws, as fetch does. */
function web(answers) {
  const asked = []
  let now = 0
  const fetcher = async (address, init) => {
    asked.push(address)
    fetcher.most = Math.max(fetcher.most, now += 1)
    try {
      await new Promise((done) => { setTimeout(done, 1) })
      const answer = typeof answers === 'function' ? answers(address, init) : answers[address]
      if (!answer) throw new TypeError('Failed to fetch')
      return answer instanceof Promise ? await answer : answer
    } finally { now -= 1 }
  }
  fetcher.most = 0
  return { fetcher, asked }
}
const photo = (words, type = 'image/jpeg') => new Response(new Blob([words], { type }), { headers: { 'content-type': type } })
const pictures = (fetcher, more = {}) => createPictures({ inline: loadInlinePictures, fetcher, base: `${APP}/canvas/abc`, shrink: async (blob) => blob, limits: { ...PICTURE_LIMITS, quietMs: 60, oursQuietMs: 60, hurryMs: 10, retryMs: 5 }, ...more })
const written = (words, type = 'image/jpeg') => `data:${type};base64,${Buffer.from(words).toString('base64')}`

test('Slatebox Cloud: a photo at files.slatebox.com is asked for through the app, once, and written in', async () => {
  const { fetcher, asked } = web({ [through(upload(1))]: photo('sea') })
  const made = pictures(fetcher)
  const out = await made.write(svgOf([upload(1), upload(1)]))
  assert.deepEqual(addressesIn(out), [written('sea'), written('sea')])
  assert.deepEqual(asked, [through(upload(1))])
  assert.equal(made.missing, 0)
  // what the hosted SVG is stored as keeps them
  assert.equal(addressesIn(sanitizeExportSvg(out).svg).length, 2)
})

test('a self-hosted app reads its own files where they are, and another site that allows it as before', async () => {
  const own = `/files/2026/12/22/u_${id(1)}_${id(2)}.png`, other = 'https://images.example/a.jpg?w=2&h=3', icon = '/sbimages/icons/aws-icons/lambda.svg'
  const { fetcher, asked } = web({ [APP + own]: photo('own', 'image/png'), [other]: photo('other'), [APP + icon]: photo('<svg/>', 'image/svg+xml') })
  const out = await pictures(fetcher).write(svgOf([own, other, icon]))
  assert.deepEqual(addressesIn(out), [written('own', 'image/png'), written('other'), written('<svg/>', 'image/svg+xml')])
  assert.deepEqual(asked.sort(), [APP + own, APP + icon, other].sort())
})

test('an address that only looks like one of ours is asked for where it is', async () => {
  const look = `https://photos.example/2026/12/22/u_${id(1)}_${id(3)}.jpg`
  const { fetcher, asked } = web((address) => (address === look ? photo('theirs') : new Response(null, { status: 404 })))
  assert.deepEqual(addressesIn(await pictures(fetcher).write(svgOf([look]))), [written('theirs')])
  assert.deepEqual(asked, [through(look), look])
})

test('45 photos are all in, each fetched once, four at a time, though the first ones cannot be read', async () => {
  const all = Array.from({ length: 45 }, (_, i) => upload(i))
  const { fetcher, asked } = web((address) => { const n = all.findIndex((a) => through(a) === address); return n >= 3 ? photo(`p${n}`) : null })
  const made = pictures(fetcher)
  const found = addressesIn(await made.write(svgOf(all)))
  assert.deepEqual(found.slice(3), all.slice(3).map((_, i) => written(`p${i + 3}`)))
  assert.ok(found.slice(0, 3).every(isGray))
  assert.equal(made.missing, 3)
  assert.equal(asked.filter((a) => a.startsWith(APP)).length, 45)
  assert.ok(fetcher.most <= 4, `${fetcher.most} at once`)
})

test('a 15 MB photo is made as large as its note needs before it is written, one at a time', async () => {
  const big = new Uint8Array(15 * 1024 * 1024).fill(7)
  const needs = []
  let now = 0, most = 0
  const shrink = async (blob, need) => { most = Math.max(most, now += 1); await new Promise((done) => { setTimeout(done, 5) }); now -= 1; needs.push([blob.size, need]); return new Blob(['small'], { type: 'image/jpeg' }) }
  const { fetcher } = web(() => photo(big))
  const engine = { nodes: { allNodes: [{ options: { image: upload(1), x: 0, y: 0, width: 300, height: 200 } }, { options: { image: upload(1), x: 900, y: 0, width: 100, height: 400 } }, { options: { image: upload(2), x: 0, y: 500, width: 50, height: 50 } }] } }
  const made = pictures(fetcher, { shrink })
  const out = await made.write(svgOf([upload(1), upload(1), upload(2)]), { sizes: pictureSizes(engine, null, APP), scale: 2 })
  assert.deepEqual(addressesIn(out), Array(3).fill(written('small')))
  assert.deepEqual(needs.sort((a, b) => b[1].width - a[1].width), [[big.length, { width: 600, height: 800 }], [big.length, { width: 100, height: 100 }]])
  assert.equal(most, 1)
  // as large as its place, filling it; never larger than it is, nor than a phone can draw
  assert.equal(shrinkBy({ width: 6000, height: 4000 }, { width: 600, height: 800 }), 0.2)
  assert.equal(shrinkBy({ width: 300, height: 200 }, { width: 600, height: 800 }), 1)
  assert.equal(shrinkBy({ width: 8000, height: 2000 }, { width: 9000, height: 9000 }), 0.512)
  assert.ok(shrinkBy({ width: 5000, height: 5000 }, { width: 9000, height: 9000 }) * 5000 <= 4000)
})

test('gone, not a picture, too slow, cannot be opened: a gray box in the note\'s shape, never a broken picture, and counted', async () => {
  const [gone, page, slow, broken, fine] = ['gone', 'page', 'slow', 'broken', 'fine'].map((n) => `https://images.example/${n}.jpg`)
  const { fetcher } = web((address) => ({ [gone]: new Response(null, { status: 404 }), [page]: photo('<html>', 'text/html'), [slow]: new Promise(() => {}), [broken]: photo('cut short'), [fine]: photo('fine') })[address])
  const made = pictures(fetcher, { shrink: async (blob) => ((await blob.text()) === 'cut short' ? null : blob) })
  const out = await made.write(svgOf([gone, page, slow, broken, fine]))
  const found = addressesIn(out)
  assert.ok(found.slice(0, 4).every(isGray), found.map((a) => a.slice(0, 30)).join())
  assert.equal(found[4], written('fine'))
  assert.equal(made.missing, 4)
  assert.doesNotMatch(out, /picture\.invalid|images\.example/)
  // its own proportions, so the note crops it as it cropped the photo
  assert.match(Buffer.from(found[0].split(',')[1], 'base64').toString(), /viewBox="0 0 300 150"/)
  assert.equal(addressesIn(sanitizeExportSvg(out).svg).length, 5, 'the hosted SVG keeps the gray boxes')
})

test('a site that keeps timing out is not waited for again and again', async () => {
  const { fetcher, asked } = web(() => new Promise(() => {}))
  const at = Date.now()
  const made = pictures(fetcher)
  await made.write(svgOf(Array.from({ length: 30 }, (_, i) => `https://slow.example/${i}.jpg`)))
  assert.equal(made.missing, 30)
  assert.ok(asked.length <= 8, `${asked.length} asked`)
  assert.ok(Date.now() - at < 1000)
})

test('photos that never come, on as many sites, do not add up', async () => {
  const { fetcher } = web(() => new Promise(() => {}))
  const at = Date.now()
  const made = pictures(fetcher, { limits: { ...PICTURE_LIMITS, quietMs: 200, hurryMs: 10 } })
  await made.write(svgOf(Array.from({ length: 40 }, (_, i) => `https://slow${i}.example/a.jpg`)))
  assert.equal(made.missing, 40)
  assert.ok(Date.now() - at < 700, `${Date.now() - at} ms, not 2,000`)
})

test('a large photo on a slow line is waited for as long as it keeps coming', async () => {
  const drip = (parts, gap) => new Response(new ReadableStream({ async start(to) { for (let i = 0; i < parts; i += 1) { await new Promise((done) => { setTimeout(done, gap) }); to.enqueue(new Uint8Array([65 + i])) } to.close() } }), { headers: { 'content-type': 'image/jpeg' } })
  const { fetcher } = web((address) => (address === through(upload(1)) ? drip(6, 30) : address === through(upload(2)) ? drip(2, 150) : null))
  const made = pictures(fetcher)
  const [slow, stuck] = addressesIn(await made.write(svgOf([upload(1), upload(2)])))
  assert.equal(slow, written('ABCDEF'))
  assert.ok(isGray(stuck))
})

test('the server is busy: asked again a moment later, for as long as photos keep coming', async () => {
  const all = Array.from({ length: 12 }, (_, i) => upload(i))
  const times = new Map()
  // each is told to come back five times: more than a server that fails is asked
  const { fetcher } = web((address) => { const n = (times.get(address) || 0) + 1; times.set(address, n); return n <= 5 ? new Response(null, { status: n % 2 ? 503 : 429 }) : photo('sea') })
  const made = pictures(fetcher, { limits: { ...PICTURE_LIMITS, retryMs: 20, patienceMs: 260 } })
  assert.deepEqual(addressesIn(await made.write(svgOf(all))), all.map(() => written('sea')))
  assert.equal(made.missing, 0)
  // it never has room: given up
  const { fetcher: full } = web((address) => (address.startsWith(APP) ? new Response(null, { status: 503 }) : null))
  const none = pictures(full, { limits: { ...PICTURE_LIMITS, retryMs: 5, patienceMs: 60 } })
  const at = Date.now()
  await none.write(svgOf(all))
  assert.equal(none.missing, 12)
  assert.ok(Date.now() - at < 500)
})

const photoIn = (parts, { gap = 5, cut = false, type = 'image/jpeg' } = {}) => new Response(new ReadableStream({ async start(to) {
  for (const part of parts) { await new Promise((done) => { setTimeout(done, gap) }); to.enqueue(new TextEncoder().encode(part)) }
  if (cut) to.error(new TypeError('network error'))
  else to.close()
} }), { headers: { 'content-type': type } })

test('a photo that breaks off on its way is asked for again, one at a time from then on', async () => {
  const all = Array.from({ length: 6 }, (_, i) => upload(i))
  const times = new Map()
  let now = 0, alone = 0
  const { fetcher, asked } = web(async (address) => {
    const n = (times.get(address) || 0) + 1
    times.set(address, n)
    now += 1
    if (n > 1) alone = Math.max(alone, now)
    const made = photoIn(['s', 'e', 'a'], { cut: n === 1 && address !== through(all[5]) })
    made.clone().text().catch(() => {}).then(() => { now -= 1 })
    return made
  })
  const made = pictures(fetcher)
  assert.deepEqual(addressesIn(await made.write(svgOf(all))), all.map(() => written('sea')))
  assert.equal(made.missing, 0)
  assert.equal(alone, 1, 'the line to itself')
  assert.ok(asked.every((address) => address.startsWith(APP)), 'never where the browser may not read it')
  // the same when this page's own limit ends it while it is still coming (all of them share a slow line)
  const seen = new Set()
  const { fetcher: slowLine } = web((address) => {
    const again = seen.has(address)
    seen.add(address)
    return photoIn(again ? ['s', 'e', 'a'] : 'abcdefghijklmnopqrstuvwxyz', { gap: again ? 5 : 20 })
  })
  const late = pictures(slowLine, { limits: { ...PICTURE_LIMITS, oursLongestMs: 150 } })
  assert.deepEqual(addressesIn(await late.write(svgOf(all.slice(0, 4)))), all.slice(0, 4).map(() => written('sea')))
  // one that always breaks off is given up
  const { fetcher: bad, asked: tried } = web(() => photoIn(['s'], { cut: true }))
  const none = pictures(bad)
  assert.ok(isGray(addressesIn(await none.write(svgOf([upload(1)])))[0]))
  assert.equal(tried.length, 1 + PICTURE_LIMITS.cuts)
})

test('photos that never come hold an export for so long and no longer; one that still comes is waited for', async () => {
  const limits = { ...PICTURE_LIMITS, oursQuietMs: 250, patienceMs: 300, lineMs: 1200, retryMs: 20 }
  const timed = async (answer, count = 12, more = {}) => {
    const { fetcher, asked } = web((address) => (address.startsWith(APP) ? answer(address) : null))
    const made = pictures(fetcher, { limits: { ...limits, ...more } })
    const at = Date.now()
    await made.write(svgOf(Array.from({ length: count }, (_, i) => upload(i))))
    return { ms: Date.now() - at, missing: made.missing, asked }
  }
  const busy = (headers) => () => new Response(null, { status: 503, headers })
  const silent = await timed(() => new Promise(() => {}))
  assert.equal(silent.missing, 12)
  assert.ok(silent.ms >= 240 && silent.ms < 600, `no answer: ${silent.ms}`)
  assert.ok(silent.asked.every((address) => address.startsWith(APP)), 'and nothing is asked for where it cannot be read')
  const full = await timed(busy())
  assert.ok(full.missing === 12 && full.ms >= 290 && full.ms < 700, `always busy: ${full.ms}`)
  const line = await timed(busy({ 'slatebox-line': 'moving' }))
  assert.ok(line.missing === 12 && line.ms >= 1190, `a line that moves is worth waiting in: ${line.ms}`)
  // another site's photos that are not there say nothing about this app's line
  const gone = new Map([400, 440, 480].map((ms) => [`https://gone.example/${ms}.jpg`, ms]))
  const { fetcher, asked } = web((address) => (gone.has(address) ? later(gone.get(address)).then(() => new Response(null, { status: 404 })) : busy({ 'slatebox-line': 'moving' })()))
  const at = Date.now()
  await pictures(fetcher, { limits: { ...limits, retryMs: 100 } }).write(svgOf([upload(0), ...gone.keys()]))
  assert.ok([...gone.keys()].every((address) => asked.includes(address)) && Date.now() - at >= 1190, `the line still moves: ${Date.now() - at}`)
  // one photo longer on its way than all of that, a little at a time
  const slow = await timed((address) => (address === through(upload(0)) ? photoIn('abcdefghijkl', { gap: 60 }) : photo('sea')), 5)
  assert.equal(slow.missing, 0)
})

// found-reviewer, 2026-12-22: the time was counted from the last bytes, whatever happened since; the next photo was not asked for.
const later = (ms) => new Promise((done) => { setTimeout(done, ms) })
const PATIENT = { ...PICTURE_LIMITS, quietMs: 1000, oursQuietMs: 250, patienceMs: 200, askedMs: 500, retryMs: 20 }

test('time between photos of ours does not count: a page drawn meanwhile, or another site\'s slow photos', async () => {
  const pages = web(() => photo('sea'))
  const made = pictures(pages.fetcher, { pages: true, limits: PATIENT })
  await made.write(svgOf([upload(1)]))
  await later(PATIENT.patienceMs + 60)
  assert.deepEqual(addressesIn(await made.write(svgOf([upload(1), upload(2)]))), [written('sea'), written('sea')])
  assert.equal(made.missing, 0)
  const theirs = Array.from({ length: 4 }, (_, i) => `https://slow.example/${i}.jpg`)
  const mixed = web(async (address) => { if (theirs.includes(address)) await later(PATIENT.patienceMs + 60); return photo('sea') })
  const both = pictures(mixed.fetcher, { limits: PATIENT })
  const all = [upload(1), ...theirs, upload(2), upload(3)]
  assert.deepEqual(addressesIn(await both.write(svgOf(all))), all.map(() => written('sea')))
})

test('a wait this app asked for does not count, however many were told so at once, up to a limit', async () => {
  const limits = { ...PATIENT, patienceMs: 900, askedMs: 5000 }
  let told = 0
  const { fetcher } = web(() => ((told += 1) <= 4 ? new Response(null, { status: 429, headers: { 'retry-after': '1' } }) : photo('sea')))
  const made = pictures(fetcher, { limits })
  await made.write(svgOf(Array.from({ length: 6 }, (_, i) => upload(i))))
  assert.equal(made.missing, 0)
  // four told so at once, then nothing more: one wait and the patience, not four waits
  told = 0
  const began = Date.now()
  const once = pictures(web(() => new Response(null, { status: (told += 1) <= 4 ? 429 : 503, headers: told <= 4 ? { 'retry-after': '1' } : {} })).fetcher, { limits })
  await once.write(svgOf(Array.from({ length: 6 }, (_, i) => upload(i))))
  assert.equal(once.missing, 6)
  assert.ok(Date.now() - began >= 1900 && Date.now() - began < 1500 + 900 + 500, `${Date.now() - began} ms`)
  // always told so: given up after the limit and the patience
  const at = Date.now()
  const never = web(() => new Response(null, { status: 429, headers: { 'retry-after': '1' } }))
  const none = pictures(never.fetcher, { limits: { ...limits, askedMs: 1200 } })
  await none.write(svgOf(Array.from({ length: 6 }, (_, i) => upload(i))))
  assert.equal(none.missing, 6)
  const ms = Date.now() - at
  assert.ok(ms >= 1200 + 900 && ms < 1200 + 900 + 1700, `${ms} ms`)
})

test('a store that never answers holds a PDF of many pages once, not once a page', async () => {
  const { fetcher } = web(() => new Response(null, { status: 503 }))
  const made = pictures(fetcher, { pages: true, limits: PATIENT })
  const at = Date.now()
  for (let n = 0; n < 8; n += 1) { await made.write(svgOf([upload(n)])); await later(20) }
  assert.equal(made.missing, 8)
  assert.ok(Date.now() - at < 2.5 * PATIENT.patienceMs + 8 * 20, `${Date.now() - at} ms`)
})

test('another site that has sent nothing and let one photo run out of time is not waited for as long', async () => {
  const at = Date.now()
  const { fetcher } = web(() => new Promise(() => {}))
  const made = pictures(fetcher, { limits: { ...PICTURE_LIMITS, quietMs: 400, hurryMs: 10 } })
  await made.write(svgOf(Array.from({ length: 6 }, (_, i) => `https://slow.example/${i}.jpg`)))
  assert.equal(made.missing, 6)
  assert.ok(Date.now() - at < 700, `${Date.now() - at} ms, not 800`)
})

test('who waits sees how far it is, and can cancel it', async () => {
  const all = Array.from({ length: 5 }, (_, i) => upload(i))
  const limits = { ...PICTURE_LIMITS, tellMs: 20 }
  const told = []
  const slowly = web(async () => { await new Promise((done) => { setTimeout(done, 40) }); return photo('sea') })
  await pictures(slowly.fetcher, { limits, wait: { onWait: (now) => told.push(now) } }).write(svgOf(all))
  assert.deepEqual(told[0], { got: 0, of: 5 })
  assert.deepEqual(told.slice(-2), [{ got: 5, of: 5 }, null])
  // quick ones are not told of
  const quick = []
  await pictures(web(() => photo('sea')).fetcher, { limits: { ...limits, tellMs: 2000 }, wait: { onWait: (now) => quick.push(now) } }).write(svgOf(all))
  assert.deepEqual(quick, [])
  // canceled while photos are on their way, and while it waits to ask again: over at once, and nothing more is asked for
  for (const answer of [(_, init) => new Promise((__, no) => { init.signal.addEventListener('abort', () => no(new DOMException('', 'AbortError'))) }), () => new Response(null, { status: 503, headers: { 'retry-after': '20' } })]) {
    const { fetcher, asked } = web(answer)
    const stop = new AbortController()
    const last = []
    const work = pictures(fetcher, { limits, wait: { signal: stop.signal, onWait: (now) => last.push(now) } }).write(svgOf(all))
    setTimeout(() => stop.abort(), 60)
    const at = Date.now()
    await assert.rejects(work, (error) => error.canceled === true)
    assert.ok(Date.now() - at < 1000)
    assert.equal(last.at(-1), null)
    const so = asked.length
    await new Promise((done) => { setTimeout(done, 30) })
    assert.equal(asked.length, so)
  }
})

test('its store fails: asked a few times, not for every photo', async () => {
  const { fetcher, asked } = web((address) => (address.startsWith(APP) ? new Response(null, { status: 502 }) : null))
  const made = pictures(fetcher)
  await made.write(svgOf(Array.from({ length: 45 }, (_, i) => upload(i))))
  assert.equal(made.missing, 45)
  assert.ok(asked.filter((a) => a.startsWith(APP)).length <= 8, `${asked.filter((a) => a.startsWith(APP)).length}`)
})

test('many photos in one picture share what a browser can open at once', async () => {
  const shares = []
  const { fetcher } = web(() => photo('sea'))
  const shrink = async (blob, _, limits) => { shares.push(limits); return blob }
  await pictures(fetcher, { shrink }).write(svgOf([upload(1)]))
  await pictures(fetcher, { shrink }).write(svgOf(Array.from({ length: 100 }, (_, i) => upload(i))))
  assert.deepEqual([shares[0].pixels, shares[0].written], [PICTURE_LIMITS.pixels, PICTURE_LIMITS.written])
  assert.equal(shares.slice(1).reduce((n, one) => n + one.pixels, 0), PICTURE_LIMITS.allPixels)
  assert.ok(shares.slice(1).reduce((n, one) => n + one.written, 0) <= PICTURE_LIMITS.allWritten + 1)
})

test('only the photos in the picture are read: not those of notes left out, nor outside the page', async () => {
  const { fetcher, asked } = web(() => photo('sea'))
  const engine = { nodes: { allNodes: [1, 2, 3].map((n) => ({ options: { image: upload(n), x: n * 1000, y: 0, width: 100, height: 100 } })) } }
  // Copy as picture of the first note: the engine leaves the other notes' patterns in the file
  const made = pictures(fetcher)
  const out = await made.write(svgOf([upload(1), upload(2), upload(3)], { fill: [upload(1), upload(3)] }), { sizes: pictureSizes(engine, { x: 900, y: 0, width: 300, height: 300 }, APP) })
  assert.deepEqual(asked, [through(upload(1))])
  assert.equal(addressesIn(out)[0], written('sea'))
  assert.ok(addressesIn(out).slice(1).every((a) => a.startsWith('data:image/gif;base64,')))
  assert.equal(made.missing, 0)
  // turned 45 degrees, a corner reaches in
  assert.equal(pictureSizes(engine, { x: 1115, y: 0, width: 10, height: 100 }, APP).get(upload(1)).seen, true)
})

test('the pages of one PDF share their photos: fetched once, made again only when a page needs one larger', async () => {
  const { fetcher, asked } = web(() => photo('sea'))
  const needs = []
  const engine = { nodes: { allNodes: [{ options: { image: upload(1), x: 0, y: 0, width: 100, height: 100 } }] } }
  const made = pictures(fetcher, { pages: true, shrink: async (blob, need) => { needs.push(need.width); return blob } })
  for (const scale of [2, 1, 2, 4]) assert.deepEqual(addressesIn(await made.write(svgOf([upload(1)]), { sizes: pictureSizes(engine, null, APP), scale })), [written('sea')])
  assert.equal(asked.length, 1)
  assert.deepEqual(needs, [200, 400])
})

test('the engine cannot be loaded: gray boxes, and it is asked for again the next time', async () => {
  const { fetcher } = web(() => photo('sea'))
  const made = pictures(fetcher, { inline: async () => null })
  assert.ok(addressesIn(await made.write(svgOf([upload(1)]))).every(isGray))
  assert.equal(made.missing, 1)
  let times = 0
  const load = onceFound(async () => { times += 1; if (times === 1) throw new Error('offline'); return times === 2 ? undefined : 'found' })
  assert.deepEqual([await load(), await load(), await load(), await load()], [null, null, 'found', 'found'])
  assert.equal(times, 3)
})

test('a picture already written in, or none at all, is left as it is', async () => {
  const { fetcher, asked } = web({})
  for (const svg of ['<svg><rect/></svg>', svgOf(['data:image/png;base64,AAAA']), '']) assert.equal(await pictures(fetcher).write(svg), svg)
  assert.deepEqual(asked, [])
  assert.ok(isGray(placeholder(0, 0)))
})

test('every export writes its photos through the one door, and says in plain words what is not there', () => {
  assert.equal(missingPicturesWords(0), '')
  assert.equal(missingPicturesWords(undefined), '')
  assert.equal(missingPicturesWords(1), '1 picture could not be included. A gray box marks its place.')
  assert.equal(missingPicturesWords(3), '3 pictures could not be included. A gray box marks each place.')
  const ui = (path) => read(`web/app/imports/ui/${path}`)
  const png = ui('common/slatePicture.mjs')
  assert.match(png, /svg = await withPictures\(svg, engine, \{ frame: opts\.frame, scale: opts\.scale \|\| 2, pictures \}\)/)
  assert.match(png, /callback\?\.\(result, \{ missing: pictures\.missing, \.\.\.fewer \}\)/)
  assert.match(ui('components/workshop/gridPrint.js'), /svg = await withPictures\(svg, engine, \{ frame: page\.frame, scale: PRINT_SCALE, pictures \}\)/)
  // Restated (2026-12-22): Copy link is the slate's link for anyone; its pictures are drawn in sharedLinks.js.
  assert.match(read('web/app/imports/api/client/sharedLinks.js'), /await withPictures\(await slateSvg\(engine\), engine, \{ pictures \}\)/)
  for (const file of ['components/slate/SlateExport.jsx', 'components/workshop/GridPrintButton.jsx', 'components/stylebar/NoteBar.jsx', 'components/infographics/InfographicExportCard.jsx']) assert.match(ui(file), /missingPicturesWords\(/, file)
  for (const file of ['components/slate/SlateExport.jsx', 'components/workshop/gridPrint.js', 'components/slate/slatePdf.js', 'components/slate/placeDraw.js', 'components/stylebar/NoteBar.jsx']) assert.doesNotMatch(ui(file), /inlinePictures/i, file)
})
