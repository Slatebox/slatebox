import { Meteor } from 'meteor/meteor'
import { check, Match } from 'meteor/check'
import CONSTANTS from '../../imports/api/common/constants'
import { OrganizationSettings } from '../../imports/api/common/models'
import { managesTeam, teamPerson } from '../common/team-person'
import { storedFileKey } from '../common/fileStore'
import { canReadSlate, findSlate } from '../common/slate-access'
import { namedTeam } from '../teams/named-team.mjs'
import { lookTeamOf } from '../teams/look-team'
import { VIEWER_FIELDS } from '../common/slate-people.mjs'
import { DEFAULT_PRESET_QUERY, defaultPreset } from '../../imports/api/common/brandSettings.mjs'
import { createOrganizationSettings, kitRead } from './organization-settings-core.mjs'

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

// What the person signed in reads of the kit of the team they have open (kitRead); more narrows it. Refused in no team, and,
// before anything of a kit is read, for a page that shows another team than that (shown: undefined for one that names none).
async function read(userId, more = {}, shown = undefined) {
  if (!userId) throw new Meteor.Error('not-authorized')
  const user = await Meteor.users.findOneAsync({ _id: userId }, { fields: VIEWER_FIELDS })
  if (shown !== undefined) namedTeam(user?.orgId, shown, { here: true, refuse: (code, message) => new Meteor.Error(code, message) })
  const may = kitRead(user, user?.orgId, await managesTeam(userId, user?.orgId))
  if (!may) throw new Meteor.Error('not-authorized', 'User does not belong to an organization')
  return OrganizationSettings.find({ $and: [may.query, more] }, { ...(may.fields && { fields: may.fields }) }).fetchAsync()
}

method[CONSTANTS.methods.organizationSettings.get] = async function get(settingId) {
  check(settingId, String)
  return (await read(this.userId, { _id: settingId }))[0]
}

// The style a slate is shown on: that of the slate's own team, for everybody who may read the slate, whichever team they have open
// (teams/look-team.js, as its presentation wears it). Whoever is no full member of that team gets the background alone, unless it
// is the team they have open: then what they read of its kit (kitRead) is theirs without a slate too, a pupil's and a co-teacher's. Undefined where the slate is not theirs to read, or not saved yet: then the person's own team answers.
async function styleOfSlate(userId, shareId, { type }) {
  const slate = await findSlate({ shareId })
  if (!slate || !await canReadSlate(userId, slate, { inPage: true })) return undefined
  const orgId = await lookTeamOf(slate)
  if (!orgId) return []
  const user = userId ? await Meteor.users.findOneAsync({ _id: userId }, { fields: VIEWER_FIELDS }) : null, place = kitRead(user, orgId)
  const may = place && (place.as === 'full' || user.orgId === orgId) ? place : null
  const rows = (more) => OrganizationSettings.find({ $and: [may?.query ?? { orgId }, more] }, { ...(may?.fields && { fields: may.fields }) }).fetchAsync()
  if (type === 'typography') return may ? rows({ type, deleted: { $ne: true } }) : []
  const style = defaultPreset(await rows(DEFAULT_PRESET_QUERY))
  if (!style) return []
  return [may ? style : { _id: style._id, ...DEFAULT_PRESET_QUERY, value: { background: style.value.background } }]
}

method[CONSTANTS.methods.organizationSettings.getByQuery] = async function getByQuery(args, page) {
  check(args, {
    type: Match.Optional(String),
    intentionId: Match.Optional(String),
    slate: Match.Optional(String), // its shareId: the style (or the fonts it names) that slate is shown in
  })
  check(page, Match.Maybe({ teamId: Match.Optional(Match.OneOf(String, null)) })) // the team the page shows (ui/common/page-team.js callForTeam)
  if (args.slate && ['preset', 'typography'].includes(args.type)) {
    const style = await styleOfSlate(this.userId, args.slate, args)
    if (style) return style
  }
  return read(this.userId, {
    deleted: { $ne: true }, // removed items are left out
    ...(args.type && { type: args.type }),
    ...(args.intentionId && { intentionId: args.intentionId }),
  }, page?.teamId)
}

method[CONSTANTS.methods.organizationSettings.getAll] = async function getAll() {
  return read(this.userId)
}

method[CONSTANTS.methods.organizationSettings.deletePreset] = async function deleteOrgPreset(data) {
  check(data, { intentionId: String, orgId: Match.Maybe(String) })
  return kit.deletePreset(this.userId, data)
}

Meteor.methods(method)
