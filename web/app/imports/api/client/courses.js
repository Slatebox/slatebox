import { Meteor } from 'meteor/meteor'
import createAnonymousUser from './createAnonymousUser'

// Public courses from the browser (server/actions/courses-publish.mjs): one thin wrapper per courses.* action, the same
// handlers and checks tokens, exec and the MCP server reach. A refusal rejects with a Meteor.Error whose `error` is the
// action's code (quality_failed, sources_unconfirmed, course_checking, own_course, course_reports, ...) and whose
// reason is the sentence to show.

const call = (method, input = {}) => Meteor.callAsync(method, input)

// A visitor who reports a course becomes a guest first (reports are counted by account and network address).
async function asSomeone() {
  if (!Meteor.userId()) await createAnonymousUser()
}

const coursesApi = {
  /** @param {{draftId: string, authorName?: string, topic?: string, tags?: string[], visibility?: 'public'|'unlisted'}} input */
  publish: (input) => call('courses.publish', input),
  /** @param {{itemId: string, visibility: 'public'|'unlisted'}} input */
  setVisibility: (input) => call('courses.setVisibility', input),
  /** @param {{itemId: string, reason: 'wrong_facts'|'harmful'|'spam'|'copyright'|'other', note?: string}} input */
  report: async (input) => {
    await asSomeone()
    return call('courses.report', input)
  },
  /** @param {{itemId: string, stars: 1|2|3|4|5}} input */
  rate: (input) => call('courses.rate', input),
}

export default coursesApi
