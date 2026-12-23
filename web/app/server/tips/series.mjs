// Shared by the preview and the sender. No user content goes to the email renderer.
// Studio and depth are editorial previews only. They deliberately have no destination or rule.
export const DAY = 86400000
export const HOUR = DAY / 24
export const WINDOW = 7 * DAY
export const RUN = 14 * DAY
export const LIMIT = 3
export const CARDS = {
  start: {
    label: 'First presentation', trigger: 'No usable slate after an hour', goal: 'Edit',
    subject: 'What if your next talk started with one sentence?',
    title: 'Start with one sentence.',
    line: 'Describe your talk. Turn the outline into slides you can edit.',
    asset: 'start.gif', alt: 'Launch week turns into a short presentation on a blue drawing board.',
    cta: 'Try a presentation',
  },
  edit: {
    label: 'Agent handoff', trigger: 'An agent built a slate its owner hasn’t opened', goal: 'Edit',
    subject: 'Your agent drew it. What would you change?',
    title: 'Give it your finishing touch.',
    line: 'Open the slate your agent made. Double-click a note to make it yours.',
    asset: 'edit.gif', alt: 'A note changes inside an editable checkout flow.',
    cta: 'Open my slate',
  },
  together: {
    label: 'First collaborator', trigger: 'Edited a slate and hasn’t shared yet', goal: 'Share',
    subject: 'Which idea would your teammate pick?',
    title: 'Ask right on the slate.',
    line: 'Choose Share and send a teammate the link. Watch their ideas land next to yours.',
    asset: 'together.gif', alt: 'Teammates add ideas side by side on a checkout flow.',
    cta: 'Open my slate',
  },
  present: {
    label: 'Present a slate', trigger: 'Has a populated slate and a share or an open', goal: 'Edit',
    subject: 'Your slate is already a slide deck',
    title: 'Take them through it.',
    line: 'Go from the whole picture to one detail at a time. No copying into slides.',
    asset: 'present.gif', alt: 'A night bus plan moves from the full map to one idea at a time.',
    cta: 'Present my slate',
  },
  course: {
    label: 'Interactive course', trigger: 'Explored courses, shared a slate or made a deck', goal: 'Course draft',
    subject: 'What could someone learn from your slate?',
    title: 'Turn your slate into a lesson.',
    line: 'Start with your notes. Let learners make a prediction, then reveal the answer.',
    asset: 'course.gif', alt: 'An AI history course moves from its map to a timeline and a hands-on challenge.',
    cta: 'Build from my slate',
  },
  infographic: {
    label: 'Infographic', trigger: 'Explored infographics or edited a slate without making one', goal: 'Infographic',
    subject: 'Can you explain it in one page?',
    title: 'Make it clear at a glance.',
    line: 'Pick a topic. Turn it into a timeline, a comparison or a visual guide.',
    asset: 'infographic.gif', alt: 'Three infographic examples explain MCP, a sprint and the difference between OKRs and KPIs.',
    cta: 'Make an infographic',
  },
  studio: {
    label: 'Design Studio', trigger: 'After a presentation or a design export', goal: 'Design',
    subject: 'What are you making next?',
    title: 'Start with the occasion.',
    line: 'Describe your event. Pick a design, then change the words, photos or colors.',
    asset: 'studio.gif', alt: 'Four editable designs for a fun run, plant sale, open studio and record swap.',
    cta: 'Try Design Studio', preview: true,
  },
  depth: {
    label: '3D', trigger: 'After presenting a 2D diagram', goal: '3D',
    subject: 'See your map from a new angle',
    title: 'Give your map depth.',
    line: 'Tilt the same slate into 3D. Fly from the big picture to a single branch.',
    asset: 'depth.gif', alt: 'A flat roadmap tilts into depth and the camera visits one branch.',
    cta: 'Try it in 3D', preview: true,
  },
}

export function allowedAccount(user, staff = false) {
  const email = user?.emails?.[0]
  return !!(user && user.isAnonymous === false && !user.classroom?.student && !user.isDisabled &&
    !user.firstTouch?.probe && !staff && email?.verified === true &&
    /^[^\s@,;<>]+@[^\s@,;<>]+\.[a-z]{2,}$/i.test(email.address) &&
    !/@(?:[^@]+\.)?(?:example\.(?:com|net|org)|slatebox\.com|invalid|test|localhost|example)$/i.test(email.address))
}

