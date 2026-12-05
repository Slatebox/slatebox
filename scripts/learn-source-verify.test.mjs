// The one source checker (web/app/server/learn/source-verify.mjs), with an injected fetch: no network.
//   - a fact or artifact is confirmed only by its own page holding its check phrase (an artifact's page must answer 200);
//   - a bot check is fetched again, up to three tries, and a page many items cite is fetched once;
//   - a quote is 25 words or fewer and found verbatim on its source page;
//   - a video needs the provider's oEmbed with the same title and publisher (fetched only from the provider's host), a
//     watch page that answers 200, and a publisher a confirmed artifact names or the allowlist holds;
//   - the builder's candidates come back stamped { status: 'verified', verifiedAt }, and anything unconfirmed is dropped;
//   - scripts/learn-course-sources.mjs checks through this same module.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  BUILDER_RULES, COURSE_VIDEO_PUBLISHERS, EXCERPT_LIMITS, FACT_LIMITS, SOURCE_LIMITS, createSourceVerifier, excerptAround, excerptWithFacts, findPhrase, orgNames, pageDate, pageWords, plainPhrase, safeFetchUrl, sameOrganization, videoPublishersFrom,
} from '../web/app/server/learn/source-verify.mjs'

const filler = ' '.repeat(10) + 'Lorem ipsum dolor sit amet. '.repeat(40)
const html = (body) => `<!doctype html><html><head><style>p{}</style><script>var x = "not words"</script></head><body><p>${body}</p>${filler}</body></html>`
const PAPER = 'https://example.org/paper'
const VIDEO = 'https://www.youtube.com/watch?v=d95J8yzvjbQ'
const OEMBED_AT = `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(VIDEO)}`

/** A fake web: address → answer, or a list of answers given in turn. Every call is kept. */
function fakeWeb(routes) {
  const calls = []
  const left = new Map(Object.entries(routes).map(([url, answer]) => [url, Array.isArray(answer) ? [...answer] : [answer]]))
  const fetchUrl = async (url, options) => {
    calls.push({ url, options })
    const queue = left.get(url)
    if (!queue) return { status: 404, text: '' }
    return queue.length > 1 ? queue.shift() : queue[0]
  }
  return { fetchUrl, calls }
}
const ok = (body) => ({ status: 200, text: html(body) })
const oembed = (title, author_name) => ({ status: 200, text: JSON.stringify({ title, author_name }) })
const verifier = (routes, extra = {}) => {
  const web = fakeWeb(routes)
  const sleeps = []
  const v = createSourceVerifier({ fetchUrl: web.fetchUrl, sleep: async (ms) => { sleeps.push(ms) }, now: () => new Date('2026-12-03T12:00:00Z'), ...extra })
  return { v, web, sleeps }
}

test('page words: tags, scripts, styles and footnote marks out; entities and curly quotes plain', () => {
  const words = pageWords('<p>It&#8217;s &ldquo;x&rdquo; &amp; &quot;y&quot;<sup class="reference">[1]</sup></p><script>secret()</script>')
  assert.equal(words.trim(), 'It\'s &ldquo;x&rdquo; & "y"')
  assert.equal(plainPhrase(' the  “model’s”  words '), 'the "model\'s" words')
})

test('the limits are the ones the design names', () => {
  assert.equal(SOURCE_LIMITS.pageBytes, 2 * 1024 * 1024)
  assert.equal(SOURCE_LIMITS.pageMs, 15_000)
  assert.equal(SOURCE_LIMITS.tries, 3)
  assert.equal(SOURCE_LIMITS.quoteWords, 25)
})

test('a fact is confirmed only when its page holds its check phrase', async () => {
  const { v } = verifier({ [PAPER]: ok('We trained a large, deep network.') })
  assert.deepEqual(await v.checkFact({ source: PAPER, check: 'a large, deep network' }), { status: 200, confirmed: true })
  assert.deepEqual(await v.checkFact({ source: PAPER, check: 'a small network' }), { status: 200, confirmed: false, reason: 'check_missing' })
  assert.equal((await v.checkFact({ source: PAPER, check: '' })).confirmed, false, 'an empty check confirms nothing')
})

