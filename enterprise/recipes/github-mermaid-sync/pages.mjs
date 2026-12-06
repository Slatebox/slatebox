// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Living architecture's diagrams, browsable on GitHub: one Markdown page per view, beside the .mmd
// files its Diagrams as code keeps (GitHub draws a ```mermaid block in a Markdown file, never a bare
// .mmd file, and it switches Mermaid's click links off, so the pages carry the navigation):
//   docs/architecture/README.md              System context, and the way in to every other page
//   docs/architecture/containers.md          Containers
//   docs/architecture/components/<part>.md   a part's Components, at any depth (a part inside a part
//                                            has its own page when it has its own slate)
//   docs/architecture/modules/<part>.md      a larger part's Modules (the code concepts inside it)
//   docs/architecture/data.md, api.md        Data, the API surface
// Each page: a breadcrumb ("Up:" the page above, and the path from the top once deeper), the view's
// diagram, a line per part saying what it does, "Drill into" the pages below it, and
// "Open the live slate". Links are relative, so they work on any branch or fork.
// A page is planned here (pure: from the spec and the files the companion follows) with one line
// standing for its diagram (DIAGRAM_LINE); the Diagrams as code run puts the slate's Mermaid there
// (renderPage), so a page and its .mmd file always draw the same thing.

import { decodeLabel } from '/imports/api/common/mermaid/text.mjs'

export const DIAGRAM_LINE = '<!-- slatebox:diagram -->'
// Where a page lists its diagram's boxes in words (the API surface: its routes, each group on a line)
export const LIST_LINE = '<!-- slatebox:list -->'
const HEAD = (title) => `<!-- Kept by Slatebox (Living architecture) from the slates of "${String(title).replace(/--+/g, '-').slice(0, 100)}". Change the code or the slates, not this file: the next update replaces it. -->`