// Evaluate at dispatch, never pre-schedule a fixed list of emails. One experiment arm per account.
export function pick(row, state, now) {
  const age = now - row.start
  const history = row.history
  if (row.stopped || age < HOUR || age >= RUN || history.length >= LIMIT ||
    (history.length && now - history.at(-1).at < 2 * DAY)) return null
  const eligible = (key) => !CARDS[key].preview && !history.some(h => h.key === key)
  if (state.unopened && eligible('edit')) return { key: 'edit', slate: state.unopened }
  // Prefer a feature the person explored over a generic nudge. A course needs a suitable
  // owned source and available resource quota. The infographic prompt can start from scratch.
  const course = state.courseSlate && eligible('course')
  const graphic = state.canMakeGraphic && eligible('infographic')
  if (course && state.courseInterest) return { key: 'course', slate: state.courseSlate }
  if (graphic && state.graphicInterest) return { key: 'infographic' }
  if (!state.slate) return eligible('start') ? { key: 'start' } : null
  if (state.edited && !state.shared && age >= DAY && eligible('together')) return { key: 'together', slate: state.slate }
  if (course && (state.shared || state.presented) && age >= 3 * DAY) return { key: 'course', slate: state.courseSlate }
  if (graphic && state.edited && age >= 5 * DAY) return { key: 'infographic' }
  if ((state.shared || state.opened) && !state.presented && age >= 3 * DAY && eligible('present')) return { key: 'present', slate: state.slate }
  return null
}

export function destination(key, shareId) {
  if (key === 'start') return '/new?empty=1&goal=presentation'
  if (key === 'infographic') return '/new?say=Make%20an%20infographic%20about%20'
  if (key === 'course') return /^[A-Za-z0-9_-]{1,64}$/.test(shareId || '') ? '/courses/new?slate=' + shareId : null
  if (!['edit', 'together', 'present'].includes(key) || !/^[a-zA-Z0-9_-]{1,80}$/.test(shareId || '')) return null
  return '/canvas/' + shareId + (key === 'present' ? '?present=1' : '')
}

// Keep the same observation window and denominator in each arm. Only completed work
// reaches these counters, never a learner enrollment or a click on a builder.
export const OUTCOMES = Object.freeze({ Edit: 'editAt', Share: 'shareAt', 'Course draft': 'courseAt', Infographic: 'graphicAt' })

export function featureInterest(steps = {}) {
  const opened = type => ['wide','phone'].some(screen => steps['library-open:' + screen + '-' + type])
  return {
    courseInterest: opened('course') || Object.keys(steps).some(k => k.startsWith('course-start:')),
    graphicInterest: opened('infographic'),
  }
}

export function firstGraphic({ slate, set, actor }) {
  if (!slate?.userId || slate.userId !== actor?.userId || slate.options?.infographic?.v === 2) return false
  const record = set?.['options.infographic'] ?? set?.options?.infographic
  return record?.v === 2 && !!record.provenance
}

export function report(rows, now, live) {
  const totals = { live, enrolled: rows.length, stopped: 0, accepted: 0, failed: 0, pending: 0, returns: 0, mature: 0, goals: 0 }
  const cards = Object.entries(CARDS).map(([key, c]) => ({ key, label: c.label, goal: c.goal, preview: !!c.preview,
    accepted: 0, returns: 0, failed: 0, mature: 0, goals: 0 }))
  const group = () => ({ assigned: 0, mature: 0, edits: 0, shares: 0, courses: 0, graphics: 0 })
  const groups = { mail: group(), control: group() }
  for (const r of rows) {
    if (r.reason === 'unsubscribe') totals.stopped++
    if (!r.history.length) continue
    const g = groups[r.arm]
    g.assigned++
    const first = r.history[0].at
    if (now - first >= WINDOW) {
      g.mature++
      for (const [name, field] of [['edits','editAt'],['shares','shareAt'],['courses','courseAt'],['graphics','graphicAt']]) {
        if (r[field] >= first && r[field] < first + WINDOW) g[name]++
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
      if (h.returnAt && h.returnAt < h.at + WINDOW) { totals.returns++; c.returns++ }
      if (now - h.at >= WINDOW) {
        totals.mature++
        c.mature++
        if (h.goalAt && h.goalAt < h.at + WINDOW) { totals.goals++; c.goals++ }
      }
    }
  }
  return { ...totals, cards, groups }
}
