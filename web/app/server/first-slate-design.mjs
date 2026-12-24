// A finished design picked on "What should we make?", as the slate it opens: its pages with the person's own words on them
// (imports/api/common/make/starters.mjs), the same ones the page showed. No agent and nothing counted. Pure: no Meteor.
import { applyPlanToJSON } from 'slateboxjs/operations'
import { loadContent } from 'slateboxjs/design'
import { isStarter, loadStarter, pagedPlans, startersFit, toldOf, wordStarter } from '../imports/api/common/make/starters.mjs'

export async function designSlateContent({ make, starter: name, text = '', now = new Date() }) {
  if (!isStarter(make, name)) throw new Error('Pick one of the designs, or say it in your own words.')
  const [starter] = await Promise.all([loadStarter(name), loadContent()])
  const one = wordStarter(starter, make, startersFit(make, text, now).said)
  const { plans, open } = pagedPlans(one.starter, { first: one.page })
  let slate = { options: { name: starter.title, description: '' }, nodes: [] }
  for (const plan of plans) slate = applyPlanToJSON(slate, plan, { userMessage: `Put ${starter.title} on the slate as its background and words`, requireMatches: true }).slate
  return { options: { ...slate.options, name: one.called, openOn: open, made: { make, starter: name, ...(one.filled && { text: String(text).trim().slice(0, 1200) }), told: toldOf(one) } }, nodes: slate.nodes, nativeCanvasDrawing: true }
}
