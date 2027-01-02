// A sentence that says nothing of the thing asked for: known for one in six languages, and nothing of theirs is taken for it.
import assert from 'node:assert/strict'
import test from 'node:test'
import { makeRequest } from '../web/app/imports/api/common/start-goals.mjs'
import { chosenFrom, idleIn, withoutIdle } from '../web/app/imports/api/common/idle-words.mjs'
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
    for (const said of [...IDLE[lang], 'no idea', 'ok']) {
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

const CHOOSES = {
  en: [['yes', 'sure', 'either', 'the first one', 'ok', 'any of them', '1', 'yes please', 'both', 'all of them'], ['the second one', 'second', '2', 'number two', 'I’d like the second', 'the coffee one'], ['the last', 'the last one', 'third', 'the third please', 'volcanoes'], ['no', 'none of these', 'neither', 'the other one', 'the 4th']],
  de: [['ja', 'gerne', 'egal welches', 'das erste', 'eins davon'], ['das zweite', 'die zweite bitte', 'Nummer 2', 'das mit dem Kaffee'], ['das letzte', 'das dritte bitte', 'Vulkane'], ['nein', 'keins davon', 'keines']],
  es: [['sí', 'claro', 'cualquiera', 'el primero', 'vale'], ['el segundo', 'la segunda opción', 'el del café'], ['el último', 'el tercero por favor', 'los volcanes'], ['no', 'ninguno de estos']],
  pt: [['sim', 'pode ser', 'qualquer um', 'o primeiro'], ['o segundo', 'a segunda', 'o do café'], ['o último', 'o terceiro', 'vulcões'], ['não', 'nenhum deles']],
  fr: [['oui', 'd’accord', 'n’importe lequel', 'le premier', 'l’un ou l’autre'], ['le deuxième', 'la deuxième', 'celui sur le café'], ['le dernier', 'la dernière', 'le troisième', 'volcans'], ['non', 'aucun']],
  it: [['sì', 'certo', 'uno qualsiasi', 'il primo', 'va bene'], ['il secondo', 'la seconda', 'quello del caffè'], ['l’ultimo', 'il terzo', 'vulcani'], ['no', 'nessuno di questi']],
}

test('an answer to the three chooses one of them, in six languages, and is never the topic itself', () => {
  for (const first of ['presentation', 'course', 'infographic']) for (const [lang, [one, two, three, none]] of Object.entries(CHOOSES)) {
    const goal = { ...firstAsk(first, { on: true }), lang }, { ask } = paneNext(goal, IDLE[lang][0])
    for (const [at, all] of [one, two, three].entries()) for (const said of [...all, `${all[0][0].toUpperCase()}${all[0].slice(1)}!`]) { const { send } = paneNext(ask, said); assert.ok(send?.endsWith(ask.topics[at]), `${first}, ${said}: ${send}`) }
    for (const said of none) {
      const again = paneNext(ask, said)
      assert.deepEqual([again.send, again.ask?.question, again.ask?.topics], [undefined, goal.question, null], said)
      assert.match(paneNext(again.ask, 'glaciers').send, /glaciers/); assert.deepEqual(paneNext(again.ask, IDLE[lang][0]), { stop: true })
    }
    for (const said of ['glaciers', 'the second world war', 'the first moon landing', 'yes to recycling', 'history of tea', 'the last dinosaurs', 'how bees and volcanoes meet']) { assert.equal(chosenFrom(ask.topics, said), null, said); assert.ok(paneNext(ask, said).send.includes(said), said) }
  }
})

test('what was asked in their language is made in it', () => {
  const TO = { de: 'German', es: 'Spanish', pt: 'Portuguese', fr: 'French', it: 'Italian' }
  for (const [lang, [name, topic]] of Object.entries({ de: ['Präsentation', 'Vulkane'], es: ['presentación', 'volcanes'], pt: ['apresentação', 'vulcões'], fr: ['présentation', 'les volcans'], it: ['presentazione', 'vulcani'] })) {
    const ask = firstAsk(name, { on: true }), { send } = paneNext(ask, topic)
    assert.ok(send.endsWith(topic), send); assert.match(makeRequest(send, { empty: true }).draw, new RegExp(`in ${TO[lang]}\\.$`), send)
  }
})