test('an artifact needs a 200 and its check phrase; a missing page is unavailable', async () => {
  const { v } = verifier({ [PAPER]: ok('Attention is all you need.'), 'https://example.org/gone': { status: 404, text: '' } })
  assert.equal((await v.checkArtifact({ url: PAPER, check: 'Attention is all you need' })).confirmed, true)
  assert.deepEqual(await v.checkArtifact({ url: 'https://example.org/gone', check: 'x' }), { status: 404, confirmed: false, reason: 'page_unavailable' })
})

test('a 2xx that is not a 200 (a WAF challenge answers 202) does not confirm an artifact', async () => {
  const { v } = verifier({ [PAPER]: { status: 202, text: html('Attention is all you need.') } })
  assert.equal((await v.checkArtifact({ url: PAPER, check: 'Attention is all you need' })).confirmed, false)
})

test('a bot check is fetched again, three tries at most, and a page is fetched once for every item that cites it', async () => {
  const challenge = { status: 200, text: '<html><script>challenge()</script></html>' }
  const { v, web, sleeps } = verifier({ [PAPER]: [challenge, challenge, ok('the real words')] })
  assert.equal((await v.checkArtifact({ url: PAPER, check: 'the real words' })).confirmed, true)
  assert.equal((await v.checkFact({ source: PAPER, check: 'the real words' })).confirmed, true)
  assert.equal(web.calls.length, 3)
  assert.deepEqual(sleeps, [SOURCE_LIMITS.retryMs, SOURCE_LIMITS.retryMs])

  const stuck = verifier({ [PAPER]: challenge })
  assert.equal((await stuck.v.checkArtifact({ url: PAPER, check: 'the real words' })).confirmed, false)
  assert.equal(stuck.web.calls.length, 3, 'never a fourth try')
  assert.equal(stuck.sleeps.length, 2)
})

test('pages are asked for as text, never through a host allowlist', async () => {
  const { v, web } = verifier({ [PAPER]: ok('words') })
  await v.checkFact({ source: PAPER, check: 'words' })
  assert.ok(web.calls[0].options.contentTypes.includes('text/html'))
  assert.equal(web.calls[0].options.allowHosts, undefined)
})

test('a quote is found verbatim, curly quotes and all, and is 25 words or fewer', async () => {
  const { v, web } = verifier({ [PAPER]: ok('Our goal is to advance digital intelligence in the way that&#8217;s most likely to benefit humanity.') })
  assert.equal((await v.checkQuote({ text: 'advance digital intelligence in the way that’s most likely', source: PAPER })).confirmed, true)
  assert.equal((await v.checkQuote({ text: 'advance digital intelligence', source: PAPER, check: 'not on the page' })).confirmed, false, 'its check phrase too')
  assert.deepEqual(await v.checkQuote({ text: 'advance analog intelligence', source: PAPER }), { status: 200, confirmed: false, reason: 'quote_missing' })
  const before = web.calls.length
  const long = Array.from({ length: 26 }, (_, i) => `w${i}`).join(' ')
  assert.deepEqual(await v.checkQuote({ text: long, source: PAPER }), { status: 0, confirmed: false, reason: 'quote_long' })
  assert.equal(web.calls.length, before, 'a long quote is refused before any fetch')
})

test('a video: same title and publisher from oEmbed, the provider host only, a 200 watch page, a cited publisher', async () => {
  const { v, web } = verifier({ [OEMBED_AT]: oembed('AlphaGo - The Movie', 'Google DeepMind'), [VIDEO]: { status: 200, text: '' } })
  const media = { url: VIDEO, title: 'AlphaGo - The Movie', publisher: 'Google DeepMind' }
  assert.deepEqual(await v.checkVideo(media, { citedOrgs: ['Google DeepMind'] }), { status: 200, title: 'AlphaGo - The Movie', publisher: 'Google DeepMind', confirmed: true })
  const asked = web.calls.find((call) => call.url === OEMBED_AT)
  assert.deepEqual(asked.options.allowHosts, ['www.youtube.com'])
  // the same video with no artifact naming its publisher, and the publisher not on the allowlist
  assert.equal((await v.checkVideo(media, { citedOrgs: [] })).reason, 'publisher_unknown')
  // an org named alongside another ("EMBL-EBI and Google DeepMind") counts
  assert.equal((await v.checkVideo(media, { citedOrgs: ['EMBL-EBI and Google DeepMind'] })).confirmed, true)
})

