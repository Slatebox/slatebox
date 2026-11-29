// Zoom's app context (enterprise/server/live/zoom/app-context.mjs): the x-zoom-app-context value,
// sealed by Zoom with AES-256-GCM under SHA-256(the app's client secret), opens to { uid, mid, typ }
// and binds the side panel to its meeting; anything tampered, another app's or expired opens to
// nothing. Run with --import ./scripts/enterprise-resolve.mjs.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createCipheriv, createHash } from 'node:crypto'
import { openAppContext, sealAppContext } from '../enterprise/server/live/zoom/app-context.mjs'

const SECRET = 'zoom-client-secret'
const NOW = Date.parse('2026-11-29T15:00:00Z')
const CLAIMS = { typ: 'meeting', uid: 'Zu1Q2w3E4r', aid: 'Acct99', mid: 'm/UUID+abc==', ts: NOW - 5_000, exp: NOW + 600_000 }

// a fixture packed by hand as Zoom's docs describe it, with additional data
function zoomPacked(claims, secret) {
  const iv = Buffer.from('000102030405060708090a0b', 'hex')
  const aad = Buffer.from('zoom-aad')
  const cipher = createCipheriv('aes-256-gcm', createHash('sha256').update(secret).digest(), iv)
  cipher.setAAD(aad)
  const body = Buffer.concat([cipher.update(JSON.stringify(claims)), cipher.final()])
  const aadLen = Buffer.alloc(2)
  aadLen.writeUInt16LE(aad.length)
  const bodyLen = Buffer.alloc(4)
  bodyLen.writeUInt32LE(body.length)
  return Buffer.concat([Buffer.from([iv.length]), iv, aadLen, aad, bodyLen, body, cipher.getAuthTag()]).toString('base64')
}

test('a fixture context opens to who and which meeting', () => {
  const context = zoomPacked(CLAIMS, SECRET)
  assert.deepEqual(openAppContext(context, SECRET, { now: NOW }), { uid: 'Zu1Q2w3E4r', mid: 'm/UUID+abc==', typ: 'meeting', aid: 'Acct99', ts: CLAIMS.ts, exp: CLAIMS.exp })
  // the tests' own sealer packs it the same way
  assert.equal(openAppContext(sealAppContext(CLAIMS, SECRET), SECRET, { now: NOW })?.mid, 'm/UUID+abc==')
  // base64url spelling too
  assert.equal(openAppContext(context.replace(/\+/g, '-').replace(/\//g, '_'), SECRET, { now: NOW })?.uid, 'Zu1Q2w3E4r')
})

test('tampered input is refused', () => {
  const context = zoomPacked(CLAIMS, SECRET)
  const bytes = Buffer.from(context, 'base64')
  for (const at of [1, 20, bytes.length - 20, bytes.length - 1]) {
    const bad = Buffer.from(bytes)
    bad[at] ^= 0x01
    assert.equal(openAppContext(bad.toString('base64'), SECRET, { now: NOW }), null, `byte ${at}`)
  }
  assert.equal(openAppContext(bytes.subarray(0, bytes.length - 3).toString('base64'), SECRET, { now: NOW }), null)
  assert.equal(openAppContext('not base64 at all!!', SECRET, { now: NOW }), null)
  assert.equal(openAppContext('', SECRET, { now: NOW }), null)
})

test('another app\'s context (another secret) opens to nothing', () => {
  assert.equal(openAppContext(zoomPacked(CLAIMS, 'another-secret'), SECRET, { now: NOW }), null)
  assert.equal(openAppContext(zoomPacked(CLAIMS, SECRET), '', { now: NOW }), null)
})

test('an expired context, or one that names no user, opens to nothing', () => {
  assert.equal(openAppContext(zoomPacked({ ...CLAIMS, exp: NOW - 1 }, SECRET), SECRET, { now: NOW }), null)
  assert.equal(openAppContext(zoomPacked({ ...CLAIMS, exp: undefined, ts: NOW - 11 * 60_000 }, SECRET), SECRET, { now: NOW }), null)
  assert.equal(openAppContext(zoomPacked({ ...CLAIMS, uid: undefined }, SECRET), SECRET, { now: NOW }), null)
  assert.equal(openAppContext(zoomPacked({ ...CLAIMS, uid: 'has space' }, SECRET), SECRET, { now: NOW }), null)
})
