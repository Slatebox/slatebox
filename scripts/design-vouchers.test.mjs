// Vouchers from finished templates: a shop's at the till, a restaurant's for an amount, one made at home. What it is worth is the largest
// thing on it, what is written by hand is a line with its label and nothing on it, and no amount, number or day is ever ours.
import assert from 'node:assert/strict'
import test from 'node:test'
import './fixtures/studio-on.mjs'
import { cardOf } from './fixtures/design-ready/open-parts.mjs'
import { CASES as FINE } from './fixtures/design-ready/voucher/fine-frame.cases.mjs'
import { CASES as RIBBON } from './fixtures/design-ready/voucher/ribbon.cases.mjs'
import { CASES as STUB } from './fixtures/design-ready/voucher/stub.cases.mjs'
import { designContext } from '../web/app/server/exec/design-draft.mjs'
import { designOf } from '../web/app/imports/api/common/design/request.mjs'
import { fillTool } from '../web/app/server/design/ready/ask.mjs'
import { byRule, complete } from '../web/app/server/design/ready/complete.mjs'
import { TEMPLATES } from '../web/app/server/design/ready/index.mjs'
import { isForUs } from '../web/app/server/design/ready/guard.mjs'
import { IN_USE, inUse } from '../web/app/server/design/ready/in-use.mjs'
import { kindById, kindFor } from '../web/app/server/design/ready/kinds.mjs'
import { checkOf } from '../web/app/server/design/ready/lib/check.mjs'
import { FAMILIES } from '../web/app/server/design/ready/lib/families.mjs'
import { fill } from '../web/app/server/design/ready/lib/fill.mjs'
import { servedBy } from '../web/app/server/design/ready/make.mjs'

const NOW = new Date('2026-12-27T12:00:00Z'), KIND = kindById('gift-certificate'), ALL = { 'voucher/fine-frame': FINE, 'voucher/ribbon': RIBBON, 'voucher/stub': STUB }
const load = async (id) => (await import(`../web/app/server/design/ready/templates/${id}.mjs`)).default, designFor = (text, label = 'gift-card', paper = null) => designContext(designOf(label), text, { nodes: [] }, NOW, [], null, paper)
const wordsOf = (made) => made.pages.flatMap(({ notes }) => notes.map(({ text }) => text ?? '')).join('\n').replace(/\s+/g, ' '), textOf = (v) => (typeof v === 'string' ? v : v?.text ?? null)
const each = async (see) => { for (const [id, cases] of Object.entries(ALL)) for (const [name, one] of Object.entries(cases)) await see(fill(await load(id), one.content, one), one, `${id} ${name}`) }
const made = (words, content, more = {}) => { const design = designFor(words); return complete(content ?? byRule(design, KIND, 'voucher'), { design, kind: KIND, family: 'voucher', lang: 'en', now: NOW, samples: false, ...more }) }

