// A page whose numbers have no source yet is drawn all the same, and every such number says so: a chip beside or under
// it, in every kind of section, every look and every frame, in the lines of a poster and in the headline. A chip is easy
// to read and covers nothing. Once the person says yes, the chips are gone.
import { keptReply, ON_THE_SLATE } from '../web/app/imports/api/common/chat-words.mjs'
import { asksInfographic, namesInfographic, saysTopic, withoutTopic, answerToNoSource, noSourceSaid, unsourcedIds, unsourcedShown, withoutUnsourced } from '../web/app/server/infographics/no-source.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { compile } from '../web/app/imports/api/common/infographics/compile.mjs'
import { FRAME_IDS, LAYOUTS, THEME_IDS } from '../web/app/imports/api/common/infographics/contract.mjs'
import { checkContent } from '../web/app/imports/api/common/infographics/model.mjs'
import { lineWidth, measureText } from '../web/app/imports/api/common/infographics/components/text.mjs'
import { contrast } from '../web/app/imports/api/common/infographics/components/parts.mjs'
import { settlePlan } from '../web/app/server/infographics/pipeline.mjs'

const none = (id, value, display, text = `What ${id} counts`) => ({ id, text, value, display, source: { kind: 'none' }, status: 'unsourced' })
const yes = (content) => ({ ...content, facts: content.facts.map((fact) => ({ ...fact, approved: true })) })
const facts = [none('f1', 1.2, '1.2°C'), none('f2', 420, '420 ppm'), none('f3', 62, '62%'), none('f4', 23, '23%'), none('f5', 15, '15%'), none('f6', 3600000000, '3.6 billion'), none('f7', 2050, '2050'), none('f8', 1900000, '1,900,000 km²')]
const item = (label, fact, more = {}) => ({ label, value: { fact }, ...more })
const SECTIONS = {
  stat: { items: [item('warmer than before industry', 'f1', { note: 'global average' }), item('carbon dioxide in the air', 'f2'), item('people in places at high risk', 'f6'), item('of ice lost', 'f8')] },
  bar: { items: [item('Energy', 'f3'), item('Farming and land use, forests included', 'f4'), item('Industry', 'f5')] },
  columns: { orientation: 'vertical', items: [item('Energy', 'f3'), item('Farming', 'f4'), item('Industry', 'f5')] },
  manyColumns: { orientation: 'vertical', items: [1, 2, 3, 4, 5, 6, 7, 8].map((n) => item(`Region ${n}`, ['f3', 'f4', 'f5'][n % 3])) },
  ring: { items: [item('of emissions come from energy', 'f3', { note: 'electricity and heat' })] },
  rings: { items: [item('energy', 'f3'), item('farming', 'f4'), item('industry', 'f5')] },
  segmented: { total: { fact: 'f9' }, items: [item('Energy, heat and transport', 'f3'), item('Farming', 'f4'), item('Industry', 'f5')] },
  timeline: { orientation: 'horizontal', events: [{ when: '1958', label: 'Measuring begins' }, { when: 'Today', label: 'The air now', value: { fact: 'f2' } }, { when: 'Later', label: 'Warmer', note: 'if nothing changes', value: { fact: 'f1' } }] },
  timelineDown: { orientation: 'vertical', events: [{ when: '1958', label: 'Measuring begins' }, { when: 'Today', label: 'The air now', value: { fact: 'f2' } }] },
  comparison: { columns: [{ label: 'Today', highlight: true }, { label: 'Later' }, { label: 'Goal' }], rows: [{ label: 'Warming', cells: [{ mark: 'text', value: { fact: 'f1' } }, { mark: 'text', text: 'more' }, { mark: 'yes', value: { fact: 'f4' } }] }, { label: 'In the air', cells: [{ mark: 'text', value: { fact: 'f2' } }, { mark: 'text', text: 'more' }, { mark: 'text', text: 'less' }] }] },
  funnel: { stages: [item('emitted', 'f3'), item('stays in the air', 'f4'), item('goes into the sea', 'f5')] },
  funnelInWords: { stages: [item('Opened the invitation in their mail', 'f3'), item('Joined the session with others', 'f4'), item('Shared a slate with someone after', 'f5')] },
  ringInWords: { items: [item('of the emissions in the world come from energy', 'f3')] },
  callout: { text: 'Warmer already', note: 'since factories began', value: { fact: 'f1' } },
}
const kindOf = (name) => ({ columns: 'bar', manyColumns: 'bar', rings: 'ring', ringInWords: 'ring', funnelInWords: 'funnel', timelineDown: 'timeline' })[name] ?? name
const page = (names, more = {}) => ({
  v: 1, title: 'Global warming', keyMessage: 'The planet is getting warmer.', facts: names.includes('segmented') ? [...facts, none('f9', 100, '100%')] : facts, ...more,
  sections: [...names.map((name, i) => ({ id: `s${i}`, kind: kindOf(name), heading: 'What we know', data: SECTIONS[name] })), { id: 'footer', kind: 'footer', data: { sources: true } }],
})
const numbersOf = (data) => (data && typeof data === 'object' ? (typeof data.fact === 'string' ? [data.fact] : Object.values(data).flatMap(numbersOf)) : [])

