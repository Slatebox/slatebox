/* eslint-disable no-underscore-dangle */
// The people who open a slate by name though they are not in the team its owner is in now (slateAccess.recipients,
// onlyTakeOff): the owner sees each of them with what they may do, and can take them off. SlateSharing.jsx shows it.
import React, { useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import CONSTANTS from '../../../api/common/constants'
import { shownName } from '../../../api/common/person-name.mjs'
import { LINK_ROLE_LABELS } from './link-roles.mjs'

export const NAMED_OTHERS_WORDS = Object.freeze({
  title: 'Also has access',
  hint: 'Not in the team you are in now. You can take them off here.',
  noName: 'Someone without a name',
  takeOff: 'Take off',
  gone: (name) => `${name} no longer has access.`,
})

/** people: the rows marked onlyTakeOff. roleOf(id): the level stored for them, or null while it isn't known. */
export default function NamedOthers({ people, roleOf, busy = false, onTakeOff }) {
  const [gone, setGone] = useState('')
  const left = people.filter((one) => roleOf(one._id) !== CONSTANTS.slateAccessPermissions.none.id)
  if (!left.length && !gone) return null
  return (
    <Box sx={{ mt: 2 }}>
      {left.length > 0 && <>
        <Typography component="h3" variant="subtitle2">{NAMED_OTHERS_WORDS.title}</Typography>
        <Typography variant="body2" color="text.secondary">{NAMED_OTHERS_WORDS.hint}</Typography>
        <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0 }}>
          {left.map((one) => {
            const name = shownName(one) || NAMED_OTHERS_WORDS.noName
            const level = LINK_ROLE_LABELS[roleOf(one._id)]?.toLowerCase()
            return (
              <Box component="li" key={one._id} sx={{ alignItems: 'center', display: 'flex', gap: 1, justifyContent: 'space-between', py: 0.5 }}>
                <Typography sx={{ minWidth: 0, overflowWrap: 'anywhere' }}>{name}{level ? ` (${level})` : ''}</Typography>
                <Button size="small" variant="outlined" disabled={busy} aria-label={`${NAMED_OTHERS_WORDS.takeOff} ${name}`} sx={{ flexShrink: 0 }}
                  onClick={async () => { setGone(''); if (await onTakeOff(one)) setGone(NAMED_OTHERS_WORDS.gone(name)) }}>
                  {NAMED_OTHERS_WORDS.takeOff}
                </Button>
              </Box>
            )
          })}
        </Box>
      </>}
      <Typography role="status" variant="body2">{gone}</Typography>
    </Box>
  )
}
