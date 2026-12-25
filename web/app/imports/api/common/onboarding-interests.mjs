// Stable choices shared by signup, Profile, Growth and the campaign. No free text.
export const roles = Object.freeze({
  educator:'Educator or trainer', founder:'Founder or entrepreneur', manager:'Manager or team lead',
  product:'Product or project manager', developer:'Developer', engineer:'Engineer',
  designer:'Designer', marketing:'Marketing or sales', writer:'Writer', artist:'Artist or musician',
  research:'Researcher or scientist', security:'Security, risk or compliance',
  consultant:'Consultant', legal:'Legal professional', healthcare:'Healthcare professional',
  learner:'Independent learner', other:'Something else',
})
export const goals = Object.freeze({
  map:'Brainstorm or make mind maps', diagram:'Diagram systems and processes',
  plan:'Plan projects and timelines', present:'Create presentations',
  depth:'Make a 3D model or scene', studio:'Design posters and social graphics',
  graphic:'Design infographics', course:'Build courses or teach',
  workshop:'Run meetings and workshops', agents:'Work with AI agents',
  automate:'Automate work with recipes', security:'Review web and app security',
  audit:'Prepare for SOC 2 or audits', tabletop:'Run a tabletop exercise',
  explore:'Explore what’s possible',
})

export function readInterests(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.getPrototypeOf(value) !== Object.prototype ||
      Object.keys(value).some(k=>k !== 'role' && k !== 'goal')) return null
  const result = {}
  for (const [key, choices] of [['role',roles],['goal',goals]]) {
    if (!Object.hasOwn(value,key) || value[key] === '') continue
    if (typeof value[key] !== 'string' || !Object.hasOwn(choices,value[key])) return null
    result[key] = value[key]
  }
  return result
}

// Aggregate only. Each person contributes at most once to each question.
export function interestSummary(rows) {
  const counts = { role:{}, goal:{} }
  let answered = 0
  for (const row of rows) {
    const answer = readInterests(row.interests)
    if (!answer?.role && !answer?.goal) continue
    answered++
    for (const key of ['role','goal']) {
      const id = answer[key]
      if (id) counts[key][id] = (counts[key][id] || 0) + 1
    }
  }
  const list = (key,labels) => Object.entries(counts[key]).map(([id,n])=>({label:labels[id],n})).sort((a,b)=>b.n-a.n)
  return { signups:rows.length, answered, roles:list('role',roles), goals:list('goal',goals) }
}
