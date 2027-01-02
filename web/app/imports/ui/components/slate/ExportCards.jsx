// What the Export dialog shows (SlateExport.jsx makes the files): two lists, side by side on a wide
// screen and one above the other on a phone.
//   Download: one row per kind of file. Each row has its name, one plain line saying what it makes (with
//     the options it will use) and one Download button; where a file comes in two kinds (SVG for the web or
//     for design tools; PowerPoint as editable notes or as the presentation's slides) it opens a menu of
//     them. Anything more for that file (a link to it, a copy for a design tool, the presentation's PDF) is in the
//     row's More menu, drawn only when it holds something. The few options (PNG size, clear background and
//     selected notes, PDF pages and paper) sit behind Options; the dialog remembers the size, pages and
//     paper (exportOptions.mjs). What the last file changed or left out stays on the card (made).
//   Send to: the agent place's list (saveTo: enterprise/client/places/SaveToList.jsx), one row per
//     connected tool; nothing where enterprise code does not run or nothing is connected.
//   3D and fabrication: the slate's notes as solids (solids: solid/SolidExport.jsx), across the full width; nothing where
//     3D is not turned on.
// Every button waits while a file is being made (busy), and a status line says how far it is, and what it waits for (photos: what
// slatePictures's and lettersIn's onWait hear), with Cancel.
// Props only, no Meteor: a test renders it.
import React, { useEffect, useId, useRef, useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Checkbox from '@mui/material/Checkbox'
import FormControlLabel from '@mui/material/FormControlLabel'
import IconButton from '@mui/material/IconButton'
import Menu from '@mui/material/Menu'
import MenuItem from '@mui/material/MenuItem'
import ListItemText from '@mui/material/ListItemText'
import ToggleButton from '@mui/material/ToggleButton'
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup'
import Typography from '@mui/material/Typography'
import ArrowDropDownIcon from '@mui/icons-material/ArrowDropDown'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import MoreHorizIcon from '@mui/icons-material/MoreHoriz'
import { SAVE_VIDEO } from '../presentations/saveAsVideo.mjs'
import ExportCard from './ExportCard.jsx'
import { fontsAwaitedWords } from '../../common/slateLetters.mjs'

/** The PDF row's More menu: the presentation's PDF, said in plain words. */
export const DECK_PDF_ITEM = Object.freeze({ primary: 'Presentation PDF', secondary: 'One page per slide of this slate\'s presentation' })
/** What the PowerPoint row adds when the slate has no presentation (its Download makes the editable notes). */
export const NO_DECK = 'Press Present to make slides too.'
/** The PowerPoint row's two files. */
export const PPTX_ITEMS = Object.freeze({
  notes: Object.freeze({ primary: 'Editable notes', secondary: 'One slide. Every note is a shape you can change' }),
  slides: Object.freeze({ primary: 'Presentation slides', secondary: 'A picture of each step, with your speaker notes' }),
})
/** The SVG row's two files. */
export const SVG_ITEMS = Object.freeze({
  web: Object.freeze({ primary: 'For the web', secondary: 'Fonts are in the file, photos are links' }),
  design: Object.freeze({ primary: 'For design tools', secondary: 'Photos are in the file. The one to open in other tools' }),
})
/** The design SVG on the clipboard, in the SVG row's More menu. */
export const COPY_DESIGN_ITEM = Object.freeze({ primary: 'Copy for design tools', secondary: 'Copies the slate as an SVG you can paste' })
/** The slate's link for anyone (LinkDialog), in the PNG and SVG rows' More menus. It shows the whole slate, whatever the row's options say. */
export const COPY_LINK_ITEM = Object.freeze({ primary: 'Copy link', secondary: 'Anyone with the link can open the slate, until you turn it off' })
// A Download button's own attribute, by the word a link asks for it with (?download=).
const DOWNLOADS = Object.freeze({ png: 'data-export-png', svg: 'data-export-svg', pdf: 'data-export-pdf', pptx: 'data-export-pptx' })
/** The diagram row's menu: a file each tool opens, or Mermaid text. */
export const DIAGRAM_ITEMS = Object.freeze([
  Object.freeze({ key: 'drawio', primary: 'draw.io file' }),
  Object.freeze({ key: 'excalidraw', primary: 'Excalidraw file' }),
  Object.freeze({ key: 'mermaid', primary: 'Mermaid text' }),
])

const slideCount = (n) => (n === 1 ? '1 slide' : `${n} slides`)
/** The papers a PDF can be made on, each with its name (their sizes: api/common/export-layout.mjs). */
export const PAPER_OPTIONS = Object.freeze([['letter', 'Letter'], ['a4', 'A4'], ['a3', 'A3'], ['a2', 'A2'], ['a1', 'A1'], ['18x24', '18 x 24 in'], ['24x36', '24 x 36 in']])
const PAPER_WORDS = Object.fromEntries(PAPER_OPTIONS)

/** The plain line each row says, with the options it will use. */
export function rowAbout({ pngScale = 2, clear = false, selected = 0, layout = 'fit', paper = 'letter', slides = null } = {}) {
  const paperWord = PAPER_WORDS[paper] || paper
  let pptx = 'Every note a shape you can edit.'
  if (slides > 0) pptx = `Notes you can edit, or ${slideCount(slides)} with your speaker notes.`
  else if (slides === 0) pptx = `${pptx} ${NO_DECK}`
  const pictured = selected > 0 ? (selected === 1 ? 'the selected note' : `the ${selected} selected notes`) : 'the whole slate'
  return {
    png: `A picture of ${pictured}, at ${pngScale}x${clear ? ', on a clear background' : ''}.`,
    // the PNG options (selected notes, a clear background) are the PNG's: said while one is on, since a link can share it
    svg: `${selected > 0 || clear ? 'The whole slate. ' : ''}Sharp at any size, for the web or to edit in a design tool.`,
    pdf: layout === 'tiled' ? `Tiled at true size, on ${paperWord} pages.` : `The whole slate on one ${paperWord} page.`,
    pptx,
    video: slides === 0 ? NO_DECK : 'An MP4 to post: wide, tall or square. You can turn its closing picture off.',
    diagram: 'For draw.io, Excalidraw or Mermaid.',
  }
}

// A labelled choice: its label is visible and names the group for a screen reader.
// wrap: more choices than fit on one line, as a grid of equal buttons.
const WRAPPED = { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(92px, 1fr))', gap: 0.5, '& .MuiToggleButtonGroup-grouped': { m: 0, border: 1, borderColor: 'divider', borderRadius: 1 } }
function Choice({ label, value, onChange, options, disabled = false, wrap = false }) {
  const id = useId()
  return (
    <Box>
      <Typography id={id} variant="caption" component="div" color="text.secondary" sx={{ mb: 0.5 }}>{label}</Typography>
      <ToggleButtonGroup size="small" exclusive fullWidth value={value} aria-labelledby={id} disabled={disabled} sx={wrap ? WRAPPED : undefined}
        onChange={(_, next) => next !== null && onChange(next)}>
        {options.map(([key, text]) => <ToggleButton key={key} value={key}>{text}</ToggleButton>)}
      </ToggleButtonGroup>
    </Box>
  )
}

// A button that opens a menu: its items are { key, primary, secondary?, run, attrs? }. A second line longer than a phone is
// wide goes on below (a menu's own words never do).
function MenuButton({ items, busy, label, menuLabel, attrs = {}, children, icon = false, main = false }) {
  const [open, setOpen] = useState(false)
  const anchor = useRef(null)
  const menuId = useId()
  const common = {
    ref: anchor, disabled: busy, 'aria-haspopup': 'menu', 'aria-expanded': open ? 'true' : 'false',
    'aria-controls': open ? menuId : undefined, onClick: () => setOpen(true), ...attrs,
  }
  return (
    <>
      {icon
        ? <IconButton size="small" aria-label={label} {...common}>{children}</IconButton>
        : <Button variant={main ? 'contained' : 'outlined'} color="secondary" size="small" disableElevation aria-label={label} endIcon={<ArrowDropDownIcon />} {...common}>{children}</Button>}
      <Menu id={menuId} anchorEl={anchor.current} open={open} onClose={() => setOpen(false)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }} transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        slotProps={{ list: { 'aria-label': menuLabel } }}>
        {items.map((item) => (
          <MenuItem key={item.key} disabled={busy} {...item.attrs} onClick={() => { setOpen(false); item.run() }}>
            <ListItemText primary={item.primary} secondary={item.secondary} slotProps={{ secondary: { sx: { whiteSpace: 'normal' } } }} />
          </MenuItem>
        ))}
      </Menu>
    </>
  )
}

