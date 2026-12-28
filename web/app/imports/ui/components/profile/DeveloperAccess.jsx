/* eslint-disable no-underscore-dangle */
import React from 'react'
import { useReleaseHold } from '../../../api/client/release-hold.mjs'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import { useSearchParams } from '../../router'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import IconButton from '@mui/material/IconButton'
import List from '@mui/material/List'
import ListItem from '@mui/material/ListItem'
import ListItemText from '@mui/material/ListItemText'
import TextField from '@mui/material/TextField'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import Alert from '@mui/material/Alert'
import ContentCopyIcon from '@mui/icons-material/ContentCopy'
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline'
import CONSTANTS from '../../../api/common/constants'
import { callForTeam } from '../../common/page-team'
import { agentLabel, firstNameOf } from '../../../api/common/agent-label.mjs'
import { missingAccessText, noTeamText, permissionLabel, tokenPermissions } from '../../../api/common/token-permissions.mjs'
import { CLAUDE_CONNECTOR_DIRECTORY, isSlateboxCloud } from '../../../api/common/mcp-install-links.mjs'
import { disconnectForgets } from '../../../api/common/disconnect-app.mjs'
import DisconnectAppDialog from './DisconnectAppDialog'
import { AccountActions, AccountNote, AccountPanel, AccountSection, FinePrint, MONO, SPACE } from '../../common/AccountLayout'

// commands to copy: one quiet monospace block, scrolling sideways on a phone instead of widening the page
const codeBlock = { m: 0, px: SPACE.group, py: SPACE.text, bgcolor: 'action.hover', borderRadius: 1, overflowX: 'auto', fontFamily: MONO, fontSize: 13, lineHeight: 1.6 }


function formatDate(value) {
  return value ? new Date(value).toLocaleString() : 'Never'
}

