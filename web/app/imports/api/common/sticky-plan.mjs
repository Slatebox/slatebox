// One sticky note everywhere: what an agent, a chat or an import calls a sticky note (the add_nodes preset "sticky", or
// the shape "stickynote") is the note a person makes on the canvas (noteStyle.mjs), its curl kept at its size.
//   - stickyPlan: the plan as it is asked for, before anything is laid out. A look, a size, a border or a color the plan
//     names is kept: this only fills in what it leaves out.
//   - stickyApply (the server) and stickyPackages (a canvas in the browser): the outline a plan's sticky notes are stored
//     and drawn with. Notes the plan does not make, or give the shape, keep the outline they have.
// The same places keep a line shape's border: a plan that takes borders off notes leaves the lines among them as they are
// (drawn-line.mjs), since a line without one is not there any more.
// Pure: the plan is never changed in place.
import { DARK_TEXT, STICKY_PAPER, stickyStyle } from './note-look.mjs'
import { isLineShape, lineBorderKept } from './drawn-line.mjs'
import { STICKY_CURL, STICKY_SHAPE, stickySizeFor } from './sticky-shape.mjs'

const isSticky = (shape) => typeof shape === 'string' && shape.trim().toLowerCase() === STICKY_SHAPE
const BORDER_KEYS = ['borderWidth', 'borderColor', 'borderOpacity', 'borderStyle']
const RATIO = 0.94

function stickyOperation(op) {
  if (op?.kind !== 'add_nodes' || op.media !== undefined || op.photo !== undefined || op.ink !== undefined) return op
  // A note connected to another copies that note, whatever it is, unless it asks for the shape.
  const asked = isSticky(op.shape) || (op.preset === 'sticky' && op.shape === undefined && op.placement?.connect !== true)
  if (!asked) return op
  const given = op.style && typeof op.style === 'object' ? op.style : {}
  const { borderWidth, borderOpacity, effect, fontFamily } = stickyStyle()
  const style = {
    ...(given.backgroundColor === undefined && { backgroundColor: STICKY_PAPER, foregroundColor: DARK_TEXT }),
    fontFamily,
    fontSize: 18,
    effect,
    ...(!BORDER_KEYS.some((key) => given[key] !== undefined) && { borderWidth, borderOpacity }),
    ...given,
  }
  const usual = stickySizeFor(op.text, Number(style.fontSize) > 0 ? Number(style.fontSize) : undefined)
  const size = {}
  if (op.width === undefined) size.width = op.height === undefined ? usual.width : Math.round(op.height / RATIO)
  if (op.height === undefined) size.height = op.width === undefined ? usual.height : Math.round(op.width * RATIO)
  return { ...op, shape: STICKY_SHAPE, ...size, style }
}

// The least height a sticky note is given where a plan leaves no more room (what the preset's note was before).
const LEAST = 68
const placed = (op) => op?.kind === 'add_nodes' && Number.isFinite(op.x) && Number.isFinite(op.y) && Number(op.count ?? 1) === 1

/** A plan's own places are kept: a sticky note it gave no height ends above the note the plan puts under it. */
function inTheRoomGiven(op, k, was, operations) {
  if (op === was || was.height !== undefined || !placed(op)) return op
  let { height } = op
  operations.forEach((other, i) => {
    if (i === k || !placed(other) || other.y < op.y + LEAST) return
    const width = Number(other.width) || 160
    if (other.x < op.x + op.width && op.x < other.x + width) height = Math.min(height, Math.max(LEAST, other.y - op.y - 8))
  })
  return height === op.height ? op : { ...op, height: Math.round(height) }
}

/** A canvas plan whose sticky notes are the sticky note: its outline, its size, its look, where the plan names none. */
export function stickyPlan(plan) {
  if (!Array.isArray(plan?.operations)) return plan
  const made = plan.operations.map(stickyOperation)
  const operations = made.map((op, k) => inTheRoomGiven(op, k, plan.operations[k], made))
  return operations.some((op, i) => op !== plan.operations[i]) ? { ...plan, operations } : plan
}

