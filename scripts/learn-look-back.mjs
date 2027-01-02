// What a learner does after an attempt at a badge check that did not pass (owner 2026-12-25): each stop the card names is
// looked at again, its short practice tried until the right statement, or the stop opened where it has none. Only then
// does the next attempt open. For the tests that take a check more than once.
export async function lookBack(svc, who, itemId, pathStepId) {
  const { review } = await svc.checkCard(who, { itemId, pathStepId })
  if (review?.optional) return // an attempt from before the rules: its lessons are offered, never asked for
  for (const stop of review?.stops || []) {
    if (stop.done) continue
    if (!stop.ask) {
      await svc.step(who, { itemId, stepId: stop.stopId })
      await svc.checkPractice(who, { itemId, pathStepId, stopId: stop.stopId })
      continue
    }
    for (let pick = 0; pick < stop.ask.choices.length; pick += 1) {
      if ((await svc.checkPractice(who, { itemId, pathStepId, stopId: stop.stopId, pick })).done) break
    }
  }
}
