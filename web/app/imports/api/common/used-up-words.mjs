// What somebody reads when today's free amount is used up (or they are a guest where only members ask), in the language they asked in. The
// server says it in English, one sentence after another (server/metering/allowance.mjs, agent-allowance.mjs, policy.mjs); this one table has
// each of those sentences in the languages the talk's closing line is said in (chat-words.mjs). No agent is asked: their limit is used up.
// A message with one sentence the table doesn't know stays English as a whole, never half of it. scripts/refusal-words.test.mjs asks the
// meter for all of them, so a sentence changed there and not here is red.
import languageOf from './tongue.mjs'
import replyLanguage from './reply-language.mjs'

const requests = {
  de: (n) => `${n} ${n === '1' ? 'kostenlose Anfrage' : 'kostenlose Anfragen'} an den Agenten`,
  es: (n) => `${n} ${n === '1' ? 'petición gratuita' : 'peticiones gratuitas'} al agente`,
  fr: (n) => `${n} ${n === '1' ? 'demande gratuite' : 'demandes gratuites'} à l’agent`,
  pt: (n) => `${n} ${n === '1' ? 'pedido gratuito' : 'pedidos gratuitos'} ao agente`,
}
// what pays past the free amount: "Slatebox Pro, $5 a month, or a balance, or your own key"
const PAY = /^(?:Slatebox Pro, (\S+) a month, or )?a balance(, or your own key)?$/
const pay = {
  de: ([, price, own]) => [price && `Slatebox Pro für ${price} im Monat`, 'einem Guthaben', own && 'deinem eigenen Schlüssel'],
  es: ([, price, own]) => [price && `Slatebox Pro por ${price} al mes`, 'un saldo', own && 'tu propia clave'],
  fr: ([, price, own]) => [price && `Slatebox Pro à ${price} par mois`, 'un solde', own && 'votre propre clé'],
  pt: ([, price, own]) => [price && `o Slatebox Pro por ${price} por mês`, 'um saldo', own && 'sua própria chave'],
}
const OR = { de: ' oder ', es: ' o ', fr: ' ou ', pt: ' ou ' }
const paysWith = (language, words) => { const found = PAY.exec(words); return found && pay[language](found).filter(Boolean).join(OR[language]) }