// Markdown that shows a name as it is: no emphasis, links, tags or table breaks from a part's words.
const md = (s) => String(s ?? '').replace(/\r?\n/g, ' ').replace(/([\\`*_[\]<>|#])/g, '\\$1').trim()
const sentence = (s) => {
  const text = md(s)
  return text && !/[.!?]$/.test(text) ? `${text}.` : text
}

/** A link from one file in the folder to another, relative (posix paths, both under the same folder). */
export function relativeLink(from, to) {
  const a = from.split('/').slice(0, -1)
  const b = to.split('/')
  let i = 0
  while (i < a.length && i < b.length - 1 && a[i] === b[i]) i += 1
  const rel = [...a.slice(i).map(() => '..'), ...b.slice(i)].join('/')
  return rel.split('/').map(encodeURIComponent).join('/')
}

const pageFile = (dir, followed) => {
  if (followed.role === 'arch-context') return `${dir}README.md`
  if (followed.role === 'arch-containers') return `${dir}containers.md`
  if (followed.role === 'arch-data') return `${dir}data.md`
  if (followed.role === 'api') return `${dir}api.md`
  // a part's Components (or Modules): the same name as its diagram file, as a page
  const name = followed.file.split('/').pop().replace(/\.[a-z]+$/i, '')
  return `${dir}${followed.role === 'arch-modules' ? 'modules' : 'components'}/${name}.md`
}

/**
 * The pages of one repository's architecture.
 *   spec       Living architecture's spec of the repository ({ repo, elements, views })
 *   followed   the companion's followed files (companions.mjs followedFor): { shareId, role, file, key? }
 *   folder     the companion's folder (docs/architecture/)
 *   slateUrl   shareId → the slate's address in the app, or null
 * → [{ file, diagram, text }]: diagram is the followed file whose slate the page draws; text holds
 * DIAGRAM_LINE where the diagram goes. README.md first, then top to bottom. None without a spec or
 * without a System context file (the page every other one hangs from).
 */
export function pagesFor({ spec = null, followed = [], folder = 'docs/architecture/', slateUrl = () => null, documents = [], hide = [] }) {
  const dir = folder && !folder.endsWith('/') ? `${folder}/` : folder || ''
  const context = followed.find((f) => f.role === 'arch-context')
  if (!spec || !context) return []
  const by = new Map((spec.elements || []).map((e) => [e.key, e]))
  const sys = (spec.elements || []).find((e) => e.kind === 'system') || { name: String(spec.repo || 'System').split('/').pop(), purpose: '' }
  const views = spec.views || {}
  const components = views.components || {}

  // every page, by what it draws
  const pages = new Map() // file → { file, followed, title, parts: [keys], parent: file|null, intro }
  const pageOfKey = new Map() // element key → the page of its Components
  const top = pageFile(dir, context)
  const add = (f, page) => pages.set(page.file, { followed: f, ...page })
  add(context, { file: top, title: `${sys.name} architecture`, crumb: sys.name, parts: (views.context || []).filter((k) => by.get(k)?.kind !== 'system'), parent: null, intro: sys.purpose })
  const containersOf = followed.find((f) => f.role === 'arch-containers')
  const containersPage = containersOf ? pageFile(dir, containersOf) : null
  if (containersOf) add(containersOf, { file: containersPage, title: `${sys.name}: containers`, crumb: 'Containers', parts: views.containers || [], parent: top, intro: 'The parts that run or ship, each on its own.' })
  const data = followed.find((f) => f.role === 'arch-data')
  if (data) add(data, { file: pageFile(dir, data), title: `${sys.name}: data`, crumb: 'Data', parts: (spec.elements || []).filter((e) => e.kind === 'store').map((e) => e.key), parent: top, intro: 'Where the system keeps its data, and who reads and writes it.' })
  const api = followed.find((f) => f.role === 'api')
  if (api) add(api, { file: pageFile(dir, api), title: `${sys.name}: API surface`, crumb: 'API surface', parts: [], parent: top, intro: 'The routes and operations the system offers.' })
  for (const f of followed.filter((x) => x.role === 'arch-components' && x.key)) pageOfKey.set(f.key, pageFile(dir, f))
  // a part's page hangs from the page that draws it: a container's from Containers, a component's
  // from its parent's Components (at any depth)
  const holder = (key) => {
    for (const [owner, list] of Object.entries(components)) if ((list || []).includes(key) && pageOfKey.has(owner)) return pageOfKey.get(owner)
    const parent = by.get(key)?.parent
    if (parent && pageOfKey.has(parent)) return pageOfKey.get(parent)
    return containersPage || top
  }
  for (const f of followed.filter((x) => x.role === 'arch-components' && x.key)) {
    const el = by.get(f.key)
    const name = el?.name || f.key
    add(f, { file: pageOfKey.get(f.key), title: `${name}: components`, crumb: name, parts: components[f.key] || [], parent: holder(f.key), intro: el?.purpose || '' })
  }
  // a larger part's Modules hang from its own Components page when it has one, else from the page that draws it
  for (const f of followed.filter((x) => x.role === 'arch-modules' && x.key)) {
    const el = by.get(f.key)
    const name = el?.name || f.key
    const file = pageFile(dir, f)
    if (pages.has(file)) continue
    add(f, { file, title: `${name}: modules`, crumb: `${name} modules`, parts: [], parent: pageOfKey.get(f.key) || holder(f.key), intro: el?.purpose || '' })
  }

  const out = []
  for (const page of pages.values()) {
    const lines = [HEAD(sys.name), '']
    // breadcrumb: Up, then the path from the top (a parent that is not a page ends the path)
    const trail = []
    for (let at = page.parent, guard = 0; at && pages.has(at) && guard < 20; at = pages.get(at).parent, guard += 1) trail.unshift(pages.get(at))
    if (page.parent && pages.has(page.parent)) {
      const up = pages.get(page.parent)
      lines.push(`Up: [${md(up.crumb)}](${relativeLink(page.file, up.file)})`, '')
      if (trail.length > 1) lines.push(`Path: ${[...trail.map((p) => `[${md(p.crumb)}](${relativeLink(page.file, p.file)})`), md(page.crumb)].join(' › ')}`, '')
    }
    lines.push(`# ${md(page.title)}`, '')
    if (page.intro) lines.push(sentence(page.intro), '')
    const live = slateUrl(page.followed.shareId)
    if (live) lines.push(`[Open the live slate](${live}): click through, drill in and change it on the canvas.`, '')
    lines.push(DIAGRAM_LINE, '')
    // the API surface draws its routes as many small boxes: on a page they read better as words too
    if (page.followed.role === 'api') lines.push(LIST_LINE, '')

    const parts = page.parts.map((k) => by.get(k)).filter(Boolean)
    if (parts.length) {
      lines.push('## Parts', '')
      for (const el of parts) lines.push(`- **${md(el.name)}**${el.tech ? ` (${md(el.tech)})` : ''}: ${sentence(el.purpose) || 'No description yet.'}`)
      lines.push('')
    }
    // Drill into: the pages that hang from this one
    const children = [...pages.values()].filter((p) => p.parent === page.file)
    if (children.length) {
      lines.push('## Drill into', '')
      for (const c of children) {
        const el = c.followed.key ? by.get(c.followed.key) : null
        const what = el ? sentence(el.purpose) : sentence(c.intro)
        lines.push(`- [${md(c.crumb)}](${relativeLink(page.file, c.file)})${what ? `: ${what}` : ''}`)
      }
      lines.push('')
    }
    if (page.file === top) {
      const words = documents.map((d) => d.file).filter((file) => file.startsWith(dir))
      lines.push('## About these files', '')
      lines.push(`Each page draws one view of the architecture as a Mermaid diagram, kept by Slatebox's Living architecture from ${md(spec.repo || 'this repository')}${spec.drawnSha || spec.sha ? ` as of ${String(spec.drawnSha ?? spec.sha).slice(0, 7)}` : ''}. The same diagrams are in \`.mmd\` files beside these pages, for tools.`)
      for (const file of words) lines.push('', `The architecture in words: [${md(file.slice(dir.length))}](${relativeLink(page.file, file)}).`)
      lines.push('')
    }
    out.push({ file: page.file, diagram: page.followed.file, ...(hide.length && { hide: hide.slice(0, 4) }), text: `${lines.join('\n').replace(/\n{3,}/g, '\n\n').trim()}\n` })
  }
  return out
}

// The lines the canonical writer makes (mermaid/canonical.mjs canonicalBody): a node, a subgraph and
// its end, a link. Anything else leaves the diagram as it is.
const ID = '[A-Za-z_][\\w.-]*'
const SUBGRAPH = new RegExp(`^subgraph (${ID})\\[`)
const LINK = new RegExp(`^(${ID}) <?[-=.~]+>?(?:\\|".*"\\|)? (${ID})$`)
const NODE = new RegExp(`^(${ID})[\\[({>]`)
// Boxes in a row on a page before the next row starts (GitHub draws a diagram as wide as the page,
// about 850 points: four boxes of a view still read there)
const ROW = 4

/** A canonical body's shape: each scope (the top, each subgraph) with what sits directly in it, the ids its links touch. Null for a line the canonical writer does not make. */
function shapeOf(lines) {
  const root = { id: null, children: [], subgraphs: [] }
  const scopes = new Map([[null, root]])
  const stack = [root]
  const linked = new Set()
  for (const line of lines) {
    const t = line.trim()
    if (!t || /^flowchart\s/.test(t)) continue
    let m
    if ((m = SUBGRAPH.exec(t))) {
      const scope = { id: m[1], children: [], subgraphs: [], parent: stack.at(-1) }
      stack.at(-1).children.push(m[1])
      stack.at(-1).subgraphs.push(m[1])
      scopes.set(m[1], scope)
      stack.push(scope)
    } else if (t === 'end') {
      if (stack.length < 2) return null
      stack.pop()
    } else if ((m = LINK.exec(t))) {
      linked.add(m[1])
      linked.add(m[2])
    } else if ((m = NODE.exec(t))) stack.at(-1).children.push(m[1])
    else return null
  }
  return stack.length === 1 ? { root, scopes, linked } : null
}

/**
 * Boxes no line touches, set out in rows on a page: Mermaid puts every such box of a scope side by
 * side (a Data view's twelve collections, a library's ten parts: one row thousands of points wide, its
 * words unreadable at the page's width). Invisible links (~~~, drawn as nothing) chain them, ROW to a
 * row, so the view keeps its boxes, frames and lines and only its arrangement changes. Mermaid lays a
 * subgraph no line crosses in the other direction from its parent, so there a chain is a column and
 * ROW chains sit side by side.
 */
function inRows(lines) {
  const shape = shapeOf(lines)
  if (!shape) return lines
  const { root, scopes, linked } = shape
  const quiet = (id) => !linked.has(id) && (scopes.get(id)?.children || []).every(quiet)
  const crossed = (scope) => {
    // a line from inside the subgraph to outside it
    const inside = new Set()
    const walk = (s) => s.children.forEach((c) => (inside.add(c), scopes.has(c) && walk(scopes.get(c))))
    walk(scope)
    return [...inside].some((id) => linked.has(id)) && lines.some((line) => {
      const m = LINK.exec(line.trim())
      return m && inside.has(m[1]) !== inside.has(m[2])
    })
  }
  const chains = []
  const visit = (scope, across) => {
    // only boxes: a link to a subgraph would change how Mermaid lays out what is inside it
    const free = scope.children.filter((id) => !scopes.has(id) && quiet(id))
    if (free.length > ROW) {
      const size = across ? ROW : Math.ceil(free.length / ROW)
      for (let i = 0; i < free.length; i += size) if (free.slice(i, i + size).length > 1) chains.push(free.slice(i, i + size))
    }
    for (const id of scope.subgraphs) visit(scopes.get(id), crossed(scopes.get(id)) ? across : !across)
  }
  const top = /^\s*flowchart\s+(\w+)/m.exec(lines.join('\n'))?.[1] || 'LR'
  visit(root, ['LR', 'RL'].includes(top))
  return chains.length ? [...lines, ...chains.map((c) => `  ${c.join(' ~~~ ')}`)] : lines
}

/**
 * A slate's Mermaid as a page shows it: no header line (the .mmd file keeps it), no click links
 * (GitHub switches them off), without the subgraphs and notes hide names (the slate's own title and
 * legend card: the page says the same in words), and boxes no line touches set out in rows (inRows).
 */
export function pageMermaid(mermaid, { hide = [] } = {}) {
  const lines = String(mermaid ?? '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .filter((line) => !/^\s*%%/.test(line) && !/^\s*click\s/.test(line))
  // a hidden subgraph goes with everything in it, and any line to what was in it
  const kept = []
  const gone = new Set()
  let depth = 0
  for (const line of lines) {
    const t = line.trim()
    if (depth) {
      if (SUBGRAPH.test(t)) depth += 1
      else if (t === 'end') depth -= 1
      const m = SUBGRAPH.exec(t) || NODE.exec(t)
      if (m) gone.add(m[1])
      continue
    }
    const m = SUBGRAPH.exec(t)
    if (m && hide.includes(m[1])) {
      gone.add(m[1])
      depth = 1
      continue
    }
    // a hidden note on its own (the legend card is one note since 2026-12-02), and any line to it
    const n = !m && NODE.exec(t)
    if (n && hide.includes(n[1])) {
      gone.add(n[1])
      continue
    }
    kept.push(line)
  }
  const body = gone.size
    ? kept.filter((line) => {
        const m = LINK.exec(line.trim())
        return !(m && (gone.has(m[1]) || gone.has(m[2])))
      })
    : kept
  // nothing left but the header: no diagram
  if (!body.some((line) => line.trim() && !/^flowchart\s/.test(line.trim()))) return ''
  return inRows(body).join('\n').trim()
}

/** A page's diagram in words: each top-level group on a line with the boxes in it, any depth ('' for none). */
function listOf(body) {
  const groups = new Map()
  const stack = []
  const words = (raw) => decodeLabel(`"${raw}"`).replace(/\s+/g, ' ').trim()
  const code = (text) => (/[`]/.test(text) ? md(text) : `\`${text}\``)
  for (const line of body.split('\n')) {
    const t = line.trim()
    const sub = SUBGRAPH.exec(t)
    if (sub) {
      stack.push(words(/\["(.*)"\]$/.exec(t)?.[1] ?? ''))
      continue
    }
    if (t === 'end') {
      stack.pop()
      continue
    }
    if (LINK.test(t) || !NODE.test(t)) continue
    const text = words(/"(.*)"/.exec(t)?.[1] ?? '')
    if (!text) continue
    const group = stack[0] ?? ''
    if (!groups.has(group)) groups.set(group, [])
    groups.get(group).push(text)
  }
  return [...groups.entries()]
    .sort(([a], [b]) => (a === '' ? -1 : b === '' ? 1 : a.localeCompare(b)))
    .map(([group, items]) => `- ${group ? `**${md(group)}**: ` : ''}${items.sort().map(code).join(', ')}`)
    .join('\n')
}

/**
 * The comment lines a .mmd file carries after its header (canonical.mjs commentLines: the legend
 * card's words), as the page says them: the card's first line is its title, which the page's own
 * heading says already.
 */
export function captionOf(mermaid) {
  const lines = String(mermaid ?? '').replace(/\r\n?/g, '\n').split('\n')
  const out = []
  for (const line of lines.slice(/^%%\s*slatebox:/.test(lines[0] || '') ? 1 : 0)) {
    const m = /^%%\s?(.*)$/.exec(line)
    if (!m) break
    if (m[1].trim()) out.push(m[1].trim())
  }
  return out.slice(1)
}

/** A planned page with its diagram: the slate's Mermaid in a ```mermaid block, or a line saying it waits. */
export function renderPage(page, mermaid) {
  const body = pageMermaid(mermaid, { hide: page.hide || [] })
  const caption = body ? captionOf(mermaid).map((line) => sentence(line)).join('\n\n') : ''
  const block = body ? `\`\`\`mermaid\n${body}\n\`\`\`${caption ? `\n\n${caption}` : ''}` : '_This view has no notes yet; its diagram appears here once it has._'
  const list = body ? listOf(body) : ''
  return page.text
    .replace(DIAGRAM_LINE, () => block)
    .replace(new RegExp(`${LIST_LINE}\\n*`), () => (list ? `## In words\n\n${list}\n\n` : ''))
}
