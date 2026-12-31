// Business cards and resumes from finished templates: who is served, what a page may say, and what it never says for somebody.
import assert from 'node:assert/strict'
import test from 'node:test'
import './fixtures/studio-on.mjs'
import '../web/app/imports/api/common/design/fonts/offer-here.mjs'
import { designOf as named } from '../web/app/imports/api/common/design/request.mjs'
import { samplesLeft, headingsIn, LANGS } from '../web/app/imports/api/common/design/samples.mjs'
import { designContext } from '../web/app/server/exec/design-draft.mjs'
import { byRule, complete, tradeOf } from '../web/app/server/design/ready/complete.mjs'
import { checkContent, mended, nearFault, placedIn, readAnswer, without } from '../web/app/server/design/ready/guard.mjs'
import { askedKind, kindFor, readyAsk } from '../web/app/server/design/ready/kinds.mjs'
import { TEMPLATES } from '../web/app/server/design/ready/index.mjs'
import { servedBy } from '../web/app/server/design/ready/make.mjs'

const NOW = new Date('2026-12-26T12:00:00Z')
const designOf = (text, earlier = null) => designContext({ id: null, ...readyAsk(text, { open: true }) }, earlier ? `${earlier}\n${text}` : text, null, NOW)
const texts = (value) => (typeof value === 'string' ? [value] : value && typeof value === 'object' ? (value.sample ? [value.text] : Object.values(value).flatMap(texts)) : [])
const whole = (text, content = null, lean = 0) => { const design = designOf(text), kind = kindFor(design), family = { 'business-card': 'business', resume: 'resume' }[kind.id]; return complete(content ?? byRule(design, kind, family), { design, kind, family, lang: 'en', now: NOW, lean }) }

for (const [ask, family, id, page] of [['A business card for my dog walking service', 'business', 'business-card', '3.5 x 2 inches'], ['A resume for a nurse', 'resume', 'resume', '8.5 x 11 inches'], ['Eine Visitenkarte für meine Tischlerei', 'business', 'business-card', '85 x 55 mm'], ['Un currículum para una enfermera', 'resume', 'resume', '8.5 x 11 inches'], ['Un CV pour une infirmière', 'resume', 'resume', 'A4']]) {
  test(`"${ask}" is made from finished ${family} templates`, () => {
    const design = designOf(ask), served = servedBy(design)
    assert.ok(served, 'a family of finished templates makes it')
    assert.equal(served.family, family)
    assert.equal(served.own, true)
    assert.equal(served.kind.id, id)
    assert.equal(served.page.said, page)
    assert.ok(served.offered.length >= 3, `three to choose from, not ${served.offered.length}`)
  })
}

test('a resume is the paper, not the verb; a curriculum is what a school teaches', () => {
  for (const ask of ['make a resume', 'resume', 'my resume', 'I need a nursing resume', 'a one page resume for a teacher', 'create my resume: Ana Ruiz, nurse', 'design a resume and cover letter', 'mi currículum', 'crea un curriculum para mi hermana', 'meu currículo', 'mein Lebenslauf']) assert.equal(askedKind(ask, { open: true })?.id, 'resume', ask)
  for (const ask of ['resume where I left off', 'resume the timer', 'please resume', 'classes resume on Monday', 'we resume at 9', 'I need to resume work', 'resume tips', 'curriculum for my class', 'a curriculum map for third grade', 'our school resumes in January']) assert.notEqual(askedKind(ask, { open: true })?.id, 'resume', ask)
  assert.notEqual(kindFor({ label: 'announcement', words: 'an announcement: classes resume on March 3' })?.id, 'resume')
})

test('a whole working life may be pasted after the word resume, and nothing else that long asks for a page', () => {
  const life = Array.from({ length: 60 }, (_, n) => `Fitter at crane yard number ${n + 1} from ${1960 + n} to ${1961 + n}, and kept the tools and the stores there in order.`).join('\n')
  assert.ok(life.length > 4000)
  assert.equal(askedKind(`A resume for Bo Lind\n${life}`, { open: true })?.id, 'resume')
  assert.equal(askedKind(`A flyer for Bo Lind\n${life}`, { open: true }), null)
})
test('no font whose name has a word that begins with a digit: the canvas cannot name it', () => {
  const all = []
  // ("Source Serif 4" without quotes is no family to a browser: its lines are measured in another face and run off the page)
  for (const { id, load } of TEMPLATES.filter(({ family }) => ['business', 'resume'].includes(family))) all.push(load().then(({ default: one }) => { for (const roles of Object.values(one.pairs)) for (const { family } of Object.values(roles)) assert.doesNotMatch(family, /(?:^| )\d/, id) }))
  return Promise.all(all)
})
test('what they do is theirs, and a name is no trade', () => {
  const kind = (text) => kindFor(designOf(text)), trade = (text) => tradeOf(designOf(text), kind(text))
  assert.equal(trade('A business card for my dog walking service'), 'Dog walking service')
  assert.equal(trade('A resume for a nurse'), 'Nurse')
  assert.equal(trade('a business card for Nadia Bell, dog walker'), null)
  assert.equal(trade('a business card for my business'), null)
  assert.equal(trade('a business card'), null)
})

