// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Team learning (Slatebox Learn's team-admin extras): the report across all of a team's courses, the rules that assign
// courses to every member and remind them before a certificate lapses, and a member's certificate as evidence for a
// compliance tool. Registered wherever enterprise code runs, whatever the invited agents' kill switch says. Courses,
// certificates, assignments and one course's learners report stay MIT and free (web/app/server/learn).
import { teamLearningActions } from './actions.mjs'

export function registerTeamLearning(api) {
  let started = null
  const running = () => {
    if (!started) throw Object.assign(new Error('Team learning is starting. Try again in a moment.'), { status: 409, code: 'starting' })
    return started
  }
  api.addActions(teamLearningActions(running))
  api.onStartup(async () => {
    const { startTeamLearning } = await import('./meteor.js')
    started = startTeamLearning()
  })
}
