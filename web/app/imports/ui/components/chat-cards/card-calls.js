// Small browser helpers the chat's cards share: copying text, and a refusal in plain words.
import { plainError } from '../../../api/common/plain-error.mjs'

/** Copy text to the clipboard (the Clipboard API, else a hidden text box for older browsers). */
export async function copyText(text) {
  const value = String(text ?? '')
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(value)
    return
  }
  const box = document.createElement('textarea')
  box.value = value
  box.setAttribute('readonly', '')
  box.style.position = 'fixed'
  box.style.opacity = '0'
  document.body.appendChild(box)
  box.select()
  document.execCommand('copy')
  box.remove()
}

/** A refusal in plain words: the server's reason, else the fallback (a 404 for a missing presentation). */
export function errorWords(error, notFound = null) {
  if (notFound && (error?.error === 'not_found' || error?.error === 404)) return notFound
  return plainError(error, 'That did not work. Try again.')
}
