// A public slate's name, in the served HTML of /canvas/<id> (canvas cold load, 2026-12-13). Someone who opens a shared
// slate's link reads its name over a quiet board the moment the page arrives, instead of a blank page and then the boot
// splash while 2 MB of app and engine download. Lighthouse mobile put a guest's cold /canvas at LCP 4.8 s (PROD) and 10-11 s
// on a local production build: the largest paint was the slate's name in the app's header, drawn only once the app, the
// canvas chunk and slates.open had all arrived. Now that name is in the HTML, larger than anything the app draws over it,
// so the largest paint is the server's.
//
// Shown for a slate anyone may find and open (share-image.mjs publicSlate), under its name (slateShareText, the name
// the page's share card already carries) or, for one nobody named, a plain 'A slate on Slatebox' (canvasShellTitle). An
// unlisted slate anyone holding its link opens (no password, no end date: link-only-slate.mjs) gets its name,
// by the slate's own address and by the one the share dialog copies (/canvas/<the link's key>),
// only, over the five empty outlines, never its notes (canvas phone LCP 2026-12-14: whoever has the link sees the name in
// the app's header anyway; without it the app's header was the largest paint, 9.7 s on a phone). So does a Living
// architecture slate its recipe opens to anyone with the link, with its viewer bar (arch-bar-shell.mjs, 2026-12-14).
// Any other slate keeps the boot splash, so a private slate's name is never in a page served to someone who may not
// open it (own-name-shell.mjs: its own person's browser may put the name there by itself). Never on an embed (/canvas/<id>/<note>/<embed>).
//
// On a phone (a coarse pointer, the shorter side under 600: phoneView.mjs isPhoneView) the app says "Slates open in view
// mode here." in a box under its header once the slate is drawn (PhoneAppBanner.jsx). Drawn after the whole app, over a
// wide slate framed small, that box was the largest paint: Lighthouse read LCP 11.2 s on PROD's 60-note unlisted slate.
// The shell paints the same box in the same place first (PHONE_NOTICE), each line a little larger, for a visitor the app
// will show it to (not signed in, not dismissed, not embedded, not a course's step): the app's later box is never larger.
//
// It stays on screen until the app has drawn the slate (Canvas.jsx marks the page drawn: page-drawn.mjs), never only the
// app's header or its own loading mark; leaving the address, or 12 s, hands off too (client/main.jsx ServerPageHandOff).
// The app's header (a fixed bar, z-index 1100) and its dialogs stay above it, so Sign in and every message still show.
//
// MIT, runs without Meteor; server/startup.js appends it to the body of /canvas/<id> (and canvasShellHead() to the head).
import { NEW_SHELL_FONT } from './new-shell.mjs'
import { SHELL_BOARD, canvasShellBoardHtml } from './canvas-shell-board.mjs'
import { PHONE_VIEW } from '../../imports/api/common/workshop-phone-view.mjs'
import { publicSlate, slateShareText } from '../common/share-image.mjs'
import { COOKIE_NOTICE_COOKIE, COOKIE_NOTICE_KEY } from '../../imports/api/common/cookie-notice.mjs'
import { PHONE_BANNER_KEY, PHONE_EDIT_KEY, PHONE_SHORT_SIDE, phoneBanner } from '../../imports/ui/common/phoneView.mjs'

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

/**
 * The phone's view-mode box (PhoneAppBanner.jsx): the app's sizes (its first line 13.5 px semibold, the others 12.5 px),
 * and how much larger the shell sets them, so the app's later paint of the same words is never strictly larger.
 */
export const PHONE_NOTICE = Object.freeze({ app: Object.freeze({ main: 13.5, line: 12.5 }), bias: 1.04 })
const PHONE_NOTICE_SIZES = Object.freeze({ main: Math.round(PHONE_NOTICE.app.main * PHONE_NOTICE.bias * 10) / 10, line: Math.round(PHONE_NOTICE.app.line * PHONE_NOTICE.bias * 10) / 10 })

