/* eslint-disable no-underscore-dangle */
// Admin (/admin): the home of a server administrator (the uberMensch claim alone; no team needed).
// The sections (Overview here, AI control, Library review) are linked at the top; the Overview
// dashboard comes first, then the tools. The route shows this page to administrators only
// (SBRoutes AdminRoute) and every method on it checks the claim again on the server.
import React, { useEffect } from 'react'
import { Link as RouterLink, useLocation } from '../router'
import { Meteor } from 'meteor/meteor'
import AppPage from '../common/AppPage'
import Grid from '@mui/material/Grid2'
import InputAdornment from '@mui/material/InputAdornment'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import TextField from '@mui/material/TextField'
import Box from '@mui/material/Box'
import Link from '@mui/material/Link'
import CONSTANTS from '../../api/common/constants'
import useServerAdmin from '../common/useServerAdmin'
import { ADMIN_SECTIONS, CLOUD_SECTIONS, INSTALLS_SECTION, SELF_HOST_SECTIONS, installStatsOn, selfHostedServer } from '../../api/common/server-admin.mjs'
import { growthOn } from '../../api/common/growth.mjs'
import AdminOverview from './admin/AdminOverview'
import UnlinkedSubscriptions from './admin/UnlinkedSubscriptions'
import FreeBudget from './admin/FreeBudget'
import TeamImports from './admin/TeamImports'
import IntegrationsStatus from './admin/IntegrationsStatus'
import LibraryQueueCard from './admin/LibraryQueueCard'
import RepoMapsCard from './admin/RepoMapsCard'
import EducationQueueCard from './admin/EducationQueueCard'
import AIControlCard from './admin/ai/AIControlCard'
import UpdatesCard from './admin/updates/UpdatesCard'
import MadeWithCard from './admin/MadeWithCard'
import EnterpriseSlot from '../common/EnterpriseSlot'
import { sectionLabel } from './admin/feedback-view.mjs'
import ReasonHint from '../components/selfhost/ReasonHint'
import { STAR_LINK } from '../common/supportLinks.mjs'

