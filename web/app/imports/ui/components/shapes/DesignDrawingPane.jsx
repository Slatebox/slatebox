// "Describe a drawing" in the custom shape pane (ShapeMaker), where drawings are on (design/parts.mjs). What is drawn
// belongs to the design it is for: the slot or the drawing selected, else the page in view. It asks drawings.create, the action
// agents have, which reads the design's colors, hand and shape from the slate (server/shapes/design-drawing.mjs); one
// request is one drawing, counted like any other. "Your drawings" are those put on a slate before: used again for free.
// Everything is placed as one undo step (design-art/plan.mjs), and shown before that as an image, where nothing can run.
import React from 'react'
import { Meteor } from 'meteor/meteor'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import ButtonBase from '@mui/material/ButtonBase'
import Chip from '@mui/material/Chip'
import Tab from '@mui/material/Tab'
import Tabs from '@mui/material/Tabs'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { sanitizeArtwork } from 'slateboxjs/operations'
import { ART_KINDS, ART_KIND_NAMES, paintedSvg, recolorTokens } from 'slateboxjs/art'
import executeSlateOperations from '../../../api/client/executeSlateOperations'
import { MAX_DRAWING_WORDS } from '../../../api/common/drawings.mjs'
import { designAt, designDrawingOf, pageInView } from '../../../api/common/design-art/brief.mjs'
import { artRequest } from '../../../api/common/design-art/asks.mjs'
import { placeArt, recolorArt } from '../../../api/common/design-art/plan.mjs'
import { plainColor } from '../../../api/common/svg-values.mjs'
import { pageTeam } from '../../common/page-team.js'
import { visibleCenter } from '../node/addNote'
import { freeSpot, noteBoxes } from '../node/freeSpot.mjs'
import ColorInput from '../../common/ColorInput'
import DrawingImage, { drawingTileSx } from './DrawingImage'
import DrawingWait from './DrawingWait'

const MOST = 6
const FAILED = 'That drawing did not come out. Try saying it more simply.'
const said = (error) => error?.reason || error?.message || FAILED
const run = (name, input) => Meteor.callAsync('designDrawings.run', name, input, { teamId: pageTeam() })
const shownAs = (drawing) => ({ ...drawing, svg: paintedSvg(drawing.svg, drawing.tokens) ?? drawing.svg })
const checked = (list) => (list || []).filter((one) => sanitizeArtwork(one.svg).ok)
const buttonSx = { minHeight: 40, flexShrink: 0, textTransform: 'none' }
const Swatch = ({ hex }) => <Box component="span" aria-hidden sx={{ width: 14, height: 14, borderRadius: '50%', bgcolor: plainColor(hex), border: '1px solid', borderColor: 'divider' }} />

