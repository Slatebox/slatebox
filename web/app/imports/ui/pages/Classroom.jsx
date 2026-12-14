// /classroom: Google Classroom for teachers. Connect it (Google asks once per job), see the classes you
// teach, bring one in as a Slatebox class (when Slatebox Classes is on this server), see the assignments
// Slatebox posted, send a course's scores back as draft grades (when this server turned that on), and
// disconnect. Reached from the Integrations page's Education tile, which shows only where Classroom is
// set up; elsewhere this page says plainly that it is not.
import React from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import { Link as RouterLink } from '../router'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import Link from '@mui/material/Link'
import Typography from '@mui/material/Typography'
import AppPage from '../common/AppPage'
import { AccountActions, AccountPanel, AccountSection, FinePrint } from '../common/AccountLayout'
import { CLASSROOM_WORDS as W } from '../../api/common/google-classroom.mjs'
import { useClassroom } from '../classroom/classroom-client'

const day = (iso) => (iso ? new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '')

export default function Classroom() {
  const { userId, loggingIn, guest } = useTracker(() => ({ userId: Meteor.userId(), loggingIn: Meteor.loggingIn(), guest: Meteor.user()?.isAnonymous === true }))
  const signedIn = Boolean(userId && !guest)
  const { status, loaded, refusal, refresh, ensure } = useClassroom({ enabled: signedIn })
  const [courses, setCourses] = React.useState(null)
  const [posts, setPosts] = React.useState([])
  const [busy, setBusy] = React.useState('')
  const [problem, setProblem] = React.useState('')
  const [note, setNote] = React.useState('')
  const [leaving, setLeaving] = React.useState(false)

  const load = React.useCallback(async () => {
    try {
      const [c, p] = await Promise.all([Meteor.callAsync('classroom.courses', {}), Meteor.callAsync('classroom.posts', {})])
      setCourses(c?.courses || [])
      setPosts(p?.posts || [])
    } catch (error) {
      setProblem(error.reason || error.message)
    }
  }, [])
  React.useEffect(() => {
    if (status?.capabilities?.classes) load()
  }, [status?.capabilities?.classes, load])

  const act = async (key, fn) => {
    setBusy(key)
    setProblem('')
    setNote('')
    try {
      await fn()
    } catch (error) {
      setProblem(error?.reason || error?.message || 'That did not work. Try again.')
    } finally {
      setBusy('')
    }
  }

  if (loggingIn) return null
  if (!signedIn) {
    return (
      <AppPage title={W.name}>
        <AccountPanel><AccountSection>
          <Typography>{W.lede}</Typography>
          <AccountActions><Button variant="contained" color="secondary" component={RouterLink} to="/login">Sign in</Button></AccountActions>
        </AccountSection></AccountPanel>
      </AppPage>
    )
  }
  if (!loaded) return null
  if (!status) {
    return (
      <AppPage title={W.name}>
        <AccountPanel><AccountSection>
          <Typography data-classroom-off="">{refusal || 'Google Classroom is not set up on this server.'}</Typography>
          <FinePrint>You can still post any slate to a class with Share to Classroom in its Share dialog.</FinePrint>
        </AccountSection></AccountPanel>
      </AppPage>
    )
  }

  const caps = status.capabilities || {}
  const connect = () => act('connect', async () => {
    await ensure('classes')
  })
  const bringIn = (course) => act(`import:${course.id}`, async () => {
    if (!caps.roster) await ensure('roster')
    const answer = await Meteor.callAsync('classroom.importClass', { courseId: course.id })
    setNote(`Brought in ${answer.name} with ${answer.students} ${answer.students === 1 ? 'student' : 'students'}.`)
    await load()
  })
  const sendGrades = (row) => act(`grades:${row.postId}`, async () => {
    const answer = await Meteor.callAsync('classroom.sendGrades', { postId: row.postId })
    setNote(answer.sent ? `Sent ${answer.sent} draft ${answer.sent === 1 ? 'grade' : 'grades'} to Google Classroom. Review and return them there.` : 'No new scores to send yet.')
    await load()
  })
  const disconnect = () => act('disconnect', async () => {
    await Meteor.callAsync('classroom.disconnect', {})
    setLeaving(false)
    setCourses(null)
    setPosts([])
    await refresh()
    setNote('Google Classroom is disconnected.')
  })

  return (
    <AppPage title={W.name}>
      <AccountPanel>
        <AccountSection>
          <Typography>{W.lede}</Typography>
          {!caps.classes && (
            <AccountActions>
              <Button variant="contained" color="secondary" onClick={connect} disabled={busy === 'connect'} data-classroom-connect="">{W.connect}</Button>
            </AccountActions>
          )}
          <FinePrint>{W.noEmail}</FinePrint>
        </AccountSection>
        {problem && <Alert severity="warning" sx={{ mb: 2 }}>{problem}</Alert>}
        {note && <Alert severity="success" sx={{ mb: 2 }}>{note}</Alert>}
        {caps.classes && (
          <AccountSection title="Your classes">
            {courses === null && <Typography sx={{
              color: "text.secondary"
            }}>Loading your classes…</Typography>}
            {courses && !courses.length && <Typography sx={{
              color: "text.secondary"
            }}>You don&apos;t teach any active classes in Google Classroom yet.</Typography>}
            {(courses || []).map((course) => (
              <Box key={course.id} data-classroom-class={course.id} sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap', py: 1, borderBottom: '1px solid', borderColor: 'divider' }}>
                <Box sx={{ flex: '1 1 200px' }}>
                  <Typography variant="subtitle2">{course.name}</Typography>
                  {course.section && <Typography variant="body2" sx={{
                    color: "text.secondary"
                  }}>{course.section}</Typography>}
                </Box>
                {course.imported && <Chip size="small" label="Brought in" />}
                {course.link && <Link href={course.link} target="_blank" rel="noopener noreferrer" variant="body2">Open in Classroom</Link>}
                {status.offers?.roster && (
                  <Button size="small" variant="outlined" onClick={() => bringIn(course)} disabled={Boolean(busy)} data-classroom-import={course.id}>
                    {course.imported ? 'Bring in again' : W.importRoster}
                  </Button>
                )}
              </Box>
            ))}
          </AccountSection>
        )}
        {caps.classes && (
          <AccountSection title="Assignments Slatebox posted">
            {!posts.length && <Typography sx={{
              color: "text.secondary"
            }}>None yet. Open a slate&apos;s Share dialog and choose {W.post}.</Typography>}
            {posts.map((row) => (
              <Box key={row.postId} data-classroom-post={row.postId} sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap', py: 1, borderBottom: '1px solid', borderColor: 'divider' }}>
                <Box sx={{ flex: '1 1 200px' }}>
                  <Typography variant="subtitle2">{row.title}</Typography>
                  <Typography variant="body2" sx={{
                    color: "text.secondary"
                  }}>
                    {row.kind === 'course' ? 'Learn course' : 'Slate'} · posted {day(row.createdAt)}{row.maxPoints ? ` · ${row.maxPoints} points` : ''}{row.gradesSentAt ? ` · grades sent ${day(row.gradesSentAt)}` : ''}
                  </Typography>
                </Box>
                {row.link && <Link href={row.link} target="_blank" rel="noopener noreferrer" variant="body2">Open in Classroom</Link>}
                {status.offers?.grades && row.kind === 'course' && row.maxPoints && (
                  <Button size="small" variant="outlined" onClick={() => sendGrades(row)} disabled={Boolean(busy)} data-classroom-grades={row.postId}>{W.grades}</Button>
                )}
              </Box>
            ))}
            {status.offers?.grades && <FinePrint>{W.gradesLede}</FinePrint>}
          </AccountSection>
        )}
        {status.connected && (
          <AccountSection>
            <AccountActions>
              <Button color="error" onClick={() => setLeaving(true)} disabled={Boolean(busy)} data-classroom-disconnect="">{W.disconnect}</Button>
            </AccountActions>
          </AccountSection>
        )}
      </AccountPanel>
      <Dialog open={leaving} onClose={() => setLeaving(false)}>
        <DialogTitle>{W.disconnect}?</DialogTitle>
        <DialogContent><Typography>{W.disconnectLede}</Typography></DialogContent>
        <DialogActions>
          <Button onClick={() => setLeaving(false)}>Cancel</Button>
          <Button color="error" variant="contained" onClick={disconnect} disabled={busy === 'disconnect'}>Disconnect</Button>
        </DialogActions>
      </Dialog>
    </AppPage>
  );
}
