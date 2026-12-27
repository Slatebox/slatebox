// "Our logo" when the team has one in its brand kit: it goes on the page at once and the reply says which one it is. Only when somebody asks
// for it in words, only their own team's, never for a guest or a student and never on a class slate (web/app/server/design/team-logo.mjs).
import '../web/app/imports/api/common/design/fonts/offer-here.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { loadContent } from 'slateboxjs/design'
import { boxOf, isLogo, readPages, sizesOf, wordsOf } from '../web/app/imports/api/common/design/pages.mjs'
import { inkOf } from '../web/app/imports/api/common/design/room.mjs'
import { loadStarter, pagedPlans, startersFit, wordStarter } from '../web/app/imports/api/common/make/starters.mjs'
import { createTeamLogo } from '../web/app/server/design/team-logo.mjs'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { pageWords } from './design-starters-still.mjs'
import { world } from './fixtures/design-world.mjs'

await loadContent()
await pageWords()
const NOW = new Date('2026-12-26T12:00:00Z'), LOGO = { name: 'acme.png', url: 'https://files.example/u_ana_1.png', width: 600, height: 240 }

// ---- the server's reading
const PEOPLE = { ana: { orgId: 'acme' }, ben: { orgId: 'plain' }, lone: {}, guest: { isAnonymous: true, orgId: 'acme' }, sam: { orgId: 'acme', classroom: { student: true } } }
const kitLogo = (url, name = 'acme.png') => ({ logo: { value: { name, url } } })
function service({ kits = { acme: kitLogo('/a.png'), other: kitLogo('/theirs.png', 'theirs.png') }, bytes = Buffer.from('\x89PNG....'), ofClass = [], more = {} } = {}) {
  const done = { teams: [], read: [], stored: [], drawn: [] }
  const teamLogo = createTeamLogo({
    loadUser: async (id) => PEOPLE[id] ?? null, teamBrand: async (orgId) => { done.teams.push(orgId); return kits[orgId] ?? {} }, classCopy: async ({ slateId }) => ofClass.includes(slateId),
    read: async (url) => { done.read.push(url); return bytes }, draw: async (_, { density }) => { done.drawn.push(density); return { png: Buffer.from('png'), width: 100, height: 40 } },
    photos: { limit: { take: () => true }, cleanPicture: async (one) => ({ bytes: one, width: 600, height: 240, type: 'image/png', ext: 'png' }), store: async (one) => { done.stored.push(one); return { url: `https://files.example/u_${one.userId}_1.png` } } }, warn() {}, ...more,
  })
  return { teamLogo, done }
}
test('whoever asks gets their own team\'s logo, as a photo of their own', async () => {
  const { teamLogo, done } = service()
  assert.deepEqual(await teamLogo({ userId: 'ana', slateId: 's' }), LOGO)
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

// ---- on a page that is there
const meets = (a, b) => Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 1 && Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 1
const logoOn = (page) => page.parts.find((o) => o.image)
function clear(page) {
  const box = boxOf(logoOn(page))
  assert.ok(isLogo(logoOn(page)) && Math.abs(box.width / box.height - 2.5) < 0.05)
  for (const one of page.parts.filter((o) => wordsOf(o))) assert.ok(!meets(inkOf(one), box), wordsOf(one))
}
async function talking({ logo = LOGO } = {}) {
  const text = 'Spring sale at Fern & Fig, March 6, 10 am to 4 pm, 20% off all plants, 210 Main Street', one = wordStarter(await loadStarter('big-words'), 'flyer', startersFit('flyer', text, NOW).said)
  let slate = { options: { id: 's' }, nodes: [] }, read = 0
  for (const plan of pagedPlans(one.starter, { first: one.page }).plans) slate = applyPlanToJSON(slate, plan).slate
  const id = `${one.page}_page`, w = world({ nodes: slate.nodes, host: { pageInView: () => id, made: () => ({ make: 'flyer', starter: 'big-words', text, told: '' }), now: () => NOW, logo: async () => { read += 1; return logo } } })
  return { w, id, read: () => read }
}
test('"put our logo on it" puts it on every size at once, and says which one and how to take another', async () => {
  const { w, id } = await talking(), { reply, attach } = await w.ask('put our logo on it'), pages = readPages(w.nodes()), page = pages.find((one) => one.id === id)
  assert.match(reply, /^Your logo is on the .+ and the .+\. It is “acme\.png” from your team’s brand kit\. For another one, press Undo and say “choose a logo file”\./)
  assert.ok(!attach || attach.intent?.card !== 'photos')
  for (const one of [page, ...sizesOf(pages, page)]) clear(one)
  assert.match((await w.ask('put our logo on it')).reply, /There is a logo on it already/)
  assert.equal(readPages(w.nodes()).find((one) => one.id === id).parts.filter((o) => o.image).length, 1)
})
test('"choose a logo file" is for another one, and without a stored logo they choose a file as before', async () => {
  const some = await talking()
  assert.match((await some.w.ask('choose a logo file')).reply, /^Choose the picture file of your logo\./)
  assert.equal(some.read(), 0)
  const none = await talking({ logo: null })
  assert.match((await none.w.ask('put our logo on it')).reply, /^Choose the picture file of your logo\./)
  assert.ok(!none.w.nodes().some(({ options }) => options.image))
})
