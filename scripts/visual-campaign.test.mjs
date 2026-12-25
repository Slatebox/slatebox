import test from 'node:test'
import { studioPreviewDocument } from '../web/app/imports/ui/pages/admin/studio-preview.mjs'
import { mongoUnavailable, openDatabase } from './rooms-mongo.mjs'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { libraryCollection, matches } from './library-test-stores.mjs'
import { roles, goals } from '../web/app/imports/api/common/onboarding-interests.mjs'
import { makeLink } from '../web/app/imports/api/common/make/list.mjs'
import { linkedWords } from '../web/app/imports/api/common/first-slate-route.mjs'
import { asks3d } from '../web/app/imports/api/common/solids/page.mjs'
import { SPATIAL, STUDIO, visualPaths, visualFamily, productOn, visualState, createdVisual, savedVisual } from '../web/app/server/tips/visuals.mjs'
import { artId, studioMedia, ART_HASHES } from '../web/app/server/tips/studio-art.mjs'
import { liftSaved, onLiftSaved } from '../web/app/server/tips/deck.mjs'
import { pick, report, DAY, HOUR, WINDOW, destination } from '../web/app/server/tips/series.mjs'
import { FEATURES, SETS, optionsFor } from '../web/app/server/tips/features.mjs'
import { renderTip, targetOf } from '../web/app/server/tips/mail.mjs'
import { renderWelcome } from '../web/app/server/tips/welcome.mjs'
import { catalog, decorate } from '../web/app/server/tips/catalog.mjs'
import { mixFor } from '../web/app/server/tips/mix.mjs'
import { sampleTip, sampleActivities } from '../web/app/server/tips/selection.mjs'
import { makeTips } from '../web/app/server/tips/worker.mjs'
import { RECIPES } from '../web/app/server/tips/recipes.mjs'

const switches = (solids=true,design=true) => {
  globalThis.Meteor = {settings:{public:{solids:{on:solids}, design:{on:design}}}}
}
const prior = globalThis.Meteor
test.beforeEach(()=>switches())
test.afterEach(()=>{ if (prior === undefined) delete globalThis.Meteor
  else globalThis.Meteor = prior })
const all = {can3d:true, canDesign:true, canMakeGraphic:true, canStartCourse:true}
const first = {start:0, history:[]}
const eligible = (goal='', signals={}, now=HOUR) => pick(first,{...all, interests:{goal}, ...signals},now)
const delivery = {address:'Review address', link:'a'.repeat(48), remove:'b'.repeat(48), metric:'c'.repeat(48)}
const publicGif = id => new URL('../web/app/public/tips/'+FEATURES[id].asset,import.meta.url)

test('unavailable products cannot be enabled with scores, a companion, a stale selection or a custom URL',()=>{
  const rows = catalog({methods:[],cards:[],destinations:[]})
  for (const three of [false,true]) for (const design of [false,true]) {
    switches(three,design)
    const inventory = decorate(rows,{weights:{depth:100,studio:100}},()=>true)
    for (const id of [...SPATIAL,...STUDIO]) {
      const active = visualFamily(id)==='depth' ? three : design
      assert.equal(!!FEATURES[id].weight,active)
      const row=inventory.find(r=>r.id===id && r.kind==='Email demos')
      assert.equal(row.active,active)
      assert.equal(!!row.asset,active)
    }
    assert.equal(!!destination('studio'),design)
    assert.equal(!!destination('depth','abc'),three)
    const state={...all,interests:{goal:'present'}}
    const ids=mixFor('start',state,[],{weights:{branch:100,sizes:100}}).ids
    if (!design) {
      assert.throws(()=>renderTip({...delivery,key:'studio'}))
      assert.throws(()=>renderTip({...delivery,key:'start',ids:['start','sizes','map']}))
      assert(!ids.some(id=>STUDIO.includes(id)))
    }
    if (!three) {
      assert.throws(()=>renderTip({...delivery,key:'depth'}))
      assert.throws(()=>renderTip({...delivery,key:'present',ids:['present','branch','poll']}))
      assert(!ids.includes('branch'))
    }
  }
  switches()
  assert.equal(mixFor('studio',{...all,canDesign:false},[]),null)
  assert.equal(mixFor('depth',{...all,made3d:true},[]),null)
  assert.equal(mixFor('studio',{...all,madeDesign:true},[]),null)
  assert.equal(eligible('studio',{canDesign:false}).key,'start')
  assert.equal(eligible('depth',{can3d:false}).key,'start')
})

