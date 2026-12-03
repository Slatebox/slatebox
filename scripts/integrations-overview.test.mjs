// The Integrations page organized (owner, 2026-12-02, on /integrations: "maybe a better way to
// organize this page? could these be tabs? or something? hard to have a higher order view here"):
// an overview strip with what needs attention, tabs (Connected, Agents, Recipes, Compliance, Browse
// all), one tile per vendor, a side sheet per tile, and an address for each (?tab= ?open= ?q=, the
// older ?connect= and #fragments kept). The pure model is enterprise/common/integrations-overview.mjs.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/integrations-overview.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import {
  CATEGORIES, GOOGLE_SIBLINGS, NOT_SET_UP_HERE, TABS, attentionChips, buildTiles, categoryOf, defaultTab, findTile, hrefFor, matches, moreTiles,
  ownerTab, overviewText, parseLocation, rememberedTab, tabMemoryKey, tabOr, tabTiles, visibleTabs,
} from '../enterprise/common/integrations-overview.mjs'
import { GALLERY, GROUPS, INVITE_CARDS } from '../enterprise/common/gallery.mjs'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const card = (id) => INVITE_CARDS.find((c) => c.id === id)
const GALLERY_ANSWER = { cards: INVITE_CARDS.filter((c) => !c.needsApp || ['slack', 'google'].includes(c.needsApp)), notSetUp: INVITE_CARDS.filter((c) => c.needsApp && !['slack', 'google'].includes(c.needsApp)) }
const CATALOG = {
  state: 'on',
  recipes: [
    { id: 'diagrams-as-code', label: 'Diagrams as code', integration: 'github', connected: true },
    { id: 'living-architecture', label: 'Living architecture', integration: 'github', connected: true },
    { id: 'roadmap', label: 'Live roadmap', integration: 'linear', connected: false },
    { id: 'design-doc', label: 'Design doc to diagram', integration: 'google', connected: true },
    { id: 'digest', label: 'Weekly digest', integration: 'slack', connected: false },
    { id: 'hook', label: 'From a webhook', integration: null, connected: true },
  ],
}
const row = (over) => ({ kind: 'mcp', status: 'active', slateCount: 0, tools: [], ...over })

function world(over = {}) {
  return buildTiles({
    integrations: [
      { kind: 'google', galleryId: 'googledrive', integrationId: 'g1', status: 'active', slateCount: 2 },
      row({ integrationId: 'lin1', name: 'Linear', galleryId: 'linear', slateCount: 4, actWithoutAsking: true }),
      row({ integrationId: 'gh1', name: 'GitHub', galleryId: 'github', status: 'paused' }),
      row({ integrationId: 'asana1', name: 'Asana', galleryId: 'asana', status: 'needs_sign_in' }),
      { kind: 'slack', galleryId: 'slack', integrationId: 'sl1', name: 'Slack', status: 'active', slateCount: 1, tools: [] },
      row({ integrationId: 'cust1', name: 'Research desk', host: 'desk.example.com' }),
    ],
    google: { enabled: true, configured: true, connected: true, account: 'ada@example.com' },
    linear: { enabled: true, configured: true, connected: false, status: 'needs_sign_in' },
    vanta: { enabled: true, configured: true, sendable: true, connected: false },
    compliance: { enabled: true, ready: true, vault: true, destinations: [
      { id: 'drata', name: 'Drata', connected: true, account: 'Acme', target: { label: 'Evidence item' } },
      { id: 'sprinto', name: 'Sprinto', connected: false, status: 'needs_reconnect', target: { label: 'Control' } },
      { id: 'oneleet', name: 'Oneleet', connected: false, target: { label: 'Evidence item' } },
    ] },
    catalog: CATALOG,
    mine: { paused: true, count: 4 },
    gallery: GALLERY_ANSWER,
    selfHost: false,
    isAdmin: false,
    ...over,
  })
}

