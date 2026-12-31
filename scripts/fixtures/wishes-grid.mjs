// Generated requests, so that no kind can be forgotten: one added to kinds-list.mjs is in here by itself.
//   wishesGrid()   the plainest there are: every kind by every name people use for it in five languages, with each of six looks, right
//                  behind it, at the end, and in a sentence of its own
//   ordersGrid()   the same looks in eleven ways people really order ("We printed a menu last year. Now we need a poster with our logo")
//   theirsGrid()   sentences of theirs that hold the same words and wish for nothing: "Put our logo on the shirts by Monday"
import { LIST } from '../../web/app/server/design/ready/kinds-list.mjs'

const LANGS = {
  en: { ask: (kind, look) => `a ${kind}${look} for our spring fair, Saturday May 9`, looks: { dark: 'with a dark background', blue: 'with a blue background', border: 'with a gold border', logo: 'with our logo', school: 'in our school colors', watercolor: 'in watercolor' }, alone: { dark: 'Dark background', blue: 'Blue background', border: 'With a gold border', logo: 'With our logo', school: 'In our school colors', watercolor: 'In watercolor' } },
  es: { ask: (kind, look) => `un ${kind}${look} para nuestra feria de primavera, sábado 9 de mayo`, looks: { dark: 'con fondo oscuro', blue: 'con un fondo azul', border: 'con un borde dorado', logo: 'con nuestro logo', school: 'con los colores de la escuela', watercolor: 'en acuarela' }, alone: { dark: 'Fondo oscuro', blue: 'Fondo azul', border: 'Con un borde dorado', logo: 'Con nuestro logo', school: 'Con los colores de la escuela', watercolor: 'En acuarela' } },
  pt: { ask: (kind, look) => `um ${kind}${look} para a nossa feira da primavera, sábado, 9 de maio`, looks: { dark: 'com fundo escuro', blue: 'com um fundo azul', border: 'com uma borda dourada', logo: 'com o nosso logo', school: 'nas cores da escola', watercolor: 'em aquarela' }, alone: { dark: 'Fundo escuro', blue: 'Fundo azul', border: 'Com uma borda dourada', logo: 'Com o nosso logo', school: 'Nas cores da escola', watercolor: 'Em aquarela' } },
  fr: { ask: (kind, look) => `une ${kind}${look} pour notre fête du printemps, samedi 9 mai`, looks: { dark: 'avec un fond sombre', blue: 'avec un fond bleu', border: 'avec une bordure dorée', logo: 'avec notre logo', school: 'aux couleurs de l’école', watercolor: 'à l’aquarelle' }, alone: { dark: 'Fond sombre', blue: 'Fond bleu', border: 'Avec une bordure dorée', logo: 'Avec notre logo', school: 'Aux couleurs de l’école', watercolor: 'À l’aquarelle' } },
  de: { ask: (kind, look) => `ein ${kind}${look} für unser Frühlingsfest, Samstag, 9. Mai`, looks: { dark: 'mit dunklem Hintergrund', blue: 'mit blauem Hintergrund', border: 'mit goldenem Rand', logo: 'mit unserem Logo', school: 'in unseren Schulfarben', watercolor: 'in Aquarell' }, alone: { dark: 'Dunkler Hintergrund', blue: 'Blauer Hintergrund', border: 'Mit goldenem Rand', logo: 'Mit unserem Logo', school: 'In unseren Schulfarben', watercolor: 'In Aquarell' } },
}
export const LOOKS = Object.keys(LANGS.en.looks)
/** [{ id, lang, kind, look, place, words }]. every: with every name of a kind, else with its first in each language. */
export function wishesGrid({ every = false } = {}) {
  const out = []
  for (const [id, , , names, , elsewhere] of LIST) {
    if (elsewhere) continue
    for (const [lang, { ask, looks, alone }] of Object.entries(LANGS)) for (const kind of every ? names[lang] ?? [] : (names[lang] ?? []).slice(0, 1)) for (const look of LOOKS) {
      // (a logo with our logo on it is no request)
      if (look === 'logo' && id === 'logo') continue
      out.push({ id, lang, kind, look, place: 'behind it', words: ask(kind, ` ${looks[look]}`) }, { id, lang, kind, look, place: 'at the end', words: `${ask(kind, '')}, ${looks[look]}` }, { id, lang, kind, look, place: 'its own sentence', words: `${ask(kind, '')}. ${alone[look]}` })
    }
  }
  return out
}