const idOf = (node) => node?.options?.id
const storedPlain = (options) => isSticky(options?.shape) && isSticky(options?.vectorPath)

/** The engine's applier (applyPlanToJSON), its sticky notes stored with the outline that keeps its curl. */
export const stickyApply = (apply) => (slate, plan, options) => {
  // (an applier may work on the slate it is given, so what was there is read first)
  const had = new Map((slate?.nodes || []).map((node) => [idOf(node), { ...node?.options }]))
  const result = apply(slate, plan, options)
  const shaped = new Set()
  for (const op of result?.materializedPlan?.operations || []) {
    if (op.kind === 'update_nodes' && isSticky(op.changes?.shape)) for (const id of op.target?.ids || []) shaped.add(id)
  }
  for (const node of result?.slate?.nodes || []) {
    if (storedPlain(node?.options) && (!had.has(idOf(node)) || shaped.has(idOf(node)))) node.options.vectorPath = STICKY_CURL
    const kept = lineBorderKept(node?.options, had.get(idOf(node)))
    if (kept) Object.assign(node.options, kept)
  }
  return result
}

const withCurl = (options) => (storedPlain(options) ? { ...options, vectorPath: STICKY_CURL } : options)

const LINE_BORDER = ['borderWidth', 'borderOpacity']

/**
 * The same for the packages a canvas is sent when it draws a plan (a note added, a note given the shape).
 * optionsOf: a note of that canvas by its id, so that a line on it keeps its border.
 */
export function stickyPackages(packages, optionsOf = () => null) {
  const one = (pkg) => {
    if (pkg?.type === 'onNodeShapeChanged') return { ...pkg, data: withCurl(pkg.data) }
    if (pkg?.type === 'onNodeAdded' && pkg.data?.nodeOptions && !Array.isArray(pkg.data.nodeOptions)) {
      const made = withCurl(pkg.data.nodeOptions)
      return { ...pkg, data: { ...pkg.data, nodeOptions: { ...made, ...lineBorderKept(made) } } }
    }
    const { id, prop, val } = pkg?.data ?? {}
    if (pkg?.type === 'onNodeBorderPropertiesChanged' && LINE_BORDER.includes(prop)) {
      const was = optionsOf(id)
      const kept = was && lineBorderKept({ ...was, [prop]: val }, was)
      if (kept) return { ...pkg, data: { ...pkg.data, val: kept[prop] } }
    }
    return pkg
  }
  if (!Array.isArray(packages)) return one(packages)
  // a note without a border given a line's shape: the line gets one that shows
  const out = packages.map(one)
  const shaped = out.filter((pkg) => pkg?.type === 'onNodeShapeChanged').flatMap(({ data }) => {
    const was = optionsOf(data?.id)
    const set = Object.fromEntries(out.filter((pkg) => pkg?.data?.id === data?.id && LINE_BORDER.includes(pkg.data.prop)).map((pkg) => [pkg.data.prop, pkg.data.val]))
    const now = { ...was, ...data, ...set }
    // (sent on after this canvas has drawn it: the line's border goes along)
    const kept = was && (lineBorderKept(now, was) ?? (isLineShape(now) && isLineShape(was) ? { borderWidth: was.borderWidth ?? 1, borderOpacity: was.borderOpacity ?? 1 } : null))
    return kept ? LINE_BORDER.map((prop) => ({ type: 'onNodeBorderPropertiesChanged', data: { id: data.id, prop, val: kept[prop] } })) : []
  })
  return shaped.length ? [...out, ...shaped] : out
}

/** The canvas a plan is drawn on, taking those packages: everything else of it is the slate itself. */
export function stickyCanvas(slate) {
  const { collab } = slate
  if (!collab) return slate
  const drawn = slate.v2 ?? slate
  const optionsOf = (id) => drawn.getNode?.(id)?.options ?? null
  return Object.create(slate, {
    collab: { value: {
      invoke: (packages, ...rest) => collab.invoke(stickyPackages(packages, optionsOf), ...rest),
      send: (packages, ...rest) => collab.send(stickyPackages(packages, optionsOf), ...rest),
    } },
  })
}
