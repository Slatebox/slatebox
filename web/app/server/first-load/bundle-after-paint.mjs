// The page first, then the app (public pages LCP, 2026-12-12). Meteor writes its bundle as a plain <script src> at the
// end of <body>. When the bundle is already there (a repeat visit: it is cached for a year) or comes in fast, the
// browser runs it, about 0.3 s of a phone's main thread, before it paints the page the server already sent. Lighthouse
// read /library and a course page at LCP 0.8-1.5 s on one run and 4.4 s on the next (TEST and PROD, 2026-12-11), by
// whether the bundle was in before the first paint; `defer` alone does not change that (a deferred script that is
// already in runs as soon as the page is parsed, still before the first paint).
//
// Now the page names its bundle in an inert tag (type text/plain: never fetched, never run; its src stays readable
// for the ship's checks and the warm-up), and a few lines ask for the real scripts once the page has painted: after
// the next frame, or at once in a tab nobody sees (it paints nothing, and its frames do not come). In order, after
// Meteor's runtime config, before anything waits on Meteor.startup, as the plain tags were. On a slow link the app's
// download starts at the first paint instead of with the page, about one paint later; the page's own words, which
// are in the HTML, come no later, and a repeat visit paints before the app runs.
//
// MIT, no Meteor (scripts/boot-slices.test.mjs); server/first-load/bundle-after-paint-meteor.js registers it.

import { START, WAITS } from '../../imports/api/common/draw-hand-off.mjs'

const escapeAttr = (value) => String(value).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** The browsers' builds: Cordova's app loads its bundle from the device and keeps Meteor's own tag. */
export const AFTER_PAINT_ARCHES = Object.freeze(['web.browser', 'web.browser.legacy'])

/** The inert tag that names one bundle file ({ url, sri }), as Meteor's template would write it, but never run. */
export function bundleTag(file, { rewrite = (url) => url, sriMode = null } = {}) {
  const integrity = file.sri && sriMode ? ` integrity="sha512-${escapeAttr(file.sri)}" crossorigin="${escapeAttr(sriMode)}"` : ''
  return `<script type="text/plain" data-sb-bundle src="${escapeAttr(rewrite(file.url))}"${integrity}></script>`
}

/**
 * Before the bundle runs, an `unload` listener on window becomes a `pagehide` one that runs only when the page is really
 * going away (event.persisted false: not when it enters the back/forward cache). Plain ES5. Chrome now refuses unload
 * listeners by default and logs "Permissions policy violation: unload is not allowed in this document." on every page:
 * the only one asked for is SockJS's (Meteor's socket-stream-client bundles sockjs-1.6.1 and imports it whatever the
 * transport), which on unload aborts its XHR polls and drops its iframes. pagehide without persisted is the same moment,
 * so that still happens where it can, and the page stays eligible for the back/forward cache. Other targets and other
 * event types are left alone; removeEventListener('unload', f) removes the stand-in.
 */
export const PAGEHIDE_FOR_UNLOAD = `(function(w){if(!w||!w.addEventListener||!w.removeEventListener)return;
var add=w.addEventListener,rem=w.removeEventListener,held=[];
function at(f){for(var i=0;i<held.length;i++)if(held[i][0]===f)return i;return -1}
w.addEventListener=function(t,f,o){var s=this==null?w:this;if(t!=='unload'||!f||s!==w)return add.apply(s,arguments);if(at(f)!==-1)return;
var g=function(e){if(e&&e.persisted)return;if(typeof f==='function')f.call(w,e);else if(typeof f.handleEvent==='function')f.handleEvent(e)};
held.push([f,g]);add.call(w,'pagehide',g,o)};
w.removeEventListener=function(t,f,o){var s=this==null?w:this;if(t!=='unload'||s!==w)return rem.apply(s,arguments);var i=at(f);if(i===-1)return;
rem.call(w,'pagehide',held[i][1],o);held.splice(i,1)}})(typeof window==='object'?window:null);`

/**
 * The loader, plain ES5 (the legacy build's browsers run it too): once the page is parsed and has painted, a real
 * script for each inert tag, in order (async false keeps the order of inserted scripts). The inert tag then goes, so the
 * live page holds one script per bundle file, as before (browser checks count script[src*="/<hash>.js"]:
 * scripts/verify-agent-surfaces.mjs, scripts/native-conversation-viewport.mjs); the served HTML still names it. It
 * starts with PAGEHIDE_FOR_UNLOAD, which has to be in place before the bundle's first line runs. A page that does its
 * first work without the app (/draw: draw-shell.mjs) marks <html> before this, and says when the bundle may run.
 */
export const BUNDLE_LOADER = `<script>${PAGEHIDE_FOR_UNLOAD}
(function(){var d=document,done=false;function go(){if(done)return;done=true;
var tags=d.querySelectorAll('script[data-sb-bundle]');for(var i=0;i<tags.length;i++){var t=tags[i],s=d.createElement('script');
s.src=t.getAttribute('src');var sri=t.getAttribute('integrity');if(sri){s.integrity=sri;s.crossOrigin=t.getAttribute('crossorigin')||'anonymous'}
s.async=false;d.body.appendChild(s);if(t.parentNode)t.parentNode.removeChild(t)}}
function painted(){if(d.visibilityState==='hidden'||typeof requestAnimationFrame!=='function'){go();return}
requestAnimationFrame(function(){setTimeout(go,0)});setTimeout(go,1000)}
if(d.documentElement.hasAttribute('${WAITS}')){d.addEventListener('${START}',go);return}
if(d.readyState==='loading')d.addEventListener('DOMContentLoaded',painted);else painted()})()</script>`

/**
 * A boilerplate data callback (WebAppInternals.registerBoilerplateDataCallback): moves the bundle's scripts out of
 * Meteor's template (data.js) into inert tags and the loader at the end of data.dynamicBody. Answers whether it changed
 * anything. `data` is this request's own object, but its js list is the build's: it is replaced, never changed in place.
 */
export function bundleAfterPaint(data, arch) {
  if (!data || !AFTER_PAINT_ARCHES.includes(arch) || !Array.isArray(data.js) || data.js.length === 0) return false
  const rewrite = typeof data.bundledJsCssUrlRewriteHook === 'function' ? data.bundledJsCssUrlRewriteHook : (url) => url
  const tags = data.js.map((file) => `  ${bundleTag(file, { rewrite, sriMode: data.sriMode })}`).join('\n')
  /* eslint-disable no-param-reassign */
  data.dynamicBody = `${data.dynamicBody || ''}\n${tags}\n  ${BUNDLE_LOADER}\n`
  data.js = []
  /* eslint-enable no-param-reassign */
  return true
}
