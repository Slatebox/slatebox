/* eslint-disable no-underscore-dangle, import/prefer-default-export */
import { Meteor } from 'meteor/meteor'
import CONSTANTS from '../../imports/api/common/constants'
import { Permissions } from '../../imports/api/common/models'
import { asMemberOf } from '../teams/memberships.mjs'
import { departedHolds } from '../roster/departed-meteor'
import { readOne } from './known-read'

/**
 * A person as the team rules see them: their team, whether they own it, whether they are an admin
 * of it (the owner always is). Null when there is no such account. inOrgId: the person as that team
 * sees them (a person may be in several teams, server/teams), a membership the team turned off
 * included, null when they are not in it at all; without it, their current team. A read that fails answers as if there were
 * no row, and within onlyKnown (a feed that asks again) it is a failure, never a no (known-read.js).
 */
export async function teamPerson(userId, inOrgId) {
  const found = await readOne(Meteor.users, { _id: userId }, { orgId: 1, isOrgOwner: 1, teams: 1 })
  if (!found) return null
  const person = inOrgId !== undefined ? asMemberOf(found, inOrgId) : found
  if (!person) return null
  // off a school's roster, the class team they still hold is not theirs to run (roster/departed.mjs)
  const held = Boolean(person.orgId) && await departedHolds.heldTeam(userId, person.orgId)
  const admin = !held && Boolean(person.orgId) && (person.isOrgOwner === true ||
    Boolean(await readOne(Permissions, { userId, orgId: person.orgId, claimId: CONSTANTS.claims.admin._id }, { _id: 1 })))
  return { _id: person._id, orgId: person.orgId, isOrgOwner: !held && person.isOrgOwner === true, isAdmin: admin }
}

/**
 * A team owner's or admin's right has one rule, for every door: ownsTeam / managesTeam.
 * scripts/team-owner-reads.test.mjs fails on a new direct read of the flag for a right.
 */
export async function ownsTeam(userId, orgId) {
  if (typeof userId !== 'string' || !userId || typeof orgId !== 'string' || !orgId) return false
  return Boolean((await teamPerson(userId, orgId))?.isOrgOwner)
}

/** The team's owner or a holder of its admin claim, now (ownsTeam). */
export async function managesTeam(userId, orgId) {
  if (typeof userId !== 'string' || !userId || typeof orgId !== 'string' || !orgId) return false
  return Boolean((await teamPerson(userId, orgId))?.isAdmin)
}
