// What the Export dialog shows (SlateExport.jsx makes the files): one bordered card per kind of
// file, in three columns on a wide screen, two on a tablet and one on a phone. Each card has its name, one plain line
// saying what it makes, its own choices and one main download. Every button waits while a file is
// being made (busy), and a status line says how far it is. Props only, no Meteor: a test renders it.
import React, { useRef, useState } from 'react'
import PropTypes from 'prop-types'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import ButtonGroup from '@mui/material/ButtonGroup'
import Menu from '@mui/material/Menu'
import MenuItem from '@mui/material/MenuItem'
import ListItemText from '@mui/material/ListItemText'
import ToggleButton from '@mui/material/ToggleButton'
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup'
import Typography from '@mui/material/Typography'
import ArrowDropDownIcon from '@mui/icons-material/ArrowDropDown'
import LinkIcon from '@mui/icons-material/Link'
import ExportCard from './ExportCard.jsx'

/** The PDF button's menu: the presentation's PDF, said in plain words. */
export const DECK_PDF_ITEM = Object.freeze({ primary: 'Presentation PDF', secondary: 'One page per slide of this slate\'s presentation' })
/** What the PowerPoint card says when the slate has no presentation. */
export const NO_DECK = 'This slate has no presentation yet. Press Present to make one.'

// A labelled choice: its label is visible and names the group for a screen reader.
function Choice({ label, value, onChange, options, disabled = false }) {
  const id = React.useId()
  return (
    <Box>
      <Typography id={id} variant="caption" component="div" color="text.secondary" sx={{ mb: 0.5 }}>{label}</Typography>
      <ToggleButtonGroup size="small" exclusive fullWidth value={value} aria-labelledby={id} disabled={disabled}
        onChange={(_, next) => next !== null && onChange(next)}>
        {options.map(([key, text]) => <ToggleButton key={key} value={key}>{text}</ToggleButton>)}
      </ToggleButtonGroup>
    </Box>
  )
}
Choice.propTypes = {
  label: PropTypes.string.isRequired,
  value: PropTypes.oneOfType([PropTypes.string, PropTypes.number]).isRequired,
  onChange: PropTypes.func.isRequired,
  options: PropTypes.array.isRequired,
  disabled: PropTypes.bool,
}

const slideCount = (n) => (n === 1 ? '1 slide' : `${n} slides`)

