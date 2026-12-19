// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// /draw's first page (2026-12-18). A diagram link is opened by someone who has never seen Slatebox, often on a phone, and
// the server sent no words for it: the page was the boot splash until 1.5 MB of script had run (Lighthouse mobile on TEST
// v2.64.0: LCP 6.2 s, TBT 350-420 ms), and the diagram came after that. Now the HTML carries the page itself (the same
// header, words and buttons as pages/DrawLink.jsx: scripts/draw-page.test.mjs keeps them equal), and a small script of its
// own paints the diagram (imports/api/client/draw-page/): the app's bundle waits until the person presses Edit, Share or a
// note (common/draw-hand-off.mjs; bundle-after-paint.mjs reads the mark).
//
// The server never sees the diagram: it is in the address's fragment, which a browser does not send. So the words here
// are the same for every link, and the page is as cacheable as any other.
//
// The app still draws the link itself where the first page cannot: a browser without workers or DecompressionStream, or
// files that did not arrive. The words stay on the screen until it has.
//
// MIT, runs without Meteor; server/startup.js appends it to the body of /draw.
import { DRAW_PAGE_ID, START, WAITS } from '../../imports/api/common/draw-hand-off.mjs'
import { CANVAS } from '../../imports/ui/common/canvasTheme.mjs'
import { DRAW_FILES } from './draw-files.mjs'
import { NEW_SHELL_FONT } from './new-shell.mjs'

export const DRAW_SHELL_PATH = '/draw'
export const servesDrawShell = (pathname) => pathname === DRAW_SHELL_PATH
export const DRAW_TITLE = 'Diagram | Slatebox'
export const DRAW_WORDS = Object.freeze({
  name: 'Opening your diagram',
  line: 'This diagram came in a link. Nothing is saved until you edit or share it. No sign-up.',
  failed: 'This diagram link did not open',
  start: 'Start a new slate',
})

export const DRAW_NO_SCRIPT = 'The diagram in this link is drawn by your browser. Turn on JavaScript to see it.'

const LATIN = 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD'
const P = `#${DRAW_PAGE_ID}`

// The page as pages/DrawLink.jsx lays it out (measured on TEST v2.64.0 at 1280 and 390 px), so nothing moves and nothing
// looks different when the app draws it instead. Its words wait for Manrope (its own face, font-display: block, asked for
// from the head), so they paint once.
const STYLE = '<style>'
  + `@font-face{font-family:sb-draw-words;font-style:normal;font-weight:200 800;font-display:block;src:url(${NEW_SHELL_FONT}) format("woff2");unicode-range:${LATIN}}`
  + `${P}{--ink:#213d32;--soft:#53685b;--paper:#fffef8;--edge:#d3d7c9;--main:#254b3b;--main-half:rgba(37,75,59,.5);--on:#fff;--off:rgba(0,0,0,.26);--off-fill:rgba(0,0,0,.12);--bad:#b3261e;--page:#f8f7ef;--canvas:${CANVAS.light.background};`
  + 'position:fixed;inset:0;z-index:2;display:flex;flex-direction:column;background:var(--page);color:var(--ink);font:16px/1.5 sb-draw-words,Manrope,system-ui,sans-serif;-webkit-font-smoothing:antialiased}'
  + `${P}.sb-dark{--ink:#f5f3e9;--soft:#bdcdbd;--paper:#23362d;--edge:#475e50;--main:#f2ce8b;--main-half:rgba(242,206,139,.5);--on:#17251f;--off:rgba(255,255,255,.3);--off-fill:rgba(255,255,255,.12);--bad:#ffb4ab;--page:#17251f;--canvas:${CANVAS.dark.background}}`
  + `${P}[hidden]{display:none}${P} *{box-sizing:border-box}`
  + `${P} header{flex:none;box-sizing:border-box;min-height:64px;display:flex;align-items:center;gap:4px 12px;padding:8px 16px;border-bottom:1px solid var(--edge);background:var(--paper)}`
  + `${P} .sb-draw-brand{flex:none;display:inline-flex;align-items:center;gap:8px;min-height:44px;color:inherit;text-decoration:none;font-weight:700;line-height:1}${P} .sb-draw-brand img{display:block;flex:none}`
  + `${P} .sb-draw-words{flex:1;min-width:0;padding-left:16px;border-left:1px solid var(--edge)}`
  + `${P} h1,${P} p{margin:0}${P} header h1{font-size:16px;font-weight:700;line-height:1.4;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}`
  + `${P} header p{font-size:13px;line-height:1.4;color:var(--soft)}${P} header p.sb-draw-bad{color:var(--bad)}`
  + `${P} .sb-draw-button{flex:none;display:inline-flex;align-items:center;justify-content:center;min-width:64px;min-height:36.5px;padding:5px 15px;border:1px solid var(--main-half);border-radius:24px;background:transparent;color:var(--main);font:inherit;font-size:14px;font-weight:650;line-height:24.5px;text-decoration:none;cursor:pointer}`
  + `${P} .sb-draw-main{border:0;padding:6px 16px;background:var(--main);color:var(--on)}`
  + `${P} .sb-draw-button:disabled{cursor:default;color:var(--off);border-color:var(--off-fill)}${P} .sb-draw-main:disabled{background:var(--off-fill)}`
  + `${P} a:focus-visible,${P} button:focus-visible{outline:3px solid var(--main);outline-offset:2px}`
  + `${P} [data-draw=view]{position:relative;flex:1;min-height:0;overflow:hidden;background:var(--canvas);touch-action:none;user-select:none;-webkit-user-select:none}`
  + `${P} [data-draw=view] [data-node-id]{cursor:pointer}`
  + `${P} .sb-draw-broken{display:none;flex:1;place-items:center;padding:24px;text-align:center}${P} .sb-draw-broken>div{max-width:480px}${P} .sb-draw-broken h1{margin:0 0 8px;font-size:24px;font-weight:700;line-height:1.334}${P} .sb-draw-broken p{margin:0 0 24px;overflow-wrap:anywhere}${P} .sb-draw-broken .sb-draw-brand{margin-bottom:16px}`
  + `${P}.sb-draw-failed .sb-draw-broken{display:grid}${P}.sb-draw-failed>header,${P}.sb-draw-failed>[data-draw=view]{display:none}`
  // a phone: the mark and the buttons on one line, the diagram's name under them
  + `@media (max-width:599.95px){${P} header{flex-wrap:wrap}${P} header .sb-draw-brand{margin-right:auto}${P} .sb-draw-words{order:1;flex:0 0 100%;padding-left:0;border-left:0}}`
  + `@media (pointer:coarse) and (max-width:599.95px){${P} .sb-draw-button{min-height:44px}}`
  + '</style>'

