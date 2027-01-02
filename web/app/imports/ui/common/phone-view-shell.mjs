// Phones, as every page's first load needs it: whether this is one, the app's banner, and the note for what needs a larger
// screen. What a phone does on a slate and in the library: phoneView.mjs, which exports all of this too.
export const PHONE_SHORT_SIDE = 600

export function isPhoneView({ width, height, coarse }) {
  return Boolean(coarse) && Math.min(Number(width), Number(height)) < PHONE_SHORT_SIDE
}

export function readPhoneView(win) {
  if (!win) return false
  return isPhoneView({
    width: win.innerWidth,
    height: win.innerHeight,
    coarse: win.matchMedia?.('(pointer: coarse)')?.matches,
  })
}

// Calls cb whenever the answer may have changed: a resize, a turn of the phone, or a change of the
// primary pointer (a keyboard and trackpad attached to a tablet). Returns the unsubscribe.
export function subscribePhoneView(win, cb) {
  if (!win) return () => {}
  const query = win.matchMedia?.('(pointer: coarse)')
  win.addEventListener('resize', cb)
  win.addEventListener('orientationchange', cb)
  query?.addEventListener?.('change', cb)
  return () => {
    win.removeEventListener('resize', cb)
    win.removeEventListener('orientationchange', cb)
    query?.removeEventListener?.('change', cb)
  }
}

/**
 * The answer kept for a window (usePhoneView's store): read once, then kept fresh by the window's own resize, turn and
 * pointer events, so a render never asks the browser again. Each read was a media query and the window's size, which
 * makes the browser bring its styles up to date first; with some twenty components asking on every render, a page's
 * first render paid for it each time (public pages TBT 4, 2026-12-13). read() → the answer; subscribe(cb) → unsubscribe.
 */
export function phoneViewStore(win) {
  const listeners = new Set()
  let value = null
  const refresh = () => {
    const next = readPhoneView(win)
    if (next === value) return
    value = next
    Array.from(listeners).forEach((cb) => cb())
  }
  return {
    read() {
      if (value === null) {
        value = readPhoneView(win)
        subscribePhoneView(win, refresh)
      }
      return value
    },
    subscribe(cb) {
      listeners.add(cb)
      return () => { listeners.delete(cb) }
    },
  }
}

export const PHONE_BANNER_KEY = 'slatebox:phone-banner'

const STORES = [
  { key: 'appStoreUrl', label: 'Download on the App Store' },
  { key: 'playStoreUrl', label: 'Get it on Google Play' },
]

function storeHref(value) {
  if (typeof value !== 'string' || !value.trim()) return null
  try {
    const url = new URL(value.trim())
    return url.protocol === 'https:' ? url.href : null
  } catch {
    return null
  }
}

function dismissed(storage) {
  try {
    return storage?.getItem?.(PHONE_BANNER_KEY) === 'dismissed'
  } catch {
    return false
  }
}

// What the phone banner says, or null once it was dismissed. The store buttons come from
// settings.public.mobile (appStoreUrl, playStoreUrl). With a store set, the banner points to the app;
// with none (no listing yet, or a self-hosted server that names no store), it only says slates open in
// view mode and Edit makes changes. It never promises an app that is not listed.
// offerEdit: the slate shows Edit to this person (phoneCanvasMode offerEdit). A reader has no Edit, so the banner never
// tells them to tap it (growth tick 64): editLine is then only the view-mode words, or null when the text says them.
// editLines: the same words a line each, as the banner draws them. "Tap Edit" is always a line of its own, so the lines
// that do not depend on Edit are the same for everyone: the server paints those on a phone before the app has loaded
// (server/first-load/canvas-shell.mjs, canvas phone LCP 2026-12-14), and the app's own lines are then never larger.
// what one can do on somebody else's slate (one's own opens ready to change: phoneView.mjs phoneStartsEditing)
export const PHONE_VIEW_LINE = 'Drag to look around, pinch to zoom.'
export const PHONE_TAP_EDIT = 'Tap Edit to make changes.'
export const PHONE_TAP_JOIN = 'Tap Join to edit to make changes.'
// …and for someone who may comment here and not edit: what they can really do.
export const PHONE_TAP_COMMENT = 'Tap Comment to add a comment.'
export function phoneBanner({ settings, storage, offerEdit = true, offerComment = false, join = false } = {}) {
  if (dismissed(storage)) return null
  const mobile = settings?.public?.mobile ?? {}
  const stores = STORES.map(({ key, label }) => ({ label, href: storeHref(mobile[key]) })).filter((store) => store.href)
  const tap = offerComment ? PHONE_TAP_COMMENT : !offerEdit ? null : join ? PHONE_TAP_JOIN : PHONE_TAP_EDIT
  const editLines = [stores.length ? PHONE_VIEW_LINE : null, tap].filter(Boolean)
  return {
    text: stores.length ? 'Slatebox works best in the app.' : PHONE_VIEW_LINE,
    editLine: editLines.length ? editLines.join(' ') : null,
    editLines,
    stores,
  }
}

// Pages the phone app opens in its sign-in browser: the app is already there, so no banner. And the pages that
// start a slate (/new, /start, /canvas/new): a visitor making their first slate meets the start, not a banner.
export const NO_BANNER_PATHS = [/^\/login(\/|$)/, /^\/oauth\//, /^\/device$/, /^\/sso\//, /^\/new(\/|$)/, /^\/start$/, /^\/canvas\/new$/]

export function bannerHiddenOn(pathname = '') {
  return NO_BANNER_PATHS.some((re) => re.test(pathname))
}

// Remembers the dismissal where storage allows. Blocked storage (a private window) still closes
// the banner for this visit: the caller hides it either way.
export function dismissPhoneBanner(storage) {
  try {
    storage?.setItem?.(PHONE_BANNER_KEY, 'dismissed')
  } catch {
    /* blocked storage: closed for this visit only */
  }
}

// Building a smart component (/new#build) stays on larger screens: a phone gets this note instead.
export const PHONE_GATE_COPY = {
  line: 'Building smart components needs a larger screen. Open Slatebox on a computer or tablet to build one.',
  kindLine: 'This kind of slate needs a larger screen. Open Slatebox on a computer or tablet to make one.',
  action: { label: 'Start a slate instead', to: '/new' },
}
