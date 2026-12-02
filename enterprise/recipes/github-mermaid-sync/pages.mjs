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
//   docs/architecture/data.md, api.md        Data, the API surface
// Each page: a breadcrumb ("Up:" the page above, and the path from the top once deeper), the view's
// diagram, a line per part saying what it does, "Drill into" the pages below it, and
// "Open the live slate". Links are relative, so they work on any branch or fork.
// A page is planned here (pure: from the spec and the files the companion follows) with one line
// standing for its diagram (DIAGRAM_LINE); the Diagrams as code run puts the slate's Mermaid there
// (renderPage), so a page and its .mmd file always draw the same thing.

export const DIAGRAM_LINE = '<!-- slatebox:diagram -->'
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
  // a part's Components: the same name as its diagram file, as a page
  const name = followed.file.split('/').pop().replace(/\.[a-z]+$/i, '')
  return `${dir}components/${name}.md`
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
export function pagesFor({ spec = null, followed = [], folder = 'docs/architecture/', slateUrl = () => null, documents = [] }) {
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
    out.push({ file: page.file, diagram: page.followed.file, text: `${lines.join('\n').replace(/\n{3,}/g, '\n\n').trim()}\n` })
  }
  return out
}

/** A slate's Mermaid as a page shows it: no header line (the .mmd file keeps it), no click links (GitHub switches them off). */
export function pageMermaid(mermaid) {
  return String(mermaid ?? '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .filter((line) => !/^%%\s*slatebox:/.test(line) && !/^\s*click\s/.test(line))
    .join('\n')
    .trim()
}

/** A planned page with its diagram: the slate's Mermaid in a ```mermaid block, or a line saying it waits. */
export function renderPage(page, mermaid) {
  const body = pageMermaid(mermaid)
  const block = body ? `\`\`\`mermaid\n${body}\n\`\`\`` : '_This view has no notes yet; its diagram appears here once it has._'
  const at = page.text.indexOf(DIAGRAM_LINE)
  return at < 0 ? page.text : `${page.text.slice(0, at)}${block}${page.text.slice(at + DIAGRAM_LINE.length)}`
}
