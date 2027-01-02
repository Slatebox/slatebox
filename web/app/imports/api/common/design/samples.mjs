// The words that stand in for what only the person knows: "Name of the hill", never "Saturday, 10 am". Written here and nowhere else,
// so a stand-in can never be something that might be true. Each asks for one thing, in the page's language. Pure.
import { NO_PRICE, notPriced } from './price.mjs'

export { NO_PRICE }
export const LANGS = Object.freeze(['en', 'es', 'pt', 'fr', 'de'])
const pick = (row, lang) => row[Math.max(0, LANGS.indexOf(lang))] ?? row[0]

// ---- labels ---------------------------------------------------------------------------------------------------------------
const LABELS = {
  day: ['Day', 'Día', 'Dia', 'Jour', 'Tag'], time: ['Time', 'Hora', 'Hora', 'Heure', 'Uhrzeit'], place: ['Place', 'Lugar', 'Local', 'Lieu', 'Ort'], price: ['Price', 'Precio', 'Preço', 'Prix', 'Preis'],
  program: ['Program', 'Programa', 'Programa', 'Programme', 'Programm'], free: ['Nothing planned', 'Nada previsto', 'Nada marcado', 'Rien de prévu', 'Nichts geplant'], thanks: ['Thank you', 'Gracias', 'Agradecimentos', 'Merci', 'Danke'],
  voucher: ['Gift voucher', 'Vale de regalo', 'Vale-presente', 'Bon cadeau', 'Geschenkgutschein'], to: ['To', 'Para', 'Para', 'Pour', 'Für'], from: ['From', 'De', 'De', 'De la part de', 'Von'], until: ['Valid until', 'Válido hasta', 'Válido até', 'Valable jusqu’au', 'Gültig bis'], number: ['No.', 'N.º', 'N.º', 'N°', 'Nr.'], open: ['Open', 'Abierto', 'Aberto', 'Ouvert', 'Geöffnet'], lasts: ['Valid for', 'Válido por', 'Válido por', 'Valable', 'Gültig'], amount: ['Amount', 'Importe', 'Valor', 'Montant', 'Betrag'],
  signature: ['Signature', 'Firma', 'Assinatura', 'Signature', 'Unterschrift'], date: ['Date', 'Fecha', 'Data', 'Date', 'Datum'],
  act: ['What to do', 'Qué hacer', 'O que fazer', 'Que faire', 'Was zu tun ist'], reach: ['Contact', 'Contacto', 'Contato', 'Contact', 'Kontakt'], rsvp: ['RSVP', 'Confirma', 'Confirme', 'RSVP', 'Rückmeldung'],
  dates: ['Dates to remember', 'Fechas para recordar', 'Datas para lembrar', 'Dates à retenir', 'Termine zum Vormerken'], inside: ['More inside', 'Más adentro', 'Mais por dentro', 'La suite à l’intérieur', 'Mehr im Innenteil'], specials: ['Specials', 'Especiales', 'Especiais', 'Suggestions', 'Empfehlungen'],
}
/**
 * A page in a language beyond the five: the words over its facts in Italian and Dutch, and no word at all in any other, since "Price" in English
 * says less to its readers than "80 €" does by itself. What a page can't do without ("Signature") stays.
 */
