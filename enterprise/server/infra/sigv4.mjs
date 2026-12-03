// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// AWS Signature Version 4, with node:crypto alone (no AWS SDK). Checked against AWS's published
// SigV4 test suite (scripts/infra-aws.test.mjs). Pure: the caller gives the time and credentials.
//
// Paths are given decoded ('/clusters/my cluster'); each segment is percent-encoded once, the same
// way in the signed request and in the address sent, so they always agree. Query values likewise.
// Secrets (the secret key, the session token's value) never appear in anything returned except the
// signed headers the request itself needs.
import { createHash, createHmac } from 'node:crypto'

const sha256 = (data) => createHash('sha256').update(data).digest('hex')
const hmac = (key, data) => createHmac('sha256', key).update(data).digest()

/** RFC 3986 encoding, as SigV4 asks: everything but A-Z a-z 0-9 - _ . ~ */
export const encodeRfc3986 = (value) =>
  encodeURIComponent(String(value)).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase())

export const canonicalPath = (path = '/') => {
  const segments = String(path || '/').split('/')
  const out = segments.map((segment) => encodeRfc3986(segment)).join('/')
  return out.startsWith('/') ? out : '/' + out
}

/** query: an object or a list of [key, value] pairs. Sorted by encoded key, then encoded value. */
export const canonicalQuery = (query = []) => {
  const pairs = Array.isArray(query) ? query : Object.entries(query)
  return pairs
    .filter(([, value]) => value !== undefined && value !== null)
    .map(([key, value]) => [encodeRfc3986(key), encodeRfc3986(value)])
    .sort(([ak, av], [bk, bv]) => (ak < bk ? -1 : ak > bk ? 1 : av < bv ? -1 : av > bv ? 1 : 0))
    .map(([key, value]) => `${key}=${value}`)
    .join('&')
}

export const signingKey = (secret, day, region, service) =>
  hmac(hmac(hmac(hmac('AWS4' + secret, day), region), service), 'aws4_request')

/** 2015-08-30T12:36:00.000Z -> 20150830T123600Z */
export const amzDateOf = (ms) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')

/**
 * Signs one request.
 *   { method, host, path, query, headers, body, region, service, credentials: { accessKeyId,
 *     secretAccessKey, sessionToken? }, amzDate: 'YYYYMMDDTHHMMSSZ' }
 * -> { url, headers, canonicalRequest, stringToSign, signature }
 */
export function signRequest({ method = 'GET', host, path = '/', query = [], headers = {}, body = '', region, service, credentials, amzDate }) {
  if (!credentials?.accessKeyId || !credentials?.secretAccessKey) throw new Error('No AWS credentials to sign with.')
  if (!/^\d{8}T\d{6}Z$/.test(amzDate || '')) throw new Error('amzDate must be YYYYMMDDTHHMMSSZ.')
  const day = amzDate.slice(0, 8)
  const payloadHash = sha256(body ?? '')
  const all = { ...headers, host, 'x-amz-date': amzDate }
  if (credentials.sessionToken) all['x-amz-security-token'] = credentials.sessionToken
  if (service === 's3') all['x-amz-content-sha256'] = payloadHash
  const lowered = {}
  for (const [name, value] of Object.entries(all)) {
    const key = name.toLowerCase()
    const text = String(value).trim().replace(/\s+/g, ' ')
    lowered[key] = key in lowered ? `${lowered[key]},${text}` : text
  }
  const names = Object.keys(lowered).sort()
  const signedHeaders = names.join(';')
  const cPath = canonicalPath(path)
  const cQuery = canonicalQuery(query)
  const canonicalRequest = [method.toUpperCase(), cPath, cQuery, names.map((n) => `${n}:${lowered[n]}\n`).join(''), signedHeaders, payloadHash].join('\n')
  const scope = `${day}/${region}/${service}/aws4_request`
  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256(canonicalRequest)].join('\n')
  const signature = createHmac('sha256', signingKey(credentials.secretAccessKey, day, region, service)).update(stringToSign).digest('hex')
  const out = { ...lowered, authorization: `AWS4-HMAC-SHA256 Credential=${credentials.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}` }
  delete out.host
  return { url: `https://${host}${cPath}${cQuery ? '?' + cQuery : ''}`, headers: out, canonicalRequest, stringToSign, signature }
}
