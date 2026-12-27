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
div:has(> [data-check-bar] > [data-check-question]) [data-board-scope="main"] [data-board-layer="board-title"] { display: none; }
`

export function ensureBoardChromeStyles() {
  if (typeof document === 'undefined' || document.getElementById('sb-board-chrome')) return
  const style = document.createElement('style')
  style.id = 'sb-board-chrome'
  style.textContent = css
  document.head.appendChild(style)
}
