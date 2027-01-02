// The first page of /login and /signup, painted by the server (server/first-load/auth-shell.mjs), and the app's form taking
// over from it (imports/api/common/auth-hand-off.mjs): its words are the app's, it says nothing a server hides and nothing
// about the visitor, a form sent early is kept and never becomes an address, and what was typed and pressed arrives.
// (scripts/auth-shell.spec.mjs does the same with the app and real browsers.)
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { JSDOM } from 'jsdom'
import { AUTH_SHELL_ID, authShell, authShellLost, dropAuthShell, onEarlyPasskey, setAsideAuthShell, takeOverAuthShell } from '../web/app/imports/api/common/auth-hand-off.mjs'
import { AUTH_CHUNKS, afterFirstSlate } from '../web/app/imports/api/client/first-load.mjs'
import { AGAIN_KEY, AGAIN_MS, LATE_MS, LATE_WORDS, authFormHandler, authShellHead, authShellHtml, authShellPage } from '../web/app/server/first-load/auth-shell.mjs'
import { AUTH_BUDGET, BOOT_PATHS, SERVER_PAGES, budgetFor, overBudget } from './boot-tbt-budget.mjs'
import { SIGNED_IN_BEFORE_KEY, loginWelcome, registrationCopy } from '../web/app/imports/ui/common/accountCopy.mjs'
import { PASSKEY_WORDS } from '../web/app/imports/ui/passkeys/passkey-copy.mjs'

const app = new URL('../web/app/', import.meta.url)
const read = (path) => readFileSync(new URL(path, app), 'utf8')
const WAYS = { passkeys: true, social: ['google', 'github', 'microsoft'], school: ['clever', 'classlink'] }
const opened = []
test.after(() => { for (const dom of opened) dom.window.close() })
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// The page as a browser gets it: the shell, then the app's root, then the splash.
// clock: the page's own waits are moved on by hand (clock.go), none runs by itself.
function open(address, { ways = WAYS, sso = {}, storage = {}, session = {}, passkeys = true, coarse = false, dark = false, clock = null } = {}) {
  const url = new URL(address, 'https://app.example')
  const page = /signup/.test(address) ? 'signup' : 'login'
  const dom = new JSDOM(`<!DOCTYPE html><html><head></head><body>${authShellHtml(page, { ways, sso })}<div id="react-target"></div><div id="sb-boot"></div></body></html>`, {
    url: url.href,
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    beforeParse(win) {
      for (const [key, value] of Object.entries(storage)) win.localStorage.setItem(key, value)
      for (const [key, value] of Object.entries(session)) win.sessionStorage.setItem(key, value)
      win.matchMedia = (query) => ({ matches: query.includes('pointer') ? coarse : dark })
      if (passkeys) win.PublicKeyCredential = function PublicKeyCredential() {}
      if (clock) { win.setTimeout = clock.set; win.clearTimeout = clock.clear }
    },
  })
  opened.push(dom)
  const doc = dom.window.document
  const part = (name) => doc.querySelector(`#${AUTH_SHELL_ID} [data-auth="${name}"]`)
  return { dom, win: dom.window, doc, part, shell: () => authShell(doc) }
}
// Waits that pass when told: go(ms) runs what is due by then, in order, each at its own time.
function handClock() {
  let now = 0
  let id = 0
  const due = new Map()
  return {
    set: (run, ms = 0) => { id += 1; due.set(id, { run, at: now + ms }); return id },
    clear: (key) => { due.delete(key) },
    go: (ms) => {
      const end = now + ms
      for (;;) {
        const next = [...due].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at || a[0] - b[0])[0]
        if (!next) break
        due.delete(next[0])
        now = next[1].at
        next[1].run()
      }
      now = end
    },
  }
}
const words = (el) => el.textContent.replace(/\s+/g, ' ').trim()

