// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Agent places in the browser (slice 1): what the server's places.list entries look like once read,
// the words a row and a card say, and the steps of an entry's card.
// Pure (no Meteor, no React), so the tests drive it directly.
//
// An entry, as this file hands it on:
//   { id, place, label, icon, agentId, cardId, system, connectionId, state, cost, hint, sends, lands, then,
//     formats, runs, action, oneClick, client }
//   state: 'ready' | 'needs-see' | 'invite' | 'connect' | 'paused' | 'unset'
//   runs: 'card' (places.run makes a card that waits for Approve), 'action' (a built-in action into the
//     person's own account, run from their own click: action names it), 'person' (only a person's click),
//     'ask' (a custom agent's place its person kept: opens Ask Slatebox replying to that agent, agentId)
//   oneClick: the person's own save to their own account (owner decision 1): runs on the click, with an
//     audit row on the server, no card. Every other entry opens a card and waits for Approve: a 'card'
//     entry's card is the server's record; an 'action' entry's card is shown here, and Approve runs it.

import { hrefFor, tileIdOf } from '../../common/integrations-overview.mjs'

export const STATES = Object.freeze(['ready', 'needs-see', 'invite', 'connect', 'paused', 'unset'])
// Which states show. 'connect' rows ("Connect Gamma": at most the place's discover count, from the server)
// open that agent's page on Integrations and can be dismissed; 'paused' bindings come with custom servers
// and have no control here yet, so they do not show (no dead controls). 'unset' rows (a built-in
// integration this server has not set up, such as Canva) say so in their hint and lead nowhere.
export const SHOWN = Object.freeze(['ready', 'needs-see', 'invite', 'connect', 'unset'])
export const RUNS = Object.freeze(['card', 'action', 'person', 'ask'])
const ORDER = { ready: 0, 'needs-see': 1, invite: 2, connect: 3, unset: 3, paused: 4 }
export const LABEL_MAX = 40
export const SEES = Object.freeze(['selection', 'slate'])

const text = (value, max = 200) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '')

/**
 * One server entry, read the same way whichever shape it came in: the spec's
 * { entryId, state, costWords, sendsWords } or the first wire shape { id, needsConnect, needsSee, cost }.
 * Anything without an id, a place or a label is dropped (null).
 */
export function readEntry(raw) {
  if (!raw || typeof raw !== 'object') return null
  const id = text(raw.entryId ?? raw.id, 120)
  const place = text(raw.place, 60)
  const label = text(raw.label, LABEL_MAX)
  if (!id || !place || !label) return null
  // A custom agent's kept place asks that agent: without the agent on this slate (agentId), or not ready, it is no row.
  if (raw.runs === 'ask' && (!text(raw.agentId, 60) || (raw.state ?? 'ready') !== 'ready')) return null
  const state = STATES.includes(raw.state) ? raw.state
    : raw.needsConnect ? 'connect'
      : raw.needsInvite ? 'invite'
        : raw.needsSee ? 'needs-see'
          : 'ready'
  const lands = Array.isArray(raw.lands) ? raw.lands.map((v) => text(v, 30)).filter(Boolean) : text(raw.lands, 30) ? [text(raw.lands, 30)] : []
  return {
    id,
    place,
    label,
    icon: text(raw.icon ?? raw.card ?? raw.agentId, 60) || null,
    agentId: text(raw.agentId, 60) || null,
    cardId: text(raw.cardId ?? raw.icon ?? raw.agentId, 60) || null,
    system: text(raw.system, 40),
    verb: text(raw.verb, 20) || null,
    connectionId: text(raw.connectionId, 60) || null,
    state,
    cost: text(raw.costWords ?? raw.cost, 160),
    hint: text(raw.hint, 80),
    sends: text(raw.sendsWords ?? raw.sends, 300),
    lands,
    then: text(raw.then, 30) || null,
    formats: Array.isArray(raw.formats) ? raw.formats.map((v) => text(v, 20)).filter(Boolean) : [],
    runs: RUNS.includes(raw.runs) ? raw.runs : 'card',
    action: typeof raw.action === 'string' && /^[a-z][A-Za-z0-9]*(\.[a-z][A-Za-z0-9]*){1,3}$/.test(raw.action) ? raw.action : null,
    oneClick: raw.oneClick === true,
    client: text(raw.client, 40) || null,
    pick: typeof raw.pick === 'string' && /^[a-z][A-Za-z0-9]*(\.[a-z][A-Za-z0-9]*){1,3}$/.test(raw.pick) ? raw.pick : null,
    // A catalog recipe (Library > Recipes): its install wizard, on this origin only.
    recipe: typeof raw.recipe === 'string' && /^[a-z0-9-]{1,40}$/.test(raw.recipe) ? raw.recipe : null,
    href: typeof raw.href === 'string' && /^\/recipes\/install\/[a-z0-9-]{1,40}$/.test(raw.href) ? raw.href : null,
  }
}

