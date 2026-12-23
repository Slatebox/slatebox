import { Meteor } from 'meteor/meteor'
import { Mongo } from 'meteor/mongo'
import { Email } from 'meteor/email'
import { WebApp } from 'meteor/webapp'
import { DDPRateLimiter } from 'meteor/ddp-rate-limiter'
import { Slates, SlatePresentations } from '../../imports/api/common/models'
import { privacySignalFromHeaders } from '../../imports/api/common/privacy-signal.mjs'
import { isStaff } from '../metering/staff.mjs'
import { infographicsOn } from '../../imports/api/common/infographics/flag.mjs'
import { SLATE_SOURCE_LIMITS } from '../learn/slate-source.mjs'
import { allowedAccount, featureInterest } from './series.mjs'
import { makeTips } from './worker.mjs'
import { origin } from './mail.mjs'

const rows = new Mongo.Collection('personalizedTips').rawCollection()
const slates = Slates.rawCollection()
const config = Meteor.settings.personalizedTips || {}

export function installTips({ on, people, agentSlateRows, signupKeysOf, io }) {
  // Private configuration. A checkout, self-host or test deployment cannot enable this by accident.
  const configured = config.enabled === true && typeof config.postalAddress === 'string' && config.postalAddress.trim() &&
    signupKeysOf({ emails: [{ address: 'check@example.com' }] }).length
  const live = () => !!(configured && on() &&
    Meteor.absoluteUrl() === origin + '/' && (process.env.MAIL_URL || Meteor.settings.mailGun?.server))
  if (on()) Meteor.settings.public.personalizedTips = live()

  const available = key => key !== 'infographic' || infographicsOn(process.env, Meteor.settings)
  const tips = makeTips({
    available,
    rows, live, address: config.postalAddress,
    async account(id) {
      const user = await Meteor.users.rawCollection().findOne({ _id: id }, { projection: {
        isAnonymous: 1, emails: 1, isDisabled: 1, 'classroom.student': 1, 'firstTouch.probe': 1,
      } })
      if (!allowedAccount(user)) return null
      const { meterSettings } = await import('../metering/meteor')
      if (isStaff(user, (await meterSettings()).staffDomains)) return null
      const person = await people.findOne({ _id: id, probe: { $ne: true }, 'steps.signup': { $exists: true } }, { projection: { _id: 1 } })
      const [identity] = signupKeysOf({ emails: user.emails.slice(0, 1) })
      return person && identity ? { identity, to: user.emails[0].address } : null
    },
    async state(userId) {
      const [state, boards, deck] = await Promise.all([
        io.state(userId),
        slates.find({ userId, 'nodes.0': { $exists: true }, shareId: { $type: 'string' } },
          { projection: { _id: 1 } }).sort({ created: -1 }).limit(20).toArray(),
        SlatePresentations.rawCollection().findOne({ userId }, { projection: { _id: 1 } }),
      ])
      const ids = boards.map(b => b._id)
      const agents = await agentSlateRows.find({ _id: { $in: ids }, made: { $exists: true } },
        { projection: { ownerAt: 1 } }).toArray()
      const unopened = ids.find(id => agents.some(a => a._id === id && !a.ownerAt))
      const opened = ids.find(id => agents.some(a => a._id === id && a.ownerAt))
      const person = await people.findOne({ _id: userId }, { projection: { steps: 1 } })
      const interest = featureInterest(person?.steps)
      const canMakeGraphic = available('infographic') &&
        !await slates.findOne({ userId, 'options.infographic.v': 2 }, { projection: { _id: 1 } })
      let courseSlate = null
      if (ids.length && (interest.courseInterest || state?.share || deck)) {
        const existing = await Slates.rawDatabase().collection('courseDrafts').findOne(
          { userId, expiresAt: { $gt: new Date() }, stage: { $ne: 'failed' } }, { projection: { _id: 1 } })
        if (!existing) {
          const { publicCourseCaps } = await import('../learn/public-caps-meteor')
          const today = await publicCourseCaps.today(userId)
          if (!today.busy && today.buildsLeft !== 0 && (await publicCourseCaps.resourceAccess({ userId })).ok) {
            const source = await slates.findOne({
              userId, _id: { $in: ids }, 'nodes.2': { $exists: true }, [`nodes.${SLATE_SOURCE_LIMITS.slateNotes}`]: { $exists: false },
              'options.learn.compiled': { $ne: true }, shareId: /^[A-Za-z0-9_-]{1,64}$/,
            }, { projection: { _id: 1 }, sort: { created: -1 } })
            courseSlate = source?._id
          }
        }
      }
      return { ...interest, courseSlate, canMakeGraphic, unopened, opened, slate: opened || ids[0], edited: state?.activated, shared: state?.share, presented: !!deck }
    },
    async owned(userId, _id) {
      const slate = await slates.findOne({ _id, userId }, { projection: { shareId: 1 } })
      return slate?.shareId
    },
    send: (to, mail) => Email.sendAsync({ from: Meteor.settings.mailFrom || 'Slatebox <info@slatebox.com>', to, ...mail }),
  })

  Meteor.methods({
    async 'tips.preference'(value) {
      if (!this.userId || !on() || (value !== undefined && typeof value !== 'boolean')) return null
      if (value !== false && privacySignalFromHeaders(this.connection?.httpHeaders)) return null
      return tips.preference(this.userId, value)
    },
    async 'tips.follow'(link, record) {
      if (!this.userId || !on()) return null
      return tips.follow(this.userId, link, record === true && !privacySignalFromHeaders(this.connection?.httpHeaders))
    },
  })
  for (const name of ['tips.preference', 'tips.follow']) {
    DDPRateLimiter.addRule({ type: 'method', name, connectionId: () => true }, 15, 60000)
  }

  // GET is safe for email security scanners. The form and one-click mail clients POST.
  const handlers = WebApp.handlers || WebApp.connectHandlers
  handlers.use('/tips-off', async (req, res) => {
    const code = /^\/([a-f0-9]{48})$/.exec(req.url)?.[1]
    if (!code || !['GET', 'POST'].includes(req.method)) { res.statusCode = 404; return res.end() }
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('Content-Type', 'text/html; charset=utf-8')
    const post = req.method === 'POST'
    if (post) {
      try { await tips.unsubscribe(code) } catch { res.statusCode = 503; return res.end('Please try again.') }
    }
    return res.end(`<!doctype html><meta name="viewport" content="width=device-width"><title>Slatebox tips</title>
      <main style="font:18px sans-serif;max-width:420px;margin:12vh auto;padding:24px;color:#174d40">
      <h1>Slatebox tips</h1>${post ? 'You won’t receive further emails from this series.' :
      '<form method="post"><button style="font:inherit;padding:12px">Unsubscribe from tips</button></form>'}
      <p>Account and security emails stay on.</p></main>`)
  })

  Meteor.startup(async () => {
    if (!on()) return
    await rows.createIndex({ expires: 1 }, { expireAfterSeconds: 0 })
    await rows.createIndex({ remove: 1 }, { unique: true })
    await rows.createIndex({ start: 1 })
    await rows.createIndex({ due: 1 }, { sparse: true })
    if (live()) Meteor.setInterval(() => tips.tick().catch(() => console.warn('Slatebox tips scheduler unavailable')), 15 * 60000)
  })
  return { ...tips, live }
}
