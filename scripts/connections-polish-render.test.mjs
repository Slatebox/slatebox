// Small things people see across the connections release (2026-12-22): an agent's name readable in its colour, a plain
// link in the theme's colour, a Copy button that says when the browser refused, Review tools naming what Slatebox turned
// off, and an install step's buttons that never lie over its cards.
// Run: node --test scripts/connections-polish-render.test.mjs
import './pay-sheet-render-hooks.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFileSync, readdirSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { AGENT_COLORS, agentInk, contrast, NAME_GROUND } from '../web/app/imports/api/common/agent-colors.mjs'
import { reviewHeadline } from '../enterprise/common/integration-words.mjs'
import { waitingWords } from '../enterprise/client/recipes/recipesModel.mjs'
import { none } from './dom-assert.mjs'
import { INFRA_PROVIDERS } from '../enterprise/common/recipes/infra-providers.mjs'
import { SETTINGS_WORDS } from '../enterprise/common/live/words.mjs'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const win = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/admin/ai', pretendToBeVisual: true }).window
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MouseEvent']) {
  Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
}
const React = (await import('app:react')).default
const { createRoot } = await import('app:react-dom/client')
const { act } = await import('app:react')
const { default: CopyButton, COPY_REFUSED } = await import('../web/app/imports/ui/common/CopyButton.jsx')
globalThis.IS_REACT_ACT_ENVIRONMENT = true
const h = React.createElement
const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

async function withClipboard(writeText, node, check) {
  Object.defineProperty(win.navigator, 'clipboard', { value: writeText && { writeText }, configurable: true })
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  await act(async () => { root.render(node) })
  try {
    await act(async () => { host.querySelector('button').click() })
    await check(host)
  } finally {
    await act(async () => root.unmount())
    host.remove()
  }
}

test('an agent\'s name reads as small text must in every agent colour, light and dark, and stays its own colour where it can', () => {
  // The chat's own grounds: the paper of each theme, and the bubble the name stands on.
  const grounds = { light: ['#fffef8', '#f8f7ef', NAME_GROUND.light], dark: ['#17251f', '#23362d', NAME_GROUND.dark] }
  for (const color of [...AGENT_COLORS, '#ffffff', '#000000', '#ffee00', '#808080']) {
    for (const mode of ['light', 'dark']) for (const ground of grounds[mode]) {
      const ink = agentInk(color, mode === 'dark')
      assert.ok(contrast(ink, ground) >= 4.5, `${color} as ${ink} on ${ground}: ${contrast(ink, ground).toFixed(2)}`)
    }
  }
  assert.equal(agentInk('#6d28d9'), '#6d28d9')
  assert.equal(contrast('#000000', '#ffffff'), 21)
})

test('a colour that is not #rrggbb is never written into a style', () => {
  for (const bad of ['red;background:url(//x)', 'url(https://x.example/a)', '#fff', '', null, undefined, {}]) assert.equal(agentInk(bad), null)
})

test('a Copy button says so when it copied', async () => {
  const taken = []
  await withClipboard(async (text) => { taken.push(text) }, h(CopyButton, { value: 'https://a.example/back' }), (host) => {
    assert.deepEqual(taken, ['https://a.example/back'])
    assert.equal(host.querySelector('button').textContent, 'Copied')
    none(host.querySelector('[data-copy-refused]'))
  })
})

test('a Copy button the browser refuses says so and selects the words, shown when they are not on the page already', async () => {
  const refusals = [async () => { throw new win.DOMException('Denied', 'NotAllowedError') }, null] // refused, and no clipboard at all (http)
  for (const refuse of refusals) {
    await withClipboard(refuse, h(CopyButton, { value: 'https://a.example/back' }), (host) => {
      const note = host.querySelector('[data-copy-refused]')
      assert.equal(note.getAttribute('role'), 'status')
      assert.ok(note.textContent.startsWith(COPY_REFUSED))
      assert.equal(host.querySelector('button').textContent, 'Copy')
      assert.equal(String(win.getSelection()), 'https://a.example/back')
    })
    const words = React.createRef()
    await withClipboard(refuse, h('div', null, h('code', { ref: words }, 'https://b.example/back'), h(CopyButton, { value: 'https://b.example/back', target: words })), (host) => {
      assert.equal(host.querySelector('[data-copy-refused]').textContent, COPY_REFUSED, 'the words are not shown twice')
      assert.equal(String(win.getSelection()), 'https://b.example/back')
    })
  }
})

