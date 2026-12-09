// A guest who asks the agent is asked to save their work (not a dead end), and the request runs again once
// they have; a guest's own slate asks once to keep it (GuestSaveNudge). imports/api/common/guest-save.mjs.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import {
  AGENT_KEPT_EVENT, SAVE_AFTER_KEEP_MOMENT, agentKeptKey, keptWords,
  EDIT_BODY, EDIT_EVENTS, EDIT_PAUSE_MS, EDIT_SETTLE_MS, GUEST_EDIT_EVENT, SAVE_AFTER_EDIT_MOMENT, SAVE_NUDGE_MOMENT, editCounts, isPersonEdit,
  PHONE_RULES, nudgeMoment, nudgeReason,
  EDIT_GROUP_MS, NUDGE_EDITS, NUDGE_SESSION_KEY, ONE_CLICK_COPY, ONE_CLICK_OFFERS, SAVE_AFTER_SHARE_MOMENT, SAVE_PENDING_KEY, SAVE_PENDING_MS,
  SHARE_ATTEMPT_EVENT, TYPING_QUIET_MS, editTally, oneClickWords, pendingSave, quietNow, readPendingSave, sessionShowing,
  GUEST_AGENT_REASON, NUDGE_COPY, NUDGE_FIRST_RUN_MS, NUDGE_NOTES, SAVE_TO_ASK_MESSAGE, isGuestRefusal, nudgeDue, nudgeSeenKey, opensFilled,
  nudgeWords, returningGuest, savedSince, slateNoteCount,
} from '../web/app/imports/api/common/guest-save.mjs'
import { COPY, OWN_KEY_COPY, route } from '../web/app/server/metering/policy.mjs'
import { draftingRefusal } from '../web/app/imports/api/common/native-canvas-conversation.mjs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('the guest refusal: one code and one reason from the meter, the drafting check, workshops and images', () => {
  assert.equal(GUEST_AGENT_REASON, 'Save your work to ask the agent. Your slate comes with you.')
  assert.equal(COPY.guestAI, GUEST_AGENT_REASON)
  const guest = route({ kind: 'ai', person: { id: 'g', anonymous: true }, usage: {}, settings: undefined })
  assert.deepEqual([guest.ok, guest.code, guest.message], [false, 'guest', GUEST_AGENT_REASON])
  assert.deepEqual(draftingRefusal({ selfHosted: false, guest: true }), { error: 'guest', reason: GUEST_AGENT_REASON })
  // the meter's own words for a guest (2026-11-30: how many free agent requests were used, and what saving brings)
  // reach the page; with none, the plain line
  assert.deepEqual(draftingRefusal({ selfHosted: false, meter: { code: 'guest', message: 'x' } }), { error: 'guest', reason: 'x' })
  assert.deepEqual(draftingRefusal({ selfHosted: false, meter: { code: 'guest' } }), { error: 'guest', reason: GUEST_AGENT_REASON })
  const workshops = read('web/app/server/methods/workshops.js')
  // both workshop entry points refuse a guest past the free agent allowance with code guest, in the meter's words or the plain line
  assert.match(workshops, /return new Meteor\.Error\('guest', refusal\?\.code === 'guest' && refusal\.message \? refusal\.message : GUEST_AGENT_REASON/)
  assert.equal(workshops.match(/await guestRefused\(user, /g)?.length, 2)
  assert.match(read('web/app/server/methods/stabilityai.js'), /throw new Meteor\.Error\('guest', GUEST_AGENT_REASON\)/)
  // For you's card says its own words for the same refusal
  assert.match(read('web/app/server/personal/meteor.js'), /guest: IDEA_WORDS\.guest/)
  for (const file of ['web/app/server/metering/policy.mjs', 'web/app/server/methods/workshops.js', 'web/app/server/methods/stabilityai.js', 'web/app/imports/api/common/native-canvas-conversation.mjs']) {
    assert.doesNotMatch(read(file), /Sign in to use AI/, file)
  }
})

test('isGuestRefusal and savedSince: what the conversations act on', () => {
  assert.equal(isGuestRefusal({ error: 'guest', reason: GUEST_AGENT_REASON }), true)
  assert.equal(isGuestRefusal({ code: 'guest' }), true)
  for (const other of [null, undefined, { error: 'sign-in' }, { error: 'ai-today' }, {}]) assert.equal(isGuestRefusal(other), false)
  assert.equal(savedSince(true, false), true)
  for (const [was, now] of [[false, false], [true, true], [null, false], [false, true], [undefined, false]]) assert.equal(savedSince(was, now), false, `${was}→${now}`)
})

