// The closing line follows the reply, even when the person requested a different language.
// Look for the small words and past-tense verbs people use after a change. Keep this
// separate from recognizing a poll request. "Do" and "Mon" also turn up in English lists.
const WORDS = {
  en: 'the an and for with my our make create add of to on is are how poll class they their please have your you here this we added drew changed ready',
  de: 'der die das und ein eine einen einer einem für mit mein meine meinen meiner meinem bitte ist wie mach erstelle umfrage abstimmung klasse hinzu ich habe dein deine deinen deiner deinem du hier fertig gezeichnet erstellt geändert hinzugefügt',
  es: 'el los las un una para con mi mis por haz crea que cómo encuesta votación clase hoja añade aquí tienes tu tus listo lista hecho creado dibujado agregué añadí cambié mapa cartel invitación ahora puesto fecha debajo dentro arriba abajo esto dibujo puede él usted ya aún fuente números dónde',
  fr: 'le les un une des pour avec ma mes et crée créez fais ajoute est sondage classe bouton sur voici voilà votre vos vous nous fait ajouté changé dessiné préparé affiche prête',
  pt: 'os um uma para com minha meu meus minhas faça crie que enquete votação turma adicione da não seu sua seus suas você aqui criei fiz adicionei mudei convite cartaz cores equipe pronto pronta coloquei organizei desenho quadro já em abaixo acima',
}
const byWord = new Map()
Object.entries(WORDS).forEach(([language, list]) => {
  list.split(' ').forEach(word => byWord.set(word, [...(byWord.get(word) ?? []), language]))
})

/** The five languages with a translated closing line. Use the default when the text gives no clear answer. */
export default function replyLanguage(text) {
  const said = String(text ?? '').slice(0, 2000).normalize('NFC').toLowerCase()
  const score = { en: 0, de: 0, es: 0, fr: 0, pt: 0 }
  said.match(/\p{L}+/gu)?.forEach(word => {
    byWord.get(word)?.forEach(language => { score[language] += 1 })
  })
  if (/[ãõ]|\bestá (?:no|na|nos|nas)\b/u.test(said)) score.pt += 1
  if (/[ñ¿¡]/u.test(said)) score.es += 1
  if (/œ|\bj['’]ai\b/u.test(said)) score.fr += 1
  if (/ß/u.test(said)) score.de += 1
  const [best, next] = Object.keys(score).sort((a, b) => score[b] - score[a])
  return score[best] > score[next] ? best : 'en'
}
