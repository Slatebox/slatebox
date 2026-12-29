// Reads that say when they failed. Meteor's own (findOneAsync, fetchAsync, userAsync) write a failed read into the log and
// answer as if there were no row (_rawNextObjectPromise in its mongo package), so whoever asks takes it for a no. These read
// with the driver. At a door they answer as Meteor's own do; within onlyKnown a failure is a failure (known-answer.mjs).
// A field that holds a Mongo type of its own (binary, decimal) comes as the driver gives it.
import { Meteor } from 'meteor/meteor'
import { notKnown, onlyKnown } from './known-answer.mjs'

async function known(read, otherwise) {
  try { return await read() } catch (error) {
    const answer = notKnown(error, otherwise)
    console.error(error) // as Meteor's own does
    return answer
  }
}

// Meteor opens the driver with ignoreUndefined: a field that is undefined would be left out, and the query be answered for
// everybody. Asked for nobody, these answer nobody.
const asksAll = (query) => Object.values(query).includes(undefined)

/** The row, or undefined when there is none. */
export const readOne = async (collection, query, fields) => asksAll(query) ? undefined
  : known(async () => await collection.rawCollection().findOne(query, { projection: fields }) ?? undefined, undefined)

/** The rows, none when there are none. */
export const readAll = async (collection, query, fields) => asksAll(query) ? [] : known(() => collection.rawCollection().find(query, { projection: fields }).toArray(), [])

/** What ask answers, or null when a read in it failed: for a door that must tell "nothing there" from "not known". Within onlyKnown a failure stays one. */
export async function knownOrNull(ask) {
  try { return await onlyKnown(ask) } catch (error) { return notKnown(error, null) }
}

/**
 * The account a publication is asked for (its team, unless other fields are named), or undefined when there is none. When
 * it cannot be read the publication fails, and the page asks again (imports/ui/common/kept-feed.mjs): it is never sent the
 * empty answer of someone without a team.
 */
export const askingPerson = async (userId, fields = { orgId: 1 }) => (userId ? onlyKnown(() => readOne(Meteor.users, { _id: userId }, fields)) : undefined)
