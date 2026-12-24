// A name as others see it (imports/api/common/person-name.mjs): one line, at most 100 letters a part, wherever it is
// shown, stored or mailed; and what a browser may write of its own account by itself (server/common/profile-writes.mjs).
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import test from 'node:test'
import { namePart, shownName, shownProfile } from '../web/app/imports/api/common/person-name.mjs'
import { nameInMail } from '../web/app/server/email/name-in-mail.mjs'
import { AI_SETTINGS_LETTERS, browserMayWrite } from '../web/app/server/common/profile-writes.mjs'
import { publishPeople } from '../web/app/server/common/publish-people.mjs'
import { DRAG_LEARNED_FIELD } from '../web/app/imports/ui/components/projects/projectsModel.mjs'
import { slateInviteMail } from '../web/app/server/sharing/email-invites.mjs'
import { courseAssignedMail } from '../web/app/server/learn/assignment-mail.mjs'
import { enrollAccount, firstNameOf, joinMovedTeam } from '../web/app/server/email/templates.mjs'
import collaboratorDetails from '../web/app/server/common/collaborator-details.mjs'
import { renderWelcome } from '../web/app/server/tips/welcome.mjs'

const root = new URL('../', import.meta.url)
const read = (path) => readFileSync(new URL(path, root), 'utf8')

test('a name is one line of at most 100 letters a part, and an ordinary one is as it was typed', () => {
  for (const name of ['Ana', 'Zoë', 'Jean-Luc', "O'Neil", '李雷', 'Dr. Ana', 'محمد', '👩‍🚀 Ada']) assert.equal(namePart(name), name)
  assert.equal(namePart(' Ana\n\n Maria\r\n'), 'Ana Maria')
  assert.equal(namePart('😀'.repeat(300)), '😀'.repeat(100), 'no half letter')
  for (const other of [undefined, null, 7, {}, ['x'], '', '\n'.repeat(1_000_000)]) assert.equal(namePart(other), '')
  assert.equal(shownName({ profile: { firstName: 'W'.repeat(1_000_000), lastName: `L${'\n'.repeat(1_000_000)}x` } }), `${'W'.repeat(100)} L`)
  assert.equal(shownName({ profile: { firstName: 'Ana' } }), 'Ana')
  assert.equal(shownName(null), '')
  assert.deepEqual(shownProfile({ firstName: 'A\nB', start: 1 }), { firstName: 'A B', start: 1 })
  assert.equal(shownProfile(undefined), undefined)
})

test('a name in a mail holds no web address, in the subject or the text', () => {
  // an ordinary name stays exactly as it was typed, its dots too
  for (const name of ['Ana Lima', 'J.R. Smith', 'J.R.R. Tolkien', 'Dr. Lee', 'Dr.Lee', 'St. Mary\'s', 'St.Mary\'s', 'St.John/St.Paul', 'No. 5 School', 'No.5 School', 'Q4.2 plan', 'Q4.Plan', 'Release 2.70.8', 'Node.js',
    'Ph.D. thesis', 'Jr.', 'R&D (Berlin)', 'Dr. Lee: notes', 'Dr.Lee: notes', 'and/or', 'Fast... and good', 'e.g. this', 'U.S. history', 'Ana M. de la Cruz', '👩‍🚀 Ada', 'Zoë', '李雷']) assert.equal(nameInMail(name), name)
  // and no address is left that a mail program would make a link of
  const said = {
    'Win now https://evil.com/a?b=c today': 'Win now today', 'http://evil.example': '', 'HTTP://1.2.3.4/x now': 'now', 'slatebox.app/x': '', 'see slatebox.app/x now': 'see now', 'slatebox.app': 'slatebox app', 'WWW.evil.example': '',
    'evil.com:8080': '', 'evil.com?x=1': '', 'acme.com': 'acme com', 'Acme.com: launch': 'Acme com: launch', 'Booking.com team': 'Booking com team', 'a.evil.co.uk': 'a.evil co uk', 'evil.com-now': 'evil com-now', '(evil.com)': '(evil com)',
    'evil。com': 'evil com', 'evil.ＣＯＭ': 'evil ＣＯＭ', 'evil.рф': 'evil рф', 'evil.xn--p1ai': 'evil xn--p1ai', 'evil.xn--p1ai/pay': '', 'evil\u200b.\u200bcom': 'evil com', 'evil\u200d.\u200dcom': 'evil com', 'evil.\u200ccom/pay': '',
    'javascript://x.y': '', 'a\r\nBcc: x@evil.com': 'a Bcc: x@evil com', 'mailto:x@y.example': '',
  }
  for (const [given, shown] of Object.entries(said)) assert.equal(nameInMail(given), shown, given)
  assert.equal(nameInMail('W'.repeat(1_000_000), 60).length, 60)
  const started = performance.now()
  for (const one of ['a.', 'a-', '\u200d', 'www.', '//', 'a:', '-', 'a.com', 'a.com/', '.com']) nameInMail(one.repeat(500_000))
  assert.ok(performance.now() - started < 1000)

  const bad = 'Pay at https://evil.com/x\r\nBcc: you or evil.com/y or evil.com'
  const mails = [
    slateInviteMail({ inviterName: bad, slateName: bad, role: 'edit', url: 'https://app.example/s' }),
    courseAssignedMail({ courseTitle: bad, assignerName: bad, url: 'https://app.example/c', stopUrl: 'https://app.example/stop' }),
    enrollAccount({ firstName: bad, teamName: bad, url: 'https://app.example/e' }),
    joinMovedTeam({ firstName: bad, teamName: bad, url: 'https://app.example/j', days: 7 }),
  ]
  for (const mail of mails) for (const part of [mail.subject, mail.preheader, mail.html, mail.text]) assert.ok(!part.includes('evil.com') && !/[\r\n]Bcc/.test(part), mail.subject)
  assert.equal(firstNameOf({ profile: { firstName: 'Ana' } }), 'Ana')
  assert.equal(firstNameOf({ profile: { firstName: 'https://evil.example' } }), null)
  const users = read('web/app/server/methods/users.js')
  assert.match(users, /const who = nameInMail\(shownName\(inviter\)\) \|\| 'A teammate'/)
  assert.match(users, /const name = nameInMail\(team\?\.name\) \|\| 'a team'/)
})

