// The library course page (Slatebox Learn, course v2 unit A): a hero in the course's own type and era palette, then
// Overview, Path and About tabs. Taking a course is enrolling, never copying (owner, 2026-12-03): Start course opens
// the guided player, and "Copy this course to edit it" is a separate author's action. Checked here: the counts come
// from what the course ships, every palette reads (WCAG AA), the tabs and their URL hash, the path track's bands and
// states, which buttons a person gets (guest, signed in, phone, enrolled, complete), and the page's wiring, roles and
// phone layout in its source.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { LIBRARY_COURSES } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { coursePackContent } from '../web/app/server/learn/course-pack.mjs'
import { scriptFromCourse, ERA_PALETTES } from '../web/app/imports/api/common/learn/course-script.mjs'
import { contrastRatio } from '../web/app/imports/api/common/infographics/theme-check.mjs'
import { courseCounts, factSources, sourceLabel } from '../web/app/imports/ui/components/learn/coursePage/courseCounts.mjs'
import {
  BODY_CONTRAST, LARGE_CONTRAST, courseLook, courseThemeOptions, paletteProblems, readableInk, safePalette, scriptOf, bandPalette,
} from '../web/app/imports/ui/components/learn/coursePage/courseTheme.mjs'
import {
  COURSE_TABS, courseActions, coursePlayerPath, enrollmentProgress, overviewChapters, pathBands, pathTrack, resumePlace, tabA11y, tabFromHash, tabHash,
} from '../web/app/imports/ui/components/learn/coursePage/coursePageModel.mjs'
import { COURSE_COPY, forkErrorText } from '../web/app/imports/ui/components/library/gallery/galleryCopy.mjs'
import { inlineHeroArt } from '../web/app/imports/ui/components/learn/coursePage/heroArt.mjs'
import { SCENES, paintTokens } from '../web/app/imports/api/common/infographics/kit/index.mjs'

const entryOf = (slug) => LIBRARY_COURSES.find((entry) => entry.slug === slug)
const AI = entryOf('ai-2010-2026')
const SECURITY = entryOf('security-awareness')
const aiContent = coursePackContent(AI).content
const secContent = coursePackContent(SECURITY).content
// The script a content unit ships rides in the version as content.script; the player's default stands in for it here.
const aiScript = scriptFromCourse(AI)
const aiWithScript = { ...aiContent, script: aiScript }
const ITEM = { id: 'builtin-course-ai-2010-2026', slug: 'ai-2010-2026', title: AI.title, origin: 'builtin' }
const ui = (file) => readFileSync(new URL(`../web/app/imports/ui/${file}`, import.meta.url), 'utf8')
const page = (file) => ui(`components/learn/coursePage/${file}`)

// ---- counts -------------------------------------------------------------------------------------------------------

test('the hero\'s counts come from the course, never typed: the script\'s moments and papers, else lessons, checks and sources', () => {
  const scripted = courseCounts({ content: aiWithScript, script: scriptOf(aiWithScript) })
  assert.equal(scripted.moments, 19, 'one exhibit per moment')
  assert.equal(scripted.checks, 3)
  assert.ok(scripted.papers >= 5, `arXiv papers among the artifacts: ${scripted.papers}`)
  assert.match(scripted.line, /^19 moments · \d+ papers$/, 'no videos in the default script, so none are claimed')
  const plain = courseCounts({ content: aiContent })
  assert.equal(plain.line, `19 moments · 3 knowledge checks · ${plain.sources} sources`)
  assert.equal(plain.sources, new Set(AI.steps.flatMap((s) => s.facts || []).map((f) => f.source)).size, 'each cited page once')
  assert.equal(courseCounts({ content: null }).line, '')
  // a script's videos and papers are counted as the player counts them
  const media = { ...aiScript, steps: [...aiScript.steps, { id: 'v1', kind: 'video', era: 'era-1', title: 'AlphaGo', media: { url: 'https://www.youtube.com/watch?v=WXuK6gekU1Y', title: 'AlphaGo', publisher: 'Google DeepMind', credit: 'Official embed' } }] }
  assert.match(courseCounts({ content: aiContent, script: media }).line, / · 1 video$/)
})

