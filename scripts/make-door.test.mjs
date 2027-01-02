// "What should we make?" as it is wired: the page a visit opens on, the served first screen, what Ask Slatebox asks and sends,
// and the slate a picked design becomes. With designs off, all of it is as it was (first-slate*.test.mjs hold that).
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { catalogEntry } from 'slateboxjs/catalog'
import { DOOR, MAKE, firstMakes, makeLink, makeOf } from '../web/app/imports/api/common/make/list.mjs'
import { readMake, toAsk } from '../web/app/imports/api/common/make/read.mjs'
import { bareMessage } from '../web/app/imports/api/common/make/message.mjs'
import { BOARD_ENTRY, firstAsk, paneGoal, paneMessage, paneNext } from '../web/app/imports/api/common/make/pane.mjs'
import { startersFit, toldOf } from '../web/app/imports/api/common/make/starters.mjs'
import { WELLS } from '../web/app/imports/api/common/make/wells.mjs'
import { DESIGN_LABELS, designNamed } from '../web/app/imports/api/common/design/request.mjs'
import { creationRoute } from '../web/app/imports/api/common/first-slate-route.mjs'
import { newShellHtml } from '../web/app/server/first-load/new-shell.mjs'
import { designSlateContent } from '../web/app/server/first-slate-design.mjs'
import { readPages } from '../web/app/imports/api/common/design/pages.mjs'

const now = new Date(2026, 11, 22)
const row = (id) => MAKE.find((one) => one.id === id)

test('every kind of visit without somewhere else to be opens on the question', () => {
  for (const visit of [{ search: '' }, { search: '', member: true }, { search: '', member: true, tiles: 4 }, { search: '?make=flyer' }, { search: '?group=boards' }]) assert.equal(creationRoute({ ...visit, door: true }), 'first', JSON.stringify(visit))
  assert.notEqual(creationRoute({ search: '?projectId=abc', member: true, door: true }), 'first', 'a project\'s own New stays as it is')
  for (const visit of [{ search: '?empty=1' }, { search: '', member: true }]) assert.equal(creationRoute({ ...visit, door: false }), creationRoute(visit))
})

test('the first screen the server sends is the list\'s own: words, order and colors', () => {
  const html = newShellHtml({ door: true })
  assert.ok(html.includes(`>${DOOR.question}</h1>`))
  const drawn = [...html.matchAll(/data-new-make="([^"]+)"/g)].map(([, id]) => id)
  assert.ok(drawn.length >= 8)
  assert.deepEqual(drawn, firstMakes({ on: { designs: true, infographics: drawn.includes('infographic') }, count: drawn.length }).map(({ id }) => id))
  for (const id of drawn) assert.ok(html.includes(`background:${WELLS[id]}`), id)
  assert.equal(newShellHtml({ door: false }).includes(DOOR.question), false)
  assert.ok(MAKE.every(({ id }) => !new RegExp(`data-new-make="${id}"`).test(newShellHtml({ door: false }))))
  for (const [, href, id] of html.matchAll(/href="([^"]+)" data-new-make="([^"]+)"/g)) if (row(id).opens !== 'job') assert.equal(makeLink(new URL(href, 'https://x.test').search, { designs: true, infographics: true })?.id, id)
})

test('a board picked in the pane is one the library has', () => {
  for (const [id, entry] of Object.entries(BOARD_ENTRY)) { assert.ok(row(id), id); assert.ok(catalogEntry(entry), entry) }
  for (const one of MAKE.filter(({ opens }) => opens === 'job' || opens === 'entry')) assert.ok(BOARD_ENTRY[one.id], one.id)
})

test('one question at most, then the words go out and are read as that design', () => {
  for (const one of MAKE.filter(({ opens }) => opens === 'design')) {
    const goal = paneGoal(one)
    assert.ok(goal.question && goal.placeholder, one.id)
    const next = paneNext(goal, 'something nice')
    const words = next.send ?? paneNext(next.ask, 'May 6 at the big hall').send
    assert.equal(typeof words, 'string', `${one.id}: a second question`)
    // by the names designs are asked for: no agent is needed to know it, or the agent has the name in its list
    assert.ok(designNamed(words) || DESIGN_LABELS.some((label) => words.startsWith(`Make a ${label}: `)), `${one.id}: ${words}`)
  }
})

