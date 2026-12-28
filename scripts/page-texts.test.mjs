// Pages, attached files and notes as plain words: what each reads as (fixtures/pages), and that a long one is read in
// the time its length says. Everything timed here runs in a process of its own that is ended when its time is up.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { mixed, numbers } from './generated-texts.mjs'
import { CAPTIONS, MARKDOWN, PAGES, PATHS, ROBOTS } from './fixtures/pages/pages.mjs'
import { elementsOf, matchInTag, replaceTags, tagHolds, tagsOf, withoutBetween, withoutComments, withoutElements, withoutLastWord, withoutLinks, withoutTags } from '../web/app/imports/api/common/mermaid/text-scan.mjs'
import { charsetOf, createSiteReader, extractText, navLinks, pickLinks, robotsAllow } from '../web/app/server/common/site-reader.mjs'
import { probeSummary } from '../web/app/server/common/site-guess.mjs'
import { articleText, captionsText, checkPhraseOf, createResourceReader, creditOf, loginWalled, markdownText, paywalled } from '../web/app/server/learn/resource-reader.mjs'
import { noteLabel, VOTE_LIMITS } from '../web/app/imports/api/common/voting.mjs'
import { plainWords } from '../web/app/imports/api/common/private-ideas.mjs'
import { stepWords } from '../web/app/imports/api/common/presentation-quality.mjs'
import { wordsOf } from '../web/app/imports/ui/components/presentations/presentationBake.mjs'

const READ = JSON.parse(readFileSync(new URL('./fixtures/pages/read.json', import.meta.url), 'utf8'))
const plain = (value) => JSON.parse(JSON.stringify(value))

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

// Short texts of every shape, read by the functions and by the patterns they are named after.
test('text is found the way the patterns say', () => {
  const parts = ['<p>', '</p>', '<P a=">">', '</P>', '<pre>', '</pre>', '<nav', '<nav>', '</nav>', '<a rel=x>', '</a>', '<!--', '-->', '<!-->', '<', '>', 'word', ' ', '\n', '"', 'x="1"', ' x="2"', '<time', 'İ', '<p-x>', '[', '![', '](', ')', '&nbsp;', '&amp;']
  const next = numbers(11)
  const words = (text) => text.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim()
  for (let i = 0; i < 20000; i++) {
    const text = mixed(next, parts)
    const say = JSON.stringify(text)
    assert.deepEqual(elementsOf(text, 'p|pre|nav').map((e) => [e.name, e.attrs, e.inner]), [...text.matchAll(/<(p|pre|nav)\b([^>]*)>([\s\S]*?)<\/\1>/gi)].map((m) => [m[1].toLowerCase(), m[2], m[3]]), say)
    assert.deepEqual(elementsOf(text, 'nav|p', { having: /x="1"/g }).map((e) => e.inner), [...text.matchAll(/<(nav|p)\b[^>]*x="1"[^>]*>([\s\S]*?)<\/\1>/gi)].map((m) => m[2]), say)
    assert.equal(withoutElements(text, 'p|nav|a'), text.replace(/<(p|nav|a)\b[\s\S]*?<\/\1>/gi, ' '), say)
    assert.equal(withoutComments(text), text.replace(/<!--[\s\S]*?-->/g, ' '), say)
    assert.equal(withoutTags(text), text.replace(/<[^>]*>/g, ' '), say)
    assert.equal(withoutBetween(text, '<', '>', '', 1), text.replace(/<[^>]+>/g, ''), say)
    assert.equal(withoutLinks(text, '![', 0, () => ''), text.replace(/!\[([^\]]*)\]\([^)]*\)/g, ''), say)
    assert.equal(withoutLinks(text, '[', 1, (of) => of), text.replace(/\[([^\]]+)\]\([^)]*\)/g, (_, of) => of), say)
    assert.deepEqual(tagsOf(text, 'nav|time'), text.match(/<(?:nav|time)\b[^>]*>/gi) || [], say)
    assert.equal(replaceTags(text, 'p|pre', '|', { closing: true }), text.replace(/<\/?(?:p|pre)\b[^>]*>/gi, '|'), say)
    assert.equal(tagHolds(text, 'nav', /x="1"/g), /<nav\b[^>]*x="1"/i.test(text), say)
    assert.equal(matchInTag(text, 'time', /\sx="(\d)"/g)?.[1], /<time\b[^>]*\sx="(\d)"/i.exec(text)?.[1], say)
    assert.equal(withoutLastWord(text), text.replace(/\s+\S*$/, ''), say)
    // a note's words, as the canvas's own features read them
    assert.equal(wordsOf(text), words(text), say)
    assert.equal(stepWords({ caption: text }), words(text).split(' ').filter(Boolean).length, say)
    // a vote's note and an idea are shown as text, so what looks like a tag is a person's own words and stays (typed-words.test.mjs)
    const typed = (value) => value.replace(/\s+/g, ' ').trim(), named = typed(text.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&'))
    assert.equal(noteLabel({ options: { text } }), named.length > VOTE_LIMITS.label ? `${named.slice(0, VOTE_LIMITS.label - 1)}…` : named, say)
    assert.equal(plainWords(text, 1000), typed(text.normalize('NFC')), say)
  }
})