test('without an agent their own words go where they belong', () => {
  const card = whole('Business card for Nadia Bell, dog walker, 555-0142, nadia@bell.example')
  assert.deepEqual([card.who, card.role, card.phone, card.email, card.host], ['Nadia Bell', 'Dog walker', '555-0142', 'nadia@bell.example', null])
  const page = whole('A resume for Ana Ruiz, nurse, 555-0142')
  assert.deepEqual([page.name, page.role, page.phone, page.email], ['Ana Ruiz', 'Nurse', '555-0142', null])
})

test('a card asks for what is missing in at most four samples, and a missing phone is no hole', () => {
  for (const ask of ['a business card', 'A business card for my dog walking service', 'business card for Nadia Bell']) {
    const samples = texts(Object.fromEntries(Object.entries(whole(ask)).filter(([, value]) => value?.sample)))
    assert.ok(samples.length <= 4, `${ask}: ${samples}`)
  }
  const mail = whole('Business card for Nadia Bell, dog walker, nadia@bell.example')
  assert.equal(mail.phone, null)
})

test('a resume never says a job, a year, a degree or a number for somebody', () => {
  const page = whole('A resume for a nurse')
  assert.equal(page.form, true)
  const all = texts({ ...page, headings: null, labels: null, thing: null, lang: null })
  assert.ok(all.every((text) => !/\d/.test(text)), all.join(' | '))
  assert.equal(page.role, 'Nurse')
  for (const job of page.jobs) assert.ok(job.title.sample && job.at.sample && job.when.sample && job.did.every(({ text }) => text.sample))
  assert.ok(samplesLeft([{ id: 'a', slot: 'words', text: page.jobs[0].title.text }]), 'the check before a download names it')
  // what an agent makes up is taken off, and its job with it
  const design = designOf('A resume for a nurse, Ana Ruiz'), made = readAnswer({ words: { name: 'Ana Ruiz', role: 'Nurse', about: 'Compassionate nurse with ten years of experience.', phone: '', email: '', place: '', link: '', jobs: [{ title: 'Nurse', at: 'Mercy Hospital', when: '2015 to 2020', did: [{ text: 'Led a team of twelve' }] }], school: [{ what: 'Bachelor of Science in Nursing', at: 'State University', when: '2014' }], skills: [{ text: 'Patient care' }], languages: [], more: [] } }, 'resume').content
  const { bad } = checkContent(made, 'resume', { design, lang: 'en', kind: 'Resume' })
  for (const part of ['about', 'jobs.0.at', 'jobs.0.when', 'jobs.0.did.0.text', 'school.0.what', 'school.0.at', 'school.0.when', 'skills.0.text']) assert.ok(bad.some((one) => one.part === part), part)
  const left = without(made, bad, 'resume')
  assert.ok(!JSON.stringify(left).match(/Mercy|2015|State|twelve|Compassionate|Patient/))
})

const TOLD = 'A resume for Ana Ruiz, registered nurse in Dunmore. 555-0142, ana@ruiz.example. Since 2019 I am a charge nurse at Mercy Hospital, Dunmore, where I train new nurses and plan the night shifts for a ward of 24 beds. From 2015 to 2019 I was a staff nurse at Ashby Clinic, I cared for children after surgery. Bachelor of Nursing, Hollis College, 2015. I speak Spanish and English. I know wound care, triage and IV therapy.'
const GOOD = { name: 'Ana Ruiz', role: 'Registered nurse', about: '', phone: '555-0142', email: 'ana@ruiz.example', place: 'Dunmore', link: '', jobs: [{ title: 'Charge nurse', at: 'Mercy Hospital, Dunmore', when: 'Since 2019', did: [{ text: 'Train new nurses' }, { text: 'Plan the night shifts for a ward of 24 beds' }] }, { title: 'Staff nurse', at: 'Ashby Clinic', when: '2015 to 2019', did: [{ text: 'Cared for children after surgery' }] }], school: [{ what: 'Bachelor of Nursing', at: 'Hollis College', when: '2015' }], skills: [{ text: 'Wound care' }, { text: 'Triage' }, { text: 'IV therapy' }], languages: [{ text: 'Spanish' }, { text: 'English' }], more: [] }

test('what they told of their work stands as they told it', () => {
  const design = designOf(TOLD), content = readAnswer({ words: GOOD, lang: 'en' }, 'resume').content, { bad, missing } = checkContent(content, 'resume', { design, lang: 'en', kind: 'Resume' })
  assert.deepEqual(bad, [])
  assert.deepEqual(missing, [])
  const page = complete(content, { design, kind: kindFor(design), family: 'resume', lang: 'en', now: NOW })
  assert.equal(page.form, false)
  assert.equal(texts(page.jobs).length, 9)
})

