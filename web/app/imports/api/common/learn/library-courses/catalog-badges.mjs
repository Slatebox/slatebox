// The badge standards (badge-standards.md: alignment, basedOn, language) of the catalog's incident response courses
// (2026-12-05: Incident response for teams, Ransomware tabletop), by slug. Kept beside the entries, not in them, so they
// never make a new course version. The Open Badges 3.0 branch (fix/ob3-standards) adds library-courses/badges.mjs with
// LIBRARY_COURSE_BADGES, which certify reads by the course's library item: once it lands, spread these into it.
// Only what the courses really teach, with codes and names copied from NIST SP 800-61r3's CSF 2.0 Community Profile
// tables; an alignment says what the course teaches ("relevant to"), never who approves it.
const US_GOV_PUBLIC_DOMAIN = 'public domain (a work of the US government)'
const CSF = 'NIST Cybersecurity Framework 2.0'
const CSF_URL = 'https://www.nist.gov/cyberframework'
const NIST_LICENSE = 'https://www.nist.gov/open/copyright-fair-use-and-licensing-statements-srd-data-software-and-technical-series-publications'

const csf = (targetCode, targetName, targetDescription) => Object.freeze({ targetFramework: CSF, targetCode, targetName, targetUrl: CSF_URL, targetDescription })
const SP_800_61R3 = Object.freeze({ title: 'NIST SP 800-61 Rev. 3, Incident Response Recommendations and Considerations for Cybersecurity Risk Management', author: 'National Institute of Standards and Technology', url: 'https://doi.org/10.6028/NIST.SP.800-61r3', license: US_GOV_PUBLIC_DOMAIN, licenseUrl: NIST_LICENSE })


// Badge standards and rights records of the first catalog courses (catalog plan 2026-12-05: E1 AI literacy at work,
// C-A1 Git for teams), by slug. Kept beside the entries, not in them (like LIBRARY_COURSE_CATALOG), so a change here
// never makes a new course version or a held walk.
//
// CATALOG_COURSE_BADGES has the shape of LIBRARY_COURSE_BADGES on fix/ob3-standards (library-courses/badges.mjs,
// badge-standards.md): when that branch lands, spread it in (`...CATALOG_COURSE_BADGES`) and the certificate of each
// course reads its alignment, basedOn and language. An alignment says what the course teaches ("relevant to"), never
// that a body approves it; basedOn is the openly licensed material the course was adapted from.
//
// CATALOG_COURSE_RIGHTS is the attribution record the rights rules ask every library item to keep (presentations and
// open courseware plan, section 3): the source and license addresses, the day the license was read and by whom, any
// mismatch noticed, and what was left out. It travels with a copy (library everywhere: cloud and self-host).

const EUR_LEX_REUSE = 'EUR-Lex reuse policy (Commission Decision 2011/833/EU)'
const EUR_LEX_NOTICE = 'https://eur-lex.europa.eu/content/legal-notice/legal-notice.html'
const CC_BY_4 = 'CC BY 4.0'
const CC_BY_4_URL = 'https://creativecommons.org/licenses/by/4.0/'
const FTC_POLICY = 'https://www.ftc.gov/policy-notices/website-policy'
// a Cybersecurity Framework 2.0 category, its code and name copied from NIST CSWP 29's core (Appendix A), with what the
// course teaches (the constants above are shared with the incident response courses)
const csfTaught = (targetCode, targetName, teaches) => Object.freeze({ targetFramework: CSF, targetCode, targetName, targetUrl: CSF_URL, targetDescription: `Relevant to ${targetCode} ${targetName}: ${teaches} A training record, not a statement of conformance.` })
const TMM_AUTHOR = 'Threat Modeling Manifesto working group'
const TMC_AUTHOR = 'Threat Modeling Capabilities working group'

