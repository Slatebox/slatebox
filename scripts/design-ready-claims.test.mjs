// What the pages made from templates say: nothing the person never said (server/design/ready/claims.mjs), a fact only under the label
// it answers (box.mjs), and where nothing was named, examples that are plainly examples (complete.mjs). The agent is a stand-in here;
// how well the bound model tells a made-up sentence from a true one is measured apart from this (AI control's test run has a case).
import './fixtures/studio-on.mjs'
import '../web/app/imports/api/common/design/fonts/offer-here.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { loadContent } from 'slateboxjs/design'
import { checkAnswer, isCheck, linesAsked } from './fixtures/design-ready/check.mjs'
import { designContext } from '../web/app/server/exec/design-draft.mjs'
import { designBrief } from '../web/app/imports/api/common/design/request.mjs'
import { designConfig } from '../web/app/server/design/config.mjs'
import { pictureOf, pixelsOf } from '../web/app/server/design/picture.mjs'
import { fillTool } from '../web/app/server/design/ready/ask.mjs'
import { labelOf, sorted, told, wants } from '../web/app/server/design/ready/box.mjs'
import { openLines, readCheck, sentencesOf, withoutLines } from '../web/app/server/design/ready/claims.mjs'
import { complete } from '../web/app/server/design/ready/complete.mjs'
import { readAnswer, textsIn } from '../web/app/server/design/ready/guard.mjs'
import { kindById, readyAsk } from '../web/app/server/design/ready/kinds.mjs'
import { FAMILIES } from '../web/app/server/design/ready/lib/families.mjs'
import { makeReady, servedBy } from '../web/app/server/design/ready/make.mjs'
import { polished } from '../web/app/server/design/ready/polish.mjs'

await loadContent()
const NOW = new Date('2026-12-26T12:00:00Z')
const asked = (words) => designContext(readyAsk(words, { open: true }), words, { nodes: [] }, NOW)
const CHOIR = asked('newsletter for our rowing club, the boathouse roof is fixed and we need two people for the snack stand')

