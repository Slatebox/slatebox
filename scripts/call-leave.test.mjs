// Nobody stays in a slate's call after they leave the slate: every way off it (the canvas going, the right to see it
// gone) leaves the call at once, stops this page's microphone and camera, and tells the server which call it was.
// A join still on its way when the page leaves does not go on.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { callReleasing, callTurn, dailyCall, joinedCall, leavePageCall, setDailyCall, setJoinedCall } from '../web/app/imports/ui/components/huddle/daily-call.mjs'

const source = (path) => readFile(new URL(`../web/app/${path}`, import.meta.url), 'utf8')

// A stand-in for Daily's call object: its state, its local tracks, and what was asked of it.
function standIn({ state = 'joined-meeting', kinds = ['audio', 'video'], leaveFails = false } = {}) {
  const tracks = Object.fromEntries(kinds.map((kind) => [kind, { kind, readyState: 'live', stopped: 0, stop() { this.stopped += 1; this.readyState = 'ended' } }]))
  const daily = {
    state,
    left: 0,
    destroyed: 0,
    meetingState() { return this.state },
    async destroy() { this.destroyed += 1; await this.leave().catch(() => {}) },
    participants() { return { local: { local: true, tracks: Object.fromEntries(Object.entries(tracks).map(([k, t]) => [k, { state: 'playable', persistentTrack: t }])) } } },
    // (Daily answers a leave of a call already left at once, doing nothing; its destroy leaves first)
    async leave() { if (this.state === 'left-meeting') return; this.left += 1; if (leaveFails) throw new Error('offline'); this.state = 'left-meeting' },
  }
  return { daily, tracks }
}

test.beforeEach(() => { setDailyCall(null); setJoinedCall(null) })

test('off the slate: Daily leaves, the microphone and camera stop, the call object goes, the server hears the call id', async () => {
  const { daily, tracks } = standIn()
  setDailyCall(daily)
  setJoinedCall('call-1')
  const told = []
  const leaving = leavePageCall({ tell: (id) => told.push(id), release: true })
  assert.equal(dailyCall(), null, 'the page holds it no more')
  assert.ok(callReleasing(), 'a next huddle waits for it')
  await leaving
  assert.equal(daily.left, 1)
  assert.equal(tracks.audio.stopped, 1, 'the microphone stops')
  assert.equal(tracks.video.stopped, 1, 'the camera stops')
  assert.equal(daily.destroyed, 1, 'no later call reuses a stopped track')
  assert.deepEqual(told, ['call-1'])
  assert.equal(joinedCall(), null)
  await new Promise((r) => { setImmediate(r) })
  assert.equal(callReleasing(), null, 'then a new call object may be made')
})

test('the huddle turned off on the slate: the call is left, the call object and its devices are kept for the next call', async () => {
  const { daily, tracks } = standIn()
  setDailyCall(daily)
  setJoinedCall('call-0')
  const told = []
  await leavePageCall({ tell: (id) => told.push(id) })
  assert.equal(daily.left, 1)
  assert.equal(tracks.audio.stopped, 0)
  assert.equal(daily.destroyed, 0)
  assert.equal(dailyCall(), daily)
  assert.deepEqual(told, ['call-0'])
})

test('everything is read at once: it holds when the page lets go of the call object right after (the canvas unmounting)', async () => {
  const { daily, tracks } = standIn()
  setDailyCall(daily)
  setJoinedCall('call-2')
  const told = []
  const leaving = leavePageCall({ tell: (id) => told.push(id), release: true })
  setDailyCall(null)
  await leaving
  assert.equal(daily.left, 1)
  assert.equal(tracks.audio.readyState, 'ended')
  assert.deepEqual(told, ['call-2'])
})

test('a call object passed in is the one left (the huddle\'s own), whatever the page holds', async () => {
  const { daily } = standIn()
  await leavePageCall({ daily })
  assert.equal(daily.left, 1)
})

test('twice, or with no call: nothing breaks and the server hears it once', async () => {
  const told = []
  await leavePageCall({ tell: (id) => told.push(id) })
  const { daily } = standIn()
  setDailyCall(daily)
  setJoinedCall('call-3')
  await leavePageCall({ tell: (id) => told.push(id) })
  await leavePageCall({ tell: (id) => told.push(id) })
  assert.equal(daily.left, 1, 'a call already left is not left again')
  assert.deepEqual(told, ['call-3'])
})

