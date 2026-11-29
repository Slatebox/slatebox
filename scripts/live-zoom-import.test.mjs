// "Turn a past meeting into a slate" (enterprise/server/live/zoom/import.mjs): Zoom's tools found by
// name on a fixture tool list; Zoom's WebVTT transcript into segments with speaker names (source
// zoom.after); the batch pipeline (pipeline.mjs importCall) builds the expected slate from the golden
// standup, one save a window, then the recap; the meeting's minutes × afterCallWeight come off the
// listening minutes first. Run with --import ./scripts/enterprise-resolve.mjs.
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  createZoomImport, findZoomTools, meetingIdOf, meetingsOf, parseVtt, readMeeting, segmentsOf, transcriptLines, zoomArgs,
} from '../enterprise/server/live/zoom/import.mjs'
import { createLivePipeline, IMPORT_LIMITS } from '../enterprise/server/live/pipeline.mjs'
import { createLiveUsageIo, createPipelineStore, createSessionRecord } from '../enterprise/server/live/store.mjs'
import { createZoomLinks } from '../enterprise/server/live/zoom/streams.mjs'
import { usageKeys } from '../enterprise/server/live/allowance.mjs'
import { LiveError } from '../enterprise/server/live/open.mjs'
import { liveConfig } from '../enterprise/live/config.mjs'
import { STANDUP_EXPECTED, STANDUP_STRETCHES, STANDUP_TOPIC, standupModel, standupSegments } from '../enterprise/live/fixtures/standup.mjs'
import { fakeLiveApp } from './fakes/live-app.mjs'
import { createMemoryCollection } from './fakes/mongo-memory.mjs'

// Zoom's MCP server's tools, as it lists them (names and shapes as of 2026-11)
const ZOOM_TOOLS = [
  { name: 'agentic_search_ask', description: 'Ask a question across Zoom', inputSchema: { type: 'object', properties: { question: { type: 'string' } } } },
  { name: 'search_meetings', description: 'Search your past meetings by topic or date', inputSchema: { type: 'object', properties: { query: { type: 'string' }, from: { type: 'string' }, to: { type: 'string' } } } },
  { name: 'get_meeting_assets', description: 'Files of a meeting: recording, summary, transcript', inputSchema: { type: 'object', properties: { meeting_uuid: { type: 'string' } }, required: ['meeting_uuid'] } },
  { name: 'get_recording_transcript', description: 'The audio transcript (VTT) of a cloud recording', inputSchema: { type: 'object', properties: { meetingId: { type: 'string' } }, required: ['meetingId'] } },
  { name: 'list_my_notes', description: 'Your notes', inputSchema: { type: 'object', properties: {} } },
]

const clock = (ms) => {
  const s = Math.floor(ms / 1000)
  return `${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}.${String(ms % 1000).padStart(3, '0')}`
}
// the standup as Zoom's audio transcript would give it
const STANDUP_VTT = ['WEBVTT', '', ...standupSegments('x').flatMap(({ segment }, i) => [String(i + 1), `${clock(segment.t0)} --> ${clock(segment.t1)}`, `${segment.speakerLabel}: ${segment.text}`, ''])].join('\n')

test('Zoom\'s tools are found by name', () => {
  const found = findZoomTools(ZOOM_TOOLS)
  assert.equal(found.search.name, 'search_meetings')
  assert.equal(found.transcript.name, 'get_recording_transcript')
  assert.equal(found.assets.name, 'get_meeting_assets')
  assert.deepEqual(findZoomTools([{ name: 'list_user_recordings' }, { name: 'download_transcript' }]).search.name, 'list_user_recordings')
  assert.equal(findZoomTools([{ name: 'list_my_notes' }]).transcript, null)
  // arguments by the names each schema gives them
  assert.deepEqual(zoomArgs(found.search, { query: 'standup' }), { query: 'standup' })
  assert.deepEqual(zoomArgs(found.transcript, { meetingId: '85412345678' }), { meetingId: '85412345678' })
  assert.deepEqual(zoomArgs(found.assets, { uuid: 'u1==' }), { meeting_uuid: 'u1==' })
  assert.deepEqual(meetingIdOf('854 1234 5678'), { meetingId: '85412345678' })
  assert.equal(meetingIdOf('weekly standup'), null)
})