export default function AdminTools() {
  const [txtSearch, setSearch] = React.useState('')
  // How many feedback items are new, beside Feedback in the sections (pages/admin/Feedback.jsx).
  const [feedbackNew, setFeedbackNew] = React.useState(0)
  useEffect(() => {
    let live = true
    Meteor.callAsync(CONSTANTS.methods.feedback.admin.counts).then((counts) => { if (live) setFeedbackNew(counts?.new || 0) }, () => {})
    return () => { live = false }
  }, [])
  const [users, setUsers] = React.useState([])
  const hasUberMenschClaim = useServerAdmin() === true
  // /admin#recipes and /admin#live (the Do more sheet's links): scroll to that section once it is drawn.
  // Its contents load lazily (EnterpriseSlot), so try a few times until the section has height.
  const { hash } = useLocation()
  useEffect(() => {
    if (!hash || !hasUberMenschClaim) return undefined
    let tries = 0
    let timer
    const attempt = () => {
      const el = document.getElementById(hash.slice(1))
      if (el && el.offsetHeight > 0) return el.scrollIntoView({ block: 'start', behavior: 'smooth' })
      if (++tries < 20) timer = setTimeout(attempt, 250)
      return undefined
    }
    timer = setTimeout(attempt, 150)
    return () => clearTimeout(timer)
  }, [hash, hasUberMenschClaim])

  const searchUsers = async () => {
    const allUsers = await Meteor.callAsync(CONSTANTS.methods.users.search, { search: txtSearch })
    setUsers(allUsers || [])
  }

  const [addressProblem, setAddressProblem] = React.useState('')
  const removeAddress = async (user, address) => {
    setAddressProblem('')
    try {
      await Meteor.callAsync(CONSTANTS.methods.users.removeUnconfirmedAddress, { userId: user._id, address })
      await searchUsers()
    } catch (error) { setAddressProblem(error?.reason || 'That did not work. Try again.') }
  }

  return (
    <AppPage title="Server admin" subtitle="How this Slatebox server is doing, and the tools to run it.">
      <Grid
        container
        alignItems="flex-start"
        justifyContent="center"
        spacing={3}
      >
        <Grid size={12}>
          <Box component="nav" aria-label="Admin sections" sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }} data-admin-sections="">
            {ADMIN_SECTIONS.map((section) => (
              <Button key={section.id} component={RouterLink} to={section.to} size="small" disableElevation
                variant={section.id === 'overview' ? 'contained' : 'outlined'} aria-current={section.id === 'overview' ? 'page' : undefined}
                data-admin-section={section.id}>
                {section.id === 'overview' ? 'Overview' : section.id === 'feedback' ? sectionLabel(section.title, feedbackNew) : section.title}
              </Button>
            ))}
            {growthOn(Meteor.settings) && CLOUD_SECTIONS.map((section) => (
              <Button key={section.id} component={RouterLink} to={section.to} size="small" disableElevation variant="outlined" data-admin-section={section.id}>
                {section.title}
              </Button>
            ))}
            {installStatsOn(Meteor.settings) && (
              <Button component={RouterLink} to={INSTALLS_SECTION.to} size="small" disableElevation variant="outlined" data-admin-section={INSTALLS_SECTION.id}>
                {INSTALLS_SECTION.title}
              </Button>
            )}
            {selfHostedServer(Meteor.settings) && SELF_HOST_SECTIONS.map((section) => (
              <Button key={section.id} component={RouterLink} to={section.to} size="small" disableElevation variant="outlined" data-admin-section={section.id}>
                {section.title}
              </Button>
            ))}
          </Box>
        </Grid>
        {Meteor.user() && hasUberMenschClaim && (
          <>
            <Grid size={12}>
              <AdminOverview />
            </Grid>
            {/* Paid subscriptions with no account or team (the bell's alert links to #unlinked-subscriptions); where Stripe is set up */}
            {Meteor.settings.public.stripe?.publishableKey && (
              <Grid size={12}>
                <UnlinkedSubscriptions />
              </Grid>
            )}
            <Grid size={12}>
              <Typography component="h2" variant="h5" sx={{ fontWeight: 750, mt: 2 }}>Tools</Typography>
            </Grid>
            {Meteor.settings.public.metered && (
              <Grid size={12}>
                <FreeBudget />
              </Grid>
            )}
            {selfHostedServer(Meteor.settings) && (
              <Grid size={12}>
                <UpdatesCard />
              </Grid>
            )}
            {/* The "Made with Slatebox" mark on shared slates: a self-hosted server may hide it (draws nothing on Cloud). */}
            <Grid size={12}>
              <MadeWithCard />
            </Grid>
            <Grid size={12}>
              <IntegrationsStatus />
            </Grid>
            <Grid size={12}>
              <LibraryQueueCard />
            </Grid>
            <Grid size={12}>
              <RepoMapsCard />
            </Grid>
            {/* Free Slatebox Pro for teachers and staff: schools waiting for a person to check (Slatebox Cloud only) */}
            {growthOn(Meteor.settings) && (
              <Grid size={12}>
                <EducationQueueCard />
              </Grid>
            )}
            {/* Slatebox Cloud's team addresses (enterprise/client/TeamAddressesAdmin.jsx); empty elsewhere */}
            <Grid size={12}>
              <EnterpriseSlot name="admin.teamAddresses" />
            </Grid>
            {/* Admin › Recipes: the install's switch for recipes (enterprise/client/recipes/RecipesAdmin.jsx); empty elsewhere */}
            <Grid size={12} id="recipes" sx={{ scrollMarginTop: 80 }}>
              <EnterpriseSlot name="admin.recipes" />
            </Grid>
            {/* Admin › Listening to calls: the install's switches for Slatebox Live (enterprise/client/live); empty elsewhere */}
            <Grid size={12} id="live" sx={{ scrollMarginTop: 80 }}>
              {/* Self-hosted only, for this server's administrator: the Do more sheet on its meetings reason. */}
              <ReasonHint reason="meetings" sx={{ mb: 1.5 }} />
              <EnterpriseSlot name="admin.live" />
            </Grid>
            <Grid size={12}>
              <AIControlCard />
            </Grid>
            <Grid size={12}>
              <TeamImports />
            </Grid>
            <Grid size={12}>
              <TextField
                name="txtSearch"
                variant="outlined"
                fullWidth
                id="txtSearch"
                label="search for users"
                value={txtSearch}
                onChange={(e) => {
                  setSearch(e.target.value)
                }}
                InputProps={{
                  endAdornment: (
                    <InputAdornment position="end">
                      <Button
                        color="secondary"
                        variant="outlined"
                        onClick={searchUsers}
                      >
                        Go
                      </Button>
                    </InputAdornment>
                  ),
                }}
              />
            </Grid>
            {addressProblem && <Grid size={12}><Typography color="error" role="alert">{addressProblem}</Typography></Grid>}
            {users.map((user) => (
              <Grid size={12} key={user._id}>
                <Typography>
                  {user.profile?.firstName} {user.profile?.lastName} -{' '}
                  {user.emails?.[0]?.address || 'not yet invited'}
                </Typography>
                {user.emails?.some((entry) => entry.verified) && user.emails.filter((entry) => !entry.verified).map(({ address }) => (
                  <Box key={address} sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1 }} data-unconfirmed-address={address}>
                    <Typography variant="body2" color="text.secondary">Also {address}, which nobody confirmed.</Typography>
                    <Button size="small" onClick={() => removeAddress(user, address)}>Take it off this account</Button>
                  </Box>
                ))}
              </Grid>
            ))}
            {/* Self-hosted only: one quiet line at the foot of the page, where this server's source lives. */}
            {selfHostedServer(Meteor.settings) && (
              <Grid size={12}>
                <Typography variant="body2" color="text.secondary" data-admin-star>
                  <Link href={STAR_LINK.href} target="_blank" rel="noopener noreferrer" underline="hover" color="inherit">{STAR_LINK.label}</Link>
                </Typography>
              </Grid>
            )}
          </>
        )}
      </Grid>
    </AppPage>
  )
}
