// Corpus audit 2026-12-08 (infographics): every built-in compiles clean; no link badge in a footer sits over words
// (the sources footer had arrows over its citations and cut the last one off); every built-in ends with next steps
// that lead to other items and to making one of your own; view-only library slates never announce "Node added".
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { LIBRARY_INFOGRAPHICS } from '../web/app/imports/api/common/library-infographics/index.mjs'
import { INFOGRAPHIC_RELATED } from '../web/app/imports/api/common/library-infographics/related.mjs'
import { infographicShowcaseContent } from '../web/app/server/library/infographic-showcase.mjs'
import { MAKE_INFOGRAPHIC_SAY, makeYourOwnFor, nextStepsFor } from '../web/app/imports/ui/components/library/nextSteps.mjs'
import { linkedWords } from '../web/app/imports/api/common/first-slate-route.mjs'

const app = (path) => readFileSync(new URL('../web/app/' + path, import.meta.url), 'utf8')
const overlaps = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y

for (const entry of LIBRARY_INFOGRAPHICS) {
  test(`${entry.slug}: compiles; no footer link badge over any words`, () => {
    const { slate } = infographicShowcaseContent(entry, applyPlanToJSON, { origin: 'https://app.slatebox.com' })
    const nodes = slate.nodes.map((n) => n.options)
    const words = nodes.filter((o) => String(o.text || '').trim())
    for (const o of nodes.filter((n) => n.link?.data && /footer/.test(n.id))) {
      // the engine's badge: radius 12, 4 in from the note's top right
      const badge = { x: o.xPos + o.width - 28, y: o.yPos + 4, w: 24, h: 24 }
      for (const t of words) {
        if (t === o) continue
        const box = { x: t.xPos + 7, y: t.yPos + 7, w: t.width - 14, h: t.height - 14 }
        assert.ok(!overlaps(badge, box), `${o.id}'s badge sits over ${t.id} ("${t.text}")`)
      }
    }
    // linked footer notes never overlap one another
    const linked = nodes.filter((n) => /footer--(cite|credit)/.test(n.id))
    for (let i = 0; i < linked.length; i++) for (let j = i + 1; j < linked.length; j++) {
      const a = linked[i]; const b = linked[j]
      assert.ok(!overlaps({ x: a.xPos, y: a.yPos + 7, w: a.width, h: a.height - 14 }, { x: b.xPos, y: b.yPos + 7, w: b.width, h: b.height - 14 }), `${a.id} overlaps ${b.id}`)
    }
  })
}

