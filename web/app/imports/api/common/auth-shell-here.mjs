// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// Whether the sign-in or sign-up page the server painted is still on the screen, and taking it away. Every page's first load
// asks this, so it is a file of its own; how the app's form takes over from it is in auth-hand-off.mjs, which comes with the
// form. MIT, no Meteor, no React (scripts/auth-shell.test.mjs).

export const AUTH_SHELL_ID = 'sb-auth'

/** The first page, while it is on the screen or put aside; null when this page came without one, or the app has taken over. */
export const authShell = (doc = globalThis.document) => doc?.getElementById?.(AUTH_SHELL_ID) ?? null

export const letAppBeUsed = (doc) => doc?.getElementById?.('react-target')?.removeAttribute?.('inert')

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
