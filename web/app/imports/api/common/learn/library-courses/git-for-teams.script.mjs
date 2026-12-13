// The guided script of "Git for teams" (course v2, camera 2; imports/api/common/learn/course-script.mjs has the
// schema): a section per lesson, each with its exhibit (the lesson's pages as artifacts and a short quote from one of
// them), the learner's own answers in between, and the lesson's knowledge check, then a review round the team runs on
// one shared slate.
//
// Every interactive step names what it teaches and uses the component that shows it best: a spectrum for where you
// stand, a ranking for what comes first, a prediction after the room that answers it, a pipeline for steps that feed each other, and
// in the checks a timeline, matches, an estimate and trees (undo commands by kind; branches made from branches). Every
// graded truth names its fact (git-for-teams.mjs); every fact names its page. Quotes are 15 words or fewer, verbatim,
// each named. Art is the app's own kit: no project or company logo. Plain words and US spelling.
import { pipeline, rank, reflect, spectrum, assertSourced } from './interactions.mjs'
import { quickRun } from '../course-quick.mjs'
import { withCovers } from '../course-covers.mjs'

/** The quick run (course-quick.mjs): the opening, core exhibits and badge checks it plays, each check after what teaches it. */
export const QUICK_RUN = Object.freeze(['ch-open', 'x-why-version-control', 'c-check-why-version-control', 'x-tracking-changes', 'c-check-tracking-changes', 'x-history-and-undo'])

/**
 * What each teaching screen covers (course-coverage.mjs, owner 2026-12-13: never ask what was not covered): the facts it
 * states, checked against what it draws. Every question, guess and practice board asks only facts an earlier screen
 * of the same run covers, in the full course and in the quick run.
 */
export const COVERS = Object.freeze({
  'x-why-version-control': ['why-f2', 'why-f3', 'why-f4', 'why-f5'],
  'x-tracking-changes': ['track-f1', 'track-f2', 'track-f3', 'track-f4', 'track-f5'],
  'x-history-and-undo': ['hist-f1', 'hist-f2', 'hist-f4', 'hist-f5', 'hist-f6'],
  'x-branches': ['br-f2', 'br-f3', 'br-f5'],
  'x-remotes': ['pr-f7'],
  'x-pull-requests-and-review': ['pr-f1', 'pr-f2', 'pr-f3', 'pr-f4'],
  'x-conflicts': ['con-f1', 'con-f2', 'con-f3', 'con-f4', 'con-f5', 'con-f6'],
})

const VERIFIED = '2026-12-05'
/** Software Carpentry's "Version Control with Git" (CC BY 4.0, Copyright (c) The Carpentries). */
export const GIT_NOVICE = 'https://swcarpentry.github.io/git-novice/'
/** GitHub Docs (content CC BY 4.0, © GitHub, Inc.). */
export const GITHUB_DOCS = 'https://docs.github.com/en/'
const CARPENTRIES = 'The Carpentries'
const LESSON_TITLE = 'Version Control with Git'

// A transit-map look (catalog plan: branches as a subway map): a near-black ground per lesson with one line color,
// and a warm slate opening. Each passes WCAG AA (ink and muted 4.5:1 on bg and bg2, accent 3:1 on bg).
const ERAS = [
  { id: 'opening', title: 'Git for teams', span: 'Six lessons', palette: { bg: '#14161a', bg2: '#262a31', ink: '#f4f1ea', accent: '#ff8a3d', accent2: '#7dd3fc', muted: '#c3c0b8' } },
  { id: 'why', title: 'Why version control', span: 'Lesson 1', palette: { bg: '#101820', bg2: '#1d2d3b', ink: '#f2f6fa', accent: '#ffb547', accent2: '#8bd3ff', muted: '#b4c3d1' } },
  { id: 'tracking', title: 'How a change becomes a commit', span: 'Lesson 2', palette: { bg: '#0f1d17', bg2: '#1b3529', ink: '#eefaf3', accent: '#4ade80', accent2: '#fcd34d', muted: '#add3bf' } },
  { id: 'history', title: 'Go back in time', span: 'Lesson 3', palette: { bg: '#1a1426', bg2: '#30264a', ink: '#f6f1ff', accent: '#c4a5ff', accent2: '#ffb4a2', muted: '#cdc2e2' } },
  { id: 'branches', title: 'Branches', span: 'Lesson 4', palette: { bg: '#0c1a26', bg2: '#163049', ink: '#eef6fc', accent: '#38bdf8', accent2: '#fb923c', muted: '#a9c2d6' } },
  { id: 'review', title: 'Remotes, pull requests and review', span: 'Lesson 5', palette: { bg: '#231211', bg2: '#42211f', ink: '#fff1ee', accent: '#ff7a6b', accent2: '#9ae6b4', muted: '#dcbab4' } },
  { id: 'conflicts', title: 'Conflicts', span: 'Lesson 6', palette: { bg: '#1e1a0b', bg2: '#3a3216', ink: '#fffbe9', accent: '#facc15', accent2: '#a5b4fc', muted: '#d6cda6' } },
]

