// The library's catalog decks (imports/api/common/library-decks/, server/library/catalog-decks.mjs): wave 1, the
// Lapsus$ story, NIST CSF 2.0 in 10 minutes and Passkeys explained; wave 2, the 2025 web app security risks (adapted
// from the OWASP® Top 10:2025, CC BY-SA 4.0), Eleven design principles from GOV.UK (OGL v3.0) and The Scrum Guide in
// 10 minutes (CC BY-SA 4.0). Each is drawn by the engine's own applier and played as a
// version 5 deck; the checks hold the plan's rules (presentations plan 2026-12-05, sections 1 and 3):
//   - a camera journey, not a slide deck: varied moves and reasons, a deep push, a roll, a pull back to context;
//   - no feedback components on a presentation;
//   - rights: the exact attribution text on the citation card and the item, quotes of 15 words or fewer, each beside
//     its source, no logos or pictures from the sources, no victim names, never "NIST course" or "NIST compliant";
//   - the CSF wheel is one reusable set of notes;
//   - share-alike: a deck adapted from a CC BY-SA 4.0 source is itself CC BY-SA 4.0, on the item, the citation card and
//     the listing, with no extra restriction, and never the OWASP name in a title;
//   - all six published everywhere since the owner's 2026-12-06 greenlight (nothing held); a held deck seeds on previews only;
//   - a phone frames a step's phone box.
// Wave 3 (2026-12-06, owner-greenlit, no per-item review): MCP in 10 minutes (adapted from the MCP documentation,
// CC BY 4.0, facts checked against the 2026-07-28 specification), the 2025 LLM app security risks (adapted from the OWASP®
// Top 10 for LLM Applications 2025, CC BY-SA 4.0), running a blameless postmortem (NIST SP 800-61 Rev. 3) and zero trust
// (NIST SP 800-207, CISA Zero Trust Maturity Model 2.0). A CC BY 4.0 source is adapted with attribution; the deck stays
// CC BY 4.0. Never an NC or ND source.
import { showcasePresentations } from '../web/app/server/library/showcase/presentations.mjs'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { CATALOG_DECKS, HELD_CATALOG_DECKS, seededCatalogDecks } from '../web/app/imports/api/common/library-decks/index.mjs'
import { DECK_GLYPHS, DECK_MOVES, DECK_REASONS, buildDeck, quotesOf, wordsOf } from '../web/app/imports/api/common/library-decks/kit.mjs'
import { CSF_FUNCTIONS, csfWheelOps, wedgePath } from '../web/app/imports/api/common/library-decks/csf-wheel.mjs'
import { CURRENT, TARGET, WHEEL } from '../web/app/imports/api/common/library-decks/p3-csf.mjs'
import { CATALOG_DECK_PREFIX, catalogDeckContent, seedCatalogDecks } from '../web/app/server/library/catalog-decks.mjs'
import { LIBRARY_TALKS, seededTalks } from '../web/app/imports/api/common/library-talks/index.mjs'
import { SHOWCASE_PREFIX, seedShowcase, showcaseContent } from '../web/app/server/library/showcase.mjs'
import { stepForScreen, stepTarget } from '../web/app/imports/ui/components/presentations/presentationCamera.mjs'
import { libraryCollection } from './library-test-stores.mjs'

