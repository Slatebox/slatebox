// What the conversation says of a page made from a template: who wrote what, what is still a stand-in, what is not on it, and that a
// relative was used where the thing itself has no page here yet. Short, in the page's language. Pure.
import { named } from './samples.mjs'

const SAY = {
  wrote: { en: 'The wording is mine; every name, day and number is yours.', es: 'El texto lo escribí yo; los nombres, días y números son tuyos.', pt: 'O texto é meu; nomes, dias e números são seus.', fr: 'Le texte est de moi ; les noms, jours et chiffres sont les vôtres.', de: 'Der Text ist von mir; Namen, Tage und Zahlen sind von dir.' },
  rule: { en: 'The agent could not write just now, so I set your own words.', es: 'El agente no pudo escribir ahora, así que puse tus propias palabras.', pt: 'O agente não pôde escrever agora, então usei as suas palavras.', fr: 'L’agent n’a pas pu écrire à l’instant, j’ai donc posé vos propres mots.', de: 'Der Agent konnte gerade nicht schreiben, darum stehen dort deine eigenen Worte.' },
  pasted: { en: 'The words are yours, as you pasted them, with the newest first.', es: 'Las palabras son tuyas, tal como las pegaste, con lo más reciente primero.', pt: 'As palavras são suas, como você colou, com o mais recente primeiro.', fr: 'Les mots sont les vôtres, tels que vous les avez collés, le plus récent en premier.', de: 'Die Worte sind deine, wie du sie eingefügt hast, das Neueste zuerst.' },
  samples: { en: (list) => `Still stand-ins, in a lighter color: ${list}. Tell me and I put them in.`, es: (list) => `Aún de muestra, en un color más claro: ${list}. Dímelo y lo pongo.`, pt: (list) => `Ainda de exemplo, em cor mais clara: ${list}. Diga-me e eu coloco.`, fr: (list) => `Encore à remplir, en plus clair : ${list}. Dites-le-moi et je l’ajoute.`, de: (list) => `Noch Platzhalter, in hellerer Farbe: ${list}. Sag sie mir, und ich trage sie ein.`, it: (list) => `Ancora da completare, in un colore più chiaro: ${list}. Dimmeli e li inserisco.` },
  byHand: { en: (list) => `An empty line to write on: ${list}.`, es: (list) => `Una línea vacía para escribir: ${list}.`, pt: (list) => `Uma linha vazia para escrever: ${list}.`, fr: (list) => `Une ligne vide à remplir : ${list}.`, de: (list) => `Eine leere Linie zum Eintragen: ${list}.` },
  unsaid: { en: (list) => `There is no line of its own yet for: ${list}. Tell me and I add it.`, es: (list) => `Aún no tiene una línea propia: ${list}. Dímelo y lo añado.`, pt: (list) => `Ainda não tem uma linha própria: ${list}. Diga-me e eu adiciono.`, fr: (list) => `Pas encore de ligne à part pour : ${list}. Dites-le-moi et je l’ajoute.`, de: (list) => `Noch ohne eigene Zeile: ${list}. Sag es mir, dann kommt es dazu.` },
  // (only of what they surely never wrote: complete.mjs `never`)
  never: { en: (list) => `Not on it, because you did not say: ${list}. Tell me and I add it.`, es: (list) => `No está porque no me lo dijiste: ${list}. Dímelo y lo añado.`, pt: (list) => `Não está porque você não disse: ${list}. Diga-me e eu adiciono.`, fr: (list) => `N’y figure pas, faute de le savoir : ${list}. Dites-le-moi et je l’ajoute.`, de: (list) => `Fehlt, weil du es nicht gesagt hast: ${list}. Sag es mir, dann kommt es dazu.` },
  near: { en: (as, name) => `I made it as a ${as}; a layout of its own for a ${name} is not here yet.`, es: (as, name) => `Lo hice como ${as}; aún no hay un diseño propio para ${name}.`, pt: (as, name) => `Fiz como ${as}; ainda não há um modelo próprio para ${name}.`, fr: (as, name) => `Je l’ai fait comme ${as} ; il n’y a pas encore de modèle propre pour ${name}.`, de: (as, name) => `Ich habe es als ${as} gemacht; eine eigene Vorlage für ${name} gibt es noch nicht.` },
}
// (several days, and no telling which is its own: nothing is missing, and the open place is said all the same)
const WHICH = { en: 'More than one day stands on it: tell me which one it is and I give it a line of its own.', es: 'Hay más de un día en la página: dime cuál es y le doy su propia línea.', pt: 'Há mais de um dia na página: diga-me qual é e dou a ele uma linha própria.', fr: 'Plus d’un jour figure sur la page : dites-moi lequel est le bon et je lui donne sa propre ligne.', de: 'Es stehen mehrere Tage darauf: Sag mir, welcher es ist, dann bekommt er eine eigene Zeile.' }
const PHOTO = { en: 'The empty frame is for your photo: press it and add one.', es: 'El marco vacío es para tu foto: púlsalo y añádela.', pt: 'A moldura vazia é para a sua foto: clique nela e adicione.', fr: 'Le cadre vide attend votre photo : cliquez dessus et ajoutez-la.', de: 'Der leere Rahmen ist für dein Foto: Klick darauf und füge es ein.' }
const DRAWN = { en: 'The drawing keeps the place of your photo: press it and add one.', es: 'El dibujo guarda el lugar de tu foto: púlsalo y añádela.', pt: 'O desenho guarda o lugar da sua foto: clique nele e adicione.', fr: 'Le dessin tient la place de votre photo : cliquez dessus et ajoutez-la.', de: 'Die Zeichnung hält den Platz für dein Foto frei: Klick darauf und füge es ein.' }
const NOT = { en: (list) => `I left out ${list}: you have not told me that.`, es: (list) => `No puse ${list}: eso no me lo has dicho.`, pt: (list) => `Não pus ${list}: isso você não me disse.`, fr: (list) => `Je n’ai pas mis ${list} : vous ne me l’avez pas dit.`, de: (list) => `${list} habe ich weggelassen: Das hast du mir nicht gesagt.` }
const AS = { news: ['newsletter', 'boletín', 'boletim', 'bulletin', 'Rundbrief'], event: ['flyer', 'volante', 'folheto', 'flyer', 'Flyer'], post: ['post', 'publicación', 'post', 'post', 'Post'] }
const say = (key, lang) => SAY[key][lang] ?? SAY[key].en

