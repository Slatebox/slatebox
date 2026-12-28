/* eslint-disable new-cap */
// One variant, drawn live by the engine and read-only, like the brand kit's sample
// (BrandPreviewSlate.jsx): the variant's operations applied to an empty slate (the engine's own
// applyPlanToJSON) and loaded, then fitted to the box. Nothing here saves; picking lands the variant
// through the agent's propose path (Keep or Discard, like any agent edit).
import React, { useEffect, useMemo, useRef, useState } from 'react'
import Box from '@mui/material/Box'
import { Slatebox } from 'slateboxjs'
import '../../../api/client/stickyShape'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { followWebLink } from '../../../api/common/web-link.mjs'
import { stillPicture } from '../stillPicture.mjs'
import { previewOperations } from './picker-model.mjs'

/**
 * The slate a variant draws: its own slate JSON, else its operations applied to an empty slate, with note ids of its
 * own (tag: the preview's id), so no two drawings on the page share a gradient (picker-model.mjs previewOperations).
 */
export function previewJSON(variant, tag = 'pv') {
  if (variant?.slate?.nodes) return variant.slate
  const operations = previewOperations(variant?.operations, tag)
  const made = applyPlanToJSON({ options: { name: 'Preview' }, nodes: [] }, { message: 'Infographic preview', operations }, { idFactory: (() => { let n = 0; return () => `pv${++n}` })() })
  return made?.slate ?? made
}

export default function VariantPreview({ variant, previewId, label, ratio = 1080 / 1350 }) {
  const containerId = `ig-variant-${previewId}`
  const boxRef = useRef(null)
  const slateRef = useRef(null)
  const [ready, setReady] = useState(false)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let live = true
    ;(async () => {
      try {
        const slate = await new Slatebox.slate(
          {
            container: containerId,
            viewPort: { allowDrag: false, useInertiaScrolling: false, showGrid: false, snapToObjects: false },
            name: label || 'Infographic preview',
            mediaPlayback: false,
            showbirdsEye: false,
            showLocks: false,
            showMultiSelect: false,
            showUndoRedo: false,
            showZoom: false,
            showAddNodes: false,
            allowCollaboration: false,
            autoResizeNodesBasedOnText: false,
          },
          { onInitCollaboration: async () => null, onCanvasClicked: () => {}, onFollowLink: (link) => followWebLink(link) }
        ).init()
        if (!live) { slate.destroy?.(); return }
        slateRef.current = slate
        setReady(true)
      } catch (error) {
        console.error('Infographic preview: the slate did not start', error)
        setFailed(true)
      }
    })()
    const stop = stillPicture(boxRef.current, label || 'Infographic preview')
    return () => {
      live = false
      stop()
      try { slateRef.current?.destroy?.() } catch { /* already gone */ }
      slateRef.current = null
      const el = document.getElementById(containerId)
      if (el) el.innerHTML = ''
    }
    // Started once per box (the id is the box's own).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [containerId])

  // all of what it draws: the same look on another page (Widescreen) often has as many operations as before
  const key = useMemo(() => (variant ? JSON.stringify([variant.styleId, variant.layout, variant.operations, variant.slate?.nodes, variant.seed]) : ''), [variant])
  // one after the other, so the page chosen last is the one that stays
  const drawing = useRef(Promise.resolve())
  useEffect(() => {
    if (!ready || !slateRef.current || !variant) return undefined
    let live = true
    drawing.current = drawing.current.then(async () => {
      if (!live || !slateRef.current) return
      try {
        const json = previewJSON(variant, `pv${previewId}`)
        await slateRef.current.loadJSON(JSON.stringify(json))
        if (!live) return
        requestAnimationFrame(() => { try { slateRef.current?.controller?.scaleToFitAndCenter?.() } catch { /* gone */ } })
      } catch (error) {
        console.error('Infographic preview: the variant did not draw', error)
        if (live) setFailed(true)
      }
    })
    return () => { live = false }
    // Drawn again only when the variant itself changes (key).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, key])

  return (
    <Box ref={boxRef} sx={{ position: 'relative', width: '100%', aspectRatio: String(ratio), borderRadius: 1.5, overflow: 'hidden', bgcolor: 'grey.100', border: 1, borderColor: 'divider' }}>
      <Box id={containerId} sx={{ position: 'absolute', inset: 0, pointerEvents: 'none' }} />
      {failed && (
        <Box sx={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', color: 'text.secondary', fontSize: 14, p: 2, textAlign: 'center' }}>
          This preview could not be drawn.
        </Box>
      )}
    </Box>
  )
}
