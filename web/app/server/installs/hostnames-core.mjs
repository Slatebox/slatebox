// A one-time, voluntary report. No join with installPings, registrations or team addresses.
// Use the digest of the installer's independent removal secret as the document key.
import { createHash } from 'node:crypto'
import { createLimiter } from './registrations-core.mjs'

export const HOSTNAME_PATH = '/api/install-hostname'
export const HOSTNAME_DAYS = 180

// Accept only a bare, normalized DNS name. Never accept IP literals, local
// namespaces, Slatebox team addresses, credentials, ports, paths or query strings.
export function shareableName(host) {
  if (typeof host !== 'string' || host.length > 253 || !host.includes('.')) return false
  if (/(^|\.)(localhost|localdomain|local|internal|intranet|corp|home|lan|private|localnet|test|example|invalid|onion|arpa|alt|ts\.net|slatebox\.team|example\.(com|net|org))$/.test(host)) return false
  return /\.[a-z]{2,63}$/.test(host) && host.split('.').every(part => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(part))
}

export function hostnameHandler({ gate, raw, address, now = Date.now }) {
  const perAddress = createLimiter({ limit: 30, now })
  const total = createLimiter({ limit: 600, now })
  return async (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    const end = code => { res.statusCode = code; res.end() }
    if (!gate()) return end(404)
    const remove = req.method === 'DELETE'
    if (!remove && req.method !== 'POST') return end(405)
    const token = /^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization || '')
    if (!token) return end(401)
    const _id = createHash('sha256').update(token[1]).digest('hex')
    // Do not resolve, fetch or render links to user-supplied hostnames.
    try {
      if (remove) {
        await raw().deleteOne({ _id })
        return end(204)
      }
      if (!perAddress(address(req)) || !total('all')) return end(429)
      const hostname = req.body?.hostname
      if (!shareableName(hostname) || Object.keys(req.body).length !== 1) return end(400)
      await raw().updateOne({ _id }, { $setOnInsert: { hostname, at: new Date(now()) } }, { upsert: true })
      return end(204)
    } catch {
      return end(500)
    }
  }
}

export async function hostnameView(collection, teams, now = Date.now()) {
  const filter = { at: { $gt: new Date(now - HOSTNAME_DAYS * 86400000) } }
  const [rows, count, activeTeams] = await Promise.all([
    collection.find(filter, { projection: { _id: 0, at: 1, hostname: 1 }, sort: { at: -1 }, limit: 100 }).toArray(),
    collection.countDocuments(filter),
    teams.countDocuments({ status: 'active' }),
  ])
  return { rows, count, activeTeams }
}
