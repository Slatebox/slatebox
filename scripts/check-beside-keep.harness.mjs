// The page check-beside-keep.spec.mjs opens (test support): the real Ask Slatebox panel and message box rendered to HTML,
// under a canvas as Canvas.jsx lays them out, with a drawing previewed and its reply as long as asked.
import './pay-sheet-render-hooks.mjs'

globalThis.window ??= { matchMedia: () => ({ matches: false }) }
globalThis.__paySheetTest = { settings: { public: {} }, userId: () => null, user: () => null, subscribe: () => ({ ready: () => true }), watch: () => () => {}, call: async () => null }
const React = (await import('app:react')).default
const { renderToStaticMarkup } = await import('app:react-dom/server')
const { default: ConversationPanel, ConversationComposer } = await import('../web/app/imports/ui/components/ConversationPanel.jsx')
const { default: ChatTurn } = await import('../web/app/imports/ui/components/ChatTurn.jsx')
const { KeepRow } = await import('../web/app/imports/ui/components/PreviewCard.jsx')
const { Button } = await import('app:@mui/material')
const h = React.createElement

/** `rows`: how many notes the reply lists. `check`: what the person has to check, or ''. */
export function page({ rows, check }) {
  // Restated (chat that flows, 2026-12-26): Keep and what to check stand at the lower edge of the talk, right over the open box.
  const row = h(KeepRow, { check }, h(Button, { variant: 'contained', size: 'small' }, 'Keep changes'), h(Button, { size: 'small' }, 'Discard preview'))
  const files = { items: [], add() {}, remove() {}, retry() {}, take: () => null, error: '' }
  const composer = h(ConversationComposer, { shareId: 's', inputRef: { current: null }, value: '', onChange() {}, onSubmit() {}, canSubmit: true, files, tray: { open: false, onToggle() {}, children: null } })
  const dishes = Array.from({ length: rows }, (_, i) => h('li', { key: i }, `Dish ${i + 1} $${i + 6}`))
  const reply = h('ol', { style: { listStyle: 'none', margin: 0, padding: 0 } }, h(ChatTurn, { who: 'you', as: 'div' }, 'a flyer for our noodle bar, call 612 555 0142'), h(ChatTurn, { who: 'slatebox', as: 'div' }, h('ul', null, dishes)), row)
  const panel = h(ConversationPanel, { onClose() {}, composer, previewRoom: true }, reply)
  const body = renderToStaticMarkup(h('main', { className: 'page' }, h('div', { className: 'canvas' }), panel))
  const css = 'body{margin:0;font-family:Roboto,Arial,sans-serif} .page{display:flex;height:100dvh;padding:56px 0;box-sizing:border-box} .canvas{flex:1 1 0;min-height:130px;background:#eee} @media (max-width:999.98px){.page{flex-direction:column}}'
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>${css}</style></head><body>${body}</body></html>`
}
