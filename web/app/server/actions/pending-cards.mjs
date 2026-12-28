// An agent's handoff for a step only its person may take. slates.attest (sign off a version) and evidence.send
// (send a signed-off version to a compliance tool) are person-only: a sign-off is the person's own word, and a
// send is an outward write. So an agent cannot run them; it asks instead. signoffs.request and evidence.request
// queue a card for its person in Ask Slatebox on that slate and answer { pending, cardId, url }: the agent shows
// the link, the person opens the slate and their own click on the card signs or sends. pendingCards.list and
// pendingCards.resolve are the app's side (the cards waiting, and the person answering one).
import { defineAction } from './registry.mjs'
import { problem } from './errors.mjs'
import { shareIdInput } from './slate-schemas.mjs'
import { loadSlate, loadSlateForCaller } from './slate-access.mjs'
import { STILL_HIDDEN, questionsNotice } from '../../imports/api/common/sign-off-words.mjs'
import { waitingNotes } from '../../imports/api/common/waiting-notes.mjs'

const cardIdInput = { type: 'string', minLength: 6, maxLength: 40, pattern: '^[A-Za-z0-9]+$' }
const handoffOut = {
  type: 'object',
  properties: {
    pending: { type: 'boolean', description: 'Always true: nothing was signed or sent. The person does it on the card.' },
    cardId: { type: 'string' },
    url: { type: 'string', description: 'The slate, with the card open in Ask Slatebox. Show it to the person.' },
    notice: { type: 'string', description: 'What the person reads on a sign-off card before they sign, when a board on the slate still hides some notes. Tell them.' },
  },
  required: ['pending', 'cardId', 'url'],
}

const storeOf = (deps) => {
  if (!deps.pendingCards) throw problem(503, 'unavailable', 'Cards for your person are not available on this server.')
  return deps.pendingCards
}

async function queue(kind, principal, slate, fields, deps) {
  try {
    return await storeOf(deps).queue({ kind, slate, userId: principal.userId, by: { tokenId: principal.tokenId, name: principal.tokenName }, fields })
  } catch (error) {
    if (error?.code === 'too_many_pending') throw problem(429, 'too_many_pending', error.message)
    throw error
  }
}

export const signoffsRequest = defineAction({
  id: 'signoffs.request',
  title: 'Ask your person to sign off',
  description:
    'Ask your person to sign off a slate (mark this version reviewed). Only a person signs off (slates.attest is person-only), so this signs nothing: it puts a Sign off card in their Ask Slatebox on the slate and answers { pending: true, cardId, url }. Show them the url. note: what they reviewed, as a suggestion they can change. The same request again answers the card already waiting.',
  toolset: 'signoffs',
  kind: 'write',
  changesNoSlate: true,
  idempotency: 'optional',
  scope: 'slates:write',
  principals: ['agent'],
  mounts: { http: { method: 'POST', path: '/slates/{shareId}/signoffs/request', operationId: 'requestSignOff' } },
  tool: { name: 'request_sign_off', title: 'Ask the person to sign off a slate', description: 'Put a Sign off card in the person\'s Ask Slatebox on a slate, for them to mark it reviewed with their own click. Returns the link to show them; nothing is signed until they do.' },
  input: {
    type: 'object',
    properties: { shareId: shareIdInput, note: { type: 'string', maxLength: 500, description: 'What they reviewed, suggested. They can change it.' } },
    required: ['shareId'],
    additionalProperties: false,
  },
  output: handoffOut,
  load: loadSlate(true),
  async handler(principal, input, { deps, resource: slate }) {
    const queued = await queue('signoff', principal, slate, input.note ? { note: input.note } : {}, deps)
    // what the person will read on their card, for whoever asks them
    const { current } = await Promise.resolve(deps.attestations?.list(principal, { shareId: slate.shareId, limit: 1 })).catch(() => null) ?? {}
    const notice = [waitingNotes(slate).size ? STILL_HIDDEN : null, questionsNotice(current)].filter(Boolean).join(' ')
    return notice ? { ...queued, notice } : queued
  },
})

