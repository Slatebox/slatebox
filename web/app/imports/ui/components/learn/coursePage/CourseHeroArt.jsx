import React, { useEffect, useState } from 'react'
import Box from '@mui/material/Box'
import { artTokens } from './courseTheme.mjs'

/**
 * The hero's illustration: one of the illustration kit's wide scenes (infographics/kit, our own art, no text inside)
 * painted in an era's palette. Loaded after the page (the kit is not in the page's first chunk) and decorative: the
 * words around it carry the meaning, so it has no alt text and screen readers skip it.
 */
export default function CourseHeroArt({ words, sceneId = null, palette, sx }) {
  const [src, setSrc] = useState(null)
  useEffect(() => {
    let gone = false
    import('../../../../api/common/infographics/kit/index.mjs').then((kit) => {
      const id = (sceneId && kit.sceneById(sceneId) ? sceneId : null) || kit.findScenes(words, 1)[0] || 'road-ahead'
      const svg = kit.paintTokens(kit.sceneById(id).svg, artTokens(palette))
      if (!gone) setSrc(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`)
    }, () => {})
    return () => { gone = true }
  }, [words, sceneId, palette])
  if (!src) return null
  return <Box component="img" src={src} alt="" aria-hidden="true" data-course-hero-art="" sx={{ display: 'block', pointerEvents: 'none', userSelect: 'none', ...sx }} />
}
