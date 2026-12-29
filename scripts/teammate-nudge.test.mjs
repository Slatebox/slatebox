// "Bring a teammate" (growth tick 28): the calm card that offers a slate's edit link once the person has made
// something on their own private slate, and Send through the device's share sheet in it and in the Share dialog.
// imports/api/common/teammate-nudge.mjs, imports/api/client/send-link.mjs, TeammateNudge.jsx, SlateSharing.jsx.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import {
  TEAMMATE_ADDED, TEAMMATE_COPY, TEAMMATE_KEPT_EVENT, TEAMMATE_KEPT_PAUSE_MS, TEAMMATE_KEPT_PREFIX, TEAMMATE_MIN_MS, TEAMMATE_QUIET_DAYS, TEAMMATE_SEEN_KEY,
  TEAMMATE_SETTLE_MS, editLinkUrl, markTeammateKept, quietOver, teammateDue, teammateKeptAt, teammateKeptKey, teammateReason, teammateWaitMs,
} from '../web/app/imports/api/common/teammate-nudge.mjs'
import { SIDE_STEPS, STEPS, TEAMMATE_REASONS, TEAMMATE_STEPS, TEAMMATE_STEP_LABELS, teammateReasonKind } from '../web/app/imports/api/common/growth.mjs'
import { createGrowthFunnel } from '../web/app/server/growth/funnel-core.mjs'
import { SEND_LABEL, canSendLink, sendLink } from '../web/app/imports/api/client/send-link.mjs'
import { privateTitle, privateWords } from '../web/app/imports/api/common/private-words.mjs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const ready = { own: true, private: true, notes: 7, baseNotes: 5, sinceMs: TEAMMATE_MIN_MS }

test('teammateDue: after two more notes and a minute, on the person\'s own private slate only', () => {
  assert.equal(TEAMMATE_ADDED, 2)
  assert.equal(TEAMMATE_MIN_MS, 60_000)
  assert.equal(teammateDue(ready), true)
  // never on opening, never before a minute, never for one note
  assert.equal(teammateDue({ ...ready, sinceMs: TEAMMATE_MIN_MS - 1 }), false)
  assert.equal(teammateDue({ ...ready, notes: 6 }), false)
  assert.equal(teammateDue({ ...ready, notes: 5 }), false)
  // a slate that is not theirs, or that others can open already, has nothing to ask
  assert.equal(teammateDue({ ...ready, own: false }), false)
  assert.equal(teammateDue({ ...ready, private: false }), false)
  assert.equal(teammateDue({ ...ready, private: undefined }), false)
  // a student account never opens a slate to a link; never on a phone, under the conversation or the Listening UI
  for (const key of ['student', 'phone', 'covered']) assert.equal(teammateDue({ ...ready, [key]: true }), false, key)
  // once in a while per browser
  assert.equal(teammateDue({ ...ready, quiet: false }), false)
  // never beside the guest's save card, and for a guest only once that card has had its turn on this slate
  assert.equal(teammateDue({ ...ready, saveShowing: true }), false)
  assert.equal(teammateDue({ ...ready, guest: true }), false)
  assert.equal(teammateDue({ ...ready, guest: true, saveSeen: true }), true)
  assert.equal(teammateDue({ ...ready, guest: true, saveSeen: true, saveShowing: true }), false)
})

test('quietOver: shown again only TEAMMATE_QUIET_DAYS after the last time in this browser', () => {
  assert.equal(TEAMMATE_QUIET_DAYS, 14)
  assert.equal(TEAMMATE_SEEN_KEY, 'slatebox:teammate-nudge:seen')
  assert.equal(quietOver(null, '2026-12-04'), true)
  assert.equal(quietOver('garbage', '2026-12-04'), true)
  assert.equal(quietOver('2026-12-04', '2026-12-04'), false)
  assert.equal(quietOver('2026-11-21', '2026-12-04'), false)
  assert.equal(quietOver('2026-11-20', '2026-12-04'), true)
})

