// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// live.* as registry actions, called by the app's Listen to a call (DDP). live.status says whether
// this person may start listening here and why not; live.usage is their month of listening minutes.
// Guests may ask, so they are told to sign up rather than refused. Reads keep no activity log entry
// (the registry refuses an audit spec on a read). live.open hands out a ticket for the listen socket
// (open.mjs): a person only, never a token or a guest; the session it opens records
// live.session.started at hello (session.mjs), not here, since a ticket that is never used starts nothing.
// live.undo and live.catchUp change the agent's updates to the slate (pipeline.mjs): only the person
// who started the session, from any server (the receipts and the ledger are in the database).
import { defineAction } from '/server/actions/registry.mjs'
import { problem } from '/server/actions/errors.mjs'
import { MESSAGE_CODES } from '../../common/live/words.mjs'
import { BROWSER_SOURCES, LIVE_PATH } from '../../common/live/protocol.mjs'
import { LIVE_PLANS } from './entitlement.mjs'
import { LiveError } from './open.mjs'

const obj = (properties, required = []) => ({ type: 'object', properties, required, additionalProperties: false })
const open = (properties) => ({ type: 'object', properties, additionalProperties: true })
const minutes = { type: ['integer', 'null'], minimum: 0 }
const plan = { type: ['string', 'null'], enum: [...LIVE_PLANS, null] }
const base = { toolset: 'live', principals: ['person', 'guest'], mounts: { ddp: true }, kind: 'read' }

const ID = { type: 'string', minLength: 1, maxLength: 128, pattern: '^[A-Za-z0-9_-]+$' }

const SESSION_ID = { type: 'string', minLength: 1, maxLength: 80, pattern: '^[A-Za-z0-9_:-]+$', description: 'The listening session, as ready.sessionId gave it.' }
const update = open({
  ok: { type: 'boolean' }, receiptId: { type: ['string', 'null'] }, summary: { type: 'string' },
  counts: open({ added: { type: 'integer' }, updated: { type: 'integer' }, removed: { type: 'integer' } }),
  code: { type: 'string' }, message: { type: 'string' },
})
// A refusal said as an answer the browser shows (ok false, the code and the sentence), not an error:
// agents paused on the slate is a moment, not a failure.
const UPDATE_STATUS = { not_found: 404 }

/** The actions, over a getter for the running services (set at server start): { status, usage, open, undo, catchUp }. */
export function liveActions(service) {
  const call = (fn) => async (principal, input, ctx) => ({ status: 200, body: await fn(service(), principal, input, ctx) })
  return [
    defineAction({
      ...base,
      id: 'live.status',
      title: 'Listening to calls: can it start',
      description: 'Whether you may let the Slatebox agent listen to a call here (on shareId\'s slate, when given): available, your plan (self-host, pro or business), the listening minutes left this month and the month\'s amount (null where minutes are not counted), a Business team\'s pool, and when not available a code and the sentence to show. zoom says which Zoom pieces are turned on on this server.',
      input: obj({ shareId: { type: 'string', minLength: 1, maxLength: 80, description: 'The slate\'s share id, as in its address.' } }),
      output: open({
        available: { type: 'boolean' }, plan, minutesLeft: minutes, minutesPerMonth: minutes,
        pool: open({ members: { type: 'integer' }, minutesUsed: { type: 'integer' }, yourMinutes: { type: 'integer' } }),
        code: { type: 'string', enum: MESSAGE_CODES }, message: { type: 'string' }, lapsed: { type: 'boolean' },
        zoom: obj({ rtms: { type: 'boolean' }, panel: { type: 'boolean' }, import: { type: 'boolean' } }, ['rtms', 'panel', 'import']),
      }),
      handler: call((s, p, i, ctx) => s.status(p, { shareId: i.shareId ?? null }, ctx)),
    }),
    defineAction({
      ...base,
      id: 'live.usage',
      title: 'Listening to calls: this month',
      description: 'Your listening minutes this month (UTC): the month, your plan, whether minutes are counted here, the month\'s amount, used and left, and for a Business team your own share of its pool.',
      input: obj({}),
      output: open({
        month: { type: 'string' }, plan, metered: { type: 'boolean' }, minutesPerMonth: minutes, minutesUsed: minutes, minutesLeft: minutes,
        yourMinutes: minutes, members: { type: 'integer' }, code: { type: 'string' },
      }),
      handler: call((s, p) => s.usage(p)),
    }),
    defineAction({
      id: 'live.open',
      title: 'Listening to calls: start',
      description: `A single-use ticket (60 seconds) for the listen socket at ${LIVE_PATH}, to let the Slatebox agent listen to a call and build this slate from it as you. Name the slate by slateId or shareId; source is where the audio comes from (${BROWSER_SOURCES.join(' or ')}). You need to be able to edit the slate; the same checks as live.status run first.`,
      toolset: 'live',
      kind: 'write',
      changesNoSlate: true,
      principals: ['person'],
      mounts: { ddp: true },
      input: obj({ slateId: ID, shareId: ID, source: { type: 'string', enum: [...BROWSER_SOURCES] } }, ['source']),
      output: open({ ticket: { type: 'string' }, expiresAt: { type: 'string' }, path: { type: 'string' }, v: { type: 'integer' }, source: { type: 'string' }, slateId: { type: 'string' } }),
      audit: { inside: 'the session records live.session.started at hello (enterprise/server/live/session.mjs), not when a ticket is handed out' },
      handler: async (principal, input) => {
        try {
          const out = await service().open(principal, input)
          return { status: 200, body: { ...out, expiresAt: new Date(out.expiresAt).toISOString() } }
        } catch (error) {
          if (error instanceof LiveError) throw problem(error.status, error.code, error.message)
          throw error
        }
      },
    }),
    defineAction({
      id: 'live.undo',
      title: 'Listening to calls: undo the agent\'s last update',
      description: 'Takes back the newest update the Slatebox agent saved to the slate from this listening session that is not undone yet: one window of the call, one undo (each of its saves taken back with slates.undo, as the agent). What it added is not added again. Only the person who started the session may. While people paused agents on the slate, it answers ok false with code agents_paused and the sentence to show; nothing_to_undo when every update is undone.',
      toolset: 'live',
      kind: 'write',
      principals: ['person'],
      mounts: { ddp: true },
      input: obj({ sessionId: SESSION_ID }, ['sessionId']),
      output: update,
      audit: { inside: 'slates.undo records the undo on the slate, as every saved edit is recorded (the save core)' },
      handler: async (principal, input) => {
        const out = await service().undo({ sessionId: input.sessionId, userId: principal.userId })
        if (UPDATE_STATUS[out.code]) throw problem(UPDATE_STATUS[out.code], out.code, out.message)
        return { status: 200, body: out }
      },
    }),
    defineAction({
      id: 'live.catchUp',
      title: 'Listening to calls: catch up after agents were paused',
      description: 'After people resumed agents on the slate, saves what the Slatebox agent heard while they were paused, as one update (undo takes it back). Only the person who started the session may. Answers ok false with code agents_paused while agents are still paused.',
      toolset: 'live',
      kind: 'write',
      principals: ['person'],
      mounts: { ddp: true },
      input: obj({ sessionId: SESSION_ID }, ['sessionId']),
      output: update,
      audit: { inside: 'slates.applyOperations records the save on the slate (the save core)' },
      handler: async (principal, input) => {
        const out = await service().catchUp({ sessionId: input.sessionId, userId: principal.userId })
        if (UPDATE_STATUS[out.code]) throw problem(UPDATE_STATUS[out.code], out.code, out.message)
        return { status: 200, body: out }
      },
    }),
  ]
}
