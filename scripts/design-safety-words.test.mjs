// What somebody writes about allergies and safety (server/design/safety.mjs): it stands on the page or the reply names it, also where it comes
// in one sentence with a wish about the look, whatever the agent says it was. A claim they wrote never costs a headline: the reply names a doubtful one, and only what nobody wrote is refused. The agent is a
// stand-in that leaves it out. No network.
import './fixtures/studio-on.mjs'
import '../web/app/imports/api/common/design/fonts/offer-here.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { loadContent } from 'slateboxjs/design'
import { INSIDE_A_CLAIM, NEVER_WRITTEN, PERHAPS_THEIR_OWN, TRUE_OF_IT } from './fixtures/design-claims.mjs'
import { checkAnswer } from './fixtures/design-ready/check.mjs'
import { designOf } from '../web/app/imports/api/common/design/request.mjs'
import { designConfig } from '../web/app/server/design/config.mjs'
import { pictureOf, pixelsOf } from '../web/app/server/design/picture.mjs'
import { pageOf, putOn } from '../web/app/server/design/ready/gallery.mjs'
import { makeReady, pastedIn, servedAgain, servedBy } from '../web/app/server/design/ready/make.mjs'
import { servedWith } from '../web/app/server/design/ready/gathered.mjs'
import { besideClaims, safetyDoubt, safetyLeftOut, safetyMadeUp } from '../web/app/server/design/safety.mjs'
import { checkWords } from '../web/app/server/design/words.mjs'
import { designContext, designSafety } from '../web/app/server/exec/design-draft.mjs'
import { applyPlanToJSON } from 'slateboxjs/operations'

await loadContent()
const NOW = new Date('2026-12-30T18:00:00Z'), ASK = 'Flyer for our bake sale on Saturday, June 5 at 10 am at Town Hall. '
const SALE = { title: 'Bake sale', line: '', day: 'Saturday, June 5', time: '10 am', place: 'Town Hall', address: '', price: '', what: [], notes: [], act: '', reach: '', host: '' }
const deps = (answer, shown) => ({
  ask: async (step, { function_call: { name }, ...request }) => ({ toolCall: { name, arguments: JSON.stringify(name === 'design_check' ? checkAnswer(request) : name === 'design_mend' ? { parts: [] } : answer) }, usage: { inputTokens: 3000, outputTokens: 900 } }),
  picture: pictureOf, pixels: pixelsOf, publish: async (page) => { shown.push(page) },
})
/** A flyer made from this request by an agent that writes these words, and calls these remarks (undefined: it says nothing of remarks). */
async function made(message, { words = {}, onlyToUs, ruled = false } = {}) {
  const both = servedWith(designContext(designOf('flyer'), message, { nodes: [] }, NOW, []), servedBy, NOW), design = pastedIn(both.design, both.served), shown = []
  const answer = { occasion: 'day', words: { ...SALE, ...words }, thing: '', lang: 'en', choices: [], ...(onlyToUs && { onlyToUs }) }
  const out = await makeReady(deps(answer, shown), { design, config: designConfig(), routes: { idea: ruled ? null : { price: { inPerMillion: 0.07, outPerMillion: 0.35 } } }, served: both.served, now: NOW, count: 1 })
  assert.equal(out.state, 'made', message)
  return { on: shown[0].words.filter(({ sample }) => !sample).map(({ text }) => text.replace(/\s+/g, ' ')).join(' ~ '), left: shown[0].left ?? [], say: shown[0].say ?? '' }
}

const BESIDE_A_WISH = [
  ['The letters should be big, no nuts in anything', /no nuts in anything/], ['Dark background, gluten free options', /gluten free/], ['something moody, contains nuts', /contains nuts/], ['make it colorful, everything is vegan', /everything is vegan/], ['keep it simple but halal', /halal/],
  ['make it fun and not for children', /not for children/], ['Big letters please, in an emergency call 911', /emergency call 911/], ['big letters and it contains eggs', /contains eggs/], ['Letras grandes, sin nueces', /sin nueces/], ['Letras grandes, sem glúten', /sem glúten/], ['Grosses lettres, contient des œufs', /contient des œufs/], ['Große Schrift bitte, enthält Nüsse', /enthält Nüsse/],
]

test('a word about allergies or safety in one sentence with a wish about the look is named when the page lacks it', async () => {
  for (const [line, fact] of BESIDE_A_WISH) for (const onlyToUs of [undefined, [], [line]]) {
    const page = await made(ASK + line, { onlyToUs })
    // (a number of theirs is put on the page by code as well: guard.mjs)
    assert.equal([page.on, ...page.left].filter((one) => new RegExp(fact, 'i').test(one)).length, 1, `named once: ${line}: ${JSON.stringify(page)}`)
    if (!/911/.test(line)) assert.match(page.left.join(' ~ '), fact)
  }
})

