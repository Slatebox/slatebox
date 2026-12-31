// A whole resume pasted into a resume page: their jobs newest first with their own years and words, every fact on the page or
// named in the reply, and no words of ours beside theirs.
import assert from 'node:assert/strict'
import test from 'node:test'
import './fixtures/studio-on.mjs'
import { loadContent } from 'slateboxjs/design'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { designOf, plainDesign } from '../web/app/imports/api/common/design/request.mjs'
import { doorAsk, startAsk } from '../web/app/imports/api/common/design/say.mjs'
import { resumeOf } from '../web/app/imports/api/common/make/resume.mjs'
import { galleryRows, pageOf, putOn, toldOf } from '../web/app/server/design/ready/gallery.mjs'
import { makeReady, pastedIn, servedAgain, servedBy } from '../web/app/server/design/ready/make.mjs'
import { designConfig } from '../web/app/server/design/config.mjs'
import { inPlans, placed, slateOf } from '../web/app/server/design/page.mjs'
import { cardRequest, designContext } from '../web/app/server/exec/design-draft.mjs'
import { piecesOf } from '../web/app/server/design/ready/lib/pour.mjs'
import { PASTED } from './fixtures/pasted-resumes.mjs'
import { WHOLE_RESUMES } from './fixtures/whole-resumes.mjs'

await loadContent()
const NOW = new Date(2026, 11, 27, 12), texts = (one) => (typeof one === 'string' ? [one] : one && typeof one === 'object' ? Object.values(one).flatMap(texts) : [])
const plain = (text) => String(text).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim(), about = (text) => JSON.stringify(text.slice(0, 60))
const row = {
  jobs: (all) => all.map(({ title, at, when, did }) => [title, at, when, did.length]), school: (all) => all.map(({ what, at, when }) => [what, at, when]),
  skills: (all) => all.map(({ text }) => text), languages: (all) => all.map(({ text }) => text), more: (all) => all.map(({ text }) => text),
}
/** Words that say what the paste is and no fact of theirs, and the name of a part a page shows without one. */
const NO_FACT = new Set('make me a my here is resume curriculum vitae please it look good name phone email address at professional summary objective profile professionnelle'.split(' '))

/** Twelve jobs with seven lines each, six schools, thirty skills: more than one page holds. */
const LONG = `Rosa Delgado\nForeman\nTucson, AZ | 520 555 0144 | rosa@example.com\n\nExperience\n${Array.from({ length: 12 }, (_, i) => `Foreman ${i + 1}, Builder${i + 1} Inc\n${2024 - i * 2} - ${2025 - i * 2}\n${Array.from({ length: 7 }, (_, k) => `- Led crew${i + 1}x${k + 1} through a job of its own kind`).join('\n')}`).join('\n\n')}\n\nEducation\n${Array.from({ length: 6 }, (_, i) => `Certificate in Trade${i + 1}, School${i + 1} College, ${1990 + i}`).join('\n')}\n\nSkills\n${Array.from({ length: 30 }, (_, i) => `skill${i + 1}`).join(', ')}`
const ALL = [...WHOLE_RESUMES, [LONG, {}]]

test(`${WHOLE_RESUMES.length} resumes are read into their parts, newest first, with nothing left over`, () => {
  for (const [text, want] of WHOLE_RESUMES) {
    const got = resumeOf(text)
    assert.ok(got, `${about(text)} is read as a resume`)
    for (const [part, told] of Object.entries(want)) assert.deepEqual(row[part]?.(got.content[part]) ?? got.content[part] ?? null, told, `${about(text)}: ${part}`)
    assert.deepEqual(got.left, [], about(text))
  }
})

