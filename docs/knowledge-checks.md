# Knowledge checks

A knowledge check is a smart component: a board of columns whose cards are answer chips. Learners move each chip
into a column (a choice, an ordered slot or a match target) and submit. Slatebox grades the attempt on the server
and answers with a score ("3 of 4"), which chips are right, and a sentence for each question. Knowledge checks are
part of Slatebox Learn, free for everyone and MIT licensed.

## What is on the board, and what is not

The board holds the questions (`workshop.quiz`: practice or graded, the tray chips start in, and for each question
its prompt, its columns, what those columns say on that question, and its chips) and one `answer` rule saying how
each question is graded (`single`, `multi`, `truefalse`, `order` or `match`), an optional explanation, and the
`keyRef` its answer is kept under.

The answers are never on the board. Everyone who can open a slate can read its board (the live canvas,
`get_slate`, exports, the library, versions), so the answers live in a separate key store that only people who can
edit the slate read. The engine refuses a board whose answer rule holds an answer.

When a team moves to another server its answers move too, only in an encrypted file: see
[Quiz answers](team-export.md#quiz-answers). People's scores move the same way, each to its own person only; what they answered
stays: see [Quiz results](team-export.md#quiz-results).

A learner's placements are theirs alone. The board everyone sees never moves when someone takes the check.

## Making one

- `draft_smart_component` with `kind: "quiz"`: give the questions and their answers. Single
  `{prompt, choices, answer}`, true/false `{prompt, answer: true|false}`, multi `{prompt, choices, answer: [...]}`,
  order `{prompt, items}` (first to last), match `{prompt, targets, pairs: [{item, target}]}`, each with an optional
  `explain`. `grading` is `practice` (the board may warn while chips are placed) or `graded`.
- Chat and `edit_slate` (workshop_edits): `set_quiz` sets the questions; `add_rule` with
  `{kind: "answer", questions: [{qid, type, explain?, key}]}` adds the grading. Each `key` is taken out of the edit
  and kept in the key store, never on the board. `set_rule` with `questions` reshapes it the same way.
- `set_check_key` and `get_check_key` (people who can edit the slate, and their agents) set and read the answers by
  keyRef: `{lane}` for single and true/false, `{lanes}` for multi, `{order}` for order, `{pairs}` for match.

## Taking one

On the canvas the check shows one question at a time, as the board itself: the question is its title, its columns
say what they mean for that question, and the chips sit where you put them. Drag each chip into the column you
choose, turn the questions with ‹ and › in the check strip, and Submit. Each chip you placed then shows a green or
red ring, the strip says your score and each question's sentence, and Try again opens a new attempt. Anyone who
cannot edit the slate takes its check this way, and on a course's check step everyone does (the course bar sits
above the strip). Your chips move only for you, on a view-only slate too; the board everyone else sees never moves.

You can answer with the keyboard too. Tab into the check strip: a row of the question's answer chips shows itself.
Arrow keys (or Home and End) choose a chip, Enter or Space picks it up, arrow keys choose a column ("Not answered"
takes a chip back), and Enter or Space puts it there. Escape puts the chip down where it was. A screen reader hears
each step. The answer is the same one a drag makes, so the canvas moves the chip too.

Agents and scripts take a check with the same actions:

| Tool | Action | What it does |
| --- | --- | --- |
| `start_check_attempt` | `learn.startAttempt` | Your open attempt, or a new one (n + 1) after a submitted attempt. |
| `answer_check` | `learn.answer` | Where your chips are, all at once, on the attempt's revision (`rev`). |
| `submit_check` | `learn.submit` | Graded on the server: score, marks and a sentence per question. Never the answers. |
| `list_check_attempts` | `learn.attempts` | Your attempts; editors may list everyone's scores (never their placements). |

Anyone who can open the slate takes its checks, guests included. An attempt that an agent started, answered or
submitted is marked `via: "agent"`: it counts as practice and never earns a certificate.
