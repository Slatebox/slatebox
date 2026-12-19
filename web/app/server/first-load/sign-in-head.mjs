// What the <head> of /login and /signup carries (startup.js): the heading's font, asked for at once, and the ways to sign
// in this server has (imports/api/common/sign-in-hint.mjs). Pure (scripts/sign-in-hint.test.mjs).
import { signInHintHtml } from '../../imports/api/common/sign-in-hint.mjs'

/** The heading's face (muiThemes.js): asked for only when the app drew the heading, it changed the heading's lines late. */
export const HEADING_FONT = '/brand/ArchivoNarrow-Bold.ttf'

/**
 * ways: { passkeys, social, school }, each a function (async or not) that says what this server has. One that fails is
 * left out, and the page asks for it as it always did: the sign-in page never waits on it or fails with it.
 */
export async function signInHead(ways) {
  const hint = {}
  await Promise.all(Object.entries(ways).map(async ([name, ask]) => {
    try { hint[name] = await ask() } catch { /* the page asks */ }
  }))
  return `<link rel="preload" href="${HEADING_FONT}" as="font" type="font/ttf" crossorigin>${signInHintHtml(hint)}`
}
