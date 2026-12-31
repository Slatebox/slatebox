// Programs from finished templates: a concert, a recital, a play on one folded sheet. What is played and by whom is what they said, every name
// stands on it, on paper and on a phone, and with nothing named the page says plainly what goes there.
import assert from 'node:assert/strict'
import test from 'node:test'
import './fixtures/studio-on.mjs'
import { CASES as BARS } from './fixtures/design-ready/program/bars.cases.mjs'
import { CASES as CURTAIN } from './fixtures/design-ready/program/curtain.cases.mjs'
import { CASES as STAVES } from './fixtures/design-ready/program/staves.cases.mjs'
import { CASES as ARC } from './fixtures/design-ready/program/arc.cases.mjs'
import { CASES as DAYLIGHT } from './fixtures/design-ready/program/daylight.cases.mjs'
import { CASES as RAIL } from './fixtures/design-ready/program/rail.cases.mjs'
import { layWords, wordArea } from 'slateboxjs/design/content'
import { noteFont } from '../web/app/server/common/note-fonts.mjs'
import { castOf } from '../web/app/server/design/ready/art/running.mjs'
import { slots } from '../web/app/server/design/ready/art/day.mjs'
import { checkOf } from '../web/app/server/design/ready/lib/check.mjs'
import { designContext } from '../web/app/server/exec/design-draft.mjs'
import { designOf } from '../web/app/imports/api/common/design/request.mjs'
import { fillTool } from '../web/app/server/design/ready/ask.mjs'
import { byRule, complete } from '../web/app/server/design/ready/complete.mjs'
import { TEMPLATES } from '../web/app/server/design/ready/index.mjs'
import { IN_USE, inUse } from '../web/app/server/design/ready/in-use.mjs'
import { familyOf, kindById, kindFor } from '../web/app/server/design/ready/kinds.mjs'
import { FAMILIES } from '../web/app/server/design/ready/lib/families.mjs'
import { fill } from '../web/app/server/design/ready/lib/fill.mjs'
import { servedBy } from '../web/app/server/design/ready/make.mjs'

const NOW = new Date('2026-12-27T12:00:00Z'), MINE = TEMPLATES.filter(({ family, kinds }) => family === 'program' && kinds.includes('concert-program')), DAYS = TEMPLATES.filter(({ kinds }) => kinds.includes('event-agenda')), DAY = kindById('event-agenda'), KIND = kindById('concert-program')
const ALL = { 'program/bars': BARS, 'program/curtain': CURTAIN, 'program/staves': STAVES }, PLANS = { 'program/arc': ARC, 'program/daylight': DAYLIGHT, 'program/rail': RAIL }, load = async (id) => (await import(`../web/app/server/design/ready/templates/${id}.mjs`)).default
const saidIn = (value) => (typeof value === 'string' ? [value] : Array.isArray(value) ? value.flatMap(saidIn) : value && typeof value === 'object' ? ('sample' in value ? [value.text] : Object.entries(value).filter(([key]) => !['labels', 'scene', 'lang', 'thing'].includes(key)).flatMap(([, one]) => saidIn(one))) : [])
const wordsOf = (made) => made.pages.flatMap(({ notes }) => notes.map(({ text }) => text ?? '')).join('\n').replace(/\s+/g, ' ')
const designFor = (text) => designContext({ label: 'program' }, text, null, NOW)

