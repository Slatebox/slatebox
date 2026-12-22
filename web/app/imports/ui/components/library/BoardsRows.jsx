import React from 'react'
import Box from '@mui/material/Box'
import AccountTreeOutlined from '@mui/icons-material/AccountTreeOutlined'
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

// The desktop dock keeps the library, its three previews, and the available imports in separate rows.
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
  return (
    <span data-boards-dock="" style={{ display: 'block', width: '100%', maxWidth: 392, boxSizing: 'border-box' }}>
      <Box component="span" sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 1 }}>
        <Typography variant="body2" component="span" aria-hidden="true" sx={{ fontWeight: 700 }}>Boards and starters</Typography>
        <ButtonBase onClick={() => go({})} sx={{ ...dockLinkSx(dark), mr: -1 }}>See all ›</ButtonBase>
      </Box>
      <Box component="span" sx={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 1.25 }}>
        {stripPicks({}).map(([id, name]) => (
          <ButtonBase key={id} aria-label={'Add ' + name} onClick={() => go({ add: id })}
            sx={{ display: 'flex', flexDirection: 'column', justifyContent: 'flex-start', gap: .75, color: 'inherit',
              borderRadius: '8px', '&:hover, &:focus-visible': { color: accent },
              '&:focus-visible': { outline: '2px solid', outlineOffset: 2 },
              '& img': { width: '100%', aspectRatio: '16 / 9', display: 'block', borderRadius: '7px', background: '#faf8f2' },
              '&:hover img': { outline: '2px solid', outlineColor: accent } }}>
            <img src={'/library/' + id + '-still.svg'} alt="" />
            <Typography variant="caption" sx={{ fontWeight: 600, lineHeight: 1.35 }}>{name}</Typography>
          </ButtonBase>
        ))}
      </Box>
      <Box component="span" data-boards-dock-links="" sx={{
        display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(158px, 100%), 1fr))',
        gap: .5, mt: 1.75, pt: 1.25, borderTop: '1px solid rgba(255,255,255,.16)',
        '&:empty': { display: 'none' },
        '& > :last-child:nth-child(odd)': { gridColumn: '1 / -1' },
        '& > .MuiButtonBase-root, & > span': { borderRadius: '8px', bgcolor: 'rgba(255,255,255,.055)' },
        '& .MuiButtonBase-root:not([data-place-dismiss])': {
          justifyContent: 'flex-start', gap: 1, textAlign: 'left', minWidth: 0, whiteSpace: 'normal', overflowWrap: 'anywhere',
        },
        '& .diagram-icon': { width: 22, height: 22, flexShrink: 0, bgcolor: '#fff', p: '3px', borderRadius: '6px' },
      }}>
        {canImport && <ButtonBase onClick={() => { onDone?.(); openImport(true) }} data-import-diagram-open="" sx={dockLinkSx(dark)}>
          <AccountTreeOutlined className="diagram-icon" sx={{ color: '#274764' }} />Import a diagram
        </ButtonBase>}
        <EnterpriseSlot name="addmenu.import" onDone={onDone} variant="dock" dark={dark} />
        <PlaceDockRows items={places.items} dark={dark} onDone={onDone} />
      </Box>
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
