// What checking a SAML response may cost (web/app/server/sso/saml-shape.mjs, saml-answers.mjs, xml-order.mjs): the longest
// responses identity providers send are accepted, quickly; anything of another shape is refused before it is parsed; a
// request is answered once, after a few tries; refused answers are counted strictly, good ones are not.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { b64, makeSigner, responseXml, signAssertion } from './fixtures/sso/fake-saml-idp.mjs'
import { openDatabase } from './rooms-mongo.mjs'
import * as saml from '../web/app/server/sso/saml.mjs'
import { SHAPE, samlShape } from '../web/app/server/sso/saml-shape.mjs'
import { createAnswerCount } from '../web/app/server/sso/saml-answers.mjs'
import { SSO_LIMITS, SSO_REFUSED } from '../web/app/server/sso/policy.mjs'
import { documentPosition, knowOrder } from '../web/app/server/sso/xml-order.mjs'
import { WIDER } from '../web/app/server/address-limit.mjs'

const app = fileURLToPath(new URL('../web/app/', import.meta.url))
const fromApp = createRequire(app + 'package.json')
const fromSaml = createRequire(fromApp.resolve('@node-saml/node-saml'))
const { SignedXml } = fromSaml('xml-crypto')
const xmldom = fromSaml('@xmldom/xmldom')

const ORIGIN = 'https://app.slatebox.test'
const idp = await makeSigner()
const connection = { _id: 'conn1', protocol: 'saml', saml: { idpEntityId: 'http://idp.test/entity', ssoUrl: 'https://idp.test/sso', certs: [idp.cert] } }
const parts = { idpEntityId: connection.saml.idpEntityId, spEntityId: saml.spEntityId(ORIGIN, connection), acsUrl: saml.acsUrl(ORIGIN, connection) }
const begin = async (store = saml.memorySamlStore()) => ({ store, ...await saml.beginSamlSignIn({ connection, origin: ORIGIN, store, next: '/', verifier: 'v'.repeat(43) }) })
const respond = (store, xml, more = {}) => saml.completeSamlSignIn({ connection, origin: ORIGIN, store, body: { SAMLResponse: b64(xml) }, ...more })
const good = (requestId, more = {}) => signAssertion(responseXml({ ...parts, inResponseTo: requestId, ...more }), idp)
const timed = async (run) => { const from = performance.now(); await run(); return performance.now() - from }
// (some 60 ms on a laptop for a real one, and at most 200 at the limits; a busy test machine is given room)
const SOON = 3000

/** A second signature, on the whole response, as Okta, AD FS and Entra ID can add. */
function signResponse(xml) {
  const sig = new SignedXml({ privateKey: idp.key, publicCert: idp.cert })
  const c14n = 'http://www.w3.org/2001/10/xml-exc-c14n#'
  sig.addReference({ xpath: "/*[local-name(.)='Response']", digestAlgorithm: 'http://www.w3.org/2001/04/xmlenc#sha256', transforms: ['http://www.w3.org/2000/09/xmldsig#enveloped-signature', c14n] })
  sig.canonicalizationAlgorithm = c14n
  sig.signatureAlgorithm = 'http://www.w3.org/2001/04/xmldsig-more#rsa-sha256'
  sig.computeSignature(xml, { location: { reference: "/*[local-name(.)='Response']/*[local-name(.)='Issuer']", action: 'after' } })
  return sig.getSignedXml()
}

