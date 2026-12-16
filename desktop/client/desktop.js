const one = selector => document.querySelector(selector)
const statusText = one('#status')
const form = one('#server')
const address = one('#address')
one('kbd').textContent = (/Mac/.test(navigator.platform) ? '⌘ ⇧ O' : 'Ctrl + Shift + O') + '  ·  Switch'
window.desktop.lastServer().then(value => {
  if (value && !address.value) {
    address.value = value
    one('#hint').textContent = value
  }
})
window.desktop.onStatus(text => { statusText.textContent = text })
async function connect(mode) {
  if (document.body.ariaBusy === 'true') return
  document.body.ariaBusy = 'true'
  const buttons = document.querySelectorAll('button, input')
  buttons.forEach(element => { element.disabled = true })
  statusText.className = 'waiting'
  statusText.textContent = 'Connecting…'
  try {
    const result = await window.desktop.connect(mode, address.value)
    statusText.textContent = result.error || result.message || ''
    statusText.className = result.error ? 'error' : ''
    if (mode === 'server' && !result.error) one('#hint').textContent = await window.desktop.lastServer()
  } catch {
    statusText.textContent = 'Connection interrupted. Try again.'
    statusText.className = 'error'
  } finally {
    buttons.forEach(element => { element.disabled = false })
    document.body.ariaBusy = 'false'
  }
}
document.querySelectorAll('button[data-mode]').forEach(button => button.onclick = () => connect(button.dataset.mode))
one('#self').onclick = () => {
  form.hidden = !form.hidden
  one('#self').setAttribute('aria-expanded', String(!form.hidden))
  statusText.textContent = ''
  if (!form.hidden) address.focus()
}
form.onsubmit = event => { event.preventDefault(); connect('server') }
