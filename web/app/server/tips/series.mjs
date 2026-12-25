import { eligibleVisual, productOn, visualFamily, spatialStart, visualPaths } from './visuals.mjs'
import { firstFor, preferences } from './interests.mjs'
import { FEATURES } from './features.mjs'
// Shared by the preview and the sender. No user content goes to the email renderer.
// Each visual feature follows its product switch. The worker checks media again before dispatch.
export const DAY = 86400000
export const HOUR = DAY / 24
export const WINDOW = 7 * DAY
export const RUN = 14 * DAY
export const LIMIT = 3
// Only one introduction, even if the member changes their answers later.
// These links open an editor, a builder or a public example when clicked.
const intro = (label,subject,title,line,cta,path,goal='Edit') => ({
  label, subject, title, line, cta, path, goal, trigger:'Matching onboarding interests and no usable slate',
})
export const CARDS = {
  map: intro('First mind map','Map your first idea with an agent','What belongs on the next branch?',
    'Start with one idea. Give your agent the first pass, then connect two thoughts it missed.','Start a mind map','/new?say=Make%20a%20mind%20map%20about%20'),
  diagram: intro('First diagram','Trace a process with your agent','Where does the path split?',
    'Sketch a process in words. Let the agent lay it out and add a decision that changes the route.','Draw a flowchart','/new?say=Draw%20a%20flowchart%20for%20'),
  plan: intro('First project plan','Put a project on a timeline','Start with the finish date.',
    'Give the agent a deadline and a few milestones. Move one task to see where the timing gets tight.','Plan a project','/new?say=Make%20a%20Gantt%20plan%20for%20'),
  workshop: intro('First workshop','Plan a workshop with your agent','What should the group decide?',
    'Draft the question and set up the board. Choose who joins when you’re ready to run the session.','Plan a workshop','/new?say=Plan%20a%20workshop%20about%20','Share'),
  quiz: intro('First lesson','Teach a topic with one good question','What should learners figure out?',
    'Ask your agent for a short lesson. Try the question as a learner and adjust the explanation.','Start a course','/courses/new','Course draft'),
  account: intro('First agent workflow','Bring your agent onto the canvas','Give your agent a place to work.',
    'Choose a tool, ask for a first draft and make one change on the slate yourself.','Explore integrations','/integrations'),
  library: {
    ...intro('First security review','Try a security review with an agent','Start with a practice scenario.',
      'Use a public example to start the conversation. Mark an open question and ask your agent for a follow-up.','Explore the Library','/library'),
    trigger:'An interest in audit prep, security or a tabletop exercise',
  },

  start: {
    label: 'First presentation', trigger: 'No usable slate when the first tip is due', goal: 'Deck',
    subject: 'Your first deck, built with an agent',
    title: 'What would you pitch in three slides?',
    line: 'Start with a sentence. Let an agent lay out the first draft, then put your own decisions on the canvas.',
    cta: 'Try a presentation',
  },
  edit: {
    label: 'Agent handoff', trigger: 'An agent built a slate its owner hasn’t opened', goal: 'Edit',
    subject: 'Your agent left you a slate. Make one change.',
    title: 'Take the controls.',
    line: 'The first draft is ready. Open it in Slatebox and show your agent what you want to keep, change or check.',
    cta: 'Open my slate',
  },
  together: {
    label: 'First collaborator', trigger: 'Edited a slate and hasn’t shared yet', goal: 'Share',
    subject: 'Bring your team and an agent onto one slate',
    title: 'Make the next call count.',
    line: 'Put the plan where everyone can change it. Here are three ways to turn a conversation into a decision your team can see.',
    cta: 'Open my slate',
  },
  present: {
    label: 'Present a slate', trigger: 'Has a populated slate and a share or an open', goal: 'Deck',
    subject: 'Give your agent’s map an audience',
    title: 'A map can tell a story.',
    line: 'Try this with a plan you already have. You choose the detail that matters, and your agent helps the room see why.',
    cta: 'Present my slate',
  },
  course: {
    label: 'Interactive course', trigger: 'Wants to teach or explored courses. Sharing or presenting can qualify a member who is still exploring.', goal: 'Course draft',
    subject: 'What could someone learn from your slate?',
    title: 'Teach it with your agent.',
    line: 'You already have the raw material. Turn the best part of your slate into a question someone can explore.',
    cta: 'Build from my slate',
  },
  infographic: {
    label: 'Infographic', trigger: 'Wants to make an infographic or explored them. Members still exploring can qualify after editing a slate.', goal: 'Infographic',
    subject: 'Which number should they remember?',
    title: 'Give the numbers a story.',
    line: 'Start with a question your team keeps asking. Work with your agent to turn the answer into a graphic people can use.',
    cta: 'Make an infographic',
  },
  depth: {
    label:'Make a slate in 3D', trigger:'Wants to model in 3D, explore a diagram or present an idea. No saved 3D work yet.', goal:'3D',
    subject:'What would your idea look like in 3D?',
    title:'Walk around your idea.',
    line:'Can everyone see the stage? Ask your agent for a seating plan, then turn it in 3D to check the view from the back row.',
    ownedLine:'Open a slate you’ve already made. Ask your agent to raise the part you want people to notice, then turn the view to see how the pieces fit.',
    cta:'Try a 3D plan', get preview() { return !productOn('depth') },
  },
  studio: {
    label:'Design Studio', trigger:'Wants to design a poster or has worked with graphics or slides. No design page yet.', goal:'Design',
    subject:'Make a poster people can read across the room',
    title:'Start with two words.',
    line:'Imagine a garden party after dark. What would make someone stop and look? Try a headline with your agent, then make sure the details work on paper and on a phone.',
    cta:'Choose a poster', get preview() { return !productOn('studio') },
  },
}

