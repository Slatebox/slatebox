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

import { MICROGRAD_COPYRIGHT, NANOGPT_COPYRIGHT, NOT_ENDORSED } from './ai-code.mjs'
import { LLMVIZ_COPYRIGHT, LLMVIZ_LICENSE, LLMVIZ_REPO, VIZ_NOT_ENDORSED } from './viz-code.mjs'
import { MAKEMORE_COPYRIGHT, MAKEMORE_REPO, MINBPE_COPYRIGHT, MINBPE_REPO } from './lm-code.mjs'

const EUR_LEX_REUSE = 'EUR-Lex reuse policy (Commission Decision 2011/833/EU)'
const EUR_LEX_NOTICE = 'https://eur-lex.europa.eu/content/legal-notice/legal-notice.html'
const CC_BY_4 = 'CC BY 4.0'
const CC_BY_4_URL = 'https://creativecommons.org/licenses/by/4.0/'
const FTC_POLICY = 'https://www.ftc.gov/policy-notices/website-policy'
// a Cybersecurity Framework 2.0 category, its code and name copied from NIST CSWP 29's core (Appendix A), with what the
// course teaches (the constants above are shared with the incident response courses)
const csfTaught = (targetCode, targetName, teaches) => Object.freeze({ targetFramework: CSF, targetCode, targetName, targetUrl: CSF_URL, targetDescription: `Relevant to ${targetCode} ${targetName}: ${teaches} A training record, not a statement of conformance.` })
// an OWASP Top 10 for LLM Applications 2025 entry, its code and name as its own page gives them, with what the course teaches
const owaspLlm = (targetCode, targetName, targetUrl, teaches) => Object.freeze({ targetFramework: 'OWASP Top 10 for LLM Applications 2025', targetCode, targetName, targetUrl, targetDescription: `Relevant to ${targetCode} ${targetName}: ${teaches} A training record, not a statement of conformance.` })
const TMM_AUTHOR = 'Threat Modeling Manifesto working group'
const TMC_AUTHOR = 'Threat Modeling Capabilities working group'
const GDPR = 'https://eur-lex.europa.eu/eli/reg/2016/679/oj/eng'
const OGL_3 = 'Open Government Licence v3.0'
const OGL_3_URL = 'https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/'
const ICO_GUIDE = 'https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/'
const WCAG_22 = 'https://www.w3.org/TR/WCAG22/'
const WCAG_FRAMEWORK = 'Web Content Accessibility Guidelines (WCAG) 2.2'
const WCAG_RELEVANT = 'Relevant to this success criterion: the course teaches what it asks of a product team, with the criterion quoted unmodified. A training record, not a conformance claim.'
const gdprAlignment = (code, name, anchor, about) => Object.freeze({ targetFramework: 'GDPR (Regulation (EU) 2016/679)', targetCode: code, targetName: name, targetUrl: `${GDPR}#${anchor}`, targetDescription: `Relevant to ${about}. A training record, not a statement of compliance.` })
const wcagAlignment = (code, name, anchor) => Object.freeze({ targetFramework: WCAG_FRAMEWORK, targetCode: code, targetName: name, targetUrl: `${WCAG_22}#${anchor}`, targetDescription: WCAG_RELEVANT })
const YOUTUBE_EMBED = 'YouTube Terms of Service (embed only)'
const YOUTUBE_TERMS = 'https://www.youtube.com/t/terms'
const MICROGRAD_LICENSE = 'https://github.com/karpathy/micrograd/blob/master/LICENSE'
const NANOGPT_LICENSE = 'https://github.com/karpathy/nanoGPT/blob/master/LICENSE'
// the attribution each deep AI course carries: the copyright line as the LICENSE states it, the full MIT notice (MIT_NOTICE,
// ai-code.mjs, in the course credits), what changed, and that the author does not endorse it
const MICROGRAD_ATTRIBUTION = `Code adapted from micrograd (https://github.com/karpathy/micrograd), ${MICROGRAD_COPYRIGHT}, MIT License. Changes: excerpted and annotated on the slate; no line altered. ${NOT_ENDORSED}`
const NANOGPT_ATTRIBUTION = `Code adapted from nanoGPT (https://github.com/karpathy/nanoGPT), ${NANOGPT_COPYRIGHT}, MIT License. Changes: excerpted and annotated on the slate; no line altered. ${NOT_ENDORSED}`
const MINBPE_LICENSE = 'https://github.com/karpathy/minbpe/blob/master/LICENSE'
const MAKEMORE_LICENSE = 'https://github.com/karpathy/makemore/blob/master/LICENSE'
const MINBPE_ATTRIBUTION = `Code adapted from minbpe (${MINBPE_REPO}), ${MINBPE_COPYRIGHT}, MIT License. Changes: excerpted and annotated on the slate; no line altered. ${NOT_ENDORSED}`
const MAKEMORE_ATTRIBUTION = `Code adapted from makemore (${MAKEMORE_REPO}), ${MAKEMORE_COPYRIGHT}, MIT License. Changes: excerpted and annotated on the slate; no line altered. ${NOT_ENDORSED}`
const LLMVIZ_ATTRIBUTION = `Code adapted from LLM Visualization (${LLMVIZ_REPO}), ${LLMVIZ_COPYRIGHT}, MIT License. Changes: excerpted and annotated on the slate; no line altered. ${VIZ_NOT_ENDORSED}`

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
  // catalog wave 2 (plan 6.2 F1): a yearly privacy topic; the alignments name what the course teaches, article by article
  'personal-data-at-work': Object.freeze({
    language: 'en-US',
    alignment: Object.freeze([
      gdprAlignment('Article 39(1)(b)', 'Awareness-raising and training of staff involved in processing operations', 'art_39', 'staff data protection awareness and training (Article 39(1)(b))'),
      gdprAlignment('Article 5(1)(c)', 'Data minimisation', 'art_5', 'the data minimization principle'),
      gdprAlignment('Article 6', 'Lawfulness of processing', 'art_6', 'choosing a lawful basis before processing'),
      gdprAlignment('Article 15', 'Right of access by the data subject', 'art_15', 'recognizing and answering subject access requests on time (with Article 12(3))'),
      gdprAlignment('Article 33', 'Notification of a personal data breach to the supervisory authority', 'art_33', 'recognizing a personal data breach and the 72-hour notification (with Article 34)'),
    ]),
    basedOn: Object.freeze([
      Object.freeze({ title: 'UK GDPR guidance and resources (personal data, special category data, data minimisation, lawful basis, subject access, personal data breaches)', author: 'Information Commission\u2019s Office', url: ICO_GUIDE, license: OGL_3, licenseUrl: OGL_3_URL }),
      Object.freeze({ title: 'Regulation (EU) 2016/679 (General Data Protection Regulation), Articles 4, 5, 6, 9, 12, 15, 33, 34 and 83', author: 'European Union', url: GDPR, license: EUR_LEX_REUSE, licenseUrl: EUR_LEX_NOTICE }),
    ]),
  }),
  // catalog wave 2 (plan 6.3 G2): built on the WAI Curricula (CC BY 4.0); WCAG 2.2 is only quoted, so it is an
  // alignment (what the course teaches), never a basedOn (nothing of it is adapted)
  'accessibility-for-product-teams': Object.freeze({
    language: 'en-US',
    alignment: Object.freeze([
      wcagAlignment('1.1.1', 'Non-text Content', 'non-text-content'),
      wcagAlignment('1.4.3', 'Contrast (Minimum)', 'contrast-minimum'),
      wcagAlignment('2.1.1', 'Keyboard', 'keyboard'),
      wcagAlignment('2.1.2', 'No Keyboard Trap', 'no-keyboard-trap'),
      wcagAlignment('2.4.3', 'Focus Order', 'focus-order'),
      wcagAlignment('2.4.7', 'Focus Visible', 'focus-visible'),
      wcagAlignment('3.3.1', 'Error Identification', 'error-identification'),
      wcagAlignment('3.3.2', 'Labels or Instructions', 'labels-or-instructions'),
      wcagAlignment('4.1.2', 'Name, Role, Value', 'name-role-value'),
    ]),
    basedOn: Object.freeze([
      Object.freeze({ title: 'Curricula on Web Accessibility: A Framework to Build Your Own Courses (foundation, developer, designer and content author modules)', author: 'W3C Web Accessibility Initiative (WAI); Daniel Montalvo and Shadi Abou-Zahra, eds.', url: 'https://www.w3.org/WAI/curricula/', license: CC_BY_4, licenseUrl: CC_BY_4_URL }),
    ]),
  }),
  // the deep AI track: completion certificates only, no alignment (neither source names a skills framework)
  'backprop-from-scratch': Object.freeze({
    language: 'en-US',
    basedOn: Object.freeze([
      Object.freeze({ title: 'micrograd', author: 'Andrej Karpathy', url: 'https://github.com/karpathy/micrograd', license: 'MIT', licenseUrl: MICROGRAD_LICENSE }),
    ]),
  }),
  'gpt-from-scratch': Object.freeze({
    language: 'en-US',
    basedOn: Object.freeze([
      Object.freeze({ title: 'nanoGPT', author: 'Andrej Karpathy', url: 'https://github.com/karpathy/nanoGPT', license: 'MIT', licenseUrl: NANOGPT_LICENSE }),
    ]),
  }),
  'transformer-visually': Object.freeze({
    language: 'en-US',
    basedOn: Object.freeze([
      Object.freeze({ title: 'LLM Visualization (llm-viz)', author: 'Brendan Bycroft', url: LLMVIZ_REPO, license: 'MIT', licenseUrl: LLMVIZ_LICENSE }),
    ]),
  }),
  'tokenizer-from-scratch': Object.freeze({
    language: 'en-US',
    basedOn: Object.freeze([
      Object.freeze({ title: 'minbpe', author: 'Andrej Karpathy', url: MINBPE_REPO, license: 'MIT', licenseUrl: MINBPE_LICENSE }),
    ]),
  }),
  'bigrams-to-mlp': Object.freeze({
    language: 'en-US',
    basedOn: Object.freeze([
      Object.freeze({ title: 'makemore', author: 'Andrej Karpathy', url: MAKEMORE_REPO, license: 'MIT', licenseUrl: MAKEMORE_LICENSE }),
    ]),
  }),
  // the evals course adapts nothing (it cites posts and papers in its own words): its language only, no basedOn
  'evals-for-llm-apps': Object.freeze({ language: 'en-US' }),
  // the corpus additions of 2026-12-08 adapt nothing either (each cites its sources in its own words): no basedOn.
  // Alignment only where a source names a framework the course really teaches: none for lateral reading (the research
  // names no framework); OWASP's LLM Top 10 entries for the agents course; CSF 2.0 PR.AT for the onboarding course.
  'check-before-you-share': Object.freeze({ language: 'en-US' }),
  'agents-on-your-canvas': Object.freeze({
    language: 'en-US',
    alignment: Object.freeze([
      owaspLlm('LLM06:2025', 'Excessive Agency', 'https://genai.owasp.org/llmrisk/llm062025-excessive-agency/', 'the course teaches its three root causes (functionality, permissions, autonomy) and the controls that limit them, with a person approving high-impact actions.'),
      owaspLlm('LLM01:2025', 'Prompt Injection', 'https://genai.owasp.org/llmrisk/llm01-prompt-injection/', 'the course teaches indirect prompt injection through content an agent reads, and why permissions are enforced outside the model.'),
    ]),
  }),
  'your-first-week-here': Object.freeze({
    language: 'en-US',
    alignment: Object.freeze([
      csfTaught('PR.AT', 'Awareness and Training', 'the course teaches new staff the core security habits (multifactor sign-in, phishing reports, strong passwords, updates) and how a team keeps that training current.'),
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
  'personal-data-at-work': Object.freeze({
    courseLicense: CC_BY_4,
    sources: Object.freeze([
      Object.freeze({
        what: 'ICO guidance: What is personal data? (undated; read 5 December 2026)',
        url: ICO_GUIDE + 'personal-information-what-is-it/what-is-personal-data/what-is-personal-data/',
        license: OGL_3,
        licenseUrl: 'https://ico.org.uk/global/copyright-and-re-use-of-materials/',
        attribution: 'Information Commission\u2019s Office, What is personal data?, undated; read 5 December 2026, licensed under the Open Government Licence (' + OGL_3_URL + '). Changes: restructured and explained in plain words with new questions and visuals. Not endorsed by the ICO.',
        licenseReadAt: '2026-12-05',
        readBy: 'Slatebox course build (agent), from the ICO copyright and re-use page and the page itself',
      }),
      Object.freeze({
        what: 'ICO guidance: What is special category data? (undated; read 5 December 2026)',
        url: ICO_GUIDE + 'lawful-basis/special-category-data/what-is-special-category-data/',
        license: OGL_3,
        licenseUrl: 'https://ico.org.uk/global/copyright-and-re-use-of-materials/',
        attribution: 'Information Commission\u2019s Office, What is special category data?, undated; read 5 December 2026, licensed under the Open Government Licence (' + OGL_3_URL + '). Changes: restructured and explained in plain words with new questions and visuals. Not endorsed by the ICO.',
        licenseReadAt: '2026-12-05',
        readBy: 'Slatebox course build (agent), from the ICO copyright and re-use page and the page itself',
      }),
      Object.freeze({
        what: 'ICO guidance: Principle (c): Data minimisation (undated; read 5 December 2026)',
        url: ICO_GUIDE + 'data-protection-principles/a-guide-to-the-data-protection-principles/data-minimisation/',
        license: OGL_3,
        licenseUrl: 'https://ico.org.uk/global/copyright-and-re-use-of-materials/',
        attribution: 'Information Commission\u2019s Office, Principle (c): Data minimisation, undated; read 5 December 2026, licensed under the Open Government Licence (' + OGL_3_URL + '). Changes: restructured and explained in plain words with new questions and visuals. Not endorsed by the ICO.',
        licenseReadAt: '2026-12-05',
        readBy: 'Slatebox course build (agent), from the ICO copyright and re-use page and the page itself',
      }),
      Object.freeze({
        what: 'ICO guidance: A guide to lawful basis (2 April 2026)',
        url: ICO_GUIDE + 'lawful-basis/a-guide-to-lawful-basis/',
        license: OGL_3,
        licenseUrl: 'https://ico.org.uk/global/copyright-and-re-use-of-materials/',
        attribution: 'Information Commission\u2019s Office, A guide to lawful basis, 2 April 2026, licensed under the Open Government Licence (' + OGL_3_URL + '). Changes: restructured and explained in plain words with new questions and visuals. Not endorsed by the ICO.',
        licenseReadAt: '2026-12-05',
        readBy: 'Slatebox course build (agent), from the ICO copyright and re-use page and the page itself',
      }),
      Object.freeze({
        what: 'ICO guidance: A guide to subject access (16 July 2026)',
        url: ICO_GUIDE + 'subject-access-requests/a-guide-to-subject-access/',
        license: OGL_3,
        licenseUrl: 'https://ico.org.uk/global/copyright-and-re-use-of-materials/',
        attribution: 'Information Commission\u2019s Office, A guide to subject access, 16 July 2026, licensed under the Open Government Licence (' + OGL_3_URL + '). Changes: restructured and explained in plain words with new questions and visuals. Not endorsed by the ICO.',
        licenseReadAt: '2026-12-05',
        readBy: 'Slatebox course build (agent), from the ICO copyright and re-use page and the page itself',
      }),
      Object.freeze({
        what: 'ICO guidance: Personal data breaches: a guide (20 August 2025)',
        url: 'https://ico.org.uk/for-organisations/report-a-breach/personal-data-breach/personal-data-breaches-a-guide/',
        license: OGL_3,
        licenseUrl: 'https://ico.org.uk/global/copyright-and-re-use-of-materials/',
        attribution: 'Information Commission\u2019s Office, Personal data breaches: a guide, 20 August 2025, licensed under the Open Government Licence (' + OGL_3_URL + '). Changes: restructured and explained in plain words with new questions and visuals. Not endorsed by the ICO.',
        licenseReadAt: '2026-12-05',
        readBy: 'Slatebox course build (agent), from the ICO copyright and re-use page and the page itself',
      }),
      Object.freeze({
        what: 'Regulation (EU) 2016/679 (GDPR), Articles 4, 5, 6, 9, 12, 15, 33, 34 and 83 (Official Journal text; EUR-Lex lists no amending act on 2026-12-05)',
        url: GDPR,
        license: EUR_LEX_REUSE,
        licenseUrl: EUR_LEX_NOTICE,
        attribution: 'Regulation (EU) 2016/679 (GDPR), \u00a9 European Union, https://eur-lex.europa.eu. Only the Official Journal text is authentic.',
        licenseReadAt: '2026-12-05',
        readBy: 'Slatebox course build (agent), from the EUR-Lex legal notice',
      }),
    ]),
    mismatches: Object.freeze([
      'The plan quoted the ICO attribution as "... licensed under the Open Government Licence v3.0 (URL). Adapted; not endorsed by the ICO." The ICO page read on 2026-12-05 asks for "Information Commission\u2019s Office, [name and date of publication], licensed under the Open Government Licence." That exact form is used, with the change note and "Not endorsed by the ICO" after it.',
      'Three ICO pages (What is personal data?, What is special category data?, Principle (c): Data minimisation) show no publication date and say they are under review after the Data (Use and Access) Act 2025: their attribution says "undated; read 5 December 2026".',
      'The UK GDPR now lists seven lawful bases (recognised legitimate interest, added by the Data (Use and Access) Act 2025); the EU GDPR lists six. The course says which text each fact comes from.',
    ]),
    excluded: Object.freeze(['ICO images, videos and logos (outside the OGL)', 'The ICO Data Protection Essentials training and self-assurance service (outside the OGL)', 'All EDPB and EDPS material (reproduction only, no adaptation granted)', 'The EU emblem']),
  }),
  'accessibility-for-product-teams': Object.freeze({
    courseLicense: CC_BY_4,
    sources: Object.freeze([
      Object.freeze({
        what: 'W3C WAI Curricula on Web Accessibility: What is Web Accessibility; Principles, Standards, and Checks; Images and Forms (developer modules); Visual Design, Interaction Design and Forms Design (designer modules); Images (content author module)',
        url: 'https://www.w3.org/WAI/curricula/',
        license: CC_BY_4,
        licenseUrl: 'https://www.w3.org/WAI/about/using-wai-material/#cc',
        attribution: 'This course is based on the W3C Web Accessibility Initiative (WAI) Curricula on Web Accessibility: A Framework to Build Your Own Courses. Daniel Montalvo and Shadi Abou-Zahra, eds. Copyright \u00a9 2026 World Wide Web Consortium (W3C\u00ae). Date: Updated 31 August 2022. https://www.w3.org/WAI/curricula/. Licensed under CC BY 4.0. Changes: restructured into an interactive Slatebox course. Not endorsed by W3C or WAI.',
        licenseReadAt: '2026-12-05',
        readBy: 'Slatebox course build (agent), from each module page footer and the WAI page Permission to Use WAI Material',
      }),
      Object.freeze({
        what: 'WCAG 2.2 (W3C Recommendation, 12 December 2024): short quotations of success criteria 1.1.1, 1.4.3, 2.4.3 and 3.3.2 and principle 2, word for word, never modified; the course explains every criterion in its own words',
        url: WCAG_22,
        license: 'W3C Document License',
        licenseUrl: 'https://www.w3.org/copyright/document-license/',
        attribution: 'Web Content Accessibility Guidelines (WCAG) 2.2, W3C Recommendation 12 December 2024, https://www.w3.org/TR/WCAG22/. Copyright \u00a9 2020-2024 World Wide Web Consortium. Quoted, not modified.',
        licenseReadAt: '2026-12-05',
        readBy: 'Slatebox course build (agent), from the W3C Document License page (2023 version)',
      }),
      Object.freeze({
        what: 'Directive (EU) 2019/882 (European Accessibility Act), Articles 2, 4(5) and 31 (Official Journal text; EUR-Lex lists no amending act on 2026-12-05)',
        url: 'https://eur-lex.europa.eu/eli/dir/2019/882/oj/eng',
        license: EUR_LEX_REUSE,
        licenseUrl: EUR_LEX_NOTICE,
        attribution: 'Directive (EU) 2019/882, \u00a9 European Union, https://eur-lex.europa.eu. Only the Official Journal text is authentic.',
        licenseReadAt: '2026-12-05',
        readBy: 'Slatebox course build (agent), from the EUR-Lex legal notice',
      }),
    ]),
    mismatches: Object.freeze([
      'The plan said the EAA covers B2C SaaS sold in the EU. The Directive itself names listed services provided to consumers, among them e-commerce services (Article 2(2), Article 3(30)), and exempts microenterprises providing services (Article 4(5)); the course says exactly that and nothing broader.',
      'The plan listed the ADA Title II web rule and Section 508 as needs the course serves. No US government source was read for this build, so the course makes no claim about them.',
    ]),
    excluded: Object.freeze(['Any modified WCAG text (W3C Document License: no derivatives)', 'WAI Tutorials, Understanding WCAG and Fundamentals (license unclear: linked as further reading only)', 'WAI images and videos', 'The W3C and WAI names in the title or badge name, and their logos']),
  }),
  'backprop-from-scratch': Object.freeze({
    courseLicense: CC_BY_4,
    codeLicense: 'MIT',
    sources: Object.freeze([
      Object.freeze({
        what: 'micrograd: micrograd/engine.py and micrograd/nn.py (code cards, lines copied as published), the README and demo.ipynb (facts)',
        url: 'https://github.com/karpathy/micrograd',
        license: 'MIT',
        licenseUrl: MICROGRAD_LICENSE,
        attribution: MICROGRAD_ATTRIBUTION,
        licenseReadAt: '2026-12-05',
        readBy: 'Slatebox course build (agent), from the repository LICENSE file',
      }),
      Object.freeze({
        what: 'Lectures: "The spelled-out intro to neural networks and backpropagation: building micrograd" and "Building makemore Part 4: Becoming a Backprop Ninja" (YouTube, Andrej Karpathy)',
        url: 'https://www.youtube.com/watch?v=VMj-3S1tku0',
        license: YOUTUBE_EMBED,
        licenseUrl: YOUTUBE_TERMS,
        attribution: 'Lectures by Andrej Karpathy, embedded with YouTube\'s own player (embedding allowed on each watch page, 2026-12-05); never downloaded, clipped or transcribed. Not affiliated with or endorsed by Andrej Karpathy.',
        licenseReadAt: '2026-12-05',
        readBy: 'Slatebox course build (agent), from each watch page (playableInEmbed) and the official descriptions (chapter times)',
      }),
    ]),
    mismatches: Object.freeze([]),
    excluded: Object.freeze(['The microgpt post and gist (no license): not used', 'Lecture frames, slides, notebooks from nn-zero-to-hero beyond its README facts', 'The author\'s name in the title or the badge name']),
  }),
  'gpt-from-scratch': Object.freeze({
    courseLicense: CC_BY_4,
    codeLicense: 'MIT',
    sources: Object.freeze([
      Object.freeze({
        what: 'nanoGPT: model.py, train.py and data/shakespeare_char/prepare.py (code cards, lines copied as published) and the README (facts)',
        url: 'https://github.com/karpathy/nanoGPT',
        license: 'MIT',
        licenseUrl: NANOGPT_LICENSE,
        attribution: NANOGPT_ATTRIBUTION,
        licenseReadAt: '2026-12-05',
        readBy: 'Slatebox course build (agent), from the repository LICENSE file',
      }),
      Object.freeze({
        what: 'Lecture: "Let\'s build GPT: from scratch, in code, spelled out." (YouTube, Andrej Karpathy)',
        url: 'https://www.youtube.com/watch?v=kCc8FmEb1nY',
        license: YOUTUBE_EMBED,
        licenseUrl: YOUTUBE_TERMS,
        attribution: 'Lecture by Andrej Karpathy, embedded with YouTube\'s own player (embedding allowed on its watch page, 2026-12-05); never downloaded, clipped or transcribed. Not affiliated with or endorsed by Andrej Karpathy.',
        licenseReadAt: '2026-12-05',
        readBy: 'Slatebox course build (agent), from the watch page (playableInEmbed) and the official description (chapter times)',
      }),
    ]),
    mismatches: Object.freeze([
      'The lecture\'s own code (ng-video-lecture) was described as MIT in an earlier research note, but the repository has no LICENSE file and the GitHub API reports no license: it is linked at most, never copied. The course reads nanoGPT instead.',
      'nanoGPT\'s README (November 2025) calls it very old and deprecated and points to nanochat: the course says so in its opening and its scale-up lesson.',
    ]),
    excluded: Object.freeze(['ng-video-lecture code (no license file)', 'Paper text and figures beyond facts and quotes of 15 words or fewer', 'The author\'s name in the title or the badge name']),
  }),
  'transformer-visually': Object.freeze({
    courseLicense: CC_BY_4,
    codeLicense: 'MIT',
    sources: Object.freeze([
      Object.freeze({
        what: 'LLM Visualization (llm-viz): src/llm/GptModel.ts (code cards, lines copied as published), src/llm/Program.ts and the walkthrough files src/llm/walkthrough/Walkthrough00 to 09 (facts, one quote of 13 words)',
        url: LLMVIZ_REPO,
        license: 'MIT',
        licenseUrl: LLMVIZ_LICENSE,
        attribution: LLMVIZ_ATTRIBUTION,
        licenseReadAt: '2026-12-05',
        readBy: 'Slatebox course build (agent), from the repository LICENSE file, its README license note and the GitHub API (MIT)',
      }),
      Object.freeze({
        what: 'Videos: 3Blue1Brown, "Transformers, the tech behind LLMs", "Attention in transformers, step-by-step" and "How might LLMs store facts" (Deep Learning chapters 5 to 7), and their lesson pages on 3blue1brown.com (facts only)',
        url: 'https://www.youtube.com/watch?v=wjZofJX0v4M',
        license: YOUTUBE_EMBED,
        licenseUrl: YOUTUBE_TERMS,
        attribution: 'Videos by 3Blue1Brown, embedded with YouTube\'s own player (embedding allowed on each watch page, 2026-12-05); never downloaded, clipped, transcribed or screenshotted. Lesson pages cited for facts and linked, never copied. Not affiliated with or endorsed by 3Blue1Brown.',
        licenseReadAt: '2026-12-05',
        readBy: 'Slatebox course build (agent), from each watch page (playableInEmbed) and the official descriptions (chapter times)',
      }),
    ]),
    mismatches: Object.freeze([
      'The plan named the attention video "Visualizing Attention" and the first one "But what is a GPT?": YouTube now titles them "Attention in transformers, step-by-step" and "Transformers, the tech behind LLMs"; the course uses the titles oEmbed gives.',
      'The plan kept Transformer Explainer link only until its license was read: its LICENSE is MIT (Copyright (c) 2022 Polo Club of Data Science). Nothing of it is adapted; it stays a link.',
      'The live llm-viz site (bbycroft.net/llm) renders in the browser and gives the source checker no text: the course links the repository, whose files hold the same walkthrough words, instead.',
    ]),
    excluded: Object.freeze(['The llm-viz personal homepage (src/homepage/, public/me.jpeg) and its third-party fonts and font atlas, which keep their own rights', 'Walkthrough prose beyond facts and one quote of 13 words', 'Frames, screenshots or transcripts of the videos, and 3blue1brown.com lesson text', 'The authors\' names in the title or the badge name']),
  }),
  'tokenizer-from-scratch': Object.freeze({
    courseLicense: CC_BY_4,
    codeLicense: 'MIT',
    sources: Object.freeze([
      Object.freeze({
        what: 'minbpe: minbpe/base.py, minbpe/basic.py and minbpe/regex.py (code cards, lines copied as published), the README and LICENSE (facts)',
        url: MINBPE_REPO,
        license: 'MIT',
        licenseUrl: MINBPE_LICENSE,
        attribution: MINBPE_ATTRIBUTION,
        licenseReadAt: '2026-12-06',
        readBy: 'Slatebox course build (agent), from the repository LICENSE file',
      }),
      Object.freeze({
        what: 'Lecture: "Let\'s build the GPT Tokenizer" (YouTube, Andrej Karpathy)',
        url: 'https://www.youtube.com/watch?v=zduSFxRajkE',
        license: YOUTUBE_EMBED,
        licenseUrl: YOUTUBE_TERMS,
        attribution: 'Lecture by Andrej Karpathy, embedded with YouTube\'s own player (embedding allowed on its watch page, 2026-12-06); never downloaded, clipped or transcribed. Not affiliated with or endorsed by Andrej Karpathy.',
        licenseReadAt: '2026-12-06',
        readBy: 'Slatebox course build (agent), from the watch page (playableInEmbed) and the official description (chapter times)',
      }),
      Object.freeze({
        what: 'tiktoken README, "What is BPE anyway?" (facts and one quote of 7 words)',
        url: 'https://github.com/openai/tiktoken',
        license: 'MIT',
        licenseUrl: 'https://github.com/openai/tiktoken/blob/main/LICENSE',
        attribution: 'Facts cited from the tiktoken README, Copyright (c) 2022 OpenAI, Shantanu Jain, MIT License; linked, not copied beyond one short quote.',
        licenseReadAt: '2026-12-06',
        readBy: 'Slatebox course build (agent), from the repository LICENSE file',
      }),
    ]),
    mismatches: Object.freeze([
      'minbpe\'s LICENSE reads "Copyright (c) 2024 Andrej", with no surname: every card and the credits copy it exactly as written, and the author is named in full in the lecture credit.',
      'The research note asked for latent.space and other topics too: this course keeps to tokenization; an evals course is left for a later build.',
    ]),
    excluded: Object.freeze(['minbpe lecture.md and exercise.md text (linked at most)', 'The GPT-2 paper PDF (not fetched as text, so not cited)', 'Frames, screenshots or transcripts of the lecture', 'The author\'s name in the title or the badge name']),
  }),
  'bigrams-to-mlp': Object.freeze({
    courseLicense: CC_BY_4,
    codeLicense: 'MIT',
    sources: Object.freeze([
      Object.freeze({
        what: 'makemore: makemore.py (code cards, lines copied as published), the README and names.txt (facts)',
        url: MAKEMORE_REPO,
        license: 'MIT',
        licenseUrl: MAKEMORE_LICENSE,
        attribution: MAKEMORE_ATTRIBUTION,
        licenseReadAt: '2026-12-06',
        readBy: 'Slatebox course build (agent), from the repository LICENSE file',
      }),
      Object.freeze({
        what: 'Lectures: "The spelled-out intro to language modeling: building makemore" and "Building makemore Part 2: MLP" (YouTube, Andrej Karpathy)',
        url: 'https://www.youtube.com/watch?v=PaCmpygFfXo',
        license: YOUTUBE_EMBED,
        licenseUrl: YOUTUBE_TERMS,
        attribution: 'Lectures by Andrej Karpathy, embedded with YouTube\'s own player (embedding allowed on each watch page, 2026-12-06); never downloaded, clipped or transcribed. Not affiliated with or endorsed by Andrej Karpathy.',
        licenseReadAt: '2026-12-06',
        readBy: 'Slatebox course build (agent), from each watch page (playableInEmbed) and the official descriptions (chapter times)',
      }),
    ]),
    mismatches: Object.freeze([
      'makemore.py\'s generate comments sit after a "<=" that the source checker reads as the start of a tag, so the checker cannot see them: the course cites nanoGPT\'s generate (same comments, already checked) for those three facts, and the code card itself is still compared line by line with makemore.py.',
    ]),
    excluded: Object.freeze(['names.txt beyond its first line (no name list is copied onto a slate)', 'The papers\' text (named and linked only)', 'Frames, screenshots or transcripts of the lectures', 'The author\'s name in the title or the badge name']),
  }),
  'evals-for-llm-apps': Object.freeze({
    courseLicense: CC_BY_4,
    sources: Object.freeze([
      Object.freeze({
        what: 'Hamel Husain, "Your AI Product Needs Evals" (2024-03-29) and "Using LLM-as-a-Judge For Evaluation: A Complete Guide" (2024-10-29): facts in our own words and short named quotes',
        url: 'https://hamel.dev/blog/posts/evals/',
        license: 'Cited, not copied (no license grants reuse)',
        attribution: 'Cited and linked; quotes of 15 words or fewer, each named. Not affiliated with or endorsed by Hamel Husain.',
        licenseReadAt: '2026-12-06',
        readBy: 'Slatebox course build (agent), from each post as published',
      }),
      Object.freeze({
        what: 'Latent Space: AI News "Evals-based AI Engineering" (2024-03-29), "Creating a LLM-as-a-Judge" (2024-10-30) and the "Benchmarks 201" episode page (2024-07-12): facts in our own words and one short named quote',
        url: 'https://latent.space/p/ainews-legacy-24-03-29-ainews-evals-based-ai-engineering/',
        license: 'Cited, not copied (no license grants reuse)',
        attribution: 'Cited and linked; quotes short and named. Not affiliated with or endorsed by Latent Space.',
        licenseReadAt: '2026-12-06',
        readBy: 'Slatebox course build (agent), from each page as published',
      }),
      Object.freeze({
        what: 'arXiv abstracts: Zheng et al., "Judging LLM-as-a-Judge with MT-Bench and Chatbot Arena" (2306.05685); Shankar et al., "Who Validates the Validators?" (2404.12272): facts and short named quotes',
        url: 'https://arxiv.org/abs/2306.05685',
        license: 'Cited, not copied',
        attribution: 'Cited and linked from their arXiv abstract pages; quotes of 15 words or fewer, each named.',
        licenseReadAt: '2026-12-06',
        readBy: 'Slatebox course build (agent), from the abstract pages',
      }),
    ]),
    mismatches: Object.freeze([
      'The Benchmarks 201 page spells its guest\'s surname differently from her own profiles: the course names no one from that page, it cites the page\'s own heading only.',
      'The judge guide\'s figures (agreement rates) come from one balanced dataset; the course says agreement fit there because the data was roughly balanced, and asks learners to measure their own.',
    ]),
    excluded: Object.freeze(['Any figure, diagram, screenshot or long passage from the posts or papers', 'Podcast audio and transcripts', 'The authors\' or Latent Space\'s names in the title or the badge name']),
  }),
  'check-before-you-share': Object.freeze({
    courseLicense: CC_BY_4,
    sources: Object.freeze([
      Object.freeze({
        what: 'Stanford Graduate School of Education news (2016-11-22 and 2017-10-24) and the Stanford Digital Repository record of Wineburg and McGrew, "Lateral Reading and the Nature of Expertise": facts in our own words and one short named quote',
        url: 'https://ed.stanford.edu/news/stanford-scholars-observe-experts-see-how-they-evaluate-credibility-information-online',
        license: 'Cited, not copied (the repository record is CC BY-NC-ND 3.0; nothing is adapted)',
        attribution: 'Cited and linked; quotes of 15 words or fewer, each named. Not affiliated with or endorsed by Stanford University.',
        licenseReadAt: '2026-12-08',
        readBy: 'Slatebox course build (agent), from each page and the repository record\'s license line',
      }),
      Object.freeze({
        what: 'Digital Inquiry Group: Civic Online Reasoning home, What\'s at Stake, the Teaching Lateral Reading collection and three research summaries (2022, 2022, 2023); inquirygroup.org: facts and short named quotes. Two DIG videos in YouTube\'s official player.',
        url: 'https://cor.inquirygroup.org/',
        license: 'Cited, not copied (lessons and assessments are CC BY-NC-ND 4.0 or CC BY 4.0 per item; none is adapted)',
        licenseUrl: 'https://cor.inquirygroup.org/creative-commons/',
        attribution: 'Cited and linked so teachers fetch the free lessons from DIG; videos embedded with YouTube\'s own player, never downloaded or clipped. Not affiliated with or endorsed by the Digital Inquiry Group.',
        licenseReadAt: '2026-12-08',
        readBy: 'Slatebox course build (agent), from the COR Creative Commons page and each watch page',
      }),
      Object.freeze({
        what: 'Mike Caulfield, "SIFT (The Four Moves)" (2019-06-19): facts in our own words and one short named quote',
        url: 'https://hapgood.us/2019/06/19/sift-the-four-moves/',
        license: 'Cited, not copied (the post is CC BY 4.0; nothing is adapted)',
        licenseUrl: CC_BY_4_URL,
        attribution: 'Cited and linked; the four move names are the post\'s own. Not affiliated with or endorsed by Mike Caulfield.',
        licenseReadAt: '2026-12-08',
        readBy: 'Slatebox course build (agent), from the post\'s license line',
      }),
      Object.freeze({
        what: 'University of Washington Libraries, "Strategy: Lateral Reading": two facts in our own words',
        url: 'https://guides.lib.uw.edu/research/evaluate/lateral',
        license: 'Cited, not copied (the guide is CC BY-NC 4.0 and itself credits UW-Green Bay; nothing is adapted)',
        attribution: 'Cited and linked.',
        licenseReadAt: '2026-12-08',
        readBy: 'Slatebox course build (agent), from the guide\'s license line',
      }),
    ]),
    mismatches: Object.freeze([
      'The audit named the expertise study as Wineburg and McGrew (2019, Teachers College Record); the journal page is not open, so the course cites the Stanford Digital Repository record of the same study (published there 2018-12-17) and the 2017 Stanford news report.',
    ]),
    excluded: Object.freeze(['Any Civic Online Reasoning lesson, assessment, poster or rubric (linked only)', 'Frames, screenshots or transcripts of the videos', 'DIG\'s, Stanford\'s or Mike Caulfield\'s names in the title or the badge name']),
  }),
  'agents-on-your-canvas': Object.freeze({
    courseLicense: CC_BY_4,
    sources: Object.freeze([
      Object.freeze({
        what: 'Anthropic, "Building effective agents" (2024-12-19) and "Introducing the Model Context Protocol" (2024-11-25): facts in our own words and one short named quote',
        url: 'https://www.anthropic.com/engineering/building-effective-agents',
        license: 'Cited, not copied (no license grants reuse)',
        attribution: 'Cited and linked; quotes of 15 words or fewer, each named. Not affiliated with or endorsed by Anthropic.',
        licenseReadAt: '2026-12-08',
        readBy: 'Slatebox course build (agent), from each post as published',
      }),
      Object.freeze({
        what: 'Model Context Protocol docs (introduction, architecture) and specification (Tools, version 2025-11-25): facts in our own words and short named quotes',
        url: 'https://modelcontextprotocol.io/specification/2025-11-25/server/tools',
        license: 'Cited, not copied',
        attribution: 'Cited and linked; quotes short and named. Not affiliated with or endorsed by the Model Context Protocol project.',
        licenseReadAt: '2026-12-08',
        readBy: 'Slatebox course build (agent), from each page as published',
      }),
      Object.freeze({
        what: 'OWASP Top 10 for LLM Applications 2025: LLM06 Excessive Agency and LLM01 Prompt Injection, facts in our own words and one short named quote',
        url: 'https://genai.owasp.org/llmrisk/llm062025-excessive-agency/',
        license: 'Cited, not copied',
        attribution: 'Cited and linked; the entry codes and names are OWASP\'s own. Not affiliated with or endorsed by OWASP.',
        licenseReadAt: '2026-12-08',
        readBy: 'Slatebox course build (agent), from each entry page',
      }),
    ]),
    mismatches: Object.freeze([
      'The Anthropic post now carries a note that much of its tooling landscape has changed since December 2024: the course teaches only its patterns and principles, which the note leaves standing, and dates the post.',
    ]),
    excluded: Object.freeze(['Any diagram or figure from the post, the specification or OWASP', 'Code samples', 'Anthropic\'s, the MCP project\'s or OWASP\'s names in the badge name']),
  }),
  'your-first-week-here': Object.freeze({
    courseLicense: CC_BY_4,
    sources: Object.freeze([
      Object.freeze({
        what: 'Gallup, "Why the Onboarding Experience Is Key for Retention" (2018-02-27), including the SHRM figures it reports: facts in our own words and one short named quote',
        url: 'https://www.gallup.com/workplace/235121/why-onboarding-experience-key-retention.aspx',
        license: 'Cited, not copied (no license grants reuse)',
        attribution: 'Cited and linked; the SHRM figures are attributed to SHRM as Gallup reports them. Not affiliated with or endorsed by Gallup or SHRM.',
        licenseReadAt: '2026-12-08',
        readBy: 'Slatebox course build (agent), from the post as published',
      }),
      Object.freeze({
        what: 'Wikipedia, "Onboarding": facts in our own words from its summaries of newcomer adjustment and mentoring research',
        url: 'https://en.wikipedia.org/wiki/Onboarding',
        license: 'Cited, not copied (the article is CC BY-SA 4.0; nothing is adapted)',
        licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
        attribution: 'Cited and linked; researchers named as the article names them.',
        licenseReadAt: '2026-12-08',
        readBy: 'Slatebox course build (agent), from the article\'s license line',
      }),
      Object.freeze({
        what: 'CISA, Cyber Guidance for Small Businesses and the Cybersecurity Awareness Month page; NIST SP 800-50 Rev. 1 publication record: facts in our own words and one short named quote',
        url: 'https://www.cisa.gov/cyber-guidance-small-businesses',
        license: US_GOV_PUBLIC_DOMAIN,
        attribution: 'Cited and linked; no CISA or NIST logo or seal is used. Not affiliated with or endorsed by CISA or NIST.',
        licenseReadAt: '2026-12-08',
        readBy: 'Slatebox course build (agent), from each page',
      }),
    ]),
    mismatches: Object.freeze([
      'The SHRM Foundation report "Onboarding New Employees: Maximizing Success" (Bauer, 2010) is no longer at its old address: the course does not cite it directly, only what Gallup and Wikipedia say of the research.',
    ]),
    excluded: Object.freeze(['Gallup\'s figures beyond the three the course states', 'The Wikipedia article\'s text and diagram', 'Agency logos and seals']),
  }),
})
