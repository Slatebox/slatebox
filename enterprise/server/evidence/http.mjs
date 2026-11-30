// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// What every compliance-tool connector (./connectors) shares: the refusal it throws, a fetch that
// reaches only that vendor's hosts, multipart bodies built by hand (the guarded fetch sends bytes,
// not FormData), and a JSON reader with a size cap. Pure: no Meteor.
import { randomBytes } from 'node:crypto'

export class DestinationRefused extends Error {
  constructor(status, code, message, extra = {}) {
    super(message)
    this.status = status
    this.code = code
    Object.assign(this, extra)
  }
}

export const refuse = (status, code, message, extra) => {
  throw new DestinationRefused(status, code, message, extra)
}

/**
 * A fetch that reaches only these hosts, over https (a development fake's origin when listed).
 * hosts: hostnames, or a function of the hostname → bool.
 */
export function hostOnlyFetch(fetch, hosts, { devOrigins = [], name = 'that service' } = {}) {
  const allowed = typeof hosts === 'function' ? hosts : (hostname) => hosts.includes(hostname)
  return (input, init) => {
    let url
    try {
      url = new URL(String(input))
    } catch {
      refuse(400, 'blocked', `That is not an address of ${name}.`)
    }
    const ok = url.protocol === 'https:' && allowed(url.hostname)
    if (!ok && !devOrigins.includes(url.origin)) refuse(400, 'blocked', `That is not an address of ${name}.`)
    return fetch(url.href, init)
  }
}

const quote = (value) => String(value).replace(/["\r\n\\]/g, '_')

/**
 * multipart/form-data by hand. parts: [{ name, value }] (text), [{ name, json }] (a JSON part with
 * its own content type), [{ name, file: { fileName, mimeType, bytes } }].
 */
export function multipart(parts, boundary = `----slatebox${randomBytes(12).toString('hex')}`) {
  const chunks = []
  for (const part of parts) {
    if (!part || !part.name) continue
    if (part.file) {
      chunks.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${quote(part.name)}"; filename="${quote(part.file.fileName)}"\r\nContent-Type: ${part.file.mimeType}\r\n\r\n`))
      chunks.push(Buffer.from(part.file.bytes))
      chunks.push(Buffer.from('\r\n'))
    } else if (part.json !== undefined) {
      chunks.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${quote(part.name)}"\r\nContent-Type: application/json\r\n\r\n${JSON.stringify(part.json)}\r\n`))
    } else {
      if (part.value === undefined || part.value === null || part.value === '') continue
      chunks.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${quote(part.name)}"\r\n\r\n${String(part.value).replace(/\r?\n/g, ' ')}\r\n`))
    }
  }
  chunks.push(Buffer.from(`--${boundary}--\r\n`))
  return { body: Buffer.concat(chunks), contentType: `multipart/form-data; boundary=${boundary}` }
}

/** A JSON answer, or null when it is empty, too large or not JSON. */
export async function readJson(response, max = 2 * 1024 * 1024) {
  const text = await response.text().catch(() => '')
  if (!text || text.length > max) return null
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

/** One line of a vendor's own words (a 400's reason), never more than 160 characters. */
export function vendorWords(json) {
  const raw = [json?.error?.message, json?.error, json?.message, json?.details?.reason, json?.errors?.[0]?.message].find((v) => typeof v === 'string' && v.trim())
  if (!raw) return ''
  // eslint-disable-next-line no-control-regex -- control characters are what this removes
  const line = raw.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim()
  return line.length > 160 ? `${line.slice(0, 159)}…` : line
}

/** A pasted id or link: the last path segment that matches pattern (or the text itself). */
export function idFrom(raw, pattern, { hosts = null, after = null } = {}) {
  const text = typeof raw === 'string' ? raw.trim() : ''
  if (!text || text.length > 500) return null
  if (pattern.test(text)) return text
  let url
  try {
    url = new URL(text)
  } catch {
    return null
  }
  if (url.protocol !== 'https:') return null
  if (hosts && !hosts.some((h) => url.hostname === h || url.hostname.endsWith(`.${h}`))) return null
  const parts = url.pathname.split('/').filter(Boolean).map((p) => {
    try {
      return decodeURIComponent(p)
    } catch {
      return p
    }
  })
  if (after) {
    const at = parts.indexOf(after)
    const id = at >= 0 ? parts[at + 1] : null
    return id && pattern.test(id) ? id : null
  }
  for (let i = parts.length - 1; i >= 0; i--) if (pattern.test(parts[i])) return parts[i]
  const fromQuery = [...url.searchParams.values()].find((v) => pattern.test(v))
  return fromQuery || null
}

export const UUID = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/

/** A date as yyyy-mm-dd (UTC). */
export const isoDay = (at) => new Date(at).toISOString().slice(0, 10)