test('editLinkUrl: the slate\'s own /canvas/<key> link, from the key configureLink answers', () => {
  assert.equal(editLinkUrl('Ab3dEf7h', 'https://app.slatebox.com'), 'https://app.slatebox.com/canvas/Ab3dEf7h')
  for (const bad of [null, undefined, '', 'a/b', '../x', 'x'.repeat(41), 42]) assert.equal(editLinkUrl(bad, 'https://app.slatebox.com'), null, String(bad))
  assert.equal(editLinkUrl('Ab3dEf7h', null), null)
})

test('the card\'s words: calm, plain, say "agent" never "AI", US spelling, no pressure', () => {
  assert.deepEqual(TEAMMATE_COPY.title, 'Bring a teammate')
  assert.equal(TEAMMATE_COPY.copy, 'Copy edit link')
  assert.equal(TEAMMATE_COPY.later, 'Not now')
  for (const line of Object.values(TEAMMATE_COPY)) {
    assert.doesNotMatch(line, /\bAI\b|!|colour|organis|behaviour|favourite|don't miss|hurry|now or never/i, line)
  }
  // "No account needed to join": an edit link opens for a guest, who edits without signing up
  assert.match(TEAMMATE_COPY.body, /No account needed to join\./)
  assert.equal(SEND_LABEL, 'Send…')
})

test('canSendLink and sendLink: only where the browser has a share sheet; a closed sheet is not a failure', async () => {
  assert.equal(canSendLink(undefined), false)
  assert.equal(canSendLink({}), false)
  assert.equal(canSendLink({ share() {} }), true)
  assert.equal(canSendLink({ share() {}, canShare: () => false }), false)
  assert.equal(canSendLink({ share() {}, canShare: () => { throw new Error('x') } }), false)
  const shared = []
  const nav = { share: async (data) => { shared.push(data) }, canShare: () => true }
  assert.equal(await sendLink({ url: 'https://app.slatebox.com/canvas/Ab3dEf7h', title: 'Launch plan' }, nav), 'sent')
  assert.deepEqual(shared, [{ url: 'https://app.slatebox.com/canvas/Ab3dEf7h', title: 'Launch plan', text: 'Work on Launch plan with me in Slatebox.' }])
  assert.equal(await sendLink({ url: 'https://app.slatebox.com/canvas/x', title: '  ' }, nav), 'sent')
  assert.equal(shared[1].title, 'a slate')
  const abort = Object.assign(new Error('closed'), { name: 'AbortError' })
  assert.equal(await sendLink({ url: 'https://x.test/canvas/a' }, { share: async () => { throw abort } }), 'cancelled')
  assert.equal(await sendLink({ url: 'https://x.test/canvas/a' }, { share: async () => { throw new Error('NotAllowed') } }), 'failed')
  assert.equal(await sendLink({ url: 'https://x.test/canvas/a' }, {}), 'unavailable')
  assert.equal(await sendLink({ url: 'javascript:alert(1)' }, nav), 'unavailable')
})

test('TeammateNudge: in the dock, once per browser while quiet, its share counted by source, no motion, no dead control', () => {
  const card = read('web/app/imports/ui/components/TeammateNudge.jsx')
  assert.match(card, /<CornerDockItem order=\{DOCK_ORDER\.teammate\}/)
  // marked as it shows (once in TEAMMATE_QUIET_DAYS per browser). Restated (growth tick 53): the rule now says why
  // (teammateReason), and the showing is reported with it, right after the mark.
  // (agent-slate-share-loop: the agent-made card does not take the once-in-a-while turn; see the test below)
  assert.match(card, /if \(!reason\) return\n\s*if \(reason !== 'agent-made'\) write\(TEAMMATE_SEEN_KEY, today\(\)\)\n\s*setShown\(true\)\n\s*setWhy\(reason\)\n\s*reportShown\(reason\)/)
  assert.match(card, /quiet: quietOver\(read\(TEAMMATE_SEEN_KEY\), today\(\)\)/)
  // the same link as the Share dialog's "Create edit link": unlisted, edit, with its source
  assert.match(card, /slateAccess\.configureLink, \{\s*slateId: slate\.options\?\.id, type: 'unlisted', permission: 'EDIT', source: send \? 'nudge-send' : 'nudge-copy',/)
  // Send shows only where there is a share sheet; Close and Not now always put it away
  assert.match(card, /\{canSendLink\(\) && <Button[^>]*data-teammate-nudge-send=""/)
  assert.match(card, /aria-label="Close" onClick=\{dismiss\}/)
  assert.match(card, /data-teammate-nudge-later="" sx=\{\{ textTransform: 'none' \}\} onClick=\{dismiss\}/)
  // a link that could not be copied is shown to copy by hand, never lost
  assert.match(card, /state: 'manual', url/)
  // no motion of its own (nothing for reduced motion to stop)
  assert.doesNotMatch(card, /transition|animation|@keyframes|Slide|Grow|Fade|Zoom|Collapse/)
  // never beside the guest's save card
  assert.match(card, /document\.querySelector\('\[data-guest-save-nudge\]'\)/)
  assert.match(read('web/app/imports/ui/components/MainPaper.jsx'), /<GuestSaveNudge \/>\n\s*<TeammateNudge \/>/)
})

test('the Share dialog: Send beside Copy link where the browser has a share sheet, and the server answers the link', () => {
  const sharing = read('web/app/imports/ui/components/slate/SlateSharing.jsx')
  assert.match(sharing, /\{canSendLink\(\) && <Button variant="outlined" disabled=\{busy\} data-share-send=""/)
  assert.match(sharing, /sendLink\(\{ url, title: slateName \}\)/)
  const access = read('web/app/server/methods/slateAccess.js')
  // the owner's own link key, for the page to copy or send; nothing for a slate made private
  assert.match(access, /return type !== 'private' && typeof link\?\.accessKey === 'string' \? \{ accessKey: link\.accessKey \} : undefined/)
})

// ---- growth tick 53: a kept agent result is "made something" ----------------------------------------------------------
const NOW = Date.parse('2026-12-05T12:00:00Z')
const kept = { own: true, private: true, notes: 40, baseNotes: 40, sinceMs: TEAMMATE_MIN_MS, keptAt: NOW - TEAMMATE_KEPT_PAUSE_MS, now: NOW }

test('teammateReason: an agent result kept on the slate asks without two more notes, after a pause with it', () => {
  assert.equal(TEAMMATE_KEPT_PAUSE_MS, 20_000)
  assert.equal(teammateReason(kept), 'kept')
  assert.equal(teammateDue(kept), true)
  // the board the agent built is the slate's notes when it opens again: no notes of their own needed
  assert.equal(teammateReason({ ...kept, keptAt: null }), null)
  // not under their hand: only TEAMMATE_KEPT_PAUSE_MS after the Keep
  assert.equal(teammateReason({ ...kept, keptAt: NOW - TEAMMATE_KEPT_PAUSE_MS + 1 }), null)
  // Restated (growth tick 53b): this pin encoded the bug TEST found. A member's kept result no longer waits the minute on
  // the slate (the start plan's reload starts it again); it waits only for the page to settle. A guest's still waits the
  // minute after the save card had its turn.
  assert.equal(teammateReason({ ...kept, sinceMs: TEAMMATE_MIN_MS - 1 }), 'kept')
  assert.equal(teammateReason({ ...kept, sinceMs: TEAMMATE_SETTLE_MS - 1 }), null)
  assert.equal(teammateReason({ ...kept, guest: true, saveSeen: true, sinceMs: TEAMMATE_MIN_MS - 1 }), null)
  // two notes of their own still ask, as before, and say so
  assert.equal(teammateReason({ ...kept, keptAt: null, notes: 42 }), 'notes')
  assert.equal(teammateReason({ ...ready }), 'notes')
  // a kept mark keeps every other rule: their own private slate, no student, no phone, nothing covering, quiet, the save card first
  for (const [key, value] of [['own', false], ['private', false], ['student', true], ['phone', true], ['covered', true], ['quiet', false], ['saveShowing', true]]) {
    assert.equal(teammateReason({ ...kept, [key]: value }), null, key)
  }
  assert.equal(teammateReason({ ...kept, guest: true }), null)
  assert.equal(teammateReason({ ...kept, guest: true, saveSeen: true }), 'kept')
  assert.equal(teammateReason({ ...kept, guest: true, saveSeen: true, saveShowing: true }), null)
  // nonsense marks are no mark
  for (const bad of [NaN, -5, 0, Infinity]) assert.equal(teammateReason({ ...kept, keptAt: bad }), null, String(bad))
  assert.equal(teammateReason(undefined), null)
})

test('markTeammateKept and teammateKeptAt: the time kept per slate in local storage, told to the page, never throwing', () => {
  const store = new Map()
  const storage = { setItem: (k, v) => store.set(k, v), getItem: (k) => store.get(k) ?? null }
  const said = []
  const target = { dispatchEvent: (event) => { said.push(event.type, event.detail?.shareId); return true } }
  markTeammateKept('abc123', storage, NOW, target)
  assert.equal(TEAMMATE_KEPT_PREFIX, 'slatebox:teammate-kept:')
  assert.equal(store.get(teammateKeptKey('abc123')), String(NOW))
  assert.equal(teammateKeptAt(storage.getItem(teammateKeptKey('abc123'))), NOW)
  assert.deepEqual(said, [TEAMMATE_KEPT_EVENT, 'abc123'])
  // nothing for no slate; private mode (a throwing store) and no window are fine
  markTeammateKept('', storage, NOW, target)
  markTeammateKept(null, storage, NOW, target)
  assert.equal(store.size, 1)
  assert.doesNotThrow(() => markTeammateKept('x', { setItem() { throw new Error('quota') } }, NOW, null))
  for (const bad of [null, undefined, '', 'soon', '12', '1e12', String(NOW) + 'x', 42]) assert.equal(teammateKeptAt(bad), null, String(bad))
})

test('the Keep and the start plan build mark the slate; the card reads the mark and reports why it showed', () => {
  const guestSave = read('web/app/imports/ui/components/GuestSaveNudge.jsx')
  // anyone's Keep (both conversations call markAgentKept), before the guest-only save mark
  assert.match(guestSave, /export function markAgentKept\(shareId\) \{\n\s*try \{\n\s*if \(shareId\) markTeammateKept\(shareId\)\n\s*if \(!shareId \|\| Meteor\.user\(\)\?\.isAnonymous !== true\) return/)
  for (const path of ['web/app/imports/ui/components/NativeCanvasConversation.jsx', 'web/app/imports/ui/components/workshop/WorkshopConversation.jsx']) {
    assert.match(read(path), /markAgentKept\(shareId\)/, path)
  }
  // the start conversation's plan built: marked as its boards are drawn in place (posture 12-11: no reload)
  const canvas = read('web/app/imports/ui/pages/Canvas.jsx')
  assert.match(canvas, /const startBuilt = \(out\) => \{\n\s*(?:\/\/[^\n]*\n\s*)?if \(out\?\.boards > 0\) markTeammateKept\(id\)/)
  assert.match(canvas, /onBuilt=\{startBuilt\}/)
  const card = read('web/app/imports/ui/components/TeammateNudge.jsx')
  assert.match(card, /const wait = teammateWaitMs\(\{ guest: Boolean\(user\?\.guest\), sinceMs: since, keptAt, now: Date\.now\(\), agentMade, agentAway \}\)/)
  assert.match(card, /\}, \[loaded, shown, shareId, notes, keptAt, user\?\.guest, agentMade, agentAway\]\)/)
  assert.match(card, /const keptAt = loaded \? teammateKeptAt\(read\(teammateKeptKey\(shareId\)\)\) : null/)
  assert.match(card, /keptAt,\n\s*now: Date\.now\(\),/)
  assert.match(card, /window\.addEventListener\(TEAMMATE_KEPT_EVENT, again\)/)
  // reported on Slatebox Cloud only, never with Do Not Track or Global Privacy Control, never in the way
  assert.match(card, /if \(!Meteor\.userId\(\) \|\| !growthOn\(Meteor\.settings\) \|\| privacySignal\(\)\) return\n\s*Meteor\.callAsync\(CONSTANTS\.methods\.growth\.teammate, \{ step: 'shown', reason \}\)\.catch\(\(\) => \{\}\)/)
  // the card's words did not change: no new pressure
  assert.equal(TEAMMATE_COPY.body, 'Send an edit link and work on this slate together. No account needed to join.')
})

test('growth: teammate-shown is a side step, once per account, kept with its reason only', async () => {
  assert.deepEqual(TEAMMATE_STEPS, ['teammate-shown'])
  assert.deepEqual(TEAMMATE_REASONS, ['kept', 'notes', 'team-start', 'agent-made'])
  assert.equal(TEAMMATE_STEP_LABELS['teammate-shown'], 'Saw Bring a teammate')
  assert.ok(SIDE_STEPS.includes('teammate-shown') && !STEPS.includes('teammate-shown'))
  assert.equal(teammateReasonKind('kept'), 'kept')
  for (const bad of ['', 'KEPT', 'kept.x', null, 3, 'nudge-copy']) assert.equal(teammateReasonKind(bad), null, String(bad))
  // the funnel: once per account, the reason as its kind, nothing for an account the beacon never reported
  const rows = []
  const people = new Map([['u1', { _id: 'u1', source: 'direct', campaign: null, steps: {} }]])
  const funnel = createGrowthFunnel({
    on: () => true,
    events: { insertOne: async (row) => { rows.push(row) }, createIndex: async () => {} },
    days: { updateOne: async () => {}, createIndex: async () => {} },
    people: {
      findOne: async ({ _id }) => people.get(_id) || null,
      updateOne: async ({ _id, ...rest }, update) => {
        const p = people.get(_id); if (!p) return { modifiedCount: 0 }
        const field = Object.keys(update.$set || {})[0]
        for (const [k, v] of Object.entries(rest)) { if (k.startsWith('steps.') && v?.$exists === false && p.steps[k.slice(6)] !== undefined) return { modifiedCount: 0 } }
        if (field?.startsWith('steps.')) p.steps[field.slice(6)] = update.$set[field]
        return { modifiedCount: 1 }
      },
    },
    io: { account: async () => null, state: async () => null },
    log: { warn() {} },
  })
  assert.equal(await funnel.step({ userId: 'u1', step: 'teammate-shown', kind: 'kept' }), true)
  assert.equal(await funnel.step({ userId: 'u1', step: 'teammate-shown', kind: 'notes' }), false)
  assert.equal(await funnel.step({ userId: 'nobody', step: 'teammate-shown', kind: 'kept' }), false)
  const shown = rows.filter((row) => row.step === 'teammate-shown')
  assert.equal(shown.length, 1)
  assert.equal(shown[0].kind, 'kept')
  // the page's report: shown only, a known reason only, rate limited like the other side steps
  const meteor = read('web/app/server/growth/meteor.js')
  assert.match(meteor, /async \[CONSTANTS\.methods\.growth\.teammate\]\(input\) \{\n\s*if \(!on\(\) \|\| !this\.userId \|\| !input \|\| typeof input !== 'object'\) return false\n/)
  assert.match(meteor, /\n\s*if \(input\.step !== 'shown'\) return false\n\s*const reason = teammateReasonKind\(input\.reason\)\n\s*if \(!reason\) return false/)
  assert.match(meteor, /DDPRateLimiter\.addRule\(\{ type: 'method', name: CONSTANTS\.methods\.growth\.teammate, connectionId: \(\) => true \}, 10, 60000\)/)
})

// ---- growth tick 53b: the TEST path (v2.10.2) ---------------------------------------------------------------------------
test('TEST path: a guest saves, then builds the start plan; after the reload the card asks about 20 s after the build', () => {
  assert.equal(TEAMMATE_SETTLE_MS, 5_000)
  // the page reloads right after the build is kept: the mark is made just before, the clock on the slate starts at the reload
  const builtAt = NOW
  const member = { own: true, private: true, notes: 48, baseNotes: 48, guest: false, saveSeen: false, keptAt: builtAt }
  const at = (secondsAfterBuild, reloadTookS = 3) => ({ ...member, now: builtAt + secondsAfterBuild * 1000, sinceMs: Math.max(0, secondsAfterBuild - reloadTookS) * 1000 })
  // what TEST saw: nothing for 90 s (the old rule waited the minute from the reload); now it asks by ~20 s
  assert.equal(teammateReason(at(19)), null)
  assert.equal(teammateReason(at(20)), 'kept')
  assert.equal(teammateReason(at(45)), 'kept')
  // the page's timer wakes exactly then, not a minute after the reload
  assert.equal(teammateWaitMs(at(5)), 15_000)
  assert.equal(teammateWaitMs(at(20)), 0)
  // a slow reload: still at least the settle after the page opened
  assert.equal(teammateReason(at(21, 18)), null)
  assert.equal(teammateWaitMs(at(21, 18)), 2_000)
  assert.equal(teammateReason(at(23, 18)), 'kept')
  // the same person still a guest: the save card first, then the minute after its turn
  const guest = (s) => ({ ...at(s), guest: true, saveSeen: true })
  assert.equal(teammateReason(guest(40)), null)
  assert.equal(teammateReason(guest(63)), 'kept')
  assert.equal(teammateWaitMs(guest(40)), 23_000)
  // no mark: the notes rule's minute, as before
  assert.equal(teammateWaitMs({ sinceMs: 10_000, keptAt: null, now: NOW }), 50_000)
})

// posture 2026-12-11, fun P2-4 and P2-5: the Share dialog in plain words, and the share sheet never claims "Sent."
test('the Share dialog says who can open it in plain words, and a shared link never says Sent', () => {
  const sharing = readFileSync(new URL('../web/app/imports/ui/components/slate/SlateSharing.jsx', import.meta.url), 'utf8')
  for (const banned of ['· current', 'Define team access', 'no team members defined', 'Waiting for your team', 'Start building your team now']) {
    assert.ok(!sharing.includes(banned), `no "${banned}" in the Share dialog`)
  }
  assert.match(sharing, /`\$\{privateTitle\(reach\)\} \(chosen\)` : privateTitle\(reach\)/)
  assert.equal(privateTitle(null), 'Only people you add')
  assert.equal(privateTitle({ people: true }), 'People you add and the project')
  // the team's sentence, from private-words.mjs, under the choice
  assert.match(sharing, /privateTitle\(reach\)\}\s+secondary=\{privateSays\}/)
  assert.equal(privateWords({ reach: null, team: true }).who, 'Choose who on your team can open it')
  assert.match(sharing, /No one on your team yet\./)
  assert.match(sharing, />\s*Invite someone\s*</)
  assert.match(sharing, /Ask your team&apos;s admin to add people\./)
  // the Web Share promise resolves when a target is chosen, not when a message went out
  assert.equal(TEAMMATE_COPY.sent, 'Shared. When they open it, they can edit with you.')
  assert.doesNotMatch(TEAMMATE_COPY.sent, /\bSent\b/)
})

// ---- a slate an outside agent made (agent-slates-opened 2026-12-13) -------------------------------------------------
// PROD, 7 days: outside agents made 15 slates, their owners edited them (one Le Chat user 145 times), and nobody brought
// anyone in. The owner landed with Ask Slatebox open on the agent's brief ("Draft from this brief") and nothing saying an
// agent made it.
import { AGENT_MADE_FALLBACK, agentMadeFor, agentMadeName, withAgentMade } from '../web/app/imports/api/common/agent-made.mjs'
import { teammateCopy } from '../web/app/imports/api/common/teammate-nudge.mjs'
import { NO_ACCESS_MESSAGE, NO_ACCESS_TITLE, noAccessFor } from '../web/app/imports/api/common/no-access.mjs'

test('agentMadeName: the names agents connect with, as people say them; never an address or a key', () => {
  assert.equal(agentMadeName('mistral-mcp-client'), 'Le Chat')
  assert.equal(agentMadeName('AnthropicClaudeAI'), 'Claude')
  assert.equal(agentMadeName('Claude'), 'Claude')
  assert.equal(agentMadeName('Cursor'), 'Cursor')
  assert.equal(agentMadeName('codex-mcp-client'), 'Codex')
  assert.equal(agentMadeName('ChatGPT'), 'ChatGPT')
  assert.equal(agentMadeName('veida-cli'), 'veida-cli')
  for (const bad of ['tim@slatebox.com', 'https://evil.example', 'sk-abcdef1234567', 'x'.repeat(60), '', null, 42])
    assert.equal(agentMadeName(bad), AGENT_MADE_FALLBACK, String(bad))
})

test('withAgentMade: an outside agent\'s create is marked; any other create drops the mark, so a copy never claims it', () => {
  const row = { _id: 's', options: { name: 'Launch plan', creationBrief: 'Launch plan: a -> b' } }
  assert.deepEqual(withAgentMade(row, 'Le Chat').options, { name: 'Launch plan', creationBrief: 'Launch plan: a -> b', madeByAgent: 'Le Chat' })
  assert.deepEqual(withAgentMade({ _id: 's' }, 'Claude').options, { madeByAgent: 'Claude' })
  const copied = { _id: 'c', options: { name: 'Copy', madeByAgent: 'Le Chat' } }
  assert.deepEqual(withAgentMade(copied, null).options, { name: 'Copy' })
  assert.equal(withAgentMade(row, null), row, 'nothing to drop: the same row')
  // agentMadeFor: the owner only
  const base = { userId: 'ann', options: { madeByAgent: 'Le Chat' } }
  assert.equal(agentMadeFor(base, 'ann'), 'Le Chat')
  assert.equal(agentMadeFor(base, 'bob'), null)
  assert.equal(agentMadeFor(base, null), null)
  assert.equal(agentMadeFor({ userId: 'ann', options: {} }, 'ann'), null)
})

test('"Bring a teammate" on an agent\'s slate: asks once the page settles, as "Made by <agent> for you"; never for a guest or a slate not theirs', () => {
  const agentReady = { own: true, private: true, notes: 5, baseNotes: 5, sinceMs: TEAMMATE_SETTLE_MS, agentMade: 'Le Chat' }
  assert.equal(teammateReason(agentReady), 'agent-made')
  assert.equal(teammateReason({ ...agentReady, sinceMs: TEAMMATE_SETTLE_MS - 1 }), null)
  assert.equal(teammateReason({ ...agentReady, own: false }), null)
  assert.equal(teammateReason({ ...agentReady, private: false }), null)
  assert.equal(teammateReason({ ...agentReady, phone: true }), null)
  // agent-slate-share-loop: on an agent's slate the card comes back each visit (the browser's quiet does not hold it),
  // until put away on that slate (agentAway); then the ordinary rules, quiet included
  assert.equal(teammateReason({ ...agentReady, quiet: false }), 'agent-made')
  assert.equal(teammateReason({ ...agentReady, agentAway: true }), null, 'put away: two more notes and a minute, as anywhere')
  assert.equal(teammateReason({ ...agentReady, agentAway: true, notes: 7, sinceMs: 60_000 }), 'notes')
  assert.equal(teammateReason({ ...agentReady, agentAway: true, notes: 7, sinceMs: 60_000, quiet: false }), null)
  assert.equal(teammateReason({ ...agentReady, guest: true }), null)
  assert.equal(teammateReason({ ...agentReady, agentMade: null }), null, 'without the mark, the two-notes minute rule')
  assert.equal(teammateWaitMs({ sinceMs: 1000, agentMade: 'Le Chat' }), TEAMMATE_SETTLE_MS - 1000)
  assert.deepEqual(teammateCopy('agent-made', 'Le Chat'), { title: 'Made by Le Chat for you', body: 'Bring your team in: send an edit link and work on it together. No account needed to join.' })
  assert.deepEqual(teammateCopy('kept', 'Le Chat'), { title: TEAMMATE_COPY.title, body: TEAMMATE_COPY.body })
  assert.ok(TEAMMATE_REASONS.includes('agent-made'))
  assert.equal(teammateReasonKind('agent-made'), 'agent-made')
})

test('the glue: the save core marks agent creates, the canvas keeps Ask Slatebox closed on them and hands the card its name', () => {
  const save = read('web/app/server/slate-save.js')
  assert.match(save, /withAgentMade\(given\.row, outside \? agentMadeName\(given\.actor\.tokenName\) : null\)/)
  const canvas = read('web/app/imports/ui/pages/Canvas.jsx')
  assert.match(canvas, /const agentMade = agentMadeFor\(sBase, Meteor\.userId\(\)\)/)
  assert.match(canvas, /isNew \|\| \(sBase\.options\?\.creationBrief && !agentMade\)/)
  assert.match(canvas, /const phoneOpensConversation = Boolean\(sBase\.options\?\.startTalk\?\.state === 'talk' \|\| \(sBase\.options\?\.creationBrief && !agentMade\)/)
  assert.match(canvas, /if \(slate\.current\.madeByAgent\) exportSlate\.madeByAgent = slate\.current\.madeByAgent/)
  const card = read('web/app/imports/ui/components/TeammateNudge.jsx')
  assert.match(card, /typeof slate\.madeByAgent === 'string' \? slate\.madeByAgent : null/)
  assert.match(card, /const copy = teammateCopy\(why, agentMade\)/)
  assert.match(card, /\{copy\.title\}<\/Typography>/)
})

test('a slate this person may not open says why and the way in: an invite link from whoever sent it', () => {
  assert.equal(NO_ACCESS_TITLE, 'This slate is private')
  assert.match(NO_ACCESS_MESSAGE, /ask them for an invite link: they press Share on the slate and copy the link/)
  // a missing slate is answered alike (no one learns which slates exist): the words cover it
  assert.match(NO_ACCESS_MESSAGE, /no longer exists/)
  const canvas = read('web/app/imports/ui/pages/Canvas.jsx')
  // the words come from noAccessFor (agent-made-slate-landing 2026-12-16): signed in, these exact words and home
  assert.deepEqual(noAccessFor({ signedIn: true, shareId: 'abc' }), { place: '/', title: NO_ACCESS_TITLE, message: NO_ACCESS_MESSAGE, action: 'OK' })
  assert.match(canvas, /const told = noAccessFor\(\{ signedIn: Boolean\(Meteor\.userId\(\) && !Meteor\.user\(\)\?\.isAnonymous\), shareId: id \}\)/)
  assert.match(canvas, /title: told\.title,\n\s*message: withUnposted\(told\.message, unposted\),/)
  assert.doesNotMatch(canvas, /This slate is not accessible/)
})

test('a phone is a phone upright and on its side, for every card that stays away from one or has a small form there', () => {
  for (const card of ['AgentStarters', 'GuestSaveNudge', 'TeammateNudge']) {
    const page = read(`web/app/imports/ui/components/${card}.jsx`)
    assert.match(page, /const phoneView = usePhoneView\(\)/, card)
    assert.match(page, /const phone = phoneView \|\| matches\('\(max-width: 600px\)'\)/, card)
  }
})
