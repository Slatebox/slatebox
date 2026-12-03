// The pieces the guided course player draws a step with (CoursePlayerView): the era's type and color, a hero scene
// from the illustration kit painted in the era's palette, Noun Project icons for artifact kinds, citation cards, the
// side reader and the quote. Read-only: nothing here writes to a slate.
import React from 'react'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import Button from '@mui/material/Button'
import Drawer from '@mui/material/Drawer'
import IconButton from '@mui/material/IconButton'
import CloseIcon from '@mui/icons-material/Close'
import OpenInNewIcon from '@mui/icons-material/OpenInNew'
import { ICONS, kitPiece, paintTokens } from '../../../../api/common/infographics/kit/index.mjs'
import { ARTIFACT_ICONS, ARTIFACT_WORDS, DEFAULT_TYPE, sceneTokens } from '../../../../api/common/learn/course-script.mjs'

/** The faces a script names (the app's own fonts.css), with fallbacks. */
export function faces(type = DEFAULT_TYPE) {
  return {
    display: `"${type.display || DEFAULT_TYPE.display}", Georgia, "Times New Roman", serif`,
    text: `"${type.text || DEFAULT_TYPE.text}", Georgia, serif`,
    mono: `"${type.mono || DEFAULT_TYPE.mono}", ui-monospace, SFMono-Regular, Menlo, monospace`,
    ui: '"Inter", system-ui, -apple-system, "Segoe UI", sans-serif',
  }
}

/** A kit scene in the era's palette, as an image (our own art: no text inside, no outside reference). */
export function HeroScene({ scene, alt, palette, sx }) {
  const piece = kitPiece(scene)
  if (!piece) return null
  const src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(paintTokens(piece.svg, sceneTokens(palette)))
  return <Box component="img" src={src} alt={alt || ''} data-hero-scene={scene} sx={{ display: 'block', width: '100%', height: '100%', objectFit: 'cover', ...sx }} />
}

/** A Noun Project icon from the kit, drawn in the current color. */
export function KitIcon({ name, size = 22, title }) {
  const icon = ICONS[name]
  if (!icon) return null
  return (
    <Box component="svg" viewBox="0 0 100 100" width={size} height={size} role={title ? 'img' : undefined} aria-hidden={title ? undefined : 'true'} sx={{ flex: 'none', fill: 'currentColor' }}>
      {title && <title>{title}</title>}
      <path d={icon.d} fillRule={icon.fillRule || 'nonzero'} />
    </Box>
  )
}

/** "Vaswani et al. · NeurIPS · 2017". */
export const citationLine = (artifact) => [artifact.authors || artifact.org, artifact.venue, artifact.date].filter(Boolean).join(' · ')

/** One cited artifact: its kind, title, who, where and when; Read opens the side reader. */
export function ArtifactCard({ artifact, f, onRead, compact = false }) {
  return (
    <Box component="article" data-artifact={artifact.type} sx={{
      display: 'grid', gridTemplateColumns: 'auto 1fr', columnGap: 1.5, alignItems: 'start', p: compact ? 1.5 : 2,
      borderRadius: 2, border: '1px solid', borderColor: 'color-mix(in srgb, var(--sb-ink) 22%, transparent)',
      bgcolor: 'color-mix(in srgb, var(--sb-bg) 70%, transparent)', backdropFilter: 'blur(6px)',
    }}>
      <Box sx={{ color: 'var(--sb-accent)', pt: 0.25 }}><KitIcon name={ARTIFACT_ICONS[artifact.type]} size={compact ? 20 : 26} /></Box>
      <Box sx={{ minWidth: 0 }}>
        <Typography component="p" sx={{ fontFamily: f.mono, fontSize: 11, letterSpacing: '0.14em', textTransform: 'uppercase', color: 'var(--sb-accent)' }}>{ARTIFACT_WORDS[artifact.type] || 'Source'}</Typography>
        <Typography component="h3" sx={{ fontFamily: f.display, fontWeight: 600, fontSize: compact ? 17 : 19, lineHeight: 1.25, color: 'var(--sb-ink)', mt: 0.25 }}>{artifact.title}</Typography>
        <Typography component="p" sx={{ fontFamily: f.ui, fontSize: 13, color: 'var(--sb-muted)', mt: 0.5 }}>{citationLine(artifact)}</Typography>
        <Box sx={{ display: 'flex', gap: 1, mt: 1, flexWrap: 'wrap' }}>
          {onRead && <Button size="small" variant="outlined" onClick={() => onRead(artifact)} sx={pillSx(f)} data-artifact-read="">Read</Button>}
          <Button size="small" component="a" href={artifact.url} target="_blank" rel="noopener noreferrer" endIcon={<OpenInNewIcon sx={{ fontSize: 14 }} />} sx={{ ...pillSx(f), border: 0 }}
            aria-label={`Open ${artifact.title} at its source (new tab)`}>Source</Button>
        </Box>
      </Box>
    </Box>
  )
}