// The attribution lines as the plan words them (presentations plan 2026-12-05, P1, P2 and P3), copied here so an edit
// to a deck's text cannot change them unnoticed. The plan's "(link to the OGL)" is an instruction, not words to print:
// the card carries the OGL's address there.
const ATTRIBUTION = {
  'lapsus-how-a-breach-happens': "Adapted from 'Review of the Attacks Associated with Lapsus$ and Related Threat Groups', Cyber Safety Review Board, US Department of Homeland Security, July 24, 2023 (US Government work, public domain in the US). Not endorsed by CISA, DHS or the CSRB.",
  'passkeys-explained': "Adapted from NIST SP 800-63B-4 (NIST, 2025); NIST content is not subject to copyright in the US. Adapted from CISA 'Implementing Phishing-Resistant MFA' (public domain). Contains public sector information licensed under the Open Government Licence v3.0 (nationalarchives.gov.uk/doc/open-government-licence/version/3). Not endorsed by NIST, CISA or NCSC.",
  'nist-csf-2-in-10-minutes': 'Based on NIST Cybersecurity Framework (CSF) 2.0, NIST CSWP 29 (2024), doi:10.6028/NIST.CSWP.29. Adapted from material republished courtesy of the National Institute of Standards and Technology. Not endorsed by NIST.',
  // wave 2 (presentations plan 2026-12-05, P4, P6 and P7); P6's "(link)" is the OGL's address, as P2's is
  'web-app-security-risks-2025': 'Adapted from the OWASP® Top 10:2025 by the OWASP Top 10 Team, © 2003-2025 The OWASP® Foundation, Inc. (https://top10.owasp.org/2025, source https://github.com/OWASP/Top10), licensed CC BY-SA 4.0. Changes: condensed, reorganized and re-illustrated by Slatebox. This adaptation is licensed CC BY-SA 4.0. The OWASP® Word Mark is a registered service mark of OWASP Foundation, Inc.; this presentation is not affiliated with or endorsed by OWASP.',
  'eleven-design-principles-govuk': "Contains public sector information licensed under the Open Government Licence v3.0 (nationalarchives.gov.uk/doc/open-government-licence/version/3). Adapted from 'Government Design Principles', Government Digital Service, gov.uk. Not endorsed by GDS or the UK Government.",
  'scrum-guide-in-10-minutes': 'Adapted from The Scrum Guide (2020) by Ken Schwaber and Jeff Sutherland, https://scrumguides.org, licensed CC BY-SA 4.0. Changes: condensed and illustrated. This adaptation is licensed CC BY-SA 4.0. Not endorsed by the authors.',
  // wave 3 (2026-12-06)
  'mcp-in-10-minutes': 'Adapted from the Model Context Protocol documentation (modelcontextprotocol.io) by the Model Context Protocol contributors, licensed CC BY 4.0 (creativecommons.org/licenses/by/4.0). Facts checked against the MCP specification, version 2026-07-28. Changes: condensed, reorganized and re-illustrated by Slatebox.',
  'llm-app-security-risks-2025': 'Adapted from the OWASP® Top 10 for LLM Applications 2025 by the OWASP GenAI Security Project, © The OWASP® Foundation, Inc. (https://genai.owasp.org/llm-top-10/), licensed CC BY-SA 4.0. Changes: condensed, reorganized and re-illustrated by Slatebox. This adaptation is licensed CC BY-SA 4.0. The OWASP® Word Mark is a registered service mark of OWASP Foundation, Inc.; this presentation is not affiliated with or endorsed by OWASP.',
  'running-a-blameless-postmortem': 'Draws on NIST SP 800-61 Rev. 3 (NIST, 2025); NIST content is not subject to copyright in the US. The meeting steps, questions, template and example incident are Slatebox practice, not NIST guidance. Not endorsed by NIST.',
  // wave 4 (2026-12-08): findings from copyrighted research and books, in our own words; each deck stays CC BY 4.0
  'retrieval-practice-in-10-minutes': 'Draws on Roediger and Karpicke (2006), “Test-enhanced learning”, Psychological Science 17(3), 249-255; Dunlosky, Rawson, Marsh, Nathan and Willingham (2013), Psychological Science in the Public Interest 14(1), 4-58; and Agarwal and Bain (2019), Powerful Teaching. Findings reported in our own words; the charts are drawn from the published numbers. The classroom moves and lesson plan are Slatebox practice.',
  'formative-assessment-in-10-minutes': 'Draws on Black and Wiliam (1998), “Inside the Black Box”; Leahy, Lyon, Thompson and Wiliam (2005), Educational Leadership 63(3); Wiliam and Thompson (2007); Butler (1988), British Journal of Educational Psychology 58; and Kingston and Nash (2011), Educational Measurement: Issues and Practice 30(4). Findings reported in our own words. The hinge question, its misconceptions and the Monday moves are Slatebox practice.',
  'running-a-team-retrospective': 'Draws on Esther Derby and Diana Larsen, Agile Retrospectives: Making Good Teams Great (Pragmatic Bookshelf, 2006), for the five phases and the activities named, described in our own words; and Norman L. Kerth, Project Retrospectives: A Handbook for Team Reviews (Dorset House, 2001), for one short quoted fragment of the prime directive. The hour’s plan, the traps and their fixes are Slatebox practice.',
  'zero-trust-explained': 'Adapted from NIST SP 800-207, Zero Trust Architecture (NIST, 2020); NIST content is not subject to copyright in the US. Adapted from CISA Zero Trust Maturity Model, Version 2.0 (CISA, 2023), a US Government work in the public domain. Not endorsed by NIST or CISA.',
}
/** Wave 3 decks: read 2026-12-06. */
const WAVE3 = new Set(['mcp-in-10-minutes', 'llm-app-security-risks-2025', 'running-a-blameless-postmortem', 'zero-trust-explained'])
/** Wave 4 decks: read 2026-12-08 (copyrighted research and books: facts in our own words, one short quote each). */
const WAVE4 = new Set(['retrieval-practice-in-10-minutes', 'formative-assessment-in-10-minutes', 'running-a-team-retrospective'])
/** The decks adapted from a share-alike source: each is published CC BY-SA 4.0 (the plan, section 3). */
const SHARE_ALIKE = new Set(['web-app-security-risks-2025', 'scrum-guide-in-10-minutes', 'llm-app-security-risks-2025'])
const SOURCE_MARK = /CSRB|Cyber Safety Review Board|NIST|CISA|NCSC|CSWP|Top 10:2025|GOV\.UK|Scrum Guide|MCP docs|Top 10 for LLM Applications 2025|Roediger and Karpicke|Wiliam|Kerth/
const built = new Map(CATALOG_DECKS.map((entry) => [entry.slug, buildDeck(entry, applyPlanToJSON)]))
const textsOf = (slate) => slate.nodes.map((n) => String(n.options?.text || ''))

test('thirteen decks in order: wave 1 (Lapsus$, the CSF wheel, passkeys), wave 2 (web app risks, GOV.UK, Scrum), wave 3 (MCP, LLM app risks, postmortems, zero trust), then wave 4 (retrieval practice, formative assessment, retrospectives)', () => {
  assert.deepEqual(CATALOG_DECKS.map((e) => e.slug), ['lapsus-how-a-breach-happens', 'nist-csf-2-in-10-minutes', 'passkeys-explained', 'web-app-security-risks-2025', 'eleven-design-principles-govuk', 'scrum-guide-in-10-minutes', 'mcp-in-10-minutes', 'llm-app-security-risks-2025', 'running-a-blameless-postmortem', 'zero-trust-explained', 'retrieval-practice-in-10-minutes', 'formative-assessment-in-10-minutes', 'running-a-team-retrospective'])
  for (const e of CATALOG_DECKS) {
    assert.match(e.slug, /^[a-z0-9][a-z0-9-]*$/)
    assert.ok(e.title.length <= 80 && e.summary.length <= 160 && e.description.length <= 2000, e.slug)
  }
})

test('each deck is drawn by the engine’s applier and every step frames notes on it', () => {
  for (const e of CATALOG_DECKS) {
    const { slate, deck } = built.get(e.slug)
    const ids = new Set(slate.nodes.map((n) => String(n.options.id)))
    assert.equal(deck.version, 5)
    assert.ok(deck.steps.length >= 13 && deck.steps.length <= 16, `${e.slug}: ${deck.steps.length} steps (about 8 to 10 minutes)`)
    for (const step of deck.steps) {
      assert.ok(step.box.width > 0 && step.box.height > 0, `${e.slug} ${step.id}: a box`)
      for (const list of [step.nodeIds, step.lit === 'all' ? [] : step.lit, step.own, step.hide]) for (const id of list) assert.ok(ids.has(id), `${e.slug} ${step.id}: ${id} is on the slate`)
    }
    assert.ok(slate.options.containerStyle?.backgroundColor, `${e.slug}: the slate wears its own background`)
  }
})

