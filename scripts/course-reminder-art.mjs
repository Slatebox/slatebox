// Rebuild all 19 course reminder GIFs with the app's sharp install, or name
// individual course slugs. Run from the repo: node scripts/course-reminder-art.mjs
// Keep the seal legible on frame one for mail clients that do not play GIFs.
import { createRequire } from 'node:module'
import { writeFile } from 'node:fs/promises'
import { badgeSvg } from '../web/app/server/learn/certificate-render.mjs'
import { LIBRARY_COURSES } from '../web/app/imports/api/common/learn/library-courses/index.mjs'

const sharp = createRequire(new URL('../web/app/package.json', import.meta.url))('sharp')
const width = 720
const height = 332
const frames = 28
const wanted = new Set(process.argv.slice(2))
for (const slug of wanted) {
  if (!LIBRARY_COURSES.some(c => c.slug === slug)) throw new Error('Unknown course ' + slug)
}
for (const entry of LIBRARY_COURSES) {
  const { slug, course, steps } = entry
  if (wanted.size && !wanted.has(slug)) continue
  // The actual issuer on a shared project depends on the team or author.
  const team = steps.some(s => s.kind === 'exercise' && s.required !== false)
  const badge = badgeSvg({ ...course.badge, issuer: team ? 'Your team' : 'Slatebox' })
    .replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '')
  const images = []
  for (let step = 0; step < frames; step++) {
    const svg = draw({ slug, course, step, badge })
    images.push(await sharp(Buffer.from(svg)).ensureAlpha().raw().toBuffer())
  }
  const delay = images.map((_,i) => i === frames - 1 ? 1700 : 90)
  const bytes = await sharp(Buffer.concat(images), { raw: { width, height: height * frames, pageHeight: height, channels: 4 } })
    .gif({ loop: 0, delay, colours: 128, dither: 0, effort: 7, interFrameMaxError: 3 }).toBuffer()
  const info = await sharp(bytes, {animated:true}).metadata()
  if (bytes.length > 600000 || info.pages < 6 || info.pageHeight !== height || info.width !== width)
    throw new Error('Check frame size and animation for ' + slug)
  await writeFile(new URL('../web/app/public/tips/finish-' + slug + '.gif', import.meta.url), bytes)
  console.log(slug, info.pages, 'frames', bytes.length, 'bytes')
}

