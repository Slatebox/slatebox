// The sound of a slate's presentation, the Meteor side: core.mjs on its collections, the account and class of whoever asks (what
// gate.mjs decides by), the meter, and what goes when a slate or an account does. The presentations.*Sound actions
// (server/actions/sound.mjs) reach it as deps.slateSound, always with the id of an account, never with facts of their own.
import { Meteor } from 'meteor/meteor'
import { Mongo, MongoInternals } from 'meteor/mongo'
import { Random } from 'meteor/random'
import { runAIAction, chargeFixed } from '../metering/context.mjs'
import { workOn } from '../teams/working-on.mjs'
import { Organizations } from '../../imports/api/common/models'
import { addRemovalHooks } from '../removal-hooks.mjs'
import { staffReach } from '../roster/staff-reach-meteor'
import { createSlateSound } from './core.mjs'
import { createFacts, createPersonFacts } from './facts.mjs'
import { createMusicMeter } from './meter.mjs'
import { musicProvider } from './gate.mjs'

export const SlateSounds = new Mongo.Collection('slateSounds')
export const SlateSoundTracks = new Mongo.Collection('slateSoundTracks')
export const SlateSoundParts = new Mongo.Collection('slateSoundParts')
export const SlateSoundUses = new Mongo.Collection('slateSoundUses')
const collection = (name) => MongoInternals.defaultRemoteCollectionDriver().mongo.db.collection(name)
const ACCOUNT = { _id: 1, isAnonymous: 1, orgId: 1, teams: 1, classroom: 1, education: 1 }
const accountOf = (id) => (typeof id === 'string' && id ? Meteor.users.rawCollection().findOne({ _id: id }, { projection: ACCOUNT }) : null)

const collections = () => ({ organizations: Organizations.rawCollection(), rosterClasses: collection('rosterClasses'), ltiPlatforms: collection('ltiPlatforms'), ltiClasses: collection('ltiClasses') })
const factsOf = createFacts({ accountOf, classOfProject: (projectId) => staffReach.classOfProject(projectId), collections }), personFacts = createPersonFacts({ collections })

const charge = createMusicMeter({ runAIAction, chargeFixed, log: console })
async function meter(order, make) {
  try { return await workOn(order, () => charge(order, make)) } catch (error) {
    if (error?.error === 'pro-images') throw new Meteor.Error('pro-images', 'Music from a description comes with Slatebox Pro or a balance. Slatebox\'s own music is free.', error.details)
    throw error
  }
}

const store = createSlateSound({
  sounds: SlateSounds.rawCollection(), tracks: SlateSoundTracks.rawCollection(), parts: SlateSoundParts.rawCollection(), uses: SlateSoundUses.rawCollection(),
  newId: () => Random.id(), provider: () => musicProvider(process.env, Meteor.settings), factsOf, personFacts, meter, log: console,
})
export const slateSound = {
  read: async (slate, userId) => store.read(slate, await accountOf(userId)),
  set: async (slate, userId, change) => store.set(slate, await accountOf(userId), change),
  make: async (slate, userId, asked, how) => store.make(slate, await accountOf(userId), asked, how),
  part: async (slate, userId, id, index) => store.part(slate, await accountOf(userId), id, index),
  choices: async (slate, userId, may) => store.choices(slate, await accountOf(userId), may),
  sample: async (slate, userId, id, may) => store.sample(slate, await accountOf(userId), id, may),
  readItem: async (sound, userId) => store.readItem(sound, await accountOf(userId)),
  itemPart: async (sound, userId, id, index) => store.itemPart(sound, await accountOf(userId), id, index),
  keep: async (slate, userId, sound) => store.keep(slate, await accountOf(userId), sound),
  reuse: async (slate, userId, id, may) => store.reuse(slate, await accountOf(userId), id, may),
}

addRemovalHooks({ slatesRemoved: (ids) => store.removeSlates(ids), accountRemoved: (userId) => store.removeAccount(userId) })