// An option that is on or off.
function Check({ label, checked, onChange, disabled, ...attrs }) {
  return <FormControlLabel label={label} disabled={disabled} sx={{ mr: 0, '& .MuiFormControlLabel-label': { fontSize: '0.875rem' } }}
    control={<Checkbox size="small" color="secondary" checked={checked} onChange={(_, next) => onChange(next)} sx={{ py: 0.25 }} slotProps={{ input: attrs }} />} />
}

// One file: its name, its plain line, its action, and its More menu when that holds anything.
function Row({ id, name, about, more = [], busy, children }) {
  return (
    <Box component="li" data-export-row={id}
      sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', columnGap: 1, rowGap: 0.75, py: 1.25, borderTop: 1, borderColor: 'divider', '&:first-of-type': { borderTop: 0, pt: 0.5 } }}>
      <Box sx={{ flex: '1 1 150px', minWidth: 0 }}>
        <Typography component="h4" variant="subtitle2" sx={{ fontWeight: 700, lineHeight: 1.3 }}>{name}</Typography>
        <Typography variant="body2" color="text.secondary" data-export-about={id}>{about}</Typography>
      </Box>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, ml: 'auto' }}>
        {children}
        {more.length > 0
          ? <MenuButton icon busy={busy} items={more} label={`More ${name} downloads`} menuLabel={`More ${name} downloads`} attrs={{ 'data-export-more': id }}><MoreHorizIcon fontSize="small" /></MenuButton>
          // the same button unseen, so every row's action ends on one line at any button size (larger for touch)
          : <IconButton component="span" size="small" disabled aria-hidden="true" sx={{ visibility: 'hidden' }}><MoreHorizIcon fontSize="small" /></IconButton>}
      </Box>
    </Box>
  )
}

