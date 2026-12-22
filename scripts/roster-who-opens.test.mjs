// Who can open a student's slate while a school's roster changes teachers. Three rules, asked after every step:
//   1. Nobody opens a student's slate but the people rules 2 and 3 name, and nobody still on the roster loses one they
//      should have.
//   2. Someone who is not a student opens one only as that class's present teacher or co-teacher, or, for a slate in no
//      class, as present staff on that student's roster, or because the student named them. Whoever oversees the roster is
//      none of these. Worked out from the roster's own rows (staffWhoMay).
//   3. A teacher who left the roster opens none, however long ago they left and whatever else they were to the school.
//
// The sequences start from a school's database kept in fixtures/roster/school-starts.json, with what each person should
// have after each step (never edited by hand: a change there changes the question). The cases after them say what should
// be so in words: rules 2 and 3, and what each one says. On a real MongoDB.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { openReplicaSet, replicaSetUnavailable } from './mongo-replset.mjs'
import { RECORD, openSchool, rolesOf } from './fixtures/roster/who-opens.mjs'

const PORT = 'SLATEBOX_TEST_WORKSHOP_MONGO_PORT'
const skip = replicaSetUnavailable(PORT)
let mongo
before(async () => { if (!skip) mongo = await openReplicaSet(PORT) })
after(async () => { await mongo?.close() })

const openFrom = async (t, from) => {
  const db = mongo.client.db(`who_${randomUUID().slice(0, 8)}`)
  t.after(() => db.dropDatabase())
  return openSchool({ client: mongo.client, db, from })
}

/** Rules 2 and 3 now: ['Jordan left the roster and can open maya-own (EDIT)', ...]. everStaff: every name that was staff so far. */
async function staffWrong(school, everStaff, now) {
  const [staff, students, may] = [await school.staff(), await school.students(), await school.staffWhoMay()]
  for (const who of staff) everStaff.add(who)
  const wrong = []
  for (const [slate, { roles }] of Object.entries(now)) {
    for (const [who, role] of Object.entries(roles)) {
      if (students.has(who)) continue
      if (everStaff.has(who) && !staff.has(who)) wrong.push(`${who} left the roster and can open ${slate} (${role})`)
      else if (may[slate] && !may[slate].has(who)) wrong.push(`${who} can open ${slate} (${role}), and is not its class's teacher, nor staff on its student's roster, nor named on it`)
    }
  }
  return wrong
}

for (const [name, { from, steps, left: gone = [], goesTo = {} }] of Object.entries(RECORD.sequences)) {
  test(name, { skip }, async (t) => {
    const school = await openFrom(t, from)
    const wrong = []
    const everStaff = new Set([...(await school.staff()), ...gone])
    for (const [i, { do: step, opens: should }] of steps.entries()) {
      await school.step(step)
      const now = await school.opens()
      const at = `step ${i + 1} (${step}): `
      wrong.push(...(await staffWrong(school, everStaff, now)).map((one) => at + one))
      for (const slate of new Set([...Object.keys(should), ...Object.keys(now)])) {
        const has = now[slate]?.roles || {}
        const ought = rolesOf(should[slate])
        for (const who of new Set([...Object.keys(has), ...Object.keys(ought)])) {
          if ((has[who] || 'no') !== (ought[who] || 'no')) wrong.push(`${at}${who} opens ${slate} as ${has[who] || 'no'}, and should as ${ought[who] || 'no'}`)
        }
      }
    }
    const teachers = await school.teachers()
    for (const [id, who] of Object.entries(goesTo)) if (teachers[id] !== who) wrong.push(`at the end: ${id} is not ${who}'s`)
    assert.deepEqual(wrong, [])
  })
}

