// Group exercises as lessons (Slatebox Learn U5b): the parts every surface shares, without Meteor, the engine or the
// database. An exercise is a smart component on the step's slate (lanes, cards and drag rules, all data, so chat can
// reshape it like any board) run with the slate's own private rounds, dot votes and timer. What is kept on the server
// while it runs is a learnSessions document (server/learn/sessions.mjs): its injects stay there until the facilitator
// reveals each one, so no read of the slate (or of the session, by a participant) carries one early.
//
//   EXERCISE_TEMPLATES          incident tabletop, private round then reveal, dot-vote decision, retro
//   buildExerciseBoard(...)     a template's board: { version, title, lanes, cards, behaviour }
//   sessionView(session, who)   the session as one person may read it: injects not yet revealed carry no words
//   creditOf(participant)       credited: joined and contributed (an idea, a dot or a card moved)
//   voteChoices(round, nodes)   what a vote chose: the notes with dots, most first (for the after-action report)
//   decisionKey(session)        which inject a vote is about: the one revealed last ('round' for a round-only run)

export const EXERCISE_TEMPLATES = Object.freeze({
  'incident-tabletop': Object.freeze({
    id: 'incident-tabletop',
    title: 'Incident tabletop',
    // a board holds 2 to 5 lanes: the role cards start in the Injects lane, where each inject arrives
    lanes: [['injects', 'Injects and roles'], ['detect', 'Detect'], ['contain', 'Contain'], ['communicate', 'Communicate'], ['recover', 'Recover']],
    roleLane: 'injects',
    roles: ['Incident lead', 'Communications', 'Security', 'Operations'],
    // each inject: shown in the Injects lane, a private round on it, its reveal, then a dot vote, with a timer
    flow: 'injects',
    rules: [{ kind: 'capacity', where: 'injects', max: 16 }, { kind: 'capacity', where: 'recover', max: 6 }],
    seconds: 300,
  }),
  'private-round': Object.freeze({
    id: 'private-round',
    title: 'Private round, then reveal',
    lanes: [['ideas', 'Ideas'], ['groups', 'Groups'], ['actions', 'Actions']],
    roles: [],
    flow: 'round',
    rules: [{ kind: 'capacity', where: 'actions', max: 3 }],
    seconds: 300,
  }),
  'dot-vote': Object.freeze({
    id: 'dot-vote',
    title: 'Dot-vote decision',
    lanes: [['options', 'Options'], ['shortlist', 'Shortlist'], ['decision', 'Decision']],
    roles: [],
    flow: 'round',
    rules: [{ kind: 'capacity', where: 'shortlist', max: 3 }, { kind: 'capacity', where: 'decision', max: 1 }],
    seconds: 240,
  }),
  retro: Object.freeze({
    id: 'retro',
    title: 'Retro',
    lanes: [['well', 'Went well'], ['improve', 'To improve'], ['actions', 'Actions']],
    roles: [],
    flow: 'round',
    rules: [{ kind: 'capacity', where: 'actions', max: 5 }],
    seconds: 300,
  }),
})
export const EXERCISE_TEMPLATE_IDS = Object.freeze(Object.keys(EXERCISE_TEMPLATES))
export const SESSION_STATES = Object.freeze(['open', 'running', 'closed'])
export const SESSION_LIMITS = Object.freeze({ participants: 200, injects: 8, asyncDays: 30 })

const words = (value, max) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '')

/**
 * A template's board, its drag rules as data. roles: the role cards (else the template's own); the cards are role
 * cards (an incident tabletop's, in its Injects lane) and nothing else: people's ideas arrive as notes at each reveal.
 */
export function buildExerciseBoard(templateId, { title = '', roles = null, by = 'Slatebox', at = new Date(0).toISOString() } = {}) {
  const template = EXERCISE_TEMPLATES[templateId]
  if (!template) throw Object.assign(new Error('That is not an exercise template.'), { status: 400, code: 'invalid_request' })
  const names = (Array.isArray(roles) && roles.length ? roles : template.roles).map((name) => words(name, 40)).filter(Boolean).slice(0, 8)
  const roleLane = template.roleLane || null
  return {
    version: 1,
    title: words(title, 120) || template.title,
    lanes: template.lanes.map(([id, label]) => ({ id, label })),
    cards: roleLane ? names.map((name, i) => ({ id: `role-${i + 1}`, label: `Role: ${name}`, laneId: roleLane })) : [],
    behaviour: {
      version: 1,
      rev: 1,
      rules: template.rules.map((rule, i) => ({ id: `rule-${i + 1}`, on: true, severity: 'warn', set: { by: String(by).slice(0, 80), at, via: 'exec' }, ...rule })),
    },
  }
}

/** The role cards of a board built from a template, in order: [{ cardId, name }]. */
export const roleCards = (workshop) => (workshop?.cards || []).filter((card) => /^role-\d+$/.test(card.id)).map((card) => ({ cardId: card.id, name: String(card.label).replace(/^Role: /, '') }))

