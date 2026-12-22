// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// deps.layOutDiagram of the actions slates.importMermaid and slates.importDiagram: a large diagram laid out (diagram-reader.mjs) in a process of
// its own, so everyone else is answered while it is. A small one is laid out where it was asked for: that is done
// before a process has started.
import { MermaidError, tooLarge } from '../../imports/api/common/mermaid/errors.mjs'
import { fonts, placed } from './engine-answers.mjs'
import { READING, ReadingError, readApart } from './readings.mjs'
import { createTurns } from './turns.mjs'

// a person waits for this one. (its answer is every note and line of a slate)
const LIMITS = Object.freeze({ ...READING, hardMs: 90000, cpuSeconds: 100, waitMs: 60000, roomMs: 5000, answerBytes: 16 * 1024 * 1024 })
// (turns of its own: a diagram does not wait for someone's repository)
const diagramTurns = Object.freeze({ working: createTurns({ most: 2, perPerson: 1 }), living: createTurns({ most: 2, perPerson: 1 }) })

/** Notes, lines and frames a diagram may have together and still be laid out where it was asked for (some 50 ms at most). */
export const SMALL_DIAGRAM = 120
/** Whether a diagram (parseMermaid's) is larger than that. A mind map, a plan or a board holds no lines to lay out. */
export const isLarge = (model) => [model.nodes, model.edges, model.subgraphs].reduce((sum, list) => sum + (list?.length ?? 0), 0) > SMALL_DIAGRAM

/** program() → the bundle's text. → (job: diagram-reader.mjs plansOf's, { person }) → what diagramPlans returns, or its MermaidError */
export function createDiagramReader({ program, limits = LIMITS, turns = diagramTurns, ...apart }) {
  return async ({ source, options, sync }, { person } = {}) => {
    const job = { source, options, fonts, ...(sync && { sync: { ...sync, current: { nodes: placed(sync.current.nodes) } } }) }
    try {
      return await readApart(`globalThis.readingJob=${JSON.stringify(job)};\n${await program()}`, { person, limits, turns, good: (value) => Array.isArray(value?.plans), ...apart })
    } catch (error) {
      if (`${error?.code}`.startsWith('mermaid_')) throw new MermaidError(error.code, error.message, error.more?.details)
      if (!(error instanceof ReadingError)) throw error
      if (error.status === 422) throw tooLarge('This diagram takes too long to lay out. Split it into smaller diagrams.')
      throw new ReadingError(error.code, error.status, 'This diagram could not be laid out right now. Try again in a few minutes.', error)
    }
  }
}
