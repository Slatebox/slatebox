import React, { useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { Link as RouterLink } from '../../../router'
import Box from '@mui/material/Box'
import AppPage from '../../../common/AppPage'
import Link from '@mui/material/Link'
import Tab from '@mui/material/Tab'
import Tabs from '@mui/material/Tabs'
import Overview from './Overview'
import Providers from './Providers'
import Models from './Models'
import Bindings from './Bindings'
import Prompts from './Prompts'
import Effective from './Effective'
import Audit from './Audit'
import Gallery from './Gallery'
import IntegrationApps from './IntegrationApps'
import SignInApps from './SignInApps'
import RegisteredApps from './RegisteredApps'
import AgentAllowance from './AgentAllowance'
import StaffMetering from './StaffMetering'
import CourseBuilderCaps from './CourseBuilderCaps'

// Admin › AI control (/admin/ai): which model answers each part of Slatebox, the providers and
// their keys (kept only in the backend), the models with their prices, one choice per part, the
// prompts each part sends, the outside agents people can invite (Agent gallery), the OAuth apps
// outside tools sign in through (Integration apps), the automation services that sign in to Slatebox
// (Zapier, Make), the agent apps that registered themselves over OAuth (Registered agent apps), and every change to the AI configuration. The page calls only the ai.control.*,
// ai.providers.*, ai.keys.*, ai.models.*, ai.bindings.*, ai.prompts.*, ai.agents.gallery.*,
// connectors.apps.*, oauthIntegrations.*, oauthClients.* and ai.audit.* actions, the same
// ones an administrator's token, exec, MCP and the CLI call; the server checks the administrator on
// every call. On Slatebox Cloud (where the meter runs) it also sets the free agent allowance
// (meter.agentAllowanceAdmin and meter.setAgentAllowance, server/metering/agent-allowance.mjs) and Slatebox staff's
// metering (meter.staffAdmin and meter.setStaff, server/metering/staff.mjs), and on every server
// the public course builder caps (learn.publicCourses.caps.get and .set, server/learn/public-caps-meteor.js).
const TABS = [
  { id: 'overview', label: 'Overview', Panel: Overview },
  { id: 'providers', label: 'Providers and keys', Panel: Providers },
  { id: 'integration-apps', label: 'Integration apps', Panel: IntegrationApps },
  { id: 'sign-in-apps', label: 'Apps that sign in to Slatebox', Panel: SignInApps },
  { id: 'registered-apps', label: 'Registered agent apps', Panel: RegisteredApps },
  { id: 'models', label: 'Models', Panel: Models },
  { id: 'bindings', label: 'Bindings', Panel: Bindings },
  { id: 'prompts', label: 'Prompts', Panel: Prompts },
  { id: 'gallery', label: 'Agent gallery', Panel: Gallery },
  { id: 'effective', label: 'What a person gets', Panel: Effective },
  // only where the meter runs (Slatebox Cloud): a self-hosted server has no allowance to set
  { id: 'agent-allowance', label: 'Free agent allowance', Panel: AgentAllowance, metered: true },
  // Slatebox staff (meter.staffAdmin and meter.setStaff, server/metering/staff.mjs): only where the meter runs
  { id: 'staff', label: 'Slatebox staff', Panel: StaffMetering, metered: true },
  // public courses (learn.publicCourses.caps.*): on every server; without a meter only the publish and report caps apply
  { id: 'course-builder', label: 'Course builder', Panel: CourseBuilderCaps },
  { id: 'audit', label: 'Changes', Panel: Audit },
]

// A recipe setup that sent an admin here to set up an integration app (?return=, the install wizard):
// remembered for this tab (making the GitHub App goes to GitHub and back), and offered as the way back.
const WIZARD_RETURN = /^\/recipes\/install\/[A-Za-z0-9_-]{1,120}\?i=[A-Za-z0-9_-]{22,64}$/
const RETURN_KEY = 'slatebox.recipeSetupReturn'
function setupReturn() {
  if (typeof window === 'undefined') return null
  try {
    const asked = new URLSearchParams(window.location.search).get('return')
    if (asked && WIZARD_RETURN.test(asked)) window.sessionStorage.setItem(RETURN_KEY, asked)
    const kept = window.sessionStorage.getItem(RETURN_KEY)
    return kept && WIZARD_RETURN.test(kept) ? kept : null
  } catch {
    return null
  }
}

export default function AIControl() {
  const [back] = useState(setupReturn)
  const tabs = TABS.filter((t) => !t.metered || Meteor.settings.public?.metered === true)
  // ?tab= opens a section (GitHub sends an admin back to Integration apps after making the App).
  const [tab, setTab] = useState(() => {
    const asked = typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('tab')
    return tabs.some((t) => t.id === asked) ? asked : 'overview'
  })
  const { Panel } = tabs.find((t) => t.id === tab) || tabs[0]
  return (
    <AppPage title="AI control"
      eyebrow={<Link component={RouterLink} to="/admin" underline="hover" variant="body2">Server admin</Link>}
      subtitle="Which model answers each part of Slatebox on this server, the providers and keys it uses, and who changed what.">
      {back && <Link component={RouterLink} to={back} variant="body2" data-ai-control-back="" onClick={() => { try { window.sessionStorage.removeItem(RETURN_KEY) } catch { /* private mode */ } }}>Back to your recipe setup</Link>}
      <Tabs variant="scrollable" scrollButtons={false} value={tab} onChange={(_event, next) => setTab(next)} aria-label="AI control sections" sx={{ borderBottom: 1, borderColor: 'divider' }}>
        {tabs.map((t) => <Tab key={t.id} value={t.id} label={t.label} id={`ai-control-tab-${t.id}`} aria-controls={`ai-control-panel-${t.id}`} />)}
      </Tabs>
      <Box role="tabpanel" id={`ai-control-panel-${tab}`} aria-labelledby={`ai-control-tab-${tab}`} py={3}>
        <Panel />
      </Box>
    </AppPage>
  )
}
