// The words the library's review queue, review panel, My library and the publish dialog say, from
// an item's status and its thread. Pure, so the tests read the same sentences the pages show.
import { CATEGORY_LABELS, INTEGRATION_AUTH_LABELS, INTEGRATION_CATEGORIES, INTEGRATION_CATEGORY_LABELS, KIND_LABELS, LIBRARY_CATEGORIES, LIBRARY_LIMITS, COURSE_HELD_WORDS, decisionOn, opensAtOnce, transition, wholeWords } from '../../../api/common/library-model.mjs'

export const QUEUE_TABS = Object.freeze([
  { id: 'waiting', label: 'Waiting' },
  { id: 'in_review', label: 'In review' },
  { id: 'published', label: 'Published' },
  { id: 'rejected', label: 'Not accepted' },
  // public courses, presentations and infographics are published at once (owner 2026-12-06): reported or hidden ones,
  // link-only ones waiting for the catalog, and new ones nobody has looked at yet (noindex until indexed)
  { id: 'reported', label: 'Reported' },
  // link only until a reviewer lists it: a course under the quality bar, a deck or infographic that missed a check
  { id: 'catalog_review', label: 'Catalog requests' },
  { id: 'auto_published', label: 'New' },
])
export const KIND_FILTERS = Object.freeze([
  { id: '', label: 'All' },
  { id: 'component', label: 'Smart components' },
  { id: 'slate', label: 'Slates' },
  { id: 'presentation', label: 'Presentations' },
  { id: 'course', label: 'Courses' },
  { id: 'integration', label: 'Integrations' },
])
/**
 * The queue's kind chips: Integrations only where this server takes them (the queue says so; a locked install does not).
 * An infographic is a slate (format infographic): it is under Slates.
 */
export const kindFiltersFor = ({ integrations = false } = {}) => KIND_FILTERS.filter((entry) => entry.id !== 'integration' || integrations)
export const CATEGORY_CHIPS = Object.freeze(LIBRARY_CATEGORIES.map((id) => ({ id, label: CATEGORY_LABELS[id] })))
// A suggested integration's categories: the agent gallery's chips.
export const INTEGRATION_CHIPS = Object.freeze(INTEGRATION_CATEGORIES.map((id) => ({ id, label: INTEGRATION_CATEGORY_LABELS[id] })))
export const categoryChipsFor = (kind) => (kind === 'integration' ? INTEGRATION_CHIPS : CATEGORY_CHIPS)

/**
 * What the reviewer's check of a suggested integration found, in lines a person reads (the review
 * panel and the tests): reachable or not, its sign-in, its tools, and what changed since it was suggested.
 */
export function probeLines(probe, { auth = 'none' } = {}) {
  if (!probe) return [{ tone: 'info', text: 'Not checked yet. Check it: Slatebox reaches the server now, signed out.' }]
  const lines = []
  // First, whatever else it found: a server that answers signed out is exactly how a path secret looks.
  if (probe.secretInPath)
    lines.push({ tone: 'error', text: `Its address seems to hold a private code in its path (${probe.secretInPath.why || 'a secret'}). Published, everyone who connected it would act as its author's account. It cannot be approved: turn it down, or ask for an address without it.` })
  if (!probe.reachable) {
    lines.push({ tone: 'error', text: `Not reachable${probe.host ? ` at ${probe.host}` : ''}${probe.problem ? `: ${probe.problem}` : '.'}` })
    return lines
  }
  lines.push({ tone: 'ok', text: `Reached ${probe.host}` })
  if (probe.lookalike) lines.push({ tone: 'warning', text: 'Its address looks like it stands for another site. Check the name before you approve.' })
  if (probe.signIn) {
    lines.push({ tone: 'info', text: `Sign-in needed${probe.signIn.authHost ? `: people sign in at ${probe.signIn.authHost}` : ''}${probe.signIn.issuer ? ` (${probe.signIn.issuer})` : ''}. Its tools show only after signing in.` })
    if (auth === 'none') lines.push({ tone: 'warning', text: 'The author said it needs no sign-in, but it asks for one.' })
  } else {
    const changes = (probe.tools || []).filter((tool) => tool.group === 'change')
    lines.push({ tone: 'ok', text: `No sign-in: ${probe.tools.length} ${probe.tools.length === 1 ? 'tool' : 'tools'}, ${changes.length} that change things elsewhere${changes.some((tool) => tool.destructive) ? ' (some delete, close or merge)' : ''}` })
    if (auth !== 'none') lines.push({ tone: 'info', text: `The author said: ${INTEGRATION_AUTH_LABELS[auth] || auth}. Signed out, it answered anyway.` })
  }
  const drift = probe.drift
  if (drift && !drift.same) {
    const parts = [drift.added?.length && `${drift.added.length} added`, drift.removed?.length && `${drift.removed.length} removed`, drift.changed?.length && `${drift.changed.length} changed`].filter(Boolean)
    lines.push({ tone: 'warning', text: `Its tools differ from when it was suggested: ${parts.join(', ')}.` })
  } else if (drift?.same) lines.push({ tone: 'ok', text: 'Its tools are the ones the author connected.' })
  return lines
}

