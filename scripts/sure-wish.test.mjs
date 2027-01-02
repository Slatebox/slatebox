// What somebody types when they want a presentation, an infographic or a course: only a whole sentence that is sure is asked about or cut
// to its topic. Everything else reaches the agent as it was typed. No word of theirs is ever lost.
import './fixtures/studio-on.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { startAsk } from '../web/app/imports/api/common/design/say.mjs'
import { plainDesign } from '../web/app/imports/api/common/design/request.mjs'
import { makeOf } from '../web/app/imports/api/common/make/list.mjs'
import { makeMessage } from '../web/app/imports/api/common/make/message.mjs'
import { firstAsk, paneNext } from '../web/app/imports/api/common/make/pane.mjs'
import { readMake, toAsk } from '../web/app/imports/api/common/make/read.mjs'
import { spelledOut, sureWish } from '../web/app/imports/api/common/make/ways.mjs'
import { infographicAsk, makeRequest } from '../web/app/imports/api/common/start-goals.mjs'

/** What the start page does with some words: the kind it reads, what it asks, and the message it hands to Ask Slatebox. */
function typed(said) { const read = readMake(said), row = makeOf(read.kinds[0]); return { kind: row?.id ?? null, asks: row ? toAsk(row, read)?.question ?? null : null, goes: row ? makeMessage(row, said) : said } }
const KINDS = ['presentation', 'infographic', 'course']

test('asked for and nothing more: asked once what it is about, in their language', () => {
  for (const said of ['presentation', 'presentation please', 'make a presentation', 'can you make me a presentation?', 'I would like to have a presentation', "let's make a presentation", 'help me make a presentation', 'start a new presentation', 'pitch deck', 'my presentation', 'a short presentation', 'powerpoint', 'PowerPoint please', 'make me a powerpoint', 'infographic', 'new infographic', 'make a talk',
    'presentation for investors', 'make a presentation for my class', 'a short presentation for kids', 'infographic for customers']) assert.match(typed(said).asks ?? '', /^What is it about/, said)
  for (const said of ['course', 'make a short course', 'I need a short course', 'course for beginners']) assert.match(typed(said).asks ?? '', /^What should people learn/, said)
  for (const [question, all] of Object.entries({ 'Worum geht es?': ['Präsentation', 'kurze Präsentation', 'ich möchte eine Präsentation', 'Präsentation erstellen', 'Infografik erstellen', 'Präsentation für Kunden'], '¿De qué trata?': ['presentación', 'quiero hacer una presentación', 'crear infografía'], 'Sobre o que é?': ['preciso fazer uma apresentação', 'criar apresentação'], 'De quoi s’agit-il ?': ['je dois faire une présentation', 'créer une présentation'], 'Di che cosa parla?': ['devo fare una presentazione', 'creare una presentazione'] })) for (const said of all) assert.equal(typed(said).asks, question, said)
})

const ABOUT = ['AI','sales','AI for beginners','our company','our team','product design','our product','our customers','work','kids','Friday','business','the team','school','minimalism','beauty','Monday','time','our startup','customer service','mi trabajo','video','help','design','UN','US','short and long','weekly work','100','2026','the weekend','my school','our new product','tomorrow','dark and light','company']
test('what stands behind about is the topic, whatever its words are: never asked for, never shortened', () => {
  for (const topic of ABOUT) for (const kind of KINDS) for (const said of [`${kind} about ${topic}`, `make a ${kind} about ${topic}`, `${kind}: ${topic}`, `can you make me a ${kind} about ${topic}?`]) {
    const { asks, goes } = typed(said)
    assert.equal(asks, null, said); assert.ok(goes.includes(topic), `${said}: ${goes}`)
    if (kind === 'presentation') assert.ok(makeRequest(goes, { empty: true })?.brief.includes(topic), `${said}: ${goes}`)
    if (kind === 'infographic') assert.ok(infographicAsk(goes), `${said}: ${goes}`)
  }
  for (const said of ['Kurs über Arbeit','Präsentation über unser Team','Präsentation über unsere Firma','Präsentation über KI','presentación sobre mi empresa','presentación sobre el trabajo','présentation sur mon entreprise','présentation sur le travail','apresentação sobre minha empresa','presentazione sulla mia azienda','curso sobre ventas','presentation on AI','slides on sales','presentation: AI','presentation on our product','pitch deck for our startup','presentation for work']) assert.equal(typed(said).asks, null, said)
  for (const said of ['presentation about this', 'infographic about it', 'I need a presentation on the calendar', 'Präsentation über dieses']) assert.deepEqual([typed(said).asks, typed(said).goes], [null, said])
})