test('on the page in these or in other words it is not named, and the other way round it is', async () => {
  for (const [line, text] of [['The letters should be big, no nuts in anything', 'No nuts in anything'], ['Big letters, contains eggs and milk', 'Contains milk and eggs'], ['Big letters, gluten free', 'Gluten free']]) {
    const page = await made(ASK + line, { words: { what: [{ text }] }, onlyToUs: [] })
    assert.match(page.on, new RegExp(text, 'i'))
    assert.doesNotMatch(page.left.join(' ~ '), /nuts|eggs|gluten/i, line)
  }
  for (const [said, on, lost] of [
    ['no nuts', 'Nut-free', false], ['no nuts', 'Sin nueces', false], ['gluten free', 'Glutenfrei', false], ['adults only', '18+', false], ['kids under 6 eat free', 'Free for kids 6 and under', false], ['kids under five eat free', 'Kids under 5 free', false], ['peanut allergy in class', 'Please: no peanuts', false], ['brownies with walnuts', 'Walnut brownies', false],
    ['contains nuts', 'Contains\nnuts', false], ['gluten free', 'Gluten\nfree', false], ['no milk', 'No nuts\nMilk', true], ['Nussallergie', 'Bitte keine Nüsse', false], ['glutenhaltig', 'Enthält Gluten', false], ['non-dairy', 'Contains milk', true],
    ['no nuts', 'Contains nuts', true], ['contains nuts', 'Nut-free', true], ['may contain nuts', 'Contains nuts', true], ['no peanuts', 'No nuts', true], ['ages 18 and up', '18 Mill Road', true],
  ]) assert.equal(safetyLeftOut([on], said).length > 0, lost, `${said} / ${on}`)
})

test('it is read in five languages, in the words people use, and what is only on sale is none', () => {
  for (const [said, named = said] of [
    ['free from dairy and soy'], ['No milk, eggs or nuts'], ['nuts: none'], ['nuts are not allowed'], ['shellfish allergy'], ['contains milk but no nuts'], ['no nuts except almonds'], ['kosher kitchen'], ['keep out of reach of children'], ['kids under five eat free'], ['no contiene gluten'], ['frutos secos prohibidos'], ['mayores de 18 años'], ['menores de 12 con un adulto'], ['alergia a los mariscos'], ['ages three and up'],
    ['não contém glúten'], ['pode conter amendoim'], ['maiores de 16'], ['não recomendado para crianças'], ['ne contient pas de lait'], ['peut contenir des noix'], ['sans gluten'], ['à partir de 12 ans'], ['déconseillé aux enfants'], ['nussfrei und laktosefrei'], ['kann Spuren von Nüssen enthalten'], ['nicht für Kinder'], ['ab 16 Jahren'], ['Notruf 112'], ['Nussallergie'], ['glutenhaltig'], ['eihaltig'], ['non-dairy'],
  ]) assert.deepEqual(safetyLeftOut(['Bake sale'], said), [named], said)
  for (const said of ['Fresh eggs $3, milk $2', 'Egg hunt at 10', 'a dairy farm tour', 'no refunds, eggs $3', 'Milk Street Cafe', 'over 50 vendors', 'ready in under 20 minutes', 'Suite 911, 40 Main Street', 'we go nuts for pizza', 'over 10 years in business', 'over two hundred guests', 'color 60+', 'one and only', 'ages 5-12', 'a poster with a picture of an egg']) assert.deepEqual(safetyLeftOut(['Bake sale'], said), [], said)
})

test('a claim they wrote stands, one that may be of themselves alone is named, and one nobody wrote is refused', () => {
  for (const [on, said] of TRUE_OF_IT) assert.deepEqual([safetyMadeUp(on, said), safetyDoubt([on], said)], [null, ''], `${on} / ${said}`)
  for (const [on, said] of PERHAPS_THEIR_OWN) {
    assert.equal(safetyMadeUp(on, said), null, `${on} / ${said}`)
    assert.match(safetyDoubt([on], said), /^The page says “.+”: please check that it is true of everything you sell\.$/, `${on} / ${said}`)
  }
  for (const [on, said] of NEVER_WRITTEN) assert.ok(safetyMadeUp(on, said), `${on} / ${said}`)
  for (const [on, said, words] of INSIDE_A_CLAIM) assert.equal(words ? words.split(' ').every((word) => besideClaims(on, said).split(' ').includes(word)) : besideClaims(on, said) === '', true, `${on} / ${said}: ${besideClaims(on, said)}`)
  // their own sentence is no claim of the goods
  assert.deepEqual([safetyMadeUp('No nuts please in my own copy', 'no nuts please in my own copy'), safetyDoubt(['No nuts please in my own copy'], 'no nuts please in my own copy')], [null, ''])
  assert.ok(safetyMadeUp('I am vegan', 'a flyer for our bake sale'))
  // in their language, each claim once
  assert.equal(safetyDoubt(['Nussfrei', 'Nussfrei', 'Vegan'], 'eins für mich ohne Nüsse, ich bin vegan', 'de'), 'Auf der Seite steht “Nussfrei”, “Vegan”: Bitte prüfe, ob das für alles gilt, was du verkaufst.')
  for (const lang of ['es', 'pt', 'fr']) assert.match(safetyDoubt(['Vegan'], 'vegan for me', lang), /“Vegan”/)
})

