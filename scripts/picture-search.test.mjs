// Public domain and CC0 pictures (web/app/server/pictures), in place of Google's Custom Search, which Google ends on 2027-01-01:
//   - only CC0 and public domain pictures ever come back, each with who made it, where it is from and its license
//   - the words alone leave this server; a picked picture is asked for by id, never by an address
//   - a source that is down or turns us away is left alone, and the others still answer
//   - what may be shown, and to whom, is scripts/picture-safety.test.mjs
//   - the credit goes on the note (cite) and into the file, and goes with the picture when it is replaced
// Every source here is a stand-in answering in its own real shape (read live 2026-12-21). No test reaches the network.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/picture-search.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { GOOGLE_PICTURES_END, openverseKeys, pictureSource } from '../web/app/server/pictures/choice.mjs'
import { GONE, MOST_WRITTEN, NOT_ALL_ANSWERED, NOT_ALL_ASKED, NOT_OFFERED, TOO_MANY, UNAVAILABLE, createPictureSearch } from '../web/app/server/pictures/search.mjs'
import { MUSEUM_NOTICE, OPENVERSE_NOTICE, SOURCES, aicRecord, cmaRecord, metRecord, openverseRecord } from '../web/app/server/pictures/sources.mjs'
import { plainText, searchWords } from '../web/app/server/pictures/words.mjs'
import { mayShow, unsafeSearch } from '../web/app/server/pictures/safety.mjs'
import { withFileCredit } from '../web/app/server/pictures/file-credit.mjs'
import { citeWithPicture, creditLine, hasPictureCredit, pictureCreditOf, roomForCredit } from '../web/app/imports/api/common/picture-credit.mjs'
import { imagePackage, picturePackages } from '../web/app/imports/api/common/note-style.mjs'
import { citesOf } from '../web/app/imports/api/common/infographics/model.mjs'
import '../web/app/imports/api/common/chat-intents/studio-rows.mjs'
import { matchChatIntent, guestIntentRefusal, intentForPerson, storedIntent } from '../web/app/imports/api/common/chat-intents/index.mjs'
import { matchPictures } from '../web/app/imports/api/common/chat-intents/pictures.mjs'
import { cleanPhoto } from '../web/app/server/common/photo-clean.mjs'
import { uploadKey, uploadKeyFor } from '../web/app/server/common/upload-keys.mjs'
import { principalFromToken } from '../web/app/server/actions/principal.mjs'
import { createSuggestionStore } from '../web/app/server/agents/suggestions.mjs'
import { makeExecWorld, memoryCollection } from './exec-test-world.mjs'
import { picturesOn } from './pictures-on.mjs'

// The museums' pictures have their own switch (design/parts.mjs): on here, as on a server that turned them on.
picturesOn()

const sharp = createRequire(new URL('../web/app/package.json', import.meta.url))('sharp')
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

const aicWork = (id, title, more = {}) => ({ id, title, image_id: `e966799b-97ee-1cc6-bd2f-${String(id).padStart(12, '0')}`, artist_title: 'Ada Painter', date_display: '1880', term_titles: ['seascapes'], is_public_domain: true, thumbnail: { width: 3000, height: 2000, alt_text: 'A tower by the sea' }, ...more })
const cmaWork = (id, title, more = {}) => ({ id, title, url: `https://clevelandart.org/art/${id}`, share_license_status: 'CC0', creation_date: '1929', type: 'Drawing', creators: [{ description: 'Edward Hopper (American, 1882–1967)' }], images: { web: { url: `https://openaccess-cdn.clevelandart.org/${id}/web.jpg`, width: '900', height: '600' }, print: { url: `https://openaccess-cdn.clevelandart.org/${id}/print.jpg`, width: '3400', height: '2267', filesize: '4000000' } }, ...more })
const metWork = (id, title, more = {}) => ({ objectID: id, title, isPublicDomain: true, primaryImage: `https://images.metmuseum.org/${id}/original.jpg`, primaryImageSmall: `https://images.metmuseum.org/${id}/web-large.jpg`, artistDisplayName: 'Henry Farrer', objectDate: '1880', objectURL: `https://www.metmuseum.org/art/collection/search/${id}`, tags: [{ term: 'Lighthouses' }], ...more })
const ovWork = (n, title, more = {}) => ({ id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, title, license: 'cc0', url: `https://live.staticflickr.com/${n}.jpg`, foreign_landing_url: `https://www.flickr.com/photos/x/${n}`, source: 'flickr', creator: 'Sam', mature: false, width: 4000, height: 3000, tags: [{ name: 'outdoors' }], ...more })

const refusal = (status) => Object.assign(new Error(`The address answered ${status}.`), { status })

// The sources answering as they do: { aic, cma, met, ov } are their works; fail[host] is a status they answer instead.
// said(url) are the limits a service states with its answer; memory and share as createPictureSearch takes them.
function world({ aic = [], cma = [], met = [], ov = null, fail = {}, limits, said = () => undefined, memory, share, used, metFor, slow = () => 0 } = {}) {
  const asked = []
  const turns = []
  let clock = Date.UTC(2026, 11, 21)
  const answer = (url) => {
    const at = new URL(url)
    if (fail[at.hostname]) throw refusal(fail[at.hostname])
    if (at.hostname === 'api.artic.edu') {
      if (at.pathname.endsWith('/search')) return { data: aic }
      return { data: aic.find((w) => at.pathname.endsWith(`/${w.id}`)) }
    }
    if (at.hostname === 'openaccess-api.clevelandart.org') return at.pathname.endsWith('/artworks/') ? { data: cma } : { data: cma.find((w) => at.pathname.endsWith(`/${w.id}`)) }
    if (at.hostname === 'collectionapi.metmuseum.org') {
      if (at.pathname.endsWith('/search')) return { objectIDs: metFor && !metFor.includes(at.searchParams.get('q')) ? [] : met.map((w) => w.objectID).slice(0, Number(at.searchParams.get('limit'))) }
      const work = met.find((w) => at.pathname.endsWith(`/${w.objectID}`))
      if (!work || work.gone) throw refusal(404)
      return work
    }
    if (at.hostname === 'api.openverse.org') return { results: ov }
    throw new Error(`nothing answers at ${url}`)
  }
  const search = createPictureSearch({
    now: () => clock,
    fetch: async (url, options) => {
      asked.push({ url, ...options })
      if (slow(url)) await new Promise((done) => { setTimeout(done, slow(url)) })
      if (options.accept === 'application/json') return { bytes: Buffer.from(JSON.stringify(answer(url))), contentType: 'application/json', rateLimits: said(url) }
      if (fail[new URL(url).hostname]) throw refusal(fail[new URL(url).hostname])
      // as Openverse does (tried live 2026-12-23)
      if (new URL(url).hostname === 'api.openverse.org' && !options.accept.includes('*/*')) throw refusal(406)
      return { bytes: Buffer.from(`picture ${url}`), contentType: 'image/jpeg', rateLimits: said(url) }
    },
    shrink: async (bytes, _side, options) => { turns.push(options.who); return `data:image/webp;base64,${bytes.toString('base64')}` },
    clean: async (bytes, _credit, options) => { turns.push(options.who); return ({ bytes, width: 1200, height: 800, type: 'image/jpeg', ext: 'jpg' }) },
    openverse: () => (ov ? { clientId: 'id', clientSecret: 'secret' } : null),
    openverseToken: async () => ({ token: 'token-1', expiresIn: 3600 }),
    memory, share, used,
  }, limits)
  return { search, asked, turns, fail, tick: (ms) => { clock += ms }, hosts: () => asked.map(({ url }) => new URL(url).hostname) }
}

// ---- which search a server uses ---------------------------------------------------------------

test('Google answers where a server has its keys, until 2027-01-01; then, and without keys, the open collections, where they are turned on', () => {
  const googleKeys = { apiKey: 'k', engineKey: 'cx' }
  assert.equal(new Date(GOOGLE_PICTURES_END).toISOString(), '2027-01-01T00:00:00.000Z')
  const at = (iso, more = {}) => pictureSource({ settings: { pictureSearch: { museums: true } }, googleKeys, now: Date.parse(iso), ...more })
  assert.equal(at('2026-12-31T23:59:59Z'), 'google')
  assert.equal(at('2027-01-01T00:00:00Z'), 'open', 'the day Google ends, with the keys still set')
  assert.equal(at('2026-12-21T00:00:00Z', { googleKeys: undefined }), 'open')
  assert.equal(at('2026-12-21T00:00:00Z', { googleKeys: { apiKey: '', engineKey: '' } }), 'open', 'the example settings\' empty keys')
  assert.equal(at('2026-12-21T00:00:00Z', { settings: { pictureSearch: { source: 'open' } } }), 'open', 'switched early')
  assert.equal(at('2027-02-01T00:00:00Z', { settings: { pictureSearch: { source: 'off' } } }), 'off')
  assert.equal(at('2027-02-01T00:00:00Z', { env: { SLATEBOX_PICTURE_SEARCH: 'off' }, settings: { pictureSearch: { source: 'open' } } }), 'off', 'the operator\'s switch wins')
  // not turned on: Google's while it lasts, then none
  assert.deepEqual([at('2026-12-31T23:59:59Z', { settings: {} }), at('2027-01-01T00:00:00Z', { settings: {} }), at('2026-12-21T00:00:00Z', { settings: {}, googleKeys: undefined })], ['google', 'off', 'off'])
  assert.equal(openverseKeys({ pictureSearch: { openverse: { clientId: '', clientSecret: '' } } }), null)
  const example = JSON.parse(read('web/app/settings.example.json'))
  assert.equal(example.pictureSearch.source, 'auto')
  assert.equal(openverseKeys(example), null)
  assert.equal(Object.hasOwn(example.public, 'pictureSearch'), false, 'server only')
})

