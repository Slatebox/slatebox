// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Sync to GitHub's sources in a keeper's run (run.mjs): config.sources lists each recipe that syncs to
// this repository and branch, with the files it keeps (the service's refreshKeepers names them).
//   diagram            the main loop writes it as canonical Mermaid (one way: the recipe rebuilds it),
//                      or as a draw.io or Excalidraw file; here its page (.md, which GitHub draws)
//   mindmap, gantt     one way: the slate as a Mermaid mind map or Gantt chart, and its page
//   board              one way: board Markdown (a table per board)
//   document, status   one way: the slate's outline as Markdown
// and per source its README.md (an index of its files, "Open in Slatebox" only for public slates) and
// manifest.json (manifest-file.mjs). Nothing is redacted silently: a file that looks like it holds a
// secret is held (listed, not written) until the person says Sync it anyway (config.allowHeld); what an
// exporter cannot carry over is listed. A public repository with slates only a team can see waits for
// the person to confirm it (config.confirmedPublic).
import { slateToMermaid } from '/imports/api/common/mermaid/index.mjs'
import { guardedMermaid } from '/imports/api/common/diagram-export/mermaid-size.mjs'
import { boardToMarkdown, lineText } from '/imports/api/common/markdown/board-md.mjs'
import { outlineOfSlate, outlineToMarkdown } from '/imports/api/common/markdown/outline-md.mjs'
import { secretIn } from '/imports/api/common/recipe-spec.mjs'
import { sha1Hex } from '/imports/api/common/mermaid/canonical.mjs'
import { DIAGRAM_LINE, LIST_LINE, relativeLink, renderPage } from './pages.mjs'
import { manifestFileText } from './manifest-file.mjs'

export const OURS = 'Kept by Slatebox'
const ONE_WAY = new Set(['mindmap', 'gantt', 'board', 'document', 'status'])
const textHash = (text) => `sha1:${sha1Hex(String(text))}`
const header = (name) => `<!-- ${OURS} from the slate "${`${name}`.replace(/--+/g, '-').replace(/[<>]/g, '').slice(0, 100)}". Edit the slate, not this file: the next sync replaces it. -->`

