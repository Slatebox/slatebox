// A private slate's name, painted at once on the device of the person it belongs to (private board first page,
// 2026-12-19). The server names a public or link slate in the page (canvas-shell.mjs) and never a private one, so its
// signed-in owner looked at the boot splash until 2 MB of app and engine had loaded (Lighthouse mobile LCP about 10 s).
//
// Where the server may name nothing it now appends this: one constant string, the same for every address (a private slate,
// a missing one, a deleted one, one behind a password or past its end date), asked of nothing and nobody. It holds an
// inert <template> of the same quiet page, with no name in it, and a script that looks in this browser for the name
// (imports/api/common/own-slate-names.mjs: the slates already kept on this device for offline use). Only when this
// browser holds a login token, no class account is kept here (still-you.mjs), the record is the signed-in person's and it
// has this very address is the page shown, with the name set as text. Otherwise nothing happens and the boot splash stays, as before.
//
// The app then treats it as the server's shell (#sb-canvas: it stays until the slate is drawn), with data-own on it: the
// app takes it away the moment the server refuses the slate, and so does the script when another tab signs out.
// The script is ES5 and reads the same record by the same rules as own-slate-names.mjs (scripts/own-name.test.mjs holds
// the two together).
//
// MIT, runs without Meteor; server/startup.js appends it to the body of /canvas/<id>.
import { CANVAS_SHELL_ID, CANVAS_SHELL_STYLE, SHELL_NOTES } from './canvas-shell.mjs'
import { NAME_AHEAD_MS, NAME_DAYS, OWN_NAMES_KEY } from '../../imports/api/common/own-slate-names.mjs'
import { SIGNED_OUT_KEY } from '../../imports/api/common/sign-out.mjs'
import { STILL_KEY } from '../../imports/api/common/still-you.mjs'

export const OWN_NAME_ID = 'sb-own-name'
export const OWN_NAME_LINE = 'Opening your slate…'

const notes = SHELL_NOTES.map(([x, y, w, h]) => `<i class="sb-canvas-note" style="left:${x}%;top:${y}%;width:${w}%;height:${h}%"></i>`).join('')

const SCRIPT = '<script>(function(w,d){try{'
  + `var t=d.getElementById("${OWN_NAME_ID}"),s=w.localStorage,m=/^\\/canvas\\/([A-Za-z0-9_-]{1,80})(?:\\/[A-Za-z0-9_-]{1,80})?\\/?$/.exec(location.pathname);`
  + 'if(!t||!t.content||!m||m[1]==="new"||w.self!==w.top||/[?&]isEmbedded=true(&|$)/.test(location.search))return;'
  // the entry for this address, for who is signed in here, or null
  + 'function own(){try{'
  + 'var u=s.getItem("Meteor.userId"),x=s.getItem("Meteor.loginTokenExpires");'
  + `if(!u||!s.getItem("Meteor.loginToken")||s.getItem("${SIGNED_OUT_KEY}")==="1"||(x&&Date.parse(x)<Date.now()))return null;`
  // (a class account's page is drawn once the app says so, components/StillYou.jsx: no name before it)
  + `if(s.getItem("${STILL_KEY}"))return null;`
  + `var r=JSON.parse(s.getItem("${OWN_NAMES_KEY}")||"null"),i,e;if(!r||r.userId!==u||!r.slates)return null;`
  + `for(i=0;i<r.slates.length;i++){e=r.slates[i];if(e&&e.key===m[1]){i=Date.now()-e.at;return typeof e.name==="string"&&e.name&&i<${NAME_DAYS * 24 * 60 * 60 * 1000}&&i>-${NAME_AHEAD_MS}?e:null}}`
  + '}catch(_){}return null}'
  + 'var e=own();if(!e)return;'
  + 'var c=t.content.cloneNode(true),el=c.querySelector("main"),b=d.getElementById("sb-boot");'
  + `el.id="${CANVAS_SHELL_ID}";el.setAttribute("data-own","");el.setAttribute("data-share",m[1]);el.setAttribute("data-name",e.name);`
  + 'el.setAttribute("data-visibility",/^(private|unlisted|public)$/.test(e.visibility)?e.visibility:"");'
  + 'if(s.getItem("mui-mode")==="dark")el.classList.add("sb-dark");'
  + 'c.querySelector("h1").textContent=e.name;t.parentNode.insertBefore(c,t);'
  // one page at a time, for the eye and for a screen reader
  + 'if(b)b.style.display="none";'
  // another tab signed out, or someone else signed in, before the app here could notice
  + 'w.addEventListener("storage",function(v){'
  + `if(v.key!==null&&v.key!=="${OWN_NAMES_KEY}"&&!/^Meteor\\.(loginToken|userId)$/.test(v.key))return;`
  + 'if(!own()&&el.parentNode){el.parentNode.removeChild(el);if(b)b.style.display=""}})'
  + '}catch(_){}})(window,document)</script>'

const HTML = `<template id="${OWN_NAME_ID}">${CANVAS_SHELL_STYLE}<main aria-labelledby="sb-canvas-title"><div aria-hidden="true">${notes}</div>`
  + `<h1 id="sb-canvas-title"></h1><p class="sb-canvas-line">${OWN_NAME_LINE}</p></main></template>${SCRIPT}`

/** What a canvas page the server may not name carries: always the same. '' where slates are not kept on the device. */
export const ownNameHtml = (settings) => (settings?.public?.offline === false ? '' : HTML)
