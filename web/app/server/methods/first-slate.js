// The signed-out "Create slate" first run: one call makes the visitor's first slate from their answer
// (a job and its second answer, their own words, or Skip), with no agent call and nothing metered. The
// board comes from the plan (imports/api/common/first-slate.mjs, built by server/first-slate-board.mjs);
// the slate is stored once per request id (a retry gets the same slate); the answer is kept on the
// account as profile.start, so the next "Create slate" opens a blank slate instead of asking again.
import { Meteor } from 'meteor/meteor'
import { check, Match } from 'meteor/check'
import { DDPRateLimiter } from 'meteor/ddp-rate-limiter'
import CONSTANTS from '../../imports/api/common/constants'
import { FIRST_SLATE_VERSION, JOBS, jobOpening, firstSlatePlan, firstTextPlan, slateNameOf, validWith, viaOfAnswer } from '../../imports/api/common/first-slate.mjs'
import { paperHere } from '../../imports/api/common/design/paper.mjs'
import { growthStep } from '../growth/meteor.js'
import { WELCOME_KEYS } from '../../imports/api/common/first-slate-route.mjs'
import { textTalk } from '../start/text-talk-meteor'
import { firstSlateDrawn, whereStopped } from '../first-slate-board.mjs'
import { pastedLayout } from '../pasted-layout.mjs'
import { createWorkshopSlate } from './creative-slates'
import { Slates } from '../../imports/api/common/models'
import { designHere } from '../../imports/api/common/design/flag.mjs'
import { makeOf } from '../../imports/api/common/make/list.mjs'
import { madeNow } from '../made.mjs'
import { fitsWords } from '../../imports/api/common/words-limit.mjs'
import { filesOfMessage } from '../chat-files/meteor'
import { designPages } from '../design/meteor'
import { isStudentAnywhere } from '../../imports/api/common/classroom.mjs'
import { matchToolBoard } from '../../imports/api/common/chat-intents/tool-board.mjs'
import { emptyBoard } from '../start/asked-board.mjs'
import { toolBoardOn } from '../tool-boards/meteor'

// fallback: the start page's talk could not get an answer from the agent, so the board its words plainly ask for opens, with no card and
// no agent call (start/asked-board.mjs)
const VIA = ['card', 'text', 'skip', 'deeplink', 'fallback']
const jobIds = JOBS.map(job => job.id)

/** The plan an answer names, or a refusal said in plain words. */
export function planOfAnswer({ job, with: withId, text, via }) {
  if (via === 'skip') return firstSlatePlan({})
  if (via === 'fallback') {
    if (typeof text !== 'string' || !text.trim()) throw new Meteor.Error('invalid-answer', 'Say what this slate should do, in a few words.')
    const workshop = emptyBoard([text]) ?? emptyBoard(text.split('\n'))
    // (words that ask for none, from a page of an older version: a slate named after them)
    return { key: workshop ? 'text.board' : 'text.phrase', title: workshop?.title ?? slateNameOf(text), board: workshop && { kind: 'ready', workshop }, starters: [], creationBrief: text.trim() }
  }
  if (typeof text === 'string' && text.trim()) {
    try { return firstTextPlan(text) } catch (error) { throw new Meteor.Error('invalid-answer', error.message) }
  }
  if (!jobIds.includes(job) || !validWith(job, withId)) throw new Meteor.Error('invalid-answer', 'Pick one of the boards, or say it in your own words.')
  return firstSlatePlan({ job, with: withId })
}

/**
 * "A board of my open PRs" typed where a new slate starts: their own items from the tool, on a new slate, with no agent and
 * nothing to talk through (chat-intents/tool-board.mjs, server/tool-boards). → shareId, or null for any other words.
 */
async function toolBoardSlate(user, answer) {
  const asked = !answer.job && !answer.starter && !isStudentAnywhere(user) ? matchToolBoard(answer.text) : null
  if (!asked) return null
  const shareId = await createWorkshopSlate(user, { options: { name: 'Untitled Slate' }, nodes: [], nativeCanvasDrawing: true }, 'first-' + user._id + '-' + answer.requestId, 'first-run')
  await toolBoardOn(user, shareId, asked.message)
  return shareId
}

