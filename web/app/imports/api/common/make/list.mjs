// What Slatebox makes, said once: "What should we make?" reads this list on the first visit (/new), on New slate, on an
// empty slate, and as Ask Slatebox's first words there. One order, one name and one line for each thing, one question
// when it is picked, and the words people use for it (read.mjs finds a kind in a sentence with them).
//
// A row: id (the eight boards keep the ids first-slate.mjs builds them by), label, line (20 characters or fewer for the
// first eight, so it stays on one line in a narrow pane), group (the filter it is under), opens (what a press does, below),
// page (design/sizes.mjs), words, also (what stands beside it when it is named), needs and ask (what is asked before it is
// made), hint (an answer, shown in the empty box), first (its place among the first), typed (found by typing only), when (a
// part of Slatebox it needs: designs or infographics).
//   opens: 'design'  a finished design to pick, or their own words drawn       'job'     a working board, at once
//          'topic'   asks one thing, then Slatebox makes it from the answer     'steps'   the same, drawn from typed steps
//          'entry'   a board from the library                                   'picture' the picture or document reader
//          'empty'   an empty slate
// Pure and small: the served page and the app both draw from it.

const row = (id, label, line, group, opens, more = {}) => Object.freeze({ id, label, line, group, opens, ...more, words: Object.freeze(more.words ?? []), also: Object.freeze(more.also ?? []), needs: Object.freeze(more.needs ?? []) })
const design = (id, label, line, page, words, more = {}) => row(id, label, line, 'designs', 'design', { page, words, when: 'designs', needs: ['who'], ...more })
const board = (id, label, line, words, more = {}) => row(id, label, line, 'boards', 'job', { words, ...more })
const typed = (id, label, page, words, ask = 'What should it say?', line = 'At its own size') => design(id, label, line, page, words, { typed: true, ask, hint: 'The words, and what it is for' })

export const DOOR = Object.freeze({
  question: 'What should we make?',
  line: 'Make one, take a course, or copy a finished one. No account needed.',
  memberLine: 'Make one, take a course, or copy a finished one.',
  hint: 'A wedding invitation, a launch plan, a presentation',
  hintShort: 'An invitation, a launch plan', // (one line on a phone, so the box keeps its height)
  make: 'Make it',
  everything: 'See everything',
  fresh: 'Make a new one',
  start: 'Make one',
  last: 'Last time',
  enter: 'Enter',
  learn: 'Learn something in 10 minutes',
  have: 'Already have something?',
  import: 'Import a diagram',
  picture: 'Use a picture or document',
})

// (three to a row on a phone, two rows: scripts/start-ready.test.mjs)
export const GROUPS = Object.freeze([['all', 'All'], ['boards', 'Boards'], ['infographics', 'Infographics'], ['presentations', 'Presentations'], ['designs', 'Designs'], ['courses', 'Courses']].map(([id, label]) => Object.freeze({ id, label })))

