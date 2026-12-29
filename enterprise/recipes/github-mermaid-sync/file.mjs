// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The parts of a sync that work on a file's own text and what it says: the file read, its edits merged and laid out as
// plans for the slate, and a Markdown file with its diagram put in. The server runs these in the reader's process
// (server/recipes/reading/), so nothing here changes a slate, and each takes and gives plain data. run.mjs calls them
// through ctx.reading.
import { bodyHashOf, canonicalFromModel, readCanonicalHeader } from '/imports/api/common/mermaid/canonical.mjs'
import { extractMermaid, mermaidBlock, parseMermaid } from '/imports/api/common/mermaid/parse.mjs'
import { syncPlans } from '/imports/api/common/mermaid/sync.mjs'
import { secretIn } from '/imports/api/common/recipe-spec.mjs'
import { mergeGraphs } from './merge.mjs'

/**
 * A file's diagram (a .md file holds it in a ```mermaid block).
 * → { hash, header (canonical.mjs readCanonicalHeader), graph } (graph null: not a flowchart Slatebox can read)
 */
export function readDiagramFile(text) {
  const mermaid = extractMermaid(text)
  let graph = null
  try {
    graph = canonicalFromModel(parseMermaid(mermaid))
  } catch { /* said by the run: it is left as it is */ }
  return { hash: bodyHashOf(mermaid), header: readCanonicalHeader(mermaid), graph }
}

/**
 * A file's edits brought to its slate: merged three ways (merge.mjs), and what that changes on the slate as plans.
 * base, ours, theirs: canonical graphs; slate: as it is now; commented: its notes with an open comment by
 * a person, id → why (they stay when the file drops them: stayed counts them). → { conflicts, plans, added, changed, removed, stayed }
 */
export function mergeDiagram({ base, ours, theirs, slate, direction, commented = {} }) {
  const { merged, conflicts } = mergeGraphs(base, ours, theirs)
  const sync = syncPlans(merged, { current: slate, base: ours, direction, commented })
  return { conflicts, plans: sync.plans, added: sync.created.length, changed: sync.updated.length, removed: sync.deleted.length + sync.disconnected.length, stayed: sync.kept.filter((id) => Object.hasOwn(commented, id)).length }
}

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

/** The file to write. A Markdown file (.md) keeps everything a person wrote around its diagram: only
 * its first mermaid block is replaced (one is added at the end when it has none). */
function fileText({ mermaid, path, name, current = null }) {
  if (!/\.md$/i.test(path)) return mermaid
  const block = mermaid.replace(/\n$/, '')
  const text = typeof current === 'string' ? current.replace(/\r\n?/g, '\n') : ''
  if (text.trim()) {
    const drawn = mermaidBlock(text, { inline: true })
    if (drawn) return `${text.slice(0, drawn.start)}${drawn.indent}${drawn.fence}mermaid\n${block}\n${drawn.indent}${drawn.fence}${text.slice(drawn.end)}`
    return `${text.trimEnd()}\n\n\`\`\`mermaid\n${block}\n\`\`\`\n`
  }
  return `<!-- Kept by Slatebox from the slate "${`${name}`.replace(/--+/g, '-').slice(0, 100)}". Edit it here or on the canvas: both stay in step. -->\n\n\`\`\`mermaid\n${block}\n\`\`\`\n`
}

/** The file to write, and with check what in it looks like a secret (secretLike). → { content, secret } */
export function placeDiagram({ check = false, ...file }) {
  const content = fileText(file)
  return { content, secret: check ? secretLike(content) : null }
}

/** Reads here and now: for a run with no reader's process (ctx.reading), as the recipe's own tests are. */
export const readsHere = Object.freeze({ diagram: async (text) => readDiagramFile(text), place: async (file) => placeDiagram(file), merge: async (job) => mergeDiagram(job) })
