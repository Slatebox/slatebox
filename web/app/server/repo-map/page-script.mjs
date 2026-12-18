// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// The one script of the /map pages (page.mjs), sent in the page and allowed by its hash. It waits for a map being made,
// pans and zooms the drawing (by its viewBox, so it stays sharp), and shows the code behind a box or a line. What it
// puts on the page it puts as text, never as markup, and it only links to github.com.
export const SCRIPT = `(()=>{
const $=(s,r=document)=>r.querySelector(s)
const wait=$('[data-wait]')
if(wait){
  const said=$('#wait');let tries=0
  const ask=async()=>{
    tries++
    try{
      const r=await fetch(wait.dataset.wait,{cache:'no-store'});const s=await r.json()
      if(s.state!=='working'){location.reload();return}
      if(s.wait){
        const m=Math.ceil(s.wait/60);tries=0
        said.textContent='Slatebox reads only so many new repositories an hour, so it does not crowd GitHub. Yours has a place in the line: '+(s.wait<50?'less than a minute.':'about '+m+(m===1?' minute.':' minutes.'))
        setTimeout(ask,Math.min(20,Math.max(1,s.wait))*1000);return
      }
    }catch(e){}
    if(tries>12){said.textContent='This one is taking longer than it should. Reload the page in a minute.';return}
    if(tries===2)said.textContent='Still reading: it is a large repository.'
    setTimeout(ask,700)
  }
  ask()
}
document.addEventListener('click',async(e)=>{
  const b=e.target.closest('[data-copy]');if(!b)return
  const code=document.getElementById(b.dataset.copy);const was=b.dataset.was||(b.dataset.was=b.textContent)
  try{await navigator.clipboard.writeText(code.textContent);b.textContent='Copied'}
  catch(err){const s=getSelection();s.removeAllRanges();const g=document.createRange();g.selectNodeContents(code);s.addRange(g);b.textContent='Selected'}
  setTimeout(()=>{b.textContent=was},1800)
})
const stage=$('#stage');if(!stage)return
const facts=JSON.parse($('#facts').textContent);const card=$('#card');let from=null
const views=[...stage.querySelectorAll('.view')].map((el)=>{
  const svg=el.firstElementChild;const home=svg.getAttribute('viewBox').split(' ').map(Number)
  const v={el,svg,home,box:home.slice(),lines:facts[el.dataset.facts].lines}
  const set=(b)=>{v.box=b;svg.setAttribute('viewBox',b.join(' '));el.classList.toggle('in',b[2]<home[2]*.98)}
  const scale=()=>{const r=el.getBoundingClientRect();return Math.max(v.box[2]/r.width,v.box[3]/r.height)}
  const at=(x,y)=>{const r=el.getBoundingClientRect();const k=scale();return[v.box[0]+v.box[2]/2+(x-r.left-r.width/2)*k,v.box[1]+v.box[3]/2+(y-r.top-r.height/2)*k]}
  const keep=(b)=>{const c=(i)=>Math.min(home[i]+home[i+2],Math.max(home[i],b[i]+b[i+2]/2))-b[i+2]/2;return[c(0),c(1),b[2],b[3]]}
  v.zoom=(f,x,y)=>{
    const r=el.getBoundingClientRect();if(x===undefined){x=r.left+r.width/2;y=r.top+r.height/2}
    const w=Math.min(home[2]*1.25,Math.max(home[2]/10,v.box[2]/f));const g=v.box[2]/w;const p=at(x,y)
    set(keep([p[0]-(p[0]-v.box[0])/g,p[1]-(p[1]-v.box[1])/g,w,v.box[3]/g]))
  }
  v.pan=(dx,dy)=>{const k=scale();set(keep([v.box[0]-dx*k,v.box[1]-dy*k,v.box[2],v.box[3]]))}
  v.fit=()=>set(home.slice())
  const down=new Map();let moved=false,gap=0
  el.addEventListener('pointerdown',(e)=>{if(e.button)return;down.set(e.pointerId,[e.clientX,e.clientY]);if(down.size===1)moved=false;gap=0})
  el.addEventListener('pointermove',(e)=>{
    const p=down.get(e.pointerId);if(!p)return
    const dx=e.clientX-p[0],dy=e.clientY-p[1]
    if(down.size===2){
      down.set(e.pointerId,[e.clientX,e.clientY]);const[a,b]=[...down.values()];const d=Math.hypot(a[0]-b[0],a[1]-b[1])
      if(gap)v.zoom(d/gap,(a[0]+b[0])/2,(a[1]+b[1])/2);gap=d;moved=true;return
    }
    if(!moved&&Math.hypot(dx,dy)<5)return
    if(!moved){moved=true;try{el.setPointerCapture(e.pointerId)}catch(err){}el.classList.add('drag')}
    down.set(e.pointerId,[e.clientX,e.clientY]);v.pan(dx,dy)
  })
  const up=(e)=>{down.delete(e.pointerId);gap=0;if(!down.size)el.classList.remove('drag')}
  for(const n of ['pointerup','pointercancel','pointerleave'])el.addEventListener(n,(e)=>{if(n!=='pointerleave'||!el.hasPointerCapture(e.pointerId))up(e)})
  el.addEventListener('wheel',(e)=>{if(!e.ctrlKey&&!e.metaKey)return;e.preventDefault();v.zoom(Math.exp(-e.deltaY*(e.deltaMode?.05:.01)),e.clientX,e.clientY)},{passive:false})
  el.addEventListener('dblclick',(e)=>v.zoom(1.8,e.clientX,e.clientY))
  el.addEventListener('click',(e)=>{if(moved){moved=false;return}const g=e.target.closest('[data-box],[data-line]');g?show(v,g):hide()})
  svg.addEventListener('keydown',(e)=>{const g=e.target.closest('[data-box]');if(g&&(e.key==='Enter'||e.key===' ')){e.preventDefault();show(v,g);$('[data-close]',card).focus()}})
  svg.addEventListener('pointerover',(e)=>{if(e.pointerType!=='mouse'||!card.hidden||moved)return;mark(v,e.target.closest('[data-box],[data-line]'))})
  svg.addEventListener('pointerleave',()=>{if(card.hidden)mark(v,null)})
  return v
})
const now=()=>views.find((v)=>getComputedStyle(v.el).display!=='none')||views[0]
function mark(v,g){
  v.svg.querySelectorAll('.on').forEach((n)=>n.classList.remove('on'));v.svg.classList.toggle('pick',!!g);if(!g)return
  const on=new Set();g.classList.add('on')
  if(g.dataset.line){on.add(g.dataset.from);on.add(g.dataset.to)}
  else v.svg.querySelectorAll('[data-line]').forEach((l)=>{if(l.dataset.from===g.dataset.box||l.dataset.to===g.dataset.box){l.classList.add('on');on.add(l.dataset.from);on.add(l.dataset.to)}})
  v.svg.querySelectorAll('[data-box]').forEach((b)=>{if(on.has(b.dataset.box))b.classList.add('on')})
}
function link(a,url,text){if(typeof url==='string'&&url.startsWith('https://github.com/'))a.href=url;a.textContent=text;return a}
function show(v,g){
  const f=g.dataset.line?v.lines[g.dataset.line]:facts.wide.boxes[g.dataset.box];if(!f)return
  from=g;mark(v,g)
  $('.kind',card).textContent=f.k;$('h2',card).textContent=f.t;$('.facts',card).textContent=f.n||'';$('.words',card).textContent=f.a||'';$('.why',card).textContent=f.r||''
  const ul=$('.proof',card);ul.textContent='';$('.seen',card).hidden=!f.e.length
  for(const e of f.e){const a=link(document.createElement('a'),e.u,e.t);a.target='_blank';a.rel='noopener nofollow';const li=document.createElement('li');li.append(a);if(e.w){const w=document.createElement('span');w.textContent=e.w;li.append(w)}ul.append(li)}
  const o=$('.open',card);o.hidden=!f.u;if(f.u)link(o,f.u,'Open on GitHub')
  card.hidden=false;card.scrollTop=0
}
function hide(back){if(card.hidden)return;card.hidden=true;mark(now(),null);if(back&&from&&from.focus)from.focus({preventScroll:true})}
$('[data-close]',card).addEventListener('click',()=>hide(true))
document.addEventListener('keydown',(e)=>{if(e.key==='Escape')hide(true)})
stage.addEventListener('click',(e)=>{const b=e.target.closest('[data-zoom]');if(!b)return;const v=now();b.dataset.zoom==='fit'?v.fit():v.zoom(b.dataset.zoom==='in'?1.5:1/1.5)})
})()`
