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
import { parseMermaid } from '../web/app/imports/api/common/mermaid/parse.mjs'
import { diagramPlans, NOTE_STYLE, FRAME_STYLE } from '../web/app/imports/api/common/mermaid/plan.mjs'
import { drawingFromPlans, problems } from './mermaid-geometry.mjs'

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

test('600 random flowcharts in every direction, sparse and dense, with and without labels: all clear', () => {
  let seed = 7
  const random = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648
  const failed = []
  for (let k = 0; k < 600; k += 1) {
    const dense = k % 2 === 1
    const n = 3 + Math.floor(random() * (dense ? 14 : 10))
    const m = n - 1 + Math.floor(random() * (dense ? n : 3))
    const lines = []
    for (let j = 0; j < m; j += 1) {
      const a = Math.floor(random() * n)
      const b = Math.floor(random() * n)
      if (a !== b) lines.push(`  n${a} -->${random() < 0.3 ? `|"label ${j}"|` : ''} n${b}`)
    }
    const text = `flowchart ${['TD', 'LR', 'BT', 'RL'][Math.floor(random() * 4)]}\n${lines.join('\n')}`
    if (!lines.length) continue
    const found = problems(draw(text))
    if (found.length) failed.push(`${text}\n  ${found.join('\n  ')}`)
  }
  assert.deepEqual(failed, [], failed.slice(0, 3).join('\n\n'))
})