test('a video on the allowlist needs no citing artifact; settings add to the allowlist', async () => {
  const ted = 'https://www.youtube.com/watch?v=40riCqvRoMs'
  const routes = { [`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(ted)}`]: oembed('How we teach computers', 'TED'), [ted]: { status: 200, text: '' } }
  const { v } = verifier(routes)
  assert.equal((await v.checkVideo({ url: ted, title: 'How we teach computers', publisher: 'TED' })).confirmed, true)
  assert.ok(COURSE_VIDEO_PUBLISHERS.includes('TED'))

  const city = { [`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(ted)}`]: oembed('How we teach computers', 'City Museum'), [ted]: { status: 200, text: '' } }
  const before = verifier(city)
  assert.equal((await before.v.checkVideo({ url: ted, title: 'How we teach computers', publisher: 'City Museum' })).reason, 'publisher_unknown')
  const after = verifier(city, { videoPublishers: videoPublishersFrom({ learn: { courseVideoPublishers: ['City Museum', '', 7] } }) })
  assert.equal((await after.v.checkVideo({ url: ted, title: 'How we teach computers', publisher: 'City Museum' })).confirmed, true)
  assert.deepEqual(videoPublishersFrom({}), [...COURSE_VIDEO_PUBLISHERS])
})

test('a video is dropped when oEmbed disagrees, is silent, the watch page fails, or the host is not YouTube or Vimeo', async () => {
  const media = { url: VIDEO, title: 'AlphaGo - The Movie', publisher: 'Google DeepMind' }
  const cited = { citedOrgs: ['Google DeepMind'] }
  assert.equal((await verifier({ [OEMBED_AT]: oembed('Another title', 'Google DeepMind'), [VIDEO]: { status: 200 } }).v.checkVideo(media, cited)).reason, 'oembed_mismatch')
  assert.equal((await verifier({ [OEMBED_AT]: oembed('AlphaGo - The Movie', 'DeepMind Fan Clips'), [VIDEO]: { status: 200 } }).v.checkVideo(media, cited)).reason, 'oembed_mismatch')
  assert.equal((await verifier({ [OEMBED_AT]: { status: 200, text: 'not json' }, [VIDEO]: { status: 200 } }).v.checkVideo(media, cited)).reason, 'oembed_missing')
  assert.equal((await verifier({ [OEMBED_AT]: oembed('AlphaGo - The Movie', 'Google DeepMind'), [VIDEO]: { status: 410 } }).v.checkVideo(media, cited)).reason, 'watch_unavailable')
  const elsewhere = verifier({})
  assert.equal((await elsewhere.v.checkVideo({ url: 'https://videos.example.com/watch/1', title: 't', publisher: 'p' }, cited)).reason, 'video_provider')
  assert.equal(elsewhere.web.calls.length, 0)
})

test('Vimeo is checked through its own oEmbed host', async () => {
  const url = 'https://vimeo.com/76979871'
  const at = `https://vimeo.com/api/oembed.json?url=${encodeURIComponent(url)}`
  const { v, web } = verifier({ [at]: oembed('The New Vimeo Player', 'Vimeo Staff'), [url]: { status: 200 } }, { videoPublishers: ['Vimeo Staff'] })
  assert.equal((await v.checkVideo({ url, title: 'The New Vimeo Player', publisher: 'Vimeo Staff' })).confirmed, true)
  assert.deepEqual(web.calls.find((call) => call.url === at).options.allowHosts, ['vimeo.com'])
})

test('the same organization: the same words, or one plus Research, AI or Labs; never a looser contains', () => {
  assert.equal(sameOrganization('IBM', 'IBM Research'), true)
  assert.equal(sameOrganization('The Linux Foundation', 'Linux Foundation'), true)
  assert.equal(sameOrganization('OpenAI', 'openai'), true)
  assert.equal(sameOrganization('IBM', 'IBM Research Fans'), false)
  assert.equal(sameOrganization('Google', 'Google DeepMind'), false)
  assert.equal(sameOrganization('', 'IBM'), false)
  assert.deepEqual(orgNames('EMBL-EBI and Google DeepMind'), ['EMBL-EBI', 'Google DeepMind'])
  assert.deepEqual(orgNames('Computer History Museum, with Google'), ['Computer History Museum', 'Google'])
})

