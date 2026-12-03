// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Agent places in the browser (scratchpad spec "Agent places", slice 1): what the server's places.list
// entries look like once read, the words a row and a card say, and the steps of an entry's card.
// Pure (no Meteor, no React), so the tests drive it directly.
//
// An entry, as this file hands it on:
//   { id, place, label, icon, agentId, connectionId, state, cost, hint, sends, lands, then, formats,
//     oneClick, client }
//   state: 'ready' | 'needs-see' | 'invite' | 'connect' | 'paused'
//   oneClick: the person's own save to their own account (owner decision 1): runs on the click, with an
//     audit row on the server, no card. Every other entry opens a card and waits for Approve.

export const STATES = Object.freeze(['ready', 'needs-see', 'invite', 'connect', 'paused'])
// Which states slice 1 shows. 'connect' rows (Connect X) come with the discover rows; 'paused' bindings
// with custom servers. Neither has a control here yet, so neither shows (no dead controls).
export const SHOWN = Object.freeze(['ready', 'needs-see', 'invite'])
const ORDER = { ready: 0, 'needs-see': 1, invite: 2, connect: 3, paused: 4 }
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
    connectionId: text(raw.connectionId, 60) || null,
    state,
    cost: text(raw.costWords ?? raw.cost, 160),
    hint: text(raw.hint, 80),
    sends: text(raw.sendsWords ?? raw.sends, 300),
    lands,
    then: text(raw.then, 30) || null,
    formats: Array.isArray(raw.formats) ? raw.formats.map((v) => text(v, 20)).filter(Boolean) : [],
    oneClick: raw.oneClick === true,
    client: text(raw.client, 40) || null,
  }
}

/** The entries one place shows, in the order it shows them: ready, then needs-see, then invite; the server's order within each. */
export function placeEntries(list, place) {
  const read = (Array.isArray(list) ? list : []).map(readEntry).filter(Boolean)
  return read
    .map((entry, i) => ({ entry, i }))
    .filter(({ entry }) => entry.place === place && SHOWN.includes(entry.state))
    .sort((a, b) => ORDER[a.entry.state] - ORDER[b.entry.state] || a.i - b.i)
    .map(({ entry }) => entry)
}

/** The small grey words under a row: what it costs, else the server's hint, else what it needs first. */
export function rowHint(entry) {
  if (entry.state === 'needs-see' || entry.state === 'invite') return entry.cost || 'Asks what it may see first'
  return entry.cost || entry.hint || ''
}

/** Where the result lands, in the card's words. */
export function landsWords(entry) {
  const step = entry.then === 'present-step' || entry.lands.includes('present-step')
  if (entry.lands.includes('embed-note')) return `A note on the slate showing it in place${step ? ', which you can add as a step' : ''}.`
  if (entry.lands.includes('link-note')) return `A linked note beside the slate${step ? ', which you can add as a step' : ''}.`
  if (entry.lands.includes('file')) return 'A file in your account there, with its link here.'
  return 'Its link, here.'
}

/** The card's lines before it is approved (everything shown is Slatebox's words or the server's checked words). */
export function cardLines(entry, card = null) {
  const preview = card?.preview || {}
  const lines = []
  const sends = entry.sends || (preview.body ? `The text of this slate as it reads now (${preview.body.length.toLocaleString('en-US')} characters).` : '')
  if (sends) lines.push({ key: 'sends', label: 'Sends', text: sends + (preview.title ? ` Title: "${text(preview.title, 120)}"` : '') })
  if (entry.cost) lines.push({ key: 'cost', label: 'Cost', text: entry.cost })
  lines.push({ key: 'lands', label: 'Lands', text: landsWords(entry) })
  return lines
}

// ---------- the card's steps ----------
// see (needs-see / invite: choose what it may see) -> making (asking the server for the card) -> card
// (waiting: Decline / Approve) -> sending (approved, the change is being made) -> done (its link, the
// linked note, Add as step) | failed | declined.
export const STEPS = Object.freeze(['see', 'making', 'card', 'sending', 'done', 'failed', 'declined', 'added'])

export function firstStep(entry) {
  return entry.state === 'needs-see' || entry.state === 'invite' ? { step: 'see', sees: null } : { step: 'making' }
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
      return { ...state, step: event.card?.state === 'done' ? 'done' : 'card', card: event.card }
    case 'result':
      return { ...state, step: 'done', result: event.result }
    case 'approve':
      return state.step === 'card' ? { ...state, step: 'sending' } : state
    case 'card': {
      const card = event.card
      if (!card) return state
      if (card.state === 'done' && (card.link || !card.following)) return { ...state, step: 'done', card }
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

/** The format words a one-click save's picker shows. */
export const FORMAT_WORDS = Object.freeze({ png: 'PNG', pdf: 'PDF', slate: 'Slate file', slatebox: 'Slate file', svg: 'SVG' })
