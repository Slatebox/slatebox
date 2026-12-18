// The architecture viewer bar in the served HTML of a Living architecture slate's page (app-drawn LCP, 2026-12-14).
// A slate the recipe opens to anyone with its link shows "Architecture of <repo>, kept live by Slatebox" in a bar at the
// foot (ArchitectureViewerBar.jsx). The app drew it once the whole app, the canvas chunk and architecturePublic.view had
// arrived, and on a phone its words were larger than anything the canvas shell had painted (the shell's name is a 24 px
// line over a board framed small): Lighthouse mobile read LCP 9.5-11 s on PROD /canvas/4a3f28d306, the bar's paragraph
// (9381 px²) over the shell's name (8811 px²).
//
// Now the server paints the same bar, in the same place, with the words a visitor who is not signed in sees
// (viewerBarWords with signedOut), from the first frame. It sits outside the shell (#sb-canvas goes once the app has
// drawn the slate), so it stays on screen, and the app takes it over instead of drawing its own
// (imports/api/client/arch-bar-hand-off.mjs): its words are painted once, from the HTML, and nothing the app paints
// later is a new, larger paint. Someone signed in (a login token in this browser) may be in the team or may ask to
// join, so the bar stays hidden for them and the app draws theirs as before. Hidden in a frame or an embed too.
//
// MIT, runs without Meteor; server/startup.js appends it after the canvas shell.
import { ARCH_BAR_LIFT, ARCH_BAR_LIFT_WIDE, ARCH_BAR_PHONE_LEFT, ARCH_BAR_PHONE_RIGHT, ARCH_BAR_TABLET_QUERY, archBarBottom, viewerBarWords } from '../../imports/api/common/architecture-public.mjs'
import { COOKIE_NOTICE_COOKIE, COOKIE_NOTICE_KEY } from '../../imports/api/common/cookie-notice.mjs'
import { recipeInstallPath } from '../../imports/api/common/login-return.mjs'
import { CARD, CLOSE_HANG, TAP_HANG, closeTopMargin } from '../../imports/api/common/card-tokens.mjs'

export const ARCH_BAR_ID = 'sb-arch-bar'
/** The recipe "Make one for your repo (free)" installs (the app's bar links the same). */
export const ARCH_BAR_RECIPE = 'github-architecture'

const esc = (value) => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')

// The app's bar as MUI draws it (ArchitectureViewerBar.jsx sx, muiThemes.js): a paper box 12 px from the window's
// sides, over the canvas's corner row (Made with Slatebox, the presence pill, the zoom control: archBarBottom, with or
// without a cookie notice under it), and on a phone from the left, clear of the zoom column and compact (one row: the
// repository's name, Make yours free, the X; architecture-public.mjs); its words body2
// (14 px, line-height 1.43, semibold); small contained and outlined buttons (13 px, weight 650, rounded 24) and a
// small close button; 44 px targets on a touch phone (muiThemes.js PHONE_TAP).
const ID = `#${ARCH_BAR_ID}`

