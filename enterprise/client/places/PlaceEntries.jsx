// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// One renderer for every agent place (fills each place.<id> slot the app leaves): the server's entries for
// that place on this slate (places.list), drawn as the host asks.
//   variant 'items': rows for the host's own menu (reported through onItems, the shape the Present menu's
//                    items have), and the entry's card beside the menu once one is picked.
//   variant 'card':  a card of the Export dialog ("Save to"), one row per entry.
//   variant 'suggest': Ask Slatebox's suggestions (ask.suggest: "Make a Gamma deck"), small buttons under a reply,
//                    each opening the entry's card beside it.
// The Present menu's renderer (on every slate a person edits) also opens a pending card an agent asked for
// when the slate is opened from its link (?place-pending=<cardId>, places.run's url): the same card, in a dialog.
// Every entry opens its card (PlaceCard) and waits for Approve, except the person's own one-click save to
// their own account (owner decision 1), which runs on the click and is audited on the server.
// No place with nothing in it draws anything (no empty card, no dead row).
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { useAtomValue, useSetAtom } from 'jotai'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import IconButton from '@mui/material/IconButton'
import CloseIcon from '@mui/icons-material/Close'
import VisibilityOutlined from '@mui/icons-material/VisibilityOutlined'
import ToggleButton from '@mui/material/ToggleButton'
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup'
import Typography from '@mui/material/Typography'
import ExportCard from '/imports/ui/components/slate/ExportCard.jsx'
import { currentSlate, globalMessage } from '/imports/ui/jotai/atoms'
import { placeDrawer } from '/imports/ui/components/slate/placeDraw'
import { openExportWindow } from '/imports/api/client/exportWindow.mjs'
import IntegrationLogo from '../IntegrationLogo'
import PlaceCard from './PlaceCard'
import { placesApi } from './places-api'
import { clientArgs } from './place-clients'
import { connectHref, FORMAT_WORDS, listStep, pendingOf, placeEntries, resultOfRun, resumeEntryOf, rowHint, rowLabel, showHiddenLabel, unsetRow, withoutResumeEntry } from './place-model.mjs'
import { PendingCard, usePending } from './ChatPendingPlaces'

export const PLACES_CHANGED = 'sb-places-changed'
const errorText = (e) => e?.reason || e?.message || 'That did not work. Try again.'

function usePlaceList(place, shareId) {
  const [list, setList] = useState({ entries: [], hidden: 0 })
  const [tick, setTick] = useState(0)
  useEffect(() => {
    const again = () => setTick((n) => n + 1)
    window.addEventListener(PLACES_CHANGED, again)
    // Back from connecting an agent in another tab: its entries show at once.
    window.addEventListener('focus', again)
    return () => {
      window.removeEventListener(PLACES_CHANGED, again)
      window.removeEventListener('focus', again)
    }
  }, [])
  const notReady = useRef(0)
  useEffect(() => { notReady.current = 0 }, [place, shareId])
  useEffect(() => {
    let live = true
    let again = null
    if (!shareId) { setList({ entries: [], hidden: 0 }); return undefined }
    // Connect rows the person hid are left out by the server (on every device); hidden says how many.
    placesApi.list({ shareId, place }).then((answer) => {
      if (!live) return
      // a new slate before its first save answers "not ready yet": keep what shows, ask again shortly
      const step = listStep(answer, notReady.current)
      if (answer?.notReady) notReady.current += 1
      else notReady.current = 0
      if (step.set) setList({ entries: placeEntries(step.set.entries, place), hidden: step.set.hidden })
      if (step.retryInMs != null) again = setTimeout(() => { if (live) setTick((n) => n + 1) }, step.retryInMs)
    })
    return () => { live = false; if (again) clearTimeout(again) }
  }, [place, shareId, tick])
  return list
}

