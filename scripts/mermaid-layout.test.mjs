// How an imported Mermaid diagram is laid out on the slate (imports/api/common/mermaid/layout.mjs
// and plan.mjs), checked on the geometry the plans draw (mermaid-geometry.mjs):
//   - no line passes through a note that is not one of its ends, nor across a frame's title;
//   - no label covers a note or a frame's title;
//   - a note outside a frame never overlaps it, and frames keep apart unless one holds the other;
//   - what the source writes first comes first in the diagram's direction;
//   - notes take Slatebox's own new-note look (the app's first note), not the engine's fallback.
import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { test } from 'node:test'
import { isDeepStrictEqual } from 'node:util'
import { parseMermaid } from '../web/app/imports/api/common/mermaid/parse.mjs'
import { layoutWays } from '../web/app/imports/api/common/mermaid/layout.mjs'
import { diagramPlans, NOTE_STYLE, FRAME_STYLE } from '../web/app/imports/api/common/mermaid/plan.mjs'
import { drawingFromPlans, problems } from './mermaid-geometry.mjs'
import { mulberry32, seeded } from './seeded.mjs'

const draw = (text, options) => {
  const drawn = diagramPlans(parseMermaid(text), options)
  return { drawn, ...drawingFromPlans(drawn.plans) }
}
const clean = (name, text) => {
  const drawing = draw(text)
  const found = problems(drawing)
  assert.deepEqual(found, [], `${name}:\n  ${found.join('\n  ')}`)
  return drawing
}

// The examples on slatebox.com/product/mermaid/, as written there.
export const SITE_EXAMPLES = {
  flowchart: `flowchart TD
  idea(["Idea"]) --> plan["Write the plan"]
  plan --> review{"Ready?"}
  review -->|"yes"| ship(["Ship it"])
  review -.->|"not yet"| plan`,
  frames: `---
title: "Team map"
---
flowchart TD
  subgraph teamA["Team A [platform]"]
    a1["API"]
    subgraph inner["Inner squad"]
      a2["Gateway"]
    end
  end
  b1["Billing"]
  a1 --> a2
  a2 -->|"calls"| b1
  b1 -->|"reports to"| inner`,
  mindmap: `mindmap
  root((Launch))
    Marketing
      Blog post
      Social
    Engineering
      Release train
      Hotfix plan
    Sales
      Demo script`,
  gantt: `gantt
  title Release plan
  dateFormat YYYY-MM-DD
  section Design
  Research   :r1, 2026-01-05, 5d
  Wireframes :w1, after r1, 3d
  section Build
  API        :api, after w1, 10d
  Front end  :fe, after w1, 8d
  section Launch
  Release    :milestone, rel, after api fe, 0d`,
}

// Shapes that tempt a layered layout into lines through notes and labels on notes.
const HARD = {
  'a line that skips a layer': `flowchart TD
  a --> b --> c --> d
  a --> d
  a -->|"shortcut"| c`,
  'a wide fan-out with labels': `flowchart TD
  hub --> |"one"| n1
  hub --> |"two"| n2
  hub --> |"three"| n3
  hub --> |"four"| n4
  hub --> |"five"| n5
  hub --> |"six"| n6`,
  'long labels left to right': `flowchart LR
  start -->|"a rather long label on this line"| middle
  middle -->|"and another long one here"| finish
  start -->|"straight to the end, skipping the middle"| finish`,
  'lines back up the page': `flowchart TD
  a --> b --> c --> d
  d -->|"again"| a
  c -->|"retry"| b`,
  'lines between nested frames': `flowchart TB
  subgraph outer["Outer frame with a long title"]
    x1["First"]
    subgraph mid["Middle"]
      x2["Second"]
      subgraph deep["Deep"]
        x3["Third"]
      end
    end
  end
  y1["Outside one"]
  y2["Outside two"]
  x1 --> x3
  x3 -->|"out"| y1
  y1 --> y2
  y2 -->|"back in"| x2
  y2 --> mid`,
  'frames side by side, left to right': `flowchart LR
  subgraph one["One"]
    a1 --> a2
  end
  subgraph two["Two"]
    b1 --> b2
  end
  subgraph three["Three"]
    c1
  end
  a2 -->|"hand over"| b1
  a1 --> c1
  b2 --> c1`,
  'bottom to top': `flowchart BT
  a --> b & c
  b --> d
  c --> d
  a -->|"skip"| d`,
  'right to left': `flowchart RL
  a -->|"one"| b -->|"two"| c
  a -->|"over"| c`,
  'request and response between the same two notes': `flowchart LR
  client["Client"] -->|"request"| server["Server"]
  server -->|"response"| client
  server -->|"query"| db[("Database")]
  db -->|"rows"| server`,
  'three notes, two labels side by side': `flowchart LR
  n2 -->|"label 0"| n3
  n0 -->|"label 1"| n3
  n2 --> n0`,
  'a line back that curves past a note\'s corner': `flowchart BT
  n4 -->|"label 0"| n2
  n5 --> n7
  n7 -->|"label 2"| n2
  n2 --> n7
  n6 --> n7
  n0 -->|"label 5"| n2
  n1 --> n3
  n4 -->|"label 7"| n1
  n2 --> n4
  n8 -->|"label 9"| n7`,
  'a crossing in the middle': `flowchart TD
  a --> c & d
  b --> c & d
  c --> e
  d --> e
  a --> e`,
}