const list = (n, one) => Array.from({ length: n }, (_, i) => one(i))
const EMAIL = '<saml:Attribute Name="email"><saml:AttributeValue>ada@acme.test</saml:AttributeValue></saml:Attribute>'
const typed = (value) => `<saml:AttributeValue xmlns:xs="http://www.w3.org/2001/XMLSchema" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:type="xs:string">${value}</saml:AttributeValue>`
const plain = (value) => `<saml:AttributeValue>${value}</saml:AttributeValue>`
const attribute = (name, values) => `<saml:Attribute Name="${name}" NameFormat="urn:oasis:names:tc:SAML:2.0:attrname-format:unspecified">${values.join('')}</saml:Attribute>`
// the most each provider sends: Google 75 groups, Entra ID 150, AD FS the 1,015 an account can be in (as names and as
// identifiers); Okta names no limit, so as many of its long values as the length allows
const PROVIDERS = {
  google: attribute('groups', list(75, (i) => typed(`Group ${i} of the marketing &amp; sales team`))),
  entra: attribute('http://schemas.microsoft.com/ws/2008/06/identity/claims/groups', list(150, (i) => plain(`3fa85f64-5717-4562-b3fc-${String(i).padStart(12, '0')}`))),
  adfs: attribute('http://schemas.xmlsoap.org/claims/Group', list(1015, (i) => plain(`CN=Group ${i},OU=Security Groups,OU=Europe,DC=corp,DC=acme,DC=test`)))
    + attribute('http://schemas.microsoft.com/ws/2008/06/identity/claims/groupsid', list(1015, (i) => plain(`S-1-5-21-1004336348-1177238915-682003330-${1000 + i}`))),
  okta: attribute('groups', list(1500, (i) => typed(`App_Slatebox_${i}`))),
}
const from = (provider, requestId, indent = false) => {
  const xml = responseXml({ ...parts, inResponseTo: requestId }).replace(/<saml:AttributeStatement>.*<\/saml:AttributeStatement>/s, `<saml:AttributeStatement>${EMAIL}${PROVIDERS[provider]}</saml:AttributeStatement>`)
  return `<?xml version="1.0" encoding="UTF-8"?>${indent ? xml.replaceAll('><', '>\r\n      <') : xml}`
}

test('the longest responses Google, Entra ID, AD FS and Okta send sign in, signed once or twice, on one line or indented', async () => {
  for (const provider of Object.keys(PROVIDERS)) {
    for (const [what, make] of Object.entries({
      'assertion signed': (id) => signAssertion(from(provider, id), idp),
      'both signed': (id) => signResponse(signAssertion(from(provider, id), idp)),
      'indented': (id) => signAssertion(from(provider, id, provider !== 'okta'), idp),
    })) {
      const { store, requestId } = await begin()
      const xml = make(requestId)
      const ms = await timed(async () => assert.equal((await respond(store, xml)).claims.email, 'ada@acme.test', `${provider}, ${what}`))
      assert.ok(ms < SOON, `${provider}, ${what}: ${Math.round(ms)} ms`)
      assert.ok(samlShape(xml).elements < SHAPE.elements * 0.6, `${provider}, ${what}: well inside the limit`)
    }
  }
})

test('responses of another shape, or as long as they may be, are refused soon', async () => {
  const S = {
    'very many elements': '<a/>'.repeat(80_000),
    'as many elements as allowed': '<a/>x'.repeat(4900),
    'elements and entities': ('<a/>' + '&lt;'.repeat(14)).repeat(4900),
    'very deep': '<a>'.repeat(20_000) + '</a>'.repeat(20_000),
    'never closed': '<a>'.repeat(4900) + 'x'.repeat(300_000),
    'each its own name': list(4900, (i) => `<a${i}></a${i}>`).join('') + 'x'.repeat(200_000),
    'many attributes': `<a ${list(25_000, (i) => `b${i}="" `).join('')}/>`,
    'many namespaces': `<a ${list(9000, (i) => `xmlns:b${i}="u" `).join('')}>${'<a/>'.repeat(4900)}</a>`,
    'namespaces within namespaces': list(25, (d) => `<a ${list(60, (i) => `xmlns:b${d}_${i}="u" `).join('')}>`).join('') + '<a/>'.repeat(4800) + '</a>'.repeat(25),
    'comments': '<!--a-->x'.repeat(4900),
    'instructions': '<?a b?>'.repeat(4900),
    'a long text': 'x'.repeat(350_000),
    'a long tag': `<a${' '.repeat(350_000)}/>`,
    'a long tag that never ends': `<a${' b=""'.repeat(9000)}${' '.repeat(300_000)}`,
  }
  for (const [what, junk] of Object.entries(S)) {
    const { store, requestId } = await begin()
    const xml = good(requestId).replace('</saml:AttributeStatement>', `${junk}</saml:AttributeStatement>`)
    assert.ok(b64(xml).length <= 500_000, what)
    const ms = await timed(() => assert.rejects(respond(store, xml), { code: 'saml' }, what))
    assert.ok(ms < SOON, `${what}: ${Math.round(ms)} ms`)
  }
})