const chipsOn = (made) => made.operations.filter((op) => op.kind === 'add_nodes' && /--flag-\d+$/.test(op.ids?.[0] ?? ''))
const box = (op) => ({ x: op.x, y: op.y, w: op.width, h: op.height })
/** Where the words of a note really are, in its box. */
function ink(op) {
  const style = { family: op.style.fontFamily, size: op.style.fontSize, weight: op.style.fontWeight, tracking: op.style.letterSpacing, case: op.style.textTransform }
  const wide = Math.min(op.width - 14, op.text.includes('\n') ? op.width - 14 : lineWidth(op.text, style))
  const align = op.style.textXAlign ?? 'left'
  const room = op.width - 14 - wide
  return { x: op.x + 7 + (/middle|center/.test(align) ? room / 2 : /right|end/.test(align) ? room : 0), y: op.y + 7, w: wide, h: op.height - 14 }
}
const over = (a, b) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 1 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 1

function readable(made, where) {
  const chips = chipsOn(made)
  const words = made.operations.filter((op) => op.kind === 'add_nodes' && op.text && !chips.includes(op))
  for (const [i, chip] of chips.entries()) {
    assert.match(chip.text, /^No source yet/, where)
    assert.ok(chip.style.fontSize >= 11, `${where}: a chip in ${chip.style.fontSize}`)
    assert.ok(contrast(chip.style.foregroundColor, chip.style.backgroundColor) >= 4.5, `${where}: a chip that is hard to read`)
    // (a pill gives its words 87 % of its width, 14 less: with less they break in two and shrink to half)
    const line = { family: chip.style.fontFamily, size: chip.style.fontSize, weight: chip.style.fontWeight, tracking: chip.style.letterSpacing, case: chip.style.textTransform }
    if (chip.height < chip.style.fontSize * 2.3) assert.ok(chip.width * 0.87 - 14 >= lineWidth(chip.text, line), `${where}: the words of a chip break in two (${chip.width} wide)`)
    assert.ok(chip.x >= 0 && chip.y >= 0 && chip.x + chip.width <= made.frame.w + 1 && chip.y + chip.height <= made.frame.h + 1, `${where}: a chip outside the page`)
    // (letters are drawn a little higher than their line: under a chip there is room, or its edge lies on their tops)
    for (const op of words) assert.ok(!over({ ...box(chip), h: chip.height + 4 }, ink(op)), `${where}: a chip over "${op.text}" (${chip.ids[0]}, ${op.ids[0]})`)
    for (const other of chips.slice(i + 1)) assert.ok(!over(box(chip), box(other)), `${where}: two chips on each other`)
  }
  return chips
}

for (const name of Object.keys(SECTIONS)) {
  test(`no source yet: ${name} says so at every number, covers nothing, and is rid of it after a yes`, () => {
    const content = page([name])
    assert.deepEqual(checkContent(content).errors, [])
    for (const frame of FRAME_IDS) for (const layout of LAYOUTS) for (const styleId of THEME_IDS) {
      const where = `${name}, ${frame}, ${layout}, ${styleId}`
      const made = compile(content, { styleId, layout, frame })
      const chips = readable(made, where)
      const numbers = numbersOf(SECTIONS[name]).length
      assert.ok(chips.length === numbers || (chips.length === 1 && chips[0].text.includes(String(new Set(numbersOf(SECTIONS[name])).size))), `${where}: ${chips.length} chips for ${numbers} numbers`)
      const after = compile(yes(content), { styleId, layout, frame })
      assert.equal(chipsOn(after).length, 0, where)
      assert.ok(after.operations.some((op) => /author approved these figures/.test(op.text ?? '')), `${where}: the footer's note`)
    }
  })
}

