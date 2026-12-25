// node scripts/personalized-tips-preview.mjs /path/to/preview.html [folder with unreleased GIFs]
// node scripts/personalized-tips-preview.mjs /path/to/preview.html --courses
// node scripts/personalized-tips-preview.mjs /path/to/preview.html [/private/studio-gifs] --visuals
// Offline review only. Render the real emails, embed the assets and disconnect all links.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { CARDS } from '../web/app/server/tips/series.mjs'
import { STUDIO } from '../web/app/server/tips/visuals.mjs'
import { FEATURES, trio } from '../web/app/server/tips/features.mjs'
import { renderTip, renderReminder } from '../web/app/server/tips/mail.mjs'
import { reminderCourses, reminderDetails } from '../web/app/server/tips/course-reminder.mjs'

const artFolder = process.argv.slice(3).find(value=>!value.startsWith('--'))
const media = (path, held = false) => 'data:image/' + (path.endsWith('.jpg') ? 'jpeg' : path.split('.').pop()) + ';base64,' +
  readFileSync(held ? join(artFolder, path) : new URL('../web/app/public/' + path, import.meta.url)).toString('base64')
const visuals = process.argv.includes('--visuals')
const courses = process.argv.includes('--courses')
const address = process.env.SLATEBOX_PREVIEW_ADDRESS || 'Sender address pending'
const cards = courses ? reminderCourses.map(({id}) => {
  const course = reminderDetails(id)
  const art = 'tips/finish-' + course.slug + '.gif'
  const messages = [0, Math.floor(course.required/2), course.required - 1].map(done =>
    renderReminder({ course, done, preview:true, address, assets:'' }))
  return {
    key:course.slug, label:course.title, subject:messages[0].subject, image:media(art),
    pages:messages.map(m=>m.html.replace('/brand/email-logo.png',media('brand/email-logo.png'))
      .replace('/'+art,'__art__').replaceAll('href="#preview"', 'aria-disabled="true"')),
  }
}) : (visuals ? [
  {key:'depth', label:'First 3D scene', trigger:'Exploring Slatebox or starting a model'},
  {key:'depth', label:'An existing slate in 3D', ownedSlate:true, trigger:'Has a slate to open directly in 3D'},
  {key:'start', label:'First presentation', ids:['start','branch','export'], trigger:'Wants a first deck with a 3D reveal'},
  {key:'studio', label:'Design Studio', trigger:'Wants a poster or social graphic'},
  {key:'infographic', label:'Infographic to social post', ids:['infographic','export','sizes'], trigger:'Asked to design an infographic'},
] : Object.keys(CARDS).map(key=>({key}))).filter(({key,ids})=>
  !trio(key,ids).some(b=>STUDIO.some(id=>b === FEATURES[id])) || artFolder
).map(input => {
  const {key,ids} = input
  const { html } = renderTip({ ...input, preview:true, address, assets:'' })
  let embedded = html.replace('/brand/email-logo.png',media('brand/email-logo.png'))
  let studio = false
  for (const b of trio(key,ids)) {
    const held = STUDIO.some(id=>b === FEATURES[id])
    if (held) studio = true
    embedded = embedded.replace('/tips/'+b.asset, held ? media(b.asset,true) : media('tips/'+b.asset))
  }
  return { ...CARDS[key], ...input, preview:studio && CARDS.studio.preview,
    html:embedded.replaceAll('href="#preview"', 'aria-disabled="true"') }
})
const output = process.argv[2]
if (!output) throw new Error('Choose a preview file')
const page = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Slatebox · ${courses ? 'Course reminders' : 'Visual tips'}</title>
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
select{font:inherit;width:100%;background:#fffef8;border:1px solid #c1cec4;color:inherit;border-radius:9px;padding:12px}
select:focus-visible,button:focus-visible{outline:3px solid #b0782b;outline-offset:2px}
.controls{min-width:0}.controls label{display:block;font-weight:650;font-size:14px;margin:18px auto 6px}
@media(min-width:761px){.controls{align-self:start;position:sticky;top:20px}}
@media(max-width:460px){header,footer{flex-wrap:wrap;gap:8px}header strong{font-size:17px}header{padding:14px 4%}footer b{display:none}footer button{padding:8px}main{padding:4px 2%}.controls{padding:0 2%}}
</style>
<header><strong>Slatebox &nbsp; / &nbsp; Email previews</strong><span class="pill">Offline · links disabled</span></header>
<main>${courses ? `<div class="controls">
<h1>Course reminders</h1>
<p>One nudge after three days away. The link takes the learner back to their latest saved place.</p>
<label for="course">Course</label><select id="course"></select>
<label for="progress">Sample progress</label><select id="progress">
<option value="0">Just started</option><option value="1" selected>About halfway</option><option value="2">One required step left</option>
</select>
<aside><b>Who receives it</b><p>Cloud members who requested tips and started a published course. One reminder replaces a regular tip within the three-message limit.</p>
<b>What counts</b><p>Admin Growth compares seven-day completion for the same course with learners who received no tips.</p>
<b>Sample badge</b><p>Courses completed in a shared project use the team or author as issuer. The preview uses “Your team” as an example.</p></aside>
` : `<div><h1>${visuals ? '3D and Design Studio' : 'Three ideas to try'}</h1><p>Examples from the first two weeks. The member’s goal and saved work determine the mix.</p>
<h2>Ready for review</h2><nav id="ready"></nav><h2 id="after">After release</h2><nav id="later"></nav>
<aside><b>Opt-in only</b><p>Up to 3 emails in 14 days, at least 48 hours apart. Each tip appears once.</p>
<b>What counts</b><p>Compare saved work over seven days with the 20% who receive no tips. Viewing a model alone doesn’t count.</p>
<b>Admin → Growth</b><p>Track accepted mail, errors, unsubscribes, signed-in returns and actions by tip.</p></aside>`}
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
 if(c.pages){
   el('when').textContent='Sample progress · '+el('progress').selectedOptions[0].textContent
   frame.srcdoc=c.pages[Number(el('progress').value)].replace('__art__',c.image)
   return
 }
 el('when').textContent=(c.preview?'Held for release · ':'')+c.trigger+'  →  '+c.goal
 frame.srcdoc=c.html
}
if(el('course')){
 cards.forEach((c,i)=>el('course').add(new Option(c.label,i)))
 el('course').onchange=()=>show(Number(el('course').value))
 el('progress').onchange=()=>show(index)
}else cards.forEach((c,i)=>{const b=document.createElement('button');b.innerHTML='<span>'+String(i+1).padStart(2,'0')+'</span>'+c.label;b.onclick=()=>show(i);el(c.preview?'later':'ready').append(b)})
if(el('after')) el('after').hidden = !el('later').childElementCount
function resize(){frame.style.height='1px';frame.style.height=frame.contentDocument.documentElement.scrollHeight+10+'px'}
frame.onload=()=>{resize();Array.from(frame.contentDocument.images).forEach(img=>img.onload=resize)};window.onresize=resize
for(const id of ['wide','phone'])el(id).onclick=()=>{frame.style.maxWidth=id==='phone'?'375px':'100%';el('wide').setAttribute('aria-pressed',id==='wide');el('phone').setAttribute('aria-pressed',id==='phone');resize()}
el('again').onclick=()=>show(index)
if(el('course'))el('course').selectedIndex=cards.findIndex(c=>c.key==='ransomware-tabletop')
show(el('course')?el('course').selectedIndex:${visuals ? 0 : cards.findIndex(c=>c.key==='together')})
</script></html>`
writeFileSync(output,page)
