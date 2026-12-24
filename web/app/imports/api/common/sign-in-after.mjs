// How someone who signed in with a team's own single sign-on gets in once that team is deleted (server/sso/index.js
// waysAfterTeam): only ways that work for them on this server. The delete window and the answer after deleting say it.

const list = (items) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} or ${items[items.length - 1]}`)

const PROVIDER_NAMES = { google: 'Google', github: 'GitHub', microsoft: 'Microsoft' }

/**
 * ways: { server } | { team } | { password, passkey, providers, link } → one sentence. providers: the connected sign-ins
 * switched on here ('google', 'github', 'microsoft'). owner: the person deleting (false: someone whose session ended).
 */
export function signInAfterWords(ways, { owner = true } = {}) {
  if (!ways) return ''
  if (ways.server) return "Afterwards, sign in with this server's single sign-on."
  if (ways.team) return `Afterwards, sign in with the single sign-on of ${ways.team}, which your address requires.`
  const providers = (ways.providers || []).map((service) => PROVIDER_NAMES[service]).filter(Boolean)
  const own = [ways.password && 'your password', ways.passkey && 'a passkey', ...providers, ways.link && 'a link sent to your email address'].filter(Boolean)
  if (own.length) return `Afterwards, sign in with ${list(own)}.`
  if (!owner) return "You have no other way to sign in here now: ask this server's administrator."
  return "Afterwards you have no other way to sign in here: ask this server's administrator before you delete it."
}