test('no admin page or install step writes to the clipboard without saying what came of it', () => {
  for (const file of ['admin/ai/IntegrationApps', 'admin/ai/LtiPlatforms', 'admin/ai/SignInApps', 'admin/SignInProviders']) {
    assert.doesNotMatch(read(`web/app/imports/ui/pages/${file}.jsx`), /navigator\.clipboard/, file)
  }
  for (const file of ['web/app/imports/ui/components/teams/security/CopyValue.jsx', 'enterprise/client/recipes/install/steps/Choose.jsx', 'enterprise/client/recipes/install/steps/Connect.jsx']) assert.doesNotMatch(read(file), /navigator\.clipboard/, file)
})

test('Review tools never says nothing changed when Slatebox turned tools off', () => {
  const tools = [{ name: 'search' }, { name: 'checkout', policy: 'off', money: true }]
  assert.equal(reviewHeadline({ tools, moneyOff: ['Checkout'] }), 'Slatebox turned off a tool that can spend or move money: Checkout. Tick what you want back on, then save.')
  assert.match(reviewHeadline({ tools: [{ name: 'find', added: true }], moneyOff: ['Checkout', 'Place order'] }), /^Slatebox turned off 2 tools that can spend or move money: Checkout and Place order\. .*New since you allowed these: find\./)
  assert.equal(reviewHeadline({ tools, moneyOff: undefined }), 'Nothing changed since you allowed these.')
  assert.match(read('enterprise/client/IntegrationsPage.jsx'), /setReview\(\{ \.\.\.answer, moneyOff: integration\.moneyOff \}\)/)
})

