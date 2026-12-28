// A button is called what people see on it: somebody who says "click Publish changes" presses that one, and a screen reader
// says what the screen shows. (An aria-label takes the place of the words. MUI's Tooltip writes its title there too,
// unless it is told that it describes: describeChild.)
const plain = (words) => words.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
/** The words on a button, piece by piece as they stand there (a number beside a line of words is two). */
const seen = (el) => {
  const copy = el.cloneNode(true)
  for (const hidden of copy.querySelectorAll('[aria-hidden="true"], svg, style')) hidden.remove()
  const says = (one) => [...one.childNodes].some((node) => node.nodeType === 3 && node.textContent.trim())
  const pieces = [copy, ...copy.querySelectorAll('*')].filter(says)
  return pieces.filter((one) => !pieces.some((other) => other !== one && other.contains(one))).map((one) => one.textContent.replace(/\s+/g, ' ').trim())
}
/** The buttons in `root` with words that their name does not hold: ['words | name']. */
export const misnamed = (root) => [...root.querySelectorAll('button, [role="button"], [role="switch"], [role="radio"], [role="tab"]')].flatMap((el) => {
  const label = el.getAttribute('aria-label')
  return label ? seen(el).filter((words) => plain(words) && !` ${plain(label)} `.includes(` ${plain(words)} `)).map((words) => `${words} | ${label}`) : []
})
