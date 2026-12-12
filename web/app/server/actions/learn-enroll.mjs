// Taking a library course in the guided course player (Slatebox Learn v2), on every surface: the player (Meteor
// methods over DDP), /api/v1, exec scripts, the MCP tools and the CLI. The rules are in server/learn/enrollments.mjs.
//   learn.enroll          start (or pick up) a library course: an enrollment, never a copy
//   learn.course          the course as you take it: the script, your place, your progress, your own answers
//   learn.courseStep      you opened or left a step or stop: your place to resume on any device (and the camera when
//                         you left exploring); the server times the step (lessons read, the overview's last slide)
//   learn.respond         your answer to a question in the course (polls, scales, predictions, checks, reflections,
//                         era checks graded on the server); with a componentId, your answer to a smart component on
//                         the course slate, graded on the server, its reveal or explanation released only then
//   learn.tally           how the class answered a poll or scale on the course slate: counts by column, never who
//   learn.courseResults   the course's owner: per step and per question totals, each learner under a label
//   learn.myEnrollments   the library courses you are taking ("My learning")
// Copy course (library.fork) stays the way to make a course of your own to edit.
import { defineAction } from './registry.mjs'
import { problem } from './errors.mjs'
import { certificateHeldOutput } from './learn-courses.mjs'

const TOOLSET = 'learning'
const enrollmentsOf = (deps) => {
  if (!deps.learn?.enrollments) throw problem(501, 'not_available', 'Courses are not available on this server.')
  return deps.learn.enrollments
}
const asProblem = (error) => (error?.name === 'LearnError'
  ? problem(error.status, error.code, error.message, error.details && { details: error.details, ...(error.details.retryAfter && { retryAfter: error.details.retryAfter }) })
  : error)
const run = async (fn) => {
  try { return await fn() } catch (error) { throw asProblem(error) }
}

