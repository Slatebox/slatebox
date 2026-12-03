// /teach: a teacher's first run (imports/api/common/educator-start.mjs). One screen, three starts, each landing in a
// working example in seconds: a class poll whose room opens on arrival (Join by phone: a QR code and a short code),
// a lesson slate (warm-up, the big idea, practice, an exit ticket the phones rate), and a course (a project that is
// a course, open on its Course tab, where the agent drafts the outline). The same three show when a school email is
// confirmed (EducationVerify.jsx) and from Profile › Education. Signed out, or a guest, it asks to sign in first and
// comes back here (?to=teach). The poll start shows only where Join by phone is on: no dead controls.
import React, { useRef, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { Random } from 'meteor/random'
import { useTracker } from 'meteor/react-meteor-data'
import { Link as RouterLink, useNavigate } from '../router'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import ButtonBase from '@mui/material/ButtonBase'
import Typography from '@mui/material/Typography'
import PollOutlined from '@mui/icons-material/PollOutlined'
import EventNoteOutlined from '@mui/icons-material/EventNoteOutlined'
import SchoolOutlined from '@mui/icons-material/SchoolOutlined'
import AppPage from '../common/AppPage'
import { AccountActions, AccountPanel, AccountSection, SPACE } from '../common/AccountLayout'
import CONSTANTS from '../../api/common/constants'
import { EDUCATOR_STARTS, START_ASKS, START_COURSE, startSlatePath } from '../../api/common/educator-start.mjs'
import { roomsHere } from '../../api/common/rooms/flag.mjs'
import projectsApi from '../../api/client/projects'
import learnApi from '../../api/client/learn'
import { projectPath } from '../components/projects/projectsModel.mjs'

const ICONS = { poll: PollOutlined, lesson: EventNoteOutlined, course: SchoolOutlined }
const reasonOf = (error) => error?.reason || error?.message || 'That did not open. Try again.'

const cardSx = {
  display: 'flex', flexDirection: 'column', alignItems: 'flex-start', justifyContent: 'flex-start', gap: 1, textAlign: 'left',
  p: { xs: 2, sm: 3 }, borderRadius: 4, border: 1, borderColor: 'divider', bgcolor: 'background.paper', color: 'text.primary', minHeight: { sm: 196 },
  transition: 'border-color .15s, box-shadow .15s, transform .15s',
  '&:hover': { borderColor: 'primary.main', transform: 'translateY(-2px)' },
  '&.Mui-focusVisible, &:focus-visible': { outline: '3px solid', outlineColor: 'primary.main', outlineOffset: '2px' },
  '&.Mui-disabled': { opacity: 0.6 },
  '@media (prefers-reduced-motion: reduce)': { transition: 'none', transform: 'none !important' },
}

/** The three starts as cards. Used by /teach and by the verify page once a school email is confirmed. */
export function EducatorStarts() {
  const navigate = useNavigate()
  const [busy, setBusy] = useState(null)
  const [error, setError] = useState('')
  const requests = useRef(new Map())
  const rooms = roomsHere()
  const starts = EDUCATOR_STARTS.filter((start) => start.id !== 'poll' || rooms)

  async function begin(id) {
    if (busy) return
    setBusy(id)
    setError('')
    try {
      if (id === 'course') {
        const project = await projectsApi.create({ name: START_COURSE.name })
        await learnApi.setCourse({ projectId: project._id, course: { ...START_COURSE.course } })
        navigate(projectPath(project._id))
        return
      }
      // The same start, tried again, names the same request: the server makes its slate once.
      if (!requests.current.has(id)) requests.current.set(id, Random.id())
      const shareId = await Meteor.callAsync(CONSTANTS.methods.educatorStart.create, { start: id, requestId: requests.current.get(id) })
      if (!shareId) throw new Error('That did not open. Try again.')
      if (rooms && START_ASKS[id]) {
        // The question on the slate (Present ▾ › Ask the room's own action). Without it the slate still opens.
        await Meteor.callAsync('rooms.ask', { shareId, stepIndex: 0, kind: START_ASKS[id].kind, publicPart: START_ASKS[id].publicPart }).catch(() => {})
      }
      navigate(startSlatePath(id, shareId))
    } catch (err) {
      setBusy(null)
      setError(reasonOf(err))
    }
  }

  return (
    <Box data-educator-starts="">
      <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', md: `repeat(${starts.length}, minmax(0, 1fr))` } }}>
        {starts.map((start) => {
          const Icon = ICONS[start.id]
          return (
            <ButtonBase key={start.id} focusRipple sx={cardSx} disabled={Boolean(busy)} onClick={() => begin(start.id)} data-educator-start={start.id}>
              <Box sx={{ display: 'grid', placeItems: 'center', width: 48, height: 48, borderRadius: 3, bgcolor: 'action.hover', color: 'primary.main' }}><Icon /></Box>
              <Typography component="span" sx={{ fontWeight: 700, fontSize: { xs: 17, sm: 19 }, lineHeight: 1.25 }}>{start.title}</Typography>
              <Typography component="span" sx={{ color: 'text.secondary', fontSize: 15, lineHeight: 1.45 }}>{start.line}</Typography>
              <Typography component="span" sx={{ mt: 'auto', pt: 1, fontWeight: 700, color: 'primary.main' }} aria-live="polite">{busy === start.id ? start.busy : `${start.cta} →`}</Typography>
            </ButtonBase>
          )
        })}
      </Box>
      {error && <Alert severity="error" role="status" sx={{ mt: SPACE.tight }}>{error}</Alert>}
    </Box>
  )
}

export default function EducatorStart() {
  const { userId, loggingIn, guest } = useTracker(() => ({ userId: Meteor.userId(), loggingIn: Meteor.loggingIn(), guest: Meteor.user()?.isAnonymous === true }))
  if (loggingIn) return null
  if (!userId || guest) {
    return (
      <AppPage title="Start teaching with Slatebox">
        <AccountPanel>
          <AccountSection>
            <Typography>Sign in to run a live poll, build a lesson slate or make a course. Slatebox is free for teachers and school staff.</Typography>
            <AccountActions>
              <Button variant="contained" color="secondary" component={RouterLink} to="/login?to=teach">Sign in</Button>
              <Button variant="outlined" component={RouterLink} to="/signup?to=teach">Make a free account</Button>
            </AccountActions>
          </AccountSection>
        </AccountPanel>
      </AppPage>
    )
  }
  return (
    <AppPage title="Start teaching with Slatebox" subtitle="Pick one. Each opens a working example you can change, in seconds." data-educator-start-page="">
      <EducatorStarts />
    </AppPage>
  )
}