export const pillSx = (f) => ({
  fontFamily: f.ui, textTransform: 'none', fontWeight: 600, borderRadius: 99, px: 1.5, color: 'var(--sb-ink)',
  borderColor: 'color-mix(in srgb, var(--sb-ink) 40%, transparent)', '&:hover': { borderColor: 'var(--sb-accent)', bgcolor: 'color-mix(in srgb, var(--sb-accent) 12%, transparent)' },
  '&:focus-visible': { outline: '3px solid var(--sb-accent)', outlineOffset: 2 },
})

/** A pull-quote: the words in quotation marks, who said them and where. */
export function PullQuote({ quote, f }) {
  return (
    <Box component="figure" data-pull-quote="" sx={{ m: 0, pl: { xs: 2, md: 3 }, borderLeft: '4px solid var(--sb-accent)' }}>
      <Typography component="blockquote" sx={{ m: 0, fontFamily: f.display, fontStyle: 'italic', fontWeight: 400, fontSize: { xs: 22, md: 30 }, lineHeight: 1.25, color: 'var(--sb-ink)' }}>
        {`“${quote.text}”`}
      </Typography>
      <Typography component="figcaption" sx={{ mt: 1, fontFamily: f.ui, fontSize: 13, color: 'var(--sb-muted)' }}>
        {quote.by}{' · '}
        <Box component="a" href={quote.source} target="_blank" rel="noopener noreferrer" sx={{ color: 'var(--sb-muted)', textDecorationColor: 'var(--sb-accent)' }}>source</Box>
      </Typography>
    </Box>
  )
}

/**
 * The side reader: an artifact's full citation, what it says, and a link to read it at its source (a new tab: a
 * third-party page is never framed). On a phone it rises from the bottom.
 */
export function SideReader({ artifact, onClose, f, phone, vars = {} }) {
  return (
    <Drawer anchor={phone ? 'bottom' : 'right'} open={Boolean(artifact)} onClose={onClose}
      PaperProps={{ 'data-side-reader': '', 'aria-label': artifact ? `Reading: ${artifact.title}` : undefined, sx: { ...vars, width: phone ? '100%' : 440, maxHeight: phone ? '78vh' : '100%', bgcolor: 'var(--sb-bg2)', color: 'var(--sb-ink)', borderTopLeftRadius: phone ? 16 : 0, borderTopRightRadius: phone ? 16 : 0, p: 3 } }}>
      {artifact && (
        <Box sx={{ display: 'grid', gap: 2 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <Box sx={{ color: 'var(--sb-accent)' }}><KitIcon name={ARTIFACT_ICONS[artifact.type]} size={28} /></Box>
            <Typography sx={{ fontFamily: f.mono, fontSize: 12, letterSpacing: '0.14em', textTransform: 'uppercase', color: 'var(--sb-accent)', flex: 1 }}>{ARTIFACT_WORDS[artifact.type]}</Typography>
            <IconButton onClick={onClose} aria-label="Close the reader" sx={{ color: 'var(--sb-ink)' }}><CloseIcon /></IconButton>
          </Box>
          <Typography component="h2" sx={{ fontFamily: f.display, fontWeight: 700, fontSize: 28, lineHeight: 1.15 }}>{artifact.title}</Typography>
          <Box component="dl" sx={{ m: 0, display: 'grid', gridTemplateColumns: 'max-content 1fr', columnGap: 2, rowGap: 0.5, fontFamily: f.ui, fontSize: 14, '& dt': { color: 'var(--sb-muted)' }, '& dd': { m: 0 } }}>
            {(artifact.authors || artifact.org) && <><dt>{artifact.authors ? 'By' : 'From'}</dt><dd>{artifact.authors || artifact.org}</dd></>}
            {artifact.venue && <><dt>Where</dt><dd>{artifact.venue}</dd></>}
            <dt>When</dt><dd>{artifact.date}</dd>
            {artifact.verifiedAt && <><dt>Checked</dt><dd>{artifact.verifiedAt}</dd></>}
          </Box>
          {artifact.summary && <Typography sx={{ fontFamily: f.text, fontSize: 17, lineHeight: 1.6, color: 'var(--sb-ink)' }}>{artifact.summary}</Typography>}
          <Button variant="contained" component="a" href={artifact.url} target="_blank" rel="noopener noreferrer" endIcon={<OpenInNewIcon />} data-reader-source=""
            sx={{ justifySelf: 'start', bgcolor: 'var(--sb-accent)', color: 'var(--sb-bg)', fontFamily: f.ui, fontWeight: 700, textTransform: 'none', borderRadius: 99, '&:hover': { bgcolor: 'var(--sb-accent2)' } }}>
            Read it at the source
          </Button>
          <Typography sx={{ fontFamily: f.ui, fontSize: 12, color: 'var(--sb-muted)' }}>Opens in a new tab. Your place in the course stays here.</Typography>
        </Box>
      )}
    </Drawer>
  )
}