const itemIdInput = { type: 'string', minLength: 1, maxLength: 128, pattern: '^[A-Za-z0-9][A-Za-z0-9_-]*$', description: 'The library course: its item id or its slug (such as ai-2010-2026).' }
const componentIdInput = { type: 'string', minLength: 1, maxLength: 128, pattern: '^[A-Za-z0-9][A-Za-z0-9_:.-]*$', description: 'A smart component on the course slate: its board id.' }
// A script step, or a later question of a multi-question check as the course compiler names it ('<stepId>~q2',
// course-compile.mjs): exactly '~q' and a number, nothing looser.
const stepIdInput = { type: 'string', minLength: 1, maxLength: 64, pattern: '^[A-Za-z0-9][A-Za-z0-9_-]*(~q[1-9][0-9]{0,2})?$', description: 'A step of the course script, or a later question of a multi-question check (<stepId>~q2).' }
// a stop of a course slate's tour: a script step, or one of the compiler's own ('~overview', 'ch-era-1~frame')
const stopIdInput = { type: 'string', minLength: 1, maxLength: 96, pattern: '^[A-Za-z0-9~][A-Za-z0-9_~-]*$', description: 'A stop of the course slate\'s tour: a script step, or a stop the course slate adds (such as ~overview or ch-era-1~frame).' }
const boxInput = {
  type: 'object', description: 'A box on the slate, in slate units.',
  properties: { x: { type: 'number' }, y: { type: 'number' }, width: { type: 'number', exclusiveMinimum: 0 }, height: { type: 'number', exclusiveMinimum: 0 } },
  required: ['x', 'y', 'width', 'height'], additionalProperties: false,
}
const camInput = {
  type: ['object', 'null'],
  description: 'Where the camera was when you left while exploring (null: the stop\'s own framing): the course slate and the box of it on screen.',
  properties: { slateKey: { type: ['string', 'null'], maxLength: 128 }, viewbox: boxInput },
  required: ['viewbox'], additionalProperties: false,
}
const camOutput = { type: ['object', 'null'], properties: { slateKey: { type: ['string', 'null'] }, viewbox: { type: 'object' } } }
// a beat of a stop (camera journeys on a course slate): 'walk', 'inspect', 'context'...; none is the stop's own framing
const beatInput = { type: ['string', 'null'], minLength: 1, maxLength: 48, pattern: '^[A-Za-z0-9][A-Za-z0-9_-]*$', description: 'The beat of the stop the camera rested on (a course slate with camera journeys: a pan, a push into a paper, a pull back), so you resume on that very beat; null or absent for the stop\'s own framing.' }
const runInput = { type: 'string', enum: ['quick', 'full'], description: 'Which run you are playing: quick (the quick run, ?run=quick) or full (the full course). Kept on your enrollment: an enrollment started in the quick run stays quick and is marked full once you go on in the full course. Leave it out to change nothing.' }
const placeOutput = {
  type: ['object', 'null'],
  description: 'Where you left off, as Continue names it: the stop, its place in the course, its era and what it is.',
  properties: { stopId: { type: 'string' }, index: { type: 'integer' }, of: { type: 'integer' }, era: { type: ['object', 'null'] }, stop: { type: 'string' }, text: { type: 'string' } },
}
const finishOutput = {
  type: ['object', 'null'],
  description: 'How far the nearest finish is from where you left off: the stops left, counted as you count them (a knowledge check is one stop), the finale included, and which run that is (quick: the quick run you were taking; full: the full course).',
  properties: { left: { type: 'integer' }, run: { type: 'string', enum: ['quick', 'full'] }, quickDone: { type: 'boolean', description: 'You finished the quick run: the stops left are the full course\'s, from the first one the badge needs.' }, next: { type: 'string', description: 'After the quick run: the stop the full course goes on at, by name.' } },
}
const progressOutput = {
  type: 'object',
  description: 'Your progress: required steps done, the next one, and the certificate once earned.',
  properties: {
    done: { type: 'integer' }, required: { type: 'integer' }, percent: { type: 'integer' }, complete: { type: 'boolean' }, next: { type: ['string', 'null'] },
    credentialId: { type: ['string', 'null'] }, credential: { type: ['object', 'null'] }, certificateHeld: certificateHeldOutput, steps: { type: 'array', items: { type: 'object' } },
  },
  required: ['done', 'required', 'percent', 'complete'],
}
const stateOutput = {
  type: 'object',
  properties: {
    item: { type: 'object', properties: { id: { type: 'string' }, slug: { type: 'string' }, title: { type: 'string' }, license: { type: 'string' } }, required: ['id', 'slug', 'title'] },
    enrollment: {
      type: 'object',
      properties: {
        id: { type: 'string' }, version: { type: 'integer', description: 'The published version you take.' }, latestVersion: { type: 'integer' },
        at: { type: ['string', 'null'], description: 'The step or stop you were last on (resume here, on any device).' },
        atStep: { type: ['string', 'null'], description: 'The script step that place stands for.' }, cam: camOutput, place: placeOutput, finish: finishOutput,
        startedAt: { type: ['string', 'null'] }, completedAt: { type: ['string', 'null'] },
        migratedFrom: { type: 'array', items: { type: 'string' }, description: 'Projects made by the older Start course whose progress came over.' },
        seen: { type: 'array', items: { type: 'string' } }, playUrl: { type: ['string', 'null'] },
      },
      required: ['id', 'version', 'at'],
    },
    course: { type: 'object', description: 'The course record: title, minutes, badge, pass mark and path.' },
    script: { type: 'object', description: 'What the player plays: eras and steps (course-script v1). No answer keys.' },
    progress: progressOutput,
    answers: { type: 'object', description: 'Your own answers by interaction id (with the reveal or explanation once answered).' },
    components: { type: 'object', description: 'Your own answers to the smart components on the course slate, by componentId: your placements or words, whether right, and what was released to you once you answered.' },
    assessments: { type: 'object', description: 'The badge checks (each era check), by path step: passed, attempts used and left of the attempts a window allows (of), locked and retryAt while in the cool-off after the last failed attempt, the pass mark and the cool-off hours. Nothing about your answers.' },
    recall: { type: ['object', 'null'], description: 'Your quick recalls for this course (courses.recall): rounds at 3 and 10 days, each question naming its check board on the course slate, the one due now, when the next comes due. Null before you answer a check.' },
    rating: { type: 'object', description: 'mine: your "Was this worth your time?" (1 to 5) or null; canRate: false on your own course (its author never rates it); course: the course\'s mean and count once rated (the finale\'s rating board, or courses.rate).' },
    next: { type: ['object', 'null'], description: 'The next course to take, shown on the finale: same topic, 15 minutes or less, one you have not started ({ id, slug, title, minutes, topic }), or null.' },
  },
  required: ['item', 'enrollment', 'course', 'script', 'progress', 'answers'],
}
const off = { off: 'a learner\'s own place and answers in a course: kept to themselves', agentWrite: false }

