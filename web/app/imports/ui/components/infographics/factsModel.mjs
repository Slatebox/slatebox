// The Facts and sources panel's model (infographics-as-native-slates spec §2.8): which slates offer the panel, the rows
// it lists from infographics.facts.get, what it flags, the one edit a changed number or source makes
// (infographics.facts.update), and its words. An infographic is an ordinary slate: the panel is a view over the facts
// its notes carry (the note key cite), never a listener. Editing a number here is one normal edit (the note's text and
// its cite); nothing is laid out again unless the person asks for a re-layout, which is a suggestion they keep or
// discard. Pure and light (the canvas reads slateCarriesFacts on every load), so node tests read it.

/** The note key a note's facts are kept under (infographics/contract.mjs CITE_KEY; the engine reads it back as sbCite too). */
const CITE_KEYS = ['cite', 'sbCite']
/** The slate key of an infographic's provenance (contract.mjs SLATE_KEY). */
const PROVENANCE_KEY = 'infographic'

export const FACTS_WORDS = Object.freeze({
  open: 'Facts and sources',
  heading: 'Facts and sources',
  note: 'Every number on this slate and where it comes from. Change one here or on the slate: it is one ordinary edit, and nothing else moves.',
  unsourced: 'No source',
  changed: 'Changed, source not confirmed',
  edit: 'Edit',
  save: 'Save',
  cancel: 'Cancel',
  number: 'Number',
  sourceUrl: 'Source address',
  sourceTitle: 'Source title',
  relayout: 'Re-lay out from facts',
  relayoutNote: 'The agent lays the page out again from these facts as a suggestion you keep or discard. Your slate stays as it is until you keep it.',
  relayoutDone: 'Suggested. Keep or discard it on the slate.',
  relayoutFailed: 'The agent could not suggest a new layout just now. Try again in a moment.',
  empty: 'No facts on this slate yet.',
  close: 'Close',
  badUrl: 'A source address starts with http:// or https://.',
})

const citeOf = (node) => {
  const o = node?.options || node || {}
  const key = CITE_KEYS.find((k) => o[k] && Array.isArray(o[k].facts) && o[k].facts.length)
  return key ? o[key] : null
}

/**
 * Whether a slate offers Facts and sources: any of its notes carries facts (cite), or it holds an infographic's
 * provenance (whose facts the server gathers from the notes' parts until every note carries its cite).
 * `slate` is a slate document ({ options, nodes: [{ options }] }) or the live engine (nodes.allNodes).
 */
export function slateCarriesFacts(slate) {
  if (!slate) return false
  if (slate.options?.[PROVENANCE_KEY]) return true
  const nodes = Array.isArray(slate.nodes) ? slate.nodes : slate.nodes?.allNodes || []
  return nodes.some((node) => Boolean(citeOf(node)))
}


function safeHost(href) {
  try { return new URL(href).hostname.replace(/^www\./, '') } catch { return href }
}

/** A fact's source as the panel shows it: { title, href? } (http(s) addresses only), or null when it has none. */
export function sourceView(source) {
  if (!source || typeof source !== 'object') return null
  const ref = String(source.ref ?? '').trim()
  const href = /^https?:\/\//i.test(ref) ? ref : null
  const title = String(source.title ?? '').trim() || (href ? safeHost(href) : ref)
  return title || href ? { title: title || href, ...(href && { href }) } : null
}

/**
 * The panel's rows from infographics.facts.get ({ facts: [{ id, text, display, status, source, noteIds }] }):
 * { id, display, text, source: { title, href? } | null, status, flagged, flag, notes } in the order given. A number
 * with no source, or one changed since its source was given and not confirmed, is flagged.
 */
export function factRowsOf(answer) {
  const facts = Array.isArray(answer?.facts) ? answer.facts : []
  return facts.filter((fact) => fact?.id).map((fact) => {
    const source = sourceView(fact.source)
    const known = ['sourced', 'unsourced', 'changed'].includes(fact.status)
    const status = known ? fact.status : ['unsourced', 'sourced'][Number(Boolean(source))]
    const flags = { changed: FACTS_WORDS.changed, unsourced: FACTS_WORDS.unsourced, sourced: source ? null : FACTS_WORDS.unsourced }
    const flag = flags[status]
    return {
      id: String(fact.id), display: String(fact.display ?? ''), text: String(fact.text ?? ''), source, status,
      flagged: Boolean(flag), flag, notes: Array.isArray(fact.noteIds) ? fact.noteIds.length : 0,
    }
  })
}

/** "3 facts, 1 without a source": the panel's count line. */
export function countLine(rows) {
  const n = rows.length
  const flagged = rows.filter((row) => row.flagged).length
  return `${n} ${n === 1 ? 'fact' : 'facts'}${flagged ? `, ${flagged} without a confirmed source` : ', every one with its source'}`
}

/**
 * The one edit a row's changes make (infographics.facts.update's input), or null when nothing changed.
 * `draft`: { display?, sourceUrl?, sourceTitle? } as typed. A new address (or title) is a new source (kind url, or doc
 * for words alone); clearing both says nothing about the source.
 */
export function updateInput({ shareId, row, draft, expectedRevision }) {
  if (!shareId || !row) return null
  const input = { shareId, factId: row.id }
  const display = typeof draft?.display === 'string' ? draft.display.trim() : null
  if (display !== null && display && display !== row.display) input.display = display.slice(0, 80)
  const url = String(draft?.sourceUrl ?? '').trim()
  const title = String(draft?.sourceTitle ?? '').trim()
  const was = row.source || {}
  if ((url && url !== (was.href || '')) || (title && title !== (was.title || ''))) {
    if (url && !/^https?:\/\//i.test(url)) return { error: FACTS_WORDS.badUrl }
    input.source = url ? { kind: 'url', ref: url.slice(0, 500), ...(title && { title: title.slice(0, 160) }) } : { kind: 'doc', title: title.slice(0, 160) }
  }
  if (!('display' in input) && !('source' in input)) return null
  if (Number.isInteger(expectedRevision)) input.expectedRevision = expectedRevision
  return input
}

/** What a refusal from the facts actions says, in words a person can act on. */
export function factsErrorText(error) {
  const code = error?.error ?? error?.code
  if (code === 'slate_changed') return 'The slate changed while you were editing. Your fact was read again: try once more.'
  if (code === 'forbidden') return 'You can view this slate but not change its facts.'
  if (code === 'not_found') return 'This fact is no longer on the slate.'
  return error?.reason || error?.message || 'That didn’t work. Try again in a moment.'
}

/**
 * Whether a note is an infographic's page: its backdrop (role backdrop, or role background with part slot backdrop
 * until the engine knows the backdrop role) or one of its glows. options: the note's stored options.
 */
export function isPageNote(options) {
  const part = options?.sbPart
  if (options?.sbRole === 'backdrop') return true
  return Boolean(part && part.section === 'page' && (part.slot === 'backdrop' || part.slot === 'glow'))
}

/**
 * What the canvas takes away from an infographic's page (events.nodeCapabilities) while it is not selected: moving it.
 * A drag that starts on empty paper then pans or box-selects as on the canvas, instead of pulling the whole page out
 * from under its sections. Selected (a click on it), it moves, resizes, restyles and deletes like any note: nothing
 * is locked. → { canMove: false } or null.
 */
export function pageNoteHold(node) {
  if (!isPageNote(node?.options)) return null
  const selected = node?.slate?.getSelectedNodes?.() || []
  return selected.includes(node) ? null : { canMove: false }
}
