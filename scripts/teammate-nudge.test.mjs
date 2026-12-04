// "Bring a teammate" (growth tick 28): the calm card that offers a slate's edit link once the person has made
// something on their own private slate, and Send through the device's share sheet in it and in the Share dialog.
// imports/api/common/teammate-nudge.mjs, imports/api/client/send-link.mjs, TeammateNudge.jsx, SlateSharing.jsx.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import {
  TEAMMATE_ADDED, TEAMMATE_COPY, TEAMMATE_MIN_MS, TEAMMATE_QUIET_DAYS, TEAMMATE_SEEN_KEY, editLinkUrl, quietOver, teammateDue,
} from '../web/app/imports/api/common/teammate-nudge.mjs'
import { SEND_LABEL, canSendLink, sendLink } from '../web/app/imports/api/client/send-link.mjs'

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
  // marked as it shows (once in TEAMMATE_QUIET_DAYS per browser)
  assert.match(card, /if \(!due\) return\n\s*write\(TEAMMATE_SEEN_KEY, today\(\)\)\n\s*setShown\(true\)/)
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
