// The finished ones beside "What should we make?": the filters' names and old links, the first eight, what each filter reads
// from the library and what its cards say, the ones the words in the box name, and the first page the server sends.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { DOOR, GROUPS, MAKE, firstMakes, groupLink, makeOf, makesIn } from '../web/app/imports/api/common/make/list.mjs'
import { BEST, PHONE_SHOWN, READS, READY, READY_GROUPS, ROW, SHOWN, TABLET_SHOWN, readyCards, readyFor, readyRow, topicOf } from '../web/app/imports/api/common/make/ready.mjs'
import { DRAWN } from '../web/app/imports/api/common/make/drawn-names.mjs'
import { loadStarter, starterNames } from '../web/app/imports/api/common/make/starters.mjs'
import { newShellHtml } from '../web/app/server/first-load/new-shell.mjs'
import { libraryList } from '../web/app/server/actions/library-read.mjs'
import { coursesCatalog } from '../web/app/server/actions/courses-read.mjs'
import { LIBRARY_TALKS } from '../web/app/imports/api/common/library-talks/index.mjs'
import { SOURCE_INFOGRAPHICS } from '../web/app/imports/api/common/library-infographics/index.mjs'
import { HASHES, shownNow } from './ready-pictures.mjs'
import { readGalleryQuery } from '../web/app/imports/ui/components/library/gallery/galleryCopy.mjs'

const all = { designs: true, infographics: true }
const ids = (rows) => rows.map(({ id }) => id)
const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8')
const course = (slug, title, more = {}) => ({ id: `c-${slug}`, slug, title, summary: 'A course.', tags: [], minutes: 50, badge: { name: 'It' }, palette: { bg: '#111111' }, quickRunUrl: `https://x.test/library/${slug}/play?run=quick`, indexable: true, unlisted: false, ...more })
const item = (slug, title, more = {}) => ({ id: `i-${slug}`, slug, title, summary: 'What it holds.', kind: 'slate', indexed: true, ...more })
const LISTS = {
  courses: readyCards('courses', [{ courses: [course('security', 'Security awareness basics', { tags: ['phishing'] }), course('gpt', 'Build a GPT from scratch'), course('threats', 'Threat modeling as a team'), course('evals', 'Evals: how to tell if an LLM app works')] }]),
  infographics: readyCards('infographics', [{ items: [item('rag', 'RAG vs fine-tuning', { format: 'infographic' }), item('injection', 'Prompt injection: how it works and how to defend', { format: 'infographic' })] }]),
  presentations: readyCards('presentations', [{ items: [item('zero', 'Zero trust, explained', { kind: 'presentation' }), item('station', 'Three plans, one station', { kind: 'presentation' })] }]),
}

test('the filters are named for what people look for, and a link that says talks still opens presentations', () => {
  assert.deepEqual(GROUPS.map(({ label }) => label), ['All', 'Boards', 'Infographics', 'Presentations', 'Designs', 'Courses'])
  for (const search of ['?group=talks', '?group=presentations', '?ref=presentations']) assert.equal(groupLink(search), 'presentations', search)
  assert.equal(groupLink('?group=infographics'), 'infographics')
  assert.deepEqual(ids(makesIn('infographics', all)), ['infographic'])
  assert.deepEqual(ids(makesIn('infographics', { designs: true })), [], 'no such filter where infographics are off')
  assert.match(read('../web/app/imports/ui/components/make/useDoor.mjs'), /makesIn\(opened, on\)\.length \? opened : 'all'/, 'a link to a filter this server lacks opens all of them')
})

test('the first eight hold a board, a design, an infographic, a presentation and a course, and few are designs', () => {
  const first = firstMakes({ on: all })
  assert.equal(first.length, 8)
  for (const { id } of GROUPS.slice(1)) assert.ok(first.some(({ group }) => group === id), id)
  assert.ok(first.filter(({ group }) => group === 'designs').length <= 2)
  const back = firstMakes({ on: all, member: true, made: [{ id: 'menu' }, { id: 'ship' }] })
  assert.deepEqual(ids(back).slice(0, 3), ['empty', 'menu', 'ship'])
})

