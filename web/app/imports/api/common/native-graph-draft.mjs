import { colorSaid } from './what-changed.mjs'
import { edgeSeen, groundSeen, partNames, shapeWord } from './part-names.mjs'

const PARTS_HOW='These are the parts people see and what they call them, by their real note ids. A request about “the border” or “the title” is about that note: change that one (a border is its edge, or its fill where it has no edge), and never add another beside it.'
/**
 * What people call the parts of this drawing (part-names.mjs), with their real ids: the title, the border, the shape behind some
 * words, which have no text to be found by. Null when it has none.
 */
export function namedParts(board) {
  const notes=(board?.nodes || []).map(node=>node?.options).filter(Boolean),names=partNames(notes)
  const list=notes.filter(o=>names.has(o.id)).slice(0,24).map(o=>({id:o.id,called:names.get(o.id),
    ...(shapeWord(o) && {shape:shapeWord(o)}),...(groundSeen(o) && colorSaid(o.backgroundColor) && {fill:colorSaid(o.backgroundColor)}),...(edgeSeen(o) && colorSaid(o.borderColor) && {edge:colorSaid(o.borderColor)})}))
  return list.length ? {how:PARTS_HOW,list} : null
}

// What a model is shown of the current drawing: the notes most relevant to the request (at
// most 24, text only, up to 240 characters each) the arrows between them,
// and the parts people have a name for, their colors as words. Raw SVG, URLs,
// styles, account data and other metadata never leave the server.
export function nativeDrawingContext(board, request) {
  const terms=new Set(request.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || [])
  const candidates=(board.nodes || []).flatMap((node,index)=>{
    const {id,text}=node.options || {}
    if(typeof id!=='string'||!id||typeof text!=='string'||!text.trim())return []
    const label=text.trim().slice(0,240)
    const score=(label.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu)||[]).filter(word=>terms.has(word)).length
    return [{id,label,index,score}]
  })
  const selected=candidates.sort((a,b)=>b.score-a.score || a.index-b.index).slice(0,24)
  const refs=new Map(selected.map(item=>[item.id,'note-'+(item.index+1)]))
  const edges=new Map()
  for(const node of board.nodes||[]) for(const edge of node.relationships?.associations||[]) {
    const from=refs.get(edge.parentId),to=refs.get(edge.childId)
    if(from && to && from!==to && edges.size<48) edges.set(from+':'+to,{from,to})
  }
  const parts=namedParts(board)
  return {notes:selected.map(item=>({ref:refs.get(item.id),text:item.label})),connections:[...edges.values()],omittedNotes:candidates.length-selected.length,...(parts && {parts})}
}
