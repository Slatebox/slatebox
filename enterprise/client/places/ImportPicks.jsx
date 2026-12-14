// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Agent places' Import entries that pick from a connected tool (Import from Canva), inside the app's
// Import a diagram dialog: one picker for every such entry, driven by the gallery's data (an entry's
// action, the read action it picks from, its label). Not connected: a Connect row to that tool on
// Integrations. Not set up on this server: it says so, with nothing to click. Connected: search, pick (or paste a link), import; the dialog says what came in and
// what came in as a picture. Nothing here names a vendor.
import React, { useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import List from '@mui/material/List'
import ListItemButton from '@mui/material/ListItemButton'
import ListItemText from '@mui/material/ListItemText'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { VendorName } from '/imports/ui/components/VendorLogo.jsx'
import { enterpriseSlots } from '/imports/api/client/enterprise-slots.mjs'
import { GALLERY, NATIVE_CARDS } from '../../common/gallery.mjs'
import { entriesFor } from '../../common/places.mjs'
import { hrefFor, tileIdOf } from '../../common/integrations-overview.mjs'
import { importPickState } from './place-model.mjs'

// Miro's boards and a past Zoom meeting are import.from data too (Ask Slatebox's picker card, places.list),
// but this dialog keeps their own components: Import from Miro (MiroImport, its own sign-in) beside these,
// and the meeting import in the + menu (PastMeetingImport: it builds the open slate).
const OWN_COMPONENT = new Set(['miro.boards', 'live.zoom.meetings'])
const PICKS = entriesFor([...GALLERY, ...NATIVE_CARDS], 'import.from').filter(({ entry }) => entry.action && entry.pick && entry.verb === 'import' && !OWN_COMPONENT.has(entry.pick))

const say = (error) => {
  enterpriseSlots.lockIfRefused(error)
  return error?.reason || error?.message || 'That did not work. Try again.'
}

function PickSource({ card, entry, entryId, onImport, busy }) {
  const [answer, setAnswer] = useState(null)
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState('')
  const [link, setLink] = useState('')
  const [note, setNote] = useState('')
  const [loading, setLoading] = useState(true)
  const load = (words = '') => {
    setLoading(true)
    setNote('')
    return Meteor.callAsync(entry.pick, words ? { query: words } : {})
      .then(setAnswer)
      .catch((error) => {
        setAnswer((before) => before || { connected: false, status: 'unavailable', designs: [] })
        setNote(say(error))
      })
      .finally(() => setLoading(false))
  }
  useEffect(() => { load() }, [])
  const state = importPickState(answer, { loading })
  const name = card.name
  const go = () => {
    const design = link.trim() || picked
    if (!design) return
    setNote('')
    onImport(entry.action, { design })
  }
  return (
    <Box data-import-pick={entryId} data-import-pick-state={state.kind} sx={{ borderTop: '1px solid', borderColor: 'divider', pt: 2 }}>
      <Typography variant="subtitle2" component="h3"><VendorName vendor={card.id} size={24} mark={14}>{entry.label}</VendorName></Typography>
      {state.kind === 'loading' && <Typography variant="body2" sx={{
        color: "text.secondary"
      }}>Looking for your {name} designs…</Typography>}
      {state.kind === 'unset' && (
        <Typography variant="body2" data-import-pick-unset="" sx={{
          color: "text.secondary"
        }}>{state.message}</Typography>
      )}
      {state.kind === 'connect' && (
        <>
          <Typography
            variant="body2"
            sx={{
              color: "text.secondary",
              mb: 1
            }}>{state.message || `Connect ${name} once, then pick a design. It comes in as notes you can edit.`}</Typography>
          <Button variant="outlined" data-import-pick-connect="" href={hrefFor({ open: tileIdOf(card.id) })} target="_blank" rel="noopener">{state.again ? `Connect ${name} again` : `Connect ${name}`}</Button>
          <Button size="small" color="inherit" sx={{ ml: 1 }} disabled={loading} onClick={() => load(query)}>I connected it</Button>
        </>
      )}
      {state.kind === 'ready' && (
        <>
          <Box component="form" onSubmit={(e) => { e.preventDefault(); load(query.trim()) }} sx={{ display: 'flex', gap: 1, mt: 1 }}>
            <TextField size="small" label={`Search your ${name} designs`} value={query} onChange={(e) => setQuery(e.target.value)} sx={{ flex: 1 }} slotProps={{
              htmlInput: { 'data-import-pick-search': '', maxLength: 120 }
            }} />
            <Button type="submit" disabled={loading || busy}>Search</Button>
          </Box>
          {state.items.length ? (
            <List dense sx={{ maxHeight: 220, overflow: 'auto', border: '1px solid', borderColor: 'divider', borderRadius: 1, mt: 1 }} data-import-pick-list="">
              {state.items.map((item) => (
                <ListItemButton key={item.id} selected={picked === item.id && !link} onClick={() => { setPicked(item.id); setLink('') }} data-import-pick-item={item.id}>
                  {item.thumbnail && <Box component="img" src={item.thumbnail} alt="" sx={{ width: 48, height: 32, objectFit: 'cover', mr: 1.5, borderRadius: 0.5 }} />}
                  <ListItemText primary={item.title} />
                </ListItemButton>
              ))}
            </List>
          ) : (
            <Typography
              variant="body2"
              sx={{
                color: "text.secondary",
                mt: 1
              }}>{loading ? 'Searching…' : query ? `No ${name} designs match "${query}".` : `No ${name} designs yet.`}</Typography>
          )}
          <TextField size="small" fullWidth label="Or paste a design link" value={link} onChange={(e) => setLink(e.target.value)} sx={{ mt: 1 }} slotProps={{
            htmlInput: { 'data-import-pick-link': '' }
          }} />
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 1 }}>
            <Button variant="contained" data-import-pick-go="" disabled={busy || !(link.trim() || picked)} onClick={go}>{busy ? `${name} is exporting the design…` : `Import from ${name}`}</Button>
            <Typography variant="caption" sx={{
              color: "text.secondary"
            }}>Text and shapes come in as notes you can edit; anything {name} only has as a picture comes in as a picture.</Typography>
          </Box>
        </>
      )}
      {note && <Typography role="status" variant="body2" sx={{ mt: 1 }}>{note}</Typography>}
    </Box>
  );
}

/** Every import entry that picks from a connected tool, for the Import a diagram dialog. */
export default function ImportPicks({ onImport, busy = false }) {
  if (!PICKS.length) return null
  return PICKS.map(({ card, entry, entryId }) => <PickSource key={entryId} card={card} entry={entry} entryId={entryId} onImport={onImport} busy={busy} />)
}