test('three looks, each on Letter, on A4 and on a phone', () => {
  assert.deepEqual(MINE.map(({ id }) => id), Object.keys(ALL))
  for (const { id, sizes, kinds } of MINE) assert.deepEqual([sizes, kinds], [['wide11', 'a4wide', 'story'], ['concert-program']], id)
})
test('every word they gave stands on the pages: each piece, who wrote it, every name, the thanks and what is asked of the audience', async () => {
  for (const [id, cases] of Object.entries(ALL)) for (const [name, one] of Object.entries(cases)) {
    const made = fill(await load(id), one.content, one), on = wordsOf(made)
    // (a cast is a list on the page: every part and every player of it, without the marks between them)
    const names = one.content.people?.map((group) => group.names) ?? []
    for (const text of saidIn(one.content).flatMap((text) => (names.includes(text) ? castOf(text)?.flat() : null) ?? [text])) assert.ok(on.includes(text), `${id} ${name}: ${text}`)
    assert.equal(made.pages.length, { phone: 2, phoneLong: 3, phoneTimed: 2 }[name] ?? 2, `${id} ${name}`)
  }
})
test('nothing named: four lines that say what goes there, plainly ours, and no composer', () => {
  const design = designFor('a program for our spring recital'), out = complete(byRule(design, KIND, 'program'), { design, kind: KIND, family: 'program', lang: 'en', now: NOW, samples: false })
  assert.equal(out.sections.length, 1)
  assert.ok(out.sections[0].items.length === 4 && out.sections[0].items.every(({ name, by, who }) => name.sample === true && !by && !who))
  assert.ok([out.day, out.time, out.place].every((one) => one?.sample))
  assert.deepEqual([out.people, out.thanks, out.notes, out.words], [[], null, null, null])
})
test('what they named stays theirs and in their order, and nothing of ours stands beside it', () => {
  const design = designFor('program for the winter concert of the Oak Hill choir, December 11 at 7 pm: Silent Night, then Deck the Hall'), sections = [{ name: null, items: [{ name: 'Silent Night' }, { name: 'Deck the Hall' }, { name: '' }] }]
  const out = complete({ title: 'Winter Concert', sections, people: [{ role: 'Piano', names: '' }] }, { design, kind: KIND, family: 'program', lang: 'en', now: NOW, samples: false })
  assert.deepEqual(out.sections[0].items.map(({ name }) => name), ['Silent Night', 'Deck the Hall'])
  assert.deepEqual(out.people, [])
  assert.equal(out.labels.program, 'Program')
})
test('which program it is: an evening, a wedding, a farewell, a day of training', () => {
  for (const [words, id] of [['a program for our school play', 'concert-program'], ['a program for our wedding', 'wedding-program'], ['a program for the memorial of my father', 'funeral-program'], ['a program for the staff training day', 'event-agenda']]) assert.equal(kindFor(designFor(words))?.id, id, words)
  assert.equal(familyOf('concert-program').family, 'program')
})
test('the agent is asked for every part, and for no piece of its own', () => {
  const { words } = fillTool('program').parameters.properties
  assert.deepEqual(Object.keys(words.properties), Object.keys(FAMILIES.program.parts))
  assert.match(words.properties.sections.description, /never a piece of your own/)
})
test('not in use yet: such a request goes the way it goes today', () => {
  assert.equal(inUse('concert-program'), false)
  assert.ok(!servedBy(designFor('a program for our school play')))
})

// ---- what is measured on the finished pages ----------------------------------------------------------------------------