test('whose year it is: a date alone under a line is that line\'s, however many follow, and a title keeps all its words', () => {
  const head = 'Nora Quist\nSite Manager\nDuluth, MN | Phone 218 555 0121\n\n', read = (text) => resumeOf(head + text).content
  const schools = read('Experience\nSite Manager, Northshore Builders\n2015 - Present\n\nEducation\nWelding Certificate, Harbor College\n2019\nRigging Certificate, Lakeside College\n2016\nHigh School Diploma, Denfeld High School\n2009')
  assert.deepEqual([schools.role, schools.phone, schools.place], ['Site Manager', '218 555 0121', 'Duluth, MN'])
  assert.deepEqual(row.school(schools.school), [['Welding Certificate', 'Harbor College', '2019'], ['Rigging Certificate', 'Lakeside College', '2016'], ['High School Diploma', 'Denfeld High School', '2009']])
  const jobs = read('Experience\nSite Manager, Northshore Builders\n2015 - Present\nCarpenter, Lakeside Homes\n2010 - 2015\nRoofer, Twin Ports Roofing\n2007 - 2010')
  assert.deepEqual(row.jobs(jobs.jobs), [['Site Manager', 'Northshore Builders', '2015 - Present', 0], ['Carpenter', 'Lakeside Homes', '2010 - 2015', 0], ['Roofer', 'Twin Ports Roofing', '2007 - 2010', 0]])
  // the date between where and what, as others keep it
  const between = read('Experience\nNorthshore Builders\n2015 - Present\nSite Manager\nLakeside Homes\n2010 - 2015\nCarpenter')
  assert.deepEqual(between.jobs.map(({ title, at, when }) => [title, at, when]), [['Site Manager', 'Northshore Builders', '2015 - Present'], ['Carpenter', 'Lakeside Homes', '2010 - 2015']])
})

for (const { id } of galleryRows({ kind: 'resume' })) test(`${id}: every fact of ${ALL.length} pasted resumes stands on the page, and no sample beside them`, async () => {
  for (const [text, want] of ALL) {
    const made = await pageOf({ template: id, words: text, kind: 'resume', now: NOW }), on = new Set(plain(made.notes.map((note) => note.text ?? '').join(' ')).split(' ')), left = plain(made.left.join(' ')).split(' ')
    const lost = [...new Set(plain(text.replace(/^Resume of /, '')).split(' '))].filter((word) => !on.has(word) && !left.includes(word) && !NO_FACT.has(word))
    assert.deepEqual(lost, [], `${about(text)}: words that are nowhere`)
    // (who it is about is the one thing asked for)
    assert.deepEqual(made.samples, want.name === null ? ['your name'] : [], about(text))
    assert.deepEqual(made.notes.filter(({ style }) => style.design?.slot === 'words').map((note) => note.text), want.name === null ? ['Your name'] : [], about(text))
    assert.deepEqual(made.faults ?? [], [], about(text))
    // and nothing on the page that they did not write, but the headings of its parts
    const theirs = new Set(plain(text).split(' ')), ours = made.notes.filter((note) => note.text && !plain(note.text).split(' ').some((word) => theirs.has(word))).map((note) => note.text)
    for (const words of ours) assert.ok(words.split(' ').length <= 3, `${about(text)}: “${words}” is not theirs`)
  }
})

// ---- longer than any page ----------------------------------------------------------------------------------------------------------------

