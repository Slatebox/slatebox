// Certificates from finished templates: a school award, a finished course, thanks at work. What is on one is what they said, the line to
// sign on is a line and nothing else, and a date nobody gave is left for a pen.
import assert from 'node:assert/strict'
import test from 'node:test'
import './fixtures/studio-on.mjs'
import { CERTIFICATES } from './fixtures/certificates.mjs'
import { designOf as named } from '../web/app/imports/api/common/design/request.mjs'
import { lookAsk } from '../web/app/imports/api/common/make/ready-look.mjs'
import { designContext } from '../web/app/server/exec/design-draft.mjs'
import { FAMILIES } from '../web/app/server/design/ready/lib/families.mjs'
import { awardOf } from '../web/app/server/design/ready/award.mjs'
import { complete } from '../web/app/server/design/ready/complete.mjs'
import { contentFrom, pageOf, partsOf } from '../web/app/server/design/ready/gallery.mjs'
import { checkContent, readAnswer } from '../web/app/server/design/ready/guard.mjs'
import { TEMPLATES } from '../web/app/server/design/ready/index.mjs'
import { kindById, kindFor, readyAsk } from '../web/app/server/design/ready/kinds.mjs'
import { servedBy } from '../web/app/server/design/ready/make.mjs'

const NOW = new Date('2026-12-27T12:00:00Z'), MINE = TEMPLATES.filter(({ family }) => family === 'certificate')
const designFor = (text) => designContext({ ...named(['certificate']), ...readyAsk(text, { open: true }) }, text, null, NOW)
const pageFor = (words, template = MINE[0].id, size = null) => pageOf({ template, words, size, kind: 'certificate', now: NOW })
const part = (made, name) => made.notes.filter(({ style }) => style.design?.part === name), textOf = (made) => made.notes.map(({ text }) => text).join('\n').replace(/\s+/g, ' ')

test('three looks, each on Letter and on A4, both lying down', async () => {
  assert.deepEqual(MINE.map(({ id }) => id), ['certificate/fine-lines', 'certificate/first-prize', 'certificate/with-thanks'])
  for (const { id, sizes } of MINE) {
    assert.deepEqual(sizes, ['wide11', 'a4wide'], id)
    for (const [size, width, height, w, h, unit] of [['wide11', 1056, 816, 11, 8.5, 'in'], ['a4wide', 1123, 794, 297, 210, 'mm']]) { const [page] = (await pageFor('certificate for Bo', id, size)).notes; assert.deepEqual([Math.round(page.width), Math.round(page.height), page.style.page.w, page.style.page.h, page.style.page.unit], [width, height, w, h, unit], `${id} ${size}`) }
  }
})
test('a request for one is made from them, by the words people use', () => {
  for (const text of ['make a certificate for Bo, best tomato', 'student of the month certificate for Ava', 'a diploma for the welding course', 'Urkunde für Jonas Weber', 'certificado para Lucía por terminar el curso']) { const served = servedBy(designFor(text)); assert.equal(served?.family, 'certificate', text); assert.equal(served.own, true, text); assert.equal(served.offered.length, 3, text) }
  // (it lies down on the paper of the language's own places, unless they name a size)
  assert.deepEqual(['certificate for Bo', 'Urkunde für Jonas Weber', 'certificate for Bo, 5x7'].map((text) => servedBy(designFor(text))?.page.said), ['11 x 8.5 inches', 'A4, wide', undefined])
  assert.equal(kindFor(designFor('certificate for our school spelling bee')).id, 'student-award')
  // (one of those is money, and has another shape)
  assert.notEqual(readyAsk('a gift certificate for a massage', { open: true })?.id, 'certificate')
  assert.deepEqual(lookAsk('show me your certificates'), { family: 'certificate' })
  assert.equal(lookAsk('show me my certificate'), null)
})
test('without an agent a sentence is read into its parts', () => {
  for (const [text, want] of CERTIFICATES) {
    const got = awardOf(designContext(named(['certificate']), text, null, NOW))
    for (const [key, value] of Object.entries(want)) if (key === 'signs') assert.deepEqual(got.signs, value, text); else if (value instanceof RegExp) assert.match(got[key] ?? '', value, `${key}: ${text}`); else assert.equal(got[key], value, `${key}: ${text}`)
  }
})
test('every word they gave is on the page or named, in every look', async () => {
  for (const [text] of CERTIFICATES) for (const { id } of MINE) {
    const made = await pageFor(text, id), on = `${textOf(made)} ${made.left.join(' ')}`.toLowerCase()
    // ("Signed by" asks for the line: who signs is what stands there)
    for (const word of (text.replace(/(?<=\. )Signed by (?=\p{Lu})/u, '').match(/\p{Lu}\p{L}{2,}|\d+/gu) ?? []).slice(1)) assert.ok(on.includes(word.toLowerCase().slice(0, 12)), `${word}: ${id}: ${text}`)
    assert.deepEqual(made.faults ?? [], [], `${id}: ${text}`)
  }
})
test('the line to sign on is a line: a name stands under it in the plain type of the page, never on it', async () => {
  for (const { id } of MINE) {
    const made = await pageFor('certificate for Bo Lind, signed by the director Ana Ruiz', id), [line] = part(made, 'Line to sign on'), [name] = part(made, 'Who signs')
    assert.equal(line.text, '')
    assert.ok(line.height < 3 && line.width > 150, id)
    assert.equal(name.text, 'Ana Ruiz')
    assert.ok(name.y > line.y - 6, `${id}: under it`)
    const hand = part(made, 'Name')[0].style.fontFamily
    assert.equal(name.style.fontFamily, part(made, 'Whose it is')[0]?.style.fontFamily ?? name.style.fontFamily)
    if (/Vibes/.test(hand)) assert.notEqual(name.style.fontFamily, hand, `${id}: no hand is made up for them`)
    // nothing else of the page stands in the room over the line
    const words = made.notes.filter((note) => note.text && note !== name && note.x < line.x + line.width && note.x + note.width > line.x && note.y + note.height > line.y - 26 && note.y < line.y - 4)
    assert.deepEqual(words.map(({ text }) => text), [], id)
  }
})
test('the day is written the way they wrote it, comma or none, words or numbers', () => {
  for (const day of ['June 12, 2027', 'June 12 2027', '12 June 2027', '6/12/2027', '12.6.2027', '2027-06-12']) {
    const got = awardOf(designContext(named(['certificate']), `certificate of completion for Maya Okonkwo, beginner welding, ${day}, instructor Luis Ferrer`, null, NOW))
    assert.deepEqual([got.day, got.why], [day, 'Beginner welding'])
  }
})

