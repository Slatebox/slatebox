// Test rig for the compliance-tool connectors (enterprise/server/evidence): a faked tool behind a
// recorded fetch, an in-memory vault and stores, and a bundle provider. Shared by
// scripts/evidence-destinations.test.mjs and scripts/evidence-connectors.test.mjs.
import { createEvidenceDestinations } from '../enterprise/server/evidence/service.mjs'
import { hostOnlyFetch } from '../enterprise/server/evidence/http.mjs'

export const PDF_BYTES = Buffer.from('%PDF-1.7\nslatebox report\n%%EOF')
export const ZIP_BYTES = Buffer.from('PK\u0003\u0004slatebox bundle')
export const PERSON = { kind: 'person', userId: 'u1' }

export const reply = (status, body, headers = {}) => new Response(body === undefined ? null : typeof body === 'string' ? body : JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } })

/** A multipart body, read back: [{ name, fileName, contentType, text, bytes }] */
export function readMultipart(init) {
  const type = init.headers['content-type'] || ''
  const boundary = /boundary=(.+)$/.exec(type)?.[1]
  if (!boundary) throw new Error(`not multipart: ${type}`)
  const body = Buffer.from(init.body).toString('latin1')
  return body.split(`--${boundary}`).slice(1, -1).map((chunk) => {
    const [head, ...rest] = chunk.replace(/^\r\n/, '').split('\r\n\r\n')
    const data = rest.join('\r\n\r\n').replace(/\r\n$/, '')
    return {
      name: /name="([^"]*)"/.exec(head)?.[1],
      fileName: /filename="([^"]*)"/.exec(head)?.[1] || null,
      contentType: /Content-Type: (.+)/i.exec(head)?.[1]?.trim() || null,
      text: data,
      bytes: Buffer.from(data, 'latin1'),
    }
  })
}

/**
 * handler(url, init) → a Response (the faked tool). Everything else is in memory.
 * settings: settings.connectors.evidence; apps: integration apps.
 */
export function rig(connectors, handler, { settings = {}, apps = {}, bundle = {}, ready = true, now = () => Date.UTC(2026, 10, 30, 12), emailsOf } = {}) {
  const calls = []
  const sealed = new Map()
  const accounts = new Map()
  const deliveries = []
  const audits = []
  const logs = []
  const fetch = async (url, init = {}) => {
    calls.push({ url, init: { ...init, headers: { ...(init.headers || {}) } } })
    return handler(url, init)
  }
  const vault = {
    available: () => true,
    save: async (doc) => sealed.set(`${doc.userId}|${doc.address}`, { ...doc }),
    tokenFor: async (userId, address, _opts) => sealed.get(`${userId}|${address}`)?.tokens?.accessToken || null,
    remove: async (userId, address) => ({ removed: sealed.delete(`${userId}|${address}`) }),
  }
  const accountStore = {
    get: async (userId, id) => accounts.get(`${userId}:${id}`) || null,
    put: async (doc) => accounts.set(doc._id, { ...doc }),
    remove: async (userId, id) => accounts.delete(`${userId}:${id}`),
    forUser: async (userId) => [...accounts.values()].filter((a) => a.ownerId === userId),
    removeFor: async (userId) => { for (const [k, v] of accounts) if (v.ownerId === userId) accounts.delete(k) },
  }
  const deliveryStore = {
    insert: async (doc) => deliveries.push(doc),
    forAttestation: async (userId, attestationId) => deliveries.filter((d) => d.ownerId === userId && d.attestationId === attestationId).reverse(),
    removeFor: async (userId) => { for (let i = deliveries.length - 1; i >= 0; i--) if (deliveries[i].ownerId === userId) deliveries.splice(i, 1) },
  }
  const asked = []
  const bundles = async (principal, attestationId, { accept }) => {
    asked.push({ principal, attestationId, accept })
    const type = accept[0]
    if (bundle.refuse) throw bundle.refuse
    return {
      fileName: type === 'application/zip' ? 'slatebox-evidence-att1.zip' : 'slatebox-report-att1.pdf',
      mimeType: type,
      bytes: bundle.bytes || (type === 'application/zip' ? ZIP_BYTES : PDF_BYTES),
      description: '"Network diagram" signed off by Ana on 2026-11-29. SHA-256 abc.',
      effectiveAt: '2026-11-29T10:00:00.000Z',
      shareId: 'share1',
    }
  }
  const signIn = { started: [], startNative: async (args) => { signIn.started.push(args); return { flowId: 'f1', authHost: new URL(args.authorize('state1', 'https://app.example/connectors/oauth/callback', 'challenge1')).host } } }
  const service = createEvidenceDestinations({
    connectors,
    vault,
    accounts: accountStore,
    deliveries: deliveryStore,
    fetch,
    restrict: (f, hosts, name) => hostOnlyFetch(f, hosts, { name }),
    bundles,
    ready: () => ready,
    settings: () => settings,
    signIn,
    apps: async () => apps,
    ...(emailsOf && { emailsOf }),
    audit: (entry) => audits.push(entry),
    now,
    log: { warn: (line) => logs.push(line) },
  })
  // vault: the same object the service holds, so a test can stand in a renewal or a revocation.
  return { service, calls, sealed, accounts, deliveries, audits, logs, asked, signIn, vault }
}

/** Every header value and body text a rig saw, for "the key never shows up" checks. */
export const everything = (r) => JSON.stringify({ accounts: [...r.accounts.values()], deliveries: r.deliveries, audits: r.audits, logs: r.logs })
