// A note shown as it could be, right where it stands: drawn over the real one at its height in the stack, while the real one
// is out of sight. Nobody can touch it, and it is left out of saves, undo, files and what others see (a conversation's preview
// is held the same way: components/useConversationPreview.js). The view does not move, and nothing marks it on the slate:
// the panel beside it says what it is.
import { compat } from 'slateboxjs'
import { PREVIEW_PREFIX } from '../../api/common/conversation-preview.mjs'

const inert = Object.freeze({ canMove: false, canResize: false, canRotate: false, canDelete: false, canDuplicate: false,
  canConnect: false, canEditText: false, canSelect: false, persist: false, exportable: false })

/** engine: the page's v2 slate. → { show(options or null), end() }: show(null) is the slate as it is. */
export function inPlace(engine) {
  const id = (one) => `${PREVIEW_PREFIX}place-${one}`
  let now = null, wanted = null
  const release = engine.setDragPolicy?.({
    governs: (node) => (now && node?.id === now.id ? inert : null),
    onEnd: () => ({ accept: false }),
    // somebody's change replaced every note, this one too: it is drawn again
    onNotesReplaced() { const again = wanted; if (now) { now = null; if (again) show(again) } },
  })
  function drop() {
    if (!now) return
    const { id: gone, node, under } = now
    now = null
    under?.style.removeProperty('opacity')
    engine.withPolicyAuthority(() => { if (engine.nodes.one(gone) === node) engine.nodes.remove(gone) })
  }
  function show(options) {
    const was = now
    wanted = options
    now = null
    if (options) {
      const own = `${id(options.id)}-${Math.random().toString(36).slice(2, 7)}`
      const mine = { id: own, node: null, under: was?.under ?? null }
      now = mine
      engine.withPolicyAuthority(() => {
        mine.node = engine.nodes.add(compat.v1NodeToV2({ ...options, id: own }))
      })
      Promise.resolve(mine.node.ready).then(() => {
        if (now !== mine) return
        mine.node.applyGovernance?.()
        const group = mine.node.svgGroup?.node, under = engine.nodes.one(options.id)?.svgGroup?.node
        if (!group || !under) return
        group.style.pointerEvents = 'none'
        group.setAttribute('aria-hidden', 'true')
        group.setAttribute('data-in-place', options.id)
        under.after(group)
        under.style.opacity = '0'
        mine.under = under
      }).catch(() => undefined)
    }
    if (was) {
      const mine = now
      now = was
      const { under } = was
      drop()
      now = mine
      // (from one choice to the next the old one does not show in between)
      if (mine && under) under.style.opacity = '0'
    }
    engine.notifyNodeChanged?.()
  }
  return { show, end() { wanted = null; drop(); release?.(); engine.notifyNodeChanged?.() } }
}
