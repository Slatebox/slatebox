// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// Between the sign-in and sign-up pages the server paints (server/first-load/auth-shell.mjs) and the app's own (Login.jsx,
// common/Register.jsx). The first page is a real form: a person types in it, a password manager fills it, and what they
// press is kept, while the app downloads. Once the app has drawn the same form, it takes over: what was typed, where the
// person was and what they pressed go to the app's form, and the first page goes, in one frame.
//
// The first page's script keeps window.sbAuth: { want, at, down, ime }. want: what was pressed ('submit', 'social:google',
// ...), at: the field or button that has focus, down: a press is under way, ime: letters are being composed, and lost():
// says that the app did not come, with Try again. Nothing typed is kept there; the fields themselves hold it. MIT, no Meteor, no React (scripts/auth-shell.test.mjs).

export const AUTH_SHELL_ID = 'sb-auth'
/** How long the app's form waits under the first page for this server's ways to sign in, when nobody has pressed anything. */
export const READY_WAIT_MS = 3000
/** How long a press made early waits for its button in the app's form to be there and to work. */
export const WANT_WAIT_MS = 10000

/** The app's field or button for each name the first page uses. */
export const APP_TARGETS = Object.freeze({
  email: '#email',
  password: '#password',
  submit: 'form button[type="submit"]',
  link: '[data-auth="link"]',
  mode: '[data-auth="mode"]',
  forgot: '[data-auth="forgot"]',
  create: '[data-auth="create"]',
  start: '[data-auth="start"]',
  close: '[data-auth="close"]',
  dismiss: '[data-auth="dismiss"]',
  passkey: '#passkeySignIn',
  choice: '#registerPasskeyChoice',
  sso: '#ssoByEmail',
  company: '#ssoSignIn',
  'social:google': '[data-social-provider="google"]',
  'social:github': '[data-social-provider="github"]',
  'social:microsoft': '[data-social-provider="microsoft"]',
  'school:clever': '[data-school-provider="clever"]',
  'school:classlink': '[data-school-provider="classlink"]',
})

const find = (root, name) => (Object.hasOwn(APP_TARGETS, name || '') ? root?.querySelector?.(APP_TARGETS[name]) ?? null : null)

/** The first page, while it is on the screen or put aside; null when this page came without one, or the app has taken over. */
export const authShell = (doc = globalThis.document) => doc?.getElementById?.(AUTH_SHELL_ID) ?? null

const letAppBeUsed = (doc) => doc?.getElementById?.('react-target')?.removeAttribute?.('inert')

/** Takes the first page away: the person went elsewhere, or the app took over. */
export function dropAuthShell(doc = globalThis.document) {
  letAppBeUsed(doc)
  authShell(doc)?.remove()
}

/** The app stopped before it could take over: the first page says so, with Try again (its form has nowhere to go). */
export const authShellLost = (win = globalThis.window) => { if (authShell(win?.document)) win.sbAuth?.lost?.() }

/** Hides the first page, keeping what was typed for the app's form: the app has something to say first (it could not load). */
export function setAsideAuthShell(doc = globalThis.document) {
  const shell = authShell(doc)
  if (!shell) return
  letAppBeUsed(doc)
  shell.style.display = 'none'
}

// A value put in one of the app's fields as if typed: React hears the input event, whether it holds the value or not.
function type(win, field, value) {
  if (!field || !value || field.value === value) return
  const set = Object.getOwnPropertyDescriptor(win.HTMLInputElement.prototype, 'value').set
  set.call(field, value)
  field.dispatchEvent(new win.Event('input', { bubbles: true }))
}

// A passkey prompt is opened by the app's own code, never by a click a script makes (passkeys/passkey-request.mjs), so
// its button listens here for a press the person made on the first page.
let passkeyPress = null
let pressedPasskey = false
export function onEarlyPasskey(run) {
  passkeyPress = run
  if (pressedPasskey) { pressedPasskey = false; run() }
  return () => { if (passkeyPress === run) passkeyPress = null }
}

// What the person pressed on the first page, done by the app's own button once it is there and works.
function act(win, root, want) {
  if (!want) return
  if (want === 'passkey') {
    if (passkeyPress) passkeyPress()
    else pressedPasskey = true
    return
  }
  const until = Date.now() + WANT_WAIT_MS
  const go = () => {
    const button = find(root, want)
    if (button && !button.disabled) button.click()
    else if (root.isConnected && Date.now() < until) win.setTimeout(go, 50)
  }
  // (after this commit: the typed values have reached the app's form by then)
  win.setTimeout(go, 0)
}

/**
 * The app's form takes over from the first page, before the browser paints it. root: the app's page (its form and
 * buttons inside); page: 'login' | 'signup'; ready: whether the app's form is whole (its buttons know this server's ways
 * to sign in). It waits for a press or letters being composed to end, and for ready, but never past limit once drawn.
 * → a cancel
 */
export function takeOverAuthShell({ root, page, ready = () => true, limit = READY_WAIT_MS, win = globalThis.window }) {
  const doc = win?.document
  const shell = authShell(doc)
  if (!shell || !root) return () => {}
  if (shell.getAttribute('data-auth-page') !== page) { dropAuthShell(doc); return () => {} }
  const state = win.sbAuth || {}
  const started = Date.now()
  let timer = null
  const finish = () => {
    const kept = {}
    for (const name of ['email', 'password']) kept[name] = shell.querySelector(`[data-auth="${name}"]`)
    const { at, want } = state
    const from = at ? kept[at] : null
    let caret = null
    try { caret = from ? [from.selectionStart, from.selectionEnd, from.selectionDirection] : null } catch { /* an email field has none */ }
    const modeSaid = shell.querySelector('[data-auth="mode"]')?.textContent?.trim()
    letAppBeUsed(doc)
    for (const name of ['email', 'password']) type(win, find(root, name), kept[name]?.value)
    const focus = find(root, at)
    if (focus) {
      focus.focus({ preventScroll: true })
      if (caret && caret[0] !== null) { try { focus.setSelectionRange(...caret) } catch { /* as above */ } }
    }
    const scrolled = shell.scrollTop
    shell.remove()
    delete win.sbAuth
    if (scrolled) (root.scrollHeight > root.clientHeight ? root : doc.scrollingElement)?.scrollTo?.(0, scrolled)
    // light or dark, changed on the first page after the app had read it
    const mode = find(root, 'mode')
    if (mode && modeSaid && mode.textContent.trim() !== modeSaid) mode.click()
    act(win, root, want)
  }
  const look = () => {
    timer = null
    if (!shell.isConnected) return
    const late = Date.now() - started
    const busy = (state.down || state.ime) && late < limit * 2
    if (!busy && (state.want || ready() || late >= limit)) finish()
    else timer = win.setTimeout(look, 40)
  }
  look()
  return () => { if (timer !== null) win.clearTimeout(timer) }
}
