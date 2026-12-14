import React from 'react'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import libraryApi from '../../../api/client/library'
import LibraryStill from './gallery/LibraryStill'

// A still of a library item (My library, the review queue, the publish dialog), drawn as the gallery draws its cards
// (LibraryStill: the engine's renderStill through boardRender, a few notes a task, never a long task): a component's
// board, or a slate's notes and boards. Given the content, it draws it; given only an item id, it reads the item
// (library.get, this version when one is named) once the tile comes into view. Until 2026-12-13 it drew a whole
// interactive canvas (SnapSlate) in one go.
export default function LibraryPreview({ itemId = null, version = null, content = null, title = '', height = 120 }) {
  const box = React.useRef(null)
  const [loaded, setLoaded] = React.useState(content || null)
  const [failed, setFailed] = React.useState(false)
  // The publish dialog builds its content object on every render: what it holds is what counts, so the picture is not
  // drawn again each time.
  React.useEffect(() => { if (content) setLoaded(content) }, [content?.kind, content?.slate, content?.workshop])
  React.useEffect(() => {
    if (content || loaded || !itemId || !box.current) return undefined
    let live = true
    const read = () => libraryApi.get({ itemId, ...(version && { version }) })
      .then((answer) => { if (live) setLoaded(answer.version.content) })
      .catch(() => { if (live) setFailed(true) })
    if (typeof IntersectionObserver !== 'function') { read(); return () => { live = false } }
    const seen = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) { seen.disconnect(); read() }
    }, { rootMargin: '200px' })
    seen.observe(box.current)
    return () => { live = false; seen.disconnect() }
  }, [itemId, version, content, loaded])
  // A copy: the publish dialog hands in the slate being published, and drawing it must never change it.
  const shown = React.useMemo(() => (loaded && loaded.kind !== 'integration' ? structuredClone(loaded) : null), [loaded])
  return (
    <Box ref={box} aria-hidden="true" inert="" data-testid="library-preview" sx={{ position: 'relative', height }}>
      {shown && <LibraryStill itemId={`${itemId || 'preview'}${version ? `@${version}` : ''}`} content={shown} title={title} height={height} eager />}
      {!shown && (
        <Typography
          variant="caption"
          sx={{
            color: "text.secondary",
            position: 'absolute',
            inset: 0,
            display: 'grid',
            placeItems: 'center'
          }}>
          {failed ? 'No preview' : ''}
        </Typography>
      )}
    </Box>
  );
}