/**
 * What a click on a place row does, from the entry's own data (never its vendor):
 *   unset    says it is not set up here, goes nowhere      connect  its Integrations page, with a way back
 *   install  a catalog recipe's install wizard (Library > Recipes; the person turns it on there)
 *   import   an import that picks from a connected tool: the host's picker (Import a diagram, focused on it)
 *   oneClick the person's own one-click save              card     the entry's card, which waits for Approve
 *   ask      a custom agent's kept place: Ask Slatebox, replying to that agent (agentId)
 */
export function placeClick(entry) {
  if (!entry) return null
  if (entry.state === 'unset') return 'unset'
  if (entry.state === 'connect') return 'connect'
  // A custom agent's place its person kept: Ask Slatebox, replying to that agent (nothing runs from the row).
  if (entry.runs === 'ask') return 'ask'
  if (entry.recipe && entry.href) return 'install'
  if (entry.verb === 'import' && entry.action && entry.pick) return 'import'
  if (entry.oneClick && entry.state === 'ready') return 'oneClick'
  return 'card'
}

/** A place's rows without the ones the host already draws with its own component (omit: entry ids). */
export const withoutOwn = (entries, omit = []) => {
  const skip = new Set(Array.isArray(omit) ? omit : [])
  return (Array.isArray(entries) ? entries : []).filter((entry) => !skip.has(entry.id))
}

/**
 * The note menu's rows (note.menu, selection only): what can run on the notes selected now. Nothing shows with
 * nothing selected, and no Connect row ever shows there (its discover is 0).
 */
export const noteMenuRows = (entries, selection = []) => (Array.isArray(selection) && selection.length
  ? (Array.isArray(entries) ? entries : []).filter((entry) => entry.state !== 'connect' && entry.state !== 'unset')
  : [])

// The words above a place's list, where its host draws one (Import a diagram, Library > Recipes).
export const PLACE_LIST_WORDS = Object.freeze({
  'import.from': Object.freeze({ title: 'From your connected tools', about: 'Bring in what a tool you connected has. It comes in as notes you can edit.', open: 'Import' }),
  'library.recipe': Object.freeze({ title: 'For tools you connected', about: 'Recipes that keep a slate up to date from a tool you use. You pick, preview and turn each one on.', open: 'Set up' }),
  'make.picture': Object.freeze({ title: 'Make with an agent', about: 'A picture from a tool you connected, made from what you select.', open: 'Make' }),
})

/** The entries one place shows, in the order it shows them: ready, then needs-see, then invite; the server's order within each. */
export function placeEntries(list, place) {
  const read = (Array.isArray(list) ? list : []).map(readEntry).filter(Boolean)
  const connecting = new Set()
  return read
    .map((entry, i) => ({ entry, i }))
    .filter(({ entry }) => entry.place === place && SHOWN.includes(entry.state))
    .sort((a, b) => ORDER[a.entry.state] - ORDER[b.entry.state] || a.i - b.i)
    .map(({ entry }) => entry)
    // One Connect row per agent, however many of its entries this place has.
    .filter((entry) => {
      if (entry.state !== 'connect' && entry.state !== 'unset') return true
      const who = entry.cardId || entry.id
      if (connecting.has(who)) return false
      connecting.add(who)
      return true
    })
}

