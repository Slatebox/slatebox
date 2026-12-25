import { Meteor } from 'meteor/meteor'
import { Mongo, MongoInternals } from 'meteor/mongo'
import { Email } from 'meteor/email'
import { WebApp } from 'meteor/webapp'
import { DDPRateLimiter } from 'meteor/ddp-rate-limiter'
import { namePart } from '../../imports/api/common/person-name.mjs'
import { microsoftImportOn } from '../../imports/api/common/microsoft-import/flag.mjs'
import { libraryRecipes } from '../library/recipe-hooks.mjs'
import { preferences, memberInterests } from './interests.mjs'
import { RECIPES, recipeItems, recipeSignals, recipeAvailable } from './recipes.mjs'
import CONSTANTS from '../../imports/api/common/constants'
import { LibraryItems, Permissions, Slates, SlatePresentations } from '../../imports/api/common/models'
import { privacySignalFromHeaders } from '../../imports/api/common/privacy-signal.mjs'
import { isStaff } from '../metering/staff.mjs'
import { infographicsOn } from '../../imports/api/common/infographics/flag.mjs'
import { SLATE_SOURCE_LIMITS } from '../learn/slate-source.mjs'
import { engagementHandler } from './engagement.mjs'
import { signupInvitations } from './signup.mjs'
import { CARDS, campaignCards, allowedAccount, canRequestTips, featureInterest } from './series.mjs'
import { FEATURES } from './features.mjs'
import { considerCourse, sampleActivities, sampleTip } from './selection.mjs'
import { catalog, decorate } from './catalog.mjs'
import { libraryPage } from '../../imports/api/common/emailLibraryRows.mjs'
import { productOn, STUDIO, visualState } from './visuals.mjs'
import { artId, studioMedia } from './studio-art.mjs'
import { onDeckSaved, onLiftSaved } from './deck.mjs'
import { makeWelcome, renderWelcome } from './welcome.mjs'
import { makeTips } from './worker.mjs'
import { unsubscribeHandler } from './unsubscribe.mjs'
import { createUnsubscribeCodes } from './unsubscribe-code.mjs'
import { loadMasterKey } from '../metering/vault.mjs'
import { unfinishedCourse, reminderDetails, reminderCourses } from './course-reminder.mjs'
import { renderReminder, renderTip, sender } from './mail.mjs'
import { mailReady, requireMailAdmin } from '../email/outbox-meteor'
import { snapshot } from '../email/outbox.mjs'

const rows = new Mongo.Collection('personalizedTips').rawCollection()
const slates = Slates.rawCollection()
const library = new Mongo.Collection('tipFeatureCatalog').rawCollection()
const controls = new Mongo.Collection('tipCampaignSettings').rawCollection()