// (bare: the look between two marks, end: behind the last word of what it is for)
const BARE = {
  en: { dark: 'dark background', blue: 'blue background', border: 'gold border', logo: 'our logo at the top', school: 'use our school colors', watercolor: 'do it in watercolor' },
  es: { dark: 'fondo oscuro', blue: 'fondo azul', border: 'borde dorado', logo: 'nuestro logo arriba', school: 'usa los colores de la escuela', watercolor: 'en acuarela' },
  pt: { dark: 'fundo escuro', blue: 'fundo azul', border: 'borda dourada', logo: 'nosso logo em cima', school: 'use as cores da escola', watercolor: 'em aquarela' },
  fr: { dark: 'fond sombre', blue: 'fond bleu', border: 'bordure dorée', logo: 'notre logo en haut', school: 'utilise les couleurs de l’école', watercolor: 'à l’aquarelle' },
  de: { dark: 'dunkler Hintergrund', blue: 'blauer Hintergrund', border: 'goldener Rand', logo: 'unser Logo oben', school: 'nutze unsere Schulfarben', watercolor: 'in Aquarell' },
}
const upper = (text) => text[0].toUpperCase() + text.slice(1)
const ORDERS = {
  en: { need: (k, w) => `I need a ${k} ${w} for my daughter's birthday party`, can: (k, w) => `Can you make a ${k} for the summer concert ${w}?`, first: (k, w) => `For our bake sale, a ${k} ${w}`, please: (k, w) => `please design a ${k} for our team dinner ${w}, Friday 7 pm`, big: (k, w) => `a big ${k} ${w}, for the front window`, story: (k, w) => `Hi! We are opening a bakery on May 9. We want a ${k} ${w}. Thanks!`, about: (k, w) => `a ${k} about recycling ${w}`, dash: (k, w, b) => `${k} for the science fair - ${b} - May 9`, paren: (k, w, b) => `a ${k} for the science fair (${b}), May 9`, other: (k, w) => `We printed a menu last year. Now we need a ${k} ${w} for the garden party`, letter: (k, w, b) => `a ${k} for the book club. ${upper(b)}, and big letters`, place: (k, w) => `a ${k} for our jazz night, May 9 at 7 pm at Town Hall ${w}`, it: (k, w) => `a ${k} for our jazz night. Please design it ${w}` },
  es: { need: (k, w) => `Necesito un ${k} ${w} para la fiesta de mi hija`, can: (k, w) => `¿Puedes hacer un ${k} para el concierto de verano ${w}?`, first: (k, w) => `Para nuestra venta de pasteles, un ${k} ${w}`, big: (k, w) => `un ${k} grande ${w}, para la ventana`, story: (k, w) => `¡Hola! Abrimos una panadería el 9 de mayo. Queremos un ${k} ${w}. ¡Gracias!`, about: (k, w) => `un ${k} sobre el reciclaje ${w}`, dash: (k, w, b) => `${k} para la feria de ciencias - ${b} - 9 de mayo`, paren: (k, w, b) => `un ${k} para la feria de ciencias (${b}), 9 de mayo`, place: (k, w) => `un ${k} para nuestra noche de jazz, 9 de mayo a las 19:00 en el Salón Azul ${w}` },
  pt: { need: (k, w) => `Preciso de um ${k} ${w} para a festa da minha filha`, can: (k, w) => `Você pode fazer um ${k} para o concerto de verão ${w}?`, first: (k, w) => `Para a nossa venda de bolos, um ${k} ${w}`, big: (k, w) => `um ${k} grande ${w}, para a vitrine`, story: (k, w) => `Olá! Vamos abrir uma padaria no dia 9 de maio. Queremos um ${k} ${w}. Obrigada!`, about: (k, w) => `um ${k} sobre reciclagem ${w}`, dash: (k, w, b) => `${k} para a feira de ciências - ${b} - 9 de maio`, paren: (k, w, b) => `um ${k} para a feira de ciências (${b}), 9 de maio`, place: (k, w) => `um ${k} para a nossa noite de jazz, 9 de maio às 19h no Salão Azul ${w}` },
  fr: { need: (k, w) => `Je voudrais une ${k} ${w} pour la fête de ma fille`, can: (k, w) => `Peux-tu faire une ${k} pour le concert d’été ${w} ?`, first: (k, w) => `Pour notre vente de gâteaux, une ${k} ${w}`, big: (k, w) => `une grande ${k} ${w}, pour la vitrine`, story: (k, w) => `Bonjour ! Nous ouvrons une boulangerie le 9 mai. Nous voulons une ${k} ${w}. Merci !`, about: (k, w) => `une ${k} sur le recyclage ${w}`, dash: (k, w, b) => `${k} pour la fête des sciences - ${b} - 9 mai`, paren: (k, w, b) => `une ${k} pour la fête des sciences (${b}), 9 mai`, place: (k, w) => `une ${k} pour notre soirée jazz, le 9 mai à 19h au Salon Bleu ${w}` },
  de: { need: (k, w) => `Ich brauche ein ${k} ${w} für die Party meiner Tochter`, can: (k, w) => `Kannst du ein ${k} für das Sommerkonzert ${w} machen?`, first: (k, w) => `Für unseren Kuchenverkauf ein ${k} ${w}`, big: (k, w) => `ein großes ${k} ${w}, für das Schaufenster`, story: (k, w) => `Hallo! Wir eröffnen am 9. Mai eine Bäckerei. Wir möchten ein ${k} ${w}. Danke!`, about: (k, w) => `ein ${k} über Recycling ${w}`, dash: (k, w, b) => `${k} für die Wissenschaftsmesse - ${b} - 9. Mai`, paren: (k, w, b) => `ein ${k} für die Wissenschaftsmesse (${b}), 9. Mai`, place: (k, w) => `ein ${k} für unseren Jazzabend, 9. Mai um 19 Uhr im Rathaus ${w}`, day: (k, w) => `ein ${k} für unser Fest am 9. Mai ${w}` },
}
/** [{ id, lang, kind, look, form, words }]. every: with every English name of a kind, else with its first in each language. forms: only these, in English. */
export function ordersGrid({ every = false, forms: only = null } = {}) {
  const out = []
  for (const [id, , , names, , elsewhere] of LIST) if (!elsewhere) for (const [lang, forms] of Object.entries(ORDERS)) if (!only || lang === 'en') for (const kind of (names[lang] ?? []).slice(0, every && lang === 'en' ? undefined : 1)) for (const look of LOOKS) {
    if (look === 'logo' && id === 'logo') continue
    for (const [form, make] of Object.entries(forms)) if (!only || only.includes(form)) out.push({ id, lang, kind, look, form, words: make(kind, LANGS[lang].looks[look], BARE[lang][look]) })
  }
  return out
}

