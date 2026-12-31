import { workshopOverrideCandidate, workshopRefusal } from 'slateboxjs/workshops/model'
import { said } from './plain-words.mjs'

// Moving a card anyway (owner, 2026-11-23: "dropping the card where it shouldn't go should be possible with a
// confirmation ... standard in the smart components"). A move the board's rules refuse, asked in the chat, is not an
// error: it is a proposal the person confirms ("Move anyway") or cancels, with the rule's sentence. The board it
// shows is the engine's (workshopOverrideCandidate); the server marks who and when as it saves it
// (workshopStampOverrides). A hard limit (the engine's workshopHardLimit) is still refused: null here.

/**
 * The proposal for a refused move made anyway: `{ workshop, reply, override: { cardId, laneId, card, lane, sentence } }`,
 * or null when the move needs no override or is a hard limit.
 */
export function moveAnywayProposal(board, cardId, laneId) {
  const card = board.cards.find(item => item.id === cardId), lane = board.lanes.find(item => item.id === laneId)
  if (!card || !lane) return null
  const workshop = workshopOverrideCandidate(board, cardId, laneId, { by: 'You', at: new Date().toISOString() })
  if (!workshop) return null
  const sentence = workshopRefusal(board, cardId, laneId) ?? 'That move is not available.'
  return {
    workshop,
    reply: moveAnywaySentence(card.label, lane.label, sentence),
    override: { cardId, laneId, card: card.label, lane: lane.label, sentence },
  }
}

// The same in the four other languages: the line, and the three rules a board has most (one column at a time, a full column, a lane that
// can't be gone around).
// Another rule's sentence is only known in English, so it is left out there.
const LINES = {
  de: { quoted: name => '„' + name + '“', line: (card, lane, rule) => `${card} kann nach den Regeln dieses Boards nicht nach ${lane}.${rule} Trotzdem verschieben?`,
    step: (card, from, next) => `Karten gehen immer nur eine Spalte weiter. ${card} steht in ${from}, also kommt zuerst ${next}.`, full: (lane, max, held) => `${lane} fasst ${max} ${max === '1' ? 'Karte' : 'Karten'}, darin ${held === '1' ? 'ist' : 'sind'} schon ${held}.`, only: (from, to) => `Aus ${from} gehen Karten nur nach ${to.join(' oder ')}.` },
  es: { quoted: name => '«' + name + '»', line: (card, lane, rule) => `${card} no puede ir a ${lane} según las reglas de este tablero.${rule} ¿Moverla de todos modos?`,
    step: (card, from, next) => `Las tarjetas avanzan de columna en columna. ${card} está en ${from}, así que primero va ${next}.`, full: (lane, max, held) => `En ${lane} ${max === '1' ? 'cabe 1 tarjeta' : `caben ${max} tarjetas`} y ya hay ${held}.`, only: (from, to) => `Desde ${from}, las tarjetas solo van a ${to.join(' o ')}.` },
  fr: { quoted: name => '« ' + name + ' »', line: (card, lane, rule) => `${card} ne peut pas aller dans ${lane} selon les règles de ce tableau.${rule} La déplacer quand même ?`,
    step: (card, from, next) => `Les cartes avancent d’une colonne à la fois. ${card} est dans ${from}, donc ${next} vient d’abord.`, full: (lane, max, held) => `${lane} contient au plus ${max} ${max === '1' ? 'carte' : 'cartes'} et en a déjà ${held}.`, only: (from, to) => `Depuis ${from}, les cartes vont seulement dans ${to.join(' ou ')}.` },
  pt: { quoted: name => '“' + name + '”', line: (card, lane, rule) => `${card} não pode ir para ${lane} pelas regras deste quadro.${rule} Mover mesmo assim?`,
    step: (card, from, next) => `Os cartões avançam uma coluna de cada vez. ${card} está em ${from}, então ${next} vem primeiro.`, full: (lane, max, held) => `Em ${lane} ${max === '1' ? 'cabe 1 cartão' : `cabem ${max} cartões`} e já há ${held}.`, only: (from, to) => `De ${from}, os cartões só vão para ${to.join(' ou ')}.` },
}
const STEP = /^Cards move one column at a time\. (.+) is in (.+), so (.+) comes first\.$/, FULL = /^(.+) holds (\d+)\. It has (\d+)\.$/, ONLY = /^From (.+), cards go only to ([^,]+?)(?: or ([^,]+?))?\.$/

/** What the chat says of a move it can make only anyway: the rule it breaks, and the question, in `language` where it is one of ours. */
export function moveAnywaySentence(card, lane, sentence, language = 'en') {
  const own = Object.hasOwn(LINES, language) ? LINES[language] : null
  if (own) {
    const step = STEP.exec(sentence), full = FULL.exec(sentence), only = ONLY.exec(sentence), rule = step ? own.step(...step.slice(1).map(own.quoted)) : full ? own.full(own.quoted(full[1]), full[2], full[3]) : only ? own.only(own.quoted(only[1]), only.slice(2).filter(Boolean).map(own.quoted)) : ''
    return own.line(own.quoted(card), own.quoted(lane), rule && ' ' + rule)
  }
  return said(card) + ' can’t move to ' + said(lane) + ' by this board’s rules. ' + sentence + ' Move it anyway?'
}
