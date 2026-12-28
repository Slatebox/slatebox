// Reporting a slate from the browser: one thin wrapper a method (server/slate-reports/meteor.js). A refusal rejects with a
// Meteor.Error whose reason is the sentence to show.
import { Meteor } from 'meteor/meteor'
import { SLATE_REPORT_METHODS as M } from '../common/slate-reports/offer.mjs'
import createAnonymousUser from './createAnonymousUser'

const slateReportsApi = {
  may: (where) => Meteor.callAsync(M.may, where),
  /** A visitor becomes a guest first: reports are counted by account and network address, as a public course's are. */
  async report(input) {
    if (!Meteor.userId()) await createAnonymousUser()
    return Meteor.callAsync(M.report, input)
  },
  closed: (where) => Meteor.callAsync(M.closed, where),
  waiting: () => Meteor.callAsync(M.waiting, {}),
  list: (input) => Meteor.callAsync(M.list, input),
  open: (slateId) => Meteor.callAsync(M.open, { slateId }),
  decide: (input) => Meteor.callAsync(M.decide, input),
  forTeacher: () => Meteor.callAsync(M.forTeacher, {}),
  teacherDecide: (input) => Meteor.callAsync(M.teacherDecide, input),
  blocked: () => Meteor.callAsync(M.blocked, {}),
  unblock: (id) => Meteor.callAsync(M.unblock, { id }),
}
export default slateReportsApi