// A link's address reads as "a long random code" to the word check (a slate's id, a Linear issue's
// path): links are checked by what they carry after ? or #, the rest of the text word by word.
const URL_IN_TEXT = /https?:\/\/[^\s)<>\]"'`]+/g
export function secretLike(text) {
  const value = String(text ?? '')
  for (const url of value.match(URL_IN_TEXT) || []) {
    const carried = url.split(/[?#]/).slice(1).join(' ').replace(/[=&]/g, ' ')
    const why = carried ? secretIn(carried) : null
    if (why) return why
  }
  return secretIn(value.replace(URL_IN_TEXT, ' '))
}

/** The sources a keeper's config lists (none for a keeper of Living architecture's or hand-mapped slates only). */
export const sourcesOf = (config) => (Array.isArray(config?.sources) ? config.sources.filter((s) => s && typeof s.instanceId === 'string') : [])

/** The diagram files of every source, as the main loop's maps (one way: role set). */
export function sourceDiagramMaps(config) {
  const out = []
  for (const source of sourcesOf(config)) for (const f of source.files || []) if (f.kind === 'diagram') out.push({ shareId: f.shareId, role: f.role || 'diagram', file: f.file, ...(f.key && { key: f.key }), source: source.instanceId })
  return out
}

/** A source's own README: its files, each linked to its page (or file) and, when the slate is public, to Slatebox. */
export function sourceReadme({ source, files, origin = '', siblings = [] }) {
  const folder = source.folder
  const lines = [`<!-- ${OURS} for the recipe "${`${source.name || source.recipeId}`.replace(/--+/g, '-').replace(/[<>]/g, '')}". Edit the slates in Slatebox, not these files. -->`, '', `# ${lineText(source.name || 'Recipe', 120) || 'Recipe'}`, '']
  lines.push(`Slatebox keeps these files in step with the recipe's slates. Each list item opens its page${origin ? '; "Open in Slatebox" opens the slate when it is public' : ''}.`, '')
  for (const f of [...files].sort((a, b) => (a.file < b.file ? -1 : 1))) {
    const target = relativeLink(`${folder}README.md`, f.page || f.file)
    const open = f.public && origin && f.shareId ? ` · [Open in Slatebox](${origin}/canvas/${encodeURIComponent(f.shareId)})` : ''
    lines.push(`- [${lineText(f.name || f.role, 120).replace(/[[\]]/g, '\\$&')}](${target}) (${f.kind})${open}`)
  }
  for (const s of siblings) lines.push('', `## ${lineText(s.title, 120)}`, '', `- [${lineText(s.name, 120).replace(/[[\]]/g, '\\$&')}](${relativeLink(`${folder}README.md`, `${s.folder}README.md`)})`)
  return `${lines.join('\n')}\n`
}

/** The "Infrastructure" section a code README gets when infra syncs inside its folder. */
export function siblingSection(text, siblings, readmePath) {
  if (!siblings.length) return text
  const add = siblings.map((s) => `\n## ${lineText(s.title, 120)}\n\n- [${lineText(s.name, 120).replace(/[[\]]/g, '\\$&')}](${relativeLink(readmePath, `${s.folder}README.md`)})\n`).join('')
  return `${String(text).replace(/\s+$/, '')}\n${add}`
}

/** The sources whose folder sits inside another source's (or the keeper's own) folder: shown on that README. */
export function nestedSiblings(config, folder) {
  return sourcesOf(config)
    .filter((s) => s.folder !== folder && `${s.folder}`.startsWith(folder))
    .map((s) => ({ title: s.layout === 'infra' ? 'Infrastructure' : lineText(s.name || 'More', 80), name: s.name || s.recipeId, folder: s.folder }))
}

/**
 * Whether a retired file (one Slatebox kept and no longer keeps) is offered for removal at this run.
 * cursor.removed only says a removal was offered: the write carrying it may never have landed (refused,
 * as one pull request of more than 40 files was before writes went in parts, or an approval card a later
 * proposal replaced). So a full run (recheck: Run now, Save to repo now, a push, a new file list) looks
 * again: a file still on the branch it writes to (or, with none yet, the default branch) goes out again.
 * 2026-12-06 dogfood (Slatebox/slatebox#86): eight files from the first export (Components: Main app
 * service, Modules: Canvas and boards, their pages...) stayed on slatebox/architecture with their old
 * caption nodes and › markers, marked removed by a refused write.
 * io: { github, repo, branch, ref() → the default branch's head sha, recheck, cursor, usedPaths }
 */
export async function retiredToOffer(io, file) {
  const { github, repo, branch, cursor, usedPaths } = io
  if (usedPaths.has(file)) return false
  if (!cursor.removed?.[file]) return true
  if (!io.recheck) return false
  // only a file Slatebox wrote (its first lines say so) is taken out again: never a person's (one left
  // where a page would have gone, or written there since)
  const ours = (text) => typeof text === 'string' && slateboxWrote(text)
  if (branch && (await listed(io, branch, file)) && ours(await github.contents(repo, file, branch))) return true
  const ref = await io.ref()
  return Boolean(ref) && (await listed(io, ref, file)) && ours(await github.contents(repo, file, ref))
}

/**
 * Whether a file may be at a ref: its folder is listed once a run (io.listings, shared by every
 * retired file), so only files that are there are read. The retired list only grows (every rename of
 * a part retires a .mmd and its page), and reading each one at two refs spent a low-cost run's 60
 * GitHub calls before it wrote anything (2026-12-07 dogfood: 62 retired files, every push and Save to
 * repo now failed with BudgetExceeded and the keeper paused). Without a listing call, true (read it).
 */
async function listed(io, ref, file) {
  if (typeof io.github?.list !== 'function') return true
  const cut = file.lastIndexOf('/')
  const dir = cut > 0 ? file.slice(0, cut) : ''
  if (!dir) return true
  io.listings = io.listings || new Map()
  const key = `${ref}\n${dir}`
  if (!io.listings.has(key)) io.listings.set(key, Promise.resolve(io.github.list(io.repo, dir, ref)).then((paths) => new Set(paths || [])))
  return (await io.listings.get(key)).has(file)
}
/** A file Slatebox wrote: "Kept by Slatebox" in its first lines, or a Mermaid file's slatebox header. */
const slateboxWrote = (text) => text.split('\n').slice(0, 3).some((line) => line.includes(OURS)) || /^%% slatebox:\S+ rev:\d+/m.test(text.slice(0, 4000))

/**
 * The one-way files and the indexes of every source, after the main loop.
 * io: { ctx, config, cursor, github, files, lines, usedPaths, pageDiagram, ref(), origin, public, recheck }
 * → { held: [{ path, why }], warnings: [string], publicHold: boolean }
 */
export async function runSources(io) {
  const { ctx, config, cursor, files, lines, usedPaths, pageDiagram } = io
  const sources = sourcesOf(config)
  const out = { held: [], warnings: [], publicHold: false }
  if (!sources.length) return out
  cursor.docs = { ...(cursor.docs || {}) }
  cursor.written = { ...(cursor.written || {}) }
  cursor.removed = { ...(cursor.removed || {}) }
  const allow = new Set(Array.isArray(config.allowHeld) ? config.allowHeld : [])
  const only = io.only || null
  const push = (path, content, line) => {
    const why = secretLike(content)
    if (why && !allow.has(path)) {
      out.held.push({ path, why: 'secret' })
      ctx.log('warn', 'secret_held', `${path} is held: it looks like it contains ${why}. Fix the slate, or choose Sync it anyway.`)
      return false
    }
    usedPaths.add(path)
    files.push({ path, content })
    lines.push(line)
    cursor.written[path] = textHash(content)
    delete cursor.removed[path]
    return true
  }
  // A one-way file written only when its words changed since it was last written.
  const offer = (path, content, line) => {
    if (usedPaths.has(path)) return false
    const hash = textHash(content)
    if (cursor.docs[path] === hash) {
      cursor.written[path] = hash
      return false
    }
    if (!push(path, content, line)) return false
    cursor.docs[path] = hash
    return true
  }
  cursor.revisions = { ...(cursor.revisions || {}) }
  for (const source of sources) {
    const kept = []
    for (const f of source.files || []) {
      if (f.kind === 'diagram') {
        // its page, beside the .mmd file the main loop wrote (or left as it was)
        if (f.page && pageDiagram.has(f.file)) {
          const text = renderPage({ text: `${header(f.name)}\n\n# ${lineText(f.name, 120) || 'Diagram'}\n\n${DIAGRAM_LINE}\n\n${LIST_LINE}\n${f.public && io.origin ? `[Open in Slatebox](${io.origin}/canvas/${encodeURIComponent(f.shareId)})\n` : ''}` }, pageDiagram.get(f.file))
          offer(f.page, text, `- \`${f.page}\`: the page for \`${f.file.split('/').pop()}\`, browsable on GitHub`)
        }
        // its hash as the canonical header says it, and the slate's revision when that body last changed
        const synced = cursor.files?.[f.file]
        if (synced?.proposed?.length || synced?.synced) cursor.written[f.file] = `sha1:${synced.proposed?.at(-1) || synced.synced}`
        if (Number.isInteger(synced?.proposedRev)) cursor.revisions[f.file] = synced.proposedRev
        kept.push(f)
        continue
      }
      if (!ONE_WAY.has(f.kind)) continue
      if (only && !only.has(f.shareId) && cursor.docs[f.file]) {
        kept.push(f)
        continue
      }
      const got = await ctx.slates.read({ shareId: f.shareId })
      if (!got?.slate) {
        ctx.log('warn', 'slate_missing', `the slate ${f.shareId} is not in this project`)
        continue
      }
      const name = got.name || f.name
      try {
        let wrote = false
        if (f.kind === 'board') wrote = offer(f.file, boardToMarkdown(got.slate, { title: name, header: header(name) }), `- \`${f.file}\`: the board as Markdown`)
        else if (f.kind === 'document' || f.kind === 'status') wrote = offer(f.file, outlineToMarkdown(outlineOfSlate(got.slate), { header: header(name) }), `- \`${f.file}\`: the slate as Markdown`)
        else {
          const made = guardedMermaid(got.slate, () => slateToMermaid(got.slate, { format: f.kind }))
          const mermaid = `%% ${OURS} from the slate "${`${name}`.replace(/[\r\n]/g, ' ').slice(0, 100)}". Edit the slate, not this file.\n${made.mermaid ?? made}`
          if (/\.(mmd)$/.test(f.file)) wrote = offer(f.file, mermaid.endsWith('\n') ? mermaid : `${mermaid}\n`, `- \`${f.file}\`: the slate as a Mermaid ${f.kind === 'gantt' ? 'Gantt chart' : 'mind map'}`)
          if (f.page) offer(f.page, renderPage({ text: `${header(name)}\n\n# ${lineText(name, 120) || 'Diagram'}\n\n${DIAGRAM_LINE}\n` }, made.mermaid ?? made), `- \`${f.page}\`: the page for \`${f.file.split('/').pop()}\``)
          for (const w of made.warnings || []) out.warnings.push(`${f.file}: ${w}`)
        }
        if (wrote && Number.isInteger(got.revision)) cursor.revisions[f.file] = got.revision
        kept.push(f)
      } catch (error) {
        // what Mermaid cannot carry (a mind map of a slate with no notes, a Gantt chart with no plan) is said, never dropped
        out.warnings.push(`${f.file}: ${error?.message || 'could not be written'}`)
        ctx.log('warn', 'not_carried', `${f.file}: ${error?.message || 'could not be written'}`)
      }
    }
    // README and manifest.json (the c4 layout keeps Living architecture's own README, from pages.mjs)
    if (source.layout !== 'c4') {
      const siblings = nestedSiblings(config, source.folder)
      offer(`${source.folder}README.md`, sourceReadme({ source, files: kept, origin: io.origin || '', siblings }), `- \`${source.folder}README.md\`: the index of ${source.name || 'the recipe'}'s files`)
    }
    const listed = kept.map((f) => ({ path: f.file, page: f.page || null, shareId: f.shareId, role: f.role, key: f.key || null, kind: f.kind, revision: cursor.revisions?.[f.file] ?? null, contentHash: cursor.written[f.file] || null }))
    offer(`${source.folder}manifest.json`, manifestFileText({ recipe: { instanceId: source.instanceId, recipeId: source.recipeId, name: source.name }, folder: source.folder, files: listed }), `- \`${source.folder}manifest.json\`: what ${source.name || 'the recipe'} keeps here`)
    // files this source kept and no longer keeps: taken out (only its own, by list, never by folder);
    // offered again on a full run while still there (retiredToOffer)
    const recheck = { github: io.github, repo: config.repo, branch: config.branch, ref: io.ref || (async () => null), recheck: io.recheck, cursor, usedPaths, listings: io.listings }
    for (const file of source.retired || []) {
      if (!(await retiredToOffer(recheck, file))) continue
      usedPaths.add(file)
      files.push({ path: file, remove: true })
      lines.push(`- \`${file}\`: taken out; ${source.name || 'the recipe'} no longer keeps it`)
      cursor.removed[file] = true
      delete cursor.docs[file]
      delete cursor.written[file]
    }
  }
  return out
}

/** Every path a source would write: the files, their pages, its README and manifest.json. */
export const sourcePaths = (source) => [...(source.files || []).flatMap((f) => [f.file, f.page].filter(Boolean)), ...(source.layout !== 'c4' ? [`${source.folder}README.md`] : []), `${source.folder}manifest.json`]

/**
 * The sources a public repository holds back (their files are not written): each with a slate only
 * the team can see now (publicNow: shareId → public, read at this run; else as last listed) and no yes
 * of its own (source.confirmedPublic, given for that recipe and that repository). One recipe's yes
 * never covers another's.
 */
export function publicHeldSources(config, isPrivate, publicNow = null) {
  const held = new Set()
  if (isPrivate !== false) return held
  for (const s of sourcesOf(config)) {
    if (s.confirmedPublic === true) continue
    const teamOnly = (s.files || []).some((f) => !(publicNow?.has(f.shareId) ? publicNow.get(f.shareId) : f.public === true))
    if (teamOnly) held.add(s.instanceId)
  }
  return held
}

/** Whether this keeper holds any source back in a public repository (publicHeldSources). */
export const publicHoldFor = (config, isPrivate, publicNow = null) => publicHeldSources(config, isPrivate, publicNow).size > 0