/**
 * The box's lines the shell paints: the app's own lines that never depend on Edit (phoneView.mjs phoneBanner with
 * offerEdit false), for this server's settings (an app store named in settings.public.mobile changes the first line).
 * The app adds "Tap Edit to make changes." as a line of its own for someone who may edit: smaller than the first.
 */
export function phoneNoticeLines(settings) {
  const banner = phoneBanner({ settings, storage: null, offerEdit: false })
  return banner ? [banner.text, ...banner.editLines] : []
}
const LATIN = 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD'
export const CANVAS_SHELL_STYLE = '<style>'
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
  // the phone's view-mode box, where PhoneAppBanner.jsx draws it (64 px under the top, 8 px in from each side, the theme's
  // info colors), each line PHONE_NOTICE.bias larger than the app's (13.5 px and 12.5 px)
  + `#${CANVAS_SHELL_ID} .sb-canvas-notice{position:absolute;z-index:1;top:calc(64px + env(safe-area-inset-top));left:8px;right:8px;box-sizing:border-box;`
  + 'padding:8px 12px;border-radius:20px;background:#e5f6fd;color:#014361;text-align:left;font-family:sb-canvas-title,Manrope,system-ui,sans-serif;'
  + 'box-shadow:0 3px 3px -2px rgba(0,0,0,.2),0 3px 4px 0 rgba(0,0,0,.14),0 1px 8px 0 rgba(0,0,0,.12)}'
  + `#${CANVAS_SHELL_ID} .sb-canvas-notice[hidden]{display:none}#${CANVAS_SHELL_ID}.sb-dark .sb-canvas-notice{background:#071318;color:#b8e7fb}`
  + `#${CANVAS_SHELL_ID} .sb-canvas-notice p{margin:0;line-height:1.3;font-size:${PHONE_NOTICE_SIZES.line}px;font-weight:400}`
  + `#${CANVAS_SHELL_ID} .sb-canvas-notice p:first-child{font-size:${PHONE_NOTICE_SIZES.main}px;font-weight:600}`
  + '</style>'

/**
 * The canvas page's foot while a cookie notice is unanswered (main.css: padding-bottom of .sb-canvas-page, the notice's
 * band --sb-cookie-strip and the gap under it), wide and under 600 px. The live canvas (#slateCanvas) ends there, so the
 * shell's picture does too, framed in the same box: framed in the whole height it was 56 px taller than the canvas on a
 * phone and the notes moved at the hand-off (canvas hand-off CLS, 2026-12-16).
 */
export const COOKIE_ROOM = Object.freeze({ wide: 'calc(max(12px,env(safe-area-inset-bottom)) + 68px)', phone: 'calc(max(8px,env(safe-area-inset-bottom)) + 48px)' })

