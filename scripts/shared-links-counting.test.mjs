// What is counted of shared links and exports: totals only, a person's open never a program's fetch, and nothing at all of
// somebody who asked not to be counted. (server/shared-links/counting.mjs, growth.mjs LINK_STEPS, growth/link-readout.mjs)
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/shared-links-counting.test.mjs
import assert from 'node:assert/strict'
import test from 'node:test'
import { LINK_STEPS, LINK_STEP_LABELS, SIDE_STEPS, STEPS, linkStepKind, sourceFromLocation, viewerStepKind } from '../web/app/imports/api/common/growth.mjs'
import { linkReadout } from '../web/app/server/growth/link-readout.mjs'
import { createLinkCounts } from '../web/app/server/shared-links/counting.mjs'
import { mongoUnavailable } from './rooms-mongo.mjs'
import { makeLinksWorld, agent, person } from './shared-links-world.mjs'

const skip = mongoUnavailable()
const CHROME = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36'
const make = () => {
  const seen = []
  const counts = createLinkCounts({
    opened: async (id) => { seen.push(['opens', id]) },
    growth: { step: async (row) => { seen.push(['account', row.step, row.kind, row.userId]) }, anonymousStep: async ({ step, kind, source }) => { seen.push(['visitor', step, kind, source]) } },
  })
  return { seen, counts }
}

test('the steps and their kinds: known words only, beside the funnel', () => {
  for (const step of LINK_STEPS) {
    assert.ok(SIDE_STEPS.includes(step) && !STEPS.includes(step), step)
    assert.ok(LINK_STEP_LABELS[step])
  }
  for (const [step, kind] of [['export-made', 'pdf-agent'], ['export-made', 'mermaid-person'], ['link-made', 'agent'], ['link-off', 'person'], ['link-open', 'view-agent'], ['link-open', 'present-person'], ['link-file', 'pptx'], ['link-file', 'png-shown']]) assert.equal(linkStepKind(step, kind), kind)
  for (const [step, kind] of [['export-made', 'pdf'], ['export-made', 'exe-agent'], ['link-made', 'plan'], ['link-open', 'png-agent'], ['link-open', 'view-agent-plan'], ['link-file', 'AbCdEfGh'], ['link-file', 'png-agent'], ['link-file', 'exe-shown'], ['landing', 'agent'], ['link-open', null]]) assert.equal(linkStepKind(step, kind), null, `${step} ${kind}`)
  // the copy and the sign-up after it are the viewer steps, with two surfaces of their own
  assert.equal(viewerStepKind('viewer-copy-made', 'agentlink'), 'agentlink')
  assert.equal(viewerStepKind('viewer-signup', 'link-copy'), 'link-copy')
  assert.deepEqual(sourceFromLocation({ search: '?ref=viewer-copy&from=agentlink', path: '/s/x/copy' }), { source: 'viewer-copy', campaign: 'agentlink', tagged: true })
})

