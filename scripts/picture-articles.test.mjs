// The picture of a thing as Wikipedia's own article shows it (web/app/server/pictures/articles.mjs), for a drawing nobody looks
// at first: which articles, which pictures, which licenses, and how it is asked for.
//   - the word must be the article's subject; nothing about people, the body, illness, violence, sex, drugs, flags, parties or logos
//   - public domain, CC0 and CC BY only, and CC BY only with its author, whose name and license stay with the picture
//   - one request for all words; told to wait, it waits; only the words go out
// Every answer here is a stand-in in Wikipedia's, Wikidata's and Commons' own shape (read live 2026-12-24). No test reaches the network.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/picture-articles.test.mjs
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { layoutOfNodes } from '../web/app/imports/api/common/slate-layout-core.mjs'
import { wearStyle } from '../web/app/imports/ui/components/presentations/presentationBake.mjs'
import { sanitizeLayout } from '../web/app/server/methods/presentationRequest.mjs'
import { mayGoOut } from '../web/app/server/pictures/words.mjs'
import { articleOf, fileRecord, findArticles, heldSubject, licenseOf } from '../web/app/server/pictures/articles.mjs'
import { createPictureSearch } from '../web/app/server/pictures/search.mjs'
import { heldPicture, heldTopic } from '../web/app/server/pictures/safety.mjs'
import { PICTURE_CREDITS_ID, pictureCreditFollow, pictureCreditOperations, pictureCreditWords } from '../web/app/imports/api/common/picture-credit-note.mjs'
import { makeExecWorld } from './exec-test-world.mjs'
import { applyPlanToJSON, summarizeSlate } from 'slateboxjs/operations'
import { revertToOriginal, takeOffStyle } from '../web/app/imports/ui/components/presentations/presentationBake.mjs'
import { citeFromText, citeWithPicture, creditLine, creditText, pictureCreditOf, withoutPictureCredits } from '../web/app/imports/api/common/picture-credit.mjs'

const BY = 'https://creativecommons.org/licenses/by/2.0'
const page = (title, more = {}) => ({ pageid: 1, ns: 0, title, description: 'Dog breed', pageprops: { wikibase_item: `Q-${title}` }, pageimage: `${title.replaceAll(' ', '_')}.jpg`, categories: [{ title: 'Category:Dog breeds' }], ...more })
const values = (meta) => Object.fromEntries(Object.entries(meta).map(([key, value]) => [key, { value }]))
let id = 100
const file = (name, { mime = 'image/jpeg', width = 2000, height = 1500, ...meta } = {}) => ({
  pageid: id += 1, title: `File:${name}`, imageinfo: [{
    mime, width, height, url: `https://upload.wikimedia.org/a/${encodeURIComponent(name)}`, thumburl: `https://thumb.wikimedia.org/thumb/960px-${encodeURIComponent(name)}`, descriptionurl: `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(name)}`,
    extmetadata: values({ License: 'cc-by-2.0', LicenseUrl: BY, Artist: '<a href="//x">Ada Painter</a>', ImageDescription: 'A dog on the grass', Categories: 'Flickr images reviewed by FlickreviewR|Dogs on grass', Restrictions: '', ...meta }),
  }],
})
const ARTICLE = { title: 'Beagle', lead: 'Beagle.jpg', words: ['beagle'] }