export const evidenceRequest = defineAction({
  id: 'evidence.request',
  title: 'Ask your person to send evidence',
  description:
    'Ask your person to send a slate\'s latest signed-off version to a compliance tool (Vanta, Drata, Sprinto and others: evidence.destinations lists them). Only a person sends (evidence.send is person-only, an outward write), so this sends nothing: it puts a Send card in their Ask Slatebox on the slate and answers { pending: true, cardId, url }. destination and target (where it goes in the tool) are filled in on the card, for them to check.',
  toolset: 'signoffs',
  kind: 'write',
  changesNoSlate: true,
  idempotency: 'optional',
  scope: 'slates:write',
  principals: ['agent'],
  mounts: { http: { method: 'POST', path: '/slates/{shareId}/evidence/request', operationId: 'requestEvidenceSend' } },
  tool: { name: 'request_evidence_send', title: 'Ask the person to send evidence', description: 'Put a Send card in the person\'s Ask Slatebox, to send a slate\'s signed-off version to a compliance tool with their own click. Returns the link to show them; nothing is sent until they do.' },
  input: {
    type: 'object',
    properties: {
      shareId: shareIdInput,
      destination: { type: 'string', minLength: 1, maxLength: 40, pattern: '^[a-z0-9-]+$', description: 'The compliance tool\'s id (evidence.destinations).' },
      target: { type: 'string', maxLength: 500, description: 'Where it goes in the tool: a control\'s id or its link.' },
    },
    required: ['shareId'],
    additionalProperties: false,
  },
  output: handoffOut,
  load: loadSlate(false),
  async handler(principal, input, { deps, resource: slate }) {
    const fields = { ...(input.destination && { destination: input.destination }), ...(input.target && { target: input.target }) }
    return queue('evidence', principal, slate, fields, deps)
  },
})

export const pendingCardsList = defineAction({
  id: 'pendingCards.list',
  title: 'Cards waiting for you',
  description: 'The cards your agents left for you on a slate (a sign-off, a send to a compliance tool), for Ask Slatebox to show. People only.',
  toolset: 'signoffs',
  kind: 'read',
  scope: 'slates:read',
  principals: ['person'],
  mounts: { ddp: true },
  input: { type: 'object', properties: { shareId: shareIdInput }, required: ['shareId'], additionalProperties: false },
  output: {
    type: 'object',
    properties: { cards: { type: 'array', items: { type: 'object', properties: { cardId: { type: 'string' }, kind: { type: 'string' }, by: { type: 'string' }, fields: { type: 'object' }, createdAt: { type: 'string' } }, required: ['cardId', 'kind'] } } },
    required: ['cards'],
  },
  load: loadSlateForCaller(false, { byProjectLink: true }),
  async handler(principal, _input, { deps, resource: slate }) {
    return { cards: await storeOf(deps).list({ slate, userId: principal.userId }) }
  },
})

export const pendingCardsResolve = defineAction({
  id: 'pendingCards.resolve',
  title: 'Answer a card',
  description: 'Mark a card your agent left for you answered (done) or set aside (dismissed), so it no longer shows. It signs and sends nothing itself. People only.',
  toolset: 'signoffs',
  kind: 'write',
  changesNoSlate: true,
  idempotency: 'optional',
  scope: 'slates:read',
  principals: ['person'],
  mounts: { ddp: true },
  input: { type: 'object', properties: { cardId: cardIdInput, outcome: { type: 'string', enum: ['done', 'dismissed'] } }, required: ['cardId', 'outcome'], additionalProperties: false },
  output: { type: 'object', properties: { cardId: { type: 'string' }, resolved: { type: 'boolean' } }, required: ['cardId', 'resolved'] },
  async handler(principal, input, { deps }) {
    return { cardId: input.cardId, resolved: await storeOf(deps).resolve({ cardId: input.cardId, userId: principal.userId, outcome: input.outcome }) }
  },
})

export default [signoffsRequest, evidenceRequest, pendingCardsList, pendingCardsResolve]
