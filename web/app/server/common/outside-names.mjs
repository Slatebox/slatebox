// What a person is called to someone outside the slate's team. In the team, an account without a name shows the first part
// of its email address; anyone else reads "Teammate" (or "Someone", when it is not in the team either) instead, and a
// student account (Slatebox Classes) as classmates see it. Email addresses are never read here. No Meteor.
import { firstNameOf } from '../../imports/api/common/agent-label.mjs'
import { classmateName, isStudentAccount } from '../../imports/api/common/classroom.mjs'
import { shownName } from '../../imports/api/common/person-name.mjs'
import { shortName } from '../../imports/api/common/short-name.mjs'
import { isMemberOf, MEMBERSHIP_FIELDS } from '../teams/memberships.mjs'
import { inSlateTeam } from './slate-people.mjs'

export const TEAMMATE = 'Teammate'
export const SOMEONE = 'Someone'
// The line of a saved edit's receipt outside the team (publications.js slateOperationRuns): the canvas draws the edit alone.
export const SAVED_EDIT = 'Saved on the slate.'
export const NAME_FIELDS = Object.freeze({ ...MEMBERSHIP_FIELDS, isAnonymous: 1, isDisabled: 1, classroom: 1, 'profile.firstName': 1, 'profile.lastName': 1 })

const ofTheTeam = (account, slate) => account._id === slate?.userId || Boolean(slate?.orgId && isMemberOf(account, slate.orgId))

/** The account's name for someone outside the team of slate ({ userId, orgId }); an account that is gone is "Someone". */
export function outsideName(account, slate) {
  if (!account) return SOMEONE
  if (account.isAnonymous === true) return 'Guest'
  if (!shownName(account)) return ofTheTeam(account, slate) ? TEAMMATE : SOMEONE
  return isStudentAccount(account) ? classmateName(account.profile) : shownName(account)
}

/**
 * The name a person's own page tells everyone on the slate (collaborator-details.mjs): it reaches every screen there, so
 * it is the one for outside. '' for someone with no name who is not of the team: they are "Guest".
 */
export const pointerName = (account, slate) => {
  const name = outsideName(account, slate)
  return name === SOMEONE || name === 'Guest' ? '' : name
}

/** The name a public page or a presentation gives its author: null for one with no name, and the page names nobody. */
export const outsideAuthor = (account, slate) => {
  const name = outsideName(account, slate)
  return [TEAMMATE, SOMEONE, 'Guest'].includes(name) ? null : name
}

/** The first name an account gave itself, as agents are named with it; null without one. */
export const givenFirstName = (account) => {
  const first = account && account.isAnonymous !== true && shownName(account) ? firstNameOf({ profile: account.profile }) : SOMEONE
  return first === SOMEONE ? null : first
}

