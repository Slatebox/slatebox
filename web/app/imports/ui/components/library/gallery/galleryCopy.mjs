// The library gallery's words and URL state (library spec §7.1), pure so node tests read them: the kind tabs and
// category chips, the count line, a card's author, provenance and use lines, the license line, the query string the
// list keeps its filters in, and the ?copy=1 deep link from slatebox.com, which runs once.
import { BOARDS_ONLY, CATEGORY_LABELS, LIBRARY_CATEGORIES, LIBRARY_FORMATS, LIBRARY_KINDS, PRESENTATION_BADGE, hasPresentation, isDesign } from '../../../../api/common/library-model.mjs'
import { designHere } from '../../../../api/common/design/flag.mjs'
import { OWN_DESIGN_LINE, isOwnDesign } from '../../../../api/common/own-design.mjs'
import { minutesText } from '../../../../api/common/learn/minutes-text.mjs'

export const KIND_TABS = Object.freeze([
  { id: null, label: 'All' },
  { id: 'component', label: 'Smart components' },
  { id: 'slate', label: 'Slates' },
  { id: 'presentation', label: 'Presentations' },
  { id: 'course', label: 'Courses' },
])
export const CATEGORY_CHIPS = Object.freeze([{ id: null, label: 'All' }, ...LIBRARY_CATEGORIES.map(id => ({ id, label: CATEGORY_LABELS[id] }))])
/**
 * The category chips a tab shows, from library.list's facets (what the tab holds under its words): All, then only the
 * categories with something in them, each with its count, so no chip opens an empty list. The chosen category keeps
 * its chip (a search may leave it empty, and the person can still see and change it). Without facets (still loading, or an older server), every chip, without counts.
 */
export function categoryChipsFor(facets, selected = null) {
  if (!facets?.categories) return [...CATEGORY_CHIPS]
  return CATEGORY_CHIPS.filter(chip => chip.id === null || facets.categories[chip.id] > 0 || chip.id === selected)
    .map(chip => ({ ...chip, count: chip.id === null ? facets.all : facets.categories[chip.id] ?? 0 }))
}
/** "Decide, 7 items": a chip's name for a screen reader. */
export const chipAriaLabel = chip => (Number.isInteger(chip.count) ? `${chip.label}, ${chip.count} ${chip.count === 1 ? 'item' : 'items'}` : chip.label)
/**
 * A chosen category this tab holds nothing in (the person changed tabs, or followed an old link): the filters drop it,
 * so the list shows the whole tab instead of "Nothing here yet". Words typed keep their own honest empty state.
 */
export const emptyCategory = (filters, facets) => Boolean(filters?.category && !filters.q && facets?.categories && facets.categories[filters.category] === 0 &&
  (facets.scope === undefined || facets.scope === facetScope(filters)))
/** Which list a set of facets counts (its kind and words): another tab's counts never drop this tab's category. */
export const facetScope = ({ kind, q } = {}) => `${kind || ''}|${(q || '').trim()}`
export const SORTS = Object.freeze([{ id: 'new', label: 'New' }, { id: 'popular', label: 'Most used' }])
// An infographic is a slate (its format says so, formatChip): an item stored before then reads as a slate too.
export const KIND_NAMES = Object.freeze({ component: 'Smart component', slate: 'Slate', presentation: 'Presentation', recipe: 'Recipe', course: 'Course', infographic: 'Slate' })
// The design studio's finished pages (gallery/ReadyPages.jsx): a tab of the library, and no kind of item in it, so library.list is never
// asked for one. There where the studio is on.
export const DESIGNS_TAB = 'design'
/**
 * The kind tabs: Recipes only where recipes run here (library.stats counts them only then), so a locked install never
 * shows a dead tab. Infographics are slates (the Slates tab; /infographics searches for them): no tab of their own.
 */
export const kindTabsFor = ({ recipes = false, designs = false } = {}) => [
  ...KIND_TABS,
  ...(designs ? [{ id: DESIGNS_TAB, label: 'Designs' }] : []),
  ...(recipes ? [{ id: 'recipe', label: 'Recipes' }] : []),
]
/** What the library page reads from library.stats: which optional tabs this server shows. */
export const tabsShown = (stats) => ({ recipes: Number.isInteger(stats?.recipes), infographics: Number.isInteger(stats?.infographics), ...(designHere() && { designs: true }) })

