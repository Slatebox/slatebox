// Ask Slatebox's Classes row (conductor 11 walk, 2026-12-06): "show my classes", "open my classes", "what classes am I
// teaching", said in plain words, answer with the Classes card, which reads classes.list (the same read the Classes
// page, exec, MCP list_classes, /api/v1 and the CLI make) and opens the Classes page (pages/Classes.jsx). Before this,
// "show my classes" matched nothing here and went on to the drawing model (a board's laneChat, then a preview).
// "class" is never My courses (courses.mjs): a class is a teacher's roster, a course is something to learn.
// Narrow on purpose: the whole message must ask for the list, so "draw a mind map of my classes at school" stays a
// drawing. Pure: no Meteor, no React.

export const CLASSES_PATH = '/classes'

const CLASSES = '(?:class|classes|class\\s+list|classroom|classrooms)'
// "my classes", "show my classes", "open my classes", "go to my classes", "show me all my classes", "list my classes"
const LIST = Object.freeze([
  new RegExp(`^(?:(?:show|open|see|view|list|find|get|go\\s+to|take\\s+me\\s+to|bring\\s+up|pull\\s+up)\\s+(?:me\\s+)?)?(?:all\\s+(?:of\\s+)?)?my\\s+${CLASSES}$`, 'i'),
  // "open Classes", "go to classes", "open the classes page"
  /^(?:open|show|go\s+to|take\s+me\s+to)\s+(?:the\s+)?(?:my\s+)?classes(?:\s+page)?$/i,
  // "what classes am I teaching", "which classes do I teach", "what classes am I taking", "what classes am I in"
  new RegExp(`^(?:which|what)\\s+${CLASSES}\\s+(?:am\\s+i|i'm|im|do\\s+i)\\s+(?:teaching|teach|taking|take|in|enrolled\\s+in)$`, 'i'),
  // "the classes I teach", "classes I'm teaching"
  new RegExp(`^(?:the\\s+)?${CLASSES}\\s+(?:i'm|i\\s+am|im|i)\\s+(?:teaching|teach|taking|take|in)$`, 'i'),
])

/** A message asking to see the person's classes → true. */
export function matchClasses(text) {
  const words = String(text ?? '').trim()
  return Boolean(words) && LIST.some((pattern) => pattern.test(words))
}

/** The card's words for a classes.list answer: { classes, student }. */
export function classesReply(view) {
  const classes = Array.isArray(view?.classes) ? view.classes.filter((c) => c && !c.archived) : []
  if (!classes.length) return view?.student ? 'You are not in a class yet.' : 'You have no classes yet. Add one on the Classes page.'
  return classes.length === 1 ? 'Here is your class.' : `Here are your ${classes.length} classes.`
}

/**
 * A class's line on the card: its name, its period only when the name does not already carry it (a class's name is
 * classProjectName's "Biology · P3" or "Biology · Period 3", so "Biology · P3 · 3" said the period twice), its students
 * for a teacher, and Last term.
 */
export function classCardLine(c) {
  const name = String(c?.name || c?.title || 'Class').trim()
  const period = String(c?.period ?? '').trim()
  const key = (text) => ` ${String(text).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `
  const said = period && [period, /^\d+$/.test(period) ? `P${period}` : null, /^\d+$/.test(period) ? `Period ${period}` : null]
    .filter(Boolean).some((form) => key(name).includes(key(form)))
  const parts = [name]
  if (period && !said) parts.push(period)
  if (c?.teacher !== false && Number.isInteger(c?.studentCount)) parts.push(`${c.studentCount} ${c.studentCount === 1 ? 'student' : 'students'}`)
  if (c?.lastTerm) parts.push('Last term')
  return parts.join(' · ')
}

export const CLASSES_ROWS = Object.freeze([
  Object.freeze({
    intent: 'classes.mine',
    match: (text) => (matchClasses(text) ? { args: {} } : null),
    actionId: 'classes.list',
    card: 'classes',
    mcpTool: 'list_classes',
    // the card says how many ("Here is your class." / "Here are your 3 classes."), so the chat line never counts
    reply: () => 'Here is what is on your Classes page.',
  }),
])