export const primaryAction = (key, owned) =>
  key === 'depth' && owned ? 'Open my slate in 3D' : campaignCards[key]?.cta

export function allowedAccount(user, staff = false) {
  return user?.emails?.[0]?.verified === true && canRequestTips(user, staff)
}

// Asking for tips can precede address verification. Delivery always uses allowedAccount.
export function canRequestTips(user, staff = false) {
  const email = user?.emails?.[0]
  return !!(user && user.isAnonymous === false && !user.classroom?.student && !user.isDisabled &&
    !user.firstTouch?.probe && !staff && typeof email?.address === 'string' &&
    /^[^\s@,;<>]+@[^\s@,;<>]+\.[a-z]{2,}$/i.test(email.address) &&
    !/@(?:[^@]+\.)?(?:example\.(?:com|net|org)|slatebox\.com|invalid|test|localhost|example)$/i.test(email.address))
}

// Evaluate at dispatch, never pre-schedule a fixed list of emails. One experiment arm per account.
export function pick(row, state, now, weights = {}, usable = () => true) {
  const age = now - row.start
  const history = row.history
  if (row.stopped || age < HOUR || age >= RUN || history.length >= LIMIT ||
    (history.length && now - history.at(-1).at < 2 * DAY)) return null
  const used = new Set(history.flatMap(h=>h.mix?.ids || [h.key]))
  const eligible = key => !CARDS[key].preview && !used.has(key) &&
    (!visualFamily(key) || (eligibleVisual(key,state) && ![...used].some(id=>visualFamily(id)===key)))
  if (state.unopened && eligible('edit')) {
    const handoff = { key: 'edit', slate: state.unopened }
    return usable(handoff) ? handoff : null
  }
  // Compare only usable offers. Direct interest beats inferred interest and the
  // unopened agent handoff above is always first. Ranking cannot bypass readiness.
  const choices = []
  function offer(key, boost, slate) {
    if (eligible(key)) choices.push({ item: slate ? {key, slate} : {key}, score: (weights[key] ?? FEATURES[key].weight) + boost })
  }
  const { primary, declared } = preferences(state.interests)
  const interestBoost = (observed) => declared ? 260 : observed ? 150 : 45
  const course = state.courseSlate
  const graphic = state.canMakeGraphic
  if (course && (state.courseInterest || primary === 'course')) offer('course', primary === 'course' ? interestBoost(state.courseInterest) : 150, course)
  if (graphic && (state.graphicInterest || primary === 'graphic')) offer('infographic', primary === 'graphic' ? interestBoost(state.graphicInterest) : 150)
  // Preserve a stated task and unfinished work. In exploration, lead with something the
  // person can actually try. A second idea requires a signal, never just another timer.
  const exploring = !primary && !state.courseInterest && !state.graphicInterest
  const visual = ['present','graphic'].includes(primary)
  const spatial = ['diagram','map','present'].includes(primary)
  const hasWork = state.slate && (state.edited || state.opened || state.shared || state.presented)
  if (!history.length && state.slate && firstFor[primary] === 'library') offer('library',interestBoost(state.security))
  if (primary === 'depth') offer('depth',260,state.slate)
  if (primary === 'studio') offer('studio',260)
  if (!history.length && !state.slate && exploring) offer('depth',0)
  if ((hasWork && (spatial || (exploring && (state.presented || state.deckInterest)))) ||
      (exploring && state.slate && age >= 2 * DAY)) {
    offer('depth', primary === 'present' && state.presented ? interestBoost(true) : spatial ? 65 : 10, state.slate)
  }
  if (primary !== 'studio' && ((visual && hasWork) || (primary === 'graphic' && !history.length) ||
      state.graphicInterest || (exploring && state.presented) || state.madeGraphic)) {
    const boost = primary === 'graphic' && !declared && !state.graphicInterest ? interestBoost(state.madeGraphic) :
      state.graphicInterest && !graphic ? 150 : primary === 'present' ? 15 : 0
    offer('studio',boost)
  }
  if (!state.slate) {
    const key = firstFor[primary] || 'start'
    if (!history.length) offer(key === 'quiz' && !state.canStartCourse ? 'map' : key,
      declared && firstFor[primary] ? 260 : primary === 'present' ? 200 : 0)
  } else {
    if (state.edited && !state.shared && age >= DAY) offer('together', ['workshop','tabletop'].includes(primary) ? 80 : 10, state.slate)
    // Sharing a plan alone is weak evidence of a desire to teach. Reserve the
    // broad fallback suggestions for accounts without a more specific task.
    if (course && exploring && (state.shared || state.presented) && age >= 3 * DAY) offer('course', 0, course)
    if (graphic && exploring && state.edited && age >= 5 * DAY) offer('infographic', 0)
    if (!state.presented && (primary === 'present' && hasWork || (state.shared || state.opened) && age >= 3 * DAY))
      offer('present', primary === 'present' ? interestBoost(state.deckInterest) : 0, state.slate)
  }
  return choices.sort((a,b)=>b.score-a.score).find(choice=>usable(choice.item))?.item || null
}

