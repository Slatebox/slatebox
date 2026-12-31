// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The items a person's own tool holds for a board of theirs (web/app/imports/api/common/tool-boards.mjs): their pull
// requests and issues on GitHub, the issues assigned to them in Linear and Jira. Through service.readOwnTools: their own
// connection and sign-in, lookups only, at most READ_LIMITS.calls calls, and an audit row with counts alone. Nothing a
// tool answers is logged, given to a model or obeyed: a title is one line of plain text on a card.
// A first call that fails is a failed read (thrown), never an empty list; one that only sorts the items (approved, checks
// passing, merged) failing leaves the board partial, and it says so.
import { createHash } from 'node:crypto'
import { LATELY_DAYS } from '/imports/api/common/tool-boards.mjs'
import { safeLink } from './results.mjs'
import { plainText } from './tools.mjs'
import { fitArgs } from './translate.mjs'

const PAGE = 50
// a page whose answer is too long to read (fifty release notes in full) is asked for again with this many
const FEW = 15
// past this many milliseconds the calls that only sort what was found are left out, and the board says so
const PATIENCE = 25_000
const LATELY = 5
const NAME = /^[A-Za-z0-9](?:[A-Za-z0-9._-]{0,98}[A-Za-z0-9_-])?$/
const failed = (name) => Object.assign(new Error(`${name} did not answer.`), { status: 502, code: 'unavailable' })
const list = (value) => (Array.isArray(value) ? value : [])
const day = (now) => new Date(now - LATELY_DAYS * 86_400_000).toISOString().slice(0, 10)
const when = (value) => (Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : null)
// whole characters: an emoji is never cut in two
const line = (value, max) => plainText(value, max * 4).replace(/\s+/g, ' ').trim().slice(0, max).replace(/[\uD800-\uDBFF]$/, '')
// an answer in JSON, as long as readOwnTools hands over (READ_LIMITS.chars)
const read = (answer) => { if (answer.data) return answer.data; try { return JSON.parse(answer.text) } catch { return null } }

const item = ({ url, title, where, by, on, lane, asked, owner, repo }) => {
  const link = safeLink(url)
  if (!link) return null
  return { id: createHash('sha256').update(link.url).digest('hex').slice(0, 12), url: link.url, title: line(title, 300) || where, where, by: line(by, 40) || null, on: when(on), lane, ...(asked && { asked: true }), ...(owner && { owner, repo }) }
}

// ---- GitHub: github-mcp-server's search tools answer GitHub's own search results ({ total_count, incomplete_results, items }).
const githubItem = (raw, kind, lane) => {
  const url = safeLink(raw?.html_url)
  const at = url && new URL(url.url)
  const [, owner, repo, page, number] = (at?.pathname ?? '').match(/^\/([^/]+)\/([^/]+)\/(pull|issues)\/(\d+)\/?$/) ?? []
  if (!number || page !== (kind === 'prs' ? 'pull' : 'issues') || !NAME.test(owner) || !NAME.test(repo)) return null
  return item({ url: url.url, title: raw.title, where: `${repo}#${number}`, by: raw.user?.login, on: raw.created_at, lane, owner, repo })
}

function scopeQuery(scope) {
  if (typeof scope !== 'string' || !scope) return ''
  const [owner, repo, ...rest] = scope.split('/')
  if (rest.length || !NAME.test(owner) || (repo !== undefined && !NAME.test(repo))) throw Object.assign(new Error('Choose one of the names shown.'), { status: 400, code: 'invalid_request' })
  return repo ? ` repo:${owner}/${repo}` : ` user:${owner}`
}

