// infographic-native (M3, docs/infographics-contract.md §12): every slate made as an infographic before native slates
// (a v1 record: a locked page, locked glows, a live write-back) becomes an ordinary native slate:
//   - the locked page note is unlocked and becomes the backdrop (role background, part page/backdrop); the locked glow
//     notes are taken off and their glows go on the slate background (only where the slate has no background yet);
//   - every note that shows a fact gets its cite (the fact and its source), from the record's fact sheet;
//   - the footer credit links to the slate's own canvas;
//   - the record becomes v2 provenance (inert: nothing draws, listens or lays out from it);
//   - the slate is stamped options.infographicMigrated = <contentHash>, and a stamped slate is skipped.
// A person's notes never move and are never restyled, and no connector is added to an existing copy. Library items of
// kind infographic become kind slate in the infographic format, and every library version (and draft) holding an
// infographic's content becomes a slate's content made native the same way (nativeLibraryContent: what the item page
// shows, a copy makes, a package carries and an import takes all agree). One-shot and idempotent, at every boot. Pure
// apart from the injected collections and save core.
import { CITE_KEY, CITE_MAX_FACTS, LIBRARY_FORMAT, LIBRARY_TAG, MIGRATED_KEY } from '../../imports/api/common/infographics/contract.mjs'
import { citeFor, factsOf, linkCredit, readLegacyRecord, recordFromView, recordView, showsDisplay, showsFacts } from '../../imports/api/common/infographics/model.mjs'
import { isPictureFact } from '../../imports/api/common/picture-credit.mjs'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { backgroundFor, installedSupport, styleFor } from '../../imports/api/common/infographics/compile.mjs'

export const INFOGRAPHIC_NATIVE = 'migration:infographic-native-001'
// The facts a note cites already; a found picture's credit is none.
const ownFacts = (o) => (o[CITE_KEY]?.facts || []).filter((fact) => !isPictureFact(fact))
const MIGRATION_ACTOR = Object.freeze({ kind: 'system', userId: null, name: 'Slatebox' })

/**
 * The stored slate made native (a copy), or null when it holds no v1 record or was migrated already.
 * origin: the app's address (the credit's link). → { slate, hash }
 */
export function nativeSlate(stored, { origin = '' } = {}) {
  const legacy = readLegacyRecord(stored)
  if (!legacy) return null
  const view = recordView(stored)
  const record = recordFromView(view)
  const hash = record.provenance.contentHash
  if (stored.options?.[MIGRATED_KEY] === hash) return null
  const frameId = legacy.frame?.noteId || (view.prefix ? `${view.prefix}-frame` : null)
  const isGlow = (id) => Boolean(frameId && String(id).startsWith(`${frameId}--glow-`))
  const sections = new Map((legacy.content.sections || []).map((s) => [s.id, s]))
  const facts = new Map((legacy.content.facts || []).map((f) => [f.id, f]))
  const nodes = []
  for (const node of stored.nodes || []) {
    const o = node?.options || {}
    if (isGlow(o.id)) continue
    if (frameId && String(o.id) === frameId) {
      // the page: unlocked, the backdrop (its place, size and paint as they are)
      const { isLocked: _locked, ...rest } = o
      nodes.push({ ...node, options: { ...rest, sbRole: 'background', sbPart: { section: 'page', slot: 'backdrop', index: 0 } } })
      continue
    }
    const section = sections.get(o.sbPart?.section)
    const text = String(o.text ?? '')
    if (section && text && !ownFacts(o).length) {
      // a fact the note prints as a whole number, in a note that prints values (never a step badge or a source line)
      const shown = showsFacts(o) ? factsOf(section).filter((id) => facts.get(id)?.display && showsDisplay(text, facts.get(id).display)) : []
      const cite = shown.length ? citeFor(shown, legacy.content) : null
      if (cite) {
        nodes.push({ ...node, options: { ...o, [CITE_KEY]: { facts: [...cite.facts, ...(o[CITE_KEY]?.facts || [])].slice(0, CITE_MAX_FACTS) } } })
        continue
      }
    }
    nodes.push(node)
  }
  const options = { ...(stored.options || {}), infographic: record, [MIGRATED_KEY]: hash }
  let slate = { ...stored, options, nodes }
  // the glows go on the slate background (the engine's own background key), where the slate has none of its own yet
  const glowsWere = (stored.nodes || []).some((n) => isGlow(n?.options?.id))
  if (glowsWere && !stored.options?.containerStyle) {
    const box = view.frame?.box || { x: 0, y: 0, w: 1080, h: 1350 }
    const background = backgroundFor(styleFor(view.styleId), box, installedSupport())
    try {
      const applied = applyPlanToJSON({ options: slate.options, nodes: slate.nodes }, { message: 'The theme background', operations: [{ kind: 'update_slate', changes: { background } }] }, { userMessage: 'Set the theme background', requireMatches: false }).slate
      slate = { ...slate, options: { ...slate.options, ...(applied.options?.containerStyle && { containerStyle: applied.options.containerStyle }) } }
    } catch { /* a background the engine refuses: the backdrop still carries the page */ }
  }
  if (stored.shareId && origin) slate = linkCredit(slate, `${String(origin).replace(/\/$/, '')}/canvas/${stored.shareId}`)
  return { slate, hash }
}

