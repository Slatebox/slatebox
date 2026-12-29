// What a person reads when something went wrong: the server's reason, or the words an error was made with for them. What the canvas
// engine says of a plan ("Operation 1 width must be ...") and what the browser says of code are for whoever wrote it, never for them.
export const COULD_NOT = 'I couldn’t make that change. Try again, or say it another way.'
const FOR_US = ['OperationPlanError', 'TypeError', 'ReferenceError', 'RangeError', 'SyntaxError', 'ChunkLoadError']
const ofThePlan = (text) => /^Operation \d+ |imported module|module script failed|Cannot find module|Failed to fetch/i.test(text ?? '')

export function plainError(error, other = COULD_NOT) {
  const { reason, message, name } = error ?? {}
  if (reason) return ofThePlan(reason) ? other : reason
  return message && !FOR_US.includes(name) && !ofThePlan(message) ? message : other
}
