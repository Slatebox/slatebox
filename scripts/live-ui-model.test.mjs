// Listen to a call, Tell the room and the Listening bar, as pure rules
// (enterprise/client/live/live-ui-model.mjs), and the Listening badge's rows
// (enterprise/live/listening.mjs) and the notice page (enterprise/live/notice-page.mjs).
// Run with --import ./scripts/enterprise-resolve.mjs.
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  afterCatchUp, afterUndoAll, barState, dialogState, formatElapsed, initialLiveState, listenButtonState, liveReducer, liveSocketUrl,
  meetingLinkProblem, noticeLinks, onMac, peekCarry, saveCarry, starterName, takeCarry, tellTheRoomText, viewerBadge, CARRY_MS,
} from '../enterprise/client/live/live-ui-model.mjs'
import { PRO_SHEET_PATH } from '../enterprise/client/live/gate-model.mjs'
import { listeningRow, firstName } from '../enterprise/live/listening.mjs'
import { NOTICE_PATH, noticePage, noticeRoute, providerName } from '../enterprise/live/notice-page.mjs'
import { LIVE_WORDS, NOTICE_WORDS, UI_WORDS } from '../enterprise/common/live/words.mjs'

const PRICE = /\$\d|\b(prices?|pay|paid|payments?|upgrade|plans?|Pro|Business|minutes? left)\b/i
const available = { available: true, plan: 'pro', minutesLeft: 540, minutesPerMonth: 600, zoom: { rtms: false, panel: false, import: true } }
const location = { origin: 'https://app.slatebox.com', protocol: 'https:', host: 'app.slatebox.com' }

test('the button: editors only; hidden while loading or switched off; the minutes line on Cloud only', () => {
  assert.deepEqual(listenButtonState({ status: available, cloud: true, canEdit: false }), { kind: 'hidden' }, 'a viewer never sees Listen to a call')
  assert.deepEqual(listenButtonState({ status: null, cloud: true, canEdit: true }), { kind: 'hidden' })
  assert.deepEqual(listenButtonState({ status: available, cloud: true, canEdit: true }), { kind: 'button', minutes: '540 listening minutes left this month.' })
  // the administrator's switch off: nothing at all (no control that does nothing)
  assert.deepEqual(listenButtonState({ status: { available: false, code: 'turned-off' }, cloud: true, canEdit: true }), { kind: 'hidden' })
  assert.deepEqual(listenButtonState({ status: { available: false, code: 'turned-off' }, cloud: false, canEdit: true }), { kind: 'hidden' })
})

test('free Cloud shows the gate with one working action, never the dialog', () => {
  const view = listenButtonState({ status: { available: false, code: 'needs-plan', plan: null, gate: { manager: false, onTeam: false, proOnSale: true } }, cloud: true, canEdit: true })
  assert.equal(view.kind, 'gate')
  assert.match(view.gate.text, /part of Slatebox Pro and Business/)
  assert.deepEqual(view.gate.action, { kind: 'link', to: PRO_SHEET_PATH, label: 'Get Slatebox Pro' })
  // a team member who cannot buy: words, not a button
  const member = listenButtonState({ status: { available: false, code: 'needs-plan', gate: { manager: false, onTeam: true, proOnSale: true } }, cloud: true, canEdit: true })
  assert.equal(member.gate.action.kind, 'ask')
  // a team admin where Business is sold here
  const admin = listenButtonState({ status: { available: false, code: 'needs-plan', gate: { manager: true, onTeam: true, proOnSale: true } }, cloud: true, canEdit: true, billingHere: true })
  assert.equal(admin.gate.action.label, 'Get Slatebox Business')
  // minutes used up: the sentence, no action
  const used = listenButtonState({ status: { available: false, code: 'allowance-used', plan: 'pro' }, cloud: true, canEdit: true })
  assert.equal(used.kind, 'gate')
  assert.equal(used.gate.action, null)
})

