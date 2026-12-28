// Pages, robots.txt and attached files (server/common/page-text.mjs, server/learn/resource-text.mjs): what each reads as,
// that they are read apart from the app's own thread (server/common/page-pool.mjs), and in the time their length says.
// Everything timed here runs in a worker or a process that is ended when its time is up.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { longTexts, mixed, numbers } from './generated-texts.mjs'
import { TARGET, recorded, sources, stamp } from './page-worker.mjs'
import { CAPTIONS, MARKDOWN, PAGES, PATHS, ROBOTS } from './fixtures/pages/pages.mjs'
import { elementsOf, matchInTag, replaceTags, tagHolds, tagsOf, withoutBetween, withoutComments, withoutElements, withoutLastWord, withoutTags } from '../web/app/imports/api/common/mermaid/text-scan.mjs'
import { PageUnread, createPagePool, readApart } from '../web/app/server/common/page-pool.mjs'
import { charsetOf, createSiteReader, extractText, navLinks, pickLinks, robotsAllow } from '../web/app/server/common/site-reader.mjs'
import { probeSummary } from '../web/app/server/common/site-guess.mjs'
import { articleText, captionsText, checkPhraseOf, createResourceReader, creditOf, loginWalled, markdownText, paywalled, wordsIn } from '../web/app/server/learn/resource-reader.mjs'

const READ = JSON.parse(readFileSync(new URL('./fixtures/pages/read.json', import.meta.url), 'utf8'))
const source = readFileSync(TARGET, 'utf8')
const plain = (value) => JSON.parse(JSON.stringify(value))

