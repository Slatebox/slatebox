// What an empty slate shows on its canvas where designs are on (SlateWelcome.jsx draws it). Beside an open Ask Slatebox, which asks
// "What should we make?" itself, only Add a note; with the pane closed, the question, its box and the first six choices, which
// open the pane with what was picked or typed. It also puts a finished design picked in the pane on the slate, as pages of
// real notes in one step to undo, and shows the page asked for.
import React, { useEffect, useRef, useState } from 'react'
import { useAtom, useSetAtom } from 'jotai'
import { useTracker } from 'meteor/react-meteor-data'
import { Meteor } from 'meteor/meteor'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import GlobalStyles from '@mui/material/GlobalStyles'
import IconButton from '@mui/material/IconButton'
import Typography from '@mui/material/Typography'
import CloseIcon from '@mui/icons-material/Close'
import EditNoteIcon from '@mui/icons-material/EditNote'
import { notePos } from 'slateboxjs/operations'
import { sayNames } from '../../../api/common/design/said-name.mjs'
import { DOOR } from '../../../api/common/make/list.mjs'
import { BOARD_ENTRY } from '../../../api/common/make/pane.mjs'
import { ALL_THERE, pagedPlans } from '../../../api/common/make/starters.mjs'
import executeSlateOperations from '../../../api/client/executeSlateOperations'
import { makeAtom, starterAtom, typesNext } from '../../jotai/make.mjs'
import { currentSlateName } from '../../jotai/atoms'
import { addNoteInView } from '../../common/newNote.mjs'
import { showPage } from '../../common/showPage.mjs'
import { CARD } from '../../../api/common/card-tokens.mjs'
import MakeBox from './MakeBox'
import useChatFiles, { notUp } from '../useChatFiles'
import { MakeTiles } from './MakeTile'
import useDoor from './useDoor.mjs'
import { tooLongBy } from '../../../api/common/words-limit.mjs'

/** A design picked in the pane, put on the slate once. */
function useStarter(slate) {
  const [starter, setStarter] = useAtom(starterAtom)
  const [error, setError] = useState('')
  const setName = useSetAtom(currentSlateName)
  useEffect(() => {
    if (!starter || !slate) return
    setStarter(null)
    const run = async () => {
      const { plans, open } = pagedPlans(starter.starter, { first: starter.page, at: { x: 10000, y: 10000 } })
      for (const plan of plans) await executeSlateOperations({ slate, plan, userMessage: `Put ${starter.starter.title} on the slate as its background and words` })
      // as at the door, a slate nobody named is called what the design is for (Canvas.jsx saves it)
      if (/^(untitled slate)?$/i.test(String(slate.options?.name ?? '').trim())) setName(starter.called ?? starter.starter.title)
      const page = slate.v2?.getNode?.(open)?.options
      if (page) showPage(slate.v2, { ...notePos(page), width: page.width, height: page.height })
    }
    run().catch((failure) => { console.error(failure); setError('That could not be put on the slate. Try again.') })
  }, [starter?.at, Boolean(slate)]) // eslint-disable-line react-hooks/exhaustive-deps
  return error
}

const JUST_MADE = 10 * 60 * 1000
/**
 * On a phone Ask Slatebox stays closed over a design just picked, so what it says there about the page (what was left off, what it
 * did not find) stands over the page once, until it is put away. While they change something the page is what they look at:
 * it steps aside for the bar and the sheets.
 */
function Told({ slate }) {
  const told = slate?.options?.made?.told, key = `sb-told:${slate?.shareId ?? slate?.options?.id ?? ''}`
  const [shown, setShown] = useState(() => { try { return !window.sessionStorage.getItem(key) } catch { return true } })
  if (!told || !shown || told === ALL_THERE || !(Date.now() - (slate.createdAt || 0) < JUST_MADE)) return null
  const close = () => { try { window.sessionStorage.setItem(key, '1') } catch { /* it closes for now */ } setShown(false) }
  return <Box role="status" data-made-told="" sx={{ position: 'absolute', left: 12, right: 12, top: 10, zIndex: 2, display: 'flex', alignItems: 'center', gap: 1, pl: 2, pr: 0.5, py: 0.75, borderRadius: '14px', border: 1, borderColor: 'divider', bgcolor: 'background.paper', color: 'text.primary', boxShadow: '0 4px 16px rgb(25 53 41 / 14%)',
    'body:has(.sb-sheet, .sb-style-bar) &': { visibility: 'hidden' } }}>
    <Typography variant="body2" sx={{ flex: 1, minWidth: 0, lineHeight: 1.35 }}>{told}</Typography>
    <IconButton aria-label="Close" onClick={close} sx={{ width: 44, height: 44, flex: 'none' }}><CloseIcon fontSize="small" /></IconButton>
  </Box>
}

