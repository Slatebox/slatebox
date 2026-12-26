import { trio } from '../web/app/server/tips/features.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { statSync } from 'node:fs'
import { DAY, HOUR, CARDS, allowedAccount, destination, pick, report } from '../web/app/server/tips/series.mjs'
import { renderTip } from '../web/app/server/tips/mail.mjs'
import { loginDestination, rememberLoginReturn } from '../web/app/imports/api/common/login-return.mjs'

test('verified, non-staff members only', () => {
  const user = { isAnonymous: false, emails: [{ address: 'name@real.org', verified: true }] }
  assert(allowedAccount(user))
  assert(!allowedAccount(user, true))
  for (const blocked of [{ isAnonymous: true }, { classroom: { student: true } }, { firstTouch: { probe: true } }, { isDisabled: true }, { emails: [] }, { emails: [{address:'name@real.org'}] }]) assert(!allowedAccount({ ...user, ...blocked }))
  for (const domain of ['slatebox.com', 'qa.slatebox.invalid', 'example.com', 'example.org', 'local.test']) {
    assert(!allowedAccount({ ...user, emails: [{ address: 'a@' + domain, verified: true }] }))
  }
})
test('choose on latest behavior, respect cooldown, lifetime cap and release gates', () => {
  const r = { start: 0, history: [] }
  assert.equal(pick(r, {}, HOUR - 1), null)
  assert.equal(pick(r, {}, HOUR).key, 'start')
  assert.equal(pick(r, { slate: 's' }, HOUR), null)
  const s = { slate: 's', unopened: 'a', edited: true }
  assert.deepEqual(pick(r, s, DAY), { key: 'edit', slate: 'a' })
  r.history.push({ at: DAY, key: 'edit' })
  assert.equal(pick(r, s, 2 * DAY), null)
  assert.equal(pick(r, s, 3 * DAY).key, 'together')
  assert.equal(pick(r, { ...s, shared: true }, 3 * DAY).key, 'present')
  assert.equal(pick(r, { ...s, shared: true, presented: true }, 3 * DAY), null)
  assert.equal(pick(r, s, 14 * DAY), null)
  assert.equal(pick({ ...r, stopped: true }, s, 5 * DAY), null)
  assert.equal(pick({ ...r, history: [...r.history, ...r.history, ...r.history] }, s, 5 * DAY), null)
})
test('mail has a visual fallback and an independent one-click opt-out. No link to an unreleased feature', () => {
  for (const [key, c] of Object.entries(CARDS)) {
    const input = { key, address: 'Address & City', link: 'a'.repeat(48), remove: 'b'.repeat(48) }
    if (c.preview) {
      assert.throws(() => renderTip(input))
      assert.equal(destination(key, 'abc'), null)
      continue
    }

    const m = renderTip(input)
    assert.equal(m.html.match(/<img [^>]*\.gif"/g).length, 3)
    for (const b of trio(key)) {
      assert(statSync(new URL('../web/app/public/tips/' + b.asset, import.meta.url)).size < 600000)
      assert(m.html.includes(b.asset) && m.html.includes('alt="' + b.alt + '"'))
    }
    assert(m.text.includes(input.link) && m.text.includes(input.remove))
    assert(m.headers['List-Unsubscribe'].includes(input.remove))
    assert(!m.headers['List-Unsubscribe'].includes(input.link))
    assert(m.html.includes('Address &amp; City'))
    assert.throws(() => renderTip({ ...input, address: '' }))
  }
})
test('sign-in only remembers opaque tip paths. No redirects to arbitrary urls', () => {
  const link = 'c'.repeat(48)
  const path = loginDestination(new URLSearchParams({ tip: link }))
  assert.equal(path, '/tips/' + link)
  let saved
  rememberLoginReturn({ removeItem() {}, setItem(k,v) { saved = v } }, path, Date.now())
  assert(saved?.includes(path))
  assert.equal(loginDestination(new URLSearchParams({ tip: '//other.site' })), '/')
  assert.equal(destination('present', 'abc'), '/canvas/abc?present=1')
  assert.equal(destination('edit', '../admin'), null)
})
test('only complete windows in rates, count failed sends in treatment, no identifiers', () => {
  const item = { key: 'edit', status: 'accepted', at: DAY, goalAt: 2 * DAY, returnAt: 2 * DAY, link: 'secret' }
  const row = { arm:'mail', history:[item], editAt:2*DAY, shareAt:9*DAY }
  const data = report([row, { ...row, arm:'control' }, { ...row, history:[{ ...item, status:'failed' }] },
    { ...row, history:[{ ...item, at:7*DAY, goalAt:null, returnAt:null }] }], 8*DAY, false)
  assert.equal(data.accepted, 2)
  assert.equal(data.returns, 1)
  assert.equal(data.mature, 1)
  assert.equal(data.groups.mail.mature, 2)
  assert.equal(data.groups.control.edits, 1)
  assert.equal(data.groups.mail.shares, 0)
  assert.equal(data.goals, 1)
  assert(!JSON.stringify(data).includes('secret'))
})

test('a paused campaign without a collection switch does not scan the queue or enroll anyone', async () => {
  const { makeTips } = await import('../web/app/server/tips/worker.mjs')
  const worker = makeTips({ rows: { findOne: async () => null }, live: () => false })
  assert.equal(await worker.preference('member', true), null)
  await worker.tick()
  assert.equal(await worker.follow('member', 'bad'), null)
  assert.equal(await worker.unsubscribe('bad'), false)
})

test('course and infographic interest selects relevant tips, within the existing cap', async () => {
  const { featureInterest } = await import('../web/app/server/tips/series.mjs')
  const row = { start: 0, history: [] }
  const course = { ...featureInterest({ 'course-start:one': 'day' }), slate: 's', courseSlate: 's' }
  assert.deepEqual(pick(row, course, HOUR), { key: 'course', slate: 's' })
  assert.equal(pick(row, { ...course, courseSlate: null }, HOUR), null)
  assert.equal(pick(row, { ...course, unopened: 'u' }, HOUR).key, 'edit')
  assert.equal(pick(row, { ...course, courseInterest: false, shared: true }, 3 * DAY).key, 'course')
  assert.equal(pick(row, { ...course, courseInterest: false }, 3 * DAY), null)
  const graphic = { ...featureInterest({ 'library-open:phone-infographic': 'day' }), canMakeGraphic: true }
  assert.equal(pick(row, graphic, HOUR).key, 'infographic')
  assert.equal(pick(row, { ...graphic, slate: 's', canMakeGraphic: false }, HOUR), null)
  assert.equal(pick(row, { slate: 's', edited: true, shared: true, canMakeGraphic: true }, 5 * DAY).key, 'infographic')
  assert.equal(pick({ ...row, history: [{ key: 'course', at: HOUR }] }, course, 4 * DAY), null)
  assert.equal(pick({ ...row, history: [{}, {}, {}] }, graphic, 4 * DAY), null)
})
test('course link attaches the owned slate without auto-generation, infographic leaves the topic blank', async () => {
  const { resourcesFromQuery } = await import('../web/app/imports/api/common/learn/course-builder-ui.mjs')
  const { linkedWords } = await import('../web/app/imports/api/common/first-slate-route.mjs')
  const dest = destination('course', 'abc123')
  assert.equal(dest, '/courses/new?slate=abc123')
  const parsed = resourcesFromQuery(dest.slice(dest.indexOf('?')))
  assert.equal(parsed.slate, 'abc123')
  assert.equal(parsed.go, false)
  assert.equal(destination('course', null), null)
  assert.equal(destination('course', 'x&go=1'), null)
  assert.equal(linkedWords(destination('infographic').slice(4)), 'Make an infographic about ')
})
test('course completion signal follows a playable draft and ignores analytics failure', async () => {
  const { ready, world, guest } = await import('./public-builder-fixture.mjs')
  const signals = []
  const w = world({ builderDeps: { onReady(userId) { signals.push(userId); throw Error('offline') } } })
  const result = await ready(w)
  assert.equal(result.stage, 'ready')
  assert.deepEqual(signals, [guest.userId])
})
test('a first infographic save counts once, ordinary edits and collaborators do not', async () => {
  const { firstGraphic } = await import('../web/app/server/tips/series.mjs')
  const record = { v: 2, provenance: {} }
  const change = { slate: { userId: 'u' }, actor: { userId: 'u' }, set: { 'options.infographic': record } }
  assert(firstGraphic(change))
  assert(!firstGraphic({ ...change, set: {} }))
  assert(!firstGraphic({ ...change, actor: { userId: 'v' } }))
  assert(!firstGraphic({ ...change, slate: { userId: 'u', options: { infographic: record } } }))
})
test('draft and infographic outcomes in both arms stay distinct from shares', () => {
  const row = { history: [{ key: 'course', at: DAY, status: 'accepted', goalAt: DAY*2 }], courseAt: DAY*2, graphicAt: DAY*3 }
  const data = report([{ ...row, arm: 'mail' }, { ...row, arm: 'control' }], DAY*9, true)
  for (const group of Object.values(data.groups)) {
    assert.equal(group.courses, 1)
    assert.equal(group.graphics, 1)
    assert.equal(group.shares, 0)
  }
  assert.equal(data.cards.find(c=>c.key === 'course').goals, 1)
})

test('each tip carries the Slatebox tagline as live text, including preview-only features', () => {
  for (const [key, card] of Object.entries(CARDS)) {
    const { html, text } = renderTip({ key, preview: card.preview === true, address: 'Sample', link: 'a'.repeat(48), remove: 'b'.repeat(48) })
    assert.match(html, />Visualize everything<\/td>/)
    assert.equal(text.split('\n')[0], 'Slatebox · Visualize everything')
  }
})

test('footer click unsubscribes without a login or prompt. Unactivated checks cannot stop mail with a GET', async () => {
  const { unsubscribeHandler } = await import('../web/app/server/tips/unsubscribe.mjs')
  const code = 'a'.repeat(48)
  const mail = renderTip({ key: 'course', address: 'Example test address', link: 'b'.repeat(48), remove: code })
  assert.equal(mail.from, 'Tim at Slatebox <tips@slatebox.com>')
  assert.equal(mail.replyTo, 'tips@slatebox.com')
  assert(mail.html.includes('href="https://app.slatebox.com/tips-off/' + code + '"'))
  assert(mail.html.includes('>Unsubscribe from tips</a>'))
  assert(mail.text.includes('Unsubscribe from tips → https://app.slatebox.com/tips-off/' + code))
  assert.equal(mail.headers['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click')
  const stopped = []
  const handle = unsubscribeHandler(async value => { stopped.push(value) })
  const res = { setHeader() {}, end(html) { return html } }
  const req = { method: 'GET', url: '/' + code }
  const click = { 'sec-fetch-user': '?1', 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'document' }
  assert.match(await handle(req, res), /form.submit/)
  await handle({ ...req, headers: { ...click, 'sec-purpose': 'prefetch' } }, res)
  assert.deepEqual(stopped, [])
  const done = await handle({ ...req, headers: click }, res)
  assert.match(done, /You’re unsubscribed/)
  assert(!done.includes('<form'))
  assert.match(await handle({ ...req, method: 'POST' }, res), /You’re unsubscribed/)
  assert.deepEqual(stopped, [code, code])
  const unavailable = unsubscribeHandler(async () => { throw Error('down') })
  assert.match(await unavailable({ ...req, headers: click }, res), /couldn’t unsubscribe/)
  assert.equal(res.statusCode, 503)
})

test('only eligible leads compete and connected tools, prior use and server gates shape the next three', async () => {
  const { mixFor } = await import('../web/app/server/tips/mix.mjs')
  const s = { shared:true, slate:'x', courseSlate:'c', edited:true, canMakeGraphic:true }
  const r = { history:[], start:0 }
  assert.equal(pick(r,s,6*DAY).key,'course')
  assert.equal(pick(r,s,6*DAY,{present:100}).key,'present')
  assert.equal(pick(r,{...s,graphicInterest:true},6*DAY,{present:100,infographic:1}).key,'infographic')
  assert.equal(pick(r,{...s,unopened:'a'},6*DAY,{edit:1}).key,'edit')
  assert.deepEqual(mixFor('together',{},[]).ids,['together','zoom','huddle'])
  assert.equal(mixFor('together',{tools:['linear']},[]).ids[1],'linear')
  assert.equal(mixFor('together',{},[],{weights:{huddle:100}}).ids[1],'huddle')
  const second=mixFor('together',{unavailable:['zoom'],huddled:true},[{mix:{ids:['edit','account','github']}}])
  assert.equal(second.mode,'ranked')
  assert(!second.ids.some(id=>['account','github','huddle','zoom'].includes(id)))
  assert.throws(()=>mixFor('studio',{},[]))
  assert.throws(()=>trio('edit',['edit','map','map']))
  assert.throws(()=>trio('edit',['edit','depth','account']))
})

test('every possible public trio has three readable animated files and a complete image-free message', async () => {
  const { SETS, FEATURES } = await import('../web/app/server/tips/features.mjs')
  const { readFileSync } = await import('node:fs')
  const sizes = {}
  for (const [key,f] of Object.entries(FEATURES)) {
    if (!f.weight) continue
    const bytes=readFileSync(new URL('../web/app/public/tips/'+f.asset, import.meta.url))
    assert.match(bytes.toString('ascii',0,6),/^GIF89a$/)
    assert(bytes.includes('NETSCAPE2.0') && bytes.toString('latin1').split('\x21\xf9\x04').length>15)
    sizes[key]=bytes.length
  }
  for(const [key,[lead,...rest]] of Object.entries(SETS)) {
    if(CARDS[key].preview) continue
    for (const a of rest) for (const b of rest) {
      if(a===b) continue
      const ids=[lead,a,b]
      const m=renderTip({key,ids,address:'Example only',link:'a'.repeat(48),remove:'b'.repeat(48)})
      assert.equal(m.html.match(/<img [^>]*\.gif"/g).length,3)
      assert.equal(m.html.match(/Watch demo in browser/g).length,3)
      assert(Buffer.byteLength(m.html)<24000)
      assert(ids.reduce((sum,id)=>sum+sizes[id],0)<1100000)
      for(const id of ids) {
        const f=FEATURES[id]
        assert(m.html.includes('src="https://app.slatebox.com/tips/'+f.asset+'"'))
        assert(m.text.includes(f.line) && m.text.includes(f.title))
      }
    }
  }
})

test('the weekly review compares like audiences, protects the control, keeps trials and drops stale preferences', async () => {
  const {mixFor,reviewTrials,combinations}=await import('../web/app/server/tips/mix.mjs')
  const a=mixFor('edit',{},[],{},0)
  const b=mixFor('edit',{},[],{},.9)
  assert.equal(a.cell,b.cell)
  assert.notEqual(a.ids[2],b.ids[2])
  const group=(mix,n,goals)=>Array.from({length:n},(_,i)=>({arm:'mail',firstGoalAt:i<goals?2*DAY:null,
    history:[{key:'edit',at:DAY,status:'accepted',mix,goalAt:i<goals?2*DAY:null}]}))
  const rows=[...group(a,60,2), ...group(b,60,41)]
  const result=reviewTrials(rows,9*DAY)
  assert.equal(result.preferred[a.cell],b.ids[2])
  assert.equal(mixFor('edit',{},[],result,.45).mode,'preferred')
  assert.equal(mixFor('edit',{},[],result,.45).ids[2],b.ids[2])
  assert.equal(mixFor('edit',{},[],result,.1).mode,'trial')
  assert.equal(mixFor('edit',{},[],result,.1).ids[2],a.ids[2])
  for(const v of [reviewTrials(rows,6*DAY),reviewTrials(rows,93*DAY),reviewTrials(rows,9*DAY,1),
    reviewTrials(rows.slice(1),9*DAY),reviewTrials(rows.map(r=>({...r,arm:'control'})),9*DAY)])assert.deepEqual(v.preferred,{})
  const grouped=combinations(rows,9*DAY)
  assert.equal(grouped.length,2)
  assert.equal(grouped.reduce((sum,r)=>sum+r.goals,0),43)
  rows[69].stopped=3*DAY;rows[69].reason='unsubscribe'
  assert.deepEqual(reviewTrials(rows,9*DAY).preferred,{})
})

test('catalog links approved creative and keeps private data outside the library',async()=>{
  const {catalog,decorate}=await import('../web/app/server/tips/catalog.mjs')
  const data=catalog({methods:[],cards:[{id:'zoom',name:'Zoom',ready:false,token:'private-key'}],destinations:[]})
  assert(!JSON.stringify(data).includes('private-key'))
  const items=decorate(data,{weights:{zoom:99}},id=>id!=='zoom')
  assert(items.filter(i=>i.kind==='Features').length>=200)
  const zoom=items.find(i=>i.id==='zoom'&&i.kind==='Integrations')
  assert.equal(zoom.priority,99)
  assert(!zoom.editable && !zoom.active)
  assert(items.find(i=>i.id==='huddle').copy.includes('audio'))
  assert(!items.find(i=>i.id==='studio').asset)
})

test('the feature library covers all UI features and core actions without making reference demos sendable', async()=>{
  const {catalog,decorate}=await import('../web/app/server/tips/catalog.mjs')
  const {WORKFLOWS}=await import('../web/app/server/tips/workflows.mjs')
  const {readFileSync}=await import('node:fs')
  const {methods}=JSON.parse(readFileSync(new URL('../web/app/server/actions/generated/client.json',import.meta.url)))
  const rows=decorate(catalog({methods,cards:[{id:'canva',name:'Canva'},{id:'zoom',name:'Zoom'}],destinations:[{id:'drata',name:'Drata'}]}),{},()=>true)
  for(const row of rows){
    assert(row.headline && row.copy && row.alt,row.id)
    if(row.related){
      assert(row.asset && !row.editable && !row.active && !row.priority,row.id)
    }
  }
  assert.equal(rows.find(r=>r.id==='canva').related,'design')
  assert.equal(rows.find(r=>r.id==='drata').related,'evidence')
  assert.equal(rows.find(r=>r.id==='Live recap').related,'listen')
  for(const demo of Object.values(WORKFLOWS)){
    const gif=readFileSync(new URL('../web/app/public/tips/'+demo.asset,import.meta.url))
    assert.equal(gif.subarray(0,6).toString(),'GIF89a')
    assert(gif.length<600000 && gif.includes('NETSCAPE2.0'))
  }
})

// The three demos about 3D (depth, branch, space) are ready where 3D is on, as it is unless a server says no, and held where it is off.
const DEMOS=[['0',{Ready:126,Held:7}],['1',{Ready:129,Held:4}]]
const SAID=process.env.SLATEBOX_3D
function solids(t,word){
  process.env.SLATEBOX_3D=word
  t.after(()=>{if(SAID===undefined)delete process.env.SLATEBOX_3D; else process.env.SLATEBOX_3D=SAID})
}

test('library sorts the full filtered list both ways, unscored entries last, and separates shared demos',async t=>{
  const {libraryRows,isDemo,status,priority}=await import('../web/app/imports/api/common/emailLibraryRows.mjs')
  const {catalog,decorate}=await import('../web/app/server/tips/catalog.mjs')
  const items=decorate(catalog({methods:[],cards:[],destinations:[]}),{weights:{github:2}},()=>true)
  const sorted=(opts={})=>libraryRows(items,{query:'',column:'priority',desc:true,...opts})
  assert.equal(priority(sorted()[0]),99)
  assert.equal(priority(sorted({desc:false})[0]),2)
  assert.equal(priority(sorted({desc:false}).at(-1)),null)
  assert.equal(status(sorted({kind:'demos',use:'Held'})[0]),'Held')
  assert(sorted({kind:'demos'}).every(isDemo))
  for(const [word,{Ready}] of DEMOS){
    solids(t,word)
    const now=decorate(catalog({methods:[],cards:[],destinations:[]}),{weights:{github:2}},()=>true)
    assert.equal(libraryRows(now,{query:'',column:'priority',desc:true,kind:'demos',use:'Ready'}).length,Ready,'SLATEBOX_3D='+word)
  }
  assert(sorted({kind:'Features',query:'recap',use:'Reference'}).some(r=>r.name==='Live recap'))
  for(const column of ['name','demo','status']){
    const desc=sorted({column}),asc=sorted({column,desc:false})
    assert.notEqual(asc[0].id,desc[0].id)
    assert.equal(asc.length,items.length)
  }
})

test('all 33 workflow companions are reachable from default policy, gated for fit, and render with their exact GIF', async t=>{
  const {WORKFLOWS}=await import('../web/app/server/tips/workflows.mjs')
  const {FEATURES}=await import('../web/app/server/tips/features.mjs')
  const {mixFor}=await import('../web/app/server/tips/mix.mjs')
  const {libraryPage}=await import('../web/app/imports/api/common/emailLibraryRows.mjs')
  const {catalog,decorate}=await import('../web/app/server/tips/catalog.mjs')
  let items
  for(const [word,{Ready,Held}] of DEMOS){
    solids(t,word)
    items=decorate(catalog({cards:[],destinations:[],methods:[]}),{},()=>true)
    const all=libraryPage({items},{kind:'demos',column:'priority',desc:false})
    assert.equal(all.counts.Ready,Ready,'SLATEBOX_3D='+word)
    assert.equal(all.counts.Held,Held,'SLATEBOX_3D='+word)
    assert.equal(all.items.length,15)
    assert.equal(all.items[0].priority,65)
    const last=libraryPage({items},{kind:'demos',column:'priority',desc:false,page:8})
    assert.equal(last.items.length,13)
    assert.equal(last.items.filter(x=>!x.asset).length,Held,'SLATEBOX_3D='+word)
  }
  const focused=libraryPage({items},{query:'Slate style',kind:'Features'})
  assert.equal(focused.items[0].scene.mode,'color')
  const seen=new Set()
  const eligible={educator:true,developer:true,tools:['linear'],shared:true,calls:true}
  for(const key of ['start','edit','together','present','course','infographic']){
    for(let i=0;i<100;i++){
      const roll=i%2?.99:.01
      const ordinary=mixFor(key,{},[],{},roll,i/1000)
      assert(!ordinary.ids.some(id=>['classroom','listen','followup','architecture','hosting','evidence','tracker','approvals'].includes(id)))
      for(const state of [eligible,{}]){
        const {ids}=mixFor(key,state,[],{},roll,i/1000)
        for(const id of ids)if(WORKFLOWS[id]){
          const mail=renderTip({key,ids,address:'Test',remove:'c'.repeat(48),link:'b'.repeat(48)})
          assert(mail.html.includes('/tips/'+WORKFLOWS[id].asset))
          assert(mail.text.includes(FEATURES[id].line))
          seen.add(id)
        }
      }
    }
  }
  assert.deepEqual([...seen].sort(),Object.keys(WORKFLOWS).sort())
  assert.equal(seen.size,33)
})

test('signup records only explicit requests while sending is paused, then waits for the same verified address', async () => {
  const { makeTips } = await import('../web/app/server/tips/worker.mjs')
  const { canRequestTips } = await import('../web/app/server/tips/series.mjs')
  const candidate = { isAnonymous: false, emails: [{ address: 'member@real.org', verified: false }] }
  assert(canRequestTips(candidate))
  assert(!allowedAccount(candidate))
  assert(!canRequestTips(candidate, true))
  for (const blocked of [{ isAnonymous:true },{ classroom:{ student:true } },{ emails:[] },{ firstTouch:{probe:true} },{isDisabled:true}]) {
    assert(!canRequestTips({ ...candidate, ...blocked }))
  }
  let now = 10 * DAY, live = false, verified = false, identity = 'first', row, scans = 0, states = 0, sends = 0
  const rows = {
    findOne: async q => q['history.link'] && !row.history.some(h=>h.link===q['history.link']) ? null : row,
    insertOne: async item => { assert(!row); row = item },
    find: () => { scans++; return {sort:()=>({limit:()=>[structuredClone(row)]})} },
    updateOne: async (filter, update) => {
      if (filter.due) assert.equal(filter.due,row.due)
      if (update.$push) row.history.push(update.$push.history)
      for (const [key,value] of Object.entries(update.$set || {})) {
        if (key==='history.0.status') row.history[0].status=value
        else row[key]=value
      }
      for (const key in update.$unset) delete row[key]
      return {modifiedCount:1}
    },
  }
  const worker = makeTips({ rows, collect:()=>true, live:()=>live, clock:()=>now, arm:()=>'mail',
    account: async (_id,opts) => verified || opts?.request ? { identity, unverified:!verified } : null,
    state:async()=>{states++;return {}}, address:'Test', send:async()=>{sends++} })
  assert.equal(await worker.preference('one'),null)
  assert.equal(await worker.preference('one',undefined,'signup'),'available')
  assert.equal(row,undefined)
  assert.equal(await worker.preference('one',true,'signup'),'joined')
  assert.equal(row.source,'signup')
  assert.equal(row.start,now)
  assert.equal(await worker.preference('one',true,'signup'),'joined')
  assert.equal(report([row],now,false).signupOptIns,1)
  now+=HOUR
  await worker.tick()
  assert.equal(scans,0)
  live=true
  await worker.tick()
  assert.equal(row.due,now+HOUR)
  assert.equal(states,0)
  assert.equal(row.history.length,0)
  assert.equal(sends,0)
  now+=HOUR
  verified=true
  await worker.tick()
  assert.equal(sends,1)
  assert.equal(row.history[0].status,'accepted')
  now+=2*DAY
  identity='other'
  await worker.tick()
  assert.equal(row.reason,'ineligible')
  assert.equal(sends,1)
  row=undefined
  live=false
  assert.equal(await worker.preference('two',true,'signup'),'joined')
  assert.equal(await worker.preference('two',false),'finished')
  assert.equal(row.reason,'unsubscribe')
  assert(!row.due && !row.identity)
  assert.equal(await worker.preference('two',true,'signup'),'finished')
})

test('regional defaults use one signed-in offer, a matching first signup and an edge country, never a consent receipt', async () => {
  const { signupInvitations } = await import('../web/app/server/tips/signup.mjs')
  const { makeTips } = await import('../web/app/server/tips/worker.mjs')
  const id='member'
  const headers={'sec-fetch-site':'same-origin','cf-ipcountry':'US'}
  function scenario({held=false,first=true,expired=false}={}) {
    let now=Date.parse('2026-12-23T22:00:00Z'), ticket, offered=false
    let row=held?{_id:id,regionPending:true,basis:'default',source:'december-2026',start:now-(expired?15*DAY:0),history:[]}:null
    const rows={
      findOne:async()=>row,
      insertOne:async item=>{assert(!row);row=item},
      updateOne:async (filter,op)=>{
        if (!row||row.stopped||filter.regionPending&&!row.regionPending) return {modifiedCount:0}
        Object.assign(row,op.$set)
        for(const key in op.$unset)delete row[key]
        return {modifiedCount:1}
      }
    }
    const people={updateOne:async (filter,op)=>{
      assert.equal(filter._id,id)
      if(op.$set){
        if(offered)return {modifiedCount:0}
        offered=true
        ticket=op.$set.tipsTicket
      }else{
        if(!ticket||filter.tipsTicket!==ticket||+filter.tipsOfferedAt.$gte>Date.parse('2026-12-23T22:00:00Z'))return {modifiedCount:0}
        ticket=null
      }
      return {modifiedCount:1}
    }}
    const clock=()=>now,account=async()=>({identity:'first address'}),on=()=>true
    const tips=makeTips({rows,account,collect:on,live:()=>false,clock})
    const signups={findOne:async filter=>first&&filter.keys==='first address'&&filter.repeats.$exists===false?{}:null}
    return {tips,read:()=>row,advance:()=>{now+=HOUR},...signupInvitations({people,rows,signups,account,tips,on,clock})}
  }
  for(const held of [false,true]){
    const s=scenario({held})
    if(!held) assert.equal(await s.offer(id,false),null)
    const ticket=await s.offer(id,!held)
    if (held) {
      assert.equal(ticket,'confirm')
      assert.equal(s.read().due,undefined)
      assert.equal(await s.tips.preference(id,true,'signup'),'joined')
      assert(s.read().due && s.read().consent && !s.read().regionPending)
      continue
    }
    assert.match(ticket,/^[a-f0-9]{48}$/)
    assert.equal(await s.offer(id,true),null)
    assert.equal(await s.resolve(id,'0'.repeat(48),headers),null)
    assert.equal(await s.resolve(id,ticket,headers),'default')
    assert.equal(await s.resolve(id,ticket,headers),null)
    assert(!s.read().regionPending && !s.read().due && !s.read().consent)
    assert.equal(await s.tips.preference(id),'held')
    assert.equal(s.read().basis,'default')
    assert.equal(report([s.read()],Date.now(),false).defaults,1)
    assert.equal(await s.tips.preference(id,false),'finished')
    assert.equal(s.read().reason,'unsubscribe')
    assert(!s.read().due)
  }
  for(const extra of [{'cf-ipcountry':'CA'},{'cf-ipcountry':undefined},{dnt:'1'},{'sec-gpc':'1'},{'sec-fetch-site':'cross-site'}]){
    const s=scenario()
    const reply=await s.resolve(id,await s.offer(id,true),{...headers,...extra})
    assert.equal(reply,Object.hasOwn(extra,'cf-ipcountry')?'available':null)
    assert.equal(s.read(),null)
  }
  const repeat=scenario({first:false})
  assert.equal(await repeat.resolve(id,await repeat.offer(id,true),headers),'available')
  assert(!repeat.read())
  const later=scenario(), ticket=await later.offer(id,true)
  later.advance()
  assert.equal(await later.resolve(id,ticket,headers),null)
  assert.equal(await scenario({held:true,expired:true}).offer(id,false),null)
  const prior=scenario({held:true})
  assert.equal(await prior.tips.preference(id),'held')
  assert.equal(await prior.tips.preference(id,true,'signup'),'joined')
  assert.equal(prior.read().basis,'explicit')
  assert(prior.read().consent && !prior.read().regionPending)
})

test('library image targets are local campaign GIFs or bounded inline PNGs', async()=>{
  const { poster,campaignGif }=await import('../web/app/imports/api/common/emailLibraryRows.mjs')
  const { FEATURES }=await import('../web/app/server/tips/features.mjs')
  for(const {asset,weight} of Object.values(FEATURES)) if(weight) assert.equal(poster({asset}),'/tips/'+asset)
  for(const asset of ['../bad.gif','duet-../bad.gif','https://example.org/a.gif','workflow-demo.gif?u=1','duet-x.svg','/tips/duet-map.gif',{},null]) {
    assert.equal(campaignGif(asset),null)
  }
  const still='iVBORw0KGgoAAA=='
  assert.equal(poster({still}),'data:image/png;base64,'+still)
  for(const bad of ['https://example.org',still+'<','iVBORw0KGgo'+'A'.repeat(200000),{}])assert.equal(poster({still:bad}),null)
})

test('campaign-only tracking uses first-party HTTPS targets and deduplicates opens and clicks separately', async () => {
  const { engagementHandler } = await import('../web/app/server/tips/engagement.mjs')
  const { snapshot } = await import('../web/app/server/email/outbox.mjs')
  const metric='e'.repeat(48),link='b'.repeat(48),remove='c'.repeat(48)
  const key='start', ids=['start','account','map']
  const mail=renderTip({key,ids,link,remove,metric,address:'Test'})
  const base='/tip-events/'+metric+'/'
  assert(mail.html.includes(base+'open.png') && mail.text.includes(base+'main'))
  assert(mail.html.includes('/tips-off/'+remove))
  assert(!JSON.stringify(snapshot(mail)).includes(metric))
  assert(!renderTip({key,preview:true,metric}).html.includes(base))
  const h={key,metric,link,at:DAY,status:'accepted',mix:{ids}}
  const row={_id:'user',history:[h]}
  let now=DAY+5
  const handler=engagementHandler({
    findOne:async q=>q['history.metric']===metric ? row : null,
    updateOne:async(q,op)=>{
      assert.equal(q.history.$elemMatch.metric,metric)
      const fields=Object.keys(op.$set)
      const k=fields[0].split('.').at(-1)
      assert.equal(q.history.$elemMatch[k].$exists,false)
      if (!h[k]) for (const field of fields) h[field.split('.').at(-1)]=op.$set[field]
    }
  },()=>now++)
  async function request(action,headers={},method='GET'){
    const res={setHeader(key,v){this[key]=v},end(body){this.body=body}}
    await handler({url:'/'+metric+'/'+action,method,headers},res)
    return res
  }
  assert.equal((await request('open.png',{dnt:'1'})).statusCode,200)
  assert.equal((await request('main',{'sec-gpc':'1'})).Location,'https://app.slatebox.com/tips/'+link)
  await request('main',{},'HEAD')
  await request('card0',{purpose:'prefetch'})
  assert(!h.clickAt && !h.openAt)
  assert.equal((await request('open.png')).body[1],80)
  const opened=h.openAt
  await request('open.png')
  assert.equal(h.openAt,opened)
  assert.equal((await request('card0')).Location,'https://app.slatebox.com/tips/'+link)
  assert.equal((await request('demo2')).Location,'https://app.slatebox.com/tips/'+trio(key,ids)[2].asset)
  assert.equal((await request('browse')).Location,'https://app.slatebox.com/integrations?tab=browse')
  assert.equal((await request('https://other.example')).statusCode,404)
  assert.equal(h.firstClick,'card0')
  const totals=report([{arm:'mail',history:[h]}],now,true)
  assert.equal(totals.opens,1)
  assert.equal(totals.clicks,1)
  assert.equal(totals.returns,0)
  now+=31*DAY
  assert.equal((await request('main')).statusCode,404)
})

test('no default can be dispatched even after removal of a region hold or a stale scheduler result', async()=>{
  const { makeTips }=await import('../web/app/server/tips/worker.mjs')
  let lookups=0
  const worker=makeTips({live:()=>true,clock:()=>2*DAY,account:async()=>{lookups++},rows:{
    find(filter){
      assert.equal(filter.basis,'explicit')
      assert.equal(filter.consent,'personalized-tips-v1')
      return { sort:()=>({limit:()=>[{basis:'default',start:DAY,due:DAY},{basis:'explicit',start:DAY,due:DAY}]}) }
    },
  }})
  await worker.tick()
  assert.equal(lookups,0)
})

test('every built-in recipe, course, curated deck, security template and infographic has its own campaign entry', async()=>{
  const { RECIPES } = await import('../web/app/server/tips/recipes.mjs')
  const { RECIPE_TEMPLATES } = await import('../web/app/imports/api/common/recipe-templates.mjs')
  const { BUILTIN_RECIPE_IDS } = await import('../web/app/imports/api/common/recipe-spec.mjs')
  const { LIBRARY_COURSES } = await import('../web/app/imports/api/common/learn/library-courses/index.mjs')
  const { CATALOG_DECKS } = await import('../web/app/imports/api/common/library-decks/index.mjs')
  const { LIBRARY_INFOGRAPHICS } = await import('../web/app/imports/api/common/library-infographics/index.mjs')
  const { EXERCISE_TEMPLATES } = await import('../web/app/imports/api/common/learn/exercises.mjs')
  for(const id of Object.keys(EXERCISE_TEMPLATES)) assert.equal(RECIPES['kit-exercise-'+id]?.group,'Exercise')
  const { SECURITY_TEMPLATES } = await import('../web/app/imports/api/common/security/templates.mjs')
  const { createHash } = await import('node:crypto')
  const { readFileSync } = await import('node:fs')
  const expected = [
    ...RECIPE_TEMPLATES.map(t=>'recipe-'+t.id),
    ...[...LIBRARY_COURSES,...CATALOG_DECKS,...LIBRARY_INFOGRAPHICS,...SECURITY_TEMPLATES].map(t=>t.slug)
  ]
  const all=Object.values(RECIPES)
  assert.deepEqual(all.filter(f=>f.itemId).map(f=>f.slug).sort(),expected.sort())
  for (const engine of BUILTIN_RECIPE_IDS) {
    // Legacy instances of these two now use Living architecture.
    if (['github-pr-impact','github-mermaid-sync'].includes(engine)) continue
    assert(RECIPES['kit-recipe-'+engine] || RECIPES['kit-'+engine],engine)
  }
  const hashes=new Set()
  for(const f of all.filter(x=>x.weight)){
    assert(f.audience && /agent/i.test(f.line) && f.alt && f.weight<=100,f.slug)
    if(f.itemId) assert.equal(f.path,'/library/'+f.slug)
    const bytes=readFileSync(new URL('../web/app/public/tips/'+f.asset,import.meta.url))
    assert(bytes.length<600000)
    hashes.add(createHash('sha256').update(bytes).digest('hex'))
  }
  assert.equal(hashes.size,74)
})

test('only relevant published examples can rotate into a team member’s email, once per message and once per series', async()=>{
  const { RECIPES, recipeItems, recipeAvailable, recipeSignals } = await import('../web/app/server/tips/recipes.mjs')
  const { mixFor, fitsAccount } = await import('../web/app/server/tips/mix.mjs')
  const { catalog, decorate } = await import('../web/app/server/tips/catalog.mjs')
  const { libraryPage } = await import('../web/app/imports/api/common/emailLibraryRows.mjs')
  const released=new Set(recipeItems)
  const all=Object.values(RECIPES)
  const ready=all.filter(f=>recipeAvailable(f,released,true,[],true))
  const state={team:true,teamAdmin:true,invited:true,shared:true,edited:true,hasAgent:true,security:true,regulated:true,
    multiple:true,recipeInterest:true,educator:true,developer:true,calls:true,courseInterest:true,
    tools:['slack','linear','github','googledrive','microsoft365'],availableRecipes:ready.map(f=>f.slug)}
  const items=decorate(catalog({methods:[],cards:[],destinations:[]}),{},id=>!RECIPES[id]||recipeAvailable(RECIPES[id],released,true))
  const page=query=>libraryPage({items},{kind:'Recipes',query})
  assert.equal(page('').total,75)
  assert.equal(page('SOC2').items[0].librarySlug,'soc-2-path-in-8-steps')
  assert.equal(page('websecurity').items[0].librarySlug,'web-app-security-risks-2025')
  assert.equal(page('Spotify Wrapped').items[0].active,false)
  assert.equal(page('SharePoint').items[0].active,false)
  assert.equal(page('tabletop').items[0].active,true)
  assert.equal(ready.length,74)
  assert(!recipeAvailable(RECIPES['kit-recipe-linear-roadmap'],released,false))
  assert(!recipeAvailable(RECIPES['kit-recipe-linear-roadmap'],released,true,['linear']))
  assert(!fitsAccount('kit-recipe-web-bugs-triage',{...state,tools:['slack']}))
  assert(!fitsAccount('kit-recipe-linear-release-map',{...state,tools:['linear']}))
  assert(!fitsAccount('kit-soc-2-path-in-8-steps',{...state,security:false,teamAdmin:false}))
  assert(!fitsAccount('kit-ransomware-tabletop',{...state,security:false,courseInterest:false}))
  assert(!fitsAccount('kit-web-app-security-risks-2025',{...state,developer:false,tools:[]}))
  assert(recipeSignals(['builtin-course-ransomware-tabletop']).security)
  assert.deepEqual(recipeSignals(['private-task','custom']),recipeSignals([]))
  for (const [id,f] of Object.entries(RECIPES)) {
    if (!f.weight) { assert(!fitsAccount(id,state));continue }
    assert(!fitsAccount(id,{...state,team:false}))
    assert(!fitsAccount(id,{team:true,availableRecipes:state.availableRecipes}),id)
    assert(!fitsAccount(id,{...state,availableRecipes:[]}))
    if(f.itemId) {
      assert(!recipeAvailable(f,new Set(),true))
      assert(!fitsAccount(id,{...state,tried:[f.itemId]}))
    }
    const only={...state,availableRecipes:[f.slug]}
    const key=f.topics[0]
    const mix=mixFor(key,only,[],{},0,1)
    assert(mix.ids.includes(id),id)
    assert(!mixFor(key,only,[{key:'other',mix:{ids:[id]}}])?.ids.includes(id))
    const mail=renderTip({key,ids:mix.ids,address:'Test',remove:'c'.repeat(48),link:'b'.repeat(48)})
    assert(mail.text.includes(f.path) && mail.html.includes(f.asset))
  }
  const seen=new Set()
  for (const lead of ['edit','together','present','course','infographic','start']) {
    for(let n=0;n<500;n++){
      const ids=mixFor(lead,state,[],{},0,1,n/500).ids.filter(id=>RECIPES[id])
      assert(ids.length<=1)
      if(ids.length)seen.add(ids[0])
    }
  }
  assert.deepEqual([...seen].sort(),ready.map(f=>'kit-'+f.slug).sort())
})

test('new public recipe templates appear on refresh without exposing private recipes or sending unreviewed material',async()=>{
  const {catalog}=await import('../web/app/server/tips/catalog.mjs')
  const {isDemo,status}=await import('../web/app/imports/api/common/emailLibraryRows.mjs')
  const next={_id:'builtin-recipe-new',origin:'builtin',status:'published',title:'New recipe',kind:'recipe',spec:'never copied'}
  const items=catalog({cards:[],destinations:[],methods:[],builtins:[
    next,{...next,_id:'builtin-recipe-slack-digest'},{...next,origin:'community'},{...next,status:'draft'}
  ]}).filter(x=>x.name===next.title)
  assert.equal(items.length,1)
  assert(!isDemo(items[0]) && status(items[0])==='Unlinked' && !items[0].spec)
})

test('optional onboarding answers are bounded, private to the caller, aggregated and erasable', async()=>{
  const {readInterests,interestSummary}=await import('../web/app/imports/api/common/onboarding-interests.mjs')
  const {memberInterests}=await import('../web/app/server/tips/interests.mjs')
  for(const bad of [false,[],null,'admin',new Date(),{role:42},{role:'constructor'},{goal:'__proto__'},
    {role:'private free text'},{goal:'audit',userId:'someone'},{email:true},{goal:['plan']}]) {
    assert.equal(readInterests(bad),null)
  }
  const saved={role:'developer',goal:'audit'}
  const row={emailPreference:'unchanged'}
  const check=q=>assert.deepEqual(q,{_id:'me',probe:{$ne:true},'steps.signup':{$exists:true}})
  const people={async findOne(q){check(q);return row},async updateOne(q,change){
    check(q)
    if(change.$unset)delete row.interests
    else Object.assign(row,change.$set)
    return {matchedCount:1}
  }}
  const call=input=>memberInterests({people,id:'me',input})
  assert.deepEqual(await call(),{})
  await call(saved)
  assert.deepEqual(await call(),saved)
  assert.equal(await call({role:'manager',id:'other'}),null)
  assert.deepEqual(await call(),saved)
  assert.deepEqual(interestSummary([row,{interests:{goal:'audit'}},{}]),{
    signups:3,answered:2,roles:[{label:'Developer',n:1}],goals:[{label:'Prepare for SOC 2 or audits',n:2}]
  })
  assert.deepEqual(await call({goal:'plan',role:''}),{goal:'plan'})
  await call({})
  assert.deepEqual(row,{emailPreference:'unchanged'})
})

test('stated goals personalize introductions before role guesses and respect activity, account and send gates',async()=>{
  const {goals,roles}=await import('../web/app/imports/api/common/onboarding-interests.mjs')
  const {RECIPES}=await import('../web/app/server/tips/recipes.mjs')
  const {mixFor,fitsAccount}=await import('../web/app/server/tips/mix.mjs')
  const row={start:0,history:[]}
  const base={canMakeGraphic:true,canStartCourse:true,availableRecipes:Object.values(RECIPES).filter(f=>f.weight).map(f=>f.slug)}
  const lead=(interests,signals={})=>pick(row,{...base,interests,...signals},HOUR)?.key
  assert.equal(lead({role:'developer'}),'diagram')
  assert.equal(lead({role:'developer',goal:'audit'}),'library')
  assert.equal(lead({role:'educator',goal:'plan'}),'plan')
  assert.equal(lead({role:'educator',goal:'course'},{unopened:'a'}),'edit')
  assert.equal(lead({goal:'course'},{courseSlate:'s',slate:'s'}),'course')
  assert.equal(lead({goal:'course'},{canStartCourse:false}),'map')
  assert.equal(lead({goal:'graphic'},{canMakeGraphic:false}),'start')
  assert.equal(lead({role:'designer'},{slate:'s',courseInterest:true,courseSlate:'s'}),'course')
  assert.equal(lead({goal:'course'},{slate:'s',graphicInterest:true,courseSlate:'s'}),'course')
  assert.equal(lead({}),'start')
  assert.equal(pick(row,{...base,interests:{goal:'plan'}},HOUR-1),null)
  assert.equal(pick({...row,history:[{key:'plan',at:HOUR}]},{...base,interests:{goal:'map'}},3*DAY),null)
  for (const role of Object.keys(roles)) for (const goal of [...Object.keys(goals),'']) {
    const interests={role,goal}
    const state={...base,interests}
    const key=lead(interests)
    assert.match(destination(key),/^\/(new|courses|integrations|library)/)
    const mix=mixFor(key,state,[],{},0.01,0.8,0.1)
    assert.equal(new Set(mix.ids).size,3)
    const selected=mix.ids.map(id=>RECIPES[id]).filter(Boolean)
    assert(selected.length<=1)
    assert(selected.every(f=>f.itemId && !f.needs.length && f.group!=='Automation'))
    assert(!fitsAccount('classroom',state))
    assert(!fitsAccount('kit-recipe-linear-roadmap',state))
    assert(!fitsAccount('kit-exercise-incident-tabletop',state))
    assert(!mix.ids.includes('kit-wrapped-3d'))
    if(goal==='audit')assert(mix.ids.includes('kit-soc-2-path-in-8-steps'))
    if(goal==='tabletop')assert(mix.ids.includes('kit-ransomware-tabletop'))
    if(goal==='security')assert(mix.ids.includes('kit-web-app-security-risks-2025'))
    if(goal && goal!=='explore')assert.equal(mix.context,'stated goal')
    assert(!Object.hasOwn(mix,'interests'))
  }
  const known={...base,interests:{goal:'audit'},team:true,shared:true,teamAdmin:true,security:true}
  assert(mixFor('library',known,[],{},.3,.2,.99).ids.includes('kit-soc-2-path-in-8-steps'))
  assert(!mixFor('library',{...known,availableRecipes:[]},[],{}).ids.includes('kit-soc-2-path-in-8-steps'))
  assert(!mixFor('library',{...known,tried:['builtin-infographic-soc-2-path-in-8-steps']},[],{}).ids.includes('kit-soc-2-path-in-8-steps'))
})

test('every supported course has matching preview art, accurate requirements and a single opt-out', async () => {
  const { LIBRARY_COURSES } = await import('../web/app/imports/api/common/learn/library-courses/index.mjs')
  const { renderReminder } = await import('../web/app/server/tips/mail.mjs')
  const { reminderDetails, resumePath } = await import('../web/app/server/tips/course-reminder.mjs')
  for (const entry of LIBRARY_COURSES) {
    const course = reminderDetails('builtin-course-'+entry.slug)
    const mail = renderReminder({ course, link:'f'.repeat(48), metric:'a'.repeat(48), remove:'b'.repeat(48), address:'Sample & City' })
    assert.equal(course.badge, entry.course.badge.name)
    assert.equal(course.team, entry.steps.some(s => s.kind === 'exercise' && s.required !== false))
    assert.equal(mail.text.includes('shared project'),course.team)
    assert(mail.text.includes(course.badge) && mail.text.includes('Open Badges 3.0'))
    assert(mail.html.includes('Sample &amp; City') && mail.html.includes('Unsubscribe from tips'))
    assert(mail.html.includes('finish-'+entry.slug+'.gif'))
    assert(statSync(new URL('../web/app/public/tips/finish-'+entry.slug+'.gif',import.meta.url)).size < 600000)
    assert.equal(mail.headers['List-Unsubscribe-Post'],'List-Unsubscribe=One-Click')
    assert.equal(resumePath('builtin-course-'+entry.slug),'/library/'+entry.slug+'/play')
  }
  assert.equal(resumePath('//bad.example'),null)
})

test('72 hours idle on a published course, never after finishing or moving to a team project', async () => {
  const { unfinishedCourse } = await import('../web/app/server/tips/course-reminder.mjs')
  const now = 15*DAY
  const latest = { _id:'mine', itemId:'builtin-course-security-awareness', updatedAt:new Date(now-3*DAY), version:4 }
  const data = { learnEnrollments:latest, libraryItems:{}, learnProgress:{} }
  const db = { collection: name => ({
    findOne: async filter => {
      if (name === 'learnEnrollments') {
        assert.equal(filter.userId,'user')
        assert.equal(filter.via,'app')
        assert.deepEqual(filter['seen.0'],{ $exists:true })
      }
      if (name === 'learnProgress') assert.equal(filter._id,'mine')
      return data[name]
    },
    distinct: async () => ['team'],
  }) }
  assert.deepEqual(await unfinishedCourse(db,'user',now-1),{waitUntil:now})
  assert.deepEqual(await unfinishedCourse(db,'user',now),{itemId:latest.itemId,done:0})
  data.learnProgress = { updatedAt:new Date(now-HOUR) }
  assert.deepEqual(await unfinishedCourse(db,'user',now),{ waitUntil:now-HOUR+3*DAY })
  data.learnProgress = { steps:{ phishing:{ dwellAt:new Date(1) }, 'check-phishing':{ bestApp:{score:2,max:3} } } }
  assert.deepEqual(await unfinishedCourse(db,'user',now),{ itemId:latest.itemId,done:1 })
  const { LIBRARY_COURSES } = await import('../web/app/imports/api/common/learn/library-courses/index.mjs')
  const steps = LIBRARY_COURSES.find(c=>latest.itemId==='builtin-course-'+c.slug).steps
  data.learnProgress = { steps:Object.fromEntries(steps.map(s=>[s.stepId, { dwellAt:new Date(1), bestApp:{score:3,max:3} }])) }
  assert.equal(await unfinishedCourse(db,'user',now),null,'The path is complete even before the certificate is stamped.')
  data.learnProgress = { credentialId:'signed' }
  assert.equal(await unfinishedCourse(db,'user',now),null)
  data.learnProgress = { completedAt:new Date(now-1) }
  assert.equal(await unfinishedCourse(db,'user',now),null)
  data.learnProgress = {}
  latest.itemId = 'builtin-course-ransomware-tabletop'
  data.learnBuild = { _id:'team' }
  assert.equal(await unfinishedCourse(db,'user',now),null)
  data.libraryItems = null
  assert.equal(await unfinishedCourse(db,'user',now),null)
})

test('course follow-up takes one tip slot, respects the holdout, rechecks before SMTP and tracks only the matching finish', async () => {
  const { makeTips } = await import('../web/app/server/tips/worker.mjs')
  const itemId = 'builtin-course-security-awareness'
  for (const mode of ['mail','control','finished']) {
    let now = 4*DAY, reads = 0
    const sent = []
    const row = { _id:'user', start:0, arm:mode === 'control' ? 'control' : 'mail', history:[], due:now, identity:'address',
      remove:'c'.repeat(48), basis:'explicit', consent:'personalized-tips-v1', consentAt:0 }
    const rows = {
      find:()=>({sort:()=>({limit:()=>row.due <= now ? [structuredClone(row)] : []})}),
      findOne: async () => row,
      updateOne: async (filter, changes) => {
        if (filter.due && row.due !== filter.due) return { modifiedCount:0 }
        if (changes.$push) row.history.push(changes.$push.history)
        for (const [k,v] of Object.entries(changes.$set || changes.$min || {})) {
          if (k.startsWith('history.')) row.history[Number(k.split('.')[1])][k.split('.')[2]]=v
          else row[k]=v
        }
        return {modifiedCount:1}
      },
    }
    const worker = makeTips({ rows, clock:()=>now, live:()=>true, address:'Test',
      account:async()=>({ identity:'address', to:'test@example.invalid' }), state:async()=>({}),
      unfinished:async()=> (++reads===2 && mode==='finished') ? null : { itemId, done:2 }, send:async(_to,m)=>sent.push(m) })
    if (mode==='finished') await worker.tick()
    else await Promise.all([worker.tick(),worker.tick()])
    assert.equal(row.history.length,1)
    assert.equal(row.history[0].key,'resumeCourse')
    assert.equal(sent.length,mode==='mail'?1:0)
    if (mode === 'finished') {
      assert.equal(row.history[0].status,'cancelled')
      assert(!row.stopped)
      continue
    }
    if (mode === 'mail') {
      assert.equal(await worker.follow(row._id,row.history[0].link,false),'/library/security-awareness/play')
      assert.match(sent[0].html,/tip-events\/[a-f0-9]{48}\/main/)
      assert.match(sent[0].text,/2 of 10 required steps/)
      assert.match(sent[0].html,/2 of 10 required steps/)
      assert(!('done' in row.history[0]),'Scores and progress stay out of campaign history')
    }
    now += 2*DAY
    await worker.tick()
    assert.equal(row.history.filter(h=>h.key==='resumeCourse').length,1)
    await worker.action(row._id,'Finish that course','builtin-course-other')
    assert(!row.history[0].goalAt)
    await worker.action(row._id,'Finish that course',itemId)
    assert.equal(row.history[0].goalAt,now)
    const stats = report([row],now+7*DAY,true).cards.find(c=>c.key==='resumeCourse')
    assert.equal(stats.goals,mode==='mail'?1:0)
  }
})

// One due account using the same selector matching as the library tests. Only the
// scheduler cursor, last-slot release and minimum timestamps are specific to tips.
async function dispatchFixture({ before = async () => {}, onSend = async () => {}, lastSlot = false } = {}) {
  const { makeTips } = await import('../web/app/server/tips/worker.mjs')
  const { libraryCollection, matches } = await import('./library-test-stores.mjs')
  const itemId = 'builtin-course-security-awareness'
  const rows = libraryCollection([{
    _id: 'learner', start: 0, arm: 'mail', due: 6 * DAY, identity: 'original', remove: 'b'.repeat(48),
    basis: 'explicit', consent: 'personalized-tips-v1', consentAt: 0,
    history: lastSlot ? [{ key: 'start', at: DAY }, { key: 'edit', at: 4 * DAY }] : [],
  }])
  const row = rows.docs[0]
  rows.find = filter => ({ sort: () => ({ limit: () => matches(row, filter) ? [structuredClone(row)] : [] }) })
  const update = rows.updateOne.bind(rows)
  rows.updateOne = async (filter, { $pop, $min, ...change }) => {
    if (!matches(row, filter)) return { modifiedCount: 0 }
    if ($min) for (const [path, at] of Object.entries($min)) {
      const current = path.split('.').reduce((value, part) => value[part], row)
      if (current == null || at < current) (change.$set ||= {})[path] = at
    }
    const result = await update(filter, change)
    if ($pop && result.modifiedCount) {
      assert.deepEqual($pop, { history: 1 })
      row.history.pop()
    }
    return result
  }
  const f = { row, itemId, now: row.due, live: true, identity: row.identity, sends: 0,
    progress: () => ({ itemId, done: 2 }) }
  const config = {
    rows, clock: () => f.now, live: () => f.live, address: 'Test',
    refresh: async () => {
      if (row.history.at(-1)?.status === 'pending' && !f.checked) {
        f.checked = true
        await before(f)
      }
    },
    account: async () => ({ identity: f.identity, to: 'learner@example.invalid' }),
    unfinished: async () => f.progress(),
    send: async () => { f.sends++; await onSend(f) },
  }
  f.worker = makeTips(config)
  f.replica = makeTips(config)
  f.complete = () => f.replica.action(row._id, 'Finish that course', itemId)
  return f
}

test('a claimed reminder respects a last-minute opt-out, eligibility change, recent visit or finish', async () => {
  for (const [reason, before] of Object.entries({
    unsubscribe: f => f.worker.unsubscribe(f.row.remove),
    held: f => { f.row.regionPending = true },
    consent: f => { delete f.row.consent },
    address: f => { f.identity = 'replacement' },
    returned: f => { f.progress = () => ({ waitUntil: f.now + 3 * DAY }) },
    switched: f => { f.progress = () => ({ itemId: 'builtin-course-ransomware-tabletop' }) },
    expired: f => { f.now = 14 * DAY },
    completed: f => f.complete(),
  })) {
    const f = await dispatchFixture({ before })
    await f.worker.tick()
    assert.equal(f.sends, 0, reason)
    assert.equal(f.row.history[0].status, 'cancelled', reason)
    assert.equal(f.row.history[0].goalAt, undefined, reason)
    if (reason === 'unsubscribe') assert.equal(f.row.reason, 'unsubscribe')
    if (reason === 'address') assert.equal(f.row.reason, 'ineligible')
    if (reason === 'held' || reason === 'completed') assert.equal(f.row.stopped, undefined)
  }
})

test('a pause or failed lookup before sending preserves the last slot for exactly one worker', async t => {
  const warn = t.mock.method(console, 'warn', () => {})
  for (const failure of ['paused', 'lookup']) {
    const f = await dispatchFixture({ lastSlot: true, before: f => {
      if (failure === 'paused') f.live = false
      else f.progress = () => { throw new Error('Progress unavailable') }
    } })
    const previous = structuredClone(f.row.history)
    await f.worker.tick()
    assert.equal(f.sends, 0)
    assert.equal(f.row.stopped, undefined)
    assert.equal(f.row.due, f.now + HOUR)
    assert.deepEqual(f.row.history, previous)
    f.live = true
    f.progress = () => ({ itemId: f.itemId, done: 3 })
    f.now += HOUR
    await Promise.all([f.worker.tick(), f.replica.tick()])
    assert.equal(f.sends, 1)
    assert.equal(f.row.history.length, 3)
    assert.equal(f.row.history[2].status, 'accepted')
    assert.equal(f.row.due, undefined)
  }
  assert.equal(warn.mock.callCount(), 1)
})

test('a finish during mail handoff counts once only on acceptance and an uncertain send is never retried', async () => {
  for (const failed of [false, true]) {
    const f = await dispatchFixture({ onSend: async f => {
      await f.complete()
      assert.equal(report([f.row], f.now + 8 * DAY, true).reminders.mail.eligible, 0)
      if (failed) throw new Error('Provider connection lost')
    } })
    const at = f.now
    await f.worker.tick()
    f.now += 2 * DAY
    await f.complete()
    if (failed) await f.replica.tick()
    assert.equal(f.sends, 1)
    assert.equal(f.row.history[0].goalAt, failed ? undefined : at)
    assert.equal(f.row.history[0].status, failed ? 'failed' : 'accepted')
    assert.equal(report([f.row], at + 7 * DAY, true).reminders.mail.completed, failed ? 0 : 1)
  }
})

test('an old send failure cannot stop or overwrite a replacement enrollment', async () => {
  const f = await dispatchFixture({ onSend: async f => {
    f.row.history = [{ key: 'edit', at: f.now, status: 'accepted', link: 'c'.repeat(48) }]
    throw new Error('Previous send lost')
  } })
  await f.worker.tick()
  assert.equal(f.sends, 1)
  assert.equal(f.row.stopped, undefined)
  assert.equal(f.row.history[0].status, 'accepted')
})

test('a recent learner can keep the last tip slot for a single course follow-up, within the same 14 days', async () => {
  const { makeTips } = await import('../web/app/server/tips/worker.mjs')
  const itemId = 'builtin-course-security-awareness'
  let now = 6*DAY
  const sent = []
  const row = { _id:'user', start:0, arm:'mail', history:[{at:DAY,key:'start'},{at:4*DAY,key:'edit'}], due:now,
    identity:'address', remove:'e'.repeat(48), basis:'explicit', consent:'personalized-tips-v1', consentAt:0 }
  const rows = {
    find:()=>({sort:()=>({limit:()=>row.due <= now ? [structuredClone(row)] : []})}),
    findOne:async()=>row,
    updateOne:async(q,u)=>{
      if (q.due && q.due !== row.due) return { modifiedCount:0 }
      if (u.$push) row.history.push(u.$push.history)
      if (u.$unset) delete row.due
      if (u.$set?.due) row.due = u.$set.due
      return {modifiedCount:1}
    },
  }
  const tips = makeTips({ rows, live:()=>true, clock:()=>now, address:'Test',
    account:async()=>({ identity:'address', to:'test@example.invalid' }), state:async()=>({}),
    unfinished:async()=>now<7*DAY ? { waitUntil:7*DAY } : { itemId,done:9 }, send:async(_to,m)=>sent.push(m) })
  await tips.tick()
  assert.equal(row.history.length,2)
  assert.equal(row.due,7*DAY)
  assert.equal(sent.length,0)
  now=7*DAY
  await Promise.all([tips.tick(),tips.tick()])
  assert.equal(row.history.length,3)
  assert.equal(row.history[2].key,'resumeCourse')
  assert.equal(row.due,undefined)
  assert.equal(sent.length,1)
  assert.match(sent[0].text,/One required step to go/)
})

test('a reminder has one tracked destination, privacy signals work and the redirect never points to a different course', async () => {
  const { engagementHandler } = await import('../web/app/server/tips/engagement.mjs')
  const metric='a'.repeat(48), link='d'.repeat(48)
  let now = DAY
  const event = { key:'resumeCourse', metric, link, at:0, status:'accepted' }
  const row = { _id:'learner', history:[event] }
  const changes=[]
  const handler = engagementHandler({
    findOne:async q=>q['history.metric']===metric ? row : null,
    updateOne:async(q,u)=>{ changes.push(u.$set) },
  },()=>now)
  const request = async (action,headers={}) => {
    const res={ setHeader(k,v){this[k]=v},end(){} }
    await handler({url:'/'+metric+'/'+action,method:'GET',headers},res)
    return res
  }
  for (const action of ['browse','demo0','card1']) assert.equal((await request(action)).statusCode,404)
  await request('main',{purpose:'prefetch'})
  await request('open.png',{dnt:'1'})
  assert.equal((await request('main',{'sec-gpc':'1'})).Location,'https://app.slatebox.com/tips/'+link)
  assert.equal(changes.length,0)
  await request('open.png')
  assert.equal((await request('main')).Location,'https://app.slatebox.com/tips/'+link)
  assert.deepEqual(changes,[{'history.$.openAt':DAY},{'history.$.clickAt':DAY,'history.$.firstClick':'main'}])
  now=8*DAY
  assert.equal((await request('main')).statusCode,302)
  assert.equal(changes.length,2)
  now=30*DAY
  assert.equal((await request('main')).statusCode,404)
})

test('only the required steps in the actual shared course copy can count for its reminder', async () => {
  const { createLearnProgress } = await import('../web/app/server/learn/progress.mjs')
  const { completedTeamCourse } = await import('../web/app/server/tips/course-reminder.mjs')
  const { LIBRARY_COURSES } = await import('../web/app/imports/api/common/learn/library-courses/index.mjs')
  const { libraryCollection } = await import('./library-test-stores.mjs')
  const team = LIBRARY_COURSES.filter(c=>c.steps.some(s=>s.kind==='exercise' && s.required!==false))
  assert.equal(team.length,2)
  for (const course of team) {
    const itemId = 'builtin-course-'+course.slug
    const projectId = 'copy'
    const completion = new Date(5*DAY)
    const required = course.steps.filter(s=>s.required!==false)
    const steps = Object.fromEntries(required.map(s=>[s.stepId,{ dwellAt:new Date(1), credited:true, bestApp:{ score:3,max:3 } }]))
    const source = Object.fromEntries(required.map(s=>[s.stepId,{fromLibrary:itemId}]))
    const builds = libraryCollection([{ _id:projectId,steps:source }])
    const result = []
    const progress = createLearnProgress({ collection:libraryCollection(), onProjectComplete:record=>{
      result.push(completedTeamCourse(builds, record))
    } })
    const learner = { userId:'student', key:'user:student' }
    const credited = () => ({ steps, completedAt:completion })
    await progress.update(projectId,learner,()=>({ steps }))
    await progress.update(projectId,learner,credited)
    await progress.update(projectId,learner,()=>({ credentialId:'badge' }))
    await progress.update('other', {guestId:'guest',key:'guest:guest'},credited)
    await progress.update('lib:'+itemId,learner,credited)
    assert.deepEqual(await Promise.all(result),[itemId])
    const partial = { ...steps }
    delete partial[required[0].stepId]
    assert.equal(await completedTeamCourse(builds,{projectId,steps:partial,completedAt:completion}),null)
    assert.equal(await completedTeamCourse(builds,{projectId:'different',steps,completedAt:completion}),null)
    assert.equal(await completedTeamCourse(builds,{projectId,steps:{'drill-agent':{credited:true}},completedAt:completion}),null)
    await builds.updateOne({_id:projectId},{$set:{['steps.'+required[0].stepId+'.fromLibrary']:'other'}})
    assert.equal(await completedTeamCourse(builds,{projectId,steps,completedAt:completion}),null)
  }
})

test('course rates start at the reminder slot for each group and exclude cancelled sends and late finishes', () => {
  const key='resumeCourse'
  const row=(arm,status,at,goalAt)=>({arm,history:[{key:'start',at:1,status:'accepted'},{key,status,at,goalAt}]})
  const data = report([
    row('mail','accepted',5*DAY,8*DAY),
    row('mail','accepted',6*DAY,7*DAY),
    row('mail','cancelled',4*DAY,8*DAY),
    row('control','withheld',4*DAY,11*DAY),
    row('control','withheld',5*DAY,7*DAY),
  ],12*DAY,true)
  assert.deepEqual(data.reminders,{
    mail:{eligible:2,mature:1,completed:1}, control:{eligible:2,mature:2,completed:1},
  })
})

test('each badge preview is animated and has a distinct illustration even with the badge and heading cropped out', async () => {
  const { createRequire } = await import('node:module')
  const { fileURLToPath } = await import('node:url')
  const { createHash } = await import('node:crypto')
  const { LIBRARY_COURSES } = await import('../web/app/imports/api/common/learn/library-courses/index.mjs')
  const sharp = createRequire(new URL('../web/app/package.json',import.meta.url))('sharp')
  const illustrations = new Set()
  for (const {slug} of LIBRARY_COURSES) {
    const file = fileURLToPath(new URL('../web/app/public/tips/finish-'+slug+'.gif',import.meta.url))
    const info = await sharp(file,{animated:true}).metadata()
    assert(info.format==='gif' && info.pages>=6 && info.width===720 && info.pageHeight===332,slug)
    const digest = async page => createHash('sha256').update(await sharp(file,{page})
      .extract({left:0,top:138,width:380,height:174}).resize(190).removeAlpha().raw().toBuffer()).digest('hex')
    const first=await digest(0), last=await digest(info.pages-1)
    assert.notEqual(first,last,slug+' should show the skill in motion')
    assert(!illustrations.has(last),slug+' needs its own illustration')
    illustrations.add(last)
  }
})