test('self-host: no minutes, no prices, and no notice for people who cannot set a provider', () => {
  const selfHost = { available: true, plan: 'self-host', minutesLeft: null, minutesPerMonth: null, zoom: { panel: false } }
  assert.deepEqual(listenButtonState({ status: selfHost, cloud: false, canEdit: true }), { kind: 'button', minutes: null })
  assert.deepEqual(listenButtonState({ status: { available: false, code: 'no-provider' }, cloud: false, canEdit: true }), { kind: 'hidden' })
  const admin = listenButtonState({ status: { available: false, code: 'no-provider' }, cloud: false, canEdit: true, serverAdmin: true })
  assert.equal(admin.kind, 'gate')
  assert.match(admin.gate.text, /server administrator chooses one/)
  assert.doesNotMatch(admin.gate.text, PRICE)
  // even a plan code reaching a self-hosted page is said without a plan
  const odd = listenButtonState({ status: { available: false, code: 'needs-plan' }, cloud: false, canEdit: true })
  assert.doesNotMatch(odd.gate.text, PRICE)
  assert.equal(odd.gate.action, null)
  // the bar on self-host: no minutes line, whatever the socket says
  const live = liveReducer(liveReducer(liveReducer(initialLiveState, { type: 'start', source: 'tab' }), { type: 'server', msg: { type: 'ready', sessionId: 's1', inRate: 16000, resumed: false, limits: {} } }, 1000), { type: 'server', msg: { type: 'status', state: 'listening', minutesLeft: 30, speakers: [] } })
  assert.equal(barState(live, { cloud: false, now: 2000 }).minutes, null)
  assert.equal(barState(live, { cloud: true, plan: 'pro', now: 2000 }).minutes, '30 listening minutes left this month.')
  assert.equal(barState(live, { cloud: true, plan: 'business', now: 2000 }).minutes, '30 listening minutes left for your team this month.')
})

test('Start stays disabled until Tell the room', () => {
  const before = dialogState({ source: 'tab', told: false })
  assert.equal(before.canStart, false)
  assert.equal(before.hint, UI_WORDS.tellFirst)
  assert.equal(dialogState({ source: 'mic', told: false }).canStart, false)
  const after = dialogState({ source: 'tab', told: true })
  assert.equal(after.canStart, true)
  assert.equal(after.hint, null)
  assert.equal(after.withMic, true, 'a tab offers the microphone too')
  assert.equal(dialogState({ source: 'mic', told: true }).withMic, false)
  assert.equal(dialogState({ source: 'tab', told: true, starting: true }).canStart, false, 'not twice')
  assert.equal(dialogState({ source: 'tab', told: true, tabSupported: false }).canStart, false, 'a browser that cannot share a tab')
  assert.equal(dialogState({ source: 'mic', told: true, tabSupported: false }).canStart, true)
  // Zoom is not a capture here: no Start
  assert.equal(dialogState({ source: 'zoom', told: true }).canStart, false)
  // a meeting link that is not one keeps Start off, with the sentence
  const bad = dialogState({ source: 'tab', told: true, meetingLink: 'not a link' })
  assert.equal(bad.canStart, false)
  assert.equal(bad.hint, UI_WORDS.meetingLinkBad)
  assert.equal(meetingLinkProblem(''), null)
  assert.equal(meetingLinkProblem('https://zoom.us/j/123'), null)
  assert.equal(meetingLinkProblem('javascript:alert(1)'), UI_WORDS.meetingLinkBad)
})

test('the Zoom line appears only as a sentence while the flag is off', () => {
  const off = dialogState({ source: 'zoom', told: false, zoom: { panel: false }, cloud: true })
  assert.deepEqual(off.zoomLine, { kind: 'sentence', text: 'Listening inside Zoom is waiting on Zoom\'s review. Use a call tab or your microphone for now.' })
  // a self-hosted server registers its own Zoom app: no word of Zoom's review there
  const selfHost = dialogState({ source: 'zoom', told: false, zoom: { panel: false } })
  assert.deepEqual(selfHost.zoomLine, { kind: 'sentence', text: 'Listening inside Zoom is turned off on this server. Use a call tab or your microphone.' })
  const on = dialogState({ source: 'zoom', told: false, zoom: { panel: true } })
  assert.equal(on.zoomLine.kind, 'action')
  assert.equal(on.zoomLine.text, 'Open Slatebox in Zoom\'s Apps panel')
  // the Mac desktop app note, for a tab on a Mac
  assert.equal(dialogState({ source: 'tab', mac: true }).macNote, UI_WORDS.macZoom)
  assert.match(UI_WORDS.macZoom, /Join from the browser or use your microphone/)
  assert.equal(dialogState({ source: 'mic', mac: true }).macNote, null)
  assert.equal(onMac('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)'), true)
  assert.equal(onMac('Mozilla/5.0 (Windows NT 10.0)', 'Win32'), false)
})