test('the shape: well-formed tags closed in order, and nothing hidden from the count', () => {
  const ok = (xml) => samlShape(xml).ok
  for (const xml of ['<a/>', '<?xml version="1.0"?>\n<a b="1" c=\'2\'\n d = "x>y"><b:c>t &amp; u</b:c><!-- <x> --><![CDATA[ <y> ]]></a >\n']) assert.equal(ok(xml), true, xml)
  for (const xml of [
    '', 'text', '<a>', '</a>', '<a></b>', '<a><b></a></b>', '<a b=1/>', '<a b/>', '<a b="<c/>"/>', '<a b=x"><c/><d e="">', '<a b="1"c="2"/>', '< a/>', '<a', '<a b="',
    '<!DOCTYPE a [<!ENTITY b "c">]><a/>', '<!-- <a/>', '<![CDATA[ <a/>', '<?a <b/>?><c/>', '<?!a?><b/>',
  ]) assert.equal(ok(xml), false, xml)
  const n = SHAPE.elements
  assert.deepEqual(samlShape('<a/>'.repeat(n)), { ok: true, elements: n })
  assert.deepEqual(samlShape('<a/>'.repeat(n * 10)), { ok: false, elements: n + 1 })
  assert.equal(ok('<a>'.repeat(SHAPE.depth) + '</a>'.repeat(SHAPE.depth)), true)
  assert.equal(ok('<a>'.repeat(SHAPE.depth + 1) + '</a>'.repeat(SHAPE.depth + 1)), false)
})

test('a request is used up by its first good answer, and by a few that are not', async () => {
  const bad = (id) => good(id).replace('ada@acme.test', 'eve@acme.test')
  let { store, requestId } = await begin()
  for (let i = 1; i < saml.REQUEST_TRIES; i += 1) await assert.rejects(respond(store, bad(requestId)), { code: 'saml' })
  assert.equal((await respond(store, good(requestId))).claims.email, 'ada@acme.test', 'the last try still signs in')
  await assert.rejects(respond(store, good(requestId)), { code: 'saml', message: 'InResponseTo is not valid' })
  ;({ store, requestId } = await begin())
  await Promise.all(list(saml.REQUEST_TRIES, () => assert.rejects(respond(store, bad(requestId)), { code: 'saml', message: 'Invalid signature' })))
  await assert.rejects(respond(store, good(requestId)), { code: 'saml', message: 'InResponseTo is not valid' }, 'no more tries')
})

test('tries are counted in the database too, all servers together', async (t) => {
  const { db, close } = await openDatabase('slatebox_saml_')
  t.after(close)
  let at = Date.now()
  const store = saml.mongoSamlStore(db.collection('ssoRequests'), { now: () => at })
  await store.put('k', 'v', new Date(at + 1000))
  const seen = await Promise.all(list(12, () => store.look('k', 5)))
  assert.equal(seen.filter((value) => value === 'v').length, 5)
  assert.equal(await store.get('k'), 'v')
  assert.equal(await store.look('none', 5), null)
  await store.put('k', 'w', new Date(at + 1000))
  assert.equal(await store.look('k', 5), 'w', 'a new request starts again')
  at += 2000
  assert.equal(await store.look('k', 5), null, 'expired')
  // a whole sign-in over it
  at = Date.now()
  const { requestId } = await begin(store)
  assert.equal((await respond(store, good(requestId))).claims.email, 'ada@acme.test')
  await assert.rejects(respond(store, good(requestId)), { code: 'saml' })
})

test('refused answers are counted strictly, good ones not at all', async () => {
  const office = '192.0.2.7'
  const admit = createAnswerCount({ now: () => 0 })
  const as = (elements) => admit(office, elements)
  for (let i = 0; i < 2000; i += 1) as(3000)()
  const some = list(SSO_REFUSED.long.perAddress, () => as(3000))
  assert.throws(() => as(3000), { code: 'too-many' })
  // the long ones ran out: the place taken among all of them is given back
  for (let i = SSO_REFUSED.long.perAddress; i < SSO_REFUSED.any.perAddress; i += 1) as(50)
  assert.throws(() => as(50), { code: 'too-many' })
  assert.equal(typeof admit('198.51.100.1', 50), 'function', 'another address is not held back')
  some[0]()
  some[0]()
  as(50)
  assert.throws(() => as(50), { code: 'too-many' }, 'given back once')
  for (const { perAddress, busy, everyone } of [SSO_REFUSED.any, SSO_REFUSED.long]) assert.ok(perAddress * WIDER < busy && busy < everyone)
  assert.ok(SSO_LIMITS.answer.perAddress >= SSO_LIMITS.start.perAddress * 2, 'as many as an address can start, and again')
  // through a sign-in: an answer that is good gives its place back, one that is refused does not, whatever refused it
  let kept = 0
  const more = { admit: () => { kept += 1; return () => { kept -= 1 } } }
  const { store, requestId } = await begin()
  await respond(store, good(requestId), more)
  assert.equal(kept, 0)
  await assert.rejects(respond(store, good(requestId), more))
  await assert.rejects(respond(store, '<a>', more))
  assert.equal(kept, 2)
  await assert.rejects(respond(store, good(requestId), { admit: () => { throw new Error('full') } }), { message: 'full' }, 'nothing is checked')
})

