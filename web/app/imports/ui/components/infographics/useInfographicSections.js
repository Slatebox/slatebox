// The canvas side of an infographic's sections (owner AppA, A1): the slate's text-edit and move
// listener for infographic notes. See docs/infographics-contract.md §2.3.
//
// - A person edits a bound note's words (a label, a number): the content changes through
//   model.writeBack, the page is compiled again and only what changed is sent (recompileSection),
//   so a bar grows with its number and longer words push the sections below down (reflow).
//   A new number keeps its source only if the person says so (onConfirm); until then it is flagged.
// - A person moves a whole section (its group): the section keeps that offset through every
//   recompile. A person moves or resizes one note: it is placed by hand (part.manual) and the
//   reflow leaves it where it is.
// Remote changes are not handled here: the person who made the change sends the recompile.
import { useMemo, useRef } from 'react'
import executeSlateOperations from '../../../api/client/executeSlateOperations'
import { SLATE_KEY } from '../../../api/common/infographics/contract.mjs'
import { bindingOf, readRecord, writeBack } from '../../../api/common/infographics/model.mjs'
import { installedSupport, plansOf, recompileSection } from '../../../api/common/infographics/compile.mjs'

const MESSAGE = 'Infographic updated'

const exported = (slate) => {
  const json = slate?.exportJSON?.()
  return typeof json === 'string' ? JSON.parse(json) : json || { nodes: [] }
}
const optionsOf = (slate, id) => {
  const engine = slate?.v2 ?? slate
  return engine?.nodes?.one?.(id)?.options || null
}
const at = (o) => ({ x: Number(o?.xPos ?? o?.x) || 0, y: Number(o?.yPos ?? o?.y) || 0 })

/**
 * The listener, without React: { onPackage(pkg), manual } for one slate.
 * getSlate() → the live slate; apply({ slate, plan }) → Promise (the engine's live applier);
 * onConfirm({ factId, source, keep }) asks the person whether a changed number keeps its source
 * (keep() sends the recompile with the source kept); support: the engine's features.
 */
// The note ids a package names (a text edit, a move, a resize).
const idsOfPackage = (pkg) => {
  const ids = new Set()
  if (pkg?.data?.id) ids.add(String(pkg.data.id))
  for (const o of pkg?.data?.nodeOptions || pkg?.data?.nodes || []) if (o?.id) ids.add(String(o.id))
  return ids
}
// The note ids operations change (what their packages echo back while they are applied).
const idsOfOperations = (operations) => {
  const ids = new Set()
  for (const op of operations) {
    for (const id of op?.target?.ids || []) ids.add(String(id))
    for (const n of op?.nodes || []) if (n?.id) ids.add(String(n.id))
    if (op?.target?.id) ids.add(String(op.target.id))
  }
  return ids
}

