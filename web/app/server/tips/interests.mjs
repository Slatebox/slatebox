import { readInterests } from '../../imports/api/common/onboarding-interests.mjs'

// An answer can rank a suggestion. It never establishes membership, ownership,
// teaching credentials, an integration grant, consent or completion of an action.
const focus = {
  educator:'course', learner:'course', founder:'plan', manager:'workshop', product:'plan',
  developer:'diagram', engineer:'diagram', designer:'graphic', marketing:'graphic',
  writer:'present', artist:'present', research:'map', security:'security',
  consultant:'present', legal:'diagram', healthcare:'map',
}

const interests = {
  map: ['map','diagram','library','compare','style'],
  diagram: ['diagram','architecture','github','map','imports','hosting'],
  plan: ['plan','boards','tracker','linear','pipeline','projects'],
  present: ['present','slides','export','poll','style','design'],
  depth: ['depth','branch','space'],
  studio: ['studio','sizes','palette'],
  graphic: ['infographic','style','design','compare','export'],
  course: ['course','quiz','library','progress','classroom','research'],
  workshop: ['workshop','poll','huddle','zoom','together','listen','followup'],
  agents: ['account','client','delegation','approvals','context','controls'],
  automate: ['recipes','tracker','workspace','account','approvals'],
  security: ['permissions','access','controls','evidence','architecture','history'],
  audit: ['evidence','permissions','history','access','controls'],
  tabletop: ['workshop','quiz','poll','huddle','together'],
}

// Only read-only, public examples can match directly without a connected
// workspace. Exact matches take precedence over an unrelated random demo.
export const firstFor = {map:'map',diagram:'diagram',plan:'plan',workshop:'workshop',agents:'account',automate:'account',
  security:'library',audit:'library',tabletop:'library',course:'quiz'}
export const examples = {
  security: ['web-app-security-risks-2025','threat-modeling-as-a-team','threat-model-data-flow-diagram'],
  audit: ['soc-2-path-in-8-steps'],
  tabletop: ['ransomware-tabletop','incident-response'],
  agents: ['agents-on-your-canvas','how-mcp-works','mcp-in-10-minutes'],
  automate: ['agent-workflow-patterns'],
  workshop: ['running-a-team-retrospective','retro-formats-at-a-glance'],
  plan: ['a-sprint-one-page','okrs-vs-kpis'],
  diagram: ['c4-model-for-architecture'],
  course: ['retrieval-practice-in-10-minutes','formative-assessment-in-10-minutes','blooms-taxonomy-revised'],
}
export function preferences(input) {
  const { role, goal } = readInterests(input) || {}
  const primary = goal && goal !== 'explore' ? goal : focus[role]
  return {
    primary, declared: !!primary && primary === goal,
    matches: examples[primary] || [],
    score(id) {
      const rank = interests[primary]?.indexOf(id) ?? -1
      if (rank >= 0) return (primary === goal ? 66 : 34) - rank * 3
      return interests[focus[role]]?.includes(id) ? 16 : 0
    },
  }
}

// Subscribe/unsubscribe is a different operation. Only the signed-in account
// can read or change its own answers. The growth forget/delete path removes them.
export async function memberInterests({people,id,input}) {
  const match = { _id:id, probe:{ $ne:true }, 'steps.signup':{ $exists:true } }
  if (input === undefined) {
    const person = await people.findOne(match,{projection:{interests:1}})
    return person ? readInterests(person.interests) || {} : null
  }
  const interests = readInterests(input)
  if (!interests) return null
  const change = interests.role || interests.goal ? { $set:{interests} } : { $unset:{interests:''} }
  const result = await people.updateOne(match,change)
  return result.matchedCount ? interests : null
}
