// "Play" on a change that waits for Keep: the presentation as it would be, over the slate as it would be. Nothing is saved, no
// agent is asked and nothing is counted. Whether it can be: conversation-preview.mjs canPlay. Pure, so node tests read it.
import { slateLayout } from '../../../api/common/slate-layout.mjs'
import { pagesInCopy } from './designPlay.mjs'
import { isTrivialLayout } from './presentationPlan.mjs'
import { pushInDeckRecord } from './presentationPushIns.mjs'
import { playableDeck } from './presentationBake.mjs'
import { wholeSteps } from './smallTalk.mjs'

const parsed = (json) => (typeof json === 'string' ? JSON.parse(json) : json)
const idOf = (node) => String(node?.options?.id)
const lineOf = (one) => one.id ?? one.childId

/** The slate ({ options, nodes }, or its JSON) with a waiting change on it (the draft's `canvas`: server/exec/conversation.mjs canvasOfWrites). */
export function slateWith(json, canvas) {
  const slate = structuredClone(parsed(json) ?? { nodes: [] })
  const { nodes = [], links = [], changed = [], gone = [], lines = [], background = null } = canvas ?? {}
  if (background) slate.options = { ...slate.options, containerStyle: background }
  const next = new Map(changed.map(({ options }) => [String(options.id), options])), out = new Set(gone.map(String))
  slate.nodes = (slate.nodes ?? []).filter((node) => !out.has(idOf(node))).map((node) => (next.has(idOf(node)) ? { ...node, options: { ...node.options, ...next.get(idOf(node)) } } : node)).concat(structuredClone(nodes))
  const by = new Map(slate.nodes.map((node) => [idOf(node), node]))
  const setLines = (id, turn) => { const node = by.get(String(id)); if (node) node.relationships = { ...node.relationships, associations: turn(node.relationships?.associations ?? []) } }
  for (const { parentId, id, childId, association } of lines) setLines(parentId, (all) => all.flatMap((one) => ((id == null ? one.childId === childId : one.id === id) ? (association ? [association] : []) : [one])))
  for (const { parentId, association } of links) setLines(parentId, (all) => [...all.filter((one) => lineOf(one) !== lineOf(association)), association])
  // (a line to a note that went has nowhere to go)
  for (const node of slate.nodes) if (node.relationships?.associations?.some(({ childId }) => !by.has(String(childId)))) setLines(idOf(node), (all) => all.filter(({ childId }) => by.has(String(childId))))
  return slate
}

/**
 * What the published player is handed (presentations.forPlayer's presentation): slides as pages, one by one; else the steps of
 * the presentation that is kept (`kept`), over the slate as it would be; else the steps Slatebox makes by rule. null: nothing to play.
 */
export function previewPlayRow({ slateJSON, canvas = null, kept = null, name = '' }) {
  const slate = canvas ? slateWith(slateJSON, canvas) : parsed(slateJSON)
  if (!slate?.nodes?.length) return null
  const row = { name: kept?.name || name, isPublic: true, isEmbedded: false, showNarrative: kept?.showNarrative ?? true, slateJSON: JSON.stringify(slate), background: slate.options?.containerStyle?.backgroundColor }
  const pages = pagesInCopy(slate)
  if (pages.length > 1) return { ...row, viewpoints: pages.map(({ nodeIds }) => ({ nodeIds, narrative: '', duration: 3500 })) }
  const own = kept && !kept.automatic && Array.isArray(kept.viewpoints) ? kept.viewpoints : null
  const { layout } = slateLayout(slate)
  const steps = own?.length ? own : isTrivialLayout(layout) ? [{ nodeIds: slate.nodes.map(idOf), narrative: '', duration: 3500 }] : pushInDeckRecord({ layout, name }).viewpoints
  const deck = playableDeck({ viewpoints: wholeSteps(steps), slateJSON: slate })
  // (what their own steps say stands over the stage, as where they present it: published-deck.mjs stepWords)
  return deck?.steps.length ? { ...row, viewpoints: deck.steps, deck, ...(own?.length && { stepWords: true }) } : null
}
