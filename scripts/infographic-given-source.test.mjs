// Where a number comes from, said in words: read by our own code where the sentence is plain, in six languages, and left to the agent
// where it is not. What is read is only what was said, and a mark is no place for it.
import assert from 'node:assert/strict'
import test from 'node:test'
import { linkOf, noSourceName, numbersNamed, sourceAs, sourceName, sourceSaid, withSource, wordsInMarks } from '../web/app/server/infographics/given-source.mjs'

const fact = (id, display, text) => ({ id, display, text, status: 'unsourced', source: { kind: 'none' } })
const page = { facts: [fact('f1', '10,000', 'Average gallons wasted per household annually'), fact('f2', '1 trillion', 'Gallons wasted nationwide annually'), fact('f3', '10%', 'Homes with leaks wasting 90+ gallons daily'), fact('f4', '10%', 'Average water bill savings after repairs')], sections: [{ id: 'foot', kind: 'footer', data: { sources: false } }] }
const one = { facts: [page.facts[0]], sections: [] }
const EVERY = 'f1,f2,f3,f4'
const read = (words, { told = false, of = page } = {}) => { const said = sourceSaid(words, of, { told }); return said && [said.ids.slice().sort().join(), sourceName(said.source), said.source.kind === 'url' ? said.source.ref : null] }

for (const [words, ids, name, url = null] of [
  ['The numbers come from EPA WaterSense, Fix a Leak Week: https://www.epa.gov/watersense/fix-leak-week', EVERY, 'EPA WaterSense, Fix a Leak Week', 'https://www.epa.gov/watersense/fix-leak-week'],
  ['These numbers are from [EPA WaterSense](https://www.epa.gov/watersense).', EVERY, 'EPA WaterSense', 'https://www.epa.gov/watersense'],
  ['the 10,000 is from the US Census Bureau', 'f1', 'US Census Bureau'],
  ['The 10,000 gallons come from EPA, thanks!', 'f1', 'EPA'],
  ['The 10,000 and the 1 trillion are from EPA (https://www.epa.gov/x).', 'f1,f2', 'EPA', 'https://www.epa.gov/x'],
  ['all four numbers come from Eurostat', EVERY, 'Eurostat'],
  ['the numbers come from the Ministry of Health', EVERY, 'Ministry of Health'],
  ['The numbers come from Stanford University.', EVERY, 'Stanford University'],
  ['The source for all numbers is the U.S. Geological Survey', EVERY, 'U.S. Geological Survey'],
  ['Los números vienen de la OMS, Informe Mundial 2023: https://www.who.int/es/x', EVERY, 'OMS, Informe Mundial 2023', 'https://www.who.int/es/x'],
  ['el 10,000 viene del INE', 'f1', 'INE'],
  ["Les chiffres viennent de l'ADEME : https://ademe.fr/eau", EVERY, 'ADEME', 'https://ademe.fr/eau'],
  ["le 10,000 vient de l'INSEE", 'f1', 'INSEE'],
  ['Die Zahlen stammen vom Umweltbundesamt: https://www.umweltbundesamt.de/wasser', EVERY, 'Umweltbundesamt', 'https://www.umweltbundesamt.de/wasser'],
  ['die 10,000 kommt von der EPA', 'f1', 'EPA'],
  ['Todos os dados vêm do IBGE, Censo 2022', EVERY, 'IBGE, Censo 2022'],
  ["I numeri vengono dall'ISTAT", EVERY, 'ISTAT'],
]) test(`read as it was said: ${words}`, () => assert.deepEqual(read(words), [ids, name, url]))

test('an address that is not http or https is words, not a link', () => {
  assert.equal(read('The numbers come from ftp://data.example.org/x'), null, 'the agent reads it')
  assert.equal(linkOf('javascript:alert(1)'), null)
  assert.equal(linkOf('https://me:secret@example.org/'), null)
  assert.deepEqual(sourceAs({ name: 'EPA', url: 'ftp://x.org/a' }), { kind: 'document', ref: 'EPA, ftp://x.org/a', title: 'EPA, ftp://x.org/a' })
  assert.equal(sourceAs({}), null)
})
for (const words of ["They're from EPA WaterSense", 'Source: EPA WaterSense', 'all of them come from EPA WaterSense', 'vienen de EPA WaterSense', 'ils viennent de EPA WaterSense', 'Quelle: EPA WaterSense', 'sie stammen von EPA WaterSense', 'eles vêm da EPA WaterSense', 'vengono da EPA WaterSense'])
  test(`"${words}" is about the numbers only where they were just spoken of`, () => {
    assert.deepEqual(read(words, { told: true }), [EVERY, 'EPA WaterSense', null])
    assert.equal(read(words), null)
  })