test('a text is read sentence by sentence, and a title or an hour ends none', () => {
  assert.deepEqual(sentencesOf('Mr. Ruiz is here. Come at 9 a.m. on Friday! Will you?'), ['Mr. Ruiz is here.', 'Come at 9 a.m. on Friday!', 'Will you?'])
  assert.deepEqual(sentencesOf('Bring a friend'), ['Bring a friend'])
  assert.deepEqual(sentencesOf(''), [])
})
test('what is theirs is not asked about, every other sentence is', () => {
  const content = { name: 'The Rowing Letter', lead: { title: 'The boathouse roof is fixed', body: 'The boathouse roof is fixed. The new roof keeps every boat dry.' }, stories: [{ title: 'Snack stand', body: 'Thank you to all who climbed up.', thing: 'boat' }], facts: [], dates: [] }
  const lines = openLines(content, 'news', CHOIR)
  assert.deepEqual(lines.map(({ n, part, text }) => [n, part, text]), [[1, 'lead.body', 'The new roof keeps every boat dry.'], [2, 'stories.0.body', 'Thank you to all who climbed up.']])
  assert.deepEqual(openLines({ lead: 'You are invited' }, 'invite', asked('invitation for a dinner')), [])
})
test('a made-up sentence leaves, one nobody judged leaves, and a story with nothing left leaves whole', () => {
  const content = { lead: { title: 'The boathouse roof is fixed', body: 'The boathouse roof is fixed. It no longer drips. Come and see it.' }, stories: [{ title: 'Snack stand', body: 'Thank you to all who climbed up.', thing: 'boat' }], facts: [], dates: [] }
  const lines = openLines(content, 'news', CHOIR), sort = { 'It no longer drips.': 'new', 'Come and see it.': 'anybody' }
  const off = readCheck({ lines: lines.flatMap(({ n, text }) => (sort[text] ? [{ n, says: '', sort: sort[text] }] : [])) }, lines)
  assert.deepEqual(off.map(({ text }) => text), ['It no longer drips.', 'Thank you to all who climbed up.'])
  const left = withoutLines(content, off, 'news')
  assert.equal(left.lead.body, 'The boathouse roof is fixed. Come and see it.')
  assert.deepEqual(left.stories, [])
  for (const rubbish of [null, {}, { lines: 'x' }, { lines: [null, { n: 'one', sort: 'told' }] }]) assert.equal(readCheck(rubbish, lines).length, lines.length, 'no answer lets nothing through')
})
test('the page is made without what was made up, in the agent\'s answer and in its second try', async () => {
  const words = { name: 'The Rowing Letter', from: '', lead: { kicker: '', title: 'The boathouse roof is fixed', body: 'The boathouse roof is fixed. Members spent long evenings up there. Come and see it, and bring a friend.' }, facts: [], stories: [{ title: 'Two people for the snack stand', body: 'We need two people for the snack stand.', thing: 'cup' }], ask: 'We need two people for the snack stand', dates: [], reach: '', reach2: '' }
  const run = async (second) => {
    const shown = [], names = [], result = await makeReady({
      ask: async (_, request) => { names.push(request.function_call.name); const answer = isCheck(request) ? second?.(request) : { occasion: 'news', words, thing: 'boat', lang: 'en', choices: [] }; return answer && { toolCall: { name: request.function_call.name, arguments: JSON.stringify(answer) } } },
      picture: pictureOf, pixels: pixelsOf, publish: async (one) => { shown.push(one) },
    }, { design: CHOIR, anyKind: true, config: designConfig(), routes: { idea: { price: { inPerMillion: 0.07, outPerMillion: 0.35 } } }, served: servedBy(CHOIR, { least: 1 }), count: 1, now: NOW })
    assert.equal(result.state, 'made', JSON.stringify(result.log))
    return { names, said: shown[0].words.map(({ text }) => text).join(' ').replace(/\s+/g, ' ') }
  }
  const one = await run((request) => checkAnswer(request, ({ text }) => (/evenings/.test(text) ? 'new' : 'anybody')))
  assert.equal(one.names.at(-1), 'design_check')
  assert.match(one.said, /roof is fixed/)
  assert.match(one.said, /bring a friend/)
  assert.match(one.said, /two people for the snack stand/)
  assert.doesNotMatch(one.said, /evenings/)
  const none = await run(null)
  assert.match(none.said, /roof is fixed/)
  assert.doesNotMatch(none.said, /evenings|bring a friend/, 'what nobody could check is not on the page')
})

// ---- the box beside the main story -----------------------------------------------------------------------------------------------

test('a fact stands under a label only when it answers it', () => {
  const said = asked('newsletter for our block: the street fair is on June 6, 11 to 4, on Alder Street. The gate is next to the bakery. $2 a ride, bring a chair, grades 1-5 ride first. Helpers write to ana@example.org')
  for (const [value, about, label] of [
    ['June 6, 11 to 4', 'when', 'when'], ['Alder Street', 'where', 'where'], ['The gate is next to the bakery', 'where', null], ['$2 a ride', 'price', 'price'], ['A chair', 'bring', 'bring'], ['Grades 1-5', 'who', 'who'],
    ['Helpers', 'who', null], ['ana@example.org', 'who', 'ask'], ['our block', 'who', null], ['June 6', 'what', 'when'], ['The street fair', 'what', null], ['We need helpers', 'ask', null],
  ]) assert.equal(labelOf(value, about, said), label, `${value} (${about})`)
})
test('what has no sure label is told as a sentence, and what is asked of the reader has its own place', () => {
  const said = asked('newsletter for our office: we are moving to Hart Street on March 3. the freight elevator is out of order. need volunteers to pack')
  const out = sorted({ lead: { title: 'We are moving to Hart Street', body: 'We are moving to Hart Street on March 3.' }, stories: [], facts: [{ about: 'when', value: 'March 3' }, { about: 'where', value: 'the freight elevator is out of order' }, { about: 'who', value: 'need volunteers to pack' }, { about: 'what', value: 'our office' }] }, { design: said })
  assert.deepEqual(out.facts, [{ about: 'when', value: 'March 3' }])
  assert.match(out.lead.body, /The freight elevator is out of order\.$/)
  assert.equal(out.ask, 'We need volunteers to pack.')
  assert.ok(wants('drivers needed') && wants('we are looking for two altos') && !wants('the roof is fixed'))
  assert.equal(told('need two altos'), 'We need two altos.')
})