const pagesOf = async (all) => { const out = []; for (const [id, cases] of Object.entries(all)) for (const [name, one] of Object.entries(cases)) for (const [i, page] of fill(await load(id), one.content, one).pages.entries()) out.push({ at: `${id} ${name} ${i + 1}`, one, notes: page.notes, words: page.notes.filter((n) => n.words) }); return out }
const top = (n) => n.rows[0].y + n.rows[0].ink.high * n.rows[0].size, foot = (n) => n.rows.at(-1).y + n.rows.at(-1).ink.low * n.rows.at(-1).size, linesOf = (n) => n.rows.length
test('who plays whom is a list: each part on a line of its own, its player across from it', async () => {
  assert.deepEqual(castOf('Mary: Nina Alvarez. Mr. Craven: Luke B. Ferris. Mrs. Medlock: Clara Stone.'), [['Mary', 'Nina Alvarez'], ['Mr. Craven', 'Luke B. Ferris'], ['Mrs. Medlock', 'Clara Stone']])
  assert.deepEqual(castOf('Lights: Eva Lind, Marcus Hale; Sound: Joe Roe'), [['Lights', 'Eva Lind, Marcus Hale'], ['Sound', 'Joe Roe']])
  assert.deepEqual(castOf('Dorothy: Ann Lee, Toto: Max Orr, Scarecrow: Will Smith Jr.'), [['Dorothy', 'Ann Lee'], ['Toto', 'Max Orr'], ['Scarecrow', 'Will Smith Jr.']])
  assert.deepEqual(castOf('Ruth Castellano, choirs. Peter Lindqvist, strings.'), [['Choirs', 'Ruth Castellano'], ['Strings', 'Peter Lindqvist']])
  assert.deepEqual(castOf('Mr. Dan Ruiz, strings. Ms. Ann B. Fay, winds.'), [['Strings', 'Mr. Dan Ruiz'], ['Winds', 'Ms. Ann B. Fay']])
  for (const names of ['Ava Brandt, Caleb Ortiz, Daisy Lund', 'Ms. Karen Holloway', 'Eva Lind, Marcus Hale. Joe Roe, Ann Poe.', 'Director: Ann Lee', '']) assert.equal(castOf(names), null, names)
  for (const id of Object.keys(ALL)) for (const size of ['wide11', 'story']) {
    const words = fill(await load(id), CURTAIN.play.content, { size }).pages.flatMap(({ notes }) => notes), parts = words.filter((n) => /^people1_\d+_part$/.test(n.id))
    assert.equal(parts.length, 8, `${id} ${size}`)
    for (const part of parts) { const name = words.find((n) => n.id === part.id.replace('part', 'name')); assert.ok(Math.abs(part.rows[0].y - name.rows[0].y) < 1 && name.ink.x > part.ink.x + part.ink.w + 6, `${id} ${size} ${part.text}`) }
    for (const [i, part] of parts.slice(1).entries()) assert.ok(top(part) > foot(parts[i]), `${id} ${size}: ${part.text} on a line of its own`)
  }
})
test('a title breaks only where its next word has no room before the composer', async () => {
  let both = 0
  for (const { at, words } of await pagesOf(ALL)) for (const name of words.filter((n) => /^item\d+_\d+_name$/.test(n.id))) {
    const by = words.find((n) => n.id === name.id.replace('name', 'by'))
    if (!by || Math.abs(by.rows[0].y - name.rows[0].y) > 4) continue
    both += 1
    if (linesOf(name) < 2) continue
    const font = noteFont({ family: name.style.fontFamily, weight: name.style.fontWeight, italic: false }), wide = (text) => { const all = text.split(' '); return (all.reduce((sum, word) => sum + font.width(word, false), 0) + (all.length - 1) * font.space) * name.size }
    const first = name.text.split(' ').reduce((list, word) => (list.done || wide([...list.words, word].join(' ')) > name.w - 14 ? { ...list, done: true, next: list.next ?? word } : { ...list, words: [...list.words, word] }), { words: [] })
    assert.ok(name.ink.x + wide([...first.words, first.next].join(' ')) > by.ink.x - 24 * (name.size / 18), `${at}: "${name.text}" breaks before "${first.next}", and there is room`)
  }
  assert.ok(both > 60, String(both))
})
test('the day stands clear of the name of the evening and its line, whatever the name’s length', async () => {
  for (const [id, cases] of Object.entries({ ...ALL, ...PLANS })) for (const size of ['wide11', 'a4wide', 'letter', 'a4', 'story']) if (TEMPLATES.find((one) => one.id === id).sizes.includes(size)) for (const title of ['Winter Concert', 'An Evening of Winter Music', 'Spring Piano Recital', 'The Annual Hillside Community Workshop']) for (const line of [null, 'Songs for the longest nights of the year']) {
    const words = fill(await load(id), { ...Object.values(cases)[0].content, title, line }, { size }).pages[0].notes, by = (name) => words.find((n) => n.id === name), over = by('line') ?? by('title'), day = by('when') ?? by('day')
    assert.ok(top(day) - foot(over) > day.size * 0.7, `${id} ${size} ${title}: ${(top(day) - foot(over)).toFixed(1)} under it, letters of ${day.size}`)
  }
})
test('"No. 3" is never parted', async () => {
  let seen = 0
  const names = ['Brandenburg Concerto No. 3, first movement', 'Sonata in A minor, Op. 42', 'Symphony No. 9 in D minor', 'Little Suite, Act II'], LAST = /(?:^|\s)(?:No|Op|Act)\.?$/
  for (const id of Object.keys(ALL)) for (const size of ['wide11', 'a4wide', 'story']) for (const lead of ['', 'The ', 'From the ', 'Movements from the ', 'A new arrangement of the ']) {
    const made = fill(await load(id), { ...BARS.few.content, sections: [{ name: null, items: names.map((name) => ({ name: `${lead}${name}`, by: 'Johann Sebastian Bach' })) }, { name: 'Second half', items: names.map((name) => ({ name: `${lead}${name}`, by: 'Ludwig van Beethoven', who: 'Anna Lee' })) }] }, { size })
    for (const note of made.pages.flatMap(({ notes }) => notes)) if (/^item.*_name$/.test(note.id)) {
      // (the lines as the canvas sets them)
      const font = noteFont({ family: note.style.fontFamily, weight: note.style.fontWeight, italic: false }), measure = (text, _, size) => { const parts = text.split(' '); return (parts.reduce((sum, one) => sum + (one ? font.width(one, false) : 0), 0) + font.space * (parts.length - 1)) * size }
      const box = { text: note.text, width: note.w, height: note.h, shape: 'rectangle', textFit: 'shrink', ...note.style }, { lines } = layWords(box, measure, 0, wordArea(box))
      seen += lines.length > 1 ? 1 : 0
      for (const one of lines.slice(0, -1)) assert.doesNotMatch(typeof one === 'string' ? one : one.text, LAST, `${id} ${size}: ${JSON.stringify(lines)}`)
    }
  }
  assert.ok(seen > 100, String(seen))
})
test('a break in a concert is quieter than its pieces, and "Tea for Two" is a piece', async () => {
  for (const [id, cases] of Object.entries(ALL)) {
    const words = fill(await load(id), cases.long.content, cases.long).pages[1].notes, rest = words.find((n) => n.text === 'Intermission'), piece = words.find((n) => n.text === 'Trepak')
    assert.ok(rest.size < piece.size && rest.style.foregroundColor !== piece.style.foregroundColor, id)
    const again = fill(await load(id), { ...cases.few.content, sections: [{ name: null, items: [{ name: 'Tea for Two' }, { name: 'Trepak' }] }] }, { size: 'wide11' }).pages[1].notes
    assert.equal(again.find((n) => n.text === 'Tea for Two').style.foregroundColor, again.find((n) => n.text === 'Trepak').style.foregroundColor, id)
  }
})
test('a color by a name the page does not have is found by the check', async () => {
  const one = BARS.school, made = fill(await load('program/bars'), one.content, one), page = made.pages[0]
  assert.ok(!checkOf(page, made.c, made.page, null).some((fault) => /no color/.test(fault)))
  page.notes.find((n) => n.id === 'title').style.foregroundColor = 'mainWord'
  assert.ok(checkOf(page, made.c, made.page, null).includes('title: mainWord is no color'))
})

