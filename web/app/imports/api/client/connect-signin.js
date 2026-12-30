// Connect Google / GitHub / Microsoft to the signed-in account, in the browser (why and how:
// imports/api/common/signin-methods.mjs; the card: imports/ui/components/profile/ConnectedSignIns.jsx).
//
// This never signs in. It asks the server for a connection request (signInMethods.start), sends the
// provider that request's token as the OAuth state, and hands the server the secret the provider's return
// page leaves (signInMethods.finish). It never calls Meteor.loginWith<Service>, OAuth.launchLogin or
// OAuth.saveDataForRedirect: those end in Meteor's login, which switches accounts or makes a new one.
import { Meteor } from 'meteor/meteor'
import { Accounts } from 'meteor/accounts-base'
import { OAuth } from 'meteor/oauth'
import { ServiceConfiguration } from 'meteor/service-configuration'
import CONSTANTS from '../common/constants'
import { CONNECT_RETURN, authorizeUrlFor, rememberConnect, takeConnect } from '../common/signin-methods.mjs'
import { chooseLoginStyle, inAppBrowser, isSocialService } from '../common/social-signin-page.mjs'
import { rememberLoginReturn } from '../common/login-return.mjs'

const M = CONSTANTS.methods.signInMethods
const POPUP = { google: [520, 640], github: [900, 640], microsoft: [520, 680] }

const session = () => { try { return window.sessionStorage } catch { return null } }
const standalone = () => { try { return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true } catch { return false } }
const touchPhone = () => { try { return window.matchMedia('(pointer: coarse)').matches && Math.min(window.screen.width, window.screen.height) < 820 } catch { return false } }

export const listSignInMethods = () => Meteor.callAsync(M.list)
export const disconnectProvider = (service) => Meteor.callAsync(M.disconnect, { service })
export const mergeEmptyAccount = (token) => Meteor.callAsync(M.merge, { token })

/** "Confirm it's you" with the account's password. */
export const confirmWithPassword = (password) => Meteor.callAsync(M.confirm, { password: Accounts._hashPassword(password) }) // eslint-disable-line no-underscore-dangle

/** "Confirm it's you" by an emailed sign-in link that comes back to Profile › Sign-in. */
export function emailConfirmLink(email) {
  try { rememberLoginReturn(window.localStorage, CONNECT_RETURN, Date.now()) } catch { /* storage blocked: the link still signs in */ }
  return Meteor.callAsync(CONSTANTS.methods.users.generateSpecialUseLoginToken, { email })
}

function openPopup(service) {
  const [width, height] = POPUP[service] || [600, 640]
  const left = (window.screenX ?? window.screenLeft ?? 0) + ((window.outerWidth || 1024) - width) / 2
  const top = (window.screenY ?? window.screenTop ?? 0) + ((window.outerHeight || 768) - height) / 2
  const popup = window.open('about:blank', `Connect_${service}_${Date.now()}`, `width=${width},height=${height},left=${left},top=${top},scrollbars=yes`)
  if (!popup || popup.closed) {
    const error = new Error('blocked')
    error.blocked = true
    throw error
  }
  return popup
}

const closed = (popup) => new Promise((resolve) => {
  const timer = setInterval(() => {
    let done = false
    try { done = popup.closed || popup.closed === undefined } catch { return }
    if (done) {
      clearInterval(timer)
      resolve()
    }
  }, 150)
})

/**
 * Connect a provider. Call it straight from the person's click: on a computer the provider's window opens
 * before anything is awaited (a popup blocker allows only that). A phone, an installed app or an app's own
 * browser goes to the provider and comes back to Profile › Sign-in (finishConnectAfterRedirect).
 * Resolves the server's answer ({ status: 'connected' | 'already' | 'merge-offer', ... , token }) or
 * { status: 'closed' } when the window closed first.
 */