test('a self-hosted server turns the search off by its environment, and its guide says what leaves it', () => {
  assert.match(read('self-host/rootfs/opt/slatebox/lib/settings.mjs'), /'SLATEBOX_PICTURE_SEARCH'/)
  assert.match(read('self-host/rootfs/opt/slatebox/lib/configure.mjs'), /return said \? \{ SLATEBOX_PICTURE_SEARCH: said \} : \{\}/)
  assert.match(read('self-host/rootfs/opt/slatebox/lib/configure.mjs'), /\.\.\.pictureSearchEnv\(\),/)
  const guide = read('self-host/README.md')
  assert.match(guide, /^\| `SLATEBOX_PICTURE_SEARCH` \| `on`:.* `off`: nobody here can search for pictures/m)
  assert.match(guide, /It sends the search words and nothing about the person or this server/)
  // and the page schools read names everybody who receives a search
  const schools = read('docs/education/student-privacy.md').replace(/\s+/g, ' ')
  assert.match(schools, /sends those words to the Art Institute of Chicago, the Cleveland Museum of Art and The Metropolitan Museum of Art\. .* no words of theirs go to these museums\./)
  assert.match(schools, /as the teacher typed them, or in the plural \("dogs" for "dog"\), up to three words\./, 'the one change made to them (words.mjs inPlural)')
  assert.equal(schools.split('## Finding pictures').length, 2, 'said in one place')
})

// ---- what comes back --------------------------------------------------------------------------

