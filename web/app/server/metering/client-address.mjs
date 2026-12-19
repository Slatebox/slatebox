// The caller's own network address: the one place that reads it from a request, for every per-address
// limit, count and activity log entry. Pure apart from node:net. Nothing else in the app reads
// X-Forwarded-For, the socket's address or HTTP_FORWARDED_COUNT (scripts/request-address.test.mjs).
//
// Each proxy adds the address it saw to the right of X-Forwarded-For, so only a position counted from
// the right is known to be written by a proxy the operator runs (HTTP_FORWARDED_COUNT of them).
// Everything further left is the caller's own writing and is never read. An address is never judged by
// whose network it is in: a person, or a program running at Cloudflare, can have a Cloudflare address,
// and stepping over it would take whatever they wrote before it. No Cf-* header is read either: anyone
// who reaches a server directly can send one.
//
// On Slatebox Cloud the in-cluster Cloudflare tunnel is one more hop: "<visitor>, <tunnel pod>".
// HTTP_FORWARDED_COUNT=2 says so; with 1 (the ingress alone) the one private hop is stepped over there,
// and only there (setClusterTunnel): elsewhere a private address is a person on the same network.
import { BlockList, isIP } from 'node:net'

// The cluster's own addresses: the ingress, a node, a pod, this machine. Where one is all that is known, it
// stands for every visitor behind that proxy, so the per-address allowances do not count it as one caller.
const PRIVATE_V4 = ['10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16', '127.0.0.0/8', '169.254.0.0/16', '100.64.0.0/10', '0.0.0.0/8']
const PRIVATE_V6 = ['::1/128', 'fc00::/7', 'fe80::/10', '::/128']
const privateRanges = new BlockList()
for (const range of PRIVATE_V4) { const [net, bits] = range.split('/'); privateRanges.addSubnet(net, Number(bits), 'ipv4') }
for (const range of PRIVATE_V6) { const [net, bits] = range.split('/'); privateRanges.addSubnet(net, Number(bits), 'ipv6') }

// "::ffff:1.2.3.4" is an IPv4 address; some proxies add the caller's port (1.2.3.4:5678, [2001:db8::1]:5678)
const plain = address => {
  const text = String(address || '').trim()
  const bare = /^\[([^\]]+)\](?::\d+)?$/.exec(text)?.[1] ?? /^(\d+\.\d+\.\d+\.\d+):\d+$/.exec(text)?.[1] ?? text
  return /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(bare)?.[1] ?? bare
}

/** Whether an address is a private, loopback or link-local one: the cluster's, or someone on the server's own network. */
export function isPrivateAddress(address) {
  const ip = plain(address).replace(/\/64$/, '')
  const family = isIP(ip)
  if (!family) return false
  return privateRanges.check(ip, family === 4 ? 'ipv4' : 'ipv6')
}

/** Whether an address may stand for many callers (a proxy's own, the cluster's): the daily allowances skip it. */
export const isProxyAddress = isPrivateAddress

let clusterTunnel = () => false
/** Says whether this server sits behind the in-cluster Cloudflare tunnel: check() → boolean (cloud-lock-meteor.js). */
export function setClusterTunnel(check) { clusterTunnel = check }

/**
 * forwardedFor: the X-Forwarded-For header; forwardedCount: HTTP_FORWARDED_COUNT; fallback: the
 * socket's address, for a request that came through fewer proxies than that (or none are configured).
 */
export function resolveClientAddress({ forwardedFor, forwardedCount = process.env.HTTP_FORWARDED_COUNT, fallback = null, tunnel = clusterTunnel() }) {
  const count = Number.parseInt(forwardedCount, 10) || 0
  if (count <= 0 || typeof forwardedFor !== 'string') return fallback
  const entries = forwardedFor.split(',').map(plain).filter(Boolean)
  // the entry our own outermost proxy wrote; anything further left came from outside
  const index = entries.length - count
  if (index < 0 || !isIP(entries[index])) return fallback
  // the tunnel's own pod: Cloudflare wrote the visitor just before it. One step, never more.
  if (tunnel && index > 0 && isPrivateAddress(entries[index]) && isIP(entries[index - 1])) return entries[index - 1]
  return entries[index]
}

/** The caller's address on an HTTP request (or a WebSocket upgrade), or null: for the activity log. */
export function requestAddress(req, options = {}) {
  return resolveClientAddress({ ...options, forwardedFor: req?.headers?.['x-forwarded-for'], fallback: plain(req?.socket?.remoteAddress) || null })
}

/** The caller's address on a Meteor connection, or null: set on it as it opens (metering/meteor.js). */
export function connectionAddress(connection, options = {}) {
  return resolveClientAddress({ ...options, forwardedFor: connection?.httpHeaders?.['x-forwarded-for'], fallback: connection?.clientAddress ?? null })
}

/** The key a per-address limit counts an HTTP request under (addressBucket), 'unknown' when there is no address. */
export const requestBucket = (req, options) => addressBucket(requestAddress(req, options)) || 'unknown'

/**
 * The address a per-address count is kept under: an IPv4 address as it is, an IPv6 address by its
 * /64 network (one household or machine is usually given a whole /64, so its addresses are one
 * caller). Null for no address.
 */
export function addressBucket(address) {
  const ip = plain(address)
  const family = isIP(ip)
  if (family === 4) return ip
  if (family !== 6) return ip || null
  const [head, tail = ''] = ip.toLowerCase().split('::')
  const left = head ? head.split(':') : []
  const right = tail ? tail.split(':') : []
  // An embedded IPv4 tail (::1.2.3.4) is two groups; the /64 is in the first four anyway.
  const groups = ip.includes('::') ? [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right] : left
  return groups.slice(0, 4).map((group) => (parseInt(group, 16) || 0).toString(16)).join(':') + '::/64'
}

/**
 * Makes Meteor's limiter (DDPRateLimiter) count an address as addressBucket keeps it: a rule that counts by
 * clientAddress then counts an IPv6 network once, not each of its addresses. ddp-server makes the input fresh
 * for each message and counts with the same object it looked the rules up with, so it is changed in place. A
 * private address stays as it is (limits.mjs names this machine's own), and the connection itself keeps the
 * whole address for the activity log.
 */
export function bucketDdpLimits(limiter) {
  const find = limiter.findAllMatchingRulesAsync
  limiter.findAllMatchingRulesAsync = (input) => {
    if (input?.clientAddress && !isPrivateAddress(input.clientAddress)) input.clientAddress = addressBucket(input.clientAddress)
    return find.call(limiter, input)
  }
}
