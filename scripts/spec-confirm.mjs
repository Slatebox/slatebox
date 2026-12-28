// A spec's made-up person confirms their address, in the database of the app under test: the mail to a .invalid address
// reaches nobody. SLATEBOX_LIVE_MONGO_URL names that database (a local one, or a tunnel on this machine). Nothing to do where
// the server mails no confirmations: it asks nobody for one.
import { createRequire } from 'node:module'
import { expect } from '@playwright/test'
import { findDriver } from './rooms-mongo.mjs'

export async function confirmAddress({ page, id, email }) {
  if (!await page.evaluate(() => window.Meteor.callAsync('users.verificationMailAvailable'))) return
  const url = process.env.SLATEBOX_LIVE_MONGO_URL || ''
  if (!/^mongodb:\/\/(127\.0\.0\.1|localhost):/.test(url)) throw new Error('This server asks people to confirm their address: name its database on this machine in SLATEBOX_LIVE_MONGO_URL.')
  if (!/@[a-z0-9.-]+\.invalid$/i.test(email)) throw new Error('a made-up address only')
  const { MongoClient } = createRequire(import.meta.url)(findDriver())
  const client = await new MongoClient(url, { directConnection: true }).connect()
  try {
    const { matchedCount } = await client.db().collection('users').updateOne({ _id: id, 'emails.address': email }, { $set: { 'emails.$.verified': true } })
    expect(matchedCount, 'the account is in this database').toBe(1)
  } finally { await client.close() }
}
