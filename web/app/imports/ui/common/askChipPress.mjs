// An ask chip (welcome-ecosystem.mjs askLink) acts as a button: a click asks Ask Slatebox and leaves nothing selected,
// so no style bar opens over the chips. The engine selects a note as its press starts (a click is a drag of no
// distance) and again once the press has settled (Node settleAfterDrag, 10 ms later); this lets go of the chip after
// both. Shift or Cmd/Ctrl still select a chip to move or restyle it (the engine never follows the link then).
export const ASK_CHIP_SETTLE_MS = 60

/** slate: the engine slate the chip is on (getSelectedNodes, clearSelection); node: the chip clicked. */
export function releaseAskChip(slate, node, schedule = setTimeout) {
  if (!slate || !node) return
  schedule(() => {
    const selected = slate.getSelectedNodes?.() || []
    // Only the chip the click selected: anything the person selected since is theirs.
    if (selected.length === 1 && selected[0] === node) slate.clearSelection?.()
  }, ASK_CHIP_SETTLE_MS)
}
