// The comment drawer's "@" list (comment-members.mjs) and the short name everyone is shown by
// (short-name.mjs). The drawer rendered: comment-drawer-render.test.mjs.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mentionMembers, mentionSearch, needsGuestNames, notToldWords } from '../web/app/imports/ui/components/comment-members.mjs'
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

test('the "@" search: at most 20 names, asked about once each; when that fails they are offered unmarked and asked again', async () => {
  const people = Array.from({ length: 30 }, (_, i) => ({ id: `p${i}`, display: `Pat ${i}` }))
  const asked = []
  let answer = async (ids) => ids.filter((id) => id === 'p3')
  const search = mentionSearch((ids) => { asked.push(ids); return answer(ids) })
  const list = (letters) => new Promise((show) => { search(people)(letters, show) })
  const first = await list('pat')
  assert.deepEqual([first.length, first.filter((one) => one.cannot).map((one) => one.id), asked[0].length], [20, ['p3'], 20])
  assert.deepEqual((await list('pat 3')).map((one) => [one.id, one.cannot]), [['p3', true]])
  assert.equal(asked.length, 1)
  answer = async () => { throw new Error('offline') }
  assert.deepEqual(await list('pat 29'), [{ id: 'p29', display: 'Pat 29', cannot: false }])
  answer = async (ids) => ids
  assert.equal((await list('pat 29'))[0].cannot, true)
  assert.deepEqual(await list('nobody'), [])
})

test('the "@" search: a name marked before the slate was shared with them loses its mark, with no reload', async () => {
  let time = 1000
  let cannot = ['b']
  let asks = 0
  const search = mentionSearch(async () => { asks += 1; return cannot }, () => time)
  const list = () => new Promise((show) => { search([{ id: 'a', display: 'Ana' }, { id: 'b', display: 'Ann' }])('an', show) })
  const marks = async () => (await list()).filter((one) => one.cannot).map((one) => one.id)
  assert.deepEqual([await marks(), await marks(), asks], [['b'], ['b'], 1])
  cannot = []
  time += 6000
  assert.deepEqual([await marks(), asks], [[], 2])
  time += 60000
  assert.deepEqual([await marks(), asks], [[], 2], 'who can open it is not asked about again')
})

test('the writer reads who was not told, by their whole name', () => {
  const users = [{ _id: 'b', profile: { firstName: 'Bartholomew', lastName: 'Kuma' } }]
  assert.equal(notToldWords(['b'], '', users), "Bartholomew Kuma can't see the comments on this slate, so they weren't told. Share the slate with them first.")
  assert.equal(notToldWords(['b', 'x', 'y'], '@[Xi](x) @[Yan](y)', users), "Bartholomew Kuma, Xi and Yan can't see the comments on this slate, so they weren't told. Share the slate with them first.")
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

test('the web addresses in a comment are links; everything else, and an address that hides where it goes, stays words', async () => {
  const { commentParts } = await import('../web/app/imports/ui/components/comment-links.mjs')
  const links = (text) => {
    const parts = commentParts(text)
    assert.equal(parts.map((part) => part.text).join(''), text, 'every word stays, in order')
    for (const part of parts) if (part.href) assert.equal(part.href, part.text, 'the address shown is the address opened')
    return parts.flatMap((part) => part.href ?? [])
  }
  // Tell the room's notice, as it goes out
  assert.deepEqual(links('Started by Tim: https://app.slatebox.com/live/notice https://app.slatebox.com/canvas/82f9404f5d. Say "Slatebox opt out" or use https://app.slatebox.com/live/optout/abc to stop it.'),
    ['https://app.slatebox.com/live/notice', 'https://app.slatebox.com/canvas/82f9404f5d', 'https://app.slatebox.com/live/optout/abc'])
  assert.deepEqual(links('(see https://x.example/a_(b), or "http://y.example/?q=1&r=2#z")!'), ['https://x.example/a_(b)', 'http://y.example/?q=1&r=2#z'])
  for (const text of ['', 'No address here.', 'javascript:alert(1)', 'data:text/html,x', 'https://', 'www.x.example', 'https://slatebox.com@elsewhere.example/a', '<a href="ftp://x.example">x</a>']) assert.deepEqual(links(text), [], text)
  assert.deepEqual(links('https://x.example/<b>bold</b>'), ['https://x.example/'])
  assert.deepEqual(links('https://x.example/\u202Emoc.a'), ['https://x.example/'])
  // a link only where the host as written is the host it opens: a sign that looks like a slash, an invisible letter, a
  // backslash or a letter of another alphabet keeps the address in words (so does an honest host in other letters, bücher.example)
  for (const text of ['https://slatebox.com\u2044login.evil.example/x', 'https://slatebox.com\u2215login.evil.example/x',
    'https://slatebox.com\u3164.evil.example', 'https://evil.example\\.slatebox.com/login', 'https://sl\u0430tebox.com/', 'https://bücher.example/'])
    assert.deepEqual(links(text), [], text)
  for (const address of ['http://localhost:3000/canvas/a', 'http://127.0.0.1:3911/x', 'https://x.example:443/a', 'HTTPS://X.Example/a',
    'http://[::1]:3000/a', 'https://x.example?q=1'])
    assert.deepEqual(links(`see ${address} now`), [address], address)
  assert.deepEqual(commentParts(undefined), [])
})
