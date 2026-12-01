// The recall eval set for picture or document to diagram (surface vision.diagram): 20 diagrams, each
// drawn as a picture two ways (a crisp screenshot of a diagram tool, and a hand-drawn sketch on paper:
// wobbly boxes, a marker font), with the notes and lines a reading must find. A run (the live runner,
// scripts/evals/picture-to-diagram/live.mjs) renders each picture (sharp), sends it to a running app's
// slates.importDiagram with planOnly (the model is the app's own, chosen in AI control) and scores the
// draft it answers with vision.mjs recallOf. The set passes when the mean note recall and the mean line
// recall reach RECALL_BAR.
//
// Pure data and an SVG writer: no Meteor, no model. Every word here is original sample content.

export const RECALL_BAR = Object.freeze({ notes: 0.9, lines: 0.75 })

// [id, words, column, row, shape?]; lines [from id, to id, label?]
export const VISION_SET = Object.freeze([
  { id: 'signup', title: 'Sign-up flow', nodes: [['a', 'Visit site', 0, 0], ['b', 'Create account', 1, 0], ['c', 'Email confirmed?', 2, 0, 'diamond'], ['d', 'Welcome tour', 3, 0], ['e', 'Resend email', 2, 1]], lines: [['a', 'b'], ['b', 'c'], ['c', 'd', 'yes'], ['c', 'e', 'no'], ['e', 'c']] },
  { id: 'checkout', title: 'Checkout service map', nodes: [['a', 'Web app', 0, 0], ['b', 'API gateway', 1, 0], ['c', 'Orders', 2, 0], ['d', 'Payments', 2, 1], ['e', 'Ledger database', 3, 1, 'ellipse']], lines: [['a', 'b'], ['b', 'c'], ['b', 'd'], ['d', 'e'], ['c', 'e']] },
  { id: 'hiring', title: 'Hiring pipeline', nodes: [['a', 'Job posted', 0, 0], ['b', 'Screening call', 1, 0], ['c', 'Team interview', 2, 0], ['d', 'Offer', 3, 0], ['e', 'Rejected', 2, 1]], lines: [['a', 'b'], ['b', 'c'], ['c', 'd'], ['c', 'e']] },
  { id: 'org', title: 'Small team', nodes: [['a', 'Head of product', 1, 0], ['b', 'Design lead', 0, 1], ['c', 'Engineering lead', 1, 1], ['d', 'Research', 2, 1], ['e', 'Frontend', 1, 2], ['f', 'Platform', 2, 2]], lines: [['a', 'b'], ['a', 'c'], ['a', 'd'], ['c', 'e'], ['c', 'f']] },
  { id: 'incident', title: 'Incident response', nodes: [['a', 'Alert fires', 0, 0], ['b', 'On-call paged', 1, 0], ['c', 'Customer impact?', 2, 0, 'diamond'], ['d', 'Status page update', 3, 0], ['e', 'Fix and monitor', 2, 1], ['f', 'Write postmortem', 3, 1]], lines: [['a', 'b'], ['b', 'c'], ['c', 'd', 'yes'], ['c', 'e', 'no'], ['d', 'e'], ['e', 'f']] },
  { id: 'content', title: 'Content calendar', nodes: [['a', 'Idea backlog', 0, 0], ['b', 'Draft', 1, 0], ['c', 'Edit', 2, 0], ['d', 'Schedule', 3, 0], ['e', 'Publish', 3, 1]], lines: [['a', 'b'], ['b', 'c'], ['c', 'd'], ['d', 'e']] },
  { id: 'iot', title: 'Sensor data path', nodes: [['a', 'Sensors', 0, 0], ['b', 'Edge hub', 1, 0], ['c', 'Message queue', 2, 0], ['d', 'Stream processor', 2, 1], ['e', 'Dashboard', 3, 1], ['f', 'Cold storage', 1, 1, 'ellipse']], lines: [['a', 'b'], ['b', 'c'], ['c', 'd'], ['d', 'e'], ['d', 'f']] },
  { id: 'support', title: 'Support ticket triage', nodes: [['a', 'Ticket arrives', 0, 0], ['b', 'Bug or question?', 1, 0, 'diamond'], ['c', 'Help article', 2, 0], ['d', 'Reproduce bug', 1, 1], ['e', 'Engineering queue', 2, 1]], lines: [['a', 'b'], ['b', 'c', 'question'], ['b', 'd', 'bug'], ['d', 'e']] },
  { id: 'launch', title: 'Launch plan', nodes: [['a', 'Beta feedback', 0, 0], ['b', 'Pricing page', 1, 0], ['c', 'Press kit', 1, 1], ['d', 'Launch day', 2, 0], ['e', 'Retrospective', 3, 0]], lines: [['a', 'b'], ['a', 'c'], ['b', 'd'], ['c', 'd'], ['d', 'e']] },
  { id: 'auth', title: 'Login sequence', nodes: [['a', 'Browser', 0, 0], ['b', 'Identity provider', 1, 0], ['c', 'Token service', 2, 0], ['d', 'Session store', 2, 1, 'ellipse'], ['e', 'App server', 3, 0]], lines: [['a', 'b', 'redirect'], ['b', 'c', 'code'], ['c', 'd'], ['c', 'e', 'token']] },
  { id: 'recipe', title: 'Bread recipe', nodes: [['a', 'Mix flour and water', 0, 0], ['b', 'Rest one hour', 1, 0], ['c', 'Knead', 2, 0], ['d', 'Proof overnight', 2, 1], ['e', 'Bake', 3, 1]], lines: [['a', 'b'], ['b', 'c'], ['c', 'd'], ['d', 'e']] },
  { id: 'sales', title: 'Sales funnel', nodes: [['a', 'Lead', 0, 0], ['b', 'Qualified', 1, 0], ['c', 'Demo booked', 2, 0], ['d', 'Proposal', 3, 0], ['e', 'Closed won', 3, 1], ['f', 'Nurture list', 1, 1]], lines: [['a', 'b'], ['b', 'c'], ['c', 'd'], ['d', 'e'], ['b', 'f']] },
  { id: 'release', title: 'Release train', nodes: [['a', 'Merge to main', 0, 0], ['b', 'Build image', 1, 0], ['c', 'Tests pass?', 2, 0, 'diamond'], ['d', 'Deploy to staging', 3, 0], ['e', 'Fix forward', 2, 1], ['f', 'Deploy to production', 3, 1]], lines: [['a', 'b'], ['b', 'c'], ['c', 'd', 'yes'], ['c', 'e', 'no'], ['d', 'f']] },
  { id: 'school', title: 'Science fair project', nodes: [['a', 'Question', 0, 0], ['b', 'Hypothesis', 1, 0], ['c', 'Experiment', 2, 0], ['d', 'Results', 3, 0], ['e', 'Poster', 3, 1]], lines: [['a', 'b'], ['b', 'c'], ['c', 'd'], ['d', 'e']] },
  { id: 'data', title: 'Analytics warehouse', nodes: [['a', 'App events', 0, 0], ['b', 'Billing exports', 0, 1], ['c', 'Loader', 1, 0], ['d', 'Warehouse', 2, 0, 'ellipse'], ['e', 'Weekly report', 3, 0], ['f', 'Churn model', 3, 1]], lines: [['a', 'c'], ['b', 'c'], ['c', 'd'], ['d', 'e'], ['d', 'f']] },
  { id: 'move', title: 'Office move', nodes: [['a', 'Pick new space', 0, 0], ['b', 'Sign lease', 1, 0], ['c', 'Order furniture', 2, 0], ['d', 'Network setup', 2, 1], ['e', 'Moving day', 3, 0]], lines: [['a', 'b'], ['b', 'c'], ['b', 'd'], ['c', 'e'], ['d', 'e']] },
  { id: 'retro', title: 'Retro actions', nodes: [['a', 'Went well', 0, 0], ['b', 'To improve', 1, 0], ['c', 'Shorter standups', 1, 1], ['d', 'Pair on reviews', 2, 1], ['e', 'Action owner', 3, 1, 'hexagon']], lines: [['b', 'c'], ['b', 'd'], ['c', 'e'], ['d', 'e']] },
  { id: 'onboard', title: 'Customer onboarding', nodes: [['a', 'Contract signed', 0, 0], ['b', 'Kickoff call', 1, 0], ['c', 'Data import', 2, 0], ['d', 'Training', 2, 1], ['e', 'Go live', 3, 0]], lines: [['a', 'b'], ['b', 'c'], ['b', 'd'], ['c', 'e'], ['d', 'e']] },
  { id: 'mobile', title: 'Mobile app architecture', nodes: [['a', 'Phone app', 0, 0], ['b', 'Sync service', 1, 0], ['c', 'Push notifications', 1, 1], ['d', 'Realtime relay', 2, 0], ['e', 'Document store', 3, 0, 'ellipse']], lines: [['a', 'b'], ['b', 'd'], ['d', 'e'], ['c', 'a']] },
  { id: 'grant', title: 'Grant application', nodes: [['a', 'Find funder', 0, 0], ['b', 'Letter of intent', 1, 0], ['c', 'Invited?', 2, 0, 'diamond'], ['d', 'Full proposal', 3, 0], ['e', 'Try next cycle', 2, 1]], lines: [['a', 'b'], ['b', 'c'], ['c', 'd', 'yes'], ['c', 'e', 'no']] },
])

