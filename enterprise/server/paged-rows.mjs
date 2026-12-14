// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// A collection read a page at a time, in _id order (speed P2-8, 2026-12-14): the hourly credential sweep fetched
// every MCP credential into memory at once, and that grows with every person who connects an agent. Now it holds one
// page (500 rows by default) at a time.

export const PAGE_ROWS = 500

/**
 * Every row, one page after another.
 *   page(afterId, limit) → up to limit rows with _id greater than afterId (every row from the start when afterId is
 *                          null), sorted by _id ascending
 * Stops at a page shorter than limit. A page whose last row has no _id ends the read (never loops on the same page).
 */
export async function* pagedById(page, { limit = PAGE_ROWS } = {}) {
  let afterId = null
  for (;;) {
    const rows = (await page(afterId, limit)) || []
    for (const row of rows) yield row
    const last = rows[rows.length - 1]
    if (rows.length < limit || last?._id === undefined || last._id === afterId) return
    afterId = last._id
  }
}
