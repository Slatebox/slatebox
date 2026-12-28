// Whether a page offers "Report this slate". Small and apart from model.mjs, so the canvas's own chunk carries this and
// not the form's words. Pure.
import { isStudentAccount } from '../classroom.mjs'

/** The switch as this process sees it (the page and the server alike): settings.public.slateReports.on. */
export const slateReportsHere = () => globalThis.Meteor?.settings?.public?.slateReports?.on === true

/**
 * Whether the page offers Report on this slate: the switch, a stored slate with an owner, and a viewer who is neither
 * its owner nor in its team. Students share a team with their classmates and may report them. The server asks again.
 */
export function offersReport({ on, slate, user }) {
  if (!on || !slate?.shareId || !slate.userId || slate.options?.learn) return false
  if (!user) return true
  if (user._id === slate.userId) return false
  return isStudentAccount(user) || !slate.orgId || slate.orgId !== user.orgId
}

// Plain methods, not actions: only a person at the page reports, blocks and decides, so none of this is in the API, MCP or
// the CLI, and no tool list changes.
export const SLATE_REPORT_METHODS = Object.freeze({
  may: 'slateReports.may',
  report: 'slateReports.report',
  closed: 'slateReports.closed',
  waiting: 'slateReports.waiting',
  list: 'slateReports.list',
  open: 'slateReports.open',
  decide: 'slateReports.decide',
  forTeacher: 'slateReports.forTeacher',
  teacherDecide: 'slateReports.teacherDecide',
  blocked: 'slateReports.blocked',
  unblock: 'slateReports.unblock',
})
