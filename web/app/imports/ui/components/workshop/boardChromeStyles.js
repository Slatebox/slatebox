import { boardChromeStyles } from 'slateboxjs/workshops/model'

// The styles every board on a canvas shares, added to the page once (board polish):
// - the engine's: a board in focus brings the rest of the canvas down to 32% while the canvas carries
//   `focusing`, and a draft's notes are see-through;
// - the app's: the board chrome's type is the app's (Manrope).
// - a quiz whose strip asks the question whole (CheckBar) draws no heading of its own: it would be the same question cut short.
// The chrome's colours are the engine's defaults (the brand's green ink and amber) on a light canvas; on the
// dark canvas the canvas theme sets its dark tokens (canvasTheme.mjs, BOARD_CHROME).
const css = boardChromeStyles + `
[data-board-chrome], [data-board-layer] { --slatebox-board-font: Manrope, system-ui, sans-serif; }
[data-board-layer="focus-done-box"]:focus-visible { outline: 2px solid #1f4a3a; outline-offset: 2px; }
[data-add-card] { cursor: pointer; outline: none; }
.focusing [data-lane-add]:not([data-workshop-focused]) { opacity: .32; transition: opacity .2s ease; }
[data-add-card] rect { fill: var(--sb-add-ink, var(--slatebox-board-chip-ink, #3d4b46)); fill-opacity: 0; }
[data-add-card] text { fill: var(--sb-add-ink, var(--slatebox-board-chip-ink, #3d4b46)); font: 500 16px Manrope, system-ui, sans-serif; pointer-events: none; user-select: none; }
[data-add-card]:hover rect { fill-opacity: 0.08; }
[data-add-card]:active rect { fill-opacity: 0.14; }
[data-add-card]:focus-visible rect { stroke: var(--sb-add-ring, var(--slatebox-board-focus, #1f4a3a)); stroke-width: 2; }
[data-add-card][data-hushed], [data-lane-add][data-aside] [data-add-card], svg:has(> [data-drop-cues]):not(:has(.sb-inline-editor)) [data-add-card] { visibility: hidden; }
/* a card whose words are being written is not on its way to a column: none is lit for it */
svg:has(.sb-inline-editor) > :is([data-drop-cues], [data-drop-cues-top]) { visibility: hidden; }
.sb-new-card { box-sizing: border-box; width: 100%; min-height: 100%; display: flex; flex-direction: column; justify-content: center; padding: 4px 8px; overflow: hidden;
  text-align: center; line-height: 1.3; word-break: break-word; border-radius: 8px; outline: 2px solid var(--sb-add-ring, var(--slatebox-board-focus, #1f4a3a)); cursor: text; user-select: text; }
.sb-new-card:empty::before { content: attr(data-hint); opacity: 0.6; }
.sb-new-card-say { box-sizing: border-box; width: 100%; margin-top: 6px; padding: 4px 8px; border-radius: 6px; font: 500 14px/1.35 Manrope, system-ui, sans-serif; text-align: center;
  background: var(--slatebox-board-chip, #f2efe4); color: var(--slatebox-board-chip-ink, #3d4b46); }
.sb-new-card-say[data-over] { background: var(--slatebox-board-preview-fill, #f6cf86); color: var(--slatebox-board-preview-ink, #1f3d33); }
.sb-new-card-say:empty { display: none; }
div:has(> [data-check-bar] > [data-check-question]) [data-board-scope="main"] [data-board-layer="board-title"] { display: none; }
`

export function ensureBoardChromeStyles() {
  if (typeof document === 'undefined' || document.getElementById('sb-board-chrome')) return
  const style = document.createElement('style')
  style.id = 'sb-board-chrome'
  style.textContent = css
  document.head.appendChild(style)
}