// The person's own one-click save: the result opens in a tab opened inside the click (one opened after
// waiting is blocked as a pop-up), showing Slatebox's steps until the result is there.
function useOneClick({ shareId, context }) {
  const setMessage = useSetAtom(globalMessage)
  const say = (text, line2, severity = 'info') => setMessage({ visible: true, text, line2, severity, autoHide: 6000 })
  return async (entry, format) => {
    const picture = format === 'png' || format === 'pdf'
    const tab = openExportWindow({ title: `${entry.label}…`, steps: [picture ? 'Drawing the picture' : 'Getting the slate', 'Sending', 'Opening it'] })
    try {
      say(`${entry.label}…`)
      const extra = await clientArgs(entry, { ...context, format })
      tab?.step(1)
      // Its own action, into the person's own account (audited on the server): no card (owner decision 1).
      const result = resultOfRun(await placesApi.runAction(entry, { shareId, args: extra }))
      tab?.step(2)
      say(result?.say || 'Saved.', result?.link || undefined)
      if (result?.link) tab?.go(result.link)
      else tab?.close()
    } catch (e) {
      tab?.fail(errorText(e))
      say(errorText(e), undefined, 'error')
    }
  }
}

// Back from connecting an agent (a Connect row's way back): the slate opens into the card the person was
// heading for (?place-entry=<entryId>&place=<place>). The Present menu's renderer, there on every slate a
// person edits, opens it, whichever place the entry is in; the address then drops it (a reload does not).
function useResume({ shareId, host, entries, onOpen }) {
  const done = useRef(false)
  useEffect(() => {
    if (!host || done.current || !shareId) return
    const entryId = resumeEntryOf(window.location.search)
    if (!entryId) return
    const place = new URLSearchParams(window.location.search).get('place') || 'present.menu'
    done.current = true
    const forget = () => window.history.replaceState(window.history.state, '', withoutResumeEntry(withoutPlace(window.location.href)))
    const fromHere = entries.find((entry) => entry.id === entryId)
    const found = fromHere ? Promise.resolve(fromHere) : placesApi.list({ shareId, place }).then(({ entries: list }) => placeEntries(list, place).find((entry) => entry.id === entryId))
    found.then((entry) => {
      forget()
      // still not connected (the person came back without finishing): its row is where it was
      if (entry && entry.state !== 'connect' && !unsetRow(entry)) onOpen(entry)
    }).catch(forget)
  }, [host, shareId, entries]) // eslint-disable-line react-hooks/exhaustive-deps
}
// A pending card's link (?place-pending=<cardId>): its card opens on the slate, once; the address then drops it.
function usePendingLink({ shareId, host }) {
  const [cardId] = useState(() => (host && typeof window !== 'undefined' ? pendingOf(window.location.search) : null))
  const [pending] = usePending(cardId ? shareId : null)
  const [done, setDone] = useState(false)
  const item = cardId && !done ? pending.find((p) => p.cardId === cardId) || null : null
  useEffect(() => {
    if (!cardId) return
    try {
      const url = new URL(window.location.href)
      url.searchParams.delete('place-pending')
      window.history.replaceState(window.history.state, '', url.pathname + (url.search || '') + (url.hash || ''))
    } catch { /* the address stays as it was */ }
  }, [cardId])
  return item ? <PendingCard item={item} shareId={shareId} inline={false} onClose={() => setDone(true)} /> : null
}
function withoutPlace(href) {
  try {
    const url = new URL(href)
    url.searchParams.delete('place')
    return url.pathname + (url.search || '') + (url.hash || '')
  } catch {
    return href
  }
}