// (what they wanted a picture of has none on this page: never without a word)
const NO_PICTURE = { en: (what) => `I could not draw “${what}”, so there is no picture of it on the page. You can add your own.`, es: (what) => `No pude dibujar “${what}”, así que no hay una imagen de eso en la página. Puedes añadir la tuya.`, pt: (what) => `Não consegui desenhar “${what}”, então não há uma imagem disso na página. Você pode adicionar a sua.`, fr: (what) => `Je n’ai pas pu dessiner « ${what} », il n’y en a donc pas d’image sur la page. Vous pouvez ajouter la vôtre.`, de: (what) => `Ich konnte „${what}“ nicht zeichnen, darum ist kein Bild davon auf der Seite. Du kannst ein eigenes einfügen.` }
export const noPictureSaid = (what, lang) => (NO_PICTURE[lang] ?? NO_PICTURE.en)(lang === 'de' ? what.replace(/^(?:eine?[mnrs]?|de[mnr]|die|das)\s+/i, '') : what)
const UNDONE = { en: (list) => `Not done on this page: ${list}.`, es: (list) => `No lo hice en esta página: ${list}.`, pt: (list) => `Não fiz nesta página: ${list}.`, fr: (list) => `Pas fait sur cette page : ${list}.`, de: (list) => `Auf dieser Seite nicht umgesetzt: ${list}.` }
const LOGO = { en: 'Your logo is not on it yet: say “put our logo on it” here and choose its file.', es: 'Tu logo aún no está: arrastra su archivo sobre la página o pégalo.', pt: 'O seu logo ainda não está: arraste o arquivo para a página ou cole-o.', fr: 'Votre logo n’y est pas encore : faites glisser son fichier sur la page ou collez-le.', de: 'Dein Logo fehlt noch: Zieh die Datei auf die Seite oder füge sie ein.' }
/** What they wished and the page does not do (wishes.mjs undone), every one of them by their own words. */
const UNSURE = {
  en: (list) => `I was not sure ${list} was meant for the look of this page, so I left the look as it is. Say so if it was.`, es: (list) => `No sé si ${list} era para el aspecto de esta página, así que no lo cambié. Dímelo si lo era.`,
  pt: (list) => `Não sei se ${list} era para o visual desta página, então não o mudei. Diga-me se era.`, fr: (list) => `Je ne sais pas si ${list} concernait l’aspect de cette page, je n’y ai donc pas touché. Dites-le-moi si oui.`,
  de: (list) => `Ich war nicht sicher, ob ${list} das Aussehen dieser Seite meint, und habe es so gelassen. Sag es mir, wenn ja.`,
}
const TOOK = {
  en: (said) => `I took “${said}” for the background of this page. If you meant something else, tell me and I change it back.`, es: (said) => `Tomé “${said}” como el fondo de esta página. Si era otra cosa, dímelo y lo cambio.`,
  pt: (said) => `Entendi “${said}” como o fundo desta página. Se era outra coisa, diga-me e eu mudo de volta.`, fr: (said) => `J’ai pris “${said}” pour le fond de cette page. Si c’était autre chose, dites-le-moi et je le change.`,
  de: (said) => `Ich habe “${said}” als Hintergrund dieser Seite verstanden. Wenn etwas anderes gemeint war, sag es mir und ich ändere es zurück.`,
}
const TEAM = {
  en: (name) => `Your team’s logo is on it (“${name}”, from your brand kit). Drag it where you want it.`, es: (name) => `El logo de tu equipo ya está puesto (“${name}”, de tu kit de marca). Arrástralo adonde quieras.`,
  pt: (name) => `O logo da sua equipe já está nela (“${name}”, do seu kit de marca). Arraste-o para onde quiser.`, fr: (name) => `Le logo de votre équipe y est (“${name}”, de votre kit de marque). Faites-le glisser où vous voulez.`,
  de: (name) => `Das Logo deines Teams ist drauf (“${name}”, aus eurem Brand Kit). Zieh es, wohin du willst.`,
}
const NO_ROOM = {
  en: 'There is no room for your team’s logo on this page. Say “put our logo on it” here and it stands beside it.', es: 'No hay sitio para el logo de tu equipo en esta página.', pt: 'Não há espaço para o logo da sua equipe nesta página.',
  fr: 'Il n’y a pas de place pour le logo de votre équipe sur cette page.', de: 'Für das Logo deines Teams ist auf dieser Seite kein Platz.',
}
const WITHOUT = { en: (list) => `There is no room for it on the ${list}.`, es: (list) => `No cabe en: ${list}.`, pt: (list) => `Não cabe em: ${list}.`, fr: (list) => `Pas de place pour lui sur : ${list}.`, de: (list) => `Kein Platz dafür auf: ${list}.` }
/** Which logo it is and where it is not. team: { name, on, without: [the other sizes that have no room] }. */
const logoSaid = ({ name, on, without = [] }, lang) => [on ? (TEAM[lang] ?? TEAM.en)(name.length > 40 ? `${name.slice(0, 26)}…${name.slice(-12)}` : name) : NO_ROOM[lang] ?? NO_ROOM.en, on && without.length ? (WITHOUT[lang] ?? WITHOUT.en)(without.join(', ')) : ''].filter(Boolean).join(' ')
const inQuotes = (list) => list.map((said) => `“${said}”`).join(', ')
const wishesSaid = ({ logo, left, unsure = [], took = null, team = null }, lang) => [team ? logoSaid(team, lang) : '', took ? (TOOK[lang] ?? TOOK.en)(took) : '', left.length ? (UNDONE[lang] ?? UNDONE.en)(inQuotes(left)) : '', logo ? LOGO[lang] ?? LOGO.en : '', unsure.length ? (UNSURE[lang] ?? UNSURE.en)(inQuotes(unsure)) : ''].filter(Boolean).join(' ')
const leftOutSaid = (refused, lang) => (NOT[lang] ?? NOT.en)(refused.slice(0, 2).map((text) => `“${text.length > 60 ? `${text.slice(0, 57).trimEnd()}…` : text}”`).join(', '))
const AS_IT_IS = { en: 'The page already says that, so I changed nothing.', es: 'La página ya dice eso, así que no cambié nada.', pt: 'A página já diz isso, então não mudei nada.', fr: 'La page dit déjà cela, je n’ai rien changé.', de: 'Das steht schon auf der Seite, ich habe nichts geändert.' }
export const notDone = (refused, lang) => (refused.length ? leftOutSaid(refused, lang) : AS_IT_IS[lang] ?? AS_IT_IS.en)