test('no source yet: a full page keeps what it says; where there is no room for a chip at each number a section says it once', () => {
  for (const names of [['stat', 'bar', 'rings', 'timeline'], ['bar', 'funnel', 'segmented', 'ring'], ['stat', 'columns', 'comparison']]) for (const layout of LAYOUTS) {
    const content = page(names)
    const made = compile(content, { styleId: 'editorial', layout, frame: 'portrait' }), after = compile(yes(content), { styleId: 'editorial', layout, frame: 'portrait' })
    const said = (one) => one.operations.filter((op) => op.text && !/No source/.test(op.text)).map((op) => op.text)
    for (const words of said(after).filter((text) => text !== '*' && !/author approved/.test(text))) assert.ok(said(made).includes(words), `${layout}: "${words}"`)
    
    readable(made, layout)
  }
})

test('no source yet: on a full page, in its smaller type, a chip covers nothing either, in every look and frame', () => {
  for (const names of [['comparison', 'funnelInWords', 'ringInWords'], ['stat', 'funnelInWords', 'timeline'], ['ringInWords', 'timelineDown', 'segmented', 'bar']]) {
    const content = page(names)
    for (const frame of FRAME_IDS) for (const layout of LAYOUTS) for (const styleId of THEME_IDS) readable(compile(content, { styleId, layout, frame }), `${names.join(' + ')}, ${frame}, ${layout}, ${styleId}`)
  }
})

test('no source yet: a sentence or a headline that prints such a number says so too, a sourced one never', () => {
  const sourced = { id: 'g1', text: 'Countries in the agreement', value: 195, display: '195', source: { kind: 'url', ref: 'https://example.org/a', title: 'A page' }, status: 'sourced' }
  const content = { ...page([]), facts: [...facts, sourced], title: 'Earth is 1.2°C warmer', subtitle: '195 countries agreed', sections: [
    { id: 'p', kind: 'process', heading: 'How it goes', data: { steps: [{ label: 'We burn coal', note: 'The air holds 420 ppm now' }, { label: 'Heat stays', note: '195 countries signed' }] } },
    { id: 's', kind: 'stat', data: { items: [{ label: 'countries', value: { fact: 'g1' } }] } },
    { id: 'footer', kind: 'footer', data: { sources: true } },
  ] }
  for (const layout of LAYOUTS) {
    const made = compile(content, { styleId: 'editorial', layout, frame: 'portrait' }), texts = made.operations.map((op) => op.text).filter(Boolean)
    assert.equal(readable(made, layout).length, 1, `${layout}: the headline's`)
    assert.ok(texts.includes('The air holds 420 ppm now (no source yet)'), layout)
    assert.ok(texts.includes('195 countries signed') && texts.includes('195 countries agreed'), layout)
  }
  // what is kept with the page is as it was written
  assert.ok(!JSON.stringify(compile(content, { styleId: 'editorial', layout: 'stack' }).record).includes('no source yet'))
})

const hero = { id: 'hero', kind: 'hero', data: {
  concept: 'The air around the earth keeps more of its heat.', paper: '#fff9eb',
  pieces: ["100 230 880 310|<path d='M440 5V150L140 300M440 150L740 300' fill='none' stroke='#124131' stroke-width='14'/>", "200 500 80 80|<circle cx='40' cy='40' r='40' fill='#ff5533'/>", "800 500 80 80|<circle cx='40' cy='40' r='40' fill='#11aa77'/>"],
  labels: ['40 60 1000 72 #123456 CB|Why it gets warmer', '40 620 400 56 #123456 LB|{f1}', '40 690 400 26 #123456 L|warmer than before', '640 620 400 56 #123456 RB|{f2}', '640 690 400 26 #123456 R|in the air'],
} }
const poster = { v: 1, title: 'Why it gets warmer', keyMessage: 'The air keeps more heat.', facts: facts.slice(0, 2), sections: [hero, { id: 's', kind: 'stat', data: { items: [item('warmer', 'f1'), item('in the air', 'f2')] } }, { id: 'footer', kind: 'footer', data: { sources: true } }] }