export function installTips({ on, people, signups, agentSlateRows, signupKeysOf, io }) {
  // Only an explicit administrator action can activate this campaign. No implicit
  // enrollment of existing members or signups. Check the shared switch again before SMTP.
  let config = {}
  let published = new Set()
  const media = studioMedia(library, () => on() && productOn('studio'))
  const refresh = async () => {
    const [settings, items] = await Promise.all([
      controls.findOne({ _id: 'visual-v1' }),
      LibraryItems.rawCollection().find({ _id: { $in: recipeItems }, origin:'builtin',
        status:'published', publishedVersion:{ $gt:0 } }, {projection:{_id:1}}).toArray(),
    ])
    config = settings || {}
    published = new Set(items.map(i=>i._id))
    if (on() && productOn('studio') && !media.ready()) await media.load().catch(()=>null)
  }
  const live = () => Boolean(config.enabled && config.postalAddress && on() && mailReady())
  if (on()) Meteor.settings.public.personalizedTips = true
  const settings = () => ({
    sender, live: live(), address: config.postalAddress || '', ready: mailReady(), changedAt: config.changedAt,
    reminderCourses, sampleActivities:sampleActivities(available),
    cards: Object.entries(campaignCards).map(([key, card]) => ({
      key, label: card.label, held: !!card.preview || !available(key), trigger: card.trigger, goal: card.goal,
      ...(key === 'studio' && !available(key) && {holdReason: productOn(key) ? 'Waiting for artwork' : 'Waiting for Studio'}),
      priority:config.weights?.[key] ?? FEATURES[key]?.weight ?? 0,
    })).sort((a,b)=> {
      const featured = ['depth','studio','edit','resumeCourse']
      const rank = card => featured.includes(card.key) ? featured.indexOf(card.key) : 4
      return rank(a) - rank(b) || b.priority - a.priority
    }),
  })

  const available = key => {
    if (!productOn(key) || (STUDIO.includes(key) && !media.ready())) return false
    if (key === 'resumeCourse') return Meteor.settings.public?.courseCertificates === true
    if (RECIPES[key]) {
      if (RECIPES[key].group === 'Infographic' && !infographicsOn(process.env, Meteor.settings)) return false
      return recipeAvailable(RECIPES[key], published, !!libraryRecipes(), config.unavailable, microsoftImportOn(Meteor.settings))
    }
    return (key !== 'infographic' || infographicsOn(process.env, Meteor.settings)) &&
      !config.unavailable?.includes(FEATURES[key]?.connect)
  }
  // Read only public definitions, never the integrations a particular admin connected.
  async function inventory(rebuild) {
    await refresh()
    let doc = await library.findOne({ _id: 'catalog-v3' })
    if (rebuild || doc?.schema !== 9 || Date.now() - doc.updatedAt > 86400000) {
      const [{ registry }, { buildClientManifest }, tools, compliance, builtins] = await Promise.all([
        import('../actions/mount'), import('../actions/client-render.mjs'),
        Meteor.callAsync('integrations.connectables', {}).catch(() => null),
        Meteor.callAsync('evidence.destinations', {}).catch(() => null),
        LibraryItems.rawCollection().find({ origin:'builtin', kind:{ $in:['recipe','course'] }, status:'published' },
          {projection:{_id:1,origin:1,kind:1,status:1,title:1}}).toArray(),
      ])
      const partial = !Array.isArray(tools?.cards) || !Array.isArray(compliance?.destinations)
      const items = catalog({ builtins, methods: buildClientManifest(registry).methods, cards: tools?.cards || [], destinations: compliance?.destinations || [] })
      // A transient vendor error must not overwrite the last complete inventory or its setup flags.
      if (partial) return { partial, updatedAt: doc?.updatedAt, revision: config.revision || 0,
        items: decorate(doc?.items || items, config, available) }
      const unavailable = tools.cards.filter(c => c.ready === false).map(c => c.id)
      doc = { items, schema: 9, updatedAt: Date.now() }
      await library.updateOne({ _id: 'catalog-v3' }, { $set: doc }, { upsert: true })
      await controls.updateOne({ _id: 'visual-v1' }, { $set: { unavailable } }, { upsert: true })
      await refresh()
    }
    return { updatedAt: doc.updatedAt, revision: config.revision || 0, items: decorate(doc.items,config,available) }
  }
  // Keep unreleased artwork out of public URLs, campaign assets and the public
  // repository. Only return thumbnails for held demos on the current admin page.
  async function page(rebuild, view) {
    const data = await inventory(rebuild)
    if (!view) return data // previously deployed admin tabs
    const result = libraryPage(data,view)
    const held = result.items.filter(r=>r.demo && !r.asset)
    if (held.length) {
      const assets=await library.find({_id:{$in:held.map(f=>artId(f.demo))}},{projection:{still:1}}).toArray()
      for(const item of held) item.still=assets.find(a=>a._id===artId(item.demo))?.still
    }
    return result
  }
  async function review(evaluate) {
    const now = Date.now()
    if (config.reviewedAt > now - 7 * 86400000) return
    // An atomic lease keeps the aggregate pass to one worker per week across all replicas.
    const lease = await controls.updateOne({ _id: 'visual-v1', enabled: true,
      $or: [{ nextReview: { $exists: false } }, { nextReview: { $lte: now } }] },
      { $set: { nextReview: now + 3600000 } })
    if (!lease.modifiedCount) return
    await refresh()
    const revision = config.revision || 0
    const result = await evaluate(revision)
    await controls.updateOne({ _id: 'visual-v1', enabled: true, revision: revision || { $in: [null,0] } },
      { $set: { nextReview: now + 7 * 86400000, reviewedAt: now, preferred: result.preferred, decisions: result.decisions } })
    await refresh()
  }
  async function account(id, { request = false, welcome = false } = {}) {
    const user = await Meteor.users.rawCollection().findOne({ _id: id }, { projection: {
      isAnonymous: 1, emails: 1, ...(welcome && { 'profile.firstName':1 }), isDisabled: 1, 'classroom.student': 1, 'firstTouch.probe': 1,
    } })
    if (!(request ? canRequestTips(user) : allowedAccount(user))) return null
    const { meterSettings } = await import('../metering/meteor')
    if (isStaff(user, (await meterSettings()).staffDomains)) return null
    const person = await people.findOne({ _id: id, probe: { $ne: true }, 'steps.signup': { $exists: true } }, { projection: { _id: 1 } })
    const [identity] = signupKeysOf({ emails: user.emails.slice(0, 1) })
    return person && identity ? { identity, ...(welcome && { firstName:namePart(user.profile?.firstName) }), to: user.emails[0].address, unverified: !allowedAccount(user) } : null
  }
  const send = (to, mail) => Email.sendAsync({ to, ...mail })
  const welcome = makeWelcome({ people, account, send, ready: () => on() && mailReady() })
  const tips = makeTips({
    firstTipAfter: welcome.firstTipAfter,
    unfinished: (id, now) => unfinishedCourse(MongoInternals.defaultRemoteCollectionDriver().mongo.db, id, now),
    available, account,
    codes: createUnsubscribeCodes(loadMasterKey()?.key),
    rows, live, collect: on, refresh, review, policy: () => config, address: () => config.postalAddress,
    async state(userId) {
      const [state, boards, deck, member, formats, graphic] = await Promise.all([
        io.state(userId),
        slates.find({ userId, 'nodes.0': { $exists: true }, shareId: { $type: 'string' } },
          { projection: { _id: 1, 'libraryOrigin.itemId': 1 } }).sort({ created: -1 }).limit(20).toArray(),
        SlatePresentations.rawCollection().findOne({ userId }, { projection: { _id: 1 } }),
        Meteor.users.rawCollection().findOne({ _id:userId }, {projection:{ orgId:1, 'education.verifiedAt':1 }}),
        visualState(userId, slates, SlatePresentations.rawCollection(), available),
        available('infographic') && slates.findOne({ userId, 'options.infographic.v': 2 }, { projection: { _id: 1 } }),
      ])
      const ids = boards.map(b => b._id)
      const agents = await agentSlateRows.find({ _id: { $in: ids }, made: { $exists: true } },
        { projection: { ownerAt: 1 } }).toArray()
      const unopened = ids.find(id => agents.some(a => a._id === id && !a.ownerAt))
      const opened = ids.find(id => agents.some(a => a._id === id && a.ownerAt))
      const person = await people.findOne({ _id: userId }, { projection: { steps: 1, interests: 1 } })
      // Only known service IDs are scoring inputs. Never read names, addresses, messages,
      // files, meeting content or credentials from the vendor.
      const connections = await Slates.rawDatabase().collection('integrations').find(
        { ownerId: userId, status: 'active', galleryId: { $in: ['zoom','github','linear','notion','googledrive','slack','microsoft365'] } },
        { projection: { _id: 0, galleryId: 1 } }).limit(12).toArray()
      const interest = featureInterest(person?.steps)
      const canMakeGraphic = available('infographic') && !graphic
      const primary = preferences(person?.interests).primary
      let courseSlate = null
      let canStartCourse = false
      if (considerCourse(primary, { ...interest, slate:ids[0], shared:state?.share, presented:!!deck })) {
        const existing = await Slates.rawDatabase().collection('courseDrafts').findOne(
          { userId, expiresAt: { $gt: new Date() }, stage: { $ne: 'failed' } }, { projection: { _id: 1 } })
        if (!existing) {
          const { publicCourseCaps } = await import('../learn/public-caps-meteor')
          const today = await publicCourseCaps.today(userId)
          if (!today.busy && today.buildsLeft !== 0 && (await publicCourseCaps.resourceAccess({ userId })).ok) {
            canStartCourse = true
            const source = await slates.findOne({
              userId, _id: { $in: ids }, 'nodes.2': { $exists: true }, [`nodes.${SLATE_SOURCE_LIMITS.slateNotes}`]: { $exists: false },
              'options.learn.compiled': { $ne: true }, shareId: /^[A-Za-z0-9_-]{1,64}$/,
            }, { projection: { _id: 1 }, sort: { created: -1 } })
            courseSlate = source?._id
          }
        }
      }
      const team = !!member?.orgId
      const teamAdmin = team && !!await Permissions.findOneAsync(
        { userId, orgId:member.orgId, claimId:CONSTANTS.claims.admin._id }, {fields:{_id:1}})
      const openedKind = kind => ['wide','phone'].some(screen=>person?.steps?.['library-open:'+screen+'-'+kind])
      return { ...interest, ...formats, madeGraphic:!!graphic, educator:!!member?.education?.verifiedAt, team, teamAdmin, invited:state?.invite,
        multiple:boards.length>1, recipeInterest:openedKind('recipe'), deckInterest:openedKind('presentation'),
        ...recipeSignals(boards.map(b=>b.libraryOrigin?.itemId)),
        interests:person?.interests, canStartCourse,
        availableRecipes:team || primary ? Object.keys(RECIPES).filter(available).map(id=>RECIPES[id].slug) : [],
        tools: connections.map(c => c.galleryId), unavailable: config.unavailable,
        hasAgent: !!opened, courseSlate, canMakeGraphic, unopened, opened, slate: opened || ids[0], edited: state?.activated, shared: state?.share, presented: !!deck }
    },
    async owned(userId, _id) {
      const slate = await slates.findOne({ _id, userId }, { projection: { shareId: 1 } })
      return slate?.shareId
    },
    send,
  })

  const invitations = signupInvitations({ people, rows, signups, account, tips, on })
  onDeckSaved((id, slate) => tips.action(id, 'Deck', slate).catch(() => {}))
  onLiftSaved((userId,shareId) => {
    if (!live() || !userId || !shareId) return
    slates.findOne({ userId, shareId }, {projection:{_id:1}}).then(row=>
      row && tips.action(userId, '3D', row._id)).catch(()=>{})
  })

  Meteor.methods({
    async 'admin.mail.library'(rebuild = false, view) {
      await requireMailAdmin(this.userId)
      return page(rebuild === true, view)
    },
    async 'admin.mail.heldArt'(id) {
      await requireMailAdmin(this.userId)
      if (typeof id!=='string' || !Object.hasOwn(FEATURES,id)) return null
      if (STUDIO.includes(id)) return (await media.load())?.get(id)?.toString('base64') ?? null
      if (FEATURES[id].weight!==0) return null
      const doc=await library.findOne({_id:artId(id)},{projection:{gif:1}})
      return doc?.gif || null
    },
    async 'admin.mail.priority'(input,view) {
      await requireMailAdmin(this.userId)
      await refresh()
      const { id, value, revision } = input || {}
      if (typeof id !== 'string' || !Object.hasOwn(FEATURES, id) || !FEATURES[id].weight || !available(id) || id === 'edit' ||
        !Number.isInteger(value) || value < 1 || value > 100 || !Number.isSafeInteger(revision) || revision < 0) {
        throw new Meteor.Error('invalid', 'Choose a feature priority from 1 to 100.')
      }
      const result = await controls.updateOne({ _id: 'visual-v1', revision: revision || { $in: [null,0] } },
        { $inc: { revision: 1 }, $set: { ['weights.' + id]: value, changedAt: new Date(), changedBy: this.userId,
          preferred: {}, decisions: [], nextReview: 0, reviewedAt: null } })
      if (!result.modifiedCount) throw new Meteor.Error('stale', 'Priorities changed. Refresh the library and try again.')
      return page(false,view)
    },
    async 'admin.mail.settings'() {
      await requireMailAdmin(this.userId)
      await refresh()
      return settings()
    },
    async 'admin.mail.preview'(key) {
      await requireMailAdmin(this.userId)
      if (key?.type === 'sample') {
        await refresh()
        const sample = sampleTip(key, config, available)
        if (!sample) return null
        const { profile, demos, goal } = sample
        if (!sample.key) return { subject:'No tip due', profile,
          text:'No set of three eligible demos fits this example. The campaign waits for another signal.' }
        const mail = renderTip({ key:sample.key, ids:sample.ids, ownedSlate:sample.ownedSlate, preview:true,
          address:config.postalAddress || 'Sender address pending' })
        return { subject:mail.subject, profile, demos, goal, ...snapshot(mail) }
      }
      if (typeof key === 'string' && key.startsWith('welcome:')) {
        const [, field, value] = key.split(':')
        const interests = ['role','goal'].includes(field) ? { [field]:value } : {}
        const mail = renderWelcome({ firstName:'Alex', interests })
        return { subject:mail.subject, ...snapshot(mail) }
      }
      if (typeof key === 'string' && key.startsWith('resumeCourse:')) {
        const course = reminderDetails(key.slice('resumeCourse:'.length))
        if (!course) return null
        await refresh()
        const mail = renderReminder({ course, done: Math.floor(course.required / 2),
          address:config.postalAddress || 'Sender address pending', preview:true })
        return { subject:mail.subject, ...snapshot(mail) }
      }
      if (typeof key !== 'string' || !Object.hasOwn(CARDS, key) || (CARDS[key].preview && key !== 'studio')) return null
      await refresh()
      const mail = renderTip({ key, address: config.postalAddress || 'Sender address pending', preview: true })
      const view = { subject: mail.subject, ...snapshot(mail) }
      // After the ordinary link scrub, inline only the three verified GIFs. These
      // bytes never enter the outbox. No public image request before launch.
      if (key === 'studio' && !available(key)) {
        const files = await media.load()
        if (!files) return null
        view.privateStudio = true
        for (const [id, bytes] of files) view.html = view.html.replace(
          'src="https://app.slatebox.com/tips/'+FEATURES[id].asset+'"',
          'src="data:image/gif;base64,'+bytes.toString('base64')+'"')
      }
      return view
    },
    async 'admin.mail.configure'(input) {
      await requireMailAdmin(this.userId)
      if (!on() || typeof input?.enabled !== 'boolean' || typeof input.address !== 'string' || input.address.length > 250 ||
        /[\r\n]/.test(input.address) || (input.enabled && (!mailReady() || input.address.trim().length < 8 || input.confirm !== 'activate'))) {
        throw new Meteor.Error('invalid', 'Check the sending configuration and postal address.')
      }
      const set = { enabled: input.enabled, postalAddress: input.address.trim(), changedAt: new Date(), changedBy: this.userId }
      await controls.updateOne({ _id: 'visual-v1' }, { $set: set }, { upsert: true })
      await refresh()
      return settings()
    },
    async 'tips.interests'(input) {
      const id = this.userId
      if (!id || !on() || privacySignalFromHeaders(this.connection?.httpHeaders) ||
          !await account(id,{request:true})) return null
      return memberInterests({people,id,input})
    },
    async 'tips.preference'(value, source = 'profile') {
      const id = this.userId
      if (!id || !on() || !['profile','signup'].includes(source)) return null
      if (value !== false && privacySignalFromHeaders(this.connection?.httpHeaders)) return null
      if (source === 'signup') {
        if (value === 'offer' || value === 'return') return invitations.offer(id, value === 'offer')
        if (value === 'dismiss') {
          // A skipped questionnaire may discard a pending default only. It
          // must never revoke a subscription confirmed in a different tab.
          await rows.deleteOne({_id:id,basis:'default',source:'signup',stopped:{$exists:false},'history.0':{$exists:false}})
          return 'dismissed'
        }
        if (value !== true || !await people.findOne({ _id:id, tipsOfferedAt:{ $exists:true } }, { projection:{ _id:1 } })) return null
      } else if (value !== undefined && typeof value !== 'boolean') return null
      return tips.preference(id, value, source)
    },
    async 'tips.follow'(link, record) {
      if (!this.userId || !on()) return null
      return tips.follow(this.userId, link, record === true && !privacySignalFromHeaders(this.connection?.httpHeaders))
    },
  })
  DDPRateLimiter.addRule({type:'method',name:'admin.mail.library',connectionId:()=>true},120,60000)
  for (const name of ['tips.interests', 'tips.preference', 'tips.follow', 'admin.mail.heldArt', 'admin.mail.priority', 'admin.mail.settings', 'admin.mail.configure', 'admin.mail.preview']) {
    DDPRateLimiter.addRule({ type: 'method', name, connectionId: () => true }, 15, 60000)
  }

  const handlers = WebApp.handlers || WebApp.connectHandlers
  handlers.use('/tips', media.handler)
  handlers.use('/tips-signup', invitations.handler)
  if (on()) handlers.use('/tip-events', engagementHandler(rows))
  handlers.use('/tips-off', unsubscribeHandler(tips.unsubscribe))

  Meteor.startup(async () => {
    if (!on()) return
    await refresh()
    // per-pod: each server's own copy of the campaign's settings
    Meteor.setInterval(() => refresh().catch(() => { config = {} }), 60000)
    // per-pod: a separate atomic claim per new account, even when marketing is paused
    Meteor.setInterval(() => welcome.tick().catch(() => console.warn('Slatebox welcome scheduler unavailable')), 60000)
    // per-pod: one server claims each email before it is sent (worker.mjs dispatch), so none goes out twice
    Meteor.setInterval(() => tips.tick().catch(() => console.warn('Slatebox tips scheduler unavailable')), 15 * 60000)
  })
  return { ...tips, live, queueWelcome:welcome.queue }
}
