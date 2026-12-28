// Every place in the server that opens a slate to people outside, by what it writes. A slate that goes with a class its
// teacher ended is opened by none of them (web/app/server/sharing/ended-class.mjs): each asks for that, or says why it need not.
// A reminder, not a proof: it reads the code as text, so it sees a new door written the way today's are, in any file, and
// not one written in some other way. What each door does is tried in class-end-public.test.mjs.
// Run: node --test scripts/class-end-doors.test.mjs
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'

const ROOT = new URL('../', import.meta.url)
const S = 'web/app/server/'
const files = ['web/app/server', 'enterprise'].flatMap((dir) => readdirSync(new URL(dir, ROOT), { recursive: true }).map((name) => `${dir}/${name}`))
  .filter((name) => /\.(mjs|js)$/.test(name) && !/node_modules|\/generated\/|\/dist\/|\.test\./.test(name))
const text = new Map(files.map((name) => [name, readFileSync(new URL(name, ROOT), 'utf8')]))
const ASKS = /await (?:deps\.)?(?:goesWithEndedClass|ofEndedClass|goesWithClass|madeFromEnded|over)(?:\?\.)?\(/
const COURSE = 'a course is its teacher\'s, with copies of its slates'

// what opens: { how it is written, where: { file: how often, or [how often, why it does not ask itself] } }
const DOORS = {
  'the sharing rule': { written: /\bsharingRefusal\(/g, where: {
    'methods/slateAccess.js': 1, 'methods/presentations.js': 1, 'projects/core.mjs': 1, 'shared-links/core.mjs': 1, 'slate-invite-api.mjs': 1,
    'library/core.mjs': 1,
    'sharing/sharing-refusal.mjs': [1, 'the rule itself'], 'sharing/email-invites.mjs': [1, 'its link is made by slate-invite-api.mjs'],
    'learn/builder.mjs': [1, COURSE], 'learn/course-publish.mjs': [1, COURSE], 'learn/public-publish.mjs': [1, COURSE],
  } },
  'a slate\'s own link': { written: /\bconfigureGeneralLink\(/g, where: {
    'methods/slateAccess.js': 2, 'slate-invite-api.mjs': 2, 'methods/general-slate-link.mjs': 4,
  } },
  'a new key': { written: /\baccessKey: (?:Random|newKey|generateKey|prior|randomBytes|newId)\b/g, where: {
    'methods/slateAccess.js': 1, 'projects/core.mjs': 1, 'methods/general-slate-link.mjs': [1, 'its callers ask'], 'learn/course-publish.mjs': [1, COURSE],
  } },
  'a published presentation': { written: /\bisPublished: true,\s+publishedFor:/g, where: { 'methods/presentations.js': 1, 'methods/published-deck.mjs': [1, 'a question, not a write'] } },
  'a link or a room': { written: /\blinks\.insertOne\(|\bservice\(deps\)\.start\(|\bphotoLinks\.start\(|\broomsOf\(deps\)\.open\(|\brooms\.open\(/g, where: {
    'shared-links/core.mjs': 1, 'actions/photo-links.mjs': 1, 'actions/rooms.mjs': 1,
  } },
  'a library item': { written: /status: 'published', reviewStatus/g, where: { 
    'library/core.mjs': 5, 'learn/public-publish.mjs': [1, COURSE], 'learn/course-moderation.mjs': [1, COURSE],
    ...Object.fromEntries(Object.entries({ 'learn/course-pack.mjs': 1, 'library/builtins.mjs': 2, 'library/catalog-decks.mjs': 1, 'library/infographic-showcase.mjs': 1, 'library/security-pack.mjs': 1, 'library/showcase.mjs': 1, 'library/slate-pack.mjs': 1 })
      .map(([name, count]) => [name, [count, 'Slatebox\'s own, made from no slate']])),
  } },
  'open flags': { written: /\$set: \{[^}]*'options\.is(?:Public|Unlisted)': (?!false)/g, where: {
    'learn/course-publish.mjs': [1, COURSE], 'team-export/import-core.mjs': [1, 'a slate that comes from another server, where the mark never left'],
  } },
}

for (const [what, { written, where }] of Object.entries(DOORS)) test(`what opens a slate to people outside asks whether its class has ended: ${what}`, () => {
  const found = Object.fromEntries([...text].map(([name, code]) => [name.replace(S, ''), (code.match(written) || []).length]).filter(([, count]) => count))
  assert.deepEqual(found, Object.fromEntries(Object.entries(where).map(([name, count]) => [name, [count].flat()[0]])), 'a new door asks goesWithEndedClass (sharing/ended-class.mjs), again once it is open, and is named here and in class-end-public.test.mjs')
  for (const [name, count] of Object.entries(where)) {
    const code = text.get(S + name)
    if (Array.isArray(count)) assert.ok(count[1], name)
    else assert.match(code, ASKS, `${name} asks`)
  }
})

test('the sharing rule is told of the ended class wherever a slate or a project is asked about', () => {
  for (const [name, count] of Object.entries(DOORS['the sharing rule'].where)) {
    if (Array.isArray(count) || name === 'library/core.mjs') continue // (the library asks by the slate an item was made from: madeFromEnded)
    const code = text.get(S + name), at = code.search(DOORS['the sharing rule'].written)
    assert.match(code.slice(at, at + 420), /\bendedClass\b/, name)
  }
})

test('the app gives every door the one question, and the end of a class the closing of what is open', () => {
  const has = (name, line) => assert.ok(text.get(S + name).includes(line), `${name}: ${line}`)
  assert.equal(text.get(`${S}actions/mount.js`).match(/goesWithEndedClass: rosters\.goesWithEndedClass,/g)?.length, 2, 'invitations, and what the actions are given')
  has('shared-links/meteor.js', "goesWithClass: async (board) => (await import('../roster/meteor')).rosters.goesWithEndedClass(board._id)")
  has('projects/meteor.js', '  goesWithEndedClass,\n  ofEndedClass,\n')
  assert.match(text.get('enterprise/server/recipes/meteor.js'), /recipeLinkSharing\([^;]*goesWithEndedClass \},/)
  has('trash/core.mjs', 'if (whose?.[WENT_WITH_CLASS])')
  has('projects/access-meteor.js', 'shutToLinks: (board) => goesWithEndedClass(board._id)')
  has('library/meteor.js', 'goesWithEndedClass: async (shareId) =>')
  has('roster/meteor.js', "endPublicOn: async (slates) => (await import('../sharing/close-for-all-meteor')).closeForAll(slates)")
  has('roster/meteor.js', "get slateLinkSecrets() { return collection('slateLinkSecrets') }")
})
