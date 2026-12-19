// Which ways to sign in this server has, told in the sign-in page itself (/login, /signup) so its buttons have their place
// from the first drawing. Each was asked for once the page ran (a subscription, two calls), so the buttons came one after
// the other and pushed the form down (2026-12-19). Only what the page shows anyone: names from the fixed lists below.
// The live answers still decide; this is where they start. Pure (scripts/sign-in-hint.test.mjs).

export const SIGN_IN_HINT_ID = 'sb-sign-in'
const SOCIAL = ['google', 'github', 'microsoft']
const SCHOOL = ['clever', 'classlink']
const NONE = Object.freeze({ passkeys: false, social: Object.freeze([]), school: Object.freeze([]) })

const known = (list, names) => (Array.isArray(names) ? list.filter((name) => names.includes(name)) : [])
const hintOf = (value) => ({ passkeys: value?.passkeys === true, social: known(SOCIAL, value?.social), school: known(SCHOOL, value?.school) })

/** The server's element for the page's <head>. */
export const signInHintHtml = (value) => `<script type="application/json" id="${SIGN_IN_HINT_ID}">${JSON.stringify(hintOf(value))}</script>`

/** What the page was served with; nothing known when it was another page, or the text is not ours. */
export function readSignInHint(doc) {
  try {
    const text = doc?.getElementById(SIGN_IN_HINT_ID)?.textContent
    return text ? hintOf(JSON.parse(text)) : NONE
  } catch { return NONE }
}