test('Zoom\'s WebVTT becomes segments with speaker names, in the call\'s time (zoom.after)', () => {
  const lines = parseVtt(STANDUP_VTT)
  const original = standupSegments('x').map((a) => a.segment)
  assert.equal(lines.length, original.length)
  assert.deepEqual(lines[0], { speaker: 'Ana', text: 'Morning everyone, can you hear me?', t0: 0, t1: 2500 })
  assert.equal(lines.at(-1).t0, original.at(-1).t0)
  // a <v Name> voice tag, and a JSON answer with the transcript inside, read the same way
  assert.deepEqual(parseVtt('WEBVTT\n\n00:00:01.000 --> 00:00:02.000\n<v Priya Shah>Ship it Friday</v>'), [{ speaker: 'Priya Shah', text: 'Ship it Friday', t0: 1000, t1: 2000 }])
  assert.equal(transcriptLines({ text: '', data: { recording: { transcript_vtt: STANDUP_VTT } } }).length, original.length)
  assert.deepEqual(transcriptLines({ text: '', data: { items: [{ speaker_name: 'Ben', text: 'Hi', start_time: 2 }, { speaker_name: 'Ana', text: 'Hello', start_time: 1 }] } }).map((l) => l.speaker), ['Ana', 'Ben'])
  const segments = segmentsOf(lines, 'imp1')
  assert.ok(segments.every((s) => s.source === 'zoom.after' && s.final && s.sessionId === 'imp1'))
  assert.equal(segments[1].speakerLabel, 'Ben')
})

test('a meeting by the words of its title, newest first; then its transcript', async () => {
  const calls = []
  const call = async (name, args) => {
    calls.push({ name, args })
    if (name === 'search_meetings') return { text: '', data: { meetings: [{ uuid: 'old==', id: 1, topic: 'Atlas standup', start_time: '2026-11-20T10:00:00Z', duration: 5 }, { uuid: 'new==', id: 2, topic: 'Atlas standup', start_time: '2026-11-27T10:00:00Z', duration: 5 }, { uuid: 'x==', id: 3, topic: 'Board review', start_time: '2026-11-28T10:00:00Z' }] } }
    if (name === 'get_recording_transcript') return { text: STANDUP_VTT, data: null }
    return { isError: true, text: '' }
  }
  const out = await readMeeting({ tools: ZOOM_TOOLS, call }, { query: 'atlas' })
  assert.equal(out.meeting.uuid, 'new==')
  assert.equal(out.lines.length, standupSegments().length)
  assert.deepEqual(calls.map((c) => c.name), ['search_meetings', 'get_recording_transcript'])
  assert.deepEqual(calls[1].args, { meetingId: '2' })
  assert.equal(meetingsOf({ data: { meetings: [] } }).length, 0)
  // no transcript tool at all
  assert.deepEqual(await readMeeting({ tools: [{ name: 'list_my_notes' }], call }, {}), { problem: 'no-tools' })
})

async function importRig({ metered = true, cap = 600 } = {}) {
  const app = fakeLiveApp({ name: STANDUP_TOPIC })
  const usage = createMemoryCollection('liveUsage')
  const io = createLiveUsageIo(usage)
  const sessions = createSessionRecord(createMemoryCollection('liveSessions'))
  const store = { ...createPipelineStore({ ledger: createMemoryCollection('liveLedger'), notes: createMemoryCollection('liveNotes'), receipts: createMemoryCollection('liveReceipts') }), sessions }
  const model = standupModel()
  const pipeline = createLivePipeline({
    slates: app.slates, store, config: () => liveConfig({}), clock: { setInterval: () => 1, clearInterval: () => {} }, log: { warn() {}, error(message) { throw new Error(message) } },
    ai: (session) => ({ userId: session.starterId, text: (id) => `<${id}>`, complete: model.complete }),
  })
  const links = createZoomLinks(createMemoryCollection('liveZoomLinks'))
  const audited = []
  const allowance = metered ? { metered: true, plan: 'pro', key: usageKeys.user('ana', Date.now()), cap, personKey: null } : { metered: false, plan: 'self-host' }
  let n = 0
  const importer = createZoomImport({
    config: () => liveConfig({}),
    cloud: metered,
    vet: async () => ({ slate: { _id: 'slate1', shareId: 'share1', name: STANDUP_TOPIC }, plan: allowance.plan, starterName: 'Ana Lima', allowance, user: { _id: 'ana' }, org: null }),
    readOwnTools: async (principal, { ref, run }) => {
      assert.equal(ref, 'zoom')
      const result = await run({ tools: ZOOM_TOOLS, call: async (name) => (name === 'get_recording_transcript' ? { text: STANDUP_VTT } : { isError: true, text: '' }) })
      return { ref, name: 'Zoom', account: { uid: 'zu1', aid: 'za1' }, result }
    },
    hasRef: async () => true,
    pipeline, sessions, io, links,
    audit: { sessionStarted: (e) => audited.push(e), sessionEnded: (e) => audited.push(e) },
    newId: () => `imp${(n += 1)}`,
  })
  return { app, usage, io, store, model, importer, links, audited }
}

