// Two things in one request (2027-01-01): design_fill has `another`, what else is asked for beside the page (design:fill, :fillEarlier), and design:apart is new, that question alone. Every other site kept its bytes.
// What names a card or a column is about the board (2026-12-31): laneChat's tool says it at `elsewhere`. And it takes the `language` the person writes in. Every other site kept its bytes.
// A board's own agent marks a request that is not about its board (2026-12-31): laneChat's tool has `elsewhere`, its instructions one sentence more. Every other site kept its bytes.
// The language of a plan (2026-12-31): propose_plan on a new slate has a `language`, so the drawing beside a German board is German too.
// start:talkFirst, :talkSite and :talkPlan were captured again, here and in start-talk-designs.golden.json, with
// `node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs scripts/ai-request-golden.mjs --prompts`.
// Every other site kept its bytes.
// 3D on by default (feat/3d-on-by-default-1225, 2026-12-25): the sites are asked as a server nobody has set up asks them, which
// has 3D now. Captured again: exec:first, exec:fix and exec:noChange (a note's solid, the slate's space3d and a least size of 2,
// in the exec client's typings), the seven presentation plan and refine sites (presentation.depth, and a step's lift), and
// presentation:points and :pointsBrief (each point's looks). The prompts are those of a server with 3D since 2026-12-22; no
// other site, and no call site, changed a byte.
// An empty slate while the agent asks (feat/chat-flow-1226, 2026-12-26): the start talk is told the person's words are its first
// message and the slate is empty (they are no note on it any more); that one sentence changed in start:talkFirst, :talkSite and
// :talkPlan, here and in start-talk-designs.golden.json. Every other site kept its bytes.
// 2026-12-27: whether an ask needs facts only the person knows (own-facts.mjs) is decided in every drawing call. With
// SLATEBOX_OWN_FACTS=0, as here, every site kept its bytes (ownFacts:tool, ownFacts:sheet, ownFacts:again and ownFacts:page are new, the decision's own words);
// on, each tool gains its four fields and nothing else changes: the test below says so for every site.
// The engine that has 3D (feat/solid-1221): a glow's place has its limits and a text line's color its kind (a note's least
// size is still 20 while 3D is off), so exec:first, exec:fix and exec:noChange were captured again with
// `node --import ./scripts/one-engine.mjs scripts/ai-request-golden.mjs --prompts`; the diff in each is those comments of
// the exec client's typings, nothing in it named 3D (off then), and every other site kept its bytes.
// Designs made in steps (feat/beautiful-designs-1221, 2026-12-21): eleven sites born in the registry (prompts/design.mjs) and
// recorded new (design:idea, :ideaRetry, :ideaAgain, :rough, :roughRetry, :main, :rest, :redraw, :stranger, :pick, :repair);
// every site before them kept its bytes.
// 2026-12-22: the design sites were captured again after their review (a price stays beside what it is for, every "no" is
// kept, and the sentence and place for a photo are gone: those pages are drafted the older way). Every other site kept its bytes.
// 2026-12-25: design:idea, :ideaAgain and :ideaRetry were captured again (fix/design-r2-words): spelling is the server's list and
// everything else stays as typed, and a line about the person becomes a line for the reader. Every other site kept its bytes.
// The same day, the three repairs joined (train/design-r2-1225): the idea prefers type, patterns and plain objects, the stranger says
// what is drawn and who would know it (design:stranger), and design:same is new. Only design sites changed.
// 2026-12-27: exec:first, exec:fix and exec:noChange gained four names in the plan's two shape lists (cloud, cross, speechbubble,
// twowayarrow: the shape menu's own outlines, shape-words.mjs withMenuShapes). Every other site kept its bytes.
// 2026-12-26: a design begins as one of our finished pages (design-leap): two sites born in the registry and recorded new,
// design:fill and design:fillMend (server/design/ready/ask.mjs); every site before them kept its bytes.
// 2026-12-27: design:fill and design:fillMend were captured again (design-leap2/words): a newsletter tells only what was told, and lists are
// shown with examples; design:fillCheck is new (each sentence read once more). Every other site kept its bytes.
// 2026-12-26: design:idea, :ideaAgain and :ideaRetry were captured again (design-bar/words): the model sorts out what was said to us first
// (a notes list in its answer), a page of a kind says what it is, and four examples. Every other site kept its bytes.
// 2026-12-26 (design-bar/drawings): the idea gets the list of our own drawings and names one (ourThings, thing), the drawing step keeps what it
// draws whole and off the words, and design:judge is new (design.judge, design_judge). Only design sites changed.
// The same day "resume" joined the designs the start talk may name (feat/cards-resumes): one word more in the `design` list of its
// three sites in start-talk-designs.golden.json, nothing else in them.
// 2026-12-30: exec:first, exec:fix and exec:noChange name one plan more, DeleteBoardPlan (a board can be deleted). Every other site kept its bytes.
// The agent says what is a design (train/designs-1222): with designs on (SLATEBOX_DESIGN, design/flag.mjs) the start talk's rules and
// its propose_plan tool's `design` field say when to set it on a slate board and that a sheet to fill in by hand is a grid. Those three
// start:talk sites (first, site, plan) are in start-talk-designs.golden.json; off, as here, every site kept its bytes.
// Several infographics on one slate (train/infographics-1222, 2026-12-22): exec.chat.system says that an update lays out the
// one made last only, and the exec client's declarations carry the title an update answers with, so exec:first, exec:fix and
// exec:noChange were captured again with
// `node --import ./scripts/one-engine.mjs scripts/ai-request-golden.mjs --prompts`; every other site kept its bytes.
// Line label size (feat/edge-label-size-1217, r37 train): the engine's connector keys gained labelFontSize (8 to 72), so
// the exec client's typings declare it and exec:first, exec:fix and exec:noChange were captured again with
// `node --import ./scripts/one-engine.mjs scripts/ai-request-golden.mjs --prompts`; the diff in each is that one
// declaration (two lines), and every other site kept its bytes.
// Infographic wire schemas (fix/infographic-schema-1221, 2026-12-21): infographic:facts, :plan, :retry and :edit carry one
// form per section kind or kind of fact, and their flat schema beside it, so those four were captured again with
// `node --import ./scripts/one-engine.mjs scripts/ai-request-golden.mjs --prompts`; every other site kept its bytes.
// 2026-12-16: recaptured the infographic plan, retry, edit, critique and image accent for explanatory SVGs.
// A guess after its lesson (fix/course-polish-1214, r6 TEST walk C7): the course prompts no longer ask for a prediction
// before the exhibit that answers it, the review no longer calls that fine (it is a finding, and it never advises moving
// a question or a guess before its lesson), and the journey rules say a guess comes right after the moment that teaches
// it, so the seven learn.public sites that carry them (draft, revise, review, improve, draftResources, reviewResources,
// polish) were captured again with `node --import ./scripts/one-engine.mjs scripts/ai-request-golden.mjs --prompts`;
// every other site kept its bytes.
// Presentation from a topic (fix/course-and-chat-edges-1213, A16b): create_presentation with a one-line topic has its
// points planned (presentation.points, presentation.points.user, tool.plan-presentation-points: presentations.js
// planDeckPointsFor), so two sites were recorded new (presentation:points, presentation:pointsBrief) with
// `node --import ./scripts/one-engine.mjs scripts/ai-request-golden.mjs --prompts`; every other site kept its bytes.
// The drawing prompts now distinguish a poll drawn with notes from one that collects votes.
// The start plan keeps live editing explicit. The in-app reply asks for the answer to a question
// before the drawing explanation. The snapshots change these sentences at exec:first, exec:fix,
// exec:noChange and the three start:talk sites, including the designs-on recording.
// The plan tool now fits the 1,000 character limit after rendering, including the full icon list.
// Its description alone changed at start:talkFirst, start:talkSite and start:talkPlan in both recordings.
// Bracketed blanks (fix/walk-followups-c19, 2026-12-06): exec.chat.system says to write real content in every note and
// never leave a blank in square brackets ([Name], [Metric 1]) for the person to fill in (c19 PROD walk: the four-quarter
// roadmap came back full of them), so exec:first, exec:fix and exec:noChange were captured again with
// `node scripts/ai-request-golden.mjs --prompts`; the word diff is that one sentence, and every other site kept its bytes.
// Course choice length (fix/course-choice-length, 2026-12-06): the draft tool says a poll option is 80 characters or
// fewer and a choice is told apart in its first words, and the lean draft keeps every choice to 60, so the six
// learn.public sites that carry the draft tool (draft, draftResources, draftLean, improve, revise, polish) were captured
// again; every other site kept its bytes.
// Lane chat launch day (fix/lanechat-launch-day, 2026-12-06): workshop.lane.system never renames what the message did not
// ask to rename and moves a launch plan's launch day by its Move launch format, so laneChat was captured again (prompt
// sites and call sites); the prompt id is unchanged and every other site kept its bytes.
// Post-to-course fixes (ptc2, 2026-12-06): learn.public:material reads what the person typed beside their post (asked) and
// names a chore like cleaning a garage; two sites recorded new (materialAsked, and draftLean: the draft asked again,
// leaner, after an answer with no course in it). Every other site kept its bytes.
// Conversational parity u5 (2026-12-04): slates.updateSettings gained the view settings (grid, snap, mind map, auto-size,
// follow me, background, line color), so the exec sites' method index line reads uploadedFiles?,… ; no prompt text changed.
// The extraction contract (spec 5.2, slice S5): moving the prompts of custom shapes, board chat and
// drafting, the canvas conversation, the Slatebox agent, presentation planning and library refine
// into server/ai-control/prompts changed no byte the model is sent. The golden was captured from
// 4ffde9cf, before the move, with `node scripts/ai-request-golden.mjs --prompts <that tree>/web/app`; its two library
// sites were captured again when the engine’s edit table gained set_appearance (the refine tool offers every edit),
// and its exec sites when the engine's slate keys gained style and its fonts the slate styles' faces (the exec client's
// typings are generated from the engine contract; no prompt text changed), and again when the plan's operations gained
// descriptions of every field (count required on add_nodes, the fields by kind: smart-component-freeform; declarations only).
// Board reshape in place (feat/board-reshape-in-place, 2026-12-05): lane chat's instructions say to reshape this same board
// (and never to keep a proposal it has not made), its tool gained reshape, and exec's plan types name reshape_workshop,
// so laneChat and exec:first, exec:fix and exec:noChange were captured again; no other site changed a byte.
// Pros and cons weigh (library-clean, 2026-12-02): the engine's edit table gained set_weighing (and lane chat its
// phrases), so laneChat and the two library review sites were captured again; no other site changed a byte.
// Infographics on the canvas-polish/agent-places/multi-team main (2026-12-03): six sites born in the registry
// (infographic:facts, :plan, :retry, :edit, :critique, images.accent:hero); the start plan offers the infographic kind;
// the exec sites' typings carry both branches' actions. Every other site kept its bytes.
// Infographics G2 (2026-12-03): infographic:facts (claims about named products need a source), :plan and :retry (no array
// counts in the plan schema, the 6,000 cap, shapeRetries 1, comparison cells cite facts) and :edit (its kinds help, no
// array counts on the wire) were captured again; every other site kept its bytes.
// Infographic assessment (TEST v2.10.11, 2026-12-05): infographic:facts (a slatebox.com compare page is Slatebox's own
// comparison, its claims recorded with it as their source), :plan and :retry (words about a named product say only what a
// fact says; a comparison ask is a comparison section; two or three data sections; a count asked for kept exactly; a
// small hero band; a timeline's when is never its name; the look that suits the topic first) were captured again with
// `node scripts/ai-request-golden.mjs --prompts`; every other site kept its bytes.
// Review of fix/infographic-keep (2026-12-06): infographic:facts (a fact about a named product copies its source words
// into quote; record_facts quote says so) captured again; every other site kept its bytes.
// A part's own fallback model (2026-12-03): presentation plans carry hedgeAfterMs (20 s) in their request options, so the
// seven presentation sites were captured again; no prompt, schema or text changed, and every other site kept its bytes.
// Gemini 4 Neon as the presentation fallback (2026-12-03): the hedge moved to 12 s and plans carry a fallbackDeadline (60 s,
// kept as whether it was set) and onFallback in their request options, so the seven presentation sites were captured
// again; no prompt, schema or text changed, and every other site kept its bytes.
// The interview (S2, 2026-11-26) added three sites of its own (interview:start, interview:startKnown, interview:turn): its
// prompts were born in the registry, so they were recorded new, and every site before them kept its bytes.
// For you (S4, 2026-11-26) added four (personal:suggest, personal:suggestDismissed, personal:draft:component,
// personal:draft:grid), born in the registry too; its four personal.ideas.* actions joined the exec client, so the three exec
// sites' tool index lists them (and, to stay within its budget, now names the agent tasks methods in one line, inputs in
// describe; the shapes methods the conversation calls keep their lines): generated from the registry, no prompt text changed.
// The wide gallery (2026-11-26) gave every gallery card its planner hint (connectors:plan:<card> after the first
// eight), and learning from a connected tool (S3) two sites of its own (profile.sources:look, :lookKnown): all born
// in the registry, recorded new, and every site before them kept its bytes. Learning from a data export (S3, same day)
// added two (profile.import:linkedin, :known), born in the registry and recorded new; every site before them kept its bytes.
// The start page (S6, 2026-11-26) added five (start:first, start:known, start:plan, tile:draft:component, tile:draft:grid):
// the use-case interview's turns and a tile's board drafted, born in the registry; every site before them kept its bytes.
// Its review (same day) recorded those five again: the agent's earlier questions wrapped as data, each board named in the
// plan (and that name reaching its draft), single questions, and the money, printable-page and change-the-plan lines.
// The read-only viewer app (108c91b8, 2026-11-26) added the slates.live action to the action contract, so the three exec
// sites' generated tool index gained its line (slates.live({shareId}): Watch a slate live); recorded again, no prompt text changed.
// Photo notes (2026-11-27) gave add_nodes its photo field (a picture the host stored): the three exec sites' plan typings,
// generated from the engine contract, name it; recorded again, no prompt text changed.
// Gradient and picture backgrounds (ba3f0046, 2026-11-27) gave update_slate its gradient and picture background, and projects
// (370990e4, 2026-11-27) added nine projects.* methods and projectId on slates.create, copy, list and importMermaid:
// the three exec sites' typings and tool index are generated from the registry and the engine contract, and to stay within
// its budget the index now names the ai and components methods in one line each, inputs in describe; recorded again,
// no prompt text changed.
// Recipes (2026-11-28) added nine sites (recipes:<recipe>:<purpose>): each recipe's instruction moved from its run into the
// registry (prompts/recipes.mjs) so administrators see and edit it, born there and recorded new; every site before them kept its bytes.
// Slatebox Live (2026-11-29) added three sites (live:build, live:recap, live:steer): folding a window of a call into the
// ledger, the recap and a typed instruction (enterprise/live/requests.mjs), born in the registry (prompts/live.mjs) and
// recorded new; every site before them kept its bytes.
// Its smart components and steering (P5, same day) recorded live:build and live:steer again: a decision row now carries
// its status (proposed or agreed, for the decision log's lanes) and a typed instruction reads into focus-on and stop-topic
// too; only those two sites' Live texts changed, and every other site kept its bytes.
// The Zapier API (2026-11-29) gave slates.list its sort and slates.importMermaid its outline: the three exec sites'
// generated tool index lines for those two methods changed; recorded again, no prompt text changed.
// Diagram imports (2026-11-29) added slates.importDiagram (draw.io, Visio, Lucidchart, Excalidraw, tldraw, Graphviz,
// PlantUML, XMind, FreeMind, OPML files): the three exec sites' generated tool index gained its line; recorded again,
// no prompt text changed.
// The security properties (2869d2c6, 2026-11-29) added security.get, set and draw, and the import's review (same day)
// shortened slates.importDiagram's line: to stay within the budget the index names suggestions.decide and
// profile.settings.get in one line each, inputs in describe; recorded again, no prompt text changed.
// With slates.view (show_slate, same day) beside it, the import's line takes no fileName (the format comes from the file)
// and the title Import, and the exec tool's lead says "Create and edit slates (... project plans, slides, boards)";
// recorded again, no prompt text changed.
// Build your own recipe (2026-11-29) added two sites (recipes:custom:draft, recipes:custom:shape): a person's words into
// a recipe's spec, and what its agent makes from what it read, born in the registry (prompts/recipes.mjs) and recorded
// new; every site before them kept its bytes. The same day the library gained library.setAudience and recipes as a kind
// (save_library_draft, use_library_item and list_library say so): the three exec sites' generated tool index lines for
// those methods changed; recorded again, no prompt text changed.
// Its review fixes (same day) changed recipes:custom:draft's text (urgent is a priority, an event only starts a run,
// a recipe keeps its own new slate, leftOut over cannot), and the three exec sites' tool index (presence.* and
// security.* as main has them, and slates.issueInvite titled Invite so slates.* keeps its lines within the budget
// with library.setAudience named); recorded again, and every other site kept its bytes.
// A recipe built from words opening a pull request with its diagram (2026-11-30) changed recipes:custom:draft's write line
// (github.pull_request to a repos slot, its one .mmd or .md path, mode approve); recorded again, and every other site kept its bytes.
// Its review (same day) recorded that site again: the file is a new one of its own, never a readme, an agents file or
// another file people keep, nor one in a hidden folder; every other site kept its bytes.
// Auto-organize with the agent (2026-11-30) added two sites (projects:organize, projects:organizeWish): a project's
// slates as data, and the person's own words apart; every other site kept its bytes.
// Agent parity 2 (2026-11-30) changed the exec tool's generated text only: its rules say describe has every method
// (`describe`: every method, full types.), slates.updateSettings joined the client (an agent changes a slate's
// settings), and moving a team (team.export, teamImports.*) became a tool-only toolset to keep the index in its budget;
// the three exec sites (exec:first, exec:fix, exec:noChange) were recorded again, no prompt text changed, every other
// site kept its bytes.
// Living architecture's architect (2026-12-01) replaced recipes:github-architecture:module_label (naming a folder from its
// file names) with two sites born in the registry (recipes:github-architecture:architecture_system, :architecture_container):
// recorded new; every other site kept its bytes.
// Picture or document to diagram (2026-11-30) added four sites (vision:picture, vision:pdf, vision:document,
// vision:revise): a picture, a PDF, a document's words and a draft, each with the person's words apart as data;
// every other site kept its bytes.
// Freehand ink (gap W3.3, 2026-12-01) gave add_nodes its ink field (one pen or highlighter stroke) and the plan a
// tidy_ink kind: the three exec sites' plan typings, generated from the engine contract, name them; recorded again, no
// prompt text changed, every other site kept its bytes.
// Walkthroughs (2026-12-01) added one site (walkthrough:summary): a recording's chapters and what was said in each,
// as one data variable; every other site kept its bytes.
// The start conversation (2026-12-02) added three sites (start:talkFirst, start:talkSite, start:talkPlan): a new slate's
// first message, a turn with the site the person named as outside data, and the plan due, born in the registry
// (start.talk.*, start.interview.first, tool.talk_*); every other site kept its bytes.
// Deeper architecture levels (2026-12-02) added one site (recipes:github-architecture:architecture_modules): naming the
// code concepts inside one part from their folders, file names and what they hold, born in the registry; every other
// site kept its bytes.
// Gamma back in the gallery (2026-12-02) changed connectors.recipe.gamma: Slatebox sends the notes as inputText itself,
// so the planner gives a title and, only when asked, how; connectors:plan:gamma recorded again, every other site kept its bytes.
// Whiteboard photos as sticky notes (2026-12-02) changed the four vision sites (vision:picture, vision:pdf,
// vision:document, vision:revise): vision.diagram.system asks for the picture's source, each shape's role and each
// sticky's color, and draw_diagram's schema lists them; recorded again, every other site kept its bytes.
// Infographics (2026-12-02) added six sites (infographic:facts, :plan, :retry, :edit, :critique, images.accent:hero), born in
// the registry (prompts/infographic.mjs) and recorded new. The canvas conversation's instructions gained the line that makes
// an infographic with infographics.create (exec:first, :fix, :noChange), and the start conversation on a new slate the
// infographic kind (start:talkFirst, :talkSite, :talkPlan): those prompt texts changed and were recorded again. The two
// library sites were recorded again for the installed engine's set_weighing edit (their generated edit table; no prompt
// text changed), which the golden lacked on main. Every other site kept its bytes.
// The infographics engine (feat/infographics-engine: paint, type, artwork, role and part note keys, the infographic slate
// key) widened the operation schema the canvas conversation reads, so exec:first, :fix and :noChange were recorded again
// against that engine build; no prompt text changed. Every other site kept its bytes.
// The infographics reviews (2026-12-02) changed the infographic prompts on purpose: a percent change is a computed
// method (facts), sections and callouts may name an icon and a note, every portrait page has a hero (plan), and the
// tools' schemas say so (retry, edit). infographic:facts, :plan, :retry and :edit were recorded again; every other site
// kept its bytes.
// Knowledge checks (Learn U2, 2026-12-03): the engine's edit table gained set_quiz, set_rule's questions and the answer
// rule kind, so the two library sites (their generated edit table; no prompt text changed) were recorded again. Every
// other site kept its bytes.
// Slatebox Classes (2026-12-03) added one site (roster:picture): a picture of a class roster read into first names and
// last initials with one forced read_roster call, born in the registry (vision.roster.*, tool.read_roster); every other
// site kept its bytes.
// Public courses (u05, 2026-12-03) added six sites (learn.public:scope, :research, :researchSource, :draft, :revise,
// :review), born in the registry and recorded new; every site before them kept its bytes.
// A course IS a slate (public courses u05 on the course-slate base, 2026-12-04): the course builder drafts no component
// step (every piece of feedback is a native board compileCourse draws), so learn.public:draft lost its component list
// and both learn.public:draft and :revise lost the component fields of their step schema; every other site kept its bytes.
// The public course quality fix (2026-12-04): learn.public:draft reads each confirmed page's words, the rubric, the
// finale, round 2's kinds and a length plan (its user prompt gained plan; its tool schema round 2's fields and a 32k
// cap); :research asks for fact-bearing check phrases from four or more organizations; :review reads the course with
// its section checks; :revise and :review read the page words (the sources catalog). One site was born in the
// registry: learn.public:improve (the self-review's rewrite, learn.public.improve.user). Every other site kept its bytes.
// The research regression on TEST v2.10.6 (2026-12-05): one site was born, learn.public:researchRetry (the simpler second
// research ask after an answer with no candidate in it: learn.public.research.retry after the research system text).
// Every other site kept its bytes.
// Every prompt in the registry is asked for by one of those recordings, so every one is proven; and
// a published version really reaches the request, while no published version (or no snapshot)
// serves the built-in text. (The recordings no longer carry a provider, model or fallback per call:
// which model answers is chosen in Admin → AI control, not at the call site.)
// The learning boards (course-slate A1, 2026-12-04): the library gained the Learn category and the engine's edit table the
// tally, reveal and write rules (add_rule, set_rule), so the three library sites (component, locked, slate) were captured again;
// every other site kept its bytes.
// Exec-first MCP (2026-12-04): the exec tool's lead names every Slatebox area in plain words (presentations, smart
// components, courses, rooms, integrations and the rest), and a folded namespace's line names its methods in braces with
// the head saying once that their inputs are in describe, so exec:first, :fix and :noChange were recorded again; no
// prompt text changed. Every other site kept its bytes.
// Course interactions, round 2 (2026-12-04, owner: "vary how this data is collected in a meaningful and fun way"): the
// builders pick each interaction from the concept it teaches. learn:outline (and its source variant) says concept first;
// learn:step and its feedback variant vary the check question kinds (runMax, columnShare from course-quality.mjs);
// learn.public:draft and :revise carry the shared FIT table (fitPromptText) and a teaches field on steps and questions;
// learn.public:review scores engagement as varied interactions that fit their concept. Those seven sites were
// recorded again; every other site kept its bytes.
// A kind they name wins (launch walk, 2026-12-05: "A mind map for our team offsite: goals, agenda, budget…" built a
// kanban): start.talk.system says a named mind map, flowchart, org chart, timeline, Gantt chart, journey map, diagram or
// presentation is a slate whose brief names it, and a kanban or a retro a component. start:talkFirst, :talkSite and
// :talkPlan were recorded again; every other site kept its bytes.
// US spelling (2026-12-05): start.talk.system gained one line asking for American English (color, center, favorite, organize)
// and agent, not AI, for Slatebox's assistant (the low-effort start talk wrote centre, favourites, colour in its briefs), so
// start:talkFirst, :talkSite and :talkPlan were recorded again; that line is their only change. Every other site kept its bytes.
// Node push-ins (2026-12-05): presentation.segments plans focus segments after group segments (one key note each, with a
// detailLine, at most 12 group and 10 focus segments, no two overviews in a row), presentation.art names the focus layout,
// the plan tool gained detailLine and the step layouts list focus; so the seven presentation sites were recorded again.
// Every other site kept its bytes.
// Push-in review (2026-12-05): presentation.segments says a detailLine is only what the slate says or plainly follows
// from it (never invented numbers, names or dates) and is left empty when the slate says nothing more, so the five
// presentation sites that send it were recorded again. Every other site kept its bytes.
// Course builder depth (2026-12-05, the publish gate marked drafts down for depth): learn.public.draft.system asks for
// depth from the pages (facts taught before they are asked about, a skill taught stage by stage), counts columns, and
// names what the boards draw (choices of 60 characters or fewer; a pipeline of three or four stages, its tool schema
// too); learn.public.improve.user teaches substance inside the steps already there. learn.public:draft, :revise (the
// shared step schema), :improve and :researchRetry (the simpler second ask now also follows an answer whose sources too
// few held up) were recorded again; every other site kept its bytes.
// Rubric in the loop (2026-12-05, approach B): learn.public.draft.system carries the review's own rubric paragraph
// (a server value, rubricText) and what separates a 4 from a 3, shown on an imaginary example; the self-review's polish
// is a new site, learn.public:polish (learn.public.revise.system with the new learn.public.polish.user), born in the
// registry and recorded new. learn.public:draft and :improve were recorded again; every other site kept its bytes.
// The drawing an app shows (2026-12-29): slates.get's typing names its new optional input, drawn, so exec:first, :fix and
// :noChange were recorded again, no prompt text changed; every other site kept its bytes.
//
// 2026-12-29, a new person's first drawing: the start talk's brief of an architecture names its levels in words (it said L1, L2, L3,
// and those stood on people's notes), and the canvas conversation is told to put no codes before words and to draw notes added
// beside others like them. Only those sentences were changed in the goldens; every other site kept its bytes.
// The same day: the start talk and the drawing are in the language the person wrote in (a German sentence got an English board; the
// talk's line asked for American English whatever they wrote).
// A day later: the start talk asks about a website only when a company, a shop, a product or a website is named as one; start:talkFirst, :talkSite and :talkPlan
// were recorded again, that sentence their only change.
// The same day: a comparison whose numbers nobody gave is planned as a table to fill in, never as an infographic; the same three again.
// The same day: how a system works, or what it is built of, is planned as a drawing of its parts, never as lanes; the same three again.
// 2026-12-30: design:fill and design:fillEarlier were captured again: the drawings are offered by what they show ("birthday cake", "pottery
// wheel"). Every other site kept its bytes.
// A board of real people or things (2026-12-31): the cards they gave and no others, or one card that says it is an example. The
// two board drafts say so, the start page's and For you's drafts no longer say the opposite, and own.facts.missing holds the same
// rule: draft:lanes, draft:component, personal:draft:*, tile:draft:* and ownFacts:tool were recorded again (and draft:lanes and
// draft:component in call-sites.golden.json); every other site kept its bytes.
// That one card names nobody (the same day): a role, a kind or a stage stands there, and the start page's and For you's drafts make no
// exception from inventing no names. The same sites were recorded again.
// Arrowheads (2026-12-31): exec.chat.system says that a line has its head at the end it leads to, and at both ends only where things
// go both ways (a process that runs one way came with two heads on every line). exec:first, exec:fix and exec:noChange alone.
// Made-up people and companies somebody asks for may have names (2026-12-31), the same words for both: ownFacts:tool alone.
// The same day: the start talk asks only for something that is missing and otherwise plans at once, with what it took in next; the same three
// again. The three exec sites too: no made-up count or file name, except in a drawing asked for as an example, which says so.
// The same day: a component whose lanes are the phases of one job starts every card in its own phase (all of them stood in the first); draft:component,
// personal:draft:component and tile:draft:component recorded again, here and in call-sites.golden.json.
// 2026-12-30: a line's label is one to four words, and a second drawing in the same scale takes the first one's measures; the three exec sites again.
// The last day of the year: with designs on, the start talk says that a flyer and a board with the jobs are two boards, and that the design's brief names
// no other; the same three in start-talk-designs.golden.json, that sentence their only change.
import test from 'node:test'
// Figures nobody gave (TEST walk 2026-12-21): the canvas conversation, the lane chat and the lane and component drafts say
// never to make up a figure, and the start talk's two plan tools say to promise only what a board holds. The sites that send
// them were captured again with `node scripts/ai-request-golden.mjs --prompts`; every other site kept its bytes.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
// Presentations and infographics publish like courses (2026-12-06) added library.review.feature to the client, so the exec
// tool's generated method index lists it (library.review.{approve, feature, ...}): exec:first, :fix and :noChange were
// recorded again, no prompt text changed, every other site kept its bytes.
// Agent surface (2026-12-11, agents A5/A7): the exec tool's description names "model settings" (not "AI settings") and
// presentations.create takes a topic or an outline ({shareId?,topic?,outline?,…}): exec:first, :fix and :noChange were
// recorded again, no prompt text changed. (start:* differ on the base too: their retries' rejected samples.)
// Interview refusals on the audit row (13bfb0b47, 2026-12-09) return rejected {check, sample} beside each start:* retry's
// code and retryPrompt; it goes to the aiAudit row only, never to the provider: start:first, :known, :plan, :talkFirst,
// :talkSite and :talkPlan were recorded again (2026-12-11), each retryPrompt and all prompt text kept its bytes.
// An infographic is always drawn (2027-01-02): exec:first, :fix and :noChange say a number with no source is marked on the
// page, where they said to ask about it first. That one sentence of the infographic paragraph; every other site kept its bytes.
// A named kind of thing is made first (the owner, 2027-01-02): design:idea no longer stops to ask, its question stands beside the
// page; the start talk plans "make me a post", and waits only for words that name no thing at all. Every other site kept its bytes.
import { CODE_PROMPTS, CODE_SLOTS, PROMPT_IDS, prompts, promptRef, promptText } from '../web/app/server/ai-control/prompts/index.mjs'
import { promptFor } from '../web/app/server/ai-control/resolve.mjs'
import { buildSnapshot, emptySnapshot } from '../web/app/server/ai-control/snapshot.mjs'
import { generateShapes } from '../web/app/server/shapes/shape-core.mjs'
import { createMemoryPlaces } from '../web/app/server/shapes/drawing-places.mjs'
import { refinePrompt } from '../web/app/server/library/refine-ai.mjs'
import { presentationPrompts } from '../web/app/server/methods/presentationRequest.mjs'
import { SURFACES } from '../web/app/server/ai-control/catalogue.mjs'
import { capsPlaceholders } from '../web/app/server/ai-control/lint.mjs'