export default function DoorCanvas({ slate, canvasId, empty, drawing = false, phone = false, askOpen = false, canPick = true }) {
  const error = useStarter(slate), engine = slate?.v2
  useEffect(() => sayNames(engine), [engine])
  return <>
    {error && <Typography role="alert" sx={{ position: 'absolute', left: 16, bottom: 72, zIndex: 1, bgcolor: 'background.paper', border: 1, borderColor: 'divider', px: 2, py: 1.5, borderRadius: 2 }}>{error}</Typography>}
    {phone && !empty && !askOpen && canPick && <Told slate={slate} />}
    {empty && !drawing && (askOpen && canPick ? <Quiet slate={slate} canvasId={canvasId} phone={phone} /> : <Card slate={slate} canvasId={canvasId} phone={phone} canPick={canPick} />)}
  </>
}

const layer = { position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', p: 2, pointerEvents: 'none', boxSizing: 'border-box' }
const ANYWHERE = 'Or double-click anywhere.'
const NOTE = 'Add a note'

function Quiet({ slate, canvasId, phone }) {
  return <Box data-slate-welcome="note" sx={layer}><Box sx={{ textAlign: 'center' }}>
    <Button variant="outlined" startIcon={<EditNoteIcon />} size={phone ? 'medium' : 'large'} onClick={() => addNoteInView(slate, canvasId)} sx={{ pointerEvents: 'auto', borderRadius: 6, px: 3, bgcolor: 'background.paper' }}>{NOTE}</Button>
    {!phone && <Typography variant="body2" sx={{ color: 'text.secondary', mt: 1, '@media (pointer: coarse)': { display: 'none' } }}>{ANYWHERE}</Typography>}
  </Box></Box>
}

function Card({ slate, canvasId, phone, canPick }) {
  const user = useTracker(() => Meteor.user({ fields: { 'profile.made': 1 } }), [])
  const [make, setMake] = useAtom(makeAtom)
  const [text, setText] = useState('')
  const inputRef = useRef(null)
  // an empty slate was asked for with Ask Slatebox closed: this box is where they type next
  useEffect(() => { if (typesNext(make)) { setMake(null); inputRef.current?.focus() } }, [make?.at]) // eslint-disable-line react-hooks/exhaustive-deps
  const door = useDoor({ text, user, count: 6, across: 3 })
  const files = useChatFiles()
  const hand = (make, words) => { const batch = files.take(); setMake({ make: batch ? null : make, text: words, via: 'card', at: Date.now(), ...(batch && { files: batch }) }) }
  // (with a file that did not go up nothing is made: the box says so)
  const pick = (row) => (notUp(files.items) ? inputRef.current?.form?.requestSubmit() : !BOARD_ENTRY[row.id] && tooLongBy(text) ? inputRef.current?.focus() : hand(row.id, BOARD_ENTRY[row.id] ? '' : text.trim()))
  return <Box data-slate-welcome="card" sx={{ ...layer, containerType: 'size', ...(phone && { p: 1.5 }) }}>
    {/* nothing to zoom and nothing to undo yet: on a phone those buttons would lie over the card */}
    {phone && <GlobalStyles styles={{ '.sb-undo-redo, .slatebox-zoom-slider': { visibility: 'hidden !important' } }} />}
    <Box component="section" aria-label={DOOR.question} sx={{ pointerEvents: 'auto', width: '100%', maxWidth: canPick ? 560 : 360, maxHeight: '100%', overflowY: 'auto', boxSizing: 'border-box', p: `${CARD.pad + (phone ? 0 : 8)}px`,
      borderRadius: '20px', border: 1, borderColor: 'divider', bgcolor: 'background.paper', color: 'text.primary', boxShadow: (theme) => (theme.palette.mode === 'dark' ? '0 18px 48px rgb(0 0 0 / 45%)' : '0 18px 48px rgb(25 53 41 / 12%)') }}>
      <Typography component="h2" sx={{ fontWeight: 800, fontSize: phone ? 22 : 28, letterSpacing: '-.025em', lineHeight: 1.15, mb: 1.5, textAlign: canPick ? 'left' : 'center' }}>{canPick ? DOOR.question : 'Your slate is ready'}</Typography>
      {canPick && <>
        <MakeBox text={text} onText={setText} inputRef={inputRef} files={files} ready={Boolean(text.trim()) || files.items.length > 0} onSubmit={() => hand(door.kinds[0] ?? null, text.trim())} button={!phone} />
        <Box sx={{ mt: 1.5 }}><MakeTiles label={DOOR.question} rows={door.rows.filter(({ id }) => id !== 'empty').slice(0, 6)} on={door.kinds} last={door.last} dense cols="repeat(3, minmax(0, 1fr))" onPick={pick} /></Box>
      </>}
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: canPick ? 'space-between' : 'center', gap: 1, mt: 1.5 }}>
        <Button variant="outlined" startIcon={<EditNoteIcon />} onClick={() => addNoteInView(slate, canvasId)} sx={{ borderRadius: 6 }}>{NOTE}</Button>
        {canPick && !phone && <Typography variant="body2" sx={{ color: 'text.secondary', '@media (pointer: coarse)': { display: 'none' } }}>{ANYWHERE}</Typography>}
        {canPick && <Button data-make-everything="" onClick={() => setMake({ make: null, text: '', all: true, via: 'card', at: Date.now() })}>{DOOR.everything}</Button>}
      </Box>
    </Box>
  </Box>
}
