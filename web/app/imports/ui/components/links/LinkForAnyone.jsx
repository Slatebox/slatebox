// "Link for anyone" (server/shared-links): one address for the slate as it is now, which people open without an account.
// In the Share window, and behind Copy link in the Export window. What it opens is ticked before it is made; then it is
// copied, brought up to date, or turned off here. A guest is told how to get there, and a person who may not make one who may.
// onAnswer(links.get's answer): what the window around it needs to know of the link.
import React, { useCallback, useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Checkbox from '@mui/material/Checkbox'
import FormControlLabel from '@mui/material/FormControlLabel'
import Switch from '@mui/material/Switch'
import Typography from '@mui/material/Typography'
import ExportCard from '../slate/ExportCard.jsx'
import { shareLink, slateLinks, turnOffLink } from '../../../api/client/sharedLinks'
import { isCloudEdition } from '../../../api/common/edition.mjs'
import { LINK_CARD_WORDS as WORDS, aboutLink, addressesOf, partsFor } from '../../../api/common/shared-links/link-view.mjs'
import { useSaveYourWork } from '../saveYourWork'

// In a window of its own (wants) the window has the name and the frame; in Share it is a card like the others there.
// minmax(0, 1fr): its one column is as wide as the window, never as the columns of choices would like (a phone).
const Frame = ({ bare, children, ...card }) => (bare
  ? <Box data-link-for-anyone={card['data-link-for-anyone']} sx={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 1.5 }}><Typography variant="body2" color="text.secondary">{card.description}</Typography>{children}</Box>
  : <ExportCard {...card}>{children}</ExportCard>)

const same = (a, b) => a.length === b.length && a.every((one) => b.includes(one))
const reason = (error) => error?.reason || 'That did not work. Try again.'

