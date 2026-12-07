// The sources a published infographic cites, as its public page lists them (owner 2026-12-06: /infographics, public and
// copyable): what sets an infographic apart from a slide is that every number says where it came from. Read from the
// record's facts (model.mjs: each fact's source is url, document, slate, person, computed or none).
//   - url: its title (or its site) and the address, http(s) only;
//   - document and slate: the title the source line prints (a slate's link back was already dropped by snapshotSlate);
//   - person: left off the public page and its structured data (a person's name stays on the canvas, where its author
//     put it, and is not repeated into search results); computed and none cite nothing of their own.
// One entry per address or title, in the facts' order, at most MAX_SOURCES. Pure.

export const MAX_SOURCES = 20

const clip = (value, n) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, n)

/** An http(s) address as written, or null. */
export function webAddress(ref) {
  const text = String(ref ?? '').trim()
  if (!/^https?:\/\//i.test(text) || text.length > 500) return null
  try {
    const parsed = new URL(text)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.href : null
  } catch {
    return null
  }
}

/** record: slate.options.infographic (v2 provenance, or a v1 record). → [{ kind: 'url'|'document'|'slate', title, url? }] */
export function publicSources(record) {
  const content = record?.provenance?.content || record?.content
  const facts = Array.isArray(content?.facts) ? content.facts : []
  const out = []
  const seen = new Set()
  for (const fact of facts) {
    const source = fact?.source
    if (!source || typeof source !== 'object') continue
    let entry = null
    if (source.kind === 'url') {
      const url = webAddress(source.ref)
      if (!url) continue
      entry = { kind: 'url', title: clip(source.title, 160) || new URL(url).hostname.replace(/^www\./, ''), url }
    } else if (source.kind === 'document' || source.kind === 'slate') {
      const title = clip(source.title, 160)
      if (!title) continue
      entry = { kind: source.kind, title }
    }
    if (!entry) continue
    const key = (entry.url || entry.title).toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(entry)
    if (out.length >= MAX_SOURCES) break
  }
  return out
}
