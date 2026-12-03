// The Course tab's and the learn bar's own rules (CoursePanel.jsx, LearnBar.jsx), pure so they are tested without a
// browser. The course's rules are the server's (imports/api/common/learn/course-model.mjs, server/learn/courses.mjs).

/** A step as learn.updatePath takes it back, from a step as learn.progress shows it. */
export function coursePathInput(path) {
  return (path || []).map((step) => ({
    stepId: step.stepId,
    kind: step.kind,
    ...(step.slateId ? { slateId: step.slateId } : { shareId: step.shareId }),
    ...(step.titleSet !== false && step.title && { title: step.title }),
    ...(step.required === false && { required: false }),
    ...(step.parentStepId && { parentStepId: step.parentStepId }),
    ...(step.kind === 'check' && step.passMarkSet !== false && Number.isInteger(step.passMark) && { passMark: step.passMark }),
    ...(step.kind === 'check' && step.boardId && step.boardId !== 'main' && { boardId: step.boardId }),
    ...(step.kind === 'exercise' && step.exercise && { exercise: step.exercise }),
  }))
}

/** The path with step i moved one place up (-1) or down (+1). */
export function moveStep(path, i, by) {
  const out = [...path]
  const j = i + by
  if (j < 0 || j >= out.length) return out
  ;[out[i], out[j]] = [out[j], out[i]]
  return out
}

/** A step id from its words, used once in the path. */
export function newStepId(path, words) {
  const base = String(words || 'step').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'step'
  const taken = new Set((path || []).map((step) => step.stepId))
  if (!taken.has(base)) return base
  for (let n = 2; ; n += 1) if (!taken.has(`${base}-${n}`)) return `${base}-${n}`
}

/** Start, Continue or Take it again. */
export function startLabel(progress) {
  if (!progress?.startedAt) return 'Start the course'
  if (progress.complete) return 'Take it again'
  return 'Continue'
}

/** The step Start or Continue opens: the next step to take, else the first; never a step whose slate left the project. */
export function startStep(course, progress) {
  const steps = (course?.path || []).filter((step) => step.shareId)
  if (!steps.length) return null
  if (progress?.complete) return steps[0]
  return steps.find((step) => step.stepId === progress?.next) || steps[0]
}

/** What a refusal says to the person. */
export function courseErrorWords(error) {
  const code = error?.error || error?.code
  if (code === 'not_found') return 'This course isn’t here any more, or it was not shared with you.'
  if (code === 'no_course') return 'This project is not a course.'
  if (code === 'stale') return 'Someone changed the course at the same time. Open it again to see the latest.'
  return error?.reason || error?.message || 'That didn’t work. Try again.'
}

/**
 * Where a slate sits in a course, for the learn bar: its step (the one the learner came for when the slate is several),
 * "Step n of N", and the steps before and after that have a slate to open. null when the slate is no step.
 */
export function learnPlace(course, shareId, wantedStepId = null) {
  const path = course?.path || []
  const mine = path.filter((step) => step.shareId === shareId)
  if (!mine.length) return null
  const step = mine.find((s) => s.stepId === wantedStepId) || mine[0]
  const at = path.indexOf(step)
  const before = path.slice(0, at).reverse().find((s) => s.shareId)
  const after = path.slice(at + 1).find((s) => s.shareId)
  return { step, n: at + 1, of: path.length, text: `Step ${at + 1} of ${path.length}`, prev: before || null, next: after || null }
}

/** Whether a deck's slide (index from 0, of count) is its last. */
export const isLastSlide = (index, count) => Number.isInteger(index) && Number.isInteger(count) && count > 0 && index >= count - 1
