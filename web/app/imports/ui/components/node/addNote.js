/* eslint-disable new-cap */
/* eslint-disable no-underscore-dangle */
import cloneDeep from 'lodash.clonedeep'
import { Slatebox } from 'slateboxjs'
import defaultShapes from './defaultShapes'
import { dockNoteStyle, stickyNoteLook } from '../../common/noteStyle.mjs'
import { hasIconOutline, isLineShape, lineLook, newIconLook } from '../../../api/common/note-style.mjs'
import pathAtOrigin from './pathAtOrigin'
import { BUBBLE_SIZE, bubbleOptions } from '../../../api/common/comment-bubble.mjs'
import { withoutSolid } from '../../../api/common/solids/note-options.mjs'
import { freeSpot, takenBoxes, spotInCall, spotInSight } from './freeSpot.mjs'
import { STICKY_OUTLINE, isStickyShape, stickySize } from '../../../api/common/sticky-shape.mjs'

/**
 * The style a new note starts from: the slate's last note of its own or, on a slate without one,
 * its new-note look (the organisation's default preset, or the default note: common/noteStyle.mjs). Never
 * from a line: it has no paper, and a border where a note has none. Never what that note is in 3D: the note added after a
 * hole is not a hole. A copy of one is.
 */
export function noteBase(notes, noteStyle) {
  // nor does it take after a page of a design or what lies on one: a note added after a poster is a note, not a poster
  const ownNotes = notes.filter(({ options }) => !options?.page && !options?.design)
  return withoutSolid(cloneDeep([...ownNotes].reverse().find((n) => !isLineShape(n.options))?.options)) || dockNoteStyle(noteStyle)
}

/**
 * What the new note itself starts from. An icon looks as its list shows it (note-style.mjs newIconLook). The outline an
 * icon was given that way is the icon's own: any other note after it takes the border and effect of the notes before it.
 */
function newNoteBase(shape, base, notesBefore) {
  if (shape.key === 'customShape') return newIconLook(base)
  if (!hasIconOutline(base)) return base
  const before = notesBefore()
  for (const key of ['borderWidth', 'borderColor', 'borderOpacity', 'borderStyle', 'filters']) {
    if (before[key] === undefined) delete base[key]
    else base[key] = before[key]
  }
  return base
}

/**
 * What a plain "Note" is here: a sticky note on a slate with none of its own yet and on one whose last note is a sticky
 * (it keeps that note's color), else a rounded note. A team whose preset gives notes their own fill gets a rounded one.
 */
export function plainNoteIsSticky(ownNotes, noteStyle) {
  // (as in noteBase: a line says nothing about notes)
  const last = [...ownNotes].reverse().find((n) => !isLineShape(n.options))?.options
  return last ? isStickyShape(last) : Boolean(dockNoteStyle(noteStyle).filters)
}

/**
 * The middle of what the person sees, in canvas coordinates. The canvas viewBox already is the
 * visible area at the current zoom and pan, so nothing is divided by the zoom (that sent a note
 * added at 50% to twice its canvas coordinates, far off screen). Falls back to the middle of the
 * slate's notes.
 */
export function visibleCenter(slate) {
  try {
    const vb = slate?.v2?.canvas?.viewbox?.()
    if (vb && [vb.x, vb.y, vb.width, vb.height].every(Number.isFinite) && vb.width > 0 && vb.height > 0) {
      return { x: vb.x + vb.width / 2, y: vb.y + vb.height / 2 }
    }
  } catch (e) {
    /* the notes' middle below */
  }
  const orient = slate?.getOrientation?.() ?? { left: 10000, top: 10000, width: 0, height: 0 }
  return { x: orient.left + orient.width / 2, y: orient.top + orient.height / 2 }
}

/** Where a new comment bubble goes: the middle of the view, or a free spot beside what is there. Its top left corner. */
export function bubblePlace(slate) {
  const at = freeSpot({ center: visibleCenter(slate), ...BUBBLE_SIZE, notes: takenBoxes(slate), view: visibleView(slate) })
  showSpot(slate, { ...at, ...BUBBLE_SIZE })
  return at
}

/** What was just added is seen: where a full view left it no room (freeSpot.mjs), the view moves, as far as it takes. */
function showSpot(slate, at) {
  const view = visibleView(slate)
  const by = view && spotInSight(at, view)
  if (by && (by.x || by.y)) slate.v2.panBy?.(by)
}