function draw({ slug, course, step, badge }) {
  const ink = '#163e33', green = '#0d7d62', gold = '#ffd275', white = '#fffef8', mint = '#c4e7d7'
  const accent = course.badge.color
  const ease = n => (1 - Math.cos(Math.PI * Math.max(0, Math.min(1, n)))) / 2
  const t = ease((step - 2) / 17)
  const focus = Math.min(2, Math.floor(t * 3))
  const star = Math.sin(Math.PI * ease((step - 14) / 13))
  const rect = (x, y, w, h, fill, r = 10, stroke = 'none', sw = 2) =>
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" rx="${r}" stroke="${stroke}" stroke-width="${sw}"/>`
  const circle = (x, y, r, fill, stroke = 'none', sw = 3) =>
    `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`
  const path = (d, color = ink, sw = 4, fill = 'none') =>
    `<path d="${d}" stroke="${color}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" fill="${fill}"/>`
  const label = (x, y, words, size = 23, color = ink, anchor = 'middle') =>
    `<text x="${x}" y="${y}" text-anchor="${anchor}" font-family="Helvetica,Arial,sans-serif" font-size="${size}" font-weight="bold" fill="${color}">${words}</text>`
  const cue = (x, y) => circle(x, y, 13, gold, ink)
  const tick = (x, y) => circle(x,y,19,green) + path(`M${x-9} ${y}l6 6 12 -13`,white,4)
  const times = (n, paint) => Array.from({ length: n }, (_,i) => paint(i)).join('')
  const tiles = (names, y = 63) => names.map((s,i) => {
    const x = i * 111
    return rect(x, y-29, 100, 58, focus === i ? gold : white, 10, ink, 3) + label(x+50,y+7,s,20)
  }).join('')
  const sheet = (x, y, w = 100) => rect(x, y, w, 98, white, 9, ink, 3) +
    rect(x+12, y+16, w-24, 13, mint, 4) + times(3,i => rect(x+12,y+44+i*14,w-(i === 2 ? 44 : 24),5,ink,2))
  const lens = (x, y) => path(`M${x+21} ${y+21}l28 28`,ink,10) + circle(x,y,30,'#ffcf6570',ink,6)
  const gradient = () => {
    const points = [[24,20],[24,110],[156,10],[156,65],[156,120],[302,65]]
    const edges = [[0,2],[0,3],[0,4],[1,2],[1,3],[1,4],[2,5],[3,5],[4,5]]
    const active = 1-t
    return edges.map(([a,b]) => path(`M${points[a]} L${points[b]}`, '#61a18d', 3)).join('') +
      points.map(([x,y]) => circle(x,y,17,white,ink,4)).join('') +
      cue(24+278*active, active < .475 ? 20 + 95*active : 65)
  }
  let title, scene
  switch (slug) {
    case 'ai-2010-2026':
      title = 'Trace AI milestones'
      scene = path('M20 62H302') + times(3,i => circle(26+i*135,62,10,white,ink)) +
        cue(26+270*t,62) + label(26,112,'2010',21) + label(161,112,'2018',21) + label(296,112,'2026',21)
      break
    case 'security-awareness':
      title = 'Spot a phishing email'
      scene = rect(16,5,240,132,white,12,ink,4) + path('M19 12 L136 87 L253 12') +
        path('M22 130L93 65M248 130L181 65',ink,3) + lens(62+155*t,58) +
        (t > .85 ? label(217,69,'!',34,'#aa330c') : '')
      break
    case 'incident-response':
      title = 'Plan the response'
      scene = path('M50 61H270') + tiles(['Detect','Contain','Recover']) + cue(50+t*222,118)
      break
    case 'ransomware-tabletop':
      title = 'Vote on a response'
      scene = times(3,i => {
        const x = 3 + 109*i
        return rect(x,3,96,95,[white,gold,mint][i],9,ink,3) + times(2,k=>rect(x+17,24+k*12,60-12*k,5,ink,2)) +
          times([1,3,2][i],k=>circle(x+22+k*24,73,9, t > (i+k)*.18 ? accent : white, ink,2))
      }) + (t > .82 ? tick(160,115) : '')
      break
    case 'ai-literacy-at-work':
      title = 'Review AI outputs'
      scene = sheet(12,15,120) + sheet(187,15,120) + label(72,45,'AI',18) + label(247,45,'Source',18) +
        (t < .9 ? lens(64+184*t,68) : tick(286,107))
      break
    case 'git-for-teams':
      title = 'Follow a branch'
      scene = path('M15 98H311') + path('M58 98Q161 -42 264 98',accent,5) +
        [15,58,264,311].map(x=>circle(x,98,10,white,ink)).join('') +
        [.32,.68].map(u=>circle(58+206*u,98-280*u*(1-u),11,white,accent)).join('') +
        cue(58+206*t,98-280*t*(1-t))
      break
    case 'secure-your-startup':
      title = 'Prioritize security'
      scene = times(3,i => {
        const y = 4 + 46*i
        return rect(8,y,306,38,i===focus ? mint : white,9) +
          label(25,y+25,['Access','Backups','Recovery'][i],21,ink,'start') +
          rect(162,y+12,132,14,'#dce5e1',7) + rect(162,y+12,Math.max(4,[132,102,70][i]*ease(3*t-i)),14,accent,7)
      })
      break
    case 'threat-modeling-as-a-team':
      title = 'Map the risks'
      scene = path('M54 68L161 24L268 68 161 115Z',ink,4) +
        [54,268].map(x=>rect(x-39,37,78,62,white,10,ink,3)).join('') +
        circle(161,24,18,white,ink) + circle(161,115,18,white,ink) + cue(54+214*t,68-44*(1-Math.abs(t*2-1))) +
        (t>.85 ? label(268,81,'!',38,'#ad351b') : '')
      break
    case 'personal-data-at-work':
      title = 'Limit personal data'
      scene = rect(3,5,312,128,white,15,ink,3) + circle(58,49,20,mint,ink) +
        path('M25 103 Q58 41 91 103Z',ink,3,mint) +
        times(3,i => rect(112,31+29*i,169-i*18,12,'#b0cebf',4) +
          rect(112,28+29*i,(169-i*18)*ease(3*t-i),18,ink,4))
      break
    case 'accessibility-for-product-teams':
      title = 'Check keyboard focus'
      scene = tiles(['Tab','Next','Save']) + rect(-6+111*focus,28,112,70,'none',15,accent,5) +
        path(`M${50+111*focus} 111l-10 15h20Z`,ink,2,ink)
      break
    case 'backprop-from-scratch':
      title = 'Trace a gradient'
      scene = gradient()
      break
    case 'gpt-from-scratch':
      title = 'Predict the next token'
      scene = tiles(['The','sky','is']) + rect(222,103,100*ease(t*1.3),31,gold,7) +
        (t>.65 ? label(272,126,'blue',21) : '')
      break
    case 'transformer-visually':
      title = 'See attention at work'
      scene = times(3,i=>path(`M${50+111*i} 91 Q161 ${i===1 ? 40 : -40} 161 91`,i===focus ? accent : '#92b6a5',i===focus ? 6 : 3)) +
        tiles(['It','finds','links'],105) + cue(161,32)
      break
    case 'tokenizer-from-scratch':
      title = 'Split text into tokens'
      scene = label(160,34,'visualize',32) + path('M160 50v23m-8 -8l8 8 8 -8',accent,4) +
        rect(66-34*t,86,110,48,gold,9,ink,3) + rect(180+34*t,86,78,48,mint,9,ink,3) +
        label(121-34*t,117,'visual',25) + label(219+34*t,117,'ize',25)
      break
    case 'bigrams-to-mlp':
      title = 'Generate a name'
      scene = times(4,i => {
        const x = 4 + 82*i
        const known = i < 2 || t > (i === 2 ? .32 : .82)
        return rect(x,38,68,68,known ? (i < 2 ? white : gold) : mint,12,ink,3) +
          label(x+34,83,known ? 'Maya'[i] : '?',32)
      }) + rect(-3+82*ease((t-.33)*2.4),31,164,82,'none',15,accent,4)
      break
    case 'evals-for-llm-apps':
      title = 'Compare model runs'
      scene = path('M12 15V124H314') + times(4,i=> {
        const h = 16 + [41,69,55,93][i]*ease(t*2-.25*i)
        return rect(35+68*i,124-h,43,h,i===3 ? accent : '#83bca6',5)
      }) + path('M12 49H315','#b26517',3)
      break
    case 'check-before-you-share':
      title = 'Compare sources'
      scene = times(3,i => sheet(3+111*i,9,91)) + lens(40+218*t,64)
      break
    case 'agents-on-your-canvas':
      title = 'Approve an agent’s edit'
      scene = rect(0,30,98,70,mint,10,ink,3) + label(49,73,'Agent',22) +
        path('M100 65H220m-15 -13l15 13-15 13') + rect(230,19,85,94,gold,8,ink,3) +
        times(3,i=>rect(244,36+i*16,55-i*6,6,ink,3)) + (t>.86 ? tick(296,106) : cue(114+96*t,65))
      break
    case 'your-first-week-here':
      title = 'Plan your first week'
      scene = rect(0,7,320,119,white,12,ink,3) + times(5,i => label(33+63*i,46,'MTWTF'[i],22) +
        (t >= i/5 ? tick(33+63*i,86) : circle(33+63*i,86,17,white,'#bddacd')))
      break
    default: throw new Error('Missing course reminder illustration for ' + slug)
  }
  const stars = times(8,i=>{
    const a = i*Math.PI/4 - .36, r = 145 + 12*star
    const x = 552+Math.cos(a)*r, y = 166+Math.sin(a)*r
    return `<g transform="translate(${x} ${y}) scale(${.3+star*.8})">${path('M0 -11 Q1 -1 10 0 Q1 1 0 11 Q-1 1 -10 0 Q-1 -1 0 -11Z','none',0,i%2 ? '#d3891a' : accent)}</g>`
  })
  return `<svg xmlns="http://www.w3.org/2000/svg" width="720" height="332" viewBox="0 0 720 332">
    <defs><pattern id="dots" width="29" height="29" patternUnits="userSpaceOnUse"><circle cx="7" cy="7" r="1.2" fill="#c0d8ca"/></pattern></defs>
    ${rect(0,0,720,332,'#e7f2e9',0)}${rect(0,0,720,332,'url(#dots)',0)}
    ${rect(31,30,161,38,ink,19)}${label(111,56,'Badge preview',20,white)}
    ${label(31,111,title,28,ink,'start')}
    <g transform="translate(38 150)">${scene}</g>
    <g transform="translate(416 30) scale(.68)">${badge}</g>
    ${stars}
  </svg>`
}