test('three looks, each on a third of a Letter page, on 210 x 99 mm and on a phone', () => {
  const mine = TEMPLATES.filter(({ family }) => family === 'voucher')
  assert.deepEqual(mine.map(({ id }) => id), Object.keys(ALL))
  for (const { id, sizes, kinds } of mine) assert.deepEqual([sizes, kinds], [['voucher-us', 'voucher', 'story'], ['gift-certificate']], id)
})
test('every word they gave stands on it, and every label', async () => {
  await each((page, { content }, at) => { const on = wordsOf(page); for (const text of [content.host, content.title, content.worth, content.more, content.notes, content.reach, ...content.lines.flatMap(({ label, value }) => [label, value])].map(textOf).filter(Boolean)) assert.ok(on.includes(text), `${at}: ${text}`) })
})
test('what is written by hand is a line and nothing else, with room over it for a pen; what they gave stands on its line', async () => {
  await each((page, { content }, at) => {
    const { notes } = page.pages[0], per = page.page.unit === 'px' ? page.page.width / 390 : 1
    for (const { id, value } of content.lines) {
      const line = notes.find((note) => note.id === `${id}_line`), on = notes.find((note) => note.id === id)
      assert.ok(line && line.w > 90 * per, `${at}: ${id} ${line?.w}`)
      if (value) { assert.ok(on.y < line.y && on.x >= line.x - 8 * per, `${at}: ${id} is not on its line`); continue }
      assert.equal(on, undefined, `${at}: ${id}`)
      const above = notes.filter((note) => note.words && note.ink && note.ink.x < line.x + line.w && note.ink.x + note.ink.w > line.x + 2 && note.ink.y + note.ink.h <= line.y + 1).map((note) => note.ink.y + note.ink.h)
      assert.ok(line.y - Math.max(0, ...above) > 15 * per, `${at}: ${id} has no room for a pen`)
    }
  })
})
test('what it is worth is the largest on it, twice the next at least when it is an amount', async () => {
  await each((page, { content }, at) => {
    const words = page.pages[0].notes.filter((note) => note.words), worth = words.find(({ id }) => id === 'worth'), next = Math.max(...words.filter((note) => note !== worth).map(({ size }) => size))
    assert.ok(worth.size > next * (textOf(content.worth).length < 9 ? 2 : 1.15), `${at}: ${worth.size} beside ${next}`)
  })
})
test('every page is whole: nothing lies on another, nothing too small or too pale, no empty field', async () => {
  await each((page, one, at) => page.pages.forEach((sheet, i) => assert.deepEqual(checkOf(sheet, page.c, page.page, null), [], `${at} ${i + 1}`)))
})
test('nothing said yet: no amount of ours, the lines stay open, and the reply says that the day is open', () => {
  const out = made('a gift voucher for our bike shop')
  assert.equal(out.worth.sample, true)
  assert.doesNotMatch(out.worth.text, /\d/)
  assert.deepEqual(out.lines.map(({ id, value }) => [id, value]), [['to', null], ['from', null], ['until', null], ['number', null]])
  assert.deepEqual(out.unsaid.map(({ asks }) => asks), ['until when it is valid'])
  const told = made('a gift voucher', { title: 'Gift voucher', host: 'Pine Bikes', worth: '$60', until: 'June 1, 2027' })
  assert.deepEqual([told.worth, told.lines[2].value, told.unsaid], ['$60', 'June 1, 2027', undefined])
})
test('one made at home has the two names, and no number nor day unless they gave them', () => {
  assert.deepEqual(made('a homemade voucher for my mom, two evenings of babysitting', { title: 'A voucher for you', worth: 'Two evenings of babysitting', to: 'Mom' }).lines.map(({ id, value }) => [id, value]), [['to', 'Mom'], ['from', null]])
  assert.deepEqual(made('a voucher for my dad, good until June 1', { title: 'A voucher for you', worth: 'A car wash', until: 'June 1' }).lines.map(({ id }) => id), ['to', 'from', 'until'])
})
test('without an agent the amount is still theirs, and a discount or a day is none', () => {
  for (const [words, worth] of [['a gift certificate for $50', '$50'], ['a gift voucher worth 40 €', '40 €'], ['a $1,250 gift certificate for our spa', '$1,250'], ['a gift voucher, 20% off, until May 3', null]]) assert.equal(byRule(designFor(words), KIND, 'voucher').worth, worth, words)
})
test('the agent is asked for every part, and for no amount, name or day they did not give', () => {
  const { words } = fillTool('voucher').parameters.properties
  assert.deepEqual(Object.keys(words.properties), Object.keys(FAMILIES.voucher.parts))
  assert.match(words.properties.worth.description, /empty when they did not say/)
  assert.match(words.properties.until.description, /empty when they gave none/)
})
test('what it is worth is never printed unnoticed: while nobody said it, the Download card names it, in every look and language', async () => {
  for (const id of Object.keys(ALL)) for (const [size, lang, says] of [['voucher-us', 'en', 'What it is worth'], ['story', 'en', 'What it is worth'], ['voucher', 'es'], ['voucher', 'pt'], ['voucher', 'fr'], ['voucher', 'de']]) {
    const words = 'a gift voucher for Pine Bikes', design = designFor(words), out = complete({ title: 'Gift voucher', host: 'Pine Bikes' }, { design, kind: KIND, family: 'voucher', lang, now: NOW, samples: false }), card = cardOf(fill(await load(id), out, { size }), 'Gift voucher')
    assert.equal(card, `“${says ?? out.worth.text}” is still a stand-in.`, `${id} ${size} ${lang}`)
    assert.equal(cardOf(fill(await load(id), { ...out, worth: '$60' }, { size }), 'Gift voucher'), null, id)
  }
})
test('a promise in words is large, too, and what is said of its use stands clear of the address', async () => {
  await each((page, { size, content }, at) => {
    const notes = page.pages[0].notes, one = (id) => notes.find((note) => note.id === id), [use, reach, worth] = ['notes', 'reach', 'worth'].map(one)
    if (use && reach) assert.ok(reach.ink.y - (use.ink.y + use.ink.h) > use.size * 0.75, `${at}: ${(reach.ink.y - use.ink.y - use.ink.h).toFixed(1)}`)
    if (size !== 'story' && textOf(content.worth).split(' ').length > 3) assert.ok(worth.size >= 44, `${at}: ${worth.size}`)
  })
})
test('not in use yet: such a request goes the way it goes today; switched on, it opens on the paper of its place', () => {
  const words = 'a gift voucher for our bike shop, one full tune-up', was = IN_USE['gift-certificate']
  assert.equal(inUse('gift-certificate'), false)
  assert.ok(!servedBy(designFor(words)))
  try {
    IN_USE['gift-certificate'] = true
    for (const [text, paper, said] of [[words, null, '8.5 x 3.67 inches'], [words, 'a4', '210 x 99 mm'], [`${words}, 210 x 99 mm`, null, null], [`${words} for a phone, 1080 x 1920`, null, null]]) { const one = servedBy(designFor(text, 'gift-card', paper)); assert.deepEqual([one?.kind.id, one?.offered.length], ['gift-certificate', 3], text); if (said) assert.equal(one.page.said, said, text) }
    assert.equal(servedBy(designFor('a poster for our gift vouchers', 'poster'))?.kind.id, 'poster')
  } finally { IN_USE['gift-certificate'] = was }
})

