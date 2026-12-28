// The first run for a teacher (/teach): one screen, three starts, each landing in a working example in seconds.
// Shown when a school email is confirmed (/education/verify), from Profile › Education once verified, and to
// anyone who opens /teach. Pure data and reading, so the page, the server method and the tests share it.
//   poll    a slate with a live poll on it; the room opens on arrival (?phones=1): a QR code and a short code
//   lesson  a lesson slate: warm-up, the big idea, practice, an exit ticket (a 1 to 5 rating on the phones)
//   course  the course builder (/courses/new), where the agent drafts the outline with them: the course's project is
//           made when they keep its first steps, never before (owner 2026-12-07: no empty course projects left behind)
// Copy rules: plain words, US spelling, "agent" not "AI", no pay words (the education pages carry none).

export const EDUCATOR_START_PATH = '/teach'

/** The three starts, in the order the screen shows them. */
export const EDUCATOR_STARTS = Object.freeze([
  Object.freeze({ id: 'poll', title: 'Run a live poll with your class', line: 'Students join by phone with a QR code or a short code. No app, no sign-up.', cta: 'Start a poll', busy: 'Opening your poll…' }),
  Object.freeze({ id: 'lesson', title: 'Build a lesson slate', line: 'A warm-up, the big idea, practice together and an exit ticket, ready to make your own.', cta: 'Build a lesson', busy: 'Building your lesson…' }),
  Object.freeze({ id: 'course', title: 'Make a course', line: 'Lessons with a knowledge check after each, in order. The agent drafts the outline with you.', cta: 'Make a course', busy: 'Making your course…' }),
])

/** The starts that make a slate (educatorStart.create); a course is built in the course builder instead. */
export const SLATE_STARTS = Object.freeze(['poll', 'lesson'])
export const startOf = (id) => EDUCATOR_STARTS.find((start) => start.id === id) ?? null

/** Each slate start's name, what Ask Slatebox says first beside it and, for the lesson, the steps it draws. */
export const START_SLATES = Object.freeze({
  poll: Object.freeze({
    title: 'Class poll',
    says: ['Students scan the QR code, or go to app.slatebox.com/j and type the code.', 'Tap the code at the bottom left, then Open. Reveal results puts the answers on the slate.'],
  }),
  lesson: Object.freeze({
    title: 'Lesson plan',
    steps: 'Warm-up question → Teach the big idea → Try it together → Exit ticket',
    says: ['Rename each step for your lesson, or ask Slatebox to fill it in for your topic.', 'Present ▾ › Let people join, and the exit ticket asks every phone for a 1 to 5 rating.'],
  }),
})

/** Ask Slatebox's first words on a start's slate, or null. rooms: whether Join by phone is on here (off, nothing about phones). */
export function educatorWords(started, { rooms = true } = {}) {
  const says = Object.hasOwn(START_SLATES, started?.start ?? '') ? START_SLATES[started.start].says : []
  return says.filter((line) => rooms || !/phone|QR/i.test(line)).join(' ') || null
}

/** The question each slate start asks the room (rooms.ask: kind and what every phone sees). */
export const START_ASKS = Object.freeze({
  poll: Object.freeze({ kind: 'poll', publicPart: Object.freeze({ question: 'How sure do you feel about today’s topic?', options: Object.freeze(['Very sure', 'Mostly sure', 'A little unsure', 'Lost']), multi: false }) }),
  lesson: Object.freeze({ kind: 'rating', publicPart: Object.freeze({ question: 'Exit ticket: how well do you understand today’s idea?', low: 'Not yet', high: 'I could teach it' }) }),
})

/** Where the course start goes: the course builder, which makes the project once the first steps are kept. */
export const START_COURSE_PATH = '/courses/new'

/** Where a slate start lands: the poll opens its room on arrival (CanvasToolbar reads ?phones=1 once). */
export const startSlatePath = (id, shareId) => `/canvas/${shareId}${id === 'poll' ? '?phones=1' : ''}`

/** Whether a canvas address asks to open Join by phone on arrival. */
export const opensRoomOnArrival = (search) => new URLSearchParams(search || '').get('phones') === '1'
