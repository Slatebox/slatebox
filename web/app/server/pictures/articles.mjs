// The picture of a thing, as Wikipedia's own article about it shows it (every request goes through `ctx`, so tests hand in
// answers). For a drawing or a presentation where nobody looks at a picture first (methods/images.js searchOwnPictures); the
// search a person chooses from does not ask here. On only by settings.pictureSearch.wikipedia (choice.mjs).
//
// Nothing is searched for by tags or by words anybody wrote on a file: the words must be the article's subject, and only its
// first picture is taken, or none.
//
//   Which articles   one whose title is the words, or a redirect to one whose title holds one of them; never a page that
//                    lists meanings, never a section of another article. None about a person, the body, an illness, violence,
//                    sex, drugs, a flag, a party, a company or a logo: by its title, description and categories (safety.mjs
//                    heldTopic), and by what Wikidata knows about its subject (HELD_FACTS), which must have answered.
//   Which pictures   photographs and drawings on Wikimedia Commons, still ones, whose own description is in English and which say, in
//                    it, their name or what they are filed under, that they show the thing. Not described, or in another language only:
//                    none. Nor one that names people, or any subject of heldTopic (heldPicture).
//   Which licenses   public domain, CC0 and CC BY. Share-alike (CC BY-SA, GFDL) is not taken. A CC BY picture without a named
//                    author is not either: the author, the license and its address stay with the picture (picture-credit.mjs).
//   What is asked    all words of a drawing in one request, so a drawing asks three times. The words go out from this
//                    server, never who asked. The picture is copied.
import { heldPicture, heldTopic } from './safety.mjs'
import { CC0, PDM } from './sources.mjs'
import { foldWords, plainText, searchWords, stem } from './words.mjs'

const WIKIPEDIA = 'en.wikipedia.org'
const WIKIDATA = 'www.wikidata.org'
const COMMONS = 'commons.wikimedia.org'
// (Commons gives its small pictures from either)
const PICTURES = ['thumb.wikimedia.org', 'upload.wikimedia.org']
/** The width a picture is asked for in: one Wikimedia keeps ready. */
const WIDTH = 960
const LEAST = 300