const here = (path) => new URL(path, import.meta.url)
const recorder = here('./ai-request-golden.mjs').pathname
// The recorder loads app code, so it runs with one engine too (scripts/one-engine.mjs): a linked engine
// checkout finds its peers (react, …) through the app, as in every suite.
const oneEngine = here('./one-engine.mjs').href
// The recorder reads enterprise files too, and those name shared code as Meteor does ('/imports/…').
const enterpriseResolve = here('./enterprise-resolve.mjs').href
const runWith = (env, ...args) => execFileSync(process.execPath, ['--no-deprecation', '--import', oneEngine, '--import', enterpriseResolve, recorder, ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: { ...process.env, SLATEBOX_OWN_FACTS: '0', ...env } })
const run = (...args) => runWith({ SLATEBOX_DESIGN: '0' }, ...args)

test('every prompt site sends the same bytes as before the prompts moved', () => {
  const golden = readFileSync(here('./fixtures/ai-request/prompt-sites.golden.json'), 'utf8')
  const now = run('--prompts')
  assert.deepEqual(Object.keys(JSON.parse(now)), Object.keys(JSON.parse(golden)))
  for (const [site, request] of Object.entries(JSON.parse(golden))) assert.deepEqual(JSON.parse(now)[site], request, site)
  // the same text, in the same order: what reaches the provider
  assert.equal(now, golden)
})

