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

// What stood in the box when they went to sign in: in the box again once they have, for half an hour and once. Only in the tab the
// press was in (it holds the moment of it, under the same name), or where their own sign-in mail opens (theirToo); gone at Sign out (clear-browser-storage.mjs).
export const SIGN_IN_WORDS = 'sb.signInWords'
const LIFETIME_MS = 30 * 60 * 1000
const kept = (storage) => { const one = JSON.parse(storage.getItem(SIGN_IN_WORDS)) ?? {}; return typeof one.text === 'string' && Number.isFinite(one.at) ? one : null }
/** storage: localStorage, tab: sessionStorage, here and below. */
export function keepSignInWords(storage, tab, words, now = Date.now()) {
  if (!String(words ?? '').trim()) return
  try { tab.setItem(SIGN_IN_WORDS, String(now)); storage.setItem(SIGN_IN_WORDS, JSON.stringify({ text: String(words), at: now })) } catch { /* no storage */ }
}
export function signInWords(storage, tab, now = Date.now()) {
  try {
    const one = kept(storage)
    return one && String(one.at) === tab.getItem(SIGN_IN_WORDS) && now - one.at < LIFETIME_MS ? one.text : ''
  } catch { return '' }
}
export const forgetSignInWords = (storage, tab) => { for (const where of [storage, tab]) try { where.removeItem(SIGN_IN_WORDS) } catch { /* no storage */ } }
/** For a page that signs somebody in or makes an account: the words typed in this tab, or '' and nothing is kept. */
export function signInWordsHere(storage, tab, now = Date.now()) {
  const words = signInWords(storage, tab, now)
  if (!words) forgetSignInWords(storage, tab)
  return words
}
/** Members: before, who was signed in here, and here, who is now. With a change of account they are cleared. */
export const forgetForAnother = (storage, tab, before, here) => { if (before && before !== here) forgetSignInWords(storage, tab) }
/** The start page, never an empty slate (first-slate-route.mjs creationRoute). */
export const START_PAGE = '/new?again=1'
/** place, as somebody is led there after signing in. */
export const asStartPage = (place) => (place === '/new' ? START_PAGE : place)
/** place: where a sign-in mail leads (login-return.mjs recalledLoginReturn), remembered at `at`. → where to go, and the words typed before that with it where it is the start page. */
export function theirToo(storage, tab, at, place) {
  const to = asStartPage(place)
  try { const one = to === START_PAGE ? kept(storage) : null; if (one && one.at <= at) tab.setItem(SIGN_IN_WORDS, String(one.at)) } catch { /* no storage */ }
  return to
}
