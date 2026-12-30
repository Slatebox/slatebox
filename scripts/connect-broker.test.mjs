// Slatebox Cloud Connect's OAuth broker (docs/cloud-connect.md §5), end to end with a stand-in vendor:
// the consent stop, the state tied to the install and the person, returnTo only under the install's
// origin, scopes never widened, the hand-off sealed to the install and used once, no token in any URL,
// the access token kept on the install and no access token on Cloud, and the vendor flags.
import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { CONNECT_PATHS, vendorEligible, vendorTermsClear, connectHubFlags, CONNECT_VENDORS } from '../web/app/imports/api/common/connect-protocol.mjs'
import { hubSettings } from './fake-connect-hub.mjs'
import { connectInstallRoutes } from '../enterprise/server/connect/routes.mjs'
import { cleanReturnPath } from '../enterprise/server/connect-hub/broker.mjs'
import { createHandoffs } from '../enterprise/server/connect-hub/seal-to-install.mjs'
import { memoryTable } from '../enterprise/server/connect-hub/store.mjs'
import { ADMIN, PERSON, cloudWithInstall, connectVendor, cookiesOf, installBroker, openConsent, pair, postConsent } from './connect-test-kit.mjs'

async function ready(t, options = {}) {
  const { cloud, install, hub } = await cloudWithInstall()
  t.after(() => cloud.close())
  await pair(install, cloud)
  await install.pairing.setServices(ADMIN, { broker: true })
  const side = await installBroker(install, options)
  return { cloud, install, hub, ...side }
}