const brand = (test = '') => `<a class="sb-draw-brand" href="/" aria-label="Slatebox home"${test}><img src="/images/sb_yellow_boxes.svg" alt="" width="24" height="24"><span>Slatebox</span></a>`

/**
 * Shows the page on /draw (never on another address this HTML is kept for offline), in the app's light or dark mode, and
 * asks for its two files once its words have painted. ES5: an old browser shows the words and lets the app run.
 */
const SCRIPT = '<script>(function(){var d=document,r=d.documentElement,w=window,el=d.getElementById(' + JSON.stringify(DRAW_PAGE_ID) + ');'
  + `if(!el||!/^\\${DRAW_SHELL_PATH}\\/?$/.test(location.pathname))return;`
  + 'try{var m=localStorage.getItem("mui-mode");if(m==="dark"||(m==="system"&&matchMedia("(prefers-color-scheme: dark)").matches))el.className="sb-dark"}catch(e){}'
  + 'el.hidden=false;'
  // (the splash is under the page: gone, so a screen reader is not told that Slatebox is opening)
  + 'var b=d.getElementById("sb-boot");if(b&&b.parentNode)b.parentNode.removeChild(b);'
  + 'if(!w.Worker||!w.DecompressionStream||!w.ResizeObserver||!w.PointerEvent||!w.Promise)return;'
  + `r.setAttribute("${WAITS}","");`
  + `function app(){if(w.sbDraw||!r.hasAttribute("${WAITS}"))return;r.removeAttribute("${WAITS}");d.dispatchEvent(new Event("${START}"))}`
  + `var asked=false;function ask(){if(asked)return;asked=true;try{w.sbDrawWorker=new Worker(${JSON.stringify(DRAW_FILES.layout)});w.sbDrawWorker.onerror=app}catch(e){app();return}`
  + `var s=d.createElement("script");s.src=${JSON.stringify(DRAW_FILES.page)};s.onload=s.onerror=app;d.body.appendChild(s);setTimeout(app,15000)}`
  + 'if(d.visibilityState==="hidden")ask();else{requestAnimationFrame(function(){setTimeout(ask,0)});setTimeout(ask,1000)}'
  + '})()</script>'

/** For the <head> of /draw: its words' face, asked for at once. */
export const drawShellHead = () => `<link rel="preload" href="${NEW_SHELL_FONT}" as="font" type="font/woff2" crossorigin>`

/** The first page: its style, the words, the buttons (off until the diagram is read), the drawing's place and the script. */
export function drawShellHtml() {
  return `${STYLE}<noscript><p style="position:fixed;inset:0;z-index:3;margin:0;padding:24px;background:#f8f7ef;color:#213d32;font:16px/1.5 system-ui,sans-serif">${DRAW_NO_SCRIPT}</p></noscript>`
    + `<main id="${DRAW_PAGE_ID}" data-code="${DRAW_FILES.code}" hidden><header>${brand(' data-testid="draw-link-brand"')}`
    + `<div class="sb-draw-words"><h1 data-draw="name">${DRAW_WORDS.name}</h1><p data-draw="line">${DRAW_WORDS.line}</p></div>`
    + '<button type="button" class="sb-draw-button" data-draw="share" disabled>Share</button>'
    + '<button type="button" class="sb-draw-button sb-draw-main" data-draw="edit" disabled>Edit</button></header>'
    + '<div id="draw-link-canvas" data-draw="view" data-testid="draw-link-drawing" data-state="drawing" role="img" aria-label="Diagram"></div>'
    + `<div class="sb-draw-broken"><div>${brand()}<h1>${DRAW_WORDS.failed}</h1><p role="alert" data-draw="problem"></p>`
    + `<a class="sb-draw-button sb-draw-main" href="/new">${DRAW_WORDS.start}</a></div></div></main>${SCRIPT}`
}
