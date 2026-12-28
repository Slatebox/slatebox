// A change said in German or Spanish: colors, the size of the paper, the date. What is not known word for word is the agent's.
import assert from 'node:assert/strict'
import test from 'node:test'
import { inEnglish } from '../web/app/imports/api/common/design/own-tongue.mjs'
import { readPages } from '../web/app/imports/api/common/design/pages.mjs'
import { world } from './fixtures/design-world.mjs'
import { designOn } from './design-resized.mjs'
import { pageWords } from './design-starters-still.mjs'

const now = new Date(2026, 8, 1)
const says = (rows, more) => { for (const [said, english] of rows) assert.equal(inEnglish(said, { now, ...more }), english, said) }

test('colors, in German and in Spanish', () => says([
  ['mach es grün', 'make it green'], ['Mach es grün!', 'make it green'], ['bitte mache das Plakat blau', 'make the poster blue'], ['färbe die Seite dunkelblau und gelb', 'make this page dark blue and yellow'], ['in Grün, bitte', 'make it green'],
  ['mach die Überschrift rot', 'make the headline red'], ['mach den Hintergrund weiß', 'make the background white'],
  ['ponlo en verde', 'make it green'], ['hazlo azul por favor', 'make it blue'], ['pon el título en rojo', 'make the headline red'], ['pinta la invitación de rosa', 'make the invitation pink'], ['hazlo verde oscuro', 'make it dark green'],
]))
test('the size of the paper', () => says([
  ['mach es A4', 'make it A4'], ['mach es DIN A5', 'make it A5'], ['mach das Plakat in Größe A3', 'make the poster A3'], ['mach es quadratisch', 'make it square'], ['mach es 10,5 x 14,8 cm', 'make it 10.5 x 14.8 cm'], ['auf A6', 'make it A6'],
  ['hazlo en A4', 'make it A4'], ['pon el cartel en tamaño A3', 'make the poster A3'], ['hazlo cuadrado', 'make it square'], ['hazlo 18 por 24 pulgadas', 'make it 18 x 24 inches'],
]))
test('the date, and a date that is written there in their own words stays in them', () => {
  says([['ändere das Datum auf 9. Oktober', 'change the date to October 9'], ['setze das Datum auf den 9. Oktober', 'change the date to October 9'], ['das Datum ist jetzt der 9. Oktober', 'change the date to October 9'], ['cambia la fecha al 9 de octubre', 'change the date to October 9'], ['la fecha es el 9 de octubre', 'change the date to October 9']], { words: ['Open day', 'October 8'] })
  says([['ändere das Datum auf den 9. Oktober', 'change “8. Oktober” to “9. Oktober”']], { words: ['Tag der offenen Tür', '8. Oktober'] })
  says([['cambia la fecha al 9 de octubre', 'change “8 de octubre” to “9 de octubre”']], { words: ['Puertas abiertas', '8 de octubre'] })
  // (a weekday beside it would be wrong then)
  says([['ändere das Datum auf den 9. Oktober', null]], { words: ['Samstag, 8. Oktober'] })
})
test('what is not known to the last word is null: it is the agent\'s, never half done', () => says([
  ['mach es schöner', null], ['mach es grün und schöner', null], ['mach es grün wie Gras', null], ['Rote Rosen für alle', null], ['das Datum ist jetzt der 9. Oktober um 18 Uhr', null], ['cambia la fecha al 9 de octubre a las seis', null], ['mach „Grün“ rot', null],
  ['ändere das Datum auf den 31. Februar', null], ['make it green', null], ['Oktoberfest am 9. Oktober', null], ['hazlo más bonito', null], ['A4', null], ['', null], [null, null], ['grün', null], ['x'.repeat(5000), null], ['mach es ' + 'rot und '.repeat(12) + 'rot', null],
]))
test('in the chat: one change, two in one sentence, one step to undo', async () => {
  await pageWords()
  const open = async () => { const { nodes } = await designOn('flyer', 'unzipped', ''); return world({ nodes, host: { pageInView: () => readPages(nodes)[0].id } }) }
  const one = await open()
  assert.match((await one.ask('mach es grün')).reply, /^Green now\./)
  const both = await open(), before = JSON.stringify(readPages(both.nodes())[0].parts.map(({ text }) => text)), out = await both.ask('hazlo verde y cambia la fecha al 9 de octubre')
  assert.match(out.reply, /^Green now\..*October 9/)
  const after = readPages(both.nodes())[0].parts.map(({ text }) => text)
  assert.notEqual(JSON.stringify(after), before)
  assert.ok(after.some((text) => /October 9/.test(text ?? '')) && !after.some((text) => /October 8/.test(text ?? '')))
  await both.ask('undo')
  assert.equal(JSON.stringify(readPages(both.nodes())[0].parts.map(({ text }) => text)), before)
  assert.equal(await (await open()).ask('mach es schöner'), null)
})