test('every gallery group and every card has a page category; no category names a plan', () => {
  const ids = new Set(CATEGORIES.map((c) => c.id))
  for (const group of GROUPS) assert.ok(ids.has(categoryOf({ id: `x-${group.id}`, group: group.id })), group.id)
  for (const c of [...GALLERY, ...INVITE_CARDS]) assert.ok(ids.has(categoryOf(c)), c.id)
  assert.equal(categoryOf({ id: 'hubspot', group: 'business' }), 'work', 'the gallery\'s Business group sits under Work tools')
  assert.equal(categoryOf(card('github')), 'code')
  assert.equal(categoryOf(card('zoom')), 'meetings')
  assert.equal(categoryOf(card('googlecalendar')), 'meetings')
  assert.equal(categoryOf(card('n8n')), 'automation')
  assert.equal(categoryOf(card('zapier')), 'automation')
  assert.equal(categoryOf(card('slack')), 'docs')
  assert.equal(categoryOf(card('exa')), 'open')
  assert.equal(categoryOf({ id: 'compliance:drata' }), 'compliance')
  for (const c of CATEGORIES) assert.doesNotMatch(c.label, /Business|Pro\b|plans|licen[cs]e/i, c.label)
  for (const t of TABS) assert.doesNotMatch(t.label, /Business|Pro\b|plans|licen[cs]e/i, t.label)
})

test('one tile per vendor: Linear, GitHub, Slack and Google each merge their connection and their agent', () => {
  const { tiles } = world()
  const ids = tiles.map((t) => t.id)
  assert.equal(new Set(ids).size, ids.length, 'no tile twice')
  const linear = findTile(tiles, 'linear')
  assert.deepEqual(linear.parts.map((p) => p.kind).sort(), ['agent', 'native', 'recipes'])
  assert.equal(linear.parts.find((p) => p.kind === 'agent').row.integrationId, 'lin1')
  const github = findTile(tiles, 'github')
  assert.deepEqual(github.parts.map((p) => p.kind).sort(), ['agent', 'native', 'recipes'])
  const slack = findTile(tiles, 'slack')
  assert.deepEqual(slack.parts.map((p) => p.kind).sort(), ['agent', 'recipes'])
  const google = findTile(tiles, 'google')
  assert.deepEqual(google.parts.map((p) => p.kind).sort(), ['native', 'recipes'])
  assert.equal(findTile(tiles, 'googledrive'), null, 'Google Drive\'s agent is the Google tile')
  // a tile is found by an integration id it holds; a pasted address is its own tile
  assert.equal(findTile(tiles, 'lin1').id, 'linear')
  assert.equal(findTile(tiles, 'cust1').id, 'cust1')
  assert.equal(findTile(tiles, 'cust1').category, 'custom')
  assert.equal(findTile(tiles, 'compliance:drata').name, 'Drata')
  // Gmail, Calendar and the rest stay their own tiles, offered from Google's sheet
  for (const id of GOOGLE_SIBLINGS) assert.ok(findTile(tiles, id), id)
})

test('status: the worst part wins, each with its pill and its fix', () => {
  const { tiles } = world()
  const t = (id) => findTile(tiles, id)
  // Linear: its agent works, but Linear for recipes needs connecting again
  assert.equal(t('linear').status, 'attention')
  assert.equal(t('linear').statusText, 'Connect again')
  assert.deepEqual([t('linear').primaryAction.label, t('linear').primaryAction.fix.kind], ['Connect again', 'linear'])
  assert.equal(t('github').statusText, 'Tools changed')
  assert.deepEqual([t('github').primaryAction.label, t('github').fix.kind, t('github').fix.integrationId], ['Review tools', 'review', 'gh1'])
  assert.deepEqual([t('asana').statusText, t('asana').primaryAction.label, t('asana').fix.kind], ['Needs sign-in', 'Sign in again', 'signIn'])
  assert.equal(t('compliance:sprinto').statusText, 'Connect again')
  assert.equal(t('google').status, 'connected')
  assert.equal(t('google').primaryAction.label, 'Manage')
  assert.match(t('google').caption, /ada@example\.com · Drive agent on 2 slates/)
  assert.equal(t('slack').caption, 'Agent · On 1 slate')
  assert.equal(t('compliance:drata').caption, 'Evidence · Acme')
  assert.equal(t('compliance:oneleet').status, 'available')
  assert.equal(t('compliance:oneleet').primaryAction.kind, 'open', 'a compliance tool connects in its sheet (its key, or its own window)')
  assert.equal(t('vanta').status, 'available')
  // a gallery card connects by its own way; nothing connected has no pill
  assert.equal(t('exa').status, 'available')
  assert.equal(t('exa').statusText, '')
  assert.deepEqual([t('exa').primaryAction.kind, t('exa').primaryAction.card.id], ['agent', 'exa'])
  // a connected agent tile says where it is and whether it acts without asking
  const linearAgent = buildTiles({ integrations: [row({ integrationId: 'lin1', name: 'Linear', galleryId: 'linear', slateCount: 4, actWithoutAsking: true })], gallery: GALLERY_ANSWER })
  assert.equal(findTile(linearAgent.tiles, 'linear').caption, 'Agent · On 4 slates · Acts without asking')
  // Google paused or signed out: Connect again, in the click
  const paused = buildTiles({ integrations: [{ kind: 'google', integrationId: 'g1', status: 'paused' }], google: { enabled: true, configured: true } })
  assert.deepEqual([findTile(paused.tiles, 'google').statusText, findTile(paused.tiles, 'google').fix.kind], ['Connect again', 'google'])
  // Google not connected: Connect is the click itself
  const none = buildTiles({ google: { enabled: true, configured: true } })
  assert.deepEqual(findTile(none.tiles, 'google').primaryAction, { label: 'Connect', kind: 'google' })
  // Linear with both ways to connect: its sheet
  const both = buildTiles({ linear: { enabled: true, configured: true, connected: false }, gallery: GALLERY_ANSWER })
  assert.equal(findTile(both.tiles, 'linear').primaryAction.kind, 'open')
})

