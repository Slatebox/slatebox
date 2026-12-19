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
//
// Self-hosted servers: an HTTP request is read by position alone, as it always was. A Meteor connection keeps the
// steps it always took (connectionAddress), because a server behind Cloudflare and its own proxy often has
// HTTP_FORWARDED_COUNT=1: without them an update would count all of its visitors as one Cloudflare address.
import { BlockList, isIP } from 'node:net'

// The cluster's own addresses: the ingress, a node, a pod, this machine. Where one is all that is known, it
// stands for every visitor behind that proxy, so the per-address allowances do not count it as one caller.
const PRIVATE_V4 = ['10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16', '127.0.0.0/8', '169.254.0.0/16', '100.64.0.0/10', '0.0.0.0/8']
const PRIVATE_V6 = ['::1/128', 'fc00::/7', 'fe80::/10', '::/128']
const privateRanges = new BlockList()
for (const range of PRIVATE_V4) { const [net, bits] = range.split('/'); privateRanges.addSubnet(net, Number(bits), 'ipv4') }
for (const range of PRIVATE_V6) { const [net, bits] = range.split('/'); privateRanges.addSubnet(net, Number(bits), 'ipv6') }

// Cloudflare's own servers, which connect to a site it proxies: https://www.cloudflare.com/ips/ (read 2026-11-20).
// Read on self-hosted servers only, where one may be all that is known of everyone behind it. Never on Slatebox Cloud:
// there the position is exact, and a program running at Cloudflare has an address in these ranges too.
const CLOUDFLARE_V4 = ['173.245.48.0/20', '103.21.244.0/22', '103.22.200.0/22', '103.31.4.0/22', '141.101.64.0/18', '108.162.192.0/18',
  '190.93.240.0/20', '188.114.96.0/20', '197.234.240.0/22', '198.41.128.0/17', '162.158.0.0/15', '104.16.0.0/13', '104.24.0.0/14',
  '172.64.0.0/13', '131.0.72.0/22']
const CLOUDFLARE_V6 = ['2400:cb00::/32', '2606:4700::/32', '2803:f800::/32', '2405:b500::/32', '2405:8100::/32', '2a06:98c0::/29', '2c0f:f248::/32']
const cloudflareRanges = new BlockList()
for (const range of CLOUDFLARE_V4) { const [net, bits] = range.split('/'); cloudflareRanges.addSubnet(net, Number(bits), 'ipv4') }
for (const range of CLOUDFLARE_V6) { const [net, bits] = range.split('/'); cloudflareRanges.addSubnet(net, Number(bits), 'ipv6') }

// "::ffff:1.2.3.4" is an IPv4 address; some proxies add the caller's port (1.2.3.4:5678, [2001:db8::1]:5678)
const plain = address => {
  const text = String(address || '').trim()
  const bare = /^\[([^\]]+)\](?::\d+)?$/.exec(text)?.[1] ?? /^(\d+\.\d+\.\d+\.\d+):\d+$/.exec(text)?.[1] ?? text
  return /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(bare)?.[1] ?? bare
}

const within = (ranges, address) => {
  const ip = plain(address).replace(/\/64$/, '')
  const family = isIP(ip)
  return family ? ranges.check(ip, family === 4 ? 'ipv4' : 'ipv6') : false
}

/** Whether an address is a private, loopback or link-local one: the cluster's, or someone on the server's own network. */
export const isPrivateAddress = (address) => within(privateRanges, address)
const isCloudflareAddress = (address) => within(cloudflareRanges, address)

/**
 * Whether an address may stand for many callers: the cluster's own, and on a self-hosted server one of Cloudflare's
 * (in front of the install, with no word of who came through it). The per-address allowances skip it.
 */
export const isProxyAddress = (address) => isPrivateAddress(address) || (!clusterTunnel() && isCloudflareAddress(address))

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

/**
 * The caller's address on a Meteor connection, or null: set on it as it opens (metering/meteor.js). On a self-hosted
 * server a proxy's address with someone before it is stepped over: private hops, then one of Cloudflare's, never two
 * (past the second is what a program at Cloudflare wrote). A count that reaches past this machine's own proxy alone
 * (the one-container image with its tunnel) is exact, and nothing is stepped over.
 */