// ---- off, and what else the words name ----------------------------------------------------------------------------------------

test('off, a voucher is read as it was before there were pages for it: the label and the words may disagree', () => {
  const was = { ...IN_USE }, seen = (label, words) => { const design = designContext(designOf(label), words, { nodes: [] }, NOW), made = servedBy(design); return [kindFor(design)?.id ?? null, made?.kind.id ?? null] }
  // [what the agent calls it, their words, the kind it was read as before these layouts, whose finished pages it was given]
  const BEFORE = [
    ['gift certificate', 'A certificate for a free massage for my wife', 'gift-certificate', null], ['gift certificate', 'Certificate worth $100 at Bella Nails', 'gift-certificate', null], ['gift certificate', 'a birthday card for my sister with a $50 voucher for a spa day', 'gift-certificate', null],
    ['gift certificate', 'un certificado para un masaje gratis para mi esposa', 'gift-certificate', null], ['gift certificate', 'Zertifikat über eine Massage für meine Frau', 'gift-certificate', null], ['gift certificate', 'un certificat pour un massage offert à ma femme', 'gift-certificate', null], ['gift certificate', 'certificado de presente, R$ 100, Salão da Ana', 'gift-certificate', null],
    ['card', 'gift card for my nail salon', 'greeting-card', 'greeting-card'], ['certificate', 'a certificate for our best reader', 'student-award', 'student-award'], ['poster', 'class schedule for our dance studio', 'poster', 'poster'], ['flyer', 'weekly schedule flyer for the yoga studio', 'event-flyer', 'event-flyer'], ['card', 'a card for the jar label', 'greeting-card', 'greeting-card'],
  ]
  try {
    for (const id of ['gift-certificate', 'timetable', 'product-label', 'concert-program', 'event-agenda']) IN_USE[id] = false
    for (const [label, words, ...kind] of BEFORE) assert.deepEqual(seen(label, words), kind, `${label}: ${words}`)
    // switched on, the same words get a voucher, and an award stays one
    IN_USE['gift-certificate'] = true
    for (const [label, words, kind] of [...BEFORE.slice(0, 7).map(([one, said]) => [one, said, 'gift-certificate']), ['card', 'gift card for my nail salon', 'gift-certificate'], ['certificate', 'a certificate for our best reader', 'student-award'], ['card', 'a birthday card for my sister with a $50 voucher for a spa day', 'birthday-card']]) assert.deepEqual(seen(label, words), [kind, kind], `on, ${label}: ${words}`)
  } finally { Object.assign(IN_USE, was) }
})

