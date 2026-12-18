// Priority messages (PROD v2.59.0: a priority system message never opened its dialog, because MessageListener read
// the messages through an async tracker, which only ever gave back a promise). A system message with priority 10+ and
// a title opens a dialog once for its person; closing it marks it read; it stays out of the first load.
//   - which messages, what the dialog says, what an administrator may send: priority-messages.mjs
//   - the dialog's balance by its source (even padding, the X inline on the title's line, actions on one left edge);
//     the dialogs themselves, rendered in jsdom: priority-messages-render.test.mjs
//   - the Meteor side (a synchronous tracker, the read write, the admin method), by its source
// The browser proof (an admin sends, a member sees it once, not again after a reload): priority-messages.spec.mjs.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import {
  DIALOG_FRESH_MS, PRIORITY_DIALOG, TEXT_MAX, TITLE_MAX,
  nextPriorityMessage, opensDialog, priorityDialog, priorityMessageOf, priorityQuery,
} from '../web/app/imports/api/common/priority-messages.mjs'
import { audienceLabel, audienceOf, peopleCount, sentRow } from '../web/app/imports/api/common/priority-messages-admin.mjs'

const read = (path) => readFileSync(new URL('../web/app/' + path, import.meta.url), 'utf8')
const NOW = Date.UTC(2026, 11, 17, 12)
const msg = (over = {}) => ({ _id: 'm1', userId: 'u1', type: 'system', read: false, priority: 10, title: 'Heads up', text: 'The server restarts at noon.', timestamp: NOW - 60000, ...over })

test('which messages open a dialog: unread, priority 10+, a title, raised within a week', () => {
  assert.equal(PRIORITY_DIALOG, 10)
  assert.deepEqual(priorityQuery('u1'), { userId: 'u1', type: 'system', read: false, priority: { $gte: 10 } })
  assert.equal(opensDialog(msg(), NOW), true)
  assert.equal(opensDialog(msg({ priority: 11 }), NOW), true)
  assert.equal(opensDialog(msg({ read: true }), NOW), false, 'read')
  assert.equal(opensDialog(msg({ priority: 9 }), NOW), false, 'a security update notice (9) stays in the bell')
  assert.equal(opensDialog(msg({ priority: 5 }), NOW), false, 'a mention (5) stays in the bell')
  // an admin alert (admin-alerts.mjs alertMessage) is priority 10 with no title: the bell only, never a dialog
  assert.equal(opensDialog(msg({ title: undefined, alertKey: 'k' }), NOW), false, 'an admin alert has no title')
  assert.equal(opensDialog(msg({ title: '   ' }), NOW), false, 'a blank title')
  assert.equal(opensDialog(msg({ timestamp: NOW - DIALOG_FRESH_MS - 1 }), NOW), false, 'older than a week stays in the bell')
  assert.equal(opensDialog(msg({ timestamp: NOW - DIALOG_FRESH_MS }), NOW), true)
  assert.equal(opensDialog(null, NOW), false)
})

test('the oldest first, one at a time, never one already closed in this page', () => {
  const a = msg({ _id: 'a', timestamp: NOW - 3000 })
  const b = msg({ _id: 'b', timestamp: NOW - 5000 })
  const c = msg({ _id: 'c', timestamp: NOW - 1000, priority: 5 })
  assert.equal(nextPriorityMessage([a, b, c], new Set(), NOW)._id, 'b')
  assert.equal(nextPriorityMessage([a, b, c], new Set(['b']), NOW)._id, 'a')
  assert.equal(nextPriorityMessage([a, b, c], new Set(['a', 'b']), NOW), null)
  assert.equal(nextPriorityMessage(undefined, new Set(), NOW), null, 'a promise or nothing is no messages')
  assert.equal(nextPriorityMessage(Promise.resolve([a]), new Set(), NOW), null)
})

test('what the dialog says: its title and words, and a page of the app to open (never an outside address)', () => {
  assert.deepEqual(priorityDialog(msg()), { title: 'Heads up', text: 'The server restarts at noon.', url: null })
  assert.equal(priorityDialog(msg({ action: { type: 'link', url: '/slates' } })).url, '/slates')
  assert.equal(priorityDialog(msg({ onOK: '/account' })).url, '/account', 'the older onOK field')
  for (const url of ['https://evil.example', '//evil.example', 'javascript:alert(1)', '/\\evil.example', '/a b']) {
    assert.equal(priorityDialog(msg({ action: { type: 'link', url } })).url, null, url)
  }
  assert.equal(priorityDialog(msg({ title: 'x'.repeat(500) })).title.length, TITLE_MAX)
  assert.equal(priorityDialog(msg({ text: 'y'.repeat(5000) })).text.length, TEXT_MAX)
})