test('attention order: sign-in and connect again, then tools changed, then recipes paused; the strip says it all', () => {
  const { attention, counts } = world()
  assert.deepEqual(attention.map((a) => [a.name, a.label]), [
    ['Asana', 'Sign in again'], ['Linear', 'Connect again'], ['Sprinto', 'Connect again'], ['GitHub', 'Review tools'], ['Recipes paused', 'Resume'],
  ])
  assert.deepEqual(counts, { connected: 8, attention: 5, recipes: 4, agents: 5 })
  assert.equal(overviewText(counts).line, '8 connected · 5 need attention · 4 recipes run for you · 5 agents')
  assert.equal(overviewText(counts).allWell, '')
  assert.deepEqual(overviewText({ connected: 6, attention: 1, recipes: 4, agents: 3 }).line, '6 connected · 1 needs attention · 4 recipes run for you · 3 agents')
  assert.deepEqual(overviewText({ connected: 2, attention: 0, recipes: 0, agents: 0 }), { line: '2 connected', allWell: 'Everything is working.' })
  assert.deepEqual(overviewText({ connected: 1, attention: 0, recipes: 1, agents: 1 }).line, '1 connected · 1 recipe runs for you · 1 agent')
  assert.equal(overviewText({}).line, '0 connected', 'the connected count stays at zero')
  // more than four: three and "+N more"
  assert.deepEqual(attentionChips(attention), { chips: attention.slice(0, 3), more: 2 })
  assert.deepEqual(attentionChips(attention.slice(0, 4)), { chips: attention.slice(0, 4), more: 0 })
  // the person's switch is off even before a recipe runs: it still says so, and Resume turns it back
  assert.deepEqual(buildTiles({ mine: { paused: true, count: 0 } }).attention.map((a) => a.label), ['Resume'])
  assert.equal(buildTiles({ mine: { paused: false, count: 3 } }).attention.length, 0)
})