/** slate: the open slate; note: the slot or drawing selected, or null; onSaid(text) says something after the pane closed. */
export default function DesignDrawingPane({ slate, note = null, signedIn, hasTeam = false, onDone, onSaid }) {
  const nodes = (slate?.nodes?.allNodes ?? []).map((node) => ({ options: { ...node.options, ...node.v2?.options } }))
  const noteId = note?.options?.id ?? null
  // Read once as the pane opens: what it is for does not move while it is open.
  const [{ pageId, design }] = React.useState(() => {
    const inView = pageInView(nodes, slate?.v2?.canvas?.viewbox?.())
    return { pageId: inView, design: designAt(nodes, { noteId, pageId: inView }) }
  })
  const held = React.useMemo(() => {
    const found = note && designDrawingOf(note.options)
    if (!found) return null
    return { candidateId: 'now', title: found.title, svg: found.svg, tokens: found.tokens, fit: note.options.artwork.fit, width: note.options.width, height: note.options.height }
  }, [note])
  const [tab, setTab] = React.useState('new')
  const [words, setWords] = React.useState('')
  const [kind, setKind] = React.useState(null)
  const [takes, setTakes] = React.useState(held ? [held] : [])
  const [pickedId, setPickedId] = React.useState(held ? 'now' : null)
  const [change, setChange] = React.useState('')
  const [busy, setBusy] = React.useState(null) // 'draw' | 'another' | 'change' | 'place'
  const [problem, setProblem] = React.useState('')
  const asked = React.useRef(0)
  const last = React.useRef(null)
  React.useEffect(() => () => { asked.current += 1 }, [])
  const picked = takes.find((take) => take.candidateId === pickedId) ?? null
  const drawing = ['draw', 'another', 'change'].includes(busy)
  const kindNow = kind ? ART_KIND_NAMES[kind] : null
  // "a market at night that says Night market": the words are kept apart, and shown so before anything is drawn
  const apart = artRequest(words).words

  async function ask(how) {
    const describe = (how === 'change' ? change : how === 'another' ? last.current?.request.describe ?? '' : words).trim()
    if (!describe || busy) return
    if (!signedIn) { setProblem('Sign in to describe a drawing.'); return }
    const ticket = ++asked.current
    setBusy(how)
    setProblem('')
    try {
      let request
      if (how === 'change') request = { describe, shareId: slate.shareId, ...(pageId && { pageId }), ...(picked.candidateId === 'now' ? { noteId } : { candidateId: picked.candidateId }) }
      else if (how === 'another') request = last.current.request
      else request = { describe, shareId: slate.shareId, ...(kind && { kind }), ...(noteId && { intoNoteId: noteId }), ...(pageId && { pageId }) }
      const again = how !== 'change' && JSON.stringify(request) === JSON.stringify(last.current?.request)
      const take = again ? last.current.asked : 0
      const { candidates } = await run('create', { ...request, ...(again && { fresh: true }), ...(take && { take }) })
      if (ticket !== asked.current) return
      if (how !== 'change') last.current = { request, asked: take + 1 }
      const drawn = checked(candidates)
      if (!drawn.length) throw new Error(FAILED)
      setTakes((rows) => (how === 'draw' ? [...(held ? [held] : []), ...drawn] : [...rows, ...drawn].slice(-MOST)))
      setPickedId(drawn[0].candidateId)
      if (how === 'change') setChange('')
    } catch (error) {
      if (ticket === asked.current) setProblem(said(error))
    } finally {
      if (ticket === asked.current) setBusy(null)
    }
  }

  async function apply(plan, after) {
    setBusy('place')
    setProblem('')
    try {
      await executeSlateOperations({ slate, plan, userMessage: '' })
      onDone()
      await after?.()
    } catch (error) {
      setProblem(said(error))
      setBusy(null)
    }
  }
  function place(art) {
    if (!art || busy) return
    const at = design || noteId ? {} : freeSpot({ center: visibleCenter(slate), width: art.width, height: art.height, notes: noteBoxes(slate) })
    const { plan } = placeArt(nodes, art, { noteId, pageId, ...at })
    apply(plan, async () => {
      if (art.candidateId === 'now') return
      const kept = await Meteor.callAsync('designDrawings.keep', art.candidateId).catch(() => null)
      if (kept?.problem) onSaid?.(`It is on the slate, but not in Your drawings. ${kept.problem}`)
    })
  }

  // A drawing whose colors are no longer the design's: put right with no agent asked.
  const matching = React.useMemo(() => {
    if (!held || !design?.pageId) return null
    const plan = recolorArt(nodes, { pageId: design.pageId })
    const operations = plan?.operations.filter((operation) => operation.target.ids[0] === noteId) ?? []
    return operations.length ? { ...plan, operations } : null
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const colors = Object.entries(picked?.tokens ?? {}).filter(([name]) => !name.includes('-'))
  // One color picked, shown on the drawing here at every move, always from the drawing as it was (its shades follow the color).
  const pickColor = (name) => () => {
    const put = (next) => setTakes((rows) => rows.map((take) => (take.candidateId === picked.candidateId ? next : take)))
    const show = (hex) => put({ ...picked, tokens: recolorTokens(picked.tokens, [{ name, hex }]), ...(picked.parts && { parts: picked.parts.map((part) => ({ ...part, tokens: recolorTokens(part.tokens, [{ name, hex }]) })) }) })
    return { show, keep: show, back: () => put(picked) }
  }

  const forWhat = design?.into ? (design.into.drawing ? 'Takes the place of the drawing you selected, at its shape.' : 'Goes in the place you selected, at its shape.')
    : design?.page ? 'Goes on the page in view.' : null
  const unchanged = held && picked === held
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }} data-design-drawing-pane="">
      <Tabs value={tab} onChange={(_e, next) => { setTab(next); setProblem('') }} variant="fullWidth" aria-label="Drawings" sx={{ minHeight: 40 }}>
        <Tab value="new" label={held ? 'This drawing' : 'New drawing'} sx={{ minHeight: 40, textTransform: 'none' }} />
        <Tab value="mine" label="Your drawings" sx={{ minHeight: 40, textTransform: 'none' }} />
      </Tabs>
      {forWhat && (
        <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 1 }} data-drawing-for="">
          <Typography variant="body2" color="text.secondary" sx={{ flex: '1 1 180px' }}>{forWhat}</Typography>
          {design.colors.length > 0 && <Box role="img" aria-label="Drawn in this design’s colors" sx={{ display: 'inline-flex', gap: 0.5 }}>{design.colors.slice(0, 6).map(({ name, hex }) => <Swatch key={name} hex={hex} />)}</Box>}
        </Box>
      )}
      {problem && <Typography variant="body2" color="error" role="alert">{problem}</Typography>}

      {tab === 'mine' ? <YourDrawings signedIn={signedIn} hasTeam={hasTeam} disabled={Boolean(busy)} into={Boolean(design?.into)} page={Boolean(design?.page)} onUse={place} onProblem={setProblem} /> : (
        <>
          <Box component="form" onSubmit={(e) => { e.preventDefault(); ask('draw') }} sx={{ display: 'flex', flexDirection: 'column', gap: 1.5, order: held ? 2 : 0 }}>
            <TextField
              autoFocus={!held} fullWidth multiline minRows={2} maxRows={5} size="small"
              label={held ? 'Draw something else here' : 'Describe a drawing'}
              placeholder={kindNow?.try ?? 'a rocket over a city at night'}
              value={words}
              onChange={(e) => setWords(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); ask('draw') } }}
              inputProps={{ maxLength: MAX_DRAWING_WORDS, style: { fontSize: 16 } }}
              helperText={apart ? `“${apart}” is added as text you can edit, not drawn.` : undefined}
            />
            <Box role="group" aria-label="Kind of drawing" sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
              {ART_KINDS.map((id) => (
                <Chip key={id} label={ART_KIND_NAMES[id].title} clickable color={kind === id ? 'primary' : 'default'} variant={kind === id ? 'filled' : 'outlined'}
                  aria-pressed={kind === id} onClick={() => setKind((now) => (now === id ? null : id))} sx={{ height: 36 }} />
              ))}
            </Box>
            {kindNow && <Typography variant="body2" color="text.secondary">{kindNow.says}.</Typography>}
            <Button type="submit" variant={takes.length ? 'outlined' : 'contained'} disabled={!words.trim() || Boolean(busy)} sx={{ ...buttonSx, alignSelf: 'flex-start' }}>{busy === 'draw' ? 'Drawing…' : 'Draw'}</Button>
          </Box>

          <Box aria-live="polite" sx={{ '&:empty': { display: 'none' } }}>
            {drawing && <Typography variant="body2" color="text.secondary">{busy === 'change' ? 'Changing the drawing.' : 'Drawing it.'} This can take up to a minute.</Typography>}
          </Box>
          {drawing && <DrawingWait />}

          {busy !== 'draw' && picked && (
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <DrawingImage drawing={shownAs(picked)} sx={{ width: '100%', aspectRatio: '4 / 3' }} />
              {picked.words && <Typography variant="body2" color="text.secondary">“{picked.words}” goes with it as text you can edit.</Typography>}
              {takes.length > 1 && (
                <Box role="group" aria-label="Drawings to choose from" sx={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 1 }}>
                  {takes.map((take, i) => (
                    <ButtonBase key={take.candidateId} aria-pressed={take.candidateId === pickedId} aria-label={`Drawing ${i + 1} of ${takes.length}: ${take.title}`}
                      onClick={() => setPickedId(take.candidateId)} disabled={Boolean(busy)} sx={drawingTileSx(take.candidateId === pickedId)}>
                      <DrawingImage drawing={shownAs(take)} plain sx={{ width: '100%', aspectRatio: '1' }} />
                    </ButtonBase>
                  ))}
                </Box>
              )}
              {colors.length > 1 && (
                <Box component="section" aria-label="Colors in this drawing" sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                  <Typography variant="body2" color="text.secondary">Tap a color to change it and its shades.</Typography>
                  <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
                    {colors.map(([name, hex]) => (
                      <Box key={name} component="label" sx={{ position: 'relative', width: 32, height: 32, borderRadius: '50%', bgcolor: plainColor(hex), border: '1px solid', borderColor: 'divider', cursor: 'pointer', '&:focus-within': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: 2 } }}>
                        <ColorInput aria-label={`Change ${hex}`} value={hex} disabled={Boolean(busy)} key={picked.candidateId} begin={pickColor(name)}
                          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0, cursor: 'pointer' }} />
                      </Box>
                    ))}
                  </Box>
                </Box>
              )}
              <Box component="form" onSubmit={(e) => { e.preventDefault(); ask('change') }} sx={{ display: 'flex', gap: 1, alignItems: 'flex-start' }}>
                <TextField fullWidth size="small" label="Change it" placeholder="make the sky darker" value={change} onChange={(e) => setChange(e.target.value)} disabled={Boolean(busy)}
                  inputProps={{ maxLength: MAX_DRAWING_WORDS, style: { fontSize: 16 } }} />
                <Button type="submit" variant="outlined" disabled={!change.trim() || Boolean(busy)} sx={buttonSx}>Change</Button>
              </Box>
              <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
                {matching && unchanged
                  ? <Button variant="contained" onClick={() => apply(matching)} disabled={Boolean(busy)} sx={{ ...buttonSx, flex: 1 }}>Match the design’s colors</Button>
                  : <Button variant="contained" onClick={() => place(picked)} disabled={Boolean(busy) || Boolean(unchanged)} sx={{ ...buttonSx, flex: 1 }}>{design?.into ? 'Use this drawing' : design?.page ? 'Add to the page' : 'Add to the slate'}</Button>}
                {last.current && <Button variant="outlined" onClick={() => ask('another')} disabled={Boolean(busy)} sx={buttonSx}>Another take</Button>}
              </Box>
            </Box>
          )}
          <Typography variant="caption" color="text.secondary" sx={{ order: 3 }}>Drawn by the Slatebox agent. Each take or change counts like your other agent use.</Typography>
        </>
      )}
    </Box>
  )
}