// [the sentence as the server says it ({n}: a number, {pay}: what pays), de, es, fr, pt]
const SENTENCES = [
  // a guest's talk and build on the start page
  ["You've used today's free talk with Slatebox as a guest.", 'Dein kostenloses Gespräch mit Slatebox als Gast ist für heute aufgebraucht.', 'Ya usaste la conversación gratuita de hoy con Slatebox como invitado.', 'Vous avez utilisé votre conversation gratuite du jour avec Slatebox en tant qu’invité.', 'Você já usou a conversa gratuita de hoje com o Slatebox como convidado.'],
  ["You've used today's free build as a guest.", 'Was du heute als Gast kostenlos bauen lassen kannst, ist aufgebraucht.', 'Ya usaste la creación gratuita de hoy como invitado.', 'Vous avez utilisé votre création gratuite du jour en tant qu’invité.', 'Você já usou a criação gratuita de hoje como convidado.'],
  ['Free talks with Slatebox from this network are used up for today.', 'Die kostenlosen Gespräche mit Slatebox aus diesem Netzwerk sind für heute aufgebraucht.', 'Las conversaciones gratuitas con Slatebox desde esta red se agotaron por hoy.', 'Les conversations gratuites avec Slatebox depuis ce réseau sont épuisées pour aujourd’hui.', 'As conversas gratuitas com o Slatebox a partir desta rede acabaram por hoje.'],
  ['Free builds from this network are used up for today.', 'Was aus diesem Netzwerk heute kostenlos gebaut werden kann, ist aufgebraucht.', 'Las creaciones gratuitas desde esta red se agotaron por hoy.', 'Les créations gratuites depuis ce réseau sont épuisées pour aujourd’hui.', 'As criações gratuitas a partir desta rede acabaram por hoje.'],
  ['Free talks with Slatebox for guests are used up for today.', 'Die kostenlosen Gespräche mit Slatebox für Gäste sind für heute aufgebraucht.', 'Las conversaciones gratuitas con Slatebox para invitados se agotaron por hoy.', 'Les conversations gratuites avec Slatebox pour les invités sont épuisées pour aujourd’hui.', 'As conversas gratuitas com o Slatebox para convidados acabaram por hoje.'],
  ['Free builds for guests are used up for today.', 'Was Gäste heute kostenlos bauen lassen können, ist aufgebraucht.', 'Las creaciones gratuitas para invitados se agotaron por hoy.', 'Les créations gratuites pour les invités sont épuisées pour aujourd’hui.', 'As criações gratuitas para convidados acabaram por hoje.'],
  ['Save your work with a free account to keep going.', 'Speichere deine Arbeit mit einem kostenlosen Konto, um weiterzumachen.', 'Guarda tu trabajo con una cuenta gratuita para continuar.', 'Enregistrez votre travail avec un compte gratuit pour continuer.', 'Salve seu trabalho com uma conta gratuita para continuar.'],
  ['Everything you made comes with you.', 'Alles, was du gemacht hast, kommt mit.', 'Todo lo que hiciste se va contigo.', 'Tout ce que vous avez fait vous suit.', 'Tudo o que você fez vai com você.'],
  ['Save your account to talk it through with Slatebox and build from it here.', 'Speichere dein Konto, um es hier mit Slatebox zu besprechen und daraus etwas zu bauen.', 'Guarda tu cuenta para hablarlo con Slatebox y crear a partir de ello aquí.', 'Enregistrez votre compte pour en parler avec Slatebox et créer ici à partir de cet échange.', 'Salve sua conta para conversar sobre isso com o Slatebox e criar a partir daí.'],
  ['Save your account to talk it through with Slatebox on this server.', 'Speichere dein Konto, um es auf diesem Server mit Slatebox zu besprechen.', 'Guarda tu cuenta para hablarlo con Slatebox en este servidor.', 'Enregistrez votre compte pour en parler avec Slatebox sur ce serveur.', 'Salve sua conta para conversar sobre isso com o Slatebox neste servidor.'],
  ['Save your work to ask the agent.', 'Speichere deine Arbeit, um den Agenten zu fragen.', 'Guarda tu trabajo para preguntar al agente.', 'Enregistrez votre travail pour demander à l’agent.', 'Salve seu trabalho para pedir ao agente.'],
  // (the button under it)
  ['Save your work', 'Arbeit speichern', 'Guardar mi trabajo', 'Enregistrer mon travail', 'Salvar meu trabalho'],
  ['Your slate comes with you.', 'Dein Slate kommt mit.', 'Tu slate se va contigo.', 'Votre slate vous suit.', 'Seu slate vai com você.'],
  // the start talk's own (start-interview.mjs START_TALK_WORDS)
  ["You've used today's free agent turns.", 'Deine kostenlosen Anfragen an den Agenten sind für heute aufgebraucht.', 'Ya usaste tus peticiones gratuitas al agente de hoy.', 'Vous avez utilisé vos demandes gratuites à l’agent pour aujourd’hui.', 'Você já usou seus pedidos gratuitos ao agente de hoje.'],
  ['Your words are saved here.', 'Deine Worte sind hier gespeichert.', 'Tus palabras quedan guardadas aquí.', 'Vos mots sont enregistrés ici.', 'Suas palavras ficam salvas aqui.'],
  ['Your board is here, with its columns and no cards yet.', 'Dein Board ist da, mit seinen Spalten und noch ohne Karten.', 'Tu tablero ya está aquí, con sus columnas y todavía sin tarjetas.', 'Votre tableau est là, avec ses colonnes et encore sans cartes.', 'Seu quadro já está aqui, com suas colunas e ainda sem cartões.'],
  ['Slatebox then goes on with what you asked.', 'Danach macht Slatebox mit dem weiter, worum du gebeten hast.', 'Después, Slatebox sigue con lo que pediste.', 'Slatebox continue ensuite avec votre demande.', 'Depois, o Slatebox continua com o que você pediu.'],
  ['This build was tried five times today and could not be finished.', 'Das wurde heute fünfmal versucht und ist nicht fertig geworden.', 'Hoy se intentó crear esto cinco veces y no se pudo terminar.', 'Cette création a été tentée cinq fois aujourd’hui et n’a pas pu être terminée.', 'Esta criação foi tentada cinco vezes hoje e não pôde ser concluída.'],
  ['Make an account to talk it through with the agent.', 'Lege ein Konto an, um es mit dem Agenten zu besprechen.', 'Crea una cuenta para hablarlo con el agente.', 'Créez un compte pour en parler avec l’agent.', 'Crie uma conta para conversar sobre isso com o agente.'],
  // a member's talks
  ["You've used today's free talks on the start page.", 'Deine kostenlosen Gespräche auf der Startseite sind für heute aufgebraucht.', 'Ya usaste las conversaciones gratuitas de hoy en la página de inicio.', 'Vous avez utilisé vos conversations gratuites du jour sur la page d’accueil.', 'Você já usou as conversas gratuitas de hoje na página inicial.'],
  ["You've used today's free talk with Slatebox.", 'Dein kostenloses Gespräch mit Slatebox ist für heute aufgebraucht.', 'Ya usaste la conversación gratuita de hoy con Slatebox.', 'Vous avez utilisé votre conversation gratuite du jour avec Slatebox.', 'Você já usou a conversa gratuita de hoje com o Slatebox.'],
  ['They come back tomorrow.', 'Morgen geht es kostenlos weiter.', 'Mañana vuelves a tenerlas gratis.', 'Elles reviennent demain.', 'Amanhã elas voltam.'],
  ['They come back tomorrow, or use your own key.', 'Morgen geht es kostenlos weiter, oder du nimmst deinen eigenen Schlüssel.', 'Mañana vuelves a tenerlas gratis, o usa tu propia clave.', 'Elles reviennent demain, ou utilisez votre propre clé.', 'Amanhã elas voltam, ou use sua própria chave.'],
  ['It comes back tomorrow, or keep going with Pro.', 'Morgen geht es kostenlos weiter, oder du machst jetzt mit Pro weiter.', 'Mañana vuelves a tenerla gratis, o continúa con Pro.', 'Elle revient demain, ou continuez avec Pro.', 'Amanhã ela volta, ou continue com o Pro.'],
  ['It comes back tomorrow, or keep going with Pro or your own key.', 'Morgen geht es kostenlos weiter, oder du machst jetzt mit Pro oder deinem eigenen Schlüssel weiter.', 'Mañana vuelves a tenerla gratis, o continúa con Pro o tu propia clave.', 'Elle revient demain, ou continuez avec Pro ou votre propre clé.', 'Amanhã ela volta, ou continue com o Pro ou sua própria chave.'],
  ["You've used today's free builds of your ideas.", 'Was du heute kostenlos aus deinen Ideen bauen lassen kannst, ist aufgebraucht.', 'Ya usaste las creaciones gratuitas de hoy a partir de tus ideas.', 'Vous avez utilisé vos créations gratuites du jour à partir de vos idées.', 'Você já usou as criações gratuitas de hoje a partir das suas ideias.'],
  ['They come back tomorrow, or keep going with Pro.', 'Morgen geht es kostenlos weiter, oder du machst jetzt mit Pro weiter.', 'Mañana vuelves a tenerlas gratis, o continúa con Pro.', 'Elles reviennent demain, ou continuez avec Pro.', 'Amanhã elas voltam, ou continue com o Pro.'],
  ['They come back tomorrow, or keep going with Pro or your own key.', 'Morgen geht es kostenlos weiter, oder du machst jetzt mit Pro oder deinem eigenen Schlüssel weiter.', 'Mañana vuelves a tenerlas gratis, o continúa con Pro o tu propia clave.', 'Elles reviennent demain, ou continuez avec Pro ou votre propre clé.', 'Amanhã elas voltam, ou continue com o Pro ou sua própria chave.'],
  ['Keep going with Pro, start a new slate, or try again tomorrow.', 'Mach mit Pro weiter, beginne einen neuen Slate oder versuch es morgen noch einmal.', 'Continúa con Pro, empieza un slate nuevo o inténtalo mañana.', 'Continuez avec Pro, commencez un nouveau slate ou réessayez demain.', 'Continue com o Pro, comece um novo slate ou tente de novo amanhã.'],
  ['Keep going with Pro or your own key, start a new slate, or try again tomorrow.', 'Mach mit Pro oder deinem eigenen Schlüssel weiter, beginne einen neuen Slate oder versuch es morgen noch einmal.', 'Continúa con Pro o tu propia clave, empieza un slate nuevo o inténtalo mañana.', 'Continuez avec Pro ou votre propre clé, commencez un nouveau slate ou réessayez demain.', 'Continue com o Pro ou sua própria chave, comece um novo slate ou tente de novo amanhã.'],
  // both ways on are there as buttons (pay-notice.mjs inlineRefusalText)
  ['This needs Slatebox Pro or a balance.', 'Dafür brauchst du Slatebox Pro oder ein Guthaben.', 'Para esto necesitas Slatebox Pro o un saldo.', 'Il faut pour cela Slatebox Pro ou un solde.', 'Isso precisa do Slatebox Pro ou de um saldo.'],
  ["Choose one here and it runs as soon as it's paid.", 'Wähle hier eines aus, und es läuft, sobald es bezahlt ist.', 'Elige una opción aquí y se ejecuta en cuanto esté pagada.', 'Choisissez ici, et cela démarre dès que c’est payé.', 'Escolha uma opção aqui, e isso começa assim que for paga.'],
  // the free agent requests of a day
  ["You've used today's {requests}.", 'Du hast heute schon {requests} gestellt, mehr sind für heute nicht frei.', 'Ya usaste hoy {requests}, y no quedan más por hoy.', 'Vous avez déjà utilisé {requests} aujourd’hui, il n’en reste plus pour ce jour.', 'Você já usou hoje {requests}, e não restam mais por hoje.'],
  ['Save your work to get {n} more today, or come back tomorrow.', 'Speichere deine Arbeit, dann bekommst du heute noch {n} dazu, oder komm morgen wieder.', 'Guarda tu trabajo para tener {n} más hoy, o vuelve mañana.', 'Enregistrez votre travail pour en avoir {n} de plus aujourd’hui, ou revenez demain.', 'Salve seu trabalho para ter mais {n} hoje, ou volte amanhã.'],
  ['Save your work to keep your slate.', 'Speichere deine Arbeit, um deinen Slate zu behalten.', 'Guarda tu trabajo para conservar tu slate.', 'Enregistrez votre travail pour garder votre slate.', 'Salve seu trabalho para manter seu slate.'],
  ['Confirm your email to get {n} more today.', 'Bestätige deine E-Mail-Adresse, dann bekommst du heute noch {n} dazu.', 'Confirma tu correo para tener {n} más hoy.', 'Confirmez votre e-mail pour en avoir {n} de plus aujourd’hui.', 'Confirme seu e-mail para ter mais {n} hoje.'],
  ['Past those, keep going with {pay}.', 'Danach geht es weiter mit {pay}.', 'Después, continúa con {pay}.', 'Ensuite, continuez avec {pay}.', 'Depois, continue com {pay}.'],
  ['They come back tomorrow, or keep going now with {pay}.', 'Morgen geht es kostenlos weiter, oder jetzt gleich mit {pay}.', 'Mañana vuelves a tenerlas gratis, o continúa ahora con {pay}.', 'Elles reviennent demain, ou continuez maintenant avec {pay}.', 'Amanhã eles voltam, ou continue agora com {pay}.'],
  ['An infographic in Ask Slatebox takes two free agent requests: one for the ask and one for the infographic.', 'Eine Infografik in Ask Slatebox braucht zwei kostenlose Anfragen an den Agenten: eine für die Frage und eine für die Infografik.', 'Una infografía en Ask Slatebox usa dos peticiones gratuitas al agente: una para la pregunta y otra para la infografía.', 'Une infographie dans Ask Slatebox compte pour deux demandes gratuites à l’agent : une pour la question et une pour l’infographie.', 'Um infográfico no Ask Slatebox usa dois pedidos gratuitos ao agente: um para a pergunta e outro para o infográfico.'],
  ['You had one left.', 'Du hattest noch eine.', 'Te quedaba una.', 'Il vous en restait une.', 'Você ainda tinha um.'],
  ['This network has one left today.', 'Dieses Netzwerk hat heute noch eine.', 'A esta red le queda una hoy.', 'Il en reste une à ce réseau aujourd’hui.', 'Esta rede ainda tem um hoje.'],
  ['It was not used, and it still works for a drawing.', 'Sie wurde nicht verbraucht und reicht noch für eine Zeichnung.', 'No se usó y todavía sirve para un dibujo.', 'Elle n’a pas été utilisée et suffit encore pour un dessin.', 'Ele não foi usado e ainda serve para um desenho.'],
  ['More come back tomorrow.', 'Morgen gibt es wieder mehr.', 'Mañana habrá más.', 'Il y en aura d’autres demain.', 'Amanhã haverá mais.'],
  ['Free agent requests from this network are used up for today.', 'Die kostenlosen Anfragen an den Agenten aus diesem Netzwerk sind für heute aufgebraucht.', 'Las peticiones gratuitas al agente desde esta red se agotaron por hoy.', 'Les demandes gratuites à l’agent depuis ce réseau sont épuisées pour aujourd’hui.', 'Os pedidos gratuitos ao agente a partir desta rede acabaram por hoje.'],
  ['Save your work and confirm your email to keep using the agent.', 'Speichere deine Arbeit und bestätige deine E-Mail-Adresse, um den Agenten weiter zu nutzen.', 'Guarda tu trabajo y confirma tu correo para seguir usando el agente.', 'Enregistrez votre travail et confirmez votre e-mail pour continuer à utiliser l’agent.', 'Salve seu trabalho e confirme seu e-mail para continuar usando o agente.'],
  ['To make it today, save your work and confirm your email.', 'Damit es heute noch klappt, speichere deine Arbeit und bestätige deine E-Mail-Adresse.', 'Para hacerlo hoy, guarda tu trabajo y confirma tu correo.', 'Pour le faire aujourd’hui, enregistrez votre travail et confirmez votre e-mail.', 'Para fazer isso hoje, salve seu trabalho e confirme seu e-mail.'],
  ['Free agent requests are paused for the rest of today (UTC).', 'Kostenlose Anfragen an den Agenten machen für den Rest des Tages Pause (UTC).', 'Las peticiones gratuitas al agente están en pausa por lo que queda de hoy (UTC).', 'Les demandes gratuites à l’agent sont en pause pour le reste de la journée (UTC).', 'Os pedidos gratuitos ao agente estão em pausa pelo resto do dia (UTC).'],
  ['Free agent requests for new accounts are paused for the rest of today (UTC).', 'Kostenlose Anfragen an den Agenten machen für neue Konten für den Rest des Tages Pause (UTC).', 'Las peticiones gratuitas al agente para cuentas nuevas están en pausa por lo que queda de hoy (UTC).', 'Les demandes gratuites à l’agent pour les nouveaux comptes sont en pause pour le reste de la journée (UTC).', 'Os pedidos gratuitos ao agente para contas novas estão em pausa pelo resto do dia (UTC).'],
  ['Members who confirmed their email still have theirs.', 'Mitglieder mit bestätigter E-Mail-Adresse haben ihre noch.', 'Los miembros que confirmaron su correo todavía tienen las suyas.', 'Les membres qui ont confirmé leur e-mail ont encore les leurs.', 'Membros que confirmaram o e-mail ainda têm os seus.'],
  ["Confirm your email to use a member's.", 'Bestätige deine E-Mail-Adresse, um die eines Mitglieds zu nutzen.', 'Confirma tu correo para usar las de un miembro.', 'Confirmez votre e-mail pour utiliser celles d’un membre.', 'Confirme seu e-mail para usar os de um membro.'],
  ["Free agent requests are paused for now while Slatebox's shared budget recovers.", 'Kostenlose Anfragen an den Agenten machen gerade Pause, bis sich das gemeinsame Budget von Slatebox erholt hat.', 'Las peticiones gratuitas al agente están en pausa mientras se recupera el presupuesto común de Slatebox.', 'Les demandes gratuites à l’agent sont en pause le temps que le budget commun de Slatebox se rétablisse.', 'Os pedidos gratuitos ao agente estão em pausa enquanto o orçamento comum do Slatebox se recupera.'],
  ['Free agent requests are not available on this account.', 'Kostenlose Anfragen an den Agenten gibt es mit diesem Konto nicht.', 'Las peticiones gratuitas al agente no están disponibles en esta cuenta.', 'Les demandes gratuites à l’agent ne sont pas disponibles sur ce compte.', 'Os pedidos gratuitos ao agente não estão disponíveis nesta conta.'],
  ["Free agent requests aren't available on this connection just now.", 'Kostenlose Anfragen an den Agenten gibt es über diese Verbindung gerade nicht.', 'Las peticiones gratuitas al agente no están disponibles en esta conexión ahora mismo.', 'Les demandes gratuites à l’agent ne sont pas disponibles sur cette connexion pour le moment.', 'Os pedidos gratuitos ao agente não estão disponíveis nesta conexão no momento.'],
  ['Your last agent request is still running.', 'Deine letzte Anfrage an den Agenten läuft noch.', 'Tu última petición al agente sigue en marcha.', 'Votre dernière demande à l’agent est encore en cours.', 'Seu último pedido ao agente ainda está em andamento.'],
  ['Try again in a moment.', 'Versuch es gleich noch einmal.', 'Inténtalo de nuevo en un momento.', 'Réessayez dans un instant.', 'Tente de novo daqui a pouco.'],
  ['Many free agent requests are running just now.', 'Gerade laufen viele kostenlose Anfragen an den Agenten.', 'Ahora mismo hay muchas peticiones gratuitas al agente en marcha.', 'Beaucoup de demandes gratuites à l’agent sont en cours en ce moment.', 'Há muitos pedidos gratuitos ao agente em andamento agora.'],
  ['Try again in a minute.', 'Versuch es in einer Minute noch einmal.', 'Inténtalo de nuevo en un minuto.', 'Réessayez dans une minute.', 'Tente de novo em um minuto.'],
  ['This takes more than the free agent use of one day.', 'Das braucht mehr, als an einem Tag kostenlos ist.', 'Esto necesita más de lo que es gratis en un día.', 'Cela demande plus que ce qui est gratuit en une journée.', 'Isso precisa de mais do que é gratuito em um dia.'],
  ["This needs more than is left of today's free agent use.", 'Das braucht mehr, als heute noch kostenlos übrig ist.', 'Esto necesita más de lo que queda gratis hoy.', 'Cela demande plus que ce qui reste gratuit aujourd’hui.', 'Isso precisa de mais do que resta gratuito hoje.'],
  ['This needs more free agent use than is left for this network today.', 'Das braucht mehr, als für dieses Netzwerk heute noch kostenlos übrig ist.', 'Esto necesita más de lo que queda gratis hoy para esta red.', 'Cela demande plus que ce qui reste gratuit aujourd’hui pour ce réseau.', 'Isso precisa de mais do que resta gratuito hoje para esta rede.'],
  ['This needs more free agent use than is left for new accounts today (UTC).', 'Das braucht mehr, als für neue Konten heute noch kostenlos übrig ist (UTC).', 'Esto necesita más de lo que queda gratis hoy para cuentas nuevas (UTC).', 'Cela demande plus que ce qui reste gratuit aujourd’hui pour les nouveaux comptes (UTC).', 'Isso precisa de mais do que resta gratuito hoje para contas novas (UTC).'],
  ['This needs more free agent use than is left on Slatebox today (UTC).', 'Das braucht mehr, als bei Slatebox heute noch kostenlos übrig ist (UTC).', 'Esto necesita más de lo que queda gratis hoy en Slatebox (UTC).', 'Cela demande plus que ce qui reste gratuit aujourd’hui sur Slatebox (UTC).', 'Isso precisa de mais do que resta gratuito hoje no Slatebox (UTC).'],
  ['Smaller requests still work, and all of it comes back tomorrow.', 'Kleinere Anfragen gehen noch, und morgen ist alles wieder da.', 'Las peticiones más pequeñas todavía funcionan, y mañana vuelve todo.', 'Les demandes plus petites passent encore, et tout revient demain.', 'Pedidos menores ainda funcionam, e amanhã tudo volta.'],
  ["Today's free agent use has reached its daily limit.", 'Was heute kostenlos ist, ist aufgebraucht.', 'Se alcanzó el límite gratuito de hoy.', 'La limite gratuite du jour est atteinte.', 'O limite gratuito de hoje foi atingido.'],
  ['It comes back tomorrow.', 'Morgen geht es kostenlos weiter.', 'Mañana vuelve a estar disponible.', 'Tout revient demain.', 'Amanhã volta.'],
]
export const TRANSLATED = Object.freeze(['de', 'es', 'fr', 'pt'])