const BEYOND = {
  it: { day: 'Giorno', time: 'Ora', place: 'Luogo', price: 'Prezzo', act: 'Partecipa', reach: 'Contatti', rsvp: 'Conferma', when: 'Quando', where: 'Dove', bring: 'Da portare', join: 'Iscrizioni', ask: 'Informazioni', who: 'Per', what: 'Da sapere', program: 'Programma', thanks: 'Grazie', voucher: 'Buono regalo', to: 'Per', from: 'Da', until: 'Valido fino al', number: 'N.', signature: 'Firma', date: 'Data', dates: 'Date da ricordare' },
  nl: { day: 'Dag', time: 'Tijd', place: 'Plaats', price: 'Prijs', act: 'Doe mee', reach: 'Contact', rsvp: 'Laat het weten', when: 'Wanneer', where: 'Waar', bring: 'Meenemen', join: 'Aanmelden', ask: 'Vragen', who: 'Voor', what: 'Goed om te weten', program: 'Programma', thanks: 'Bedankt', voucher: 'Cadeaubon', to: 'Voor', from: 'Van', until: 'Geldig tot', number: 'Nr.', signature: 'Handtekening', date: 'Datum', dates: 'Data om te onthouden' },
}
const SPARE = new Set(['day', 'time', 'place', 'price', 'act', 'reach', 'rsvp', 'when', 'where', 'bring', 'join', 'ask', 'who', 'what'])
/** Whether a page is in a language these words do not exist in ("it", "pl"): a code of two letters that is none of the five. */
export const isBeyond = (lang) => /^[a-z]{2}$/.test(lang ?? '') && !LANGS.includes(lang)
const over = (key, row, lang) => (isBeyond(lang) ? BEYOND[lang]?.[key] ?? (SPARE.has(key) ? '' : row[0]) : pick(row, lang))
export const labelsIn = (lang) => Object.fromEntries(Object.entries(LABELS).map(([key, row]) => [key, over(key, row, lang)]))
// "What to do" over "Ask for Marta" says nothing: what a reader does about each kind of page
const DOING = {
  'hiring-flyer': ['How to apply', 'Cómo postularte', 'Como se candidatar', 'Pour postuler', 'So bewirbst du dich'], 'lost-pet-flyer': ['Seen them?', '¿Los has visto?', 'Você viu?', 'Vous l’avez vu ?', 'Gesehen?'],
  'service-flyer': ['How to reach us', 'Cómo contactarnos', 'Como falar conosco', 'Nous joindre', 'So erreichst du uns'], 'sale-flyer': ['Good to know', 'Bueno saber', 'Bom saber', 'Bon à savoir', 'Gut zu wissen'],
}
const JOIN_IN = ['Come along', 'Participa', 'Participe', 'Participez', 'Mach mit']
export const actLabel = (kindId, lang) => (isBeyond(lang) ? (DOING[kindId] ? '' : over('act', JOIN_IN, lang)) : pick(DOING[kindId] ?? JOIN_IN, lang))
/** What a fact in a box is about: the agent names one of these, code writes the word. */
const FACTS = {
  when: ['When', 'Cuándo', 'Quando', 'Quand', 'Wann'], where: ['Where', 'Dónde', 'Onde', 'Où', 'Wo'], price: ['Price', 'Precio', 'Preço', 'Prix', 'Preis'], bring: ['Bring', 'Trae', 'Traga', 'À apporter', 'Mitbringen'],
  join: ['Sign up', 'Apúntate', 'Inscreva-se', 'S’inscrire', 'Anmelden'], ask: ['Ask', 'Pregunta a', 'Fale com', 'Contact', 'Fragen an'], who: ['For', 'Para', 'Para', 'Pour', 'Für'], what: ['Good to know', 'Bueno saber', 'Bom saber', 'Bon à savoir', 'Gut zu wissen'],
}
export const FACT_KINDS = Object.freeze(Object.keys(FACTS))
// the headings of a resume
const HEADINGS = { about: ['Profile', 'Perfil', 'Perfil', 'Profil', 'Profil'], jobs: ['Experience', 'Experiencia', 'Experiência', 'Expérience', 'Berufserfahrung'], school: ['Education', 'Formación', 'Formação', 'Formation', 'Ausbildung'], skills: ['Skills', 'Habilidades', 'Habilidades', 'Compétences', 'Kenntnisse'], languages: ['Languages', 'Idiomas', 'Idiomas', 'Langues', 'Sprachen'], more: ['More', 'Además', 'Mais', 'Autres', 'Weiteres'], contact: ['Contact', 'Contacto', 'Contato', 'Contact', 'Kontakt'] }
export const headingsIn = (lang) => Object.fromEntries(Object.entries(HEADINGS).map(([key, row]) => [key, pick(row, lang)]))
export const factLabel = (kind, lang) => over(FACTS[kind] ? kind : 'what', FACTS[kind] ?? FACTS.what, lang)