test('an administrator\'s message: a title and words are needed, the link is a page of the app, clipped', () => {
  const doc = priorityMessageOf({ title: '  Maintenance ', text: ' Back at 1 pm. ', url: '/status' }, 'u2', NOW, { by: 'admin' })
  assert.deepEqual(doc, {
    timestamp: NOW, userId: 'u2', title: 'Maintenance', text: 'Back at 1 pm.', read: false, priority: 10, type: 'system',
    action: { type: 'link', url: '/status' }, sentBy: 'admin',
  })
  assert.equal(opensDialog(doc, NOW), true, 'what an administrator sends opens a dialog')
  assert.equal('action' in priorityMessageOf({ title: 't', text: 'w', url: '' }, 'u2', NOW), false)
  assert.throws(() => priorityMessageOf({ title: ' ', text: 'w' }, 'u2', NOW), /needs a title/)
  assert.throws(() => priorityMessageOf({ title: 't', text: '' }, 'u2', NOW), /needs words/)
  assert.throws(() => priorityMessageOf({ title: 't', text: 'w', url: 'https://evil.example' }, 'u2', NOW), /page of this app/)
  assert.equal(priorityMessageOf({ title: 't'.repeat(300), text: 'w'.repeat(3000) }, 'u2', NOW).title.length, TITLE_MAX)
})

