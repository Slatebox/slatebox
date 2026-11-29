// The weekly digest's post to Slack through the real recipes runtime (scripts/fakes/recipe-world.mjs)
// and the real Slack vendor over a fake Web API: with no permission the post waits as an approval
// card and nothing is sent; approving it sends exactly one post, in that channel, linking the digest
// slate, recorded as an outside write; reruns that week never post again (a declined card stays
// declined); with the standing permission for that one channel the next week's post goes by itself,
// once; a permission for another channel does not cover it.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/recipe-slack-post.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import S4 from '../enterprise/recipes/slack-digest/index.mjs'
import { CHANNEL, MESSAGES } from '../enterprise/recipes/_slack-ledger/fixtures/checkout.mjs'
import { createRecipeWorld } from './fakes/recipe-world.mjs'
import { slackWorld } from './fakes/slack-recipe-world.mjs'

const MONDAY = Date.parse('2026-11-23T07:30:00Z')
const WEEK = 7 * 86400000
const LEADERS = 'C0LEADERS01'
const OTHER = 'C0RANDOM001'

async function setup({ post = { channel: LEADERS, format: 'bullets' } } = {}) {
  const sw = slackWorld({ owner: 'ana' })
  sw.clock.at = MONDAY
  await sw.deliver(MESSAGES)
  const w = createRecipeWorld({ recipes: [S4], realVendors: { slack: sw.vendor }, now: MONDAY })
  const advance = (ms) => {
    w.advance(ms)
    sw.clock.at += ms
  }
  const drive = w.projects.addDrive({ ownerId: 'ana', name: 'Leadership' })
  const ana = w.person('ana')
  const { recipe } = await w.service.create(ana, drive, { recipeId: 'slack-digest', config: { channels: [CHANNEL.id], ...(post && { post }) } })
  await w.service.activate(ana, recipe.instanceId)
  const [first] = await w.drain()
  const again = async () => {
    advance(60_000)
    await w.service.runNow(ana, recipe.instanceId)
    const [out] = await w.drain()
    return out
  }
  const outsideWrites = () => w.audits.filter((a) => a.action === 'recipe.outside_write')
  return { sw, w, ana, id: recipe.instanceId, first, again, advance, outsideWrites }
}

test('no permission: the post waits as a card and nothing is sent; approving sends one post with the digest\'s link; reruns that week never post again', async () => {
  const { sw, w, ana, id, first, again, outsideWrites } = await setup()
  assert.deepEqual(first.result.writes.map((x) => x.state), ['card'])
  assert.equal(sw.api.posted.length, 0, 'nothing reaches Slack without the person')
  assert.equal(outsideWrites().length, 0)
  const cardId = first.result.writes[0].cardId
  const card = await w.store.cards.findOne({ _id: cardId })
  assert.equal(card.state, 'waiting')
  assert.deepEqual(card.target, { channel: LEADERS })
  assert.match(card.body.slateUrl, /^https:\/\/app\.test\/canvas\//, 'the card carries the digest slate\'s address')
  assert.equal(card.body.slateRef, undefined)

  const rerun = await again()
  assert.deepEqual(rerun.result.writes.map((x) => [x.state, x.cardId]), [['card', cardId]], 'the same card, never a second one')

  assert.equal((await w.service.decideWrite(ana, cardId, 'approve')).state, 'done')
  assert.equal(sw.api.posted.length, 1)
  const [posted] = sw.api.posted
  assert.equal(posted.channel, LEADERS)
  assert.match(posted.text, /^Week of Nov 16 digest for #proj-checkout: \d+ decisions?, \d+ slipped, \d+ open questions?\.\n• /, 'the head line, then the bullets')
  assert.match(posted.text, /\nhttps:\/\/app\.test\/canvas\/\S+$/, 'the post links the digest slate')
  assert.equal(outsideWrites().length, 1)
  assert.equal(outsideWrites()[0].details.kind, 'slack.post')

  for (let n = 0; n < 2; n++) assert.deepEqual((await again()).result.writes, [], `rerun ${n + 1} after the post: nothing proposed`)
  assert.equal(sw.api.posted.length, 1, 'exactly one post for the week')
  assert.equal(id, (await w.store.cards.findOne({ _id: cardId })).instanceId)
})

test('a declined post stays declined for the week; the next week asks again', async () => {
  const { sw, w, ana, first, again, advance } = await setup()
  await w.service.decideWrite(ana, first.result.writes[0].cardId, 'decline')
  assert.deepEqual((await again()).result.writes, [])
  advance(WEEK)
  const next = await again()
  assert.deepEqual(next.result.writes.map((x) => x.state), ['card'])
  assert.notEqual(next.result.writes[0].cardId, first.result.writes[0].cardId)
  assert.equal(sw.api.posted.length, 0)
})

test('with the permission for that one channel the next week\'s post goes by itself, once; a permission for another channel does not cover it', async () => {
  const { sw, w, ana, id, again, advance, outsideWrites } = await setup()
  await w.service.grant(ana, id, { kind: 'slack.post', scope: { channels: [OTHER] } })
  advance(WEEK)
  const elsewhere = await again()
  assert.deepEqual(elsewhere.result.writes.map((x) => x.state), ['card'], 'another channel\'s permission: still a card')
  assert.equal(sw.api.posted.length, 0)

  await w.service.grant(ana, id, { kind: 'slack.post', scope: { channels: [LEADERS] } })
  const granted = await again()
  assert.deepEqual(granted.result.writes.map((x) => x.state), ['done'])
  assert.equal(sw.api.posted.length, 1)
  assert.equal(sw.api.posted[0].channel, LEADERS)
  assert.match(sw.api.posted[0].text, /https:\/\/app\.test\/canvas\//)
  assert.equal((await w.store.cards.findOne({ _id: elsewhere.result.writes[0].cardId })).state, 'done', 'the waiting card is settled by the post')
  assert.equal(outsideWrites().length, 1)
  assert.deepEqual((await again()).result.writes, [], 'the same week again: no second post')
  assert.equal(sw.api.posted.length, 1)
  await assert.rejects(w.service.grant(ana, id, { kind: 'slack.post', scope: { channels: [LEADERS, OTHER] } }), 'one channel per permission')
})

test('no post set up: no write, and no card', async () => {
  const { sw, w, first } = await setup({ post: null })
  assert.deepEqual(first.result.writes, [])
  assert.equal((await w.store.cards.find({}).toArray()).length, 0)
  assert.equal(sw.api.posted.length, 0)
})