test('lead and companions match the task, including active teams and empty accounts',()=>{
  assert.equal(eligible().key,'depth')
  assert.equal(eligible('explore').key,'depth')
  assert.equal(eligible('depth',{slate:'mine'}).slate,'mine')
  assert.equal(eligible('studio').key,'studio')
  assert.equal(eligible('graphic').key,'infographic')
  assert.equal(eligible('',{interests:{role:'designer'}}).key,'studio')
  assert.equal(eligible('',{interests:{role:'marketing',goal:'course'}}).key,'quiz')
  assert.equal(eligible('present').key,'start')
  assert.equal(eligible('present',{slate:'s',edited:true}).key,'present')
  assert.equal(eligible('depth',{unopened:'handoff'}).key,'edit')
  assert.equal(eligible('',{slate:'s',edited:true,courseInterest:true,courseSlate:'s'},4*DAY).key,'course')
  assert.equal(eligible('',{slate:'s',graphicInterest:true},4*DAY).key,'infographic')
  for (const goal of ['tabletop','audit','security']) {
    const team={slate:'s',presented:true,shared:true,courseSlate:'s',team:true,teamAdmin:true}
    assert.equal(eligible(goal,team,4*DAY).key,'library')
    const ids=mixFor('library',{...all,...team,interests:{goal},
      availableRecipes:Object.values(RECIPES).map(f=>f.slug)},[],{},.25,.9,.1).ids
    assert(ids.some(id=>id.startsWith('kit-')))
    assert(!ids.some(visualFamily))
  }
  const history=[{key:'start',mix:{ids:['start','branch','account']},at:DAY}]
  const state={...all,slate:'s',edited:true,interests:{goal:'present'}}
  assert.equal(mixFor('start',state,[]).ids[1],'branch')
  assert(!mixFor('present',state,history).ids.includes('branch'))
  assert.notEqual(pick({start:0,history},{...state,presented:true},5*DAY)?.key,'depth')
  assert.equal(pick(first,state,HOUR,{},item=>item.key!=='present').key,'depth')
  assert.equal(pick(first,{...state,unopened:'s'},HOUR,{},()=>false),null)
})

test('every role and first goal yields three unique eligible demos, with each switch independently off or on',()=>{
  for(const three of [false,true]) for(const studio of [false,true]) {
    switches(three,studio)
    for (const role of ['',...Object.keys(roles)]) for (const goal of ['',...Object.keys(goals)]) {
      const state={...all,can3d:three,canDesign:studio,interests:{role,goal}}
      const next=pick(first,state,HOUR)
      assert(next,role+' / '+goal)
      for(const draw of [.01,.9]) {
        const mix=mixFor(next.key,state,[],{},draw,draw,.3)
        assert.equal(new Set(mix.ids).size,3)
        assert.equal(mix.ids[0],next.key)
        assert(mix.ids.every(id=>productOn(id) && optionsFor(next.key).includes(id)))
      }
    }
  }
  assert.match(renderWelcome({interests:{goal:'depth'}}).text,/every angle/)
  assert.match(renderWelcome({interests:{goal:'studio'}}).text,/designing/)
})

