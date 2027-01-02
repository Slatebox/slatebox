// What a page says in its own language, and a headline that counts right.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { compile, compileVariants } from '../web/app/imports/api/common/infographics/compile.mjs'
import { checkContent } from '../web/app/imports/api/common/infographics/model.mjs'
import { MARK_WORDS, proseFlag, withoutProseFlag } from '../web/app/imports/api/common/infographics/components/parts.mjs'
import { infographicWaitWords } from '../web/app/imports/api/common/chat-words.mjs'
import { planInfographic, settlePlan } from '../web/app/server/infographics/pipeline.mjs'
import { amongLooks } from '../web/app/server/infographics/first-look.mjs'
import { trueCounts } from '../web/app/server/infographics/title-count.mjs'

const facts = ['1.1 °C', '421 ppm', '20 cm', '10'].map((display, i) => ({ id: `f${i + 1}`, text: `Measured ${i + 1}`, display, value: parseFloat(display), source: { kind: 'none' }, status: 'unsourced' }))
const pieces = ['0 0 1080 1214|<rect width="1080" height="1214" fill="#FFF2D5"/>', '300 400 480 480|<circle cx="240" cy="240" r="230" fill="#2B6CB0"/>', '100 900 200 200|<rect width="200" height="200" fill="#F65B32"/>']
const labels = ['60 40 960 90 #132234 LB|The planet is warming', '60 200 400 50 #132234 L|Heat stays in', '60 300 300 60 #132234 LB|{f1}']
const plan = ({ title = 'The planet is getting warmer', hero, heading = 'Measured', items = 3, ...over } = {}) => ({
  title, keyMessage: 'The heat stays in.', ...over,
  sections: [
    { id: 't', kind: 'title', data: { title } },
    ...(hero ? [{ id: 'h', kind: 'hero', data: { concept: 'The heat stays in', paper: '#FFF2D5', pieces, labels, ...hero } }] : []),
    { id: 's', kind: 'stat', heading, data: { items: facts.slice(0, items).map(({ id }) => ({ value: { fact: id }, label: 'Warmer' })) } },
    { id: 'foot', kind: 'footer', data: { sources: true } },
  ],
  variants: [{ styleId: 'editorial', layout: 'stack' }, { styleId: 'bold-navy', layout: 'bands' }, { styleId: 'friendly', layout: 'grid' }],
})
const settled = (raw, topic = 'global warming infographic') => settlePlan(raw, facts, { topic, checkContent, maxSections: 8 }).content
const words = (content) => compileVariants(content, { frame: 'portrait', origin: { x: 0, y: 0 }, seed: 1 }).flatMap(({ operations }) => operations.map(({ text }) => text).filter(Boolean))
const isPoster = (operations) => operations.some((op) => op.style?.part?.section === 'h' && op.style.part.slot === 'key')

test('a number with no source is marked in the language of its page, and a page in another language in English', () => {
  for (const [lang, { one }] of Object.entries(MARK_WORDS)) for (const given of [lang, `${lang.toUpperCase()}-XX`]) {
    const said = words(settled(plan({ lang: given }))).filter((text) => Object.values(MARK_WORDS).some((marks) => text.startsWith(marks.one)))
    assert.ok(said.length >= 3, given)
    assert.ok(said.every((text) => text.startsWith(one)), `${given}: ${said}`)
  }
  assert.ok(words(settled(plan({ lang: 'it' }))).includes(MARK_WORDS.en.one))
})

const pages = (content) => compileVariants(content, { frame: 'portrait', origin: { x: 0, y: 0 }, seed: 1 }).map(({ operations }) => operations)
const at = (operations, slot) => operations.filter((op) => op.style?.part?.slot === slot)
const TITLES = ['Global warming: a hotter planet in a century and a half', 'El planeta se calienta: las cifras que lo muestran', 'Aquecimento global: os números que mostram o planeta esquentando', 'The planet is getting warmer']
test('a title stands in two lines at most, in each of the looks', () => {
  for (const title of TITLES) for (const page of pages(settled(plan({ title, subtitle: 'Temperature, carbon dioxide, sea level and sea ice' })))) {
    const [{ height, style }] = at(page, 'title')
    assert.ok((height - 14) / style.fontSize < 2.6, `${title}: ${height} high at ${style.fontSize}`)
  }
})
test('a mark stands clear of the bar under it, and of the number beside it', () => {
  for (const lang of Object.keys(MARK_WORDS)) {
    const bars = plan({ lang })
    bars.sections[1] = { id: 's', kind: 'bar', heading: 'Measured', data: { items: facts.slice(0, 2).map(({ id }, i) => ({ value: { fact: id }, label: `Measured ${i}` })) } }
    for (const page of pages(settled(bars))) {
      const flags = at(page, 'flag'), tracks = page.filter(({ style }) => ['track', 'bar', 'fill'].includes(style?.part?.slot)), values = at(page, 'value')
      assert.ok(flags.length && tracks.length && values.length)
      for (const flag of flags) for (const other of [...tracks, ...values]) {
        const over = Math.min(flag.y + flag.height, other.y + other.height) - Math.max(flag.y, other.y) > 1 && Math.min(flag.x + flag.width, other.x + other.width) - Math.max(flag.x, other.x) > 1
        assert.ok(!over, `${lang}: ${flag.text} on ${other.style.part.slot}`)
      }
    }
  }
})