// The slate's first view (canvas-shell-board.mjs), when the shell carries one: the notes where the engine will draw them,
// the name in the header's place (a 24 px line, larger than the header's own 20 px name, which paints over it), and the
// opening line at the foot. The notes are the largest paint now: each one's words are set a little larger than the
// engine sets them, so the engine's paint of the same note is never larger.
const BOARD_STYLE = '<style>'
  + `#${CANVAS_SHELL_ID}.sb-canvas-board{display:block;padding:0}`
  + `#${CANVAS_SHELL_ID}.sb-canvas-board .sb-canvas-top{position:absolute;top:0;left:0;right:0;height:${SHELL_BOARD.headerPx}px;box-sizing:border-box;display:flex;align-items:center;gap:12px;padding:0 20px;text-align:left}`
  + `#${CANVAS_SHELL_ID}.sb-canvas-board h1{max-width:none;font-size:24px;line-height:1.2;letter-spacing:-.01em;-webkit-line-clamp:1;padding-bottom:0}`
  + `#${CANVAS_SHELL_ID}.sb-canvas-board .sb-canvas-kind{display:none}`
  + `#${CANVAS_SHELL_ID}.sb-canvas-board .sb-canvas-line{position:absolute;left:0;right:0;bottom:16px;font-size:14px;text-align:center}`
  + `#${CANVAS_SHELL_ID} .sb-canvas-view{position:absolute;top:${SHELL_BOARD.headerPx}px;left:0;right:0;bottom:0;overflow:hidden}`
  // the room the canvas page keeps at its foot for a cookie notice not yet answered (main.css body:has(.sb-cookie)
  // .sb-canvas-page): the live canvas is that much shorter, so the picture is framed in the same box (COOKIE_ROOM)
  + `#${CANVAS_SHELL_ID}.sb-cookie-room .sb-canvas-view{bottom:${COOKIE_ROOM.wide}}`
  + `@media (max-width:599.95px){#${CANVAS_SHELL_ID}.sb-cookie-room .sb-canvas-view{bottom:${COOKIE_ROOM.phone}}}`
  + `#${CANVAS_SHELL_ID} .sb-canvas-world{position:absolute;left:0;top:0;transform-origin:0 0}`
  + `#${CANVAS_SHELL_ID} .sb-l{position:absolute;left:0;top:0;overflow:visible;fill:none;stroke-linecap:round}`
  + `#${CANVAS_SHELL_ID} .sb-n{position:absolute;box-sizing:border-box;display:flex;padding:7px 5px;isolation:isolate;transform-origin:50% 50%}`
  + `#${CANVAS_SHELL_ID} .sb-n>i{position:absolute;inset:0;z-index:-1;box-sizing:border-box}`
  + `#${CANVAS_SHELL_ID} .sb-n>span{position:relative;flex:none;line-height:1.3;white-space:pre-line;overflow-wrap:anywhere}`
  + `#${CANVAS_SHELL_ID} .sb-t{position:absolute;white-space:nowrap;font-weight:700;line-height:1.2;font-family:system-ui,sans-serif}`
  // a workshop board's phone view on a window under 600 wide, its usual view on any other (the script keeps only one)
  + `@media (max-width:${PHONE_VIEW.under - 0.02}px){#${CANVAS_SHELL_ID} .sb-d{display:none}}@media (min-width:${PHONE_VIEW.under}px){#${CANVAS_SHELL_ID} .sb-p{display:none}}`
  + '</style>'

