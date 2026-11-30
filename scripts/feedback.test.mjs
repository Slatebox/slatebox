// Send feedback, the shared rules (web/app/imports/api/common/feedback.mjs) and where it is reachable:
// what a person may send, which words in Ask Slatebox are feedback (and which drawings are not), the
// admin's weekly digest, Help and support's item, the dialog's choices, and Admin › Feedback.
// Run: node --test scripts/feedback.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import {
  FEEDBACK_WORDS, LIMITS, base64Bytes, bodyText, cleanTags, countLinks, discussionText, feedbackDraft, isFeedbackRequest, oneLine,
  proofMessage, validateFeedback, weeklyDigest,
} from '../web/app/imports/api/common/feedback.mjs'
import { nativeRequestKind } from '../web/app/imports/api/common/native-canvas-conversation.mjs'
import { feedbackItem, helpLinks } from '../web/app/imports/ui/common/supportLinks.mjs'
import { ADMIN_SECTIONS, adminLinksFor } from '../web/app/imports/api/common/server-admin.mjs'
import { FEEDBACK_PAGE, forDiscussions, itemLine, listQuery, statusTabs } from '../web/app/imports/ui/pages/admin/feedback-view.mjs'
import { AUDIT_ACTIONS, AUDIT_GROUPS } from '../web/app/server/audit/events.mjs'

const app = (path) => readFileSync(new URL('../web/app/' + path, import.meta.url), 'utf8')
const jpeg = (bytes) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(Math.max(0, bytes - 4))]).toString('base64')

test('a person sends words, a kind or none, an email only when given, and a JPEG of at most 1 MB', () => {
  const ok = validateFeedback({ text: '  Export to PDF please \u0007 ', kind: 'idea', page: 'canvas', browser: 'Chrome 131 on macOS' })
  assert.equal(ok.ok, true)
  assert.deepEqual(ok.value, { text: 'Export to PDF please', kind: 'idea', email: null, screenshot: null, page: 'canvas', browser: 'Chrome 131 on macOS' })
  assert.equal(validateFeedback({ text: 'x', kind: null }).value.kind, null)
  assert.equal(validateFeedback({ text: 'x', page: 'somewhere' }).value.page, 'other')
  assert.equal(validateFeedback({ text: 'x' }).value.browser, 'Unknown browser')
  assert.deepEqual(Object.keys(validateFeedback({ text: '   ' }).fields), ['text'])
  assert.deepEqual(Object.keys(validateFeedback({ text: 'x'.repeat(LIMITS.text + 1) }).fields), ['text'])
  assert.deepEqual(Object.keys(validateFeedback({ text: 'x', kind: 'praise' }).fields), ['kind'])
  assert.deepEqual(Object.keys(validateFeedback({ text: 'x', email: 'not an address' }).fields), ['email'])
  assert.equal(validateFeedback({ text: 'x', email: ' Ada@Example.test ' }).value.email, 'ada@example.test')
  assert.equal(validateFeedback({ text: 'x', screenshot: { type: 'image/jpeg', data: jpeg(2048) } }).ok, true)
  assert.deepEqual(Object.keys(validateFeedback({ text: 'x', screenshot: { type: 'image/png', data: jpeg(10) } }).fields), ['screenshot'])
  assert.deepEqual(Object.keys(validateFeedback({ text: 'x', screenshot: { type: 'image/jpeg', data: 'not base64!' } }).fields), ['screenshot'])
  assert.deepEqual(Object.keys(validateFeedback({ text: 'x', screenshot: { type: 'image/jpeg', data: jpeg(LIMITS.shotBytes + 1) } }).fields), ['screenshot'])
  assert.equal(base64Bytes(jpeg(1000)), 1000)
  assert.equal(validateFeedback(null).ok, false)
  assert.equal(validateFeedback([]).ok, false)
})