// pages: Wikipedia's articles; items: Wikidata's claims by title; files: Commons'; media: an article's pictures in its order
function world({ pages = [], redirects = [], items = {}, files = [], media = {}, fail = {} } = {}) {
  const asked = []
  const json = (url) => {
    const at = new URL(url), titles = (at.searchParams.get('titles') ?? '').split('|')
    if (fail[at.hostname]) throw fail[at.hostname]
    if (at.hostname === 'www.wikidata.org') return { entities: Object.fromEntries(at.searchParams.get('ids').split('|').map((one) => [one, { claims: items[one.slice(2)] ?? { P279: [] } }])) }
    if (at.hostname === 'commons.wikimedia.org') return { query: { pages: titles.map((title) => files.find((one) => one.title === title) ?? { title, missing: true }) } }
    if (at.pathname.startsWith('/api/rest_v1/')) return { items: (media[decodeURIComponent(at.pathname.split('/').pop()).replaceAll('_', ' ')] ?? []).map((name) => ({ type: 'image', title: `File:${name}` })) }
    const up = (title) => title[0].toUpperCase() + title.slice(1), sent = titles.map((title) => redirects.find((one) => one.from === up(title))?.to ?? up(title))
    return { query: { normalized: titles.map((from) => ({ from, to: up(from) })), redirects, pages: sent.map((title) => pages.find((one) => one.title === title) ?? { title, missing: true }) } }
  }
  const fetch = async (url, options) => {
    asked.push({ url, ...options })
    // as the server's own fetch does: only where this request may go
    if (!options.hosts.includes(new URL(url).hostname)) throw new Error('This address is not allowed.')
    if (new URL(url).hostname === 'thumb.wikimedia.org') return { bytes: Buffer.from('picture') }
    return { bytes: Buffer.from(JSON.stringify(json(url))) }
  }
  const logs = []
  const search = (deps = {}) => createPictureSearch({ fetch, articles: () => true, log: (line) => logs.push(line), shrink: async () => 'data:', clean: async (bytes, credit) => ({ bytes, credit, width: 960, height: 720, type: 'image/jpeg', ext: 'jpg' }), ...deps })
  return { asked, logs, search, ctx: { json: async (url) => { asked.push({ url }); return json(url) } } }
}
const one = async (query, given) => (await findArticles([query], world(given).ctx)).get(query)

test('the word must be the article\'s subject', () => {
  const is = (query, given, redirect) => Boolean(articleOf(query, given, redirect))
  assert.ok(is('beagle', page('Beagle'))); assert.ok(is('a photo of beagles', page('Beagle')))
  assert.ok(is('burger', page('Hamburger'), { from: 'Burger', to: 'Hamburger' })); assert.ok(is('sunflower', page('Common sunflower'), { to: 'Common sunflower' }))
  assert.ok(!is('mercury', page('Mercury', { pageprops: { disambiguation: '' } })), 'a page that lists meanings')
  assert.ok(!is('mercury', page('Venus'), { to: 'Venus' }), 'another thing')
  assert.ok(!is('maple leaf', page('Maple'), { to: 'Maple', tofragment: 'Leaves' }), 'a part of another article')
  assert.ok(!is('good boy', page('Dog'), { to: 'Dog' }), 'a nickname'); assert.ok(!is('beagle puppy', page('Beagle')), 'less than was asked')
  assert.ok(!is('beagle', { title: 'Beagle', missing: true })); assert.ok(!is('beagle', page('Beagle', { description: undefined })), 'nothing is known about it')
  assert.ok(!is('beagle', page('Beagle', { ns: 14 })))
})

test('no picture for people, the body, illness, violence, sex, drugs, signs of a country, a party or a company', () => {
  const held = (title, description, ...categories) => heldTopic({ title, description, categories })
  assert.ok(held('Tiananmen Square', 'Public square in Beijing, China', 'National squares'), 'a public square: its flags, its portraits, what happened there')
  assert.ok(!held('Square', 'Shape with four equal sides'))
  assert.ok(held('Shower', 'Place in which a person bathes under a spray of water', 'Bathing', 'Bathrooms', 'Hygiene')); assert.ok(held('Sauna', 'Room for dry or wet heat sessions'))
  for (const [title, description, ...categories] of [
    ['Teacher', 'Person who helps others to acquire knowledge'], ['Albert Einstein', 'German-born physicist', '1879 births', '1955 deaths'], ['Romani people', 'Ethnic group', 'Ethnic groups in Europe'],
    ['Heart', 'Organ found in most animals', 'Organs (anatomy)'], ['Influenza', 'Infectious disease', 'Airborne diseases'], ['Wheelchair', 'Chair with wheels', 'Disability'],
    ['Handgun', 'Short-barrelled firearm'], ['Battle of Hastings', '1066 battle'], ['Guillotine', 'Apparatus for execution'], ['Suicide', 'Intentional act'],
    ['Condom', 'Barrier device', 'Contraception for males'], ['Cocaine', 'Stimulant drug'], ['Beer', 'Alcoholic drink'], ['Cigarette', 'Small roll of tobacco'],
    ['Flag of France', 'National flag'], ['Democratic Party (United States)', 'American political party'], ['Nike, Inc.', 'American company'], ['Swastika', 'Ancient symbol', 'Nazi symbolism'],
    ['Kashmir', 'Disputed territory in South Asia'], ['Jesus', 'Central figure of Christianity', 'Prophets in Christianity'],
  ]) assert.ok(held(title, description, ...categories), title)
  for (const [title, description, ...categories] of [
    ['Beagle', 'Breed of small scent hound', 'Dog breeds', 'Hunting with hounds'], ['Coffee', 'Brewed beverage', 'Non-alcoholic drinks', 'Herbal and fungal stimulants'], ['Bus', 'Large road vehicle for transporting people', 'Buses'],
    ['Rose', 'Genus of flowering plants', 'National symbols of the United States', 'Symbols of New York (state)', 'Plants used in traditional Chinese medicine'], ['Factory', 'Facility where goods are made', 'Industrial Revolution'],
    ['Plant cell', 'Type of eukaryotic cell present in green plants', 'Plant anatomy'], ['Volcano', 'Rupture in a planet\'s crust', 'Geological hazards'],
  ]) assert.ok(!held(title, description, ...categories), title)
  // and what Wikidata knows: born, an occupation, an anatomist's name, an illness's code; a human, a flag, a party
  const is = (...ids) => ids.map((one) => ({ mainsnak: { datavalue: { value: { id: one } } } }))
  for (const claims of [{ P569: [{}] }, { P106: [{}] }, { P1323: [{}] }, { P494: [{}] }, { P267: [{}] }, { P31: is('Q5') }, { P31: is('Q1', 'Q7278') }, { P279: is('Q14660') }, { P31: is('Q174782') }]) assert.ok(heldSubject({ claims }), JSON.stringify(claims))
  assert.ok(!heldSubject({ claims: { P31: is('Q55983715'), P279: is('Q39201') } }))
  assert.ok(heldSubject(undefined), 'nothing known is not nothing to hold'); assert.ok(heldSubject({ missing: '' }))
})