test('every built-in infographic ends with next steps to other items, and Make your own', () => {
  const slugs = new Set(LIBRARY_INFOGRAPHICS.map((e) => e.slug))
  for (const entry of LIBRARY_INFOGRAPHICS) {
    const item = { slug: entry.slug, kind: 'slate', format: 'infographic' }
    const steps = nextStepsFor(item)
    assert.ok(steps.length >= 2, `${entry.slug} has next steps`)
    assert.ok(steps.every((s) => s.key !== entry.slug), 'never itself')
    for (const s of steps) assert.ok(s.to ? /^\/library\/[a-z0-9-]+$/.test(s.to) : /^https:\/\/slatebox\.com\//.test(s.href))
    assert.ok(makeYourOwnFor(item), `${entry.slug} offers Make your own`)
  }
  for (const slug of Object.keys(INFOGRAPHIC_RELATED)) assert.ok(slugs.has(slug), `${slug} is a built-in`)
  // infographic links point at built-in infographics that exist
  for (const list of Object.values(INFOGRAPHIC_RELATED)) for (const s of list) if (s.kind === 'infographic') assert.ok(slugs.has(s.slug), s.slug)
  // Make your own fills the start page's field, ready to finish
  const make = makeYourOwnFor({ slug: 'x', kind: 'slate', format: 'infographic' })
  assert.equal(linkedWords(make.to.slice(make.to.indexOf('?'))), MAKE_INFOGRAPHIC_SAY)
  assert.equal(makeYourOwnFor({ slug: 'x', kind: 'slate' }), null)
  assert.deepEqual(nextStepsFor({ slug: 'not-a-built-in', kind: 'slate' }), [])
})

test('the item page ends with next steps, puts an infographic’s action first on a phone, and its live slate is silent', () => {
  const page = app('imports/ui/pages/LibraryItem.jsx')
  assert.match(page, /<LibraryNextSteps item=\{item\} \/>/)
  assert.match(page, /data-library-phone-actions/)
  assert.match(page, /data-library-play-top/)
  const live = app('imports/ui/components/library/LibraryLiveSlate.jsx')
  assert.match(live, /engine\.announce = \(\) => \{\}/)
})

test('the corpus wave links its new items to each other (teachers, agents, retros), not only to older ones', async () => {
  const { LIBRARY_COURSE_RELATED } = await import('../web/app/imports/api/common/learn/library-courses/related.mjs')
  const { presentationNext } = await import('../web/app/imports/api/common/library-decks/listing.mjs')
  const slugs = (list) => list.map((e) => e.slug).filter(Boolean)
  assert.deepEqual(slugs(INFOGRAPHIC_RELATED['blooms-taxonomy-revised']), ['retrieval-practice-in-10-minutes', 'formative-assessment-in-10-minutes', 'check-before-you-share'])
  assert.equal(slugs(INFOGRAPHIC_RELATED['agent-workflow-patterns'])[0], 'agents-on-your-canvas')
  assert.ok(slugs(INFOGRAPHIC_RELATED['retro-formats-at-a-glance']).includes('running-a-team-retrospective'))
  assert.ok(slugs(LIBRARY_COURSE_RELATED['check-before-you-share']).includes('blooms-taxonomy-revised'))
  assert.equal(slugs(LIBRARY_COURSE_RELATED['agents-on-your-canvas'])[0], 'agent-workflow-patterns')
  for (const deck of ['retrieval-practice-in-10-minutes', 'formative-assessment-in-10-minutes']) {
    assert.ok(slugs(presentationNext(deck)).includes('blooms-taxonomy-revised'), deck)
    assert.ok(slugs(presentationNext(deck)).includes('check-before-you-share'), deck)
  }
})

test('each infographic is a unique, layered illustration with editable text across the drawing', () => {
  const seen = new Set()
  for (const entry of LIBRARY_INFOGRAPHICS) {
    const { slate } = infographicShowcaseContent(entry, applyPlanToJSON, { origin: 'https://app.slatebox.com' })
    const notes = slate.nodes.map(n => n.options)
    const illustrations = notes.filter(o => o.sbRole === 'art' && o.artwork?.fit === 'meet' && o.svgContent)
    const diagram = illustrations.filter(o => o.sbPart.slot === 'art')
    const hero = entry.content.sections.find(s => s.kind === 'hero')
    assert.ok(diagram.length >= 3, entry.slug)
    assert.equal(diagram.length, hero.data.pieces.length)
    const drawing = diagram.map(n => n.svgContent).join('')
    assert.ok(!seen.has(drawing), entry.slug)
    seen.add(drawing)
    for (const o of diagram) {
      assert.doesNotMatch(o.svgContent, /<(text|image|foreignObject|script)\b/i)
      assert.ok(o.xPos >= 0 && o.xPos + o.width <= 1080 && o.yPos >= 0 && o.yPos + o.height <= 1214, entry.slug)
      assert.ok(!o.groupId && !o.isLocked)
    }
    const labels = notes.filter(o => o.sbPart?.slot === 'key' && o.text)
    assert.ok(labels.length >= 12 && labels.every(n => !n.groupId && !n.isLocked), entry.slug)
    assert.equal(labels.length, hero.data.labels.length)
    assert.ok(notes.length < 50, entry.slug)
    for (const y of [0, 400, 800]) assert.ok(labels.some(o => o.yPos >= y && o.yPos < y+400), entry.slug)
    assert.ok(labels.some(o => o.cite), entry.slug)
  }
})

test('each gallery copy allows moving a vector and editing a caption without shifting their neighbors', () => {
  for (const entry of LIBRARY_INFOGRAPHICS) {
    const { slate } = infographicShowcaseContent(entry, applyPlanToJSON)
    const nodes = slate.nodes.map(n => n.options)
    const art = nodes.find(o => o.sbPart?.slot === 'art' && o.width < 1000)
    const caption = nodes.find(o => o.sbPart?.slot === 'key' && !o.cite)
    const before = nodes.map(o => [o.id, o.xPos, o.yPos, o.text, o.svgContent])
    const result = applyPlanToJSON(slate, { message: 'Edit the poster', operations: [
      { kind: 'update_nodes', target: { ids: [art.id] }, changes: { x: art.xPos + 10 } },
      { kind: 'update_nodes', target: { ids: [caption.id] }, changes: { text: 'New caption' } },
    ] }, { requireMatches: true }).slate
    assert.deepEqual(result.nodes.map(({ options: o }) => [o.id, o.xPos, o.yPos, o.text, o.svgContent]),
      before.map(([id, x, y, text, svg]) => [id, x + (id === art.id ? 10 : 0), y, id === caption.id ? 'New caption' : text, svg]), entry.slug)
  }
})