const EVENT = 'Who is it for, what day, and where?'
export const MAKE = Object.freeze([
  design('invitation', 'Invitation', 'To print or to send', 'invitation-5x7', ['invitation', 'invite', 'save the date', 'invitación', 'invitacion', 'einladung', 'faire-part', 'invito', 'convite', 'uitnodiging', 'getting married', 'wedding announcement', 'graduation announcement', 'birth announcement', 'engagement announcement', 'invatation', 'invitaion', 'הזמנה', 'دعوة'], { first: 5, also: ['card', 'story', 'poster'], needs: ['who', 'day'], ask: EVENT, hint: 'Wren and Otis, September 18, in the orchard' }),
  board('ship', 'Launch plan', 'Dates that add up', ['launch plan', 'launch', 'release plan', 'project plan', 'project timeline', 'timeline', 'gantt'], { first: 1, also: ['flow', 'week', 'golive'], ask: 'What are you launching, and by when?', hint: 'The new app by June 4: design 4 days, build 8 days, test 3 days' }),
  design('flyer', 'Flyer', 'To print or to post', 'letter', ['flyer', 'flier', 'leaflet', 'handout', 'hiring sign', 'volante', 'folleto', 'פלאייר', 'פלייר', 'flugblatt', 'handzettel', 'panfleto', 'volantino'], { first: 7, also: ['poster', 'post', 'story'], needs: ['who', 'day'], ask: 'What is it for, when, and where?', hint: 'Open day at Alder & Finch, October 8, four to eight' }),
  board('week', 'Weekly board', 'To do, doing, done', ['weekly board', 'team board', 'task board', 'to do list', 'to-do list', 'todo list', 'kanban', 'our week', 'my week', 'sprint board', 'sprint'], { first: 6, also: ['ship', 'lookback', 'plan'], ask: 'What is on this week?', hint: 'Write the update, fix the top issue, prepare the demo' }),
  row('presentation', 'Presentation', 'Slides from a topic', 'presentations', 'topic', { first: 3, words: ['presentation', 'talk', 'slides', 'slide deck', 'pitch deck', 'deck', 'slideshow', 'keynote', 'speech', 'präsentation', 'vortrag', 'presentación', 'presentacion', 'diapositivas', 'apresentação', 'présentation', 'exposé', 'presentazione'], also: ['infographic', 'course', 'flow'], needs: ['who'], ask: 'What is it about?', hint: 'Our Q3 plan, for the whole team' }),
  row('course', 'Course', 'Teach what you know', 'courses', 'topic', { first: 4, words: ['course', 'lesson', 'lessons', 'training', 'curriculum', 'workshop for', 'kurs', 'curso', 'corso'], also: ['presentation', 'infographic', 'flow'], needs: ['who'], ask: 'What should people learn?', hint: 'How we answer customers, for new people' }),
  design('post', 'Post', 'Sized for social', 'post', ['post', 'social post', 'instagram post', 'facebook post', 'linkedin post', 'insta post', 'ig post', 'insta', 'instagram', 'announcement', 'ad'], { first: 10, also: ['story', 'flyer', 'poster'], ask: 'What is it about?', hint: 'We are open late on Fridays from May 2' }),
  board('lookback', 'Retro', 'Went well, change, try', ['retro', 'retrospective', 'sprint retro', 'sprint retrospective', 'look back', 'lookback', 'post-mortem', 'postmortem', 'incident review', 'lessons learned', '5 whys', 'five whys'], { first: 8, also: ['week', 'feedback', 'decision'], ask: 'What are you looking back on?', hint: 'The spring release' }),
  row('flow', 'Flow', 'Steps and arrows', 'boards', 'steps', { first: 9, words: ['flow', 'flowchart', 'flow chart', 'process', 'process map', 'user journey', 'diagram', 'org chart', 'mind map', 'mindmap', 'flussdiagramm', 'organigramm', 'diagrama de flujo', 'organigrama', 'mapa mental', 'fluxograma', 'organograma', 'organigramme', 'carte mentale', 'mappa mentale'], also: ['ship', 'week', 'infographic'], ask: 'What are the steps?', hint: 'Intake → Review → Send a reply' }),
  row('infographic', 'Infographic', 'Facts, one big picture', 'infographics', 'topic', { first: 2, when: 'infographics', words: ['infographic', 'one-pager', 'one pager', 'fact sheet', 'infografik', 'infografía', 'infografia', 'infográfico', 'infographie', 'infografica'], also: ['presentation', 'poster', 'flow'], needs: ['who'], ask: 'What is it about? Paste facts or a link, or name the topic.', hint: 'How coffee is roasted' }),
  board('deals', 'Sales pipeline', 'Deals and a forecast', ['sales pipeline', 'pipeline', 'sales board', 'deals', 'crm'], { first: 11, also: ['golive', 'money', 'week'], ask: 'Which deals, and what is the target?', hint: 'Clinic chain 40k, Regional bank 25k, target 250k' }),
  board('money', 'Budget', 'A total that holds', ['budget', 'hiring plan', 'runway', 'headcount'], { also: ['ship', 'deals', 'plan'], ask: 'How much, across what?', hint: '1.2M across Product, Sales and Marketing' }),
  board('plan', 'Our plan', 'Now, next, later', ['roadmap', 'now next later', 'our plan', 'study plan', 'semester plan', 'quarter plan', 'plan'], { also: ['ship', 'week', 'flow'], ask: 'What is coming up?', hint: 'Now the new site, next the app, later the store' }),
  board('golive', 'Customer go-live', 'Your steps and theirs', ['go-live', 'go live', 'customer onboarding', 'onboarding plan', 'implementation plan'], { also: ['ship', 'deals', 'flow'], ask: 'Which customer, and by when?', hint: 'Regional bank, live by March 3' }),
  board('feedback', 'Feedback board', 'What people say most', ['feedback board', 'customer feedback', 'feedback', 'interviews', 'affinity map'], { also: ['lookback', 'decision', 'week'], ask: 'What did people say?', hint: 'Paste a few quotes' }),
  row('decision', 'Decision board', 'For and against', 'boards', 'entry', { entry: 'pros-cons', words: ['decision', 'pros and cons', 'pro con', 'pros cons', 'trade-offs'], also: ['feedback', 'lookback', 'plan'], ask: 'What are you deciding?', hint: 'Rent or buy' }),
  design('story', 'Story', 'Tall, for a phone', 'story', ['story', 'instagram story', 'reel cover'], { also: ['post', 'poster', 'flyer'], ask: 'What is it about?', hint: 'The new menu starts Monday' }),
  design('poster', 'Poster', 'To hang on a wall', 'poster-18x24', ['poster', 'wall poster', 'plakat', 'affiche', 'cartel', 'כרזה', 'פוסטר', 'ملصق', 'cartaz', 'locandina'], { also: ['flyer', 'story', 'post'], needs: ['who', 'day'], ask: 'What is it for, when, and where?', hint: 'Space night at Maple Hill School, January 22' }),
  design('card', 'Card', 'Folded, front to back', 'card-5x7', ['card', 'greeting card', 'thank-you card', 'thank you card', 'birthday card', 'holiday card', 'christmas card', 'geburtstagskarte', 'grußkarte', 'dankeskarte', 'tarjeta de cumpleaños', 'tarjeta de felicitación', 'cartão de aniversário', "carte d'anniversaire", 'carte de vœux'], { also: ['invitation', 'post', 'story'], ask: 'Who is it for, and what do you want to say?', hint: 'Thank you, Beatriz, for the sofa' }),
  design('menu', 'Menu', 'Dishes and prices', 'letter', ['menu', 'set menu', 'lunch menu', 'dinner menu', 'brunch menu', 'drinks menu', 'dessert menu', 'kids menu', 'price list', 'wine list', 'speisekarte', 'menú', 'תפריט', 'قائمة طعام', 'قائمة الطعام', 'cardápio', 'menù'], { also: ['flyer', 'poster', 'card'], ask: 'What is the place called, and what is on it?', hint: 'Ember Row: burnt bread 7, warm tomatoes 9' }),
  design('business-card', 'Business card', 'Two sides, to print', 'business-card-us', ['business card', 'visiting card', 'calling card', 'buisness card', 'bussiness card', 'visitenkarte', 'tarjeta de visita', 'tarjeta de presentación', 'cartão de visita', 'carte de visite', 'biglietto da visita'], { also: ['logo', 'post', 'flyer'], ask: 'Whose is it, and what do they do?', hint: 'Juno Park, walks dogs, 555 0142' }),
  design('logo', 'Logo mark', 'A simple mark', 'square', ['logo', 'logo mark', 'wordmark'], { also: ['business-card', 'post', 'poster'], ask: 'What is the name, and what do they do?', hint: 'Alder & Finch, furniture' }),
  design('certificate', 'Certificate', 'For a job well done', 'letter-wide', ['certificate', 'award', 'diploma', 'urkunde', 'zertifikat', 'certificado', 'certificat', 'attestato'], { also: ['card', 'poster', 'ticket'], ask: 'Who is it for, and what did they do?', hint: 'Ana Ruiz, best tomato at the fair' }),
  design('ticket', 'Ticket', 'At its real size', 'ticket', ['ticket', 'raffle ticket', 'voucher', 'coupon'], { also: ['poster', 'flyer', 'invitation'], needs: ['who', 'day'], ask: 'What is it for, what day, and where?', hint: 'The school play, May 6, the big hall' }),
  design('size', 'Any size', 'Say the size you need', null, ['custom size', 'my own size'], { also: ['poster', 'post', 'flyer'], ask: 'What size, and what is it for?', hint: '24 x 36 inches, for the front window' }),
  row('picture', 'From a picture', 'A photo, made editable', 'boards', 'picture', { words: ['whiteboard photo', 'from a picture', 'from a photo', 'screenshot'] }),
  row('empty', 'Empty slate', 'Nothing on it yet', null, 'empty', { words: ['empty slate', 'blank slate', 'whiteboard', 'blank canvas'] }),
  typed('newsletter', 'Newsletter', 'letter', ['newsletter', 'news letter', 'boletín', 'boletin', 'boletim', 'rundbrief', 'gemeindebrief'], 'What is the big story, and who is it for?', 'A month of news'),
  typed('resume', 'Resume', 'letter', ['my resume', 'a resume', 'new resume', 'one page resume', 'one-page resume', 'job resume', 'cv', 'curriculum vitae', 'currículum', 'currículo', 'hoja de vida', 'lebenslauf'], 'Whose is it, and what work have they done?', 'For your next job'),
  typed('postcard', 'Postcard', 'postcard', ['postcard'], 'Who is it for, and what should it say?'),
  typed('badge', 'Badge', 'badge', ['badge', 'name tag', 'name badge']),
  typed('place-card', 'Place card', 'business-card-us', ['place card', 'seating card']),
  typed('gift-card', 'Gift certificate', 'ticket', ['gift certificate', 'gift card']),
  typed('photo-page', 'Photo page', 'photo-8x8', ['photo page', 'photo book page', 'photo book']),
  typed('cover', 'Cover', 'photo-8x8', ['book cover', 'album cover', 'cover', 'cover slide', 'title slide', 'opening slide', 'presentation cover']),
  typed('bookmark', 'Bookmark', 'bookmark', ['bookmark']),
  typed('label', 'Label', 'label', ['label', 'jar label', 'labels']),
  typed('thumbnail', 'Thumbnail', 'wide', ['thumbnail', 'youtube thumbnail']),
  typed('banner', 'Banner', 'banner', ['banner', 'web banner']),
  typed('sign', 'Sign', 'letter', ['yard sign', 'shop sign', 'sale sign', 'window sign', 'door sign', 'store sign', 'sign']),
  typed('door-hanger', 'Door hanger', 'door-hanger', ['door hanger']),
  typed('program', 'Program', 'booklet', ['ceremony program', 'concert program', 'wedding program']),
  typed('sticker', 'Sticker', 'sticker', ['sticker', 'stickers']),
  typed('shirt', 'T-shirt', 'post', ['t-shirt', 'tshirt', 't shirt'], undefined, 'The picture for one'),
])

