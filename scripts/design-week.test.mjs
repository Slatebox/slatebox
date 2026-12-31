// The plan of a week from finished templates: practice times, a class with its hours, the courses of a center. Every day, time and name they
// gave stands on it, a day with nothing on it says so, and a group has one color all week, on paper and on a phone.
import assert from 'node:assert/strict'
import test from 'node:test'
import './fixtures/studio-on.mjs'
import { cardOf } from './fixtures/design-ready/open-parts.mjs'
import { CASES as BOARD } from './fixtures/design-ready/week/board.cases.mjs'
import { CASES as LEAVES } from './fixtures/design-ready/week/leaves.cases.mjs'
import { CASES as LINE } from './fixtures/design-ready/week/line.cases.mjs'
import { WEEK } from './fixtures/design-ready/art/week-words.mjs'
import { designContext } from '../web/app/server/exec/design-draft.mjs'
import { designOf } from '../web/app/imports/api/common/design/request.mjs'
import { groupsOf, shared } from '../web/app/server/design/ready/art/week.mjs'
import { rowsOf } from '../web/app/server/design/ready/templates/week/board.mjs'
import { fillTool } from '../web/app/server/design/ready/ask.mjs'
import { byRule, complete } from '../web/app/server/design/ready/complete.mjs'
import { TEMPLATES } from '../web/app/server/design/ready/index.mjs'
import { IN_USE, inUse } from '../web/app/server/design/ready/in-use.mjs'
import { checkContent, factFault } from '../web/app/server/design/ready/guard.mjs'
import { kindById, kindFor } from '../web/app/server/design/ready/kinds.mjs'
import { byHand, countsTo24, daysSaid, hourOf, numbersSaid, tellsAWeek } from '../web/app/server/design/ready/said.mjs'
import { checkOf } from '../web/app/server/design/ready/lib/check.mjs'
import { FAMILIES } from '../web/app/server/design/ready/lib/families.mjs'
import { fill } from '../web/app/server/design/ready/lib/fill.mjs'
import { makeReady, servedBy } from '../web/app/server/design/ready/make.mjs'
import { designConfig } from '../web/app/server/design/config.mjs'
import { checkAnswer, isCheck } from './fixtures/design-ready/check.mjs'

const NOW = new Date('2026-12-27T12:00:00Z'), KIND = kindById('timetable'), ALL = { 'week/board': BOARD, 'week/leaves': LEAVES, 'week/line': LINE }
const load = async (id) => (await import(`../web/app/server/design/ready/templates/${id}.mjs`)).default, designFor = (text, label = 'schedule') => designContext(designOf(label), text, { nodes: [] }, NOW)
const wordsOf = (made) => made.pages.flatMap(({ notes }) => notes.map(({ text }) => text ?? '')).join('\n').replace(/\s+/g, ' '), textOf = (v) => (typeof v === 'string' ? v : v?.text ?? null)
const each = async (see) => { for (const [id, cases] of Object.entries(ALL)) for (const [name, one] of Object.entries(cases)) await see(fill(await load(id), one.content, one), one, `${id} ${name}`) }

