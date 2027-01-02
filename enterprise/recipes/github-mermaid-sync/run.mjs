// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// G3 run, per mapped slate and its file:
//   repo → slate  when a push to the default branch touched the file (or on Run now, or the first
//                 time): the file read at that commit. A file whose body hash is one Slatebox wrote
//                 (its own merged pull request) only moves the base. Any other edit is merged three
//                 ways (merge.mjs) and read onto the slate with sync plans (adds, text and shape
//                 changes, lines; never a move); a conflict keeps the canvas and leaves a note.
//   slate → repo  the slate written as canonical Mermaid (moving notes changes nothing). When its
//                 hash differs from what the pull request last carried (or, with none open, from
//                 the file), the file goes in one commit on the slatebox/ branch and one open pull
//                 request (a ProposedWrite: the runtime sends it only under the standing permission,
//                 else it is an action card). The commit carries Slatebox-Recipe-Run: <run id>.
//                 It runs after a person's edits (slate_saved, 10 minutes after a slate's last
//                 save), after Living architecture changed a mapped slate (recipe_event), and on
//                 Run now or "Save to repo now" (manual): each is the same export, of the slates the
//                 trigger names (a push, Run now and the first run: every slate).
//                 A file a person changed on the pull request's branch is never written over: the
//                 slate says it waits, and once that pull request merges, the edit is merged three
//                 ways against the version it was made on (the file's header names it).
//                 A Markdown file keeps everything around its first mermaid block.
// A draw.io or Excalidraw file (format drawio or excalidraw, or a mapped file named .drawio or
// .excalidraw) is kept one way: the slate is written as that file (imports/api/common/diagram-export,
// the same bytes for the same slate) whenever the file's hash differs, through the same one pull
// request; moving notes is a change there, since the file keeps the layout. An edit to the file is
// never read back onto the slate (the log says the next update replaces it), and a person's commit
// on the pull request's branch is never written over (the slate says it waits, as for Mermaid).
// The first contact with a file that already exists never changes the slate: the canvas is the truth
// until the two have agreed once. A conflict stays (its note on the slate, its line in the pull
// request) until the canvas version is merged or a later merged edit no longer disagrees. Loop prevention: our own merged body is recognized by its hash,
// and an import that changes nothing exports nothing new.
import { applyPlanToJSON } from 'slateboxjs/operations'
import { canonicalGraph, slateToMermaid, withoutDrillMark } from '/imports/api/common/mermaid/index.mjs'
import { sha1Hex } from '/imports/api/common/mermaid/canonical.mjs'
import { DIAGRAM_LABEL, slateToDiagram } from '/imports/api/common/diagram-export/index.mjs'
import { guardedMermaid } from '/imports/api/common/diagram-export/mermaid-size.mjs'
import { readsHere, secretLike } from './file.mjs'
import { graphChanges } from './merge.mjs'
import { renderPage } from './pages.mjs'
import { cloudOnSlate, copyOf } from '../_github-code/cloud-signs.mjs'
import { nestedSiblings, publicHeldSources, retiredToOffer, runSources, siblingSection, sourceDiagramMaps, sourcePaths, sourcesOf, textHash as fileHash } from './sources.mjs'

const KEEP_PROPOSED = 5
// A page's first line says Slatebox keeps it (pages.mjs HEAD; the vendor's OURS_MARK)
const OURS = 'Kept by Slatebox'
// cursor.docs for a page whose file is a person's: never written over
const PERSONS = 'person'
const KEEP_CONFLICTS = 50
const EVENT_ELEMENTS = 200 // the most an event lists
const KEEP_SENT = 2 // graphs of the last proposals: the base for an edit made on top of one of them

/** A conflict as the cursor keeps it, and its note on the slate. */
const conflictRow = (path, c) => ({
  kind: c.kind, id: c.id,
  text: c.reason === 'frame'
    ? `${path} puts “${c.canvas.text}” in another group. Notes are never moved for you: move it on the canvas to match.`
    : `Changed in both places: “${c.canvas?.text ?? c.canvas?.label ?? c.id}” here, “${c.repo?.text ?? c.repo?.label ?? 'removed'}” in ${path}. The canvas version is kept.`,
})
// The file kind a path holds: a drawing file by its extension, else Mermaid (.mmd, or a .md file's block).
const DRAWING = { '.drawio': 'drawio', '.excalidraw': 'excalidraw' }
export const fileKindOf = (path) => DRAWING[`${path}`.toLowerCase().match(/\.[a-z]+$/)?.[0]] ?? 'mermaid'
const EXTENSION = { md: 'md', drawio: 'drawio', excalidraw: 'excalidraw' }

// A slate with no notes of its own: what its file waits for, in the run's words and on the slate.
const emptyWords = ({ name, path, drawingWaits }) => (drawingWaits ? `${name}: its drawing waits as suggestions. Keep it, and ${path} follows.` : `${name} has no notes yet; ${path} waits until it has`)
const waitsLine = (repo, path, drawingWaits) => ({ key: `legend:${path}`, text: drawingWaits ? `Waits for the drawing on this slate: keep the suggestions, and ${repo} ${path} follows.` : `No notes on this slate yet: ${repo} ${path} follows once it has some.`, anchor: 'legend' })