test('the contact form\'s text rules: one line, body text, and at most 5 links', () => {
  assert.equal(oneLine('a\r\nb c\td'), 'a b c d')
  assert.equal(bodyText('a\r\nb\u0000\u0007\tc'), 'a\nb\tc')
  assert.equal(countLinks('see https://a.test and www.b.test, not x.www.c'), 2)
  const links = Array.from({ length: 6 }, (_, i) => `https://spam${i}.test`).join(' ')
  assert.deepEqual(Object.keys(validateFeedback({ text: links }).fields), ['text'])
  assert.equal(validateFeedback({ text: links.split(' ').slice(0, 5).join(' ') }).ok, true)
})

test('Ask Slatebox: these words are feedback, and become a draft with their opener taken off', () => {
  const cases = [
    ['feedback: the arrows are hard to grab', { text: 'the arrows are hard to grab', kind: null }],
    ['Send feedback - love the new library', { text: 'love the new library', kind: null }],
    ['Feature request: dark mode for presentations', { text: 'dark mode for presentations', kind: 'idea' }],
    ['idea: let me pin a note', { text: 'let me pin a note', kind: 'idea' }],
    ['bug: undo skips a step', { text: 'undo skips a step', kind: 'problem' }],
    ['Report a bug: export fails on big slates', { text: 'export fails on big slates', kind: 'problem' }],
    ['report problem with sharing', { text: 'with sharing', kind: 'problem' }],
    ['I wish Slatebox could import Visio', { text: 'I wish Slatebox could import Visio', kind: 'idea' }],
    ['i wish it had a timer', { text: 'i wish it had a timer', kind: 'idea' }],
    ['It would be great if Slatebox spoke Spanish', { text: 'It would be great if Slatebox spoke Spanish', kind: 'idea' }],
  ]
  for (const [message, draft] of cases) {
    assert.equal(isFeedbackRequest(message), true, message)
    assert.deepEqual(feedbackDraft(message), draft, message)
    assert.equal(nativeRequestKind(message), 'feedback', message)
  }
})

test('drawings, questions and boards that mention bugs or ideas are not feedback', () => {
  for (const message of [
    'draw a flowchart of how a bug report moves through triage',
    'Add a retro',
    'make a launch plan',
    'brainstorm ideas for the offsite',
    'what is this slate about?',
    'map our feedback loop: survey -> analysis -> roadmap',
    'I wish list for the holidays',
    'add notes: bug, feature, question',
    'Bugs: A, B, C as a flowchart',
    '',
  ]) {
    assert.equal(isFeedbackRequest(message), false, message)
    assert.notEqual(nativeRequestKind(message || ' '), 'feedback', message)
  }
})

test('the weekly digest: this week against last, counts, top tags and the oldest still new', () => {
  const now = Date.parse('2026-11-30T12:00:00Z')
  const day = 86_400_000
  const row = (id, daysAgo, extra = {}) => ({ _id: id, text: `item ${id}`, kind: 'idea', status: 'new', source: 'cloud', tags: [], createdAt: new Date(now - daysAgo * day), ...extra })
  const rows = [
    row('a', 1, { tags: ['export', 'pdf'] }), row('b', 2, { kind: 'problem', status: 'planned', tags: ['export'] }), row('c', 3, { kind: null, source: 'selfhost' }),
    row('d', 8), row('e', 10, { status: 'done' }),
    // the oldest new one comes twice (it is also among the last two weeks): counted once
    row('f', 40), row('f', 40),
  ]
  const digest = weeklyDigest(rows, now)
  assert.equal(digest.thisWeek, 3)
  assert.equal(digest.lastWeek, 2)
  assert.equal(digest.change, 1)
  assert.deepEqual(digest.byKind, { idea: 1, problem: 1, question: 0, none: 1 })
  assert.deepEqual(digest.byStatus, { new: 2, planned: 1, done: 0, wont: 0 })
  assert.deepEqual(digest.bySource, { cloud: 2, selfhost: 1, local: 0 })
  assert.deepEqual(digest.topTags, [{ tag: 'export', count: 2 }, { tag: 'pdf', count: 1 }])
  assert.deepEqual(digest.oldestNew.map((item) => item.id), ['f', 'd', 'c', 'a'])
  assert.equal(weeklyDigest([], now).thisWeek, 0)
})

