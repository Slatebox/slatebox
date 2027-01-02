// A guest who asks the agent is asked to save their work (not a dead end), and the request runs again once
// they have; a guest's own slate asks once to keep it (GuestSaveNudge). imports/api/common/guest-save.mjs.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import {
  AGENT_KEPT_EVENT, SAVE_AFTER_KEEP_MOMENT, agentKeptKey,
  EDIT_EVENTS, EDIT_PAUSE_MS, EDIT_SETTLE_MS, GUEST_EDIT_EVENT, SAVE_AFTER_EDIT_MOMENT, SAVE_NUDGE_MOMENT, editCounts, isPersonEdit,
  PHONE_RULES, nudgeMoment, nudgeReason,
  EDIT_GROUP_MS, NUDGE_EDITS, NUDGE_SESSION_KEY, ONE_CLICK_COPY, ONE_CLICK_OFFERS, SAVE_AFTER_SHARE_MOMENT, SAVE_PENDING_KEY, SAVE_PENDING_MS,
  SHARE_ATTEMPT_EVENT, TYPING_QUIET_MS, editTally, pendingSave, quietNow, readPendingSave, sessionShowing,
  GUEST_AGENT_REASON, NUDGE_COPY, NUDGE_NOTES, SAVE_TO_ASK_MESSAGE, isGuestRefusal, nudgeDue, nudgeSeenKey, opensFilled,
  savedSince, slateNoteCount,
  COPIED_ASK_MS, COPIED_FRESH_MS, SAVE_AFTER_COPY_MOMENT, VIEWER_COPIED_PREFIX, copiedCounts, freshCopy, viewerCopiedKey,
  LEAVE_FRESH_MS, LEAVE_LOOKED_MS, LEFT_HIDDEN_MS, createLeaveWatch, leaveAskedKey, SAVE_CARD_ARM_MS, SAVE_CARD_IGNORE_MS, SAVE_ON_LEAVE_MOMENT, TITLE_MAX, cardSlateName, leaveCounts, leavingByTop, saveCardWords,
  RETURN_ASK_MS, RETURN_ASKED_PREFIX, RETURN_GAP_MS, SAVE_ON_RETURN_MOMENT, madeAt, madeEarlier, returnAskedKey, returnCounts,
  RETURN_VISIT_KEY, visitStart,
  SAVE_MORE_KEY, googleEnd, moreSave, passkeyEnd, readMoreSave,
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
  assert.match(turn, /><RefusalWords message="Save your work" asked=\{asked\} \/><\/Button>/)
  // returnAfterSave: once saved, the dialog closes so the guest sees their request run in the conversation
  assert.match(turn, /saveYourWork\(\{ message: SAVE_TO_ASK_MESSAGE, returnAfterSave: true \}\)/)
  // once: the pending refusal is remembered as run
  assert.match(turn, /if \(!pending \|\| ran\.current === pending \|\| !savedSince\(was, anonymous\)\) return\n\s*ran\.current = pending\n\s*rerun\(pending\)/)
  // Restated 2026-11-29: was "Save your work and the agent runs your request right away.", which overreached on
  // Cloud (a new member confirms their email, then needs Pro, a balance or an own key). It promises the run only.
  assert.equal(SAVE_TO_ASK_MESSAGE, "Save your work and we'll run your request.")
  // the hook lives in its own module since 2026-12-13 (the account menu loads only for a session; it re-exports it)
  const menu = read('web/app/imports/ui/components/saveYourWork.js')
  // No reason given (the header's Save your work): no line under the dialog's own heading and lede, which already
  // say it (2026-12-03 launch sweep: it repeated "Save your work" a third time).
  assert.match(menu, /typeof options\?\.message === 'string' && options\.message \? options\.message : '',/)

  const native = read('web/app/imports/ui/components/NativeCanvasConversation.jsx')
  assert.match(native, /useRerunWhenSaved\(isGuestRefusal\(refusal\) \? refusal : null, pending => ask\(pending\.message,\{shown:pending\.shown,quiet:pending\.quiet\}\)\)/) // Restated (chat that flows, 2026-12-26): run again as it was typed
  assert.match(native, /isGuestRefusal\(refusal\) \? <GuestSaveTurn reason=\{refusal\.reason\} agentLimit=\{isAgentLimitRefusal\(refusal\)\} asked=\{refusal\.message\} \/>/)
  assert.match(native, /const paying=isCreditRefusal\(e\.error\) \|\| Boolean\(e\.details\?\.pay\) \|\| isGuestRefusal\(e\)/)
  const workshop = read('web/app/imports/ui/components/workshop/WorkshopConversation.jsx')
  assert.match(workshop, /useRerunWhenSaved\(isGuestRefusal\(payRefusal\) \? payRefusal : null, pending => submit\(pending\.message, null, \{ quiet: pending\.quiet \}\)\)/)
  assert.match(workshop, /isGuestRefusal\(payRefusal\) \? <GuestSaveTurn reason=\{payRefusal\.reason\} agentLimit=\{isAgentLimitRefusal\(payRefusal\)\} asked=\{payRefusal\.message\} \/>/)
  for (const text of [native, workshop]) assert.doesNotMatch(text, /'Sign in to use AI/)
})

test('the refusals offer your own key beside Pro and a balance, and say so', () => {
  const native = read('web/app/imports/ui/components/NativeCanvasConversation.jsx')
  // Restated (chat that flows, 2026-12-26): a turn is asked again as it was typed, with its files
  assert.equal(native.match(/<PayNotice refusal=\{[^}]*\} from="draft" retry=\{\(\) => (?:ask|again)\([^)]*\)\} inline ownKey \/>/g)?.length, 2)
  assert.match(read('web/app/imports/ui/components/workshop/WorkshopConversation.jsx'), /<PayNotice refusal=\{payRefusal\} from="draft" retry=\{\(\) => submit\(payRefusal\.message, null, \{ quiet: payRefusal\.quiet \}\)\} inline ownKey \/>/)
  assert.equal(OWN_KEY_COPY.aiToday, "You've used today's free agent requests. Get Pro, add a balance, or use your own key.")
  assert.equal(OWN_KEY_COPY.aiMonth, "You've used this month's free agent requests. Get Pro, add a balance, or use your own key.")
  // where own keys are off, no key is offered
  assert.equal(COPY.aiToday, "You've used today's free agent requests. Get Pro or add a balance.")
  assert.equal(COPY.aiMonth, "You've used this month's free agent requests. Get Pro or add a balance.")
})

test('the nudge: a guest\'s own slate at 5 notes, never on time alone', () => {
  const base = { guest: true, own: true, notes: 0, openNotes: 0 }
  assert.equal(NUDGE_NOTES, 5)
  assert.equal(nudgeDue({ ...base, notes: 4 }), false)
  assert.equal(nudgeDue({ ...base, notes: 5 }), true)
  // a slate that opens with many notes shows it once the guest adds one, not on opening
  assert.equal(nudgeDue({ ...base, notes: 9, openNotes: 9 }), false)
  assert.equal(nudgeDue({ ...base, notes: 10, openNotes: 9 }), true)
  // save-v2 (2026-12-10): the ~3 minute rule is gone: a first-run board, a board or a filled slate open a long time does
  // not ask by itself (it asks as the guest leaves: 'leave')
  for (const filled of [{ firstRun: { kind: 'x' } }, { board: true }, { notes: 41, openNotes: 41 }]) {
    assert.equal(nudgeDue({ ...base, ...filled, openedMs: 60 * 60_000 }), false, JSON.stringify(filled))
  }
  // never for a member, on someone else's slate, on a phone, over the conversation or Listening, or twice
  for (const off of [{ guest: false }, { own: false }, { phone: true }, { covered: true }, { seen: true }]) {
    assert.equal(nudgeDue({ ...base, notes: 6, ...off }), false, JSON.stringify(off))
  }
  assert.equal(nudgeSeenKey('abc'), 'slatebox:guest-save-nudge:abc')
})

