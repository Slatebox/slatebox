// Preview and delivery must choose the same ready trio. The caller supplies the random draws
// so a preview can stay repeatable without affecting a member's experiment or sending anything.
import { readInterests, goals, roles } from '../../imports/api/common/onboarding-interests.mjs'
import { pick, DAY, CARDS } from './series.mjs'
import { mixFor } from './mix.mjs'
import { FEATURES } from './features.mjs'
import { preferences } from './interests.mjs'
import { RECIPES } from './recipes.mjs'

export function selectTip(row, state, now, policy, available, draw) {
  let mix
  const next = pick(row, state, now, policy.weights, item => {
    if (!available(item.key)) return false
    mix = mixFor(item.key, state, row.history, policy, draw(), draw(), draw())
    return mix && mix.ids.every(available)
  })
  return next && { ...next, mix }
}

// Only check expensive build allowances when this account could use a course offer.
export function considerCourse(primary, {slate,courseInterest,graphicInterest,shared,presented}) {
  return primary === 'course' || !!slate && (!!courseInterest || !primary && !graphicInterest && !!(shared || presented))
}

const edited = { slate:'sample', edited:true }
const activities = {
  new: ['No slate yet', {}],
  handoff: ['Agent made an unopened slate', { slate:'sample', unopened:'sample' }],
  edited: ['Edited a slate', edited],
  shared: ['Shared a slate', { ...edited, shared:true }],
  presented: ['Made a presentation', { ...edited, presented:true }],
  depth: ['Saved work in 3D', { ...edited, made3d:true }],
  studio: ['Made a design page', { ...edited, madeDesign:true }],
  graphics: ['Explored infographics', { graphicInterest:true }],
  lessons: ['Edited a slate and explored courses', { ...edited, courseInterest:true }],
}
export function sampleActivities(available) {
  return Object.entries(activities)
    .filter(([id]) => !['depth','studio'].includes(id) || available(id))
    .map(([id,[label]]) => ({ id,label }))
}

// A fictional first opportunity on day four with no prior tips and no unfinished course.
// No arbitrary fields or customer IDs. Only the shared public feature switches and weights.
export function sampleTip(input, policy, available) {
  if (!input || input.type !== 'sample' || ![input.role,input.goal,input.activity].every(v=>typeof v==='string') ||
      Object.keys(input).some(key=>!['type','role','goal','activity'].includes(key))) return null
  const { role,goal,activity } = input
  const interests = readInterests({role,goal})
  if (!interests || !sampleActivities(available).some(option=>option.id===activity)) return null
  const [label,signals] = activities[activity]
  const { primary } = preferences(interests)
  const canStartCourse = considerCourse(primary,signals)
  const state = {
    ...signals, interests, canStartCourse, courseSlate:canStartCourse && signals.slate,
    can3d:available('depth'), canDesign:available('studio'), canMakeGraphic:available('infographic'),
    tools:[], unavailable:policy.unavailable,
    availableRecipes:primary ? Object.keys(RECIPES).filter(available).map(id=>RECIPES[id].slug) : [],
  }
  const profile = [roles[role],goals[goal],label].filter(Boolean).join(' · ')
  const next = selectTip({start:0,history:[]},state,4*DAY,policy,available,()=>0.33)
  if (!next) return { profile }
  const {key,slate,mix} = next
  return { profile, key, ids:mix.ids, ownedSlate:!!slate, goal:CARDS[key].goal,
    demos:mix.ids.map(id=>FEATURES[id].label) }
}
