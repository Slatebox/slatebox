// Which of the five languages the agent's fixed sentences are written in somebody writes in. Pure.
const TONGUES = {
  de: /(?<!\p{L})(?:karten?|spalten?|(?:ver)?schiebe|der|die|das|und|ein|eine[nmr]?|für|mit|meine?[nmr]?|bitte|ist|wie|mach|erstelle?|\p{L}*umfrage|\p{L}*abstimmung|klasse|zum|zur)(?!\p{L})|ß/giu,
  es: /(?<!\p{L})(?:tarjetas?|columnas?|mueve|pon|el|los|las|una?|para|con|mis?|por|haz|crea|que|cómo|encuesta|votación|clase|añade)(?!\p{L})|[ñ¿¡]/giu,
  fr: /(?<!\p{L})(?:cartes?|colonnes?|déplace|le|les|une?|des|pour|avec|ma|mon|mes|et|crée|créez|fais|ajoute|est|sondage|classe|sur)(?!\p{L})|œ/giu,
  pt: /(?<!\p{L})(?:cartão|cartões|colunas?|mova|os|um|uma|para|com|minha?|meus?|minhas|faça|crie|que|enquete|votação|turma|do|da|não)(?!\p{L})|[ãõ]/giu,
  en: /(?<!\p{L})(?:the|an?|and|for|with|my|our|make|create|add|of|to|on|is|are|how|poll|class|they|their|please|vote|live|quick|run|ask)(?!\p{L})/giu,
  // (known only so that nobody is answered in a neighbor's language)
  none: /(?<!\p{L})(?:sposta|scheda|colonna|il|lo|gli|della|per|mia|mio|sondaggio|het|een|voor|maak|mijn|dla|zrób|stwórz)(?!\p{L})|[^\p{Script=Latin}\p{N}\p{P}\p{S}\p{Z}\s]/giu,
}
/** 'en', 'de', 'es', 'fr' or 'pt', by the words that ask (not by the question they ask it with), or null where it is none of them. */
export default function languageOf(text) {
  const said = String(text ?? '').slice(0, 2000)
  const counts = (part) => Object.entries(TONGUES).map(([language, re]) => [language, (part.match(re) ?? []).length]).sort((a, b) => b[1] - a[1])
  let all = counts(said.split(/:\s/)[0])
  if (all[0][1] === all[1][1]) all = counts(said)
  const first = all[0]
  const none = all.find(([language]) => language === 'none')[1]
  return !first[1] || none >= first[1] ? null : first[0]
}
