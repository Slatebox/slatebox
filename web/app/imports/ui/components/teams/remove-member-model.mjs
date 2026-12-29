// What the Remove dialog says before anyone confirms (MemberDialogs.jsx RemoveMemberDialog), from the
// server's organizations.removalPreview: { slateCount, slatesTo?: { id, name, you? }, account: 'kept' | 'deleted', why?, off?,
// projects? }. slatesTo: who gets their slates and projects in the team; without it they are deleted (a student's, and any on
// a server from before they were handed over). An answer that
// could not be read is said to be unread, never shown as 0 slates. Pure (scripts/remove-member.test.mjs).

/** How long the dialog waits for the answer before it says it could not check. */
export const PREVIEW_WAIT_MS = 15000

/**
 * After Remove is pressed (ms): how long the server has to answer before it is asked whether the person is still in the
 * team; how long that question has; and how long after it the question is asked again while the dialog stays open.
 * data: the answer is here, the list behind the dialog may still be a moment behind it.
 */
export const REMOVE_WAITS = Object.freeze({ answer: 20000, check: 10000, again: 5000, data: 2000 })

const UNREAD = 'We could not check what happens to their slates, so you can\'t remove them yet.'

/** Said over the new answer when the server refused because more would go, or to somebody else, than the dialog had said. */
export const CHANGED = 'This changed while the dialog was open, so nothing was removed. Read it again before you remove them.'

/** The dialog's state from the answer or the error: ready with what goes, or failed with why. */
export function removalPlan(answer, error) {
  const { slateCount, slatesTo, account, why, off, projects, scores } = answer || {}
  if (!error && Number.isInteger(slateCount) && slateCount >= 0 && ['kept', 'deleted'].includes(account)) {
    const names = Array.isArray(projects) ? projects.filter((name) => typeof name === 'string' && name) : []
    const to = typeof slatesTo?.id === 'string' && typeof slatesTo.name === 'string' && slatesTo.id && slatesTo.name
      ? { id: slatesTo.id, name: slatesTo.name, ...(slatesTo.you === true && { you: true }) } : null
    return { state: 'ready', slateCount, ...(to && { slatesTo: to }), account, ...(account === 'deleted' && why && { why }), ...(account === 'kept' && off === true && { off }), ...(Number.isInteger(scores) && scores > 0 && { scores }), ...(names.length && { projects: names }) }
  }
  // the server's refusal says why; anything else (no connection, a server error) is not theirs to read
  return { state: 'failed', message: (error?.error === 'remove-denied' && error.reason) || UNREAD }
}

const counted = (n, one, many) => (n === 1 ? `1 ${one}` : `${n} ${many}`)

/** Their slates and projects in the team go to someone (slatesTo), as when they leave by themselves. */
export function handOverLines({ slateCount, projects, slatesTo }, teamName) {
  const drives = projects?.length || 0
  if (!slateCount && !drives) return [`They own no slates in ${teamName}.`]
  const what = [...(slateCount ? [counted(slateCount, 'slate', 'slates')] : []), ...(drives ? [counted(drives, 'project', 'projects')] : [])].join(' and ')
  const one = slateCount + drives === 1
  const to = slatesTo.you ? 'you' : slatesTo.name
  const also = !slateCount ? '' : one ? ', private or not,' : ', private ones too,'
  const lines = [`Their ${what} in ${teamName}${also} ${one ? 'goes' : 'go'} to ${to}.`]
  if (drives) lines.push(`Slates other people put in ${drives === 1 ? 'that project' : 'those projects'} stay with those people.`)
  lines.push(`If they come back to ${teamName}, ${one ? 'it stays' : 'these stay'} with ${to}.`)
  return lines
}

/** Quiz scores that came with a moved team and wait for someone who never accepted; '' for none. */
export const scoresLine = (scores) => (scores > 0 ? `${counted(scores, 'quiz score', 'quiz scores')} from the old server ${scores === 1 ? 'waits' : 'wait'} for them to accept their invitation. ${scores === 1 ? 'It is' : 'They are'} deleted.` : '')

/** why: of an account that is deleted. A student's slate goes for everyone, whoever worked on it (roster/student-removal.mjs). */
export function slatesLine(slateCount, teamName, why) {
  if (slateCount === 0) return `They own no slates in ${teamName}.`
  if (why === 'student') return `The ${counted(slateCount, 'slate', 'slates')} they own in ${teamName} ${slateCount === 1 ? 'is' : 'are'} deleted for everyone, also the notes classmates added and the presentations made from ${slateCount === 1 ? 'it' : 'them'}.`
  if (slateCount === 1) return `The 1 slate they own in ${teamName} is deleted too, with the presentations made from it.`
  return `The ${slateCount} slates they own in ${teamName} are deleted too, with the presentations made from them.`
}

