// The side panel inside a Zoom meeting (enterprise/client/live/zoom-panel-model.mjs): while Zoom has
// not turned listening inside meetings on it is one honest sentence (no control); a Zoom older than
// 6.5.5 is told so; Start runs live.zoom.prepare first, then zoomSdk.startRTMS, then posts the notice
// in the meeting chat; the chat notice's words; Pause and Stop ask the server, then Zoom; the bar.
// Run with --import ./scripts/enterprise-resolve.mjs.
import test from 'node:test'
import assert from 'node:assert/strict'
import { chatNotice, clientSupported, panelView, readPanel, savePanel, startListening, stopListening, zoomBar, ZOOM_SDK_CAPABILITIES } from '../enterprise/client/live/zoom-panel-model.mjs'
import { ZOOM_WORDS } from '../enterprise/common/live/words.mjs'

const ON = { rtms: true, panel: true }
const IN_MEETING = { inZoom: true, runningContext: 'inMeeting', clientVersion: '6.5.5.24000' }

test('with Zoom\'s pieces off, the panel is one honest sentence that points to browser listening', () => {
  for (const flags of [{ rtms: false, panel: false }, { rtms: true, panel: false }, { rtms: false, panel: true }]) {
    const view = panelView({ flags, zoom: IN_MEETING, signedIn: true })
    assert.equal(view.kind, 'off')
    assert.equal(view.text, ZOOM_WORDS.panelOff)
    assert.match(view.text, /Listen to a call/)
  }
  // signed out: sign in first, whatever the flags
  assert.equal(panelView({ flags: null, signedIn: false }).kind, 'sign-in')
  assert.equal(panelView({ flags: ON, zoom: IN_MEETING, signedIn: true }).kind, 'pick')
})

test('an older Zoom client, outside Zoom and outside a meeting each get a clear message', () => {
  assert.equal(clientSupported('6.5.5'), true)
  assert.equal(clientSupported('6.5.10.1'), true)
  assert.equal(clientSupported('6.6.0'), true)
  assert.equal(clientSupported('7.0'), true)
  assert.equal(clientSupported('6.5.4.9999'), false)
  assert.equal(clientSupported('5.17.11'), false)
  assert.equal(clientSupported(''), false)
  assert.deepEqual(panelView({ flags: ON, zoom: { ...IN_MEETING, clientVersion: '6.4.0' }, signedIn: true }), { kind: 'old-client', text: ZOOM_WORDS.oldClient })
  assert.match(ZOOM_WORDS.oldClient, /6\.5\.5/)
  assert.equal(panelView({ flags: ON, zoom: { inZoom: false }, signedIn: true }).kind, 'not-in-zoom')
  assert.equal(panelView({ flags: ON, zoom: { ...IN_MEETING, runningContext: 'inMainClient' }, signedIn: true }).kind, 'not-in-meeting')
  assert.ok(ZOOM_SDK_CAPABILITIES.includes('startRTMS') && ZOOM_SDK_CAPABILITIES.includes('sendMessageToChat') && ZOOM_SDK_CAPABILITIES.includes('getAppContext'))
})

function fakes({ prepareFails = false, startFails = false, chatFails = false, running = false } = {}) {
  const order = []
  const sdk = {
    getAppContext: async () => { order.push('getAppContext'); return { context: 'sealed-context' } },
    startRTMS: async () => { order.push('startRTMS'); if (startFails) throw new Error('The host did not approve.') },
    stopRTMS: async () => { order.push('stopRTMS') },
    sendMessageToChat: async ({ message }) => { order.push(['chat', message]); if (chatFails) throw new Error('no') },
  }
  const call = async (method, input) => {
    order.push([method, input])
    if (method === 'live.zoom.prepare') {
      if (prepareFails) throw Object.assign(new Error('x'), { reason: 'Listening to calls is part of Slatebox Pro and Business.' })
      return { state: running ? 'running' : 'pending', shareId: 'share1', starterName: 'Priya Shah' }
    }
    return { ok: true }
  }
  return { sdk, call, order }
}