test('a headline that says where asks for no place', () => {
  const page = (title) => complete({ occasion: 'day', lead: { title, body: 'Bring a coat.' }, stories: [], facts: [{ about: 'when', value: 'March 4' }], dates: [] }, { design: asked('newsletter for the hiking club, march 4'), kind: kindById('newsletter'), family: 'news', lang: 'en', now: NOW }).facts.map(({ about }) => about)
  assert.deepEqual([page('A day at the zoo'), page('Dance to the music'), page('Autumn walk')], [['when'], ['when', 'where'], ['when', 'where']])
})
test('the small line over a headline says something the headline and the name do not', () => {
  const words = 'newsletter for the hiking club, field trip to the mill', design = asked(words), kind = kindById('newsletter')
  const over = (kicker) => polished({ name: 'Hiking Club News', lead: { kicker, title: 'Field trip to the mill', body: 'Come and walk with us.' }, stories: [], facts: [], dates: [] }, 'news', { design, kind }).lead.kicker
  assert.deepEqual(['Field trip', 'Hiking club', 'Lace up'].map(over), [undefined, undefined, 'Lace up'])
})
test('two ends of one stay are no list of dates, and their whole subject is the headline', () => {
  const words = 'newsletter for the hiking club, hut weekend march 5 to 7', design = asked(words), kind = kindById('newsletter')
  const page = complete({ occasion: 'day', lead: { title: 'Hut weekend', body: 'We go to the hut.' }, stories: [], facts: [{ about: 'when', value: 'March 5 to 7' }], dates: [{ day: '5', month: 'Mar', what: 'Hut weekend' }, { day: '7', month: 'Mar', what: 'Hut weekend' }] }, { design, kind, family: 'news', lang: 'en', now: NOW })
  assert.deepEqual(page.dates, [])
  // whose page it is, and what they asked for, are no line over a headline
  const club = 'Rundbrief für unseren Wanderverein, die Hüttentour', tour = asked(club)
  for (const words of [club, 'our hiking club needs a newsletter, the hut tour']) { const { lead } = polished({ name: 'Wir', lead: { title: 'Hiking club Wanderverein', body: 'Come.' }, stories: [], facts: [], dates: [] }, 'news', { design: words === club ? tour : asked(words), kind, lang: 'en' }); assert.doesNotMatch(lead.kicker ?? '', /newsletter|unseren/i) }
  const ask = 'a newsletter for the hiking club', named = readyAsk(ask, { open: true }), said = designContext(named, designBrief([ask, 'the autumn hut weekend'], named), { nodes: [] }, NOW)
  assert.equal(polished({ lead: { kicker: 'Hiking club', title: 'Hut weekend', body: 'Come and walk with us.' }, stories: [], facts: [], dates: [] }, 'news', { design: said, kind }).lead.title, 'Autumn hut weekend')
})
test('what is asked stands once, and "save the date" too', () => {
  const said = asked('newsletter for our choir, the hall is painted, and we need two altos')
  const out = sorted({ lead: { title: 'The hall is painted', body: 'The hall is painted. We need two altos.' }, stories: [], facts: [], ask: 'We need two altos.' }, { design: said })
  assert.deepEqual([out.lead.body, out.ask], ['The hall is painted.', 'We need two altos.'])
  const words = 'save the date for Ines and Karl, may 3 2027', design = asked(words)
  assert.equal(polished({ lead: 'Save the date', title: 'Save the date', who: 'Ines and Karl', day: 'May 3, 2027' }, 'invite', { design, kind: kindById('save-the-date') }).lead, undefined)
})