test('no headline is lost over a claim they wrote: it stands in a whole run, and only the doubtful one is named', async () => {
  const flat = { day: '', time: '', place: '' }, NAMED = /please check|Bitte prüfe|confira|vérifiez|comprueba/
  for (const [request, title, named] of [
    ['Mach für mich einen Flyer für mein veganes Café Sol, Eröffnung am Samstag, 5. Juni um 10 Uhr', 'Veganes Café Sol', false], ['Cria um convite para mim da nossa feira vegana, sábado, 5 de junho às 10h', 'Feira vegana', false],
    ['Fais une affiche pour moi pour notre pique-nique végane, samedi 5 juin à 10 h', 'Pique-nique végane', false], ['I am a vegan chef, make a flyer for my supper club on Saturday, June 5 at 10 am', 'Vegan supper club', false], ['Soy cocinera vegana, haz un cartel de mi taller el sábado 5 de junio a las 10', 'Taller de cocina vegana', false],
    ["I'm selling vegan cakes on Saturday, June 5 at 10 am, make a flyer", 'Vegan cakes', false], ['I am allergic to nuts so my bakery is nut free, flyer for the opening on Saturday, June 5 at 10 am', 'Nut-free bakery', false], ['Flyer for me for our halal food truck, Saturday, June 5 at 10 am', 'Halal food truck', false],
    [`${ASK}No nuts please in my own copy`, 'Nut-free bake sale', true], [`${ASK}One for me without nuts`, 'Nut-free bake sale', true], [`I am vegan. ${ASK}`, 'Vegan bake sale', true], [`${ASK}I'm allergic to nuts`, 'Nut-free bake sale', true],
  ]) {
    const { on, say } = await made(request, { words: { title, ...(request.includes(ASK) ? {} : flat) } })
    assert.ok(on.split(' ~ ').includes(title), `${request}: ${on}`)
    assert.equal(NAMED.test(say), named, `${request}: ${say}`)
  }
  // what nobody wrote is on no page, as before, and neither is the opposite of what they wrote or a number inside a claim of theirs
  assert.doesNotMatch((await made(`${ASK}Warning for nut allergies: made with nuts`, { words: { title: 'Nut-free bake sale' } })).on, /nut-free/i)
  assert.doesNotMatch((await made(`${ASK}Our cakes contain milk`, { words: { what: [{ text: 'Contains 40 percent real milk' }] } })).on, /40|percent/)
  assert.doesNotMatch((await made(`${ASK}Contains nuts`, { words: { title: 'Nut-free bake sale', what: [{ text: 'Vegan cakes' }] } })).on, /free|vegan/i)
})