/** What a reading must find in a diagram: its notes' words and its lines as pairs of words. */
export function expectedOf(item) {
  const words = new Map(item.nodes.map(([id, text]) => [id, text]))
  return { notes: item.nodes.map(([, text]) => text), lines: item.lines.map(([from, to]) => [words.get(from), words.get(to)]) }
}

const escapeXml = (text) => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
// A small steady wobble, the same for the same seed (a hand never draws the same box twice; a test always does).
const wobble = (seed, k, amount) => {
  let h = 2166136261
  for (const c of `${seed}:${k}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  return (((h >>> 0) % 1000) / 1000 - 0.5) * 2 * amount
}

const BOX = { w: 200, h: 76, colGap: 270, rowGap: 170, left: 50, top: 70 }

/**
 * The diagram as an SVG picture: style 'screenshot' (a diagram tool's crisp boxes on white) or
 * 'sketch' (marker on paper, a little crooked). → { svg, width, height }
 */
export function svgOf(item, style = 'screenshot') {
  const sketch = style === 'sketch'
  const cols = Math.max(...item.nodes.map((n) => n[2])) + 1
  const rows = Math.max(...item.nodes.map((n) => n[3])) + 1
  const width = BOX.left * 2 + (cols - 1) * BOX.colGap + BOX.w
  const height = BOX.top + BOX.left + (rows - 1) * BOX.rowGap + BOX.h
  const at = new Map(item.nodes.map(([id, , col, row], k) => [id, {
    x: BOX.left + col * BOX.colGap + (sketch ? wobble(item.id, k, 10) : 0),
    y: BOX.top + row * BOX.rowGap + (sketch ? wobble(item.id, k + 50, 8) : 0),
  }]))
  const ink = sketch ? '#2b2b2b' : '#334155'
  const font = sketch ? "'Marker Felt', 'Comic Sans MS', 'Chalkboard SE', cursive" : "Helvetica, Arial, sans-serif"
  const parts = []
  parts.push(`<rect width="${width}" height="${height}" fill="${sketch ? '#fbf8ef' : '#ffffff'}"/>`)
  if (sketch) for (let y = 30; y < height; y += 34) parts.push(`<line x1="0" y1="${y}" x2="${width}" y2="${y}" stroke="#d9e6f2" stroke-width="1"/>`)
  else parts.push(`<text x="${BOX.left}" y="40" font-family="${font}" font-size="20" font-weight="bold" fill="#0f172a">${escapeXml(item.title)}</text>`)
  parts.push(`<defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="${ink}"/></marker></defs>`)
  const centre = (id) => ({ x: at.get(id).x + BOX.w / 2, y: at.get(id).y + BOX.h / 2 })
  // Where a line from a box's centre toward a point leaves the box.
  const edge = (id, toward) => {
    const c = centre(id)
    const dx = toward.x - c.x
    const dy = toward.y - c.y
    const t = Math.min(Math.abs((BOX.w / 2) / (dx || 1e-9)), Math.abs((BOX.h / 2) / (dy || 1e-9)))
    return { x: c.x + dx * t, y: c.y + dy * t }
  }
  for (const [k, [from, to, label]] of item.lines.entries()) {
    const a = edge(from, centre(to))
    const b = edge(to, centre(from))
    const bend = sketch ? wobble(item.id, 100 + k, 14) : 0
    const mx = (a.x + b.x) / 2 + bend
    const my = (a.y + b.y) / 2 - bend
    parts.push(`<path d="M${a.x.toFixed(1)},${a.y.toFixed(1)} Q${mx.toFixed(1)},${my.toFixed(1)} ${b.x.toFixed(1)},${b.y.toFixed(1)}" fill="none" stroke="${ink}" stroke-width="${sketch ? 3 : 2}" marker-end="url(#arrow)"/>`)
    if (label) parts.push(`<text x="${(mx + 6).toFixed(1)}" y="${(my - 8).toFixed(1)}" font-family="${font}" font-size="16" fill="${ink}">${escapeXml(label)}</text>`)
  }
  for (const [k, [id, text, , , shape]] of item.nodes.entries()) {
    const { x, y } = at.get(id)
    const turn = sketch ? wobble(item.id, 200 + k, 2.5) : 0
    const fill = sketch ? (k % 3 === 0 ? '#fff3a3' : 'none') : '#e0f2fe'
    const stroke = `stroke="${ink}" stroke-width="${sketch ? 3 : 2}" fill="${fill}"`
    let body
    if (shape === 'diamond') body = `<polygon points="${x + BOX.w / 2},${y - 10} ${x + BOX.w + 10},${y + BOX.h / 2} ${x + BOX.w / 2},${y + BOX.h + 10} ${x - 10},${y + BOX.h / 2}" ${stroke}/>`
    else if (shape === 'ellipse') body = `<ellipse cx="${x + BOX.w / 2}" cy="${y + BOX.h / 2}" rx="${BOX.w / 2}" ry="${BOX.h / 2}" ${stroke}/>`
    else if (shape === 'hexagon') body = `<polygon points="${x + 20},${y} ${x + BOX.w - 20},${y} ${x + BOX.w},${y + BOX.h / 2} ${x + BOX.w - 20},${y + BOX.h} ${x + 20},${y + BOX.h} ${x},${y + BOX.h / 2}" ${stroke}/>`
    else body = `<rect x="${x}" y="${y}" width="${BOX.w}" height="${BOX.h}" rx="${sketch ? 4 : 10}" ${stroke}/>`
    const words = String(text).split(' ')
    // two lines at most: the words split near the middle
    const half = words.length > 2 ? Math.ceil(words.length / 2) : words.length
    const lines = [words.slice(0, half).join(' '), words.slice(half).join(' ')].filter(Boolean)
    const textEls = lines.map((line, i) => `<text x="${x + BOX.w / 2}" y="${y + BOX.h / 2 + (i - (lines.length - 1) / 2) * 22 + 6}" text-anchor="middle" font-family="${font}" font-size="${sketch ? 20 : 17}" fill="${ink}">${escapeXml(line)}</text>`).join('')
    parts.push(`<g transform="rotate(${turn.toFixed(2)} ${x + BOX.w / 2} ${y + BOX.h / 2})">${body}${textEls}</g>`)
  }
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${parts.join('')}</svg>`, width, height }
}

/**
 * A run's results scored against the bar: [{ id, style, recall: { notes, lines } }] → { notes, lines, passed, worst }
 * (the means, whether both reach RECALL_BAR, and the five weakest readings).
 */
export function scoreSet(results, bar = RECALL_BAR) {
  const mean = (key) => (results.length ? results.reduce((sum, r) => sum + (r.recall?.[key] ?? 0), 0) / results.length : 0)
  const notes = mean('notes')
  const lines = mean('lines')
  const worst = [...results].sort((a, b) => (a.recall?.notes ?? 0) + (a.recall?.lines ?? 0) - (b.recall?.notes ?? 0) - (b.recall?.lines ?? 0)).slice(0, 5)
  return { notes, lines, passed: results.length > 0 && notes >= bar.notes && lines >= bar.lines, worst }
}