// The app's own form, as much of it as the hand-off reads; heard: what reached it, in order.
function appForm({ doc, win }, html = '') {
  const root = doc.createElement('div')
  root.innerHTML = `<button data-auth="mode">Dark mode</button><form><input id="email"><input id="password" type="password"><button type="submit">Sign in</button></form><button data-auth="link">Link</button>${html}`
  doc.getElementById('react-target').append(root)
  const heard = []
  root.querySelector('form').addEventListener('submit', (event) => { event.preventDefault(); heard.push(`sent ${root.querySelector('#email').value} ${root.querySelector('#password').value}`) })
  root.addEventListener('input', (event) => heard.push(`input ${event.target.id}`))
  root.addEventListener('click', (event) => { const b = event.target.closest('button'); if (b && !b.closest('form')) heard.push(`click ${b.dataset.auth || b.dataset.socialProvider || b.id}`) })
  return { root, heard, take: (more = {}) => takeOverAuthShell({ root, page: 'login', win, ...more }) }
}

test('both pages come with their form, in the app\'s own words', () => {
  const login = open('/login')
  assert.equal(words(login.doc.querySelector('h1')), loginWelcome(false).heading)
  assert.equal(words(login.doc.querySelector('.lede')), loginWelcome(false).lede)
  const signup = open('/signup')
  const copy = registrationCopy({ guest: true, intent: 'signup' })
  assert.equal(words(signup.doc.querySelector('h1')), copy.heading)
  assert.equal(words(signup.doc.querySelector('.lede')), copy.lede)
  assert.equal(words(signup.part('submit')), copy.action)
  assert.equal(words(signup.part('dismiss')), copy.dismiss)
  assert.equal(words(login.part('passkey')), PASSKEY_WORDS.signIn)
  // every word written here is in the app's page
  const source = read('imports/ui/pages/Login.jsx') + read('imports/ui/sso/sso-sign-in.jsx')
  for (const name of ['forgot', 'link', 'create', 'start', 'sso']) assert.ok(source.includes(words(login.part(name))), words(login.part(name)))
  assert.ok(source.includes('New to Slatebox?'))
  assert.ok(read('imports/ui/common/Register.jsx').includes('At least 8 characters.'))
  // someone who signed in on this browser before is welcomed back, as Login.jsx does
  assert.equal(words(open('/login', { storage: { [SIGNED_IN_BEFORE_KEY]: '1' } }).doc.querySelector('h1')), loginWelcome(true).heading)
})

test('a password manager knows the fields, and each has its name', () => {
  for (const [path, email, password] of [['/login', 'username webauthn', 'current-password'], ['/signup', 'email', 'new-password']]) {
    const page = open(path)
    assert.equal(page.part('email').autocomplete, email)
    assert.equal(page.part('password').autocomplete, password)
    for (const name of ['email', 'password']) assert.equal(page.doc.querySelectorAll(`label[for="${page.part(name).id}"]`).length, 1)
    assert.equal(page.part('password').type, 'password')
    // its fields never share an id with the app's, which are in the document at the same time
    assert.equal(page.doc.getElementById('email'), null)
  }
})

test('a form sent early is kept; without the script it is a POST, so nothing typed is ever an address', async () => {
  for (const path of ['/login', '/signup']) {
    const page = open(path)
    const form = page.doc.querySelector('form')
    assert.equal(form.method, 'post')
    assert.equal(form.getAttribute('action'), path)
    page.part('email').value = 'ada@example.invalid'
    const event = new page.win.Event('submit', { bubbles: true, cancelable: true })
    form.dispatchEvent(event)
    assert.equal(event.defaultPrevented, true)
    assert.equal(page.win.sbAuth.want, 'submit')
    assert.equal(page.part('submit').getAttribute('aria-busy'), 'true')
    assert.equal(page.win.location.href, `https://app.example${path}`)
    // the kept state holds no word of what was typed
    assert.ok(!JSON.stringify(page.win.sbAuth).includes('ada'))
  }
  // the listener is there before the form is
  const html = authShellHtml('login', { ways: WAYS })
  assert.ok(html.indexOf('addEventListener("submit"') < html.indexOf('<form'))
})

test('sent past the script, the form brings the person back to the page: nothing in it is read, echoed or put in an address', () => {
  const answer = (method, url) => {
    const req = { method, url, get body() { throw new Error('the form was read') }, on() { throw new Error('the form was read') } }
    const seen = { headers: {}, next: 0 }
    authFormHandler()(req, { setHeader: (name, value) => { seen.headers[name] = value }, set statusCode(code) { seen.status = code }, end: (body) => { seen.body = body } }, () => { seen.next += 1 })
    return seen
  }
  assert.deepEqual(answer('POST', '/login'), { headers: { Location: '/login', 'Cache-Control': 'no-store' }, next: 0, status: 303, body: undefined })
  assert.equal(answer('POST', '/signup/?password=x//evil.example').headers.Location, '/signup')
  for (const [method, url] of [['GET', '/login'], ['HEAD', '/signup'], ['POST', '/login/x'], ['POST', '/api/v1/login'], ['POST', '/'], ['POST', '//evil.example/login']]) assert.equal(answer(method, url).next, 1, `${method} ${url}`)
  assert.match(read('server/startup.js'), /app\.use\(authFormHandler\(\)\)[\s\S]{0,120}WebApp\.connectHandlers\.use\(app\)/)
})

