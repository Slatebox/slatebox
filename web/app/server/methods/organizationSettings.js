import { Meteor } from 'meteor/meteor'
import { check, Match } from 'meteor/check'
import CONSTANTS from '../../imports/api/common/constants'
import { OrganizationSettings } from '../../imports/api/common/models'
import { teamPerson } from '../common/team-person'
import { storedFileKey } from '../common/fileStore'
import { createOrganizationSettings } from './organization-settings-core.mjs'

const method = {}

const kit = createOrganizationSettings({
  settings: OrganizationSettings,
  teamPerson,
  storedFileKey,
  refuse: (code, reason) => new Meteor.Error(code, reason),
})

// A change to the brand kit: the team's owner and admins (organization-settings-core.mjs, which also gives each kind of
// item its own checked shape).
method[CONSTANTS.methods.organizationSettings.save] = async function save(settingObject) {
  check(settingObject, {
    _id: Match.Optional(String),
    type: Match.Optional(String),
    value: Match.Optional(Match.OneOf(null, Object)),
    orgId: Match.Maybe(String),
    uploadedAt: Match.Optional(Number),
    deleted: Match.Optional(Boolean),
    intentionId: Match.Optional(String),
  })
  return kit.save(this.userId, settingObject)
}

method[CONSTANTS.methods.organizationSettings.get] = async function get(
  settingId
) {
  check(settingId, String)

  if (!this.userId) {
    throw new Meteor.Error('not-authorized')
  }

  const user = await Meteor.users.findOneAsync({ _id: this.userId })
  if (!user || !user.orgId) {
    throw new Meteor.Error(
      'not-authorized',
      'User does not belong to an organization'
    )
  }

  const setting = await OrganizationSettings.findOneAsync({
    _id: settingId,
    orgId: user.orgId,
  })
  return setting
}

method[CONSTANTS.methods.organizationSettings.getByQuery] =
  async function getByQuery(args) {
    check(args, {
      type: Match.Optional(String),
      intentionId: Match.Optional(String),
    })

    if (!this.userId) {
      throw new Meteor.Error('not-authorized')
    }

    const user = await Meteor.users.findOneAsync({ _id: this.userId })
    if (!user || !user.orgId) {
      throw new Meteor.Error(
        'not-authorized',
        'User does not belong to an organization'
      )
    }

    // Build the query object
    const query = {
      orgId: user.orgId,
      deleted: { $ne: true }, // Typically exclude deleted settings
    }
    if (args.type) {
      query.type = args.type
    }
    if (args.intentionId) {
      query.intentionId = args.intentionId
    }

    // Fetch and return matching settings
    const settings = await OrganizationSettings.find(query).fetchAsync()
    return settings
  }

method[CONSTANTS.methods.organizationSettings.getAll] =
  async function getAll() {
    if (!this.userId) {
      throw new Meteor.Error('not-authorized')
    }

    const user = await Meteor.users.findOneAsync({ _id: this.userId })
    if (!user || !user.orgId) {
      throw new Meteor.Error(
        'not-authorized',
        'User does not belong to an organization'
      )
    }

    return OrganizationSettings.find({ orgId: user.orgId }).fetchAsync()
  }

method[CONSTANTS.methods.organizationSettings.deletePreset] = async function deleteOrgPreset(data) {
  check(data, { intentionId: String, orgId: Match.Maybe(String) })
  return kit.deletePreset(this.userId, data)
}

Meteor.methods(method)
