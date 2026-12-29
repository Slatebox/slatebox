/* eslint-disable no-underscore-dangle */
// A team's brand kit on the server (organizationSettings.js mounts it): everyone in the team reads it (kitRead: who is there
// by a class reads the colors, the fonts and the slate style, as their slates need them), its owner and admins change it, and every value is kept only as its type allows (imports/api/common/team-style.mjs).
// No Meteor: its stores are handed in (scripts/team-style.test.mjs).
import { SETTING_TYPES, plainSetting } from '../../imports/api/common/team-style.mjs'
import { DEFAULT_PRESET_QUERY } from '../../imports/api/common/brandSettings.mjs'
import { placeInTeam } from '../common/slate-people.mjs'
import { inFileStore, uploaderOf } from '../common/upload-keys.mjs'
import { isMemberOf } from '../teams/memberships.mjs'
import { namedTeam } from '../teams/named-team.mjs'

export const ADMINS_ONLY = 'Only team admins can change the brand kit.'

// What a slate takes from the kit when it is made or drawn, and nothing else a row may hold.
const LOOK = Object.freeze({ $or: [{ type: 'color' }, { type: 'typography' }, { ...DEFAULT_PRESET_QUERY }], deleted: { $ne: true } })
const LOOK_FIELDS = Object.freeze(Object.fromEntries(['orgId', 'type', 'intentionId', 'createdAt', 'updatedAt', ...['name', 'value', 'role', 'background',
  'categoryStyles', 'noteStyles', 'categoryFont', 'categoryFontSize', 'noteFont', 'noteFontSize', 'presentationMenuBgColorKey', 'presentationControlsColorKey'].map((key) => `value.${key}`)].map((key) => [key, 1])))

/**
 * What this person reads of team orgId's kit: { as, query, fields }, or null for who is not in it. A full member all that is in
 * use; who manages it (its owner and admins) also what was taken out of it, which the brand kit page puts back; a student or a
 * co-teacher of a class (Slatebox Classes) what gives a slate its look. user: read with VIEWER_FIELDS.
 */
export function kitRead(user, orgId, manages = false) {
  const place = placeInTeam(user, orgId)
  if (!place) return null
  if (place === 'class') return { as: 'class', query: { orgId, ...LOOK }, fields: LOOK_FIELDS }
  return manages ? { as: 'manager', query: { orgId } } : { as: 'full', query: { orgId, deleted: { $ne: true } } }
}

const ordinaryPicture = (url) => {
  const at = URL.canParse(url) ? new URL(url) : null
  return at?.protocol === 'https:' && !at.username && !at.password && /\.(?:png|jpe?g|webp|gif)$/i.test(at.pathname)
}

/**
 * The team's logo as a player shows it: one in our own file store, or an ordinary picture on a secure page (from before
 * logos were uploaded here), to everyone; any other only to people in team orgId now. base: the store's address; viewer() → the viewer's account, or null.
 */
export const playerLogo = async (url, { base, orgId, viewer }) =>
  (typeof url === 'string' && url && (inFileStore(url, base) || ordinaryPicture(url) || isMemberOf(await viewer(), orgId)) ? url : null)

/**
 * settings: the collection (findOneAsync, updateAsync, insertAsync, removeAsync). teamPerson(userId, orgId?) →
 * { orgId, isAdmin } | null (common/team-person.js). storedFileKey(url) → the key of a file this server keeps, or null.
 * refuse(code, reason) → the error to throw.
 */
export function createOrganizationSettings({ settings, teamPerson, storedFileKey, refuse, now = () => new Date() }) {
  // orgId: the team the page shows, which must still be the person's own (teams/named-team.mjs)
  async function admin(userId, orgId) {
    if (!userId) throw refuse('not-authorized', 'Sign in first.')
    const person = await teamPerson(userId)
    if (!person?.orgId) throw refuse('not-authorized', 'User does not belong to an organization')
    namedTeam(person.orgId, orgId, { refuse })
    if (!person.isAdmin) throw refuse('not-authorized', ADMINS_ONLY)
    return person
  }

  // A logo is a picture someone of the team uploaded here, or the one the team already has (an undo puts it back).
  async function checkLogo(url, orgId, existing) {
    if (!url || url === existing?.value?.url) return
    const uploader = uploaderOf(storedFileKey(url), { pictures: true })
    if (uploader && (await teamPerson(uploader, orgId))) return
    if (await settings.findOneAsync({ orgId, type: 'logo', 'value.url': url }, { fields: { _id: 1 } })) return
    throw refuse('invalid-logo', 'Upload the logo as a file.')
  }

  async function save(userId, input) {
    const { orgId } = await admin(userId, input.orgId)
    const existing = input._id ? await settings.findOneAsync({ _id: input._id, orgId }) : null
    const type = input.type ?? existing?.type
    if (!SETTING_TYPES.includes(type) || (existing && existing.type !== type)) throw refuse('invalid-setting', 'The brand kit has no such item.')
    const value = input.value ? plainSetting(type, input.value) : null
    if (input.value && !value) throw refuse('invalid-setting', 'That is not a value of the brand kit.')
    if (type === 'logo' && value) await checkLogo(value.url, orgId, existing)
    const at = now()
    if (existing) {
      await settings.updateAsync({ _id: existing._id, orgId }, {
        $set: {
          ...(value && { value }),
          ...(input.deleted !== undefined && { deleted: input.deleted }),
          ...(input.intentionId && { intentionId: input.intentionId }),
          updatedAt: at,
        },
      })
      return existing._id
    }
    // A new item, under an id of the page's own or one made here. An id another team uses is not this team's to take.
    if (input._id && input.deleted) throw refuse('not-found', 'Setting not found')
    if (input._id && await settings.findOneAsync({ _id: input._id }, { fields: { _id: 1 } })) throw refuse('not-authorized', 'Cannot modify settings for another organization')
    const id = await settings.insertAsync({ ...input, orgId, type, ...(value && { value }), createdAt: at, updatedAt: at })
    return input._id ?? id
  }

  async function deletePreset(userId, { intentionId, orgId: named }) {
    const { orgId } = await admin(userId, named)
    const preset = await settings.findOneAsync({ orgId, intentionId, type: 'preset' })
    if (!preset) return
    if (await settings.removeAsync({ _id: preset._id, orgId }) !== 1) throw refuse('delete-failed', 'The style could not be removed. Try again.')
  }

  return { save, deletePreset }
}
