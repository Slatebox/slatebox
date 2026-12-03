// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// One renderer for every agent place (fills each place.<id> slot the app leaves): the server's entries for
// that place on this slate (places.list), drawn as the host asks.
//   variant 'items': rows for the host's own menu (reported through onItems, the shape the Present menu's
//                    items have), and the entry's card beside the menu once one is picked.
//   variant 'card':  a card of the Export dialog ("Save to"), one row per entry.
// Every entry opens its card (PlaceCard) and waits for Approve, except the person's own one-click save to
// their own account (owner decision 1), which runs on the click and is audited on the server.
// No place with nothing in it draws anything (no empty card, no dead row).
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { useAtomValue, useSetAtom } from 'jotai'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import IconButton from '@mui/material/IconButton'
import CloseIcon from '@mui/icons-material/Close'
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
import { connectHref, dismiss, dismissed, FORMAT_WORDS, placeEntries, resultOfRun, rowHint, rowLabel } from './place-model.mjs'

export const PLACES_CHANGED = 'sb-places-changed'
const errorText = (e) => e?.reason || e?.message || 'That did not work. Try again.'

function usePlaceList(place, shareId, selection) {
  const [list, setList] = useState([])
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
  const selectionKey = (selection || []).join(',')
  useEffect(() => {
    let live = true
    if (!shareId) { setList([]); return undefined }
    placesApi.list({ shareId, place, selection }).then((raw) => {
      if (!live) return
      const hidden = dismissed(window.localStorage)
      setList(placeEntries(raw, place).filter((entry) => entry.state !== 'connect' || !hidden.has(entry.id)))
    })
    return () => { live = false }
  }, [place, shareId, selectionKey, tick]) // eslint-disable-line react-hooks/exhaustive-deps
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

export default function PlaceEntries({ place, variant = 'items', shareId, selection = [], onItems, draw }) {
  const entries = usePlaceList(place, shareId, selection)
  const [open, setOpen] = useState(null) // { entry, anchorEl }
  const slate = useAtomValue(currentSlate)
  // The host's own drawing (the Export dialog's), else the slate drawn on this page (the Present menu).
  const context = useMemo(() => ({ draw: draw || placeDrawer({ slate: () => window.slate, shareId, title: slate?.options?.name || 'Slate' }) }), [draw, shareId, slate?.options?.name])
  const oneClick = useOneClick({ shareId, context })
  const [formats, setFormats] = useState({})
  const reported = useRef('')

  const pick = (entry, anchorEl, format) => {
    if (entry.state === 'connect') return connect(entry)
    if (entry.oneClick && entry.state === 'ready') return oneClick(entry, format ?? entry.formats[0])
    setOpen({ entry, anchorEl })
  }
  // A Connect row: that agent's page on Integrations, in a new tab (this slate stays open); its entries
  // show here once it is connected. Dismissed, it stays away in this browser.
  function connect(entry) {
    window.open(connectHref(entry), '_blank', 'noopener')
  }
  const [, setHidden] = useState(0)
  const hide = (entry) => {
    dismiss(window.localStorage, entry.id)
    setHidden((n) => n + 1)
    window.dispatchEvent(new Event(PLACES_CHANGED))
  }

  // The host's menu rows, reported only when they change.
  useEffect(() => {
    if (variant !== 'items' || !onItems) return
    const key = entries.map((e) => `${e.id}:${e.state}:${rowLabel(e)}:${rowHint(e)}`).join('|')
    if (key === reported.current) return
    reported.current = key
    onItems(entries.map((entry) => ({
      key: `place-${entry.id}`,
      label: rowLabel(entry),
      hint: rowHint(entry) || undefined,
      icon: <Box component="span" sx={{ display: 'inline-flex' }}><IntegrationLogo card={entry.icon} decorative size={22} mark={14} radius="6px" fallback={<Box component="span" sx={{ width: 22, height: 22, borderRadius: '6px', bgcolor: 'action.selected' }} />} /></Box>,
      group: 'agent',
      run: (anchorEl) => pick(entry, anchorEl),
      ...(entry.state === 'connect' && { dismiss: () => hide(entry), dismissLabel: `Hide ${entry.label}` }),
    })))
  }, [variant, entries]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { if (variant === 'items') onItems?.([]) }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const card = open && (
    <PlaceCard key={open.entry.id} entry={open.entry} shareId={shareId} anchorEl={open.anchorEl} selection={selection} context={context}
      onClose={() => setOpen(null)} />
  )
  if (variant === 'items') return card || null
  if (!entries.length) return card || null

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
                {entry.state === 'connect' && (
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
        </Box>
      </ExportCard>
      {card}
    </>
  )
}