test('both conversations show Save your work for a guest and run the refused request again once saved', () => {
  const turn = read('web/app/imports/ui/components/GuestSaveTurn.jsx')
  assert.match(turn, /variant="contained"[^>]*data-guest-save-action=""/)
  assert.match(turn, />Save your work<\/Button>/)
  // returnAfterSave: once saved, the dialog closes so the guest sees their request run in the conversation
  assert.match(turn, /saveYourWork\(\{ message: SAVE_TO_ASK_MESSAGE, returnAfterSave: true \}\)/)
  // once: the pending refusal is remembered as run
  assert.match(turn, /if \(!pending \|\| ran\.current === pending \|\| !savedSince\(was, anonymous\)\) return\n\s*ran\.current = pending\n\s*rerun\(pending\)/)
  // Restated 2026-11-29: was "Save your work and the agent runs your request right away.", which overreached on
  // Cloud (a new member confirms their email, then needs Pro, a balance or an own key). It promises the run only.
  assert.equal(SAVE_TO_ASK_MESSAGE, "Save your work and we'll run your request.")
  const menu = read('web/app/imports/ui/components/AccountMenu.jsx')
  // No reason given (the header's Save your work): no line under the dialog's own heading and lede, which already
  // say it (2026-12-03 launch sweep: it repeated "Save your work" a third time).
  assert.match(menu, /typeof options\?\.message === 'string' && options\.message \? options\.message : '',/)

  const native = read('web/app/imports/ui/components/NativeCanvasConversation.jsx')
  assert.match(native, /useRerunWhenSaved\(isGuestRefusal\(refusal\) \? refusal : null, pending => ask\(pending\.message\)\)/)
  assert.match(native, /isGuestRefusal\(refusal\) \? <GuestSaveTurn reason=\{refusal\.reason\} agentLimit=\{isAgentLimitRefusal\(refusal\)\} \/>/)
  assert.match(native, /const paying=isCreditRefusal\(e\.error\) \|\| Boolean\(e\.details\?\.pay\) \|\| isGuestRefusal\(e\)/)
  const workshop = read('web/app/imports/ui/components/workshop/WorkshopConversation.jsx')
  assert.match(workshop, /useRerunWhenSaved\(isGuestRefusal\(payRefusal\) \? payRefusal : null, pending => submit\(pending\.message\)\)/)
  assert.match(workshop, /isGuestRefusal\(payRefusal\) \? <GuestSaveTurn reason=\{payRefusal\.reason\} agentLimit=\{isAgentLimitRefusal\(payRefusal\)\} \/>/)
  for (const text of [native, workshop]) assert.doesNotMatch(text, /'Sign in to use AI/)
})

test('the refusals offer your own key beside Pro and a balance, and say so', () => {
  const native = read('web/app/imports/ui/components/NativeCanvasConversation.jsx')
  assert.equal(native.match(/<PayNotice refusal=\{[^}]*\} from="draft" retry=\{\(\) => ask\([^)]*\)\} inline ownKey \/>/g)?.length, 2)
  assert.match(read('web/app/imports/ui/components/workshop/WorkshopConversation.jsx'), /<PayNotice refusal=\{payRefusal\} from="draft" retry=\{\(\) => submit\(payRefusal\.message\)\} inline ownKey \/>/)
  assert.equal(OWN_KEY_COPY.aiToday, "You've used today's free agent requests. Get Pro, add a balance, or use your own key.")
  assert.equal(OWN_KEY_COPY.aiMonth, "You've used this month's free agent requests. Get Pro, add a balance, or use your own key.")
  // where own keys are off, no key is offered
  assert.equal(COPY.aiToday, "You've used today's free agent requests. Get Pro or add a balance.")
  assert.equal(COPY.aiMonth, "You've used this month's free agent requests. Get Pro or add a balance.")
})

test('the nudge: a guest\'s own slate at 5 notes, or a first-run board after about 3 minutes', () => {
  const base = { guest: true, own: true, notes: 0, openNotes: 0 }
  assert.equal(NUDGE_NOTES, 5)
  assert.equal(NUDGE_FIRST_RUN_MS, 180_000)
  assert.equal(nudgeDue({ ...base, notes: 4 }), false)
  assert.equal(nudgeDue({ ...base, notes: 5 }), true)
  // a slate that opens with many notes shows it once the guest adds one, not on opening
  assert.equal(nudgeDue({ ...base, notes: 9, openNotes: 9 }), false)
  assert.equal(nudgeDue({ ...base, notes: 10, openNotes: 9 }), true)
  assert.equal(nudgeDue({ ...base, firstRun: { kind: 'x' }, openedMs: NUDGE_FIRST_RUN_MS - 1 }), false)
  assert.equal(nudgeDue({ ...base, firstRun: { kind: 'x' }, openedMs: NUDGE_FIRST_RUN_MS }), true)
  // a blank slate never asks on time alone: nothing on it to keep
  assert.equal(nudgeDue({ ...base, openedMs: NUDGE_FIRST_RUN_MS * 2 }), false)
  assert.equal(nudgeDue({ ...base, notes: 3, openedMs: NUDGE_FIRST_RUN_MS * 2 }), false)
  // never for a member, on someone else's slate, on a phone, over the conversation or Listening, or twice
  for (const off of [{ guest: false }, { own: false }, { phone: true }, { covered: true }, { seen: true }]) {
    assert.equal(nudgeDue({ ...base, notes: 6, ...off }), false, JSON.stringify(off))
  }
  assert.equal(nudgeSeenKey('abc'), 'slatebox:guest-save-nudge:abc')
})