const TOP = 'Nora Quist\nSite Manager\nDuluth, MN | 218 555 0121 | nora@example.com\n\n', many = (n, line) => Array.from({ length: n }, (_, i) => line(i + 1)).join('\n')
/** `letters` letters of sentences, each of them with a word of its own. */
const story = (letters, mark, stop = '.') => { let out = ''; for (let i = 1; out.length < letters; i += 1) out += `${out ? ' ' : ''}${stop ? 'She' : 'she'} kept ${mark}${i} running while the crew worked through the winter${stop}`; return out }
const HUGE = {
  'one job of 60 lines': `${TOP}Experience\nSite Manager, Northshore Builders\n2015 - Present\n${many(60, (i) => `- Finished lot${i} before the first frost of that year with a crew of nine, two cranes and no day lost to an accident, then handed the keys to a family that had waited for it since spring`)}\nCarpenter, Lakeside Homes\n2010 - 2015\n- Framed houses\n- Taught two apprentices\n\nEducation\nDiploma, Duluth Trade School\n2009\n\nSkills\nFraming, Roofing, Scheduling`,
  'a paragraph of 4,000 letters over the work': `${TOP}Summary\n${story(4000, 'site')}\n\nExperience\nSite Manager, Northshore Builders\n2015 - Present\n- Finished lots before the frost`,
  'a paragraph of 4,000 letters in a job, without a full stop': `${TOP}Experience\nSite Manager, Northshore Builders\n2015 - Present\n- ${story(4000, 'yard', '')}\n- Kept the books`,
  '150 skills, 45 schools and 40 other lines': `${TOP}Experience\nSite Manager, Northshore Builders\n2015 - Present\n- Finished lots before the frost\n\nEducation\n${many(45, (i) => `Certificate ${i}, Harbor${i} College\n${2024 - (i % 20)}`)}\n\nSkills\n${Array.from({ length: 150 }, (_, i) => `Skill${i + 1} work`).join(', ')}\n\nVolunteer\n${many(40, (i) => `- Cooked supper${i} for the neighbors`)}`,
  'one skill of 300 letters': `${TOP}Experience\nSite Manager, Northshore Builders\n2015 - Present\n- Finished lots before the frost\n\nSkills\nFraming, ${story(300, 'tool', '')}, Roofing`,
}
test('45 schools with a year under each: every one keeps its own', () => {
  const { school } = resumeOf(HUGE['150 skills, 45 schools and 40 other lines']).content
  assert.equal(school.length, 45)
  for (const { what, at, when } of school) { const i = Number(what.replace('Certificate ', '')); assert.deepEqual([at, when], [`Harbor${i} College`, String(2024 - (i % 20))]) }
})
const GOES_ON = /\((?:continued|continuación|continuação|suite|Fortsetzung)\)$/

for (const { id } of galleryRows({ kind: 'resume' })) for (const [called, text] of Object.entries(HUGE)) test(`${id}, ${called}: every word lies inside a page, and nothing is called without what belongs to it`, async () => {
  for (const size of ['letter', 'a4']) {
    const made = await pageOf({ template: id, words: text, kind: 'resume', size, now: NOW }), pages = made.notes.filter(({ style }) => style.page), on = new Set(plain(made.notes.map((note) => note.text ?? '').join(' ')).split(' '))
    assert.deepEqual([...new Set(plain(text).split(' '))].filter((word) => !on.has(word) && !NO_FACT.has(word)), [], `${size}: words that are nowhere`)
    assert.deepEqual([made.left, made.faults], [[], []], size)
    for (const [n, page] of pages.entries()) {
      const mine = made.notes.filter(({ text: words, style }) => words && style.design?.page === page.ids[0]), out = mine.filter((note) => note.x < page.x || note.y < page.y || note.x + note.width > page.x + page.width || note.y + note.height > page.y + page.height)
      assert.deepEqual(out.map((note) => note.text), [], `${size}, page ${n + 1}: past its edge`)
      // under a heading (or beside it), and under the name of a job, there is something of it on the same page
      for (const note of mine.filter(({ style, text: words }) => /^Heading|^Job \d+, title/.test(style.design.part) || GOES_ON.test(words)))
        assert.ok(mine.some((other) => other !== note && !/^Heading|, years$/.test(other.style.design.part) && other.y > note.y - 14 && other.y - note.y < 90 && Math.min(other.x + other.width, note.x + note.width) > Math.max(other.x, note.x) - 220), `${size}, page ${n + 1}: “${note.text}” stands alone`)
    }
    if (called === 'one job of 60 lines') {
      assert.ok(pages.length > 1)
      const again = made.notes.filter((note) => /^Job 1, title$/.test(note.style.design?.part) && note.style.design.page !== pages[0].ids[0]).map((note) => note.text)
      assert.ok(again.length && again.every((words) => words === 'Site Manager (continued)'), JSON.stringify(again))
      // in their order, each line once
      assert.deepEqual(made.notes.flatMap(({ text: words }) => /lot(\d+) /.exec(words ?? '')?.slice(1).map(Number) ?? []), Array.from({ length: 60 }, (_, i) => i + 1))
    }
  }
})

