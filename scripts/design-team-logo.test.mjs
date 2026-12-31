// "Our logo" when the team has one in its brand kit: it goes on the page at once and the reply says which one it is. Only when somebody asks
// for it in words, only their own team's, never for a guest or a student and never on a class slate (web/app/server/design/team-logo.mjs).
import './fixtures/studio-on.mjs'
import '../web/app/imports/api/common/design/fonts/offer-here.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { loadContent } from 'slateboxjs/design'
import { boxOf, isLogo, readPages, sizesOf, wordsOf } from '../web/app/imports/api/common/design/pages.mjs'
import { LOGO_READS, LOGO_SEEN, logoLook, plateOf, seenOn } from '../web/app/imports/api/common/design/logo-look.mjs'
import { inkOf, logosOn, lostIn } from '../web/app/imports/api/common/design/room.mjs'
import { loadStarter, pagedPlans, startersFit, wordStarter } from '../web/app/imports/api/common/make/starters.mjs'
import { UNKNOWN, paintsAt } from '../web/app/imports/api/common/design/behind.mjs'
import { cutOut, createTeamLogo } from '../web/app/server/design/team-logo.mjs'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { pageWords } from './design-starters-still.mjs'
import { world } from './fixtures/design-world.mjs'
import { designBrief, designOf } from '../web/app/imports/api/common/design/request.mjs'
import { designConfig } from '../web/app/server/design/config.mjs'
import { slateOf } from '../web/app/server/design/page.mjs'
import { pictureOf, pixelsOf } from '../web/app/server/design/picture.mjs'
import { pageOf, putOn, toldOf } from '../web/app/server/design/ready/gallery.mjs'
import { logoFor } from '../web/app/server/design/ready/logo.mjs'
import { makeReady, servedBy } from '../web/app/server/design/ready/make.mjs'
import { teamLogoAsked } from '../web/app/server/design/ready/wishes.mjs'
import { designContext } from '../web/app/server/exec/design-draft.mjs'

await loadContent()
await pageWords()
const NOW = new Date('2026-12-26T12:00:00Z'), LOGO = { name: 'acme.png', url: 'https://files.example/u_ana_1.png', width: 600, height: 240 }

// ---- the server's reading
/** A picture's pixels, small: what stands in each place of its rows (a letter of colors, a dot is see-through). */
const pixels = (rows, colors) => ({ width: rows[0].length, height: rows.length, data: Uint8Array.from(rows.flatMap((row) => [...row].flatMap((one) => (colors[one] ? [...colors[one], 255] : [0, 0, 0, 0])))) })
const SOLID = pixels(['aaaa', 'aaaa'], { a: [31, 122, 77] }), NOTHING = pixels(['....'], {}), LETTERS = ['a..a..a...', '.a..a..a..', 'a..a..a...'], ON_WHITE = { a: [255, 255, 255] }
const PEOPLE = { ana: { orgId: 'acme' }, ben: { orgId: 'plain' }, lone: {}, guest: { isAnonymous: true, orgId: 'acme' }, sam: { orgId: 'acme', classroom: { student: true } },
  // in two teams, with the one or the other open; in the second by a class alone
  two: { orgId: 'acme', teams: [{ orgId: 'acme', via: 'invite' }, { orgId: 'other', via: 'invite' }] }, twoThere: { orgId: 'other', teams: [{ orgId: 'acme', via: 'invite' }, { orgId: 'other', via: 'invite' }] },
  helper: { orgId: 'acme', teams: [{ orgId: 'acme', via: 'invite' }, { orgId: 'other', via: 'roster', role: 'coteacher' }] }, off: { orgId: 'acme', teams: [{ orgId: 'acme', via: 'invite' }, { orgId: 'other', via: 'invite', disabled: true }] } }