test('every way a design is made says it: by rule, opened from the gallery, changed, drawn by the agent and written in steps', async () => {
  const line = 'The letters should be big, no nuts in anything', either = (on, left) => assert.match(`${on} ~ ${left.join(' ~ ')}`, /no nuts in anything/i)
  const ruled = await made(ASK + line, { ruled: true })
  either(ruled.on, ruled.left)
  const sale = await pageOf({ template: 'event/sale-window', words: ASK + line, kind: 'flyer', now: NOW })
  either(sale.notes.map(({ text }) => text).join(' '), sale.left)
  for (const [words, fact] of [['big letters, no egg', 'no egg'], ['Letras grandes, sem ovo', 'sem ovo'], ['Dark background, no nuts in anything', 'no nuts in anything']]) assert.deepEqual((await pageOf({ template: 'cover/lines', words: `Bake sale on Saturday, June 5 at 10 am at Town Hall. ${words}`, kind: 'cover', now: NOW })).left, [fact])
  // a change of a page that stands: what they say now is named, and what they want gone is not
  const nodes = putOn(sale, { x: 0, y: 0, id: 'page' }).plans.reduce((slate, plan) => applyPlanToJSON(slate, structuredClone(plan)).slate, { options: {}, nodes: [] }).nodes, record = putOn(sale, { x: 0, y: 0, id: 'page' }).record
  for (const [now, fact] of [['Call it Cake sale, contains eggs', 'contains eggs'], ["Call it Cake sale, remove 'contains eggs'", null]]) {
    const design = { ...designContext(designOf('design'), now, { nodes }, NOW, [{ message: ASK }]), page: record.page, again: { record, pageId: 'page', parts: [{ part: 'title', text: 'Cake sale' }], nodes } }, shown = []
    await makeReady(deps(null, shown), { design, config: designConfig(), routes: { idea: { none: true } }, served: servedAgain(record), now: NOW, count: 1 })
    assert.equal(shown.length, 1, now)
    assert.equal((shown[0].left ?? []).some((one) => /contains eggs/.test(one)), Boolean(fact), `${now}: ${JSON.stringify(shown[0].left)}`)
  }
  const design = designContext(designOf('flyer'), ASK + line, null, NOW), note = (id, text) => ({ options: { id, text, x: 0, y: 0, width: 100, height: 40 } })
  assert.equal(designSafety([note('a', 'Bake sale')], design), 'Allergies and safety: “no nuts in anything” not on it.')
  assert.equal(designSafety([note('a', 'Flohmarkt')], designContext(designOf('flyer'), 'Flyer für den Kuchenbasar, große Schrift, enthält Nüsse', null, NOW), 'de'), 'Allergien und Sicherheit: es fehlt “enthält Nüsse”.')
  assert.equal(designSafety([note('a', 'Bake sale'), note('b', 'No nuts in anything')], design), null)
  assert.match(designSafety([note('a', 'Bake sale'), note('b', 'Vegan cakes'), note('c', 'No nuts in anything')], design), /it says “Vegan cakes”, which you did not say/)
  // the doubtful claim is named on each of them too, and an old one is not said again at every change
  const perhaps = await pageOf({ template: 'event/sale-window', words: `${ASK}I am celiac, gluten free`, kind: 'flyer', now: NOW })
  assert.ok(perhaps.notes.some(({ text }) => text === 'Gluten free'))
  assert.match(perhaps.say, /“Gluten free”: please check/)
  const mine = `${ASK}One for me without nuts`, asks = /“Nut-free”: please check/, own = designContext(designOf('flyer'), mine, null, NOW)
  assert.match(designSafety([note('a', 'Bake sale'), note('b', 'Nut-free')], own), asks)
  const written = checkWords([{ n: 1, text: 'Bake sale', by: 'them', level: 'headline' }, { n: 2, text: 'Nut-free', by: 'them', level: 'small' }, { n: 3, text: 'Saturday, June 5, 10 am, Town Hall', by: 'them', level: 'small' }], own)
  assert.deepEqual(written.wrong, [])
  assert.match(written.say, asks)
  // (what stood there before is not asked about again)
  const stands = putOn(perhaps, { x: 0, y: 0, id: 'page' }), standing = stands.plans.reduce((slate, plan) => applyPlanToJSON(slate, structuredClone(plan)).slate, { options: {}, nodes: [] }).nodes, later = []
  await makeReady(deps(null, later), { design: { ...designContext(designOf('design'), 'Call it Cake sale', { nodes: standing }, NOW, [{ message: `${ASK}I am celiac, gluten free` }]), page: stands.record.page, again: { record: stands.record, pageId: 'page', parts: [{ part: 'title', text: 'Cake sale' }], nodes: standing } }, config: designConfig(), routes: { idea: { none: true } }, served: servedAgain(stands.record), now: NOW, count: 1 })
  assert.equal(later.length, 1)
  assert.ok(later[0].words.some(({ text }) => text === 'Gluten free'))
  assert.doesNotMatch(later[0].say, /please check/)
  for (const [part, words, named] of [[{ part: 'title', text: 'Nut-free cake sale' }, 'Call it Nut-free cake sale, for me without nuts', false], [{ part: 'title', text: 'Vegan bake sale' }, 'Change the title to say what suits me: I am vegan', true], [{ part: 'title', text: 'Cake sale' }, 'Call it Cake sale', false]]) {
    const shown = [], change = { ...designContext(designOf('design'), words, { nodes }, NOW, [{ message: ASK }]), page: record.page, again: { record, pageId: 'page', parts: [part], nodes } }
    await makeReady(deps(null, shown), { design: change, config: designConfig(), routes: { idea: { none: true } }, served: servedAgain(record), now: NOW, count: 1 })
    assert.equal(shown.length, 1, words)
    assert.equal(/please check/.test(shown[0].say), named, `${words}: ${shown[0].say}`)
  }
  const steps = checkWords([{ n: 1, text: 'Bake sale', by: 'them', level: 'headline' }, { n: 2, text: 'Saturday, June 5, 10 am', by: 'them', level: 'small' }], design)
  assert.match(steps.left.join(' ~ '), /no nuts in anything/)
})