// One process per reader: it says how long its slowest text took, and is ended after a minute.
const slowest = (code) => {
  const run = spawnSync(process.execPath, ['--import', './scripts/one-engine.mjs', '--import', './scripts/enterprise-resolve.mjs', '--input-type=module', '-e', `
    import { longTexts } from './scripts/generated-texts.mjs'
    const again = (text, size) => text.repeat(Math.ceil(size / text.length)).slice(0, size)
    const MARKS = ['<', '<p>', '<p>ab</p>', '<h1 ', '<a ', '<a rel=', '<meta ', '<link ', '<time ', '<input ', '<title>', '<script>', '<sup class="reference', '<!--', '<b ', '[', '![', '[a](', '{', '&', ' ', 'word ']
    const PIECES = ['<p>', '</p>', '<h2>', '</h2>', '<a href="/docs">', '</a>', '<nav>', '</nav>', '<', '>', '/', '"', '=', ' ', '\\n', 'word', '&amp;', '#', '-', '*', '[', ']', '(', ')', ':', '.', '7', 'é']
    let most = 0
    const each = async (size, read) => { for (const text of [...MARKS.map((mark) => again(mark, size)), ...longTexts(size, { pieces: PIECES })]) { const from = performance.now(); await read(text); most = Math.max(most, performance.now() - from) } }
    ${code}
    console.log(Math.round(most)); process.exit(0)`], { cwd: new URL('..', import.meta.url), encoding: 'utf8', timeout: 60_000, killSignal: 'SIGKILL' })
  assert.equal(run.status, 0, run.error?.message || run.stderr)
  return Number(run.stdout.trim().split('\n').at(-1))
}
const PAGE = `const { readApart } = await import('./web/app/server/common/page-pool.mjs'); const MB = 1024 * 1024, page = (size, task, input) => each(size, (text) => readApart(task, { ...input, bytes: Buffer.from(text).subarray(0, size) }))`
const LONG_READS = {
  'a homepage': `${PAGE}; await page(1.5 * MB, 'home', { contentType: 'text/html', host: 'site.example', max: 8000, links: 3 })`,
  'a page of a site': `${PAGE}; for (const contentType of ['text/html', 'text/plain']) await page(1.5 * MB, 'page', { contentType, max: 8000 })`,
  'a likely homepage': `${PAGE}; await page(1.5 * MB, 'probe', {})`,
  'a course page': `${PAGE}; for (const contentType of ['text/html', 'text/markdown']) await page(2 * MB, 'resource', { contentType, url: 'https://site.example/a', site: 'site.example' })`,
  'an attached file': `${PAGE}; for (const ext of ['.html', '.md', '.vtt', '.txt']) await page(2 * MB, 'file', { ext, title: 'x' })`,
  'a source and its date': `const m = await import('./web/app/server/learn/source-verify.mjs'); await each(400_000, (text) => { m.pageWords(text); m.pageDate(text) })`,
  'a note': `const node = (text) => ({ options: { id: 'a', text, width: 200, height: 90, xPos: 1, yPos: 1 }, relationships: { associations: [] } }), slate = (text) => ({ shareId: 's', options: { name: 'x' }, nodes: [node(text)] })
    const from = (file) => import('./web/app/' + file), votes = await from('imports/api/common/voting.mjs'), ideas = await from('imports/api/common/private-ideas.mjs'), quality = await from('imports/api/common/presentation-quality.mjs'), drafts = await from('imports/api/common/draft-placeholders.mjs'), outline = await from('imports/api/common/markdown/outline-md.mjs'), bake = await from('imports/ui/components/presentations/presentationBake.mjs'), dim = await from('imports/ui/components/presentations/presentationDim.mjs')
    const docs = await import('./enterprise/server/google/docs.mjs'), slack = await import('./enterprise/recipes/_slack-ledger/signals.mjs')
    for (const read of [(t) => votes.noteLabel(node(t)), (t) => ideas.plainWords(t, 200), (t) => quality.stepWords({ caption: t }), (t) => drafts.placeholderText(t), (t) => outline.outlineOfSlate(slate(t)), (t) => bake.wordsOf(t), (t) => dim.slateNoteBoxes([node(t)]), (t) => docs.slateOutline(slate(t))]) await each(200_000, read)
    for (const read of [(t) => slack.conceptsIn(t)]) await each(100_000, read)`,
  'a signed-off note': `const m = await import('./web/app/server/attestations/render.mjs'); await each(100_000, (text) => m.slateSvg({ options: { name: 'x' }, nodes: [{ options: { id: 'a', text, width: 200, height: 90, xPos: 1, yPos: 1 }, relationships: { associations: [] } }] }))`,
}
for (const [what, code] of Object.entries(LONG_READS)) test(`${what}: reads a very long text`, () => {
  const ms = slowest(code)
  assert.ok(ms < 2000, `the slowest text took ${ms} ms`)
})

test('a page that cannot be read says so', async () => {
  const unread = async () => { throw new Error('robots.txt holds too many rules') }
  const fetch = async () => ({ bytes: Buffer.from('<p>x</p>'), contentType: 'text/html', url: 'https://public.test/a' })
  const resource = createResourceReader({ fetch, readApart: unread })
  assert.equal((await resource.readUrl('https://public.test/a')).reason, 'unreadable')
  assert.equal((await resource.fromUpload({ name: 'a.html', base64: 'PHA+' })).reason, 'unreadable')
  const site = createSiteReader({ fetch, readApart: unread })
  assert.deepEqual(await site.read('public.test', { userId: 'u', address: '1.1.1.1' }), { ok: false, host: 'public.test', pages: [], text: '', reason: 'refused' })
})