test('a design is made at once, whatever it still lacks; only what a talk, a course or an infographic is about is asked first', () => {
  // (the owner, 2027-01-02: what somebody asks for by its name is always drawn, and what only they know is said beside it)
  for (const words of ['birthday invitation', 'make me a flyer', 'business card', 'thank you card', 'certificate', 'newsletter', 'a newsletter for my church', 'flyer for a yard sale', 'a wedding invitation for Wren and Otis', 'an invitation for Jo and Max on September 31',
    'Einladung zum Geburtstag', 'Speisekarte', 'invitación de cumpleaños', 'convite de aniversário']) {
    const read = readMake(words), row = makeOf(read.kinds[0])
    assert.equal(row?.group, 'designs', words)
    assert.deepEqual([toAsk(row, read), firstAsk(words, { on: true })], [null, null], words)
  }
  assert.equal(firstAsk('A party for Mia', { on: true, tag: 'invitation' }), null, 'nor where the press named it')
  assert.deepEqual(['presentation', 'course', 'infographic'].map((id) => toAsk(makeOf(id), readMake(`make a ${id}`, { tag: id }))?.need), ['who', 'who', 'who'])
  assert.equal(firstAsk('make a presentation', { on: true })?.question, makeOf('presentation').ask)
  assert.equal(firstAsk('make the blue note bigger', { on: true }), null)
  // Enter with the choice pressed and nothing typed: the kind by its name
  assert.deepEqual(['invitation', 'card', 'post'].map((id) => bareMessage(makeOf(id))), ['Make an invitation', 'Make a greeting card', 'Make a social post'])
  const maker = readFileSync(new URL('../web/app/imports/ui/components/make/useMaker.mjs', import.meta.url), 'utf8')
  assert.match(maker, /act\.hand\(\{ make: row\.id, text: words \|\| bareMessage\(row\) \}\)/)
  assert.match(readFileSync(new URL('../web/app/imports/ui/components/make/useMakeTurn.mjs', import.meta.url), 'utf8'), /firstAsk\(words, \{ on: true, tag: make\.asks \? row\?\.id : null \}\)/)
})

test('a picked design is a slate of real pages with the person\'s words, open on the one shown', async () => {
  const text = 'A wedding invitation for Wren and Otis, September 18, in the orchard'
  const [name] = startersFit('invitation', text, now).names
  const content = await designSlateContent({ make: 'invitation', starter: name, text, now })
  const pages = readPages(content.nodes.map((options) => (options.options ? options : { options })))
  assert.ok(pages.some(({ id }) => id === content.options.openOn))
  const words = JSON.stringify(content.nodes)
  assert.match(words, /Wren/); assert.match(words, /Otis/); assert.match(words, /orchard/i)
  assert.equal(content.options.made.make, 'invitation')
  assert.equal(content.options.made.starter, name)
  assert.ok(content.options.made.told)
  await assert.rejects(designSlateContent({ make: 'invitation', starter: 'no-such', text, now }))
  assert.equal(typeof toldOf, 'function')
})