test('a text in pieces is the text again', () => {
  for (const text of ['Short one.', story(4000, 'a'), story(4000, 'b', ''), 'x'.repeat(700), `${'監督。'.repeat(200)}`, 'One.  Two spaces, and a line\nunder it. '.repeat(20), ...ALL.map(([one]) => one)]) { const all = piecesOf(text); assert.equal(all.join(''), text); assert.ok(all.every((one) => one.length <= 240), about(text)) }
})

// ---- asked for in Ask Slatebox -----------------------------------------------------------------------------------------------------------

const PAGE = 'design-page', wordsOf = (notes) => plain(notes.map((note) => (note.options ?? note).text ?? '').join(' '))
/** One made as a run makes it; an agent that is asked anything is a fault. */
async function run(design, served, count = 3) {
  const shown = [], result = await makeReady({ ask: async () => { throw new Error('nobody is asked') }, picture: async () => { throw new Error('no pictures here') }, publish: async (version) => { shown.push(version) } },
    { design, config: designConfig(), routes: { idea: { none: true } }, served, count, now: NOW })
  return { result, shown }
}
const askedFor = (text) => { const design = designContext(designOf('resume'), `make me a resume:\n${text}`, { nodes: [] }, NOW), served = servedBy(design, { least: 1 }); return { served, design: pastedIn(design, served) } }

test('a resume pasted into Ask Slatebox: three pages of their own words, no agent asked, and what is on none of them is named', async () => {
  for (const [text] of ALL) {
    const { served, design } = askedFor(text)
    assert.equal(served?.family, 'resume', about(text))
    assert.equal(design.ready?.by, 'pasted', about(text))
    const { result, shown } = await run(design, served)
    assert.deepEqual([result.state, shown.length, result.spent.calls], ['made', 3, 0], `${about(text)} ${JSON.stringify(result.log)}`)
    for (const { notes, left, say, words } of shown) {
      const on = new Set(wordsOf(notes).split(' ')), named = plain(left.join(' ')).split(' ')
      assert.deepEqual([...new Set(plain(text.replace(/^Resume of /, '')).split(' '))].filter((word) => !on.has(word) && !named.includes(word) && !NO_FACT.has(word)), [], `${about(text)}: words that are nowhere`)
      assert.ok(words.filter(({ sample }) => sample).length <= 1, about(text))
      assert.ok(!/wording is mine|could not write/.test(say), say)
      assert.equal(/words are yours, as you pasted them|Las palabras son tuyas|As palavras são suas|Les mots sont les vôtres|Die Worte sind deine/.test(say), !left.length, say)
    }
  }
})

// ---- a card out of a whole resume, on a finished template ------------------------------------------------------------------------
const CARD_OF = PASTED[0][0].split('\n').slice(1).join('\n')
async function fromRequest(front, body = CARD_OF, extra = {}) {
  const raw = `${front}\n${body}`, kind = plainDesign(raw) ?? startAsk(raw) ?? doorAsk(raw), card = cardRequest(kind, raw)
  const asked = { ...designContext(card.design, card.message, { nodes: [] }, NOW), ...extra }, served = servedBy(asked)
  assert.ok(served, front)
  const { shown, result } = await run(pastedIn(asked, served), served)
  return { served, result, card, takes: shown.filter(({ notes }) => notes).map(({ notes, say }) => ({ say, words: notes.map(({ text }) => String(text ?? '').replace(/\s+/g, ' ').trim()).filter(Boolean) })) }
}
const ONE_CARD = ['business card from this:', 'make a business card from this resume:', 'make a business card from my resume', 'from my resume make a business card:', 'use my resume to make me a business card', 'here is my resume, make a business card', 'here is my resume and a business card is what I need:', 'make a navy business card from this resume:']
// (one of their own jobs is no request)
const A_DESIGNER = CARD_OF.replace('Ran the weekend team', 'Resume and business card design').replace(/\nLincoln High School.*/, '\nDesigned business cards at Lincoln High')