const FIRST = ['AI','AI ethics','AI in healthcare','US history','US election','UN climate','UN','hello kitty','hey jude','made in Italy','made in China','produce safety','put options','IT security','US economy','we the people','need for speed','get fit','give blood','do it yourself','La Liga','La La Land','Mi casa','Des Moines','Los Angeles','Las Vegas','Ares','The Who','The Beatles','A Christmas Carol','Hoy','Mach 10','design thinking','building safety','start menu','first aid','second world war','work life balance','business english','photo','product launch','product management','Dark','seed bank','customer service','board game','team work','remote work','real estate','Black Friday','Friday','summer school','high school','free will','crash','big data','clean energy','clean water','clean code','Big Bang','small talk','Super Bowl','creative thinking','complete protein','interactive','long jump','free trade','best practices','modern art','fun facts','baby shower','hedge fund','video editing']
test('a topic in front of the name reaches the agent whole, in the words it was typed in', () => {
  for (const topic of [...FIRST, 'global warming', 'climate change', 'World War 2', 'volcano', 'investor', 'funny', '5 minute volcano', 'Klimawandel']) for (const kind of KINDS) for (const said of [`${topic} ${kind}`, `make a ${topic} ${kind}`, `can you make me a ${topic} ${kind}?`]) {
    const { asks, goes } = typed(said)
    assert.equal(asks, null, said); assert.ok(goes.includes(said), `${said}: ${goes}`)
  }
  for (const said of ['Klimawandel Infografik', 'Vulkan-Präsentation', 'Moderne Präsentation', 'bees powerpoint']) assert.deepEqual([typed(said).asks, typed(said).goes], [null, said])
})

// What people type when they ask about one, or want something done with one: none of it is what it is about.
const NOT_ABOUT = {
  question: ['how do I make a presentation','how to make a presentation','how can I create a presentation','how do you make a slide deck','how do I start a presentation','how do I record a presentation','how do I add music to a presentation','how do I present a presentation','what is a pitch deck','how long should a presentation be','can you help me with a presentation','help me with my presentation','help with presentation','wie mache ich eine Präsentation','wie erstelle ich eine Präsentation','cómo hago una presentación','cómo hacer una presentación','comment faire une présentation','comment créer une présentation','como fazer uma apresentação','como criar uma apresentação','come fare una presentazione','come creo una presentazione','how do I make an infographic','how to make an infographic','cómo hacer una infografía'],
  wish: ['can I have a presentation','can I get a presentation','could I have a presentation','may I have a presentation','can we do a presentation','let us make a presentation',"let's make a presentation",'I have to make a presentation','I have to give a presentation','I need to make a presentation','I want to make a presentation','I would like to make a presentation','help me make a presentation','start a presentation','start a new presentation','I have a presentation tomorrow','I need a presentation for tomorrow','ich möchte eine Präsentation','ich muss eine Präsentation machen','quiero hacer una presentación','necesito hacer una presentación','je dois faire une présentation','preciso fazer uma apresentação','devo fare una presentazione','Präsentation erstellen','hacer una presentación','crear presentación','créer une présentation','criar apresentação','creare una presentazione','Infografik erstellen','crear infografía'],
  order: ['Präsentation löschen','Präsentation öffnen','Präsentation teilen','Präsentation exportieren','meine Präsentation öffnen','eliminar presentación','abrir mi presentación','descargar presentación','télécharger la présentation','baixar apresentação','scarica la presentazione'],
  style: ['presentación corta','presentación empresarial','presentación divertida','apresentação curta','présentation courte','presentazione breve','infografía vertical','infographie simple','presentación profesional','apresentação profissional','présentation professionnelle','presentazione professionale','professionelle Präsentation','moderne Präsentation'],
  more: ['rehearse a presentation', 'my boss wants a presentation', 'I was asked to make a presentation', 'practice my presentation', 'persuasive presentation', 'presentation maker', 'investor pitch deck', 'upload a powerpoint', 'do you work with powerpoint', 'export to powerpoint', 'open my presentation', 'five slide presentation', 'product pitch deck', 'how to make bread infographic', 'présentation entreprise', 'educational infographic', 'Moderne Präsentation', 'Infografik teilen', 'presentación elegante', 'design thinking presentation', 'presentation for tomorrow', 'could you give me a presentation', 'can I import a powerpoint', 'kann ich PowerPoint importieren'],
}
test('a sentence that asks about one, or does something with one, goes out as it was typed', () => {
  for (const [group, all] of Object.entries(NOT_ABOUT)) for (const said of all) {
    const { asks, goes } = typed(said)
    if (!asks) assert.equal(goes, said, `${group}: ${said}`)
    if (group === 'question' || group === 'order') assert.equal(asks, null, `${group}: ${said}`)
  }
})

