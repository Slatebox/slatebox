// A library course for teams that share code or documents: why version control, how a change becomes a commit, going
// back in history, branches, pull requests and review, and conflicts. Six short lessons, a knowledge check after each,
// a review round the team runs on one shared slate, and a certificate of completion.
//
// Rights (catalog plan 2026-12-05, C-A1): adapted from Software Carpentry's "Version Control with Git"
// (https://swcarpentry.github.io/git-novice/), whose LICENSE puts all Carpentries instructional material under CC BY
// 4.0 and asks that derived work say it is derived from work that is "Copyright (c) The Carpentries", link
// carpentries.org, link the license and note the changes. That lesson does not cover pull requests or review, so those
// two lessons draw on GitHub Docs (docs.github.com), whose content is CC BY 4.0 (github/docs LICENSE). Both
// attributions sit in the description, the credits and the badge's basedOn; neither project endorses this course.
// "The Carpentries", "Software Carpentry" and "GitHub" are used descriptively only: never in a title or the badge
// name, and no logos. The PhD Comics cartoon the Carpentries lesson opens with is a third-party work and is not used.
//
// Every fact names the page it comes from and `check` is a phrase copied from that page (scripts/learn-course-sources.mjs
// fetches it again). Plain words, US spelling; command names in their own form.
import { estimateQuestion, placeQuestion, slotQuestion, treeQuestion } from './interactions.mjs'
import { gitScript, GIT_NOVICE, GITHUB_DOCS } from './git-for-teams.script.mjs'
import { OTHER_QUESTIONS } from './git-for-teams.questions.mjs'
import { withOtherQuestions } from './other-questions.mjs'

const BASICS = GIT_NOVICE + '01-basics.html'
const CHANGES = GIT_NOVICE + '04-changes.html'
const HISTORY = GIT_NOVICE + '05-history.html'
const REMOTES = GIT_NOVICE + '07-github.html'
const COLLAB = GIT_NOVICE + '08-collab.html'
const CONFLICT = GIT_NOVICE + '09-conflict.html'
const BRANCHES = GITHUB_DOCS + 'pull-requests/collaborating-with-pull-requests/proposing-changes-to-your-work-with-pull-requests/about-branches'
const PULLS = GITHUB_DOCS + 'pull-requests/collaborating-with-pull-requests/proposing-changes-to-your-work-with-pull-requests/about-pull-requests'
const REVIEWS = GITHUB_DOCS + 'pull-requests/collaborating-with-pull-requests/reviewing-changes-in-pull-requests/about-pull-request-reviews'

const lesson = (stepId, title, notes, facts) => ({ stepId, kind: 'read', title, notes, facts })
const check = (stepId, title, questions) => ({ stepId, kind: 'check', title, passMark: 80, questions })