test('three looks, each on a wide page and an upright one, on Letter and A4, and on a phone', () => {
  const mine = TEMPLATES.filter(({ family }) => family === 'week')
  assert.deepEqual(mine.map(({ id }) => id), Object.keys(ALL))
  for (const { id, sizes, kinds } of mine) assert.deepEqual([sizes, kinds], [['wide11', 'a4wide', 'letter', 'a4', 'story'], ['timetable']], id)
})
test('every word they gave stands on it: each day, each time, who leads it and where, and what they ask of people', async () => {
  await each((made, { content }, at) => {
    const on = wordsOf(made), one = [content.host, content.title, content.line, content.when, content.place, content.notes, content.reach]
    for (const text of [...one, ...content.days.flatMap(({ day, more, items }) => [day, more, ...items.flatMap(({ time, name, who, where }) => [time, name, who, where])])].map(textOf).filter(Boolean)) assert.ok(on.includes(text), `${at}: ${text}`)
  })
})
test('each thing stands as often as it takes place, on the day it is on', async () => {
  await each((made, { content }, at) => {
    const notes = made.pages.flatMap((page) => page.notes), rows = /board/.test(at) && !rowsOf(content.days).hours
    content.days.forEach(({ items }, i) => items.forEach((item, k) => assert.equal(notes.filter(({ id }) => id === `d${i + 1}_${k + 1}_${rows ? 'time' : 'name'}`).length, 1, `${at}: ${item.name} on ${i + 1}`)))
  })
})
test('a day with nothing on it says so, in their words or in ours; what they said of another day stands under its things', async () => {
  const days = [{ day: 'Monday', items: [{ time: '4 pm', name: 'Juniors' }, { time: '5 pm', name: 'Seniors' }], more: 'Bring your fins' }, { day: 'Tuesday', items: [] }, { day: 'Wednesday', items: [{ time: '4 pm', name: 'Juniors' }], more: null }, { day: 'Thursday', items: [], more: 'The pool is closed' }]
  for (const id of Object.keys(ALL)) for (const size of ['wide11', 'letter', 'story']) {
    const on = wordsOf(fill(await load(id), { ...WEEK.swim, days }, { size }))
    assert.ok(on.includes('Bring your fins') && on.includes('The pool is closed'), `${id} ${size}`)
    if (size !== 'story' || id !== 'week/board') assert.ok(on.includes('Nothing planned'), `${id} ${size}`)
  }
})
test('a group has one color all week, and five are the most; a class with ten subjects has none', async () => {
  assert.deepEqual(groupsOf(WEEK.swim.days), ['minnows', 'juniors', 'seniors'])
  assert.deepEqual(groupsOf(WEEK.class.days), [])
  await each((made, { content }, at) => {
    if (content !== WEEK.swim) return
    const colorOf = new Map(), notes = made.pages.flatMap((page) => page.notes)
    if (/board/.test(at)) return assert.equal(new Set(notes.filter(({ id }) => /^row\d_name$/.test(id)).map(({ style }) => style.backgroundColor)).size, 3, at)
    content.days.forEach(({ items }, i) => items.forEach(({ name }, k) => { const card = notes.find(({ id }) => id === `d${i + 1}_${k + 1}_card`).style.backgroundColor; assert.equal(colorOf.get(name) ?? card, card, `${at}: ${name}`); colorOf.set(name, card) }))
    assert.equal(new Set(colorOf.values()).size, 3, at)
  })
})
test('as a table: a row for each group, or for each hour where no name comes again', () => {
  assert.deepEqual(rowsOf(WEEK.swim.days).rows.map(({ name, cells }) => [name, cells.map((all) => all.length)]), [['Minnows', [1, 0, 1, 0, 0]], ['Juniors', [1, 0, 1, 0, 1]], ['Seniors', [0, 1, 1, 0, 1]]])
  assert.deepEqual([rowsOf(WEEK.class.days).hours, rowsOf(WEEK.class.days).rows.map(({ name }) => name)], [true, ['8:15', '9:00', '10:15', '12:30', '1:45']])
})
test('days over the pages of a phone: in their order, none twice, about as full', () => {
  assert.deepEqual(shared([1, 2, 3, 4, 5], 3, () => 6, 4), [[1], [2, 3], [4, 5]])
  assert.deepEqual(shared([1, 2, 3], 2, () => 1), [[1, 2], [3]])
  assert.deepEqual(shared([1, 2], 5, () => 1), [[1], [2]])
})
test('every page is whole: nothing lies on another, nothing too small or too pale, no empty field', async () => {
  await each((made, one, at) => made.pages.forEach((page, i) => assert.deepEqual(checkOf(page, made.c, made.page, null), [], `${at} ${i + 1}`)))
})
test('on paper nothing is under 8 points, and no time, name, group or day under 9', async () => {
  await each((made, { size }, at) => {
    if (size === 'story') return
    for (const { notes } of made.pages) for (const note of notes) if (note.words) assert.ok(note.size * 0.75 >= (/^(?:d\d+_\d+_(?:name|time)|row\d+|day\d+)$/.test(note.id) ? 9 : 8), `${at}: ${note.text} ${(note.size * 0.75).toFixed(2)} pt`)
  })
})
test('a time never breaks before its "pm": it stands on one line, or goes on behind its dash', async () => {
  await each((made, one, at) => { for (const { notes } of made.pages) for (const { id, text, rows } of notes) if (/_time$/.test(id) || (/^row\d+$/.test(id) && /^\d/.test(text))) assert.ok(rows.length === 1 || (rows.length === 2 && /–\n/.test(text)), `${at}: ${JSON.stringify(text)} on ${rows.length} lines`) })
})
test('the words are as large as their fields let them be, and the fields reach down to what stands under them', async () => {
  await each((made, { size, content }, at) => {
    if (size === 'story') return
    const { notes } = made.pages.at(-1), fields = notes.filter(({ part }) => part === 'Field' || part === 'Card' || part === 'Day'), foot = notes.filter(({ id }) => id === 'notes' || id === 'reach').map(({ ink }) => ink.y)
    if (!/line/.test(at)) assert.ok(Math.max(...fields.map(({ y, h }) => y + h)) > Math.min(made.page.height, ...foot) - made.page.height * 0.075, `${at}: an empty strip`)
    if (content === WEEK.few) for (const note of notes) if (/^d\d_\d_name$/.test(note.id)) assert.ok(note.size >= 24, `${at}: ${note.text} ${note.size}`)
  })
})
test('a room that is called what is on in it is said once', async () => {
  await each((made, { content }, at) => { if (content === WEEK.class) assert.equal(made.pages.flatMap(({ notes }) => notes).filter(({ text }) => text === 'Library').length, 1, at) })
})
test('on a phone what is on and when is read without holding it closer: 12 of its 390 points at least', async () => {
  await each((made, one, at) => { if (one.size === 'story') for (const { notes } of made.pages) for (const note of notes) if (/^d\d_\d+_(?:name|time)$/.test(note.id)) assert.ok((note.size * 390) / 1080 > 12, `${at}: ${note.text} ${((note.size * 390) / 1080).toFixed(1)}`) })
})
test('nothing named yet: three days that say what goes there, plainly ours; a day they named stays theirs, and none is added', () => {
  const design = designFor('a class schedule for our swim school'), made = (words) => complete(words, { design, kind: KIND, family: 'week', lang: 'en', now: NOW, samples: false }), out = made(byRule(design, KIND, 'week'))
  assert.equal(out.days.length, 3)
  assert.ok(out.days.every(({ day, items }) => day.sample && items.every(({ time, name }) => time.sample && name.sample)))
  const theirs = made({ title: 'Swim School', days: [{ day: 'Monday', items: [{ time: '4 pm', name: 'Juniors' }, { name: '' }] }, { day: 'Friday', items: [], more: 'No practice' }, { day: '', items: [] }] })
  assert.deepEqual(theirs.days.map(({ day, more, items }) => [day, more, items.length]), [['Monday', null, 1], ['Friday', 'No practice', 0]])
})
test('the agent is asked for every part, and for no day they did not name', () => {
  const { words } = fillTool('week').parameters.properties
  assert.deepEqual(Object.keys(words.properties), Object.keys(FAMILIES.week.parts))
  assert.match(words.properties.days.description, /never a day they did not name/)
})
test('the times, days and groups nobody said yet are named by the Download card', async () => {
  const design = designFor('a class schedule for our swim school'), out = complete(byRule(design, KIND, 'week'), { design, kind: KIND, family: 'week', lang: 'en', now: NOW, samples: false })
  for (const id of Object.keys(ALL)) for (const size of ['wide11', 'letter', 'story']) assert.match(cardOf(fill(await load(id), out, { size }), 'Week') ?? '', /still stand-ins\.$/, `${id} ${size}`)
})
test('not in use yet: such a request goes the way it goes today; switched on, it opens on the page of its kind, and on a phone when they ask for one', () => {
  const words = 'a class schedule for our swim school', was = IN_USE.timetable
  assert.equal(inUse('timetable'), false)
  assert.ok(!servedBy(designFor(words)))
  try {
    IN_USE.timetable = true
    for (const [text, page] of [[words, '11 x 8.5 inches'], [`${words}, letter, upright, 8.5 x 11 inches`, '8.5 x 11 inches'], [`${words} for a phone, 1080 x 1920`, null]]) { const made = servedBy(designFor(text)); assert.deepEqual([made?.kind.id, made?.offered.length], ['timetable', 3], text); if (page) assert.equal(made.page.said, page, text) }
    for (const text of ['a practice schedule for the Harbor Swim Club', 'a schedule for our summer camp week', 'a work schedule for my cafe staff, Monday to Friday', 'horario de entrenamientos del club', 'Trainingsplan für unseren Verein', 'planning des cours de danse']) assert.equal(servedBy(designFor(text))?.kind.id, 'timetable', text)
    // (what is no week, and what they asked for by another name)
    for (const [text, kind] of [['a game schedule for our soccer team, 10 games', null], ['a practice and game schedule for our soccer season', null], ['a bus schedule sign', null], ['a payment schedule for our tenants', null], ['a poster with our weekly class schedule', 'poster'], ['a flyer for our swim lessons with the schedule', 'event-flyer']]) assert.equal(servedBy(designFor(text))?.kind.id ?? null, kind, text)
  } finally { IN_USE.timetable = was }
  for (const text of ['a practice schedule for the Harbor Swim Club', 'a class schedule for our swim school', 'emploi du temps de la classe']) for (const label of ['schedule', 'program', 'design']) assert.ok(!servedBy(designFor(text, label)), `${label}: ${text}`)
})