/** The visible area in canvas coordinates (the canvas viewBox), or null. */
function visibleView(slate) {
  try {
    const vb = slate?.v2?.canvas?.viewbox?.()
    if (vb && [vb.x, vb.y, vb.width, vb.height].every(Number.isFinite) && vb.width > 0 && vb.height > 0) {
      return { x: vb.x, y: vb.y, width: vb.width, height: vb.height }
    }
  } catch (e) {
    /* no view: any spot */
  }
  return null
}

/**
 * Add a note of a shape (a key from defaultShapes, or addText, comment, searchCustom with a
 * path) in the middle of the view, and send it to collaborators. Used by the tool dock and,
 * on a phone, by "+ Add".
 */
export default function addNote(slate, shape) {
  // A new note takes after the slate's last note of its own, never after a note a workshop draws there.
  const ownNotes = (slate?.nodes?.allNodes ?? []).filter(
    (n) => !slate.v2?.governanceOf?.(n.v2)
  )
  const baseOpts = newNoteBase(shape, noteBase(ownNotes, slate?.noteStyle),
    () => noteBase(ownNotes.filter((n) => !hasIconOutline(n.options)), slate?.noteStyle))

  let path = shape.path?.trimStart() // (an icon's may begin with spaces: pathAtOrigin.js)
  if (shape.key === 'addText') {
    path = defaultShapes.find((s) => s.key === 'rect').path
  }

  let xPos = 0
  let yPos = 0
  // Where the new note's centre goes on a slate that already has notes: the middle of the view.
  let center = null
  if (ownNotes.length === 0 && !slate?.nodes?.allNodes.length) {
    xPos = 10000
    yPos = 10000
  } else {
    center = visibleCenter(slate)
    xPos = center.x
    yPos = center.y
  }

  let nodeOpts = {}

  function setDimens(tString) {
    const bcopy = cloneDeep(baseOpts)
    const placed = Slatebox.utils._transformPath(path, tString)
    const pbox = Slatebox.utils.getBBox({ path: placed })
    // Stored from its own origin, never in canvas coordinates (pathAtOrigin.js).
    const tpath = pathAtOrigin(placed)
    const iOpts = {
      text: '',
      xPos: xPos + pbox.width / 2 + 20,
      yPos: yPos + pbox.height / 2 + 20,
      height: pbox.height,
      width: pbox.width,
      vectorPath: tpath,
      allowMenu: true,
      allowDrag: true,
      opacity: 1,
      borderOpacity: 1,
      textOpacity: 1,
    }
    ;[
      'text',
      'groupId',
      'isComment',
      'id',
      'image',
      // The last note's place, in both spellings: its live options carry the canvas `x`/`y` too, and an `x` wins over
      // `xPos` when the engine reads the options (v1NodeToV2), so the new note, and every collaborator's copy of it,
      // started on the last note; only this screen was then moved to the free spot (r26-1216 TEST collab walk: each
      // screen's second note sat beside the first locally and over it on the other screen, 10/10).
      'x',
      'y',
      'xPos',
      'yPos',
      'height',
      'width',
      'shapeHint',
      'vectorPath',
      // A custom shape's own options never carry over to the next note (only the customShape
      // key below sets them): a quick-add rectangle after a rocket is a rectangle.
      'shape',
      'fillRule',
      'textBox',
      'shapeRef',
      'textBounds',
      'textOffset',
      'opacity',
      'borderOpacity',
      'textOpacity',
    ].forEach((p) => {
      delete bcopy[p]
    })
    Object.assign(iOpts, bcopy)
    if (!iOpts.rotate) {
      iOpts.rotate = { rotationAngle: 0 }
    }
    iOpts.rotate.rotationAngle = 0
    return iOpts
  }

  if (shape.key === 'addText') {
    nodeOpts = setDimens(`T${xPos + 100},${yPos}s15,2`)
    nodeOpts.opacity = 0
    nodeOpts.borderOpacity = 0
    nodeOpts.textOpacity = 1
    nodeOpts.foregroundColor = '#000'
    nodeOpts.backgroundColor = '#fff'
    nodeOpts.fontSize = nodeOpts.fontSize < 20 ? 20 : nodeOpts.fontSize
  } else if (shape.key === 'customShape') {
    // A shape from the shape maker or library: its normalised path as it is, 200 on its longer side.
    nodeOpts = setDimens(`T${xPos + 10},${yPos}`)
    const aspect = Math.min(10, Math.max(0.1, Number(shape.aspect) || 1))
    nodeOpts.width = Math.round(aspect >= 1 ? 200 : 200 * aspect)
    nodeOpts.height = Math.round(aspect >= 1 ? 200 / aspect : 200)
    nodeOpts.vectorPath = path
    nodeOpts.shape = 'custom'
    nodeOpts.fillRule = shape.fillRule === 'evenodd' ? 'evenodd' : 'nonzero'
    nodeOpts.textBox = shape.textBox ?? null
    nodeOpts.shapeRef = shape.id ? { id: shape.id, name: shape.name } : { name: shape.name }
  } else if (shape.key === 'searchCustom') {
    nodeOpts = setDimens(`T${xPos + 10},${yPos}`)
  } else if (shape.key === 'comment') {
    // the one look every comment bubble has, whoever starts it (comment-bubble.mjs)
    nodeOpts = bubbleOptions({ x: xPos, y: yPos })
  } else if (shape.key === 'stickyNote') {
    // The sticky note itself: its outline, sticky yellow, no border, the post-it shadow on; as big as the default
    // note for the font size it copied from the last note.
    nodeOpts = setDimens(`T${xPos},${yPos}s6,6`)
    Object.assign(nodeOpts, stickyNoteLook(slate?.noteStyle, nodeOpts.fontSize))
  } else if (shape.key === 'note') {
    // A plain note that is a sticky here (plainNoteIsSticky): the last note's own look, at a new note's size.
    nodeOpts = setDimens(`T${xPos},${yPos}s6,6`)
    Object.assign(nodeOpts, STICKY_OUTLINE, stickySize(nodeOpts.fontSize))
  } else if (shape.key === 'line') {
    // Drawn by its border alone, in a box that has a height, without the last note's effect (note-style.mjs lineLook).
    nodeOpts = setDimens(`T${xPos},${yPos}s6,6`)
    delete nodeOpts.filters
    delete nodeOpts.borderStyle
    Object.assign(nodeOpts, lineLook([...ownNotes].reverse().find((n) => isLineShape(n.options))?.options))
  } else {
    nodeOpts = setDimens(`T${xPos},${yPos}s6,6`)
  }

  // Centred in the view, or beside a note already there (freeSpot.mjs), in the options collaborators receive
  // too (not only moved there locally).
  let placed = false
  // While a call is on: where it leaves room, also for the slate's first note.
  const called = spotInCall(slate, nodeOpts)
  if (called || (center && Number.isFinite(nodeOpts.width) && Number.isFinite(nodeOpts.height))) {
    const at = called ?? freeSpot({ center, width: nodeOpts.width, height: nodeOpts.height, notes: takenBoxes(slate), view: visibleView(slate) })
    nodeOpts.xPos = at.x
    nodeOpts.yPos = at.y
    placed = true
  }

  // ensure shapeHint is set
  if (shape.key === 'searchCustom' || shape.key === 'customShape') {
    nodeOpts.shapeHint = 'custom'
  } else if (!['comment', 'addText', 'stickyNote', 'note'].includes(shape.key)) {
    nodeOpts.shapeHint = shape.key
  }

  // always assign an id so that collab is consistent
  nodeOpts.id = Slatebox.utils.guid(12)
  const node = new Slatebox.node(nodeOpts)

  slate?.nodes.add(node)

  // fix for proportionate resizing
  if (shape.key === 'searchCustom') {
    const bbox = node.vect.getBBox()
    node.options.origVectHeight = bbox.height
    node.options.origVectWidth = bbox.width
  }

  // send collaboration info
  const pkg = {
    type: 'onNodeAdded',
    data: { nodeOptions: nodeOpts },
  }
  slate?.collab.send(pkg)

  // Where the options put it (a spot beside a note in the middle stays beside it); the slate's first note, in the
  // middle of the view.
  if (placed) node.position({ x: nodeOpts.xPos, y: nodeOpts.yPos })
  else node.position('center')
  // (during a call the view moves by itself: useWordsInSight.js)
  if (placed && !called) showSpot(slate, { x: nodeOpts.xPos, y: nodeOpts.yPos, width: nodeOpts.width, height: nodeOpts.height })

  return node
}
