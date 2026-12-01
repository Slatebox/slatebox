// The Meteor side of phones.mjs: the stored Admin › Phones choice, read at most every few seconds,
// and phonesOn() for the places a phone's token is checked.
import { Meteor } from 'meteor/meteor'
import { SystemSettings } from '../../imports/api/common/models'
import { PHONES_ID, phonesState } from './phones.mjs'

const FRESH_MS = 5000
let cached = null

export async function currentPhones({ fresh = false } = {}) {
  if (!fresh && cached && Date.now() - cached.at < FRESH_MS) return cached.state
  const stored = await SystemSettings.findOneAsync({ _id: PHONES_ID }, { fields: { on: 1, by: 1, at: 1, basis: 1 } })
  const state = phonesState(Meteor.settings, stored)
  cached = { at: Date.now(), state }
  return state
}

export const phonesOn = async () => (await currentPhones()).on

