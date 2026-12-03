// Free Slatebox Pro for teachers and staff: which school an address belongs to
// (web/app/server/education/domains.mjs) and the data it reads (scripts/build-academic-domains.mjs).
// Run: node --test scripts/education-domains.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import {
  PUBLIC_MAIL_PROVIDERS, STUDENT_LABELS, academicDomainOf, domainData, normalizeEmail, studentSignal, useDomainData,
} from '../web/app/server/education/domains.mjs'
import { SWOT_COMMIT, csvFields, districtHosts, websiteHost } from './build-academic-domains.mjs'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const fixture = () => useDomainData({
  academic: {
    suffixes: ['ac.za', 'edu.hk', 'sch.my', 'k12.ak.us'],
    stoplist: ['bigdistrict.net', 'spam.edu.hk', '2011.cqut.edu.cn'],
    domains: ['harvard.edu', 'ox.ac.uk', 'cqut.edu.cn', 'stu.edu.cn', 'schools.nyc.gov', 'spam.edu.hk'],
  },
  k12: { hosts: ['dadeschools.net', 'bigdistrict.net'] },
})

test('an address in one form: lowercase, trimmed, without a +tag; anything else is no address', () => {
  assert.deepEqual(normalizeEmail('  Ana.Lee+Slatebox@FAS.Harvard.EDU '), { address: 'ana.lee@fas.harvard.edu', local: 'ana.lee', domain: 'fas.harvard.edu' })
  assert.equal(normalizeEmail('ana+x+y@mit.edu').address, 'ana@mit.edu')
  for (const bad of ['', 'ana', 'ana@', '@mit.edu', 'a@b@mit.edu', 'ana@mit', 'ana@mit.123', 'ana..lee@mit.edu', '.ana@mit.edu', 'ana@-mit.edu', null, 42, `${'a'.repeat(250)}@mit.edu`, '+tag@mit.edu']) {
    assert.equal(normalizeEmail(bad), null, String(bad))
  }
})

test('the suffix walk: the school is its own domain, found from any subdomain', () => {
  fixture()
  assert.deepEqual(academicDomainOf('ana@fas.harvard.edu'), { recognized: true, track: 'higher-ed', domain: 'harvard.edu' })
  assert.deepEqual(academicDomainOf('ana@ox.ac.uk'), { recognized: true, track: 'higher-ed', domain: 'ox.ac.uk' })
  // an academic suffix swot lists: the label before it is the school
  assert.deepEqual(academicDomainOf('ana@eng.wits.ac.za'), { recognized: true, track: 'higher-ed', domain: 'wits.ac.za' })
  assert.deepEqual(academicDomainOf('ana@hku.edu.hk'), { recognized: true, track: 'higher-ed', domain: 'hku.edu.hk' })
  // a school suffix is K-12
  assert.deepEqual(academicDomainOf('cikgu@smkbukit.sch.my'), { recognized: true, track: 'k12', domain: 'smkbukit.sch.my' })
  // any .edu is higher ed
  assert.deepEqual(academicDomainOf('ana@cs.unlisted.edu'), { recognized: true, track: 'higher-ed', domain: 'unlisted.edu' })
  assert.deepEqual(academicDomainOf('ana@acme.com'), { recognized: false, track: null, domain: 'acme.com', reason: 'unknown' })
  assert.deepEqual(academicDomainOf('not an address'), { recognized: false, track: null, domain: null, reason: 'invalid' })
})

test('the stoplist takes a domain out of swot\'s lists, its subdomains included, but never a district', () => {
  fixture()
  assert.equal(academicDomainOf('a@spam.edu.hk').reason, 'stoplist', 'listed and stopped: stopped')
  assert.equal(academicDomainOf('a@mail.spam.edu.hk').reason, 'stoplist')
  assert.equal(academicDomainOf('a@2011.cqut.edu.cn').reason, 'stoplist', 'a stopped subdomain')
  assert.equal(academicDomainOf('a@cqut.edu.cn').recognized, true, 'its parent is still a school')
  // swot leaves school districts out (its stoplist holds them); the district list answers first
  assert.deepEqual(academicDomainOf('t@bigdistrict.net'), { recognized: true, track: 'k12', domain: 'bigdistrict.net' })
})