const plain = (text) => String(text ?? '').replace(/’/g, "'")
const HOLES = { n: '(\\d+)', requests: '(\\d+) free agent requests?', pay: '(.+?)' }
const TABLE = SENTENCES.map(([english, ...said]) => {
  const holes = [...english.matchAll(/\{(\w+)\}/g)].map(([, name]) => name)
  const pattern = english.split(/\{\w+\}/).map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).reduce((all, part, i) => all + HOLES[holes[i - 1]] + part)
  return { is: new RegExp(`^${pattern}$`), hole: holes[0] ?? null, said: Object.fromEntries(TRANSLATED.map((language, i) => [language, said[i]])) }
})
const FILLS = { n: (language, value) => value, requests: (language, value) => requests[language](value), pay: paysWith }

function sentenceIn(sentence, language) {
  for (const { is, hole, said } of TABLE) {
    const found = is.exec(sentence)
    if (!found) continue
    if (!hole) return said[language]
    const filled = FILLS[hole](language, found[1])
    return filled ? said[language].replace(`{${hole}}`, () => filled) : null
  }
  return null
}

/** The message in this language, or null when a sentence of it is not in the table. */
export function translated(message, language) {
  if (!TRANSLATED.includes(language)) return null
  const said = plain(message).trim().split(/(?<=[.!?])\s+/).map((sentence) => sentenceIn(sentence, language))
  return said.length && said.every(Boolean) ? said.join(' ') : null
}