export default function LinkForAnyone({ shareId, engine = null, allowCopy = true, wants = null, onAnswer = null }) {
  const [answer, setAnswer] = useState(null)
  const [missed, setMissed] = useState(false)
  const [look, setLook] = useState(0)
  const [picked, setPicked] = useState(null)
  const [copies, setCopies] = useState(null)
  const [busy, setBusy] = useState(false)
  const [asking, setAsking] = useState(false)
  const [changing, setChanging] = useState(false)
  const [said, setSaid] = useState('')
  const [error, setError] = useState('')
  const saveYourWork = useSaveYourWork()
  const account = useTracker(() => { const user = Meteor.user(); return user ? (user.isAnonymous ? 'guest' : 'member') : Meteor.userId() || Meteor.loggingIn() ? null : 'nobody' }, [])
  const guest = account === 'guest'

  const take = useCallback((next) => { setAnswer(next); setPicked(null); setCopies(null); setAsking(false); setChanging(false); onAnswer?.(next) }, [onAnswer])
  useEffect(() => {
    if (!shareId || account !== 'member') return undefined
    let live = true
    setMissed(false)
    slateLinks(shareId).then((next) => { if (live) take(next) }, () => { if (live) setMissed(true) })
    return () => { live = false }
  }, [shareId, account, take, look])

  if (guest) {
    return <Frame bare={Boolean(wants)} title={WORDS.title} description={WORDS.guest} data-link-for-anyone="guest">
      <Box><Button variant="contained" disableElevation onClick={saveYourWork}>Save your work</Button></Box>
    </Frame>
  }
  const only = (state, words, more = null) => <Frame bare={Boolean(wants)} title={WORDS.title} description={<span role="status">{words}</span>} data-link-for-anyone={state}>{more}</Frame>
  if (account === 'nobody' || (answer && !answer.canShare && !answer.link)) return only('no', WORDS.mayNot)
  if (!answer) {
    return missed
      ? only('missed', WORDS.notFound, <Box><Button variant="outlined" data-link-again="" onClick={() => setLook((n) => n + 1)}>{WORDS.again}</Button></Box>)
      : only('looking', WORDS.looking)
  }

  const { link } = answer
  const parts = partsFor(answer)
  const forms = picked ?? (link ? link.forms.filter((form) => form !== 'view') : parts.map(([form]) => form))
  const withCopy = copies ?? (link ? link.copy : false)
  const offersCopy = isCloudEdition(Meteor.settings) && allowCopy
  const changed = Boolean(link) && (!same(forms, link.forms.filter((form) => form !== 'view')) || (offersCopy && withCopy !== link.copy))
  const addresses = addressesOf(answer)
  const page = addresses[0]?.url || ''

  async function run(work, words) {
    setBusy(true); setError(''); setSaid('')
    try {
      take(await work())
      setSaid(words)
    } catch (problem) {
      setError(reason(problem))
    } finally {
      setBusy(false)
    }
  }
  const save = () => run(() => shareLink({ shareId, engine, forms: ['view', ...forms], ...(offersCopy && { copy: withCopy }) }), link ? 'The link shows the slate as it is now.' : 'The link is ready.')
  const off = () => run(async () => { await turnOffLink(link.linkId); return slateLinks(shareId) }, WORDS.turnedOff)
  const copy = async ({ name, url }) => {
    try {
      await navigator.clipboard.writeText(url)
      setSaid(name === 'Page' ? 'Link copied.' : `${name} link copied.`)
    } catch {
      setSaid(url)
    }
  }
  const tick = (form) => setPicked(forms.includes(form) ? forms.filter((one) => one !== form) : [...forms, form])

  const choices = <>
    <Box role="group" aria-label="What the link opens" sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(132px, 1fr))', columnGap: 1, maxWidth: 520 }}>
      <FormControlLabel disabled control={<Checkbox size="small" checked />} label="Page" />
      {parts.map(([form, name]) => <FormControlLabel key={form} label={name}
        control={<Checkbox size="small" color="secondary" checked={forms.includes(form)} disabled={busy} onChange={() => tick(form)} slotProps={{ input: { 'data-link-part': form } }} />} />)}
    </Box>
    {!parts.some(([form]) => form === 'present') && <Typography variant="body2" color="text.secondary">{WORDS.noDeck}</Typography>}
    {offersCopy && <FormControlLabel sx={{ alignSelf: 'flex-start' }} label={WORDS.copies}
      control={<Switch color="secondary" checked={withCopy} disabled={busy} onChange={(event) => setCopies(event.target.checked)} slotProps={{ input: { 'data-link-copies': '' } }} />} />}
  </>

  return (
    <Frame bare={Boolean(wants)} title={WORDS.title} description={link?.paused ? WORDS.paused : link ? WORDS.on : WORDS.off} data-link-for-anyone={link ? 'on' : 'off'}>
      {link ? <>
        {page && <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
          <Box component="input" aria-label="The link" readOnly value={page} onFocus={(event) => event.target.select()}
            sx={{ flex: '1 1 220px', minWidth: 0, boxSizing: 'border-box', color: 'text.primary', bgcolor: 'background.paper', border: 1, borderColor: 'divider', borderRadius: 1, font: 'inherit', fontSize: 14, p: 1 }} />
          <Button variant="contained" disableElevation disabled={busy} data-link-copy="view" onClick={() => copy(addresses[0])}>Copy link</Button>
        </Box>}
        {addresses.length > 1 && <Box role="group" aria-label="Copy the link of one part" sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1 }}>
          <Typography variant="body2" color="text.secondary">Copy one part:</Typography>
          {addresses.slice(1).map((row) => <Button key={row.form} size="small" variant={row.form === wants ? 'contained' : 'outlined'} color="secondary" disableElevation disabled={busy} data-link-copy={row.form} onClick={() => copy(row)}>{row.name}</Button>)}
        </Box>}
        <Typography variant="body2" color="text.secondary" data-link-about="">{aboutLink(link)}</Typography>
        {link.leftOut?.length > 0 && !link.paused && <Typography variant="body2" color="text.secondary" data-link-left-out="">{link.leftOut.join(' ')}</Typography>}
        {(link.moved || link.outdated) && !link.paused && <Typography variant="body2" data-link-outdated="">{link.moved ? WORDS.moved : WORDS.outdated}</Typography>}
      </> : null}
      {(!link || changing) && choices}
      {asking ? <Box role="alertdialog" aria-label={WORDS.turnOff} sx={{ display: 'grid', gap: 1 }}>
        <Typography variant="body2">{WORDS.sure}</Typography>
        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
          <Button autoFocus variant="contained" color="error" disableElevation disabled={busy} data-link-off-sure="" onClick={off}>Turn off</Button>
          <Button variant="outlined" disabled={busy} onClick={() => setAsking(false)}>{WORDS.keep}</Button>
        </Box>
      </Box> : <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
        {!link && <Button variant="contained" disableElevation disabled={busy} data-link-create="" onClick={save}>{busy ? 'Making the link…' : WORDS.create}</Button>}
        {link && answer.canShare && (link.moved || link.outdated || changed) && <Button variant="contained" disableElevation disabled={busy} data-link-update="" onClick={save}>{busy ? 'Updating…' : WORDS.update}</Button>}
        {link && answer.canShare && !changing && <Button variant="outlined" disabled={busy} data-link-change="" onClick={() => setChanging(true)}>{WORDS.change}</Button>}
        {link && <Button variant="outlined" color="error" disabled={busy} data-link-off="" onClick={() => setAsking(true)}>{WORDS.turnOff}</Button>}
      </Box>}
      {said && <Typography variant="body2" role="status" sx={{ overflowWrap: 'anywhere' }}>{said}</Typography>}
      {error && <Typography variant="body2" role="alert" color="error">{error}</Typography>}
    </Frame>
  )
}
