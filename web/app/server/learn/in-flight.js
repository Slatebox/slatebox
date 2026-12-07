// learn.inFlight: how many library courses this person (a member or a guest) has in flight, started and not finished,
// for the menu's "My courses (2)" (owner, 2026-12-07). The same rule Continue's cards read (course-continue.mjs
// inFlight, over learn.myEnrollments). One row in the client-only learnInFlight collection: { count }.
// Kept cheap: the person's own enrollments and course progress are watched on the fields that can change the answer
// (a place set or cleared, a version moved to, a course finished), and only the enrollments that changed are read
// again; moving from stop to stop in the player reads nothing. Someone with no enrollments costs the two empty watches.
import { Meteor } from 'meteor/meteor'
import { LearnEnrollments, LearnProgress, learn } from './meteor'
import { learnerOf } from './attempts.mjs'
import { principalFromUser } from '../actions/principal.mjs'
import { IN_FLIGHT_COLLECTION, IN_FLIGHT_ID, IN_FLIGHT_PUBLICATION, inFlight } from '../../imports/api/common/learn/in-flight.mjs'

const LIB = /^lib:(.+)$/

Meteor.publish(IN_FLIGHT_PUBLICATION, async function publishInFlight() {
  if (!this.userId) return this.ready()
  const user = await Meteor.users.findOneAsync(this.userId, { fields: { isAnonymous: 1 } })
  const principal = principalFromUser(user, [])
  if (!principal) return this.ready()
  // Matched on the id either way, guest or member: a guest who saves their account in place (users.identify, a passkey,
  // a checkout email) keeps the same id, and learn.claimGuest(id, id) rewrites their rows from { guestId: id } to
  // { userId: id, guestId: null } without rerunning this publication. Reading as a member covers both shapes
  // (enrollments.mine's $or; a course's progress id is projectId:id for both), so the count holds across the claim.
  const reader = { ...principal, kind: 'person' }
  const personId = learnerOf(reader).userId
  const own = { $or: [{ userId: personId }, { guestId: personId }] }
  // enrollment id → { itemId, at (has a place), version, live (in flight) }
  const tracked = new Map()
  // progress id → its course's item id (changed() does not repeat the field)
  const progressItems = new Map()
  const dirty = new Set()
  let stopped = false, running = false, again = false, ready = false, shown = null
  const handles = []
  this.onStop(() => { stopped = true; handles.forEach((handle) => handle.stop()) })

  const send = () => {
    const count = [...tracked.values()].filter((t) => t.live).length
    if (shown === null) this.added(IN_FLIGHT_COLLECTION, IN_FLIGHT_ID, { count })
    else if (shown !== count) this.changed(IN_FLIGHT_COLLECTION, IN_FLIGHT_ID, { count })
    shown = count
  }
  const refresh = async () => {
    if (stopped || !ready) return
    if (running) { again = true; return }
    running = true
    try {
      do {
        again = false
        const ids = [...dirty].filter((id) => tracked.has(id))
        dirty.clear()
        if (ids.length) {
          const { courses } = await learn.enrollments.mine(reader, { ids })
          if (stopped) return
          const live = new Set(courses.filter(inFlight).map((c) => c.itemId))
          for (const id of ids) { const t = tracked.get(id); if (t) t.live = live.has(t.itemId) }
        }
        send()
      } while (again && !stopped)
    } catch (error) {
      console.error('[learn] inFlight', error?.message)
    } finally { running = false }
  }
  const touch = (id) => { dirty.add(id); refresh() }

  const enrolled = await LearnEnrollments.find(own, { fields: { itemId: 1, version: 1, at: 1 } }).observeChangesAsync({
    added: (id, f) => { tracked.set(id, { itemId: f.itemId, at: Boolean(f.at), version: f.version, live: false }); touch(id) },
    changed: (id, f) => {
      const t = tracked.get(id)
      if (!t) return
      const placed = 'at' in f ? Boolean(f.at) : t.at
      const moved = 'version' in f && f.version !== t.version
      if ('version' in f) t.version = f.version
      if (placed === t.at && !moved) return
      t.at = placed
      touch(id)
    },
    removed: (id) => { if (tracked.delete(id)) { dirty.delete(id); if (ready) send() } },
  })
  if (stopped) { enrolled.stop(); return undefined }
  handles.push(enrolled)
  // finishing a course (its completedAt) changes the answer for every enrollment in it
  const finished = (progressId) => {
    const itemId = progressItems.get(progressId)
    if (itemId) for (const [id, t] of tracked) if (t.itemId === itemId) touch(id)
  }
  const progressed = await LearnProgress.find(own, { fields: { projectId: 1, completedAt: 1 } }).observeChangesAsync({
    added: (id, f) => { const m = LIB.exec(String(f.projectId || '')); if (m) { progressItems.set(id, m[1]); if (ready) finished(id) } },
    changed: (id, f) => { if ('completedAt' in f) finished(id) },
    removed: (id) => { finished(id); progressItems.delete(id) },
  })
  if (stopped) { progressed.stop(); return undefined }
  handles.push(progressed)

  ready = true
  await refresh()
  if (!stopped) this.ready()
  return undefined
})
