// What it is about before its name ("global warming infographic"), and PowerPoint for a presentation: typed on the start page, they end with the thing.
import './fixtures/studio-on.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { startAsk } from '../web/app/imports/api/common/design/say.mjs'
import { plainDesign } from '../web/app/imports/api/common/design/request.mjs'
import { makeOf } from '../web/app/imports/api/common/make/list.mjs'
import { makeMessage } from '../web/app/imports/api/common/make/message.mjs'
import { readMake, toAsk } from '../web/app/imports/api/common/make/read.mjs'
import { ordersOther, spelledOut, topicFirst } from '../web/app/imports/api/common/make/topic-first.mjs'
import { infographicAsk, makeRequest } from '../web/app/imports/api/common/start-goals.mjs'

/** What the start page does with some words: the kind it reads, what it asks, and the message it hands to Ask Slatebox. */
function typed(said) { const read = readMake(said), row = makeOf(read.kinds[0]); return { kind: row?.id ?? null, asks: row ? toAsk(row, read) : null, goes: row ? makeMessage(row, said) : said } }

test('an infographic by its topic first is drawn about it, with no question', () => {
  for (const [said, about] of [['global warming infographic', 'global warming'], ['climate infographic', 'climate'], ['coffee infographic please', 'coffee'], ['make me a global warming infographic', 'global warming'], ['Our Q3 results infographic.', 'Our Q3 results'], ['Klimawandel Infografik', 'Klimawandel'], ['Klimawandel-Infografik', 'Klimawandel']]) {
    const { kind, asks, goes } = typed(said)
    assert.deepEqual([kind, asks, goes, infographicAsk(goes)], ['infographic', null, `Make an infographic about ${about}`, true], said)
  }
})

test('a presentation by its topic first, or as a PowerPoint, is one about it, with no question', () => {
  for (const [said, about] of [['global warming presentation', 'global warming'], ['volcano presentation', 'volcano'], ['bees slides', 'bees'], ['bakery pitch deck', 'bakery pitch deck'], ['5 minute volcano presentation', '5 minute volcano presentation'], ['funny global warming presentation', 'funny global warming presentation'], ['make a volcano presentation', 'volcano'], ['Vulkan-Präsentation', 'Vulkan'],
    ['powerpoint about bees', 'bees'], ['create a powerpoint about bees', 'bees'], ['ppt on bees', 'bees'], ['Power Point presentation about bees', 'bees'], ['bees powerpoint', 'bees'], ['can you make me a PowerPoint for my class about volcanoes', /volcanoes/],
    ['PowerPoint über Bienen', 'Bienen'], ['powerpoint sobre abejas', 'abejas'], ['faça um powerpoint sobre abelhas', 'abelhas'], ['PowerPoint sur les abeilles', 'les abeilles'], ['powerpoint sulle api', 'api']]) {
    const { kind, asks, goes } = typed(said), made = makeRequest(goes, { empty: true })
    assert.deepEqual([kind, asks, made?.kind], ['presentation', null, 'presentation'], said)
    if (about instanceof RegExp) assert.match(made.brief, about, said); else assert.equal(made.brief, about, said)
  }
  for (const [said, tongue] of [['PowerPoint über Bienen', 'German'], ['powerpoint sobre abejas', 'Spanish'], ['powerpoint sobre a história das abelhas, uma aula', 'Portuguese'], ['PowerPoint sur les abeilles', 'French'], ['powerpoint sulle api', 'Italian']]) assert.match(makeRequest(said, { empty: true }).draw, new RegExp(`in ${tongue}\\.$`), said)
})

test('how an infographic should be stays with what it is about', () => {
  for (const said of ['vertical coffee infographic', 'school lunch infographic']) { const { asks, goes } = typed(said); assert.deepEqual([asks, goes, infographicAsk(goes)], [null, `Make a ${said}`, true], said) }
})

test('words that do something else with one, or ask about it, go out as they were said, in six languages', () => {
  for (const said of ['upload a powerpoint', 'do you work with powerpoint', 'importar powerpoint', 'exportar a powerpoint', 'can I import a powerpoint', 'how do I export to powerpoint', 'PowerPoint importieren', 'kann ich PowerPoint importieren', 'importer un powerpoint', 'puis-je importer un powerpoint', 'importare powerpoint', 'come importo un powerpoint', 'abrir powerpoint', 'puedo subir un powerpoint', 'posso importar um powerpoint',
    'delete presentation', 'open my presentation', 'how do I share a presentation', 'share the presentation', 'delete flyer', 'print my flyer', 'open the infographic', 'löschen Präsentation', 'borra la presentación', 'supprime la présentation']) assert.equal(typed(said).goes, said)
  // (and a wish with such a word in it stays one)
  for (const said of ['how to make bread infographic', 'save the date', 'share the road poster', 'open house flyer', 'show and tell flyer', 'print shop flyer', 'presentation on how to delete files']) assert.equal(ordersOther(said, ['presentation', 'infographic', 'flyer', 'poster', 'save the date']), false, said)
})

test('a poster or a flyer by its topic first is that design, with no question', () => {
  for (const [said, id] of [['global warming poster', 'poster'], ['bake sale flyer', 'flyer'], ['yoga class poster', 'poster'], ['dog walking flyer', 'flyer'], ['spring fair poster', 'poster']]) {
    const { kind, asks, goes } = typed(said)
    assert.deepEqual([kind, asks, (plainDesign(goes) ?? startAsk(goes))?.id], [id, null, id], said); assert.ok(goes.includes(said))
  }
})

test('with nothing named it is still asked once, and words about one there is make none', () => {
  for (const said of ['powerpoint', 'PowerPoint please', 'make me a powerpoint', 'infographic', 'new infographic', 'short presentation', 'my presentation', 'investor pitch deck', 'startup pitch deck', 'sales deck', 'board deck', 'funny presentation', '5 minute presentation', 'final presentation', 'animated presentation', 'company presentation', 'team presentation', 'photo slideshow', 'kurze Präsentation', 'vertical infographic', 'funny powerpoint']) assert.match(typed(said).asks?.question ?? '', said.startsWith('kurze') ? /^Worum geht es/ : /What is it about/, said)
  for (const said of ['open my powerpoint', 'export this to powerpoint', 'import my PowerPoint file', 'the powerpoint from Monday', 'delete the powerpoint', 'convert to pptx']) { assert.equal(spelledOut(said), said); assert.equal(typed(said).goes, said) }
  assert.equal(spelledOut('PowerPoint or Keynote?'), 'PowerPoint or Keynote?')
  for (const said of ['delete infographic', 'my infographic', 'share the presentation', 'show presentation', 'this presentation', 'the same deck', 'turn this into slides', 'a note. Then slides']) for (const id of ['presentation', 'infographic']) assert.equal(topicFirst(said, id), null, said)
  const at = performance.now()
  for (const fill of ['powerpoint ', 'a ', ' ', 'make ', 'bees-', '.']) { const long = fill.repeat(12_000).slice(0, 24_000); spelledOut(long); spelledOut(`${long}x`); topicFirst(`${long} slides`, 'presentation') }
  assert.ok(performance.now() - at < 1500)
})