// A label that names whose agent it is: "Ada's agent", "Ada's agent · Claude".
const PERSON = /^(.*?)('s agent(?: · .*)?)$/s

/**
 * What agents suggested on a slate, as someone outside its team reads it (suggestions.mjs): an agent is named after its
 * person's own first name, and who kept, discarded, paused or let one edit directly is not said (only a name is on those
 * records, and it may be the first part of an address). Nothing stored changes.
 *   findUsers(ids)  → accounts (NAME_FIELDS)
 */
export function createOutsideSuggestions({ slate, viewerId = null, findUsers }) {
  const RUNS_FOR = /^(.* · runs for )(.*)$/s
  const named = (first, was) => (was === first || (was.startsWith(first + ' ') && /^ \S+\.$/.test(was.slice(first.length))) ? was : first)
  return {
    async actions(docs) {
      const ids = [...new Set(docs.map((doc) => doc.ownerId))].filter((id) => typeof id === 'string' && id && id !== viewerId)
      const byId = new Map(ids.length ? (await findUsers(ids)).map((user) => [user._id, user]) : [])
      return docs.map((doc) => {
        const out = { ...doc, items: (doc.items || []).map(({ decidedBy: _who, ...item }) => item) }
        if (viewerId && doc.ownerId === viewerId) return out
        const account = byId.get(doc.ownerId)
        const first = givenFirstName(account) ?? (account && ofTheTeam(account, slate) ? TEAMMATE : SOMEONE)
        if (doc.invitedBy) out.invitedBy = first
        const label = String(doc.label ?? '')
        const [, before, after] = (doc.origin === 'recipe' ? RUNS_FOR : doc.origin === 'invited' || doc.origin === 'slatebox' ? null : PERSON)?.exec(label) || []
        if (doc.origin === 'recipe' && after !== undefined) out.label = before + first
        else if (before !== undefined && named(first, before) !== before) Object.assign(out, { label: first + after, initial: first.charAt(0).toUpperCase() })
        return out
      })
    },
    controls: (controls) => ({ ...controls, pausedBy: null, modeBy: {} }),
  }
}

/**
 * → shown(docs): a slate's agent tasks (agents/agentTasks.mjs) as someone outside its team reads them. Who asked, who is on
 * it and who wrote each line go by the first name that account gave itself, else "Teammate" or "Someone"; a line from before
 * its account was kept is "Someone"'s. One's own, and the Slatebox agent's, stay. Nothing stored changes.
 *   findUsers(ids)  → accounts (NAME_FIELDS); each person is looked up once
 */
export function createOutsideTasks({ slate, viewerId = null, findUsers }) {
  const firsts = new Map()
  const OURS = ['Slatebox', 'Slatebox agent']
  const label = (was, userId) => {
    if (was === undefined || was === null || (viewerId && userId === viewerId) || (!userId && OURS.includes(was))) return was
    return (firsts.get(userId) ?? SOMEONE) + (PERSON.exec(String(was))?.[2] ?? '')
  }
  return async function shown(docs) {
    const ids = [...new Set(docs.flatMap((doc) => [doc.askedBy?.userId, doc.claim?.userId, ...(doc.log || []).map((line) => line.userId)]))]
      .filter((id) => typeof id === 'string' && id && id !== viewerId && !firsts.has(id))
    if (ids.length) {
      const byId = new Map((await findUsers(ids)).map((user) => [user._id, user]))
      for (const id of ids) firsts.set(id, givenFirstName(byId.get(id)) ?? (byId.has(id) && ofTheTeam(byId.get(id), slate) ? TEAMMATE : SOMEONE))
    }
    return docs.map((doc) => ({
      ...doc,
      ...(doc.askedBy && { askedBy: { ...doc.askedBy, label: label(doc.askedBy.label, doc.askedBy.userId) } }),
      ...(doc.claim && { claim: { ...doc.claim, label: label(doc.claim.label, doc.claim.userId) } }),
      log: (doc.log || []).map((line) => ({ ...line, by: label(line.by, line.userId) })),
    }))
  }
}

// As a comment row holds a name: the same short form (short-name.mjs).
const short = (name) => shortName({ profile: { firstName: name } })
// Whose chat lines are no account's: the Slatebox agent's and the app's own.
const AGENT_LINES = { __proto__: null, ai: 'Slatebox AI', slatebox: 'Slatebox' }
// A mention as the comment box writes it: @[display](id).
const MENTION = /@\[([^\]]*)\]\(([^)]*)\)/g
/** A comment's words with each mention as @name, on one line. */
export const mentionWords = (text) => String(text ?? '').replace(MENTION, '@$1').replace(/\s+/g, ' ').trim()
const mentionsIn = (text) => [...String(text ?? '').matchAll(MENTION)].map((m) => m[2]).filter(Boolean)

/**
 * → shown(rows): comments as someone outside the slate's team reads them, their own as they are. The names of the people
 * who wrote them and of those they mention come from the accounts now, never from the row.
 * A mention is an id its writer chose, so it gives a name only for someone the slate itself shows (its owner, whoever
 * commented on it), or for someone in the slate's team when its writer may name the team too. Anyone else, in the team or
 * not, known or made up, is "Someone": a comment is no way to ask whose an id is.
 *   findUsers(ids)  → accounts (NAME_FIELDS); each person is looked up once
 *   wroteHere(ids)  → those of ids who commented on this slate
 */
export function createOutsideComments({ slate, viewerId = null, findUsers, wroteHere }) {
  const names = new Map()
  const accounts = new Map()
  const writers = new Set(slate?.userId ? [slate.userId] : [])
  const learn = async (ids) => {
    const wanted = [...new Set(ids)].filter((id) => typeof id === 'string' && id && !names.has(id))
    if (!wanted.length) return
    const byId = new Map((await findUsers(wanted)).map((user) => [user._id, user]))
    for (const id of wanted) { accounts.set(id, byId.get(id) ?? null); names.set(id, outsideName(byId.get(id), slate)) }
  }
  const mayName = (writerId, id) => writers.has(id) ||
    Boolean(slate?.orgId && accounts.get(id) && isMemberOf(accounts.get(id), slate.orgId) && inSlateTeam(accounts.get(writerId), slate))
  const theirs = (row) => Boolean(viewerId && row.createdByUserId === viewerId)
  return async function shown(rows) {
    const others = rows.filter((row) => !theirs(row))
    const mentioned = [...new Set(others.flatMap((row) => mentionsIn(row.text)))]
    const wrote = rows.filter((row) => !row.fromAgent).map((row) => row.createdByUserId)
    for (const id of wrote) writers.add(id)
    await learn([...wrote.filter((id) => id !== viewerId), ...mentioned])
    // asked again until they have: someone named here may comment later
    const unsure = mentioned.filter((id) => accounts.get(id) && !writers.has(id))
    if (unsure.length) for (const id of await wroteHere(unsure)) writers.add(id)
    return rows.map((row) => (theirs(row) ? row : {
      ...row,
      ...(!row.fromAgent && { createdByUserName: short(names.get(row.createdByUserId) ?? SOMEONE) }),
      ...(typeof row.text === 'string' && { text: row.text.replace(MENTION, (_, _display, id) =>
        `@[${short((mayName(row.createdByUserId, id) && names.get(id)) || SOMEONE)}](${id})`) }),
    }))
  }
}