const BY_ID = new Map(MAKE.map((made) => [made.id, made]))
export const makeOf = (id) => BY_ID.get(id) ?? null
/** on: { designs, infographics }: what this server has. */
export const makesHere = (on = {}) => MAKE.filter((made) => !made.when || on[made.when] === true)

const FIRST = MAKE.filter((made) => made.first).sort((a, b) => a.first - b.first)
const SECOND = MAKE.filter((made) => !made.first && !made.typed && made.group)
// (links from before 2026-12-27 say talks)
const OLD_GROUPS = Object.freeze({ talks: 'presentations' })
/** The filter a link asks for: ?group=designs, or the page of our site a visitor came from (?ref=courses). */
export function groupLink(search = '') {
  let params
  try { params = new URLSearchParams(search) } catch { return 'all' }
  const named = String(params.get('group') || '').toLowerCase(), group = OLD_GROUPS[named] ?? named
  if (GROUPS.some(({ id }) => id === group)) return group
  const ref = String(params.get('ref') || '').toLowerCase()
  return /^course/.test(ref) ? 'courses' : /^present/.test(ref) ? 'presentations' : /^infograph/.test(ref) ? 'infographics' : 'all'
}
/** The choice a link opens with (?make=invitation; ?job= for a board is the page's older name for it), or null. */
export function makeLink(search = '', on = {}) {
  let id = ''
  try { id = String(new URLSearchParams(search).get('make') || '').toLowerCase() } catch { /* a bad query: none */ }
  return makesHere(on).find((made) => made.id === id) ?? null
}

