// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// The enterprise side's own copy of web/app/imports/api/common/trailing-slashes.mjs: the files here import nothing of the
// app, and tests and scripts load them as they are. scripts/quiet-addresses.test.mjs holds the two alike.

const SLASH = 47

/** '/library/' → '/library', '/' → ''. */
export function withoutTrailingSlashes(text) {
  let end = text.length
  while (end > 0 && text.charCodeAt(end - 1) === SLASH) end -= 1
  return end === text.length ? text : text.slice(0, end)
}