// Prod, 7 days to 2026-11-30: 57 of 61 guest slates were not first-run boards (library copies, examples), and 54 of
// 61 were never changed, so the notes rule (add a note to reach it) and the first-run timer never reached them.
test('the nudge: a slate that opened with something on it asks after about 3 minutes, as a first-run board does', () => {
  const base = { guest: true, own: true, notes: 0, openNotes: 0 }
  // an example or a library copy that opens with notes, never changed
  assert.equal(nudgeDue({ ...base, notes: 41, openNotes: 41, openedMs: NUDGE_FIRST_RUN_MS - 1 }), false)
  assert.equal(nudgeDue({ ...base, notes: 41, openNotes: 41, openedMs: NUDGE_FIRST_RUN_MS }), true)
  // a library component's board (its cards are not notes)
  assert.equal(nudgeDue({ ...base, board: true, openedMs: NUDGE_FIRST_RUN_MS - 1 }), false)
  assert.equal(nudgeDue({ ...base, board: true, openedMs: NUDGE_FIRST_RUN_MS }), true)
  // still never for a member, on someone else's slate, on a phone, over the conversation or Listening, or twice
  for (const off of [{ guest: false }, { own: false }, { phone: true }, { covered: true }, { seen: true }]) {
    assert.equal(nudgeDue({ ...base, notes: 41, openNotes: 41, openedMs: NUDGE_FIRST_RUN_MS, ...off }), false, JSON.stringify(off))
    assert.equal(nudgeDue({ ...base, board: true, openedMs: NUDGE_FIRST_RUN_MS, ...off }), false, JSON.stringify(off))
  }
  assert.equal(opensFilled({}), false)
  assert.equal(opensFilled({ openNotes: 1 }), true)
  assert.equal(opensFilled({ board: true }), true)
  assert.equal(opensFilled({ firstRun: { kind: 'x' } }), true)
})

test('the nudge component times every slate that opened filled, not only first-run boards', () => {
  const nudge = read('web/app/imports/ui/components/GuestSaveNudge.jsx')
  assert.match(nudge, /opensFilled\(\{ firstRun, board, openNotes: opened\.current\.notes \}\)/)
  assert.doesNotMatch(nudge, /if \(!loaded \|\| !guest \|\| !slate\?\.firstRun\) return undefined/)
  assert.match(nudge, /\n    board,\n/)
})

test('the nudge\'s words, and the returning guest\'s', () => {
  assert.deepEqual(nudgeWords(false), {
    title: 'Keep this slate.',
    body: 'As a guest, your slates live in this browser only. Save your work with an email to keep them on every device and invite your team.',
  })
  assert.deepEqual(nudgeWords(true), { title: 'Welcome back.', body: "Save your work so your slates aren't tied to this browser." })
  assert.deepEqual([NUDGE_COPY.save, NUDGE_COPY.later], ['Save your work', 'Not now'])
  assert.equal(returningGuest('2026-11-28', '2026-11-29'), true)
  assert.equal(returningGuest('2026-11-29', '2026-11-29'), false)
  assert.equal(returningGuest(null, '2026-11-29'), false)
  // agent, not AI; no prices in guest copy
  for (const words of [GUEST_AGENT_REASON, SAVE_TO_ASK_MESSAGE, ...Object.values(NUDGE_COPY)]) {
    assert.doesNotMatch(words, /\bAI\b|\$|\bPro\b|price|month/i, words)
  }
})

test('the nudge counts the slate\'s notes (comments left out) and is mounted once, beside the registration dialog', () => {
  assert.equal(slateNoteCount(null), 0)
  assert.equal(slateNoteCount({ nodes: [{ options: {} }, { options: { isComment: true } }, { options: {} }] }), 2)
  const paper = read('web/app/imports/ui/components/MainPaper.jsx')
  assert.match(paper, /<Register user=\{loadedUser\} \/>[\s\S]*<GuestSaveNudge \/>/)
  const nudge = read('web/app/imports/ui/components/GuestSaveNudge.jsx')
  assert.match(nudge, /useAtomValue\(currentSlate\)/)
  assert.match(nudge, /write\(nudgeSeenKey\(shareId\), today\(\)\)/)
  assert.match(nudge, /matches\('\(max-width: 600px\)'\)/)
  assert.match(nudge, /\[data-live-bar\],\[data-live-badge\]/)
  assert.match(nudge, /position: 'fixed', left: 16/)
})

// Growth tick 24 (2026-12-01): every guest who reached the agent on prod in 24h did so on a library board (its example run
// by itself) and none saved. The nudge now also asks the moment a guest presses Keep changes on an agent change.
test('the nudge after a Keep: right away, once per slate, a phone too, never for a member, someone else\'s slate or over the conversation', () => {
  const base = { guest: true, own: true, notes: 0, openNotes: 0, openedMs: 0 }
  // a blank slate or a board just opened: no wait once the guest kept a change
  assert.equal(nudgeDue({ ...base }), false)
  assert.equal(nudgeDue({ ...base, kept: true }), true)
  assert.equal(nudgeDue({ ...base, board: true, kept: true }), true)
  for (const off of [{ guest: false }, { own: false }, { covered: true }, { busy: true }, { session: null }]) {
    assert.equal(nudgeDue({ ...base, kept: true, ...off }), false, JSON.stringify(off))
  }
  // t69 (2026-12-09): a fresh Keep is a later meaningful moment: it asks again on a slate where the card showed before,
  // as the session's second showing (the component counts a Keep only when it is new since the card last showed)
  assert.equal(nudgeReason({ ...base, kept: true, seen: true }), 'kept')
  assert.equal(nudgeReason({ ...base, kept: true, session: 'second' }), 'kept')
  // a phone asks after a Keep too (PHONE_RULES), still never over the conversation
  assert.equal(nudgeReason({ ...base, kept: true, phone: true }), 'kept')
  assert.equal(nudgeDue({ ...base, kept: true, phone: true, covered: true }), false)
  assert.equal(agentKeptKey('abc'), 'slatebox:agent-kept:abc')
  assert.equal(AGENT_KEPT_EVENT, 'slatebox:agent-kept')
  assert.equal(SAVE_AFTER_KEEP_MOMENT, 'save-after-keep')
})