const address = (host, path, fields) => `https://${host}${path}${fields ? `?${new URLSearchParams({ format: 'json', formatversion: '2', ...fields })}` : ''}`
const https = (value) => (typeof value === 'string' && /^https:\/\/[^\s"'<>\\]+$/.test(value) ? value : null)
const plainName = (name) => String(name ?? '').replace(/^[^:]{1,20}:/, '').replaceAll('_', ' ').trim()
const isTitle = (title) => title.length <= 80 && !/[|#<>[\]{}\n:/]/.test(title)

/** Whether every word is among a text's own words, one or many of the thing. */
export function names(words, text) {
  const said = new Set(foldWords(text).split(' ').map(stem))
  return words.length > 0 && words.every((word) => said.has(word))
}

// What Wikidata says of a subject no picture is taken for. A fact that exists at all: born, died, sex or gender, occupation (a
// person); the names anatomists use (the body); the codes, signs and treatments of an illness; the class and law of a medicine.
const HELD_FACTS = ['P569', 'P570', 'P21', 'P106', 'P1323', 'P1402', 'P7173', 'P1554', 'P493', 'P494', 'P699', 'P780', 'P557', 'P267', 'P2175', 'P3489', 'P3493']
// And what it is one of: a human, a made-up human, a family name, a given name, a people, a flag, a coat of arms, a party, a brand, a company, a logo.
const HELD_KINDS = new Set(['Q5', 'Q15632617', 'Q101352', 'Q202444', 'Q12308941', 'Q11879590', 'Q41710', 'Q14660', 'Q186516', 'Q14659', 'Q7278', 'Q431289', 'Q4830453', 'Q783794', 'Q891723', 'Q6881511', 'Q1886349', 'Q198', 'Q178561', 'Q12136', 'Q112193867', 'Q174782'])
export function heldSubject(item) {
  const claims = item?.claims
  if (!claims || typeof claims !== 'object') return true
  if (HELD_FACTS.some((fact) => Object.hasOwn(claims, fact))) return true
  return ['P31', 'P279'].some((fact) => (claims[fact] ?? []).some((claim) => HELD_KINDS.has(claim?.mainsnak?.datavalue?.value?.id)))
}

/** The article a word is the subject of, or null. page: as Wikipedia's API gives it; redirect: the one followed, if any. */
export function articleOf(query, page, redirect) {
  const words = searchWords(query)
  if (!page || page.missing || page.invalid || page.ns !== 0 || !page.title || page.pageprops?.disambiguation !== undefined) return null
  if (redirect?.tofragment) return null
  const title = plainText(page.title, 120)
  // "Mercury (planet)": what stands in brackets says which of several meanings it is, so the word alone was not it
  const subject = title.replace(/\s*\([^)]*\)$/, '')
  const said = foldWords(subject).split(' ').map(stem)
  const same = names(words, subject) && said.length === words.length
  if (!same && !(redirect && words.some((word) => said.some((one) => one === word || (word.length > 4 && one.endsWith(word)))))) return null
  const categories = (page.categories ?? []).map(({ title: name }) => plainName(name))
  if (!page.description || heldTopic({ title, description: page.description, categories })) return null
  return { title, item: page.pageprops?.wikibase_item ?? null, lead: page.pageimage ? plainName(page.pageimage) : null, words }
}

/** A Commons file's license where it may be used, or null: public domain, CC0 or CC BY. */
export function licenseOf(meta) {
  const said = String(meta?.License?.value ?? '').trim().toLowerCase()
  const at = https(String(meta?.LicenseUrl?.value ?? '').replace(/^http:/, 'https:'))
  if (/^cc-?(?:0|zero)(?:-1\.0)?$/.test(said)) return CC0
  if (/^(?:pd|cc-pd-mark)(?:-|$)/.test(said)) return PDM
  const [, version, land] = /^cc-by-(\d\.\d)(?:-([a-z]{2}))?$/.exec(said) ?? []
  if (!version || !at || !new RegExp(`^https://creativecommons\\.org/licenses/by/${version.replace('.', '\\.')}(?:/|$)`).test(at)) return null
  return Object.freeze({ id: 'by', name: `CC BY ${version}${land ? ` ${land.toUpperCase()}` : ''}`, url: at })
}

const ENGLISH = /\b(?:the|of|and|with|from|at|this|near|taken|its|which|showing|seen|used)\b/gi
const OTHER = /\b(?:der|die|das|dem|den|des|ein|eine|einer|und|mit|von|vom|im|zum|zur|auf|aus|bei|ist|le|la|les|du|un|une|et|dans|sur|avec|pour|est|el|los|las|del|y|con|por|para|en|il|lo|gli|di|della|nel|al|e|o|os|do|da|dos|das|em|com|het|een|van|op|met|og|av|och|ett|med|na|w|z|ze)\b/gi
const Latin = /^[^\p{L}]*(?:\p{Script=Latin}[^\p{L}]*)+$/u
const count = (rule, text) => (text.match(rule) ?? []).length
const saysAll = (words, text) => { const said = new Set(foldWords(text).split(' ').map(stem)); return words.length > 0 && words.every((word) => said.has(word)) }

/** Whether a description is one these rules can read: English sentences, or a few words that name the thing in English. */
export function readable(about, things) {
  if (!about || !Latin.test(about)) return false
  const other = count(OTHER, about)
  return count(ENGLISH, about) > other || (other === 0 && things.some((words) => saysAll(words, about)))
}

/** A Commons file as a record of this search (sources.mjs), or null where it may not be used. */
export function fileRecord(page, article) {
  const info = page?.imageinfo?.[0]
  const meta = info?.extmetadata
  if (!info || !meta || !Number.isInteger(page.pageid) || !['image/jpeg', 'image/png', 'image/svg+xml'].includes(info.mime)) return null
  const license = licenseOf(meta)
  const by = plainText(meta.Artist?.value, 120).replace(/\s*\(\s*(?:talk|contribs|uploads)\s*\)/gi, '').replace(/^(?:Unknown authorUnknown author|various, unknown)$/i, '').replace(/&amp;/g, '&').trim()
  if (!license || (license.id === 'by' && (!by || /^(?:unknown|anonymous|see below|own work)\b/i.test(by)))) return null
  // a trademark, a person's rights, a banned sign
  if (String(meta.Restrictions?.value ?? '').trim()) return null
  const [width, height] = [Number(info.width), Number(info.height)]
  if (!(width >= LEAST && height >= LEAST) || width / height > 2.5 || height / width > 2) return null
  const name = plainName(page.title).replace(/\.[a-z]{3,4}$/i, '')
  const categories = String(meta.Categories?.value ?? '').split('|').map((one) => one.trim()).filter(Boolean)
  const about = plainText(meta.ImageDescription?.value, 2000)
  // it has to say, in words these rules can read, that it shows the thing: "IMG Duschender", "Mann duscht" says nothing to them
  const things = [article.words, searchWords(article.title)]
  if (!readable(about, things) || !things.some((words) => [name, about, ...categories].some((text) => saysAll(words, text)))) return null
  if (heldPicture({ name, about, categories })) return null
  const image = https(info.thumburl) ?? https(info.url)
  if (!image) return null
  return {
    id: `wiki:${page.pageid}`, source: 'Wikimedia Commons', title: plainText(name, 120), by, date: '', page: `https://${COMMONS}/?curid=${page.pageid}`, license,
    image, thumb: image, hosts: PICTURES,
    width: Math.min(width, WIDTH), height: Math.round((height * Math.min(width, WIDTH)) / width),
    labels: [], words: [],
  }
}

/** For take(): only what this server chose itself in the last hour has an id here; an id from anywhere else names nothing. */
export const ARTICLES = Object.freeze({ key: 'wiki', hosts: [WIKIPEDIA, WIKIDATA, COMMONS], valid: (id) => /^\d{1,12}$/.test(id), get: async () => null })

const chunks = (list, size) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size))

