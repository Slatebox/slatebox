// Slatebox Live's Zoom webhook check (enterprise/server/live/zoom/verify.mjs): x-zm-signature over the
// exact raw body with the webhook secret token, timing-safe, within five minutes; Zoom's
// endpoint.url_validation answer; an event id that a retry repeats. Run with --import ./scripts/enterprise-resolve.mjs.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { urlValidationAnswer, verifyZoomRequest, zoomEventId, zoomSignatureOf, ZOOM_VERIFY_LIMITS } from '../enterprise/server/live/zoom/verify.mjs'

const SECRET = 'zoom-webhook-secret-token'
const NOW = Date.parse('2026-11-29T15:00:00Z')
const ts = String(Math.floor(NOW / 1000))
// a body as Zoom sends it: its own spacing and key order (never what JSON.stringify would write)
const RAW = Buffer.from('{"event":"meeting.rtms_started", "payload":{"meeting_uuid":"abc/==","rtms_stream_id":"s1","server_urls":"wss://sig.zoom.us/x"},"event_ts":1764428400000}')

test('a good signature over the raw body is Zoom\'s', () => {
  const signature = 'v0=' + createHmac('sha256', SECRET).update(`v0:${ts}:${RAW.toString('utf8')}`).digest('hex')
  assert.equal(zoomSignatureOf(SECRET, ts, RAW), signature)
  assert.equal(verifyZoomRequest({ secret: SECRET, timestamp: ts, signature, raw: RAW, now: NOW }), true)
})

test('a bad signature, another secret, or no secret is refused', () => {
  const signature = zoomSignatureOf(SECRET, ts, RAW)
  assert.equal(verifyZoomRequest({ secret: 'another', timestamp: ts, signature, raw: RAW, now: NOW }), false)
  assert.equal(verifyZoomRequest({ secret: '', timestamp: ts, signature, raw: RAW, now: NOW }), false)
  assert.equal(verifyZoomRequest({ secret: SECRET, timestamp: ts, signature: signature.replace(/.$/, (c) => (c === '0' ? '1' : '0')), raw: RAW, now: NOW }), false)
  assert.equal(verifyZoomRequest({ secret: SECRET, timestamp: ts, signature: 'v1=' + signature.slice(3), raw: RAW, now: NOW }), false)
  assert.equal(verifyZoomRequest({ secret: SECRET, timestamp: ts, signature: null, raw: RAW, now: NOW }), false)
})

test('a stale or future timestamp is refused (a recorded request is not replayed)', () => {
  const old = String(Math.floor(NOW / 1000) - ZOOM_VERIFY_LIMITS.skewSeconds - 1)
  assert.equal(verifyZoomRequest({ secret: SECRET, timestamp: old, signature: zoomSignatureOf(SECRET, old, RAW), raw: RAW, now: NOW }), false)
  const ahead = String(Math.floor(NOW / 1000) + ZOOM_VERIFY_LIMITS.skewSeconds + 1)
  assert.equal(verifyZoomRequest({ secret: SECRET, timestamp: ahead, signature: zoomSignatureOf(SECRET, ahead, RAW), raw: RAW, now: NOW }), false)
  // the same request five minutes later: refused, though its signature is right
  assert.equal(verifyZoomRequest({ secret: SECRET, timestamp: ts, signature: zoomSignatureOf(SECRET, ts, RAW), raw: RAW, now: NOW + 301_000 }), false)
  assert.equal(verifyZoomRequest({ secret: SECRET, timestamp: 'abc', signature: zoomSignatureOf(SECRET, 'abc', RAW), raw: RAW, now: NOW }), false)
})

test('the raw bytes are signed, not the JSON parsed and written again', () => {
  const signature = zoomSignatureOf(SECRET, ts, RAW)
  const reserialized = Buffer.from(JSON.stringify(JSON.parse(RAW.toString('utf8'))))
  assert.notDeepEqual(reserialized, RAW)
  assert.equal(verifyZoomRequest({ secret: SECRET, timestamp: ts, signature, raw: reserialized, now: NOW }), false)
  assert.equal(verifyZoomRequest({ secret: SECRET, timestamp: ts, signature, raw: RAW.toString('utf8'), now: NOW }), true)
})

test('endpoint.url_validation: { plainToken, encryptedToken = HMAC-SHA256(secret, plainToken) }', () => {
  const answer = urlValidationAnswer(SECRET, 'plain-token-for-tests')
  assert.deepEqual(answer, { plainToken: 'plain-token-for-tests', encryptedToken: createHmac('sha256', SECRET).update('plain-token-for-tests').digest('hex') })
  assert.equal(urlValidationAnswer(SECRET, ''), null)
  assert.equal(urlValidationAnswer(SECRET, 'x'.repeat(300)), null)
  assert.equal(urlValidationAnswer(SECRET, 'has space'), null)
  assert.equal(urlValidationAnswer('', 'token'), null)
})

test('an event id: the same event again has the same id, another event another', () => {
  const body = JSON.parse(RAW.toString('utf8'))
  assert.equal(zoomEventId(body), zoomEventId(structuredClone(body)))
  assert.notEqual(zoomEventId(body), zoomEventId({ ...body, event: 'meeting.rtms_stopped' }))
  assert.notEqual(zoomEventId(body), zoomEventId({ ...body, event_ts: body.event_ts + 1 }))
  assert.match(zoomEventId(body), /^[0-9a-f]{64}$/)
})