test('a shop is no home, whatever they call their own; a voucher for somebody close is', () => {
  const made = (words) => { const design = designContext(designOf('gift certificate'), words, { nodes: [] }, NOW); return complete(byRule(design, KIND, 'voucher'), { design, kind: KIND, family: 'voucher', lang: 'en', now: NOW, samples: false }) }
  for (const words of ['gift voucher for my nail salon, $50', 'a gift certificate for my yoga studio', 'vale de regalo para mi peluqueria, 30 euros', 'vale-presente do meu salão de beleza, R$ 100', 'bon cadeau pour mes clients', 'Gutschein für meinen Blumenladen, 25 Euro', "gift card for my mom's bakery"]) { const out = made(words); assert.deepEqual([out.host !== null, out.lines.length, out.unsaid?.length], [true, 4, 1], words) }
  for (const words of ['homemade coupon for my husband: breakfast in bed', 'gift voucher for mom, a day at the spa', 'gift voucher for my best friend, dinner on me', 'Gutschein für meine Mutter', 'vale para mi abuela']) { const out = made(words); assert.deepEqual([out.host, out.lines.length, out.unsaid], [null, 2, undefined], words) }
})
test('what it is worth keeps the letters of its money, and what is saved with it is not its worth', () => {
  for (const [words, worth] of [['vale-presente, R$ 100', 'R$ 100'], ['gift voucher A$75', 'A$75'], ['gift voucher CHF 50', 'CHF 50'], ['gift voucher 50 bucks', '$50'], ['gift card 40 quid', '£40'], ['bon cadeau de 25,50 €', '25,50 €'], ['gift voucher worth $25, spend over $100', '$25'], ['gift voucher, save $10 on a $60 haircut', null], ['gift voucher, 20% off', null]]) assert.equal(byRule(designContext(designOf('gift certificate'), words, { nodes: [] }, NOW), KIND, 'voucher').worth, worth, words)
})

// ---- the amount is written in by hand ------------------------------------------------------------------------------------------