for (const [name, text] of Object.entries(SITE_EXAMPLES)) {
  test(`the site's ${name} example: no line through a note, no label on a note, no frame overlapped`, () => {
    clean(name, text)
  })
}
for (const [name, text] of Object.entries(HARD)) {
  test(`${name}: no line through a note, no label on a note, no frame overlapped`, () => {
    clean(name, text)
  })
}

const dir = new URL('./fixtures/mermaid/read/', import.meta.url)
for (const name of (await readdir(dir)).filter((file) => file.endsWith('.mmd')).sort()) {
  test(`fixture ${name}: no line through a note, no label on a note, no frame overlapped`, async () => {
    clean(name, await readFile(new URL(name, dir), 'utf8'))
  })
}

test('what the source writes first comes first: a frame written before a note sits before it', () => {
  const { boxes } = clean('frames', SITE_EXAMPLES.frames)
  const team = boxes.get('teamA')
  const billing = boxes.get('b1')
  assert.ok(billing.y >= team.y + team.height, `Billing (y ${billing.y}) should sit below Team A (bottom ${team.y + team.height}), outside it`)
  // And the other way round when the source says so.
  const flipped = SITE_EXAMPLES.frames.replace('  b1["Billing"]\n', '').replace('flowchart TD\n', 'flowchart TD\n  b1["Billing"]\n')
  const again = clean('frames, Billing first', flipped).boxes
  assert.ok(again.get('b1').y + again.get('b1').height <= again.get('teamA').y, 'Billing written first should sit above Team A')
})

test('notes take the app\'s new-note look; frames keep theirs; a Mermaid style still wins', () => {
  const { boxes } = clean('styles', `flowchart LR
  subgraph f["Frame"]
    a["Plain"]
  end
  b["Styled"]
  a --> b
  style b fill:#ffcc00,stroke:#333333,color:#111111`)
  assert.equal(boxes.get('a').style.backgroundColor, NOTE_STYLE.backgroundColor)
  assert.notEqual(NOTE_STYLE.backgroundColor, '#7aa2c8', 'the engine fallback is not the new-note look')
  assert.equal(boxes.get('b').style.backgroundColor, '#ffcc00')
  assert.equal(boxes.get('f').style.backgroundColor, FRAME_STYLE.backgroundColor)
  // Drawn into a slate that has notes, the import takes after the slate's last note, as a new note does.
  const into = draw('flowchart LR\n  a --> b', { noteStyle: { backgroundColor: '#e2f0d9', borderColor: '#38761d' } })
  assert.equal(into.boxes.get('a').style.backgroundColor, '#e2f0d9')
  assert.equal(into.boxes.get('a').style.borderColor, '#38761d')
})