test('the words after a Keep: what saving brings only as the meter says it, else no number', () => {
  const guest = { tier: 'guest', perDay: 10, savedPerDay: 13, left: 9, low: false }
  assert.deepEqual(keptWords(guest), {
    title: 'Keep this slate.',
    body: "Save your work (free) and this slate stays yours on every device. You'll also get 13 agent requests a day instead of 10.",
  })
  // the numbers follow the meter (an operator's own allowance, the shared budget's smaller stage)
  assert.match(keptWords({ ...guest, perDay: 5, savedPerDay: 6 }).body, /6 agent requests a day instead of 5\.$/)
  const plain = { title: 'Keep this slate.', body: 'Save your work to keep this slate on every device and invite your team.' }
  // no meter (a self-hosted server), paused, a member, saving brings no more, or numbers missing: no number and no "free"
  for (const allowance of [null, undefined, { ...guest, paused: true }, { ...guest, tier: 'unconfirmed' }, { ...guest, savedPerDay: 10 }, { tier: 'guest', perDay: 10 }]) {
    assert.deepEqual(keptWords(allowance), plain, JSON.stringify(allowance))
  }
  // agent, not AI; no prices, plans or months; honest about what is free
  for (const words of [keptWords(guest).body, plain.body]) assert.doesNotMatch(words, /\bAI\b|\$|\bPro\b|price|month|unlimited/i, words)
})