export const learnEnroll = defineAction({
  id: 'learn.enroll',
  title: 'Start a library course',
  description:
    'Start a course from the library, or pick it up where you left off: an enrollment tied to the course\'s published version, taken in the guided course player. Nothing is copied: the course\'s slates stay read-only, and your progress, answers and badge are your own records. latest: true moves you to the latest published version. To make a course of your own to change, copy it instead (library.fork). Guests may enroll; their progress comes with them when they sign up.',
  toolset: TOOLSET,
  kind: 'write',
  scope: 'projects:read',
  principals: ['person', 'guest', 'agent'],
  changesNoSlate: true,
  idempotent: true,
  idempotency: 'optional',
  replay: 'rerun',
  successStatus: 200,
  mounts: { ddp: true, http: { method: 'POST', path: '/learning/courses/{itemId}/enroll', operationId: 'enrollInCourse' } },
  input: { type: 'object', properties: { itemId: itemIdInput, latest: { type: 'boolean', default: false, description: 'Move to the latest published version.' }, run: runInput }, required: ['itemId'], additionalProperties: false },
  output: stateOutput,
  audit: off,
  tool: { name: 'enroll_in_course', title: 'Start a library course', description: 'Start or resume a library course in the guided player. No copy is made; progress and answers are your own.' },
  handler: (principal, input, { deps }) => run(() => enrollmentsOf(deps).enroll(principal, input)),
})

export const learnCourse = defineAction({
  id: 'learn.course',
  title: 'A course you are taking',
  description: 'A library course as you take it: the script the player plays (chapters, exhibits with their cited papers and videos, questions), the step you were on, your progress and your own answers. Refused with not_enrolled before learn.enroll.',
  toolset: TOOLSET,
  kind: 'read',
  scope: 'projects:read',
  principals: ['person', 'guest', 'agent'],
  mounts: { ddp: true, http: { method: 'GET', path: '/learning/courses/{itemId}', operationId: 'getEnrolledCourse' } },
  input: { type: 'object', properties: { itemId: itemIdInput }, required: ['itemId'], additionalProperties: false },
  output: stateOutput,
  tool: { name: 'get_enrolled_course', title: 'Read a course you are taking', description: 'Read a library course you are enrolled in: its script, your place, progress and answers.' },
  handler: (principal, input, { deps }) => run(() => enrollmentsOf(deps).state(principal, input)),
})

export const learnCourseStep = defineAction({
  id: 'learn.courseStep',
  title: 'Open or leave a course step',
  description: 'Tell the course you opened a step of its script or a stop of its course slate (event open: it becomes where you resume, on any device, guest or signed in), is still on it (stay: the player sends it while the stop is on screen, so the time counts) or left it (leave: your place stays). stepId is the script step (or the stop itself when it stands for none, such as ~overview); stopId the stop of the course slate\'s tour you are at; cam the camera when you left while exploring; beat the beat of that stop the camera rested on (a course slate with camera journeys). Time on a step is counted on the server\'s clock; a lesson is read once its stops have had 20 seconds in all, and the overview\'s last chapter finishes its deck. Answers your progress.',
  toolset: TOOLSET,
  kind: 'write',
  scope: 'projects:read',
  principals: ['person', 'guest', 'agent'],
  changesNoSlate: true,
  idempotency: 'optional',
  replay: 'rerun',
  successStatus: 200,
  mounts: { ddp: true, http: { method: 'POST', path: '/learning/courses/{itemId}/steps/{stepId}', operationId: 'markCourseStep' } },
  input: {
    type: 'object',
    properties: { itemId: itemIdInput, stepId: { ...stopIdInput, description: 'The script step you opened or left (or the stop itself when it stands for no step, such as ~overview).' }, stopId: stopIdInput, cam: camInput, beat: beatInput, event: { type: 'string', enum: ['open', 'stay', 'leave'], default: 'open' }, run: runInput },
    required: ['itemId', 'stepId'], additionalProperties: false,
  },
  output: { type: 'object', properties: { stepId: { type: 'string' }, stopId: { type: 'string' }, at: { type: ['string', 'null'] }, cam: camOutput, beat: { type: ['string', 'null'] }, spentMs: { type: 'integer' }, progress: progressOutput }, required: ['stepId', 'progress'] },
  audit: off,
  tool: { name: 'mark_course_step', title: 'Open a course step', description: 'Record that you opened or left a step of a course you are taking.' },
  handler: (principal, input, { deps }) => run(() => enrollmentsOf(deps).step(principal, input)),
})

