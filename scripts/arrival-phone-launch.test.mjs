// The phone launch slate (arrival-friction-2, LAUNCH-CRITICAL). The PH phone walk on PROD (2026-12-05, 390x844 WebKit,
// hn-journey/phone/out/): the "Welcome, Product Hunt" line never showed (Ask Slatebox stayed closed; opened, its history
// was about 10px under the starters), tap targets were 30px, the visitor's own slate reopened in view mode, and the
// sign-up notices stacked (the last is arrival-signup-stays.test.mjs).
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { phoneCanvasMode, phoneOpensWelcome, phoneStartsEditing, readPhoneEditing, writePhoneEditing } from '../web/app/imports/ui/common/phoneView.mjs'

const app = (path) => readFileSync(new URL('../web/app/' + path, import.meta.url), 'utf8')
const memory = () => {
  const data = new Map()
  return { getItem: (k) => (data.has(k) ? data.get(k) : null), setItem: (k, v) => data.set(k, String(v)) }
}

test('a launch-day welcome opens Ask Slatebox on a phone, on its first arrival only', () => {
  assert.equal(phoneOpensWelcome({ options: { firstRun: { welcome: 'producthunt' } } }), true)
  assert.equal(phoneOpensWelcome({ options: { firstRun: { welcome: 'hn' } }, creative: { revision: 0 }, nativeConversationRevision: 0 }), true)
  assert.equal(phoneOpensWelcome({ options: { firstRun: { welcome: 'hn' } }, creative: { revision: 3 } }), false, 'changed since')
  assert.equal(phoneOpensWelcome({ options: { firstRun: { welcome: 'hn' } }, nativeConversationRevision: 2 }), false, 'talked since')
  assert.equal(phoneOpensWelcome({ options: { firstRun: {} } }), false)
  assert.equal(phoneOpensWelcome(null), false)
  const canvas = app('imports/ui/pages/Canvas.jsx')
  assert.match(canvas, /const phoneOpensConversation = Boolean\(sBase\.options\?\.startTalk\?\.state === 'talk' \|\| \(sBase\.options\?\.creationBrief && !agentMade\) \|\| phoneOpensWelcome\(sBase\)\)/)
})

test('under the canvas the conversation keeps room for its first turns; the message box scrolls instead', () => {
  const panel = app('imports/ui/components/ConversationPanel.jsx')
  // Restated (chat that flows, 2026-12-26): nothing but the box stands under the talk now, so the room it keeps is TALK_MIN on
  // every width, and the panel's own height under the canvas is taken whole.
  assert.match(panel, /const TALK_MIN = /)
  assert.match(panel, /flex:'1 1 0',minHeight:TALK_MIN,/)
  assert.match(panel, /data-conversation-history=\{anchor\} sx=\{\{flex:'1 1 0',minHeight:0,overflowY:'auto'/, 'the history grows from 0, so a long preview never pushes the message box out')
  assert.match(panel, /data-conversation-composer="" sx=\{\{flex:'0 1 auto',minHeight:0,overflowY:'auto'/)
})

test('your own slate opens editing on a phone, until you tap Done on it; someone else\'s still opens in view mode', () => {
  const store = memory()
  assert.equal(phoneStartsEditing({ storage: store, shareId: 's1', owner: true }), true)
  assert.equal(phoneStartsEditing({ storage: store, shareId: 's1', owner: false }), false)
  writePhoneEditing(store, 's1', false) // Done
  assert.equal(phoneStartsEditing({ storage: store, shareId: 's1', owner: true }), false)
  writePhoneEditing(store, 's1', true) // Edit
  assert.equal(readPhoneEditing(store, 's1'), true)
  assert.equal(phoneStartsEditing({ storage: store, shareId: 's1', owner: true }), true)
  // blocked storage: the owner still edits
  const blocked = { getItem: () => { throw new Error('blocked') }, setItem: () => { throw new Error('blocked') } }
  assert.equal(phoneStartsEditing({ storage: blocked, shareId: 's2', owner: true }), true)
  // editing: no view-mode banner and no Edit button over the slate
  assert.deepEqual(phoneCanvasMode({ phone: true, editing: true, readOnly: false }), { locked: false, offerEdit: false, offerDone: true })
  const canvas = app('imports/ui/pages/Canvas.jsx')
  assert.match(canvas, /if \(onPhoneRef\.current && slateBase\?\.userId && slateBase\.userId === Meteor\.userId\(\) &&\n\s*phoneStartsEditing\(\{ storage: sessionStore\(\), shareId: id, owner: true \}\)\) \{ setPhoneEditing\(true\); phoneViewRef\.current = false \}/)
})

test('every button and icon button on a phone is at least 44px each way', async () => {
  const theme = app('imports/ui/common/muiThemes.js')
  assert.match(theme, /export const PHONE_TAP = '@media \(pointer: coarse\) and \(max-width:599\.95px\)'/)
  assert.match(theme, /export const PHONE_TAP_MIN = 44/)
  assert.match(theme, /MuiButton: \{ styleOverrides: \{ root: \{ borderRadius: 24, \[PHONE_TAP\]: \{ minHeight: PHONE_TAP_MIN \} \}/)
  assert.match(theme, /MuiIconButton: \{ styleOverrides: \{ root: \{ \[PHONE_TAP\]: \{ minWidth: PHONE_TAP_MIN, minHeight: PHONE_TAP_MIN \} \} \} \}/)
  // the canvas header sets its own 36px floor: on a phone it is 44 too (the local walk measured Present and Invite at 36)
  assert.match(app('imports/ui/common/main.css'), /@media \(pointer:coarse\) and \(max-width:599\.95px\)\{\.sb-board-toolbar \.MuiButton-root,\.sb-board-toolbar \.MuiIconButton-root,\.sb-board-toolbar \.MuiButtonBase-root\{min-height:44px\}\.sb-board-toolbar \.MuiIconButton-root\{min-width:44px\}\}/)
})