// Two lines between the same ends running opposite ways (or into the frame holding the other's end) would be
// drawn one over the other: the one running back curves round a side, both ends pinned to that side.
const routes = (drawing) => drawing.lines.filter((l) => l.fromEnd || l.toEnd).map((l) => `${l.from}->${l.to} ${l.fromEnd}/${l.toEnd}`)
test('a line back over another runs round a side: the site flowchart\'s "not yet", the subgraphs\' "reports to"', () => {
  assert.deepEqual(routes(clean('flowchart', SITE_EXAMPLES.flowchart)), ['review->plan right/right'])
  assert.deepEqual(routes(clean('frames', SITE_EXAMPLES.frames)), ['b1->inner right/right'])
  // A mind map's lines are its own branches: each runs from the side facing the child to the child's facing side.
  assert.deepEqual(routes(clean('mindmap', SITE_EXAMPLES.mindmap)), [
    'root->idea2 right/left', 'idea2->idea3 right/left', 'idea2->idea4 right/left',
    'root->idea5 left/right', 'idea5->idea6 left/right', 'idea5->idea7 left/right',
    'root->idea8 left/right', 'idea8->idea9 left/right',
  ])
  assert.deepEqual(routes(clean('gantt', SITE_EXAMPLES.gantt)), [])
})

test('across the page the line back runs below; a note in the way sends it round the other side; a lone line stays straight', () => {
  assert.deepEqual(routes(clean('lr pair', 'flowchart LR\n  a --> b\n  b --> a')), ['b->a bottom/bottom'])
  assert.deepEqual(routes(clean('td pair', 'flowchart TD\n  a --> b\n  b -->|again| a')), ['b->a right/right'])
  assert.deepEqual(routes(clean('one way', 'flowchart TD\n  a --> b\n  b --> c')), [])
  const blocked = clean('blocked', 'flowchart TD\n  a --> b\n  b --> a\n  a --> c\n  c --> d\n  b --> d')
  for (const l of blocked.lines.filter((x) => x.fromEnd)) assert.equal(l.fromEnd, l.toEnd)
  const { drawn } = draw('flowchart TD\n  a --> b\n  b --> a')
  const box = drawn.bounds
  assert.ok(box.width > 120, 'the bounds take in the curve beside the notes')
})

// The mind map an agent draws for "a Q1 launch plan": a root, five branches, three or four leaves each.
const LAUNCH_MAP = `mindmap
  root((Q1 Launch Plan))
    Goals
      Hit 500 sign-ups
      Ship v2 onboarding
      Cut churn to 3%
    Audience
      Small product teams
      Agency leads
      Indie makers
    Channels
      Product Hunt
      Newsletter
      LinkedIn posts
      Partner webinars
    Milestones
      Beta in January
      Launch week Feb 10
      Retro in March
    Risks
      Slipping dates
      Thin budget
      Support load`

test('a mind map is drawn on both sides of its root, balanced, clockwise, wider than tall and compact', () => {
  const { boxes, lines } = clean('launch map', LAUNCH_MAP)
  const byText = new Map([...boxes.values()].map((b) => [b.text, b]))
  const mid = (b) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 })
  const root = mid(byText.get('Q1 Launch Plan'))
  const branches = ['Goals', 'Audience', 'Channels', 'Milestones', 'Risks'].map((t) => byText.get(t))
  const right = branches.filter((b) => mid(b).x > root.x)
  const left = branches.filter((b) => mid(b).x < root.x)
  assert.deepEqual(right.map((b) => b.text), ['Goals', 'Audience', 'Channels'])
  assert.deepEqual(left.map((b) => b.text), ['Milestones', 'Risks'])
  // Clockwise: the right side top down, the left side bottom up.
  assert.ok(right.every((b, i) => i === 0 || mid(b).y > mid(right[i - 1]).y))
  assert.ok(left.every((b, i) => i === 0 || mid(b).y < mid(left[i - 1]).y))
  // Each leaf on its branch's side, further out, and the root in the middle of both sides.
  for (const line of lines) {
    const from = mid(boxes.get(line.from))
    const to = mid(boxes.get(line.to))
    assert.equal(Math.sign(to.x - from.x), Math.sign(to.x - root.x) || 1, `${line.from} -> ${line.to}`)
  }
  const all = [...boxes.values()]
  const x1 = Math.min(...all.map((b) => b.x)), x2 = Math.max(...all.map((b) => b.x + b.width))
  const y1 = Math.min(...all.map((b) => b.y)), y2 = Math.max(...all.map((b) => b.y + b.height))
  assert.ok(x2 - x1 > (y2 - y1) * 1.3, `wider than tall: ${x2 - x1} x ${y2 - y1}`)
  // Compact: the old one-sided drawing was about 2,100 x 2,070 for this map; this one is about 1,410 x 980.
  assert.ok(x2 - x1 < 1600 && y2 - y1 < 1100, `compact: ${x2 - x1} x ${y2 - y1}`)
  assert.ok(Math.abs((root.y - y1) - (y2 - root.y)) < 80, 'the root sits in the middle')
})