test('the first page the server sends offers what this server has', () => {
  const was = globalThis.Meteor
  const groupsOf = (html) => [...html.matchAll(/href="\/new(?:\?group=([a-z]+))?"/g)].map(([, id]) => id ?? 'all')
  try {
    globalThis.Meteor = { settings: { public: { design: { on: true }, infographics: { on: true }, startGoals: { infographic: true } } } }
    assert.deepEqual(groupsOf(newShellHtml()), ids(GROUPS))
    assert.match(newShellHtml(), /data-new-make="infographic"/)
    globalThis.Meteor = { settings: { public: { design: { on: true }, infographics: { on: false } } } }
    assert.deepEqual(groupsOf(newShellHtml()), ids(GROUPS).filter((id) => id !== 'infographics'))
    assert.doesNotMatch(newShellHtml(), /infographic/i)
    assert.equal(newShellHtml().match(/data-new-make=/g).length, 8)
  } finally { if (was === undefined) delete globalThis.Meteor; else globalThis.Meteor = was }
})

test('every filter reads the library as the library allows, and its link opens the library on the same ones', () => {
  assert.deepEqual(Object.keys(READS).sort(), ids(GROUPS.slice(1)).sort())
  assert.deepEqual(Object.keys(READY_GROUPS).sort(), Object.keys(READS).sort())
  for (const [group, reads] of Object.entries(READS)) for (const { from, ...input } of reads) {
    const { properties } = (from === 'courses' ? coursesCatalog : libraryList).pageInput
    for (const [key, value] of Object.entries(input)) {
      assert.ok(properties[key], `${group}: ${key}`)
      if (properties[key].enum) assert.ok(properties[key].enum.includes(value), `${group}: ${value}`)
      if (properties[key].maximum) assert.ok(value <= properties[key].maximum)
    }
  }
  const opens = Object.fromEntries(Object.entries(READY_GROUPS).map(([group, { to }]) => [group, readGalleryQuery(to.split('?')[1])]))
  // (every slate of the library opens on two pages of designs: library-gallery.test.mjs holds what All boards opens)
  for (const [group, { kind, category, format }] of Object.entries(opens)) assert.ok(kind !== 'slate' || category || format, `${group}: a list that holds only what its name says`)
  assert.equal(opens.courses.kind, 'course'); assert.equal(opens.presentations.kind, 'presentation'); assert.equal(opens.infographics.format, 'infographic')
  assert.deepEqual([opens.designs.kind, opens.designs.category], ['slate', 'make'])
  assert.deepEqual([opens.boards.kind, opens.boards.format], ['slate', 'board'])
})

test('a card says what it is and goes where the library goes: a course to its quick run, the rest to a copy', () => {
  const [one] = LISTS.courses
  assert.deepEqual([one.to, one.act.to, one.act.label, one.line], ['/library/security', '/library/security/play?run=quick', READY.quick, 'About 50 minutes, with a badge'])
  const [long] = readyCards('courses', [{ courses: [course('long', 'Long', { quickRunUrl: null, badge: null })] }])
  assert.deepEqual([long.act.to, long.act.label, long.line], ['/library/long/play', 'Start course', 'About 50 minutes'])
  const [rag] = LISTS.infographics
  assert.deepEqual([rag.to, rag.act.to, rag.act.label], ['/library/rag', '/library/rag?copy=1', 'Open a copy'])
})

test('our best stand first, each with a real picture of itself, small enough for the first page', () => {
  const shelf = { infographics: SOURCE_INFOGRAPHICS, presentations: LIBRARY_TALKS }
  for (const [group, slugs] of Object.entries(BEST)) {
    const ours = (slug, more) => item(slug, slug, { origin: 'builtin', ...more })
    const got = readyCards(group, [{ items: [ours('brief-of-today'), item(slugs[1], 'Somebody else\'s', { origin: 'user' }), ...slugs.toReversed().map((slug) => ours(slug))] }])
    assert.deepEqual(got.slice(0, slugs.length).map(({ slug, picture }) => [slug, picture]), slugs.map((slug) => [slug, `/images/ready/${slug}.webp`]))
    assert.ok(got.slice(slugs.length).every(({ picture }) => !picture), 'the others are drawn from their content')
    for (const slug of slugs) {
      assert.ok(shelf[group].some((entry) => entry.slug === slug), `${slug} is in the library`)
      const file = readFileSync(new URL(`../web/app/public/images/ready/${slug}.webp`, import.meta.url))
      assert.equal(file.toString('latin1', 8, 12), 'WEBP'); assert.ok(file.length <= 24 * 1024, `${slug}: ${file.length}`)
    }
  }
})

