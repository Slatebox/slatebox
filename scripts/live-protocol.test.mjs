// Slatebox Live's listen protocol (enterprise/common/live/protocol.mjs) and its one input format
// (enterprise/live/input.mjs): every message's shape, its limits, and anything unknown refused.
// Listen-only: the server sends no audio and no tool calls. Run with --import ./scripts/enterprise-resolve.mjs.
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  BROWSER_SOURCES, CLIENT_TYPES, CLOSE_CODES, CLOSING_REASONS, LIMITS, LIVE_PATH, LIVE_PROTOCOL_VERSION, LiveProtocolError, SERVER_TYPES,
  decodeAudioFrame, encodeMicFrame, parseClientMessage, parseServerMessage, serverMessage, speakerLabel,
} from '../enterprise/common/live/protocol.mjs'
import { CLOSING_REASONS as VOICE_REASONS, FRAME, encodeAgentFrame } from '../web/app/imports/api/common/voice-protocol.mjs'
import { INPUT_SOURCES, InputError, diarizedLabel, isSegment, segment } from '../enterprise/live/input.mjs'
import { CLOSING_WORDS, LIVE_WORDS, NOTICE_WORDS, closingMessage } from '../enterprise/common/live/words.mjs'

const TICKET = 'a'.repeat(43)
const parse = (msg) => parseClientMessage(JSON.stringify(msg))
const refused = (msg, pattern) => assert.throws(() => parse(msg), (error) => error instanceof LiveProtocolError && (!pattern || pattern.test(error.message)), JSON.stringify(msg))

test('the socket, its version and what each side may say', () => {
  assert.equal(LIVE_PATH, '/live/ws')
  assert.equal(LIVE_PROTOCOL_VERSION, 1)
  assert.deepEqual([...BROWSER_SOURCES], ['device', 'daily'])
  assert.deepEqual([...CLIENT_TYPES].sort(), ['catchup', 'end', 'handoff', 'hello', 'instruct', 'optout', 'pause', 'resume', 'undo', 'undoall'])
  assert.deepEqual([...SERVER_TYPES].sort(), ['caption', 'closing', 'notice', 'ready', 'saved', 'status', 'steered', 'undone'])
  // listen-only: nothing that plays audio or runs a tool goes to the browser
  for (const type of ['tool', 'tool_cancel', 'transcript', 'interrupt', 'activity']) assert.ok(!SERVER_TYPES.includes(type), type)
  // voice's reasons, and budget, plan and blocked, each with its own close code
  for (const reason of VOICE_REASONS.filter((r) => r !== 'cap')) assert.ok(CLOSING_REASONS.includes(reason), reason)
  for (const reason of ['budget', 'plan', 'blocked']) assert.ok(CLOSING_REASONS.includes(reason), reason)
  for (const reason of CLOSING_REASONS) assert.ok(Number.isInteger(CLOSE_CODES[reason]), reason)
  assert.equal(new Set(Object.values(CLOSE_CODES)).size, Object.keys(CLOSE_CODES).length, 'one code per reason')
})

test('hello: the ticket, the version and where the audio comes from, within its fields', () => {
  assert.deepEqual(parse({ type: 'hello', ticket: TICKET, v: 1, source: 'device' }), { type: 'hello', ticket: TICKET, v: 1, source: 'device', captions: false })
  assert.deepEqual(parse({ type: 'hello', ticket: TICKET, v: 1, source: 'daily', captions: true }), { type: 'hello', ticket: TICKET, v: 1, source: 'daily', captions: true })
  assert.equal(parse({ type: 'hello', ticket: TICKET, v: 1 }).source, 'device')
  refused({ type: 'hello', ticket: 'short', v: 1, source: 'device' }, /ticket/)
  refused({ type: 'hello', ticket: TICKET, v: 2, source: 'device' }, /protocol 1/)
  refused({ type: 'hello', ticket: TICKET, v: 1, source: 'zoom.rtms' }, /source/)
  refused({ type: 'hello', ticket: TICKET, v: 1, source: 'device', captions: 'yes' }, /captions/)
  refused({ type: 'hello', ticket: TICKET, v: 1, source: 'device', mode: 'open' }, /takes no mode/)
})

