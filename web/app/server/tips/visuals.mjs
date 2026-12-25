// Keep eligibility separate from editorial priority. A high admin weight must never turn
// on a product capability, and an old email may still need its previously approved trio.
import { solidsHere } from '../../imports/api/common/solids/flag.mjs'
import { designHere } from '../../imports/api/common/design/flag.mjs'
import { SOLID_NOTE_OPTIONS } from '../../imports/api/common/solids/note-options.mjs'

export const SPATIAL = ['depth','branch','space']
export const STUDIO = ['studio','palette','sizes']
export const visualFamily = id => SPATIAL.includes(id) ? 'depth' : STUDIO.includes(id) ? 'studio' : null
export const productOn = id => SPATIAL.includes(id) ? solidsHere() : !STUDIO.includes(id) || designHere()

// Reviewable prompts only. Opening a URL must never run a paid action or change a slate.
export const spatialStart = '/new?say=' + encodeURIComponent('Make a 3D stage plan for a concert. Raise the stage, add three rows of seats and leave a center aisle.')
export const visualPaths = {
  studio:'/new?make=poster',
  palette:'/new?make=invitation',
  sizes:'/new?make=post',
  branch:'/new?say='+encodeURIComponent('Make a presentation about a product launch. Connect Build, Test and Launch. Show the launch step in 3D.'),
  space:'/new?say='+encodeURIComponent('Draw a 60 mm by 24 mm rounded tag in 3D. Make the circle on the left a hole all the way through.'),
}
export const visualActions = {
  branch:'Try a 3D slide', space:'Draft the tag', palette:'Start an invitation', sizes:'Create a post',
}
export function eligibleVisual(id, state) {
  if (!productOn(id)) return false
  const family = visualFamily(id)
  if (family === 'depth') return state.can3d === true && !state.made3d
  if (family === 'studio') return state.canDesign === true && !state.madeDesign
  return true
}

const set = v => v !== null && v !== undefined && v !== false && v !== ''
const solid = o => !!o && SOLID_NOTE_OPTIONS.some(key=>set(o[key]))
const page = o => !!o?.page
const space = o => o && ['thickness','unit','mmPerUnit'].some(k=>set(o[k]))
export function createdVisual(row) {
  if (row?.libraryOrigin?.itemId || !Array.isArray(row?.nodes)) return null
  if (row.nodes.some(n=>page(n?.options))) return 'Design'
  if (space(row.options?.space3d) || row.nodes.some(n=>solid(n?.options))) return '3D'
  return null
}

// A view, pan, unchanged auto-save, copied user text or a teammate's edit earns nothing.
// Inspect only the format properties of the owner's own save. Never send content to tips.
export function savedVisual({kind,slate,set:patch={},actor}={}) {
  if (kind !== 'saved' || !slate?.userId || actor?.userId !== slate.userId) return null
  const scale = patch['options.space3d'] ?? patch.options?.space3d
  if (space(scale) && ['thickness','unit','mmPerUnit'].some(k=>set(scale[k]) && scale[k]!==slate.options?.space3d?.[k])) return '3D'
  if (!Array.isArray(patch.nodes) || !patch.nodes.some(n=>page(n?.options)||solid(n?.options))) return null
  const before = new Map((Array.isArray(slate.nodes) ? slate.nodes : []).map(n=>[n?.options?.id,n?.options]))
  for (const n of patch.nodes) {
    const o=n?.options
    if (!o?.id) continue
    const old=before.get(o.id)
    if (page(o) && !page(old)) return 'Design'
    if (solid(o) && SOLID_NOTE_OPTIONS.some(k=>set(o[k]) && o[k]!==old?.[k])) return '3D'
  }
  return null
}

// Only ask whether this account has already made the format. No text, names,
// titles, geometry, URLs or other people's work leave the database.
export async function visualState(userId, slates, decks, available) {
  const can3d = available('depth')
  const canDesign = available('studio')
  const exists = { projection:{_id:1} }
  // Match one note. A dotted $ne:null across the entire array rejects a real solid
  // or page when any other note lacks the same option.
  const configured = { $exists:true, $nin:[null,false,''] }
  const solids = { nodes:{ $elemMatch:{ $or:SOLID_NOTE_OPTIONS.map(name=>({['options.'+name]:configured})) } } }
  const space = ['unit','mmPerUnit','thickness'].map(name=>({['options.space3d.'+name]:configured}))
  const [solid, lift, page] = await Promise.all([
    can3d && slates.findOne({userId, $or:[solids,...space]},exists),
    can3d && decks.findOne({userId, viewpoints:{$elemMatch:{lift:{$ne:null},'lift.off':{$ne:true}}}},exists),
    canDesign && slates.findOne({userId, nodes:{$elemMatch:{'options.page':configured}}},exists),
  ])
  return { can3d, canDesign, made3d:!!(solid || lift), madeDesign:!!page }
}
