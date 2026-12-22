// What the component view (views.mjs componentView) draws of a repository's files: the services the architecture
// extractors find, and the connections between them. No drawing and no engine here: the server runs it in a process of
// its own (server/apart/component-reader.mjs).
import { buildModel, scanFiles } from '../architecture/model.mjs'

export const COMPONENT_LIMITS = Object.freeze({ parts: 200, flows: 600 })

/** files: [[path, text]]. → { services, serviceEdges }, no more of them than the view draws */
export function modelOfFiles(files, { repo = null } = {}) {
  const { facts, context } = scanFiles(files)
  const model = buildModel({ repo: repo || 'repository', facts, context })
  const services = model.services.slice(0, COMPONENT_LIMITS.parts)
  const known = new Set(services.map((s) => s.key))
  const drawn = new Set()
  const serviceEdges = []
  for (const e of model.serviceEdges) {
    const line = `${e.from}\u0000${e.to}`
    if (serviceEdges.length >= COMPONENT_LIMITS.flows || !known.has(e.from) || !known.has(e.to) || e.from === e.to || drawn.has(line)) continue
    drawn.add(line)
    serviceEdges.push(e)
  }
  return { services, serviceEdges }
}