test('the batch pipeline builds the expected slate from a past meeting, one save a window, then the recap', async () => {
  const r = await importRig()
  const out = await r.importer.importMeeting({ kind: 'person', userId: 'ana' }, { meetingId: '85412345678', shareId: 'share1' })
  assert.equal(out.ok, true)
  assert.equal(out.recap, true)
  const lines = STANDUP_STRETCHES.flat().length
  const windows = Math.ceil(lines / IMPORT_LIMITS.lines)
  // one fold a window (no cursor pacing), then the recap's
  assert.equal(r.model.calls.filter((c) => /update_ledger/.test(JSON.stringify(c.function_call || c.functions || ''))).length >= windows, true)
  const rows = await r.store.ledger.rows(out.sessionId)
  const keys = new Set(rows.filter((row) => row.state !== 'tombstoned').map((row) => row.key))
  for (const expected of STANDUP_EXPECTED.ledger) assert.ok(keys.has(expected.key), expected.key)
  // every point is a native note on the slate
  const texts = r.app.slate.nodes.map((node) => String(node.options.text || ''))
  for (const expected of STANDUP_EXPECTED.ledger.filter((row) => row.kind !== 'topic')) assert.ok(texts.some((t) => t.startsWith(expected.text)), expected.text)
  const receipts = await r.store.receipts.list(out.sessionId)
  assert.equal(receipts.filter((x) => x.kind === 'import').length, windows)
  assert.equal(receipts.filter((x) => x.kind === 'recap').length, 1)
  assert.equal(out.updates, receipts.length)
  // the call's row: from a past Zoom meeting, ended, its minutes
  const row = await r.store.sessions.get(out.sessionId)
  assert.equal(row.source, 'zoom.after')
  assert.equal(row.state, 'ended')
  assert.equal(row.minutes, out.minutes)
  assert.deepEqual(r.audited.map((e) => e.source), ['zoom.after', 'zoom.after'])
  // the Zoom user is linked to the account (so Zoom's app_deauthorized finds it)
  assert.deepEqual(await r.links.usersOf('zu1'), ['ana'])
})

test('the meeting\'s minutes × afterCallWeight come off the listening minutes, before anything is folded', async () => {
  const r = await importRig()
  const out = await r.importer.importMeeting({ kind: 'person', userId: 'ana' }, { meetingId: '85412345678', shareId: 'share1' })
  const weight = liveConfig({}).allowances.afterCallWeight
  const counter = await r.io.get(usageKeys.user('ana', Date.now()))
  assert.equal(counter.milli, Math.round(out.minutes * weight * 1000))
  assert.equal(out.minutes, 5)
  // with too few minutes left: refused, and the model is never asked
  const tight = await importRig({ cap: 1 })
  await assert.rejects(tight.importer.importMeeting({ kind: 'person', userId: 'ana' }, { meetingId: '85412345678', shareId: 'share1' }), (error) => error instanceof LiveError && error.code === 'allowance-used')
  assert.equal(tight.model.calls.length, 0)
  // a self-hosted server counts nothing
  const free = await importRig({ metered: false })
  await free.importer.importMeeting({ kind: 'person', userId: 'ana' }, { meetingId: '85412345678', shareId: 'share1' })
  assert.equal((await free.usage.find({}).toArray()).length, 0)
})

test('import off, or Zoom not connected, is said as such', async () => {
  const r = await importRig()
  const off = createZoomImport({ config: () => liveConfig({ live: { zoom: { import: false } } }), vet: async () => ({}) })
  await assert.rejects(off.importMeeting({ kind: 'person', userId: 'ana' }, {}), (e) => e.code === 'import-off')
  assert.deepEqual(await off.importReady({ userId: 'ana' }), { on: false, connected: false, available: false })
  assert.deepEqual(await r.importer.importReady({ userId: 'ana' }), { on: true, connected: true, available: true })
  const unconnected = createZoomImport({
    config: () => liveConfig({}), vet: async () => ({ slate: { _id: 's' }, allowance: null }),
    readOwnTools: async () => { throw Object.assign(new Error('x'), { code: 'not_connected' }) }, links: { link() {} },
  })
  await assert.rejects(unconnected.importMeeting({ kind: 'person', userId: 'ana' }, {}), (e) => e.code === 'not-connected')
})
