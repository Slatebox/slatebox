import React, { useEffect, useId, useState } from 'react'
import Box from '@mui/material/Box'
import { artTokens } from './courseTheme.mjs'
import { inlineHeroArt } from './heroArt.mjs'

/**
 * The hero's illustration: one of the illustration kit's wide scenes (infographics/kit, our own art, no text inside)
 * painted in an era's palette. Loaded after the page (the kit is not in the page's first chunk) and decorative: the
 * words around it carry the meaning, so screen readers skip it. Drawn inline (heroArt.mjs), never as an image: an
 * image painted this late was the page's largest paint on a phone.
 */
export default function CourseHeroArt({ words, sceneId = null, palette, sx }) {
  const [markup, setMarkup] = useState(null)
  const prefix = useId()
  useEffect(() => {
    let gone = false
    import('../../../../api/common/infographics/kit/index.mjs').then((kit) => {
      const id = (sceneId && kit.sceneById(sceneId) ? sceneId : null) || kit.findScenes(words, 1)[0] || 'road-ahead'
      const svg = kit.paintTokens(kit.sceneById(id).svg, artTokens(palette))
      if (!gone) setMarkup(inlineHeroArt(svg, prefix))
    }, () => {})
    return () => { gone = true }
  }, [words, sceneId, palette, prefix])
  if (!markup) return null
  return (
    <Box
      aria-hidden="true"
      data-course-hero-art=""
      dangerouslySetInnerHTML={{ __html: markup }}
      sx={{ display: 'block', overflow: 'hidden', pointerEvents: 'none', userSelect: 'none', ...sx, '& > svg': { display: 'block', width: '100%', height: '100%' } }}
    />
  )
}