const episode = (id, file, title, date, check) => ({ id, type: 'article', title: `${LESSON_TITLE}: ${title}`, org: CARPENTRIES, date, venue: 'Software Carpentry lesson', url: GIT_NOVICE + file, verifiedAt: VERIFIED, check })
const docs = (id, path, title, check) => ({ id, type: 'page', title: `GitHub Docs: ${title}`, org: 'GitHub', date: '2026', venue: 'docs.github.com', url: GITHUB_DOCS + path, verifiedAt: VERIFIED, check })
const quote = (text, by, source) => ({ text, by, source, check: text, verifiedAt: VERIFIED })

const A = {
  basics: episode('gn-basics', '01-basics.html', 'Automated Version Control', '2026-04-29', 'Git was created by Linus Torvalds in 2005'),
  changes: episode('gn-changes', '04-changes.html', 'Tracking Changes', '2026-11-24', 'git add puts files in the staging area'),
  history: episode('gn-history', '05-history.html', 'Exploring History', '2026-04-21', 'will create a new commit that reverses the erroneous commit'),
  remotes: episode('gn-remotes', '07-github.html', 'Remotes in GitHub', '2026-05-10', 'copies changes from a local repository to a remote repository'),
  collab: episode('gn-collab', '08-collab.html', 'Collaborating', '2024-09-29', 'copies a remote repository to create a local repository with a remote called'),
  conflict: episode('gn-conflict', '09-conflict.html', 'Conflicts', '2026-06-18', 'Conflicts occur when two or more people change the same lines of the same file'),
  branches: docs('gh-branches', 'pull-requests/collaborating-with-pull-requests/proposing-changes-to-your-work-with-pull-requests/about-branches', 'About branches', 'You always create a branch from an existing branch'),
  pulls: docs('gh-pulls', 'pull-requests/collaborating-with-pull-requests/proposing-changes-to-your-work-with-pull-requests/about-pull-requests', 'About pull requests', 'Pull requests are proposals to merge code changes into a project'),
  reviews: docs('gh-reviews', 'pull-requests/collaborating-with-pull-requests/reviewing-changes-in-pull-requests/about-pull-request-reviews', 'About pull request reviews', 'Signals that the changes are ready to merge'),
}

const exhibit = (stepId, era, title, hero, alt, artifacts, fields) => ({
  id: `x-${stepId}`, pathStepId: stepId, era, kind: 'exhibit', title, slateRef: stepId, when: '2026', hero: { scene: hero, alt }, artifacts, ...fields,
})
const chapter = (id, era, pathStepId, kicker, headline, hero, body) => ({ id, kind: 'chapter', era, title: headline, pathStepId, kicker, headline, hero, ...(body && { body }) })
const eraCheck = (era, stepId, title) => ({ id: `c-${stepId}`, pathStepId: stepId, era, kind: 'eraCheck', title, slateRef: stepId })
// a prediction, then the exhibit that reveals it; its answer and reveal go to the course pack's secrets
const predict = (id, stepId, era, prompt, choices, answer, reveal, factId, cites) => ({ id, pathStepId: stepId, era, kind: 'predict', title: 'Predict, then see', interactionId: id, teaches: 'decide', prompt, choices, answer, reveal, factId, cites, revealStepId: `x-${stepId}` })

