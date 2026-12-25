// Public illustrations only. No email links, tracking identifiers or saved answers.
const samples = {
  map:['duet-map','Organize a mind map with an agent'],
  diagram:['workflow-diagram','Trace a decision in a flowchart'],
  plan:['duet-plan','Move a deadline on a project timeline'],
  course:['duet-quiz','Turn a lesson into a knowledge check'],
  workshop:['workflow-workshop','Plan a workshop with an agent'],
  agents:['duet-account','Work with an agent on your own slate'],
  automate:['workflow-recipes','Try a repeatable workflow with an agent'],
  security:['workflow-kit-web-app-security-risks-2025','Review web app risks with an agent'],
  audit:['workflow-kit-soc-2-path-in-8-steps','Map the steps in SOC 2 preparation'],
  tabletop:['workflow-kit-ransomware-tabletop','A ransomware exercise'],
}

export function tipExample({goal,role}={}, {solids,design,infographics}={}) {
  let pair = Object.hasOwn(samples,goal) ? samples[goal] : null
  if (goal === 'present') pair = solids ? ['duet-branch-v2','A 3D slide reveal'] : ['duet-start','Build a first presentation']
  if (goal === 'graphic' && infographics) pair = ['duet-infographic','Turn numbers into an infographic']
  if (design && (goal==='studio' || !goal && ['designer','marketing'].includes(role)))
    pair = ['duet-studio-v2','An event poster']
  const [name,label] = pair || (solids ? ['duet-depth-v2','A stage plan in 3D'] : samples.map)
  return { label, path:'/tips/'+name+'.gif' }
}
