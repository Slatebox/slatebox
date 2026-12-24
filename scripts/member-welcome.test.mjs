import test from 'node:test'
import assert from 'node:assert/strict'
import { createMemoryDb } from './fakes/mongo-memory.mjs'
import { makeWelcome, renderWelcome } from '../web/app/server/tips/welcome.mjs'
import { tipEngagement } from '../web/app/server/email/tip-engagement.mjs'
import { goals, roles } from '../web/app/imports/api/common/onboarding-interests.mjs'
import { DAY, HOUR } from '../web/app/server/tips/series.mjs'

test('each declared interest has a personal question, goal before role, no user HTML, promotions or tracking', () => {
  const question = interests => renderWelcome({ interests }).text.split('\n\n')[2]
  const fallback = question({})
  const all = [...Object.keys(goals).map(goal => question({goal})), ...Object.keys(roles).map(role => question({role}))]
  assert.equal(new Set(all).size, all.length)
  assert.equal(question({role:'other'}), fallback)
  assert.equal(question({role:'educator',goal:'course'}), question({goal:'course'}))
  assert.match(question({goal:'course'}), /teach/)
  assert.equal(question({goal:'constructor'}),fallback)
  const m = renderWelcome({firstName:'<img src=x>'})
  assert.match(m.text,/^Hey there,/)
  assert.match(m.text,/Visualize everything/)
  assert.match(m.html,/I read every response/)
  assert.match(m.text,/real person/)
  assert.equal(m.headers['X-Mailgun-Track'],'no')
  assert.doesNotMatch(m.html, /<img|href|https:|tip-events/)
  assert.equal(m.replyTo, 'tips@slatebox.com')
})

test('waits for verification, reads late answers, races once and delays tips from acceptance', async () => {
  const people = createMemoryDb().growthPeople
  let now = Date.now()
  const mail = []
  const user = {identity:'one', unverified:true, firstName:'Jo'}
  const w = makeWelcome({people, account:async()=>user, ready:()=>true, clock:()=>now,
    send:async(_,m)=>mail.push(m)})
  await people.insertOne({_id:'member', steps:{signup:'today'}})
  await w.queue('member','one',now)
  await w.tick()
  assert.ok(await w.firstTipAfter('member') > now)
  now += HOUR
  await w.tick()
  assert.equal(mail.length,0)
  user.unverified = false
  await people.updateOne({_id:'member'},{$set:{ interests:{goal:'tabletop'} }})
  now += HOUR
  await Promise.all(Array.from({length:12},()=>w.tick()))
  await w.queue('member','one',now)
  const accepted = now
  now += DAY
  await w.tick()
  assert.equal(mail.length,1)
  assert.match(mail[0].text,/Hey Jo,/)
  assert.match(mail[0].text,/scenario/)
  assert.equal(await w.firstTipAfter('member'), accepted+DAY)
  assert.equal(await w.firstTipAfter('old'),0)
})

test('a switched address or erased signup cannot receive the note', async () => {
  const people = createMemoryDb().growthPeople
  let count = 0
  const w = makeWelcome({people, ready:()=>true, account:async()=>({identity:'new'}),send:async()=>count++})
  for (const id of ['switched','gone']) {
    await people.insertOne({_id:id,steps:{signup:'today'}})
    await w.queue(id,'old',Date.now()-HOUR)
  }
  await people.deleteOne({_id:'gone'})
  await w.tick()
  assert.equal(count,0)
})