// ---- whose page it is -----------------------------------------------------------------------------------------------------
const GROUPS = [
  ['church', /\b(?:church|parish|chapel|ministry|congregation|iglesia|parroquia|igreja|paroquia|eglise|paroisse|kirche|gemeinde)\b/, ['Your church’s name', 'El nombre de tu iglesia', 'O nome da sua igreja', 'Le nom de votre église', 'Name eurer Gemeinde']],
  ['school', /\b(?:school|class|classroom|kindergarten|pta|pto|teacher|escuela|colegio|clase|escola|turma|ecole|classe|schule|klasse|kita)\b/, ['Your school or class', 'Tu escuela o clase', 'Sua escola ou turma', 'Votre école ou classe', 'Eure Schule oder Klasse']],
  ['shop', /\b(?:shop|store|bakery|cafe|restaurant|bistro|salon|barber|truck|studio|boutique|tienda|panaderia|taqueria|loja|padaria|boulangerie|magasin|laden|backerei)\b/, ['The name of your place', 'El nombre de tu negocio', 'O nome do seu negócio', 'Le nom de votre maison', 'Name eures Geschäfts']],
  ['company', /\b(?:company|office|business|firm|agency|startup|empresa|oficina|entreprise|bureau|firma|buro|unternehmen)\b/, ['Your company’s name', 'El nombre de tu empresa', 'O nome da sua empresa', 'Le nom de votre entreprise', 'Name eurer Firma']],
  ['club', /\b(?:club|team|league|band|choir|troop|society|association|equipo|coro|time|clube|equipe|chorale|verein|mannschaft|chor)\b/, ['Your group’s name', 'El nombre de tu grupo', 'O nome do seu grupo', 'Le nom de votre groupe', 'Name eurer Gruppe']],
]
const ANYBODY = ['Your name or group', 'Tu nombre o grupo', 'Seu nome ou grupo', 'Votre nom ou groupe', 'Dein Name oder deine Gruppe']
/** The group they speak of, by its word: 'church', 'school', … or null. words: folded (kinds.mjs plain). */
export const groupIn = (words) => GROUPS.find(([, pattern]) => pattern.test(words))?.[0] ?? null

