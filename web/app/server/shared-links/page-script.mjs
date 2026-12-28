// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// The one script of a shared link's page (page.mjs), sent in the page and allowed by its hash. It pans and zooms the
// drawing, closes the Download menu, waits for a file that is still being made, and tells the server once that a person
// had the page before them for two seconds. The page works without it. It puts nothing on the page but its own words.
export const SCRIPT = `(()=>{
const $=(s,r=document)=>r.querySelector(s)
const at=document.body.dataset.open
if(at){
  let seen=0,last=0
  const timer=setInterval(()=>{const now=Date.now();if(document.visibilityState==='visible'&&last)seen+=now-last;last=now;if(seen>=2000){clearInterval(timer);fetch(at,{method:'POST',keepalive:true}).catch(()=>{})}},250)
}
const stage=$('#stage');if(!stage)return
const art=$('img',stage),zooms=$('.zoom'),told=$('.told');let k=1,x=0,y=0
const set=()=>{
  if(k<=1){k=1;x=0;y=0}
  const bx=art.offsetWidth*k/2,by=art.offsetHeight*k/2
  x=Math.max(-bx,Math.min(bx,x));y=Math.max(-by,Math.min(by,y))
  art.style.transform=k===1?'':'translate('+x+'px,'+y+'px) scale('+k+')';stage.classList.toggle('in',k>1)
}
const zoom=(f,cx,cy)=>{
  const r=stage.getBoundingClientRect(),px=cx===undefined?0:cx-r.left-r.width/2,py=cy===undefined?0:cy-r.top-r.height/2
  const to=Math.max(1,Math.min(12,k*f)),g=to/k;x=px-(px-x)*g;y=py-(py-y)*g;k=to;set()
}
const pan=(dx,dy)=>{x+=dx;y+=dy;set()}
const fit=()=>{k=1;set()}
const down=new Map();let gap=0
stage.addEventListener('pointerdown',(e)=>{if(e.button||e.target.closest('a'))return;down.set(e.pointerId,[e.clientX,e.clientY]);gap=0})
stage.addEventListener('pointermove',(e)=>{
  const p=down.get(e.pointerId);if(!p)return
  const dx=e.clientX-p[0],dy=e.clientY-p[1]
  if(down.size===2){
    down.set(e.pointerId,[e.clientX,e.clientY]);const[a,b]=[...down.values()],d=Math.hypot(a[0]-b[0],a[1]-b[1])
    if(gap)zoom(d/gap,(a[0]+b[0])/2,(a[1]+b[1])/2);gap=d;return
  }
  if(k===1)return
  if(!stage.classList.contains('drag')){if(Math.hypot(dx,dy)<4)return;stage.classList.add('drag');try{stage.setPointerCapture(e.pointerId)}catch(err){}}
  down.set(e.pointerId,[e.clientX,e.clientY]);pan(dx,dy)
})
for(const n of ['pointerup','pointercancel','pointerleave'])stage.addEventListener(n,(e)=>{if(n==='pointerleave'&&stage.hasPointerCapture(e.pointerId))return;down.delete(e.pointerId);gap=0;if(!down.size)stage.classList.remove('drag')})
stage.addEventListener('dragstart',(e)=>e.preventDefault())
stage.addEventListener('wheel',(e)=>{
  if(e.ctrlKey||e.metaKey){e.preventDefault();zoom(Math.exp(-e.deltaY*(e.deltaMode?.05:.01)),e.clientX,e.clientY)}
  else if(k>1){e.preventDefault();pan(-e.deltaX,-e.deltaY)}
},{passive:false})
stage.addEventListener('dblclick',(e)=>k>=6?fit():zoom(1.8,e.clientX,e.clientY))
stage.addEventListener('keydown',(e)=>{
  if(e.ctrlKey||e.metaKey||e.altKey)return
  const does={'+':()=>zoom(1.5),'=':()=>zoom(1.5),'-':()=>zoom(1/1.5),'0':fit}[e.key]||(k>1&&{ArrowLeft:()=>pan(60,0),ArrowRight:()=>pan(-60,0),ArrowUp:()=>pan(0,60),ArrowDown:()=>pan(0,-60)}[e.key])
  if(does){e.preventDefault();does()}
})
zooms.hidden=false
zooms.addEventListener('click',(e)=>{const b=e.target.closest('[data-zoom]');if(b)b.dataset.zoom==='fit'?fit():zoom(b.dataset.zoom==='in'?1.5:1/1.5)})
addEventListener('resize',set)
const files=$('.files')
if(files){
  document.addEventListener('click',(e)=>{if(files.open&&!files.contains(e.target))files.open=false})
  document.addEventListener('keydown',(e)=>{if(e.key==='Escape'&&files.open){files.open=false;$('summary',files).focus()}})
}
let making=false
const say=(words)=>{told.textContent=words;told.hidden=!words}
document.addEventListener('click',async(e)=>{
  const a=e.target.closest('[data-file]');if(!a)return
  if(files)files.open=false
  if(!a.dataset.late||e.ctrlKey||e.metaKey||e.shiftKey)return
  e.preventDefault();if(making)return
  making=true;const quick=setTimeout(()=>say('Getting your file ready.'),400)
  const ask=new URL(a.href);ask.searchParams.set('ready','1')
  let end='This file could not be made. Try again in a few minutes.'
  for(let n=0;n<40;n++){
    let s=0;try{s=(await fetch(ask,{cache:'no-store'})).status}catch(err){}
    if(s===204){end='';location.href=a.href;break}
    if(s===413){end='This slate is too large for this file.';break}
    if(s===410||s===404){location.reload();return}
    if(s!==202&&s!==503)break
    if(s===503&&n>2)break
    await new Promise((r)=>setTimeout(r,s===202?1000:3000))
  }
  clearTimeout(quick);making=false;say(end)
})
})()`