export const connectProvider = (provider, { phone = false } = {}) => askProvider(provider, {
  phone,
  start: (service, style) => Meteor.callAsync(M.start, { service, style }),
  back: CONNECT_RETURN,
  remember: (entry) => rememberConnect(session(), entry),
  finish: (token, secret) => Meteor.callAsync(M.finish, { token, secret }),
})

// The provider's own sign-in for a request of ours: started by `start`, answered to `finish`; a redirect comes back to `back`.
async function askProvider(provider, { phone = false, start, back, remember, finish }) {
  const service = provider?.service
  if (!isSocialService(service)) throw new Error('unknown provider')
  const style = chooseLoginStyle(provider.loginStyle, { phone: phone || touchPhone(), standalone: standalone(), inAppBrowser: inAppBrowser(navigator.userAgent) })
  const popup = style === 'popup' ? openPopup(service) : null
  let token
  try {
    ({ token } = await start(service, style))
  } catch (error) {
    popup?.close()
    throw error
  }
  const config = ServiceConfiguration.configurations.findOne({ service })
  if (!config?.clientId) {
    popup?.close()
    throw new Meteor.Error('not-configured', 'That sign-in method is not set up on this server.')
  }
  /* eslint-disable no-underscore-dangle */
  const state = OAuth._stateParam(style, token, style === 'redirect' ? Meteor.absoluteUrl(back.slice(1)) : undefined)
  const url = authorizeUrlFor(service, { clientId: config.clientId, redirectUri: OAuth._redirectUri(service, config), state })
  if (style === 'redirect') {
    remember({ service, token })
    window.location.assign(url)
    // the page leaves; the one it comes back to finishes
    return new Promise(() => {})
  }
  popup.location.href = url
  await closed(popup)
  const secret = OAuth._retrieveCredentialSecret(token)
  /* eslint-enable no-underscore-dangle */
  if (!secret) return { status: 'closed', service }
  return { ...(await finish(token, secret)), token }
}

const PROOF_KEY = 'slatebox.addressProof'
const proveLink = (link, token, secret) => Meteor.callAsync(CONSTANTS.methods.confirmAddress.confirm, { ...link, proof: { provider: { token, secret } } })

/** On the page of an emailed link ({ kind, token }): a provider that is on its account shows the account is yours. */
export const proveWithProvider = (service, link, back) => askProvider(ServiceConfiguration.configurations.findOne({ service }) || { service }, {
  start: (name, style) => Meteor.callAsync(CONSTANTS.methods.confirmAddress.startProvider, { ...link, service: name, style }),
  back,
  remember: ({ token }) => { try { session()?.setItem(PROOF_KEY, JSON.stringify({ token, link })) } catch { /* storage blocked: the page asks again */ } },
  finish: (token, secret) => proveLink(link, token, secret),
})

/** Back on that page from a provider by redirect: the answer to give for this link, or null when there is none. */
export async function finishProofAfterRedirect(link) {
  let pending = null
  try {
    pending = JSON.parse(session()?.getItem(PROOF_KEY) || 'null')
    session()?.removeItem(PROOF_KEY)
  } catch { return null }
  if (!pending?.token || pending.link?.token !== link.token) return null
  const secret = takeSecret(pending.token)
  return secret ? proveLink(link, pending.token, secret) : null
}

function takeSecret(token) {
  try {
    const key = OAuth._storageTokenPrefix + token // eslint-disable-line no-underscore-dangle
    const secret = window.sessionStorage.getItem(key)
    window.sessionStorage.removeItem(key)
    return secret
  } catch { return null }
}

/** Back from a provider by redirect: finish the connection this tab started, or null when there is none. */
export async function finishConnectAfterRedirect() {
  const pending = takeConnect(session())
  if (!pending) return null
  const secret = takeSecret(pending.token)
  if (!secret) return { status: 'closed', service: pending.service }
  return { ...(await Meteor.callAsync(M.finish, { token: pending.token, secret })), token: pending.token, service: pending.service }
}