/** "Has a presentation" on a slate or infographic card published with its deck, or null. → { label, ariaLabel, play } */
export function presentationBadge(item) {
  if (!hasPresentation(item)) return null
  const steps = Number.isInteger(item.preview?.steps) && item.preview.steps > 0 ? item.preview.steps : 0
  const what = item.kind === 'infographic' || item.format === 'infographic' ? 'infographic slate' : isDesign(item) ? 'design' : 'slate'
  return {
    label: PRESENTATION_BADGE,
    ariaLabel: `This ${what} has a presentation${steps ? ` of ${plural(steps, 'step')}` : ''}`,
    play: playPath(item),
    playLabel: `Play the presentation of ${item.title || `this ${what}`}`,
  }
}
// The tab's title, the same on the server's page and once the app has drawn it (search indexing 2026-12-21: the app put
// "<title> · Library · Slatebox" over the server's own, so a crawler that ran the page read a second, vaguer title).
const TITLE_KINDS = Object.freeze({ component: 'Smart component', slate: 'Slate', presentation: 'Presentation', recipe: 'Recipe' })
/** An item page's document title: "<title> · <Kind> · Slatebox library", a course's and an infographic's their own. */
export function itemDocTitle(item) {
  if (item?.kind === 'course') return `${item.title} · Free course · Slatebox`
  if (item?.format === 'infographic' || item?.kind === 'infographic') return `${item.title} · Infographic · Slatebox`
  return `${item?.title} · ${TITLE_KINDS[item?.kind] ?? 'Library'} · Slatebox library`
}
/** The library page's own. */
export const LIBRARY_DOC_TITLE = 'Library: free slates, presentations and courses · Slatebox'
/** Where Play opens a library item's presentation: full screen, no copy made. */
export const playPath = (item) => `/library/${encodeURIComponent(item?.slug ?? '')}/play`

/**
 * The words a tab shows when it holds nothing yet (no search, no category): the Infographics tab says how to add one,
 * where infographics are made here (making); a server that only holds them (self-hosted, making off) says where to get them.
 */
export function emptyTabText(filters = {}, { making = true } = {}) {
  // /infographics is the library in the infographic format (infographicsPath): with none yet, how to add one
  if ((filters.format === 'infographic' && !filters.q) || filters.q === 'infographic' || filters.kind === 'infographic') return making ? 'Make an infographic in Ask Slatebox, then publish it here.' : 'Get infographics from the Slatebox library, or publish one you copied.'
  if (filters.q) return `Nothing matches “${filters.q}”.`
  return 'Nothing has been published in this part of the library yet.'
}
const VENDOR_NAMES = Object.freeze({ github: 'GitHub', linear: 'Linear', slack: 'Slack', google: 'Google' })
/**
 * A recipe card's face: "Reads Linear · Keeps a Triage board · Posts to Slack (asks first)", from its
 * card lines and the integrations it reads and posts through (library item preview).
 */
export function recipeFace(item) {
  const p = item?.preview ?? {}
  const [, readsLine = '', keepsLine = '', postsLine = ''] = p.lines || []
  const vendors = (p.integrations || []).map((v) => VENDOR_NAMES[v] || v)
  const reads = vendors.filter((v) => readsLine.includes(v))
  const kept = keepsLine.split(/ on a new slate| on .*\(as suggestions\)/)[0]
  const keeps = kept ? kept[0].toLowerCase() + kept.slice(1) : ''
  const posts = postsLine && !postsLine.startsWith('Nothing') ? 'Posts to Slack (asks first)' : ''
  return [(reads.length || vendors.length) && `Reads ${(reads.length ? reads : vendors).join(', ')}`, keeps && `Keeps ${keeps}`, posts].filter(Boolean).join(' · ')
}
/**
 * When a recipe repeats, beside its card's icon: "On every push", "When Linear changes", "Every Monday at 7:30"
 * (library preview.repeat, from its spec: recipeRepeat). An item saved before the card said so: its card's own
 * "when" line. Nothing to say: it keeps itself up to date.
 */
export function recipeTrigger(item) {
  const p = item?.preview ?? {}
  if (typeof p.repeat === 'string' && p.repeat) return p.repeat
  const when = p.trigger && p.trigger !== 'builtin' && typeof p.lines?.[0] === 'string' ? p.lines[0].replace(/\s*\([^)]*\)$/, '') : ''
  return when || 'Keeps itself up to date'
}

const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`
const times = n => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`)

/**
 * The line under the library's title (Library.jsx), and the lead of the server's page of it (seo/library-crawl.mjs
 * libraryIndexMainHtml), so both say the same words. `recipes`: recipes run on this server (library.stats has a recipes
 * count).
 */
export const libraryLead = ({ recipes = false } = {}) => 'Smart components, slates (infographic slates too) and presentations anyone can use'
  + `${recipes ? ', and recipes that keep your slates up to date' : ''}. Open a copy to make it yours, or add a component to one of your slates. Everything here is free.`

/** "19 smart components, 2 slates, 1 presentation, 3 infographics": what the library holds (library.stats; infographics only where they are on). */
export function countLine(stats) {
  if (!stats) return ''
  return [plural(stats.components?.total ?? 0, 'smart component'), plural(stats.slates ?? 0, 'slate'), plural(stats.presentations ?? 0, 'presentation'),
    ...(Number.isInteger(stats.infographics) ? [plural(stats.infographics, 'infographic')] : [])].join(', ')
}