test('only CC0 and public domain works are pictures here, at every source, whatever a search answers', () => {
  assert.equal(aicRecord(aicWork(1, 'X', { is_public_domain: false })), null)
  assert.equal(aicRecord(aicWork(1, 'X', { image_id: null })), null)
  assert.equal(cmaRecord(cmaWork(2, 'X', { share_license_status: 'Copyrighted' })), null)
  assert.equal(metRecord(metWork(3, 'X', { isPublicDomain: false })), null)
  for (const license of ['by', 'by-sa', 'by-nc', 'by-nd', 'sampling+', undefined]) assert.equal(openverseRecord(ovWork(4, 'X', { license })), null, String(license))
  assert.equal(openverseRecord(ovWork(4, 'X', { mature: true })), null)
  assert.equal(openverseRecord(ovWork(4, 'X', { unstable__sensitivity: ['sensitive_text'] })), null)
  const every = [aicRecord(aicWork(1, 'X')), cmaRecord(cmaWork(2, 'X')), metRecord(metWork(3, 'X')), openverseRecord(ovWork(4, 'X')), openverseRecord(ovWork(4, 'X', { license: 'pdm' }))]
  for (const record of every) {
    assert.match(record.license.url, /^https:\/\/creativecommons\.org\/publicdomain\/(zero|mark)\/1\.0\/$/)
    assert.match(record.page, /^https:\/\//)
    assert.ok(record.source)
  }
  // an address that is not https is never kept, a title's markup neither
  assert.equal(cmaRecord(cmaWork(2, 'X', { images: { web: { url: 'http://example.org/a.jpg' } } })), null)
  assert.equal(aicRecord(aicWork(1, '<em>Sea</em>\n<script>x')).title, 'Sea x')
})

test('a search asks each collection with the words and nothing else, takes turns, and shows small pictures it fetched itself', async () => {
  const w = world({
    aic: [aicWork(1, 'Lighthouse at Dawn'), aicWork(2, 'The Lighthouse')], cma: [cmaWork(3, 'Lighthouse Village')],
    met: [metWork(4, 'Old Tower'), metWork(5, 'Lighthouse', { isPublicDomain: false }), metWork(6, 'Lighthouse', { gone: true })],
  })
  const { records, more } = await w.search.search({ query: 'a photo of lighthouses' })
  assert.deepEqual(records.map((r) => r.id), ['aic:1', 'cma:3', 'met:4', 'aic:2'], 'one from each in turn; the Met\'s by its own tag; never its copyrighted or missing one')
  assert.equal(more, false)
  for (const record of records) assert.match(record.small, /^data:image\/webp;base64,/, 'the browser is given bytes, never a collection\'s address')
  for (const { url, bearer, hosts } of w.asked) {
    assert.equal(bearer, undefined)
    assert.ok(hosts.includes(new URL(url).hostname), `${url} is one of its source's own hosts`)
    if (new URL(url).hostname !== 'api.artic.edu') for (const [key] of new URL(url).searchParams) assert.ok(['q', 'tags', 'limit', 'page', 'fields', 'cc0', 'has_image', 'hasImages', 'offset'].includes(key), key)
  }
  // The Art Institute is asked for the words in more than one place, in one request: with the words out, every search asks the same.
  const asks = async (query) => {
    const own = world({ aic: [aicWork(1, 'X')] })
    await own.search.search({ query, thumbnails: false })
    const [{ url }, ...more] = own.asked.filter((a) => new URL(a.url).hostname === 'api.artic.edu')
    assert.equal(more.length, 0, 'one request')
    return [...new URL(url).searchParams].map(([key, value]) => `${key}=${value === query ? 'WORDS' : value}`)
  }
  const asksFor = await asks('lighthouses')
  assert.deepEqual(asksFor, await asks('red barn'))
  assert.ok(asksFor.includes('query[bool][filter][0][term][is_public_domain]=true') && asksFor.filter((one) => one.endsWith('=WORDS')).length === 2)
})

test('the best title comes first, and pictures that say too little of the search are left out', async () => {
  const w = world({ aic: [aicWork(1, 'York Harbor', { term_titles: ['ships'] }), aicWork(2, 'The Turret Ship'), aicWork(3, 'The Meeting of Abraham')] })
  const ship = await w.search.search({ query: 'ship' })
  assert.deepEqual([ship.records.map((r) => r.id), ship.more], [['aic:2'], true], 'what shows a ship; a harbor filed under ships waits behind "More pictures"')
  assert.deepEqual((await w.search.search({ query: 'ship', page: 1 })).records.map((r) => r.id), ['aic:1'])
  assert.deepEqual((await w.search.search({ query: 'team meeting' })).records, [], 'an empty answer, not a picture of something else')
  const three = world({ aic: [aicWork(1, 'Red Boat')] })
  assert.equal((await three.search.search({ query: 'old red boat' })).records.length, 1)
  assert.equal((await three.search.search({ query: 'old red boat', strict: true })).records.length, 0, 'strict: every word, where nobody looks first')
  assert.deepEqual(searchWords('photos of two dogs'), ['two', 'dog'])
  assert.deepEqual(searchWords('horses and churches and cities'), ['horse', 'church', 'city'])
})

// What the lead saw on 2026-12-27: six pictures for "sunflowers", one of them sunflowers.
test('the first page is what shows the thing: pictures that name it before things that carry it, none twice, and rather few than bowls', async () => {
  const kinds = (artwork_type_title, more = {}) => ({ artwork_type_title, classification_titles: [], term_titles: [], thumbnail: { width: 3000, height: 2000 }, ...more })
  const sunflowers = {
    aic: [aicWork(1, 'Border (Fragment)', kinds('Textile', { subject_titles: ['sunflowers', 'flowers'], artist_title: '' })), aicWork(2, 'Sunflowers', kinds('Drawing and Watercolor', { artist_title: 'Anna Verf' })),
      aicWork(3, 'Sunflowers, Marché St Germain', kinds('Print', { artist_title: 'Lester Hornby' })), aicWork(4, 'Harvest', kinds('Painting', { subject_titles: ['harvest', 'sunflowers'], artist_title: 'Jan Boer' }))],
    cma: [cmaWork(5, 'Sunflower Bowl', { type: 'Ceramic' }), cmaWork(6, 'Letter', { type: 'Print', description: 'Printed for a grower of sunflowers.' })],
    met: [metWork(7, 'Souvenir', { classification: 'Metalwork-Gold and Platinum', tags: [{ term: 'Sunflowers' }] })],
  }
  const search = async (works, query, more = {}) => { const { records, more: others } = await world(works).search.search({ query, limit: 6, thumbnails: false, ...more }); return [records.map((r) => r.id).join(' '), others] }
  assert.deepEqual(await search(sunflowers, 'sunflowers'), ['aic:2 aic:3 aic:4', true], 'three that show them; the bowl, the lace and the book cover wait')
  assert.deepEqual(await search(sunflowers, 'sunflower'), ['aic:2 aic:3 aic:4', true], 'one is many')
  assert.deepEqual(await search(sunflowers, 'sunflowers', { page: 1 }), ['aic:1 cma:5 met:7', false], 'nothing is lost')
  assert.deepEqual(await search(sunflowers, 'sunflower bowl'), ['cma:5', false], 'a bowl, where a bowl is asked for')
  assert.deepEqual(await search({ cma: [cmaWork(5, 'Sunflower Bowl', { type: 'Ceramic' })] }, 'sunflowers'), ['cma:5', false], 'and where there is nothing else')
  const tulips = { cma: ['’t roosje', 'Anvaers', 'Perregoen'].map((name, i) => cmaWork(10 + i, `Study of a Tulip (${name})`)), aic: [aicWork(20, 'The Vase of Tulips', kinds('Painting')), aicWork(21, 'Tulips', kinds('Print', { artist_title: 'A' })), aicWork(22, 'Tulips', kinds('Print', { artist_title: 'B' })), aicWork(23, 'Three Tulips', kinds('Print', { artist_title: 'C' }))] }
  assert.deepEqual(await search(tulips, 'tulips'), ['aic:20 cma:10 aic:21 aic:22 aic:23', true], 'one sheet of a set')
})

test('a name is not the thing, a color is not the flower, and one of twenty subjects is not what a picture is of', async () => {
  const w = world({ aic: [
    aicWork(1, 'Saint-Cloud', { term_titles: [] }), aicWork(2, 'Church Street', { artist_title: 'Frederic Church' }), aicWork(3, 'The Letter', { subject_titles: ['rose (color)', 'letters'], term_titles: [] }),
    aicWork(4, 'An Afternoon', { subject_titles: [...Array.from({ length: 19 }, (_, i) => `subject ${i}`), 'dogs'] }), aicWork(5, 'Dog', {}), aicWork(6, 'Morning', { subject_titles: ['dogs'], artist_title: 'Jan Boer' }), aicWork(7, 'The Hunt', { thumbnail: { width: 3000, height: 2000, alt_text: 'A dog runs over a field.' } }),
  ] })
  const first = async (query) => (await w.search.search({ query, thumbnails: false })).records.map((r) => r.id)
  assert.deepEqual(await first('dog'), ['aic:5', 'aic:6', 'aic:4', 'aic:7'])
  // with nothing better they are still offered
  assert.deepEqual([await first('clouds'), await first('church'), await first('rose')], [['aic:1'], ['aic:2'], ['aic:3']])
  const better = world({ aic: [aicWork(1, 'Saint-Cloud', { term_titles: [] }), aicWork(2, 'Cloud Study'), aicWork(3, 'Lotus 荷花圖')] })
  assert.deepEqual((await better.search.search({ query: 'clouds', thumbnails: false })).records.map((r) => r.id), ['aic:2'])
  assert.deepEqual((await better.search.search({ query: '花', thumbnails: false })).records.map((r) => r.id), ['aic:3'], 'a script without spaces')
})

test('the same words again, and more pictures, ask the collections nothing for an hour', async () => {
  const w = world({ aic: Array.from({ length: 12 }, (_, i) => aicWork(i + 1, `Lighthouse ${i}`, { artist_title: `Ada Painter ${i}` })) })
  const first = await w.search.search({ query: 'lighthouse' })
  assert.deepEqual([first.records.length, first.more], [9, true])
  const api = () => w.asked.filter((a) => a.accept === 'application/json').length
  const once = api()
  const second = await w.search.search({ query: 'Lighthouses', page: 1 })
  assert.deepEqual([second.records.length, second.more], [3, false])
  await w.search.search({ query: 'lighthouse' })
  assert.equal(api(), once)
  w.tick(61 * 60 * 1000)
  await w.search.search({ query: 'lighthouse' })
  assert.ok(api() > once, 'after an hour it is asked again')
})

test('a collection that is down or turns us away is left alone, the others answer; all of them down is said in plain words', async () => {
  const w = world({ aic: [aicWork(1, 'Lighthouse')], cma: [cmaWork(2, 'Lighthouse')], met: [metWork(3, 'Lighthouse')], fail: { 'collectionapi.metmuseum.org': 403, 'openaccess-api.clevelandart.org': 503 } })
  assert.deepEqual((await w.search.search({ query: 'lighthouse' })).records.map((r) => r.id), ['aic:1'])
  const met = () => w.hosts().filter((h) => h === 'collectionapi.metmuseum.org').length
  const cma = () => w.hosts().filter((h) => h === 'openaccess-api.clevelandart.org').length
  assert.deepEqual([met(), cma()], [1, 1])
  w.tick(61 * 1000)
  w.fail['openaccess-api.clevelandart.org'] = undefined
  assert.deepEqual((await w.search.search({ query: 'lighthouse' })).records.map((r) => r.id), ['aic:1', 'cma:2'], 'back after a minute, and the short answer was not kept')
  assert.equal(met(), 1, 'turned away: ten minutes')
  const down = world({ fail: { 'api.artic.edu': 500, 'openaccess-api.clevelandart.org': 500, 'collectionapi.metmuseum.org': 500 } })
  await assert.rejects(down.search.search({ query: 'river' }), /did not answer just now\. Try again in a moment, or upload a picture/)
})

// Three collections whose requests this test answers itself, one by one: calls are { host, signal, answer(data), fail(error) }.
function byHand(limits) {
  let clock = Date.UTC(2026, 11, 24)
  const calls = []
  const search = createPictureSearch({
    now: () => clock,
    fetch: (url, { signal }) => new Promise((resolve, reject) => {
      const call = { host: new URL(url).hostname, signal, ended: false, answer: (data) => resolve({ bytes: Buffer.from(JSON.stringify(data)) }), fail: reject }
      // as safeFetch does
      signal?.addEventListener('abort', () => { call.ended = true; reject(new Error('The request was ended.')) })
      calls.push(call)
    }),
    shrink: async () => 'data:image/webp;base64,AA',
  }, limits)
  const settle = async () => { for (let n = 0; n < 6; n += 1) await new Promise((done) => { setImmediate(done) }) }
  // the two others answer with nothing, and Cleveland as told (left waiting: nothing)
  const others = async (cleveland) => {
    await settle()
    for (const call of calls.splice(0)) {
      if (call.host === CLEVELAND) cleveland?.(call)
      else call.answer(call.host === 'api.artic.edu' ? { data: [] } : { objectIDs: [] })
    }
    await settle()
  }
  return { search, calls, settle, others, tick: (ms) => { clock += ms } }
}
const CLEVELAND = 'openaccess-api.clevelandart.org'
const NO_ANSWER = () => Object.assign(new Error('The address took too long to answer.'), { code: 'ETIMEDOUT' })

test('a collection that did not answer three times in a row is left out for five minutes, then tried by a search that does not wait for it', async () => {
  const w = byHand()
  let n = 0
  // → what the search said, and whether Cleveland was asked in it
  const look = async (cleveland) => {
    let said = null
    let asked = 0
    w.search.search({ query: `river ${'abcdefghijklmnop'[n += 1].repeat(4)}` }).then(({ records }) => { said = records.length }, (error) => { said = error.message })
    await w.others((call) => { asked += 1; cleveland?.(call) })
    return [asked, said]
  }
  const fails = (call) => call.fail(NO_ANSWER())
  assert.equal(NOT_ALL_ANSWERED, 'Nothing found in the collections that answered. Try a simpler English word or upload your own picture.')
  for (let time = 1; time <= 3; time += 1) {
    assert.deepEqual(await look(fails), [1, NOT_ALL_ANSWERED], `miss ${time}`)
    w.tick(61_000)
  }
  assert.deepEqual(await look(fails), [0, NOT_ALL_ANSWERED], 'over a minute later it is not asked, as after one miss')
  w.tick(3 * 60_000)
  assert.deepEqual(await look(fails), [0, NOT_ALL_ANSWERED], 'nor after four')
  w.tick(61_000)
  // five minutes: one search tries it, and has its answer while Cleveland still says nothing; another one leaves it alone meanwhile
  let trying = null
  assert.deepEqual(await look((call) => { trying = call }), [1, NOT_ALL_ANSWERED])
  assert.deepEqual(await look(fails), [0, NOT_ALL_ANSWERED])
  trying.fail(NO_ANSWER())
  await w.settle()
  w.tick(61_000)
  assert.deepEqual(await look(fails), [0, NOT_ALL_ANSWERED], 'still down: five minutes more')
  w.tick(4 * 60_000)
  assert.deepEqual(await look((call) => { trying = call }), [1, NOT_ALL_ANSWERED])
  trying.answer({ data: [] })
  await w.settle()
  assert.deepEqual(await look((call) => call.answer({ data: [] })), [1, 0], 'it answered: asked and waited for like the others again')
  // and the count begins anew
  assert.deepEqual(await look(fails), [1, NOT_ALL_ANSWERED])
  w.tick(61_000)
  assert.deepEqual((await look((call) => call.answer({ data: [] })))[0], 1)
})

test('several searches that fail together are one miss, and an answer in between ends the count', async () => {
  const w = byHand()
  const together = ['river', 'bridge', 'boat', 'tower'].map((query) => w.search.search({ query }).catch(() => {}))
  await w.others((call) => call.fail(NO_ANSWER()))
  await Promise.all(together)
  const once = async (query, cleveland) => {
    w.tick(61_000)
    let asked = 0
    const search = w.search.search({ query }).catch(() => {})
    await w.others((call) => { asked += 1; cleveland(call) })
    await search
    return asked
  }
  assert.equal(await once('garden', (call) => call.fail(NO_ANSWER())), 1, 'two in a row')
  assert.equal(await once('forest', (call) => call.answer({ data: [] })), 1)
  for (const query of ['winter', 'summer', 'autumn']) assert.equal(await once(query, (call) => call.fail(NO_ANSWER())), 1, query)
  assert.equal(await once('spring', () => {}), 0, 'three in a row')
})

test('a search nobody needs any more ends its requests, starts none, and that is no miss of any collection', async () => {
  const w = byHand()
  for (let n = 0; n < 4; n += 1) {
    const stop = new AbortController()
    const search = w.search.search({ query: 'river', signal: stop.signal })
    const ended = assert.rejects(search)
    await w.settle()
    assert.deepEqual(w.calls.map(({ host }) => host).sort(), ['api.artic.edu', 'collectionapi.metmuseum.org', CLEVELAND].sort(), `asked again at once, time ${n + 1}: nothing rests`)
    stop.abort()
    await ended
    assert.ok(w.calls.every((call) => call.ended))
    w.calls.length = 0
    await w.settle()
    assert.equal(w.calls.length, 0)
  }
  // The Met's objects: ended in the middle, the rest are not asked for
  const stop = new AbortController()
  const ended = assert.rejects(w.search.search({ query: 'river', signal: stop.signal }))
  await w.settle()
  w.calls.find(({ host }) => host.startsWith('collectionapi')).answer({ objectIDs: [1, 2, 3, 4, 5, 6] })
  await w.settle()
  const met = () => w.calls.filter(({ host }) => host.startsWith('collectionapi')).length
  assert.equal(met(), 3, 'the search and two objects')
  stop.abort()
  await ended
  await w.settle()
  assert.equal(met(), 3)
  await assert.rejects(w.search.search({ query: 'bridge', signal: stop.signal }))
  assert.equal(w.calls.length, 5, 'ended before it began: nobody is asked')
})

test('two people waiting for the same words: one leaving does not end the other\'s search', async () => {
  const w = byHand()
  const stop = new AbortController()
  const left = assert.rejects(w.search.search({ query: 'river', signal: stop.signal }))
  const stays = w.search.search({ query: 'river', signal: new AbortController().signal })
  await w.settle()
  assert.equal(w.calls.length, 3, 'asked once for both')
  stop.abort()
  assert.ok(w.calls.every((call) => !call.ended))
  await w.others((call) => call.answer({ data: [cmaWork(2, 'River')] }))
  // its small picture
  w.calls.splice(0).forEach((call) => call.answer({}))
  assert.deepEqual((await stays).records.map((r) => r.id), ['cma:2'])
  await left
})

test('one server asks one collection a bounded number of times a minute', async () => {
  const w = world({ aic: [aicWork(1, 'Lighthouse')], limits: { keepMs: 0, perMinute: 3 } })
  for (const word of ['one', 'two', 'three', 'four', 'five']) await w.search.search({ query: word }).catch(() => {})
  assert.equal(w.hosts().filter((h) => h === 'api.artic.edu').length, 3)
})

// ---- safe for a classroom ---------------------------------------------------------------------

test('nudity, gore and hate are neither searched for nor shown, by the picture\'s own words', async () => {
  for (const query of ['nude woman', 'naked', 'porn', 'beheading', 'swastikas']) {
    assert.equal(unsafeSearch(query), true, query)
    await assert.rejects(world().search.search({ query }), { code: 'invalid', message: NOT_OFFERED })
  }
  for (const query of ['venus', 'chicken', 'raccoon', 'grape', 'sussex', 'skyscraper', 'therapist']) assert.equal(unsafeSearch(query), false, query)
  const hidden = [aicWork(1, 'Venus and Cupid'), aicWork(2, 'The Bathers'), aicWork(3, 'Sea', { term_titles: ['nudes'] }), aicWork(4, 'Adam and Eve'), aicWork(5, 'Sea, Nude Study')]
  for (const work of hidden) assert.equal(mayShow(aicRecord(work)), false, work.title)
  const w = world({ aic: [aicWork(3, 'Sea', { term_titles: ['nudes'] }), aicWork(6, 'Sea')] })
  assert.deepEqual((await w.search.search({ query: 'sea' })).records.map((r) => r.id), ['aic:6'])
  await assert.rejects(w.search.take('aic:3'), { code: 'invalid', message: GONE }, 'nor taken by its id')
})

// ---- picking one ------------------------------------------------------------------------------

test('a picture is taken by its id alone: from its own source\'s hosts, with its license read there', async () => {
  const w = world({ aic: [aicWork(1, 'Lighthouse')], cma: [cmaWork(2, 'Village', { share_license_status: 'Copyrighted' })] })
  const taken = await w.search.take('aic:1')
  assert.deepEqual(taken.credit, { id: 'aic:1', title: 'Lighthouse', by: 'Ada Painter', date: '1880', source: 'Art Institute of Chicago', page: 'https://www.artic.edu/artworks/1', license: 'CC0 1.0', licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/' })
  assert.deepEqual(w.asked.at(-1).hosts, ['www.artic.edu'])
  await assert.rejects(w.search.take('cma:2'), { code: 'invalid', message: GONE }, 'no longer free to use')
  for (const id of ['https://example.org/a.jpg', 'aic:../../etc', 'aic:', 'evil:1', '', null, 'openverse:00000000-0000-4000-8000-000000000001']) await assert.rejects(w.search.take(id), { code: 'invalid' }, String(id))
})

test('a found picture is read where every picture is, in the turn of the person who asked', async () => {
  const w = world({ aic: [aicWork(7, 'Lighthouse at noon')] })
  const { records } = await w.search.search({ query: 'lighthouse', limit: 1, who: 'ada' })
  await w.search.take(records[0].id, { who: 'ben' })
  assert.deepEqual(w.turns, ['ada', 'ben'])
  // the app itself never decodes one: that is common/picture-worker.mjs
  const service = read('web/app/server/pictures/meteor.js')
  assert.doesNotMatch(service, /sharp/)
  assert.match(service, /drawPicture\(bytes, \{ who, waitMs: withinMs/)
})

test('a very large picture that cannot be fetched is taken at its smaller size', async () => {
  const asked = []
  const search = createPictureSearch({
    fetch: async (url, { accept }) => {
      asked.push(url)
      if (accept === 'application/json') return { bytes: Buffer.from(JSON.stringify({ data: aicWork(1, 'Lighthouse') })) }
      if (url.includes('/1686,/')) throw new Error('The file is too large.')
      return { bytes: Buffer.from('ok') }
    },
    clean: async (bytes) => ({ bytes, width: 843, height: 562, type: 'image/jpeg', ext: 'jpg' }),
  })
  assert.equal((await search.take('aic:1')).width, 843)
  assert.match(asked.at(-1), /\/full\/843,\/0\/default\.jpg$/)
})

test('Openverse is asked only with this server\'s own key, for CC0 and public domain, and its notice goes with the results', async () => {
  const w = world({ ov: [ovWork(1, 'Lighthouse photo'), ovWork(2, 'Lighthouse', { license: 'by' })], aic: [aicWork(1, 'Lighthouse')] })
  const { records, notice } = await w.search.search({ query: 'lighthouse' })
  assert.deepEqual(records.map((r) => r.id).sort(), ['aic:1', 'openverse:00000000-0000-4000-8000-000000000001'])
  assert.equal(notice, OPENVERSE_NOTICE)
  const asked = w.asked.find(({ url }) => url.includes('/v1/images/?'))
  assert.deepEqual(['license', 'mature', 'page_size'].map((name) => new URL(asked.url).searchParams.get(name)), ['cc0,pdm', 'false', '50'])
  assert.equal(asked.bearer, 'token-1')
  assert.ok(w.asked.filter(({ bearer }) => bearer).every(({ url }) => new URL(url).hostname === 'api.openverse.org'), 'its token goes to Openverse alone')
  assert.deepEqual(Object.keys(SOURCES), ['openverse', 'aic', 'cma', 'met'])
})

const OV = 'api.openverse.org'
const isOv = (record) => record.id.startsWith('openverse:')
const both = (more) => world({ ov: [1, 2, 3].map((n) => ovWork(n, 'Dog')), aic: [aicWork(1, 'Dog')], cma: [cmaWork(2, 'Dog')], met: [metWork(3, 'Dog')], ...more })

test('photographs come first, then the museums taking turns; with museums alone the page says what they have', async () => {
  const { records } = await both().search.search({ query: 'dog' })
  assert.deepEqual(records.map((r) => r.id.split(':')[0]), ['openverse', 'openverse', 'openverse', 'aic', 'cma', 'met'])
  const museums = await both({ ov: null }).search.search({ query: 'dog' })
  assert.deepEqual([museums.records.length, museums.notice, MUSEUM_NOTICE], [3, MUSEUM_NOTICE, 'Art and older photographs from museums.'])
  assert.equal((await world().search.search({ query: 'dog' })).notice, undefined, 'nothing found, nothing to say of it')
})

test('Openverse says what is left of its limits: at a tenth the museums answer without it, and nobody is told of a failure', async () => {
  const states = (name, rate, left) => ({ [`x-ratelimit-limit-${name}`]: rate, [`x-ratelimit-available-${name}`]: String(left) })
  for (const [said, back] of [
    [{ ...states('oauth2_client_credentials_burst', '100/min', 10), ...states('oauth2_client_credentials_sustained', '10000/day', 9000) }, 60_000],
    [{ ...states('oauth2_client_credentials_burst', '100/min', 90), ...states('oauth2_client_credentials_sustained', '10000/day', 1000) }, 3_600_000],
  ]) {
    const w = both({ said: (url) => (new URL(url).hostname === OV && !url.includes('/thumb/') ? said : undefined) })
    const searches = () => w.asked.filter(({ url }) => url.includes('/v1/images/?')).length
    const first = await w.search.search({ query: 'dog' })
    assert.ok(isOv(first.records[0]), 'what it answered is shown')
    const next = await w.search.search({ query: 'dogs' })
    assert.deepEqual([next.records.some(isOv), next.records.length, next.notice, searches()], [false, 3, MUSEUM_NOTICE, 1])
    assert.equal((await w.search.take(first.records[0].id)).credit.id, first.records[0].id, 'a photograph already shown can still be picked')
    w.tick(back - 1000)
    await w.search.search({ query: 'a dog' })
    assert.equal(searches(), 1)
    w.tick(2000)
    await w.search.search({ query: 'small dog' })
    assert.equal(searches(), 2, 'asked again when its time is over')
  }
  const plenty = both({ said: () => states('oauth2_client_credentials_burst', '100/min', 11) })
  for (const query of ['dog', 'big dog', 'small dog']) await plenty.search.search({ query })
  assert.equal(plenty.asked.filter(({ url }) => url.includes('/v1/images/?')).length, 3)
})

test('Openverse turns us away, or gives no small picture: the museums answer in its place', async () => {
  const away = both({ fail: { [OV]: 429 } })
  const { records } = await away.search.search({ query: 'dog' })
  assert.deepEqual([records.some(isOv), records.length], [false, 3])
  const none = world({ ov: [ovWork(1, 'Dog')], fail: { [OV]: 429 } })
  await assert.rejects(none.search.search({ query: 'dog' }), { message: NOT_ALL_ANSWERED }, 'this once it did not answer')
  assert.deepEqual((await none.search.search({ query: 'dogs' })).records, [], 'then it is as if this server had no photographs: the museums have none')
  // its search answers and its small pictures do not: nine photographs would fill the page
  const broken = createPictureSearch({
    fetch: async (url, options) => { if (url.includes('/thumb/')) throw refusal(503); return options.accept === 'application/json'
      ? { bytes: Buffer.from(JSON.stringify(url.includes(OV) ? { results: Array.from({ length: 12 }, (_, i) => ovWork(i + 1, 'Dog')) } : url.includes('artic') ? { data: [aicWork(1, 'Dog')] } : url.includes('cleveland') ? { data: [] } : { objectIDs: [] })) }
      : { bytes: Buffer.from('p') } },
    shrink: async () => 'data:image/webp;base64,AA', openverse: () => ({ clientId: 'id', clientSecret: 's' }), openverseToken: async () => ({ token: 't', expiresIn: 3600 }),
  })
  const instead = await broken.search({ query: 'dog' })
  assert.deepEqual([instead.records.map((r) => r.id), instead.notice], [['aic:1'], MUSEUM_NOTICE])
})

test('one Openverse application, one count: two servers together ask no more than one share of the minute', async () => {
  const taken = new Map()
  const share = async (key, most) => { const n = (taken.get(key) ?? 0) + 1; taken.set(key, n); return n <= most }
  const servers = [both({ share }), both({ share })]
  for (let i = 0; i < 40; i += 1) for (const w of servers) await w.search.search({ query: `dog ${i}` }).catch(() => null)
  const asks = servers.map((w) => w.asked.filter(({ url }) => url.startsWith('https://api.openverse.org/v1/images/?')).length)
  // each may ask 30 times by itself, and each got its token once
  assert.equal(asks[0] + asks[1], 50 - 2, `${asks}`)
  assert.ok(asks.every((n) => n > 0), 'both have a part of it')
  assert.match(read('web/app/server/pictures/meteor.js'), /share: \(key, count\) => quota\.take\(`pictures:\$\{key\}`, \[\{ count, seconds: 60 \}\]\)/, 'counted in the database all servers share')
})

test('a collection our own share left out did not fail, and is not said to have', async () => {
  const share = (...out) => async (key) => !out.includes(key)
  const found = await world({ aic: [aicWork(1, 'Dog')], share: share('met') }).search.search({ query: 'dog' })
  assert.deepEqual([found.records.length, found.notice], [1, MUSEUM_NOTICE], 'the others found something: nothing is said of it')
  await assert.rejects(world({ share: share('met') }).search.search({ query: 'rocket' }), { message: NOT_ALL_ASKED })
  await assert.rejects(world({ share: share('met', 'aic', 'cma') }).search.search({ query: 'rocket' }), { message: TOO_MANY })
  await assert.rejects(world({ share: share('met'), fail: { 'api.artic.edu': 500 } }).search.search({ query: 'rocket' }), { message: NOT_ALL_ANSWERED }, 'one failed as well')
  for (const words of [NOT_ALL_ASKED, TOO_MANY]) assert.doesNotMatch(words, /did not answer/)
})

// The Met's subject tags are plural: on 2026-12-27 "dog" found nothing there, and "dogs" 3,470.
const metAsks = (w) => w.asked.map(({ url }) => new URL(url)).filter((at) => at.hostname === 'collectionapi.metmuseum.org').map((at) => at.searchParams.get('q') ?? 'object')
const dogs = Array.from({ length: 9 }, (_, i) => metWork(50 + i, `Hound ${i}`, { artistDisplayName: `Painter ${i}`, classification: 'Paintings', tags: [{ term: 'Dogs' }] }))
const settle = () => new Promise((done) => { setTimeout(done, 30) })
// work behind an answer: waited for by what it leaves, not by a time a busy machine may need longer than
const until = async (done) => { for (let n = 0; n < 1000 && !done(); n += 1) await settle(); assert.ok(done(), 'the work behind the answer ended') }
const rowsOf = () => { const rows = new Map(); return { rows, memory: { get: async (key) => (rows.has(key) ? JSON.parse(rows.get(key).text) : null), set: async (key, records, ms) => { rows.set(key, { text: JSON.stringify(records), ms }) } } } }

test('a word The Met has nothing for is asked once more, in the plural: no more requests than a search that finds, and nobody waits for it', async () => {
  const { rows, memory } = rowsOf()
  const w = world({ aic: [aicWork(1, 'Dog'), aicWork(2, 'The Dog', { artist_title: 'Jan Boer' })], met: dogs, metFor: ['dogs'], used: async () => 0, memory, slow: (url) => (/metmuseum/.test(url) && !/q=dog&/.test(url) ? 10 : 0) })
  const first = await w.search.search({ query: 'dog', limit: 6 })
  assert.deepEqual(first.records.map((r) => r.id), ['aic:1', 'aic:2'], 'the others\' pictures do not wait')
  await until(() => rows.get('met|dog')?.text.includes('met:54'))
  assert.deepEqual(metAsks(w), ['dog', 'dogs', ...Array(5).fill('object')], 'seven requests, as for a word it knows')
  const more = await w.search.search({ query: 'dog', limit: 6, page: 1 })
  assert.deepEqual(more.records.map((r) => r.id), ['met:50', 'met:51', 'met:52', 'met:53', 'met:54'], 'they are the next page; the first is not dealt anew')
  // another server, the same day: one request for the word, in the plural
  const [key, row] = [...rows].find(([name]) => name.startsWith('met empty|'))
  assert.deepEqual([key, JSON.parse(row.text), row.ms], ['met empty|dog', ['plural'], 24 * 60 * 60 * 1000])
  rows.delete('met|dog')
  const other = world({ met: dogs, metFor: ['dogs'], used: async () => 0, memory })
  assert.equal((await other.search.search({ query: 'dog', limit: 6, thumbnails: false })).records.length, 6)
  assert.deepEqual(metAsks(other), ['dogs', ...Array(6).fill('object')])
})

test('where nobody else has a picture the search waits for the plural; nothing in either is remembered and not asked again', async () => {
  const { rows, memory } = rowsOf()
  const w = world({ met: dogs, metFor: ['dogs'], used: async () => 0, memory })
  assert.equal((await w.search.search({ query: 'dog', thumbnails: false })).records.length, 5)
  const none = world({ met: dogs, metFor: [], used: async () => 0, memory })
  assert.deepEqual((await none.search.search({ query: 'gnu', thumbnails: false })).records, [])
  await settle()
  assert.deepEqual([metAsks(none), rows.get('met empty|gnu').text], [['gnu', 'gnus'], '["none"]'])
  rows.delete('met|gnu')
  const next = world({ met: dogs, metFor: [], used: async () => 0, memory })
  await next.search.search({ query: 'gnu', thumbnails: false })
  assert.deepEqual(metAsks(next), [])
})

test('no plural once more than half of The Met\'s minute is used, or nobody can say; nor for a word that is one, or has none', async () => {
  const asks = async (query, more) => { const w = world({ met: dogs, metFor: ['dogs', 'palm trees', 'wolves'], ...more }); await w.search.search({ query, thumbnails: false }); await settle(); return metAsks(w).filter((q) => q !== 'object') }
  assert.deepEqual(await asks('dog', { used: async () => 26 }), ['dog'], 'of 50 for all servers')
  assert.deepEqual(await asks('dog', { used: async () => 25 }), ['dog', 'dogs'])
  assert.deepEqual(await asks('dog', { used: async () => 0, limits: { perMinute: 1 } }), ['dog'], 'and of this server\'s own')
  assert.deepEqual(await asks('dog', { used: async () => { throw new Error('no database') } }), ['dog'])
  assert.deepEqual(await asks('dog'), ['dog'])
  const free = { used: async () => 0 }
  assert.deepEqual(await asks('palm tree', free), ['palm tree', 'palm trees'])
  assert.deepEqual(await asks('wolf', free), ['wolf', 'wolves'])
  for (const query of ['cats', 'glass', '花', '1920']) assert.deepEqual(await asks(query, free), [query])
  // a last word with a capital may be somebody's name; a phone writes the first word of anything with one
  assert.deepEqual([await asks('Maria Lopez', free), await asks('palm Tree', free), await asks('Dog', free)], [['Maria Lopez'], ['palm Tree'], ['Dog', 'dogs']])
  // it is a second ask that found nothing, never a second ask where something was found
  assert.deepEqual(await asks('dogs', free), ['dogs'])
})

test('what Openverse and The Met answered is kept for all processes: the second one asks neither', async () => {
  const rows = new Map()
  const memory = { get: async (key) => (rows.has(key) ? JSON.parse(rows.get(key)) : null), set: async (key, records) => { rows.set(key, JSON.stringify(records)) } }
  const one = both({ memory })
  const first = await one.search.search({ query: 'dog' })
  await new Promise((done) => setImmediate(done))
  assert.deepEqual([...rows.keys()].map((key) => key.split('|')[0]).sort(), ['met', 'openverse'])
  const two = both({ memory })
  assert.deepEqual((await two.search.search({ query: 'dog' })).records.map((r) => r.id), first.records.map((r) => r.id))
  assert.deepEqual([two.asked.filter(({ url }) => url.includes('/v1/images/?')).length, two.hosts().filter((h) => h === 'collectionapi.metmuseum.org').length], [0, 0])
  const broken = both({ memory: { get: async () => { throw new Error('down') }, set: async () => { throw new Error('down') } } })
  assert.equal((await broken.search.search({ query: 'dog' })).records.length, 6, 'a database that is down stops no search')
  const meteorSide = read('web/app/server/pictures/meteor.js')
  assert.match(meteorSide, /createHash\('sha256'\)\.update\(key\)/, 'the words are kept as a hash')
  assert.match(read('web/app/server/indexes/sweeps.mjs'), /\['pictureAnswers', \{ expiresAt: 1 \}, \{ expireAfterSeconds: 0 \}\]/)
})

// ---- the credit -------------------------------------------------------------------------------

const CREDIT = { id: 'cma:173965', title: 'Lighthouse Village', by: 'Edward Hopper', date: '1929', source: 'The Cleveland Museum of Art', page: 'https://clevelandart.org/art/1956.501', license: 'CC0 1.0', licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/' }

test('the credit and license go on the note with the picture, and leave with it; the note\'s own facts stay', () => {
  const url = 'https://files.slatebox.test/2026/12/21/u_owner_abc.jpg'
  assert.equal(creditLine(CREDIT), 'Lighthouse Village, Edward Hopper, 1929. The Cleveland Museum of Art. CC0 1.0.')
  const own = { id: 'fact-1', display: '42%', status: 'sourced', source: { kind: 'doc', ref: 'report', title: 'Report' } }
  const [picture, noted] = picturePackages({ link: url, image: { width: 9, height: 6 }, credit: CREDIT }, { cite: { facts: [own] } })
  assert.deepEqual(picture, { type: 'onNodeImageChanged', data: { img: url, w: 9, h: 6 } })
  assert.equal(noted.type, 'onNodeOptionsChanged')
  const { cite } = noted.data.options
  // the credit, and which stored picture it is for (picture-credit.mjs)
  assert.equal(cite.facts.length, 3)
  assert.deepEqual(cite.facts[0], own)
  assert.deepEqual(pictureCreditOf({ image: url, cite }), { line: creditLine(CREDIT), page: CREDIT.page, source: CREDIT.source, license: 'CC0 1.0' })
  assert.deepEqual(pictureCreditOf({ image: '/files/2026/12/21/u_owner_abc.jpg', cite }), pictureCreditOf({ image: url, cite }), 'the same file at its own path')
  assert.equal(pictureCreditOf({ image: 'https://files.slatebox.test/2026/12/21/u_owner_other.jpg', cite }), null, 'never the credit of another picture')
  // another picture with no credit, or none: the credit is taken off, the note's own fact is not
  const options = { image: url, cite }
  assert.equal(hasPictureCredit(options), true)
  for (const item of [{ link: 'https://x.test/b.jpg' }, null]) {
    const packages = picturePackages(item, options)
    assert.deepEqual(packages[0], imagePackage(item))
    assert.deepEqual(packages[1].data.options.cite, { facts: [own] })
  }
  assert.equal(picturePackages(null, { image: url, cite: citeWithPicture(null, url, CREDIT) })[1].data.options.cite, null)
  assert.deepEqual(picturePackages(null, { image: url }), [imagePackage(null)], 'a note with no credit is left as it was')
  // a note's own facts are never lost to a credit, however many it has: with no two places left the credit is in the file alone
  for (const count of [0, 1, 9, 10, 11, 12]) {
    const facts = Array.from({ length: count }, (_, i) => ({ ...own, id: `fact-${i}` }))
    const with_ = citeWithPicture({ facts }, url, CREDIT)
    assert.deepEqual(with_.facts.slice(0, count), facts, `${count} facts of its own`)
    assert.ok(with_.facts.length <= 12)
    assert.equal(roomForCredit({ facts }), count <= 10, `${count}`)
    assert.equal(Boolean(pictureCreditOf({ image: url, cite: with_ })), count <= 10)
    // and another picture on that note counts its own facts, not the credit it had
    assert.deepEqual(citeWithPicture(with_, 'https://files.slatebox.test/b.jpg', CREDIT).facts.slice(0, count), facts)
    assert.equal(roomForCredit(with_), count <= 10)
  }
})

test('a picture\'s credit is no fact of an infographic', () => {
  const url = 'https://files.slatebox.test/a.jpg'
  const fact = { id: 'fact-1', display: '42%', status: 'sourced' }
  const slate = { nodes: [{ options: { id: 'n1', image: url, cite: citeWithPicture({ facts: [fact] }, url, CREDIT) } }, { options: { id: 'n2', image: url, cite: citeWithPicture(null, url, CREDIT) } }] }
  assert.deepEqual(citesOf(slate).map((f) => [f.id, f.noteIds]), [['fact-1', ['n1']]])
})

test('the credit is written inside the stored file, over nothing the source\'s own file carried', async () => {
  const source = await sharp({ create: { width: 60, height: 40, channels: 3, background: '#357' } }).withExif({ IFD0: { Artist: 'Somebody Else' } }).jpeg().toBuffer()
  const cleaned = await cleanPhoto(source)
  const out = await withFileCredit(cleaned, { ...CREDIT, by: 'Joaquín Sorolla' })
  const { exif, width, height, format } = await sharp(out.bytes).metadata()
  assert.deepEqual([format, width, height], ['jpeg', 60, 40])
  const words = exif.toString('latin1')
  for (const said of ['Lighthouse Village', 'Joaquin Sorolla', 'CC0 1.0 https://creativecommons.org/publicdomain/zero/1.0/', CREDIT.page]) assert.ok(words.includes(said), said)
  assert.equal(words.includes('Somebody Else'), false)
  assert.deepEqual(await sharp(out.bytes).raw().toBuffer(), await sharp(cleaned.bytes).raw().toBuffer(), 'the pixels are the cleaned picture\'s, not encoded again')
  const clear = await cleanPhoto(await sharp({ create: { width: 9, height: 9, channels: 4, background: { r: 1, g: 2, b: 3, alpha: 0.5 } } }).png().toBuffer())
  const png = await withFileCredit(clear, CREDIT)
  assert.ok((await sharp(png.bytes).metadata()).exif.toString('latin1').includes('creativecommons.org'))
  assert.equal(png.bytes.readUInt32BE(33), (await sharp(png.bytes).metadata()).exif.length)
  assert.deepEqual(await sharp(png.bytes, { failOn: 'warning' }).raw().toBuffer(), await sharp(clear.bytes).raw().toBuffer())
})

// ---- asked for in words -----------------------------------------------------------------------

test('Ask Slatebox reads a request for a picture, and leaves drawing requests and the person\'s own things alone', () => {
  for (const [said, query] of [
    ['find a picture of a lighthouse', 'lighthouse'], ['Please find a photo of two dogs for this slate', 'two dogs'], ['can you find me some pictures of old maps?', 'old maps'],
    ['search for a lighthouse photo', 'lighthouse'], ['find free images of the moon', 'moon'], ['find pictures', ''], ['look for a painting of a ship', 'ship painting'], ['find photos of a boat on a river', 'boat on a river'],
  ]) assert.deepEqual(matchChatIntent(said, { shareId: 's1' })?.args, { query }, said)
  // whatever asks for work on the slate went to the agent before, a guest's too, and still does
  for (const said of ['add a picture of a cat', 'Please add a photo of two dogs to this slate', 'add an image of the login page', 'use a photo of a sunset as the background', 'insert a painting of a ship', 'show me a picture of the Eiffel Tower', 'get a picture of a tree', 'put a photo of a dog here',
    'find a picture of a lighthouse and add it next to the plan', 'find a picture of a dog, then write a poem', 'find a photo of a sunset as the background', 'find a picture of a dog and put it on the first note', 'find a picture of a horse for the title', 'find a picture of a horse here',
    'find the missing pictures', 'find duplicate images', 'find another picture', 'find a picture of our office', 'find a picture showing how our team works', 'find all pictures', "find Sarah's photo"]) {
    assert.equal(matchPictures(said), null, said)
    assert.equal(guestIntentRefusal(matchChatIntent(said, { shareId: 's1' }), true), null, said)
  }
  for (const said of ['draw a picture of a cat', 'make an image of our plan', 'add a picture of my dog', 'add a photo of this slate', 'add a picture of each step', 'show me a chart of sales', 'add three notes', 'find the login note', 'use the picture from the library', 'add an image']) assert.equal(matchPictures(said), null, said)
  // more than a plain find or search, or the person's own things, is the agent's
  const cat = ['resized', 'flipped', 'framed', 'rotated', 'centered', 'enlarged', 'near the title', 'by the headline', 'at the top of the page', 'in the middle', 'instead of the dog', 'replacing the dog', '& add a caption', 'but make it black and white', 'for the cover', 'for section two',
    'with a caption', 'in black and white', 'next to the plan', 'on the left', 'over a note', 'under a heading', 'and a caption', 'and crop it', 'like the last one', 'to go with the plan', 'for my mom', 'to print', 'that is funny', 'on page two', 'size 300']
  for (const said of [...cat.map((more) => `find a picture of a cat ${more}`), 'find a picture of a lighthouse that I can put at the top', 'find a picture of a dog with the caption Rex', 'find a photo of a sunset we could use behind everything',
    'find an image of the login page', 'find pictures of the team', 'find team photos', 'find untitled images', 'find low-res images', 'find a picture of the org chart', 'find lighthouse photos', 'find blurry photos', 'find a better picture', 'find the picture of the cat', 'find a picture of the office', 'find photos from last week', 'search my pictures', 'find a profile picture', 'find a picture of step two', 'find pictures of our customers', 'find a picture of the dog']) {
    assert.equal(matchPictures(said), null, said)
    assert.equal(guestIntentRefusal(matchChatIntent(said, { shareId: 's1' }), true), null, `a guest is not refused: ${said}`)
  }
  for (const [said, query] of [['find a picture of a cat', 'cat'], ['find some cat pictures', 'cat'], ['search for a picture of water lilies', 'water lilies'], ['find a picture of the Eiffel Tower', 'Eiffel Tower'], ['find a photo of the solar system', 'solar system'], ['find pictures of cats and dogs', 'cats and dogs'], ['find a picture of a street in Paris', 'street in Paris'], ['find a picture of a map of the world', 'map of the world']]) assert.deepEqual(matchPictures(said), { query }, said)
  // how the picture is to look, whose it is, and people and things by their own names
  for (const more of ['a cat with a border', 'a cat with a red border', 'a cat in a circle', 'a cat half opacity', 'a cat vertically', 'a cat of mine', 'Bob', 'the CEO', 'the Jones Account', 'the Tower', 'Acme', 'Q3', 'a new logo', 'an invoice', 'a cat today']) assert.equal(matchPictures(`find a picture of ${more}`), null, more)
  for (const more of ['Bob', 'small dogs']) assert.equal(matchPictures(`find pictures of ${more}`), null, more)
  // a first name is somebody's, however it is typed, and a thing called by one is not
  for (const said of ['find pictures of bob', 'find a photo of sarah', 'find some bob pictures', 'find pictures of dogs and bob', 'find a picture of a dog with maria', 'find a picture of paul in the snow', 'find a picture of a dog named bob', 'find a picture of a dog named Bob', 'find an image of priya', 'find pictures of mohammed', 'find pictures of mark']) {
    assert.equal(matchPictures(said), null, said)
    assert.equal(matchChatIntent(said, { shareId: 's1' })?.intent === 'pictures.find', false, said)
  }
  for (const [said, query] of [['find a picture of a billy goat', 'billy goat'], ['find pictures of joshua trees', 'joshua trees'], ['find a picture of victoria falls', 'victoria falls'], ['find a picture of florence', 'florence'], ['find pictures of roses', 'roses'], ['find a picture of ivy', 'ivy'], ['find a van gogh painting', 'van gogh painting']]) assert.deepEqual(matchPictures(said), { query }, said)
  // well-known places, people and things that hold a first name, in small letters and in capitals
  for (const name of ['san diego', 'san antonio', 'santiago', 'madison', 'charlotte', 'king charles spaniel', 'christmas carol', 'mona lisa', 'george washington', 'San Diego', 'Madison', 'George Washington', 'Mona Lisa']) assert.deepEqual(matchPictures(`find a picture of ${name}`), { query: name }, name)
  for (const [said, query] of [['find a picture of a king charles spaniel', 'king charles spaniel'], ['find pictures of king charles spaniels', 'king charles spaniels'], ['find a picture of the mona lisa', 'mona lisa'], ['find a picture of a street in San Diego', 'street in San Diego']]) assert.deepEqual(matchPictures(said), { query }, said)
  for (const said of ['find pictures of charlotte brown', 'find pictures of diego', 'find pictures of george', 'find a picture of a dog named charlotte brown']) assert.equal(matchPictures(said), null, said)
  // and what everybody knows is a plain subject still
  for (const [more, query] of [['the Statue of Liberty', 'Statue of Liberty'], ['the Great Wall of China', 'Great Wall of China'], ['a small dog', 'dog'], ['a cat in the snow', 'cat in the snow'], ['a border collie', 'border collie'], ['New York', 'New York'], ['Mount Fuji', 'Mount Fuji'], ['old Paris', 'old Paris'], ['a gold mine', 'gold mine'], ['a heart', 'heart'], ['Siamese cats', 'Siamese cats']]) assert.deepEqual(matchPictures(`find a picture of ${more}`), { query }, more)
  // a student's request goes where it went before
  assert.equal(matchChatIntent('find a picture of a lighthouse', { shareId: 's1', student: true }), null)
  const found = matchChatIntent('find a picture of a lighthouse', { shareId: 's1' })
  assert.equal(intentForPerson(found, { student: true }), null)
  assert.equal(intentForPerson(found, { student: false }), found)
  assert.equal(intentForPerson(null, { student: true }), null)
  assert.deepEqual([found.intent, found.actionId, found.card, found.mcpTool], ['pictures.find', 'pictures.search', 'pictures', null])
  assert.equal(matchChatIntent('find a picture of a lighthouse', { shareId: null }), null, 'only with a slate to put it on')
  assert.equal(guestIntentRefusal(found, true).error, 'guest')
  assert.deepEqual(storedIntent(found).args, { query: 'lighthouse' })
})

// ---- the two actions --------------------------------------------------------------------------

const FILES = 'https://files.slatebox.test'
async function actionWorld() {
  const w = await makeExecWorld()
  const removed = []
  const kept = []
  w.deps.photoAllowed = (url) => { const key = url.startsWith(`${FILES}/`) && url.slice(FILES.length + 1); return Boolean(key && uploadKeyFor(key, 'owner'.padEnd(17, 'x')) ) || url.startsWith(FILES) }
  w.deps.pictures = {
    search: async (principal, { query, page }) => (query === 'nothing' ? { items: [], more: false } : { items: [{ id: CREDIT.id, title: CREDIT.title, width: 900, height: 600, thumbnail: 'data:image/webp;base64,AA', credit: CREDIT }], more: page === 0 }),
    take: async (principal, { id, dryRun }) => {
      if (id !== CREDIT.id) throw Object.assign(new Error(GONE), { error: 'invalid', reason: GONE })
      const key = uploadKey(principal.userId, 'R000000000000001', 'jpg')
      if (!dryRun) kept.push(key)
      return { key, url: `${FILES}/${key}`, width: 900, height: 600, credit: CREDIT }
    },
    remove: async (key) => { removed.push(key) },
  }
  return Object.assign(w, { kept, removed })
}
const person = { kind: 'person', userId: 'owner', tokenId: null, tokenName: null, scopes: ['slates:read', 'slates:write'] }

test('pictures.search and slates.addPicture: found with a license, added as a note that keeps it', async () => {
  const w = await actionWorld()
  w.deps.resolveSlateForUser = async (shareId, userId) => { const slate = w.slate(shareId); return slate ? { slate, canRead: true, canEdit: slate.userId === userId } : null }
  const found = await w.registry.run(person, 'pictures.search', { q: 'lighthouse' })
  const list = found.body ?? found
  assert.deepEqual(list.pictures, [{ id: CREDIT.id, title: CREDIT.title, credit: CREDIT, width: 900, height: 600 }], 'no picture bytes unless they are asked for')
  assert.equal((await w.registry.run(person, 'pictures.search', { q: 'lighthouse', previews: true })).body?.pictures[0].preview ?? 'data:image/webp;base64,AA', 'data:image/webp;base64,AA')
  const added = await w.registry.run(person, 'slates.addPicture', { shareId: 'demo', pictureId: CREDIT.id })
  assert.equal(added.status, 201)
  assert.match(added.body.message, /^Added "Lighthouse Village"\. The Cleveland Museum of Art, CC0 1\.0\./)
  const nodes = w.slate('demo').nodes
  const note = (typeof nodes === 'string' ? JSON.parse(nodes) : nodes).find((n) => n.options.id === added.body.nodeId)
  assert.equal(note.options.image, added.body.url)
  assert.deepEqual([note.options.width, note.options.height], [320, 213])
  assert.equal(pictureCreditOf(note.options).line, creditLine(CREDIT))
  // refused in words, before anything is saved
  await assert.rejects(w.registry.run(person, 'slates.addPicture', { shareId: 'demo', pictureId: 'aic:999' }), { status: 400, message: GONE })
  await assert.rejects(w.registry.run(person, 'slates.addPicture', { shareId: 'demo', pictureId: CREDIT.id, x: 5 }), { status: 400 })
  await assert.rejects(w.registry.run({ ...person, userId: 'stranger' }, 'slates.addPicture', { shareId: 'demo', pictureId: CREDIT.id }), { status: 403 })
})

test('an agent on the API adds a picture as a suggestion, and a note that is not saved leaves no file', async () => {
  const w = await actionWorld()
  let n = 0
  w.deps.suggestions = createSuggestionStore({ collection: memoryCollection(), controls: memoryCollection(), identify: w.presence.identify, applyPlan: async () => { throw new Error('not used') }, findName: async () => 'Ada', newId: () => `s${++n}` })
  w.deps.agentOptions = { editDirectly: () => false }
  const { id } = await w.mint(['slates:read', 'slates:write'], 'owner')
  const agent = principalFromToken({ token: { _id: id, userId: 'owner', name: 'Helper', scopes: ['slates:read', 'slates:write'] } })
  const out = await w.registry.run(agent, 'slates.addPicture', { shareId: 'demo', pictureId: CREDIT.id })
  assert.deepEqual([out.status, out.body.outcome, out.body.credit.license], [202, 'suggested', 'CC0 1.0'])
  assert.equal(w.kept.length, 1)
  await assert.rejects(w.registry.run({ ...agent, scopes: ['slates:read'] }, 'slates.addPicture', { shareId: 'demo', pictureId: CREDIT.id }), { status: 403 })
  w.deps.photoAllowed = () => false
  await assert.rejects(w.registry.run(agent, 'slates.addPicture', { shareId: 'demo', pictureId: CREDIT.id }))
  assert.equal(w.removed.length, 1)
})

const written = (letters) => 'The house stands by a river. '.repeat(Math.ceil(letters / 29)).slice(0, letters)

test('a picture with more than 20,000 letters written about it is not offered, by a search or by its id: they are all read, or none', async () => {
  assert.equal(MOST_WRITTEN, 20_000)
  const w = world({ aic: [
    aicWork(1, 'Lighthouse', { description: written(19_000) }),
    aicWork(2, 'Lighthouse', { description: written(20_000) }),
    aicWork(3, 'Lighthouse', { subject_titles: Array(2001).fill('lighthouse') }),
    aicWork(4, 'Lighthouse', { alt_titles: [written(10_000)], thumbnail: { width: 3000, height: 2000, alt_text: written(10_000) } }),
    aicWork(5, 'Lighthouse', { description: `${written(19_000)} A nude stands by the door.` }),
    aicWork(6, 'Lighthouse', { description: `${written(4_000_000)} A nude stands by the door.` }),
  ] })
  assert.deepEqual((await w.search.search({ query: 'lighthouse' })).records.map((r) => r.id), ['aic:1'])
  assert.equal((await w.search.take('aic:1')).credit.id, 'aic:1')
  for (const id of ['aic:2', 'aic:3', 'aic:4', 'aic:5', 'aic:6']) await assert.rejects(w.search.take(id), { code: 'invalid', message: GONE }, id)
})

test('an answer full of long descriptions does not hold the server: others are answered between two pictures', async () => {
  const w = world({ aic: Array.from({ length: 40 }, (_, i) => aicWork(i + 1, 'Lighthouse', { subject_titles: ['lighthouses'], classification_titles: ['painting'], description: written(19_000) })), limits: { requestMs: 120_000, sourceMs: 120_000, searchMs: 120_000 } }) // (a painting's text is read the longest)
  let longest = 0, on = true, before = process.cpuUsage()
  // (its own work between two looks, however busy the machine is)
  const look = () => { const { user, system } = process.cpuUsage(before); longest = Math.max(longest, (user + system) / 1000); before = process.cpuUsage(); if (on) setImmediate(look) }
  setImmediate(look)
  // (work is counted, not time: a busy machine may take long over it, and the looks end with the search however it ends)
  const { records } = await w.search.search({ query: 'lighthouse' }).finally(() => { on = false })
  look() // (what ran since the last look: without a pause, all of it)
  assert.ok(records.length > 0)
  assert.ok(longest < 150, `held for ${Math.round(longest)} ms of work`)
})

test('what a collection writes is read once from left to right, however long, and an ordinary text as before', () => {
  const record = (about) => ({ id: 'aic:1', title: 'Red barn', labels: ['barns'], words: ['painting'], titles: [], about })
  const work = (run) => { const from = process.cpuUsage(); run(); const { user, system } = process.cpuUsage(from); return (user + system) / 1000 } // (its own work, however busy the machine is)
  for (const long of ['<'.repeat(80000), '<p '.repeat(40000), '('.repeat(80000)]) {
    assert.ok(work(() => plainText(long)) < 500, 'plainText')
    for (const [what, more] of [['about', { about: long }], ['title', { title: long }], ['label', { labels: [long] }]]) assert.ok(work(() => mayShow({ ...record(''), ...more })) < 500, `mayShow, ${what} ${long.slice(0, 2)}`)
  }
  assert.equal(plainText('<em>The</em> <a href="https://example.com/x">red</a><br/>barn'), 'The red barn')
  assert.equal(mayShow(record('<p>A red barn <em>in winter</em>.</p>')), mayShow(record('A red barn in winter.')))
})

test('one or many of a thing is the same word, also where English makes its plural another way', async () => {
  const { inPlural, stem } = await import('../web/app/server/pictures/words.mjs')
  for (const [one, many] of [['dog', 'dogs'], ['butterfly', 'butterflies'], ['beach', 'beaches'], ['fisherman', 'fishermen'], ['roman soldier', 'roman soldiers'], ['wolf', 'wolves'], ['human', 'humans'], ['roman', 'romans']]) {
    assert.equal(inPlural(one), many)
    assert.equal(stem(many.split(' ').at(-1)), one.split(' ').at(-1))
  }
  for (const word of ['specimen', 'human', 'grass']) assert.equal(stem(word), word)
  for (const word of ['dogs', 'fishermen', '花', '']) assert.equal(inPlural(word), null)
})

test('a page of a sketchbook goes behind a finished picture, and a person called by the word is not the thing', async () => {
  const { shows } = await import('../web/app/server/pictures/words.mjs')
  const step = (title, labels = [], word = 'river') => shows([word], { title, labels, kind: 'picture' }).step
  assert.deepEqual([step('River Landscape'), step('Kalama, Columbia River (from Sketchbook)'), step('Sketchbook, page 44: River View')], [1, 2, 2])
  assert.deepEqual([step('Study of Clouds', [], 'cloud'), step('Miss Apricot-Cloud', [], 'cloud')], [1, 4])
})

test('one picture kept by two museums, or two leaves of one story, stand once on the first page', async () => {
  const { inOrder } = await import('../web/app/server/pictures/words.mjs')
  const of = (id, title, by) => ({ id, title, by, labels: [], kind: 'picture' })
  const page = (word, ...lanes) => { const { records, first } = inOrder([word], lanes, 6); return records.slice(0, first).map(({ id }) => id) }
  assert.deepEqual(page('windmill', [of('a', 'The Windmill', 'Rembrandt van Rijn')], [of('b', 'The Windmill', 'Rembrandt (Rembrandt van Rijn)'), of('c', 'The Windmill', 'Jules Dupré')]), ['a', 'c'])
  assert.deepEqual(page('owl', [of('a', 'Nushirwan Listens to the Owls (recto): Persian Verses', ''), of('b', 'Nushirwan Listens to the Owls (recto); the Story of his Minister from a Khamsa', ''), of('c', 'Owls: Two Studies', ''), of('d', 'Owls on a Branch', '')]), ['a', 'c', 'd'])
  assert.deepEqual(page('horse', [of('a', 'Racing Scenes: A Horse Arriving', 'Carle Vernet'), of('b', 'Racing Scenes: The Jockey Mounting the Horse', 'Carle Vernet')]), ['a', 'b'])
})

// museum-reader, 2026-12-28: "country road" lost four of five, "market street" both of its streets.
test('words a title says side by side are what was asked for, not somebody\'s name', async () => {
  const { shows } = await import('../web/app/server/pictures/words.mjs')
  const step = (wish, title, more = {}) => shows(searchWords(wish), { title, labels: [], kind: 'picture', ...more }).step
  for (const [wish, title] of [['country road', 'Women on a Country Road'], ['market street', 'View in South Market Street, Boston'], ['saint george', 'Saint George and the Dragon'], ['George Washington', 'Portrait of George Washington'], ['portrait of a woman', 'Portrait of a Woman'], ['portrait', 'Portrait of a Woman'],
    ['woman', 'Portrait of a Woman'], ['dog', 'Portrait of a Lady with a Dog'], ['old man', 'Portrait of an Old Man'], ['king', 'Portrait of King Charles'], ['village', 'Village Street']]) assert.equal(step(wish, title), 1, wish)
  for (const [wish, title] of [['rose', 'Miss Rose'], ['church', 'Church Street'], ['cloud', 'Saint-Cloud'], ['fox', 'Portrait of Charles Fox'], ['rose', 'Bookplate of A. Rose']]) assert.equal(step(wish, title), 4, title)
})

test('of two titles that say all words, the one that says them side by side comes first', async () => {
  const w = world({ aic: [aicWork(1, 'David Garrick as King Lear', { subject_titles: ['kings', 'david'] }), aicWork(2, 'King David Kneeling in Penitence', { term_titles: [] })] })
  assert.deepEqual((await w.search.search({ query: 'king david', thumbnails: false })).records.map((r) => r.id), ['aic:2', 'aic:1'])
})

const ofDogs = (from, count, more) => Array.from({ length: count }, (_, i) => aicWork(from + i, `${from < 20 ? 'Morning' : 'Evening'} ${i} at ${['noon', 'home', 'sea', 'work', 'play', 'rest', 'dawn', 'dusk', 'war', 'school'][i]}`, { artist_title: `Painter ${from + i}`, classification_titles: ['painting'], artwork_type_title: 'Painting', term_titles: [], ...more }))
test('the first page is full where enough pictures here show it, the surest first; things still wait', async () => {
  const many = Array.from({ length: 14 }, (_, i) => `label ${i}`)
  const sure = ofDogs(1, 4, { subject_titles: ['dogs'] }), somewhere = ofDogs(20, 5, { subject_titles: ['dogs', ...many] })
  const bowls = [cmaWork(40, 'Dog Bowl', { type: 'Ceramic' }), cmaWork(41, 'Dog Jar', { type: 'Ceramic' })]
  const page = async (works) => { const { records, more } = await world(works).search.search({ query: 'dog', limit: 6, thumbnails: false }); return [records.map((r) => Number(r.id.split(':')[1])), more] }
  assert.deepEqual(await page({ aic: [...somewhere, ...sure], cma: bowls }), [[1, 2, 3, 4, 20, 21], true])
  assert.deepEqual(await page({ aic: [...somewhere.slice(0, 1), ...sure], cma: bowls }), [[1, 2, 3, 4, 20], true], 'rather few than bowls')
  // the next sheets of one set make it full, the same picture again never does
  const plates = ['one', 'two', 'three', 'one'].map((name, i) => aicWork(60 + i, `Dog Racing on the Village Green, Plate ${name}`, { artist_title: 'One Maker', subject_titles: ['dogs'] }))
  assert.deepEqual(await page({ aic: [...sure.slice(0, 1), ...plates], cma: bowls }), [[60, 1, 61, 62], true])
  assert.deepEqual(await page({ aic: [sure[0], ...somewhere], cma: bowls }), [[1, 20, 21, 22, 23, 24], true])
})

test('a search says when no collection was asked for it: its answers were here', async () => {
  const works = { aic: ofDogs(1, 9, { subject_titles: ['dogs'] }), met: dogs }
  const w = world(works)
  const search = async (page) => { const { asked } = await w.search.search({ query: 'dog', limit: 6, page }); return asked }
  assert.deepEqual([await search(0), await search(1), await search(0)], [undefined, false, false], 'small pictures are no search')
  w.tick(61 * 60_000)
  assert.equal(await search(1), undefined, 'an hour later they are asked again')
  // one left out is tried again beside a search, by a request nobody waits for
  const down = world({ ...works, cma: [cmaWork(90, 'Dog')], fail: { 'api.artic.edu': 500 }, limits: { downAfter: 1 } })
  const ask = async () => { const before = down.asked.length; const { asked } = await down.search.search({ query: 'dog', thumbnails: false }); await settle(); return [asked, down.asked.length > before] }
  assert.deepEqual(await ask(), [undefined, true])
  down.tick(10 * 60_000)
  assert.deepEqual(await ask(), [false, true])
  // two at once ask once, and that is a request for both
  const two = world(works)
  assert.deepEqual((await Promise.all([1, 2].map(() => two.search.search({ query: 'dog', thumbnails: false })))).map(({ asked }) => asked), [undefined, undefined])
})

test('here: only what is here already, and no request; null where a collection would have to be asked', async () => {
  const { memory } = rowsOf()
  const w = world({ aic: ofDogs(1, 9, { subject_titles: ['dogs'] }), met: dogs, memory })
  const here = async (one, more = {}) => { const before = one.asked.length; const found = await one.search.search({ query: 'dog', limit: 6, page: 1, here: true, thumbnails: false, ...more }); return [found && found.records.length, one.asked.length - before] }
  assert.deepEqual(await here(w), [null, 0])
  await w.search.search({ query: 'dog', limit: 6, thumbnails: false })
  assert.deepEqual([await here(w), await here(w, { query: 'cat' })], [[6, 0], [null, 0]])
  await settle()
  assert.deepEqual(await here(world({ memory })), [null, 0], 'another server has The Met\'s answer only')
  // one left out is no reason to wait, and is not tried by this either; all of them left out is
  const down = world({ aic: ofDogs(1, 9, { subject_titles: ['dogs'] }), fail: { 'openaccess-api.clevelandart.org': 500 }, limits: { downAfter: 1 } })
  await down.search.search({ query: 'dog', limit: 6, thumbnails: false })
  for (const ms of [0, 10 * 60_000]) { down.tick(ms); assert.deepEqual(await here(down), [3, 0]) }
  const none = world({ fail: { 'openaccess-api.clevelandart.org': 500, 'api.artic.edu': 500, 'collectionapi.metmuseum.org': 500 }, limits: { downAfter: 1 } })
  await assert.rejects(none.search.search({ query: 'dog', thumbnails: false }))
  assert.deepEqual(await here(none), [null, 0])
})

test('a color a museum lists counts beside the thing, and is no thing alone', async () => {
  const { shows } = await import('../web/app/server/pictures/words.mjs')
  const step = (wish, title, labels) => shows(searchWords(wish), { title, labels, kind: 'picture' }).step
  assert.deepEqual([step('white rose', 'Roses in a Bowl', ['still life', 'white (color)']), step('rose', 'Lady Reading', ['rose (color)'])], [1, 4])
})

test('an answer of The Met that makes no sense says nothing about the word for longer than an hour', async () => {
  for (const [name, body, told] of [['empty', { total: 0, objectIDs: [] }, true], ['as it said it before', { total: 0, objectIDs: null }, true], ['null', null], ['a list', []], ['an error said with 200', { message: 'busy' }], ['words', { objectIDs: 'x' }], ['no numbers', { total: 3, objectIDs: [null, 'x', 1.5] }]]) {
    const { rows, memory } = rowsOf()
    const asked = []
    const search = createPictureSearch({ memory, used: async () => 0, fetch: async (url) => { if (/metmuseum/.test(url)) asked.push(new URL(url).searchParams.get('q')); return { bytes: Buffer.from(JSON.stringify(/metmuseum/.test(url) ? body : { data: [] })) } } })
    await search.search({ query: 'gnu', thumbnails: false })
    await settle()
    assert.deepEqual([asked, rows.has('met empty|gnu')], told ? [['gnu', 'gnus'], true] : [['gnu'], false], name)
    await search.search({ query: 'gnu', thumbnails: false })
    assert.equal(asked.length, told ? 2 : 1, `${name}: not asked again within the hour`)
  }
})
