// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// What a request says to us and not to the reader. "Birthday card for my brother Emeka, 40, he sails": who Emeka is to them, and that
// he sails, tell a designer what to draw. Emeka knows both. Printed, they are the request read back.
//
//   relation   on a card, who the reader is to them: "my kids teacher", "for my brother"
//   about      on a card, what the reader is like or did for them: "he sails", "they looked after my dad"
//   remark     what is said by the way, on any design: "she means it", "a celebration really, he hated fuss"
//   audience   how old the ones are it is for: "they are about 6 years old so make it exciting"
//   taste      how it should look: "something moody", "ducks but tasteful", "big letters"
//
// Only what is certain is here, since code takes it off the page: "he is nice but he jumps" on a sign about a dog is for the reader, and
// so is "she is from Oaxaca" on a teacher's flyer. A piece with a number in it is an aside only where it says how old the audience is; words in quotation marks never are one.
//
//   asidesOf(design)           [{ said, sort }], in their order
//   toThem(design)             whether a word may be in such a line said to the reader: "You looked after my dad"
//   stillOwed(said, page, design)  of something of theirs that seems to be missing, the part a reader has to see and does not; '' when there is none
//   offThePage(text, design)   { text, gone: [{ said, sort }] }: a piece without its asides, '' when it was nothing else
//
// Pure.
import { WORD, fold } from './spelling.mjs'