async function filesNamed(all, ctx) {
  const found = new Map()
  for (const some of chunks([...new Set(all)], 50)) {
    const answer = await ctx.json(address(COMMONS, '/w/api.php', {
      action: 'query', titles: some.map((name) => `File:${name}`).join('|'), prop: 'imageinfo', iiprop: 'url|size|mime|extmetadata', iiurlwidth: WIDTH,
      iiextmetadatalanguage: 'en', iiextmetadatafilter: 'License|LicenseUrl|Artist|ImageDescription|Categories|Restrictions',
    }), ARTICLES.hosts)
    const written = new Map((answer?.query?.normalized ?? []).map(({ from, to }) => [plainName(to), plainName(from)]))
    for (const page of answer?.query?.pages ?? []) {
      const name = plainName(page.title)
      found.set(name, page)
      if (written.has(name)) found.set(written.get(name), page)
    }
  }
  return found
}

/** The pictures for some words, all in one go: Map of the words as given → its record, or null for none. Throws where a request failed. */
export async function findArticles(queries, ctx) {
  const asked = [...new Set(queries)].filter((query) => isTitle(query) && searchWords(query).length).slice(0, 20)
  const found = new Map(queries.map((query) => [query, null]))
  if (!asked.length) return found
  const answer = (await ctx.json(address(WIKIPEDIA, '/w/api.php', {
    action: 'query', redirects: 1, titles: asked.join('|'), prop: 'pageprops|pageimages|description|categories', ppprop: 'disambiguation|wikibase_item',
    piprop: 'name', pilicense: 'any', pilimit: 50, clshow: '!hidden', cllimit: 'max',
  }), ARTICLES.hosts))?.query
  const next = (list, from) => list?.find((one) => one.from === from)
  const articles = new Map()
  for (const query of asked) {
    const written = next(answer?.normalized, query)?.to ?? query
    const redirect = next(answer?.redirects, written)
    const article = articleOf(query, answer?.pages?.find(({ title }) => title === (redirect?.to ?? written)), redirect)
    if (article?.item) articles.set(query, article)
  }
  if (!articles.size) return found
  const items = (await ctx.json(address(WIKIDATA, '/w/api.php', { action: 'wbgetentities', ids: [...new Set([...articles.values()].map(({ item }) => item))].join('|'), props: 'claims' }), ARTICLES.hosts))?.entities
  for (const [query, { item }] of articles) if (heldSubject(items?.[item])) articles.delete(query)
  const leads = await filesNamed([...articles.values()].map(({ lead }) => lead).filter(Boolean), ctx)
  for (const [query, article] of articles) if (article.lead) found.set(query, fileRecord(leads.get(article.lead), article))
  return found
}