// ---- parts ------------------------------------------------------------------------------------------------------------------
// what each stands for in the reply: "your church's name, the day and the time"
const S = {
  day: [['Day and date', 'Día y fecha', 'Dia e data', 'Jour et date', 'Tag und Datum'], ['the day', 'el día', 'o dia', 'le jour', 'den Tag']],
  time: [['Start time', 'Hora de inicio', 'Hora de início', 'Heure de début', 'Beginn'], ['the time', 'la hora', 'a hora', 'l’heure', 'die Uhrzeit']],
  place: [['Name of the place', 'Nombre del lugar', 'Nome do local', 'Nom du lieu', 'Name des Ortes'], ['the place', 'el lugar', 'o local', 'le lieu', 'den Ort']],
  when: [['Day, date and time', 'Día, fecha y hora', 'Dia, data e hora', 'Jour, date et heure', 'Tag, Datum und Uhrzeit'], ['the day and the time', 'el día y la hora', 'o dia e a hora', 'le jour et l’heure', 'Tag und Uhrzeit']],
  issue: [['Month and year', 'Mes y año', 'Mês e ano', 'Mois et année', 'Monat und Jahr'], ['the month of the issue', 'el mes del número', 'o mês da edição', 'le mois du numéro', 'der Monat der Ausgabe']],
  where: [['Name of the place, and where to park', 'Nombre del lugar y dónde estacionar', 'Nome do local e onde estacionar', 'Nom du lieu, et où se garer', 'Name des Ortes, und wo man parkt'], ['the place', 'el lugar', 'o local', 'le lieu', 'den Ort']],
  ask: [['A name and a phone number', 'Un nombre y un teléfono', 'Um nome e um telefone', 'Un nom et un téléphone', 'Ein Name und eine Telefonnummer'], ['whom to ask', 'a quién preguntar', 'com quem falar', 'qui contacter', 'wen man fragt']],
  reach: [['Your street, town and phone', 'Tu calle, ciudad y teléfono', 'Sua rua, cidade e telefone', 'Votre rue, ville et téléphone', 'Eure Straße, Ort und Telefon'], ['your address and phone', 'tu dirección y teléfono', 'seu endereço e telefone', 'votre adresse et téléphone', 'Adresse und Telefon']],
  reach2: [['Your website or email', 'Tu sitio web o correo', 'Seu site ou e-mail', 'Votre site ou e-mail', 'Eure Webseite oder E-Mail'], ['your website', 'tu sitio web', 'seu site', 'votre site', 'eure Webseite']],
  // a flyer, a poster or a post of which nobody has said yet what it is about
  event: [['The name of your event', 'El nombre de tu evento', 'O nome do seu evento', 'Le nom de votre événement', 'Name eurer Veranstaltung'], ['what it is for', 'para qué es', 'para que é', 'ce qu’elle annonce', 'worum es geht']],
  news: [['Your news in a few words', 'Tu noticia en pocas palabras', 'Sua notícia em poucas palavras', 'Votre nouvelle en quelques mots', 'Eure Neuigkeit in wenigen Worten'], ['what it is about', 'de qué trata', 'sobre o que é', 'son sujet', 'worum es geht']],
  // a newsletter of which nobody has said yet what is in it
  headline: [['Your main story in one line', 'Tu noticia principal en una línea', 'Sua notícia principal em uma linha', 'Votre article principal en une ligne', 'Euer Hauptartikel in einer Zeile'], ['the main story', 'la noticia principal', 'a notícia principal', 'l’article principal', 'den Hauptartikel']],
  second: [['A second story', 'Una segunda noticia', 'Uma segunda notícia', 'Un deuxième article', 'Ein zweiter Artikel'], null], third: [['Something people ask about', 'Algo que la gente pregunta', 'Algo que as pessoas perguntam', 'Ce que l’on vous demande souvent', 'Wonach oft gefragt wird'], null],
  small: [['Two or three sentences go here: who, when and what happened.', 'Aquí van dos o tres frases: quién, cuándo y qué pasó.', 'Aqui entram duas ou três frases: quem, quando e o que aconteceu.', 'Ici, deux ou trois phrases : qui, quand et ce qui s’est passé.', 'Hier stehen zwei oder drei Sätze: wer, wann und was passiert ist.'], null],
  who: [['Name', 'Nombre', 'Nome', 'Prénom', 'Name'], ['the name', 'el nombre', 'o nome', 'le nom', 'den Namen']],
  rsvp: [['Reply to: your name, your phone', 'Responde a: tu nombre, tu teléfono', 'Responda a: seu nome, seu telefone', 'Réponse à : votre nom, votre téléphone', 'Antwort an: dein Name, deine Nummer'], ['how to answer', 'cómo confirmar', 'como confirmar', 'comment répondre', 'wie man antwortet']],
  item: [['Name of the dish', 'Nombre del plato', 'Nome do prato', 'Nom du plat', 'Name des Gerichts'], ['the dishes', 'los platos', 'os pratos', 'les plats', 'die Gerichte']],
  service: [['What you offer', 'Lo que ofreces', 'O que você oferece', 'Ce que vous proposez', 'Was ihr anbietet'], ['what you offer', 'lo que ofreces', 'o que você oferece', 'ce que vous proposez', 'das Angebot']],
  price: [['Price', 'Precio', 'Preço', 'Prix', 'Preis'], ['the prices', 'los precios', 'os preços', 'les prix', 'die Preise']],
  // (over a list of examples the prices are plainly none)
  cost: [['0.00', '0.00', '0.00', '0.00', '0.00'], ['the prices', 'los precios', 'os preços', 'les prix', 'die Preise']],
  from: [['Your name', 'Tu nombre', 'Seu nome', 'Votre nom', 'Dein Name'], ['your name', 'tu nombre', 'seu nome', 'votre nom', 'deinen Namen']],
  presenter: [['Your name', 'Tu nombre', 'Seu nome', 'Votre nom', 'Dein Name'], ['who is presenting', 'quién presenta', 'quem apresenta', 'qui présente', 'wer präsentiert']],
  date: [['What is on, and at what time', 'Qué hay y a qué hora', 'O que acontece e a que horas', 'Ce qui a lieu, et à quelle heure', 'Was ansteht, und um wie viel Uhr'], ['three dates', 'tres fechas', 'três datas', 'trois dates', 'drei Termine']],
  day0: [['00', '00', '00', '00', '00'], null], month0: [['Month', 'Mes', 'Mês', 'Mois', 'Monat'], null],
  // a certificate
  reason: [['What it is for, in a sentence', 'Por qué se entrega, en una frase', 'O motivo, em uma frase', 'Ce qu’il récompense, en une phrase', 'Wofür es ist, in einem Satz'], ['what it is for', 'por qué se entrega', 'o motivo', 'ce qu’il récompense', 'wofür es ist']],
  // a program: its running order, for them to type over
  piece1: [['First on the program', 'Lo primero del programa', 'O primeiro do programa', 'Le premier morceau', 'Das erste Stück'], ['what is on the program', 'qué hay en el programa', 'o que há no programa', 'ce qui sera joué', 'was auf dem Programm steht']],
  piece2: [['Then this', 'Después esto', 'Depois isto', 'Puis ceci', 'Danach dieses'], null], piece3: [['And one more', 'Y uno más', 'E mais um', 'Encore un', 'Und noch eines'], null], piece4: [['Last on the program', 'Lo último del programa', 'O último do programa', 'Le dernier morceau', 'Das letzte Stück'], null],
  // the plan of a day: what happens when
  slotTime: [['Time', 'Hora', 'Hora', 'Heure', 'Uhrzeit'], null],
  slot1: [['How the day begins', 'Cómo empieza el día', 'Como o dia começa', 'Le début de la journée', 'Wie der Tag beginnt'], ['what happens when', 'qué pasa y a qué hora', 'o que acontece e a que horas', 'ce qui se passe et à quelle heure', 'was wann geschieht']],
  slot2: [['What comes next', 'Lo que sigue', 'O que vem a seguir', 'La suite', 'Was danach kommt'], null], slot3: [['What happens after that', 'Lo que pasa después', 'O que acontece depois', 'Ce qui vient après', 'Was darauf folgt'], null], slot4: [['How the day ends', 'Cómo termina el día', 'Como o dia termina', 'La fin de la journée', 'Wie der Tag endet'], null],
  // the plan of a week
  weekday1: [['Monday', 'Lunes', 'Segunda-feira', 'Lundi', 'Montag'], null], weekday2: [['Wednesday', 'Miércoles', 'Quarta-feira', 'Mercredi', 'Mittwoch'], null], weekday3: [['Friday', 'Viernes', 'Sexta-feira', 'Vendredi', 'Freitag'], null],
  group1: [['Class or group', 'Clase o grupo', 'Turma ou grupo', 'Cours ou groupe', 'Kurs oder Gruppe'], ['the days, times and groups', 'los días, las horas y los grupos', 'os dias, os horários e os grupos', 'les jours, les heures et les groupes', 'die Tage, Zeiten und Gruppen']], group2: [['Another group', 'Otro grupo', 'Outro grupo', 'Un autre groupe', 'Noch eine Gruppe'], null],
  // a voucher
  worth: [['What it is worth', 'Cuánto vale o para qué', 'Quanto vale ou para quê', 'Sa valeur ou ce qu’il offre', 'Wert oder Leistung'], ['what it is worth or for', 'cuánto vale o para qué es', 'quanto vale ou para que é', 'sa valeur ou ce qu’il offre', 'was er wert ist oder wofür er gilt']],
  until: [['Valid until', 'Válido hasta', 'Válido até', 'Valable jusqu’au', 'Gültig bis'], ['until when it is valid', 'hasta cuándo vale', 'até quando vale', 'jusqu’à quand il est valable', 'bis wann er gilt']],
  // a business card
  trade: [['What you do', 'Lo que haces', 'O que você faz', 'Votre métier', 'Dein Beruf'], ['what you do', 'lo que haces', 'o que você faz', 'votre métier', 'deinen Beruf']],
  phone: [['Your phone number', 'Tu teléfono', 'Seu telefone', 'Votre téléphone', 'Deine Telefonnummer'], ['your phone number', 'tu teléfono', 'seu telefone', 'votre téléphone', 'deine Telefonnummer']],
  email: [['Your email', 'Tu correo', 'Seu e-mail', 'Votre e-mail', 'Deine E-Mail'], ['your email', 'tu correo', 'seu e-mail', 'votre e-mail', 'deine E-Mail']],
  // a resume
  town: [['Your town', 'Tu ciudad', 'Sua cidade', 'Votre ville', 'Dein Wohnort'], ['your town', 'tu ciudad', 'sua cidade', 'votre ville', 'deinen Wohnort']],
  job: [['Job title', 'Puesto', 'Cargo', 'Poste', 'Position'], ['your jobs', 'tus puestos', 'seus cargos', 'vos postes', 'deine Stellen']],
  employer: [['Employer, town', 'Empresa, ciudad', 'Empresa, cidade', 'Employeur, ville', 'Arbeitgeber, Ort'], ['where you worked', 'dónde trabajaste', 'onde você trabalhou', 'vos employeurs', 'deine Arbeitgeber']],
  years: [['From, to', 'Desde, hasta', 'De, até', 'De, à', 'Von, bis'], ['the years', 'los años', 'os anos', 'les années', 'die Jahre']],
  duty: [['What you did there, and what came of it', 'Lo que hacías allí y qué lograste', 'O que você fazia ali e o que conseguiu', 'Ce que vous y faisiez, et le résultat', 'Was du dort getan hast und was daraus wurde'], ['what you did there', 'lo que hacías allí', 'o que você fazia ali', 'ce que vous y faisiez', 'was du dort getan hast']],
  degree: [['Degree or training', 'Título o formación', 'Curso ou formação', 'Diplôme ou formation', 'Abschluss oder Ausbildung'], ['your schooling', 'tus estudios', 'seus estudos', 'vos études', 'deine Ausbildung']],
  school: [['School, town', 'Escuela, ciudad', 'Escola, cidade', 'École, ville', 'Schule, Ort'], null],
  skill: [['A skill', 'Una habilidad', 'Uma habilidade', 'Une compétence', 'Eine Stärke'], ['your skills', 'tus habilidades', 'suas habilidades', 'vos compétences', 'deine Stärken']],
  you: [['Two or three sentences about you go here: what you do, for how long, and what you are good at. Tell me, and I will set your own words.', 'Aquí van dos o tres frases sobre ti: qué haces, desde cuándo y qué se te da bien. Cuéntame y pongo tus propias palabras.', 'Aqui entram duas ou três frases sobre você: o que faz, há quanto tempo e no que é bom. Conte-me e eu ponho as suas palavras.', 'Ici, deux ou trois phrases sur vous : ce que vous faites, depuis quand, et vos points forts. Dites-le-moi et je pose vos propres mots.', 'Hier stehen zwei oder drei Sätze über dich: was du machst, seit wann und was du gut kannst. Erzähl es mir, und ich setze deine eigenen Worte.'], ['a few words about you', 'unas palabras sobre ti', 'umas palavras sobre você', 'quelques mots sur vous', 'ein paar Worte über dich']],
  host: [null, ['whose page it is', 'de quién es', 'de quem é', 'de qui cela vient', 'von wem es kommt']],
}
// What stands in on a page named in Italian and nothing more (server/design/ready/bare.mjs): the parts of those pages, and no others.
const ITALIAN = {
  day: ['Giorno e data', 'il giorno'], time: ['Ora di inizio', 'l’ora'], place: ['Nome del luogo', 'il luogo'], when: ['Giorno, data e ora', 'il giorno e l’ora'], issue: ['Mese e anno', 'il mese del numero'],
  reach: ['La tua via, città e telefono', 'il tuo indirizzo e telefono'], reach2: ['Il tuo sito o la tua email', 'il tuo sito'], event: ['Il nome del tuo evento', 'di cosa si tratta'], news: ['La tua notizia in poche parole', 'di cosa parla'],
  who: ['Nome', 'il nome'], rsvp: ['Rispondi a: il tuo nome, il tuo telefono', 'come confermare'], item: ['Nome del piatto', 'i piatti'], price: ['Prezzo', 'i prezzi'], cost: ['0.00', 'i prezzi'],
  from: ['Il tuo nome', 'il tuo nome'], reason: ['Il motivo, in una frase', 'il motivo'], trade: ['Il tuo mestiere', 'il tuo mestiere'], phone: ['Il tuo telefono', 'il tuo telefono'], email: ['La tua email', 'la tua email'],
}
const ITALIAN_HOST = { shop: 'Il nome del tuo locale', any: 'Il tuo nome o gruppo' }
/** A stand-in: { text, sample: true, asks } — asks: what the reply calls it (null when another stand-in beside it says it). */
export function sample(name, lang, { group = null, asks = undefined } = {}) {
  if (lang === 'it' && (name === 'host' || ITALIAN[name])) {
    const [text, says] = ITALIAN[name] ?? [ITALIAN_HOST[group] ?? ITALIAN_HOST.any, (ITALIAN_HOST[group] ?? ITALIAN_HOST.any).replace(/^I/, 'i')]
    return { text, sample: true, asks: asks !== undefined ? asks : says }
  }
  const [text, says] = S[name]
  if (name === 'host') { const row = GROUPS.find(([id]) => id === group)?.[2] ?? ANYBODY, own = pick(row, lang); return { text: own, sample: true, asks: (own[0].toLowerCase() + own.slice(1)).replace(/^name (?=eure)/, 'den Namen ').replace(/^dein Name/, 'deinen Namen') } }
  return { text: pick(text, lang), sample: true, asks: asks !== undefined ? asks : says && pick(says, lang) }
}
/**
 * What stands on a finished page nobody has said anything for yet (the gallery: server/design/ready/gallery.mjs): every part says what
 * goes there, so not one of them could be taken for a fact. In English, as the gallery itself is.
 */
