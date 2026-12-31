// A menu for one price: what it is called ("Menú del día", "Set lunch") and what all of it costs.
import { plain } from './kinds.mjs'

// money by its sign, in front with the letters that belong to it ("R$ 100", "A$75", "CHF 50") or behind
export const MONEY = /(?<![\p{L}\d.,$])(?:(?:(?:US|AU|CA|NZ|HK|MX|[RASC])?\$|[€£¥₹]|CHF|Fr\.|kr\.?)\s?\d(?:[\d.,']*\d)?|\d(?:[\d.,']*\d)?\s?(?:€|£|zł|kr\b|CHF\b|euros?\b|dollars?\b|pounds?\b|reais\b|d[oó]lares\b|pesos\b|franken\b|francs?\b|bucks\b|quid\b))(?![\d%])/iu
// (what a menu for one price is called)
const SET_NAME = /(?<!\p{L})(?:men[uú] del d[ií]a|men[uú] (?:de degustaci[oó]n|degustaci[oó]n|ejecutivo|de mediod[ií]a|cerrado)|menu do dia|prato do dia|menu (?:du jour|du midi|d[ée]gustation)|formule (?:du )?(?:midi|d[ée]jeuner|jour)|plat du jour|(?:tages|mittags|abend)men(?:ü|ue|u)|mittagstisch|tagesgericht|set (?:menu|lunch|dinner)|(?:lunch|dinner|brunch|tasting|fixed[- ]price|prix[- ]fixe) (?:menu|special)|prix[- ]fixe)(?!\p{L})/iu
// (all that may stand beside the one price of a menu: who it is for, how many courses, that it is all of it)
const ALL_OF_IT = new Set('a an the el la le les der die das den dem o as os um uma un una une ein eine pro por par per p pp pers person persons persona personas pessoa pessoas personne personnes personen head kopf cabeza guest gast adult adulto adulte erwachsener erwachsene each jeder je all in alles todo tudo tout total gesamt insgesamt zusammen junto together only just nur solo so seulement is it s costs cost kostet cuesta custa coute price preis precio preco prix menu complete completo completa komplett complet for fur pour para two three four five zwei drei vier funf dos tres cuatro cinco dois duas quatro deux trois quatre cinq course courses gang gange gangen plato platos prato pratos plat plats'.split(' ')), INCLUDED = /(?:(?:^|[,;:·–-]|\b(?:and|y|e|et|und|with|con|com|avec|mit)\b)\s*)?(?:[\p{L}]+\s+){1,4}(?:included|inclusive|incluid[oa]s?|incluíd[oa]s?|incluse?s?|comprise?s?|inklusive|inbegriffen|dabei)(?!\p{L})/giu
/** Whether a line is the one price of all of it ("13 €", "$16 per person", "Menú del día · 13 €"), and not what something beside it costs ("Glass of wine $6"). In doubt it is not. */
export function onePrice(text) {
  const said = typeof text === 'string' && [...text].length <= 40 ? text.replace(SET_NAME, ' ') : '', at = MONEY.exec(said)
  if (!at) return false
  const after = said.slice(at.index + at[0].length)
  return !/\d/.test(`${said.slice(0, at.index)}${after}`.replace(/(?<!\p{L})\d(?:-| )?(?=(?:course|g[aä]ng|plato|prato|plat)\p{L}*)/giu, ' ')) && plain(`${said.slice(0, at.index)} ${after.replace(INCLUDED, ' ')}`).split(/[^\p{L}]+/u).filter(Boolean).every((word) => ALL_OF_IT.has(word))
}
// (what the menu is called is said where they ask for it, "a set lunch menu for the Elm", and not where something else is spoken of: "this is not a set menu", "it hangs beside the lunch menu")
const NOT_IT = /(?<!\p{L})(?:not?|never|isn['’]?t|without|beside|besides|by|near|under|over|behind|next|with|goes|like|unlike|than|as|instead|replac\p{L}+|except|kein\p{L}*|nicht|ohne|neben|mit|wie|statt|anstatt|zu[mr]?|sin|con|junto|al lado|como|que|en vez|não|nao|sem|com|ao lado|pas|sans|avec|comme|pr[eè]s|[aà] c[oô]t[eé])(?!\p{L})/iu, A_MENU = /men[uúü]|speisekarte|karte|\bcarta\b|\bcarte\b|\bcard[aá]pio\b|\blist/iu
/** What they call the menu, where they ask for it, or null. */
export function setNameIn(words) {
  const opening = String(words ?? '').split(/[.!?;,:\n]+/).map((one) => one.trim()).filter(Boolean).find((one) => A_MENU.test(one) || SET_NAME.test(one)), at = SET_NAME.exec(opening ?? '')
  if (!at) return null
  const before = opening.slice(0, at.index).replace(/\S+ (?:for|für|para|pour|de|del) (?:our|my|the|unser\p{L}*|mein\p{L}*|das|die|den|nuestr[oa]|mi|el|noss[oa]|meu|o|notre|mon|le)\s*$/iu, '')
  return NOT_IT.test(before) || A_MENU.test(before) ? null : at[0]
}
/** Whether an amount is said in the sentence that asks for the set menu, as the only one in it: it is what all of it costs, whatever else has a price further on. */
export function costsAll(text, words) {
  const name = onePrice(text) && setNameIn(words), sentence = name && String(words).split(/[.!?](?=\s|$)|\n/).find((one) => one.includes(name)), all = sentence ? sentence.match(new RegExp(MONEY.source, 'giu')) ?? [] : []
  return all.length === 1 && plain(all[0]) === plain(MONEY.exec(text)[0])
}