test('the route counts an answer before its body is read, by the address the proxy saw', () => {
  const index = readFileSync(app + 'server/sso/index.js', 'utf8')
  assert.match(index, /const tooManyAnswers = createRequestLimit\(SSO_LIMITS\.answer\)\nconst admitAnswer = createAnswerCount\(\)/)
  const early = index.indexOf("handlers.use('/sso/saml', (req, res, next)")
  assert.ok(early > 0 && early < index.indexOf("handlers.use('/sso/saml', form,"))
  assert.match(index.slice(early, early + 300), /req\.method === 'POST' && tooManyAnswers\(req\)/)
  assert.match(index, /admit: \(elements\) => admitAnswer\(requestBucket\(req\), elements\)/)
})

test('the order of nodes is the one xpath finds by itself, in every copy of it, also after the document changed', () => {
  const NodeProto = (() => {
    let proto = Object.getPrototypeOf(new xmldom.DOMParser().parseFromString('<a/>', 'text/xml'))
    while (Object.getPrototypeOf(proto) !== Object.prototype) proto = Object.getPrototypeOf(proto)
    return proto
  })()
  assert.equal(typeof NodeProto.compareDocumentPosition, 'function', 'the copy node-saml parses with has it')
  const copies = [fromSaml('xpath'), createRequire(fromSaml.resolve('xml-crypto'))('xpath'), createRequire(fromSaml.resolve('xml-encryption'))('xpath')]
  let seed = 7
  const roll = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n) }
  const make = (deep) => {
    const own = list(roll(4), (i) => ` ${['b', 'c', 'x:d', 'ID'][i]}="${roll(9)}"`).join('')
    const inside = deep ? list(roll(6), () => [() => make(deep - 1), () => 'text', () => '<!--c-->', () => '<![CDATA[d]]>', () => make(0)][roll(5)]()).join('') : ''
    const name = 'abc'[roll(3)]
    return `<${name}${own}>${inside}</${name}>`
  }
  // (not namespace::, which nothing here asks for: xpath cannot order those nodes by itself)
  const QUERIES = ['//*', '//node()', '//@*', '//*[@ID]', './/*[local-name(.)="b"]', '//*|//@*|//text()', '//b/ancestor::*', '//b/following-sibling::node()', '//b/preceding::*', '/*/*', '//@*/..']
  let compared = 0
  for (let round = 0; round < 150; round += 1) {
    const doc = new xmldom.DOMParser().parseFromString(`<r xmlns:x="u" xmlns:y="v">${make(4)}${make(3)}</r>`, 'text/xml')
    for (let change = 0; change < 3; change += 1) {
      for (const xpath of copies) {
        for (const query of QUERIES) {
          const ours = xpath.select(query, doc)
          const method = Object.getOwnPropertyDescriptor(NodeProto, 'compareDocumentPosition')
          delete NodeProto.compareDocumentPosition
          let theirs
          try { theirs = xpath.select(query, doc) } finally { Object.defineProperty(NodeProto, 'compareDocumentPosition', method) }
          assert.equal(ours.length, theirs.length, query)
          for (let i = 0; i < ours.length; i += 1) assert.ok(ours[i] === theirs[i], `${query}: ${i}`)
          compared += ours.length
        }
      }
      const all = copies[0].select('//*[parent::*]', doc)
      if (!all.length) break
      const one = all[roll(all.length)]
      if (roll(2)) one.parentNode.removeChild(one)
      else if (one !== one.parentNode.firstChild) one.parentNode.insertBefore(one, one.parentNode.firstChild)
    }
  }
  assert.ok(compared > 50_000, String(compared))
  // the method as the standard has it, and not put over a later version's own
  const doc = new xmldom.DOMParser().parseFromString('<a b=""><c/><d/></a>', 'text/xml')
  const [a, c, d] = [doc.documentElement, ...Array.from(doc.documentElement.childNodes)]
  assert.deepEqual([documentPosition(a, a), documentPosition(a, c), documentPosition(c, a), documentPosition(c, d), documentPosition(d, c), documentPosition(a.attributes[0], c)], [0, 20, 10, 4, 2, 4])
  const mine = NodeProto.compareDocumentPosition
  knowOrder()
  assert.equal(NodeProto.compareDocumentPosition, mine)
})
