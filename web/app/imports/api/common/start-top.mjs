// The row over the start page's question for somebody who is not signed in with an account: our mark to slatebox.com, and Sign in.
// The served page (server/first-load/new-shell.mjs) and the app (ui/components/start/StartTop.jsx) both draw it from here. Pure.
import { ARRIVAL_TAGS } from './sign-out.mjs'

export const START_TOP = Object.freeze({ home: 'https://slatebox.com/', brand: 'Slatebox', signIn: 'Sign in' })
/** The mark of public/brand/slatebox.svg, in the page itself: nothing more to fetch before the question is painted. */
export const MARK = Object.freeze({ box: '-25 -23 50 46', fill: '#fbcc88',
  path: 'M1.6 15.4h14.9v7.4H1.6zM-16.5-18h14.9v7.4h-14.9zM1.6-2.6h14.9v14.9H1.6zM-25-7.4h23.4v21.3H-25zM1.6-22.8H25v17H1.6z' })

/** The sign-in page, with the arrival tags (ref, utm_…) of this page's address. search: its query, as text or as parts by name. */
export function signInHref(search = '') {
  const tags = new URLSearchParams([...new URLSearchParams(search)].filter(([key]) => ARRIVAL_TAGS.test(key))).toString()
  return '/login' + (tags ? '?' + tags : '')
}

// What stood in the box when they went to sign in: in the box again on the next New slate, in another tab too (a sign-in link opens
// one). On this device only, for half an hour, once.
export const SIGN_IN_WORDS = 'sb.signInWords'
const LIFETIME_MS = 30 * 60 * 1000
export function keepSignInWords(storage, words, now = Date.now()) {
  try { if (String(words ?? '').trim()) storage.setItem(SIGN_IN_WORDS, JSON.stringify({ text: String(words), at: now })) } catch { /* no storage */ }
}
export function signInWords(storage, now = Date.now()) {
  try {
    const { text, at } = JSON.parse(storage.getItem(SIGN_IN_WORDS)) ?? {}
    return typeof text === 'string' && now - at < LIFETIME_MS ? text : ''
  } catch { return '' }
}
export const forgetSignInWords = (storage) => { try { storage.removeItem(SIGN_IN_WORDS) } catch { /* no storage */ } }
