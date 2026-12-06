// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Team learning (Slatebox Learn's team-admin extras): the report across all of a team's courses, the rules that assign
// courses to every member and remind them before a certificate lapses, and a member's certificate as evidence for a
// compliance tool. Registered wherever enterprise code runs, whatever the invited agents' kill switch says. Courses,
// certificates, assignments and one course's learners report stay MIT and free (web/app/server/learn).
// Training and exercise evidence (evidence.mjs, learn.evidence.*): training reports and exercise after-action reports
// for a compliance tool, free on Cloud and self-host like the rest of Send to compliance tool. evidence: a getter for
// the compliance tools service (null while it is off: then reports are made and downloaded, not sent).
import { teamLearningActions } from './actions.mjs'
import { trainingEvidenceActions } from './evidence-actions.mjs'

export function registerTeamLearning(api, { evidence = () => null } = {}) {
  let started = null
  const running = () => {
    if (!started) throw Object.assign(new Error('Team learning is starting. Try again in a moment.'), { status: 409, code: 'starting' })
    return started
  }
  api.addActions(teamLearningActions(running))
  api.addActions(trainingEvidenceActions(() => running().evidence))
  api.onStartup(async () => {
    const { startTeamLearning } = await import('./meteor.js')
    started = startTeamLearning({ evidence })
  })
}
