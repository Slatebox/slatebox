// Continue with Microsoft, the browser half: Meteor.loginWithMicrosoft, made the way accounts-github
// makes Meteor.loginWithGithub, over Meteor's oauth package (the server half: server/social-signin/microsoft.js).
import { Meteor } from 'meteor/meteor'
import { Accounts } from 'meteor/accounts-base'
import { OAuth } from 'meteor/oauth'
import { Random } from 'meteor/random'
import { ServiceConfiguration } from 'meteor/service-configuration'
import { microsoftAuthorizeUrl } from '../common/microsoft-signin.mjs'

Accounts.oauth.registerService('microsoft')

function requestCredential(options, credentialRequestCompleteCallback) {
  const config = ServiceConfiguration.configurations.findOne({ service: 'microsoft' })
  if (!config) {
    credentialRequestCompleteCallback?.(new ServiceConfiguration.ConfigError())
    return
  }
  const credentialToken = Random.secret()
  const loginStyle = OAuth._loginStyle('microsoft', config, options) // eslint-disable-line no-underscore-dangle
  const loginUrl = microsoftAuthorizeUrl({
    clientId: config.clientId,
    redirectUri: OAuth._redirectUri('microsoft', config), // eslint-disable-line no-underscore-dangle
    state: OAuth._stateParam(loginStyle, credentialToken, options?.redirectUrl), // eslint-disable-line no-underscore-dangle
    loginHint: options?.loginHint,
  })
  OAuth.launchLogin({ loginService: 'microsoft', loginStyle, loginUrl, credentialRequestCompleteCallback, credentialToken, popupOptions: { width: 520, height: 680 } })
}

Meteor.loginWithMicrosoft = (options, callback) => {
  const done = Accounts.oauth.credentialRequestCompleteHandler(callback)
  requestCredential(options || {}, done)
}
