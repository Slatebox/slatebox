// A library item as the slate it is (infographics-as-native-slates spec §2.2, §2.3): which items the page shows live on
// the canvas (read-only, pannable and zoomable) instead of a picture, the item's own canvas address (/library/<slug>/slate),
// its sources, where Open a copy goes, and the words around them. An infographic is an ordinary slate: its "infographic"
// is a format and a tag (search still finds it by that word), never a kind of its own. Pure, so node tests read it.
import { publicSources, webAddress } from '../../../api/common/infographics/public-sources.mjs'

/** The kinds the item page and the full view draw live: every kind whose content is a slate. */
export const LIVE_SLATE_KINDS = Object.freeze(['slate', 'presentation', 'infographic'])
export const showsLiveSlate = (item) => LIVE_SLATE_KINDS.includes(item?.kind)

/** An infographic slate: the format (I2), the tag, or an item published before infographics were slates. */
export const isInfographicSlate = (item) => Boolean(item) && (item.format === 'infographic' || item.kind === 'infographic' ||
  (Array.isArray(item.tags) && item.tags.includes('infographic')))

/** The chip beside the kind on a card and the item page: "Infographic slate", or null. */
export const formatChip = (item) => (isInfographicSlate(item) ? 'Infographic slate' : null)

/** What the kind reads as: an infographic is a slate. */
export const kindNameOf = (item, names = {}) => (item?.kind === 'infographic' ? (names.slate || 'Slate') : (names[item?.kind] || ''))

/** The item's own canvas address: the whole slate, full window, read-only. Nothing is made to show it. */
export const fullViewPath = (item) => `/library/${encodeURIComponent(item?.slug || item?.id || '')}/slate`
/** Back from the full view: the item's page. */
export const itemPagePath = (slugOrId) => `/library/${encodeURIComponent(slugOrId || '')}`

/**
 * The item's sources, for the list under it: the content's own list (I2: [{ title, url }]), else the facts of an older
 * infographic's record (v1 options.infographic, or v2 provenance.content). → [{ title, url? }], http(s) addresses only.
 */
export function itemSources(content) {
  if (Array.isArray(content?.sources)) {
    const seen = new Set()
    return content.sources
      .map((source) => ({ title: String(source?.title ?? '').trim(), url: webAddress(source?.url) }))
      .filter((source) => (source.title || source.url) && !seen.has(source.url || source.title) && seen.add(source.url || source.title))
      .map((source) => ({ title: source.title || new URL(source.url).hostname.replace(/^www\./, ''), ...(source.url && { url: source.url }) }))
  }
  const record = content?.slate?.options?.infographic
  if (!record) return []
  const facts = record.v === 2 ? { content: record.provenance?.content } : record
  return publicSources(facts).map(({ title, url }) => ({ title, ...(url && { url }) }))
}

/**
 * Where Open a copy goes once library.fork answers: the copy's own address (I3: { shareId, url, title }), a course's
 * project, or /canvas/<shareId> from an older server. `team` opens the copy with Share at its team step.
 */
export function copyDestination(made, { team = false } = {}) {
  if (made?.projectId) return `/projects/${made.projectId}`
  const url = typeof made?.url === 'string' && /^\/canvas\/[A-Za-z0-9_-]+$/.test(made.url) ? made.url : made?.shareId ? `/canvas/${made.shareId}` : null
  if (!url) return null
  return team ? `${url}?share=team` : url
}

/** The line under Open a copy. */
export const COPY_NOTES = Object.freeze({
  infographic: 'Your copy is a slate: everything on it moves and changes like any slate, and every number keeps its source. It is private to you until you share it.',
  slate: 'Your copy is a slate of your own: everything on it moves and changes. It is private to you until you share it.',
})
export const copyNoteFor = (item) => (isInfographicSlate(item) ? COPY_NOTES.infographic : COPY_NOTES.slate)

/** The live slate's words, for a screen reader and the page. */
export const LIVE_SLATE_WORDS = Object.freeze({
  label: 'The slate',
  readOnly: 'Read-only here: drag to move around, scroll or pinch to zoom. Open a copy to change it.',
  openFull: 'Open full view',
  back: 'Back to the item',
  failed: 'The slate could not be drawn.',
  drawing: 'Drawing the slate…',
})

/**
 * The slate document the read-only viewer loads for an item's content: the content's slate, under a made-up id (never a
 * real slate's), its notes unchanged. The infographic record is provenance only (I1): the viewer never reads it.
 */
export function viewerSlate(content, { key = 'item', title = '' } = {}) {
  if (!content?.slate || content.kind === 'component' || content.kind === 'integration') return null
  const slate = structuredClone(content.slate)
  const options = slate.options || {}
  return {
    ...slate,
    shareId: 'library_view_' + String(key).replace(/[^A-Za-z0-9_]/g, '').slice(0, 40),
    options: { ...options, name: options.name || title, containerStyle: { backgroundColor: '#ffffff', ...(options.containerStyle || {}) } },
    nodes: Array.isArray(slate.nodes) ? slate.nodes : [],
  }
}

/**
 * /infographics: the library searched for the word (an infographic slate carries it as its tag and format, I2), keeping a
 * topic or sort from the address; a search of the person's own (?q=okr) is kept as theirs. No kind: infographics are slates.
 */
export function infographicsLibraryPath(search = '') {
  const params = new URLSearchParams(search)
  params.delete('kind')
  if (!params.get('q')?.trim()) params.set('q', 'infographic')
  return `/library?${params.toString()}`
}
