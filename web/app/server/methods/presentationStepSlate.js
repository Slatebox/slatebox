// presentations.stepSlate: the slate a presentation's drill step opens, fetched ahead by the player (LiveStage) so
// the zoom into it never waits (presentationStepSlateRead.mjs says what it returns and to whom).
import { Meteor } from 'meteor/meteor'
import { check, Match } from 'meteor/check'
import { DDPRateLimiter } from 'meteor/ddp-rate-limiter'
import { Slates } from '../../imports/api/common/models'
import { canEditSlate, canReadSlate } from '../common/slate-access'
import { checkCopies } from '../learn/check-copy-meteor.js'
import { readStepSlate } from './presentationStepSlateRead.mjs'

const NAME = 'presentations.stepSlate'
// a course slate's boards come with it (the course player attaches them: presentationStepSlateRead.mjs courseSlateBoards)
const FIELDS = { _id: 1, shareId: 1, userId: 1, orgId: 1, projectId: 1, nodes: 1, options: 1, creative: 1, boards: 1 }

Meteor.methods({
  async [NAME]({ shareId, part, parts } = {}) {
    check(shareId, String)
    // a course slate read in pieces (presentationStepSlateRead.mjs courseSlatePart): which one, of how many
    check(part, Match.Maybe(Match.Integer))
    check(parts, Match.Maybe(Match.Integer))
    // a read only: the methods sent after it (a visitor's sign-in and enrollment, while a course page reads its slate
    // ahead: course-slate-read.mjs) need not wait for it
    this.unblock()
    try {
      return await readStepSlate({
        findSlate: async (id) => {
          const slate = await Slates.findOneAsync({ shareId: id }, { fields: FIELDS }), own = await checkCopies.start(slate)
          return own === slate || await canEditSlate(this.userId, slate, { inPage: true }) ? slate : own
        },
        canRead: (userId, slate) => canReadSlate(userId, slate, { inPage: true }),
      }, { userId: this.userId, shareId, ...(parts != null && { part: part ?? 0, parts }) })
    } catch (error) {
      if (error?.code === 'invalid' || error?.code === 'not_found') throw new Meteor.Error(error.code, error.message)
      throw error
    }
  },
})

// a deck drills into a handful of slates; a player fetches each once
DDPRateLimiter.addRule({ type: 'method', name: NAME, connectionId: () => true }, 60, 60000)