test('a page being shown is a view somebody asked for: no panel fits everything over it', async () => {
  const { showPage } = await import('../web/app/imports/ui/common/showPage.mjs')
  let seen = null
  const engine = { element: { clientWidth: 1096, clientHeight: 756 }, fitToWidth: (region) => { seen = region }, canvas: { viewbox: () => seen } }
  showPage(engine, { x: 10000, y: 10000, width: 480, height: 672 })
  assert.deepEqual(engine.pageView, seen)
  // whole, with room for its bar above it, a small page and a large one
  for (const [w, h] of [[480, 672], [1080, 1350], [1920, 640]]) {
    showPage(engine, { x: 0, y: 0, width: w, height: h })
    const zoom = Math.min(1096 / seen.width, 756 / seen.height)
    assert.ok(seen.x <= 0 && seen.x + seen.width >= w && -seen.y * zoom >= 59.9, JSON.stringify(seen))
  }
  const hook = readFileSync(new URL('../web/app/imports/ui/common/useFitClear.js', import.meta.url), 'utf8')
  // (both later fits go through settle, which asks first)
  assert.match(hook, /const settle = \(\) => \{\n\s*clearTimeout\(later\)\n\s*if \(!still\(\)\) return\n/)
  assert.deepEqual([hook.match(/requestAnimationFrame\(settle\)|\.length\) settle\(\)/g)?.length, hook.match(/fitted = fitClear\(/g)?.length], [2, 2], 'the pressed fit and settle')
  assert.match(hook, /!sameView\(now, v2\.pageView\)/)
})

test('an empty slate opens without a fit where designs are on, so what is picked first stays in view; any other slate as before', () => {
  // Restated (chat that flows, 2026-12-26): a slate that began with someone's words is empty too, so it opens the same way
  const source = readFileSync(new URL('../web/app/imports/api/client/createSlate.js', import.meta.url), 'utf8')
  assert.match(source, /async function phoneBoardCamera\(slate, stored, \{ embed = false, reads = false \} = \{\}\) \{\n(\s*\/\/.*\n)*\s*if \(designHere\(\) && !stored\?\.creative && !stored\?\.nodes\?\.length\) return \(\) => \{\}/)
})

test('an answer that is no answer is not put on the page: no date yet, show me designs, cancel', () => {
  const goal = paneGoal(makeOf('invitation'))
  // (the owner, 2027-01-02: it is made all the same, with samples where the day goes)
  for (const text of ['No date yet', 'not sure yet', 'I don’t know', 'skip', 'later']) {
    assert.deepEqual(paneNext(goal, text), { send: 'Make an invitation' }, text)
    assert.deepEqual(paneNext({ ...goal, first: 'an invitation for Mina' }, text), { send: 'an invitation for Mina' }, text)
  }
  assert.equal(paneNext(goal, 'Wren and Otis').send, 'Make an invitation: Wren and Otis', 'the day is not asked for after it')
  for (const text of ['Show me designs first', 'show me some examples']) assert.deepEqual([paneNext(goal, text).ask.showing, paneNext(goal, text).send], [true, undefined], text)
  // what a talk is about, or a page of any size, cannot be made up: put off, the question ends and never comes round again
  // (who doesn't know is offered three topics once, and the next such answer takes the first: idle-words.test.mjs)
  for (const row of ['presentation', 'course', 'infographic']) { const { ask } = paneNext(paneGoal(makeOf(row)), 'I don’t know'); assert.equal(ask.topics.length, 3, row); assert.ok(paneNext(ask, 'I don’t know').send, row) }
  for (const row of ['presentation', 'course', 'infographic', 'size']) for (const off of ['skip', 'later', ...(row === 'size' ? ['I don’t know'] : [])]) assert.deepEqual(paneNext(paneGoal(makeOf(row)), off), { stop: true }, `${row}, ${off}`)
  assert.equal(toAsk(makeOf('size'), readMake('', { tag: 'size' }))?.question, makeOf('size').ask)
  for (const text of ['cancel', 'never mind', 'forget it']) assert.deepEqual(paneNext(goal, text), { stop: true }, text)
  assert.match(paneNext(goal, 'Cancel culture book club, June 5').send, /Cancel culture book club, June 5$/, 'words that only begin so are an answer')
  // for a talk or a course what they said first is kept
  const course = { ...paneGoal(makeOf('course')), first: 'Volcanoes', asked: true }
  assert.match(paneNext(course, 'for ten year olds').send, /Volcanoes\. for ten year olds/)
})

test('a day, or what is to be done with one there is, is no topic in any of the languages', async () => {
  const { namedTopic } = await import('../web/app/imports/api/common/start-goals.mjs')
  for (const said of ['Präsentation für Montag', 'Präsentation für nächste Woche', 'presentación para el lunes', 'apresentação para segunda-feira', 'présentation pour demain', 'presentazione per lunedì', 'presentation for Friday']) assert.equal(namedTopic(said), null, said)
  for (const said of ['Infografik von gestern löschen', 'Infografik für die Website ist fertig', 'infografía para la web está lista']) assert.equal(namedTopic(said, 'infographic'), null, said)
  assert.equal(namedTopic('Kurs für Anfänger auf Dienstag verschieben', 'course'), null)
  for (const [said, brief, kind] of [['eine Präsentation zum Thema Vulkane', 'Vulkane'], ['Präsentation über den Montag der Woche', 'den Montag der Woche'], ['Präsentation für meine Bäckerei', 'meine Bäckerei'], ['Infografik über Löschen von Bränden', 'Löschen von Bränden', 'infographic'], ['Kurs für Anfänger', 'Anfänger', 'course'], ['Präsentation darüber', null]]) assert.equal(namedTopic(said, kind)?.brief ?? null, brief, said)
})

test('a kind named in German, Spanish, Portuguese, French or Italian is that kind, made in that language, and no question comes in English', async () => {
  const { langOf, spokenTo } = await import('../web/app/imports/api/common/design/lang.mjs')
  const { makeMessage } = await import('../web/app/imports/api/common/make/message.mjs')
  const { doorAsk, startAsk } = await import('../web/app/imports/api/common/design/say.mjs')
  const { infographicAsk, makeRequest } = await import('../web/app/imports/api/common/start-goals.mjs')
  const { matchCourseTopic } = await import('../web/app/imports/api/common/chat-intents/course.mjs')
  const sent = (words) => { const read = readMake(words), row = makeOf(read.kinds[0]); return { row: row?.id ?? null, asks: toAsk(row, read)?.question ?? null, goes: makeMessage(row, words) } }
  // designs (an Italian name and nothing more is a page in Italian: design-ready-bare.test.mjs. With more said the agent writes it: laid out like
  // an English one where only its name is Italian, drawn freely (null) where more of it is)
  for (const [words, id, lang] of [['Einladung zum Geburtstag', 'invitation', 'de'], ['Speisekarte', 'menu', 'de'], ['Visitenkarte', 'business-card', 'de'], ['Urkunde', 'certificate', 'de'], ['Plakat', 'poster', 'de'], ['Flugblatt', 'flyer', 'de'],
    ['invitación de cumpleaños', 'invitation', 'es'], ['menú', 'menu', 'es'], ['tarjeta de visita', 'business-card', 'es'], ['certificado', 'certificate', 'es'], ['folleto', 'flyer', 'es'],
    ['convite de aniversário', 'invitation', 'pt'], ['cardápio', 'menu', 'pt'], ['cartão de visita', 'business-card', 'pt'], ['cartaz da festa', 'poster', 'pt'], ['certificado para minha aluna', 'certificate', 'pt'], ['panfleto para minha padaria', 'flyer', 'pt'],
    ['invitation d\'anniversaire', 'invitation', 'fr'], ['carte de visite', 'business-card', 'fr'], ['affiche pour la fête', 'poster', 'fr'], ['certificat', 'certificate', 'fr'],
    ['invito di compleanno', 'invitation', null], ['locandina', 'poster', 'en'], ['volantino', 'flyer', 'en'], ['biglietto da visita', 'business-card', 'en']]) {
    const { row, asks, goes } = sent(words)
    assert.deepEqual([row, asks, langOf(goes) && spokenTo(goes), (startAsk(goes) ?? doorAsk(goes))?.id], [id, null, lang, id], words)
  }
  for (const words of ['menu', 'business card', 'a la carte menu for our cafe', 'certificate', 'poster']) assert.equal(langOf(words), 'en', words)
  // a talk, an infographic, a course and a drawing
  for (const words of ['Präsentation über Vulkane', 'presentación sobre el agua', 'apresentação sobre o café', 'présentation sur les abeilles', 'presentazione sul caffè']) assert.deepEqual([sent(words).row, sent(words).asks, makeRequest(sent(words).goes, { empty: true })?.kind], ['presentation', null, 'presentation'], words)
  for (const words of ['Infografik über Bienen', 'infografía sobre el café', 'infográfico sobre abelhas', 'infographie sur le climat', 'infografica sul caffè']) assert.deepEqual([sent(words).row, sent(words).asks, infographicAsk(sent(words).goes)], ['infographic', null, true], words)
  for (const [words, topic] of [['Kurs über Erste Hilfe', 'Erste Hilfe'], ['curso sobre fotografía', 'fotografía'], ['corso di cucina', 'cucina']]) assert.deepEqual([sent(words).row, matchCourseTopic(sent(words).goes)?.topic], ['course', topic], words)
  for (const words of ['Organigramm', 'organigrama de nuestra empresa', 'mapa mental', 'organigramme', 'carte mentale', 'mappa mentale', 'Flussdiagramm']) assert.deepEqual([sent(words).row, sent(words).asks, sent(words).goes], ['flow', null, words], words)
  // what a talk is about cannot be a blank: asked, in the language they wrote in
  for (const [words, asks] of [['Präsentation', 'Worum geht es?'], ['presentación', '¿De qué trata?'], ['apresentação', 'Sobre o que é?'], ['présentation', 'De quoi s’agit-il ?'], ['presentazione', 'Di che cosa parla?'], ['make a presentation', makeOf('presentation').ask]]) assert.equal(sent(words).asks, asks, words)
  // and no kind where the word only stands in a sentence
  for (const words of ['Karte der Stadt', 'menu principal', 'the concourse', 'write a prospectus for the fund']) assert.equal(sent(words).row, null, words)
})
