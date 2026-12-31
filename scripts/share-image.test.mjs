// A public slate's share link (og:image) shows a picture of its board, not the generic logo: the PNG the
// editor's page uploads as the slate's preview (options.staticImage). Only a public slate's, and only a
// PNG on the app's own image store. Private and unlisted slates, and a slate with no preview yet, keep the logo.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { SHARE_IMAGE_FIELDS, publicSlate, slateShareImage, slateShareText } from '../web/app/server/common/share-image.mjs'

const store = 'https://files.example.com'
const png = `${store}/2026/11/s1_1763900000000.png`
const slate = (options) => ({ shareId: 'abc', options: { id: 's1', name: 'Hiring plan', isPublic: true, staticImage: png, ...options } })
const app = (path) => readFileSync(new URL('../web/app/' + path, import.meta.url), 'utf8')

test('a public slate shows its preview PNG; any other slate, or any other picture, does not', () => {
  assert.equal(slateShareImage(slate(), store), png)
  assert.equal(publicSlate(slate()), true)
  for (const options of [{ isPublic: false }, { isPrivate: true }, { isUnlisted: true }]) assert.equal(slateShareImage(slate(options), store), null, JSON.stringify(options))
  // Not a preview of this slate on the store: another host, http, an SVG, another slate's picture, a query.
  for (const staticImage of ['https://evil.example/2026/11/s1_1.png', 'http://files.example.com/2026/11/s1_1.png', `${store}/2026/11/s1_1.svg`,
    `${store}/2026/11/s2_1.png`, `${png}?x=1`, 'javascript:alert(1)', undefined]) {
    assert.equal(slateShareImage(slate({ staticImage }), store), null, String(staticImage))
  }
  // An install with no image store (self-host without one): the logo.
  assert.equal(slateShareImage(slate(), undefined), null)
})

test('while a board keeps a note back, only a picture that left it out is shown; answered, any picture is', () => {
  const workshop = (laneId, id = 'answer') => ({ kind: 'workshop', workshop: { version: 1, title: 'Guess', lanes: ['tray', 'yes', 'no'].map((lane) => ({ id: lane, label: lane })), cards: [{ id: 'chip', label: 'chip', laneId }],
    quiz: { mode: 'practice', tray: 'tray', questions: [{ qid: 'q', prompt: 'Well?', lanes: ['yes', 'no'], cards: ['chip'] }] },
    behaviour: { version: 1, rev: 1, rules: [{ id: 'r', kind: 'reveal', on: true, severity: 'warn', set: { by: 'p', at: '2026-12-01T00:00:00.000Z', via: 'canvas' }, after: 'answer', notes: [id] }] } } })
  const shown = (fields) => slateShareImage({ ...slate(), nodes: [], ...fields }, store)
  const main = (laneId) => ({ creative: { model: workshop(laneId) } })
  for (const previewHid of [undefined, null, [], ['other'], 'answer']) assert.equal(shown({ ...main('tray'), previewHid }), null, `hidden now, left out then: ${previewHid}`)
  assert.equal(shown({ ...main('tray'), previewHid: ['answer', 'gone'] }), png)
  for (const previewHid of [undefined, [], ['answer']]) assert.equal(shown({ ...main('yes'), previewHid }), png, 'answered')
  assert.equal(shown({ ...main('tray'), boards: { b2: { model: workshop('tray', 'more') } }, previewHid: ['answer'] }), null, 'a further board hides another')
  assert.deepEqual(Object.keys(SHARE_IMAGE_FIELDS), ['creative.model', 'boards', 'previewHid', 'pictureQuizzes', 'projectId']); assert.match(app('server/startup.js'), /'options\.staticImage': 1, \.\.\.SHARED_PICTURE_FIELDS, \.\.\.SHARE_IMAGE_FIELDS \}/)
  // the page says what its picture left out as it is drawn, and the server keeps that beside the picture, or that nothing was said
  assert.match(app('imports/ui/pages/Canvas.jsx'), /const hid = \[\.\.\.hiddenNotes\(drawing\)\][^\n]*\n[^\n]*\n[^\n]*previewFrame\([^\n]*\.filter\(\(node\) => !hid\.includes\(node\.options\?\.id\)\)\)\n\s+slatePng\(drawing,/)
})

test('the card says the slate\'s name and description; an untitled slate says nothing of its own', () => {
  assert.deepEqual(slateShareText(slate({ description: '  Q1   hires ' })), { title: 'Hiring plan', description: 'Q1 hires' })
  assert.equal(slateShareText(slate({ name: 'Untitled slate' })), null)
  assert.equal(slateShareText(slate({ isPrivate: true })), null)
})

test('the canvas page\'s head uses it for a public slate, and the editor\'s page uploads the preview of a public slate, sized for crawlers', () => {
  const startup = app('server/startup.js')
  assert.match(startup, /pathType === 'canvas'[\s\S]*?Slates\.findOneAsync\(\s*\{ shareId: slateId, 'options\.isPublic': true, 'options\.isPrivate': \{ \$ne: true \}, 'options\.isUnlisted': \{ \$ne: true \} \}/)
  assert.match(startup, /presentation\?\.imageUrl \|\|\s*boardImage \|\|\s*`\$\{appOrigin\}\/brand\/link-card\.png`/)
  assert.match(startup, /'twitter:card': 'summary_large_image'/)
  const canvas = app('imports/ui/pages/Canvas.jsx')
  // Restated: published templates are gone (33f3ad7a, the library replaced them), so the check no
  // longer names them; the test was stale on prod ee0af3f5. The rule is otherwise the same.
  assert.match(canvas, /isPublic && !isPrivate && !isUnlisted &&\s*!isEmbedded && accessLevel\.current\?\.isEditable\) \{\s*sharePreviewLater\(\)/)
  assert.doesNotMatch(canvas, /publishedTemplate/)
  assert.match(canvas, /CONSTANTS\.methods\.utils\.getCloudLink, o\.id, base64, false, false, false, true, hid\)/)
  assert.match(canvas, /const SHARE_PREVIEW_QUIET = 20_000\nconst SHARE_PREVIEW_EVERY = 5 \* 60_000/)
  // Restated 2026-12-22: pictures are drawn again by picture-worker.mjs, which never makes one larger (its own test).
  assert.match(app('server/methods/cloudLinks.js'), /drawPicture\(bytes, \{[^}]*\.\.\.\(forShare === true && \{ maxSide: 1200 \}\) \}\)/)
})
