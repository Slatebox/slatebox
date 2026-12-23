// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// deps.layOutDiagram of the actions slates.importMermaid and slates.importDiagram: a large diagram laid out
// (diagram-reader.mjs) in a process of its own, so everyone else is answered while it is. A small one is laid out where it
// was asked for: that is done before a process has started.
import { MermaidError, tooLarge } from '../../imports/api/common/mermaid/errors.mjs'
import { fonts, placed } from './engine-answers.mjs'
import { READING, ReadingError, readApart } from './readings.mjs'
import { createTurns } from './turns.mjs'

// a person waits for this one, and what waits holds a slate. (its answer is every note and line of a slate)
// roomMs: pictures go first, and leave no memory for others meanwhile (readings.mjs freeMb), so it waits longer than they
// take; one they ended begins again within that time
const LIMITS = Object.freeze({ ...READING, hardMs: 90000, cpuSeconds: 100, waitMs: 60000, roomMs: 30000, answerBytes: 16 * 1024 * 1024, queue: Object.freeze({ most: 20, perPerson: 3 }) })
// (turns of its own: a diagram does not wait for someone's repository)
const diagramTurns = Object.freeze({ working: createTurns({ most: 2, perPerson: 1 }), living: createTurns({ most: 2, perPerson: 1 }) })

/** Notes, lines and frames a diagram may have together and still be laid out where it was asked for (some 50 ms at most). */
export const SMALL_DIAGRAM = 120
const followed = (tasks) => (tasks || []).reduce((sum, task) => sum + (task.after?.length ?? 0), 0)
/**
 * Whether a diagram (parseMermaid's) is larger than that: a plan's tasks are its notes, its sections its frames, and each
 * task that follows another is a line. A mind map's own lines and a board's cards need no laying out, the lines across a
 * mind map do.
 */
export const isLarge = (model) => [model.nodes, model.edges, model.subgraphs, model.tasks, model.sections, model.relations].reduce((sum, list) => sum + (list?.length ?? 0), followed(model.tasks)) > SMALL_DIAGRAM

/** program() → the bundle's text. → (job: diagram-reader.mjs plansOf's, { person, plan: whether it is a Gantt chart }) → what diagramPlans returns, or its MermaidError */
export function createDiagramReader({ program, limits = LIMITS, turns = diagramTurns, ...apart }) {
  return async ({ source, options, sync }, { person, plan = false } = {}) => {
    const what = plan ? 'plan' : 'diagram'
    const job = () => ({ source, options, fonts, ...(sync && { sync: { ...sync, current: { nodes: placed(sync.current.nodes) } } }) })
    const began = Date.now()
    const leftMs = () => Math.max(0, limits.roomMs - (Date.now() - began))
    const layOut = () => readApart(async () => `globalThis.readingJob=${JSON.stringify(job())};\n${await program()}`, { person, limits: { ...limits, roomMs: leftMs() }, turns, good: (value) => Array.isArray(value?.plans), ...apart })
      .catch((error) => {
        if (error?.code !== 'reading_no_room' || !leftMs()) throw error
        return layOut()
      })
    try {
      return await layOut()
    } catch (error) {
      if (`${error?.code}`.startsWith('mermaid_')) throw new MermaidError(error.code, error.message, error.more?.details)
      if (!(error instanceof ReadingError)) throw error
      if (error.status === 422) throw tooLarge(`This ${what} takes too long to lay out. Split it into smaller ${what}s.`)
      throw new ReadingError(error.code, error.status, `This ${what} could not be laid out right now. Try again in a few minutes.`, error)
    }
  }
}