// ---- days, hours and names as people write them ---------------------------------------------------------------------------------

const ok = (words, texts, week) => { const design = designFor(words); return texts.filter((text) => factFault(text, { design, week })) }
test('a day or a time of theirs written out is theirs: spans, short names in five languages, letters of a college, a slip of the pen', () => {
  for (const [words, texts] of [
    ['juniors 6-7:30 on monday', ['6-7:30', '6–7:30', '6:00 to 7:30', '7:30']], ['juniors monday 6:00-7:30pm', ['6:00 – 7:30 pm']], ['juniors monday 5:30-7', ['5:30 – 7:00']],
    ['yoga mon-fri 9am', ['Mon–Fri', 'Monday to Friday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']], ['MWF 9am algebra, TR 11am biology', ['Monday', 'Tuesday', 'Thursday']], ['swim tuesday thrusday 4pm', ['Thursday']],
    ['Turnen Mo + Do 17 Uhr, Sa frei', ['Montag', 'Donnerstag', 'Samstag']], ['Turnen Montag bis Freitag 17 Uhr', ['Dienstag', 'Montag bis Freitag']], ['natación lun y mie 16h', ['Lunes', 'Miércoles', '16 h']], ['danse lun. et mer. 17h', ['Lundi', 'Mercredi', '17 h']], ['natação seg e qua 14h, sexta livre', ['Segunda-feira', 'Quarta-feira', 'Sexta-feira']],
  ]) assert.deepEqual(ok(words, texts, true), [], words)
  // (on the plan of a week "daily" is every one of its days; on a flyer it is not)
  for (const [words, texts] of [['yoga every weekday 9am', ['Weekdays', 'Monday to Friday', 'Wednesday']], ['chess daily 4pm', ['Every day', 'Monday', 'Sunday']], ['yoga weekends 9', ['Saturday', 'Weekend']]]) assert.deepEqual(ok(words, texts, true), [], words)
  assert.deepEqual(ok('chess daily 4pm', ['Monday']), ['Monday'])
  // and a day or a time they never gave is not
  for (const [words, texts] of [['yoga mon-fri 9am', ['Saturday', '9:30', '10 am']], ['yoga mon/wed 5 pm', ['Tuesday']], ['every weekday 9', ['Sunday']], ['Turnen Mo + Do 17 Uhr', ['Dienstag', 'Freitag']], ['do what you can, so we all swim at 5', ['Donnerstag', 'Sonntag']], ['juniors 6-7:30 on monday', ['6:45', '8']]]) assert.deepEqual(ok(words, texts, true), texts, words)
  assert.deepEqual([...daysSaid('fri to mon')].sort(), [0, 1, 5, 6])
  assert.deepEqual([...numbersSaid('a hundred and fifty dollars, twenty-five kids and three coaches')].sort((a, b) => a - b), [3, 25, 150])
})
test('a day of theirs that got no place, and a time that stands at another day, are sent back', () => {
  const check = (words, days) => checkContent({ title: 'Swim', days: days.map(([day, time, name]) => ({ day, items: time ? [{ time, name }] : [] })) }, 'week', { design: designFor(words), foreign: false, lang: 'en', kind: '' })
  assert.deepEqual(check('swim mon-fri 9am', [['Monday', '9 am', 'Swim'], ['Tuesday', '9 am', 'Swim'], ['Thursday', '9 am', 'Swim'], ['Friday', '9 am', 'Swim']]).missing.map(({ said }) => said), ['Wednesday'])
  const swapped = check('monday 4pm guppies, wednesday 6pm sharks', [['Monday', '6 pm', 'Guppies'], ['Wednesday', '4 pm', 'Sharks']])
  assert.deepEqual(swapped.bad.map(({ part }) => part), ['days.0.items.0.time', 'days.1.items.0.time'])
  // (their words leave a doubt, or it is right: nothing is sent back)
  for (const [words, days] of [['monday 4pm guppies, wednesday 6pm sharks', [['Monday', '4 pm', 'Guppies'], ['Wednesday', '6 pm', 'Sharks']]], ['5pm swim mon, wed, fri; 6pm tue', [['Monday', '5 pm', 'Swim'], ['Tuesday', '6 pm', 'Swim'], ['Wednesday', '5 pm', 'Swim'], ['Friday', '5 pm', 'Swim']]], ['mon 4pm swim, mon and wed 5pm dive', [['Monday', '5 pm', 'Dive'], ['Wednesday', '5 pm', 'Dive']]]]) assert.deepEqual(check(words, days).bad, [], words)
})
const whole = (words, content, lang = 'en') => complete({ title: 'Week', ...content }, { design: designFor(words), kind: KIND, family: 'week', lang, now: NOW, samples: false })
test('what they gave stays: a day without a name for what is on, an hour without one, opening hours; and a thing without its hour says so', () => {
  const seen = (d) => d.days.map(({ day, items }) => [textOf(day), ...items.map(({ time, name }) => `${time?.pen ? '____' : time?.sample ? '[time]' : textOf(time) ?? '-'} ${name?.sample ? '[name]' : textOf(name)}`)])
  assert.deepEqual(seen(whole('classes tuesday 9 am - 8 pm', { days: [{ day: 'Tuesday', items: [{ time: '9 am – 8 pm' }] }] })), [['Tuesday', '9 am – 8 pm [name]']])
  assert.deepEqual(seen(whole('class schedule, tuesday and saturday', { days: [{ day: 'Tuesday', items: [] }, { day: 'Saturday', items: [] }] })), [['Tuesday', '[time] [name]'], ['Saturday', '[time] [name]']])
  assert.deepEqual(seen(whole('library opening hours this week, mon 9-5, wed closed', { days: [{ day: 'Monday', items: [{ time: '9–5' }] }, { day: 'Wednesday', items: [], more: 'closed' }] })), [['Monday', '9–5 Open'], ['Wednesday']])
  const later = whole('yoga tues & thurs, times to come', { days: [{ day: 'Tuesday', items: [{ name: 'Yoga' }] }, { day: 'Thursday', items: [{ name: 'Yoga' }] }] }), none = whole('monday math and art, tuesday gym', { days: [{ day: 'Monday', items: [{ name: 'Math' }, { name: 'Art' }] }, { day: 'Tuesday', items: [{ name: 'Gym' }] }] })
  // (times that are to come are written in on the printed page: a line, and no word that says "Time". One they forgot is named)
  assert.deepEqual(seen(later), [['Tuesday', '____ Yoga'], ['Thursday', '____ Yoga']])
  assert.deepEqual(seen(whole('monday math at 9 and art', { days: [{ day: 'Monday', items: [{ time: '9', name: 'Math' }, { name: 'Art' }] }] })), [['Monday', '9 Math', '[time] Art']])
  assert.deepEqual([seen(none), none.unsaid.length], [[['Monday', '- Math', '- Art'], ['Tuesday', '- Gym']], 1])
  assert.equal(later.unsaid, undefined)
})
test('the Download card names a time they forgot and no line that is to be written on, and no field of the table is empty where a thing has no hour', async () => {
  const forgot = whole('yoga tues at 6 & thurs', { host: 'Hill Street Studio', days: [{ day: 'Tuesday', items: [{ time: '6', name: 'Yoga' }] }, { day: 'Thursday', items: [{ name: 'Yoga' }] }] }), later = whole('yoga tues & thurs, times to come', { host: 'Hill Street Studio', days: [{ day: 'Tuesday', items: [{ name: 'Yoga' }] }, { day: 'Thursday', items: [{ name: 'Yoga' }] }] }), none = whole('monday math and art, tuesday gym and math', { host: 'Class 3b', days: [{ day: 'Monday', items: [{ name: 'Math' }, { name: 'Art' }] }, { day: 'Tuesday', items: [{ name: 'Gym' }, { name: 'Math' }] }] })
  for (const id of Object.keys(ALL)) for (const size of ['wide11', 'letter', 'story']) {
    assert.match(cardOf(fill(await load(id), forgot, { size }), 'Week') ?? '', /still (?:a stand-in|stand-ins)\.$/, `${id} ${size}`)
    const open = fill(await load(id), later, { size }), lines = open.pages.flatMap((page) => page.notes).filter(({ part }) => /^Line to write on/.test(part))
    assert.deepEqual([cardOf(open, 'Week'), lines.length], [null, 2], `${id} ${size}`)
    for (const { w, h } of lines) assert.ok(w > 60 && h >= 1.3, `${id} ${size}: ${w} x ${h}`)
    const notes = fill(await load(id), none, { size }).pages.flatMap((page) => page.notes), names = notes.filter(({ text }) => text === 'Math')
    if (size !== 'story') assert.equal(names.length, 2, `${id} ${size}`); else assert.ok(names.length, `${id} ${size}`)
  }
})
test('hours in their order: a pm at the end is read for the beginning, and on a page that counts to 24 half past six is the morning', async () => {
  assert.deepEqual(['5-6pm', '11-1pm', '9-12pm', '12-1pm', '6:30', '8:10', '17.30 Uhr'].map((one) => hourOf(one)), [1020, 660, 540, 720, 1110, 490, 1050])
  assert.equal(hourOf('6:30', false), 390)
  assert.deepEqual([countsTo24(['6:30', '18:30']), countsTo24(['6:30', '9:00']), countsTo24(['17 h'])], [true, false, true])
  const day = (times) => ({ title: 'Week', labels: WEEK.few.labels, days: [{ day: 'Monday', items: times.map((time, i) => ({ time, name: `Class ${'ABCDE'[i]}` })) }] })
  for (const [times, order] of [[['7-8pm', '5-6pm', '8-9pm', '6-7pm'], ['5-6pm', '6-7pm', '7-8pm', '8-9pm']], [['9:00', '18:30', '6:30'], ['6:30', '9:00', '18:30']]]) for (const id of Object.keys(ALL)) for (const size of ['wide11', 'story']) {
    const at = fill(await load(id), day(times), { size }).pages.flatMap(({ notes }) => notes).filter(({ text }) => times.includes(text)).sort((a, b) => (Math.abs(a.y - b.y) > 12 ? a.y - b.y : a.x - b.x)).map(({ text }) => text)
    assert.deepEqual(at, order, `${id} ${size}`)
  }
})
test('long names of groups stay above 9 points, and one class alone fills its page', async () => {
  const DAYS = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'], labels = WEEK.few.labels
  for (const id of Object.keys(ALL)) {
    for (const names of [['Erwachsenenschwimmen', 'Kinder'], ['Erwachsenenschwimmen', 'Wassergymnastik', 'Kleinkinderschwimmen', 'Rückenschule'], ['Kindergartengruppenvorbereitung', 'Yoga', 'Tanz']]) for (const n of [3, 5, 7]) for (const size of ['wide11', 'a4wide', 'letter', 'a4']) {
      const made = fill(await load(id), { title: 'Wochenplan', host: 'Schwimmverein', labels, days: DAYS.slice(0, n).map((day, i) => ({ day, items: names.map((name, k) => ({ time: `${15 + k}–${16 + k} Uhr`, name })).filter((_, k) => (i + k) % 2 === 0) })) }, { size })
      for (const page of made.pages) for (const note of page.notes) if (names.includes(note.text)) assert.ok(note.size * 0.75 >= 9, `${id} ${n} ${size}: ${note.text} ${(note.size * 0.75).toFixed(1)}`)
    }
    for (const days of [[['Tuesday', '6 pm']], [['Tuesday', '6 pm'], ['Thursday', '7 pm']]]) for (const size of ['story', 'wide11', 'letter']) { const made = fill(await load(id), { title: 'Yoga', host: 'Hill Street Studio', labels, days: days.map(([day, time]) => ({ day, items: [{ time, name: 'Beginners yoga' }] })) }, { size }); for (const page of made.pages) assert.deepEqual(checkOf(page, made.c, made.page, null), [], `${id} ${size} ${days.length}`) }
  }
})
test('a day they said is free stands on the phone too, with a reason or without', async () => {
  const made = fill(await load('week/board'), { title: 'Swim', labels: WEEK.few.labels, days: [{ day: 'Monday', items: [{ time: '4 pm', name: 'Guppies' }] }, { day: 'Wednesday', items: [] }, { day: 'Friday', items: [{ time: '4 pm', name: 'Guppies' }] }] }, { size: 'story' })
  assert.ok(wordsOf(made).includes('Wednesday'))
})
test('switched on: opening hours of a week are one, a bus or payment plan is none', () => {
  const was = IN_USE.timetable
  try { IN_USE.timetable = true; for (const [text, label, kind] of [['opening hours this week for our shop', 'sign', 'timetable'], ['what is on at our community center this week', 'design', 'timetable'], ['bus schedule for the week', 'design', null], ['payment plan for the week', 'design', null]]) assert.equal(kindFor(designFor(text, label))?.id ?? null, kind, text) } finally { IN_USE.timetable = was }
})