async function github({ search, now, late, subject, scope }) {
  const where = scopeQuery(scope)
  const sorted = { sort: 'created', order: 'desc', perPage: PAGE }
  const maybe = async (query, args) => { if (late()) return null; try { return await search(query + where, args) } catch { return null } }
  // GitHub ran out of time and found nothing: that is no answer
  const answered = (...pages) => { if (pages.some((found) => found.incomplete) && !pages.some((found) => found.items.length)) throw failed('GitHub') }
  const urls = (found) => new Set(list(found?.items).map((raw) => raw?.html_url))
  if (subject === 'issues') {
    const [assigned, opened, closed] = [await search(`is:open is:issue assignee:@me${where}`, sorted), await search(`is:open is:issue author:@me -assignee:@me${where}`, sorted),
      await maybe(`is:closed is:issue assignee:@me closed:>=${day(now)}`, { ...sorted, sort: 'updated', perPage: LATELY })]
    answered(assigned, opened)
    return { open: [...assigned.items.map((raw) => githubItem(raw, 'issues', 'assigned')), ...opened.items.map((raw) => githubItem(raw, 'issues', 'opened'))], total: assigned.total + opened.total,
      lately: list(closed?.items).map((raw) => githubItem(raw, 'issues', 'closed')), partial: !closed || [assigned, opened, closed].some((found) => found.incomplete) }
  }
  const mine = await search(`is:open is:pr author:@me${where}`, sorted)
  const toReview = await search(`is:open is:pr review-requested:@me${where}`, sorted)
  answered(mine, toReview)
  // those of the same page of theirs, so as many as it held
  const same = { ...sorted, perPage: mine.perPage }
  // drafts come marked in GitHub's answer; asked for only where it leaves the mark out
  const unmarked = mine.items.length > 0 && mine.items.every((raw) => typeof raw?.draft !== 'boolean')
  const drafts = unmarked ? await maybe('is:open is:pr author:@me draft:true', same) : { items: [] }
  const approved = mine.items.length ? await maybe('is:open is:pr author:@me review:approved', same) : { items: [] }
  const passing = mine.items.length ? await maybe('is:open is:pr author:@me status:success', same) : { items: [] }
  const merged = await maybe(`is:merged is:pr author:@me merged:>=${day(now)}`, { ...sorted, sort: 'updated', perPage: LATELY })
  const [isDraft, isApproved, isPassing] = [urls(drafts), urls(approved), urls(passing)]
  const laneOf = (raw) => (raw.draft === true || isDraft.has(raw.html_url) ? 'draft' : isApproved.has(raw.html_url) ? 'approved' : isPassing.has(raw.html_url) ? 'checks' : 'review')
  return {
    open: [...mine.items.map((raw) => githubItem(raw, 'prs', laneOf(raw ?? {}))), ...toReview.items.map((raw) => { const made = githubItem(raw, 'prs', raw?.draft === true ? 'draft' : 'review'); return made && { ...made, asked: true } })],
    total: mine.total + toReview.total,
    lately: list(merged?.items).map((raw) => githubItem(raw, 'prs', 'merged')),
    partial: [drafts, approved, passing, merged].some((found) => !found) || [mine, toReview, approved, passing].some((found) => found?.incomplete),
  }
}

// What GitHub's answers name: organizations when there are several, else repositories when there are several.
function scopesOf(items) {
  const counted = (key) => {
    const counts = new Map()
    for (const made of items) counts.set(key(made), (counts.get(key(made)) ?? 0) + 1)
    return [...counts].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, 6).map(([name, count]) => ({ key: name, label: name, count }))
  }
  const owners = counted((made) => made.owner)
  if (owners.length > 1) return { scopeKind: 'owner', scopes: owners }
  const repos = counted((made) => `${made.owner}/${made.repo}`)
  return repos.length > 2 ? { scopeKind: 'repo', scopes: repos } : { scopeKind: null, scopes: [] }
}

// ---- Linear and Jira: the issues assigned to the person, by the state each is in.
const LINEAR_LANES = { triage: 'backlog', backlog: 'backlog', unstarted: 'todo', started: 'doing', completed: 'done', canceled: null, cancelled: null, duplicate: null }
function linearLane(raw) {
  const type = String(raw?.statusType ?? raw?.state?.type ?? raw?.status?.type ?? '').toLowerCase()
  if (type in LINEAR_LANES) return LINEAR_LANES[type]
  const name = String(raw?.status?.name ?? raw?.state?.name ?? raw?.status ?? raw?.state ?? '').toLowerCase()
  if (/cancel|duplicate/.test(name)) return null
  return /done|complete|shipped|released|merged/.test(name) ? 'done' : /progress|review|started|doing/.test(name) ? 'doing' : /backlog|triage/.test(name) ? 'backlog' : 'todo'
}
const recent = (value, now) => !Number.isFinite(Date.parse(value)) || now - Date.parse(value) <= LATELY_DAYS * 86_400_000
const sorting = (all) => ({ open: all.filter((made) => made?.lane !== 'done'), lately: all.filter((made) => made?.lane === 'done').slice(0, LATELY) })

async function linear({ first, now }) {
  const data = await first(['list_my_issues', 'list_issues'], { assignee: 'me', limit: PAGE, orderBy: 'createdAt' })
  const rows = Array.isArray(data) ? data : data?.issues ?? data?.nodes ?? data?.items
  if (!Array.isArray(rows)) throw failed('Linear')
  const all = rows.map((raw) => {
    const lane = linearLane(raw)
    if (!lane || (lane === 'done' && !recent(raw.completedAt ?? raw.updatedAt, now))) return null
    return item({ url: raw.url, title: raw.title, where: line(raw.identifier ?? raw.id, 20), by: raw.project?.name ?? raw.project ?? raw.team?.name ?? raw.team, on: raw.createdAt, lane })
  })
  const made = sorting(all)
  return { ...made, total: made.open.filter(Boolean).length, partial: Boolean(data?.hasNextPage ?? data?.pageInfo?.hasNextPage) }
}