const NAMED = 5
/** The projects of the team they own go too (server: projects/core.mjs personLeftTeam), by name; '' when they own none. */
export function projectsLine(projects, teamName) {
  if (!projects?.length) return ''
  const shown = projects.length > NAMED + 1 ? projects.slice(0, NAMED) : projects
  const more = projects.length - shown.length
  const names = [...shown.map((name) => `“${name}”`), ...(more ? [`${more} more`] : [])]
  const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0]
  return projects.length === 1
    ? `Their project ${list} in ${teamName} is deleted too. Slates other people put in it stay with those people.`
    : `Their ${projects.length} projects in ${teamName} are deleted too: ${list}. Slates other people put in them stay with those people.`
}

/** An invitation sent and not accepted: there is nothing else to say about it. */
export const isOpenInvitation = (plan) => plan?.account === 'deleted' && plan.why === 'invitation'

/**
 * What becomes of the account. why: what the server says of one that goes (methods/team-member-slates.js goesBecause).
 * off: it is turned off, and this removal does not turn it on (a self-hosted server).
 */
export function accountLine(account, teamName, why, off = false) {
  if (account === 'kept') return `Their Slatebox account stays, and so do the slates they made outside ${teamName}.${off ? ' It is turned off and stays off.' : ''}`
  if (why === 'invitation') return 'Nobody has accepted this invitation yet. It stops working, and you can invite them again.'
  if (why === 'unused') return 'Nobody has signed in to this account yet. It is deleted too.'
  return 'Their Slatebox account is permanently deleted too. They can\'t sign in with it again.'
}

/**
 * Calls a method once. Meteor's own call is not enough for a removal: after a lost connection it sends the call again,
 * and it answers only when the page's data has caught up too, which a lost message can keep from ever happening. This one
 * is never sent twice (a connection lost meanwhile is an error, 'invocation-failed'), and it settles on the server's
 * answer. apply: Meteor.applyAsync.
 */
export const callOnce = (apply, name, args, { dataMs = REMOVE_WAITS.data } = {}) => new Promise((resolve, reject) => {
  const onResultReceived = (error, answer) => {
    if (error) reject(error)
    else setTimeout(() => resolve(answer), dataMs)
  }
  apply(name, args, { noRetry: true, returnServerResultPromise: true, onResultReceived }).then(resolve, reject)
})

/**
 * What a removal came to, from its error (null: no answer yet) and whether the person is still in the team (null: that
 * could not be read either):
 *   gone      they are out of the team
 *   refused   the server said no, and nothing was removed: its words
 *   stopped   it failed part way: not everything is done, and trying again does the rest
 *   waiting   still in the team, and the removal may still be running
 *   unknown   nobody could say
 */
export function removalState(error, inTeam) {
  if (inTeam === false) return 'gone'
  // the server's refusals come before anything is deleted (methods/team-member-slates.js, the rate limit, the check of the arguments)
  if (['remove-denied', 'unavailable', 'too-many-requests', 400].includes(error?.error)) return 'refused'
  if (inTeam !== true) return 'unknown'
  return error && error.error !== 'invocation-failed' ? 'stopped' : 'waiting'
}

export const REMOVAL_WORDS = Object.freeze({
  // a server from before a field the page sends: it takes nothing it does not know, and changes nothing
  updating: (name) => `Slatebox is being updated, so ${name} was not removed. Nothing was changed. Try again in a minute.`,
  waiting: (name, team) => `${name} is still in ${team}. The server has not said that the removal is done, and it may still be running. This is checked again every few seconds. If nothing changes in a minute, close this and try again.`,
  unknown: (name, team) => `We could not check whether ${name} was removed from ${team}. Your connection may be down. This is checked again every few seconds.`,
  stopped: (name, team, handedOver) => (handedOver
    ? `Removing ${name} from ${team} stopped part way, so some of their slates may have moved already. Nothing is lost. Read what is left, then try again.`
    : `${name} is still in ${team}. The removal stopped part way, so some of what goes with them may be deleted already. Read what is left, then try again.`),
})

/** Taking back an invitation (MemberDialogs.jsx TakeBackDialog): the same words whoever it was sent to. */
export const TAKE_BACK_WORDS = Object.freeze({
  title: (name) => `Take back the invitation to ${name}?`,
  body: (teamName) => `The invitation in their email no longer counts, and they don't join ${teamName}. You can invite them again later.`,
  done: (name) => `The invitation to ${name} was taken back.`,
})