// The canvas draws all lines in one layer, just above the first notes that hold others. A panel later in the list lay over
// every line between the cards on it: three in 47 minutes were never seen (2026-12-30).
test('no panel of a built-in presentation lies over the lines between the notes on it', () => {
  const holds = (a, b) => a !== b && a.width * a.height > b.width * b.height && a.xPos <= b.xPos && a.yPos <= b.yPos && a.xPos + a.width >= b.xPos + b.width && a.yPos + a.height >= b.yPos + b.height
  const covered = (slate) => {
    const notes = slate.nodes.map((n) => n.options), byId = new Map(notes.map((o) => [o.id, o]))
    const layer = notes.findIndex((o, at) => !notes.slice(at + 1).some((other) => holds(o, other)))
    const later = notes.slice(layer).filter((o) => o.backgroundColor !== 'transparent' && (o.opacity ?? 1) > 0.3)
    return slate.nodes.flatMap((n) => n.relationships?.associations || []).flatMap(({ parentId, childId }) => {
      const [from, to] = [byId.get(parentId), byId.get(childId)], over = from && to && later.find((o) => holds(o, from) && holds(o, to))
      return over ? [`${over.id} over ${parentId} -> ${childId}`] : []
    })
  }
  const box = (id, xPos, yPos, width, height) => ({ options: { id, xPos, yPos, width, height }, relationships: { associations: [] } }), panel = box('panel', 0, 0, 900, 300), one = box('one', 50, 50, 100, 100), two = box('two', 500, 50, 100, 100)
  one.relationships.associations.push({ parentId: 'one', childId: 'two' })
  assert.deepEqual(covered({ nodes: [box('title', 0, -200, 400, 90), panel, one, two] }), ['panel over one -> two'], 'this test sees the fault')
  assert.deepEqual(covered({ nodes: [panel, box('title', 0, -200, 400, 90), one, two] }), [])
  const slates = [...[...built].map(([slug, { slate }]) => [slug, slate]), ...LIBRARY_TALKS.map((talk) => [talk.slug, talk.build(applyPlanToJSON).slate]), ...showcasePresentations.map((entry) => [entry.slug, showcaseContent(entry).slate])]
  assert.ok(slates.length > 25, `only ${slates.length}`)
  // Make it stick still has six: another order changes its share picture, which only a server with that order can take. The
  // engine is to draw a line above the panel that holds both its ends; then this whole test can go.
  const waiting = ['reread', 'recall'].flatMap((who) => [1, 2, 3].map((n) => `retrieval-practice-in-10-minutes: row-${who}-bg over tile-${who}-${n} -> tile-${who}-${n + 1}`))
  assert.deepEqual(slates.flatMap(([slug, slate]) => covered(slate).map((line) => `${slug}: ${line}`)).sort(), waiting.sort())
})

test('a camera journey, never a slide deck: varied moves and reasons, a deep push, a roll and a pull back', () => {
  for (const e of CATALOG_DECKS) {
    const { deck } = built.get(e.slug)
    for (const s of deck.steps) {
      assert.ok(DECK_MOVES.includes(s.move), `${e.slug} ${s.id}: move ${s.move}`)
      assert.ok(DECK_REASONS.includes(s.reason), `${e.slug} ${s.id}: reason ${s.reason}`)
    }
    assert.ok(new Set(deck.steps.map((s) => s.move)).size >= 4, `${e.slug}: at least four kinds of move`)
    assert.ok(new Set(deck.steps.map((s) => s.reason)).size >= 4, `${e.slug}: at least four reasons`)
    assert.ok(deck.steps.some((s) => s.move === 'push' && s.deep), `${e.slug}: a deep push into a detail`)
    assert.ok(deck.steps.some((s) => s.camera.roll !== 0), `${e.slug}: the camera rolls somewhere`)
    assert.ok(deck.steps.some((s) => s.move === 'pull' || s.move === 'overview'), `${e.slug}: a pull back to context`)
    assert.ok(deck.steps.some((s) => s.own.length), `${e.slug}: something comes in once the camera lands`)
    const sizes = deck.steps.map((s) => s.box.width)
    assert.ok(Math.max(...sizes) / Math.min(...sizes) >= 3, `${e.slug}: the camera zooms (frames from wide to close)`)
    assert.ok(deck.steps.every((s) => s.phone && s.phone.box.width > 0), `${e.slug}: every step names what a phone frames`)
  }
})

test('no feedback components on a presentation: no boards, workshops, media embeds or pictures', () => {
  for (const e of CATALOG_DECKS) {
    const { slate, deck } = built.get(e.slug)
    assert.ok(!slate.boards && !slate.workshops, e.slug)
    for (const n of slate.nodes) {
      const o = n.options
      assert.ok(!o.workshop && !o.board && !o.media && !o.photo && !o.image, `${e.slug} ${o.id}: a plain note`)
    }
    assert.ok(deck.steps.every((s) => !s.boards), e.slug)
  }
})