const ALSO = { en: ['The', 'and', 'comes', 'come', 'from the same design, beside it.'], es: ['Con el mismo diseño, al lado:', 'y'], pt: ['Com o mesmo design, ao lado:', 'e'], fr: ['Avec le même design, à côté :', 'et'], de: ['Im selben Design, daneben:', 'und'] }
/** The other sizes that come with it: "The story comes from the same design, beside it." */
function alsoSaid(labels, lang) {
  const [lead, and, one, many, end] = ALSO[lang] ?? ALSO.en, list = labels.length > 1 ? `${labels.slice(0, -1).join(', ')} ${and} ${labels.at(-1)}` : labels[0]
  return end ? `${lead} ${list} ${labels.length > 1 ? many : one} ${end}` : `${lead} ${list}.`
}

// (the photo is what the page has to say: photo.mjs)
const ASK = { en: (of) => `Please add a photo${of ? ` of ${of}` : ''}: press the empty place and choose one.`, es: (of) => `Añade una foto${of ? ` de ${of}` : ''}: pulsa el espacio vacío y elígela.`, pt: (of) => `Adicione uma foto${of ? ` de ${of}` : ''}: clique no espaço vazio e escolha.`, fr: (of) => `Ajoutez une photo${of ? ` de ${of}` : ''} : cliquez sur l’espace vide et choisissez-la.`, de: (of) => `Füge bitte ein Foto${of ? ` von ${of}` : ''} ein: Klick auf den leeren Platz und wähle es aus.` }
// (a day that stands beside something else they named may be the event's own: its place stays open, and one question asks)
const DOUBT = {
  day: { en: (d) => `Is ${d} the day of it? I left the day open.`, es: (d) => `¿Es ${d} el día del evento? Dejé el día abierto.`, pt: (d) => `${d} é o dia do evento? Deixei o dia em aberto.`, fr: (d) => `${d}, est-ce le jour de l’événement ? J’ai laissé le jour ouvert.`, de: (d) => `Ist ${d} der Tag dafür? Den Tag habe ich offen gelassen.` },
  // ("9 to 5" as well as "7 pm")
  time: { en: (d) => `Is ${d} the time of it? I left the time open.`, es: (d) => `¿Es ${d} la hora del evento? Dejé la hora abierta.`, pt: (d) => `${d} é o horário do evento? Deixei a hora em aberto.`, fr: (d) => `${d}, est-ce l’heure de l’événement ? J’ai laissé l’heure ouverte.`, de: (d) => `Ist ${d} die Uhrzeit dafür? Die Uhrzeit habe ich offen gelassen.` },
  place: { en: (d) => `Is ${d} where it is? I left the place open.`, es: (d) => `¿Es en ${d}? Dejé el lugar abierto.`, pt: (d) => `É em ${d}? Deixei o lugar em aberto.`, fr: (d) => `Est-ce à ${d} ? J’ai laissé le lieu ouvert.`, de: (d) => `Ist der Ort dafür ${d}? Den Ort habe ich offen gelassen.` },
}
// (their sentence with the day in it stands on the page: nothing is missing, it only has no line of its own)
const STANDS = {
  day: { en: (d) => `Is ${d} the day of it? If so, I give it a line of its own; if not, tell me the day.`, es: (d) => `¿Es ${d} el día del evento? Si es así, le doy su propia línea; si no, dime el día.`, pt: (d) => `${d} é o dia do evento? Se for, dou a ele uma linha própria; se não, diga-me o dia.`, fr: (d) => `${d}, est-ce le jour de l’événement ? Si oui, je lui donne sa propre ligne ; sinon, dites-moi le jour.`, de: (d) => `Ist ${d} der Tag dafür? Wenn ja, bekommt er eine eigene Zeile; wenn nicht, sag mir den Tag.` },
  time: { en: (d) => `Is ${d} the time of it? If so, I give it a line of its own; if not, tell me the time.`, es: (d) => `¿Es ${d} la hora del evento? Si es así, le doy su propia línea; si no, dime la hora.`, pt: (d) => `${d} é o horário do evento? Se for, dou a ele uma linha própria; se não, diga-me o horário.`, fr: (d) => `${d}, est-ce l’heure de l’événement ? Si oui, je lui donne sa propre ligne ; sinon, dites-moi l’heure.`, de: (d) => `Ist ${d} die Uhrzeit dafür? Wenn ja, bekommt sie eine eigene Zeile; wenn nicht, sag mir die Uhrzeit.` },
}
// what they gave and is not on this page (gathered.mjs)
const APART = {
  en: (said) => `I left this out: ${said}. If it belongs on this page, tell me.`, es: (said) => `Dejé esto fuera: ${said}. Si va en esta página, dímelo.`, pt: (said) => `Deixei isto de fora: ${said}. Se fizer parte desta página, diga-me.`,
  fr: (said) => `Je n’ai pas mis ceci : ${said}. Si cela va sur cette page, dites-le-moi.`, de: (said) => `Das habe ich weggelassen: ${said}. Gehört es auf diese Seite, sag es mir.`,
}
// (by its first words, up to a number, an address or the end of the sentence: nobody needs the rest read back)
const begins = (text) => { const one = text.replace(/\s+/g, ' ').trim(), [head] = one.split(/\s*(?:[^\s“”"]*[\d@]|[.!?;:,](?=\s|$))/); return !/\p{L}{3}/u.test(head) ? null : head.length > 50 ? `${head.slice(0, 47).trimEnd()}…` : head.length < one.replace(/[.!?]$/, '').length ? `${head}…` : head }
export const apartSaid = (texts, lang) => (texts?.length ? (APART[lang] ?? APART.en)(`“${texts.map(begins).find(Boolean) ?? '…'}”`) : '')
// (what a later message put right: told, so that one that was meant to stay is seen)
const RIGHT = {
  en: (was) => `You put this right later, so I left out the earlier ${was}.`, es: (was) => `Lo corregiste después, así que quité lo anterior: ${was}.`, pt: (was) => `Você corrigiu isso depois, então tirei o anterior: ${was}.`,
  fr: (was) => `Vous l’avez corrigé ensuite, j’ai donc retiré ce qui était avant : ${was}.`, de: (was) => `Das hast du später berichtigt, deshalb fehlt das Frühere: ${was}.`,
}
export const putRight = (was, lang) => (was?.length ? (RIGHT[lang] ?? RIGHT.en)(was.slice(0, 3).map((one) => `“${one}”`).join(', ')) : '')
const KEPT = {
  en: (was) => `I kept ${was}. Did you change that later?`, es: (was) => `Dejé ${was}. ¿Lo cambiaste después?`, pt: (was) => `Mantive ${was}. Você mudou isso depois?`, fr: (was) => `J’ai gardé ${was}. L’avez-vous changé ensuite ?`, de: (was) => `Ich habe ${was} behalten. Hast du das später geändert?`,
}
export const keptSaid = (was, lang) => (was?.length ? (KEPT[lang] ?? KEPT.en)(was.slice(0, 3).map((one) => `“${one}”`).join(', ')) : '')
/** The headline of a page when nobody said what it is for: ours is a guess, and they are told so. */
const GUESSED = {
  en: (title) => `I was not sure what this is for, so the headline “${title}” is a guess. Tell me the right one and I change it.`, es: (title) => `No estaba claro para qué es, así que el título “${title}” es una suposición. Dime el correcto y lo cambio.`,
  pt: (title) => `Não ficou claro para que é, então o título “${title}” é um palpite. Diga-me o certo e eu mudo.`, fr: (title) => `Je n’étais pas sûr de ce dont il s’agit : le titre « ${title} » est une supposition. Donnez-moi le bon et je le change.`,
  de: (title) => `Mir war nicht klar, wofür das ist. Die Überschrift „${title}“ ist geraten. Sag mir die richtige, dann ändere ich sie.`,
}
export const guessedSaid = (title, lang) => (typeof title === 'string' && title.trim() ? (GUESSED[lang] ?? GUESSED.en)(title.replace(/\s+/g, ' ').trim()) : '')
/** samples: [{ asks }], wrote: a line was written for them, by: 'agent' | 'rule' | 'pasted', own: whether the kind has layouts of its own,
 *  frame: whether a place for their photo still waits for it, drawn: with a drawing of ours in it until then, also: the other sizes made of it, unsaid: [{ asks }] what a reader will miss and nobody gave,
 *  doubt: the one fact that may be the page's own, which: whether several days stand on it and none is known to be its own,
 *  noPicture: what they wanted a picture of and has none here, wishes: what they wished of the look and the page does not do (wishes.mjs), told: what is said of the request itself (exec/design-draft.mjs cardRequest). */
export function replyOf({ samples = [], wrote = false, by = 'agent', kind, family, own = true, lang = 'en', refused = [], frame = false, drawn = false, also = [], unsaid = [], byHand = [], told = null, wishes = null, doubt = null, which = false, asksPhoto = null, noPicture = null }) {
  const list = named(samples.map(({ asks }) => asks), lang, 4), i = Math.max(0, ['en', 'es', 'pt', 'fr', 'de'].indexOf(lang))
  return [told, refused.length ? leftOutSaid(refused, lang) : '', noPicture ? noPictureSaid(noPicture, lang) : '', wishes ? wishesSaid(wishes, lang) : '', own ? '' : say('near', lang)(AS[family]?.[i] ?? family, kind.name.toLowerCase()), by === 'rule' || by === 'pasted' ? say(by, lang) : wrote ? say('wrote', lang) : '', list ? say('samples', lang)(list) : '', byHand.length ? say('byHand', lang)(named(byHand.map(({ asks }) => asks), lang, 4)) : '', unsaid.length ? say(unsaid.every(({ never }) => never) ? 'never' : 'unsaid', lang)(named(unsaid.map(({ asks }) => asks), lang)) : '', doubt ? ((one) => (one[lang] ?? one.en)(doubt.text))((doubt.said && STANDS[doubt.key]) || DOUBT[doubt.key]) : which ? WHICH[lang] ?? WHICH.en : '', frame ? (asksPhoto ? (ASK[lang] ?? ASK.en)(asksPhoto.of) : (drawn ? DRAWN : PHOTO)[lang] ?? (drawn ? DRAWN : PHOTO).en) : '', also.length ? alsoSaid(also, lang) : ''].filter(Boolean).join(' ')
}
