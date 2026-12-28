// The sources an infographic's facts come from (docs/infographics-contract.md §5.2): the person's own words, text
// they pasted, pages at the addresses they gave (read through the SSRF-safe reader only, deps.readUrl), the notes
// they selected, or a whole slate. Each becomes { id, kind, ref?, title, text }, capped, with an id the fact sheet
// cites (s1, s2 ...), so the agent can only cite what it was given. Pure apart from deps.readUrl.
import { FACT_LIMITS } from './facts.mjs'

export const SOURCE_INPUT_LIMITS = Object.freeze({ urls: 3, notes: 200, noteChars: 600, textChars: 40000 })

const tidy = (text) => String(text ?? '').replace(/[\u0000-\u0008\u000b-\u001f]/g, '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim()
const hostOf = (url) => {
  try {
    return new URL(url).host.replace(/^www\./, '')
  } catch {
    return 'a web page'
  }
}

/**
 * input: { brief?, text?, textTitle?, urls?, groundUrls?, notes?: [{ id, text }], slate?: { shareId, name, nodes } }
 * (groundUrls: slatebox.com compare pages for the products the brief names, compare.mjs compareUrlsFor)
 * deps:  { readUrl(url, { ours }) → { title?, text } }  ours: one of the compare pages, not an address somebody gave (throws or rejects when the page cannot be read)
 * → { sources, warnings }  sources in the order given, the person's words first.
 */
export async function gatherSources(input, deps = {}) {
  const sources = []
  const warnings = []
  let room = FACT_LIMITS.totalChars
  const add = (row) => {
    if (sources.length >= FACT_LIMITS.sources) { warnings.push(`Only the first ${FACT_LIMITS.sources} sources are read.`); return }
    const text = tidy(row.text).slice(0, Math.min(FACT_LIMITS.sourceChars, room))
    if (!text) return
    room -= text.length
    sources.push({ id: `s${sources.length + 1}`, kind: row.kind, ...(row.ref && { ref: row.ref }), title: tidy(row.title).slice(0, 200) || 'Source', text })
  }
  if (input.brief) add({ kind: 'person', ref: 'the person who asked', title: 'Your words', text: String(input.brief).slice(0, FACT_LIMITS.briefChars) })
  if (input.text) add({ kind: 'document', title: input.textTitle || 'Pasted text', text: String(input.text).slice(0, SOURCE_INPUT_LIMITS.textChars) })
  for (const url of (input.urls || []).slice(0, SOURCE_INPUT_LIMITS.urls)) {
    if (!deps.readUrl) { warnings.push('Reading web pages is not available on this server.'); break }
    try {
      const page = await deps.readUrl(url)
      if (!tidy(page?.text)) { warnings.push(`${hostOf(url)} has no text to read.`); continue }
      add({ kind: 'url', ref: url, title: page.title || hostOf(url), text: page.text })
    } catch (error) {
      warnings.push(`${hostOf(url)} could not be read${error?.message ? `: ${String(error.message).slice(0, 120)}` : ''}.`)
    }
  }
  // slatebox.com's own compare pages, for a brief that names Slatebox or a product it compares itself with (compare.mjs):
  // the facts about those products come from what those pages say, never from what the agent assumes
  for (const url of (input.groundUrls || []).slice(0, 3)) {
    if (!deps.readUrl) break
    try {
      const page = await deps.readUrl(url, { ours: true })
      if (tidy(page?.text)) add({ kind: 'url', ref: url, title: page.title || `Slatebox compared: ${hostOf(url)}`, text: page.text })
    } catch {
      // a compare page that cannot be read leaves the brief as it was: nothing is said about it to the person
    }
  }
  const noteLines = (notes) => notes.slice(0, SOURCE_INPUT_LIMITS.notes).map((n) => tidy(n?.text).slice(0, SOURCE_INPUT_LIMITS.noteChars)).filter(Boolean).join('\n')
  if (input.notes?.length) add({ kind: 'slate', ref: input.slate?.shareId, title: input.slate?.name ? `Selected notes on ${input.slate.name}` : 'Selected notes', text: noteLines(input.notes) })
  else if (input.slate?.nodes?.length) add({ kind: 'slate', ref: input.slate.shareId, title: input.slate.name || 'This slate', text: noteLines(input.slate.nodes.map((n) => ({ text: n?.options?.text ?? n?.text }))) })
  return { sources, warnings }
}

/** The sources as the person reads them back (no text): what the agent used. */
export const sourceList = (sources) => sources.map(({ id, kind, ref, title }) => ({ id, kind, ...(ref && { ref }), title }))