test('rights: the exact attribution on the citation card and the record; the standard line; sources by license', () => {
  for (const e of CATALOG_DECKS) {
    const { slate } = built.get(e.slug)
    assert.equal(e.attribution.text, ATTRIBUTION[e.slug], `${e.slug}: the plan's attribution, word for word`)
    assert.doesNotMatch(textsOf(slate).join('\n'), /\(link to |\blink here\b|\bTODO\b|\bTBD\b/i, `${e.slug}: no plan instruction printed as words`)
    assert.ok(textsOf(slate).includes(ATTRIBUTION[e.slug]), `${e.slug}: the citation card carries it`)
    assert.ok(textsOf(slate).some((t) => /^Not affiliated with or endorsed by /.test(t)), `${e.slug}: the standard line`)
    for (const s of e.attribution.sources) {
      assert.match(s.url, /^https:\/\//)
      assert.match(s.licenseUrl, /^https:\/\//)
      if (SHARE_ALIKE.has(e.slug)) {
        // a share-alike source: CC BY-SA 4.0 and nothing else; the deck itself is CC BY-SA 4.0 (the next test)
        assert.match(s.license, /^CC BY-SA 4\.0\b/, `${e.slug}: a CC BY-SA 4.0 source`)
        assert.equal(s.licenseUrl, 'https://creativecommons.org/licenses/by-sa/4.0/')
        assert.doesNotMatch(s.license, /NC|ND|NonCommercial|NoDerivatives/, `${e.slug}: never an NC or ND source`)
        continue
      }
      // public domain, the OGL, or CC BY 4.0 (adapted with attribution; the deck stays CC BY 4.0); a specification read
      // for facts only says so, and none of its text is adapted
      // a copyrighted paper or book (wave 4) is read for facts only: findings in our own words, at most one short quote
      if (WAVE4.has(e.slug)) assert.match(s.license, /^All rights reserved by the (publisher|author) \(facts only, no text adapted/, `${e.slug}: a copyrighted source is used for facts only`)
      assert.match(s.license, /public domain|not subject to copyright|Open Government Licence v3\.0|^CC BY 4\.0\b|facts only, no text adapted/, `${e.slug}: only public-domain, OGL or CC BY sources`)
      assert.doesNotMatch(s.license, /NC|ND|SA|ShareAlike|NonCommercial/, `${e.slug}: no share-alike or NC/ND source`)
    }
    assert.equal(e.attribution.licenseRead, WAVE4.has(e.slug) ? '2026-12-08' : WAVE3.has(e.slug) ? '2026-12-06' : '2026-12-05')
    assert.ok(e.attribution.excluded.length >= 2, `${e.slug}: what was left out is recorded`)
  }
})

test('rights: every quote is 15 words or fewer and sits beside its source', () => {
  for (const e of CATALOG_DECKS) {
    const quotes = quotesOf(e)
    assert.ok(quotes.length >= 1, e.slug)
    const words = wordsOf(e)
    for (const q of quotes) {
      assert.ok(q.words <= 15, `${e.slug} ${q.id}: "${q.quote}" is ${q.words} words`)
      if (q.id.startsWith('cite-') || q.id.startsWith('l-')) continue
      const region = q.id.split('-').slice(0, 2).join('-')
      const near = words.filter((w) => w.id === q.id || w.id.startsWith(region) || w.id.startsWith(q.id.split('-')[0] + '-'))
      assert.ok(near.some((w) => SOURCE_MARK.test(w.text)), `${e.slug} ${q.id}: the quote names its source nearby`)
    }
  }
})

test('rights: no logos, seals, source figures or victim names; never “NIST course” or “NIST compliant”', () => {
  const VICTIMS = /\b(Okta|Microsoft|Nvidia|NVIDIA|Samsung|T-Mobile|Uber|Rockstar|Cisco|Twilio|Globant|Ubisoft|Vodafone|Electronic Arts|Impresa)\b/
  for (const e of CATALOG_DECKS) {
    const { slate } = built.get(e.slug)
    const all = textsOf(slate).join('\n') + '\n' + e.title + '\n' + e.summary + '\n' + e.description
    assert.doesNotMatch(all, /NIST course|NIST-approved|NIST approved|NIST compliant|makes you .*compliant|certified|\bofficial\b/i, e.slug)
    if (e.slug === 'lapsus-how-a-breach-happens') assert.doesNotMatch(all, VICTIMS, 'victims stay anonymous, as the report keeps them')
    for (const n of slate.nodes) assert.doesNotMatch(String(n.options.shapeRef?.name || ''), /logo|seal|badge|crossmark|fido/i, `${e.slug} ${n.options.id}`)
  }
})

test('copy: US spelling and plain words in what we wrote', () => {
  const UK = /\b(colour|organisation|organise|authorise|authorised|behaviour|centre|licence(?! v3)|favourite|recognise|analyse)\b/i
  for (const e of CATALOG_DECKS) {
    for (const w of wordsOf(e)) {
      // the OGL's own name and the NCSC's are proper nouns
      const text = w.text.replace(/Open Government Licence/g, '').replace(/National Cyber Security Centre/g, '').replace(/open-government-licence/g, '')
      assert.doesNotMatch(text, UK, `${e.slug} ${w.id}: ${w.text}`)
      assert.doesNotMatch(text, /\b[A-Z]{3,} [A-Z]{3,} [A-Z]{3,} [A-Z]{3,}\b/, `${e.slug} ${w.id}: no all-caps placeholder words`)
    }
  }
})

test('passkeys: syncable passkeys are allowed at AAL2 and SHALL NOT be used at AAL3 (NIST SP 800-63B-4)', () => {
  const texts = textsOf(built.get('passkeys-explained').slate).join('\n')
  assert.match(texts, /“syncable authenticators SHALL NOT be used at AAL3”/)
  assert.match(texts, /Allowed at AAL2/)
  assert.match(texts, /passkeys\.dev/)
  const P2 = CATALOG_DECKS.find((e) => e.slug === 'passkeys-explained')
  assert.deepEqual([...P2.attribution.linkOnly], ['https://passkeys.dev'])
})

test('the CSF wheel is one reusable set of notes: a hub and five wedges, each named, coded and drawn with an icon', () => {
  assert.deepEqual(CSF_FUNCTIONS.map((f) => f.code), ['GV', 'ID', 'PR', 'DE', 'RS', 'RC'])
  for (const f of CSF_FUNCTIONS) assert.ok((f.outcome.match(/\S+/g) || []).length <= 15, `${f.code}: the quoted outcome is 15 words or fewer`)
  const wheel = csfWheelOps({ prefix: 'x', cx: 100, cy: 200, radius: 300 })
  assert.equal(Object.keys(wheel.ids.wedges).length, 5)
  assert.equal(Object.keys(wheel.ids.labels).length, 6)
  assert.equal(Object.keys(wheel.ids.icons).length, 6)
  assert.deepEqual(wheel.box, { x: -200, y: -100, width: 600, height: 600 })
  const drawn = applyPlanToJSON({ options: { name: 'w' }, nodes: [] }, { message: 'w', operations: wheel.ops }, { userMessage: 'w', requireMatches: true }).slate
  assert.equal(drawn.nodes.length, wheel.ids.all.length)
  const { d, box } = wedgePath(0, 72, 100, 200)
  assert.match(d, /^M[\d. ]+A.*Z$/)
  assert.ok(box.width > 0 && box.height > 0)
  // the deck uses it, and its two profile wheels share one spot
  assert.ok(WHEEL.ids.all.every((id) => built.get('nist-csf-2-in-10-minutes').slate.nodes.some((n) => n.options.id === id)))
  assert.deepEqual(CURRENT.box, TARGET.box)
  for (const glyph of ['gavel', 'shield', 'siren', 'rewind']) assert.ok(DECK_GLYPHS[glyph], glyph)
})

test('published (owner greenlight 2026-12-06): nothing held, so every server seeds all thirteen, previews and production alike', () => {
  assert.deepEqual([...HELD_CATALOG_DECKS], [])
  for (const env of ['prod', 'production', undefined, 'selfhost', '', 'dev', 'test', 'stage']) {
    assert.deepEqual(seededCatalogDecks(env).map((e) => e.slug), CATALOG_DECKS.map((e) => e.slug), String(env))
  }
  for (const slug of ['web-app-security-risks-2025', 'eleven-design-principles-govuk', 'scrum-guide-in-10-minutes', ...WAVE3, ...WAVE4]) {
    assert.ok(seededCatalogDecks('prod').some((e) => e.slug === slug), `${slug}: published on production`)
  }
})

test('seeded on production: all thirteen published, share-alike ones under CC BY-SA 4.0, and re-seeding changes nothing', async () => {
  const w = world()
  // Restated (3D on by default, 2026-12-25): the 3D talks are seeded beside them where nobody turned 3D off
  const report = await seedCatalogDecks({ ...w, env: 'prod' })
  assert.deepEqual(report.created.toSorted(), SEEDED('prod'))
  assert.deepEqual(report.unpublished, [])
  for (const e of CATALOG_DECKS) {
    const item = await w.items.findOne({ _id: CATALOG_DECK_PREFIX + e.slug })
    assert.equal(item.status, 'published', e.slug)
    assert.equal(item.license, e.license || 'CC-BY-4.0', e.slug)
  }
  assert.equal((await seedCatalogDecks({ ...w, env: 'prod' })).unchanged.length, SEEDED('prod').length)
})

// what a server with nothing set seeds: the decks, and the 3D talks
const SEEDED = (env) => [...CATALOG_DECKS, ...seededTalks(env, true)].map(({ slug }) => CATALOG_DECK_PREFIX + slug).sort()
let n = 0
const world = () => ({ items: libraryCollection(), versions: libraryCollection(), events: libraryCollection(), newId: () => 'e' + ++n, apply: applyPlanToJSON, now: () => Date.parse('2026-12-05T00:00:00Z') })

test('seeded on TEST: thirteen published presentations, each with its slate, deck, license and attribution record', async () => {
  const w = world()
  const report = await seedCatalogDecks({ ...w, env: 'test' })
  assert.deepEqual(report.created.toSorted(), SEEDED('test'))
  for (const e of CATALOG_DECKS) {
    const item = await w.items.findOne({ _id: CATALOG_DECK_PREFIX + e.slug })
    assert.equal(item.kind, 'presentation')
    assert.equal(item.status, 'published')
    assert.equal(item.origin, 'builtin')
    assert.equal(item.license, SHARE_ALIKE.has(e.slug) ? 'CC-BY-SA-4.0' : 'CC-BY-4.0', `${e.slug}: a share-alike adaptation stays CC BY-SA 4.0`)
    assert.equal(item.attribution.text, ATTRIBUTION[e.slug])
    const version = await w.versions.findOne({ itemId: item._id, n: 1 })
    assert.equal(version.content.kind, 'presentation')
    assert.equal(version.content.deck.deck.version, 5)
    // a copy, anywhere (Cloud or a self-hosted install), carries the citation card on the slate itself
    assert.ok(version.content.slate.nodes.some((node) => node.options.text === ATTRIBUTION[e.slug]))
  }
  const again = await seedCatalogDecks({ ...w, env: 'test' })
  assert.equal(again.unchanged.length, SEEDED('test').length, 're-seeding changes nothing')
})

test('a deck a server does not seed (held there): none is seeded, and one published before is unpublished (never deleted)', async () => {
  const w = world()
  await seedCatalogDecks({ ...w, env: 'test' })
  const report = await seedCatalogDecks({ ...w, env: 'prod', decks: [] })
  assert.equal(report.created.length, 0)
  assert.deepEqual(report.unpublished.toSorted(), SEEDED('test'))
  for (const e of CATALOG_DECKS) assert.equal((await w.items.findOne({ _id: CATALOG_DECK_PREFIX + e.slug })).status, 'unpublished')
  const fresh = world()
  const none = await seedCatalogDecks({ ...fresh, env: 'prod', decks: [] })
  assert.deepEqual([none.created, none.unpublished], [[], []])
  assert.equal(fresh.items.docs.length, 0, 'nothing on a production library')
})

test('3D goes on, and off again, on a server whose library is in use: the talks come and go, and nothing people made is touched', async () => {
  const w = world(), was = process.env.SLATEBOX_3D, turn = (on) => { process.env.SLATEBOX_3D = on ? '1' : '0' }
  const talks = seededTalks('prod', true).map(({ slug }) => CATALOG_DECK_PREFIX + slug), people = () => JSON.stringify([w.items.docs, w.versions.docs, w.events.docs].map((docs) => docs.filter((doc) => !String(doc.itemId ?? doc._id).startsWith(CATALOG_DECK_PREFIX))))
  assert.ok(talks.length > 0)
  try {
    turn(false)
    assert.equal((await seedCatalogDecks({ ...w, env: 'prod' })).created.length, CATALOG_DECKS.length)
    // a person's published presentation, one waiting for review, and one whose address a talk wants
    const own = { kind: 'presentation', origin: 'community', authorId: 'u1', title: 'Ours', counts: { copies: 4, adds: 0, branches: 1 } }, taken = talks[1].slice(CATALOG_DECK_PREFIX.length)
    for (const doc of [{ _id: 'p1', slug: 'ours', status: 'published', publishedVersion: 1 }, { _id: 'p2', slug: 'ours-2', status: 'submitted' }, { _id: 'p3', slug: taken, status: 'published', publishedVersion: 1 }]) await w.items.insertOne({ ...own, ...doc })
    await w.versions.insertOne({ _id: 'p1:1', itemId: 'p1', n: 1, content: { kind: 'presentation' } })
    const before = people()
    assert.equal(JSON.parse(before).flat().length, 4)

    turn(true)
    const on = await seedCatalogDecks({ ...w, env: 'prod' })
    assert.deepEqual([on.created, on.skipped, on.unpublished], [talks.filter((id) => id !== talks[1]), [talks[1]], []])
    // (Slatebox's flat decks get a version of their own: where 3D is on, a published copy keeps its drawings: playerSlateCopy)
    assert.deepEqual(on.updated, CATALOG_DECKS.map(({ slug }) => CATALOG_DECK_PREFIX + slug))
    assert.equal(people(), before)
    const twice = await seedCatalogDecks({ ...w, env: 'prod' })
    assert.deepEqual([twice.created, twice.updated, twice.unpublished], [[], [], []], 'once')
    // people use one: its counts are theirs, not the seed's
    await w.items.updateOne({ _id: talks[0] }, { $set: { counts: { copies: 3, adds: 0, branches: 0 } } })

    turn(false)
    assert.deepEqual((await seedCatalogDecks({ ...w, env: 'prod' })).unpublished.sort(), [...on.created].sort())
    assert.equal(people(), before)
    assert.ok(w.events.docs.filter(({ type, itemId }) => type === 'unpublished' && talks.includes(itemId)).every(({ message }) => message === '3D is turned off on this server.'))

    turn(true)
    assert.deepEqual((await seedCatalogDecks({ ...w, env: 'prod' })).updated.filter((id) => talks.includes(id)), on.created)
    const back = await w.items.findOne({ _id: talks[0] })
    assert.deepEqual([back.status, back.versionCount, back.counts.copies], ['published', 1, 3])
    assert.equal(people(), before)
  } finally { if (was === undefined) delete process.env.SLATEBOX_3D; else process.env.SLATEBOX_3D = was }
})

test('the showcase seed and the catalog decks leave each other alone', async () => {
  const w = world()
  await seedCatalogDecks({ ...w, env: 'test' })
  const shown = await seedShowcase(w)
  assert.ok(shown.unpublished.every((id) => id.startsWith(SHOWCASE_PREFIX)), 'the showcase unpublishes only its own')
  for (const e of CATALOG_DECKS) assert.equal((await w.items.findOne({ _id: CATALOG_DECK_PREFIX + e.slug })).status, 'published')
  const decks = await seedCatalogDecks({ ...w, env: 'test' })
  assert.deepEqual(decks.unpublished, [])
  assert.equal((await w.items.find({ origin: 'builtin', kind: 'presentation', status: 'published' }).toArray()).filter((i) => i._id.startsWith(SHOWCASE_PREFIX)).length, showcasePresentations.length)
})

test('the library content is the published presentation shape: the deck plays the slate it is stored with', () => {
  const e = CATALOG_DECKS[0]
  const content = catalogDeckContent(e, applyPlanToJSON)
  assert.equal(content.deck.name, e.title)
  assert.equal(content.deck.viewpoints.length, content.deck.deck.steps.length)
  assert.ok(content.deck.slateJSON)
})

test('a phone frames a step’s phone box; a wide screen, and an export, frame the step', () => {
  const step = { box: { x: 0, y: 0, width: 3000, height: 1000 }, camera: { fill: 0.86, roll: 4 }, phone: { box: { x: 0, y: 0, width: 600, height: 900 }, fill: 0.94 } }
  assert.deepEqual(stepForScreen(step, { w: 390, h: 844 }).box, step.phone.box)
  assert.equal(stepForScreen(step, { w: 390, h: 844 }).camera.roll, 0)
  assert.equal(stepForScreen(step, { w: 1440, h: 900 }), step)
  assert.equal(stepForScreen(step, { w: 500, h: 400 }), step, 'a small landscape window is not a phone')
  assert.equal(stepForScreen(step), step, 'no screen (an export): the wide frame')
  const plain = { box: step.box, camera: step.camera }
  assert.equal(stepForScreen(plain, { w: 390, h: 844 }), plain)
  assert.deepEqual(stepTarget(stepForScreen(step, { w: 390, h: 844 })).bbox, step.phone.box)
})

test('facts stay as the sources word them (the review of 2026-12-05 against the source documents)', () => {
  const p1 = textsOf(built.get('lapsus-how-a-breach-happens').slate).join('\n')
  // CSRB p. 14: the FBI found no evidence of payment but has not ruled it out; other experts saw some pay
  assert.match(p1, /has not ruled it out/)
  assert.match(p1, /Other experts saw some pay/)
  // CSRB p. 8: the group offered (advertised) up to USD 20,000 a week; it does not say insiders were paid
  assert.doesNotMatch(p1 + CATALOG_DECKS[0].steps.map((s) => s.narrative).join('\n'), /paid insiders/i)
  // CSRB p. v: BPOs should adhere to similar standards, not the same ones
  assert.doesNotMatch(p1, /same standards/)
  // CSWP 29 Table 2: Tier 2 practices "may not be established as organization-wide policy"
  const p3 = textsOf(built.get('nist-csf-2-in-10-minutes').slate).join('\n')
  assert.match(p3, /may not be policy across the organization/)
  assert.doesNotMatch(p3, /not yet policy/)
})

test('a phone can read the citation card: every deck frames its attribution words, at most 1400 units wide', () => {
  for (const e of CATALOG_DECKS) {
    const { slate, deck } = built.get(e.slug)
    const card = slate.nodes.find((n) => n.options.text === ATTRIBUTION[e.slug])
    assert.ok(card, e.slug)
    const step = deck.steps.find((s) => s.lit !== 'all' && s.lit.includes(String(card.options.id)))
    assert.ok(step?.phone, `${e.slug}: the citation step names a phone frame`)
    assert.ok(step.phone.box.width <= 1400 + 48, `${e.slug}: the phone frame is ${step.phone.box.width} wide`)
    assert.ok(card.options.width <= 1400, `${e.slug}: the attribution is set on a narrow card (${card.options.width})`)
  }
})

test('share-alike: a CC BY-SA deck says so on its citation card and its listing, links the license and adds no restriction', () => {
  for (const e of CATALOG_DECKS) {
    const { slate } = built.get(e.slug)
    const texts = textsOf(slate).join('\n')
    if (!SHARE_ALIKE.has(e.slug)) {
      assert.ok(!e.license || e.license === 'CC-BY-4.0', `${e.slug}: not share-alike, the library's CC BY 4.0`)
      continue
    }
    assert.equal(e.license, 'CC-BY-SA-4.0')
    assert.equal(e.attribution.license, 'CC BY-SA 4.0')
    assert.match(texts, /creativecommons\.org\/licenses\/by-sa\/4\.0/, `${e.slug}: the card links the license`)
    assert.match(texts, /adaptations stay CC BY-SA 4\.0/, `${e.slug}: the card says forks stay CC BY-SA`)
    assert.match(e.summary, /CC BY-SA 4\.0/, `${e.slug}: the listing summary names the license`)
    assert.match(e.description, /licensed CC BY-SA 4\.0/, `${e.slug}: the listing description names the license`)
    assert.doesNotMatch(texts + e.description, /all rights reserved|no copying|do not copy|may not be copied|non-?commercial/i, `${e.slug}: no extra restriction on a BY-SA slate`)
  }
})

test('trademarks and marks: no OWASP in the title, the word mark with ® on the slate; no Scrum certification words; no GOV.UK crown or typeface', () => {
  const p4 = CATALOG_DECKS.find((e) => e.slug === 'web-app-security-risks-2025')
  assert.doesNotMatch(p4.title + ' ' + p4.slug, /owasp/i, 'the OWASP name stays out of the title (trademark rules)')
  const p4texts = textsOf(built.get(p4.slug).slate)
  for (const t of p4texts.filter((text) => text !== ATTRIBUTION[p4.slug])) {
    // (the plan's attribution is word for word, its own legend included)
    // the word mark as an adjective with ®, or in the owner's own names (the OWASP Top 10 Team, the OWASP Foundation)
    for (const m of t.matchAll(/OWASP(?!®| Top 10 Team| Foundation|\/Top10)/g)) assert.fail(`P4: "OWASP" without ® in: ${t.slice(Math.max(0, m.index - 20), m.index + 30)}`)
  }
  const p7 = CATALOG_DECKS.find((e) => e.slug === 'scrum-guide-in-10-minutes')
  const p7all = textsOf(built.get(p7.slug).slate).join('\n') + p7.title + p7.summary + p7.description
  assert.doesNotMatch(p7all, /Professional Scrum|\bPSM\b|\bPSPO\b|certif/i, 'P7: no other party’s Scrum marks or certification words')
  assert.match(p7all, /Slatebox tips/, 'P7: our own tips are labeled as ours')
  const p6 = built.get('eleven-design-principles-govuk').slate
  for (const n of p6.nodes) {
    assert.doesNotMatch(String(n.options.fontFamily || ''), /Transport/i, 'P6: never the GDS Transport typeface')
    assert.doesNotMatch(String(n.options.shapeRef?.name || ''), /crown|logo/i, 'P6: no crown or logo')
  }
})

test('wave 2 facts stay as the sources word them (read 2026-12-05)', async () => {
  const { RISKS, MOVES_2021 } = await import('../web/app/imports/api/common/library-decks/p4-top10.mjs')
  // Top 10:2025: the ten in order, and the moves the Introduction describes
  assert.deepEqual(RISKS.map((r) => `${r.code} ${r.name}`), ['A01 Broken Access Control', 'A02 Security Misconfiguration', 'A03 Software Supply Chain Failures', 'A04 Cryptographic Failures', 'A05 Injection', 'A06 Insecure Design', 'A07 Authentication Failures', 'A08 Software or Data Integrity Failures', 'A09 Security Logging and Alerting Failures', 'A10 Mishandling of Exceptional Conditions'])
  assert.deepEqual(Object.fromEntries(MOVES_2021.map((m) => [m.code, m.to])), { A01: 'A01', A02: 'A04', A03: 'A05', A04: 'A06', A05: 'A02', A06: 'A03', A07: 'A07', A08: 'A08', A09: 'A09', A10: 'A01' })
  const p4 = textsOf(built.get('web-app-security-risks-2025').slate).join('\n')
  assert.match(p4, /over 2\.8 million applications/)
  assert.match(p4, /Exactly half of the community survey ranked it #1/)
  // GOV.UK: the page's eleven, in its order, in its own words
  const { PRINCIPLES } = await import('../web/app/imports/api/common/library-decks/p6-govuk.mjs')
  assert.deepEqual(PRINCIPLES.map((p) => p.name), ['Start with user needs', 'Do less', 'Design with data', 'Do the hard work to make it simple', 'Iterate. Then iterate again', 'This is for everyone', 'Understand context', 'Build digital services, not websites', 'Be consistent, not uniform', 'Make things open: it makes things better', 'Minimise environmental impact'])
  // the Scrum Guide 2020: timeboxes for a one-month Sprint, and the three commitments
  const p7 = textsOf(built.get('scrum-guide-in-10-minutes').slate).join('\n')
  for (const fact of ['Up to 8 hours', '15 minutes', 'Up to 4 hours', 'Up to 3 hours', 'commitment: Product Goal', 'commitment: Sprint Goal', 'commitment: Definition of Done', 'one month or less', 'Only the Product Owner can cancel it']) assert.ok(p7.includes(fact), `P7: ${fact}`)
  assert.match(p7, /“The Product Owner is one person, not a committee\.”/)
})

test('waves 2 and 3 read at 1440: every step but the opening overview sets its lit words at 12.5px or more on a 1440x900 screen', () => {
  // the camera fills `fill` of the screen left once the caption (70) and the bar (64) are kept clear (stepTarget)
  const scaleAt = (box, fill, w, h) => Math.min((w * fill) / box.width, ((h - 134) * fill) / box.height)
  const inside = (o, f) => o.xPos >= f.x - 1 && o.yPos >= f.y - 1 && o.xPos + o.width <= f.x + f.width + 1 && o.yPos + o.height <= f.y + f.height + 1
  for (const slug of ['web-app-security-risks-2025', 'eleven-design-principles-govuk', 'scrum-guide-in-10-minutes', ...WAVE3]) {
    const { slate, deck } = built.get(slug)
    const nodes = new Map(slate.nodes.map((n) => [String(n.options.id), n.options]))
    for (const s of deck.steps.filter((step) => step.move !== 'overview')) {
      const lit = s.lit === 'all' ? [...nodes.keys()] : s.lit
      const words = lit.map((id) => nodes.get(id)).filter((o) => o && String(o.text || '').trim() && inside(o, s.box))
      assert.ok(words.length, `${slug} ${s.id}: words in frame`)
      const px = Math.min(...words.map((o) => Number(o.fontSize))) * scaleAt(s.box, s.camera.fill, 1440, 900)
      assert.ok(px >= 12.5, `${slug} ${s.id}: the smallest words read at ${px.toFixed(1)}px`)
    }
  }
})

test('wave 3: the LLM app risks keep the OWASP® name out of the title and wear the ® on the slate; no certification words', () => {
  const p9 = CATALOG_DECKS.find((e) => e.slug === 'llm-app-security-risks-2025')
  assert.doesNotMatch(p9.title + ' ' + p9.slug, /owasp/i, 'the OWASP name stays out of the title (trademark rules)')
  for (const t of textsOf(built.get(p9.slug).slate).filter((text) => text !== ATTRIBUTION[p9.slug])) {
    for (const m of t.matchAll(/OWASP(?!®| GenAI Security Project| Foundation)/g)) assert.fail(`P9: "OWASP" without ® in: ${t.slice(Math.max(0, m.index - 20), m.index + 30)}`)
  }
  for (const e of CATALOG_DECKS.filter((entry) => WAVE3.has(entry.slug))) {
    const all = textsOf(built.get(e.slug).slate).join('\n') + e.title + e.summary + e.description
    assert.doesNotMatch(all, /certif|\bofficial\b/i, e.slug)
  }
})

test('wave 3 facts stay as the sources word them (read 2026-12-06)', async () => {
  const { LLM_RISKS } = await import('../web/app/imports/api/common/library-decks/p9-llm-top10.mjs')
  assert.deepEqual(LLM_RISKS.map((r) => `${r.code} ${r.name}`), ['LLM01 Prompt Injection', 'LLM02 Sensitive Information Disclosure', 'LLM03 Supply Chain', 'LLM04 Data and Model Poisoning', 'LLM05 Improper Output Handling', 'LLM06 Excessive Agency', 'LLM07 System Prompt Leakage', 'LLM08 Vector and Embedding Weaknesses', 'LLM09 Misinformation', 'LLM10 Unbounded Consumption'])
  assert.match(textsOf(built.get('llm-app-security-risks-2025').slate).join('\n'), /“excessive functionality”, “excessive permissions”, “excessive autonomy”/)
  // MCP 2026-07-28: three server features; discovery, listing and calling; the host asks before a tool runs; stateless
  const { PRIMITIVES, FLOW } = await import('../web/app/imports/api/common/library-decks/p8-mcp.mjs')
  assert.deepEqual(PRIMITIVES.map((p) => p.name), ['Tools', 'Resources', 'Prompts'])
  assert.deepEqual(FLOW.map((f) => f.code).filter((c) => /^[a-z]+\/[a-z]+$/.test(c)), ['server/discover', 'tools/list', 'tools/call'])
  const p8 = textsOf(built.get('mcp-in-10-minutes').slate).join('\n')
  assert.match(p8, /“Think of MCP like a USB-C port for AI applications\.”/)
  assert.match(p8, /stateless/)
  assert.match(p8, /asks before any tool runs/)
  // SP 800-207: seven tenets; CISA ZTMM 2.0: five pillars, three cross-cutting capabilities, four stages
  const { TENETS, PILLARS, CROSS_CUTTING, STAGES } = await import('../web/app/imports/api/common/library-decks/p11-zero-trust.mjs')
  assert.equal(TENETS.length, 7)
  assert.deepEqual([...PILLARS], ['Identity', 'Devices', 'Networks', 'Applications and Workloads', 'Data'])
  assert.deepEqual([...CROSS_CUTTING], ['Visibility and Analytics', 'Automation and Orchestration', 'Governance'])
  assert.deepEqual(STAGES.map((s) => s.name), ['Traditional', 'Initial', 'Advanced', 'Optimal'])
  // SP 800-61 Rev. 3: the abstract's words; the example incident is labeled made up and the practice as ours
  const p10 = textsOf(built.get('running-a-blameless-postmortem').slate).join('\n')
  assert.match(p10, /“reduce the number and impact of incidents that occur”/)
  assert.match(p10, /made up for this presentation/)
  assert.match(p10, /Slatebox practice/)
  const P10 = CATALOG_DECKS.find((e) => e.slug === 'running-a-blameless-postmortem')
  assert.deepEqual([...P10.attribution.linkOnly], ['https://sre.google/sre-book/postmortem-culture/'], 'the CC BY-NC-ND SRE book is linked, never adapted')
})

test('wave 4 facts stay as the sources report them (read 2026-12-08)', async () => {
  const { RESULTS, RATINGS } = await import('../web/app/imports/api/common/library-decks/p12-retrieval.mjs')
  const { STRATEGIES, HINGE } = await import('../web/app/imports/api/common/library-decks/p13-formative.mjs')
  const { PHASES, HOUR } = await import('../web/app/imports/api/common/library-decks/p14-retro.mjs')
  // Roediger and Karpicke (2006), experiment 2: 5 minutes SSSS 83%, STTT 71%; 1 week SSSS 40%, STTT 61%; read 14.2 against 3.4 times
  assert.deepEqual([RESULTS.soon.reread, RESULTS.soon.recall, RESULTS.week.reread, RESULTS.week.recall], [83, 71, 40, 61])
  assert.deepEqual([RESULTS.readings.reread, RESULTS.readings.recall], [14.2, 3.4])
  const retrieval = textsOf(built.get('retrieval-practice-in-10-minutes').slate).join('\n')
  for (const said of ['61%', '40%', '83%', '71%', '14.2', '3.4', 'by 21 points']) assert.ok(retrieval.includes(said), said)
  // Dunlosky et al. (2013): two techniques rated high, three moderate, five low; rereading low
  assert.deepEqual(RATINGS.map((r) => r.items.length), [2, 3, 5])
  assert.deepEqual(RATINGS[0].items, ['Practice testing', 'Distributed practice'])
  assert.ok(RATINGS[2].items.includes('Rereading') && RATINGS[2].items.includes('Highlighting and underlining'))
  // five strategies; the hinge question has one right answer and each wrong one names a misconception
  assert.equal(STRATEGIES.length, 5)
  assert.deepEqual(HINGE.filter((h) => h.right).map((h) => h.value), ['0.75'])
  assert.ok(Math.max(...HINGE.map((h) => Number(h.value))) === 0.75, 'the right answer is the largest')
  assert.ok(HINGE.filter((h) => !h.right).every((h) => h.why.length > 10))
  // each wrong rule lands on its own wrong letter (a hinge question is only diagnostic if they do)
  const places = (v) => v.split('.')[1]
  const pick = (score) => HINGE.reduce((best, h) => (score(h) > score(best) ? h : best))
  const byRule = [pick((h) => Number(places(h.value))), pick((h) => -places(h.value).length), pick((h) => Math.max(...places(h.value).split('').map(Number)))]
  assert.ok(byRule.every((h) => !h.right), 'longer-is-larger, shorter-is-larger and biggest-digit all pick a wrong answer')
  assert.equal(new Set(byRule.map((h) => h.key)).size, 3, 'and each picks a different one')
  // experiment 2 had 180 students; study periods were 5 minutes and tests 10, so the deck never says "the same 20 minutes"
  assert.match(retrieval, /180 college students/)
  assert.doesNotMatch(retrieval, /120 (college )?students|20 minutes/)
  const formative = textsOf(built.get('formative-assessment-in-10-minutes').slate).join('\n')
  assert.match(formative, /0\.4 to 0\.7/)
  assert.match(formative, /About 0\.2/)
  // Derby and Larsen's five phases, in order; the hour adds up
  assert.deepEqual(PHASES.map((p) => p.name), ['Set the stage', 'Gather data', 'Generate insights', 'Decide what to do', 'Close'])
  assert.equal(HOUR.reduce((sum, h) => sum + h.minutes, 0), 60)
  assert.match(textsOf(built.get('running-a-team-retrospective').slate).join('\n'), /“everyone did the best job they could, given what they knew at the time”/)
  // a question for the room on each teaching deck (the "Your turn" or hinge step a presenter can turn into a phone poll)
  assert.match(retrieval, /Your turn/)
  assert.match(formative, /Which number is the largest\?/)
})
