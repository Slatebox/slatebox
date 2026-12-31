import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { createAdminDashboard } from '../web/app/server/admin/dashboard-core.mjs'
import { foldPeople, peoplePipeline, providerPipeline } from '../web/app/server/admin/account-stats.mjs'
import { groupCounts, rankBars, partsOf, periodScale, pointAt } from '../web/app/imports/ui/pages/admin/admin-charts.mjs'
import { loadOverview } from '../web/app/imports/ui/pages/admin/overview-loader.mjs'
import { besides } from '../web/app/imports/ui/pages/admin/overview-format.mjs'
import { isThrowaway } from '../web/app/server/admin/throwaway-mail.mjs'
import { mongoUnavailable, openDatabase } from './rooms-mongo.mjs'

const now = Date.parse('2027-01-03T01:00:00Z')
const empty = async () => ({})
const ok = async () => ({ data: [], has_more:false })
const io = { people:async()=>({ members:41 }), library:empty, plans:empty, agents:empty, providers:async()=>({google:2, microsoft:1, github:0}) }
function make(extra = {}) {
  return createAdminDashboard({ isAdmin:id=>id==='admin', io, payments:()=>({on:true,mode:'live'}), stripe:()=>{throw Error('unexpected payment lookup')}, plans:()=>({}), now:()=>now,...extra })
}
const ask = (service, section, refresh=false)=>service.dashboard('admin',{section,refresh})
const next = () => new Promise(resolve=>setImmediate(resolve))

test('one pass accounts for guests, missing creation dates, rolling counts and zero UTC days over New Year',()=>{
  const stats = foldPeople([
    {_id:'2027-01-03',total:1,guests:0,signups7:1,signups30:1},
    {_id:'2026-12-05',total:8,guests:0,signups7:0,signups30:8},
    {_id:null,total:20,guests:18,signups7:0,signups30:1},
  ], now)
  assert.deepEqual([stats.members,stats.guests,stats.signups7,stats.signups30],[11,18,1,10])
  assert.equal(stats.daily.length,30)
  assert.deepEqual(stats.daily[0],{day:'2026-12-05',signups:8,throwaway:0,verified:0})
  assert.deepEqual(stats.daily.at(-2),{day:'2027-01-02',signups:0,throwaway:0,verified:0})
  assert.deepEqual(stats.daily.at(-1),{day:'2027-01-03',signups:1,throwaway:0,verified:0})
  assert.equal(foldPeople([],now).daily.filter(d=>d.signups!==0).length,0)
  assert.deepEqual(peoplePipeline(now).map(stage => Object.keys(stage)), [['$project'], ['$group']])
  const visibility = { _id: { $nin: ['excluded'] } }
  assert.deepEqual(peoplePipeline(now, visibility), [{ $match: visibility }, ...peoplePipeline(now)])
  assert.deepEqual(Object.keys(peoplePipeline(now)[0].$project), ['_id', 'createdAt', 'isAnonymous', 'kind'])
  assert.deepEqual(Object.keys(providerPipeline()[1].$group),['_id','google','github','microsoft'])
  assert.deepEqual(providerPipeline().at(-1),{$project:{_id:0}})
})

test('a stuck Stripe list never blocks people, subscriptions, unlinked work or agent counts', async()=>{
  const wait = Promise.withResolvers()
  const list = {list:ok}
  let hits=0
  const service = make({stripe:()=>({customers:{list:async(_,opts)=>{hits++;assert(opts.timeout<=20000);return wait.promise}},
    invoices:list,refunds:list,charges:list,checkout:{sessions:list},subscriptions:list})})
  const states=[]
  const page=loadOverview(section=>ask(service,section),snapshot=>states.push(snapshot),()=>true)
  await next()
  assert.equal(states[0].data.people.members,41)
  assert.equal(states[0].data.payments.customers,undefined)
  assert.equal(states.at(-1).data.payments.subscriptions.ok,true)
  assert.equal(states.at(-1).data.agents.ok,true)
  assert.equal(states.at(-1).loading,true)
  const legacy = ask(service)
  await next()
  assert.equal(hits,1)
  wait.resolve(await ok())
  await page
  assert.equal(states.at(-1).loading,false)
  assert.equal(states.at(-1).data.payments.customers.count,0)
  assert.equal(states[0].data.payments.customers,undefined)
  assert.equal((await legacy).payments.revenue.ok,true)
})