test('private/page-reader/worker.cjs is made from the source as it is now (node scripts/page-worker.mjs --write)', () => {
  assert.equal(recorded(), stamp())
  assert.ok(sources().some((file) => file.endsWith('learn/resource-text.mjs')) && !sources().some((file) => file.includes('/enterprise/')))
  assert.deepEqual([...new Set([...source.matchAll(/require\("([^"]+)"\)/g)].map((m) => m[1]))].sort(), ['node:crypto', 'node:worker_threads', 'node:zlib'], 'it opens no file, no address and no program (node:zlib: a Word file is unpacked here, from bytes to bytes)')
})

test('every page reads as it is recorded', () => {
  assert.ok(Object.keys(PAGES).length >= 40)
  for (const [name, html] of Object.entries(PAGES)) {
    const article = articleText(html)
    assert.deepEqual(plain({
      charset: charsetOf(Buffer.from(html)), site: extractText(html), nav: navLinks(html), links: pickLinks(navLinks(html), 'https://site.example/', 'site.example'), probe: probeSummary(html),
      article, credit: creditOf(html, 'https://site.example/posts/one'), paywalled: paywalled(html, article), login: loginWalled(html, article, 'https://site.example/posts/one'), phrase: checkPhraseOf(article),
    }), READ.pages[name], name)
  }
  ROBOTS.forEach((robots, i) => assert.deepEqual(PATHS.filter((path) => robotsAllow(robots, path)), READ.robots[i], robots))
  assert.deepEqual(MARKDOWN.map(markdownText), READ.markdown)
  assert.deepEqual(CAPTIONS.map(captionsText), READ.captions)
})

test('the worker answers as this thread does', async () => {
  for (const name of ['a blog post', 'uppercase tags', 'a byline by rel', 'another alphabet']) {
    const bytes = Buffer.from(PAGES[name])
    const home = await readApart('home', { bytes, contentType: 'text/html', host: 'site.example', max: 8000, links: 3 })
    assert.equal(home.text, READ.pages[name].site.text.slice(0, 8000))
    assert.deepEqual(home.links, READ.pages[name].links)
    assert.deepEqual(await readApart('probe', { bytes }), READ.pages[name].probe)
    assert.deepEqual(await readApart('words', { bytes, contentType: 'text/html' }), READ.pages[name].site)
  }
  const read = await readApart('resource', { bytes: Buffer.from(PAGES['an article with a small sign-in form']), contentType: 'text/html', url: 'https://site.example/a', site: 'site.example' })
  assert.equal(read.ok, true)
  assert.equal(read.resource.words, wordsIn(READ.pages['an article with a small sign-in form'].article))
  assert.deepEqual(await readApart('robots', { bytes: Buffer.from(ROBOTS[1]), paths: ['/', '/a'] }), [false, false])
})

// Short texts of every shape, read by the functions and by the patterns they are named after.
test('text is found the way the patterns say', () => {
  const parts = ['<p>', '</p>', '<P a=">">', '</P>', '<pre>', '</pre>', '<nav', '<nav>', '</nav>', '<a rel=x>', '</a>', '<!--', '-->', '<!-->', '<', '>', 'word', ' ', '\n', '"', 'x="1"', ' x="2"', '<time', 'İ', '<p-x>']
  const next = numbers(11)
  for (let i = 0; i < 20000; i++) {
    const text = mixed(next, parts)
    const say = JSON.stringify(text)
    assert.deepEqual(elementsOf(text, 'p|pre|nav').map((e) => [e.name, e.attrs, e.inner]), [...text.matchAll(/<(p|pre|nav)\b([^>]*)>([\s\S]*?)<\/\1>/gi)].map((m) => [m[1].toLowerCase(), m[2], m[3]]), say)
    assert.deepEqual(elementsOf(text, 'nav|p', { having: /x="1"/g }).map((e) => e.inner), [...text.matchAll(/<(nav|p)\b[^>]*x="1"[^>]*>([\s\S]*?)<\/\1>/gi)].map((m) => m[2]), say)
    assert.equal(withoutElements(text, 'p|nav|a'), text.replace(/<(p|nav|a)\b[\s\S]*?<\/\1>/gi, ' '), say)
    assert.equal(withoutComments(text), text.replace(/<!--[\s\S]*?-->/g, ' '), say)
    assert.equal(withoutTags(text), text.replace(/<[^>]*>/g, ' '), say)
    assert.equal(withoutBetween(text, '<', '>', '', 1), text.replace(/<[^>]+>/g, ''), say)
    assert.deepEqual(tagsOf(text, 'nav|time'), text.match(/<(?:nav|time)\b[^>]*>/gi) || [], say)
    assert.equal(replaceTags(text, 'p|pre', '|', { closing: true }), text.replace(/<\/?(?:p|pre)\b[^>]*>/gi, '|'), say)
    assert.equal(tagHolds(text, 'nav', /x="1"/g), /<nav\b[^>]*x="1"/i.test(text), say)
    assert.equal(matchInTag(text, 'time', /\sx="(\d)"/g)?.[1], /<time\b[^>]*\sx="(\d)"/i.exec(text)?.[1], say)
    assert.equal(withoutLastWord(text), text.replace(/\s+\S*$/, ''), say)
  }
})

// tags, words and marks in any order (generated-texts.mjs)
const PIECES = ['<p>', '</p>', '<h2>', '</h2>', '<a href="/docs">', '</a>', '<nav>', '</nav>', '<', '>', '/', '"', '=', ' ', '\n', 'word', 'two words ', '&amp;', '#', '-', '*', '[', ']', '(', ')', ':', '.', '7', 'é']
test('a page, a file or robots.txt is read in time, at the most each may hold', async () => {
  const pool = createPagePool({ source: async () => source, timeMs: 3000, waitMs: 600_000, waiting: 1000 })
  const slow = []
  const read = (what, max, task, input) => Promise.all(longTexts(max, { pieces: PIECES, start: task === 'robots' ? 'user-agent: *\n' : '' }).map(async (text, i) => {
    const bytes = Buffer.from(text).subarray(0, max - 20)
    try { await pool.read(task, { ...input, bytes }) } catch (error) { if (error.code !== 'failed' || !/too many rules/.test(error.cause?.message)) slow.push(`${what}, text ${i}: ${error.message}`) }
  }))
  const MB = 1024 * 1024
  await read('a homepage', 1.5 * MB, 'home', { contentType: 'text/html', host: 'site.example', max: 8000, links: 3 })
  await read('a page of words', 1.5 * MB, 'page', { contentType: 'text/plain', max: 8000 })
  await read('a likely homepage', 1.5 * MB, 'probe', {})
  await read('robots.txt', 1.5 * MB, 'robots', { paths: ['/', `/${'a'.repeat(2000)}`] })
  await read('a course page', 2 * MB, 'resource', { contentType: 'text/html', url: 'https://site.example/a', site: 'site.example' })
  for (const ext of ['.html', '.md', '.vtt', '.txt']) await read(`a ${ext} file`, 2 * MB, 'file', { ext, title: 'x' })
  assert.deepEqual(slow, [])
})

const inTime = (code) => spawnSync(process.execPath, ['--import', './scripts/one-engine.mjs', '--import', './scripts/enterprise-resolve.mjs', '--input-type=module', '-e', code], { cwd: new URL('..', import.meta.url), encoding: 'utf8', timeout: 60_000, killSignal: 'SIGKILL' })
test('a picture for Canva and a cloud\'s answer are read in time, at the most each may hold', () => {
  const ran = inTime(`
    const { longTexts } = await import('./scripts/generated-texts.mjs')
    const { checkGraphicSvg } = await import('./web/app/server/infographics/export.mjs')
    const { parseXml, MAX_XML_BYTES } = await import('./enterprise/server/infra/xml.mjs')
    const slow = []
    const time = (what, read) => { const t = performance.now(); try { read() } catch {} if (performance.now() - t > 3000) slow.push(what) }
    const pieces = ['<g>', '</g>', '<a>', '</a>', '<', '>', '/', '"', '=', ' ', 'a', 'word', '&amp;', '(', ')', '-', '!', '?']
    longTexts(3145000, { pieces, start: '<svg>' }).forEach((text, i) => time('picture ' + i, () => checkGraphicSvg(text)))
    longTexts(MAX_XML_BYTES - 9, { pieces, start: '<r>' }).forEach((text, i) => time('answer ' + i, () => parseXml(text)))
    console.log('READ' + JSON.stringify(slow))`)
  assert.equal(ran.error, undefined, 'it ended by itself')
  assert.equal(ran.stdout.split('READ')[1]?.trim(), '[]', ran.stderr.slice(-800))
})

test('a cloud\'s long answer lets the server go on in between', async () => {
  const { parseXmlInTurns, parseXml } = await import('../enterprise/server/infra/xml.mjs')
  const text = `<r>${'<item><id>i-1</id><name>one &amp; two</name></item>'.repeat(40000)}</r>`
  let turns = 0
  const timer = setInterval(() => { turns++ }, 1)
  const read = await parseXmlInTurns(text, { turnMs: 5 })
  clearInterval(timer)
  assert.ok(turns > 2, `${turns} turns`)
  assert.equal(read.r.item.length, 40000)
  assert.deepEqual(plain(await parseXmlInTurns('<a><b>1</b><b>2</b></a>')), plain(parseXml('<a><b>1</b><b>2</b></a>')))
  await assert.rejects(parseXmlInTurns('<a><b></a>'), /Malformed/)
  assert.throws(() => parseXml('<a>'.repeat(300)), /Malformed/)
})

// ---- the pool -------------------------------------------------------------------------------------------------------

const program = (tasks) => async () => `const { parentPort } = require('node:worker_threads'); const tasks = ${tasks}
  parentPort.on('message', async ({ id, task, input }) => { try { parentPort.postMessage({ id, ok: true, value: await tasks[task](input) }) } catch (error) { parentPort.postMessage({ id, ok: false, message: error.message }) } })
  parentPort.postMessage({ ready: true })`
const TASKS = { stuck() {}, eats() {}, echo: ({ bytes }) => `here ${bytes.length}`, throws() {}, leaves() {}, about() {} }
const WORKS = program(`{ stuck() { for (;;); }, eats() { const a = []; for (;;) a.push(new Array(1e5).fill(Math.random())) }, echo: ({ bytes }) => 'apart ' + bytes.length, throws() { throw new Error('no') }, leaves() { process.exit(0) }, about: () => ({ env: Object.keys(process.env) }) }`)
const bytes = Buffer.from('four')

test('a page that takes too long is ended, and what others share is read meanwhile', async () => {
  const pool = createPagePool({ source: WORKS, tasks: TASKS, timeMs: 700, log: () => {} })
  let ticks = 0
  const timer = setInterval(() => { ticks++ }, 10)
  const stuck = assert.rejects(pool.read('stuck', { bytes }), (error) => error instanceof PageUnread && error.code === 'timeout')
  assert.deepEqual(await Promise.all([1, 2, 3].map(() => pool.read('echo', { bytes }))), ['apart 4', 'apart 4', 'apart 4'])
  await stuck
  clearInterval(timer)
  assert.ok(ticks > 10, 'this thread went on')
  assert.equal(await pool.read('echo', { bytes }), 'apart 4', 'another worker takes its place')
  assert.equal(bytes.toString(), 'four', 'the caller keeps its bytes')
})

test('one that needs too much memory, throws or stops its worker is a page that cannot be read', async () => {
  const pool = createPagePool({ source: WORKS, tasks: TASKS, workers: 1, heapMb: 24, youngMb: 4, timeMs: 20_000, log: () => {} })
  for (const task of ['eats', 'throws', 'leaves', 'toString']) await assert.rejects(pool.read(task, { bytes }), (error) => error instanceof PageUnread && error.code === 'failed' && error.message === 'That page could not be read.', task)
  assert.equal(await pool.read('echo', { bytes }), 'apart 4')
  process.env.SLATEBOX_TEST_SECRET = 'x'
  assert.deepEqual((await pool.read('about', {})).env, [], 'it is given nothing of the server\'s')
  delete process.env.SLATEBOX_TEST_SECRET
})

test('a few workers, a line of a set length, and a quiet one goes', async () => {
  const pool = createPagePool({ source: WORKS, tasks: TASKS, workers: 2, waiting: 3, waitMs: 300, timeMs: 1500, idleMs: 50, log: () => {} })
  assert.equal(await pool.read('echo', { bytes }), 'apart 4')
  const all = await Promise.allSettled([...Array(2).fill('stuck'), ...Array(6).fill('echo')].map((task) => pool.read(task, { bytes })))
  assert.ok(pool.size() <= 2)
  assert.ok(all.filter((one) => one.reason?.code === 'busy').length >= 3)
  assert.equal(await pool.read('echo', { bytes }), 'apart 4')
  for (let i = 0; i < 100 && pool.size(); i++) await new Promise((resolve) => { setTimeout(resolve, 20) })
  assert.equal(pool.size(), 0)
})

test('what waits holds only so much', async () => {
  const pool = createPagePool({ source: WORKS, tasks: TASKS, workers: 1, waitingBytes: 10, timeMs: 700, log: () => {} })
  assert.equal(await pool.read('echo', { bytes: Buffer.alloc(40) }), 'apart 40', 'one alone is read whatever its size')
  const stuck = pool.read('stuck', { bytes }).catch((error) => error.code)
  const waiting = [1, 2].map(() => pool.read('echo', { bytes }))
  await assert.rejects(pool.read('echo', { bytes }), { code: 'busy' })
  assert.deepEqual([await stuck, ...(await Promise.all(waiting))], ['timeout', 'apart 4', 'apart 4'])
})

test('where no worker starts, pages up to a smaller size are read in this thread', async () => {
  for (const source of [async () => { throw new Error('not here') }, async () => 'throw new Error("no threads")', async () => 'process.exit(1)', async () => 'setInterval(() => {}, 1000)']) {
    const said = []
    let clock = 0
    let starts = 0
    const pool = createPagePool({ source: () => { starts++; return source() }, tasks: TASKS, startMs: 300, ownBytes: 4, retryMs: 1000, now: () => clock, log: (line) => said.push(line) })
    assert.equal(await pool.read('echo', { bytes }), 'here 4')
    assert.equal(await pool.read('echo', { bytes }), 'here 4')
    await assert.rejects(pool.read('echo', { bytes: Buffer.from('fives') }), (error) => error instanceof PageUnread && error.code === 'too_large')
    assert.equal(said.length, 1, 'said once')
    const before = starts
    clock = 2000
    await pool.read('echo', { bytes })
    assert.ok(starts > before || said.length === 2, 'a worker is tried again later')
  }
})

test('a quiet worker keeps no process open', () => {
  const t = Date.now()
  const ran = inTime(`const { readApart } = await import('./web/app/server/common/page-pool.mjs'); console.log(JSON.stringify(await readApart('robots', { bytes: Buffer.from(''), paths: ['/'] })))`)
  assert.equal(ran.stdout.trim(), '[true]', ran.stderr)
  assert.ok(Date.now() - t < 30_000)
})

// ---- the readers over it --------------------------------------------------------------------------------------------

const ok = (words) => ({ bytes: Buffer.from(words), contentType: 'text/html', url: 'https://public.test/a' })
test('a page whose reading is ended says what any page that cannot be read says', async () => {
  const unread = async () => { throw new PageUnread('timeout') }
  const resource = createResourceReader({ fetch: async () => ok('<p>x</p>'), readApart: unread })
  const down = createResourceReader({ fetch: async () => { throw Object.assign(new Error('x'), { status: 500 }) } })
  assert.deepEqual(await resource.readUrl('https://public.test/a'), await down.readUrl('https://public.test/a'))
  assert.equal((await resource.fromUpload({ name: 'a.html', base64: 'PHA+' })).reason, 'unreadable')
  const actor = { userId: 'u', address: '1.1.1.1' }
  const site = createSiteReader({ fetch: async () => ok('<p>x</p>'), readApart: unread })
  assert.deepEqual(await site.read('public.test', actor), { ok: false, host: 'public.test', pages: [], text: '', reason: 'timeout' })
  assert.deepEqual((await site.guess(['Acme'], actor)).sites, [])
})

test('the readers hand every fetched page and file to the workers', async () => {
  const asked = []
  const spy = (task, input) => { asked.push(task); return readApart(task, input) }
  const html = PAGES['an article with a small sign-in form']
  const reader = createResourceReader({ fetch: async () => ok(html), readApart: spy })
  assert.equal((await reader.readUrl('https://public.test/a')).ok, true)
  assert.equal((await reader.fromUpload({ name: 'a.html', base64: Buffer.from(html).toString('base64') })).ok, true)
  const site = createSiteReader({ fetch: async (url) => ok(url.endsWith('robots.txt') ? '' : PAGES['links in a header']), readApart: spy })
  await site.read('public.test', {})
  await site.guess(['Acme'], {})
  assert.deepEqual([...new Set(asked)].sort(), ['file', 'home', 'page', 'probe', 'resource', 'robots'])
})
