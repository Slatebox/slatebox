// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// The first page of /login and /signup, in the HTML itself (2026-12-19). Both were the boot splash until the whole app had
// run, and /signup then made a guest, loaded My slates and slid its form over it: on a phone the heading came after 6.9 s
// and 9.3 s (Lighthouse mobile, local production build). Now the page arrives with its heading and its form, laid out as
// Login.jsx and common/Register.jsx draw them, and the app takes it over (imports/api/common/auth-hand-off.mjs): what was
// typed, the field the person is in and what they pressed go to the app's form in one frame.
//
// A form sent before the app is here is kept, not sent: the script holds it (it listens before the form is parsed), and
// the form is a POST in any case, so an address or a password never lands in the page's own address.
//
// Nothing here is about the visitor: the words are the same for everyone, the ways to sign in are the server's own (none
// under "SSO only"), and the address's query is read in the browser. The page stays hidden, and the boot splash shows as
// before, for a browser that holds a session (a member never sees the form flash by), and for an address whose page starts
// with something else (the Business plan picked, a refused single sign-on).
//
// MIT, runs without Meteor; server/startup.js puts it first in the body (first-load/page-lead.mjs).
import { AUTH_SHELL_ID } from '../../imports/api/common/auth-hand-off.mjs'
import { PROVIDERS } from '../../imports/api/common/social-signin.mjs'
import { SIGNED_OUT_KEY } from '../../imports/api/common/sign-out.mjs'
import { SIGNED_IN_BEFORE_KEY, loginWelcome, registrationCopy } from '../../imports/ui/common/accountCopy.mjs'
import { PROVIDER_NAMES } from '../../imports/ui/classes/school-signin.mjs'
import { PASSKEY_WORDS } from '../../imports/ui/passkeys/passkey-copy.mjs'
import { signupNote } from '../../imports/ui/pages/signup-return.mjs'
import { HEADING_FONT } from './sign-in-head.mjs'
import { NEW_SHELL_FONT, NEW_SHELL_PHONE_TAP } from './new-shell.mjs'
import { withoutTrailingSlashes } from '../../imports/api/common/trailing-slashes.mjs'

/**
 * The page a path is served with ('login' | 'signup'), or null. Under "SSO only" there is no sign-up form, nor on a server
 * that takes in only people it invited (self-host-setup/guard.mjs signupMode): what was typed there could go nowhere.
 */
export function authShellPage(pathname, { ssoOnly = false, inviteOnly = false } = {}) {
  if (pathname === '/login') return 'login'
  return pathname === '/signup' && !ssoOnly && !inviteOnly ? 'signup' : null
}

/**
 * A form sent without the page's script (a password manager that sends a form by itself, form.submit()) arrives here as a
 * POST. Nothing in it is read: the person is sent back to the page, where the app signs them in. Meteor's own answer to a
 * POST is an empty 405, a blank page. So a form on another site can do no more than open the page.
 */
export function authFormHandler() {
  return (req, res, next) => {
    const path = withoutTrailingSlashes(String(req.originalUrl || req.url || '').split('?')[0])
    if (req.method !== 'POST' || (path !== '/login' && path !== '/signup')) return next()
    res.statusCode = 303
    res.setHeader('Location', path)
    res.setHeader('Cache-Control', 'no-store')
    return res.end()
  }
}

const esc = (value) => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
const LATIN = 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD'
const P = `#${AUTH_SHELL_ID}`
/** px added to the words' size: the app's own, drawn later, is then never the larger paint (new-shell.mjs NEW_SHELL_LAYOUT). */
export const LIFT = 0.1

