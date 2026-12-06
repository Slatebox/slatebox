// Ask Slatebox's course rows (My courses, owner 2026-12-05): "show my courses" and "continue my course", said in plain
// words, answer with the My courses card, which reads courses.myCourses: the same action the /courses/mine page, exec,
// MCP (get_my_courses), /api/v1 and the CLI call. Rows as chat-intents/index.mjs reads them. Pure: no Meteor, no React.
import { myCoursesReply } from '../learn/my-courses.mjs'

// never "class": My classes is the Classes page (pages/Classes.jsx), not My courses
const COURSE = '(?:course|courses|learning|lessons?)'
// "my courses", "show my courses", "what courses am I taking", "courses I'm taking", "open my learning"
const LIST = [
  new RegExp(`^(?:(?:show|open|see|view|list|find|get)\\s+(?:me\\s+)?)?(?:all\\s+)?my\\s+${COURSE}$`, 'i'),
  new RegExp(`^(?:which|what)\\s+${COURSE}\\s+(?:am\\s+i|i'm|im)\\s+(?:taking|doing|enrolled\\s+in)$`, 'i'),
  new RegExp(`^(?:the\\s+)?${COURSE}\\s+(?:i'm|i\\s+am|im)\\s+(?:taking|doing)$`, 'i'),
  /^(?:show|open|go\s+to)\s+(?:the\s+)?my\s+courses\s+page$/i,
]
// "continue my course", "resume my last course", "pick up my course", "keep going with my course", "where was I in my course"
const CONTINUE = [
  new RegExp(`^(?:continue|resume|pick\\s+up|keep\\s+going\\s+(?:with|on)|carry\\s+on\\s+(?:with)?|get\\s+back\\s+to|go\\s+back\\s+to)\\s+(?:with\\s+)?(?:my|the)\\s+(?:last\\s+|current\\s+)?${COURSE}(?:\\s+where\\s+i\\s+left\\s+off)?$`, 'i'),
  new RegExp(`^where\\s+(?:was|am)\\s+i\\s+in\\s+my\\s+${COURSE}$`, 'i'),
  /^continue\s+(?:where\s+i\s+left\s+off|learning)$/i,
]

const any = (patterns, text) => patterns.some((re) => re.test(text))

export const COURSES_ROWS = Object.freeze([
  Object.freeze({
    intent: 'courses.continue',
    match: (text) => (any(CONTINUE, text) ? { args: { mode: 'continue' } } : null),
    actionId: 'courses.myCourses',
    card: 'my-courses',
    mcpTool: 'get_my_courses',
    reply: () => 'Here is the course you were taking.',
  }),
  Object.freeze({
    intent: 'courses.mine',
    match: (text) => (any(LIST, text) ? { args: { mode: 'list' } } : null),
    actionId: 'courses.myCourses',
    card: 'my-courses',
    mcpTool: 'get_my_courses',
    reply: () => 'Here are your courses.',
  }),
])

export { myCoursesReply }
