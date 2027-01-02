import React, { Suspense, useEffect, useRef } from 'react'
import { Meteor } from 'meteor/meteor'
import Box from '@mui/material/Box'
import IconButton from '@mui/material/IconButton'
import Paper from '@mui/material/Paper'
import Tooltip from '@mui/material/Tooltip'
import CloseIcon from '@mui/icons-material/Close'
import Accordion from '@mui/material/Accordion'
import AccordionSummary from '@mui/material/AccordionSummary'
import AccordionDetails from '@mui/material/AccordionDetails'
import Typography from '@mui/material/Typography'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import { useAtom } from 'jotai'
import SlateSettings from './slate/SlateSettings'
import ImportedFrom from './slate/ImportedFrom'
import {
  whichSlatePanelIsExpanded,
  registrationDetails,
  isSlateDrawerOpen,
} from '../jotai/atoms'
import { lazyInside as lazy } from '../common/guarded'

// Slate style carries the presentation composer (presentationBake, presentationCompose): it loads when the settings
// panel first opens, never with the slate.
const SlateStyle = lazy(() => import('./slate/SlateStyle'))
SlateStyle.what = 'Slate style'
const SlateOutline = lazy(() => import('./slate/SlateOutline'))
SlateOutline.what = 'Outline'

/**
 * The slate's settings, or its outline (the whole slate as a list, for everyone who may read it): a panel beside the canvas under the header (under it on a narrow screen),
 * in the same place as Ask Slatebox and never open with it (the canvas page closes one when the
 * other opens). It takes its room from the canvas, as Ask Slatebox does, so it covers none of the
 * canvas's controls. It holds no Export or Embed; those open from the slate menu. Its × and Escape
 * close it, and the keyboard goes back to the slate menu (or to the link that opened the outline).
 */
export default function SlateDrawer({
  slate,
  updateSlate,
  importedFrom = null,
}) {
  const [slateDrawerIsOpen, setSlateDrawerOpen] = useAtom(isSlateDrawerOpen)
  const [expandedPanel, setExpanded] = useAtom(whichSlatePanelIsExpanded)
  const [getRegistrationDetails, setRegistrationDetails] =
    useAtom(registrationDetails)
  
  const handleChange = (panel) => () => {
    if (panel !== 'settingsPanel' && Meteor.user().isAnonymous) {
      setRegistrationDetails({
        type: 'registration',
        registrationOpen: true,
        registrationMessage: `Save your work to choose a style for your slate.`,
      })
    } else {
      setExpanded(panel)
    }
  }

  const outline = expandedPanel === 'outline', name = outline ? 'Outline' : 'Slate settings'
  const panel = useRef(null), from = useRef(null)
  const wide = '@media (min-width:1000px)'
  const handleClose = () => {
    setSlateDrawerOpen(false)
    requestAnimationFrame(() => (from.current?.isConnected ? from.current : document.querySelector('.sb-board-title'))?.focus())
  }
  // Opened: the keyboard goes to it.
  useEffect(() => {
    if (!slateDrawerIsOpen) return
    from.current = document.activeElement?.closest('[data-open-outline]') ?? null
    requestAnimationFrame(() => panel.current?.focus())
  }, [slateDrawerIsOpen, outline])

  return (
    slateDrawerIsOpen ? <Paper
      component="aside"
      square
      elevation={3}
      ref={panel}
      tabIndex={-1}
      role="complementary"
      aria-label={name}
      onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); handleClose() } }}
      sx={{
        position: 'relative',
        zIndex: 1200,
        flexShrink: 0,
        boxSizing: 'border-box',
        overflowY: 'auto',
        outline: 'none',
        borderTop: 1,
        borderColor: 'divider',
        // Under a narrow canvas it leaves the canvas at least 130px, as Ask Slatebox does.
        maxHeight: 'min(57dvh, max(130px, calc(100dvh - 250px - var(--sb-cookie-room, 0px))))',
        [wide]: { width: 300, maxHeight: 'none', borderTop: 0 },
      }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', px: 2, pt: 1.5, pb: 1 }}>
        <Typography component="h2" variant="h6">{name}</Typography>
        <Tooltip title="Close"><IconButton aria-label={`Close ${name.toLowerCase()}`} onClick={handleClose} sx={{ mr: -1 }}><CloseIcon /></IconButton></Tooltip>
      </Box>
      {outline ? <Suspense fallback={null}><SlateOutline key={slate?.shareId} slate={slate} /></Suspense> : <>
      {/* An imported slate says where it came from; a board from Miro links back to the original. */}
      <ImportedFrom imported={importedFrom} sx={{ px: 2, pb: 1 }} />
      <Accordion
        expanded={expandedPanel === 'settingsPanel'}
        onChange={handleChange('settingsPanel')}
      >
        <AccordionSummary
          expandIcon={<ExpandMoreIcon color="secondary" />}
          aria-controls="settingsPanelbh-content"
          id="settingsPanelbh-header"
        >
          <Typography
            sx={{ fontSize: (theme) => theme.typography.pxToRem(15) }}
          >
            General
          </Typography>
        </AccordionSummary>
        <AccordionDetails sx={{ margin: (theme) => theme.spacing(1) }}>
          <SlateSettings onChange={updateSlate} />
        </AccordionDetails>
      </Accordion>
      <Accordion
        expanded={expandedPanel === 'colorPanel'}
        onChange={handleChange('colorPanel')}
      >
        <AccordionSummary
        expandIcon={<ExpandMoreIcon color="secondary" />}
        aria-controls="colorPanelbh-content"
        id="colorPanelbh-header"
        >
        <Typography
          sx={{ fontSize: (theme) => theme.typography.pxToRem(15) }}
        >
          Slate style
        </Typography>
        </AccordionSummary>
        <AccordionDetails sx={{ margin: (theme) => theme.spacing(1) }}>
        {/* The slate's style (it replaces the old themes), its background and its way back to the original. */}
        <Suspense fallback={null}><SlateStyle slate={slate} /></Suspense>
        </AccordionDetails>
      </Accordion>
      </>}
    </Paper> : null
  )
}
