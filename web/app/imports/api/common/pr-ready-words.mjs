// "Ready to merge" (owner 2026-12-07, after merging Slatebox/slatebox#86: "how would a user know to do
// this?"). Sync to GitHub opens a pull request and the person merges it on GitHub; these are the words
// every place says it with, so the bell, the recipe card, the slate's sync chip, the "Kept up to date by"
// panel, Ask Slatebox's card and the install wizard never drift apart. The server keeps the pull
// request's state on the keeper (enterprise/server/recipes/pr-waiting.mjs) and hands it out as
// shownPullRequest() makes it: { number, url, repo, state: 'open' | 'merged' | 'closed', openedAt, mergedAt, base },
// with stuck: [path] while GitHub can't merge it ('*': it did not say which files), and replaced: [path] while it
// puts Slatebox's text in place of somebody's edit on the branch it goes into (onto).

/** The pull request's address on GitHub. */
export const pullRequestUrl = (repo, number) => `https://github.com/${repo}/pull/${Number(number)}`

const some = (paths) => {
  const named = paths.filter((path) => path !== '*')
  if (named.length < 4) return named.length > 1 ? `${named.slice(0, -1).join(', ')} and ${named.at(-1)}` : named[0] || ''
  return `${named.slice(0, 3).join(', ')} and ${named.length - 3} more file${named.length === 4 ? '' : 's'}`
}
const START_AGAIN = 'Merge or close this pull request on GitHub; the next save starts a fresh one.'

/** What to know before merging it, in one plain sentence or two, or '': a file somebody changed where it goes. */
export function lookText(pr) {
  const onto = pr.onto || 'the default branch'
  if (pr.stuck?.length) return `${some(pr.stuck) ? `Someone changed ${some(pr.stuck)} on ${onto}.` : `The same files changed on ${onto}, so GitHub can't merge it as it is.`} ${START_AGAIN}`
  if (pr.replaced?.length) return `Someone had changed ${some(pr.replaced)} on ${onto}, and merging puts Slatebox's newest text in its place. Look before you merge.`
  return ''
}

/** A save straight to a branch, no pull request: the edits Slatebox's newest text went over ({ replaced, onto }). */
export const replacedStraight = ({ replaced, onto }) => `Someone had changed ${some(replaced)} on ${onto || 'the branch'}, and Slatebox's newest text took its place. Their version is in the file's history on GitHub.`

/** The bell's words when a sync pull request opens (and, at most once a day, while it waits with new changes). */
export const readyToMergeText = (pr) => lookText(pr) ? `Pull request #${pr.number} in ${pr.repo}: ${lookText(pr)}` : `Your architecture diagrams are ready to merge: pull request #${pr.number} in ${pr.repo}`

/** The one-line notice once it is merged ("diagrams are in main": the branch it merged into). */
export const mergedNoticeText = (pr) => `Pull request #${pr.number} merged; diagrams are in ${pr.base || 'main'}`

/** The call to action while it waits: on the recipe card, the sync chip's panel and the "Kept up to date by" row. */
export const WAITING_PREFIX = 'Waiting for you'
export const REVIEW_AND_MERGE = 'Review and merge on GitHub ↗'
export const waitingLine = (pr) => lookText(pr) ? `${WAITING_PREFIX}: pull request #${pr.number} · ${lookText(pr)} ↗` : `${WAITING_PREFIX}: pull request #${pr.number} · ${REVIEW_AND_MERGE}`

/** "Merged ✓ Dec 7" (tz for tests; the person's own time zone otherwise). */
export function mergedLine(pr, { timeZone } = {}) {
  const at = pr?.mergedAt ? new Date(pr.mergedAt) : null
  const day = at && !Number.isNaN(at.getTime()) ? at.toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(timeZone && { timeZone }) }) : ''
  return day ? `Merged ✓ ${day}` : 'Merged ✓'
}

/** The install wizard, once, after Turn on (a sync through a pull request only). */
export const MERGE_HINT = 'When diagrams change, Slatebox opens a pull request and tells you here. You review and merge it on GitHub.'

/** What a pull request shows (the stored record, trimmed to what people and agents see), or null. */
export function shownPullRequest(pr) {
  if (!pr || !Number.isInteger(Number(pr.number)) || Number(pr.number) <= 0 || typeof pr.repo !== 'string') return null
  const iso = (v) => (v ? new Date(v).toISOString() : null)
  return {
    number: Number(pr.number), repo: pr.repo, url: pullRequestUrl(pr.repo, pr.number),
    state: ['open', 'merged', 'closed'].includes(pr.state) ? pr.state : 'open',
    openedAt: iso(pr.openedAt), mergedAt: iso(pr.mergedAt), base: pr.base || null,
    ...(pr.state === 'open' && lookText(pr) && { ...(pr.stuck?.length && { stuck: [...pr.stuck] }), ...(pr.replaced?.length && { replaced: [...pr.replaced] }), ...(pr.onto && { onto: pr.onto }) }),
  }
}

/** Which line a pull request shows now: { kind: 'waiting' | 'merged', text, url } or null (closed unmerged, or none). */
export function pullRequestCall(pr, options) {
  const shown = pr && pr.url ? pr : shownPullRequest(pr)
  if (!shown) return null
  if (shown.state === 'open') return { kind: 'waiting', text: waitingLine(shown), url: shown.url, number: shown.number }
  if (shown.state === 'merged') return { kind: 'merged', text: mergedLine(shown, options), url: shown.url, number: shown.number }
  return null
}

/** Ask Slatebox: "do I need to merge anything?" / "is there a pull request waiting?" (whole question, anchored). */
const MERGE_QUESTION = new RegExp([
  String.raw`^(?:do|does|did)\s+(?:i|we|anyone)\s+(?:need|have)\s+to\s+(?:merge|review)\s+(?:anything|something|a\s+pull\s+request|any\s+pull\s+requests?|a\s+pr|any\s+prs?)`,
  String.raw`^(?:is|are)\s+(?:there\s+)?(?:a|any)\s+(?:pull\s+requests?|prs?)\s+(?:waiting|open|to\s+merge|ready(?:\s+to\s+merge)?)(?:\s+for\s+(?:me|us))?`,
  String.raw`^(?:anything|something)\s+(?:to|for\s+(?:me|us)\s+to)\s+merge`,
  String.raw`^(?:what|which)\s+(?:pull\s+requests?|prs?)\s+(?:are|is)\s+(?:waiting|open|ready)(?:\s+(?:for\s+(?:me|us)|to\s+merge))?`,
  String.raw`^(?:any|are\s+there\s+any)\s+(?:pull\s+requests?|prs?)\s+(?:waiting|to\s+merge|ready\s+to\s+merge)(?:\s+for\s+(?:me|us))?`,
].map((p) => `(?:${p}$)`).join('|'), 'i')

export function mergeQuestion(typed) {
  const words = String(typed ?? '').trim().replace(/[?.!\s]+$/, '').replace(/\s+/g, ' ')
  return words && MERGE_QUESTION.test(words) ? {} : null
}