test('the decision about own facts: on, a drawing tool gains its fields and Ask Slatebox’s instructions one sentence; nothing else changes', () => {
  const off = JSON.parse(run('--prompts')), on = JSON.parse(runWith({ SLATEBOX_DESIGN: '0', SLATEBOX_OWN_FACTS: '1' }, '--prompts'))
  const bare = (value) => {
    if (Array.isArray(value)) return value.map(bare)
    if (typeof value === 'string') return value.replace('write a plausible one the person', 'write a plausible example the person').replace(',"ownFacts":"not_needed"}', '}').replace(/ That never goes for facts only the person knows: ownFacts in the exec call says what to do with those\./, '')
    if (!value || typeof value !== 'object') return value
    const { ownFacts, ownFactsSay: _say, exampleWord: _word, ownFactsFrom: _from, ...rest } = value
    const out = Object.fromEntries(Object.entries(rest).map(([key, item]) => [key, key === 'required' && Array.isArray(item) ? item.filter((name) => name !== 'ownFacts') : bare(item)]))
    // an answer that lacks the facts may come with no program
    if (ownFacts && out.code) out.code = { type: out.code.type, minLength: 1, ...out.code }
    return out
  }
  const drawing = Object.keys(off).filter((site) => site !== 'ownFacts:tool' && JSON.stringify(on[site]) !== JSON.stringify(off[site]))
  for (const site of drawing) assert.deepEqual(bare(on[site]), off[site], site)
  assert.deepEqual(drawing.sort(), ['draft:component', 'draft:grid', 'draft:lanes', 'draft:map', 'draft:release-plan', 'exec:first', 'exec:fix', 'exec:noChange', 'infographic:facts', 'laneChat', 'mapChat',
    'personal:draft:component', 'personal:draft:grid', 'presentation:points', 'presentation:pointsBrief', 'tile:draft:component', 'tile:draft:grid'])
})

