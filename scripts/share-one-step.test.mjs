// Share in one step (2026-12-21): a press makes the link, Copy link has the keyboard, the safety settings are folded, and
// who can open the link is always in sight.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { isCourseSlate, protectedNote, whoOpens } from '../web/app/imports/ui/components/slate/link-who.mjs'
import { openSlateRole } from '../web/app/server/common/slate-open-role.mjs'
import { SLATE_ADMIN } from '../web/app/server/methods/slate-role.mjs'
import { courseSlateId } from '../web/app/server/learn/course-mark.mjs'

const source = (file) => readFileSync(new URL('../web/app/imports/ui/components/slate/' + file, import.meta.url), 'utf8')
const now = Date.parse('2026-12-21T12:00:00Z')

test('who can open the link says the role, the password and the end date', () => {
  assert.equal(whoOpens({ permission: 'READ' }, now), 'Anyone with the link can open this slate.')
  assert.equal(whoOpens({ permission: 'COMMENT' }, now), 'Anyone with the link can open and comment on this slate.')
  assert.equal(whoOpens({ permission: 'EDIT' }, now), 'Anyone with the link can open and change this slate.')
  assert.equal(whoOpens({ type: 'public', permission: 'READ' }, now), 'This slate is public: anyone can open it.')
  assert.equal(whoOpens({ permission: 'EDIT', guard: { password: true } }, now), 'Anyone with the link can open and change this slate, once they enter the password.')
  assert.match(whoOpens({ guard: { expiresAt: '2027-01-15T12:00:00Z' } }, now), /this slate\. The link stops working after .*2027/)
  assert.equal(whoOpens({ guard: { password: true, expiresAt: '2026-12-01T12:00:00Z' } }, now), 'This link has ended. To open it to everyone who has it again, set a new date or remove the old one.')
  // a published course's slate is only read through its link, whatever the link says (courseSlateCap)
  assert.equal(whoOpens({ permission: 'EDIT', course: true }, now), 'Anyone with the link can open this slate.')
  assert.equal(isCourseSlate({ options: { learn: { compiled: true } } }), true)
  assert.equal(isCourseSlate({ libraryOrigin: { kind: 'course' }, options: {} }), false, 'a copy of a course is an ordinary slate')
})

test('the made link: Copy link takes the keyboard only after a press in the dialog made it; opening Share makes nothing', () => {
  const share = source('SlateSharing.jsx')
  assert.match(share, /if \(busy\) given\.current = false\n\s*else if \(ready && !given\.current\) \{ given\.current = true; copyButton\.current\?\.focus\(\) \}\n\s*\}, \[ready, busy\]\)/)
  assert.match(share, /setJustMade\(visibility !== type \? type : null\)/)
  for (const type of ['unlisted', 'public']) assert.ok(share.includes(`<LinkSettings type="${type}" justMade={justMade === '${type}'} slate={ownSlate}`))
  // a link is made by a press, never by an effect: a private slate stays private until its owner says so
  for (const effect of share.match(/useEffect\(\(\) => \{[\s\S]*?\n {2}\}, \[[^\]]*\]\)/g)) assert.doesNotMatch(effect, /configureLink\(|copyNewLink\(/)
  // who can open it sits beside Copy link, outside the folded settings
  assert.ok(share.indexOf('data-share-who') > share.indexOf('data-share-copy=""') && share.indexOf('data-share-who') < share.indexOf('<LinkProtection '))
})

test('the safety settings are folded, and say in the row what is on', () => {
  const guard = source('LinkProtection.jsx')
  assert.match(guard, /component="details" data-link-protection=""/)
  assert.doesNotMatch(guard, /component="details"[^>]*\bopen\b/)
  assert.match(guard, /on \? `Password and end date \(\$\{on\}\)` : 'Add a password or an end date'/)
})