test('all sections authorize before cache, reject arbitrary keys and share pending reads even on Refresh',async()=>{
  let hits=0
  const service=make({io:{...io,people:async()=>({members:++hits})}})
  const results=await Promise.all([ask(service,'summary'),ask(service,'summary',true),ask(service,'summary')])
  assert.equal(hits,1)
  assert(!results[0].usage && !results[0].payments.customers)
  assert.equal((await ask(service,'providers')).providers.google,2)
  for (const section of ['summary','activity','customers','subscriptions','transactions','providers',undefined]) {
    await assert.rejects(service.dashboard('anon',{section}),{code:'denied'})
  }
  for (const section of ['__proto__','constructor',{},[],null,false,'bogus']) await assert.rejects(ask(service,section),/Unknown/)
})

test('every figure the server sends with its activity reaches the page, and a failed answer says so',async()=>{
  const service=make({selfHosted:()=>true,io:{...io,own:async()=>({on:true,month:{videos:{finished:3}}})}})
  const sent=await ask(service,'activity')
  assert.equal(sent.own.month.videos.finished,3)
  let page
  await loadOverview(s=>ask(service,s),s=>{page=s.data},()=>true)
  for (const part of ['usage','agents','own']) assert.deepEqual(page[part],sent[part],part)
  assert.deepEqual(Object.keys(sent).filter(part=>!(part in page)),[])
  await loadOverview(s=>s==='activity' ? Promise.reject({reason:'Down'}) : ask(service,s),s=>{page=s.data},()=>true)
  assert.deepEqual(page.own,{ok:false,error:'Down'})
})

test('no billing for self-host, no cross-mode cache, no extra requests for a legacy reply',async()=>{
  let mode='test', hits=0
  const read=make({payments:()=>({on:true,mode}),stripe:()=>({customers:{list:()=>{hits++;return ok()}}})})
  await ask(read,'customers')
  mode='live'
  assert.equal((await ask(read,'customers')).payments.mode,'live')
  assert.equal(hits,2)
  const own=make({selfHosted:()=>true,payments:()=>assert.fail()})
  const calls=[]
  await loadOverview(section=>{calls.push(section);return ask(own,section)},s=>assert(!s.data.payments&&!s.data.plans),()=>true)
  assert.deepEqual(calls,['summary','activity'])
  assert.equal((await ask(own,'transactions')).payments,undefined)
  await loadOverview(section=>{calls.push(section);return {people:{members:1}}},s=>assert(!s.loading),()=>true)
  assert.equal(calls.length,3)
})

test('a failed part has no fake zero totals, a stale callback cannot write, and a denied refresh clears the page',async()=>{
  const service=make()
  let latest
  const show = value => { latest=value }
  await loadOverview(s=>s==='customers' ? new Promise(()=>{}) : ask(service,s),show,()=>true,10)
  assert.equal(latest.loading,false)
  assert.equal(latest.data.people.members,41)
  assert.equal(latest.data.payments.customers.ok,false)
  assert.equal(latest.data.payments.customers.count,undefined)
  assert.match(latest.data.payments.customers.error,/timed out/)
  assert.equal(latest.data.payments.revenue.ok,false)
  await loadOverview(s=>ask(service,s),()=>assert.fail(),()=>false)
  await loadOverview(s=>s==='activity' ? Promise.reject({error:'denied'}) : ask(service,s),show,()=>true)
  assert.equal(latest.data,null)
  assert(latest.error)
})

test('charts are numerically stable, preserve source order, omit missing values and allow keyboard inspection',()=>{
  const rows=[{label:'A',value:4},{label:'B',value:12},{label:'C',value:null},{label:'D',value:0}]
  const rank=rankBars(rows)
  assert.deepEqual(rank.map(r=>r.label),['B','A'])
  assert.equal(rank[0].percent,100)
  assert.equal(rows[0].value,4)
  assert.deepEqual(partsOf(rows).map(r=>r.percent),[25,75])
  assert.deepEqual(partsOf([{value:0}]),[])
  assert.deepEqual(groupCounts(['A','B','A'],x=>x),[{label:'A',value:2},{label:'B',value:1}])
  assert.deepEqual(periodScale(rows).bars,[100*4/12,100,null,0])
  assert.equal(periodScale([{value:0}]).ceiling,2)
  assert.deepEqual(['Home','End','ArrowUp','ArrowLeft','ArrowDown','Tab'].map(k=>pointAt(k,3,4)),[0,3,3,2,2,null])
})

