// board-names.mjs on this server's collections: the name a board keeps of somebody.
import { Meteor } from 'meteor/meteor'
import { MongoInternals } from 'meteor/mongo'
import { MOVER_FIELDS, moverName } from '../../imports/api/common/mover-name.mjs'
import { managesTeam } from '../common/team-person'
import { projectAccess } from '../projects/access-meteor'
import { createBoardNames, keptNames } from './board-names.mjs'

const collection = (name) => MongoInternals.defaultRemoteCollectionDriver().mongo.db.collection(name)

const known = createBoardNames({
  get identities() { return collection('rosterIdentities') },
  get grants() { return collection('projectAccess') },
  get classes() { return collection('rosterClasses') },
  get organizations() { return collection('organizations') },
  driveOf: projectAccess.driveOf,
  managesTeam,
})

/**
 * What a board on `slate` ({ userId, orgId, projectId }) stores of this person: on a card they moved anyway, and on the line
 * of a rule they set. Asked anew each time: a name stored stays in the board for good.
 */
export async function nameOnBoard(userId, slate) {
  const account = await Meteor.users.findOneAsync(userId, { fields: { ...MOVER_FIELDS } })
  try {
    return moverName(account, await known(account, slate))
  } catch (error) {
    console.error('Could not tell whether a board may keep a first name:', error?.message)
    return moverName(account) // (not known to be fine)
  }
}

const shown = keptNames(nameOnBoard)
/** The same name for their open page to draw a move with before the server has stored it: kept for a while, never stored. */
export const nameShownOnBoard = (userId, slate) => shown.of(userId, slate)
/** Their account or their access changed: asked anew. */
export const forgetNameShown = (userId) => shown.forget(userId)