test('no picture of our best is older than what it shows', () => {
  assert.deepEqual(JSON.parse(readFileSync(HASHES, 'utf8')), shownNow(), 'take the picture again, then say so: scripts/ready-pictures.mjs <slug>')
})

test('real ones only: nothing for an empty answer, none that waits to be looked at, and each under its own filter', () => {
  for (const answers of [[], [null], [{}], [{ items: [] }], [{ courses: [] }]]) for (const group of Object.keys(READS)) assert.deepEqual(readyCards(group, answers), [])
  assert.deepEqual(readyCards('presentations', [{ items: [item('new', 'Just published', { indexed: false, audience: 'public' }), item('', 'No address'), item('a/../b', 'Odd address')] }]), [])
  assert.deepEqual(readyCards('presentations', [{ items: [item('ours', 'Our quarter', { indexed: false, audience: 'team' })] }]).map(({ slug }) => slug), ['ours'], 'what the own team shared')
  assert.deepEqual(readyCards('courses', [{ courses: [course('new', 'Just published', { indexable: false }), course('mine', 'Link only', { unlisted: true })] }]), [])
  assert.deepEqual(readyCards('designs', [{ items: [item('c4', 'The C4 model', { format: 'infographic' }), item('design-bunday', 'Bunday')] }]).map(({ slug }) => slug), ['design-bunday'])
  // designs: those whose page is drawn from here first, the rest as the library has them
  assert.deepEqual(readyCards('designs', [{ items: [item('design-nobody-has-it', 'A'), item('design-ten', 'B'), item('design-bunday', 'C')] }]).map(({ slug }) => slug), ['design-bunday', 'design-nobody-has-it', 'design-ten'])
  assert.deepEqual(readyRow(LISTS).map(({ slug }) => slug), ['security', 'rag', 'zero'])
  assert.deepEqual(readyRow({ ...LISTS, infographics: [] }).map(({ slug }) => slug), ['security', 'zero'])
  assert.deepEqual(readyRow({}), [])
  assert.deepEqual(ROW, ['courses', 'infographics', 'presentations'])
  assert.ok(PHONE_SHOWN % 2 === 0 && TABLET_SHOWN % 3 === 0 && SHOWN % 4 === 0, 'whole rows')
})

test('the designs drawn from here are the ones this app has, and asking for their names brings no drawing', async () => {
  for (const name of DRAWN) assert.ok((await loadStarter(name))?.pages?.[0]?.shape?.width > 0, name)
  const drawn = [...new Set(MAKE.flatMap(({ id }) => starterNames(id)))].filter((name) => new RegExp(`^  '?${name}'?: file\\(`, 'm').test(read('../web/app/imports/api/common/make/starters.mjs')))
  assert.deepEqual([...DRAWN].sort(), drawn.sort())
  assert.doesNotMatch(read('../web/app/imports/api/common/make/ready.mjs'), /starters\.mjs/)
})

