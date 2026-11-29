// A Slatebox Live pipeline over the fake app (scripts/fakes/live-app.mjs) for tests (MIT, test
// support): its store on in-memory collections, a clock the test moves, the standup call
// (enterprise/live/fixtures/standup.mjs) played into its sink, and a fake model that answers the
// fold from the fixture and the recap and a typed instruction as the test says.
import { createLivePipeline } from '../../enterprise/server/live/pipeline.mjs'
import { createPipelineStore, createSessionRecord } from '../../enterprise/server/live/store.mjs'
import { liveConfig } from '../../enterprise/live/config.mjs'
import { serverMessage } from '../../enterprise/common/live/protocol.mjs'
import { STANDUP_TOPIC, standupModel, standupSegments } from '../../enterprise/live/fixtures/standup.mjs'
import { createMemoryCollection } from './mongo-memory.mjs'
import { fakeLiveApp, SLATE, SHARE } from './live-app.mjs'

/**
 * The fold from the standup, and for the other requests:
 *   recap(request) → write_recap's arguments (or a turn: { abort })
 *   steer(instruction, request) → read_instruction's arguments
 */
export function liveModel({ recap = null, steer = null } = {}) {
  const fold = standupModel()
  const calls = []
  return {
    calls,
    async complete(request) {
      calls.push(request)
      const tool = request.function_call?.name
      if (tool === 'update_ledger') return fold.complete(request)
      if (tool === 'write_recap') {
        const out = recap ? await recap(request) : { abort: true, abortMessage: 'no recap here' }
        return out?.abort ? out : { toolCall: { name: 'write_recap', arguments: out } }
      }
      if (tool === 'read_instruction') {
        const text = request.prompts[0].content
        const instruction = text.slice(text.lastIndexOf('Instruction: ') + 'Instruction: '.length)
        const out = steer ? await steer(instruction, request) : { intent: 'none' }
        return out?.abort ? out : { toolCall: { name: 'read_instruction', arguments: out } }
      }
      throw new Error(`unexpected tool ${tool}`)
    },
  }
}

export async function liveRig({ app = fakeLiveApp({ name: STANDUP_TOPIC }), model = liveModel(), sessionId = 'standup1', audit = null, sinkOptions = {}, log = null } = {}) {
  const clock = { at: 0, now: () => clock.at, setInterval: () => 1, clearInterval: () => {} }
  const sessions = createSessionRecord(createMemoryCollection('liveSessions'), { now: clock.now })
  await sessions.start({ _id: sessionId, run: 'r1', userId: 'ana', slateId: SLATE, shareId: SHARE, source: 'device', startedAt: new Date(0), lastTickAt: new Date(0) })
  const ledger = createMemoryCollection('liveLedger')
  const notes = createMemoryCollection('liveNotes')
  const receipts = createMemoryCollection('liveReceipts')
  const store = { ...createPipelineStore({ ledger, notes, receipts }, { now: clock.now }), sessions }
  const warnings = []
  const pipeline = createLivePipeline({
    slates: app.slates, store, config: () => liveConfig({}), clock, audit,
    log: log || { warn(message) { warnings.push(message) }, error(message) { throw new Error(message) } },
    ai: (session) => ({ userId: session.starterId, text: (id) => `<${id}>`, complete: model.complete }),
  })
  const emitted = []
  const session = { id: sessionId, starterId: 'ana', slateId: SLATE, shareId: SHARE }
  const sink = pipeline.open({ session, emit: (type, fields) => { serverMessage(type, fields); emitted.push({ type, ...fields }) }, ...sinkOptions })
  const arrivals = standupSegments(sessionId)
  let next = 0
  const playTo = async (until) => {
    for (; clock.at <= until; clock.at += 500) {
      while (next < arrivals.length && arrivals[next].arriveAt <= clock.at) sink.segment(arrivals[next++].segment)
      await sink.tick()
    }
  }
  const rows = () => store.ledger.rows(sessionId)
  return { app, model, clock, store, pipeline, sink, emitted, playTo, sessionId, ledger, notes, receipts, warnings, rows, session }
}

/** A board's cards by lane label: { 'Proposed': ['Hold release …'], … }. */
export function boardLanes(board) {
  const w = board.model.workshop
  return Object.fromEntries(w.lanes.map((lane) => [lane.label, w.cards.filter((c) => c.laneId === lane.id).map((c) => c.label)]))
}
