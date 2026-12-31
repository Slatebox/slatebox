// What is said over the designs that wait to be chosen, in the language of the page (server/design/ready writes its own part in it,
// `say`): a reply never mixes two. English, Spanish, Portuguese, French and German; a design in any other language gets English.
import { notOnIt } from '../../../api/common/chat-words.mjs'

const SAYS = {
  en: { like: (name) => `More like ${name}.`, three: 'Three ways to do it. Which one?', two: 'Two ways to do it. Which one?', one: 'Here it is. Use this one?', added: (line) => `I added “${line}”. The rest is yours.`, each: 'Each has one line of mine. The rest is yours.',
    away: (n) => (n > 1 ? `The ${n > 2 ? 'three' : 'two'} before are put away. Nothing of them was on your slate.` : 'The one before is put away. Nothing of it was on your slate.') },
  es: { like: (name) => `Más como ${name}.`, three: 'Tres maneras de hacerlo. ¿Cuál prefieres?', two: 'Dos maneras de hacerlo. ¿Cuál prefieres?', one: 'Aquí está. ¿Usamos esta?', added: (line) => `Añadí “${line}”. El resto es tuyo.`, each: 'Cada una lleva una línea mía. El resto es tuyo.',
    away: (n) => (n > 1 ? `Aparté las ${n > 2 ? 'tres' : 'dos'} anteriores. Nada de ellas estaba en tu slate.` : 'Aparté la anterior. Nada de ella estaba en tu slate.') },
  pt: { like: (name) => `Mais como ${name}.`, three: 'Três maneiras de fazer. Qual você prefere?', two: 'Duas maneiras de fazer. Qual você prefere?', one: 'Aqui está. Usamos esta?', added: (line) => `Acrescentei “${line}”. O resto é seu.`, each: 'Cada uma tem uma linha minha. O resto é seu.',
    away: (n) => (n > 1 ? `Deixei de lado as ${n > 2 ? 'três' : 'duas'} anteriores. Nada delas estava no seu slate.` : 'Deixei de lado a anterior. Nada dela estava no seu slate.') },
  fr: { like: (name) => `D’autres comme ${name}.`, three: 'Trois façons de faire. Laquelle ?', two: 'Deux façons de faire. Laquelle ?', one: 'La voici. On prend celle-ci ?', added: (line) => `J’ai ajouté « ${line} ». Le reste est de vous.`, each: 'Chacune a une ligne de moi. Le reste est de vous.',
    away: (n) => (n > 1 ? `Les ${n > 2 ? 'trois' : 'deux'} précédentes sont mises de côté. Rien n’en était sur votre slate.` : 'La précédente est mise de côté. Rien n’en était sur votre slate.') },
  de: { like: (name) => `Mehr wie ${name}.`, three: 'Drei Möglichkeiten. Welche soll es sein?', two: 'Zwei Möglichkeiten. Welche soll es sein?', one: 'Hier ist die Seite. Nehmen wir diese?', added: (line) => `„${line}“ ist von mir. Der Rest ist von dir.`, each: 'Auf jeder ist eine Zeile von mir. Der Rest ist von dir.',
    away: (n) => (n > 1 ? `Die ${n > 2 ? 'drei' : 'zwei'} davor sind weggelegt. Nichts davon war auf deinem Slate.` : 'Die davor ist weggelegt. Nichts davon war auf deinem Slate.') },
}
const SHORT = { en: ['Not on this one', ' and ', 'more', 'the rest of the resume'], es: ['No está en esta', ' y ', 'más', 'el resto del currículum'], pt: ['Não está nesta', ' e ', 'mais', 'o resto do currículo'], fr: ['Ne figure pas sur celle-ci ', ' et ', 'd’autres', 'le reste du CV'], de: ['Nicht auf dieser', ' und ', 'mehr', 'der Rest des Lebenslaufs'] }
const of = (lang) => SAYS[lang] ?? SAYS.en

/** The language of what a run says of its designs. */
export const langOfItems = (items) => items.find(({ lang }) => lang)?.lang ?? 'en'
/** That the designs before, n of them, are put away. */
export const awayWords = (n, lang = 'en') => of(lang).away(n)
export const moreLike = (name, lang = 'en') => of(lang).like(name)
/** Over one, two or three to choose from: [{ ours, left, say, lang }]. */
export function overItems(items) {
  const lang = langOfItems(items), words = of(lang), ours = [...new Set(items.map((one) => one.ours).filter(Boolean))], left = [...new Set(items.flatMap((one) => one.left))]
  return [items.length > 2 ? words.three : items.length === 2 ? words.two : words.one,
    ours.length === 1 ? words.added(ours[0]) : ours.length ? words.each : '', left.length ? notOnIt(left, lang) : '',
    // (three with the same words, one of them without room for the hour: what is still to fill in is said once, for the fullest)
    items.map((one) => one.say).reduce((most, say) => (say.length > most.length ? say : most), '')].filter(Boolean).join(' ')
}
/** On the card of one of them, what of theirs it has no room for: three of `left` by name. rest: a whole resume, of which it holds the head. */
export function shortWords(left, { rest = false, lang = 'en' } = {}) {
  const [missing, and, more, resume] = SHORT[lang] ?? SHORT.en, list = left.length > 3 ? [...left.slice(0, 3), more] : left
  return list.length ? `${missing}: ${list.length > 1 ? `${list.slice(0, -1).join(', ')}${and}${list.at(-1)}` : list[0]}.` : rest ? `${missing}: ${resume}.` : null
}