test('licenses: public domain, CC0 and CC BY; nothing under share-alike, and nothing unclear', () => {
  const of = (License, LicenseUrl) => licenseOf(values({ License, LicenseUrl }))?.name ?? null
  assert.deepEqual([of('pd'), of('cc0'), of('cc-by-2.0', BY), of('cc-by-3.0-nl', 'http://creativecommons.org/licenses/by/3.0/nl/deed.en')], ['Public domain', 'CC0 1.0', 'CC BY 2.0', 'CC BY 3.0 NL'])
  for (const [name, at] of [['cc-by-sa-4.0', 'https://creativecommons.org/licenses/by-sa/4.0'], ['cc-by-sa-2.0-de', BY], ['gfdl', ''], ['cc-by-nc-2.0', BY], ['cc-by-nd-2.0', BY], ['', ''], [undefined, undefined], ['cc-by-2.0', ''], ['cc-by-4.0', BY], ['cc-by-2.0', 'https://example.org/licenses/by/2.0']]) assert.equal(of(name, at), null, String(name))
})

test('pictures: still photographs and drawings of the thing, with a maker where the license asks for one', () => {
  const may = (name, more) => Boolean(fileRecord(file(name, more), ARTICLE))
  assert.ok(may('Beagle.jpg')); assert.ok(!may('Anything 123.jpg'), 'the lead picture must say it somewhere too'); assert.ok(may('Anything 123.jpg', { ImageDescription: 'Beagle' })); assert.ok(may('Anything 123.jpg', { Categories: 'Beagles in Kent' }), 'filed there, and its description is English'); assert.ok(may('Beagle.svg', { mime: 'image/svg+xml' }))
  for (const [name, more] of [
    ['Beagle.gif', { mime: 'image/gif' }], ['Beagle.webm', { mime: 'video/webm' }], ['Beagle.tiff', { mime: 'image/tiff' }], ['Beagle.jpg', { width: 200, height: 150 }], ['Beagle.jpg', { width: 4000, height: 900 }],
    ['Beagle.jpg', { Artist: '' }], ['Beagle.jpg', { Artist: 'Unknown author' }], ['Beagle.jpg', { License: 'cc-by-sa-3.0' }], ['Beagle.jpg', { Restrictions: 'trademarked' }], ['Beagle.jpg', { Restrictions: 'personality' }],
    ['Beagle.jpg', { Categories: 'Beagle (dog)|Women with dogs' }], ['Beagle.jpg', { ImageDescription: 'The boys and I took our beagle out' }], ['Beagle.jpg', { ImageDescription: 'Two girls and a beagle' }],
    ['Beagle skeleton.jpg', {}], ['Dead beagle.jpg', {}], ['Beagle world map.svg', { mime: 'image/svg+xml' }], ['Kennel club logo.svg', { mime: 'image/svg+xml' }], ['Beagle.jpg', { Categories: 'Satellite pictures of deltas' }], ['Beagle montage.jpg', {}],
  ]) assert.ok(!may(name, more), `${name} ${JSON.stringify(more)}`)
  // public domain needs no maker
  assert.ok(may('Beagle.jpg', { License: 'pd', LicenseUrl: '', Artist: '' }))
  assert.equal(heldPicture({ name: 'Rose garden' }), null)
  assert.equal(heldPicture({ name: 'Endpoint of the Colorado River', about: 'A satellite image of the Colorado River delta in Mexico', categories: ['Rivers'] }), 'not the thing')
  assert.equal(heldPicture({ name: 'Repairing shower stall with grout applicator', categories: ['Showers', 'Repairing'] }), 'held')
  assert.equal(heldPicture({ name: 'Rocket launch', about: 'A rocket on its way to the International Space Station', categories: ['Rockets'] }), null)
})