test('two jobs in one place, and a job with nothing said of it, both stay', () => {
  const design = designOf('A resume for Bo Lind: teacher at Maple Hill School 2010 to 2015, teacher at Maple Hill School again since 2018')
  const content = readAnswer({ words: { name: 'Bo Lind', role: 'Teacher', jobs: [{ title: 'Teacher', at: 'Maple Hill School', when: 'since 2018', did: [] }, { title: 'Teacher', at: 'Maple Hill School', when: '2010 to 2015', did: [] }] } }, 'resume').content
  const { bad } = checkContent(content, 'resume', { design, lang: 'en', kind: 'Resume' })
  assert.deepEqual(bad, [])
  assert.equal(without(content, bad, 'resume').jobs.length, 2)
})

test('their words in another ending are theirs, a trait they never named is not', () => {
  const design = { ...designOf('A resume for a cook. I cook for 80 guests and I manage the kitchen'), known: '' }
  assert.equal(nearFault('Cooked for 80 guests, managing the kitchen', { design }), null)
  // a number in words close to theirs is another number, and reads as no strange word (guard.mjs countFault)
  const seven = { ...designOf('A resume for a cook. I cook for seven families'), known: '' }
  assert.equal(nearFault('Cooked for seven families', { design: seven }), null)
  assert.equal(nearFault('Cooked for seventy families', { design: seven }), 'it says a number ("seventy")')
  for (const text of ['Award-winning cook for 80 guests', 'Cook for 90 guests', 'Passionate about the kitchen', 'Manage a kitchen of twelve']) assert.ok(nearFault(text, { design }), text)
})

test('what was left out finds its place, a phone where a phone goes', () => {
  const card = placedIn({ who: 'Bo', offers: [] }, 'business', [{ said: '555-0142', why: 'a phone of theirs' }, { said: 'bo@lind.example', why: 'an email of theirs' }, { said: 'Night calls', why: 'something they said' }])
  assert.deepEqual([card.content.phone, card.content.email, card.content.offers, card.left], ['555-0142', 'bo@lind.example', [{ text: 'Night calls' }], []])
  const page = placedIn({ name: 'Bo', jobs: [] }, 'resume', [{ said: '555-0142', why: 'a phone of theirs' }])
  assert.equal(page.content.phone, '555-0142')
})

test('the headings are there in every language, and the agent\'s own label finds the kind', () => {
  for (const lang of LANGS) assert.ok(Object.values(headingsIn(lang)).every(Boolean))
  for (const label of ['business card', 'resume']) assert.equal(named(label)?.id, label.replace(' ', '-'))
})

test('a job and a school taken off by talking are gone, not a sample in their place', () => {
  const content = { name: 'Bo Lind', jobs: [{ title: 'Teacher', at: 'Maple Hill School', when: 'since 2018', did: [{ text: 'Taught grade 4' }] }, { title: 'Clerk', at: 'Town hall', when: '2010', did: [] }], school: [{ what: 'Diploma', at: 'Hollis College', when: '2009' }] }
  const off = (row, parts) => parts.map((part) => ({ part: `${row}.${part}`, text: '' }))
  const next = mended(content, 'resume', [...off('jobs.1', ['title', 'at', 'when']), ...off('school.0', ['what', 'at', 'when'])])
  assert.deepEqual(next.jobs.map(({ title }) => title), ['Teacher'])
  assert.deepEqual(next.school, [])
  assert.equal(mended(content, 'resume', off('jobs.0', ['title', 'at', 'when'])).jobs.length, 2, 'a job that still has a line of what was done stays')
})

test('a name of two lines keeps its deep letters off the line under it', async () => {
  const { contentFrom, pageOf } = await import('../web/app/server/design/ready/gallery.mjs'), jobs = [0, 1, 2, 3].flatMap((i) => [[`jobs.${i}.title`, 'Senior engineer for lock gates'], [`jobs.${i}.at`, 'Hollis River Navigation Company, Dunmore'], [`jobs.${i}.when`, '2011 to 2017']])
  const { content } = contentFrom('resume', { name: 'Wilhelmina Featherstonehaugh-Montgomery', role: 'Head of maintenance for bridges and harbor buildings', phone: '555-0142', ...Object.fromEntries(jobs) })
  const { notes } = await pageOf({ template: 'resume/center-serif', content }), at = (part) => notes.find(({ style }) => style.design?.part === part)
  const name = at('Name'), role = at('What you do'), size = name.style.fontSize
  // (by its lines: its box holds a little more)
  const lines = name.text.split('\n').length, gap = role.y - (name.y + lines * size * name.style.lineHeight)
  assert.equal(lines, 2); assert.ok(gap >= size * 0.24, `${gap} under letters of ${size}`)
})