test('a thing is said once, and the day in the story is the day in the box', () => {
  const said = asked('newsletter for the tenants, the boiler is replaced nov 3, keep the cellar door shut')
  assert.equal(sorted({ lead: { title: 'New boiler', body: 'The boiler is replaced Nov 3. Keep the cellar door shut. Please keep the cellar door shut on Nov 3. Is yours shut?' }, stories: [], facts: [] }, { design: said }).lead.body, 'The boiler is replaced Nov 3. Keep the cellar door shut. Is yours shut?')
  const page = (words, content, lang = 'en') => complete({ facts: [], stories: [], dates: [], ...content }, { design: asked(words), kind: kindById('newsletter'), family: 'news', lang, now: new Date('2026-12-27T18:00:00Z') })
  // nobody comes to a boiler: its day is in the story, and there is no box for it alone
  assert.deepEqual(page('newsletter for the tenants, the boiler is replaced nov 3', { occasion: 'news', lead: { title: 'New boiler', body: 'The boiler is replaced Nov 3.' }, facts: [{ about: 'when', value: 'Nov 3' }] }).facts, [])
  assert.doesNotMatch(page('newsletter for my pilates studio, a new teacher, Ines', { occasion: 'news', lead: { title: 'Ines is our new teacher', body: 'Ines is our new teacher.' } }).from.text, /school|class/i)
  // people come to a picnic: its day is known, and only the place is asked for
  const box = page('rundbrief für den chor, picknick am 5. juni', { occasion: 'day', lead: { title: 'Picknick am 5. Juni', body: 'Kommt ihr mit?' } }, 'de').facts
  assert.deepEqual(box.map(({ about, value }) => [about, value.sample === true ? 'ours' : value]), [['when', '5. Juni'], ['where', 'ours']])
})

// ---- what stands where nothing was said ------------------------------------------------------------------------------------------

