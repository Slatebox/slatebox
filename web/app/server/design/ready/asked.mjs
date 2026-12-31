// Which part of a message asks something of us, and which part they pasted. A look is read only where they ask for one: "Built posters on
// a dark background" in a resume means nothing for the page (wishes.mjs askOf). Pure.
//
//   pastedAt(text)      { from, to, resume, last: { from, to } | null } or null: from where to where it is pasted, and the short lines
//                       below an empty line at its end, which may be said to us
// How long a message is says nothing: people type long requests too.
//
//   ordersUs(sentence)  whether it begins as an order to us: "make the background blue", "use our logo"

const NOUN = '(?:notes?|text|words|resume|résumé|cv|minutes|email|letter|draft|list|program|notas?|textos?|palabras|palavras|lista|programa|texte|mots|liste|notizen|worten|wörtern|lebenslauf)'
const INTRO = new RegExp(`(?<!\\p{L})(?:from|using|with|of|out of|based on|de|desde|con|a partir|com|à partir de|avec|aus|von|mit)\\s+(?:de\\s+)?(?:all )?(?:this|these|the following|esto|estos|estas|este|esta|d?estes?|d?estas?|d?isto|d?isso|ceci|ces|cette|cela|diesen?|diesem|dieser|folgende[mnr]?)(?:\\s+(?:\\p{L}+\\s+){0,2}${NOUN})?\\s*(?::|(?=\\n))|(?<!\\p{L})(?:here (?:is|are)|here['’]s|aquí (?:está|están|va|van)|aqui (?:está|estão|vai|vão)|voici|hier (?:ist|sind))\\s(?:[^\\n:]{0,30}\\s)?${NOUN}(?!\\p{L})[^\\n:]{0,20}(?::|(?=\\n))|(?<!\\p{L})(?:daraus|hieraus|damit)\\s*(?::|(?=\\n))`, 'iu')
const HEADS = /^[ \t]*(?:(?:work |professional )?experience|employment(?: history)?|work history|education|skills|languages|experiencia(?: laboral| profesional)?|educación|formación|habilidades|idiomas|experiência(?: profissional)?|formação|expériences?(?: professionnelles?)?|formation|compétences|langues|berufserfahrung|ausbildung|kenntnisse|sprachen)[ \t]*:?[ \t]*$/gimu
const RESUME = /(?<!\p{L})(?:r[eé]sum[eé]|cv|curr[ií]cul(?:um|o)|lebenslauf)(?!\p{L})/iu
const THING = '(?:flyer|poster|sign|banner|invitation|invite|card|menu|newsletter|post|story|cover|certificate|page|brochure|leaflet|program|volante|cartel|tarjeta|menú|panfleto|cartaz|convite|cartão|affiche|carte|einladung|plakat|karte)'
const ASKING = new RegExp(`^\\s*(?:(?:please|can you|could you|i (?:want|need|would like)|we (?:want|need)|make|create|design|turn|use|with|in|haz|hazme|faça|fais|mach|erstelle)(?!\\p{L})|(?:an?|una?|uma?|une|eine?)\\s+(?:\\p{L}+\\s+){0,3}${THING}(?!\\p{L}))`, 'iu')
const ORDER = /^\s*(?:[-•*]\s*)?(?:(?:please|and|now|por favor|bitte),?\s+)*(?:(?:make|set|print|do|give) (?:it|this|(?:the|its) (?:whole |entire )?(?:page|flyer|poster|card|background|text|title|letters|colou?rs?|thing))(?!\p{L})|(?:use|put|add) (?!to )|(?:i|we)(?:['’]d (?:like|love)| want| need| would (?:like|love)) |can you |could you |hazlo |haz (?:el|la) |usa |pon |añade |quiero |use |coloque |faça |adicione |quero |utilise[rz]? |mets |mettez |ajoute[rz]? |fais[- ]le |je veux |je voudrais |nutze |verwende |mach (?:es|ihn|sie|den|die|das) |setze |ich möchte |ich will )/iu

export const ordersUs = (sentence) => ORDER.test(sentence)

export function pastedAt(text) {
  const words = String(text ?? ''), intro = INTRO.exec(words), lines = words.split('\n')
  const resume = new Set([...words.matchAll(HEADS)].map(([head]) => head.trim().toLowerCase())).size > (RESUME.test(words.slice(0, 200)) ? 0 : 1)
  let from = intro ? intro.index + intro[0].length : null
  if (resume) {
    let at = 0
    for (const line of lines) { if (line.trim() && !(at === 0 && RESUME.test(line)) && !ASKING.test(line)) break; at += line.length + 1 }
    from = Math.min(from ?? at, at)
  }
  if (from === null || !words.slice(from).trim()) return null
  // ('with these words: "Spring Fair", in blue': what stands in quotation marks is what they gave, and no more)
  const quoted = /^\s*(?:"[^"]+"|“[^”]+”|«[^»]+»|„[^“”]+[“”])/u.exec(words.slice(from))
  if (quoted) return { from, to: from + quoted[0].length, resume: false, quoted: true, last: null }
  const end = /\n[ \t]*\n[ \t]*(\S[^\n]{0,160}(?:\n[^\n]{1,160})?)\s*$/u.exec(words.slice(from))
  return { from, to: words.length, resume, last: end ? { from: from + end.index + end[0].indexOf(end[1]), to: words.length } : null }
}
