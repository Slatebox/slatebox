// The title band beside a hero (PROD un-hide walk 2026-12-07): the rag-vs-fine-tuning subtitle "... ahead of time."
// ran under the hero picture. Its note ended 17px before the picture, and the canvas draws words it wrapped before the
// web font landed wider than they were measured. A subtitle with a hero on its right now keeps a clear gutter
// (chrome.mjs HERO_CLEAR), checked on all 14 built-ins as they are seeded.
import assert from 'node:assert/strict'
import test from 'node:test'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { SOURCE_INFOGRAPHICS as LIBRARY_INFOGRAPHICS } from '../web/app/imports/api/common/library-infographics/index.mjs'
import { compile } from '../web/app/imports/api/common/infographics/compile.mjs'

// Exercise the standard layouts directly. Library posters now have a
// bespoke integrated composition, but a relayout still needs this gutter.
function standardLayout(entry) {
  const compiled = compile(entry.content, { ...entry.look, background: true })
  let slate = { options: {}, nodes: [] }
  for (const plan of compiled.plans) slate = applyPlanToJSON(slate, plan, { requireMatches: false, userMessage: 'An infographic slate on its theme background' }).slate
  return { slate }
}

const CLEAR = 60 // px on a 1080 page: wider than a line of the subtitle grows when its face lands
const boxOf = (o) => ({ x: o.xPos, y: o.yPos, r: o.xPos + o.width, b: o.yPos + o.height })
const rowsMeet = (a, b) => a.y < b.b && b.y < a.b

test('no title-band words run under the hero, on any of the 16 built-ins', () => {
  assert.equal(LIBRARY_INFOGRAPHICS.length, 16)
  let beside = 0
  for (const entry of LIBRARY_INFOGRAPHICS) {
    const { slate } = standardLayout(entry)
    const notes = slate.nodes.map((n) => n.options)
    const hero = notes.filter((o) => o.sbPart?.section === 'hero').map(boxOf)
    const words = notes.filter((o) => o.sbPart?.section === 'title' && String(o.text || '').trim())
    if (!hero.length || !words.length) continue
    const picture = { x: Math.min(...hero.map((h) => h.x)), y: Math.min(...hero.map((h) => h.y)), r: Math.max(...hero.map((h) => h.r)), b: Math.max(...hero.map((h) => h.b)) }
    for (const o of words) {
      const w = boxOf(o)
      if (!rowsMeet(w, picture)) continue
      beside += 1
      // the hero on the right: every title-band note ends well before it (words that draw wider run to the right);
      // on the left, every note starts after it
      if (picture.x > w.x) assert.ok(w.r + CLEAR <= picture.x, `${entry.slug}: ${o.sbPart.slot} ends at ${w.r}, the hero starts at ${picture.x}`)
      else assert.ok(picture.r <= w.x, `${entry.slug}: ${o.sbPart.slot} starts at ${w.x}, the hero ends at ${picture.r}`)
    }
  }
  assert.ok(beside > 0, 'some standard layouts put the hero beside the title')
})

test('rag-vs-fine-tuning keeps its whole subtitle, clear of the picture', () => {
  const entry = LIBRARY_INFOGRAPHICS.find((e) => e.slug === 'rag-vs-fine-tuning')
  const { slate } = standardLayout(entry)
  const sub = slate.nodes.map((n) => n.options).find((o) => o.sbPart?.section === 'title' && o.sbPart.slot === 'subtitle')
  const hero = slate.nodes.map((n) => n.options).find((o) => o.sbPart?.section === 'hero' && o.sbPart.slot === 'panel')
  assert.match(sub.text, /ahead of time\./)
  assert.ok(sub.xPos + sub.width + CLEAR <= hero.xPos, `${sub.xPos + sub.width} vs ${hero.xPos}`)
})