/** The slate, without the notes this recipe adds to it (the legend, conflicts), as a drawing file; null when it has no notes. */
function drawingOf(slate, kind, exclude) {
  const skip = new Set((exclude || []).map(String))
  const nodes = (slate.nodes || []).filter((node) => !skip.has(`${node?.options?.id}`))
  try {
    return kind === 'mermaid' ? guardedMermaid({ nodes }, () => slateToDiagram({ ...slate, nodes }, kind)) : slateToDiagram({ ...slate, nodes }, kind)
  } catch (error) {
    if (error?.code === 'diagram_empty') return null
    throw error
  }
}

/**
 * The words of the legend card another recipe keeps on a slate (Living architecture's: the view's
 * title, the commit it is as of, what is not drawn, the icons' credits), as the file's comment lines.
 * Its navigation ("Up: System context ›", a trail) opens slates on the canvas and is left out; a line's
 * drill marker (›) goes.
 */
export function captionLines(slate, ids) {
  const want = new Set((ids || []).map(String))
  if (!want.size) return []
  const out = []
  for (const node of slate?.nodes || []) {
    if (!want.has(`${node?.options?.id}`)) continue
    for (const line of `${node.options.text ?? ''}`.split('\n')) {
      const text = line.trim()
      if (!text || /^(Up|Path):\s/.test(text)) continue
      out.push(withoutDrillMark(text))
    }
  }
  return out
}

const slug = (name) => `${name ?? ''}`.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'diagram'

/** The ledger row holding a file's graphs: { base, sent }. */
const graphsKey = (path) => `graphs:${path}`

/** The graphs of the proposals still kept (by hash). */
const keepSent = (sent, hashes) => Object.fromEntries(Object.entries(sent || {}).filter(([h]) => hashes.includes(h)))

/** The version of ours a file was edited from, when its header names one we still hold. */
const startedFrom = (entry, file) => (file.header && entry.sent?.[file.header.hash]) || null

/** Whether the engine refused a drawing for its size: more notes or lines than a slate holds, or a place or a size past its edges. */
const tooLarge = (error) => ['note_limit', 'connector_limit'].includes(error.code) || /\b(?:x|y|width|height) must be a number from /.test(error.message)

/** The slate with a file's edits on it, one plan at a time (others are answered between them). */
async function applyAll(slate, plans, path) {
  let out = slate
  for (const plan of plans) {
    await new Promise((resolve) => { setImmediate(resolve) })
    try {
      out = applyPlanToJSON(out, plan, { userMessage: 'sync', requireMatches: true }).slate
    } catch (cause) {
      if (cause?.name !== 'OperationPlanError') throw cause
      // (said in words, and not one to try again)
      const why = tooLarge(cause) ? 'Make it shorter, or stop syncing it, then run this again.' : 'One of its edits does not fit what the slate holds. Check its last edits, or stop syncing it, then run this again.'
      throw Object.assign(new Error(`${path} could not be drawn on its slate. ${why}`, { cause }), { name: 'DiagramRefused', code: 'diagram_refused', status: 422, forPeople: true })
    }
  }
  return out
}

