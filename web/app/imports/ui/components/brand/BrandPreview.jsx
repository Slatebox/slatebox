// The live preview: a sample slate drawn by the engine (BrandPreviewSlate), the frame a published
// presentation plays in (BasePresent.jsx: the square logo in the corner, the bar in the bar colors),
// and the share image a public slate's link shows (a picture of the slate: server/common/share-image.mjs).
// Each updates as the kit is edited, before it is saved.
import React, { useCallback, useEffect, useRef, useState } from 'react'
import Box from '@mui/material/Box'
import IconButton from '@mui/material/IconButton'
import Typography from '@mui/material/Typography'
import PlayArrowIcon from '@mui/icons-material/PlayArrow'
import NavigateBeforeIcon from '@mui/icons-material/NavigateBefore'
import NavigateNextIcon from '@mui/icons-material/NavigateNext'
import BrandPreviewSlate, { CHROME } from '../BrandPreviewSlate'
import { fitSize } from './fitTitle.mjs'
import { fontsReady, measurer } from './measure'
import { plainBackground, plainColor, plainFont } from '../../../api/common/svg-values.mjs'

function Caption({ title, children = null }) {
  return (
    <Box sx={{ mb: 0.75 }}>
      <Typography variant="body2" component="h3" sx={{ fontWeight: 700 }}>{title}</Typography>
      {children && <Typography variant="caption" color="text.secondary" component="div">{children}</Typography>}
    </Box>
  )
}

/** A title in a fixed box, at the largest size that fits with every word whole (fitTitle.mjs). */
function FittedTitle({ text, font, maxSize }) {
  const box = useRef(null)
  const [room, setRoom] = useState(null)
  const [fit, setFit] = useState(null)
  useEffect(() => {
    const el = box.current
    if (!el || typeof ResizeObserver === 'undefined') return undefined
    const watch = new ResizeObserver(([entry]) => setRoom({ width: Math.floor(entry.contentRect.width), height: Math.floor(entry.contentRect.height) }))
    watch.observe(el)
    return () => watch.disconnect()
  }, [])
  useEffect(() => {
    let live = true
    if (!room?.width || !room?.height) return undefined
    fontsReady([font]).then(() => {
      if (!live) return
      setFit(fitSize({ text, width: room.width - 8, height: room.height - 4, maxSize, measureAt: (s, size) => measurer({ fontSize: size, fontFamily: font })(s) }))
    })
    return () => { live = false }
  }, [text, font, maxSize, room?.width, room?.height])
  return (
    <Box ref={box} sx={{ position: 'absolute', inset: '10px 12px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      {fit && (
        <Box component="span" data-fitted-title={fit.size} sx={{ fontFamily: `"${plainFont(font)}"`, fontSize: fit.size, lineHeight: 1.3, textAlign: 'center', whiteSpace: 'pre' }}>
          {fit.lines.join('\n')}
        </Box>
      )}
    </Box>
  )
}