export const learnRespond = defineAction({
  id: 'learn.respond',
  title: 'Answer a question in a course',
  description:
    'Answer a question in a course you are taking. poll: an option\'s index; confidence: 1 to the scale; predict: a choice\'s index (answers the reveal); check: a choice\'s index, or indexes for a multi question (answers right or not and the explanation, never the answer key); reflect: your words (private: the course\'s owner sees only that you wrote one); eraCheck: { placements } for the whole knowledge check, graded on the server (counts toward the certificate; an agent\'s answers are practice). With a componentId (a smart component on the course slate, at this step): { placements } where you put your chips, or { text } for a reflection; on a timeline, estimate, spectrum, ranking, tree or flow its own answer: { t: \'values\', at: { cardId: number } }, { t: \'ranges\', at: { cardId: [low, high] } }, { t: \'order\', order: [cardId] }, { t: \'parents\', parent: { cardId: parentId } } or { t: \'placements\', placements } (a flow\'s slots); graded on the server against keys you never receive, and the reveal or explanations come back only once you have answered. The finale\'s rating board ("Was this worth your time?") takes { placements } with your chip in column c1 to c5: your rating, 1 to 5, as courses.rate keeps it. Answering again replaces your answer.',
  toolset: TOOLSET,
  kind: 'write',
  scope: 'projects:read',
  principals: ['person', 'guest', 'agent'],
  changesNoSlate: true,
  idempotency: 'optional',
  replay: 'rerun',
  successStatus: 200,
  mounts: { ddp: true, http: { method: 'POST', path: '/learning/courses/{itemId}/steps/{stepId}/answer', operationId: 'answerCourseStep' } },
  input: {
    type: 'object',
    properties: {
      itemId: itemIdInput,
      stepId: stepIdInput,
      componentId: componentIdInput,
      answer: {
        description: 'An index, a list of indexes, your words, or { placements } for an era check. With a componentId: { placements }, { text }, or a tagged answer { t, ... } (values, ranges, order, parents or placements).',
        anyOf: [
          { type: 'integer', minimum: 0, maximum: 10 },
          { type: 'array', maxItems: 6, items: { type: 'integer', minimum: 0, maximum: 10 } },
          { type: 'string', maxLength: 1200 },
          {
            type: 'object',
            properties: { placements: { type: 'array', maxItems: 24, items: { type: 'object', properties: { cardId: { type: 'string', maxLength: 64 }, laneId: { type: 'string', maxLength: 64 }, index: { type: 'integer', minimum: 0, maximum: 64 } }, required: ['cardId', 'laneId'], additionalProperties: false } } },
            required: ['placements'],
            additionalProperties: false,
          },
          { type: 'object', properties: { text: { type: 'string', minLength: 1, maxLength: 2000 } }, required: ['text'], additionalProperties: false },
          {
            type: 'object',
            description: 'A tagged answer (round 2 smart components), read against the board on the server.',
            properties: {
              t: { type: 'string', enum: ['placements', 'values', 'ranges', 'order', 'parents'] },
              placements: { type: 'array', maxItems: 24, items: { type: 'object', properties: { cardId: { type: 'string', maxLength: 64 }, laneId: { type: 'string', maxLength: 64 }, index: { type: 'integer', minimum: 0, maximum: 64 } }, required: ['cardId', 'laneId'], additionalProperties: false } },
              at: { type: 'object', maxProperties: 24, additionalProperties: { anyOf: [{ type: 'number' }, { type: 'array', minItems: 2, maxItems: 2, items: { type: 'number' } }] } },
              order: { type: 'array', maxItems: 24, items: { type: 'string', maxLength: 64 } },
              parent: { type: 'object', maxProperties: 40, additionalProperties: { type: ['string', 'null'], maxLength: 64 } },
            },
            required: ['t'],
            additionalProperties: false,
          },
        ],
      },
    },
    required: ['itemId', 'stepId', 'answer'],
    additionalProperties: false,
  },
  output: {
    type: 'object',
    properties: {
      stepId: { type: 'string' }, componentId: { type: 'string' }, interactionId: { type: 'string' }, kind: { type: 'string' }, correct: { type: ['boolean', 'null'] },
      release: { type: 'object', description: 'What you are given now that you answered: the reveal text and the notes it is drawn into, each graded question\'s explanation, and once graded the truth the board draws for you alone (true values, the right order, the expert tree, a flow\'s slots).' },
      reveal: { type: 'string' }, explain: { type: 'string' }, score: { type: 'number', description: 'Points earned; round 2 boards give partial credit (0.5).' }, max: { type: 'integer' }, percent: { type: 'integer' },
      group: { type: 'object', description: 'A board of a check group (an era check, one board per question): how many of its boards you answered and, once all are, the group\'s score and whether it passed (a percentage over the summed points).' },
      assessment: { type: 'object', description: 'A badge check (an era check, or a board of its check group): its attempt window after this answer (pathStepId, passed, used, of, left, locked, retryAt, passMark, coolOffHours). A badge check says only its score once graded whole, and nothing of a board\'s own answer, until it is passed; during the cool-off an answer is refused with 429 cool_off.' },
      delight: { type: 'object', description: 'An estimate: closerThanMost, whether you came closer than most of the class (a yes or no, never anyone\'s number).' },
      paired: { type: 'object', description: 'A spectrum asked again: your own earlier answer (never anyone else\'s), to show how far you moved.' },
      perQuestion: { type: 'array', items: { type: 'object' } }, progress: progressOutput,
      stars: { type: 'integer', description: 'The finale\'s rating board: your rating, 1 to 5.' },
      rating: { type: ['object', 'null'], properties: { mean: { type: 'number' }, count: { type: 'integer' } }, description: 'The finale\'s rating board: the course\'s rating now.' },
    },
    required: ['stepId', 'interactionId', 'kind', 'correct'],
  },
  audit: off,
  tool: { name: 'answer_course_step', title: 'Answer a course question', description: 'Answer a poll, scale, prediction, check, reflection or era check in a course you are taking.' },
  handler: (principal, input, { deps }) => run(() => enrollmentsOf(deps).respond(principal, input)),
})