test('the controls: pause, resume, instruct, optout, undo and end, and nothing else', () => {
  for (const type of ['pause', 'resume', 'undo', 'end']) {
    assert.deepEqual(parse({ type }), { type })
    refused({ type, extra: 1 }, /takes no extra/)
  }
  assert.deepEqual(parse({ type: 'instruct', text: '  make the venue\n a pro/con ' }), { type: 'instruct', text: 'make the venue a pro/con' })
  refused({ type: 'instruct', text: '   ' }, /text/)
  refused({ type: 'instruct', text: 'x'.repeat(LIMITS.instruction + 1) }, /at most/)
  refused({ type: 'instruct' }, /text/)
  assert.deepEqual(parse({ type: 'optout' }), { type: 'optout', speaker: null })
  assert.deepEqual(parse({ type: 'optout', speaker: ' Speaker 2 ' }), { type: 'optout', speaker: 'Speaker 2' })
  refused({ type: 'optout', speaker: 7 }, /speaker/)
  refused({ type: 'optout', speaker: '' }, /speaker/)
  // unknown types, broken JSON and oversized messages are refused
  for (const type of ['tool_result', 'ptt', 'mode', 'played', 'audio', '__proto__', 'constructor']) refused({ type }, /not a listen message/)
  assert.throws(() => parseClientMessage('{nope'), LiveProtocolError)
  assert.throws(() => parseClientMessage('[1]'), LiveProtocolError)
  assert.throws(() => parseClientMessage(JSON.stringify({ type: 'instruct', text: 'x'.repeat(LIMITS.messageBytes) })), /at most/)
  assert.throws(() => parseClientMessage(42), LiveProtocolError)
})

test('server messages are checked before they are sent, and as the browser reads them', () => {
  const ready = serverMessage('ready', { sessionId: 's1', v: 1, inRate: 16000, resumed: false, limits: { sessionMinutes: 180, idleSeconds: 600 } })
  assert.equal(parseServerMessage(ready).inRate, 16000)
  assert.throws(() => serverMessage('ready', { sessionId: 's1', inRate: 16000 }), /limits/)
  assert.throws(() => serverMessage('ready', { sessionId: 's1', inRate: 4, limits: { sessionMinutes: 1, idleSeconds: 1 } }), /rate/)
  const status = serverMessage('status', { state: 'listening', minutesLeft: 12, speakers: [{ label: 'Speaker 1', out: false }] })
  assert.deepEqual(parseServerMessage(status).speakers, [{ label: 'Speaker 1', out: false }])
  assert.doesNotThrow(() => serverMessage('status', { state: 'paused', minutesLeft: null, speakers: [] }))
  assert.throws(() => serverMessage('status', { state: 'thinking', minutesLeft: 1, speakers: [] }), /status/)
  assert.throws(() => serverMessage('status', { state: 'listening', minutesLeft: -1, speakers: [] }), /status/)
  assert.throws(() => serverMessage('status', { state: 'listening', minutesLeft: 1, speakers: Array.from({ length: LIMITS.speakers + 1 }, (_, i) => ({ label: `S${i}`, out: false })) }), /status/)
  assert.doesNotThrow(() => serverMessage('caption', { speaker: null, text: 'hello', final: false }))
  assert.throws(() => serverMessage('caption', { speaker: null, text: 'x'.repeat(LIMITS.caption + 1), final: true }), /caption/)
  assert.doesNotThrow(() => serverMessage('saved', { receiptId: 'r1', summary: 'Added 2 notes', counts: { added: 2 } }))
  assert.throws(() => serverMessage('saved', { receiptId: 'r 1', summary: 'x', counts: {} }), /saved/)
  for (const reason of ['limit', 'idle', 'allowance', 'gap']) assert.doesNotThrow(() => serverMessage('notice', { reason, seconds: 60 }))
  assert.throws(() => serverMessage('notice', { reason: 'cap', seconds: 60 }), /notice/)
  assert.doesNotThrow(() => serverMessage('closing', { reason: 'moving', message: 'Reconnecting', reconnect: { ticket: TICKET } }))
  assert.throws(() => serverMessage('closing', { reason: 'cap', message: 'x' }), /closing/)
  assert.throws(() => serverMessage('closing', { reason: 'moving', message: 'x', reconnect: { ticket: 'no' } }), /reconnect/)
  assert.throws(() => serverMessage('tool', { id: 'x' }), /not a listen message/)
  assert.throws(() => parseServerMessage(JSON.stringify({ type: 'transcript', text: 'x' })), /not a listen message/)
})

test('audio is the voice protocol\'s mic frame; anything else is refused', () => {
  const pcm = new Int16Array([1, -2, 3, -4])
  const frame = encodeMicFrame(pcm)
  assert.equal(frame[0], FRAME.MIC)
  assert.deepEqual([...new Int16Array(decodeAudioFrame(frame).pcm.slice().buffer)], [1, -2, 3, -4])
  assert.throws(() => decodeAudioFrame(encodeAgentFrame(1, new Uint8Array(4))), /call audio only/)
  assert.throws(() => decodeAudioFrame(new Uint8Array([FRAME.MIC, 1, 2, 3])), LiveProtocolError)
  assert.throws(() => decodeAudioFrame(new Uint8Array([0x09, 0, 0])), LiveProtocolError)
  assert.throws(() => decodeAudioFrame(new Uint8Array(LIMITS.micFrameBytes + 2).fill(1, 0, 1)), LiveProtocolError)
  assert.equal(speakerLabel('  Ana  Lopez  '), 'Ana Lopez')
  assert.equal(speakerLabel(''), null)
  assert.equal(speakerLabel('x'.repeat(200)).length, LIMITS.speaker)
})

