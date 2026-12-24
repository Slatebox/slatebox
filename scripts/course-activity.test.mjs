import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createMemoryDb } from './fakes/mongo-memory.mjs'
import { courseActivity } from '../web/app/server/growth/course-activity.mjs'
import { courseAward } from '../web/app/imports/ui/components/learn/coursePage/courseAward.mjs'
import { LIBRARY_COURSES } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { coursePackContent } from '../web/app/server/learn/course-pack.mjs'

test('all library awards show the badge and actual full-course checks, including both team projects', () => {
  for (const entry of LIBRARY_COURSES) {
    const { course } = coursePackContent(entry).content
    const award = courseAward(course,{ signed:true, slatebox:true })
    assert.equal(award.name, course.badge.name)
    assert.match(award.requirements, /Sign in and finish the full course/)
    assert.ok(award.requirements.includes(course.completion.passMark+'%'),entry.slug)
    assert.match(award.detail,/verification link/)
    if (['ransomware-tabletop','threat-modeling-as-a-team'].includes(entry.slug)) {
      assert.match(award.kind,/Project/)
      assert.match(award.requirements,/live exercise.*project copy.*2 participants/)
    }
  }
})

test('a server without signing offers a record, optional checks do not count, and different thresholds stay separate', () => {
  const c = {title:'Example',completion:{passMark:82},path:[{kind:'check'},{kind:'exercise',required:false},{kind:'check',passMark:60,required:false}]}
  const award = courseAward(c)
  assert.equal(award.name,'Example')
  assert.equal(award.kind,'Completion record')
  assert.match(award.requirements,/82%/)
  assert.doesNotMatch(award.requirements+award.detail,/60%|live|certificate|LinkedIn/)
  c.path.push({kind:'check',passMark:65})
  assert.match(courseAward(c).requirements,/listed score/)
})

test('current enrollments, not duplicate guest telemetry, determine starts. Outcomes belong to the same enrollment', async () => {
  const data = createMemoryDb()
  const db = {collection:name=>data[name]}
  for (const slug of ['gpt','tabletop','private','empty']) {
    await data.libraryItems.insertOne({_id:slug,title:slug,slug,kind:'course',publishedVersion:1,status:'published',
      course:{visibility:slug==='private'?'unlisted':'public'}})
  }
  const now = Date.parse('2026-12-24T15:00Z')
  const start = Date.parse('2026-12-24T06:00Z')
  for (const id of ['alice','guest','staff','probe','student','test','late','old']) {
    await data.users.insertOne({_id:id,isAnonymous:id==='guest',firstTouch:{probe:id==='probe'},
      classroom:{student:id==='student'}, emails:id==='staff'?[{address:'private@company.test',verified:true}]:
        id==='guest'?[{address:'guest-guest@anonymous.slatebox.invalid'}]:id==='test'?[{address:'user@probe.invalid'}]:[]})
  }
  const enroll = async (id,itemId,at=start,extra={}) => data.learnEnrollments.insertOne({_id:itemId+id,
    ...(id==='guest'?{guestId:id}:{userId:id}), itemId,startedAt:new Date(at),via:'app',seen:[],...extra})
  await enroll('alice','gpt',start,{run:'quick',full:true,seen:['a']})
  await enroll('alice','tabletop')
  await enroll('guest','tabletop',start,{run:'quick'})
  await enroll('guest','gpt',start,{via:'agent'})
  await enroll('guest','private')
  for (const id of ['staff','probe','student','test']) await enroll(id,'gpt')
  await enroll('late','gpt',start-1)
  await enroll('old','gpt',start-10*86400000)
  await data.learnProgress.insertOne({_id:'gptalice',completedAt:new Date(now),credentialId:'do-not-emit'})
  for (const step of ['course-start','course-start','course-quick-finale']) await data.growthEvents.insertOne({step,kind:'gpt',at:new Date(now)})
  const [today,week,month] = await courseActivity({db,now,staffDomains:['company.test']})
  assert.equal(today.learners,2)
  assert.equal(today.quickFinales,1)
  assert.equal(today.rows.length,3)
  assert.equal(week.learners,3)
  assert.equal(month.learners,4)
  assert.deepEqual(today.rows.find(r=>r.slug==='gpt'),{slug:'gpt',title:'gpt',starts:1,opened:1,unopened:0,quick:1,continued:1,completed:1,certificates:1})
  assert.equal(today.rows.find(r=>r.slug==='tabletop').unopened,2)
  assert.doesNotMatch(JSON.stringify(today),/alice|private|do-not-emit|staff|probe|@/)
})
