// The course builder on the Course tab and group exercises in the course bar (Slatebox Learn U5): their rules, pure so
// they are tested without a browser. The rules that decide are the server's (server/learn/builder.mjs, sessions.mjs).

/** The outline waiting to be kept (the newest), and the newest kept one that can still be undone. */
export function outlineState(suggestions) {
  const outlines = (suggestions || []).filter((s) => s.kind === 'outline')
  return {
    pending: outlines.find((s) => s.status === 'proposed') || null,
    undoable: outlines.find((s) => s.status === 'applied' && s.undoable) || null,
  }
}

/** Each step's newest draft that is waiting to be kept, or kept and still undoable: { [stepId]: suggestion }. */
export function stepDrafts(suggestions) {
  const out = {}
  for (const s of suggestions || []) {
    if (s.kind !== 'step' || out[s.stepId]) continue
    if (s.status === 'proposed' || (s.status === 'applied' && s.undoable)) out[s.stepId] = s
  }
  return out
}

/** Every step ref of an outline, in order (all kept to start with). */
export const outlineRefs = (outline) => (outline?.modules || []).flatMap((m) => m.steps.map((s) => s.ref))

/** What a draft would put on its slate, in lines the author reads before keeping it (never a check's answers). */
export function draftLines(kind, draft) {
  if (!draft) return []
  if (kind === 'read') return [...(draft.notes || []).map((n) => n.text), ...(draft.moments || []).map((m) => `${m.title} ›`)]
  if (kind === 'present') return (draft.moments || []).map((m) => `${m.when ? m.when + ': ' : ''}${m.title} ›`)
  if (kind === 'check') {
    return [
      ...(draft.questions || []).map((q, i) => `${i + 1}. ${q.prompt}${q.choices ? ` (${q.choices.join(', ')})` : ''}`),
      ...(draft.rejected || []).map((r) => `Left out: ${r.prompt}. ${r.why}`),
    ]
  }
  if (kind === 'exercise') {
    return [draft.title, draft.prompt, draft.injects ? `${draft.injects} ${draft.injects === 1 ? 'inject' : 'injects'}, revealed one at a time` : null, draft.roles?.length ? `Roles: ${draft.roles.join(', ')}` : null].filter(Boolean)
  }
  return []
}

/** A fact as the outline shows it: its words, and where it comes from or that it has no source yet. */
export const factLine = (fact) => (fact.source ? { text: fact.text, source: fact.source } : { text: fact.text, source: null, warning: 'No source yet' })

/**
 * The exercise controls the course bar shows. facilitator: someone who may run it (an editor); session: learn.exercise.get.
 * → { start, next, reveal, timer, end, join, idea, vote } each true when it shows
 */
export function exerciseControls(session, { canRun = false } = {}) {
  const running = session?.state === 'running' || session?.state === 'open'
  const runs = canRun && (!session || session.facilitator || session.state === 'closed')
  return {
    start: runs && (!session || session.state === 'closed'),
    next: Boolean(running && session.facilitator && session.injectsLeft > 0),
    reveal: Boolean(running && session.facilitator && session.phase === 'round'),
    timer: Boolean(running && session.facilitator),
    end: Boolean(running && session.facilitator),
    join: Boolean(running && !session.joined),
    idea: Boolean(running && session.joined && session.phase === 'round'),
    vote: Boolean(running && session.joined && session.phase === 'vote' && session.choices?.length),
  }
}

/** The words the course bar says about the exercise now. */
export function exerciseStatus(session) {
  if (!session) return 'Not started yet.'
  if (session.state === 'closed') return session.credited ? 'Ended. It counts for you.' : 'Ended.'
  const people = `${session.participants} ${session.participants === 1 ? 'person' : 'people'}`
  const last = [...(session.injects || [])].reverse().find((i) => i.text)
  if (session.phase === 'waiting') return `${people} in. Waiting for the first inject.`
  if (session.phase === 'round') return `${last ? `Inject: ${last.text} ` : ''}Add your ideas. ${people} in.`
  if (session.phase === 'vote') return `Vote on the ideas. ${people} in.`
  return `${people} in.`
}

/** The words for a builder refusal (the server's sentence, else a plain fallback). */
export function builderErrorWords(error) {
  if (error?.error === 'builder_busy') return 'The agent is already working on this course. Try again in a moment.'
  return error?.reason || error?.message || 'That did not work. Try again.'
}