test('tabs: Connected, Agents, Compliance, Browse all hold the right tiles in the right order', () => {
  const { tiles } = world()
  const connected = tabTiles(tiles, 'connected')
  assert.deepEqual(connected.map((t) => t.id), ['asana', 'github', 'linear', 'compliance:sprinto', 'compliance:drata', 'google', 'cust1', 'slack'], 'attention first, then A-Z')
  assert.deepEqual(tabTiles(tiles, 'agents').map((t) => t.id), ['asana', 'github', 'linear', 'cust1', 'slack'])
  assert.deepEqual(tabTiles(tiles, 'compliance').map((t) => t.id), ['compliance:sprinto', 'compliance:drata', 'compliance:oneleet', 'vanta'])
  const browse = tabTiles(tiles, 'browse')
  assert.deepEqual(browse.map((g) => g.category), CATEGORIES.map((c) => c.id).filter((id) => browse.some((g) => g.category === id)), 'in CATEGORIES order')
  for (const group of browse) for (const t of group.tiles) assert.ok(!['connected', 'attention'].includes(t.status), t.id)
  const code = browse.find((g) => g.category === 'code').tiles
  assert.ok(code.findIndex((t) => !t.featured) > -1 && code.slice(0, code.findIndex((t) => !t.featured)).every((t) => t.featured), 'featured first')
  assert.ok(browse.find((g) => g.category === 'automation').tiles.some((t) => t.id === 'webhooks'), 'Webhooks and schedules under Automation')
  assert.deepEqual(findTile(tiles, 'webhooks').primaryAction, { label: 'See recipes', kind: 'tab', tab: 'recipes' })
  // search: name, what it is for, keywords, the category's name
  assert.deepEqual(tabTiles(tiles, 'browse', { q: 'notion' }).flatMap((g) => g.tiles.map((t) => t.id)), ['notion'])
  assert.ok(tabTiles(tiles, 'browse', { q: 'meetings' }).some((g) => g.tiles.some((t) => t.id === 'granola')), 'by its category name')
  assert.ok(matches(findTile(tiles, 'exa'), 'research'))
  assert.equal(tabTiles(tiles, 'browse', { q: 'nothing-like-this' }).length, 0)
  // a connected Linear is not offered again in Browse all
  const linearOn = buildTiles({ integrations: [row({ integrationId: 'l', name: 'Linear', galleryId: 'linear' })], gallery: GALLERY_ANSWER })
  assert.ok(!tabTiles(linearOn.tiles, 'browse', { q: 'linear' }).length)
  assert.deepEqual(tabTiles(buildTiles({ gallery: GALLERY_ANSWER }).tiles, 'browse', { q: 'linear' }).flatMap((g) => g.tiles.map((t) => t.id)), ['linear'])
})

test('members never get what only an admin can set up; admins get a muted tile with where to set it up', () => {
  const member = world()
  assert.ok(member.tiles.every((t) => t.status !== 'unset' && t.parts.every((p) => p.state !== 'unset')))
  assert.equal(findTile(member.tiles, 'hubspot'), null)
  const admin = world({ isAdmin: true })
  const hubspot = findTile(admin.tiles, 'hubspot')
  assert.equal(hubspot.status, 'unset')
  assert.equal(hubspot.primaryAction, null, 'no Connect button')
  assert.equal(hubspot.caption, NOT_SET_UP_HERE)
  assert.equal(ownerTab(hubspot), 'browse')
  assert.ok(tabTiles(admin.tiles, 'browse').some((g) => g.tiles.includes(hubspot)))
  assert.ok(!tabTiles(admin.tiles, 'connected').includes(hubspot))
  // Linear and Google not set up on this server
  const off = { linear: { enabled: true, configured: false }, google: { enabled: true, configured: false }, vanta: { enabled: true, configured: false }, integrations: [], catalog: null, gallery: { cards: [], notSetUp: [] } }
  assert.equal(buildTiles({ ...off, isAdmin: false }).tiles.length, 0)
  assert.deepEqual(buildTiles({ ...off, isAdmin: true }).tiles.map((t) => [t.id, t.status]).sort(), [['google', 'unset'], ['linear', 'unset'], ['vanta', 'unset']])
  // GitHub without its app here: not set up (an admin makes it); with one: connects in a recipe's setup
  const noApp = buildTiles({ catalog: { state: 'on', recipes: [{ id: 'a', label: 'A', integration: 'github', connected: false }] }, isAdmin: true })
  assert.equal(findTile(noApp.tiles, 'github').status, 'unset')
  const app = buildTiles({ catalog: { state: 'on', recipes: [{ id: 'a', label: 'A', integration: 'github', connected: false, connectUrl: '/x' }] } })
  assert.equal(findTile(app.tiles, 'github').status, 'available')
})

test('self-host: no tile carries a cost line; Cloud keeps the card\'s', () => {
  assert.ok(world({ selfHost: true }).tiles.every((t) => !t.cost))
  assert.equal(findTile(world().tiles, 'exa').cost, 'Free tier')
})

