import { passMarkOf } from '../../../../api/common/learn/course-model.mjs'

// Read the same per-step overrides as grading. Optional checks and exercises never gate the award.
export function courseAward(course, { signed = false, slatebox = false } = {}) {
  const required = (course.path || []).filter(step => step.required !== false)
  const checks = required.filter(step => step.kind === 'check')
  const marks = [...new Set(checks.map(step => passMarkOf(course,step)))]
  const exercises = required.filter(step => step.kind === 'exercise')
  const team = exercises.length > 0
  const name = course.badge?.name || course.title
  const kind = !signed ? 'Completion record' : team ? 'Project certificate' :
    slatebox ? 'Slatebox certificate of completion' : 'Certificate of completion'
  const steps = ['Sign in and finish the full course.']
  if (marks.length === 1) {
    steps.push('Score at least ' + marks[0] + '% on ' +
      (checks.length === 1 ? 'the required check.' : 'each of the ' + checks.length + ' required checks.'))
  } else if (marks.length) steps.push('Pass each required check at its listed score.')
  if (team) {
    const live = exercises.every(step => step.exercise?.mode !== 'async')
    const count = Math.max(...exercises.map(step => step.exercise?.minPeople ?? 2))
    steps.push('Complete the ' + (live ? 'live ' : '') + (exercises.length > 1 ? 'exercises' : 'exercise') +
      ' in a project copy' + (count > 1 ? ' with at least ' + count + ' participants.' : '.'))
  }
  const detail = []
  if (team) detail.push('Copy the course into a project and invite your team. Complete the required steps in that project to earn its award.')
  if (signed) detail.push('You can share the certificate’s verification link or add the badge to LinkedIn.')
  if (course.recertMonths > 0) detail.push('Renew after ' + course.recertMonths + (course.recertMonths === 1 ? ' month.' : ' months.'))
  return { name, kind, requirements:steps.join(' '), detail:detail.join(' ') }
}
