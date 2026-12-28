// Words with a character XML forbids (a soft line break pasted from PowerPoint is a vertical tab, half an emoji) never
// spoil a file: they are dropped wherever a slate is written as XML (api/common/plain-xml.mjs).
// Run: node --import ./scripts/one-engine.mjs --test scripts/plain-xml.test.mjs
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { plainXml, plainXmlText } from '../web/app/imports/api/common/plain-xml.mjs'
import { slateSvg } from '../web/app/server/common/slate-export-svg.mjs'
import { ogCardMeasure, ogCardText } from '../web/app/server/methods/presentationCard.mjs'
import { slateViewModel } from '../web/app/server/mcp/slate-view.mjs'

const sharp = createRequire(new URL('../web/app/package.json', import.meta.url))('sharp')

test('what XML forbids goes, and everything else stays: tabs, line breaks, every script, whole emoji', () => {
  assert.equal(plainXmlText('one\u000btwo\u000cthree\u0000\u0007\u001b\ufffe'), 'one two three')
  assert.equal(plainXmlText('a\ud83d b \ude80c 🚀'), 'a b c 🚀')
  const kept = 'tab\t line\n خطة 計画 👩‍👩‍👧‍👦 é'
  assert.equal(plainXmlText(kept), kept)
  assert.equal(plainXmlText(null), '')
  assert.equal(plainXml('<a b="&#11;x&#x7;y">&#233;&amp;&#xD83D;</a>'), '<a b=" xy">&#233;&amp;</a>')
})

test('the server\'s own drawing of a slate (the agents\' PNG and PDF) opens with such words in a note, a label and the slate\'s name', async () => {
  const slate = {
    shareId: 's', options: { name: 'Plan\u000bfor Q1\u0007', containerStyle: { backgroundColor: '#ffffff' } },
    nodes: [
      { options: { id: 'a', text: 'line one\u000bline two\u0001', xPos: 0, yPos: 0, width: 200, height: 90, vectorPath: 'rectangle', fontSize: 16 }, relationships: { associations: [{ id: 'l', parentId: 'a', childId: 'b', label: 'la\u000bbel' }] } },
      { options: { id: 'b', text: 'b', xPos: 400, yPos: 0, width: 200, height: 90, vectorPath: 'rectangle', fontSize: 16 }, relationships: { associations: [] } },
    ],
  }
  const svg = slateSvg(slateViewModel(slate))
  // eslint-disable-next-line no-control-regex
  assert.doesNotMatch(svg, /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/)
  assert.match(svg, /Plan for Q1/)
  const { width } = await sharp(Buffer.from(svg)).png().toBuffer({ resolveWithObject: true }).then((r) => r.info)
  assert.ok(width > 0)
  // drawn as the space it stands for, not as a box
  assert.equal(ogCardText({ text: 'a\u000bb', x: 0, y: 0, size: 10, family: 'Roboto', fill: '#000' }), ogCardText({ text: 'a b', x: 0, y: 0, size: 10, family: 'Roboto', fill: '#000' }))
  assert.equal(ogCardMeasure({ text: 'a\u0007b', size: 10, family: 'Roboto' }), ogCardMeasure({ text: 'ab', size: 10, family: 'Roboto' }))
})

test('badges, certificates and share cards open with such words too', async () => {
  const [{ badgeSvg }, { liveBadgeSvg }, { textPath }] = await Promise.all(['certificate-render', 'badge-images', 'course-og'].map((file) => import(`../web/app/server/learn/${file}.mjs`)))
  const name = 'Data\u000bbasics\u0007 \ud83d'
  for (const svg of [badgeSvg({ name, issuer: name }), liveBadgeSvg({ badge: { name }, issuer: { name }, name }, { name }), `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="40">${textPath(null, { text: name, x: 0, y: 20, size: 16, fill: '#000' })}</svg>`]) {
    assert.ok((await sharp(Buffer.from(svg)).png().toBuffer()).length > 0, svg.slice(0, 80))
  }
})