test('a date is only the one they gave; nobody who signs is made up', async () => {
  for (const { id } of MINE) {
    const without = await pageFor('certificate for Bo Lind', id), given = await pageFor('certificate for Bo Lind, June 12, 2027', id)
    assert.deepEqual([part(without, 'Date').length, part(without, 'Line for the date').length, part(without, 'Who signs').length, part(without, 'Line to sign on').length], [0, 1, 0, 1], id)
    assert.doesNotMatch(textOf(without), /\d/, `${id}: no year of ours`)
    assert.equal(part(given, 'Date')[0].text.replace(/\s+/g, ' '), 'June 12, 2027')
    assert.ok(part(given, 'Date')[0].y < part(given, 'Line for the date')[0].y, id)
  }
})
test('"leave the name empty" gives a line for a pen and no stand-in', async () => {
  for (const { id } of MINE) {
    const made = await pageFor('thank you certificate for our volunteers, leave the name empty. Riverside Food Bank', id)
    assert.equal(part(made, 'Line for the name').length, 1, id)
    assert.equal(part(made, 'Name').length, 0, id)
    assert.deepEqual(made.samples, [], id)
  }
})
test('praise they did not give is not put in their mouth, and what they told is kept', () => {
  const design = designFor('certificate for Dana Reyes for ten years of service at Tidewater Rail'), words = (why) => readAnswer({ words: { title: 'Certificate of Appreciation', who: 'Dana Reyes', why, more: '', host: 'Tidewater Rail', day: '', signs: [] } }, 'certificate').content
  for (const why of ['For ten years of service', 'In recognition of ten years of service']) assert.deepEqual(checkContent(words(why), 'certificate', { design, lang: 'en', kind: 'Certificate' }).bad, [], why)
  for (const why of ['For ten years of outstanding leadership and tireless dedication', 'For twelve years of service']) assert.ok(checkContent(words(why), 'certificate', { design, lang: 'en', kind: 'Certificate' }).bad.some((one) => one.part === 'why'), why)
})
test('the lines for signature and date have their words in every language', () => {
  const kind = kindById('certificate'), of = (lang) => complete({ title: 'X', who: 'Bo' }, { design: designFor('certificate for Bo'), kind, family: 'certificate', lang, now: NOW })
  const said = ['en', 'es', 'pt', 'fr', 'de'].map((lang) => [of(lang).labels.signature, of(lang).labels.date, of(lang).lead])
  assert.deepEqual(said, [['Signature', 'Date', 'Presented to'], ['Firma', 'Fecha', 'Se otorga a'], ['Assinatura', 'Data', 'Concedido a'], ['Signature', 'Date', 'Décerné à'], ['Unterschrift', 'Datum', 'Verliehen an']])
})
test('an agent can fill every part by its name', async () => {
  assert.deepEqual(partsOf('certificate').map(({ id }) => id), ['title', 'who', 'why', 'more', 'host', 'day', 'signs.0.name', 'signs.0.role'])
  assert.ok(partsOf('certificate').every(({ is }) => !/undefined/.test(is)))
  const { content, unknown } = contentFrom('certificate', { title: 'Kindness Award', who: 'Oliver Chen', 'signs.0.name': 'Ana Ruiz', 'signs.1.role': 'Principal' })
  assert.deepEqual(unknown, [])
  assert.deepEqual(content.signs, [{ name: 'Ana Ruiz' }, { role: 'Principal' }])
  const made = await pageOf({ template: 'certificate/first-prize', content, kind: 'certificate', now: NOW })
  assert.match(textOf(made), /Kindness Award.*Oliver Chen.*Ana Ruiz.*Principal/)
  assert.ok(FAMILIES.certificate.kinds.includes('student-award'))
})