// ---- off, and switched on -------------------------------------------------------------------------------------------------

const madeFor = (label, words, page = null) => { const design = { ...designContext(designOf(label), words, { nodes: [] }, NOW) }; return servedBy(page ? { ...design, page: { ...design.page, ...page } } : design) }
/** The answer with some kinds switched on for as long as it takes. */
const on = (ids, ask) => { const was = ids.map((id) => IN_USE[id]); try { for (const id of ids) IN_USE[id] = true; return ask() } finally { for (const [i, id] of ids.entries()) IN_USE[id] = was[i] } }
test('off, a program changes nothing: what else their words name goes on as before', () => {
  for (const [label, words, kind] of [['program', 'a flyer for our concert program', 'event-flyer'], ['program', 'a poster for the spring concert', 'poster'], ['program', 'a save the date and a wedding program', 'save-the-date']]) assert.equal(madeFor(label, words)?.kind.id, kind, words)
  for (const words of ['a program for our school play', 'a concert program for our youth orchestra, Sunday at 4', 'programa de concierto para el coro', 'ein Konzertprogramm für unseren Chor']) for (const label of ['program', 'announcement', 'design']) assert.equal(madeFor(label, words), null, `${label}: ${words}`)
})
test('switched on, it opens: the folded sheet, A4 where paper is A4, and a phone when they ask for one', () => {
  on(['concert-program'], () => {
    for (const [words, page] of [['a program for our school play', '11 x 8.5 inches'], ['a concert program for our youth orchestra, Sunday at 4', '11 x 8.5 inches'], ['a recital program for my piano students, booklet 5.5 x 8.5 inches', '11 x 8.5 inches'], ['a concert program on letter paper, 8.5 x 11, folded once', '11 x 8.5 inches'], ['a concert program, A5', 'A4, wide'], ['ein Konzertprogramm für unseren Chor am Samstag', 'A4, wide'], ['programme de concert pour notre chorale', 'A4, wide']]) {
      const made = madeFor('program', words)
      assert.deepEqual([made?.kind.id, made?.page.said, made?.offered.length], ['concert-program', page, 3], words)
    }
    // (what they asked for by another name stays that, and hymns in their order are no concert)
    for (const [words, kind] of [['a flyer for our concert program', 'event-flyer'], ['a poster for the spring concert', 'poster']]) assert.equal(madeFor('program', words)?.kind.id, kind, words)
    assert.equal(madeFor('announcement', 'a recital program for my piano students')?.kind.id, 'concert-program')
    for (const words of ['a church program for Sunday', 'order of worship for our church, a printed program']) assert.equal(madeFor('program', words), null, words)
    assert.equal(madeFor('program', 'a concert program for a phone, 1080 x 1920')?.offered.length, 3)
  })
  on(['event-agenda'], () => assert.deepEqual([madeFor('program', 'a program for our staff training day')?.kind.id, madeFor('program', 'a program for our staff training day')?.offered.length], ['event-agenda', 3]))
  assert.equal(inUse('concert-program') || inUse('event-agenda'), false)
})
test('a piece with a time and a room of its own: both stand over its name, in every layout, on paper and on a phone', async () => {
  for (const id of Object.keys(ALL)) for (const size of ['wide11', 'a4wide', 'story']) for (const one of ['timed', 'few']) {
    const content = one === 'timed' ? BARS.timed.content : { ...BARS.few.content, sections: [{ name: null, items: [{ name: 'Minuet in G', time: '4:15 pm', room: 'Room 12' }, { name: 'Für Elise', by: 'Ludwig van Beethoven', time: '4:30 pm' }, { name: 'The Entertainer', room: 'Hall B' }] }] }
    const words = fill(await load(id), content, { size }).pages.flatMap(({ notes }) => notes).filter((n) => n.words)
    for (const item of content.sections.flatMap(({ items }) => items)) {
      const name = words.find((n) => n.text.replace(/\s+/g, ' ').startsWith(item.name)), at = words.find((n) => n.id === name.id.replace('_name', '_at') && Math.abs(n.x - name.x) < 2), said = [item.time, item.room].filter(Boolean)
      for (const text of said) assert.ok((at ?? name).text.includes(text), `${id} ${size}: ${text} of ${item.name}`)
      if (at) assert.ok(foot(at) < top(name) && top(name) - foot(at) < name.size * 1.4, `${id} ${size}: ${at.text} right over ${name.text}`)
    }
  }
})