test('the words in the box find the finished ones they name, and only those', () => {
  const found = (text, kind = null) => readyFor(text, { kind, lists: LISTS }).map(({ slug }) => slug)
  assert.deepEqual(found('infographic about RAG', 'infographic'), ['rag'])
  assert.deepEqual(found('a course on threat modeling', 'course'), ['threats'])
  assert.deepEqual(found('course on prompt injection', 'course'), ['injection'], 'no course on it: what there is')
  assert.deepEqual(found('a presentation about zero trust for our board', 'presentation'), ['zero'])
  assert.deepEqual(found('phishing'), ['security'])
  // not what is asked for: another kind of thing, only a part of the words, small words alone, nothing
  for (const [text, kind] of [['a launch plan for the station', 'ship'], ['a wedding invitation', 'invitation'], ['our plans for the summer party in June', null], ['a presentation about our plans in Lisbon this summer', 'presentation'], ['a course', 'course'], ['make something for my team', null], ['', null]]) assert.deepEqual(found(text, kind), [], text)
  // one word is little to go by: another kind of thing needs more, and of three or more words two stand in the name
  const near = { ...LISTS, courses: readyCards('courses', [{ courses: [course('flows', 'Agent workflow patterns', { summary: 'Real patterns.' })] }]), infographics: readyCards('infographics', [{ items: [item('cycle', 'The incident response life cycle', { format: 'infographic' })] }]) }
  for (const [text, kind, slugs] of [['a course on life', 'course', []], ['a real estate agent course', 'course', []], ['a course on agents', 'course', ['flows']], ['a course on incident response', 'course', ['cycle']], ['an infographic about life', 'infographic', ['cycle']]])
    assert.deepEqual(readyFor(text, { kind, lists: near }).map(({ slug }) => slug), slugs, text)
  assert.deepEqual(topicOf('Make me a course on how LLMs work, for new people'), ['llms'])
  // whole words, one or many: tea is not in teams or teachers, and our own plan is no topic
  const lists = { courses: readyCards('courses', [{ courses: [course('week', 'Your first week here', { summary: 'For new hires and the teams who welcome them.' }), course('tabletop', 'Ransomware tabletop', { summary: 'A team course.' }),
    course('share', 'Check before you share', { summary: 'For teachers and students.' }), course('literacy', 'AI literacy at work'), course('history', 'AI from 2010 to 2026'), course('eval', 'What an eval is'), course('boxes', 'Stacking boxes')] }]), presentations: LISTS.presentations }
  const names = (text, kind = 'course') => readyFor(text, { kind, lists }).map(({ slug }) => slug)
  assert.deepEqual(names('a course on tea'), [])
  assert.deepEqual(names('presentation about our plan', 'presentation'), [])
  assert.deepEqual(names('a course on AI'), ['literacy', 'history'], 'a name of two letters')
  assert.deepEqual([names('evals'), names('a course on box stacking')], [['eval'], ['boxes']], 'one or many')
  assert.deepEqual([topicOf('a course on ML and UX'), topicOf('if we go up to it, or be on it')], [['ml', 'ux'], []])
  assert.ok(readyFor('security threat gpt evals', { lists: LISTS }).length <= 3)
  assert.deepEqual(readyFor('zero trust', { lists: {} }), [], 'nothing before the lists are there')
})

test('the page asks for them once it has drawn, in a part of its own, with their room kept, and shows no course twice', () => {
  const page = read('../web/app/imports/ui/components/make/DoorPage.jsx'), part = read('../web/app/imports/ui/components/make/Ready.jsx')
  assert.match(page, /const Ready = lazyQuiet\(\(\) => import\('\.\/Ready'\)\)/)
  assert.doesNotMatch(page, /import .*(?:useReady|ready\.mjs|client\/library|client\/courses|QuickRuns)/)
  assert.equal(page.match(/<Ready /g).length, page.match(/drawn && [^\n]*?<Ready /g).length, 'none before the page has drawn')
  assert.match(page, /\(!bare && ROW_ROOM\) \}\}>\{drawn && /)
  assert.match(part, /if \(cards && !cards\.length\) return null/)
  assert.doesNotMatch(part, /https?:\/\//)
})

test('plain words', () => {
  const said = [DOOR.line, DOOR.memberLine, DOOR.fresh, ...Object.values(READY), ...Object.values(READY_GROUPS).flatMap(({ heading, all: more }) => [heading, more]), ...GROUPS.map(({ label }) => label)]
  for (const words of said) assert.doesNotMatch(words, /\bAI\b|\btalks?\b|—|canva\b|miro\b/i, words)
  assert.equal(makeOf('presentation').group, 'presentations')
  // both ways are said before anything is pressed, and the tile that makes a course does not read as one to take
  for (const line of [DOOR.line, DOOR.memberLine]) assert.match(line, /take a course.*copy a finished one/)
  assert.ok(newShellHtml({ door: true }).includes(DOOR.line))
  assert.match(makeOf('course').line, /^Teach /)
})
