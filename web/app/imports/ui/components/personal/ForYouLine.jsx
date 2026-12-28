import React, { useCallback, useEffect, useId, useRef, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import Box from '@mui/material/Box'
import ButtonBase from '@mui/material/ButtonBase'
import Typography from '@mui/material/Typography'
import AutoAwesomeOutlined from '@mui/icons-material/AutoAwesomeOutlined'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import CONSTANTS from '../../../api/common/constants'
import { ideasHint, ideasLine } from '../../../api/common/personal-ideas.mjs'
import { CARD } from '../../../api/common/card-tokens.mjs'
import { keepRoom, roomKept } from '../slates/listRoom.mjs'
import ForYou from './ForYou'

const M = CONSTANTS.methods.personal.ideas
const CLOSED = 44

/**
 * For you on My slates: one line over the slates, closed until its person opens it, and then as they left it, on every
 * device (server/personal: line, fold). Closed, only the line is asked for; the ideas come when it is opened. While it
 * loads it keeps the room it took last time, so the slates stay where they are.
 * `fresh`: opened from the interview's "See ideas made for you", so this once it is open whatever they chose.
 */
export default function ForYouLine({ fresh = false }) {
  const signedIn = useTracker(() => Boolean(Meteor.userId() && !Meteor.user()?.isAnonymous), [])
  const partId = useId()
  const button = useRef(null)
  const box = useRef(null)
  const [line, setLine] = useState(null)
  const [open, setOpen] = useState(fresh)
  const [failed, setFailed] = useState(false)
  const [room] = useState(() => roomKept('mine', 'forYou', CLOSED))
  const pressed = useRef(fresh)

  useEffect(() => {
    if (!signedIn) return undefined
    let gone = false
    Meteor.callAsync(M.line).then((got) => {
      if (gone) return
      if (!got) { setFailed(true); return }
      setLine(got)
      // (one press while it was on its way counts for more than what was kept)
      if (!pressed.current) setOpen(got.open)
    }).catch(() => { if (!gone) setFailed(true) })
    return () => { gone = true }
  }, [signedIn])

  const hint = line ? ideasHint(line, open) : ''
  const off = line?.empty?.code === 'personalization-off'
  useEffect(() => {
    if (off) { keepRoom('mine', 'forYou', 0); return undefined }
    if (!line || !box.current || typeof ResizeObserver === 'undefined') return undefined
    const seen = new ResizeObserver(([entry]) => keepRoom('mine', 'forYou', entry.target.offsetHeight))
    seen.observe(box.current)
    return () => seen.disconnect()
  }, [line, off])

  const toggle = () => {
    pressed.current = true
    const next = !open
    setOpen(next)
    Meteor.callAsync(M.fold, { open: next }).catch(() => { /* it stays as pressed here; the next visit is as it was kept */ })
  }
  // what the open part knows since: ideas gotten, turned down, brought up to date
  const heard = useCallback((state) => setLine((had) => ({ ...had, ...state, count: state.ideas.length })), [])

  if (!signedIn || off || (failed && !open)) return null
  if (!line && !open) return <Box aria-hidden="true" data-for-you="loading" sx={{ height: room, mb: room ? 2 : 0 }} />
  return (
    <Box ref={box} component="section" aria-label="For you" data-for-you="line" sx={{ mb: 2, minHeight: open && !line ? room : CLOSED, border: 1, borderColor: 'divider', borderRadius: `${CARD.radius}px`, bgcolor: 'background.paper', overflow: 'hidden' }}>
      <Box component="h2" sx={{ m: 0, display: 'flex' }}>
        <ButtonBase ref={button} component="button" type="button" onClick={toggle} aria-expanded={open} aria-controls={open ? partId : undefined} data-for-you-toggle=""
          sx={{ flex: 1, minWidth: 0, minHeight: CLOSED - 2, px: `${CARD.pad}px`, gap: 1, justifyContent: 'flex-start', textAlign: 'left', fontFamily: 'inherit',
            // the frame around it when it has focus follows the card's corners
            borderRadius: `${CARD.radius - 1}px`,
            '&:hover': { bgcolor: 'action.hover' }, '&.Mui-focusVisible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: -2 } }}>
          <AutoAwesomeOutlined sx={{ fontSize: 18, color: 'text.secondary', flex: 'none' }} />
          <Typography component="span" sx={{ fontWeight: 700, fontSize: 14, flex: 'none' }}>For you</Typography>
          <Typography component="span" noWrap color="text.secondary" sx={{ fontSize: 14, minWidth: 0 }}>
            {line ? ideasLine(line) : ''}
            {/* a phone has room for the first half only */}
            {hint && <Box component="span" data-for-you-hint="" sx={{ display: { xs: 'none', sm: 'inline' } }}>{` · ${hint}`}</Box>}
          </Typography>
          <ExpandMoreIcon sx={{ ml: 'auto', flex: 'none', color: 'text.secondary', transform: open ? 'rotate(180deg)' : 'none', transition: 'transform .15s', '@media (prefers-reduced-motion: reduce)': { transition: 'none' } }} />
        </ButtonBase>
      </Box>
      {open && (line || fresh) && (
        <Box id={partId} sx={{ px: `${CARD.pad}px`, pb: `${CARD.pad}px`, pt: 1 }}>
          <ForYou variant="page" fresh={fresh} given={line?.ideas ? line : null} headingRef={button} onState={heard} />
        </Box>
      )}
    </Box>
  )
}