/** A case with no recorded answers: run(steps...) takes the steps, asks rules 2 and 3 after each, and answers what can be opened then. */
function newCase(name, from, body) {
  test(name, { skip }, async (t) => {
    const school = await openFrom(t, from)
    const wrong = []
    const everStaff = new Set(await school.staff())
    const run = async (...steps) => {
      let now
      for (const step of steps) {
        await school.step(step)
        now = await school.opens()
        wrong.push(...(await staffWrong(school, everStaff, now)).map((one) => `${step}: ${one}`))
      }
      return (who, slate) => now[slate]?.roles[who] || 'no'
    }
    /** what should be so: said with the others, so one run shows everything */
    const so = (ok, words) => { if (!ok) wrong.push(words) }
    await body({ school, run, so })
    assert.deepEqual(wrong, [])
  })
}

// The record of deleted slates keeps their ids for a year (deleted-slates/core.mjs), and the save log keeps ids and times.
const contentLeft = async (school, ids) => (await school.leftOf(ids)).filter((one) => !/^(deletedSlates|slateEvents) /.test(one))

newCase('one teacher on two rosters: leaving one ends that school\'s slates and none of the other\'s', 'school', async ({ school, run, so }) => {
  await run('artSync')
  await school.addSlate('nia-art', 'Nia', 'k-art')
  await school.addSlate('nia-own', 'Nia')
  await school.addSlate('maya-lab', 'Maya', 'p-lab')
  let role = await run('sync=sam')
  so(role('Jordan', 'nia-art') === 'EDIT', `Jordan still teaches Art, and opens nia-art as: ${role('Jordan', 'nia-art')}`)
  role = await run('samSignsIn', 'sync=sam', 'artSync')
  so((await school.teachers())['k-bio-3'] === 'Sam', 'Biology is not Sam\'s')
  const now = await school.opens()
  const more = (await school.listed('Jordan')).filter((slate) => !now[slate]?.roles.Jordan)
  so(!more.length, `Jordan's list of the team holds ${more.join(', ')}, which he cannot open`)
  so(role('Jordan', 'nia-art') === 'EDIT', `with Biology Sam's, Jordan opens nia-art as: ${role('Jordan', 'nia-art')}`)
  so(role('Sam', 'nia-art') === 'no' && role('Sam', 'nia-own') === 'no', 'Sam opens a slate of a student on the other roster')
  role = await run('artSync=-j1')
  so(role('Nia', 'nia-art') === 'EDIT' && role('Nia', 'nia-own') === 'EDIT', 'Nia lost her own slate')
})

newCase('a student\'s slate in a project their teacher made by hand: the teacher who left does not open it', 'school', async ({ school, run, so }) => {
  await school.addSlate('maya-lab', 'Maya', 'p-lab')
  so((await school.opens())['maya-lab'].roles.Jordan === 'EDIT', 'before anything, Jordan does not open maya-lab')
  const role = await run('sync=sam', 'sync=sam')
  so(role('Maya', 'maya-lab') === 'EDIT', 'Maya lost her own slate')
})

newCase('a student account no roster knows: unknown is no', 'school', async ({ school, so }) => {
  await school.rowTaken('Eli')
  await school.addSlate('eli-own', 'Eli')
  const now = await school.opens()
  so(now['eli-own'].roles.Eli === 'EDIT', 'Eli lost his own slate')
  so(!now['eli-own'].roles.Jordan, `Jordan opens eli-own as: ${now['eli-own'].roles.Jordan}`)
})

newCase('a roster that names nobody for a class: it waits, whole, and closes only when the roster drops it', 'school', async ({ school, run, so }) => {
  const role = await run('sync=nobody', 'confirm', 'sync=nobody', 'sweeps=40', 'sync=nobody')
  const { row, project } = await school.classNamed('k-bio-3')
  so(row && !row.archivedAt && project, 'the class closed though the roster still lists it')
  for (const [who, slate] of [['Maya', 'maya-essay'], ['Maya', 'maya-own'], ['Eli', 'eli-essay']]) so(role(who, slate) === 'EDIT', `${who}'s own ${slate} opens for them as: ${role(who, slate)}`)
  so(role('Eli', 'maya-essay') === 'READ', `a classmate reads maya-essay as: ${role('Eli', 'maya-essay')}`)
  await run('sync=nobody,-class:k-bio-3', 'confirm', 'sync=nobody,-class:k-bio-3', 'confirmGone', 'sweeps=32')
  const after = await school.classNamed('k-bio-3')
  so(!after.project && (!after.row || after.row.archivedAt), 'the class is still there a month after the roster dropped it')
})