test('a lead picture whose words these rules cannot read, or that name another thing, is not taken', () => {
  // as Commons answered on 2026-12-24
  const lead = (name, title, more) => fileRecord(file(name, more), { title, lead: name, words: title.toLowerCase().split(' ') })
  assert.equal(lead('IMG Duschender.jpg', 'Shower', { ImageDescription: 'Mann duscht', Categories: 'CC-Zero|Self-published work' }), null)
  assert.equal(lead('ドラゴン桜直伝!! (87462615).jpg', 'Cash cow', { ImageDescription: 'IPods sold at Seven-Eleven (right between toothpaste and shampoo)!', Categories: 'Cosmetics|Displays for sale in Japan' }), null)
  assert.ok(lead('Pelikan Walvis Bay.jpg', 'Pelican', { ImageDescription: 'Pelican', Categories: 'Pelecanus onocrotalus in Namibia' }))
  // the refused words count in what the picture says, whatever its article is about
  for (const [name, about, categories] of [['Beagle.jpg', 'A beagle in the shower with soap', 'Beagles'], ['Beagle.jpg', 'A beagle', 'Beagles|Bathrooms in Kent'], ['Beagle with beer.jpg', 'A beagle', 'Beagles'], ['Beagle.jpg', 'A beagle beside a rifle', 'Beagles']]) assert.equal(lead(name, 'Beagle', { ImageDescription: about, Categories: categories }), null, `${name} ${about} ${categories}`)
  // not described, or described in another language only, even where a category names the thing
  for (const about of ['', 'Ein Tiger im Zoo von Leipzig', 'Tigre de Bengala en el zoo', 'トラ', 'Un tigre dans le zoo']) assert.equal(lead('Tiger.jpg', 'Tiger', { ImageDescription: about, Categories: 'Tigers' }), null, about)
  for (const about of ['Tiger', 'Tiger in Leipzig Zoo', 'Bengal at the edge of a lake']) assert.ok(lead('Tiger.jpg', 'Tiger', { ImageDescription: about, Categories: 'Tigers' }), about)
  assert.equal(lead('Frau mit Tiger.jpg', 'Tiger', { ImageDescription: '', Categories: 'Tigers' }), null, 'somebody, in another language')
})

test('only a few plain words go out, never a sentence of the slate, an address or a number', async () => {
  const w = world({ pages: [] }), pictures = w.search()
  for (const words of ['Maria Lopez leaves after the merger with Contoso in March', 'ada@example.org', 'https://example.org/plan', 'invoice 1234567']) {
    assert.equal((await pictures.articles([words])).get(words), null)
    assert.deepEqual(await pictures.search({ query: words, careful: true, strict: true, thumbnails: false }), { records: [], more: false })
  }
  assert.equal(w.asked.length, 0)
  // three words and forty letters are the most, and no name written as one
  for (const words of ['Great Wall of China', 'old red brick house', 'Maria Lopez', 'Maria', 'internationalization documentation office', 'a, b', '']) assert.equal((await pictures.articles([words])).get(words), null, words)
  assert.equal(w.asked.length, 0)
  for (const words of ['red brick house', 'lighthouse', 'Lighthouse', 'crème brûlée']) await pictures.articles([words])
  assert.equal(w.asked.length, 3, 'the same word is asked once')
  // typed by a person into a search box: as few words, one capital more; said to them, not swallowed
  for (const words of ['Great Wall of China', 'Maria Anna Lopez', 'ada@example.org']) await assert.rejects(pictures.search({ query: words, thumbnails: false }), { code: 'invalid', message: /one to three plain words/ })
  assert.equal(w.asked.length, 3); assert.ok(mayGoOut('Eiffel Tower', { typed: true }) && !mayGoOut('Eiffel Tower'))
  // a sentence in a script without spaces is no word, and a code, a date or a telephone number is no thing to look for
  for (const words of ['我們公司明年要裁掉三十個人', '来年の予算を減らします', '4821', 'room 1204', '12 34 56']) assert.ok(!mayGoOut(words, { typed: true }) && !mayGoOut(words), words)
  for (const words of ['灯塔', 'แมว', '3 dogs', '1920s car']) assert.ok(mayGoOut(words, { typed: true }) && !mayGoOut(words), words)
  assert.ok(mayGoOut('собака') && mayGoOut('café'))
})