export const learnTally = defineAction({
  id: 'learn.tally',
  title: 'How the class answered',
  description: 'How everyone taking a course answered a poll, confidence scale, estimate, spectrum or ranking on its slate: the count in each answer column and the total; or, as: distribution, the spread under a line (bins and the class median); or, as: rank, the class order as Borda points and means. Aggregates only, from 3 answers up, never who answered or what anyone else wrote. Shown as the component\'s tally rule says: always, once you have answered (refused with answer_first before), or only to the course\'s owner (host_only).',
  toolset: TOOLSET,
  kind: 'read',
  scope: 'projects:read',
  principals: ['person', 'guest', 'agent'],
  mounts: { ddp: true, http: { method: 'GET', path: '/learning/courses/{itemId}/components/{componentId}/tally', operationId: 'getCourseTally' } },
  input: { type: 'object', properties: { itemId: itemIdInput, componentId: componentIdInput }, required: ['itemId', 'componentId'], additionalProperties: false },
  output: {
    type: 'object',
    properties: {
      componentId: { type: 'string' }, show: { type: 'string', enum: ['always', 'after-answer', 'host'] },
      counts: { type: 'object', additionalProperties: { type: 'integer' }, description: 'Answers in each column, by column id.' },
      total: { type: 'integer' }, viewer: { type: 'string', enum: ['host'] },
      as: { type: 'string', enum: ['distribution', 'rank'], description: 'Left out for counts by column.' },
      tally: { type: 'object', description: 'The spread (bins, n, median) or the class order (points, n), as the board draws it.' },
      means: { type: 'object', additionalProperties: { type: 'number' }, description: 'A ranking: each item\'s mean Borda points.' },
      closerThanMost: { type: 'boolean', description: 'An estimate you answered: whether you came closer than most of the class.' },
    },
    required: ['componentId', 'show', 'total'],
  },
  tool: { name: 'get_course_tally', title: 'Read how the class answered', description: 'Read the class counts for a poll or scale in a course you are taking (numbers by column, never who).' },
  handler: (principal, input, { deps }) => run(() => enrollmentsOf(deps).tally(principal, input)),
})

