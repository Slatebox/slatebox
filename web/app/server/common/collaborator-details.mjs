// What collaborators.init hands a canvas: who this person is to their peers on the slate (a name, a
// colour, a key counted once across their tabs) and, when the collaboration relay is set up and the
// person may open the slate, the token to join its room (relay-token.mjs). Without the relay's key
// pair (settings.slateboxAPI) the details still come back, with no credential: the canvas keeps
// working, its visit is recorded and its saves go through; only live editing between people waits
// for the relay.
//
// access is relayAccess's answer (relay-access.mjs): { code, role, room }. Only code 'ok' gets
// relay params, for that room and role; anything else gets none and says why in relayCode.
// The old bearer/timestamp credential is valid on every room, never expires and writes, so it is
// off by default. Only with the rollout override settings.relay.legacy === true does it ride
// along, for engines that do not send the token yet (the relay takes it only with
// RELAY_ALLOW_LEGACY=true), and then only to a person the access check gave write: a viewer, a
// slate's picture (readOnly) or anyone refused never gets it.
import { collabCredential } from './api-signature.mjs'
import { environmentOf, mintRoomToken, RELAY_TOKEN_TTL_SECONDS } from './relay-token.mjs'
import { personKeyFor } from './person-key.mjs'
import { guestNameFor, personCursorColour } from '../../imports/api/common/guest-name.mjs'
import { pointerName, teamNamesByKey } from './outside-names.mjs'

const isKey = (value) => typeof value === 'string' && value.length > 0

export const legacyRelayAllowed = (settings) => settings?.relay?.legacy === true

/**
 * The relay params for one room and role: { token, exp }, and with the override, for write, the legacy pair.
 * short: the token's short limit, in seconds; exp is then that limit, when the engine is to have renewed it.
 */
export function relayParams({ settings, access, now, legacy = legacyRelayAllowed(settings), short = null }) {
  const { publicKey, secretKey } = settings?.slateboxAPI ?? {}
  if (!isKey(publicKey) || !isKey(secretKey) || access?.code !== 'ok') return null
  // A token ends no later than the protected link it came through (access.until, relay-access.mjs).
  const at = now ? now.valueOf() : Date.now()
  const left = Number.isFinite(access.until) ? Math.floor((access.until - at) / 1000) : null
  if (left !== null && left <= 0) return null
  const { token, exp: end, soft } = mintRoomToken({ publicKey, secretKey, room: access.room, role: access.role,
    ...(now ? { now: now.valueOf() } : {}), ...(left !== null && left < RELAY_TOKEN_TTL_SECONDS && { ttlSeconds: left }), shortSeconds: short, env: environmentOf(settings) })
  const exp = soft ?? end
  if (!legacy || access.role !== 'write') return { token, exp }
  // The legacy credential is signed with the Slatebox API key over a stamp that is never an ISO
  // instant, so it cannot be replayed as a signed HTTP hook request (api-signature.mjs).
  const { bearer, timestamp } = collabCredential({ publicKey, secretKey, ...(now ? { now: new Date(now.valueOf()) } : {}) })
  return { token, exp, bearer, timestamp }
}

/** slate: { userId, orgId } of the slate; teammates: its team's accounts without a name, given only for someone in that team. */
export default function collaboratorDetails({ user, userId, id, shareId, settings, fallbackSecret, now, access, short = null, slate = null, teammates = [] }) {
  const { publicKey, secretKey } = settings?.slateboxAPI ?? {}
  const relay = isKey(publicKey) && isKey(secretKey)
  const wsParams = relay ? relayParams({ settings, access, now, short }) : null
  // A visitor browsing an unlisted or public slate may have no user at all.
  const person = user || { _id: 'guest', isAnonymous: true }
  const { isAnonymous } = person
  // Each of a person's tabs on this slate gets the same key, colour and name, so peers count them
  // once and every viewer (and every pointer on the canvas) calls them the same.
  const keyOf = (who, visitorId = '') => personKeyFor({
    userId: who, visitorId, slate: typeof shareId === 'string' ? shareId.slice(0, 64) : '',
  }, relay ? secretKey : fallbackSecret)
  const personKey = keyOf(userId || null, typeof id === 'string' ? id.slice(0, 64) : '')
  // Their page tells this name to every screen on the slate, also outside the team.
  const accountName = isAnonymous ? '' : pointerName(person, slate)
  return {
    isAnonymous,
    // (someone with an account is never given a made-up guest's name: "Guest" where nobody may be told theirs)
    userName: accountName || (isAnonymous ? guestNameFor(personKey) : 'Guest'),
    personKey,
    // the team's own names for people who are only "Teammate" to the others
    ...(teammates.length > 0 && { teamNames: teamNamesByKey(teammates, keyOf) }),
    wsUrl: settings?.public?.wsUrl,
    wsParams,
    // Why there are no relay params ('relay-off' when the relay is not set up), and the room role.
    relayCode: relay ? (access?.code ?? 'no-access') : 'relay-off',
    relayRole: wsParams ? access.role : null,
    // The person's own colour, from their key; never one an agent's pointer uses (agent-colors.mjs):
    // near one, the same hue is tried darker, so a guest's name still says its colour and it reads on white.
    color: personCursorColour(personKey),
  }
}