// ---- written in by hand, and one long name --------------------------------------------------------------------------------------

test('what is left empty on purpose is told from what was forgotten, in five languages', () => {
  const seen = (text) => { const { worth, times, all } = byHand(text); return all ? 'week' : times ? 'times' : worth ? 'worth' : null }
  for (const [text, what] of [['class schedule, we write the times in later', 'times'], ['clubs Monday and Thursday, times are not fixed yet', 'times'], ['Kurse Mo und Do, die Uhrzeiten stehen noch nicht fest', 'times'], ['clases lunes y jueves, todavía no sabemos los horarios', 'times'], ['a blank weekly planner for the fridge', 'week'], ['Wochenplan zum Ausfüllen', 'week'], ['horario semanal en blanco', 'week'],
    ['practice Monday 4-5, Thursday off, open gym Friday at 6', null], ['yoga at 6 pm, not on Friday', null], ['no class on Friday, times are 5 and 6', null], ['opening hours Mon-Fri 9-5, open late Thursday', null], ['a schedule for camp, leave Friday open', null]]) assert.equal(seen(text), what, text)
})
test('a week to fill in has its days and lines to write on, and nothing of ours', async () => {
  const names = (days) => days.map(({ day }) => textOf(day))
  for (const [words, content, days] of [['a blank weekly planner for our kitchen', { days: [] }, 'Monday Tuesday Wednesday Thursday Friday Saturday Sunday'], ['a blank week schedule, monday to wednesday', { days: ['Monday', 'Tuesday', 'Wednesday'].map((day) => ({ day, items: [] })) }, 'Monday Tuesday Wednesday']]) {
    const out = whole(words, { host: 'The kitchen', ...content })
    assert.equal(names(out.days).join(' '), days)
    for (const id of Object.keys(ALL)) for (const size of ['wide11', 'letter', 'story']) {
      const made = fill(await load(id), out, { size }), notes = made.pages.flatMap((page) => page.notes)
      assert.deepEqual([cardOf(made, 'Week'), made.pages.some(({ over }) => over)], [null, false], `${id} ${size}`)
      assert.ok(notes.filter(({ part }) => /^Line to write on/.test(part)).length >= out.days.length * 3, `${id} ${size}`)
    }
  }
})
test('one long name is a step smaller than the others and pulls none of them down; a name reads from as far as its hour', async () => {
  const on = (day, ...items) => ({ day, items: items.map(([time, name]) => ({ time, name })) }), days = [on('Montag', ['17–18 Uhr', 'Judo']), on('Dienstag', ['19 Uhr', 'Seniorengymnastikgruppe']), on('Mittwoch', ['16 Uhr', 'Handball']), on('Donnerstag', ['17–18 Uhr', 'Judo']), on('Freitag', ['18 Uhr', 'Volleyball'], ['18 Uhr', 'Handball'])]
  for (const id of Object.keys(ALL)) for (const size of ['wide11', 'a4wide', 'letter']) {
    const notes = fill(await load(id), { ...WEEK.few, title: 'Wochenplan', days }, { size }).pages.flatMap((page) => page.notes), of = (test) => notes.filter(({ text }) => test.test(String(text ?? '').replace(/\s+/g, ' '))).map((note) => note.size), [names, long, hours] = [of(/^(?:Judo|Handball|Volleyball)$/), of(/^Seniorengymnastikgruppe$/), of(/Uhr$/)]
    assert.ok(Math.min(...names) >= Math.max(...hours) * 0.9, `${id} ${size}: names ${Math.min(...names)}, hours ${Math.max(...hours)}`)
    assert.ok(Math.min(...long) >= 12 && Math.min(...names) >= 17, `${id} ${size}: long ${Math.min(...long)}, others ${Math.min(...names)}`)
  }
})
test('an hour like 8.15 is no price, and a week they told without calling it one is read as one', () => {
  const words = 'Room 4: monday 8.15 math, 9.00 reading, tuesday 8.15 art', design = designFor(words), found = checkContent({ title: 'Room 4', days: [{ day: 'Monday', items: [{ time: '8.15', name: 'Math' }, { time: '9.00', name: 'Reading' }] }, { day: 'Tuesday', items: [{ time: '8.15', name: 'Art' }] }] }, 'week', { design, owed: design, lang: 'en', kind: 'Schedule' })
  assert.deepEqual(found.bad.filter(({ part }) => /time/.test(part)), [])
  for (const [text, is] of [['pottery monday 5-6 pm, chess wednesday 7-8 pm, for the door of our center', true], ['a schedule for my judo classes, mondays and fridays', true], ['our bake sale is saturday, bring cookies on friday', false], ['concert friday june 3, 8pm, and saturday june 4, 7pm', false]]) assert.equal(tellsAWeek(text), is, text)
})
test('an hour of theirs that is lost ends the page: it is no gray word on a plan', async () => {
  const was = IN_USE.timetable, words = 'class schedule for Room 4: monday 8:15 math and 9:00 reading, tuesday 8:15 art', days = (last) => [{ day: 'Monday', more: '', items: [{ time: '8:15', name: 'Math' }, { time: last, name: 'Reading' }] }, { day: 'Tuesday', more: '', items: [{ time: '8:15', name: 'Art' }] }]
  const run = async (last) => {
    const design = designFor(words), shown = [], drawn = []
    const answer = { words: { host: 'Room 4', title: 'Class schedule', line: '', when: '', place: '', days: days(last), notes: '', reach: '' }, thing: 'none', lang: 'en', choices: [] }
    const result = await makeReady({ ask: async (_, request) => ({ toolCall: { name: request.function_call.name, arguments: JSON.stringify(isCheck(request) ? checkAnswer(request) : answer) }, usage: { inputTokens: 100, outputTokens: 100 } }), picture: async () => { drawn.push(1); throw new Error('no pictures here') }, pixels: async () => null, publish: async (one) => { shown.push(one) } },
      { design, config: designConfig(), routes: { idea: { price: { inPerMillion: 0.07, outPerMillion: 0.35 } } }, served: servedBy(design), now: NOW })
    return { ...result, shown: shown.length, drawn: drawn.length }
  }
  try {
    IN_USE.timetable = true
    // (left out, and one they never gave: both times the agent is asked once more and says the same)
    for (const last of ['', '9:40']) { const { state, reason, shown, drawn } = await run(last); assert.deepEqual([state, reason, shown, drawn], ['none', 'unfit', 0, 0], last) }
    assert.notEqual((await run('9:00')).reason, 'unfit')
  } finally { IN_USE.timetable = was }
})
test('on a flyer a weekday is theirs only where they named one: short names and letters are days on the plan of a week alone', () => {
  const read = (label, words, content, family) => { const design = designContext(designOf(label), words, { nodes: [] }, NOW); return checkContent(content, family, { design, owed: design, lang: 'en', kind: 'Flyer' }).bad.map(({ part }) => part) }
  const flyer = (words, content) => read('flyer', words, { what: [], ...content }, 'event')
  assert.deepEqual(flyer('a flyer for our book fair, Mar 5 at 6 pm, Hill School', { title: 'Book fair', day: 'Tuesday, March 5', time: '6 pm', place: 'Hill School' }), ['day'])
  for (const [words, line] of [['birthday flyer, Sam 5 years old, July 9 at 3 pm', 'See you on Saturday'], ['flyer for MR HARRIS retiring, June 4', 'Join us on Monday'], ['flyer for a square dance in Butte MT, June 4', 'See you Tuesday'], ['volante de la feria, 5 de marzo, mar y sol, 18:00', 'Nos vemos el martes']]) assert.deepEqual(flyer(words, { title: 'Join us', line }).filter((part) => part === 'line'), ['line'], words)
  // (one they named stands, in full or short, and so does the weekday their date falls on)
  assert.deepEqual(flyer('choir open rehearsal flyer, monday 6:30 pm', { title: 'Open rehearsal', day: 'Monday', time: '6:30 pm' }), [])
  assert.deepEqual(flyer('a flyer for our book fair, Mar 5 at 6 pm, Hill School', { title: 'Book fair', day: 'Friday, March 5', time: '6 pm', place: 'Hill School' }), [])
  // (on a plan "mar 5-6 pm" is a Tuesday, beside a number alone it is the month)
  assert.deepEqual([...daysSaid('lun 4-5, mar 5-6')].sort(), [1, 2])
  assert.deepEqual([...daysSaid('book fair, Mar 5')], [])
  assert.deepEqual([...daysSaid('mar 17:00 yoga')], [2])
})
test('one thing on two nights is no plan of a week', () => {
  for (const [text, is] of [['our quartet plays thu 8pm and fri 9pm at the Lantern', false], ['open house saturday 10am and sunday 1pm', false], ['opening hours monday 9-5 and thursday 11-7', true], ['tuesday 4pm pottery, thursday 5pm chess', true], ['mon 5pm judo, wed 5pm judo, fri 6pm karate', true]]) assert.equal(tellsAWeek(text), is, text)
})
test('right hours on right days pass, however they are written and joined; a swapped one does not', () => {
  const on = (day, ...items) => ({ day, items: items.map(([time, name]) => ({ time, name })) }), check = (words, days) => { const design = designFor(words), { bad, missing } = checkContent({ title: 'Our week', days }, 'week', { design, owed: design, lang: 'en', kind: '' }); return [...bad.filter(({ part }) => /time/.test(part)), ...missing.filter(({ said }) => /\d/.test(said))] }
  const twice = 'tuesday 16:00 pottery and thursday 4pm chess'
  for (const [words, days] of [
    [twice, [on('Tuesday', ['16:00', 'Pottery']), on('Thursday', ['16:00', 'Chess'])]], [twice, [on('Tuesday', ['4 pm', 'Pottery']), on('Thursday', ['4 pm', 'Chess'])]],
    ['Planning du club : lun. et jeu. 17h30-18h30 juniors, lun. 18h30-20h adultes, mer. 14h-15h30 juniors, ven. relâche', [on('Lundi', ['17h30-18h30', 'Juniors'], ['18h30-20h', 'Adultes']), on('Mercredi', ['14h-15h30', 'Juniors']), on('Jeudi', ['17h30-18h30', 'Juniors'])]],
    ['schedule: mon + thu 5pm juniors, mon 6pm seniors, wed 5pm juniors', [on('Monday', ['5pm', 'Juniors'], ['6pm', 'Seniors']), on('Wednesday', ['5pm', 'Juniors']), on('Thursday', ['5pm', 'Juniors'])]],
    ['schedule: juniors 5pm monday and thursday, seniors monday 6pm', [on('Monday', ['5pm', 'Juniors'], ['6pm', 'Seniors']), on('Thursday', ['5pm', 'Juniors'])]],
    ['Kursplan: Mo und Do 17 Uhr Turnen, Mo 19 Uhr Yoga', [on('Montag', ['17 Uhr', 'Turnen'], ['19 Uhr', 'Yoga']), on('Donnerstag', ['17 Uhr', 'Turnen'])]],
  ]) assert.deepEqual(check(words, days), [], words)
  assert.equal(check('tuesday 16:00 pottery, thursday 5pm chess', [on('Tuesday', ['17:00', 'Pottery']), on('Thursday', ['4 pm', 'Chess'])]).length, 2)
})
test('who writes in the amount says it in many ways, and "no blank space" asks for none', () => {
  for (const text of ['gift card for our shop, customers choose the amount', 'voucher with room to write how much', 'vale regalo con espacio para poner el importe']) assert.equal(byHand(text).worth, true, text)
  for (const text of ['gift voucher $40, no blank space please', 'a voucher worth $25, do not leave anything empty']) assert.deepEqual(byHand(text), { worth: false, times: false, all: false }, text)
})
test('two short days that share an hour are read together, and a week whose hours are penciled in is one', () => {
  const words = 'Piscine de Vannes : mar. et ven. 18h-19h adultes, mar. 19h-20h30 juniors, jeu. repos', design = designFor(words), check = (days) => checkContent({ title: 'Piscine', days: days.map(([day, ...items]) => ({ day, items: items.map(([time, name]) => ({ time, name })) })) }, 'week', { design, owed: design, lang: 'fr', kind: '' })
  const right = [['Mardi', ['18h-19h', 'adultes'], ['19h-20h30', 'juniors']], ['Jeudi'], ['Vendredi', ['18h-19h', 'adultes']]]
  assert.deepEqual(check(right).bad.filter(({ part }) => /time/.test(part)), [])
  assert.equal(tellsAWeek('choir week at the hall: mon + thu altos, tue tenors, sat everybody. times move, leave room to pencil them in'), true)
  assert.equal(tellsAWeek('open house saturday and sunday, we fill in the times later'), false)
})
test('a week to fill in is named for what it is, never "blank" or "to fill in"', async () => {
  for (const [title, is] of [['Leerer Putzplan zum Ausfüllen', 'Putzplan'], ['Blank week plan', 'Week plan'], ['Horario en blanco', 'Horario']]) assert.equal(complete({ title, days: [] }, { design: designFor('blank week plan to fill in'), kind: KIND, family: 'week', lang: 'en', now: NOW, lean: 0 }).title, is)
  const design = designFor('leerer Wochenplan zum Ausfüllen, Montag bis Samstag')
  assert.deepEqual(checkContent({ title: 'Wochenplan', days: ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'].map((day) => ({ day, items: [] })) }, 'week', { design, owed: design, lang: 'de', kind: '' }).missing, [])
})

// ---- how it looks in the hand
const PAPER = ['wide11', 'a4wide', 'letter', 'a4'], inBox = (box, one) => one.x >= box.x - 1 && one.y >= box.y - 1 && one.x + one.w <= box.x + box.w + 1 && one.y + one.h <= box.y + box.h + 1
/** The fields of a sheet with what stands in each, from top to bottom. */
const fieldsOf = ({ notes }) => notes.filter(({ part }) => part === 'Field' || part === 'Card').map((box) => ({ box, on: notes.filter((one) => (one.words || /_line$/.test(one.id)) && inBox(box, one.words ? { x: one.x, y: one.y, w: 0, h: 0 } : one)).sort((a, b) => a.y - b.y) })).filter(({ on }) => on.length)
const few = async (see) => {
  const pen = { text: '', pen: true }, days = [{ day: 'Tuesday', items: [{ time: pen, name: 'Judo' }] }, { day: 'Thursday', items: [{ time: pen, name: 'Ballet' }] }], timed = [{ day: 'Monday', items: [{ time: '17–18', name: 'Judo' }, { time: '18:30–20', name: 'Seniors' }] }, { day: 'Wednesday', items: [{ time: '16:00', name: 'Judo' }] }, { day: 'Friday', items: [{ time: '17–18', name: 'Judo' }] }]
  for (const id of Object.keys(ALL)) for (const size of PAPER) for (const [name, list] of [['two days, times by hand', days], ['three days', timed]]) see(fill(await load(id), { ...WEEK.swim, host: 'Hill Street Studio', title: 'Judo classes', line: null, days: list }, { size }), `${id} ${size}, ${name}`, list === days)
}
test('words keep their room at the left and right of a field, more in a wide one', async () => {
  const see = (made, at) => { if (made.page.unit !== 'px') for (const sheet of made.pages) for (const { box, on } of fieldsOf(sheet)) for (const { ink, words, size, text } of on) if (words) { const left = ink.x - box.x, right = box.x + box.w - ink.x - ink.w; assert.ok(Math.min(left, right) >= (box.w > 260 ? 17 : 6.9), `${at}: ${text} at ${size} has ${left.toFixed(1)} and ${right.toFixed(1)} of ${box.w}`) } }
  await each((made, _, at) => see(made, at))
  await few(see)
})
test('an hour and its name never sit on each other: a third of a letter’s size lies between them', async () => {
  const see = (made, at) => { for (const sheet of made.pages) for (const { on } of fieldsOf(sheet)) for (const [i, one] of on.slice(0, -1).entries()) { const next = on[i + 1]; if (one.words && next.words && one.id.replace(/_\w+$/, '') === next.id.replace(/_\w+$/, '')) assert.ok(next.ink.y - one.ink.y - one.ink.h >= one.size * 0.3, `${at}: ${one.text} / ${next.text} ${(next.ink.y - one.ink.y - one.ink.h).toFixed(1)} at ${one.size}`) } }
  await few(see)
  await each((made, _, at) => { if (/leaves|line/.test(at) && made.page.unit !== 'px') see(made, at) })
})
test('a line to write a time on runs over two thirds of its field, with eight millimeters over it', async () => {
  await few((made, at, hand) => {
    if (hand) for (const { box, on } of fieldsOf(made.pages[0])) { const line = on.find(({ id }) => /_line$/.test(id)), over = on.filter((one) => one !== line && one.y < line.y).map(({ ink }) => ink.y + ink.h); assert.ok(line.w >= (box.w - 40) * 0.66 && line.y - Math.max(box.y, ...over) >= 30, `${at}: ${line.w} of ${box.w}, ${(line.y - Math.max(box.y, ...over)).toFixed(1)} over it`) }
  })
})
test('a week of two to four days: its words stand in the middle of their fields, and are larger; whose week it is reads well', async () => {
  await few((made, at) => {
    for (const { box, on } of fieldsOf(made.pages[0])) { const end = on.at(-1).ink ?? on.at(-1), top = on[0].ink.y - box.y, foot = box.y + box.h - end.y - end.h; assert.ok(Math.abs(top - foot) <= 4, `${at}: ${top.toFixed(1)} over, ${foot.toFixed(1)} under`) }
    const { notes } = made.pages[0], name = notes.find(({ id, words }) => words && id === 'd1_1_name') ?? notes.find(({ id }) => id === 'row1'), host = notes.find(({ id }) => id === 'host'), title = notes.find(({ id }) => id === 'title')
    assert.ok(name.size >= 26, `${at}: ${name.text} ${name.size}`)
    assert.ok(host.size >= 13.33 && title.ink.y - host.ink.y - host.ink.h >= host.size * 0.75, `${at}: ${host.size}, ${(title.ink.y - host.ink.y - host.ink.h).toFixed(1)} under it`)
  })
})
