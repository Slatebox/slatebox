// A library item as the slate it is (infographics-as-native-slates spec §2.2, §2.3): which items the page shows live on
// the canvas (read-only, pannable and zoomable) instead of a picture, the item's own canvas address (/library/<slug>/slate),
// its sources, where Open a copy goes, and the words around them. An infographic is an ordinary slate: its "infographic"
// is a format and a tag (search still finds it by that word), never a kind of its own. Pure, so node tests read it.
import { publicSources, webAddress } from '../../../api/common/infographics/public-sources.mjs'
import { FORMAT_LABELS, formatOf, isDesign } from '../../../api/common/library-model.mjs'

/** The kinds the item page and the full view draw live: every kind whose content is a slate. */
export const LIVE_SLATE_KINDS = Object.freeze(['slate', 'presentation', 'infographic'])
export const showsLiveSlate = (item) => LIVE_SLATE_KINDS.includes(item?.kind)

/** An infographic slate: the format (I2), or an item published before infographics were slates (kind infographic). */
export const isInfographicSlate = (item) => Boolean(item) && (formatOf(item) === 'infographic' || item.kind === 'infographic')

/** The chip beside the kind on a card and the item page: "Infographic slate", or null. */
export const formatChip = (item) => (isInfographicSlate(item) ? FORMAT_LABELS.infographic : null)

/** What the kind reads as: an infographic is a slate, and a slate under Make & print is a design. */
export const kindNameOf = (item, names = {}) => (isDesign(item) ? 'Design' : item?.kind === 'infographic' ? (names.slate || 'Slate') : (names[item?.kind] || ''))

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

/** The in-app path of a copy's address (I3 url: '<origin>/canvas/<shareId>', or the path alone), or null. */
export function canvasPathOf(url) {
  if (typeof url !== 'string' || !url) return null
  let path
  try { path = new URL(url, 'http://app.invalid').pathname } catch { return null }
  return /^\/canvas\/[A-Za-z0-9_-]+$/.test(path) ? path : null
}

/**
 * Where Open a copy goes once library.fork answers: a course's project, the copy's own address (I3: { shareId, url,
 * title }: its path, so the app opens it in place), or /canvas/<shareId> from an older server.
 */
export function copyDestination(made) {
  if (made?.projectId) return `/projects/${made.projectId}`
  return canvasPathOf(made?.url) || (made?.shareId ? `/canvas/${encodeURIComponent(made.shareId)}` : null)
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
  oneStep: 'One step of it, read-only: drag to move around, scroll or pinch to zoom. Open full view shows the whole slate.',
  openFull: 'Open full view',
  back: 'Back to the item',
  failed: 'The slate could not be drawn.',
  empty: 'Nothing to show yet.',
  touch: 'Open full view to move around and zoom.',
  steps: 'Its steps',
  touchStep: 'One step of it is shown here. All of its steps are in Play and in Open full view.',
})

/**
 * How the live slate draws (boot TBT, 2026-12-14): the item's notes a few at a time, then their words placed again once
 * the faces are in, the page getting the thread back once a slice has run `ms` (a slice ends after the piece that crosses
 * it, so it stays under the 50 ms a long task starts at on a phone).
 */
export const LIVE_SLATE_SLICE = Object.freeze({ ms: 20 })

/**
 * Whether the live slate in its box on the item page takes touches (owner review 2026-12-07: on a phone the box is most
 * of the screen, so a swipe on it panned the slate instead of scrolling to Open a copy). On a touch screen the box is a
 * picture the page scrolls past, and its full view pans and zooms; with a mouse, or in the full view, it pans and zooms.
 * coarse: whether the main pointer is a finger (matchMedia('(pointer: coarse)')).
 */
export const liveSlateTakesTouches = ({ fill = false, coarse = false } = {}) => Boolean(fill || !coarse)

// The caption and the screen reader should give the same instructions.
// A phone preview can show one frame without letting a finger move it.
export function liveSlateHint({ takesTouches, opening, frame }) {
  if (!takesTouches) return opening || frame ? LIVE_SLATE_WORDS.touchStep : LIVE_SLATE_WORDS.touch
  return opening ? LIVE_SLATE_WORDS.oneStep : LIVE_SLATE_WORDS.readOnly
}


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
    shareId: `library_view_${String(key).replace(/[^A-Za-z0-9_]/g, '').slice(0, 40)}`,
    options: { ...options, name: options.name || title, containerStyle: { backgroundColor: '#ffffff', ...(options.containerStyle || {}) } },
    nodes: Array.isArray(slate.nodes) ? slate.nodes : [],
  }
}