// The app's own sizes (Login.jsx, common/Register.jsx and the theme), so nothing moves when it takes over. The words wait for
// their faces (font-display: block, both asked for from the head), so they paint once.
const STYLE = '<style>'
  + `@font-face{font-family:sb-auth-words;font-style:normal;font-weight:200 800;font-display:block;src:url(${NEW_SHELL_FONT}) format("woff2");unicode-range:${LATIN}}`
  + `@font-face{font-family:sb-auth-title;font-weight:700;font-display:block;src:url(${HEADING_FONT}) format("truetype")}`
  + `${P}{--ink:#213d32;--soft:#53685b;--paper:#fffef8;--edge:#d3d7c9;--main:#254b3b;--main-half:rgba(37,75,59,.5);--on:#fff;--page:#f8f7ef;--field:rgba(0,0,0,.23);--focus:#39604c;`
  + 'position:fixed;inset:0;z-index:2;overflow:auto;scroll-padding-bottom:72px;background:var(--page);color:var(--ink);font:16px/1.5 sb-auth-words,Manrope,system-ui,sans-serif;-webkit-font-smoothing:antialiased}'
  + `${P}.sb-dark{--ink:#f5f3e9;--soft:#bdcdbd;--paper:#23362d;--edge:#475e50;--main:#f2ce8b;--main-half:rgba(242,206,139,.5);--on:#17251f;--page:#17251f;--field:rgba(255,255,255,.23);--focus:#bed7b5;color-scheme:dark}`
  + `${P},${P} *{box-sizing:border-box}${P} h1,${P} p{margin:0}${P} a{color:inherit}`
  // buttons, as the theme draws them
  + `${P} .b{display:flex;align-items:center;justify-content:center;gap:8px;position:relative;width:100%;margin:0;padding:5px 15px;border:1px solid transparent;border-radius:24px;background:transparent;color:var(--main);font:inherit;font-size:14px;font-weight:650;line-height:24.5px;text-align:center;text-decoration:none;cursor:pointer;-webkit-tap-highlight-color:transparent}`
  + `${P} .b.l{padding:7px 21px;font-size:15px;line-height:26.25px}${P} .b.o{border-color:var(--main-half)}${P} .b.f{background:var(--main);color:var(--on)}`
  + `${P} .b.s{width:auto;padding:3px 4px;font-size:13px;line-height:22.75px;font-weight:600;color:var(--soft)}`
  + `${P} .b.way{border-color:var(--edge);color:var(--ink);font-weight:600}`
  + `${P} .b svg{flex:none;width:22px;height:22px;margin-left:-4px;fill:currentColor}`
  + `${P} .b[aria-busy]{cursor:progress}${P} .b[aria-busy]::after{content:"";position:absolute;right:16px;top:50%;width:16px;height:16px;margin-top:-8px;border:2px solid currentColor;border-right-color:transparent;border-radius:50%;animation:sb-auth-turn 1s linear infinite}@keyframes sb-auth-turn{to{transform:rotate(1turn)}}`
  + `${P} :is(a,button):focus-visible{outline:3px solid var(--main);outline-offset:2px}`
  // a field, its words inside until it has any (the app's outlined field)
  + `${P} .w{position:relative}${P} .w input{display:block;width:100%;height:40px;margin:0;padding:0 14px;border:1px solid var(--field);border-radius:10px;background:transparent;color:inherit;font:inherit;line-height:23px;outline:0}`
  + `${P} .w input:hover{border-color:var(--ink)}${P} .w input:focus{border:2px solid var(--focus);padding:0 13px}`
  + `${P} .w label{position:absolute;left:9px;top:9px;padding:0 5px;background:var(--page);color:var(--soft);line-height:23px;pointer-events:none;transform-origin:0 0}`
  + `${P} .w input:focus+label,${P} .w input:not(:placeholder-shown)+label{transform:translateY(-18px) scale(.75)}${P} .w input:focus+label{color:var(--focus)}`
  + `${P} .w input:-webkit-autofill+label{transform:translateY(-18px) scale(.75)}`
  + `${P} .h{margin:4px 14px 0;font-size:12px;line-height:1.66;color:var(--soft)}`
  + `${P} .or{display:flex;align-items:center;color:var(--soft);font-size:14px;line-height:1.5;white-space:nowrap}${P} .or::before,${P} .or::after{content:"";flex:1;border-top:1px solid var(--edge)}${P} .or span{padding:0 9.6px}`
  // what became of a page that does not come: a strip along the bottom of the screen, in sight whatever ways to sign in there
  // are above it. It is the page's last part, so nothing moves when it comes and nothing is under it at the page's end.
  // The foot of the screen is its alone: this page lies over the app, whose cookie notice is seen once this page has gone.
  + `${P} .strip{position:sticky;bottom:0;display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:4px 12px;padding:10px 16px calc(10px + env(safe-area-inset-bottom));border-top:1px solid var(--edge);background:var(--paper);text-align:center}`
  + `${P} .strip:not(.on){height:0;padding:0;border:0;overflow:hidden}${P} .late{font-size:14px;line-height:21px;color:var(--ink)}${P} .b.again{padding:3px 14px;border-color:var(--main-half);color:var(--main)}`
  + `${P} .heard{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}`
  + `@media (prefers-reduced-motion:reduce){${P} .b[aria-busy]::after{animation:none}}`
  + `${NEW_SHELL_PHONE_TAP}{${P} .b{min-height:44px}}`