test('throwaway and test addresses are told from real ones by the end of the address only',()=>{
  for (const address of ['a@example.com','a@mail.example.org','walk@qa.slatebox.invalid','a@corp.test','a@localhost',
    'A@Mailinator.COM','a@team.mailinator.com','a@guerrillamail.net','a@sharklasers.com','a@yopmail.fr']) assert.equal(isThrowaway(address),true,address)
  // look-alikes, private relays people really read, and a company's own network are real accounts
  for (const address of ['a@notmailinator.com','a@mailinator.com.acme.io','example.com@acme.io','a@contest.com','a@test.com.au','a@example.co',
    'x@privaterelay.appleid.com','x@duck.com','x@mozmail.com','a@acme.local','a@latest','',null,undefined,7]) assert.equal(isThrowaway(address),false,String(address))
  // an inbox that passes mail on to a real one is left out on purpose
  assert.equal(isThrowaway('x@burnermail.io'),false)
})

test('throwaway accounts stand beside the new ones, by day and over 7 and 30 days; none is dropped',()=>{
  const stats = foldPeople([
    {_id:'2027-01-03',total:19,guests:0,throwaway:17,signups7:2,signups30:2,throwaway7:17,throwaway30:17},
    {_id:null,total:5,guests:4,throwaway:0,signups7:0,signups30:1,throwaway7:0,throwaway30:0},
  ], now)
  assert.equal(stats.members,20)
  assert.deepEqual([stats.signups7,stats.throwaway7,stats.signups30,stats.throwaway30],[2,17,3,17])
  assert.deepEqual(stats.daily.at(-1),{day:'2027-01-03',signups:2,throwaway:17,verified:0})
  assert.equal(besides(17),'plus 17 with a throwaway address')
  assert.equal(besides(1200),'plus 1,200 with a throwaway address')
  for (const none of [0,undefined,null,NaN]) assert.equal(besides(none),'')
})

test('a day of throwaway accounts only still has a bar, and the scale counts both parts',()=>{
  const scale = periodScale([{value:2,apart:18},{value:0,apart:5},{value:10},{value:null}])
  assert.equal(scale.ceiling,20)
  assert.deepEqual(scale.bars,[10,0,50,null])
  assert.deepEqual(scale.aparts,[90,25,0,0])
})

const skip = mongoUnavailable()
const shared = skip ? null : await openDatabase('slatebox_admininsights_')
after(()=>shared?.close())

test('MongoDB itself puts each account on one side, whatever its addresses look like',{skip},async()=>{
  const users = shared.db.collection('users')
  const at = days => new Date(now - days * 86_400_000)
  const mail = (...addresses) => addresses.map(address=>({address}))
  await users.insertMany([
    {_id:'real',createdAt:at(0),emails:mail('ana@acme.io')},
    {_id:'none',createdAt:at(0)},
    {_id:'empty',createdAt:at(0),emails:[]},
    {_id:'odd',createdAt:at(0),emails:[{address:7},{}]},
    {_id:'notList',createdAt:at(0),emails:'ana@example.com'},
    // very long text in an address, which anybody can send at sign-up: counted like any other, never the end of the count
    {_id:'dots',createdAt:at(40),emails:mail('a@'+'.'.repeat(3904))},
    {_id:'long',createdAt:at(40),emails:mail('b.'.repeat(50_000))},
    // someone who added a real address to a test one is a person
    {_id:'both',createdAt:at(0),emails:mail('a@example.com','a@acme.io')},
    {_id:'t1',createdAt:at(0),emails:mail('w@qa.slatebox.invalid')},
    {_id:'t2',createdAt:at(3),emails:mail('W@Mailinator.com','w@example.com')},
    {_id:'t3',createdAt:at(20),emails:mail('w@example.com')},
    {_id:'t4',createdAt:at(90),emails:mail('w@example.com')},
    {_id:'guest',createdAt:at(0),isAnonymous:true,emails:mail('guest-1@anonymous.slatebox.invalid')},
  ])
  const stats = foldPeople(await users.aggregate(peoplePipeline(now)).toArray(),now)
  assert.deepEqual([stats.members,stats.guests],[12,1])
  assert.deepEqual([stats.signups7,stats.throwaway7,stats.signups30,stats.throwaway30],[6,2,6,3])
  assert.deepEqual(stats.daily.at(-1),{day:'2027-01-03',signups:6,throwaway:1,verified:0})
  assert.deepEqual(stats.daily.find(row=>row.day==='2026-12-31'),{day:'2026-12-31',signups:0,throwaway:1,verified:0})
})
