// The comment drawer's "@" list (comment-members.mjs) and the short name everyone is shown by
// (short-name.mjs). The drawer rendered: comment-drawer-render.test.mjs.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mentionMembers, needsGuestNames } from '../web/app/imports/ui/components/comment-members.mjs'
import { shortName } from '../web/app/imports/api/common/short-name.mjs'

test('a short name: first and last, else the email\'s first part, else Guest; cut at 10 characters', () => {
  assert.equal(shortName({ profile: { firstName: 'Ana', lastName: 'Diaz' } }), 'Ana Diaz')
  assert.equal(shortName({ profile: { firstName: 'Ana' } }), 'Ana')
  assert.equal(shortName({ emails: [{ address: 'zed@team.example' }] }), 'zed')
  assert.equal(shortName({ profile: { firstName: 'Bartholomew', lastName: 'Kuma' } }), 'Bartholome...')
  assert.equal(shortName({ isAnonymous: true, profile: { firstName: 'X' } }), 'Guest')
  assert.equal(shortName(null), 'Guest')
  assert.equal(shortName({}), 'Guest')
})

test('the mention list: everyone on the page but the writer and guest accounts, by name, as a plain list', () => {
  const users = [
    { _id: 'me', profile: { firstName: 'Me' } },
    { _id: 'b', profile: { firstName: 'Zoe', lastName: 'Park' } },
    { _id: 'a', profile: { firstName: 'Ada', lastName: 'King' } },
    { _id: 'g', isAnonymous: true },
    null,
  ]
  const list = mentionMembers(users, 'me')
  assert.ok(Array.isArray(list))
  assert.deepEqual(list, [{ id: 'a', display: 'Ada King' }, { id: 'b', display: 'Zoe Park' }])
  assert.deepEqual(mentionMembers(undefined, 'me'), [])
})

test('who asks for the slate\'s people: a visitor, a guest account or another team\'s member; not a teammate', () => {
  assert.equal(needsGuestNames(null, 'org1', 's1'), true)
  assert.equal(needsGuestNames({ _id: 'g', isAnonymous: true }, 'org1', 's1'), true)
  assert.equal(needsGuestNames({ _id: 'o', orgId: 'org2' }, 'org1', 's1'), true)
  assert.equal(needsGuestNames({ _id: 'm', orgId: 'org1' }, 'org1', 's1'), false)
  assert.equal(needsGuestNames(null, undefined, 's1'), false, 'a personal slate has no team')
  assert.equal(needsGuestNames(null, 'org1', undefined), false)
})

test('every name imported from getUserName, on the server too, is still exported', async () => {
  const { execFileSync } = await import('node:child_process')
  const { readFileSync } = await import('node:fs')
  const root = new URL('..', import.meta.url).pathname
  const lines = execFileSync('git', ['grep', '-h', '-E', "import \\{[^}]*\\} from '[./]*(imports/)?api/common/getUserName'", '--', 'web/app', 'enterprise'], { cwd: root, encoding: 'utf8' })
  const wanted = new Set(lines.split('\n').flatMap((l) => (l.match(/\{([^}]*)\}/)?.[1] ?? '').split(',').map((n) => n.trim().split(/\s+as\s+/)[0]).filter(Boolean)))
  assert.ok(wanted.has('getExternalUserName'), 'the server names comment authors with it')
  const source = readFileSync(`${root}web/app/imports/api/common/getUserName.js`, 'utf8')
  const exported = (source.match(/export \{([^}]*)\}/)?.[1] ?? '').split(',').map((n) => n.trim())
  for (const name of wanted) assert.ok(exported.includes(name), `getUserName exports ${name}`)
})

test('a mention tells the named people on the author\'s teams, the slate\'s owner and who commented on it; never the author or anyone else', async () => {
  const { mentionRecipients } = await import('../web/app/server/methods/mention-recipients.mjs')
  const teams = { mine: ['me', 'tea'], theirs: ['own', 'pal'] }
  const membersOf = async (orgId, ids) => (teams[orgId] || []).filter((id) => ids.includes(id))
  const slate = { userId: 'own', orgId: 'theirs' }
  const commentersOf = async (ids) => ['wrote'].filter((id) => ids.includes(id))
  const tell = (more) => mentionRecipients({ authorId: 'me', teams: ['mine'], slate, membersOf, commentersOf, ...more })
  // a visitor (another team): the owner and who commented, never someone only in the slate's team (pal), nor from nowhere
  assert.deepEqual(await tell({ named: ['pal', 'own', 'eve', 'me', 'wrote', 'pal'] }), ['own', 'wrote'])
  // someone in the slate's team too
  assert.deepEqual(await tell({ teams: ['mine', 'theirs'], named: ['pal', 'own', 'eve', 'me', 'pal'] }), ['pal', 'own'])
  // a teammate is told on any slate
  assert.deepEqual(await tell({ named: ['tea'], slate: { userId: 'x' } }), ['tea'])
  // no team at all: only the slate's own people
  assert.deepEqual(await tell({ teams: [null], named: ['own', 'tea'] }), ['own'])
  assert.deepEqual(await tell({ named: undefined }), [])
  // the rule is the server's: the browser sends no mention messages of its own
  const { readFileSync } = await import('node:fs')
  const drawer = readFileSync(new URL('../web/app/imports/ui/components/CommentDrawer.jsx', import.meta.url), 'utf8')
  assert.doesNotMatch(drawer, /Messages\.insertAsync/)
  const permissions = readFileSync(new URL('../web/app/server/permissions.js', import.meta.url), 'utf8')
  assert.doesNotMatch(permissions, /mentionedTeamMembers: doc\.userId/, 'no browser insert of a mention message')
})

test('a comment as people read it: mentions as @name, punctuation kept, spaces single; the ids it names', async () => {
  const { commentDisplayText, mentionedIds } = await import('../web/app/imports/ui/components/comment-members.mjs')
  const text = 'Is this ok? @[Ada Note](a1)  and @[Max](m2) (see 3.5*2) @[Ada Note](a1)'
  assert.equal(commentDisplayText(text), 'Is this ok? @Ada Note and @Max (see 3.5*2) @Ada Note')
  assert.deepEqual(mentionedIds(text), ['a1', 'm2'])
  assert.equal(commentDisplayText('Plain (words). Yes?'), 'Plain (words). Yes?')
  assert.deepEqual(mentionedIds('no one'), [])
  assert.equal(commentDisplayText(undefined), '')
})