test('the background\'s picture is used with the slate it is for, as it was searched for', () => {
  const picker = readFileSync(new URL('../web/app/imports/ui/components/slate/StyleBackground.jsx', import.meta.url), 'utf8')
  assert.match(picker, /images\.use, \{ id: item\.id, shareId: slateHere\(\) \}/)
})

test('an article\'s first picture, or none: never another one of the same article', async () => {
  const lead = file('Beagle.jpg'), shared = file('Beagle.jpg', { License: 'cc-by-sa-3.0' }), next = file('Two beagles.jpg', { Categories: 'Beagle' })
  assert.deepEqual((({ title, by, source, license, hosts }) => [title, by, source, license.name, hosts])(await one('beagle', { pages: [page('Beagle')], files: [lead] })), ['Beagle', 'Ada Painter', 'Wikimedia Commons', 'CC BY 2.0', ['thumb.wikimedia.org', 'upload.wikimedia.org']])
  const w = world({ pages: [page('Beagle')], files: [shared, next], media: { Beagle: ['Beagle.jpg', 'Two beagles.jpg'] } })
  assert.equal((await w.search().articles(['beagle'])).get('beagle'), null); assert.equal(w.asked.length, 3, 'nothing more is asked')
  assert.equal(await one('beagle', { pages: [page('Beagle')], files: [lead], items: { Beagle: { P569: [{}] } } }), null, 'held by what Wikidata knows')
  assert.equal(await one('beagle', { pages: [] }), null); assert.equal(await one('File:Beagle.jpg|x', { pages: [page('Beagle')], files: [lead] }), null)
})

test('all words of a drawing go out in one request, with nothing about who asked, and are not asked again', async () => {
  const names = ['Beagle', 'Poodle', 'Pug', 'Irish setter'], w = world({ pages: names.map((name) => page(name)), files: names.map((name) => file(`${name}.jpg`)) }), pictures = w.search()
  const found = await pictures.articles(['beagle', 'poodle', 'pug', 'irish setter', 'nude'])
  assert.deepEqual([...found.values()].map((record) => record?.title ?? null), [...names, null])
  assert.deepEqual(w.asked.map(({ url }) => new URL(url).hostname), ['en.wikipedia.org', 'www.wikidata.org', 'commons.wikimedia.org'])
  assert.ok(!w.asked.some(({ url }) => /nude/.test(url)), 'words that are not offered are not sent')
  assert.ok(w.asked.every((request) => !request.bearer && request.hosts.length === 3))
  await pictures.articles(['pug', 'Beagle']); assert.equal(w.asked.length, 3)
  // the picture is copied by its id, from Wikimedia alone, and only one this server found itself
  const { credit } = await pictures.take(found.get('beagle').id, { careful: true })
  assert.deepEqual([credit.by, credit.license, credit.licenseUrl], ['Ada Painter', 'CC BY 2.0', BY]); assert.deepEqual(w.asked.at(-1).hosts, ['thumb.wikimedia.org', 'upload.wikimedia.org'])
  await assert.rejects(pictures.take('wiki:999999'), { code: 'invalid' })
})