export default function ExportCards({
  busy = false, cloudLinks = false, slides = null, progress = '', photos = null, onCancel,
  pngScale = 2, onPngScale, layout = 'fit', onLayout, paper = 'letter', onPaper,
  clear = false, onClear, selection = 0, onlySelected = false, onOnlySelected,
  onPng, onPngLink, onSvg, onDesignSvg, onCopyDesign, onSvgLink, onPdf, onDeckPdf, onEditablePptx, onPptx, onVideo, onDiagram, onMermaid,
  made = null, saveTo = null, solids = null, optionsOpen = false, chosen = null,
}) {
  const [options, setOptions] = useState(optionsOpen)
  const optionsId = useId()
  const hasDeck = slides > 0
  const about = rowAbout({ pngScale, clear, selected: onlySelected ? selection : 0, layout, paper, slides })
  const link = (kind, run) => (cloudLinks ? [{ key: 'link', ...COPY_LINK_ITEM, run, attrs: { 'data-export-cloud-link': kind } }] : [])
  // chosen: the file a link asked for (?download=): its Download stands out in place of the PNG's, and has the focus
  const first = DOWNLOADS[chosen] || DOWNLOADS.png
  const panel = useRef(null)
  useEffect(() => {
    if (chosen) panel.current?.querySelector(`[data-export-row="${chosen}"] button`)?.focus()
  }, [chosen, busy, hasDeck])
  const download = (name, attrs, onClick, main = first in attrs) => (
    <Button variant={main ? 'contained' : 'outlined'} color="secondary" size="small" disableElevation disabled={busy}
      aria-label={`Download ${name}`} onClick={onClick} {...attrs} sx={{ minWidth: 112 }}>
      Download
    </Button>
  )
  const diagrams = DIAGRAM_ITEMS.map((item) => ({
    ...item,
    attrs: { [`data-export-${item.key}`]: '' },
    run: item.key === 'mermaid' ? onMermaid : () => onDiagram(item.key),
  }))

  return (
    <Box ref={panel} aria-busy={busy} data-export-panel="" data-export-chosen={chosen || undefined}>
      <Box data-export-cards="" sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(auto-fit, minmax(320px, 1fr))' }, gap: 2 }}>
        <ExportCard title="Download" description="Free, with nothing added." data-export-card="download">
          <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0 }}>
            <Row id="png" name="PNG" about={about.png} busy={busy} more={link('png', onPngLink)}>
              {download('PNG', { 'data-export-png': '' }, onPng)}
            </Row>
            <Row id="svg" name="SVG" about={about.svg} busy={busy} more={[{ key: 'copy', ...COPY_DESIGN_ITEM, run: onCopyDesign, attrs: { 'data-export-copy-design': '' } }, ...link('svg', onSvgLink)]}>
              <MenuButton busy={busy} main={first === DOWNLOADS.svg} label="Download SVG" menuLabel="SVG" attrs={{ 'data-export-svg': '', sx: { minWidth: 112 } }} items={[
                { key: 'web', ...SVG_ITEMS.web, run: onSvg, attrs: { 'data-export-svg-web': '' } },
                { key: 'design', ...SVG_ITEMS.design, run: onDesignSvg, attrs: { 'data-export-svg-design': '' } },
              ]}>Download</MenuButton>
            </Row>
            <Row id="pdf" name="PDF" about={about.pdf} busy={busy}
              more={hasDeck ? [{ key: 'deck', ...DECK_PDF_ITEM, run: onDeckPdf, attrs: { 'data-export-deck-pdf': '' } }] : []}>
              {download('PDF', { 'data-export-pdf': '' }, onPdf)}
            </Row>
            <Row id="pptx" name="PowerPoint" about={about.pptx} busy={busy}>
              {/* A menu once there are two files to pick from: until the slate has a presentation there is one. */}
              {hasDeck
                ? <MenuButton busy={busy} main={first === DOWNLOADS.pptx} label="Download PowerPoint" menuLabel="PowerPoint" attrs={{ 'data-export-pptx': '', sx: { minWidth: 112 } }} items={[
                  { key: 'notes', ...PPTX_ITEMS.notes, run: onEditablePptx, attrs: { 'data-export-editable-pptx': '' } },
                  { key: 'slides', ...PPTX_ITEMS.slides, run: onPptx, attrs: { 'data-export-deck-pptx': '' } },
                ]}>Download</MenuButton>
                : download('PowerPoint', { 'data-export-pptx': '' }, onEditablePptx)}
            </Row>
            <Row id="video" name={SAVE_VIDEO} about={about.video} busy={busy}>
              <Button variant="outlined" color="secondary" size="small" disableElevation disabled={busy || !hasDeck} data-export-video="" onClick={onVideo} sx={{ minWidth: 112 }}>Make video</Button>
            </Row>
            <Row id="diagram" name="Diagram tools" about={about.diagram} busy={busy}>
              <MenuButton busy={busy} items={diagrams} label="Download for a diagram tool" menuLabel="Diagram tools" attrs={{ 'data-export-diagram': '', sx: { minWidth: 112 } }}>Download</MenuButton>
            </Row>
          </Box>
          {made && (
            <Box data-export-made="" sx={{ bgcolor: 'action.hover', borderRadius: 1, p: 1.25, overflowWrap: 'break-word' }}>
              <Typography variant="body2" sx={{ fontWeight: 700 }}>{made.title}</Typography>
              {made.notes?.length > 0 && (
                <Box component="ul" sx={{ m: 0, mt: 0.5, pl: 2.25 }}>
                  {made.notes.map((note) => <Typography key={note} component="li" variant="body2" color="text.secondary">{note}</Typography>)}
                </Box>
              )}
            </Box>
          )}
          <Box>
            <Button size="small" color="secondary" disabled={busy} aria-expanded={options ? 'true' : 'false'} aria-controls={optionsId}
              data-export-options-toggle="" onClick={() => setOptions(!options)}
              startIcon={<ExpandMoreIcon sx={{ transition: 'transform 150ms', transform: options ? 'rotate(180deg)' : 'none' }} />}>
              Options
            </Button>
            {options && (
              <Box id={optionsId} role="group" aria-label="Export options" data-export-options="" sx={{ display: 'grid', gap: 1.25, mt: 1 }}>
                <Choice label="PNG size" disabled={busy} value={pngScale} onChange={onPngScale} options={[[1, '1x'], [2, '2x'], [4, '4x']]} />
                <Box sx={{ display: 'flex', flexWrap: 'wrap', columnGap: 2 }}>
                  <Check label="Clear background" checked={clear} onChange={onClear} disabled={busy} data-export-clear="" />
                  {/* only with notes selected on the slate: never a box that does nothing */}
                  {selection > 0 && <Check label={selection === 1 ? 'Selected note only' : `Selected notes only (${selection})`} checked={onlySelected} onChange={onOnlySelected} disabled={busy} data-export-selected="" />}
                </Box>
                <Choice label="PDF pages" disabled={busy} value={layout} onChange={onLayout} options={[['fit', 'One page'], ['tiled', 'Tiled, true size']]} />
                <Choice label="Paper" disabled={busy} value={paper} onChange={onPaper} options={PAPER_OPTIONS} wrap />
              </Box>
            )}
          </Box>
        </ExportCard>

        {saveTo}
      </Box>
      {solids && <Box sx={{ mt: 2 }}>{solids}</Box>}
      <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 1, minHeight: progress ? 32 : 0, mt: progress ? 2 : 0 }}>
        <Typography variant="body2" role="status" aria-live="polite" data-export-progress="">{!photos ? progress : photos.fonts ? `${progress} ${fontsAwaitedWords(photos.fonts)}` : `${progress} Still fetching photos: ${photos.got} of ${photos.of}.`}</Typography>
        {photos && <Button size="small" onClick={onCancel} data-export-cancel="">Cancel</Button>}
      </Box>
    </Box>
  )
}
