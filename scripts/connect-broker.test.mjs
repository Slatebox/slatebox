// Slatebox Cloud Connect's OAuth broker (docs/cloud-connect.md §5), end to end with a stand-in vendor:
// the consent stop, the state tied to the install and the person, returnTo only under the install's
// origin, scopes never widened, the hand-off sealed to the install and used once, no token in any URL,
// the access token kept on the install and no access token on Cloud, and the vendor flags.
import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { CONNECT_PATHS, vendorEligible, CONNECT_VENDORS } from '../web/app/imports/api/common/connect-protocol.mjs'
import { cleanReturnPath } from '../enterprise/server/connect-hub/broker.mjs'
import { createHandoffs } from '../enterprise/server/connect-hub/seal-to-install.mjs'
import { memoryTable } from '../enterprise/server/connect-hub/store.mjs'
import { ADMIN, PERSON, cloudWithInstall, connectVendor, installBroker, pair } from './connect-test-kit.mjs'

async function ready(t) {
  const { cloud, install, hub } = await cloudWithInstall()
  t.after(() => cloud.close())
  await pair(install, cloud)
  await install.pairing.setServices(ADMIN, { broker: true })
  const side = await installBroker(install)
  return { cloud, install, hub, ...side }
}

test('a vendor sign-in through Cloud: consent, callback, a sealed hand-off used once, the token kept on the install', async (t) => {
  const { cloud, install, hub, broker } = await ready(t)
  // the consent page, before Continue: whose server, its address, and that the data goes straight there
  const first = await broker.start({ userId: PERSON, vendor: 'hubspot', resource: 'https://mcp.hubspot.com', returnPath: '/connectors/connect/return' })
  assert.ok(first.authorizeUrl.startsWith(cloud.origin + CONNECT_PATHS.consent), 'the browser goes through Cloud\'s consent page first')
  const page = await (await fetch(first.authorizeUrl)).text()
  assert.match(page, /Acme intranet \(https:\/\/slatebox\.acme\.internal\)/)
  assert.match(page, /straight to that server/)
  assert.ok(!page.includes('<script'), 'no script on the consent page')
  const flow = await connectVendor({ cloud, install, broker, userId: PERSON })
  assert.equal(flow.consent.status, 302)
  assert.match(flow.consent.headers.get('set-cookie'), /HttpOnly; Secure; SameSite=Lax/)
  assert.ok(flow.authorize.startsWith(hub.issuer + '/authorize'))
  assert.equal(new URL(flow.authorize).searchParams.get('scope'), 'crm.read', 'the vendor\'s own scopes, never wider')
  assert.equal(new URL(flow.authorize).searchParams.get('code_challenge_method'), 'S256')
  // back to the install's own origin and path, with a code and its state only
  assert.equal(flow.back.origin, 'https://slatebox.acme.internal')
  assert.equal(flow.back.pathname, '/connectors/connect/return')
  assert.deepEqual([...flow.back.searchParams.keys()].sort(), ['handoff', 'installState'])
  for (const url of [flow.started.authorizeUrl, flow.authorize, flow.back.href]) assert.ok(!/vat_|vrt_/.test(url), `no token in ${url}`)
  // a browser that did not start it can't finish it
  const installState = flow.back.searchParams.get('installState')
  const handoff = flow.back.searchParams.get('handoff')
  await assert.rejects(broker.finish({ handoff, installState, binding: 'not-the-cookie' }), { code: 'unverified' })
})

test('finishing saves via connect; Cloud keeps no access token and no readable refresh token', async (t) => {
  const { cloud, install, hub, broker, vault, store, audits } = await ready(t)
  const flow = await connectVendor({ cloud, install, broker, userId: PERSON })
  const installState = flow.back.searchParams.get('installState')
  const handoff = flow.back.searchParams.get('handoff')
  const binding = flow.started.binding
  const done = await broker.finish({ handoff, installState, binding })
  assert.deepEqual(done, { ok: true, vendor: 'hubspot', address: 'https://mcp.hubspot.com' })
  const access = await vault.tokenFor(PERSON, 'https://mcp.hubspot.com')
  assert.match(access, /^vat_/)
  const [row] = [...store.rows.values()]
  assert.equal(row.via, 'connect')
  assert.match(row.grantId, /^cg_/)
  assert.equal(row.refresh, null, 'no refresh token on the install')
  assert.ok(row.grantKey?.data && !JSON.stringify(row).includes(access), 'the grantKey and token are sealed here')
  // Cloud: the grant ledger, the sealed refresh token, nothing in the clear
  const cloudRows = JSON.stringify([...hub.tables.grants.rows.values(), ...hub.tables.handoffs.rows.values(), ...hub.tables.states.rows.values()])
  assert.ok(!/vat_|vrt_/.test(cloudRows), 'no access token or refresh token in the clear on Cloud')
  const grant = [...hub.tables.grants.rows.values()][0]
  assert.equal(grant.vendor, 'hubspot')
  assert.ok(grant.sealedRefresh?.data)
  assert.equal(grant.subject.length, 32)
  assert.notEqual(grant.subject, PERSON, 'Cloud knows the person by a pseudonym')
  // the hand-off is single use
  await assert.rejects(broker.finish({ handoff, installState, binding }), { code: 'unverified' })
  assert.equal(hub.tables.handoffs.rows.size, 0)
  assert.deepEqual(audits.map((a) => a.action), ['cloudConnect.vendorConnected'])
  assert.ok(hub.audits.some((a) => a.action === 'connectGrant.issued' && a.vendor === 'hubspot'))
  // the vendor saw Cloud's client secret, never the install
  assert.ok(hub.vendor.tokenRequests.every((r) => r.client_id === 'slatebox-app' && r.has_secret))
})

