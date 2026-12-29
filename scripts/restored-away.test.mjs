// A version put back while someone did not have the slate open: said once at their next opening, who and when, never any words
// (web/app/imports/api/client/restoredAway.mjs, web/app/server/slate-versions/restored.mjs putBackBy).
import assert from 'node:assert/strict'
import test from 'node:test'
import { awayNotice, lastSeen, restoredAway, showsRestore } from '../web/app/imports/api/client/restoredAway.mjs'
import { replacedNotice } from '../web/app/imports/api/client/putBack.mjs'
import { nextNotice } from '../web/app/imports/ui/jotai/notices.mjs'
import { restoredNotice } from '../web/app/imports/api/client/replaceSlate.mjs'
import { putBackBy } from '../web/app/server/slate-versions/restored.mjs'
import { restoredTogether } from '../web/app/imports/api/common/restored-notes.mjs'

const DAY = new Date(2026, 11, 24, 12).getTime()
const marker = (t) => ({ id: `restored_${t}`, t, c: 0, k: `restored_${t}`, all: t })
const makeStorage = () => { const kept = new Map(); return { kept, getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => { kept.set(key, value) } } }

function makeBrowser({ storage = makeStorage(), person = 'ana', by = { at: DAY, name: 'Ben Ode', agent: false } } = {}) {
  const asked = []
  const shown = []
  const open = (all, { mayEdit = true, ...more } = {}) => restoredAway({
    storage, person, slateId: 'demo', marker: all ? marker(all) : undefined, mayEdit, wait: async () => {},
    ask: async (since) => { asked.push(since); return { putBack: by } }, show: (notice) => { shown.push(notice); return true }, ...more,
  })
  return { asked, shown, open, storage }
}

test('a version put back while she was away is said once, with who and when', async () => {
  const ana = makeBrowser()
  await ana.open(0)
  await ana.open(500)
  assert.deepEqual(ana.asked, [0])
  assert.deepEqual(ana.shown.map(({ text, line2 }) => [text, line2]), [['Ben Ode restored an earlier version of this slate on Dec 24.', 'If something of yours is missing, ask Ben Ode.']])
  await ana.open(500)
  assert.equal(ana.shown.length, 1, 'once')
  await ana.open(900)
  assert.deepEqual([ana.asked, ana.shown.length], [[0, 500], 2])
})

test('nothing is said for a restore this browser showed her, or to someone who may only look', async () => {
  const ana = makeBrowser()
  await ana.open(0)
  showsRestore(ana.storage, 'ana', 'demo', marker(500)) // it was open when it happened
  await ana.open(500)
  assert.deepEqual([ana.asked, ana.shown], [[], []])
  await ana.open(900, { mayEdit: false })
  assert.deepEqual([ana.asked, ana.shown], [[], []])
})

test('a browser that keeps nothing, or opens the slate for the first time, says nothing: it cannot know, and nothing it had can come back', async () => {
  const broken = { getItem: () => { throw new Error('blocked') }, setItem: () => { throw new Error('blocked') } }
  for (const storage of [null, broken, makeStorage()]) {
    const ana = makeBrowser({ storage })
    await ana.open(500)
    assert.deepEqual([ana.asked, ana.shown], [[], []])
  }
})

test('two people in one browser are told each for themselves', async () => {
  const storage = makeStorage()
  await makeBrowser({ storage }).open(500)
  assert.equal(lastSeen(storage, 'ana', 'demo'), 500)
  assert.equal(lastSeen(storage, 'cleo', 'demo'), undefined)
})

test('what could not be asked or shown is said at the next opening', async () => {
  const ana = makeBrowser()
  await ana.open(0)
  await assert.rejects(ana.open(500, { ask: async () => { throw new Error('offline') } }))
  assert.equal(lastSeen(ana.storage, 'ana', 'demo'), 0)
  // another message is up until she leaves the slate
  let looks = 0
  await ana.open(500, { show: () => { looks += 1; return false }, gone: () => looks >= 3 })
  assert.deepEqual([looks, lastSeen(ana.storage, 'ana', 'demo')], [3, 0])
  // it waits for that message to go
  let up = 2
  await ana.open(500, { show: (notice) => { if (up) { up -= 1; return false } ana.shown.push(notice); return true } })
  assert.deepEqual([ana.shown.length, lastSeen(ana.storage, 'ana', 'demo')], [1, 500])
})

test('with no record of who it was, nothing is said, and it is not asked again', async () => {
  const ana = makeBrowser({ by: null })
  await ana.open(0)
  await ana.open(500)
  await ana.open(500)
  assert.deepEqual([ana.asked, ana.shown], [[0], []])
})

test('the browser keeps the slates shown last, and no more than 300', () => {
  const storage = makeStorage()
  for (let i = 0; i < 320; i += 1) showsRestore(storage, 'ana', `slate-${i}`, marker(i + 1))
  assert.equal(JSON.parse([...storage.kept.values()][0]).length, 300)
  assert.deepEqual([lastSeen(storage, 'ana', 'slate-319'), lastSeen(storage, 'ana', 'slate-0')], [320, undefined])
  showsRestore(storage, 'ana', 'slate-319', undefined)
  assert.equal(lastSeen(storage, 'ana', 'slate-319'), 320, 'an older copy of the slate does not take it back')
})

