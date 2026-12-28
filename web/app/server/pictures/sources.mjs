// The open picture sources (pure; every request goes through `ctx`, so tests hand in answers). Each source answers with
// the same record, and only for a picture its owner gives away for any use, commercial use included, with no credit
// required: CC0 1.0, or the public domain mark. Nothing under CC BY, BY-SA, NC or ND is ever returned here, so a design made
// with one of these pictures can be printed, sold and changed. (articles.mjs, asked only for a person's own drawing or
// presentation, also takes CC BY and keeps the maker's name with the picture.)
//
//   aic        Art Institute of Chicago, api.artic.edu. No key; 60 requests a minute for each address; caching is asked
//              for. Only works marked is_public_domain (their images are CC0). Its descriptions are CC BY: read here to
//              decide what may be shown (safety.mjs), never shown or kept.
//   cma        Cleveland Museum of Art, openaccess-api.clevelandart.org. No key. Only cc0=1.
//   met        The Metropolitan Museum of Art, collectionapi.metmuseum.org. No key; it says at most 80 requests a second but
//              turned a test away (403) after some eighty in a minute, so it is asked far less (search.mjs perMinute). Search
//              answers ids alone and does not keep to the public domain, so every object is read and its own
//              isPublicDomain decides. `tags=true` finds works by the museum's own subject tags.
//   openverse  api.openverse.org, photographs from Flickr, StockSnap, Wikimedia and others. Its keyless allowance is ten
//              searches a day, so it is used only with the server's own free client id and secret, and only cc0 and pdm. A
//              registered application has 100 requests a minute, 10,000 a day and 500 small pictures a minute (its own source,
//              api/conf/settings/rest_framework.py, read 2026-12-23), and every answer says what is left (search.mjs heed).
//
// A record: { id, source, title, by, date, page, license, image, fallback?, fallbackHosts?, thumb, hosts, bearer?, width,
//             height, labels, words, titles?, alt?, about? }
//   id     '<source>:<id there>': what a picked picture is asked for by, so no address is ever taken from a browser
//   hosts  the only host names its files may come from (null: any public address, for Openverse's many owners)
//   kind   'picture' for a painting, a print, a drawing or a photograph, 'thing' for a bowl, a coin or a lace; none where it is not said
//   labels what the collection's own staff say the picture shows; words: what kind of thing it is
//   tags   what anyone wrote on a photograph: read as a sign that it must be held, never as one that it is fine
//   titles, alt, about   its other titles and what is written about it, read by safety.mjs only
//
// kept: a source with few requests to spare, whose answers all this app's processes keep for some minutes (search.mjs memory).
// plurals: a source asked once more, in the plural, for a word it has nothing for.
// labeled: a source whose records carry such labels. Only these are asked where a picture must be vouched for (one
// nobody looks at first). Cleveland's answers name no subjects, and Openverse's tags are written by anyone.
import { kindOf, plainText } from './words.mjs'

export const CC0 = Object.freeze({ id: 'cc0', name: 'CC0 1.0', url: 'https://creativecommons.org/publicdomain/zero/1.0/' })
export const PDM = Object.freeze({ id: 'pdm', name: 'Public domain', url: 'https://creativecommons.org/publicdomain/mark/1.0/' })

