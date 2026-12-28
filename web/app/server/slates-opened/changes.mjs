// The moment someone first works on a slate their lists left out, every open My slates lists again (on their other devices
// too). Only a counter is sent, as for a project's list (server/projects/slate-changes.mjs), and only the few slates new-slate
// pages were just opened for are watched. No Meteor (scripts/only-opened.test.mjs).
import { OPENED_CHANGES_COLLECTION } from '../../imports/api/common/openedChanges.mjs'

/**
 * watchMarks(userId, { added(id), removed(id) }) and watchSlates(shareIds, { added, changed, removed }) →
 * Promise<{ stop() }>; hiddenIds(userId) → the ones left out now.
 */
export function createOpenedChangesPublisher({ watchMarks, watchSlates, hiddenIds }) {
  return async function publish(context) {
    const { userId } = context
    if (!userId) return context.ready()
    const marks = new Set()
    let n = 0
    let stopped = false
    let started = false
    let hidden = new Set()
    let slates = null
    // one at a time, and once more when something changed meanwhile
    let working = null
    let again = false
    let marksChanged = false
    const look = async () => {
      if (marksChanged) {
        marksChanged = false
        slates?.stop()
        slates = marks.size ? await watchSlates([...marks], { added: soon, changed: soon, removed: soon }) : null // eslint-disable-line no-use-before-define
        if (stopped) { slates?.stop(); return }
      }
      const now = new Set(await hiddenIds(userId))
      if (stopped) return
      const shown = started && [...hidden].some((id) => !now.has(id))
      hidden = now
      if (shown) { n += 1; context.changed(OPENED_CHANGES_COLLECTION, userId, { n }) }
    }
    function soon() {
      if (stopped || !started) return
      if (working) { again = true; return }
      working = look().catch(() => {}).then(() => { working = null; if (again) { again = false; soon() } })
    }
    const mark = (change) => (id) => { change(id); marksChanged = true; soon() }
    const handle = await watchMarks(userId, { added: mark((id) => marks.add(id)), removed: mark((id) => marks.delete(id)) })
    context.onStop(() => { stopped = true; handle?.stop?.(); slates?.stop() })
    await look()
    if (stopped) return undefined
    context.added(OPENED_CHANGES_COLLECTION, userId, { n })
    context.ready()
    started = true
    if (marksChanged) soon()
    return undefined
  }
}
