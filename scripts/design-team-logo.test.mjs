// "Our logo" when the team has one in its brand kit: it goes on the page at once and the reply says which one it is. Only when somebody asks
// for it in words, only their own team's, never for a guest or a student and never on a class slate (web/app/server/design/team-logo.mjs).
import '../web/app/imports/api/common/design/fonts/offer-here.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { loadContent } from 'slateboxjs/design'
import { boxOf, isLogo, readPages, sizesOf, wordsOf } from '../web/app/imports/api/common/design/pages.mjs'
import { LOGO_READS, LOGO_SEEN, logoLook, plateOf, seenOn } from '../web/app/imports/api/common/design/logo-look.mjs'
import { inkOf, logoBox } from '../web/app/imports/api/common/design/room.mjs'
import { loadStarter, pagedPlans, startersFit, wordStarter } from '../web/app/imports/api/common/make/starters.mjs'
import { cutOut, createTeamLogo } from '../web/app/server/design/team-logo.mjs'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { pageWords } from './design-starters-still.mjs'
import { world } from './fixtures/design-world.mjs'

await loadContent()
await pageWords()
const NOW = new Date('2026-12-26T12:00:00Z'), LOGO = { name: 'acme.png', url: 'https://files.example/u_ana_1.png', width: 600, height: 240 }

// ---- the server's reading
/** A picture's pixels, small: what stands in each place of its rows (a letter of colors, a dot is see-through). */
const pixels = (rows, colors) => ({ width: rows[0].length, height: rows.length, data: Uint8Array.from(rows.flatMap((row) => [...row].flatMap((one) => (colors[one] ? [...colors[one], 255] : [0, 0, 0, 0])))) })
const NOTHING = pixels(['....'], {}), LETTERS = ['a..a..a...', '.a..a..a..', 'a..a..a...'], ON_WHITE = { a: [255, 255, 255] }
const PEOPLE = { ana: { orgId: 'acme' }, ben: { orgId: 'plain' }, lone: {}, guest: { isAnonymous: true, orgId: 'acme' }, sam: { orgId: 'acme', classroom: { student: true } } }
const kitLogo = (url, name = 'acme.png') => ({ logo: { value: { name, url } } })
function service({ kits = { acme: kitLogo('/a.png'), other: kitLogo('/theirs.png', 'theirs.png') }, bytes = Buffer.from('\x89PNG....'), ofClass = [], more = {} } = {}) {
  const done = { teams: [], read: [], stored: [], drawn: [] }
  const teamLogo = createTeamLogo({
    loadUser: async (id) => PEOPLE[id] ?? null, teamBrand: async (orgId) => { done.teams.push(orgId); return kits[orgId] ?? {} }, classCopy: async ({ slateId }) => ofClass.includes(slateId),
    read: async (url) => { done.read.push(url); return bytes }, draw: async (_, { density }) => { done.drawn.push(density); return { png: Buffer.from('png'), width: 100, height: 40 } }, look: async () => NOTHING,
    photos: { limit: { take: () => true }, cleanPicture: async (one) => ({ bytes: one, width: 600, height: 240, type: 'image/png', ext: 'png' }), store: async (one) => { done.stored.push(one); return { url: `https://files.example/u_${one.userId}_1.png` } } }, warn() {}, ...more,
  })
  return { teamLogo, done }
}
test('whoever asks gets their own team\'s logo, as a photo of their own', async () => {
  const { teamLogo, done } = service()
  assert.deepEqual(await teamLogo({ userId: 'ana', slateId: 's' }), { ...LOGO, inks: [] })
  assert.deepEqual([done.teams, done.read, done.stored.map(({ userId }) => userId)], [['acme'], ['/a.png'], ['ana']])
})
test('nobody without a team or a logo, no guest and no student gets one, and none goes on a class slate: no file is read for them', async () => {
  const { teamLogo, done } = service({ ofClass: ['class'] })
  for (const who of [{ userId: 'ben', slateId: 's' }, { userId: 'lone', slateId: 's' }, { userId: 'guest', slateId: 's' }, { userId: 'sam', slateId: 's' }, { userId: 'nobody', slateId: 's' }, { userId: 'ana', slateId: 'class' }, { userId: 'ana' }, {}]) assert.equal(await teamLogo(who), null, JSON.stringify(who))
  assert.deepEqual([done.read, done.stored], [[], []])
})
test('a logo that cannot be read, is too large, or is one photo too many this hour is no logo, and nothing breaks', async () => {
  const none = [{ more: { read: async () => { throw new Error('gone') } } }, { more: { read: async () => null } }, { bytes: Buffer.alloc(8 * 1024 * 1024 + 1) }, { more: { classCopy: async () => { throw new Error('no answer') } } }, { more: { photos: { limit: { take: () => false } } } }]
  for (const one of none) { const { teamLogo, done } = service(one); assert.equal(await teamLogo({ userId: 'ana', slateId: 's' }), null); assert.equal(done.stored.length, 0) }
})
test('an SVG is drawn as a picture, as sharp as a photo', async () => {
  for (const svg of ['<svg xmlns="http://www.w3.org/2000/svg" width="100" height="40"/>', '\ufeff<?xml version="1.0"?><svg/>']) {
    const { teamLogo, done } = service({ bytes: Buffer.from(svg) })
    assert.ok(await teamLogo({ userId: 'ana', slateId: 's' }))
    assert.deepEqual([done.drawn, String(done.stored[0].bytes)], [[72, 864], 'png'])
  }
})