const set = (words) => new Set(words.trim().split(/\s+/))
const wordsIn = (text) => (String(text ?? '').replace(/[’‘`´]/g, "'").match(WORD) ?? []).map(fold)
const bare = (word) => word.replace(/'/g, '')

// a card's reader is the one it is for
const CARD = /^(?:card|postcard|gift-card)$/
const isCard = (design) => CARD.test(design.id) || (design.id === 'post' && design.label === 'design' && /\b(?:cards?|tarjetas?|cart(?:ão|ao))\b|\bcarte d|karte\b/i.test(design.words))
// ... but what is said of somebody who died is for those who knew them
const GONE = /\b(?:sympathy|condolences?|sorry for (?:your|ur|the|their) loss|memor(?:y|ial)|funeral|passed away|pésame|condoléances|beileid)\b/i

const KIN = `brothers? sisters? sis bro mom moms mum mums mother mothers dad dads father fathers parents? son sons daughter daughters kids? kid's kids' child childs children childrens wife wifes husband husbands partner partners boyfriend girlfriend fiance fiancee
  grandmas? grandpas? grandmothers? grandfathers? grandparents? granny grandson granddaughter grandkids aunts? auntie uncles? cousins? nieces? nephews? twins? godmother godfather godson goddaughter
  friends? bestie buddy pal roommate neighbors? neighbours? boss manager coworkers? colleagues? teachers? coach coaches professor tutor nurse doctor dentist vet therapist babysitter nanny mentor assistant mailman landlord team
  hermano hermana mamá mama madre papá papa padre hijo hija esposa esposo marido abuela abuelo abuelos padres tía tia tío tio prima primo sobrina sobrino amiga amigo amigos profesora profesor maestra maestro jefe jefa vecina vecino
  irmão irmao irmã irma mãe mae pai filho filha avó avô avo avós tias tios amigas professora chefe vizinha vizinho
  frère frere sœur soeur mère mere père pere fils fille femme mari grand-mère grand-père mamie papi tante oncle cousine ami amie maîtresse maître professeure collègue voisine voisin
  bruder schwester mutter vater mutti vati sohn tochter frau mann oma opa großeltern grosseltern onkel nichte neffe freund freundin lehrerin lehrer chefin chef nachbarin nachbar kollegin kollege`.replace(/\s+/g, ' ').trim().split(' ').flatMap((each) => (each.endsWith('s?') ? [each.slice(0, -2), `${each.slice(0, -2)}s`] : [each]))
const RELATIVE = new Set(KIN.map(fold)), OWN = set('my our mi mis nuestra nuestro nuestros meu minha meus nosso nossa mon ma mes notre nos mein meine meinen meiner meinem unser unsere unseren')
const CALLED = set('dear dearest little big older younger oldest youngest baby twin best old favorite favourite wonderful lovely amazing sweet great beloved childhood piano math soccer dance school high college work office daycare preschool kindergarten first second third fourth fifth grade in law step half new')
const TO = set('for to a para al à pour für an de do da')

export const isKin = (word) => RELATIVE.has(word) || RELATIVE.has(word.replace(/s$/, ''))

/** How many words from `at` say only who somebody is to them: "my kids teacher" is three. 0: none do. */
function relation(words, at) {
  let i = at
  if (TO.has(words[i]) && OWN.has(words[i + 1])) i += 1
  if (!OWN.has(words[i])) return 0
  let last = 0
  for (i += 1; i < words.length && i - at < 7; i += 1) {
    const own = bare(words[i]), one = own.replace(/s$/, '')
    if (RELATIVE.has(words[i]) || RELATIVE.has(own) || RELATIVE.has(one)) last = i + 1
    else if (!CALLED.has(own) && !/^(?:and|&|y|e|et|und)$/.test(words[i])) break
  }
  return last ? last - at : 0
}

const HE = '(?:he|she|they|he\'s|she\'s|they\'re|hes|shes|theyre)'
const LIKES = '(?:loves?|likes?|enjoys?|adores?|collects?|plays?|sails?|surfs?|skis?|fishes|paints?|knits?|bakes?|cooks?|gardens?|reads?|runs?|hikes?|bikes?|cycles?|climbs?|dances?|sings?|rides?|swims?|golfs?|camps?|hunts?|travels?|draws?|writes?|drinks?|is|are|has|have|works?|teaches|hates?|always|never|really|just)'
const REMARK = [
  /^(?:and |but |so )?(?:she|he|they|we|i) (?:really |truly |do |does )*means? it$/, /^(?:it'?s |its |more (?:of )?)?a celebration,? (?:really|actually|mostly)$|^really a celebration$|^(?:it'?s |its )?(?:really |actually )?(?:more )?(?:of )?a celebration$/,
  /^(?:oh|oops) sorry$|^oops$|^(?:ha)+$|^lol$|^(?:thanks?|thx) in advance$|^please and thank you$/,
  /^(?:trust me|seriously|you know|i guess|i think|honestly|no rush|asap|up to you|your call|surprise me|you (?:decide|choose|pick)|if (?:that|it) (?:helps|works|makes sense)|(?:just )?keep it simple|nothing (?:fancy|crazy|too \S+)|idk|btw|ty|tysm)$/,
  // when we are to be done with it, and who is waiting: "our coach needs it by noon"
  /^(?:and |but |so )?(?:(?:my|our|the) (?:\S+ ){1,2}|i |we |she |he |they )(?:really |just |kinda |only )?(?:wants?|needs?|asked for|must have) (?:it|this|them|these) (?:done |ready |finished |back |printed )?(?:by|before|asap|today|tonight|tomorrow|now)(?: \S+){0,3}?(?: (?:lol|haha|ugh|please|pls|sorry|thanks|thx))*$/,
]
const FUSS = /^(?:and |but |because )?(?:he|she|they) (?:always |really |never )?(?:hate[sd]?|dislike[sd]?|(?:didn't|doesn't|don't|wouldn't|didnt|doesnt|wouldnt) (?:like|want)|liked|likes|can't stand|couldn't stand) (?:any |a |the |all |big |of |that |this )*(?:fuss|formality|formal|formalities|anything formal|attention|a big deal|big deal|sadness|sad|sad things|black|suits?|ties)$/
const LOOK = 'tasteful|tacky|chalky|moody|elegant|classy|cheesy|cutesy|subtle|minimal|minimalist|understated|cute|simple|modern|fancy|childish|corny|loud|busy|sad|serious|scary|girly|formal|boring|dark|bright|bold|clean|small|big|plain|fun|colorful|colourful|rustic|vintage|retro|playful|festive|cheerful|warm|cozy|classic|sober|quiet|professional|kitsch|flashy|gloomy|sweet|soft'
const TASTE = [
  /^(?:please )?(?:something|sth)(?: (?:with|like|a (?:bit|little)|that|very|really|kind of|sort of|more|in) .+| \S+| \S+ (?:and|but|or|yet) (?:not (?:too )?)?\S+)$/,
  // ("make them laugh", "keep them clean", "make it a night to remember" are told to whoever reads the page)
  /^(?:please )?(?:make|keep) (?:it|this)(?! an? (?:\S+ )?(?:night|day|evening|morning|weekend|date|habit|party|summer|spring|winter|fall|year|tradition|memory)\b)(?: look| feel)?(?: \S+){1,6}$/,
  new RegExp(`^(?:\\S+ ){0,4}but (?:not (?:too |so )?|also |still |make it |keep it )?(?:${LOOK})$`), new RegExp(`^(?:not (?:too |so |at all )|nothing (?:too )?|very |quite |kind of |a (?:bit|little) )(?:${LOOK})(?: (?:and|or|but) (?:not )?(?:too )?(?:${LOOK}))*$`),
  /^(?:very |quite )?(?:chalky|tasteful|tacky|moody|minimal|minimalist|understated|classy)(?: (?:and|but) (?:not )?(?:too )?\S+)?$/, new RegExp(`^(?:${LOOK}) (?:and|but|yet) (?:chalky|tasteful|tacky|moody|minimal|minimalist|understated|classy)$`),
  /^(?:and )?(?:in |with )?(?:big|large|huge|bold|small|clear|readable) (?:letters|type|text|print|font|writing)(?: please)?$/, /^(?:please )?use (?:our|my|the|this|these) (?:photo|picture|logo|colou?r|image)s?$/, /^(?:with )?lots of (?:colou?r|white space|space)$/,
]

/** The clauses of a text: [{ said, words }]. */
const clausesOf = (text) => String(text ?? '').split(/[.!?;,:\n()]+(?=\s|$|\p{L})|\s[-–—]+\s|—/u).map((part) => part.trim()).filter(Boolean).map((said) => ({ said, words: wordsIn(said) })).filter(({ words }) => words.length)

// how old the ones are it is for, said to set the tone: a number, and none that is printed
const AUDIENCE = /^(?:and |but )?(?:they|the kids|the children)(?:'re|'s| are) (?:only |all |just )?(?:about|around|roughly|like|mostly) \d+(?: (?:to|or|and) \d+)?(?: years? old| yrs? old| or so)?(?: so (?:make|keep) it .*)?$/

function sortOf({ said, words }, design, { card, gone }) {
  if (AUDIENCE.test(words.join(' '))) return 'audience'
  if (/\d|[@“”"]/.test(said)) return null
  const line = words.join(' ')
  if (REMARK.some((each) => each.test(line))) return /celebration/.test(line) && !gone ? null : 'remark'
  if ((card || gone || design.id === 'invitation') && FUSS.test(line)) return 'remark'
  if (TASTE.some((each) => each.test(line))) return 'taste'
  if (card && !gone && words.length < 9 && new RegExp(`^(?:and |but |because )?${HE}(?: ${LIKES}\\b|$)|^(?:and |but |because )?(?:he's|she's|they're|hes|shes|theyre) `).test(line)) return 'about'
  // "they looked after my dad": told to us, since the card would say "you" to them
  if (card && !gone && words.length < 12 && /^(?:and |but |because )?(?:he|she|they) (?!said |says |asked )\S+ (?:\S+ ){0,6}(?:me|us|my|our)(?: |$)/.test(line)) return 'about'
  return null
}

const reading = new WeakMap()
/** What they say to us: the clauses that are nothing else, and on a card who it is for. */
export function asidesOf(design) {
  if (reading.has(design)) return reading.get(design)
  const at = { card: isCard(design), gone: GONE.test(design.words) }, out = []
  for (const clause of clausesOf(design.words)) {
    // "thank you card for my kids teacher Mr. Abernathy": who he is to them, not his name
    if (at.card) for (let i = 0; i < clause.words.length; i += 1) { const from = TO.has(clause.words[i]) ? 1 : 0, count = from && relation(clause.words, i); if (count) { out.push({ said: clause.words.slice(i + from, i + count).join(' '), sort: 'relation' }); i += count - 1 } }
    const sort = sortOf(clause, design, at)
    if (sort) out.push({ said: clause.said, sort })
  }
  // "no gifts please she means it": said by the way, with no comma before it
  const tail = /\s((?:she|he|they|we|i) (?:really |truly )?means? it)\s*[.!]*\s*(?:$|\n)/iu.exec(design.words)
  if (tail && !out.some(({ said }) => fold(said) === fold(tail[1]))) out.push({ said: tail[1], sort: 'remark' })
  const found = out.filter((one, i) => out.findIndex(({ said }) => fold(said) === fold(one.said)) === i && !design.quoted?.some((words) => fold(words).includes(fold(one.said))))
  reading.set(design, found)
  return found
}

/** What they told us of the one a card is for, said to that one: "they looked after my dad" as "You looked after my dad". */
export function toThem(text, design) {
  const words = wordsIn(text).filter((word) => !/^(?:thank|thanks|for|and|so|well|much)$/.test(word))
  if (!words.length || !/^(?:you|you're|you've|your|thank|thanks|for)$/.test(wordsIn(text)[0])) return null
  for (const { said, sort } of asidesOf(design)) {
    if (sort !== 'about') continue
    const [, verb, ...rest] = wordsIn(said).filter((word) => !/^(?:and|but|because)$/.test(word)), root = verb?.replace(/(?:ed|s)$/, '')
    // all of it, in their order, or it is another thing they did
    const same = (word) => word === verb || word === root || word === `${root}ing` || word === `${root.replace(/e$/, '')}ing`
    const own = words[0] === 'you' ? words.slice(1) : words
    if (verb && same(own[0] ?? '') && own.slice(1).join(' ') === rest.join(' ')) return (word) => /^(?:you|thank|thanks|for)$/.test(word) || same(word)
  }
  return null
}

/** A piece without what they said to us. */
export function offThePage(text, design) {
  const asides = asidesOf(design)
  if (!asides.length || design.quoted?.some((words) => fold(text).includes(fold(words)))) return { text, gone: [] }
  const gone = [], at = { card: isCard(design), gone: GONE.test(design.words) }
  const theirs = (words, sorts) => asides.find(({ said, sort }) => { const own = wordsIn(said).map(bare); return sorts.includes(sort) && (own.join(' ') === words.join(' ') || (sort === 'about' && words.length > 0 && words.length >= own.length - 2 && own.slice(-words.length).join(' ') === words.join(' ')) || (sort === 'remark' && words.length > 2 && own.join(' ').startsWith(words.join(' ')))) })
  const lines = String(text).split('\n').map((line) => {
    // each part with the mark behind it
    const parts = line.match(/(?:[^.!?;,()–—]|\.(?=\S)|(?<=\S)[–—](?=\S))+(?:[.!?;,()–—]+\s*|$)/gu) ?? [line]
    const kept = parts.filter((part) => {
      const words = wordsIn(part).map(bare)
      if (!words.length || /\d/.test(part)) return true
      const one = theirs(words, ['about', 'audience', 'remark', 'taste']) ?? (sortOf({ said: part, words: wordsIn(part) }, design, at) === 'remark' ? theirs(words, ['remark']) : null)
      if (one) { gone.push(one); return false }
      // "My kids teacher", "for my brother": nothing else on it
      if (at.card) { const all = wordsIn(part), count = relation(all, 0); if (count === all.length) { gone.push({ said: part.trim(), sort: 'relation' }); return false } }
      return true
    })
    let out = kept.length === parts.length ? line : kept.join('').replace(/\s*[,;–—(]\s*$/u, '').trim()
    // "... please she means it"
    for (const { said, sort } of asides) if (sort === 'remark' && out.length > said.length + 3) {
      const end = new RegExp(`[\\s,.–—-]+${said.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+')}\\s*([.!]*)$`, 'iu').exec(out)
      if (end && /\p{L}{2}/u.test(out.slice(0, end.index))) { out = out.slice(0, end.index); gone.push({ said, sort }) }
    }
    // "My brother Emeka" is "Emeka" to Emeka
    if (at.card && !gone.some(({ said }) => said === out)) {
      const all = [...out.matchAll(WORD)], words = all.map(([word]) => fold(word))
      for (let i = 0; i < words.length; i += 1) {
        const from = TO.has(words[i]) ? i + 1 : i, count = OWN.has(words[from]) ? relation(words, from) : 0, next = all[from + count]
        // only before a name, never "my mom's 70th birthday"
        if (!count || !next || !/^\p{Lu}/u.test(next[0]) || /[.!?;:]/.test(out.slice(all[from + count - 1].index + all[from + count - 1][0].length, next.index))) continue
        gone.push({ said: out.slice(all[from].index, next.index).replace(/[\s,]+$/, ''), sort: 'relation' })
        out = out.slice(0, all[from].index) + out.slice(next.index)
        break
      }
    }
    return out.trim()
  })
  return { text: gone.length ? lines.filter(Boolean).join('\n') : text, gone }
}

/** "no gifts please she means it" is missing only as long as "no gifts please" is, and "she means it" never is. page: the texts on it. */
export function stillOwed(said, page, design) {
  if (/\d/.test(said)) return said
  const own = wordsIn(said).map(bare).join(' '), times = (text) => ` ${wordsIn(text).map(bare).join(' ')} `.split(` ${own} `).length - 1
  // ("by friday" said to us, and the game that is on Friday: the second one is still owed)
  const aside = asidesOf(design).reduce((n, one) => n + times(one.said), 0)
  if (aside ? times(design.words) <= aside : asidesOf(design).some((one) => wordsIn(one.said).map(bare).join(' ').includes(own))) return ''
  const { text: rest, gone } = offThePage(said, design)
  return gone.length && ` ${page.flatMap(wordsIn).map(bare).join(' ')} `.includes(` ${wordsIn(rest).map(bare).join(' ')} `) ? '' : rest.trim()
}