test('off, down or told to wait, there is no article picture, and nobody hears of an error', async () => {
  const given = { pages: [page('Beagle')], files: [file('Beagle.jpg')] }
  const off = world(given); assert.equal((await off.search({ articles: undefined }).articles(['beagle'])).get('beagle'), null); assert.equal(off.asked.length, 0)
  let clock = Date.UTC(2026, 11, 24)
  const told = world({ ...given, fail: { 'en.wikipedia.org': Object.assign(new Error('The address answered 429.'), { status: 429, retryAfter: 300 }) } }), pictures = told.search({ now: () => clock })
  assert.equal((await pictures.articles(['beagle'])).get('beagle'), null); assert.equal(told.asked.length, 1)
  clock += 200_000; await pictures.articles(['beagle']); assert.equal(told.asked.length, 1, 'left alone for as long as it asked')
  clock += 120_000; await pictures.articles(['beagle']); assert.equal(told.asked.length, 2)
  assert.ok(told.logs.every((line) => !/beagle/i.test(line)), 'the words are not logged')
})

test('the credit names the maker and the license with its address, and says the picture was resized, however long the title is', () => {
  const credit = { title: 'Beagle', by: 'Ada Painter', source: 'Wikimedia Commons', page: 'https://commons.wikimedia.org/wiki/File:Beagle.jpg', license: 'CC BY 2.0', licenseUrl: BY }
  assert.equal(creditLine(credit), `Beagle, Ada Painter. Wikimedia Commons. CC BY 2.0 (${BY}), resized.`)
  const long = creditLine({ ...credit, title: 'x'.repeat(400), by: `${'y'.repeat(80)} Painter` })
  assert.ok(long.length <= 300 && long.includes(' Painter. ') && long.includes(BY), long)
  const options = { image: '/files/k.jpg', cite: citeWithPicture(null, '/files/k.jpg', credit) }
  assert.deepEqual(pictureCreditOf(options), { line: creditLine(credit), page: credit.page, source: 'Wikimedia Commons', license: 'CC BY 2.0' })
  // and as a presentation keeps it, and a slate made of one
  assert.deepEqual(pictureCreditOf({ image: '/files/k.jpg', cite: citeFromText('/files/k.jpg', creditText(credit)) }), pictureCreditOf(options))
  assert.equal(creditLine({ title: 'Bridge', by: 'Ada', source: 'The Met', license: 'CC0 1.0', licenseUrl: 'x' }), 'Bridge, Ada. The Met. CC0 1.0.')
})

test('who made a CC BY picture stands on the slate itself: one small locked note, kept in line with the pictures', () => {
  const credit = (more) => ({ title: 'Beagle', by: 'Ada Painter', source: 'Wikimedia Commons', page: 'https://commons.wikimedia.org/?curid=1', license: 'CC BY 2.0', licenseUrl: BY, ...more })
  const note = (key, given, y = 100) => ({ options: { id: key, text: key, x: 100, y, xPos: 100, yPos: y, width: 200, height: 100, ...(given && { image: `/files/${key}.jpg`, cite: citeWithPicture(null, `/files/${key}.jpg`, given) }) } })
  const free = note('b', credit({ license: 'Public domain' }), 300), asks = note('a', credit())
  assert.deepEqual([pictureCreditWords([free]), pictureCreditOperations([free])], ['', []], 'public domain asks for no name')
  assert.equal(pictureCreditWords([asks, free]), `Picture credits\nBeagle, Ada Painter. Wikimedia Commons. CC BY 2.0 (${BY}), resized. https://commons.wikimedia.org/?curid=1`)
  const second = note('c', credit({ title: 'Zebra', page: 'https://commons.wikimedia.org/?curid=2' }), 500)
  assert.notEqual(pictureCreditWords([asks, second]), pictureCreditWords([asks]), 'two pictures, two lines')
  assert.equal(pictureCreditWords([asks, second]), pictureCreditWords([second, asks]), 'two pages that hold the notes in another order agree on the words')
  const draw = (slate) => { const operations = pictureCreditOperations(slate.nodes); return operations.length ? applyPlanToJSON(slate, { message: 'x', operations }, { requireMatches: true }).slate : slate }
  const legend = (slate) => slate.nodes.map((one) => one.options).filter((o) => o.id === PICTURE_CREDITS_ID)
  let slate = draw({ options: { id: 's' }, nodes: [asks, free] })
  const [made] = legend(slate)
  assert.ok(made && made.isLocked && made.text.includes('Ada Painter') && (made.y ?? made.yPos) >= 440, JSON.stringify(made))
  assert.deepEqual(pictureCreditOperations(slate.nodes), [], 'nothing to change')
  slate = draw({ ...slate, nodes: [...slate.nodes, note('c', credit({ by: 'Bo', title: 'Pug' }), 600)] })
  assert.equal(legend(slate).length, 1); assert.match(legend(slate)[0].text, /Pug, Bo\./); assert.ok((legend(slate)[0].y ?? legend(slate)[0].yPos) >= 740 && legend(slate)[0].isLocked)
  slate = draw({ ...slate, nodes: slate.nodes.filter((one) => !['a', 'c'].includes(one.options.id)) })
  assert.deepEqual([legend(slate).length, slate.nodes.length], [0, 1], 'the pictures are gone, and so is their credit')
  assert.ok(summarizeSlate(slate))
  // after an edit: only when its words no longer fit the pictures, never because it or a note was moved
  const moved = draw({ options: { id: 's' }, nodes: [asks] }); moved.nodes[0].options.yPos = moved.nodes[0].options.y = 900
  assert.deepEqual(pictureCreditFollow(moved.nodes), []); assert.equal(pictureCreditFollow([asks]).length, 1); assert.ok(pictureCreditFollow(moved.nodes.slice(1)).some(({ kind }) => kind === 'delete_nodes')); assert.deepEqual(pictureCreditFollow([free]), [])
})