test('an install step\'s buttons stand at its end: never pinned over its cards', () => {
  assert.doesNotMatch(read('enterprise/client/recipes/install/steps/StepActions.jsx'), /position: ?['{"]/)
})

// The narrowest phone (320 px) leaves an empty field about 24 letters of label, and a page's column 256 px.
const LABEL = 24
test('a cloud\'s boxes and the calls card\'s empty Zoom fields have labels that fit the narrowest phone', () => {
  const keys = INFRA_PROVIDERS.flatMap((provider) => (provider.fields || []).map((field) => [provider.id, field.label]))
  assert.ok(keys.some(([, label]) => label === 'Read-only access token'))
  for (const [id, label] of keys) assert.ok(label.length <= LABEL, `${id}: ${label}`)
  for (const word of ['zoomPilot', 'zoomInstallUrl', 'serverRetention']) assert.ok(SETTINGS_WORDS[word].length <= LABEL, SETTINGS_WORDS[word])
  assert.match(SETTINGS_WORDS.zoomPilotHint, /^Who can use Slatebox inside Zoom before everyone:/, 'the hint says what the short label no longer does')
})

test('no field on an admin page is held wider than a phone\'s column', () => {
  const dir = 'web/app/imports/ui/pages/admin'
  const files = readdirSync(new URL(`../${dir}`, import.meta.url), { recursive: true }).filter((name) => name.endsWith('.jsx'))
  assert.ok(files.length > 20, `${files.length} files`)
  const held = files.flatMap((name) => read(`${dir}/${name}`).split('\n').flatMap((line, i) => {
    const [, sx] = line.match(/<(?:TextField|Autocomplete|FormControl)\b.*\bsx=\{\{([^}]*)\}\}/) || []
    const wide = [...(sx || '').matchAll(/\b(minWidth|width): (\d+)/g)].some(([, kind, px]) => px > 230 && (kind === 'minWidth' || !/maxWidth: '100%'/.test(sx)))
    return wide ? [`${name}:${i + 1} ${sx.trim()}`] : []
  }))
  assert.deepEqual(held, [])
  // A label is cut, not wrapped: 36 letters is what fits above a filled box, and a sentence stands in words beside it.
  const long = files.flatMap((name) => [...read(`${dir}/${name}`).matchAll(/<TextField\b[^>]*?\blabel="([^"]+)"/g)].map((m) => m[1]).filter((label) => label.length > 36).map((label) => `${name}: ${label}`))
  assert.deepEqual(long, [])
  assert.match(read(`${dir}/ai/CourseBuilderCaps.jsx`), /data-course-cap-label="">\{f\.label\}/, 'the course caps\' sentences stand above their boxes')
  // A long model id breaks where it must; a heading never breaks inside a word.
  assert.match(read(`${dir}/ai/Effective.jsx`), /overflowWrap: 'anywhere' \}, '& \.MuiTableCell-head': \{ overflowWrap: 'normal' \}/)
  // The seven days share the row, and the library's Sign in stands under its box, on a phone.
  assert.match(read(`${dir}/updates/Updates.jsx`), /aria-labelledby="updates-days"\n\s+sx=\{\{ width: \{ xs: '100%'/)
  assert.match(read('web/app/imports/ui/components/library/packages/LibrarySyncCard.jsx'), /flexDirection: \{ xs: 'column', sm: 'row' \}/)
})

test('a recipe\'s settings fit the narrowest phone: no column of theirs grows with what stands in it', () => {
  const form = read('enterprise/client/recipes/ConfigForm.jsx')
  const grids = [...form.matchAll(/display: 'grid'(?!, gridTemplateColumns)/g)]
  assert.equal(grids.length, 0, 'a grid without its column takes the width of its widest word')
  const recipes = read('enterprise/client/recipes/ProjectRecipes.jsx')
  assert.match(recipes, /<DialogContent dividers sx=\{\{ display: 'grid', gridTemplateColumns: 'minmax\(0, 1fr\)', gap: 2,/)
  assert.match(recipes, /aria-label="Recipe" sx=\{\{ display: 'flex', flexWrap: 'wrap'/, 'its four tabs take a second line')
})

test('what came of an approval stays to be read, and a reason is said once', () => {
  const recipes = read('enterprise/client/recipes/ProjectRecipes.jsx')
  assert.match(recipes, /if \(!waiting\?\.length\) return note \?/)
  assert.match(recipes, /note && !waiting\.some\(\(c\) => c\.why\?\.words === note\)/)
})

test('a card that waits for a yes says what to do with its box, only where there is one', () => {
  const why = { words: 'acme/ops is public. Say yes to that repository first, then approve this.', fact: 'acme/ops is public.', mapped: true, said: 'm1' }
  assert.equal(waitingWords(why, true), 'acme/ops is public. Tick the box below, then approve.')
  assert.equal(waitingWords({ ...why, mapped: undefined, own: true }, true), 'acme/ops is public. Tick the box below, then approve.')
  assert.equal(waitingWords(why, false), why.words, 'somebody else has no box')
  assert.equal(waitingWords({ ...why, mapped: undefined, said: undefined }, true), why.words, 'that one is confirmed in its recipe\'s settings')
  assert.equal(waitingWords({ words: why.words, mapped: true }, true), why.words, 'a card with no mark has no box')
  const recipes = read('enterprise/client/recipes/ProjectRecipes.jsx')
  assert.match(recipes, /<Alert severity="warning" data-recipe-waiting-why="">/)
  // the tick is for what the card showed: a card that changed has none, and the yes says which card it was and what it said
  assert.match(recipes, /checked=\{agreed === c\.why\.said\}/)
  assert.match(recipes, /confirmPublic: true, confirmCard: cardId, confirmSaid: why\.said \}/)
})