/** Whether a participant earns credit: they joined and contributed something (an idea, a dot or a card moved). */
export function creditOf(participant) {
  if (!participant?.joinedAt) return false
  const c = participant.contributions || {}
  return (c.ideas || 0) + (c.votes || 0) + (c.moves || 0) > 0
}

// Count each joined person once. Moving the role cards alone is not a response
// to an incident. Expose totals and the caller's own role, never the ballots.
export function rehearsalProgress(session) {
  const contributors = new Set()
  for (const rounds of [session.ideaRounds, session.voteRounds]) {
    for (const counts of Object.values(rounds || {})) {
      for (const [id, n] of Object.entries(counts)) {
        if (n > 0 && session.participants?.[id]?.joinedAt) contributors.add(id)
      }
    }
  }
  const updates = session.injects || []
  const voted = updates.filter(i => i.revealedAt && session.decisions?.[i.id]?.length).length
  const ideaRoundId = session.phase === 'round' && session.ownRounds?.at(-1)
  return { voted, contributors: contributors.size, ready: voted === updates.length && voted > 0 && contributors.size >= 2,
    ...(ideaRoundId && { ideaRoundId }) }
}

/**
 * The session as one person reads it. Injects not yet revealed carry no words for anyone: the facilitator runs them
 * by Next inject (the words of the next one are theirs to read on the exercise's builder record, not here). A
 * participant sees who took part only as counts, and their own contributions.
 */
export function sessionView(session, { userId = null, now = Date.now() } = {}) {
  if (!session) return null
  const isFacilitator = userId && userId === session.facilitatorId
  const mine = userId ? session.participants?.[userId] : null
  const people = Object.values(session.participants || {})
  return {
    sessionId: session._id,
    ...(session.teamDrill && { rehearsal: rehearsalProgress(session) }),
    shareId: session.shareId,
    projectId: session.projectId,
    stepId: session.stepId,
    format: session.format,
    title: session.title || '',
    prompt: session.prompt || '',
    mode: session.mode,
    state: session.state,
    phase: session.phase || 'idle',
    facilitator: Boolean(isFacilitator),
    opensAt: iso(session.opensAt),
    closesAt: iso(session.closesAt),
    open: session.state !== 'closed' && (!session.closesAt || new Date(session.closesAt).getTime() > now),
    injects: (session.injects || []).map((inject) => (inject.revealedAt
      ? { id: inject.id, text: inject.text, revealedAt: iso(inject.revealedAt) }
      : { id: inject.id, text: null, revealedAt: null })),
    injectsLeft: (session.injects || []).filter((inject) => !inject.revealedAt).length,
    roles: Object.entries(session.roles || {}).map(([who, role]) => ({ role, mine: who === userId })),
    participants: people.filter((p) => p.joinedAt).length,
    joined: Boolean(mine?.joinedAt),
    myRole: userId ? session.roles?.[userId] ?? null : null,
    myContributions: mine?.contributions ? { ...mine.contributions } : null,
    // The course bar reloads progress on the first true value. Wait until
    // this learner's write is visible, even if their team has already finished.
    credited: mine?.credited === true && !session.creditSync?.pending.includes(userId),
    ...(session.state === 'closed' && { closedAt: iso(session.closedAt), creditedCount: people.filter((p) => p.credited).length }),
  }
}

/**
 * What a dot vote chose, as an after-action report keeps it: the notes that got dots, most first (at most `most`), each
 * { text (its first line), dots }. Counts only: never who put a dot where.
 */
export function voteChoices(round, nodes = [], { most = 3 } = {}) {
  const dots = new Map()
  for (const ballot of Object.values(round?.ballots || {})) {
    for (const noteId of Array.isArray(ballot?.notes) ? ballot.notes : []) dots.set(noteId, (dots.get(noteId) || 0) + 1)
  }
  const textOf = new Map((nodes || []).filter((node) => node?.options?.id).map((node) => [node.options.id, String(node.options.text || '').split('\n')[0].replace(/\s+/g, ' ').trim().slice(0, 160)]))
  return [...dots.entries()]
    .filter(([noteId, n]) => n > 0 && textOf.get(noteId))
    .sort((a, b) => b[1] - a[1] || textOf.get(a[0]).localeCompare(textOf.get(b[0])))
    .slice(0, most)
    .map(([noteId, n]) => ({ text: textOf.get(noteId), dots: n }))
}

/** The inject a vote in this run is about: the one revealed last, or 'round' when the run has no injects revealed. */
export function decisionKey(session) {
  const revealed = (session?.injects || []).filter((inject) => inject.revealedAt)
  return revealed.length ? revealed[revealed.length - 1].id : 'round'
}

const iso = (value) => (value ? new Date(value).toISOString() : null)