test('"it" is one number: read where there is one', () => {
  assert.deepEqual(read('It comes from EPA', { told: true, of: one }), ['f1', 'EPA', null])
  assert.equal(read('It comes from EPA', { told: true }), null)
})
for (const words of ['the 10% is from EPA', 'all three numbers come from EPA', 'the other numbers come from EPA', 'Everything but the 10,000 comes from EPA', 'the 12,000 is from EPA', 'the 10,000 is from EPA and the 1 trillion is from USGS', 'The numbers are from EPA and make the title blue', 'The numbers are from EPA. Make it blue',
  'Do the numbers come from EPA?', 'the numbers come from the internet', 'the numbers came from us', 'the numbers come from the attached report', 'the numbers are wrong', 'all four numbers come from Le Monde', 'Fuente: EPA', 'sources: EPA, USGS', 'the numbers come from EPA and NOAA', 'THE NUMBERS COME FROM THE EPA', 'The numbers come from https://x.org/a"b', 'The numbers come from NOAA <b', 'The numbers come from https://a.org/1 and https://b.org/2', 'The numbers come from https://me:secret@example.org/x', 'draw a poster about leaks from EPA', 'use them as they are', 'take them out'])
  test(`left to the agent: ${words}`, () => assert.equal(read(words, { told: true }), null))

test('the facts take the source, a yes given before goes, the others stay, and the foot lists sources again', () => {
  const was = { ...page, facts: page.facts.map((each) => ({ ...each, approved: true })) }, next = withSource(was, ['f1'], sourceAs({ name: 'EPA', url: 'https://www.epa.gov' }))
  assert.deepEqual(next.facts[0], { ...page.facts[0], status: 'sourced', source: { kind: 'url', ref: 'https://www.epa.gov/', title: 'EPA' } })
  assert.deepEqual(next.facts[1], was.facts[1])
  assert.deepEqual(next.sections[0].data, {})
  assert.equal(was.facts[0].status, 'unsourced')
})
test('a number is named as it is printed or by its id, and never by guessing', () => {
  assert.deepEqual(numbersNamed(page, ['10,000', 'f3']), { ids: ['f1', 'f3'] })
  assert.deepEqual(numbersNamed(page, ['10%']), { wrong: '10%', several: true, like: [page.facts[2], page.facts[3]] })
  // the number alone, where one number of the page is it
  const long = { ...page, facts: [fact('a', '10,000 gallons per year', 'Wasted in a home'), fact('b', '3,000 gallons per year', 'Wasted by a faucet'), fact('c', '14%', 'Of indoor use'), fact('d', '14 days', 'Until it is mended')] }
  assert.deepEqual(numbersNamed(long, ['10,000', '3,000']), { ids: ['a', 'b'] })
  for (const no of ['000', '10', '14', '3']) assert.equal(numbersNamed(long, [no]).wrong, no)
  assert.deepEqual(read('the 10,000 is from EPA', { of: long }), ['a', 'EPA', null])
  assert.deepEqual(read('the 10,000 gallons are from EPA', { of: long }), ['a', 'EPA', null])
  assert.deepEqual(read('the 14% is from EPA', { of: long }), ['c', 'EPA', null])
  assert.deepEqual(read('the 14 days are from EPA', { of: long }), ['d', 'EPA', null])
  for (const words of ['the 14 is from EPA', 'the $10,000 is from EPA', 'the 10 is from EPA', 'the 30,000 is from EPA', 'the 10,000 is from EPA and all the rest from USGS']) assert.equal(read(words, { told: true, of: long }), null, words)
  assert.deepEqual(numbersNamed(page, ['99']), { wrong: '99', several: false, like: page.facts })
})
test('a mark takes one of our own words or goes; a source, or anything else, is no word for it', () => {
  const note = (id, text, slot = 'flag') => ({ options: { id, text, sbPart: { kind: 'stat', slot } } })
  const before = [note('m', 'No source yet'), note('t', 'Leaks', 'heading'), note('a', 'Water', 'label'), note('b', 'Money', 'label')]
  const now = (text, rest = before.slice(1)) => wordsInMarks(before, [note('m', text), ...rest])
  assert.deepEqual(now('EPA WaterSense, Fix a Leak Week: https://www.epa.gov'), ['EPA WaterSense, Fix a Leak Week: https://www.epa.gov'])
  assert.deepEqual(now('EPA'), ['EPA'])
  assert.deepEqual(now('Aún sin fuente'), [])
  assert.deepEqual(now(''), [])
  assert.deepEqual(wordsInMarks(before, before.slice(1)), [])
  const translated = [note('t', 'Lekken', 'heading'), note('a', 'Water NL', 'label'), note('b', 'Geld', 'label')]
  assert.deepEqual(now('Nog geen bron', translated), [], 'a whole slate put into another language')
  assert.deepEqual(now('Bron: https://www.epa.gov', translated), ['Bron: https://www.epa.gov'])
})