// both pages: the bar, the heading, the ways in, the fields and the main button
const PAGE_STYLE = `${P} header{display:flex;align-items:center;justify-content:space-between;padding:12px 20px;border-bottom:1px solid var(--edge);background:var(--paper)}`
  + `${P} .brand{display:inline-flex;align-items:center;gap:8px;text-decoration:none;font-size:23px;font-weight:800;letter-spacing:-.055em}${P} .brand img{display:block}`
  + `${P} main{max-width:444px;margin:0 auto;padding:40px 16px 48px}`
  + `${P} h1{margin-bottom:12px;font-family:sb-auth-title,"Archivo Narrow",Arial,sans-serif;font-weight:700;font-size:${44 + LIFT}px;line-height:${44 * 1.02}px;letter-spacing:-.01em;text-align:center}`
  + `${P} .lede{margin-bottom:24px;font-size:${17 + LIFT}px;line-height:24.65px;color:var(--soft);text-align:center}`
  + `${P} .ways{display:grid;gap:10px}${P} .ways .or{margin-top:8px}`
  + `${P} form{display:flex;flex-direction:column}${P} .w{margin:16px 0 8px}${P} .go{margin:16px 0 8px}`
  + `@media (min-width:600px){${P} main{padding-left:24px;padding-right:24px}}`
  + `@media (min-width:900px){${P} header{padding-left:48px;padding-right:48px}${P} main{padding-top:64px}${P} h1{font-size:${56 + LIFT}px;line-height:${56 * 1.02}px}}`
const LOGIN_STYLE = `${P} .mode{width:auto;min-width:64px;padding:3px 9px;font-size:13px;line-height:22.75px;border-color:var(--main-half)}`
  + `${P} .sso{display:grid;gap:8px;margin-bottom:16px}${P} .sso .b:not(.f){padding:6px 8px;border:0;font-weight:600}`
  + `${P} .school{display:flex;flex-direction:column;gap:8px;margin:8px 0 10px}${P} .key{margin:8px 0}`
  + `${P} .row{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px}${P} .new{margin:24px 0}${P} .else{display:grid;gap:10px}${P} .else .b:last-child{padding:6px 8px;border:0;font-weight:600}`
  + `${P} .terms{padding-top:32px;line-height:24px;text-align:center}${P} .terms span{font-size:12px;line-height:19.2px;color:var(--soft)}${P} .terms a{color:var(--ink)}`
const SIGNUP_STYLE = `${P} header button{flex:none;display:grid;place-items:center;width:40px;height:40px;margin:-6px -8px -6px 0;padding:8px;border:0;border-radius:50%;background:transparent;color:var(--ink);cursor:pointer}${P} header svg{width:24px;height:24px;fill:currentColor}`
  + `${P} .note{margin-bottom:24px;font-size:14px;font-weight:600;line-height:1.43;color:var(--main);text-align:center}`
  + `${P} .choice{display:flex;margin-top:4px}${P} .choice .b{width:auto;padding:6px 8px;border:0;font-weight:600}${P} .no{margin-top:8px;padding:6px 8px;border:0;font-weight:600}`
  + `${NEW_SHELL_PHONE_TAP}{${P} header button{width:44px;height:44px;margin:0 -8px 0 0}}`