test('tags are short, lower case and at most 8; the proof message names the install, the time and the text', () => {
  assert.deepEqual(cleanTags(['Export', 'export', ' PDF ', '<b>x</b>', '', 'a'.repeat(50), '1', '2', '3', '4', '5', '6']), ['export', 'pdf', 'bxb', 'a'.repeat(32), '1', '2', '3', '4'])
  assert.equal(proofMessage('id', 5, 'ab'), 'feedback:id:5:ab')
})

test('Copy for GitHub Discussions carries the words and kind, never who sent it or their address', () => {
  const item = { kind: 'idea', text: 'Export to PDF', contact: { email: 'ada@example.test' }, userId: 'u1', install: { id: 'i' } }
  const { text, url } = forDiscussions(item)
  assert.equal(text, 'Idea from Slatebox feedback\n\nExport to PDF\n')
  assert.equal(discussionText({ text: 'x' }).startsWith('Feedback from'), true)
  assert.doesNotMatch(text, /ada@|u1/)
  assert.match(url, /^https:\/\/github\.com\/Slatebox\/slatebox\/discussions\/new\?category=ideas$/)
})

test('Help and support: Send feedback opens the dialog, first after the support chat, for anyone signed in (guests too)', () => {
  assert.deepEqual(feedbackItem({ host: 'app.slatebox.com' }), { id: 'feedback', label: 'Send feedback', detail: 'Ideas, problems and questions, to the Slatebox team' })
  assert.match(feedbackItem({ host: 'boards.example.test' }).detail, /Slatebox or your admin/)
  assert.ok(!helpLinks().some((link) => link.id === 'feedback'), 'not a link: it opens the dialog')
  const menu = app('imports/ui/components/HelpMenu.jsx')
  assert.match(menu, /const feedback = Meteor\.userId\(\) \? feedbackItem\(/)
  assert.match(menu, /\{feedback && <MenuItem onClick=\{\(\) => \{ done\(\); openFeedback\(\{ via: 'app' \}\) \}\}/)
  assert.ok(menu.indexOf('chat && <MenuItem') < menu.indexOf('{feedback && <MenuItem'), 'after the support chat')
  assert.ok(menu.indexOf('{feedback && <MenuItem') < menu.indexOf('href={whatsNewUrl('), 'before everything else')
  const main = app('imports/ui/Main.jsx')
  assert.equal((main.match(/<FeedbackDialog \/>/g) || []).length, 1, 'mounted once')
})

test('the dialog: one box, optional kinds, a picture only on a slate, contact only when ticked, and the right buttons', () => {
  const dialog = app('imports/ui/components/feedback/FeedbackDialog.jsx')
  assert.match(dialog, /setShotPossible\(Boolean\(isOnCanvas\) && canCapture\(\)\)/, 'the picture box only on a slate')
  assert.match(dialog, /const \[attach, setAttach\] = useState\(false\)/, 'off until ticked')
  assert.match(dialog, /\.\.\.\(attach && shot && \{ screenshot:/, 'the picture goes only when attached')
  assert.match(dialog, /\.\.\.\(contactOk && \{ contactOk: true/, 'contact only when ticked')
  assert.match(dialog, /\{cloud && <Button variant="contained"[^\n]*send\('slatebox'\)/, 'Cloud: one button')
  assert.match(dialog, /\{options && !cloud && central && <Button variant="outlined"[^\n]*send\('slatebox'\)/, 'self-host: Send to Slatebox while it is on')
  assert.match(dialog, /\{options && !cloud && <Button variant="outlined"[^\n]*send\('admin'\)/, 'self-host: Send to my admin, never chosen for them')
  assert.equal(FEEDBACK_WORDS.selfHostLine, 'This goes to the Slatebox team, not your admin.')
  assert.equal(FEEDBACK_WORDS.unreachable, "Couldn't reach Slatebox. Send it to your admin instead?")
  const capture = app('imports/ui/components/feedback/capture.mjs')
  assert.doesNotMatch(capture.replace(/^\/\/.*$/gm, ''), /getCloudLink/, 'a feedback picture is never a public cloud link')
  assert.match(app('imports/ui/pages/Canvas.jsx'), /useEffect\(\(\) => registerCapture\(/)
  for (const text of [dialog, app('imports/ui/components/feedback/FeedbackChatCard.jsx'), JSON.stringify(FEEDBACK_WORDS), JSON.stringify(FEEDBACK_PAGE)]) {
    assert.doesNotMatch(text, /\b(?:AI|pay|payment|price|billing|subscription|colour|behaviour)\b/, 'agent not AI, US spelling, and no payments')
  }
})

test('Ask Slatebox answers feedback with a card (Send, Edit, Dismiss) and makes no agent call', () => {
  const chat = app('imports/ui/components/NativeCanvasConversation.jsx')
  const feedbackTurn = chat.indexOf("if(nativeRequestKind(message)==='feedback')")
  assert.ok(feedbackTurn > 0)
  assert.ok(feedbackTurn < chat.indexOf('const local=lib?.libraryTurn(message)'), 'before the library turn')
  assert.ok(feedbackTurn < chat.indexOf("Meteor.callAsync(via+'.preview'"), 'before any agent call')
  assert.match(chat, /attach:\{type:'feedback',draft:feedbackDraft\(message\)\}/)
  const card = app('imports/ui/components/feedback/FeedbackChatCard.jsx')
  for (const marker of ['data-feedback-card-send', 'data-feedback-card-edit', 'data-feedback-card-dismiss']) assert.ok(card.includes(marker), marker)
  assert.match(app('imports/ui/components/workshop/WorkshopConversation.jsx'), /if \(isFeedbackRequest\(said\)\) \{/)
  assert.match(app('server/methods/native-conversation.js'), /if\(kind==='feedback'\) throw new Meteor\.Error/)
})

test('Admin › Feedback is an admin section on every install, behind the admin route', () => {
  assert.deepEqual(ADMIN_SECTIONS.find((s) => s.id === 'feedback'), { id: 'feedback', to: '/admin/feedback', title: 'Feedback', detail: 'What people asked for and reported, and what became of it' })
  assert.ok(adminLinksFor(true).some((s) => s.id === 'feedback'))
  assert.ok(adminLinksFor(true, { selfHosted: true }).some((s) => s.id === 'feedback'))
  assert.deepEqual(adminLinksFor(false), [])
  assert.ok(app('imports/ui/SBRoutes.jsx').includes('<Route path="/admin/feedback" element={<PrivateRoute><AdminRoute><AdminFeedback /></AdminRoute></PrivateRoute>} />'))
  assert.deepEqual(statusTabs({ new: 2, planned: 1, done: 0, wont: 3, total: 6 }).map((t) => [t.id, t.count]), [['all', 6], ['new', 2], ['planned', 1], ['done', 0], ['wont', 3]])
  assert.deepEqual(listQuery({ tab: 'all', q: '  pdf ', tag: 'Export', source: 'selfhost' }), { q: 'pdf', tag: 'export', source: 'selfhost' })
  assert.deepEqual(listQuery({ tab: 'new' }), { status: 'new' })
  assert.equal(itemLine({ kind: 'problem', source: 'selfhost', via: 'agent', createdAt: null }), 'Problem · A self-hosted install · Sent by an agent')
  const page = app('imports/ui/pages/admin/Feedback.jsx')
  assert.match(page, /\{item\.contact \? \(/, 'Reply only for someone who asked to be contacted')
  assert.match(page, /\{selfHosted && <CentralCard \/>\}/, 'the switch on a self-hosted server only')
})

test('the activity log keeps what happened to feedback, never its words', () => {
  assert.equal(AUDIT_GROUPS.feedback, 'Feedback')
  for (const id of ['feedback.sent', 'feedback.statusChanged', 'feedback.replied', 'feedback.deleted', 'feedback.centralChanged']) assert.equal(AUDIT_ACTIONS[id]?.group, 'feedback', id)
  assert.equal(AUDIT_ACTIONS['feedback.sent'].text, 'sent feedback ({kind}) to {to}')
})