newCase('a classmate reads a slate while its class waits, and no longer once the class is deleted', 'school', async ({ school, run, so }) => {
  let role = await run('sync=swap-gone', 'confirm', 'sync=swap-gone')
  so(role('Iris', 'maya-chem') === 'READ', `while the class waits, Iris opens maya-chem as: ${role('Iris', 'maya-chem')}`)
  role = await run('sync=swap-gone,-class:k-chem', 'confirm', 'sync=swap-gone,-class:k-chem', 'confirmGone', 'sweeps=32')
  so(!(await school.classNamed('k-chem')).project, 'the class is not deleted a month after')
  for (const who of ['Iris', 'Eli', 'Min', 'Admin', 'Tess']) so(role(who, 'maya-chem') === 'no', `with the class deleted, ${who} opens maya-chem as: ${role(who, 'maya-chem')}`)
})

newCase('a student who left: their slates open while a person has not said so, and 30 days after nothing of them is left', 'school', async ({ school, run, so }) => {
  const noah = await school.idOf('Noah')
  let role = await run('sync', 'sweeps=31')
  so(role('Maya', 'noah-essay') === 'READ', `while his account waits, Maya opens noah-essay as: ${role('Maya', 'noah-essay')}`)
  role = await run('confirmGone', 'cleanups=32')
  for (const slate of ['noah-essay', 'noah-own']) for (const who of ['Maya', 'Eli', 'Iris', 'Min', 'Jordan', 'Admin']) so(role(who, slate) === 'no', `after his 30 days, ${who} opens ${slate} as: ${role(who, slate)}`)
  const left = await contentLeft(school, [noah, 'noah-essay', 'noah-own', 'noah-trash'])
  so(!left.length, `still written after his 30 days: ${left.join(', ')}`)
})

const FILE = (n) => `2026/09/01/u_AAAAAAAAAAAAAAAAA_${String(n).padStart(17, 'B')}.png`
const BIO_GONE = 'sync=nobody,-class:k-bio-3'
const deleteBiology = ['sync=nobody', 'confirm', BIO_GONE, 'confirm', BIO_GONE, 'confirmGone', 'sweeps=32']

newCase('a class deleted for good: what no student touched goes to its departed teacher\'s Trash, the rest with the class', 'school', async ({ school, run, so }) => {
  // touched: a student edited it, commented on it or is named on it; what nobody can tell counts as touched
  await school.addSlate('alone', 'Jordan', 'k-bio-3')
  await school.addSlate('alone-saved-twice', 'Jordan', 'k-bio-3', {}, { saves: ['Jordan', 'Jordan'] })
  await school.addSlate('with-min', 'Jordan', 'k-bio-3', { Min: 'EDIT' }, { saves: ['Min'] })
  await school.addSlate('named', 'Jordan', 'k-bio-3', { Eli: 'EDIT' })
  await school.addSlate('edited', 'Jordan', 'k-bio-3', {}, { saves: ['Eli', 'Jordan'] })
  await school.addSlate('commented', 'Jordan', 'k-bio-3')
  await school.commentOn('commented', 'Maya')
  await school.addSlate('by-a-guest', 'Jordan', 'k-bio-3', {}, { saves: [{ visitor: 'v1' }] })
  await school.addSlate('log-gone', 'Jordan', 'k-bio-3', {}, { saves: null })
  await run(...deleteBiology)
  so(!(await school.classNamed('k-bio-3')).project, 'the class is not deleted a month after')
  const trash = await school.trashOf('Jordan')
  for (const slate of ['alone', 'alone-saved-twice', 'with-min']) so(trash.includes(slate), `${slate}, which no student touched, is not in Jordan's Trash`)
  for (const slate of ['named', 'jordan-group', 'edited', 'commented', 'by-a-guest', 'log-gone']) so(!trash.includes(slate), `${slate} is in Jordan's Trash`)
})