test('the builder\'s candidates: confirmed items stamped, everything else dropped with its reason', async () => {
  const NEWS = 'https://news.example.org/story'
  const { v } = verifier({
    [PAPER]: ok('We present AlphaGo, a program by Google DeepMind. It beat a champion in 2016.'),
    [NEWS]: ok('This page says something else.'),
    [OEMBED_AT]: oembed('AlphaGo - The Movie', 'Google DeepMind'),
    [VIDEO]: { status: 200 },
  })
  const result = await v.verifySources([
    { kind: 'video', media: { url: VIDEO, title: 'AlphaGo - The Movie', publisher: 'Google DeepMind', credit: 'Google DeepMind' } },
    { kind: 'artifact', artifact: { id: 'a1', url: PAPER, title: 'AlphaGo', org: 'Google DeepMind', check: 'We present AlphaGo' }, quote: { text: 'It beat a champion in 2016.', by: 'DeepMind' } },
    { kind: 'artifact', artifact: { id: 'a2', url: NEWS, title: 'News', org: 'News Org', check: 'AlphaGo' } },
    { kind: 'artifact', artifact: { id: 'a3', url: PAPER, title: 'No check' } },
    { kind: 'artifact', artifact: { id: 'a4', url: PAPER, org: 'Google DeepMind', check: 'We present AlphaGo' }, quote: { text: 'A sentence that is not there.', by: 'x' } },
    { kind: 'tweet', url: 'https://example.org' },
  ])
  const stamp = { status: 'verified', verifiedAt: '2026-12-03T12:00:00.000Z' }
  assert.deepEqual(result.artifacts.map((a) => a.id), ['a1', 'a4'])
  assert.deepEqual({ status: result.artifacts[0].status, verifiedAt: result.artifacts[0].verifiedAt }, stamp)
  assert.deepEqual(result.quotes, [{ text: 'It beat a champion in 2016.', by: 'DeepMind', source: PAPER, artifactUrl: PAPER, ...stamp }])
  assert.equal(result.videos.length, 1, 'the video counts the publisher of an artifact confirmed in the same run, whatever the order given')
  assert.equal(result.videos[0].verifiedAt, stamp.verifiedAt)
  assert.deepEqual(result.dropped.map((d) => d.reason).sort(), ['artifact_incomplete', 'check_missing', 'quote_missing', 'unknown_kind'])
  // a confirmed artifact keeps its page's words around the check phrase, for the builder to draft from
  assert.ok(result.artifacts[0].excerpt.startsWith('We present AlphaGo, a program by Google DeepMind. It beat a champion in 2016.'), result.artifacts[0].excerpt)
})

test('excerptAround: the page\'s words around a phrase it holds, cut at sentence ends, none when the phrase is absent', () => {
  const before = 'Menu Home About. ' + 'An earlier sentence sits here. '.repeat(40)
  const after = 'It flew in 1969. '.repeat(120)
  const page = `${before}The lunar module landed at 4:17 p.m. on July 20, 1969. ${after}`
  const cut = excerptAround(page, 'The lunar module landed at 4:17 p.m.')
  assert.ok(cut.includes('The lunar module landed at 4:17 p.m. on July 20, 1969.'))
  assert.ok(/^An earlier sentence/.test(cut), 'starts at a sentence')
  assert.ok(cut.endsWith('.'), 'ends at a sentence')
  assert.ok(cut.length <= EXCERPT_LIMITS.before + EXCERPT_LIMITS.after + 60, String(cut.length))
  assert.ok(!cut.includes('Menu Home'), 'only the window around the phrase')
  assert.equal(excerptAround(page, 'A phrase the page does not hold'), '')
  assert.equal(excerptAround('', 'anything'), '')
  // curly quotes in the phrase match the page's plain ones, as the check does
  assert.ok(excerptAround('He said "one small step" there. More text follows here.', 'said “one small step”').includes('one small step'))
})

test('a video\'s publisher counts only when the artifact naming it was confirmed', async () => {
  const { v } = verifier({ [PAPER]: { status: 404, text: '' }, [OEMBED_AT]: oembed('AlphaGo - The Movie', 'Google DeepMind'), [VIDEO]: { status: 200 } })
  const result = await v.verifySources([
    { kind: 'artifact', artifact: { url: PAPER, org: 'Google DeepMind', check: 'AlphaGo' } },
    { kind: 'video', media: { url: VIDEO, title: 'AlphaGo - The Movie', publisher: 'Google DeepMind' } },
  ])
  assert.deepEqual(result.artifacts, [])
  assert.deepEqual(result.videos, [])
  assert.deepEqual(result.dropped.map((d) => d.reason), ['page_unavailable', 'publisher_unknown'])
  assert.deepEqual(await v.verifySources('not a list'), { artifacts: [], quotes: [], videos: [], dropped: [] })
})