// save-v2 (2026-12-10): PROD, 2026-12-10 to 13:20Z: the card showed 10 times (5 by the notes or ~3 minute rule, 3 after a
// Keep, 2 after an edit), 0 clicks. Asking someone who has only looked is the weakest moment; leaving is a real one.
test('the nudge as the guest leaves: something to keep, a wide screen, once per slate, a later moment too', () => {
  assert.equal(LEAVE_LOOKED_MS, 60_000)
  // a way out counts only now: a change made later does not turn an old one into leaving
  assert.equal(LEAVE_FRESH_MS, 3000)
  assert.equal(SAVE_ON_LEAVE_MOMENT, 'save-on-leave')
  assert.equal(nudgeMoment('leave'), 'save-on-leave')
  // something to keep: a change of their own, a Keep, or a filled slate looked at a minute or more
  assert.equal(leaveCounts({}), false)
  assert.equal(leaveCounts({ edits: 1 }), true)
  assert.equal(leaveCounts({ kept: true }), true)
  assert.equal(leaveCounts({ filled: true, openedMs: LEAVE_LOOKED_MS - 1 }), false)
  assert.equal(leaveCounts({ filled: true, openedMs: LEAVE_LOOKED_MS }), true)
  assert.equal(leaveCounts({ filled: false, openedMs: 10 * LEAVE_LOOKED_MS }), false, 'a blank slate looked at: nothing to keep')
  assert.equal(opensFilled({}), false)
  assert.equal(opensFilled({ openNotes: 1 }), true)
  assert.equal(opensFilled({ board: true }), true)
  assert.equal(opensFilled({ firstRun: { kind: 'x' } }), true)
  // the pointer out by the top edge, to nothing (the tabs, the address bar); not into the page or out by the sides
  assert.equal(leavingByTop({ related: null, clientY: 0 }), true)
  assert.equal(leavingByTop({ related: null, clientY: -4 }), true)
  assert.equal(leavingByTop({ related: null, clientY: 300 }), false)
  assert.equal(leavingByTop({ related: {}, clientY: 0 }), false)
  assert.equal(leavingByTop(), false)
  const base = { guest: true, own: true, notes: 3, openNotes: 3 }
  assert.equal(nudgeReason({ ...base, leaving: true }), 'leave')
  // a later meaningful moment: a second showing, or a slate it showed on before
  assert.equal(nudgeReason({ ...base, leaving: true, session: 'second' }), 'leave')
  assert.equal(nudgeReason({ ...base, leaving: true, seen: true }), 'leave')
  // after a Keep or a share tried; before an edit (leaving is now)
  assert.equal(nudgeReason({ ...base, leaving: true, kept: true }), 'kept')
  assert.equal(nudgeReason({ ...base, leaving: true, shared: true }), 'share')
  assert.equal(nudgeReason({ ...base, leaving: true, edited: true }), 'leave')
  for (const off of [{ guest: false }, { own: false }, { phone: true }, { covered: true }, { busy: true }, { session: null }]) {
    assert.equal(nudgeReason({ ...base, leaving: true, ...off }), null, JSON.stringify(off))
  }
})

