// Sign-in cards after a print dialog closes (server/roster/service.mjs cards, cardsPrinted, cardsNotPrinted; the Classes
// page's PrintQuestion). A print dialog closes the same way printed or cancelled, so nothing is replaced until the person
// says the print came back: until then the old card and the new one both work. Each print has its own id, and a student
// can have a few new cards waiting at once, from different people and classes: a yes to one print never stops a card
// on paper from a newer one, and a print whose card a newer one replaced says which students need theirs again.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { CARDS_WAITING_MAX } from '../web/app/server/roster/service.mjs'
import { PRINT_OPEN_RELOAD, goneNote, notPrintedNote, printOpenNote, printQuestion } from '../web/app/imports/ui/classes/school-signin.mjs'
import { ADMIN, feedWorld, rosterOf } from './fixtures/roster/school.mjs'

const as = (userId) => ({ kind: 'person', userId })
const parse = (link) => { const [, cardId, secret] = /\/c\/card\/([^#]+)#s=(.+)$/.exec(link); return { cardId, secret } }
const works = (w, card) => w.service.signInWithCard(parse(card.link)).then((out) => Boolean(out?.userId), () => false)
const maya = (print) => (print.cards || print).find((c) => c.studentId === 'u1')
const refusal = (promise) => promise.then(() => 'no refusal', (error) => error.code || error.error || error.message)

/** Biology: Jordan teaches it, Min (an aide) co-teaches it; Maya and Noah are in it. */
async function world() {
  const w = await feedWorld()
  const bio = await w.stores.classes.findOne({ externalId: 'k-bio-3' })
  w.bio = bio._id
  w.jordan = bio.teacherUserId
  w.min = (await w.stores.identities.findOne({ externalId: 'a1' })).userId
  // as the page prints: it answers each print first
  w.print = async (who, options = {}, classId = w.bio) => { const out = await w.service.cards(as(who), classId, { answerFirst: true, ...options }); w.tick(1000); return out }
  w.yes = (who, out, classId = w.bio) => w.service.cardsPrinted(as(who), classId, { printId: out.printId })
  w.no = (who, out, classId = w.bio) => w.service.cardsNotPrinted(as(who), classId, { printId: out.printId })

  w.asked = async (who, classId = w.bio) => (await w.service.listClasses(as(who))).classes.find((c) => c.classId === classId)?.openPrints || []
  w.ended = []
  w.io.endSessions = async (userId) => { w.ended.push(userId) }
  return w
}

test('a print that comes back replaces nothing by itself: both cards work, and the question waits for its printer, after a reload too', async () => {
  const w = await world()
  const first = await w.print(w.jordan)
  assert.equal(first.asks, undefined, 'a first card replaces nothing, so nothing is asked')
  assert.deepEqual(await w.asked(w.jordan), [])
  const again = await w.print(w.jordan)
  assert.equal(again.asks, true)
  assert.ok(again.printId)
  assert.equal(maya(again.cards).replaces, true)
  // the dialog closed (printed or cancelled): nothing was said yet
  assert.equal(await works(w, maya(first)), true, 'the old card still works')
  assert.equal(await works(w, maya(again)), true, 'the new card works beside it')
  assert.deepEqual(w.ended, [])
  // the page is read again (a reload): the question is still there, for Jordan only
  const asked = await w.asked(w.jordan)
  assert.equal(asked.length, 1)
  assert.equal(asked[0].printId, again.printId)
  assert.deepEqual(asked[0].waiting.map((s) => s.name).sort(), ['Maya', 'Noah'])
  assert.deepEqual(asked[0].gone, [])
  assert.deepEqual(await w.asked(w.min), [], 'Min did not print it')
})

test('"Yes" stops the old cards and signs out who used them; "No" stops the new ones and keeps the old', async () => {
  const w = await world()
  const first = await w.print(w.jordan)
  const lost = await w.print(w.jordan)
  assert.equal((await w.no(w.min, lost)).dropped, 0, 'only whoever printed it says it did not print')
  assert.equal(await works(w, maya(lost)), true)
  assert.equal((await w.no(w.jordan, lost)).dropped, 2)
  assert.equal(await works(w, maya(lost)), false, 'cards from the print that did not come back stop')
  assert.equal(await works(w, maya(first)), true, 'the old ones still work')
  assert.deepEqual(await w.asked(w.jordan), [])
  assert.deepEqual(w.ended, [])

  const printed = await w.print(w.jordan)
  const said = await w.yes(w.jordan, printed)
  assert.equal(said.replaced, 2)
  assert.equal(said.gone, undefined)
  assert.equal(await works(w, maya(printed)), true)
  assert.equal(await works(w, maya(first)), false, 'the old card stops')
  assert.equal(w.ended.length, 2, 'whoever signed in with an old card is signed out')
  assert.deepEqual(await w.asked(w.jordan), [])
  assert.equal((await w.yes(w.jordan, printed)).replaced, 0, 'said twice, nothing more')
})

test('one print at a time: the same person answers the print before, then prints again; another person may print meanwhile', async () => {
  const w = await world()
  await w.print(w.jordan)
  const open = await w.print(w.jordan)
  assert.equal(await refusal(w.print(w.jordan)), 'print_open')
  const said = await w.service.cards(as(w.jordan), w.bio, { answerFirst: true }).catch((error) => error)
  assert.equal(said.message, `Say first whether your last print for this class came back: answer "Did the new cards print?" on the class, or call classes.cardsPrinted with printId ${open.printId} and answer yes or no.`, 'for an agent or API caller: what to call, and the print')
  assert.deepEqual(said.details, { printId: open.printId })
  // the page shows its own words (printOpenNote, PRINT_OPEN_RELOAD), never this text
  assert.equal(printOpenNote('above'), 'Before you print again: did the last cards print? Answer above, then print.')
  assert.equal(printOpenNote('below'), 'Before you print again: did the last cards print? Answer below, then print.')
  assert.equal(PRINT_OPEN_RELOAD, 'Your last print is still open. Reload the page and answer the question about it, then print again.')
  assert.equal(await refusal(w.print(w.jordan, { studentId: 'u1' })), 'print_open', 'one student\'s card too')
  const theirs = await w.print(w.min, { studentId: 'u1' })
  assert.equal(theirs.asks, true, 'Min is not held up by Jordan\'s print')
  await w.yes(w.jordan, open)
  assert.equal((await w.print(w.jordan, { studentId: 'u2' })).asks, true, 'answered: Jordan prints again')
})

test('a page open from before cannot answer: its print goes through, and the question waits for the next load of the page', async () => {
  const w = await world()
  await w.print(w.jordan)
  // the page from before: a print whose window closed half way leaves new cards unanswered
  const stopped = await w.service.cards(as(w.jordan), w.bio, {})
  const again = await w.service.cards(as(w.jordan), w.bio, {})
  assert.ok(again.cards.length, 'not refused')
  // it says yes to its own print straight after it, as it did before
  assert.equal((await w.service.cardsPrinted(as(w.jordan), w.bio, { studentIds: again.cards.map((c) => c.studentId) })).replaced, 2)
  assert.equal(await works(w, maya(again)), true)
  // the page loaded again (a crashed window too): the stopped print is gone with the yes to the newer one; nothing traps
  assert.equal(await works(w, maya(stopped)), false)
  assert.deepEqual(await w.asked(w.jordan), [])
  // and a print left open while the page reloads is answered from the class
  const open = await w.print(w.jordan)
  assert.equal((await w.asked(w.jordan))[0].printId, open.printId)
  assert.equal((await w.no(w.jordan, open)).dropped, 2)
  assert.ok((await w.print(w.jordan)).asks)
})

test('one student\'s card: the question is about that student, by first name', async () => {
  const w = await world()
  await w.print(w.jordan)
  const one = await w.print(w.jordan, { studentId: 'u1' })
  const [asked] = await w.asked(w.jordan)
  assert.equal(asked.printId, one.printId)
  assert.deepEqual(asked.waiting, [{ studentId: 'u1', name: 'Maya' }])
  const words = printQuestion(asked)
  assert.equal(words.title, 'Did Maya\'s new card print?')
  assert.equal(words.text, 'Until you answer, both Maya\'s old and new card work. If you say yes, the old one stops, and anyone signed in with it is signed out.')
  assert.equal(words.yes, 'Yes, use the new card')
  assert.equal(words.no, 'No, keep the old card')
  assert.equal(notPrintedNote(1), 'The old card still works. The card from this print won\'t.')
  const many = printQuestion({ waiting: [{ name: 'Maya' }, { name: 'Noah' }] })
  assert.deepEqual(many, {
    title: 'Did the new cards print?',
    text: 'Until you answer, both the old and the new cards work. If you say yes, the old ones stop, and anyone signed in with one is signed out.',
    yes: 'Yes, use the new cards',
    no: 'No, keep the old cards',
  })
  assert.equal(notPrintedNote(2), 'The old cards still work. Cards from this print won\'t.')
})

for (const order of ['the first printer answers first', 'the second printer answers first']) {
  test(`two people print for the same student and neither answers at once (${order}): a card on paper always works`, async () => {
    const w = await world()
    const old = await w.print(w.jordan)
    const jordans = await w.print(w.jordan)
    const mins = await w.print(w.min)
    // both prints are on paper, neither answered: every card works
    for (const out of [old, jordans, mins]) assert.equal(await works(w, maya(out)), true)
    if (order === 'the first printer answers first') {
      assert.equal((await w.yes(w.jordan, jordans)).replaced, 2)
      assert.equal(await works(w, maya(old)), false, 'the card before both stops')
      assert.equal(await works(w, maya(jordans)), true, 'Jordan\'s handed-out cards work')
      assert.equal(await works(w, maya(mins)), true, 'Min\'s newer print still works too')
      assert.equal((await w.yes(w.min, mins)).replaced, 2)
      assert.equal(await works(w, maya(mins)), true)
      assert.equal(await works(w, maya(jordans)), false, 'Min\'s yes, to the newer print, stops the older one')
    } else {
      assert.equal((await w.yes(w.min, mins)).replaced, 2)
      assert.equal(await works(w, maya(mins)), true)
      assert.equal(await works(w, maya(jordans)), false, 'older than the print said yes to')
      // Jordan is told, at the question, which students need their card again
      const [asked] = await w.asked(w.jordan)
      assert.deepEqual(asked.waiting, [])
      assert.deepEqual(asked.gone.map((s) => s.name).sort(), ['Maya', 'Noah'])
      assert.equal(printQuestion(asked).yes, undefined, 'nothing to say yes to')
      assert.equal(printQuestion(asked).gone, 'Maya and Noah have a newer card, so the ones from this print don\'t work for them. The newer card works in all their classes. Print again only if they don\'t have it.')
      // and a yes from a page that still shows the question leaves the card that works alone
      const said = await w.yes(w.jordan, jordans)
      assert.equal(said.replaced, 0)
      assert.deepEqual(said.gone.map((s) => s.name).sort(), ['Maya', 'Noah'])
      assert.equal(await works(w, maya(mins)), true, 'Min\'s cards, on paper, still work')
      assert.deepEqual(await w.asked(w.jordan), [], 'answered')
    }
  })
}

test('a teacher of another class with the same student: a class print, then a one-student print elsewhere, then a yes to the first', async () => {
  const w = await world()
  // Maya is in Ada's science class too
  const roster = rosterOf()
  roster.enrollments.push({ externalId: 'e-x1', classId: 'k-sci7-1', userId: 'u1', role: 'student', primary: false, status: 'active' })
  await w.sync(roster)
  const sci = await w.stores.classes.findOne({ externalId: 'k-sci7-1' })
  assert.ok(sci.studentIds.includes('u1'))
  const ada = sci.teacherUserId
  const old = await w.print(w.jordan, { studentId: 'u1' })
  const classPrint = await w.print(w.jordan)
  const adas = await w.print(ada, { studentId: 'u1' }, sci._id)
  assert.equal(adas.asks, true)
  await w.yes(w.jordan, classPrint)
  assert.equal(await works(w, maya(classPrint.cards)), true)
  assert.equal(await works(w, adas.cards[0]), true, 'Ada\'s newer card keeps working')
  assert.equal(await works(w, maya(old.cards)), false)
  assert.equal((await w.asked(ada, sci._id)).length, 1, 'Ada is still asked about hers')
})

test('a print nobody answered, by a teacher who left: the new teacher is told, and their print and yes stop it', async () => {
  const w = await world()
  await w.print(w.min)
  const loose = await w.print(w.jordan)
  const roster = rosterOf({ users: (u) => u.externalId !== 't1', enrollments: (e) => e.userId !== 't1' })
  roster.users.push({ externalId: 't9', role: 'teacher', first: 'Sam', last: 'Ortiz', email: 't9@mvsd.example', grades: [], orgIds: ['s2'], status: 'active' })
  roster.enrollments.push({ externalId: 'e-t9', classId: 'k-bio-3', userId: 't9', role: 'teacher', primary: true, status: 'active' })
  await w.leave(roster)
  await w.stores.users.insertOne({ _id: 'sam', profile: { firstName: 'Sam', lastName: 'Ortiz' }, emails: [{ address: 't9@mvsd.example', verified: true }] })
  await w.stores.identities.updateOne({ externalId: 't9' }, { $set: { userId: 'sam', linkedAt: new Date(w.at()) } })
  await w.sync(roster)
  const seen = (await w.service.listClasses(as('sam'))).classes.find((c) => c.classId === w.bio)
  assert.equal(seen.cardsBefore, 2, 'Jordan\'s cards waiting to be said printed are cards from before')
  assert.equal(await works(w, maya(loose.cards)), true)
  const fresh = await w.print('sam', { before: true })
  assert.equal(fresh.cards.length, 2)
  await w.yes('sam', fresh)
  assert.equal(await works(w, maya(loose.cards)), false, 'Jordan\'s unanswered card stops')
  assert.equal(await works(w, maya(fresh.cards)), true)
  assert.equal((await w.service.listClasses(as('sam'))).classes.find((c) => c.classId === w.bio).cardsBefore, 0)
})

test(`a page open from before prints more than ${CARDS_WAITING_MAX} times and never answers: it is never refused, and the list stays at the limit`, async () => {
  const w = await world()
  await w.service.cards(as(w.jordan), w.bio, {})
  const prints = []
  for (let i = 0; i < CARDS_WAITING_MAX + 3; i += 1) { prints.push(await w.service.cards(as(w.jordan), w.bio, {})); w.tick(1000) }
  assert.equal(prints.length, CARDS_WAITING_MAX + 3, 'never refused')
  const row = await w.stores.identities.findOne({ externalId: 'u1' })
  assert.equal(row.cardsWaiting.length, CARDS_WAITING_MAX)
  assert.equal(await works(w, maya(prints.at(-1))), true, 'the newest works')
  assert.equal(await works(w, maya(prints[0])), false, 'the oldest past the limit stopped')
})

test('two first prints for a student at the same moment: one becomes the card, the other waits and is asked about', async () => {
  const w = await world()
  const [a, b] = await Promise.all([w.service.cards(as(w.jordan), w.bio, { studentId: 'u1', answerFirst: true }), w.service.cards(as(w.min), w.bio, { studentId: 'u1', answerFirst: true })])
  assert.equal(await works(w, a.cards[0]), true)
  assert.equal(await works(w, b.cards[0]), true, 'neither print is dead')
  assert.equal([a, b].filter((out) => out.asks).length, 1, 'the one that waits is asked about')
})

test('a student who is deleted or taken out: their waiting cards go with the card that works', async () => {
  const w = await world()
  await w.print(w.jordan)
  await w.print(w.jordan)
  const before = await w.stores.identities.findOne({ externalId: 'u1' })
  assert.equal(before.cardsWaiting.length, 1)
  await w.service.deleteStudent(ADMIN, w.connectionId, 'u1')
  const after = await w.stores.identities.findOne({ externalId: 'u1' })
  assert.equal(after.tombstone, true)
  for (const field of ['cardHash', 'cardNext', 'cardsWaiting', 'cardsDropped']) assert.equal(after[field], undefined, field)
})

test(`a student may have ${CARDS_WAITING_MAX} new cards waiting: past that the oldest stops, whoever printed it, nobody is refused, and its printer is told`, async () => {
  const w = await world()
  await w.print(w.jordan)
  const row = await w.stores.identities.findOne({ externalId: 'u1' })
  const others = (by, from) => Array.from({ length: CARDS_WAITING_MAX }, (_, i) => ({ printId: `p${i}`, classId: i === 0 ? w.bio : 'elsewhere', hash: `h${i}`, at: new Date(from + i), by: by(i) }))
  assert.equal(CARDS_WAITING_MAX, 12, 'enough for a secondary student\'s teachers')
  // full, the oldest Jordan's own from a class Maya has left: Jordan is not refused, and nothing is left to answer
  await w.stores.identities.updateOne({ _id: row._id }, { $set: { cardsWaiting: others((i) => (i === 0 ? w.jordan : `t-${i}`), 1).map((c, i) => (i === 0 ? { ...c, classId: 'left' } : c)) } })
  const through = await w.print(w.jordan, { studentId: 'u1' })
  assert.equal(through.asks, true, 'not refused')
  assert.ok(!(await w.stores.identities.findOne({ _id: row._id })).cardsWaiting.some((card) => card.printId === 'p0'), 'the oldest went')
  await w.yes(w.jordan, through)
  // full, all of them other people's: the oldest stops, and whoever printed it is told at their question
  await w.stores.identities.updateOne({ _id: row._id }, { $set: { cardsWaiting: others((i) => (i === 0 ? w.min : `t-${i}`), 1) } })
  const mine = await w.print(w.jordan, { studentId: 'u1' })
  const now = (await w.stores.identities.findOne({ _id: row._id })).cardsWaiting
  assert.equal(now.length, CARDS_WAITING_MAX)
  assert.ok(!now.some((card) => card.printId === 'p0'), 'the oldest went')
  assert.ok(now.some((card) => card.printId === mine.printId))
  const [asked] = await w.asked(w.min)
  assert.equal(asked.printId, 'p0')
  assert.deepEqual(asked.gone, [{ studentId: 'u1', name: 'Maya' }])
  assert.equal(goneNote(asked.gone), 'Maya has a newer card, so the one from this print doesn\'t work. The newer card works in all of Maya\'s classes. Print again only if Maya doesn\'t have it.')
  // Min's "Got it" clears it
  await w.service.cardsNotPrinted(as(w.min), w.bio, { printId: 'p0' })
  assert.deepEqual(await w.asked(w.min), [])
})

test('a row from before prints had ids (one waiting card, cardNext): it still signs in, and a page from before still says yes to it', async () => {
  const w = await world()
  const old = await w.print(w.jordan, { studentId: 'u1' })
  const fresh = await w.print(w.jordan, { studentId: 'u1' })
  // as the release before wrote it
  const row = await w.stores.identities.findOne({ externalId: 'u1' })
  const [card] = row.cardsWaiting
  await w.stores.identities.updateOne({ _id: row._id }, { $set: { cardNext: { hash: card.hash, at: card.at, by: card.by } }, $unset: { cardsWaiting: '' } })
  assert.equal(await works(w, fresh.cards[0]), true)
  assert.deepEqual(await w.asked(w.jordan), [], 'no print id: nothing to ask about')
  assert.equal((await w.service.cardsPrinted(as(w.jordan), w.bio, { studentIds: ['u1'] })).replaced, 1)
  assert.equal(await works(w, fresh.cards[0]), true)
  assert.equal(await works(w, old.cards[0]), false)
  assert.equal(await refusal(w.service.cardsPrinted(as(w.jordan), w.bio, {})), 'invalid_request', 'a print or students are named')
  // without a print id, never another person's card: Min's print stays waiting, Jordan's yes confirms Jordan's own
  const theirs = await w.print(w.min, { studentId: 'u1' })
  const mine = await w.print(w.jordan, { studentId: 'u1' })
  assert.equal((await w.service.cardsPrinted(as(w.jordan), w.bio, { studentIds: ['u1'] })).replaced, 1)
  assert.equal(await works(w, mine.cards[0]), true)
  assert.equal(await works(w, theirs.cards[0]), false, 'older than Jordan\'s, so it stops, and Min is told')
  assert.deepEqual((await w.asked(w.min))[0].gone, [{ studentId: 'u1', name: 'Maya' }])
  const later = await w.print(w.min, { studentId: 'u1' })
  assert.equal((await w.service.cardsPrinted(as(w.jordan), w.bio, { studentIds: ['u1'] })).replaced, 0, 'Min\'s newer card is not Jordan\'s to confirm')
  assert.equal(await works(w, later.cards[0]), true)
})

test('the page: a print never says yes by itself; the question is asked, and reprinting waits for its answer', () => {
  const page = readFileSync(new URL('../web/app/imports/ui/pages/Classes.jsx', import.meta.url), 'utf8')
  const run = page.slice(page.indexOf('async function printRun('), page.indexOf('function PrintQuestion('))
  assert.ok(run.length > 100)
  assert.deepEqual(run.match(/classes\.cardsPrinted'[^)]*/g), ["classes.cardsPrinted', { classId, printId: out.printId, answer: 'no' }"], 'printRun never says yes: only no, for a print that stopped')
  assert.match(run, /classes\.cardsPrinted', \{ classId, printId: out\.printId, answer: 'no' \}/, 'a print that stopped half way drops its new cards')
  assert.match(page, /classes\.cardsPrinted', \{ classId: cls\.classId, printId \}/)
  assert.match(page, /<PrintQuestion key=\{p\.printId\}/)
  assert.match(page, /role="status"/)
  assert.equal((page.match(/disabled=\{asking\}/g) || []).length, 3, 'the three ways to print wait for the answer')
  assert.match(page, /classes\.cards', \{ classId: cls\.classId, answerFirst: true, \.\.\.args \}/, 'the page answers first')
  // a refused or stopped print reads the class again too, so its question shows (another tab's print)
  const from = page.indexOf('  const run = async (fn) => {')
  const runs = page.slice(from, page.indexOf('\n  }\n', from) + 4).trimEnd()
  // a print refused for an open one: the page's own words, never the server's, and the question gets the focus
  assert.match(runs, /if \(error\?\.error === 'print_open'\) \{\n\s+refusal = \{ printId: [^\n]+\}\n\s+setAsked\(refusal\.printId \|\| null\)\n\s+\} else setProblem/)
  // its words only once the class is read again, so the reload words never show first
  assert.match(runs, /if \(open\) await load\(\)\n\s+await onChanged\(\)\n\s+if \(refusal\) setRefused\(refusal\)\n\s+\}$/)
  assert.match(page, /\? printOpenNote\('above'\) : PRINT_OPEN_RELOAD\}/)
  assert.ok(page.indexOf('<PrintQuestion key=') < page.indexOf('data-print-open='), 'the question is above the words that say "above"')
  assert.match(runs, /catch \(error\) \{[\s\S]*\}\n[\s\S]*if \(open\) await load\(\)\n\s+await onChanged\(\)/, 'the class is read again after a refused or stopped print too')
})