/** The script, given the course's path steps (lessons with their facts, checks, the review round). */
export function gitScript(path) {
  const lesson = (stepId) => path.find((step) => step.stepId === stepId) ?? (() => { throw new Error(`git script: no lesson ${stepId}`) })()
  const notes = (stepId) => ({ whatChanged: lesson(stepId).notes[0], whyItMattered: lesson(stepId).notes[1] })
  const X = {
    why: exhibit('why-version-control', 'why', lesson('why-version-control').title, 'books', 'Stacked books: one history instead of a pile of copies.', [A.basics], {
      quote: quote('You can think of it as a recording of your progress', `${CARPENTRIES}, ${LESSON_TITLE}`, A.basics.url),
      ...notes('why-version-control'),
      beforeAfter: { before: 'final, final_v2, final_v2_REAL', after: 'One project, every change on record' },
    }),
    tracking: exhibit('tracking-changes', 'tracking', lesson('tracking-changes').title, 'envelope', 'An envelope being packed: the staging area, where the next commit is put together.', [A.changes], {
      quote: quote('Write a commit message that accurately describes your changes', `${CARPENTRIES}, ${LESSON_TITLE}`, A.changes.url),
      ...notes('tracking-changes'),
      buildsOn: [{ id: 'x-why-version-control', label: 'Commits, up close' }],
    }),
    history: exhibit('history-and-undo', 'history', lesson('history-and-undo').title, 'clock', 'A clock: every commit is a moment you can return to.', [A.history], {
      quote: quote('every change to any set of files on any computer has a unique 40-character identifier', `${CARPENTRIES}, ${LESSON_TITLE}`, A.history.url),
      ...notes('history-and-undo'),
      beforeAfter: { before: 'git restore: put a file back as it was', after: 'git revert: a new commit that reverses one' },
      buildsOn: [{ id: 'x-tracking-changes', label: 'The chain of commits' }],
    }),
    branches: exhibit('branches', 'branches', lesson('branches').title, 'sprout', 'A sprout splitting into stems: branches grow from a branch.', [A.branches, A.conflict], {
      quote: quote('Branches let you develop features, fix bugs, or safely experiment with new ideas', 'GitHub Docs, About branches', A.branches.url),
      ...notes('branches'),
      beforeAfter: { before: 'Everyone edits main at once', after: 'Each piece of work on its own branch' },
    }),
    remotes: exhibit('remotes', 'review', lesson('remotes').title, 'globe', 'A globe: one shared copy that every teammate reaches.', [A.remotes, A.collab], {
      quote: quote('git push copies changes from a local repository to a remote repository', `${CARPENTRIES}, ${LESSON_TITLE}`, A.remotes.url),
      ...notes('remotes'),
      beforeAfter: { before: 'Files emailed back and forth', after: 'One shared repository everyone pushes to and pulls from' },
      buildsOn: [{ id: 'x-branches', label: 'Branches travel too' }],
    }),
    review: exhibit('pull-requests-and-review', 'review', lesson('pull-requests-and-review').title, 'magnifier', 'A magnifying glass: a second pair of eyes before anything merges.', [A.pulls, A.reviews], {
      quote: quote('Pull requests are proposals to merge code changes into a project', 'GitHub Docs, About pull requests', A.pulls.url),
      ...notes('pull-requests-and-review'),
      buildsOn: [{ id: 'x-remotes', label: 'A branch comes home' }],
    }),
    conflicts: exhibit('conflicts', 'conflicts', lesson('conflicts').title, 'flag', 'A flag planted: Git stops and marks the spot for you.', [A.conflict, A.basics], {
      quote: quote('Conflicts occur when two or more people change the same lines of the same file', `${CARPENTRIES}, ${LESSON_TITLE}`, A.conflict.url),
      ...notes('conflicts'),
      buildsOn: [{ id: 'x-pull-requests-and-review', label: 'Merging back' }],
    }),
  }
  const steps = [
    chapter('ch-open', 'opening', 'why-version-control', 'A Slatebox course', 'Git for teams', { scene: 'remote-desk', alt: 'A desk with a laptop: one project, many hands.' },
      'Six short lessons on sharing work with Git: commits, going back in time, branches, pull requests and review, and conflicts.'),
    // where you start, on a line; the last step draws how far you moved
    spectrum('q-start-confidence', 'why-version-control', 'opening', 'Before we start: how comfortable are you sharing work with others in Git?', ['Not at all', 'Very comfortable'], { title: 'How sure are you?' }),
    // a ranking with the class view: the team's own pain points, the start of what to fix first
    rank('q-pain', 'why-version-control', 'opening', 'What causes your team the most trouble with shared files?', ['Lost work', 'Overwriting each other', 'Not knowing who changed what', 'Too many near-identical copies'], { title: 'Rank it, then see the class', direction: 'most trouble first' }),
    // ---- lesson 1
    chapter('ch-why', 'why', 'why-version-control', 'Lesson 1', 'Why version control', { scene: 'learning', alt: 'Books under a lamp: a record you can always go back to.' }),
    X.why,
    predict('q-predict-tracked', 'why-version-control', 'why', 'You accept every tracked change in a shared document. What happens to the record of who suggested each one, and why?',
      ['It is lost', 'It moves to a history tab', 'It stays as comments', 'It is emailed to everyone'],
      'It is lost',
      'As soon as you accept tracked changes, their history is gone: who suggested each change, why, and when. A commit keeps it.',
      'why-f5', [A.basics.url]),
    eraCheck('why', 'check-why-version-control', 'Check: why version control'),
    // ---- lesson 2
    chapter('ch-tracking', 'tracking', 'tracking-changes', 'Lesson 2', 'How a change becomes a commit', { scene: 'science-lab', alt: 'A workbench: changes prepared with care before they are recorded.' }),
    X.tracking,
    // the arrows carry the idea: a change moves from where you edit, through the staging area, into the history
    pipeline('q-pipeline-commit', 'tracking-changes', 'tracking', 'What path does a change take, from where you edit it?', {
      slots: [
        { id: 'edit', label: 'Working directory', caption: 'You change a file where you can see it.' },
        { id: 'stage', label: 'Staging area', caption: 'git add puts it in the staging area, where the next commit is built up.' },
        { id: 'commit', label: 'Repository', caption: 'git commit saves what is staged as a new commit.' },
      ],
      pieces: [
        { id: 'p-edit', label: 'Edit the file', slot: 'edit', factId: 'track-f1' },
        { id: 'p-add', label: 'git add', slot: 'stage', factId: 'track-f2' },
        { id: 'p-commit', label: 'git commit', slot: 'commit', factId: 'track-f3' },
      ],
      decoys: ['git clone'], factId: 'track-f1', title: 'Assemble the path',
    }),
    eraCheck('tracking', 'check-tracking-changes', 'Check: how a change becomes a commit'),
    // ---- lesson 3
    chapter('ch-history', 'history', 'history-and-undo', 'Lesson 3', 'Go back in time', { scene: 'road-ahead', alt: 'A road stretching back to the horizon: every commit along the way.' }),
    X.history,
    predict('q-predict-undo', 'history-and-undo', 'history', 'A commit with a mistake is already in the shared repository. Which command undoes it so everyone gets the fix?',
      ['git revert', 'git restore', 'git add', 'git status'],
      'git revert',
      'git revert makes a new commit that reverses the one with the mistake, so everyone who pulls gets the fix. git restore returns files not yet committed to an earlier state, or brings back a file from an earlier commit, while git revert reverses changes already committed to the local and project repositories.',
      'hist-f6', [A.history.url]),
    eraCheck('history', 'check-history-and-undo', 'Check: go back in time'),
    // ---- lesson 4
    chapter('ch-branches', 'branches', 'branches', 'Lesson 4', 'Branches: work side by side', { scene: 'growth-summit', alt: 'Paths climbing a hill side by side and meeting at the top.' }),
    // honest answers stay private: the class sees only the spread
    spectrum('q-branch-habit', 'branches', 'branches', 'Where does new work happen on your team today?', ['Straight on main', 'Always on its own branch']),
    X.branches,
    eraCheck('branches', 'check-branches', 'Check: branches'),
    // ---- lesson 5
    chapter('ch-review', 'review', 'remotes', 'Lesson 5', 'Remotes, pull requests and review', { scene: 'team-meeting', alt: 'A team around a table, reading the same change together.' }),
    X.remotes,
    X.review,
    pipeline('q-pipeline-pr', 'pull-requests-and-review', 'review', 'How does a change reach main on a shared team repository, step by step?', {
      slots: [
        { id: 'branch', label: 'First', caption: 'Commit on a topic branch, and push the branch to the shared repository.' },
        { id: 'open', label: 'Then', caption: 'Open a pull request: a proposal to merge the change.' },
        { id: 'review', label: 'Next', caption: 'Reviewers comment, approve or request changes.' },
        { id: 'merge', label: 'Finally', caption: 'Merge into the main branch.' },
      ],
      pieces: [
        { id: 'p-branch', label: 'Push a topic branch', slot: 'branch', factId: 'pr-f2' },
        { id: 'p-open', label: 'Open a pull request', slot: 'open', factId: 'pr-f1' },
        { id: 'p-review', label: 'Review', slot: 'review', factId: 'pr-f4' },
        { id: 'p-merge', label: 'Merge', slot: 'merge', factId: 'pr-f2' },
      ],
      decoys: ['Push straight to main'], factId: 'pr-f2', title: 'Assemble the flow',
    }),
    // a ranking with the class view: what reviewers look at first (the pull request's own tabs)
    rank('q-review-first', 'pull-requests-and-review', 'review', 'Reviewing a teammate\'s pull request: what do you look at first?', ['What the change is for', 'The files changed', 'The automated checks', 'The commits'], { title: 'Rank it, then see the class', direction: 'first look at the top' }),
    eraCheck('review', 'check-pull-requests-and-review', 'Check: pull requests and review'),
    // ---- lesson 6
    chapter('ch-conflicts', 'conflicts', 'conflicts', 'Lesson 6', 'Conflicts, and how to resolve them', { scene: 'city-skyline', alt: 'A busy skyline: many people building on the same ground.' }),
    X.conflicts,
    predict('q-predict-conflict', 'conflicts', 'conflicts', 'You and a teammate both changed the same line of the same file. What does Git do when you pull?',
      ['Marks the conflict for you to resolve', 'Keeps the newest change', 'Keeps your change', 'Deletes both changes'],
      'Marks the conflict for you to resolve',
      'Git will not let one change overwrite the other blindly: it marks the conflict in the file and waits for you to resolve it.',
      'con-f2', [A.conflict.url]),
    eraCheck('conflicts', 'check-conflicts', 'Check: conflicts'),
    // ---- closing
    rank('q-habit-first', 'conflicts', 'conflicts', 'Which habit would cut your team\'s conflicts the most?', ['Pull before starting new work', 'Use topic branches', 'Make smaller commits', 'Push work when it is done'], { title: 'Rank it, then see the class', direction: 'biggest effect first' }),
    reflect('q-reflect-team', 'conflicts', 'conflicts', 'What is one thing your team will change in how it shares work this month?', { toRetro: true }),
    // paired with the first step: the second marker draws an arrow from where you started
    spectrum('q-end-confidence', 'conflicts', 'opening', 'Now: how comfortable are you sharing work with others in Git?', ['Not at all', 'Very comfortable'], { pairsWith: 'q-start-confidence', title: 'How far did you move?' }),
    chapter('ch-sources', 'opening', 'conflicts', 'Where this comes from', 'Built on open lessons', { scene: 'learning', alt: 'Books under a lamp: open lessons, shared and improved.' },
      'Derived from Version Control with Git, Copyright (c) The Carpentries, CC BY 4.0, with material from GitHub Docs, CC BY 4.0. Not endorsed by The Carpentries or GitHub.'),
    { id: 'e-review-round', pathStepId: 'review-round', era: 'opening', kind: 'exercise', title: 'Team exercise: a review round', slateRef: 'review-round' },
    { id: 'f-badge', era: 'opening', kind: 'finale', title: 'Your badge', headline: 'Version control for teams', body: 'Finished every lesson and passed each knowledge check.' },
  ]
  const facts = path.flatMap((step) => step.facts || [])
  assertSourced([...steps, ...path.filter((step) => step.kind === 'check').flatMap((step) => step.questions)], facts, 'git script')
  return {
    v: 1, courseId: 'git-for-teams', readOnly: true,
    // a guided journey across the one slate: six lessons along one line, each lesson's page pushed into
    camera: 2,
    eras: ERAS,
    type: { display: 'Manrope', text: 'Inter', mono: 'IBM Plex Mono' },
    steps: quickRun(withCovers(steps, COVERS), QUICK_RUN),
    credits: [
      { what: 'Derived from \'Version Control with Git\', Copyright (c) The Carpentries (https://carpentries.org), CC BY 4.0. Changes: restructured as an interactive Slatebox course with new visuals and checks. Not endorsed by The Carpentries.', who: 'The Carpentries', license: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/' },
      { what: 'Includes material adapted from GitHub Docs (branches, pull requests and reviews), © GitHub, Inc. Changes: summarized and restructured with new visuals and checks. Not endorsed by GitHub.', who: 'GitHub, Inc.', license: 'CC BY 4.0', url: 'https://github.com/github/docs#license' },
      { what: 'Typefaces: Manrope, Inter and IBM Plex Mono', who: 'Their designers, self-hosted by Slatebox', license: 'SIL Open Font License 1.1', url: 'https://openfontlicense.org/' },
      { what: 'Hero art: the Slatebox infographic kit', who: 'Slatebox LLC and contributors', license: 'MIT', url: 'https://github.com/Slatebox/slatebox' },
    ],
  }
}
