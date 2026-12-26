// What an editor is told when a board hides its answers again and something already handed out was made with them. Pure.
/** talk: whether a published talk was: it leaves them out now by itself; links: how many shared links still show them. → the words, or ''. */
export function stillShownWords({ talk = false, links = 0 } = {}) {
  return [talk ? 'The published presentation leaves these answers out while they are hidden.' : '',
    links ? `${links} shared ${links === 1 ? 'link still shows' : 'links still show'} these answers.` : ''].filter(Boolean).join(' ')
}