test('the address: every link that worked keeps working, and the new ones', () => {
  const at = (search = '', hash = '') => parseLocation({ search, hash })
  assert.deepEqual(at(), { tab: null, open: null, q: '', connect: null }, 'no tab named: the page picks (defaultTab)')
  for (const tab of ['connected', 'agents', 'recipes', 'compliance', 'browse']) assert.equal(at(`?tab=${tab}`).tab, tab)
  assert.equal(at('?tab=nope').tab, null, 'unknown is the default tab, never an error')
  assert.deepEqual(at('?open=google'), { tab: null, open: 'google', q: '', connect: null })
  assert.deepEqual(at('?tab=agents&open=lin1'), { tab: 'agents', open: 'lin1', q: '', connect: null })
  assert.equal(at('?open=compliance:drata').open, 'compliance:drata')
  assert.deepEqual(at('?q=linear'), { tab: 'browse', open: null, q: 'linear', connect: null })
  assert.deepEqual(at('?tab=connected&q=gamma'), { tab: 'connected', open: null, q: 'gamma', connect: null }, 'More to connect, searched')
  assert.deepEqual(at('?tab=agents&q=gamma'), { tab: 'browse', open: null, q: 'gamma', connect: null }, 'any other search is Browse all\'s')
  assert.deepEqual(at('?connect=zoom'), { tab: 'agents', open: null, q: '', connect: 'zoom' }, 'ZOOM_CHOOSE_PATH')
  assert.equal(at('?connect=zoom&open=google').connect, 'zoom', 'connect first')
  assert.equal(at('?open=google', '#agents').open, 'google', 'open before the fragment')
  assert.deepEqual(at('', '#integration-abc123'), { tab: null, open: 'abc123', q: '', connect: null })
  for (const id of ['google', 'linear', 'vanta']) assert.equal(at('', `#${id}`).open, id)
  for (const tab of ['agents', 'recipes', 'compliance']) assert.equal(at('', `#${tab}`).tab, tab)
  assert.equal(at('', '#elsewhere').tab, null)
  assert.equal(at('?tab=agents', '#recipes').tab, 'recipes', 'the fragment before ?tab=')
  assert.doesNotThrow(() => parseLocation({ search: null, hash: undefined }))
  assert.doesNotThrow(() => parseLocation())
  assert.equal(at(`?open=${'x'.repeat(500)}`).open, null)

  assert.equal(hrefFor({}), '/integrations')
  assert.equal(hrefFor({ tab: 'connected' }), '/integrations?tab=connected', 'Connected is no longer the default, so it is named')
  assert.equal(hrefFor({ tab: 'connected', q: 'gamma' }), '/integrations?tab=connected&q=gamma')
  assert.equal(hrefFor({ tab: 'agents' }), '/integrations?tab=agents')
  assert.equal(hrefFor({ tab: 'browse', q: 'linear' }), '/integrations?tab=browse&q=linear')
  assert.equal(hrefFor({ tab: 'agents', q: 'linear' }), '/integrations?tab=agents', 'a search only on Browse all')
  assert.equal(hrefFor({ tab: 'connected', open: 'google' }), '/integrations?tab=connected&open=google')
  assert.equal(hrefFor({ tab: null, open: 'compliance:drata' }), '/integrations?open=compliance%3Adrata')
  // round trips
  for (const want of [{ tab: 'agents', open: 'lin1' }, { tab: 'browse', q: 'design docs' }, { tab: 'compliance' }, { tab: 'browse', open: 'exa', q: 'research' }, { tab: 'connected' }, { tab: 'connected', q: 'gamma' }, { tab: 'connected', open: 'gamma', q: 'gam' }]) {
    const back = parseLocation({ search: hrefFor(want).replace('/integrations', '') })
    for (const [key, value] of Object.entries(want)) assert.equal(back[key], value, `${key} of ${JSON.stringify(want)}`)
  }
  // the owning tab of a sheet opened by its address
  const { tiles } = world()
  assert.equal(ownerTab(findTile(tiles, 'google')), 'connected')
  assert.equal(ownerTab(findTile(tiles, 'compliance:oneleet')), 'compliance')
  assert.equal(ownerTab(findTile(tiles, 'exa')), 'browse')
})

test('tabs shown: Recipes only where recipes are on, Compliance only where something can be sent; a hidden tab is Connected', () => {
  assert.deepEqual(visibleTabs().map((t) => t.id), ['connected', 'agents', 'browse'])
  assert.deepEqual(visibleTabs({ recipesOn: true, complianceOn: true }).map((t) => t.id), ['connected', 'agents', 'recipes', 'compliance', 'browse'])
  assert.equal(tabOr('recipes', visibleTabs()), 'connected')
  assert.equal(tabOr('browse', visibleTabs()), 'browse')
  assert.equal(tabOr('nope'), 'connected')
  assert.equal(tabOr('recipes', visibleTabs(), 'browse'), 'browse', 'a hidden tab is the page\'s default when it names one')
})