test('Start runs prepare, then the chat notice, then startRTMS: listening never starts unannounced', async () => {
  const f = fakes()
  const out = await startListening({ sdk: f.sdk, call: f.call, meetingUuid: 'm1', shareId: 'share1', origin: 'https://slatebox.com', timeZone: 'America/Chicago' })
  assert.equal(out.ok, true)
  assert.equal(out.told, true)
  assert.deepEqual(f.order.map((x) => (Array.isArray(x) ? x[0] : x)), ['getAppContext', 'live.zoom.prepare', 'chat', 'startRTMS'])
  assert.deepEqual(f.order[1][1], { shareId: 'share1', meetingUuid: 'm1', appContext: 'sealed-context', timeZone: 'America/Chicago' })
  assert.equal(f.order[2][1], 'Slatebox agent is building a slate from this call, started by Priya: https://slatebox.com/live/notice https://slatebox.com/canvas/share1. Say "Slatebox stop" or "Slatebox opt out".')
  // refused by prepare: Zoom is never asked to share the audio
  const refused = fakes({ prepareFails: true })
  const no = await startListening({ sdk: refused.sdk, call: refused.call, meetingUuid: 'm1', shareId: 'share1' })
  assert.deepEqual(no, { ok: false, step: 'prepare', message: 'Listening to calls is part of Slatebox Pro and Business.' })
  assert.ok(!refused.order.includes('startRTMS'))
  // Zoom refused to start: the waiting row is let go
  const startFails = fakes({ startFails: true })
  const failed = await startListening({ sdk: startFails.sdk, call: startFails.call, meetingUuid: 'm1', shareId: 'share1' })
  assert.equal(failed.step, 'start')
  assert.deepEqual(startFails.order.at(-1), ['live.zoom.stop', { meetingUuid: 'm1' }])
  // the chat did not take the notice: nothing starts (Zoom is never asked to share the audio, the
  // waiting row is let go), and the person is given it to paste
  const chat = fakes({ chatFails: true })
  const quiet = await startListening({ sdk: chat.sdk, call: chat.call, meetingUuid: 'm1', shareId: 'share1', origin: 'https://slatebox.com' })
  assert.equal(quiet.ok, false)
  assert.equal(quiet.step, 'tell')
  assert.equal(quiet.message, ZOOM_WORDS.chatFailed)
  assert.match(quiet.notice, /Slatebox opt out/)
  assert.ok(!chat.order.includes('startRTMS'))
  assert.deepEqual(chat.order.at(-1), ['live.zoom.stop', { meetingUuid: 'm1' }])
  // they posted it themselves: Start again with told true starts without sending it again
  const posted = fakes({ chatFails: true })
  const after = await startListening({ sdk: posted.sdk, call: posted.call, meetingUuid: 'm1', shareId: 'share1', told: true })
  assert.equal(after.ok, true)
  assert.deepEqual(posted.order.map((x) => (Array.isArray(x) ? x[0] : x)), ['getAppContext', 'live.zoom.prepare', 'startRTMS'])
  // already streaming (another tab of the panel): no second startRTMS
  const already = fakes({ running: true })
  await startListening({ sdk: already.sdk, call: already.call, meetingUuid: 'm1', shareId: 'share1' })
  assert.ok(!already.order.includes('startRTMS'))
})

test('the chat notice names who started it and says how to stop it or opt out', () => {
  assert.equal(chatNotice({ starterName: 'Priya Shah', origin: 'https://test.slatebox.com', shareId: 'a b' }),
    'Slatebox agent is building a slate from this call, started by Priya: https://test.slatebox.com/live/notice https://test.slatebox.com/canvas/a%20b. Say "Slatebox stop" or "Slatebox opt out".')
  assert.equal(chatNotice({}), 'Slatebox agent is building a slate from this call, started by someone in this call. Say "Slatebox stop" or "Slatebox opt out".')
})

test('Pause and Stop ask the server, then Zoom stops sharing the audio', async () => {
  const f = fakes()
  await stopListening({ sdk: f.sdk, call: f.call, meetingUuid: 'm1', pause: true })
  assert.deepEqual(f.order, [['live.zoom.stop', { meetingUuid: 'm1', pause: true }], 'stopRTMS'])
})

test('the bar: waiting, listening with its controls, paused, dropped and ended', () => {
  assert.equal(zoomBar({ state: 'none' }).kind, 'start')
  assert.deepEqual(zoomBar({ state: 'waiting' }), { kind: 'waiting', text: ZOOM_WORDS.waiting })
  const live = zoomBar({ state: 'listening', startedAt: new Date(0).toISOString(), undoable: 2, speakers: [{ label: 'Ben', out: false }], minutesLeft: 12 }, { cloud: true, now: 65_000 })
  assert.equal(live.kind, 'bar')
  assert.equal(live.bar.elapsed, '1:05')
  assert.deepEqual(live.bar.controls, { pause: true, resume: false, stop: true, undo: true, undoAll: true, instruct: true, optOut: true })
  assert.match(live.bar.minutes, /12 listening minutes/)
  // a self-hosted server shows no minutes
  assert.equal(zoomBar({ state: 'listening', minutesLeft: 12 }, { cloud: false }).bar.minutes, null)
  const paused = zoomBar({ state: 'paused', undoable: 0 })
  assert.equal(paused.bar.controls.resume, true)
  assert.equal(paused.bar.controls.undo, false)
  assert.deepEqual(zoomBar({ state: 'dropped' }), { kind: 'start', text: ZOOM_WORDS.dropped, resume: true })
  assert.equal(zoomBar({ state: 'ended' }).text, ZOOM_WORDS.stopped)
})

test('the panel remembers its meeting for the canvas in this tab', () => {
  const store = new Map()
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) }
  assert.equal(readPanel(storage), null)
  savePanel(storage, { meetingUuid: 'm1' }, 1000)
  assert.equal(readPanel(storage, 2000).meetingUuid, 'm1')
  assert.equal(readPanel(storage, 1000 + 13 * 3600_000), null)
})
