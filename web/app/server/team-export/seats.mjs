// Whose place in a moved team becomes the mover's, and who waits for theirs (import-core confirmMove). A place is what the
// import wrote for one person: their slates, comments, presentations, library drafts and roles. Pure, from the placeholders' rows.
//
// - By address a place goes only to whoever has confirmed that address here, and only if the old server had confirmed it too:
//   anyone could have typed it, there or here. Every other place waits until its person accepts an invitation (acceptJoin).
// - The owner's place goes to a mover whose addresses stand in the file for nobody else: only somebody who may take the whole
//   team out can move it, so an owner who has another address here still gets their own slates. A mover who does stand in the
//   file as somebody else, by an address confirmed or only typed here, never gets it, and the owner is asked like everyone.
//   An owner who was turned off there is somebody else than the mover for sure: that place waits.
import { shownName } from '../../imports/api/common/person-name.mjs'
import { CLAIM_WORDS, PEOPLE_CLAIMS, extraClaims, roleOf } from '../../imports/ui/components/teams/team-roles.mjs'

const lower = (text) => (typeof text === 'string' ? text.trim().toLowerCase() : '')
const addressOf = (row) => row?.importPlaceholder?.email || null
/** The address of this place, if the old server had confirmed it. */
export const confirmedThere = (row) => (row?.importPlaceholder?.emailVerified === true && addressOf(row)) || null
/** Every address this account has here, confirmed or only typed, as [{ address, verified }]. */
export const addressesOf = (user) => (Array.isArray(user?.emails) ? user.emails : []).filter((own) => lower(own?.address)).map((own) => ({ address: lower(own.address), verified: own.verified === true }))

/**
 * rows: the moved team's placeholders. emails: the mover's addresses (addressesOf).
 * → { place: 'yours' | 'owner' | 'waits', seats: [rows the mover takes], name, says }: says is the sentence the mover reads before they agree.
 */
export function moverSeats(rows, emails = []) {
  const here = new Map()
  for (const { address, verified } of emails) here.set(address, here.get(address) || verified)
  const mine = rows.filter((row) => here.has(addressOf(row)))
  const sure = mine.filter((row) => confirmedThere(row) && here.get(addressOf(row)))
  if (sure.length) return { place: 'yours', seats: sure, name: shownName(sure[0]), says: 'Your slates from the old server come to your account.' }
  const owners = rows.filter((row) => row.isOrgOwner && !row.importPlaceholder?.turnedOff) // which place came as the owner's: data of the move, nobody's right here
  const owner = owners.find((row) => mine.includes(row)) || owners[0] || null
  if (owner && mine.every((row) => row === owner)) {
    if (mine.length) return { place: 'yours', seats: [owner], name: shownName(owner), says: 'Your slates from the old server come to your account.' }
    return { place: 'owner', seats: [owner], name: shownName(owner), says: `Nobody in this team has your address, so you take its owner's place: the slates of ${shownName(owner)} come to your account.` }
  }
  if (!mine.length) return { place: 'waits', seats: [], name: null, says: null }
  const other = mine.find((row) => row !== owner)
  const why = confirmedThere(other) ? `Your address ${addressOf(other)} isn't confirmed here` : `The old server never confirmed your address ${addressOf(other)}`
  return {
    place: 'waits', seats: [], name: shownName(other),
    says: `${why}, so the slates of ${shownName(other)} wait. Once the team is live, invite that address and accept the invitation to get them.`,
  }
}

// The role somebody had in the old team, in the words of the team page: 'Admin', 'Custom: See the team list', 'Member: Create team slates'. '' for a
// plain member.
function roleThere({ owner, roles = [] }) {
  const role = roleOf({ isOrgOwner: owner === true, claimIds: roles })
  const claims = [...(role.id === 'custom' ? PEOPLE_CLAIMS.filter((id) => roles.includes(id)) : []), ...(['owner', 'admin'].includes(role.id) ? [] : extraClaims(roles))]
  if (role.id === 'member' && !claims.length) return ''
  return [role.label, claims.map((id) => CLAIM_WORDS[id]?.label || id).join(', ')].filter(Boolean).join(': ')
}
/**
 * Who had a role in the old team, and which: [{ name, email, role }]. people: the report's (name, email, owner, roles).
 * taken: the places the mover takes, who is not somebody to give a role to.
 */