export function destination(key, shareId) {
  if (key === 'studio') return productOn(key) ? visualPaths.studio : null
  if (key === 'depth') {
    if (!productOn(key)) return null
    if (shareId == null) return spatialStart
    return /^[a-zA-Z0-9_-]{1,80}$/.test(shareId) ? '/canvas/'+shareId+'?view=3d' : null
  }
  if (Object.hasOwn(CARDS,key) && CARDS[key].path) return CARDS[key].path
  if (key === 'start') return '/new?empty=1&goal=presentation'
  if (key === 'infographic') return '/new?say=Make%20an%20infographic%20about%20'
  if (key === 'course') return /^[A-Za-z0-9_-]{1,64}$/.test(shareId || '') ? '/courses/new?slate=' + shareId : null
  if (!['edit', 'together', 'present'].includes(key) || !/^[a-zA-Z0-9_-]{1,80}$/.test(shareId || '')) return null
  return '/canvas/' + shareId + (key === 'present' ? '?present=1' : '')
}

// Keep the same observation window and denominator in each arm. Only completed work
// reaches these counters, never a learner enrollment or a click on a builder.
export const OUTCOMES = Object.freeze({ Deck: 'deckAt', Edit: 'editAt', Share: 'shareAt', 'Course draft': 'courseAt', Infographic: 'graphicAt', '3D':'spatialAt', Design:'designAt' })

export function featureInterest(steps = {}) {
  const opened = type => ['wide','phone'].some(screen => steps['library-open:' + screen + '-' + type])
  return {
    calls: Object.keys(steps).some(k => k.startsWith('live-start:')),
    huddled: Object.keys(steps).some(k => k.startsWith('live-start:huddle.')),
    developer: Object.keys(steps).some(k => k.startsWith('map-view') || k.startsWith('map-made') || k.startsWith('map-copy') || k.startsWith('arch-')),
    courseInterest: opened('course') || Object.keys(steps).some(k => k.startsWith('course-start:')),
    graphicInterest: opened('infographic'),
  }
}

export function firstGraphic({ slate, set, actor }) {
  if (!slate?.userId || slate.userId !== actor?.userId || slate.options?.infographic?.v === 2) return false
  const record = set?.['options.infographic'] ?? set?.options?.infographic
  return record?.v === 2 && !!record.provenance
}

// Dedicated one-message follow-up. Exclude it from the feature mixer.
export const campaignCards = { ...CARDS, resumeCourse: {
  label:'Resume a course', cta:'Resume course', trigger:'Once after 72 hours away from a started course, in place of a tip', goal:'Finish that course',
} }

