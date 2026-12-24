// The words around the lines a presentation is published without (LeftOutLines.jsx). Pure.
export const leftOutTitle = (lines) => (lines.length === 1 ? 'Publish without 1 line?' : `Publish without ${lines.length} lines?`)

const WHOLE = { name: "The presentation's name", description: "The presentation's description" }
/** What each line is called: "Step 3", or "Step 3, line 2" where one step has several. */
export function leftOutLabels(lines) {
  const of = (line) => WHOLE[line.what] ?? (Number.isInteger(line.step) ? `Step ${line.step + 1}` : 'Another line')
  const all = lines.map(of), seen = new Map()
  return all.map((label) => {
    if (all.filter((one) => one === label).length === 1) return label
    seen.set(label, (seen.get(label) ?? 0) + 1)
    return `${label}, line ${seen.get(label)}`
  })
}

/** The lines still open after a refusal: the ones shown stay in their places, and those whose new words give an answer away say so. */
export function leftOutAfter(before, refused) {
  if (!before?.length) return refused
  const again = new Set(refused.filter((one) => one.again).map((one) => one.line)), known = new Set(before.map((one) => one.line))
  return [...before.map(({ again: _was, ...one }) => (again.has(one.line) ? { ...one, again: true } : one)), ...refused.filter((one) => !known.has(one.line))]
}
