// The "Made with Slatebox · Make your own" mark on what people share (owner, 2026-11-27; the loop, 2026-12-11), without
// Meteor:
// - the words and the link (this server's /new, ref=made-with, from=<surface>; a new tab, or the whole tab from inside
//   a frame; rel noopener);
// - who sees it: an embed always; a share link, a published presentation, a live follow, a library item and a course
//   for anyone outside the slate's team; never the owner or their team on their own canvas, nor a course's author;
// - Cloud always shows it; a self-hosted server until its administrator hides it (owner 2026-11-27, kept 2026-12-11),
//   nobody else may, and the admin copy says nothing about prices, plans or payments;
// - every shared surface draws it: the canvas, presentations, follow, library items and their full view, courses,
//   certificates (/verify) and Join by phone (/j);
// - the funnel counts it: source 'made-with', campaign the surface; the found-us card guesses "A shared slate";
//   admin.growth live.madeWith readout counts by surface.
// Run: node --test scripts/made-with.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import * as made from '../web/app/imports/api/common/made-with.mjs'
import { createMadeWith, MadeWithError } from '../web/app/server/made-with/core.mjs'
import { madeWithReadout } from '../web/app/server/made-with/readout.mjs'
import { sourceFromLocation } from '../web/app/imports/api/common/growth.mjs'
import { FOUND_US_SHARED_REFS, foundUsGuess } from '../web/app/imports/api/common/found-us.mjs'
import { certificateFoot, certificatePage, takeCoursePath } from '../web/app/server/attestations/verify-page.mjs'
import { phonePage } from '../web/app/server/rooms/phone-page.mjs'
import { linkedInAddUrl, linkedInFields } from '../web/app/imports/api/common/learn/badge-share.mjs' // gitleaks:allow (an import, not a secret: the linkedin-client-id rule matches the names)

const read = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')
const NO_MONEY = /trial|unlock|upgrade|\bPro\b|Business|\$\s?\d|price|pay(ment)?s?\b|stripe|plan\b|plans\b|subscri/i
const ORIGIN = 'https://app.example'

test('the words and the link: this server\'s /new, tagged with where it was pressed', () => {
  assert.equal(made.MADE_WITH_TEXT, 'Made with Slatebox · Make your own')
  assert.deepEqual([...made.MADE_WITH_SURFACES], ['share', 'embed', 'present', 'follow', 'library', 'course', 'certificate', 'room'])
  for (const surface of made.MADE_WITH_SURFACES) {
    const href = made.madeWithHref(surface)
    assert.ok(href.startsWith('/new?'), 'a path on this server, never another origin')
    const url = new URL(href, ORIGIN)
    assert.equal(url.origin, ORIGIN)
    assert.equal(url.pathname, '/new')
    assert.equal(url.searchParams.get('ref'), 'made-with')
    assert.equal(url.searchParams.get('from'), surface)
  }
  assert.equal(made.madeWithHref('share'), '/new?ref=made-with&from=share')
  assert.equal(new URL(made.madeWithHref('anything else'), ORIGIN).searchParams.get('from'), 'share', 'an unknown surface never reaches the link')
  assert.equal(made.madeWithHref('<script>'), '/new?ref=made-with&from=share')
  assert.equal(made.madeWithSurface('course'), 'course')
  assert.equal(made.madeWithSurface('admin'), null)
})