export function createInfographicSections({ getSlate, apply = executeSlateOperations, onConfirm = null, support = null } = {}) {
  const manual = new Set()
  let busy = false
  // the notes the recompile being applied changes: their packages are its own echo, not the person's edit
  let applying = new Set()
  // the person's edits made while a recompile was applied, followed once it is done (never dropped)
  const waiting = []

  async function send(slate, operations) {
    if (!operations.length) return
    busy = true
    applying = idsOfOperations(operations)
    try {
      for (const plan of plansOf(operations, MESSAGE)) await apply({ slate, plan })
    } finally {
      busy = false
      applying = new Set()
    }
  }

  async function recompile(slate, record, content, sectionId) {
    const next = { ...record, content }
    // Before the engine stores the record, the live slate keeps it for this session.
    if (!(support || installedSupport()).slateRecord) slate.options[SLATE_KEY] = next
    const operations = recompileSection(next, sectionId, exported(slate), { manual, engine: support || undefined })
    await send(slate, operations)
  }

  async function onText(slate, record, pkg) {
    const note = optionsOf(slate, pkg.data.id) || { id: pkg.data.id }
    const result = writeBack(record, { ...note, id: pkg.data.id }, pkg.data.text)
    if (!result) return
    await recompile(slate, record, result.content, result.sectionId)
    if (result.confirm && onConfirm) {
      onConfirm({
        factId: result.confirm.factId,
        source: result.confirm.source,
        keep: async () => {
          const kept = writeBack(record, { ...note, id: pkg.data.id }, pkg.data.text, { keepSource: true })
          if (kept) await recompile(slate, readRecord(slate) || record, kept.content, kept.sectionId)
        },
      })
    }
  }

  async function onMove(slate, record, pkg) {
    const moved = (pkg.data?.nodeOptions || pkg.data?.nodes || []).map((o) => ({ ...o, id: String(o.id) }))
    const bySection = new Map()
    for (const o of moved) {
      const binding = bindingOf(record, o)
      if (!binding) continue
      if (!bySection.has(binding.sectionId)) bySection.set(binding.sectionId, [])
      bySection.get(binding.sectionId).push(o)
    }
    if (!bySection.size) return
    const json = exported(slate)
    const sections = { ...record.sections }
    let sectionMoved = false
    for (const [sectionId, list] of bySection) {
      const group = record.sections[sectionId]?.groupId
      const members = json.nodes.filter((n) => bindingOf(record, n.options)?.sectionId === sectionId)
      const whole = group && list.length >= members.length
      // The section's card (or chip) is drawn at the section's box, moved by its offset.
      const card = members.find((n) => ['card', 'chip'].includes(bindingOf(record, n.options)?.slot))
      const box = record.sections[sectionId]?.box
      const prev = sections[sectionId]?.offset || { x: 0, y: 0 }
      if (whole && card && box) {
        // The section moved as one: it keeps the offset.
        const now = at(card.options)
        sections[sectionId] = { ...sections[sectionId], manual: true, offset: { x: now.x - box.x, y: now.y - box.y } }
        sectionMoved = Math.abs(now.x - box.x - prev.x) > 0.5 || Math.abs(now.y - box.y - prev.y) > 0.5
      } else {
        for (const o of list) manual.add(o.id)
      }
    }
    if (sectionMoved) {
      const next = { ...record, sections }
      slate.options[SLATE_KEY] = next
      if ((support || installedSupport()).slateRecord) await send(slate, [{ kind: 'update_slate', changes: { [SLATE_KEY]: next } }])
    }
    // The engine stores the hand-placed flag on the note's part once it has parts.
    if ((support || installedSupport()).part) {
      const ops = [...manual].map((id) => {
        const o = optionsOf(slate, id)
        return o?.sbPart && !o.sbPart.manual ? { kind: 'update_nodes', target: { ids: [id] }, changes: { part: { ...o.sbPart, manual: true } } } : null
      }).filter(Boolean)
      await send(slate, ops)
    }
  }

  async function follow(pkg) {
    const slate = getSlate()
    const record = readRecord(slate)
    if (!slate || !record) return
    try {
      if (pkg.type === 'onNodeTextChanged' && typeof pkg.data?.text === 'string' && pkg.data.id) await onText(slate, record, pkg)
      else if (pkg.type === 'onNodesMove') await onMove(slate, record, pkg)
      else if (pkg.type === 'onNodeResized' && pkg.data?.id && bindingOf(record, { id: pkg.data.id })) manual.add(String(pkg.data.id))
    } catch (error) {
      console.error('The infographic could not follow that change:', error)
    }
  }

  return {
    manual,
    async onPackage(pkg) {
      if (!pkg?.type) return
      if (busy) {
        const ids = idsOfPackage(pkg)
        // an echo of the recompile being applied is dropped; another edit waits its turn
        if (ids.size && ![...ids].some((id) => applying.has(id))) waiting.push(pkg)
        return
      }
      await follow(pkg)
      while (waiting.length && !busy) await follow(waiting.shift())
    },
  }
}

/**
 * The listener for the canvas's slate (a ref to the live slate). Canvas.jsx hands it every local
 * change package: infographicSections.onPackage(pkg).
 */
export default function useInfographicSections(slateRef, { onConfirm = null } = {}) {
  const confirmRef = useRef(onConfirm)
  confirmRef.current = onConfirm
  return useMemo(() => createInfographicSections({
    getSlate: () => slateRef.current,
    onConfirm: (ask) => confirmRef.current?.(ask),
  }), [slateRef])
}
