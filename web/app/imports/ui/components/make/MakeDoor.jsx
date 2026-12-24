import React from 'react'
import { useTracker } from 'meteor/react-meteor-data'
import { Meteor } from 'meteor/meteor'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import { DOOR } from '../../../api/common/make/list.mjs'
import { BOARD_ENTRY, paneGoal } from '../../../api/common/make/pane.mjs'
import MakeGroups from './MakeGroups'
import { MakeTiles } from './MakeTile'
import useDoor from './useDoor.mjs'

/**
 * Slatebox's first words on an empty slate: the question, the filters and the choices; the message box under it is the box, and
 * what is typed there brings its kinds forward here. onAdd(entry id): a board on this slate; onAsk(goal): the one question a
 * pick has; onPicture: the picture reader; onBrowse: the library. phone: names under their pictures, three across.
 */
export default function MakeDoor({ text = '', phone = false, all = false, onAdd, onAsk, onPicture, onBrowse }) {
  const user = useTracker(() => Meteor.user({ fields: { 'profile.made': 1 } }), [])
  const door = useDoor({ text, user, count: 6, across: phone ? 3 : 2, everything: all })
  const rows = door.rows.filter(({ id }) => id !== 'empty' && id !== 'picture')
  const pick = (row) => (BOARD_ENTRY[row.id] ? onAdd(BOARD_ENTRY[row.id]) : onAsk(paneGoal(row)))
  return <Box component="section" aria-label={DOOR.question} data-make-door="pane">
    <Box sx={{ my: 1 }}><MakeGroups group={door.group} onGroup={door.setGroup} has={door.has} /></Box>
    <Typography role="status" aria-live="polite" data-make-line="" sx={{ fontSize: 13, fontWeight: 600, color: 'primary.main', ...(door.line ? { mb: .75 } : { height: 0 }) }}>{door.line ?? ''}</Typography>
    <MakeTiles label={DOOR.question} rows={rows} on={door.kinds} enter={door.enter} last={door.last} dense={phone} low={!phone} onPick={pick}
      cols={phone ? 'repeat(3, minmax(0, 1fr))' : 'repeat(auto-fill, minmax(140px, 1fr))'} />
    <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', mt: .5, mx: -.5 }}>
      {door.all || door.group !== 'all' ? <Button size="small" data-make-boards="" onClick={() => onBrowse({})}>Browse all boards</Button> : <Button size="small" data-make-everything="" onClick={door.seeAll}>{DOOR.everything}</Button>}
      <Button size="small" data-picture-to-diagram="" onClick={onPicture}>{DOOR.picture}</Button>
    </Box>
  </Box>
}