test('main links remember the owner and real builders accept the exact supported actions',()=>{
  assert.equal(destination('depth','a/../b'),null)
  assert.equal(destination('depth','x?other=path'),null)
  const home = destination('depth','my_slate-42')
  assert.equal(home,'/canvas/my_slate-42?view=3d')
  assert(asks3d(home.slice(home.indexOf('?'))))
  for(const path of [destination('depth'),visualPaths.branch,visualPaths.space]) {
    const u = new URL(path,'https://app.slatebox.com')
    assert.equal(u.pathname,'/new')
    assert.deepEqual([...u.searchParams.keys()],['say'])
    assert.match(linkedWords(u.search),/3D/)
  }
  for(const [id,kind] of [['studio','poster'],['palette','invitation'],['sizes','post']]) {
    const path=id==='studio'?destination(id):visualPaths[id]
    const query=path.slice(path.indexOf('?'))
    assert.equal(makeLink(query,{designs:true}).id,kind)
    assert.equal(makeLink(query,{designs:false}),null)
  }
  for (const key of ['studio','depth']) {
    assert.equal(targetOf(FEATURES[key],'owned'),'owned')
    const mail=renderTip({...delivery,key,ownedSlate:true})
    const action=key==='depth'?'Open my slate in 3D':'Choose a poster'
    assert(mail.html.indexOf(action)>0 && mail.html.indexOf(action)<mail.html.indexOf('.gif'))
    assert(mail.text.includes(action) && mail.text.includes(delivery.remove))
    assert(mail.html.includes('/tip-events/'+delivery.metric+'/main'))
    assert.equal(mail.html.match(/<img [^>]*\.gif"/g).length,3)
    assert(!mail.html.includes('my_slate'))
    assert.equal(mail.headers['List-Unsubscribe-Post'],'List-Unsubscribe=One-Click')
  }
})

test('six versioned assets, no private copies in public, and public visual combinations meet the mail budget',()=>{
  const hashes=new Set(Object.values(ART_HASHES))
  for(const id of STUDIO) assert(!existsSync(publicGif(id)))
  const size={}
  for (const [id,feature] of Object.entries(FEATURES)){
    if (!feature.weight || STUDIO.includes(id)) continue
    const bytes=readFileSync(publicGif(id))
    size[id]=bytes.length
    if (!SPATIAL.includes(id)) continue
    assert.match(feature.asset,/^duet-[a-z]+-v2\.gif$/)
    assert.equal(bytes.toString('ascii',0,6),'GIF89a')
    assert(bytes.includes('NETSCAPE2.0'))
    assert(bytes.toString('latin1').split('\x21\xf9\x04').length>16)
    hashes.add(createHash('sha256').update(bytes).digest('hex'))
  }
  assert.equal(hashes.size,6)
  for(const key of Object.keys(SETS)) {
    const ids = optionsFor(key).filter(id=>size[id])
    if (!size[key]) continue
    const [, ...companions]=ids
    for (const a of companions) for(const b of companions) {
      if (a===b || ![key,a,b].some(visualFamily)) continue
      assert(size[key]+size[a]+size[b]<1100000)
      const m=renderTip({...delivery,key,ids:[key,a,b]})
      assert(Buffer.byteLength(m.html)<24000)
    }
  }
})

test('the audience lookup projects only id and skips disabled formats',async()=>{
  const queries=[]
  const owned = {findOne:async(selector,options)=>{
    assert.equal(selector.userId,'member')
    assert.deepEqual(options,{projection:{_id:1}})
    queries.push(selector)
    return selector.$or ? null : {_id:'done'}
  }}
  const off=await visualState('member',owned,owned,()=>false)
  assert.deepEqual(off,{can3d:false,canDesign:false,made3d:false,madeDesign:false})
  assert.equal(queries.length,0)
  const active=await visualState('member',owned,owned,()=>true)
  assert(active.made3d && active.madeDesign)
  assert.equal(queries.length,3)
  assert(!mixFor('start',{...active,deckInterest:true},[]).ids.some(visualFamily))
})

test('format events require an owner save and an actual 3D change or new page',()=>{
  const node=opts=>({options:{id:'n',...opts}})
  const shape=node({solidForm:'peg',solidDepth:9})
  const page=node({page:{width:1080,height:1350}})
  assert.equal(createdVisual({nodes:[shape]}),'3D')
  assert.equal(createdVisual({nodes:[page]}),'Design')
  assert.equal(createdVisual({nodes:[page], libraryOrigin:{itemId:'duplicate'}}),null)
  const change={kind:'saved',slate:{userId:'u',nodes:[shape]},actor:{userId:'u'},set:{nodes:[shape]}}
  assert.equal(savedVisual(change),null)
  assert.equal(savedVisual({...change,set:{nodes:[node({solidDepth:11})]}}),'3D')
  assert.equal(savedVisual({...change,set:{'options.space3d':{unit:'mm'}}}),'3D')
  assert.equal(savedVisual({...change,set:{'options.space3d':{angle:90}}}),null)
  assert.equal(savedVisual({...change,set:{nodes:[page]}}),'Design')
  assert.equal(savedVisual({...change,slate:{userId:'u',nodes:[page]},set:{nodes:[page]}}),null)
  assert.equal(savedVisual({...change,set:{nodes:[page]},actor:{userId:'someone'}}),null)
  assert.equal(savedVisual({...change,kind:'opened',set:{nodes:[page]}}),null)
  const seen=[],flat={},step={lift:{move:'rise'}},off={lift:{move:'rise',off:true}}
  onLiftSaved((...args)=>seen.push(args))
  try {
    liftSaved('u','slate',[flat,step],[step,flat])
    liftSaved('u','slate',[step],[off])
    liftSaved('u','slate',[flat],undefined)
    assert.deepEqual(seen,[])
    liftSaved('u','slate',[off],[step])
    assert.deepEqual(seen,[['u','slate']])
  } finally {onLiftSaved(undefined)}
})

test('private artwork is all-or-nothing, immutable by id and never loaded by public requests before launch',async()=>{
  let live=false,loads=0
  const library = {find:({ _id },opts)=>{
    loads++
    assert.deepEqual(_id.$in,STUDIO.map(id=>'held-art-v2-'+id))
    assert.deepEqual(opts,{projection:{gif:1}})
    return {toArray:async()=>[{_id:artId('studio'),gif:'R0lGODlh'}]}
  }}
  const media=studioMedia(library,()=>live)
  const get=async(url,method='GET')=>{
    const res={setHeader(k,v){this[k]=v},end(body){this.body=body}}
    await media.handler({method,url},res,()=>{res.next=true})
    return res
  }
  for (const id of STUDIO) {
    const res=await get('/'+FEATURES[id].asset+'?preview=true')
    assert.equal(res.statusCode,404)
    assert.equal(res['Cache-Control'],'no-store')
    assert.equal(res.body,undefined)
  }
  assert((await get('/duet-depth-v2.gif')).next)
  assert((await get('/some-other-request')).next)
  assert.equal(loads,0)
  live=true
  assert.equal((await get('/duet-studio-v2.gif','POST')).statusCode,404)
  assert.equal(loads,0)
  assert.deepEqual(await Promise.all([media.load(),media.load()]),[null,null])
  assert.equal(loads,1)
  assert.equal((await get('/duet-studio-v2.gif','HEAD')).statusCode,404)
  assert(!media.ready())
  assert.equal(artId('kit-wrapped-3d'),'held-art-v1-kit-wrapped-3d')
})

function fixture({arm='mail',goal='depth',before=()=>{},basis='explicit'}={}) {
  const rows=libraryCollection([{_id:'u',identity:'orig',basis,consent:'personalized-tips-v1',consentAt:0,
    remove:'a'.repeat(48),start:0,history:[],arm,due:DAY}])
  const row=rows.docs[0]
  const inbox=[]
  const findOne=rows.findOne.bind(rows)
  rows.findOne=async(filter,options)=>filter['history.link'] ? (row._id===filter._id && row.history.some(h=>h.link===filter['history.link'])?row:null):findOne(filter,options)
  rows.find=filter=>({sort:()=>({limit:()=>matches(row,filter)?[structuredClone(row)]:[]})})
  const update=rows.updateOne.bind(rows)
  rows.updateOne=async(filter,{$min,$pop,...change})=>{
    if(!matches(row,filter)) return {modifiedCount:0}
    for(const [path,at] of Object.entries($min || {})) {
      const old=path.split('.').reduce((v,k)=>v[k],row)
      if(old==null || old>at) (change.$set ||= {})[path]=at
    }
    const result=await update(filter,change)
    if($pop && result.modifiedCount) row.history.pop()
    return result
  }
  const f={now:DAY,shareId:'owned-X',inbox,row,ready:true}
  const args={
    rows,clock:()=>f.now,live:()=>true,draw:()=>.05, address:'Sample',
    available:id=>productOn(id) && (f.ready || !visualFamily(id)),
    account:async()=>({identity:'orig',to:'member@example.invalid'}),
    state:async()=>({...all,canDesign:f.ready,can3d:f.ready,slate:'s',edited:true,interests:{goal}}),
    owned:async(id,slate)=>id==='u' && slate==='s'?f.shareId:null,
    refresh:async()=>{ if(row.history.at(-1)?.status==='pending') before(f) },
    send:async(to,message)=>inbox.push({to,message}),
  }
  f.tips=makeTips(args)
  f.other=makeTips(args)
  return f
}

test('replicas dispatch once and keep the bound owner link, opt-out and seven-day attribution',async()=>{
  const f=fixture()
  await Promise.all([f.tips.tick(),f.other.tick()])
  assert.equal(f.inbox.length,1)
  const h=f.row.history[0]
  assert.equal(h.status,'accepted')
  assert.equal(h.key,'depth')
  assert.equal(h.slate,'s')
  assert.match(f.inbox[0].message.html,/Open my slate in 3D/)
  assert(!f.inbox[0].message.html.includes('owned-X'))
  assert.equal(await f.tips.follow('someone',h.link,false),null)
  assert.equal(await f.tips.follow('u',h.link,false),'/canvas/owned-X?view=3d')
  f.shareId=null
  assert.equal(await f.tips.follow('u',h.link,false),null)
  f.now+=HOUR
  await f.tips.action('u','3D','other')
  assert.equal(h.goalAt,undefined)
  assert.equal(h.spatialAt,f.now)
  f.now+=HOUR
  await f.tips.action('u','3D','s')
  assert.equal(h.goalAt,f.now)
  assert.equal(f.row.firstGoalAt,f.now)
  assert.equal(h.spatialAt,f.now-HOUR)
  assert.equal(report([f.row],f.now,true).adoption[0].mail.mature,0)
  const r=report([f.row],h.at+WINDOW,true)
  assert.deepEqual(r.adoption[0].mail,{eligible:1, mature:1, completed:1})
  assert.equal(r.cards.find(c=>c.key==='depth').goals,1)
})

test('a launch flag change after the claim defers the tip, defaults never send and controls get no mail',async()=>{
  const held=fixture({before:f=>{f.ready=false}})
  await held.tips.tick()
  assert.equal(held.inbox.length,0)
  assert.equal(held.row.history.length,0)
  assert(!held.row.stopped)
  assert.equal(held.row.due,DAY+HOUR)
  const unconfirmed=fixture({basis:'default'})
  await unconfirmed.tips.tick()
  assert.equal(unconfirmed.inbox.length,0)
  assert.equal(unconfirmed.row.history.length,0)
  const f=fixture({goal:'studio',arm:'control'})
  await f.tips.tick()
  assert.equal(f.inbox.length,0)
  const h=f.row.history[0]
  assert.equal(h.key,'studio')
  assert.equal(h.status,'withheld')
  f.now+=HOUR
  await f.tips.action('u','Design','new')
  const r=report([f.row],h.at+WINDOW,true)
  assert.deepEqual(r.adoption[1].control,{eligible:1,mature:1,completed:1})
  assert.equal(r.features.length,0)
  assert.equal(r.accepted,0)
})

test('growth counts one first click per email and one opportunity per visual family in matching windows',()=>{
  const msg=(action,offset=0)=>({key:'start',status:'accepted',at:DAY+offset,mix:{ids:['start','branch','sizes']},
    firstClick:action,clickAt:2*DAY+offset,spatialAt:DAY+offset+WINDOW-1,designAt:DAY+offset+WINDOW})
  const mail={basis:'explicit',start:0,arm:'mail',history:[msg('card1'),msg('demo2',2*DAY)]}
  const r=report([mail,{...mail,history:[],basis:'default'},{...mail,stopped:DAY,history:[]},
    {...mail,start:-15*DAY,history:[]}],9*DAY,true)
  assert.deepEqual(r.audience,{waiting:1,confirmed:1,ended:1,stopped:1})
  assert.deepEqual(r.adoption[0].mail,{eligible:1,mature:1,completed:1})
  assert.deepEqual(r.adoption[1].mail,{eligible:1,mature:1,completed:0})
  assert.equal(r.features.find(f=>f.id==='branch').first,1)
  assert.equal(r.features.find(f=>f.id==='sizes').demo,1)
  assert.equal(r.features.reduce((n,f)=>n+f.first+f.demo,0),2)
})

test('opt-in samples use approved artwork only and require no account link or tracking token',async()=>{
  const {tipExample}=await import('../web/app/imports/api/common/tip-example.mjs')
  const samples = new Map(Object.entries(FEATURES).map(([id,f])=>['/tips/'+f.asset,id]))
  for (const goal of ['',...Object.keys(goals),'constructor','../anything']) {
    for(const solids of [true,false]) for(const design of [true,false]){
      const sample=tipExample({goal},{solids,design,infographics:true})
      const id=samples.get(sample.path)
      assert(id,goal+' '+sample.path)
      assert(!SPATIAL.includes(id) || solids)
      assert(!STUDIO.includes(id) || design)
      assert(!sample.path.includes('?'))
      assert(sample.label)
    }
  }
  assert.equal(tipExample({role:'designer'},{design:true}).path,'/tips/duet-studio-v2.gif')
  assert.equal(tipExample({role:'designer',goal:'course'},{design:true}).path,'/tips/duet-quiz.gif')
  assert.equal(tipExample({goal:'present'},{solids:true}).path,'/tips/duet-branch-v2.gif')
})

// Exercise Mongo's mixed-array matching and the same scheduler claim, update and projection
// used by multiple replicas. No real user, provider or outbound request is involved.
test('an ordinary note beside a 3D note or page still counts, and concurrent workers record the first save once',
  { skip:mongoUnavailable() }, async t => {
    const {db,close} = await openDatabase('slatebox_visual_tips_')
    t.after(close)
    const slates=db.collection('slates'), decks=db.collection('presentations'), rows=db.collection('personalizedTips')
    const note = options => ({options:{...options}})
    await slates.insertMany([
      {userId:'plain',nodes:[note({id:'a'})]},
      {userId:'solid',nodes:[note({id:'a'}),note({id:'b',solidThickness:12})]},
      {userId:'page',nodes:[note({id:'a'}),note({id:'c',page:{height:1080}})]},
      {userId:'scaled',nodes:[],options:{space3d:{unit:'mm'}}},
    ])
    await decks.insertMany([
      {userId:'lift',viewpoints:[{}, {lift:{move:'rise'}}]},
      {userId:'plain',viewpoints:[{}, {lift:{off:true}}]},
    ])
    const state = userId => visualState(userId,slates,decks,()=>true)
    for(const user of ['plain','solid','page','scaled','lift','unrelated']) {
      const seen=await state(user)
      assert.equal(seen.made3d,['solid','scaled','lift'].includes(user),user)
      assert.equal(seen.madeDesign,user==='page',user)
    }
    let now=DAY
    const inbox=[]
    for (const arm of ['mail','control']) await rows.insertOne({
      _id:arm,arm,start:0,due:DAY,history:[],identity:'test',basis:'explicit',
      consent:'personalized-tips-v1',consentAt:0,remove:'e'.repeat(48),
    })
    const config={
      rows,clock:()=>now,live:()=>true,draw:()=>.05,address:'Sample',
      account:async()=>({identity:'test',to:'test@example.invalid'}),
      owned:async(id,slate)=>slate==='s' ? 'owned-'+id : null,
      state:async id=>({...await state(id),slate:'s',edited:true,interests:{goal:'depth'}}),
      send:async(to,message)=>inbox.push({to,message}),
    }
    const workers=[makeTips(config),makeTips(config)]
    await Promise.all(workers.map(w=>w.tick()))
    assert.equal(inbox.length,1)
    now+=HOUR
    await Promise.all(workers.map(w=>w.action('mail','3D','s')))
    await rows.updateOne({_id:'mail'},{$set:{'history.0.firstClick':'card0','history.0.clickAt':now}})
    assert.equal((await workers[0].summary(4)).adoption[0].mail.mature,0)
    now=DAY+WINDOW
    await workers[0].action('control','3D','s')
    const summary=await workers[0].summary(4)
    assert.equal(summary.accepted,1)
    assert.equal(summary.features.find(f=>f.id==='depth').first,1)
    assert.deepEqual(summary.adoption[0].mail,{eligible:1,mature:1,completed:1})
    assert.deepEqual(summary.adoption[0].control,{eligible:1,mature:1,completed:0})
  })

test('sample first tips follow the same switches, priorities and member signals without accepting member data',()=>{
  const preview=(input={},policy={})=>sampleTip({type:'sample',role:'',goal:'',activity:'new',...input}, policy, productOn)
  assert.equal(preview().key,'depth')
  assert.equal(preview({},{weights:{depth:1,start:100}}).key,'start')
  assert.equal(preview({role:'designer'}).key,'studio')
  assert.equal(preview({role:'designer',goal:'course'}).key,'quiz')
  assert.equal(preview({goal:'depth',activity:'edited'}).ownedSlate,true)
  assert.equal(preview({goal:'plan',activity:'lessons'}).key,'course')
  // The presentation was edited but never shared. Invite a teammate to the plan.
  assert.equal(preview({goal:'plan',activity:'presented'}).key,'together')
  assert.deepEqual(sampleTip({type:'sample',role:'',goal:'',activity:'new'}, {}, ()=>false), {profile:'No slate yet'})
  assert.equal(preview({goal:'present',activity:'edited'}).ids[1],'branch')
  for (const invalid of [{activity:'constructor'},{activity:[]},{goal:'fake'},{role:123},
    {address:'sample@example.invalid'},{userId:'u'},{ids:['space']},{slate:'s'},{type:'other'}])
    assert.equal(preview(invalid),null)
  for(const three of [true,false]) for(const studio of [true,false]) {
    switches(three,studio)
    const options=sampleActivities(productOn)
    assert.equal(options.some(a=>a.id==='depth'),three)
    assert.equal(options.some(a=>a.id==='studio'),studio)
    for (const {id:activity} of options) for (const goal of ['',...Object.keys(goals)]) {
      const sample=preview({activity,goal})
      assert.deepEqual(sample,preview({activity,goal}))
      if (!sample.key) continue
      assert.equal(sample.ids.length,3)
      assert(sample.ids.every(productOn))
      assert.deepEqual(sample.demos,sample.ids.map(id=>FEATURES[id].label))
      const message=renderTip({...sample, preview:true, address:'Sample'})
      assert(!/tip-events|tips-off|example\.invalid/.test(message.html))
    }
  }
})

test('an agent handoff keeps the original board first and brings in a related demo only for interested people',()=>{
  const select=goal=>sampleTip({type:'sample',role:'',goal,activity:'handoff'}, {}, productOn)
  assert.equal(select('depth').key,'edit')
  assert.equal(select('depth').ownedSlate,true)
  assert.equal(select('depth').ids[1],'branch')
  assert.equal(select('studio').ids[1],'sizes')
  assert(!select('').ids.some(visualFamily))
  assert(!select('course').ids.some(visualFamily))
  assert(!select('audit').ids.some(visualFamily))
  switches(false,false)
  assert(!select('studio').ids.some(visualFamily))
  assert(!select('depth').ids.some(visualFamily))
})

test('only the explicit unreleased Studio preview can inline verified pictures, no archive can',()=>{
  const sample={privateStudio:true,html:'<img src="data:image/gif;base64,R0lGODlh">'}
  for(const key of [undefined,null,'depth','resumeCourse',{type:'sample',goal:'studio'}])
    assert.equal(studioPreviewDocument(key,sample),null)
  for(const id of ['archived','',0]) assert.equal(studioPreviewDocument('studio',{...sample,id}),null)
  assert.equal(studioPreviewDocument('studio',{...sample,privateStudio:false}),null)
  const source=studioPreviewDocument('studio',sample)
  assert.equal(source,'<!doctype html><meta http-equiv="Content-Security-Policy" content="' +
    "default-src 'none'; style-src 'unsafe-inline'; img-src data: https://app.slatebox.com/brand/; base-uri 'none'; form-action 'none'" +
    '">' + sample.html)
})
