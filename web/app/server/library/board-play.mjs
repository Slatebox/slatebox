// What Play on a smart component of the library plays (/library/<slug>/play): the board as its canvas draws it, whole, then
// each of its lanes, then whole again. Nobody makes or keeps that presentation: it is worked out from the version its page
// shows (content-for-reader.mjs: without what the board keeps back), so a new version has its steps at once and an item taken
// back has none. The player gets plain notes (actions/slate-view.mjs drawnSlate), so it needs nothing of a board's rules, and
// nobody can move a card there. A board on which people
// answer, vote or write for themselves has none: it is for doing.
import { drawnSlate } from '../actions/slate-view.mjs'
import { slateOfContent } from './slate-og.mjs'
import { playsAsBoard } from '../../imports/api/common/library-model.mjs'
import { workshopScenes } from '../../imports/ui/components/presentations/workshopScenes.mjs'

// What lies on a lane's panel belongs to its step too: its count, its sums, the names of its fields. The panel itself isn't framed
// (the player lights the ground of what it lights), so the camera goes to what stands on it. own: the step's notes, its lane's heading among them.
const lying = (nodes) => {
  const at = new Map(nodes.map(({ options: o }) => [String(o.id), o]))
  return (own) => {
    const lane = own.find((id) => id.startsWith('lane-')), id = lane?.replace(/^lane-/, 'column-'), panel = at.get(id)
    if (!panel) return own
    const inside = (o) => { const x = o.xPos + o.width / 2 - panel.xPos, y = o.yPos + o.height / 2 - panel.yPos; return x >= 0 && y >= 0 && x <= panel.width && y <= panel.height }
    return [...new Set([...own, ...[...at].filter(([other, o]) => other !== id && !other.startsWith('layer-art-') && inside(o)).map(([other]) => other)])]
  }
}

/** The item's page plays it: a board without questions, one that can be drawn. content: as its readers are given it. → { name, background, showNarrative, viewpoints, slateJSON } or null */
export function boardPlay(content, title = '') {
  const workshop = content?.workshop
  if (!playsAsBoard(content)) return null
  try {
    const { options, nodes } = drawnSlate(slateOfContent(content))
    const all = nodes.map((node) => String(node.options.id)), there = new Set(all)
    if (!all.length) return null
    const onLane = lying(nodes)
    const lanes = workshopScenes(workshop).map(({ nodeIds, narrative }) => ({ nodeIds: onLane(nodeIds.map(String).filter((id) => there.has(id))), narrative })).filter((step) => step.nodeIds.length)
    const whole = { nodeIds: all, narrative: '' }
    const viewpoints = lanes.length > 1 ? [whole, ...lanes, whole] : [whole]
    const name = title || workshop.title || 'A board', background = options?.containerStyle?.backgroundColor || '#ffffff'
    return { name, background, showNarrative: true, viewpoints, slateJSON: JSON.stringify({ options: { ...options, name, containerStyle: { ...options?.containerStyle, backgroundColor: background } }, nodes }) }
  } catch (error) {
    console.warn('[library] a board cannot be played:', error?.message)
    return null
  }
}
