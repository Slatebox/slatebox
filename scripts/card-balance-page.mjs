// The card-balance page (owner 2026-12-17: "ensure all cards are well balanced"): every card type drawn by the app's
// own components (React, MUI, the app's theme, under jsdom, as the render tests draw them), written out as one static
// page with their styles, for scripts/card-balance.spec.mjs to measure in a real browser at 390, 600, 768, 1280 and 1550 px.
// Each card sits in a <section data-fixture="…">, in the flow (its fixed place on the canvas taken off), so the check
// measures the card, not where it docks.
// Run: node scripts/card-balance-page.mjs <out.html>
import './pay-sheet-render-hooks.mjs'
import { createRequire, registerHooks } from 'node:module'
import { existsSync, statSync, writeFileSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'

const app = fileURLToPath(new URL('../web/app', import.meta.url))
registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith('/imports/')) {
      for (const ext of ['', '.mjs', '.js', '.jsx']) {
        const file = app + specifier + ext
        if (existsSync(file) && statSync(file).isFile()) return { url: pathToFileURL(file).href, shortCircuit: true }
      }
    }
    return next(specifier, context)
  },
})

export async function cardBalancePage() {
  const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
  const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
  const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', { url: 'http://localhost/canvas/4a3f28d306', pretendToBeVisual: true })
  const win = dom.window
  for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MouseEvent', 'CustomEvent', 'localStorage', 'sessionStorage']) {
    Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
  }
  win.matchMedia = (query) => ({ matches: false, media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
  globalThis.matchMedia = win.matchMedia
  globalThis.addEventListener = win.addEventListener.bind(win)
  globalThis.removeEventListener = win.removeEventListener.bind(win)
  globalThis.dispatchEvent = win.dispatchEvent.bind(win)
  // two app bars: one for someone already in another team (no join offer), and one that offers Request to join a team
  // with a long name (2026-12-18: on a tablet that bar's row ran past its edge and under the X, and the name went)
  const views = {
    '4a3f28d306': { repo: 'Slatebox/slatebox', team: { id: 't1', name: 'slatebox' }, join: 'other-team', member: false },
    '7c2e9b41d0': { repo: 'Slatebox/slatebox', team: { id: 't2', name: 'Platform Engineering Infrastructure' }, join: 'open', member: false },
  }
  const answers = {
    'architecturePublic.view': (shareId) => views[shareId],
    'architecturePublic.event': true, 'pro.nudge': { show: true }, 'pro.sheetClosed': true,
  }
  globalThis.__paySheetTest = {
    settings: { public: { payments: { cloud: true }, edition: 'cloud' } }, userId: () => 'm1', user: () => ({ _id: 'm1', isAnonymous: false, orgId: 'other' }),
    subscribe: () => ({ ready: () => true }), watch: () => () => {},
    call: async (name, arg) => {
      const answer = typeof answers[name] === 'function' ? answers[name](arg) : answers[name]
      if (answer === undefined) throw new Error(`no answer for ${name}`)
      return structuredClone(answer)
    },
  }
  globalThis.IS_REACT_ACT_ENVIRONMENT = true

  const React = (await import('app:react')).default
  const { act } = await import('app:react')
  const { createRoot } = await import('app:react-dom/client')
  const { Provider, createStore } = await import('app:jotai')
  const { ThemeProvider } = await import('app:@mui/material/styles')
  const Button = (await import('app:@mui/material/Button')).default
  const { default: theme } = await import('../web/app/imports/ui/common/muiThemes.js')
  const { MemoryRouter } = await import('../web/app/imports/ui/router.js')
  const { default: BalancedCard } = await import('../web/app/imports/ui/components/cards/BalancedCard.jsx')
  const { default: ArchitectureViewerBar } = await import('../web/app/imports/ui/components/ArchitectureViewerBar.jsx')
  const { default: ProNudge, proSheetClosed } = await import('../web/app/imports/ui/components/billing/pay/ProNudge.jsx')
  const { default: OwnSlateView } = await import('../web/app/imports/ui/components/OwnSlateView.jsx')
  const { default: JoinerKeepView } = await import('../web/app/imports/ui/components/JoinerKeepView.jsx')
  const { default: SaveCardPhone } = await import('../web/app/imports/ui/components/SaveCardPhone.jsx')
  const { NUDGE_DELAY_MS } = await import('../web/app/imports/ui/components/billing/pay/pay-funnel.mjs')
  const { archBarShellHtml } = await import('../web/app/server/first-load/arch-bar-shell.mjs')
  const h = React.createElement

  const fixture = (name, node, extra = {}) => h('section', { 'data-fixture': name, key: name, ...extra }, node)
  const grid = ['Copy it and change anything.', 'Save this slate to My slates and come back to it. Free, and it stays yours.', 'Start from a blank slate.']
  const tree = h(Provider, { store: createStore() }, h(ThemeProvider, { theme }, h(MemoryRouter, { initialEntries: ['/canvas/4a3f28d306'] },
    fixture('arch-bar', h(ArchitectureViewerBar, { shareId: '4a3f28d306' })),
    fixture('arch-bar-join', h(ArchitectureViewerBar, { shareId: '7c2e9b41d0' })),
    fixture('pro-offer', h(ProNudge, { account: 'member' })),
    fixture('own-slate', h(OwnSlateView, { armed: true, onDismiss: () => {}, onGo: () => {} })),
    fixture('joiner-keep', h(JoinerKeepView, { moment: 'edit', canKeep: true, armed: true, onDismiss: () => {}, onKeep: () => {}, onStart: () => {}, onSave: () => {} })),
    fixture('save-phone', h(SaveCardPhone, { title: 'Save "Our launch plan"', body: 'Your changes live in this browser only.', passkey: true, armed: true,
      onGoogle: () => {}, onPasskey: () => {}, onMore: () => {}, onDismiss: () => {}, onTouch: () => {} })),
    fixture('grid', grid.map((body, i) => h(BalancedCard, { key: i, kind: 'grid-card', fill: true, title: `Card ${i + 1}`, onClose: () => {},
      actions: [h(Button, { key: 'a', variant: 'contained', size: 'small' }, 'Open'), h(Button, { key: 'b', size: 'small' }, 'Not now')] }, body)), { 'data-grid': '' }),
  )))
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  await act(async () => { root.render(tree) })
  for (let i = 0; i < 4; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)) })
  // the bar as it stands before the Pro offer comes (the offer then takes the foot of the screen: bottom-popups.mjs)
  const barAlone = host.querySelector('[data-fixture="arch-bar"]').innerHTML
  const joinBarAlone = host.querySelector('[data-fixture="arch-bar-join"]').innerHTML
  // the Pro offer only answers a cancelled checkout: one, here
  await act(async () => { proSheetClosed('after-card') })
  await act(async () => { await new Promise((r) => setTimeout(r, NUDGE_DELAY_MS + 200)) })
  for (let i = 0; i < 4; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)) })
  // emotion writes its rules straight into the sheet (insertRule): read them from there
  const rules = [...document.styleSheets].flatMap((sheet) => { try { return [...sheet.cssRules].map((r) => r.cssText) } catch { return [] } })
  const styles = `<style>${rules.join('\n')}</style>`
  // the server's painted bar, shown as its script would show it
  const server = archBarShellHtml({ shareId: '4a3f28d306', repo: 'Slatebox/slatebox' }).replace(/<script>[\s\S]*?<\/script>/, '').replace(' hidden>', '>')
  const page = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">${styles}
<style>
  body { margin: 0; padding: 12px; background: #f8f7ef; font-family: system-ui, sans-serif; }
  section[data-fixture] { margin: 0 0 24px; }
  /* each card in the flow, its docking place taken off */
  section[data-fixture] > [data-sb-card], section[data-fixture] > #sb-arch-bar { position: static !important; transform: none !important; left: auto !important; bottom: auto !important; }
  /* the phone card keeps its own box as the containing block of its corner X (it never docks by position) */
  section[data-fixture] > [data-sb-card-variant="tight"] { position: relative !important; }
  section[data-grid] { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 16px; align-items: stretch; }
</style></head><body>${host.innerHTML.replace('<section data-fixture="arch-bar"></section>', `<section data-fixture="arch-bar">${barAlone}</section>`).replace('<section data-fixture="arch-bar-join"></section>', `<section data-fixture="arch-bar-join">${joinBarAlone}</section>`)}<section data-fixture="arch-bar-server">${server}</section></body></html>`
  await act(async () => root.unmount())
  return page
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const out = process.argv[2]
  if (!out) throw new Error('usage: node scripts/card-balance-page.mjs <out.html>')
  writeFileSync(out, await cardBalancePage())
  console.log(`wrote ${out}`)
  process.exit(0)
}