// Dark mode as the app keeps it (the boot splash reads the same key). With a board: a window under 600 wide keeps the
// board's phone view when it has one, any other its usual view (the other is taken out). Each note grows to its words as
// the engine's notes do (never shrinks). The usual view is framed in the area under the header as the engine frames a
// slate (PanZoom.fit, canvas-shell-board.mjs shellFit): fitted, never past 100%, centered. A phone view is framed as the
// canvas frames a board on a phone (PanZoom.fitWidth, shellPhoneFit): its box at the window's width, never past 100%,
// from its top. It runs before the first paint.
const SCRIPT = '<script>(function(){try{var el=document.getElementById("' + CANVAS_SHELL_ID + '");if(!el)return;'
  + 'if(localStorage.getItem("mui-mode")==="dark")el.classList.add("sb-dark")}catch(e){}'
  // the page kept for offline use opens any address (public/sw.js): on another one than its own it names nothing
  + 'try{var sh=el.getAttribute("data-share");if(sh&&location.pathname.split("/")[2]!==sh){el.parentNode.removeChild(el);return}}catch(e){}'
  // the phone's view-mode box, for whom the app shows it: a phone, top-level, not embedded, not a course's step, the box
  // not dismissed, nobody signed in (someone signed in may own the slate, which opens editing), not editing this slate
  + 'try{var nt=el.querySelector(".sb-canvas-notice"),qs=location.search,id=location.pathname.split("/")[2];'
  + 'if(nt&&window.matchMedia&&matchMedia("(pointer: coarse)").matches&&Math.min(innerWidth,innerHeight)<' + PHONE_SHORT_SIDE
  + '&&window.self===window.top&&!/[?&]isEmbedded=true(&|$)/.test(qs)&&!/[?&]learn=/.test(qs)'
  + '&&localStorage.getItem("' + PHONE_BANNER_KEY + '")!=="dismissed"&&!localStorage.getItem("Meteor.loginToken")'
  + '&&(JSON.parse(sessionStorage.getItem("' + PHONE_EDIT_KEY + '")||"[]")||[]).indexOf(id)<0)nt.hidden=false}catch(e){}'
  // a cookie notice the app will show (CookieNotice.jsx: not answered by its cookie or its stored copy) keeps its room
  + `try{if(!/(?:^|;\\s*)${COOKIE_NOTICE_COOKIE}=true(?:;|$)/.test(document.cookie)&&localStorage.getItem("${COOKIE_NOTICE_KEY}")!=="answered")el.classList.add("sb-cookie-room")}catch(e){}`
  + 'try{var v=el.querySelector(".sb-canvas-view"),w=v&&v.firstChild;if(!w)return;'
  + 'var cw=v.clientWidth,ch=v.clientHeight,p=v.querySelector(".sb-p");'
  + 'if(p&&cw<' + PHONE_VIEW.under + '){v.removeChild(w);w=p}else if(p)v.removeChild(p);'
  + 'var W=+w.getAttribute("data-w"),H=+w.getAttribute("data-h"),n=w.children,b=0,i;'
  + 'for(i=0;i<n.length;i++)if(n[i].className==="sb-n")b=Math.max(b,n[i].offsetTop+n[i].offsetHeight);'
  + 'var f=w.getAttribute("data-fit");'
  + 'if(f){f=f.split(" ").map(Number);w.style.height=Math.max(H,b)+"px";'
  + 'var q=f[4],ww=Math.max(cw,f[2]+q*2),k=cw/ww,hh=ch/k,x=f[0]+f[2]/2-ww/2,y=f[3]+q*2<=hh?f[1]+f[3]/2-hh/2:f[1]-q;'
  + 'w.style.transform="translate("+(-x*k)+"px,"+(-y*k)+"px) scale("+k+")";return}'
  + 'H=Math.max(H,b+' + SHELL_BOARD.padding + ');w.style.height=H+"px";'
  + 'var s=Math.min(cw/W,ch/H,1);'
  + 'w.style.transform="translate("+(cw-W*s)/2+"px,"+(ch-H*s)/2+"px) scale("+s+")"}catch(e){}})()</script>'

/**
 * Whether anyone holding the slate's link opens it, though nobody can find it: unlisted, not private, and its link has no
 * password or end date (`openLink`: link-only-slate.mjs read the link's row and found none; slate-access.js canReadSlate). Such a
 * slate's page shows its name only (no notes: canvasShellBoard is for a public slate alone).
 */
export const linkOnlySlate = (slate, { openLink = false } = {}) => Boolean(slate?.options?.isUnlisted && !slate.options.isPrivate && openLink === true)

/**
 * A slate's own name as the shell shows it, or for one nobody named the plain one: for a slate anyone with its link
 * opens (an unlisted one, canvasShellTitle; a Living architecture slate its recipe opens, server/startup.js).
 */
export function plainShellTitle(rawName) {
  const name = typeof rawName === 'string' ? rawName.replace(/\s+/g, ' ').trim().slice(0, 120).replace(/[\uD800-\uDBFF]$/, '') : ''
  return name && !/^untitled( slate)?$/i.test(name) ? name : CANVAS_SHELL_WORDS.kind
}

/**
 * The name the shell shows for a slate, or null for none: a public slate's own name (slateShareText), or for a public
 * slate nobody named ('Untitled slate', or no name) a plain one, so its notes still paint from the HTML; an unlisted slate
 * anyone with its link opens (linkOnlySlate), its own name or the plain one. A private slate, or an unlisted one behind a
 * password or an end date, has none.
 */
export function canvasShellTitle(slate, { openLink = false } = {}) {
  if (!slate) return null
  if (publicSlate(slate)) return slateShareText(slate)?.title || CANVAS_SHELL_WORDS.kind
  if (!linkOnlySlate(slate, { openLink })) return null
  return plainShellTitle(slate.options.name)
}