export const learnCourseResults = defineAction({
  id: 'learn.courseResults',
  title: 'Course results',
  description: 'For a library course\'s owner (its author; a server administrator for Slatebox\'s own courses): how many learners started and finished, per step how many reached it and the median time on it, per question the totals (poll and scale counts, how many predicted or answered right, era check pass rates), and each learner\'s place and answers under a label such as Learner 3, never a name or address. Reflections are private: only counted.',
  toolset: TOOLSET,
  kind: 'read',
  scope: 'projects:read',
  principals: ['person', 'agent'],
  mounts: { ddp: true, http: { method: 'GET', path: '/learning/courses/{itemId}/results', operationId: 'getCourseResults' } },
  input: { type: 'object', properties: { itemId: itemIdInput }, required: ['itemId'], additionalProperties: false },
  output: {
    type: 'object',
    properties: {
      item: { type: 'object' }, learners: { type: 'integer' }, completed: { type: 'integer' },
      steps: { type: 'array', items: { type: 'object' } }, people: { type: 'array', items: { type: 'object' } },
      script: { type: 'object', description: 'The script the totals are for (its choices label them). No answer keys.' },
    },
    required: ['item', 'learners', 'completed', 'steps', 'people'],
  },
  tool: { name: 'get_course_results', title: 'Read course results', description: 'The owner of a library course reads how learners did: per step, per question and per learner (labels, never names).' },
  handler: (principal, input, { deps }) => run(() => enrollmentsOf(deps).results(principal, input)),
})

export const learnMyEnrollments = defineAction({
  id: 'learn.myEnrollments',
  title: 'Library courses I am taking',
  description: 'The library courses you are enrolled in, newest first: how many of their required steps you have done, whether you finished, where you left off (the era and the stop) and the address that resumes each in the player.',
  toolset: TOOLSET,
  kind: 'read',
  scope: 'projects:read',
  principals: ['person', 'guest', 'agent'],
  mounts: { ddp: true, http: { method: 'GET', path: '/learning/courses', operationId: 'listMyEnrollments' } },
  input: { type: 'object', properties: {}, additionalProperties: false },
  output: {
    type: 'object',
    properties: {
      courses: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            itemId: { type: 'string' }, slug: { type: 'string' }, title: { type: 'string' }, version: { type: 'integer' }, done: { type: 'integer' }, required: { type: 'integer' },
            percent: { type: 'integer' }, complete: { type: 'boolean' }, at: { type: ['string', 'null'] }, atStep: { type: ['string', 'null'] }, place: placeOutput, finish: finishOutput,
            startedAt: { type: ['string', 'null'] }, updatedAt: { type: ['string', 'null'] }, url: { type: ['string', 'null'] },
          },
          required: ['itemId', 'slug', 'title', 'percent', 'complete'],
        },
      },
    },
    required: ['courses'],
  },
  tool: { name: 'list_my_enrollments', title: 'List library courses I am taking', description: 'List the library courses you are enrolled in, with progress and a resume link.' },
  handler: (principal, _input, { deps }) => run(() => enrollmentsOf(deps).mine(principal)),
})

export default [learnEnroll, learnCourse, learnCourseStep, learnRespond, learnTally, learnCourseResults, learnMyEnrollments]