export default async function run(ctx) {
  const config = { folder: 'docs/architecture/', branch: 'slatebox/architecture', format: 'mmd', direction: 'LR', reviewers: [], ...ctx.instance.config }
  const trigger = ctx.run.trigger || {}
  const github = ctx.vendor.github
  // the files' own text is read, merged and laid out in the reader's process, where the server has one (file.mjs)
  const reading = ctx.reading || readsHere
  const cursor = { files: {}, ...(ctx.instance.cursor || {}) }
  const folder = config.folder && !config.folder.endsWith('/') ? `${config.folder}/` : config.folder || ''
  const push = trigger.kind === 'vendor' && trigger.event === 'github.push' && trigger.repo === config.repo ? trigger : null
  const slates = []
  const files = []
  const lines = []
  const allConflicts = []
  let ref = push?.after ?? null
  // A person's edits (slate_saved), Living architecture's (recipe_event) and Save to repo now on one
  // slate export only the slates they name: another slate someone is still editing waits for its own
  // quiet time. A push, Run now and the first run export every slate.
  const only = ['slate_saved', 'recipe_event', 'manual'].includes(trigger.kind) && Array.isArray(trigger.shareIds) && trigger.shareIds.length ? new Set(trigger.shareIds) : null
  const usedPaths = new Set()
  // drawings this run leaves out because they were offered before, just as they are now (stillWaits)
  const offered = new Set()
  const seen = new Set()
  // each followed file's Mermaid as this run leaves it, for its page (config.pages): only when the
  // page can show it with its file (its slate is exported now, or its file already says the same)
  const pageDiagram = new Map()
  cursor.removed = { ...(cursor.removed || {}) }
  // Sync to GitHub (sources.mjs): a public repository with slates only a team can see waits for the
  // person's yes, at every run (a repository made public after they said yes while it was private too)
  const sources = sourcesOf(config)
  let publicHold = false
  let heldSources = new Set()
  // each source's slates as they are now (public or team-only), not as they were when it was last listed
  let live = config
  if (sources.length) {
    const info = await github.head(config.repo)
    if (!ref) ref = info.sha
    const publicNow = new Map()
    for (const s of sources) {
      for (const f of s.files || []) {
        if (publicNow.has(f.shareId)) continue
        const got = await ctx.slates.read({ shareId: f.shareId }).catch(() => null)
        publicNow.set(f.shareId, typeof got?.public === 'boolean' ? got.public : f.public === true)
      }
    }
    // (a source's confirmedPublic is kept only when its person said yes to a public repository: one that was private then is held now)
    heldSources = publicHeldSources(config, info.private, publicNow)
    publicHold = heldSources.size > 0
    if (publicHold) ctx.log('warn', 'confirm_public', `${config.repo} is public. Confirm to keep syncing ${sources.filter((s) => heldSources.has(s.instanceId)).map((s) => s.name || s.recipeId).join(', ')}: anyone on the internet would be able to read their slates, including ones only your team can see now. Their files were not written.`)
    live = { ...config, sources: sources.filter((s) => !heldSources.has(s.instanceId)).map((s) => ({ ...s, files: (s.files || []).map((f) => ({ ...f, public: publicNow.get(f.shareId) === true })) })) }
  }
  // A slate mapped by hand that holds what runs in a cloud (config.cloudMaps, the runtime's: public-gate.mjs) waits for a yes
  // in a public repository: its file goes in a write of its own, a card that says so, and the others go on without it
  const cloudMaps = config.cloudMaps || {}
  // (a copy of such a slate is known by what is on it alone, and waits for a yes to that very slate: config.cloudYes)
  // (after a yes, what still waits is put on a card once more: the yes was for the slates its card named)
  const waitsAs = (hash) => (config.cloudYes?.length ? `${hash}@${textHash(config.cloudYes.join('|'))}` : hash)
  let isPublic = null
  const asksFirst = async () => (isPublic ??= (await github.head(config.repo)).private === false)
  const waiting = { files: [], lines: [] }
  let held = Object.values(cloudMaps).some((m) => m.held)
  // what each file came from, for the gate it passes before it is sent
  const from = {}
  // the default branch's head, read once when a step needs it
  const headRef = async () => {
    if (!ref) ref = (await github.head(config.repo)).sha
    return ref
  }
  // Sync it anyway: the files the person let through although they look like they hold a secret
  const allowHeld = new Set(Array.isArray(config.allowHeld) ? config.allowHeld : [])
  const diagramHeld = []
  const checked = (map, path) => Boolean(map.source) && !allowHeld.has(path)
  const heldSecret = (map, path, content, why = checked(map, path) ? secretLike(content) : null) => {
    if (!why) return false
    diagramHeld.push({ path, why: 'secret' })
    ctx.log('warn', 'secret_held', `${path} is held: it looks like it contains ${why}. Fix the slate, or choose Sync it anyway.`)
    return true
  }

  // What it keeps in the repository, for a pull request whose files change on the default branch too: the files
  // that follow a slate one way, and those people edit on both sides with the commit each was last read at.
  const oneWay = new Set()
  const readAt = {}
  // The slates mapped by hand, then those it follows by role (Living architecture's, when its "Keep the
  // diagrams in the repo too" is on: each with its file already named, docs/architecture/modules.mmd).
  for (const map of [...(config.maps || []), ...(config.followed || []), ...sourceDiagramMaps(live)]) {
    // One slate, one file: a slate named twice, or two slates on one file, would write over each other.
    if (seen.has(map.shareId)) continue
    seen.add(map.shareId)
    const got = await ctx.slates.read({ shareId: map.shareId, ...(map.role ? { legends: true } : { comments: true }) })
    if (!got?.slate) {
      ctx.log('warn', 'slate_missing', `the slate ${map.shareId} is not in this project`)
      continue
    }
    const { slate, revision, slateId } = got
    const exclude = got.metaNoteIds || []
    const drawingWaits = Boolean(got.drawingWaits)
    const comments = map.role ? captionLines(slate, got.captionNoteIds) : []
    const ext = EXTENSION[config.format] || 'mmd'
    let path = map.file || `${folder}${slug(slate.options?.name)}.${ext}`
    if (usedPaths.has(path)) {
      if (map.file) {
        ctx.log('warn', 'file_taken', `${path} is already kept for another slate; ${map.shareId} is skipped`)
        continue
      }
      path = `${folder}${slug(slate.options?.name)}-${map.shareId.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8)}.${ext}`
    }
    usedPaths.add(path)
    const copied = !map.source && !cloudMaps[map.shareId] && cloudOnSlate(slate) ? [copyOf(map.shareId)] : null
    const clouds = copied || cloudMaps[map.shareId]?.clouds
    from[path] = map.source ? { source: map.source } : { shareId: map.shareId, slateId, ...(clouds && { clouds }) }
    const asked = !map.source && (copied ? !(config.cloudYes || []).includes(copied[0]) : cloudMaps[map.shareId]?.held === true)
    if (asked) held = true
    const waits = asked && (await asksFirst())
    // The graphs (the last agreed base, and what the last proposals carried) live in the ledger, one
    // row per file: a repository's diagrams are far more than the 64 KB a cursor keeps. A cursor
    // written before that still holds them inline and is read as it is (moved on the next save).
    const kept = cursor.files[path] || {}
    const graphs = 'base' in kept || 'sent' in kept ? { base: kept.base ?? null, sent: kept.sent || {} } : (await ctx.ledger.get(graphsKey(path))) || { base: null, sent: {} }
    const entry = { proposed: [], synced: null, conflicts: [], held: false, ...kept, base: graphs.base ?? null, sent: graphs.sent || {}, shareId: map.shareId }
    const name = `${slate.options?.name ?? 'Diagram'}`
    const kind = fileKindOf(path)
    if (kind !== 'mermaid') {
      // A drawing file, one way (see the top of this file).
      const out = drawingOf(slate, kind, exclude)
      const hash = out ? sha1Hex(out.content) : null
      let fileNow = entry.synced
      if (!entry.synced || (push ? (push.paths || []).includes(path) : trigger.kind === 'manual')) {
        if (!ref) ref = (await github.head(config.repo)).sha
        const text = await github.contents(config.repo, path, ref)
        entry.commit = ref
        fileNow = text === null ? null : sha1Hex(text)
        // Our own file, merged: what was proposed before it is in it (or was replaced by it).
        if (fileNow !== null && entry.proposed.includes(fileNow)) {
          entry.proposed = entry.proposed.slice(entry.proposed.indexOf(fileNow) + 1)
          entry.held = false
        } else if (fileNow !== null && entry.synced && fileNow !== entry.synced)
          ctx.log('info', 'one_way', `${path} was edited in the repository; a ${DIAGRAM_LABEL[kind]} file follows ${name}, so the next update replaces the edit`)
        entry.synced = fileNow
      }
      const branchNow = trigger.kind === 'manual' || push ? fileNow : entry.proposed.at(-1) ?? fileNow
      if (!out) ctx.log('info', 'empty_slate', emptyWords({ name, path, drawingWaits }))
      entry.bare = !out && !entry.synced
      const exporting = Boolean(out) && !(only && !only.has(map.shareId)) && hash !== branchNow
      if (exporting && trigger.kind !== 'manual' && entry.proposed.length) {
        // A person's commit on the pull request's branch (a file we did not propose) is not written over.
        const onBranch = await github.contents(config.repo, path, config.branch)
        const branchHash = onBranch === null ? null : sha1Hex(onBranch)
        entry.held = onBranch !== null && !entry.proposed.includes(branchHash) && branchHash !== fileNow
      } else if (exporting) entry.held = false
      const notes = [
        ...(entry.held ? [{ key: `held:${path}`, text: `Someone changed ${path} on ${config.branch}. Slatebox does not write over a person's commit: merge or close that pull request and this slate follows.`, anchor: 'legend' }] : []),
        entry.bare ? waitsLine(config.repo, path, drawingWaits) : { key: `legend:${path}`, text: `Saved to ${config.repo} ${path}${entry.commit ? ` @ ${entry.commit.slice(0, 7)}` : ''}`, link: { url: `https://github.com/${config.repo}/blob/HEAD/${path.split('/').map(encodeURIComponent).join('/')}` }, anchor: 'legend' },
      ]
      slates.push({ role: 'mapped', key: map.shareId, slateId, expectedRevision: revision, plans: [], notes })
      if (exporting && entry.held) ctx.log('warn', 'held_by_person', `${path} was changed by a person on ${config.branch}; it is not written over`)
      if (!waits) delete entry.waits
      if (exporting && !entry.held && !(waits && entry.waits === waitsAs(hash) && trigger.kind !== 'manual') && !heldSecret(map, path, out.content)) {
        ;(waits ? waiting : { files }).files.push({ path, content: out.content })
        ;(waits ? waiting : { lines }).lines.push(`- \`${path}\`: the slate as a ${DIAGRAM_LABEL[kind]} file (${out.notes} note${out.notes === 1 ? '' : 's'}, ${out.lines} line${out.lines === 1 ? '' : 's'})`)
        if (waits) entry.waits = waitsAs(hash)
        else entry.proposed = [...entry.proposed.filter((h) => h !== hash), hash].slice(-KEEP_PROPOSED)
      }
      if (out && !exporting && !entry.held && hash !== fileNow && !waits && hash === entry.proposed.at(-1)) offered.add(path)
      if (map.role) oneWay.add(path)
      const { base, sent, ...small } = entry
      cursor.files[path] = { ...small, conflicts: [] }
      continue
    }
    const ours = canonicalGraph(slate, { exclude })

    // Repo → slate.
    const readFile = !entry.synced || (push ? (push.paths || []).includes(path) : trigger.kind === 'manual')
    let theirsText = null
    let theirsFile = null
    if (readFile) {
      if (!ref) ref = (await github.head(config.repo)).sha
      theirsText = await github.contents(config.repo, path, ref)
      if (theirsText !== null) theirsFile = await reading.diagram(theirsText, path)
      entry.commit = ref
    }
    let after = slate
    let fileGraph = entry.base
    if (theirsFile) {
      const { hash, graph: theirs } = theirsFile
      if (!theirs) ctx.log('warn', 'file_unreadable', `${path} is not a Mermaid flowchart Slatebox can read; it is left as it is`)
      if (theirs) {
        fileGraph = theirs
        if (hash === entry.synced || entry.proposed.includes(hash)) {
          // Our own body, merged: the base moves; nothing to read onto the slate. What we proposed
          // before it is merged with it (or was replaced by it).
          entry.base = theirs
          entry.synced = hash
          entry.proposed = entry.proposed.includes(hash) ? entry.proposed.slice(entry.proposed.indexOf(hash) + 1) : entry.proposed
          entry.sent = keepSent(entry.sent, entry.proposed)
          entry.held = false
          // the canvas version of every conflict is in the file now
          entry.conflicts = []
        } else if (!(startedFrom(entry, theirsFile) || entry.base)) {
          // First contact with an existing file: the canvas stays as it is; the file will follow it.
          ctx.log('info', 'first_contact', `${path} exists; the slate is kept and the file will follow it`)
        } else if (map.role) {
          // A slate it follows by role is Living architecture's, built from the code: its file is a copy,
          // one way. An edit to the file is not brought onto the slate (it would stop those notes
          // following the code); the next export carries the slate over it, in a pull request a person merges.
          ctx.log('info', 'one_way', `${path} was edited in the repository; it follows ${name} (built from the code), so the next update replaces the edit`)
          entry.base = theirs
          entry.synced = hash
        } else {
          // A person's edit on top of a file Slatebox wrote (its header names which: an edit made on
          // the pull request's branch) is merged against that version; else against the last merge.
          const { conflicts, plans, stayed, ...counts } = await reading.merge({ base: startedFrom(entry, theirsFile) || entry.base, ours, theirs, slate, direction: config.direction, commented: got.commented ?? {} }, path)
          if (stayed) ctx.log('info', 'comments_stay', `${path} no longer has ${stayed === 1 ? 'a note' : `${stayed} notes`} people have open comments on, so ${stayed === 1 ? 'it stays' : 'they stay'} on ${name}`)
          if (plans.length) {
            after = await applyAll(slate, plans, path)
            ctx.emit('mermaid.sync.imported', { file: path, slateId, ...counts })
          }
          if (conflicts.length) ctx.emit('mermaid.sync.conflict', { file: path, elements: conflicts.slice(0, EVENT_ELEMENTS).map((c) => `${c.kind}:${c.id}`) })
          // this merge's conflicts replace the last ones (an element both sides now agree on is done)
          entry.conflicts = conflicts.map((c) => conflictRow(path, c)).slice(0, KEEP_CONFLICTS)
          if (plans.length) slates.push({ role: 'mapped', key: map.shareId, slateId, expectedRevision: revision, plans, notes: [] })
          entry.base = theirs
          entry.synced = hash
        }
      }
    }

    // Slate → repo.
    const made = guardedMermaid(after, () => slateToMermaid(after, { canonical: true, direction: config.direction, shareId: map.shareId, revision, exclude, comments }))
    // The body the last proposal carried goes out with that proposal's header: the slate's revision
    // moves with every note a recipe keeps on it (this one's "Synced with" too), and a header that
    // only names a newer revision would be a commit that changes nothing (Run now on an open pull
    // request, the full run a new file list starts).
    const same = made.hash === entry.proposed.at(-1) && Number.isInteger(entry.proposedRev)
    const out = same ? { ...made, mermaid: made.mermaid.replace(/^(%% slatebox:\S+ rev:)\d+/, `$1${entry.proposedRev}`) } : made
    // Against the branch: what the open pull request last carried, else the file on the default branch.
    // Run now and Save to repo now offer the file whenever it differs from the default branch: what
    // was proposed may have waited as an approval card (the vendor commits only what the branch lacks).
    // After a push (a merge), against the file as merged: what was proposed before may be in it, or
    // may have been left out (a file a person changed on the branch is never written over).
    const fileNow = theirsFile ? theirsFile.hash : entry.synced
    const branchNow = trigger.kind === 'manual' || push ? fileNow : entry.proposed.at(-1) ?? fileNow
    // A slate with nothing on it (its first drawing still waits as suggestions, or a person emptied it) is
    // not written: an empty diagram is never offered and never replaces a file.
    const empty = !(after === slate ? ours : canonicalGraph(after, { exclude }))?.nodes?.length
    if (empty) ctx.log('info', 'empty_slate', emptyWords({ name, path, drawingWaits }))
    entry.bare = empty && !entry.synced
    const exporting = !empty && !(only && !only.has(map.shareId)) && out.hash !== branchNow
    // a file kept again after an earlier pull request took it out
    delete cursor.removed[path]
    if (exporting && trigger.kind !== 'manual' && entry.proposed.length) {
      // A person changed the file on the pull request's branch (its body no longer matches the hash
      // its header says Slatebox wrote): it is not written over. The slate says so, and the next
      // export waits until that pull request is merged (the merge brings their edit to the slate).
      const onBranch = await github.contents(config.repo, path, config.branch)
      const { header, hash: branchHash } = onBranch === null ? { header: null, hash: null } : await reading.diagram(onBranch, path)
      const byPerson = onBranch !== null && (header ? header.bodyHash !== header.hash : !entry.proposed.includes(branchHash))
      entry.held = byPerson && branchHash !== fileNow
    } else if (exporting) entry.held = false
    // its page draws what the file will hold: not while a person's change to the file is held
    if (map.role && !waits && !(exporting && entry.held) && (!only || only.has(map.shareId) || out.hash === branchNow || empty)) pageDiagram.set(map.file || path, empty ? '' : out.mermaid)
    const legend = entry.bare ? waitsLine(config.repo, path, drawingWaits) : { key: `legend:${path}`, text: `Synced with ${config.repo} ${path}${entry.commit ? ` @ ${entry.commit.slice(0, 7)}` : ''}`, link: { url: `https://github.com/${config.repo}/blob/HEAD/${path.split('/').map(encodeURIComponent).join('/')}` }, anchor: 'legend' }
    const notes = [
      ...entry.conflicts.map((c) => ({ key: `conflict:${path}:${c.kind}:${c.id}`, text: c.text, anchor: 'legend' })),
      ...(entry.held ? [{ key: `held:${path}`, text: `Someone changed ${path} on ${config.branch}. Slatebox does not write over a person's commit: merge or close that pull request and this slate follows.`, anchor: 'legend' }] : []),
      legend,
    ]
    if (!waits) allConflicts.push(...entry.conflicts.map((c) => ({ file: path, kind: c.kind, id: c.id })))
    const listed = slates.find((s) => s.key === map.shareId)
    if (listed) listed.notes.push(...notes)
    else slates.push({ role: 'mapped', key: map.shareId, slateId, expectedRevision: revision, plans: [], notes })
    if (exporting && entry.held) ctx.log('warn', 'held_by_person', `${path} was changed by a person on ${config.branch}; it is not written over`)
    let current = theirsText
    if (exporting && !entry.held && current === null && /\.md$/i.test(path)) {
      if (!ref) ref = (await github.head(config.repo)).sha
      current = await github.contents(config.repo, path, ref)
    }
    const around = /\.md$/i.test(path) ? current : null
    const file = { mermaid: out.mermaid, path, name, current: around, check: checked(map, path) }
    // (with nothing of the repository's in it, there is no file to read)
    const { content, secret } = exporting && !entry.held ? await (around === null ? readsHere : reading).place(file, path) : { content: null, secret: null }
    if (!waits) delete entry.waits
    if (exporting && waits) {
      if ((entry.waits !== waitsAs(out.hash) || trigger.kind === 'manual') && !heldSecret(map, path, content, secret)) {
        waiting.files.push({ path, content })
        waiting.lines.push(`- \`${path}\`: ${graphChanges(fileGraph, canonicalGraph(after, { exclude }))}`)
        // (not one of the proposals: once there is a yes, the file is offered as any other)
        entry.waits = waitsAs(out.hash)
      }
    } else if (exporting && !entry.held && !heldSecret(map, path, content, secret)) {
      // A Markdown file keeps its prose, as it is on the default branch.
      files.push({ path, content })
      const graph = canonicalGraph(after, { exclude })
      lines.push(`- \`${path}\`: ${graphChanges(fileGraph, graph)}`)
      entry.proposed = [...entry.proposed.filter((h) => h !== out.hash), out.hash].slice(-KEEP_PROPOSED)
      if (!same) entry.proposedRev = Math.max(0, Math.floor(Number(revision) || 0))
      entry.sent = { ...keepSent(entry.sent, entry.proposed.slice(-KEEP_SENT)), [out.hash]: graph }
    }
    if (!empty && !exporting && !entry.held && out.hash !== fileNow && !waits && out.hash === entry.proposed.at(-1)) offered.add(path)
    if (map.role) oneWay.add(path)
    else readAt[path] = entry.commit ?? null
    const { base, sent, ...small } = entry
    await ctx.ledger.upsert([{ key: graphsKey(path), kind: 'graphs', data: { base, sent } }])
    cursor.files[path] = small
  }
  // Living architecture's documents (SPEC.md): written one way, when their words changed since the
  // last pull request (on any run: the words come from Living architecture's last run)
  cursor.docs = { ...(cursor.docs || {}) }
  for (const doc of config.documents || []) {
    const hash = textHash(doc.text)
    if (cursor.docs[doc.file] === hash || usedPaths.has(doc.file)) continue
    usedPaths.add(doc.file)
    files.push({ path: doc.file, content: doc.text })
    lines.push(`- \`${doc.file}\`: the architecture in words, from the same spec as the diagrams`)
    cursor.docs[doc.file] = hash
    delete cursor.removed[doc.file]
  }
  // Living architecture's pages (README.md, containers.md, components/<part>.md, ...): each view as a
  // Markdown page GitHub draws, with the same Mermaid as its .mmd file, and links up and down
  for (const page of config.pages || []) {
    if (!pageDiagram.has(page.diagram) || usedPaths.has(page.file)) continue
    // a recipe that syncs inside this folder (Living architecture: infrastructure's infra/) is linked from its README
    const siblings = page.file === `${folder}README.md` ? nestedSiblings(live, folder) : []
    const text = siblingSection(renderPage(page, pageDiagram.get(page.diagram)), siblings, page.file)
    const hash = textHash(text)
    if (cursor.docs[page.file] === hash) continue
    // A page Slatebox has not written yet is never put over a person's file (a README.md of their
    // own in that folder): on the default branch it must be missing or say Slatebox keeps it. Their
    // file stays; Run now looks again.
    if (!cursor.docs[page.file] || (cursor.docs[page.file] === PERSONS && trigger.kind === 'manual')) {
      if (!ref) ref = (await github.head(config.repo)).sha
      const there = await github.contents(config.repo, page.file, ref)
      if (there !== null && there !== undefined && !`${there}`.split('\n').slice(0, 3).some((line) => line.includes(OURS))) {
        if (cursor.docs[page.file] !== PERSONS) ctx.log('info', 'not_ours', `${page.file} is a person's file; Slatebox leaves it as it is and keeps its page out`)
        cursor.docs[page.file] = PERSONS
        continue
      }
    } else if (cursor.docs[page.file] === PERSONS) continue
    usedPaths.add(page.file)
    files.push({ path: page.file, content: text })
    from[page.file] = from[page.diagram]
    lines.push(`- \`${page.file}\`: the page for \`${page.diagram.split('/').pop()}\`, browsable on GitHub`)
    cursor.docs[page.file] = hash
    delete cursor.removed[page.file]
  }
  // Files Living architecture kept here and no longer draws (config.retired): taken out in the same
  // pull request (on any run: refreshCompanions also starts a full run when the list grows), and offered
  // again on a full run while one is still on the branch (sources.mjs retiredToOffer: a removal whose
  // write never landed is not done)
  // (listings: each folder listed once a run at each ref, shared with runSources: retiredToOffer)
  const listings = new Map()
  const recheck = { github, repo: config.repo, branch: config.branch, recheck: trigger.kind === 'manual' || Boolean(push), cursor, usedPaths, ref: headRef, listings }
  for (const file of config.retired || []) {
    if (!(await retiredToOffer(recheck, file))) continue
    // a person's file where a page would have gone was never Slatebox's: it stays
    if (cursor.docs[file] === PERSONS) {
      delete cursor.docs[file]
      cursor.removed[file] = true
      continue
    }
    usedPaths.add(file)
    files.push({ path: file, remove: true })
    lines.push(`- \`${file}\`: taken out; Living architecture no longer draws it`)
    cursor.removed[file] = true
    delete cursor.files[file]
    delete cursor.docs[file]
  }
  // Sync to GitHub's one-way files, pages, READMEs and manifest.json (sources.mjs)
  const synced = await runSources({ ctx, config: live, cursor, github, files, lines, from, usedPaths, pageDiagram, only, origin: config.origin || '', recheck: recheck.recheck, ref: headRef, listings })
  synced.held = [...diagramHeld, ...synced.held]
  cursor.lastSync = { held: synced.held.slice(0, 40), warnings: synced.warnings.slice(0, 40), publicHold, heldPublic: [...heldSources], files: files.length }
  ctx.setCursor(cursor)

  const writes = []
  const fromOf = (list) => Object.fromEntries(list.map((f) => [f.path, from[f.path] || {}]))
  const mode = ['branch', 'default_branch'].includes(config.mode) && sources.length ? config.mode : 'pull_request'
  // a recipe's own files never replace a person's file there (only files Slatebox keeps: onlyOursPaths)
  const owned = new Set(sources.flatMap((src) => [...sourcePaths(src), ...(src.retired || [])]))
  for (const path of [...(config.documents || []).map((d) => d.file), ...(config.pages || []).map((p) => p.file).filter((p) => cursor.docs[p] !== PERSONS), ...(config.retired || []), ...owned]) oneWay.add(path)
  for (const path of Object.keys(readAt)) oneWay.delete(path)
  const whose = { keeps: [...oneWay], reads: readAt }
  // What an earlier run offered and nobody approved is in no repository yet: a file that is still the same stays in the
  // change this run asks for (its card is replaced by this one), however few files changed since.
  const stillWaits = ({ path, content, remove }) => offered.has(path)
    || (oneWay.has(path) && (remove ? cursor.removed[path] === true : [textHash(content), fileHash(content)].includes(cursor.docs[path])))
  const asked = async (key, list, words) => {
    if (!list.length) return []
    const cards = ((await ctx.unapproved?.(key)) || []).filter((card) => /^(?::\d+)?$/.test(card.key.slice(key.length)))
    const taken = new Set([...files, ...waiting.files].map((f) => f.path))
    for (const { body } of cards) for (const file of body?.files || []) {
      if (taken.has(file.path) || !stillWaits(file)) continue
      taken.add(file.path)
      list.push(file)
      from[file.path] = body.from?.[file.path] || from[file.path]
      const line = `${body.body || ''}`.split('\n').find((one) => one.startsWith(`- \`${file.path}\``))
      if (line) words.push(line)
    }
    // (fewer parts than before: what the last ones held is in these)
    return cards.map((card) => card.key).filter((one) => Number(one.slice(key.length + 1) || 0) * 40 >= list.length)
  }
  // (not those that wait for a yes to a public repository: each of those cards is for the slates it names)
  const spare = await asked(`mermaid-sync:${config.repo}`, files, lines)
  if (files.length) {
    const body = [
      ...((config.maps || []).length ? ['Slatebox keeps these diagrams in step with their slates. Merge this pull request to bring the files up to date; edit the files in any pull request and the slates follow once it merges.'] : []),
      ...((config.followed || []).length ? ['Living architecture builds these diagrams from the code; Slatebox keeps them here as Mermaid files. Merge this pull request to bring them up to date. They are a copy: change the code (or the slates), not the files.'] : []),
      ...((config.pages || []).length ? [`Browse them on GitHub from \`${config.pages[0].file}\`: each page draws one view and links to the views above and inside it.`] : []),
      ...(files.some((f) => fileKindOf(f.path) !== 'mermaid') ? ['The draw.io and Excalidraw files follow their slates one way: change the slate, and the next pull request carries it here.'] : []),
      '',
      ...lines,
      ...(allConflicts.length ? ['', 'Changed in both places (the canvas version is kept):', ...allConflicts.map((c) => `- \`${c.file}\`: ${c.kind} ${c.id}`)] : []),
      ...(sources.length && !(config.followed || []).length ? [`Slatebox keeps ${sources.map((src) => src.name || src.recipeId).join(', ')} here. Edit the slates in Slatebox, not these files: the next sync replaces them.`] : []),
      ...(synced.warnings.length ? ['', 'Not carried over:', ...synced.warnings.slice(0, 40).map((w) => `- ${w}`)] : []),
      ...(publicHold ? ['', `Waiting for a yes: ${config.repo} is public, and ${sources.filter((s) => heldSources.has(s.instanceId)).map((s) => s.name || s.recipeId).join(', ')} keeps slates only the team can see. Confirm in that recipe's Sync to GitHub settings.`] : []),
      ...(synced.held.length ? ['', 'Held: looks like it contains a secret (fix the slate, or choose Sync it anyway in the recipe\'s Settings):', ...synced.held.map((h) => `- \`${h.path}\``)] : []),
    ].join('\n')
    // only Living architecture's or hand-mapped slates: the title it always had (the dogfood pull requests do not churn)
    const title = sources.length && !(config.followed || []).length && !(config.maps || []).length ? 'Update files kept by Slatebox' : 'Update architecture diagrams'
    // at most 40 files a commit: more go as further commits in the same run, each with the run's trailer
    for (let at = 0, part = 0; at < files.length; at += 40, part += 1) {
      const chunk = files.slice(at, at + 40)
      const guarded = chunk.map((f) => f.path).filter((p) => owned.has(p))
      const write = mode === 'pull_request'
        ? { kind: 'github.pull_request', target: { repo: config.repo, branch: `refs/heads/${config.branch}` }, body: { files: chunk, from: fromOf(chunk), title, message: title, body, trailer: `Slatebox-Recipe-Run: ${ctx.run.id}`, reviewers: config.reviewers, ...(sources.length && { sync: true }), ...(guarded.length && { onlyOursPaths: guarded }), ...whose } }
        : { kind: 'github.commit', target: { repo: config.repo, branch: `refs/heads/${mode === 'default_branch' ? config.defaultBranch || config.branch : config.branch}`, ...(mode === 'default_branch' && { targetsDefaultBranch: true }) }, body: { files: chunk, from: fromOf(chunk), message: title, trailer: `Slatebox-Recipe-Run: ${ctx.run.id}`, sync: true, ...whose } }
      writes.push({ ...write, key: part ? `mermaid-sync:${config.repo}:${part}` : `mermaid-sync:${config.repo}`, events: { opened: 'mermaid.sync.pr_opened', updated: 'mermaid.sync.pr_updated' } })
    }
  }
  // What waits for a yes goes in a write of its own: the gate turns it back (the repository is public) and it stays on its
  // card. With nothing waiting any more that card is done with: the file is offered as any other.
  const waitKey = (part) => `mermaid-sync:${config.repo}:public${part ? `:${part}` : ''}`
  for (let at = 0, part = 0; at < waiting.files.length; at += 40, part += 1) {
    const chunk = waiting.files.slice(at, at + 40)
    writes.push({
      kind: 'github.pull_request', waits: true, key: waitKey(part), target: { repo: config.repo, branch: `refs/heads/${config.branch}` },
      body: { files: chunk, from: fromOf(chunk), title: 'Update architecture diagrams', message: 'Update architecture diagrams', body: ['Slatebox keeps these diagrams in step with their slates.', '', ...waiting.lines.slice(at, at + 40)].join('\n'), trailer: `Slatebox-Recipe-Run: ${ctx.run.id}`, reviewers: config.reviewers, ...whose },
    })
    cursor.waits = Math.max(cursor.waits || 0, part + 1)
  }
  const done = cursor.waits && !(held && (await asksFirst())) ? Array.from({ length: cursor.waits }, (_, part) => waitKey(part)) : []
  if (done.length) delete cursor.waits
  const retire = [...done, ...spare]
  ctx.setCursor(cursor)
  return {
    desired: { slates },
    writes,
    ...(retire.length && { retire }),
    summary: publicHold && !files.length ? `${config.repo} is public: confirm to keep syncing. Nothing was written.` : files.length ? `${files.length} diagram file${files.length === 1 ? '' : 's'} to update in ${config.repo}.` : 'The diagrams and their files agree.',
  }
}

// a short, stable hash of a document's words (FNV-1a), to tell a changed document
function textHash(text) {
  let h = 0x811c9dc5
  for (const ch of String(text)) h = Math.imul(h ^ ch.charCodeAt(0), 0x01000193) >>> 0
  return h.toString(36)
}