// last, and stronger than a button's own display: a button that waits (a passkey's, Try again) is not there until it is shown
const HIDDEN = `${P}[hidden],${P}${P} [hidden]{display:none}`

const ICONS = {
  key: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 10h-8.35C11.83 7.67 9.61 6 7 6c-3.31 0-6 2.69-6 6s2.69 6 6 6c2.61 0 4.83-1.67 5.65-4H13l2 2 2-2 2 2 4-4.04zM7 15c-1.65 0-3-1.35-3-3s1.35-3 3-3 3 1.35 3 3-1.35 3-3 3"></path></svg>',
  close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"></path></svg>',
}
const button = (name, look, words, icon = '', more = '') => `<button type="${name === 'submit' ? 'submit' : 'button'}" class="b ${look}" data-auth="${name}"${more}>${icon}${esc(words)}</button>`
const field = (name, label, attrs) => `<div class="w"><input id="${AUTH_SHELL_ID}-${name}" data-auth="${name}" name="${name}" placeholder=" " required ${attrs}><label for="${AUTH_SHELL_ID}-${name}">${label}<span aria-hidden="true"> *</span></label></div>`
// its passkey button waits for the script: only a browser that has passkeys shows it, as the app does
const PASSKEY = ' hidden data-auth-passkey=""'
const social = (ways) => (ways?.social || []).filter((name) => Object.hasOwn(PROVIDERS, name)).map((name) => button(`social:${name}`, 'l way', PROVIDERS[name].label)).join('')
const ways = (hint) => { const list = social(hint); return list ? `<div class="ways">${list}<div class="or" role="separator"><span>or with email</span></div></div>` : '' }
// a press was heard: said only (the button shows it)
const HEARD = '<p class="heard" role="status" data-auth-heard></p>'
// (its paragraph is there from the start, so a screen reader hears its words when they come)
const STRIP = '<div class="strip" data-auth-strip><p class="late" role="status" data-auth-late></p><button type="button" class="b s again" data-auth-again hidden>Try again</button></div>'

function loginHtml(hint, sso) {
  const words = loginWelcome(false)
  const back = loginWelcome(true)
  const school = (hint?.school || []).filter((name) => Object.hasOwn(PROVIDER_NAMES, name)).map((name) => button(`school:${name}`, 'o', `Log in with ${PROVIDER_NAMES[name]}`)).join('')
  const form = sso.only ? '' : `${school ? `<div class="school">${school}</div>` : ''}${ways(hint)}`
    + `<form method="post" action="/login" novalidate>${field('email', 'Email address', 'type="text" autocomplete="username webauthn"')}${field('password', 'Password', 'type="password" autocomplete="current-password"')}`
    + `${button('submit', 'l f go', 'Sign in')}${HEARD}${hint?.passkeys ? button('passkey', 'l o key', PASSKEY_WORDS.signIn, ICONS.key, PASSKEY) : ''}`
    + `<div class="row"><a class="b s" href="/recover" data-auth="forgot">Forgot password?</a>${button('link', 's', 'Email me a sign-in link')}</div></form>`
    + '<div class="or new" role="separator"><span>New to Slatebox?</span></div>'
    + '<div class="else"><a class="b l o" href="/signup" data-auth="create">Create an account</a><a class="b" href="/start" data-auth="start">Start a slate, no account needed</a></div>'
  return '<header><a class="brand" href="https://slatebox.com/"><img src="/brand/slatebox.svg" width="31" height="31" alt="">Slatebox</a>'
    + '<button type="button" class="b mode" data-auth="mode">Dark mode</button></header>'
    + `<main><h1 data-back="${esc(back.heading)}">${esc(words.heading)}</h1><p class="lede" data-back="${esc(back.lede)}">${esc(words.lede)}</p>`
    + `<div class="sso">${sso.enabled ? `<button type="button" class="b f" data-auth="company">${esc(sso.label || 'Sign in with SSO')} &rarr;</button>` : ''}${button('sso', '', 'Sign in with SSO')}</div>`
    + `${form || HEARD}<p class="terms"><span>By signing in or creating an account, you agree to the <a href="https://slatebox.com/terms/" target="_blank" rel="noopener">Terms of Service</a> and <a href="https://slatebox.com/privacy/" target="_blank" rel="noopener">Privacy Policy</a>.</span></p></main>`
}

