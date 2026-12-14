// A project's Recipes tab cut its cards off at the right edge (PROD v2.13.5, 2026-12-06): "Living architecture: code ·
// Slatebox/slateb…", "Apply future updates automatically (each run st…", the body lines past the edge. A card's grid
// column took the width of its longest unbreakable line (the name, kept on one line), so every line of the card was
// that wide and the card clipped it. Here the Recipes tab itself (ProjectRecipes.jsx, rendered with MUI as the app
// does; Meteor, the router and the app's other modules stand in) is laid out in a real browser at 390, 768, 1280 and
// 1440: nothing passes a card's edge, the name wraps to
// two lines and then ends in "…" with the whole name in its tooltip, and the auto-apply words wrap beside the switch
// with "Each run stays one undo." under them. Variants: kept with the switch, Paused, the Diagrams as code keeper,
// and a draft still being set up.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/recipe-card-overflow.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import Module, { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { React, renderToStaticMarkup } from './jsx-render.mjs'
import { browserSkip } from './lib/test-skips.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const require = createRequire(import.meta.url)
let chromium = null
try { ({ chromium } = require('playwright')) } catch { chromium = null }


const REPO = 'Slatebox/slatebox-documentation-and-architecture-diagrams-monorepo'
const NOW = Date.now()
const INSTANCES = [
  { _id: 'code', name: `Living architecture: code · ${REPO}`, recipeId: 'arch', state: 'active', ownerId: 'u1', ownerName: 'Christopher-Alexander Smith', firstRunKept: true, applyMode: 'auto', lastRun: { at: new Date(NOW - 6e5), ops: 3, note: { text: `Read ${REPO}/packages/slateboxjs-engine-with-a-very-long-name/src/components/canvas` } }, nextDueAt: new Date(NOW + 3e6), tokensThisMonth: 12345 },
  { _id: 'paused', name: `Living architecture: infrastructure · ${REPO}`, recipeId: 'arch', state: 'paused', pausedReason: 'manual', ownerId: 'u1', ownerName: 'Christopher-Alexander Smith', firstRunKept: true, applyMode: 'suggest', lastRun: { at: new Date(NOW - 6e7), ops: 0 } },
  { _id: 'keeper', name: `Diagrams as code · ${REPO}`, recipeId: 'mermaid', state: 'active', companionOf: 'code', ownerId: 'u1', ownerName: 'Christopher-Alexander Smith', lastRun: { at: new Date(NOW - 6e5) }, triggers: [{ kind: 'slate_saved' }] },
  { _id: 'draft', name: `Living architecture: code · ${REPO}-draft`, recipeId: 'arch', state: 'draft', ownerId: 'u1', ownerName: 'Christopher-Alexander Smith' },
]
const CATALOG = [
  { id: 'arch', agentName: 'GitHub architect', outputs: [{ kind: 'slate', name: 'Service map' }], writes: [], triggers: [] },
  { id: 'mermaid', agentName: 'GitHub architect', writes: [{ kind: 'pull_request' }], triggers: [{ kind: 'slate_saved' }] },
]

