import React from 'react'
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome'
import OpenInNewIcon from '@mui/icons-material/OpenInNew'
import { BarButton, useRoving } from './parts'
import EnterpriseSlot from '../../common/EnterpriseSlot'

/**
 * The bar over notes a recipe keeps up to date (owner 2026-12-02: the edit bar stayed live behind the
 * "update automatically" notice). The notice is the bar: what updates them and Stop updating (enterprise
 * code, note.recipes); then Open, when one note links somewhere, and Ask Slatebox. No color, shape, text
 * or delete: those come back once a person chooses Stop updating, when the notes are theirs to edit.
 */
export default function MaintainedBar({ slate, nodes, mode, barRef, onAsk, canAsk, editable }) {
  useRoving(barRef, [mode])
  const compact = mode !== 'full'
  const one = nodes.length === 1 ? nodes[0] : null
  const link = one?.options?.link
  const opens = Boolean(link?.show && link?.data && one?.links?.navigate)
  return (
    <div ref={barRef} className="sb-style-bar sb-maintained-bar" data-mode={mode === 'phone' ? 'compact' : mode} role="toolbar"
      aria-label={one ? 'A note that updates automatically' : `${nodes.length} notes that update automatically`} data-maintained-bar={nodes.length}>
      <EnterpriseSlot name="note.recipes" slate={slate} noteIds={nodes.map((n) => n.options?.id ?? n.id)} editable={editable} placement="inline" />
      {(opens || canAsk) && (
        <div className="sb-maintained-actions">
          {opens && (
            <BarButton label="Open the note's link" tip={compact} onClick={(event) => one.links.navigate(event)} data-maintained-open="">
              <OpenInNewIcon aria-hidden style={{ width: 16, height: 16 }} />Open
            </BarButton>
          )}
          {canAsk && (
            <BarButton className="sb-ask" tip={compact} label={one ? 'Ask Slatebox about this note' : `Ask Slatebox about these ${nodes.length} notes`} onClick={() => onAsk(nodes)}>
              <AutoAwesomeIcon aria-hidden style={{ width: 16, height: 16 }} />{compact ? 'Ask' : 'Ask Slatebox'}
            </BarButton>
          )}
        </div>
      )}
    </div>
  )
}