// Each sentence against the server's own answer (openSlateRole), for everyone who may hold the link.
const PEOPLE = { admin: { _id: 'adm', orgId: 't1' }, member: { _id: 'pat' }, teammate: { _id: 'tom', orgId: 't1' }, stranger: { _id: 'gus' }, visitor: null }
async function throughTheLink({ type, role, guard, course, team, project, unlocked = false }, key = 'KEY') {
  const id = course ? courseSlateId('c1', 1, 'a') : 's1' // (a course's slate is known by its own id: course-mark.mjs)
  const slate = { _id: id, shareId: 'share1', userId: 'ana', ...(team && { orgId: 't1' }), ...(project && { projectId: 'p1' }),
    options: { ...(type === 'public' ? { isPublic: true } : { isUnlisted: true }), ...(course && { learn: { compiled: true, itemId: 'c1', version: 1, key: 'a' } }) } }
  const link = { _id: 's1', slateId: id, accessKey: 'KEY', type, userId: null, slateAccessPermissionId: guard ? 'NONE' : role, ...(guard && { guard: { role, stamp: 'x', ...guard } }) }
  const stores = {
    findSlate: async (query) => (query._id === id || query.$or?.some((one) => one.shareId === 'share1') ? slate : null), findGrant: async (query) => (query.accessKey === 'KEY' ? link : null),
    listGrants: async (query) => (query.type === type ? [link] : []), slateAdmin: async (user, one) => (user._id === 'adm' && one.orgId ? { [SLATE_ADMIN]: true, slateId: one._id } : null),
    projectRoleOf: async (_slate, user) => (user?._id === 'pat' ? 'viewer' : null), isLinkUnlocked: async () => unlocked, now: () => now,
  }
  const roles = {}
  for (const [name, user] of Object.entries(PEOPLE)) roles[name] = (await openSlateRole(stores, key, user))?.accessLevel ?? null
  return roles
}

test('what each sentence says is what the server does', async () => {
  const ended = { password: false, expiresAt: new Date(now - 1000) }
  const locked = { password: true, expiresAt: null }
  const says = { READ: /can open (this slate|it)[,.]/, COMMENT: /can open and comment on (this slate|it)[,.]/, EDIT: /can open and change (this slate|it)[,.]/ }
  for (const type of ['unlisted', 'public']) for (const role of ['READ', 'COMMENT', 'EDIT']) for (const course of [false, true])
    for (const team of [false, true]) for (const project of [false, true]) for (const guard of type === 'public' ? [null] : [null, ended, locked]) {
      const facts = { type, role, guard, course, team, project }
      const roles = await throughTheLink(facts)
      const sentence = whoOpens({ type, permission: role, guard, course, team, project }, now)
      const about = `${JSON.stringify(facts)} ${sentence}`
      if (guard === ended) {
        assert.match(sentence, /^This link has ended\./, about)
        assert.equal(/team’s admins/i.test(sentence), Boolean(roles.admin), about)
        assert.equal(/project’s members/i.test(sentence), Boolean(roles.member), about)
        for (const name of ['teammate', 'stranger', 'visitor']) assert.equal(roles[name], null, about)
        continue
      }
      // a link with a password: the sentence is about someone who has entered it (an account, so no visitor)
      const holder = guard ? (await throughTheLink({ ...facts, unlocked: true })).stranger : roles.stranger
      assert.match(sentence, says[holder], about)
      if (!guard) assert.equal(roles.visitor, holder, about)
      if (guard) {
        assert.equal(roles.stranger, null, about)
        assert.match(sentence, /once they enter the password/, about)
        const note = protectedNote({ team, project })
        assert.equal(/team’s admins/i.test(note), Boolean(roles.admin), about)
        assert.equal(/project’s members/i.test(note), Boolean(roles.member), about)
        assert.equal(note === '', !team && !project)
        // by the slate's own address: closed to an admin (so the note says "with the link"), open to the project's members
        const address = await throughTheLink(facts, 'share1')
        assert.equal(address.admin, null, about)
        assert.equal(/always/.test(note), Boolean(address.member), about)
      }
    }
})
