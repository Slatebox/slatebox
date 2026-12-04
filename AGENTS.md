# Slatebox app: notes for agents

Working notes for people and agents who change this app. CLAUDE.md has the engine, test and settings basics.

## Learn (courses)

### Standing rule for every course: actually useful, varied and fun (owner, 2026-12-04)

A course must not be a "one hit wonder" where every smart component asks the learner to drag a chip into the right
column. Each interaction is chosen for the concept it teaches and collects the answer in a way that helps convey that
concept. This applies to every course: library courses, team courses built with the agent, and public courses.

1. **Concept first.** Each interactive step names what it teaches (`teaches`: when, how-much, stance, priority, is-a,
   flow, leads-to, two-factors, spot, depends, decide, recall, reflect). Pick the interaction from that concept, never
   by habit. The `FIT` table in `web/app/imports/api/common/learn/course-quality.mjs` maps each concept to the kinds
   that teach it. The quality gate, the course builders and their prompts all use that one table.
2. **Better than a column.** Each kind has one line saying what it shows that a column sort cannot
   (`BETTER_THAN_COLUMN`, and each catalog entry). If the concept really is "pick one of four", a column is fine. The
   rule caps columns, it does not ban them. One exception: a confidence scale fits no concept in `FIT` (so it fails
   `interaction-fit`); ask where the learner stands with a spectrum instead, paired before and after (`pairsWith`) to
   show how far they moved.
3. **Useful after the course.** Every kind is a real native smart component that a team can use on its own slate:
   catalog, plus `add_component` through chat, MCP and exec. Where it fits, the learner's result stays useful: the
   risk map they built, the ranking the class agreed on, the reflection that seeds the retro.
4. **Delight on every contribution.** A ripple on each placement, a reveal moment and a pass burst
   (`web/app/imports/api/common/delight.mjs`, `DELIGHT_EVENTS` per kind), all safe with reduced motion (a still glow
   instead of motion). A component never says right or wrong before it has graded the answer.
5. **Variety is checked by machine.** `courseQuality()` holds every course to these items:
   - `interaction-variety`: at least `VARIETY_MIN` distinct kinds (10 min: 3, 15 min: 4, 30 min and library courses: 6).
   - `interaction-runs`: no more than 2 interactive steps of the same kind in a row.
   - `column-share`: column boards (poll, confidence, predict, one-answer check, sort) are at most 40% of all
     interactions.
   - `interaction-fit`: each kind fits its `teaches`, and its data fits too (for example, timeline chips are not all
     one year, an estimate's answer is not at a range end, a tree is at least two levels deep).
   - `interaction-useful` (a warning): courses of 15 minutes or more leave something to keep or share.

   Library scripts are reworked to pass before they ship again. Never loosen these checks to get a course through:
   change the course instead.
