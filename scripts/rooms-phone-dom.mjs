// A very small DOM for running the Join by phone page's script under node --test (scripts/rooms-phone-page.test.mjs):
// elements with attributes, children, text, focus, events and the few selectors the script uses. It is not a
// browser; the runtime proof in a real browser is separate. The page's own elements come from the served HTML
// (only the elements with an id, which is all the script looks up).
import vm from 'node:vm'

class Text {
  constructor(text) {
    this.nodeType = 3
    this.data = String(text)
    this.parentNode = null
  }
  get textContent() {
    return this.data
  }
}

const SELECTOR = /^([a-z0-9]+)?((?:#[\w-]+|\.[\w-]+|\[[\w-]+(?:="?[^"\]]*"?)?\]|:checked)*)$/i

function matchesOne(el, selector) {
  const m = SELECTOR.exec(selector.trim())
  if (!m) throw new Error(`fake DOM: selector ${selector}`)
  if (m[1] && el.tagName !== m[1].toUpperCase()) return false
  const parts = m[2].match(/#[\w-]+|\.[\w-]+|\[[^\]]+\]|:checked/g) || []
  for (const part of parts) {
    if (part[0] === '#' && el.getAttribute('id') !== part.slice(1)) return false
    if (part[0] === '.' && !(el.getAttribute('class') || '').split(/\s+/).includes(part.slice(1))) return false
    if (part === ':checked' && !el.checked) return false
    if (part[0] === '[') {
      const [, name, value] = /^\[([\w-]+)(?:="?([^"]*)"?)?\]$/.exec(part)
      if (!el.hasAttribute(name)) return false
      if (value !== undefined && el.getAttribute(name) !== value) return false
    }
  }
  return true
}

export class FakeElement {
  constructor(tag, doc) {
    this.nodeType = 1
    this.tagName = tag.toUpperCase()
    this.ownerDocument = doc
    this.attributes = new Map()
    this.childNodes = []
    this.parentNode = null
    this.listeners = {}
    this._value = null
    this._checked = null
    this.disabled = false
  }
  get firstChild() {
    return this.childNodes[0] || null
  }
  get children() {
    return this.childNodes.filter((n) => n.nodeType === 1)
  }
  appendChild(node) {
    if (node.parentNode) node.parentNode.removeChild(node)
    node.parentNode = this
    this.childNodes.push(node)
    return node
  }
  removeChild(node) {
    this.childNodes = this.childNodes.filter((n) => n !== node)
    node.parentNode = null
    return node
  }
  setAttribute(name, value) {
    this.attributes.set(name, String(value))
    if (name === 'disabled') this.disabled = true
  }
  getAttribute(name) {
    return this.attributes.has(name) ? this.attributes.get(name) : null
  }
  hasAttribute(name) {
    return this.attributes.has(name)
  }
  removeAttribute(name) {
    this.attributes.delete(name)
  }
  get hidden() {
    return this.attributes.has('hidden')
  }
  set hidden(on) {
    if (on) this.attributes.set('hidden', '')
    else this.attributes.delete('hidden')
  }
  get id() {
    return this.getAttribute('id') || ''
  }
  get value() {
    return this._value ?? this.getAttribute('value') ?? ''
  }
  set value(v) {
    this._value = String(v)
  }
  get checked() {
    return this._checked ?? this.hasAttribute('checked')
  }
  set checked(v) {
    this._checked = Boolean(v)
    // A radio group: one checked.
    if (v && this.getAttribute('type') === 'radio') {
      let root = this
      while (root.parentNode && root.tagName !== 'FORM') root = root.parentNode
      for (const other of root.querySelectorAll('input')) if (other !== this && other.getAttribute('name') === this.getAttribute('name')) other._checked = false
    }
  }
  get textContent() {
    return this.childNodes.map((n) => n.textContent).join('')
  }
  set textContent(text) {
    for (const n of this.childNodes) n.parentNode = null
    this.childNodes = []
    if (text !== '' && text != null) this.appendChild(new Text(text))
  }
  get isConnected() {
    let node = this
    while (node.parentNode) node = node.parentNode
    return node === this.ownerDocument.body
  }
  addEventListener(type, fn) {
    ;(this.listeners[type] ||= []).push(fn)
  }
  dispatch(type, extra = {}) {
    let prevented = false
    const event = { type, target: this, preventDefault: () => (prevented = true), ...extra }
    for (const fn of this.listeners[type] || []) fn(event)
    return !prevented
  }
  click() {
    if (this.disabled) return
    if (this.tagName === 'INPUT' && ['radio', 'checkbox'].includes(this.getAttribute('type'))) {
      this.checked = this.getAttribute('type') === 'radio' ? true : !this.checked
      return
    }
    this.dispatch('click')
    // A submit button submits its form.
    if (this.tagName === 'BUTTON' && this.getAttribute('type') === 'submit') {
      let form = this.parentNode
      while (form && form.tagName !== 'FORM') form = form.parentNode
      if (form) form.dispatch('submit')
    }
  }
  focus() {
    this.ownerDocument.activeElement = this
  }
  *walk() {
    for (const child of this.children) {
      yield child
      yield* child.walk()
    }
  }
  querySelectorAll(selector) {
    const options = selector.split(',')
    return [...this.walk()].filter((el) => options.some((s) => matchesOne(el, s)))
  }
  querySelector(selector) {
    return this.querySelectorAll(selector)[0] || null
  }
}

/** Every element with an id in the served HTML, in order, nested as in the page (attributes copied). */
function elementsFrom(html, doc) {
  const body = doc.body
  const stack = [body]
  const tag = /<(\/?)([a-z0-9]+)([^>]*)>/gi
  const voids = new Set(['input', 'meta', 'br', 'img', 'link'])
  let inBody = false
  let m
  while ((m = tag.exec(html))) {
    const [, closing, name, rest] = m
    const lower = name.toLowerCase()
    if (lower === 'body') {
      inBody = !closing
      continue
    }
    if (!inBody || ['script', 'style', 'noscript'].includes(lower)) continue
    if (closing) {
      if (stack.length > 1 && stack[stack.length - 1].tagName === lower.toUpperCase()) stack.pop()
      continue
    }
    const el = doc.createElement(lower)
    for (const a of rest.matchAll(/([\w-]+)(?:="([^"]*)")?/g)) el.setAttribute(a[1], (a[2] ?? '').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"'))
    stack[stack.length - 1].appendChild(el)
    if (!voids.has(lower) && !rest.trim().endsWith('/')) stack.push(el)
  }
}

export function fakeStorage(entries = new Map()) {
  return {
    entries,
    get length() {
      return entries.size
    },
    key: (i) => [...entries.keys()][i] ?? null,
    getItem: (k) => (entries.has(k) ? entries.get(k) : null),
    setItem: (k, v) => entries.set(k, String(v)),
    removeItem: (k) => entries.delete(k),
  }
}

/**
 * Runs the page's script against the served HTML. base: the server's origin (the script's fetches are relative);
 * path and hash: the address. app: a fake Slatebox app bridge. → { document, window, calls (every fetch: url, method, headers, body), history,
 * close() }.
 */
export function runPhonePage({ html, script, base, path, hash = '', storage = fakeStorage(), app = null }) {
  const document = {
    activeElement: null,
    visibilityState: 'visible',
    listeners: {},
    createElement: (t) => new FakeElement(t, document),
    createTextNode: (t) => new Text(t),
    addEventListener(type, fn) {
      ;(this.listeners[type] ||= []).push(fn)
    },
    getElementById(id) {
      return [...document.body.walk()].find((el) => el.getAttribute('id') === id) || null
    },
  }
  document.body = new FakeElement('body', document)
  elementsFrom(html, document)
  const calls = []
  const replaced = []
  const timers = new Set()
  const controllers = new Set()
  let closed = false
  const location = { pathname: path, hash, href: base + path + hash }
  const window = {
    localStorage: storage,
    ReadableStream: globalThis.ReadableStream,
    TextDecoder: globalThis.TextDecoder,
    AbortController: globalThis.AbortController,
    addEventListener() {},
    // app: stands in for the Slatebox app's WebView bridge (window.ReactNativeWebView), { postMessage(text) }.
    ...(app && { ReactNativeWebView: app }),
  }
  const sandbox = {
    window,
    document,
    location,
    history: {
      replaceState(_state, _title, url) {
        replaced.push(url)
        const [p, h = ''] = String(url).split('#')
        location.pathname = p
        location.hash = h ? `#${h}` : ''
      },
    },
    fetch(url, init = {}) {
      if (closed) return Promise.reject(new TypeError('closed'))
      calls.push({ url: String(url), method: init.method || 'GET', headers: { ...(init.headers || {}) }, body: init.body ?? null })
      const ctrl = new AbortController()
      controllers.add(ctrl)
      init.signal?.addEventListener('abort', () => ctrl.abort())
      return fetch(base + url, { method: init.method || 'GET', headers: init.headers, body: init.body, signal: ctrl.signal })
    },
    setTimeout(fn, ms) {
      const handle = setTimeout(() => {
        timers.delete(handle)
        if (!closed) fn()
      }, ms)
      timers.add(handle)
      return handle
    },
    clearTimeout(handle) {
      timers.delete(handle)
      clearTimeout(handle)
    },
    TextDecoder,
    AbortController,
    console,
  }
  vm.createContext(sandbox)
  vm.runInContext(script, sandbox, { filename: 'phone-page-script.js' })
  return {
    document,
    window,
    storage,
    calls,
    replaced,
    byId: (id) => document.getElementById(id),
    text: () => document.body.textContent,
    close() {
      closed = true
      for (const t of timers) clearTimeout(t)
      for (const c of controllers) c.abort()
    },
  }
}

/** Waits until check() is truthy (polling), or fails with what the page shows. */
export async function waitFor(page, check, what, ms = 4000) {
  const until = Date.now() + ms
  for (;;) {
    const value = check()
    if (value) return value
    if (Date.now() > until) throw new Error(`Timed out waiting for ${what}. The page shows: ${page.text().replace(/\s+/g, ' ').slice(0, 600)}`)
    await new Promise((resolve) => setTimeout(resolve, 15))
  }
}