test('a grant wider than asked is handed back and refused; so is a vendor with no refresh or long-lived tokens', async (t) => {
  const { cloud, install, hub, broker } = await ready(t)
  hub.vendor.wide = true
  const wide = await connectVendor({ cloud, install, broker, userId: PERSON })
  assert.equal(wide.back.searchParams.get('connectError'), 'scope_wider')
  assert.equal(wide.back.searchParams.get('handoff'), null)
  assert.equal(hub.vendor.revoked.length, 2, 'both tokens handed back')
  assert.equal(hub.tables.grants.rows.size, 0)
  hub.vendor.wide = false
  hub.vendor.ttl = 24 * 3600
  const long = await connectVendor({ cloud, install, broker, userId: 'personCarol00001' })
  assert.equal(long.back.searchParams.get('connectError'), 'vendor_not_eligible', 'an access token living longer than 12 hours is not handed to an install')
  hub.vendor.ttl = 1800
  hub.vendor.noRefresh = true
  const noRefresh = await connectVendor({ cloud, install, broker, userId: 'personDan000001' })
  assert.equal(noRefresh.back.searchParams.get('connectError'), 'vendor_not_eligible')
  assert.equal(hub.tables.grants.rows.size, 0)
})

test('returnTo: one path under the install\'s origin only', async (t) => {
  for (const bad of ['https://evil.test/x', '//evil.test/x', '/a?b=1', '/a#b', '/a\\b', 'a/b', '/a b', '/' + 'x'.repeat(220)]) assert.equal(cleanReturnPath(bad), null, bad)
  assert.equal(cleanReturnPath('/connectors/connect/return'), '/connectors/connect/return')
  const { broker } = await ready(t)
  await assert.rejects(broker.start({ userId: PERSON, vendor: 'hubspot', resource: 'https://mcp.hubspot.com', returnPath: '//evil.test/steal' }), { code: 'invalid_request' })
  await assert.rejects(broker.start({ userId: PERSON, vendor: 'hubspot', resource: 'https://evil.test', returnPath: '/x' }), { code: 'vendor_not_eligible' }, 'only the vendor\'s own resource')
})

test('the state belongs to the install and the person who started it', async (t) => {
  const { cloud, install, broker } = await ready(t)
  const flow = await connectVendor({ cloud, install, broker, userId: PERSON })
  const handoff = flow.back.searchParams.get('handoff')
  await assert.rejects(broker.finish({ userId: 'personMallory001', handoff, installState: flow.back.searchParams.get('installState'), binding: flow.started.binding }), { code: 'unverified' })
  // a callback replayed (its state already taken) is not a Connect state any more
  const again = await fetch(cloud.connect.vendor.allow(flow.authorize), { redirect: 'manual' })
  assert.equal(again.status, 404)
})

test('hand-offs: single use, 2 minutes, their own install only', async () => {
  let at = 1_000_000
  const handoffs = createHandoffs({ rows: memoryTable(), now: () => at, random: randomBytes })
  const code = await handoffs.put('ci_one', 'sealed-blob')
  assert.equal(await handoffs.take(code, 'ci_two'), null, 'another install')
  assert.equal(await handoffs.take(code, 'ci_one'), 'sealed-blob')
  assert.equal(await handoffs.take(code, 'ci_one'), null, 'used once')
  const late = await handoffs.put('ci_one', 'sealed-blob')
  at += 2 * 60_000 + 1
  assert.equal(await handoffs.take(late, 'ci_one'), null, 'expired')
})

test('vendor flags and eligibility: off unless set; Box off until its terms are read; limits on starts', async (t) => {
  for (const id of Object.keys(CONNECT_VENDORS)) assert.equal(vendorEligible(id), true, id)
  assert.equal(vendorEligible('google'), false)
  const { install, hub, broker } = await ready(t)
  hub.state.settings = { cloudConnect: { ...hub.state.settings.cloudConnect, vendors: { hubspot: false, dropbox: true, box: true } } }
  await assert.rejects(broker.start({ userId: PERSON, vendor: 'hubspot', resource: 'https://mcp.hubspot.com' }), { code: 'vendor_not_eligible' })
  await assert.rejects(broker.start({ userId: PERSON, vendor: 'box', resource: 'https://mcp.box.com' }), { code: 'vendor_not_eligible' }, 'Box: terms not read yet')
  // 5 starts an hour per person
  for (let i = 0; i < 5; i += 1) await broker.start({ userId: PERSON, vendor: 'dropbox', resource: 'https://mcp.dropbox.com' })
  await assert.rejects(broker.start({ userId: PERSON, vendor: 'dropbox', resource: 'https://mcp.dropbox.com' }), { code: 'rate_limited' })
  // the broker switched off on the install: nothing starts
  await install.pairing.setServices(ADMIN, { broker: false })
  await assert.rejects(broker.start({ userId: 'personEve0000001', vendor: 'dropbox', resource: 'https://mcp.dropbox.com' }), { code: 'not_offered' })
})
