// Phones. A touch screen whose shorter side is under 600px (a phone, upright or on its side) opens
// someone else's slate in view mode (pan, zoom, present, comment, agent chat; no drags, resizes or edits)
// with an Edit button for anyone the sharing lets change it, and gets the app banner. Since 2026-12-03
// (owner: "let's allow simple slate creation") a phone also makes slates: /new, the start conversation, a
// starter or a library copy, and the slate it made opens editing with the simple tools (add a note, edit
// its text, delete it, Ask Slatebox, Share). The rest (lines, the pen, custom shapes, boards, presenting
// tools, smart components) stays on larger screens. A narrow or short desktop window still edits in full
// (it has a fine pointer), and so does a tablet.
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
export const PHONE_VIEW_LINE = 'Slates open in view mode here.'
export const PHONE_TAP_EDIT = 'Tap Edit to make changes.'
export function phoneBanner({ settings, storage, offerEdit = true } = {}) {
  if (dismissed(storage)) return null
  const mobile = settings?.public?.mobile ?? {}
  const stores = STORES.map(({ key, label }) => ({ label, href: storeHref(mobile[key]) })).filter((store) => store.href)
  const tapEdit = offerEdit ? PHONE_TAP_EDIT : null
  const editLines = [stores.length ? PHONE_VIEW_LINE : null, tapEdit].filter(Boolean)
  return {
    text: stores.length ? 'Slatebox works best in the app.' : PHONE_VIEW_LINE,
    editLine: editLines.length ? editLines.join(' ') : null,
    editLines,
    stores,
  }
}

/**
 * Whether the phone banner belongs on the page, and what it may say of Edit (growth tick 64). Its words are about a
 * slate open in view mode, so it shows only there: on a slate this phone is viewing, not editing. Never on My slates,
 * a page, the pay sheet or a 404 (no slate: the launch rehearsal found it on all of them, with no Edit anywhere), a
 * course player (its own bar, no Edit), an embedded slate, or a slate still loading.
 *   phone     usePhoneView()
 *   loaded    the slate is on the canvas
 *   embedded  the slate is shown inside something else (an embed, a presentation)
 *   learning  the slate is a course's step (?learn=)
 *   mode      phoneCanvasMode's answer ({ locked, offerEdit })
 *   settling  a board still being drawn (Canvas.jsx boardSettling): read-only only until its cards land, which is not
 *             view mode; the canvas says "Drawing the board…" then (feat/activation-1213)
 *   → { offerEdit } (Canvas.jsx hands it to PhoneAppBanner through the phoneViewSlate atom) | null
 */
// What the canvas says while a board's lanes and cards are still being drawn: a first build, or a board reopened on a
// slow phone. True of both, so not "Building" (the first run's own line, before the slate opens). "the", not "your": a
// teammate's or a shared link's viewer waits on the same board, and it is not theirs (review of feat/activation-1213).
export const BOARD_SETTLING_LINE = 'Drawing the board…'

