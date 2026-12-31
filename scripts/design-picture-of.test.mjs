// "With a picture of a lighthouse" (server/design/picture-of.mjs): they want a picture of some thing, and it is drawn. "With our photo" is a photo of
// their own, and its place stays. A page never has an empty place for the first kind: what we have no drawing of is drawn by the agent
// (thing-drawn.mjs), and when that fails twice the page has no place for it and the reply says so. The agent is a stand-in here.
import './fixtures/studio-on.mjs'
import '../web/app/imports/api/common/design/fonts/offer-here.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { loadContent } from 'slateboxjs/design'
import { designContext } from '../web/app/server/exec/design-draft.mjs'
import { designBrief, designOf } from '../web/app/imports/api/common/design/request.mjs'
import { designConfig } from '../web/app/server/design/config.mjs'
import { pictureOf as pngOf, pixelsOf } from '../web/app/server/design/picture.mjs'
import { askedPicture } from '../web/app/server/design/picture-of.mjs'
import { drawnOn, makeReady, servedAgain, servedBy } from '../web/app/server/design/ready/make.mjs'
import { wantsPhoto } from '../web/app/server/design/route.mjs'
import { thingFrom } from '../web/app/server/design/thing-drawn.mjs'
import { THINGS } from '../web/app/server/design/things/index.mjs'

await loadContent()
const NOW = new Date('2026-12-27T12:00:00Z')
const asked = (words, kind = 'poster') => designContext(designOf(kind), designBrief([words], designOf(kind)), { nodes: [] }, NOW)
const EMPTY = /Your photo here|Tu foto aquí|Sua foto aqui|Votre photo ici|Dein Foto/
const isEmpty = ({ notes }) => notes.some(({ style }) => style?.design?.slot === 'picture' && (!style.artwork || EMPTY.test(style.artwork.svg)))
const SUBMARINE = '<svg viewBox="0 0 240 240"><title>Submarine</title><g id="back"><rect x="0" y="0" width="240" height="240" fill="second"/></g><g id="main"><ellipse cx="120" cy="140" rx="100" ry="40" fill="main"/><path d="M100 104V70H140V104Z" fill="main-dark"/><path d="M126 70V40H150V48H134V70Z" fill="words"/><circle cx="80" cy="138" r="12" fill="loud"/><circle cx="120" cy="138" r="12" fill="#e8f4ff"/><circle cx="160" cy="138" r="12" fill="page"/></g></svg>'
/** The pages of a request. draw: what the drawing step answers, one after the other; seen: what a stranger sees in it. */
async function pagesOf(words, { kind, draw = [], seen = { drawn: 'a submarine', known: 'anyone', wrong: '' }, count = 3, design = asked(words, kind), served = servedBy(design) } = {}) {
  const shown = [], calls = []
  const result = await makeReady({
    ask: async (step, request) => {
      calls.push(step)
      if (step === 'draw') return { message: { content: draw.length > 1 ? draw.shift() : draw[0] ?? '' } }
      return step === 'look' ? { toolCall: { name: request.function_call?.name, arguments: JSON.stringify(request.function_call?.name === 'design_seen' ? { first: '', next: '', purpose: '', hard: '', broken: '', ...seen } : { same: 'no' }) } } : null
    },
    picture: pngOf, pixels: pixelsOf, publish: async (one) => { shown.push(one) }, choose: async () => null,
  }, { design, anyKind: true, config: designConfig(), routes: { idea: null, draw: { price: null }, look: { price: null } }, served, now: NOW, count })
  return { shown, calls: calls.filter((step) => step !== 'idea'), log: result.log }
}