/** What it is, read from paint(x, y) → a color or null. */
const lookAt = (width, height, paint) => logoLook({ width, height, data: Uint8Array.from(Array.from({ length: width * height }, (_, i) => { const color = paint(i % width, Math.floor(i / width)); return color ? [...color, 255] : [0, 0, 0, 0] }).flat()) })
const GREEN = [31, 122, 77], WHITE = [255, 255, 255], GRAY = [150, 150, 150], round = (x, y, cx, cy, r) => Math.hypot(x - cx, y - cy) < r, bars = (x, y, from, to) => y >= from && y < to && x % 12 < 4
test('what a logo is painted in is read from its thinnest strokes: 4.5 to 1 for lettering, 3 to 1 for a shape', () => {
  assert.deepEqual([LOGO_READS, LOGO_SEEN], [4.5, 3])
  assert.deepEqual(lookAt(120, 40, (x, y) => (bars(x, y, 0, 40) ? GREEN : null)).inks, [{ color: '#1f7a4d', least: 4.5 }])
  // a shape with white cut into it is seen by its outside
  assert.deepEqual(lookAt(60, 60, (x, y) => (round(x, y, 20, 40, 8) ? WHITE : x < y ? GREEN : null)).inks, [{ color: '#1f7a4d', least: 3 }])
  // a small gray line under a large mark counts, and as lettering
  const { inks } = lookAt(120, 120, (x, y) => (round(x, y, 60, 45, 44) && x > 40 ? GREEN : bars(x, y, 104, 112) ? GRAY : null))
  assert.deepEqual(inks.find(({ color }) => color === '#969696'), { color: '#969696', least: 4.5 })
  assert.equal(inks.find(({ color }) => color === '#1f7a4d').least, 3)
  assert.equal(seenOn([{ color: '#1f7a4d', least: 4.5 }], '#19192c'), false)
  assert.equal(seenOn([{ color: '#ffffff', least: 4.5 }], '#ff6f9f'), false)
})
test('one with a ground of its own needs nothing, unless there is nothing to see on it', () => {
  assert.deepEqual(lookAt(60, 60, (x, y) => (bars(x, y, 20, 40) ? WHITE : round(x, y, 30, 30, 30) ? GREEN : null)).inks, [])
  assert.deepEqual(lookAt(60, 60, () => GREEN).inks, [])
  assert.deepEqual(lookAt(60, 60, (x, y) => (round(x, y, 30, 30, 30) ? GREEN : null)).inks, [{ color: '#1f7a4d', least: 3 }])
  assert.deepEqual(lookAt(9, 9, () => null), { cut: null, inks: [] })
})
test('its see-through edges are cut off, and a plate has the same room on all four sides', async () => {
  const drawn = [], letters = (x, y) => (x >= 20 && x < 116 && y >= 30 && y < 60 && (x - 20) % 12 < 4 ? WHITE : null)
  const shot = { width: 200, height: 80, data: Uint8Array.from(Array.from({ length: 200 * 80 }, (_, i) => (letters(i % 200, Math.floor(i / 200)) ? [255, 255, 255, 255] : [0, 0, 0, 0])).flat()) }
  assert.deepEqual(logoLook(shot).cut, { x: 0.1, y: 0.375, width: 0.44, height: 0.375 })
  const { teamLogo, done } = service({ more: { look: async () => shot, draw: async (svg) => { drawn.push(String(svg)); return { png: Buffer.from('drawn'), width: 1300, height: 600 } } } })
  const got = await teamLogo({ userId: 'ana', slateId: 's' })
  assert.deepEqual(got.inks, [{ color: '#ffffff', least: 4.5 }])
  // (the picture is 600 by 240)
  assert.match(drawn[0], /^<svg [^>]*width="264" height="90"[^>]*><svg x="0" y="0" width="264" height="90" viewBox="60 90 264 90"><image width="600" height="240"/)
  assert.equal((await teamLogo({ userId: 'ana', slateId: 's', plate: true })).plate, true)
  assert.match(drawn[1], /width="318" height="144"[^>]*><rect width="318" height="144" rx="20" fill="#16181d"\/><svg x="27" y="27" width="264" height="90"/)
  assert.deepEqual(done.stored.map(({ bytes }) => String(bytes)), ['drawn', 'drawn'])
  // one that cannot be read goes on as it is, and says so by leaving its colors out
  const { teamLogo: unseen } = service({ more: { look: async () => { throw new Error('busy') } } })
  assert.deepEqual(await unseen({ userId: 'ana', slateId: 's' }), LOGO)
})
test('its plate is one all of it reads on', () => {
  const ink = (...colors) => colors.map((color) => ({ color, least: 4.5 })), on = (...colors) => plateOf({ width: 600, height: 240 }, ink(...colors)).fill
  assert.deepEqual([on('#1f7a4d'), on('#ffffff'), on('#ffffff', '#000000'), on()], ['#ffffff', '#16181d', '#767676', '#ffffff'])
  assert.doesNotMatch(cutOut({ bytes: Buffer.from('p'), type: 'image/png', width: 10, height: 10 }, null), /<rect/)
})

