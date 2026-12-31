// A finished design picked on "What should we make?", as the slate it opens: its pages with the person's own words on them
// (imports/api/common/make/starters.mjs), the same ones the page showed. A finished page out of the gallery (design/ready/gallery.mjs)
// opens the same way: as it was shown, every word on it a sample, or in the words typed so far. No agent and nothing counted. Pure: no Meteor.
import { applyPlanToJSON } from 'slateboxjs/operations'
import { loadContent } from 'slateboxjs/design'
import { isStarter, loadStarter, pagedPlans, startersFit, toldOf, wordStarter } from '../imports/api/common/make/starters.mjs'

export async function designSlateContent({ make, starter: name, text = '', paper = null, now = new Date(), onRecord = null }) {
  if (/^[a-z]+\/[a-z0-9-]+$/.test(name)) return pageContent({ make, template: name, text, paper, now, onRecord })
  if (!isStarter(make, name)) throw new Error('Pick one of the designs, or say it in your own words.')
  const [starter] = await Promise.all([loadStarter(name), loadContent()])
  const one = wordStarter(starter, make, startersFit(make, text, now).said)
  const { plans, open } = pagedPlans(one.starter, { first: one.page })
  let slate = { options: { name: starter.title, description: '' }, nodes: [] }
  for (const plan of plans) slate = applyPlanToJSON(slate, plan, { userMessage: `Put ${starter.title} on the slate as its background and words`, requireMatches: true }).slate
  return { options: { ...slate.options, name: one.called, openOn: open, made: { make, starter: name, ...(one.filled && { text: String(text).trim(), ...one.keep }), told: toldOf(one) } }, nodes: slate.nodes, nativeCanvasDrawing: true }
}

/** onRecord({ pageId, record }): what the page was made of, for whoever keeps the slate (design/ready/records.mjs); it is no part of the slate. */
async function pageContent({ make, template, text, paper, now, onRecord }) {
  const { isTemplate, pageOf, putOn, toldOf: saidOn } = await import('./design/ready/gallery.mjs')
  if (!isTemplate(template)) throw new Error('Pick one of the pages, or say it in your own words.')
  const said = String(text).trim(), made = await pageOf({ template, words: said, kind: make, paper, now }), { plans, open, record } = putOn(made, { x: 0, y: 0, id: 'page' })
  const { name } = made.facts
  let slate = { options: { name, description: '' }, nodes: [] }
  for (const plan of plans) slate = applyPlanToJSON(slate, plan, { userMessage: `Put ${name} on the slate as its background and words`, requireMatches: true }).slate
  onRecord?.({ pageId: open, record })
  return { options: { ...slate.options, name: made.example ? name : titleOf(record.content) ?? name, openOn: open, made: { make, template, ...(said && { text: said }), told: saidOn(made) } }, nodes: slate.nodes, nativeCanvasDrawing: true }
}
const titleOf = (content) => [content.name, content.title, content.host, content.front, content.who].find((one) => typeof one === 'string' && one)?.slice(0, 80)