const steps = [
  lesson('why-version-control', 'Why version control', [
    'Folders full of near-identical copies, and nobody sure which one is current: version control replaces that with one history.',
    'It works like an unlimited undo, and it lets many people work on the same project at once.',
  ], [
    { id: 'why-f1', text: 'A version control system starts from a base version and records each change you make, so you can rewind and play the changes back.', source: BASICS, check: 'record changes you make each step of the way' },
    { id: 'why-f2', text: 'Each record of changes is a commit, with metadata such as who made it. The full history of commits and their metadata make up a repository.', source: BASICS, check: 'keeps useful metadata about them, such as who made the change' },
    { id: 'why-f3', text: 'When two people change the same section of a document, that is a conflict; otherwise both sets of changes can be combined.', source: BASICS, check: 'Unless multiple users make changes to the same section of the document - a conflict' },
    { id: 'why-f4', text: 'Git was created by Linus Torvalds in 2005 to track changes in the Linux kernel.', source: BASICS, check: 'Git was created by Linus Torvalds in 2005' },
    { id: 'why-f5', text: 'In a word processor, as soon as you accept tracked changes you lose their history: who suggested each one, why, and when.', source: BASICS, check: 'as soon as you accept changes you will lose their history' },
    { id: 'why-f6', text: 'Version control also lets many people work in parallel.', source: BASICS, check: 'Version control also allows many people to work in parallel' },
  ]),
  check('check-why-version-control', 'Check: why version control', [
    { type: 'multi', prompt: 'What does version control keep for each change?', choices: ['The change itself, as a commit', 'Who made the change', 'Only the newest copy of each file', 'A separate copy of the whole folder'], answer: ['The change itself, as a commit', 'Who made the change'], explain: 'Each commit records the change with metadata such as who made it; the commits together make up the repository.', factId: 'why-f2' },
    placeQuestion('When was Git created?', {
      unit: 'year', range: [1995, 2015], tolerance: { full: 0, half: 1 },
      chips: [{ id: 'git', label: 'Git is created', at: 2005, factId: 'why-f4' }],
      explain: 'Linus Torvalds created Git in 2005, to track changes in the Linux kernel.', factId: 'why-f4',
    }),
    { type: 'match', prompt: 'What does each word mean?', targets: ['A record of changes', 'All the commits and their metadata', 'Two people changed the same section'], pairs: [{ item: 'Commit', target: 'A record of changes', factId: 'why-f2' }, { item: 'Repository', target: 'All the commits and their metadata', factId: 'why-f2' }, { item: 'Conflict', target: 'Two people changed the same section', factId: 'why-f3' }], explain: 'A commit is one record of changes, a repository is the whole history, and a conflict is two changes to the same section.', factId: 'why-f3' },
  ]),
  lesson('tracking-changes', 'How a change becomes a commit', [
    'Git sees your files in three places: where you edit them, where you get the next commit ready, and the history where commits are kept.',
    'You choose what goes into each commit, then describe it in a message your teammates can read later.',
  ], [
    { id: 'track-f1', text: 'Files can be in the working directory (which you see), the staging area (where the next commit is being built up) and the local repository (where commits are permanently recorded).', source: CHANGES, check: 'the staging area (where the next commit is being built up)' },
    { id: 'track-f2', text: 'git add puts files in the staging area.', source: CHANGES, check: 'git add puts files in the staging area' },
    { id: 'track-f3', text: 'git commit saves the staged content as a new commit in the local repository.', source: CHANGES, check: 'saves the staged content as a new commit' },
    { id: 'track-f4', text: 'Write a commit message that accurately describes your changes.', source: CHANGES, check: 'Write a commit message that accurately describes your changes' },
    { id: 'track-f5', text: 'git status shows the status of a repository.', source: CHANGES, check: 'shows the status of a repository' },
  ]),
  check('check-tracking-changes', 'Check: how a change becomes a commit', [
    { type: 'match', prompt: 'Match each command to what it does.', targets: ['Shows where things stand', 'Puts files in the staging area', 'Saves the staged content as a commit'], pairs: [{ item: 'git status', target: 'Shows where things stand', factId: 'track-f5' }, { item: 'git add', target: 'Puts files in the staging area', factId: 'track-f2' }, { item: 'git commit', target: 'Saves the staged content as a commit', factId: 'track-f3' }], explain: 'git status shows the state, git add stages files, git commit records what is staged.', factId: 'track-f3' },
    { type: 'single', prompt: 'Where is the next commit built up?', choices: ['The staging area', 'The working directory', 'The remote repository', 'The commit message'], answer: 'The staging area', explain: 'The staging area is where the next commit is being built up.', factId: 'track-f1' },
    { type: 'truefalse', prompt: 'A good commit message accurately describes the changes in the commit.', answer: true, explain: 'Write a commit message that accurately describes your changes.', factId: 'track-f4' },
  ]),
  lesson('history-and-undo', 'Go back in time', [
    'Every commit has its own name, so you can always find your way back to it.',
    'There are two ways back: restore a file to an older version, or revert a commit with a new commit that reverses it.',
  ], [
    { id: 'hist-f1', text: 'The newest end of the chain of commits is HEAD. HEAD~1 means the previous commit, and HEAD~123 goes back 123 commits.', source: HISTORY, check: 'goes back 123 commits from where we are now' },
    { id: 'hist-f2', text: 'Every change to any set of files on any computer has a unique 40-character identifier.', source: HISTORY, check: 'every change to any set of files on any computer has a unique 40-character identifier' },
    { id: 'hist-f3', text: 'git diff displays differences between commits.', source: HISTORY, check: 'displays differences between commits' },
    { id: 'hist-f4', text: 'git restore recovers an older version of a file: by default the one in HEAD, the last saved commit, or one from an earlier commit you name.', source: HISTORY, check: 'By default, it recovers the version of the file recorded in' },
    { id: 'hist-f5', text: 'git revert creates a new commit that reverses a commit made in error.', source: HISTORY, check: 'will create a new commit that reverses the erroneous commit' },
    { id: 'hist-f6', text: 'git restore returns files not yet committed to an earlier state, while git revert reverses changes already committed to the local and project repositories.', source: HISTORY, check: 'reverses changes committed to the local and project repositories' },
  ]),
  check('check-history-and-undo', 'Check: go back in time', [
    { type: 'single', prompt: 'What does HEAD~1 mean?', choices: ['The commit before the newest one', 'The first commit ever', 'The newest commit on the remote', 'A file named HEAD'], answer: 'The commit before the newest one', explain: 'HEAD is the newest commit; HEAD~1 is the previous one.', factId: 'hist-f1' },
    // a real family tree: restore and revert are kinds of "change files" and "change history" (the learner places
    // them), and a card under the right family but the wrong command earns half
    treeQuestion('Which kind of undo is each command, and which command fits each situation?', {
      root: 'Ways back in Git',
      parents: [
        { id: 'files', label: 'Put files back' },
        { id: 'history', label: 'Add a commit that undoes one' },
        { id: 'restore', label: 'git restore', under: 'files', place: true },
        { id: 'revert', label: 'git revert', under: 'history', place: true },
      ],
      cards: [
        { id: 'uncommitted', label: 'Throw away an edit you have not committed', under: 'restore', factId: 'hist-f6' },
        { id: 'shared-mistake', label: 'Undo a commit already in the project repository', under: 'revert', factId: 'hist-f6' },
        { id: 'older-file', label: 'Get back a file as it was two commits ago', under: 'restore', factId: 'hist-f4' },
        { id: 'new-commit', label: 'Reverse a mistake with a new commit', under: 'revert', factId: 'hist-f5' },
      ],
      explain: 'git restore brings files back to an earlier version; git revert makes a new commit that reverses one already committed.', factId: 'hist-f6',
    }),
    estimateQuestion('How many characters long is a commit\'s unique identifier?', {
      range: [0, 80], unit: 'number', format: 'plain', answer: 40, tolerance: { kind: 'abs', full: 0, half: 8 },
      explain: 'Every change has a unique 40-character identifier; its first few characters are usually enough to name it.', factId: 'hist-f2',
    }),
  ]),
  lesson('branches', 'Branches: work side by side', [
    'A branch is a safe place to try something without touching what everyone else depends on.',
    'Every branch starts from another branch, usually the default one, and comes back to it when the work is done.',
  ], [
    { id: 'br-f1', text: 'A branch gives you a contained area of the repository to build a feature, fix a bug or try an idea safely.', source: BRANCHES, check: 'Branches let you develop features, fix bugs, or safely experiment with new ideas in a contained area of your repository' },
    { id: 'br-f2', text: 'You always create a branch from an existing branch, usually the default branch, and then work on it apart from other people\'s changes.', source: BRANCHES, check: 'You always create a branch from an existing branch' },
    { id: 'br-f3', text: 'A branch made to build a feature is commonly called a feature branch or a topic branch.', source: BRANCHES, check: 'commonly called a feature branch or topic branch' },
    { id: 'br-f4', text: 'By default, GitHub names the default branch main in any new repository.', source: BRANCHES, check: 'GitHub names the default branch main' },
    { id: 'br-f5', text: 'A protected branch can require status checks or reviews before changes can merge.', source: BRANCHES, check: 'require status checks, require reviews' },
    { id: 'br-f6', text: 'Use topic branches to keep work apart, merging to main when it is complete.', source: CONFLICT, check: 'Use topic branches to segregate work, merging to main when complete' },
  ]),
  check('check-branches', 'Check: branches', [
    { type: 'single', prompt: 'What is a branch made to build one feature commonly called?', choices: ['A topic branch', 'A default branch', 'A remote', 'A staging area'], answer: 'A topic branch', explain: 'It is commonly called a feature branch or topic branch.', factId: 'br-f3' },
    // branches really do hang off each other: a branch made from a branch sits under it, not beside it
    treeQuestion('Ben branched from Ana\'s add-search. Where do his branch and each commit go?', {
      root: 'main',
      parents: [
        { id: 'add-search', label: 'add-search (Ana)' },
        { id: 'fix-typo', label: 'fix-typo (Cleo)' },
        { id: 'search-tests', label: 'search-tests (Ben)', under: 'add-search', place: true },
      ],
      cards: [
        { id: 'c-search', label: 'Ana: add the search box', under: 'add-search', factId: 'br-f2' },
        { id: 'c-tests', label: 'Ben: test the search box', under: 'search-tests', factId: 'br-f2' },
        { id: 'c-typo', label: 'Cleo: fix a typo', under: 'fix-typo', factId: 'br-f2' },
      ],
      explain: 'Every branch is created from an existing branch: Ben\'s from Ana\'s, Ana\'s and Cleo\'s from main.', factId: 'br-f2',
    }),
    { type: 'truefalse', prompt: 'A protected branch can require a review before changes merge into it.', answer: true, explain: 'Protected branches can require status checks or reviews before changes can merge.', factId: 'br-f5' },
  ]),
  lesson('remotes', 'Share through a remote', [
    'Each person works in their own copy of the project, and a shared copy on a server keeps everyone in step.',
    'Push sends your commits to the shared copy; pull brings everyone else\'s back to you.',
  ], [
    { id: 'pr-f6', text: 'git push copies changes from a local repository to a remote one; git pull copies changes from a remote repository to a local one.', source: REMOTES, check: 'copies changes from a local repository to a remote repository' },
    { id: 'pr-f7', text: 'git clone copies a remote repository to create a local one, with a remote called origin already set up.', source: COLLAB, check: 'copies a remote repository to create a local repository with a remote called' },
  ]),
  lesson('pull-requests-and-review', 'Pull requests and review', [
    'A pull request is how a branch asks to come home: the team sees the change, talks about it, and decides together.',
    'Review is where knowledge spreads. Every reviewer either comments, approves, or asks for changes.',
  ], [
    { id: 'pr-f1', text: 'Pull requests are proposals to merge code changes into a project. They let a team discuss and review changes before merging them.', source: PULLS, check: 'Pull requests are proposals to merge code changes into a project' },
    { id: 'pr-f2', text: 'In the shared repository model, collaborators create topic branches when they need to make changes, and pull requests start review before the changes are merged into the main development branch.', source: PULLS, check: 'create topic branches when they need to make changes' },
    { id: 'pr-f3', text: 'Draft pull requests cannot be merged, and code owners are not automatically asked to review them.', source: PULLS, check: 'Draft pull requests cannot be merged' },
    { id: 'pr-f4', text: 'A reviewer submits one of three decisions: Comment (general feedback), Approve (ready to merge) or Request changes (feedback to address before merging).', source: REVIEWS, check: 'Signals that the changes are ready to merge' },
    { id: 'pr-f5', text: 'Repository administrators can require approvals before pull requests are merged.', source: REVIEWS, check: 'Repository administrators can require approvals before pull requests are merged' },
  ]),
  check('check-pull-requests-and-review', 'Check: pull requests and review', [
    { type: 'single', prompt: 'You want your own copy of the team\'s repository to work in. Which command makes one?', choices: ['git clone', 'git commit', 'git status', 'git revert'], answer: 'git clone', explain: 'git clone copies a remote repository to create a local one, with a remote called origin.', factId: 'pr-f7' },
    { type: 'match', prompt: 'Match each review decision to what it tells the author.', targets: ['Ready to merge', 'Address this before merging', 'General feedback only'], pairs: [{ item: 'Approve', target: 'Ready to merge', factId: 'pr-f4' }, { item: 'Request changes', target: 'Address this before merging', factId: 'pr-f4' }, { item: 'Comment', target: 'General feedback only', factId: 'pr-f4' }], explain: 'Approve signals ready to merge, Request changes flags feedback to address first, Comment leaves general feedback.', factId: 'pr-f4' },
    { type: 'truefalse', prompt: 'A draft pull request can be merged as soon as someone approves it.', answer: false, explain: 'Draft pull requests cannot be merged until the author marks them ready for review.', factId: 'pr-f3' },
  ]),
  lesson('conflicts', 'Conflicts, and how to resolve them', [
    'A conflict is not an error. Git is refusing to guess which of two changes to the same lines should win.',
    'You decide: keep one change, keep the other, or write something new that does both, then commit the result.',
  ], [
    { id: 'con-f1', text: 'Conflicts occur when two or more people change the same lines of the same file.', source: CONFLICT, check: 'Conflicts occur when two or more people change the same lines of the same file' },
    { id: 'con-f2', text: 'Version control does not let people overwrite each other\'s changes blindly; it highlights conflicts so they can be resolved.', source: CONFLICT, check: 'highlights conflicts so that they can be resolved' },
    { id: 'con-f3', text: 'In the file, <<<<<<< HEAD comes before your change, ======= separates the two changes, and >>>>>>> marks the end of the change that came in.', source: CONFLICT, check: 'as a separator between the conflicting changes' },
    { id: 'con-f4', text: 'To resolve it you can keep your change, keep the other change, write something new to replace both, or drop the change, then delete the <<<<<<<, ======= and >>>>>>> markers.', source: CONFLICT, check: 'write something new to replace both' },
    { id: 'con-f5', text: 'To finish the merge, add the file and commit.', source: CONFLICT, check: 'To finish merging, we add' },
    { id: 'con-f6', text: 'To have fewer conflicts: pull more often, especially before starting new work; use topic branches; make smaller commits; and push work when it is done.', source: CONFLICT, check: 'Pull from upstream more frequently, especially before starting new work' },
  ]),
  check('check-conflicts', 'Check: conflicts', [
    { type: 'match', prompt: 'What does each conflict marker mean?', targets: ['Your change starts here', 'Separates the two changes', 'The incoming change ends here'], pairs: [{ item: '<<<<<<< HEAD', target: 'Your change starts here', factId: 'con-f3' }, { item: '=======', target: 'Separates the two changes', factId: 'con-f3' }, { item: '>>>>>>>', target: 'The incoming change ends here', factId: 'con-f3' }], explain: 'Your change follows <<<<<<< HEAD, ======= separates the changes, and >>>>>>> ends the change that came in.', factId: 'con-f3' },
    // the flow of a resolution, with the tempting shortcut as the decoy
    slotQuestion('You pulled and Git reports a conflict. How do you resolve it, step by step?', {
      slots: [
        // the captions give the reason, never the step (2026-12-10 replay: captions naming each step gave the order away)
        { id: 'edit', label: 'First', caption: 'The file has to make sense again before anything else.' },
        { id: 'add', label: 'Then', caption: 'This tells the merge the conflict is settled.' },
        { id: 'commit', label: 'Finally', caption: 'This finishes the merge.' },
      ],
      pieces: [
        { id: 'p-edit', label: 'Edit the file and remove the markers', slot: 'edit', factId: 'con-f4' },
        { id: 'p-add', label: 'git add the file', slot: 'add', factId: 'con-f5' },
        { id: 'p-commit', label: 'git commit', slot: 'commit', factId: 'con-f5' },
      ],
      decoys: ['Commit with the markers still in'],
      explain: 'Reconcile the changes and remove the markers, then add the file and commit to finish the merge.', factId: 'con-f5',
    }),
    { type: 'truefalse', prompt: 'Pulling more often, especially before you start new work, helps a team have fewer conflicts.', answer: true, explain: 'Pull from upstream more frequently, especially before starting new work.', factId: 'con-f6' },
  ]),
  {
    stepId: 'review-round', kind: 'exercise', title: 'Team exercise: a review round', required: false,
    exercise: {
      template: 'private-round', mode: 'live', minPeople: 2,
      title: 'Review round: one pull request, many reviewers',
      prompt: 'One of you shares a small change your team made recently, as if it were a pull request. Everyone else writes review comments privately. Reveal them together, group the ones that agree, and choose up to three changes to request, as you would before approving.',
      roles: [], injects: [],
    },
  },
]