export function rolesHad(people, taken = []) {
  const own = (person) => taken.some((row) => addressOf(row) === (person.email || null) && shownName(row) === (person.name || shownName({})))
  return (people || []).filter((person) => !person.created && !own(person)).map((person) => ({ name: person.name || person.email || 'Someone without a name', email: person.email || null, role: roleThere(person) })).filter((one) => one.role)
}
/** What the mover reads when a team moves into theirs: roles stay behind, and who had which (rolesHad). Undefined for nobody. */
export function rolesWords(had) {
  if (!had?.length) return undefined
  const more = had.length > NAMED ? ` and ${had.length - NAMED} more` : ''
  return `Everybody who comes is a member of your team, without the role they had: ${had.slice(0, NAMED).map((one) => `${one.name} (${one.role})`).join(', ')}${more}. You can give roles on the team page.`
}

/** What whoever takes a place reads of quiz results that came for an address nobody confirmed on their account (moved-results.mjs); undefined for none. */
export function scoresWaitWords(count, address) {
  if (!count) return undefined
  const one = count === 1
  return `${count} quiz result${one ? '' : 's'} that came for ${address} wait${one ? 's' : ''} until that address is confirmed on your account. If it is not within 12 months, ${one ? 'it is' : 'they are'} deleted. Nobody else is shown ${one ? 'it' : 'them'}.`
}

/** What the mover reads of people who left the team, or closed their account, while the move stood still; undefined for none. */
export function leftWords(people) {
  if (!people.length) return undefined
  const one = people.length === 1
  return `${people.slice(0, NAMED).join(', ')}${people.length > NAMED ? ` and ${people.length - NAMED} more` : ''} ${one ? 'is' : 'are'} not in the team any more, so the slates that came for them are yours.`
}

/** What the mover reads of slates that were open where they came from and stay private: their sharing changed here before the team was live. */
export function privateWords(names) {
  if (!names?.length) return undefined
  const one = names.length === 1
  return `${one ? 'This slate stays' : 'These slates stay'} private, because ${one ? 'its' : 'their'} sharing changed here before the team was live: ${names.slice(0, NAMED).join(', ')}${names.length > NAMED ? ` and ${names.length - NAMED} more` : ''}. To open ${one ? 'it' : 'one'} again, use its Share window.`
}

const WHY = {
  turned_off: 'turned off in the old team, so not invited',
  unverified: 'the old server never confirmed this address',
  taken: 'another account here already uses this address',
  no_mail: "this server can't send email, so an invitation link has to be handed over",
  not_invited: 'not invited yet',
  no_address: 'no email address came along, so nobody can be invited',
}
const NAMED = 100

/**
 * Who still waits, once the team is live: every place no invitation is out for. rows: the placeholders that are left, as they
 * are now. invited: what the invitations said. mailHere: whether this server sends email. emails: the mover's, to say which is theirs.
 * → { waiting: ['Bob B (bob@acme.test): why'], note } (note null when nobody waits). The mover's own first.
 */
export function whoWaits(rows, { invited = {}, mailHere = true, emails = [], now = Date.now() } = {}) {
  const why = (row) => {
    const email = addressOf(row)
    if (!email) return 'no_address'
    // an invitation is out (invite.mjs): the address was written for the enrollment email, or an account here was asked
    if (row.emails?.length || new Date(row.importPlaceholder.join?.expiresAt || 0).valueOf() > now) return null
    if (row.importPlaceholder.turnedOff) return 'turned_off'
    if (confirmedThere(row) === null) return 'unverified'
    if ((invited.needsConsent || []).includes(email)) return 'taken'
    return mailHere ? 'not_invited' : 'no_mail'
  }
  const left = rows.map((row) => ({ row, why: why(row), own: emails.some((mine) => mine.address === addressOf(row)) })).filter((one) => one.why)
  if (!left.length) return { waiting: [], note: null }
  left.sort((a, b) => Number(b.own) - Number(a.own) || Number(a.why === 'not_invited') - Number(b.why === 'not_invited'))
  const waiting = left.slice(0, NAMED).map(({ row, why: reason, own }) => `${own ? 'You, ' : ''}${shownName(row)}${addressOf(row) ? ` (${addressOf(row)})` : ''}: ${WHY[reason]}`)
  if (left.length > NAMED) waiting.push(`and ${left.length - NAMED} more`)
  const check = left.some((one) => one.why === 'unverified') ? ' Before you invite an address the old server never confirmed, check with that person that it is theirs.' : ''
  return { waiting, note: `These places wait, with their slates, until each person accepts an invitation.${check}` }
}