export default function DeveloperAccess() {
  const [tokens, setTokens] = React.useState([])
  // The permissions a token may hold on this server (apiTokens.list scopes): a server without the
  // enterprise code has no recipes or Live, so their permissions are not offered.
  const [offered, setOffered] = React.useState(null)
  const [name, setName] = React.useState('Codex and Claude')
  const [scopes, setScopes] = React.useState(['slates:read', 'slates:write'])
  const [newToken, setNewToken] = React.useState('')
  useReleaseHold(newToken) // (shown once)
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState('')
  // The page is long, and its buttons are far below the line that says why one was refused.
  const errorAt = React.useRef(null)
  React.useEffect(() => { if (error) errorAt.current?.scrollIntoView?.({ block: 'center' }) }, [error])
  // What this instance says about itself: the same document GET /api/v1/instance serves.
  const [instance, setInstance] = React.useState(null)
  // Whether a disconnect also removes what the app left: only then is there something to ask first.
  const forgets = disconnectForgets()
  // The connected app the Disconnect dialog asks about.
  const [leaving, setLeaving] = React.useState(null)
  // Connected apps that lack a default permission, or were connected in no team (oauth.needsAccess): id → { missing, team }.
  const [needs, setNeeds] = React.useState({})
  // ?update=<connection>&allow=<scope>: the link a refusal handed the agent (registry lacksScopeText).
  // ?updated=<connection>: back from the consent page after Allow.
  const [query, setQuery] = useSearchParams()
  const updateId = query.get('update') || ''
  const allowScope = query.get('allow') || ''
  const updated = Boolean(query.get('updated'))
  // The link waits for a signed-in account: a guest, or a sign-in still resuming, would be refused and lose it.
  const member = useTracker(() => Boolean(Meteor.userId() && Meteor.user() && !Meteor.user().isAnonymous && !Meteor.loggingIn()), [])

  React.useEffect(() => {
    Meteor.callAsync(CONSTANTS.methods.instance.describe)
      .then(setInstance)
      .catch((requestError) => setError(requestError.reason || requestError.message))
  }, [])

  const load = React.useCallback(async () => {
    try {
      const listed = await Meteor.callAsync(CONSTANTS.methods.apiTokens.list)
      setTokens(listed.tokens)
      if (Array.isArray(listed.scopes)) setOffered(listed.scopes)
    } catch (requestError) {
      setError(requestError.reason || requestError.message)
    }
  }, [])

  React.useEffect(() => {
    load()
  }, [load])

  React.useEffect(() => {
    Meteor.callAsync(CONSTANTS.methods.oauth.needsAccess)
      .then((list) => setNeeds(Object.fromEntries((list || []).map((item) => [item.id, item]))))
      .catch(() => setNeeds({}))
  }, [])

  // "Update access": the consent page for the permissions the app lacks, or for the team its row names. Nothing changes
  // until the person allows.
  const updateAccess = React.useCallback(async (connectionId, scopesAsked, teamId) => {
    setBusy(true)
    setError('')
    try {
      const { consentPath } = await Meteor.callAsync(CONSTANTS.methods.oauth.updateAccess, { connectionId, ...(scopesAsked && { scopes: scopesAsked }), ...(teamId && { teamId }) })
      window.location.assign(consentPath)
    } catch (requestError) {
      setError(requestError.reason || requestError.message)
      setBusy(false)
    }
  }, [])

  // Arrived from the link an agent passed on: go straight to the consent page for what it asked.
  // The link leaves the address first, so Back from the consent page does not start it again.
  React.useEffect(() => {
    if (!updateId || !member) return
    setQuery({ tab: 'developer' }, { replace: true })
    updateAccess(updateId, allowScope ? [allowScope] : undefined)
  }, [updateId, allowScope, member, updateAccess, setQuery])

  const createToken = async () => {
    setBusy(true)
    setError('')
    try {
      // the token acts for the team this page shows
      const created = await callForTeam(CONSTANTS.methods.apiTokens.create, { name, scopes })
      setScopes(['slates:read', 'slates:write'])
      setNewToken(created.token)
      await load()
    } catch (requestError) {
      setError(requestError.reason || requestError.message)
    } finally {
      setBusy(false)
    }
  }

  // Apps that signed in (OAuth) are listed apart from the tokens made here. An app's connection
  // that lapsed (thirty days unused) is not listed.
  const apps = tokens.filter((token) => token.kind === 'oauth' && !token.revokedAt && token.refreshExpiresAt > Date.now())
  const personal = tokens.filter((token) => token.kind !== 'oauth')

  const revoke = async (tokenId) => {
    setBusy(true)
    setError('')
    try {
      await Meteor.callAsync(CONSTANTS.methods.apiTokens.revoke, { tokenId })
      await load()
    } catch (requestError) {
      setError(requestError.reason || requestError.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <AccountPanel>
      <AccountSection title="Developer access">
      <Typography>
        Use one token for the Slatebox API and MCP server. Tokens inherit your
        slate permissions and can be revoked here at any time.
      </Typography>

      {error && (
        <Alert ref={errorAt} severity="error">
          {error}
        </Alert>
      )}

      <Box sx={{ display: 'grid', gap: SPACE.group, justifyItems: 'start', pt: SPACE.tight }}>
        <TextField
          label="Token name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          disabled={busy}
          sx={{ width: '100%', maxWidth: 480 }}
        />
        <Box component="fieldset" disabled={busy} sx={{ border: 0, m: 0, p: 0, display: 'grid', gap: SPACE.hair }}>
          <Typography component="legend" variant="subtitle2" sx={{ mb: SPACE.tight }}>Token permissions</Typography>
          {tokenPermissions.filter(({ scope }) => !offered || offered.includes(scope)).map(({ scope, label }) => (
            <label key={scope}>
              <input type="checkbox" checked={scopes.includes(scope)}
                onChange={event => {
                  const checked = event.target.checked
                  setScopes(current => checked ? [...current, scope] : current.filter(item => item !== scope))
                }} />{' '}{label}
            </label>
          ))}
        </Box>
        <AccountActions>
          <Button
            variant="contained"
            onClick={createToken}
            disabled={busy || !name.trim() || !scopes.length}
          >
            Create token
          </Button>
        </AccountActions>
      </Box>

      {newToken && (
        <AccountNote role="status" aria-live="polite">
          <Typography variant="subtitle2">Copy this token now</Typography>
          <FinePrint>
            For security, Slatebox will not show the complete token again.
          </FinePrint>
          <TextField
            fullWidth
            value={newToken}
            sx={{ mt: SPACE.text }}
            slotProps={{
              input: {
                readOnly: true,
                endAdornment: (
                  <Tooltip title="Copy token">
                    <IconButton
                      onClick={() => navigator.clipboard.writeText(newToken)}
                    >
                      <ContentCopyIcon />
                    </IconButton>
                  </Tooltip>
                ),
              },
            }}
          />
        </AccountNote>
      )}
      </AccountSection>

      {instance && (
        <>
          <AccountSection title="This instance">
          <Box component="dl" data-testid="instance-description"
            sx={{ display: 'grid', gridTemplateColumns: 'max-content 1fr', columnGap: SPACE.block, rowGap: SPACE.tight, m: 0, '& dt': { color: 'text.secondary' }, '& dd': { m: 0, overflowWrap: 'anywhere' } }}>
            <dt>Name</dt><dd>{instance.instance.name}</dd>
            <dt>API address</dt><dd><code>{instance.api.base}</code></dd>
            <dt>Contract version</dt><dd>{instance.contract.version}</dd>
            <dt>Instance id</dt><dd><code>{instance.instance.id}</code></dd>
          </Box>
          </AccountSection>

          <AccountSection title="Connect Codex or Claude">
          {isSlateboxCloud(instance.connect.hosted) ? (
            <Typography data-claude-directory="">
              In Claude, find Slatebox in{' '}
              <a href={CLAUDE_CONNECTOR_DIRECTORY} target="_blank" rel="noopener noreferrer">Claude’s connector directory</a>{' '}
              (Settings, then Connectors) and choose Connect. In ChatGPT or any other MCP app that signs in, or for every
              tool in Claude, add <code>{instance.connect.hosted}</code> as a custom connector. The app sends you here to
              sign in and choose what it may do; no token to copy.
            </Typography>
          ) : (
            <Typography>
              In Claude, ChatGPT or any MCP app that signs in, add <code>{instance.connect.hosted}</code> as
              a custom connector. The app sends you here to sign in and choose what it may do; no token to copy.
            </Typography>
          )}
          <Typography>
            Or, on your computer,{' '}
            <a href={instance.connect.guide}>install the CLI and MCP tools</a>,
            then set <code>SLATEBOX_API_TOKEN</code> in your agent’s environment and launch the local server.
          </Typography>
          <Typography component="pre" sx={codeBlock}>
            {instance.connect.mcp}
          </Typography>
          </AccountSection>

          <AccountSection title="Your agent on a slate">
          <Typography>
            When a script saves to a slate, everyone who can open it sees a pointer named
            “{agentLabel(firstNameOf(Meteor.user()))}” move to what it changed. A script can show its plan
            with <code>slatebox.presence.plan</code> and tick steps with <code>slatebox.presence.step</code>.
            On a workshop, <code>workshop_edits</code> makes the same edits people make, by the same rules;
            an agent is told to ask you before it removes anything.
          </Typography>
          </AccountSection>

          <AccountSection title="HTTP API">
          <Typography>
            Read a slate summary or apply the same validated operation plan over
            HTTP. Send <code>&quot;mode&quot;:&quot;preview&quot;</code> first and an{' '}
            <code>Idempotency-Key</code> when saving. Every route is described at{' '}
            <code>{instance.api.openapi}</code>, and{' '}
            <code>{`${instance.api.base}/instance`}</code> describes this instance.
          </Typography>
          <Typography
            component="pre"
            sx={codeBlock}
          >
            {`curl -H "Authorization: Bearer <token>" \\
  "${instance.api.base}/slates/<share-id>"`}
          </Typography>
          <Typography
            component="pre"
            sx={codeBlock}
          >
            {`curl -X POST \\
  -H "Authorization: Bearer <token>" \\
  -H "Content-Type: application/json" \\
  -H "Idempotency-Key: <unique-request-id>" \\
  -d '{"mode":"preview","expectedRevision":<revision>,"userMessage":"Add a triangle","plan":{"message":"Done — I added a triangle.","operations":[{"kind":"add_nodes","count":1,"shape":"triangle"}]}}' \\
  "${instance.api.base}/slates/<share-id>/operations"`}
          </Typography>
          </AccountSection>
        </>
      )}

      <AccountSection title="Connected apps">
      <FinePrint>
        Apps you allowed when they asked to sign in. Each acts as you with the permissions you
        chose{forgets
          ? '. Disconnect one and its next request is refused, and what Slatebox kept only because of it is removed.'
          : '; disconnect one and its next request is refused.'}
      </FinePrint>
      {updated && <Alert severity="success">Access updated. Ask your agent to try again.</Alert>}
      {apps.filter((token) => needs[token._id]?.missing.length).map((token) => (
        <Alert
          key={`needs-${token._id}`}
          severity="info"
          action={(
            <Button color="inherit" size="small" onClick={() => updateAccess(token._id)} disabled={busy}>
              Update access
            </Button>
          )}
        >
          {missingAccessText(token.name, needs[token._id].missing)}
        </Alert>
      ))}
      {apps.filter((token) => needs[token._id]?.team).map((token) => {
        const { team } = needs[token._id]
        return (
          <Alert key={`team-${token._id}`} severity="info" data-app-without-team={token._id}>
            {noTeamText(token.name, team)}
            {!team.why && (
              // under the words, not beside them: a team's name may be long
              <Button variant="outlined" size="small" onClick={() => updateAccess(token._id, undefined, team.id)} disabled={busy}
                sx={{ display: 'block', mt: SPACE.text, textAlign: 'left', overflowWrap: 'anywhere' }}>
                {`Allow for ${team.name || 'your team'}`}
              </Button>
            )}
          </Alert>
        )
      })}
      <List disablePadding>
        {apps.map((token) => (
          <ListItem
            key={token._id}
            divider
            disableGutters
            secondaryAction={
              !token.revokedAt && (
                <Button size="small" color="error" onClick={() => (forgets ? setLeaving(token) : revoke(token._id))} disabled={busy}>
                  Disconnect
                </Button>
              )
            }
          >
            <ListItemText
              primary={token.name}
              secondary={`${token.scopes.map(permissionLabel).join(' · ')} · Connected ${formatDate(token.createdAt)} · Last used: ${formatDate(
                token.lastUsedAt
              )}${token.revokedAt ? ` · Disconnected ${formatDate(token.revokedAt)}` : ''}`}
            />
          </ListItem>
        ))}
        {!apps.length && (
          <ListItem disableGutters>
            <ListItemText primary="No connected apps." />
          </ListItem>
        )}
      </List>
      <DisconnectAppDialog
        app={leaving}
        busy={busy}
        onCancel={() => setLeaving(null)}
        onDisconnect={async () => { await revoke(leaving._id); setLeaving(null) }}
      />
      </AccountSection>

      <AccountSection title="Active tokens">
      <List disablePadding>
        {personal.map((token) => (
          <ListItem
            key={token._id}
            divider
            disableGutters
            secondaryAction={
              !token.revokedAt && (
                <Tooltip title="Revoke token">
                  <IconButton
                    onClick={() => revoke(token._id)}
                    disabled={busy}
                    color="error"
                  >
                    <DeleteOutlineIcon />
                  </IconButton>
                </Tooltip>
              )
            }
          >
            <ListItemText
              primary={`${token.name} · sbx_${token.prefix}_…`}
              secondary={`Scopes: ${token.scopes.join(', ')} · Last used: ${formatDate(
                token.lastUsedAt
              )}${token.revokedAt ? ` · Revoked ${formatDate(token.revokedAt)}` : ''}`}
            />
          </ListItem>
        ))}
        {!personal.length && (
          <ListItem disableGutters>
            <ListItemText primary="No API tokens yet." />
          </ListItem>
        )}
      </List>
      </AccountSection>
    </AccountPanel>
  )
}