export const GIT_FOR_TEAMS = Object.freeze({
  slug: 'git-for-teams',
  title: 'Git for teams: branches, reviews and undo',
  summary: 'A course: why version control, commits, going back in time, branches, pull requests and review, and conflicts, with a team review round.',
  description: 'Six short lessons, each followed by a knowledge check, and a review round your team runs together on one shared slate. Every fact links to the page it comes from. Pass each check to earn a certificate of completion. Derived from "Version Control with Git", Copyright (c) The Carpentries (https://carpentries.org), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Includes material adapted from GitHub Docs (https://docs.github.com), © GitHub, Inc., CC BY 4.0. Changes: restructured as an interactive Slatebox course with new visuals and checks. Not endorsed by The Carpentries or GitHub. Course text: CC BY 4.0.',
  course: {
    title: 'Git for teams: branches, reviews and undo',
    summary: 'How a team shares work with Git: commits and the staging area, going back with restore and revert, branches, pull requests and review, and resolving conflicts. Pass each check to earn the badge.',
    level: 'intro',
    minutes: 45,
    completion: { passMark: 80 },
    badge: { name: 'Version control for teams', color: '#c2410c', criteria: 'Finished every lesson and passed each knowledge check at 80%.' },
    recertMonths: 0,
  },
  steps: withOtherQuestions(steps, OTHER_QUESTIONS),
  // the guided player plays this (course v2, camera 2): each lesson's exhibit, the learner's answers, and its check
  script: gitScript(steps),
})
