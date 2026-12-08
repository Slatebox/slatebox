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
import { MAKE_INFOGRAPHIC_SAY, makeYourOwnFor, nextStepsFor } from '../web/app/imports/ui/components/library/libraryNext.mjs'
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