// ---- on a page that is there
const meets = (a, b) => Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 1 && Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 1
const logoOn = (page) => page.parts.find((o) => o.image)
function clear(page) {
  const box = boxOf(logoOn(page))
  assert.ok(isLogo(logoOn(page)) && Math.abs(box.width / box.height - 2.5) < 0.05)
  for (const one of page.parts.filter((o) => wordsOf(o))) assert.ok(!meets(inkOf(one), box), wordsOf(one))
}
async function talking({ logo = LOGO, onPlate = null, place = null } = {}) {
  const text = 'Spring sale at Fern & Fig, March 6, 10 am to 4 pm, 20% off all plants, 210 Main Street', one = wordStarter(await loadStarter('big-words'), 'flyer', startersFit('flyer', text, NOW).said)
  let slate = { options: { id: 's' }, nodes: [] }, read = 0
  const asked = []
  for (const plan of pagedPlans(one.starter, { first: one.page }).plans) slate = applyPlanToJSON(slate, plan).slate
  const id = `${one.page}_page`
  // (a design may keep an empty place for one, here a share of the page down)
  if (place !== null) {
    const { box } = readPages(slate.nodes).find((page) => page.id === id)
    slate.nodes.push({ options: { id: 'logo_place', name: 'logo_place', slot: 'logo', pageId: id, text: '', opacity: 0, xPos: box.x + box.width * 0.6, yPos: box.y + box.height * place, width: box.width * 0.25, height: box.width * 0.1 } })
  }
  const w = world({ nodes: slate.nodes, host: { pageInView: () => id, made: () => ({ make: 'flyer', starter: 'big-words', text, told: '' }), now: () => NOW, logo: async (how) => { read += 1; asked.push(how); return how?.plate ? onPlate : logo } } })
  return { w, id, asked, read: () => read }
}
test('"put our logo on it" puts it on every size at once, and says which one and how to take another', async () => {
  const { w, id } = await talking(), { reply, attach } = await w.ask('put our logo on it'), pages = readPages(w.nodes()), page = pages.find((one) => one.id === id)
  assert.match(reply, /^Your logo is on the .+ and the .+\. It is “acme\.png” from your team’s brand kit\. For another one, press Undo and say “choose a logo file”\./)
  assert.ok(!attach || attach.intent?.card !== 'photos')
  for (const one of [page, ...sizesOf(pages, page)]) clear(one)
  assert.match((await w.ask('put our logo on it')).reply, /There is a logo on it already/)
  assert.equal(readPages(w.nodes()).find((one) => one.id === id).parts.filter((o) => o.image).length, 1)
})
test('a logo of the page\'s own color goes where it is seen, else on a plate, and the reply says so', async () => {
  const at = async (some) => { const { reply } = await some.w.ask('put our logo on it'); return { reply, page: readPages(some.w.nodes()).find((one) => one.id === some.id) } }
  // the flyer is yellow above and nearly black below: white is seen below, black above, and yellow like the page's own below
  const [white, black, yellow] = await Promise.all(['#ffffff', '#111111', '#f7bd3c'].map(async (ink) => at(await talking({ logo: { ...LOGO, inks: [{ color: ink, least: 3 }] } }))))
  const middle = ({ page }) => (boxOf(logoOn(page)).y - page.box.y) / page.box.height
  assert.ok(middle(white) > 0.6 && middle(yellow) > 0.6 && middle(black) < 0.6, [white, yellow, black].map(middle).join())
  for (const one of [white, black, yellow]) { clear(one.page); assert.doesNotMatch(one.reply, /plate/) }
  // painted in both: nowhere without one
  const both = await talking({ logo: { ...LOGO, inks: [{ color: '#ffffff', least: 3 }, { color: '#111111', least: 3 }] }, onPlate: { ...LOGO, url: 'https://files.example/u_ana_2.png', plate: true } }), got = await at(both)
  assert.deepEqual(both.asked, [undefined, { plate: true }])
  assert.match(got.reply, /^Your logo is on the .+, on a plate where it could not be seen otherwise\. It is “acme\.png” from your team’s brand kit\./)
  assert.equal(logoOn(got.page).image, 'https://files.example/u_ana_2.png')
  clear(got.page)
  // and none could be made: as it is
  const plain = await at(await talking({ logo: { ...LOGO, inks: [{ color: '#ffffff', least: 3 }, { color: '#111111', least: 3 }] } }))
  assert.equal(logoOn(plain.page).image, LOGO.url)
  assert.doesNotMatch(plain.reply, /plate/)
  assert.match(plain.reply, / It may be hard to see on that color\. /)
})
test('in the place a design keeps for a logo, too: on a plate where it would be lost', async () => {
  const onPlate = { ...LOGO, url: 'https://files.example/u_ana_2.png', plate: true }
  for (const [place, ink, plate] of [[0.85, '#ffffff', false], [0.85, '#111111', true], [0.02, '#111111', false], [0.02, '#ffffff', true]]) {
    const some = await talking({ logo: { ...LOGO, inks: [{ color: ink, least: 3 }] }, onPlate, place }), { reply } = await some.w.ask('put our logo on it')
    assert.equal(some.w.nodes().find(({ options }) => options.id === 'logo_place').options.image, plate ? onPlate.url : LOGO.url, `${ink} at ${place}`)
    assert.equal(/on a plate/.test(reply), plate, reply)
  }
})
test('"choose a logo file" is for another one, and without a stored logo they choose a file as before', async () => {
  const some = await talking()
  assert.match((await some.w.ask('choose a logo file')).reply, /^Choose the picture file of your logo\./)
  assert.equal(some.read(), 0)
  const none = await talking({ logo: null })
  assert.match((await none.w.ask('put our logo on it')).reply, /^Choose the picture file of your logo\./)
  assert.ok(!none.w.nodes().some(({ options }) => options.image))
})