const whole = (words, answer, lean = 0) => {
  const design = asked(words), kind = kindById(readyAsk(words, { open: true }).kindId), family = Object.entries(FAMILIES).find(([, { kinds }]) => kinds.includes(kind.id))[0]
  const out = complete(polished(readAnswer(answer, family).content, family, { design, kind }), { design, kind, family, lang: 'en', now: NOW, lean })
  return { out, texts: textsIn(out, family, { samples: true }), samples: textsIn(out, family, { samples: true }).filter(({ sample }) => sample) }
}
test('a newsletter about something nobody comes to has no box, no dates and no stand-in story', () => {
  const { out, samples } = whole('newsletter for our rowing club, the boathouse roof is fixed', { occasion: 'news', words: { lead: { title: 'The boathouse roof is fixed', body: 'The boathouse roof is fixed.' }, stories: [], facts: [], dates: [] } })
  assert.deepEqual([out.facts, out.dates, out.stories, out.reach2], [[], [], [], null])
  // (nobody said which month it is, and we never fill one in from today's calendar)
  assert.deepEqual(samples.map(({ part }) => part), ['from', 'issue', 'reach'])
})
test('one that people come to asks for the day and the place once, and shows no made-up date', () => {
  const { out, samples } = whole('newsletter for our rowing club about the lantern regatta', { occasion: 'day', words: { lead: { title: 'The lantern regatta', body: 'The lantern regatta is coming.' } } })
  assert.deepEqual(out.facts.map(({ about, value }) => [about, value.sample]), [['when', true], ['where', true]])
  assert.deepEqual(out.dates, [])
  assert.ok(!samples.some(({ text }) => /\b00\b/.test(text)))
  const dated = whole('newsletter for our rowing club, regatta june 6, cleanup june 20', { occasion: 'day', words: { lead: { title: 'Regatta', body: 'The regatta is on June 6.' }, facts: [{ about: 'when', value: 'June 6' }], dates: [{ day: '6', month: 'June', what: 'Regatta' }, { day: '20', month: 'June', what: 'Cleanup' }] } })
  assert.equal(dated.out.dates.length, 2)
})
test('lessons and services ask for a phone and for no day', () => {
  for (const [words, occasion] of [['flyer for cello lessons', 'day'], ['flyer for my window cleaning', undefined], ['flyer for our repair cafe', 'always']]) {
    const { out } = whole(words, { ...(occasion && { occasion }), words: { title: 'Cello', what: [] } })
    assert.deepEqual([out.day, out.time, out.place], [null, null, null], words)
    assert.equal(out.reach.text, 'Your phone number', words)
  }
  assert.equal(whole('flyer for a lantern regatta', { occasion: 'day', words: { title: 'Lantern regatta', what: [] } }).out.day.sample, true)
  assert.equal(whole('hiring flyer for my bakery', { occasion: 'always', words: { title: 'Bakers wanted', what: [] } }).out.labels.act, 'How to apply')
})
test('a menu with nothing on it shows what such a place has, every line of it an example, and never beside a dish of theirs', () => {
  const examples = [{ name: 'Noodles', items: ['Beef noodle soup', 'Cold sesame noodles', 'Dan dan noodles', 'Lunch 12.50'] }, { name: 'Small plates', items: ['Cucumber salad', 'Spring rolls', 'Steamed buns'] }]
  const { out, samples, texts } = whole('menu for my noodle house', { examples, words: { host: '', sections: [] } })
  assert.equal(out.sampleList, true)
  assert.deepEqual(out.sections.map(({ items }) => items.map(({ name }) => name.text)), [['Beef noodle soup', 'Cold sesame noodles', 'Dan dan noodles'], ['Cucumber salad', 'Spring rolls', 'Steamed buns']])
  assert.ok(texts.filter(({ part }) => part.startsWith('sections')).every(({ sample }) => sample))
  assert.deepEqual([...new Set(samples.filter(({ part }) => /price$/.test(part)).map(({ text }) => text))], ['0.00'])
  assert.deepEqual([...new Set(samples.map(({ asks }) => asks).filter(Boolean))], ['the name of your place', 'the dishes', 'the prices', 'your address and phone'])
  const theirs = whole('menu for my noodle house: beef noodles 12', { examples, words: { host: '', sections: [{ name: '', items: [{ name: 'Beef noodles', more: '', price: '12' }] }] } })
  assert.equal(theirs.out.sampleList, false)
  assert.ok(!theirs.samples.some(({ part }) => part.startsWith('sections')))
  assert.equal(whole('menu for my noodle house, no prices', { examples, words: {} }).out.sections[0].items[0].price, null)
})
test('a newsletter asked for with nothing in it says what goes where, and tells no news of its own', () => {
  const bare = whole('a newsletter for my club', { occasion: 'news', words: { lead: { title: 'A great month', body: 'We are glad you are here.' }, stories: [{ title: 'Ours', body: 'Ours.' }] } })
  assert.deepEqual([bare.out.lead.title.text, bare.out.lead.body.sample, bare.out.stories.map(({ title }) => title.text), bare.out.facts], ['Your main story in one line', true, ['A second story', 'Something people ask about'], []])
  assert.ok(bare.texts.filter(({ part }) => /^(?:lead|stories)/.test(part) && !part.endsWith('thing')).every(({ sample }) => sample))
  assert.equal(whole('newsletter for my club, the oars are new', { occasion: 'news', words: { lead: { title: 'The oars are new', body: 'The oars are new.' } } }).out.stories.length, 0)
})
test('the strict answer asks for examples and for the kind of matter only where a page uses them', () => {
  const keys = (family) => Object.keys(fillTool(family).parameters.properties)
  assert.deepEqual(['news', 'event', 'list', 'resume', 'card'].map((family) => ['occasion', 'examples'].filter((key) => keys(family).includes(key)).join()), ['occasion', 'occasion', 'examples', '', ''])
})
