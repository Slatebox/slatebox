import React, { useEffect, useRef, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import Button from '@mui/material/Button'
import IconButton from '@mui/material/IconButton'
import Snackbar from '@mui/material/Snackbar'
import CloseIcon from '@mui/icons-material/Close'
import CONSTANTS from '../../../api/common/constants'
import LeftOutLines from './LeftOutLines'
import { leftOutAfter } from './leftOutWords.mjs'
import { stillShownWords } from './stillShownWords.mjs'

const { stillShown, publishAgain, updateLinks } = CONSTANTS.methods.presentations

/**
 * A board on this slate hides its answers again (its cards were put back): a published talk goes out without them by itself, a
 * shared link does not. Whoever may edit is told, with the way to write other lines or to change the links. times: how often that has happened since the page opened.
 */
export default function StillShownNotice({ shareId, times, phone = false }) {
  const [shown, setShown] = useState(null) // { talk, links }
  const [said, setSaid] = useState('') // what came of a press
  const [busy, setBusy] = useState(false)
  const [lines, setLines] = useState(null) // { lines, error }
  const alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])

  const look = () => Meteor.callAsync(stillShown, { slateShareId: shareId }).catch(() => null).then((now) => { if (alive.current) setShown(now); return now })
  useEffect(() => { setSaid(''); look() }, [shareId, times]) // eslint-disable-line react-hooks/exhaustive-deps

  const press = async (method, args, done) => {
    setBusy(true)
    try {
      const answer = await Meteor.callAsync(method, { slateShareId: shareId, ...args })
      if (!alive.current) return
      setLines(null); setSaid([done, answer?.shortened].filter(Boolean).join(' ')); await look()
    } catch (error) {
      if (!alive.current) return
      if (error?.error === 'lines-left-out' && Array.isArray(error.details?.lines)) {
        setLines((before) => ({ lines: leftOutAfter(args.leftOut && before?.lines, error.details.lines), error: args.leftOut ? error.reason : '' }))
      } else { setLines(null); setSaid(error?.reason || 'That did not work. Try again in a moment.') }
    } finally { if (alive.current) setBusy(false) }
  }
  const again = (leftOut) => press(publishAgain, { tellShortened: true, ...(leftOut && { leftOut }) }, 'Published again without these answers.')
  const close = () => { setShown(null); setSaid('') }

  const words = said || stillShownWords(shown ?? {})
  return <>
    <Snackbar data-still-shown="" open={Boolean(words) && !lines} message={words} autoHideDuration={said ? 6000 : null}
      onClose={(_, reason) => { if (reason === 'timeout') { setSaid(''); if (!stillShownWords(shown ?? {})) setShown(null) } }}
      anchorOrigin={{ vertical: phone ? 'top' : 'bottom', horizontal: 'center' }} sx={phone ? { top: '64px !important' } : undefined}
      action={<>
        {!said && shown?.talk && <Button color="inherit" size="small" disabled={busy} onClick={() => again()}>Publish again</Button>}
        {!said && shown?.links > 0 && <Button color="inherit" size="small" disabled={busy} onClick={() => press(updateLinks, {}, 'The shared links no longer show these answers.')}>Update links</Button>}
        <IconButton color="inherit" size="small" aria-label="Close" onClick={close}><CloseIcon fontSize="small" /></IconButton>
      </>} />
    <LeftOutLines lines={lines?.lines} error={lines?.error} busy={busy} onCancel={() => setLines(null)} onPublish={again} />
  </>
}
