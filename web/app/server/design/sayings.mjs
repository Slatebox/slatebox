// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// What a piece of a kind says of itself. A birthday card greets, a thank-you card thanks, a memorial says somebody is remembered,
// an invitation invites. People leave that out ("birthday card for my brother Emeka, 40"), because it goes without saying; on the page it
// does not. So a greeting comes from the short lists here, in the language they wrote in. It is never a fact, and it is never
// added where their own words, or the agent's line, say it already.
//
//   greetingFor(design)          { id, line, says, must } or null. must: the page has to say it; else it only may
//   greetingTold(design)         the line the model is asked for, or ''
//   greets(texts, greeting)      whether some lines say it
//   without(text, greeting)      a line without its greeting, for the checks that hold their words
//
// English, Spanish, Portuguese, French and German. In any other language a page has their words and nothing else. Pure.

import { readsEnglish } from './spelling.mjs'

const said = (text) => String(text ?? '').normalize('NFC').replace(/[’‘`´]/g, "'").replace(/\s+/g, ' ')
const word = (pattern) => new RegExp(`(?<![\\p{L}])(?:${pattern})(?![\\p{L}])`, 'iu')

// id: { what they write when they ask for one, by language; what the page says; what counts as said }
const CARDS = {
  sympathy: {
    asks: { en: "sympathy|condolences?|bereavement|sorry for (?:your|ur|the|her|his|their) loss", es: 'pésame|pesame|condolencias', pt: 'condolências|pêsames', fr: 'condoléances', de: 'beileid\\p{L}*|kondolenz\\p{L}*|trauerkarte' },
    line: { en: 'With deepest sympathy', es: 'Nuestro más sentido pésame', pt: 'Nossos sentimentos', fr: 'Sincères condoléances', de: 'Herzliches Beileid' },
    says: "sympathy|condolences?|sorry for (?:your|the) loss|thinking of you|pésame|condolencias|sentimentos|condolências|pêsames|condoléances|beileid",
  },
  well: {
    asks: { en: 'get[ -]well|feel better|speedy recovery', es: 'que te mejores|que se mejore|recuperación', pt: 'melhoras', fr: 'bon rétablissement|rétablissement', de: 'gute besserung|genesungs?\\p{L}*' },
    line: { en: 'Get well soon', es: 'Que te mejores pronto', pt: 'Melhoras', fr: 'Bon rétablissement', de: 'Gute Besserung' },
    says: 'get well|feel better|speedy recovery|que te mejores|que se mejore|melhoras|rétablissement|besserung',
  },
  anniversary: {
    asks: { en: 'anniversary|aniversary', es: 'aniversario', pt: 'aniversário de casamento|bodas de \\p{L}+', fr: 'anniversaire de mariage|noces', de: 'hochzeitstag|(?:silber|gold)\\p{L}* hochzeit' },
    line: { en: 'Happy anniversary', es: 'Feliz aniversario', pt: 'Feliz aniversário de casamento', fr: 'Joyeux anniversaire de mariage', de: 'Alles Gute zum Hochzeitstag' },
    says: 'happy (?:[\\p{L}\\p{N}-]+ ){0,2}anniversary|feliz aniversario|feliz aniversário|joyeux anniversaire|joyeuses noces|zum (?:\\S+ )?hochzeitstag|zur (?:silber|gold)\\p{L}* hochzeit',
  },
  mother: {
    asks: { en: "mother'?s'? day", es: 'día de la madre|dia de la madre|día de las madres|dia de las madres', pt: 'dia das mães', fr: 'fête des mères', de: 'muttertag\\p{L}*' },
    line: { en: "Happy Mother's Day", es: 'Feliz Día de la Madre', pt: 'Feliz Dia das Mães', fr: 'Bonne fête des Mères', de: 'Alles Liebe zum Muttertag' },
    says: "happy mother'?s'? day|feliz d[ií]a de las? madres?|feliz dia das mães|bonne fête|zum muttertag",
  },
  father: {
    asks: { en: "father'?s'? day", es: 'día del padre|dia del padre', pt: 'dia dos pais', fr: 'fête des pères', de: 'vatertag\\p{L}*' },
    line: { en: "Happy Father's Day", es: 'Feliz Día del Padre', pt: 'Feliz Dia dos Pais', fr: 'Bonne fête des Pères', de: 'Alles Gute zum Vatertag' },
    says: "happy father'?s'? day|feliz d[ií]a del padre|feliz dia dos pais|bonne fête|zum vatertag",
  },
  valentine: {
    asks: { en: "valentine(?:'?s)?(?: day)?", es: 'san valent[ií]n', pt: 'dia dos namorados', fr: 'saint[- ]valentin', de: 'valentinstag\\p{L}*' },
    line: { en: "Happy Valentine's Day", es: 'Feliz San Valentín', pt: 'Feliz Dia dos Namorados', fr: 'Joyeuse Saint-Valentin', de: 'Alles Liebe zum Valentinstag' },
    says: "happy valentine|be my valentine|feliz san valent|feliz dia dos namorados|joyeuse saint-valentin|zum valentinstag",
  },
  christmas: {
    asks: { en: 'christmas|xmas', es: 'navidad|navideña', pt: 'natal|natalino', fr: 'noël', de: 'weihnacht\\p{L}*' },
    line: { en: 'Merry Christmas', es: 'Feliz Navidad', pt: 'Feliz Natal', fr: 'Joyeux Noël', de: 'Frohe Weihnachten' },
    says: "(?:merry|happy) (?:christmas|xmas)|season's greetings|happy holidays|feliz navidad|feliz natal|joyeux noël|frohe weihnacht\\p{L}*",
  },
  birthday: {
    asks: { en: 'birthday|b-?day|turn(?:s|ing) \\d+', es: 'cumpleaños|cumpleanos|cumple', pt: 'aniversário|aniversario', fr: 'anniversaire', de: 'geburtstag\\p{L}*' },
    line: { en: 'Happy birthday', es: 'Feliz cumpleaños', pt: 'Feliz aniversário', fr: 'Joyeux anniversaire', de: 'Alles Gute zum Geburtstag' },
    says: 'happy (?:[\\p{L}\\p{N}-]+ ){0,2}birthday|birthday wishes|feliz cumplea[ñn]os|feliz (?:\\S+ )?anivers[áa]rio|parabéns|joyeux anniversaire|bon anniversaire|zum (?:\\S+ )?geburtstag',
  },
  retirement: {
    asks: { en: 'retirement|retiring', es: 'jubilación', pt: 'aposentadoria', fr: 'retraite', de: 'ruhestand\\p{L}*' },
    line: { en: 'Happy retirement', es: 'Feliz jubilación', pt: 'Feliz aposentadoria', fr: 'Bonne retraite', de: 'Alles Gute zum Ruhestand' },
    says: 'happy retirement|feliz jubilación|feliz aposentadoria|bonne retraite|zum ruhestand|is retiring|farewell',
  },
  congratulations: {
    asks: { en: "congrat\\p{L}*|graduat\\p{L}+|wedding|newlyweds|new (?:baby|job|home|house)|promotion", es: 'felicitaci\\p{L}+|felicidades|graduación|boda', pt: 'parabéns|formatura|casamento', fr: 'félicitations?|diplôme|mariage', de: 'glückwunsch\\p{L}*|abschluss|hochzeit\\p{L}*' },
    line: { en: 'Congratulations', es: 'Felicidades', pt: 'Parabéns', fr: 'Félicitations', de: 'Herzlichen Glückwunsch' },
    says: "congrat\\p{L}*|felicidades|enhorabuena|parabéns|félicitations?|glückwunsch\\p{L}*|we did it|welcome",
  },
  thanks: {
    asks: { en: 'thank[ -]?(?:yous?|u)|thanks|thx|appreciation', es: 'gracias|agradecimiento', pt: 'obrigad[oa]|agradecimento', fr: 'merci|remerciements?', de: 'danke\\p{L}*|dankes\\p{L}*' },
    line: { en: 'Thank you', es: 'Gracias', pt: 'Com gratidão', fr: 'Merci', de: 'Danke' },
    says: 'thank(?:s| you| u)|grateful|gracias|agradece\\p{L}*|obrigad[oa]|gratidão|merci|remerci\\p{L}*|danke\\p{L}*',
  },
}
const MEMORIAL = {
  asks: { en: "(?:memorial|funeral|remembrance)(?! (?:day|park|hall|hospital|library|stadium|bridge|fund|home|homes|director|flowers|insurance|scholarship|tournament|golf|classic|run|walk|ride|concert|cup|game|\\d+k)\\b)|in (?:loving )?memory(?: of)?|celebration of (?:his |her |their )?life|celebrate the life", es: 'en memoria|funeral|homenaje p[óo]stumo|misa de difuntos', pt: 'em memória|missa de sétimo dia|velório', fr: 'à la mémoire|obsèques|funérailles', de: 'gedenkfeier|trauerfeier|in erinnerung an|beerdigung' },
  line: { en: 'In loving memory', es: 'En su memoria', pt: 'Em sua memória', fr: 'À sa mémoire', de: 'In liebevoller Erinnerung' },
  says: "in (?:loving |fond )?memory(?: of)?|memor(?:y|ies|ial)|remember(?:ing|ed)?|funeral|celebration of (?:his |her |their )?life|celebrat(?:e|ing|ion of) the life|life of|rest in peace|farewell to|memoria|memória|mémoire|hommage|obsèques|erinnerung|gedenk\\p{L}*|gedenken|trauerfeier|abschied",
}
const WEDDING = { en: "We're getting married", es: 'Nos casamos', pt: 'Vamos nos casar', fr: 'Nous nous marions', de: 'Wir heiraten' }
const INVITES = {
  line: { en: "You're invited", es: 'Te invitamos', pt: 'Convidamos você', fr: 'Vous êtes invités', de: 'Herzliche Einladung' },
  says: "turn(?:s|ing|ed)? \\d+|cumple \\d+|faz \\d+|is \\d+|\\d+(?:st|nd|rd|th)(?=\\W*$)|is retiring|(?:getting|get|got|just) married|se casan|nos casamos|se marient|nous marions|heiraten|casar|(?:we are|we're) (?:hosting|having|throwing)|save the date|you(?:'re| are) invited|(?:please )?join us|come (?:celebrate|and celebrate|join us)|we invite you|invit(?:ation|es? you)|te invitamos|los invitamos|est[áa]s invitad[oa]|invitaci[óo]n|convidamos|convite|vous (?:êtes|etes) invité\\p{L}*|invitons|einladung|eingeladen|laden",
}
// a memorial for many ("for the fallen") is a day of its own, with words of its own
const MANY = /(?:for|to|of) (?:the|all|those|our) (?:fallen|victims|veterans|soldiers|heroes|troops)|\b(?:veterans|victims|fallen)\b/i
// an event by its name: a page that has one of these says what they are invited to
export const EVENT = word("(?:movie|film|game|trivia|quiz|parent|parents'?|chess|date|ladies'?|open|poker|craft|curry|karaoke|music) night|night|sale|fair|festival|fest|concert|recital|show|showcase|musical|run|race|marathon|party|shower|gender reveal|sip and see|wedding|nuptials|vow renewal|reception|engagement|baptism|christening|communion|confirmation|quince\\p{L}*|(?:bar|bat) mitzvah|reunion|raffle|auction|fund-?raiser|drive|swap|bazaar|market|workshop|class(?:es)?|lessons?|course|camp|tour|launch|opening|open (?:house|studio|mic|day)|meeting|meet-?up|assembly|potluck|picnic|cookout|barbecue|bbq|brunch|breakfast|lunch|luncheon|dinner|supper|tournament|tourney|parade|march|rally|exhibition|exhibit|screening|retreat|off-?site|housewarming|house warming|graduation|gala|ball|dance|disco|bingo|carnival|conference|talk|lecture|reading|book club|clean-?up|giveaway|sleepover|tasting|vigil|service|ceremony|celebration|anniversary|birthday|retirement|farewell|send-?off|\\d+k|venta|fiesta|concierto|feria|taller|clases?|boda|bautizo|comuni[óo]n|rifa|noche|torneo|cumplea[ñn]os|festa|bazar|casamento|batizado|chá de beb[êe]|formatura|noite|oficina|soirée|fête|mariage|baptême|kermesse|brocante|vide-greniers?|atelier|loto|flohmarkt|fest|feier|konzert|hochzeit|taufe|basar|\\p{L}+(?:fest|feier|abend|markt)")

const CARD = /\b(?:cards?|postcards?)\b|\btarjetas?\b|\bcart(?:ão|ao|ões)\b|\bcarte d|karte\b/i
// they gave the wording themselves
const WORDED = /\b(?:says?|saying|that reads|reading|with the words|que diga|que diz|mit dem (?:text|spruch))\b/i
const LANGUAGES = [['es', /\b(?:in|en) (?:spanish|español|espanol)\b/i], ['pt', /\b(?:in|em) (?:portuguese|português)\b/i], ['fr', /\b(?:in|en) (?:french|français)\b/i], ['de', /\b(?:in|auf) (?:german|deutsch)\b/i], ['en', /\b(?:in|en|auf|em) (?:english|inglés|ingles|inglês|anglais|englisch)\b/i]]
const OTHER_LANGUAGE = /\bin (?!(?:english|spanish|portuguese|french|german)\b)(?:italian|dutch|polish|swedish|danish|norwegian|finnish|czech|turkish|greek|russian|ukrainian|arabic|hebrew|hindi|urdu|chinese|mandarin|japanese|korean|vietnamese|thai|tagalog|swahili|welsh|irish|latin)\b/i

const langOf = (design) => LANGUAGES.find(([, asked]) => asked.test(design.words))?.[0] ?? null
// "aniversario" is a wedding's in Spanish, and a birthday in Portuguese typed without its accent
const PORTUGUESE = /\b(?:meu|minha|cartão|cartao|você|voce|nosso|nossa|do|da|para o|para a|em)\b/i

const reading = new WeakMap()
export function greetingFor(design) {
  if (reading.has(design)) return reading.get(design)
  const found = find(design)
  reading.set(design, found)
  return found
}
function find(design) {
  const text = said(design.words), asked = langOf(design)
  if (OTHER_LANGUAGE.test(text)) return null
  const make = (id, table, lang, must) => { const line = table.line[asked ?? lang]; return line ? { id, line, says: word(table.says), must: must && !design.only } : null }
  for (const [lang, pattern] of Object.entries(MEMORIAL.asks)) if (word(pattern).test(text) && !MANY.test(text)) return make('memorial', MEMORIAL, lang, true)
  const card = design.id === 'card' || design.id === 'postcard' || (design.id === 'post' && design.label === 'design' && CARD.test(text))
  if (card) {
    // what stands right before "card" says which it is: "a thank you card for the birthday gifts"
    const at = CARD.exec(text)?.index ?? 0, all = []
    for (const [id, each] of Object.entries(CARDS)) for (const [lang, pattern] of Object.entries(each.asks)) {
      const match = word(pattern).exec(text)
      if (!match || (id === 'birthday' && lang === 'pt' && !PORTUGUESE.test(text)) || (id === 'anniversary' && lang === 'es' && PORTUGUESE.test(text) && !/\bmi\b|\bmis\b/i.test(text))) continue
      const gap = at - (match.index + match[0].length), beside = gap >= 0 && gap < 12
      all.push({ id, each, lang, rank: beside ? gap - 1000 : match.index + all.length / 100 })
    }
    const first = all.sort((a, b) => a.rank - b.rank)[0]
    return first ? make(first.id, first.each, first.lang, !design.quoted?.length && !WORDED.test(text)) : null
  }
  if (design.id === 'invitation' || (design.id === 'post' && design.label === 'design' && /\b(?:invites?|invitation|invitaci[óo]n|convite|einladung)\b/i.test(text))) {
    const lang = /\b(?:invitaci[óo]n|cumplea[ñn]os|domingo|s[áa]bado|para|boda)\b/i.test(text) && !/\b(?:convite|você|aniversário)\b/i.test(text) ? 'es' : /\b(?:convite|você|aniversário|sábado|festa)\b/i.test(text) ? 'pt' : /\b(?:invitation (?:pour|à)|samedi|dimanche|pour|chez)\b/i.test(text) ? 'fr' : /\b(?:einladung|samstag|sonntag|uhr)\b/i.test(text) ? 'de' : readsEnglish(text) ? 'en' : null
    const table = /\b(?:wedding|boda|casamento|mariage|hochzeit)/i.test(text) && !/\b(?:shower|rehearsal|anniversary)\b/i.test(text) ? { ...INVITES, line: INVITES.line, wed: WEDDING } : INVITES
    return lang ? { ...make('invitation', table, lang, true), event: true, ...(table.wed && { wed: WEDDING[asked ?? lang] }) } : null
  }
  return null
}

/** What the model is told to say, '' where their own words name the event already: "Baby shower for Priya" invites. */
export function greetingTold(design) {
  const greeting = greetingFor(design)
  if (!greeting?.must) return ''
  return greeting.wed ?? (greeting.event && EVENT.test(said(design.words)) ? '' : greeting.line)
}

const tidy = (text) => said(text)
/** Whether some lines of a page say it. An invitation may name the event instead: "Baby shower for Priya". */
export function greets(texts, greeting) {
  const page = texts.map(tidy)
  return page.some((text) => greeting.says.test(text)) || (greeting.event === true && page.some((text) => EVENT.test(text)))
}
const lineIn = (text, greeting) => { const line = [greeting.line, greeting.wed].find((each) => each && text.toLowerCase().includes(each.toLowerCase())); return line ? { index: text.toLowerCase().indexOf(line.toLowerCase()), 0: line } : greeting.says.exec(text) }
/** A line without its greeting and what joins the two: "Happy birthday, Emeka" → "Emeka". */
export function without(text, greeting) {
  if (!greeting) return text
  const whole = tidy(text), match = lineIn(whole, greeting)
  if (!match) return text
  const rest = `${whole.slice(0, match.index)} ${whole.slice(match.index + match[0].length)}`
  // (the number in "Happy 40th birthday" is theirs, and is held like any other)
  const kept = (match[0].match(/\d+(?:st|nd|rd|th)?/g) ?? []).join(' ')
  return `${kept} ${rest}`.replace(/^[\s,!.:–—-]+|\s+(?=[,!.])/g, '').replace(/^\s*(?:of|to|you|de|a|an|à|für)\s+(?=\p{L})/iu, '').replace(/\s+/g, ' ').trim()
}
/** The words a greeting may hold beside theirs. */
export const greetingWords = (text, greeting) => new Set(((greeting && lineIn(tidy(text), greeting)?.[0]) || '').toLowerCase().match(/[\p{L}']+/gu) ?? [])
