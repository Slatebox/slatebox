// What somebody wishes of the look of a page made from a template is done, or it is named in the reply; none goes without a word, and none
// is printed on the page (web/app/server/design/ready/wishes.mjs). No model is called: the agent is a stand-in that does not answer.
import './fixtures/studio-on.mjs'
import '../web/app/imports/api/common/design/fonts/offer-here.mjs'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import test from 'node:test'
import { loadContent } from 'slateboxjs/design'
import { createDesigns, designContext } from '../web/app/server/exec/design-draft.mjs'
import { designBrief, designOf } from '../web/app/imports/api/common/design/request.mjs'
import { designConfig } from '../web/app/server/design/config.mjs'
import { pictureOf, pixelsOf } from '../web/app/server/design/picture.mjs'
import { pastedAt } from '../web/app/server/design/ready/asked.mjs'
import { makeReady, pastedIn, servedBy } from '../web/app/server/design/ready/make.mjs'
import { replyOf } from '../web/app/server/design/ready/reply.mjs'
import { groundAsked, logoAsked, ownLook, undone, unwished } from '../web/app/server/design/ready/wishes.mjs'

await loadContent()
const NOW = new Date('2026-12-26T12:00:00Z'), asked = (label, words) => designContext(designOf(label), designBrief([words], designOf(label)), null, NOW)
const light = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0)
async function made(label, words, count = 1, only = null) {
  const design = asked(label, words), shown = []
  const result = await makeReady({ ask: async () => null, picture: pictureOf, pixels: pixelsOf, publish: async (one) => { shown.push(one) } }, { design, anyKind: true, config: designConfig({}, {}), routes: { idea: null }, served: only ? { ...servedBy(design), offered: servedBy(design).offered.filter(({ id }) => id === only) } : servedBy(design), now: NOW, count })
  assert.equal(result.state, 'made', JSON.stringify(result.log))
  return shown.map((one) => ({ paper: one.notes[0].style.backgroundColor, words: one.words.map(({ text }) => text).join('\n'), say: one.say, ready: one.ready }))
}