test('a plan that does not name its language has the one it is written in', () => {
  for (const [lang, title, heading] of [['de', 'Die Erde wird wärmer', 'Was für die Erde zählt und was nicht'], ['es', 'El planeta se calienta', 'Las cifras de la Tierra con el mar'], ['en', 'The planet is warming', 'What is measured in the air']]) {
    const content = settled(plan({ title, heading, keyMessage: title }))
    assert.equal(content.lang, lang, title)
    assert.ok(words(content).some((text) => text.startsWith(MARK_WORDS[lang].one)), title)
  }
})

test('the mark behind a sentence is never taken for the words of its writer, in any language', () => {
  for (const lang of Object.keys(MARK_WORDS)) {
    const flag = proseFlag({ content: { lang } })
    assert.match(flag, /^\(\p{Ll}.*\)$/u)
    assert.equal(withoutProseFlag(`The sea rose 20 cm. ${flag}`), 'The sea rose 20 cm.')
  }
  assert.equal(withoutProseFlag('The sea rose (a little).'), 'The sea rose (a little).')
})

test('the wait for an infographic is told in the language it was asked for in', () => {
  const asks = { es: 'Haz una infografía sobre el calentamiento global', de: 'Erstelle eine Infografik über die globale Erwärmung', fr: 'Fais une infographie sur le réchauffement climatique', pt: 'Faça um infográfico sobre o aquecimento global' }
  const heard = Object.entries(asks).map(([lang, ask]) => {
    const all = [[0], [30000, 'facts'], [90000, 'draw'], [150000]].map(([ms, step]) => infographicWaitWords(ms, step, ask))
    for (const line of all) assert.doesNotMatch(line, /Making|Finding|Drawing|Usually|longer/, `${lang}: ${line}`)
    return all.join(' ')
  })
  assert.equal(new Set(heard).size, 4)
  assert.equal(infographicWaitWords(0, null, 'Make an infographic about global warming'), infographicWaitWords(0))
})

test('a headline that counts the numbers counts right, or does not count', () => {
  const titled = (title, items = 3) => trueCounts(plan({ title, items }))
  for (const [before, after] of [
    ['A Warmer Planet, in Seven Numbers', 'A Warmer Planet, in Numbers'], ['7 facts about coffee', 'Facts about coffee'], ['Sete medidas para entender o clima', 'Medidas para entender o clima'],
    ['Das Klima in sieben Zahlen', 'Das Klima in Zahlen'], ['El clima en cinco cifras', 'El clima en cifras'], ['Le climat en huit chiffres', 'Le climat en chiffres'], ['Coffee in 12 key numbers', 'Coffee in key numbers'],
  ]) {
    const content = titled(before)
    assert.equal(content.title, after)
    assert.equal(content.sections[0].data.title, after, 'the title on the page too')
  }
  for (const kept of ['A Warmer Planet, in Three Numbers', 'Coffee in numbers', 'One number matters', 'The seven wonders', 'In 1.5 numbers', '2024 facts', 'Seven continents, three oceans']) assert.equal(titled(kept).title, kept)
  assert.equal(titled('The sea in four numbers', 4).title, 'The sea in four numbers')
})

test('asked for a poster: the clear page comes first, and one sentence says where the drawing is', async () => {
  const given = { facts: facts.map(({ id, text, display, value }) => ({ id, text, display, value, source: 'none' })) }
  const asked = async (brief, page) => {
    const ask = async (_who, request) => ({ json: request.function_call.name === 'record_facts' ? given : page })
    const made = await planInfographic({ principal: { userId: 'u1' }, deps: { ask, checkContent, compile, compileVariants } }, { brief })
    return { posters: made.variants.map(({ previewOps }) => isPoster(previewOps)), said: made.leftOut ?? '', words: made.variants.flatMap(({ previewOps }) => previewOps.map(({ text }) => text).filter(Boolean)) }
  }
  const drawn = await asked('a poster about global warming', plan({ kicker: 'ILLUSTRATED POSTER', hero: {} }))
  assert.deepEqual(drawn.posters, [false, false, true])
  assert.ok(drawn.said.includes(amongLooks('en')))
  assert.ok(!drawn.words.some((text) => /illustrated poster/i.test(text)), 'no line of the page only names the thing asked for')
  for (const [brief, kicker, stays] of [['una infografía ilustrada sobre el café, como un cartel', 'CARTEL ILUSTRADO', false], ['infographic about the history of the war poster', 'WAR POSTERS', true], ['a poster about our fair, over the title: POSTER FAIR', 'POSTER FAIR', true]]) {
    assert.equal((await asked(brief, plan({ kicker, hero: {} }))).words.some((text) => text.toUpperCase() === kicker), stays, brief)
  }
  assert.ok((await asked('ein Plakat über die Erderwärmung', plan({ lang: 'de', hero: {} }))).said.includes(amongLooks('de')))
  for (const [brief, page] of [['a poster about global warming', plan()], ['global warming infographic', plan({ hero: {} })]]) assert.ok(!(await asked(brief, page)).said.includes(amongLooks('en')), 'nobody is told of a drawing that is not there, or that they did not ask for')
})