/**
 * The first choices, in the order a person learns once: Empty slate for a member, then the last two kinds they made (made:
 * [{ id }], newest first), then the list's own.
 */
export function firstMakes({ made = [], on = {}, member = false, count = 8 } = {}) {
  const here = new Set(makesHere(on))
  const last = made.map(({ id }) => makeOf(id)).filter((one) => one && here.has(one) && one.id !== 'empty').slice(0, 2)
  const rows = [...(member ? [makeOf('empty')] : []), ...last, ...FIRST, ...SECOND].filter((one) => here.has(one) || one.id === 'empty')
  return [...new Set(rows)].slice(0, count)
}
/** Every choice under a filter: 'all' is the whole list, the first ones first, but for what only typing finds. An empty slate is a board too. */
export function makesIn(group, on = {}) {
  const rows = [...FIRST, ...SECOND].filter((made) => makesHere(on).includes(made))
  return group === 'all' ? [...rows, makeOf('empty')] : [...rows.filter((made) => made.group === group), ...(group === 'boards' ? [makeOf('empty')] : [])]
}
/** What a person made, newest first, one of each kind, at most eight. */
export const madeNext = (made, id, now) => (makeOf(id) ? [{ id, at: now }, ...(Array.isArray(made) ? made : []).filter((one) => makeOf(one?.id) && one.id !== id)].slice(0, 8) : made ?? [])
