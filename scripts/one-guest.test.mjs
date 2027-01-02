// Two tabs a new visitor opens at once are one guest (web/app/imports/api/common/one-guest.mjs). The browser here keeps one
// sign-in for all its tabs, and each tab takes over the one stored last, as accounts-base does every 3 seconds. A slate
// belongs to the guest who made it. In a running app: two-new-tabs.spec.mjs.
// Run: node --import ./scripts/one-engine.mjs --test scripts/one-guest.test.mjs
import test, { mock } from 'node:test'
import assert from 'node:assert/strict'
import { GUEST_LOCK, oneGuest, WAIT_MS } from '../web/app/imports/api/common/one-guest.mjs'

const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms) })
/** navigator.locks, as far as it is used here: one holder at a time, in order; a request that is given up is refused. */
function lockManager() {
  const names = new Map(), busy = new Map()
  return {
    names,
    request(name, { signal, ifAvailable }, turn) {
      if (ifAvailable && busy.get(name)) return Promise.resolve().then(() => turn(null))
      busy.set(name, (busy.get(name) ?? 0) + 1)
      const before = names.get(name) ?? Promise.resolve()
      const gone = new Promise((_, refuse) => signal?.addEventListener('abort', () => refuse(new DOMException('given up', 'AbortError'))))
      const mine = Promise.race([before, gone]).then(() => turn({ name }))
      names.set(name, Promise.allSettled([before, mine]))
      const over = () => busy.set(name, busy.get(name) - 1)
      mine.then(over, over)
      return mine
    },
  }
}
/** One browser: what it stores, its lock, and the guests the server made. */
function browser({ locks = lockManager(), dead = [] } = {}) {
  const world = { token: null, made: 0, locks }
  world.tab = ({ slow = 10, fails = false } = {}) => {
    const tab = { user: null, seen: null }
    const signIn = async (token) => {
      await wait(5)
      if (dead.includes(token)) throw new Error('no longer good')
      tab.user = token.slice(6); world.token = token; tab.seen = token
    }
    tab.start = () => oneGuest({
      locks, stored: () => world.token, adopt: signIn,
      make: async () => { await wait(slow); if (fails) throw new Error('refused'); await signIn('token:g' + (world.made += 1)) },
    })
    tab.poll = async () => { if (world.token !== tab.seen) await signIn(world.token) }
    return tab
  }
  return world
}

test('two new tabs at once: one guest, and each tab keeps the slate it made', async () => {
  const one = browser(), tabs = [one.tab(), one.tab({ slow: 1 })]
  const slates = await Promise.all(tabs.map(async (tab) => { await tab.start(); return { tab, owner: tab.user } }))
  for (const tab of tabs) await tab.poll()
  assert.equal(one.made, 1)
  for (const { tab, owner } of slates) assert.equal(tab.user, owner, 'the slate is still this tab\'s own')
})

test('the same without a lock (an old browser): as before, a guest in each tab', async () => {
  const one = browser({ locks: null }), tabs = [one.tab(), one.tab()]
  await Promise.all(tabs.map((tab) => tab.start()))
  assert.equal(one.made, 2)
})

test('five tabs at once are one guest too', async () => {
  const one = browser(), tabs = [1, 2, 3, 4, 5].map(() => one.tab())
  await Promise.all(tabs.map((tab) => tab.start()))
  assert.equal(one.made, 1)
  assert.deepEqual([...new Set(tabs.map((tab) => tab.user))], ['g1'])
})

test('a stored sign-in that is no longer good: this tab makes its own guest', async () => {
  const one = browser({ dead: ['token:old'] }), tab = one.tab()
  one.token = 'token:old'
  await tab.start()
  assert.equal(tab.user, 'g1')
})

test('the first tab\'s guest is refused: that is told there, once, and the next tab makes one', async () => {
  const one = browser(), first = one.tab({ fails: true }), second = one.tab()
  const [a, b] = await Promise.allSettled([first.start(), second.start()])
  assert.equal(a.reason?.message, 'refused')
  assert.equal(b.status, 'fulfilled')
  assert.equal(second.user, 'g1')
})

test('a tab that is stuck holds the others up for a few seconds only', async (t) => {
  mock.timers.enable({ apis: ['setTimeout'] })
  t.after(() => mock.timers.reset())
  const locks = lockManager()
  locks.request(GUEST_LOCK, { signal: new AbortController().signal }, () => new Promise(() => {}))
  let made = 0
  const starts = oneGuest({ locks, stored: () => null, adopt: assert.fail, make: async () => { made += 1; return 'made' } })
  await new Promise(setImmediate)
  mock.timers.tick(WAIT_MS - 1); await new Promise(setImmediate)
  assert.equal(made, 0)
  mock.timers.tick(1)
  assert.equal(await starts, 'made')
  assert.equal(made, 1)
})

test('a page that may not use locks makes its guest all the same', async () => {
  const locks = { request: async () => { throw new DOMException('not here', 'SecurityError') } }
  assert.equal(await oneGuest({ locks, stored: () => null, adopt: assert.fail, make: async () => 'made' }), 'made')
})

test('a browser that shows another tab\'s sign-in a moment late (Safari): still one guest', async () => {
  const locks = lockManager()
  let made = 0, shown = null
  const start = () => oneGuest({
    locks, stored: () => shown, adopt: async (token) => token,
    make: async () => { const token = 'g' + (made += 1); setTimeout(() => { shown = token }, 60); return token },
  })
  assert.deepEqual(await Promise.all([start(), start()]), ['g1', 'g1'])
  assert.equal(made, 1)
})