/** A row's words: its label, "Connect Gamma" for an agent not connected yet, or just "Canva" where it is not set up. */
export const rowLabel = (entry) => (entry.state === 'connect' ? `Connect ${entry.system || entry.label}`.slice(0, LABEL_MAX + 8) : entry.state === 'unset' ? entry.system || entry.label : entry.label)

/** A row that only says something (not set up on this server): nothing to run or connect. */
export const unsetRow = (entry) => entry?.state === 'unset'

/** The small grey words under a row: what it costs, else the server's hint, else what it needs first. */
export function rowHint(entry) {
  if (entry.state === 'connect') return 'Not connected yet'
  if (entry.state === 'unset') return entry.hint || 'Not set up on this server yet'
  if (entry.state === 'needs-see' || entry.state === 'invite') return entry.cost || 'Asks what it may see first'
  return entry.cost || entry.hint || ''
}

/** Where the result lands, in the card's words. */
export function landsWords(entry) {
  // A built-in action into the person's own account (a Google Doc, a deck): it opens there.
  // Saved to Export > Save to with its link noted back here (Canva): no file of its own there.
  if (entry.runs === 'action' && entry.place === 'export.saveTo' && entry.lands.includes('link-note'))
    return `In your own ${entry.system || 'account'}, opened in a new tab, with its link in a note on this slate.`
  if (entry.runs === 'action') return 'A file in your own account there, opened in a new tab.'
  const step = entry.then === 'present-step' || entry.lands.includes('present-step')
  // Shown in place: named by the entry's own data (its system and verb, e.g. a deck), never by vendor code.
  if (entry.lands.includes('embed-note')) {
    const what = entry.system ? `An embedded ${entry.system} ${entry.verb === 'deck' || entry.verb === 'doc' ? entry.verb : 'result'} on this slate` : 'A note on the slate showing it in place'
    return `${what}${step ? ', which you can add as a step' : ''}.`
  }
  if (entry.lands.includes('link-note')) return `A linked note beside the slate${step ? ', which you can add as a step' : ''}.`
  if (entry.lands.includes('file')) return 'A file in your account there, with its link here.'
  return 'Its link, here.'
}

/** The card's lines before it is approved (everything shown is Slatebox's words or the server's checked words). */
export function cardLines(entry, card = null) {
  const preview = card?.preview || {}
  const lines = []
  const sends = entry.sends || (preview.body ? `The text of this slate as it reads now (${preview.body.length.toLocaleString('en-US')} characters).` : '')
  const sentence = sends && !/[.!?]$/.test(sends) ? `${sends}.` : sends
  if (sends) lines.push({ key: 'sends', label: 'Sends', text: sentence + (preview.title ? ` Title: "${text(preview.title, 120)}"` : '') })
  if (entry.cost) lines.push({ key: 'cost', label: 'Cost', text: entry.cost })
  lines.push({ key: 'lands', label: 'Lands', text: landsWords(entry) })
  return lines
}

// ---------- a card's choices ----------

// Google Slides has two kinds of deck, and the card asks which: one slide of shapes and words to keep
// editing (made on the server from the slate), or a picture of each step of its presentation (drawn here).
const EDITABLE_SLIDES = Object.freeze({
  action: 'google.exportEditableSlides', client: null, formats: Object.freeze([]),
  sends: 'This slate as one slide you can edit: each note a shape with its words, its lines and photos. Lines are not attached to their notes, and fonts Google does not have are swapped.',
})

/** The kinds of Google Slides the Send to card offers ([] for any other entry; the Present menu makes the presentation). */
export const slidesChoices = (entry) => (entry?.action === 'google.exportSlides' && entry.place === 'export.saveTo'
  ? [{ value: 'editable', label: 'Editable: one slide of notes you can change' }, { value: 'pictures', label: 'Exact pictures: one slide per presentation step' }]
  : [])

