// One word about the signed-in person, sent to their own browser alone, on every page (a universal publication): whether
// they are a student somewhere, `{ _id: their id, student: true | false }` in the browser's own collection
// `studentSomewhere`. Somebody who joined a class with an account of their own is a student by a membership, and
// memberships are never sent (publications.js). So neither is which class, whose, or how many.
// Read by amStudentSomewhere (imports/api/client/studentSomewhere.js): Ask Slatebox opens no card a student is refused.
import { Meteor } from 'meteor/meteor'
import { isStudentAnywhere } from '../../imports/api/common/classroom.mjs'

Meteor.publish(null, async function studentSomewhere() {
  const id = this.userId
  if (!id) return this.ready()
  let stopped = false
  let handle = null
  this.onStop(() => { stopped = true; handle?.stop() })
  let sent = null
  const say = (user) => {
    const student = isStudentAnywhere(user)
    if (sent === null) this.added('studentSomewhere', id, { student })
    else if (sent !== student) this.changed('studentSomewhere', id, { student })
    sent = student
  }
  handle = await Meteor.users.find({ _id: id }, { fields: { 'classroom.student': 1, 'teams.role': 1, 'teams.disabled': 1 } }).observeAsync({
    added: say, changed: say, removed: () => { this.removed('studentSomewhere', id); sent = null },
  })
  if (stopped) handle.stop()
  this.ready()
  return undefined
})