export const REFINE_STARTERS = Object.freeze([
  'What should I check?',
  'Tighten the rules',
  'Write a clearer one-line summary',
  'Pick the right category',
])

export const kindLabel = (kind) => KIND_LABELS[kind] || 'item'
export const KindTitle = (kind) => {
  const label = kindLabel(kind)
  return label.charAt(0).toUpperCase() + label.slice(1)
}

/** What an author sees of their item: the status that matters to them. */
// Public without having waited for anybody: what an administrator does with it later (looks at it, answers a report) is no
// state of its author's. Until 2026-12-31 it stood under Drafts here, with no way to take it out again.
const isOut = (item) => item.status === 'published' && ['auto_published', 'reported', 'catalog_review', 'approved'].includes(item.reviewStatus)

export function authorStatus(item) {
  const waiting = isOut(item) ? 'published' : item.reviewStatus || item.status
  if (item.status === 'published' && item.reviewStatus === 'changes_requested') return { id: 'changes_requested', label: 'Update needs changes', tone: 'warning' }
  if (item.status === 'published' && item.reviewStatus === 'rejected') return { id: 'published', label: 'Published · update not accepted', tone: 'success' }
  // a presentation or infographic published link only, waiting in review for the library
  if (item.status === 'published' && item.listing?.catalog === 'in_review') return { id: 'published', label: 'Published · link only, in review for the library', tone: 'info' }
  if (item.status === 'published' && item.listing?.catalog === 'link_only') return { id: 'published', label: 'Published · link only', tone: 'success' }
  if (item.status === 'hidden') return { id: 'published', label: 'Hidden while it is checked', tone: 'warning' }
  if (item.status === 'published' && item.pendingVersion) return { id: 'published', label: 'Published · update waiting for review', tone: 'success' }
  switch (waiting) {
    case 'draft': return { id: 'draft', label: 'Draft', tone: 'default' }
    case 'submitted': return { id: 'waiting', label: 'Submitted for review', tone: 'info' }
    case 'in_review': return { id: 'waiting', label: 'Being reviewed', tone: 'info' }
    case 'changes_requested': return { id: 'changes_requested', label: 'Needs changes', tone: 'warning' }
    case 'published': return { id: 'published', label: 'Published', tone: 'success' }
    case 'rejected': return { id: 'rejected', label: 'Not accepted', tone: 'error' }
    case 'unpublished': return { id: 'unpublished', label: item.held ? 'An administrator took this out' : 'Taken out of the library', tone: item.held ? 'warning' : 'default' }
    default: return { id: 'draft', label: 'Draft', tone: 'default' }
  }
}

// My library's groups, in order.
export const MINE_GROUPS = Object.freeze([
  { id: 'draft', title: 'Drafts' },
  { id: 'waiting', title: 'Waiting for review' },
  { id: 'changes_requested', title: 'Needs changes' },
  { id: 'published', title: 'Published' },
  { id: 'rejected', title: 'Not accepted' },
  { id: 'unpublished', title: 'Taken out' },
])

/** The caller's items in My library's groups (empty groups left out). */
export function groupMine(items = []) {
  const groups = new Map(MINE_GROUPS.map((group) => [group.id, []]))
  for (const item of items) groups.get(authorStatus(item).id)?.push(item)
  return MINE_GROUPS.map((group) => ({ ...group, items: groups.get(group.id) })).filter((group) => group.items.length)
}

