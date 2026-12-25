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

/** The name a launch gave: { first, last }, or null when the LMS sent none. */
export function ltiLaunchName(launch) {
  const { firstName: first, lastName: last } = ltiAccountFields({}, launch).profile
  return first || last ? { first, last } : null
}

/** In an update pipeline: a list kept on services.lti (names, asks) without the row of one id. */
export const withoutId = (list, id) => ({ $filter: { input: { $ifNull: [`$services.lti.${list}`, []] }, cond: { $ne: ['$$this.id', { $literal: id }] } } })

/**
 * The name a launch gave, kept beside the person's id on the account (services.lti.names): the last one of each id, gone with
 * the account. A question about the id's name (launch-names.mjs) is answered with it. An update pipeline, or null when the LMS
 * sent no name.
 */
export function ltiNameUpdate(platform, launch, now = Date.now()) {
  const name = ltiLaunchName(launch)
  if (!name) return null
  const id = ltiAccountKey(platform, launch)
  return [{ $set: {
    'services.lti.names': { $concatArrays: [withoutId('names', id), [{ $literal: { id, ...name, at: new Date(now) } }]] },
    'services.lti.asks': { $cond: [{ $isArray: '$services.lti.asks' }, withoutId('asks', id), '$$REMOVE'] },
  } }]
}

export const ltiAccountKey = (platform, launch) => `${platform._id}|${launch.user.sub}`