test('a self-hosted server\'s link goes to Slatebox Cloud\'s /new: its own /new is behind its sign-in', () => {
  assert.equal(made.MADE_WITH_CLOUD_ORIGIN, 'https://app.slatebox.com')
  for (const surface of made.MADE_WITH_SURFACES) {
    const url = new URL(made.madeWithHref(surface, { cloud: false }))
    assert.equal(url.origin + url.pathname, 'https://app.slatebox.com/new')
    assert.equal(url.searchParams.get('ref'), 'made-with')
    assert.equal(url.searchParams.get('from'), surface)
  }
  assert.equal(made.madeWithHref('room', { cloud: true }), '/new?ref=made-with&from=room', 'Cloud keeps a path on itself')
  assert.match(made.madeWithLinkHtml('room', { cloud: false }), /^<a href="https:\/\/app\.slatebox\.com\/new\?ref=made-with&amp;from=room" target="_blank"/)
  assert.match(phonePage({ nonce: 'n', script: '', madeWith: true, cloud: false }), /<p class="made-with"><a href="https:\/\/app\.slatebox\.com\/new\?ref=made-with&amp;from=room"/)
  assert.match(certificateFoot(certificate(), { madeWith: true, cloud: false }), /<a href="https:\/\/app\.slatebox\.com\/new\?ref=made-with&amp;from=certificate"/)
  assert.match(certificateFoot(certificate(), { madeWith: true, cloud: false }), /href="\/library\/intro-to-maps\?/, 'Take this course stays on the server that issued it')
  assert.match(read('imports/ui/components/MadeWithSlatebox.jsx'), /href=\{madeWithHref\(surface, \{ cloud: isCloudEdition\(Meteor\.settings\) \}\)\}/)
  assert.match(read('server/rooms/meteor.js'), /cloud: isCloudEdition\(Meteor\.settings\),/)
  assert.match(read('server/attestations/meteor.js'), /madeWithCloud: isCloudEdition\(Meteor\.settings\),/)
  assert.match(read('server/attestations/routes.mjs'), /cloud: deps\.madeWithCloud !== false/)
})

test('the link opens the whole tab from inside a frame, else a new tab', () => {
  assert.equal(made.madeWithTarget(true), '_top')
  assert.equal(made.madeWithTarget(false), '_blank')
  const top = {}
  top.self = top
  top.top = top
  assert.equal(made.inFrame(top), false, 'a page of its own')
  assert.equal(made.inFrame({ self: {}, top: {} }), true, 'framed by another page')
  const hidden = { self: {} }
  Object.defineProperty(hidden, 'top', { get() { throw new Error('cross-origin') } })
  assert.equal(made.inFrame(hidden), true, 'a frame that hides its top is a frame')
  assert.equal(made.inFrame(undefined), false, 'no window (the server)')
})

test('who sees it: a viewer who is not a member; never the owner, their team, an editor or a course\'s author', () => {
  const show = made.showMadeWith
  assert.equal(show({ surface: 'share' }), true, 'a guest on a share link')
  assert.equal(show({ surface: 'share', isOwner: true }), false, 'the owner editing their slate')
  assert.equal(show({ surface: 'share', sameTeam: true }), false, 'a teammate on the team\'s slate')
  assert.equal(show({ surface: 'share', inProject: true }), false, 'a member of the slate\'s project')
  assert.equal(show({ surface: 'embed', isOwner: true, sameTeam: true }), true, 'an embed shows it whoever looks')
  assert.equal(show({ surface: 'share', embedded: true, isOwner: true }), true)
  assert.equal(show({ surface: 'present' }), true)
  assert.equal(show({ surface: 'follow', sameTeam: true }), false, 'following a teammate')
  assert.equal(show({ surface: 'follow' }), true, 'following someone from another team')
  assert.equal(show({ surface: 'library' }), true)
  assert.equal(show({ surface: 'course' }), true, 'a learner')
  assert.equal(show({ surface: 'course', isOwner: true }), false, 'the course\'s author')
  assert.equal(show({ surface: 'share', enabled: false }), false, 'a self-hosted server whose administrator hid it')
  assert.equal(show({ surface: 'embed', enabled: false }), false)
  assert.equal(show({ surface: 'editor' }), false, 'no surface outside the list')
  assert.equal(show({ surface: 'share', editing: true }), false, 'a member of the slate editing through an edit link')
  assert.equal(show({ surface: 'follow', loading: true }), false, 'the viewer\'s account not loaded yet: could be a teammate')
  assert.equal(show({ surface: 'share', loading: true }), false)
  assert.equal(made.canvasSurface({ embedded: true }), 'embed')
  assert.equal(made.canvasSurface({}), 'share')
})

test('Cloud always shows it; a self-hosted server shows it until its administrator hides it (owner decision 2026-12-11)', () => {
  assert.deepEqual(made.madeWithPolicy({ cloud: true, hidden: true }), { enabled: true, canHide: false })
  assert.deepEqual(made.madeWithPolicy({ cloud: true }), { enabled: true, canHide: false })
  assert.deepEqual(made.madeWithPolicy({ cloud: false }), { enabled: true, canHide: true }, 'on by default on a self-hosted server')
  assert.deepEqual(made.madeWithPolicy({ cloud: false, hidden: true }), { enabled: false, canHide: true }, 'hidden by the administrator')
  assert.deepEqual(made.madeWithPolicy({ cloud: false, hidden: false }), { enabled: true, canHide: true }, 'shown again')
  assert.deepEqual(made.madeWithPolicy({ cloud: false, hidden: 'no' }), { enabled: true, canHide: true }, 'only true hides it')
})

function memoryRows(start = null) {
  let row = start
  let reads = 0
  return {
    rows: { read: async () => { reads += 1; return row }, write: async (fields) => { row = { ...(row || {}), ...fields } } },
    get row() { return row },
    get reads() { return reads },
  }
}
const admins = (ids) => async (userId) => ids.includes(userId)

test('the server: Cloud refuses to hide it, whoever asks', async () => {
  const store = memoryRows({ hidden: true })
  const service = createMadeWith({ cloud: true, rows: store.rows, isServerAdmin: admins(['root']) })
  assert.deepEqual(await service.status('root'), { enabled: true }, 'a stored row means nothing on Cloud')
  await assert.rejects(service.setHidden('root', true), (error) => error instanceof MadeWithError && error.code === 'cloud')
  assert.equal(store.row.hidden, true, 'nothing written')
})

test('the server: a self-hosted administrator hides and shows it; members, guests and the signed-out cannot', async () => {
  const store = memoryRows()
  let clock = 1_000
  const service = createMadeWith({ cloud: false, rows: store.rows, isServerAdmin: admins(['root']), now: () => clock })
  assert.deepEqual(await service.status(null), { enabled: true }, 'on by default (no row: a fresh install shows it)')
  assert.deepEqual(await service.status('root'), { enabled: true, canHide: true }, 'the administrator learns it can be hidden')
  assert.deepEqual(await service.status('member'), { enabled: true }, 'a member does not')
  for (const who of [null, 'member', 'guest'])
    await assert.rejects(service.setHidden(who, true), (error) => error.code === 'forbidden', String(who))
  assert.equal(store.row, null, 'nothing written')
  await assert.rejects(service.setHidden('root', 'yes'), (error) => error.code === 'bad_request')
  assert.deepEqual(await service.setHidden('root', true), { enabled: false, canHide: true })
  assert.equal(store.row.hidden, true)
  assert.equal(store.row.by, 'root')
  assert.deepEqual(await service.status(null), { enabled: false }, 'every shared page now leaves it off')
  await service.setHidden('root', false)
  assert.deepEqual(await service.status(null), { enabled: true })
})

test('the server: an install that never chose keeps it on (no row, or a stored hidden: false); one hidden before stays hidden', async () => {
  const fresh = createMadeWith({ cloud: false, rows: memoryRows().rows, isServerAdmin: admins([]) })
  assert.deepEqual(await fresh.status(null), { enabled: true }, 'an existing install never loses the mark silently')
  const on = createMadeWith({ cloud: false, rows: memoryRows({ hidden: false }).rows, isServerAdmin: admins([]) })
  assert.deepEqual(await on.status(null), { enabled: true })
  const off = createMadeWith({ cloud: false, rows: memoryRows({ hidden: true }).rows, isServerAdmin: admins([]) })
  assert.deepEqual(await off.status(null), { enabled: false })
})

test('the server: status reads the row at most once per 30 seconds (every shared page asks)', async () => {
  const store = memoryRows({ hidden: true })
  let clock = 0
  const service = createMadeWith({ cloud: false, rows: store.rows, isServerAdmin: admins([]), now: () => clock })
  for (let i = 0; i < 5; i += 1) await service.status(null)
  assert.equal(store.reads, 1)
  clock += 30_001
  await service.status(null)
  assert.equal(store.reads, 2)
})

test('the server: an unreadable row is the default (on, self-hosted or Cloud)', async () => {
  const down = { read: async () => { throw new Error('down') }, write: async () => {} }
  assert.deepEqual(await createMadeWith({ cloud: false, rows: down, isServerAdmin: admins([]) }).status(null), { enabled: true })
  assert.deepEqual(await createMadeWith({ cloud: true, rows: down, isServerAdmin: admins([]) }).status(null), { enabled: true })
})

test('the admin copy (self-host only) says nothing about money', () => {
  for (const words of Object.values(made.MADE_WITH_ADMIN)) assert.doesNotMatch(words, NO_MONEY)
  assert.doesNotMatch(read('imports/ui/pages/admin/MadeWithCard.jsx'), NO_MONEY)
})

test('the mark: a link to /new, the whole tab in a frame, rel noopener, with the words and an accessible name', () => {
  const src = read('imports/ui/components/MadeWithSlatebox.jsx')
  assert.match(src, /href=\{madeWithHref\(surface, \{ cloud: isCloudEdition\(Meteor\.settings\) \}\)\} target=\{target\} rel="noopener"/)
  assert.match(src, /const target = madeWithTarget\(framed\)/)
  assert.match(src, /useState\(\(\) => inFrame\(\)\)/)
  assert.match(src, /aria-label=\{MADE_WITH_LABEL\}/)
  assert.match(src, /\{MADE_WITH_TEXT\}/)
  assert.match(src, /enabled !== true\) return null/, 'drawn only once the server says it is on')
  assert.match(src, /\(answer\) => answer\?\.enabled === true,\n\s+\(\) => \{ asked = null; return false \},/, 'only an answer that says on draws it; a failed ask leaves it off')
  assert.match(src, /dark \?/, 'its own light and dark colors')
  assert.match(src, /'@media print': \{ display: 'none' \}/, 'never on a print or a PDF made by printing')
  assert.match(src, /\{copyTo && !one && \(/, 'Copy this only where the surface hands in a copy address')
  // one chip (a phone's player): with a copy address, a single link to the copy that still says Made with Slatebox
  assert.match(src, /\{one && copyTo \? \(\n\s+<Box component="a" href=\{copyTo\}/)
  assert.match(src, /export const MADE_WITH_COPY_TEXT = 'Made with Slatebox · Copy this'/)
  assert.match(src, /data-made-with-copy=\{surface\}/)
})

test('every shared surface draws it', () => {
  const canvas = read('imports/ui/pages/Canvas.jsx')
  assert.match(canvas, /<MadeWithSlatebox surface=\{madeWithSurface\} show=\{madeWithShown\}/)
  assert.match(canvas, /isOwner: Boolean\(viewer\.userId && viewer\.userId === /, 'the canvas knows its owner')
  assert.match(canvas, /sameTeam: Boolean\(viewer\.orgId && viewer\.orgId === slateOrgId\.current\)/, 'and the team')
  assert.match(canvas, /canvasSurface\(\{ embedded: embeddedView \}\)/)
  const published = read('imports/ui/components/PresentPublishedSlate.jsx')
  assert.match(published, /<MadeWithSlatebox surface=\{curPresentation\.isEmbedded \? 'embed' : 'present'\}/)
  // Restated (2026-12-22): a shared link's player keeps the one chip on a wide screen too (oneAsk).
  assert.match(published, /copyTo=\{copyTo\} copyLabel=\{copyLabel\} one=\{phone \|\| \(oneAsk && Boolean\(copyTo\) && 'small'\)\} \/>/, 'a library deck has Copy this beside it (one chip on a phone)')
  assert.match(published, /oneAsk = false/)
  assert.match(published, /show=\{Boolean\(published\) && \(askShown \|\| onePage\)\}/, 'on a phone only from step 3 or at the end, and at once on a design of one page, which has no steps')
  assert.doesNotMatch(published, /Built with/, 'one mark, not two')
  assert.match(read('imports/ui/components/presentations/FollowPresentation.jsx'), /<MadeWithSlatebox surface="follow" show=\{madeWith\}/)
  assert.match(read('imports/ui/pages/LibraryItem.jsx'), /<MadeWithSlatebox surface="library"/)
  assert.match(read('imports/ui/pages/LibrarySlateView.jsx'), /\{content && <MadeWithSlatebox surface="library" \/>\}/, 'the full view too')
  const player = read('imports/ui/components/learn/CourseSlatePlayer.jsx')
  assert.match(player, /const madeWithShown = Boolean\(mounted && !failed && !state\.item\.byYou\)/, 'a course, for everyone but its author')
  // in its corner, or in the foot of the end card while that shows (never under a card), and never beside the guest's ask
  assert.match(player, /<MadeWithSlatebox surface="course" show=\{madeWithShown && !covered && !guestAsk && !\(chipOnTop && \(claimSaid \|\| looking \|\| pill\)\)\} zIndex=\{\{ xs: 'appBar', sm: 5 \}\}/)
  assert.match(player, /<MadeWithSlatebox surface="course" placement="inline" show=\{madeWithShown\} \/>/)
  assert.match(read('server/learn/enrollments.mjs'), /item\.authorId === learner\.userId && \{ byYou: true \}/, 'the player learns who wrote it')
  assert.match(read('imports/ui/pages/AdminTools.jsx'), /<MadeWithCard \/>/)
  assert.match(read('server/main.js'), /import '\.\/made-with\/meteor'/)
  assert.match(read('server/attestations/meteor.js'), /madeWith: \(\) => madeWith\.status\(\)\.then\(\(answer\) => answer\?\.enabled === true\)/)
  assert.match(read('server/rooms/meteor.js'), /madeWith: \(\) => madeWith\.status\(\)\.then\(\(answer\) => answer\?\.enabled === true\)/)
  const constants = read('imports/api/common/constants.js')
  assert.match(constants, /madeWith: \{\s+status: 'madeWith\.status',\s+setHidden: 'madeWith\.setHidden',/)
})

test('a library deck\'s Copy this: its page\'s ?copy=1 (Open a copy), never for a course or no item', async () => {
  const src = read('imports/ui/pages/Present.jsx')
  assert.match(src, /export const libraryCopyPath = \(item\) => \(item && item\.kind !== 'course' \? `\/library\/\$\{encodeURIComponent\(item\.slug \|\| item\.id\)\}\?copy=1` : null\)/)
  assert.match(src, /copyTo=\{libraryCopyPath\(libraryItem\)\}/)
})

test('the presenter\'s own player (PresentSlate) has no mark: it is the owner\'s view', () => {
  assert.doesNotMatch(read('imports/ui/components/PresentSlate.jsx'), /MadeWithSlatebox/)
})

test('a self-hosted server\'s own embed page (/embed/<shareId>) has the mark in a strip under the picture, unless hidden', () => {
  const strip = made.madeWithStripHtml('embed')
  assert.match(strip, /href="https:\/\/app\.slatebox\.com\/new\?ref=made-with&amp;from=embed"/, 'a self-hosted server: Slatebox Cloud')
  assert.match(strip, /target="_top" rel="noopener"/, 'an embed opens the whole tab, not the small frame')
  assert.match(strip, />Made with Slatebox · Make your own<\/a>/)
  assert.match(made.MADE_WITH_STRIP_STYLE, /prefers-color-scheme:dark/, 'readable in light and dark')
  const hooks = read('server/apiHooks.js')
  assert.match(hooks, /const mark = \(await madeWith\.status\(\)\.catch\(\(\) => \(\{ enabled: false \}\)\)\)\.enabled/, 'a failed status call leaves it off')
  assert.match(hooks, /calc\(100vh - \$\{MADE_WITH_STRIP_PX\}px\)/, 'the picture leaves the strip its room: the mark covers none of it')
  assert.match(hooks, /\$\{mark \? madeWithStripHtml\('embed'\) : ''\}/)
})

test('the server-drawn link escapes and keeps only known surfaces', () => {
  const link = made.madeWithLinkHtml('room')
  assert.match(link, /^<a href="\/new\?ref=made-with&amp;from=room" target="_blank" rel="noopener" aria-label="Made with Slatebox\. Make your own slate\." data-made-with="room">Made with Slatebox · Make your own<\/a>$/)
  assert.match(made.madeWithLinkHtml('"><img>'), /from=share" target="_blank"/)
  assert.doesNotMatch(made.madeWithLinkHtml('"><img>'), /<img>/)
  assert.match(made.madeWithLinkHtml('embed', { target: '_top' }), /target="_top"/)
  assert.match(made.madeWithLinkHtml('embed', { target: 'javascript:' }), /target="_blank"/)
})

const certificate = (over = {}) => ({
  kind: 'certificate', certificateId: 'c1', verifyUrl: 'https://app.example/verify/c1', issuedAt: '2026-12-01T00:00:00Z', issuer: 'Slatebox',
  learner: { name: 'Ada' }, course: { projectId: 'lib:intro-to-maps', title: 'Intro to maps', version: 3 }, badge: { name: 'Map reader' },
  score: { score: 3, max: 3, percent: 100 }, badgeUrls: { svg: '/b.svg', png: '/b.png' }, linkedInUrl: 'https://www.linkedin.com/profile/add?x=1',
  ...over,
})

test('a certificate\'s page: Take this course and the mark for whoever checks it', () => {
  assert.equal(takeCoursePath(certificate()), '/library/intro-to-maps?ref=made-with&from=certificate')
  assert.equal(takeCoursePath(certificate({ course: { projectId: 'p123', title: 'A project course' } })), null, 'a project\'s course has no public page')
  const on = certificateFoot(certificate(), { madeWith: true })
  assert.match(on, /<a id="take-course" href="\/library\/intro-to-maps\?ref=made-with&amp;from=certificate" rel="noopener">Take this course<\/a>/)
  assert.match(on, /<a href="\/new\?ref=made-with&amp;from=certificate" target="_blank" rel="noopener"/)
  const off = certificateFoot(certificate(), { madeWith: false })
  assert.match(off, /Take this course/)
  assert.doesNotMatch(off, /data-made-with/, 'a self-hosted server whose administrator hid it')
  assert.equal(certificateFoot(certificate({ revoked: true }), { madeWith: true }), '', 'never on a revoked certificate')
  assert.equal(certificateFoot(certificate({ course: { projectId: 'p1' } }), { madeWith: false }), '')
  const page = certificatePage(certificate(), { nonce: 'n', madeWith: true })
  assert.match(page, /<p id="made-with" class="made-with">/)
  assert.match(page, /\.made-with a \{ display: inline-block; padding: \.5rem 0; \}/, 'a finger-sized target')
  assert.doesNotMatch(certificatePage(certificate(), { nonce: 'n' }), /data-made-with=/, 'off unless the server says on')
})

test('a certificate\'s Add to LinkedIn: the profile address with its certUrl back to the verify page', () => {
  const view = certificate({ expiresAt: '2027-12-01T00:00:00Z' })
  const url = new URL(linkedInAddUrl(view, { organizationId: '10812745' }))
  assert.equal(url.origin + url.pathname, 'https://www.linkedin.com/profile/add')
  assert.equal(url.searchParams.get('startTask'), 'CERTIFICATION_NAME')
  assert.equal(url.searchParams.get('certUrl'), 'https://app.example/verify/c1')
  assert.equal(url.searchParams.get('certId'), 'c1')
  assert.equal(url.searchParams.get('name'), 'Map reader')
  assert.equal(url.searchParams.get('organizationId'), '10812745')
  assert.equal(url.searchParams.get('issueYear'), '2026')
  assert.equal(url.searchParams.get('issueMonth'), '12')
  assert.equal(linkedInFields(url.href).find((f) => f.key === 'url').value, 'https://app.example/verify/c1')
  const page = certificatePage({ ...view, linkedInUrl: url.href }, { nonce: 'n' })
  assert.match(page, /<a id="linkedin" href="https:\/\/www\.linkedin\.com\/profile\/add\?[^"]*certUrl=https%3A%2F%2Fapp\.example%2Fverify%2Fc1/)
  assert.match(page, /id="share-linkedin"/, 'and Share on LinkedIn')
  assert.match(page, /id="share-x"/, 'and Post on X')
})

test('Join by phone: the mark at the page\'s foot when this server shows it, a path on this server only', () => {
  const on = phonePage({ nonce: 'n', script: '', madeWith: true })
  assert.match(on, /<p class="made-with"><a href="\/new\?ref=made-with&amp;from=room" target="_blank" rel="noopener"/)
  assert.doesNotMatch(on.replace(/https?:\/\/[^"\s]*w3\.org[^"\s]*/g, ''), /href="https?:/, 'no other origin')
  assert.doesNotMatch(phonePage({ nonce: 'n', script: '' }), /data-made-with/, 'off unless the caller says this server shows it')
  const src = read('server/rooms/phone-page.mjs')
  assert.match(src, /const mark = await Promise\.resolve\(\)\.then\(madeWith\)\.then\(\(shown\) => shown === true, \(\) => false\)/, 'a failed read leaves it off')
})

test('the funnel counts it: source made-with, campaign the surface it was pressed on', () => {
  for (const surface of made.MADE_WITH_SURFACES) {
    const url = new URL(made.madeWithHref(surface), ORIGIN)
    assert.deepEqual(sourceFromLocation({ search: url.search, path: url.pathname }), { source: 'made-with', campaign: surface, tagged: true })
  }
  assert.deepEqual(sourceFromLocation({ search: '?ref=made-with&from=nope', path: '/new' }), { source: 'made-with', campaign: null, tagged: true }, 'an unknown surface is no campaign')
  assert.deepEqual(sourceFromLocation({ search: '?ref=made-with&from=share&utm_campaign=launch', path: '/new' }).campaign, 'launch', 'utm_campaign still wins')
  assert.equal(sourceFromLocation({ search: '?ref=hn&from=share', path: '/new' }).campaign, null, 'from means nothing on another tag')
  const take = new URL(takeCoursePath(certificate()), ORIGIN)
  assert.deepEqual(sourceFromLocation({ search: take.search, path: take.pathname }), { source: 'made-with', campaign: 'certificate', tagged: true })
})

test('the found-us card starts with "A shared slate or invite" for someone the mark brought', () => {
  assert.deepEqual([...FOUND_US_SHARED_REFS], [made.MADE_WITH_REF])
  assert.equal(foundUsGuess('made-with'), 'shared')
  assert.equal(foundUsGuess('Made-With'), 'shared')
  assert.equal(foundUsGuess('hn'), 'hn', 'the launch guesses are unchanged')
  assert.equal(foundUsGuess('direct'), null)
})

test('the readout (admin.growth live.madeWith, the launch watch): counts by surface, today and the week, made-with only', () => {
  const now = Date.parse('2026-12-11T15:00:00Z')
  const rows = [
    { day: '2026-12-11', source: 'made-with', campaign: 'share', step: 'landing', n: 4 },
    { day: '2026-12-11', source: 'made-with', campaign: 'share', step: 'signup', n: 1 },
    { day: '2026-12-11', source: 'made-with', campaign: 'present', step: 'landing', n: 2 },
    { day: '2026-12-08', source: 'made-with', campaign: 'certificate', step: 'visit', n: 3 },
    { day: '2026-12-01', source: 'made-with', campaign: 'share', step: 'landing', n: 50 },
    { day: '2026-12-11', source: 'hn', campaign: 'share', step: 'landing', n: 9 },
    { day: '2026-12-11', source: 'made-with', campaign: null, step: 'slate', n: 1 },
    { day: '2026-12-11', source: 'made-with', campaign: 'share', step: 'agent', n: 7 },
  ]
  const out = madeWithReadout(rows, { now })
  assert.deepEqual(out.today, {
    landing: 6, visit: 0, slate: 1, signup: 1, share: 0,
    bySurface: {
      share: { landing: 4, visit: 0, slate: 0, signup: 1, share: 0 },
      present: { landing: 2, visit: 0, slate: 0, signup: 0, share: 0 },
      other: { landing: 0, visit: 0, slate: 1, signup: 0, share: 0 },
    },
  })
  assert.equal(out.week.landing, 6)
  assert.equal(out.week.visit, 3)
  assert.deepEqual(out.week.bySurface.certificate, { landing: 0, visit: 3, slate: 0, signup: 0, share: 0 })
  assert.deepEqual(madeWithReadout([], { now }).today, { landing: 0, visit: 0, slate: 0, signup: 0, share: 0, bySurface: {} })
  assert.match(read('server/growth/meteor.js'), /if \(live\) live\.madeWith = madeWithReadout\(rows, \{ now \}\)/, 'beside the live numbers the launch watch reads')
})

// posture 2026-12-11, edges B14: a framed library play's "Create your own" navigated the iframe.
test('a presentation\'s end link opens the whole tab from inside another site\'s frame', () => {
  assert.deepEqual(made.frameLinkProps(true), { target: '_top', rel: 'noopener' })
  assert.deepEqual(made.frameLinkProps(false), {})
  const top = {}
  assert.equal(made.inFrame({ self: {}, top }), true)
  assert.equal(made.inFrame({ self: top, top }), false)
  const present = readFileSync(new URL('../web/app/imports/ui/components/presentations/BasePresent.jsx', import.meta.url), 'utf8')
  assert.match(present, /href=\{baseUrl\}\n\s+\{\.\.\.frameLinkProps\(inFrame\(\)\)\}/)
})
