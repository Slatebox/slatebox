// The second and third questions of Git for teams' badge checks (other-questions.mjs has the rules).
import { flow, match, number, pick, picks, place, says, tree } from './other-questions.mjs'

export const OTHER_QUESTIONS = Object.freeze({
  'check-why-version-control': [
    [
      picks('Which of these make up a repository?', ['Only the newest version of each file', '*The full history of commits', 'A list of everyone who opened a file', '*The metadata of the commits'], 'The full history of commits and their metadata make up a repository.'),
      picks('You open one commit in a project\'s history. What does it tell you?', ['*What was changed', 'Which change will come next', '*Who made the change', 'Who has read the file'], 'A commit is a record of changes, with metadata such as who made it.'),
    ],
    [
      place('In which year did Git turn ten years old?', [['Git turns ten', 2015, 'why-f4']], 'Linus Torvalds created Git in 2005, so it turned ten in 2015.', { derive: true, range: [2000, 2020] }),
      place('Which year came just before Git was created?', [['The last year without Git', 2004, 'why-f4']], 'Linus Torvalds created Git in 2005, so 2004 was the last year without it.', { derive: true, range: [1995, 2015] }),
    ],
    [
      match('Which word fits each situation?', ['Repository', 'Conflict', 'Commit'], [
        ['Ana saves a record of one set of changes', 'Commit', 'why-f2'], ['Ben and Cleo both changed the same paragraph', 'Conflict', 'why-f3'], ['The project\'s whole history, with who did what', 'Repository', 'why-f2'],
      ], 'One record of changes is a commit, changes to the same section are a conflict, and the whole history is the repository.'),
      match('What does each one consist of?', ['Two sets of changes in one place', 'One set of changes and who made it', 'Every commit so far'], [
        ['A commit', 'One set of changes and who made it', 'why-f2'], ['A repository', 'Every commit so far', 'why-f2'], ['A conflict', 'Two sets of changes in one place', 'why-f3'],
      ], 'A commit records one set of changes, a repository holds them all, and a conflict is two changes to the same section.'),
    ],
  ],
  'check-tracking-changes': [
    [
      match('Which command do you need?', ['git commit', 'git status', 'git add'], [
        ['Choose a file for the next commit', 'git add', 'track-f2'], ['Record what you staged', 'git commit', 'track-f3'], ['See how the repository stands', 'git status', 'track-f5'],
      ], 'git add stages a file, git commit records what is staged, and git status shows the status.'),
      match('What is true after each command?', ['You know the status; no file moved', 'A new commit is in the local repository', 'A file waits in the staging area'], [
        ['git commit', 'A new commit is in the local repository', 'track-f3'], ['git add', 'A file waits in the staging area', 'track-f2'], ['git status', 'You know the status; no file moved', 'track-f5'],
      ], 'git add puts a file in the staging area, git commit saves the staged content, and git status only shows how things stand.'),
    ],
    [
      pick('Where are commits permanently recorded?', ['In the staging area', 'In the commit message', '*In the local repository', 'In the working directory'], 'The local repository is where commits are permanently recorded.'),
      pick('You have edited a file and run no Git command yet. Where is your edit?', ['*In the working directory only', 'In the staging area', 'In the local repository', 'In the newest commit'], 'You edit in the working directory. The staging area and the repository only get what you add and commit.'),
    ],
    [
      says(false, '"Changes" is a good commit message, because teammates can look up the rest.', 'A commit message should accurately describe your changes.'),
      says(true, 'Someone who reads only your commit message should learn what you changed.', 'Write a commit message that accurately describes your changes.'),
    ],
  ],
  'check-history-and-undo': [
    [
      pick('What does HEAD~5 mean?', ['The fifth commit ever made', 'The five newest commits together', 'A branch with five commits', '*The commit five before the newest one'], 'HEAD is the newest commit, and the number counts back from it.'),
      pick('You want to name the newest commit itself. What do you write?', ['HEAD~1', '*HEAD', 'HEAD~123', 'HEAD~2'], 'HEAD is the newest end of the chain of commits. HEAD~1 is already the one before.'),
    ],
    [
      tree('Which kind of undo is each command, and which command helps in each situation?', 'Ways back in Git', [
        ['Put files back'], ['Add a commit that undoes one'],
        ['Put files back > *git restore', ['Bring back a file as it was in the last commit', 'hist-f4'], ['Drop edits that you never committed', 'hist-f6']],
        ['Add a commit that undoes one > *git revert', ['Take back a commit your team already has', 'hist-f6'], ['Cancel a faulty commit and keep it in the history', 'hist-f5']],
      ], 'git restore brings files back to an earlier state. git revert adds a commit that reverses one already made.'),
      tree('Where does each command belong, and which one solves each problem?', 'Two ways back', [
        ['Put files back'], ['Add a commit that undoes one'],
        ['Put files back > *git restore', ['You typed nonsense into a file, not committed', 'hist-f6'], ['You need one file as an earlier commit had it', 'hist-f4']],
        ['Add a commit that undoes one > *git revert', ['A wrong commit is in the shared repository', 'hist-f6'], ['An old commit was a mistake: reverse it', 'hist-f5']],
      ], 'Files come back with git restore. A commit that was already made is reversed by a new one, with git revert.'),
    ],
    [
      number('You write only the first 8 characters of a commit\'s identifier. How many characters do you leave out?', 32, 'The identifier is 40 characters long, and 40 less 8 is 32.', { derive: true, range: [0, 80] }),
      number('Two full commit identifiers stand one after the other. How many characters is that?', 80, 'Each identifier has 40 characters, so two have 80.', { derive: true, range: [0, 200], tolerance: { kind: 'abs', full: 0, half: 16 } }),
    ],
  ],
  'check-branches': [
    [
      pick('Cleo makes a branch only to build the new search. What is such a branch commonly called?', ['A protected branch', 'A default branch', '*A feature branch', 'A draft branch'], 'A branch made to build a feature is commonly called a feature branch or a topic branch.'),
      pick('What is a topic branch usually made for?', ['*To build one feature', 'To hold what is finished', 'To back up the repository', 'To settle a conflict'], 'A topic branch, also called a feature branch, is made to build a feature.'),
    ],
    [
      tree('Eli branched from Dev\'s new-menu. Where do his branch and each commit go?', 'main', [
        ['new-menu (Dev)', ['Dev: add the menu', 'br-f2']],
        ['new-menu (Dev) > *menu-colors (Eli)', ['Eli: change the menu\'s colors', 'br-f2']],
        ['fix-date (Fay)', ['Fay: correct the date', 'br-f2']],
      ], 'A branch is always created from an existing one: Eli\'s from Dev\'s, and Dev\'s and Fay\'s from main.'),
      tree('Hana started from Gil\'s unfinished login branch. Where do her branch and each commit go?', 'main', [
        ['prices (Ivo)', ['Ivo: update the price list', 'br-f2']],
        ['login (Gil)', ['Gil: check the password', 'br-f2']],
        ['login (Gil) > *login-page (Hana)', ['Hana: style the login page', 'br-f2']],
      ], 'Every branch is created from an existing branch: Hana\'s from Gil\'s, Gil\'s and Ivo\'s from main.'),
    ],
    [
      says(true, 'A team can set up a branch so that status checks must pass before changes merge into it.', 'A protected branch can require status checks or reviews before changes can merge.'),
      says(false, 'Nobody can ever merge changes into a protected branch.', 'Changes can merge once they meet what the branch requires, such as status checks or reviews.'),
    ],
  ],
  'check-pull-requests-and-review': [
    [
      pick('git clone sets up a link to the repository you copied. What is that remote called?', ['HEAD', 'main', 'upstream', '*origin'], 'git clone creates a local repository with a remote called origin already set up.'),
      pick('What do you have right after git clone has finished?', ['An empty folder, ready for files', '*A local copy of the remote repository', 'A new branch on the server', 'A pull request to review'], 'git clone copies a remote repository to create a local one.'),
    ],
    [
      match('Which decision does each reviewer choose?', ['Comment', 'Approve', 'Request changes'], [
        ['"This is ready to merge."', 'Approve', 'pr-f4'], ['"Please fix this bug before it merges."', 'Request changes', 'pr-f4'], ['"A general thought, and no decision from me."', 'Comment', 'pr-f4'],
      ], 'Approve means ready to merge, Request changes names what to address first, and Comment is general feedback.'),
      match('What does each review decision mean for the author?', ['Fix the feedback, then merge', 'Read it: nothing is decided', 'The change may be merged'], [
        ['Request changes', 'Fix the feedback, then merge', 'pr-f4'], ['Comment', 'Read it: nothing is decided', 'pr-f4'], ['Approve', 'The change may be merged', 'pr-f4'],
      ], 'An approved change is ready to merge, requested changes come first, and a comment is only general feedback.'),
    ],
    [
      says(false, 'Code owners are asked automatically to review every draft pull request.', 'Code owners are not automatically asked to review drafts.'),
      says(true, 'As long as a pull request is a draft, it cannot be merged.', 'Draft pull requests cannot be merged.'),
    ],
  ],
  'check-conflicts': [
    [
      // (the markers are its cards: a column's name can't hold < or >)
      match('Where does each conflict marker stand?', ['Between the two changes', 'After the change that came in', 'Just before your own change'], [
        ['<<<<<<< HEAD', 'Just before your own change', 'con-f3'], ['=======', 'Between the two changes', 'con-f3'], ['>>>>>>>', 'After the change that came in', 'con-f3'],
      ], 'Your change comes after <<<<<<< HEAD, ======= separates the two, and >>>>>>> ends the change that came in.'),
      match('A file reads: <<<<<<< HEAD, Monday, =======, Tuesday, >>>>>>>. What is each part?', ['The change that came in', 'Your change', 'The line between the two'], [
        ['Monday', 'Your change', 'con-f3'], ['Tuesday', 'The change that came in', 'con-f3'], ['=======', 'The line between the two', 'con-f3'],
      ], 'What follows <<<<<<< HEAD is yours. What stands between ======= and >>>>>>> came in from the other side.'),
    ],
    [
      flow('You decide to keep the other person\'s change. How do you finish the merge, step by step?', [
        ['First', 'Keep one change and delete the markers.', 'Delete your lines and the markers', 'con-f4'],
        ['Then', 'Adding the file marks it as settled.', 'git add the file', 'con-f5'],
        ['Finally', 'The commit finishes the merge.', 'git commit', 'con-f5'],
      ], ['Leave the markers in as a note'], 'Keep the change you want, delete the markers, then add the file and commit.'),
      flow('You want new words in place of both changes. What do you do, step by step?', [
        ['First', 'You may write something new to replace both.', 'Write the new words over both changes', 'con-f4'],
        ['Then', 'No marker may stay in the file.', 'Delete the three markers', 'con-f4'],
        ['Finally', 'Adding and committing finishes the merge.', 'Add the file and commit', 'con-f5'],
      ], ['Commit first, delete the markers later'], 'You may write something new to replace both changes. Delete the markers, then add the file and commit.'),
    ],
    [
      says(false, 'A few very large commits cause fewer conflicts than many small ones.', 'Smaller commits help a team have fewer conflicts.'),
      says(true, 'Pushing your work as soon as it is done helps to avoid conflicts.', 'Pull often, use topic branches, make smaller commits, and push work when it is done.'),
    ],
  ],
})
