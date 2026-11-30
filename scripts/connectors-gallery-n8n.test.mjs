// The n8n card (owner, 2026-11-29: Slatebox on Zapier, n8n and Make): for people who run n8n. Each
// n8n instance has its own address, so the card has none: it opens Custom with its name filled in and
// says where the address is (an MCP Server Trigger's production URL, or the instance's own MCP server).
// A pasted address is the n8n card when it is on n8n Cloud at an MCP path, or anywhere at a path only
// n8n uses; anything else stays a custom agent. It signs in with a pasted bearer token, and since its
// tools are whatever workflows a team attached, every change waits on a card (alwaysAsk).
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/connectors-gallery-n8n.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { GALLERY, GROUPS, INVITE_CARDS, OWN_ADDRESS_CARDS, cardFor, filterCards, ownAddressMatches, writesAddress } from '../enterprise/common/gallery.mjs'
import { EDITABLE } from '../enterprise/server/gallery-admin.mjs'
import { checkAgentPlan } from '../enterprise/server/agent-plans.mjs'
import { alwaysAsks, actsWithoutAsking } from '../enterprise/server/service.mjs'
import { secretInPath } from '../web/app/imports/api/common/library-model.mjs'

const card = INVITE_CARDS.find((c) => c.id === 'n8n')
const ID = '3f2c9a1e-7b4d-4c8e-9f10-2a6b5c7d8e90'