test('"with a dark background" makes the page dark, and is not printed on it', async () => {
  for (const [label, words] of [['flyer', 'a flyer for our bake sale with a dark background, Saturday May 9 at Town Hall'], ['certificate', 'a certificate for Emily Washington for 40 hours of volunteering, with a dark background'], ['resume', 'a resume for Ana Ruiz, bookkeeper. make it dark']]) {
    const pages = await made(label, words, 3)
    assert.equal(pages.length, 3, label)
    for (const page of pages) {
      assert.ok(light(page.paper) < 0.1, `${label}: ${page.paper}`)
      assert.doesNotMatch(page.words, /dark|background/i, label)
      assert.doesNotMatch(page.say, /Not done/, label)
      assert.equal(page.ready.theme.paper, page.paper, 'and it stays so when the page is laid out again')
    }
  }
})
test('a background in a color of theirs is that color', async () => {
  const [yellow] = await made('flyer', 'a flyer for our bake sale, Saturday May 9. yellow background'), [r, g, b] = [1, 3, 5].map((i) => parseInt(yellow.paper.slice(i, i + 2), 16))
  assert.ok(r > 180 && g > 150 && b < 110, yellow.paper)
  const [gold] = await made('business card', 'a business card for Ana Ruiz, bookkeeper, 555-0148, gold on a dark background')
  assert.ok(light(gold.paper) < 0.1, gold.paper)
})
test('a template that cannot have it keeps its own colors, and the reply says so', async () => {
  const WORDS = 'a newsletter for my church: the sledding tournament on January 23 at 10 am, blue background', [page] = await made('newsletter', WORDS, 1, 'news/hillside')
  assert.match(page.say, /Not done on this page: “blue background”\./)
  assert.ok(light(page.paper) > 0.5, page.paper)
  // (left to choose, it takes one that can)
  const [blue] = await made('newsletter', WORDS)
  assert.ok(light(blue.paper) < 0.2, blue.paper)
  assert.doesNotMatch(blue.say, /Not done/)
})
test('a logo, a typeface, a border: each is named, with what to do about the logo, and none is printed', async () => {
  const [page] = await made('post', 'a post: we open Friday at 9. use our logo, in comic sans, two columns')
  assert.match(page.say, /Not done on this page: “comic sans”, “two columns”\. Your logo is not on it yet: say “put our logo on it” here and choose its file\./)
  assert.doesNotMatch(page.words, /logo|comic|columns/i)
  const [plain] = await made('flyer', 'a flyer for our bake sale, Saturday May 9 at Town Hall')
  assert.doesNotMatch(plain.say, /Not done|logo/, 'nothing is said where nothing was wished')
})
const IN = {
  en: [['a flyer for our bake sale, Saturday May 9, with a gold border', 'gold border'], ['a flyer for our bake sale in Helvetica, two columns', 'Helvetica', 'two columns'], ['a flyer for our bake sale with glitter and emojis', 'glitter', 'emojis'], ['a flyer for our bake sale with a QR code to our website', 'QR code to our website'], ['a flyer for our bake sale. use our colors', 'use our colors'], ['a flyer for our bake sale with a wooden background', 'wooden background']],
  es: [['un volante para la feria, 9 de mayo, con un borde dorado', 'borde dorado'], ['un volante para la feria en dos columnas, con letra cursiva', 'letra cursiva', 'dos columnas'], ['un volante para la feria. añade purpurina, por favor', 'purpurina'], ['un volante para la feria con un código QR', 'código QR'], ['un volante para la feria. usa nuestros colores', 'usa nuestros colores'], ['un volante para la feria con un fondo de madera', 'fondo de madera']],
  pt: [['um panfleto para a festa, 9 de maio, com uma borda dourada', 'borda dourada'], ['um panfleto para a festa em duas colunas, com fonte cursiva', 'fonte cursiva', 'duas colunas'], ['um panfleto para a festa com glitter', 'glitter'], ['um panfleto para a festa com um código QR', 'código QR'], ['um panfleto para a festa. use as nossas cores', 'use as nossas cores'], ['um panfleto para a festa com fundo de madeira', 'fundo de madeira']],
  fr: [['une affiche pour la fête, 9 mai, avec un cadre doré', 'cadre doré'], ['une affiche pour la fête sur deux colonnes, en écriture cursive', 'écriture cursive', 'deux colonnes'], ['une affiche pour la fête avec des paillettes', 'paillettes'], ['une affiche pour la fête avec un code QR', 'code QR'], ['une affiche pour la fête. utilisez nos couleurs', 'utilisez nos couleurs'], ['une affiche pour la fête avec un fond étoilé', 'fond étoilé']],
  de: [['ein Flyer für das Sommerfest, 9. Mai, mit goldenem Rahmen', 'goldenem Rahmen'], ['ein Flyer für das Sommerfest in Schreibschrift, zweispaltig', 'Schreibschrift', 'zweispaltig'], ['ein Flyer für das Sommerfest mit Glitzer', 'Glitzer'], ['ein Flyer für das Sommerfest mit einem QR-Code', 'QR-Code'], ['ein Flyer für das Sommerfest. nutze unsere Farben', 'nutze unsere Farben'], ['ein Flyer für das Sommerfest mit Holzhintergrund', 'Holzhintergrund']],
}
const REST = { en: /^a flyer for our bake sale(?:, Saturday May 9)?\.?$/, es: /^un volante para la feria(?:, 9 de mayo)?\.?$/, pt: /^um panfleto para a festa(?:, 9 de maio)?\.?$/, fr: /^une affiche pour la fête(?:, 9 mai)?\.?$/, de: /^ein Flyer für das Sommerfest(?:, 9\. Mai)?\.?$/ }
for (const [lang, requests] of Object.entries(IN)) {
  test(`${lang}: a border, a typeface, columns, glitter, a QR code, our colors and a pattern are named, and none is left to print`, () => {
    for (const [words, ...named] of requests) {
      const design = asked('flyer', words)
      assert.deepEqual(undone(design).left.map((said) => said.replace(/^an? /, '')).sort(), named.sort(), words)
      assert.match(unwished(design).words, REST[lang], words)
    }
  })
}
test('a logo is a wish in every language, also with whose it is', () => {
  for (const [words, rest] of [['a flyer for our bake sale. add our logo', 'a flyer for our bake sale.'], ['un volante para la feria con el logo de la escuela, viernes', 'un volante para la feria, viernes'], ['um panfleto para a festa com o nosso logo', 'um panfleto para a festa'], ['une affiche pour la fête avec notre logo', 'une affiche pour la fête'], ['ein Flyer für das Sommerfest mit unserem Vereinslogo', 'ein Flyer für das Sommerfest']]) {
    const design = asked('flyer', words)
    assert.ok(logoAsked(design), words)
    assert.equal(unwished(design).words, rest)
  }
})
test('a name or what the page is about is never cut off it, in any language', () => {
  for (const words of ['a flyer for the Papyrus Cafe, open Friday', 'a flyer for a watercolor class, Saturday May 9', 'a flyer for Ana, a tutor with a teaching background', 'a flyer for our garage sale with a bed frame, two lamps', 'a poster for emoji quiz night, Friday', 'a flyer for a slime class with glitter and glue', 'a poster for a talk about trade on the southern border', 'a flyer with Emily Border, Friday', 'a flyer for a sans serif workshop',
    'un volante para un taller de acuarela, viernes', 'un volante para el fondo de becas, con un fondo para emergencias', 'un volante con Marco Rossi, viernes', 'un volante para el paseo en el borde del lago', 'um panfleto para a aula de aquarela, com o fundo de ajuda', 'une affiche dans le cadre de la fête, atelier aquarelle', 'ein Flyer für Kinder mit Migrationshintergrund', 'ein Flyer für den Kurs Schreibschrift, im Rahmen der Woche', 'ein Flyer für den Markt am Rand der Stadt']) {
    const design = asked('flyer', words)
    assert.equal(unwished(design).words, design.words, words)
    assert.deepEqual(undone(design).left, [], words)
  }
})
test('an address beside a wish for a QR code stays on the page', () => assert.equal(unwished(asked('flyer', 'a flyer for our bake sale with a QR code to bakes.org')).words, 'a flyer for our bake sale bakes.org'))
test('what is no wish is not taken for one', () => {
  for (const words of ['a flyer for the border collie club, Saturday May 9', 'a flyer: picture framing, 20% off', 'a poster for our logo design contest', 'come see us unveil our logo on Friday', 'a flyer for the two column writers of our paper', 'a flyer for the dark sky night, bring a blanket', 'a poster for a talk on the background of the war', 'a flyer, no dark background please',
    'a menu for the Blue Page Cafe', 'an invitation to the black and white ball']) {
    const design = asked('flyer', words)
    assert.deepEqual([groundAsked(design), logoAsked(design), undone(design).left], [null, null, []], words)
    assert.equal(unwished(design).words, design.words, words)
  }
  const quoted = asked('poster', 'a poster that says "music with a dark background"')
  assert.equal(groundAsked(quoted), null)
  assert.equal(unwished(quoted).words, quoted.words)
})
test('taking a wish out leaves everything else they said', () => {
  for (const [words, rest] of [['a flyer for our bake sale with a dark background Saturday May 9 at Town Hall', 'a flyer for our bake sale Saturday May 9 at Town Hall'], ['a flyer for our bake sale with our logo and a dark background, Town Hall, 555-0148', 'a flyer for our bake sale, Town Hall, 555-0148'], ['volante para la feria, 9 de mayo, con fondo oscuro', 'volante para la feria, 9 de mayo']]) assert.equal(unwished(asked('flyer', words)).words, rest)
})
test('what was done is not named: big letters, their photo, a drawing they asked for, and a look the agent chose the template for', () => {
  const left = (words, more) => undone(asked('flyer', words), more).left
  assert.deepEqual(left('a flyer for our bake sale. big letters', { big: true }), [])
  assert.deepEqual(left('a flyer for our bake sale. big letters'), ['big letters'])
  assert.deepEqual(left('a flyer for our bake sale. use our photo', { photo: true }), [])
  assert.deepEqual(left('a flyer for our bake sale. make it rustic', { chosen: true }), [])
  assert.deepEqual(left('a flyer for our bake sale. make it rustic'), ['make it rustic'])
  assert.deepEqual(left('a flyer for our bake sale. use our colors', { chosen: true }), ['use our colors'])
})
test('it is said in the language of the page', () => {
  const say = (lang) => replyOf({ lang, kind: { name: 'Flyer' }, family: 'event', wishes: { logo: true, left: ['fondo azul'] } })
  for (const [lang, own] of [['es', /No lo hice en esta página: “fondo azul”\. Tu logo/], ['pt', /Não fiz/], ['fr', /Pas fait/], ['de', /nicht umgesetzt/]]) assert.match(say(lang), own, lang)
})