test('builder guardrails: a one-word check or quote confirms nothing, even when the page holds it', async () => {
  const { v } = verifier({ [PAPER]: ok('We present AlphaGo, a program by Google DeepMind. It beat a champion in 2016.') })
  const result = await v.verifySources([
    { kind: 'artifact', artifact: { id: 'short', url: PAPER, org: 'Google DeepMind', check: 'AlphaGo' } },
    { kind: 'artifact', artifact: { id: 'fine', url: PAPER, org: 'Google DeepMind', check: 'We present AlphaGo' }, quote: { text: 'champion', by: 'x' } },
  ])
  assert.deepEqual(result.artifacts.map((a) => a.id), ['fine'])
  assert.deepEqual(result.quotes, [])
  assert.deepEqual(result.dropped.map((d) => d.reason), ['check_short', 'quote_short'])
  assert.ok(BUILDER_RULES.checkWords >= 3 && BUILDER_RULES.checkChars >= 12 && BUILDER_RULES.quoteMinWords >= 3)
})

test('builder guardrails: an artifact org vouches for a video publisher only when its own page names it', async () => {
  // a page the model was steered to, claiming an org it never names, cannot open the video allowlist to any channel
  const { v } = verifier({
    [PAPER]: ok('A short note about board games and a champion match.'),
    [OEMBED_AT]: oembed('Watch this now', 'Spam Channel'),
    [VIDEO]: { status: 200 },
  })
  const result = await v.verifySources([
    { kind: 'artifact', artifact: { url: PAPER, org: 'Spam Channel', check: 'about board games' } },
    { kind: 'video', media: { url: VIDEO, title: 'Watch this now', publisher: 'Spam Channel' } },
  ])
  assert.equal(result.artifacts.length, 1, 'the artifact itself is confirmed by its check phrase')
  assert.deepEqual(result.videos, [])
  assert.deepEqual(result.dropped.map((d) => d.reason), ['publisher_unknown'])
})

test('builder guardrails: a link that lands on another site is dropped (shorteners), a DOI and a same-site redirect are not', async () => {
  const body = ok('We present AlphaGo, a program by Google DeepMind.')
  const { v } = verifier({
    'https://short.example/x': { ...body, url: 'https://spam.example/landing' },
    'https://example.org/old': { ...body, url: 'https://www.example.org/new' },
    'https://doi.org/10.1/abc': { ...body, url: 'https://journal.example/abc' },
  })
  const result = await v.verifySources([
    { kind: 'artifact', artifact: { id: 'short', url: 'https://short.example/x', check: 'We present AlphaGo' } },
    { kind: 'artifact', artifact: { id: 'same', url: 'https://example.org/old', check: 'We present AlphaGo' } },
    { kind: 'artifact', artifact: { id: 'doi', url: 'https://doi.org/10.1/abc', check: 'We present AlphaGo' } },
  ])
  assert.deepEqual(result.artifacts.map((a) => a.id), ['same', 'doi'])
  assert.deepEqual(result.dropped.map((d) => d.reason), ['redirected_off_site'])
})

test('builder guardrails: one call checks a capped number of candidates; a gone page is not fetched again', async () => {
  const { v, web, sleeps } = verifier({})
  const many = Array.from({ length: SOURCE_LIMITS.candidates + 5 }, (_, i) => ({ kind: 'artifact', artifact: { url: `https://example.org/${i}`, check: 'some words here' } }))
  const result = await v.verifySources(many)
  assert.equal(result.dropped.filter((d) => d.reason === 'too_many').length, 5)
  assert.equal(web.calls.length, SOURCE_LIMITS.candidates, 'a 404 is asked for once, never three times')
  assert.deepEqual(sleeps, [])
})

test('the safeFetch adapter never throws: a refused address answers status 0 and why', async () => {
  const got = await safeFetchUrl()('http://example.org/plain-http', {})
  assert.equal(got.status, 0)
  assert.match(got.error, /https/)
  const local = await safeFetchUrl()('https://localhost/x', {})
  assert.equal(local.status, 0)
})