function signupHtml(hint) {
  const copy = registrationCopy({ guest: true, intent: 'signup' })
  return `<header><span class="brand"><img src="/brand/slatebox.svg" width="31" height="31" alt="">Slatebox</span><button type="button" data-auth="close" aria-label="Close">${ICONS.close}</button></header>`
    + `<main><h1>${esc(copy.heading)}</h1><p class="lede">${esc(copy.lede)}</p>`
    + `<p class="note" data-auth-note hidden>${esc(signupNote('/oauth/consent?'))}</p>${ways(hint)}`
    + `<form method="post" action="/signup" novalidate>${field('email', 'Email address', `type="email" autocomplete="email" aria-describedby="${AUTH_SHELL_ID}-eh"`).replace('</div>', `<p class="h" id="${AUTH_SHELL_ID}-eh">${esc(copy.emailHelper)}</p></div>`)}`
    + `${field('password', 'Password', `type="password" autocomplete="new-password" aria-describedby="${AUTH_SHELL_ID}-ph"`).replace('</div>', `<p class="h" id="${AUTH_SHELL_ID}-ph">At least 8 characters.</p></div>`)}`
    + `${hint?.passkeys ? `<div class="choice"${PASSKEY}>${button('choice', '', PASSKEY_WORDS.useInstead)}</div>` : ''}`
    + `${button('submit', 'l f go', copy.action)}${HEARD}${button('dismiss', 'no', copy.dismiss)}</form></main>`
}

/**
 * How long the page waits for the app before it says so, from when it is shown, whatever is pressed meanwhile: a press never
 * makes a wait longer. A slow phone needs 4.6 s, a line of 400 kbit/s 16 s: so the first words only say what is going on.
 * Try again comes later (as start-wait.mjs DATA_MS): it fetches from the start what was still coming. At 200 kbit/s the app is
 * here after 30 s, and somebody who tried again every 11 s was still without it after ten times (2026-12-25).
 */
export const LATE_MS = 10000
export const AGAIN_MS = 45000
/** After the first press: the page is not coming. */
export const LOST_MS = 90000
export const LATE_WORDS = Object.freeze({ slow: 'Still loading. This can take a minute on a slow connection.', stuck: 'Still loading. Check your connection.', lost: 'Slatebox did not finish loading. Check your connection and try again.' })
/** The email address typed here, over Try again's reload: in this tab only, taken out as soon as the page is back. Never the password. */
export const AGAIN_KEY = 'slatebox:again-email'

/**
 * Shows the page and keeps what is done on it, ES5, run as soon as the page's own element is open, before its form is
 * parsed. The query stays in the browser: it goes on to Create an account as Login.jsx signupPath sends
 * it, and is never written into the page.
 */
