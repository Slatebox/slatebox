import React from 'react'
import Box from '@mui/material/Box'
import Chip from '@mui/material/Chip'
import Link from '@mui/material/Link'
import Typography from '@mui/material/Typography'
import { FinePrint, SPACE } from '../../common/AccountLayout.jsx'
import { featureStatus, ownKeyNote, shownParts } from './agent-status.mjs'

// Profile › Models, "Models in use": one bordered list, a row per feature (and, under it, any part
// answered by another model), each with its model, the provider for an administrator, and a status
// chip. Prop-driven (no Meteor), so scripts/profile-agent-tab.test.mjs renders it for every state.

// A bordered list: rows split by hairlines, the theme's divider color (dark mode too).
export const LIST = { border: 1, borderColor: 'divider', borderRadius: 2, overflow: 'hidden', '& > * + *': { borderTop: 1, borderColor: 'divider' } }

// One row of "Models in use": the feature, its model (and provider, administrators only), a status chip.
export function FeatureRow({ title, effective, settings, part = false }) {
  const status = featureStatus(effective, { hosted: settings.hosted, admin: Boolean(settings.server?.adminPage), canConnect: Boolean(settings.mine) })
  return (
    <Box sx={{ py: 1.25, px: SPACE.group, pl: part ? 4 : SPACE.group }}>
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr auto', sm: 'minmax(0,1.3fr) minmax(0,1fr) auto' }, columnGap: SPACE.group, rowGap: SPACE.hair, alignItems: 'center' }}>
        <Typography variant={part ? 'body2' : 'body1'} sx={{ fontWeight: part ? 400 : 600, gridColumn: { xs: '1 / -1', sm: 'auto' }, minWidth: 0 }}>{title}</Typography>
        <Typography variant="body2" sx={{ minWidth: 0, overflowWrap: 'anywhere' }} color={status.state === 'unset' || status.state === 'off' || status.state === 'error' ? 'text.secondary' : 'text.primary'}>
          {status.model}
          {status.provider && <Box component="span" sx={{ color: 'text.secondary' }}>{` · ${status.provider}`}</Box>}
          {status.link && (
            <>
              {' · '}
              <Link href={settings.server.adminPage} data-ai-unset-link="">Choose a model</Link>
            </>
          )}
        </Typography>
        <Box sx={{ display: 'flex', gap: SPACE.hair, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
          <Chip size="small" variant="outlined" label={status.chip} color={status.color} data-ai-status={status.state}
            title={status.state === 'own' ? ownKeyNote(settings.hosted) : undefined} />
          {status.warning && <Chip size="small" variant="outlined" color="warning" label={status.warning} />}
        </Box>
      </Box>
      {status.note && <FinePrint sx={{ mt: SPACE.hair }}>{status.note}</FinePrint>}
    </Box>
  )
}

// The feature a part belongs to, through parts that follow parts (the agent follows the canvas
// conversation, which follows chat).
function featureOf(part, settings) {
  const features = new Set(settings.features.map((f) => f.id))
  const byId = Object.fromEntries((settings.surfaces || []).map((s) => [s.id, s]))
  let at = part.follows
  for (let hops = 0; at && !features.has(at) && hops < 10; hops += 1) at = byId[at]?.follows
  return features.has(at) ? at : null
}

export default function ModelsInUse({ settings }) {
  const parts = shownParts(settings)
  return (
    <Box sx={{ ...LIST, mt: SPACE.hair }}>
      {settings.features.map((f) => (
        <Box key={f.id} data-ai-feature={f.id}>
          <FeatureRow title={f.title} effective={settings.effective[f.id]} settings={settings} />
          {parts.filter((p) => featureOf(p, settings) === f.id).map((p) => (
            <Box key={p.id} data-ai-feature={p.id} sx={{ borderTop: 1, borderColor: 'divider' }}>
              <FeatureRow part title={p.title} effective={settings.effective[p.id]} settings={settings} />
            </Box>
          ))}
        </Box>
      ))}
    </Box>
  )
}