// What Meteor and the rest of the app hand the Recipes tab, for a server render: these instances, recipes on, a computer.
const anything = () => new Proxy(function () { return null }, { get: (t, k) => (k === 'then' ? undefined : k === '__esModule' ? true : anything()), apply: () => null })
const STAND_INS = {
  'meteor/meteor': { Meteor: { userId: () => 'u1', subscribe: () => ({ ready: () => true }), callAsync: () => new Promise(() => {}) } },
  'meteor/react-meteor-data': { useTracker: (fn) => fn() },
  '/imports/ui/router': { Link: (p) => React.createElement('a', p), useLocation: () => ({ search: '' }), useNavigate: () => () => {} },
  '/imports/ui/common/usePhoneView': { default: () => false },
  '../collections': { RecipeInstances: { find: () => ({ fetch: () => INSTANCES }) }, RecipeRuns: { findOne: () => null } },
  './availability': { useCatalog: () => ({ state: 'on', recipes: CATALOG }) },
}
const REAL = /RecipeCardParts|recipesModel|install-plan|\.mjs$|node_modules/
const resolve = Module._resolveFilename
Module._resolveFilename = function (request, parent, ...rest) {
  const key = Object.keys(STAND_INS).find((k) => request === k || (k.startsWith('/') && request.endsWith(k))) || request
  const fromRecipes = parent?.filename?.includes('/enterprise/client/recipes/')
  const stand = STAND_INS[key] || key.startsWith('meteor/') || (!REAL.test(key) && ((fromRecipes && /^\.\.?\//.test(key)) || key.includes('/web/app/imports/') || (fromRecipes && key.startsWith('/'))))
  if (!stand) return resolve.call(this, request, parent, ...rest)
  const id = `/recipe-card-stand-in/${key.replace(/[/.]/g, '_')}.js`
  if (!Module._cache[id]) Object.assign(Module._cache, { [id]: Object.assign(new Module(id), { filename: id, loaded: true, exports: STAND_INS[key] ? { ...STAND_INS[key] } : anything() }) })
  return id
}
const { default: ProjectRecipes } = await import('../enterprise/client/recipes/ProjectRecipes.jsx')
Module._resolveFilename = resolve

const { AutoApplySwitch, RecipeCardFrame, AUTO_APPLY_LABEL, AUTO_APPLY_HELP } = await import('../enterprise/client/recipes/RecipeCardParts.jsx')
const h = React.createElement

function page() {
  const tab = renderToStaticMarkup(h(ProjectRecipes, { projectId: 'p1', project: {}, role: 'owner' }))
  // MUI's own styles come with the markup (emotion's server render); the page stands in for AppPage's gutters
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width"><style>
body{margin:0;font:400 16px Arial,sans-serif;line-height:1.5}main{box-sizing:border-box;padding:0 24px}
</style></head><body><main>${tab}</main></body></html>`
}

test('the card\'s parts: the name and its "runs for" line clamp at two lines with the whole text as a tooltip; the switch\'s words are short, the undo note is help under them', () => {
  const html = renderToStaticMarkup(h(RecipeCardFrame, { id: 'x', name: `Living architecture: code · ${REPO}`, subtitle: 'GitHub architect · runs for Christopher-Alexander' },
    h(AutoApplySwitch, { checked: true, onChange: () => {} })))
  assert.match(html, new RegExp(`title="Living architecture: code · ${REPO}"`))
  assert.match(html, /title="GitHub architect · runs for Christopher-Alexander"/)
  assert.equal(AUTO_APPLY_LABEL, 'Apply future updates automatically')
  assert.equal(AUTO_APPLY_HELP, 'Each run stays one undo.')
  const help = html.match(/<span[^>]*id="([^"]+)"[^>]*>Each run stays one undo\.<\/span>/)
  assert.ok(help, 'the undo note is its own line')
  assert.match(html, new RegExp(`aria-describedby="${help[1]}"`), 'the switch is described by the undo note')
})

test('ProjectRecipes draws its cards with these parts: no one-line name, no long switch label', () => {
  const src = readFileSync(`${root}enterprise/client/recipes/ProjectRecipes.jsx`, 'utf8')
  const instanceCard = src.slice(src.indexOf('function InstanceCard'), src.indexOf('export default function ProjectRecipes'))
  assert.match(instanceCard, /<RecipeCardFrame /)
  assert.match(instanceCard, /<RecipeCardLines /)
  assert.match(instanceCard, /<AutoApplySwitch /)
  assert.doesNotMatch(instanceCard, /noWrap/)
  assert.doesNotMatch(src, /each run stays one undo\)/)
  assert.match(src, /<Box sx=\{RECIPE_GRID_SX\}>/)
})

test('nothing passes a recipe card\'s edge at 390, 768, 1280 and 1440', { skip: browserSkip(!chromium && 'playwright is not installed') }, async () => {
  const browser = await chromium.launch()
  try {
    for (const width of [390, 768, 1280, 1440]) {
      const context = await browser.newContext({ viewport: { width, height: 900 } })
      const tab = await context.newPage()
      await tab.setContent(page())
      const got = await tab.evaluate(() => {
        const cards = [...document.querySelectorAll('[data-recipe-instance]')]
        return {
          pageSpills: document.scrollingElement.scrollWidth > window.innerWidth,
          columns: getComputedStyle(cards[0].parentElement).gridTemplateColumns.split(' ').length,
          cards: cards.map((c) => {
            const box = c.getBoundingClientRect()
            const right = box.right - parseFloat(getComputedStyle(c).paddingRight) + 0.5
            // (a switch's hidden input is wider than its thumb on purpose, inside the switch's own clipped box)
            const out = [...c.querySelectorAll('*')].filter((el) => !el.closest('style, .MuiSwitch-root')).filter((el) => {
              const r = el.getBoundingClientRect()
              return r.width > 0 && (r.right > right || el.scrollWidth > el.clientWidth + 1) && !el.closest('[data-recipe-card-title]') && getComputedStyle(el).overflow === 'visible'
            }).map((el) => `${el.tagName.toLowerCase()} "${(el.textContent || '').slice(0, 40)}"`)
            const title = c.querySelector('[data-recipe-card-title]')
            const line = parseFloat(getComputedStyle(title).lineHeight)
            const t = title.getBoundingClientRect()
            const toggle = c.querySelector('[data-recipe-auto-apply]')
            return {
              id: c.dataset.recipeInstance, width: box.width, out,
              titleLines: Math.round(t.height / line), titleClamped: title.scrollHeight > title.clientHeight + 1, titleTip: title.getAttribute('title'),
              titleInside: t.right <= right,
              toggle: toggle && { inside: toggle.getBoundingClientRect().right <= right, text: toggle.innerText.replace(/\s+/g, ' ').trim() },
            }
          }),
        }
      })
      assert.equal(got.pageSpills, false, `the page scrolls sideways at ${width}px`)
      if (width === 390) assert.equal(got.columns, 1, 'one card per row on a phone')
      if (width >= 1280) assert.ok(got.columns >= 3, `at least three cards per row at ${width}px (got ${got.columns})`)
      for (const c of got.cards) {
        const at = `${c.id} at ${width}px`
        assert.deepEqual(c.out, [], `${at}: everything stays inside the card`)
        assert.ok(c.titleInside, `${at}: the name stays inside the card`)
        assert.ok(c.titleLines <= 2, `${at}: the name takes at most two lines (got ${c.titleLines})`)
        assert.ok(c.titleClamped, `${at}: a name this long ends in "…"`)
        assert.match(c.titleTip || '', /slatebox-documentation-and-architecture-diagrams-monorepo/, `${at}: the whole name is in its tooltip`)
        if (c.toggle) {
          assert.ok(c.toggle.inside, `${at}: the auto-apply switch and its words stay inside the card`)
          assert.equal(c.toggle.text, 'Apply future updates automatically Each run stays one undo.')
        }
      }
      assert.deepEqual(got.cards.map((c) => [c.id, Boolean(c.toggle)]), [['code', true], ['paused', true], ['keeper', false], ['draft', false]], 'the switch shows once a first run was kept, never on a draft')
      await context.close()
    }
  } finally {
    await browser.close()
  }
})
