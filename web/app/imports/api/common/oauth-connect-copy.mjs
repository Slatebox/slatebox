// The words a person sees while an MCP app (Claude, ChatGPT, an editor) connects to Slatebox and they are
// not signed in yet: the consent page's sign-in step (OAuthConsent.jsx) and the sign-in page it links to
// (Login.jsx with ?oauth=<request id>). Before 2026-12-17 that step said only "Sign in to connect Claude"
// and sent everyone, new people too, through a second page before Google or GitHub was offered; it now
// says what is being connected and offers Continue with Google / GitHub right there. Pure.

const NAME_LIMIT = 80

// The app's name as the request gives it (the app chose it itself), cut short; '' when there is none.
const cleanName = (name) => (typeof name === 'string' ? name.replace(/\s+/g, ' ').trim().slice(0, NAME_LIMIT) : '')

/** The page title while an app connects: "Connect Slatebox to Claude", or "Connect an app" without a name. */
export function connectTitle(name) {
  const app = cleanName(name)
  return app ? `Connect Slatebox to ${app}` : 'Connect an app'
}

/**
 * The sign-in step's words. guest: the person is a guest (a guest account cannot connect apps; their slates
 * come with them when they sign up). oneTap: Google, GitHub or Microsoft is set up here (the buttons show), so
 * "one tap" is true. → { heading, lede }
 */
export function connectSignInCopy(name, { guest = false, oneTap = false } = {}) {
  const app = cleanName(name) || 'This app'
  return {
    heading: guest ? 'Sign up to connect' : 'Sign in or sign up to connect',
    lede: guest
      ? `${app} wants to use Slatebox for you. A guest account can’t connect apps: sign up free and your slates come with you. Then you choose what ${app} may do.`
      : `${app} wants to use Slatebox for you. Sign in, or sign up free${oneTap ? ' in one tap' : ''}. Then you come back here and choose what ${app} may do.`,
  }
}

/** The sign-in page's greeting when it was opened from an app's consent page (Login.jsx ?oauth=). */
export function connectLoginWelcome(name) {
  const app = cleanName(name) || 'the app'
  return {
    heading: connectTitle(name),
    lede: `Sign in, or create a free account. Then you go back and choose what ${app} may do.`,
  }
}