test('a number that is part of a name stays in the headline, and only a count is mended', async () => {
  const { trueCounts } = await import('../web/app/server/infographics/title-count.mjs')
  const read = (title) => trueCounts({ title, sections: [] }).title
  for (const title of ['Route 66 in numbers', 'Apollo 11 facts', 'World War 2 facts', 'World War Two in numbers', 'The Big Five in numbers', 'SDG 13 in numbers', '24/7 facts', 'In 1.5 numbers', 'Euro 24 in Zahlen', 'One of five facts']) assert.equal(read(title), title)
  for (const [title, left] of [['A warmer planet, in seven numbers', 'A warmer planet, in numbers'], ['7 facts about bees', 'Facts about bees'], ['The seven numbers of Route 66', 'The numbers of Route 66'], ['Um café em cinco números', 'Um café em números']]) assert.equal(read(title), left)
})

test('the marks are in the language of the page where its title is a name or has hardly a word of it', async () => {
  const { settlePlan } = await import('../web/app/server/infographics/pipeline.mjs'), { plainPlan } = await import('../web/app/server/infographics/plan-mend.mjs'), { checkContent } = await import('../web/app/imports/api/common/infographics/model.mjs')
  for (const [lang, title, texts] of [['en', 'Los Angeles traffic', ['Of people drive to work every day', 'Of the streets are full at five']], ['fr', 'Le café en chiffres', ['Des gens en boivent chaque jour', 'Le reste n’en prend pas']], ['de', 'Warum es wärmer wird', ['Der Menschen trinken ihn jeden Tag', 'Der Rest trinkt keinen']]]) {
    const facts = texts.map((text, i) => ({ id: `f${i + 1}`, text, display: `${i + 31}%`, value: i + 31, source: { kind: 'none' }, status: 'unsourced' }))
    assert.equal(settlePlan(plainPlan({ title }, facts), facts, { topic: { en: 'infographic about Los Angeles traffic', fr: 'infographie sur le café', de: 'Infografik über die Erderwärmung' }[lang], checkContent, maxSections: 6 }).content.lang, lang, title)
  }
  // a page in German from a page in English
  const facts = ['Share of adults who drink coffee every day in the United States', 'The amount of water it takes to make one cup of coffee at home'].map((text, i) => ({ id: `f${i + 1}`, text, display: `${i + 31}%`, value: i + 31, source: { kind: 'none' }, status: 'unsourced' }))
  const page = { title: 'Kaffee weltweit', keyMessage: 'Kaffee ist beliebt', sections: [{ id: 'n', kind: 'stat', heading: 'Zahlen', data: { items: [{ label: 'der Erwachsenen trinken täglich Kaffee', value: { fact: 'f1' } }, { label: 'Wasser für eine Tasse', value: { fact: 'f2' } }] } }], variants: [] }
  assert.equal(settlePlan(page, facts, { topic: 'Infografik Kaffee', checkContent, maxSections: 6 }).content.lang, 'de')
  // (an empty item of a plan is named as what is wrong with it, and breaks nothing)
  assert.ok(settlePlan({ ...page, sections: [{ ...page.sections[0], data: { items: [null, ...page.sections[0].data.items] } }] }, facts, { topic: 'Infografik Kaffee', checkContent, maxSections: 6 }).problems.length)
})

test('a wall across a whole scene is as wide as the band: the room of a team meeting has no slanted end', async () => {
  const { SCENES } = await import('../web/app/imports/api/common/infographics/kit/index.mjs'), { panorama } = await import('../web/app/imports/api/common/infographics/components/panorama.mjs')
  const wide = panorama(SCENES['team-meeting'].svg, 5)
  assert.match(wide, /d="M-720 0H1680V480H-720Z M60 40H900V300H60Z"/)
  for (const { svg } of Object.values(SCENES)) assert.doesNotMatch(panorama(svg, 5), /M0 [\d.]+[^"]*H-720Z/, 'nothing begins at the old edge and ends at the new one')
})