test('a mind map with one branch keeps it on the right; a large and deep one stays clear', () => {
  const one = clean('one branch', 'mindmap\n  root((Plan))\n    Only\n      a\n      b')
  const boxes = [...one.boxes.values()]
  const root = boxes.find((b) => b.text === 'Plan')
  assert.ok(boxes.every((b) => b === root || b.x > root.x + root.width))
  const big = ['mindmap', '  root((Company))']
  for (let i = 1; i <= 9; i += 1) {
    big.push(`    Branch ${i} with a longer name`)
    for (let j = 1; j <= 1 + (i % 4); j += 1) {
      big.push(`      Leaf ${i}.${j}`)
      if (j % 2) for (let k = 1; k <= 3; k += 1) big.push(`        Twig ${i}.${j}.${k} of the plan`)
    }
  }
  const drawn = clean('big map', big.join('\n'))
  assert.ok(drawn.lines.every((l) => (l.fromEnd === 'right' && l.toEnd === 'left') || (l.fromEnd === 'left' && l.toEnd === 'right')))
})

test('frame titles sit top left, so lines into a frame pass beside them', () => {
  assert.equal(FRAME_STYLE.textXAlign, 'left')
  assert.equal(FRAME_STYLE.textYAlign, 'top')
})

test('a small diagram stays small when its labels meet', () => {
  const boxes = [...clean('two labels', HARD['three notes, two labels side by side']).boxes.values()]
  const wide = Math.max(...boxes.map((b) => b.x + b.width)) - Math.min(...boxes.map((b) => b.x))
  assert.ok(wide < 1000, `${wide} wide`)
})

test('two lines running opposite ways between two notes: one goes round when there is a free way for either', () => {
  const drawn = clean('there and back', `flowchart RL
  n2 --> n3
  n2 -->|"label 1"| n1
  n1 --> n2
  n0 --> n4`)
  const pair = drawn.lines.filter((l) => drawn.lines.some((o) => o.from === l.to && o.to === l.from))
  assert.equal(pair.length, 2)
  assert.equal(pair.filter((l) => l.fromEnd).length, 1)
})

test('the one that goes round takes the side where it crosses no other line', () => {
  const drawn = clean('a free side', `flowchart RL
  n3 --> n4
  n3 -->|"label 1"| n5
  n4 -->|"label 3"| n0
  n2 -->|"label 4"| n4
  n4 --> n3`)
  assert.deepEqual(drawn.lines.filter((l) => l.fromEnd).map((l) => l.fromEnd), ['right'])
})

test('a clearer drawing is taken only when no kind of fault grows, and it is not much larger', () => {
  const size = ({ drawn }) => `${drawn.bounds.width} x ${drawn.bounds.height}`
  // Another way has one line through a frame for the one across a title: not better.
  const titled = draw(`flowchart LR
  subgraph f0["Phase 0"]
    n0
    n1
  end
  subgraph f1["Phase 1"]
    n2
    n3
  end
  subgraph f2["Phase 2"]
    n4
    n5
    n6
  end
  n2 -->|"yes"| n5
  n1 --> n5
  n1 --> n4
  n7 --> n0
  n0 --> n2
  n0 --> n4
  n5 -->|"yes"| n0
  n6 --> n2`)
  assert.deepEqual(problems(titled), ['the line "n1" to "n5" crosses the title of "Phase 2"'])
  // Two lines are drawn apart, in a drawing of nearly the same size.
  assert.equal(size(clean('not much larger', `flowchart LR
  n4 --> n0
  n2 -->|"label 1"| n6
  n0 --> n4
  n6 --> n0
  n4 --> n1`)), '630 x 356')
  // Labels that meet go to a place that is free, before the notes are moved.
  assert.equal(size(clean('a free place for a label', `flowchart RL
  n0 -->|"label 0"| n4
  n0 -->|"label 1"| n1
  n5 -->|"asks for a review"| n2
  n5 -->|"yes"| n1
  n1 -->|"label 4"| n0
  n0 -->|"no"| n2`)), '590 x 404')
})

