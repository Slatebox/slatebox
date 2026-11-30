// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Save to library, on a recipe's card in its project: Just me, My team or Everyone (reviewed). It keeps
// the recipe's spec only, never its picks, permissions or webhooks.
import React, { useState } from 'react'
import PropTypes from 'prop-types'
import { Meteor } from 'meteor/meteor'
import Box from '@mui/material/Box'
import Chip from '@mui/material/Chip'
import Typography from '@mui/material/Typography'
import { AUDIENCE_CHOICES, recipeErrorWords } from './recipesModel.mjs'

/** Save to library: who sees it. Saving keeps its spec only, never its picks, permissions or webhooks. */
export default function SaveToLibrary({ instanceId, spec = null, onSaved = () => {} }) {
  const [busy, setBusy] = useState(null)
  const [note, setNote] = useState('')
  async function save(audience) {
    setBusy(audience); setNote('')
    try {
      // saved (always private first), then shared: who sees it is library.setAudience, which the activity log records
      const saved = await Meteor.callAsync('library.saveDraft', { kind: 'recipe', ...(instanceId ? { instanceId } : { spec }) })
      const out = audience === 'private' ? saved : { ...saved, ...(await Meteor.callAsync('library.setAudience', { itemId: saved.itemId, audience })) }
      setNote(audience === 'public' ? 'Sent for review. You will hear when it is in the library.' : audience === 'team' ? 'Shared with your team. They find it in the library under Recipes.' : 'Saved to your library.')
      onSaved(out)
    } catch (e) { setNote(recipeErrorWords(e)) } finally { setBusy(null) }
  }
  return (
    <Box sx={{ display: 'grid', gap: 1 }} data-recipe-save-library="">
      <Typography variant="body2" fontWeight={650}>Save to library</Typography>
      <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
        {AUDIENCE_CHOICES.map((c) => (
          <Chip key={c.audience} label={busy === c.audience ? 'Saving…' : c.label} title={c.help} onClick={() => save(c.audience)} disabled={busy !== null} variant="outlined" data-recipe-audience={c.audience} />
        ))}
      </Box>
      <Typography variant="caption" color="text.secondary">It keeps what the recipe does, never what you picked, what you allowed it to do, or its webhooks.</Typography>
      {note && <Typography role="status" variant="body2">{note}</Typography>}
    </Box>
  )
}
SaveToLibrary.propTypes = { instanceId: PropTypes.string, spec: PropTypes.object, onSaved: PropTypes.func }