test('no source yet: a poster is drawn as it was planned, each such number in its lines with its chip', () => {
  const options = { checkContent, maxSections: 6, topic: 'global warming' }
  const planned = settlePlan({ ...poster, variants: [{ styleId: 'editorial', layout: 'stack' }] }, poster.facts, options)
  // (it used to be called unusable, and the whole plan was asked for again)
  assert.deepEqual([planned.problems, planned.advice], [[], []])
  for (const styleId of THEME_IDS) {
    const made = compile(planned.content, { styleId, layout: 'stack', frame: 'portrait' })
    assert.ok(made.operations.some((op) => op.text === '1.2°C' && op.style.part?.slot === 'key'), `${styleId}: the poster, not the cards`)
    assert.equal(readable(made, styleId).length, 2, styleId)
    assert.equal(chipsOn(compile(yes(planned.content), { styleId, layout: 'stack', frame: 'portrait' })).length, 0)
  }
})

test('no source yet: a poster with no room beside its numbers names them in one line under the drawing', () => {
  const rows = Array.from({ length: 30 }, (_, i) => `20 ${10 + i * 40} 1040 60 #123456 L|${i === 7 ? '{f1} is how much warmer it is than before the factories came' : 'The air around the earth keeps more of its heat now'}`)
  const full = { ...poster, sections: [{ ...hero, data: { ...hero.data, labels: rows } }, ...poster.sections.slice(1)] }
  const made = compile(full, { styleId: 'editorial', layout: 'stack', frame: 'portrait' })
  const chips = readable(made, 'full poster')
  assert.ok(made.operations.some((op) => op.style?.part?.slot === 'key'), 'the poster')
  assert.deepEqual(chips.map((op) => op.text), ['No source yet: 1.2°C'])
})

test('no source yet: what people say to it, read by rule in five languages; anything more is the agent\'s to read', () => {
  const says = {
    go: ['yes please continue with the full infographic, we can vet the numbers after', 'continue', 'go ahead', 'just draw it', 'Continue please!', 'yes, go on, we will check them later', 'sí, continúa, luego verificamos los números', 'continuez, on vérifiera les chiffres plus tard', 'mach weiter, wir prüfen die Zahlen später', 'sim, continue, depois verificamos os números'],
    use: ['use them', 'yes, use them as they are', 'use all of them', 'you can use them', 'ok, use the numbers', 'they are correct', 'I approve them', 'úsalos como están', 'sí, úsalos', 'usa los números', 'son correctos', 'úsalo como está', 'utilise-les tels quels', 'oui, utilisez-les', 'utilise-le tel quel', 'ils sont justes', 'verwende sie so', 'ja, verwende die Zahlen', 'nimm sie so', 'sie stimmen', 'use-os como estão', 'sim, pode usar', 'use os números', 'use-o como está', 'estão corretos'],
    out: ['take them out', 'remove them', 'please leave them out', 'without the numbers', 'quítalos', 'sin los números', 'enlève-les', 'sans les chiffres', 'nimm sie raus', 'ohne die Zahlen', 'tire-os', 'sem os números', 'remova os números'],
    yes: ['yes', 'Yes please', 'sí', 'oui', 'ja', 'sim', 'yes, of course'],
    ok: ['ok', 'sure', 'vale', "d'accord", 'gerne', 'pode ser'],
    none: ['', 'use them but make it blue', 'take out the second one', 'use these: 1.1°C and 419 ppm', 'are they right?', 'it comes from https://www.ipcc.ch/report', 'the last one is wrong', 'make it shorter', 'use the blue theme', 'remove the footer', 'yes and add a ring'],
  }
  for (const [answer, all] of Object.entries(says)) for (const words of all) assert.equal(answerToNoSource(words) ?? 'none', answer, words)
})