test('a frame is judged as it is drawn, at most 5,000 wide: nothing it holds sticks out of it', () => {
  clean('a wide frame', `flowchart TD
  subgraph F0["Phase 0"]
    k0
    k1
    subgraph F1["Phase 1"]
      k2
      k3
      k4
    end
  end
  k4 --> k1
  k5 --> k1
  k8 -->|"yes"| k3
  k7 -->|"yes"| k2
  k5 --> k4
  k8 --> k1
  k6 -->|"yes"| k1
  k1 --> k0`)
  // Here a way with fewer lines through frames has one frame out of the other: not taken.
  const nested = draw(`flowchart TD
  subgraph f0["Phase 0"]
    n0
    subgraph f1["Phase 1"]
      n1
    end
    subgraph f2["Phase 2"]
      n2
      n3
      n4
    end
    subgraph f3["Phase 3"]
      n5
    end
  end
  n7 --> n6
  n1 -->|"yes"| n10
  n12 --> n4
  n13 --> n3
  n13 --> n2
  n2 -->|"yes"| n6
  n0 --> n8
  n7 --> n5
  n9 --> n13
  n8 --> n7
  n1 -->|"yes"| n2
  n9 --> n6
  n7 -->|"yes"| n3
  n5 --> n13
  n0 -->|"yes"| n2`)
  assert.deepEqual(problems(nested).filter((problem) => problem.endsWith('overlap')), [])
})

test('the one that goes round keeps off other labels and off its own two notes', () => {
  assert.deepEqual(routes(clean('off a label', `flowchart RL
  n1 --> n3
  n2 -->|"label 1"| n3
  n3 -->|"label 2"| n1
  n1 --> n0`)), ['n1->n3 top/top'])
  assert.deepEqual(routes(clean('off its own notes', `flowchart BT
  n4 --> n0
  n3 --> n1
  n1 --> n4
  n4 --> n1`)), ['n1->n4 right/right'])
})

test('other ways to lay a diagram out end once the work for them is spent', () => {
  // 30 notes and 88 lines, a little under what the server lays out in its own process (server/apart/diagrams.mjs).
  const random = mulberry32(4)
  const nodes = Array.from({ length: 30 }, (_, i) => ({ id: `n${i}`, width: 150, height: 76, order: i }))
  const edges = Array.from({ length: 88 }, () => ({ from: `n${Math.floor(random() * 30)}`, to: `n${Math.floor(random() * 30)}`, label: 'yes' })).filter((e) => e.from !== e.to)
  const budget = { work: 0 }
  const ways = [...layoutWays({ nodes, edges }, budget)]
  assert.equal(ways.length, 2, 'the usual way, whose last round is its clearest, and the one the work ends in')
  // (what the last round had begun is finished)
  assert.ok(budget.work > 80_000 && budget.work < 80_000 + 3 * edges.length * nodes.length, `${budget.work} checks`)
})

test('what a line going round a side costs is counted: the notes it is held against, and the lines', () => {
  const budget = { work: 0 }
const text = ['flowchart BT', 'n4 --> n0', 'n3 --> n1', 'n1 --> n4', 'n4 --> n1', ...Array.from({ length: 295 }, (_, i) => `n${i + 5}`)].join('\n')
  diagramPlans(parseMermaid(text), { budget })
  assert.ok(budget.work > 50_000, `${budget.work} checks`)
  // 16 notes, each joined to every other, both ways
  const all = { work: 0 }
  const names = Array.from({ length: 16 }, (_, i) => `n${i}`)
  diagramPlans(parseMermaid(['flowchart TD', ...names.flatMap((a) => names.filter((b) => b !== a).map((b) => `${a} --> ${b}`))].join('\n')), { budget: all })
  assert.ok(all.clearing > 1_000_000, `${all.clearing} checks`)
})