test('K-12: a district host from NCES, any <name>.k12.<state>.us, and a school system name', () => {
  fixture()
  assert.deepEqual(academicDomainOf('t@dadeschools.net'), { recognized: true, track: 'k12', domain: 'dadeschools.net' })
  assert.deepEqual(academicDomainOf('t@staff.dadeschools.net'), { recognized: true, track: 'k12', domain: 'dadeschools.net' })
  assert.deepEqual(academicDomainOf('t@mail.abc.k12.ca.us'), { recognized: true, track: 'k12', domain: 'abc.k12.ca.us' })
  assert.deepEqual(academicDomainOf('t@abc.k12.ak.us'), { recognized: true, track: 'k12', domain: 'abc.k12.ak.us' })
  assert.equal(academicDomainOf('t@k12.ca.us').recognized, false, 'the state suffix alone is no school')
  assert.deepEqual(academicDomainOf('t@schools.nyc.gov'), { recognized: true, track: 'k12', domain: 'schools.nyc.gov' })
})

test('public mail providers are never a school, not even on the allow list', () => {
  fixture()
  for (const domain of ['gmail.com', 'outlook.com', 'icloud.com', 'yahoo.com', 'proton.me', 'qq.com']) {
    assert.ok(PUBLIC_MAIL_PROVIDERS.includes(domain), domain)
    assert.deepEqual(academicDomainOf(`teacher@${domain}`, { allow: [{ domain, track: 'k12' }] }), { recognized: false, track: null, domain, reason: 'public-mail' })
  }
  assert.equal(academicDomainOf('t@school.onmicrosoft.com').reason, 'public-mail', 'a bare Microsoft tenant names no school')
})

test('an administrator\'s allow and deny lists win over the data', () => {
  fixture()
  const lists = { allow: [{ domain: 'stmarys-academy.org', track: 'k12' }, { domain: 'spam.edu.hk', track: 'higher-ed' }], deny: ['harvard.edu'] }
  assert.deepEqual(academicDomainOf('t@stmarys-academy.org', lists), { recognized: true, track: 'k12', domain: 'stmarys-academy.org' })
  assert.deepEqual(academicDomainOf('t@mail.stmarys-academy.org', lists), { recognized: true, track: 'k12', domain: 'stmarys-academy.org' })
  assert.equal(academicDomainOf('t@spam.edu.hk', lists).recognized, true, 'allowed over the stoplist')
  assert.deepEqual(academicDomainOf('t@fas.harvard.edu', lists), { recognized: false, track: null, domain: 'harvard.edu', reason: 'denied' })
  assert.equal(academicDomainOf('t@x.harvard.edu', { allow: ['harvard.edu'], deny: ['harvard.edu'] }).reason, 'denied', 'deny wins over allow')
})

test('students: a student subdomain is blocked; a number or a class year is sent to review', () => {
  fixture()
  for (const label of STUDENT_LABELS) assert.equal(studentSignal(`kid@${label}.dadeschools.net`), 'block', label)
  assert.equal(studentSignal('ana@alumni.harvard.edu'), 'block')
  assert.equal(studentSignal('kid@students.unknown-school.org'), 'block', 'blocked even where the school is not known')
  assert.equal(studentSignal('123456@dadeschools.net'), 'review')
  assert.equal(studentSignal('12.3456@dadeschools.net'), 'review')
  assert.equal(studentSignal('2027jdoe@dadeschools.net'), 'review')
  assert.equal(studentSignal('2027jdoe+x@dadeschools.net'), 'review', 'the +tag is gone first')
  assert.equal(studentSignal('ms.lee@dadeschools.net'), null)
  assert.equal(studentSignal('jdoe2027@dadeschools.net'), null)
  assert.equal(studentSignal('ana@stu.edu.cn'), null, 'a university named stu is not a student label')
  assert.equal(studentSignal('ana@harvard.edu'), null)
  assert.equal(studentSignal('nope'), null)
})