test('designs on: the start talk is told what a design is, and nothing else it says changes with them', () => {
  const golden = JSON.parse(readFileSync(here('./fixtures/ai-request/start-talk-designs.golden.json'), 'utf8'))
  const on = JSON.parse(runWith({ SLATEBOX_DESIGN: '1' }, '--prompts'))
  assert.deepEqual(Object.fromEntries(Object.keys(golden).map((site) => [site, on[site]])), golden)
  // the exec client gains the design studio's own methods (scripts/exec-client-render.test.mjs); every other site is as it was
  const off = JSON.parse(readFileSync(here('./fixtures/ai-request/prompt-sites.golden.json'), 'utf8'))
  assert.deepEqual(Object.keys(off).filter((site) => JSON.stringify(on[site]) !== JSON.stringify(off[site])).sort(), ['exec:first', 'exec:fix', 'exec:noChange', ...Object.keys(golden)].sort())
})

test('what is asked for by its name is made, with the question beside it: no prompt about a design says to ask and stop', () => {
  for (const id of ['exec.chat.system', 'design.idea', 'start.talk.system'].filter((one) => CODE_PROMPTS[one])) assert.doesNotMatch(CODE_PROMPTS[id].body, /call nothing|ask one short question and stop|ask what it is for and what it says before you plan/, id)
  assert.match(CODE_PROMPTS['design.idea'].body, /The piece is always made\./)
  const canvas = Object.entries(CODE_PROMPTS).filter(([, { body }]) => /draw it all the same, with a marked blank in their language/.test(body)).map(([id]) => id)
  assert.ok(canvas.length > 0, 'and Ask Slatebox is told so')
  assert.ok(Object.values(CODE_PROMPTS).some(({ body }) => /plan it all the same: what is missing is marked on the page/.test(body)), 'and the start talk')
  assert.ok(!Object.values(CODE_PROMPTS).some(({ body }) => /call nothing: ask in one line/.test(body)))
})

