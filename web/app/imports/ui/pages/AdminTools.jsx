/* eslint-disable no-underscore-dangle */
// Admin (/admin): the home of a server administrator (the uberMensch claim alone; no team needed).
// The sections (Overview here, AI control, Library review) are linked at the top; the Overview
// dashboard comes first, then the tools. The route shows this page to administrators only
// (SBRoutes AdminRoute) and every method on it checks the claim again on the server.
import React, { useEffect } from 'react'
import { useLocation } from '../router'
import { Meteor } from 'meteor/meteor'
import AppPage from '../common/AppPage'
import AdminNavigation from './admin/AdminNavigation'
import Grid from '@mui/material/Grid2'
import Typography from '@mui/material/Typography'
import Link from '@mui/material/Link'
import CONSTANTS from '../../api/common/constants'
import useServerAdmin from '../common/useServerAdmin'
import { selfHostedServer } from '../../api/common/server-admin.mjs'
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
import ReasonHint from '../components/selfhost/ReasonHint'
import { STAR_LINK } from '../common/supportLinks.mjs'

export default function AdminTools() {
  // How many feedback items are new, beside Feedback in the sections (pages/admin/Feedback.jsx).
  const [feedbackNew, setFeedbackNew] = React.useState(0)
  useEffect(() => {
    let live = true
    Meteor.callAsync(CONSTANTS.methods.feedback.admin.counts).then((counts) => { if (live) setFeedbackNew(counts?.new || 0) }, () => {})
    return () => { live = false }
  }, [])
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

  return (
    <AppPage navigation={<AdminNavigation feedbackNew={feedbackNew} />}>
      <Grid
        container
        alignItems="flex-start"
        justifyContent="center"
        spacing={3}
        sx={{ '& > :empty': { display: 'none' } }}
      >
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