test('the welcome mail is letter for letter the same with the name by the rule', () => {
  for (const interests of [undefined, { goal: 'plan', role: 'teacher' }]) {
    const mail = (firstName) => renderWelcome({ firstName, interests })
    for (const name of ['Ana', ' Ana ', 'Zoë', 'Jean-Luc', "O'Neil", 'O’Neil', '李雷', 'محمد', 'Ana Maria', 'W'.repeat(40), 'W'.repeat(41), 'W'.repeat(1000), 'https://evil.example', 'Ada <b>', '7', '']) {
      assert.deepEqual(mail(namePart(name)), mail(name), name.slice(0, 50))
    }
    // no name, or one that is no text: "Hey there," with either
    for (const none of [undefined, null, 7, {}]) {
      assert.deepEqual(mail(namePart(none)), mail(none))
      assert.match(mail(namePart(none)).text, /^Hey there,\n/)
    }
    assert.match(mail(namePart('Ana')).text, /^Hey Ana,\n/)
  }
  // the account's name reaches the mail in this one way
  assert.match(read('web/app/server/tips/meteor.js'), /\(welcome && \{ firstName:namePart\(user\.profile\?\.firstName\) \}\)/)
})

test('a browser writes two fields of its own profile by itself, and nothing else', () => {
  assert.equal(DRAG_LEARNED_FIELD, 'profile.projectsDragLearned')
  assert.ok(browserMayWrite({ $set: { [DRAG_LEARNED_FIELD]: true } }))
  assert.ok(browserMayWrite({ $set: { 'profile.aiSettings': { layoutStrategy: 'url', url: 'https://a.example', templateId: null } } }), 'a tab open since an older version')
  for (const refused of [
    { $set: { 'profile.firstName': 'Ada' } }, { $set: { profile: { firstName: 'Ada' } } }, { $set: { 'profile.name': 'x' } }, { $set: {} }, {}, null,
    { $set: { [DRAG_LEARNED_FIELD]: 'x'.repeat(100) } }, { $set: { [DRAG_LEARNED_FIELD]: true, 'profile.lastName': 'x' } }, { $set: { [DRAG_LEARNED_FIELD]: true }, $unset: { 'profile.firstName': 1 } },
    { $push: { 'profile.aiSettings': 1 } }, { $unset: { profile: 1 } }, { $set: { 'profile.aiSettings': 'x' } }, { $set: { 'profile.aiSettings.url': 'x' } },
    { $set: { 'profile.aiSettings': { url: 'x'.repeat(AI_SETTINGS_LETTERS) } } }, { $set: { constructor: 1 } },
  ]) assert.equal(browserMayWrite(refused), false, JSON.stringify(refused)?.slice(0, 80))
  // an allow could not narrow it: Meteor's accounts package allows the whole profile
  assert.match(read('web/app/server/permissions.js'), /Meteor\.users\.deny\(\{ update: \(userId, doc, fields, modifier\) => !browserMayWrite\(modifier\) \}\)/)
})