test('a call never joined is not left; a call being joined is', async () => {
  const fresh = standIn({ state: 'new' })
  await leavePageCall({ daily: fresh.daily })
  assert.equal(fresh.daily.left, 0)
  const joining = standIn({ state: 'joining-meeting' })
  await leavePageCall({ daily: joining.daily })
  assert.equal(joining.daily.left, 1)
})

test('a leave that fails (offline) still stops the tracks and tells the server, and never throws', async () => {
  const { daily, tracks } = standIn({ leaveFails: true })
  setDailyCall(daily)
  setJoinedCall('call-4')
  const told = []
  await leavePageCall({ tell: (id) => { told.push(id); throw new Error('no server') }, release: true })
  assert.equal(tracks.audio.stopped, 1)
  assert.deepEqual(told, ['call-4'])
})

test('a screen being shared stops too; a track already ended is left alone', async () => {
  const { daily, tracks } = standIn({ kinds: ['audio', 'screenVideo'] })
  tracks.audio.readyState = 'ended'
  await leavePageCall({ daily, release: true })
  assert.equal(tracks.audio.stopped, 0)
  assert.equal(tracks.screenVideo.stopped, 1)
})

test('each leave moves the turn on, so a join still on its way can tell it should not go on', async () => {
  const before = callTurn()
  await leavePageCall()
  assert.equal(callTurn(), before + 1)
  assert.equal(dailyCall(), null)
})

test('the huddle joins only in its own turn and leaves through leavePageCall, with the page\'s call id', async () => {
  const huddle = await source('imports/ui/components/huddle/CollaborationHuddle.jsx')
  const join = huddle.slice(huddle.indexOf('async function provisionAndJoinRoom'), huddle.indexOf('useEffect(', huddle.indexOf('async function provisionAndJoinRoom')))
  assert.match(join, /const mine = callTurn\(\)[\s\S]*methods\.daily\.join[\s\S]*if \(callTurn\(\) !== mine\) \{ tellLeft\(callId\); return \}[\s\S]*setJoinedCall\(callId\)[\s\S]*callObject\.join\([\s\S]*if \(callTurn\(\) !== mine\) \{ leavePageCall\(/)
  const end = huddle.slice(huddle.indexOf('function endHuddle'), huddle.indexOf('function endHuddle') + 600)
  assert.match(end, /leavePageCall\(\{ daily: callObject, tell: tellLeft, release \}\)/)
  assert.doesNotMatch(end, /joined\?\.callId/, 'not the first render\'s call id (the leave on unmount runs with it)')
  assert.match(huddle, /useEffect\(\s*\(\) => \(\) => \{\s*endHuddle\(\{ release: true \}\)/, 'the canvas going leaves the call and lets go of its devices')
})

test('no right to see the slate any more: the page leaves the call before it moves on', async () => {
  const canvas = await source('imports/ui/pages/Canvas.jsx')
  const lost = canvas.slice(canvas.indexOf('onLost: (now) => {'), canvas.indexOf('onBack: () => {'))
  const leave = lost.indexOf('leavePageCall(')
  assert.match(lost, /leavePageCall\(\{[^\n]*release: true \}\)/)
  assert.ok(leave > 0, 'onLost leaves the call')
  assert.ok(lost.indexOf('setHuddleEnabled(false)') < leave)
  assert.ok(leave < lost.indexOf('history('), 'before the page moves on')
  assert.ok(leave < lost.indexOf('isReadOnly'), 'only where the slate is gone: view only keeps the call')
})

test('off the slate twice (no access, then the canvas going): left and destroyed once, the server told once', async () => {
  const { daily } = standIn()
  setDailyCall(daily)
  setJoinedCall('call-5')
  const told = []
  const first = leavePageCall({ tell: (id) => told.push(id), release: true })
  const second = leavePageCall({ daily, tell: (id) => told.push(id), release: true })
  await Promise.all([first, second])
  assert.equal(daily.left, 1)
  assert.equal(daily.destroyed, 1)
  assert.deepEqual(told, ['call-5'])
})

test('a new huddle waits for the last call object to be let go of, then makes its own', async () => {
  const island = await source('imports/ui/components/huddle/HuddleIsland.jsx')
  assert.match(island, /callReleasing\(\) \? null : DailyIframe\.getCallInstance\(\) \?\? DailyIframe\.createCallObject\(\)/)
  assert.match(island, /pending\.then\(\(\) => \{ if \(on\) wait\(\) \}\)/)
  assert.match(island, /if \(!callObject\) return null/)
})
