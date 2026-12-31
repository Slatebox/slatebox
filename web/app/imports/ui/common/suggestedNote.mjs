// How a note would be with an agent's change, shown on the canvas while somebody points at that agent's row (NoteRows.jsx): the
// note itself steps back and the changed one is drawn in its new place, as a native note nobody can touch and nothing saves (as a
// conversation preview is). What is drawn is what Keep would store: the same operation, on a copy of the note.
import { compat } from 'slateboxjs'
import { PREVIEW_GOES, previewId } from '../../api/common/conversation-preview.mjs'

export const SUGGESTED_PREFIX = 'suggested-'
const inert = Object.freeze({ canMove: false, canResize: false, canRotate: false, canDelete: false, canDuplicate: false,
  canConnect: false, canEditText: false, canSelect: false, persist: false, exportable: false })
const NONE = () => {}

/** The note as this person's own preview shows it (useConversationPreview.js), while one waits on it. */
export const previewOf = (engine, nodeId) => engine?.nodes?.one?.(previewId(nodeId)) ?? null

/** Whether this person's own preview is about the note: it stands on it, or takes it away. */
export const askedAbout = (engine, nodeId) => Boolean(previewOf(engine, nodeId) || engine?.nodes?.one?.(nodeId)?.svgGroup?.node?.hasAttribute(PREVIEW_GOES))

/** Whether this person has the note's words open. */
export const writesIn = (engine, nodeId) => Boolean(engine?.getNode?.(nodeId)?.editor?.isInlineEditing?.())

/** One line of style for the page. → what takes it away again. The names in it go through CSS.escape() where they are written. */
function pageStyle(write) {
  const style = document.createElement('style')
  write(style)
  document.head.appendChild(style)
  return () => style.remove()
}

/** Of several changes to one note only one has its outline: these (item ids) have none. → what gives them back */
export const withoutOutline = (ids) => (ids.length ? pageStyle((style) => { style.textContent = ids.map((id) => `[data-suggestion=${CSS.escape(id)}] [data-suggestion-outline]`).join() + '{display:none}' }) : NONE)

/** A dashed line round a note, as wide on every zoom. */
function outline(group, color) {
  const { x, y, width, height } = group.getBBox(), line = document.createElementNS('http://www.w3.org/2000/svg', 'rect')
  for (const [name, value] of Object.entries({ x: x - 6, y: y - 6, width: width + 12, height: height + 12, rx: 6, fill: 'none', stroke: color, 'stroke-width': 2, 'stroke-dasharray': '8 5', 'vector-effect': 'non-scaling-stroke' })) line.setAttribute(name, value)
  group.appendChild(line)
}

/** Show `item` (a waiting update or removal) on its note, in its agent's `color`. → what takes it away again */
export function showSuggested(engine, item, color) {
  const note = engine?.getNode?.(item?.nodeId)
  if (!note?.svgGroup?.node) return NONE
  let gone = false, drawn = null, release = NONE
  const id = SUGGESTED_PREFIX + item.nodeId
  // (a rule of the page, nothing written on the note itself: a picture made of the slate meanwhile shows it as it is)
  let unfade = NONE
  const fade = (to) => { unfade = pageStyle((style) => { style.textContent = `[data-node-id=${CSS.escape(item.nodeId)}]{opacity:${Number(to)}!important}` }) }
  const off = () => {
    if (gone) return
    gone = true
    engine.withPolicyAuthority(() => { if (drawn && engine.nodes.one(id) === drawn) engine.nodes.remove(id) })
    unfade()
    release()
  }
  if (item.kind === 'remove') { fade('0.2'); return off }
  Promise.all([import('slateboxjs/operations'), import('../../api/common/suggestion-keep.mjs')]).then(async ([{ applyPlanToJSON }, { updateOps }]) => {
    if (gone) return
    const options = JSON.parse(JSON.stringify(compat.v2NodeToV1(note.options)))
    const { slate } = applyPlanToJSON({ options: {}, nodes: [{ options, relationships: { associations: [] } }] }, { message: 'Shown', operations: updateOps(item.nodeId, item.changes) }, { userMessage: '', requireMatches: true })
    release = engine.setDragPolicy({ governs: (one) => (one?.id === id ? inert : null), onEnd: () => ({ accept: false }), onNotesReplaced: off })
    drawn = engine.withPolicyAuthority(() => engine.nodes.add(compat.v1NodeToV2({ ...slate.nodes[0].options, id })))
    await drawn.ready
    if (gone) return
    drawn.applyGovernance?.()
    const its = drawn.svgGroup?.node
    if (!its) return
    // (right over its note, under what lies on that: a page of a design goes on under its words)
    (previewOf(engine, item.nodeId) ?? note).svgGroup?.node?.after(its)
    its.style.pointerEvents = 'none'
    its.setAttribute('data-suggested-note', item.nodeId)
    its.setAttribute('aria-hidden', 'true')
    its.setAttribute('data-export-never', '')
    // in its place it stands for the note; moved elsewhere, one sees where it comes from
    const moved = ['x', 'y'].some((key) => Math.abs((drawn.options[key] ?? 0) - (note.options[key] ?? 0)) >= 1)
    if (moved && color) outline(its, color)
    fade(moved ? '0.25' : '0')
  }).catch((error) => { off(); console.warn('The suggested change could not be shown.', error) })
  return off
}