/** Who made it: "Built by Slatebox" for a built-in, otherwise "By <name>". */
export const authorLine = item => (item?.origin === 'builtin' ? 'Built by Slatebox' : `By ${item?.authorName || 'A Slatebox user'}`)

/** Where it came from: a component branched off another, or a slate or presentation published from a copy of one. */
export function provenanceLine(item) {
  const { branchedFrom, forkedFrom } = item?.provenance ?? {}
  if (branchedFrom?.itemId) return { text: 'Branched from', title: branchedFrom.title || 'another component', itemId: branchedFrom.itemId }
  if (forkedFrom?.itemId) return { text: 'Copy of', title: forkedFrom.title || 'another item', itemId: forkedFrom.itemId }
  return null
}

/** How much it has been used: "Added to slates 3 times · branched once" for a component; "Copied twice" otherwise. */
export function usesLine(item) {
  const counts = item?.counts ?? {}
  if (item?.kind === 'component') {
    const parts = []
    if (counts.adds) parts.push(`Added to slates ${times(counts.adds)}`)
    if (counts.branches) parts.push(`${parts.length ? 'branched' : 'Branched'} ${times(counts.branches)}`)
    return parts.join(' · ')
  }
  return counts.copies ? `Copied ${times(counts.copies)}` : ''
}

/**
 * The license line under an item: free to use, change and share under its own license (CC BY 4.0 unless it names
 * another, as the share-alike catalog decks do), crediting its author. A share-alike item also says copies stay CC BY-SA. Slatebox's own designs need no credit.
 */
export function licenseLine(item) {
  if (isOwnDesign(item)) return OWN_DESIGN_LINE
  const who = item?.origin === 'builtin' ? 'Slatebox' : item?.authorName || 'its author'
  // an item brought in from a library package keeps the license it came with (library-model.mjs LIBRARY_LICENSES)
  if (item?.license === 'CC0-1.0') return 'Free to use, change and share with no conditions (CC0, public domain).'
  if (item?.license === 'CC-BY-SA-4.0') return `Free to use, change and share under CC BY-SA 4.0, crediting ${who}. Copies stay CC BY-SA.`
  return `Free to use, change and share under CC BY 4.0, crediting ${who}.`
}

/** en-US's short month names, as Intl writes them. */
export const SHORT_MONTHS = Object.freeze(['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'])

/**
 * "Nov 23, 2026" in UTC: what toLocaleDateString('en-US', { day, month: 'short', year, timeZone: 'UTC' }) writes, without
 * Intl. The page's first Intl date format set up the browser's locale and time zone data inside the item page's first
 * render: about 60 ms of a phone's main thread (4x), the largest part of that task (boot TBT, 2026-12-14).
 */
export const monthDayYear = (date) => `${SHORT_MONTHS[date.getUTCMonth()]} ${date.getUTCDate()}, ${date.getUTCFullYear()}`

/**
 * "Version 2 · published Nov 23, 2026": the stored publishedVersion, the same number the review panel said
 * when it was approved, the thread's "approved and published it (version 2)" and a branch's provenance.
 */
export function versionLine(item, _version) {
  const n = item?.publishedVersion ?? null
  const date = item?.publishedAt ? new Date(item.publishedAt) : null
  const when = date && !Number.isNaN(date.valueOf()) ? monthDayYear(date) : null
  return [n ? `Version ${n}` : null, when ? `published ${when}` : null].filter(Boolean).join(' · ')
}

/** What a card's picture shows in words, for a screen reader and while it draws. */
export function previewLabel(item) {
  const p = item?.preview ?? {}
  if (item?.kind === 'recipe') return `The recipe ${item?.title ?? ''}: ${recipeTrigger(item)}. ${recipeFace(item)}`.trim()
  if (item?.kind === 'course') return `The overview of the course ${item?.title ?? ''}${p.steps ? `, ${plural(p.steps, 'step')}` : ''}`.trim()
  const what = item?.kind === 'component' ? 'board' : item?.kind === 'presentation' ? 'presentation' : item?.kind === 'infographic' || item?.format === 'infographic' ? 'infographic slate' : isDesign(item) ? 'design' : 'slate'
  return `A picture of the ${what} ${item?.title ?? ''}${p.notes ? `, ${plural(p.notes, item?.kind === 'component' ? 'card' : 'note')}` : ''}`.trim()
}

/**
 * The list's filters as the URL keeps them (?kind=component&category=plan&q=retro&sort=popular; format=infographic: the
 * slates in the infographic format, /infographics; format=board: slates that are boards). Unknown values are dropped.
 */
