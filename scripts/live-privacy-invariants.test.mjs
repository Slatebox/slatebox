// Slatebox Live's privacy promises, as checks over its code and its records:
//   - no code path stores audio: nothing in enterprise/server/live writes a file, a GridFS file or
//     an object to S3 (or any upload store);
//   - no sentiment or emotion field in any schema: the records, the ledger, the requests to the
//     model and every action's input and output;
//   - an opted-out speaker never reaches liveTranscripts (a real CallSession, a fake provider);
//   - no analytics event carries anything said (Live sends none; one added later sends counts only);
//   - requests to the speech-to-text provider opt out of training where the provider documents how.
// Run with --import ./scripts/enterprise-resolve.mjs.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createCallSession } from '../enterprise/server/live/session.mjs'
import { createListenMeter } from '../enterprise/server/live/listen-meter.mjs'
import { createTranscriptWriter, TRANSCRIPT_FIELDS } from '../enterprise/server/live/transcripts.mjs'
import { createSessionRecord, SESSION_FIELDS } from '../enterprise/server/live/store.mjs'
import { TEAM_FIELDS } from '../enterprise/server/live/team-settings.mjs'
import { liveActions } from '../enterprise/server/live/actions.mjs'
import { allowanceFor } from '../enterprise/server/live/allowance.mjs'
import { connectInfo } from '../enterprise/server/live/stt/deepgram.mjs'
import { FOLD_SCHEMA, RECAP_SCHEMA, STEER_SCHEMA } from '../enterprise/live/requests.mjs'
import { ROW_FIELDS, SENTIMENT_WORDS, hasSentimentKey } from '../enterprise/live/noise.mjs'
import { liveConfig } from '../enterprise/live/config.mjs'
import { createMemoryCollection } from './fakes/mongo-memory.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const LIVE_DIRS = ['enterprise/server/live', 'enterprise/live', 'enterprise/common/live', 'enterprise/client/live']
const flush = async (n = 6) => { for (let i = 0; i < n; i++) await new Promise((resolve) => setImmediate(resolve)) }

function filesIn(dir) {
  const out = []
  for (const entry of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
    const rel = path.join(dir, entry.name)
    if (entry.isDirectory()) out.push(...filesIn(rel))
    else if (/\.(m?js|jsx)$/.test(entry.name)) out.push(rel)
  }
  return out
}
// code without its comments (a comment may say what is never done)
const code = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1')

