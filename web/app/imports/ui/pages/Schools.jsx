// Slatebox for schools (/schools): public, no sign-in. The plain screens a school's sign-in lands on
// when the school has not approved Slatebox yet (?problem=google: Google's access_not_configured or
// admin_policy_enforced; ?problem=microsoft: Microsoft's "needs admin approval"), each with a message
// to copy for IT; the page a Microsoft admin lands on after approving (?approved=microsoft); and, for
// everyone, the sites a school network must allow, Share to Classroom, and student privacy.
// The rules and words: imports/api/common/education.mjs. The server side: server/social-signin/school-answers.js.
import React, { useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import { ServiceConfiguration } from 'meteor/service-configuration'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Link from '@mui/material/Link'
import Typography from '@mui/material/Typography'
import { Link as RouterLink, useLocation } from '../router'
import AppPage from '../common/AppPage'
import { SCHOOL_WORDS, allowlistFor, itMessage, microsoftAdminConsentUrl, readSchoolsPage } from '../../api/common/education.mjs'

const h2 = { component: 'h2', sx: { fontWeight: 700, fontSize: 22, mt: 4, mb: 1 } }
const body = { variant: 'body2', sx: { mb: 1, maxWidth: 720 } }
const DOCS = 'https://github.com/Slatebox/slatebox/blob/main/docs/education'

function ItMessage({ service, clientId, origin }) {
  const text = itMessage(service, { clientId, origin })
  const [said, setSaid] = useState('')
  const field = React.useRef(null)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setSaid('Copied. Paste it into an email to your IT team.')
    } catch {
      field.current?.focus()
      field.current?.select()
      setSaid('Select the message and copy it.')
    }
  }
  return (
    <Box sx={{ display: 'grid', gap: 1, justifyItems: 'start', maxWidth: 720 }}>
      <Box component="textarea" ref={field} readOnly value={text} aria-label="Message for your IT team" rows={14} data-schools-it-message={service}
        sx={{ width: '100%', boxSizing: 'border-box', font: 'inherit', fontSize: 14, p: 1.5, borderRadius: 1, border: 1, borderColor: 'divider', bgcolor: 'background.paper', color: 'text.primary', resize: 'vertical' }} />
      <Button variant="contained" onClick={copy} data-schools-copy={service}>Copy message for IT</Button>
      {said && <Typography role="status" variant="body2">{said}</Typography>}
    </Box>
  )
}

function Problem({ service, first, clientId, origin }) {
  const words = SCHOOL_WORDS[service]
  return (
    <Box component="section" id={service} aria-labelledby={`schools-${service}`} data-schools-problem={service} sx={{ scrollMarginTop: 80 }}>
      <Typography id={`schools-${service}`} {...h2} sx={{ ...h2.sx, mt: first ? 0 : 4 }}>{words.title}</Typography>
      <Typography {...body}>{words.what}</Typography>
      <Typography {...body}>{words.todo}</Typography>
      <ItMessage service={service} clientId={clientId} origin={origin} />
    </Box>
  )
}

