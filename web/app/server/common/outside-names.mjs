// What a person is called to someone outside the slate's team. In the team, an account without a name shows the first part
// of its email address; anyone else reads "Teammate" (or "Someone", when it is not in the team either) instead, and a
// student account (Slatebox Classes) as classmates see it. Email addresses are never read here. No Meteor.
import { classmateName, isStudentAccount } from '../../imports/api/common/classroom.mjs'
import { shownName } from '../../imports/api/common/person-name.mjs'
import { shortName } from '../../imports/api/common/short-name.mjs'
import { isMemberOf, MEMBERSHIP_FIELDS } from '../teams/memberships.mjs'
import { inSlateTeam } from './slate-people.mjs'

export const TEAMMATE = 'Teammate'
export const SOMEONE = 'Someone'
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
 * it is the one for outside. '' for someone with no name who is not of the team: they are named as a guest is.
 */
export const pointerName = (account, slate) => {
  const name = outsideName(account, slate)
  return name === SOMEONE || name === 'Guest' ? '' : name
}

// As a comment row holds a name: the same short form (short-name.mjs).
const short = (name) => shortName({ profile: { firstName: name } })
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

/** Publishes a cursor's comments as shown(rows) gives them, kept up in the order they change. name: the collection's. */
export async function publishShownComments(sub, { name, cursor, shown }) {
  const rows = new Map()
  let stopped = false
  let handle = null
  let last = Promise.resolve()
  sub.onStop(() => { stopped = true; handle?.stop() })
  const inOrder = (work) => {
    last = last.then(() => (stopped ? undefined : work())).catch((error) => console.error('[comments] publication', error?.message))
    return last
  }
  const seen = async (id) => {
    const [{ _id, ...fields }] = await shown([{ _id: id, ...rows.get(id) }])
    return fields
  }
  await shown(await cursor.fetchAsync()) // everyone in it looked up at once
  handle = await cursor.observeChangesAsync({
    added: (id, fields) => inOrder(async () => { rows.set(id, fields); sub.added(name, id, await seen(id)) }),
    changed: (id, fields) => inOrder(async () => {
      rows.set(id, { ...rows.get(id), ...fields })
      const now = await seen(id)
      sub.changed(name, id, Object.fromEntries(Object.keys(fields).map((key) => [key, now[key]])))
    }),
    removed: (id) => inOrder(() => { rows.delete(id); sub.removed(name, id) }),
  })
  if (stopped) { handle.stop(); return }
  await last
  sub.ready()
}

/**
 * For someone in the team: who on a slate is only "Teammate" to the others, by the key their page tells
 * (person-key.mjs) → the name the team sees. people: the team's accounts without a name.
 */
export const teamNamesByKey = (people, keyOf) =>
  Object.fromEntries(people.filter((user) => user.isAnonymous !== true && !shownName(user))
    .map((user) => [keyOf(user._id), user.emails?.[0]?.address?.split('@')[0]]).filter(([, name]) => name))
