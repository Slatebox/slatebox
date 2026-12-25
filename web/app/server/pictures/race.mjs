// Two places to ask for pictures, where the second is asked only when the first is slow or fails. Used while Google's search
// still answers (methods/images.js searchPictures): nobody waits long in front of an empty panel, and the open collections'
// share of a minute is only used when they are really asked.

/** Why one was ended when the other had answered: nothing failed. */
export const ANSWERED = 'another had answered'

/**
 * Whoever answers first with pictures is the answer, and the only one: what is shown is never swapped.
 *   first(signal)   asked at once; signal ends it when the other answered, or after firstMs
 *   second(signal)  asked at once when the first fails, else after secondAfterMs without an answer; signal ends it when the first's
 *                   answer is the one shown (when its own is, what it still waits for goes on: it is kept for the next search)
 *   hasPictures(answer)
 * The first saying "nothing" before the second is asked is the answer too. With nothing from either: an empty answer where one of
 * them gave one, the first's before the second's; else the second's failure.
 * → { from: 'first' | 'second', answer, ms: { first, second } } (ms: how long each took to say something, null: it did not)
 */
export function firstWithPictures({ first, second, hasPictures, secondAfterMs, firstMs }) {
  return new Promise((resolve, reject) => {
    const stop = { first: new AbortController(), second: new AbortController() }
    const began = performance.now()
    const said = { first: null, second: null }
    const ms = { first: null, second: null }
    let askedAt = null
    let over = false
    const timers = []
    const end = (from) => {
      over = true
      timers.forEach(clearTimeout)
      stop.first.abort(ANSWERED)
      if (from === 'first') stop.second.abort(ANSWERED)
      if (said[from].error) reject(said[from].error)
      else resolve({ from, answer: said[from].answer, ms })
    }
    const askSecond = () => {
      if (over || askedAt !== null) return
      askedAt = performance.now()
      ask('second', () => second(stop.second.signal))
    }
    const hear = (who, what, answered = true) => {
      if (over || said[who]) return
      said[who] = what
      if (answered) ms[who] = Math.round(performance.now() - (who === 'first' ? began : askedAt))
      if (what.answer && hasPictures(what.answer)) end(who)
      else if (askedAt === null) {
        if (what.error) askSecond()
        else end('first')
      } else if (said.first && said.second) end(said.first.error ? 'second' : 'first')
    }
    // eslint-disable-next-line no-use-before-define
    function ask(who, work) {
      Promise.resolve().then(work).then((answer) => hear(who, { answer }), (error) => hear(who, { error }))
    }
    timers.push(setTimeout(() => {
      if (said.first) return
      hear('first', { error: new Error('took too long') }, false)
      stop.first.abort('took too long')
    }, firstMs))
    if (secondAfterMs < firstMs) timers.push(setTimeout(askSecond, secondAfterMs))
    ask('first', () => first(stop.first.signal))
  })
}