test('Tell the room copies the notice: first name, notice page, slate, and the opt-out page once it is open', () => {
  const user = { profile: { firstName: 'Priya', lastName: 'Shah' } }
  assert.equal(starterName(user), 'Priya')
  assert.equal(starterName({ profile: { name: 'Sam Lee' } }), 'Sam')
  assert.deepEqual(noticeLinks(location, 'abc'), { noticeLink: 'https://app.slatebox.com/live/notice', slateLink: 'https://app.slatebox.com/canvas/abc' })
  assert.equal(tellTheRoomText({ user, location, shareId: 'abc' }),
    'Slatebox agent is building a slate from this call, started by Priya: https://app.slatebox.com/live/notice https://app.slatebox.com/canvas/abc. Say "Slatebox opt out" to stop it hearing you. It keeps no audio and never quotes anyone.')
  assert.match(tellTheRoomText({ user, location, shareId: 'abc', optOutPath: '/live/optout/abcdefghjk' }), /or use https:\/\/app\.slatebox\.com\/live\/optout\/abcdefghjk to stop it hearing you/)
})

test('a session from ready to the recap: saves, undo, notices, catch up, moving and the end', () => {
  let s = liveReducer(initialLiveState, { type: 'start', source: 'tab' })
  assert.equal(s.phase, 'opening')
  assert.equal(barState(s), null, 'no bar until the socket opens')
  s = liveReducer(s, { type: 'connecting' })
  assert.equal(barState(s).label, UI_WORDS.starting)
  s = liveReducer(s, { type: 'server', msg: { type: 'ready', sessionId: 'sess-1', inRate: 16000, resumed: false, limits: {}, optout: '/live/optout/abcdefghjk', elapsedMs: 0 } }, 10_000)
  assert.equal(s.phase, 'live')
  assert.equal(s.optoutPath, '/live/optout/abcdefghjk')
  s = liveReducer(s, { type: 'server', msg: { type: 'status', state: 'listening', minutesLeft: null, speakers: [{ label: 'Speaker 1', out: false }] } })
  let bar = barState(s, { now: 75_000 })
  assert.equal(bar.label, 'Listening')
  assert.equal(bar.elapsed, '1:05')
  assert.deepEqual(bar.controls, { pause: true, resume: false, stop: true, undo: false, undoAll: false, instruct: true, optOut: true })
  s = liveReducer(s, { type: 'server', msg: { type: 'saved', receiptId: 'r1', summary: 'Added 3 notes', counts: { added: 3 } } })
  s = liveReducer(s, { type: 'server', msg: { type: 'saved', receiptId: 'r2', summary: 'Added a decision', counts: { added: 1 } } })
  bar = barState(s)
  assert.equal(bar.controls.undo, true)
  assert.equal(bar.message, 'Saved: Added a decision')
  s = liveReducer(s, { type: 'server', msg: { type: 'undone', ok: true, receiptId: 'r2', message: 'The agent took back its last update.' } })
  assert.equal(s.undoable, 1)
  s = liveReducer(s, { type: 'server', msg: { type: 'undone', ok: false, receiptId: null, message: 'Agents are paused.' } })
  assert.equal(s.undoable, 1, 'a refused undo takes nothing back')
  // paused by the person
  s = liveReducer(s, { type: 'server', msg: { type: 'status', state: 'paused', minutesLeft: null, speakers: [] } })
  bar = barState(s)
  assert.equal(bar.label, 'Paused')
  assert.equal(bar.controls.pause, false)
  assert.equal(bar.controls.resume, true)
  s = liveReducer(s, { type: 'server', msg: { type: 'status', state: 'listening', minutesLeft: null, speakers: [] } })
  // agents paused on the slate, then resumed: Catch up is offered once
  s = liveReducer(s, { type: 'server', msg: { type: 'notice', reason: 'agents-paused', seconds: 0 } })
  assert.equal(s.agentsPaused, true)
  s = liveReducer(s, { type: 'server', msg: { type: 'notice', reason: 'catch-up', seconds: 0 } })
  assert.equal(barState(s).catchUp, true)
  assert.equal(afterCatchUp(s, { ok: false, code: 'agents_paused', message: 'still paused' }).catchUp, true)
  s = afterCatchUp(s, { ok: true, message: 'The agent caught up with the call.' })
  assert.equal(barState(s).catchUp, false)
  // undo everything
  assert.equal(afterUndoAll(s, { ok: true, count: 1, message: 'The agent took back its update from this call.' }).undoable, 0)
  // the server moves: reconnecting, the clock carried on
  const started = s.startedAt
  s = liveReducer(s, { type: 'server', msg: { type: 'closing', reason: 'moving', message: 'Reconnecting the agent…', reconnect: { ticket: 'x'.repeat(43) } } })
  assert.equal(s.phase, 'reconnecting')
  assert.equal(barState(s).label, UI_WORDS.reconnecting)
  s = liveReducer(s, { type: 'server', msg: { type: 'ready', sessionId: 'sess-1', inRate: 16000, resumed: true, limits: {}, elapsedMs: 70_000 } }, 90_000)
  assert.equal(s.startedAt, started, 'the same session keeps its time')
  // Stop: the end (the agent adds its recap on the server)
  s = liveReducer(s, { type: 'stop' })
  assert.equal(s.phase, 'ended')
  assert.match(barState(s).ended, /The agent stopped listening/)
  assert.equal(liveReducer(s, { type: 'server', msg: { type: 'saved', receiptId: 'r9', summary: 'x', counts: {} } }), s, 'nothing after the end')
  assert.deepEqual(liveReducer(s, { type: 'dismiss' }), { ...initialLiveState })
})