export function phoneBannerSlate({ phone, loaded, embedded, learning, mode, settling = false } = {}) {
  if (!phone || !loaded || embedded || learning || settling || !mode?.locked) return null
  return { offerEdit: Boolean(mode.offerEdit) }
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

// A library item on a phone (growth tick 56; owner 2026-12-03: phones make slates with simple edits and share). Open a
// copy gives the person their own slate there, a smart component's too (on a new slate of its own: picking another
// slate, Branch off and Add to project stay on larger screens). One calm line says what works best on a larger screen,
// beside Copy link and Email me the link to carry the item there. A course has its own page (its player plays on a
// phone) and a recipe its install wizard (it works on a phone), so neither gets the line.
export const PHONE_LIBRARY_COPY = Object.freeze({
  open: 'Open a copy',
  later: Object.freeze({
    component: 'Rearranging a smart board’s lanes and rules works best on a larger screen.',
    presentation: 'Changing a presentation’s steps works best on a larger screen.',
  }),
  caption: Object.freeze({
    component: 'Your copy is a new slate, private to you until you share it. Here you can view it, add and edit notes, ask Slatebox and share it.',
  }),
  copyLink: 'Copy link',
  copied: 'Link copied',
  emailLink: 'Email me the link',
  mailSubject: (title) => `${title} on Slatebox`,
  mailBody: (url) => `Open this on a larger screen: ${url}`,
})

/**
 * What a library item's page offers on a phone, or null on a larger screen (the page as it was). action: the main
 * button's words; pick: whether it asks which slate (never on a phone: a component opens on a new slate); later: the
 * one line about a larger screen, or null; caption: the words under the button, or null for the page's own.
 */
export function phoneLibraryPlan({ phone, kind } = {}) {
  if (!phone) return null
  return {
    action: kind === 'recipe' ? null : PHONE_LIBRARY_COPY.open,
    pick: false,
    later: PHONE_LIBRARY_COPY.later[kind] ?? null,
    caption: PHONE_LIBRARY_COPY.caption[kind] ?? null,
  }
}

/** The address that opens an item's page on another screen (no ?copy=1: it opens the page, never a copy by itself). */
export function libraryItemUrl(origin, slug) {
  const base = typeof origin === 'string' ? origin.replace(/\/+$/, '') : ''
  return `${base}/library/${encodeURIComponent(String(slug ?? ''))}`
}

/** Email me the link: a mail draft the person sends to themselves (nothing is sent by Slatebox). */
export function libraryMailto({ url, title }) {
  const name = typeof title === 'string' && title.trim() ? title.trim() : 'A library item'
  return `mailto:?subject=${encodeURIComponent(PHONE_LIBRARY_COPY.mailSubject(name))}&body=${encodeURIComponent(PHONE_LIBRARY_COPY.mailBody(url))}`
}

// The one hint, only where a tool was left off on a phone (the "+ Add" sheet, the note's Style sheet, the
// slate menu). Said once in each place, never as a toast.
export const PHONE_MORE_TOOLS = 'More tools on a larger screen.'

// What a phone takes away from every note (events.nodeCapabilities): no lines from a note's handles and no
// rotate handle. Moving, resizing, text and delete stay.
export const PHONE_NOTE_LIMITS = Object.freeze({ canConnect: false, canRotate: false })

// (No welcome dialog on a slate someone else shared, shared-link sign-up 2026-12-13: the view-mode banner and the Edit
// button already say what a phone visitor can do; the dialog was a second layer over the same words.)

// View mode and edit mode on a phone (2026-12-01, owner): a slate opens in view mode; Edit turns on
// full editing, as the sharing allows, until Done. Edit is remembered for that slate in this tab
// (sessionStorage), so a reload keeps it; a new tab or another slate opens in view mode again.
export const PHONE_EDIT_KEY = 'slatebox:phone-editing'

export const PHONE_MODE_COPY = {
  edit: 'Edit',
  editHint: 'Edit this slate',
  done: 'Done',
  doneHint: 'Done editing',
  comment: 'Comment',
}

function editingSlates(storage) {
  try {
    const list = JSON.parse(storage?.getItem?.(PHONE_EDIT_KEY) ?? '[]')
    return Array.isArray(list) ? list.filter((id) => typeof id === 'string') : []
  } catch {
    return []
  }
}

/** Whether Edit was tapped for this slate in this tab (and Done not tapped since). */
export function readPhoneEditing(storage, shareId) {
  if (!shareId) return false
  return editingSlates(storage).includes(shareId)
}

// Done tapped on a slate in this tab: an own slate then opens in view mode again until Edit (phoneStartsEditing).
export const PHONE_DONE_KEY = 'slatebox:phone-done'

function doneSlates(storage) {
  try {
    const list = JSON.parse(storage?.getItem?.(PHONE_DONE_KEY) ?? '[]')
    return Array.isArray(list) ? list.filter((id) => typeof id === 'string') : []
  } catch {
    return []
  }
}

/** Remembers Edit (on) or Done (off) for this slate. Blocked storage keeps it for this page only. */
export function writePhoneEditing(storage, shareId, on) {
  if (!shareId) return
  const rest = editingSlates(storage).filter((id) => id !== shareId)
  const next = on ? [...rest, shareId].slice(-50) : rest
  const restDone = doneSlates(storage).filter((id) => id !== shareId)
  const done = on ? restDone : [...restDone, shareId].slice(-50)
  try {
    storage?.setItem?.(PHONE_EDIT_KEY, JSON.stringify(next))
    storage?.setItem?.(PHONE_DONE_KEY, JSON.stringify(done))
  } catch {
    /* blocked storage: this page only */
  }
}

/**
 * Whether a phone opens this slate editing (arrival-friction-2, LAUNCH-CRITICAL). The PH phone walk on PROD (2026-12-05,
 * hn-journey/phone 09-reload.png): the slate a visitor had just made reopened in view mode ("Slates open in view mode
 * here. Tap Edit…", no Add). Your own slate is yours to change: it opens editing on a phone, unless Done was tapped on
 * it in this tab. Someone else's slate still opens in view mode until Edit.
 *   owner: the slate is this account's (slateBase.userId)
 */
export function phoneStartsEditing({ storage, shareId, owner = false }) {
  if (!shareId) return false
  if (readPhoneEditing(storage, shareId)) return true
  return Boolean(owner) && !doneSlates(storage).includes(shareId)
}

/** A slate this tab just made opens editing on a phone (on a computer nothing reads it). */
export function openMadeSlateEditing(shareId, win = typeof window === 'undefined' ? null : window) {
  let storage = null
  try { storage = win?.sessionStorage ?? null } catch { storage = null }
  writePhoneEditing(storage, shareId, true)
}

/**
 * What a phone shows for a slate. `readOnly` is what the sharing grants (a reader): a reader has no
 * Edit. Someone who may comment or edit sees Edit in view mode and Done while editing.
 * `locked` is the view mode the canvas engine hears as read-only.
 */
export function phoneCanvasMode({ phone, editing, readOnly }) {
  if (!phone) return { locked: false, offerEdit: false, offerDone: false }
  const mayEdit = !readOnly
  const on = Boolean(editing && mayEdit)
  return { locked: !on, offerEdit: mayEdit && !on, offerDone: on }
}

/**
 * Whether Ask Slatebox opens by itself on a phone for a launch-day welcome's slate (options.firstRun.welcome, Show HN or
 * Product Hunt). The PH phone walk on PROD (2026-12-05): at 390 the "Welcome, Product Hunt" line never showed, because a
 * phone opens the conversation only for a start talk; after 45 s there were still no messages in sight. Only on its first
 * arrival: nothing kept or said on it yet (no board revision, no conversation turn).
 */
export function phoneOpensWelcome(slateBase) {
  if (!slateBase?.options?.firstRun?.welcome) return false
  return !(slateBase.creative?.revision > 0) && !(slateBase.nativeConversationRevision > 0)
}