export const EXAMPLES = Object.freeze({
  newsletter: 'Your Newsletter', kicker: 'The big story', story: 'Your big story goes here, in one good line', stories: ['A second story', 'Something people ask about', 'Somebody to thank'], body: 'Two or three sentences go here: who, when and what happened.',
  event: 'The name of your event', sale: 'What is on sale', goods: ['First thing on sale', 'Second thing on sale', 'Third thing on sale'], buy: 'How to buy it',
  missing: 'Who is missing', marks: ['What they look like', 'What they answer to', 'Whether they are shy'], lastDay: 'Day last seen', lastPlace: 'Where last seen', known: 'One line on how to know them', seen: 'What to do if you see them',
  offer: 'What you offer', line: 'One line on why nobody should miss it', what: ['Something to see', 'Something to do', 'Something to eat'], act: 'How to join in',
  invited: 'You are invited to', occasion: 'What you are celebrating', post: 'Your news in a few words', more: 'One more line, if it needs one',
  shop: 'The name of your place', about: 'One line about your place', groups: ['First group', 'Second group'], dishes: ['First dish', 'Second dish', 'Third dish', 'Fourth dish'], services: ['First service', 'Second service', 'Third service', 'Fourth service'], dish: 'What is in it',
  evening: 'The name of your evening', halves: ['First half', 'Second half'], daylong: 'The name of your day', week: 'The name of your week', parts: ['Morning', 'Afternoon'],
  award: 'Certificate of Achievement', presentation: 'The title of your presentation', topic: 'One line on what it is about',
})
const LIST = { en: [' and ', 'more'], es: [' y ', 'más'], pt: [' e ', 'mais'], fr: [' et ', 'de plus'], de: [' und ', 'weitere'], it: [' e ', 'altri'] }
/** "the day, the time and your church's name": up to eight, then "and 3 more". */
export function named(list, lang = 'en', most = 8) {
  const all = [...new Set(list.filter(Boolean))], [and, more] = LIST[lang] ?? LIST.en, first = all.slice(0, all.length === most + 1 ? all.length : most), rest = all.length - first.length
  if (rest) return `${first.join(', ')}${and}${rest} ${more}`
  return first.length > 1 ? `${first.slice(0, -1).join(', ')}${and}${first.at(-1)}` : first[0] ?? ''
}

