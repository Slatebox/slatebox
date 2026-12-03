// Google Classroom in the browser: Google's consent for one job at a time (a Google Identity Services
// code client: popup, redirect_uri "postmessage", offline), the one-time code handed to
// classroom.connect, and the small hook the Classroom page and the Share dialog read the connection
// through. Google's script (accounts.google.com/gsi/client) loads only when a Classroom control shows.
// The consent must start inside a click, so the browser allows Google's window.
import React from 'react'
import { Meteor } from 'meteor/meteor'

// What a refused consent says: an Error carrying the plain message.
const plain = (message) => Object.assign(new Error(message), { message })

const GIS = 'https://accounts.google.com/gsi/client'
let loading = null
export function preloadClassroom() {
  if (loading) return loading
  loading = new Promise((resolve, reject) => {
    if (window.google?.accounts?.oauth2) {
      resolve()
      return
    }
    const tag = document.createElement('script')
    tag.src = GIS
    tag.async = true
    tag.onload = () => resolve()
    tag.onerror = () => {
      loading = null
      reject(new Error('Google could not be reached. Check your connection and try again.'))
    }
    document.head.appendChild(tag)
  })
  return loading
}

/**
 * Asks Google for what one job needs (status.consent[capability]) and finishes on the server.
 * → classroom.connect's answer, or throws { message }.
 */
export function consentFor(status, capability) {
  const scopes = status?.consent?.[capability] || []
  if (!status?.clientId || !scopes.length) return Promise.reject(plain('Google Classroom is not set up on this server.'))
  if (!window.google?.accounts?.oauth2) return Promise.reject(plain('Google is still loading. Try again in a moment.'))
  return new Promise((resolve, reject) => {
    const client = window.google.accounts.oauth2.initCodeClient({
      client_id: status.clientId,
      scope: scopes.join(' '),
      ux_mode: 'popup',
      access_type: 'offline',
      prompt: 'consent',
      include_granted_scopes: false,
      callback: (answer) => {
        if (!answer?.code) {
          reject(plain('Google sign-in was canceled.'))
          return
        }
        Meteor.callAsync('classroom.connect', { code: answer.code, capability }).then(resolve, (error) => reject(plain(error.reason || error.message)))
      },
      error_callback: (problem) => reject(plain(problem?.type === 'popup_failed_to_open' ? 'Your browser blocked Google\'s window. Allow pop-ups for Slatebox, then try again.' : 'Google sign-in was canceled.')),
    })
    client.requestCode()
  })
}

/**
 * The person's Classroom connection: { status, loaded, refusal, refresh, ensure(capability) }. status is null while it
 * loads and stays null where Classroom is not offered (a guest, a student, a server without it), so a
 * control that reads it shows nothing. ensure asks Google first when the job needs more, inside the click.
 */
export function useClassroom({ enabled = true } = {}) {
  const [status, setStatus] = React.useState(null)
  // loaded: the first answer came; refusal: why Classroom is not offered to this person (a student), else ''
  const [loaded, setLoaded] = React.useState(false)
  const [refusal, setRefusal] = React.useState('')
  const refresh = React.useCallback(async () => {
    try {
      const next = await Meteor.callAsync('classroom.status', {})
      setStatus(next?.available ? next : null)
      setRefusal('')
      if (next?.available) preloadClassroom().catch(() => {})
      return next
    } catch (error) {
      setStatus(null)
      setRefusal(error?.error === 'forbidden' ? error.reason || '' : '')
      return null
    } finally {
      setLoaded(true)
    }
  }, [])
  React.useEffect(() => {
    if (enabled) refresh()
  }, [enabled, refresh])
  const ensure = React.useCallback(async (capability) => {
    if (status?.capabilities?.[capability]) return status
    await consentFor(status, capability)
    return refresh()
  }, [status, refresh])
  return { status, loaded, refusal, refresh, ensure }
}