test('an agent, or someone she sees no name of', () => {
  assert.equal(awayNotice({ at: DAY, name: 'Ben Ode', agent: true }).text, 'An agent of Ben Ode restored an earlier version of this slate on Dec 24.')
  assert.equal(awayNotice({ at: DAY, name: '', agent: true }).text, 'An agent restored an earlier version of this slate on Dec 24.')
  const nobody = awayNotice({ at: DAY, name: '', agent: false })
  assert.deepEqual([nobody.text, nobody.line2], ['Someone restored an earlier version of this slate on Dec 24.', 'Something of yours may be missing.'])
})

const account = (_id, orgId, more = {}) => ({ _id, orgId, profile: { firstName: _id[0].toUpperCase() + _id.slice(1), lastName: 'Ode', phone: '555' }, ...more })
const PEOPLE = [account('owner', 'team'), account('ben', 'team'), account('ana', 'team'), account('guest', 'elsewhere'), account('anon', 'team', { isAnonymous: true })]
const SLATE = { _id: 's1', userId: 'owner', orgId: 'team' }
const lookUp = (runs) => ({
  last: async (slateId, since, userId) => runs.filter((run) => run.slateId === slateId && run.all > since && run.userId !== userId).sort((a, b) => b.all - a.all)[0] ?? null,
  findUser: async (id) => PEOPLE.find(({ _id }) => _id === id) ?? null,
})
const run = (userId, all, more = {}) => ({ slateId: 's1', userId, all, createdAt: DAY + all, ...more })
const asks = (runs, viewer, since = 0) => putBackBy(lookUp(runs), SLATE, PEOPLE.find(({ _id }) => _id === viewer) ?? null, since)

test('the name is one the person sees on this slate anyway: the team its people, anyone else its owner', async () => {
  assert.deepEqual(await asks([run('ben', 5)], 'ana'), { at: DAY + 5, name: 'Ben Ode', agent: false })
  assert.equal((await asks([run('ben', 5)], 'guest')).name, '')
  assert.equal((await asks([run('ben', 5)], 'nobody')).name, '')
  assert.equal((await asks([run('owner', 5)], 'guest')).name, 'Owner Ode')
  assert.equal((await asks([run('guest', 5)], 'ana')).name, '', 'not one of the team')
  assert.equal((await asks([run('anon', 5)], 'ana')).name, '')
  assert.equal((await asks([run('gone', 5)], 'ana')).name, '', 'an account deleted since')
  assert.deepEqual(await asks([run('ben', 5, { tokenId: 't' })], 'ana'), { at: DAY + 5, name: 'Ben Ode', agent: true })
})

test('her own restore on another device is no news to her; the last one by someone else is', async () => {
  assert.equal(await asks([run('ana', 5)], 'ana'), null)
  assert.equal((await asks([run('ben', 5), run('owner', 7), run('ana', 9)], 'ana')).name, 'Owner Ode')
  assert.equal(await asks([run('ben', 5)], 'ana', 5), null, 'she has seen it')
})

test('whoever restored is told that it replaced what others did just before, and keeps the way to put back their own', () => {
  const alone = replacedNotice({ others: true })
  assert.deepEqual([alone.text, alone.line2, alone.visible], ['Changes other people made just before were replaced.', 'The slate as it was is in Versions.', true])
  // their own, made between the press and the answer (or somebody's: the page cannot tell)
  assert.equal(replacedNotice({ replaced: true }).text, 'Changes made just before were replaced.')
  // whichever is said first, what they can put back is up, and this comes after it
  const mine = restoredNotice({ changed: [{ id: 'a' }], added: [], removed: [] }, {}, 'ana')
  assert.deepEqual([mine.holds, mine.of, restoredNotice().holds], [true, 'ana', undefined])
  for (const both of [[mine, alone], [alone, mine]]) {
    const { shown, line } = both.reduce(nextNotice, { shown: { visible: false }, line: [] })
    assert.deepEqual([shown, line.map(({ text }) => text)], [mine, [alone.text]])
  }
  assert.equal(replacedNotice({ replaced: false }), null)
})

test('notes that only came back are said as that, to whoever has the slate open, and to whoever put them back', async () => {
  const text = 'Notes that were removed are back on this slate.'
  assert.equal(restoredNotice(null, null, null, true).text, text)
  const mine = restoredNotice({ changed: [{ id: 'a' }], added: [], removed: [] }, {}, 'ana', true)
  assert.deepEqual([mine.text, mine.line2, mine.holds], [text, "What you changed to a note isn't in it.", true])
  assert.equal(replacedNotice({ notesBack: true, others: true, replaced: true }), null, 'nothing was replaced')
  // of several versions put back meanwhile, all of them have to be that
  const one = (all, notesBack) => ({ all, at: all, notes: ['a'], removed: [], settings: [], ...(notesBack && { notesBack }) })
  assert.equal(restoredTogether([one(5, true), one(7, true)]).notesBack, true)
  assert.equal(restoredTogether([one(5, true), one(7, false)]).notesBack, undefined)
  assert.equal(restoredTogether([one(7, true)], false).notesBack, undefined, 'one of them is not known')
})
