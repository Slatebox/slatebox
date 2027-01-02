// Continue with Microsoft, the server half: a Meteor OAuth 2 service named 'microsoft' (why ours, and
// what is checked: imports/api/common/microsoft-signin.mjs and ./microsoft-token.mjs). Meteor's oauth package answers
// /_oauth/microsoft and calls this with the code; accounts-oauth's login handler then signs in through
// Accounts.updateOrCreateUserFromExternalService like Google and GitHub (rules: ./meteor.js).
import { Accounts } from 'meteor/accounts-base'
import { OAuth } from 'meteor/oauth'
import { ServiceConfiguration } from 'meteor/service-configuration'
import { MICROSOFT_TOKEN, checkedMicrosoftClaims, microsoftServiceData, microsoftTokenBody } from './microsoft-token.mjs'

Accounts.oauth.registerService('microsoft')

OAuth.registerService('microsoft', 2, null, async (query) => {
  const config = await ServiceConfiguration.configurations.findOneAsync({ service: 'microsoft' })
  if (!config?.clientId || !config.secret) throw new ServiceConfiguration.ConfigError('microsoft')
  let tokens
  try {
    const response = await OAuth._fetch(MICROSOFT_TOKEN, 'POST', {
      headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' },
      body: microsoftTokenBody({ clientId: config.clientId, secret: OAuth.openSecret(config.secret), code: String(query.code || ''), redirectUri: OAuth._redirectUri('microsoft', config) }),
      redirect: 'error',
    })
    tokens = await response.json()
  } catch (error) {
    throw new Error(`Failed to complete the sign-in with Microsoft. ${error?.message || ''}`.trim())
  }
  if (!tokens || tokens.error || typeof tokens.id_token !== 'string') {
    // Microsoft's error code only (never its description, which can echo the request)
    throw new Error(`Failed to complete the sign-in with Microsoft${tokens?.error ? ` (${String(tokens.error).slice(0, 60)})` : ''}.`)
  }
  const claims = checkedMicrosoftClaims(tokens.id_token, { clientId: config.clientId })
  return { serviceData: microsoftServiceData(claims), options: { profile: { name: typeof claims.name === 'string' ? claims.name.slice(0, 200) : '' } } }
})
