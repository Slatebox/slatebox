import { readInterests } from '../../imports/api/common/onboarding-interests.mjs'
import { sender } from './mail.mjs'
import { DAY, HOUR } from './series.mjs'

// A question in Tim's voice, never a quotation of profile or workspace content.
const goals = {
  map: 'What idea would you like to see mapped out?',
  diagram: 'What system or process would you like to make easier to explain?',
  plan: 'What project are you hoping to get off the ground?',
  present: 'What do you want people to remember after your presentation?',
  depth: 'What would you like to see from every angle?',
  studio: 'What are you designing, and who do you want to reach?',
  graphic: 'What story would you like your first infographic to tell?',
  course: 'What would you love to teach in your first course?',
  workshop: 'What would you like everyone to leave your next workshop knowing?',
  agents: 'What would you like to build with your AI agent?',
  automate: 'What’s one recurring task you’d love to hand off to a recipe?',
  security: 'Which part of your app would you like to review first?',
  audit: 'What part of audit prep would you like to make easier for your team?',
  tabletop: 'What scenario would you like your team to practice together?',
  explore: 'What made you curious about Slatebox?',
}
const roles = {
  educator: 'What’s one topic you’d love to bring to life for your learners?',
  founder: 'What are you building, and who are you building it for?',
  manager: 'What would you like your team to see more clearly?',
  product: 'What are you planning for your next release?',
  developer: 'What part of your codebase would you like to sketch out?',
  engineer: 'What are you designing or figuring out right now?',
  designer: 'What experience are you sketching out?',
  marketing: 'What story would you like to tell your audience?',
  writer: 'What idea are you turning into a story?',
  artist: 'What’s inspiring your next piece?',
  research: 'What question are you exploring in your research?',
  security: 'What risk would you like to make easier to explain?',
  consultant: 'What would you like to help your clients understand?',
  legal: 'What process would you like to make easier to follow?',
  healthcare: 'What would make your team’s day a little easier?',
  learner: 'What are you excited to learn about?',
}

export function renderWelcome({ firstName, interests } = {}) {
  const answer = readInterests(interests)
  const middle = goals[answer?.goal] || roles[answer?.role] || 'What are you hoping to make first?'
  const name = typeof firstName === 'string' && /^\p{L}[\p{L}\p{M} ’'-]{0,39}$/u.test(firstName.trim()) ? firstName.trim() : 'there'
  const lines = ['Hey ' + name + ',', 'I’m Tim, founder of Slatebox. I wanted to personally welcome you.',
    middle, 'With so much automated these days, I think it still matters to hear from a real person.',
    'Just reply to this email. I read every response. Thanks so much for trying Slatebox!']
  const text = [...lines, 'Tim\nFounder, Slatebox\nVisualize everything.'].join('\n\n')
  const html = '<div style="max-width:540px;margin:0 auto;padding:20px 12px;font:17px/1.55 Arial,sans-serif;color:#1f382e">' +
    lines.map(line => '<p style="margin:0 0 18px">' + line + '</p>').join('') +
    '<p style="margin:26px 0 0"><strong>Tim</strong><br>Founder, Slatebox<br><em style="color:#52685d">Visualize everything.</em></p></div>'
  return { from: sender, replyTo: 'tips@slatebox.com', subject: 'Welcome to Slatebox 👋', text, html,
    headers: { 'X-Slatebox-Welcome': '1', 'X-Mailgun-Track': 'no' } }
}

// Only the winner of firstSignup queues a hello. No scan of old accounts or tips enrollments.
// Claim before transport, never retry an uncertain delivery. Erasing the growth row cancels the job.
export function makeWelcome({ people, account, ready, send, clock = Date.now }) {
  async function queue(id, identity, at) {
    await people.updateOne({ _id:id, probe:{ $ne:true }, 'steps.signup':{ $exists:true }, welcome:{ $exists:false } },
      { $set:{ welcome:{ identity, at, due:at + 3 * 60000 } } })
  }

  async function dispatch({ _id, welcome }) {
    const filter = { _id, 'welcome.due':welcome.due, 'welcome.identity':welcome.identity }
    const user = await account(_id, { request:true })
    const now = clock()
    if (!user || user.identity !== welcome.identity) {
      return people.updateOne(filter, { $set:{ welcome:{ skippedAt:now } } })
    }
    if (user.unverified) {
      const delay = now < welcome.at + DAY ? 10 * 60000 : now < welcome.at + 30 * DAY ? HOUR : DAY
      return people.updateOne(filter, { $set:{ 'welcome.due':now + delay } })
    }
    if (!ready()) return
    const claim = await people.updateOne(filter, { $set:{ welcome:{ claimedAt:now } } })
    if (!claim.modifiedCount) return
    const claimed = { _id, 'welcome.claimedAt':now }
    const member = await account(_id, { welcome:true })
    const person = await people.findOne({ ...claimed, probe:{ $ne:true } }, { projection:{ interests:1 } })
    if (!member || member.unverified || member.identity !== welcome.identity || !person || !ready()) {
      return people.updateOne(claimed, { $set:{ 'welcome.skippedAt':clock() } })
    }
    let outcome = 'sentAt'
    try {
      await send(member.to, renderWelcome({ firstName:member.firstName, interests:person.interests }))
    } catch {
      outcome = 'failedAt'
      console.warn('Slatebox welcome could not confirm delivery')
    }
    await people.updateOne(claimed, { $set:{ ['welcome.' + outcome]:clock() } })
  }

  async function tick() {
    if (!ready()) return
    const jobs = await people.find({ 'welcome.due':{ $lte:clock() } }, { projection:{ welcome:1 } })
      .sort({ 'welcome.due':1 }).limit(50).toArray()
    for (const job of jobs) {
      try { await dispatch(job) } catch { console.warn('Slatebox welcome could not process a signup') }
    }
  }

  async function firstTipAfter(id) {
    const { welcome } = await people.findOne({ _id:id }, { projection:{ welcome:1 } }) || {}
    if (!welcome) return 0
    if (welcome.sentAt) return welcome.sentAt + DAY
    // Pending, failed or interrupted welcomes never let a tip jump the queue.
    return clock() + HOUR
  }
  return { queue, tick, firstTipAfter }
}
