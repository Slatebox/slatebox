// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// live.* as registry actions, called by the app's Listen to a call (DDP). live.status says whether
// this person may start listening here and why not; live.usage is their month of listening minutes.
// Guests may ask, so they are told to sign up rather than refused. Reads keep no activity log entry
// (the registry refuses an audit spec on a read). live.open hands out a ticket for the listen socket
// (open.mjs): a person only, never a token or a guest; the session it opens records
// live.session.started at hello (session.mjs), not here, since a ticket that is never used starts nothing.
// live.undo, live.undoAll and live.catchUp change the agent's updates to the slate (pipeline.mjs),
// live.instruct steers it with a typed instruction (steering.mjs; by session, or by the slate the
// person is listening on), and live.optOut stops it hearing a speaker
// (optout-route.mjs): only the person who started the session, from any server (the receipts, the
// ledger and the opt-out roster are in the database).
// Privacy and switches: live.me.* (the person's own 'Let the agent listen in my calls'), live.team.*
// (Team settings: the team's owner and admins change them; team-settings.mjs), live.admin.* (Admin ›
// Listening to calls: server administrators; admin.mjs), live.transcript.get and .delete (the
// starter and their team's admins; transcripts.mjs) and live.sessions.list. Every change is in the
// activity log: live.settings.changed for a team's or the server's, live.transcript.deleted.
// Zoom (zoom/): live.zoom.prepare, .state and .stop for the side panel inside a meeting (zoom/panel.mjs),
// live.zoom.meetings (the person's recent meetings, to pick one) and live.zoom.import, a past meeting's
// transcript or Zoom's summary of it into the slate (zoom/import.mjs).
import { defineAction } from '/server/actions/registry.mjs'
import { problem } from '/server/actions/errors.mjs'
import { MESSAGE_CODES } from '../../common/live/words.mjs'
import { BROWSER_SOURCES, LIMITS, LIVE_PATH, PUSH_LIMITS, STEER_INTENT_NAMES } from '../../common/live/protocol.mjs'
import { LIVE_PLANS } from './entitlement.mjs'
import { LIVE_START_ENTRIES } from '/imports/api/common/growth.mjs'
import { LiveError } from './open.mjs'
import { liveEntries } from './audit.mjs'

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

// a refusal of the privacy and settings services, as the registry's problem
const guarded = (fn) => async (...args) => {
  try {
    return await fn(...args)
  } catch (error) {
    if (error instanceof LiveError) throw problem(error.status, error.code, error.message)
    throw error
  }
}
const people = { toolset: 'live', principals: ['person'], mounts: { ddp: true } }
// What was said on a call and the person's own Zoom are read by them, their own agents and their own tokens,
// never by an app connected to Slatebox (OAuth): granting an app live:read or live:write never lets it read
// transcripts, the calls list or reach into Zoom (as Miro: enterprise/server/miro/actions.mjs). Refused before
// anything is read or spent.
const ownOnly = (fn) => (s, p, ...rest) => {
  if (p?.oauth) throw new LiveError('connected_app_refused', 'Calls, transcripts and Zoom meetings are read only by you, your agents and your own tokens, not by apps connected to Slatebox.', 403)
  return fn(s, p, ...rest)
}
// a token's action that saves to the slate needs slates:write besides its live scope (alsoScopes says so; checked here)
const slatesWrite = (p, why) => {
  if (p.kind === 'agent' && !(p.scopes || []).includes('slates:write')) throw new LiveError('insufficient_scope', `This token also needs slates:write: ${why}.`, 403)
}
const ORG_ID = { type: 'string', minLength: 1, maxLength: 64, pattern: '^[A-Za-z0-9_-]+$' }
const teamSettings = open({
  enabled: { type: 'boolean' }, whoMayStart: { type: 'string' }, starters: { type: 'array', items: { type: 'string' } },
  retentionDays: { type: 'integer' }, allowedProviders: { type: 'array', items: { type: 'string' } }, blockedDomains: { type: 'array', items: { type: 'string' } },
})
const teamView = open({ orgId: { type: 'string' }, settings: teamSettings, manager: { type: 'boolean' }, retentionMax: { type: 'integer' }, offered: { type: 'array', items: { type: 'string' } }, members: { type: 'array', items: { type: 'object' } } })
const adminView = open({ cloud: { type: 'boolean' }, on: { type: 'boolean' }, hold: { type: 'string' }, limits: open({}), retentionDays: { type: 'integer' }, zoom: open({}), provider: open({}), today: open({}) })

const undoneAll = open({
  ok: { type: 'boolean' }, count: { type: 'integer', minimum: 0 }, stoppedAt: { type: ['string', 'null'] }, code: { type: 'string' }, message: { type: 'string' },
})
const steered = open({
  ok: { type: 'boolean' }, intent: { type: 'string', enum: [...STEER_INTENT_NAMES] }, receiptId: { type: ['string', 'null'] }, summary: { type: 'string' },
  counts: open({}), code: { type: 'string' }, message: { type: 'string' },
})