test('words that speak of one there is go out as they were typed, in six languages', () => {
  for (const said of ['my presentation about bees is too long', 'our presentation: please fix it', 'presentation: please fix it', 'presentation: how do I share it', 'presentation: can you fix it', 'my deck about sales was deleted', 'my presentation over there', 'the presentation about bees is too long', 'this presentation about bees is too long', 'our infographic about sales is wrong', 'my course about bees needs a quiz', 'my powerpoint about bees is too long', 'start a talk about pricing with the team',
    'meine Präsentation über Bienen ist zu lang', 'unsere Präsentation: bitte kürzen', 'die Präsentation über Bienen ist zu lang', 'diese Infografik über Bienen ist falsch', 'mi presentación sobre abejas es muy larga', 'nuestra infografía sobre ventas está mal', 'esta presentación sobre abejas es larga', 'minha apresentação sobre abelhas é longa', 'a apresentação sobre abelhas é longa', 'ma présentation sur les abeilles est trop longue', 'cette infographie sur les abeilles est fausse', 'la mia presentazione sulle api è troppo lunga', 'questa infografica sulle api è sbagliata']) assert.deepEqual([typed(said).asks, typed(said).goes], [null, said])
  for (const said of ['my presentation', 'our pitch deck', 'create my presentation', 'start a presentation']) assert.ok(typed(said).asks, said)
})

test('PowerPoint is a presentation where a sure sentence asks for one, in six languages', () => {
  for (const [said, brief, to] of [['powerpoint about bees', 'bees'], ['create a powerpoint about bees', 'bees'], ['ppt on bees', 'bees'], ['Power Point presentation about bees', 'bees'], ['can you make me a PowerPoint about AI?', 'AI'], ['PowerPoint über Bienen', 'Bienen', 'German'], ['powerpoint sobre abejas', 'abejas', 'Spanish'], ['faça um powerpoint sobre abelhas', 'abelhas', 'Portuguese'], ['PowerPoint sur les abeilles', 'les abeilles', 'French'], ['powerpoint sulle api', 'api', 'Italian']]) {
    const { kind, asks, goes } = typed(said), made = makeRequest(goes, { empty: true })
    assert.deepEqual([kind, asks, made?.brief], ['presentation', null, brief], said)
    if (to) assert.match(made.draw, new RegExp(`in ${to}\\.$`), said)
  }
  for (const said of ['open my powerpoint', 'export this to powerpoint', 'import my PowerPoint file', 'the powerpoint from Monday', 'delete the powerpoint', 'convert to pptx', 'PowerPoint or Keynote?', 'PowerPoint importieren']) assert.equal(spelledOut(said), said)
})

test('whom it is for stays with what it is about, once that is said', () => {
  const ask = firstAsk('presentation for investors', { on: true })
  assert.equal(paneNext(ask, 'volcanoes').send, 'Make a presentation about volcanoes, for investors')
  assert.equal(paneNext(firstAsk('Präsentation', { on: true }), 'Vulkane').send, 'Präsentation über Vulkane')
})

test('a poster or a flyer by its topic first is that design, with no question', () => {
  for (const [said, id] of [['global warming poster', 'poster'], ['bake sale flyer', 'flyer'], ['yoga class poster', 'poster'], ['dog walking flyer', 'flyer'], ['spring fair poster', 'poster']]) {
    const { kind, asks, goes } = typed(said)
    assert.deepEqual([kind, asks, (plainDesign(goes) ?? startAsk(goes))?.id], [id, null, id], said); assert.ok(goes.includes(said))
  }
})

test('the sentences are read in one pass, however long', () => {
  const at = performance.now()
  for (const fill of ['powerpoint ', 'a ', ' ', 'make ', 'please ', 'new ', 'presentation ', 'presentation:', '.']) { const long = fill.repeat(12_000).slice(0, 24_000); for (const words of [long, `${long}x`, `presentation${long}x`]) { spelledOut(words); for (const kind of KINDS) sureWish(words, kind) } }
  assert.ok(performance.now() - at < 1500)
})

test('"on" or "over" before a day or a desk says when or where, and is no topic: the sentence goes as it was typed', () => {
  for (const said of ['presentation on Monday', 'I need a presentation on Monday', 'give a talk on Monday', 'can I have a presentation on Tuesday?', 'presentation on Tuesday at 3pm', 'make a presentation over the weekend', 'I need slides on my desk by Monday', 'presentation on June 5', 'I need a presentation on the 5th', 'infographic on Friday']) assert.deepEqual([typed(said).asks, typed(said).goes], [null, said])
  for (const topic of ['Black Friday', 'Monday blues', 'May flowers', 'the sun', 'time management', 'march madness', 'the years of war']) { const said = `make me a presentation on ${topic}`; assert.equal(typed(said).asks, null, said); assert.ok(makeRequest(typed(said).goes, { empty: true })?.brief.includes(topic), `${said}: ${typed(said).goes}`) }
  for (const topic of ['Friday', 'Monday']) assert.equal(sureWish(`presentation about ${topic}`, 'presentation').topic, topic)
})