test('no code path stores audio: no file writes, GridFS or object-store uploads in enterprise/server/live', () => {
  const files = filesIn('enterprise/server/live')
  assert.ok(files.length > 15, 'the server\'s files are all read')
  const FORBIDDEN = [
    /\bwriteFile(Sync)?\s*\(/, /\bcreateWriteStream\s*\(/, /\bappendFile(Sync)?\s*\(/, /from\s+['"](node:)?fs(\/promises)?['"]/, /require\(\s*['"](node:)?fs['"]\s*\)/,
    /GridFS/i, /\bopenUploadStream\b/, /@aws-sdk|aws-sdk|\bS3Client\b|PutObject|putObject|\bUpload\s*\(/, /\/server\/uploads|upload-store|uploadsStore/i,
  ]
  for (const file of files) {
    const text = code(file)
    for (const pattern of FORBIDDEN) assert.doesNotMatch(text, pattern, `${file} must not store audio (${pattern})`)
  }
  // and audio never goes to a record: no pcm or audio field is written by the session's records
  assert.ok(!SESSION_FIELDS.some((f) => /audio|pcm|voice|wav/i.test(f)))
  assert.ok(!TRANSCRIPT_FIELDS.some((f) => /audio|pcm|voice|wav/i.test(f)))
})

// every property name an action's input or output schema names, deeply
function schemaKeys(schema, out = []) {
  if (!schema || typeof schema !== 'object') return out
  if (schema.properties) for (const [key, inner] of Object.entries(schema.properties)) { out.push(key); schemaKeys(inner, out) }
  if (schema.items) schemaKeys(schema.items, out)
  for (const key of ['anyOf', 'oneOf', 'allOf']) for (const inner of schema[key] || []) schemaKeys(inner, out)
  return out
}

test('no sentiment or emotion field in any schema: records, ledger, model requests and actions', () => {
  const asObject = (list) => Object.fromEntries(list.map((k) => [k, true]))
  const sentiment = new RegExp(`^(${SENTIMENT_WORDS.join('|')})s?$|(${SENTIMENT_WORDS.filter((w) => w !== 'tone').join('|')})`, 'i')
  for (const [name, fields] of Object.entries({ SESSION_FIELDS, TRANSCRIPT_FIELDS, TEAM_FIELDS, ROW_FIELDS })) {
    for (const field of fields) assert.doesNotMatch(field, sentiment, `${name}.${field}`)
    assert.equal(hasSentimentKey(asObject(fields.filter((f) => !/tombstone/i.test(f)))), false, name)
  }
  for (const [name, schema] of Object.entries({ FOLD_SCHEMA, RECAP_SCHEMA, STEER_SCHEMA })) {
    for (const key of schemaKeys(schema.schema || schema)) assert.doesNotMatch(key, sentiment, `${name}: ${key}`)
  }
  const actions = liveActions(() => ({}))
  assert.ok(actions.length >= 17)
  for (const action of actions) {
    for (const key of [...schemaKeys(action.input), ...schemaKeys(action.output)]) assert.doesNotMatch(key, sentiment, `${action.id}: ${key}`)
  }
  // and no Live code names such a field as a key anywhere
  for (const file of LIVE_DIRS.flatMap(filesIn).filter((f) => !f.includes('/fixtures/') && !f.endsWith('noise.mjs'))) {
    assert.doesNotMatch(code(file), /\b(sentiment|emotions?|mood|feelings?)\s*:/i, file)
  }
})

test('no analytics event carries anything said: Live sends none (one added later sends counts only)', () => {
  for (const file of LIVE_DIRS.flatMap(filesIn)) {
    const text = code(file)
    for (const line of text.split('\n').filter((l) => /posthog|analytics\.|\btrack(Event)?\s*\(|\bcapture\s*\(\s*['"]/i.test(l))) {
      assert.doesNotMatch(line, /\b(text|transcript|caption|segment|words?|said|label|speaker|instruction)\b/i, `${file}: ${line.trim()}`)
    }
  }
})

test('requests to the speech-to-text provider opt out of training where the provider documents it', () => {
  const info = connectInfo({ baseUrl: 'wss://api.deepgram.com/v1/listen', apiKey: 'k', model: 'nova-3' })
  assert.equal(new URL(info.url).searchParams.get('mip_opt_out'), 'true')
  for (const file of filesIn('enterprise/server/live')) assert.doesNotMatch(code(file), /mip_opt_out['"]?\s*:\s*['"]false/, file)
})

// a server-fed CallSession (as Zoom feeds one) with a fake provider and the real transcript writer
function fakeStt() {
  const streams = []
  return {
    streams,
    openStream(opts) {
      const stream = { inRate: 16000, written: 0, write(pcm) { stream.written += pcm.byteLength; return true }, close() {}, emit: (event) => opts.onEvent(event) }
      streams.push(stream)
      return stream
    },
  }
}

test('an opted-out speaker never reaches liveTranscripts; the opt-out phrase is never kept; retention 0 keeps nothing', async () => {
  for (const retentionDays of [30, 0]) {
    const transcripts = createMemoryCollection('liveTranscripts')
    const sessions = createMemoryCollection('liveSessions')
    const stt = fakeStt()
    const ends = []
    const forgotten = []
    const config = liveConfig({})
    const session = createCallSession({
      prepare: async (binding) => ({
        protocol: 'deepgram-listen', connection: { baseUrl: 'wss://api.deepgram.com/v1/listen', apiKey: 'k', model: 'nova-3' }, rules: null, model: 'nova-3', provider: 'deepgram',
        price: null, plan: 'self-host', orgId: 'team1', allowance: allowanceFor({ access: { on: true, plan: 'self-host' }, userId: binding.userId, config }),
        slate: { id: binding.slateId, shareId: 'share-1' }, starterName: 'Ana Lopez', retentionDays,
      }),
      meterFor: ({ binding, prepared, sessionId }) => createListenMeter({ meter: null, cloud: false, io: null, allowance: prepared.allowance, config: () => config, userId: binding.userId, sessionId, model: prepared.model, price: prepared.price }),
      openStream: stt.openStream,
      record: createSessionRecord(sessions),
      transcriptFor: (args) => createTranscriptWriter({ collection: transcripts, ...args }),
      forget: async (id) => forgotten.push(id),
      config: () => config,
      newId: () => `call-${retentionDays}`,
      log: { info() {}, warn() {}, error() {} },
      binding: { userId: 'ana', slateId: 'slate-1', source: 'zoom.rtms' },
      source: { onFrame: () => {}, onEnd: (fn) => ends.push(fn) },
    })
    await flush()
    stt.streams[0].emit({ type: 'ready' })
    await flush()
    assert.equal(session.state(), 'live')
    const say = (speakerLabel, text, t0) => stt.streams[0].emit({ type: 'segment', speakerLabel, text, final: true, t0, t1: t0 + 500 })
    say('Speaker 1', 'We pick the venue on Friday.', 0)
    say('Speaker 2', 'I will check the budget.', 1000)
    say('Speaker 2', 'Slatebox opt out', 2000)
    say('Speaker 2', 'My salary is the real constraint.', 3000)
    say('Speaker 1', 'Moving on.', 4000)
    await flush()
    // the page's opt-out arrives a moment late: a line already written after its time goes too
    say('Speaker 3', 'Late private line.', 5000)
    await flush()
    await session.optout('Speaker 3')
    await flush()
    say('Speaker 3', 'Another private line.', 6000)
    ends[0]('ended')
    await session.done
    const rows = await transcripts.find({}).toArray()
    const texts = rows.map((r) => r.text)
    if (retentionDays === 0) {
      assert.deepEqual(rows, [], 'retention 0: not one line')
      assert.deepEqual(forgotten, ['call-0'], 'and the ledger is forgotten as the call ends')
      continue
    }
    assert.deepEqual(forgotten, [], 'a kept call keeps its ledger for its retention')
    assert.ok(texts.includes('We pick the venue on Friday.'))
    assert.ok(texts.includes('I will check the budget.'), 'what they said before opting out stays')
    assert.ok(!texts.some((t) => /salary|private|opt out/i.test(t)), `kept: ${texts.join(' | ')}`)
    for (const row of rows) assert.deepEqual(Object.keys(row).filter((k) => !TRANSCRIPT_FIELDS.includes(k)), [])
    // and the session row holds no words at all
    const row = await sessions.findOne({ _id: 'call-30' })
    assert.doesNotMatch(JSON.stringify(row), /venue|budget|salary/)
  }
})

test('the activity log: one entry at a session\'s start and one at its end, with source, provider, minutes and windows, never words', async () => {
  const { liveEntries } = await import('../enterprise/server/live/audit.mjs')
  const slate = { _id: 'share-1', name: 'Launch' }
  const started = liveEntries.sessionStarted({ slate, orgId: 'team1', source: 'device', provider: 'deepgram' })
  const ended = liveEntries.sessionEnded({ slate, orgId: 'team1', source: 'device', provider: 'deepgram', minutes: 12.2, windows: 40 })
  assert.deepEqual(started.details, { source: 'device', provider: 'deepgram' })
  assert.deepEqual(ended.details, { source: 'device', provider: 'deepgram', minutes: 12, windows: 40 })
  for (const entry of Object.values(liveEntries).map((build) => build({ slate, orgId: 'team1', source: 'device', count: 1 }))) {
    assert.ok(Object.keys(entry.details).every((key) => ['source', 'provider', 'minutes', 'windows', 'retentionDays', 'count'].includes(key)), entry.action)
  }
})
