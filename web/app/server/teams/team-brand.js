// A team's brand kit as this person reads it (methods/organization-settings-core.mjs kitRead): the colors, the logo in use, the one default
// preset and its fonts, for brandKitFrom. Nothing for who is not in the team.
import { Meteor } from 'meteor/meteor'
import { OrganizationSettings } from '../../imports/api/common/models'
import { currentLogo, defaultPreset } from '../../imports/api/common/brandSettings.mjs'
import { VIEWER_FIELDS } from '../common/slate-people.mjs'
import { kitRead } from '../methods/organization-settings-core.mjs'

export async function teamBrand(orgId, userId) {
  const may = kitRead(await Meteor.users.findOneAsync({ _id: userId }, { fields: VIEWER_FIELDS }), orgId)
  if (!may) return {}
  const settings = await OrganizationSettings.find(may.query, { ...(may.fields && { fields: may.fields }) }).fetchAsync()
  const fonts = {}
  for (const setting of settings) if (setting?.type === 'typography' && setting.value?.name && setting.value.value) fonts[setting.value.name] = setting.value.value
  return { colors: settings.filter((s) => s?.type === 'color'), logo: currentLogo(settings, 'squareLogo'), preset: defaultPreset(settings), fonts }
}
