// The start page's question, in the served HTML of /new (public routes, 2026-12-11): a first-time visitor reads
// "What should your first slate do?" and the eight jobs the moment the page arrives, instead of the boot splash while
// the app downloads. It is the same words as pages/FirstSlate.jsx (scripts/public-routes-lazy.test.mjs keeps them
// equal), each job a plain link (/new?job=<id>, the start page's own deep link), so a click before the app has
// loaded still starts that job.
//
// Shown only to someone the app will show that page to (first-slate-route.mjs creationRoute 'first', for someone
// with no session): no login token, nothing started in this browser, no Save your work return, no launch-day
// welcome, and nothing in the address beyond a site's ref and campaign tags. Everyone else keeps the boot splash.
// Hidden by CSS the moment the app draws (#react-target:not(:empty)), as the library's crawlable page is.
//
// MIT, runs without Meteor; server/startup.js appends it to the body of /new and /start.
import { JOBS, STORAGE_KEY } from '../../imports/api/common/first-slate.mjs'
import { LAUNCH_WELCOMES, START_SAVE_KEY } from '../../imports/api/common/first-slate-route.mjs'

export const NEW_SHELL_PATHS = Object.freeze(['/new', '/start'])
export const NEW_SHELL_WORDS = Object.freeze({
  title: 'What should your first slate do?',
  line: 'Pick one and it opens as a working board you can change. No account needed.',
  jobs: 'Start from a job',
})

/** Whether a page's path (no query, no trailing slash) is served with the shell. */
export const servesNewShell = (pathname) => NEW_SHELL_PATHS.includes(pathname)

const esc = (value) => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')

const STYLE = '<style>'
  + '#sb-new{position:fixed;inset:0;z-index:2;overflow:auto;box-sizing:border-box;padding:48px 24px 64px;background:#f8f7ef;color:#1d2b24;font:16px/1.5 Manrope,system-ui,sans-serif}'
  + '#sb-new[hidden]{display:none}#sb-new.sb-dark{background:#17251f;color:#e7efe7}'
  + '#sb-new .sb-new-col{max-width:960px;margin:0 auto}'
  + '#sb-new h1{margin:0;font-weight:800;letter-spacing:-.035em;line-height:1.05;font-size:34px}'
  + '#sb-new .sb-new-line{margin:12px 0 32px;max-width:640px;font-size:17px;color:#53685b}#sb-new.sb-dark .sb-new-line{color:#bdcdbd}'
  + '#sb-new h2{margin:0 0 12px;font-size:18px;font-weight:700}'
  + '#sb-new ul{list-style:none;margin:0;padding:0;display:grid;gap:12px;grid-template-columns:repeat(auto-fill,minmax(260px,1fr))}'
  + '#sb-new a{display:block;min-height:48px;padding:14px 16px;border:1px solid #d9dccf;border-radius:12px;background:#fff;color:inherit;text-decoration:none}'
  + '#sb-new.sb-dark a{background:#1f2f28;border-color:#33463c}#sb-new a:focus-visible{outline:3px solid #223e32;outline-offset:2px}'
  + '#sb-new .sb-new-job{display:block;font-weight:700}#sb-new .sb-new-job-line{display:block;font-size:14px;color:#53685b}#sb-new.sb-dark .sb-new-job-line{color:#bdcdbd}'
  + '@media (min-width:600px){#sb-new h1{font-size:48px}#sb-new .sb-new-line{font-size:20px}}@media (min-width:900px){#sb-new h1{font-size:60px}}'
  + '#react-target:not(:empty)~#sb-new{display:none}'
  + '</style>'

// The tags a visit may carry and still be a plain first visit: the site's ref (a launch-day ref aside) and campaign tags.
const PLAIN_PARAM = '/^(ref|utm_[a-z_]+|fbclid|gclid|msclkid)$/'

/** The script that shows the shell, ES5, run as the page is parsed (before any app script). */
export function newShellScript() {
  const welcomes = Object.values(LAUNCH_WELCOMES).flatMap((w) => [...w.refs, ...w.hosts])
  return '<script>(function(){'
    + 'var el=document.getElementById("sb-new");if(!el)return;'
    + 'try{'
    + 'if(location.hash&&location.hash!=="#")return;'
    + `var W=${JSON.stringify(welcomes)};`
    + 'var s=new URLSearchParams(location.search),ok=true;'
    + `s.forEach(function(v,k){if(!${PLAIN_PARAM}.test(k))ok=false;if(k==="ref"){v=v.trim().toLowerCase();if(W.indexOf(v)!==-1||W.indexOf("www."+v)!==-1)ok=false}});`
    + 'if(!ok)return;'
    + 'var h="";try{h=new URL(document.referrer).hostname.toLowerCase()}catch(e){}'
    + 'if(h&&W.indexOf(h)!==-1)return;'
    + `if(localStorage.getItem("Meteor.loginToken")||localStorage.getItem(${JSON.stringify(STORAGE_KEY)}))return;`
    + `if(sessionStorage.getItem(${JSON.stringify(START_SAVE_KEY)}))return;`
    + 'if(localStorage.getItem("mui-mode")==="dark")el.className="sb-dark";'
    + 'el.hidden=false'
    + '}catch(e){}'
    + '})()</script>'
}

/** The shell: its style, the hidden <main> with the question and the jobs, and the script that shows it. */
export function newShellHtml() {
  const jobs = JOBS.map((job) => `<li><a href="/new?job=${encodeURIComponent(job.id)}" data-new-job="${esc(job.id)}">`
    + `<span class="sb-new-job">${esc(job.title)}</span><span class="sb-new-job-line">${esc(job.line)}</span></a></li>`).join('')
  return `${STYLE}<main id="sb-new" hidden aria-labelledby="sb-new-title"><div class="sb-new-col">`
    + `<h1 id="sb-new-title">${esc(NEW_SHELL_WORDS.title)}</h1><p class="sb-new-line">${esc(NEW_SHELL_WORDS.line)}</p>`
    + `<h2>${esc(NEW_SHELL_WORDS.jobs)}</h2><ul>${jobs}</ul></div></main>${newShellScript()}`
}