test('every prompt in the registry is one those sites ask for, so the golden proves each one', () => {
  const used = JSON.parse(run('--used'))
  assert.deepEqual(PROMPT_IDS.filter((id) => !used.includes(id)), [])
  assert.deepEqual(used.filter((id) => !PROMPT_IDS.includes(id)), [])
})

test('the registry: S5 surfaces, unique slots, declared variables, no all-caps placeholder tokens', () => {
  const surfaces = new Set(SURFACES.map((s) => s.id))
  for (const id of ['shape', 'workshop', 'workshop.draft', 'canvas', 'agent.slatebox', 'presentation', 'library', 'interview', 'personal.suggest', 'profile.sources', 'profile.import', 'start.interview']) assert.ok(CODE_SLOTS[id], `${id} has prompts`)
  for (const prompt of prompts.list) {
    assert.ok(surfaces.has(prompt.surface), prompt.id)
    assert.equal(CODE_SLOTS[prompt.surface][prompt.slot], prompt.id)
    assert.deepEqual(CODE_PROMPTS[prompt.id], { body: prompt.body, variables: prompt.variables })
    // no all-caps placeholder tokens in the text itself (AGENTS.md); code-made values are variables
    assert.deepEqual(capsPlaceholders(prompt.body), [], prompt.id)
  }
})