const https = (value) => (typeof value === 'string' && /^https:\/\/[^\s"'<>\\]+$/.test(value) ? value : null)
const size = (value) => (Number.isFinite(Number(value)) && Number(value) > 0 ? Math.round(Number(value)) : undefined)
// The strings of some lists a source gave, or did not.
const texts = (...lists) => lists.flatMap((list) => (Array.isArray(list) ? list : [])).filter((text) => typeof text === 'string' && text.trim())
const query = (fields) => new URLSearchParams(Object.entries(fields).filter(([, value]) => value !== undefined && value !== null)).toString()

// ── Art Institute of Chicago ─────────────────────────────────────────────────────────────────────────────────────────
const AIC = 'https://api.artic.edu/api/v1/artworks'
const AIC_FIELDS = 'id,title,alt_titles,image_id,artist_title,date_display,subject_titles,term_titles,classification_titles,theme_titles,description,short_description,is_public_domain,thumbnail,artwork_type_title'
// One request, asked closely. The words are looked for in the title, its own subjects, what it writes of a picture for people who cannot
// see it, the maker and the kind of work: all of one or two words, two of three. A title that says them goes first, paintings before
// prints, photographs and drawings before things, and its best-known works not by themselves (`boost`). Its plain search (`q`) also
// reads its long texts, and answers with its best-known works where nothing matches.
const AIC_READ = ['title^4', 'subject_titles^3', 'thumbnail.alt_text^2', 'alt_titles^2', 'artist_title', 'term_titles', 'classification_titles']
const MUST = 'query[bool][must][0][multi_match]'
const aicFirst = (i, field, words, boost) => ({ [`query[bool][should][${i}][match][${field}][query]`]: words, [`query[bool][should][${i}][match][${field}][boost]`]: boost })
const aicAsk = (q) => ({
  boost: 'false', 'query[bool][filter][0][term][is_public_domain]': 'true',
  [`${MUST}[query]`]: q, [`${MUST}[type]`]: 'cross_fields', [`${MUST}[minimum_should_match]`]: '2<67%',
  ...Object.fromEntries(AIC_READ.map((field, i) => [`${MUST}[fields][${i}]`, field])),
  ...aicFirst(0, 'title', q, 10), ...aicFirst(1, 'artwork_type_title', 'Painting', 8), ...aicFirst(2, 'artwork_type_title', 'Print Photograph Drawing', 4),
})
// The widths its image service keeps ready; past 843 only for public domain works.
const AIC_WIDTHS = [1686, 1200, 843, 600, 400, 200]
const aicImage = (imageId, width) => `https://www.artic.edu/iiif/2/${imageId}/full/${width},/0/default.jpg`
export function aicRecord(work) {
  if (work?.is_public_domain !== true || !/^[0-9a-f-]{8,64}$/i.test(work.image_id || '') || !Number.isInteger(work.id)) return null
  const full = size(work.thumbnail?.width)
  const width = AIC_WIDTHS.find((w) => !full || w <= full) ?? 200
  return {
    id: `aic:${work.id}`, source: 'Art Institute of Chicago',
    title: plainText(work.title) || 'Untitled', by: plainText(work.artist_title, 120), date: plainText(work.date_display, 60),
    page: `https://www.artic.edu/artworks/${work.id}`, license: CC0,
    image: aicImage(work.image_id, width), ...(width > 843 && { fallback: aicImage(work.image_id, 843) }), thumb: aicImage(work.image_id, 400),
    hosts: ['www.artic.edu'],
    width, height: full && size(work.thumbnail?.height) ? Math.round((width * size(work.thumbnail.height)) / full) : undefined,
    labels: texts(work.subject_titles), titles: texts(work.alt_titles), words: texts(work.term_titles, work.classification_titles, work.theme_titles),
    kind: kindOf(work.artwork_type_title ? [work.artwork_type_title] : work.classification_titles),
    alt: texts([work.thumbnail?.alt_text])[0], about: texts([work.short_description, work.description]).join(' '),
  }
}
const aic = {
  key: 'aic', labeled: true, hosts: ['api.artic.edu'],
  async search(q, ctx) {
    const found = await ctx.json(`${AIC}/search?${query({ ...aicAsk(q), limit: 40, fields: AIC_FIELDS })}`, this.hosts)
    return (found?.data ?? []).map(aicRecord)
  },
  valid: (id) => /^\d{1,9}$/.test(id),
  async get(id, ctx) {
    return aicRecord((await ctx.json(`${AIC}/${id}?${query({ fields: AIC_FIELDS })}`, this.hosts))?.data)
  },
}

// ── Cleveland Museum of Art ──────────────────────────────────────────────────────────────────────────────────────────
const CMA = 'https://openaccess-api.clevelandart.org/api/artworks'
const CMA_FIELDS = 'id,title,alternate_titles,url,share_license_status,images,creators,creation_date,type,technique,culture,description,did_you_know'
const CMA_IMAGE_HOSTS = ['openaccess-cdn.clevelandart.org']
export function cmaRecord(work) {
  const web = https(work?.images?.web?.url)
  if (work?.share_license_status !== 'CC0' || !web || !Number.isInteger(work.id)) return null
  // `print` is up to 3400 pixels; a very large file is passed over for the web size.
  const print = https(work.images.print?.url)
  const usePrint = print && Number(work.images.print.filesize) > 0 && Number(work.images.print.filesize) < 7_000_000
  const at = usePrint ? work.images.print : work.images.web
  return {
    id: `cma:${work.id}`, source: 'The Cleveland Museum of Art',
    title: plainText(work.title) || 'Untitled', by: plainText(work.creators?.[0]?.description, 120).replace(/\s*\([^)]*\)\s*$/, ''), date: plainText(work.creation_date, 60),
    page: https(work.url) ?? 'https://www.clevelandart.org/art/collection/search', license: CC0,
    image: usePrint ? print : web, ...(usePrint && { fallback: web }), thumb: web, hosts: CMA_IMAGE_HOSTS,
    width: size(at.width), height: size(at.height),
    labels: [], titles: texts(work.alternate_titles), words: texts([work.type, work.technique], work.culture), kind: kindOf([work.type]),
    about: texts([work.description, work.did_you_know]).join(' '),
  }
}
const cma = {
  key: 'cma', hosts: ['openaccess-api.clevelandart.org'],
  async search(q, ctx) {
    const found = await ctx.json(`${CMA}/?${query({ q, cc0: 1, has_image: 1, limit: 40, fields: CMA_FIELDS })}`, this.hosts)
    return (found?.data ?? []).map(cmaRecord)
  },
  valid: (id) => /^\d{1,9}$/.test(id),
  async get(id, ctx) {
    return cmaRecord((await ctx.json(`${CMA}/${id}`, this.hosts))?.data)
  },
}

// ── The Metropolitan Museum of Art ───────────────────────────────────────────────────────────────────────────────────
const MET = 'https://collectionapi.metmuseum.org/public/collection/v1'
const MET_SEARCH = 'https://collectionapi.metmuseum.org/public/collection/v1.1/search'
// A search reads few objects, two at a time.
export const MET_READ = 6
export function metRecord(work) {
  const image = https(work?.primaryImage)
  const small = https(work?.primaryImageSmall)
  if (work?.isPublicDomain !== true || !small || !Number.isInteger(work.objectID)) return null
  return {
    id: `met:${work.objectID}`, source: 'The Metropolitan Museum of Art',
    title: plainText(work.title) || 'Untitled', by: plainText(work.artistDisplayName, 120), date: plainText(work.objectDate, 60),
    page: https(work.objectURL) ?? `https://www.metmuseum.org/art/collection/search/${work.objectID}`, license: CC0,
    image: image ?? small, ...(image && { fallback: small }), thumb: small, hosts: ['images.metmuseum.org', 'images2.metmuseum.org'],
    width: undefined, height: undefined,
    labels: texts(work.tags?.map?.((tag) => tag?.term)), words: texts([work.objectName, work.classification, work.culture, work.medium]), kind: kindOf([work.classification || work.objectName]),
  }
}
const met = {
  // plurals: its subject tags are ("Dogs", "Horses"), and "dog" finds nothing there (search.mjs inThePlural)
  key: 'met', labeled: true, kept: true, plurals: true, hosts: ['collectionapi.metmuseum.org'],
  async search(q, ctx, { read = MET_READ } = {}) {
    const found = await ctx.json(`${MET_SEARCH}?${query({ q, tags: 'true', hasImages: 'true', offset: 0, limit: read })}`, this.hosts)
    const ids = [found?.objectIDs ?? []].flat().filter(Number.isInteger).slice(0, read)
    // nothing there is said as { total: 0, objectIDs: null }; by an answer that makes no sense no word is remembered (search.mjs tell)
    const said = found?.objectIDs
    if (!ids.length) return Object.assign([], !(Array.isArray(said) ? !said.length : said === null && found.total === 0) && { unclear: true })
    const works = []
    let refused = null
    for (let i = 0; i < ids.length && !refused; i += 2) {
      works.push(...await Promise.all(ids.slice(i, i + 2).map((id) => ctx.json(`${MET}/objects/${id}`, this.hosts).catch((error) => {
        // an object that is gone is passed over; anything else (turned away, no answer, the minute's share used) ends the asking
        if (error?.status !== 404) refused = error
        return null
      }))))
    }
    // some objects answering is an answer, though not one to keep; none at all is a source that is down
    if (refused && works.every((work) => work === null)) throw refused
    return Object.assign(works.map(metRecord), refused && { partial: refused })
  },
  valid: (id) => /^\d{1,9}$/.test(id),
  async get(id, ctx) {
    return metRecord(await ctx.json(`${MET}/objects/${id}`, this.hosts))
  },
}

// ── Openverse (only with this server's own client id and secret) ─────────────────────────────────────────────────────
const OV = 'https://api.openverse.org/v1'
// The most a registered application may ask for in one request; safety.mjs holds back a good part of what anyone uploads.
const OPENVERSE_READ = 50
/** Said with the results where only the museums answered. */
export const MUSEUM_NOTICE = 'Art and older photographs from museums.'
export const OPENVERSE_NOTICE = 'Photo search is made using Openverse but is not endorsed or certified by Openverse, which does not check the licenses. Look at the page a photo is from before you rely on it.'
export function openverseRecord(work) {
  const license = { cc0: CC0, pdm: PDM }[work?.license]
  const image = https(work?.url)
  if (!license || !image || !/^[0-9a-f-]{36}$/i.test(work.id || '') || work.mature === true) return null
  if (Array.isArray(work.unstable__sensitivity) && work.unstable__sensitivity.length) return null
  const tags = texts(work.tags?.map?.((tag) => tag?.name))
  return {
    id: `openverse:${work.id}`, source: plainText(work.source || work.provider, 60) || 'Openverse',
    title: plainText(work.title) || 'Untitled', by: plainText(work.creator, 120), date: '',
    page: https(work.foreign_landing_url) ?? `https://openverse.org/image/${work.id}`, license,
    image, fallback: `${OV}/images/${work.id}/thumb/`, fallbackHosts: ['api.openverse.org'], thumb: `${OV}/images/${work.id}/thumb/`, hosts: null, bearer: true,
    width: size(work.width), height: size(work.height),
    labels: [], tags, words: ['photograph', ...tags], kind: 'picture',
  }
}
const openverse = {
  key: 'openverse', kept: true, hosts: ['api.openverse.org'],
  async search(q, ctx) {
    const found = await ctx.json(`${OV}/images/?${query({ q, license: 'cc0,pdm', mature: 'false', page_size: OPENVERSE_READ })}`, this.hosts, { bearer: await ctx.openverseToken() })
    return (found?.results ?? []).map(openverseRecord)
  },
  valid: (id) => /^[0-9a-f-]{36}$/i.test(id),
  async get(id, ctx) {
    return openverseRecord(await ctx.json(`${OV}/images/${id}/`, this.hosts, { bearer: await ctx.openverseToken() }))
  },
}

export const SOURCES = Object.freeze({ openverse, aic, cma, met })