test('a failure before the socket opens says why, and shows no bar', () => {
  const s = liveReducer(liveReducer(initialLiveState, { type: 'start', source: 'tab' }), { type: 'failed', error: { code: 'no-tab-audio', message: UI_WORDS.noTabAudio } })
  assert.equal(s.phase, 'failed')
  assert.equal(barState(s), null)
  assert.equal(s.error.message, UI_WORDS.noTabAudio)
  // a socket that drops without a closing message
  const live = liveReducer(liveReducer(initialLiveState, { type: 'start' }), { type: 'server', msg: { type: 'ready', sessionId: 's', inRate: 16000, resumed: false, limits: {} } })
  assert.equal(liveReducer(live, { type: 'socket-closed', code: 1006 }).phase, 'ended')
})

test('a viewer sees the badge only: read-only, never their own session as a badge', () => {
  assert.equal(viewerBadge([]), null)
  assert.equal(viewerBadge([{ mine: true, paused: false, starterName: 'Ana' }]), null, 'the starter sees their bar instead')
  assert.deepEqual(viewerBadge([{ mine: false, paused: false, starterName: 'Ana' }]), { text: 'Listening: the Slatebox agent is building this slate from a call started by Ana.', paused: false, count: 1 })
  assert.equal(viewerBadge([{ mine: false, paused: true, starterName: null }]).text, 'Paused: the Slatebox agent stopped listening to the call for now.')
  // and the viewer's own controls: none (the button is editors only)
  assert.deepEqual(listenButtonState({ status: available, cloud: true, canEdit: false }), { kind: 'hidden' })
})

test('the badge rows: only that it listens, never words, provider, cost or ids', () => {
  const now = Date.parse('2026-11-29T15:00:00Z')
  const doc = {
    _id: 's1', userId: 'ana', slateId: 'slate-1', state: 'open', paused: false, source: 'device', provider: 'deepgram', costMicros: 900,
    startedAt: new Date(now - 60_000), lastTickAt: new Date(now - 30_000),
  }
  const row = listeningRow(doc, { viewerId: 'ben', starter: { profile: { firstName: 'Ana', lastName: 'Lopez' } }, now })
  assert.deepEqual(Object.keys(row).sort(), ['mine', 'paused', 'source', 'startedAt', 'starterName'])
  assert.equal(row.starterName, 'Ana')
  assert.equal(row.mine, false)
  assert.equal(listeningRow(doc, { viewerId: 'ana', now }).mine, true)
  assert.equal(listeningRow({ ...doc, state: 'ended' }, { now }), null)
  assert.equal(listeningRow({ ...doc, lastTickAt: new Date(now - 10 * 60_000) }, { now }), null, 'a server that stopped ticking')
  assert.equal(firstName({ profile: { name: 'Sam Lee' } }), 'Sam')
})

