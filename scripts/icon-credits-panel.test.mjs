import './pay-sheet-render-hooks.mjs'
import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { none } from './dom-assert.mjs'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

// The settings panel's icon credits (IconCredits.jsx) follow the slate while the panel stays open:
// it renders from the currentSlate atom's value, which Canvas sets again after every change (its own,
// and a collaborator's note added, deleted or given a picture). This renders the real component once
// and changes the slate under it, never remounting: an icon added shows its set's credit, a second
// set adds its line, and the icon removed takes the credits away. No timer, no polling.

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const appImport = (name) => import(pathToFileURL(appRequire.resolve(name)).href)
const { JSDOM } = await appImport('jsdom')
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/canvas/x', pretendToBeVisual: true })
const win = dom.window
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MutationObserver', 'Event', 'CustomEvent']) {
  Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
}
after(() => win.close())

const React = (await import('app:react')).default
const { createRoot } = await import('app:react-dom/client')
const { flushSync } = await import('app:react-dom')
const { default: IconCredits } = await import('../web/app/imports/ui/components/slate/IconCredits.jsx')
const h = React.createElement

// The atom's value: the slate as Canvas exports it (nodes: [{ options }]), a new object each change.
const slateWith = (...images) => ({ options: { id: 's' }, nodes: [{ options: { id: 'a', text: 'files' } }, ...images.map((image, i) => ({ options: { id: `i${i}`, image } }))] })

test('the panel updates as icons are added and removed, without remounting', () => {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  let mounts = 0
  function Counted(props) {
    React.useEffect(() => { mounts += 1 }, [])
    return h(IconCredits, props)
  }
  const show = (slate) => flushSync(() => root.render(h(Counted, { slate })))
  const credits = () => host.querySelector('[data-icon-credits]')

  show(slateWith())
  none(credits(), 'no vendor icon, no credits')
  show(slateWith('/sbimages/icons/aws-icons/simple-storage-service.png'))
  assert.equal(credits()?.getAttribute('data-icon-credits'), 'aws-icons')
  assert.match(host.textContent, /AWS Architecture Icon.*License: https:\/\/creativecommons\.org\/licenses\/by-nd\/2\.0\//)
  show(slateWith('/sbimages/icons/aws-icons/simple-storage-service.png', '/sbimages/icons/kubernetes-icons/pod.svg'))
  assert.equal(credits().getAttribute('data-icon-credits'), 'kubernetes-icons aws-icons')
  assert.match(host.textContent, /Kubernetes Icons Set/)
  show(slateWith())
  none(credits(), 'the icons gone, the credits go')
  assert.equal(mounts, 1, 'one mount throughout')
  root.unmount()
  host.remove()
})

test('no polling: the panel reads the atom; Canvas sets it again for a collaborator\'s note change', () => {
  const panel = readFileSync(new URL('../web/app/imports/ui/components/slate/IconCredits.jsx', import.meta.url), 'utf8')
  assert.doesNotMatch(panel, /setInterval|setTimeout/)
  assert.match(readFileSync(new URL('../web/app/imports/ui/components/slate/SlateSettings.jsx', import.meta.url), 'utf8'), /<IconCredits slate=\{slate\} \/>/)
  const canvas = readFileSync(new URL('../web/app/imports/ui/pages/Canvas.jsx', import.meta.url), 'utf8')
  assert.match(canvas, /drawTheirs\.current\(\/\^onNodes\?\(Added\|Deleted\|ImageChanged\)\$\/\.test\(String\(pkg\?\.type \?\? ''\)\)\)/)
  assert.match(canvas, /drawTheirs\.current \?\?= gathered\(drawsTheirs\(\{[^}]*drawSlate: \(\) => contextuallySetSlate\(slate\.current\),\n\s*drawBar: \(\) => setBarTick\(\(t\) => t \+ 1\),\n/) // (what it does: keep-equal.test.mjs)
})
