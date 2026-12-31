// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// Whether the words of a design made in steps are the person's own (given.mjs). A list of sales lines catches "limited time" and
// lets "Rain or shine", "Hosted by the Johnson family" and "Coffee and donuts provided" through (review, 2026-12-21), so a
// line is judged by its words instead: each is theirs, a spelling or a form of theirs, or a plain heading such a piece has.
//
//   inventedLines(text, design)   the lines of a note that say what they never did
//
// Pure. A person who asks for words to be written ("something funny", "a short poem", "in Spanish") is not judged by it.

import { IN_FULL } from './spelling.mjs'

const plain = (text) => String(text ?? '').normalize('NFKC').toLowerCase().replace(/['’‘`´]/g, '')
const fold = (text) => text.normalize('NFD').replace(/\p{M}+/gu, '')
const set = (words) => new Set(words.split(/\s+/).filter(Boolean))

// words that say nothing of their own, in the languages people ask in
const SMALL = set(`the and for you your our are was were will with this that these those from into onto out its his her him she they them their who whom whose which what when where why how
  all any both each not but nor yet than then too very can could would should shall may might must has have had been being does did just also about over under after before until till through during between per via off
  come see get got lets let here there join please one youre youve theyre weve theres heres whats thats dont cant isnt
  los las una unos unas del con por para que como más mas muy sus nos les est son esta este estas estos ese esa mis tus ven eres estás está están
  des une aux par pour avec sans dans sur vos nos ses mes tes cest est sont chez que qui votre notre vous nous êtes etes
  der die das den dem des ein eine einen einem einer und oder mit für fur von vom zum zur bei auf aus ist sind wir ihr uns euch sie ich dein deine euer eure unser unsere bist seid
  gli dei del della delle degli dal dalla nel nella con per che sono una uno suo sua nostro nostra sei siete
  het een van voor met naar bij aan zijn uit ons onze jullie
  dos das nos nas pelo pela com sem uma seu sua nosso nossa seja você vocês voce está esta estão tem
  для или как что это все нас вас мы вы наш наша ваш ваша`)
// headings and labels such a piece has, whatever it is for
const HEADINGS = set(`happy birthday thank thanks welcome invited invitation invite cordially celebrate celebration congratulations best wishes dear love date time place venue location address photo photos picture call text phone tel telephone email contact name
  menu starter starters appetizer appetizers main mains dessert desserts drinks course courses certificate award awarded presented recognition achievement signature signed program hello free admission price prices details info information day days hours open
  feliz cumpleaños cumpleanos gracias invitación invitacion invitamos invitado invitados invitada menú fecha hora lugar dónde donde cuándo cuando llama foto parabéns parabens obrigado obrigada convite convidado convidados convidada data local aniversário aniversario
  joyeux anniversaire merci invité invités invitée quand heure lieu photo herzlichen glückwunsch danke einladung eingeladen herzlich wann uhr ort datum speisekarte buon compleanno grazie invito quando ora luogo invitati
  gefeliciteerd bedankt uitnodiging uitgenodigd wanneer waar zaproszenie zapraszamy kiedy gdzie приглашение приглашаем приглашаю приглашены спасибо когда где дата время место адрес рождения днем день`)
const HEADINGS_CJK = /メニュー|菜单|菜單|메뉴|お?誕生日|おめでとうございます|おめでとう|ありがとうございます|ありがとう|感謝|感谢|謝謝|谢谢|ご招待|招待状?|案内|邀请函?|邀請函?|生日快乐|生日快樂|生日|초대합니다|초대장?|축하합니다|축하|감사합니다|생일|写真|照片|사진|日時|日付|時間|时间|地点|地點|場所|장소|시간|날짜|お店|本日|カフェ|円|元|원/g
// short for: what they typed on the left is printed in full
const SHORT = { __proto__: null, nite: 'night', tonite: 'tonight', bday: 'birthday', xmas: 'christmas', thx: 'thanks', ty: 'thank', hr: 'hour', hrs: 'hours', min: 'minutes', mins: 'minutes', yr: 'year', yrs: 'years', appt: 'appointment', appts: 'appointments', info: 'information', tix: 'tickets', ppl: 'people', st: 'street', ave: 'avenue', rd: 'road', ln: 'lane', dr: 'drive', blvd: 'boulevard', lb: 'pounds', lbs: 'pounds', oz: 'ounces', ft: 'feet', w: 'with', n: 'and', u: 'you', r: 'are', thru: 'through', veg: 'vegetable', veggie: 'vegetarian', noon: 'midday', shes: 'she', mum: 'mom', mom: 'mother', dad: 'father', grandma: 'grandmother', grandpa: 'grandfather', kid: 'child', kids: 'children', were: 'we', closed: 'closing', half: 'percent' }
const DATES = /^(?:mon|tues?|wed(?:nes)?|thur?s?|fri|satur|sun|sat)(?:day)?s?$|^(?:january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec)$|^(?:am|pm|uhr|noon|midnight|oclock)$/
const SPELLED = { __proto__: null, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100, first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8 }
// a day said against today is as much a fact as a date
const DAY_SAID = /\b(?:today|tonight|tomorrow|this (?:week|weekend|month)|next (?:week|weekend|month))\b/gi
// they asked for words to be written for them, or for another language
const TO_WRITE = /\b(?:funny|jokes?|puns?|poems?|rhym\w*|slogans?|taglines?|catchy|witty|clever|captions?|verses?|(?:short|nice|sweet|kind|little|heartfelt) (?:message|note|text|line|words)|quotes?|write (?:something|some|a|an|me|us)|come up with|your own words|bilingual|translat\w+|gracios[oa]|divertid[oa]|engraçad[oa]|drôle|lustig\w*|poema|poème|gedicht|chiste)\b|\b(?:in|into|en|auf|em) (?:english|spanish|french|german|italian|portuguese|dutch|polish|japanese|chinese|korean|russian|arabic|hindi|inglés|español|francés|anglais|espagnol|englisch|spanisch|deutsch|inglês|both languages)\b|面白い|ユーモア|搞笑|幽默|재미있/i
const CJK = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/

const tokens = (text) => plain(text).match(/\p{L}[\p{L}\p{M}]*/gu) ?? []
const near = (a, b) => {
  if (a === b) return true
  const least = Math.min(a.length, b.length)
  if (least >= 4 && a.slice(0, Math.max(4, least - 3)) === b.slice(0, Math.max(4, least - 3))) return true
  if (least < 4 || Math.abs(a.length - b.length) > 2 || (a[0] !== b[0] && least < 6)) return false
  // a spelling put right: one letter wrong in a short word, two in a long one
  let row = [...Array(b.length + 1).keys()]
  for (let i = 1; i <= a.length; i += 1) {
    const next = [i]
    for (let j = 1; j <= b.length; j += 1) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    row = next
  }
  return row[b.length] <= (least >= 7 ? 2 : 1)
}

const cache = new WeakMap()
function theirsOf(design) {
  if (cache.has(design)) return cache.get(design)
  const said = `${design.words}\n${design.known ?? ''}`
  const words = new Set(tokens(said).flatMap((word) => [word, fold(word), ...(SHORT[word] ? [SHORT[word]] : []), ...(IN_FULL[word] ?? [])]))
  const out = { said: plain(said), words, list: [...words], run: plain(said).replace(/[^\p{L}\p{N}]+/gu, ''), numbers: new Set(said.match(/\d+/g) ?? []), written: TO_WRITE.test(design.words) }
  cache.set(design, out)
  return out
}

/** What of a line is theirs: { own, other, words } (counts, and the words that are not). */
function weigh(line, theirs) {
  let own = 0
  const words = []
  const latin = tokens(line).filter((word) => !CJK.test(word))
  for (const word of latin) {
    if (word.length < 3 || SMALL.has(word) || DATES.test(word)) continue
    const spelled = SPELLED[word]
    const mine = spelled ? theirs.numbers.has(String(spelled)) || theirs.words.has(word) : theirs.words.has(word) || theirs.words.has(fold(word)) || (word.length >= 4 && theirs.run.includes(word)) || theirs.list.some((each) => near(fold(word), fold(each)))
    if (mine) own += 1
    else if (!HEADINGS.has(word)) words.push(word)
  }
  for (const run of plain(line).replace(HEADINGS_CJK, ' ').match(/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]{2,}/g) ?? []) {
    const pairs = [...run].slice(1).map((c, i) => run[i] + c)
    if (pairs.filter((pair) => theirs.run.includes(pair)).length * 2 >= pairs.length) own += 1
    else words.push(run)
  }
  return { own, words }
}

const linesOf = (text) => String(text ?? '').split('\n').map((line) => line.trim()).filter(Boolean)
function lineInvented(line, theirs) {
  DAY_SAID.lastIndex = 0
  const days = [...line.matchAll(DAY_SAID)].filter(([day]) => !theirs.said.includes(day.toLowerCase()) && !(/tonight/i.test(day) && /\bton(?:ite|ight)\b/.test(theirs.said)))
  if (days.length) return true
  const { own, words } = weigh(line, theirs)
  return words.length > 0 && (own === 0 || (words.length >= 2 && words.length >= own))
}

/** The words of a line that are neither theirs, nor small, nor a plain heading. */
export const newWords = (text, design) => weigh(text, theirsOf(design)).words
export function inventedLines(text, design) {
  const theirs = theirsOf(design)
  return theirs.written ? [] : linesOf(text).filter((line) => lineInvented(line, theirs))
}