test('n8n is one card, next to Make, in the Work chip, with honest plain words', () => {
  assert.ok(card)
  assert.equal(INVITE_CARDS.filter((c) => c.id === 'n8n').length, 1)
  assert.deepEqual(OWN_ADDRESS_CARDS.map((c) => c.id), ['n8n'])
  const ids = INVITE_CARDS.map((c) => c.id)
  assert.equal(ids.indexOf('n8n'), ids.indexOf('make') + 1, 'next to Make')
  assert.equal(GALLERY.some((c) => c.id === 'n8n'), false, 'not an MCP card at a vendor address')
  assert.equal(card.url, undefined, 'no address of its own')
  assert.equal(card.group, 'work')
  assert.ok(GROUPS.some((g) => g.id === card.group))
  assert.equal(card.lands, 'Runs your n8n workflows as tools, such as adding a row or posting a message, each when you approve.')
  assert.equal(card.signIn, 'key')
  assert.equal(card.alwaysAsk, true)
  assert.ok(checkAgentPlan(card.recipe))
  for (const [key, max] of Object.entries(EDITABLE)) {
    if (card[key] === undefined) continue
    assert.ok(card[key].length > 0 && card[key].length <= max, `${key} fits in ${max}`)
    assert.ok(!/[<>*_`[\]]/.test(card[key]), `${key} is plain text`)
    assert.ok(!/https?:\/\//i.test(card[key]), `${key} carries no address`)
  }
  // Agent, not AI; US spelling; the help names where the address and token are, in n8n's own words.
  const words = JSON.stringify({ ...card, recipe: undefined, ownAddress: { ...card.ownAddress, paths: [], anyHost: [] } })
  assert.ok(!/\bA\.?I\b/.test(words), 'says agent, not AI')
  assert.ok(!/summarise|colour|organis|behaviour/i.test(words), 'US spelling')
  assert.match(card.ownAddress.help, /MCP Server Trigger/)
  assert.match(card.ownAddress.help, /Bearer auth/)
  assert.match(card.ownAddress.help, /production URL/)
  assert.match(card.ownAddress.help, /Instance-level MCP/)
  assert.match(card.ownAddress.example, /^https:\/\//)
  // Found by its name and by what people call it.
  assert.deepEqual(filterCards(INVITE_CARDS, { query: 'n8n' }).map((c) => c.id), ['n8n'])
  assert.ok(filterCards(INVITE_CARDS, { group: 'work', query: 'workflows' }).some((c) => c.id === 'n8n'))
})

test('a pasted n8n address is the n8n card: n8n Cloud at an MCP path, or a path only n8n uses on any host', () => {
  for (const address of [
    `https://acme.app.n8n.cloud/mcp/${ID}`,
    `https://acme.app.n8n.cloud/mcp-test/${ID}`,
    'https://acme.app.n8n.cloud/mcp/feedback', // a path the person named
    `https://acme.app.n8n.cloud/mcp/${ID}/sse`, // the SSE transport
    'https://acme.app.n8n.cloud/mcp-server/http', // the instance's own MCP server
    `https://n8n.acme.example/mcp/${ID}`, // self-hosted, the generated path
    `https://n8n.acme.example/mcp/${ID.toUpperCase()}`,
    `https://automations.acme.example/mcp-test/${ID}/`,
    'https://n8n.acme.example/mcp-server/http',
  ]) assert.equal(cardFor(address, INVITE_CARDS)?.id, 'n8n', address)
  for (const address of [
    'https://n8n.acme.example/mcp/feedback', // a named path on someone's own host: could be any server, so a custom agent
    'https://mcp.zoom.us/mcp/zoom/streamable',
    'https://acme.app.n8n.cloud/webhook/feedback', // not an MCP path
    'https://acme.app.n8n.cloud/',
    `https://n8n.acme.example/api/mcp/${ID}`,
    `https://n8n.cloud.evil.example/mcp/feedback`,
    'https://evil-n8n.cloud.example/mcp/feedback',
  ]) assert.notEqual(cardFor(address, INVITE_CARDS)?.id, 'n8n', address)
  assert.equal(ownAddressMatches(card.ownAddress, `http://acme.app.n8n.cloud/mcp/${ID}`), false, 'https only')
  assert.equal(ownAddressMatches(card.ownAddress, 'not an address'), false)
  assert.equal(ownAddressMatches(null, `https://acme.app.n8n.cloud/mcp/${ID}`), false)
  // Every exact address wins first: a vendor card is never taken for n8n.
  for (const listed of GALLERY) assert.equal(cardFor(listed.url, INVITE_CARDS).id, listed.id)
  // No writes of its own, so no other address to make changes at.
  assert.equal(writesAddress(`https://acme.app.n8n.cloud/mcp/${ID}`, INVITE_CARDS), null)
})

test('n8n always asks: every change waits on a card a person approves, even when its inviter chose otherwise', () => {
  const doc = { address: `https://acme.app.n8n.cloud/mcp/${ID}` }
  assert.equal(alwaysAsks(doc), true)
  assert.equal(actsWithoutAsking({ ...doc, acting: 'on' }, null), false)
  assert.equal(actsWithoutAsking({ ...doc, acting: 'off' }, { actWithoutAsking: true }), false)
  // The same choice on an agent that is not n8n's does act without asking (so the refusal is n8n's card).
  assert.equal(actsWithoutAsking({ address: 'https://n8n.acme.example/mcp/feedback', acting: 'on' }, null), true)
  // A trigger's generated path is a secret: an n8n address is never suggested for the public library.
  assert.ok(secretInPath(`https://acme.app.n8n.cloud/mcp/${ID}`))
})

test('the walkthrough: the n8n card opens Custom with its name, label, example and help; the chip knows the card', () => {
  const walk = readFileSync(new URL('../enterprise/client/InviteWalkthrough.jsx', import.meta.url), 'utf8')
  assert.match(walk, /if \(item\.ownAddress\) \{\s*setOwnCard\(item\); setCustomName\(item\.name\); setAddress\(''\);[^}]*return setTab\('custom'\)/)
  assert.match(walk, /label=\{ownCard\?\.ownAddress\?\.label \|\| 'Paste an MCP address'\}/)
  assert.match(walk, /placeholder=\{ownCard\?\.ownAddress\?\.example \|\| 'https:\/\/example\.com\/mcp'\}/)
  assert.match(walk, /data-invite-own-address=\{ownCard\.id\}/)
  // Closing the dialog, or leaving Custom, forgets the card.
  assert.match(walk, /setCustomName\(''\); setOwnCard\(null\)/)
  assert.match(walk, /if \(next !== 'custom'\) setOwnCard\(null\)/)
  // The chip of an invited n8n agent finds its card (and so says it always asks first).
  const chip = readFileSync(new URL('../enterprise/client/AgentsOnSlate.jsx', import.meta.url), 'utf8')
  assert.match(chip, /\[\.\.\.GALLERY, \.\.\.NATIVE_CARDS, \.\.\.OWN_ADDRESS_CARDS\]\.find\(\(card\) => card\.id === c\.galleryId\)/)
})