async function jira({ first, now }) {
  const sites = await first(['getAccessibleAtlassianResources'], {})
  const site = list(Array.isArray(sites) ? sites : sites?.resources).find((row) => row?.id && safeLink(row.url))
  if (!site) throw failed('Jira')
  const data = await first(['searchJiraIssuesUsingJql'], { cloudId: String(site.id), maxResults: PAGE, fields: ['summary', 'status', 'project', 'created', 'updated'],
    jql: `assignee = currentUser() AND (statusCategory != Done OR updated >= -${LATELY_DAYS}d) ORDER BY created DESC` })
  const rows = data?.issues?.nodes ?? data?.issues
  if (!Array.isArray(rows)) throw failed('Jira')
  const base = safeLink(site.url).url.replace(/\/+$/, '')
  const all = rows.map((raw) => {
    if (!/^[A-Z][A-Z0-9_]*-\d+$/.test(raw?.key ?? '')) return null
    const category = String(raw.fields?.status?.statusCategory?.key ?? '')
    const lane = category === 'done' ? 'done' : category === 'indeterminate' ? 'doing' : 'todo'
    if (lane === 'done' && !recent(raw.fields?.updated, now)) return null
    return item({ url: `${base}/browse/${raw.key}`, title: raw.fields?.summary, where: raw.key, by: raw.fields?.project?.name, on: raw.fields?.created, lane })
  })
  const made = sorting(all)
  return { ...made, total: Math.max(made.open.filter(Boolean).length, Number.isInteger(data.total) ? data.total - made.lately.filter(Boolean).length : 0), partial: data.isLast === false || Boolean(data.nextPageToken) }
}

const READERS = { github, linear, atlassian: jira }

/**
 * readOwnTools: the connector service's. → { items, total, partial, scopes, scopeKind }: items newest first, those that are
 * open before the few finished lately; total, how many are open in all. Throws the service's own refusals (not_connected,
 * needs_sign_in, not_allowed, tools_changed) and 502 unavailable for a read that failed.
 */
export async function readToolWork({ readOwnTools, now = Date.now }, principal, { ref, subject, scope = null }) {
  const reader = Object.hasOwn(READERS, ref) ? READERS[ref] : null
  if (!reader) throw Object.assign(new Error('Slatebox cannot read that tool for a board yet.'), { status: 404, code: 'not_available' })
  const { result } = await readOwnTools(principal, { ref, async run({ tools, call }) {
    const ask = async (name, args) => {
      const schema = tools.find((tool) => tool.name === name)?.inputSchema
      const answer = await call(name, schema ? fitArgs(schema, args) : args)
      const data = answer.isError ? null : read(answer)
      if (!data) throw Object.assign(failed('The tool'), { unreadable: !answer.isError })
      return data
    }
    const first = (names, args) => ask(names.find((name) => tools.some((tool) => tool.name === name)) ?? names[0], args)
    const search = async (query, args) => {
      const tool = subject === 'prs' ? 'search_pull_requests' : 'search_issues'
      let { perPage } = args
      const data = await ask(tool, { query, ...args }).catch((error) => {
        if (!error.unreadable || perPage <= FEW) throw error
        perPage = FEW
        return ask(tool, { query, ...args, perPage })
      })
      if (!Array.isArray(data.items)) throw failed('GitHub')
      return { items: data.items.filter((raw) => raw && typeof raw === 'object'), total: Number.isInteger(data.total_count) ? data.total_count : data.items.length, incomplete: data.incomplete_results === true, perPage }
    }
    const began = now()
    return reader({ first, search, now: began, late: () => now() - began > PATIENCE, subject, scope })
  } })
  const once = new Map()
  for (const made of [...result.open, ...result.lately]) if (made && !once.has(made.id)) once.set(made.id, made)
  const items = [...once.values()]
  const isLate = new Set(result.lately.filter(Boolean).map((made) => made.id))
  const newest = (a, b) => (b.on ?? '').localeCompare(a.on ?? '')
  return {
    items: [...items.filter((made) => !isLate.has(made.id)).sort(newest), ...items.filter((made) => isLate.has(made.id)).sort(newest)],
    total: result.total, partial: Boolean(result.partial), ...(ref === 'github' ? scopesOf(items) : { scopeKind: null, scopes: [] }),
  }
}