test('the notice page names the services, the retention and no training, and never a price', async () => {
  assert.equal(NOTICE_PATH, '/live/notice')
  assert.equal(providerName('Deepgram (call transcription)'), 'Deepgram')
  const html = noticePage({ listen: 'Deepgram (call transcription)', build: 'OpenAI', retentionDays: 30 })
  assert.match(html, /Speech to text: Deepgram\. Building the slate: OpenAI\./)
  assert.match(html, /kept 30 days, then deleted/)
  assert.match(html, /never uses a call to train models/)
  assert.match(html, /Slatebox opt out/)
  assert.doesNotMatch(html, /<script/i)
  assert.doesNotMatch(html.replace(/<[^>]+>/g, ' '), PRICE)
  assert.match(noticePage({ retentionDays: 0 }), /neither are the agent&#39;s working notes/)
  assert.match(noticePage({}), /the service this server&#39;s administrator chose/)
  // the route answers even before Live started
  const route = noticeRoute({ about: () => null })
  const res = { headers: {}, setHeader(k, v) { this.headers[k] = v }, end(body) { this.body = body } }
  await route.handler({}, res)
  assert.equal(res.statusCode, 200)
  assert.match(res.headers['Content-Security-Policy'], /default-src 'none'/)
  assert.match(res.body, /The Slatebox agent in your call/)
})

test('the socket address, the clock and the reload hand-off', () => {
  assert.equal(liveSocketUrl(location), 'wss://app.slatebox.com/live/ws')
  assert.equal(liveSocketUrl({ protocol: 'http:', host: 'localhost:3000' }), 'ws://localhost:3000/live/ws')
  assert.equal(formatElapsed(0), '0:00')
  assert.equal(formatElapsed(65_000), '1:05')
  assert.equal(formatElapsed(3_725_000), '1:02:05')
  const mem = new Map()
  const storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v), removeItem: (k) => mem.delete(k) }
  saveCarry(storage, { shareId: 'abc', ticket: 't'.repeat(43), source: 'tab', withMic: true }, 1000)
  assert.equal(peekCarry(storage, { shareId: 'other' }, 2000), null, 'another slate')
  assert.equal(peekCarry(storage, { shareId: 'abc' }, 1000 + CARRY_MS + 1), null, 'past the ticket')
  assert.equal(takeCarry(storage, { shareId: 'abc' }, 2000).source, 'tab')
  assert.equal(peekCarry(storage, { shareId: 'abc' }, 2000), null, 'taken once')
})

test('a reload waits for every live session on the page (voice and listening) to hand itself over', async () => {
  const { registerVoice, reloadPage } = await import('../web/app/imports/ui/voice/voiceReload.js')
  let reloaded = 0
  globalThis.window = { location: { reload: () => { reloaded += 1 } } }
  const handed = []
  const offVoice = registerVoice({ pauseForReload: async () => { handed.push('voice') } })
  const offLive = registerVoice({ pauseForReload: () => new Promise((resolve) => setTimeout(() => { handed.push('live'); resolve() }, 10)) })
  reloadPage()
  assert.equal(reloaded, 0, 'not before they handed over')
  await new Promise((resolve) => setTimeout(resolve, 30))
  assert.deepEqual(handed.sort(), ['live', 'voice'])
  assert.equal(reloaded, 1)
  offVoice()
  offLive()
  reloadPage()
  assert.equal(reloaded, 2, 'with none, at once')
  delete globalThis.window
})

test('a free try\'s last minute says so, never "the last listening minute this month" (growth tick 45)', () => {
  let s = liveReducer(initialLiveState, { type: 'start', source: 'mic' })
  s = liveReducer(s, { type: 'connecting' })
  s = liveReducer(s, { type: 'server', msg: { type: 'ready', sessionId: 'sess-t', inRate: 16000, resumed: false, limits: {}, elapsedMs: 0 } }, 0)
  s = liveReducer(s, { type: 'server', msg: { type: 'notice', reason: 'allowance', seconds: 60 } })
  const tryBar = barState(s, { cloud: true, plan: 'try', now: 1000 })
  assert.equal(tryBar.message, LIVE_WORDS.cloud.tryLastMinute)
  assert.match(tryBar.message, /last minute of your free try/)
  assert.doesNotMatch(tryBar.message, /this month/)
  // Pro's and Business's months keep the month's words; a self-hosted server never has a try
  assert.equal(barState(s, { cloud: true, plan: 'pro', now: 1000 }).message, NOTICE_WORDS.allowance)
  assert.equal(barState(s, { cloud: true, plan: 'business', now: 1000 }).message, NOTICE_WORDS.allowance)
  assert.equal(barState(s, { cloud: false, plan: 'try', now: 1000 }).message, NOTICE_WORDS.allowance)
  // any later line replaces it as before
  s = liveReducer(s, { type: 'server', msg: { type: 'saved', receiptId: 'r1', summary: 'Added 2 notes', counts: { added: 2 } } })
  assert.equal(barState(s, { cloud: true, plan: 'try', now: 2000 }).message, UI_WORDS.saved('Added 2 notes'))
})