export function authShellScript(page) {
  return '<script>(function(){'
    + `var d=document,w=window,l=location,el=d.getElementById("${AUTH_SHELL_ID}");if(!el)return;`
    + 'var s=w.sbAuth={want:null,at:null,down:false,ime:false,lost:lost},coarse=false,before=false,missing=false,losing=false,kept="",q;'
    + `try{kept=sessionStorage.getItem("${AGAIN_KEY}")||"";sessionStorage.removeItem("${AGAIN_KEY}")}catch(e){}`
    + 'function gone(){if(el.parentNode)el.parentNode.removeChild(el);w.sbAuth=undefined;w.removeEventListener("error",failed,true)}'
    // the app did not arrive (its script could not be fetched, or it stopped: client/main.jsx), so nothing here can be sent
    + 'function say(words){each("[data-auth-late]",function(p){p.textContent=words});each("[data-auth-strip]",function(x){x.className="strip on";clear(x)})}'
    // the button that was pressed, or Sign in, stays in sight above the strip where the strip would lie over it
    + 'function clear(x){var b=el.querySelector("[aria-busy]")||el.querySelector("[data-auth=submit]");if(!b)return;var r=b.getBoundingClientRect(),t=x.getBoundingClientRect().top;if(r.top<w.innerHeight&&r.bottom>t-8)el.scrollTop+=Math.ceil(r.bottom-t+8)}'
    + 'function calm(){each("[aria-busy]",function(x){x.removeAttribute("aria-busy")});each("[data-auth-heard]",function(p){p.textContent=""})}'
    + 'function again(){each("[data-auth-again]",function(x){x.hidden=false});each("[data-auth-strip]",clear)}'
    + `function retry(){each("[data-auth=email]",function(x){try{if(x.value)sessionStorage.setItem("${AGAIN_KEY}",x.value)}catch(e){}});l.reload()}`
    + `function lost(){if(!el.parentNode||missing)return;missing=true;calm();say("${LATE_WORDS.lost}");again()}`
    + 'function failed(e){var t=e.target;if(t&&t.tagName==="SCRIPT"&&/[?&]meteor_js_resource=true/.test(t.src)){if(d.readyState==="loading")d.addEventListener("DOMContentLoaded",lost);else lost()}}'
    + 'w.addEventListener("error",failed,true);'
    // still without the app: each said once, whether or not anything was pressed. The strip may come up under a finger, so it
    // waits for a press to end; once there it stays, also when something is pressed or typed after it.
    + 'function late(words,more){if(!el.parentNode||missing)return;if(s.down){setTimeout(function(){late(words,more)},100);return}say(words);if(more)more()}'
    // another address this HTML is kept for offline (public/sw.js), or one whose page starts with something else
    + `if(l.pathname.replace(/\\/+$/,"")!=="/${page}")return gone();`
    + `try{q=new URLSearchParams(l.search)${page === 'login' ? ';if(q.get("pay")||q.get("sso"))return gone()' : ''}}catch(e){return gone()}`
    // someone with a session here, or a member who signed out and came Back (sign-out.mjs mayStartGuest): the app decides
    + 'try{for(var i=localStorage.length;i--;)if(/^Meteor\\.loginToken/.test(localStorage.key(i)||""))return gone();'
    + (page === 'signup' ? `if(localStorage.getItem(${JSON.stringify(SIGNED_OUT_KEY)})==="1"){var n=performance.getEntriesByType("navigation")[0];if(n&&n.type==="back_forward")return gone()}` : '')
    + `before=localStorage.getItem(${JSON.stringify(SIGNED_IN_BEFORE_KEY)})==="1";`
    + 'var m=localStorage.getItem("mui-mode");if(m==="dark"||(m==="system"&&matchMedia("(prefers-color-scheme: dark)").matches))el.className="sb-dark"}catch(e){}'
    + 'try{coarse=matchMedia("(pointer: coarse)").matches}catch(e){}'
    + 'function each(sel,f){var a=el.querySelectorAll(sel);for(var i=a.length;i--;)f(a[i])}'
    + 'function named(t){t=t&&t.closest?t.closest("[data-auth]"):null;return t&&el.contains(t)?t:null}'
    + 'function mode(){each("[data-auth=mode]",function(b){b.textContent=el.className?"Light mode":"Dark mode"})}'
    // kept for the app: the button shows that it heard, and a page still without the app after a while says so (late)
    + 'function want(b,name){s.want=name;if(missing)return;calm();if(b)b.setAttribute("aria-busy","true");'
    + 'each("[data-auth-heard]",function(p){p.textContent="One moment. Slatebox is still loading."});'
    + `if(!losing){losing=true;setTimeout(lost,${LOST_MS})}}`
    // typing on after sending it: it is not sent by itself with half a password. (A password manager's fill is no typing:
    // the browser may tell of it only after the press that sends it.)
    + 'el.addEventListener("input",function(e){if(!e.inputType||e.inputType==="insertReplacementText")return;if(s.want!=="submit"&&s.want!=="link")return;s.want=null;if(!missing)calm()});'
    + 'el.addEventListener("submit",function(e){e.preventDefault();want(el.querySelector("[data-auth=submit]"),"submit")},true);'
    + 'el.addEventListener("click",function(e){var b=named(e.target);s.down=false;if(e.target.hasAttribute&&e.target.hasAttribute("data-auth-again")){retry();return}if(!b||b.tagName!=="BUTTON")return;var a=b.getAttribute("data-auth");if(a==="submit")return;'
    + 'if(a==="mode"){var k=!el.className;el.className=k?"sb-dark":"";try{localStorage.setItem("mui-mode",k?"dark":"light")}catch(x){}mode();return}'
    + 'if(e.isTrusted!==false)want(b,a)});'
    + 'el.addEventListener("pointerdown",function(){s.down=true});["pointerup","pointercancel"].forEach(function(t){w.addEventListener(t,function(){setTimeout(function(){s.down=false},60)})});'
    + 'el.addEventListener("compositionstart",function(){s.ime=true});el.addEventListener("compositionend",function(){s.ime=false});'
    + 'el.addEventListener("focusin",function(e){var b=named(e.target);s.at=b?b.getAttribute("data-auth"):null});el.addEventListener("focusout",function(e){if(!e.relatedTarget)s.at=null});'
    + `el.hidden=false;setTimeout(function(){late("${LATE_WORDS.slow}")},${LATE_MS});setTimeout(function(){late("${LATE_WORDS.stuck}",again)},${AGAIN_MS});`
    // once its parts are parsed: the words for someone who has been here, what this browser can do, the query passed on
    + 'function parsed(){if(before)each("[data-back]",function(x){x.textContent=x.getAttribute("data-back")});mode();'
    + 'if(typeof w.PublicKeyCredential==="function")each("[data-auth-passkey]",function(x){x.hidden=false});'
    + 'each("[data-auth=create]",function(a){if(l.search.length>1)a.href="/signup"+l.search});'
    + 'if(/^[0-9a-f]{32}$/.test(q.get("oauth")||""))each("[data-auth-note]",function(x){x.hidden=false});'
    + 'if(kept)each("[data-auth=email]",function(x){if(!x.value)x.value=kept});'
    + 'if(!coarse)each("[data-auth=email]",function(x){x.focus()})}'
    + 'w.sbAuthParsed=parsed;'
    // under this page: the app's own is not reached by Tab or a screen reader until it takes over, and the splash is gone
    + 'd.addEventListener("DOMContentLoaded",function(){if(!el.parentNode)return;var r=d.getElementById("react-target"),b=d.getElementById("sb-boot");if(r)r.setAttribute("inert","");if(b&&b.parentNode)b.parentNode.removeChild(b)})'
    + '})()</script>'
}
const PARSED = '<script>window.sbAuthParsed&&(window.sbAuthParsed(),window.sbAuthParsed=undefined)</script>'

/** For the <head>: the words' face, asked for at once (the heading's: sign-in-head.mjs). */
export const authShellHead = () => `<link rel="preload" href="${NEW_SHELL_FONT}" as="font" type="font/woff2" crossorigin>`

/**
 * The first page. page: 'login' | 'signup'; ways: what this server has (sign-in-head.mjs signInWays); sso: the public
 * settings' { enabled, only, label }.
 */
export function authShellHtml(page, { ways: hint = {}, sso = {} } = {}) {
  const server = { enabled: sso?.enabled === true, only: sso?.enabled === true && sso?.only === true, label: sso?.label }
  return `${STYLE}${PAGE_STYLE}${page === 'login' ? LOGIN_STYLE : SIGNUP_STYLE}${HIDDEN}</style><div id="${AUTH_SHELL_ID}" data-auth-page="${page}" hidden>${authShellScript(page)}`
    + `${page === 'login' ? loginHtml(hint, server) : signupHtml(hint)}${STRIP}${PARSED}</div>`
}
