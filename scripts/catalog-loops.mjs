// The library's looping pictures (library final.md §2.7, layer 1): one static SVG per catalogue entry,
// CSS keyframes only (no script), drawn from the entry's real preset (its lanes, steps or stages) and
// captioned with the rule's own sentence from the engine (behaviour.ts), so a rule change changes
// the picture. Written to web/app/public/library/<id>.svg.
//
// This is a template per board family (lanes, map, launch plan, pipeline, budget) with a scripted
// card path, not a headless Dragology replay of the drag spec: that generator is the next step.
//
//   node scripts/catalog-loops.mjs            write the files
//   node scripts/catalog-loops.mjs --check    exit 1 when a file differs (the snapshot test runs this)
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { validateWorkshop } from 'slateboxjs/workshops/model'
import { runwayMonths } from 'slateboxjs/workshops/rules'
import { catalogSamples } from 'slateboxjs/workshops/samples'
import { behaviourLines } from 'slateboxjs/workshops/behaviour'
import { catalog, catalogPreset } from 'slateboxjs/catalog'

const out = new URL('../web/app/public/library/', import.meta.url)
// The plans start on the next Monday: drawn from a fixed one, so a loop is the same file every day.
const samples = Object.fromEntries(Object.entries(catalogSamples).map(([key, make]) => [key, () => make('2026-11-23')]))
const esc = text => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
// a name in its room: whole words alone, never a part of one (a lone long word is cut and says so)
const whole = (label, most) => {
  const text = String(label)
  if (text.length <= most) return text
  const words = text.split(' ')
  while (words.length > 1 && (words.join(' ').length > most || /^(?:a|an|the|to|of|for|in|on|and|or|with|#|&)$|,$/i.test(words.at(-1)))) words.pop()
  const short = words.join(' ').replace(/[,:;]$/, '')
  return short.length > most || short.length < 3 ? text.slice(0, most - 1).trimEnd() + '…' : short
}
// an end of a line: its words, or its number as people write it (100M, 10T)
const end = value => (/^\d{6,}$/.test(String(value)) ? new Intl.NumberFormat('en-US', { notation: 'compact' }).format(Number(value)) : whole(value, 14))
const ink = '#24312e', paper = '#fffdf6', refuse = '#c2410c', accept = '#1f7a5c'
const fills = ['#d5e9e3', '#fbdfac', '#dedef4', '#dcebf3', '#efd7dc']

/** The sentence a loop is captioned with: the rule's own, from the engine. */
export function loopCaption(entry) {
  const board = validateWorkshop(catalogPreset(entry.id, undefined, samples))
  // Round 2's smart components: a timeline's snap, an estimate's or a spectrum's spread, a ranking's top n, a tree's
  // own line (its rules only say where each role sits), a flow's slots.
  if (entry.id === 'timeline') return behaviourLines(board).find(line => /snap/.test(line))
  if (board.kind === 'axis') return behaviourLines(board).find(line => /spread/.test(line))
  if (board.rank) return behaviourLines(board).find(line => / holds \d+\.$/.test(line))
  if (entry.id === 'tree') return entry.loop.caption
  // A learning board (a poll, a scale, a prediction, a reflection, a sorting quiz): the line of its one rule.
  if (board.behaviour?.rules.some(rule => ['tally', 'write', 'answer'].includes(rule.kind))) return behaviourLines(board)[0]
  switch (entry.id) {
    case 'decision-path': return 'Not connected'
    // A plan: the line of its note the loop shows (a slip, working days, the snap).
    case 'launch-plan': return behaviourLines(board).find(line => /^A slip/.test(line))
    case 'customer-go-live': return behaviourLines(board).find(line => /^Days are working days/.test(line))
    case 'hiring-plan': return behaviourLines(board).find(line => /snap/.test(line))
    case 'budget': return 'The total stays fixed.'
    // Pros and cons: the line that says what it weighs.
    case 'pros-cons': return behaviourLines(board).find(line => /^Weighs /.test(line))
    // A nested board: the line of its note the loop shows (how piles rank, where a solution sits, an action's warning).
    case 'sort-evidence': return behaviourLines(board).find(line => /^Piles rank/.test(line))
    case 'discovery-tree': return behaviourLines(board).find(line => /^Solutions sit/.test(line))
    case 'break-down-problem': case 'incident-review': return behaviourLines(board).find(line => /^Actions sit/.test(line))
    // Impact × effort, the reorg sandbox and goals & owners: a square's limit, open roles, the owners' rule.
    case 'impact-effort': return behaviourLines(board).find(line => /^Do now holds/.test(line))
    case 'reorg-sandbox': return behaviourLines(board).find(line => /^Open roles/.test(line))
    case 'goals-owners': return behaviourLines(board).find(line => /^A card is owned/.test(line))
    // A grid sheet: its built-in rule, the first line of its note.
    case 'printable-page': return behaviourLines(board).find(line => /^Tiles snap/.test(line))
    // A lane board or the pipeline: a line of its own "How this board behaves" note (a limit, the one the loop shows).
    default: return behaviourLines(board).filter(line => / holds \d+\.$/.test(line)).at(-1) ?? 'No rules: any card goes in any column.'
  }
}

// A still is the loop's picture without its motion and without its sentence (nobody reads one at the size of a card): the strip under every message box and the + menu
// show stills (WCAG 2.2.2: nothing there moves on its own); the library plays one loop at a time.
let still = false

// A caption fits the picture's width: 7px, a longer rule sentence set smaller so it never runs off the edge.
const captionSize = caption => Math.min(7, Math.floor(150 / (String(caption).length * 0.6) * 10) / 10)
const frame = (id, body, caption, keyframes) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 90" role="img" class="sb-loop-svg"><style>` +
  (still ? '' : `.c-${id}{font:600 ${captionSize(caption)}px system-ui,sans-serif;fill:${ink}}`) + `.t-${id}{font:5.5px system-ui,sans-serif;fill:${ink}}` +
  (still ? '' : `.m-${id},.r-${id},.d-${id}{animation:5s ease-in-out infinite}` + keyframes +
    // Reduced motion: the picture holds still wherever it is shown, an <img> included.
    `@media (prefers-reduced-motion:reduce){.m-${id},.r-${id},.d-${id}{animation:none}}`) +
  `</style><rect width="160" height="90" rx="6" fill="#faf8f2"/>${still ? `<g transform="translate(0 7)">${body}</g>` : `${body}<text class="c-${id}" x="80" y="84" text-anchor="middle">${esc(caption)}</text>`}</svg>\n`

function lanesLoop(entry, board, caption) {
  const id = entry.id, lanes = board.lanes.slice(0, 5), w = 150 / lanes.length
  const target = lanes.findIndex(lane => caption?.startsWith(lane.label)) >= 0 ? lanes.findIndex(lane => caption.startsWith(lane.label)) : Math.min(1, lanes.length - 1)
  let body = ''
  lanes.forEach((lane, i) => {
    const x = 5 + i * w
    body += `<rect ${i === target ? `class="d-${id}" ` : ''}x="${x + 1}" y="6" width="${w - 2}" height="64" rx="3" fill="${fills[i]}"/>` +
      `<text class="t-${id}" x="${x + w / 2}" y="14" text-anchor="middle">${esc(whole(lane.label, 12))}</text>`
    const full = i === target ? 2 : i === 0 ? 1 : 0
    for (let n = 0; n < full; n++) body += `<rect x="${x + 4}" y="${19 + n * 13}" width="${w - 8}" height="10" rx="2" fill="${paper}" stroke="#b9b3a3" stroke-width=".5"/>`
  })
  // The moving card: from the first lane toward the target, refused there, back home.
  const tx = 5 + target * w + 4, ty = 45
  body += `<rect class="m-${id}" x="9" y="32" width="${w - 8}" height="10" rx="2" fill="${paper}" stroke="${ink}" stroke-width=".6"/>`
  const keyframes = `@keyframes mv-${id}{0%,12%{transform:translate(0,0)}40%,60%{transform:translate(${tx - 9}px,${ty - 32}px)}52%{transform:translate(${tx - 9 + 2}px,${ty - 32}px)}56%{transform:translate(${tx - 9 - 2}px,${ty - 32}px)}88%,100%{transform:translate(0,0)}}` +
    `.m-${id}{animation-name:mv-${id}}@keyframes dm-${id}{0%,38%,66%,100%{opacity:1}44%,60%{opacity:.45;stroke:${refuse}}}.d-${id}{animation-name:dm-${id};stroke-width:1}`
  return frame(id, body, caption, keyframes)
}

// A timeline, an estimate, a spectrum: a line with its ticks, a chip that slides along it and stands on its value.
function axisLoop(entry, board, caption) {
  const id = entry.id
  let body = '<line x1="12" y1="46" x2="148" y2="46" stroke="' + ink + '" stroke-width="1.2"/>'
  for (let i = 0; i <= 8; i++) body += '<line x1="' + (12 + i * 17) + '" y1="43" x2="' + (12 + i * 17) + '" y2="49" stroke="' + ink + '" stroke-width=".6"/>'
  const ends = board.axis.labels ?? [String(board.axis.min), String(board.axis.max)]
  body += '<text class="t-' + id + '" x="12" y="58">' + esc(end(ends[0])) + '</text><text class="t-' + id + '" x="148" y="58" text-anchor="end">' + esc(end(ends[1])) + '</text>'
  // the class's spread under the line (an estimate, a spectrum) fades in once the chip stands
  if (board.axis.mode !== 'place') [3, 6, 9, 5, 2].forEach((h, i) => { body += '<rect class="d-' + id + '" x="' + (70 + i * 8) + '" y="' + (70 - h) + '" width="6" height="' + h + '" fill="' + fills[0] + '"/>' })
  body += '<g class="m-' + id + '"><rect x="14" y="14" width="30" height="12" rx="3" fill="' + fills[1] + '" stroke="' + ink + '" stroke-width=".6"/><line x1="29" y1="26" x2="29" y2="46" stroke="' + ink + '" stroke-width=".6"/></g>'
  const keyframes = '@keyframes mv-' + id + '{0%,12%{transform:translate(0,0)}45%,85%{transform:translate(68px,0)}100%{transform:translate(0,0)}}.m-' + id + '{animation-name:mv-' + id + '}' +
    '@keyframes dm-' + id + '{0%,45%,95%,100%{opacity:0}55%,85%{opacity:1}}.d-' + id + '{animation-name:dm-' + id + '}'
  return frame(id, body, caption, keyframes)
}

// A ranking: numbered places, a card lifted from the tray into a place while the others spring aside.
function rankLoop(entry, board, caption) {
  const id = entry.id
  const items = board.cards.slice(0, 4)
  let body = ''
  items.forEach((card, i) => {
    body += '<text class="t-' + id + '" x="48" y="' + (17 + i * 14) + '" text-anchor="end">' + (i + 1) + '.</text>' +
      '<rect ' + (i === 1 ? 'class="d-' + id + '" ' : '') + 'x="52" y="' + (8 + i * 14) + '" width="60" height="11" rx="2" fill="' + fills[i] + '" stroke="#b9b3a3" stroke-width=".5"/>' +
      '<text class="t-' + id + '" x="56" y="' + (15.5 + i * 14) + '">' + esc(whole(card.label, 14)) + '</text>'
  })
  body += '<rect class="m-' + id + '" x="118" y="50" width="36" height="11" rx="2" fill="' + paper + '" stroke="' + ink + '" stroke-width=".6"/>'
  const keyframes = '@keyframes mv-' + id + '{0%,12%{transform:translate(0,0)}45%,85%{transform:translate(-66px,-28px)}100%{transform:translate(0,0)}}.m-' + id + '{animation-name:mv-' + id + '}' +
    '@keyframes dm-' + id + '{0%,30%,90%,100%{transform:translate(0,0)}45%,85%{transform:translate(0,14px)}}.d-' + id + '{animation-name:dm-' + id + '}'
  return frame(id, body, caption, keyframes)
}

// A flow: slots joined by arrows; a piece drops into the empty one, then a packet runs along the arrows.
function slotsLoop(entry, board, caption) {
  const id = entry.id
  const slots = board.lanes.filter(lane => lane.station && board.quiz?.questions.some(q => q.lanes.includes(lane.id))).slice(0, 4)
  const w = 140 / slots.length
  let body = ''
  slots.forEach((slot, i) => {
    const x = 10 + i * w
    if (i) body += '<line x1="' + (x - 6) + '" y1="30" x2="' + (x + 2) + '" y2="30" stroke="#7d8f86" stroke-width="1.2"/>'
    body += '<rect x="' + (x + 2) + '" y="20" width="' + (w - 10) + '" height="20" rx="3" fill="' + fills[i] + '" stroke="' + ink + '" stroke-width=".4" stroke-dasharray="2 1"/>' +
      '<text class="t-' + id + '" x="' + (x + w / 2 - 3) + '" y="50" text-anchor="middle">' + esc(whole(slot.label, 10)) + '</text>'
  })
  body += '<rect class="m-' + id + '" x="' + (14 + w) + '" y="58" width="' + (w - 18) + '" height="10" rx="2" fill="' + paper + '" stroke="' + ink + '" stroke-width=".6"/>' +
    '<circle class="d-' + id + '" cx="14" cy="30" r="3" fill="#ffda75" stroke="' + ink + '" stroke-width=".5"/>'
  const keyframes = '@keyframes mv-' + id + '{0%,10%{transform:translate(0,0)}35%,100%{transform:translate(0,-33px)}}.m-' + id + '{animation-name:mv-' + id + '}' +
    '@keyframes dm-' + id + '{0%,45%{transform:translate(0,0);opacity:0}50%{opacity:1}90%{transform:translate(132px,0);opacity:1}100%{opacity:0}}.d-' + id + '{animation-name:dm-' + id + '}'
  return frame(id, body, caption, keyframes)
}

function mapLoop(entry, board, caption) {
  const id = entry.id
  const at = lane => ({ x: 22 + lane.station.column * 58, y: 20 + lane.station.row * 30 })
  let body = ''
  for (const lane of board.lanes) for (const next of lane.station.next) {
    const a = at(lane), b = at(board.lanes.find(item => item.id === next))
    body += `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="#7d8f86" stroke-width="1.2"/>`
  }
  board.lanes.forEach((lane, i) => {
    const p = at(lane)
    body += `<circle ${i === 2 ? `class="d-${id}" ` : ''}cx="${p.x}" cy="${p.y}" r="7" fill="${fills[i % 5]}" stroke="${ink}" stroke-width=".5"/><text class="t-${id}" x="${p.x}" y="${p.y + 13}" text-anchor="middle">${esc(whole(lane.label, 12))}</text>`
  })
  const [a, b, c] = [at(board.lanes[0]), at(board.lanes[1]), at(board.lanes[3])]
  body += `<circle class="m-${id}" cx="${a.x}" cy="${a.y}" r="3.5" fill="#ffda75" stroke="${ink}" stroke-width=".6"/>`
  const keyframes = `@keyframes mv-${id}{0%,10%{transform:translate(0,0)}35%,45%{transform:translate(${b.x - a.x}px,${b.y - a.y}px)}70%,90%{transform:translate(${c.x - a.x}px,${c.y - a.y}px)}100%{transform:translate(0,0)}}.m-${id}{animation-name:mv-${id}}` +
    `@keyframes dm-${id}{0%,30%,60%,100%{opacity:1}38%,52%{opacity:.35}}.d-${id}{animation-name:dm-${id}}`
  return frame(id, body, caption, keyframes)
}

function launchLoop(entry, board, caption) {
  const id = entry.id, tasks = board.cards.slice(0, 4), day = 130 / (board.launch?.day ?? 14)
  let body = `<line x1="${15 + 130 * 0.9}" y1="6" x2="${15 + 130 * 0.9}" y2="70" stroke="${accept}" stroke-width="1.2" stroke-dasharray="2 1.5"/><text class="t-${id}" x="${15 + 130 * 0.9}" y="76" text-anchor="middle">launch</text>`
  let start = 0
  tasks.forEach((task, i) => {
    const width = Math.max(10, (task.duration ?? 2) * day)
    body += `<rect ${i === tasks.length - 1 ? `class="m-${id}" ` : ''}x="${15 + start}" y="${9 + i * 15}" width="${width}" height="10" rx="2" fill="${fills[i]}" stroke="${ink}" stroke-width=".4"/><text class="t-${id}" x="${17 + start}" y="${16 + i * 15}">${esc(whole(task.label, 10))}</text>`
    start += width * 0.7
  })
  const keyframes = `@keyframes mv-${id}{0%,15%{transform:translate(0,0)}45%,65%{transform:translate(18px,0);fill:${refuse}}85%,100%{transform:translate(0,0)}}.m-${id}{animation-name:mv-${id}}`
  return frame(id, body, caption, keyframes)
}

function hiringLoop(entry, board, caption) {
  const id = entry.id, hires = board.cards.slice(0, 4), week = 130 / board.hiring.weeks / 7
  const runway = runwayMonths(board)
  let body = still ? '' : `<text class="t-${id}" x="15" y="7">${esc('Runway with these hires: ' + runway + ' months')}</text>`
  hires.forEach((hire, i) => {
    const from = (hire.lag ?? 0) * week, width = Math.max(8, hire.duration * week)
    body += `<g${i === 2 ? ` class="m-${id}"` : ''}><rect x="${15 + from}" y="${12 + i * 15}" width="${width}" height="10" rx="2" fill="${fills[i]}" stroke="${ink}" stroke-width=".4"/>` +
      `<rect x="${15 + from + width}" y="${15.5 + i * 15}" width="${Math.max(0, 130 - from - width)}" height="3" rx="1.5" fill="#3f6f8e" opacity=".45"/></g>` +
      (still ? '' : `<text class="t-${id}" x="${17 + from}" y="${19 + i * 15}">${esc(whole(hire.label, 12))}</text>`)
  })
  const keyframes = `@keyframes mv-${id}{0%,15%{transform:translate(0,0)}45%,65%{transform:translate(22px,0)}85%,100%{transform:translate(0,0)}}.m-${id}{animation-name:mv-${id}}`
  return frame(id, body, caption, keyframes)
}

function pipelineLoop(entry, board, caption) {
  return lanesLoop(entry, { ...board, lanes: board.lanes.slice(0, 5) }, caption)
}

function budgetLoop(entry, board, caption) {
  const id = entry.id, total = board.budget.total, teams = board.lanes
  let x = 8, body = ''
  teams.forEach((team, i) => {
    const width = 144 * (team.allocation ?? total / teams.length) / total
    body += `<rect ${i === 0 ? `class="m-${id}" ` : ''}x="${x}" y="24" width="${width}" height="22" fill="${fills[i]}" stroke="${ink}" stroke-width=".4"/><text class="t-${id}" x="${x + 2}" y="38">${team.label.length * 3.1 < width ? esc(whole(team.label, 9)) : ''}</text>`
    x += width
  })
  body += `<text class="t-${id}" x="80" y="16" text-anchor="middle">${esc(board.budget.currency + Math.round(total / 1000) + 'k total')}</text>`
  const keyframes = `@keyframes mv-${id}{0%,15%,85%,100%{transform:scaleX(1)}45%,60%{transform:scaleX(1.25)}}.m-${id}{animation-name:mv-${id};transform-box:fill-box;transform-origin:left}`
  return frame(id, body, caption, keyframes)
}

// Piles: three piles of notes; a note carried from the second pile to the first, and the piles re-rank.
function pilesLoop(entry, board, caption) {
  const id = entry.id, piles = board.cards.filter(card => !card.parentId && card.laneId === board.lanes[0].id).slice(0, 3)
  let body = ''
  piles.forEach((pile, i) => {
    const x = 8 + i * 50, kids = board.cards.filter(card => card.parentId === pile.id).length
    body += `<g${i < 2 ? ` class="${i ? 'd' : 'r'}-${id}"` : ''}><rect x="${x}" y="8" width="44" height="12" rx="2" fill="${fills[1]}" stroke="${ink}" stroke-width=".4"/>` +
      `<text class="t-${id}" x="${x + 3}" y="16">${esc(whole(pile.label, 11))}</text>`
    for (let n = 0; n < kids; n++) body += `<rect x="${x + 4}" y="${24 + n * 12}" width="40" height="9" rx="2" fill="${paper}" stroke="#b9b3a3" stroke-width=".5"/>`
    body += '</g>'
  })
  body += `<rect class="m-${id}" x="62" y="48" width="40" height="9" rx="2" fill="${paper}" stroke="${ink}" stroke-width=".6"/>`
  const keyframes = `@keyframes mv-${id}{0%,12%{transform:translate(0,0)}45%,85%{transform:translate(-50px,12px)}100%{transform:translate(0,0)}}.m-${id}{animation-name:mv-${id}}` +
    `@keyframes rk-${id}{0%,50%,100%{transform:translate(0,0)}60%,90%{transform:translate(50px,0)}}.r-${id}{animation-name:rk-${id}}` +
    `@keyframes rd-${id}{0%,50%,100%{transform:translate(0,0)}60%,90%{transform:translate(-50px,0)}}.d-${id}{animation-name:rd-${id}}`
  return frame(id, body, caption, keyframes)
}

// A tree: a card at the top, three under it, and under those; the card dragged up is refused (or flagged) and goes back.
function treeLoop(entry, board, caption) {
  const id = entry.id, root = board.cards.find(card => !card.parentId && card.laneId === board.lanes[0].id)
  const kids = board.cards.filter(card => card.parentId === root.id).slice(0, 3)
  let body = `<rect class="d-${id}" x="55" y="6" width="50" height="12" rx="2" fill="${fills[0]}" stroke="${ink}" stroke-width=".4"/><text class="t-${id}" x="58" y="14">${esc(whole(root.label, 13))}</text>`
  kids.forEach((kid, i) => {
    const x = 6 + i * 52
    body += `<line x1="80" y1="18" x2="${x + 24}" y2="28" stroke="#b5bdb3" stroke-width=".8"/><rect x="${x}" y="28" width="48" height="12" rx="2" fill="${fills[2]}" stroke="${ink}" stroke-width=".4"/>` +
      `<text class="t-${id}" x="${x + 3}" y="36">${esc(whole(kid.label, 12))}</text>`
  })
  body += `<line x1="30" y1="40" x2="30" y2="50" stroke="#b5bdb3" stroke-width=".8"/><rect class="m-${id}" x="8" y="50" width="44" height="11" rx="2" fill="${paper}" stroke="${ink}" stroke-width=".6"/>`
  const keyframes = `@keyframes mv-${id}{0%,15%{transform:translate(0,0)}45%,60%{transform:translate(50px,-34px)}52%{transform:translate(53px,-34px)}56%{transform:translate(47px,-34px)}85%,100%{transform:translate(0,0)}}.m-${id}{animation-name:mv-${id}}` +
    `@keyframes dm-${id}{0%,40%,64%,100%{stroke:${ink}}46%,60%{stroke:${refuse};stroke-width:1.2}}.d-${id}{animation-name:dm-${id}}`
  return frame(id, body, caption, keyframes)
}

// A 2 by 2: four squares and the cards on them; a card dragged into a full Do now dims it and goes back.
function matrixLoop(entry, board, caption) {
  const id = entry.id, [xId, yId] = board.nest.axes
  const squares = [[8, 6, fills[0]], [80, 6, fills[2]], [8, 38, '#f3eee0'], [80, 38, fills[4]]]
  let body = squares.map(([x, y, fill], i) => `<rect${i ? '' : ` class="d-${id}"`} x="${x}" y="${y}" width="70" height="30" rx="2" fill="${fill}"/>`).join('') +
    `<text class="t-${id}" x="11" y="13">Do now</text>`
  for (const card of board.cards.filter(item => item.laneId === board.lanes[0].id)) {
    const x = 8 + card.fields[xId] * 14, y = 6 + (10 - card.fields[yId]) * 6
    body += `<rect${card.id === 'billing' ? ` class="m-${id}"` : ''} x="${Math.min(136, x)}" y="${Math.min(62, y)}" width="12" height="5" rx="1" fill="${paper}" stroke="${ink}" stroke-width=".4"/>`
  }
  const keyframes = `@keyframes mv-${id}{0%,15%{transform:translate(0,0)}45%,60%{transform:translate(-100px,-36px)}85%,100%{transform:translate(0,0)}}.m-${id}{animation-name:mv-${id}}` +
    `@keyframes dm-${id}{0%,40%,64%,100%{stroke:none}46%,60%{stroke:${refuse};stroke-width:1.2}}.d-${id}{animation-name:dm-${id}}`
  return frame(id, body, caption, keyframes)
}

// A grid sheet: the tray's stamps beside a page of cells; a stamp's copy snaps into a free cell, a second one held over
// a taken cell is refused and goes back.
function gridLoop(entry, board, caption) {
  const id = entry.id, { rows, cols } = board.grid.cells
  const stamps = board.cards.filter(card => card.tile?.stamp).slice(0, 4)
  let body = stamps.map((card, i) => `<rect x="6" y="${6 + i * 15}" width="38" height="12" rx="2" fill="${fills[i % 5]}"/><text class="t-${id}" x="9" y="${14 + i * 15}">${esc(whole(card.label, 10))}</text>`).join('')
  body += `<rect x="56" y="3" width="56" height="72" fill="#fff" stroke="#b8bfb6" stroke-width=".6"/>`
  const w = 48 / cols, h = 64 / rows
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const taken = board.cards.some(card => card.laneId === board.lanes[1].id && card.cell && r >= card.cell.row && r < card.cell.row + (card.cell.rows ?? 1) && c >= card.cell.col && c < card.cell.col + (card.cell.cols ?? 1))
    body += `<rect${r === 0 && c === 0 ? ` class="d-${id}"` : ''} x="${(60 + c * w).toFixed(1)}" y="${(7 + r * h).toFixed(1)}" width="${(w - 1).toFixed(1)}" height="${(h - 1).toFixed(1)}" rx="1" fill="${taken ? fills[0] : '#f4f1e8'}"/>`
  }
  body += `<rect class="m-${id}" x="6" y="21" width="38" height="12" rx="2" fill="${paper}" stroke="${ink}" stroke-width=".6"/>`
  const keyframes = `@keyframes mv-${id}{0%,10%{transform:translate(0,0)}35%,48%{transform:translate(${(60 + (cols - 1) * w - 6).toFixed(1)}px,${(7 + (rows - 1) * h - 21).toFixed(1)}px)}50%{transform:translate(0,0)}62%,72%{transform:translate(54px,-14px)}90%,100%{transform:translate(0,0)}}.m-${id}{animation-name:mv-${id}}` +
    `@keyframes dm-${id}{0%,60%,76%,100%{stroke:none}64%,72%{stroke:${refuse};stroke-width:1.2}}.d-${id}{animation-name:dm-${id}}`
  return frame(id, body, caption, keyframes)
}

// The learning boards (tally.ts, learnRules.ts, quiz.ts): a chip from the tray (the first column) into a choice, and what
// the board answers once it is in: each column's share (a poll or a scale), the note that was hidden (a prediction), a tick
// or a cross on each sorted card (a sorting quiz). A reflection is one card, written in line by line. A still shows the
// answer too: the picture without its motion says what the board does.
const ruleOf = (board, kind) => board.behaviour?.rules.find(rule => rule.kind === kind && rule.on)
const n1 = value => Number(value.toFixed(1))
// A column's name on one line, or two when it is long (never cut mid-word), set smaller only when a word is wider still.
function laneLabel(id, label, cx, w) {
  const room = w - 3, fits = (text, size) => text.length * size * 0.56 <= room
  if (fits(label, 5.5)) return `<text class="t-${id}" x="${n1(cx)}" y="14" text-anchor="middle">${esc(label)}</text>`
  const words = label.split(/\s+/)
  let best = [label, '']
  for (let i = 1; i < words.length; i++) {
    const pair = [words.slice(0, i).join(' '), words.slice(i).join(' ')]
    if (Math.max(...pair.map(t => t.length)) < Math.max(...best.map(t => t.length))) best = pair
  }
  const longest = Math.max(...best.map(t => t.length))
  const size = fits('x'.repeat(longest), 5.5) ? 5.5 : n1(room / (longest * 0.56))
  const style = size === 5.5 ? '' : ` style="font-size:${size}px"`
  return `<text class="t-${id}" x="${n1(cx)}" y="11.5" text-anchor="middle"${style}>${esc(best[0])}` +
    (best[1] ? `<tspan x="${n1(cx)}" dy="6">${esc(best[1])}</tspan>` : '') + '</text>'
}
function learnColumns(id, board, chosen) {
  const lanes = board.lanes, w = 150 / lanes.length
  let body = ''
  lanes.forEach((lane, i) => {
    const x = 5 + i * w
    body += `<rect${i === chosen ? ` class="d-${id}"` : ''} x="${n1(x + 1)}" y="6" width="${n1(w - 2)}" height="64" rx="3" fill="${i ? fills[(i - 1) % 5] : '#efeadb'}"/>` +
      laneLabel(id, lane.label, x + w / 2, w)
  })
  return { body, w, at: i => 5 + i * w }
}
const chip = (id, x, w) => `<rect class="m-${id}" x="${n1(x)}" y="24" width="${n1(w)}" height="9" rx="4.5" fill="${paper}" stroke="${ink}" stroke-width=".6"/>`
const carried = (id, dx, dy = 0) => `@keyframes mv-${id}{0%,10%{transform:translate(0,0)}35%,90%{transform:translate(${n1(dx)}px,${dy}px)}100%{transform:translate(0,0)}}.m-${id}{animation-name:mv-${id}}`
const shown = (id, from, to) => `@keyframes rv-${id}{0%,${from}%{opacity:0}${to}%,88%{opacity:1}98%,100%{opacity:0}}.r-${id}{animation-name:rv-${id}}`
const lit = (id, color) => `@keyframes dm-${id}{0%,30%,90%,100%{stroke:none}38%,86%{stroke:${color};stroke-width:1}}.d-${id}{animation-name:dm-${id}}`

// A poll or a scale: the vote goes into a column, then every column shows its share (made up for the picture).
function tallyLoop(entry, board, caption) {
  const id = entry.id, chosen = 2, { body: columns, w, at } = learnColumns(id, board, chosen)
  const shares = board.lanes.slice(1).map((_, i) => (i + 1 === chosen ? 46 : [18, 22, 9, 3, 2][i] ?? 2))
  let body = columns + `<g class="r-${id}">`
  shares.forEach((share, i) => {
    const x = at(i + 1), h = Math.max(2, share * 0.55)
    body += `<rect x="${n1(x + 4)}" y="${n1(66 - h)}" width="${n1(w - 8)}" height="${n1(h)}" rx="1.5" fill="${accept}" opacity=".35"/>` +
      `<text class="t-${id}" x="${n1(x + w / 2)}" y="${n1(63 - h)}" text-anchor="middle">${share}%</text>`
  })
  const cw = Math.min(w - 8, 22)
  body += '</g>' + chip(id, at(0) + (w - cw) / 2, cw)
  return frame(id, body, caption, carried(id, at(chosen) - at(0)) + shown(id, 38, 48) + lit(id, accept))
}

// A prediction: the guess goes into a choice, then the note that was hidden appears beside the board.
function predictLoop(entry, board, caption) {
  const id = entry.id, chosen = 2, { body: columns, w, at } = learnColumns(id, board, chosen)
  const cw = Math.min(w - 8, 24)
  const body = columns + `<g class="r-${id}"><rect x="40" y="44" width="80" height="22" rx="3" fill="#fff7d6" stroke="#c9a227" stroke-width=".6"/>` +
    `<text class="t-${id}" x="80" y="53" text-anchor="middle">What really happened</text><rect x="52" y="57" width="56" height="3" rx="1.5" fill="#d9c27a"/></g>` +
    chip(id, at(0) + (w - cw) / 2, cw)
  return frame(id, body, caption, carried(id, at(chosen) - at(0)) + shown(id, 40, 52) + lit(id, ink))
}

// A sorting quiz: two cards sorted with a tick each, one carried in, and a cross on the one in the wrong group.
function sortLoop(entry, board, caption) {
  const id = entry.id, { body: columns, w, at } = learnColumns(id, board, -1)
  const cw = w - 10
  let body = columns
  for (const [lane, row, right] of [[1, 0, true], [2, 0, true], [2, 1, false]]) {
    const x = at(lane) + 5, y = 23 + row * 13
    body += `<rect x="${n1(x)}" y="${y}" width="${n1(cw)}" height="10" rx="2" fill="${paper}" stroke="#b9b3a3" stroke-width=".5"/>` +
      `<text${right ? '' : ` class="r-${id}"`} x="${n1(x + cw - 5)}" y="${y + 7.5}" text-anchor="middle" style="font:700 7px system-ui,sans-serif;fill:${right ? accept : refuse}">${right ? '✓' : '✗'}</text>`
  }
  for (let n = 0; n < 2; n++) body += `<rect x="${n1(at(0) + 5)}" y="${46 + n * 12}" width="${n1(cw)}" height="10" rx="2" fill="${paper}" stroke="#b9b3a3" stroke-width=".5"/>`
  body += `<rect class="m-${id}" x="${n1(at(0) + 5)}" y="23" width="${n1(cw)}" height="10" rx="2" fill="${paper}" stroke="${ink}" stroke-width=".6"/>` +
    `<text class="r-${id}" x="${n1(at(1) + 5 + cw - 5)}" y="43.5" text-anchor="middle" style="font:700 7px system-ui,sans-serif;fill:${accept}">✓</text>`
  return frame(id, body, caption, carried(id, at(1) - at(0), 13) + shown(id, 40, 50))
}

// A reflection: one card that is yours, written in line by line; the words stay with you.
function writeLoop(entry, board, caption) {
  const id = entry.id
  let body = `<rect x="20" y="6" width="120" height="64" rx="3" fill="${fills[2]}"/><text class="t-${id}" x="80" y="14" text-anchor="middle">${esc(board.lanes[0].label)}</text>` +
    `<rect x="30" y="19" width="100" height="46" rx="2" fill="${paper}" stroke="${ink}" stroke-width=".6"/>`
  ;[78, 84, 52].forEach((width, i) => {
    body += `<rect class="${['m', 'r', 'd'][i]}-${id}" x="36" y="${26 + i * 9}" width="${width}" height="3" rx="1.5" fill="#8a9a92" style="transform-box:fill-box;transform-origin:left"/>`
  })
  body += `<text class="t-${id}" x="125" y="61" text-anchor="end" style="fill:#5d6b65">Only you see it</text>`
  const grow = (name, from, to) => `@keyframes ${name}-${id}{0%,${from}%{transform:scaleX(0)}${to}%,90%{transform:scaleX(1)}100%{transform:scaleX(0)}}`
  return frame(id, body, caption, grow('wa', 5, 30) + grow('wb', 30, 55) + grow('wc', 55, 75) +
    `.m-${id}{animation-name:wa-${id}}.r-${id}{animation-name:wb-${id}}.d-${id}{animation-name:wc-${id}}`)
}

/** The SVG text of one entry's still: the loop's first frame, with no motion. */
export function stillSvg(entry) {
  still = true
  try { return loopSvg(entry) } finally { still = false }
}

/** The SVG text of one entry's loop. */
export function loopSvg(entry) {
  const board = validateWorkshop(catalogPreset(entry.id, undefined, samples))
  const caption = loopCaption(entry)
  if (board.lanes[0].station) return mapLoop(entry, board, caption)
  if (board.kind === 'launch-plan') return launchLoop(entry, board, caption)
  if (board.kind === 'axis') return axisLoop(entry, board, caption)
  if (board.rank) return rankLoop(entry, board, caption)
  if (board.quiz && board.lanes.some(lane => lane.station)) return slotsLoop(entry, board, caption)
  if (board.kind === 'hiring-plan') return hiringLoop(entry, board, caption)
  if (board.kind === 'pipeline') return pipelineLoop(entry, board, caption)
  if (board.kind === 'budget') return budgetLoop(entry, board, caption)
  if (board.kind === 'nest' && board.nest.layout === 'matrix') return matrixLoop(entry, board, caption)
  if (board.kind === 'nest') return board.nest.layout === 'clusters' ? pilesLoop(entry, board, caption) : treeLoop(entry, board, caption)
  if (board.kind === 'grid') return gridLoop(entry, board, caption)
  if (ruleOf(board, 'tally')) return tallyLoop(entry, board, caption)
  if (ruleOf(board, 'write')) return writeLoop(entry, board, caption)
  if (board.quiz && ruleOf(board, 'answer')?.questions?.some(question => question.type === 'sort')) return sortLoop(entry, board, caption)
  if (board.quiz) return predictLoop(entry, board, caption)
  return lanesLoop(entry, board, caption)
}

if (import.meta.url === new URL(process.argv[1], 'file:').href) {
  mkdirSync(out, { recursive: true })
  const check = process.argv.includes('--check')
  let stale = 0
  for (const entry of catalog) {
    for (const [name, text] of [[entry.id + '.svg', loopSvg(entry)], [entry.id + '-still.svg', stillSvg(entry)]]) {
      const file = new URL(name, out)
      if (check) {
        let was = ''
        try { was = readFileSync(file, 'utf8') } catch { /* missing */ }
        if (was !== text) { stale++; console.error('Out of date: ' + name) }
      } else writeFileSync(file, text)
    }
  }
  if (check && stale) process.exit(1)
  console.log(check ? 'Every loop is up to date.' : 'Wrote ' + catalog.length + ' loops to ' + out.pathname)
}