test('the district list: one district per host, never a site builder, a government host or a mail provider', () => {
  assert.equal(websiteHost('http://www.lausd.org/'), 'lausd.org')
  assert.equal(websiteHost('www2.district.k12.ca.us/page'), 'district.k12.ca.us')
  assert.equal(websiteHost('HTTPS://Schools.Example.ORG:8080/x?y'), 'schools.example.org')
  assert.equal(websiteHost(''), null)
  assert.equal(websiteHost('not a host'), null)
  assert.deepEqual(csvFields('a,"b, c","d ""e""",'), ['a', 'b, c', 'd "e"', ''])
  const csv = [
    'LEA_NAME,LEAID,SY_STATUS,WEBSITE',
    'One,1,1,http://www.one.org',
    'Two,2,1,http://www.shared.org',
    'Three,3,1,http://shared.org/three',
    'Four,4,1,https://sites.google.com/view/four',
    'Five,5,1,http://five.edlio.com',
    'Six,6,1,http://dys.alabama.gov/school',
    'Seven,7,2,http://www.closed.org',
    'Eight,8,1,http://www.gmail.com',
    'Nine,9,1,http://www.nine.k12.wi.us',
    'Nine again,9,1,http://nine.k12.wi.us/',
  ].join('\n')
  assert.deepEqual(districtHosts(csv), ['nine.k12.wi.us', 'one.org'])
})

test('the shipped data: swot at its pinned commit, minus its stoplist; NCES district hosts', () => {
  const academic = JSON.parse(read('web/app/server/education/data/academic-domains.json'))
  const k12 = JSON.parse(read('web/app/server/education/data/k12-districts.json'))
  assert.equal(academic.source.commit, SWOT_COMMIT)
  assert.match(academic.source.repo, /github\.com\/JetBrains\/swot$/)
  assert.ok(academic.domains.length > 20_000)
  assert.ok(academic.suffixes.includes('ac.za'))
  const stopped = new Set(academic.stoplist)
  assert.equal(academic.domains.filter((domain) => stopped.has(domain)).length, 0, 'no stopped domain left in')
  assert.ok(k12.hosts.length > 10_000)
  assert.match(k12.source.url, /^https:\/\/nces\.ed\.gov\//)
  assert.equal(new Set(k12.hosts).size, k12.hosts.length)
  for (const host of k12.hosts) assert.doesNotMatch(host, /(^|\.)(sites\.google\.com|edlio\.com|finalsite\.net|schoolwires\.net|wixsite\.com|weebly\.com|gmail\.com)$/, host)
  // the real data, read the way the server reads it
  useDomainData({ academic, k12 })
  assert.equal(domainData().domains.has('harvard.edu'), true)
  assert.deepEqual(academicDomainOf('t@dadeschools.net'), { recognized: true, track: 'k12', domain: 'dadeschools.net' })
  assert.deepEqual(academicDomainOf('t@cs.stanford.edu'), { recognized: true, track: 'higher-ed', domain: 'stanford.edu' })
  assert.equal(academicDomainOf('t@gmail.com').recognized, false)
})

test('both sources are credited in THIRD_PARTY.md', () => {
  const notice = read('THIRD_PARTY.md')
  assert.match(notice, /JetBrains swot/)
  assert.ok(notice.includes(SWOT_COMMIT))
  assert.match(notice, /MIT License/)
  assert.match(notice, /Common Core of Data/)
  assert.match(notice, /public domain/i)
})
