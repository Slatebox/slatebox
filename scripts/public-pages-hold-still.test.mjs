// Public pages hold still once the app has drawn them (remaining CLS, 2026-12-15). Each test names the shift it stops:
// what moved, by how much, and why. Lighthouse numbers are from a local production build (fix/remaining-cls-1214).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { COURSE_FACE_WEIGHTS, COURSE_FACES_WAIT_MS, courseFaceLoads, courseLook, facesSettled } from '../web/app/imports/ui/components/learn/coursePage/courseTheme.mjs'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

// (a) the course page: its faces (Fraunces, Lora, IBM Plex Mono…) are font-display: swap and were first asked for when
// the page was drawn, so its hero title painted in Georgia and wrapped again when Fraunces 800 came (Lighthouse mobile
// CLS 0.008-0.011 on /library/git-for-teams, cause "Web font loaded").
test('the course page asks for every face it sets its words in', () => {
  const look = courseLook({ script: { v: 1, steps: [], type: { display: 'Fraunces', text: 'Inter', mono: 'IBM Plex Mono' } } })
  const loads = courseFaceLoads(look)
  assert.deepEqual(loads, [
    `600 16px ${look.fonts.display}`, `700 16px ${look.fonts.display}`, `800 16px ${look.fonts.display}`,
    `400 16px ${look.fonts.text}`, `700 16px ${look.fonts.text}`,
    `400 16px ${look.fonts.mono}`, `500 16px ${look.fonts.mono}`,
  ])
  assert.match(look.fonts.text, /^'Inter'/)
  // every weight the hero and the page's headings use is in the list (CourseHero: title 800; theme h2-h4 700, h5-h6 600)
  const hero = read('web/app/imports/ui/components/learn/coursePage/CourseHero.jsx')
  assert.match(hero, /fontFamily: fonts\.display, fontWeight: 800/)
  for (const w of [600, 700, 800]) assert.ok(COURSE_FACE_WEIGHTS.display.includes(w), `display ${w}`)
  for (const w of [400, 700]) assert.ok(COURSE_FACE_WEIGHTS.text.includes(w), `text ${w}`)
})

test('the course page waits for its faces, never longer than its cap, and never fails on them', async () => {
  const asked = []
  let finish
  const fonts = { load: (face) => { asked.push(face); return new Promise((resolve) => { finish = resolve }) } }
  let fired = null
  const timer = (fn, ms) => { fired = { fn, ms } }
  let state = 'pending'
  const done = facesSettled({ fonts, faces: ['800 16px Fraunces'], timer }).then((how) => { state = how })
  await new Promise((r) => setImmediate(r))
  assert.deepEqual(asked, ['800 16px Fraunces'])
  assert.equal(state, 'pending', 'shown before its face was here')
  finish([])
  await done
  assert.equal(state, 'loaded')
  assert.equal(fired.ms, COURSE_FACES_WAIT_MS)
  assert.ok(COURSE_FACES_WAIT_MS <= 3000)
  // a face that never comes: shown at the cap
  const slow = facesSettled({ fonts: { load: () => new Promise(() => {}) }, faces: ['800 16px Fraunces'], timer: (fn) => setImmediate(fn) })
  assert.equal(await slow, 'waited')
  // a face that fails, and a browser with no FontFaceSet: shown all the same
  assert.equal(await facesSettled({ fonts: { load: () => Promise.reject(new Error('404')) }, faces: ['x'], timer: () => {} }), 'loaded')
  assert.equal(await facesSettled({ fonts: { load: () => { throw new Error('bad font') } }, faces: ['x'], timer: () => {} }), 'loaded')
  assert.equal(await facesSettled({ fonts: undefined, faces: ['x'] }), 'none')
})

test('an item page is laid out hidden until it is ready, and the server\'s page stays until then', () => {
  const page = read('web/app/imports/ui/components/learn/coursePage/CoursePage.jsx')
  assert.match(page, /facesSettled\(\{ fonts: typeof document === 'undefined' \? null : document\.fonts, faces: courseFaceLoads\(look\) \}\)/)
  assert.match(page, /useEffect\(\(\) => \{ if \(shown\) onShown\?\.\(\) \}, \[shown\]\)/)
  const item = read('web/app/imports/ui/pages/LibraryItem.jsx')
  // ready: a course once its page shows in its faces, a component with a board once its phrases are in, anything else at once
  assert.match(item, /const ready = Boolean\(answer && \(answer\.item\.kind === 'course' \? courseShown === answer\.item\.id : !answer\.version\?\.content\?\.workshop \|\| answer\.item\.kind !== 'component' \|\| movesFor === answer\.item\.id\)\)/)
  assert.match(item, /const settled = Boolean\(ready \|\| error \|\| checking\)/)
  // held only while the server's page covers it: inside the app (a page already drawn) the next item shows at once
  assert.match(item, /const holding = Boolean\(answer\) && !settled && hasServerPage\(\) && !pageDrawn\(\)\n/)
  assert.match(item, /useEffect\(\(\) => \{ if \(settled\) markPageDrawn\(\) \}, \[settled\]\)/)
  assert.match(item, /<CoursePage key=\{item\.id\} [^\n]*onShown=\{\(\) => setCourseShown\(item\.id\)\} \/>/)
  // both pages (a course's, and every other item's) sit in one box, hidden while holding: everything under the app's
  // title, the rows under the course page and the item's grid included
  const boxes = [...item.matchAll(/<Box data-library-page=\{holding \? 'holding' : 'shown'\} sx=\{holding \? \{ visibility: 'hidden' \} : undefined\}>/g)]
  assert.equal(boxes.length, 2)
  const course = item.slice(item.indexOf("if (item?.kind === 'course') {"), item.indexOf('const from = item && provenanceLine(item)'))
  assert.ok(course.indexOf('data-library-page') < course.indexOf('<CoursePage') && course.indexOf('<MadeWithSlatebox') < course.lastIndexOf('</Box>\n      </AppPage>'), 'the course branch holds all of its rows')
  const rest = item.slice(item.indexOf('const from = item && provenanceLine(item)'))
  const open = rest.indexOf('data-library-page'), close = rest.lastIndexOf('</Box>\n    </AppPage>')
  for (const part of ["gridTemplateColumns: { xs: 'minmax(0, 1fr)'", 'Say it like this', '<LibraryNextSteps', '<MadeWithSlatebox']) {
    const at = rest.indexOf(part)
    assert.ok(at > open && at < close, `${part} is held`)
  }
})

