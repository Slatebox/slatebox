// Whether this server sends mail. A file of its own, so asking it doesn't load the whole description of the instance (meteor.js).
import { Meteor } from 'meteor/meteor'
import { Email } from 'meteor/email'

const { settings } = Meteor

export function enrollmentMailAvailable() {
  return Boolean(process.env.MAIL_URL?.trim() || settings.packages?.email?.service || Email.customTransport)
}

// Cloud always sends mail; a self-hosted instance only once its operator configured it.
export function verificationMailAvailable() {
  return settings.public.env !== 'selfhost' || enrollmentMailAvailable()
}
