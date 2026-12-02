// The websites a person names in a start talk ("explanation for k12.io", "https://acme.com/about"):
// pure reading, shared by the server's site reader (server/common/site-reader.mjs), which decides what
// is read, and the start talk panel, which only says "Reading k12.io…" while the server reads it.
// Only the person's own words are read for sites: a chip they tap is their own message; the agent's
// words and anything the page sends as site text are never trusted.

/** The most sites one talk reads. */
export const HOSTS_PER_TALK = 2

// Endings that name a file or a version, never a website ("app.js", "notes.md", "v1.2").
const FILE_ENDINGS = new Set([
  'js', 'mjs', 'cjs', 'ts', 'tsx', 'jsx', 'md', 'json', 'yml', 'yaml', 'txt', 'png', 'jpg', 'jpeg', 'gif', 'svg', 'webp',
  'pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'csv', 'html', 'htm', 'css', 'scss', 'py', 'rb', 'go', 'rs', 'java',
  'sh', 'zip', 'tar', 'gz', 'exe', 'dmg', 'log', 'lock', 'toml', 'xml', 'mp3', 'mp4', 'mov', 'wav', 'ini', 'cfg', 'env',
])
const INTERNAL = /(?:^|\.)(?:localhost|local|internal|lan|home|corp|test|example|invalid)$/i
// A label: letters, digits and hyphens, not starting or ending with a hyphen.
const LABEL = '[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?'
const HOST = new RegExp(`(?:${LABEL}\\.)+[a-z]{2,24}`, 'i')
// An https link, or a bare name with a dot, standing alone (not part of an email address or a path).
const CANDIDATE = new RegExp(`(?:\\bhttps?://(${HOST.source})(?::\\d+)?(?:[/?#][^\\s]*)?)|(?:(?<![@\\w./-])(${HOST.source})(?![\\w@-]|\\.[a-z0-9]))`, 'gi')

/** A host as it is read: lowercase, without "www.", or null when it is not a public website name. */
export function publicHost(name) {
  const host = String(name || '').toLowerCase().replace(/\.$/, '').replace(/^www\./, '')
  if (!host || host.length > 253 || !HOST.test(host) || HOST.exec(host)[0] !== host) return null
  const labels = host.split('.')
  const end = labels.at(-1)
  if (!/^[a-z]{2,24}$/.test(end) || FILE_ENDINGS.has(end)) return null
  if (INTERNAL.test(host)) return null
  // a version ("v1.2") or a number with a dot is not a site
  if (labels.every((label) => /^v?\d+$/.test(label))) return null
  return host
}

/** The websites named in one message, in order, each once. An http (not https) link is never read. */
export function siteHostsFromText(text) {
  const words = String(text || '').slice(0, 4000)
  const out = []
  for (const match of words.matchAll(CANDIDATE)) {
    const [whole, linked, bare] = match
    if (/^http:/i.test(whole)) continue
    const host = publicHost(linked || bare)
    if (host && !out.includes(host)) out.push(host)
  }
  return out
}

/**
 * The websites a talk may read: from the person's own turns only (never the agent's), in the order they
 * named them, at most HOSTS_PER_TALK. `turns`: [{ role, content }] or plain strings (their words).
 */
export function siteHostsFromTurns(turns, max = HOSTS_PER_TALK) {
  const out = []
  for (const turn of Array.isArray(turns) ? turns : []) {
    const words = typeof turn === 'string' ? turn : turn?.role === 'user' ? turn.content : null
    if (typeof words !== 'string') continue
    for (const host of siteHostsFromText(words)) {
      if (!out.includes(host)) out.push(host)
      if (out.length >= max) return out
    }
  }
  return out
}