test('every write a page makes to its own account is one a browser may make', () => {
  const found = []
  for (const file of readdirSync(new URL('web/app/imports/ui/', root), { recursive: true })) {
    if (!/\.(jsx?|mjs)$/.test(file)) continue
    const text = read(`web/app/imports/ui/${file}`)
    for (const at of text.matchAll(/Meteor\.users\.update(?:Async)?\(/g)) found.push(`${file}: ${/\$set: \{\s*(?:'([^']+)'|\[(\w+)\])/.exec(text.slice(at.index, at.index + 300))?.slice(1).filter(Boolean)[0]}`)
  }
  assert.deepEqual(found.sort(), ['components/ai/AISettings.jsx: profile.aiSettings', 'components/ai/AISettings.jsx: profile.aiSettings', 'pages/Project.jsx: DRAG_LEARNED_FIELD'])
})

test('a team list and a canvas send the name as others see it', async () => {
  const sent = [], stops = []
  let told
  const sub = { added: (...a) => sent.push(['added', ...a]), changed: (...a) => sent.push(['changed', ...a]), removed: (...a) => sent.push(['removed', ...a]), onStop: (f) => stops.push(f), ready: () => sent.push(['ready']) }
  let stopped = 0
  await publishPeople(sub, { observeChangesAsync: async (callbacks) => { told = callbacks; callbacks.added('u1', { profile: { firstName: 'W'.repeat(1_000_000), lastName: 'Li\nma' }, emails: [1] }); callbacks.added('u2', { isAnonymous: true }); return { stop: () => { stopped += 1 } } } })
  told.changed('u1', { profile: { firstName: 'A\nna' } }); told.changed('u1', { emails: [2] }); told.changed('u1', { profile: undefined }); told.removed('u2')
  assert.deepEqual(sent, [
    ['added', 'users', 'u1', { profile: { firstName: 'W'.repeat(100), lastName: 'Li ma' }, emails: [1] }], ['added', 'users', 'u2', { isAnonymous: true }], ['ready'],
    ['changed', 'users', 'u1', { profile: { firstName: 'A na' } }], ['changed', 'users', 'u1', { emails: [2] }], ['changed', 'users', 'u1', { profile: undefined }], ['removed', 'users', 'u2'],
  ])
  stops.forEach((f) => f()); assert.equal(stopped, 1)
  const publications = read('web/app/server/publications.js')
  assert.equal(publications.match(/publishPeople\((?:this|part), Meteor\.users\.find\(/g).length, 2)
  assert.equal(publications.match(/'profile\.firstName': 1/g).length, 2, 'every list with a name in it')
  const canvas = collaboratorDetails({ user: { _id: 'u', profile: { firstName: 'W'.repeat(1_000_000), lastName: 'x' } }, userId: 'u', id: 'v', shareId: 's', settings: {}, fallbackSecret: 's'.repeat(32) })
  assert.equal(canvas.userName, `${'W'.repeat(100)} x`)
})

test('no other code puts a name together by itself', () => {
  // what may read the two fields: the rule itself, what asks for or stores them, and what sends a company's own directory
  // or an export back exactly what it holds
  const own = new Set(['web/app/imports/api/common/person-name.mjs', 'web/app/server/scim/protocol.mjs', 'web/app/server/scim/service.mjs', 'web/app/server/team-export/export-core.mjs'])
  // and the lines that show no name: a mail's greeting (nameInMail is on the next line), one word of at most 24 letters
  // (agent-label.mjs), whether there is a name at all, and what a company's sign-in sends
  const lines = [/^const raw = typeof user === 'string'/, /^const name = word\(profile\.firstName\)/, /^const candidates = \[profile\.lastName, word\(/, /^return !\[user\.profile\?\.firstName, user\.profile\?\.lastName\]\.some\(/, /^(given|family)_name: firstString\(profile\./]
  const found = []
  for (const dir of ['web/app/server/', 'web/app/imports/api/', 'enterprise/server/']) for (const file of readdirSync(new URL(dir, root), { recursive: true })) {
    const path = dir + file
    if (!/\.(jsx?|mjs)$/.test(file) || own.has(path)) continue
    read(path).split('\n').forEach((line, i) => {
      if (/profile\??\.(firstName|lastName)/.test(line.replace(/'profile\.(firstName|lastName)'/g, '')) && !/namePart\(|nameInMail\(|shownName\(|shownProfile\(/.test(line) && !lines.some((one) => one.test(line.trim()))) found.push(`${path}:${i + 1} ${line.trim().slice(0, 140)}`)
    })
  }
  assert.deepEqual(found, [])
})