test('no page is nearly empty: a line that is left over stands under the last pieces, on a phone and on paper', async () => {
  for (const [id, cases] of Object.entries({ ...ALL, ...PLANS })) for (const [name, one] of Object.entries(cases)) {
    const made = fill(await load(id), one.content, one)
    for (const [i, page] of made.pages.entries()) assert.deepEqual(checkOf(page, made.c, made.page, null).filter((fault) => /empty/.test(fault)), [], `${id} ${name} ${i + 1}`)
  }
})

test('on a phone what is on is read without holding it closer: 12 of its 390 points at least, else it takes a page more', async () => {
  for (const [id, cases] of Object.entries({ ...ALL, ...PLANS })) for (const [name, one] of Object.entries(cases)) if (one.size === 'story') for (const page of fill(await load(id), one.content, one).pages) for (const note of page.notes) if (/^item.*_name$/.test(note.id)) assert.ok((note.size * 390) / 1080 > 12, `${id} ${name}: ${note.text} ${((note.size * 390) / 1080).toFixed(1)}`)
})

// ---- the plan of a day --------------------------------------------------------------------------------------------------

test('a day: three looks on Letter, A4 and a phone, and every time, room and name stands on them', async () => {
  assert.deepEqual(DAYS.map(({ id }) => id), Object.keys(PLANS))
  for (const { id, sizes, kinds } of DAYS) assert.deepEqual([sizes, kinds], [['letter', 'a4', 'story'], ['event-agenda']], id)
  for (const [id, cases] of Object.entries(PLANS)) for (const [name, one] of Object.entries(cases)) {
    const made = fill(await load(id), one.content, one), on = wordsOf(made)
    for (const text of saidIn(one.content)) assert.ok(on.includes(text), `${id} ${name}: ${text}`)
    // (what both tracks do together stands there once)
    if (name === 'tracks') assert.equal(on.split('Everybody together').length, 2, id)
  }
})
test('the times stand under each other, each beside what goes on then; two things at one time have one time', async () => {
  const { rows } = slots(RAIL.training.content.sections)
  assert.deepEqual(rows.map((row) => [row.time, row.items.length, row.pause]).slice(2, 7), [['9:15', 1, false], ['10:15', 1, true], ['10:30', 2, false], ['12:00', 1, true], ['1:00', 1, false]])
  for (const { at, words } of await pagesOf(PLANS)) {
    const times = words.filter((n) => /_time$/.test(n.id))
    if (times.length < 2) continue
    assert.ok(Math.max(...times.map((n) => n.ink.x)) - Math.min(...times.map((n) => n.ink.x)) < 1.5, `${at}: the times begin at one line`)
    for (const time of times) { const own = words.find((n) => n.id === time.id.replace('time', 'name')); assert.ok(Math.abs(own.ink.y - time.ink.y) < 3, `${at}: ${time.text} beside ${own.text}`) }
    for (const [i, time] of times.slice(1).entries()) assert.ok(top(time) > foot(times[i]), `${at}: ${time.text} under ${times[i].text}`)
  }
})
test('two groups with the same times are two tracks; a morning and an afternoon are not', () => {
  assert.deepEqual(slots(RAIL.tracks.content.sections).tracks, ['Front desk', 'Children’s rooms'])
  assert.deepEqual(slots(RAIL.tracks.content.sections).rows.map(({ items }) => items.length), [1, 2, 1, 2, 1, 2, 1])
  assert.equal(slots(RAIL.full.content.sections).tracks, null)
  // (what only one of them has keeps its place)
  const T = (time, name) => ({ time, name }), { rows } = slots([{ name: 'A', items: [T('9', 'a'), T('10', 'b'), T('12', 'c')] }, { name: 'B', items: [T('9', 'd'), T('11', 'e'), T('12', 'f')] }])
  assert.deepEqual(rows.map(({ time, items }) => [time, items.map(([, x, track]) => `${x.name}${track}`).join(' ')]), [['9', 'a0 d1'], ['10', 'b0'], ['11', 'e1'], ['12', 'c0 f1']])
})
test('a day with nothing named: four times to fill in, plainly ours', () => {
  const design = designFor('a program for our staff training day'), out = complete(byRule(design, DAY, 'program'), { design, kind: DAY, family: 'program', lang: 'en', now: NOW, samples: false })
  assert.deepEqual(out.sections[0].items.map(({ time, name }) => [time.text, name.text, time.sample && name.sample]), [['Time', 'How the day begins', true], ['Time', 'What comes next', true], ['Time', 'What happens after that', true], ['Time', 'How the day ends', true]])
  assert.equal(inUse('event-agenda'), false)
})
