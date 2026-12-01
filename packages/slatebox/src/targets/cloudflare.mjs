// Your own Cloudflare Tunnel: the install is reached at a host name in your own Cloudflare account,
// through a tunnel the container's cloudflared dials out to. No ports open, no certificates here;
// HTTPS ends at Cloudflare, and your slates, files and database stay on your server.
//
// Two ways to give it:
//   paste  the tunnel's connector token (from Cloudflare: Zero Trust › Networks › Tunnels), read from
//          a file, a variable, or typed hidden. Checked here, never printed: only the tunnel's id shows.
//   api    a Cloudflare API token with two permissions (Account › Cloudflare Tunnel › Edit, and
//          Zone › DNS › Edit on the zone of the host name). The installer finds the zone, makes (or
//          finds, by name) a remotely managed tunnel, sets its one route (the host name to
//          http://localhost:7070, host header the host name), adds a proxied CNAME (and refuses to
//          replace a record that is already there), and fetches the connector token. The API token
//          is used for that once, in memory, and never saved.
import { EXIT, InstallError } from '../errors.mjs'

export const CLOUDFLARE_API = 'https://api.cloudflare.com/client/v4'
export const ORIGIN_SERVICE = 'http://localhost:7070'

// A host name people type: dotted, public, no port, path, wildcard or IP address.
const LABEL = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/