test('a card asked for with a whole resume is a card in any words: what the resume says goes on it, the request never does, and what is left off is told', async () => {
  for (const front of ONE_CARD) {
    const { served, takes, result, card } = await fromRequest(front)
    assert.equal(served.family, 'business', front)
    assert.equal(takes.length, 3, front)
    assert.equal(result.spent.calls, 0, 'nobody is asked')
    for (const { words, say } of takes) {
      for (const text of words) assert.ok(['Maya Delgado', 'Store Manager', '555-0117', 'maya.delgado@example.com', 'Portland, OR', 'MD'].includes(text), `${front}: “${text}”`)
      for (const text of ['Maya Delgado', 'Store Manager', '555-0117', 'maya.delgado@example.com', 'Portland, OR']) assert.ok(words.includes(text), `${front}: ${text} is on it`)
      assert.ok(say.startsWith(card.says) && /left off, like the experience, education and skills/.test(say), `${front}: ${say}`)
    }
  }
})

test('the color a card out of a resume is asked for in is on it, however it is said', async () => {
  for (const front of ['make a business card from this resume, in navy:', 'make a navy business card from this resume:', 'here is my resume, make a business card in navy', 'make a business card from this resume. use navy']) {
    const raw = `${front}\n${CARD_OF}`, card = cardRequest(plainDesign(raw) ?? startAsk(raw) ?? doorAsk(raw), raw), asked = designContext(card.design, card.message, { nodes: [] }, NOW), served = servedBy(asked)
    const { shown } = await run(pastedIn(asked, served), served), takes = shown.filter(({ notes }) => notes)
    assert.equal(takes.length, 3, front)
    for (const { notes } of takes) assert.match(JSON.stringify(notes), /#14264a/i, front)
  }
})

test('a line of the resume that names resumes and cards asks for nothing', async () => {
  const { served, takes } = await fromRequest('make a business card from this resume:', `${A_DESIGNER}\nResume and business card design`)
  assert.equal(served.family, 'business')
  for (const { words } of takes) assert.doesNotMatch(words.join(' '), /design/i)
})

test('nobody knows whose resume it is: a place is held for the name, and the reply asks for it', async () => {
  const [text] = PASTED.find(([, who]) => !who), { takes } = await fromRequest('make a business card from this resume:', text)
  for (const { say } of takes) assert.match(say, /What name goes on the card\?/)
})

test('a resume and a card asked for together: the resume with every word of theirs, and how to get the card', async () => {
  for (const front of ['make me a resume and a business card:', 'make a business card and a resume from this:', 'I need a resume and matching business cards', 'business card and resume from this:']) {
    const { served, takes } = await fromRequest(front)
    assert.equal(served.family, 'resume', front)
    for (const { words, say } of takes) {
      const all = words.join(' ')
      for (const text of ['Green Leaf Market', 'Corner Books', 'Portland State University', 'Lincoln High School']) assert.ok(all.includes(text), `${front}: ${text}`)
      assert.doesNotMatch(all, /business card|Job title|Employer, town|A skill/i, front)
      assert.match(say, /^This is the resume\. For the business card, paste the resume again and ask for the card alone\./)
    }
  }
})

test('words about a resume are no resume: the agent is asked as before', () => {
  for (const words of ['make a resume for a nurse', 'a resume for Priya Shah, store manager, 512 555 0148']) {
    const design = designContext(designOf('resume'), words, { nodes: [] }, NOW), served = servedBy(design, { least: 1 })
    assert.equal(pastedIn(design, served), design)
  }
})

test('changed by talking: the one line changes, every other word of theirs stays, and none of ours comes', async () => {
  for (const [text] of ALL) {
    const { served, design } = askedFor(text), { shown: [first] } = await run(design, served, 1), record = first.ready
    const nodes = slateOf(placed(first.notes, { x: 300, y: 40, id: PAGE })).nodes, words = 'my phone is 555 0199'
    const again = { ...designContext(designOf('design'), words, { nodes }, NOW, [{ message: record.words }]), page: record.page, again: { record, pageId: PAGE, parts: [{ part: 'phone', text: '555 0199' }], nodes } }
    const { result, shown } = await run(again, servedAgain(record), 1)
    assert.equal(result.state, 'made', `${about(text)} ${JSON.stringify(result.log)}`)
    const next = inPlans(shown[0].change.operations).reduce((slate, operations) => applyPlanToJSON(slate, { message: 'x', operations: structuredClone(operations) }).slate, { options: {}, nodes }).nodes
    const was = record.content.phone ? new Set(plain(record.content.phone).split(' ')) : new Set(), on = new Set(wordsOf(next).split(' '))
    assert.ok(on.has('0199'), about(text))
    assert.deepEqual([...new Set(wordsOf(nodes).split(' '))].filter((word) => !on.has(word) && !was.has(word)), [], `${about(text)}: words lost by the change`)
    assert.deepEqual([...on].filter((word) => !wordsOf(nodes).split(' ').includes(word) && !['555', '0199'].includes(word)), [], `${about(text)}: words nobody wrote`)
    assert.equal(shown[0].ready.by, 'pasted')
  }
})

test('what has no place on the page is said first, and that every word is there only when it is', async () => {
  assert.equal(toldOf({ say: '', left: [] }), 'Every word you gave me is on it.')
  assert.equal(toldOf({ say: 'Still to say: your name.', left: ['Eagle Scout', 'Notary'] }), 'I had no room for: Eagle Scout; Notary. Still to say: your name.')
  assert.equal(toldOf({ say: '', left: ['Eagle Scout'] }), 'I had no room for: Eagle Scout.')
  // the reply in Ask Slatebox, for a resume with a line that found no place
  const { served, design } = askedFor(WHOLE_RESUMES[0][0]), { shown } = await run({ ...design, ready: { ...design.ready, left: ['Eagle Scout'] } }, served)
  for (const { left, say } of shown) { assert.ok(left.includes('Eagle Scout')); assert.doesNotMatch(say, /words are yours/) }
})

test('one opened from the finished pages keeps to their words after a change too', async () => {
  for (const [text] of ALL) {
    const made = await pageOf({ template: 'resume/clear-line', words: text, kind: 'resume', now: NOW }), { record, open, plans } = putOn(made, { x: 300, y: 40, id: PAGE })
    const nodes = plans.reduce((slate, plan) => applyPlanToJSON(slate, structuredClone(plan)).slate, { options: {}, nodes: [] }).nodes, words = 'my phone is 555 0199'
    const again = { ...designContext(designOf('design'), words, { nodes }, NOW, [{ message: record.words }]), page: record.page, again: { record, pageId: open, parts: [{ part: 'phone', text: '555 0199' }], nodes } }
    const { result, shown } = await run(again, servedAgain(record), 1)
    assert.equal(result.state, 'made', `${about(text)} ${JSON.stringify(result.log)}`)
    const next = inPlans(shown[0].change.operations).reduce((slate, operations) => applyPlanToJSON(slate, { message: 'x', operations: structuredClone(operations) }).slate, { options: {}, nodes }).nodes
    assert.deepEqual([...new Set(wordsOf(next).split(' '))].filter((word) => !wordsOf(nodes).split(' ').includes(word) && !['555', '0199'].includes(word)), [], `${about(text)}: words nobody wrote`)
  }
})

// ---- changed after a hand was on it ------------------------------------------------------------------------------------------------------

/** A page of it on a slate, what a hand does to its notes, then a change by talking. → the words before and after, note by note. */
async function handled(text, template, hand, { kind = 'resume', words = 'my phone is 555 0199', parts = [{ part: 'phone', text: '555 0199' }] } = {}) {
  const made = await pageOf({ template, words: text, kind, now: NOW }), { record, open, plans } = putOn(made, { x: 300, y: 40, id: PAGE })
  const drawn = plans.reduce((slate, plan) => applyPlanToJSON(slate, structuredClone(plan)).slate, { options: {}, nodes: [] }).nodes, nodes = hand(drawn.map((node) => structuredClone(node)))
  const again = { ...designContext(designOf('design'), words, { nodes }, NOW, [{ message: record.words }]), page: record.page, again: { record, pageId: open, parts, nodes } }
  const { result, shown } = await run(again, servedAgain(record), 1)
  assert.equal(result.state, 'made', JSON.stringify(result.log))
  const next = inPlans(shown[0].change.operations).reduce((slate, operations) => applyPlanToJSON(slate, { message: 'x', operations: structuredClone(operations) }).slate, { options: {}, nodes }).nodes
  return { drawn, nodes, next, content: shown[0].ready.content }
}
const noteWith = (nodes, pattern) => nodes.filter(({ options }) => pattern.test(options.text ?? ''))
const missing = (from, to, but = []) => { const on = new Set(wordsOf(to).split(' ')); return [...new Set(wordsOf(from).split(' '))].filter((word) => !on.has(word) && !['218', '0121', '512', '0148', ...but].includes(word)) }

for (const template of ['resume/clear-line', 'resume/side-column', 'resume/ledger']) for (const called of ['one job of 60 lines', 'a paragraph of 4,000 letters over the work', 'a paragraph of 4,000 letters in a job, without a full stop']) {
  const text = called.includes('over the work') ? HUGE[called].replace(story(4000, 'site'), story(9000, 'site')) : called.includes('in a job') ? HUGE[called].replace(story(4000, 'yard', ''), story(9000, 'yard', '')) : HUGE[called]
  test(`${template}, ${called}: what a hand wrote on any page of it is still there after a change by talking`, async () => {
    // a long text of a hand's own at the end of the first note that is a part of it: the breaks after it all move
    const added = Array.from({ length: 60 }, (_, i) => `mine${i}`).join(' '), first = called.startsWith('one job') ? /lot3 / : /(?:site|yard)1 /
    const { drawn, nodes, next, content } = await handled(text, template, (all) => { noteWith(all, first)[0].options.text += ` ${added}`; return all })
    assert.ok(drawn.filter(({ options }) => options.page).length > 1)
    assert.deepEqual(missing(nodes, next), [])
    // it is a part of the text now, so the pages after it make room
    assert.ok(texts(content).some((one) => one.includes(added)))
    assert.ok(wordsOf(next).includes('mine59'))
  })
  test(`${template}, ${called}: a note taken off by hand stays off, and no other goes with it`, async () => {
    const { drawn, nodes, next } = await handled(text, template, (all) => { const off = noteWith(all, /lot5 |(?:site|yard)1 /)[0]; return all.filter((node) => node !== off) })
    const off = [...new Set(wordsOf(drawn).split(' '))].filter((word) => !wordsOf(nodes).split(' ').includes(word))
    assert.ok(off.length)
    // (with a page's words gone there is a page less, and its number and “(continued)” with it: those are ours)
    assert.deepEqual(missing(nodes, next, ['2', '3', '4', 'continued']), [])
    assert.deepEqual(wordsOf(next).split(' ').filter((word) => off.includes(word)), [])
  })
}

test('a dish taken off a menu by hand stays off, and the one after it keeps its place', async () => {
  const text = 'Dinner menu for Harbor Kitchen\nStarters\nOysters 14\nChowder 9\nBeet salad 11\nMains\nHalibut 28\nShort rib 26\nMushroom risotto 21'
  for (const { id } of galleryRows({ kind: 'menu' })) {
    const { drawn, nodes, next } = await handled(text, id, (all) => all.filter((node) => !/Chowder/.test(node.options.text ?? '')), { kind: 'menu', words: 'call it Harbor Table', parts: [{ part: 'title', text: 'Harbor Table' }] })
    assert.ok(nodes.length < drawn.length, id)
    // (its price goes with it: a price of nothing says nothing)
    assert.deepEqual([missing(nodes, next, ['kitchen', '9']), wordsOf(next).includes('chowder')], [[], false], id)
  }
})