test('typing on after sending it early takes the press back: half a password is never sent by itself', async () => {
  const typing = (page, name, inputType = 'insertText') => page.part(name).dispatchEvent(new page.win.InputEvent('input', { bubbles: true, inputType }))
  for (const want of ['submit', 'link']) {
    const page = open('/login')
    if (want === 'submit') page.doc.querySelector('form').dispatchEvent(new page.win.Event('submit', { bubbles: true, cancelable: true }))
    else page.win.sbAuth.want = want
    // a password manager's fill, told late, is not typing
    page.part('password').dispatchEvent(new page.win.Event('input', { bubbles: true }))
    typing(page, 'password', 'insertReplacementText')
    assert.equal(page.win.sbAuth.want, want)
    typing(page, 'password')
    assert.equal(page.win.sbAuth.want, null)
    assert.equal(page.part('submit').hasAttribute('aria-busy'), false)
    const { heard, take } = appForm(page)
    take()
    await wait(20)
    assert.deepEqual(heard, [])
  }
  // a provider's button is not about what is typed
  const page = open('/login')
  page.win.sbAuth.want = 'social:google'
  typing(page, 'email')
  assert.equal(page.win.sbAuth.want, 'social:google')
})

test('when the app does not come, the form says so and offers to try again; another site\'s script is not the app', () => {
  const fail = (page, src) => {
    const script = page.doc.createElement('script')
    script.type = 'text/plain'
    script.src = src
    page.doc.head.append(script)
    script.dispatchEvent(new page.win.Event('error'))
  }
  for (const path of ['/login', '/signup']) {
    for (const how of ['script', 'stopped']) {
      const page = open(path)
      page.doc.querySelector('form').dispatchEvent(new page.win.Event('submit', { bubbles: true, cancelable: true }))
      const again = page.doc.querySelector('[data-auth-again]')
      const late = page.doc.querySelector('[data-auth-late]')
      assert.equal(late.getAttribute('role'), 'status')
      assert.match(page.doc.querySelector('[data-auth-heard]').textContent, /still loading/)
      fail(page, 'https://chat.example/sdk.js')
      assert.equal(again.hidden, true)
      if (how === 'script') { fail(page, '/abc.js?meteor_js_resource=true'); page.doc.dispatchEvent(new page.win.Event('DOMContentLoaded')) } else authShellLost(page.win)
      assert.equal(again.hidden, false)
      assert.match(late.textContent, /did not finish loading/)
      assert.equal(page.part('submit').hasAttribute('aria-busy'), false, 'nothing is under way')
      assert.equal(page.win.sbAuth.want, 'submit')
    }
  }
  assert.match(read('client/main.jsx'), /onUncaughtError: \(error, info\) => \{\n\s*authShellLost\(\)/)
  authShellLost(open('/login', { storage: { 'Meteor.loginToken': 'x' } }).win) // no form here: nothing to say
})

// What a waiting page says: the words of its strip, whether the strip is up, whether Try again is there, and every time words were set.
function waiting(page) {
  const late = page.doc.querySelector('[data-auth-late]')
  const button = page.doc.querySelector('[data-auth-again]')
  const said = []
  const text = Object.getOwnPropertyDescriptor(page.win.Node.prototype, 'textContent')
  Object.defineProperty(late, 'textContent', { configurable: true, get() { return text.get.call(this) }, set(value) { said.push(value); text.set.call(this, value) } })
  return { now: () => [late.textContent, page.doc.querySelector('[data-auth-strip]').classList.contains('on'), !button.hidden], said, late }
}
const send = (page) => page.doc.querySelector('form').dispatchEvent(new page.win.Event('submit', { bubbles: true, cancelable: true }))
const typeOn = (page) => page.part('password').dispatchEvent(new page.win.InputEvent('input', { bubbles: true, inputType: 'insertText' }))
const { slow, stuck, lost } = LATE_WORDS

test('a page still without the app after 10 s says so by itself, and offers Try again after 45 s; each is said once and what was typed stays', () => {
  assert.deepEqual([LATE_MS, AGAIN_MS], [10000, 45000])
  for (const [path, sso] of [['/login', {}], ['/signup', {}], ['/login', { enabled: true, only: true }]]) {
    const clock = handClock()
    const page = open(path, { clock, sso })
    const { now, said, late } = waiting(page)
    const typed = sso.only ? [] : [['email', 'ada@example.invalid'], ['password', 'half a pass']]
    for (const [name, value] of typed) page.part(name).value = value
    clock.go(9999)
    assert.deepEqual(now(), ['', false, false], `${path} before 10 s`)
    clock.go(1)
    assert.deepEqual(now(), [slow, true, false], `${path} at 10 s: a slow line is on its way, so nothing to press yet`)
    clock.go(34999)
    assert.deepEqual(now(), [slow, true, false])
    clock.go(1)
    assert.deepEqual(now(), [stuck, true, true], `${path} at 45 s`)
    assert.equal(late.getAttribute('role'), 'status', 'a screen reader hears it')
    clock.go(300000)
    assert.deepEqual(said, [slow, stuck])
    for (const [name, value] of typed) assert.equal(page.part(name).value, value)
    assert.equal(page.win.sbAuth.want, null, 'nothing is sent by itself')
    assert.ok(!/ada|half/.test(JSON.stringify(page.win.sbAuth) + late.textContent))
  }
})

test('however often it is pressed, no wait gets longer: the words, Try again and the end come at their time', () => {
  for (const every of [3000, 9000, 14000]) {
    const clock = handClock()
    const page = open('/login', { clock })
    const { now, said } = waiting(page)
    const at = {}
    for (let t = 0; t < 120000; t += 1000) {
      if (t % every === 0) send(page)
      clock.go(1000)
      if (now()[1]) at.words ??= t + 1000
      if (now()[2]) at.again ??= t + 1000
      if (now()[0] === lost) at.lost ??= t + 1000
    }
    assert.deepEqual(at, { words: 10000, again: 45000, lost: 90000 }, `pressed every ${every} ms`)
    assert.deepEqual(said, [slow, stuck, lost], 'and each is said once')
  }
})

test('a page whose code failed says so at once, and nothing after it says that it is still loading', () => {
  const clock = handClock()
  const page = open('/login', { clock })
  const { now, said } = waiting(page)
  clock.go(2000)
  authShellLost(page.win)
  assert.deepEqual(now(), [lost, true, true])
  send(page)
  clock.go(300000)
  assert.deepEqual(said, [lost])
})

test('a press is heard while the words are up, and one taken back leaves them', () => {
  const clock = handClock()
  const page = open('/login', { clock })
  const { now } = waiting(page)
  clock.go(10000)
  send(page)
  assert.equal(page.win.sbAuth.want, 'submit')
  assert.equal(page.part('submit').getAttribute('aria-busy'), 'true')
  assert.deepEqual(now(), [slow, true, false])
  typeOn(page)
  assert.equal(page.win.sbAuth.want, null)
  assert.deepEqual(now(), [slow, true, false])
  clock.go(35000)
  assert.deepEqual(now(), [stuck, true, true])
})

test('Try again brings the email address back, once and in this tab only; the password is typed again', () => {
  for (const path of ['/login', '/signup']) {
    const clock = handClock()
    const page = open(path, { clock })
    page.part('email').value = 'ada@example.invalid'
    page.part('password').value = 'half a pass'
    clock.go(AGAIN_MS)
    assert.equal(page.win.sessionStorage.length, 0, 'nothing is kept before Try again')
    page.doc.querySelector('[data-auth-again]').click() // (jsdom reloads nothing)
    const kept = { ...page.win.sessionStorage }
    assert.deepEqual(kept, { [AGAIN_KEY]: 'ada@example.invalid' })
    assert.equal(page.win.localStorage.length, 0)
    const back = open(path, { session: kept })
    assert.equal(back.part('email').value, 'ada@example.invalid')
    assert.equal(back.part('password').value, '')
    assert.equal(back.win.sessionStorage.length, 0, 'taken out at once')
  }
  // also where this page is not the one to show
  assert.equal(open('/login', { session: { [AGAIN_KEY]: 'ada@example.invalid' }, storage: { 'Meteor.loginToken': 'x' } }).win.sessionStorage.length, 0)
  // a page with no fields has nothing to bring back
  const only = open('/login', { sso: { enabled: true, only: true } })
  only.doc.querySelector('[data-auth-again]').click()
  assert.equal(only.win.sessionStorage.length, 0)
})

test('the words wait for a finger that is down, and never come once the page is the app\'s or another\'s', () => {
  const clock = handClock()
  const page = open('/login', { clock })
  const { now } = waiting(page)
  page.part('link').dispatchEvent(new page.win.Event('pointerdown', { bubbles: true }))
  clock.go(12000)
  assert.deepEqual(now(), ['', false, false], 'nothing comes up between press and release')
  page.win.dispatchEvent(new page.win.Event('pointerup'))
  clock.go(1000)
  assert.deepEqual(now(), [slow, true, false])

  const taken = handClock()
  const mine = open('/login', { clock: taken })
  const seen = waiting(mine)
  send(mine)
  dropAuthShell(mine.doc)
  taken.go(200000)
  assert.deepEqual(seen.said, [])
  const none = handClock()
  open('/login', { clock: none, storage: { 'Meteor.loginToken': 'x' } })
  none.go(200000)
})

test('the words are the page\'s last part, in a strip that stays at the bottom of the screen, above nothing anybody could miss', () => {
  // (where it lies at every size, with every way to sign in, is measured in a browser: scripts/auth-shell-strip.spec.mjs)
  for (const path of ['/login', '/signup']) {
    const page = open(path)
    const strip = page.doc.querySelector('[data-auth-strip]')
    assert.equal(strip.parentNode, page.shell())
    assert.equal(strip.previousElementSibling.tagName, 'MAIN')
    assert.ok(strip.querySelector('[data-auth-late]') && strip.querySelector('[data-auth-again]'))
    assert.match(page.doc.querySelector('style').textContent, /\.strip\{position:sticky;bottom:0;/)
  }
})

test('the strip never lies over the button that was pressed, nor over Sign in: the page moves up under it, once', () => {
  // the boxes as a phone has them: the strip's top at 600 of 664, the page moved by what it is scrolled
  const placed = (at) => {
    const clock = handClock(), page = open('/login', { clock }), shell = page.shell()
    const box = (el, top, height, still) => { el.getBoundingClientRect = () => { const y = top - (still ? 0 : shell.scrollTop); return { top: y, bottom: y + height, left: 16, right: 374, width: 358, height } } }
    Object.defineProperty(page.win, 'innerHeight', { value: 664, configurable: true })
    box(page.doc.querySelector('[data-auth-strip]'), 600, 64, true)
    box(page.part('submit'), at, 48)
    return { page, shell, clock, box }
  }
  for (const [at, moved, why] of [[580, 36, 'half under the strip'], [520, 0, 'clear of it'], [700, 0, 'below the screen: nobody sees it yet, so nothing moves']]) {
    const { shell, clock } = placed(at)
    clock.go(10_000)
    assert.equal(shell.scrollTop, moved, why)
    clock.go(35_000)
    assert.equal(shell.scrollTop, moved, `${why}, and Try again moves nothing more`)
  }
  // another button was pressed: that one stays in sight
  const { page, shell, clock, box } = placed(900), google = page.doc.querySelector('[data-auth="google"]') ?? page.doc.querySelector('main button:not([data-auth=submit])')
  box(google, 590, 44)
  google.setAttribute('aria-busy', 'true')
  clock.go(10_000)
  assert.equal(shell.scrollTop, 42)
})

test('the app\'s form has its first values before it takes over, and is sent once however often it is pressed', () => {
  const register = read('imports/ui/common/Register.jsx')
  assert.match(register, /setFormVals\(form\)\n\s*setIsSubmitting\(false\)\n\s*setFilled\(true\)/)
  assert.match(register, /\{isAnon && filled && <AuthTakeOver page="signup"/)
  const login = read('imports/ui/pages/Login.jsx')
  assert.match(login, /if \(ssoRequired \|\| sending\.current\) return/)
  assert.match(login, /sending\.current = true[\s\S]{0,120}Meteor\.loginWithPassword\(em, pwd, \(err\) => \{\n\s*sending\.current = false/)
  // under reduced motion nothing turns
  assert.match(authShellHtml('login'), /@media \(prefers-reduced-motion:reduce\)\{#sb-auth \.b\[aria-busy\]::after\{animation:none\}\}/)
  // under "SSO only", where they were going (?next=) goes with the sign-in; home is no place asked for
  assert.match(read('imports/ui/sso/sso-sign-in.jsx'), /const back = next && next !== '\/' \? next : query\.get\('next'\)/)
})

test('"SSO only" names no other way in, whatever else the server has; there is no sign-up form under it', () => {
  const html = authShellHtml('login', { ways: WAYS, sso: { enabled: true, only: true, label: 'Sign in with Example Co' } })
  for (const hidden of [/google/i, /github/i, /microsoft/i, /clever/i, /classlink/i, /passkey"/, /<form/, /<input/, /\/signup"/, /\/start"/]) assert.doesNotMatch(html.replace(/<script>.*?<\/script>/gs, ''), hidden)
  assert.match(html, /Sign in with Example Co/)
  assert.equal(authShellPage('/signup', { ssoOnly: true }), null)
  assert.equal(authShellPage('/login', { ssoOnly: true }), 'login')
  assert.equal(authShellPage('/signup'), 'signup')
  for (const path of ['/login/ada@example.invalid', '/login-link/abc', '/recover', '/', '/signup/x']) assert.equal(authShellPage(path), null)
  // what a server does not have is not there either
  const plain = authShellHtml('login')
  for (const hidden of [/data-auth="social/, /data-auth="school/, /data-auth="passkey"/, /data-auth="company"/]) assert.doesNotMatch(plain, hidden)
  // the same setting decides here and in the page's head
  assert.match(read('server/startup.js'), /authShellPage\(pathname, \{ ssoOnly: ssoOnly\(\), inviteOnly: setupAppliesHere && signupMode\(Meteor\.settings\) === 'invite' \}\)/)
  // nor a sign-up form on a server that takes in only people it invited: what was typed there could go nowhere
  assert.equal(authShellPage('/signup', { inviteOnly: true }), null)
  assert.equal(authShellPage('/login', { inviteOnly: true }), 'login')
})

test('a setting\'s words are text, never markup; an unknown provider is left out', () => {
  const html = authShellHtml('login', { ways: { social: ['google', '"><img src=x>'], school: ['constructor'] }, sso: { enabled: true, label: '<img src=x onerror=1>' } })
  assert.doesNotMatch(html, /<img src=x/)
  assert.doesNotMatch(html, /constructor/)
  // nor does anything but the two names and the label come from the settings
  const secret = authShellHtml('login', { ways: WAYS, sso: { enabled: true, label: 'SSO', clientSecret: 'shh', issuer: 'https://idp.example' } })
  assert.doesNotMatch(secret, /shh|idp\.example/)
})

test('the page stays hidden for a session, for another address, and where the page starts with something else', () => {
  const gone = (address, options) => assert.equal(open(address, options).shell(), null, address)
  const shown = (address, options) => assert.equal(open(address, options).shell()?.hidden, false, address)
  shown('/login')
  shown('/login/')
  shown('/signup?to=start')
  gone('/login', { storage: { 'Meteor.loginToken': 'x' } })
  gone('/signup', { storage: { 'Meteor.loginToken:/:abc': 'x' } })
  gone('/login?pay=business&plan=yearly')
  gone('/login?sso=denied')
  gone('/library') // the HTML the service worker keeps for another address
  // the splash is still there under it, and the app's page is not shut
  const member = open('/login', { storage: { 'Meteor.loginToken': 'x' } })
  assert.ok(member.doc.getElementById('sb-boot'))
  assert.equal(member.doc.getElementById('react-target').hasAttribute('inert'), false)
})

test('shown, it is the only page to a keyboard and a screen reader, and the field has focus where a keyboard is', async () => {
  const page = open('/login')
  await wait(20)
  assert.equal(page.doc.getElementById('react-target').hasAttribute('inert'), true)
  assert.equal(page.doc.getElementById('sb-boot'), null)
  assert.equal(page.doc.activeElement, page.part('email'))
  const phone = open('/login', { coarse: true, passkeys: false })
  assert.notEqual(phone.doc.activeElement, phone.part('email'))
  assert.equal(phone.part('passkey').hidden, true)
  assert.equal(page.part('passkey').hidden, false)
  // hidden is not shown, whatever the button's own look says (its display came later in the same stylesheet)
  const look = (at, el) => at.win.getComputedStyle(el).display
  assert.equal(look(phone, phone.part('passkey')), 'none')
  assert.equal(look(page, page.part('passkey')), 'flex')
  assert.equal(look(page, page.doc.querySelector('[data-auth-again]')), 'none')
})

test('a link\'s query goes on to Create an account, in the browser only', () => {
  const request = 'a'.repeat(32)
  assert.equal(open(`/login?oauth=${request}`).part('create').getAttribute('href'), `/signup?oauth=${request}`)
  assert.equal(open('/login').part('create').getAttribute('href'), '/signup')
  assert.equal(open(`/signup?oauth=${request}`).doc.querySelector('[data-auth-note]').hidden, false)
  assert.equal(open('/signup?oauth=nothex').doc.querySelector('[data-auth-note]').hidden, true)
})

test('the app takes over: what was typed, the field, the caret and the press, then the first page is gone', async () => {
  const page = open('/login')
  await wait(20)
  page.part('email').value = 'ada@example.invalid'
  page.part('password').value = 'correct horse'
  page.part('password').focus()
  page.part('password').setSelectionRange(3, 5)
  page.doc.querySelector('form').dispatchEvent(new page.win.Event('submit', { bubbles: true, cancelable: true }))
  const { root, heard, take } = appForm(page)
  take()
  assert.equal(page.shell(), null)
  assert.equal(page.win.sbAuth, undefined)
  assert.equal(page.doc.getElementById('react-target').hasAttribute('inert'), false)
  const password = root.querySelector('#password')
  assert.equal(page.doc.activeElement, password)
  assert.deepEqual([password.selectionStart, password.selectionEnd], [3, 5])
  await wait(20)
  assert.deepEqual(heard, ['input email', 'input password', 'sent ada@example.invalid correct horse'])
})

test('a press waits for its button; nothing pressed presses nothing', async () => {
  const page = open('/login')
  page.part('social:google').click() // a click a script makes is not a person's
  assert.equal(page.win.sbAuth.want, null)
  page.win.sbAuth.want = 'social:google'
  const { root, heard, take } = appForm(page)
  take({ ready: () => false }) // asked for something: it does not wait for the rest of the page
  assert.equal(page.shell(), null)
  await wait(20)
  assert.deepEqual(heard, [])
  root.insertAdjacentHTML('beforeend', '<button data-social-provider="google">Google</button>')
  await wait(120)
  assert.deepEqual(heard, ['click google'])

  const quiet = open('/login')
  const other = appForm(quiet)
  other.take()
  await wait(20)
  assert.deepEqual(other.heard, [])
})

test('it waits for a press, letters being composed and the server\'s ways to sign in, but not for ever', async () => {
  for (const busy of ['down', 'ime']) {
    const page = open('/login')
    page.win.sbAuth[busy] = true
    appForm(page).take({ limit: 200 })
    assert.ok(page.shell(), busy)
    page.win.sbAuth[busy] = false
    await wait(80)
    assert.equal(page.shell(), null, busy)
  }
  const page = open('/login')
  appForm(page).take({ ready: () => false, limit: 100 })
  await wait(30)
  assert.ok(page.shell())
  await wait(160)
  assert.equal(page.shell(), null)
})

test('a passkey press goes to the passkey button\'s own code, whichever is there first', async () => {
  for (const early of [true, false]) {
    const page = open('/login')
    page.win.sbAuth.want = 'passkey'
    let asked = 0
    let off = () => {}
    if (early) off = onEarlyPasskey(() => { asked += 1 })
    appForm(page).take()
    if (!early) off = onEarlyPasskey(() => { asked += 1 })
    assert.equal(asked, 1)
    off()
  }
})

test('light or dark chosen on the first page is the app\'s too', async () => {
  const page = open('/login')
  page.part('mode').click()
  assert.equal(page.shell().className, 'sb-dark')
  assert.equal(page.win.localStorage.getItem('mui-mode'), 'dark')
  assert.equal(page.win.sbAuth.want, null)
  const { heard, take } = appForm(page)
  take()
  assert.deepEqual(heard, ['click mode'])
})

test('the page goes when the person goes, and steps aside, keeping the words, when the app could not load', () => {
  const page = open('/login')
  page.part('email').value = 'ada@example.invalid'
  setAsideAuthShell(page.doc)
  assert.equal(page.shell().style.display, 'none')
  const { root, take } = appForm(page)
  take()
  assert.equal(root.querySelector('#email').value, 'ada@example.invalid')
  const left = open('/login')
  dropAuthShell(left.doc)
  assert.equal(left.shell(), null)
  // a form that is not this page's does not take it
  const wrong = open('/login')
  wrong.part('email').value = 'ada@example.invalid'
  const signup = appForm(wrong)
  signup.take({ page: 'signup' })
  assert.equal(signup.root.querySelector('#email').value, '')
  assert.match(read('client/main.jsx'), /if \(pathname !== first\.current\) dropAuthShell\(\)/)
})

test('their chunks are asked for as the app starts; the enterprise chunk waits for the form', async () => {
  assert.deepEqual(Object.keys(AUTH_CHUNKS), ['/login', '/signup'])
  const prefetch = read('client/canvas-prefetch.js')
  for (const id of Object.values(AUTH_CHUNKS).flat()) assert.ok(prefetch.includes(`'${id}': () => import('${id}')`), id)
  const page = open('/login')
  let ran = 0
  afterFirstSlate(page.win, () => { ran += 1 }, { every: 10, authQuiet: 40, idleTimeout: 10 })
  page.win.dispatchEvent(new page.win.Event('keydown')) // typing is not a call for it
  await wait(60)
  assert.equal(ran, 0)
  dropAuthShell(page.doc)
  for (const end = Date.now() + 10000; !ran && Date.now() < end;) await wait(10)
  await wait(100)
  assert.equal(ran, 1)
})

test('both pages are in the boot budget, at what was measured', () => {
  for (const path of ['/login', '/signup']) {
    assert.ok(BOOT_PATHS.includes(path))
    assert.equal(budgetFor(path), AUTH_BUDGET)
  }
  assert.ok(SERVER_PAGES.includes(AUTH_SHELL_ID))
  assert.ok(AUTH_BUDGET.cls <= 0.005 && AUTH_BUDGET.lcpMs <= 600)
  assert.deepEqual(overBudget({ tbtMs: 100, cls: 0.006, lcpMs: 100 }, AUTH_BUDGET).length, 1)
  assert.match(authShellHead(), /rel="preload"[^>]*as="font"/)
})

test('Sign up looks like Sign in: the same bar, heading, fields and full-width buttons, on the first page and in the app (design walk 2026-12-21)', () => {
  const login = open('/login'), signup = open('/signup')
  const rules = (page) => page.doc.querySelector('style').textContent + [...page.doc.querySelectorAll('style')].map((x) => x.textContent).join('')
  const rule = (page, name) => rules(page).match(new RegExp(`#${page.shell().id} ${name}\\{[^}]*\\}`, 'g')).join('')
  for (const name of ['header', '\\.brand', 'main', 'h1', '\\.lede', '\\.w', '\\.go']) assert.equal(rule(signup, name), rule(login, name), name)
  assert.equal(signup.doc.querySelector('.brand').textContent, login.doc.querySelector('.brand').textContent)
  assert.equal(signup.doc.querySelector('.brand').closest('a'), null, 'no link out of a form that is saving a slate')
  assert.equal(signup.part('submit').className, login.part('submit').className)
  const app = read('imports/ui/common/Register.jsx'), signIn = read('imports/ui/pages/Login.jsx')
  for (const look of ['"Archivo Narrow", "Archivo Narrow Wait", Arial, sans-serif', 'fontSize: { xs: 44, md: 56 }, lineHeight: 1.02', "textAlign: 'center', fontSize: 17, lineHeight: 1.45, mb: 3", 'maxWidth="xs"', 'mt: 2, mb: 1, borderRadius: 6']) {
    assert.ok(app.includes(look), look)
    assert.ok(signIn.includes(look), look)
  }
  assert.doesNotMatch(app, /<AppBar|<Avatar|LockOutlined/)
})