export const CATALOG_COURSE_BADGES = Object.freeze({
  'incident-response': Object.freeze({
    language: 'en-US',
    alignment: Object.freeze([
      csf('RS.MA', 'Incident Management', 'Responses to detected cybersecurity incidents are managed.'),
      csf('RS.MI', 'Incident Mitigation', 'Activities are performed to prevent expansion of an event and mitigate its effects.'),
      csf('RS.CO', 'Incident Response Reporting and Communication', 'Response activities are coordinated with internal and external stakeholders, as required by laws, regulations, or policies.'),
      csf('RC.RP', 'Incident Recovery Plan Execution', 'Restoration activities are performed to ensure operational availability of systems and services affected by cybersecurity incidents.'),
    ]),
    basedOn: Object.freeze([SP_800_61R3]),
  }),
  'ransomware-tabletop': Object.freeze({
    language: 'en-US',
    alignment: Object.freeze([
      csf('ID.IM-02', 'Improvements are identified from security tests and exercises', 'Improvements are identified from security tests and exercises, including those done in coordination with suppliers and relevant third parties.'),
      csf('RS.MI', 'Incident Mitigation', 'Activities are performed to prevent expansion of an event and mitigate its effects.'),
      csf('RC.RP', 'Incident Recovery Plan Execution', 'Restoration activities are performed to ensure operational availability of systems and services affected by cybersecurity incidents.'),
    ]),
    basedOn: Object.freeze([SP_800_61R3]),
  }),
  'ai-literacy-at-work': Object.freeze({
    language: 'en-US',
    alignment: Object.freeze([
      Object.freeze({
        targetFramework: 'EU AI Act (Regulation (EU) 2024/1689)',
        targetCode: 'Article 4',
        targetName: 'AI literacy',
        targetUrl: 'https://eur-lex.europa.eu/eli/reg/2024/1689/oj',
        targetDescription: 'Relevant to Article 4 (as amended in 2026): measures by providers and deployers of AI systems to support their staff\'s AI literacy. A training record, not a statement of compliance.',
      }),
    ]),
    basedOn: Object.freeze([
      Object.freeze({ title: 'Regulation (EU) 2024/1689 (Artificial Intelligence Act) as amended by Regulation (EU) 2026/1744, Article 4 and related articles', author: 'European Union', url: 'https://eur-lex.europa.eu/eli/reg/2024/1689/2026-07-27/eng', license: EUR_LEX_REUSE, licenseUrl: EUR_LEX_NOTICE }),
    ]),
  }),
  'git-for-teams': Object.freeze({
    language: 'en-US',
    // no alignment: neither source names a skills framework, and none is borrowed for standing
    basedOn: Object.freeze([
      Object.freeze({ title: 'Version Control with Git', author: 'The Carpentries', url: 'https://swcarpentry.github.io/git-novice/', license: CC_BY_4, licenseUrl: CC_BY_4_URL }),
      Object.freeze({ title: 'GitHub Docs: branches, pull requests and reviews', author: 'GitHub, Inc.', url: 'https://docs.github.com/en/pull-requests', license: CC_BY_4, licenseUrl: CC_BY_4_URL }),
    ]),
  }),
  // the second wave (catalog plan 2026-12-05: B1, G1)
  'secure-your-startup': Object.freeze({
    language: 'en-US',
    // only the categories the course teaches, each named by the FTC page it is built on
    alignment: Object.freeze([
      csfTaught('GV.OC', 'Organizational Context', 'knowing the company\'s legal, regulatory and contractual cybersecurity requirements.'),
      csfTaught('GV.SC', 'Cybersecurity Supply Chain Risk Management', 'assessing suppliers before formal relationships.'),
      csfTaught('ID.AM', 'Asset Management', 'keeping an inventory of hardware, software, data and services.'),
      csfTaught('PR.AA', 'Identity Management, Authentication, and Access Control', 'multi-factor authentication and need-to-know access.'),
      csfTaught('PR.DS', 'Data Security', 'encryption and backups kept off the network.'),
      csfTaught('RS.MA', 'Incident Management', 'incident response plans written in advance and tested, and the first moves in a ransomware attack.'),
      csfTaught('RC.RP', 'Incident Recovery Plan Execution', 'restoring operations and feeding lessons learned back into the plan.'),
    ]),
    basedOn: Object.freeze([
      Object.freeze({ title: 'Cybersecurity for Small Business (September 2025)', author: 'United States Federal Trade Commission', url: 'https://www.ftc.gov/business-guidance/small-businesses/cybersecurity', license: US_GOV_PUBLIC_DOMAIN, licenseUrl: FTC_POLICY }),
      Object.freeze({ title: 'The NIST Cybersecurity Framework (CSF) 2.0, NIST CSWP 29', author: 'National Institute of Standards and Technology', url: 'https://doi.org/10.6028/NIST.CSWP.29', license: US_GOV_PUBLIC_DOMAIN, licenseUrl: NIST_LICENSE }),
    ]),
  }),
  'threat-modeling-as-a-team': Object.freeze({
    language: 'en-US',
    // no alignment: neither source names a framework the course teaches to, and none is borrowed for standing
    basedOn: Object.freeze([
      Object.freeze({ title: 'Threat Modeling Manifesto', author: TMM_AUTHOR, url: 'https://www.threatmodelingmanifesto.org/', license: CC_BY_4, licenseUrl: CC_BY_4_URL }),
      Object.freeze({ title: 'Threat Modeling Capabilities', author: TMC_AUTHOR, url: 'https://www.threatmodelingmanifesto.org/capabilities/', license: CC_BY_4, licenseUrl: CC_BY_4_URL }),
    ]),
  }),
})

