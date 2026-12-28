// What a slate list says when it has nothing to show (components/DisplaySlates.jsx): a title, a
// line on why, and the one thing to do next. A search that matched nothing offers to clear it.
export function emptySlatesCopy({ type, signedIn, filter = '', tagged = false, tags = '', courseSlates = 0 }) {
  const words = (filter || '').trim()
  if (words) {
    const what = type === 'team' ? 'team slates' : 'slates'
    // only the slates of the chosen tags were searched: say so, and offer the others
    if (tagged) return { title: `No ${what} match “${words}” with these tags`, body: `${tags || 'The chosen tags'}: the others were not searched.`, searchAll: `Search all ${what}`, clear: true }
    // (course slates stand apart: one that matches is under their tag)
    if (type === 'mine' && courseSlates > 0) return { title: `No slates of your own match “${words}”`, body: `${courseSlates} course ${courseSlates === 1 ? 'slate does' : 'slates do'}, under Courses, above.`, clear: true }
    return { title: `No ${what} match “${words}”`, body: 'Try another word, or clear the search.', clear: true }
  }
  // tags chosen (slate-kinds.mjs) that no slate has together
  if (tagged) return { title: 'No slates match these tags', body: 'Take a tag off, or clear the filters.', clear: true }
  const start = { label: 'Start a slate', to: '/new' }
  if (type === 'team') {
    const body = 'Slates your teammates make, and the ones you share with the team, show up here.'
    return { title: 'No team slates yet', body, action: start }
  }
  // My slates with only course slates (kept apart under the Courses tag): say where they are, never "no slates"
  if (type === 'mine' && courseSlates > 0) {
    return { title: 'No slates of your own yet', body: `Your ${courseSlates} course ${courseSlates === 1 ? 'slate is' : 'slates are'} under Courses, above. Start a slate of your own any time.`, action: start }
  }
  // Nothing at all yet: the start page (the jobs, Tell Slatebox what you need, the courses), not a blank slate. A member's
  // /new opens a blank slate (first-slate-route.mjs creationRoute), and 2 of 13 new accounts left from one with 0 or 1
  // empty notes (PROD 2026-12-05..13, feat/activation-1213).
  return {
    title: 'No slates yet',
    body: 'Start with a blank slate, a board or a diagram. Ask Slatebox can draw the first one with you.',
    action: type === 'mine' ? { ...start, to: '/new?again=1' } : start,
  }
}

// Which of the list's states to paint. `answer` is the last reply from slates.open: null before the
// first one comes back, { ok: false } when the fetch failed, { ok: true, total } otherwise. The
// empty state shows only once a reply said there are none, so it never flashes before the first fetch
// and never tells someone with slates that they have none because a fetch failed.
export function slateListView({ signedIn, loading, answer }) {
  if (!signedIn) return 'empty'
  // a search keeps the slates it was typed over (answer.shown) until its own answer comes
  if (!answer || (loading && !(answer.shown && answer.total > 0))) return 'loading'
  if (!answer.ok) return 'error'
  return answer.total === 0 ? 'empty' : 'list'
}

export const SLATES_FAILED_COPY = { line: 'We couldn’t load your slates just now.', retry: 'Try again' }

export default emptySlatesCopy
