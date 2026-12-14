// "For your classroom" on My slates for a verified educator (imports/api/education/classroom-strip.mjs has the rules):
// start a class, browse courses, run a live poll, and where Share to Classroom is. One calm line; Hide keeps it hidden
// on this device.
import React from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import CastForEducationOutlinedIcon from '@mui/icons-material/CastForEducationOutlined'
import { Link as RouterLink } from '../../router'
import { roomsHere } from '../../../api/common/rooms/flag.mjs'
import {
  CLASSROOM_SHARE_LINE, CLASSROOM_STRIP_HIDDEN_KEY, CLASSROOM_STRIP_TITLE, classroomStripLinks, classroomStripShown,
} from '../../../api/education/classroom-strip.mjs'

const readHidden = () => { try { return localStorage.getItem(CLASSROOM_STRIP_HIDDEN_KEY) === '1' } catch { return false } }

export default function ClassroomStrip() {
  const user = useTracker(() => Meteor.user({ fields: { isAnonymous: 1, education: 1, classroom: 1 } }), [])
  const [hidden, setHidden] = React.useState(readHidden)
  if (!classroomStripShown(user, { hidden })) return null
  const hide = () => {
    try { localStorage.setItem(CLASSROOM_STRIP_HIDDEN_KEY, '1') } catch { /* private mode: hidden for this visit */ }
    setHidden(true)
  }
  return (
    <Box component="section" aria-labelledby="classroom-strip-title" data-classroom-strip=""
      sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 1, mb: 2, px: 2, py: 1.25, borderRadius: 2, border: 1, borderColor: 'divider', bgcolor: 'background.paper' }}>
      <CastForEducationOutlinedIcon color="primary" aria-hidden sx={{ mr: 0.5 }} />
      <Typography id="classroom-strip-title" component="h2" variant="subtitle1" sx={{ fontWeight: 700, mr: 1 }}>{CLASSROOM_STRIP_TITLE}</Typography>
      {classroomStripLinks({ rooms: roomsHere() }).map((link) => (
        <Button key={link.id} component={RouterLink} to={link.to} size="small" variant="outlined" data-classroom-strip-link={link.id} sx={{ textTransform: 'none', minHeight: 36 }}>{link.label}</Button>
      ))}
      <Typography
        variant="body2"
        sx={{
          color: "text.secondary",
          flex: '1 1 220px'
        }}>{CLASSROOM_SHARE_LINE}</Typography>
      <Button size="small" onClick={hide} data-classroom-strip-hide="" sx={{ textTransform: 'none', ml: 'auto' }}>Hide</Button>
    </Box>
  );
}
