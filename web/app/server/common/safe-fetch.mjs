// Every fetch the server makes for an address a caller gave it goes through here. Only https,
// only to a public address: the host is resolved, every address it resolves to must be public,
// and the connection is made to that checked address (so a second DNS answer cannot swap it).
// Redirects are followed by hand, a few at most, each checked the same way. The body is capped
// in bytes (the declared length and the bytes as they arrive) and the whole request in time: one
// deadline for every hop, enforced by a timer, so a server that trickles bytes cannot hold it open.
import https from 'node:https'
import dns from 'node:dns'
import net from 'node:net'
import { ONLY_THEIRS, mayOpen } from './only-addresses.mjs'

export const DEFAULT_MAX_BYTES = 15 * 1024 * 1024
const DEFAULT_TIMEOUT_MS = 15000
const MAX_REDIRECTS = 3

const v4 = (cidr) => {
  const [addr, bits] = cidr.split('/')
  return { net: ipv4ToInt(addr), mask: bits === '0' ? 0 : (~0 << (32 - Number(bits))) >>> 0 }
}
function ipv4ToInt(addr) {
  return addr.split('.').reduce((n, part) => ((n << 8) + Number(part)) >>> 0, 0)
}
const blockedV4 = [
  '0.0.0.0/8', '10.0.0.0/8', '100.64.0.0/10', '127.0.0.0/8', '169.254.0.0/16', '172.16.0.0/12',
  '192.0.0.0/24', '192.0.2.0/24', '192.88.99.0/24', '192.168.0.0/16', '198.18.0.0/15', '198.51.100.0/24',
  '203.0.113.0/24', '224.0.0.0/4', '240.0.0.0/4', '255.255.255.255/32',
  // a cloud metadata service inside a public range (Azure WireServer): never a public address
  '168.63.129.16/32',
].map(v4)

function expandV6(addr) {
  let a = addr.toLowerCase().split('%')[0]
  if (a.includes('.')) {
    // An embedded IPv4 tail, as in ::ffff:10.0.0.1.
    const i = a.lastIndexOf(':')
    const n = ipv4ToInt(a.slice(i + 1))
    a = `${a.slice(0, i)}:${(n >>> 16).toString(16)}:${(n & 0xffff).toString(16)}`
  }
  const [head, tail] = a.split('::')
  const h = head ? head.split(':') : []
  const t = tail !== undefined ? (tail ? tail.split(':') : []) : []
  const fill = tail !== undefined ? new Array(8 - h.length - t.length).fill('0') : []
  return [...h, ...fill, ...t].map((x) => parseInt(x || '0', 16))
}

export function isPublicAddress(address) {
  const family = net.isIP(address)
  if (family === 4) {
    const n = ipv4ToInt(address)
    return !blockedV4.some(({ net: base, mask }) => ((n & mask) >>> 0) === ((base & mask) >>> 0))
  }
  if (family === 6) {
    const w = expandV6(address)
    if (w.every((x) => x === 0)) return false // ::
    if (w.slice(0, 7).every((x) => x === 0) && w[7] === 1) return false // ::1
    // IPv4-mapped, IPv4-compatible and NAT64 forms carry an IPv4 address: judge that one.
    const tail = `${w[6] >> 8}.${w[6] & 0xff}.${w[7] >> 8}.${w[7] & 0xff}`
    if (w.slice(0, 5).every((x) => x === 0) && (w[5] === 0xffff || w[5] === 0)) return isPublicAddress(tail)
    if (w[0] === 0x64 && w[1] === 0xff9b && w[2] === 1) {
      // the local-use NAT64 network 64:ff9b:1::/48 may carry the address at the /96 or the /48 position (RFC 6052): both must be public
      const at48 = `${w[3] >> 8}.${w[3] & 0xff}.${w[4] & 0xff}.${w[5] >> 8}`
      return isPublicAddress(tail) && isPublicAddress(at48)
    }
    if (w[0] === 0x64 && w[1] === 0xff9b) return isPublicAddress(tail)
    if ((w[0] & 0xfe00) === 0xfc00) return false // unique local fc00::/7
    if ((w[0] & 0xffc0) === 0xfe80) return false // link-local fe80::/10
    if ((w[0] & 0xffc0) === 0xfec0) return false // the old site-local fec0::/10
    if ((w[0] & 0xff00) === 0xff00) return false // multicast
    if (w[0] === 0x2001 && w[1] === 0x0db8) return false // documentation
    if (w[0] === 0x2002) return isPublicAddress(`${w[1] >> 8}.${w[1] & 0xff}.${w[2] >> 8}.${w[2] & 0xff}`) // 6to4
    return true
  }
  return false
}