const kitLogo = (url, name = 'acme.png') => ({ logo: { value: { name, url } } })
function service({ kits = { acme: kitLogo('/a.png'), other: kitLogo('/theirs.png', 'theirs.png') }, bytes = Buffer.from('\x89PNG....'), ofClass = [], slates = null, more = {} } = {}) {
  const done = { teams: [], read: [], stored: [], drawn: [] }
  const teamLogo = createTeamLogo({
    loadUser: async (id) => PEOPLE[id] ?? null, slateOf: async (id) => (slates ? slates[id] ?? null : { orgId: id === 'plain' ? 'plain' : 'acme', userId: 'ana' }), teamBrand: async (orgId) => { done.teams.push(orgId); return kits[orgId] ?? {} }, classCopy: async ({ slateId }) => ofClass.includes(slateId),
    read: async (url) => { done.read.push(url); return bytes }, draw: async (_, { density }) => { done.drawn.push(density); return { png: Buffer.from('png'), width: 100, height: 40 } }, look: async () => SOLID,
    photos: { limit: { take: () => true }, cleanPicture: async (one) => ({ bytes: one, width: 600, height: 240, type: 'image/png', ext: 'png' }), store: async (one) => { done.stored.push(one); return { url: `https://files.example/u_${one.userId}_1.png` } } }, warn() {}, ...more,
  })
  return { teamLogo, done }
}
test('whoever asks gets their own team\'s logo, as a photo of their own', async () => {
  const { teamLogo, done } = service()
  assert.deepEqual(await teamLogo({ userId: 'ana', slateId: 's', teamId: 'acme' }), { ...LOGO, inks: [] })
  assert.deepEqual([done.teams, done.read, done.stored.map(({ userId }) => userId)], [['acme'], ['/a.png'], ['ana']])
})
test('on a slate in no team, a request from a page of another team than theirs now gets none, and reads no file', async () => {
  const { teamLogo, done } = service({ slates: { s: { userId: 'ana' } } })
  for (const teamId of ['other', null]) assert.equal(await teamLogo({ userId: 'ana', slateId: 's', teamId }), null)
  assert.deepEqual([done.teams, done.read, done.stored], [[], [], []])
  assert.deepEqual(await teamLogo({ userId: 'ana', slateId: 's', teamId: 'acme' }), { ...LOGO, inks: [] })
})
test('a slate that is not of the team they are in gets none by itself, however it came to them, and no file is read', async () => {
  const { teamLogo, done } = service({ slates: {
    // of the other team: her own, and one shared with her; of a team that is gone; in no team, of somebody in another and of a teammate
    hers: { orgId: 'plain', userId: 'ana' }, shared: { orgId: 'plain', userId: 'ben' }, gone: { orgId: 'closed', userId: 'ana' }, bens: { userId: 'ben' }, sams: { orgId: null, userId: 'sam' }, nobodys: {},
    ours: { orgId: 'acme', userId: 'ben' }, own: { userId: 'ana' }, old: { orgId: null, userId: 'ana' },
  } }), on = (slateId, how = {}) => teamLogo({ userId: 'ana', slateId, ...how })
  for (const id of ['hers', 'shared', 'gone', 'bens', 'sams', 'nobodys']) for (const how of [{}, { plate: true }, { teamId: 'acme' }]) assert.deepEqual(await on(id, how), { notOurs: true }, id)
  // who has no logo at all is told nothing about the slate
  for (const userId of ['guest', 'sam', 'lone']) assert.equal(await teamLogo({ userId, slateId: 'shared' }), null, userId)
  assert.equal(await on('none'), null)
  assert.deepEqual([done.teams, done.read, done.stored], [[], [], []])
  for (const id of ['ours', 'own', 'old']) assert.equal((await on(id)).name, 'acme.png', id)
})
test('the slate\'s own team decides, whichever team is open: a full member of both gets the logo of the slate\'s', async () => {
  const { teamLogo } = service({ slates: { a: { orgId: 'acme', userId: 'x' }, b: { orgId: 'other', userId: 'x' }, own: { userId: 'two' }, gone: { orgId: 'closed', userId: 'two' } } })
  for (const [userId, teamId] of [['two', 'acme'], ['twoThere', 'other']]) {
    assert.equal((await teamLogo({ userId, slateId: 'a', teamId })).name, 'acme.png', userId)
    assert.equal((await teamLogo({ userId, slateId: 'b', teamId, plate: true })).name, 'theirs.png', userId)
    assert.deepEqual(await teamLogo({ userId, slateId: 'gone', teamId }), { notOurs: true })
  }
  // their own in no team: the one they are in now
  assert.equal((await teamLogo({ userId: 'two', slateId: 'own', teamId: 'acme' })).name, 'acme.png')
  // in it by a class alone, or turned off there: not theirs
  for (const userId of ['helper', 'off']) assert.deepEqual(await teamLogo({ userId, slateId: 'b', teamId: 'acme' }), { notOurs: true }, userId)
})
test('"use our brand" on a slate that is not their team\'s says why, changes nothing, and what it offers instead works', async () => {
  const w = (await talking({ kit: { hasKit: false, style: null, notOurs: true } })).w, before = JSON.stringify(w.nodes()), { reply } = await w.ask('use our brand')
  assert.match(reply, /^This slate isn’t your team’s, so your team’s brand doesn’t go on it by itself\. Say its colors instead, like “make it dark blue and white”\./)
  assert.equal(JSON.stringify(w.nodes()), before)
  await w.ask('make it dark blue and white')
  assert.notEqual(JSON.stringify(w.nodes()), before)
})
test('a slate that goes to another team while they wait for the one before is read as it is then', async () => {
  const slates = { s: { orgId: 'acme', userId: 'ana' } }, { teamLogo } = service({ slates }), [first, second] = [teamLogo({ userId: 'ana', slateId: 's' }), teamLogo({ userId: 'ana', slateId: 's' })]
  await first
  slates.s = { orgId: 'other', userId: 'ana' }
  assert.deepEqual(await second, { notOurs: true })
})
test('nobody without a team or a logo, no guest and no student gets one, and none goes on a class slate: no file is read for them', async () => {
  const { teamLogo, done } = service({ ofClass: ['class'] })
  for (const who of [{ userId: 'ben', slateId: 'plain' }, { userId: 'lone', slateId: 's' }, { userId: 'guest', slateId: 's' }, { userId: 'sam', slateId: 's' }, { userId: 'nobody', slateId: 's' }, { userId: 'ana', slateId: 'class' }, { userId: 'ana' }, {}]) assert.equal(await teamLogo(who), null, JSON.stringify(who))
  assert.deepEqual([done.read, done.stored], [[], []])
})
test('a logo that cannot be read, is too large, or is one photo too many this hour is no logo, and nothing breaks', async () => {
  const none = [{ more: { read: async () => { throw new Error('gone') } } }, { more: { read: async () => null } }, { bytes: Buffer.alloc(8 * 1024 * 1024 + 1) }, { more: { classCopy: async () => { throw new Error('no answer') } } }, { more: { photos: { limit: { take: () => false } } } }]
  for (const one of none) { const { teamLogo, done } = service(one); assert.equal(await teamLogo({ userId: 'ana', slateId: 's', teamId: 'acme' }), null); assert.equal(done.stored.length, 0) }
})
test('past the hour\'s photos no file is read, and a person\'s files are read one at a time', async () => {
  const full = service({ more: { photos: { limit: { take: () => false } } } })
  assert.equal(await full.teamLogo({ userId: 'ana', slateId: 's', teamId: 'acme' }), null)
  assert.deepEqual(full.done.read, [])
  let at = 0, most = 0
  const { teamLogo } = service({ more: { read: async () => { at += 1; most = Math.max(most, at); await new Promise((go) => setTimeout(go, 5)); at -= 1; return Buffer.from('\x89PNG....') } } })
  const all = await Promise.all(Array.from({ length: 5 }, () => teamLogo({ userId: 'ana', slateId: 's', teamId: 'acme' })))
  assert.deepEqual([most, all.filter(Boolean).length], [1, 5])
})
test('a file with nothing to see in it is no logo: nothing is kept and nothing is claimed', async () => {
  const { teamLogo, done } = service({ more: { look: async () => NOTHING } })
  assert.equal(await teamLogo({ userId: 'ana', slateId: 's', teamId: 'acme' }), null)
  assert.equal(done.stored.length, 0)
})
test('a file too large to be cleaned as it is is drawn smaller, not refused', async () => {
  // (a photo-like file of 4 MB was refused once, while one of 12 went on)
  for (const size of [4, 9, 19].map((n) => n * 1024 * 1024)) {
    const { teamLogo, done } = service({ bytes: Buffer.alloc(size, 1), more: { smaller: async (bytes) => Buffer.from(`smaller than ${bytes.length}`) } })
    assert.ok(await teamLogo({ userId: 'ana', slateId: 's', teamId: 'acme' }))
    assert.equal(String(done.stored[0].bytes), `smaller than ${size}`)
  }
})
test('an SVG is drawn as a picture, as sharp as a photo', async () => {
  for (const svg of ['<svg xmlns="http://www.w3.org/2000/svg" width="100" height="40"/>', '\ufeff<?xml version="1.0"?><svg/>']) {
    const { teamLogo, done } = service({ bytes: Buffer.from(svg) })
    assert.ok(await teamLogo({ userId: 'ana', slateId: 's', teamId: 'acme' }))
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
  assert.deepEqual(lookAt(9, 9, () => null), { cut: null, inks: [], nothing: true })
  // faint all over is still something: read by what there is
  const faint = lookAt(60, 60, (x, y) => (round(x, y, 30, 30, 20) ? GREEN : null))
  const data = Uint8Array.from(Array.from({ length: 3600 }, (_, i) => (round(i % 60, Math.floor(i / 60), 30, 30, 20) ? [...GREEN, 90] : [0, 0, 0, 0])).flat())
  assert.deepEqual(logoLook({ width: 60, height: 60, data }), faint)
})
test('its see-through edges are cut off, and a plate has the same room on all four sides', async () => {
  const drawn = [], letters = (x, y) => (x >= 20 && x < 116 && y >= 30 && y < 60 && (x - 20) % 12 < 4 ? WHITE : null)
  const shot = { width: 200, height: 80, data: Uint8Array.from(Array.from({ length: 200 * 80 }, (_, i) => (letters(i % 200, Math.floor(i / 200)) ? [255, 255, 255, 255] : [0, 0, 0, 0])).flat()) }
  assert.deepEqual(logoLook(shot).cut, { x: 0.1, y: 0.375, width: 0.44, height: 0.375 })
  const { teamLogo, done } = service({ more: { look: async () => shot, draw: async (svg) => { drawn.push(String(svg)); return { png: Buffer.from('drawn'), width: 1300, height: 600 } } } })
  const got = await teamLogo({ userId: 'ana', slateId: 's', teamId: 'acme' })
  assert.deepEqual(got.inks, [{ color: '#ffffff', least: 4.5 }])
  // (the picture is 600 by 240)
  assert.match(drawn[0], /^<svg [^>]*width="264" height="90"[^>]*><svg x="0" y="0" width="264" height="90" viewBox="60 90 264 90"><image width="600" height="240"/)
  assert.equal((await teamLogo({ userId: 'ana', slateId: 's', teamId: 'acme', plate: true })).plate, true)
  assert.match(drawn[1], /width="318" height="144"[^>]*><rect width="318" height="144" rx="20" fill="#16181d"\/><svg x="27" y="27" width="264" height="90"/)
  assert.deepEqual(done.stored.map(({ bytes }) => String(bytes)), ['drawn', 'drawn'])
  // one that cannot be read goes on as it is, and says so by leaving its colors out
  const { teamLogo: unseen } = service({ more: { look: async () => { throw new Error('busy') } } })
  assert.deepEqual(await unseen({ userId: 'ana', slateId: 's', teamId: 'acme' }), LOGO)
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
async function talking({ logo = LOGO, onPlate = null, place = null, crowded = null, meanwhile = null, kit = { hasKit: false } } = {}) {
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
  // (words all over what is free, up to the headline, or over it too)
  if (crowded) {
    const { box, parts } = readPages(slate.nodes).find((page) => page.id === id), like = parts.filter((o) => wordsOf(o)).sort((a, b) => b.fontSize - a.fontSize)[0], ink = inkOf(like), from = ink.x + ink.width
    for (let y = box.y + 4, i = 0; y < box.y + box.height - 20; y += 34, i += 1) {
      const beside = crowded === 'beside' && y + 30 > ink.y && y < ink.y + ink.height, x = beside ? from : box.x + 8
      slate.nodes.push({ options: { ...like, id: `more${i}`, name: `more${i}`, textXAlign: 'left', text: beside ? 'it has to stay here' : 'every word of this line has to stay where it is, all the way across', fontSize: box.width / 34, xPos: x, yPos: y, width: box.x + box.width - 8 - x, height: 30 } })
    }
  }
  const w = world({ nodes: slate.nodes, kit, host: { pageInView: () => id, made: () => ({ make: 'flyer', starter: 'big-words', text, told: '' }), now: () => NOW, logo: async (how) => { read += 1; asked.push(how); if (read === 1) meanwhile?.(w, readPages(w.nodes()).find((page) => page.id === id)); return how?.plate ? onPlate : logo } } })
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
test('the logo and another size in one sentence: it waits for one Keep, is on the new page too, and one undo takes both back', async () => {
  const { w, id } = await talking(), pictures = () => readPages(w.nodes()).filter((page) => page.parts.some((o) => o.image === LOGO.url)).map(({ name }) => name), before = JSON.stringify(w.nodes()), names = () => readPages(w.nodes()).map(({ name }) => name), was = names()
  const { reply } = await w.ask('put our logo on it and give me a story')
  assert.match(reply, /Your logo is on .*story.*waits for your Keep\.$/is)
  assert.equal(JSON.stringify(w.nodes()), before)
  await w.ask('keep it')
  assert.deepEqual(names(), [...was, 'Story'])
  assert.ok(pictures().includes('Story') && pictures().includes(readPages(w.nodes()).find((page) => page.id === id).name), pictures().join(', '))
  await w.ask('undo that')
  assert.deepEqual([names(), pictures()], [was, []])
})
test('on a slate that is not their team\'s the chat says why it did not come, offers the file, and nothing is on the page', async () => {
  const some = await talking({ logo: { notOurs: true } }), before = JSON.stringify(some.w.nodes()), { reply, attach } = await some.w.ask('put our logo on it')
  assert.match(reply, /^This slate isn’t your team’s, so your team’s logo doesn’t go on it by itself\. Choose the picture file of your logo\./)
  assert.deepEqual([attach.intent.card, attach.intent.args.logo, some.read()], ['photos', true, 1])
  assert.equal(JSON.stringify(some.w.nodes()), before)
  // with none in their kit it is only asked for, as before
  assert.match((await (await talking({ logo: null })).w.ask('put our logo on it')).reply, /^Choose the picture file of your logo\./)
  // the slate went to another team before the plate was asked for: none either
  const later = await talking({ logo: { ...LOGO, inks: [{ color: '#ffffff', least: 3 }, { color: '#111111', least: 3 }] }, onPlate: { notOurs: true } })
  assert.match((await later.w.ask('put our logo on it')).reply, /^This slate isn’t your team’s/)
  assert.equal(logoOn(readPages(later.w.nodes()).find((one) => one.id === later.id)) ?? null, null)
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
// ---- air
const DESIGNS = [
  ['flyer', 'unzipped', 'Open day at Fern & Fig nursery, March 6, 10 am to 4 pm, 210 Main Street'], ['flyer', 'empty-seat', 'We are hiring a weekend florist at Fern & Fig, Saturdays and Sundays, call 612 555 0148'],
  ['flyer', 'big-words', 'Spring sale at Fern & Fig, March 6, 10 am to 4 pm, 20% off all plants, 210 Main Street'], ['menu', 'one-skewer', 'Lunch menu for Fern & Fig cafe: Tomato soup $7, Grilled cheese $9, Fig salad $11, Lemonade $4'],
  ['business-card', 'house-number', 'Business card for Dana Reed, florist, Fern & Fig, 210 Main Street, 612 555 0148, dana@fernfig.example'], ['post', 'pistachio-bar', 'New at Fern & Fig: potting class on March 6 at 2 pm'],
  ['story', 'a-lot', 'Fern & Fig spring sale, 20% off all plants, March 6'], ['card', 'wont-forget', 'Thank you card from Fern & Fig to Ana for a great first year'],
  ['flyer', 'big-words', 'Spring sale at Fern & Fig, March 6, 10 am to 4 pm, 20% off all plants, 210 Main Street', 'a photo behind'],
]
const lettering = (color) => [{ color, least: 4.5 }], LOGOS = { wide: [578, 140, lettering('#1f7b4e')], badge: [400, 400, []], white: [463, 92, lettering('#ffffff')], tall: [188, 674, lettering('#7c3092')], long: [1155, 75, lettering('#14223f')] }
async function pagesWith(make, starter, text, photo) {
  const one = wordStarter(await loadStarter(starter), make, startersFit(make, text, NOW).said), id = `${one.page}_page`
  let slate = { options: { id: 's' }, nodes: [] }
  for (const plan of pagedPlans(one.starter, { first: one.page }).plans) slate = applyPlanToJSON(slate, plan).slate
  let pages = readPages(slate.nodes)
  if (photo) pages = pages.map((page) => ({ ...page, parts: [{ id: `photo-${page.id}`, image: 'x', photo: { width: 900, height: 1160 }, xPos: page.box.x, yPos: page.box.y, width: page.box.width, height: page.box.height }, ...page.parts.filter((o) => wordsOf(o))] }))
  return { id, pages }
}
/** What the drawings of a page paint at a point: a color, or null. */
const paintedAt = (page, [x, y]) => page.parts.filter((o) => o.svgContent).map((o) => { const b = boxOf(o); return paintsAt({ svg: o.svgContent, fit: o.artwork?.fit, align: o.artwork?.align }, b, [[(x - b.x) / b.width, (y - b.y) / b.height]])?.[0] ?? null }).filter(Boolean).map((paint) => (paint === UNKNOWN ? 'unknown' : paint.hex)).at(-1) ?? null
test('a logo has air on every side: half its shorter side, and 3 of 100 of the page, to any word and figure', async () => {
  let stands = 0
  const without = []
  for (const design of DESIGNS) for (const [name, [width, height, inks]] of Object.entries(LOGOS)) {
    const { id, pages } = await pagesWith(...design), photo = { url: 'own', width, height, inks, plated: { url: 'plate', ...plateOf({ width, height }, inks), plate: true } }
    const on = logosOn(pages, id, photo, () => ({ x: 0, y: 0 }))
    if (on.none) without.push(`${design[1]} ${name}`)
    for (const { page: at, boxes: [box] } of on.places) {
      if (!at) continue
      const page = pages.find((one) => one.id === at), least = Math.max(Math.min(box.width, box.height) / 2, page.box.width * 0.03) - 0.2, said = `${design[1]}${design[3] ? ', a photo' : ''}, ${page.name}, ${name}`
      stands += 1
      for (const o of page.parts.filter((part) => wordsOf(part))) {
        const b = inkOf(o), across = Math.max(b.x - box.x - box.width, box.x - b.x - b.width), down = Math.max(b.y - box.y - box.height, box.y - b.y - b.height)
        assert.ok(Math.max(across, down) >= least, `${said}: ${Math.round(Math.max(across, down))} of ${Math.round(least)} to “${wordsOf(o)}”`)
      }
      if (design[3] || design[1] === 'house-number') continue // (a photo or bricks lie all around it)
      // all around it the page is as it is under the logo itself: no figure begins there
      const under = paintedAt(page, [box.x + box.width / 2, box.y + box.height / 2])
      for (let i = 0; i <= 24; i += 1) for (const [x, y] of [[box.x - least + (i / 24) * (box.width + 2 * least), box.y - least], [box.x - least + (i / 24) * (box.width + 2 * least), box.y + box.height + least], [box.x - least, box.y - least + (i / 24) * (box.height + 2 * least)], [box.x + box.width + least, box.y - least + (i / 24) * (box.height + 2 * least)]]) {
        if (x < page.box.x || y < page.box.y || x > page.box.x + page.box.width || y > page.box.y + page.box.height) continue
        assert.equal(paintedAt(page, [x, y]), under, `${said}: a figure at ${Math.round(x - page.box.x)}, ${Math.round(y - page.box.y)}`)
      }
    }
  }
  assert.ok(stands > 80 && !without.length, `${stands} stand; none on ${without}`)
})
test('where a page has no quiet place nothing is squeezed in, and a smaller headline is offered only where that makes room', async () => {
  const some = await talking({ crowded: 'beside' }), of = () => readPages(some.w.nodes()).find((page) => page.id === some.id), sized = () => Math.max(...of().parts.filter((o) => wordsOf(o)).map((o) => o.fontSize))
  const was = structuredClone(some.w.nodes()), before = sized(), { reply } = await some.w.ask('put our logo on it')
  assert.match(reply, /^There is no quiet place for your logo here\. Shall I make the headline smaller\?/)
  assert.deepEqual(some.w.nodes(), was)
  // a yes does both, clear of every word
  const { reply: done } = await some.w.ask('yes')
  assert.match(done, /smaller, from \d+ to \d+\. Your logo is on the /)
  assert.ok(sized() < before)
  const logo = boxOf(logoOn(of())), least = Math.max(Math.min(logo.width, logo.height) / 2, of().box.width * 0.03) - 0.2
  for (const o of of().parts.filter((part) => wordsOf(part))) { const b = inkOf(o); assert.ok(Math.max(b.x - logo.x - logo.width, logo.x - b.x - b.width, b.y - logo.y - logo.height, logo.y - b.y - b.height) >= least, wordsOf(o)) }
  // full everywhere: nothing is offered that would not help
  const full = await talking({ crowded: 'all' }), as = structuredClone(full.w.nodes()), { reply: no } = await full.w.ask('put our logo on it')
  assert.equal(no, 'There is no quiet place for your logo here, so I left it off. Take something out, or make some words smaller, and say it again.')
  assert.deepEqual(full.w.nodes(), as)
})

test('in the place a design keeps for a logo, too: on a plate where it would be lost', async () => {
  const onPlate = { ...LOGO, url: 'https://files.example/u_ana_2.png', plate: true }
  for (const [place, ink, plate] of [[0.85, '#ffffff', false], [0.85, '#111111', true], [0.02, '#111111', false], [0.02, '#ffffff', true]]) {
    const some = await talking({ logo: { ...LOGO, inks: [{ color: ink, least: 3 }] }, onPlate, place }), { reply } = await some.w.ask('put our logo on it')
    assert.equal(some.w.nodes().find(({ options }) => options.id === 'logo_place').options.image, plate ? onPlate.url : LOGO.url, `${ink} at ${place}`)
    assert.equal(/on a plate/.test(reply), plate, reply)
  }
})
test('a logo somebody put in that place stays, and a locked place is said to be locked', async () => {
  const has = await talking({ place: 0.85 })
  has.w.edit('logo_place', { image: 'https://files.example/theirs.png' })
  assert.match((await has.w.ask('put our logo on it')).reply, /^There is a logo on it already/)
  assert.equal(has.w.nodes().find(({ options }) => options.id === 'logo_place').options.image, 'https://files.example/theirs.png')
  // one they put somewhere else on the page, with the place still empty: no second one
  const elsewhere = await talking({ place: 0.85 }), words = readPages(elsewhere.w.nodes()).find((page) => page.id === elsewhere.id).parts.find((o) => wordsOf(o))
  elsewhere.w.edit(words.id, { text: '', image: 'https://files.example/mine.png', partName: 'Logo' })
  assert.match((await elsewhere.w.ask('put our logo on it')).reply, /^There is a logo on it already/)
  assert.equal(elsewhere.w.nodes().filter(({ options }) => options.image).length, 1)
  const locked = await talking({ place: 0.85 })
  locked.w.edit('logo_place', { isLocked: true })
  assert.equal((await locked.w.ask('put our logo on it')).reply, 'The place for your logo is locked, so I left it. Unlock it first.')
  assert.ok(!locked.w.nodes().some(({ options }) => options.image))
})
test('somebody else\'s logo is never ours: they choose its file', async () => {
  for (const words of ['add the Nike logo', 'add the sponsor logo', 'use their logo', 'put his company logo on it', 'add our sponsor\'s logo', 'put the restaurant\'s logo on it']) {
    const some = await talking()
    assert.match((await some.w.ask(words)).reply, /^Choose the picture file/, words)
    assert.equal(some.read(), 0, words)
  }
  for (const words of ['put our logo on it', 'add my logo', 'put the logo on the flyer', 'use our company logo', 'add our school\'s logo', 'add the team\'s logo']) assert.match((await (await talking()).w.ask(words)).reply, /^Your logo is on the /, words)
})
test('what changes while the logo is fetched counts: words moved there stay clear, a place locked meanwhile is left', async () => {
  const first = await talking()
  await first.w.ask('put our logo on it')
  const at = boxOf(logoOn(readPages(first.w.nodes()).find((page) => page.id === first.id)))
  for (const words of ['put our logo on it', 'make the headline smaller and put our logo on it']) {
    const some = await talking({ meanwhile: (w, page) => w.edit(page.parts.filter((o) => wordsOf(o)).sort((a, b) => a.fontSize - b.fontSize)[0].id, { xPos: at.x, yPos: at.y }) })
    assert.match((await some.w.ask(words)).reply, /Your logo is on the /)
    clear(readPages(some.w.nodes()).find((page) => page.id === some.id))
  }
  const locked = await talking({ place: 0.85, meanwhile: (w) => w.edit('logo_place', { isLocked: true }) })
  assert.match((await locked.w.ask('put our logo on it')).reply, /^The place for your logo is locked/)
  assert.ok(!locked.w.nodes().some(({ options }) => options.image))
})
test('a page in a gradient is no plain field: the logo goes on its plate there', () => {
  const box = { x: 0, y: 0, width: 800, height: 1000 }, fillGradient = { type: 'linear', angle: 90, stops: [{ offset: 0, color: '#ffffff' }, { offset: 1, color: '#111111' }] }
  const words = { id: 'w', text: 'Spring sale', fontSize: 60, textXAlign: 'left', xPos: 60, yPos: 400, width: 500, height: 90 }, inks = [{ color: '#111111', least: 4.5 }], photo = { url: 'own', width: 300, height: 100, inks }
  const page = (options) => ({ id: 'p', name: 'Flyer', box, options: { id: 'p', backgroundColor: '#ffffff', ...options }, size: { unit: 'px' }, parts: [words] })
  const on = (one, more = {}) => logosOn([one], 'p', { ...photo, ...more }, () => ({ x: 0, y: 0 }))
  assert.equal(on(page({})).places[0].photo.url, 'own')
  assert.equal(on(page({ fillGradient })).lost, true)
  assert.equal(on(page({ fillGradient }), { plated: { url: 'plate', ...plateOf(photo, inks), plate: true } }).places[0].photo.url, 'plate')
  const place = { id: 'l', slot: 'logo', xPos: 60, yPos: 60, width: 200, height: 80 }
  assert.deepEqual([lostIn(page({}), place, inks), lostIn(page({ fillGradient }), place, inks)], [false, true])
})
test('"choose a logo file" is for another one, and without a stored logo they choose a file as before', async () => {
  const some = await talking()
  assert.match((await some.w.ask('choose a logo file')).reply, /^Choose the picture file of your logo\./)
  assert.equal(some.read(), 0)
  const none = await talking({ logo: null })
  assert.match((await none.w.ask('put our logo on it')).reply, /^Choose the picture file of your logo\./)
  assert.ok(!none.w.nodes().some(({ options }) => options.image))
})

// ---- in the first request
const FAIR = 'a flyer for our fair, May 9 at Town Hall, with our logo'
async function made(words, { logo = LOGO, count = 1 } = {}) {
  const asked = [], design = designContext(designOf('flyer'), designBrief([words], designOf('flyer')), null, NOW), shown = []
  await makeReady({ ask: async () => null, picture: pictureOf, pixels: pixelsOf, publish: async (one) => { shown.push(one) }, logo: async (how) => { asked.push(how?.plate === true); return typeof logo === 'function' ? logo(how) : logo } }, { design, config: designConfig({}, {}), routes: { idea: null }, served: servedBy(design, { least: count }), now: NOW, count })
  return { ...shown[0], all: shown, asked }
}
const crosses = (a, b) => Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 1 && Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 1
function onIt(notes, shape = 2.5) {
  const [page] = readPages(slateOf(notes).nodes), logo = page.parts.find((o) => o.image), box = boxOf(logo)
  assert.ok(isLogo(logo) && Math.abs(box.width / box.height - shape) < 0.05, `${box.width} x ${box.height}`)
  for (const one of page.parts.filter((o) => wordsOf(o))) assert.ok(!crosses(inkOf(one), box), wordsOf(one))
}
test('asked for in the request, it is on the page, over no words, and the reply says which one', async () => {
  for (const [words, said] of [[FAIR, /Your team’s logo is on it \(“acme\.png”, from your brand kit\)\./], ['un volante para la feria, 9 de mayo, con nuestro logo', /El logo de tu equipo ya está puesto \(“acme\.png”/], ['ein Flyer für unser Fest, 9. Mai, mit unserem Logo', /Das Logo deines Teams ist drauf \(“acme\.png”/]]) {
    const one = await made(words)
    assert.match(one.say, said); assert.doesNotMatch(one.say, /not on it yet|aún no está|fehlt noch/); onIt(one.notes)
    assert.deepEqual(one.asked, [false])
    // (what the page was made of is the template's, so a change of the page leaves the logo alone)
    assert.ok(!one.ready.prints.some(({ id }) => /logo/.test(id)))
  }
})
test('it is on each of three at once, read a single time', async () => {
  const { all, asked } = await made(FAIR, { count: 3 })
  assert.ok(all.length > 1); for (const one of all) if (/is on it/.test(one.say)) onIt(one.notes)
  assert.ok(all.some(({ say }) => /is on it/.test(say))); assert.deepEqual(asked, [false])
})
test('one it would be lost on has it on its plate; no plate to be had, and the reply says how to ask for it again', async () => {
  const inks = [{ color: '#ffffff', least: 3 }, { color: '#111111', least: 3 }], plate = plateOf(LOGO, inks), plated = { ...LOGO, url: 'https://files.example/plate.png', width: plate.width, height: plate.height, plate: true }
  const { notes } = await made(FAIR), [page] = readPages(slateOf(notes.filter((note) => !note.photo)).nodes), none = page.options.backgroundColor
  const lost = { ...LOGO, inks: [{ color: none, least: 3 }] }, with_ = await made(FAIR, { logo: (how) => (how?.plate ? plated : lost) }), without = await made(FAIR, { logo: (how) => (how?.plate ? null : lost) })
  assert.deepEqual([with_.asked, without.asked], [[false, true], [false, true]])
  onIt(with_.notes, plated.width / plated.height); assert.match(JSON.stringify(with_.notes), /plate\.png/); assert.match(with_.say, /is on it/)
  assert.ok(!without.notes.some((note) => note.photo)); assert.match(without.say, /Your logo is not on it yet/); assert.doesNotMatch(without.say, /no room/)
})
test('it is their own logo they ask for: another company\'s, or a place left for one, never brings the team\'s', async () => {
  const asked = (words) => teamLogoAsked(designContext(designOf('flyer'), `flyer for the fair, May 9, ${words}`, { nodes: [] }, NOW, []))
  for (const words of ['with our logo', 'with my logo', 'use the logo', 'with our school logo', 'with the team logo', 'with our company’s logo', 'logo at the top', 'con nuestro logo', 'avec notre logo', 'com o nosso logo', 'mit unserem Logo', 'mit unserem Vereinslogo']) assert.equal(asked(words), true, words)
  for (const words of ['use the sponsor\'s logo', 'with our sponsor\'s logo', 'with our client\'s logo at the top', 'with the Nike logo', 'with his logo', 'use the logo of our sponsor', 'mit dem Logo des Sponsors', 'con el logo del patrocinador', 'avec le logo du sponsor', 'com o logo do patrocinador', 'leave space for our logo', 'leave room for the logo', 'without our logo']) assert.equal(asked(words), false, words)
  const one = await made('a flyer for our fair, May 9 at Town Hall, use the sponsor\'s logo'); assert.deepEqual(one.asked, []); assert.match(one.say, /not on it yet/)
})
test('nobody asked: nothing is read and no logo is on it', async () => {
  for (const words of ['a flyer for our fair, May 9 at Town Hall', 'a flyer for the concert, May 9, 6 pm, Mill Hall. We unveil our logo at the end', 'a flyer for our fair, May 9 at Town Hall, without our logo']) {
    const one = await made(words)
    assert.deepEqual(one.asked, [], words); assert.ok(!one.notes?.some((note) => note.photo) && !/logo is on it/.test(one.say ?? ''), words)
  }
})
test('a team with none, or a reading that fails, is told how to put a file there, as before', async () => {
  for (const logo of [null, () => { throw new Error('busy') }]) {
    const one = await made(FAIR, { logo })
    assert.match(one.say, /Your logo is not on it yet/); assert.ok(!one.notes.some((note) => note.photo))
  }
  assert.equal(await logoFor(async () => null)([[]]), null)
})
test('a slate of another team has no logo on its new design, as with none in the kit, and an answer without a picture is never taken for one', async () => {
  const other = async () => ({ notOurs: true }), lost = { ...LOGO, inks: ['#ffffff', '#111111', '#808080'].map((color) => ({ color, least: 22 })) }
  for (const words of [FAIR, 'ein Flyer für unser Fest, 9. Mai, mit unserem Logo']) {
    const [one, none] = [await made(words, { logo: other }), await made(words, { logo: null })]
    assert.equal(one.say, none.say); assert.deepEqual(one.notes.filter((note) => note.photo), []); assert.doesNotMatch(one.say, /undefined|acme/)
  }
  // by the time its plate is asked for, the slate is another team's
  const later = await made(FAIR, { logo: async (how) => (how?.plate ? { notOurs: true } : lost) })
  assert.deepEqual(later.asked, [false, true]); assert.deepEqual(later.notes.filter((note) => note.photo), []); assert.doesNotMatch(later.say, /is on it \(/)
  // and one picked from the finished pages
  const page = (logo) => pageOf({ template: 'event/one-big-thing', words: FAIR, kind: 'flyer', now: NOW, logo }), [picked, plain] = [await page(other), await page(async () => null)]
  assert.equal(picked.say, plain.say); assert.ok(!picked.notes.some((note) => note.photo))
})
test('a page picked from the finished ones has it too, and the reply no longer says it is missing', async () => {
  const page = (logo) => pageOf({ template: 'event/one-big-thing', words: FAIR, kind: 'flyer', now: NOW, logo }), one = await page(async () => LOGO), none = await page(null), { plans } = putOn(one, { x: 300, y: 40, id: 'page' })
  onIt(one.notes); assert.equal(readPages(plans.reduce((slate, plan) => applyPlanToJSON(slate, plan).slate, { options: {}, nodes: [] }).nodes)[0].parts.filter((o) => o.image).length, 1)
  assert.match(toldOf(one), /Your team’s logo is on it \(“acme\.png”/); assert.doesNotMatch(toldOf(one), /not on it yet/); assert.match(toldOf(none), /Your logo is not on it yet/)
})
