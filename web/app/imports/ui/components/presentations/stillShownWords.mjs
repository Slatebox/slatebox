// What an editor is told when a board hides its answers again and something already handed out still shows them. Pure.
/** talk: whether a published talk does; links: how many shared links do. → the sentence, or '' when nothing does. */
export function stillShownWords({ talk = false, links = 0 } = {}) {
  const what = [talk ? 'a published talk' : '', links ? `${links} shared ${links === 1 ? 'link' : 'links'}` : ''].filter(Boolean)
  if (!what.length) return ''
  const words = `${what.join(' and ')} still ${what.length > 1 || links > 1 ? 'show' : 'shows'} these answers.`
  return words[0].toUpperCase() + words.slice(1)
}
