// A report that was sent, with its answer still on screen (ReportSlateDialog.jsx). A block, or a report that closes the
// slate, ends the page's own right to it within seconds: the page then leaves only once the answer is put away, so
// "Report sent" and "You blocked this person" can be read. Tested in scripts/slate-reports-ui.test.mjs.
let form = null
let next = null

/** From Send on, until letPageGo with the same form. */
export function holdPage(who) {
  form = who
  next = null
}

/** The answer is put away, or the report was not taken: the page goes where it was led meanwhile. go false: it is gone already. */
export function letPageGo(who, go = true) {
  if (form !== who) return
  const run = next
  form = null
  next = null
  if (go) run?.()
}

/** Whether `leave` waits for that (it is called then). False: nothing holds the page, and it is the caller's to run. */
export function waitsForReport(leave) {
  if (!form) return false
  next = leave
  return true
}