/** Drawings used before, found by their words. */
function YourDrawings({ signedIn, hasTeam, disabled, into, page, onUse, onProblem }) {
  const [q, setQ] = React.useState('')
  const [rows, setRows] = React.useState(null)
  const [pickedId, setPickedId] = React.useState(null)
  const [removed, setRemoved] = React.useState(null)
  const ticket = React.useRef(0)
  React.useEffect(() => {
    if (!signedIn) return undefined
    const mine = ++ticket.current
    const timer = setTimeout(async () => {
      try {
        const { drawings } = await run('list', { ...(q.trim() && { q: q.trim() }), limit: 24, svg: true })
        if (mine === ticket.current) setRows(checked(drawings))
      } catch (error) {
        if (mine === ticket.current) { setRows([]); onProblem(said(error)) }
      }
    }, q ? 250 : 0)
    return () => { ticket.current += 1; clearTimeout(timer) }
  }, [q, signedIn]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!signedIn) return <Typography variant="body2" color="text.secondary">Sign in to keep the drawings you use and find them here.</Typography>
  const picked = rows?.find((row) => row.id === pickedId) ?? null
  const edit = async (change) => {
    try {
      const next = await run('update', { id: picked.id, ...change })
      setRows((list) => list.map((row) => (row.id === picked.id ? { ...row, ...next } : row)))
    } catch (error) { onProblem(said(error)) }
  }
  const remove = async () => {
    try {
      await run('remove', { id: picked.id })
      setRows((list) => list.filter((row) => row.id !== picked.id))
      setPickedId(null)
      setRemoved({ row: picked, at: rows.indexOf(picked) })
    } catch (error) { onProblem(said(error)) }
  }
  const bringBack = async () => {
    try {
      await run('update', { id: removed.row.id, restore: true })
      setRows((list) => [...list.slice(0, removed.at), removed.row, ...list.slice(removed.at)])
      setRemoved(null)
    } catch (error) { onProblem(said(error)) }
  }
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
      <TextField fullWidth size="small" type="search" label="Find a drawing" placeholder="fox" value={q} onChange={(e) => setQ(e.target.value)} inputProps={{ maxLength: 100, style: { fontSize: 16 } }} />
      <Box aria-live="polite">
        {rows?.length === 0 && <Typography variant="body2" color="text.secondary">{q.trim() ? `No drawing of yours has “${q.trim()}” in its words.` : 'Every drawing you put on a slate is kept here, to use again on any slate.'}</Typography>}
      </Box>
      {removed && (
        <Box role="status" sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <Typography variant="body2" color="text.secondary" sx={{ flex: 1 }}>Removed “{removed.row.title}”. Slates that use it keep it.</Typography>
          <Button onClick={bringBack} sx={buttonSx}>Undo</Button>
        </Box>
      )}
      {rows?.length > 0 && (
        <Box role="group" aria-label="Your drawings" sx={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 1 }}>
          {rows.map((row) => (
            <ButtonBase key={row.id} aria-pressed={row.id === pickedId} aria-label={row.title} disabled={disabled} onClick={() => setPickedId(row.id === pickedId ? null : row.id)} sx={drawingTileSx(row.id === pickedId)}>
              <DrawingImage drawing={shownAs(row)} plain sx={{ width: '100%', aspectRatio: '1' }} />
            </ButtonBase>
          ))}
        </Box>
      )}
      {picked && (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5, p: 1.5, border: '1px solid', borderColor: 'divider', borderRadius: 2 }} key={picked.id}>
          {picked.mine
            ? <TextField fullWidth size="small" label="Name" defaultValue={picked.title} inputProps={{ maxLength: 60, style: { fontSize: 16 } }}
                onBlur={(e) => { const title = e.target.value.trim(); if (title && title !== picked.title) edit({ title }) }} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur() } }} />
            : <Typography variant="body2">{picked.title}. Shared by your team.</Typography>}
          <Button variant="contained" disabled={disabled} onClick={() => onUse({ ...picked, candidateId: picked.id, ...(picked.art && { kind: picked.art }) })} sx={buttonSx}>{into ? 'Use it here' : page ? 'Add to the page' : 'Add to the slate'}</Button>
          {picked.mine && (
            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
              {hasTeam && <Button variant="outlined" onClick={() => edit({ visibility: picked.visibility === 'team' ? 'private' : 'team' })} sx={{ ...buttonSx, flex: 1 }}>{picked.visibility === 'team' ? 'Stop sharing' : 'Share with team'}</Button>}
              <Button variant="outlined" color="error" onClick={remove} sx={{ ...buttonSx, flex: 1 }}>Remove</Button>
            </Box>
          )}
        </Box>
      )}
    </Box>
  )
}
