import React from 'react'
import Tooltip from '@mui/material/Tooltip'
import ButtonBase from '@mui/material/ButtonBase'
import Typography from '@mui/material/Typography'
import { requestLibrary } from './libraryBus'
import { stripPicks } from './picks'
import { useAtomValue, useSetAtom } from 'jotai'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import EnterpriseSlot from '../../common/EnterpriseSlot'
import { currentSlate, importDiagramDialog } from '../../jotai/atoms'
import usePlaceItems from '../../common/usePlaceItems'
import usePhoneView from '../../common/usePhoneView'
import PlaceDockRows from './PlaceDockRows'
import { dockAccent, dockLinkSx } from './dockLink.mjs'

// The + menu's "Boards and starters" rows (library final.md §2.2): the desktop dock's and the phone
// sheet's. A chunk of their own, out of the eager bundle: fetched when the + menu first draws.

// Import a diagram is for saved accounts, as on the slate menu: a guest's import is refused.
const useCanImport = () => useTracker(() => { const user = Meteor.user(); return Boolean(user && !user.isAnonymous) }, [])

/**
 * "Boards and starters" in the desktop dock: three pictures (stills: nothing here moves on its own) on the
 * first line, then See all and the imports, wrapping inside the dock's panel so every one is whole (owner
 * 2026-12-02: one long line ran off both edges, "Import from Google Drive" cut off). Library final.md §2.2.
 */
export function BoardsDock({ onDone, dark = false }) {
  const go = (detail) => { onDone?.(); requestLibrary(detail) }
  const openImport = useSetAtom(importDiagramDialog)
  const canImport = useCanImport()
  // Agent places (import.from): the imports a connected tool offers here ("From <tool>", "Connect <tool>"), as data from
  // the server, beside the dock's own imports. Not on a phone (as the Present menu's rows), nor for a guest.
  const shareId = useAtomValue(currentSlate)?.shareId || null
  const phone = usePhoneView()
  const places = usePlaceItems('import.from', { enabled: Boolean(canImport && shareId && !phone), shareId })
  // On the dock's dark panel (`dark`) its links and focus ring take the dark mode's amber, in either mode.
  const accent = dockAccent(dark)
  const look = { display: 'block', borderRadius: 4, overflow: 'hidden', '&:focus-visible': { outline: '2px solid', outlineColor: accent } }
  return (
    <span data-boards-dock="" style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 4, width: '100%', maxWidth: 392, boxSizing: 'border-box' }}>
      <span style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
        <Typography variant="caption" aria-hidden="true" sx={{ fontWeight: 700, whiteSpace: 'nowrap', mr: .5 }}>Boards and starters</Typography>
        {stripPicks({}).map(([id, name]) => (
          <Tooltip key={id} title={'Add ' + name} placement="top">
            <ButtonBase aria-label={'Add ' + name} onClick={() => go({ add: id })}
              sx={{ ...look, width: 64, minHeight: 44, border: '1px solid rgba(0,0,0,.15)', background: '#faf8f2' }}>
              <img src={'/library/' + id + '-still.svg'} alt="" width="64" height="36" style={{ display: 'block' }} />
            </ButtonBase>
          </Tooltip>
        ))}
      </span>
      <span data-boards-dock-links="" style={{ display: 'flex', alignItems: 'center', columnGap: 4, rowGap: 2, flexWrap: 'wrap', marginLeft: -8 }}>
        <ButtonBase onClick={() => go({})} sx={dockLinkSx(dark)}>See all ›</ButtonBase>
        {/* A diagram from draw.io, Visio, Lucidchart, Excalidraw, Miro and more, as notes and lines (ImportDiagramDialog). */}
        {canImport && <ButtonBase onClick={() => { onDone?.(); openImport(true) }} data-import-diagram-open="" sx={dockLinkSx(dark)}>Import a diagram</ButtonBase>}
        {/* A Google Doc, sheet or file as notes to keep or discard, and the Zoom entries (enterprise; empty where its code is locked). */}
        <EnterpriseSlot name="addmenu.import" onDone={onDone} variant="dock" dark={dark} />
        <PlaceDockRows items={places.items} dark={dark} onDone={onDone} />
      </span>
      {places.view}
    </span>
  )
}

/** "Boards and starters", the + menu's first row: three pictures and See all (the library, in Ask Slatebox). */
export function BoardsRow({ onDone, hasBoard = false }) {
  const go = (detail) => { onDone?.(); requestLibrary(detail) }
  const openImport = useSetAtom(importDiagramDialog)
  const canImport = useCanImport()
  return (
    <div role="group" aria-label="Boards and starters" style={{ marginBottom: 14 }}>
      <div className="sb-label" style={{ marginBottom: 6 }}>Boards and starters</div>
      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
        {stripPicks({ hasBoard }).map(([id, name]) => (
          <button key={id} type="button" className="sb-btn" aria-label={'Add ' + name} title={name} onClick={() => go({ add: id })}
            style={{ flex: '1 1 0', minWidth: 44, minHeight: 44, height: 'auto', padding: 4, display: 'flex', flexDirection: 'column', justifyContent: 'flex-start', gap: 2 }}>
            <img src={'/library/' + id + '-still.svg'} alt="" style={{ width: '100%', height: 'auto', display: 'block', borderRadius: 4 }} />
            <span style={{ fontSize: 11, lineHeight: 1.2 }}>{name}</span>
          </button>
        ))}
        <button type="button" className="sb-btn" onClick={() => go({})} style={{ flex: '0 0 auto', height: 'auto' }}>See all ›</button>
      </div>
      {canImport && <button type="button" className="sb-btn" data-import-diagram-open="" onClick={() => { onDone?.(); openImport(true) }} style={{ marginTop: 6, height: 'auto' }}>Import a diagram</button>}
      <EnterpriseSlot name="addmenu.import" onDone={onDone} variant="row" />
    </div>
  )
}