// Nobody's yes is made up: only what is plainly one takes the marks off. What is said against them, or leaves it open, or asks for
// other numbers leaves them on, and the person is told how they come off.
const NOT_A_YES = {
  en: ['no', 'ok no', 'no, don\'t use them', 'do not use these numbers', 'use our numbers', 'use the sources', 'they are not correct', 'yes but not the numbers', 'never use them', 'use no numbers', 'leave them as they are', 'that is fine', 'I can\'t approve them'],
  es: ['No use los números', 'No los use', 'no los deje', 'ok no', 'no están bien', 'no los uses', 'usa nuestros números', 'usa las fuentes', 'no son correctos', 'sí pero no los números', 'nunca los uses', 'no quite los números', 'déjalos así'],
  fr: ['non', 'ok non', 'ne les utilise pas', "n'utilise pas les chiffres", 'utilise nos chiffres', 'utilise les sources', 'ils ne sont pas corrects', 'oui mais pas les chiffres', "ne les utilisez jamais", "ne les enlève pas", 'laisse-les comme ça', 'je ne les approuve pas'],
  de: ['nein', 'ok nein', 'verwende sie nicht', 'nicht verwenden', 'verwende keine Zahlen', 'verwende unsere Zahlen', 'verwende die Quellen', 'sie stimmen nicht', 'ja aber nicht die Zahlen', 'verwende sie nie', 'nimm sie nicht raus', 'lass sie so', 'nutze sie lieber nicht'],
  pt: ['não', 'ok não', 'não use', 'não use os números', 'não os use', 'use os nossos números', 'use as fontes', 'não estão corretos', 'sim mas não os números', 'nunca use os números', 'não tire os números', 'deixe assim', 'não pode usar'],
}
for (const [lang, all] of Object.entries(NOT_A_YES)) test(`no source yet: what is not plainly a yes is none (${lang}): the marks stay, and nothing is taken out either`, () => {
  for (const words of all) assert.equal(answerToNoSource(words) ?? 'none', 'go', words)
})
test('no source yet: a yes with any other word beside it is none, whatever the word', () => {
  for (const clear of ['use them', 'úsalos', 'utilise-les', 'verwende sie', 'use-os', 'yes', 'sí', 'oui', 'ja', 'sim'])
    for (const more of ['no', 'not', 'nicht', 'pas', 'não', 'but', 'pero', 'mais', 'aber', 'mas', 'our', 'sources', 'maybe', 'quizás', 'vielleicht', 'marks', 'xyz', 'nobody', 'keine', 'jamás', 'if', 'later'])
      for (const words of [`${clear} ${more}`, `${more} ${clear}`, `${clear}, ${more}`, `${more}, ${clear}`]) assert.ok(!['use', 'yes', 'ok'].includes(answerToNoSource(words)), `"${words}" → ${answerToNoSource(words)}`)
})