newCase('a class deleted after a student\'s account is: what that student touched is still touched', 'school', async ({ school, run, so }) => {
  // the account is gone by then, so nothing says any more that the editor was a student: unknown counts as touched
  await school.addSlate('alone', 'Jordan', 'k-bio-3')
  await school.addSlate('edited-by-noah', 'Jordan', 'k-bio-3', {}, { saves: ['Noah', 'Jordan'] })
  await school.addSlate('commented-by-noah', 'Jordan', 'k-bio-3')
  await school.commentOn('commented-by-noah', 'Noah')
  // only named: the name goes with the account, so the slate has to say so by itself from then on (a mark with no name)
  await school.addSlate('named-noah', 'Jordan', 'k-bio-3', { Noah: 'EDIT' })
  const noah = await school.idOf('Noah')
  await run('sync', 'confirmGone', 'cleanups=32')
  so(!(await school.userOf(noah)), 'Noah\'s account is not deleted, so this case shows nothing')
  const kept = JSON.stringify(await school.slateRow('named-noah'))
  so(!kept.includes(noah) && !kept.includes('Noah'), 'named-noah still holds the deleted student\'s id or name')
  await run(...deleteBiology)
  so(!(await school.classNamed('k-bio-3')).project, 'the class is not deleted a month after')
  const trash = await school.trashOf('Jordan')
  so(trash.includes('alone'), 'alone, which no student touched, is not in Jordan\'s Trash')
  for (const slate of ['edited-by-noah', 'commented-by-noah', 'named-noah']) so(!trash.includes(slate), `${slate} is in Jordan's Trash`)
})

newCase('a deleted class takes its slates\' uploaded files, comments, chat and versions with it', 'school', async ({ school, run, so }) => {
  await school.addSlate('lesson', 'Jordan', 'k-bio-3', { Eli: 'EDIT' }, { file: FILE(1) })
  await school.addSlate('lesson-shared', 'Jordan', 'k-bio-3', { Eli: 'EDIT' }, { file: FILE(2) })
  await school.addSlate('maya-copy', 'Maya', null, {}, { file: FILE(2) })
  for (const who of ['Jordan', 'Eli', 'Min']) await school.leaveOn('lesson', who)
  await run(...deleteBiology)
  so(school.files().length === 2, `with the class just deleted, the files are: ${school.files().join(', ')}`)
  // 30 days in the Trash, then the week a file waits
  const role = await run('cleanups=40')
  const left = await contentLeft(school, ['lesson', 'lesson-shared'])
  so(!left.length, `still stored: ${left.join(', ')}`)
  so(JSON.stringify(school.files()) === JSON.stringify([FILE(2)]), `the files left should be the one Maya's own slate shows, and are: ${school.files().join(', ') || 'none'}`)
  so(role('Maya', 'maya-copy') === 'EDIT', 'Maya lost her own slate')
})

newCase('a deleted student\'s slates take their uploaded files, comments, chat and versions with them', 'school', async ({ school, run, so }) => {
  const noah = await school.idOf('Noah')
  await school.addSlate('noah-photo', 'Noah', 'k-bio-3', { Maya: 'READ' }, { file: FILE(3) })
  for (const who of ['Maya', 'Jordan']) await school.leaveOn('noah-photo', who)
  await run('sync', 'confirmGone', 'cleanups=45')
  const left = await contentLeft(school, [noah, 'noah-photo', 'noah-essay', 'noah-own', 'noah-trash'])
  so(!left.length, `still stored: ${left.join(', ')}`)
  so(!school.files().length, `still stored: ${school.files().join(', ')}`)
})