test('the dialog is balanced: even padding, the X inline on the title line, actions on one left edge, the main one first', () => {
  const src = read('imports/ui/components/PriorityMessageDialog.jsx')
  // one padding on every side of the card, and nothing in it adds its own (no DialogTitle/DialogContent/DialogActions)
  // (the card's padding lives in CARD_SX, shared with Admin › Messages' preview, so the preview is the dialog)
  assert.match(src, /export const CARD_SX = Object\.freeze\(\{ p: `\$\{PAD\}px`/)
  assert.match(src, /'data-sb-card': 'priority-message', sx: \{ \.\.\.CARD_SX, m: 2 \}/)
  assert.match(src, /<PriorityMessageCard message=\{message\} onClose=\{onClose\} \/>/)
  assert.doesNotMatch(src, /DialogTitle|DialogContent|DialogActions/)
  // the X sits on the title's row, centered on its line, its glyph as far in as the words
  assert.match(src, /data-sb-card-head="" sx=\{\{ display: 'flex', alignItems: 'flex-start'/)
  assert.match(src, /flexShrink: 0, width: CLOSE, height: CLOSE, p: `\$\{HANG\}px`, mt: `\$\{-\(CLOSE - LINE\) \/ 2\}px`, mb: `\$\{-\(CLOSE - LINE\) \/ 2\}px`, mr: `\$\{-HANG\}px`/)
  assert.match(src, /flex: '1 1 auto', minWidth: 0/, 'a long title wraps beside the X, the X never wraps under it')
  assert.match(src, /data-sb-card-actions="" sx=\{\{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1/)
  assert.doesNotMatch(src, /justifyContent: 'flex-end'/, 'actions start on the words\' left edge')
})

test('MessageListener: a synchronous tracker (an async one gave back a promise, so no dialog ever showed), read on close', () => {
  const src = read('imports/ui/components/MessageListener.jsx')
  assert.doesNotMatch(src, /useTracker\(async/, 'an async tracker returns a promise, never the messages')
  assert.doesNotMatch(src, /fetchAsync/)
  assert.match(src, /return userId \? Messages\.find\(priorityQuery\(userId, CONSTANTS\.messageTypes\.system\)\)\.fetch\(\) : \[\]/)
  assert.match(src, /Messages\.updateAsync\(\{ _id \}, \{ \$set: \{ read: true \} \}\)/)
  assert.match(src, /<PriorityMessages messages=\{unread\} markRead=\{markRead\} navigate=\{navigate\} \/>/)
  // the dialog and MUI stay out of the first load: only the listener is eager
  assert.doesNotMatch(src, /@mui|common\/confirm|import PriorityMessageDialog/)
  const list = read('imports/ui/components/PriorityMessages.jsx')
  assert.match(list, /const PriorityMessageDialog = lazy\(\(\) => import\('\.\/PriorityMessageDialog\.jsx'\)\)/)
  assert.doesNotMatch(list, /@mui|meteor\//)
  // a person may mark their own message read (and only that field)
  assert.match(read('server/permissions.js'), /update\(userId, doc, fieldNames\) \{\s+return signedIn\(userId\) && doc\.userId === userId && onlyFields\(fieldNames, \['read'\]\)/)
})

test('messages.sendPriority: a server administrator only, one person by id or email, checked, audited, rate limited', () => {
  const src = read('server/methods/messages.js')
  assert.match(read('imports/api/common/constants.js'), /sendPriority: 'messages\.sendPriority'/)
  assert.match(src, /method\[CONSTANTS\.methods\.messages\.sendPriority\] = async function sendPriority\(opts\) \{\s+check\(opts, Match\.ObjectIncluding\(\{ to: String, title: String, text: String, url: Match\.Maybe\(String\) \}\)\)\s+await requireAdmin\(this\.userId\)/)
  assert.match(src, /const requireAdmin = async \(userId\) => \{\s+if \(!userId \|\| !\(await isInstanceAdmin\(userId\)\)\) throw new Meteor\.Error\(403/)
  assert.match(src, /await Accounts\.findUserByEmail\(audience\.id, \{ fields: \{ _id: 1 \} \}\)/)
  assert.match(src, /template = priorityMessageOf\(input, null, Date\.now\(\)/)
  assert.match(src, /await Audit\.insertAsync\(\{\s+type: 'priority-message',\s+userId: adminId,/)
  assert.match(src, /DDPRateLimiter\.addRule\(\{ type: 'method', name: CONSTANTS\.methods\.messages\.sendPriority/)
  assert.match(src, /DDPRateLimiter\.addRule\(\{ type: 'method', name: CONSTANTS\.methods\.messages\.priority\.send\b.*\}, 10, 60000\)/)
  assert.match(src, /DDPRateLimiter\.addRule\(\{ type: 'method', name: CONSTANTS\.methods\.messages\.priority\.sent\b/)
})

test('Admin › Messages: who gets it (everyone, a team by id, one person by id or email), checked', () => {
  assert.deepEqual(audienceOf({ kind: 'everyone', id: 'ignored' }), { kind: 'everyone' })
  assert.deepEqual(audienceOf({ kind: 'team', id: ' org1 ' }), { kind: 'team', id: 'org1' })
  assert.deepEqual(audienceOf({ kind: 'person', id: 'ada@example.com' }), { kind: 'person', id: 'ada@example.com' })
  assert.throws(() => audienceOf({ kind: 'all' }), /everyone, a team, or one person/)
  assert.throws(() => audienceOf(null), /everyone, a team, or one person/)
  assert.throws(() => audienceOf({ kind: 'team', id: ' ' }), /team id/)
  assert.throws(() => audienceOf({ kind: 'person' }), /account id or email/)
  assert.throws(() => audienceOf({ kind: 'person', id: 'a b' }), /not an account id/)
  assert.throws(() => audienceOf({ kind: 'team', id: 'x'.repeat(201) }), /not a team id/)
  assert.equal(audienceLabel({ kind: 'everyone' }), 'Everyone')
  assert.equal(audienceLabel({ kind: 'team', id: 'org1' }, 'Acme'), 'Team Acme')
  assert.equal(audienceLabel({ kind: 'team', id: 'org1' }), 'Team org1')
  assert.equal(audienceLabel({ kind: 'person', id: 'u1' }, 'ada@example.com'), 'ada@example.com')
  assert.equal(peopleCount(1), '1 person')
  assert.equal(peopleCount(1234), '1,234 people')
  assert.equal(peopleCount(0), '0 people')
})

test('Admin › Messages: a sent row (from its audit row and its read count), read never above the recipients', () => {
  const audit = { _id: 'a1', type: 'priority-message', sendId: 's1', label: 'Team Acme', recipients: 3, title: 'Heads up', created: NOW }
  assert.deepEqual(sentRow(audit, { read: 2 }), { id: 's1', title: 'Heads up', audience: 'Team Acme', sentAt: NOW, recipients: 3, read: 2, stopped: false })
  assert.equal(sentRow(audit, { read: 9 }).read, 3)
  // a send that stopped partway (a database error after some pages were written) says so
  assert.equal(sentRow({ ...audit, stopped: true }).stopped, true)
  // a send from before Admin › Messages (v2.60.0: one person, no sendId, no label, no count)
  assert.deepEqual(sentRow({ _id: 'a0', messageId: 'm0', to: 'u9', title: 'Old', created: NOW }, { read: 1 }),
    { id: 'm0', title: 'Old', audience: 'u9', sentAt: NOW, recipients: 1, read: 1, stopped: false })
})

test('Admin › Messages: a lazy admin page, its preview the members\' own card, a confirm step before it sends', () => {
  const routes = read('imports/ui/SBRoutes.jsx')
  assert.match(routes, /const AdminMessages = lazy\(\(\) => import\('\.\/pages\/admin\/Messages'\)\)/)
  assert.match(routes, /<Route path="\/admin\/messages" element=\{<PrivateRoute><AdminRoute><AdminMessages \/><\/AdminRoute><\/PrivateRoute>\} \/>/)
  assert.doesNotMatch(routes, /import AdminMessages|import MessagesView/)
  const view = read('imports/ui/pages/admin/MessagesView.jsx')
  assert.match(view, /import \{ CARD_SX, PriorityMessageCard \} from '\.\.\/\.\.\/components\/PriorityMessageDialog\.jsx'/)
  assert.match(view, /sx=\{\{ \.\.\.CARD_SX, width: '100%' \}\}>\s+<PriorityMessageCard message=\{preview\} preview \/>/)
  // nothing is sent until the confirm step's Send (confirm: true)
  assert.equal((view.match(/confirm: true/g) || []).length, 1)
  assert.match(view, /const send = async \(\) => \{[\s\S]*?call\(METHODS\.send, \{ \.\.\.input, confirm: true \}\)/)
})

test('the admin helpers stay out of priority-messages.mjs, which every page loads (MessageListener: the eager bundle)', async () => {
  const everyPage = await import('../web/app/imports/api/common/priority-messages.mjs')
  for (const name of ['AUDIENCES', 'AUDIENCE_ID_MAX', 'audienceOf', 'audienceLabel', 'peopleCount', 'sentRow']) assert.equal(everyPage[name], undefined, name)
})
