import signInOutage from './sign-in-outage.mjs'
import interviews from './interview-notes-slate.mjs'
import callStatus from './call-status-slate.mjs'
import { cardOptions } from './note-look.mjs'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { diagramPlans } from './mermaid/plan.mjs'

const maxBriefLength = 1200
const invalidText = /[<>\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u
const playableRequest = /^(?:create|build|make|draw) (?:me )?an? (?:interactive|playable) (?:map|flow|slate)\b/i
const sources = new Map([
  ['sign-in-outage', signInOutage],
  ['call-status', callStatus],
  ['interview-notes', interviews],
])

export const nativeDiagramSources = Object.freeze([...sources.keys()])

function normalizeBrief(input) {
  const brief = typeof input === 'string' ? input.trim() : ''
  if (!brief || brief.length > maxBriefLength || invalidText.test(brief.replaceAll('->', '→'))) {
    throw new Error('Use a question or a few lines of steps, up to 1,200 characters.')
  }
  return brief
}

export function readCreationBrief(hash) {
  const params = new URLSearchParams(hash.replace(/^#/, ''))
  const brief = normalizeBrief(params.get('brief'))
  for (const key of params.keys()) {
    if (!['brief', 'source', 'play'].includes(key) || params.getAll(key).length !== 1) {
      throw new Error('This slate link has unknown or duplicate options.')
    }
  }
  const source = params.get('source')
  if (source !== null && source !== 'pilot-budget' && !sources.has(source)) throw new Error('Unknown source for this slate.')
  const play = params.get('play')
  if (play !== null && (play !== '1' || source)) throw new Error('Invalid interactive slate link.')
  return { brief, source, play: play === '1' || (!source && playableRequest.test(brief)) }
}

// An arrow between two steps, optionally carrying the words on its line: "A -> B", "A → B",
// "A ->|yes| B", "A -->|no| B" or Mermaid's "A -- yes --> B"; or ", then" between two steps.
const STEP_SPLIT = /\s+--\s*([^|→>-][^|→>]*?)\s*-->\s*|\s*(?:-{1,2}>|→)\s*(?:\|([^|]*)\|\s*)?|,?\s+(?:then|followed by)\s+/i
// A step written as just "yes" or "no" between two steps is the words on that line ("Paid? -> No -> Retry").
const BRANCH_WORD = /^(?:yes|no)$/i

// A row of steps and the words on each line between them: {steps, labels}, labels[k] joining step k to k + 1.
function stepsOf(line) {
  const from = /^(?:draw|map|diagram|show|build|create)\s+(?:(?:a|the)\s+)?(?:flow(?:chart)?|diagram|path)\s+from\s+/i
  let terms
  let labels
  if (from.test(line)) {
    terms = line.replace(from, '').split(/\s*(?:→|->)\s*|\s+to\s+/i)
    labels = terms.slice(1).map(() => '')
  } else {
    const parts = line.split(STEP_SPLIT)
    terms = []
    labels = []
    for (let k = 0; k < parts.length; k += 3) {
      terms.push(parts[k] ?? '')
      if (k + 3 < parts.length) labels.push((parts[k + 1] ?? parts[k + 2] ?? '').trim())
    }
  }
  if (terms.some(term => !term?.trim())) throw new Error('Give each connected step a name.')
  terms = terms.map(term => term.trim())
  // "Paid? -> yes -> Ship": the yes is the line's words, not a step.
  for (let k = terms.length - 2; k >= 1; k -= 1) {
    if (BRANCH_WORD.test(terms[k]) && !labels[k - 1] && !labels[k]) {
      labels.splice(k - 1, 2, terms[k])
      terms.splice(k, 1)
    }
  }
  return { steps: terms, labels }
}

const splitSteps = line => stepsOf(line).steps

// The words that ask for the drawing are not its first step: "Draw a flowchart: sign up → verify email" draws
// sign up → verify email (the welcome slate's chip; it read "Drew Draw a flowchart: sign up → …").
const ASK_LEAD = /^(?:please\s+)?(?:(?:draw|make|create|build|sketch|map|show)\s+(?:me\s+)?(?:(?:a|an|the|this|our)\s+)?(?:simple\s+)?(?:flow\s*chart|flow|process(?:\s+flow)?|diagram)|flow\s*chart)(?:\s+(?:of|for|from)\s+this)?\s*:\s*/i
// A row's list mark goes: "- A -> B", "* A -> B", "1. A -> B", "2) A -> B".
const briefRows = brief => (brief.replace(ASK_LEAD, '').trim() || brief).split(/\r?\n/).map(line => line.trim().replace(/^(?:[-*]|\d{1,2}[.)])\s+/, '')).filter(Boolean)

// Each row of a brief is a path of named steps, in the order its author wrote them.
export function nativeBriefPaths(input) {
  return briefRows(normalizeBrief(input)).map(splitSteps)
}

const MAX_STEPS = 24
// A step that asks a question is a decision: a diamond, its two lines labelled yes and no.
const DECISION = /\?\s*$/
const YES_NO = { yes: 'No', no: 'Yes' }

// A brief's opening words naming the drawing, not a step: a row of its own, "Signup flow:" or
// "Name: Signup flow"; a bare "Signup flow" above rows that are all paths (not beside a source,
// whose pasted rows are notes); or before the first path, "Signup flow: Visit site -> Sign up"
// ("Step 1: Visit site -> Sign up" keeps its words).
const TITLE_ROW = /^([^→|]{1,118}[^\s:→|]):$/
const NAME_ROW = /^(?:name|title)\s*:\s*([^→|]{1,120})$/i
const INLINE_TITLE = /^([^:→|>]{1,80}[^\s:→|>]):\s+(\S.*)$/
const NUMBERED = /^(?:step|stage|phase|part)\s*\d/i
const ARROW = /->|→/
function splitTitle(rows, { bare = true } = {}) {
  const [first, ...rest] = rows
  if (!first) return { title: null, rows }
  if (!ARROW.test(first)) {
    if (!rest.length) return { title: null, rows }
    const title = NAME_ROW.exec(first)?.[1] ?? TITLE_ROW.exec(first)?.[1]
      ?? (bare && !DECISION.test(first) && first.length <= 120 && rest.every(row => ARROW.test(row)) ? first.replace(/[.:]$/, '') : null)
    return title?.trim() ? { title: title.trim(), rows: rest } : { title: null, rows }
  }
  const inline = INLINE_TITLE.exec(first)
  if (inline && !NUMBERED.test(inline[1]) && ARROW.test(inline[2])) return { title: inline[1].trim(), rows: [inline[2], ...rest] }
  return { title: null, rows }
}

/**
 * The steps of a brief as a graph: distinct steps by their words (first written first), and one
 * line per pair of steps in the order written, carrying the words given on it. A decision's two
 * unlabelled lines read yes then no; one labelled yes or no gives the other the opposite.
 */
export function nativeBriefGraph(input) {
  const { title, rows: paths } = splitTitle(briefRows(normalizeBrief(input)))
  const named = text => text.replace(/\s+/g, ' ').trim().toLowerCase()
  const steps = new Map()
  const lines = new Map()
  paths.forEach(row => {
    const { steps: path, labels } = stepsOf(row)
    let previous
    path.forEach((text, k) => {
      const key = named(text)
      if (!steps.has(key)) {
        if (steps.size >= MAX_STEPS) throw new Error('Use up to 24 distinct steps per brief.')
        steps.set(key, { id: `step-${steps.size + 1}`, text, decision: DECISION.test(text) })
      }
      const step = steps.get(key)
      if (previous && previous !== step) {
        const pair = `${previous.id}\u0000${step.id}`
        // A yes or a no reads as the decision's own words do: Yes, No.
        const said = (labels[k - 1] || '').slice(0, 60)
        const label = BRANCH_WORD.test(said) ? said[0].toUpperCase() + said.slice(1).toLowerCase() : said
        const line = lines.get(pair)
        if (!line) lines.set(pair, { from: previous.id, to: step.id, label })
        else if (!line.label && label) line.label = label
      }
      previous = step
    })
  })
  const edges = [...lines.values()]
  steps.forEach(step => {
    const out = edges.filter(edge => edge.from === step.id)
    if (!step.decision || out.length !== 2) return
    const said = out.map(edge => edge.label.toLowerCase())
    if (!said[0] && !said[1]) [out[0].label, out[1].label] = ['Yes', 'No']
    else if (!said[0] && YES_NO[said[1]]) out[0].label = YES_NO[said[1]]
    else if (!said[1] && YES_NO[said[0]]) out[1].label = YES_NO[said[0]]
  })
  return { title, steps: [...steps.values()], edges }
}

// The colours of a drawn brief's cards: its first step, its other steps, its decisions.
const START_FILL = '#f2d695'
const STEP_FILL = '#d8e7df'
const DECISION_FILL = '#dbe6f5'
const STEP_INK = '#243b32'
// Where a drawn brief's top-left corner goes on its new slate.
const ORIGIN = { x: 36, y: 32 }
// The shape a drawing is fitted to (the slate viewer's panel, a laptop's canvas): the direction
// whose drawing is nearest it is chosen.
const VIEW_ASPECT = 1.4

const fillOf = (step, k) => {
  if (step.decision) return DECISION_FILL
  return k === 0 ? START_FILL : STEP_FILL
}

/** A brief's graph as a Mermaid flowchart model (mermaid/parse.mjs), in `direction`. */
function flowchartModel(graph, direction) {
  return {
    type: 'flowchart',
    direction,
    nodes: graph.steps.map((step, k) => ({
      id: step.id,
      text: step.text,
      shape: step.decision ? 'diamond' : 'round',
      line: k,
      style: { fill: fillOf(step, k), color: STEP_INK },
    })),
    edges: graph.edges.map(edge => ({ from: edge.from, to: edge.to, type: 'arrow_point', stroke: 'normal', ...(edge.label && { text: edge.label }) })),
    subgraphs: [],
    warnings: [],
  }
}

/**
 * A brief's steps drawn as a flowchart, through the same layered layout as an imported Mermaid
 * flowchart (mermaid/layout.mjs): layers top-down or left to right (whichever fits a landscape
 * view better), decisions as diamonds with their yes and no lines labelled, a line running back
 * given its own lane clear of the notes, one line per pair of steps (two running opposite ways
 * curve round each other). Returns the plans (mermaid/plan.mjs).
 */
export function nativeBriefPlans(graph) {
  const drawn = ['TB', 'LR'].map(direction => diagramPlans(flowchartModel(graph, direction), { origin: ORIGIN }))
  const off = ({ bounds: b }) => Math.abs(Math.log(Math.max(1, b.width) / Math.max(1, b.height) / VIEW_ASPECT))
  // Top-down unless left to right is clearly nearer the view.
  return off(drawn[1]) + 0.15 < off(drawn[0]) ? drawn[1] : drawn[0]
}

// The steps of a brief as rows of notes, each row left to right below the last (a step named
// again is the note already drawn). The canvas conversation adds a brief's steps to a slate this
// way (native-canvas-conversation.mjs); with a named source, the source's own drawing is kept as
// it is and each row adds its steps beside it.
export function nativeSlateFromBrief(input, source = null) {
  const brief = normalizeBrief(input)
  if (source !== null && !sources.has(source)) throw new Error('Unknown source for this slate.')
  const rows = briefRows(brief)
  const paths = rows.map(splitSteps)
  // Named after its first note, never a whole row of steps glued together ("A → B").
  const board = source ? JSON.parse(JSON.stringify(sources.get(source))) : {
    options: { name: (paths[0]?.[0] || rows[0]).slice(0, 120) },
    nodes: [],
  }
  board.options.creationBrief = brief
  if (source) {
    board.options.briefSource = source
    // The source already supplies the drawing. A single unstructured brief opens
    // the conversation. Explicit paths and pasted rows add content to the source.
    if (paths.length === 1 && paths[0].length === 1) return board
  }

  // A step names a source note by its words, however that note wraps its lines.
  const named = text => text.replace(/\s+/g, ' ').trim().toLowerCase()
  const existing = new Map(board.nodes.map(node => [named(node.options.text), node]))
  let y = Math.max(0, ...board.nodes.map(node => node.options.yPos + node.options.height + 48))
  for (const path of paths) {
    let previous
    let x = 36
    let tallest = 76
    for (const label of path) {
      const key = named(label)
      let node = existing.get(key)
      if (!node) {
        if (existing.size >= MAX_STEPS) throw new Error('Use up to 24 distinct steps per brief.')
        const width = label.length > 60 ? 292 : 218
        const height = Math.max(76, Math.ceil(label.length / (width / 12)) * 24 + 30)
        node = {
          options: {
            id: 'step-' + (existing.size + 1), text: label, xPos: x, yPos: y + 32, width, height,
            // A drawn step is a card (note-look.mjs): rounded, its fill with a deeper 2px edge, Manrope, a soft shadow.
            fontSize: 18, ...cardOptions(previous ? STEP_FILL : START_FILL), foregroundColor: STEP_INK,
          },
          relationships: { associations: [] },
        }
        board.nodes.push(node)
        existing.set(key, node)
      }
      if (previous && previous !== node) {
        const edges = previous.relationships.associations
        const parentId = previous.options.id
        const childId = node.options.id
        if (!edges.some(edge => edge.childId === childId)) {
          edges.push({ id: parentId + '-' + childId, parentId, childId, lineType: 'straight',
            lineColor: '#516b60', lineWidth: 3, showChildArrow: true })
        }
      }
      tallest = Math.max(tallest, node.options.height)
      x = node.options.xPos + node.options.width + 96
      previous = node
    }
    y += tallest + 64
  }
  return board
}

/**
 * A new slate drawn from a brief as a flowchart (the create_slate tool, a #brief link, a first
 * slate's typed steps): the steps through the same layered layout as an imported Mermaid
 * flowchart. With a named source, the source's own drawing with each row added beside it
 * (nativeSlateFromBrief). `name` names the slate; else a brief's title row ("Signup flow:"),
 * else its first step.
 */
export function nativeFlowchartFromBrief(input, source = null, { name } = {}) {
  const given = typeof name === 'string' && name.trim() ? name.trim().slice(0, 120) : null
  const brief = normalizeBrief(input)
  if (source !== null) {
    // A title row names the slate here too; the source's drawing takes the rest.
    const { title, rows } = splitTitle(briefRows(brief), { bare: false })
    const board = nativeSlateFromBrief(title ? rows.join('\n') : brief, source)
    board.options.creationBrief = brief
    if (given ?? title) board.options.name = given ?? title
    return board
  }
  const graph = nativeBriefGraph(brief)
  const { plans } = nativeBriefPlans(graph)
  const start = { options: { name: given ?? graph.title ?? graph.steps[0].text.slice(0, 120) }, nodes: [] }
  const board = plans.reduce((slate, plan) => applyPlanToJSON(slate, plan, { requireMatches: true }).slate, start)
  board.options.creationBrief = brief
  return board
}