/**
 * A library version's content (or an item's draft, or a package's content) made native: kind infographic becomes kind
 * slate, and a slate with a v1 record becomes an ordinary slate (nativeSlate). Its credit is not linked to any canvas
 * (a library version is public: nobody's own slate address goes in it). → the new content, or null when nothing changes.
 */
export function nativeLibraryContent(content) {
  if (!content || typeof content !== 'object' || Array.isArray(content)) return null
  const kindWas = content.kind === 'infographic'
  const made = content.slate && typeof content.slate === 'object' ? nativeSlate(content.slate) : null
  if (!kindWas && !made) return null
  return { ...content, ...(kindWas && { kind: 'slate' }), ...(made && { slate: made.slate }) }
}

/**
 * The slate options the migration changed, as their own paths (options.infographic, options.infographicMigrated,
 * options.containerStyle ...), never options as a whole: the save core writes options.searchText beside a save of the
 * notes, and MongoDB refuses one update that sets both options and a path inside it ("Updating the path
 * 'options.searchText' would create a conflict at 'options'": every v1 slate failed the boot migration on TEST v2.15.0).
 */
export function changedOptions(before = {}, after = {}) {
  const set = {}
  for (const [key, value] of Object.entries(after || {})) {
    if (JSON.stringify(value) !== JSON.stringify(before?.[key])) set[`options.${key}`] = value
  }
  return set
}

/**
 * deps: slates, items and versions (raw collections), saveCore (the slate save core), origin (the app's address), log.
 * contentHashOf: the library's content hash (library/snapshot.mjs contentHash), kept true on a rewritten version.
 * → { slates: [ids], skipped: [ids], items: [ids], versions: [ids], failed: [ids] } (failed: a slate or version that threw,
 *   so the start-up run does not mark the migration done and the next build tries it again)
 */
export async function migrateInfographicSlates({ slates, items = null, versions = null, contentHashOf = null, saveCore = null, origin = '', log = console }) {
  const report = { slates: [], skipped: [], items: [], versions: [], failed: [] }
  const rows = await slates.find({ 'options.infographic.v': 1 }, { projection: { _id: 1, shareId: 1 } }).toArray()
  for (const row of rows) {
    try {
      let done = null
      const build = (current) => {
        done = nativeSlate(current, { origin })
        return done ? { set: { nodes: done.slate.nodes, ...changedOptions(current.options, done.slate.options) } } : null
      }
      if (saveCore?.save) await saveCore.save({ slateId: row._id, actor: MIGRATION_ACTOR, source: 'migration', build })
      else {
        const current = await slates.findOne({ _id: row._id })
        const set = current && build(current)
        if (set) await slates.updateOne({ _id: row._id, 'options.infographic.v': 1 }, { $set: set.set })
      }
      if (done) report.slates.push(row._id)
      else report.skipped.push(row._id)
    } catch (error) {
      report.skipped.push(row._id)
      report.failed.push(row._id)
      log.error?.(`infographic-native: ${row._id}: ${error?.message}`)
    }
  }
  // library items: an infographic is a slate in the infographic format
  if (items) {
    const old = await items.find({ kind: 'infographic' }, { projection: { _id: 1, synonyms: 1 } }).toArray()
    for (const item of old) {
      const synonyms = [...new Set([...(Array.isArray(item.synonyms) ? item.synonyms : []), LIBRARY_TAG])]
      await items.updateOne({ _id: item._id, kind: 'infographic' }, { $set: { kind: 'slate', format: LIBRARY_FORMAT, synonyms } })
      report.items.push(item._id)
    }
    // a draft (an imported item waiting to be sent) holding an infographic's content
    const drafted = await items.find({ $or: [{ 'draft.kind': 'infographic' }, { 'draft.slate.options.infographic.v': 1 }] }, { projection: { _id: 1, draft: 1 } }).toArray()
    for (const item of drafted) {
      const draft = nativeLibraryContent(item.draft)
      if (draft) await items.updateOne({ _id: item._id }, { $set: { draft } })
    }
  }
  // library versions: what the item page shows and a copy, a package or an import takes, made native once
  if (versions) {
    const old = await versions.find({ $or: [{ 'content.kind': 'infographic' }, { 'content.slate.options.infographic.v': 1 }] }, { projection: { _id: 1 } }).toArray()
    for (const { _id } of old) {
      try {
        const row = await versions.findOne({ _id })
        const content = row && nativeLibraryContent(row.content)
        if (!content) continue
        await versions.updateOne({ _id }, { $set: { content, ...(contentHashOf && { contentHash: contentHashOf(content) }) } })
        report.versions.push(_id)
      } catch (error) {
        report.failed.push(_id)
        log.error?.(`infographic-native: version ${_id}: ${error?.message}`)
      }
    }
  }
  if (report.slates.length || report.items.length || report.versions.length) log.info?.(`infographic-native: ${report.slates.length} slates made native, ${report.items.length} library items made slates, ${report.versions.length} library versions made native`)
  return report
}