// retryAfter: the seconds it asked to be left alone for, when it said so.
// status: the HTTP status the address answered, when it answered one (a non-2xx answer).
// tooLarge: the file is larger than maxBytes; size: how large it said it is, if it did.
export class FetchRefused extends Error {
  constructor(message, status) {
    super(message)
    if (status) this.status = status
  }
}
const tooLarge = (size) => Object.assign(new FetchRefused('The file is too large.'), { tooLarge: true, ...(size && { size }) })

// allowHosts: when set, the only host names this fetch may reach, on the first request and on
// every redirect (an outside service's fixed endpoints, such as a video host's oEmbed): a list of
// names, or a function of the lowercased host name that answers whether it may be reached (a page's
// own site, say). Either way every address is still checked public.
export function checkUrl(raw, allowHosts) {
  let url
  try {
    url = new URL(raw)
  } catch {
    throw new FetchRefused('That is not a web address.')
  }
  if (url.protocol !== 'https:') throw new FetchRefused('Only https addresses can be fetched.')
  if (url.username || url.password) throw new FetchRefused('Addresses with credentials cannot be fetched.')
  const host = url.hostname.replace(/^\[|\]$/g, '')
  if (!host || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.internal') || host.endsWith('.local')) {
    throw new FetchRefused('That address is not public.')
  }
  if (net.isIP(host) && !isPublicAddress(host)) throw new FetchRefused('That address is not public.')
  const allowed = typeof allowHosts === 'function' ? (name) => allowHosts(name) === true : (name) => allowHosts.includes(name)
  if (allowHosts && !allowed(host.toLowerCase())) throw new FetchRefused('That address is not one this fetch may reach.')
  return url
}

// The lookup the connection uses: every address the name resolves to must be public.
export function publicLookup(resolve = dns.lookup) {
  return (hostname, options, callback) => {
    resolve(hostname, { ...options, all: true }, (error, addresses) => {
      if (error) return callback(error)
      const list = Array.isArray(addresses) ? addresses : [{ address: addresses, family: net.isIP(addresses) }]
      if (!list.length || list.some(({ address }) => !isPublicAddress(address))) {
        return callback(new FetchRefused('That address is not public.'))
      }
      if (options?.all) return callback(null, list)
      return callback(null, list[0].address, list[0].family)
    })
  }
}

// What a service says is left of its limits (X-RateLimit-…), or undefined when it says nothing.
function rateLimits(headers) {
  const said = Object.entries(headers).filter(([name]) => name.startsWith('x-ratelimit-'))
  return said.length ? Object.fromEntries(said) : undefined
}

const ENDED = 'The request was ended.'