test('the nudge component: leaving by the top, with something to keep, once per slate in this browser', () => {
  const nudge = read('web/app/imports/ui/components/GuestSaveNudge.jsx')
  assert.match(nudge, /document\.addEventListener\('mouseout', onOut\)/)
  assert.match(nudge, /leavingByTop\(\{ related: event\.relatedTarget, clientY: event\.clientY \}\)/)
  assert.match(nudge, /!read\(leaveAskedKey\(shareId\)\) && leftNow\.current\.shareId === shareId &&\n\s*leftNow\.current\.at > lastShown\.current && now - leftNow\.current\.at < LEAVE_FRESH_MS && leaveCounts\(\{/)
  assert.match(nudge, /filled: opensFilled\(\{ firstRun: slate\.firstRun, board: Boolean\(slate\.creativeKind\), openNotes \}\)/)
  assert.match(nudge, /if \(reason === 'leave'\) write\(leaveAskedKey\(shareId\), today\(\)\)/)
  // kept in the browser, not only on the page: a reload or a new tab does not ask as they leave the same slate again
  assert.doesNotMatch(nudge, /leaveAsked\.current/)
  assert.equal(leaveAskedKey('abc'), 'slatebox:guest-save-leave:abc')
  // unarmed before the card is painted (a layout effect), so no first frame takes a press
  assert.match(nudge, /useLayoutEffect\(\(\) => \{\n\s*if \(!card\) return undefined\n\s*setArmed\(false\)/)
  // the old ~3 minute timer is gone
  assert.doesNotMatch(nudge, /NUDGE_FIRST_RUN_MS|openedMs >= /)
})

test('the card\'s words: the slate\'s own name and what saving does at that moment', () => {
  assert.equal(TITLE_MAX, 32)
  assert.equal(cardSlateName('  Q3   launch plan '), 'Q3 launch plan')
  assert.equal(cardSlateName('Untitled slate'), '')
  assert.equal(cardSlateName(null), '')
  assert.equal(cardSlateName('x'.repeat(40)), `${'x'.repeat(31)}\u2026`)
  assert.equal(cardSlateName('x'.repeat(40)).length, TITLE_MAX)
  assert.equal(saveCardWords({ reason: 'edit', name: 'Q3 launch plan' }).title, 'Keep \u201cQ3 launch plan\u201d')
  assert.equal(saveCardWords({ reason: 'edit' }).title, 'Keep this slate')
  assert.equal(saveCardWords({ reason: 'edit' }).body, 'Your changes live in this browser only. Save to open this slate on your phone and invite your team.')
  // on a phone, the other device is a laptop
  assert.match(saveCardWords({ reason: 'edit', phone: true }).body, /on your laptop/)
  assert.equal(saveCardWords({ reason: 'leave' }).body, 'Before you go: guest slates live in this browser only. Save it now and pick it up on your phone.')
  assert.equal(saveCardWords({ reason: 'share' }).body, 'Save so the people you invite always see your latest, and the link stays yours.')
  assert.equal(saveCardWords({ reason: 'notes', notes: 7 }).body, '7 notes and counting. Save to open this slate on your phone and invite your team.')
  assert.match(saveCardWords({ reason: null }).body, /^Right now it lives in this browser only\./)
  assert.deepEqual([NUDGE_COPY.save, NUDGE_COPY.later], ['Save your work', 'Not now'])
  // agent, not AI; no prices in guest copy; US spelling
  for (const reason of ['kept', 'edit', 'share', 'leave', 'notes', null]) {
    for (const phone of [false, true]) {
      const words = saveCardWords({ reason, phone, name: 'Plan', notes: 6 })
      assert.doesNotMatch(`${words.title} ${words.body}`, /\bAI\b|\$|\bPro\b|price|month|unlimited|colour|organis/i, `${reason} ${phone}`)
    }
  }
  for (const words of [GUEST_AGENT_REASON, SAVE_TO_ASK_MESSAGE, ...Object.values(NUDGE_COPY)]) {
    assert.doesNotMatch(words, /\bAI\b|\$|\bPro\b|price|month/i, words)
  }
})

test('the nudge counts the slate\'s notes (comments left out) and is mounted once, beside the registration dialog', () => {
  assert.equal(slateNoteCount(null), 0)
  assert.equal(slateNoteCount({ nodes: [{ options: {} }, { options: { isComment: true } }, { options: {} }] }), 2)
  const paper = read('web/app/imports/ui/components/MainPaper.jsx')
  assert.match(paper, /<Register user=\{loadedUser\} again=[\s\S]*<GuestSaveNudge \/>/)
  const nudge = read('web/app/imports/ui/components/GuestSaveNudge.jsx')
  assert.match(nudge, /useAtomValue\(currentSlate\)/)
  assert.match(nudge, /write\(nudgeSeenKey\(shareId\), today\(\)\)/)
  assert.match(nudge, /matches\('\(max-width: 600px\)'\)/)
  assert.match(nudge, /\[data-live-bar\],\[data-live-badge\]/)
  // (its place on a page without the corner's dock is the one all these cards have: corner-dock.test.mjs)
  assert.equal(nudge.match(/<CornerDockItem /g).length, nudge.match(/fallback=\{CORNER_CARD\}/g).length)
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
  assert.deepEqual(saveCardWords({ reason: 'kept', allowance: guest }), {
    title: 'Keep this slate',
    body: "The agent's work is yours now, but only in this browser. Save it to open it on your phone and invite your team. You'll also get 13 agent requests a day instead of 10.",
  })
  // the numbers follow the meter (an operator's own allowance, the shared budget's smaller stage)
  assert.match(saveCardWords({ reason: 'kept', allowance: { ...guest, perDay: 5, savedPerDay: 6 } }).body, /6 agent requests a day instead of 5\.$/)
  const plain = "The agent's work is yours now, but only in this browser. Save it to open it on your phone and invite your team."
  // no meter (a self-hosted server), paused, a member, saving brings no more, or numbers missing: no number
  for (const allowance of [null, undefined, { ...guest, paused: true }, { ...guest, tier: 'unconfirmed' }, { ...guest, savedPerDay: 10 }, { tier: 'guest', perDay: 10 }]) {
    assert.equal(saveCardWords({ reason: 'kept', allowance }).body, plain, JSON.stringify(allowance))
  }
  // only after a Keep
  assert.doesNotMatch(saveCardWords({ reason: 'edit', allowance: guest }).body, /agent requests/)
})

test('the nudge after a Keep: both conversations mark it, the nudge asks with the meter\'s numbers and counts shown and clicked', () => {
  const nudge = read('web/app/imports/ui/components/GuestSaveNudge.jsx')
  // a guest only, kept in local storage (a Keep may reload the page), and said to a nudge already on the page
  assert.match(nudge, /export function markAgentKept\(shareId\) \{[\s\S]*?if \(!shareId \|\| Meteor\.user\(\)\?\.isAnonymous !== true\) return\n\s*write\(agentKeptKey\(shareId\), today\(\)\)\n\s*window\.dispatchEvent\(new CustomEvent\(AGENT_KEPT_EVENT/)
  assert.match(nudge, /window\.addEventListener\(AGENT_KEPT_EVENT, onKept\)/)
  // a Keep new since the card last showed, or one kept before a reload on a slate the card never showed on
  assert.match(nudge, /const kept = loaded && guest && \(\(keptNow\.current\.shareId === shareId && keptNow\.current\.at > lastShown\.current\) \|\|\n\s*\(!seen && Boolean\(read\(agentKeptKey\(shareId\)\)\)\)\)/)
  assert.match(nudge, /\n    kept,\n    shared,\n    leaving,\n    copied,\n    returned,\n  \} : null/)
  // the seen mark first (once per slate) and the session's count, then the meter's numbers (none off Cloud), then shown
  assert.match(nudge, /write\(nudgeSeenKey\(shareId\), today\(\)\)\n\s*session\.write\(NUDGE_SESSION_KEY, /)
  assert.match(nudge, /if \(reason !== 'kept' \|\| Meteor\.settings\.public\?\.metered !== true\) \{ show\(null\); return \}\n\s*Meteor\.callAsync\(CONSTANTS\.methods\.meter\.agentAllowance\)\.then\(show, \(\) => show\(null\)\)/)
  assert.match(nudge, /reportPrompt\(counted, 'shown'\)/)
  // clicked: the moment that showed it, with the offer chosen (google, passkey, sign-up for More ways)
  assert.match(nudge, /const clicked = \(offer\) => \{ if \(moment\) reportPrompt\(moment, 'clicked', offer\) \}/)
  assert.match(nudge, /const moreWays = \(\) => \{ clicked\('sign-up'\); outcome\('more'\); session\.write\(SAVE_MORE_KEY, moreSave\(Date\.now\(\), card\.screen\)\); done\(\); saveYourWork\(\) \}/)
  assert.match(nudge, /saveCardWords\(\{ reason: card\.reason, name: slate\?\.options\?\.name, phone, allowance: card\.allowance, notes \}\)/)
  assert.match(nudge, /data-guest-save-nudge=\{afterKeep \? 'kept' : ''\}/)
  // Not now folds it into the small Save button; it never blocks (no dialog, no backdrop)
  assert.match(nudge, /data-guest-save-nudge-later="" sx=\{\{ textTransform: 'none' \}\} onClick=\{fold\}/)
  assert.match(nudge, /data-guest-save-nudge-later="" sx=\{\{ textTransform: 'none', color: 'text\.secondary' \}\} onClick=\{fold\}/)
  assert.doesNotMatch(nudge, /<Dialog|Backdrop|Modal/)
  const native = read('web/app/imports/ui/components/NativeCanvasConversation.jsx')
  assert.match(native, /const kept=await keeping\n\s*\/\/[^\n]*\n\s*markAgentKept\(shareId\)/)
  const workshop = read('web/app/imports/ui/components/workshop/WorkshopConversation.jsx')
  assert.match(workshop, /markAgentKept\(shareId\)\n\s*const said = preview\.override/)
  assert.match(workshop, /const kept = await keeping\n\s*markAgentKept\(shareId\)/)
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
  // the order: a Keep first (its words carry the meter's numbers), then the edit, then the notes; no clock (save-v2)
  assert.equal(nudgeReason({ ...base, kept: true, edited: true }), 'kept')
  assert.equal(nudgeReason({ ...base, notes: 6, edited: true }), 'edit')
  assert.equal(nudgeReason({ ...base, notes: 6 }), 'notes')
  assert.equal(nudgeReason({ ...base, notes: 41, openNotes: 41, openedMs: 60 * 60_000 }), null)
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

test('the words after the guest\'s own change: honest, plain, no prices', () => {
  const words = saveCardWords({ reason: 'edit', name: 'Retro' })
  assert.deepEqual(words, { title: 'Keep \u201cRetro\u201d', body: 'Your changes live in this browser only. Save to open this slate on your phone and invite your team.' })
  assert.doesNotMatch(words.body, /\bAI\b|\$|\bPro\b|price|month|unlimited/i)
})

test('every showing of the nudge is counted by the rule that showed it, and its Save your work click too', () => {
  assert.equal(SAVE_AFTER_EDIT_MOMENT, 'save-after-edit')
  assert.equal(SAVE_NUDGE_MOMENT, 'save-nudge')
  assert.deepEqual(['kept', 'edit', 'notes', 'share', 'leave', 'time', null, 'other'].map(nudgeMoment), ['save-after-keep', 'save-after-edit', 'save-nudge', 'save-after-share', 'save-on-leave', null, null, null])
  const nudge = read('web/app/imports/ui/components/GuestSaveNudge.jsx')
  // the canvas tells it of a guest's own change only (a member is never told), and it asks again once the guest pauses
  assert.match(nudge, /export function markGuestEdit\(shareId, type\) \{[\s\S]*?if \(!shareId \|\| !isPersonEdit\(type\) \|\| Meteor\.user\(\)\?\.isAnonymous !== true\) return\n\s*window\.dispatchEvent\(new CustomEvent\(GUEST_EDIT_EVENT/)
  assert.match(nudge, /window\.addEventListener\(GUEST_EDIT_EVENT, onEdit\)/)
  assert.match(nudge, /const tally = editTally\(edits\.current, at, opened\.current\.at\)/)
  assert.match(nudge, /pause = setTimeout\(again, EDIT_PAUSE_MS \+ 50\)/)
  assert.match(nudge, /editCounts\(\{ openedAt: opened\.current\.at, editedAt: edits\.current\.lastAt, now, edits: edits\.current\.count \}\)/)
  assert.match(nudge, /\n    edited,\n    kept,\n    shared,\n    leaving,\n    copied,\n    returned,\n  \} : null/)
  // never under the guest's hand: a press held or just let go, or a key just pressed, waits, then asks again
  assert.match(nudge, /const busy = !quietNow\(\{ \.\.\.handsNow\(\), now \}\)/)
  assert.match(nudge, /if \(!quietNow\(\{ \.\.\.handsNow\(\), now: Date\.now\(\) \}\)\) \{/, 'and once more when the allowance has been asked for')
  assert.match(nudge, /hands\.current\.pressed = false; hands\.current\.lastPressAt = Date\.now\(\)/)
  assert.match(nudge, /lastPressAt: leaving \? 0 : hands\.current\.lastPressAt/, 'someone on the way out is asked at once')
  assert.match(nudge, /const reason = !card && state \? nudgeReason\(\{ \.\.\.state, busy \}\) : null/)
  assert.match(nudge, /window\.addEventListener\('pointerdown', down, true\)/)
  assert.match(nudge, /window\.addEventListener\('keydown', key, true\)/)
  // shown: every rule (the seen mark first, the session's count); the Keep's own count is unchanged
  assert.match(nudge, /const counted = nudgeMoment\(reason\)/)
  assert.match(nudge, /const next = \{ shareId: shownFor, reason, moment: counted, allowance, screen \}/)
  assert.match(nudge, /reportPrompt\(counted, 'shown'\)\n\s*reportSaveCard\('shown', saveCardShownKind\(reason, screen, openFor\)\)/)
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
  // Restated (viewer follow-ups, 2026-12-13): a copy made from the viewer card asks there too
  assert.deepEqual([...PHONE_RULES], ['kept', 'share', 'edit', 'copy', 'return'])
  const base = { guest: true, own: true, phone: true, notes: 0, openNotes: 0, openedMs: 0 }
  assert.equal(nudgeReason({ ...base, copied: true }), 'copy')
  assert.equal(nudgeReason({ ...base, kept: true }), 'kept')
  assert.equal(nudgeReason({ ...base, notes: 1, edited: true }), 'edit')
  assert.equal(nudgeReason({ ...base, notes: 6 }), null)
  assert.equal(nudgeReason({ ...base, notes: 41, openNotes: 41, openedMs: 60 * 60_000 }), null)
  assert.equal(nudgeReason({ ...base, board: true, openedMs: 60 * 60_000 }), null)
  assert.equal(nudgeReason({ ...base, shared: true }), 'share')
  // leaving by the top is a pointer's: never on a phone
  assert.equal(nudgeReason({ ...base, leaving: true }), null)
  for (const off of [{ guest: false }, { own: false }, { covered: true }, { busy: true }]) {
    assert.equal(nudgeReason({ ...base, kept: true, ...off }), null, JSON.stringify(off))
    assert.equal(nudgeReason({ ...base, edited: true, ...off }), null, JSON.stringify(off))
  }
  assert.equal(nudgeReason({ ...base, edited: true, seen: true }), null)
  const nudge = read('web/app/imports/ui/components/GuestSaveNudge.jsx')
  // the card itself no longer hides on a phone (the rule decides), and it fits a phone's width
  assert.match(nudge, /if \(!guest \|\| !loaded \|\| covered\) return null/)
  assert.match(nudge, /if \(card\.shareId !== shareId\) return null/)
  assert.match(nudge, /maxWidth: 'min\(100%, calc\(100vw - 32px\)\)'/)
})

// growth t69 (2026-12-09, launch day): 3 real sign-ups, all with Google or a passkey; 0 from the save nudge (shown 13
// times, clicked once, then dropped in the sign-up dialog). The card now saves in one step, asks after the guest's 2nd own
// change and never under their hand, at most once a session plus once more after a later meaningful moment.
test('one-click save: at most once a session, plus once more after a Keep, a share tried or leaving', () => {
  assert.equal(NUDGE_SESSION_KEY, 'slatebox:guest-save-nudge:session')
  assert.deepEqual([0, null, '0', 1, '1', 2, 7].map(sessionShowing), ['first', 'first', 'first', 'second', 'second', null, null])
  const base = { guest: true, own: true, notes: 6, openNotes: 0, openedMs: 10 * 60_000, edited: true }
  // the first showing: any rule
  assert.equal(nudgeReason({ ...base, session: 'first' }), 'edit')
  // the second: only a Keep or a share tried, on this slate or another, even one it showed on before
  assert.equal(nudgeReason({ ...base, session: 'second' }), null)
  assert.equal(nudgeReason({ ...base, session: 'second', kept: true, seen: true }), 'kept')
  assert.equal(nudgeReason({ ...base, session: 'second', shared: true, seen: true }), 'share')
  assert.equal(nudgeReason({ ...base, session: 'second', leaving: true, seen: true }), 'leave')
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
  // one note pressed after the other: the card would come up under the next press
  assert.equal(quietNow({ lastPressAt: now - 100, now }), false, 'a press just let go')
  assert.equal(quietNow({ lastPressAt: now - TYPING_QUIET_MS, now }), true)
  assert.equal(quietNow({ lastKeyAt: now - 100, lastPressAt: now - TYPING_QUIET_MS, now }), false, 'the later of the two counts')
  assert.equal(quietNow({ lastKeyAt: now - TYPING_QUIET_MS, lastPressAt: now - 100, now }), false)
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

test('one-click save: the buttons\' words, plain and honest, agent not AI, no prices', () => {
  assert.deepEqual([ONE_CLICK_COPY.google, ONE_CLICK_COPY.passkey, ONE_CLICK_COPY.more, ONE_CLICK_COPY.later, ONE_CLICK_COPY.footnote],
    ['Continue with Google', 'Save with a passkey', 'More ways', 'Not now', 'Free. Your slate comes with you.'])
  for (const words of Object.values(ONE_CLICK_COPY)) {
    assert.doesNotMatch(words, /\bAI\b|\$|\bPro\b|price|month|unlimited|colour|organis/i, words)
  }
})

test('one-click save: a save started from the card is kept for the tab and counted once it ends', () => {
  assert.deepEqual([...ONE_CLICK_OFFERS], ['google', 'passkey'])
  const at = 5_000_000
  const kept = pendingSave('save-after-edit', 'google', at)
  // the card's screen rides along (save-card-converts: the save's end is counted beside its card), wide when not said
  assert.deepEqual(readPendingSave(kept, at + 1000), { moment: 'save-after-edit', offer: 'google', screen: 'wide' })
  assert.deepEqual(readPendingSave(pendingSave('save-after-keep', 'passkey', at, 'phone'), at), { moment: 'save-after-keep', offer: 'passkey', screen: 'phone' })
  assert.equal(readPendingSave(kept, at + SAVE_PENDING_MS + 1), null, 'stale')
  assert.equal(readPendingSave(kept, at - 1), null)
  assert.equal(readPendingSave(pendingSave('save-nudge', 'sign-up', at), at), null, 'the dialog converts by the server')
  for (const junk of [null, '', '{', '{"offer":"google","at":5}', JSON.stringify({ moment: '', offer: 'google', at })]) assert.equal(readPendingSave(junk, at), null, String(junk))
  const nudge = read('web/app/imports/ui/components/GuestSaveNudge.jsx')
  assert.match(nudge, /SAVE_PENDING_KEY, pendingSave\(moment, 'google', Date\.now\(\), card\.screen\)\)\n\s*\/\/[^\n]*\n\s*startSocialSignIn\(google, \{\n\s*next: `\$\{pathname\}\$\{search \|\| ''\}`, phone: phoneView,\n(\s*\/\/[^\n]*\n)+\s*onError: \(err\) => \{\n\s*session\.remove\(SAVE_PENDING_KEY\)\n/)
  // a Google popup closed or refused leaves no pending save behind (a later save by other means is not the card's)
  const social = read('web/app/imports/api/client/social-signin.js')
  assert.match(social, /export function startSocialSignIn\(provider, \{ next = '\/', phone = false, onError = null \} = \{\}\)/)
  assert.match(social, /const ended = \(error\) => \{\n\s*if \(error && typeof onError === 'function'\)/)
  assert.match(social, /\}, ended\)\n\s*\} catch \(error\) \{\n(\s*\/\/[^\n]*\n)+\s*ended\(error\)\n\s*\}/)
  // the converted report waits for a member for sure (a guest flag not yet here is not one) and is not spent by a guest
  assert.match(nudge, /member: isMember\(u\)/)
  // one sign-up ask at a time: never beside the Save your work dialog; a Keep or share while the card showed is answered
  assert.match(nudge, /\|\| registration\?\.registrationOpen === true/)
  assert.match(nudge, /const fold = \(\) => \{ outcome\('later'\); lastShown\.current = Date\.now\(\); setFolded\(card\); setCard\(null\); cardNow\.current = null \}/)
  assert.match(nudge, /const done = \(\) => \{ lastShown\.current = Date\.now\(\); setCard\(null\); cardNow\.current = null \}/)
  assert.match(nudge, /SAVE_PENDING_KEY, pendingSave\(moment, 'passkey', Date\.now\(\), card\.screen\)\)/)
  assert.match(nudge, /const sent = await saveAccountWithPasskey\(\{ email: address \}\)/)
  // a failed passkey save is not counted
  assert.match(nudge, /\} catch \(err\) \{\n\s*session\.remove\(SAVE_PENDING_KEY\)/)
  // the saved account says it ended, once
  assert.match(nudge, /if \(!user\?\.id \|\| !user\.member\) return\n\s*const pending = readPendingSave\(session\.read\(SAVE_PENDING_KEY\), Date\.now\(\)\)\n\s*session\.remove\(SAVE_PENDING_KEY\)\n\s*if \(pending\) \{\n\s*reportSaveConverted\(pending\.moment, pending\.offer\)/)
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
  assert.match(sharing, /if \(!ownSlate \|\| ownSlate\.userId !== Meteor\.userId\(\)\) return\n\s*markShareAttempt\(slate\?\.shareId\)/)
  assert.match(nudge, /export function markShareAttempt\(shareId\) \{[\s\S]*?if \(!shareId \|\| Meteor\.user\(\)\?\.isAnonymous !== true\) return\n\s*window\.dispatchEvent\(new CustomEvent\(SHARE_ATTEMPT_EVENT/)
})

// save-v2 (2026-12-10): v2.17.15's card had a close button and Not now, appeared under the hand (a click aimed at the canvas
// could land on it), stayed until put away, and said nothing about what became of it.
test('save-v2: no press lands as it appears; Not now, Escape or being ignored fold it into a small Save button', () => {
  assert.equal(SAVE_CARD_ARM_MS, 600)
  assert.equal(SAVE_CARD_IGNORE_MS, 45_000)
  const nudge = read('web/app/imports/ui/components/GuestSaveNudge.jsx')
  // one way to put it away (Not now, or Escape inside it); no close button beside it
  assert.doesNotMatch(nudge, /aria-label="Close"|IconButton/)
  assert.match(nudge, /onKeyDown=\{\(event\) => \{ if \(event\.key === 'Escape'\) fold\(\) \}\}/)
  // armed after SAVE_CARD_ARM_MS: no pointer events before
  assert.match(nudge, /const arm = setTimeout\(\(\) => setArmed\(true\), SAVE_CARD_ARM_MS\)/)
  assert.match(nudge, /pointerEvents: armed \? 'auto' : 'none'/)
  // ignored: on screen SAVE_CARD_IGNORE_MS with no pointer over it and no focus in it
  assert.match(nudge, /onPointerEnter=\{touch\} onFocus=\{touch\}/)
  assert.match(nudge, /if \(touched\.current \|\| cardNow\.current !== card\) return\n\s*outcome\('ignored', card\)\n\s*setFolded\(card\); setCard\(null\)/)
  // the small Save button: the slate's name, opens the card again, a phone's 44px target; not the card's marker (so
  // Bring a teammate is not held back by it)
  assert.match(nudge, /data-guest-save-pill="" startIcon=\{<SaveOutlined \/>\} onClick=\{reopen\}/)
  assert.match(nudge, /name \? `Save \u201c\$\{name\}\u201d` : 'Save this slate'/)
  assert.match(nudge, /minHeight: phone \? 44 : 32/)
  assert.match(nudge, /reportSaveCard\('outcome', saveCardOutcomeKind\(again\.reason, 'reopened', again\.screen\)\)/)
  assert.doesNotMatch(nudge, /data-guest-save-pill[^\n]*data-guest-save-nudge/)
})

test('save-v2: what became of the card is counted: later, ignored, left, reopened or the button chosen', () => {
  const nudge = read('web/app/imports/ui/components/GuestSaveNudge.jsx')
  assert.match(nudge, /const outcome = \(name, about = cardNow\.current\) => \{\n\s*if \(!about \|\| answered\.current\.has\(about\)\) return\n\s*answered\.current\.add\(about\)\n\s*reportSaveCard\('outcome', saveCardOutcomeKind\(about\.reason, name, about\.screen\)\)/)
  // left: the page closed with the card up, hidden for 30 s (a tab switch and back is not leaving), or another slate opened
  assert.match(nudge, /const leave = createLeaveWatch\(\{ onLeft: \(\) => outcome\('left'\) \}\)/)
  assert.match(nudge, /const onHide = \(\) => \{ if \(document\.visibilityState === 'hidden'\) leave\.hidden\(\); else leave\.shown\(\) \}/)
  assert.match(nudge, /const onPageHide = \(\) => leave\.pageHide\(\)/)
  assert.match(nudge, /window\.addEventListener\('pagehide', onPageHide\)/)
  assert.match(nudge, /clearTimeout\(pause\)\n\s+leave\.stop\(\)/, 'the wait goes with the page')
  assert.match(nudge, /edits\.current = \{ shareId, count: 0, lastAt: 0 \}\n\s*outcome\('left'\)/)
  // the buttons
  assert.match(nudge, /clicked\('google'\); outcome\('google'\)/)
  assert.match(nudge, /clicked\('passkey'\); outcome\('passkey'\)/)
  assert.match(nudge, /clicked\('sign-up'\); outcome\('more'\)/)
  // and nothing about the person: the kinds are names from fixed lists
  const report = read('web/app/imports/ui/components/billing/report-prompt.js')
  assert.match(report, /Meteor\.callAsync\('growth\.saveCard', \{ step, kind \}\)/)
})

// posture 2026-12-11, edges B15: a tab switch counted 'left' even when the guest came back.
test('save card: hidden then shown within 5 s is not left; hidden 30 s is; pagehide is at once; once each time', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let left = 0
  const leave = createLeaveWatch({ onLeft: () => { left += 1 } })
  assert.equal(LEFT_HIDDEN_MS, 30_000)
  leave.hidden()
  t.mock.timers.tick(5000)
  leave.shown()
  t.mock.timers.tick(60_000)
  assert.equal(left, 0, 'a tab switch and back: no left')
  leave.hidden()
  leave.hidden()
  t.mock.timers.tick(29_999)
  assert.equal(left, 0)
  t.mock.timers.tick(1)
  assert.equal(left, 1, 'hidden for 30 s: left, once')
  leave.pageHide()
  assert.equal(left, 2, 'the page closing: left at once')
  leave.hidden()
  leave.stop()
  t.mock.timers.tick(60_000)
  assert.equal(left, 2, 'stopped with the page: nothing later')
})

// growth-1213 TEST walk A (2026-12-13): a guest pressed Make your own copy on the viewer card, landed on their own copy,
// and the save card waited for their 2nd own change: it did not show by itself within 30 s. Now it asks a few seconds
// after the copy lands (COPIED_ASK_MS), or right after their first pan, zoom or click on it, once they pause.
test('a fresh copy from the viewer card: the save card asks about 10 s after it lands, or right after the first pan or click', () => {
  assert.equal(VIEWER_COPIED_PREFIX, 'slatebox:viewer-copied:')
  assert.equal(viewerCopiedKey('abc'), 'slatebox:viewer-copied:abc')
  assert.ok(COPIED_ASK_MS >= 8000 && COPIED_ASK_MS <= 15000, 'the brief: about 8 to 15 s')
  const copiedAt = 1_000_000
  const openedAt = copiedAt + 900
  // fresh: opened just after the mark (a reload soon after too), not one made long ago, and never with no mark
  assert.equal(freshCopy({ copiedAt, openedAt }), true)
  assert.equal(freshCopy({ copiedAt, openedAt: copiedAt + COPIED_FRESH_MS }), true)
  assert.equal(freshCopy({ copiedAt, openedAt: copiedAt + COPIED_FRESH_MS + 1 }), false)
  assert.equal(freshCopy({ copiedAt: 0, openedAt }), false)
  assert.equal(freshCopy({ copiedAt, openedAt: copiedAt - 1 }), false, 'a slate opened before the copy was made')
  // by time alone: not before COPIED_ASK_MS
  assert.equal(copiedCounts({ copiedAt, openedAt, now: openedAt + COPIED_ASK_MS - 1 }), false)
  assert.equal(copiedCounts({ copiedAt, openedAt, now: openedAt + COPIED_ASK_MS }), true)
  assert.equal(copiedCounts({ copiedAt, openedAt, now: openedAt + 30_000 }), true, 'shows within the 30 s the walk waited')
  // a pan or click on the copy: once the guest pauses, and never while it settles
  assert.equal(copiedCounts({ copiedAt, openedAt, now: openedAt + 5000, inputAt: openedAt + 4000 }), false, 'not under their hand')
  assert.equal(copiedCounts({ copiedAt, openedAt, now: openedAt + 4000 + EDIT_PAUSE_MS, inputAt: openedAt + 4000 }), true)
  assert.equal(copiedCounts({ copiedAt, openedAt, now: openedAt + 2000, inputAt: openedAt + 100 }), false, 'settling')
  assert.equal(copiedCounts({ copiedAt, openedAt, now: openedAt + EDIT_SETTLE_MS, inputAt: openedAt + 100 }), true)
  assert.equal(copiedCounts({ copiedAt, openedAt, now: openedAt + 5000, inputAt: openedAt - 50 }), false, 'the press that made the copy is not one on it')
  // an old copy, or a slate that is no copy, never asks by this rule
  assert.equal(copiedCounts({ copiedAt: 0, openedAt, now: openedAt + 60_000, inputAt: openedAt + 4000 }), false)
  assert.equal(copiedCounts({ copiedAt, openedAt: copiedAt + COPIED_FRESH_MS + 5, now: copiedAt + COPIED_FRESH_MS + 60_000 }), false)
})

test('the copy rule respects the card\'s limits: once per slate, a session\'s first showing, never over another card or the conversation, phones too', () => {
  const base = { guest: true, own: true, notes: 3, openNotes: 3, copied: true }
  assert.equal(nudgeReason(base), 'copy')
  assert.equal(nudgeReason({ ...base, phone: true }), 'copy')
  for (const off of [{ guest: false }, { own: false }, { covered: true }, { busy: true }, { seen: true }, { session: 'second' }, { session: null }]) {
    assert.equal(nudgeReason({ ...base, ...off }), null, JSON.stringify(off))
  }
  // a Keep, a share or leaving still say their own words
  assert.equal(nudgeReason({ ...base, kept: true }), 'kept')
  assert.equal(nudgeReason({ ...base, shared: true }), 'share')
  assert.equal(nudgeReason({ ...base, edited: true }), 'copy', 'the copy is the moment it became theirs')
  assert.equal(nudgeMoment('copy'), SAVE_AFTER_COPY_MOMENT)
  assert.equal(SAVE_AFTER_COPY_MOMENT, 'save-after-copy')
  const words = saveCardWords({ reason: 'copy', name: 'Team retro' })
  assert.deepEqual(words, { title: 'Keep \u201cTeam retro\u201d', body: 'This copy is yours, but only in this browser. Save it to open it on your phone and invite your team.' })
  assert.doesNotMatch(words.body, /\bAI\b|\$|\bPro\b|price|month|unlimited/i)
})

test('the page: the viewer card marks the copy it made; the save card times it, hears pans and clicks, and never stacks with the viewer card', () => {
  const card = read('web/app/imports/ui/components/ViewerCopyCard.jsx')
  // marked before the copy opens, so the save card on it knows it is fresh
  assert.match(card, /localStorage\.setItem\(viewerCopiedKey\(copied\), String\(Date\.now\(\)\)\)[\s\S]*?navigate\(`\/canvas\/\$\{copied\}`\)/)
  const nudge = read('web/app/imports/ui/components/GuestSaveNudge.jsx')
  assert.match(nudge, /const copiedAtOf = \(shareId\) => Number\(read\(viewerCopiedKey\(shareId\)\)\) \|\| 0/)
  // asked again once the copy settles and once COPIED_ASK_MS has gone by (nothing else re-renders the card by then)
  assert.match(nudge, /\.\.\.\(freshCopy\(\{ copiedAt: copiedAtOf\(shareId\), openedAt: opened\.current\.at \}\) \? \[EDIT_SETTLE_MS, COPIED_ASK_MS\] : \[\]\),/)
  assert.match(nudge, /copyTimers\.current = askAfter\.map\(\(ms\) => setTimeout\(\(\) => tick\(n => n \+ 1\), ms \+ 50\)\)/)
  assert.match(nudge, /copyTimers\.current\.forEach\(clearTimeout\)\n\s*window\.removeEventListener\('wheel', wheel, \{ capture: true \}\)/)
  // a press (click, a drag's pan) or a wheel (a trackpad's pan or zoom) on the slate open now
  assert.match(nudge, /const down = \(\) => \{ hands\.current\.pressed = true; inputNow\.current = \{ shareId: opened\.current\.shareId, at: Date\.now\(\) \} \}/)
  assert.match(nudge, /window\.addEventListener\('wheel', wheel, \{ capture: true, passive: true \}\)/)
  assert.match(nudge, /const copied = loaded && guest && thisSlate && copiedCounts\(\{\n\s*copiedAt: copiedAtOf\(shareId\), openedAt: opened\.current\.at, now, inputAt: inputNow\.current\.shareId === shareId \? inputNow\.current\.at : 0,\n\s*\}\)/)
  // one sign-up card at a time: never beside the viewer card
  assert.match(nudge, /const viewerCardUp = \(\) => Boolean\(document\.querySelector\('\[data-viewer-copy-card\]'\)\)/)
  assert.match(nudge, /registration\?\.registrationOpen === true \|\| viewerCardUp\(\)/)
})

// ---- coming back to a slate made on an earlier visit (guest-to-signup, 2026-12-16) ----------------------------------
// PROD, 7 days to 2026-12-16: 8 guests came back on a later day to slates they had made, and none was asked to save that day.
test('the return rule: a guest back on a slate made on an earlier visit is asked once a day, a few seconds in', () => {
  const opened = 1_000_000_000_000
  const made = opened - RETURN_GAP_MS
  assert.equal(RETURN_GAP_MS, 30 * 60 * 1000)
  assert.equal(RETURN_ASK_MS, 8000)
  assert.equal(returnAskedKey('abc'), RETURN_ASKED_PREFIX + 'abc')
  // when a stored slate was made: ms or a Date; nothing else counts
  assert.equal(madeAt(made), made)
  assert.equal(madeAt(new Date(made)), made)
  for (const bad of [undefined, null, 0, -5, 'x', NaN]) assert.equal(madeAt(bad), 0, String(bad))
  // made on an earlier visit: RETURN_GAP_MS or more before this open; a slate made in this visit (or a new one) is not
  assert.equal(madeEarlier({ createdAt: made, openedAt: opened }), true)
  assert.equal(madeEarlier({ createdAt: made + 1, openedAt: opened }), false)
  assert.equal(madeEarlier({ createdAt: 0, openedAt: opened }), false)
  const base = { createdAt: made, openedAt: opened, notes: 3, today: '2026-12-16' }
  // not while it settles, nor before RETURN_ASK_MS with no input; at RETURN_ASK_MS it asks
  assert.equal(returnCounts({ ...base, now: opened + EDIT_SETTLE_MS - 1 }), false)
  assert.equal(returnCounts({ ...base, now: opened + RETURN_ASK_MS - 1 }), false)
  assert.equal(returnCounts({ ...base, now: opened + RETURN_ASK_MS }), true)
  // or once the guest pauses after their first pan, zoom or click (after it settled)
  const input = opened + EDIT_SETTLE_MS + 100
  assert.equal(returnCounts({ ...base, inputAt: input, now: input + EDIT_PAUSE_MS - 1 }), false)
  assert.equal(returnCounts({ ...base, inputAt: input, now: input + EDIT_PAUSE_MS }), true)
  // never on an empty slate, never twice the same day, again on a later day
  assert.equal(returnCounts({ ...base, notes: 0, now: opened + RETURN_ASK_MS }), false)
  assert.equal(returnCounts({ ...base, askedDay: '2026-12-16', now: opened + RETURN_ASK_MS }), false)
  assert.equal(returnCounts({ ...base, askedDay: '2026-12-15', now: opened + RETURN_ASK_MS }), true)
  // a slate made in this visit never counts, however long it stays open
  assert.equal(returnCounts({ ...base, createdAt: opened - 60_000, now: opened + 60 * 60 * 1000 }), false)
})

test('nudgeReason return: the visit\'s first showing, even on a slate the card showed on before, phones too', () => {
  const back = { guest: true, own: true, returned: true }
  assert.equal(nudgeReason(back), 'return')
  // where it showed on an earlier visit (seen), it still asks on coming back
  assert.equal(nudgeReason({ ...back, seen: true }), 'return')
  assert.equal(nudgeReason({ ...back, phone: true }), 'return')
  // the visit's first showing only, never a member's, a slate of someone else's, covered or under the guest's hand
  assert.equal(nudgeReason({ ...back, session: 'second' }), null)
  assert.equal(nudgeReason({ ...back, session: null }), null)
  assert.equal(nudgeReason({ ...back, guest: false }), null)
  assert.equal(nudgeReason({ ...back, own: false }), null)
  assert.equal(nudgeReason({ ...back, covered: true }), null)
  assert.equal(nudgeReason({ ...back, busy: true }), null)
  // the stronger moments keep their own names
  assert.equal(nudgeReason({ ...back, kept: true }), 'kept')
  assert.equal(nudgeReason({ ...back, shared: true }), 'share')
  // counted as its own moment
  assert.equal(nudgeMoment('return'), SAVE_ON_RETURN_MOMENT)
  assert.equal(SAVE_ON_RETURN_MOMENT, 'save-on-return')
})

test('the return card says welcome back and the truth: the slate lives in this browser only', () => {
  const words = saveCardWords({ reason: 'return', name: 'Hiring plan' })
  assert.equal(words.title, 'Keep “Hiring plan”')
  assert.equal(words.body, 'Welcome back. This slate still lives in this browser only. Save it to open it on your phone and invite your team.')
  assert.match(saveCardWords({ reason: 'return', phone: true }).body, /on your laptop/)
  assert.doesNotMatch(words.body, /\bAI\b|\$|price/i)
})

test('the page asks on coming back: the stored slate\'s creation time reaches the card, which marks the day it asked', () => {
  const canvas = read('web/app/imports/ui/pages/Canvas.jsx')
  // the engine slate keeps when the stored slate was made (0 for a new one) and the page's slate carries it
  assert.match(canvas, /slate\.current\.createdAt = isNew \? 0 : madeAt\(sBase\.created\)/)
  assert.match(canvas, /if \(slate\.current\.createdAt\) exportSlate\.createdAt = slate\.current\.createdAt/)
  const nudge = read('web/app/imports/ui/components/GuestSaveNudge.jsx')
  // the rule is asked with the slate's creation time, its notes and the day it last asked, and asked again on its timers
  assert.match(nudge, /const returned = loaded && guest && thisSlate && returnCounts\(\{\s*createdAt: slate\.createdAt, openedAt: opened\.current\.at, visitAt: visitAt\(\), now, notes, today: today\(\), askedDay: read\(returnAskedKey\(shareId\)\)/)
  assert.match(nudge, /madeEarlier\(\{ createdAt: slate\.createdAt, openedAt: opened\.current\.at, visitAt: visitAt\(\) \}\) \? \[EDIT_SETTLE_MS, RETURN_ASK_MS\]/)
  // the visit is kept for the tab's session from the page loading, and refreshed as the page goes (a reload stays in it)
  assert.match(nudge, /const \{ at, keep \} = visitStart\(session\.read\(RETURN_VISIT_KEY\)\)\n\s*session\.write\(RETURN_VISIT_KEY, keep\)/)
  assert.match(nudge, /\nvisitAt\(\)\nif \(typeof window !== 'undefined'\) window\.addEventListener\('pagehide', visitAt\)/)
  assert.match(nudge, /\n    returned,\n  \} : null/)
  assert.match(nudge, /if \(reason === 'return'\) write\(returnAskedKey\(shareId\), today\(\)\)/)
})

// Review (2026-12-16): "Welcome back" only to a guest who left. A slate made earlier in this visit, reopened after a reload
// (a new app version reloads open pages) 30 minutes on, is not coming back.
test('the return rule counts from the visit\'s start: a reload is the same visit, a browser reopened later is a new one', () => {
  const start = 1_000_000_000_000
  assert.equal(RETURN_VISIT_KEY, 'slatebox:guest-save-return:visit')
  // a new visit starts now
  assert.deepEqual(visitStart(null, start), { at: start, keep: `${start}:${start}` })
  assert.deepEqual(visitStart('junk', start), { at: start, keep: `${start}:${start}` })
  // seen a minute ago (a reload, or another slate in the same tab): the same visit, however long it has run
  const later = start + 2 * RETURN_GAP_MS
  assert.deepEqual(visitStart(`${start}:${later - 60_000}`, later), { at: start, keep: `${start}:${later}` })
  // unseen RETURN_GAP_MS or more (a restored tab, a browser reopened next day): a new visit
  assert.deepEqual(visitStart(`${start}:${later - RETURN_GAP_MS}`, later), { at: later, keep: `${later}:${later}` })
  // a clock that went back never makes a visit older than now
  assert.equal(visitStart(`${start}:${start + 5000}`, start).at, start)
  // made 40 minutes before it opened but in this visit: not coming back; made before the visit started: coming back
  const opened = start + 60 * 60 * 1000
  const made = opened - 40 * 60 * 1000
  assert.equal(madeEarlier({ createdAt: made, openedAt: opened, visitAt: start }), false)
  assert.equal(madeEarlier({ createdAt: made, openedAt: opened, visitAt: made + RETURN_GAP_MS }), true)
  const base = { createdAt: made, openedAt: opened, notes: 3, today: '2026-12-16', now: opened + RETURN_ASK_MS }
  assert.equal(returnCounts({ ...base, visitAt: start }), false)
  assert.equal(returnCounts({ ...base, visitAt: opened }), true)
})

// save-card-converts (2026-12-16): PROD, 7 days: one Continue with Google pressed from the card (after a Keep), no account
// came of it, and nothing said where it stopped. Each way to save from the card now says how it ended (growth.mjs
// save-card-method): a Google window closed or failed, a passkey's email given then its prompt closed or failed, the Save
// your work dialog closed still a guest, or the account saved (done, said by the saved account).
test('save card: how each way to save from it ended is counted (emailed, closed, failed, done)', () => {
  // a Google sign-in that ended without an account: closed (the window closed: Meteor's LoginCancelledError) or failed
  assert.equal(googleEnd({ errorType: 'Accounts.LoginCancelledError', message: 'No matching login attempt found' }), 'closed')
  assert.equal(googleEnd({ message: 'No matching login attempt found' }), 'closed')
  assert.equal(googleEnd({ error: 403, reason: 'Single sign-on is required for this address.' }), 'failed')
  assert.equal(googleEnd({ message: 'Popup blocked' }), 'failed')
  // Meteor's own words for a blocked popup (OAuth.showPopup throws them; startSocialSignIn hands them to onError)
  assert.equal(googleEnd(new Error('The login popup was blocked by the browser')), 'failed')
  assert.equal(googleEnd(undefined), 'failed')
  // the device's passkey prompt: dismissed or timed out is closed; anything else (an address with an account) failed
  assert.equal(passkeyEnd({ name: 'NotAllowedError' }), 'closed')
  assert.equal(passkeyEnd({ name: 'AbortError' }), 'closed')
  assert.equal(passkeyEnd({ code: 'ERROR_CEREMONY_ABORTED' }), 'closed')
  assert.equal(passkeyEnd({ error: 'exists', reason: 'There is already an account for that address.' }), 'failed')
  assert.equal(passkeyEnd({ name: 'InvalidStateError' }), 'failed')
  // More ways kept for the tab until the dialog closes; stale after SAVE_PENDING_MS
  assert.equal(SAVE_MORE_KEY, 'slatebox:guest-save-nudge:more')
  const at = 7_000_000
  assert.deepEqual(readMoreSave(moreSave(at, 'phone'), at + 1), { screen: 'phone' })
  assert.deepEqual(readMoreSave(moreSave(at), at), { screen: 'wide' })
  assert.equal(readMoreSave(moreSave(at), at + SAVE_PENDING_MS + 1), null)
  assert.equal(readMoreSave(moreSave(at), at - 1), null)
  for (const junk of [null, '', '{', '{"screen":"phone"}']) assert.equal(readMoreSave(junk, at), null, String(junk))

  const nudge = read('web/app/imports/ui/components/GuestSaveNudge.jsx')
  // Google: the window closed or failed is counted with its end
  assert.match(nudge, /onError: \(err\) => \{\n\s*session\.remove\(SAVE_PENDING_KEY\)\n\s*reportSaveMethod\(saveCardMethodKind\('google', googleEnd\(err\), card\.screen\)\)/)
  // a passkey: the email given (the prompt asked for) before the device's prompt, then its end when it did not save
  assert.match(nudge, /setWaitingKey\(true\)\n\s*reportSaveMethod\(saveCardMethodKind\('passkey', 'emailed', card\.screen\)\)\n\s*if \(moment\) session\.write\(SAVE_PENDING_KEY, pendingSave\(moment, 'passkey', Date\.now\(\), card\.screen\)\)/)
  assert.match(nudge, /\} catch \(err\) \{\n\s*session\.remove\(SAVE_PENDING_KEY\)\n\s*reportSaveMethod\(saveCardMethodKind\('passkey', passkeyEnd\(err\), card\.screen\)\)/)
  // a one-click save that ended: converted and done, by the saved account
  assert.match(nudge, /if \(pending\) \{\n\s*reportSaveConverted\(pending\.moment, pending\.offer\)\n\s*reportSaveMethod\(saveCardMethodKind\(pending\.offer, 'done', pending\.screen\)\)/)
  // More ways: kept as the dialog opens, then done (a member by then) or closed (still a guest) once it closes
  assert.match(nudge, /const moreWays = \(\) => \{ clicked\('sign-up'\); outcome\('more'\); session\.write\(SAVE_MORE_KEY, moreSave\(Date\.now\(\), card\.screen\)\); done\(\); saveYourWork\(\) \}/)
  assert.match(nudge, /if \(dialogOpen\) return\n\s*const more = readMoreSave\(session\.read\(SAVE_MORE_KEY\), Date\.now\(\)\)\n\s*if \(!more \|\| !user\?\.id\) return\n[\s\S]*?if \(!user\.member && !user\.guest\) return\n\s*session\.remove\(SAVE_MORE_KEY\)\n\s*reportSaveMethod\(saveCardMethodKind\('more', user\.member \? 'done' : 'closed', more\.screen\)\)/)
})

test('a guest who comments in Ask Slatebox is asked for an account first, their words back in the box; a member gets the card', async () => {
  const { guestIntentRefusal } = await import('../web/app/imports/api/common/chat-intents/index.mjs')
  const { FACILITATION_ROWS } = await import('../web/app/imports/api/common/chat-intents/facilitation.mjs')
  const { matchFacilitationIntent } = await import('../web/app/imports/api/common/chat-intents/facilitation-match.mjs')
  const found = matchFacilitationIntent('comment on "Plan": looks good')
  assert.equal(found.intent, 'comments.add')
  assert.match(guestIntentRefusal(found, true, FACILITATION_ROWS).reason, /needs a free account/)
  assert.equal(guestIntentRefusal(found, false, FACILITATION_ROWS), null)
  assert.equal(guestIntentRefusal(matchFacilitationIntent('show comments'), true, FACILITATION_ROWS), null)
  const native = readFileSync(new URL('../web/app/imports/ui/components/NativeCanvasConversation.jsx', import.meta.url), 'utf8')
  assert.match(native, /if\(guestComment\) \{\n\s+forget\(id\);setText\(shown\)\n\s+setRefusal\(\{\.\.\.guestComment,message,shown,quiet\}\)/) // Restated (chat that flows, 2026-12-26)
})
