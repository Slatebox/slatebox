// A public slate's name, in the served HTML of /canvas/<id> (canvas cold load, 2026-12-13). Someone who opens a shared
// slate's link reads its name over a quiet board the moment the page arrives, instead of a blank page and then the boot
// splash while 2 MB of app and engine download. Lighthouse mobile put a guest's cold /canvas at LCP 4.8 s (PROD) and 10-11 s
// on a local production build: the largest paint was the slate's name in the app's header, drawn only once the app, the
// canvas chunk and slates.open had all arrived. Now that name is in the HTML, larger than anything the app draws over it,
// so the largest paint is the server's.
//
// Shown only for a slate anyone may find and open (share-image.mjs publicSlate, with a real name: slateShareText), the
// same slates whose name the page's share card already carries; any other slate keeps the boot splash, so a private
// slate's name is never in a page served to someone who may not open it. Never on an embed (/canvas/<id>/<note>/<embed>).
//
// It stays on screen until the app has drawn the slate (Canvas.jsx marks the page drawn: page-drawn.mjs), never only the
// app's header or its own loading mark; leaving the address, or 12 s, hands off too (client/main.jsx ServerPageHandOff).
// The app's header (a fixed bar, z-index 1100) and its dialogs stay above it, so Sign in and every message still show.
//
// MIT, runs without Meteor; server/startup.js appends it to the body of /canvas/<id> (and canvasShellHead() to the head).
import { NEW_SHELL_FONT } from './new-shell.mjs'

/** The page's ids and words (scripts/canvas-cold.test.mjs reads them). */
export const CANVAS_SHELL_ID = 'sb-canvas'
export const CANVAS_SHELL_WORDS = Object.freeze({ opening: 'Opening the slate…', kind: 'A slate on Slatebox' })

// /canvas/<id> and /canvas/<id>/<note> (a link to one note); not /canvas/new (it leads to /new), not an embed (a third part).
const SLATE_ID = /^[A-Za-z0-9_-]{1,80}$/
/** The slate's share id when a page's path (no query, no trailing slash) is served with the shell, else null. */
export function canvasShellId(pathname) {
  const parts = String(pathname ?? '').split('/')
  if (parts[0] !== '' || parts[1] !== 'canvas' || parts.length < 3 || parts.length > 4) return null
  const [, , id, note] = parts
  if (!SLATE_ID.test(id) || id === 'new') return null
  if (note !== undefined && !SLATE_ID.test(note)) return null
  return id
}

const esc = (value) => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')

// The quiet board behind the name: five note outlines (no words, nothing contentful), where a board's notes might sit.
// % of the window: left, top, width, height.
export const SHELL_NOTES = Object.freeze([
  [8, 18, 22, 11], [70, 14, 20, 13], [12, 70, 18, 12], [66, 72, 24, 10], [40, 84, 20, 8],
])

// The name is the page's largest paint (LCP), and it has to stay the largest until the app hands off: Chrome takes a
// later paint as the LCP only when it is strictly larger. The app's header names the slate in a 20 px line, and the
// board's own text is drawn at the camera's fit (a phone's 412 px window shows it small), so the name here is set large:
// clamp(32px, 8vw, 60px), up to three lines of a 20-character column. It paints once, in Manrope itself (its own face,
// font-display: block, the file /new's question uses, asked for from the <head>): painted first in a fallback face and
// again larger once Manrope came, the second paint became the LCP, after the app had started to download (Lighthouse
// read 11.3 s on one slate and 1.35 s on another, 2026-12-13).
export const CANVAS_SHELL_FONT = NEW_SHELL_FONT
const LATIN = 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD'
const STYLE = '<style>'
  + `@font-face{font-family:sb-canvas-title;font-style:normal;font-weight:200 800;font-display:block;src:url(${CANVAS_SHELL_FONT}) format("woff2");unicode-range:${LATIN}}`
  + `#${CANVAS_SHELL_ID}{position:fixed;inset:0;z-index:2;overflow:hidden;box-sizing:border-box;display:flex;flex-direction:column;`
  + 'align-items:center;justify-content:center;gap:16px;padding:72px 24px 48px;text-align:center;'
  + 'background:#f8f7ef;color:#1d2b24;font:16px/1.5 Manrope,system-ui,sans-serif}'
  + `#${CANVAS_SHELL_ID}.sb-dark{background:#17251f;color:#e7efe7}`
  + `#${CANVAS_SHELL_ID} .sb-canvas-note{position:absolute;box-sizing:border-box;border:1.5px dashed rgba(83,104,91,.28);border-radius:10px;background:rgba(251,204,136,.10)}`
  + `#${CANVAS_SHELL_ID}.sb-dark .sb-canvas-note{border-color:rgba(189,205,189,.22);background:rgba(251,204,136,.06)}`
  + `#${CANVAS_SHELL_ID} .sb-canvas-kind{position:relative;margin:0;text-transform:uppercase;letter-spacing:.06em;font-size:13px;color:#53685b}`
  + `#${CANVAS_SHELL_ID} h1{position:relative;margin:0;max-width:20ch;font-family:sb-canvas-title,Manrope,system-ui,sans-serif;font-size:clamp(32px,8vw,60px);font-weight:800;line-height:1.05;`
  // (the bottom padding keeps a last line's descenders inside the clamp's clip)
  + 'letter-spacing:-.03em;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;padding-bottom:.12em}'
  + `#${CANVAS_SHELL_ID} .sb-canvas-line{position:relative;margin:0;color:#53685b;animation:sb-breathe 2.4s ease-in-out infinite}`
  + `#${CANVAS_SHELL_ID}.sb-dark .sb-canvas-kind,#${CANVAS_SHELL_ID}.sb-dark .sb-canvas-line{color:#bdcdbd}`
  + `@media (prefers-reduced-motion: reduce){#${CANVAS_SHELL_ID} .sb-canvas-line{animation:none}}`
  + `html.sb-drawn #${CANVAS_SHELL_ID}{display:none}`
  + '</style>'

// Dark mode as the app keeps it (the boot splash reads the same key).
const SCRIPT = '<script>(function(){try{var el=document.getElementById("' + CANVAS_SHELL_ID + '");'
  + 'if(el&&localStorage.getItem("mui-mode")==="dark")el.className="sb-dark"}catch(e){}})()</script>'

/** For the <head> of a page served with the shell: the name's face, asked for at once (the name waits for it). */
export const canvasShellHead = () => `<link rel="preload" href="${CANVAS_SHELL_FONT}" as="font" type="font/woff2" crossorigin>`

/** The shell for a public slate's name (`title`, from slateShareText); '' without one. */
export function canvasShellHtml(title) {
  const name = typeof title === 'string' ? title.replace(/\s+/g, ' ').trim().slice(0, 120) : ''
  if (!name) return ''
  const notes = SHELL_NOTES.map(([x, y, w, h]) => `<i class="sb-canvas-note" style="left:${x}%;top:${y}%;width:${w}%;height:${h}%"></i>`).join('')
  return `${STYLE}<main id="${CANVAS_SHELL_ID}" aria-labelledby="sb-canvas-title"><div aria-hidden="true">${notes}</div>`
    + `<p class="sb-canvas-kind">${esc(CANVAS_SHELL_WORDS.kind)}</p><h1 id="sb-canvas-title">${esc(name)}</h1>`
    + `<p class="sb-canvas-line" role="status">${esc(CANVAS_SHELL_WORDS.opening)}</p></main>${SCRIPT}`
}
