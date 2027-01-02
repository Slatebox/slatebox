// A sentence that says nothing of the thing asked for: known for one in six languages, and nothing of theirs is taken for it.
import assert from 'node:assert/strict'
import test from 'node:test'
import { idleIn, withoutIdle } from '../web/app/imports/api/common/idle-words.mjs'
import { firstAsk, paneNext } from '../web/app/imports/api/common/make/pane.mjs'

const IDLE = {
  en: ['I do not know, just show me something', 'just show me something', 'whatever you like', 'no idea', 'surprise me', 'I don’t know yet', 'not sure', 'anything', 'you choose', 'I don’t know what to write', 'up to you'],
  de: ['keine Ahnung', 'ich weiß nicht, zeig mir einfach was', 'egal', 'was du willst', 'überrasch mich', 'zeig mir einfach irgendwas'],
  es: ['no sé, muéstrame algo', 'ni idea', 'lo que quieras', 'sorpréndeme', 'cualquier cosa'], pt: ['não sei, me mostra algo', 'qualquer coisa', 'o que você quiser', 'tanto faz'],
  fr: ['je ne sais pas, montre-moi quelque chose', 'aucune idée', 'surprends-moi', 'peu importe', 'comme tu veux'], it: ['non lo so, mostrami qualcosa', 'nessuna idea', 'sorprendimi', 'quello che vuoi', 'scegli tu'],
}

test('such a sentence is known, with its language', () => {
  for (const [lang, all] of Object.entries(IDLE)) for (const said of all) for (const one of [said, `${said}.`, `${said[0].toUpperCase()}${said.slice(1)}!`]) assert.equal(idleIn(one), lang, one)
  for (const said of ['bees', 'no idea is too small', 'surprise parties', 'anything but meat', 'show me something about bees', 'what you choose to eat', 'I do not know how volcanoes work', 'Wissen', 'volcanoes, surprise me', '', 'egalité', 'algo de música']) assert.equal(idleIn(said), null, said)
})

test('a wish loses it at its end or its beginning, and nothing else', () => {
  for (const [said, want] of [['a flyer, surprise me', 'a flyer'], ['make me a flyer, I do not know, just show me something', 'make me a flyer'], ['I don’t know, make me a poster', 'make me a poster'], ['Flyer. Keine Ahnung!', 'Flyer'], ['flyer for our fair on May 2 - whatever you like', 'flyer for our fair on May 2']]) assert.equal(withoutIdle(said), want, said)
  for (const said of ['surprise me', 'a flyer for our improv show, Surprise Me', 'a quote poster: surprise me', 'a poster that says “hello, surprise me”', 'menu: soup 4, salad 6', 'a flyer for bees', 'a flyer\nfor May 2, bring anything you can carry', '']) assert.equal(withoutIdle(said), said, said)
  const long = `${'word, '.repeat(20000)}surprise me`, at = performance.now()
  withoutIdle(long); idleIn(long)
  assert.ok(performance.now() - at < 500)
})

test('a presentation or a course is never about it: three things are offered in their language, and who still cannot say gets the first', () => {
  for (const [first, lang, offer, topic] of [['presentation', 'en', /tell me your own/, /bees make honey/], ['Präsentation', 'de', /Eines davon/, /Bienen Honig/], ['presentación', 'es', /Alguno de estos/, /abejas/], ['apresentação', 'pt', /Algum destes/, /abelhas/], ['présentation', 'fr', /Un de ceux-ci/, /abeilles/], ['course', 'en', /tell me your own/, /bees/], ['infographic', 'en', /tell me your own/, /bees/]]) {
    const goal = firstAsk(first, { on: true })
    for (const said of [...IDLE[lang], 'no idea']) {
      const { ask, send } = paneNext(goal, said)
      assert.equal(send, undefined, `${first}: ${said}`); assert.match(ask.question, offer, `${first}: ${said}`); assert.equal(ask.topics.length, 3)
      const then = paneNext(ask, said).send
      assert.match(then, topic); assert.ok(!then.includes(said), then)
      assert.match(paneNext(ask, ask.topics[1]).send, new RegExp(ask.topics[1]))
    }
    assert.match(paneNext(goal, 'glaciers').send, /glaciers/)
  }
  // (and a design needs no answer)
  assert.match(paneNext({ id: 'flyer', make: true, question: '?', need: null, first: null }, 'überrasch mich').send, /flyer/i)
})
