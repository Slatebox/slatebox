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

const EUR_LEX_REUSE = 'EUR-Lex reuse policy (Commission Decision 2011/833/EU)'
const EUR_LEX_NOTICE = 'https://eur-lex.europa.eu/content/legal-notice/legal-notice.html'
const CC_BY_4 = 'CC BY 4.0'
const CC_BY_4_URL = 'https://creativecommons.org/licenses/by/4.0/'
const YOUTUBE_EMBED = 'YouTube Terms of Service (embed only)'
const YOUTUBE_TERMS = 'https://www.youtube.com/t/terms'
const MICROGRAD_LICENSE = 'https://github.com/karpathy/micrograd/blob/master/LICENSE'
const NANOGPT_LICENSE = 'https://github.com/karpathy/nanoGPT/blob/master/LICENSE'
// the attribution each deep AI course carries: the copyright line as the LICENSE states it, the full MIT notice (MIT_NOTICE,
// ai-code.mjs, in the course credits), what changed, and that the author does not endorse it
const MICROGRAD_ATTRIBUTION = `Code adapted from micrograd (https://github.com/karpathy/micrograd), ${MICROGRAD_COPYRIGHT}, MIT License. Changes: excerpted and annotated on the slate; no line altered. ${NOT_ENDORSED}`
const NANOGPT_ATTRIBUTION = `Code adapted from nanoGPT (https://github.com/karpathy/nanoGPT), ${NANOGPT_COPYRIGHT}, MIT License. Changes: excerpted and annotated on the slate; no line altered. ${NOT_ENDORSED}`
const LLMVIZ_ATTRIBUTION = `Code adapted from LLM Visualization (${LLMVIZ_REPO}), ${LLMVIZ_COPYRIGHT}, MIT License. Changes: excerpted and annotated on the slate; no line altered. ${VIZ_NOT_ENDORSED}`

export const CATALOG_COURSE_BADGES = Object.freeze({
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
})