test('a picture of something is told from a photo of their own, in every order of words and five languages', () => {
  for (const [words, what, thing] of [
    ['Make a poster for a lighthouse tour with a picture of a lighthouse', 'a lighthouse', 'lighthouse'],
    ['Make a flyer with an image of a cake for our bake sale on May 2', 'a cake', 'cake'],
    ['I want a lighthouse picture on a flyer for our harbor walk, June 6', 'lighthouse', 'lighthouse'],
    ['Flyer for the pumpkin patch, put a drawing of a tractor on it, open Saturdays', 'a tractor', 'tractor'],
    ['Poster for story hour. Picture of an owl please. Tuesdays at 10', 'an owl', 'owl'],
    ['A flyer for our picnic with our logo and a picture of a red car', 'a red car', 'car'],
    ['A flyer with a photo of a lighthouse for our harbor walk, June 6', 'a lighthouse', 'lighthouse'],
    ['Un cartel para la feria con una imagen de un faro, 9 de mayo', 'un faro', 'lighthouse'],
    ['Um cartaz com uma foto de um farol para o nosso passeio, 9 de maio', 'um farol', 'lighthouse'],
    ["Une affiche avec une image d'un phare pour notre visite le 9 mai", 'un phare', 'lighthouse'],
    ['Ein Flyer mit einem Bild von einem Leuchtturm für unsere Führung am 9. Mai', 'einem Leuchtturm', 'lighthouse'],
    ['Ein Plakat mit einem Leuchtturmbild für den Hafentag', 'Leuchtturm', 'lighthouse'],
    // (nothing of ours is that thing: a pan is no egg, a balloon for a party none that flies, and no cat of ours has a hat)
    ['A poster with a picture of a submarine for our science night', 'a submarine', null], ['A poster with a picture of an egg for our farm stand', 'an egg', null],
    ['An invitation with a picture of a hot air balloon for our reunion', 'a hot air balloon', null], ['A birthday card with a picture of a cat in a hat for Mia', 'a cat in a hat', null],
    ['A poster with a picture of a ferris wheel for our fair', 'a ferris wheel', null],
  ]) {
    const found = askedPicture({ words })
    assert.deepEqual([found?.what, found?.thing], [what, thing], words)
    assert.equal(wantsPhoto({ words }), false, words)
  }
  for (const words of ['A flyer with our photo for our family reunion, June 6', "A poster for our team, leave room for the team's photo, May 9", 'A flyer for the bird club with a place for my picture, May 9', 'A card with a photo of us for our anniversary', 'A flyer with a photo of my grandmother for her party']) {
    assert.equal(askedPicture({ words }), null, words)
    assert.equal(wantsPhoto({ words }), true, words)
  }
  // (what they sell, make or look for, and a picture they do not want)
  for (const words of ['Lost cat, with a picture of a cat', 'We sell pictures of horses, $20 each, flyer please', 'Paint night: paint a picture of a sunset, May 2', 'A flyer for a book with pictures of horses', 'Photo contest: take a picture of a bird and win', 'Poster for the exhibition of photos of birds, May 3', 'A flyer without a picture of a cat', 'A poster with a picture of Leo Park for his concert', 'A flyer for our class with a picture of the kids']) assert.equal(askedPicture({ words }), null, words)
})

test('what we have a drawing of is on every page, no page has an empty place, and the words that asked for it are not printed', async () => {
  for (const [words, thing] of [['Make a poster for a lighthouse tour with a picture of a lighthouse', 'lighthouse'], ['I want a lighthouse picture on a flyer for our harbor walk, June 6', 'lighthouse'], ['A flyer with a photo of a lighthouse for our harbor walk, June 6', 'lighthouse'], ['Make a flyer with an image of a cake for our bake sale on May 2 at 9 am', 'cake'], ['Flyer for the pumpkin patch, put a drawing of a tractor on it, open Saturdays', 'tractor'], ['Un cartel para la feria con una imagen de un faro, 9 de mayo', 'lighthouse']]) {
    const { shown, calls } = await pagesOf(words)
    assert.ok(shown.length > 0, words)
    assert.deepEqual(calls, [], 'nothing is drawn anew')
    for (const page of shown) {
      assert.ok(!isEmpty(page), words)
      assert.ok(drawnOn(page.notes).includes(THINGS[thing].says), `${words}: ${page.ready.template}`)
      assert.doesNotMatch(page.words.map(({ text }) => text).join(' '), /picture|photo|image|drawing|imagen/i)
      if (/harbor walk/.test(words)) assert.ok(page.words.some(({ text }) => /^Harbor\s+walk$/.test(text)), page.words.map(({ text }) => text).join(' / '))
      assert.doesNotMatch(page.say, /could not draw|No pude|photo/)
    }
  }
})