// ---- what is still a sample ------------------------------------------------------------------------------------------------

/** What stands where a main story is told in a few sentences. */
export const ABOUT = { en: 'Two or three sentences about it go here: who it is for, what happens, and why nobody should miss it. Tell me, and I will write them.', es: 'Aquí van dos o tres frases: para quién es, qué pasa y por qué nadie debería perdérselo. Cuéntame y las escribo.', pt: 'Aqui entram duas ou três frases: para quem é, o que acontece e por que ninguém deve perder. Conte-me e eu escrevo.', fr: 'Ici, deux ou trois phrases : pour qui, ce qui se passe, et pourquoi venir. Dites-le-moi et je les écris.', de: 'Hier stehen zwei oder drei Sätze: für wen es ist, was passiert und warum es sich lohnt. Erzähl es mir, und ich schreibe sie.' }
const plainly = (text) => String(text ?? '').replace(/\s+/g, ' ').trim().toLowerCase()
let all = null
const isSample = (text) => { all ??= new Set([...Object.values(S).flatMap(([texts]) => texts ?? []), ...GROUPS.flatMap(([, , names]) => names), ...ANYBODY, ...Object.values(ITALIAN).map(([text]) => text), ...Object.values(ITALIAN_HOST), ...Object.values(ABOUT), ...Object.values(EXAMPLES).flat()].map(plainly)); return all.has(plainly(text)) || all.has(plainly(text).replace(/^\[(.+)\]$/, '$1')) }
/** The same stand-in in brackets, for what is printed and handed out. */
export const inBrackets = (one) => ({ ...one, text: `[${one.text}]` })
/**
 * The notes of a page (their options) that still say what goes there. Only a note a design made for that has the slot, or the name
 * of the agent's own words, so a text somebody put there themselves is never one, and neither is what was typed over one, a price of 0.00 included (price.mjs).
 */