// The bar is shown once its face has come, never before (canvas hand-off CLS, 2026-12-16). Its words wrap to the
// face's widths and the bar sits on the window's foot, so a bar laid out in a stand-in face grows or shrinks upward
// when Manrope arrives: on PROD v2.51.0 one Lighthouse mobile run in 13 read CLS 0.029, the whole bar (264 px tall in the
// stand-in, 212 in Manrope) moving 52 px at 0.7 s, on a link slow enough that the face came after the first paint.
// The face is asked for from the <head> (canvas-shell.mjs canvasShellHead), so it is almost always there first; when it
// is not, the bar keeps its place unseen (visibility, no layout shift) until it has come. One that fails, or has not
// come in ARCH_BAR_FONT_WAIT_MS (the time a font-display:block face keeps its words unseen), shows in the system face
// for good, so a face that comes later never moves it.
export const ARCH_BAR_FONT = '600 14px sb-canvas-title'
export const ARCH_BAR_FONT_WAIT_MS = 3000
// One row, the X inline on its first line (owner 2026-12-17), as the app's BalancedCard bar draws it (card-tokens.mjs):
// the words and links in a wrapping row, the close button beside it, never on a line of its own.
const STYLE = '<style>'
  + `${ID}{position:fixed;left:50%;transform:translateX(-50%);bottom:${archBarBottom(ARCH_BAR_LIFT_WIDE)};z-index:5;width:max-content;max-width:min(${CARD.barMaxWidth}px,calc(100vw - 24px));box-sizing:border-box;`
  + `display:flex;align-items:flex-start;gap:${CARD.gap}px;padding:${CARD.barPadY}px ${CARD.barPadX}px;border-radius:${CARD.radius}px;background:#fffef8;color:#213d32;`
  + `border:1px solid ${CARD.borderColor};box-shadow:${CARD.shadow};`
  + 'font:14px/1.43 sb-canvas-title,Manrope,system-ui,sans-serif;text-align:left;text-wrap:pretty}'
  + `${ID}>div{flex:1 1 auto;min-width:0;display:flex;flex-wrap:wrap;align-items:center;column-gap:${CARD.gap}px;row-gap:6px;min-height:${CARD.barLine}px}`
  + `${ID}[hidden]{display:none}`
  // waiting for its turn at the foot (the cookie notice first: bottom-popups.mjs), in its place, unseen
  + `${ID}.sb-wait-turn{visibility:hidden}`
  + `${ID}.sb-font-wait{visibility:hidden}${ID}.sb-font-plain{font-family:system-ui,sans-serif}`
  + `${ID} p{margin:0;font-weight:600}`
  + `${ID} a{display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;border-radius:24px;font-size:13px;font-weight:650;line-height:1.75;text-decoration:none}`
  + `${ID} a[data-arch-make]{padding:4px 10px;background:#254b3b;color:#fff}`
  + `${ID} a[data-arch-try]{padding:3px 9px;border:1px solid rgba(37,75,59,.5);color:#254b3b}`
  + `${ID} [data-arch-short]{display:none}`
  + `${ID} button{flex-shrink:0;box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;width:${CARD.close}px;height:${CARD.close}px;padding:${CLOSE_HANG}px;margin:${closeTopMargin(CARD.barLine)}px -${CLOSE_HANG}px ${closeTopMargin(CARD.barLine)}px 0;border:0;border-radius:50%;background:none;color:rgba(0,0,0,.54);cursor:pointer}`
  + `${ID} svg{width:${CARD.closeGlyph}px;height:${CARD.closeGlyph}px;fill:currentColor}`
  // a phone: from the corner row's left edge, clear of the zoom column at the right, and compact: one row of the
  // repository's name (two short lines at most), Make yours free and the X (architecture-public.mjs)
  + `@media (max-width:599.95px){${ID}{bottom:${archBarBottom(ARCH_BAR_LIFT)};left:${ARCH_BAR_PHONE_LEFT}px;transform:none;max-width:calc(100vw - ${ARCH_BAR_PHONE_LEFT + ARCH_BAR_PHONE_RIGHT}px)}`
  + `${ID}>div{flex-wrap:nowrap}`
  + `${ID} p{flex:0 1 auto;min-width:0;font-size:13px;line-height:18px;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;overflow-wrap:anywhere}`
  + `${ID} a{flex-shrink:0;white-space:nowrap}`
  + `${ID} [data-arch-tail],${ID} [data-arch-long],${ID} a[data-arch-try]{display:none}${ID} [data-arch-short]{display:inline}}`
  // a tablet: one row as well (architecture-public.mjs ARCH_BAR_TABLET_QUERY): the name on one line without its tail,
  // the buttons whole
  + `@media ${ARCH_BAR_TABLET_QUERY}{${ID}>div{flex-wrap:nowrap}`
  + `${ID} p{flex:0 1 auto;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}`
  + `${ID} a{flex-shrink:0;white-space:nowrap}${ID} [data-arch-tail]{display:none}}`
  + `@media (pointer: coarse) and (max-width:599.95px){${ID} a{min-height:44px}${ID} button{min-width:44px;min-height:44px;margin:0 -${TAP_HANG}px 0 0}}`
  + `${ID}.sb-dark{background:#23362d;color:#f5f3e9;border-color:rgba(255,255,255,.16)}`
  + `${ID}.sb-dark a[data-arch-make]{background:#f2ce8b;color:#17251f}`
  + `${ID}.sb-dark a[data-arch-try]{border-color:rgba(242,206,139,.5);color:#f2ce8b}`
  + `${ID}.sb-dark button{color:#fff}`
  + '</style>'