test('a cited page in a few words', () => {
  assert.equal(sourceLabel('https://en.wikipedia.org/wiki/AlexNet'), 'en.wikipedia.org › AlexNet')
  assert.equal(sourceLabel('https://arxiv.org/abs/1706.03762'), 'arxiv.org › 1706.03762')
  assert.equal(sourceLabel('https://www.nobelprize.org/prizes/physics/2024/summary/'), 'nobelprize.org › summary')
  assert.equal(sourceLabel('not a url'), 'not a url')
  assert.equal(factSources(aiContent)[0].url, 'https://en.wikipedia.org/wiki/Google_DeepMind', 'in path order')
})

// ---- the look -----------------------------------------------------------------------------------------------------

test('every era palette reads: ink and muted text at 4.5:1 on both backgrounds, the accent at 3:1 (WCAG AA)', () => {
  for (const [name, palette] of Object.entries(ERA_PALETTES)) assert.deepEqual(paletteProblems(palette), [], `${name} passes as written`)
  for (const look of [courseLook({ script: aiScript }), courseLook({ eras: pathBands({ content: aiContent }) }), courseLook({})]) {
    for (const p of [...look.eras.map((e) => e.palette), look.neutral.palette]) {
      assert.deepEqual(paletteProblems(p), [])
      for (const bg of [p.bg, p.bg2]) assert.ok(contrastRatio(p.ink, bg) >= BODY_CONTRAST && contrastRatio(p.muted, bg) >= BODY_CONTRAST)
    }
    // the hero's words read on every stop of its gradient
    for (const stop of look.hero.stops) {
      assert.ok(contrastRatio(look.hero.ink, stop) >= BODY_CONTRAST, `hero ink on ${stop}`)
      assert.ok(contrastRatio(look.hero.muted, stop) >= BODY_CONTRAST, `hero muted on ${stop}`)
      assert.ok(contrastRatio(look.hero.accent, stop) >= LARGE_CONTRAST, `hero accent on ${stop}`)
    }
  }
})

test('a palette that would not read is not drawn as written: the failing text takes an ink that reads (readableOn\'s rule)', () => {
  const pale = { bg: '#F4F1EA', bg2: '#E9E4D8', ink: '#FFFFFF', accent: '#FFF3C4', accent2: '#FFE9A8', muted: '#F0F0F0' }
  assert.ok(paletteProblems(pale).length >= 4)
  const fixed = safePalette(pale)
  assert.deepEqual(paletteProblems(fixed), [])
  assert.equal(fixed.ink, '#111111')
  assert.equal(safePalette({ bg: 'navy' }).bg, ERA_PALETTES.opening.bg, 'a key that is not #rrggbb falls back')
  assert.equal(readableInk(['#000000'], ['#222222', '#FFFFFF']), '#FFFFFF')
})