export default function Schools() {
  const location = useLocation()
  const { problem, approved } = readSchoolsPage(location.search)
  const origin = window.location.origin
  // The sign-in clients set up here (public: ServiceConfiguration carries client ids, never secrets).
  const clients = useTracker(() => ({
    google: ServiceConfiguration.configurations.findOne({ service: 'google' })?.clientId || '',
    microsoft: ServiceConfiguration.configurations.findOne({ service: 'microsoft' })?.clientId || '',
  }), [])
  const consent = microsoftAdminConsentUrl({ clientId: clients.microsoft, origin })
  const hosts = allowlistFor({ origin, wsUrl: Meteor.settings.public?.wsUrl, videoUrl: Meteor.settings.public?.dailyBaseUrl })
  const order = problem === 'microsoft' ? ['microsoft', 'google'] : ['google', 'microsoft']

  // /schools#classroom and the rest: the section, once drawn
  useEffect(() => {
    const id = location.hash?.slice(1)
    if (id) document.getElementById(id)?.scrollIntoView?.()
  }, [location.hash])

  return (
    <AppPage component="main" title="Slatebox for schools" titleId="schools-title" aria-labelledby="schools-title" data-schools-page="">
      {approved === 'microsoft' && <Alert severity="success" sx={{ mb: 2, maxWidth: 720 }} data-schools-approved="microsoft">{SCHOOL_WORDS.approvedMicrosoft}</Alert>}
      {!problem && !approved && (
        <Typography {...body}>
          Teachers and students 13 and over can sign in with their school Google or Microsoft account. Classroom accounts for
          younger students are coming. If your school blocks the sign-in, this page has a message to send your IT team.
        </Typography>
      )}
      {problem && <Typography {...body} sx={[{
        color: "text.secondary"
      }, ...(Array.isArray(body.sx) ? body.sx : [body.sx])]}>You can close this window after you copy the message.</Typography>}

      {(problem ? [problem, ...order.filter((s) => s !== problem)] : order).map((service, at) => (
        <Problem key={service} service={service} first={at === 0 && Boolean(problem)} clientId={clients[service]} origin={origin} />
      ))}
      {consent && (
        <Typography {...body}>
          Microsoft 365 admins: <Link href={consent} target="_blank" rel="noopener noreferrer" data-schools-admin-consent="">approve Slatebox for your whole school</Link>.
        </Typography>
      )}

      <Box component="section" id="allow" aria-labelledby="schools-allow" sx={{ scrollMarginTop: 80 }}>
        <Typography id="schools-allow" {...h2}>Sites to allow</Typography>
        <Typography {...body}>If your school filters the web, allow these sites (HTTPS on port 443, WebSocket included):</Typography>
        <Box component="ul" sx={{ mt: 0, pl: 3, maxWidth: 720 }} data-schools-allowlist="">
          {hosts.map((row) => <Typography key={row.host} component="li" variant="body2"><strong>{row.host}</strong>: {row.why}</Typography>)}
        </Box>
      </Box>

      <Box component="section" id="classroom" aria-labelledby="schools-classroom" sx={{ scrollMarginTop: 80 }}>
        <Typography id="schools-classroom" {...h2}>Share to Google Classroom</Typography>
        <Typography {...body}>
          Open a slate, choose Share, and make a link students can open (Unlisted with a view link is usually best). Then choose
          Share to Classroom: Google Classroom opens, and you post the link to your class as an announcement, assignment or
          material. Slatebox sends Google only the slate&apos;s link and name.
        </Typography>
        <Button component={RouterLink} to="/" variant="outlined" size="small">Go to my slates</Button>
      </Box>

      <Box component="section" id="privacy" aria-labelledby="schools-privacy" sx={{ scrollMarginTop: 80 }}>
        <Typography id="schools-privacy" {...h2}>Student privacy</Typography>
        <Box component="ul" sx={{ mt: 0, pl: 3, maxWidth: 720 }}>
          <Typography component="li" variant="body2">No ads, anywhere a student can see.</Typography>
          <Typography component="li" variant="body2">We never sell student data or use it to build profiles.</Typography>
          <Typography component="li" variant="body2">We never use student content or data to train AI models.</Typography>
          <Typography component="li" variant="body2">Slatebox is free. A student never has to pay to use it.</Typography>
          <Typography component="li" variant="body2">The school owns its data. We delete a student&apos;s data when the school asks.</Typography>
        </Box>
        <Typography {...body}>
          The details, the companies that help run Slatebox (agent providers included) and our data processing agreement:{' '}
          <Link href={`${DOCS}/student-privacy.md`} target="_blank" rel="noopener noreferrer">Student privacy</Link>,{' '}
          <Link href={`${DOCS}/school-it-allowlist.md`} target="_blank" rel="noopener noreferrer">IT guide</Link>.
        </Typography>
      </Box>
    </AppPage>
  );
}