/** The actions, over a getter for the running services (set at server start): { status, usage, open, undo, undoAll, catchUp, instruct, optOut, me, team, admin, transcripts }. */
export function liveActions(service) {
  const call = (fn) => async (principal, input, ctx) => ({ status: 200, body: await fn(service(), principal, input, ctx) })
  return [
    defineAction({
      ...base,
      id: 'live.status',
      title: 'Listening to calls: can it start',
      principals: ['person', 'guest', 'agent'],
      scope: 'live:read',
      mounts: { ddp: true, http: { method: 'GET', path: '/live/status', operationId: 'getLiveStatus' } },
      tool: { name: 'live_status', title: 'Check call listening', description: 'Check whether the Slatebox agent may listen to the person\'s calls here, and their listening minutes left this month.' },
      description: 'Whether you may let the Slatebox agent listen to a call here (on shareId\'s slate, when given): available, your plan (self-host, pro, business, education, or try: a free account\'s one try on Slatebox Cloud), the listening minutes left this month and the month\'s amount (null where minutes are not counted; with try, minutesLeft is what is left of the try and tryMinutes its length), a Business team\'s pool, tryMinutes beside needs-account or needs-confirmed-email (the try that signing up or confirming opens), and when not available a code and the sentence to show. zoom says which Zoom pieces are turned on for you on this server, and invite whether you can invite Slatebox into a Zoom meeting now: ready (open Slatebox from the Apps panel in the meeting; installUrl, when set, adds the app to Zoom), waiting (on Zoom\'s review of the Slatebox app: use Listen to a call with Zoom in a browser tab meanwhile) or off (this server has not set Zoom up).',
      input: obj({ shareId: { type: 'string', minLength: 1, maxLength: 80, description: 'The slate\'s share id, as in its address.' } }),
      output: open({
        available: { type: 'boolean' }, plan, minutesLeft: minutes, minutesPerMonth: minutes, tryMinutes: minutes,
        pool: open({ members: { type: 'integer' }, minutesUsed: { type: 'integer' }, yourMinutes: { type: 'integer' } }),
        code: { type: 'string', enum: MESSAGE_CODES }, message: { type: 'string' }, lapsed: { type: 'boolean' },
        gate: obj({ manager: { type: 'boolean' }, onTeam: { type: 'boolean' }, proOnSale: { type: 'boolean' }, proMinutes: { type: 'integer', minimum: 0 } }, ['manager', 'onTeam', 'proOnSale']),
        zoom: obj({ rtms: { type: 'boolean' }, panel: { type: 'boolean' }, import: { type: 'boolean' }, invite: { type: 'string', enum: ['ready', 'waiting', 'off'] }, installUrl: { type: ['string', 'null'] } }, ['rtms', 'panel', 'import', 'invite', 'installUrl']),
      }),
      handler: call((s, p, i, ctx) => s.status(p, { shareId: i.shareId ?? null }, ctx)),
    }),
    defineAction({
      ...base,
      id: 'live.startLink',
      title: 'Listening to calls: the link to start',
      principals: ['person', 'agent'],
      scope: 'live:read',
      mounts: { ddp: true, http: { method: 'GET', path: '/live/start-link', operationId: 'getLiveStartLink' } },
      tool: { name: 'live_start_link', title: 'Get the link to start Slatebox Live', description: 'Get the link that opens Listen to a call on a slate, for the person to start Slatebox Live (or invite it to a Zoom meeting) with their own click, and whether they may (entitled). It starts nothing: only the person starts listening.' },
      description: 'The link that opens a slate with Listen to a call ready (source zoom: on Invite Slatebox to a Zoom meeting), and whether you may start listening there now (entitled, as live.status says: your plan, minutes left, the team\'s switches). It starts nothing: the person opens the link, tells the room and presses Start. When not entitled, code and message say why, in the words live.status uses (a plan to get, a try to open).',
      input: obj({
        shareId: { type: 'string', minLength: 1, maxLength: 80, pattern: '^[A-Za-z0-9_-]+$', description: 'The slate\'s share id, as in its address.' },
        source: { type: 'string', enum: ['call', 'zoom'], description: 'call (the default): listen to a call in this browser. zoom: invite Slatebox to a Zoom meeting.' },
      }, ['shareId']),
      output: open({
        url: { type: 'string', description: 'The slate with Listen to a call open. The person presses Start there.' },
        entitled: { type: 'boolean' }, plan, minutesLeft: minutes,
        code: { type: 'string', enum: MESSAGE_CODES }, message: { type: 'string' }, startsOnClick: { type: 'boolean' },
      }),
      handler: call(async (s, p, i, ctx) => {
        const status = await s.status(p, { shareId: i.shareId }, ctx)
        const origin = ctx?.deps?.appOrigin?.() || ''
        const url = new URL(`/canvas/${i.shareId}?live=${i.source === 'zoom' ? 'zoom' : 'start'}`, origin || 'https://app.slatebox.com').href
        return {
          url, entitled: Boolean(status?.available), plan: status?.plan ?? null, minutesLeft: status?.minutesLeft ?? null, startsOnClick: true,
          ...(status?.code && { code: status.code }), ...(status?.message && { message: status.message }),
        }
      }),
    }),
    defineAction({
      ...base,
      id: 'live.usage',
      title: 'Listening to calls: this month',
      principals: ['person', 'guest', 'agent'],
      scope: 'live:read',
      mounts: { ddp: true, http: { method: 'GET', path: '/live/usage', operationId: 'getLiveUsage' } },
      tool: { name: 'live_usage', title: 'Read listening minutes', description: 'Read the person\'s listening minutes this month: the amount, used and left.' },
      description: 'Your listening minutes this month (UTC): the month, your plan, whether minutes are counted here, the month\'s amount, used and left, and for a Business team your own share of its pool.',
      input: obj({}),
      output: open({
        month: { type: 'string' }, plan, metered: { type: 'boolean' }, minutesPerMonth: minutes, minutesUsed: minutes, minutesLeft: minutes,
        yourMinutes: minutes, members: { type: 'integer' }, code: { type: 'string' }, tryMinutes: minutes,
      }),
      handler: call((s, p) => s.usage(p)),
    }),
    defineAction({
      id: 'live.open',
      title: 'Listening to calls: start',
      description: `A single-use ticket (60 seconds) for the listen socket at ${LIVE_PATH}, to let the Slatebox agent listen to a call and build this slate from it as you. Name the slate by slateId or shareId; source is where the audio comes from (${BROWSER_SOURCES.join(' or ')}). You need to be able to edit the slate, and to have told the room first (toldAt); the same checks as live.status run first.`,
      toolset: 'live',
      kind: 'write',
      changesNoSlate: true,
      principals: ['person'],
      mounts: { ddp: true },
      input: obj({
        slateId: ID, shareId: ID, source: { type: 'string', enum: [...BROWSER_SOURCES] },
        toldAt: { type: 'string', minLength: 10, maxLength: 40, description: 'When you told the room the agent is listening (Tell the room), as an ISO time: within the last two hours.' },
        meetingLink: { type: 'string', maxLength: 500, description: 'The call\'s address, when you have it (a team may not allow listening to some kinds of call).' },
        entry: { type: 'string', enum: [...LIVE_START_ENTRIES], description: 'Where in the app Start was pressed (dock: the slate\'s Listen to a call; huddle; zoom-invite: the + menu\'s Invite Slatebox to a Zoom meeting; new-tile: the start page\'s Turn a call into a slate), for Slatebox Cloud\'s first-party growth count. Optional.' },
      }, ['source', 'toldAt']),
      output: open({ ticket: { type: 'string' }, expiresAt: { type: 'string' }, path: { type: 'string' }, v: { type: 'integer' }, source: { type: 'string' }, slateId: { type: 'string' }, toldAt: { type: 'string' } }),
      audit: { inside: 'the session records live.session.started at hello (enterprise/server/live/session.mjs), not when a ticket is handed out' },
      handler: async (principal, input) => {
        try {
          const out = await service().open(principal, input)
          return { status: 200, body: { ...out, expiresAt: new Date(out.expiresAt).toISOString(), toldAt: new Date(out.toldAt).toISOString() } }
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
      id: 'live.undoAll',
      title: 'Listening to calls: undo everything from this call',
      description: 'Takes back every update the Slatebox agent saved to the slate from this listening session, newest first, each as the agent (notes with slates.undo, board cards with the edits that reverse them). It stops at the first update someone else changed something of since, which stays as they left it, and answers how many it took back (count) and where it stopped (stoppedAt). Boards the agent added stay on the slate, emptied of its cards. Only the person who started the session may. ok false with code agents_paused while people paused agents on the slate, nothing_to_undo when nothing is left.',
      toolset: 'live',
      kind: 'write',
      principals: ['person'],
      mounts: { ddp: true },
      input: obj({ sessionId: SESSION_ID }, ['sessionId']),
      output: undoneAll,
      audit: { inside: 'the pipeline records live.undone with how many updates it took back (enterprise/server/live/pipeline.mjs), and the save core records each save' },
      handler: async (principal, input) => {
        const out = await service().undoAll({ sessionId: input.sessionId, userId: principal.userId })
        if (UPDATE_STATUS[out.code]) throw problem(UPDATE_STATUS[out.code], out.code, out.message)
        return { status: 200, body: out }
      },
    }),
    defineAction({
      id: 'live.instruct',
      title: 'Listening to calls: tell the agent what to change',
      description: `Steers the Slatebox agent while it listens, in plain words (at most ${LIMITS.instruction} characters), such as "make pricing a pro/con", "group the venue notes", "rename the launch topic to Spring launch", "drop that note", "focus on hiring" or "stop on the budget". The agent reads it into one change (intent: ${STEER_INTENT_NAMES.join(', ')}) and saves it as one update that undo takes back. Name the session (sessionId), or the slate you are listening on (shareId). "Slatebox stop" and "Slatebox opt out" typed here are obeyed (the agent stops listening, or stops hearing you once it has heard you under your name) and never read as an instruction. Only the person who started the session may. ok false with the sentence to show when nothing changed.`,
      toolset: 'live',
      kind: 'write',
      principals: ['person'],
      mounts: { ddp: true },
      input: obj({ sessionId: SESSION_ID, shareId: ID, text: { type: 'string', minLength: 1, maxLength: LIMITS.instruction } }, ['text']),
      output: steered,
      audit: { inside: 'slates.applyOperations records the save on the slate (the save core); the instruction itself is never kept' },
      handler: async (principal, input) => {
        if (!input.sessionId && !input.shareId) throw problem(400, 'invalid_request', 'Name the listening session (sessionId) or the slate (shareId).')
        const out = await service().instruct(principal, input)
        if (UPDATE_STATUS[out.code]) throw problem(UPDATE_STATUS[out.code], out.code, out.message)
        return { status: 200, body: out }
      },
    }),
    defineAction({
      id: 'live.optOut',
      title: 'Listening to calls: stop hearing a speaker',
      description: 'Stops the Slatebox agent hearing one speaker of the call from now on (speaker: their label as the Listening bar lists it, a Zoom name or a "Speaker 2"): what they say is never folded into the slate or kept. What they said before stays. Only the person who started the session may; anyone in the call can also say "Slatebox opt out" or open the opt-out page.',
      toolset: 'live',
      kind: 'write',
      changesNoSlate: true,
      principals: ['person'],
      mounts: { ddp: true },
      input: obj({ sessionId: SESSION_ID, speaker: { type: 'string', minLength: 1, maxLength: LIMITS.speaker } }, ['sessionId', 'speaker']),
      output: open({ ok: { type: 'boolean' }, code: { type: 'string' }, message: { type: 'string' } }),
      audit: { inside: 'the session records live.optout with how many have opted out, never who (enterprise/server/live/session.mjs)' },
      handler: async (principal, input) => {
        const out = await service().optOut({ sessionId: input.sessionId, userId: principal.userId, speaker: input.speaker })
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
    // ---------- Zoom: the side panel inside a meeting, and a past meeting into a slate ----------
    defineAction({
      ...people,
      id: 'live.zoom.prepare',
      title: 'Listening to calls: start from inside Zoom',
      description: 'The side panel inside a Zoom meeting asks before Zoom shares the meeting\'s audio: listening inside Zoom is on here, Zoom\'s app context (appContext, from zoomSdk.getAppContext) names this meeting (meetingUuid), and the same checks as live.open pass (your plan, the team\'s switches, who may start it, edit rights on the slate, minutes left, a speech-to-text provider). The agent then waits two minutes for Zoom to start the stream; a paused or dropped call on the same slate carries on. timeZone (an IANA name) is how the slate says the time of a gap.',
      kind: 'write',
      changesNoSlate: true,
      input: obj({
        slateId: ID, shareId: ID,
        meetingUuid: { type: 'string', minLength: 1, maxLength: 128 },
        appContext: { type: 'string', minLength: 16, maxLength: 8192, description: 'zoomSdk.getAppContext()\'s context, as Zoom gives it.' },
        timeZone: { type: 'string', maxLength: 64 },
      }, ['meetingUuid', 'appContext']),
      output: open({ meetingUuid: { type: 'string' }, slateId: { type: 'string' }, shareId: { type: ['string', 'null'] }, plan, state: { type: 'string' }, resumed: { type: 'boolean' }, starterName: { type: ['string', 'null'] }, expiresAt: { type: 'string' } }),
      audit: { inside: 'the session records live.session.started once Zoom streams (enterprise/server/live/session.mjs), not when the panel asks' },
      handler: call(guarded((s, p, i) => {
        if ((i.slateId === undefined) === (i.shareId === undefined)) throw new LiveError('invalid', 'Name the slate to listen on, by its id or its share id.', 400)
        return s.zoom.prepare(p, i)
      })),
    }),
    defineAction({
      ...people,
      id: 'live.zoom.state',
      title: 'Listening to calls: inside Zoom now',
      description: 'What the side panel inside a Zoom meeting shows: state (none, waiting, listening, paused, dropped or ended), the slate, the session, minutes left, the speakers\' labels, the last update\'s summary, how many updates can be undone and why it ended. Never what was said. Only the person who started the agent in that meeting.',
      kind: 'read',
      input: obj({ meetingUuid: { type: 'string', minLength: 1, maxLength: 128 } }, ['meetingUuid']),
      output: open({ state: { type: 'string', enum: ['none', 'waiting', 'listening', 'paused', 'dropped', 'ended'] }, slateId: { type: 'string' }, shareId: { type: ['string', 'null'] }, sessionId: { type: ['string', 'null'] }, undoable: { type: 'integer' } }),
      handler: call(guarded((s, p, i) => s.zoom.state(p, i))),
    }),
    defineAction({
      ...people,
      id: 'live.zoom.stop',
      title: 'Listening to calls: pause or stop inside Zoom',
      description: 'The side panel\'s Pause (pause true: the call carries on when you start listening again, within 30 minutes) or Stop (the agent adds its recap). The server holding the stream takes it within seconds; the panel also asks Zoom to stop sharing the audio. Only the person who started the agent in that meeting.',
      kind: 'write',
      changesNoSlate: true,
      input: obj({ meetingUuid: { type: 'string', minLength: 1, maxLength: 128 }, pause: { type: 'boolean' } }, ['meetingUuid']),
      output: open({ ok: { type: 'boolean' }, state: { type: 'string' } }),
      audit: { inside: 'the session records live.session.ended when it stops (enterprise/server/live/session.mjs)' },
      handler: call(guarded((s, p, i) => s.zoom.stop(p, i))),
    }),
    defineAction({
      ...people,
      id: 'live.zoom.slates',
      title: 'Listening to calls: slates for a Zoom meeting',
      description: 'Your most recently saved slates (at most 10: name and share id), for the side panel inside a Zoom meeting to pick the one the agent builds.',
      kind: 'read',
      input: obj({}),
      output: open({ slates: { type: 'array', items: obj({ shareId: { type: 'string' }, name: { type: 'string' } }) } }),
      handler: call(guarded((s, p) => s.zoom.slates(p))),
    }),
    defineAction({
      ...people,
      id: 'live.zoom.importReady',
      title: 'Listening to calls: can a past Zoom meeting come in',
      description: 'Whether "Turn a past Zoom meeting into a slate" is on here (on) and your Zoom card is connected on Integrations (connected).',
      kind: 'read',
      principals: ['person', 'agent'],
      scope: 'live:read',
      mounts: { ddp: true, http: { method: 'GET', path: '/live/zoom/import-ready', operationId: 'getZoomImportReady' } },
      tool: { name: 'zoom_import_ready', title: 'Check Zoom meeting import', description: 'Check whether a past Zoom meeting can become a slate here: turned on, and the person\'s Zoom connected.' },
      input: obj({}),
      output: obj({ on: { type: 'boolean' }, connected: { type: 'boolean' } }, ['on', 'connected']),
      handler: call(guarded(ownOnly((s, p) => s.zoom.importReady(p)))),
    }),
    defineAction({
      ...people,
      id: 'live.zoom.meetings',
      title: 'Listening to calls: your recent Zoom meetings',
      description: 'Your Zoom meetings of the last 90 days (or those whose titles have the words in query), read through your own Zoom connection (the Zoom card on Integrations), for you to pick the one live.zoom.import builds: each one\'s uuid, meetingId, topic, startTime and minutes. Nothing is kept.',
      kind: 'read',
      openWorld: true,
      principals: ['person', 'agent'],
      scope: 'live:read',
      mounts: { ddp: true, http: { method: 'GET', path: '/live/zoom/meetings', operationId: 'listZoomMeetings' } },
      tool: { name: 'list_zoom_meetings', title: 'List the person\'s recent Zoom meetings', description: 'List the person\'s Zoom meetings of the last 90 days through their own Zoom connection, to pick one to turn into a slate.' },
      input: obj({ query: { type: 'string', maxLength: 200 } }),
      output: open({ meetings: { type: 'array', items: open({ uuid: { type: ['string', 'null'] }, meetingId: { type: ['string', 'null'] }, topic: { type: ['string', 'null'] }, startTime: { type: ['string', 'null'] }, minutes: { type: ['number', 'null'] } }) } }),
      handler: call(guarded(ownOnly((s, p, i) => s.zoom.meetings(p, i)))),
    }),
    defineAction({
      ...people,
      id: 'live.zoom.import',
      title: 'Listening to calls: turn a past Zoom meeting into a slate',
      description: 'The Slatebox agent reads a past Zoom meeting\'s transcript through your own Zoom connection (the Zoom card on Integrations) and builds the slate from it: a mind map, decisions, actions, open questions and a recap, each window one update that undo takes back. Name the meeting by uuid (as live.zoom.meetings gives it), by meetingId (its number or UUID), or give words from its title (query; none of them: your most recent meeting with a transcript). prefer: build from the transcript (the default; Zoom\'s meeting summary where there is none) or from the summary (the transcript where there is none); the answer\'s from says which. The slate: slateId or shareId. Counts a quarter of the meeting\'s minutes against your listening minutes on Slatebox Cloud.',
      kind: 'write',
      openWorld: true,
      idempotency: 'optional',
      principals: ['person', 'agent'],
      scope: 'live:write',
      alsoScopes: ['slates:write'],
      mounts: { ddp: true, http: { method: 'POST', path: '/live/zoom/import', operationId: 'importZoomMeeting' } },
      tool: { name: 'import_zoom_meeting', title: 'Turn a past Zoom meeting into a slate', description: 'Build a slate the person can edit from a past Zoom meeting\'s transcript, read through their own Zoom connection: a mind map, decisions, actions, open questions and a recap.' },
      input: obj({
        slateId: ID, shareId: ID,
        uuid: { type: 'string', minLength: 1, maxLength: 128 },
        meetingId: { type: 'string', minLength: 1, maxLength: 128 },
        query: { type: 'string', maxLength: 200 },
        prefer: { type: 'string', enum: ['transcript', 'summary'] },
      }),
      output: open({ ok: { type: 'boolean' }, sessionId: { type: 'string' }, updates: { type: 'integer' }, recap: { type: 'boolean' }, topic: { type: ['string', 'null'] }, minutes: { type: 'integer' }, shareId: { type: ['string', 'null'] }, from: { type: 'string', enum: ['transcript', 'summary'] }, code: { type: 'string' }, message: { type: 'string' } }),
      audit: { inside: 'the import records live.session.started and live.session.ended (source zoom.after), and the save core records each save' },
      handler: call(guarded(ownOnly((s, p, i) => {
        if (p.kind === 'agent' && !(p.scopes || []).includes('slates:write')) throw new LiveError('insufficient_scope', 'This token also needs slates:write: it builds a slate.', 403)
        if ((i.slateId === undefined) === (i.shareId === undefined)) throw new LiveError('invalid', 'Name the slate to build, by its id or its share id.', 400)
        return s.zoom.importMeeting(p, i)
      }))),
    }),
    defineAction({
      ...people,
      id: 'live.zoom.signInCode',
      title: 'Listening to calls: a code to sign in inside Zoom',
      description: 'A one-time code (10 minutes) that signs you in to Slatebox inside Zoom, where Google and some single sign-on providers do not work. Type it into Slatebox in the Zoom meeting\'s Apps panel; that Zoom user is then signed in as you inside Zoom for 90 days. Never give the code to anyone else. Not on a server that signs in with single sign-on only.',
      kind: 'write',
      changesNoSlate: true,
      input: obj({}),
      output: obj({ code: { type: 'string' }, expiresAt: { type: 'string' } }, ['code', 'expiresAt']),
      audit: { inside: 'using the code inside Zoom records live.zoom.paired (enterprise/server/live/meteor.js, the zoomPanel sign-in); the code itself is never kept, only its hash' },
      handler: call(guarded((s, p) => s.zoom.signInCode(p))),
    }),
    defineAction({
      ...people,
      id: 'live.zoom.forget',
      title: 'Listening to calls: sign out and forget this Zoom',
      description: 'Inside Zoom ("Not you? Sign out and forget this Zoom"): this Zoom user no longer signs in to Slatebox by itself, whichever accounts it was paired with. Needs Zoom\'s app context, so only Slatebox inside Zoom calls it; to remove a pairing from anywhere else use live.zoom.unpair.',
      kind: 'write',
      // Forgetting a Zoom user twice forgets it once: a retried call is safe.
      idempotency: 'optional',
      changesNoSlate: true,
      input: obj({ appContext: { type: 'string', minLength: 1, maxLength: 8000 } }, ['appContext']),
      output: obj({ forgotten: { type: 'boolean' } }, ['forgotten']),
      audit: { action: 'live.zoom.unpaired', target: () => liveEntries.zoomUnpaired({}).target, details: () => liveEntries.zoomUnpaired({ count: 1 }).details },
      handler: call(guarded((s, p, i) => s.zoom.forget(p, i))),
    }),
    defineAction({
      ...people,
      principals: ['person', 'agent'],
      mounts: { ddp: true, http: { method: 'GET', path: '/live/zoom/pairings', operationId: 'listZoomPairings' } },
      scope: 'profile:read',
      id: 'live.zoom.pairings',
      title: 'Listening to calls: where you are signed in inside Zoom',
      description: 'The Zoom accounts that sign in to Slatebox as you inside Zoom without asking (each paired by a code from your browser, for 90 days): an id, when it was paired and until when. Never the Zoom account\'s own id. Remove any you do not recognize with live.zoom.unpair. There is no way to make a pairing here: only a person typing a code inside Zoom does.',
      kind: 'read',
      input: obj({}),
      output: obj({ pairings: { type: 'array', items: obj({ id: { type: 'string' }, pairedAt: { type: ['string', 'null'] }, until: { type: ['string', 'null'] } }, ['id', 'pairedAt', 'until']) } }, ['pairings']),
      handler: call(guarded((s, p) => s.zoom.pairings(p))),
    }),
    defineAction({
      ...people,
      principals: ['person', 'agent'],
      mounts: { ddp: true, http: { method: 'POST', path: '/live/zoom/pairings/remove', operationId: 'removeZoomPairing' } },
      scope: 'profile:write',
      id: 'live.zoom.unpair',
      title: 'Listening to calls: remove a Zoom sign-in',
      description: 'Stops a Zoom account signing in to Slatebox as you inside Zoom: one pairing by its id from live.zoom.pairings, or every one with all true. That Zoom account then needs a new code from your browser. Recorded in the activity log.',
      kind: 'write',
      // Removing a pairing is idempotent (a removed pairing stays removed). Bound into the exec
      // client (an HTTP mount, agents allowed), so it must say so (server/actions/exec-binding.mjs).
      idempotency: 'optional',
      changesNoSlate: true,
      input: obj({ id: { type: 'string', minLength: 1, maxLength: 64, pattern: '^[a-f0-9]+$' }, all: { type: 'boolean' } }),
      output: obj({ removed: { type: 'integer', minimum: 0 } }, ['removed']),
      audit: { action: 'live.zoom.unpaired', target: () => liveEntries.zoomUnpaired({}).target, details: (_input, output) => liveEntries.zoomUnpaired({ count: Number.isInteger(output?.removed) ? output.removed : 0 }).details },
      handler: call(guarded((s, p, i) => {
        if (!i.all && !i.id) throw new LiveError('invalid', 'Name the pairing to remove by its id, or say all.', 400)
        return s.zoom.unpair(p, { id: i.id ?? null, all: i.all === true })
      })),
    }),
    // ---------- privacy and switches ----------
    defineAction({
      ...people,
      id: 'live.me.get',
      title: 'Listening to calls: my switch',
      description: 'Whether you let the Slatebox agent listen in your calls (listenInMyCalls). Off, nobody can start it as you.',
      kind: 'read',
      input: obj({}),
      output: obj({ listenInMyCalls: { type: 'boolean' } }, ['listenInMyCalls']),
      handler: call(guarded((s, p) => s.me.get(p))),
    }),
    defineAction({
      ...people,
      id: 'live.me.set',
      title: 'Listening to calls: change my switch',
      description: 'Let the Slatebox agent listen in your calls (listenInMyCalls true) or not (false: nobody can start it as you).',
      kind: 'write',
      changesNoSlate: true,
      input: obj({ listenInMyCalls: { type: 'boolean' } }, ['listenInMyCalls']),
      output: obj({ listenInMyCalls: { type: 'boolean' } }, ['listenInMyCalls']),
      audit: { off: "the person's own setting, not team activity" },
      handler: call(guarded((s, p, i) => s.me.set(p, i))),
    }),
    defineAction({
      ...people,
      id: 'live.team.get',
      title: 'Listening to calls: a team\'s choices',
      description: 'A team\'s choices for the Slatebox agent listening to calls (Team settings): whether it may, who may start it, how long transcripts are kept (0 to 30 days), the speech-to-text services allowed (empty: whichever this server uses) and the web domains whose calls it stays out of. Members of the team; manager says whether you may change them (the team\'s owner and admins, who also get the members to choose from).',
      kind: 'read',
      input: obj({ orgId: ORG_ID }, ['orgId']),
      output: teamView,
      handler: call(guarded((s, p, i) => s.team.get(p, i))),
    }),
    defineAction({
      ...people,
      id: 'live.team.set',
      title: 'Listening to calls: change a team\'s choices',
      description: 'Changes a team\'s choices for the Slatebox agent listening to calls: enabled, whoMayStart (everyone, admins or members, with starters), retentionDays (0 to 30; 0 keeps no transcript), allowedProviders and blockedDomains. Only the team\'s owner and admins. Recorded in the activity log.',
      kind: 'write',
      changesNoSlate: true,
      input: obj({
        orgId: ORG_ID, enabled: { type: 'boolean' }, whoMayStart: { type: 'string', enum: ['everyone', 'admins', 'members'] },
        starters: { type: 'array', maxItems: 500, items: { type: 'string', maxLength: 64 } },
        retentionDays: { type: 'integer', minimum: 0, maximum: 30 },
        allowedProviders: { type: 'array', maxItems: 10, items: { type: 'string', maxLength: 40 } },
        blockedDomains: { type: 'array', maxItems: 50, items: { type: 'string', maxLength: 253 } },
      }, ['orgId']),
      output: teamView,
      audit: {
        action: 'live.settings.changed',
        target: (input) => ({ type: 'team', id: input.orgId }),
        orgId: (input) => input.orgId,
        details: (_input, output) => (Number.isInteger(output?.retentionDays) ? { retentionDays: output.retentionDays } : {}),
      },
      handler: call(guarded((s, p, i) => s.team.set(p, i))),
    }),
    defineAction({
      ...people,
      id: 'live.admin.get',
      title: 'Listening to calls on this server',
      description: 'Admin › Listening to calls: the install switch, the hold, the longest call and calls at once per server, the most days transcripts are kept, the Zoom pieces and their status, the speech-to-text binding (in AI control), and today\'s minutes and calls; on Slatebox Cloud also the listening minutes of each plan, the daily budget and today\'s spend. Server administrators only.',
      kind: 'read',
      input: obj({}),
      output: adminView,
      handler: call(guarded((s, p) => s.admin.get(p))),
    }),
    defineAction({
      ...people,
      id: 'live.admin.set',
      title: 'Listening to calls on this server: change',
      description: 'Changes Admin › Listening to calls: on, hold (none, new-sessions or all), limits (sessionMinutes, perPod), retentionDays (0 to 30), zoom (rtms, panel, import: each can be turned off here; pilot: email addresses or account ids for whom rtms and panel are on before everyone, while Zoom reviews the app; installUrl: where Add Slatebox to Zoom goes, an https address on zoom.us, or null), and on Slatebox Cloud allowances (proMinutesPerMonth, businessMinutesPerSeatPerMonth, tryMinutes: a free account\'s one try, 0 to 120 minutes, 0 turns it off) and dailyBudgetMicros. Every server takes it within a minute. Server administrators only. Recorded in the server\'s activity log.',
      kind: 'write',
      changesNoSlate: true,
      input: obj({
        on: { type: 'boolean' }, hold: { type: 'string', enum: ['none', 'new-sessions', 'all'] },
        limits: obj({ sessionMinutes: { type: 'integer' }, perPod: { type: 'integer' } }),
        retentionDays: { type: 'integer', minimum: 0, maximum: 30 },
        zoom: obj({
          rtms: { type: 'boolean' }, panel: { type: 'boolean' }, import: { type: 'boolean' },
          pilot: { type: 'array', maxItems: 50, items: { type: 'string', minLength: 3, maxLength: 320 } },
          installUrl: { type: ['string', 'null'], maxLength: 500 },
        }),
        allowances: obj({ proMinutesPerMonth: { type: 'integer' }, businessMinutesPerSeatPerMonth: { type: 'integer' }, tryMinutes: { type: 'integer' } }),
        dailyBudgetMicros: { type: 'integer', minimum: 0 },
      }),
      output: adminView,
      audit: {
        action: 'live.settings.changed',
        target: () => ({ type: 'team', id: 'server', name: 'This server' }),
        scope: () => 'server',
        details: (_input, output) => ({ ...(Number.isInteger(output?.retentionDays) && { retentionDays: output.retentionDays }), ...(output?.changed && { reason: output.changed }) }),
      },
      handler: call(guarded((s, p, i) => s.admin.set(p, i))),
    }),
    defineAction({
      ...people,
      id: 'live.transcript.get',
      title: 'Listening to calls: a call\'s transcript',
      description: 'The transcript of a call the Slatebox agent listened to, while it is kept (the team\'s retention): each final line with its speaker label and when (ms from the start). Never anyone who opted out. The person who started the agent and their team\'s owner and admins.',
      kind: 'read',
      principals: ['person', 'agent'],
      scope: 'live:read',
      mounts: { ddp: true, http: { method: 'GET', path: '/live/sessions/{sessionId}/transcript', operationId: 'getLiveTranscript' } },
      tool: { name: 'get_call_transcript', title: 'Read a call\'s transcript', description: 'Read the kept transcript of a call the Slatebox agent listened to (the person started it, or they admin its team).' },
      input: obj({ sessionId: SESSION_ID }, ['sessionId']),
      output: open({ sessionId: { type: 'string' }, slate: open({}), startedAt: { type: ['string', 'null'] }, expiresAt: { type: ['string', 'null'] }, lines: { type: 'array', items: { type: 'object' } } }),
      handler: call(guarded(ownOnly((s, p, i) => s.transcripts.get(p, i)))),
    }),
    defineAction({
      ...people,
      id: 'live.transcript.delete',
      title: 'Listening to calls: delete a call\'s transcript',
      description: 'Deletes the transcript of a call now. The slate stays as it is. The person who started the agent and their team\'s owner and admins. Recorded in the activity log.',
      kind: 'write',
      changesNoSlate: true,
      input: obj({ sessionId: SESSION_ID }, ['sessionId']),
      output: open({ sessionId: { type: 'string' }, deleted: { type: 'integer' } }),
      audit: { inside: 'the transcripts service records live.transcript.deleted (enterprise/server/live/transcripts.mjs)' },
      handler: call(guarded((s, p, i) => s.transcripts.delete(p, i))),
    }),
    defineAction({
      ...people,
      id: 'live.sessions.list',
      title: 'Listening to calls: recent calls',
      description: 'The calls the Slatebox agent listened to, newest first (at most 50): yours, or with orgId your team\'s (its owner and admins). Each: who started it, when, the slate, minutes, where the audio came from, and whether a transcript is kept. Never what was said.',
      kind: 'read',
      principals: ['person', 'agent'],
      scope: 'live:read',
      mounts: { ddp: true, http: { method: 'GET', path: '/live/sessions', operationId: 'listLiveSessions' } },
      tool: { name: 'list_listened_calls', title: 'List the calls the agent listened to', description: 'List the calls the Slatebox agent listened to for the person (or their team, for its admins), newest first: never what was said.' },
      input: obj({ orgId: ORG_ID, limit: { type: 'integer', minimum: 1, maximum: 50 } }),
      output: open({ sessions: { type: 'array', items: { type: 'object' } } }),
      handler: call(guarded(ownOnly((s, p, i) => s.transcripts.list(p, i)))),
    }),
    // After the call (enterprise/server/live/tracked.mjs): its actions as a tracked table, sent to an issue
    // tracker as cards that wait for Approve, and the slate's calls as a memory with times to cite.
    defineAction({
      ...people,
      id: 'live.actions.list',
      title: 'Listening to calls: the slate\'s action items',
      description: 'Every action the Slatebox agent heard on this slate\'s calls (shareId), oldest call first: actionId, its words, the owner as said and the team member it names (ownerUserId, ownerName: only when exactly one fits), due (YYYY-MM-DD), status (todo, doing or done: the lane its card stands in on the Action items board; null when it has no card there), when in the call it was said, the call\'s start (meetingAt), and pushed (the tracker it was sent to and its card). trackers: the issue trackers invited on the slate that live.actions.push can send to. Never what was said word for word.',
      kind: 'read',
      principals: ['person', 'agent'],
      scope: 'live:read',
      mounts: { ddp: true, http: { method: 'GET', path: '/live/actions', operationId: 'listCallActions' } },
      tool: { name: 'list_call_actions', title: 'List a slate\'s action items from calls', description: 'List the action items the Slatebox agent heard on a slate\'s calls, with owner, due date, status and when each was said.' },
      input: obj({ shareId: ID }, ['shareId']),
      output: open({ shareId: { type: 'string' }, meetings: { type: 'integer' }, board: { type: 'boolean' }, actions: { type: 'array', items: { type: 'object' } }, trackers: { type: 'array', items: open({ connectionId: { type: 'string' }, name: { type: 'string' }, mine: { type: 'boolean' } }) } }),
      handler: call(guarded(ownOnly((s, p, i) => s.tracked.list(p, i)))),
    }),
    defineAction({
      ...people,
      id: 'live.actions.update',
      title: 'Listening to calls: update an action item',
      description: 'Changes one action from a call (actionId, as live.actions.list gives it) on the slate (shareId): status moves its card on the Action items board to To do, Doing or Done; owner (a name; empty clears it) and due (YYYY-MM-DD; empty clears it) change the action and its card\'s words. Saved as you, not as the Slatebox agent: the call\'s later updates leave the card as you set it. not_on_board when it has no card for a status change.',
      kind: 'write',
      idempotency: 'optional',
      principals: ['person', 'agent'],
      scope: 'live:write',
      alsoScopes: ['slates:write'],
      mounts: { ddp: true, http: { method: 'POST', path: '/live/actions/update', operationId: 'updateCallAction' } },
      tool: { name: 'update_call_action', title: 'Update an action item from a call', description: 'Set an action item\'s status (todo, doing, done), owner or due date; its card on the slate\'s Action items board follows.' },
      input: obj({
        shareId: ID,
        actionId: { type: 'string', minLength: 3, maxLength: 130 },
        status: { type: 'string', enum: ['todo', 'doing', 'done'] },
        owner: { type: 'string', maxLength: 60 },
        due: { type: 'string', pattern: '^(\\d{4}-\\d{2}-\\d{2})?$' },
      }, ['shareId', 'actionId']),
      output: open({ ok: { type: 'boolean' }, actionId: { type: 'string' }, text: { type: 'string' }, owner: { type: ['string', 'null'] }, ownerUserId: { type: ['string', 'null'] }, ownerName: { type: ['string', 'null'] }, due: { type: ['string', 'null'] }, status: { type: ['string', 'null'] }, moved: { type: 'boolean' }, renamed: { type: 'boolean' } }),
      audit: { inside: 'slates.applyOperations records the card change on the slate (the save core); an owner or due date with no card changes only the call\'s own record' },
      handler: call(guarded(ownOnly((s, p, i) => {
        slatesWrite(p, 'it changes a card on the slate')
        if (i.due && Number.isNaN(Date.parse(i.due + 'T00:00:00Z'))) throw new LiveError('invalid', 'A due date is a day, as YYYY-MM-DD.', 400)
        return s.tracked.update(p, i)
      }))),
    }),
    defineAction({
      ...people,
      id: 'live.actions.push',
      title: 'Listening to calls: send action items to an issue tracker',
      description: 'Sends a slate\'s action items from calls to an issue tracker invited on the slate (connectionId, as connectors.list gives it: Linear, Jira, GitHub or GitLab), a few at a time: the ones named (actionIds, at most 3), else the oldest not done and not sent yet. The tracker\'s agent proposes one issue each, and each waits on the slate as an action card until a person approves it (nothing is made outside Slatebox before). where: where they go, in your words ("team ENG", "acme/web"). Answers the cards, which action each is for, and how many are left to send. Uses the agent allowance like any ask.',
      kind: 'write',
      openWorld: true,
      idempotency: 'optional',
      principals: ['person', 'agent'],
      scope: 'live:write',
      alsoScopes: ['slates:write'],
      mounts: { ddp: true, http: { method: 'POST', path: '/live/actions/push', operationId: 'pushCallActions' } },
      tool: { name: 'push_call_actions', title: 'Send action items to an issue tracker', description: 'Send a slate\'s action items from calls to an invited issue tracker (Linear, Jira, GitHub, GitLab) as issue drafts that wait for approval.' },
      input: obj({
        shareId: ID,
        connectionId: { type: 'string', minLength: 1, maxLength: 64 },
        actionIds: { type: 'array', maxItems: PUSH_LIMITS.perPush, items: { type: 'string', minLength: 3, maxLength: 130 } },
        where: { type: 'string', maxLength: PUSH_LIMITS.where },
      }, ['shareId', 'connectionId']),
      output: open({ ok: { type: 'boolean' }, system: { type: 'string' }, sent: { type: 'array', items: { type: 'object' } }, cards: { type: 'array', items: { type: 'object' } }, left: { type: 'integer' }, message: { type: 'string' } }),
      audit: { inside: 'the outside agents record each proposed card (outside_proposed, enterprise/server/service.mjs) and the save core records the cards placed on the slate' },
      handler: call(guarded(ownOnly((s, p, i) => {
        slatesWrite(p, 'its issues wait on the slate as cards')
        return s.tracked.push(p, i)
      }))),
    }),
    defineAction({
      ...people,
      id: 'live.history',
      title: 'Listening to calls: meeting history',
      description: 'The calls the Slatebox agent listened to on this slate (shareId), as one series, newest first (limit, at most 20): when each started, who started it, its recap, and its decisions, actions and open questions with the time into the call each came up. query: a question such as "when did we decide the venue?": matches lists the points that answer it, best first, each with cite ("Decided in the call on Nov 23 (started by Ana), 4:12 into it."). Paraphrases only, never what was said word for word; a call whose retention passed is gone.',
      kind: 'read',
      principals: ['person', 'agent'],
      scope: 'live:read',
      mounts: { ddp: true, http: { method: 'GET', path: '/live/history', operationId: 'getMeetingHistory' } },
      tool: { name: 'get_meeting_history', title: 'Read a slate\'s meeting history', description: 'Read the decisions, actions and open questions of every call on a slate, and find when something was decided, with the call and time to cite.' },
      input: obj({ shareId: ID, query: { type: 'string', maxLength: 200 }, limit: { type: 'integer', minimum: 1, maximum: 20 } }, ['shareId']),
      output: open({ shareId: { type: 'string' }, series: { type: 'string' }, meetings: { type: 'array', items: { type: 'object' } }, total: { type: 'integer' }, matches: { type: 'array', items: { type: 'object' } } }),
      handler: call(guarded(ownOnly((s, p, i) => s.tracked.history(p, i)))),
    }),
  ]
}