export function connectionAddress(connection, options = {}) {
  const forwardedFor = connection?.httpHeaders?.['x-forwarded-for']
  const { forwardedCount = process.env.HTTP_FORWARDED_COUNT, tunnel = clusterTunnel() } = options
  const exact = resolveClientAddress({ forwardedFor, forwardedCount, tunnel, fallback: connection?.clientAddress ?? null })
  const count = Number.parseInt(forwardedCount, 10) || 0
  if (tunnel || count <= 0 || typeof forwardedFor !== 'string') return exact
  const entries = forwardedFor.split(',').map(plain).filter(Boolean)
  let index = entries.length - count
  if (index <= 0 || !isIP(entries[index])) return exact
  const ours = entries.slice(index + 1)
  if (ours.length && ours.every((entry) => entry === '127.0.0.1' || entry === '::1')) return exact
  while (index > 0 && isPrivateAddress(entries[index]) && isIP(entries[index - 1])) index -= 1
  if (index > 0 && isCloudflareAddress(entries[index]) && isIP(entries[index - 1])) index -= 1
  return entries[index]
}

/** The key a per-address limit counts an HTTP request under (addressBucket), 'unknown' when there is no address. */
export const requestBucket = (req, options) => addressBucket(requestAddress(req, options)) || 'unknown'

/**
 * The address a per-address count is kept under: an IPv4 address as it is, an IPv6 address by its
 * /64 network (one household or machine is usually given a whole /64, so its addresses are one
 * caller). Null for no address. A private IPv6 address stays whole, since a /64 there is a whole office's network,
 * and so does a proxy's (isProxyAddress).
 */
export function addressBucket(address) {
  const ip = plain(address)
  const family = isIP(ip)
  if (family === 4) return ip
  if (family !== 6 || isProxyAddress(ip)) return ip || null
  const [head, tail = ''] = ip.toLowerCase().split('::')
  const left = head ? head.split(':') : []
  const right = tail ? tail.split(':') : []
  // An embedded IPv4 tail (::1.2.3.4) is two groups; the /64 is in the first four anyway.
  const groups = ip.includes('::') ? [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right] : left
  return groups.slice(0, 4).map((group) => (parseInt(group, 16) || 0).toString(16)).join(':') + '::/64'
}

/**
 * One visitor's bucket, or null when all that is known is a proxy's address, which stands for everyone behind it (a map of
 * a repository, server/repo-map: only the limits for everyone hold those). A server that counts no proxies has none in
 * front, so a private address there is a person on its own network.
 */
export const visitorBucket = (address) => ((Number.parseInt(process.env.HTTP_FORWARDED_COUNT, 10) || 0) > 0 && isProxyAddress(address) ? null : addressBucket(address))

/**
 * The wider network of an IPv6 bucket, its /48 (what one customer of a provider may be given, 65,536 networks of
 * their own), or null for any other: a limit that only counted by /64 would start again in each of them.
 */
export const widerBucket = (bucket) => {
  const groups = /^([0-9a-f]{1,4}:[0-9a-f]{1,4}:[0-9a-f]{1,4}):[0-9a-f]{1,4}::\/64$/i.exec(String(bucket || ''))
  return groups ? `${groups[1].toLowerCase()}::/48` : null
}

/**
 * Makes Meteor's limiter (DDPRateLimiter) count an address as addressBucket keeps it: a rule that counts by
 * clientAddress then counts an IPv6 network once, not each of its addresses. ddp-server makes the input fresh
 * for each message and counts with the same object it looked the rules up with, so it is changed in place. A
 * private address stays as it is (addressBucket; limits.mjs names this machine's own), and the connection itself keeps the
 * whole address for the activity log.
 */
export function bucketDdpLimits(limiter) {
  const find = limiter.findAllMatchingRulesAsync
  limiter.findAllMatchingRulesAsync = (input) => {
    if (input?.clientAddress) input.clientAddress = addressBucket(input.clientAddress)
    return find.call(limiter, input)
  }
}