test('the nudge after a Keep: both conversations mark it, the nudge asks with the meter\'s numbers and counts shown and clicked', () => {
  const nudge = read('web/app/imports/ui/components/GuestSaveNudge.jsx')
  // a guest only, kept in local storage (a Keep may reload the page), and said to a nudge already on the page
  assert.match(nudge, /export function markAgentKept\(shareId\) \{[\s\S]*?if \(!shareId \|\| Meteor\.user\(\)\?\.isAnonymous !== true\) return\n\s*write\(agentKeptKey\(shareId\), today\(\)\)\n\s*window\.dispatchEvent\(new CustomEvent\(AGENT_KEPT_EVENT/)
  assert.match(nudge, /window\.addEventListener\(AGENT_KEPT_EVENT, onKept\)/)
  // a Keep new since the card last showed, or one kept before a reload on a slate the card never showed on
  assert.match(nudge, /const kept = loaded && guest && \(\(keptNow\.current\.shareId === shareId && keptNow\.current\.at > lastShown\.current\) \|\|\n\s*\(!seen && Boolean\(read\(agentKeptKey\(shareId\)\)\)\)\)/)
  assert.match(nudge, /\n    kept,\n    shared,\n  \} : null/)
  // the seen mark first (once per slate) and the session's count, then the meter's numbers (none off Cloud), then shown
  assert.match(nudge, /write\(nudgeSeenKey\(shareId\), today\(\)\)\n\s*session\.write\(NUDGE_SESSION_KEY, /)
  assert.match(nudge, /if \(Meteor\.settings\.public\?\.metered !== true\) \{ show\(null\); return \}\n\s*Meteor\.callAsync\(CONSTANTS\.methods\.meter\.agentAllowance\)\.then\(show, \(\) => show\(null\)\)/)
  assert.match(nudge, /reportPrompt\(SAVE_AFTER_KEEP_MOMENT, 'shown'\)/)
  // clicked: the moment that showed it, with the offer chosen (google, passkey, sign-up for More ways)
  assert.match(nudge, /const clicked = \(offer\) => \{ if \(moment\) reportPrompt\(moment, 'clicked', offer\) \}/)
  assert.match(nudge, /const moreWays = \(\) => \{ dismiss\(\); clicked\('sign-up'\); saveYourWork\(\) \}/)
  assert.match(nudge, /\(afterKeep \? keptWords\(card\.allowance\) : nudgeWords\(/)
  assert.match(nudge, /oneClickWords\(\{ reason: card\.reason, allowance: card\.allowance \}\)/)
  assert.match(nudge, /data-guest-save-nudge=\{afterKeep \? 'kept' : ''\}/)
  // Not now and the close button still put it away; it never blocks (no dialog, no backdrop)
  assert.match(nudge, /data-guest-save-nudge-later="" sx=\{\{ textTransform: 'none' \}\} onClick=\{dismiss\}/)
  assert.match(nudge, /data-guest-save-nudge-later="" sx=\{\{ textTransform: 'none', color: 'text\.secondary' \}\} onClick=\{dismiss\}/)
  assert.doesNotMatch(nudge, /<Dialog|Backdrop|Modal/)
  const native = read('web/app/imports/ui/components/NativeCanvasConversation.jsx')
  assert.match(native, /const kept=await keeping\n\s*\/\/[^\n]*\n\s*markAgentKept\(shareId\)/)
  const workshop = read('web/app/imports/ui/components/workshop/WorkshopConversation.jsx')
  assert.match(workshop, /markAgentKept\(shareId\)\n\s*const said = preview\.override/)
  assert.match(workshop, /'\.keep', shareId, drawing\.id\)\n\s*markAgentKept\(shareId\)/)
  // the server tells a guest what saving brings (meter.agentAllowance summary)
  assert.match(read('web/app/server/metering/agent-allowance.mjs'), /const saving = tier === 'guest' \? \{ savedPerDay: agentPerDay\('unconfirmed', settings, level\) \} : \{\}/)
})

// Growth tick 41 (2026-12-04): prod guests made in 7 days: 126; 96 made a slate; 93 of their 98 slates were never changed
// after they were made, and the 5 that were changed were never asked (a blank slate waited for 5 notes, a filled one for
// about 3 minutes). Only the nudge after a Keep was counted, so no other showing could be seen in the funnel.
test('the nudge after the guest\'s own first change: once it settles, once per slate, a phone too, never for a member or over the conversation', () => {
  const base = { guest: true, own: true, notes: 1, openNotes: 0, openedMs: 10_000 }
  // a blank slate with one note added: the notes rule alone waits for 5
  assert.equal(nudgeReason({ ...base }), null)
  assert.equal(nudgeReason({ ...base, edited: true }), 'edit')
  assert.equal(nudgeDue({ ...base, edited: true }), true)
  // a library copy or a board, changed right away: no 3-minute wait
  assert.equal(nudgeReason({ ...base, notes: 41, openNotes: 41, edited: true }), 'edit')
  assert.equal(nudgeReason({ ...base, board: true, edited: true }), 'edit')
  // a phone asks after the guest's own change too (PHONE_RULES); still never over the conversation
  assert.equal(nudgeReason({ ...base, edited: true, phone: true }), 'edit')
  assert.equal(nudgeReason({ ...base, edited: true, phone: true, covered: true }), null)
  for (const off of [{ guest: false }, { own: false }, { covered: true }, { seen: true }, { busy: true }, { session: 'second' }, { session: null }]) {
    assert.equal(nudgeReason({ ...base, edited: true, ...off }), null, JSON.stringify(off))
    assert.equal(nudgeDue({ ...base, edited: true, ...off }), false, JSON.stringify(off))
  }
  // the order: a Keep first (its words carry the meter's numbers), then the edit, then the notes and the clock
  assert.equal(nudgeReason({ ...base, kept: true, edited: true }), 'kept')
  assert.equal(nudgeReason({ ...base, notes: 6, edited: true }), 'edit')
  assert.equal(nudgeReason({ ...base, notes: 6 }), 'notes')
  assert.equal(nudgeReason({ ...base, notes: 41, openNotes: 41, openedMs: NUDGE_FIRST_RUN_MS }), 'time')
  assert.equal(GUEST_EDIT_EVENT, 'slatebox:guest-edit')
})

test('only the guest\'s own changes count: after the slate settles, the 2nd of them, and once they pause', () => {
  assert.equal(EDIT_SETTLE_MS, 3000)
  assert.equal(EDIT_PAUSE_MS, 1500)
  // t69 (2026-12-09): the 2nd own change, not 1.5 s after the first (often a slip or a try, and the card came under the hand)
  assert.equal(NUDGE_EDITS, 2)
  const openedAt = 100_000
  // no change, or one made while the slate was still opening (layout, fitting)
  assert.equal(editCounts({ openedAt, editedAt: 0, now: openedAt + 60_000, edits: 2 }), false)
  assert.equal(editCounts({ openedAt, editedAt: openedAt + EDIT_SETTLE_MS - 1, now: openedAt + 60_000, edits: 2 }), false)
  // changes after it settled: the 2nd one, not under the guest's hand, only once they pause
  const editedAt = openedAt + EDIT_SETTLE_MS
  assert.equal(editCounts({ openedAt, editedAt, now: editedAt + EDIT_PAUSE_MS, edits: 1 }), false, 'one change is not enough')
  assert.equal(editCounts({ openedAt, editedAt, now: editedAt + EDIT_PAUSE_MS - 1, edits: 2 }), false)
  assert.equal(editCounts({ openedAt, editedAt, now: editedAt + EDIT_PAUSE_MS, edits: 2 }), true)
  assert.equal(editCounts({ openedAt, editedAt, now: editedAt + EDIT_PAUSE_MS }), false, 'no tally: nothing counts')
  assert.equal(editCounts(), false)
  // the tally: changes while the slate settles are not counted; changes close together (a drag's moves, a word's
  // letters) are one change; one after a gap is the next
  let tally = editTally(undefined, openedAt + 1000, openedAt)
  assert.deepEqual(tally, { count: 0, lastAt: 0 })
  tally = editTally(tally, editedAt, openedAt)
  assert.deepEqual(tally, { count: 1, lastAt: editedAt })
  for (const step of [200, 400, 600, 1800]) tally = editTally(tally, editedAt + step, openedAt)
  assert.deepEqual(tally, { count: 1, lastAt: editedAt + 1800 }, 'one burst is one change')
  tally = editTally(tally, editedAt + 1800 + EDIT_GROUP_MS, openedAt)
  assert.deepEqual(tally, { count: 2, lastAt: editedAt + 1800 + EDIT_GROUP_MS })
  assert.deepEqual(editTally(tally, 0, openedAt), tally, 'no time: nothing')
  // the person's own edits; views (zoom, pan, cursors, presence) and the agent's own events are not
  for (const type of ['onNodeAdded', 'onNodeDeleted', 'onNodeTextChanged', 'onNodesMove', 'onNodeLinkAdded']) assert.equal(isPersonEdit(type), true, type)
  for (const type of ['onZoom', 'onCanvasMove', 'onMouseMoved', 'onCursorMoved', 'onPresenceChanged', 'onNodeAITextChanged', 'onSlateAISet', 'onSlateChanged', undefined, null, '']) {
    assert.equal(isPersonEdit(type), false, String(type))
  }
  assert.ok(EDIT_EVENTS.length >= 5)
})

test('the words after the guest\'s own first change: honest, plain, no prices', () => {
  assert.equal(EDIT_BODY, 'Your change is kept in this browser only. Save your work to keep this slate on every device and invite your team.')
  assert.deepEqual(nudgeWords(false, true), { title: 'Keep this slate.', body: EDIT_BODY })
  // a returning guest who changes something is told about the change
  assert.deepEqual(nudgeWords(true, true), { title: 'Keep this slate.', body: EDIT_BODY })
  // unchanged without an edit
  assert.deepEqual(nudgeWords(true), { title: 'Welcome back.', body: "Save your work so your slates aren't tied to this browser." })
  assert.doesNotMatch(EDIT_BODY, /\bAI\b|\$|\bPro\b|price|month|free|unlimited/i)
})

test('every showing of the nudge is counted by the rule that showed it, and its Save your work click too', () => {
  assert.equal(SAVE_AFTER_EDIT_MOMENT, 'save-after-edit')
  assert.equal(SAVE_NUDGE_MOMENT, 'save-nudge')
  assert.deepEqual(['kept', 'edit', 'notes', 'time', null, 'other'].map(nudgeMoment), ['save-after-keep', 'save-after-edit', 'save-nudge', 'save-nudge', null, null])
  const nudge = read('web/app/imports/ui/components/GuestSaveNudge.jsx')
  // the canvas tells it of a guest's own change only (a member is never told), and it asks again once the guest pauses
  assert.match(nudge, /export function markGuestEdit\(shareId, type\) \{[\s\S]*?if \(!shareId \|\| !isPersonEdit\(type\) \|\| Meteor\.user\(\)\?\.isAnonymous !== true\) return\n\s*window\.dispatchEvent\(new CustomEvent\(GUEST_EDIT_EVENT/)
  assert.match(nudge, /window\.addEventListener\(GUEST_EDIT_EVENT, onEdit\)/)
  assert.match(nudge, /const tally = editTally\(edits\.current, at, opened\.current\.at\)/)
  assert.match(nudge, /pause = setTimeout\(again, EDIT_PAUSE_MS \+ 50\)/)
  assert.match(nudge, /editCounts\(\{ openedAt: opened\.current\.at, editedAt: edits\.current\.lastAt, now: Date\.now\(\), edits: edits\.current\.count \}\)/)
  assert.match(nudge, /\n    edited,\n    kept,\n    shared,\n  \} : null/)
  // never under the guest's hand: a press held or a key just pressed waits, then asks again
  assert.match(nudge, /const busy = !quietNow\(\{ \.\.\.hands\.current, now \}\)/)
  assert.match(nudge, /const reason = !card && state \? nudgeReason\(\{ \.\.\.state, busy \}\) : null/)
  assert.match(nudge, /window\.addEventListener\('pointerdown', down, true\)/)
  assert.match(nudge, /window\.addEventListener\('keydown', key, true\)/)
  // shown: every rule (the seen mark first, the session's count); the Keep's own count is unchanged
  assert.match(nudge, /const counted = nudgeMoment\(reason\)\n\s*if \(reason !== 'kept'\) \{\n\s*setCard\(\{ shareId, reason, moment: counted, allowance: null \}\); reportPrompt\(counted, 'shown'\); return\n\s*\}/)
  assert.match(nudge, /data-guest-save-moment=\{moment \|\| ''\}/)
  // the canvas's change events reach it, every one, in the same place the page marks an edit to save
  const canvas = read('web/app/imports/ui/pages/Canvas.jsx')
  assert.match(canvas, /import \{ markGuestEdit \} from '\.\.\/components\/GuestSaveNudge'/)
  assert.match(canvas, /if \(pkg\.type && !viewEvents\.has\(pkg\.type\)\) pendingEdit = pkg\n(\s*\/\/[^\n]*\n)?\s*markGuestEdit\(id, pkg\.type\)/)
  // still never blocks
  assert.doesNotMatch(nudge, /<Dialog|Backdrop|Modal/)
})

// growth-dirs 2026-12-06: phones ask on the two rules where the guest made the slate theirs, never on the notes or time
// rules (a phone opens slates in view mode, so those would ask people who are only looking), and the card renders there.
test('on a phone: the nudge asks after a Keep, a share tried or the guest\'s own changes, never on notes or time alone', () => {
  assert.deepEqual([...PHONE_RULES], ['kept', 'share', 'edit'])
  const base = { guest: true, own: true, phone: true, notes: 0, openNotes: 0, openedMs: 0 }
  assert.equal(nudgeReason({ ...base, kept: true }), 'kept')
  assert.equal(nudgeReason({ ...base, notes: 1, edited: true }), 'edit')
  assert.equal(nudgeReason({ ...base, notes: 6 }), null)
  assert.equal(nudgeReason({ ...base, notes: 41, openNotes: 41, openedMs: NUDGE_FIRST_RUN_MS }), null)
  assert.equal(nudgeReason({ ...base, board: true, openedMs: NUDGE_FIRST_RUN_MS }), null)
  assert.equal(nudgeReason({ ...base, shared: true }), 'share')
  for (const off of [{ guest: false }, { own: false }, { covered: true }, { busy: true }]) {
    assert.equal(nudgeReason({ ...base, kept: true, ...off }), null, JSON.stringify(off))
    assert.equal(nudgeReason({ ...base, edited: true, ...off }), null, JSON.stringify(off))
  }
  assert.equal(nudgeReason({ ...base, edited: true, seen: true }), null)
  const nudge = read('web/app/imports/ui/components/GuestSaveNudge.jsx')
  // the card itself no longer hides on a phone (the rule decides), and it fits a phone's width
  assert.match(nudge, /if \(!card \|\| card\.shareId !== shareId \|\| !guest \|\| !loaded \|\| covered\) return null/)
  assert.match(nudge, /maxWidth: 'min\(100%, calc\(100vw - 32px\)\)'/)
})

// growth t69 (2026-12-09, launch day): 3 real sign-ups, all with Google or a passkey; 0 from the save nudge (shown 13
// times, clicked once, then dropped in the sign-up dialog). The card now saves in one step, asks after the guest's 2nd own
// change and never under their hand, at most once a session plus once more after a later meaningful moment.
test('one-click save: at most once a session, plus once more after a Keep or a share tried', () => {
  assert.equal(NUDGE_SESSION_KEY, 'slatebox:guest-save-nudge:session')
  assert.deepEqual([0, null, '0', 1, '1', 2, 7].map(sessionShowing), ['first', 'first', 'first', 'second', 'second', null, null])
  const base = { guest: true, own: true, notes: 6, openNotes: 0, openedMs: 10 * 60_000, edited: true }
  // the first showing: any rule
  assert.equal(nudgeReason({ ...base, session: 'first' }), 'edit')
  // the second: only a Keep or a share tried, on this slate or another, even one it showed on before
  assert.equal(nudgeReason({ ...base, session: 'second' }), null)
  assert.equal(nudgeReason({ ...base, session: 'second', kept: true, seen: true }), 'kept')
  assert.equal(nudgeReason({ ...base, session: 'second', shared: true, seen: true }), 'share')
  // none left
  assert.equal(nudgeReason({ ...base, session: null, kept: true }), null)
  assert.equal(nudgeMoment('share'), SAVE_AFTER_SHARE_MOMENT)
  assert.equal(SAVE_AFTER_SHARE_MOMENT, 'save-after-share')
  assert.equal(SHARE_ATTEMPT_EVENT, 'slatebox:guest-share-attempt')
})

test('one-click save: never mid-drag or while typing', () => {
  assert.equal(TYPING_QUIET_MS, 2500)
  const now = 1_000_000
  assert.equal(quietNow({ now }), true)
  assert.equal(quietNow({ pressed: true, now }), false, 'a press held: a drag, a resize')
  assert.equal(quietNow({ lastKeyAt: now - 100, now }), false, 'typing')
  assert.equal(quietNow({ lastKeyAt: now - TYPING_QUIET_MS, now }), true)
  for (const reason of ['kept', 'share', 'edit']) {
    const state = { guest: true, own: true, kept: reason === 'kept', shared: reason === 'share', edited: reason === 'edit' }
    assert.equal(nudgeReason(state), reason)
    assert.equal(nudgeReason({ ...state, busy: true }), null, reason)
  }
  const nudge = read('web/app/imports/ui/components/GuestSaveNudge.jsx')
  // due but busy: asked again once the hands are off
  assert.match(nudge, /const waiting = !card && !reason && state && busy && nudgeReason\(state\) !== null/)
  assert.match(nudge, /setTimeout\(\(\) => tick\(n => n \+ 1\), hands\.current\.pressed \? 400 : TYPING_QUIET_MS\)/)
})

test('one-click save: the words, plain and honest, agent not AI, no prices', () => {
  assert.deepEqual(oneClickWords(), {
    title: 'Keep this slate. Free, one click.',
    body: 'Right now it lives in this browser only. Save it to open it on any device and invite your team.',
  })
  assert.equal(oneClickWords({ reason: 'share' }).body, 'Save it so this slate and the links you share stay yours.')
  const allowance = { tier: 'guest', perDay: 10, savedPerDay: 13 }
  assert.match(oneClickWords({ reason: 'kept', allowance }).body, / You'll also get 13 agent requests a day instead of 10\.$/)
  assert.doesNotMatch(oneClickWords({ reason: 'edit', allowance }).body, /agent requests/)
  assert.doesNotMatch(oneClickWords({ reason: 'kept', allowance: { ...allowance, paused: true } }).body, /agent requests/)
  assert.deepEqual([ONE_CLICK_COPY.google, ONE_CLICK_COPY.passkey, ONE_CLICK_COPY.more, ONE_CLICK_COPY.later],
    ['Continue with Google', 'Save with a passkey', 'More ways', 'Not now'])
  for (const words of [...Object.values(ONE_CLICK_COPY), oneClickWords({ reason: 'kept', allowance }).body]) {
    assert.doesNotMatch(words, /\bAI\b|\$|\bPro\b|price|month|unlimited|colour|organis/i, words)
  }
})

test('one-click save: a save started from the card is kept for the tab and counted once it ends', () => {
  assert.deepEqual([...ONE_CLICK_OFFERS], ['google', 'passkey'])
  const at = 5_000_000
  const kept = pendingSave('save-after-edit', 'google', at)
  assert.deepEqual(readPendingSave(kept, at + 1000), { moment: 'save-after-edit', offer: 'google' })
  assert.equal(readPendingSave(kept, at + SAVE_PENDING_MS + 1), null, 'stale')
  assert.equal(readPendingSave(kept, at - 1), null)
  assert.equal(readPendingSave(pendingSave('save-nudge', 'sign-up', at), at), null, 'the dialog converts by the server')
  for (const junk of [null, '', '{', '{"offer":"google","at":5}', JSON.stringify({ moment: '', offer: 'google', at })]) assert.equal(readPendingSave(junk, at), null, String(junk))
  const nudge = read('web/app/imports/ui/components/GuestSaveNudge.jsx')
  assert.match(nudge, /SAVE_PENDING_KEY, pendingSave\(moment, 'google', Date\.now\(\)\)\)\n\s*\/\/[^\n]*\n\s*startSocialSignIn\(google, \{\n\s*next: `\$\{pathname\}\$\{search \|\| ''\}`, phone: phoneView,\n\s*\/\/[^\n]*\n\s*onError: \(\) => session\.remove\(SAVE_PENDING_KEY\),\n\s*\}\)/)
  // a Google popup closed or refused leaves no pending save behind (a later save by other means is not the card's)
  const social = read('web/app/imports/api/client/social-signin.js')
  assert.match(social, /export function startSocialSignIn\(provider, \{ next = '\/', phone = false, onError = null \} = \{\}\)/)
  assert.match(social, /\}, \(error\) => \{\n\s*if \(error && typeof onError === 'function'\)/)
  // the converted report waits for a member for sure (a guest flag not yet here is not one) and is not spent by a guest
  assert.match(nudge, /member: isMember\(u\)/)
  // one sign-up ask at a time: never beside the Save your work dialog; a Keep or share while the card showed is answered
  assert.match(nudge, /\|\| registration\?\.registrationOpen === true/)
  assert.match(nudge, /const dismiss = \(\) => \{ lastShown\.current = Date\.now\(\); setCard\(null\) \}/)
  assert.match(nudge, /SAVE_PENDING_KEY, pendingSave\(moment, 'passkey', Date\.now\(\)\)\)/)
  assert.match(nudge, /const sent = await saveAccountWithPasskey\(\{ email: address \}\)/)
  // a failed passkey save is not counted
  assert.match(nudge, /\} catch \(err\) \{\n\s*session\.remove\(SAVE_PENDING_KEY\)/)
  // the saved account says it ended, once
  assert.match(nudge, /if \(!user\?\.id \|\| !user\.member\) return\n\s*const pending = readPendingSave\(session\.read\(SAVE_PENDING_KEY\), Date\.now\(\)\)\n\s*session\.remove\(SAVE_PENDING_KEY\)\n\s*if \(pending\) reportSaveConverted\(pending\.moment, pending\.offer\)/)
  const report = read('web/app/imports/ui/components/billing/report-prompt.js')
  assert.match(report, /export function reportSaveConverted\(moment, offer, retryMs = 5000\)/)
  assert.match(report, /Meteor\.callAsync\('growth\.prompt', \{ moment, stage: 'converted', offer \}\)/)
  assert.match(SAVE_PENDING_KEY, /^slatebox:/)
})

test('one-click save: the card reuses the app\'s own sign-in, offers only what this server has, and suits a phone and reduced motion', () => {
  const nudge = read('web/app/imports/ui/components/GuestSaveNudge.jsx')
  // the same Google sign-in as the dialog (its guest hand-over) and the same passkey save (the guest account in place)
  assert.match(nudge, /import \{ startSocialSignIn \} from '\.\.\/\.\.\/api\/client\/social-signin'/)
  assert.match(nudge, /import \{ useSocialProviders \} from '\.\.\/social\/SocialSignIn'/)
  assert.match(nudge, /import \{ passkeysAvailable, saveAccountWithPasskey \} from '\.\.\/passkeys\/passkeys'/)
  // Google only where this server set it up (none under SSO only), a passkey only where browser and server can;
  // neither: the old Save your work button (no dead controls)
  assert.match(nudge, /const google = providers\.find\(p => p\.service === 'google'\) \|\| null/)
  assert.match(nudge, /passkeysAvailable\(\)\.then\(available => \{ if \(live\) setPasskeyHere\(available === true\) \}/)
  assert.match(nudge, /const oneClick = Boolean\(google \|\| passkeyHere\)/)
  assert.match(nudge, /\{google && <Button [^\n]*data-guest-save-google=""/)
  assert.match(nudge, /data-guest-save-passkey=""/)
  assert.match(nudge, /onClick=\{moreWays\}>\{NUDGE_COPY\.save\}<\/Button>/)
  // reduced motion: no entrance movement; a phone: full-width buttons, 44px targets, the card fits the screen
  assert.match(nudge, /'@media \(prefers-reduced-motion: reduce\)': \{ animation: 'none' \}/)
  assert.match(nudge, /minHeight: phone \? 44 : 36/)
  assert.match(nudge, /maxWidth: 'min\(100%, calc\(100vw - 32px\)\)'/)
  assert.match(nudge, /type="email" autoComplete="email" inputMode="email"/)
  assert.doesNotMatch(nudge, /<Dialog|Backdrop|Modal/)
  // a share tried: the Share dialog closed on the guest's own slate
  const sharing = read('web/app/imports/ui/components/slate/SlateSharing.jsx')
  assert.match(sharing, /import \{ markShareAttempt \} from '\.\.\/GuestSaveNudge'/)
  assert.match(sharing, /if \(ownSlate && ownSlate\.userId === Meteor\.userId\(\)\) markShareAttempt\(slate\?\.shareId\)/)
  assert.match(nudge, /export function markShareAttempt\(shareId\) \{[\s\S]*?if \(!shareId \|\| Meteor\.user\(\)\?\.isAnonymous !== true\) return\n\s*window\.dispatchEvent\(new CustomEvent\(SHARE_ATTEMPT_EVENT/)
})