test('the credit note is no step of a presentation, keeps its look under a style, and is no note to an agent', () => {
  const given = { title: 'Beagle', by: 'Ada', source: 'Wikimedia Commons', page: 'https://commons.wikimedia.org/?curid=1', license: 'CC BY 2.0', licenseUrl: BY }
  const note = (key, x, image) => ({ options: { id: key, text: key, x, y: 100, xPos: x, yPos: 100, width: 200, height: 100, ...(image && { image: '/files/a.jpg', cite: citeWithPicture(null, '/files/a.jpg', given) }) }, relationships: { associations: [] } })
  const bare = { shareId: 'one', options: { id: 's', name: 'Dogs' }, nodes: [note('a', 100, true), note('b', 400), note('c', 700)] }
  const slate = applyPlanToJSON(bare, { message: 'x', operations: pictureCreditOperations(bare.nodes) }, { requireMatches: true }).slate
  const legend = (doc) => doc.nodes.map((one) => one.options).find((o) => o.id === PICTURE_CREDITS_ID)
  assert.deepEqual(layoutOfNodes(slate.nodes), layoutOfNodes(bare.nodes))
  assert.deepEqual(sanitizeLayout({ nodes: [{ nodeId: 'a', childrenNodes: [] }, { nodeId: PICTURE_CREDITS_ID, description: 'Ada' }] }).layout.nodes.map(({ nodeId }) => nodeId), ['a'])
  const { slate: worn, deck } = wearStyle(slate, { id: 'editorial' })
  assert.ok(!JSON.stringify(deck.steps.map(({ lit, own, nodeIds }) => [lit, own, nodeIds])).includes(PICTURE_CREDITS_ID))
  assert.deepEqual([legend(worn).fontSize, legend(worn).backgroundColor, legend(worn).width], [legend(slate).fontSize, legend(slate).backgroundColor, legend(slate).width])
  assert.ok(legend(worn).yPos > Math.max(...worn.nodes.map(({ options }) => options).filter(({ id }) => id !== PICTURE_CREDITS_ID && !worn.nodes.find((n) => n.options.id === id).options.styleRole).map((o) => (o.yPos ?? o.y) + o.height)), 'under the notes')
  assert.deepEqual([withoutPictureCredits(slate).nodes.length, withoutPictureCredits(bare) === bare], [3, true])
})