// a snapshot as AI control loads it: published heads and versions
const snapshotWith = ({ heads = [], versions = [] } = {}) => buildSnapshot({
  state: { generation: 3 },
  prompts: heads, promptVersions: versions,
})
const use = (snapshot) => prompts.setSource((id) => promptFor(snapshot, prompts.byId[id], CODE_PROMPTS))

test('a published version reaches the request; with none (or no snapshot) the built-in text is sent', async (t) => {
  t.after(() => prompts.setSource(null))
  const added = ' Prefer rounded corners.'
  const v2 = { _id: 'shape.system@2', promptId: 'shape.system', version: 2, body: CODE_PROMPTS['shape.system'].body + added, variables: CODE_PROMPTS['shape.system'].variables }
  const v3 = { ...v2, _id: 'shape.system@3', version: 3, body: 'Draw {{count}} outlines, simply.' }
  const sent = []
  const draw = () => generateShapes({ principal: { userId: 'ana' }, describe: 'a cloud', count: 2 }, {
    request: async (opts) => { sent.push(opts); return { abort: true } }, run: (fn) => fn(), newId: () => 'id', places: createMemoryPlaces({ perHour: 20 }),
  }).catch(() => {})

  use(snapshotWith({ heads: [{ _id: 'shape.system', surface: 'shape', kind: 'system', labels: { published: 2 } }], versions: [v2, v3] }))
  assert.equal(promptRef('shape.system'), 'shape.system@v2')
  await draw()
  assert.ok(sent.at(-1).system.endsWith(added), 'the published sentence is in the system text sent')
  assert.ok(sent.at(-1).system.includes('exactly 2 clearly different takes'))

  // publishing version 3 moves what is sent
  use(snapshotWith({ heads: [{ _id: 'shape.system', surface: 'shape', kind: 'system', labels: { published: 3 } }], versions: [v2, v3] }))
  await draw()
  assert.equal(sent.at(-1).system, 'Draw 2 outlines, simply.')

  // an empty snapshot (the database could not be read) is the code
  use(emptySnapshot())
  await draw()
  assert.equal(sent.at(-1).system, prompts.code('shape.system', { count: 2 }))

  // no published label: version 0
  use(snapshotWith({ heads: [{ _id: 'shape.system', surface: 'shape', kind: 'system', labels: { published: null } }] }))
  assert.equal(promptRef('shape.system'), 'shape.system@v0')
})