test('the tab /integrations opens on: Browse all with nothing connected, Connected once something is, the last one picked after that', () => {
  const visible = visibleTabs()
  assert.equal(defaultTab({ connected: 0, visible }), 'browse', 'nothing connected: every name on the page')
  assert.equal(defaultTab({ connected: 2, visible }), 'connected')
  assert.equal(defaultTab({ connected: 0, remembered: 'agents', visible }), 'agents', 'the last tab picked')
  assert.equal(defaultTab({ connected: 3, remembered: 'browse', visible }), 'browse')
  assert.equal(defaultTab({ connected: 0, remembered: 'connected', visible }), 'connected', 'picked Connected: it lists More to connect')
  assert.equal(defaultTab({ connected: 0, remembered: 'recipes', visible }), 'browse', 'a remembered tab that does not show here is ignored')
  assert.equal(defaultTab({ connected: 1, remembered: 'recipes', visible: visibleTabs({ recipesOn: true }) }), 'recipes')
  assert.equal(defaultTab(), 'browse')
  // one key per person; anything else in storage is no tab
  assert.equal(tabMemoryKey('u1'), 'slatebox.integrations.tab.u1')
  assert.notEqual(tabMemoryKey('u1'), tabMemoryKey('u2'))
  assert.equal(tabMemoryKey(null), null)
  assert.equal(tabMemoryKey(''), null)
  for (const tab of TABS.map((t) => t.id)) assert.equal(rememberedTab(tab), tab)
  for (const junk of [null, undefined, '', 'nope', '{"tab":"agents"}', 'connected ']) assert.equal(rememberedTab(junk), null)
})

test('Ctrl-F "Gamma": a fresh member finds it on Connected (More to connect), Agents and Browse all; connected, it is under Connected', () => {
  const fresh = buildTiles({ gallery: GALLERY_ANSWER }).tiles
  const ids = (groups) => groups.flatMap((g) => g.tiles.map((t) => t.id))
  assert.deepEqual(tabTiles(fresh, 'connected'), [])
  assert.ok(ids(moreTiles(fresh, 'connected')).includes('gamma'), 'More to connect under an empty Connected')
  assert.deepEqual(moreTiles(fresh, 'connected'), tabTiles(fresh, 'browse'), 'More to connect is Browse all\'s tiles')
  assert.deepEqual(ids(moreTiles(fresh, 'connected', { q: 'gamma' })), ['gamma'], 'the same search')
  assert.ok(ids(moreTiles(fresh, 'agents')).includes('gamma'), 'Agents lists the gallery\'s agents not connected yet')
  assert.equal(findTile(fresh, 'gamma').primaryAction.kind, 'agent', 'each with its Connect')
  assert.equal(findTile(fresh, 'gamma').primaryAction.label, 'Connect')
  // every gallery agent a member can connect is named somewhere on the default page
  const named = new Set(ids(moreTiles(fresh, 'connected')))
  for (const c of GALLERY_ANSWER.cards) assert.ok(named.has(c.id === 'googledrive' ? 'google' : c.id), c.id)
  for (const tab of ['recipes', 'compliance', 'browse']) assert.deepEqual(moreTiles(fresh, tab), [], tab)

  const gamma = row({ integrationId: 'gm1', name: 'Gamma', galleryId: 'gamma', host: 'mcp.gamma.app' })
  const on = buildTiles({ integrations: [gamma], gallery: GALLERY_ANSWER })
  assert.deepEqual(tabTiles(on.tiles, 'connected').map((t) => t.id), ['gamma'])
  assert.equal(findTile(on.tiles, 'gamma').statusText, 'Connected')
  assert.ok(!ids(moreTiles(on.tiles, 'connected')).includes('gamma'), 'never offered again under More to connect')
  assert.ok(!ids(moreTiles(on.tiles, 'agents')).includes('gamma'))
  assert.deepEqual(tabTiles(on.tiles, 'agents').map((t) => t.id), ['gamma'])
  assert.equal(defaultTab({ connected: on.counts.connected }), 'connected')
  // an agent part waiting on its sign-in is connected (needs attention), not one to connect
  const signIn = buildTiles({ integrations: [{ ...gamma, status: 'needs_sign_in' }], gallery: GALLERY_ANSWER })
  assert.ok(!ids(moreTiles(signIn.tiles, 'agents')).includes('gamma'))
  // Agents never offers a tile that is only an admin's to set up, or a native-only connection
  const admin = world({ isAdmin: true })
  assert.ok(!ids(moreTiles(admin.tiles, 'agents')).includes('hubspot'))
  for (const t of moreTiles(admin.tiles, 'agents').flatMap((g) => g.tiles)) assert.ok(t.parts.some((p) => p.kind === 'agent' && p.state === 'available'), t.id)
  // a tile already on Connected (Google's account, which holds the Drive agent) is not listed again
  const member = world()
  for (const t of moreTiles(member.tiles, 'agents').flatMap((g) => g.tiles)) assert.ok(t.status !== 'connected' && t.status !== 'attention', t.id)
  assert.ok(!ids(moreTiles(member.tiles, 'agents')).includes('google'))
  // no tile twice on one tab: Connected's own tiles and More to connect never overlap
  for (const w of [member, admin, on]) {
    const own = new Set(tabTiles(w.tiles, 'connected').map((t) => t.id))
    const more = ids(moreTiles(w.tiles, 'connected'))
    assert.equal(new Set(more).size, more.length)
    for (const id of more) assert.ok(!own.has(id), id)
    const agents = new Set(tabTiles(w.tiles, 'agents').map((t) => t.id))
    for (const id of ids(moreTiles(w.tiles, 'agents'))) assert.ok(!agents.has(id), id)
  }
  // an admin's list: in each category, what can connect before what is not set up here
  for (const g of moreTiles(admin.tiles, 'connected')) {
    const firstUnset = g.tiles.findIndex((t) => t.status === 'unset')
    if (firstUnset >= 0) assert.ok(g.tiles.slice(firstUnset).every((t) => t.status === 'unset'), g.category)
  }
})