// Notes joined at random, `two` of the lines with one back between the same two.
const large = (notes, lines, two, label = 0) => {
  const random = mulberry32(notes + lines)
  const any = () => Math.floor(random() * notes)
  const text = ['flowchart TD']
  while (text.length <= lines) {
    const [a, b] = [any(), any()]
    if (a === b) continue
    text.push(`  k${a} -->${random() < label ? '|"yes"|' : ''} k${b}`)
    if (random() < two && text.length <= lines) text.push(`  k${b} --> k${a}`)
  }
  return text.join('\n')
}

test('a very large diagram: looking for a clearer drawing ends early', () => {
  // Each cost 50 to 260 million checks, 8 to 50 seconds, while nothing ended it.
  for (const [notes, lines, two] of [[100, 4900, 0.5], [900, 3000, 1], [900, 5000, 1]]) {
    const budget = { work: 0 }
    const { lines: drawn } = diagramPlans(parseMermaid(large(notes, lines, two)), { budget })
    assert.ok(drawn > notes, `${drawn} lines drawn`)
    assert.ok(budget.clearing <= 5_000_000, `${notes} notes, ${lines} lines: ${budget.clearing} checks`)
  }
})

test('wherever that work runs out, the drawing is the usual one, whole, or the clearest one', () => {
  let clearer = 0
  for (let lines = 16; clearer < 4; lines += 1) {
    const text = large(10, lines, 0.5, 0.5)
    const budget = { work: 0 }
    const at = (most) => diagramPlans(parseMermaid(text), { budget: { work: 0, most } }).plans
    const clearest = diagramPlans(parseMermaid(text), { budget }).plans
    const usual = at(0)
    if (isDeepStrictEqual(usual, clearest)) continue
    clearer += 1
    for (let part = 0; part < 1; part += 0.02) assert.deepEqual(at(budget.clearing * part), usual, `${Math.round(part * 100)}% of the work`)
    assert.deepEqual(at(budget.clearing), clearest)
  }
})

// How many of the 1,500 below still have a line through a note or a title, or a label over something. It only goes down.
const FRAMES_LEFT = 49
test('1,500 random flowcharts with frames: no more of them unclear than before', () => {
  const random = mulberry32(99)
  const int = (a, b) => a + Math.floor(random() * (b - a + 1))
  let unclear = 0
  for (let k = 0; k < 1500; k += 1) {
    const n = int(5, 14)
    const lines = []
    const left = Array.from({ length: n }, (_, j) => `    n${j}`)
    for (let f = 0; f < 3 && left.length > 2; f += 1) lines.push(`  subgraph f${f}["Frame number ${f}"]`, ...left.splice(0, int(1, 3)), '  end')
    for (let j = n - 1 + int(0, 3); j > 0; j -= 1) {
      const [a, b] = [int(0, n - 1), int(0, n - 1)]
      if (a !== b) lines.push(`  n${a} -->${random() < 0.3 ? `|"${['yes', 'no', 'asks for a review', `label ${j}`][int(0, 3)]}"|` : ''} n${b}`)
    }
    if (problems(draw(`flowchart ${['TD', 'LR', 'BT', 'RL'][int(0, 3)]}\n${lines.join('\n')}`)).length) unclear += 1
  }
  assert.ok(unclear <= FRAMES_LEFT, `${unclear} unclear`)
})

// 600 charts drawn from one seed, sparse and dense in turn.
const flowcharts = (random) => Array.from({ length: 600 }, (_, k) => {
  const dense = k % 2 === 1
  const n = 3 + Math.floor(random() * (dense ? 14 : 10))
  const m = n - 1 + Math.floor(random() * (dense ? n : 3))
  const lines = []
  for (let j = 0; j < m; j += 1) {
    const a = Math.floor(random() * n)
    const b = Math.floor(random() * n)
    if (a !== b) lines.push(`  n${a} -->${random() < 0.3 ? `|"label ${j}"|` : ''} n${b}`)
  }
  const head = `flowchart ${['TD', 'LR', 'BT', 'RL'][Math.floor(random() * 4)]}`
  return lines.length ? `${head}\n${lines.join('\n')}` : null
})

test('600 random flowcharts in every direction, sparse and dense, with and without labels: the 600 of this seed are clear', seeded(7, (random) => {
  const failed = []
  for (const text of flowcharts(random).filter(Boolean)) {
    const found = problems(draw(text))
    if (found.length) failed.push(`${text}\n  ${found.join('\n  ')}`)
  }
  assert.deepEqual(failed, [], failed.slice(0, 3).join('\n\n'))
}))

