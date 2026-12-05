// What a library course holds, counted from what it ships, never typed by hand (Slatebox Learn, course v2 unit A):
// "19 moments · 31 papers · 12 videos" on the course page's hero.
//
// With a course script the counts are the script's own (course-script.mjs scriptCounts): a moment is an exhibit, a
// paper a distinct link among the artifacts, a video a video step. A course with no script
// yet counts its drill-in lessons as moments, its knowledge checks, and the distinct pages its facts cite.
//
// Pure: no Meteor, no React. Shared by the browser and the node tests.
import { scriptCounts } from '../../../../api/common/learn/course-script.mjs'

/** "1 moment", "2 moments": a count and its noun, one or many. */
export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/** Every artifact a script cites: the exhibits' own, then each artifact step's. */
export function scriptArtifacts(script) {
  const out = []
  for (const step of script?.steps || []) {
    if (step.kind === 'exhibit') out.push(...(step.artifacts || []))
    if (step.kind === 'artifact' && step.artifact) out.push(step.artifact)
  }
  return out
}

const distinct = (list, keyOf) => {
  const seen = new Set()
  return list.filter((entry) => {
    const key = keyOf(entry)
    if (!key || seen.has(key)) return false
    seen.add(key)
    return true
  })
}

/** The distinct pages a course's facts cite, in path order: [{ url, label }]. */
export function factSources(content) {
  const urls = []
  for (const step of content?.course?.path || []) {
    for (const fact of content?.steps?.[step.stepId]?.facts || []) if (fact.source) urls.push(fact.source)
  }
  return distinct(urls, (u) => u).map((url) => ({ url, label: sourceLabel(url) }))
}

/** "en.wikipedia.org › AlexNet", "arxiv.org › 1706.03762": a cited page in a few words. */
export function sourceLabel(url) {
  try {
    const u = new URL(url)
    const host = u.hostname.replace(/^www\./, '')
    const last = decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() || '').replace(/_/g, ' ')
    return last ? `${host} › ${last}` : host
  } catch {
    return String(url || '')
  }
}

/**
 * → { moments, papers, videos, artifacts, checks, sources, line }. `line` names what the course is made of, in the
 * order a visitor cares about, and leaves out what it has none of.
 */
export function courseCounts({ content = null, script = null } = {}) {
  const path = content?.course?.path || []
  const checks = path.filter((step) => step.kind === 'check').length
  const sources = factSources(content).length
  if (script) {
    const { moments, papers, videos, artifacts } = scriptCounts(script)
    const parts = [moments && plural(moments, 'moment'), papers && plural(papers, 'paper'), videos && plural(videos, 'video')]
    if (!papers && !videos && artifacts) parts.push(plural(artifacts, 'artifact'))
    if (!parts.some(Boolean) && checks) parts.push(plural(checks, 'knowledge check'))
    return { moments, papers, videos, artifacts, checks, sources, line: parts.filter(Boolean).join(' · ') }
  }
  const drills = path.filter((step) => step.kind === 'read' && step.parentStepId).length
  const moments = drills || path.filter((step) => step.kind === 'read').length
  const parts = [moments && plural(moments, drills ? 'moment' : 'lesson'), checks && plural(checks, 'knowledge check'), sources && plural(sources, 'source')]
  return { moments, papers: 0, videos: 0, artifacts: 0, checks, sources, line: parts.filter(Boolean).join(' · ') }
}
