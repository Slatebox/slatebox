// node scripts/personalized-tips-preview.mjs /path/to/preview.html [folder with unreleased GIFs]
// Offline review only. Render the real emails, embed the assets and disconnect all links.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { CARDS } from '../web/app/server/tips/series.mjs'
import { trio } from '../web/app/server/tips/features.mjs'
import { renderTip } from '../web/app/server/tips/mail.mjs'

const media = (path, held = false) => 'data:image/' + (path.endsWith('.jpg') ? 'jpeg' : path.split('.').pop()) + ';base64,' +
  readFileSync(held ? join(process.argv[3], path) : new URL('../web/app/public/' + path, import.meta.url)).toString('base64')
const cards = Object.entries(CARDS).filter(([, card]) => !card.preview || process.argv[3]).map(([key, card]) => {
  const { html } = renderTip({ key, preview: true, address: process.env.SLATEBOX_PREVIEW_ADDRESS || 'Sender address pending', assets: '' })
  let embedded = html.replace('/brand/email-logo.png', media('brand/email-logo.png'))
  for (const b of trio(key)) embedded = embedded.replace('/tips/' + b.asset, card.preview ? media(b.asset, true) : media('tips/' + b.asset))
  return { ...card, key, html: embedded.replaceAll('href="#preview"', 'aria-disabled="true"') }
})
const output = process.argv[2]
if (!output) throw new Error('Choose a preview file')
const page = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Slatebox · Visual tips</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f4f3ec;color:#163f35;font:15px/1.45 system-ui,sans-serif}
header,main{max-width:1170px;margin:auto;padding:22px 4%}header{display:flex;align-items:center;justify-content:space-between}
header strong{letter-spacing:-.7px;font-size:20px}.pill{color:#784c1b;border:1px solid #e1cea6;background:#fff5db;border-radius:20px;padding:6px 13px;font-size:12px;font-weight:650}
main{display:grid;grid-template-columns:32% 1fr;gap:6%;padding-top:4px}
h1{font:normal 44px/1.04 Georgia,serif;margin:8px 0 16px;letter-spacing:-1.5px}
h2{font:650 11px/1.4 system-ui;letter-spacing:1.5px;text-transform:uppercase;color:#526c63;margin:20px 0 8px}
p{margin:0 0 12px;color:#4d635b}button{font:inherit;background:transparent;color:inherit;border:0;cursor:pointer;padding:10px 12px;text-align:left;border-radius:10px}
button:hover{background:#e3e7dd}button[aria-pressed=true]{background:#144738;color:white}
nav button{display:block;width:100%;font-weight:600}nav button span{font:12px ui-monospace,monospace;opacity:.8;margin-right:14px}
aside{border-top:1px solid #cfd7cd;margin-top:21px;padding-top:14px;font-size:13px}
footer{font-size:13px;display:flex;justify-content:space-between;align-items:center;margin:8px auto 12px}
section{min-width:0}article{padding:14px 18px;border-radius:12px;background:#fffef8;margin:auto;box-shadow:0 1px 2px #153e3512}
article p{margin:5px 0 0;font-size:14px}iframe{display:block;width:100%;height:2000px;border:0;margin:auto}
@media(max-width:760px){main{display:block}h1{font-size:33px}nav{display:flex;flex-wrap:wrap;gap:3px}nav button{font-size:13px;padding:8px;width:auto}nav button span{display:none}aside{display:none}footer{margin-top:20px}}
</style>
<header><strong>Slatebox &nbsp; / &nbsp; Email previews</strong><span class="pill">Paused · no sends</span></header>
<main><div><h1>One slate, three moves.</h1><p>Sample combinations for six moments in the first two weeks. Each send can adapt to recent activity.</p>
<h2>Ready for review</h2><nav id="ready"></nav><h2>After release</h2><nav id="later"></nav>
<aside><b>Opt-in only</b><p>Up to 3 emails in 14 days, at least 48 hours apart. Each tip appears once.</p>
<b>What counts</b><p>Compare edits, shares, course drafts and saved infographics over 7 days with the 20% who receive no tips.</p>
<b>Admin → Growth</b><p>Track accepted mail, errors, unsubscribes, signed-in returns and actions by tip.</p></aside>
</div><section>
<footer><b>Inbox preview</b><div><button id="wide" aria-pressed="true">Desktop</button><button id="phone" aria-pressed="false">Phone</button><button id="again">↻ Replay</button></div></footer>
<article><p>Tim at Slatebox &lt;tips@slatebox.com&gt;</p><strong id="subject"></strong><p id="when"></p></article>
<iframe sandbox="allow-same-origin" title="Email preview"></iframe></section></main>
<script>
const cards=${JSON.stringify(cards).replaceAll('<','\\u003c')};
const frame=document.querySelector('iframe'),el=s=>document.getElementById(s)
let index=0
function show(i){
 index=i;const c=cards[i]
 document.querySelectorAll('nav button').forEach((b,j)=>b.setAttribute('aria-pressed',j===i))
 el('subject').textContent=c.subject
 el('when').textContent=(c.preview?'Held for release · ':'')+c.trigger+'  →  '+c.goal
 frame.srcdoc=c.html
}
cards.forEach((c,i)=>{const b=document.createElement('button');b.innerHTML='<span>0'+(i+1)+'</span>'+c.label;b.onclick=()=>show(i);el(c.preview?'later':'ready').append(b)})
function resize(){frame.style.height='1px';frame.style.height=frame.contentDocument.documentElement.scrollHeight+10+'px'}
frame.onload=()=>{resize();Array.from(frame.contentDocument.images).forEach(img=>img.onload=resize)};window.onresize=resize
for(const id of ['wide','phone'])el(id).onclick=()=>{frame.style.maxWidth=id==='phone'?'375px':'100%';el('wide').setAttribute('aria-pressed',id==='wide');el('phone').setAttribute('aria-pressed',id==='phone');resize()}
el('again').onclick=()=>show(index)
show(cards.findIndex(c=>c.key==='together'))
</script></html>`
writeFileSync(output,page)