// Not every chart is clear: of the 120,000 from seeds 1000 to 1199 these still have one or two faults, none more than
// before other ways were tried (seed, place in it, faults). The list only gets shorter.
const NOT_CLEAR = [
  [1020, 303, 1], [1026, 299, 2], [1050, 545, 1], [1056, 345, 1], [1060, 393, 1], [1065, 403, 1],
  [1069, 101, 1], [1083, 295, 1], [1083, 397, 1], [1090, 431, 1], [1104, 221, 1], [1121, 27, 1],
  [1124, 239, 1], [1131, 135, 1], [1150, 183, 1], [1179, 343, 1], [1183, 35, 1], [1193, 297, 1],
  [1194, 117, 1],
]
test('the few of 120,000 random flowcharts that still have a fault', () => {
  const now = NOT_CLEAR.map(([seed, k]) => [seed, k, problems(draw(flowcharts(mulberry32(seed))[k])).length])
  assert.deepEqual(now, NOT_CLEAR)
})

// ─── A frame is as large as the engine's largest note, 5,000 by 5,000 ───
const framesHold = (drawing) => {
  for (const frame of [...drawing.boxes.values()].filter((box) => box.frame)) assert.ok(frame.width <= 5000 && frame.height <= 5000, `a frame of ${frame.width} by ${frame.height}`)
  assert.deepEqual(problems(drawing).filter((words) => /^"[^]*" overlap$/.test(words)), [])
}

// Twelve parts of one package and ten lines, from a real architecture page: once the lines between them were given room the
// frame no longer fitted, and its parts went into one row of 4,855 by 214 with 28 lines through them.
test('a frame keeps its layers while its lines are given room: twelve parts are clear, not one long row', () => {
  const parts = ['["+5 more folders"]', '["Shared core data<br>Shared agent and agent collections"]', '["Presentation view layers<br>Presentation art composition and export"]', '("Library slates<br>Canvas slate templates for meetings")', '["Vendor icons<br>Vendor icons legends and services"]', '[/"Architecture<br>Architecture element styling and evidence"/]', '("Rooms<br>Room activity layout and limits")', '("Diagram export<br>Export diagrams to drawing formats")', '("Markdown<br>Board and outline markdown rendering")', '["Billing<br>Payment routes and top-ups"]', '["Security<br>Security model sources and views"]', '("Library decks<br>Library deck templates and kits")']
  const lines = [[1, 'uses', 0], [1, 'uses', 4], [1, 'calls', 5], [2, 'reads and writes', 1], [2, 'uses', 6], [3, 'calls', 5], [6, 'reads and writes', 1], [8, 'reads and writes', 1], [10, 'calls', 5], [11, 'calls', 5]]
  const drawing = clean('the shared core', `flowchart LR\n  subgraph core["Shared core API"]\n${parts.map((shape, k) => `    p${k}${shape}`).join('\n')}\n  end\n${lines.map(([a, label, b]) => `  p${a} -->|"${label}"| p${b}`).join('\n')}`)
  framesHold(drawing)
  assert.ok(drawing.drawn.bounds.width < 4000, `${drawing.drawn.bounds.width} wide`)
})