test('an amount they write in by hand is a large empty line at its place, with the sign of their money, and no stand-in', async () => {
  const make = (words, lang = 'en') => complete({ title: 'Gift voucher', host: 'Pine Bikes' }, { design: designFor(words), kind: KIND, family: 'voucher', lang, now: NOW, samples: false })
  for (const [words, lang, sign] of [['gift vouchers for Pine Bikes, the amount is filled in by hand', 'en', null], ['blank gift certificates for Pine Bikes', 'en', null], ['gift card for Pine Bikes in dollars, leave the value blank', 'en', '$'], ['Gutschein für Pine Bikes, den Betrag in Euro tragen wir selbst ein', 'de', '€'], ['vale de regalo Pine Bikes con el importe en blanco', 'es', null], ['bon cadeau Pine Bikes, le montant sera rempli à la main', 'fr', null], ['vale-presente Pine Bikes, valor em branco, em reais', 'pt', 'R$']]) {
    const out = make(words, lang)
    assert.deepEqual([out.worth.pen, out.worth.sign, out.byHand?.length], [true, sign, 1], words)
    for (const id of Object.keys(ALL)) for (const size of ['voucher-us', 'voucher', 'story']) {
      const page = fill(await load(id), out, { size }), notes = page.pages[0].notes, line = notes.find((note) => note.id === 'worth_line'), low = notes.find((note) => note.id === 'to_line')
      // (on the stub the lines stand beside it, else under it)
      assert.ok(low.x > line.x + line.w || line.y < low.y, `${id} ${size}`)
      assert.equal(cardOf(page, 'Gift voucher'), null, `${id} ${size}: ${words}`)
      assert.ok(line.w > page.page.width * 0.2 && line.h >= 2,  `${id} ${size}: ${line.w} x ${line.h}`)
      assert.equal(notes.some(({ text }) => text === (sign ?? out.labels.amount)), true, `${id} ${size}: ${words}`)
    }
  }
  // what they said is printed, and what they forgot is a stand-in that is named
  assert.equal(make('a gift voucher for Pine Bikes, the names are written by hand').worth.sample, true)
  assert.equal(complete({ worth: '$50' }, { design: designFor('a $50 gift voucher, names written by hand'), kind: KIND, family: 'voucher', lang: 'en', now: NOW, samples: false }).worth, '$50')
})
test('at home nobody is asked for a business or a number; whom it is for stands on its line; how long and what it is worth are said once', () => {
  const make = (words, content, lang = 'en') => complete(content, { design: designFor(words), kind: KIND, family: 'voucher', lang, now: NOW, samples: false })
  const home = make('voucher for the best aunt, a day in the garden, from Leo and Pia', { title: 'For the best aunt', worth: 'A day in the garden', from: 'Leo and Pia' })
  assert.deepEqual([home.host, home.title, home.lines.map(({ id, value }) => [id, value])], [null, 'Gift voucher', [['to', 'The best aunt'], ['from', 'Leo and Pia']]])
  const long = make('gift voucher for our shop, 50 €, valid for 6 months', { title: 'Gift voucher', host: 'Pine Bikes', worth: '50 €', until: 'Valid for 6 months' }).lines.find(({ id }) => id === 'until')
  assert.deepEqual([long.label, long.value], ['Valid for', '6 months'])
  for (const [lang, until, label, value] of [['pt', 'Valido por 6 meses', 'Válido por', '6 meses'], ['es', 'válido hasta el 3 de mayo', 'Válido hasta', 'el 3 de mayo'], ['de', 'gültig bis 3. Mai', 'Gültig bis', '3. Mai'], ['en', 'until June 1', 'Valid until', 'June 1']]) {
    const line = make('gift voucher for our shop, 50 €', { title: 'Gift voucher', host: 'Pine Bikes', worth: '50 €', until }, lang).lines.find(({ id }) => id === 'until')
    assert.deepEqual([line.label, line.value], [label, value], until)
  }
  assert.equal(make('voucher for a free wash, from Leo', { title: 'A free wash for you', worth: 'A free wash', from: 'Leo' }).title, 'Gift voucher')
  assert.equal(make('voucher for one full tune-up at Pine Bikes', { title: 'One full tune-up', host: 'Pine Bikes', worth: 'One full tune-up' }).title, 'Gift voucher')
})
test('a certificate for something free is a voucher once vouchers are in use, and an award stays an award', () => {
  const was = IN_USE['gift-certificate'], kind = (label, words) => kindFor(designContext(designOf(label), words, { nodes: [] }, NOW))?.id
  try {
    IN_USE['gift-certificate'] = true
    for (const words of ['a certificate for a free haircut for my brother', 'certificate good for one dinner, worth $80']) assert.equal(kind('certificate', words), 'gift-certificate', words)
    for (const words of ['a certificate for the best speller, she won a free book', 'certificate of completion for our free first aid course']) assert.notEqual(kind('certificate', words), 'gift-certificate', words)
  } finally { IN_USE['gift-certificate'] = was }
})
test('a certificate for what somebody did or was given in church is no voucher', () => {
  const was = IN_USE['gift-certificate'], kind = (words) => kindFor(designContext(designOf('certificate'), words, { nodes: [] }, NOW))?.id
  try {
    IN_USE['gift-certificate'] = true
    for (const words of ['a certificate for two years alcohol free, for Dana', 'certificate, 90 days sugar-free, for our group', 'certificate of christening for baby Rose, a gift from God', 'a certificate for ten years accident free driving']) assert.equal(kind(words), 'certificate', words)
    for (const words of ['a certificate for a free haircut', 'certificate for one free massage', 'gift certificate worth $40']) assert.equal(kind(words), 'gift-certificate', words)
  } finally { IN_USE['gift-certificate'] = was }
})
test('an amount written in with a pen is a line, what they told us of it is not printed, and "expires after a year" says how long', () => {
  const made = (words, content, lang) => complete(content, { design: designContext(designOf('gift certificate'), words, { nodes: [] }, NOW), kind: KIND, family: 'voucher', lang, now: NOW, lean: 0 })
  const one = made('vales para la zapatería Luna, el importe lo escribimos con bolígrafo, caducan al año', { host: 'Zapatería Luna', title: 'Vale de regalo', until: 'Caducan al año', notes: 'El importe lo escribimos con bolígrafo' }, 'es'), line = one.lines.find(({ id }) => id === 'until')
  assert.equal(one.worth.pen, true); assert.equal(one.notes, null)
  assert.deepEqual([line.label, line.value], [one.labels.lasts, 'Un año'])
  for (const [until, value] of [['expires after 6 months', '6 months'], ['expires March 5', 'March 5'], ['Expires in one year', 'One year']]) assert.equal(made('gift voucher for our shop, $20', { worth: '$20', until }, 'en').lines.find(({ id }) => id === 'until').value, value)
  assert.equal(made('gift voucher for our shop, $20', { worth: '$20', notes: 'Ask for Ana' }, 'en').notes, 'Ask for Ana')
})
test('how many are printed, how hours are written and what is filled in by hand is for us, and no page owes it', () => {
  for (const [said, family] of [['60 gift cards for our bakery', 'voucher'], ['24 h times', 'week'], ['ausfüllen', 'week'], ['the amount goes in by hand', 'voucher']]) assert.equal(isForUs(said, family), true, said)
  for (const [said, family] of [['2 vouchers of $20 each', 'voucher'], ['6 months', 'voucher'], ['24 h rowing race', 'week'], ['12:30', 'week'], ['60 gift cards for our bakery', 'event']]) assert.equal(isForUs(said, family), false, said)
})
test('printed like money: no words lie on a line, and the last keep clear of the border', async () => {
  for (const [name, one] of Object.entries(FINE)) {
    const { page, pages: [{ notes }] } = fill(await load('voucher/fine-frame'), one.content, one), words = notes.filter((note) => note.words), lines = notes.filter(({ id }) => /_line$/.test(id)), border = page.height - 31.5 * Math.sqrt((page.width * page.height) / (816 * 1056)) / Math.sqrt(1 / 3)
    for (const { ink, text } of words) for (const line of lines) if (ink.x < line.x + line.w && ink.x + ink.w > line.x) assert.ok(ink.y + ink.h <= line.y + 1.5 || ink.y >= line.y + 4, `${name}: ${text} on ${line.id}`)
    for (const { ink, text } of words) assert.ok(ink.y + ink.h <= border - 6, `${name}: ${text} ends ${(border - ink.y - ink.h).toFixed(1)} over the border`)
  }
})