test('the one input format: a checked segment from every source', () => {
  assert.deepEqual([...INPUT_SOURCES], ['device', 'daily', 'zoom.rtms', 'zoom.after'])
  const seg = segment({ sessionId: 's1', source: 'device', speakerLabel: 'Speaker 1', text: ' We go with \n March. ', final: true, t0: 1000.4, t1: 2500.6 })
  assert.deepEqual({ ...seg }, { sessionId: 's1', source: 'device', speakerLabel: 'Speaker 1', text: 'We go with March.', final: true, t0: 1000, t1: 2501 })
  assert.ok(Object.isFrozen(seg))
  assert.equal(segment({ sessionId: 's1', source: 'zoom.after', text: 'hi', final: false, t0: 0, t1: 0 }).speakerLabel, undefined)
  assert.equal(segment({ sessionId: 's1', source: 'daily', text: 'x'.repeat(5000), final: true, t0: 0, t1: 1 }).text.length, 2000)
  for (const bad of [
    { sessionId: '', source: 'device', text: 'a', final: true, t0: 0, t1: 1 },
    { sessionId: 's1', source: 'phone', text: 'a', final: true, t0: 0, t1: 1 },
    { sessionId: 's1', source: 'device', text: '   ', final: true, t0: 0, t1: 1 },
    { sessionId: 's1', source: 'device', text: 'a', final: 'yes', t0: 0, t1: 1 },
    { sessionId: 's1', source: 'device', text: 'a', final: true, t0: 5, t1: 1 },
    { sessionId: 's1', source: 'device', text: 'a', final: true, t0: -1, t1: 1 },
    { sessionId: 's1', source: 'device', text: 42, final: true, t0: 0, t1: 1 },
  ]) {
    assert.throws(() => segment(bad), InputError, JSON.stringify(bad))
    assert.equal(isSegment(bad), false)
  }
  assert.equal(diarizedLabel(0), 'Speaker 1')
  assert.equal(diarizedLabel(3), 'Speaker 4')
  assert.equal(diarizedLabel(null), null)
  assert.equal(diarizedLabel(-1), null)
})

test('closing and notice words: one for every reason, no plan or price on a self-hosted server, agent not AI', () => {
  for (const reason of CLOSING_REASONS) {
    for (const cloud of [true, false]) {
      const said = closingMessage(reason, { cloud })
      assert.ok(typeof said === 'string' && said.length > 5, `${reason} ${cloud}`)
      assert.doesNotMatch(said, /\bAI\b/)
      if (!cloud) assert.doesNotMatch(said, /\bPro\b|Business|price|\$|pay|upgrade/i, `${reason} self-host`)
    }
  }
  assert.match(closingMessage('plan', { cloud: true }), /Pro and Business/)
  assert.match(closingMessage('plan', { cloud: true, code: 'allowance-used', plan: 'business' }), /team/)
  assert.match(closingMessage('budget', { cloud: true }), /paused for today/)
  for (const words of [CLOSING_WORDS, NOTICE_WORDS]) for (const line of Object.values(words)) assert.doesNotMatch(line, /\bAI\b|colour|cancell/)
  assert.ok(LIVE_WORDS.cloud && LIVE_WORDS.selfHost)
})

test('steering, undo everything and the opt-out page on the wire', async () => {
  const { STEER_INTENT_NAMES } = await import('../enterprise/common/live/protocol.mjs')
  const { STEER_INTENTS } = await import('../enterprise/live/requests.mjs')
  assert.deepEqual([...STEER_INTENT_NAMES], [...STEER_INTENTS], 'the browser knows every intent the agent reads')
  assert.deepEqual(parseClientMessage(JSON.stringify({ type: 'undoall' })), { type: 'undoall' })
  assert.throws(() => parseClientMessage(JSON.stringify({ type: 'undoall', all: true })), LiveProtocolError)
  const steered = parseServerMessage(serverMessage('steered', { ok: true, intent: 'make-procon', message: 'Weighing Pricing as pros and cons.' }))
  assert.equal(steered.intent, 'make-procon')
  assert.throws(() => serverMessage('steered', { ok: true, intent: 'delete-everything', message: 'x' }), LiveProtocolError)
  const ready = { sessionId: 's1', v: 1, inRate: 16000, resumed: false, limits: { sessionMinutes: 180, idleSeconds: 600 } }
  assert.equal(parseServerMessage(serverMessage('ready', { ...ready, optout: '/live/optout/abcdefghjk' })).optout, '/live/optout/abcdefghjk')
  assert.throws(() => serverMessage('ready', { ...ready, optout: 'https://elsewhere.example/x' }), LiveProtocolError)
})
