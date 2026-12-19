// What the <head> of /login and /signup carries (startup.js): the heading's font, asked for at once, and the ways to sign
// in this server has (imports/api/common/sign-in-hint.mjs). Pure (scripts/sign-in-hint.test.mjs).
import { signInHintHtml } from '../../imports/api/common/sign-in-hint.mjs'

/** The heading's face (muiThemes.js): asked for only when the app drew the heading, it changed the heading's lines late. */
export const HEADING_FONT = '/brand/ArchivoNarrow-Bold.ttf'

/** The longest the page waits for the ways to sign in: each is a short read, and the page works without them. */
export const WAYS_WAIT_MS = 300

/**
 * ways: { passkeys, social, school }, each a function (async or not) that says what this server has. One that fails, or
 * takes longer than waitMs, is left out and the page asks for it as it always did: the sign-in page never fails with it,
 * nor waits on a slow database.
 */
export async function signInWays(ways, { waitMs = WAYS_WAIT_MS } = {}) {
  const answers = {}
  let timer
  const late = new Promise((resolve) => { timer = setTimeout(resolve, waitMs) })
  const all = Promise.all(Object.entries(ways).map(async ([name, ask]) => {
    try { answers[name] = await ask() } catch { /* the page asks */ }
  }))
  await Promise.race([all, late])
  clearTimeout(timer)
  return { ...answers }
}

/** The <head> of both pages. ways: what signInWays found. */
export const signInHead = (ways) => `<link rel="preload" href="${HEADING_FONT}" as="font" type="font/ttf" crossorigin>${signInHintHtml(ways)}`
