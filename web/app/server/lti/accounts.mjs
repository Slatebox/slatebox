// The account a first LMS launch makes, without Meteor (meteor.js inserts it).
//
// Keyed by the LMS and its user id (services.lti.ids: 'platformId|sub'). The address the LMS sent is
// NOT put on the account, not even unverified: an LMS lets people set any address, and an account
// holding someone else's address would block that person's sign-up and could later be linked to
// their Google, GitHub, Microsoft or single sign-on identity by that address (social-signin,
// sso/accounts: an unverified address with no live credential links), while the LMS person still
// launches into it. People add and verify their own address in Slatebox.

/** The fields of a new LMS account: { profile, services }. No emails. */
export function ltiAccountFields(platform, launch, now = Date.now()) {
  const { givenName, familyName, name } = launch.user || {}
  const [first, ...rest] = String(name || '').split(' ')
  return {
    profile: { firstName: givenName || first || '', lastName: familyName || rest.join(' ') || '' },
    services: { lti: { ids: [ltiAccountKey(platform, launch)], at: new Date(now) } },
  }
}

/**
 * The name a launch gave, kept beside the person's id on the account (services.lti.names): the last one of each id, never shown
 * and gone with the account. An update pipeline, or null when the LMS sent no name.
 */
export function ltiNameUpdate(platform, launch, now = Date.now()) {
  const { firstName: first, lastName: last } = ltiAccountFields(platform, launch).profile
  if (!first && !last) return null
  const id = ltiAccountKey(platform, launch)
  const others = { $filter: { input: { $ifNull: ['$services.lti.names', []] }, cond: { $ne: ['$$this.id', { $literal: id }] } } }
  return [{ $set: { 'services.lti.names': { $concatArrays: [others, [{ $literal: { id, first, last, at: new Date(now) } }]] } } }]
}

export const ltiAccountKey = (platform, launch) => `${platform._id}|${launch.user.sub}`