test('a published version that does not render falls back to the built-in text, reported once per call', (t) => {
  const reported = []
  t.after(() => prompts.setSource(null))
  const broken = { _id: 'library.refine.retry@4', promptId: 'library.refine.retry', version: 4, body: 'Use the tool {{tool}}.', variables: { tool: { type: 'string', required: true } } }
  const snapshot = snapshotWith({ heads: [{ _id: 'library.refine.retry', surface: 'library', kind: 'retry', labels: { published: 4 } }], versions: [broken] })
  prompts.setSource((id) => promptFor(snapshot, prompts.byId[id], CODE_PROMPTS), { onFallback: (entry) => reported.push(entry) })
  assert.equal(promptText('library.refine.retry'), prompts.code('library.refine.retry'))
  assert.equal(reported.length, 1)
  assert.equal(reported[0].id, 'library.refine.retry')
  assert.equal(reported[0].version, 4)
  // a hot path does not flood health: the same version is reported once, and named as the problem
  for (let i = 0; i < 60; i += 1) assert.equal(promptText('library.refine.retry'), prompts.code('library.refine.retry'))
  assert.equal(reported.length, 1)
  assert.deepEqual({ version: prompts.problem('library.refine.retry').version, message: prompts.problem('library.refine.retry').message }, { version: 4, message: reported[0].error.message })
  assert.equal(prompts.problem('library.refine.system'), null)
  // another broken version is reported again; a version that renders clears the problem
  const broken5 = { ...broken, _id: 'library.refine.retry@5', version: 5 }
  const next = snapshotWith({ heads: [{ _id: 'library.refine.retry', surface: 'library', kind: 'retry', labels: { published: 5 } }], versions: [broken5] })
  prompts.setSource((id) => promptFor(next, prompts.byId[id], CODE_PROMPTS), { onFallback: (entry) => reported.push(entry) })
  promptText('library.refine.retry')
  promptText('library.refine.retry')
  assert.deepEqual(reported.map((r) => r.version), [4, 5])
  const fixed = snapshotWith({ heads: [{ _id: 'library.refine.retry', surface: 'library', kind: 'retry', labels: { published: null } }] })
  prompts.setSource((id) => promptFor(fixed, prompts.byId[id], CODE_PROMPTS))
  assert.equal(prompts.problem('library.refine.retry'), null)
})

test('the call sites render through the registry with the values they used to splice in', () => {
  const component = { kind: 'component', title: 'T', summary: 'S', category: 'decide', categoryLocked: true }
  const text = refinePrompt(component, null)
  assert.match(text, /^You help an administrator of Slatebox review a /)
  assert.match(text, /The category is locked to /)
  assert.doesNotMatch(text, /\{\{|\}\}/)
  const planned = presentationPrompts({ layout: { nodes: [{ nodeId: 'a', description: 'A', metrics: { bbox: { x: 0, y: 0, width: 1, height: 1 } }, childrenNodes: [] }] }, scenes: [{ nodeIds: ['a'] }], isTemplate: true })
  assert.match(planned.user, /This slate is based on a template/)
  assert.match(planned.user, /presents in this order, each lane with the notes on it: a\. Present one segment per lane/)
  assert.deepEqual(planned.systemRefFor({ intentionId: 'dynamic' }), { system: 'presentation.system.dynamic@v0', segments: 'presentation.segments@v0', art: 'presentation.art@v0', depth: 'presentation.depth@v0' })
})