export default function ExportCards({
  busy = false, cloudLinks = false, slides = null, progress = '',
  pngScale, onPngScale, layout, onLayout, paper, onPaper,
  onPng, onPngLink, onSvg, onSvgLink, onPdf, onDeckPdf, onPptx, onDiagram, onMermaid,
  saveTo = null,
}) {
  const [pdfMenu, setPdfMenu] = useState(false)
  const pdfGroup = useRef(null)
  const hasDeck = slides > 0
  const main = { variant: 'contained', color: 'secondary', fullWidth: true, disableElevation: true }
  const hostedLink = (kind, onClick) => cloudLinks && (
    <Button size="small" color="secondary" startIcon={<LinkIcon />} disabled={busy} onClick={onClick}
      aria-label={`Copy hosted link to the ${kind}`} data-export-cloud-link={kind.toLowerCase()} sx={{ alignSelf: 'flex-start' }}>
      Copy hosted link
    </Button>
  )

  return (
    <Box aria-busy={busy} data-export-panel="">
      <Box data-export-cards="" sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr', md: 'repeat(3, minmax(0, 1fr))' }, gap: 2, alignItems: 'stretch' }}>
        <ExportCard title="PNG" description="A picture of the whole slate." data-export-card="png">
          <Choice label="Size" disabled={busy} value={pngScale} onChange={onPngScale} options={[[1, '1x'], [2, '2x'], [4, '4x']]} />
          <Box sx={{ mt: 'auto' }} />
          <Button {...main} disabled={busy} data-export-png="" onClick={onPng}>Download PNG</Button>
          {hostedLink('PNG', onPngLink)}
        </ExportCard>

        <ExportCard title="SVG" description="Sharp at any size, for web pages and design tools." data-export-card="svg">
          <Box sx={{ mt: 'auto' }} />
          <Button {...main} disabled={busy} data-export-svg="" onClick={onSvg}>Download SVG</Button>
          {hostedLink('SVG', onSvgLink)}
        </ExportCard>

        <ExportCard title="PDF" description="The whole slate, to print or send." data-export-card="pdf">
          <Choice label="Pages" disabled={busy} value={layout} onChange={onLayout} options={[['fit', 'One page'], ['tiled', 'Tiled, true size']]} />
          <Choice label="Paper" disabled={busy} value={paper} onChange={onPaper} options={[['letter', 'Letter'], ['a4', 'A4']]} />
          <ButtonGroup {...main} ref={pdfGroup} aria-label="PDF downloads">
            <Button disabled={busy} data-export-pdf="" onClick={onPdf} sx={{ flex: 1 }}>Download PDF</Button>
            {hasDeck && (
              <Button size="small" disabled={busy} aria-label="More PDF downloads" aria-haspopup="menu" aria-expanded={pdfMenu ? 'true' : 'false'}
                aria-controls={pdfMenu ? 'sb-export-pdf-menu' : undefined} data-export-pdf-more="" onClick={() => setPdfMenu(true)}
                sx={{ flex: '0 0 auto', width: 44, minWidth: 44, px: 0 }}>
                <ArrowDropDownIcon />
              </Button>
            )}
          </ButtonGroup>
          {hasDeck && (
            <Menu id="sb-export-pdf-menu" anchorEl={pdfGroup.current} open={pdfMenu} onClose={() => setPdfMenu(false)}
              anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }} transformOrigin={{ vertical: 'top', horizontal: 'right' }}>
              <MenuItem disabled={busy} data-export-deck-pdf="" onClick={() => { setPdfMenu(false); onDeckPdf() }}>
                <ListItemText primary={DECK_PDF_ITEM.primary} secondary={DECK_PDF_ITEM.secondary} />
              </MenuItem>
            </Menu>
          )}
        </ExportCard>

        <ExportCard title="PowerPoint" data-export-card="pptx"
          description={hasDeck
            ? `${slideCount(slides)}, each the frame the presentation comes to rest on, with your speaker notes.`
            : 'One slide per step of this slate\'s presentation, with your speaker notes.'}>
          <Box sx={{ mt: 'auto' }} />
          {hasDeck && <Button {...main} disabled={busy} data-export-deck-pptx="" onClick={onPptx}>Download PowerPoint</Button>}
          {slides === 0 && <Typography variant="body2" data-export-no-deck="">{NO_DECK}</Typography>}
          {slides == null && <Typography variant="body2" color="text.secondary" data-export-deck-looking="">Looking for this slate&apos;s presentation…</Typography>}
        </ExportCard>

        <ExportCard title="Open in another tool" description="Files other diagram tools open, made from the slate as it is." data-export-card="tools">
          <Box sx={{ mt: 'auto' }} />
          <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 1, '& .MuiButton-root': { px: 1, minWidth: 0 } }}>
            <Button variant="outlined" color="secondary" disabled={busy} data-export-drawio="" onClick={() => onDiagram('drawio')}>draw.io</Button>
            <Button variant="outlined" color="secondary" disabled={busy} data-export-excalidraw="" onClick={() => onDiagram('excalidraw')}>Excalidraw</Button>
            <Button variant="outlined" color="secondary" disabled={busy} data-export-mermaid="" onClick={onMermaid}>Mermaid</Button>
          </Box>
        </ExportCard>

        {saveTo}
      </Box>
      <Typography variant="body2" role="status" aria-live="polite" data-export-progress="" sx={{ mt: progress ? 2 : 0 }}>{progress}</Typography>
    </Box>
  )
}

ExportCards.propTypes = {
  busy: PropTypes.bool,
  cloudLinks: PropTypes.bool,
  // The slate's presentation: null while it is looked up, else how many slides it has (0: none).
  slides: PropTypes.number,
  progress: PropTypes.string,
  pngScale: PropTypes.number.isRequired,
  onPngScale: PropTypes.func.isRequired,
  layout: PropTypes.string.isRequired,
  onLayout: PropTypes.func.isRequired,
  paper: PropTypes.string.isRequired,
  onPaper: PropTypes.func.isRequired,
  onPng: PropTypes.func.isRequired,
  onPngLink: PropTypes.func,
  onSvg: PropTypes.func.isRequired,
  onSvgLink: PropTypes.func,
  onPdf: PropTypes.func.isRequired,
  onDeckPdf: PropTypes.func.isRequired,
  onPptx: PropTypes.func.isRequired,
  onDiagram: PropTypes.func.isRequired,
  onMermaid: PropTypes.func.isRequired,
  saveTo: PropTypes.node,
}