test('scripts/learn-course-sources.mjs checks through this module and has no fetcher of its own', () => {
  const cli = readFileSync(new URL('./learn-course-sources.mjs', import.meta.url), 'utf8')
  assert.match(cli, /import \{ createSourceVerifier \} from '\.\.\/web\/app\/server\/learn\/source-verify\.mjs'/)
  assert.doesNotMatch(cli, /\bfetch\(/)
  assert.doesNotMatch(cli, /oembed\.json|youtube\.com\/oembed/)
})

test('the checker module needs no Meteor', () => {
  const source = readFileSync(new URL('../web/app/server/learn/source-verify.mjs', import.meta.url), 'utf8')
  assert.doesNotMatch(source, /from 'meteor\//)
  assert.match(source, /from '\.\.\/common\/safe-fetch\.mjs'/)
})

// ---- the builder's near match and page dates (fix/course-builder-depth, 2026-12-05) ----------------------------------

test('findPhrase: the exact words, or the same words with only case, punctuation and spacing different; never another word', () => {
  const page = pageWords(html('Scientists believe that the Earth’s surface is broken into a number of shifting slabs, or plates. Plates move about 3 cm a year.'))
  assert.ok(findPhrase(page, 'the Earth\'s surface is broken into'), 'exact (curly quote made plain)')
  const loose = findPhrase(page, 'scientists believe that the earths surface')
  assert.equal(loose, null, 'a word written differently (earths for Earth\'s) is another word')
  const cased = findPhrase(page, 'shifting slabs or plates')
  assert.ok(cased, 'a comma left out')
  assert.equal(page.slice(cased.at, cased.at + cased.length), 'shifting slabs, or plates')
  assert.ok(findPhrase(page, 'PLATES MOVE ABOUT 3 CM A YEAR'), 'case')
  assert.equal(findPhrase(page, 'plates move about 4 cm a year'), null, 'a different number is not the page')
  assert.equal(findPhrase(page, 'plates move roughly 3 cm a year'), null, 'a paraphrase is not the page')
  assert.equal(findPhrase(page, 'late move about 3 cm'), null, 'whole words only')
  assert.equal(findPhrase(page, 'shifting slabs or plates', { loose: false }), null, 'loose false: the exact words only')
  assert.equal(findPhrase(page, '   '), null)
})

test('pageDate: the date a page\'s own markup gives it, published before modified; never a guess', () => {
  assert.equal(pageDate('<meta property="article:published_time" content="2023-04-11T09:00:00Z"><meta property="article:modified_time" content="2024-01-02">'), '2023-04-11')
  assert.equal(pageDate('<meta content="2021-06-30" name="dcterms.date">'), '2021-06-30')
  assert.equal(pageDate('<script type="application/ld+json">{"@type":"Article","dateModified":"2022-02-03","datePublished":"2020-05-06"}</script>'), '2020-05-06')
  assert.equal(pageDate('<meta property="article:modified_time" content="2024-01-02T10:00:00">'), '2024-01-02')
  assert.equal(pageDate('<p>Posted <time datetime="2019-11">November 2019</time></p>'), '2019-11')
  assert.equal(pageDate('<meta name="date" content="2023-13-01">'), null, 'no month 13')
  assert.equal(pageDate('<p>Updated recently. Copyright 2024.</p>'), null, 'text alone is not a date the page gives itself')
  assert.equal(pageDate(''), null)
})

test('builder candidates: a check phrase differing only in case or punctuation confirms; a quote must be word for word; an undated artifact takes its page\'s own date', async () => {
  const page = (body, head = '') => ({ status: 200, text: `<!doctype html><html><head>${head}</head><body><p>${body}</p>${filler}</body></html>` })
  const { v } = verifier({
    'https://example.edu/a': page('One-to-one meetings offer a regular time for employees and their managers to connect.', '<meta property="article:published_time" content="2023-02-14T08:00:00Z">'),
    'https://example.edu/b': page('Meet weekly, bi-weekly, or monthly. Do not go longer than a month between meetings.'),
    'https://example.edu/c': page('A plain page with no date at all, and plenty of words about meetings.'),
  })
  const out = await v.verifySources([
    { kind: 'artifact', artifact: { url: 'https://example.edu/a', title: 'A', org: 'Ex', check: 'one-to-one meetings offer a regular time for employees' }, quote: { text: 'one-to-one meetings offer a regular time', by: 'Ex' } },
    { kind: 'artifact', artifact: { url: 'https://example.edu/b', title: 'B', org: 'Ex', date: '2016-05', check: 'Meet weekly bi-weekly or monthly' } },
    { kind: 'artifact', artifact: { url: 'https://example.edu/c', title: 'C', org: 'Ex', check: 'a plain page with no date at all' } },
    { kind: 'artifact', artifact: { url: 'https://example.edu/b', title: 'B2', org: 'Ex', check: 'meet daily or weekly at least' } },
  ])
  const byTitle = Object.fromEntries(out.artifacts.map((a) => [a.title, a]))
  assert.deepEqual(Object.keys(byTitle).sort(), ['A', 'B', 'C'], 'case and punctuation only: confirmed; a claim the page does not hold: dropped')
  assert.equal(byTitle.A.date, '2023-02-14')
  assert.equal(byTitle.A.dateFrom, 'page', 'a date read from the page says so')
  assert.equal(byTitle.B.date, '2016-05', 'the research\'s own date stands')
  assert.equal(byTitle.B.dateFrom, undefined)
  assert.equal(byTitle.C.date, undefined, 'no date on the page: none is made up')
  assert.ok(byTitle.A.excerpt.includes('One-to-one meetings offer'), 'the excerpt is cut around the near match')
  assert.equal(out.quotes.length, 0, 'a quote in other case is not the speaker\'s words')
  assert.deepEqual(out.dropped.map((d) => d.reason).sort(), ['check_missing', 'quote_missing'])
})

test('builder candidates: each fact phrase the page holds is kept with the page words around it; one the page does not hold, or too short to say anything, is left out', async () => {
  const far = 'Lorem ipsum dolor sit amet. '.repeat(250)
  const body = `The plates move about 2 to 5 centimeters a year. ${far} Earthquakes happen where plates grind past each other, as on the San Andreas Fault. ${far} The Pacific Plate is the largest plate on Earth.`
  const { v } = verifier({ 'https://example.gov/plates': { status: 200, text: html(body) } })
  const out = await v.verifySources([{ kind: 'artifact', artifact: {
    url: 'https://example.gov/plates', title: 'Plates', org: 'Survey', date: '2020',
    check: 'The plates move about 2 to 5 centimeters a year',
    facts: [
      'as on the San Andreas Fault', // on the page, far from the check phrase
      'the Pacific Plate is the largest plate on Earth', // on the page, case differs only
      'The Atlantic Plate is the largest plate on Earth', // not on the page
      'Pacific', // too short to state a fact
      'The plates move about 2 to 5 centimeters a year', // the check phrase again
      7,
    ],
  } }])
  assert.equal(out.artifacts.length, 1, 'a fact the page does not hold never drops its artifact')
  const [a] = out.artifacts
  assert.deepEqual(a.facts, ['as on the San Andreas Fault', 'the Pacific Plate is the largest plate on Earth'])
  assert.ok(a.excerpt.includes('2 to 5 centimeters'), 'the check phrase\'s window comes first')
  assert.ok(a.excerpt.includes('Earthquakes happen where plates grind past each other'), 'each fact brings its own window')
  assert.ok(a.excerpt.includes('The Pacific Plate is the largest plate on Earth'))
  assert.ok(!a.excerpt.includes('Atlantic'))
  assert.ok(a.excerpt.length < body.length / 2, 'windows, never the whole page')
  // no facts: the excerpt is the check phrase's window, as before
  assert.equal(excerptWithFacts(pageWords(html(body)), 'The plates move about 2 to 5 centimeters a year', []), excerptAround(pageWords(html(body)), 'The plates move about 2 to 5 centimeters a year'))
  assert.equal(FACT_LIMITS.facts, 4)
  // a fact inside the check phrase's window adds no second window
  const near = excerptWithFacts('Alpha beta gamma delta epsilon. Zeta eta theta iota kappa.', 'Alpha beta gamma delta', ['Zeta eta theta iota'])
  assert.equal(near, 'Alpha beta gamma delta epsilon. Zeta eta theta iota kappa.')
})
