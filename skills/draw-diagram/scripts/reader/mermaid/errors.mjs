// What a Mermaid reading refuses, and the limits it checks while reading: shared by every reader
// (parse.mjs for flowcharts, mind maps and Gantt charts; kinds.mjs for the other kinds).

export const MERMAID_MAX_LENGTH = 100000
/** The longest line of a diagram that is read a line at a time (every kind but a flowchart, which may be one long line). */
export const MERMAID_LINE = 20000

// What one import may draw: a slate's own limits (notes per slate and connectors per slate in
// the engine's write contract), and how deep frames may sit inside frames. Checked while
// reading, before any layout, so a short text that names every pair (A & B --> C & D) or nests
// without end is refused in moments, not after millions of lines are made.
export const MERMAID_LIMITS = Object.freeze({ notes: 1000, lines: 5000, depth: 50 })

export class MermaidError extends Error {
  constructor(code, message, details) {
    super(message)
    this.name = 'MermaidError'
    this.code = code
    // The text is fine but cannot be drawn (another kind of diagram), or the slate cannot be written so: 422.
    this.status = code === 'mermaid_invalid' ? 400 : 422
    if (details) this.details = details
  }
}

const amount = (n) => n.toLocaleString('en-US')

/** Refused for its size: the text is fine, but a slate cannot hold what it draws (422). */
export const tooLarge = (message) => new MermaidError('mermaid_too_large', message)
export const tooManyNotes = () =>
  tooLarge(`This diagram draws more than ${amount(MERMAID_LIMITS.notes)} notes (each subgraph or section is a frame, and counts as one); a slate holds up to ${amount(MERMAID_LIMITS.notes)}. Split it into smaller diagrams.`)
export const tooManyLines = () =>
  tooLarge(`This diagram draws more than ${amount(MERMAID_LIMITS.lines)} lines (A & B --> C & D draws one line for every pair); a slate holds up to ${amount(MERMAID_LIMITS.lines)}. Split it into smaller diagrams.`)
export const tooDeep = () =>
  tooLarge(`Blocks here sit more than ${MERMAID_LIMITS.depth} deep, one inside another; Slatebox draws frames up to ${MERMAID_LIMITS.depth} deep.`)

export const invalid = (message, line) =>
  new MermaidError('mermaid_invalid', line ? `Line ${line}: ${message}` : message, line ? { line } : undefined)