test('what we have no drawing of is drawn once and stands on every page, also when the page is laid out again', async () => {
  const { shown, calls } = await pagesOf('A poster with a picture of a submarine for our science night, May 14 at 6 pm', { draw: [SUBMARINE] })
  assert.deepEqual(calls, ['draw', 'look'])
  assert.ok(shown.length > 0)
  for (const page of shown) {
    assert.ok(!isEmpty(page) && drawnOn(page.notes).includes('Submarine'), page.ready.template)
    assert.doesNotMatch(page.say, /could not draw/)
    assert.equal(page.ready.pictured.what, 'a submarine')
  }
  // (another size of it, on a server that never drew it)
  const { ready } = JSON.parse(JSON.stringify(shown[0])), design = { ...asked('A poster with a picture of a submarine for our science night, May 14 at 6 pm'), ready: { content: ready.content, lang: ready.lang, by: ready.by, record: ready } }
  const again = await pagesOf('', { design, served: servedAgain(ready), draw: [], count: 1 })
  assert.deepEqual(again.calls, [])
  assert.ok(again.shown.length === 1 && drawnOn(again.shown[0].notes).includes('Submarine'))
})

test('a drawing that fails twice leaves a page without a place for it, and the reply says so', async () => {
  const words = 'A poster with a picture of a submarine for our science night, May 14 at 6 pm'
  for (const how of [{ draw: ['no drawing'] }, { draw: ['<svg viewBox="0 0 240 240"><g id="main"><rect x="0" y="0" width="9" height="9"/></g></svg>'] }, { draw: [SUBMARINE], seen: { drawn: 'a banana', known: 'anyone', wrong: '' } }, { draw: [SUBMARINE], seen: { drawn: 'nothing', known: 'nothing', wrong: '' } }]) {
    const { shown, calls } = await pagesOf(words, how)
    assert.equal(calls.filter((step) => step === 'draw').length, 2)
    assert.ok(shown.length > 0)
    for (const page of shown) {
      assert.ok(!isEmpty(page), page.ready.template)
      assert.ok(!drawnOn(page.notes).includes('Submarine'))
      assert.match(page.say, /I could not draw “a submarine”, so there is no picture of it on the page\. You can add your own\./)
    }
  }
  // (one that fails is asked for once more)
  const { shown, calls } = await pagesOf(words, { draw: ['no drawing', SUBMARINE] })
  assert.deepEqual(calls, ['draw', 'draw', 'look'])
  assert.ok(shown.every((page) => drawnOn(page.notes).includes('Submarine')))
})

test('how a picture is to look is no picture of something: a background, a border, a color', () => {
  const none = ['A profile picture with a dark background for our spring fair', 'A social graphic with a gold border for our spring fair', 'A WhatsApp picture with a blue background, May 9', 'We need an image with big letters and our logo', 'Una imagen con fondo oscuro para la feria', 'Un volante con una imagen de fondo', 'Uma imagem com borda dourada para a feira', 'Une image avec un fond bleu pour la fête', 'Ein Bild mit dunklem Hintergrund für das Fest', 'Ein Bild mit Goldrand für das Fest']
  for (const words of none) assert.equal(askedPicture({ words }), null, words)
  // (the beach is no border, the floor of the sea no background)
  for (const [words, what] of [['Ein Plakat mit einem Bild vom Strand', /Strand/], ['Un cartel con una imagen del fondo del mar', /fondo del mar/], ['A flyer with a picture of a red kite', /red kite/]]) assert.match(askedPicture({ words })?.what ?? '', what, words)
})

test('a photo of their own keeps its place, and the words for it are not printed', async () => {
  for (const words of ['A flyer with our photo for our family reunion, June 6', "A poster for our team, leave room for the team's photo, May 9"]) {
    const { shown, calls } = await pagesOf(words)
    assert.ok(shown.length > 0 && shown.every(isEmpty), words)
    assert.deepEqual(calls, [])
    for (const page of shown) { assert.match(page.say, /empty frame is for your photo/); assert.doesNotMatch(page.words.map(({ text }) => text).join(' '), /leave room|our photo/i) }
  }
})

test('a drawing is used in the letters of the colors, and nothing that runs or loads gets in', () => {
  const { marks, w, h, says } = thingFrom(SUBMARINE, 'a submarine')
  assert.match(marks, /fill="A"/); assert.match(marks, /fill="A-"/); assert.match(marks, /fill="L"/); assert.match(marks, /fill="#e8f4ff"/)
  assert.ok(w > 190 && w < 210 && h > 130 && h < 150 && says === 'Submarine', `${w} ${h}`)
  for (const bad of ['<script>1</script>', '<image href="https://x.test/a.png"/>', '<path d="M0 0H200V200Z" onclick="1"/>', '<text>no</text>']) assert.throws(() => thingFrom(`<svg viewBox="0 0 240 240"><g id="main"><rect x="10" y="10" width="200" height="200"/>${bad}</g></svg>`, 'a thing'))
})
