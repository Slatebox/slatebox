// How someone who signed in with a team's own single sign-on gets in once that team is deleted (server/sso/index.js
// waysAfterTeam): only ways that work for them on this server. The delete window and the answer after deleting say it.

const list = (items) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} or ${items[items.length - 1]}`)

/** ways: { server } | { team } | { password, passkey, google, link } → one sentence. */
export function signInAfterWords(ways) {
  if (!ways) return ''
  if (ways.server) return "Afterwards, sign in with this server's single sign-on."
  if (ways.team) return `Afterwards, sign in with the single sign-on of ${ways.team}, which your address requires.`
  const own = [ways.password && 'your password', ways.passkey && 'a passkey', ways.google && 'Google', ways.link && 'a link sent to your email address'].filter(Boolean)
  if (own.length) return `Afterwards, sign in with ${list(own)}.`
  return "Afterwards you have no other way to sign in here: ask this server's administrator before you delete it."
}