// What the server takes from My library: a course goes out from its builder alone, a slate or a presentation needs the slate it is of.
const canBeSent = (item) => item.kind !== 'course' && !(['slate', 'presentation'].includes(item.kind) && !item.sourceShareId)

/**
 * The button that takes something back, by what the server will do with it: an update, a review, or the whole item.
 * `ask`: the question before the whole item leaves, or null where nothing public changes.
 */
export function takeBackWords(item) {
  const next = transition(item, 'withdraw', 'author')
  if (!next) return null
  if (next.status === 'draft' || item.status !== 'published') return { button: 'Withdraw', ask: null }
  if (next.status === 'published') return { button: item.listing?.catalog === 'in_review' ? 'Keep it link only' : 'Withdraw the update', ask: null }
  const course = item.kind === 'course'
  return {
    button: 'Take it out of the library',
    ask: {
      title: `Take ${item.title || 'it'} out of the library?`,
      text: course
        ? 'Learners can\u2019t open it any more, and this build can\u2019t be published again. Certificates already earned stay valid.'
        : item.kind === 'integration'
          ? 'Nobody finds it in Connect an integration any more. You can send it for review again.'
          : `Its page stops opening, for people who have the link too. Copies people made stay theirs.${canBeSent(item) ? publishesAtOnce(item.kind, item.format) ? ' You can publish it again.' : ' You can send it for review again.' : ''}`,
      yes: 'Take it out',
    },
  }
}

/** What the author of a course an administrator took out reads: that it stays out, and where to write. */
export const COURSE_OUT_LINE = COURSE_HELD_WORDS

/** The line at the top of My library: which kinds are public at once and which wait for an administrator. */
export const MINE_LINE = 'What you saved or sent to the library. Presentations, infographics and courses are public as soon as you publish them. An administrator reviews everything else before it is published.'

/** What an author may do with an item now: the buttons My library shows. */
export function authorActions(item) {
  const status = item.status
  const review = isOut(item) ? null : item.reviewStatus
  return {
    submit: canBeSent(item) && (['draft', 'changes_requested', 'rejected', 'unpublished'].includes(status) || (status === 'published' && (!review || review === 'changes_requested' || review === 'rejected'))),
    withdraw: Boolean(transition(item, 'withdraw', 'author')),
    discard: status === 'draft',
    reply: status !== 'draft',
  }
}