// Words a short request is made of that the closing line's list has no use for ("Plane den Umzug unseres Teams von Jira zu Linear").
const ASKING = {
  de: /(?<!\p{L})(?:den|dem|von|vom|zu|unser(?:e[mnrs]?)?|plane|zeichne|auf|wir|nicht)(?!\p{L})/giu,
  es: /(?<!\p{L})(?:nuestr[oa]s?|planifica|dibuja|explica|nosotros)(?!\p{L})/giu,
  fr: /(?<!\p{L})(?:notre|nos|dessine|planifie|explique|nous)(?!\p{L})/giu,
  pt: /(?<!\p{L})(?:noss[oa]s?|planeje|desenhe|explique|nós)(?!\p{L})/giu,
}
/** The language a request is written in: one of the five, English where that is not clear. */
export function requestLanguage(request) {
  // (an address says nothing about it: "example.com/de/plan")
  const said = String(request ?? '').slice(0, 2000).replace(/(?:https?:\/\/|www\.)\S+|(?<!\S)[\w-]+(?:\.[\w-]+)+(?:\/\S*)?/giu, ' '), sure = replyLanguage(said)
  if (sure !== 'en' || languageOf(said) === 'en') return sure
  const [first, next] = Object.entries(ASKING).map(([language, re]) => [language, said.match(re)?.length ?? 0]).sort((a, b) => b[1] - a[1])
  return first[1] > next[1] ? first[0] : 'en'
}

/** A refusal as the person who asked reads it: in their request's language where the table has it, otherwise as it came. */
export const refusalFor = (message, request) => translated(message, requestLanguage(request)) ?? message