export function report(rows, now, live) {
  const totals = { live, enrolled: rows.length, signupOptIns: 0, defaults: 0, held: 0, stopped: 0, accepted: 0, failed: 0, pending: 0, opens: 0, clicks: 0, returns: 0, mature: 0, goals: 0 }
  const cards = Object.entries(campaignCards).map(([key, c]) => ({ key, label: c.label, goal: c.goal, preview: !!c.preview,
    accepted: 0, opens: 0, clicks: 0, returns: 0, failed: 0, mature: 0, goals: 0 }))
  const group = () => ({ assigned: 0, mature: 0, decks: 0, edits: 0, shares: 0, courses: 0, graphics: 0 })
  const groups = { mail: group(), control: group() }
  const outcomes = () => ({ eligible:0, mature:0, completed:0 })
  const reminders = { mail:outcomes(), control:outcomes() }
  const audience = { confirmed:0, waiting:0, stopped:0, ended:0 }
  const features = new Map()
  const adoption = ['depth','studio'].map(key=>({
    key, label:key === 'depth' ? 'Saved 3D work' : 'Created a design page',
    mail:outcomes(), control:outcomes(),
  }))
  for (const r of rows) {
    const stage = r.stopped ? 'stopped' : now >= r.start + RUN || r.history.length >= LIMIT ? 'ended' :
      r.basis === 'explicit' && !r.regionPending ? 'confirmed' : 'waiting'
    audience[stage]++
    if (r.basis === 'default') totals.defaults++
    else if (r.source === 'signup') totals.signupOptIns++
    if (r.basis === 'default' && !r.stopped && now < r.start + RUN) totals.held++
    if (r.reason === 'unsubscribe') totals.stopped++
    if (!r.history.length) continue
    const g = groups[r.arm]
    g.assigned++
    const first = r.history[0].at
    if (now - first >= WINDOW) {
      g.mature++
      for (const [name, field] of [['decks','deckAt'],['edits','editAt'],['shares','shareAt'],['courses','courseAt'],['graphics','graphicAt']]) {
        if (r[field] >= first && r[field] < first + WINDOW) g[name]++
      }
    }
    // The series has one reminder opportunity per account, which can be a
    // later slot. Start its own seven days at that opportunity for both arms.
    const reminder = r.history.find(h => h.key === 'resumeCourse' &&
      (r.arm === 'control' ? h.status === 'withheld' : h.status === 'accepted'))
    if (reminder) {
      const cohort = reminders[r.arm]
      cohort.eligible++
      if (now - reminder.at >= WINDOW) {
        cohort.mature++
        if (Number.isFinite(reminder.goalAt) && reminder.goalAt >= reminder.at && reminder.goalAt < reminder.at + WINDOW)
          cohort.completed++
      }
    }
    // First opportunity for a family, including a supporting demo. Compare the same
    // seven days in both arms, regardless of clicks, provider acceptance or later tips.
    for (const family of adoption) {
      const h = r.history.find(item => item.mix?.ids?.some(id => visualFamily(id) === family.key))
      if (!h) continue
      const stats = family[r.arm]
      stats.eligible++
      const when = h[family.key === 'depth' ? 'spatialAt' : 'designAt']
      if (now >= h.at + WINDOW) {
        stats.mature++
        if (when >= h.at && when < h.at + WINDOW) stats.completed++
      }
    }
    if (r.arm === 'control') continue
    for (const h of r.history) {
      const c = cards.find(item => item.key === h.key)
      if (!c || h.status === 'cancelled') continue
      if (h.status === 'pending') { totals.pending++; continue }
      if (h.status !== 'accepted') { totals.failed++; c.failed++; continue }
      totals.accepted++
      c.accepted++
      if (h.openAt >= h.at && h.openAt < h.at + WINDOW) { totals.opens++; c.opens++ }
      const clicked = h.clickAt >= h.at && h.clickAt < h.at + WINDOW
      if (clicked) { totals.clicks++; c.clicks++ }
      for (const [index, id] of (h.mix?.ids || []).entries()) {
        if (!Object.hasOwn(FEATURES,id)) continue
        if (!features.has(id)) features.set(id, {id, label:FEATURES[id].label, shown:0, first:0, demo:0})
        const f = features.get(id)
        f.shown++
        if (clicked && h.firstClick === 'card'+index) f.first++
        if (clicked && h.firstClick === 'demo'+index) f.demo++
      }
      if (h.returnAt && h.returnAt < h.at + WINDOW) { totals.returns++; c.returns++ }
      if (now - h.at >= WINDOW) {
        totals.mature++
        c.mature++
        if (h.goalAt && h.goalAt < h.at + WINDOW) { totals.goals++; c.goals++ }
      }
    }
  }
  return { ...totals, cards, groups, reminders, audience, adoption, features:[...features.values()] }
}
