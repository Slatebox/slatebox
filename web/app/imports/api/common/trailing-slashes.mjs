// An address without the slashes at its end. Read from the end back, so its time grows with the slashes it takes off:
// `replace(/\/+$/, '')` starts again at each slash of a run inside the text, and a long run held the server for a second.
//
// MIT, runs without Meteor, on the server and in the browser (scripts/quiet-addresses.test.mjs).

const SLASH = 47

/** '/library/' → '/library', '/' → ''. */
export function withoutTrailingSlashes(text) {
  let end = text.length
  while (end > 0 && text.charCodeAt(end - 1) === SLASH) end -= 1
  return end === text.length ? text : text.slice(0, end)
}