test('a person is counted once per open, with who made the link; programs and people who said no are not', () => {
  const { seen, counts } = make()
  const link = { _id: 'the-link', agentMade: true }
  const by = (headers) => ({ headers })
  assert.equal(counts.visited('link-open', 'view', link, by({ 'user-agent': CHROME })), true)
  assert.deepEqual(seen.splice(0), [['opens', 'the-link'], ['visitor', 'link-open', 'view-agent', 'shared-link']])
  counts.visited('link-file', 'png', { ...link, agentMade: false }, by({ 'user-agent': CHROME }))
  assert.deepEqual(seen.splice(0), [['visitor', 'link-file', 'png', 'shared-link']], 'a file fetched is not an open')
  for (const headers of [{ 'user-agent': CHROME, dnt: '1' }, { 'user-agent': CHROME, 'sec-gpc': '1' }, { 'user-agent': 'WhatsApp/2.24.1 A' }, { 'user-agent': 'node' }, { 'user-agent': 'node' }, {}, { 'user-agent': 'Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)' }, { 'user-agent': 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)' }])
    for (const step of ['link-open', 'link-file']) assert.equal(counts.visited(step, step === 'link-open' ? 'view' : 'png', link, by(headers)), false, JSON.stringify(headers))
  // programs that show a link's preview, by the names they give
  for (const agentName of ['Slackbot 1.0 (+https://api.slack.com/robots)', 'Slackbot-LinkExpanding 1.0', 'facebookcatalog/1.0', 'TelegramBot (like TwitterBot)', 'Iframely/1.3.1 (+https://iframely.com/docs/about)', 'Mozilla/4.0 (compatible; ms-office; MSOffice 16)', 'Microsoft Office/16.0 (Windows NT 10.0; Microsoft Outlook 16.0.1; Pro)', 'Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 (KHTML, like Gecko; Google-PageRenderer Google (+https://developers.google.com/+/web/snippet/)) Chrome/56.0 Safari/537.36', 'Mozilla/5.0 (Windows NT 5.1; rv:11.0) Gecko Firefox/11.0 (via ggpht.com GoogleImageProxy)', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/42.0 Safari/537.36 Edge/12.246 Mozilla/5.0 GoogleImageProxy', 'Bun/1.2.3'])
    for (const step of ['link-open', 'link-file']) assert.equal(counts.visited(step, step === 'link-open' ? 'view' : 'png-shown', link, by({ 'user-agent': agentName })), false, agentName)
  assert.deepEqual(seen, [])
  counts.made(link, agent('owner'))
  counts.off(link, person('owner'))
  counts.exported(agent('owner'), 'PDF')
  assert.deepEqual(seen, [['account', 'link-made', 'agent', 'owner'], ['account', 'link-off', 'person', 'owner'], ['account', 'export-made', 'pdf-agent', 'owner']])
})

test('over the real routes: a page view, a full download, apart from a picture shown somewhere, never a kept file, a look-ahead or a HEAD', { skip }, async (t) => {
  const world = await makeLinksWorld(t)
  const server = await world.server()
  const link = await server.links.share(agent('owner'), await world.slate())
  await server.links.share(agent('owner'), await world.slate())
  assert.deepEqual(world.counted.splice(0), [['made', 'agent']], 'bringing it up to date makes no other link')
  const at = `/s/${link._id}`
  const first = await server.get(`${at}/diagram.png`)
  await first.arrayBuffer()
  assert.deepEqual(world.counted.splice(0), [['link-file', 'png-shown', link._id]], 'shown, in a chat or on a page of somebody\'s own')
  await (await server.get(`${at}/diagram.png?dl=1`)).arrayBuffer()
  assert.deepEqual(world.counted.splice(0), [['link-file', 'png', link._id]], 'saved')
  // the page's own picture is part of the page
  const own = (await (await server.get(at)).text()).match(/src="[^"]*(\/s\/[^"]*diagram\.png\?v=\d+)"/)[1]
  await (await server.get(own)).arrayBuffer()
  assert.deepEqual(world.counted, [])
  await server.get(`${at}/diagram.png`, { headers: { 'if-none-match': first.headers.get('etag') } })
  await server.get(`${at}/diagram.png`, { method: 'HEAD' })
  await (await server.get(`${at}/diagram.png`, { headers: { 'sec-purpose': 'prefetch' } })).arrayBuffer()
  await (await server.get(`${at}/diagram.png`, { headers: { range: 'bytes=0-9' } })).arrayBuffer()
  await (await server.get(`${at}/card.png`)).arrayBuffer()
  await (await server.get(at)).text()
  assert.deepEqual(world.counted, [], 'the page itself says when a person has seen it')
  assert.equal((await server.get(`${at}/open`, { method: 'POST' })).status, 204)
  assert.equal((await server.get(`${at}/open?form=present`, { method: 'POST' })).status, 204)
  assert.equal((await server.get(`${at}/open`, { method: 'POST', headers: { 'sec-fetch-site': 'cross-site' } })).status, 204)
  assert.deepEqual(world.counted, [['link-open', 'view', link._id], ['link-open', 'present', link._id]], 'another site cannot count one')
  assert.equal((await server.get(`${at}/open`)).status, 405)
  await server.links.opened(link._id)
  assert.equal((await world.link(link._id)).opens, 1)
  // nothing in the row says who opened it
  assert.deepEqual(Object.keys(await world.link(link._id)).filter((key) => /open|visit|seen/i.test(key)), ['opens'])
})

test('the readout keeps what an agent made apart, and follows the people its button brought', () => {
  const now = Date.parse('2026-12-22T12:00:00Z')
  const row = (step, kind, n, extra = {}) => ({ day: '2026-12-22', source: 'shared-link', campaign: null, step, kind, n, ...extra })
  const { today, week } = linkReadout([
    row('export-made', 'pdf-agent', 3), row('export-made', 'png-person', 2), row('link-made', 'agent', 2), row('link-off', 'person', 1),
    row('link-open', 'view-agent', 9), row('link-open', 'present-agent', 4), row('link-file', 'png', 5), row('link-file', 'png-shown', 7),
    row('viewer-copy-made', 'agentlink', 2), row('viewer-signup', 'agentlink-copy', 1), row('viewer-copy-made', 'share', 40),
    row('slate', null, 2, { source: 'viewer-copy', campaign: 'agentlink' }), row('activated', null, 1, { source: 'viewer-copy', campaign: 'agentlink' }),
    row('link-open', 'view-agent', 100, { day: '2026-12-01' }), row('link-made', 'agent', 1, { day: '2026-12-18' }),
  ], { now })
  assert.deepEqual(today.agent, { exports: 3, made: 2, off: 0, opens: 9, played: 4, copies: 2, copySignups: 1, visits: 0, slates: 2, signups: 0, activated: 1 })
  assert.equal(today.person.exports, 2)
  assert.equal(today.person.off, 1)
  assert.deepEqual(today.files, { png: 5 })
  assert.deepEqual(today.shown, { png: 7 })
  assert.deepEqual(today.exports, { pdf: 3, png: 2 })
  assert.equal(week.agent.made, 3)
  assert.equal(week.agent.opens, 9)
})