// Played by team-reader on 2027-01-02: what names nobody one could look up, an exception, a doubt and a second source are never taken by our own code.
const NONE = {
  en: ['from 2020', 'from last year', 'from January 2024', 'from 2019 to 2023', 'from Spain', 'from New York', 'from the US', 'from memory', 'from my head', 'from the top of my head', 'from different years', 'from an old draft', 'from the GDP', 'from ChatGPT', 'from our own survey', 'from EPA, I think', 'from EPA; the title is wrong', 'from EPA but the 90 is mine', 'from EPA except the 90', 'from EPA 90', 'from EPA, the other ones from the IPCC', 'from EPA, maybe', 'from everywhere', 'not from EPA'].map((end) => `the numbers are ${end}`),
  es: ['son de 2020', 'son de ejemplo', 'son de prueba', 'son de mentira', 'son del año pasado', 'son de color azul', 'son del PIB', 'son del INE', 'vienen de España'].map((end) => `los números ${end}`).concat('la fuente de los números es demasiado grande', 'la fuente de los números es Times New Roman', 'la fuente de los números es IBM Plex Sans'),
  fr: ['sont de 2020', 'sont des estimations', 'sont des exemples', 'sont des faux', 'sont de bonne qualité', 'viennent de changer', 'sont du PIB'].map((end) => `les chiffres ${end}`),
  de: ['sind aus dem Jahr 2020', 'sind von gestern', 'sind aus der Luft gegriffen', 'stammen aus Büchern und Zeitungen', 'kommen aus dem Internet', 'stammen aus Erfahrung'].map((end) => `die Zahlen ${end}`),
  pt: ['são de exemplo', 'são de teste', 'são da minha cabeça', 'são do ano passado'].map((end) => `os números ${end}`).concat('a fonte dos números é Arial'),
  it: ['sono da verificare', 'sono da controllare', 'sono da togliere', 'sono del 2020'].map((end) => `i numeri ${end}`),
}
for (const [lang, list] of Object.entries(NONE)) test(`what is no source, or not one, is left to the agent (${lang})`, () => {
  const of = { ...page, facts: [...page.facts, fact('f5', '90', 'Gallons a day')] }
  assert.deepEqual(list.flatMap((words) => [false, true].filter((told) => read(words, { told, of })).map(() => words)), [])
})
test('from the agent too a year, a memory or an example is no source; a name or an address is', () => {
  for (const name of ['2020', 'last year', 'January 2024', 'memory', 'my head', 'the internet', 'año pasado', 'Beispiele', 'estimations']) assert.ok(noSourceName({ name }), name)
  for (const name of ['EPA', 'Le Monde', 'our customer survey', 'Annual report 2020', 'The Year of the Oceans']) assert.equal(noSourceName({ name }), null, name)
  assert.equal(noSourceName({ url: 'https://www.epa.gov' }), null)
})
