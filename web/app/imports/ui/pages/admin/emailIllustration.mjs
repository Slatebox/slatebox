// Original illustrations for catalog references. The browser renders only visible posters
// and encodes the selected example on demand. No real API call, account data or key.
import { GIFEncoder, quantize, applyPalette } from 'gifenc'

const ink='#112943',paper='#fff9ed',mint='#79efc3',yellow='#ffda61',coral='#ff896b',blue='#4561d0'
const colors=['#c5eafa','#e0d0ff','#ffe398','#ffc9dc','#a4f4d7']
const clamp = n => Math.max(0,Math.min(1,n))
const ease = n => clamp(n)**2*(3-2*clamp(n))
export function drawScene(c,row,phase) {
  const {scene:s} = row
  const {mode,from,to}=s
  const t=ease(.5-.5*Math.cos(phase*Math.PI*2))
  const seed=Array.from(row.id).reduce((n,l)=>(n*31+l.codePointAt(0))>>>0,17)
  const bg=colors[seed%colors.length]
  c.setTransform(c.canvas.width/600,0,0,c.canvas.height/326,0,0)
  c.lineCap='round'
  const fill=(color,border)=>{c.fillStyle=color;c.fill();if(border){c.strokeStyle=ink;c.lineWidth=2.5;c.stroke()}}
  function rect(x,y,w,h,color,r=12,border=true){
    c.beginPath();c.roundRect(x,y,w,h,r);fill(color,border)
  }
  function dot(x,y,r,color){c.beginPath();c.arc(x,y,r,0,Math.PI*2);fill(color,true)}
  function line(x,y,u,v,color=ink,w=4){c.beginPath();c.moveTo(x,y);c.lineTo(u,v);c.strokeStyle=color;c.lineWidth=w;c.stroke()}
  function text(a,x,y,w,size=19,color=ink,align='center'){
    c.font='bold '+size+'px Arial, sans-serif';c.fillStyle=color;c.textAlign=align;c.textBaseline='middle'
    c.fillText(String(a),x,y,w)
  }
  function lines(str,x,y,w,size=19,count=2,color=ink) {
    c.font='bold '+size+'px Arial, sans-serif'
    const parts=['']
    for(const word of str.split(' ')){
      const i=parts.length-1, next=(parts[i]+' '+word).trim()
      if(i<count-1&&parts[i]&&c.measureText(next).width>w)parts.push(word)
      else parts[i]=next
    }
    parts.forEach((p,i)=>text(p,x,y+(i-(parts.length-1)/2)*(size+4),w,size,color))
  }
  function tag(a,x,y,w,color=paper){rect(x-w/2,y-22,w,44,color);text(a,x,y+1,w-16,18)}
  function pointer(x,y,name,color){
    c.beginPath();c.moveTo(x,y);c.lineTo(x+4,y+27);c.lineTo(x+12,y+17);c.lineTo(x+26,y+13);c.closePath();fill(color,true)
    rect(x+11,y+20,65,26,color,7);text(name,x+43,y+34,58,15)
  }
  function arrow(x,y,end){line(x,y,end,y);line(end-10,y-9,end,y);line(end-10,y+9,end,y)}
  function dots(x,y,k=1){for(let i=0;i<3;i++)dot(x+(i-1)*36*k,y,10*k,[mint,yellow,coral][i])}
  rect(0,0,600,326,bg,0,false)
  for(let x=9;x<600;x+=22)for(let y=10;y<326;y+=22){c.fillStyle='#10284224';c.fillRect(x,y,2,2)}
  rect(18,15,564,296,paper,18)
  rect(18,15,564,53,ink,16)
  text(row.name,38,42,470,24,paper,'left')
  dots(538,41,.56)
  if(mode==='api'){
    rect(37,84,526,158,ink)
    tag(s.verb,101,119,98,s.read?mint:yellow)
    text(from,164,120,371,22,paper,'left')
    text(s.path,54,161,491,17,mint,'left')
    const keys=s.params.length?s.params.join(' · '):'No parameters'
    text(keys,54,199,493,17,paper,'left')
    line(54,225,54+480*t,225,coral)
    tag(s.scope||row.group,163,273,239,bg)
    tag(s.confirm?'Confirmation required':s.read?'Read only':'Write operation',430,273,238,s.read?mint:yellow)
    pointer(130+285*t,180,'Agent',yellow)
    return
  }
  if(mode==='vendor'){
    rect(38,87,524,86,bg)
    lines(s.sample,300,130,483,21,3)
    tag(from,159,235,225,yellow)
    arrow(284,236,326)
    dot(282+40*t,236,7,coral)
    rect(336,193,220,82,t>.5?mint:paper)
    lines(to,446,233,201,19,3)
    pointer(114+t*73,247,'You',mint)
    pointer(345+112*t,251,'Agent',yellow)
    return
  }
  if(['map','fork','edge'].includes(mode)){
    const nodes=to.split(' / ')
    tag(from,151,173,202,yellow)
    nodes.forEach((label,i)=>{
      const y=173+(i-(nodes.length-1)/2)*72
      line(252,173,362,y)
      dot(252+t*110,173+(y-173)*t,7,blue)
      tag(label,453,y,185,[mint,coral,bg][i])
    })
    pointer(230+t*93,183,'Agent',yellow);pointer(98+52*t,198,'You',mint)
    return
  }
  if(mode==='phone'){
    rect(74,92,178,103,ink)
    text('JOIN',163,119,120,20,paper)
    text('6 8 4 2',163,158,138,27,yellow)
    arrow(274,143,349)
    rect(392,79,106,136,ink,19)
    rect(400,91,90,110,mint,13)
    text(t>.64?'Joined':'6842'.slice(0,1+Math.floor(t*5)),445,145,78,19)
  }else if(['voice','video'].includes(mode)){
    rect(44,87,512,117,ink)
    if(mode==='voice'){
      for(let i=0;i<35;i++){
        const h=8+33*Math.abs(Math.sin(i*.5+phase*12))*Math.sin((i+1)/36*Math.PI)
        line(79+i*13,145-h,79+i*13,145+h,i<34*t?mint:coral,6)
      }
    }else for(let i=0;i<2;i++){
      const x=180+239*i
      rect(x-100,98,200,95,i?bg:mint)
      dot(x,131+(i?5*t:0),20,i?coral:yellow)
      rect(x-34,158,68,34,i?yellow:blue,17)
      dot(x-79,115,6,t>.55?coral:paper)
    }
  }else if(['chart','meter','time'].includes(mode)){
    for(let i=0;i<3;i++){
      const x=63+(mode==='time'?i*88+t*i*35:0), y=89+i*40
      rect(55,y,490,28,'#f1eee5',9,false)
      rect(x,y,(mode==='time'?175:385-85*i)*(.65+.35*t),28,[blue,mint,coral][(i+seed)%3],9)
    }
  }else if(['board','assign','workshop','folder'].includes(mode)){
    for(let i=0;i<3;i++){
      const x=65+166*i
      if(mode==='folder')rect(x,85,78,30,yellow,6)
      rect(x,99,142,106,bg);rect(x+11,158,119,29,paper,6)
      line(x+24,172,x+89,172)
    }
    rect(77+332*t,109,119,37,yellow,7)
    text(mode==='assign'?'Assign':mode==='folder'?'Project':from,136+332*t,127,106,15)
  }else if(['mask','reveal','choice'].includes(mode)){
    for(let i=0;i<3;i++){
      const x=73+i*160,open=mode==='choice'||(mode==='mask'?t<.35:t>.35)
      rect(x,98,131,97,open?[mint,yellow,coral][i]:ink)
      if(open){text(['A','B','C'][i],x+65,146,75,31);if(t>.5&&i===seed%3)dot(x+112,105,14,blue)}
      else text('?',x+65,146,60,33,paper)
    }
  }else if(['frame','zoom','cursor','draw','pen','color','art'].includes(mode)){
    const x=124+225*t
    rect(57,91,486,111,mode==='color'&&t>.4?bg:'#f0eee8')
    if(mode==='pen'||mode==='draw'){
      for(let i=0;i<130*t;i++){const y=j=>148+32*Math.sin(j*.073);line(87+3*i,y(i),90+3*i,y(i+1),blue,5)}
    }else{
      line(144,143,455,155)
      for(let i=0;i<3;i++)dot(147+149*i,144+i*5,mode==='zoom'&&i===1?18+29*t:23,mode==='color'&&t<.4?paper:[yellow,coral,mint][i])
      if(mode==='frame'||mode==='zoom') {c.strokeStyle=blue;c.lineWidth=4;c.strokeRect(93+140*t,99,281-131*t,94)}
      if(mode==='art'){text('✦',x,142,94,49+23*t,blue)}
    }
    pointer(x,142,'You',mint)
    pointer(427-136*t,107,'Agent',yellow)
  }else if(['timer','history','undo'].includes(mode)){
    line(96,152,504,152)
    for(let i=0;i<5;i++)dot(96+102*i,152,14,bg)
    const x=96+408*(mode==='timer'?t:1-t)
    dot(x,152,37,yellow);line(x,152,x,127);line(x,152,x+23*Math.cos(t*6),152+23*Math.sin(t*6))
  }else if(mode==='evidence'){
    rect(49,89,193,112,bg)
    text('Review record',145,119,170)
    tag('Signed v3',145,163,154,mint)
    arrow(260,143,328)
    dot(263+60*t,143,8,coral)
    rect(349,89,196,112,bg)
    text(to,447,119,173)
    tag('Check target',447,163,164,yellow)
  }else if(mode==='prompt'||mode==='chat'||mode==='code'){
    rect(65,92,414,52,ink)
    text(mode==='code'?'> '+from:from,271,118,388,20,paper)
    rect(145,153,387,53,mint)
    if(t<.31)dots(337,180,.64)
    else text(to,337,180,363,20)
  }else{
    // Files move into review, approval and access examples show the decision point.
    for(let i=0;i<2;i++){
      const x=151+295*i
      rect(x-76,90,152,114,i?bg:paper)
      for(let j=0;j<3;j++)line(x-53,118+24*j,x+39-11*j,118+24*j)
    }
    arrow(250,149,348)
    const x=183+250*t
    dot(x,149,34,mode==='lock'?yellow:mint)
    if(mode==='lock'){
      c.beginPath();c.arc(x,143,13,Math.PI,Math.PI*2);c.stroke()
      rect(x-17,143,34,24,ink,4)
    }else if(mode==='invite'||mode==='file')text(mode==='invite'?'@':'↗',x,149,45,28)
    else{line(x-15,149,x-4,160);line(x-4,160,x+16,137)}
  }
  tag(from,159,246,226,t<.56?yellow:bg)
  arrow(282,246,317)
  tag(to,440,246,226,t>=.56?mint:paper)
  if(!['frame','zoom','cursor','draw','pen','color','art'].includes(mode)){
    pointer(127+62*t,251,mode==='evidence'||mode==='lock'?'Review':'Agent',yellow)
    pointer(423+57*t,252,'You',mint)
  }
}

// Limit rendering to a frame at a time. Cancel promptly when the selected row changes.
export async function encodeScene(canvas,row,cancelled) {
  const c=canvas.getContext('2d',{willReadFrequently:true})
  const gif=GIFEncoder()
  let palette
  for(let n=0;n<22;n++){
    if(cancelled())return null
    drawScene(c,row,(n+5)/22)
    const pixels=c.getImageData(0,0,600,326).data
    if(!palette)palette=quantize(pixels,90,{format:'rgb565'})
    gif.writeFrame(applyPalette(pixels,palette,'rgb565'),600,326,{...(n===0?{palette,repeat:0}:{}),delay:175})
    await new Promise(resolve=>setTimeout(resolve,0))
  }
  gif.finish()
  return gif.bytes()
}