export const CATALOG_COURSE_RIGHTS = Object.freeze({
  'ai-literacy-at-work': Object.freeze({
    courseLicense: CC_BY_4,
    sources: Object.freeze([
      Object.freeze({
        what: 'Regulation (EU) 2024/1689 as amended by Regulation (EU) 2026/1744, Articles 3, 4, 5, 14, 26, 50, 99 and 113, and Annex III (English consolidated text of 27 July 2026)',
        url: 'https://eur-lex.europa.eu/eli/reg/2024/1689/2026-07-27/eng',
        license: EUR_LEX_REUSE,
        licenseUrl: EUR_LEX_NOTICE,
        attribution: 'Article 4, Regulation (EU) 2024/1689 (as amended by Regulation (EU) 2026/1744), © European Union, https://eur-lex.europa.eu. Only the Official Journal text is authentic.',
        licenseReadAt: '2026-12-05',
        readBy: 'Slatebox course build (agent), from the EUR-Lex legal notice',
      }),
    ]),
    mismatches: Object.freeze([
      'NIST AI 100-1 (AI RMF 1.0), named in the plan, was read first: its PDF front matter states no copyright or public domain line, and its Figure 2 is adapted from the OECD. Nothing in this course is drawn from it.',
      'The first build (2026-12-05) cited the 2024 Official Journal text. Regulation (EU) 2026/1744 has since replaced Article 4 (measures that support AI literacy, no guaranteed level) and moved the Annex III high-risk date to 2 December 2027, so the course cites the EUR-Lex consolidated text of 27 July 2026.',
    ]),
    excluded: Object.freeze(['The EU emblem and any EUR-Lex or institution logo', 'NIST AI 100-1 text and figures']),
  }),
  'git-for-teams': Object.freeze({
    courseLicense: CC_BY_4,
    sources: Object.freeze([
      Object.freeze({
        what: 'Software Carpentry, Version Control with Git: episodes 1, 4, 5, 7, 8 and 9',
        url: 'https://swcarpentry.github.io/git-novice/',
        license: CC_BY_4,
        licenseUrl: 'https://swcarpentry.github.io/git-novice/LICENSE.html',
        attribution: 'Derived from \'Version Control with Git\', Copyright (c) The Carpentries (https://carpentries.org), CC BY 4.0. Changes: restructured as an interactive Slatebox course with new visuals and checks. Not endorsed by The Carpentries.',
        licenseReadAt: '2026-12-05',
        readBy: 'Slatebox course build (agent), from the lesson\'s LICENSE page',
      }),
      Object.freeze({
        what: 'GitHub Docs: About branches, About pull requests, About pull request reviews',
        url: 'https://docs.github.com/en/pull-requests',
        license: CC_BY_4,
        licenseUrl: 'https://github.com/github/docs#license',
        attribution: 'Includes material adapted from GitHub Docs, © GitHub, Inc., CC BY 4.0. Changes: summarized and restructured with new visuals and checks. Not endorsed by GitHub.',
        licenseReadAt: '2026-12-05',
        readBy: 'Slatebox course build (agent), from the github/docs README and LICENSE',
      }),
    ]),
    mismatches: Object.freeze([]),
    excluded: Object.freeze(['The PhD Comics cartoon in the Carpentries lesson (a third-party work)', 'The Carpentries, Software Carpentry and GitHub names in titles or the badge name, and their logos']),
  }),
  'secure-your-startup': Object.freeze({
    courseLicense: CC_BY_4,
    sources: Object.freeze([
      Object.freeze({
        what: 'FTC, Cybersecurity for Small Business (September 2025): Cybersecurity Basics, The NIST Cybersecurity Framework, Email Authentication, Hiring a Web Host, Cyber Insurance and Common Cyberattacks (ransomware)',
        url: 'https://www.ftc.gov/business-guidance/small-businesses/cybersecurity',
        license: 'Public domain in the US (a work of the US government)',
        licenseUrl: FTC_POLICY,
        attribution: 'Source: United States Federal Trade Commission, www.ftc.gov. Portions adapted from U.S. Federal Trade Commission materials, which are not subject to copyright in the United States. Not endorsed by the FTC.',
        licenseReadAt: '2026-12-05',
        readBy: 'Slatebox course build (agent), from the FTC website policy ("Copyright Permission"), read through a reader proxy because ftc.gov answers 404 to automated fetches',
      }),
      Object.freeze({
        what: 'NIST CSWP 29, The NIST Cybersecurity Framework (CSF) 2.0 (26 February 2024): the wheel, Govern at its center, concurrent Functions, outcomes not prescriptions; category codes for the badge',
        url: 'https://doi.org/10.6028/NIST.CSWP.29',
        license: 'Not subject to copyright in the US; NIST grants a worldwide right to derivative works',
        licenseUrl: NIST_LICENSE,
        attribution: 'NIST Cybersecurity Framework content summarized from National Institute of Standards and Technology (2024), The NIST Cybersecurity Framework (CSF) 2.0, NIST Cybersecurity White Paper 29. Republished courtesy of the National Institute of Standards and Technology.',
        licenseReadAt: '2026-12-05',
        readBy: 'Slatebox course build (agent), from nist.gov/open/license',
      }),
    ]),
    mismatches: Object.freeze([
      'ftc.gov answers 404 to automated clients, the app\'s source verifier included: all 78 FTC facts, artifacts and quotes were matched against the page text a reader proxy returned (page dated September 2025), not live in the verifier. The plan\'s policy address (site-information/website-policy) now lands on policy-notices/website-policy.',
      'The plan\'s "cost of ransomware for a 20-person company" estimate has no figure on either source, so it is not taught: the ransomware part uses a prediction and a pipeline built on the FTC text instead.',
      'The plan\'s reuse of the library\'s Cybersecurity Framework wheel (catalog/decks P3) is not on this branch\'s base; the course describes the wheel in words and the deck stays the visual.',
    ]),
    excluded: Object.freeze(['The FTC seal and every agency logo', 'The FTC page\'s photos and graphics (possibly third-party)', 'NIST\'s Figure 2 (the wheel) and every NIST figure', 'The third-party company names the FTC page mentions']),
  }),
  'threat-modeling-as-a-team': Object.freeze({
    courseLicense: CC_BY_4,
    sources: Object.freeze([
      Object.freeze({
        what: 'Threat Modeling Manifesto: what threat modeling is, the four key questions, values, principles, patterns and anti-patterns',
        url: 'https://www.threatmodelingmanifesto.org/',
        license: CC_BY_4,
        licenseUrl: CC_BY_4_URL,
        attribution: 'Adapted from the Threat Modeling Manifesto by the Threat Modeling Manifesto Working Group (full author list in the course credits), https://www.threatmodelingmanifesto.org/, CC BY 4.0. Changes: summarized and restructured as an interactive Slatebox course with new visuals, checks and a live team session.',
        licenseReadAt: '2026-12-05',
        readBy: 'Slatebox course build (agent), from the page\'s own license line',
      }),
      Object.freeze({
        what: 'Threat Modeling Capabilities: shared responsibility, active collaboration, continuous changes, change control, definition of done, the seven process areas',
        url: 'https://www.threatmodelingmanifesto.org/capabilities/',
        license: CC_BY_4,
        licenseUrl: CC_BY_4_URL,
        attribution: 'Adapted from Threat Modeling Capabilities by the Threat Modeling Capabilities working group (full author list in the course credits), https://www.threatmodelingmanifesto.org/capabilities/, CC BY 4.0. Changes: a few capabilities summarized as a lesson with a check.',
        licenseReadAt: '2026-12-05',
        readBy: 'Slatebox course build (agent), from the page\'s own license line',
      }),
    ]),
    mismatches: Object.freeze([
      'OWASP\'s threat modeling pages (owasp.org/www-community/Threat_Modeling and Threat_Modeling_Process) were read: the site footer puts them under CC BY-SA 4.0, and share-alike may not go into a CC BY course (catalog plan 6.1), so nothing in this course comes from them.',
      'The plan\'s likelihood by impact grid needs the riskmap board, which is designed but not switched on (course-script.mjs PLANNED_KINDS); the live session groups threats and turns up to three into actions instead.',
      'Join by QR code is not built for exercises: the team joins through the shared project, from a laptop or a phone.',
    ]),
    excluded: Object.freeze(['The Manifesto\'s poster art and any logo', 'OWASP text and the OWASP name in titles or the badge (CC BY-SA 4.0; trademark)', 'Any claim such as "certified threat modeler"']),
  }),
})