/**
 * What the app's header says of the slate once it has loaded it (CanvasToolbar.jsx): its own name as stored (the
 * header shows 'Untitled slate' for none) and who may see it ('private', 'unlisted', 'public' or '', in the header's
 * order). The shell carries it (canvasShellHtml `header`) so the header names the slate the same way from its first
 * frame, instead of 'Untitled slate' until the slate has loaded and then the name and its line: on a phone that moved
 * the header's name and Sign in at the hand-off (canvas hand-off CLS, 2026-12-16). Only for a page that shows the
 * shell, whose name the header shows anyway to whoever opens it.
 */
export function shellHeaderOf(slate) {
  const options = slate?.options
  if (!options) return null
  const visibility = ['private', 'unlisted', 'public'].find((kind) => options[`is${kind[0].toUpperCase()}${kind.slice(1)}`]) ?? ''
  return { name: typeof options.name === 'string' ? options.name : '', visibility }
}

/** For the <head> of a page served with the shell: the name's face, asked for at once (the name waits for it). */
export const canvasShellHead = () => `<link rel="preload" href="${CANVAS_SHELL_FONT}" as="font" type="font/woff2" crossorigin>`

// The app's header's words for the slate (shellHeaderOf), with the slate's share id: read by the app
// (imports/api/client/shell-header.mjs) until it has loaded the slate itself.
function headerAttributes(header) {
  if (!header || typeof header.share !== 'string' || !SLATE_ID.test(header.share)) return ''
  const visibility = ['private', 'unlisted', 'public'].includes(header.visibility) ? header.visibility : ''
  return ` data-share="${esc(header.share)}" data-name="${esc(typeof header.name === 'string' ? header.name : '')}" data-visibility="${visibility}"`
}

/**
 * The shell for a public slate's name (`title`, from slateShareText); '' without one. With `board` (canvasShellBoard, the
 * same public slate's first view) its notes are drawn where the engine will draw them; without, five empty outlines.
 * With `header` ({ share, ...shellHeaderOf(slate) }) the app's header names the slate from its first frame.
 */
export function canvasShellHtml(title, { board = null, settings = null, header = null } = {}) {
  const name = typeof title === 'string' ? title.replace(/\s+/g, ' ').trim().slice(0, 120) : ''
  if (!name) return ''
  const data = headerAttributes(header)
  // the phone's view-mode box: hidden until the script finds a phone the app will show it on
  const lines = phoneNoticeLines(settings)
  const notice = lines.length ? `<div class="sb-canvas-notice" hidden>${lines.map((line) => `<p>${esc(line)}</p>`).join('')}</div>` : ''
  // (an untitled slate's plain name is that line already: said once)
  const kindLine = name === CANVAS_SHELL_WORDS.kind ? '' : `<p class="sb-canvas-kind">${esc(CANVAS_SHELL_WORDS.kind)}</p>`
  const drawn = canvasShellBoardHtml(board)
  if (drawn) {
    const background = board.background ? ` style="background:${esc(board.background)}"` : ''
    return `${CANVAS_SHELL_STYLE}${BOARD_STYLE}<main id="${CANVAS_SHELL_ID}" class="sb-canvas-board" aria-labelledby="sb-canvas-title"${data}${background}>${drawn}`
      + `<div class="sb-canvas-top">${kindLine}<h1 id="sb-canvas-title">${esc(name)}</h1></div>`
      + `<p class="sb-canvas-line" role="status">${esc(CANVAS_SHELL_WORDS.opening)}</p>${notice}</main>${SCRIPT}`
  }
  const notes = SHELL_NOTES.map(([x, y, w, h]) => `<i class="sb-canvas-note" style="left:${x}%;top:${y}%;width:${w}%;height:${h}%"></i>`).join('')
  return `${CANVAS_SHELL_STYLE}<main id="${CANVAS_SHELL_ID}" aria-labelledby="sb-canvas-title"${data}><div aria-hidden="true">${notes}</div>`
    + `${kindLine}<h1 id="sb-canvas-title">${esc(name)}</h1>`
    + `<p class="sb-canvas-line" role="status">${esc(CANVAS_SHELL_WORDS.opening)}</p>${notice}</main>${SCRIPT}`
}
