// Shared set-up for the Slatebox Cloud Connect tests (scripts/connect-*.test.mjs): a stand-in Slatebox
// Cloud with the real hub (fake-connect-hub.mjs startConnectCloud) and a self-hosted install's real
// pairing (web/app/server/cloud-connect) talking to it over HTTP on this computer.
import { createHash, randomBytes } from 'node:crypto'
import { startConnectCloud } from './fake-connect-hub.mjs'
import { createCloudClient } from '../web/app/server/selfhost-options/cloud-client.mjs'
import { createPairing, memoryConnectState } from '../web/app/server/cloud-connect/pairing.mjs'

export const ADMIN = 'serverAdmin00001'
export const PERSON = 'personBob0000001'

export const testMaster = () => {
  const key = randomBytes(32)
  return { key, keyId: createHash('sha256').update(key).digest('hex').slice(0, 8) }
}

/** A clock the install reads, moved on by tests (the device poll interval, backoffs). */
export function testClock(start = Date.now()) {
  let offset = 0
  const now = () => start + offset + (Date.now() - start)
  return { now, advance: (ms) => (offset += ms) }
}

export async function startInstall({ cloud, master = testMaster(), clock = testClock(), audits = [], grants = {} } = {}) {
  // the enterprise hooks are filled in later by installBroker (pairing reads them when it uses them)
  const state = memoryConnectState()
  // net.down = true: Cloud can't be reached from this server (every request fails as a dropped connection)
  const net = { down: false, requests: [] }
  const fetchThrough = (url, init) => {
    net.requests.push(`${init?.method || 'GET'} ${new URL(url).pathname}`)
    return net.down ? Promise.reject(new TypeError('fetch failed')) : fetch(url, init)
  }
  const pairing = createPairing({
    cloud: createCloudClient({ origin: cloud.origin, fetch: fetchThrough }),
    state,
    master,
    isServerAdmin: async (userId) => userId === ADMIN,
    install: { label: 'Acme intranet', origin: 'https://slatebox.acme.internal', version: '2.2.1' },
    audit: (entry) => audits.push(entry),
    grants,
    now: clock.now,
  })
  return { pairing, state, master, clock, audits, net, grants }
}

/** Pairs an install with the stand-in Cloud's team: start, approve on /device, follow. */
export async function pair(install, cloud) {
  const started = await install.pairing.start(ADMIN)
  await cloud.approve(started.signIn.userCode)
  install.clock.advance(6000)
  const view = await install.pairing.follow(ADMIN)
  if (view.state !== 'paired') throw new Error(`not paired: ${JSON.stringify(view)}`)
  return view
}

export async function cloudWithInstall(options = {}) {
  const cloud = await startConnectCloud()
  const install = await startInstall({ cloud, ...options })
  return { cloud, install, hub: cloud.connect }
}

/** The install's sign-in vault (enterprise/server/credentials.mjs) over memory, with Connect's hand-off. */
export function memoryCredentials() {
  const rows = new Map()
  return {
    rows,
    get: async (id) => (rows.has(id) ? structuredClone(rows.get(id)) : null),
    put: async (doc) => {
      rows.set(doc._id, structuredClone(doc))
    },
    update: async (id, set) => {
      if (rows.has(id)) rows.set(id, { ...rows.get(id), ...structuredClone(set) })
    },
    claim: async (id, leaseId, until, at) => {
      const doc = rows.get(id)
      if (!doc || (doc.lease && doc.lease.until > at)) return false
      doc.lease = { id: leaseId, until }
      return true
    },
    release: async (id, leaseId) => {
      const doc = rows.get(id)
      if (doc?.lease?.id === leaseId) doc.lease = null
    },
    remove: async (id) => rows.delete(id),
    list: async (match) => [...rows.values()].filter((doc) => Object.entries(match).every(([k, v]) => doc[k] === v)).map((doc) => structuredClone(doc)),
  }
}

/** The install's broker side: vault, broker client and the grant hooks, wired to its pairing. */
export async function installBroker(install, { vendorFetch = fetch, refusedTo = async () => null } = {}) {
  const { createVault } = await import('../enterprise/server/credentials.mjs')
  const { connectRefresher, connectGrantHooks } = await import('../enterprise/server/connect/refresh.mjs')
  const { createBrokerClient } = await import('../enterprise/server/connect/broker-client.mjs')
  const store = memoryCredentials()
  // the vault's own clock (its backoffs): the install's assertions keep real time, as Cloud checks them
  const vaultClock = testClock()
  // the revokes Cloud did not hear (credentials.mjs pendingRevokes)
  const pending = new Map()
  const pendingRevokes = {
    rows: pending,
    put: async (doc) => pending.set(doc._id, structuredClone(doc)),
    list: async () => [...pending.values()].map((doc) => structuredClone(doc)),
    remove: async (id) => pending.delete(id),
    update: async (id, set) => pending.has(id) && pending.set(id, { ...pending.get(id), ...structuredClone(set) }),
  }
  const vault = createVault({ store, master: install.master, fetch, connect: connectRefresher({ pairing: () => install.pairing }), pendingRevokes, now: vaultClock.now })
  const flows = new Map()
  const audits = []
  const broker = createBrokerClient({
    pairing: () => install.pairing,
    vault,
    flows: { insert: async (doc) => flows.set(doc._id, doc), take: async (id) => { const doc = flows.get(id) || null; flows.delete(id); return doc } },
    audit: (entry) => audits.push(entry),
    now: vaultClock.now,
    refusedTo,
  })
  const hooks = connectGrantHooks({ vault, fetch: vendorFetch, audit: (entry) => audits.push(entry) })
  Object.assign(install.grants, hooks)
  return { store, vault, broker, hooks, audits, vaultClock, pendingRevokes }
}

/** The consent page as a browser gets it: the page, its form's fields and the cookie it set. */
export async function openConsent(authorizeUrl) {
  const page = await fetch(authorizeUrl, { redirect: 'manual' })
  const html = await page.text()
  const field = (name) => new RegExp(`name="${name}" value="([^"]*)"`).exec(html)?.[1] ?? null
  const cookie = (page.headers.get('set-cookie') || '').split(';')[0]
  return { page, html, form: { state: field('state'), nonce: field('nonce') }, cookie, action: /<form method="post" action="([^"]+)"/.exec(html)?.[1] ?? null }
}

/** Continue on the consent page: its form posted with its cookie. */
export const postConsent = ({ action, form, cookie }) => fetch(action, {
  method: 'POST',
  redirect: 'manual',
  headers: { 'content-type': 'application/x-www-form-urlencoded', ...(cookie && { cookie }) },
  body: new URLSearchParams(form).toString(),
})

/** What a browser sends after an answer: its cookies, those just ended left out. */
export const cookiesOf = (answer) => answer.headers.getSetCookie().filter((c) => !/Max-Age=0/.test(c)).map((c) => c.split(';')[0]).join('; ')

/** One vendor sign-in through Cloud, as a browser does it: consent, the vendor's yes, the callback, back here. */
export async function connectVendor({ cloud, broker, userId, vendor = 'hubspot', resource = 'https://mcp.hubspot.com' }) {
  const started = await broker.start({ userId, vendor, resource, returnPath: '/connectors/connect/return' })
  const opened = await openConsent(started.authorizeUrl)
  const consent = await postConsent(opened)
  const authorize = consent.headers.get('location')
  const callback = await fetch(cloud.connect.vendor.allow(authorize), { redirect: 'manual', headers: { cookie: cookiesOf(consent) } })
  const back = new URL(callback.headers.get('location'))
  return { started, consent, authorize, callback, back }
}