/**
 * → shown(rows): a slate's chat as someone outside the slate's team reads it, their own lines as they are. A stored line may
 * keep the name its writer's page gave it, so the name comes from the account now; a line with no account is "Someone"'s, and
 * an agent's is the agent's.
 *   findUsers(ids)  → accounts (NAME_FIELDS); each person is looked up once
 */
export function createOutsideChat({ slate, viewerId = null, findUsers }) {
  const names = new Map()
  const theirs = (row) => Boolean(viewerId && row.userId === viewerId)
  const person = (row) => (typeof row.userId === 'string' && row.userId && !(row.userId in AGENT_LINES) && !theirs(row) ? row.userId : null)
  return async function shown(rows) {
    const wanted = [...new Set(rows.map(person))].filter((id) => id && !names.has(id))
    if (wanted.length) {
      const byId = new Map((await findUsers(wanted)).map((user) => [user._id, user]))
      for (const id of wanted) names.set(id, short(outsideName(byId.get(id), slate)))
    }
    return rows.map((row) => (theirs(row) ? row : { ...row, author: AGENT_LINES[row.userId] ?? names.get(person(row)) ?? SOMEONE }))
  }
}

/**
 * Publishes a cursor's rows as this page's person may read them, kept up in the order they change; when the way they read
 * names changes, the rows on the page are sent again.
 *   name             the collection's
 *   follow(again)    → names-follow.mjs followNames, with again as its changed
 *   shown(rows)      instead of follow, one reading for good
 *   fieldsOf(row, reader)   what is sent of a row; left out, the row itself as reader([row]) gives it
 *   cleared          fields a page forgets when fieldsOf no longer gives them
 *   mayShow(row)     whether this person may be sent the row at all, asked each time it would be; one they no longer may is
 *                    taken off the page at its next change
 */
export async function publishShownComments(sub, { name, cursor, shown = null, follow = null, fieldsOf = null, cleared = {}, mayShow = null }) {
  const rows = new Map()
  const sent = new Set()
  let stopped = false
  let handle = null
  let names = null
  let last = Promise.resolve()
  sub.onStop(() => { stopped = true; handle?.stop() })
  const inOrder = (work) => {
    last = last.then(() => (stopped ? undefined : work())).catch((error) => console.error(`[${name}] publication`, error?.message))
    return last
  }
  const rowsAsRead = (list) => names.read((reader) => (reader ? reader(list) : list))
  // what the page is told of a row now: all of it, or only the fields that changed (keys)
  const tell = (id, keys = null) => names.read(async (reader) => {
    const row = { _id: id, ...rows.get(id) }
    if (mayShow && !(await mayShow(row))) return null
    if (fieldsOf) return fieldsOf(row, reader)
    const [{ _id, ...fields }] = reader ? await reader([row]) : [row]
    return fields
  }, (now) => {
    if (!now) { if (sent.delete(id)) sub.removed(name, id) }
    else if (!sent.has(id)) { sent.add(id); sub.added(name, id, now) }
    else sub.changed(name, id, keys ? Object.fromEntries(keys.map((key) => [key, now[key]])) : { ...cleared, ...now })
  })
  const again = () => {
    if (!fieldsOf) inOrder(() => rowsAsRead([...rows].map(([_id, fields]) => ({ _id, ...fields })))) // everyone in them looked up at once
    for (const id of rows.keys()) inOrder(() => (rows.has(id) ? tell(id) : undefined))
  }
  names = follow ? await follow(again) : { team: () => false, read: async (work, send = (answer) => answer) => send(await work(shown)) }
  if (stopped) return
  if (!fieldsOf && !names.team()) { // everyone in it looked up at once
    const all = await cursor.fetchAsync()
    await Promise.all([rowsAsRead(all), ...(mayShow ? all.map(mayShow) : [])])
  }
  if (stopped) return
  handle = await cursor.observeChangesAsync({
    added: (id, fields) => inOrder(() => { rows.set(id, fields); return tell(id) }),
    changed: (id, fields) => inOrder(() => {
      rows.set(id, { ...rows.get(id), ...fields })
      return tell(id, fieldsOf ? null : Object.keys(fields))
    }),
    removed: (id) => inOrder(() => { rows.delete(id); if (sent.delete(id)) sub.removed(name, id) }),
  }, { nonMutatingCallbacks: true }) // every open page holds the same rows, none a copy of its own: nothing here changes one
  if (stopped) { handle.stop(); return }
  await last
  if (!stopped) sub.ready()
}

/**
 * For someone in the team: who on a slate is only "Teammate" to the others, by the key their page tells
 * (person-key.mjs) → the name the team sees. people: the team's accounts without a name, and those this person knows by
 * another list (known-names.mjs; knownAs: as that list calls them).
 */
export const teamNamesByKey = (people, keyOf) =>
  Object.fromEntries(people.filter((user) => user.isAnonymous !== true && !shownName(user))
    .map((user) => [keyOf(user._id), user.knownAs || user.emails?.[0]?.address?.split('@')[0]]).filter(([, name]) => name))