test('a vendor sign-in through Cloud: consent, callback, a sealed hand-off used once, the token kept on the install', async (t) => {
  const { cloud, install, hub, broker } = await ready(t)
  // the consent page, before Continue: whose server, its address, and that the data goes straight there
  const first = await broker.start({ userId: PERSON, vendor: 'hubspot', resource: 'https://mcp.hubspot.com', returnPath: '/connectors/connect/return' })
  assert.ok(first.authorizeUrl.startsWith(cloud.origin + CONNECT_PATHS.consent), 'the browser goes through Cloud\'s consent page first')
  const opened = await openConsent(first.authorizeUrl)
  const page = opened.html
  assert.match(page, /Acme intranet \(https:\/\/slatebox\.acme\.internal\)/)
  assert.match(page, /straight to that server/)
  // Cloud's own records: the team, who paired it and the key's fingerprint; the address marked unconfirmed
  assert.match(page, /<dt>Slatebox Cloud team<\/dt><dd>Acme<\/dd>/)
  assert.match(page, /<dt>Paired by<\/dt><dd>Alice<\/dd>/)
  assert.match(page, new RegExp(`<dd>${install.state.peek().identity.fingerprint}</dd>`))
  assert.match(page, /not confirmed: Slatebox Cloud could not check it/)
  assert.ok(!page.includes('<script'), 'no script on the consent page')
  assert.match(opened.page.headers.get('content-security-policy'), /form-action 'self'/)
  assert.match(opened.cookie, /^sb_cc_[A-Za-z0-9_-]{22}=/, 'a cookie for this sign-in, named by a hash of its state')
  assert.ok(!opened.page.headers.get('set-cookie').includes(install.state.peek().installId), 'never the server\'s id')
  assert.match(opened.page.headers.get('set-cookie'), /HttpOnly; Secure; SameSite=Strict/)
  const flow = await connectVendor({ cloud, install, broker, userId: PERSON })
  assert.equal(flow.consent.status, 303)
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

test('the callback finishes where it began', async (t) => {
  const { cloud, broker, hub } = await ready(t)
  const begin = async () => {
    const started = await broker.start({ userId: PERSON, vendor: 'hubspot', resource: 'https://mcp.hubspot.com', returnPath: '/connectors/connect/return' })
    const consent = await postConsent(await openConsent(started.authorizeUrl))
    return { consent, authorize: consent.headers.get('location') }
  }
  const other = await begin()
  const kept = other.consent.headers.getSetCookie().find((c) => c.startsWith('sb_cr_'))
  assert.match(kept, /; Max-Age=\d+; Path=\/connectors\/oauth\/callback; HttpOnly; Secure; SameSite=Lax$/)
  for (const [flow, cookie] of [[await begin(), ''], [await begin(), cookiesOf(other.consent)], [await begin(), null]]) {
    const sent = cookie === null ? cookiesOf(flow.consent).replace(/=[^;]*/, '=x') : cookie
    const asked = hub.vendor.tokenRequests.length
    const res = await fetch(cloud.connect.vendor.allow(flow.authorize), { redirect: 'manual', headers: { cookie: sent } })
    assert.equal(res.status, 400)
    assert.equal(res.headers.get('location'), null)
    assert.match(await res.text(), /Nothing was connected\. Start again from your own Slatebox server/)
    assert.equal(hub.vendor.tokenRequests.length, asked, 'the vendor is not asked for tokens')
  }
  const none = await openConsent((await broker.start({ userId: PERSON, vendor: 'hubspot', resource: 'https://mcp.hubspot.com', returnPath: '/connectors/connect/return' })).authorizeUrl)
  const refused = await postConsent({ ...none, cookie: '' })
  assert.equal(refused.status, 400)
  assert.match(await refused.text(), /If your browser blocks cookies, allow them/)
  assert.equal(hub.tables.grants.rows.size, 0)
  const mine = await fetch(cloud.connect.vendor.allow(other.authorize), { redirect: 'manual', headers: { cookie: `seen=100%; ${cookiesOf(other.consent)}` } })
  assert.ok(new URL(mine.headers.get('location')).searchParams.get('handoff'))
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

test('the consent page can\'t be skipped: no link, no other page, no second post, no callback without it', async (t) => {
  const { cloud, hub, broker } = await ready(t)
  const started = await broker.start({ userId: PERSON, vendor: 'hubspot', resource: 'https://mcp.hubspot.com', returnPath: '/connectors/connect/return' })
  // the old shortcut: a link with go=1 only shows the page
  const link = await fetch(started.authorizeUrl + '&go=1', { redirect: 'manual' })
  assert.equal(link.status, 200, 'a link never leads straight to the vendor')
  const opened = await openConsent(started.authorizeUrl)
  // a form posted from elsewhere: no cookie (another site can't set Cloud's), or the nonce of another page load
  assert.equal((await postConsent({ ...opened, cookie: null })).status, 400)
  const other = await openConsent(started.authorizeUrl)
  assert.equal((await postConsent({ ...opened, form: { ...opened.form, nonce: other.form.nonce } })).status, 400, 'a nonce that does not match its cookie')
  assert.equal((await postConsent(opened)).status, 400, 'the earlier page load was replaced')
  const ok = await postConsent(other)
  assert.equal(ok.status, 303)
  assert.ok(ok.headers.get('location').startsWith(hub.issuer + '/authorize'))
  assert.match(ok.headers.get('content-security-policy'), new RegExp(`form-action 'self' ${hub.issuer.replace(/\/__vendor$/, '').replace(/[.]/g, '\\.')}`))
  assert.equal((await postConsent(other)).status, 400, 'Continue works once')
  // a sign-in nobody continued: the vendor's code is refused at the callback
  const skipped = await broker.start({ userId: 'personEve0000001', vendor: 'hubspot', resource: 'https://mcp.hubspot.com', returnPath: '/connectors/connect/return' })
  const state = new URL(skipped.authorizeUrl).searchParams.get('state')
  const doc = await hub.tables.states.get(state)
  const callback = await fetch(hub.vendor.allow(doc.authorizeUrl), { redirect: 'manual' })
  assert.equal(new URL(callback.headers.get('location')).searchParams.get('connectError'), 'unverified')
  assert.ok(cloud.origin)
})

test('a public address is confirmed only when the server there answers with its key', async () => {
  const { verifyOrigin } = await import('../enterprise/server/connect-hub/installs.mjs')
  const key = 'k'.repeat(43)
  const answering = (body, status = 200) => async (url, init) => {
    assert.equal(new URL(url).pathname, CONNECT_PATHS.wellKnown)
    assert.equal(init.redirect, 'manual')
    return new Response(JSON.stringify(body), { status })
  }
  assert.equal(await verifyOrigin({ origin: 'https://slatebox.example.com', signX: key, fetch: answering({ signingKeys: [key] }) }), true)
  assert.equal(await verifyOrigin({ origin: 'https://slatebox.example.com', signX: key, fetch: answering({ signingKeys: ['x'.repeat(43)] }) }), false, 'another server')
  assert.equal(await verifyOrigin({ origin: 'https://slatebox.example.com', signX: key, fetch: answering({}, 302) }), false, 'a redirect is not an answer')
  assert.equal(await verifyOrigin({ origin: 'https://slatebox.example.com', signX: key, fetch: async () => { throw new Error('down') } }), false)
  let asked = false
  assert.equal(await verifyOrigin({ origin: 'https://slatebox.acme.internal', signX: key, fetch: async () => { asked = true } }), false)
  assert.equal(asked, false, 'a private address is never fetched')
})

test('vendor flags and eligibility: off unless set; Box off until its terms are read; Dropbox until it confirms; limits on starts', async (t) => {
  for (const id of Object.keys(CONNECT_VENDORS)) assert.equal(vendorEligible(id), true, id)
  assert.equal(vendorEligible('google'), false)
  // a vendor that must confirm in writing stays off until it has, whatever the flag says
  assert.equal(vendorTermsClear('dropbox'), false)
  assert.equal(vendorTermsClear('box'), false)
  assert.equal(vendorTermsClear('hubspot'), true)
  assert.equal(vendorTermsClear('dropbox', { dropbox: { termsCheckedOn: '2026-11-30', needsPartnerConfirmation: true, partnerConfirmedOn: '2026-12-01' } }), true)
  assert.equal(connectHubFlags(hubSettings()).vendors.dropbox, false)
  const { install, hub, broker } = await ready(t)
  hub.state.settings = { cloudConnect: { ...hub.state.settings.cloudConnect, vendors: { hubspot: false, dropbox: true, box: true } } }
  await assert.rejects(broker.start({ userId: PERSON, vendor: 'hubspot', resource: 'https://mcp.hubspot.com' }), { code: 'vendor_not_eligible' })
  await assert.rejects(broker.start({ userId: PERSON, vendor: 'box', resource: 'https://mcp.box.com' }), { code: 'vendor_not_eligible' }, 'Box: terms not read yet')
  await assert.rejects(broker.start({ userId: PERSON, vendor: 'dropbox', resource: 'https://mcp.dropbox.com' }), { code: 'vendor_not_eligible' }, 'Dropbox: not confirmed yet')
  // 5 starts an hour per person
  hub.state.settings = hubSettings()
  for (let i = 0; i < 5; i += 1) await broker.start({ userId: PERSON, vendor: 'hubspot', resource: 'https://mcp.hubspot.com' })
  await assert.rejects(broker.start({ userId: PERSON, vendor: 'hubspot', resource: 'https://mcp.hubspot.com' }), { code: 'rate_limited' })
  // the broker switched off on the install: nothing starts
  await install.pairing.setServices(ADMIN, { broker: false })
  await assert.rejects(broker.start({ userId: 'personEve0000001', vendor: 'hubspot', resource: 'https://mcp.hubspot.com' }), { code: 'not_offered' })
})

test('a student account connects nothing through Cloud: refused before Cloud is asked, and as the browser comes back', async (t) => {
  const students = new Set(['personStudent0001'])
  const words = 'Student accounts cannot connect agents or apps.'
  const { cloud, install, broker, store, hub } = await ready(t, { refusedTo: async (userId) => (students.has(userId) ? words : null) })
  await assert.rejects(broker.start({ userId: 'personStudent0001', vendor: 'hubspot', resource: 'https://mcp.hubspot.com', returnPath: '/connectors/connect/return' }), { code: 'classroom_blocked', message: words })
  assert.equal(hub.tables.states.rows.size, 0, 'Cloud was not asked')
  const flow = await connectVendor({ cloud, install, broker, userId: PERSON })
  students.add(PERSON)
  await assert.rejects(broker.finish({ handoff: flow.back.searchParams.get('handoff'), installState: flow.back.searchParams.get('installState'), binding: flow.started.binding }), { code: 'classroom_blocked' })
  assert.equal(store.rows.size, 0, 'nothing is kept')
})

test('the two addresses a connection through Cloud comes by, as a student account: refused before Cloud is asked, and nothing is kept', async (t) => {
  const words = 'Student accounts cannot connect agents or apps.'
  let student = true
  const { cloud, broker, store, hub } = await ready(t, { refusedTo: async () => (student ? words : null) })
  const [start, back] = connectInstallRoutes({ broker: () => broker, on: async () => true, userFor: async () => PERSON })
  const come = async (route, req) => {
    const res = { statusCode: 200, headers: {}, setHeader(name, value) { res.headers[name.toLowerCase()] = value }, status(code) { res.statusCode = code; return res }, json(body) { res.body = body; return res }, send(body) { res.body = body; return res }, end: () => res }
    await route.handler({ headers: {}, ...req }, res)
    return res
  }
  const body = { vendor: 'hubspot', resource: 'https://mcp.hubspot.com' }
  const refused = await come(start, { body })
  assert.deepEqual([refused.statusCode, refused.body, hub.tables.states.rows.size], [400, { error: 'classroom_blocked', message: words }, 0])
  student = false
  const flow = await connectVendor({ cloud, broker, userId: PERSON })
  student = true
  const query = Object.fromEntries(flow.back.searchParams)
  const res = await come(back, { query, headers: { cookie: `sb_connect_bind_${query.installState}=${flow.started.binding}` } })
  assert.equal(res.statusCode, 400)
  assert.match(res.body, /Student accounts cannot connect agents or apps\./)
  assert.equal(store.rows.size, 0)
})