test('the script\'s eras wear their palettes; its opening frames the course and is not an era; a course without a script still has a look', () => {
  const look = courseLook({ script: aiScript })
  assert.deepEqual(look.eras.map((e) => e.id), ['era-1', 'era-2', 'era-3'])
  assert.deepEqual(look.eras.map((e) => e.palette.bg), [ERA_PALETTES.deep.bg, ERA_PALETTES.transformer.bg, ERA_PALETTES.agents.bg])
  assert.equal(look.neutral.palette.bg, ERA_PALETTES.opening.bg)
  assert.equal(look.fonts.display.split(',')[0], "'Fraunces'")
  assert.equal(look.fonts.text.split(',')[0], "'Lora'")
  assert.match(look.hero.gradient, /^linear-gradient\(110deg, #0a1b28 0%, #1d0e2c 50%, #0b0e0c 100%\)$/)
  assert.equal(bandPalette(look, 'era-2').accent, ERA_PALETTES.transformer.accent)
  assert.equal(bandPalette(look, 'opening').bg, ERA_PALETTES.opening.bg, 'the opening and closing bands are neutral')
  const plain = courseLook({ eras: pathBands({ content: aiContent }) })
  assert.equal(plain.eras.length, 3, 'cut after each era\'s check')
  const theme = courseThemeOptions(look)
  assert.equal(theme.typography.h1.fontFamily, look.fonts.display)
  assert.equal(theme.typography.body1.fontFamily, look.fonts.text)
  assert.equal(theme.palette, undefined, 'colors stay the app\'s (light and dark) outside the art-directed parts')
})

// ---- tabs ---------------------------------------------------------------------------------------------------------

test('tabs: Overview, Path and About, kept in the URL hash both ways; anything else opens the overview', () => {
  assert.deepEqual(COURSE_TABS.map((t) => t.label), ['Overview', 'Path', 'About'])
  for (const { key } of COURSE_TABS) assert.equal(tabFromHash(tabHash(key)), key, `${key} round-trips`)
  assert.equal(tabFromHash(''), 'overview')
  assert.equal(tabFromHash('#PATH'), 'path')
  assert.equal(tabFromHash('#nope'), 'overview')
  assert.equal(tabHash('nope'), '#overview')
  assert.deepEqual(tabA11y('path'), { tabId: 'course-tab-path', panelId: 'course-panel-path' })
})

test('tabs are the WAI-ARIA tabs pattern: a labeled tablist, selection follows focus (arrows, Home, End), each tab controls its panel', () => {
  const tabs = page('CourseTabs.jsx')
  assert.match(tabs, /<Tabs\b[\s\S]*?selectionFollowsFocus[\s\S]*?aria-label="Course"/)
  assert.match(tabs, /id=\{tabId\}\s*\n\s*aria-controls=\{panelId\}/)
  assert.match(tabs, /role="tabpanel" id=\{panelId\} aria-labelledby=\{tabId\} hidden=\{!open\}/)
  assert.doesNotMatch(tabs, /onKeyDown/, 'MUI Tabs moves focus with the arrows, Home and End; nothing fights it')
  const course = page('CoursePage.jsx')
  assert.match(course, /const tab = tabFromHash\(location\.hash\)/)
  assert.match(course, /navigate\(\{ search: location\.search, hash: tabHash\(key\) \}, \{ replace: true \}\)/)
  for (const key of ['overview', 'path', 'about']) assert.match(course, new RegExp(`<CourseTabPanel tab="${key}" value=\\{tab\\}>`))
})

// ---- path track ---------------------------------------------------------------------------------------------------

test('the path in bands: the overview opens, one band per era with its span, the retro closes', () => {
  const plain = pathBands({ content: aiContent })
  assert.deepEqual(plain.map((b) => b.kind), ['opening', 'era', 'era', 'era', 'closing'])
  assert.deepEqual(plain.map((b) => b.span), ['', '2010 to 2016', '2017 to 2021', '2022 to 2025', ''])
  assert.deepEqual(plain.map((b) => b.title), ['Start here', 'Part 1', 'Part 2', 'Part 3', 'After the course'])
  assert.equal(plain.reduce((n, b) => n + b.steps.length, 0), aiContent.course.path.length, 'every step once')
  assert.equal(plain[1].steps.at(-1).kind, 'check', 'an era ends with its check')
  const scripted = pathBands({ content: aiContent, script: aiScript })
  assert.deepEqual(scripted.map((b) => b.id), ['opening', 'era-1', 'era-2', 'era-3'])
  assert.deepEqual(scripted.slice(1).map((b) => b.title), ['Deep learning takes off', 'Transformers and scale', 'Chatbots, rules and agents'])
  assert.equal(scripted[1].span, '2010 to 2016')
  const short = pathBands({ content: secContent })
  assert.equal(short.reduce((n, b) => n + b.steps.length, 0), secContent.course.path.length)
})

test('the page reads the player enrollment as learn.course gives it: progress steps listed in path order', () => {
  const steps = aiContent.course.path.map((s, i) => ({ stepId: s.stepId, done: i < 3, seen: i < 3, best: null, attempts: 0 }))
  const progress = enrollmentProgress(aiContent.course, { at: null, progress: { done: 3, required: 20, percent: 15, complete: false, next: aiContent.course.path[3].stepId, steps } })
  const track = pathTrack({ content: aiContent, progress })
  const nodes = track.bands.flatMap((b) => b.nodes)
  assert.deepEqual(nodes.filter((n) => n.state === 'done').map((n) => n.stepId), aiContent.course.path.slice(0, 3).map((s) => s.stepId).filter((id) => nodes.some((n) => n.stepId === id)))
  assert.equal(nodes.find((n) => n.state === 'next')?.stepId, aiContent.course.path[3].stepId)
  assert.match(page('CoursePage.jsx'), /learnApi\.player\.course\(\{ itemId \}\)/, 'the enrollment comes from learn.course, an action the player branch defines')
})

test('path states from the enrollment: done, up next, not started; check scores; optional steps; the badge locked until complete', () => {
  const none = pathTrack({ content: aiContent })
  const nodes = none.bands.flatMap((b) => b.nodes)
  assert.ok(nodes.every((n) => n.state === 'todo'), 'nobody enrolled: nothing is done or next')
  assert.equal(none.badge.state, 'locked')
  assert.equal(nodes.find((n) => n.stepId === 'retro').optional, true)
  assert.equal(nodes.find((n) => n.stepId === 'alexnet').when, '2012')
  assert.equal(nodes.find((n) => n.stepId === 'check-era-1').words, 'Knowledge check')
  assert.deepEqual(nodes.map((n) => n.n), nodes.map((_n, i) => i + 1))

  const at = '2026-12-03T10:00:00Z'
  const facts = {
    overview: { lastSlideAt: at, seenAt: at }, deepmind: { dwellAt: at, seenAt: at }, watson: { dwellAt: at, seenAt: at },
    'check-era-1': { bestApp: { score: 3, max: 4 }, best: { score: 3, max: 4 }, attempts: 1 },
  }
  const progress = enrollmentProgress(aiContent.course, { facts })
  const track = pathTrack({ content: aiContent, progress })
  const state = Object.fromEntries(track.bands.flatMap((b) => b.nodes).map((n) => [n.stepId, n]))
  assert.equal(state.overview.state, 'done')
  assert.equal(state.deepmind.state, 'done')
  assert.equal(state.alexnet.state, 'next', 'the first required step not done')
  assert.equal(state.gans.state, 'todo')
  assert.equal(state['check-era-1'].state, 'done', '75% meets the pass mark')
  assert.equal(state['check-era-1'].best, 75)
  assert.equal(resumePlace(aiContent, progress).text, 'Step 4 of 24')

  // the player's record names the script step the learner was on: Resume shows their place in the player
  const scripted = enrollmentProgress(aiContent.course, { at: 'x-gans', facts }, aiScript)
  assert.equal(scripted.resumeStepId, 'gans')
  assert.equal(resumePlace(aiContent, scripted, aiScript).text, `Step ${aiScript.steps.findIndex((s) => s.id === 'x-gans') + 1} of ${aiScript.steps.length}`)
  assert.equal(pathTrack({ content: aiContent, script: aiScript, progress: scripted }).bands.flatMap((b) => b.nodes).find((n) => n.state === 'next').stepId, 'gans')

  const all = Object.fromEntries(aiContent.course.path.map((s) => [s.stepId, s.kind === 'check' ? { bestApp: { score: 4, max: 4 } } : s.kind === 'present' ? { lastSlideAt: at } : s.kind === 'exercise' ? {} : { dwellAt: at, seenAt: at }]))
  const done = pathTrack({ content: aiContent, progress: enrollmentProgress(aiContent.course, { facts: all }) })
  assert.equal(done.badge.state, 'earned', 'the optional retro does not hold the badge back')
  assert.equal(done.bands.flatMap((b) => b.nodes).filter((n) => n.state === 'next').length, 0)
})

test('each path node is a link into the player at that step, named for screen readers with its state', () => {
  const track = page('CoursePathTrack.jsx')
  assert.match(track, /component=\{RouterLink\}\s*\n\s*to=\{coursePlayerPath\(item, node\.stepId\)\}/)
  assert.match(track, /aria-current=\{node\.state === 'next' \? 'step' : undefined\}/)
  assert.match(track, /aria-label=\{`\$\{node\.title\}\. \$\{node\.words\}/)
  assert.match(track, /Marker[\s\S]*aria-hidden="true"/, 'the markers are decoration: the label says the state')
  assert.match(track, /prefers-reduced-motion: reduce/)
  assert.match(track, /component="section"[\s\S]*?aria-labelledby=\{headingId\}/, 'each band is a labeled section')
})

// ---- buttons ------------------------------------------------------------------------------------------------------

test('Start course enrolls (the player), never copies; Continue where you left off and Review once enrolled; Copy is for a signed-in person on a computer', () => {
  assert.equal(coursePlayerPath(ITEM), '/library/ai-2010-2026/play')
  assert.equal(coursePlayerPath(ITEM, 'alexnet'), '/library/ai-2010-2026/play?step=alexnet')
  assert.equal(coursePlayerPath({ id: 'u-1' }), '/library/u-1/play')
  assert.deepEqual(courseActions({}), { primary: { label: 'Start course', stepId: null }, copy: false }, 'a visitor: Start course only')
  assert.equal(courseActions({ signedIn: true, guest: true }).copy, false, 'a guest cannot keep a copy')
  assert.equal(courseActions({ signedIn: true }).copy, true)
  assert.equal(courseActions({ signedIn: true, phone: true }).copy, false, 'copying is editing: it waits for a computer')
  assert.equal(courseActions({ signedIn: true, phone: true }).primary.label, 'Start course', 'a phone takes the course')
  const progress = { complete: false, resumeStepId: 'alexnet' }
  assert.deepEqual(courseActions({ progress, place: { stepId: 'alexnet', text: 'Step 7 of 24' } }).primary, { label: 'Continue where you left off', stepId: null, place: 'Step 7 of 24' }, 'the player picks up from the enrollment')
  assert.deepEqual(courseActions({ progress }).primary, { label: 'Continue where you left off', stepId: null })
  // a course slate's place, as the server names it: the era and the stop
  const slated = enrollmentProgress(aiContent.course, { at: 'ch-era-1~frame', atStep: 'x-deepmind', place: { text: 'Deep learning takes off · The era opens', era: { title: 'Deep learning takes off' } }, facts: {} }, aiScript)
  assert.equal(slated.resumeStepId, 'deepmind')
  assert.equal(resumePlace(aiContent, slated, aiScript).text, 'Deep learning takes off · The era opens')
  assert.equal(courseActions({ progress: { complete: true } }).primary.label, 'Review the course')
  assert.equal(COURSE_COPY.label, 'Copy this course to edit it')
  assert.match(COURSE_COPY.caption, /CC BY 4\.0/)
  assert.doesNotMatch(COURSE_COPY.startCaption, /project|copy/i, 'starting makes nothing of the person\'s own')
  // a learner with a place sees Continue: the caption beside it never says Start
  assert.doesNotMatch(COURSE_COPY.continueCaption, /\bStart\b|project|copy/i)
  // with a quick run offered the start caption names the Full course button it sits under (course-quick.mjs)
  assert.match(ui('components/learn/coursePage/CourseHero.jsx'), /place \? `You are at \$\{place\.text\}\. \$\{COURSE_COPY\.continueCaption\}` : actions\.quick \? COURSE_COPY\.startCaption\.replace\(\/\^Start course\/, QUICK_WORDS\.full\) : COURSE_COPY\.startCaption/)
  assert.equal(forkErrorText({ error: 'sign_in_to_use' }), 'Sign up to copy this course and edit it.')
  const server = readFileSync(new URL('../web/app/server/learn/course-pack.mjs', import.meta.url), 'utf8')
  assert.equal(server.match(/Sign up to copy this course and edit it\. You can take the course without an account\./g).length, 2)
})

test('the item page: a course gets its own page; Start course is a link to the player, Copy is library.fork into a project', () => {
  const item = ui('pages/LibraryItem.jsx')
  assert.match(item, /if \(item\?\.kind === 'course'\) \{\s*return \(\s*<AppPage>\s*<Box data-library-page=[^\n]*>\s*<CoursePage key=\{item\.id\} item=\{item\} version=\{version\} content=\{content\} onCopy=\{\(\) => use\(null\)\}/)
  assert.match(item, /made\.projectId \? `\/projects\/\$\{made\.projectId\}`/, 'a copy opens its project, where its author changes it')
  // slatebox.com's ?copy=1 on a course starts it (the player), on a phone too: a course is never copied from a link
  assert.match(item, /if \(item\?\.kind === 'course' && copyAsked\.current\) \{\s*copyAsked\.current = false\s*navigate\(coursePlayerPath\(item\), \{ replace: true \}\)\s*return\s*\}/)
  assert.doesNotMatch(item, /CoursePreview|Start course makes a project/)
  const hero = page('CourseHero.jsx')
  assert.match(hero, /component=\{RouterLink\}\s*\n\s*to=\{playerTo\}/)
  assert.match(hero, /\{actions\.copy && \(\s*<Button[\s\S]*?onClick=\{onCopy\}/)
  assert.match(hero, /component="h1"\s*\n\s*id="item-title"/, 'one h1: the course title')
  // the title's size steps down with its length, so Start course stays on the first screen (heroTitleLook)
  assert.match(hero, /\.\.\.heroTitleLook\(item\.title\)/)
  assert.match(page('CoursePage.jsx'), /playerTo=\{coursePlayerPath\(item, actions\.primary\.stepId\)\}/)
  assert.doesNotMatch(page('CoursePage.jsx') + page('CourseHero.jsx') + page('CourseOverviewStage.jsx'), /libraryApi|learnApi\.(build|setCourse|updatePath)/, 'the page edits nothing')
})

// ---- overview -----------------------------------------------------------------------------------------------------

test('the overview in chapters: the opening, each era with its moments on a timeline, the closing', () => {
  const plain = overviewChapters({ content: aiContent, item: ITEM })
  assert.deepEqual(plain.map((c) => c.id), ['opening', 'part-1', 'part-2', 'part-3', 'closing'])
  assert.equal(plain[0].headline, 'AI from 2010 to 2026')
  assert.equal(plain[0].kicker, 'A course · About 2 hours')
  assert.deepEqual(plain[1].moments.map((m) => m.when), ['2010', '2011', '2012', '2014', '2015', '2016'])
  assert.equal(plain[4].headline, 'Earn the badge: AI history: 2010 to 2026')
  const scripted = overviewChapters({ content: aiContent, script: aiScript, item: ITEM })
  assert.equal(scripted[0].band, 'neutral')
  assert.equal(scripted[1].band, 'era-1')
  assert.equal(scripted[1].headline, 'Deep learning takes off')
  assert.equal(scripted[1].moments.length, 6)
  assert.ok(scripted.every((c) => c.stepId), 'every chapter opens the player somewhere')
})

test('the overview stage: keyboard (arrows on the stage), named controls, a live place, motion only when welcome', () => {
  const stage = page('CourseOverviewStage.jsx')
  assert.match(stage, /aria-roledescription="carousel"/)
  assert.match(stage, /aria-label="Previous chapter"/)
  assert.match(stage, /aria-label="Next chapter"/)
  assert.match(stage, /event\.key === 'ArrowRight'/)
  assert.match(stage, /aria-live="polite"/)
  assert.match(stage, /'@media \(prefers-reduced-motion: reduce\)': \{ animation: 'none' \}/)
  assert.match(stage, /minHeight: \{ xs: 420, md: 560 \}/)
  assert.match(stage, /to=\{coursePlayerPath\(item, moment\.stepId\)\}/)
})

// ---- phone --------------------------------------------------------------------------------------------------------

test('on a phone the page stacks (hero, tabs, content) and Start course is there: no "open this on a computer" for a course', () => {
  const hero = page('CourseHero.jsx')
  assert.match(hero, /direction=\{\{ xs: 'column', sm: 'row' \}\}/, 'the buttons stack')
  assert.match(hero, /gridTemplateColumns: \{ xs: '1fr', sm: `repeat/, 'the eras stack')
  assert.match(page('CoursePathTrack.jsx'), /gridTemplateColumns: \{ xs: '1fr', md: 'minmax\(220px, 1fr\) minmax\(0, 2\.4fr\)' \}/)
  assert.match(page('CourseAbout.jsx'), /gridTemplateColumns: \{ xs: '1fr', md: 'minmax\(0, 2fr\) minmax\(260px, 1fr\)' \}/)
  assert.match(page('CoursePage.jsx'), /courseActions\(\{ progress, place, signedIn, guest, phone, quick, quickFirst: quickFirst\(Meteor\.settings\) \}\)/)
  const item = ui('pages/LibraryItem.jsx')
  // Restated (growth tick 56, library-phone.test.mjs): the larger-screen note is gone from the item page (a phone opens a
  // copy of every other kind); the course page still returns before the phone plan of the other kinds.
  assert.doesNotMatch(item, /Open this on a larger screen to use it/)
  assert.ok(item.indexOf("if (item?.kind === 'course') {") > 0)
  assert.ok(item.indexOf("if (item?.kind === 'course') {") < item.indexOf('const phonePlan = item ? phoneLibraryPlan('), 'the course page returns before the phone plan of the other kinds')
})

test('the hero art is our own illustration kit, loaded after the page, decorative, in the era\'s colors; no font host', () => {
  const art = page('CourseHeroArt.jsx')
  assert.match(art, /import\('\.\.\/\.\.\/\.\.\/\.\.\/api\/common\/infographics\/kit\/index\.mjs'\)/)
  // decorative, and drawn inline, never as an image (an <img> painted this late was the page's largest paint: LCP 9-10 s)
  assert.match(art, /aria-hidden="true"/)
  assert.doesNotMatch(art, /component="img"|data:image|<img/)
  assert.match(art, /dangerouslySetInnerHTML=\{\{ __html: markup \}\}/)
  assert.match(art, /setMarkup\(inlineHeroArt\(svg, prefix\)\)/)
  assert.match(art, /const prefix = useId\(\)/)
  // a picker scene or one drawn for the courses (kit sceneById)
  assert.match(art, /paintTokens\(kit\.sceneById\(id\)\.svg, artTokens\(palette\)\)/)
  for (const file of ['CoursePage.jsx', 'CourseHero.jsx', 'CourseOverviewStage.jsx', 'CoursePathTrack.jsx', 'CourseAbout.jsx', 'courseTheme.mjs']) {
    assert.doesNotMatch(page(file), /fonts\.googleapis|fonts\.gstatic|use\.typekit|<link /, `${file}: faces from /fonts only`)
  }
})

test('inline hero art: each copy has its own ids, every reference stays inside it, no title, hidden, and it covers its box', () => {
  for (const scene of Object.values(SCENES)) {
    const painted = paintTokens(scene.svg, {})
    const a = inlineHeroArt(painted, ':r1:')
    const b = inlineHeroArt(painted, ':r2:')
    const ids = (svg) => [...svg.matchAll(/ id="([^"]+)"/g)].map((m) => m[1])
    const refs = (svg) => [...svg.matchAll(/url\(#([^)]+)\)|href="#([^"]+)"/g)].map((m) => m[1] || m[2])
    assert.equal(ids(a).length, ids(painted).length, scene.id)
    for (const ref of refs(a)) assert.ok(ids(a).includes(ref), `${scene.id}: ${ref} is its own`)
    assert.ok(ids(a).every((id) => id.startsWith('ar1-')), scene.id)
    assert.ok(!ids(a).some((id) => ids(b).includes(id)), `${scene.id}: two copies on one page share no id`)
    assert.doesNotMatch(a, /<title>/, scene.id)
    assert.match(a, /^<svg width="100%" height="100%" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false"/, scene.id)
    assert.doesNotMatch(a, /<script|<foreignObject|\son[a-z]+=/i, `${scene.id}: our own art, nothing that runs`)
  }
})

test('About credits each link once, the course\'s own faces and art first', () => {
  const about = page('CourseAbout.jsx')
  assert.match(about, /for \(const credit of script\?\.credits \|\| \[\]\) add\(credit\)/)
  assert.match(about, /const key = credit\.url \|\| /)
})