Meteor.methods({
  async [CONSTANTS.methods.firstSlate.create](answer) {
    check(answer, {
      job: Match.Optional(Match.OneOf(null, ...jobIds)),
      with: Match.Optional(Match.OneOf(null, Match.Where(value => typeof value === 'string' && value.length <= 20))),
      text: Match.Optional(Match.OneOf(null, Match.Where(value => typeof value === 'string' && fitsWords(value)))),
      via: Match.OneOf(...VIA),
      requestId: Match.Where(value => typeof value === 'string' && /^[a-zA-Z0-9]{17}$/.test(value)),
      // a launch-day welcome (?ref=hn, ?ref=producthunt): its first line says hello (first-slate-starters.mjs)
      welcome: Match.Optional(Match.OneOf(null, ...WELCOME_KEYS)),
      // what they picked or named on "What should we make?" (make/list.mjs), and the finished design they picked:
      // its pages open with the words they typed on them (first-slate-design.mjs), or a finished page of the gallery, by its id (news/hillside)
      make: Match.Optional(Match.OneOf(null, Match.Where(value => typeof value === 'string' && Boolean(makeOf(value))))),
      starter: Match.Optional(Match.OneOf(null, Match.Where(value => typeof value === 'string' && value.length <= 40))),
    })
    const user = await Meteor.userAsync()
    if (!user) throw new Meteor.Error('sign-in', 'Open Slatebox again to start a board.')
    const ofTool = answer.welcome ? null : await toolBoardSlate(user, answer)
    if (ofTool) {
      await Meteor.users.updateAsync({ _id: user._id }, { $set: { 'profile.start': { job: null, with: null, via: 'text', resolved: 'tool', at: new Date(), v: FIRST_SLATE_VERSION } } })
      return ofTool
    }
    const made = answer.make && designHere() ? { 'profile.made': madeNow(user, answer.make) } : {}
    if (answer.starter) {
      if (!designHere()) throw new Meteor.Error('turned-off', 'Designs are off right now. Reload the page and try again.')
      let design, madeOf = null
      try { design = await (await import('../first-slate-design.mjs')).designSlateContent({ make: answer.make, starter: answer.starter, text: answer.text ?? '', paper: paperHere(this.connection), onRecord: (one) => { madeOf = one } }) } catch (error) { throw new Meteor.Error('invalid-answer', error.message) }
      const id = 'first-' + user._id + '-' + answer.requestId
      const opened = await createWorkshopSlate(user, design, id, 'first-run')
      // a finished page goes on being laid out by what it was made of when they change it by talking
      if (madeOf) await designPages.save({ boardId: id, userId: user._id, ...madeOf }).catch(() => {})
      await Meteor.users.updateAsync({ _id: user._id }, { $set: { ...made, 'profile.start': { job: null, with: null, via: 'design', resolved: 'design.' + answer.starter, at: new Date(), v: FIRST_SLATE_VERSION } } })
      return opened
    }
    // (a page still holding an older bundle asks for the launch-day welcome's own slate, which is not made any more: a new
    // slate holds the person's work and nothing about Slatebox, owner 2026-12-27; it gets the example board)
    const plan = planOfAnswer(answer.welcome ? { via: 'skip' } : answer)
    let content
    try {
      content = await firstSlateDrawn(plan, { layOut: pastedLayout((await import('../actions/mount')).deps.layOutDiagram, user._id) })
    } catch (error) { throw new Meteor.Error(['diagram-unread', 'diagram-not-drawn'].includes(error.code) ? error.code : 'invalid-answer', error.message) }
    const shareId = await createWorkshopSlate(user, content, 'first-' + user._id + '-' + answer.requestId, 'first-run')
    // What they answered, and nothing else about them.
    const start = { job: plan.job ?? null, with: plan.with ?? null, via: viaOfAnswer(answer), resolved: plan.key, at: new Date(), v: FIRST_SLATE_VERSION }
    await Meteor.users.updateAsync({ _id: user._id }, { $set: { ...made, 'profile.start': start } })
    return shareId
  },
  // Their own words, talked through (start.textTalk on): an empty slate named after their words,
  // and options.startTalk, so Ask Slatebox opens beside it as a conversation with the agent (server/start: slate mode).
  // No agent call here and nothing metered: the first turn is the page's, through start.interview.turn.
  // A job tile, talked through (the same switch): { job } instead of { text }, the job's own title as the first message.
  // A #brief link in plain words (brief-talk.mjs briefTalkWords): { text, via: 'brief' }, counted apart, and a
  // person who already answered the first run keeps that answer.
  async [CONSTANTS.methods.firstSlate.open](answer) {
    check(answer, {
      text: Match.Optional(Match.Where(value => typeof value === 'string' && value.trim().length > 0 && fitsWords(value))),
      job: Match.Optional(Match.Where(value => typeof value === 'string' && JOBS.some(job => job.id === value))),
      requestId: Match.Where(value => typeof value === 'string' && /^[a-zA-Z0-9]{17}$/.test(value)),
      via: Match.Optional('brief'),
      // a #brief link whose words should NOT run at once: the person did not come from one of our own pages. Only the
      // page's brief path sets it (OpenBriefTalk); typed words and job tiles never do, so they always run at once.
      waits: Match.Optional(Boolean),
      // the files attached to those words before there was a slate (server/chat-files): they go with this one from here on
      files: Match.Optional([String]),
    })
    if (answer.via === 'brief' && answer.job) throw new Meteor.Error('invalid-answer', 'Say what this slate should do, in a few words.')
    if (Boolean(answer.text) === Boolean(answer.job)) throw new Meteor.Error('invalid-answer', 'Say what this slate should do, in a few words.')
    const user = await Meteor.userAsync()
    // the switch is the server's (start/text-talk.mjs): off, the page builds from their words instead (firstSlate.create)
    if (!(await textTalk.forUser(user))) throw new Meteor.Error('turned-off', 'Talking a new slate through is off right now. Reload the page and try again.')
    if (!user) throw new Meteor.Error('sign-in', 'Open Slatebox again to start a slate.')
    // never from a #brief link: following one reads nobody's tools
    const ofTool = answer.via === 'brief' ? null : await toolBoardSlate(user, answer)
    if (ofTool) {
      await Meteor.users.updateAsync({ _id: user._id }, { $set: { 'profile.start': { job: null, with: null, via: 'talk', resolved: 'tool', at: new Date(), v: FIRST_SLATE_VERSION } } })
      return ofTool
    }
    // their words as typed: line breaks kept, control characters dropped ("<" and ">" stay: it is only ever shown as text)
    const brief = (answer.job ? jobOpening(answer.job) : answer.text).replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim()
    if (!brief) throw new Meteor.Error('invalid-answer', 'Say what this slate should do, in a few words.')
    const title = slateNameOf(brief)
    const content = {
      options: { name: title, creationBrief: brief, startTalk: { brief, state: 'talk', v: 1, ...(answer.via === 'brief' && answer.waits ? { waits: true } : {}) } },
      // empty: what they typed is said in the talk, never drawn on the slate (owner, 2026-12-26)
      nodes: [], nativeCanvasDrawing: true,
    }
    // a pasted diagram whose importer stopped somewhere: the talk opens with that line, and the agent tries (pasted-diagram.mjs)
    const stopped = answer.job ? '' : whereStopped(brief)
    if (stopped) content.options.startTalk.stopped = stopped
    const slateId = 'first-' + user._id + '-' + answer.requestId
    // (before the slate is made: one that is not here any more is said first, and asking again finds them on this slate)
    if (answer.files?.length) await filesOfMessage(answer.files, { userId: user._id, slateId })
    const shareId = await createWorkshopSlate(user, content, slateId, 'first-run')
    const start = { job: answer.job ?? null, with: null, via: 'talk', resolved: answer.job ? 'talk.' + answer.job : 'talk', at: new Date(), v: FIRST_SLATE_VERSION }
    if (answer.via !== 'brief' || !user.profile?.start) await Meteor.users.updateAsync({ _id: user._id }, { $set: { 'profile.start': start } })
    const kind = answer.job ? 'tile' : 'typed'
    growthStep(user._id, 'start-talk', answer.via === 'brief' ? 'brief' : kind)
    return shareId
  },
  // Share was opened once on a first-run slate: its one-time label ("Invite your team") is not shown again.
  async [CONSTANTS.methods.firstSlate.shareSeen](shareId) {
    check(shareId, Match.Where(value => typeof value === 'string' && /^[A-Za-z0-9]{1,40}$/.test(value)))
    if (!this.userId) return false
    // Only the owner's label, and only a field of the slate's options (no drawing is touched, no revision moves).
    const changed = await Slates.updateAsync({ shareId, userId: this.userId, 'options.firstRun.v': FIRST_SLATE_VERSION }, { $set: { 'options.firstRun.shareSeen': true } })
    return changed > 0
  },
})

// Anyone may start once a click. A script must not fill the database: five a minute per connection, and
// since a new connection is cheap, a hundred and twenty a minute per address (a class of 35
// signed in behind one school address starts together, some twice) and ten per account as well.
for (const create of [CONSTANTS.methods.firstSlate.create, CONSTANTS.methods.firstSlate.open]) {
  DDPRateLimiter.addRule({ type: 'method', name: create, connectionId: () => true }, 5, 60000)
  DDPRateLimiter.addRule({ type: 'method', name: create, clientAddress: () => true }, 120, 60000)
  DDPRateLimiter.addRule({ type: 'method', name: create, userId: userId => Boolean(userId) }, 10, 60000)
}
DDPRateLimiter.addRule({ type: 'method', name: CONSTANTS.methods.firstSlate.shareSeen, connectionId: () => true }, 10, 60000)