// (c) /library/reorg-sandbox: "Say it like this" (a component's phrases, read with the engine's chat parser) came after
// the page was drawn and pushed the row under it down (Lighthouse desktop: the first of two shifts, 0.013).
test('a component\'s page waits for its phrases, at most MOVES_WAIT_MS, and shows whatever happens', async () => {
  const item = read('web/app/imports/ui/pages/LibraryItem.jsx')
  const wait = Number(/export const MOVES_WAIT_MS = (\d+)/.exec(item)?.[1])
  assert.ok(wait > 0 && wait <= 2500, String(wait))
  assert.match(item, /const cap = setTimeout\(done, MOVES_WAIT_MS\)/)
  // found or failed, the page is ready (finally), and a page left meanwhile never sets it (gone)
  assert.match(item, /sayItLikeThis\(content\.workshop\)\.then\(found => \{ if \(!gone\) setMoves\(found\) \}, \(\) => \{\}\)\.finally\(done\)/)
  assert.match(item, /const done = \(\) => \{ if \(!gone\) setMovesFor\(id\) \}/)
  assert.match(item, /return \(\) => \{ gone = true; clearTimeout\(cap\) \}/)
})

// (c) /library/reorg-sandbox at 1280 px: the fitted picture waited at 480 px and then took its drawn shape (342 px), so
// everything under it moved up 138 px (Lighthouse desktop CLS 0.032, the second shift 0.018).
test('an item page\'s picture keeps one box at every width, drawn or not', () => {
  const still = read('web/app/imports/ui/components/library/gallery/LibraryStill.jsx')
  assert.match(still, /export const FIT_SHAPE = 0\.5\n/)
  assert.match(still, /const fittedBox = \{ height: \{ xs: FIT_PHONE_HEIGHT, sm: 'auto' \}, aspectRatio: \{ sm: `1 \/ \$\{FIT_SHAPE\}` \} \}/)
  assert.match(still, /\.\.\.\(fitShape \? fittedBox : \{ height \}\)/)
  // nothing sets the box from the drawing any more
  assert.doesNotMatch(still, /setShape|still\.frame/)
  assert.equal([...still.matchAll(/aspectRatio/g)].length, 1)
})

// (b) /courses on a phone: the topic chips wrapped again (two rows to three) when Manrope came after the page was drawn,
// and the search field under them moved down 80 px (Lighthouse mobile CLS 0.009 in 3 of 5 runs; 0.013 at 360 px).
test('the course topics are one row on a phone, a chip high in any face', () => {
  const chips = read('web/app/imports/ui/components/learn/catalog/TopicChips.jsx')
  assert.match(chips, /flexWrap: \{ xs: 'nowrap', md: 'wrap' \}/)
  assert.match(chips, /overflowX: \{ xs: 'auto', md: 'visible' \}/)
  // a chip never shrinks into two lines in the row
  assert.match(chips, /'& > \*': \{ flexShrink: \{ xs: 0, md: 1 \} \}/)
  assert.match(chips, /minWidth: 0/)
  assert.doesNotMatch(chips, /flexWrap: 'wrap'/)
  // and the search field is still under them on a phone (the order /courses had)
  const page = read('web/app/imports/ui/pages/Courses.jsx')
  assert.ok(page.indexOf('<TopicChips') < page.indexOf('<TextField'))
})

// (d) /library on a phone: the kind tabs' scroll buttons were added once MUI had measured the row (scrollButtons
// 'auto'), after the page was drawn, and the tabs moved 40 px right (Lighthouse mobile CLS 0.0024 in 5 of 5 runs).
test('the library\'s kind tabs have their scroll buttons from the first paint where they scroll', async () => {
  const page = read('web/app/imports/ui/pages/Library.jsx')
  assert.match(page, /const tabsScroll = useMediaQuery\(\(theme\) => theme\.breakpoints\.down\('md'\), \{ noSsr: true \}\)/)
  assert.match(page, /<Tabs [^\n]*variant="scrollable" scrollButtons=\{tabsScroll \? true : 'auto'\} allowScrollButtonsMobile/)
  // MUI shows the buttons from the first render only with scrollButtons true ('auto' waits for its measure)
  const tabs = readFileSync(new URL('../web/app/node_modules/@mui/material/Tabs/Tabs.js', import.meta.url), 'utf8')
  assert.match(tabs, /const showScrollButtons = scrollable && \(scrollButtons === 'auto' && scrollButtonsActive \|\| scrollButtons === true\);/)
})