// Small charts with frames in frames, long titles, other writings, lines to frames and lines both ways.
function framed(random) {
  const int = (a, b) => a + Math.floor(random() * (b - a + 1))
  const pick = (list) => list[int(0, list.length - 1)]
  const ids = Array.from({ length: int(3, 16) }, (_, k) => `n${k}`)
  const out = [`flowchart ${pick(['TD', 'LR', 'RL', 'BT'])}`, ...ids.map((id) => `  ${id}["${pick(['Pay', 'Order received', 'Check the address with the customer', '在庫を確認する', 'Freigabe durch die Teamleitung'])} ${id}"]`)]
  const left = [...ids]
  const frames = []
  const frame = (deep) => {
    frames.push(`f${frames.length}`)
    out.push(`  subgraph ${frames.at(-1)}["${pick(['Phase', 'What happens before the order is sent to the customer', '倉庫', 'Team'])} ${frames.length}"]`)
    if (!int(0, 2)) out.push(`  direction ${pick(['TD', 'LR', 'RL', 'BT'])}`)
    out.push(...left.splice(0, int(1, 6)).map((id) => `  ${id}`))
    if (deep < 3 && left.length && !int(0, 2)) frame(deep + 1)
    out.push('  end')
  }
  for (let k = int(1, 4); k > 0 && left.length; k -= 1) frame(1)
  const labels = pick([0, 0.4, 1])
  for (let k = int(ids.length - 1, ids.length * 2); k > 0; k -= 1) {
    const among = int(0, 7) ? ids : [...ids, ...frames]
    const [a, b] = [pick(among), pick(among)]
    if (a === b) continue
    out.push(`  ${a} -->${random() < labels ? `|"${pick(['yes', 'approved by the board of directors', '返品'])}"|` : ''} ${b}`)
    if (!int(0, 4)) out.push(`  ${b} --> ${a}`)
  }
  return out.join('\n')
}
test('a chart of three to sixteen notes is always drawn: 600 with frames in frames, none refused, every frame holds its notes', seeded(5, (random) => {
  const refused = []
  for (let k = 0; k < 600; k += 1) {
    const text = framed(random)
    try { framesHold(draw(text)) } catch (error) { refused.push(`${error.message}\n${text}`) }
  }
  assert.deepEqual(refused.map((words) => words.split('\n')[0]), [], refused[0])
}))

// (one frame of this drawing is as wide as a frame can be: laid out with whole frames it had lines through notes)
test('a drawing that is clear stays, also with a frame at its limit', () => {
  clean('eleven steps in four frames', `flowchart TD
  subgraph f0["Review and approve the request before it goes out"]
    n0["Phase two"]
    n1["Review and approve the request before it goes out"]
    n2["Phase two"]
  end
  subgraph f1["Phase two"]
    n3["Billing"]
    n4("n4")
  end
  subgraph f2["Review and approve the request before it goes out"]
    direction RL
    n5["n5"]
    subgraph f3["Phase two"]
      direction TB
      n6["n6"]
      n7["n7"]
    end
  end
  n8("n8")
  n9["n9"]
  n10["Billing"]
  n4 -->|"asks for a review"| n4
  n10 -->|"asks for a review"| n9
  n9 --> n10
  n0 -->|"asks for a review"| n3
  n3 -->|"yes"| n0
  n10 -->|"asks for a review"| n3
  n5 -->|"no"| n6
  n6 -->|"sends back with notes"| n5
  n10 --> n3
  n1 -->|"sends back with notes"| n4
  n4 -->|"yes"| n1
  n6 -->|"sends back with notes"| n10
  n0 -->|"asks for a review"| n8
  n3 -->|"sends back with notes"| n5
  n5 -->|"no"| n3
  n7 -->|"sends back with notes"| n3
  n10 -->|"asks for a review"| n3
  n4 -->|"no"| n0
  n0 -->|"no"| n3
  n2 -->|"yes"| n4
  n4 -->|"asks for a review"| n2
  n0 --> n9
  n7 -->|"no"| n0
  n0 -->|"sends back with notes"| n6
  n1 --> n2`)
})

test('a frame leaves room for the frames around it: sixty notes with no lines, three frames deep', () => {
  for (const direction of ['TD', 'LR']) {
    const notes = Array.from({ length: 60 }, (_, k) => `  n${k}["Check the address ${k}"]`).join('\n')
    const drawing = draw(`flowchart ${direction}\nsubgraph a["Company"]\nsubgraph b["Department"]\nsubgraph c["Team"]\n${notes}\nend\nend\nend`)
    framesHold(drawing)
    assert.equal(drawing.boxes.size, 63)
  }
})

test('a subgraph that really holds too much is refused by its name, with what to do', () => {
  const notes = Array.from({ length: 900 }, (_, k) => `  n${k}["Check the address with the customer ${k}"]`).join('\n')
  assert.throws(() => draw(`flowchart TD\nsubgraph a["All orders"]\n${notes}\nend`), /The subgraph "All orders" holds more than fits in one frame \(5,000 by 5,000 on the slate\)\. Split it into smaller subgraphs\./)
})