/** "3 hours", "2 days": how long something has waited. */
export function waitedFor(ms) {
  if (!Number.isFinite(ms) || ms < 0) return ''
  const minutes = Math.floor(ms / 60000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'}`
  const hours = Math.floor(minutes / 60)
  if (hours < 48) return `${hours} hour${hours === 1 ? '' : 's'}`
  const days = Math.floor(hours / 24)
  return `${days} day${days === 1 ? '' : 's'}`
}

const EVENT_WORDS = Object.freeze({
  created: 'started it',
  draft_saved: 'saved a draft',
  submitted: 'submitted it for review',
  withdrawn: 'withdrew it',
  review_opened: 'opened it for review',
  refine_proposed: 'asked for a refinement',
  refine_kept: 'kept a refinement',
  edited: 'edited its details',
  approved: 'approved and published it',
  changes_requested: 'asked for changes',
  rejected: 'did not accept it',
  unpublished: 'took it out of the library',
  comment: 'wrote',
  migrated: 'moved it into the library',
  auto_published: 'published it',
  catalog_requested: 'asked for it to be listed',
  visibility: 'changed who can find it',
  shared_with_team: 'shared it with the team',
  unshared: 'took it back from the team',
  reported: 'reported it',
  hidden: 'hid it while it is checked',
  sources_failed: 'found sources that no longer hold',
})
// What an administrator decides about something public (listing_… for a presentation or an infographic, course_… for a course).
const DECISION_WORDS = Object.freeze({
  index: 'let search engines and agents find it', indexed: 'let search engines and agents find it', staff_pick: 'made it a staff pick', unindex: 'took it out of search',
  hide: 'hid it while it is checked', restore: 'brought it back', list: 'listed it in the library', keep_link_only: 'kept it link only',
})

/** One line of the thread: who did what. */
export function eventLine(event) {
  const who = event.actor?.kind === 'ai' ? 'Slatebox AI' : event.actor?.name || 'Slatebox'
  const what = EVENT_WORDS[event.type] || DECISION_WORDS[/^(?:listing|course)_(.+)$/.exec(event.type)?.[1]] || 'changed it'
  return `${who} ${what}${event.version ? ` (version ${event.version})` : ''}`
}

/** A diff's lines, for the review panel's cards and the thread: metadata from → to, rule lines, note counts. */
export function diffLines(diff = {}) {
  const lines = []
  for (const [field, [from, to]] of Object.entries(diff.meta || {})) {
    const show = (value) => (Array.isArray(value) ? value.join(', ') : field === 'category' && value ? CATEGORY_LABELS[value] || value : value ?? '—')
    lines.push(`${field.charAt(0).toUpperCase() + field.slice(1)}: ${show(from)} → ${show(to)}`)
  }
  for (const line of diff.rules || []) lines.push(line)
  if (diff.notes) lines.push(`Notes: ${diff.notes}`)
  return lines
}

/** The sentence under a publish dialog: what the author agrees to. */
const TAKE_BACK = 'You can take it out again in My library; copies people made stay theirs.'
export const PUBLISH_LINE = `Once approved, anyone can find, copy and change it. ${TAKE_BACK} Shared under CC BY 4.0.`
// A presentation or infographic is published at once, as a public course is (owner 2026-12-06).
export const OPEN_PUBLISH_LINE = `Published at once: it shows in the library under New. Search engines and agents list it once an administrator indexes it. ${TAKE_BACK} Shared under CC BY 4.0.`
/** The publish dialog's line for a kind (and a slate's format: an infographic slate is published at once). */
export const publishLineFor = (kind, format = null) => (publishesAtOnce(kind, format) ? OPEN_PUBLISH_LINE : PUBLISH_LINE)
/** Whether it is public the moment its author publishes it, or waits for an administrator (the server decides by the same rule). */
export const sentAtOnce = (item) => publishesAtOnce(item.kind, item.format) && !decisionOn(item)
export const publishesAtOnce = (kind, format = null) => kind === 'infographic' || opensAtOnce({ kind, format })
/** What the publish dialog says and asks: nobody is told that a review comes first where none does. */
export function publishWordsFor(kind, format = null, existing = null) {
  const opens = publishesAtOnce(kind, format), held = opens ? decisionOn(existing) : null, kept = !held && existing?.listing?.kept
  const atOnce = opens && !held, what = opens && kind !== 'presentation' ? 'infographic' : kindLabel(kind)
  return {
    atOnce, what, line: atOnce ? OPEN_PUBLISH_LINE : PUBLISH_LINE,
    lead: atOnce && kept
      ? 'People with its link can open it as soon as you publish it. An administrator set it to link only before, so an administrator looks at it before it is in the library.'
      : atOnce
      ? `It is public as soon as you publish it. Anyone can find it in the library, or open it with its link if it misses a check. They can open a copy of your ${what} and change it as their own.`
      : `${held ? 'An administrator decided about this one before, so an administrator looks at it again before it is public.' : 'An administrator reviews everything before it is public.'} People can then open a copy of your ${what} and change it as their own.`,
    updateTitle: atOnce ? `Publish an update of this ${what}` : `Send an update of this ${what}`,
    note: atOnce ? 'Note for the administrator (optional)' : 'Note for the reviewer (optional)',
    send: atOnce ? 'Publish' : 'Send for review', sending: atOnce ? 'Publishing…' : 'Sending…',
  }
}
/**
 * Whether the author may publish (or send) again: never while a reviewer has it, or while it waits for review; a
 * presentation or infographic published at once may publish an update whenever it is not in review or hidden.
 */
export function canPublishAgain(item) {
  if (!item) return true
  if (['draft', 'changes_requested', 'rejected', 'unpublished'].includes(item.status)) return true
  if (item.status !== 'published') return false
  if (item.listing) return !['in_review'].includes(item.reviewStatus)
  return !item.reviewStatus || ['changes_requested', 'rejected'].includes(item.reviewStatus)
}
// Admin tools › Library: every review state the queue counts (LibraryQueueCard), across kinds.
export const QUEUE_CARD_STATES = Object.freeze(['waiting', 'catalog_review', 'reported', 'auto_published'])
export const QUEUE_CARD_INTRO = 'Courses, presentations and infographics people published, and smart components, slates, recipes and integrations sent for review.'
export const QUEUE_CARD_FINE = 'Courses, presentations and infographics are public at once; search engines and agents list them only once you index them. One that misses a check stays link only until you list it, and you can refine a presentation or infographic with the agent before it goes into the library. Smart components, slates, recipes and integrations are public only once you approve them.'
/** The card's line from the queue's totals ({ waiting, catalog_review, reported, auto_published }), or the intro while unknown. */
export function queueCardLine(counts) {
  if (!counts) return QUEUE_CARD_INTRO
  const parts = [
    [counts.waiting, 'waiting for review'], [counts.catalog_review, 'link only, waiting for the catalog'],
    [counts.reported, 'reported or hidden'], [counts.auto_published, 'new, not indexed yet'],
  ].filter(([n]) => Number.isInteger(n) && n > 0).map(([n, words]) => `${n} ${words}`)
  return parts.length ? `${parts.join(' · ')}.` : 'Nothing waiting.'
}
/** What the publish dialog says once library.submit answered: a presentation or infographic is out at once, or link only in review. */
export function publishedWords(answer) {
  if (answer?.listing?.state === 'listed') return 'Published. It is in the library under New now.'
  if (answer?.listing?.state === 'in_review') return answer.listing.words || 'Published link only for now: anyone with the link can open it, and it is in review for the library.'
  return 'Sent for review. You will hear back here and by email.'
}

/**
 * What a slate is published as from Share: a slate, always. An infographic is a slate (the library gives it the format
 * infographic from its provenance, options.infographic); the arguments stay for callers written before.
 */
export const publishKindFor = () => 'slate'
/** A slate's format as published: infographic when it holds an infographic's provenance (v2, or a v1 record), else null. */
export const publishFormatFor = (slate) => ([1, 2].includes(slate?.options?.infographic?.v) ? 'infographic' : null)
/**
 * Whether the publish dialog offers "Include your presentation": a slate (an infographic slate too; a presentation is one).
 */
export const offersPresentation = (kind) => kind === 'slate' || kind === 'infographic'
/**
 * The publish dialog's presentation checkbox, from library.presentationOffer: null when there is none to send; ticked
 * by default only when the presentation is already published (an unpublished deck is never sent unless ticked).
 * → { label, checked } | null
 */
export function presentationChoice(offer) {
  const deck = offer?.presentation
  if (!deck) return null
  const steps = Number(deck.steps) || 0
  return { label: `Include your presentation (${steps} ${steps === 1 ? 'step' : 'steps'})`, checked: deck.published === true }
}

/** The publish dialog's starting fields for a slate or presentation. */
export function publishDefaults({ kind, name = '', description = '', libraryOrigin = null } = {}) {
  return {
    kind,
    title: wholeWords(name, LIBRARY_LIMITS.title),
    summary: wholeWords(description, LIBRARY_LIMITS.summary),
    description: '',
    note: '',
    basedOn: libraryOrigin?.title || null,
  }
}

/** The submit input from the dialog's fields: empty optional fields left out. */
export function publishInput(fields, { shareId }) {
  return {
    kind: fields.kind, shareId,
    title: fields.title.trim(), summary: fields.summary.trim(),
    ...(fields.description.trim() && { description: fields.description.trim() }),
    ...(fields.note.trim() && { note: fields.note.trim() }),
    ...(offersPresentation(fields.kind) && typeof fields.withPresentation === 'boolean' && { withPresentation: fields.withPresentation }),
  }
}

/**
 * The credit a slate made from the library carries (its libraryOrigin), as the licence asks: whose work it is
 * and where it came from. → { text, href } or null. A slate or presentation is a copy; a component is a board added
 * from the library.
 */
export function originCredit(origin) {
  if (!origin?.itemId || !origin.title) return null
  const by = origin.authorName ? ` by ${origin.authorName}` : ''
  const text = origin.kind === 'component' ? `${origin.title}${by}, from the library` : `Copy of ${origin.title}${by}`
  return { text, href: `/library/${encodeURIComponent(origin.itemId)}` }
}
