// The paper of the place somebody writes from, for a page they gave no size: Letter or A4 (imports/api/common/design/paper.mjs).
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import './fixtures/studio-on.mjs'
import { paperHere, paperOfPlace } from '../web/app/imports/api/common/design/paper.mjs'
import { designOf, pageLines } from '../web/app/imports/api/common/design/request.mjs'
import { createDesigns, designContext } from '../web/app/server/exec/design-draft.mjs'
import { designSlateContent } from '../web/app/server/first-slate-design.mjs'
import { kindById, readyAsk } from '../web/app/server/design/ready/kinds.mjs'
import { pageOf } from '../web/app/server/design/ready/gallery.mjs'
import { servedBy } from '../web/app/server/design/ready/make.mjs'

const NOW = new Date('2026-12-27T12:00:00Z')
const said = (label, text, paper) => designContext(designOf([label]), text, null, NOW, [], null, paper).page.said
const ready = (text, paper) => servedBy(designContext({ ...designOf(['design']), ...readyAsk(text, { open: true }) }, text, null, NOW, [], null, paper))?.page.said

test('the first language a browser names tells the paper; American English says nothing certain', () => {
  const want = { 'en-GB,en;q=0.9': 'a4', 'es-ES': 'a4', 'es-MX,es;q=0.9': 'letter', 'fr-CA': 'letter', 'fr-FR,fr;q=0.8,en-US;q=0.5': 'a4', 'de,en-US;q=0.7,en;q=0.3': 'a4', 'pt-BR': 'a4', 'zh-Hans-CN': 'a4', 'en-AU': 'a4', 'fil-PH': 'letter', 'en-US,en;q=0.9': null, en: null, 'es-419': null, '*': null, '': null, 'x y z': null, 'en_GB': null }
  for (const [header, paper] of Object.entries(want)) assert.equal(paperOfPlace(header), paper, header)
  for (const nothing of [undefined, null, 7, 'a'.repeat(9000)]) assert.equal(paperOfPlace(nothing), null)
  assert.equal(paperHere({ httpHeaders: { 'accept-language': 'en-GB' } }), 'a4')
  assert.equal(paperHere(null), null)
})
test('a page the agent draws freely lies on that paper, either way up, and a size they name counts', () => {
  for (const label of ['menu', 'flyer', 'poster', 'sign']) { assert.equal(said(label, `a ${label} for the Friday market`, 'a4'), 'A4', label); for (const paper of [null, 'letter']) assert.equal(said(label, `a ${label} for the Friday market`, paper), '8.5 x 11 inches', label) }
  assert.equal(said('certificate', 'a certificate for Bo', 'a4'), 'A4, wide')
  assert.equal(said('certificate', 'a certificate for Bo', null), '11 x 8.5 inches')
  assert.equal(said('flyer', 'a landscape flyer for the market', 'a4'), 'A4, wide')
  assert.equal(said('business card', 'a business card for Bo Lind', 'a4'), '85 x 55 mm')
  assert.equal(said('flyer', 'a letter size flyer for the market', 'a4'), '8.5 x 11 inches')
  assert.equal(said('flyer', 'an A4 flyer for the market', 'letter'), 'A4')
  for (const [label, page] of [['story', '1080 x 1920 px'], ['invitation', '5 x 7 inches'], ['place card', '3.5 x 2 inches']]) assert.equal(said(label, `a ${label} for Bo`, 'a4'), page)
  const { pages } = designContext(designOf(['flyer', 'story']), 'a flyer and a story for the market', null, NOW, [], null, 'a4')
  assert.deepEqual(pages.map((page) => page.said), ['A4', '1080 x 1920 px'])
})
test('the agent reads the pages of that paper before it names a design', () => {
  assert.match(pageLines('a4'), /794 x 1123 \(A4\): menu, flyer, poster, sign/)
  assert.match(pageLines('a4'), /1123 x 794 \(A4, wide\): certificate/)
  assert.doesNotMatch(pageLines('a4'), /8\.5 x 11/)
  assert.equal(pageLines('letter'), pageLines())
  assert.match(pageLines(), /816 x 1056 \(8\.5 x 11 inches\): menu, flyer, poster, sign/)
  const designs = createDesigns({ message: 'something for our market', paper: 'a4', now: NOW })
  assert.deepEqual([designs.paper, designs.read(['flyer']).page.said], ['a4', 'A4'])
})
test('a finished page: by the place first, by the language they write in when the place is not certain', () => {
  const table = [['a resume for a nurse', 'a4', 'A4'], ['a resume for a nurse', null, '8.5 x 11 inches'], ['a certificate for Bo', 'a4', 'A4, wide'], ['a business card for Bo Lind', 'a4', '85 x 55 mm'], ['Urkunde für Jonas Weber', null, 'A4, wide'], ['Urkunde für Jonas Weber', 'letter', '11 x 8.5 inches'], ['a letter size resume for a nurse', 'a4', '8.5 x 11 inches']]
  for (const [text, paper, page] of table) assert.equal(ready(text, paper), page, `${text}, ${paper}`)
  assert.equal(kindById('resume').page, 'letter')
})
test('a finished page picked on the start page opens on that paper', async () => {
  for (const [template, kind, a4, usual] of [['resume/ledger', 'resume', 'A4', '8.5 x 11 inches'], ['certificate/first-prize', 'certificate', 'A4, wide', '11 x 8.5 inches']]) for (const [paper, page] of [['a4', a4], ['letter', usual], [null, usual]]) assert.equal((await pageOf({ template, kind, words: '', paper, now: NOW })).record.page.said, page, `${template} ${paper}`)
  assert.equal((await pageOf({ template: 'resume/ledger', kind: 'resume', size: 'letter', paper: 'a4', now: NOW })).record.page.said, '8.5 x 11 inches')
  const { nodes } = await designSlateContent({ make: 'resume', starter: 'resume/ledger', paper: 'a4', now: NOW })
  assert.ok(nodes.some(({ options }) => Math.round(options.width) === 794 && Math.round(options.height) === 1123))
})
test('every way to a new page asks for the paper of the place', () => {
  const read = (file) => readFileSync(new URL(`../web/app/server/methods/${file}`, import.meta.url), 'utf8')
  assert.equal(read('canvas-conversation.js').match(/paperHere\(this\.connection\)/g).length, 3)
  assert.match(read('first-slate.js'), /paper: paperHere\(this\.connection\)/)
})