test('an agent reads a slate without its credit note, and its edit that takes the last credited picture away takes the credit too', async () => {
  const given = { title: 'Beagle', by: 'Ada', source: 'Wikimedia Commons', page: 'https://commons.wikimedia.org/?curid=1', license: 'CC BY 2.0', licenseUrl: BY }
  const nodes = ['a', 'b'].map((key, i) => ({ options: { id: key, text: key, xPos: i * 300, yPos: 0, width: 200, height: 100, ...(key === 'a' && { image: '/files/a.jpg', cite: citeWithPicture(null, '/files/a.jpg', given) }) }, relationships: { associations: [] } }))
  const { slate } = applyPlanToJSON({ options: { name: 'Dogs' }, nodes }, { message: 'x', operations: pictureCreditOperations(nodes) }, { requireMatches: true })
  const w = makeExecWorld()
  w.slates.push({ _id: 'slate-dogs', shareId: 'dogs', userId: 'owner', lastSaved: 1000, revision: 0, ...slate })
  const agent = { kind: 'agent', userId: 'owner', tokenId: 't', tokenName: 'Agent', scopes: ['slates:read', 'slates:write'] }
  const read = async (more) => (await w.registry.run(agent, 'slates.get', { shareId: 'dogs', ...more })).body
  const seen = await read(); assert.deepEqual([seen.nodeCount, seen.nodes.map(({ id: key }) => key), JSON.stringify(seen).includes('Picture credits')], [2, ['a', 'b'], false])
  assert.ok(JSON.stringify((await read({ include: 'full' })).document).includes('Picture credits'), 'a whole copy of the slate keeps who made its pictures')
  const edit = async (operations) => { const { status, body } = await w.registry.run(agent, 'slates.applyOperations', { shareId: 'dogs', expectedRevision: w.slates.find((s) => s.shareId === 'dogs').revision ?? 0, plan: { message: 'x', operations }, userMessage: 'please', mode: 'save' }); assert.ok(status < 300, JSON.stringify(body).slice(0, 300)); return w.slates.find((s) => s.shareId === 'dogs').nodes.map(({ options }) => options.id) }
  assert.deepEqual(await edit([{ kind: 'update_nodes', target: { ids: ['b'] }, changes: { text: 'Poodle' } }]), ['a', 'b', PICTURE_CREDITS_ID])
  assert.deepEqual(await edit([{ kind: 'delete_nodes', target: { ids: ['a'] } }]), ['b'])
})

test('the page asks who may edit when it writes the credits, not when the edit before it was made', () => {
  const canvas = readFileSync(new URL('../web/app/imports/ui/pages/Canvas.jsx', import.meta.url), 'utf8')
  assert.match(canvas, /keepPictureCredits\(\(\) => \(slate\.current === open && !accessLevel\.current\?\.isReadOnly && !accessLevel\.current\?\.isCommentOnly \? open : null\)\)/)
})

test('a slate that wears a presentation names who made its pictures itself, and no longer once they are gone', () => {
  const nodes = ['a', 'b', 'c'].map((id, k) => ({ options: { id, xPos: k * 300, yPos: 0, width: 200, height: 100, text: `Dog ${k}`, shape: 'rectangle' }, relationships: { associations: [] } }))
  const asks = { title: 'Beagle', by: 'Ada Painter', source: 'Wikimedia Commons', page: 'https://commons.wikimedia.org/?curid=1', license: 'CC BY 2.0', licenseUrl: 'https://creativecommons.org/licenses/by/2.0/' }
  const free = { ...asks, title: 'Terrier', source: 'Art Institute of Chicago', page: 'https://www.artic.edu/artworks/1', license: 'CC0 1.0', licenseUrl: '' }
  const wear = (slate, credit, style = 'editorial', at = '/files/k.jpg') => wearStyle(JSON.stringify(slate), style, { direction: { style: { id: style }, title: 'Dogs', steps: [{ layout: 'overview', nodeIds: ['a', 'b', 'c'], caption: 'All' }, { layout: 'split', nodeIds: ['a'], caption: 'One', image: { query: 'beagle', why: 'it', url: `https://files.example${at}`, source: 'search', credit } }] } }).slate
  const said = (slate) => slate.nodes.filter(({ options }) => options.id === PICTURE_CREDITS_ID).map(({ options }) => options.text)
  const line = `Picture credits\n${creditLine(asks)} ${asks.page}`
  const worn = wear({ options: { id: 's', name: 'Dogs' }, nodes }, creditText(asks))
  assert.deepEqual(said(worn), [line])
  const label = worn.nodes.at(-1).options
  assert.equal(label.isLocked, true)
  assert.ok(worn.nodes.slice(0, -1).every(({ options }) => options.yPos + options.height <= label.yPos), 'under everything')
  assert.deepEqual(said(wear(worn, creditText(asks), 'stage')), [line], 'another style: once, not twice')
  // another picture that asks for no name, the style taken off, the slate as it was: nothing left to say
  assert.deepEqual(said(wear(worn, creditText(free), 'editorial', '/files/other.jpg')), [])
  assert.deepEqual(said(revertToOriginal(worn).slate), [])
  const off = takeOffStyle(worn)
  assert.equal(off.nodes.some(({ options }) => options.image), false)
  assert.deepEqual(said(off), [])
  // a museum's asks for none, and what Google found names nobody
  for (const credit of [creditText(free), 'example.org · https://example.org/dog']) assert.deepEqual(said(wear({ options: { id: 's', name: 'Dogs' }, nodes }, credit)), [])
})