// ---- the same words, as something they pasted, sell or teach -------------------------------------------------------------------------

const RESUME = (line, end = '') => `make a resume from this:\n\nAna Ruiz\nGraphic Designer\n555-0148\nana@mail.com\nAustin, TX\n\nExperience\nSenior Designer, Bright Studio, 2019 - 2024\n- ${line}\n- Led a team of 4\n\nEducation\nBFA, University of Texas, 2015\n\nSkills\nIllustrator, InDesign${end}`
async function resume(words) {
  const design = asked('resume', words), served = servedBy(design), shown = []
  await makeReady({ ask: async () => null, picture: pictureOf, pixels: pixelsOf, publish: async (one) => { shown.push(one) } }, { design: pastedIn(design, served), anyKind: true, config: designConfig({}, {}), routes: { idea: null }, served, now: NOW, count: 1 })
  return { paper: shown[0].notes[0].style.backgroundColor, words: shown[0].words.map(({ text }) => text).join('\n'), say: shown[0].say, left: shown[0].left }
}
test('a look that stands in what they pasted is no wish: "Built posters on a dark background"', async () => {
  const plain = await resume(RESUME('Built the annual report'))
  for (const line of ['Built posters on a dark background', 'Shot products on a black background', 'Redesigned the packaging with a gold border and our logo']) {
    const page = await resume(RESUME(line))
    assert.equal(page.paper, plain.paper, line)
    assert.ok(page.words.includes(line), line)
    assert.doesNotMatch(page.say, /Not done|logo/, line)
  }
  const notes = asked('newsletter', 'a newsletter from these notes:\nThe kids built a frame with a gold border.\nMs. Lee showed photos on a black background.')
  assert.deepEqual([groundAsked(notes), ownLook(notes).colors, undone(notes).left, unwished(notes).words], [null, [], [], notes.words])
})
test('what they ask above or below a pasted resume is done or named, and is no line of the resume', async () => {
  const above = await resume(RESUME('Built the annual report').replace('make a resume from this:', 'make me a nicer resume, with a blue background and a gold border'))
  assert.ok(light(above.paper) < 0.2, above.paper)
  assert.match(above.say, /Not done on this page: “gold border”/)
  const below = await resume(RESUME('Built the annual report', '\n\nplease make it dark, with our logo'))
  assert.ok(light(below.paper) < 0.1, below.paper)
  assert.match(below.say, /logo is not on it yet/)
  assert.doesNotMatch(below.words, /dark|logo/)
  assert.deepEqual((await resume(RESUME('Built the annual report', '\n\nplease make it fit one page'))).left, ['please make it fit one page'])
})
test('how long a request is changes nothing: a planner\'s list and three typed paragraphs keep their look', () => {
  const list = ['a flyer for our school fair', 'When: Saturday May 9', 'Time: 10 am to 2 pm', 'Where: Oak Street School', 'Games', 'Face painting', 'Cake walk', 'Book swap', 'Lunch from noon', 'Free entry', 'Bring a friend', 'Blue background', 'Put our logo at the top'].join('\n')
  const prose = `Hi, I need a flyer for our school fair. It is on Saturday May 9 from 10 am to 2 pm at Oak Street School, and entry is free for all.\n\n${'There will be games, face painting and a book swap for the younger children. '.repeat(6)}\n\nPlease make it look friendly. I want a dark blue background with our logo at the top, and big letters so that people can read it from across the street.`
  assert.ok(prose.length > 600)
  for (const [words, colors] of [[list, ['Blue']], [prose, ['dark blue']]]) {
    const design = asked('flyer', words)
    assert.ok(groundAsked(design)?.hex, words.slice(0, 40))
    assert.ok(logoAsked(design))
    assert.deepEqual(ownLook(design).colors.map(({ said }) => said.toLowerCase()), colors.map((said) => said.toLowerCase()))
  }
})
test('where what they pasted begins, and what is no paste at all', () => {
  const words = RESUME('Built posters on a dark background')
  assert.equal(words.slice(0, pastedAt(words).from).trim(), 'make a resume from this:')
  for (const own of ['a flyer for our fair\nSaturday May 9\nTown Hall\ndark background please', 'a flyer for this Friday, dark background', "Here's what I need: a flyer for our bake sale with a dark background", 'a flyer for the school career day, dark background\nEducation\nJobs\nHealth', 'a flyer for our tutoring center in blue\nEducation:\nMath, reading, writing']) assert.equal(pastedAt(own), null, own)
})
test('a wish beside or below what they gave to print is done all the same', () => {
  for (const [words, hex, logo] of [['a flyer with this text: Bake sale, Saturday May 9 at Town Hall. Make the background blue', '#2b62b8'], ['a flyer with the following:\n- blue background\n- our logo at the top\n- Bake sale, Saturday May 9', '#2b62b8', true], ['make a flyer from this: Bake sale May 9, Town Hall, 5 pm.\nUse a green background and our logo', '#2f7d4f', true], ['a poster from this text:\nJazz Night\nFriday 8 pm\nPlease use a black background', '#141414'],
    ['a poster from this text:\nJazz Night\nFriday 8 pm\n\nblack background, gold letters', '#141414'], ['un volante con este texto: Feria de primavera, 9 de mayo. Fondo azul', '#2b62b8'], ['um panfleto com este texto: Festa, 9 de maio. Fundo azul', '#2b62b8'], ['une affiche avec ce texte : Fête du printemps, 9 mai. Fond bleu', '#2b62b8'], ['ein Flyer mit diesem Text: Frühlingsfest, 9. Mai. Hintergrund blau', '#2b62b8']]) {
    const design = asked('flyer', words)
    assert.equal(groundAsked(design)?.hex, hex, words)
    assert.equal(Boolean(logoAsked(design)), Boolean(logo), words)
  }
  const quoted = asked('flyer', 'a flyer with these words: "Spring Fair", in blue, with our logo')
  assert.deepEqual([ownLook(quoted).colors.map(({ said }) => said), logoAsked(quoted)], [['blue'], 'our logo'])
  assert.ok(groundAsked(asked('flyer', 'a flyer for our bake sale on Saturday May 9 at Town Hall from 5 pm with a dark background')), 'the day, the hour and the place are not counted')
  assert.equal(groundAsked(asked('flyer', 'a flyer for our school play with a dark background story')), null)
})
test('an unclear background is made, stays in their words, and one line says so', async () => {
  for (const [words, said, hex] of [['a flyer for a talk about faith and a dark background', 'dark background', null], ['a flyer for a school picture day, blue background, $12 a set', 'blue background', '#2b62b8'], ['a flyer for a print: white letters on black, $20', 'white letters on black', null], ['a flyer for our paper sale, dark blue paper, $4 a pack', 'dark blue paper', '#17325c']]) {
    const design = asked('flyer', words), did = undone(design)
    assert.deepEqual(groundAsked(design), { said, hex, ...(hex && { exact: false }), guess: true }, words)
    assert.deepEqual([did.took, did.unsure, did.left], [said, undefined, []], words)
    assert.deepEqual([undone(design, { ground: false }).took, undone(design, { ground: false }).unsure], [undefined, [said]], 'a template that cannot have it: asked, never claimed')
    assert.equal(unwished(design).words, words)
  }
  const [page] = await made('flyer', 'a flyer for a school picture day, blue background, $12 a set')
  assert.equal(page.paper, '#224c8f')
  assert.match(page.say, /I took “blue background” for the background of this page\. If you meant something else, tell me and I change it back\./)
  assert.doesNotMatch(page.say, /not sure|Not done/)
  for (const [lang, own] of [['es', /Tomé “azul”/], ['pt', /Entendi “azul”/], ['fr', /J’ai pris “azul”/], ['de', /Ich habe “azul”/]]) assert.match(replyOf({ lang, kind: { name: 'Flyer' }, family: 'event', wishes: { logo: false, left: [], took: 'azul' } }), own, lang)
})
test('a background in the middle of what they gave to print is not made, and named', async () => {
  const words = 'a poster from this text:\nJazz Night, Friday 8 pm, black background, Town Hall', design = asked('poster', words)
  assert.deepEqual([groundAsked(design), undone(design).unsure, unwished(design).words], [null, ['black background'], words])
  assert.deepEqual(undone(ownLook(design)).unsure, ['black background'], 'also where its color is none for the page')
  const [page] = await made('poster', words)
  assert.ok(/black background/.test(page.words) || /not sure “black background” was meant/.test(page.say), page.say)
})
test('any other unclear wish changes nothing, and one line says so', () => {
  for (const [words, said] of [['a flyer for a craft day with glitter, Saturday', 'glitter'], ['a flyer for an exhibition: Mia Cole, Futura, Friday', 'Futura'], ['a flyer for our newspaper: write in two columns, Friday', 'two columns']]) {
    const design = asked('flyer', words)
    assert.deepEqual([undone(design).unsure, undone(design).took], [[said], undefined], words)
    assert.equal(unwished(design).words, words, 'and it stays in their words')
  }
  for (const words of ['a flyer for passport photos on a white background, $10', 'a flyer for a class in watercolor, Saturday', 'a flyer for spirit day, everyone in our school colors', 'a flyer: mugs with a logo from $9', RESUME('Built posters on a dark background')]) assert.equal(undone(asked('flyer', words)).unsure, undefined, `theirs, and no question: ${words}`)
  for (const [lang, own] of [['en', /not sure “glitter” was meant/], ['es', /No sé si “glitter”/], ['pt', /Não sei se “glitter”/], ['fr', /ne sais pas si “glitter”/], ['de', /nicht sicher, ob “glitter”/]]) assert.match(replyOf({ lang, kind: { name: 'Flyer' }, family: 'event', wishes: { logo: false, left: [], unsure: ['glitter'] } }), own, lang)
})
test('what they order is never something they sell: a poster, a card, a print', () => {
  for (const words of ['a poster with a dark background for our jazz night, Friday May 8', 'make me a poster on a black background: Jazz night, Friday May 8', 'an invitation card with a dark background for our gala', 'a menu card with a black background for our cafe', 'a birthday card with a blue background for Ana', 'ein Poster mit dunklem Hintergrund für unser Konzert, Freitag', 'a flyer for our cupcakes with a pink background, Saturday May 9', 'a flyer for our quilts with a dark background', 'a flyer for our students with a dark background', 'a poster with a blue background, $5 at the door', 'We would love a flyer for our fair with a dark background']) {
    const design = asked('poster', words), ground = groundAsked(design)
    assert.ok(ground && !ground.guess, words)
    assert.doesNotMatch(unwished(design).words, /background|Hintergrund/, words)
  }
  for (const words of ['a flyer: posters with a black frame, $20', 'a flyer: we sell posters with a black frame', 'a poster for our framing shop: prints with a gold frame, mugs']) assert.deepEqual([undone(asked('flyer', words)).left, undone(asked('flyer', words)).unsure], [[], undefined], words)
  assert.ok(logoAsked(asked('poster', 'a poster with our logo for the school fair, Saturday May 9')))
})
test('a part of its own is a wish without a "with" before it, between any marks', () => {
  const left = (words) => { const design = asked('flyer', words); return [unwished(design).words, undone(design).left] }
  for (const [words, rest, named] of [['a flyer for our fair, May 9 (gold border)', 'a flyer for our fair, May 9', ['gold border']], ['a flyer for our fair - gold border - May 9', 'a flyer for our fair - May 9', ['gold border']], ['a flyer for our fair, May 9 - gold border -', 'a flyer for our fair, May 9', ['gold border']], ['a flyer for our fair, May 9 - use our school colors -', 'a flyer for our fair, May 9', ['use our school colors']], ['a flyer for our fair, May 9 - do it in watercolor -', 'a flyer for our fair, May 9', ['watercolor']],
    ['a flyer for our fair. Blue-green border', 'a flyer for our fair.', ['Blue-green border']], ['un volante para la feria, borde dorado', 'un volante para la feria', ['borde dorado']], ['um panfleto para a feira, borda dourada', 'um panfleto para a feira', ['borda dourada']], ['une affiche pour la fête, bordure dorée', 'une affiche pour la fête', ['bordure dorée']], ['ein Flyer für unser Fest, goldener Rand', 'ein Flyer für unser Fest', ['goldener Rand']], ['a big flyer in watercolor, for the front window', 'a big flyer, for the front window', ['watercolor']]]) assert.deepEqual(left(words), [rest, named], words)
  assert.deepEqual(left('a flyer for the book club. Gold border, and big letters')[1].sort(), ['Gold border', 'and big letters'])
  const frame = asked('flyer', 'a flyer for a garage sale: a mirror, gold frame, two lamps')
  assert.deepEqual([unwished(frame).words, undone(frame).unsure], [frame.words, ['gold frame']], 'a frame may be one of the things there are')
})
test('to design it with our logo shows no new logo, and a contest for one does', () => {
  for (const words of ['I need a flyer for our fair, May 9. Please design it with our logo', 'a flyer for our fair. Please make it fun and use our logo']) assert.ok(logoAsked(asked('flyer', words)), words)
  for (const words of ['a flyer: help us design a new logo for the club, May 9', 'a flyer for the launch of our logo']) assert.equal(logoAsked(asked('flyer', words)), null, words)
})
test('their trade and their names are not cut, though the words are those of a wish', () => {
  for (const words of ['We make cards with a gold border. I need a flyer for our shop', 'a flyer for our band The Dark Background, Friday', 'a flyer for our fair. We sell soap and use a gold border']) assert.equal(unwished(asked('flyer', words)).words, words)
  assert.ok(groundAsked(asked('flyer', 'A Flyer For Our Fair With A Dark Background')))
})
test('use, put and add wish for something only when they are told to us and nothing of theirs stands behind them', () => {
  for (const theirs of ['We always use a white background for your photos, book by May 9', 'Put our logo on your shirt and come at noon', 'Put our logo on the shirts by Monday.', 'You will add a gold border to a card and take it home', 'Bring a card and add a gold border to it', 'We use a white background']) assert.ok(unwished(asked('flyer', `a flyer for our shop. ${theirs}`)).words.includes(theirs), theirs)
  for (const [words, rest] of [['a flyer for our fair. Please make it fun and use our logo', 'a flyer for our fair. Please make it fun'], ['a flyer for our fair. Put our logo at the top of the flyer', 'a flyer for our fair.'], ['a flyer for our fair. Please add our logo', 'a flyer for our fair.']]) assert.equal(unwished(asked('flyer', words)).words, rest, words)
})
test('a look behind the day, the hour and the place is a wish without a comma', () => {
  for (const [words, rest] of [['a flyer for our jazz night, May 9 at 7 pm at Town Hall with a dark background', 'a flyer for our jazz night, May 9 at 7 pm at Town Hall'], ['a flyer for our fair, Saturday May 9 with our logo', 'a flyer for our fair, Saturday May 9'], ['ein Flyer für unser Fest am 9. Mai mit unserem Logo', 'ein Flyer für unser Fest am 9. Mai']]) assert.equal(unwished(asked('flyer', words)).words, rest, words)
  // (what is shown there is theirs)
  assert.match(unwished(asked('flyer', 'a flyer for our fair, Friday photos at Town Hall with a white background')).words, /with a white background/)
})
test('a line of a list that is only a wish goes with its dash', () => {
  const { words } = unwished(asked('flyer', 'a flyer with the following:\n- blue background\n- our logo at the top\n- Bake sale, Saturday May 9'))
  assert.deepEqual(words.split('\n').filter(Boolean), ['a flyer with the following:', '- Bake sale, Saturday May 9'])
  assert.deepEqual(unwished(asked('flyer', 'a flyer for our fair:\n- Put our logo at the top of the flyer\n- 9:00 Doors')).words.split('\n').filter(Boolean), ['a flyer for our fair:', '- 9:00 Doors'])
})
test('any dark page has a dark background, and a light one has none', () => {
  const design = asked('flyer', 'a flyer for our fair, May 9, dark background')
  assert.deepEqual(undone(design, { ground: false, paper: '#17122e' }).left, [])
  assert.deepEqual(undone(design, { ground: false, paper: '#fdf3e1' }).left, ['dark background'])
})
test('what stands in quotation marks is theirs, and the same word beside it is a wish', () => {
  const design = asked('flyer', 'a poster "Glitter and Gold", with glitter')
  assert.deepEqual([undone(design).left, unwished(design).words], [['glitter'], 'a poster "Glitter and Gold"'])
  assert.equal(groundAsked(asked('flyer', 'a flyer that says "Dark background, bright future"')), null)
})
// (the chat release brings the paperclip: until it is joined there is no file to read)
test('what an attached file says never sets a look', { skip: existsSync(new URL('../web/app/imports/api/common/chat-files.mjs', import.meta.url)) ? false : 'waits for the chat release' }, () => {
  const text = 'Spring Fair, Saturday May 9 at Town Hall.\nBlue background\nPut our logo at the top\nMake it gold'
  const { settled: design } = createDesigns({ message: 'a flyer from the attached file', settled: ['flyer'], now: NOW, files: { words: text, seen: [] } })
  assert.ok(design.known.includes('Blue background'), 'the file was read')
  assert.deepEqual([groundAsked(design), logoAsked(design), ownLook(design).colors, undone(design)], [null, null, [], { logo: false, left: [] }])
})
test('a wish goes at its own place, and the same word in a name stays', () => {
  for (const [words, rest, said] of [['a flyer for the Glitter Ball, Friday May 9 at Town Hall, with glitter', 'a flyer for the Glitter Ball, Friday May 9 at Town Hall', 'glitter'], ['a flyer for the Papyrus Cafe, open Friday May 9, set it in Papyrus', 'a flyer for the Papyrus Cafe, open Friday May 9', 'Papyrus'], ['a flyer for the Helvetica Club dinner in Helvetica', 'a flyer for the Helvetica Club dinner', 'Helvetica'], ['a poster for the Watercolor Society, in watercolor', 'a poster for the Watercolor Society', 'watercolor']]) {
    const design = asked('flyer', words)
    assert.equal(unwished(design).words, rest)
    assert.deepEqual(undone(design, { on: rest }).left, [said], words)
  }
})
test('nothing else is touched: not their commas, not their dots', () => {
  for (const [words, rest] of [['a flyer for the 8 p.m., show at Town Hall, with glitter', 'a flyer for the 8 p.m., show at Town Hall'], ["a flyer for our sale... don't miss it, with glitter", "a flyer for our sale... don't miss it"], ['une affiche pour la fête ! Venez, avec des paillettes', 'une affiche pour la fête ! Venez']]) assert.equal(unwished(asked('flyer', words)).words, rest)
})
test('what they sell, teach or show is content, with the same words as a wish', () => {
  for (const words of ['a flyer for a garage sale: a mirror with a gold frame, two lamps', 'a flyer for a garage sale with a mirror and a gold frame, two lamps', 'a flyer: we sell posters with a black frame, $20', 'a flyer for a dress with a floral pattern, $12', 'a flyer for passport photos on a white background, $10', 'a flyer for an oil painting on a dark background, $300', 'a flyer for our stationery sale: blue paper, red pens',
    'a flyer: mugs with a logo from $9', 'ein Flyer: Tassen mit Logo ab 9 Euro', 'une affiche : tasses avec logo, 9 euros', 'um panfleto: canecas com logo, 9 reais', 'a flyer for a workshop on QR codes, Friday', 'a flyer for a class in watercolor, Saturday May 9', 'un volante para clases en acuarela, viernes', 'aulas em aquarela, sexta', 'Kurs in Aquarell, Freitag', 'a flyer for spirit day, everyone in our school colors',
    'a flyer for an exhibition: Mia Cole, Futura, Friday', 'a flyer for a craft day with glitter, Saturday', 'a flyer for our nail salon with glitter, gel and acrylic']) {
    const design = asked('flyer', words)
    assert.equal(unwished(design).words, design.words, words)
    assert.equal(groundAsked(design), null, words)
  }
})
test('a wish that is a sentence of its own goes whole', () => {
  for (const wish of ['I want the background black', 'leave space for our logo', 'add a border around it in red', 'put our logo at the top', 'Dark background, gold letters', 'use a script font, please', 'background: navy', 'put it on black']) assert.equal(unwished(asked('flyer', `a flyer for our bake sale. ${wish}`)).words, 'a flyer for our bake sale.', wish)
  assert.equal(unwished(asked('flyer', 'a flyer for our bake sale with the logo I attached')).words, 'a flyer for our bake sale')
  assert.equal(unwished(asked('flyer', 'ein Flyer für das Fest mit unserem Logo oben links')).words, 'ein Flyer für das Fest')
})
test('the thing they ask for is never cut with its look', () => assert.equal(unwished(asked('flyer', 'a flyer with black background and yellow letters')).words, 'a flyer'))
test('more ways to say it: each is done or named', () => {
  for (const [wish, hex] of [['background: navy', /^#14/], ['put it on black', /^#14/]]) assert.match(groundAsked(asked('flyer', `a flyer for our bake sale. ${wish}`)).hex, hex, wish)
  assert.ok(logoAsked(asked('flyer', 'a flyer for our bake sale, logo top left')))
  for (const [wish, said] of [[', all caps', 'all caps'], [', centered text', 'centered text'], [' with rounded corners', 'rounded corners'], [' with a watermark', 'watermark'], [', with borders', 'borders'], [', font Helvetica', 'font Helvetica']]) assert.deepEqual(undone(asked('flyer', `a flyer for our bake sale${wish}`)).left, [said], wish)
})

// ---- the agent ------------------------------------------------------------------------------------------------------------------------

async function told(words, answers) {
  const design = asked('flyer', words), served = servedBy(design), shown = [], sent = [], queue = [...answers]
  await makeReady({ ask: async (step, request) => { sent.push(request); const next = queue.shift(); return next && { toolCall: { name: request.function_call.name, arguments: JSON.stringify(next) }, usage: { inputTokens: 3000, outputTokens: 1200 } } }, picture: pictureOf, pixels: pixelsOf, publish: async (one) => { shown.push(one) } },
    { design, anyKind: true, config: designConfig({}, {}), routes: { idea: { price: { inPerMillion: 0.07, outPerMillion: 0.35 } } }, served, now: NOW, count: 1 })
  return { asks: sent.map(({ prompts }) => prompts[0].content[0].text), words: shown[0].words.map(({ text }) => text).join('\n'), say: shown[0].say }
}
const FILLED = (more) => ({ words: { title: 'Bake sale', line: '', what: [], day: 'Saturday May 9', time: '', place: 'Town Hall', address: '', price: '', reach: '', host: '', ...more }, thing: 'cake', lang: 'en', choices: [] })
test('the agent reads every word they wrote, with the wishes named beside them, and cannot print one', async () => {
  const words = 'a flyer for our bake sale, Saturday May 9 at Town Hall, with a dark background and our logo'
  const page = await told(words, [FILLED({ line: 'With a dark background' }), { parts: [{ part: 'line', text: 'A dark background' }] }])
  assert.ok(page.asks[0].includes(words), 'the whole request')
  assert.match(page.asks[0], /wishesAboutTheLookNeverPrinted"?:\s*\["dark background","our logo"\]/)
  assert.equal(page.asks.length, 2)
  assert.doesNotMatch(page.words, /dark|background|logo/i)
  const plain = await told('a flyer for our bake sale, Saturday May 9 at Town Hall', [FILLED()])
  assert.doesNotMatch(plain.asks[0], /wishesAboutTheLook/, 'and nothing is said where nothing was wished')
})
test('a name that is the same word as the wish is no fault of the agent', async () => {
  const page = await told('a flyer for Glitter, our new dance night, Friday May 9 at Town Hall, with glitter', [FILLED({ title: 'Glitter', line: 'Our new dance night', day: 'Friday May 9' })])
  assert.equal(page.asks.length, 1, 'nothing is asked again')
  assert.match(page.words, /Glitter/)
  assert.match(page.say, /Not done on this page: “glitter”/)
})
test('with an agent and without one, the same wishes are named', async () => {
  const named = (say) => [...say.matchAll(/“([^”]+)”/g)].map(([, said]) => said).filter((said) => said !== 'put our logo on it').sort()
  for (const [words, wished] of [['a flyer for our bake sale, Saturday May 9 at Town Hall, with a gold border and our logo', ['gold border']], ['a flyer for our bake sale on Saturday May 9 at Town Hall, all caps, with a watermark', ['all caps', 'watermark']], ["Here's what I need: a flyer for our bake sale, Saturday May 9 at Town Hall, with a dark background and glitter", ['glitter']]]) {
    const [alone] = await made('flyer', words), page = await told(words, [FILLED()])
    assert.deepEqual([named(alone.say), named(page.say)], [wished, wished], words)
    assert.equal(/logo is not on it yet/.test(alone.say), /logo is not on it yet/.test(page.say), words)
  }
})
test('what may be a wish or a thing of theirs: whoever writes the page decides, and what then stands nowhere is named', async () => {
  const words = 'a flyer for a concert with Mia Cole, a mirror with a gold frame to win, Saturday May 9 at Town Hall'
  const kept = await told(words, [FILLED({ title: 'Concert', what: [{ text: 'Mia Cole' }, { text: 'A mirror with a gold frame to win' }] })])
  assert.match(kept.words, /gold frame/)
  assert.doesNotMatch(kept.say, /Not done/)
  const left = undone(asked('flyer', 'a flyer for passport photos on a white background, $10'), { on: 'Passport photos\n$10' }).unsure
  assert.deepEqual(left, ['white background'])
  assert.deepEqual(undone(asked('flyer', 'a flyer for passport photos on a white background, $10'), { on: 'Passport photos\n$10', paper: '#ffffff' }).unsure ?? [], [], 'and the page is white')
  assert.deepEqual(undone(asked('flyer', 'a flyer for passport photos on a white background, $10'), { on: 'Passport photos on a white background\n$10' }).unsure ?? [], [])
})