export const standInsOn = (notes) => notes.filter((o) => (o?.slot === 'words' && (isSample(o.text) || notPriced(o.text))) || blankIn(o))
// On a page the agent drew itself its words are named so (exec/design-draft.mjs), and what nobody told it is marked: "[date]", "[Preis]"
// (prompts/exec.mjs).
const blankIn = (o) => o?.partName === 'Words' && !o.slot && /\[(?!sic\])\p{L}[^\[\]\n]{1,58}\]/u.test(String(o?.text ?? ''))
/** What of these texts is worth naming: a lone figure says nothing beside words. */
export const worthNaming = (texts) => { const words = texts.filter((text) => text !== '00' && text !== NO_PRICE); return words.length ? words : texts.slice(0, 1) }
/** A page's notes (their options) → what the check says of samples nobody has replaced (an issue as checkPage gives one), or null. What was typed over a sample is theirs. */
export function samplesLeft(notes) {
  const left = standInsOn(notes)
  if (!left.length) return null
  const names = worthNaming([...new Set(left.map(({ text }) => String(text).replace(/\s+/g, ' ').trim()))]), said = names.slice(0, 3).map((text) => `“${text.length > 34 ? `${text.slice(0, 33).trim()}…` : text}”`)
  const more = names.length - said.length, many = names.length !== 1
  return { code: 'empty_slot', level: 'stop', noteIds: left.map(({ id }) => id), message: `${said.join(', ')}${more > 0 ? ` and ${more} more` : ''} ${many ? 'are samples' : 'is a sample'}. Say what goes there, or take ${many ? 'them' : 'it'} off.` }
}
