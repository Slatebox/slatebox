// Whole pages, made with no agent: the words of a wish can stand in a name, among what somebody sells, or in what they pasted, and none of
// that may leave the page or change its look (web/app/server/design/ready/wishes.mjs). One of each in the five languages.
import './fixtures/studio-on.mjs'
import '../web/app/imports/api/common/design/fonts/offer-here.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { loadContent } from 'slateboxjs/design'
import { designContext } from '../web/app/server/exec/design-draft.mjs'
import { designBrief, designOf } from '../web/app/imports/api/common/design/request.mjs'
import { designConfig } from '../web/app/server/design/config.mjs'
import { pictureOf, pixelsOf } from '../web/app/server/design/picture.mjs'
import { pageOf, toldOf } from '../web/app/server/design/ready/gallery.mjs'
import { makeReady, pastedIn, servedBy } from '../web/app/server/design/ready/make.mjs'

await loadContent()
const NOW = new Date('2026-12-26T12:00:00Z')
async function page(label, words) {
  const design = designContext(designOf(label), designBrief([words], designOf(label)), null, NOW), served = servedBy(design), shown = []
  await makeReady({ ask: async () => null, picture: pictureOf, pixels: pixelsOf, publish: async (one) => { shown.push(one) } }, { design: pastedIn(design, served), anyKind: true, config: designConfig({}, {}), routes: { idea: null }, served, now: NOW, count: 1 })
  return { paper: shown[0].notes[0].style.backgroundColor, words: shown[0].words.map(({ text }) => text).join('\n').replace(/\s+/g, ' '), say: shown[0].say }
}
const PASTED = {
  en: ['make a resume from this:', 'Graphic Designer', 'Experience', 'Education', ['Built posters on a dark background', 'Shot products on a black background', 'Redesigned the packaging with a gold border']],
  es: ['haz un currículum con esto:', 'Diseñadora gráfica', 'Experiencia', 'Educación', ['Carteles con fondo negro']],
  pt: ['faça um currículo com isto:', 'Designer gráfica', 'Experiência', 'Formação', ['Cartazes com fundo preto']],
  fr: ['fais un CV avec ceci :', 'Graphiste', 'Expérience', 'Formation', ['Affiches sur fond noir']],
  de: ['mach einen Lebenslauf daraus:', 'Grafikerin', 'Berufserfahrung', 'Ausbildung', ['Plakate mit schwarzem Hintergrund']],
}
for (const [lang, [ask, role, work, school, lines]] of Object.entries(PASTED)) {
  test(`${lang}: a look in a pasted resume is a line of it, and nothing for the page`, async () => {
    const resume = (line) => page('resume', `${ask}\n\nAna Ruiz\n${role}\n555-0148\nana@mail.com\nAustin, TX\n\n${work}\nBright Studio, 2019 - 2024\n- ${line}\n\n${school}\nUniversity of Texas, 2015`), usual = await resume('Bright Studio 2020')
    for (const line of lines) {
      const made = await resume(line)
      assert.equal(made.paper, usual.paper, line)
      assert.ok(made.words.includes(line), `${line}: ${made.words}`)
      assert.ok(!made.say.includes('“'), made.say)
    }
  })
}
test('nor is one in notes for a newsletter', async () => {
  const notes = (one, two) => page('newsletter', `a newsletter from these notes:\nThe kids built a frame${one}.\nMs. Lee showed photos${two}.\nPotluck on Friday, January 8 at 5 pm.`)
  // (which layout comes first is chosen by all of the words; a dark one is what nobody asked for)
  const made = await notes(' with a gold border', ' on a black background')
  assert.ok([1, 3, 5].every((i) => parseInt(made.paper.slice(i, i + 2), 16) > 200), made.paper)
  assert.match(made.words, /frame/)
  assert.doesNotMatch(made.say, /Not done/)
})
const NAMES = {
  en: [['a flyer for the Glitter Ball, Friday May 9 at Town Hall, with glitter', 'Glitter Ball', 'glitter'], ['a flyer for the Papyrus Cafe, open Friday May 9, set it in Papyrus', 'Papyrus Cafe', 'Papyrus']],
  es: [['un volante para la Noche de Purpurina, viernes 9 de mayo, con purpurina', 'Noche de Purpurina', 'purpurina']],
  pt: [['um panfleto para a Festa do Glitter, sexta, 9 de maio, com glitter', 'Festa do Glitter', 'glitter']],
  fr: [['une affiche pour le Bal des Paillettes, vendredi 9 mai, avec des paillettes', 'Bal des Paillettes', 'paillettes']],
  de: [['ein Flyer für das Glitzer Fest, Freitag, 9. Mai, mit Glitzer', 'Glitzer Fest', 'Glitzer']],
}
for (const [lang, all] of Object.entries(NAMES)) {
  test(`${lang}: a name keeps the word that is also the wish, and the wish is named`, async () => {
    for (const [words, name, wish] of all) {
      const made = await page('flyer', words)
      assert.ok(made.words.toLowerCase().includes(name.toLowerCase()), `${name}: ${made.words}`)
      assert.ok(made.say.includes(`“${wish}”`), made.say)
    }
  })
}
const SOLD = {
  en: [['a flyer: posters with a black frame, $20, Saturday May 9', 'black frame'], ['a flyer for passport photos on a white background, $10, at 12 Main Street', 'white background'], ['a flyer: a mirror with a gold frame, Saturday May 9', 'mirror with a gold frame']],
  es: [['un volante: tazas con logo, 9 euros, sábado 9 de mayo', 'tazas con logo']],
  pt: [['um panfleto: canecas com logo, 9 reais, sábado, 9 de maio', 'canecas com logo']],
  fr: [['une affiche : tasses avec logo, 9 euros, samedi 9 mai', 'tasses avec logo']],
  de: [['ein Flyer: Tassen mit Logo, 9 Euro, Samstag, 9. Mai', 'Tassen mit Logo']],
}
for (const [lang, all] of Object.entries(SOLD)) {
  test(`${lang}: what they sell stays whole`, async () => {
    for (const [words, thing] of all) { const made = await page('flyer', words); assert.ok(made.words.toLowerCase().includes(thing.toLowerCase()), `${thing}: ${made.words}`) }
  })
}
test('a sentence that is only about the look is never the headline', async () => {
  for (const words of ['a flyer for the book club. Gold border, and big letters', 'a flyer for the book club. Big letters please', 'a flyer for the book club. Dark background, big letters']) {
    const made = await page('flyer', words)
    assert.match(made.words, /^(?:Your name or group )?Book club/i, `${words}: ${made.words}`)
    assert.doesNotMatch(made.words, /letters|border|background/i, words)
  }
  assert.doesNotMatch((await page('certificate', 'a certificate for my class. big letters please')).words, /letters/i)
})
test('a finished page somebody picks names the wishes in their words, as one made for them does, and prints none', async () => {
  const picked = async (template, kind, words) => { const one = await pageOf({ template, words, kind, now: NOW }); return { words: one.notes.map(({ text }) => text).filter(Boolean).join('\n').replace(/\s+/g, ' '), told: toldOf(one), left: one.left } }
  for (const [words, named] of [['a flyer for our fair, May 9 at Town Hall, with our logo', ['logo']], ['a flyer for our fair, May 9 at Town Hall, with a gold border and glitter', ['gold border', 'glitter']], ['a flyer for our fair, May 9, with our logo and a dark background', ['logo', 'dark background']],
    ['a flyer for our fair, May 9 at Town Hall, big letters', ['big letters']], ['un volante para la feria, 9 de mayo, con purpurina', ['purpurina']], ['ein Flyer für unser Fest, 9. Mai, mit unserem Logo', ['Logo']]]) {
    const one = await picked('event/one-big-thing', 'flyer', words), made = await page('flyer', words)
    assert.doesNotMatch(one.words, /logo|border|glitter|background|purpurina|letters/i, one.words)
    assert.doesNotMatch(one.told, /Every word you gave me/, words)
    for (const wish of named) assert.ok(one.told.includes(wish) && (made.say.includes(wish) || ['dark background', 'big letters'].includes(wish)), `${wish}: ${one.told} | ${made.say}`)
  }
  // (what is theirs stays, and is on the page or named)
  const theirs = await picked('event/one-big-thing', 'flyer', 'a flyer for the Glitter Ball, May 9 at Town Hall')
  assert.match(theirs.words, /Glitter Ball/)
  assert.doesNotMatch(theirs.told, /Not done/)
  assert.equal((await picked('event/one-big-thing', 'flyer', 'a flyer for our fair, May 9 at 3 pm at Town Hall')).told, (await picked('event/one-big-thing', 'flyer', 'a flyer for our fair, May 9 at 3 pm at Town Hall, please')).told)
})
test('a picked page prints their own sentences whole, a dark one is dark, and no dash of a list is a headline', async () => {
  const picked = async (template, words) => { const one = await pageOf({ template, words, kind: 'flyer', now: NOW }); return { words: one.notes.map(({ text }) => text).filter(Boolean).join('\n').replace(/\s+/g, ' '), told: toldOf(one) } }
  for (const [words, whole] of [['a flyer for our photo shop. We always use a white background for your photos, book by May 9', 'We always use a white background for your photos'], ['a flyer for our spirit day, May 9. Put our logo on your shirt and come at noon', 'Put our logo on your shirt and come at noon'],
    ['a flyer for our shop. Everyone gets a mug with our logo', 'Everyone gets a mug with our logo'], ['a flyer for our clown show, May 9. Come early, make them laugh', 'Make them laugh'], ['a flyer for our toy drive, May 9. Bring old toys, keep them clean, and stay for lunch', 'Keep them clean']]) {
    const one = await picked('event/one-big-thing', words)
    assert.ok(one.words.includes(whole), `${whole}: ${one.words}`)
    assert.doesNotMatch(one.told, /Not done/, words)
  }
  for (const template of ['event/lantern-night', 'event/pattern-night']) assert.doesNotMatch((await picked(template, 'a flyer for our jazz night, May 9 at 7 pm at Town Hall with a dark background')).told, /background/, template)
  assert.match((await picked('event/one-big-thing', 'a flyer for our jazz night, May 9 at 7 pm at Town Hall with a dark background')).told, /Not done on this page: “dark background”/)
  assert.doesNotMatch((await page('flyer', 'a flyer with the following:\n- blue background\n- our logo at the top\n- Bake sale, Saturday May 9')).words, /^[^~]*- /)
})