test('the page opens on the default tab, keeps the last tab picked per person, and lists what is left to connect', () => {
  const page = read('enterprise/client/IntegrationsPage.jsx')
  assert.match(page, /const fallback = opened \|\| defaultTab\(\{ connected: model\.counts\.connected, remembered, visible: tabs \}\)/)
  // the tab is picked once everything that counts as connected has answered (Google, Linear, Vanta,
  // compliance tools, recipes), then holds while the person stays
  assert.match(page, /const settling = loading \|\| \(!waited && \(!googleReady \|\| !linear\.ready \|\| !canva\.ready \|\| !vanta\.ready \|\| !compliance\.ready \|\| catalog\.state === 'loading'\)\)/)
  assert.match(page, /if \(!settling && !opened\) setOpened\(fallback\)/)
  assert.match(page, /const waiting = loading \|\| choosing/)
  for (const t of ['connected', 'agents', 'recipes', 'compliance', 'browse']) assert.match(page, new RegExp(`\\{!waiting && tab === '${t}' && \\(`), `${t}: no panel drawn before its tab is picked`)
  for (const file of ['LinearIntegration.jsx', 'VantaIntegration.jsx', 'ComplianceTools.jsx']) {
    assert.match(read(`enterprise/client/${file}`), /\.finally\(\(\) => setReady\(true\)\)[\s\S]*refresh, ready \}/, `${file} says when it has answered`)
  }
  assert.match(page, /tabOr\(asked\.tab \|\| \(sheetTile \? ownerTab\(sheetTile\) : fallback\), tabs, fallback\)/)
  assert.doesNotMatch(page, /: 'connected'\), tabs\)/, 'Connected is never the hard default')
  assert.match(page, /<Tabs value=\{choosing \? false : tab\}/, 'no tab picked until the page knows what is connected')
  // a tab picked is kept, per person (Meteor.userId) in this browser
  assert.match(page, /const goTab = \(next\) => \{\n {4}keepTab\(next\)/)
  assert.match(page, /tabMemoryKey\(Meteor\.userId\(\)\)/)
  // Connected: More to connect with the same search; Agents: the agents to connect
  assert.match(page, /data-integrations-more="connected"/)
  assert.match(page, />More to connect</)
  assert.match(page, /data-integrations-more="agents"/)
  assert.match(page, /const more = moreTiles\(model\.tiles, tab,/)
  const connectedPanel = page.slice(page.indexOf("tab === 'connected' && ("), page.indexOf("tab === 'agents' && ("))
  assert.match(connectedPanel, /\{searchBox\}/)
  assert.match(connectedPanel, /groupsOf\(more/)
})

test('the page: tabs, the overview strip, tiles and a side sheet, every older control still reachable', () => {
  const page = read('enterprise/client/IntegrationsPage.jsx')
  for (const marker of ['data-integrations-page=""', 'data-integrations-connect=""', '<OverviewStrip ', '<Tabs ', 'variant="scrollable"', 'allowScrollButtonsMobile', 'data-integrations-tab={t.id}', '<IntegrationSheet ', '<IntegrationRow ', '<ReviewDialog ', '<SuggestIntegration ', '<InviteWalkthrough ', '<VantaIntegration />', '<ComplianceTool id=', '<ConnectedRecipes vendor=']) {
    assert.ok(page.includes(marker), marker)
  }
  // the agent row's controls are all still there
  for (const marker of ['data-integration-rule', 'data-integration-acting-switch', 'data-integration-review-open', 'data-integration-allow-changes', 'data-integration-sign-in', 'data-integration-suggest', 'data-integration-disconnect-yes']) {
    assert.ok(page.includes(marker), marker)
  }
  // Manage in the gallery opens the sheet by address; no scroll-and-outline any more
  assert.match(page, /const manage = \(integrationId\) => \{\n {4}setConnecting\(false\)[\s\S]*?navigate\(hrefFor\(\{ tab, open: integrationId \}\)\)/)
  assert.doesNotMatch(page, /scrollIntoView|setHighlight/)
  // no plan words, no AI, US spelling, in the page's own words
  for (const file of ['enterprise/client/IntegrationsPage.jsx', 'enterprise/client/IntegrationsOverview.jsx', 'enterprise/client/IntegrationSheet.jsx', 'enterprise/client/recipes/ConnectedRecipes.jsx']) {
    const words = (read(file).match(/>([^<>{}]+)</g) || []).join(' ') + ' ' + (read(file).match(/'[^'\n]{12,}'/g) || []).join(' ')
    assert.doesNotMatch(words, /\bAI\b(?! control)/, file)
    assert.doesNotMatch(words, /\bBusiness\b|Slatebox Pro/, file)
    assert.doesNotMatch(words, /\bplans\b|licen[cs]e|\$\d|per month/i, file)
    assert.doesNotMatch(words, /colour|organis|behaviour|favourite|cancelled/i, file)
  }
  // the cost line only in the sheet, only on Cloud
  assert.match(page, /\{!selfHost && sheetTile\.cost && /)
  const tiles = read('enterprise/client/IntegrationsOverview.jsx')
  assert.doesNotMatch(tiles, /\.cost\b/)
  // a tile keeps the old row's anchor, and says which tile it is
  assert.match(tiles, /id=\{agentRow \? `integration-\$\{agentRow\.integrationId\}` : undefined\}/)
  assert.match(tiles, /data-integration-tile=\{tile\.id\}/)
  // the sheet is a dialog named by its vendor
  const sheet = read('enterprise/client/IntegrationSheet.jsx')
  assert.match(sheet, /role: 'dialog'/)
  assert.match(sheet, /'aria-labelledby': TITLE_ID/)
  assert.match(sheet, /anchor=\{phone \? 'bottom' : 'right'\}/)
  assert.match(sheet, /width: 480/)
  assert.match(sheet, /calc\(100dvh - 16px\)/)
})

test('inbound links go straight to the right tab or sheet', () => {
  assert.match(read('enterprise/client/SendToCompliance.jsx'), /\/integrations\?tab=compliance/)
  assert.match(read('enterprise/client/AgentsOnSlate.jsx'), /hrefFor\(\{ open: /)
  assert.match(read('enterprise/client/live/PastMeetingImport.jsx'), /\/integrations\?open=zoom/)
  for (const file of ['web/app/imports/ui/components/profile/ToolSources.jsx', 'web/app/imports/ui/components/library/review/ReviewPanel.jsx', 'web/app/imports/ui/pages/LibraryReview.jsx']) {
    assert.match(read(file), /\/integrations\?tab=browse/, file)
  }
})