/** Why this cannot be your tunnel's host name, or null. */
export function tunnelHostProblem(value) {
  const host = String(value ?? '').trim()
  if (!host) return 'a host name, for example boards.example.com'
  if (/[/:?#@\s]/.test(host)) return 'the host name alone, for example boards.example.com (no https://, port or path)'
  if (host.includes('*')) return 'one host name, not a wildcard'
  if (host !== host.toLowerCase()) return 'a host name in lowercase'
  if (/^[0-9.]+$/.test(host)) return 'a host name, not an IP address'
  const labels = host.split('.')
  if (labels.length < 2 || host.length > 253 || !labels.every(label => LABEL.test(label))) return 'a public host name with a dot, for example boards.example.com'
  if (/^(localhost|local|internal|lan|home|test|invalid|example)$/.test(labels.at(-1))) return 'a public host name (not .localhost, .local, .internal or another private name)'
  if (host.endsWith('.slatebox.team')) return 'your own domain: *.slatebox.team names are team addresses (--team-address)'
  if (host.endsWith('.trycloudflare.com') || host.endsWith('.cfargotunnel.com')) return 'a host name in your own Cloudflare zone (quick tunnels change name every start, so phones and sign-in cannot trust them)'
  return null
}

/**
 * A connector token is base64 of {"a": account, "t": tunnel id, "s": secret}. → { tunnelId,
 * accountId } or null. The value is never put in a message.
 */
export function tunnelTokenInfo(value) {
  const text = String(value ?? '').trim()
  if (!/^[A-Za-z0-9+/_-]+={0,2}$/.test(text)) return null
  try {
    const parsed = JSON.parse(Buffer.from(text, 'base64').toString('utf8'))
    if (typeof parsed?.a === 'string' && typeof parsed?.t === 'string' && typeof parsed?.s === 'string' && parsed.a && parsed.t && parsed.s) return { tunnelId: parsed.t, accountId: parsed.a }
  } catch { /* below */ }
  return null
}

export const notATunnelToken = value => `That is not a Cloudflare Tunnel token (${String(value ?? '').length} characters, not shown). In Cloudflare: Zero Trust › Networks › Tunnels › your tunnel › Install connector; copy the long token after --token.`

/** What to set up in Cloudflare for paste mode, as lines a person can follow. */
export function pasteSteps(host) {
  return [
    `In Cloudflare (Zero Trust › Networks › Tunnels), create a tunnel (Cloudflared), and on its Public Hostname tab add:`,
    `  Hostname ${host}  ->  Service ${ORIGIN_SERVICE}`,
    `  Additional settings › HTTP Settings › HTTP Host Header: ${host}`,
    'Then copy the connector token from its Install connector step (the long text after --token). Leave Cloudflare Access off for this host name: Slatebox has its own sign-in, and the phone app cannot sign in through Access.',
  ]
}

/** A tunnel's name for this host: the same each run, so a second run finds the first one's tunnel. */
export const tunnelName = host => `slatebox-${host.replace(/\./g, '-')}`.slice(0, 100)

/** The zones a host name could be in, longest first: a.b.example.com → b.example.com, example.com. */
export function zoneCandidates(host) {
  const labels = host.split('.')
  const out = []
  for (let i = 1; i <= labels.length - 2; i++) out.push(labels.slice(i).join('.'))
  return [host, ...out].filter((name, index, all) => all.indexOf(name) === index && name.includes('.'))
}

class CloudflareError extends Error {}

function api(fetchImpl, token) {
  return async (method, path, body) => {
    let response
    try {
      response = await fetchImpl(`${CLOUDFLARE_API}${path}`, {
        method,
        headers: { authorization: `Bearer ${token}`, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(20_000),
      })
    } catch (error) {
      throw new CloudflareError(`Cloudflare's API does not answer from here (${error.cause?.code || error.message})`)
    }
    let json = null
    try { json = await response.json() } catch { /* below */ }
    if (!response.ok || !json?.success) {
      const first = json?.errors?.[0]
      const why = first ? `${first.code ? `${first.code}: ` : ''}${first.message}` : `HTTP ${response.status}`
      if (response.status === 401 || response.status === 403) throw new CloudflareError(`Cloudflare refused the API token for ${method} ${path.replace(/\/[0-9a-f]{32}/g, '/…')} (${why}). It needs Account › Cloudflare Tunnel › Edit and Zone › DNS › Edit on this zone.`)
      throw new CloudflareError(`Cloudflare answered ${method} ${path.replace(/\/[0-9a-f]{32}/g, '/…')} with ${why}`)
    }
    return json.result
  }
}

/**
 * Make (or find) the tunnel for this host with a Cloudflare API token, and return its connector
 * token: { token, tunnelId, created, dns: 'created'|'kept' }. Same host twice: same tunnel, nothing new.
 * Never deletes or replaces anything that is already in the account or the zone.
 */
export async function ensureTunnel({ fetch: fetchImpl, apiToken, host, step = () => {} }) {
  const problem = tunnelHostProblem(host)
  if (problem) throw new InstallError(EXIT.USAGE, `--cloudflare-tunnel: ${problem}`)
  if (!apiToken) throw new InstallError(EXIT.NEEDS_INPUT, 'The Cloudflare API token is empty or unreadable.')
  const call = api(fetchImpl, apiToken)
  try {
    // The zone, and with it the account, from the host name.
    let zone = null
    for (const name of zoneCandidates(host)) {
      const found = await call('GET', `/zones?name=${encodeURIComponent(name)}&status=active`)
      if (Array.isArray(found) && found.length) { zone = found[0]; break }
    }
    if (!zone) throw new CloudflareError(`No active zone for ${host} is in the Cloudflare account this API token reaches. Add the domain to Cloudflare first, or give the token Zone › DNS › Edit on it.`)
    const account = zone.account?.id
    if (!account) throw new CloudflareError(`Cloudflare did not say which account the zone ${zone.name} belongs to.`)
    step(`Zone ${zone.name}`)

    // The tunnel, by name: a second run reuses the first run's tunnel.
    const name = tunnelName(host)
    const existing = await call('GET', `/accounts/${account}/cfd_tunnel?name=${encodeURIComponent(name)}&is_deleted=false`)
    let tunnel = Array.isArray(existing) ? existing.find(item => item.name === name && !item.deleted_at) : null
    const created = !tunnel
    if (!tunnel) tunnel = await call('POST', `/accounts/${account}/cfd_tunnel`, { name, config_src: 'cloudflare' })
    step(`${created ? 'Made' : 'Found'} the tunnel ${name} (${tunnel.id})`)

    // Its one route: this host to the container's one port; anything else 404.
    await call('PUT', `/accounts/${account}/cfd_tunnel/${tunnel.id}/configurations`, {
      config: { ingress: [{ hostname: host, service: ORIGIN_SERVICE, originRequest: { httpHostHeader: host } }, { service: 'http_status:404' }] },
    })

    // The DNS record: a proxied CNAME to the tunnel, never replacing one that points elsewhere.
    const target = `${tunnel.id}.cfargotunnel.com`
    const records = await call('GET', `/zones/${zone.id}/dns_records?name=${encodeURIComponent(host)}`)
    const record = Array.isArray(records) ? records.find(item => item.name === host) : null
    let dns = 'kept'
    if (record) {
      if (record.type !== 'CNAME' || record.content !== target || record.proxied !== true) {
        throw new CloudflareError(`${host} already has a ${record.type} record in ${zone.name} (to ${record.content}). The installer does not replace DNS records: remove it in Cloudflare, or choose another host name.`)
      }
    } else {
      await call('POST', `/zones/${zone.id}/dns_records`, { type: 'CNAME', name: host, content: target, proxied: true, comment: 'Slatebox (slatebox install)' })
      dns = 'created'
    }
    step(`${host} points at the tunnel`)

    const token = await call('GET', `/accounts/${account}/cfd_tunnel/${tunnel.id}/token`)
    if (!tunnelTokenInfo(token)) throw new CloudflareError('Cloudflare did not return a connector token for the tunnel.')
    return { token, tunnelId: tunnel.id, created, dns }
  } catch (error) {
    if (error instanceof CloudflareError) throw new InstallError(EXIT.PRECONDITION, `${error.message}. Nothing in Cloudflare was deleted or replaced.`)
    throw error
  }
}