// Each server keeps the rule's answers for a few seconds. One that asked just before the roster changed still has to close
// what is open there: within CLOSES_IN, with nothing else happening to the slate.
const CLOSES_IN = 5_000
for (const [what, change, lets, first = [], lost = null] of [
  ['the teacher leaves the roster', 'sync=sam', ['maya-essay', 'maya-own', 'maya-fair']],
  ['the teacher leaves one of their two rosters', 'sync=sam', ['maya-essay', 'maya-own', 'maya-fair'], ['artSync']],
  ['the class goes to another teacher', 'sync=swap', ['maya-essay']],
  // a lost message: the regular pass finds it, on a clock that runs a minute a look; the relay is told again
  ['the teacher leaves one of two rosters, the other server never hears of it', 'sync=sam', ['maya-essay', 'maya-own', 'maya-fair'], ['artSync'], 'notice'],
  ['the teacher leaves one of two rosters, the relay misses two messages', 'sync=sam', ['maya-essay', 'maya-own', 'maya-fair'], ['artSync'], 'relay'],
]) {
  newCase(`two servers: ${what}, and a canvas open on the other server closes`, 'school', async ({ school, run, so }) => {
    if (first.length) await run(...first)
    const other = school.otherServer()
    const open = {}
    for (const slate of lets) {
      so(await other.asks('Jordan', slate) === 'EDIT', `before, Jordan does not open ${slate} on the other server`)
      open[slate] = await other.follow('Jordan', slate, { lost })
    }
    // the other server's last answers are as fresh as can be when the roster changes: someone keeps opening pages there
    let busy = true
    const pages = (async () => { while (busy) { for (const slate of lets) await other.asks('Jordan', slate); await new Promise((go) => { setTimeout(go, 100) }) } })()
    await run(change)
    busy = false
    await pages
    const until = Date.now() + CLOSES_IN
    const still = () => Object.entries(open).flatMap(([slate, { state }]) => Object.entries(state).filter(([, on]) => on).map(([part]) => `${slate} ${part}`))
    while (still().length && Date.now() < until) {
      for (const one of Object.values(open)) await one.look()
      await new Promise((go) => { setTimeout(go, 500) })
    }
    for (const one of Object.values(open)) one.stop()
    so(!still().length, `${CLOSES_IN / 1000} seconds after, Jordan still has open: ${still().join(', ')}`)
  })
}

newCase('a list or an export of the team holds no student\'s slate its door would refuse', 'school', async ({ school, run, so }) => {
  const compare = async (when) => {
    const now = await school.opens()
    for (const who of ['Jordan', 'Ada', 'Tess', 'Sam']) {
      if (who === 'Sam' && !(await school.staff()).has('Sam')) continue
      const more = (await school.listed(who)).filter((slate) => !now[slate]?.roles[who])
      so(!more.length, `${when}: ${who}'s list holds ${more.join(', ')}, which they cannot open`)
    }
  }
  await compare('at the start')
  await run('sync=sam')
  await compare('with Jordan gone')
  await run('samSignsIn', 'sync=sam')
  await compare('with the class Sam\'s')
})

test('a door that works a team admin\'s right out on its own opens nothing', { skip }, async (t) => {
  const school = await openFrom(t, 'school')
  // Jordan teaches Maya now, so the shared rule lets him in; a plain true, which never asked it, does not
  assert.equal((await school.opens())['maya-own'].roles.Jordan, 'EDIT')
  assert.equal(await school.plainTrue('Jordan', 'maya-own'), null)
  assert.equal(await school.plainTrue('Ada', 'maya-own'), null)
})