// Shown before the first paint for whom the app shows these words: top-level, not an embed, nobody signed in in this
// browser (Meteor's login token). Dark mode as the app keeps it (the shell reads the same key). Unseen until its face
// has come (ARCH_BAR_FONT above). A cookie notice not yet answered (its cookie or its stored copy, as CookieNotice.jsx
// reads them) goes first (owner 2026-12-17): the bar keeps its place unseen (sb-wait-turn) until the app gives it the
// foot, once the notice is answered (ArchitectureViewerBar.jsx, bottom-popups.mjs).
const SCRIPT = `<script>(function(){try{var b=document.getElementById("${ARCH_BAR_ID}");if(!b)return;`
  + 'if(window.self!==window.top||/[?&]isEmbedded=true(&|$)/.test(location.search)||localStorage.getItem("Meteor.loginToken"))return;'
  + `try{if(!/(?:^|;\\s*)${COOKIE_NOTICE_COOKIE}=true(?:;|$)/.test(document.cookie)&&localStorage.getItem("${COOKIE_NOTICE_KEY}")!=="answered")b.classList.add("sb-wait-turn")}catch(e){}`
  + 'if(localStorage.getItem("mui-mode")==="dark")b.classList.add("sb-dark");b.hidden=false;'
  + `var fs=document.fonts,F="${ARCH_BAR_FONT}";if(!fs||!fs.check||!fs.load||fs.check(F))return;`
  + 'b.classList.add("sb-font-wait");var d=0,go=function(plain){if(d)return;d=1;if(plain)b.classList.add("sb-font-plain");b.classList.remove("sb-font-wait")};'
  + `fs.load(F).then(function(l){go(!l||!l.length)},function(){go(1)});setTimeout(function(){go(1)},${ARCH_BAR_FONT_WAIT_MS})`
  + '}catch(e){}})()</script>'

// MUI's Close icon (@mui/icons-material/Close)
const CLOSE = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg>'

/**
 * The bar for a slate the recipe opens to anyone with its link (`repo`: owner/name, what architecturePublic.view
 * answers); '' without a slate id. Hidden in the HTML; its script shows it to a visitor the app would show these words.
 */
export function archBarShellHtml({ shareId, repo } = {}) {
  if (typeof shareId !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(shareId)) return ''
  const words = viewerBarWords({ repo: typeof repo === 'string' ? repo : null, signedOut: true })
  const make = recipeInstallPath(ARCH_BAR_RECIPE)
  return `${STYLE}<div id="${ARCH_BAR_ID}" role="region" aria-label="About this architecture" data-arch-viewer-bar="" data-sb-card="arch-bar" data-sb-card-variant="bar" data-share="${esc(shareId)}" hidden>`
    + `<div data-sb-card-row=""><p>${esc(words.head)}<span data-arch-tail="">${esc(words.tail)}</span></p>`
    + `<a href="${esc(make)}" data-arch-make=""><span data-arch-long="">${esc(words.make)}</span><span data-arch-short="">${esc(words.makeShort)}</span></a>`
    + `<a href="/signup" data-arch-try="">${esc(words.try)}</a></div>`
    + `<button type="button" aria-label="Close" data-arch-close="" data-sb-card-close="">${CLOSE}</button></div>${SCRIPT}`
}