export function readGalleryQuery(search = '') {
  const params = new URLSearchParams(search)
  const kind = LIBRARY_KINDS.includes(params.get('kind')) || (params.get('kind') === DESIGNS_TAB && designHere()) ? params.get('kind') : null
  const category = LIBRARY_CATEGORIES.includes(params.get('category')) ? params.get('category') : null
  const format = [...LIBRARY_FORMATS, BOARDS_ONLY].includes(params.get('format')) ? params.get('format') : null
  const sort = params.get('sort') === 'popular' ? 'popular' : 'new'
  const q = (params.get('q') ?? '').slice(0, 100)
  return { kind, category, ...(format && { format }), sort, q }
}

/** The query string for a set of filters (the defaults left out). */
export function galleryQuery({ kind, category, format, sort, q } = {}) {
  const params = new URLSearchParams()
  if (kind) params.set('kind', kind)
  if (category) params.set('category', category)
  if (format) params.set('format', format)
  if (q?.trim()) params.set('q', q.trim())
  if (sort === 'popular') params.set('sort', 'popular')
  const out = params.toString()
  return out ? '?' + out : ''
}

/** library.list's input for a set of filters. */
export function listInput({ kind, category, format, sort, q } = {}, cursor) {
  return { ...(kind && { kind }), ...(category && { category }), ...(format && { format }), ...(q?.trim() && { q: q.trim() }), sort: sort === 'popular' ? 'popular' : 'new', limit: 24, ...(cursor && { cursor }) }
}

/**
 * The deep link from slatebox.com (/library/<slug>?copy=1) asks for "Open a copy" (a component: on a new slate) once.
 * → { copy, rest }: whether to run it, and the query string to put back without it, so a reload or Back never copies
 * again.
 */
export function readCopyRequest(search = '') {
  const params = new URLSearchParams(search)
  const copy = params.get('copy') === '1'
  params.delete('copy')
  const rest = params.toString()
  return { copy, rest: rest ? '?' + rest : '' }
}

/** The words an item's main button says. */
/** A library course before it is started: "About 2 hours · 24 steps · 3 knowledge checks", and its badge. */
export function coursePreviewFacts(course) {
  const path = course?.path || []
  const checks = path.filter(step => step.kind === 'check').length
  const parts = [minutesText(course?.minutes), plural(path.length, 'step'), checks ? plural(checks, 'knowledge check') : '', course?.recertMonths ? `taken again every ${course.recertMonths} months` : '']
  return { line: parts.filter(Boolean).join(' · '), badge: course?.badge?.name ? `Badge: ${course.badge.name}` : null }
}

export const actionLabel = kind => (kind === 'component' ? 'Add to a slate' : kind === 'course' ? 'Start course' : 'Open a copy')

/**
 * A course's two actions (owner, 2026-12-03): Start course enrolls and plays the published course (its slates stay
 * read-only; progress, answers and the badge are the learner's own), and copying is a separate author's action.
 */
export const COURSE_COPY = Object.freeze({
  label: 'Copy this course to edit it',
  caption: 'Copy this course to edit it: CC BY 4.0, a project of your own you can change.',
  startCaption: 'Start course walks you through it step by step: watch, read and answer as you go. Your progress, answers and badge are kept for you; the course stays as published.',
  // once a learner has a place: the button continues, so the caption must not say Start
  continueCaption: 'Continue opens the course right where you stopped, on this device or any other. Your progress, answers and badge are kept for you; the course stays as published.',
})

/** What the server says of a copy it made without notes its slate keeps hidden, as the app's message (jotai globalMessage), which stays when the page goes to the copy. */
export const tellOfCopy = (made, tell) => { if (made?.warnings?.length) tell({ visible: true, isSnackBar: true, text: made.warnings.join(' '), severity: 'info', autoHide: 10000 }) }

/** A refusal from library.fork, in words a person can act on. */
export function forkErrorText(error) {
  const code = error?.error ?? error?.code
  if (code === 'component_opens_new_slate') return error.reason || 'That slate can’t take another board. Add it on a new slate instead.'
  if (code === 'not_found') return 'This item is no longer in the library.'
  if (code === 'sign_in_to_use') return error.reason || 'Sign up to copy this course and edit it.'
  if (code === 'forbidden') return 'You can view that slate but not add to it. Pick another, or a new slate.'
  return error?.reason || error?.message || 'That didn’t work. Try again in a moment.'
}

// /infographics (infographics-path.mjs: on its own, so the app's routes need not load the gallery's words)
export { infographicsPath } from './infographics-path.mjs'

/** The chip that says the list is narrowed to infographic slates (format=infographic) or to boards (format=board), and takes it away. */
export const FORMAT_CHIP = Object.freeze({ infographic: 'Infographic slates', [BOARDS_ONLY]: 'Boards' })