export default function PlaceEntries({ place, variant = 'items', shareId, selection = [], onItems, draw }) {
  const { entries, hidden } = usePlaceList(place, shareId)
  const [open, setOpen] = useState(null) // { entry, anchorEl }
  const slate = useAtomValue(currentSlate)
  // The host's own drawing (the Export dialog's), else the slate drawn on this page (the Present menu).
  const context = useMemo(() => ({ draw: draw || placeDrawer({ slate: () => window.slate, shareId, title: slate?.options?.name || 'Slate' }) }), [draw, shareId, slate?.options?.name])
  const oneClick = useOneClick({ shareId, context })
  const [formats, setFormats] = useState({})
  const reported = useRef('')

  const setMessage = useSetAtom(globalMessage)
  const pick = (entry, anchorEl, format) => {
    // Not set up on this server (Canva with no integration entered): say so, and go nowhere.
    if (unsetRow(entry)) return setMessage({ visible: true, severity: 'info', autoHide: 8000, text: `${rowHint(entry)}.`, line2: 'An admin sets it up in Admin › AI control › Integration apps.' })
    if (entry.state === 'connect') return connect(entry)
    if (entry.oneClick && entry.state === 'ready') return oneClick(entry, format ?? entry.formats[0])
    setOpen({ entry, anchorEl })
  }
  // A Connect row: that agent's page on Integrations, in a new tab (this slate stays open). Once it is
  // connected there, that tab comes back to this slate, straight into the entry's card (the way back is
  // a short-lived token bound to this person, slate and entry). The tab opens inside the click with the
  // app's own steps page (a tab opened after waiting is blocked as a pop-up), then goes on.
  async function connect(entry) {
    const tab = openExportWindow({ title: rowLabel(entry), steps: ['Keeping your place on this slate', 'Opening Integrations'] })
    let href
    try {
      const back = await placesApi.resumeStart({ shareId, entryId: entry.id })
      href = connectHref(entry, back?.token)
    } catch {
      // no way back (the server refused it): Integrations still connects it, and its entries show here
      href = connectHref(entry)
    }
    // Integrations is a page of this app: same origin, http on a local or self-hosted server too.
    if (tab) {
      tab.goHere(href, { failed: 'Integrations could not be opened in this tab.', hint: 'Close this tab and choose Connect again. Your slate is unchanged.' })
      return
    }
    // The browser blocked the new tab: this slate stays open, and the message carries the way to Integrations
    // (a click on it is the person's own, so the browser lets that tab open).
    setMessage({ visible: true, severity: 'info', autoHide: 15000, text: `Your browser blocked the new tab for ${rowLabel(entry)}.`,
      action: { label: 'Open Integrations', run: () => { window.open(href, '_blank', 'noopener') } } })
  }
  const changed = () => window.dispatchEvent(new Event(PLACES_CHANGED))
  // Hide: gone from this person's menus on every device; Undo right away, or Show hidden later.
  async function hide(entry) {
    try {
      await placesApi.hide(entry.id)
      changed()
      setMessage({ visible: true, text: `${rowLabel(entry)} is hidden from your menus.`, severity: 'info', autoHide: 8000,
        action: { label: 'Undo', run: () => placesApi.restore({ entryId: entry.id }).then(changed).catch(() => {}) } })
    } catch (e) {
      setMessage({ visible: true, text: errorText(e), severity: 'error', autoHide: 6000 })
    }
  }
  const showHidden = () => placesApi.restore({ place }).then(changed).catch((e) => setMessage({ visible: true, text: errorText(e), severity: 'error', autoHide: 6000 }))
  useResume({ shareId, host: variant === 'items' && place === 'present.menu', entries, onOpen: (entry) => setOpen({ entry, anchorEl: null }) })
  const pendingCard = usePendingLink({ shareId, host: variant === 'items' && place === 'present.menu' })

  // The host's menu rows, reported only when they change.
  useEffect(() => {
    if (variant !== 'items' || !onItems) return
    const key = `${entries.map((e) => `${e.id}:${e.state}:${rowLabel(e)}:${rowHint(e)}`).join('|')}#${hidden}`
    if (key === reported.current) return
    reported.current = key
    onItems(entries.map((entry) => ({
      key: `place-${entry.id}`,
      label: rowLabel(entry),
      hint: rowHint(entry) || undefined,
      icon: <Box component="span" sx={{ display: 'inline-flex' }}><IntegrationLogo card={entry.icon} decorative size={22} mark={14} radius="6px" fallback={<Box component="span" sx={{ width: 22, height: 22, borderRadius: '6px', bgcolor: 'action.selected' }} />} /></Box>,
      group: 'agent',
      run: (anchorEl) => pick(entry, anchorEl),
      ...((entry.state === 'connect' || unsetRow(entry)) && { dismiss: () => hide(entry), dismissLabel: `Hide ${rowLabel(entry)}` }),
    })).concat(hidden > 0 ? [{
      // the Connect rows the person hid here, back again
      key: `place-hidden-${place}`,
      label: showHiddenLabel(hidden),
      icon: <VisibilityOutlined fontSize="small" sx={{ color: 'text.secondary' }} />,
      group: 'agent',
      run: () => showHidden(),
    }] : []))
  }, [variant, entries, hidden]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { if (variant === 'items') onItems?.([]) }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const card = open && (
    <PlaceCard key={open.entry.id} entry={open.entry} shareId={shareId} anchorEl={open.anchorEl} selection={selection} context={context}
      onClose={() => setOpen(null)} />
  )
  if (variant === 'items') return (card || pendingCard) ? <>{card}{pendingCard}</> : null
  if (variant === 'suggest') {
    // Ask Slatebox's suggestions: only what can run (no Connect rows under a reply), each opening its card beside it.
    const ready = entries.filter((entry) => entry.state !== 'connect' && !unsetRow(entry))
    if (!ready.length) return card || null
    return (
      <>
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, alignItems: 'center', mt: 0.5 }} data-place-suggest={place} role="group" aria-label="Suggestions from your connected tools">
          <Typography variant="caption" color="text.secondary">You could also</Typography>
          {ready.map((entry) => (
            <Button key={entry.id} size="small" variant="outlined" color="secondary" data-place-row={entry.id} onClick={(e) => pick(entry, e.currentTarget)}
              startIcon={<IntegrationLogo card={entry.icon} decorative size={18} mark={12} radius="5px" />} sx={{ textTransform: 'none' }}>{rowLabel(entry)}</Button>
          ))}
        </Box>
        {card}
      </>
    )
  }
  if (!entries.length && !hidden) return card || null

  return (
    <>
      <ExportCard title="Save to" description="A copy in a tool you connected. Anything that leaves your own account waits for your approval first." data-export-card="save-to" data-place={place}>
        <Box sx={{ mt: 'auto' }} />
        <Box sx={{ display: 'grid', gap: 1 }}>
          {entries.map((entry) => {
            const choices = entry.oneClick ? entry.formats : []
            const format = formats[entry.id] ?? choices[0]
            const hint = rowHint(entry)
            return (
              <Box key={entry.id} data-place-row={entry.id} data-place-state={entry.state} sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, alignItems: 'stretch', minWidth: 0 }}>
                {/* The row keeps to the card: long words are cut short (the whole of them in its title), and the
                    format choice moves under the row when it does not fit beside it. */}
                <Button variant="outlined" color="secondary" size="small" title={hint || undefined}
                  sx={{ justifyContent: 'flex-start', textAlign: 'left', minWidth: 0, flex: '1 1 150px', overflow: 'hidden', gap: 1, py: 0.5 }}
                  onClick={(e) => pick(entry, e.currentTarget, format)} data-place-pick="">
                  <IntegrationLogo card={entry.icon} decorative size={22} mark={14} radius="6px" />
                  <Box component="span" sx={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', flex: choices.length > 1 ? 1 : '0 0 auto', maxWidth: '100%' }}>{rowLabel(entry)}</Box>
                  {choices.length <= 1 && hint && (
                    <Typography component="span" variant="caption" color="text.secondary" sx={{ ml: 'auto', pl: 1, minWidth: 0, flexShrink: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', fontWeight: 400 }}>{hint}</Typography>
                  )}
                </Button>
                {(entry.state === 'connect' || unsetRow(entry)) && (
                  <IconButton size="small" aria-label={`Hide ${rowLabel(entry)}`} title="Hide" data-place-dismiss="" onClick={() => hide(entry)}><CloseIcon fontSize="small" /></IconButton>
                )}
                {choices.length > 1 && (
                  <ToggleButtonGroup size="small" exclusive value={format} aria-label={`${entry.label}: format`}
                    onChange={(_, next) => next && setFormats({ ...formats, [entry.id]: next })}>
                    {choices.map((f) => <ToggleButton key={f} value={f} sx={{ px: 1, py: 0.25, whiteSpace: 'nowrap' }}>{FORMAT_WORDS[f] || f}</ToggleButton>)}
                  </ToggleButtonGroup>
                )}
              </Box>
            )
          })}
          {hidden > 0 && (
            <Button size="small" color="secondary" startIcon={<VisibilityOutlined fontSize="small" />} sx={{ justifySelf: 'start' }}
              onClick={showHidden} data-place-show-hidden="">{showHiddenLabel(hidden)}</Button>
          )}
        </Box>
      </ExportCard>
      {card}
    </>
  )
}