function requestOnce(url, { maxBytes, deadline, lookup, accept, userAgent, headers, ca, bearer, signal }) {
  return new Promise((settleOk, settleError) => {
    if (signal?.aborted) return settleError(new FetchRefused(ENDED))
    const remaining = deadline - Date.now()
    if (remaining <= 0) return settleError(new FetchRefused('The address took too long to answer.'))
    let timer = null
    let ended = null
    const done = () => { clearTimeout(timer); if (ended) signal.removeEventListener('abort', ended) }
    const resolve = (value) => { done(); settleOk(value) }
    const reject = (error) => { done(); settleError(error) }
    // The connection goes to the address lookup checked (never a second answer), with the host's own
    // name for TLS (SNI and the certificate check) and the Host header.
    const req = https.request(url, {
      // ALPN http/1.1, as browsers, curl and undici send it: some publishers' bot checks (the European Parliament's)
      // answer a TLS hello without ALPN with a 202 challenge page. This fetch only ever speaks HTTP/1.1.
      method: 'GET', lookup, timeout: remaining, ALPNProtocols: ['http/1.1'], ...(ca && { ca }),
      headers: { 'user-agent': userAgent || 'Slatebox image fetch', accept: accept || '*/*', ...headers, ...(bearer && { authorization: `Bearer ${bearer}` }) },
    }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume()
        return resolve({ redirect: new URL(res.headers.location, url).href })
      }
      if (res.statusCode < 200 || res.statusCode >= 300) {
        res.resume()
        const limits = rateLimits(res.headers)
        const retryAfter = Number(res.headers['retry-after'])
        return reject(Object.assign(new FetchRefused(`The address answered ${res.statusCode}.`, res.statusCode), limits && { rateLimits: limits }, retryAfter > 0 && { retryAfter }))
      }
      const declared = Number(res.headers['content-length'])
      if (declared > maxBytes) {
        res.destroy()
        return reject(tooLarge(declared))
      }
      const limits = rateLimits(res.headers)
      const chunks = []
      let size = 0
      res.on('data', (chunk) => {
        size += chunk.length
        if (size > maxBytes) {
          res.destroy()
          reject(tooLarge())
          return
        }
        chunks.push(chunk)
      })
      res.on('end', () => resolve({ status: res.statusCode, bytes: Buffer.concat(chunks), contentType: String(res.headers['content-type'] || '').split(';')[0].trim().toLowerCase(), ...(limits && { rateLimits: limits }) }))
      res.on('error', reject)
    })
    // The whole request in time, however the bytes arrive (the socket timeout only sees silence).
    timer = setTimeout(() => {
      reject(new FetchRefused('The address took too long to answer.'))
      req.destroy()
    }, remaining)
    req.on('timeout', () => req.destroy(new FetchRefused('The address took too long to answer.')))
    req.on('error', reject)
    if (signal) {
      ended = () => {
        reject(new FetchRefused(ENDED))
        req.destroy()
      }
      signal.addEventListener('abort', ended, { once: true })
    }
    req.end()
  })
}

// ca: extra certificate authorities to trust (tests only; certificates are always checked).
// headers: fixed words of our own a service asks for (a project's name); never a secret, they go on after a redirect.
// bearer: a token sent to the address asked for only, never after a redirect (a redirect could hand it on).
// signal: ends the request when whoever asked needs it no more.
// Answers { status, bytes, contentType, url } (status: the 2xx the address answered; url: the address that answered it,
// after any redirects), and rateLimits, its X-RateLimit-… headers, where it sent any (on a refusal too).
export async function safeFetch(raw, { maxBytes = DEFAULT_MAX_BYTES, timeoutMs = DEFAULT_TIMEOUT_MS, contentTypes, lookup = publicLookup(), accept, allowHosts, userAgent, headers, ca, bearer, signal } = {}) {
  const deadline = Date.now() + timeoutMs
  let url = checkUrl(raw, allowHosts)
  // (a list of hosts is a service of our own choosing; any other address came with what was asked)
  if (!Array.isArray(allowHosts) && !mayOpen(url.href)) throw new FetchRefused(ONLY_THEIRS)
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const result = await requestOnce(url, { maxBytes, deadline, lookup, accept, userAgent, headers, ca, signal, ...(hop === 0 && bearer && { bearer }) })
    if (result.redirect) {
      url = checkUrl(result.redirect, allowHosts)
      continue
    }
    if (contentTypes && !contentTypes.includes(result.contentType)) {
      throw new FetchRefused(`The address did not answer with an allowed file type (${result.contentType || 'none'}).`)
    }
    return { ...result, url: url.href }
  }
  throw new FetchRefused('The address redirected too many times.')
}

export const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp']
export const fetchPublicImage = (url, opts = {}) => safeFetch(url, { contentTypes: IMAGE_TYPES, accept: 'image/*', ...opts })
