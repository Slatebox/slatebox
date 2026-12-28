// Which start page /new is on the server a spec runs against: "What should we make?" where the design studio is on, else
// "What should your first slate do?". The page's own switch says which (imports/api/common/design/flag.mjs), so a spec
// expects one of the two and never takes either; both make the same boards.

/** Whether this server's design studio is on. The page must be on its way already (page.goto).
 * within: the most it may take, in ms, for a spec that holds the page to a time. */
export async function studioOn(page, within = 90000) {
  await page.waitForFunction(() => window.Meteor?.settings?.public, null, { timeout: within })
  return page.evaluate(() => window.Meteor.settings.public.design?.on === true)
}

/** The question /new asks here, and the one it does not. */
export const questions = (studio) => {
  const [make, first] = ['What should we make?', 'What should your first slate do?']
  return studio ? { asks: make, never: first } : { asks: first, never: make }
}

/** The card of a board that is made at once (first-slate.mjs JOBS: 'deals', 'week' and more), on whichever page this is. */
export async function boardCard(page, id, studio, within = 90000) {
  if (!studio) return page.locator(`[data-first-job="${id}"]`)
  const card = page.locator(`[data-make="${id}"]`)
  const more = page.locator('[data-make-group="boards"]') // the first page shows eight; all of the boards stand under Boards
  await card.or(more).first().waitFor({ timeout: within })
  if (!(await card.count())) await more.click()
  return card
}