/** The entry as its card's choice makes it: what is sent and the action the click runs. */
export const chosenEntry = (entry, choice = null) => (choice === 'editable' && slidesChoices(entry).length ? { ...entry, ...EDITABLE_SLIDES } : entry)

// ---------- the card's steps ----------
// see (needs-see / invite: choose what it may see) -> making (asking the server for the card) -> card
// (waiting: Decline / Approve) -> sending (approved, the change is being made) -> done (its link, the
// linked note, Add as step) | failed | declined.
export const STEPS = Object.freeze(['see', 'making', 'card', 'sending', 'done', 'failed', 'declined', 'added'])

export function firstStep(entry) {
  if (entry.state === 'needs-see' || entry.state === 'invite') return { step: 'see', sees: null }
  // A built-in action into the person's own account: the card is shown here first, and Approve runs it.
  if (entry.runs === 'action' && !entry.oneClick) return { step: 'card', local: true }
  return { step: 'making' }
}

/** Carried out: made, still being made (read again until it is), or no longer waited for, with why and where to look. */
const afterDone = (state, card) => {
  if (card.stopped) return { ...state, step: 'failed', card, message: card.stopped }
  return { ...state, step: card.following && !card.link ? 'sending' : 'done', card }
}

/**
 * The next step of an entry's card. events:
 *   choose { sees }   pick what it may see (never chosen for the person: sees starts null)
 *   allow             the choice is made: ask for the card
 *   carded { card }   the server made the waiting card
 *   result { result } the server did it at once (a one-click save) or the card was done
 *   approve           Approve pressed
 *   card { card }     the card's state as read again
 *   decline           Decline pressed (the card is declined)
 *   added { step }    Add as step done
 *   error { message }
 */
export function nextStep(state, event) {
  switch (event.type) {
    case 'choose':
      return state.step === 'see' && SEES.includes(event.sees) ? { ...state, sees: event.sees } : state
    case 'allow':
      return state.step === 'see' && state.sees ? { ...state, step: 'making' } : state
    case 'carded':
      return event.card?.state === 'done' ? afterDone(state, event.card) : { ...state, step: 'card', card: event.card }
    case 'result':
      return { ...state, step: 'done', result: event.result }
    case 'approve':
      return state.step === 'card' && (state.card || state.local) ? { ...state, step: 'sending' } : state
    case 'card': {
      const card = event.card
      if (!card) return state
      if (card.state === 'done') return afterDone(state, card)
      if (card.state === 'failed' || card.state === 'unclear') return { ...state, step: 'failed', card, message: card.error || 'It did not go through.' }
      if (card.state === 'declined') return { ...state, step: 'declined', card }
      return { ...state, card }
    }
    case 'decline':
      return { ...state, step: 'declined' }
    case 'added':
      return { ...state, step: 'added', stepNumber: event.step ?? null }
    case 'error':
      return { ...state, step: 'failed', message: text(event.message, 200) || 'That did not work. Try again.' }
    default:
      return state
  }
}

/** The card a run answered with: { cards: [card] } like ask_invited_agent, { card }, or { cardId }. */
export function cardOfRun(answer) {
  if (!answer || typeof answer !== 'object') return null
  if (Array.isArray(answer.cards) && answer.cards[0]) return answer.cards[0]
  if (answer.card && typeof answer.card === 'object') return answer.card
  if (typeof answer.cardId === 'string') return { cardId: answer.cardId, state: 'waiting' }
  return null
}

