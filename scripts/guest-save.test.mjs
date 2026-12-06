// A guest who asks the agent is asked to save their work (not a dead end), and the request runs again once
// they have; a guest's own slate asks once to keep it (GuestSaveNudge). imports/api/common/guest-save.mjs.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import {
  AGENT_KEPT_EVENT, SAVE_AFTER_KEEP_MOMENT, agentKeptKey, keptWords,
  EDIT_BODY, EDIT_EVENTS, EDIT_PAUSE_MS, EDIT_SETTLE_MS, GUEST_EDIT_EVENT, SAVE_AFTER_EDIT_MOMENT, SAVE_NUDGE_MOMENT, editCounts, isPersonEdit,
  PHONE_RULES, nudgeMoment, nudgeReason,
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
  for (const off of [{ guest: false }, { own: false }, { covered: true }, { seen: true }]) {
    assert.equal(nudgeDue({ ...base, kept: true, ...off }), false, JSON.stringify(off))
  }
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
  assert.match(nudge, /window\.addEventListener\(AGENT_KEPT_EVENT, again\)/)
  assert.match(nudge, /const kept = loaded && guest && Boolean\(read\(agentKeptKey\(shareId\)\)\)/)
  assert.match(nudge, /\n    kept,\n  \}\)/)
  // the seen mark first (once per slate), then the meter's numbers (none off Cloud), then shown is counted
  assert.match(nudge, /write\(nudgeSeenKey\(shareId\), today\(\)\)\n\s*if \(!kept\)/)
  assert.match(nudge, /if \(Meteor\.settings\.public\?\.metered !== true\) \{ show\(null\); return \}\n\s*Meteor\.callAsync\(CONSTANTS\.methods\.meter\.agentAllowance\)\.then\(show, \(\) => show\(null\)\)/)
  assert.match(nudge, /reportPrompt\(SAVE_AFTER_KEEP_MOMENT, 'shown'\)/)
  assert.match(nudge, /if \(afterKeep\) reportPrompt\(SAVE_AFTER_KEEP_MOMENT, 'clicked', 'sign-up'\); saveYourWork\(\)/)
  assert.match(nudge, /const words = afterKeep \? keptWords\(why\.allowance\) : nudgeWords\(/)
  assert.match(nudge, /data-guest-save-nudge=\{afterKeep \? 'kept' : ''\}/)
  // Not now and the close button still put it away; it never blocks (no dialog, no backdrop)
  assert.match(nudge, /data-guest-save-nudge-later="" sx=\{\{ textTransform: 'none' \}\} onClick=\{dismiss\}/)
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
  for (const off of [{ guest: false }, { own: false }, { covered: true }, { seen: true }]) {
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

test('only the guest\'s own change counts: after the slate settles, and once they pause', () => {
  assert.equal(EDIT_SETTLE_MS, 3000)
  assert.equal(EDIT_PAUSE_MS, 1500)
  const openedAt = 100_000
  // no change, or one made while the slate was still opening (layout, fitting)
  assert.equal(editCounts({ openedAt, editedAt: 0, now: openedAt + 60_000 }), false)
  assert.equal(editCounts({ openedAt, editedAt: openedAt + EDIT_SETTLE_MS - 1, now: openedAt + 60_000 }), false)
  // a change after it settled: not under the guest's hand, only once they pause
  const editedAt = openedAt + EDIT_SETTLE_MS
  assert.equal(editCounts({ openedAt, editedAt, now: editedAt + EDIT_PAUSE_MS - 1 }), false)
  assert.equal(editCounts({ openedAt, editedAt, now: editedAt + EDIT_PAUSE_MS }), true)
  assert.equal(editCounts(), false)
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
  assert.match(nudge, /pause = setTimeout\(again, EDIT_PAUSE_MS \+ 50\)/)
  assert.match(nudge, /editCounts\(\{ openedAt: opened\.current\.at, editedAt: edit\.current\.at, now: Date\.now\(\) \}\)/)
  assert.match(nudge, /\n    edited,\n    kept,\n  \}\) : null/)
  // shown: every rule, once per slate (the seen mark first); the Keep's own count is unchanged
  assert.match(nudge, /write\(nudgeSeenKey\(shareId\), today\(\)\)\n\s*if \(!kept\) \{\n\s*const counted = nudgeMoment\(reason\)\n\s*setWhy\(null\); setMoment\(\{ shareId, name: counted, edit: reason === 'edit' \}\); setShown\(true\); reportPrompt\(counted, 'shown'\); return\n\s*\}/)
  // clicked: the rule that showed it, never counted twice for a Keep
  assert.match(nudge, /if \(!afterKeep && counted\?\.name\) reportPrompt\(counted\.name, 'clicked', 'sign-up'\); if \(afterKeep\) reportPrompt\(SAVE_AFTER_KEEP_MOMENT, 'clicked', 'sign-up'\); saveYourWork\(\)/)
  assert.match(nudge, /data-guest-save-moment=\{counted\?\.name \|\| ''\}/)
  // the canvas's change events reach it, every one, in the same place the page marks an edit to save
  const canvas = read('web/app/imports/ui/pages/Canvas.jsx')
  assert.match(canvas, /import \{ markGuestEdit \} from '\.\.\/components\/GuestSaveNudge'/)
  assert.match(canvas, /if \(pkg\.type && !viewEvents\.has\(pkg\.type\)\) pendingEdit = pkg\n(\s*\/\/[^\n]*\n)?\s*markGuestEdit\(id, pkg\.type\)/)
  // still never blocks
  assert.doesNotMatch(nudge, /<Dialog|Backdrop|Modal/)
})

// growth-dirs 2026-12-06: phones ask on the two rules where the guest made the slate theirs, never on the notes or time
// rules (a phone opens slates in view mode, so those would ask people who are only looking), and the card renders there.
test('on a phone: the nudge asks after a Keep or the guest\'s own change, never on notes or time alone', () => {
  assert.deepEqual([...PHONE_RULES], ['kept', 'edit'])
  const base = { guest: true, own: true, phone: true, notes: 0, openNotes: 0, openedMs: 0 }
  assert.equal(nudgeReason({ ...base, kept: true }), 'kept')
  assert.equal(nudgeReason({ ...base, notes: 1, edited: true }), 'edit')
  assert.equal(nudgeReason({ ...base, notes: 6 }), null)
  assert.equal(nudgeReason({ ...base, notes: 41, openNotes: 41, openedMs: NUDGE_FIRST_RUN_MS }), null)
  assert.equal(nudgeReason({ ...base, board: true, openedMs: NUDGE_FIRST_RUN_MS }), null)
  for (const off of [{ guest: false }, { own: false }, { covered: true }, { seen: true }]) {
    assert.equal(nudgeReason({ ...base, kept: true, ...off }), null, JSON.stringify(off))
    assert.equal(nudgeReason({ ...base, edited: true, ...off }), null, JSON.stringify(off))
  }
  const nudge = read('web/app/imports/ui/components/GuestSaveNudge.jsx')
  // the card itself no longer hides on a phone (the rule decides), and it fits a phone's width
  assert.match(nudge, /if \(!shown \|\| !guest \|\| !loaded \|\| covered \|\| away === shareId\) return null/)
  assert.match(nudge, /maxWidth: 'min\(100%, calc\(100vw - 32px\)\)'/)
})