/** mark: without a square logo, Slatebox's own stands in its place. */
export function PresentationFrame({ style, logoUrl = null, mark = true }) {
  const heading = style.headings[0]
  return (
    <Box data-brand-preview-presentation="" sx={{ position: 'relative', aspectRatio: '16 / 9', borderRadius: '10px', overflow: 'hidden', border: '1px solid', borderColor: 'divider',
      background: plainBackground(style.backgroundColors.length > 1 ? `radial-gradient(circle, ${style.backgroundColors.join(', ')})` : style.background) }}>
      {(logoUrl || mark) && (
        <Box sx={{ position: 'absolute', top: 8, left: 8, width: 38, borderRadius: '4px', bgcolor: '#ffffff', opacity: 0.92, p: 0.25, display: 'flex' }}>
          <Box component="img" src={logoUrl || '/images/sb_yellow_boxes.svg'} alt={logoUrl ? 'Your square logo' : 'The Slatebox mark (no square logo yet)'} sx={{ width: '100%' }} />
        </Box>
      )}
      <Box sx={{ position: 'absolute', inset: '18% 16% 30%', display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: '10px', bgcolor: plainColor(heading.backgroundColor), color: plainColor(heading.foregroundColor), px: 1 }}>
        <FittedTitle text="Quarterly roadmap" font={style.headingFont} maxSize={Math.min(style.headingSize * 1.6, 40)} />
      </Box>
      <Box sx={{ position: 'absolute', left: '15%', right: '15%', bottom: 0, display: 'flex', alignItems: 'center', gap: 0.5, px: 1, py: 0.5,
        bgcolor: plainColor(style.barColor), color: plainColor(style.controlsColor), borderTopLeftRadius: 10, borderTopRightRadius: 10 }}>
        <Typography variant="caption" noWrap sx={{ flex: 1, color: 'inherit', minWidth: 0 }}>Quarterly roadmap</Typography>
        <Box sx={{ width: 24, height: 24, borderRadius: '50%', bgcolor: plainColor(style.controlsColor), color: plainColor(style.barColor), display: 'flex', alignItems: 'center', justifyContent: 'center' }}><PlayArrowIcon sx={{ fontSize: 16 }} /></Box>
        <IconButton size="small" tabIndex={-1} aria-hidden sx={{ color: 'inherit', p: 0.25 }}><NavigateBeforeIcon fontSize="small" /></IconButton>
        <IconButton size="small" tabIndex={-1} aria-hidden sx={{ color: 'inherit', p: 0.25 }}><NavigateNextIcon fontSize="small" /></IconButton>
        <Typography variant="caption" sx={{ color: 'inherit', fontWeight: 700 }}>1/6</Typography>
      </Box>
    </Box>
  )
}

function ShareCard({ style, picture = null }) {
  return (
    <Box data-brand-preview-share="" sx={{ borderRadius: '10px', overflow: 'hidden', border: '1px solid', borderColor: 'divider', bgcolor: 'background.paper' }}>
      <Box sx={{ aspectRatio: '1.91 / 1', bgcolor: plainColor(style.background), position: 'relative', '& svg': { width: '100%', height: '100%', display: 'block' } }}
        aria-hidden
        // eslint-disable-next-line react/no-danger
        dangerouslySetInnerHTML={picture ? { __html: picture } : undefined} />
      <Box sx={{ px: 1.25, py: 1, borderTop: '1px solid', borderColor: 'divider' }}>
        <Typography variant="caption" color="text.secondary" component="div">app.slatebox.com</Typography>
        <Typography variant="body2" sx={{ fontWeight: 700 }}>Quarterly roadmap</Typography>
        <Typography variant="caption" color="text.secondary" component="div">A public slate on Slatebox</Typography>
      </Box>
    </Box>
  )
}

export default function BrandPreview({ style, logoUrl = null, compact = false }) {
  const [picture, setPicture] = useState(null)
  const last = useRef(null)
  const drawn = useCallback((box) => {
    // The share image is a picture of the slate: the same drawing, copied once it is framed.
    setTimeout(() => {
      const svg = box?.querySelector('svg')
      if (!svg) return
      const copy = svg.cloneNode(true)
      // The copy keeps the preview's frame (the engine's viewBox) and fits all of it into the card.
      copy.setAttribute('preserveAspectRatio', 'xMidYMid meet')
      copy.removeAttribute('width')
      copy.removeAttribute('height')
      copy.removeAttribute('style')
      copy.removeAttribute('id')
      copy.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'))
      copy.querySelectorAll(CHROME.join(',')).forEach((el) => el.remove())
      const html = copy.outerHTML
      if (html !== last.current) { last.current = html; setPicture(html) }
    }, 400)
  }, [])
  return (
    <Box sx={{ display: 'grid', gap: 2 }}>
      <Box>
        <Caption title="A new slate">New notes as Slatebox makes them, in your fonts and sizes. A long word shrinks to fit its note; it is never split.</Caption>
        <BrandPreviewSlate previewId="brand-kit" style={style} columns={compact ? 1 : 2} onDrawn={drawn} />
      </Box>
      <Box>
        <Caption title="A published presentation">The frame around your slides: your square logo in the corner and your bar colors. The slides themselves are your slate.</Caption>
        <PresentationFrame style={style} logoUrl={logoUrl} />
      </Box>
      <Box>
        <Caption title="Share image">A public slate&apos;s link shows a picture of the slate, so it carries your style. Your logo is not added.</Caption>
        <ShareCard style={style} picture={picture} />
      </Box>
    </Box>
  )
}