// (what: the look words, as a thing somebody has, wears, sells or paints)
const THINGS = {
  en: { of: ['a white background', 'a dark background', 'a gold border', 'our logo', 'our school colors', 'glitter'], say: [(w) => `We always use ${w} for your photos`, (w) => `Put ${w} on the shirts by Monday`, (w) => `You will add ${w} to a card and take it home`, (w) => `Bring a card and add ${w} to it`, (w) => `Our shop paints mugs with ${w}, $12 each`, (w) => `The band plays in front of ${w} on Friday`, (w) => `Ana put ${w} on every mask for the play`, (w) => `Everyone gets a mug with ${w}`], ask: 'a flyer for our shop', paste: 'a newsletter from these notes:' },
  es: { of: ['un fondo blanco', 'un fondo oscuro', 'un borde dorado', 'nuestro logo', 'los colores de la escuela', 'purpurina'], say: [(w) => `Siempre usamos ${w} para tus fotos`, (w) => `Pon ${w} en las camisetas antes del lunes`, (w) => `La banda toca con ${w} el viernes`, (w) => `Vendemos tazas con ${w} por 9 euros`, (w) => `Ana puso ${w} en cada máscara de la obra`], ask: 'un volante para nuestra tienda', paste: 'un boletín con estas notas:' },
  pt: { of: ['um fundo branco', 'um fundo escuro', 'uma borda dourada', 'nosso logo', 'as cores da escola', 'glitter'], say: [(w) => `Sempre usamos ${w} nas suas fotos`, (w) => `Coloque ${w} nas camisetas até segunda`, (w) => `A banda toca com ${w} na sexta`, (w) => `Vendemos canecas com ${w} por 9 reais`, (w) => `Ana pintou ${w} em cada máscara da peça`], ask: 'um panfleto para a nossa loja', paste: 'um boletim com estas notas:' },
  fr: { of: ['un fond blanc', 'un fond sombre', 'une bordure dorée', 'notre logo', 'les couleurs de l’école', 'des paillettes'], say: [(w) => `Nous utilisons toujours ${w} pour vos photos`, (w) => `Mettez ${w} sur les t-shirts avant lundi`, (w) => `Le groupe joue avec ${w} vendredi`, (w) => `Nous vendons des tasses avec ${w} à 9 euros`, (w) => `Ana a mis ${w} sur chaque masque de la pièce`], ask: 'une affiche pour notre magasin', paste: 'une newsletter avec ces notes :' },
  de: { of: ['einen weißen Hintergrund', 'einen dunklen Hintergrund', 'einen goldenen Rand', 'unser Logo', 'unsere Schulfarben', 'Glitzer'], say: [(w) => `Wir nutzen immer ${w} für eure Fotos`, (w) => `Setze ${w} bis Montag auf die T-Shirts`, (w) => `Die Band spielt am Freitag und zeigt ${w} auf der Bühne`, (w) => `Wir verkaufen Tassen und malen ${w} darauf, 9 Euro`, (w) => `Ana malte ${w} auf jede Maske für das Stück`], ask: 'ein Flyer für unseren Laden', paste: 'ein Newsletter aus diesen Notizen:' },
}
/** [{ lang, sentence, place, words }]: each in a sentence behind the request, as a line under it, in a list, and among notes they pasted. */
export function theirsGrid() {
  const out = []
  for (const [lang, { of, say, ask, paste }] of Object.entries(THINGS)) for (const thing of of) for (const make of say) {
    const sentence = make(thing)
    out.push({ lang, sentence, place: 'typed', words: `${ask}. ${sentence}.` }, { lang, sentence, place: 'a line', words: `${ask}\n${sentence}` }, { lang, sentence, place: 'a list', words: `${ask}:\n- ${sentence}\n- 9:00` }, { lang, sentence, place: 'pasted', words: `${paste}\n${sentence}.\n10:30.` })
  }
  return out
}
