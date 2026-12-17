// A person's short name, as comments, mentions and the account menu show it (no Meteor: tested in node).

const MAX = 10

/** The name shown for a person: first and last name, else the email's first part, else Guest; cut at 10 characters. */
export function shortName(user) {
  let name = ''
  if (!user || user.isAnonymous === true) name = 'Guest'
  else if (user.profile?.firstName) name = `${user.profile.firstName} ${user.profile.lastName ?? ''}`.trim()
  else name = user.emails?.[0]?.address?.split('@')[0] || 'Guest'
  return name.length > MAX ? `${name.substring(0, MAX)}...` : name
}