test('no source yet: what the reply tells people to say is understood, for one number and for more, in each language', () => {
  for (const page of ['en', 'es', 'fr', 'de', 'pt']) for (const n of [1, 4]) {
    const told = [...noSourceSaid('drawn', { said: '', page }, n).matchAll(/["«„]\s*([^"»“]+?)\s*["»“]/g)].map(([, words]) => words)
    assert.deepEqual(told.map(answerToNoSource), ['use', 'out'], `${page}, ${n}: ${told.join(' / ')}`)
  }
})

// ---------- a number with no source that is written as words: a year on a time line, a column's name, a page's own lines ----------
const inWords = { ...page([]), sections: [
  { id: 't', kind: 'title', data: { title: 'Global warming', subtitle: 'The air holds 420 ppm' } },
  { id: 'line', kind: 'timeline', data: { orientation: 'vertical', events: [{ when: '2050', label: 'The coasts move' }, { when: 'Today', label: 'It gets warmer' }, { when: 'Before', label: 'It was cooler' }] } },
  { id: 'table', kind: 'comparison', data: { columns: [{ label: 'Today' }, { label: '2050' }], rows: [{ label: 'Coasts', cells: [{ mark: 'text', text: 'dry' }, { mark: 'text', text: 'wet' }] }] } },
  { id: 'how', kind: 'process', data: { steps: [{ label: 'We burn coal' }, { label: 'Heat stays' }] } },
  { id: 'footer', kind: 'footer', data: { sources: true, note: 'Counted until 2050' } },
] }

test('no source yet: a year on a time line that has no source says so', () => {
  const only = { ...inWords, sections: inWords.sections.filter(({ id }) => ['line', 'footer'].includes(id)) }
  for (const layout of LAYOUTS) {
    const texts = compile(only, { styleId: 'editorial', layout, frame: 'portrait' }).operations.map((op) => op.text).filter(Boolean)
    assert.ok(texts.some((text) => /^2050\b.*no source yet/is.test(text)), `${layout}: ${texts.join(' | ')}`)
    assert.ok(!texts.some((text) => /^(?:Today|Before)\b.*no source yet/is.test(text)), layout)
  }
})

test('no source yet: on a time line across the page such a year stands clear of its dot, also in two lines', () => {
  const years = ['2041', '2030', '2040', '2060', '2070']
  let across = 0
  for (const n of [3, 4, 5]) for (const frame of FRAME_IDS) for (const layout of LAYOUTS) for (const styleId of THEME_IDS) {
    // (only a full page is set small enough for a line across)
    const full = page(['stat', 'bar', 'comparison', 'rings', 'callout'])
    const content = { ...full, facts: [...full.facts, ...years.map((year, i) => none(`y${i}`, Number(year), year))], sections: [{ id: 'line', kind: 'timeline', data: { orientation: 'horizontal', events: years.slice(0, n).map((when) => ({ when, label: 'It gets warmer' })) } }, ...full.sections] }
    const made = compile(content, { styleId, layout, frame }), notes = made.operations.filter((op) => op.kind === 'add_nodes')
    const of = (slot) => notes.filter((op) => op.style?.part?.section === 'line' && op.style.part.slot === slot), dots = of('dot'), whens = of('when')
    if (dots.length !== n || new Set(dots.map((op) => Math.round(op.y))).size > 1) continue
    across++
    const top = Math.min(...dots.map((op) => op.y))
    for (const op of whens) assert.ok(op.y + op.height <= top + 1, `${n} events, ${frame}, ${layout}, ${styleId}: "${op.text}" ends at ${op.y + op.height}, its dot begins at ${top}`)
  }
  assert.ok(across > 20, `only ${across} pages with a line across`)
})

test('no source yet: only numbers that stand on the page are counted for the person, a yes is for all of them', () => {
  const fact = (id, display) => ({ id, display, value: Number.parseFloat(display), unit: '', text: id, status: 'unsourced', source: { kind: 'none' } })
  const page = { title: 'Warming', keyMessage: 'Net zero by 2050', facts: [fact('a', '1.2'), fact('b', '2050'), fact('c', '82%')], sections: [{ id: 't', kind: 'title', data: { title: 'Warming' } }, { id: 's', kind: 'stat', data: { items: [{ label: 'x', value: { fact: 'a' } }] } }, { id: 'r', kind: 'ring', data: { items: [{ label: 'y', value: { fact: 'c' }, of: { fact: 'c' } }] } }] }
  assert.equal(unsourcedShown(page), 2)
  assert.deepEqual(unsourcedIds(page), ['a', 'b', 'c'])
  assert.equal(unsourcedShown({ ...page, facts: page.facts.map((one) => ({ ...one, approved: true })) }), 0)
  assert.equal(unsourcedShown(undefined), 0)
  // a number in the words of the page is marked there, so it is counted
  for (const data of [{ items: [{ label: 'x', note: 'Net zero by 2050', value: { fact: 'a' } }] }, { items: [{ label: 'By 2050', value: { fact: 'a' } }] }]) assert.equal(unsourcedShown({ ...page, sections: [{ id: 's', kind: 'stat', data }] }), 2)
  assert.equal(unsourcedShown({ ...page, subtitle: 'Net zero by 2050' }), 3)
  // what nobody sees is not counted: the words a picture is found by, and a title the title's own section speaks over
  const hero = { id: 'hero', kind: 'hero', data: { mode: 'vector', concept: 'Warming and net zero by 2050', sceneId: 'water-weather' } }
  assert.equal(unsourcedShown({ ...page, sections: [page.sections[0], hero, ...page.sections.slice(1)] }), 2)
  assert.equal(unsourcedShown({ ...page, title: 'Net zero by 2050' }), 2)
  assert.equal(unsourcedShown({ ...page, title: 'Net zero by 2050', sections: page.sections.slice(1) }), 3)
})

test('no source yet: taken out, such a number is gone from every line of the page, and the rest stays', () => {
  const { content, left, empty } = withoutUnsourced(inWords), words = JSON.stringify(content.sections)
  assert.ok(!/2050|420/.test(words), words)
  assert.deepEqual([left, empty], [0, false])
  for (const kept of ['Global warming', 'It gets warmer', 'We burn coal']) assert.ok(words.includes(kept), kept)
  assert.ok(content.sections.some(({ kind, data }) => kind === 'footer' && data.sources), 'the foot')
})

test('no source yet: another wish typed then is not taken for an answer', () => {
  for (const words of ['draw a poster', 'make the poster with my data', 'make a new infographic', 'make it with our numbers', 'remove the infographic', 'delete the page', 'get rid of this poster',
    // the page itself off the slate, in each language: never the numbers taken out instead
    'take the page out', 'borra la infografía', 'quita la página', 'elimina el póster', "supprime l'infographie", 'enlève la page', 'lösche die Infografik', 'entferne die Seite', 'nimm das Plakat weg', 'remova o infográfico', 'apague a página'])
    assert.equal(answerToNoSource(words), null, words)
  for (const [words, answer] of [['remove the numbers', 'out'], ['quita los números', 'out'], ['enlève les chiffres', 'out'], ['nimm die Zahlen raus', 'out'], ['remova os números', 'out'], ['just draw the infographic', 'go'], ['continue with the page', 'go']]) assert.equal(answerToNoSource(words), answer, words)
})

test('on an empty slate the name beside a topic is an ask, a question or a no with it is not', () => {
  for (const words of ['global warming infographic', 'Infographic global warming', 'infographics: why bees matter', 'coffee info graphic please', 'an infographic', 'Make an infographic', 'infografía del calentamiento global', 'Infografik Erderwärmung']) assert.ok(namesInfographic(words), words)
  for (const words of ['infographic', 'global warming infographic?', 'no infographic, a flowchart of our onboarding', 'global warming', 'the infographic looks good', 'change the infographic to blue']) assert.ok(!namesInfographic(words), words)
  assert.ok(!asksInfographic('global warming infographic'), 'on a slate with notes the agent reads it, as before')
  for (const words of ['Make an infographic', 'create an infographic please', 'Haz una infografía', 'Mach eine Infografik', 'an infographic']) assert.ok(withoutTopic(words), words)
  for (const words of ['Make an infographic about bees', 'global warming infographic', 'make a flowchart', '', 'Haz una infografía sobre abejas']) assert.ok(!withoutTopic(words), words)
})

test('an infographic is made where one is asked for, and never where another drawing, a question or an opinion only has the word in it', () => {
  const asked = (words) => Boolean(asksInfographic(words) || namesInfographic(words))
  for (const words of ['global warming infographic','Global warming infographic please','infographic about global warming','infographic on coffee','make an infographic about bees','infographic: benefits of sleep','an infographic for our school fair','water cycle infographic','infografía sobre el café','calentamiento global infografía','Infografik über Bienen','infographie sur le climat','infográfico sobre reciclagem','make me an infographic about the history of chess','how coffee is made infographic','why bees matter infographic','create an infographic of our roadmap','Make an infographic: how to write a plan','make an infographic about how teams use kanban boards','infographic about flowers','can you make an infographic about sleep?','kannst du eine Infografik über Schlaf machen?','hazme una infografía del agua','faites une infographie sur le sommeil']) assert.equal(asked(words), true, words)
  for (const words of ['flowchart of our infographic process','kanban for infographic production','infographic team standup board','table of infographic tools','plan our infographic campaign','I love infographics','infographics are great','what is an infographic?','¿qué es una infografía?',"qu'est-ce qu'une infographie ?","I don't want an infographic",'I love this infographic']) assert.equal(asked(words), false, words)
})

test('after "Make an infographic" a topic is a topic; "never mind", a question to us and another drawing are none', () => {
  for (const words of ['global warming','bees','our school fair','how coffee is made','Plan B pills','the best boards for chess','sleep','why we sleep','el café','Klimawandel','stop smoking','wait times in hospitals','cancel culture','leave it to beavers','make-up through the ages','no-code tools','forget-me-nots','our flowchart of hiring','hello kitty','create value for customers']) assert.equal(saysTopic(words), true, words)
  for (const words of ['never mind','what can you do?','a flowchart instead','draw our onboarding steps','vergiss es','no','stop','olvídalo','laisse tomber','deixa pra lá']) assert.equal(saysTopic(words), false, words)
})

test('the last word of a name says what it is: "periodic table infographic" is asked for, a table for one is not', () => {
  for (const words of ['periodic table infographic', 'business plan infographic', 'table manners infographic please', 'presentation skills infographic']) assert.ok(namesInfographic(words), words)
  for (const words of ['table of infographics', 'plan our infographic', 'flowchart of our infographic process', 'infographic team standup board', 'a table, infographic']) assert.ok(!namesInfographic(words), words)
})
test('"ok", "undo" or "help" after "Make an infographic" is no topic, and nothing is made or charged for it', () => {
  for (const words of ['ok', 'Yes', 'sure!', 'undo', 'help', 'hmm', 'what?', 'why?', 'nothing', 'delete it', 'clear the slate', 'sí', 'oui', 'ja', 'sim', 'nein', 'não', 'ayuda']) assert.ok(!saysTopic(words), words)
  for (const words of ['global warming', 'help for new parents', 'why we sleep', 'nothing but the sea', 'undo and redo in editors', 'ja zum Leben']) assert.ok(saysTopic(words), words)
})
test('"ok" beside a no is answered in the language of the page', () => {
  for (const [said, page, start] of [['ok nein', 'de', 'Die Infografik'], ['ok no', 'es', 'Ya está'], ['ok non', 'fr', "C'est dessiné"], ['ok', 'pt', 'Está desenhado'], ['ok no', 'en', "It's drawn"], ['ok', 'it', "It's drawn"]]) assert.ok(noSourceSaid('drawn', { said, page }, 4).startsWith(start), `${said} (${page})`)
})

test('what is said of a page with marks ends in the language it began in, also once it is kept', () => {
  const asked = { en: 'an infographic about bees', es: 'una infografía de las abejas', de: 'eine Infografik über Bienen', fr: 'une infographie sur les abeilles', pt: 'um infográfico sobre abelhas' }
  for (const [lang, said] of Object.entries(asked)) for (const kind of ['drawn', 'used', 'out']) for (const n of [1, 4]) {
    const reply = keptReply({ tell: noSourceSaid(kind, { said, page: lang }, n), labels: ['Bees'], canvas: { nodes: [{}] } })
    assert.ok(reply.endsWith(ON_THE_SLATE[lang]), `${lang}, ${kind}, ${n}: ${reply.slice(-70)}`)
  }
})

test('a mark on a row of its own stands clear of the words under it', () => {
  let rows = 0
  for (const styleId of THEME_IDS) for (const layout of LAYOUTS) {
    const made = compile(page(['stat']), { styleId, layout }), notes = made.operations.filter((op) => op.kind === 'add_nodes' && op.style?.part?.section === 's0')
    for (const flag of notes.filter((op) => op.style.part.slot === 'flag')) {
      const label = notes.find((op) => op.style.part.slot === 'label' && op.style.part.index === flag.style.part.index)
      if (!label || label.y < flag.y || label.x > flag.x + flag.width || label.x + label.width < flag.x) continue
      rows++
      // (the words of a note begin 7 under its edge)
      assert.ok(label.y + 7 - (flag.y + flag.height) >= 10, `${styleId}, ${layout}: ${label.y + 7 - (flag.y + flag.height)} between the mark and "${label.text}"`)
    }
  }
  assert.ok(rows > 10, `only ${rows} marks on a row of their own`)
})

test('on a full page a number too long for one line stands in two, and its mark under both', () => {
  const shown = ['2250 millones de tazas', '172,8 millones de sacos de 60 kg', '95 mg', '90-96 °C'], facts = shown.map((display, i) => ({ id: `f${i + 1}`, display, text: display, status: 'unsourced', source: { kind: 'none' } }))
  const content = { v: 1, title: 'El café', keyMessage: 'Del grano a la taza', lang: 'es', facts, sections: [{ id: 't', kind: 'title', data: {} }, { id: 's', kind: 'stat', heading: 'En cifras', data: { items: facts.map(({ id }) => ({ label: 'Cada año', value: { fact: id } })) } }, ...[1, 2, 3, 4].map((n) => ({ id: `p${n}`, kind: 'process', heading: 'Paso a paso', data: { steps: ['Cultivar', 'Cosechar', 'Tostar', 'Servir'].map((label) => ({ label, note: 'Paso a paso, con cuidado y a mano, como siempre' })) } }))], variants: [] }
  let two = 0
  for (const styleId of THEME_IDS) for (const layout of ['stack', 'grid', 'bands']) {
    const { operations } = compile(content, { styleId, layout, frame: 'portrait', origin: { x: 0, y: 0 }, seed: 1 }), part = (slot, index) => operations.find((op) => op.style?.part?.section === 's' && op.style.part.slot === slot && op.style.part.index === index)
    const value = part('value', 1), style = { family: value.style.fontFamily, size: value.style.fontSize, weight: value.style.fontWeight, tracking: value.style.letterSpacing ?? 0 }
    if (measureText(value.text, style, value.width).lines < 2) continue
    two += 1
    assert.ok(value.height >= 2 * value.style.fontSize * 1.05, `${styleId}, ${layout}: ${value.height} for ${value.style.fontSize}`)
  }
  assert.ok(two > 0, 'no such number was drawn')
})