/** A one-click run's result ({ result: { link } } or { link }); null when the answer is a card instead. */
export function resultOfRun(answer) {
  if (!answer || typeof answer !== 'object' || cardOfRun(answer)) return null
  const result = answer.result && typeof answer.result === 'object' ? answer.result : answer
  const link = typeof result.link === 'string' ? result.link : typeof result.webViewLink === 'string' ? result.webViewLink : typeof result.url === 'string' ? result.url : null
  return { link: link && /^https:\/\//.test(link) ? link : null, nodeId: typeof result.nodeId === 'string' ? result.nodeId : null, say: text(answer.say ?? result.say, 200) }
}

/** A finished card's words. landed: { nodeId, link, opened }; opened: this page opened the result's tab itself. */
export function doneWords(entry, landed, say) {
  if (say) return say
  if (landed.nodeId) return entry?.lands?.includes('embed-note') ? 'Made. It is on the slate.' : 'Made. It is on the slate as a linked note.'
  if (landed.opened) return 'Done. It is open in a new tab.'
  return landed.link ? 'Done. Open it below.' : 'Done.'
}

/** The format words a one-click save's picker shows. */
export const FORMAT_WORDS = Object.freeze({ png: 'PNG', pdf: 'PDF', slate: 'Slate file', slatebox: 'Slate file', svg: 'SVG' })

/**
 * Export > Send to, one row per tool: an agent's entries grouped under it (Canva's design and graphic under
 * one Canva, Gamma's doc and webpage under one Gamma), and a one-click save's file choices each an item of
 * their own (Drive: PNG, PDF, Slate file). The Connect and not-set-up rows stand apart, for Connect more.
 * Each item's words drop the tool's name the row already says ("Canva design" under Canva is "Design").
 *   { groups: [{ key, label, icon, items: [{ key, entry, format, label }] }], connects: [entry] }
 */
function itemLabel(entry, format, tool) {
  const lower = entry.label.toLowerCase()
  const says = tool && (lower === tool.toLowerCase() || lower.startsWith(`${tool.toLowerCase()} `))
  const named = says ? entry.label.slice(tool.length).trim() : entry.label
  const name = named ? named[0].toUpperCase() + named.slice(1) : ''
  const file = format ? FORMAT_WORDS[format] || format : ''
  return [name, file].filter(Boolean).join(' · ') || entry.label
}

export function saveToGroups(entries) {
  const groups = []
  const byKey = new Map()
  const list = Array.isArray(entries) ? entries : []
  const connects = list.filter((entry) => entry.state === 'connect' || entry.state === 'unset')
  list.filter((entry) => !connects.includes(entry)).forEach((entry) => {
    const key = entry.cardId || entry.id
    if (!byKey.has(key)) {
      const group = { key, label: entry.system || entry.label, icon: entry.icon, items: [] }
      byKey.set(key, group)
      groups.push(group)
    }
    const group = byKey.get(key)
    const choices = entry.oneClick && entry.formats.length > 1 ? entry.formats : [null]
    choices.forEach((format) => {
      group.items.push({ key: format ? `${entry.id}:${format}` : entry.id, entry, format: format || undefined, label: itemLabel(entry, format, group.label) })
    })
  })
  return { groups, connects }
}

/**
 * Where a Connect row goes: that agent's page on Integrations, which connects it. With a way back (a
 * places.resumeStart token), Integrations brings the person back to this slate, into the entry's card.
 */
export function connectHref(entry, token = null) {
  const base = hrefFor({ open: tileIdOf(entry.cardId || '') })
  return token ? `${base}${base.includes('?') ? '&' : '?'}resume=${encodeURIComponent(token)}` : base
}

// The way back: Integrations reads the token (resume=), the slate reads the entry to open (place-entry=).
const TOKEN = /^[A-Za-z0-9_-]{32,64}$/
const ENTRY = /^[a-z0-9]{1,40}\.[a-z0-9-]{1,40}$/
const paramOf = (search, name) => {
  try { return new URLSearchParams(typeof search === 'string' ? search : '').get(name) } catch { return null }
}
/** The way-back token on an Integrations address, or null. */
export const resumeTokenOf = (search) => { const t = paramOf(search, 'resume'); return t && TOKEN.test(t) ? t : null }
/** The entry a slate opens into on arrival, or null. */
export const resumeEntryOf = (search) => { const e = paramOf(search, 'place-entry'); return e && ENTRY.test(e) ? e : null }
/** The slate address a way back lands on: the slate, opening the entry's card. */
export const slateResumeHref = ({ shareId, entryId, place = null }) => `/canvas/${encodeURIComponent(shareId)}?place-entry=${encodeURIComponent(entryId)}${place ? `&place=${encodeURIComponent(place)}` : ''}`
/** The address without the entry to open (once it is open, a reload does not open it again). */
export function withoutResumeEntry(href) {
  try {
    const url = new URL(href, 'https://x.invalid')
    url.searchParams.delete('place-entry')
    return url.pathname + (url.search || '') + (url.hash || '')
  } catch {
    return href
  }
}
/** How many hidden Connect rows a place's Show hidden offers: "Show 2 hidden". */
export const showHiddenLabel = (n) => (n > 0 ? `Show ${n} hidden` : '')

// A brand-new slate exists on the server only after the page's first save (about half a second after it
// opens). A place asked for in that moment answers "Slate not found" (404 not_found): that is "not ready
// yet", never an error to show and never an answer to keep. The list is asked again shortly, a few times.
export const NOT_READY_WAIT_MS = 700
export const NOT_READY_TRIES = 8

/** Whether a places.list refusal is the new slate not saved yet (404 not_found). */
export function slateNotReady(error) {
  const code = error?.error
  return code === 'not_found' || code === 404 || code === '404'
}

/**
 * What the place list does with one answer: { set } is the list to show (null: keep what is shown),
 * { retryInMs } asks again after that wait (null: not again). tries: how many not-ready answers so far.
 */
export function listStep(answer, tries = 0) {
  if (answer?.notReady) return { set: null, retryInMs: tries < NOT_READY_TRIES ? NOT_READY_WAIT_MS : null }
  return { set: { entries: answer?.entries || [], hidden: Number.isInteger(answer?.hidden) ? answer.hidden : 0 }, retryInMs: null }
}

/**
 * An import picker's state (ImportPicks: Import from Canva) from its pick action's answer
 * ({ connected, status, message?, designs }): loading, unset (not set up on this server: its message,
 * and no Connect), connect (again when a sign-in lapsed or the tool's tools changed; tool_off says which
 * tools to turn on), or ready with what to pick from.
 */
export function importPickState(answer, { loading = false } = {}) {
  if (!answer) return { kind: loading ? 'loading' : 'connect', message: null, again: false, items: [] }
  if (answer.status === 'not_configured')
    return { kind: 'unset', message: typeof answer.message === 'string' && answer.message ? answer.message : 'This isn\'t set up on this server yet.', again: false, items: [] }
  if (!answer.connected || answer.status === 'tool_off' || answer.status === 'unavailable')
    return { kind: 'connect', message: typeof answer.message === 'string' ? answer.message : null, again: answer.status === 'needs_sign_in' || answer.status === 'tools_changed', items: [] }
  const items = (Array.isArray(answer.designs) ? answer.designs : [])
    .filter((item) => item && typeof item.id === 'string' && item.id)
    .map((item) => ({ id: item.id, title: String(item.title || 'Untitled design').slice(0, 200), ...(typeof item.thumbnail === 'string' && /^https:\/\//.test(item.thumbnail) && { thumbnail: item.thumbnail }) }))
  return { kind: 'ready', message: null, again: false, items }
}

// ---------- Ask Slatebox's Save to card ("export to Canva"): the Export dialog's card, in the chat ----------

/**
 * What the chat's Save to card shows for a destination named in words, from places.saveTo (mode resolve:
 * { entry, others, connectUrl }) or its refusal:
 *   connect  not connected yet: the Connect card (the person connects it, their own consent)
 *   unset    not set up on this server: the Connect card's not-set-up state, nothing to click through
 *   place    the entry's own card (PlaceCard), the same one the Export dialog opens
 *   none     no Save to entry by that name: says what this slate can be saved to (offered)
 * others: the entries that match as well (Canva's graphic beside its design), as chips to switch to.
 */
export function saveToState(answer, refusal = null) {
  if (refusal) {
    const offered = Array.isArray(refusal?.details?.offered) ? refusal.details.offered.filter((v) => typeof v === 'string') : []
    return { kind: 'none', entry: null, others: [], offered, message: text(refusal?.reason || refusal?.message, 200) || 'That is not something this slate can be saved to.' }
  }
  const entry = readEntry(answer?.entry)
  if (!entry) return { kind: 'none', entry: null, others: [], offered: [], message: 'That is not something this slate can be saved to.' }
  const others = (Array.isArray(answer?.others) ? answer.others : []).map(readEntry).filter(Boolean).filter((e) => e.id !== entry.id && e.state === entry.state)
  if (entry.state === 'unset') return { kind: 'unset', entry, others: [], offered: [], message: rowHint(entry) }
  if (entry.state === 'connect' || entry.state === 'paused') return { kind: 'connect', entry, others: [], offered: [], connectUrl: typeof answer?.connectUrl === 'string' ? answer.connectUrl : connectHref(entry) }
  return { kind: 'place', entry: chatEntry(entry), others: others.map(chatEntry), offered: [] }
}

/**
 * An entry as the chat shows it: its card first, always (a Drive save the Export dialog runs on one click
 * shows its card here, and the person's click on it runs the same action).
 */
export const chatEntry = (entry) => (entry?.oneClick ? { ...entry, oneClick: false } : entry)

/**
 * What a person's click on an entry's card runs, in order: a built-in action into their own account draws
 * what it takes first where it names a browser step (render), then runs its own action (slates.saveToCanva,
 * google.saveToDrive, google.exportDoc, google.exportSlides; chosenEntry first where the card asks which kind); a change an agent makes (Gamma) makes its card
 * on the server ('card': placesApi.run), and Approve sends it ('approve': placesApi.approve).
 */
export function clickSteps(entry) {
  if (!entry) return []
  if (entry.runs === 'action' && entry.action) return [...(entry.client === 'render' ? ['render'] : []), entry.action]
  if (entry.runs === 'card') return ['card', 'approve']
  return []
}

/** A pending card from places.pending: { cardId, by, expiresAt, entry } with its entry read, or null. */
export function readPending(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.cardId !== 'string') return null
  const entry = readEntry(raw.entry)
  if (!entry || entry.runs !== 'action') return null
  return { cardId: raw.cardId, by: text(raw.by, 60) || 'An agent', expiresAt: text(raw.expiresAt, 40), format: text(raw.format, 20) || null, entry: chatEntry(raw.format && entry.formats.includes(raw.format) ? { ...entry, formats: [raw.format, ...entry.formats.filter((f) => f !== raw.format)] } : entry) }
}

/** The address that opens a pending card on its slate (?place-pending=), as the server writes it. */
export const pendingOf = (search) => { const c = paramOf(search, 'place-pending'); return c && /^h[A-Za-z0-9_-]{10,40}$/.test(c) ? c : null }

/** What an entry offering one file runs with when it names no browser step (Canva's design or graphic). */
export const plainArgs = (entry) => (entry?.formats?.length === 1 ? { format: entry.formats[0] } : {})

/**
 * What a built-in action into the person's own Google takes, drawn in the browser first (the 'render' step):
 * Docs the slate's picture (update: write over the Doc made last), Slides one picture per step of its
 * presentation, Drive the picture or PDF picked (nothing for the slate file: the server writes it).
 * draw(format) draws it ('png', 'pdf', 'slides').
 */
export async function renderArgs(entry, { format = null, choice = null, draw }) {
  if (entry.action === 'google.exportDoc') return { image: await draw('png'), ...(choice === 'update' && { update: true }) }
  if (entry.action === 'google.exportSlides') return { slides: await draw('slides') }
  if (!format || format === 'slate' || format === 'slatebox') return { format: 'slatebox' }
  return { format, data: await draw(format) }
}
