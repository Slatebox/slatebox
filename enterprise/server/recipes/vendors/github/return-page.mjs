// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The page GitHub's return opens: this browser's signed-in person finishes connecting (POST, the same
// address), and the page goes on to where they started, or says what to do. Its words are Slatebox's own.
import { randomBytes } from 'node:crypto'

const AGAIN = 'Open Slatebox and press Connect GitHub again.'
export const RETURN_WORDS = Object.freeze({
  finishing: Object.freeze({ title: 'Finishing with GitHub', text: 'One moment.' }),
  signed_out: Object.freeze({ title: 'Sign in to finish connecting GitHub', text: 'You are not signed in to Slatebox in this browser. Sign in with the account you started from, then come back here and press Try again. Nothing is connected yet.', signIn: true, again: true }),
  other_account: Object.freeze({ title: 'This was started from another Slatebox account', text: 'Sign in here with the account that pressed Connect GitHub, then press Try again. If somebody sent you this link, close this page. Nothing was connected.', signIn: true, again: true }),
  used: Object.freeze({ title: 'This link was already used', text: `If GitHub is not connected yet: ${AGAIN}`, open: true }),
  expired: Object.freeze({ title: 'This link no longer works', text: `Nothing was connected. ${AGAIN}`, open: true }),
  failed: Object.freeze({ title: 'That didn\'t finish', text: 'Slatebox could not be reached. Check your connection, then press Try again.', again: true }),
})

const escapeHtml = (text) => String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

/** { html, csp }. send: what the page posts once it opens, or null for a page that only says something (show). */
export function returnPage({ send = null, show = 'finishing', path }) {
  const nonce = randomBytes(16).toString('base64')
  const data = JSON.stringify({ send, words: RETURN_WORDS, path }).replace(/</g, '\\u003c')
  const first = RETURN_WORDS[show]
  const hide = (on) => (on ? '' : ' hidden')
  const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Connect GitHub · Slatebox</title>
<style>body{font:16px/1.5 system-ui,sans-serif;margin:0;display:grid;place-items:center;min-height:100vh;background:#f6f7f9;color:#1d2330}main{box-sizing:border-box;width:calc(100% - 32px);max-width:420px;padding:32px;background:#fff;border-radius:12px;box-shadow:0 2px 12px rgba(0,0,0,.08)}h1{font-size:20px;line-height:1.3;margin:0 0 8px}p{margin:0}.row{display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin-top:24px}.row:not(:has(>:not([hidden]))){display:none}button,a{font:inherit;box-sizing:border-box;min-height:44px;padding:9px 16px;border-radius:8px;border:1px solid #c6cbd4;background:#fff;color:#1d2330;text-decoration:none;cursor:pointer}.primary{background:#1d2330;color:#fff;border-color:#1d2330}button:disabled{opacity:.6;cursor:default}[hidden]{display:none}</style>
</head><body><main data-github-return="${escapeHtml(show)}"><div role="status"><h1 id="title">${escapeHtml(first.title)}</h1><p id="text">${escapeHtml(first.text)}</p></div>
<noscript><p>Turn on JavaScript in this browser, then open this page again.</p></noscript>
<div class="row"><a id="signin" class="primary" href="/login" target="_blank" rel="noopener"${hide(first.signIn)}>Sign in</a><button type="button" id="again"${hide(first.again)}>Try again</button><a id="open" class="primary" href="/"${hide(first.open)}>Open Slatebox</a></div></main>
<script nonce="${nonce}">
(function(){var d=${data},el=function(id){return document.getElementById(id)};
function show(code){var w=d.words[code]||d.words.failed;document.querySelector('main').setAttribute('data-github-return',d.words[code]?code:'failed');el('title').textContent=w.title;el('text').textContent=w.text;el('signin').hidden=!w.signIn;el('again').hidden=!w.again;el('open').hidden=!w.open;el('again').disabled=false}
function finish(){el('again').disabled=true;var k='';try{k=localStorage.getItem('Meteor.loginToken')||''}catch(e){}
if(!k){show('signed_out');return}
fetch(d.path,{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json','X-Slatebox-Login-Token':k},body:JSON.stringify(d.send)}).then(function(r){return r.json()}).then(function(o){if(typeof o.location==='string'&&/^\\/(?!\\/)/.test(o.location)){location.replace(o.location)}else{show(o.error)}}).catch(function(){show('failed')})}
el('again').addEventListener('click',finish);
if(d.send){finish()}})();
</script></body></html>`
  return { html, csp: `default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'` }
}