test('mail audit uses the exact tip ID or an unambiguous old claim and only returns public signals', async () => {
  const h = {mailId:'new', key:'edit', at:500, metric:'private', mix:{ids:['edit','course','github']},
    clickAt:555, firstClick:'demo2', returnAt:599}
  const tips = {find:()=>({toArray:async()=>[{_id:'alice',history:[h]}]})}
  const row = {_id:'r',at:new Date(550),userId:'alice',kind:'tip',message:'new@slatebox.com'}
  const check = async patch => (await tipEngagement(tips,[{...row,...patch}])).get('r')
  const result = await check()
  assert.equal(result.openAt,null)
  assert.equal(result.clickAt,555)
  assert.match(result.target,/github.*demo/i)
  assert.doesNotMatch(JSON.stringify(result),/private|alice/)
  assert.equal(await check({userId:'bob'}),undefined)
  assert.equal(await check({message:'different'}),undefined)
  delete h.mailId
  assert.equal((await check()).returnAt,599)
  assert.equal(await check({at:new Date(65000)}),undefined)
  tips.find = ()=>({toArray:async()=>[{_id:'alice', history:[h,h]}]})
  assert.equal(await check(),undefined)
})

test('opted-in members wait a full day after the welcome, then one audited tip records its own engagement', async () => {
  const { makeTips } = await import('../web/app/server/tips/worker.mjs')
  const { createOutbox } = await import('../web/app/server/email/outbox.mjs')
  const db = createMemoryDb()
  const people = db.growthPeople, rows = db.personalizedTips
  const { find } = rows
  rows.find = (query, options) => {
    const cursor = find.call(rows, query, options?.projection?.['history.at'] ? {} : options)
    return Object.assign(cursor,{async* [Symbol.asyncIterator]() { yield* await cursor.toArray() }})
  }
  let now = Date.now()
  const clock = () => now
  const outbox = createOutbox({rows:db.outboundMail, reads:db.outboundMailViews, clock, userOf:async()=>'jo',
    master:{key:Buffer.alloc(32,5),keyId:'test'}, engagement:mail=>tipEngagement(rows,mail)})
  const recipient = 'jo@example.invalid'
  const sent = []
  const send = async (to,m) => outbox.send({...m,to},async mail=>{
    sent.push(mail)
    return {accepted:[recipient]}
  })
  const account = async()=>({to:recipient,identity:'1'.repeat(32)})
  const w = makeWelcome({people, account, ready:()=>true, clock, send})
  const tips = makeTips({rows, clock, account, send, live:()=>true, arm:()=>'mail',
    address:'Test Street', state:async()=>({}), firstTipAfter:w.firstTipAfter})
  await people.insertOne({_id:'jo',steps:{signup:'today'}})
  await w.queue('jo','1'.repeat(32),now)
  assert.equal(await tips.preference('jo',true,'signup'),'joined')
  now += 2*HOUR
  await tips.tick()
  assert.equal(sent.length,0)
  await w.tick()
  assert.equal(sent.length,1)
  assert.equal((await outbox.list({kind:'welcome'})).items[0].status,'accepted')
  now += DAY-1
  await tips.tick()
  assert.equal(sent.length,1)
  now++
  await tips.tick()
  assert.equal(sent.length,2)
  const [h] = (await rows.findOne({_id:'jo'})).history
  assert.equal(sent[1].messageId,'<'+h.mailId+'@slatebox.com>')
  await rows.updateOne({_id:'jo'},{$set:{history:[{...h,openAt:now}]}})
  const [m] = (await outbox.list({kind:'tip'})).items
  assert.equal(m.engagement.openAt,now)
  assert.deepEqual((await outbox.detail(m.id,'admin')).engagement,m.engagement)
})

test('a reminder in the mail audit names the resume link and the matching course goal', async () => {
  const entry = { key:'resumeCourse', metric:'secret', mailId:'abc', firstClick:'main', clickAt:11, goalAt:22 }
  const tips = {find:()=>({toArray:async()=>[{_id:'learner',history:[entry]}]})}
  const events = await tipEngagement(tips,[{_id:'audit',userId:'learner',kind:'tip',message:'abc@slatebox.com'}])
  assert.deepEqual(events.get('audit'),{openAt:null,clickAt:11,target:'Resume course',returnAt:null,goalAt:22,goal:'Finish that course'})
})
