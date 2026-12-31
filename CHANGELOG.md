# Changelog

All notable changes to Slatebox, the app at app.slatebox.com and the self-host image
`ghcr.io/slatebox/slatebox`, are recorded here. The npm packages keep their own changelogs:
[packages/slatebox/CHANGELOG.md](packages/slatebox/CHANGELOG.md) (the `slatebox` installer and CLI)
and [packages/slatebox-mcp/CHANGELOG.md](packages/slatebox-mcp/CHANGELOG.md) (the `slatebox-mcp`
MCP server).

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project
adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html). Release sections are generated
from [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/) by
[git-cliff](https://git-cliff.org) ([cliff.toml](cliff.toml)) when a release is cut with
`scripts/release.mjs`; notes written by hand under [Unreleased] become that release's highlights. See
[docs/releasing.md](docs/releasing.md).

About the version numbers: 1.3.21 (July 2026) and the versions before it were releases of the hosted
app. The self-host image previews 0.1.0 to 0.2.2 (November 2026) were built from the line that
followed. The [Unreleased] notes summarize everything since 1.3.21, including what those previews
shipped early. The next release is 2.0.0, which is above both lines.

## [Unreleased]

### Added

- **Your team's logo from the first draft.** Say "with our logo" when you ask for a design, and the logo from your team's brand kit is on it when it
  comes, where its colors are easy to see. The reply names the file it took.
- **"Our" means the team the slate belongs to.** If you are in two teams, "put our logo on it", "use our brand" and "apply our brand kit" take the
  kit of the slate's own team, whichever team you have open, and so does your agent. On a slate of a team you are not in, nothing comes by
  itself, and the chat says why.
- **A presentation keeps the look of its slate's team.** The bar's colors, the logo and the background of a published presentation come from the team
  the slate belongs to, and no longer change when its owner opens another team. Presenting in the app shows the same.
- **A board of your real work.** Build an idea about GitHub, Linear or Jira, or type "a board of my open PRs" in Ask Slatebox or where a
  new slate starts, and the board opens with your own items: pull requests you opened or are asked to review, and issues assigned to
  you, each in the lane its real state is in, with a link back. Slatebox reads them with your own connection and changes nothing
  there. If you have several organizations, choose one beside the board. "Keep this board up to date" reads the tool again when
  you open the slate. When a tool cannot be read, the board says so. The same holds in the board
  builder and for boards an outside agent drafts. An idea says before you press what it will read.
- **Ask for a newsletter and get one you can print.** Newsletters, flyers, invitations, posts, menus, covers and cards now begin as finished
  pages of our own. The agent picks three that fit and puts your words in their places; it never makes up a date, a price or a name, and
  every sentence it writes is held against what you told it: a story, a promise or a thank-you you never mentioned leaves the page. What
  you have not said yet stands there in a lighter color. The reply names it in one line, and a press takes you to it. A menu with no dishes
  yet shows examples over the price 0.00 for you to type over. Change any of it by saying so: "the time is 9 to 1", "drop the price", "make
  it a poster".
- **Look through the finished pages.** Press **Look through finished pages** on the start page, open **Designs** in the library, or say
  "Show me your newsletters" in Ask Slatebox. Newsletters, flyers, invitations, posts, menus, covers, cards, business cards and resumes,
  each as a small picture. Press one and it opens, or lands on the slate you have open. Every word on it is a sample that says what goes
  there. No agent runs and it costs nothing.
- **Agents can start from the same pages.** `designs.starters` lists them with every part they have, newsletters, covers and resumes too,
  and `designs.start` takes a `template` and your words by part.
- **A4 where paper is A4.** A menu, a flyer, a certificate or a resume comes on A4 when your browser is set to a place that prints on it,
  such as British English or Spanish from Spain, and on Letter in the United States, Canada or Mexico. A size you name always counts.
- **Certificates, ready to print and sign.** Ask for "a certificate for Maya Okonkwo, beginner welding, 40 hours" or "reader of the month award
  for Emma" and pick one of three looks: a school award, a finished course, or thanks at work, on Letter or A4. There is a line to sign on
  and a line for the date. The date is only on it when you give one, and "leave the name empty" gives a line for the name too.
- **Business cards and resumes, ready to hand out and to send.** Ask for "a business card for my dog walking service" or "a resume for a
  nurse" and pick one of three finished designs. A card has a front and a back, with your trade drawn on it or lines made from your own
  name. A resume holds your jobs, schools and skills on one page or two. The agent never adds a job, a year or a skill you did not tell it.
- **Paste your resume and get it back finished.** Paste all of it into Ask Slatebox with "make me a resume" and pick one of three designs. Your
  jobs stand newest first with your own years and words, beside your schools and skills, under the headings you gave them. A long one goes on
  over as many pages as it needs, and a job that is longer than a page begins the next with its name and "(continued)". Nothing is made up, no sample stands between your words, and the reply names anything it had no place for. No
  agent reads it and it costs nothing, so it works on a server without an agent too.
- **A slate opens on its own team's background.** If you are in two teams, a slate and its card in My slates keep the background of the team
  the slate belongs to, whichever team you have open, and everybody you share it with sees the same.
- **Say what to keep off a design.** Write "don't print my number" or "leave Karen out of it", in your own words and language, and the page is made
  without it; the reply names what was kept off. When Slatebox can't tell whether you want a number, an email or a street printed, it stays on
  the page and the reply asks you, with two buttons: "Take it off" and "Leave it on". Typed answers work too: it stays only when you clearly
  say so, and when it goes the reply says so and how to put it back.
- **Your agent sees its slate after saving.** When a connected agent draws a slate, the save's answer tells it which words are hidden under
  another note, whatever its script returned. A program that shows its model pictures also gets one of the slate.
- **Two agents can suggest something for the same note, and you decide about each.** Every suggestion is a row of its own at the note: the
  agent's name, what it suggests, and its own **Keep** and **Discard**. Before, the buttons lay on each other, and you could keep the change
  you did not mean. Point at a row and the note shows that change; with only one suggestion you see it right away. Keep one and the others
  stay. If the note is gone, the row says so. On a phone each agent has a row at the foot of the slate, and a suggestion to take a note away
  says **Remove note**, never Keep: at the note, in the conversation, in the agent's panel and in 3D. Where other changes go along, it says how
  many notes would go. A note you are writing in stays as you write it until you are done.

### Changed

- **Words that only say what goes there are named before a design goes out.** Download, Send and Publish say it when a page still reads “Your
  name or group”: they name two of them and how many more, together with an empty photo place, in one note. One press goes to the first, one
  goes on anyway, and you are asked once for the same page. What you typed yourself is never called a stand-in, a price of 0.00 included. When an agent makes the file,
  its answer says so instead.
- **A design that came to nothing costs you nothing, however many there were.** Before, that held for the first five of a day. When five of
  yours fail in one day, or many are started and not used, new free ones go on the next, and you read which it was and what still works. With a
  plan or a balance you are never paused. What guests on one network start and don't use is counted together, and signing in goes on at once.
- **When @Slatebox answers a comment with a question instead of a drawing, you pay nothing for it,** as in the chat.
- **You don't pay for what you never got.** A picture the agent couldn't draw isn't paid with the page that goes without it, and an answer
  you were not shown because the slate had just changed costs nothing.

### Fixed

- **Small words stay small words in a design.** "Un anniversaire chez mon frère" no longer puts a Monday on the flyer, and short day names in
  French, Spanish, Portuguese, German, Italian and Dutch ("mar. 5 juin", "Mo-Fr", "cerrado lun") are now noticed when a page leaves them off.
- Ask for two slides, a carousel of five or a menu front and back, and you get that many pages, each with its own words. A page that comes out
  empty, or with words on top of words, is made once more; if it still isn't right it is left out, and the reply says in your language which pages
  are missing and how to ask for them, also when the agent drew one you never asked for, a cover before the others or a summary after them.
  Where it only can't find one of your points on a page, it says so and asks you to look. Such a request isn't counted, and a second try
  never costs you anything. Up to ten pages are made at a
  time: say "go on with the rest" for more.
- When Slatebox can't think a new slate through with you, it now makes the design you asked for from your own words instead of asking you to try
  again, and says above the plan that it did. A longer wait says what is happening, and a board that is ready is named in the conversation.
- **Ask Slatebox no longer makes up what only you know.** Asked for your tickets, your team, or what you shipped last week, it could
  draw names and numbers that looked real. Now it works out, in any language, whether your request needs facts that are not in your
  words, the conversation or on the slate. If so, it leaves the places empty or asks for them in one sentence, and offers to connect
  GitHub, Linear or Jira or to put your real items on a board. Examples you ask for, and a bare sprint board, kanban or org chart, are
  drawn and say that they are examples. Everything else is drawn as before. A flyer, a menu or another design is always made: what
  nobody told it stays a marked place, which the answer and Download, Send, Print and Publish name. What is said of a finished design is
  in the language you asked in. The same goes for a board's own chat, drafted boards, infographics and presentations. A list you write
  out comes onto the slate whole: a thing the drawing left out is put with the others, and one drawn twice stands once. A board of your
  candidates, customers or orders holds the ones you gave, or a single card that says it is an example and names nobody.
  Self-hosted servers can turn it off (`ownFacts.on` in the settings, or `SLATEBOX_OWN_FACTS=0`).
- **"Make a green flyer" makes it green.** A color in front of what you ask for counts now, as in "a navy business card", and so does one at
  the end of a line. Before, only "a flyer in green" did.
- **What you ask for in the look of a design is done, or the reply says it wasn't.** "With a dark background" or "yellow background" now gives
  you that page, with words you can read on it. Without a logo in your team's brand kit it says how to add yours, and what a template can't do, such as two columns or a
  typeface, is named. Before, such a wish could be passed over without a word, or be printed on the page.
- **Type what a post or a story is about and the finished designs stay.** The ones whose picture is about it are shown in your words, and a
  short saying gets a page where every line is larger than the last.
- **"Change the date to January 24" no longer writes a date into another word's place.** On a page that says "Six Sunday buns", Sunday says
  which buns they are, so the date is added as a line of its own.
- **A line you add to a full design finds its place.** Say “add $100 reward” to a flyer whose headline fills the page, and the headline gets
  smaller to make room. It stays the largest by far, and nothing else moves. Only when that is not enough is the line left off, and
  the reply says so.
- **No word left alone.** A line you add that takes two lines breaks into two of about the same length, instead of leaving one short
  word on the second.
- **The design studio says only what it knows.** Lines close under each other are no longer called "on top of each other", asked
  about a print it says the page has no bleed yet, and a price list typed with commas becomes a menu instead of a task board.
- **A design says it to its reader.** A birthday card greets, a menu has its headings, and what you tell the agent in passing is no longer a line on it.
- **Pictures in designs you can name.** Designs use more than 280 drawings of our own, set clear of the words, and each is checked beside your
  request before you see it.
- **Designs are laid out like designs.** Prices stand in a column, a sale's figure is set large, the cover of a presentation is 16:9, and
  the three to choose from are three different pages. Ask for a poster and a story, and the one you keep is made in both sizes.
- **A name that looks like a slip is pointed out.** A design prints a name as you typed it. For one like "Marrta" or "Daneil", the reply
  now says so, once, and you can put it right before the design goes out.
- **"m/w/f", "mwf" and "t/th" are days.** A design for a class with days written that way is made.
- **When Ask Slatebox is not sure of some words on a design, it names them once,** as the line has them.
- **"It's at 5" on a design that says 10 am asks "5 am or 5 pm?",** unless your words or the kind of event say which, like dinner or tonight.
- **A resume pasted into a business card gives a card with your name on it,** with the agent or without it. Your newest job and how to reach you stand under it, and
  the reply says that the rest of the resume is left off. A home address stays off the card. When it
  is not clear whose resume it is, a place is held for the name and Slatebox asks for it.
- **A design whose words include "constructor" is made,** where it used to end in an error.
- **A number of thousands of digits no longer stops a design.**
- **What a design has no room for is named whole,** like "gluten free base +3", also when one of its words stands elsewhere on the page.
- **"Coffee cart menu, espresso 3, cortado 3.75" makes a menu,** and a flyer, a poster, a certificate or a business card is found the same way,
  with what goes on it right behind the name.
- **"It's at 5 sharp" puts the "sharp" on the page,** and a day changed to "sat" is printed as "Sat".
- **"It's all coats, not winter coats" finds its words** where the line breaks between them.
- **Ask for a design with a picture of something and it is on the page.** "A poster with a picture of a lighthouse" shows one: ours when we have
  it, else one the agent draws and checks. If that fails, the reply says so, and no design has an empty frame nobody asked for. "With our
  photo" still keeps a place for yours.
- **A design prints the facts of its own event.** A day, a time or an address that belongs to something else you mentioned stays in its
  own sentence, and when it isn't clear, the reply asks. It no longer calls something missing that is on the page.
  Change your mind while you write ("May 7, no wait, May 8") and only the last word counts.
- **What you write about allergies and safety is never lost without a word.** "The letters should be big, no nuts in anything": it is on the
  design, or the reply names it. The same goes for gluten, dairy, eggs, shellfish, vegan, halal, kosher, age limits and emergency
  numbers, in five languages. A claim you wrote never costs you a headline, no design claims to be nut-free when you didn't write it, and
  when it may be about your own plate alone, the reply asks you to check that it is true of everything you sell.
- What Ask Slatebox draws reads as one would draw it: the words on a flowchart's branches ("Yes", "Lost") have room on both sides of a
  question, a step added later gets lines that go round the other steps, and each idea of a mind map hangs on its own branch. A line the
  agent made straight bends where it would run behind a box, and one with an arrow at both ends shows both.
- On a slate drawn to scale, a PNG, PDF or SVG keeps every note at the size it has on the slate. Notes with large words came out taller.
  Where your own cards and made-up ones may stand on one board, a line beside it says so in your language, and nothing clears them together.
  Example cards the agent calls examples still go with one press, and Undo brings them back as they stood; one that somebody has renamed,
  moved, commented or voted on stays.
- **A board you ask for is a real board.** "Set up a task board for our opening day" and "as a board with the columns To do, Doing and Done" came as plain notes that
  only looked like one. Now it has cards you can drag and add, and exactly the columns you name. "Board: To do, Doing, Done" makes those columns at once, without the
  agent.
- **Cards go where the work goes on the start page's boards.** "Our week", "My week" and "This week" let a card go straight to Done. "Client work" still
  goes one column at a time, so nothing is done before the client has had it.
- **A request about a card stays with its board.** "Add a photo to the first card" is answered there, also when a board can't do it, and no longer starts something
  else on the slate now and then.
- **A board made from your list lets a card go to any column.** It refused a move from the first column to the last by a rule nobody had asked for. Say "one column at
  a time" or "no skipping" with the list and the board keeps to it.
- **"Move it anyway?" is asked in your language.** Ask a board in German, Spanish, French or Portuguese for a move its rules refuse, and the question comes in
  that language, not in English.
- **A board's agent explains the rules in plain words.** It is told a board's rules as the sentences you read on the board, so an answer no longer holds an
  internal name such as `noSkip`.
- The words on a line can be read: the parts of a new drawing stand far enough apart for them, and long labels are kept to their name. Two lines between the same two parts, there and
  back, no longer have their words on each other.
- A first request with arrows in it, such as "basket → payment → packing", is drawn. Its words are no longer laid on the slate as text.
- A second drawing "in the same scale" uses the measures of the first one.
- A board whose columns are the phases of one job opens with every card in its own phase, not all of them in the first column.
- Slatebox now either asks or draws. It asks only when something it can't do without is missing, such as the email or the numbers, and then waits for your answer. "Just draw an example" makes one that says it is an example. Everything else is drawn right away, and what Slatebox assumed is said after the drawing.
- **A flyer and a board asked for together are a flyer and a board.** "Make a flyer for it and a board with the jobs until then" drew the
  jobs onto the flyer, small, over its own words. The design now looks as it does when it is asked for alone and says nothing of your
  team's tasks, and what you asked for beside it stands beside it. From the start page such a pair is planned first, so the board is one
  your team can work on. The same goes for a poster and a plan, a menu and a timetable, an invitation and a guest list.
  When a price, a phone number or an allergy line was drawn on the board alone, the reply says that it is missing from the flyer.
  On a slate you have open, where finished pages answer such a request, the board is no line on the flyer, and the reply says that it isn't made yet.
- **A recipe's board shows your data, never our samples.** A recipe that asked for a launch plan, a hiring plan, a pipeline or another board
  with fixed columns got the board with its sample cards, and its own cards were refused. It now gets a board with its own columns. A board
  that still holds only the samples is replaced at the recipe's next run. One that somebody changed stays as it is, with the new board beside
  it, and the recipe's card says so. Where the last run could not put your data on a board, the card and the recipe's page say it, with
  **Run it again** beside it.
- **A recipe's full board no longer stands still.** When a card left a board and another came in the same run, the recipe lost track of the
  new one. A full board ended with cards the recipe did not know and stopped changing. The next run finds its own cards again and goes on.
- **A recipe never touches a card you wrote on.** It changes, moves or takes away only a card that it put on that board itself and that is
  still as it left it, also on a slate with several boards and while somebody else is saving. A card you took off stays off.
- **Undo in Slatebox Live brings a replaced card back.** When one update took a card off a board and put another in, Undo took the new one off
  and the old one did not return, and a later update could draw the new one twice.
- **A run says when a board refused its cards.** The recipe's card says "done in part" and names what is missing.

## [2.101.1] - 2026-12-31

### Highlights

#### Fixed

- **Bringing in a big diagram shows all of it at once again, with its lines.** Since 2.101.0 the page could show only the first 50 notes
  until you loaded it again.
- **Undo on a slate you have just made stays undone.** A diagram you brought in or a drawing you kept came back a few seconds later.
- **Publishing a presentation or an infographic to the library says that it is public at once.** The window said an administrator reviews
  everything first, and its button read Send for review, while the presentation was in the library that moment. Share, the presentation's
  settings, My library and Ask Slatebox now say the same thing the library does. A slate or a smart component still waits for a review.
- **An agent you add to a new slate can be seen saying hello.** The card "Your slate is ready" stood over its greeting.
- **You can take a presentation, an infographic or a course of yours out of the library again from My library.** Until an administrator had
  looked at it, it stood there as a draft without any button, though everybody could open it. It now stands under Published. Taking
  something out asks once first, and says what happens to the people who have it. The page also says which kinds are public at once.
- **Admin's overview shows the new counts.** Videos, presentation copies, Ask Slatebox and new people were counted since 2.100.0, but
  their cards didn't appear.
- **A board you present in dark mode can be read.** Its name, its dates and the words on its columns were light on the presentation's light
  background, and the columns were almost gone. It now looks as it does in light mode, for you, for everybody who follows and on a
  published page.

#### Security

- Security fixes: update as soon as you can.

### Fixed

- **library:** publishing a presentation or an infographic says that it is public at once ([a9c18c0f](https://github.com/Slatebox/slatebox/commit/a9c18c0f7a7f674f8c785a0116947393f2e833fc))
- **agents:** the greeting of an agent added to a new slate is not under the start card ([5cac40d9](https://github.com/Slatebox/slatebox/commit/5cac40d9a1b02a852344a10f6aa9c6ccb325a004))
- **library:** what an author published at once stands under Published in My library and can be taken out again ([3315ceb4](https://github.com/Slatebox/slatebox/commit/3315ceb4e6561adbfd360929f0ee29ee782bd508))
- **library:** taking something out of the library says so and asks first; My library says what is public at once ([ac89f37d](https://github.com/Slatebox/slatebox/commit/ac89f37d4529afdbf2dd0379f80e9cc1e4c1c940))
- **admin:** the overview shows videos, copies, Ask Slatebox and new people ([fe07481e](https://github.com/Slatebox/slatebox/commit/fe07481e7f7fa6f3acb55d85c3831ab244a0bc11))
- **server:** a least waiting time is counted whole, in one place ([834184f9](https://github.com/Slatebox/slatebox/commit/834184f90bae4c1fe43c2df80f89539afd4d9fda))
- **present:** a board presented in dark mode can be read ([050f4f60](https://github.com/Slatebox/slatebox/commit/050f4f60474fb580243bafd0e9fd2a0392208d37))
- **canvas:** an edit in several parts is drawn whole on the page of whoever made it ([fdb1138e](https://github.com/Slatebox/slatebox/commit/fdb1138e54c991ef2415d2b4bf8bf54d5515211d))
- **slates:** an Undo on a slate just made takes back what was drawn there, for good ([7e42ccb5](https://github.com/Slatebox/slatebox/commit/7e42ccb5b1a758cc10fbb828c32cdf1b758be100))

## [2.101.0] - 2026-12-31

### Highlights

#### Added

- **A link to something in the library shows what it is.** Paste one in a chat or a post and its picture has the words on the notes: the
  first step of a presentation as it plays, the part of a slate or a smart component that can be read, a design's own page, the page of an
  infographic, each with its title and who made it. Slates, designs and smart components had no picture before, and a presentation somebody
  published had shapes without words. A picture goes within minutes of its item being taken down. A slate's link that has no picture shows
  Slatebox's mark, from your own server if you host one.
- **So does a link you share yourself.** The link of a public slate, one you made with Share and a published presentation without a style show
  the part whose words can be read, a design's page or the first step, with the name you gave it and nothing of who made it. The picture
  is there from the first time the link is pasted, and a public slate's follows what you change. A slate with a photo of yours on it keeps
  the picture it had. A presentation published before gets the new picture when you publish it again.

#### Changed

- A link that carries a request puts it into Ask Slatebox's field, and you press to send it. The words stay there through a reload until you do.

#### Fixed

- **A flyer planned beside a board is made.** When the board came onto the slate while a flyer, a poster or another design was still being
  made, it was given up, and Ask Slatebox spoke of ready-made ones that were not there. It is now finished and lands on the slate, with
  Undo. Stop still stops it, and one that nobody waits for any more ends by itself.
- **An upright or square video of a 3D scene you set by hand shows what you set.** In some places close to the thing, or off to one side, the video
  could lose it, or bring it in late. Now it is in the picture by the time the camera arrives and stays there, from the side you chose, a little
  further back where it has to be.
- **A class code typed with no connection says so.** The page says you're offline, keeps the code, and shows the class by itself once
  you're back online. A class link opened offline does the same. Before, pressing Next did nothing you could see.
- Excalidraw drawings with very long pen strokes that were refused as too large can now be imported.
- On a self-hosted server, what you typed in Ask Slatebox before you signed in is there when you're back on the slate. The field could come up empty.

#### Security

- Security fixes: update as soon as you can.

### Added

- **ask:** a link that carries a request puts it into Ask Slatebox's field ([382960d5](https://github.com/Slatebox/slatebox/commit/382960d52b0e157e9f2cbd58b44173297e789038))
- **library:** a link's picture shows the words on the notes, for every kind of item ([240d1719](https://github.com/Slatebox/slatebox/commit/240d17197d8eba2474fd612390036519d1d647b3))
- **sharing:** a shared link's picture shows the words on the notes too ([db9f8318](https://github.com/Slatebox/slatebox/commit/db9f8318913ec5ff219cc7fadb4cd431e6e72a79))

### Changed

- **import:** a long Excalidraw stroke takes a small part of the memory to read ([6e332013](https://github.com/Slatebox/slatebox/commit/6e3320136a32e3659c0bc4d89b20a5127d67c307))
- **library:** a share picture that is asked for often stays in memory, however many others are drawn ([bdec7dbc](https://github.com/Slatebox/slatebox/commit/bdec7dbc55ab112ff8bbebb19ea63ce64ee0ef6e))

### Fixed

- **slatebox:** install the signed 2.100.0 image ([94baec60](https://github.com/Slatebox/slatebox/commit/94baec6003d30898dbe5dcb8466490061ceb6e2e))
- **design:** a design that is being made goes on when the board's chat takes over ([d25cada3](https://github.com/Slatebox/slatebox/commit/d25cada3c002f2c95146b4d704321b1ff49e3980))
- **ask:** the words of a link are tidied for the field ([6b0a818f](https://github.com/Slatebox/slatebox/commit/6b0a818f272a4c17b84b6560f3d44b3acd440f88))
- **sharing:** a slate's stored picture follows its sharing ([57a74182](https://github.com/Slatebox/slatebox/commit/57a74182bc00584b60756db4dbc14a9d3c395f4e))
- **sharing:** a slate's stored picture follows its sharing when two changes meet ([a76a80a9](https://github.com/Slatebox/slatebox/commit/a76a80a99dceb7707a3a6fe8c362328be86b1777))
- **classes:** a class code typed offline, or a class link opened offline, says so and goes on by itself ([7668b59b](https://github.com/Slatebox/slatebox/commit/7668b59b2f2390eea8c253a7d770e868be1d8083))
- **video:** what a scene set by hand shows is in every upright and square video of it ([97a6e72d](https://github.com/Slatebox/slatebox/commit/97a6e72d84f319607373f1ec040c2682511728d3))
- **library:** an item's share picture keeps the five minutes its route gives it ([563c6343](https://github.com/Slatebox/slatebox/commit/563c634338acf5af260d1493203a86bbc8dce4e2))
- **library:** the share picture's own time stands for its address in capitals too ([2db8cd01](https://github.com/Slatebox/slatebox/commit/2db8cd010c0ca222b8c284e16c8f1ebd1d81f4b8))
- **ask:** the words kept for Ask Slatebox's field are let go of only once they stand in it ([3d69439c](https://github.com/Slatebox/slatebox/commit/3d69439c8b47acfa30644a622b6a6f66de5fbd7e))
- **courses:** a published course's view is drawn from the copy the library's pages use ([f5ab1630](https://github.com/Slatebox/slatebox/commit/f5ab1630f986ad86fb45d583703ddf8dc9b4117e))
- **courses:** a course page opens on its boards as a learner starts them ([91c764f8](https://github.com/Slatebox/slatebox/commit/91c764f818b6c096c43f2a56a2ed7495f5bbd833))

## [2.100.0] - 2026-12-31

### Highlights

#### Added

- **A slate saves earlier versions by itself while you work on it.** Every ten minutes of work keeps the slate as it was: all of the last
  three hours, then one an hour, for three days (fewer of a very large slate). Find them in the slate's menu under Versions, Recent.
  Open one to see it large: **Restore this version** is there, with the names of who has changed the slate since then. The slate's owner
  and its project's managers see them (for a student in a class, the teacher does); whoever takes a slate over sees those from then on.
  A self-hosted server keeps none with `"slateVersions": false` in its settings, or `"slateVersions": { "on": false }`.
- **A restore can be taken back for three days.** What is on the slate is saved first, as "Before the restore", for whoever restored; up to
  three of them stay, your first and your newest among them. If it can't be saved, nothing is restored.
- **An agent takes its own restore back.** After an agent put an earlier version of a slate back, `slates.undo` brings back what was there,
  for three days.
- **Earlier versions of a slate with a board.** A version brings back the notes beside the board, and the board stays as it is. Changes
  tells who moved what on it.
- **`slates.undo` puts a slate's name back.** An agent that renamed a slate, or changed its description, grid, snapping or how notes grow
  with their text, takes that back with its undo as it does with notes and lines.

#### Changed

- **Server admin shows what comes of the work.** Admin's overview counts videos made, stopped and failed, copies opened of shared
  presentations, what people kept and discarded in Ask Slatebox, why it made nothing, and pages that broke. They are totals by day, with no
  name, slate or word in them. On your own server they stay in its database and never reach us; `growth.enabled: false` in its settings turns them off.
- **Campaigns stays quick with very many links.** It shows the 500 most opened ones and says how many there are.

#### Fixed

- What you type to start a slate is no longer cut into cards when it is a sentence. "Our sprint board with To do, Doing and Done, and a
  drawing of how a card moves" goes to Ask Slatebox, which reads it whole before anything is made. A list of tasks is still a board at
  once, and column names you give ("Kanban: To do, Doing, Done") become its columns.
- What Ask Slatebox answers about a board stays the answer in every language. A German request to move a card could end in a drawing that
  failed, in place of the reply.
- **A board keeps its look.** When something was drawn beside a board and the slate was loaded again, the board's cards took on the
  drawing's colors and letters, and one could lie over the next. A board now keeps the look it was made in. A new
  board on a slate that already has notes takes their colors once, in its own letters.
- **A drawing planned beside a board always says that it is there.** When the board came onto the slate while its drawing was still being
  made, the drawing could land without a word in Ask Slatebox. It now says what was drawn, with Undo and Make it again, and it says so
  too when the drawing waits for Keep or could not be made.
- **Pictures that a slate still uses are checked twice** before anything is cleared away.
- **SharePoint diagram, kept in sync draws its diagrams.** On a server with SharePoint turned on, the recipe could be set up and turned on,
  and never made a slate. It now draws each file you gave it, and draws it again when the file changes. A link you paste counts when
  you press Continue, also without Enter.
- **A recipe says "Your slates are ready." only when there is one.** A recipe that waits for a webhook says that the first slate comes when
  something is posted to it, and a first run that made nothing says so, with the reason where there is one.
- **Setting up a recipe keeps what you chose.** Add repos on GitHub brings you back to the same step with your repositories still ticked, and
  connecting DigitalOcean, OVHcloud or Vultr opens beside the setup, which sees the connection when you come back.
- **In the bar at the foot of a phone or a narrow window**, the keyboard presses **Keep all** and **Discard all** also while a note is selected.
  Enter opened the note's words instead, and held down it could keep the next agent's changes too.
- The drawing planned for your new slate comes even when your connection drops, or Slatebox is updated, while its boards are being made.
  What you change on the slate meanwhile is saved right away, also while Slatebox thinks about your answer or makes a picture for a note.
- **An Excalidraw drawing looks like itself in Slatebox.** Every text came in at one size, with one width for all lines, in a heavy dashed frame.
  Now text keeps its size, place and color, outlines and arrows keep their width, dashes and opacity, turned shapes stay turned, groups stay
  groups, and a frame's name has room. Free-hand strokes come in as pen strokes, and an arrow that ends on nothing stays where it was. The
  message after the import names what changed, such as hatched fills, bent arrows and links on lines. An Excalidraw file saved from Slatebox
  keeps its sizes too.
- **A board with a presentation has its video and its slides in Export.** On a slate that is one board, such as a new workshop,
  Export still said "Press Present to make slides too." after you had presented it. Now you can make the video there, save its
  slides, and send them with Save to. Asking for a video or for PowerPoint slides in the chat works for it too.
- **In a presentation's PDF, a step's words no longer cover the slide.** They have a strip of their own above it, in your slate's
  color, however long they are, and the slide shows all that you see when you present it. A slide that shows the same words
  itself, such as a lane's name, has no strip. Very long words go on on a page behind it, so the slide always has half of its
  page.
- When you start a slate with your own words, a website is read when you give its address or name it as one, such as "our company Hartwell".
- A first request no longer ends on an empty slate when the kind of drawing planned for it can't be made. "Compare three apartments: rent, size, commute" now becomes a table to fill in.
- "How our setup works: users, server, database" is drawn as a diagram with its parts joined, not as a board with the parts as tasks.
- Browsers, servers, databases, queues and other technical parts get their own shapes and icons in every technical drawing, in English, German and Spanish.
- An earlier version you restore stays as it was saved. A note an agent had changed before that could go back to the agent's words a moment later.

#### Security

- Security fixes: update as soon as you can.

### Added

- **admin:** count videos, presentation copies and what became of Ask Slatebox's answers ([c4fe1f2a](https://github.com/Slatebox/slatebox/commit/c4fe1f2a2debf295ae7d53a67d9bfc96a90658ec))
- **versions:** a slate saves earlier versions by itself, for three days ([d91918bc](https://github.com/Slatebox/slatebox/commit/d91918bc1e7b43d4c65782caf51f44c56cb367a8))
- **growth:** Campaigns sends the 500 most opened links and the true total ([c63f020d](https://github.com/Slatebox/slatebox/commit/c63f020d4fee05d0ac6683707da5aa966369b614))
- **versions:** look at an earlier version large before you restore it, and read who has changed the slate since ([52cbc6e4](https://github.com/Slatebox/slatebox/commit/52cbc6e4003bc0564ed6fcd74e3ac53df525fdfc))

### Fixed

- **slatebox:** install the signed 2.99.0 image ([7b6f2742](https://github.com/Slatebox/slatebox/commit/7b6f2742cbcc4752114060e4fa92d9f1521b8359))
- **recipes:** a recipe says what its first run made, and keeps what was chosen ([1fa3c03d](https://github.com/Slatebox/slatebox/commit/1fa3c03dcfd14f9a4606d3dee9a246e5199b4c04))
- **import:** an Excalidraw drawing keeps its sizes, widths, dashes, groups and strokes ([9010ca98](https://github.com/Slatebox/slatebox/commit/9010ca98c8181f731517f23d0e26efc66b9b1661))
- **import:** turned lines, small shapes and long outlines from Excalidraw are whole, and every change is named ([91b913b5](https://github.com/Slatebox/slatebox/commit/91b913b5a2a199f014ead9e11ef2b1385ceb592e))
- **import:** a line that swings across the whole canvas takes no longer to read than another ([cd8c9c2c](https://github.com/Slatebox/slatebox/commit/cd8c9c2c7a3b0df983ded69997c9757c08f0feec))
- **import:** a drawing of one very long stroke takes no more memory to read than before ([0084e501](https://github.com/Slatebox/slatebox/commit/0084e5016ccddbbc9e38078f5e21a41d38ebc79d))
- **recipes:** the two Drive recipes ask in plain words, and the sync line reads right ([e80256df](https://github.com/Slatebox/slatebox/commit/e80256df8cb105c79dfe970125c4363272c346d0))
- **start:** a first request whose plan can't be made is drawn another way, never an empty slate ([b5351360](https://github.com/Slatebox/slatebox/commit/b5351360032b7fce88372b51ebeeba11bb72f23e))
- **start:** how something works is drawn with its parts joined, and technical parts get their shapes and icons ([77592eae](https://github.com/Slatebox/slatebox/commit/77592eaea607f2619c38be582b4f75aeb624c1da))
- **undo:** an agent's undo puts a slate's name, description and grid back ([a09133b1](https://github.com/Slatebox/slatebox/commit/a09133b18b83c0a4911c8d5219e88f89f808c330))
- **3d:** a drawing at a real size keeps its measurements when notes are given room for their lines ([9ef51079](https://github.com/Slatebox/slatebox/commit/9ef51079692c4c7f25c03eb116e09ec0aef846ee))
- **3d:** plain notes drawn beside an older part are given room for their lines as ever ([16cc371d](https://github.com/Slatebox/slatebox/commit/16cc371de4dc0e782095a7449ab0518f818e3fa0))
- **export:** a board with a presentation has its video and its slides ([822a9104](https://github.com/Slatebox/slatebox/commit/822a91045599a694916fcae342a796568b7a1795))
- **export:** a step's words stand on a strip above the slide in a presentation's PDF ([086ad571](https://github.com/Slatebox/slatebox/commit/086ad5710dcfc0ed68007dc2b232eae281dbf24d))
- **accounts:** an account's address is an address, and no longer than mail allows ([bcf59e57](https://github.com/Slatebox/slatebox/commit/bcf59e57b98fb6263cad7795e334a5e45409c936))
- **present:** flat on a phone, a step laid out for 3D shows all of its drawing in letters one can read ([761ca063](https://github.com/Slatebox/slatebox/commit/761ca063db4153a712f7642041048607afbb160e))
- **present:** played by itself on a phone in 2D, a step shows all of its drawing in the time it has ([2a457e15](https://github.com/Slatebox/slatebox/commit/2a457e15995f3e84b004cfefceedd23e52a2535e))
- **present:** Next is handled in Present exactly as before; whether it plays by itself is kept beside it ([ddc693f8](https://github.com/Slatebox/slatebox/commit/ddc693f88bc41a7e2bc80e2998002c12c46d5a40))
- **export:** a step's very long words go on on pages behind it, and its picture keeps half the page ([1d0141d9](https://github.com/Slatebox/slatebox/commit/1d0141d9ec5a3a69b35758ef07ee48b0257dd357))
- **start:** the drawing made in an infographic's place is in the person's language too ([534d0db2](https://github.com/Slatebox/slatebox/commit/534d0db2e972b7ec9bfca56ea62e0593ab157055))
- **learn:** a quiz answer waits for the server through a restart ([516907c7](https://github.com/Slatebox/slatebox/commit/516907c7de93a2fb49f6142a99271551dc797dd7))
- **learn:** Submit hands a quiz in once every answer on the page is with the server ([7eaab790](https://github.com/Slatebox/slatebox/commit/7eaab790b23f616647bcf7a75ca6cf9930303dfb))
- **start:** a build asked for again is answered the same on any server, goes on where a server stops, and the page's saves don't wait behind it ([3601f7cf](https://github.com/Slatebox/slatebox/commit/3601f7cfa165f0536761f8228acb3414bd477c8d))
- **chat:** what was made beside a board is said in the language of its notes ([82d4bc46](https://github.com/Slatebox/slatebox/commit/82d4bc46249d0d1146e9c3a4f5c9636ed7c2e098))
- **versions:** what an agent changed before a restore does not go over the restored version ([9d598605](https://github.com/Slatebox/slatebox/commit/9d59860541f21550e913db7b892ca4c5ead5c215))
- **present:** a sentence about one step changes that step alone ([3c644160](https://github.com/Slatebox/slatebox/commit/3c644160e6cce5d8873f986e4af5c398c5e2ae46))
- **canvas:** the bar that keeps an agent's changes has its keys to itself, and Enter held down presses once ([285c8156](https://github.com/Slatebox/slatebox/commit/285c81569fc7f5524c69ae68c3c0a1b04d3a9303))
- **chat:** a drawing taken off again stays off when its own message comes late ([43f845c0](https://github.com/Slatebox/slatebox/commit/43f845c0b0e3fe949b70c75b42d3f0dcd590e3d5))
- **chat:** a drawing the page fetched itself brings its lines to older notes, and what it changed of them ([bb9a716a](https://github.com/Slatebox/slatebox/commit/bb9a716aa22b8fedcfa043febc58e74ffc4e1404))
- **chat:** a drawing the page fetches never takes back what was changed and saved while it was read ([c2c2924f](https://github.com/Slatebox/slatebox/commit/c2c2924f6d370024c3739b67ff2841efc36c7855))
- **uploads:** a picture in use is never cleared away ([0166c80e](https://github.com/Slatebox/slatebox/commit/0166c80e328fcf7d8fd4cf2d557e2d50fbfa2203))
- **chat:** beside a board, a drawing that is stored and not seen yet asks for the page to be loaded, not for another request ([fac7e566](https://github.com/Slatebox/slatebox/commit/fac7e566b399a5ee287b767b1e6fab8fb26a3278))
- **versions:** the words about kept versions leave the answers to other requests as they were ([31099edc](https://github.com/Slatebox/slatebox/commit/31099edc902fd1d1af86f61d5c0ca6beacc4bb0b))
- **versions:** the second press of a double press on a version restores nothing ([bace335f](https://github.com/Slatebox/slatebox/commit/bace335fe5e57fb605c4c2d1894d11fc80ea80bc))
- **chat:** what a board's agent answers in words is the answer, in every language ([807ca078](https://github.com/Slatebox/slatebox/commit/807ca078d1bfd8fbe009d10b567cac4419bcec23))
- **start:** a sentence about a board is understood first, and column names are columns ([f8187ac2](https://github.com/Slatebox/slatebox/commit/f8187ac2a36327f898f21eab820c3d787cc35ad6))
- **photos:** a picture in use is never cleared away ([88afee4c](https://github.com/Slatebox/slatebox/commit/88afee4c9a6dcacdde680b2d58d4964adfc91fad))
- **boards:** a board keeps the look it was made in, whatever is drawn beside it later ([42f743ff](https://github.com/Slatebox/slatebox/commit/42f743ffdccd7ecdc511d214cfb8a74ad72cfc1d))
- **boards:** a board stored beside older notes stays exactly as it is, its letters too ([507041b5](https://github.com/Slatebox/slatebox/commit/507041b5da9b05c43ca593c8e8169e1634e13273))
- **chat:** what is drawn beside a board is always told, whichever chat is there when it comes ([22b0d507](https://github.com/Slatebox/slatebox/commit/22b0d507b8e5df12acb6bf32c80c09476750855b))
- **chat:** a flyer beside a board is asked for once too, and nobody who comes back reads a line twice ([7c8f7fb4](https://github.com/Slatebox/slatebox/commit/7c8f7fb4c97b8425b0b4a968d36341f8d30322ef))
- **chat:** a board that is on the page before its own chat heard so has its line and Undo ([a08c8f4d](https://github.com/Slatebox/slatebox/commit/a08c8f4da9facc025c28b5cbdd59e4e7540ec2f5))
- **present:** "only the three most important steps" keeps the steps that are planned ([760db25b](https://github.com/Slatebox/slatebox/commit/760db25b67b710dcdd83502ab2227b2f4c4ba655))
- **chat:** a board that does not land after all is said by the chat that is there ([5a0ba45f](https://github.com/Slatebox/slatebox/commit/5a0ba45fa9604c4e05104b149648132094b29eab))

## [2.99.0] - 2026-12-31

### Highlights

#### Added

- **Slatebox answers in your language.** Write in German, French or any other language, and the questions, the board with its cards and
  the drawing beside it come in that language too. Ask for another one ("in English please") and you get that.
- **An app you gave less than it asked for stays connected.** When you untick a permission and the app repeats its whole list as it
  renews, it is given what you ticked and never more. Before, it was refused.
- **Report a slate, off until you turn it on.** With `public.slateReports.on`, anyone who can open somebody else's slate can
  report it, guests too, and block its owner. An administrator decides in the new **Reported slates** tab: restore, remove, or
  remove and suspend the account. Three independent reports, or a child at risk, close a slate until then, with nothing lost.
  Remove also closes the pictures and files only that slate used, and you can bring all of it back for 30 days. Administrators get one alert a slate, and after three in an
  hour one message an hour with the count.
  An administrator also reads what an agent suggested there and nobody kept. Teachers answer for their classes.
  Nobody is told who reported or blocked them (docs/slate-reports.md).
- **Disconnecting an app can remove what it left, off until you turn it on.** With `connections.forgetOnEnd`, the receipts of its
  changes, suggestions nobody kept, its tasks, the records of its runs and its unfinished course drafts go. Your slates, notes,
  comments, published work and what you wrote yourself stay, and so do share links it opened. Disconnect then says all this first,
  and that the app's changes can no longer be undone from its receipts. It happens at once when you disconnect or when the
  account is deleted. When a connection ends any other way, by the app itself too, it waits 7 days, and nothing goes if the app
  is connected still or again, or you are let back in ([docs/disconnecting-an-app.md](docs/disconnecting-an-app.md)).
- **A domain check for Meta, off until you set it.** If you run a server, you can now use
  `mcp.domainChallenges.muse` to show Meta that the server address is yours.
- **A board can be deleted from a slate.** Open its menu (the three dots beside the gear, or on the bar of a column on a phone) and press
  **Delete board**, press Delete with the board in focus, or say "delete this board" in Ask Slatebox. Its cards, the lines to them, its votes
  and its comments go with it, the other boards stay as they are, and Undo brings all of it back. A board others worked on asks first. An
  agent can suggest it, for a person to keep or discard. On a class's slate whoever runs the class
  deletes boards, and a student can delete one they added to their own copy.
- **Quiz answers and scores move with a team.** When a team moves from its own server to Slatebox Cloud, or its file is imported anywhere
  else, a graded quiz has its answers there, so nobody sets them again, and people keep the scores they earned. Both are in the file only
  when you give it a passphrase. As on every imported board, type "Turn the rules back on" to Slatebox to start the quiz again. Each person's scores
  wait for them alone and are theirs once they accept the emailed invitation. The invitation has a link to see or delete them first. Scores nobody
  accepts within 12 months of their first invitation (or of the move, if nobody invited them) are deleted. Scores of guests, of people who were
  turned off and of a school's students stay on the old server. A file with quiz answers or scores needs a server on this release or newer,
  and an older `slatebox` command brings no scores: update it first.
- **A published presentation keeps its hidden lines when its team moves.** While a quiz still hides a note, the lines that give the note away
  come along for the owner, and visitors still don't get them. A file with such a presentation needs a server on this release or newer too.

#### Changed

- **Slates open faster.** While a slate opens, the page no longer draws again what it already shows.
- **The agent answers when you ask for a change to a presentation.** It knows which step is on the screen, so "slower here"
  is about that step, and it tells you in a sentence, in your language, what it changed or why it can't. Where nothing
  changed, no new version is made, and the first few times a day that costs you nothing.
- **More agents can connect by address.** An app that asks for every permission at `/mcp/apps`, as Gemini CLI does when you
  add the address by hand, is no longer turned away. The page where you allow it shows only the permissions that address
  gives (see, edit, share and delete slates), and the app is told which it got.
- **Journey: flags you can read, and one text size for cards of a kind.** The flags of this presentation style have a taller cloth, all
  of them use one text size, and so do the tickets that stand in one column (in one row, when the slate grows
  downward). Presentations already in this style stay as they are until the style is put on again; the two examples in
  the library, Your first month and Trail crew season, get a new version.
- Moving a team to Slatebox Cloud is no longer charged for people who are turned off. The page names them before you pay, and
  where nothing is to be paid it names whom its number of people leaves out.
- **Campaigns shows every tagged link.** In Growth it begins with the ten most opened, and **Show all** lists every campaign with
  activity in the period you chose, for all sources or for Facebook alone.

#### Fixed

- **Only the lines that were named.** When Ask Slatebox named four lines, each with its own two notes, it could draw a line from every one
  of them to every other. Now it draws the four.
- **A drawing Slatebox made for you is always there.** Now and then the chat said "29 notes drawn" and the slate stayed empty until you
  loaded the page again. It happened when the agent named the same note twice among the ends of its lines. Such a drawing is put right
  before it is saved now, and Slatebox looks whether the notes stand on your slate before it says so, and fetches them if they don't,
  for everybody who has the slate open.
- **Every board an agent would delete is named.** Where an agent waits to delete several boards, or one
  board and a change of the real size, its panel now names all of it before you press Keep all.
- **On a phone you can always reach Keep all and Discard all.** They stood beside the agent's change on the slate, so on a wide slate they
  were off the screen or under the zoom bar. Now one bar at the foot of the slate says whose changes wait and how many, with **Keep all**,
  **Discard all** and **Show me**, which goes to the change. Your view stays where it is when the bar comes, and nothing
  that opens at the edge moves it while you type, hold a note or have a menu open. The bar also fits a phone held sideways.
- **A button over a board no longer starts a new card.** Where the zoom buttons or Undo lay over a column of a board, pressing them also
  opened an empty card in it, and on a phone the keyboard with it. A card you had picked up with a tap also stays with you now while
  you press such a button. It could be put down under it.
- **You can cancel a connection on a small phone held sideways.** While you connected two notes, the header covered most of **Cancel**, and
  a tap in its middle did nothing.
- **An agent's undo leaves a note you moved where you put it.** Before, only your half of the move stayed, so the note landed in a place
  nobody had chosen. The rest of the agent's edit still goes back, and the agent is told what stayed.
- **A note people are talking about stays when an agent takes its edit back.** The note went, and what people had written on it stood on
  nothing. Now a note with an open comment stays with its lines, and the agent is told who commented. That holds for what you kept from an
  agent too. A diagram an agent or a recipe keeps up to date no longer removes such a note either. Your own Undo works as always, and says it
  when it takes a note away that somebody else commented on. Ask Slatebox to show the comments: one whose note was deleted says so, and
  whoever may edit the slate can remove the comment. What the note said is told to the people who can put it back from Versions: the slate's
  owner, and the managers and owner of its project.
- **Your changes stay when you keep an agent’s.** If someone moved a note or changed its colors after the agent suggested its own version,
  **Keep** leaves that note as it is and says so. **Use the agent’s version** takes the agent’s after all, and Undo brings yours back.
  That is so too when you moved it up or down and the agent sideways.
  A page that stays keeps the notes the agent moved with it, and an agent’s gradient never covers a color you chose since.
  Keep an agent’s page and the notes on it one by one, in any order: each note ends where the agent put it, and Undo puts all of it back.
  When two people press **Keep** at the same moment, the second one now reads that it has been kept already.
  Keeping an agent’s new notes no longer selects one of them.
- **3D shows the second agent’s change too.** When two agents suggested something for the same note and you kept one, 3D no longer offered the
  other, though the slate did. Now both do, and a note you changed by hand since still stays yours.
- **On a phone, nothing ends under the zoom bar.** A new drawing of a few steps is shown whole, and a long one from its start. Fit
  to screen keeps notes clear of the zoom bar, Undo and the people here. When a card is too long, the line that says so stands where
  you can read it. With Ask Slatebox open and the cookie notice still there, the zoom bar is no longer cut off.
- **A phone held sideways is still a phone.** Cards that offer something, like "Bring a teammate", stay away there too, as they do upright, and a
  guest's card for saving their work is the small one. Before, a card could take the room where an agent's changes are kept or discarded.
  On the smallest ones the zoom bar and Undo lie in one row along the foot too, so there is room for them and for **Keep all**.
- **On a phone, a note's tools stand beside the zoom bar.** The zoom bar used to lie over **Delete** when the tools were at the foot of the
  screen. They move aside for it now, and every button can be pressed.
- **The small map no longer covers a note's tools on a phone held sideways.** It lay over **Ask**, **Connect**, **Copy** and **Delete** of a
  note at the right. Phones held upright already had no small map.
- **"Saved the PDF" no longer covers the title of Export.** While Export or Embed is open, what Slatebox tells you stands at the foot of the
  screen, so the title, its Close and the headings stay free.
- **A presentation with sound no longer jumps back a moment.** With wireless headphones, or on a busy computer, the picture went back up to
  a quarter of a second after it started and when a phone was turned. It now waits for its sound.
- A first drawing is easier to read: lines go round the notes instead of behind them, rows and neighbors have room for their arrows, words keep
  off the edge, and notes you ask for later look like the ones beside them.
- The lines inside a framed drawing show as soon as you keep it, not only once the slate is opened again.
- What you send on the start page no longer stands in the box a second time once your slate opens.
- When the board made from your words is there and the next one is still being made, no general team board is put beside it.
- Slatebox looks up a website only when you give its address or say that a name is a company, a shop, a product or a website. A city, a
  technology or any other word with a capital letter no longer brings the question which website you mean.
- **The first card you drag finds room.** Five example boards in the library, and a roadmap made from your own list, opened with a column
  already full, so the first move was refused. Each now has a free place there, and a full column still says why it takes no more. Asking
  why a card can't move also works when the card's name has a "to" or an "in" in it.
- A presentation whose notes an agent had named like a board's cards plays its own steps again.
- **A Mermaid diagram with subgraphs is refused far less often.** A small one could be turned away with "holds more than fits in one frame",
  and most with a subgraph inside a subgraph and forty notes or more were. They are drawn now; only a few very full ones are still turned
  away. A subgraph whose notes stood in one long row, with the lines running through them, keeps its layers.
- **Publishing to the library starts from whole words.** A long slate name or description was cut in the middle of a word in the publish
  dialog. It now ends at a whole sentence, or at a whole word with an ellipsis.
- **The seven visual briefs in the library are told again with their corrected words and numbers.** The totals that are estimates say so,
  the water plan speaks of goals, and the two flyby talks name their week.
- **47 minutes shows its whole red line.** In this library presentation two floors lay over parts of the line from the valve to the queue.
- **A move that is cut off can be finished.** When a server stops while a team is on its way to it, confirm the move again: it goes on from where
  it stopped, nothing comes twice, and a new team shows up only once its owner is in it. A stopped upload can be discarded and sent again at
  once, not a day later. What Slatebox says about a waiting move now always names what you can do.
- **Slates with a password or an end date on their link arrive private when a team moves.** Passwords and end dates don't travel, so the report
  names each of these slates, and those whose link was turned off, and you make the link again in the Share window. A file with such a link
  needs a server on this release or newer.
- **Two people of a moved team with one address are both invited,** one after the other: the second once the first has accepted.
- **After a server took or refused a team's file, the next request is answered at once.** It could wait for minutes and then fail.
- **On your own server without an https address, Export > Video says what is missing.** Browsers make videos at a secure address only. The
  dialog told people to open the slate in Chrome, also when they were in Chrome. Now it says that the address is the reason, and who can change it.
- **A presentation's title no longer pushes its buttons under "Made with Slatebox".** On a published presentation a long title is
  shortened, with the whole title on hover, and every button can be seen and pressed at every width, in an embed too.
- **Your presentation stays when your slate grows.** One Slatebox made for a slate that has since passed 300 notes opens as
  it was; a plain walk through the slate took its place. Refining it there says why it cannot be planned again, and leaves
  what you have on the screen.
- 3D: a pin or another solid that lies in a pocket stands on the pocket's floor, in 3D and in every 3D file. Until now the pocket came
  out too shallow in the file, or was missing, and the pin was cut shorter. A raised part under a larger, shallower cut now stands whole in the
  pocket.
- 3D: a flat file (DXF or SVG) of a pin standing in a pocket is no longer made without the pin. Slatebox says why there is no flat file.
- **A drawing holds what it is about, never the agent's directions for it.** Asked for a simple diagram, the agent sometimes put its own working notes on the
  slate, in long notes about places, fonts and colors. It now works from them, and an answer that still holds them is asked for once more at no cost to you.
- **A drawing begins with one title.** The agent often wrote a second one, in the same or nearly the same words, right under the first.
- **A drawing gives its slate a name.** A slate you haven't named yet takes the drawing's title, so you find it again among your slates.
- **The words of a branch stay inside it.** Branches were ellipses, and longer words stuck out at the corners. They are rounded boxes now.
- **No empty boxes in a drawing.** The agent sometimes named a plain shape where a picture goes, and a hollow box was drawn beside the note.
- **A drawing fits the screen.** One with many notes was a single row, up to ten screens wide. Its branches now stand left and right of the title, with their notes
  beside them.
- **Steps lead from one to the next.** In a flow, each step hung on the title, side by side. Now each leads to the next, in rows, with its notes under it.
- **The title stands once, by rule too.** A branch that only said the title again is left out, and what hung on it hangs on the title.

#### Security

- Security fixes: update as soon as you can.

### Added

- **start:** a first drawing has room, its lines leave where they should, and notes added later look like the first ([424018d8](https://github.com/Slatebox/slatebox/commit/424018d89b14f99c9871c150a228a093191b6cb1))
- **start:** first drawings lead their lines round the notes, and the first answer is in the person's own language ([f53d5cb9](https://github.com/Slatebox/slatebox/commit/f53d5cb92531e0da294d2f9bfdb25615b251d959))
- **agents:** an address for Gemini, HTTP Basic for apps, reporting a slate, and what a disconnected app left ([0aa29ac1](https://github.com/Slatebox/slatebox/commit/0aa29ac1d98b5672937031a50dbee0d7a748f66a))
- **reports:** a removed slate's files can come back for its 30 days ([7c28e2c5](https://github.com/Slatebox/slatebox/commit/7c28e2c5706216af93c32437b680f81bfb8f6e92))
- **boards:** a board can be deleted from its slate, and Undo brings it back (the server) ([ffd52682](https://github.com/Slatebox/slatebox/commit/ffd52682deb8227a687e8236d630ff3c2d15b7fe))
- Journey's flags can be read, and cards of a kind use one text size ([02b952bb](https://github.com/Slatebox/slatebox/commit/02b952bb5bd2f2fe1c48eaf9a54c2bfb53baa15d))
- Journey's tickets have one size per column ([712ca94f](https://github.com/Slatebox/slatebox/commit/712ca94fde7420c0cebff21e60a262a3061fe39c))
- Journey's tickets side by side have one size on a slate that grows downward too ([ed8220ec](https://github.com/Slatebox/slatebox/commit/ed8220ec565bbeb089de357ed75812c2c54c8227))
- **team-move:** quiz answers, scores and hidden lines move with a team, and a move that stopped can be finished ([bde46b6b](https://github.com/Slatebox/slatebox/commit/bde46b6bafee7901521d0f8aef0de383f8717c6d))
- **team-move:** the report says when a file is too old to name who was turned off ([820f7082](https://github.com/Slatebox/slatebox/commit/820f7082436b039f17bc57372746200b3aa7b1d1))
- **present:** the agent knows the step on the screen and answers in a sentence ([4e750d7f](https://github.com/Slatebox/slatebox/commit/4e750d7fd9f0a3c280e501dbf973cc3db57d4610))
- **library:** three presentations of people and agents at work, held on previews ([94c422f0](https://github.com/Slatebox/slatebox/commit/94c422f06fd140a60dd30a45c257f021bb5388ef))
- **library:** two more presentations held on previews, a repair fair and an invoice sent twice ([80568d20](https://github.com/Slatebox/slatebox/commit/80568d20b55b02bbe20fc06fcf2f95745ad27915))
- **films:** a kind of its own for films, and slates that read as a story ([177da228](https://github.com/Slatebox/slatebox/commit/177da228788685cdabbc31181d9912cc20f3705a))
- **growth:** Campaigns lists every tagged link of the period ([017ce2ed](https://github.com/Slatebox/slatebox/commit/017ce2ed136209444783f03162b5db59b78ff9be))

### Changed

- **boards:** which board is first is asked of a file without the engine ([d188b282](https://github.com/Slatebox/slatebox/commit/d188b2824b92207a06dde06766038c5757b5211d))
- **client:** a guest's sign-up names its constants by their place beside it, as every other file does ([dcf13b6f](https://github.com/Slatebox/slatebox/commit/dcf13b6ff84e2f802df86ecb50ae96f17ca9edaf))
- **boards:** a board taken off is seen in one line, as its test reads it ([1747a935](https://github.com/Slatebox/slatebox/commit/1747a9355b14b8cfc2469945e0fe00339979a098))
- **app:** what follows a deleted team loads only where there is one to follow ([59e69b12](https://github.com/Slatebox/slatebox/commit/59e69b12c2e46d0bee9cf9976a24938865869cb5))
- **suggestions:** the page puts a waiting change together in the same order as the list and the slate ([d35d2694](https://github.com/Slatebox/slatebox/commit/d35d26946f8c23ebd2979c54fb5a3c74929e1328))
- **phone:** the phone rules for the canvas's foot load with the canvas, not with every page ([9d56fea6](https://github.com/Slatebox/slatebox/commit/9d56fea681aeff7a2957d865bb8b028d274514e4))
- **present:** the player's clock says two things once, and the player keeps its size ([b4c7551c](https://github.com/Slatebox/slatebox/commit/b4c7551c85290cb0abc43bcf698cb8a12774ffbd))
- **app:** the server's rules for a provider's sign-in leave every page's first load ([83b3e710](https://github.com/Slatebox/slatebox/commit/83b3e710764f856d34d75746505c1fe324d09fe0))
- **app:** the sign-in buttons come with the pages that show them, not with every page ([e0c2169f](https://github.com/Slatebox/slatebox/commit/e0c2169f36fe0ad32e630a81412ef9cc425dcd1f))
- **library:** the full view asks the one place for the zoom control ([eb3e0ff0](https://github.com/Slatebox/slatebox/commit/eb3e0ff048e0563d2ae1013582d8e061ed4d00ba))
- **canvas:** opening a slate no longer draws the page again for what it shows already ([306b758d](https://github.com/Slatebox/slatebox/commit/306b758dedb0d4de84184c5c1cc5a55211e7ed41))

### Removed

- **boards:** delete a board from its menu, the Delete key, the chat or an agent, and undo it ([d243a25f](https://github.com/Slatebox/slatebox/commit/d243a25f0613cdab95c40aa666244a3ea494cb4c))

### Fixed

- **slate:** a board is in its diagram files, keeps its name through Undo, and leaves with it ([aa6ba9d5](https://github.com/Slatebox/slatebox/commit/aa6ba9d534947addb5c294843ac7b487ad4049a5))
- **boards:** a refused Undo of a board says where the board is, and names no menu entry that is not there ([94d29ece](https://github.com/Slatebox/slatebox/commit/94d29ecefadb47e8d8b684b7152529cd7f454f45))
- **start:** names of people and companies are left alone, and what a plan sets itself stands in any order ([1d4e7329](https://github.com/Slatebox/slatebox/commit/1d4e732949dfe2650da931f0555b37222f2468d9))
- **start:** a framed drawing shows its lines at once, and more notes are made in the look of the first ([bb56a8bc](https://github.com/Slatebox/slatebox/commit/bb56a8bc2df373cc51a56469b4d8bd44b5364f7f))
- **boards:** the first card somebody drags finds room ([5e2331b1](https://github.com/Slatebox/slatebox/commit/5e2331b17daf43a6395b2a395532995c191c6c60))
- **connections:** what an app left goes at once only when its person says so ([660e4247](https://github.com/Slatebox/slatebox/commit/660e4247b0131cc92026c8d2832c70bd761ebe0a))
- **reports:** a reported slate is drawn with its drawings, and its photos can be opened ([dccb06c0](https://github.com/Slatebox/slatebox/commit/dccb06c0122ba589ca5781ac365ee214d408d58b))
- **reports:** reports and blocks follow a student whose two accounts become one ([7b4a82fe](https://github.com/Slatebox/slatebox/commit/7b4a82fe989edcd19a79cbbb2eef1bb83e3b685a))
- **reports:** what a reported slate's drawing leaves out is all listed ([1e38b982](https://github.com/Slatebox/slatebox/commit/1e38b9820d40f4589a252b59b8dd88f1033429c9))
- **slate-reports:** files two slates share, a teacher's list, and the renewal of an app given less ([d7c5bdf5](https://github.com/Slatebox/slatebox/commit/d7c5bdf55ecc82c98c01b78bf963ec2f109be962))
- **slate-reports:** the moment a file is set aside decides who keeps it ([f2670e61](https://github.com/Slatebox/slatebox/commit/f2670e6192322b67b44ccc6b98554ad49d94ca06))
- **slate-reports:** one look after a file is set aside, and every name there counts ([8b91509b](https://github.com/Slatebox/slatebox/commit/8b91509bb39b2afa9d66b1eb20bd9bda23242604))
- **slate-reports:** Report stands last in the slate's menu, and moved files go through the file store ([b75b6a13](https://github.com/Slatebox/slatebox/commit/b75b6a13769f181bd237021a64319b0ca8ac762f))
- **team:** an invitation sent again follows the first one's rule for the mail ([9c4ef63b](https://github.com/Slatebox/slatebox/commit/9c4ef63b4dd9f5de349792102a73c794abcfa952))
- **export:** making a video finds the slate without its hidden notes again ([03fa4447](https://github.com/Slatebox/slatebox/commit/03fa4447d741e83d423ab2b3905ee765aafa07d4))
- **boards:** a course's check follows the first board still on its slate ([a457187d](https://github.com/Slatebox/slatebox/commit/a457187d9865db3c55280318cbec76799bcb4ca9))
- **boards:** with another board in focus, Add a card steps back with the rest of its board ([f782c301](https://github.com/Slatebox/slatebox/commit/f782c3012776d11535f39ecdde4cfcfdc4bd77f8))
- **slates:** a slate an agent made opens on its board whichever board is its first ([86b0dafc](https://github.com/Slatebox/slatebox/commit/86b0dafc724530f56b9eb667cca6b5299ab24aff))
- **boards:** an agent asks before a whole board goes, and the conversation's own program leaves that to the person ([a7fc87ed](https://github.com/Slatebox/slatebox/commit/a7fc87ed2331d8876ff9623a3ddcf40934207558))
- **boards:** the page asks its questions about a deleted board in the order it had ([b6c56e9c](https://github.com/Slatebox/slatebox/commit/b6c56e9c6b207d458847406081221603d21fee00))
- **present:** a presentation whose notes an agent named like a board's cards plays its own steps ([85a1999b](https://github.com/Slatebox/slatebox/commit/85a1999bea97fc9d358d4b3ab6363849d5da8f54))
- **present:** a slate whose notes an agent named like a board's cards keeps its share picture ([01354886](https://github.com/Slatebox/slatebox/commit/01354886bb29bb261dc7d765e5b75600136b52fe))
- **diagrams:** a Mermaid diagram with subgraphs is refused far less often ([23410ff8](https://github.com/Slatebox/slatebox/commit/23410ff8e78258bb099ff540eb7c2f60e60285b4))
- **present:** what a board drew is asked board by board, the presentation's copy of the slate included ([2db47320](https://github.com/Slatebox/slatebox/commit/2db473207993467799172eec3b5d036bc98e08ce))
- Journey's sizes count square signs in full, and its flag is no picture shape ([c76031fd](https://github.com/Slatebox/slatebox/commit/c76031fd77c63c8679b459636fd855472626a58f))
- Journey reads which way a slate grows from where the tickets stand ([dee3ca0a](https://github.com/Slatebox/slatebox/commit/dee3ca0a3a25e2815cd3964623be6b41c2fb8a57))
- **library:** publishing starts from whole words ([b23ba129](https://github.com/Slatebox/slatebox/commit/b23ba129bc7228988e5e36d4704d7f09468fbc42))
- **library:** the seven briefs' tellings follow their corrected packages ([15ff2048](https://github.com/Slatebox/slatebox/commit/15ff20483b104c7bb1f5b8fca58774a5d43ae209))
- **library:** 47 minutes shows its whole red line ([53492dbe](https://github.com/Slatebox/slatebox/commit/53492dbee30a733b6a6da260456e921798830e37))
- **library:** the renewables brief keeps its date in one piece ([8e405d9d](https://github.com/Slatebox/slatebox/commit/8e405d9d2c3eefcc9440c62745f4afbf211822fa))
- **start:** the start page's picture of 47 minutes is taken anew ([392cee6f](https://github.com/Slatebox/slatebox/commit/392cee6f9f03fb6ce6de28e0a34bd9ae53af0eaf))
- **team-move:** a paid move is priced for the people who aren't turned off ([d5aca417](https://github.com/Slatebox/slatebox/commit/d5aca4177977da6f437faacc70e773d91bf4b8da))
- **team-move:** one invitation at a time for an address, one owner, and every sharing entry keeps its place ([edf41b7b](https://github.com/Slatebox/slatebox/commit/edf41b7b59576ace6279ba7411f19cce3d842c74))
- **team-move:** an open invitation holds the next one for its address back, whoever made it ([1923b123](https://github.com/Slatebox/slatebox/commit/1923b123d21a03e7fb1ff68bc240cec487729bae))
- **team-move:** what a move had to say when it went live can be read later ([e148f78c](https://github.com/Slatebox/slatebox/commit/e148f78c944abf16e0ec5f4f3f39f44eecab4080))
- **team-move:** slates sent by themselves arrive with every entry ([e52a353c](https://github.com/Slatebox/slatebox/commit/e52a353c0a7eef5807f47bbde02627725c5b8b1d))
- **selfhost:** the move page names whom its number of people leaves out ([8eb4b2e8](https://github.com/Slatebox/slatebox/commit/8eb4b2e8cc44597c839547725695040a65111424))
- **team-move:** lines kept from visitors go with the change they are of ([ed21fa27](https://github.com/Slatebox/slatebox/commit/ed21fa274fdf8a556355eab0d542e9f0e467374f))
- **export:** at an address without https, Video says that the address is the reason ([f876567e](https://github.com/Slatebox/slatebox/commit/f876567e15ce09797bf61a4fd82e051bd16e30d7))
- **present:** the player's bar and "Made with Slatebox" never share space ([d7787c7e](https://github.com/Slatebox/slatebox/commit/d7787c7e706c166988f70f240e31832e10b04dbb))
- **present:** the agent's answer to a change never speaks of cost ([de71e3d3](https://github.com/Slatebox/slatebox/commit/de71e3d36f2e0b1c76218f91f2ffe5c0cb8be0e4))
- **present:** names, notes and a changed slate count as changes to a presentation ([f6256750](https://github.com/Slatebox/slatebox/commit/f625675013a5dfcae349f76fca2938be4613553a))
- **present:** where only the name, description or notes changed, that is what is said ([52efbb40](https://github.com/Slatebox/slatebox/commit/52efbb40508999aed4160b94699e6e21241ee70c))
- **present:** a presentation stays when its slate grows past 300 notes ([589ef6db](https://github.com/Slatebox/slatebox/commit/589ef6db63e9107b146e3a47b0e3cb7c4759ed31))
- **boards:** somebody else's change to a board is drawn with no error on the page ([d5f72e1d](https://github.com/Slatebox/slatebox/commit/d5f72e1d9f9eea66cc840f122c1a69d0cce6395c))
- **boards:** a card kept after its board is gone still looks like that card ([a6fc1b2e](https://github.com/Slatebox/slatebox/commit/a6fc1b2e6070e4f103a26b2cad7b1fa4140bf7a5))
- **boards:** Undo of a deleted board leaves the view alone, and works after a Keep too ([f0643f9e](https://github.com/Slatebox/slatebox/commit/f0643f9ee1382b75b2f4906d8f8d7b090a4a1714))
- **present:** a page of a file shows whole notes, and downloads wait for their fonts ([8425e83e](https://github.com/Slatebox/slatebox/commit/8425e83ec5768978e8b1154b705191478448a82a))
- **present:** a page that steps back brings in no note the presentation never shows ([51689b5c](https://github.com/Slatebox/slatebox/commit/51689b5cf8dc2b975f0be24b0301c1cef4fa335d))
- **files:** the chat's files and the SVG for design tools wait for their fonts too ([d2f333f6](https://github.com/Slatebox/slatebox/commit/d2f333f6a6ae7a603dc387a27922c3620192cac2))
- **3d:** a pin in a pocket stands on its floor, and the pocket is as deep as drawn in every file ([59c52f83](https://github.com/Slatebox/slatebox/commit/59c52f830decb5d43d7cf964ce8ad18e1b382626))
- **boards:** on a phone the words that a board was deleted never lie on a board's menu ([e8cad4e6](https://github.com/Slatebox/slatebox/commit/e8cad4e618c08ed8438b4871867fa37bec4ca44d))
- **present:** a step headed with a clause of a long note keeps its words over a quiz nobody has tried ([6ad0de20](https://github.com/Slatebox/slatebox/commit/6ad0de20bbbab578edb20b14b493160b9bf89f42))
- **ship:** a change reaches the app's own checks before a release, not only the full run after it ([d28ee4b1](https://github.com/Slatebox/slatebox/commit/d28ee4b141b16d918406c238800ae72a7dbdfabe))
- **slates:** a note written in while a drawing is taken back stays stored ([adf9c17c](https://github.com/Slatebox/slatebox/commit/adf9c17caf7b759828b2afb56d96d26f870f14cd))
- **boards:** two people keep the same deletion at once, and Undo still brings the board back ([891acf47](https://github.com/Slatebox/slatebox/commit/891acf47ba089c824dbd059ad2eb4275a74f4ef0))
- **boards:** a deleted board that is brought back stands where it stood ([285fcc71](https://github.com/Slatebox/slatebox/commit/285fcc71cc4a8b536a43343afd571269111b5ffe))
- **present:** a picture waits for sound that is late, and no longer goes back to it ([8def558e](https://github.com/Slatebox/slatebox/commit/8def558e7ac5ed7aa16a052fa14bb99fb754e29c))
- **phone:** one place says how much of the screen is taken, and nothing ends under the zoom bar ([6ca5b23a](https://github.com/Slatebox/slatebox/commit/6ca5b23a53ab3d15c7d54eb6bcc41a54327be8df))
- **phone:** a note's tools stand beside the zoom bar, and the engine hears how much of the foot is taken ([fa05d6f4](https://github.com/Slatebox/slatebox/commit/fa05d6f422c2eb66548a0f0318878d57acfe0cd6))
- **phone:** Keep all and Discard all in one bar inside the screen ([d0f79ce1](https://github.com/Slatebox/slatebox/commit/d0f79ce1bbef4dbcffa611fbff15dcd3ff19c117))
- **suggestions:** Keep leaves a person's newer place and colors, and says so ([71b12af3](https://github.com/Slatebox/slatebox/commit/71b12af3e957c2f3e18403d26dcd5cafdb0398c4))
- **3d:** a second agent's change to a note is offered once the first is kept ([5c979f8f](https://github.com/Slatebox/slatebox/commit/5c979f8f6cdbe610541cc4162e9e5ee10e919174))
- **suggestions:** a page that stays keeps its notes, and a gradient never covers a newer color ([55200876](https://github.com/Slatebox/slatebox/commit/5520087650e2dc7e4c45564ccc09fbeaf29d1023))
- **suggestions:** a note its page took along is still the agent's, so keeping its own place lands ([8541a8df](https://github.com/Slatebox/slatebox/commit/8541a8dfec6672c78cd370b6c25bb73579b5b4e7))
- **suggestions:** a page and its notes end in the same places whichever is kept first, and an Undo puts all of them back ([f84ac68f](https://github.com/Slatebox/slatebox/commit/f84ac68fa5a6c08067aa633b6c48174b3870c9ab))
- **comments:** a note people are talking about stays when an agent takes its edit back, and a person's own Undo says what it took ([175c0348](https://github.com/Slatebox/slatebox/commit/175c0348d0d9ae99f4b14020fca700173c66c4ec))
- **comments:** a deleted note's words go to editors only and leave with it, and an agent's undo of a kept change leaves commented notes too ([d3db281d](https://github.com/Slatebox/slatebox/commit/d3db281d0f10afc1bb1ad37c06299ca54f6f1613))
- **comments:** what a deleted note said is told to the people who see it in Versions and can put it back ([6adce0c8](https://github.com/Slatebox/slatebox/commit/6adce0c87c03672b1cc1dacabe4de8fd8f82a373))
- **phone:** a new drawing stands in the middle with the phone on its side, and at 320 px all three steps are on the screen ([59ed87d2](https://github.com/Slatebox/slatebox/commit/59ed87d23abfc631211b51377091500c005f0ff4))
- **phone:** a phone held sideways is a phone for the cards in the corner too ([b88006c6](https://github.com/Slatebox/slatebox/commit/b88006c61da348eb33dbf86056798bec5177ec72))
- **suggestions:** keeping an agent's new notes no longer selects one of them ([656b4f26](https://github.com/Slatebox/slatebox/commit/656b4f2684dc821817e053f5a30c6151188b446f))
- **phone:** the smallest phone held sideways has its tools in one row along the foot too ([e2687913](https://github.com/Slatebox/slatebox/commit/e26879133c957606d83e3b127ac757208b11995d))
- **suggestions:** a place is one thing, so a note moved by hand along the other axis stays too ([4178fb4a](https://github.com/Slatebox/slatebox/commit/4178fb4a36b885154103565b4c79e42262642559))
- **phone:** a second agent's change no longer moves the view while the bar asks about the first ([f25c2cba](https://github.com/Slatebox/slatebox/commit/f25c2cbaeff01bebd0e6d4abd971d7a66e796570))
- **phone:** Undo comes back once Ask Slatebox is closed over a note's tools ([bb397471](https://github.com/Slatebox/slatebox/commit/bb397471618f887eed86fa70363fa521b1a02e74))
- **phone:** Connecting and its Cancel stand whole on a small phone held sideways ([00ca00ab](https://github.com/Slatebox/slatebox/commit/00ca00abe3d0ce961138e5c8532c5f9c59f799eb))
- **canvas:** nothing that opens at the edge moves the view while somebody types, holds a note or has a menu open ([d5cb03cf](https://github.com/Slatebox/slatebox/commit/d5cb03cf3f361101fba4455538e1c40dad517c14))
- **undo:** an agent's undo leaves a note somebody moved since where they put it, along both axes ([fa20f94a](https://github.com/Slatebox/slatebox/commit/fa20f94a9c4cee67bf01746b57c707056cb90c93))
- **canvas:** the view also waits while the Keep bar asks ([62692290](https://github.com/Slatebox/slatebox/commit/626922901402e35c4631150e132cf5b76508d008))
- **phone:** no small map over a note's tools on a phone held sideways; the bar is tried with Copy in it ([82a8053d](https://github.com/Slatebox/slatebox/commit/82a8053dcc14a7e594ed1bb69d475f6623b0487a))
- **phone:** See the whole slate waits where the cookie notice leaves no room beside the Keep bar ([7a579014](https://github.com/Slatebox/slatebox/commit/7a579014660855cc22edde05d48b1569867edd1d))
- **phone:** what waits beside the Keep bar takes no press while it is not seen ([db2c5f73](https://github.com/Slatebox/slatebox/commit/db2c5f7366f74b4fff26725104ac68ebc5769e5e))
- **export:** what is said while Export is open stands at the foot, not over its title ([a27356e5](https://github.com/Slatebox/slatebox/commit/a27356e5f8127e49b3918dc6ec442130c78d5068))
- **suggestions:** every board an agent would delete is named before Keep all, beside the real size ([202abded](https://github.com/Slatebox/slatebox/commit/202abded54820dbebec0871da3e93317e11cd5b9))
- **suggestions:** a real size sent on its own waits with the agent's notes, never with a board to be deleted ([965ffb2d](https://github.com/Slatebox/slatebox/commit/965ffb2d40ff2849eebcbb870abd03ccdaf2a820))
- **boards:** the page of the one whose Keep counted always says that the board was deleted, with its Undo ([36f48440](https://github.com/Slatebox/slatebox/commit/36f484401e3cc61a08775d50f2ca577963e5dfc0))
- the agent's own brief for a drawing is never written on the slate ([af1e98bf](https://github.com/Slatebox/slatebox/commit/af1e98bf872d749476ece9b197547b28964f7b90))
- **canvas:** a drawing begins with one title ([f1ca1892](https://github.com/Slatebox/slatebox/commit/f1ca1892be3c4231c57427b2c56a7e827eca60da))
- **canvas:** a finished drawing names a slate nobody has named ([450de23c](https://github.com/Slatebox/slatebox/commit/450de23cd7e2703f2c8ffac4c99de97659a16be0))
- **canvas:** the words of a branch stay inside it ([b1c28616](https://github.com/Slatebox/slatebox/commit/b1c2861615a66d32fe88ac32439b19781b744851))
- **canvas:** no hollow box beside a note whose agent named a shape ([f386791a](https://github.com/Slatebox/slatebox/commit/f386791a12a7d8efecb40407ee253975a108c72e))
- **canvas:** a wide drawing fits the screen, and steps lead from one to the next ([da169369](https://github.com/Slatebox/slatebox/commit/da16936904113e683cdced4c124b0e13aa2677c3))
- **canvas:** a branch that only says a drawing's title again is left out ([fa2b9f03](https://github.com/Slatebox/slatebox/commit/fa2b9f03d9494d5d5ab47a26f041fdbd14ede519))
- **canvas:** a flow's first step is never taken for a second title, and nothing loses its line to the title ([8117ed95](https://github.com/Slatebox/slatebox/commit/8117ed95213135f17cb25f9397d01652e638ceb6))
- **saves:** a person's own answer about a note is saved with it, also when it comes at once ([bacbe533](https://github.com/Slatebox/slatebox/commit/bacbe5336b3544431453812858669e87cd7acf64))
- **saves:** what a page's save wrote is known by what the save said ([fec0988c](https://github.com/Slatebox/slatebox/commit/fec0988c5bec6be79eb45cddfaebe3454ffaceab))
- **boards:** a press on what lies over a column is its own, and opens no card under it ([4174d225](https://github.com/Slatebox/slatebox/commit/4174d225c9df547d49b55ca9d1bff1568f2cefe6))
- **boards:** whoever opened a slate by its link and keeps an agent's deletion of a board reads that it was deleted, with its Undo ([22972100](https://github.com/Slatebox/slatebox/commit/22972100f63c154687fa368495d2b33895e057a8))
- **library:** the parts of three held presentations lie closer, no flight over an empty slate ([6f1fe141](https://github.com/Slatebox/slatebox/commit/6f1fe14117c25b0eead4fdf13bfb2091d1d99e61))
- **films:** the wheelchair route is whole when the agent counts the tables ([73774cb9](https://github.com/Slatebox/slatebox/commit/73774cb9a5879e364f6e27dad004509e1ebd962f))
- **library:** the agent marks what code can't show, it does not ask ([9aeabd44](https://github.com/Slatebox/slatebox/commit/9aeabd4431f5a1f0d331967885e8ff025b712c80))
- **library:** the 32-files sentence asks for blocks in 3D, as the film shows them ([f3077f6c](https://github.com/Slatebox/slatebox/commit/f3077f6cad0dd19a159992cb1cba453ed145602d))
- **library:** four films reach their next scene sooner, and the last step of the 32 files has time to be read ([e5abf89f](https://github.com/Slatebox/slatebox/commit/e5abf89fcf2180cee0f0b68f014ca88205f984ac))
- **start:** a website is read when its address is given or it is named as one ([e29932d0](https://github.com/Slatebox/slatebox/commit/e29932d0377a242e4c840cd7ec1778b5d7e1e015))
- **start:** the drawing is in the language of the person's own words, like the board beside it ([0a4a0913](https://github.com/Slatebox/slatebox/commit/0a4a09130622cbc7e59cf34507342eb267f5c9a5))
- **chat:** a drawing that has landed no longer says that you can keep or discard it ([1e20598d](https://github.com/Slatebox/slatebox/commit/1e20598d7ffe05647907a2a3819eb4ecf205a1e5))
- **start:** a team board never stands in beside a board of the person's own plan ([1a7177f9](https://github.com/Slatebox/slatebox/commit/1a7177f92e70f24dbd6479c3dcfebe79eb45746e))
- **start:** the same build asked for again while it is made gets that build ([d47bfed3](https://github.com/Slatebox/slatebox/commit/d47bfed32d3420d051c38786aec163a93cd63f16))
- **chat:** only the offer to keep or discard the preview is left out, never a sentence of the answer ([84716446](https://github.com/Slatebox/slatebox/commit/84716446eee4b9f79a7757431123d3fab2e80c14))
- **drawing:** a saved drawing is one every open page can draw, with only the lines that were meant ([0c396831](https://github.com/Slatebox/slatebox/commit/0c396831ae244af08e62d95d9c2e7e67ffbe4a66))
- **drawing:** a line stored without an id can still be changed, and a line named twice is found by either name ([727dfb8f](https://github.com/Slatebox/slatebox/commit/727dfb8f73db52876232d0376ee6ba95c4c795ac))
- **chat:** a drawing is said to be on the slate once it stands there, and every open page fetches the one it could not draw ([0525f303](https://github.com/Slatebox/slatebox/commit/0525f303f0e082a5b3f7ed7535f1ffba3cf88926))
- **chat:** a slate left before its drawing stands is not told that the drawing is missing ([a759b334](https://github.com/Slatebox/slatebox/commit/a759b334c23fb36bc9d512f3c7559a5589283869))
- **chat:** Undo takes off a drawing the page had to fetch itself ([b533efdd](https://github.com/Slatebox/slatebox/commit/b533efdd7126b90a66214ca7e426fb1154fce8ed))
- **start:** the drawing a plan asked for beside its board is always drawn on the slate ([7f686a49](https://github.com/Slatebox/slatebox/commit/7f686a495f303afe497315bb6460bcfd39564f08))

## [2.98.1] - 2026-12-31

### Highlights

When you keep a drawing, the closing line follows the language of the reply in
English, French, Spanish, German and Portuguese. If you ask for a poll and get
a drawing, the reply explains how to collect votes when the room feature is on.
New slates can take a short title from the plan or the headline of a design.
Links to /new with a prompt fill in your request and wait for you to send it.

### Changed

- **chat:** use the shared iteration style in the reply language counter ([e7c78825](https://github.com/Slatebox/slatebox/commit/e7c788257d98fd147b0f60c63594e930e23aeb9d))

### Fixed

- **slatebox:** install the signed 2.97.0 image ([dac361a1](https://github.com/Slatebox/slatebox/commit/dac361a13861475078d18852eae3b5fd5160629c))
- **start:** keep linked prompts editable and hide signup questions while presenting ([7a09d90b](https://github.com/Slatebox/slatebox/commit/7a09d90b4298bc38a81ade10a8df6d3eb8520185))
- **chat:** match closing lines to the reply and distinguish a drawn poll from a live one ([5c63a2f2](https://github.com/Slatebox/slatebox/commit/5c63a2f2897b33c4adcaeba446a3dd6fbd4c3dd1))
- **start:** keep plan and design titles in sync without overwriting a rename ([4d55961b](https://github.com/Slatebox/slatebox/commit/4d55961b80babfaedfcde66fc33caab5ede48dc0))
- **chat:** recognize a short Spanish drawing confirmation without a poll prompt ([20b1baca](https://github.com/Slatebox/slatebox/commit/20b1bacab510121bb55c3941169d9e3ab351b3b8))
- **start:** distinguish a drawn poll from the shared slate people can edit live ([302975fd](https://github.com/Slatebox/slatebox/commit/302975fd687941f0fc60a26a6f203786e04ca5d1))

## [2.98.0] - 2026-12-31

### Highlights

In Growth, compare tagged campaigns by signups, hands-on edits, live collaboration
or new Slatebox Pro subscriptions. Switch to Facebook to see how individual posts did. Open
a campaign to see how many of its signup accounts edited or shared a slate, including
work they did as guests. This report uses existing Slatebox Cloud counts.

Design Studio understands more ways to write opening days. Give it “ouvert lun-ven”
and it can flag a missing Monday or Friday. Write “mon café” and it recognizes the
French word for “my.” A deadline for the flyer stays separate from the day of the event.

### Added

- **growth:** compare tagged campaigns and measure edits and shares within signup cohorts ([77d22854](https://github.com/Slatebox/slatebox/commit/77d22854bd51a0169008dee991b96d9999ee30b1))

### Changed

- **growth:** distinguish signup accounts from the deduplication store and clear new lint findings ([2f3a9f3a](https://github.com/Slatebox/slatebox/commit/2f3a9f3a04387e0cd4d790477884e0aa531cf356))
- **previews:** share touch instructions and keep repeated step titles distinct ([335cb733](https://github.com/Slatebox/slatebox/commit/335cb733212d54bc4ad9f38a89c6cb30b98b22ad))
- **growth:** name the campaign count formatter distinctly from the tool tray renderer ([fda07c14](https://github.com/Slatebox/slatebox/commit/fda07c14a02f95243bb01c3fecce51b6d38e59d1))

### Fixed

- **design:** recognize short weekdays without reading French mon as Monday ([b6b21a63](https://github.com/Slatebox/slatebox/commit/b6b21a638fcfc0357af686970ef01f7b3586a92a))
- **design:** keep a flyer deadline separate from the event and check both ends of opening ranges ([a97c966d](https://github.com/Slatebox/slatebox/commit/a97c966d51f56155cd4b4ba112d24eb945a6843b))

## [2.97.0] - 2026-12-31

### Highlights

Server admins can open any day in the signup chart to see who joined. It starts with
verified accounts and shows unverified accounts and known test or disposable addresses
separately. Use Find users to search across dates by name, email, username or account ID.

On a phone, a presentation in the library draws the opening step without loading every
other step into the preview. Open the full view to explore the whole slate. On the canvas,
the board loads ahead of the 3D controls unless you ask for 3D right away.

### Added

- **admin:** separate new accounts with test or disposable addresses ([2cc39ec7](https://github.com/Slatebox/slatebox/commit/2cc39ec79e9c7c15e28cee1dff5bd49de3c47792))
- **admin:** inspect verified signups and find users by name, address or ID ([f15a667f](https://github.com/Slatebox/slatebox/commit/f15a667f4408e84f63af3a989a513ceb2cb2bcbf))

### Changed

- **canvas:** the 3D switch comes after the board, not before it ([19160749](https://github.com/Slatebox/slatebox/commit/191607491678f4cb8ae8ffbbbf999e45c179f4e1))
- **canvas:** what waits with the 3D switch is no part of 3D's own folder ([6bc3deb1](https://github.com/Slatebox/slatebox/commit/6bc3deb1f3da8e597af0a575d15216142fe026ab))
- **library:** draw the visible step on phones and keep the full outline accessible ([abe4d535](https://github.com/Slatebox/slatebox/commit/abe4d5353c09c4e1e90549d08799073209c9174f))

### Fixed

- **admin:** lead with the address that explains the signup category ([a8f23867](https://github.com/Slatebox/slatebox/commit/a8f23867fa4aff10ce7721b424daff5e515cc381))
- **canvas:** leave shortcuts alone after navigating away during a load ([942e66f4](https://github.com/Slatebox/slatebox/commit/942e66f44c968e121cf9eb3203e0eace8f7447fd))
- **admin:** keep open tabs on the original search contract and validate paged requests separately ([8ed0b42f](https://github.com/Slatebox/slatebox/commit/8ed0b42f40e3700c13f757de8f5a087fae859756))
- **admin:** keep the server admin guard and use the directory filter in full for signup totals ([440251f8](https://github.com/Slatebox/slatebox/commit/440251f815a8421f27205f4cb12bbb9c509ad1db))

## [2.96.0] - 2026-12-30

### Highlights

If you run a Slatebox server, you can now turn on a dedicated connection for Google at
`/mcp/google`. People can find a team diagram, draw a flowchart or mind map, and suggest edits
on the same slate. The connection asks for permission to read and edit. It cannot share a slate
or delete one. Google controls availability in its own products. See the [setup guide](docs/google-connected-apps.md).

### Added

- **mcp:** add a dedicated Google connector for reading and editing diagrams ([ccbc3d80](https://github.com/Slatebox/slatebox/commit/ccbc3d80e28d76fd632383b11a993fbba1252c1f))

## [2.95.0] - 2026-12-30

### Highlights

#### Fixed

- **The pull request Slatebox keeps open stays one you can merge.** When your default branch took in files Slatebox wrote, or the last
  pull request was squashed and its branch kept, Sync to GitHub and Living architecture now bring the default branch in first, with an
  ordinary merge commit. A file a person changed is never written over in silence: the recipe's card names it and says what to do.
  For a file only Slatebox makes, such as `SPEC.md`, its newest text goes on, and the pull request says somebody had changed it.
- **Two saves at the same moment** no longer end in "GitHub answered 422." Slatebox tries once more, then says so in plain words.
- **Setting up Living architecture goes on past Sync to GitHub.** Continue could stay gray there with "Pick one repository", and its
  settings showed a repository field with `@read` in it. Both now say what happens: each repository it reads keeps its diagrams,
  through one pull request you merge.
- **Sheet-backed live board and Design doc to diagram can be set up.** A file picked from Google Drive wasn't taken, so neither
  could be turned on. It is now, and it stands there by its name, also when you come back and in the recipe's settings.

#### Security

- Security fixes: update as soon as you can.

### Fixed

- **recipes:** setting up Living architecture goes on past Sync to GitHub ([fafdb23d](https://github.com/Slatebox/slatebox/commit/fafdb23d5dc6aa84cb15f7b852e4ff225f008074))
- **recipes:** files picked from Google Drive are kept as each recipe asks for them ([aa603674](https://github.com/Slatebox/slatebox/commit/aa6036747e6cbc96923948b06fe957cf4dd5b9a3))

## [2.94.0] - 2026-12-30

### Highlights

#### Changed

- **A picture your agent makes for an infographic never covers its words.** A page without a place for one gets a strip of its own above
  the heading, and callouts stay in front of a new picture. Laying the page out again keeps the picture and makes no second one; one you
  moved stays where you put it, and Undo brings back the page as it was.
- **A picture made for an infographic fits into its page.** It takes the largest free area, or the page is laid out again with a place
  for it, so the page keeps its size. A page you changed by hand is left as you made it and grows by a strip. When there is no room
  without covering something, no picture is made, you pay nothing, and you read why.
- **A picture on an infographic is no longer cut through.** Your agent draws it for the shape of its place, so what it shows stands whole.
- **An infographic with little on it fills its page.** Its words are larger and its steps go down the page, where the lower half used to
  stay empty. Pages that are full look as before.
- **Ask for a design in several sizes in one sentence.** "Make a post, a story and an 18 x 24 poster of this too" gives the same design in
  each size, laid out for it, with one Keep and one undo. A size that is there already is not made twice, and Slatebox asks how big a size is
  when it does not know it. It also works in German and Spanish, and together with other changes: "make it green and give me a story". Before,
  that sentence drew plain pages that had nothing to do with the design.
- **A design takes a color set by its name** ("use the Pine colors"), and words like "at the bottom" are no longer printed on the page.
- **Wide pages and small cards look designed.** A design made as a LinkedIn picture, a banner, a postcard or a business card stands on one
  ground, without a box in a second shade beside the words. A picture keeps the side it ran off, a headline inside a drawing stays inside
  it, and one over an awning uses the whole width. A square keeps its picture as large as on the page it was made from. Words on a plate stay
  well inside its rim, with the plate as high as the card, and words
  alone fill the height, short headline lines joined. On paper no letters are smaller than 6 points,
  and every line you wrote stays on the page: a size too small for all of them is not made, and the reply names the line that has no room.
- **Change a design in German or Spanish too.** Colors, the paper size and the date: "mach es grün", "hazlo en A4", "ändere das Datum auf
  9. Oktober", also two in one sentence. It is done at once and costs nothing, as in English.
- **More of a design by saying it.** "Call this page Front window", "change the drawing", "align the headline left", and two things in one
  sentence, also when one of them is so already.
- **The size list says what will not work before you press.** A size too small for all your words, or one that would cut the picture to a
  strip, is gray with the reason under its name. When something on the page is locked, one line over the list says so.

#### Fixed

- **A note a teammate has just written in stays when you take your drawing back,** on a slow connection too. It could stay on everyone's screen and be gone after a reload.
- **You read what pays once today's free agent requests are used up.** With a balance of your own or your team's, the line under Ask Slatebox
  names it, instead of telling you to get Slatebox Pro or a balance.
- **The Branding page is easy to read for everyone in the team.** Who can't change the brand kit sees its colors, logos, fonts and note colors, each beside
  a picture of where it shows, without upload boxes and fields that only admins can use.
- **Answers about a headline fit what you see.** "Center the headline" looks at the letters, and a color is said to be hard to read only when
  it is, on what the words really stand on.
- **The library reads better.** Summaries end with a whole sentence, dates read "Dec 25, 2026", a flyer or a card is called a design,
  and in a slate's full view the zoom control no longer covers the lower left corner of the board.
- **An infographic laid out again keeps the link of its credit line.**
- **Infographics are set better.** Headings no longer touch the edge above them, and the words are in the look's own typeface instead of
  Arial.
- **A connected agent says which team to open.** An agent you connected in one team stopped with "sign in again" as soon as you opened
  another of your teams. It now says which team it works in, so you open that team and go on, with the same connection.

### Added

- **design:** designs.resize, the same design in other sizes for a connected agent ([7e2b293e](https://github.com/Slatebox/slatebox/commit/7e2b293ee184e1418847e0799c9a68b838016f05))
- **design:** colors, paper size and the date by chat in German and Spanish ([a455f08f](https://github.com/Slatebox/slatebox/commit/a455f08fb72bdd99c1d497ea764df2cf9b23eda2))
- **design:** the page's buttons in words, and answers about a headline that fit what is seen ([0a4cb1a5](https://github.com/Slatebox/slatebox/commit/0a4cb1a54f5dc948be5dad871dfb5db65cb55b95))
- **design:** the size list says which sizes will not work, and why, before a press ([d27e4449](https://github.com/Slatebox/slatebox/commit/d27e44493123d2b2e72b98895572b60d22c0d04a))

### Changed

- **teams:** one rule says what a page reads of the team's look ([ff0c5173](https://github.com/Slatebox/slatebox/commit/ff0c517349edaa7d3f49dcfc12b4fb07e0295c60))
- **teams:** a page is sent the fields of the team it shows ([8e582cb8](https://github.com/Slatebox/slatebox/commit/8e582cb89f5b0b3d64be6ed3c12b0b7fc49e83c6))

### Fixed

- **slatebox:** install the signed 2.92.0 image ([28fc3345](https://github.com/Slatebox/slatebox/commit/28fc334557bee4b9764d9a679b44620e942571ac))
- **slates:** a note written in while a drawing is taken back stays stored ([a090cef0](https://github.com/Slatebox/slatebox/commit/a090cef060cdad963dc49d3d6662a052cbda4ff9))
- **brand:** the Branding page shows the kit as it is to who may only look ([27b2022d](https://github.com/Slatebox/slatebox/commit/27b2022d9560f4785bdabab9f67215c9ce987da8))
- **infographics:** a picture never covers a page's words ([44de57b6](https://github.com/Slatebox/slatebox/commit/44de57b6088b178dca4a52a3eb196caa47f6ce2f))
- **infographics:** a page laid out again keeps its picture, in its place and in front ([64ba82b1](https://github.com/Slatebox/slatebox/commit/64ba82b19b81f66ddda0fb1b70b4ff4203399443))
- **design:** other sizes by words, several in one sentence, as the button makes them ([20b2a39d](https://github.com/Slatebox/slatebox/commit/20b2a39d607978e2663b5356c9ac2efe8650e747))
- **design:** wide pages and small cards stand on one ground, and nothing on paper is under 6 points ([2f36d76d](https://github.com/Slatebox/slatebox/commit/2f36d76d385409d7bfbdb5a54221ec0c65db023e))
- **design:** words on a plate stay inside its rim on a small card ([6e44dfa2](https://github.com/Slatebox/slatebox/commit/6e44dfa2e4932539c3c9a6c043187d15e6036f1d))
- **design:** a wide size made from a square or tall page is filled ([043e3ef2](https://github.com/Slatebox/slatebox/commit/043e3ef24ecc96b4e06667dd248e92f27f8081f0))
- **design:** every line stays in another size, or that size is not made and says why ([e44ff24f](https://github.com/Slatebox/slatebox/commit/e44ff24f21293bc3796d8fd2b1810abb5bdc3e4c))
- **library:** whole sentences, American dates, designs called designs, and a board no control covers ([81b38cd8](https://github.com/Slatebox/slatebox/commit/81b38cd80ec7089702846db518a55f590cf71cab))
- **infographics:** headings away from the edge, in the look's own typeface ([b808bd05](https://github.com/Slatebox/slatebox/commit/b808bd051bd9b6944f0fe8201ed966adb36661f5))
- **design:** a square keeps the arrangement of its upright page ([1a8b5b2e](https://github.com/Slatebox/slatebox/commit/1a8b5b2ec19b447d77eb04bd7bfd4a27628d0607))
- **design:** agents are told that a design's PDF has its own pages ([b3201055](https://github.com/Slatebox/slatebox/commit/b3201055508560c5b8fc24748ce7d9689039ac83))
- **design:** your logo and another size in one sentence ([d961a8fb](https://github.com/Slatebox/slatebox/commit/d961a8fbc2ba617221c5b1f466d449d0fad0ebfc))
- **start:** the infographics' pictures on the start page show their new typeface ([4ffc47a3](https://github.com/Slatebox/slatebox/commit/4ffc47a32a4d9c98510d0703c83b6f02b9a08f72))
- **agents:** a connection says which team to open, and recipes are asked by where they are ([3f6aa5b7](https://github.com/Slatebox/slatebox/commit/3f6aa5b74d043251a7e51c669fdaeeace6f107db))
- **design:** the size list asks in short steps, follows the page, and says once when no size works ([aa93fe1e](https://github.com/Slatebox/slatebox/commit/aa93fe1e482b7eef68fe28baf4ae923fabec0fc5))
- **infographics:** a picture takes free room or a place in the layout, never room that is taken ([842aea06](https://github.com/Slatebox/slatebox/commit/842aea06f406358fb7d2a5022b603f245487895e))
- **infographics:** a page with little on it is spread over its height ([9b905fcb](https://github.com/Slatebox/slatebox/commit/9b905fcb07927a5a0578ff18440229594602b62f))
- **infographics:** a page from before pages were spread stays laid out as it was ([6b28181d](https://github.com/Slatebox/slatebox/commit/6b28181db7b4354f2ad0d49c5e543e1e81d44008))
- **canvas:** many changes that come in one go are shown once, so keeping a design in five sizes no longer stops the page's update ([616453eb](https://github.com/Slatebox/slatebox/commit/616453eb7fd84ef23672e2409cb376772a92d0ce))
- **design:** the answer about new sizes puts the design's title in quotation marks ([f6aad1c7](https://github.com/Slatebox/slatebox/commit/f6aad1c715b2f8caa2bc75c1163a2ac3845bd60a))
- **infographics:** a picture is asked for in the shape its place shows, so what it draws is not cut ([7d035cce](https://github.com/Slatebox/slatebox/commit/7d035cce29f59baf14a5097610208d3bebefd02c))
- **infographics:** a page nobody changed takes its picture into the layout, its credit linked or not ([15faf0e8](https://github.com/Slatebox/slatebox/commit/15faf0e8204d1a25a86f735ae11c6b85edf49355))

## [2.93.0] - 2026-12-30

### Highlights

#### Changed

- **When nothing is made on a new slate, nothing is charged.** An answer that is no drawing is asked for once more,
  and you pay for one answer only. One note that can't be read costs neither the others nor a second request.
- **In many more places, when the agent makes nothing you pay nothing.** That holds for presentations,
  components, course builds, profile and team imports, summaries, library drafts, recipes, questions about a slate, connected
  agents, a project with nothing to move and pictures. Your balance, your credits and your free requests stay as they were, and the
  message that says it failed says so too. When some of it was made before it stopped, you pay for that part only. When very many of
  your requests come to nothing in one day, Slatebox asks you to go on the next, and what others ask for never changes that.
  With very many running at one moment, the next one waits until one of them is done. When giving something back fails at first,
  Slatebox tries again by itself. That holds when a server stops in the middle too: what was charged for something that never came
  is given back about an hour later.
- **When a picture can't be made, you read why in plain words.** Either the words were refused, and you can say it another way, or pictures
  aren't available right now. With a model of your own or your team's, it is named, and you read who can check it and where.
  A presentation that couldn't be saved says so too.
- **When no answer comes, Slatebox says so.** If the agent is out for a moment or takes too long, you read that, and that your words are
  still there to send again. It no longer asks you to say it another way when your words weren't the trouble.
- **A public course build that ends with no draft isn't one of the day's builds,** up to five times a day, and a revision the agent
  couldn't make isn't one of the build's revisions.

#### Fixed

- **A drawing that came to nothing leaves no note behind.** The title note the agent puts down first goes again, for everyone on the
  slate, unless somebody has written in it, moved it or commented on it.
- **One Undo takes back a whole drawing again.** After the agent drew something on your slate, Undo said that someone else had changed it, then took away only the arrows and left the notes. Now one Undo takes back all of it, and Redo brings all of it back.
- **When the agent asks a question before it draws, you answer it right on the slate,** and your answer goes out with your first words.
- **Your first infographic starts, as a guest or signed in.** It was refused because the most it could cost was more than a free
  day, or than a month of Slatebox Pro credits. Now it starts when a short one fits, in Ask Slatebox too, sets more aside only while your
  day still has it, and tells you what it left out when it ran short.
- **A failed infographic is never charged.** When one can't be made, your balance, your team's and your credits stay as they
  were, and it uses none of your free requests of the day. If many fail in a row, Slatebox asks you to wait a few minutes or
  change the text, and when very many come to nothing in one day, to go on the next. What other people on your network do never
  makes you wait. With Slatebox Pro, Slatebox Business, a balance or your own key, however many come to nothing for others in a
  day never stops yours. One message to Ask Slatebox counts once.
- **A picture that isn't made costs nothing.** That holds for a picture made for a note, for a presentation and for an infographic, whether
  the image service refuses, blurs it, doesn't answer within two minutes or sends nothing, or the picture can't be saved. A presentation
  that asks for two and gets one pays for one, and one that can't be saved costs nothing, its pictures and the searches for them
  included. When the image service refuses six of yours in a row, you wait ten minutes for the next picture, and Slatebox says how
  long is left. When the service itself is out, you read "Pictures aren't available right now" and nobody has to wait once it is back.
  When many of your free pictures, or your network's, don't work out in one day, new free ones are paused until the next, and you aren't charged.
- **An infographic's preview is charged when you see it, not before,** and once, also when you load the page again. It says so beside
  Keep, on a phone too. Cancel it while it is prepared, or close the page before it is there, and you pay nothing: what it had set
  aside is free again at once, or within two minutes for a closed page. On an empty slate of yours an infographic is saved at once, and
  is charged when it is there. Cancel ten in a row and Slatebox asks you to wait a few minutes.
- **Compare looks says what placing a look uses before you place it.** It counts like a finished infographic, also when you
  discard it on the slate.
- **Compare looks shows the page you choose.** With Widescreen the looks kept showing the tall page.
- **An infographic made from a slate says how many notes a board still hides,** and what it left out.
- **A change to an infographic that changes nothing says so,** with no preview to keep.
- **An agent request cut off by a server restart no longer keeps others waiting.** What it had set aside is free again within
  about four minutes. When you had not been shown anything yet, your free request of the day comes back too.
- **Infographics work with more models.** The agent is now told exactly what each kind of section needs, so a bar chart with no
  bars or a process with no steps is far less likely to come back, and when a section is wrong the agent is shown a correct one to follow.
- **When the agent can't be reached for an infographic, it says so in plain words.** It named the model and an error number.
- **An infographic that can't be planned says so once.** Ask Slatebox used to make it again up to three times, so you waited
  longer and paid for each try. Now it stops after the first and tells you what to do. When the agent gives no answer, you
  read the real reason, such as that it took too long or that no model is chosen yet.
- **A change to an infographic gets one fix before it is refused.** When the agent's change doesn't fit the page, the agent is
  told what is wrong and tries once more in the same request. If that fails too, you are told once.
- **No more "not a function" in Ask Slatebox.** When the agent makes a mistake in its own work, you read that your slate is
  unchanged and what to try. The technical error goes to the server's log.
- **For administrators:** a test of an infographic prompt now asks the model exactly as a person's request does, and each model
  has a new setting, "Takes a choice of forms in a schema", to turn off for one that refuses such requests.
- **A second infographic works on a slate that has one.** It goes beside the first, and a change to one leaves the other as it is.
  The lines between its steps show there too, beside any other note, and after a reload. A change you ask for says which page it lays out
  again, and undoing or removing the last one never brings it back by itself.
- **The preview of an infographic looks like the infographic.** Every word had a pale box behind it and every icon and card its
  own dashed outline. Now one dashed line goes around the page.
- **The look you choose in Compare looks is in view.** The canvas jumped back to an empty spot right after placing it. It is
  drawn as it will look, inside one dashed line, and on a phone Keep and Discard are in sight at once.
- **Compare looks shows the looks first,** then the numbers and their sources.
- **Facts and sources is no longer half hidden behind Undo and Redo.** It stands in the corner's stack, above Listen to a call.
- **You can keep a change to an infographic in Ask Slatebox.** Keep was refused. Now it saves the change, and before you
  decide, the preview shows the old words, the new ones and any number you'd be accepting with no source. It no longer says the
  change is outlined on the canvas when it isn't.
- The lines between an infographic's steps show as soon as you keep it, and still do after Undo, Redo and a reload. Notes that
  Undo or Redo brought back were saved on top of everything else, so they could cover other notes after a reload.
- **Your agent can undo and redo a whole infographic,** with its icons and cards as they were.
- **Exporting a slate with several infographics says what you get:** all of them in one picture, named after the slate.
- **An infographic you keep is stacked as it was made, and stays so after a reload.** Its circles and the numbers on
  them could end up in another order.
- **Undo takes back an infographic, or a change to one, right after you keep it.**
- **An infographic made again after an Undo is still there after a reload.** It could vanish, and the empty page was then saved.
- **A drawing the agent sends in an unusual form is drawn.** Before, you saw only its title. When the agent runs out of room, the notes
  that arrived are drawn and the chat says that something may be missing.
- **Timelines, presentations and pitch decks keep the layout the agent planned.** Before, their notes were moved into one long row, and a
  label meant for the agent could show as an odd picture. When the words don't fit a note, they get smaller, or the note grows and what
  the agent drew below it makes room.
- **What you do while the agent draws stays.** A note you moved, a size you gave it and the view you chose are kept, and when the agent
  changes only a note's color or place, the note keeps its words.
- **More words in the same conversation reach the agent after it has drawn.** With some models they never did.
- **If you are in several teams, what you ask on a slate of one of them is paid for by that team.** It was the team you had open last, also
  when you switched in another tab. Your own allowance, credits and balance still come first, and your seat in a Business team goes with you
  to every slate. If the slate's team can't pay, the message names it. The same goes for its key and model, for calls, voice, pictures,
  recipes and Slatebox Live. On a slate of a team you are not in, the team you have open pays, as before.
- **A recipe keeps running when you look at another of your teams.** If you were in several teams, a recipe in one team's project could
  stop because you had another one open.
- **Video in a call that your team's balance pays for.** Turning on the camera in such a call said that video is not available.
- **Testing a model that only makes pictures says whether it works.** **Test** under Your own model and in Admin asked every model to talk, so
  a healthy picture model read as broken. Now its image service is asked, no picture is made, and the test costs nothing. A wrong key is
  told where the service can tell, and where it can't, the test says that your key could not be checked.

### Added

- **agent:** nothing made, nothing charged ([791ae4bb](https://github.com/Slatebox/slatebox/commit/791ae4bbef8b742291ad26ae31f98ba35c0e77b3))
- **agent:** a picture that isn't made costs nothing ([3debc529](https://github.com/Slatebox/slatebox/commit/3debc5298109c43cd863856dcf4a87362dd3a003))

### Fixed

- **teams:** a slate's own team pays for what is asked on it, and its settings hold there ([4b7a8292](https://github.com/Slatebox/slatebox/commit/4b7a8292684884da2abe62b1480a405fafca50b9))
- **pictures:** why there is no picture is said in plain words, not in the image service's own ([6bd85cd0](https://github.com/Slatebox/slatebox/commit/6bd85cd01fd00009486c6c62e1da6e44e9d9e945))
- **pictures:** with a model of one's own, a refusal that isn't about the words says to check the model too ([aae26b7d](https://github.com/Slatebox/slatebox/commit/aae26b7d60b5acf8926f41b884f40a3a8ed02197))
- **presentations:** one that couldn't be saved says so in the conversation, and what it cost ([fc4906f9](https://github.com/Slatebox/slatebox/commit/fc4906f92300ff72781314675c5e41c89aa1f9a7))
- **presentations:** what an unsaved presentation cost is said only once it is back ([eeb921d9](https://github.com/Slatebox/slatebox/commit/eeb921d9c6ada8a6a607b57f312a0155f1c51076))
- **ai-settings:** a model that only makes pictures is tested as one, at no cost ([d6cdf896](https://github.com/Slatebox/slatebox/commit/d6cdf896dd4e3ccc3101e07a02b06cb3a45e58ca))
- **ai-settings:** a wrong key never reads as connected when a picture model is tested ([2e6bbee3](https://github.com/Slatebox/slatebox/commit/2e6bbee31861d382279ef263ad327ff934192b1a))
- **offline:** a note that lay under others goes back under them, and a teammate's note stays where it was laid ([130e7403](https://github.com/Slatebox/slatebox/commit/130e7403e6336d52730474d17772d3a3b04d498f))
- **presentations:** pictures of a presentation somebody changed or deleted meanwhile are not charged ([102f0c7c](https://github.com/Slatebox/slatebox/commit/102f0c7c58b52c8eeebcc727b107a37332cb6694))
- **agent:** no answer is said as no answer, in one sentence everywhere, never as words to say another way ([31e80185](https://github.com/Slatebox/slatebox/commit/31e801856ee81faa5ff2696d27fdd0a56d0ee3af))
- **presentations:** a search is not charged when none of its pictures is in the presentation ([04b7431c](https://github.com/Slatebox/slatebox/commit/04b7431cac9f185fbbc38cbf1d01c4ba36c15bb1))
- **undo:** one Undo takes back a whole drawing Slatebox AI made ([f849fc2c](https://github.com/Slatebox/slatebox/commit/f849fc2c7ca5cc27f4e3e35e9462be885dab210b))
- **undo:** an agent's change that is not on the page yet stays when Undo is pressed ([32edf5b6](https://github.com/Slatebox/slatebox/commit/32edf5b605a6ced6c777dd41dea6e3007df3fde6))
- **saves:** a person's own answer about a note is saved with it ([6019395f](https://github.com/Slatebox/slatebox/commit/6019395f61425b251dc162e64e337669ad4a709b))
- **canvas:** a drawing that came to nothing leaves no note, and the answer to a question draws ([46752df7](https://github.com/Slatebox/slatebox/commit/46752df74f20497ecf45566c86db73129f492fc1))
- **canvas:** a title fitted again when its font arrives still counts as untouched ([51df3611](https://github.com/Slatebox/slatebox/commit/51df36119bee5fe81cd0ed8aac20241e9a890de4))

## [2.92.0] - 2026-12-30

### Highlights

#### Added

- **Slatebox's own presentations have music and sounds.** Every one in the library and in the gallery plays its own piece, with quiet
  sounds as the picture rises, moves and lands. Nothing plays until you press Play or the speaker, and one press on the speaker mutes
  it. With an account of your own you may hear a piece made for the bank. Signed out, as a guest, in a school or a class, and on a server
  without the bank, you hear a score we wrote, which starts at once. "Use this" copies the sound too, and you can change it in **Music & sounds**.
- **Ten more scores of our own in Music & sounds:** Long dive, Long shadow, String lights, Switchback, Six parts, Cold aisle, Three doors,
  Seed tray, Long orbit and Morning wire. Everybody can use them, also schools and self-hosted servers.
- **For agents and apps:** `presentations.library.getSound` (`GET /api/v1/library/{itemId}/sound`) says what a library presentation plays.
- **Make a video of a presentation.** Export has a new row, Video: an MP4 for YouTube (wide), TikTok, Reels and Shorts (tall) or a
  feed (square), in 1080p, with the camera's moves on the music. In a tall or square video, steps that would be too small to read
  become a few stops, so words are never cut off. See a preview first; make it shorter, choose where the words stand, let it end
  where it begins, or turn the sound or the closing picture off. While you set a scene, Wide, Tall and Square over it show the step
  as the video will. It is made in your own browser, so nothing is uploaded, and you can go on working meanwhile. Or say "make a TikTok of this" in Ask
  Slatebox. See [docs/presentation-video.md](docs/presentation-video.md).
- **A presentation can play by one clock.** A published presentation can carry a timetable: when each step moves and lands, captions,
  scenes and music. It then plays like a film made of your real slate. Stop it at any moment, drag to look around, and **Carry on** flies
  back and goes on from the same second. Captions, sound, full screen and keys are there, and it keeps time on a slow computer.
  A button can open the slate at the part you stopped at. If your device asks for less motion, each picture fades into the next.
  It can replay how the slate was made: named pointers, typing, notes that arrive or are dragged into place, votes, Keep, lights that
  turn, each at its second. The pointers are a replay, never people in the room, and nothing they do is saved. On a phone held upright
  it can be seen its own way. The whole picture never flashes: it changes at most three times in any second, and with less motion only from step to step. At the end there can be a note you type in, and **Start a slate** takes your words along.
  Timetables are stored and played now; making one by chat comes later. Presentations without one play as before.
- **Edit the step you see, from the bar.** While you present, **Edit step** beside the 2D | 3D switch opens the words, time and
  place of the step on screen, in every style, and can delete it. Deleting asks first.
- **Make a step on exactly the notes you choose.** Under **Angle & light**, press **Add a step**, then the notes you mean, or drag a
  frame round them. Notes you had selected on the slate are chosen already. **Its notes** shows other notes on the step you are on, and
  its words, time and angle stay.
- **Take several steps off at once, and get them back.** Press **Choose steps**, check them, and delete them together, or press **Start with one
  step** and tell your own story from there. One **Undo** brings all of them back, with their words, their speaker notes and their scenes. A step
  you delete in its settings has an Undo now too.
- **2D or 3D, for each step of a presentation.** The bar you present from has a **2D | 3D** switch, like the one on the canvas.
  It shows how the step on screen plays and changes only that step. After your first step in 3D, one press on **Choose 3D steps
  for the whole presentation** lets Slatebox pick the others. In the strip of steps, and in the list on a phone, press a step's own mark
  to change it. A step that shows a board stays in 2D and says why. What you choose stays when you ask the agent for other
  words, and Slatebox tells you when a step is gone.
- **Direct the 3D of a presentation yourself.** Put a step in 3D and press **Angle & light** beside the switch: drag the
  slate to turn the camera, light the step, choose what is behind it, and say how the presentation gets there. No note
  moves. **Add after** shows a step once more, seen another way, and the two glide into each other. Words can be read from
  the front and from the back. Every change is saved at once, and the page says so when it is: where a presentation has no
  saved copy yet, **Save** makes one. Undo takes back one at a time, **Back to automatic** gives a
  step the scene it came with, and an agent can do the same through `exec`. In the box for changes and in Ask Slatebox,
  "this step in 3D", "step 3 in 2D", "camera from the left" and "warmer light" are done at once, without the agent. While
  you present, "3D", "2D" and "night" are enough.

#### Changed

- **The 3D presentations are told again.** They start flat, rise where depth says something a flat picture can't, stop at each compared
  thing alone with its number, and land flat on the point: the fall to the bottom of the Mariana Trench, a tower's shade on a park through
  the day, a crowd at Gate B, the short road over the pass, a speaker opened part by part, an outage followed down a building, a station
  where riders lose their way, and a roadmap as a garden.
- **Nine more go into 3D:** zero trust, Lapsus, retrieval practice, the NIST Cybersecurity Framework, your own Slatebox, the trial answers,
  both Earth flybys briefs and the third region of Aurora DSQL.
- **The flat ones are told again too.** Twenty presentations show one thing at a time, large, with each number drawn as pieces you can
  count. Every step stays long enough to read and nothing is cut at the edge, on a wide screen and on a phone. Each ends on a thought to
  leave with, its source small under it, and no longer on a page of sources.
- Copies you made of these presentations stay as they are.

#### Fixed

- **A presentation of a very large slate opens as you left it.** On a slate with more than 300 notes, a published presentation, one you changed
  yourself or a copy from the library was put aside for a plain walk over the slate. It opens as it is now.
- **The credit of found pictures goes along in the presentation files you download.** A PDF page, a PowerPoint slide and a slide you send to
  another app from the page say under the step whose pictures it shows, as the presentation does. So does the share card of a published presentation, for its cover.
  A slate that wears a presentation names whoever asks to be named on the slate itself, and no longer once the picture is gone.
- **A style no longer repeats your words.** On a slate with one question or a few notes, a presentation set the same heading again at each
  step. Now a style sets it large once, beside the note that says it.
- **A step's words stand at the foot of the stage,** above the controls, where a film has them, in 2D and in 3D. On a board they stay at the top.
- **Add after works on the closing look at the whole slate.** It said that step was a title.
- **A change under Angle & light goes to the step you see, also right after you deleted one.** It could go to the step before it, and the
  deleted one showed again. Opening an earlier version now shows that version's own steps on the stage.
- **Scene boundaries stand on their steps.** On a slate whose notes begin far from its corner, **Show Scene Boundaries** drew the frames and
  their numbers outside the picture. Steps on the same notes have their numbers side by side.
- **A presentation beside a quiz tells no answer by its timetable.** A caption or a hand that names an answer stays with whoever may edit
  the slate; everybody else sees the presentation play by its steps.
- On a phone or in a browser that can't show 3D, a step in 3D shows its drawing and not only its words.
- In a browser or on a server without 3D, the lines of notes a step hides no longer stay behind.
- **Nothing covers your words while you present.** A step's own words over the slate, the bar, the logo and the badge never lie half over a
  note any more, in 2D and in 3D, on a desk and on a phone. A note that was in the way comes into the picture, or steps aside on that step.
  In 3D an angle you chose is the one everybody sees, on phones too, with all of the step's notes in sight.
- **A slate that wears a style opens the presentation you styled.** It could open as a new plain version, with the style's titles and captions
  left standing around on every step. A plain presentation of a styled slate shows your own notes and the style's background now.
- **Arrows are there in 3D on imported and older slates**, and on a phone a closer look at one part of a note is no longer an empty screen.
- **Each step of a presentation keeps what is its own.** With a presentation open in two windows, words, times and speaker notes
  stay with their step while steps are moved, added or deleted in the other, also where two steps look the same.
- **A step's words show while you present without a style.** What you type under **Edit step** stands over the step, for you, for the
  people who follow along and, once you publish it again, for everyone with the published link. **Show narratives in scenes** in
  the settings turns them off. Until then, a presentation published before plays to its visitors exactly as it did.
- **A slate drawn to scale plays its true heights.** Once somebody has said how long something on it is, a table top is as thick
  in a presentation as it was drawn, and nothing is rounded into a dome.
- **Angle and light says how long a presentation is.** Each step has its seconds under its picture, and beside them stands the
  length of all of it. A picture you moved goes back to the middle with Center, and a scene added after it starts in the middle.
- **Every step's number can be pressed.** With Show Scene Boundaries on, the numbers of steps close together lay on top of each
  other; now each has a place of its own.
- **A copy of your slate brings its presentation along.** Make a copy took only a published one; now it takes yours as you left
  it, with the steps you changed, and it is private until you publish it there.
- **Pull the layers of a drawing apart with one press.** A step that shows plates with notes on them has the button under
  **Angle & light**, or say “pull the layers apart in step 3” in the wand.
- **"Make it darker", "tilt the camera down" and "put this in 3D" do what they say.** The first changes the light at once, the
  second goes the other way from "up", and the third is about the step on the screen, with a word on how to have all of them in 3D.
- **Visitors see a change when you publish it, not before.** A step you moved, a line you rewrote or a style you tried on a
  published presentation went out at once, half done. Now it waits: the bar says **Publish changes**, and until you press it
  the link plays what you published. When you present to everyone on the slate yourself, they see it as you have it now.
  A team that moves to another Slatebox brings both: what visitors see, and the change that waits.
  At your own public link you see what visitors see, and a line above it says when changes of yours still wait.
- **A change you make while Slatebox's plan waits no longer replaces the plan.** Change a step's words, its place or the style, or
  publish, before you press **Use it**: your presentation is kept as a version of its own, and the plan stays in its version, whole.
  Press **Use it** after that and the plan is your newest version, which opens next time; yours stays under Versions.
- **The words you typed for a step are in the presentation PDF too.** They stand at the top of the step's page, in the
  file you download and in the one an agent makes. Before, only PowerPoint had them.
- **The presenter's bar stays in one row on a small laptop.** A long name ends in dots, and what has no room stands behind **More**.
- **You can read who sees a published presentation.** In the presenter's options, "Anyone with the link" was dark on dark.
- **A presentation in a style says only what stands on your slate.** Before, the styles added lines nobody had written, such as
  "2 reasons. This slate. Go." Now they show your own words larger, and leave out what isn't there. What you or an agent wrote
  for the presentation stays. A few small labels, such as "Next:", still say how one note leads to another.
- **So does a presentation without a style.** It opens on your slate's name. "The whole slate", "Back to the whole picture" and
  "with 3 related notes" are gone, also from the ones you made before, as soon as you open them. Lines you typed stay.
- **A step has one number everywhere.** The step the presenter's bar calls 2 is step 2 in Ask Slatebox too, in its answers, in
  the speaker notes and in the line about a live presentation; the opening is 0. Before, "show step 2 in 3D" raised the step
  before it.
- **"Make this step flat" flattens the step on the screen, and "put this step in 3D" raises it again.** Before, asking for one
  step while you presented made the whole presentation flat. "Make the presentation flat" still does that. Where Slatebox
  can't tell which step you mean, it asks.
- **A no never puts a presentation in 3D.** "Stop presenting 3D" and "don't show it in 3D" turn 3D off. Where a sentence can mean
  either, as "step 3 in 3D? no" can, nothing changes and Slatebox asks. "In 3D, but don't change my words" is a clear yes, and short
  sentences like these are understood in German too.
- **"No music" and "no 3D" are done at once, and "no music or 3D" does both.** Slatebox turns them off itself, free, and leaves your
  steps as they are. The answer has an Undo that puts back what it names and nothing else.
- **A new message in a presentation is no longer wiped by an older one.** The Undo beside "The step is deleted" goes as soon as you change
  or take back anything else, so it never takes back something older.
- **Angle & light works on a phone on its side.** The slate is large enough to read there, and the panel stands beside it and scrolls.
- **In a style, a caption or a time you changed by hand is still there when you open the presentation again.** So is a step
  you took off or moved. Before, the presentation went back to the style's own.
- **"Revert to original" keeps what you and others changed since the style was put on.** It used to bring deleted notes back
  and undo moves, sizes and colors made since. Now only what the styles brought goes, including ribbons and pictures that
  used to stay behind.
- **A presentation the agent planned opens again the way you left it.** A caption, a time, 3D on the title or the ending, and a
  step you took off are as you left them, also after you publish. Before, the presentation was put together from the agent's
  plan each time you opened it.
- **In 3D, the words of a step can be read in every light.** At dusk and at night the light left dark words on a dark slate.
  Now they take an ink that reads there, with an edge around it, and the slate keeps its own colors.
- **Two people who write the captions of two steps at the same time both keep their words.** Before, the page that saved last
  put the older caption back on the other step.
- **On a phone, a step in 3D that plays in 2D keeps its drawing on the screen.** Before, most of the drawing was off to the side.
- **On a phone, every button of the bar you present from is large enough for a finger.**
- **A copy of a presentation from the library no longer says your slate has changed** before you change anything.
- **On a phone, a step in 3D about a card with an icon shows the whole card.** Before, only the icon was on the screen, very large,
  and the card's words were not.

#### Security

- Security fixes: update as soon as you can.

### Added

- **present:** direct each step of a presentation in 3D, and play it by one clock ([74ae316f](https://github.com/Slatebox/slatebox/commit/74ae316f4b7dc4e9a6117a54aaf46c69fc7922b6))
- **present:** the credit of found pictures goes along in a talk's files, its share card and its slate ([3da16f99](https://github.com/Slatebox/slatebox/commit/3da16f999fcc88e354c7d1a16eb92679a59830ea))
- **present:** a presentation as an MP4, made in the browser: plan on the music, painter, sound, file writer (no way to it yet) ([e647d663](https://github.com/Slatebox/slatebox/commit/e647d6631c54c9caed220f770b00749c6dbdca98))
- **present:** Export makes a video of a presentation, wide, tall or square, and so do words in the chat ([8903b475](https://github.com/Slatebox/slatebox/commit/8903b475552ca70c90c5a2293aa30bc658799396))
- **present:** the camera goes less far round a step in a tall video ([76905a1e](https://github.com/Slatebox/slatebox/commit/76905a1e132bb34c0a64e3b39c5f0c559f930c2d))
- **present:** the video dialog shows each step in the chosen shape, what apps cover, the music it gets, the file's name and size; words of a tall one stay clear of the apps' buttons ([8392e994](https://github.com/Slatebox/slatebox/commit/8392e9946dbea4ad4536b997839dac4227ec9e55))
- **present:** a video shows a 3D scene as it was set, and fills its frame in every shape ([c2da354f](https://github.com/Slatebox/slatebox/commit/c2da354f354055d4a1ff12b44050ece9bf0c739d))
- **present:** Wide, Tall and Square over a scene, drawn as the video draws them; words at the top of a tall video, Shorter, Ends where it begins ([8c132c84](https://github.com/Slatebox/slatebox/commit/8c132c8439adc97c3afa81f1a0c7b1b9c7708d6d))
- **present:** words over a busy picture get a soft ground of the slate's own color in tall and square videos ([96b9e4c6](https://github.com/Slatebox/slatebox/commit/96b9e4c6d1bc777bb5bc671de2b6dc5b9ce1e77a))
- **present:** the video dialog names the steps whose words are too small for a phone, each to press; so does the scene editor ([d1f89946](https://github.com/Slatebox/slatebox/commit/d1f8994622de6bf787e304e7ed56fa27e84ae9a2))
- **present:** a tall or square video leaves a board nobody can read there after 2.5 seconds, and goes straight to what is lit on it ([0f9e3f6e](https://github.com/Slatebox/slatebox/commit/0f9e3f6e69c6ecc4cca3ec855854d3ceba5ed8fe))

### Changed

- **present:** the first drag of a scene in Tall or Square answers at once, on slates full of notes too ([9af7dfb0](https://github.com/Slatebox/slatebox/commit/9af7dfb0648d5e9faeaf0d043ae6ae6f6564ffc7))
- **present:** a helper's name says what it is, and is nobody else's ([a3a3d023](https://github.com/Slatebox/slatebox/commit/a3a3d0236afd76df9555dadc4421b73a5177dc14))
- **present:** a slate too large for the agent is answered in a function of its own ([0b7e6330](https://github.com/Slatebox/slatebox/commit/0b7e633010d90000678e470125e7d6548c9a9b27))
- **first-load:** five files that every page carried whole now bring only what it asks ([3ac7b01c](https://github.com/Slatebox/slatebox/commit/3ac7b01cb45ba14953721203c2023da1cd3a3829))

### Fixed

- **new:** the eight small pictures of our best presentations show them as they are told now ([bbefa49d](https://github.com/Slatebox/slatebox/commit/bbefa49d84aa895f1f257d719693f15a35c20d3c))
- **library:** a share picture is fresh only while what opens is what it shows, 3D counted too ([b57766c0](https://github.com/Slatebox/slatebox/commit/b57766c02d60ef441029d80c94ee9a47ff7655b7))
- **library:** the 22 share pictures show how each presentation opens now ([a69a750f](https://github.com/Slatebox/slatebox/commit/a69a750fb87a436ab7794812bb08fe213e3e95c5))
- **present:** One notice with its own Undo, switches in words, a phone on its side ([366fd55b](https://github.com/Slatebox/slatebox/commit/366fd55b5749eb8c9c1d7756cb47ad82c3e224af))
- **present:** "Undo" takes back the newest thing, the sound's Undo too ([767d1cc9](https://github.com/Slatebox/slatebox/commit/767d1cc9269fc5a01f0f510d52d283ad43f54e4b))
- **present:** Sound is switched and answered also without its Undo's reader ([e338b991](https://github.com/Slatebox/slatebox/commit/e338b9913c2e43de1681f1a3a86b931f03ebc2c6))
- **present:** the scene hands ask the presenter to stand a step up, by a name of its own ([f25bf1c0](https://github.com/Slatebox/slatebox/commit/f25bf1c099b0a4dc0dec89c30695312ab276a186))
- **present:** a file waits for the fonts its words are in ([5978afcd](https://github.com/Slatebox/slatebox/commit/5978afcdf4beda554ce173150dc12d318000368f))
- **present:** the video dialog fits a phone ([fe9edb27](https://github.com/Slatebox/slatebox/commit/fe9edb273124ff1a0913d3ad8c9a9622cfea6314))
- **present:** no words of the slate lie half across the edge of a tall or square video in 3D ([ab8fdb00](https://github.com/Slatebox/slatebox/commit/ab8fdb005d3835fdba6c44da93d42ee5d935a091))
- **present:** the video files are in a test suite, its chat row has its action, the browser's encoders are read from the window ([de1a1b60](https://github.com/Slatebox/slatebox/commit/de1a1b608f9efb48de7bf7f88628ce9d4efa8564))
- **present:** the video dialog's time stays on one line on a phone ([6233e0a5](https://github.com/Slatebox/slatebox/commit/6233e0a5b274aa780aa52538e10ceef64dc4c196))
- **present:** a video's words fade in as one, small flat steps fill a phone's width, and the dialog names steps whose notes don't fit ([9073f794](https://github.com/Slatebox/slatebox/commit/9073f794c58d7313cde3a23dbd0db255524ea796))
- **present:** the editor's tall and square pictures lay a step's words where the video does; the dialog says it plainer ([8dbe86f1](https://github.com/Slatebox/slatebox/commit/8dbe86f13b6feda70761a176a06ebb1411c82709))
- **export:** a file in a mode waits for the engine's export modes; where they cannot be fetched, the dialog says so ([f21541e1](https://github.com/Slatebox/slatebox/commit/f21541e102deeee52bb63f64187ab663ad7440eb))
- **present:** a tall or square video lights what the wide picture does, whole cards, and begins with its title ([eab8fbb0](https://github.com/Slatebox/slatebox/commit/eab8fbb0ebf1e44748c49a7ed335529e873c0574))
- **present:** a scene set by hand keeps every note its step names, in every shape, and Center stands in their middle ([547383f2](https://github.com/Slatebox/slatebox/commit/547383f23d5919af151255ba5ea4aeecaa5efa98))
- **present:** every value the video's code writes into the page is checked or named with why ([f835a18b](https://github.com/Slatebox/slatebox/commit/f835a18b2b222fb4238c771db72281281d9dd9b6))
- **present:** a square video shows a step's own title whole, also where the step names it only as its words ([b8b7b152](https://github.com/Slatebox/slatebox/commit/b8b7b15232f0fa3b6a3150b367b56e519abf11a4))
- **present:** a video says whose pictures a step shows without covering what it says, and its dialog has the full credits for the post ([bb261428](https://github.com/Slatebox/slatebox/commit/bb26142841e27b01320a644054fab8369fad8aa7))
- **present:** a video says what several pictures share once, by the presentation's own rule ([451928aa](https://github.com/Slatebox/slatebox/commit/451928aa5d5079505609e4638c66efb6d33b01b4))
- **present:** a presentation of a very large slate opens as it is kept ([8dcd01d2](https://github.com/Slatebox/slatebox/commit/8dcd01d2b9671b247caca90f8d2405da4590e9b6))
- **present:** what a lit step of a tall or square video leaves to another one is on there, or it has a look of its own ([1aeea79c](https://github.com/Slatebox/slatebox/commit/1aeea79cf452c62d59f8ff69438c8c3fc45c1d2f))
- **present:** every heading is in a tall or square video once, also when its step falls away, and a layout that fails gives the plain one ([ff7a246d](https://github.com/Slatebox/slatebox/commit/ff7a246d2cb119a4097fbd045a78cc2f8b619b59))
- **present:** a time a person chose is for the whole step in a tall or square video, however many looks it has there ([1dec1865](https://github.com/Slatebox/slatebox/commit/1dec1865182eb917316e75a2ebe13dd0cb9d0173))
- **export:** the video row says its closing picture can be turned off, and both lists stay the same height ([367ce003](https://github.com/Slatebox/slatebox/commit/367ce0035f83e10cfbedf8ffafc81e78b56c706c))
- **export:** the SVG for design tools says in plain words when what it needs cannot be fetched ([513bd1bf](https://github.com/Slatebox/slatebox/commit/513bd1bffdf69b0c2257e9dff7860a198920b6cc))

## [2.91.0] - 2026-12-30

### Highlights

#### Fixed

- **Reload can be pressed when a teammate updated the slate.** The line that says so stands above the other cards in the corner. A card,
  or on a phone the message box, could lie over its button.
- Coming back online keeps what others added meanwhile.
- A save never puts a teammate's older change back over a newer one.
- An undo made on a slow connection is saved, also while the change before it is still being sent.
- A note or a line somebody deleted stays deleted when another page still shows it. Whatever was written in such a note is offered back.
- A note you move or change is saved, also when an agent changes the same note a moment later.
- A note deleted a moment after a teammate added it stays deleted.
- A teammate's last change is saved by the pages that saw it when their own page closed too early. Where that is not certain, you are asked once.
- A notice that offers you words that could not be saved stays until you have used or closed it; other notices wait.
- An earlier version you restore now stays, also when other people have the slate open.
- An agent, and Ask Slatebox, can put back notes that were removed at once, from Versions. Before, only a person in the app could.
- Undo leaves a note on the slate when a teammate has just changed it, and tells you so.
- Words you write while your connection is away stay when a teammate undoes in the same note. If they reword or delete it before they could read yours, you are offered your words back.
- When two people write in the same note at the same moment, the one whose words were replaced is asked whether to use them after all. If your words went over a teammate's that you had not seen, you can put theirs back. If you had closed the slate or were offline, you are asked when you are back.
- Words of yours that a teammate's change replaced before they had seen them are in Versions for three days, for you alone: copy them, or put them back in the note. This is for members of the slate's team, and not on class slates.
- **A slow connection no longer puts older words over newer ones.** When a change to a note's words reached the server after a teammate had
  read them and written on, the older words were stored while everyone saw the newer ones. Now the newer ones stay. And where two of you
  wrote in the same note without seeing each other's words, one of you is often offered the words that did not stay, one press away.
- **A note somebody deletes while you write in it no longer takes your words along.** The field stays open and a line says who deleted the
  note. Keep mine brings it back for everybody with your words, and one Undo takes it away again. Let it go copies your words. It works the
  same when a teammate's Undo or an agent deletes the note, and for a card on a board. If you can no longer edit the slate, or it was
  deleted, you can copy what you were writing.
- **Words you were typing survive a closed tab, a crash or an empty battery.** The next time you open the slate they are back in the note,
  with Undo. If somebody changed the note meanwhile, you see both and choose. The words are kept in your browser for you alone. They go
  once they are saved, when you sign out, and after seven days.

#### Security

- Security fixes: update as soon as you can.

### Changed

- **saves:** a helper has a name of its own, so the check of styles does not take it for another ([cc1f73b2](https://github.com/Slatebox/slatebox/commit/cc1f73b2dac3ebe2adfe8dc9569a5ab706e0a027))
- **notes:** read a note's place with notePos ([2ad76258](https://github.com/Slatebox/slatebox/commit/2ad762584c067e1d54412f664c9e1ca2bb6e8a3a))

### Fixed

- **saves:** words that a page only passed on others over are kept for whoever wrote them ([765fe69b](https://github.com/Slatebox/slatebox/commit/765fe69bf6894135b376eca8f86b351947c1ee5b))
- **saves:** of the words a page passed others over, as many are kept in one save as can be answered ([5a5d281f](https://github.com/Slatebox/slatebox/commit/5a5d281fb94553c02916a4496fa32fb3d677b376))
- **saves:** newer words the live room never had are shown by whoever opens the slate, and nobody's own page passes others over theirs unsaid ([c50c6577](https://github.com/Slatebox/slatebox/commit/c50c657794f0eeed46746c4378e9887a15233040))
- **versions:** a signed-off version put back keeps the questions people sent from their phones since ([81a3dfae](https://github.com/Slatebox/slatebox/commit/81a3dfae90e1d508fe8b4578bb25b9ae69380d6d))
- **notices:** a paste that is over takes its notice along, also from behind another one ([aa307f6e](https://github.com/Slatebox/slatebox/commit/aa307f6e6b9a2d6d8a4373080601ef7942304c46))
- **saves:** the notice about replaced words stands clear of its note ([8e23caa7](https://github.com/Slatebox/slatebox/commit/8e23caa7e5621209343e01e4421c7a6c7676ec36))

## [2.90.0] - 2026-12-29

### Highlights

#### Added

- **A live session tells the phone app what happens in it.** In the coming phone app the phone buzzes when a question opens or the results
  come in, and a session that ended leaves the app's list.
- **Slates your agent makes are easy to read.** Claude Code, Codex and other agents now hear how to lay out a slate before they draw it,
  and see a picture of it when they have: wide instead of tall, larger words, one color for each kind of note. A slate whose
  words would be too small to read opens at its beginning, on a phone too, and **See the whole slate** in the corner shows
  all of it. The slates you make yourself open as before.
- **Boards come whole to an app that only shows a slate.** Reading a slate over the API takes a new option, `drawn`: it answers with the slate
  as its canvas shows it, every board's columns and cards, a plan's days and a timeline's line included. The coming phone app draws a slate
  from it. What `include=full` gives is unchanged.
- **Any slate downloads as a PowerPoint you can edit.** Export > PowerPoint puts the whole slate on one slide, with every
  note a shape and every word text. No presentation is needed; when the slate has one, pick Editable notes. Lines are not
  attached to their notes, and fonts you don't have are swapped. If a slate has more text than one file can fit, Export
  says which notes kept their text size.
- **An SVG for design tools.** Export > SVG now asks which kind: For the web, or For design tools, which keeps text as text,
  photos, arrowheads and gradients, and names each layer after its note. Copy for design tools puts it on the clipboard.
- **Google Slides you can edit.** Sending a slate to Google Slides offers Editable, one slide of shapes and text, or Exact
  pictures, a picture for each step of the presentation.
- **PNGs with a clear background, or of only the notes you selected.** Both are under Options in Export.
- **PDFs on poster paper.** A3, A2, A1, 18 x 24 in and 24 x 36 in join Letter and A4.
- **Ask for these files in words.** In Ask Slatebox, "a PowerPoint I can edit", "an SVG for design tools" or "a PDF on A2" opens
  the Download card on that file. Ask for the selected notes as a PDF, PNG or SVG the same way.

#### Changed

- **The trash says which presentations go with a slate:** those made from it, also by other people. Before a teacher deletes a student or
  ends a class, the window says how many go with the slates and names the teacher's own.
- An agent can undo its own edit for three days after making it.

#### Fixed

- The words on the colored notes of the Voyage, Editorial, Journey and Stage presentation styles are easy to read.
- A presentation step on another slate that can't be opened says so on the stage. Before, nothing happened.
- A photo refused because the server has too little free memory says that, and not to try again shortly.
- A class made by hand tells every teacher who added it.
- **A badge's words stay clear of its ring.** A course name on three lines in Arabic or Thai pushed the drawing over it onto the badge's gold
  ring, and a long school name under it ran across the ring in any language. Now the name takes the size at which the drawing, the name and
  the issuer all fit inside. Badges that already fit look exactly as they did. The badge at its own link shows the new drawing by itself.
- **A photo your agent suggested goes when its slate does.** Delete a slate for good and the photo is removed after three days, like the
  slate's other pictures. Before, it could take up to eight.
- **A small download no longer waits behind somebody's long one.** While a very large slate or a long presentation is being
  made into a file, a PNG or PDF of an ordinary slate is made beside it.
- **Team settings and the team page say the same number of people.** Whoever is invited and hasn't joined yet no longer counts in Team settings.
- **A diagram you bring in is easier to follow.** Fewer lines run through notes, fewer labels lie over each other, and two lines that run in
  opposite directions between the same notes are drawn as two.
- In a class's session the panel says that typed questions are off.
- **Photos are in the files you ask for in Ask Slatebox.** With the slate open, a PDF, PNG, SVG or set of slides from the Download
  card is now the same file Export makes. A design still comes as its own pages. If a file does leave something out, the card says what.
- **Photos in editable PowerPoint files keep their shape.** A photo cropped by its note was stretched to fit it.
- **Every kind of photo reaches an editable PowerPoint file.** WebP, GIF and SVG photos, and photos a self-hosted server stores,
  were left out with their notes. Large photos are made smaller, so a slate full of them fits one file. If a photo can't be
  read, is damaged or has too many pixels, its note stays and Export says which one and why.
- **Editable PowerPoint files read more like the slate.** On a slate too big for one slide, words, borders and shadows stayed full
  size. Lines with their own size or color, words set in from the edge, and long words that shrink to fit now come through.
  Arrowheads sit at the end of elbow lines.
- **A very large infographic comes out as a PNG too.** Asked for at 4x, it is now drawn at the largest size that fits, and the answer says so.
- **Guests see how to get a file.** When a download in Ask Slatebox needs an account, the card shows Save your work, then makes the file.
- **Text pasted from PowerPoint no longer breaks a download.** A hidden line-break character could stop an SVG or leave a PNG empty.
- **The Export dialog lines up.** Its buttons end on one line and its two lists are the same height. A long file name stays inside
  Ask Slatebox's Download card.

#### Security

- Security fixes: update as soon as you can.

### Added

- **sign-offs:** the record says whether notes were hidden from the person who signed ([ac67008e](https://github.com/Slatebox/slatebox/commit/ac67008eabac6a8a62293cbfee232de7d53fe9e6))
- **agents:** an agent's edit can be undone for three days, and its receipt goes with the slate ([7ed424a6](https://github.com/Slatebox/slatebox/commit/7ed424a6abb3f81201ad66f66fe1abf206f153fd))
- **slates:** a slate can be read as its canvas shows it, boards and all ([66c5fabf](https://github.com/Slatebox/slatebox/commit/66c5fabf11cd523c6b2208df1bf189a7d870ec6c))
- **rooms:** the room's page tells the phone app what happens in it ([ebdea2bf](https://github.com/Slatebox/slatebox/commit/ebdea2bf7374e9506ddd6fa07584794ce7bb2c1f))
- **agents:** an agent hears how to draw a slate, sees the one it drew, and a slate opens readable ([2a52f405](https://github.com/Slatebox/slatebox/commit/2a52f4053cd884077e83cc4ae521267d17d7cac8))
- **export:** files people can keep editing ([f147d882](https://github.com/Slatebox/slatebox/commit/f147d88274245d750ca156814e6abf2c2c90ddda))

### Fixed

- **rooms:** a room's mode is read from its slate ([55f9377e](https://github.com/Slatebox/slatebox/commit/55f9377eb8c4792dc398b38e0936a679dcae8a0b))
- **rooms:** the sweep finishes what an ended room left undone ([590a4c83](https://github.com/Slatebox/slatebox/commit/590a4c832fe84b3122841e76f60c5f86810d34b0))
- **uploads:** a photo an agent suggested is removed three days after its slate is deleted for good ([5a65eb83](https://github.com/Slatebox/slatebox/commit/5a65eb837c52c33d887080e6a371c961b85c83e4))
- **presentations:** one place for how a presentation goes ([e65ff696](https://github.com/Slatebox/slatebox/commit/e65ff6966449a8d7c8c364f74872be0572f20d15))
- **presentations:** a presentation goes with the slate it was made from ([a361d826](https://github.com/Slatebox/slatebox/commit/a361d8262bfd8423270357c3d6044e37a6295df2))
- **roster:** a held class slate's presentation comes down with its picture ([4187abf2](https://github.com/Slatebox/slatebox/commit/4187abf2851ac37e29c19222f8280bf898078caf))
- **teams:** switched off in one team, a person signs in for their other teams again ([d75b5d9c](https://github.com/Slatebox/slatebox/commit/d75b5d9ce38bf46fa2c58e4e00099753cfdc636e))
- **photos:** say when the server has too little free memory for a photo ([d4ae7570](https://github.com/Slatebox/slatebox/commit/d4ae7570d1849fcedc50c242973aa1c7bd33b176))
- **classes:** a hand-made class says who added it to every teacher who reads it ([6dff218e](https://github.com/Slatebox/slatebox/commit/6dff218e9a3826a3d72a78addba2b32b6d27795a))
- **present:** a step on a slate that can't be opened here says so on the stage ([e3c05743](https://github.com/Slatebox/slatebox/commit/e3c05743213de689ac16eb5a8d4527de3852235c))
- **present:** the words on the notes of Voyage, Editorial, Journey and Stage can be read ([1ce5c8ca](https://github.com/Slatebox/slatebox/commit/1ce5c8ca0853663eaaaba4278389acf28f1eba4f))
- **teams:** the same when the other team comes only later ([a653b5c3](https://github.com/Slatebox/slatebox/commit/a653b5c34cc063c1b4278ce11931d287ccb156c6))
- **sign-in:** Security fixes: update as soon as you can. ([0a3b642c](https://github.com/Slatebox/slatebox/commit/0a3b642cdfbfdf9e3055edb2addbda80bbb5255f))
- **teams:** asked once more after a membership is off; a class nobody's name can be said for has no label ([e637091a](https://github.com/Slatebox/slatebox/commit/e637091aee5692fbe9d548ea2c1ad2df9af23d2d))
- **agents:** a slate made on request and deleted for good is not made again by the same request ([e0f870d9](https://github.com/Slatebox/slatebox/commit/e0f870d996d874ea57e032f3a3ffaa4bef09e9ba))
- **export:** a small export no longer waits behind somebody else's long one ([8ecbd8b7](https://github.com/Slatebox/slatebox/commit/8ecbd8b7844db6612573c7f2d036b655df7f7b4f))
- **certificates:** a badge's drawing, name and issuer stand clear inside its ring, in every alphabet and with a long school name ([d1484a87](https://github.com/Slatebox/slatebox/commit/d1484a87b5b2a5716251b8620bb1d831774be2b2))
- **team:** Team settings counts people as the team page does ([e7c967aa](https://github.com/Slatebox/slatebox/commit/e7c967aa2f58808921ae5abf24d624ca734e4085))
- **api:** one rule loads a slate for every caller, and the diagram hook looks again ([c8cf66c6](https://github.com/Slatebox/slatebox/commit/c8cf66c6d652bba9be8c2ce30a4af0467ab379be))
- **agents:** describe's index says how to draw in short, and only the whole of it counts as heard ([f8190582](https://github.com/Slatebox/slatebox/commit/f81905825faaf63f9df0f17ca3eeeedbe06c752b))
- **agents:** the short advice says letters of 24 and at most 15 notes, so neither is read for the other ([90e54cf6](https://github.com/Slatebox/slatebox/commit/90e54cf6b810f662a4426f94440acac7a3181611))
- **diagrams:** an imported diagram keeps its lines off its notes, its labels apart and its opposite lines two ([21108536](https://github.com/Slatebox/slatebox/commit/2110853641006c4692a7a4328959005eaea984c8))
- **rooms:** the sweep looks once more after a room ends or changes ([3de9dd26](https://github.com/Slatebox/slatebox/commit/3de9dd263bdd8e214238d89be79001092cf8e23c))
- **rooms:** the room panel says when typed questions are off ([5d984a5d](https://github.com/Slatebox/slatebox/commit/5d984a5dbca77f747677e3694fee83f3b33ff95e))
- **uploads:** a photo no suggestion names any more waits no longer than its slate's other pictures ([f5540e21](https://github.com/Slatebox/slatebox/commit/f5540e21acca62627631beb32e4852df044b4852))
- **export:** words a drawing took the place of name nothing in an editable file ([5d8978b6](https://github.com/Slatebox/slatebox/commit/5d8978b66ee10899c9affe1a3935306e1dd067d2))

## [2.89.0] - 2026-12-29

### Highlights

#### Added

- Copy notes from one slate and paste them into another.
- **Your team's logo, by asking.** Say "put our logo on it" on a design, and the logo from your team's brand kit goes where each page has
  room: the square one, or the wide one if that is all you have. The reply names the file it took, and "choose a logo file" takes another one.
  It is placed where its colors are easy to see, or on a small plate where a page has no such place, and so is a file you pick yourself. On a
  slate that belongs to another team your team's logo doesn't come by itself: you choose the file.
- **Everyone you invited shows on the team page until they answer,** also someone who already has a Slatebox account. "Resend invite" sends the
  invitation again, and "Take back invitation" ends it. The team sees only the name and address you typed. Your agent can do the same once
  you allow it, and asks you before it sends or takes back anything. The number of people at the top of the
  page no longer counts who is only invited, and everybody who joined shows as active.

#### Changed

- **Questions people send from their phones are no longer part of a signed-off version.** The results stay, as counts, and so does everything
  else a person can read on the slate, a question somebody wrote in too. "Mark as reviewed" says how many are left out before you sign, and so
  does the record. When one of them changes later, the slate counts as changed since the sign-off. Versions signed off before stay as they are.
- **A course assigned to your address is yours the moment you confirm it.** Its due date shows at once. Before, it did after the next page load.
- **The link in a team invitation opens that invitation.** Join and Decline stand on one page, after signing in if need be. Signed in with
  another account, or too late, you read why you can't join with it.
- The report of a team move has a heading for people who were turned off in the old team. They come with their work and without a
  role, and you choose whom to invite.
- When you move a team into one you have, everybody who comes is a member of it. You read who had which role in the old team, and
  give roles on the team page.

#### Fixed

- **A design from the library takes what you ask for the first time.** On one you had just copied, "add a line that says Doors open at 9",
  "make it A5" and about one request in four ended in a technical message and changed nothing. They work now, and a new line takes the font of
  the words beside it. When something can't be loaded you read that in plain words with **Try again**, and nothing changes.
- **When Slatebox can't make an API token, you see why.** The reason stood at the top of the page, far above the button.
- **Restoring a signed-off version leaves the questions people sent as they are now.** It brings none back that it left out, and takes none away.
- **The code is in sight the moment you let people join.** After **Present ▾ › Let people join** the card with the QR code is drawn beside your
  notes, which was often off the screen. Now your screen shows the code large at once, at any zoom, with Ask Slatebox open, and over a
  presentation with **Show join card here**. It stands where it covers least of your notes and goes when you close it, press anywhere else or
  go on to the next step. Nobody else's view moves.
- **A recipe on a repository with a dot in its name keeps its own slates** instead of drawing new ones each time. The same goes for a
  cluster made with Terraform. These slates open by link too, where the recipe's setting says so.
- **An old change opens no other card.** On a board's Versions › Changes, a change of a card that was deleted could open a newer card.
  Now it says that the card was deleted, and opens nothing.
- **Show more keeps the keyboard in the list of changes.** On a board's Versions › Changes, the keyboard stays where it was while more
  changes load, and Escape closes the window right after.
- **One address that can't be invited no longer stops the whole list.** The other invitations go out, and the team page names each address
  that got none, with the reason.
- **You see why a key wasn't removed or an icon pack wasn't made.** Before, nothing happened and no words said so.
- **On a certificate's share picture, names in Cyrillic, Greek and Vietnamese keep the space between first and last name.**

### Added

- **sign-off:** questions people sent from their phones stay out of a signed-off version, and it says so before anyone signs ([c17a8530](https://github.com/Slatebox/slatebox/commit/c17a8530b34de125029fde67e63bee2b0b373131))
- **canvas:** copy notes from one slate and paste them into another ([614eba36](https://github.com/Slatebox/slatebox/commit/614eba363b887885d8f3f606c58164adce7c20ce))
- **design:** "put our logo on it" takes the one in the team's brand kit ([7a982882](https://github.com/Slatebox/slatebox/commit/7a98288277a792d69f6485f3137e695de5c0ceae))
- **team:** everyone you invited shows on the team page until they answer, for people and their agents ([fcb2a037](https://github.com/Slatebox/slatebox/commit/fcb2a0371aebba565b994784ce6d60da8174fc97))
- **team:** the link in an invitation opens that invitation, and one refused address no longer stops a list ([8fd6a80a](https://github.com/Slatebox/slatebox/commit/8fd6a80a7bfb18333d3d50d725e50a79cf04f433))
- **team:** the invitation's page opens by the link in its mail ([5af38d66](https://github.com/Slatebox/slatebox/commit/5af38d663ea2075a6a674274f1fdde9e4f7d63e9))
- **team-move:** the report has a heading for people who were turned off in the old team ([7216e908](https://github.com/Slatebox/slatebox/commit/7216e908c13b319b752fc57b6d3108a4c2677b3c))

### Changed

- **mcp:** room in describe's index: names without titles where the name says enough ([b35fae12](https://github.com/Slatebox/slatebox/commit/b35fae127d03edcf0d8d4575a875cbd4c6d440f0))
- **mcp:** describe's index keeps the titles that say more than the name ([995c6347](https://github.com/Slatebox/slatebox/commit/995c6347d235a54a96003cb68c0dbf23b06d8c47))
- **suggestions:** a waiting change speaks of its note as the slate shows it ([f288b53f](https://github.com/Slatebox/slatebox/commit/f288b53f934e485c0170b93d622fffa32e3ba2fd))
- **team:** the index of the invitations' links is made once per build, with the others ([4f95cc05](https://github.com/Slatebox/slatebox/commit/4f95cc05e62833560075fb7aacf5653e522f8ae6))

### Fixed

- **certificates:** a certificate revoked, or a name hidden, while its file waits does not go out ([7332ee26](https://github.com/Slatebox/slatebox/commit/7332ee261f9429e72df03ca8c3e98dd8f484e51c))
- **canvas:** a copy of notes leaves out what a board still hides, and carries a class's mark along ([3591c749](https://github.com/Slatebox/slatebox/commit/3591c749dce4b48ae89676b1d2d2924c01fabe29))
- **canvas:** notes pasted by hand carry a class's mark too, as those copied by words do ([0b59a62b](https://github.com/Slatebox/slatebox/commit/0b59a62be6bcbb5edff3029091c60497ec4fbf3c))
- **canvas:** a paste that waits says so and can be called off ([d8765150](https://github.com/Slatebox/slatebox/commit/d87651509b81be89bcb1d74fd7d627e07849bb6e))
- **rooms:** the join code is in sight right after "Let people join" ([ee788106](https://github.com/Slatebox/slatebox/commit/ee788106cdff30d00bfc9735644484773b2aae9d))
- **rooms:** the join code's window: white all round, a locked room, the keyboard ([2ee253d2](https://github.com/Slatebox/slatebox/commit/2ee253d243c4cc8f4f47c32ea5fd595f4a47e517))
- **profile:** the reason a token can't be made comes into view ([6aa3bf2d](https://github.com/Slatebox/slatebox/commit/6aa3bf2d4ff719b3a9d6e649c38b36e30787e9f4))
- **rooms:** the join code leaves the keyboard with whoever is typing, and keeps it after unlocking ([ae686e30](https://github.com/Slatebox/slatebox/commit/ae686e30a134b92773c613e17d1d0159ceb15114))
- **design:** a team's logo is seen on every page, balanced and never on a figure ([fe015afe](https://github.com/Slatebox/slatebox/commit/fe015afe6db4b7344b58bf59b197dfcdaebea937))
- **design:** a logo file picked by hand is seen on every page too ([ea9bcd7c](https://github.com/Slatebox/slatebox/commit/ea9bcd7c5c464bc76a94ef9eceb3f5dd5fd44a71))
- **recipes:** a recipe on a repository with a dot in its name keeps its own slates ([a68ab156](https://github.com/Slatebox/slatebox/commit/a68ab1567a1c5a3e39f95f7b286fa6f001a1ff0b))
- **boards:** Show more keeps the keyboard in the list of changes ([a7d5eec7](https://github.com/Slatebox/slatebox/commit/a7d5eec775714d111ff7e0046d770a2798e76d36))
- **boards:** an old change opens no other card ([83299dc4](https://github.com/Slatebox/slatebox/commit/83299dc4b22bf11301888cf8a96f55166b684d7c))
- **boards:** an old change is told as today's card only by the words the card has now ([d74b05c0](https://github.com/Slatebox/slatebox/commit/d74b05c0a0b031f244141feb8afc42606785a69b))
- **tips:** the team's invitations have a demo in the feature library, as every agent action has ([02b084f7](https://github.com/Slatebox/slatebox/commit/02b084f75a9bc081cf6c2d8ba41bb024fd3622f4))
- **team:** an invited person's name is read by the one rule for names ([944f4285](https://github.com/Slatebox/slatebox/commit/944f42856d5360242f240a46c673b765e0cebb17))
- **team:** The words for the invitations' permission fit where they are read ([190c4a71](https://github.com/Slatebox/slatebox/commit/190c4a7108d2aab36bfb9b90ca0072fad151f11a))
- **team:** The two dialogs of the team page have keys of their own ([09534909](https://github.com/Slatebox/slatebox/commit/09534909944ed3f80e91f1bd4687d90d30a7e1f4))
- **teams:** people only invited are not counted as in the team ([1bae7fd5](https://github.com/Slatebox/slatebox/commit/1bae7fd55c95b1f5b3d642f07a836094bf78c20b))
- **boards:** a card without words is no proof of being the same card ([54d14a9c](https://github.com/Slatebox/slatebox/commit/54d14a9ca40546e0fe86f67443d7569cd2c42169))
- **learn:** a course assigned to an address is the person's when they confirm it ([fb48c745](https://github.com/Slatebox/slatebox/commit/fb48c7454c8ae7bb742295004f0f9c26a6cf4fdf))
- **design:** "our logo" is the one of the team the page shows ([5ea767f9](https://github.com/Slatebox/slatebox/commit/5ea767f9aaa7d523ac8d9b8abc085ccbf1617dba))
- **pages:** say why a key was not removed and why an icon pack was not made ([13901a66](https://github.com/Slatebox/slatebox/commit/13901a6682aacb03fe3f31e15c1e95d87bc0936e))
- **exec:** describe finds the recipe's own sync first again ([11eb7882](https://github.com/Slatebox/slatebox/commit/11eb78828cdfcb0aadcdaddf0021263df0cd88f2))
- **team-move:** roles stay behind when a team moves into another ([e894d8ef](https://github.com/Slatebox/slatebox/commit/e894d8ef8d9464c990fb41c101c151f283ae6497))
- **team-move:** a place in a team that was there has no role of the old one ([4663e7f5](https://github.com/Slatebox/slatebox/commit/4663e7f57fb8d3df8821004e41f7cf55b25ac739))
- **team-move:** the report names a role as the team page does ([22ceda04](https://github.com/Slatebox/slatebox/commit/22ceda043dee41c86e5e5e9a78c40899d9f345e1))
- **team:** somebody who joined is active on the team page, whether or not their address is confirmed ([37917609](https://github.com/Slatebox/slatebox/commit/379176091ac34b35fd29cc9cb84f02688aa1799b))
- **certificates:** a name in Cyrillic, Greek or Vietnamese keeps its space on a share picture ([efd90061](https://github.com/Slatebox/slatebox/commit/efd90061119b3fb473a89e18d4297f747650dea8))
- **design:** what is said first to a design waits for the engine's design part ([ab7ed7c1](https://github.com/Slatebox/slatebox/commit/ab7ed7c1a191944a5f3de360bcce63be5daab173))
- **design:** a slate of another team gets no logo of yours by itself ([2146ea9f](https://github.com/Slatebox/slatebox/commit/2146ea9fac7e6b51e7e789a600caa34f83291cb3))

## [2.88.1] - 2026-12-29

### Highlights

#### Changed

- **On a phone, "Made with Slatebox" no longer lies over the card on a course's last page.**
- **On a phone, a project's Share window fits the screen.** Everybody's role, **Invite** and the button that takes a person off are in sight,
  however long an address is.

#### Fixed

- **On a phone, every tool of a large note can be read.** Undo, Redo and who is here stand above the note's tools now. Before, they lay
  over **Text** and **Color** when a note filled the screen.

#### Security

- Security fixes: update as soon as you can.

### Changed

- **server:** whether this server sends mail is asked in a small file of its own ([16178155](https://github.com/Slatebox/slatebox/commit/16178155efc8deaff0831b9c3a364ec705f65917))
- **recipes:** the infrastructure overview is drawn from its repository, the runtime map from the clouds ([eec48001](https://github.com/Slatebox/slatebox/commit/eec480010be06119bb7a3de44466f83945b9d9cd))
- **suggestions:** an item carries its note while it waits, and its outcome after that ([9d3dc313](https://github.com/Slatebox/slatebox/commit/9d3dc313228b19d97138f742fd8035ccfbb66fe3))

### Fixed

- **lists:** every list people download is written in one place ([e5844821](https://github.com/Slatebox/slatebox/commit/e584482185af90c296267d6445247908b19fda84))
- **recipes:** sheets and lists read a value the same way ([2216bfb6](https://github.com/Slatebox/slatebox/commit/2216bfb6e8c3f347508cc5e1ee3cd1d84677be00))
- **teams:** every page works for the team it belongs to ([d9366e47](https://github.com/Slatebox/slatebox/commit/d9366e47baa4ededd2e1d2592bdf3d25cc3c4588))
- **comments:** Security fixes: update as soon as you can. ([0cc0a950](https://github.com/Slatebox/slatebox/commit/0cc0a950c084a6cc2ce0d61d14ae8e15ba247e04))
- **learn:** a team's learning goes by the team a request is for ([ad1f3a18](https://github.com/Slatebox/slatebox/commit/ad1f3a189dba86ff371125e9d6690ae548b9284d))
- **canvas:** on a phone Undo and who's here stand over a note's tools, not on Text and Color ([895907d9](https://github.com/Slatebox/slatebox/commit/895907d90449039e9723a035a467fc72debacfa5))
- **courses:** on a phone "Made with Slatebox" no longer lies over the card of a course's last page ([d5d33383](https://github.com/Slatebox/slatebox/commit/d5d33383a7aee72c827a3a7d730a258e95d768f8))
- **team:** Security fixes: update as soon as you can. ([75ecbac1](https://github.com/Slatebox/slatebox/commit/75ecbac14f0aa387785df0b62d7c247911f14eda))
- **projects:** a share by address goes by the project's own team ([42795ca3](https://github.com/Slatebox/slatebox/commit/42795ca3904f877e719a822d1eb0d03b68db0c7c))
- **learn:** a course assigned to an address works in the running app ([a77fb852](https://github.com/Slatebox/slatebox/commit/a77fb8526d883eb3c56121bccc53ec06c980a63a))
- **projects:** the Share window fits a phone ([c55515bb](https://github.com/Slatebox/slatebox/commit/c55515bbc0dc9a9867e88b22d687799c3fe414b1))

## [2.88.0] - 2026-12-29

### Highlights

- **Add cards right on a board.** "+ Add a card" stands under the cards of every column that takes one. Press it, or the free room in the
  column, and type: Enter adds the card and opens the next, Escape leaves nothing behind. It works on a computer and on a phone, and a full
  column says why it takes no more. What you type is never lost: a card that is too long, or whose column a teammate just filled, stays open
  with your words and says why. Typing with a card selected now writes that card anew instead of adding to its end, and a column's name
  changes only when you press the name.
- **Paste a whole log, plan or table, and none of it is lost.** A long paste goes with your message as "Pasted text, 214 lines": press it to
  read it, or take it off. Up to 20,000 characters fit; above that Slatebox says so before you send. Your own sentence stays yours, and what
  the paste itself asks for is offered as an answer to press, never done by itself. The agent draws what stands in it and names what is
  missing. A field that holds less than you pasted now says how much was left out.
- **Tell it in as many messages as you like.** The day in one message, the place in the next, the price in a third: Ask Slatebox now reads
  everything you said since the last thing it made, not only the newest six messages. What is already made is not made again. When a
  talk is too long to go along whole, the agent knows the beginning is missing and asks you for what it needs.
- **Send files with a message to Ask Slatebox.** Press the paperclip, drop the files on the conversation, or paste them: pictures, PDF,
  Word, Excel, CSV, PowerPoint, text and diagram files. Say what you want from them ("make a newsletter from this", "turn this into a
  flow", "put this table on the slate"). The agent reads what the file says and sees its pictures. A picture, a table or a diagram can
  go on the slate as it is, without the agent. A file waits, encrypted, for up to 24 hours (2 for a guest) so you can ask about it
  again, and is then deleted. What you put on the slate stays there.
- **Ask Slatebox reads as one conversation.** Your words stand in it as you typed them, once, from the first one on the start page, and
  the message box is right under what was said last. Everything you can pick is behind Tools, in the box. Tools opens by itself only on
  an empty slate or when you ask what Slatebox can do, and when you open or close it yourself, it stays that way on this device. What
  you send while something is being made goes next, and Stop ends what is being made.
- **Change a preview by saying so.** While a drawing, a design or a change to a board waits for Keep, write what should be different
  and the preview changes. The one you see stays, and can be kept, until the new one is there. Undo goes one step back.
  "Keep it", "accept", "discard it" and "never mind" work as words too, and the preview says in plain words what was made. When Slatebox
  offers something, "yes" does that and "never mind" doesn't; neither keeps or discards the preview. While a change is being made,
  "never mind" stops that change.
  Ask for another thing meanwhile, and Slatebox asks whether to keep the one you see first; answer with a tap, a yes or a no.
- **What you ask for on a new slate is saved right away.** On an empty slate of yours, what Ask Slatebox makes is simply on it: nothing
  to press first. Under what it says stand Undo and Make it again, and Ctrl+Z or Cmd+Z takes it off too. As soon as anything else is on the
  slate, changes wait for Keep or Discard as before.
- **See a new layout before you keep it.** Notes that move show where they go, with their lines, up to 400 changed notes at once.
  Before, notes with lines, so nearly every presentation, were only told about. Words that change on arrows are listed too, each beside
  the old ones. A new background shows too. Before and After show both.
- **Play a change before you keep it.** On a slate you present, press Play on the change that waits, or say "play it": the presentation
  runs as it would be, and nothing is kept until you say so.
- **Slatebox names what it changed:** "The border is gold now and the title is bigger." Before, it said something like "The page gets other colors." It also
  knows the parts of a design by the names you use, so "the border" is the border you see and not a new one around the page.
- **It says why, too,** in a sentence or two, and remembers more of what you said earlier in the conversation. When it can't
  show a change it says so. A plain "no" is asked about, never thrown away.
- **A preview waits for you.** Keep works after a break, a lost connection or loading the page again, for a day, as long as the slate is
  as it was. It waits in your own browser tab, not on our servers; one made from a file waits only while you are connected. Discarded it too soon?
  Say "bring it back". When it can't be kept, Slatebox says why and offers to make it again. If a teammate edits while the agent answers, it asks again and that counts once.
- **Closing Ask Slatebox loses nothing.** Close it to look at the slate: a preview that waits stays there, with Keep and Discard over
  the canvas, and what you were writing, your files and an answer on its way are there when you open it again.

#### Added

- **Ask Slatebox knows "sign off this slate".** It knows "sign this board off" and "mark the slate as reviewed" too. It opens the sign-off card,
  and nothing is signed until you press Sign off.
- **One link for a slate that anyone can open.** Share > **Link for anyone** makes it: a page with the drawing, its PNG, SVG and PDF, and
  the presentation with its PowerPoint file, all without an account. It shows the slate as you shared it, until you update the link. Turn
  it off and every part of it stops at once. **Shared links** in the account menu lists them all. A note that a board shows only once it
  is answered is never in it, and a quiz is shown unanswered. With the slate open in front of you, the picture
  has your photos, shadows and glows; where the server draws it instead, the link says what is left out. A link holds up to 2,000 notes.
- **Make private asks about that link too.** In the Share window, in a slate's menu and in a project's list, it offers to turn the link for
  anyone off with the rest, and says so when it stays on.
- **Your agent can hand you those links.** Ask for a picture link or a presentation link in Ask Slatebox or a connected agent. A link
  that anyone can open always waits for your yes. Once a slate's link is on, the agent has it in every answer about that slate.
- **See who moved what on a board, and when.** On a slate with a board, Versions has Changes: "Dana moved “Sign-off” from Jan 20 to Jan 25",
  newest first, for people, guests and agents, and "From Linear" or "A recipe" where no person did it. Press a change to see its card. Your
  team reads it, and so do your agents; someone who only has the link does not. Where a quiz's chips went is told only to whoever may edit it.
  Changes are kept for 30 days, up to the last 500 on a slate, from this release on.

#### Changed

- **Find your slates by what they are.** Tags over **My slates**, **Team slates** and a project's slates say what is there and how many:
  designs, presentations, smart components, courses, infographics, imported diagrams, 3D slates, those a recipe keeps, by the recipe's name,
  and private, unlisted and public ones. Press a tag to see only those, press it again to leave them out, and combine it with other tags and
  the search field. The tags cover all your slates, not only the ones on the page; **Clear filters** clears everything in one press; Back,
  a reload and a copied address keep the choice. A tag on a slate's card shows only those, and pressed again shows the others too.
  Agents can do it as well: `slates.list` in a script and in the API takes `kinds` and `notKinds`.
- **For you is one line now.** On **My slates** your slates come first. The line says how many ideas wait; open it to see them, and it stays
  as you leave it, on every device.
- **A calmer top on My slates.** One line says how many slates there are and which are shown, with select, pages and page size beside it.
  Another choice of tags lets go of what you had selected, so nothing out of sight is deleted. On a phone the tags are one row to swipe
  along, and the pages are under the slates.
- **Fifteen smart components show a real piece of work.** Team board, Retro, Quick poll, Confidence scale, Predict, Reflect, Sort, Estimate,
  Spectrum, Assemble the flow, Now next later, Must should could, Triage, Rank and Decision path each show one team half way through
  something real, in the library, on its card and in the copy you open. The sentences beside them are about that very board. A new board you add yourself starts as short as before.
- **A card whose own name says "to" or "in" can be moved and renamed by saying it.** On a tree, "Move The warning went to an old inbox under
  Slow rollback" was refused because it was read as a move to a column; the card is now known by its whole name. Of two cards that begin alike
  ("Go" and "Go to market") the longer name is the one that is meant.
- **New boards look finished from the start.** On a new board the column headings are as wide as their columns, with the number of
  cards beside the name. Cards sit on paper in their column's own color with an edge you see at a glance, all in one typeface. On a
  launch plan a task too short for its name carries the name beside it. A full column's count stands out dark, and a timeline, an
  estimate and a spectrum are larger to read. In a poll, a confidence check, a prediction and a flow, what still has to be placed lies in
  one row under the columns, a short way from each of them. The first picture you see while a slate opens now has the same round corners
  as the board itself. On a phone a new board is shown at reading size: its question and its columns use the width of the screen, the steps of a path or
  a flow go one under the other, and the marker you place on a line waits right under it. Boards you already have keep the look they had,
  and moving cards, limits and rules work as before.
- **All the boards are in sight.** Under **Boards** on New slate stands every board a team can start from, in plain groups: plan, decide,
  meet, track, map and teach. Each has its picture, and the words in the box narrow them. The first page shows one of each group and
  how many there are in all. On a phone each group is a row to swipe.
- **A new board holds your work and nothing else.** Slatebox no longer puts a note about how it works beside the board, for a new slate
  of any kind and for a teacher's first lesson or poll. Ask "What can this do?" in Ask Slatebox to hear all of it. A board you have
  keeps its note, and changing that board leaves the note alone.
- **The finished boards in the library hold only the work too.** A roadmap, a retro or a sprint plan you copy no longer carries a note that
  tells how to use Slatebox. Its page in the library says what to ask the agent. Copies you have stay as they are.
- **New slate also shows what is finished already.** Take a course, or open a copy of an infographic, a presentation or a design, right
  where you would make one. Infographics have a filter of their own, Talks are called Presentations, and the first choices are less
  about design. Name a topic in the box, and what is there on it already stands above the choices.
- **Lessons in courses are easy to read.** A lesson's words now show at reading size, on a computer and on a phone, where they were
  tiny before. Each step shows only itself, a long lesson turns to a second page with **Next**, and on a phone a lesson reads as a
  column of its own. Every source stands on its lesson's page, where a finger or the Tab key reaches it. Questions fill their frame
  and stand clear of the buttons. The words, the questions and how they are graded stay the same.
- **Course certificates are made to frame and to post.** A certificate's page now shows the certificate itself, in the course's own
  color with its own emblem, and has **Download PDF** (US Letter or A4), **Print** and **Save as picture**. The name is large, the date
  is written out, and a code to scan opens the page that proves it. The round badge and the picture that LinkedIn and X show have the
  same new look. You can search a certificate's PDF for a name and copy it, in any script. Certificates you already have get all of
  this too, and what they say stays the same.
- **3D is on for everyone, on your own server too.** Press **3D** beside the zoom control. To turn it off on your own server, start
  Slatebox with `SLATEBOX_SETTINGS='{"solids":{"on":false}}'`; a server that had already turned it off stays off. What people make in 3D is made
  in their browser. An agent's 3D work is done by the server, and where that has too little memory the agent is told so, and what to do.
- **The browser tab says which page is open.** My slates, Projects, Team settings and the rest name themselves; a slate's tab
  carries its name once you have it open.
- **My slates starts with real boards.** With no slates yet, it shows four boards from the library with their pictures. Open one and it
  is yours. A slate with nothing on it has a picture that says so.
- **Search your slates at any size, from the first letter.** My slates, Team slates and projects have one "Search slates" field, on a
  phone and a tablet too.
- **One tap to join a shared board on a phone.** The bar under the board says **Join to edit**, and that tap joins you and starts
  editing. The View only row above it is gone. Who may edit is unchanged.
- **Creating an account looks like signing in.** The same bar, heading, fields and buttons on both pages.
- **Your profile starts with you.** Your name and email first, your plan next, and deleting the account at the end.
- **Share in one step.** One press makes the link and puts you on **Copy link**. One line beside it always says who can open the slate,
  and the password and end date are folded away under it.
- **More time to answer.** The agent's first question waits 20 seconds before it goes ahead, and stops counting for good once you touch
  it, point at it or move to it with the keyboard. When it does go ahead, it says what it went with.
- **No repeats from shelf to shelf.** On Courses, a course on one shelf is not on the next one too.
- **Clearer words.** Deleting a slate asks **Delete** or **Keep it**, and a library search with no match says so.
- **Opening a new slate and leaving again no longer fills My slates.** An untouched blank slate stays out of the list, its search
  and its count until you do something on it or say something to the agent there. From then on it is there, on your other devices too. Slates made by an agent, an
  import, a copy or Add a slate always show.
- **Copy link in the Export window is a link you can turn off.** In the PNG and SVG rows it now makes or copies the slate's own link for
  anyone. Only the slate's owner, or the owner or a manager of its project, can make one. Hosted links you copied before still open.
- **An update no longer interrupts you.** Slatebox used to reload an open page the moment it was updated. Now a line with a **Reload**
  button says so, and you choose when. A page reloads by itself only after two minutes in which nobody touched it, and only if it is
  out of view or was never touched since it was opened. It never does so while you have changes that are not saved, words in a field,
  a preview to keep, a form, a check or a survey half done, a file or photos on their way, a crop open, or a huddle or a voice session
  on, while a presentation or a course is playing, or while Slatebox cannot be reached. A page that is still opening takes the new
  version right away. After a reload, Undo and your place on the slate start fresh.
- **The pictures of a slate you delete for good are removed after three days.** Before, they stayed in storage for another week. A
  picture that a copy, a version, a presentation or anything else still shows stays. If you were offline for longer and save a copy
  of your changes to such a slate, it says when pictures may be missing.
- **When a class ends, so does everything people outside could open of its slates.** Links, published presentations, photo links and
  your library items made from a slate that goes with the class stop at once, and none can be made again. The slates that stay yours
  keep theirs, and so does a copy. The window before you end a class says so.
- **The PDF of a design holds its words.** They can be selected, searched, copied and read aloud, in the order you read them, also in
  alphabets such as Arabic, Hebrew, Hindi and Chinese, and links open. A site that reads resumes finds the text of yours. The page looks
  as it did. A word or letter that could be partly covered is only in the picture, and the download says so.
- **The PDF an agent makes of a slate holds its words too,** the one you ask Ask Slatebox for and the one saved to Drive. A word
  that cannot be seen on the page is not in the file. If a word or letter could be partly covered, or a very large file has pages without
  their words, the answer says on which pages.
- **The PDF you get from Ask Slatebox or an agent has a page for each page of your design,** at its true size. Before, they were all on
  one sheet of paper. Notes beside the design are not in it, and the answer says how many: ask for the whole slate to have everything.
  When the design is only a small part of a slate, the PDF shows the whole slate, and says how to have the design alone.
- **A presentation's PDF holds its words,** the ones each step shows. A note that a step hides stays out of them, and so do your speaker
  notes. A step in 3D is still a picture alone when you download it from Slatebox yourself.
- **Export › PDF of a slate holds its words too,** the same ones as the PDF you get from Ask Slatebox.
- **An SVG from Ask Slatebox or an agent's export holds up to 4,000 notes of a large slate,** where it stopped at 1,500. When the file
  would be too large or take too long with them, it is made with 1,500, as before. The file's notice says when notes are left out.

#### Fixed

- **The cycle board from Linear asks for less at once.** Its request was over the limit Linear publishes, and Linear refuses those. It
  reads a cycle in smaller parts now, up to 600 issues as before.
- **A recipe that Linear refuses says so.** Its run said only "The run failed." Now it says whether Slatebox asked for too much, or that a
  team may be gone or closed to you.
- **Keep saves what you saw.** An agent may still change what it suggests while you look at it. Pressing **Keep** in that moment saved the
  new version, unseen. Now nothing is saved then: the slate shows the new version, says that the agent changed it, and waits for you.
  In 3D the button waits until the new version is drawn. If it can’t be drawn, the card says so and you can still keep it.
- **In 3D a picture in a presentation is shown whole, and its credit lies over nothing.** The camera held a step's notes only, so a picture a
  style adds could stand under its credit or run off the edge. One long credit has its room on a small phone too.
- **Pick a web picture knowing whose it is.** Above the results of your own search stands that they belong to their owners, and to use
  one only where its owner allows it, with a link to what you may use. It is there in a note's Picture and in a slate's background.
- **A web picture the agent puts in a drawing is one in the public domain.** Before, it could be any picture from the web. Where there is
  none, the note is drawn without a picture, as before. Slates that have one keep it.
- **A web picture in a presentation is one in the public domain.** Before, the search also gave pictures whose license asks to name the maker,
  and named only the site. Where there is none, the museums are searched if they are on, or Slatebox says that it found no other picture.
- **Several pictures on one step share one credit.** A museum and a license they have in common are named once, and a long title is shortened,
  never a maker's name or a license. On a small phone the step's own words move up to make room for it.
- **Signed out, you read what finding pictures takes before you sign in.** The chat and a note's picture search say it in the same words: on
  Slatebox Cloud it comes with Slatebox Pro or a balance; on your own server an account is enough, unless it asks for Slatebox Pro. A search that is
  refused says only why, never that Slatebox "looked for" pictures.
- **On a phone, a step's own picture is shown in full light, also when the screen cuts its edge off.** Before, it was dimmed until it was
  hardly seen.
- **On a phone, a picture's credit in a presentation can be read to its last word.** It names the picture, its maker, the museum and the
  license, in as many rows as that takes, above the controls. Before, two short rows cut off the license.
- **"Show it in 3D" always gets an answer.** A presentation on a board, which plays in 2D so its cards stay easy to read, says so instead of
  closing the box without a word, and so does a slate that has no notes yet.
- **On New slate, a request with a colon is a request.** "Plan a two-hour kickoff for a team of six: agenda with times, who prepares what"
  became a board with those two cards. Now Ask Slatebox takes it up. A budget or a pipeline asked for in plain words does too; it used to
  answer with how to write it. A list you type, such as "Launch checklist: design, build, ship", still opens as a board at once.
- **New slate answers from the first second, on a slow phone too.** The choices stand there with their pictures before Slatebox has loaded. Press
  one, pick a filter, or type and press Enter: it shows at once that it was taken, and it is carried out as soon as Slatebox is there, without
  loading the page again. What you sent stands over the box with an Edit button, and you can write your next message meanwhile. Without a
  connection the page says so, keeps your words, and goes on when you are back.
- **What you write on slatebox.com starts at once.** Words sent from the home page stand as sent on New slate, with no second press.
  Edit takes them back while Slatebox loads. The same link from anywhere else fills the box and waits for you.
- **A comparison, a lesson or an agenda is talked through.** "Compare three vendors: price, support, security" opened a board with three bare
  cards. Now Slatebox asks and then makes it. "Bugs to fix: login, export, print" is still your list. In English, German and Spanish.
- **In the library, the Tab key goes from card to card.** It used to stop at every note inside the cards' pictures, more than two hundred
  times on a page of boards, with nothing said to a screen reader.
- **On a phone, a slate somebody shared says what you can do with it.** Drag to look around, pinch to zoom, and tap Edit where you may
  change it. It used to say only that slates open in view mode.
- **Names in every script on signed papers.** Sign-off papers and training reports now show names in every script. Download an earlier one
  again to get it with the right letters; the sealed record itself hasn't changed. A letter the server has no font for is an empty box,
  and the small print says which letter it is.
- **A certificate is made whatever stands in a name.** A hidden sign in a name or a course title, as copied text can hold, stopped the
  certificate and its badge from being drawn. Now it is left out of them, and a signed paper names it in its small print. The records stay
  as they are. A badge also shows its whole name when that is one long word or in Khmer, and a picture that could not be made once is made
  when you ask again.
- **Long course titles no longer slow a certificate down.** A certificate with a very long title or name in Chinese, Thai or another
  script could take seconds to make. It is ready right away now and looks the same.
- **A signed paper keeps its own words in order beside Arabic and Hebrew.** After a statement, a source name or the name of
  somebody who saved the slate, the paper's own words and the address could stand in front of it. They follow it now.
- **A server without a signing key no longer says "Verified" on a share card.** The card and the README badge say what the page says:
  a record of completion, not a verifiable badge.
- **A whole class can download its certificates at once.** Behind one school address only twelve certificate files a minute could be
  downloaded, and the next pupil read "Too many requests". Now a class of forty gets every PDF and picture within the same minute;
  whoever is a little early waits a moment and the file comes by itself.
- **Chinese, Arabic, Thai, Hindi and emoji show in the pictures and PDFs of your slates, presentations and certificates.** Letters that a
  font does not have, in names like Nguyễn or Işık too, could print as an empty box or not at all in a PNG, a PDF, a PowerPoint file or a
  shared picture. They are drawn now, on Slatebox Cloud and self-hosted, with emoji in color and lines from right to left in their order.
  If a server has no font for a letter, the result names it. Thousands of such letters or emoji can be too much for one picture: the
  export then says so, and what helps. The self-host image is about 59 MB larger for it.
- **The label of a note that opens another slate is a button.** A click opens the slate, and so does a tap on a phone, where the label now shows
  too. It says when the slate holds a quiz, a poll, a course or a board, and it stays clear of other notes and of the note's bar.
- **"Mark as reviewed" tells you when a board on the slate still hides some notes,** before you sign. They're part of what you sign.
- **A new note you leave empty goes away with Escape.** Nothing stays behind on the slate, and there is no step to undo.
- **A page that does not load says so and opens by itself.** With the connection gone, the header and the menu stay, the page says it did
  not load, and it opens as soon as it can. **Try again** is there too.
- **An infographic that is more than a day of free agent use says that.** It said today's limit was reached and would be back tomorrow,
  also when nothing had been used.
- **Integrations fits a phone.** The page no longer scrolls sideways. A guest's Save button in the header is one line, and Profile no
  longer shows your email empty and in red for a moment.
- **Easier to read.** After you publish a presentation, **Anyone with the link** is as clear as the rest of the bar. **Confirm your email**
  keeps to one line, and the name over the icon search is no longer cut off. Messages appear under the header instead of over its buttons.
- **A board somebody shares with you is not called yours.** Ask Slatebox greets you as someone who joined.
- **"Add a few plain notes" makes plain notes with several boards on the slate too.** The agent asked which board they were for, and
  made them cards there. They now go beside the boards, unless you name a board, a lane or a card to put them in.
- **Photos come whole in a picture, PDF or PowerPoint file.** On a slow connection a large photo could be cut off on its way and come out
  gray. It is asked for again now, and it has more time. When photos take long, a download from Export says how many are in, and **Cancel**
  ends it with no file. Most pictures added long ago are in the files too.
- **A line that runs around the outside of the notes is no longer cut off** when Slatebox makes a picture or PDF of a slate, or a file for
  Canva, for your agent.
- **Slatebox connects on slow school networks that block live connections.** Where a network silently drops WebSockets and answers
  slowly, the page could go on connecting for good. It now connects another way at its second try, and remembers that for the next
  page you open in the tab.
- **A slate shared with you opens even when a request gets lost.** Slatebox asks for it again by itself, and if it still cannot be
  shown, the page says so with **Try again** instead of staying empty. An embedded slate says so too.
- **Edit on a diagram link works when an answer gets lost.** The page asks for what it needs again instead of starting over.
- **The page says when a slate is not live.** Some networks let Slatebox through but block its live connection. The page now tells you
  that changes others make are not reaching it.
- **With 3D turned off on your own server, no list of slates says it.** My slates still showed the 3D tag and offered to filter by it. A slate
  made in 3D keeps its values, and the tag is back when 3D is.
- **Every script keeps its letters in a download.** In a PNG, a PDF, a PowerPoint file or a shared picture, Chinese, Japanese, Korean,
  Arabic, Thai and emoji could be empty boxes. They are drawn now, emoji in color and right-to-left lines included, on Slatebox Cloud and
  self-hosted. If a server has no font for a letter, the result names it. Thousands of such letters or emoji can be too much for one
  picture: the export then says so, and what helps. The self-host image is about 59 MB larger for it.
- **A design is downloaded in its own fonts, also when you press Download at once.** While a font was still on its way, the file could be
  drawn in another one, with words past the edge.

#### Security

- Security fixes: update as soon as you can.

### Added

- **certificates:** a certificate worth framing, as a page, a PDF and a picture ([a1053fd3](https://github.com/Slatebox/slatebox/commit/a1053fd3560a4d5ab49a4f7252ebc065c2f26a4a))
- **evidence:** sign-off papers and training reports show names in every script ([f206b283](https://github.com/Slatebox/slatebox/commit/f206b2834c6f8f03925323ba0dc6d98cb556356c))
- **start:** the start page on the chat's Part A ([a3b9c5c9](https://github.com/Slatebox/slatebox/commit/a3b9c5c9dc6c43c82edf899674e09929b83d686c))
- **chat:** a long paste goes whole, as something to read beside the person's own sentence ([4698acdb](https://github.com/Slatebox/slatebox/commit/4698acdb42acd27221f5a41a8776b558247dcd13))
- **boards:** new boards wear the studio look, first picture included ([a5777c43](https://github.com/Slatebox/slatebox/commit/a5777c43b6001ffdc1171c0868b4f3480fb79b6a))
- **library:** the first ten smart components tell a real piece of work ([7d4f2242](https://github.com/Slatebox/slatebox/commit/7d4f2242b977467cf75e82ae1f909c5e45c92759))
- **library:** five more smart components tell a real piece of work ([c9fdfa28](https://github.com/Slatebox/slatebox/commit/c9fdfa28009d180461aa51cae96b60972ca1c063))
- **boards:** a new board on a phone is shown at reading size ([fe2922cd](https://github.com/Slatebox/slatebox/commit/fe2922cda0753574547151307c647ef29dc7ccf2))
- **boards:** the columns of a new board are as wide as the phone's screen leaves ([26a975df](https://github.com/Slatebox/slatebox/commit/26a975dff255f04bc5a1b04fe42f49379240f25f))
- **start:** /new answers from the first second: pictures, presses, filters and messages are taken before the app is here ([095c31ee](https://github.com/Slatebox/slatebox/commit/095c31ee0ff0b661822552467755c5c8db050a34))
- **start:** words sent on slatebox.com's home page start at once, and nothing moves when the app takes over ([1d3c6104](https://github.com/Slatebox/slatebox/commit/1d3c6104c40eb7499d9c54c86b3c1db826eeba68))
- **chat:** what is asked for on an empty slate of one's own is saved at once, with Undo and Make it again ([74d234ce](https://github.com/Slatebox/slatebox/commit/74d234ce2a22433449cf230233efc8f83ab58026))
- **courses:** lessons are read at reading size, a step at a time, on a computer and on a phone ([331a86ff](https://github.com/Slatebox/slatebox/commit/331a86ffb29d99f83ea3276bae82ea33228db759))
- **boards:** see who moved what on a board, and when ([73966e4d](https://github.com/Slatebox/slatebox/commit/73966e4dab717e57787799223e511172d718d484))
- **boards:** board changes end with the team, and a walk that reads and times them ([1ad77dd5](https://github.com/Slatebox/slatebox/commit/1ad77dd591d0456b4889418184e14907cb145f10))
- **boards:** add cards right on the board, column by column ([ed51d81e](https://github.com/Slatebox/slatebox/commit/ed51d81e047272876937425598be2cedf1a029ab))
- **design:** the PDF of a design's page holds its words and links ([d4c18cd1](https://github.com/Slatebox/slatebox/commit/d4c18cd1a3a49dab6dc852aa9c823c555665211e))
- **export:** the PDF the server makes of a slate holds its words ([ea9495fb](https://github.com/Slatebox/slatebox/commit/ea9495fbee5ebbbc51cf3d732a6030a387bded51))
- **export:** an agent's PDF of a design has its own pages at their true size ([8fdab2a5](https://github.com/Slatebox/slatebox/commit/8fdab2a5b6e683d7a8db1774cb18a147eb801a7a))
- **export:** a PDF that took longer than 20 seconds says so ([0d60927d](https://github.com/Slatebox/slatebox/commit/0d60927d73993609cbea211515bbc6847f5e7c96))
- **export:** a presentation's PDF and Export › PDF of a slate hold their words ([f3ff706f](https://github.com/Slatebox/slatebox/commit/f3ff706fefa7941fade8b478254deabc6e6b7e8a))
- **export:** an SVG of a large slate holds up to 4,000 notes ([1887e41b](https://github.com/Slatebox/slatebox/commit/1887e41b6463e4931364fe5e82dc79ac70af124c))

### Changed

- **start:** the start page takes over once its own files are here, not after the canvas ([769f919d](https://github.com/Slatebox/slatebox/commit/769f919d0a3cf8f6b22d77773d5fe7e6ca3bd77c))
- **start:** the enterprise chunk also waits for the slate opened from the start page ([9ff1bfd8](https://github.com/Slatebox/slatebox/commit/9ff1bfd868af629957bfaf04c8d8d0c7d303a0d5))
- **start:** the slate's loading mark after an early press, and the start page first where designs are off ([e3364fd2](https://github.com/Slatebox/slatebox/commit/e3364fd24feb7494ac939a325d417eebb6cf239b))
- **canvas:** the words of a page that did not load are fetched after the board, not before it ([15b5cf3f](https://github.com/Slatebox/slatebox/commit/15b5cf3fced40ed4407dc25d77dc377d0058fdcc))
- **export:** the words of all pages of a file are looked for in one drawing ([90cd6254](https://github.com/Slatebox/slatebox/commit/90cd62540e0b5d9d6ca1d1faf7b862de5bd28e43))
- **export:** a page's words are looked for with bars, not with their letters ([d4881b7a](https://github.com/Slatebox/slatebox/commit/d4881b7ad244fc4dfb00ceada116fd5b861a2195))
- **export:** measuring words with the server's own fonts gives way to other requests ([9cb59d81](https://github.com/Slatebox/slatebox/commit/9cb59d81bc79f2403e8012c388f5292210375a85))

### Fixed

- **slatebox:** install the signed 2.87.3 image ([11809b8d](https://github.com/Slatebox/slatebox/commit/11809b8d710b9d7427df6b09e652261cdd0ac584))
- **export:** draw Chinese, Arabic, emoji and more in the server's pictures and PDFs ([cd5fd323](https://github.com/Slatebox/slatebox/commit/cd5fd3239bd53fd5bb5e39b636b45267d149701b))
- **files:** what a file cannot write is counted once, and only where there is any ([5aba030a](https://github.com/Slatebox/slatebox/commit/5aba030ac6f9d003e003c46b44f96e989b932107))
- **export:** what a file shows is as wide as its notes, as before ([0986e796](https://github.com/Slatebox/slatebox/commit/0986e7967c37bc66f17d8f651fbdab35a3b571dd))
- **certificates:** a PDF gives names back as they were typed, and no name reaches a picture's markup ([dc579a26](https://github.com/Slatebox/slatebox/commit/dc579a266b2c5d9b8f62ef9aaa83eb286361643f))
- **certificates:** every paper keeps all its letters, whatever was drawn before it, and the fonts are pinned ([744e1902](https://github.com/Slatebox/slatebox/commit/744e1902043ca3ff1a131945ef4fd2c85a830132))
- **certificates:** nothing lies under the seal, and brackets keep to their words in lines from the right ([307df70b](https://github.com/Slatebox/slatebox/commit/307df70ba109546e8ea5d67b17219838dcc3194f))
- **certificates:** whole badge names, signs no picture can hold, and errors never kept ([15c25d21](https://github.com/Slatebox/slatebox/commit/15c25d21ba01c6bf484ff476327b9bc32d77b8e5))
- **chat:** security hardening ([5c3844a2](https://github.com/Slatebox/slatebox/commit/5c3844a23eeb57f245f4f5711bbbf43ce5ca69a1))
- **chat:** a preview says and lists the words it changes on arrows ([fb156bb9](https://github.com/Slatebox/slatebox/commit/fb156bb954fe1aa55b8b3f8d3651ba1330dbbfaa))
- **chat:** a preview that can't be kept is read aloud as that; the page reader's stamp, a license line, and tests that name what is there ([25ebf67c](https://github.com/Slatebox/slatebox/commit/25ebf67c2a11e702dd27d0ebe48645d481948aa5))
- **start:** Our plan opens a team's plan, and the weekly meeting no longer promises a guide it does not have ([1d72987b](https://github.com/Slatebox/slatebox/commit/1d72987ba3c30350f7dc4444731307a89b2f30a1))
- **start:** a request that says what it wants in it opens the conversation, never a board of its commas ([f4a7e9cc](https://github.com/Slatebox/slatebox/commit/f4a7e9cc78df8841db1028c3bb24886631a92f2d))
- **boards:** a page that shows a new board fetches what draws its look first ([2dda898b](https://github.com/Slatebox/slatebox/commit/2dda898b547483d4e1aecd255d867baefee5646c))
- **chat:** on a tree, a card is moved and renamed by its whole name ([283f5b73](https://github.com/Slatebox/slatebox/commit/283f5b73c60e87ec35784c4a71c9505a4596ee7b))
- **start:** a name with a list stays a list, a wedding day or an offsite asked for is talked through ([3c4c2d2e](https://github.com/Slatebox/slatebox/commit/3c4c2d2e9f03ee5eec909896bd25a740d139eb2c))
- **chat:** only a text to be drawn is held to what stands in it; no file gets an invented fact ([28dcb399](https://github.com/Slatebox/slatebox/commit/28dcb399dcf98f67c020848fe5c5fe9132393019))
- **boards:** a draft on a phone is laid out as the board Keep adds ([297877b0](https://github.com/Slatebox/slatebox/commit/297877b0c9017bdbca09a9be7a029b55fbc68a31))
- **start:** criteria, chapters and stages are talked through, a list of things stays a list, in three languages ([5507c804](https://github.com/Slatebox/slatebox/commit/5507c8046c08a1fe289ae581f528d9c35272f9d2))
- **start:** an address that names no choice picks nothing, and a message the app has taken is not given back ([a498a9dd](https://github.com/Slatebox/slatebox/commit/a498a9dd48691406c1ed86b417b0fb4bdfed8a93))
- **start:** the points of a meeting that stands stay a list, the box needs no theme to know a phone ([dbd15416](https://github.com/Slatebox/slatebox/commit/dbd154164d64abf4068b52a479d98542b434e507))
- **start:** what is missing for a choice pressed before the app was here is asked for in the conversation ([8d1428db](https://github.com/Slatebox/slatebox/commit/8d1428db7fca3c55b6888bfefb22facbc04b7374))
- **rooms:** two rounds fill their box in large letters, and a presentation tells them apart ([46221ce2](https://github.com/Slatebox/slatebox/commit/46221ce2a08ad7c652f6229f037dcce3b9f53ec5))
- **rooms:** an answer nobody gave has no bar, and the question stands clear and largest ([32ce8984](https://github.com/Slatebox/slatebox/commit/32ce89841e1822557b7f8fc31475a35dd17fcc0f))
- **rooms:** the question keeps the same room on both sides, and wide letters get theirs ([4dcaa7f8](https://github.com/Slatebox/slatebox/commit/4dcaa7f80b9c7902bbc3c4af235a33614b009c25))
- **rooms:** one round is drawn as two are, and a small count is saved with 3D off ([1853fc5d](https://github.com/Slatebox/slatebox/commit/1853fc5dfae9bf0d1938b4de81d42399b29adb2b))
- **rooms:** the card is as tall as its question, and bars stand in the middle of their rows ([5751a1d9](https://github.com/Slatebox/slatebox/commit/5751a1d9b6aef4e7665189bd8e15864a69586b2a))
- **team-move:** a moved person's place goes only to a confirmed address ([09ccf389](https://github.com/Slatebox/slatebox/commit/09ccf3896083209d9b3078a7389ccfe84dae2cd9))
- **present:** asking for 3D always gets an answer ([c65310aa](https://github.com/Slatebox/slatebox/commit/c65310aaf24761dcd9cf717aed76c3cbb8b89522))
- **certificates:** without a signing key the share card says what the page says ([20dfc388](https://github.com/Slatebox/slatebox/commit/20dfc388f1efb4c638931ed68d2863cc05f84bd0))
- **sign-off:** the paper's words after an Arabic or Hebrew name of somebody who saved the slate keep their order ([ddbf6f2a](https://github.com/Slatebox/slatebox/commit/ddbf6f2a28413a6e3334113b9c7f016f44ff14a1))
- **rooms:** a poll's bars take the style's strong accent where its first color is too pale ([0f0de2e7](https://github.com/Slatebox/slatebox/commit/0f0de2e71b529fd31d404b1332c4a164f92b8419))
- **export:** words with vowel marks, and emoji of several signs, copy out of a PDF as they were written ([75dc50f8](https://github.com/Slatebox/slatebox/commit/75dc50f8f09f19c7a53fba92fc6180fa8b1caf88))
- **canvas:** the label of a note that opens a slate is a button, and says what the slate holds ([11231527](https://github.com/Slatebox/slatebox/commit/11231527fe0fcb2b189dbe026347992987101f78))
- **export:** commas, brackets, quotes and Latin names among Arabic and Hebrew words copy out of a PDF in their places ([ca15b669](https://github.com/Slatebox/slatebox/commit/ca15b6694a1e42f444d3426f85d95424778950eb))
- **chat:** Security fixes: update as soon as you can. ([0815d84c](https://github.com/Slatebox/slatebox/commit/0815d84cb9338d85b5ffa4bffaafda22d5c854cf))
- **learn:** Security fixes: update as soon as you can. ([4c921631](https://github.com/Slatebox/slatebox/commit/4c921631bd0267e48cd7b56ef1c115e96fc92140))
- **team:** Security fixes: update as soon as you can. ([42d5811c](https://github.com/Slatebox/slatebox/commit/42d5811c0a0e8e355025d15597cfcd20d854f593))
- **server:** Security fixes: update as soon as you can. ([52ea794c](https://github.com/Slatebox/slatebox/commit/52ea794c0df120ed3c7f3e0973bcf7ed913b8a01))
- **3d:** a server that had said no to 3D in any words stays without it, and a small one says how to go on ([4118848b](https://github.com/Slatebox/slatebox/commit/4118848ba135b1ab0ad46b076bada9337175b465))
- **canvas:** "How did you hear about Slatebox?" waits until the person has made something, one card at a time ([d5ab0098](https://github.com/Slatebox/slatebox/commit/d5ab0098410857f1469d5fe8b37a998eb9d02b65))
- **canvas:** the question to a new account never comes while they type, and the tips card keeps its place ([8b9a5a22](https://github.com/Slatebox/slatebox/commit/8b9a5a22a94b0caff2d24c24368e7b586e7a85f5))
- **certificates:** a whole class behind one address downloads its certificates at once ([c47be5ea](https://github.com/Slatebox/slatebox/commit/c47be5eaa5e9f73c7b42fc3e911fdb517b9ada96))
- **certificates:** a certificate's file reads that one certificate, and one address cannot keep the server drawing ([c25fd53a](https://github.com/Slatebox/slatebox/commit/c25fd53ac4219c8b6e68be07548c7e00ee0b3a15))
- **courses:** every source of a lesson is on its page, in reach of the Tab key and of a phone ([27f57bfd](https://github.com/Slatebox/slatebox/commit/27f57bfd016d1934b41060f2973d27f83450db03))
- **courses:** on a phone a lesson of more pages says which page this is ([ef415b9c](https://github.com/Slatebox/slatebox/commit/ef415b9caa85fe7269cf6eed69c3250ed993088a))
- **present:** a picture's credit is whole on a phone, its license too ([c1ac3562](https://github.com/Slatebox/slatebox/commit/c1ac35629472c05783b63ce3beb3aa11e0f326bc))
- **present:** a step's own picture stays lit where a phone cuts its edge off ([22c262dc](https://github.com/Slatebox/slatebox/commit/22c262dccf32576957cd80e06e52c8bdc8aafd5f))
- **pictures:** a guest reads what finding pictures takes, and a refused search says only why ([922e0932](https://github.com/Slatebox/slatebox/commit/922e09328b2fd3d12a9f6592c2e133380637cceb))
- **present:** the credit of several pictures is one text, and the step's words make room for it ([406793d5](https://github.com/Slatebox/slatebox/commit/406793d5cc713326117615e1fdcb27bcb3fd8039))
- **present:** Google is asked for public domain pictures alone ([58cc46de](https://github.com/Slatebox/slatebox/commit/58cc46de28eb67444ef5739638da130167074089))
- **pictures:** the agent's drawings take public domain pictures alone from Google ([87f5f16e](https://github.com/Slatebox/slatebox/commit/87f5f16e61833f28130cd50382953c780a13cce2))
- **pictures:** whoever picks a web picture reads whose it is first ([fc18a1a4](https://github.com/Slatebox/slatebox/commit/fc18a1a4c86ccbbfad2b0db6a5287b5f8951a0ed))
- **boards:** the changes of a board name what no person did, and end with the right to edit where a quiz asks ([ab1f24e4](https://github.com/Slatebox/slatebox/commit/ab1f24e4534e965df1a8cb04c4e5f3984ac682c8))
- **boards:** a whole board saved late says so too, and one rule for a board that asks ([bd4e7b29](https://github.com/Slatebox/slatebox/commit/bd4e7b2907f9abb848f7c06986070df8a71f13e9))
- **boards:** columns made anew late say so, and an empty place among the cards stops no history ([6f53dc86](https://github.com/Slatebox/slatebox/commit/6f53dc86672904585b699bca63481acf7fdd50ef))
- **courses:** a very long lesson keeps its last pages and its code ([9201692e](https://github.com/Slatebox/slatebox/commit/9201692e07f42cf66505e6383aa40cca8dbb5fdf))
- **boards:** what you type on a new card is never lost ([8c8d9785](https://github.com/Slatebox/slatebox/commit/8c8d97859909a551b60b986c06da5a326bd3722e))
- **chat:** the agent reads everything said since the last finished piece ([69dc20a1](https://github.com/Slatebox/slatebox/commit/69dc20a10a9dc2d935f921068547bb62816e79f9))
- **export:** PNG and PDF downloads work on a build again, and the guard is back ([5745b2a2](https://github.com/Slatebox/slatebox/commit/5745b2a29987e55f6d6388df77f4fe3cad96c59e))
- **boards:** adding a card reads well in the dark theme, and says no once ([a8e20bea](https://github.com/Slatebox/slatebox/commit/a8e20beaf54a660c0c8dfa8ed4f0bbb436a1271c))
- **slates:** with 3D turned off on a server, no list of slates shows the 3D tag or filters by it ([0533b4b2](https://github.com/Slatebox/slatebox/commit/0533b4b2fa628dca624c695cb7a22de73eba4c4c))
- **suggestions:** Keep saves what its person was shown, never what the agent changed since ([23262f2c](https://github.com/Slatebox/slatebox/commit/23262f2c6ec651151da6be70ef6280f3857e0899))
- **slates:** a card's tag names one thing, and the walk of My slates asks what a page may ask ([c29c3321](https://github.com/Slatebox/slatebox/commit/c29c3321f1a58c012553c2f68f47681c12d49db0))
- **design:** Security fixes: update as soon as you can. ([7ee4b4b2](https://github.com/Slatebox/slatebox/commit/7ee4b4b2ba54d7846712374f74ecd15970e7c400))
- **design:** Security fixes: update as soon as you can. ([3154c67c](https://github.com/Slatebox/slatebox/commit/3154c67c0c2d7c376eb7b5f9a8c9b7a1f5b8659f))
- **design:** Security fixes: update as soon as you can. ([fb402cef](https://github.com/Slatebox/slatebox/commit/fb402cef6eb3d8d61aa9e7175ee8748171b4a976))
- **design:** Security fixes: update as soon as you can. ([4a318d74](https://github.com/Slatebox/slatebox/commit/4a318d748a46e7c68a3a2ddd5063000a36524775))
- **design:** Security fixes: update as soon as you can. ([e82bf990](https://github.com/Slatebox/slatebox/commit/e82bf990f41be584bd920bf8c23a03000501ac53))
- **3d:** Keep saves the version that is drawn, and waits while a newer one is ([23834a24](https://github.com/Slatebox/slatebox/commit/23834a24c8262a4d0a875e1840d6a5f2f05e4264))
- **present:** in 3D a credited picture is drawn whole, and clear of its credit ([7f81756b](https://github.com/Slatebox/slatebox/commit/7f81756bf0d889d4351130a0ed6a3f9445b121cd))
- **present:** one long credit has its room on a small phone too ([4a5d1f11](https://github.com/Slatebox/slatebox/commit/4a5d1f116330a97e826ed452995932709a72871d))
- **linear:** the cycle board asks Linear for less at once, and a refused request says so ([5c9da497](https://github.com/Slatebox/slatebox/commit/5c9da497f2f8034790199fd7f1fca9035a8cb965))
- **boards:** a new map in the studio look is still a new map: the first typed steps become it ([3da3a9dc](https://github.com/Slatebox/slatebox/commit/3da3a9dc047ee6d174b4b0777fd89802e764eb42))
- **export:** an accent that stands alone is drawn from the font file that holds it ([2ee2a104](https://github.com/Slatebox/slatebox/commit/2ee2a104ffeb5b9ca8cc0e71e8e91f665e99a1d0))
- **design:** Download waits for a page's own fonts ([76b7b88c](https://github.com/Slatebox/slatebox/commit/76b7b88cefeaa4705a3ba0277db1e0a64139ff33))
- **export:** a presentation's file names only letters its pages show ([cbb83adc](https://github.com/Slatebox/slatebox/commit/cbb83adc6bbad65b9a54edf382cf7c14c55c68b1))
- **export:** a file waits at most ten seconds for its words, all its pages together ([5bd9fd29](https://github.com/Slatebox/slatebox/commit/5bd9fd29ca30de7973f8fae7f738b4d7da6a31dd))
- **export:** a loose note beside a design leaves its pages as they are, and the answer says what is not in the file ([f27b39f8](https://github.com/Slatebox/slatebox/commit/f27b39f873dda22e353a784b0fe6fad76b390778))
- **export:** a download address that was turned off no longer says it has expired ([2b81740a](https://github.com/Slatebox/slatebox/commit/2b81740a733fbe41bc4e5acf67a707639e8869e7))
- **export:** a slate of very many words has its file ([33d5114d](https://github.com/Slatebox/slatebox/commit/33d5114dd2ac966485eebb60d83b9dfb007e15be))
- **export:** a PDF with pages whose words are only in the picture says which pages ([e1135442](https://github.com/Slatebox/slatebox/commit/e113544242d7089ccc5d8fd0f82b0fc9e4d8d54a))
- **export:** a long file's words never hold the server ([9ad9930e](https://github.com/Slatebox/slatebox/commit/9ad9930ea897043c6c9841bc27267812d97e2767))
- **export:** only words that can be seen on the page are in its PDF, on a slate of any size ([d94f3e2f](https://github.com/Slatebox/slatebox/commit/d94f3e2f30329df20427960c6f9d53ca78495474))
- **export:** a covered part of a line without spaces, or of a long word, is not in the PDF ([fcc86f7e](https://github.com/Slatebox/slatebox/commit/fcc86f7ea23cb29a237cdd4741f0c9b1de18a05a))
- **export:** a letter is in a PDF only when it is proven to be seen ([173c5efe](https://github.com/Slatebox/slatebox/commit/173c5efedc98033331ffa1a6095c35ea4cfd4bd3))
- **export:** a PDF cut into sheets has every letter once, and names no page for its cuts ([053e47d6](https://github.com/Slatebox/slatebox/commit/053e47d67b57cb6fa5b55fa036668f3c2e8791e5))
- **export:** a letter is in a PDF's words by its own ink ([eb9c7b33](https://github.com/Slatebox/slatebox/commit/eb9c7b3375a61cedb754ea7c5dea37fbbf56e283))
- **export:** a drawing counts as soon as all of it is here ([586442d4](https://github.com/Slatebox/slatebox/commit/586442d45ddd8235e31fe02d21a2dc826f5a93d9))
- **export:** letters stand in the file where the drawing puts them ([b04f7ac9](https://github.com/Slatebox/slatebox/commit/b04f7ac9200402c3cec641e063bf0b264885684b))
- **export:** a slate's words are looked for in short steps, however they lie ([c8ab804b](https://github.com/Slatebox/slatebox/commit/c8ab804b95543491d3a5c0cdf571b4ea634440be))
- **export:** each sign of a word is in a PDF only where the sign itself is seen ([f7872648](https://github.com/Slatebox/slatebox/commit/f78726485d63b70abc1d2bc1d5b46e7bd6034049))
- **export:** a download says when a word or letter could be partly covered ([bb904058](https://github.com/Slatebox/slatebox/commit/bb904058d2f08bbe1f9c757b04281425af305f8d))
- **export:** a thin letter under a card's edge counts for what shows of it ([52ecfeff](https://github.com/Slatebox/slatebox/commit/52ecfeffd59a98ccb58f9c6107c0004ccd54a863))
- **export:** words of a PDF stand where the picture has them in a line with wide-set letters ([c4b9a0a4](https://github.com/Slatebox/slatebox/commit/c4b9a0a4287cbf34c197743534463bc6591bb716))
- **export:** small words under a very large letter of another note stay out of a PDF ([b2172ca4](https://github.com/Slatebox/slatebox/commit/b2172ca486b631b6e67b3b582ed089d3fbe7131b))
- **export:** words are looked for on the background their picture has, an older slate's gradient too ([37558b57](https://github.com/Slatebox/slatebox/commit/37558b57dc71179497461d232cb3b393dcc0222a))
- **export:** words that fail never cost a PDF, and a note whose words cannot be read is named on its page ([15208091](https://github.com/Slatebox/slatebox/commit/15208091e968fae6d474827dd214c09b9f62b72e))
- **export:** lines with Arabic or Hebrew words copy out of an export as they were written, signs and all ([9bb67540](https://github.com/Slatebox/slatebox/commit/9bb67540edf18d86518ba958d18f708597f45557))
- **export:** a line of vowel marks is read at once, and a phone number beside Hebrew words keeps its order ([e3a33263](https://github.com/Slatebox/slatebox/commit/e3a332638a549f8b657aace500f7ee1c426e17dd))
- **export:** a design page that says no size of its own is as large as it stands, and its PDF is made ([ca160c72](https://github.com/Slatebox/slatebox/commit/ca160c72628e4c40b1399f4383faa19c2ac9e36f))
- **export:** a slate cut into tiles says so when its words could not be looked for ([1828dd3e](https://github.com/Slatebox/slatebox/commit/1828dd3ec8f8bc4a8762191a41857765ea56f560))
- **uploads:** the pictures of a slate deleted for good are removed after three days ([dc2f0213](https://github.com/Slatebox/slatebox/commit/dc2f0213632ebafdf6368948d986b5cd7f786940))
- **canvas:** a slate whose notes are still coming is not an empty one ([1fc66b5d](https://github.com/Slatebox/slatebox/commit/1fc66b5d97b297e6a26fe2cc0f57af045335c2fb))

## [2.87.3] - 2026-12-28

### Highlights

#### Security

- Security fixes: update as soon as you can.

### Fixed

- **design:** Security fixes: update as soon as you can. ([e2a94abd](https://github.com/Slatebox/slatebox/commit/e2a94abd60942d1a8d0a56585628637ddd8d9657))
- **design:** Security fixes: update as soon as you can. ([7396f105](https://github.com/Slatebox/slatebox/commit/7396f105291f42bf2f5b8aa205f40a01836993ee))
- **design:** Security fixes: update as soon as you can. ([4484abf1](https://github.com/Slatebox/slatebox/commit/4484abf16fd3f82e810159528490c795bbd1a9c8))

## [2.87.2] - 2026-12-28

### Highlights

#### Security

- Security fixes: update as soon as you can.

### Fixed

- **design:** Security fixes: update as soon as you can. ([9346c6dc](https://github.com/Slatebox/slatebox/commit/9346c6dc17315925c4609122419b29242da71a7a))
- **design:** Security fixes: update as soon as you can. ([e4880c2c](https://github.com/Slatebox/slatebox/commit/e4880c2c4651ed5d95aedaec5b47c39f4b425366))

## [2.87.1] - 2026-12-28

### Highlights

#### Security

- Security fixes: update as soon as you can.

### Fixed

- **design:** Security fixes: update as soon as you can. ([25508597](https://github.com/Slatebox/slatebox/commit/25508597774b86dbbc10a06f2565abfe59832d5e))

## [2.87.0] - 2026-12-28

### Highlights

#### Added

- **A teacher can end a class.** On the Classes page, under Students, End this class says what happens now, what is deleted in 30 days,
  and which of your own slates go with it. Your other slates stay yours, and so does a course you made from the class. You type the class's
  name to end it, and it can't be undone.

#### Changed

- **Find a picture shows what you asked for first.** Pictures whose title or subject names it come before ones that only mention it
  somewhere, and paintings, prints and photographs come before objects, unless you ask for an object. Where only a few show it, the
  first page is short, and **More pictures** brings the rest. It counts as a search, and needs an allowance, only when a
  collection has to be asked again. Where The Met has nothing for "dog", it is asked for "dogs".

#### Fixed

- **Polls, ideas, questions from a phone, nicknames and captions keep < and > as you type them.** "If x < 3 and y > 5" lost its
  middle there, and in what was written of a note in votes, files and exports.
- **Ask the room the same question again, and see both rounds side by side.** Everyone answers afresh on their phone, and the reveal draws
  both in the question's own box: first 3 of 8, now 7 of 8. Before, the phones still held the old answers. Press Ask again in the room
  panel, or let your agent ask. After a third round the box shows the last two. If you moved on or closed answers too soon, press Take more answers.
  An agent that opens the question again goes on with answers you have not shown yet, and is told whether a new round started.
- **Search finds CO₂ when you type CO2, and the other way round.** The same goes for m² and m2, on My slates, in projects, the
  library and courses, and for agents. Slates you already have are found by name at once, and by the words inside after their next save.
- **Raised and lowered numbers, such as 3² and H₂O, stay as you write them in polls, courses and imports.**
- **Whoever takes over a class can turn off its shared link.**
- **Leaving a slate right after an undo no longer leaves an empty version in its history.** An empty version that is already in the
  list says that it has no notes in it, and neither a click nor an agent puts it over a slate that has notes any more.
- **What you type in a note is saved when you click straight onto another note.** Clicking the next note, a line or a handle left the
  first note's text field open: its words stood on your own screen only, and neither your team nor an agent got them. They are kept now
  the moment you press anywhere else on the slate, by mouse or by finger, and the press does what it says.
- **Keeping an agent's suggestion never replaces words someone wrote in the note since.** They stay, the rest of the suggestion is kept, and
  the page says so, with the agent's words one press away. The agent reads it too, so it can suggest again. A note or a design's page the
  agent would have removed stays the same way.
- A message on the slate stays its time when you press beside it, also when that press closes an agent's panel. So "Use the agent's words"
  can still be pressed after Keep all.
- **A picture you add from the chat is easy to see.** On an empty slate it stands in the middle, also on a phone. Beside your notes, the
  view goes to it when it's out of sight.
- **Presentations say when picture search is off.** Where you can't search for pictures, **Add images** is gone and a line says why; a
  guest reads that signing in brings them. A picture's credit no longer goes under the player's buttons.
- **When the picture collections don't answer, Ask Slatebox says only that.** It no longer asks you to press a picture that isn't there,
  and on a phone you see why without scrolling.
- **Photos has its icon in the + menu.**

#### Security

- Security fixes: update as soon as you can.

### Added

- **pictures:** The Met is asked in the plural for a word it has nothing for ([f33bbd1f](https://github.com/Slatebox/slatebox/commit/f33bbd1fd0412f4c891ea6554a3da2ecf065d313))
- **classes:** a teacher can end a class ([94de7ba0](https://github.com/Slatebox/slatebox/commit/94de7ba0853a2b2cc20f16e6f79b2962252ccb0a))
- **classes:** a course made from a class stays its teacher's when the class ends ([28ea8c56](https://github.com/Slatebox/slatebox/commit/28ea8c569cac12c745370ec2de252b2d57704d8d))

### Changed

- a class that ends closes its project's link, whoever has the project by now ([fd245b01](https://github.com/Slatebox/slatebox/commit/fd245b01e217404b21e7ef80096f702b006703f6))

### Fixed

- **suggestions:** Keep never replaces words someone wrote in the note since, and says what it left out ([3df664c8](https://github.com/Slatebox/slatebox/commit/3df664c89d2d6756b62ec7c5b8f724d10f3efbc6))
- **suggestions:** a Keep that left words out says so and offers the agent's words; a design's page somebody wrote on stays ([3167140a](https://github.com/Slatebox/slatebox/commit/3167140ab33f681f467dfcad01ef31d74445a2bb))
- **suggestions:** the offer of the agent's words can be pressed after Keep all ([0738a895](https://github.com/Slatebox/slatebox/commit/0738a895b4bf12e70bf69aaed1844a5f7f46cc56))
- **versions:** leaving a slate right after an undo no longer leaves an empty version ([87d903ca](https://github.com/Slatebox/slatebox/commit/87d903ca9d144ced9014fe90f53da3bdd04e1238))
- **pictures:** the first page of a museum search is what shows the thing ([67f72485](https://github.com/Slatebox/slatebox/commit/67f724854b2939fbc5eb88ab3474bf579f8f892b))
- **pictures:** an added picture is seen, students are told, the credit is clear of the bar ([4d14d29f](https://github.com/Slatebox/slatebox/commit/4d14d29f74bf37c27f7ff5b4fb850d8fef492976))
- **pictures:** sketchbook pages go behind finished pictures; fishermen is the plural of fisherman ([6c0d1abe](https://github.com/Slatebox/slatebox/commit/6c0d1abec78146ff0f76aae46f2f247f80996836))
- **pictures:** a picture two museums keep stands once on the first page ([18e77f0e](https://github.com/Slatebox/slatebox/commit/18e77f0ecae16d56829dab13ca1fe0150a7c129d))
- **presentations:** a school team's students are told too that no pictures are added ([b142072d](https://github.com/Slatebox/slatebox/commit/b142072d48aeb67b3ded69bf1be3602a6c4e7479))
- **pictures:** words a title says side by side are what was asked for, a full first page, and a free press where nobody is asked ([e5b3873d](https://github.com/Slatebox/slatebox/commit/e5b3873dbf6556c0780d75f0cf80e9e858a99cad))
- **pictures:** guests read that signing in brings pictures, and "More pictures" needs no allowance where nobody is asked ([7a4d3307](https://github.com/Slatebox/slatebox/commit/7a4d3307ccf1a9e05aeae1084c5056696ba6b500))
- **pictures:** where no pictures came, nothing asks for a press on one, and a phone shows why ([2f135a1a](https://github.com/Slatebox/slatebox/commit/2f135a1accadbb3aea8bb6f923eda5b45d8a50b2))
- **slates:** Security fixes: update as soon as you can. ([3f754a3e](https://github.com/Slatebox/slatebox/commit/3f754a3e01a04bb26a4a609b67206f344847fbcf))
- **classes:** the link of a class that ends stops with it, and the window says that certificates go too ([3b1df0c1](https://github.com/Slatebox/slatebox/commit/3b1df0c1c35951c30c3837a407c6a4ca3aebbf73))
- **classes:** a project that is a colleague's by now keeps its link when a class ends, and the window says so ([52d9bc43](https://github.com/Slatebox/slatebox/commit/52d9bc43f2303f915e51c2a6647f000850fbea0f))
- **classes:** removing a student and disconnecting a roster say that certificates go too ([2485410b](https://github.com/Slatebox/slatebox/commit/2485410bdd6f4a9778c843fce37c82072f373f5c))
- **classes:** the served tool list keeps its words while it is under review ([6f59767a](https://github.com/Slatebox/slatebox/commit/6f59767adf73d8702e32bfca278ef22d1df2dd3a))
- **classes:** turning off a taken-over class's link cancels its unused invitations ([75b495ce](https://github.com/Slatebox/slatebox/commit/75b495ced0e06633d4357e5aa32d75499f3b84fd))
- **classes:** unused invitations to a taken-over class are named and canceled too ([2bdc6f85](https://github.com/Slatebox/slatebox/commit/2bdc6f8586559ad10e6571bd5f58a59f7ff497b0))
- **classes:** buttons say which list, and are heard as they read ([97c79d99](https://github.com/Slatebox/slatebox/commit/97c79d99c3b39db4d8a0d91e30efb112f02425fc))
- **text:** a limit on kept words counts what the checks read ([1aceecb4](https://github.com/Slatebox/slatebox/commit/1aceecb4ee92936002262ea9ee01e858662bb422))
- **text:** long texts keep raised numbers; search compares plain letters ([d1d8e21d](https://github.com/Slatebox/slatebox/commit/d1d8e21d705046c1b15becbcba55a11db9dc94fd))
- **search:** words with ½ or … find themselves again; older slates by name ([327da5c7](https://github.com/Slatebox/slatebox/commit/327da5c7666e6c835e3605d87027dd56f3806b58))
- **search:** a search sorted by name works beside names found directly ([ff7280b1](https://github.com/Slatebox/slatebox/commit/ff7280b1d3c8803f30aa48000683b4d09cc1124e))
- **rooms:** a step too far and back goes on with the same poll ([f8efbb2f](https://github.com/Slatebox/slatebox/commit/f8efbb2f21c51e6851f4933215c0edd1392e8d75))
- **rooms:** a question opened again goes on until its answers were shown ([6dae5c9c](https://github.com/Slatebox/slatebox/commit/6dae5c9cb03a7cdd350148038ff17aaa0b3fddec))
- **text:** words with < and > stay as they were typed ([c3f1a97e](https://github.com/Slatebox/slatebox/commit/c3f1a97ea5bbc20d004de8d9c07ed9357f5f8339))
- **draw:** the drawing page's layout made again; words in notes held as typed ([1ecd9921](https://github.com/Slatebox/slatebox/commit/1ecd99215331e6d4f8f71ebbac4519d972094f74))
- **text:** the two built readers made again; the note says where < and > stay ([e56d86d4](https://github.com/Slatebox/slatebox/commit/e56d86d4afe5c618f5b03bd48588ffe473a3439d))
- **present:** Security fixes: update as soon as you can. ([6f24ca23](https://github.com/Slatebox/slatebox/commit/6f24ca23ab57bae0d9243f437d938596ded8ec6d))
- **present:** Security fixes: update as soon as you can. ([8b6c7c61](https://github.com/Slatebox/slatebox/commit/8b6c7c61321d5bc3baeee1994066671eba7e8b51))
- **present:** Security fixes: update as soon as you can. ([c4e08a9a](https://github.com/Slatebox/slatebox/commit/c4e08a9a28b9e9dd2676fc33383aae261745d3cc))

## [2.86.1] - 2026-12-28

### Highlights

#### Fixed

- **A presentation keeps the steps you changed.** A step you deleted, moved, reworded or timed yourself stays that way when the presentation
  is opened and published again, and so does a copy from the library. Keeping one of Slatebox's suggestions changes only what it names.
- **The presenter's settings show only switches that do something.** "Show Scene Boundaries" and "Show narratives in scenes" are gone where
  a presentation's style or 3D leaves them without effect.

#### Security

- Security fixes: update as soon as you can.

### Changed

- **slates:** the rows' own question stands on a line of its own ([560edf25](https://github.com/Slatebox/slatebox/commit/560edf25a0bb5aa577d591f9150d5be7710e7523))

### Fixed

- **slatebox:** install the signed 2.86.0 image ([4d05cba9](https://github.com/Slatebox/slatebox/commit/4d05cba9931cbcbfd20fa6afb9c1ac1763650dcf))
- **present:** a presentation opens with the steps you changed ([557a1429](https://github.com/Slatebox/slatebox/commit/557a142934b7d956a169a78c334e1ec3980202e3))
- **present:** a suggestion kept in a worn style leaves the steps you changed ([7d1eb21d](https://github.com/Slatebox/slatebox/commit/7d1eb21dcc6ef19a1b002d4517e5e7d781bf0aca))
- **present:** the presenter's settings show no switch that does nothing ([665434b0](https://github.com/Slatebox/slatebox/commit/665434b03ff7c888b43658737cd210584acfcd38))
- **slates:** an agent's saved edits follow the slate's own rule at each edit ([a01e627d](https://github.com/Slatebox/slatebox/commit/a01e627da14964ed25bfde1d7cec739873f58174))
- **agents:** what an agent says at work on a slate follows the slate's own rule ([60c50149](https://github.com/Slatebox/slatebox/commit/60c50149f0add9bf35ffd833ad674fc5169b2c35))
- **learn:** a presentation of a quiz opens unanswered, as its slate does ([203abfbf](https://github.com/Slatebox/slatebox/commit/203abfbfb29d5c9dd1e0e8baf49a4e892a7236c4))
- **learn:** a quiz starts with its answer cards in the order they had ([9d5a1e4f](https://github.com/Slatebox/slatebox/commit/9d5a1e4f53857dd4c69b69a86242ca6822b5fafb))
- **present:** a presentation is handed out the same way at every door ([d8ffa47f](https://github.com/Slatebox/slatebox/commit/d8ffa47f8a03f3aad54ebfe9265fea9c19fef449))
- **present:** a quiz on a line is known by what still waits under it ([38e638ff](https://github.com/Slatebox/slatebox/commit/38e638ff6071837527374cc2f8c9c9b34fe67eea))
- **share:** a slate's picture goes out as the slate itself does ([49d2c89c](https://github.com/Slatebox/slatebox/commit/49d2c89c5e1374f5bd5151944073a8c020aa9a82))
- **present:** a quiz's presentation keeps its drawing and captions for visitors ([5ab0cbd0](https://github.com/Slatebox/slatebox/commit/5ab0cbd08c381e00f0a6ac3daa453405859a420d))
- **slates:** Security fixes: update as soon as you can. ([bfd62c93](https://github.com/Slatebox/slatebox/commit/bfd62c93e55f9c2edd4599e40cdd1729d19b7433))
- **slates:** Security fixes: update as soon as you can. ([2ac90eff](https://github.com/Slatebox/slatebox/commit/2ac90eff6b9c0d6c2111e6b5b6a7b8de6d506ecb))
- **slates:** Security fixes: update as soon as you can. ([c219b657](https://github.com/Slatebox/slatebox/commit/c219b657a57eb39345b9da242e2d180e74a92a96))
- **present:** no suggestion replaces the steps you changed without saying so ([3867a172](https://github.com/Slatebox/slatebox/commit/3867a1722e02924e78629c8bc2b92badcb7c500b))
- **present:** a board's styled deck says that it replaces the steps you changed ([8af29d9f](https://github.com/Slatebox/slatebox/commit/8af29d9fe95cc627153373141433ee24e6a65bb2))

## [2.86.0] - 2026-12-28

### Highlights

#### Changed

- **A deleted student's certificates are deleted too.** When a school deletes a student's account, the course certificates and badges the
  student earned go with it. The certificate's check link then says only that it no longer exists, and anyone who checks a downloaded badge
  is told that it was revoked. Certificates of accounts deleted before this release stay. The student privacy page and the draft school
  agreement say so.
- **Where a school allows it, students 13 and older can move their certificates to their own account** before their class account is
  deleted. They start in their own account and confirm in the class account, which names where the certificates go. The school's report says
  only that they moved. A moved certificate is deleted when its holder deletes that account. Schools turn this on in the roster's settings;
  it is off at first.
- **A teacher's own class lists end with the teacher's account.** When nobody else runs them, their students can no longer sign in, and
  their class accounts are deleted 30 days later. Before a teacher deletes their account, Slatebox says so. Lists a school's roster made,
  and lists a colleague also runs, stay.
- **Before a student is deleted, Slatebox says that their slates go for everyone,** also the notes classmates added, and how many there are.
- **self-host:** once no company directory is connected any more, an administrator can turn an account on again in Admin.

#### Fixed

- **A shared quiz can be taken.** Somebody who opens its link reads the questions, turns them, and answers after one press, without an
  account. Before, the page showed a server's message instead. On a class's slate it says "Sign in to answer."
- **Presenting a quiz shows its questions,** one step each, with its own answers under it, also in a published presentation and in a PDF or
  PowerPoint file. Before, the answer cards of every question lay together and no question was on the screen.
- **On a phone, nothing lies over a quiz's question,** and the question is the heading of its board.
- Security fixes: update as soon as you can.
- **A timeline from the library arrives with its events on the line.** Readers and their copies got them all beside it.
- **A new note no longer lands under the question of a quiz** at the top of the slate.
- **One request can change a board's rule and its cards.** "Let Doing hold four and move Search there" was refused at Keep. The rules
  change first, then the cards move by the new rules, in one save and one undo. If either half is not possible, nothing is saved and the
  board says which half.
- **You can undo a card's move, whatever else changed since.** On a board whose cards move one column at a time, a card moved to Won't do
  could not be brought back once another card had been renamed. Undo puts it back where you took it from, unless somebody else has moved it.
  An undo that is not possible now says why and stays there for later, and the next press takes the step before it.
- **An undo on a board says when you're offline.** It used to wait without a word. Now it tells you, and the move stays there to undo when
  you're back.
- **Someone whose account is turned off reads that when they sign in with the right password,** instead of that the password is wrong.
- **A team's owner linked to its single sign-on can sign in with their passkey,** as with their password.
- **Back from a company's sign-on that no longer exists, the sign-in page says so.**
- **self-host: say what you need on the New slate page and the agent talks it through with you first,** as on Slatebox Cloud. It was off
  on self-hosted servers unless you knew a setting no guide named. Now it is on wherever the server has a model for it. A key added in
  Admin counts without a restart, and `SLATEBOX_START_TEXT_TALK=off` turns it off.
- **Where your team turned the agent off, what you type on the New slate page builds a board.** It opened a talk that refused to answer.
- **A slate embedded in another site shows all of it.** A board could lose its title and its last columns at the edges of the frame, with
  no way to reach them. Now everything is in the frame, clear of the Made with Slatebox mark. Where the words would get too small to
  read, the slate starts at its top left corner and you scroll or drag to see the rest; at its edge the page around it scrolls on.
- **An embedded slate is never an empty frame while it opens.** "Opening your slate…" stays until the first note is there. If the slate
  can't open, the frame says so and offers Try again.
- **A team that is being deleted takes nobody in,** whichever way they come: company sign-on, a company directory, a class list or class
  code, a learning system, a request to join, or a team that is moved in.
- **A note from an older slate keeps its slanted or upright gradient in files too.** A PowerPoint file and a PDF or
  picture an agent makes showed it from left to right, or lost it. Now they show what the slate shows. The first picture of a
  public slate shows such a note in its first color until the slate is there.
- **A picture or a PDF of an older slate no longer has a black background.** When the slate's own background was saved as such a
  gradient, the slate is white, but its picture and its PDF came out black, and a presentation of it stood on the dark page behind
  it. They are white now, like the slate.
- **In a quiz, two answers with the same words count the same.** When a question had two cards that read alike and belong in different
  columns, it could be graded wrong although each column had the right card.

#### Security

- Security fixes: update as soon as you can.

### Added

- **start:** a new slate is talked through on every server whose agent can, unless it is turned off ([6f81d896](https://github.com/Slatebox/slatebox/commit/6f81d89693e6a74afcfa5097ec126fb99fb15be3))
- **classes:** a teacher's own class lists end with the teacher's account ([2148fcce](https://github.com/Slatebox/slatebox/commit/2148fcce53fa492df23a90d3e81f74309367d8c4))
- **admin:** a self-hosted server's administrator can turn an account on again once no directory is connected ([abc0d1a5](https://github.com/Slatebox/slatebox/commit/abc0d1a5fb7637dbe852c95911de20c6ee183ca2))
- **classes:** before a student is deleted, the page says that their slates go for everyone ([c9dad70f](https://github.com/Slatebox/slatebox/commit/c9dad70fbdf5279074e9ec3bef8c5bcb34cc7922))
- **learn:** a deleted student's certificates go too, unless they moved them to their own account ([c129a338](https://github.com/Slatebox/slatebox/commit/c129a33849c954087374e88a260ccad8a819bcbd))
- **roster:** a list that ended is asked about once more before anything of it is deleted ([991b73a2](https://github.com/Slatebox/slatebox/commit/991b73a27e16924a391ea2add573657861274060))

### Fixed

- **slatebox:** install the signed 2.85.1 image ([c9db382c](https://github.com/Slatebox/slatebox/commit/c9db382c342e41463a0c2ee382f37fb94edc738d))
- **boards:** a person's move of a card can be undone after other changes, past the rules for moving forward ([d4e8fe71](https://github.com/Slatebox/slatebox/commit/d4e8fe7127eff17f596b8b1fa45211734d6f21eb))
- **start:** a team whose agent policy blocks the talk gets a board from its words, never a talk that refuses ([53eb2088](https://github.com/Slatebox/slatebox/commit/53eb208803f4f0a0fbc2b1815a9f3116884830e2))
- **boards:** one kept change may hold a rule and cards: the rules first, the cards judged by them ([c5f36ae7](https://github.com/Slatebox/slatebox/commit/c5f36ae7e4155409dca1a319685af31153e81957))
- **quiz:** a shared quiz can be read and answered by whoever opens its link ([07058eca](https://github.com/Slatebox/slatebox/commit/07058ecab349dd889e03cf4fdd8d97cde653a03d))
- **present:** a quiz is presented one question at a time ([79d228c4](https://github.com/Slatebox/slatebox/commit/79d228c4c742b634435e8c1b6556197864e97a30))
- **pictures:** the same words on a copy as wherever a slate cannot be told ([e10ee699](https://github.com/Slatebox/slatebox/commit/e10ee6993e340ebe6d9254eed238be45508ca37d))
- **teams:** every way into a team is written only while the team stands ([675b1d4f](https://github.com/Slatebox/slatebox/commit/675b1d4f4bc42db0d48eb0d39c258cb0532966b1))
- **teams:** a refused move or invitation leaves everything as it was ([c233978b](https://github.com/Slatebox/slatebox/commit/c233978bd76e0788854854fa186fe8e0602f8174))
- **teams:** an accepted invitation is finished before it reads as finished ([25ba4bf0](https://github.com/Slatebox/slatebox/commit/25ba4bf0e0437d9dfb5a2432b3236cfc4716427b))
- **quiz:** a visitor is offered to answer whichever board the quiz is, and hears nothing of a sign-in that ran out ([f24e0180](https://github.com/Slatebox/slatebox/commit/f24e018057ce0532b58b90c728f28ac80aed03ef))
- **present:** the presenter is handed where a slate's boards stand ([d999e4ca](https://github.com/Slatebox/slatebox/commit/d999e4ca4842be456c38547d76017552e586772c))
- **boards:** an undo of a card's move says when the page is offline, and the move stays there to undo ([a9564a86](https://github.com/Slatebox/slatebox/commit/a9564a86fd5ea6a0c99da3fed71e184d6d83ffdf))
- **sign-in:** the sign-in page says that an account is turned off or its company's sign-on is gone, and a team's owner can use their passkey ([f4e3ff16](https://github.com/Slatebox/slatebox/commit/f4e3ff16bbc2f70d4806b734668f02c898f228e0))
- **sign-in:** an account with certificates or class lists is never offered as an empty one to remove ([2daf1da3](https://github.com/Slatebox/slatebox/commit/2daf1da36fadedac9071398ead584e8ebbfb2c5d))
- **admin:** an account is turned on again only while its team stands ([2c083b36](https://github.com/Slatebox/slatebox/commit/2c083b3695a9ea2e6208a2761184c839111f9a7d))
- **quiz:** a shared quiz opens as every quiz does ([4f462fc9](https://github.com/Slatebox/slatebox/commit/4f462fc92617f81885268ec967e4dd9872c58cd4))
- **quiz:** the grading says why, the board does not ([2f2fbd03](https://github.com/Slatebox/slatebox/commit/2f2fbd03c1f9c466842532d511c2cd8303faffdf))
- **copy:** who a quiz keeps its explanations for, said as it is ([61010dfc](https://github.com/Slatebox/slatebox/commit/61010dfc1bf41768d4c2354c4d29fa15e83ef1aa))
- **quiz:** a question on a line opens as every quiz does ([50ea852d](https://github.com/Slatebox/slatebox/commit/50ea852d785a6ff1833fd3211a24068a9b8e889c))
- **library:** a timeline keeps its events on the line ([6b11e378](https://github.com/Slatebox/slatebox/commit/6b11e37811d90da5bec4c1c84def317d03db8f37))
- **quiz:** a shared quiz opens as every quiz does, note kept back or not ([da084542](https://github.com/Slatebox/slatebox/commit/da0845424217dea9697b5a11035ec46d3f2c4882))
- **embed:** a slate in another site's frame shows all of it, or scrolls ([a4b9a287](https://github.com/Slatebox/slatebox/commit/a4b9a287d7d5fef9d83c16212ff4278d0c46803c))
- **embed:** the opening line stays until the first note can be seen ([199fa533](https://github.com/Slatebox/slatebox/commit/199fa5333fcad8f8d3ae04f24dc16f92c70663a1))
- **embed:** a slate taller than its frame is in place from its first note ([21e47fd2](https://github.com/Slatebox/slatebox/commit/21e47fd2ce0b84363e27dffbca7b7c3864294e79))
- **embed:** an opening line that breaks never takes the embedded slate with it ([881b456e](https://github.com/Slatebox/slatebox/commit/881b456e47005bb2af718252dafff7ebe7232898))
- **export:** an older gradient keeps its angle and colors in files, pictures and the first view ([1e881088](https://github.com/Slatebox/slatebox/commit/1e881088bb0902aa7ed24d0df254c7080f759571))
- **export:** an older slate's background is white in its picture, its PDF and its presentation, not black ([c0e4a2a8](https://github.com/Slatebox/slatebox/commit/c0e4a2a897b830576cc88f629a29b618959dd462))
- **classes:** a list that goes on after all has its students in the team and their classes again ([bce027e2](https://github.com/Slatebox/slatebox/commit/bce027e22ebe573e5522d207e7134c168d16d1e4))
- **learn:** a new quiz names its answer chips by their words ([126921fa](https://github.com/Slatebox/slatebox/commit/126921fabbfc94e3c20fe562102122ba8ddfb6a9))
- **learn:** two answer chips of the same words are numbered by lot ([548ceb56](https://github.com/Slatebox/slatebox/commit/548ceb5600a14e4ae1de0ce59cf2a4e92ebeb2e6))
- **learn:** numbered and dated chips lie in the tray in no order ([ec279a3a](https://github.com/Slatebox/slatebox/commit/ec279a3a8da355ee87960c2a8cda62d78370d20c))
- **learn:** a course keeps the tray it was compiled with, and the chip tests ask what they mean ([ba65215f](https://github.com/Slatebox/slatebox/commit/ba65215f2127b68fade0bdcb3adcbc5da5fbd2f3))
- **learn:** a course stored earlier still travels as a package, and two chips of the same words count alike ([b5eb8f78](https://github.com/Slatebox/slatebox/commit/b5eb8f788722837cd711feab80458acc67c91ac8))
- **slates:** the boards' reader is brought in once ([08337925](https://github.com/Slatebox/slatebox/commit/083379255ef8b8e1eff7506af623fa4dcfefb132))
- **quiz:** a slate with two quizzes asks its editor the question of the one in view ([b72ef02c](https://github.com/Slatebox/slatebox/commit/b72ef02c800e4bfa47c2582c9acba28188e947e3))
- **embed:** a slate whose notes name no size is laid once, and the opening line goes with the first note ([6c1c484b](https://github.com/Slatebox/slatebox/commit/6c1c484bca4be900dd1508b14d4283aa5e1fca4f))
- **quiz:** the question over the slate has its guard, as it had ([cc275df9](https://github.com/Slatebox/slatebox/commit/cc275df9f090a868fe27b2d69c5378d4a6cdc4f3))
- **slates:** Security fixes: update as soon as you can. ([0f53b817](https://github.com/Slatebox/slatebox/commit/0f53b817cef8c58f40bb20f90ce9ed24e28d54b5))
- **chat:** Security fixes: update as soon as you can. ([d37e1a7c](https://github.com/Slatebox/slatebox/commit/d37e1a7cffdc6ae414b55b00aaac8b22064db9da))

## [2.85.1] - 2026-12-28

### Highlights

#### Security

- Security fixes: update as soon as you can.

### Fixed

- **server:** upgrade requests go to the listener they belong to ([28a3f2c7](https://github.com/Slatebox/slatebox/commit/28a3f2c796ead6a5e6b8570e1b2a899527009546))

## [2.85.0] - 2026-12-28

### Highlights

#### Changed

- **Glass, metal, glossy and glowing notes show in 3D right away.** A surface you choose under **Surface** changes the note in 3D as soon
  as you choose it, on a computer and on a phone. Before, it showed only when you presented. You see through glass, and its words stay
  readable, also when you present. GLB and USDZ files keep the surface; files to print or cut are the same as before. The list under
  **Shape** now says which shapes show only when presenting, and on a phone the note you choose moves up from under its card.

#### Fixed

- **A design with several pages keeps a clean slate name when you change a name on it.** Changing "Wren" to "Wren & Otis" in Ask Slatebox
  put the new words into the slate's name once for every page. Now they go in once, and Undo takes them out again.

### Fixed

- **3d:** the 3D card shows glass, metal, glossy and glowing notes, and names the shapes for presenting ([0d45594c](https://github.com/Slatebox/slatebox/commit/0d45594c67563a723b37b2e3189efb4f03b0e87c))
- **design:** a changed name goes into the slate's name once, not once a page ([8c35100a](https://github.com/Slatebox/slatebox/commit/8c35100a6e7f5edf64026b92948a4d317e042fbb))

## [2.84.1] - 2026-12-27

### Highlights

#### Changed

- **Notes removed by mistake can be put back.** When all or most of a slate's notes are removed at once, they stay in Versions
  for three days. The slate's owner and its project's managers can put them back; whatever is on the slate now, a board too,
  stays as it is. On class slates, only the teacher can bring them back.
- **An earlier version no longer brings back what was removed on purpose.** That's answers people sent from their phones, and the
  bubble of a comment that was taken back. Answers that are on the slate when you restore a version stay.

#### Security

- Security fixes: update as soon as you can.

### Fixed

- **slatebox:** install the signed 2.83.2 image ([36e029c1](https://github.com/Slatebox/slatebox/commit/36e029c19c3b081075513d788e9b62b9990bd5e9))

## [2.84.0] - 2026-12-27

### Highlights

#### Security

- Security fixes: update as soon as you can.

#### Added

- **A photo in a shape.** Press a photo on a page, then Crop: put it in a circle, an arch or a heart, give it rounded corners or torn
  edges, or go back to straight ones. While you crop, Straighten turns the photo in its frame and Mirror flips it, on a phone too.
  "Put the photo in a circle", "mirror it" and "straighten it a little" do the same in the chat. One Undo takes each back, also
  when you do them right after one another. Swap the photo for another, and its shape and its mirror stay.
- **Cut out a photo, on a server that has the files for it** (`docs/cut-out.md`). Press **Cut out** above a photo, or say "Remove the
  background from this photo". The background goes, and you tidy the edge with a brush. One undo, or Put the original back, brings the
  photo back. It all happens in your browser: the photo is sent nowhere to be cut out. The first time, it says how much it downloads
  before it starts. Anyone who can open the slate can still find the original photo, and the card says so. Both go along when the
  team moves to another server.
  A self-hosted server names the folder of those files with `SLATEBOX_CUTOUT_DIR`.
- **Slates that a move to Slatebox Cloud left out can be sent again.** On your own server, open On Slatebox Cloud, tick them and send:
  they arrive in the same team with their versions, comments and presentations. If your team moved earlier and something stayed
  behind, the administrator who moved it is told once, in the app.

#### Changed

- **Swap shows choices beside the drawing you have.** A press on Swap used to ask for another drawing without a word about it.
  It now opens a panel: the drawing on the page beside what it could be, at the same size, with drawings of ours ready at once, a
  photo of yours, or three new ones for what you say. A choice shows on the page before you decide, one Undo takes it back, and a
  new drawing that looks almost like the old one is never offered. Nothing is drawn until you ask, and a canceled one costs nothing.
  "Swap it for another", said about a photo, replaces that photo now; it used to add one more on top.
- **Before and After, beside Keep.** When the agent proposes a change to what is on a slate, the canvas shows it in place, one switch
  shows the slate as it was, and a line or two say what changes.
- **A presentation gets pictures only when you ask for them.** An agent could look for photos, or make some, for steps nobody wanted a
  picture on. Now it does so when you say it, such as "add photos to steps 2 to 5", and "no pictures" always holds.
- **Taking back a synced or imported diagram gives back everything.** An agent can undo its own diagram import in one step, and every note
  and line a sync removed returns exactly as it was, however unusual its size, font or color. What somebody changed since stays theirs, and
  is listed. A note or line somebody deleted since stays deleted, however often the agent undoes and redoes. An agent's edit with very large
  drawings is saved but can't be taken back this way: undo says so, and leaves older edits alone.
- **An agent's undo takes back the last edit it made to the canvas, never two at once.** When that edit has nothing left to take back, the
  agent is told so and nothing changes. The edit before it goes only when the agent asks again. (A board an agent added has its own undo.)
- **A synced diagram says when a locked note stayed.** It is never changed or removed, and when the diagram drops it, its lines stay too. A
  new line that starts at a locked note is not drawn, and the answer says so. A sync changes only the line the diagram names, not another
  between the same two notes.

#### Fixed

- **On a narrow phone the 3D button is whole on a slate with a design.** The picture of who is here covered its left side.
- **A design still plays page by page while people join by phone.** With a room open, Present went through its small steps, the join
  card among them. Now the card comes first, by itself, and then each page once.
- **The room's code no longer covers the presenter's bar.** It stands above the bar, on a phone too.
- **The version you present is the one that is saved and published.** When a new version was made just as you opened Present, or you
  picked another one right after publishing, the version before could come back by itself, and Publish then published that one.
- **A note you add never lands on another one.** On a phone the tenth note hid the ninth. Now a new note takes the nearest clear place, and
  where the screen is full the view moves just far enough to show it.
- **A note changed to Line and then to another shape gets its own border and shadow back.** It kept the line's gray border.
- **One thing at a time while you change a photo or a drawing.** "2 people worked on this together" and the question what a new photo
  shows wait while you crop, swap, cut out or have a dialog open, and come back afterwards, with what you had typed.
- **On a phone, cropping has the foot of the screen to itself,** with one Done. On a phone held sideways, Swap keeps its two pictures in
  sight, the zoom buttons sit in the corner, and Ask Slatebox has room for the conversation.
- **Swap says Before and New, then Before and Now.** What was on the page used to be called "Now" until you chose.
- **Buttons of the design tools are called what they show,** so "press Cancel" works by voice.
- **Ask Slatebox stays closed when you reload a slate on which you closed it.**
- **Every quiz on a slate can be taken.** On a slate with two quizzes a visitor could answer and hand in the first one only, and its
  buttons stood over the second too. Each quiz now has its own answers and result, and the strip over the slate belongs to the
  quiz in view, with that quiz's name and question.
- **After a team is moved or imported, a link from one of its slates to another opens that slate on the new server.** It pointed to the
  old server, at an address that isn't there. In teams that moved earlier, such a link in a note opens the right slate too. Links with
  a key from the Share window still open the old server; the report says how many there are.
- **Ask for a cloud, a cross, a speech bubble or a two-way arrow and you get it.** An agent could name only some of the shapes the shape
  menu has: "make it a cloud" was refused, or changed nothing. The menu's names work now too, such as rhombus and right arrow.
  In Ask Slatebox these shapes are as tall as their words need.
- **Google Drive's sign-in broken off half way no longer ends Google Classroom.** Both stand on one permission at Google. When Drive's box is
  left empty, Classroom and a Drive connected earlier go on working.
- **A Gamma presentation whose making was cut short by a restart says so.** Its card and its note said "Making it..." forever. Now they
  say that Slatebox stopped checking, and where to look for it.
- **A Gamma presentation still being made is no longer called done.** The list on Gamma's chip, and the card in the menu it was started
  from, said "Done" as soon as you approved it. They now say that it is being made, or that Slatebox stopped waiting, and why.
- **The first diagram link opened after an update is as quick to edit as the ones after it.** The server stopped for about 3 seconds to
  find and pack the canvas's code. The image has it packed already.
- **A font that can't be loaded is named.** The canvas says which one, and which font its words are shown in, for example "Poppins could not
  be loaded, so its words are shown in Arial." The note keeps the font it was given.
- **An invitation to a team that is being deleted.** If you accept it in that very moment, Slatebox now says that the invitation is no
  longer open. Before, you could end up in a team that was gone; whoever did is taken out of it by itself, and their slates stay as they are.

### Added

- **design:** Swap shows choices beside what is there, and every change that waits can be looked at before and after ([6c0f4abe](https://github.com/Slatebox/slatebox/commit/6c0f4abe97c4dd9e337ae34bb32f26084eea357c))
- **design:** a photo in a circle, an arch, a heart, rounded or torn, straightened and mirrored, by hand, by chat and for agents ([c4916fc5](https://github.com/Slatebox/slatebox/commit/c4916fc58acd3b5403f7d518be29a623d3ee1170))
- **cutout:** cut the background out of a photo, by hand, by chat and for agents ([1da6c57f](https://github.com/Slatebox/slatebox/commit/1da6c57f4f31055f608b993bb594a969bab0369e))
- **selfhost-move:** slates that were left out of a move can be sent again ([ad65a06d](https://github.com/Slatebox/slatebox/commit/ad65a06d2c3b930e2f01a6967175ce2f61c9606d))
- **canvas:** a font that cannot be loaded is named, with the font its words are shown in ([762ddf92](https://github.com/Slatebox/slatebox/commit/762ddf92668152d6adf0cb2404f43e4abb324750))

### Changed

- **roster:** a joined account's comments are found by their index ([48de3f3a](https://github.com/Slatebox/slatebox/commit/48de3f3ae5248126e7551ce3d29e94988f9ecf4f))
- **start:** how links are read and the studio's rules load with the parts that use them ([71a2113f](https://github.com/Slatebox/slatebox/commit/71a2113fa07af1bcc8a569184488044eb32f523b))
- **start:** one reconnect pace instead of two copies of it ([e1bf3433](https://github.com/Slatebox/slatebox/commit/e1bf3433dbe49698d6ae80907e6d800e3ca759bb))

### Fixed

- **design:** a small page checks the shape a photo wears before it draws it ([c7f9decd](https://github.com/Slatebox/slatebox/commit/c7f9decd4ced124fe8e5e6ccfcdd37ac325ca4d3))
- **cutout:** "from this photo" is read as the selected photo, and the method stands in the coverage tables ([d26a4900](https://github.com/Slatebox/slatebox/commit/d26a49006cf1c41dc5110ae78fc8216ee8b14858))
- **design:** the Swap panel leaves the drawing in sight, and the keyboard with it ([7f536adc](https://github.com/Slatebox/slatebox/commit/7f536adc6a2d9c762363553f2b0cd656e10fa3d8))
- **cutout:** a note a board or a recipe keeps is left alone, a finished cut-out is not lost to Escape, and what else was asked for is said ([e5a87742](https://github.com/Slatebox/slatebox/commit/e5a8774215ffd695926137ee2dac9b434bfc2b94))
- **design:** a photo in a circle is offered Mirror, not the circle again ([830dd4e5](https://github.com/Slatebox/slatebox/commit/830dd4e5565a15cdcc2632709b37461e75710e95))
- **design:** a phone's bar goes on with the crop it opened ([d97a4154](https://github.com/Slatebox/slatebox/commit/d97a41543261e5f14c89ad468dc49eef60091816))
- **design:** a photo swapped for another stays mirrored ([47143012](https://github.com/Slatebox/slatebox/commit/47143012abfa75756f6ebab3dd2a3d6d91d0544f))
- **design:** "swap it for another" said about a photo replaces that photo ([4b350209](https://github.com/Slatebox/slatebox/commit/4b35020942be724f85afbe7b027e19b31c05e9d2))
- **design:** Cancel takes back a kept turn, shapes on a phone keep the photo's size, and a shape is only ever a photo's ([52fce2c6](https://github.com/Slatebox/slatebox/commit/52fce2c6ce4c8a538bd4ac25419fb7f84066d406))
- **tests:** a folder made with an awaited mkdtemp is a temporary one, so a test that lists it is not chosen for every change ([c9a10b29](https://github.com/Slatebox/slatebox/commit/c9a10b29d44dd6818d62067cc469aad1d0b7b2d4))
- **tests:** the cut-out card test compares a boolean, not a page element ([3c74082d](https://github.com/Slatebox/slatebox/commit/3c74082d7ba3f0e54c6911061b175101ae30da8f))
- **self-host:** the image takes the folder for cutting out a photo, and the guide says where its files come from ([f81c4143](https://github.com/Slatebox/slatebox/commit/f81c41432b15eaf80d539aad4d51078e971b1cc9))
- **cutout:** a file the server may not read counts as missing, and the log names it and why ([06876da3](https://github.com/Slatebox/slatebox/commit/06876da3ef04bca92f35375998393144a279c76d))
- **cutout:** a folder the server may not enter is named as not readable, not as missing ([988a9a2c](https://github.com/Slatebox/slatebox/commit/988a9a2c441b88a567b1dbef6398339af8a86b2c))
- **designs:** the check promises agents no ready change, since none is handed back ([c9f6f8ba](https://github.com/Slatebox/slatebox/commit/c9f6f8baa929e2057d982647da7b3c9c8445aefd))
- **studio:** Escape in a photo's crop puts a shape chosen meanwhile back, as Cancel does ([4331d788](https://github.com/Slatebox/slatebox/commit/4331d7882d4ce36622cc0012e58a7b0d46010ea7))
- **studio:** Escape reaches the crop's bar, and Cancel takes back only what its shapes changed ([cca68cb3](https://github.com/Slatebox/slatebox/commit/cca68cb39b86bf750dbb064b6dccb6fabe06a57f))
- **design:** Swap's Now is what is there now, also when somebody else changes the drawing meanwhile ([852933d0](https://github.com/Slatebox/slatebox/commit/852933d06b1e9e45444ceb6de372fe4e71830194))
- **design:** a near copy is known on a ground of its own, smaller, larger or turned a little ([d434a1be](https://github.com/Slatebox/slatebox/commit/d434a1be714533328c36080dd4ce338a407a11b4))
- **studio:** a teammate's move before or between shapes stays when the crop is cancelled ([ae7c1542](https://github.com/Slatebox/slatebox/commit/ae7c154200c25314e18cc2815e51075aaf87fff9))
- **studio:** read the photo's place x first, as every reader does ([ddb3483d](https://github.com/Slatebox/slatebox/commit/ddb3483dc40eb392ef7e29c194f51d5ba7eb9d7c))
- **tests:** the suites no longer name two test files the release before removed ([f9e80633](https://github.com/Slatebox/slatebox/commit/f9e80633c291b2a9e5b63ddb723f315eda161fea))
- **sound:** a landing is heard after the first picture that shows it ([7e1e4564](https://github.com/Slatebox/slatebox/commit/7e1e4564a8a72f3f069fa306426d49002a001bfe))
- **team-export:** a cut-out photo moves with the photo it was made from ([c6b27c6a](https://github.com/Slatebox/slatebox/commit/c6b27c6a6e45949bb57badabbb164f99578e8668))
- **team-import:** a link between two slates of a team opens on the server they are on now ([56df29b5](https://github.com/Slatebox/slatebox/commit/56df29b54339ee4646e44ace59da7497da7a1558))
- **removal:** a team or an account that ends takes along what an import kept of slates that never came ([3d3c631b](https://github.com/Slatebox/slatebox/commit/3d3c631b49b5cc61cccf73ac2c9ed9f0552e2e2b))
- **team-import:** every form of a slate's address is read, and rows without a slate go with their team or account ([23661e10](https://github.com/Slatebox/slatebox/commit/23661e10e61a40a098fa8ab3f38aae8ac762141c))
- **selfhost-move:** slates are sent again only from the team that moved, into the team it became ([73887e5a](https://github.com/Slatebox/slatebox/commit/73887e5a1e30dc8826ed1c795fb7bc33ba980258))
- **team-import:** a library item doesn't name a slate that was left out as the one it was made from ([7d0eba64](https://github.com/Slatebox/slatebox/commit/7d0eba64e54d4d65e298072f89bcd2c6a23c89cb))
- **team-import:** links are put back in short turns, and links with a key are counted ([eea825b1](https://github.com/Slatebox/slatebox/commit/eea825b11803dcaab824f41445986e7bfceb1030))
- **team-import:** a link between slates of a team that moved earlier opens the slate here ([dc48b4f8](https://github.com/Slatebox/slatebox/commit/dc48b4f86afc3a51ec0d7935125dbdd1799844cb))
- **team-import:** a copy of an imported presentation stays when its team goes ([bfe87a23](https://github.com/Slatebox/slatebox/commit/bfe87a234b3bbd936415dc867847ecb121439eb8))
- **slate:** a tab closed before its link is answered is left closed ([5d0c7324](https://github.com/Slatebox/slatebox/commit/5d0c73241dd8e2a4b133b34e33792f80a0b4b508))
- **team-import:** a picture named with more after its address is the one that came ([411642a3](https://github.com/Slatebox/slatebox/commit/411642a3db2e67ba4e0b9dcbfdb67df89a1a8ff7))
- **classroom:** outside apps on class slates go by who teaches the class and whom its list names ([ff07d483](https://github.com/Slatebox/slatebox/commit/ff07d4835f5ae150eb9fd792981539eb14abc1a1))
- **undo:** an agent takes back a diagram sync or import, and everything comes back as it was stored ([e48a283c](https://github.com/Slatebox/slatebox/commit/e48a283cd7827717f29e2f8f8b84996344781bb2))
- **google:** a Drive sign-in that is not kept leaves Google Classroom's alone ([e4c47af0](https://github.com/Slatebox/slatebox/commit/e4c47af0e02d2ede07cf28a453149a3ea651fb58))
- **gamma:** a wait lost to a restart says it stopped waiting, never "Making it..." forever ([82ea63c2](https://github.com/Slatebox/slatebox/commit/82ea63c2e38b7c2b840bacaa46960bbcf4ce3074))
- **draw:** the canvas's code for a diagram link is packed when the image is built ([065914be](https://github.com/Slatebox/slatebox/commit/065914bea2fa5634cfb5d34f3d96e5a2cd439fc4))
- **ai:** take out the calls to the first AI flow's functions, which are gone ([02824486](https://github.com/Slatebox/slatebox/commit/02824486456fa91aa10fd21ab47771d742f382de))
- **edit:** an agent that names a shape of the shape menu gets that shape ([0446f965](https://github.com/Slatebox/slatebox/commit/0446f965e58c4c35b3a0e3fb97ce183c1cfc64a6))
- **chat:** Ask Slatebox knows the cloud, the cross, the speech bubble and the two-way arrow, and they fit their words ([c55bc823](https://github.com/Slatebox/slatebox/commit/c55bc8235e3984e94f3a64d0dc889c532ad29d77))
- **learn:** on a slate of several boards the strip asks what the quiz in view asks ([bed58c29](https://github.com/Slatebox/slatebox/commit/bed58c292188173123b3710243d6711c62255428))
- **present:** a presentation pulls in searched or generated pictures only when somebody asks ([965879ba](https://github.com/Slatebox/slatebox/commit/965879baf40c73bb4eeb66291b47e20a95cfc1cd))
- **teams:** accepting an invitation and deleting its team exclude each other ([679b2b35](https://github.com/Slatebox/slatebox/commit/679b2b35fe8f3b2068a702db69db2814fb656da2))
- **agents:** a change still being made, or no longer waited for, is not called done ([5b8c9f5b](https://github.com/Slatebox/slatebox/commit/5b8c9f5b64d66882926b0cb1ba975b843be4dc4e))
- **places:** a finished card speaks of a new tab only when this page opened one ([4d0693bd](https://github.com/Slatebox/slatebox/commit/4d0693bd99bbd84a5b3da0030f23ae6de0f91d91))
- **agents:** a change still being made says so in words ([1fb449b1](https://github.com/Slatebox/slatebox/commit/1fb449b1dffc7a03ca50e3d3246840a86a7f6b23))
- **teams:** the job for deleted teams looks at withdrawn invitations too ([f698f2ac](https://github.com/Slatebox/slatebox/commit/f698f2ac4556e617dbce26e4b24ca6614910f5c5))
- **phone:** the 3D button is whole beside who is here on a slate with a design ([5871282e](https://github.com/Slatebox/slatebox/commit/5871282e07af1be676f911a058b25d2f598f130d))
- **present:** a design with a room plays its pages, and the room's code is clear of the bar ([3d010493](https://github.com/Slatebox/slatebox/commit/3d0104939cf9ec1518b10fa023a43fd246bb4067))
- **present:** a presentation plays on when a room opens or ends on its first pages ([a9ab648d](https://github.com/Slatebox/slatebox/commit/a9ab648d5f2c60ac939eb5e396ed5dd280b3363b))
- **present:** a join card somebody asks for stays on the screen until they go on ([51fbd8d1](https://github.com/Slatebox/slatebox/commit/51fbd8d1d355acdf440a8e22f6175aced2d2d7a0))
- **present:** the version on the screen stays, however late the list of versions arrives ([7e107ce7](https://github.com/Slatebox/slatebox/commit/7e107ce76169902bc961a50ca13b0138fa7b2577))
- **canvas:** an added note never lands on another, the view follows it, and a former Line gets its own border back ([6f6d7a35](https://github.com/Slatebox/slatebox/commit/6f6d7a35fe80be00b7554043411a8499bee13816))
- **classroom:** a slate remembers which class its students' words are from, and only that class's teacher counts as their teacher ([f13f0c11](https://github.com/Slatebox/slatebox/commit/f13f0c11aa4cbe3f78bbb2e972f33cc40ec06484))
- **classes:** a team that starts to hold classes keeps what was on its slates apart ([7117193b](https://github.com/Slatebox/slatebox/commit/7117193bf799fe58f424342e1ce8a54d151e849c))
- **studio:** a photo cut out and swapped at once goes back one step at a time ([218ecbca](https://github.com/Slatebox/slatebox/commit/218ecbcaa5b3ec49f6d56c22a10414f4070c6cfa))
- **studio:** a photo's shape is worked out from the place the photo is stored at ([3b3cd12d](https://github.com/Slatebox/slatebox/commit/3b3cd12d2ee364d99dbdf53ae36a6370bbeca7e1))
- **design:** Swap says Before and New, then Before and Now; the photo's way back says what it does ([c91792dc](https://github.com/Slatebox/slatebox/commit/c91792dc60799b40231ab8c5f777e8c5108cfb75))
- **design:** every button of the design tools is called what it shows ([b3e41599](https://github.com/Slatebox/slatebox/commit/b3e41599f8a291c27eabbd52bdcc3d6368b577db))
- **design:** one thing at a time while a photo or a drawing is changed ([95347975](https://github.com/Slatebox/slatebox/commit/95347975155761f4db6a0c9af353507fc26cd0fb))
- **design:** a phone held on its side has its zoom in the corner, Swap's two sides in sight and room for the conversation ([962cff23](https://github.com/Slatebox/slatebox/commit/962cff23c5c74206d66fd362c1112e2adf4af20a))
- **canvas:** Ask Slatebox that was closed stays closed after a reload ([24355852](https://github.com/Slatebox/slatebox/commit/24355852029d237c00f16227c4e9f0a937554351))
- **studio:** what follows a shape, a cut-out or a swap at once is a step of its own ([6187dac7](https://github.com/Slatebox/slatebox/commit/6187dac7df999d0f6cf293e4701d7bd81effe0cc))
- **studio:** a page's bar reads where its things are going, not how far they have come ([a9242062](https://github.com/Slatebox/slatebox/commit/a924206232e5d133d598ded80ae8f5871e4435ab))
- **canvas:** a link to a card in Ask Slatebox opens it in a tab that had it closed ([54b7428c](https://github.com/Slatebox/slatebox/commit/54b7428c18c662539ce28fec8ad2ee3e2a8c10b5))
- **learn:** every quiz on a slate can be taken, not only its first ([f633de25](https://github.com/Slatebox/slatebox/commit/f633de25dc93c3cdf27b8eeebd1b9a44b13c841e))
- **present:** a late list of versions counts as little before the page has drawn the new one ([276a1d0e](https://github.com/Slatebox/slatebox/commit/276a1d0e580c00a6a60a0e4a8e95d3099817f137))
- **design:** on a phone the bar of what is selected comes once and stays ([296f22a4](https://github.com/Slatebox/slatebox/commit/296f22a4f06e7ebb5985cf48c86360d95811a38b))
- **design:** cropping a photo with the cookie notice open: the crop's bar comes once and stays, at every width ([02bb36b8](https://github.com/Slatebox/slatebox/commit/02bb36b852fb46690fdd7396a9a800caade95516))

## [2.83.2] - 2026-12-27

### Highlights

#### Changed

- **What you add in the first moment of a slate shows at once for everyone who has it open.** A note you added right as a slate opened was
  saved, but a page that was already open did not show it until it was loaded again. Words you change in that moment stay as you
  wrote them, and Undo takes back only your last step.

### Fixed

- **slatebox:** install the signed 2.83.1 image ([2a58c20b](https://github.com/Slatebox/slatebox/commit/2a58c20b624bad3b08e9e65a3e728bd0bf18cf33))

## [2.83.1] - 2026-12-27

### Highlights

#### Security

- Security fixes: update as soon as you can.

#### Changed

- **A class sign-in card asks for a new scan when its page was loaded again or was offline for more than two minutes,** instead of saying the
  card does not work. Opened offline, it says so, and signs the student in as soon as the connection is back.
- **Picking your name from a class link asks you to try again when you're offline or it takes too long,** instead of looking stuck.
- **Sign-in, presenting and the other pages outside the editor connect again at once when you're back online.** Before, it could take minutes.
- **On a shared school device it is clear who is signed in.** A student's class page names them and leads back to their slates, says which teacher
  added a class, and "Stay signed in" is the filled button when signing out would lose changes.
- **Deleting a student's account that stopped halfway says so,** and to press Delete again to finish. Before, it said only
  "The request could not be completed."
- **A photo an app sends again because the server was busy counts once** toward the 60 an hour.
- **A company's own server that restarts more than once a day renews its license and keeps its seats up to date.** Both now
  also happen ten minutes after a start, still once a day in all.

### Fixed

- **pictures:** what a slate was stays known when its project or an assignment goes ([421cc401](https://github.com/Slatebox/slatebox/commit/421cc4019f6f526b46fbdbeedbd4dcdac2f8227d))
- **jobs:** the daily license refresh and the hub's daily expiry run soon after a start ([866ae23b](https://github.com/Slatebox/slatebox/commit/866ae23bf4e24d6b4ed51f163150acc8ab63d5a9))
- **photos:** a photo sent again because the server was busy counts once ([541e8a10](https://github.com/Slatebox/slatebox/commit/541e8a10061d6808faba7fdf7bcd55efbd9577b6))
- **classes:** a sign-in card, a class code and a picked name say what happens when the page is offline or loaded again ([f00c5486](https://github.com/Slatebox/slatebox/commit/f00c548617e2fc98e425e20ed227e7aa18221d67))
- **router:** the browser's copy of React Router holds Outlet, which the pages outside the editor now use ([5410ae61](https://github.com/Slatebox/slatebox/commit/5410ae613ce159a405861f166064b8b6247a84b8))

## [2.83.0] - 2026-12-27

### Highlights

#### Changed

- **You present a design the way its link shows it.** Present on an invitation, a flyer or a post went through every size of it. Now each
  piece plays once, and a design of one page has no counter and nothing to play. The other sizes are on the slate as before, and a page
  you added, a page put in 3D and steps you changed by hand play as you made them.
- **An empty photo place is named before a design goes out.** At Publish and at Download, Slatebox says which one, for example "The photo
  place on page 2 is still empty.", with one press that goes there and one that goes on anyway. It never stops you.
- **More, in a presentation, is tidier.** The four share buttons stand in one row, and the window no longer lies over the counter.
- **A certificate, a menu, a flyer or a business card comes on real paper.** When you name no size, the agent's draft is Letter (a
  certificate lies on its side), or 3.5 x 2 inches for a business card. Before, a certificate could come out 11 x 11.5 inches, which no
  printer has.

#### Fixed

- **The last color you pick as you close the page is saved.**
- **Thin lines on a design stay thin.** On a resume, a price list or any other design the agent draws, a thin line came out as a thick
  bar, sometimes over the heading beside it. It is now as thin as it was drawn.
- **A star, a seal or a drawing keeps its proportions** when its page goes onto paper.
- **Names keep every letter in a download.** In a PNG, a PDF or a shared picture, some fonts printed an empty box, or nothing, for a letter
  they do not have, as in Nguyễn, Łukasz or Işık. Such a letter now comes from a plain font, as it does on the screen.
- **A design you keep is saved the way it was shown.** Its notes could grow and push the ones below them down the page.
- **Whoever edits a slate through a link gets the file Ask Slatebox offers.** The card was there, and its files were refused.
- **Octagon in the shape menu adds an octagon again.** A click on it added nothing, and gave no message. An icon whose outline begins
  with spaces or a line break is added too.
- **A quiz you can edit shows its question.** Only its columns and answer cards were on the slate, and nothing said what was asked. The
  question now stands in a strip above the board, with what each column means.
- The label of a note that opens another slate no longer says "0 notes" for a slate with only a quiz or another board.
- **An agent adds an icon beside a heading only when it found one that draws.** Before, an icon search that found nothing
  still left a small note with no icon, showing only the word "Node". A heading whose icon was not found takes the slate's
  shape, or a plain rounded box, instead of no outline at all.
- **A color you pick is kept when an agent changes the same note at that moment.** The open pages showed it, but it was not
  saved, so the old color could come back later. One Undo now takes such a color back too.
- **On a phone, a slate you build a component on keeps a name you can read** beside the Builder button.
- **On a phone, a board is fitted to the screen again** when Ask Slatebox closes after it added a card.
- **On a phone, Ask Slatebox shows the ways to go on when something needs Slatebox Pro or a balance.** The buttons are in sight as soon as
  it says so, and the welcome line gives its room to the conversation once you have said something.
- **What is made from a class slate follows the class slate's rules for pictures,** as a copy of the slate already did.
- **An export of your team can be imported by an older server again.** Files exported by 2.71.0 up to the version before this one
  aren't read whole by servers older than 2.71.0: slates are left out. Update that server first, or export the team again.
- **A slate with a poll, a quiz or a ranking on it comes along when a team is imported or moved to Slatebox Cloud.** It was left out.
- **When an import or a move to Slatebox Cloud leaves something out, you read which slate and why,** where it still is and what to do.
  Until now the move could say "Everything arrived" all the same, and the import showed only a code. It also says how many board
  rules arrived switched off and how many quizzes need their answers.
- **Where you export, import or move a team you read what stays behind,** such as quiz answers, projects, recipes and classes. The
  export page said the file holds everything your team owns. It doesn't, so keep the old server until you no longer need those.
- **Type "Turn the rules back on" to Slatebox** and every rule of the board that an import or a move switched off is on again.
- **No empty page while a page loads.** The Slatebox mark stays on screen, under the header, until the page itself is drawn. A slate
  from the library stood empty for up to half a second.
- **self-host:** a `SLATEBOX_LIBRARY_TOKEN` that is not a Slatebox Cloud token is not used, and the server's log says so at the start.
- **Large slates no longer stand still for seconds** when the buttons in the lower right corner move.
- **The activity log keeps a person and the agent working for them apart,** with a line for each.
- **self-host:** a server that makes many downloads and pictures in many fonts no longer uses more and more memory.
- Security fixes: update as soon as you can.

### Added

- **design:** Publish and Download name a photo place that is still empty ([d99e2490](https://github.com/Slatebox/slatebox/commit/d99e24901107700942c714395b29f3f5410dd0a0))

### Fixed

- **slatebox:** install the signed 2.82.0 image ([056c6fcd](https://github.com/Slatebox/slatebox/commit/056c6fcd3567cea18529bbc6162823f133008f73))
- **presentations:** a design is presented the way its link shows it, each piece once ([8581f203](https://github.com/Slatebox/slatebox/commit/8581f203724a5cea90c7a5beca30f5deef1c34e7))
- **presentations:** the share buttons in More stand in one row, and it stays off the counter ([5cc7da40](https://github.com/Slatebox/slatebox/commit/5cc7da40fc7137c26e3e85df19a556c021f1e879))
- **library:** the operator's token is used only when it is one ([7c3fd6c0](https://github.com/Slatebox/slatebox/commit/7c3fd6c07f98c2bdfd5716424a2c153f32c152cc))
- **colors:** a color you pick is kept when an agent changes the same note at that moment ([0651a191](https://github.com/Slatebox/slatebox/commit/0651a1915b03c22a6aa2a756b16512c2b3a7ce04))
- **phone:** a slate's name keeps its room beside the build bar ([3034cbec](https://github.com/Slatebox/slatebox/commit/3034cbec961064a914d89d2e4e0c47800263b76d))
- **phone:** the board is fitted again when Ask Slatebox closes ([37e1d4ee](https://github.com/Slatebox/slatebox/commit/37e1d4eefb35e1e392ff7a8958781421928ac119))
- **pages:** no empty page between the splash and a page that is still loading ([10cf6712](https://github.com/Slatebox/slatebox/commit/10cf6712e12d803f47891fbba0512ea5659d1aa4))
- **rooms:** the join card goes on the step of the design's page that is on the screen ([968588b8](https://github.com/Slatebox/slatebox/commit/968588b8390680ccd456c26f220551878881c484))
- **presentations:** from the steps back to the pages, the page whose step was on the screen ([e008eaf4](https://github.com/Slatebox/slatebox/commit/e008eaf43afdc41c0b0103863bb32a2d457dac31))
- **rooms:** once a presentation is closed, the join card goes on the first step again ([4902e1c3](https://github.com/Slatebox/slatebox/commit/4902e1c30663eb49e2ea942139782ea4d3269713))
- **library:** the class mark goes along with everything made from a class slate ([d91a504d](https://github.com/Slatebox/slatebox/commit/d91a504d24db62d7579785753002545df6f41156))
- **colors:** a color you keep is saved when a save went out while you were trying it on ([f2d403b7](https://github.com/Slatebox/slatebox/commit/f2d403b70d01cf7643ff589870b35c35a7e6a397))
- **ai:** an icon beside a heading only when it draws something ([2c23da4d](https://github.com/Slatebox/slatebox/commit/2c23da4d1f8354c9e91226f778f97a9e4c814167))
- **ai:** a heading whose icon was not found keeps an outline that draws ([14059f40](https://github.com/Slatebox/slatebox/commit/14059f40446d17d5cc2a771911867cb347d6c230))
- **audit:** a person and an agent working for them each have a line in the activity log ([04eb2e2b](https://github.com/Slatebox/slatebox/commit/04eb2e2bc86e2c34ed715ebe4739d8d5779ff02d))
- **export:** whoever edits a slate by a link gets the file Ask Slatebox offers ([6808c6dd](https://github.com/Slatebox/slatebox/commit/6808c6dd123b5c861411995d656c99060d94045a))
- **presentations:** a caption is judged by the layout it goes out in ([807ee319](https://github.com/Slatebox/slatebox/commit/807ee3199f428dd70c77fa76c928d0754c8dbf6c))
- **presentations:** a card that sets off late stands in its new place on the stage too ([2691de92](https://github.com/Slatebox/slatebox/commit/2691de926c86d2b8ab2c15c492a41827ab0707d2))
- **canvas:** the corner dock writes nothing on the page's root ([fb875c9c](https://github.com/Slatebox/slatebox/commit/fb875c9c1812c3bf2f548baf621352f5dbccf924))
- **phone:** a page that opened where you were looking stays there when Ask Slatebox closes ([607f4f46](https://github.com/Slatebox/slatebox/commit/607f4f46cdf72335bd6fd12c010f6325b5982982))
- **pictures:** courses, rooms and older copies keep whether pictures may be looked for unasked ([7761e7c7](https://github.com/Slatebox/slatebox/commit/7761e7c76be1d50579ab0bf39395b09278171f7e))
- **pictures:** on a slate of unknown origin, icons and pictures are looked for when the person asks ([3e878cd5](https://github.com/Slatebox/slatebox/commit/3e878cd5a20ae2d5152928c0908ba4d1d8ba9942))
- **team-export:** an older server takes every slate of the file ([ccc1bcd2](https://github.com/Slatebox/slatebox/commit/ccc1bcd211313eaf96e9c5b26d27753d60a50caa))
- **team-import:** a slate with a check on it comes in ([23838b15](https://github.com/Slatebox/slatebox/commit/23838b1566f682b28828d185c6974feb4570cc96))
- **team-import:** the note a phone opens on comes along ([2a1453e8](https://github.com/Slatebox/slatebox/commit/2a1453e83bb5935bd475cde9d77615a789ee29ea))
- **team-import:** an import and a move say what was left out ([e71769f8](https://github.com/Slatebox/slatebox/commit/e71769f8daa3d13bf5cf772fadf7df0996654e0a))
- **pictures:** a file from an older server doesn't say where its slates came from ([67f370d7](https://github.com/Slatebox/slatebox/commit/67f370d7fc1b86845139afee2e97113c9ad4f83c))
- **team-export:** the page, the docs and the command say what a team's file does not hold ([40c3a9bf](https://github.com/Slatebox/slatebox/commit/40c3a9bf0e7d483bc506555ff5722dd3a4219b98))
- **team-import:** hidden notes stay hidden and locked anchors stay put after an import ([ec3d43e0](https://github.com/Slatebox/slatebox/commit/ec3d43e09dc8d65a6e8153abc4bae65aacf04f15))
- **team-import:** what belongs to a slate that was left out is left out with it ([79bb70db](https://github.com/Slatebox/slatebox/commit/79bb70db306fb05c5fedc8ec4e52d6503fcb3f39))
- **design:** a thin line on a design is stored as thin as it was drawn ([bca986a6](https://github.com/Slatebox/slatebox/commit/bca986a679b55b444a6447a8e0a437e06a9ac679))
- **design:** a certificate, a menu, a flyer and a business card come on their paper when no size was asked for ([652d3c4f](https://github.com/Slatebox/slatebox/commit/652d3c4f09043abf86ac994024331f1a87558fa0))
- **export:** a letter a font lacks is borrowed, never an empty box or a gap ([8b8a6700](https://github.com/Slatebox/slatebox/commit/8b8a6700c11649d430f0084731050902ad559bea))
- **export:** a damaged font file costs its words their look, never the picture ([3861bfe0](https://github.com/Slatebox/slatebox/commit/3861bfe07f2133b83045e704a86867090e76be40))
- **design:** a star, a seal or a drawing keeps its proportions when its page goes onto paper ([996baf18](https://github.com/Slatebox/slatebox/commit/996baf18bdd855a55b7cc278778067adf2b0ea81))
- **design:** a drawn shape keeps its proportions on paper whatever its older name says ([ad78394c](https://github.com/Slatebox/slatebox/commit/ad78394cdd50086828bbf77da5126e6bd6986985))
- **shapes:** an octagon from the shape menu is added again, and an outline with spaces in front is read ([3671da9d](https://github.com/Slatebox/slatebox/commit/3671da9d9baa150624c332636faf3105541fcdee))
- **team-import:** a picture-search word this server doesn't know counts as unknown ([582a4abb](https://github.com/Slatebox/slatebox/commit/582a4abbc5a115c51a7dfeb40fa07deeaba706ed))
- **pictures:** a picture with more than 20,000 letters written about it is not offered, and a full answer is read in short turns ([18db95d2](https://github.com/Slatebox/slatebox/commit/18db95d280bc18e03de124aab09e3fda5abded20))
- **canvas:** a quiz opened by someone who edits it shows its question ([282334a5](https://github.com/Slatebox/slatebox/commit/282334a52c11349311bb0487341083f86ff723f5))
- **canvas:** the label of a linked slate never says "0 notes" ([e2958994](https://github.com/Slatebox/slatebox/commit/e2958994080030755e71741518d326d094bcfa49))
- **canvas:** a slate with several checks shows no question strip, never one check's question over another ([b96212fe](https://github.com/Slatebox/slatebox/commit/b96212fe93fa558fe19ffcd644e2e246f63e1b6f))
- **canvas:** the last color picked as the page closes is in its last save ([c4630491](https://github.com/Slatebox/slatebox/commit/c46304913daffe79a32fdeac7dc7e9344d24aed9))

## [2.82.0] - 2026-12-27

### Highlights

#### Fixed

- Deleting a team no longer deletes its owner's account: the team, its balance, Slatebox Business and the owner's slates in it go, and the window says how many slates. To delete the account too, use Delete account in Profile afterwards.
- A deleted team's single sign-on, directory tokens, waiting invitations and LMS connections end with it. The delete window names the ways in that work for you afterwards, and a tab or phone that was signed in through it says why.
- While a team is being deleted, the page says so until it is gone, also when you load it again or the connection drops.
  If the deletion stops half way, Slatebox says so whenever you come back, and deleting the team again finishes it.
- Slatebox Business that is paid for just as its team is deleted ends at once, and the payment goes back.
- A top-up of a team's balance that is paid after the team was deleted goes back to the card in full, and the payment page
  says so.
- A page that was left open while the computer slept shows what is new again when it is back, also for someone who is in no team or signed out.
- When you make a team and someone can't be invited, the page now says so, and why.

#### Changed

- Removing someone from a team hands their slates and projects there to the team's owner instead of deleting them. The
  window says how many go, and to whom, before you confirm.
- Leaving a team and removing someone are always carried through: if the server stops half way, it finishes them by itself.
- When an account is deleted, slates and projects that were handed over to somebody else no longer keep its id. Neither do
  the class slates held for a teacher who left, nor presentations made from that person's slates.

### Added

- **teams:** deleting a team keeps its owner's account ([230b629c](https://github.com/Slatebox/slatebox/commit/230b629c92201e935de7aa924e7d74d844e0e901))
- **teams:** removing someone hands their slates and projects to the team's owner ([0d9802e3](https://github.com/Slatebox/slatebox/commit/0d9802e3977c0863f0e75d046eabd9eb8ec0714b))
- **teams:** the page that deletes its team calls a name of its own, and says "Deleting" until the server is done ([4e3d0756](https://github.com/Slatebox/slatebox/commit/4e3d0756fe395dc56ebf458dcd0fbdecc217b190))

### Fixed

- **slatebox:** install the signed 2.80.2 image ([6965ed92](https://github.com/Slatebox/slatebox/commit/6965ed9275764d12c9c64c2e18d7a8cd696078c9))
- **teams:** deleting a team ends its sign-in with it ([51d755ba](https://github.com/Slatebox/slatebox/commit/51d755ba8ce76f7c0a1a63883d4364809ee25ae9))
- **teams:** the page that deletes a team gets its answer ([2c08060d](https://github.com/Slatebox/slatebox/commit/2c08060dea321965b4a2f0881d9f207ba5151afe))
- **scim:** the directory's check of its team stays where its token is read; a test follows the delete call's arguments ([e8348f4e](https://github.com/Slatebox/slatebox/commit/e8348f4ef7b80eb9e41eb87a24be123251068279))
- **classes:** a class ends with its team, and the class and LMS pages say so ([455158ae](https://github.com/Slatebox/slatebox/commit/455158ae867e531f1b1fe3b72b7977e37c378552))
- **teams:** the ended sessions a deleted team leaves are in the account-data register ([6b334f6a](https://github.com/Slatebox/slatebox/commit/6b334f6a3d7d1a6cd15bc3225c2b8a820a7d1398))
- **teams:** after a team's deletion each person reads their own ways in, and a second tab signs out ([cb52137c](https://github.com/Slatebox/slatebox/commit/cb52137ca4060fe0068a62e64fdce0161a2618be))
- **teams:** a sign-in card works while one of its classes' teams is here ([fbc4d75b](https://github.com/Slatebox/slatebox/commit/fbc4d75b15594ce2416bb7bdbea0e1f2d5d8ebd8))
- **teams:** the tab that deleted its team keeps its own answer ([0494791a](https://github.com/Slatebox/slatebox/commit/0494791ac6eedfda693ef79333e3a31d1c975354))
- **teams:** the ended-sessions index is declared with the others; checks know the team deletion keeps the account ([6ad30a38](https://github.com/Slatebox/slatebox/commit/6ad30a3875f466141c793180ba4f306a33da050c))
- **teams:** making a team says who couldn't be invited, and why ([9005b44c](https://github.com/Slatebox/slatebox/commit/9005b44cd4c18ca0efe9bce964c914d2936a51b5))
- **teams:** the deleting tab's answer outlasts a refused session's reload; a long message stays 20 seconds ([9da18286](https://github.com/Slatebox/slatebox/commit/9da182864451290f6dc38afb309bbff03819916d))
- **teams:** the page that deletes its team waits for the answer ([7c9ed044](https://github.com/Slatebox/slatebox/commit/7c9ed044ebab75730d112e010a0bd9fdef25dc54))
- **teams:** a deletion the page could not hear is found out for the person who asked ([10f45f7d](https://github.com/Slatebox/slatebox/commit/10f45f7d60c8b274e50685804ef0c2d57405bb09))
- **teams:** a deletion's answer is shown whenever it comes, and clears an earlier try's note ([f6465d8a](https://github.com/Slatebox/slatebox/commit/f6465d8a2de6088113ceb6eb98d925f2619238c3))
- **recipes:** what is queued for one team waits while that team has the person turned off ([0e4fa8ec](https://github.com/Slatebox/slatebox/commit/0e4fa8ecc08557f3005ac11c505fdb3f35dc3835))
- **teams:** the permission to remove people says where their slates go ([a1750e20](https://github.com/Slatebox/slatebox/commit/a1750e20b18a1d3a19c7b98dec8a980633923f7b))
- **teams:** the permission to remove people names the projects too ([98e4cbeb](https://github.com/Slatebox/slatebox/commit/98e4cbeb824c728bf451c3ba65b9d11daa022222))
- **accounts:** a deleted account's id goes from what it handed over ([3fb728cc](https://github.com/Slatebox/slatebox/commit/3fb728cc33deebaf4bd679586747d9e6f21bab08))
- **accounts:** a deleted account's id goes from class slates held for it and from presentations of its slates ([c01d937c](https://github.com/Slatebox/slatebox/commit/c01d937c5807f6e215abff1660021c3d5d955492))
- **accounts:** a name a deleted account put on a slate somebody else has now no longer says who put it there ([580c3a4e](https://github.com/Slatebox/slatebox/commit/580c3a4e12d1020918b24023275409d88fb4c89c))
- **projects:** a class handed over while an account is deleted does not bring that account's id back ([78f0cccb](https://github.com/Slatebox/slatebox/commit/78f0cccbd9847b7c8d7f5eaef3c0c6df6466f1fd))
- **teams:** the page that deletes its team reads the server's answer ([726c4ffa](https://github.com/Slatebox/slatebox/commit/726c4ffa47b2265192cb562e210a0bb851e671bf))
- **teams:** the team deletion's call is named invocation, not the name of the file's list of methods ([e19ce68c](https://github.com/Slatebox/slatebox/commit/e19ce68c524edd746a2306619dcfb8f160018281))
- **app:** every publication answers, so a page that is back takes in what is new ([cd256eb0](https://github.com/Slatebox/slatebox/commit/cd256eb07067edd6b9616a60f6f8c12e94224d48))
- **teams:** the deleting page counts a dropped connection at once ([20f6894f](https://github.com/Slatebox/slatebox/commit/20f6894fb7a4448681c01d4d8e81d4028edfb1aa))
- **teams:** a team and its owner's place in it end together ([6c7a7408](https://github.com/Slatebox/slatebox/commit/6c7a740887a5505e6180f1eb0d9796de062cf5dd))
- **teams:** the page says "Deleting" until the team is gone, and always says how it ended ([660212d6](https://github.com/Slatebox/slatebox/commit/660212d64c8680bd8374b8c3735c35b8f568f0fa))
- **teams:** a new try at deleting a team has its own answer, and an earlier one says no more ([ae969dbb](https://github.com/Slatebox/slatebox/commit/ae969dbbcef201fdfee93e01a5a3479a219485dc))
- **guests:** a second Join at the same moment cleans up after itself ([16f98414](https://github.com/Slatebox/slatebox/commit/16f9841435190ea20848b5ee0e8444d8043c5692))
- **teams:** the note about a team being deleted is on the list of what the browser keeps, and goes at Sign out ([59335f62](https://github.com/Slatebox/slatebox/commit/59335f62373ffeaae114de666e83d54a513e35fe))
- **teams:** a team is deleted once, by its name, and its paid plan ends with it ([1433d119](https://github.com/Slatebox/slatebox/commit/1433d11990a2a52f401779eb4e989ce5e3798c83))

## [2.81.0] - 2026-12-27

### Highlights

#### Added

- **A team's admins can turn picture and icon search off.** The switch is in Manage team, and is on by default. Off, nobody in
  the team, and nobody on the team's slates, can search for pictures or icons.
- **Settings for picture search on a server you run.** Free museum pictures are a choice of the administrator and are off
  (`pictureSearch` in the settings, or `SLATEBOX_PICTURE_SEARCH=on`). `SLATEBOX_PICTURE_SEARCH=off` turns every picture search off.
  See "Finding pictures" in the self-host guide.

#### Fixed

- **A presentation on a server without https no longer looks for pictures it cannot keep.** They were copied, or generated, and then
  left out.
- **The panels of a note's toolbar are never under the zoom controls.** In a low window a panel scrolls inside and shows that there is more below.

#### Changed

- On a class slate, the agent draws with built-in shapes and icons and does not look for pictures on the web. You can still search
  for one yourself. An infographic there gets no generated picture. You can upload one.
- **A picture search that finds nothing, or fails, costs nothing.**
- **The museums' pictures no longer come with the design studio.** They have a switch of their own, with the studio or without it.

### Added

- **classes:** on a class slate the agent draws with built-in shapes and icons ([b52af185](https://github.com/Slatebox/slatebox/commit/b52af1852b7f29e53918c207924ced71d0611c2e))
- **classes:** on a class slate no picture is made for an infographic either ([9b759c6e](https://github.com/Slatebox/slatebox/commit/9b759c6e94a2353d7d1a309d733319cd1a965dbb))
- **pictures:** free museum pictures with their own switch, and a team's switch for picture and icon search ([bec17cdd](https://github.com/Slatebox/slatebox/commit/bec17cdd7d2ff0a6940f2c065a448a69e87d8ceb))
- **pictures:** picture search is listed for agents only where it is on for them ([7f40386d](https://github.com/Slatebox/slatebox/commit/7f40386d32ff48cf4ff464f26d53765f3b9265e8))
- **pictures:** the style sheet says when a server without https can keep none ([994e98b7](https://github.com/Slatebox/slatebox/commit/994e98b7a3a310391b81200997f7d67b9ef90aca))
- **pictures:** a presentation has the museums' pictures when it is asked to, or by a setting of its own ([fb67cf3a](https://github.com/Slatebox/slatebox/commit/fb67cf3aa39961d7a1730018954cc088393e026d))

### Fixed

- **classes:** a new term's copy leaves behind whose its slate was held for, and a deck whose slate is gone gets no other picture ([abb2216e](https://github.com/Slatebox/slatebox/commit/abb2216ef96f760d4e3f4abeb1a8e69e2f583236))
- **pictures:** a found picture's own address stays on the server ([98c72c33](https://github.com/Slatebox/slatebox/commit/98c72c33eaf1b26b4e1d6092637841a78317473c))
- **pictures:** a presentation on a server without https looks for no pictures it cannot keep ([fc9f7dbc](https://github.com/Slatebox/slatebox/commit/fc9f7dbc76c5836938e313c2effb49c423c4ca09))
- **presentations:** a player is sent the pictures shown, not where the ones before were from ([4387912e](https://github.com/Slatebox/slatebox/commit/4387912ecfa626119192d52468728e18208edb98))
- **pictures:** asking for a picture in Ask Slatebox works with the museums on and the studio off ([60cc3707](https://github.com/Slatebox/slatebox/commit/60cc37077b2ed6993ef1b58288a257bd0b26f3f5))

## [2.80.2] - 2026-12-27

### Highlights

#### Fixed

- **Your own clicks in Linear cards save.** Adding an issue, making one from a card, unbinding and Sync now were refused, and an
  issue you made could be in Linear although its card was not linked.
- **What you add or make in Linear cards is recorded as yours,** in the activity log and in who changed a slate before a
  sign-off, not as an agent's. What **Sync now** brings in from Linear is still recorded as an agent's, for you.
- **An agent can check its design before you keep it.** On a slate you share, an agent's new design waits for you to keep it. Asked to
  check that design, Slatebox said there was none, and asked to start one, it said it was there already. Now the agent checks its own
  waiting pages, puts right what is wrong, and tells you how to download them once they are kept.
- **Music & sounds, a few small things.** "Another one" is always another piece; on a server with only our four it could play the same
  one again. "Change the music" in the chat plays the next piece, also where no new one can be made. Two people can change the sound in the same
  moment and both changes stay. Opened from the menu it no longer lies on top of the menu, and the list says that a press on a piece's name
  is what gives it to the presentation.
- **The card that asks a guest to save waits.** It could come up right where you were about to press. Now it waits until you have
  paused for a moment.
- **self-host:** ten settings the documentation names no longer stop the container with "Unknown setting": `SLATEBOX_PRESENTATION_SOUND` and
  `SLATEBOX_MUSIC_GOOGLE_KEY` for music in presentations, and those for share of voice, the library's account, Canva and AWS.

#### Changed

- **A design's link shows each piece once.** Whoever opens the link of an invitation, a flyer or a post sees it in one size, not every
  size of it after the other. On a phone held upright that is the story, when it says everything the main size does. The back of a card,
  a page you added and any page with words or a picture of its own are still pages. A design that is published already changes when you
  publish it again, if its other sizes were made with this version.

### Added

- **design:** whoever opens a design's link gets each piece once, in the size that fits their screen ([e06aba6a](https://github.com/Slatebox/slatebox/commit/e06aba6a281d7afb9bc4df3290bcbcc9b06732ea))

### Fixed

- **self-host:** the image takes every setting the documentation promises ([2e5806f0](https://github.com/Slatebox/slatebox/commit/2e5806f014125c5396a89cec696a1c6b0b633184))
- **design:** an agent checks and hands over the design it has waiting ([ab101959](https://github.com/Slatebox/slatebox/commit/ab1019591184f861acd0f08b03ee346c02612793))
- **design:** a size with an arrow, words on a line or a drawing of its own is a page, and a renamed page keeps its sizes ([69163d26](https://github.com/Slatebox/slatebox/commit/69163d26e0e17ab1fdd9fdde77518599940caa93))
- **sound:** both of two changes in one moment stay, the menu leaves room for the sheet, and "change the music" always has another piece ([c5a7df55](https://github.com/Slatebox/slatebox/commit/c5a7df556d8ac156ec990761bc646e63860a2b18))
- **sound:** "another one" is another one, also where a server has only our four pieces, and calm is the calmest of them ([402394ae](https://github.com/Slatebox/slatebox/commit/402394ae7b0bc93fc75373275c1aacb3ac7ca725))
- **linear:** a person's own click in Linear cards saves ([45e1fbaf](https://github.com/Slatebox/slatebox/commit/45e1fbaf0d860f841dd567a888ea3ab4b3f8070c))
- **growth:** the save card waits while a guest presses one note after another ([4481ce75](https://github.com/Slatebox/slatebox/commit/4481ce7574dc48a03bd6f6f55b267d307f1c766c))
- **linear:** what a person adds or makes in Linear cards is recorded as theirs, not as an agent's ([05fcf488](https://github.com/Slatebox/slatebox/commit/05fcf488a006ae9f42f16836389417543a528f70))

## [2.80.1] - 2026-12-27

### Highlights

#### Fixed

- **Linear cards say plainly whose connection they use.** Moving a card changes its issue in Linear through the connection
  of the person who linked it, whoever moves it. Make issue sends exactly the title you saw.
- Security fixes: update as soon as you can.

#### Fixed

- **Music & sounds without an account.** On a slate you made as a guest you can now choose Slatebox's own four pieces and the sounds between
  steps. A press used to change nothing, and the reason stood at the foot of the list, out of sight.
- **self-host:** the library that comes inside the image, for "Get more from the Slatebox library" without a connection, is made
  fresh with every release. Until now each image carried the one of December 17: courses and three slates were older than
  on Slatebox Cloud.
- **self-host:** building the image tries a download again when its host does not answer, and brings the license texts itself.
- **self-host:** a first start needs less memory: the library's presentations come ready with the image. One that was
  ended in the middle is carried on by the next start at once, instead of after five minutes.
- **self-host:** servers that start together on a new, empty database no longer end one another over the first template, and
  the help videos and template categories are written once.
- **self-host:** where 3D is on and the server has less than 2 GB, an agent that asks for a 3D file is told at once how much memory
  the server has and how much 3D files need. It waited half a minute, then was told to try again in a few seconds.
- **library:** an update that was ended half way no longer keeps the rest of the library from being updated later.
- **A slate takes on a style only when someone chooses one.** After Revert to original, or after pressing Present again
  on a slate that wore a style, keeping one of the presentation's suggestions or changing one of its pictures could
  dress the slate in a style Slatebox had only suggested. Now those change the presentation alone, and the slate keeps
  the look it has.
- **What you change by hand on a styled slate stays.** On a slate that wears a style, keeping one of the presentation's
  suggestions or changing one of its pictures painted the notes, lines and background you had changed back in the
  style's colors and sizes. Now everything you changed stays exactly as you left it; only the style's own pictures and
  decoration are drawn again.
- **You see when an agent changes the cards on a board you have open.** One quiet line at the bottom says who moved
  which card, for example "Claude moved 'Book the hill' to Done", with Undo for everyone who may edit the slate. Undo
  works while nobody has changed the board since, and says so when it can't. The agent's changes of the day are also in
  its Activity, under Agents.
- **Designs from the agent are cleaner.** A flyer, card or post has no gray strips along its edges, also one that is on a slate already. A
  frame is as thick at the top as at the sides. Words in an oval stand on its middle, a line no longer touches a circle's edge, and
  the last line keeps away from the foot.
- **A page opened while a new version is going live no longer stays broken after a reload.** Parts of it could keep saying
  they did not finish loading.
- **A cover for a presentation is as wide as a screen.** Ask for a title slide or a cover for your presentation and it comes out at 16:9.
- **A finished design from the library needs no credit, and its page says so.** The library page of Slatebox's own designs asked you
  to credit Slatebox. Use them for your business and in print; [what you may use a design for](docs/design-rights.md) has it all.

### Added

- **self-host:** the image brings the library's presentations ready, a first start only stores them ([9427d49c](https://github.com/Slatebox/slatebox/commit/9427d49cb142488282290a9844234f75b18fbf4d))
- **boards:** a person is told who changed a board's cards, with Undo ([1135e1bf](https://github.com/Slatebox/slatebox/commit/1135e1bfbf80b6508e14e65c5f169fe82738539a))

### Fixed

- **slatebox:** install the signed 2.80.0 image ([3e3f197e](https://github.com/Slatebox/slatebox/commit/3e3f197e78e494ce8d12e2a1a10135f7e85d6405))
- **self-host:** the image makes its own library snapshot, and one 503 no longer ends a build ([6409fc98](https://github.com/Slatebox/slatebox/commit/6409fc98b89a33bab2efa9918d80bf39ab11018c))
- **self-host:** a release whose library snapshot is not of its own build day is refused ([b16ea910](https://github.com/Slatebox/slatebox/commit/b16ea91012f2fe8923eaaa1795150a00ae7f3c89))
- **library:** a first start that was ended is carried on by the next one at once ([5c14194c](https://github.com/Slatebox/slatebox/commit/5c14194c6050928a601ef2d4173850d847ec0249))
- **library:** a first start gives memory back while it fills the library ([c59afb1c](https://github.com/Slatebox/slatebox/commit/c59afb1c328418996f0974ffab85b3b2978b7fde))
- **library:** the number of the server before may belong to somebody else after a restart ([82894cf2](https://github.com/Slatebox/slatebox/commit/82894cf27f6243abba74d52bf415147d0318fee6))
- **library:** an update ended half way no longer stops the library at every later start ([efce7a35](https://github.com/Slatebox/slatebox/commit/efce7a35da23e4ae8baa618b7b57901cc401b031))
- **library:** the pictures' first look through a new library reads a few documents at a time ([1d291a37](https://github.com/Slatebox/slatebox/commit/1d291a37c30e30c1af201a272fbec1b1ca6d455e))
- **library:** a course whose published version was never written gets it at the next start ([0ad5474c](https://github.com/Slatebox/slatebox/commit/0ad5474c38b3afb4cc1513b2038a3be9ed705a1a))
- **library:** only a server with a database of its own carries an ended start on at once ([9b9d5857](https://github.com/Slatebox/slatebox/commit/9b9d5857e660b3e3ec3fe5dd4fff3471a7f4970c))
- **library:** a presentation that came damaged with the image is drawn, and those after it are stored ([d8102ce8](https://github.com/Slatebox/slatebox/commit/d8102ce82fd2c15cff9828feff7f0850a79f6316))
- **server:** servers that start together on a new database write its first rows once, and none ends over them ([8fb5ed33](https://github.com/Slatebox/slatebox/commit/8fb5ed33072c2becb0ec79d1099331256d7dff90))
- **server:** a first start ended in the middle leaves no short list of categories or guides: the next one writes the rest ([711bebdf](https://github.com/Slatebox/slatebox/commit/711bebdf98827d51e2bf56e4c510ad69199a6cc2))
- **3d:** a server too small for an agent's 3D work says its size at once, and not to try again later ([8f05cbb8](https://github.com/Slatebox/slatebox/commit/8f05cbb870820ffe34e4c145690534644901d1b1))
- **presentations:** a slate wears a style only when someone chose it ([d86885ae](https://github.com/Slatebox/slatebox/commit/d86885ae5536cec398dd914a2f921fabe9630d4e))
- **presentations:** what a person changed by hand on a styled slate stays ([d67256dd](https://github.com/Slatebox/slatebox/commit/d67256dd5f570cc76b522f18b89ac30442d52aa5))
- **boards:** a viewer is sent no board changes, and outside the team the agent is named without its owner ([5d9b5d83](https://github.com/Slatebox/slatebox/commit/5d9b5d83f3b43888d74def676ca3250e0e7e9e85))
- **boards:** the board changes a person is sent end once they may not edit ([18a60783](https://github.com/Slatebox/slatebox/commit/18a60783e3f4393dc368dbfb2ec82e16c6adc1c2))
- **design:** the agent's designs lose the gray strips at the edge, keep even frames and say each line once ([52e55a8e](https://github.com/Slatebox/slatebox/commit/52e55a8ebd79d3314891c9b28f229bcafb33bfc8))
- **design:** a badge, a ribbon and hills made of shapes stay whole, and a cover paid at a door is no slide ([7e7c0226](https://github.com/Slatebox/slatebox/commit/7e7c02264c886f3d70b42f9ce65e1b60e705d0bd))
- **design:** nothing drawn or written is ever left out, and words set against a side are measured where they stand ([3e5638dc](https://github.com/Slatebox/slatebox/commit/3e5638dc3fc0875c18b34979923039c0b237a0bf))
- **design:** a line is moved off a shape only where it can still be read ([28818ca1](https://github.com/Slatebox/slatebox/commit/28818ca1bd44e6404e9f06d838e16cf46849d93f))
- **tests:** a test database that never answers is stopped, and a test file over its limit is ended and red by name ([0853a272](https://github.com/Slatebox/slatebox/commit/0853a272fe4d19e32112cde352f6269630b26f40))
- **tests:** the file over its limit is found anywhere below its suite, and named rightly ([144983ca](https://github.com/Slatebox/slatebox/commit/144983ca2a381c96493679b9d7dcfb618a6a7c54))
- **library:** a finished design of Slatebox's own needs no credit, and its page says so ([dd9b27cb](https://github.com/Slatebox/slatebox/commit/dd9b27cb3f8141aaec0613f9fc3e06a7a4dd7252))
- **linear:** make an issue with exactly the title the person saw ([0f1c186c](https://github.com/Slatebox/slatebox/commit/0f1c186c3a03de84f258236dfdd964d60142daa9))
- **linear:** say whose connection a linked card uses ([09e0550b](https://github.com/Slatebox/slatebox/commit/09e0550be62172d50e586faf267348cb88edd925))
- **linear:** leave issues of teams that were not picked unnamed on the cycle board ([3abca30e](https://github.com/Slatebox/slatebox/commit/3abca30eb5f4e01f8367108ac6dafc8344bd62a4))
- **sound:** a guest chooses among Slatebox's own pieces, and what the sheet has to say stands at its top ([775c7b22](https://github.com/Slatebox/slatebox/commit/775c7b22bee869169f1b9d5426600aaf2294080d))
- **import:** counting a PDF's pages reads each part of the file once ([6a043349](https://github.com/Slatebox/slatebox/commit/6a0433499a241e9fe6ea1d568d75edef375cddb7))
- **import:** a PDF whose stream lengths are kept in objects of their own says how many pages it has ([a605ede7](https://github.com/Slatebox/slatebox/commit/a605ede7af0e25ac1b4203def70423eca7dc5242))
- **presentations:** a style chosen again dresses the whole slate ([2f97e9ff](https://github.com/Slatebox/slatebox/commit/2f97e9ffce87780953984cf3c4ec8fa34a57cbfb))

## [2.80.0] - 2026-12-26

### Highlights

#### Added

- **Music & sounds in every presentation.** One button in the presenter's bar, on a phone too, and one line under More. Play a few
  seconds of a piece, press it, and the presentation has it, free and as often as you like. Steps have soft sounds of their own as
  the camera moves and lands: turn them on or off, change the volume, or choose no music. A presentation is silent until you turn
  sound on. Whoever opens a published one hears nothing before they press Play, and can mute it at any time.
- **Ask for the music.** "Add calm music", "no sound effects", "something warmer" or "use the music from my last presentation" does the
  same in the chat, and an agent can do it too. Your own server has four pieces and all the sounds from the start.

### Added

- **sound:** music and sounds in a presentation, from the bank, on the live app ([9ba54e6e](https://github.com/Slatebox/slatebox/commit/9ba54e6eb32c9b3218442b2c3389832745190e8a))
- **sound:** Music & sounds, one place in the presenter, heard on every step ([a56b8607](https://github.com/Slatebox/slatebox/commit/a56b86072b89f394abbf03d4505e7caaa81a8baa))
- **sound:** the methods of a presentation's sound stand in the registry, its documents and its lists ([ace3972b](https://github.com/Slatebox/slatebox/commit/ace3972bb2e706d44c93dd51bfcb8ad75282ef64))

## [2.79.2] - 2026-12-26

### Fixed

- **3d:** keep detailed artwork visible on its pages when the full design exceeds the solid budget ([1a817214](https://github.com/Slatebox/slatebox/commit/1a817214bd8aa5c3a0056303997415d453cf88f2))

## [2.79.1] - 2026-12-26

### Highlights

#### Fixed

- **Colors show while you pick them.** A drawing, a page, a note, a line or a background takes each color as you move through the color
  picker, no longer only when it closes. The whole pick is one step to undo, and Escape puts the old color back.

### Added

- **colors:** a color shows on what it changes while it is picked, and is one step to undo ([f5342665](https://github.com/Slatebox/slatebox/commit/f5342665323da6c93352a0441969642813350451))

### Fixed

- **canvas:** save contrasting label colors with the page in one update ([9bc89a65](https://github.com/Slatebox/slatebox/commit/9bc89a653d77d8267852a7b99a2ea472b5ce0ad8))

## [2.79.0] - 2026-12-26

### Highlights

#### Fixed

- **A board about your GitHub, Linear or Jira never holds made-up cards.** An idea in For you that names a tool you
  connected opens with its lanes and says plainly why it is empty. Cards the agent writes on a general subject are
  called examples, and one press clears them.
- **A published design always goes page by page.** Some designs showed a visitor all their pages at once and counted the
  presenter's steps. A step you put in 3D, changed or linked to another slate still plays as you made it.
- **What waits can be read.** While a presentation is being planned, Publish and Present in 3D are paler, no longer dark
  on dark.
- **A line an agent changes stays on the slate when you keep the change.** The line was deleted instead. Undo gives it
  back as it was, and what a teammate changed on it meanwhile stays.
- **Your vote shows in a course's team exercise.** The note you voted for is marked "Your vote", and pressing it again takes the vote
  back. Until now it counted, but the button looked as if you had not voted. Only you see your mark.
- **On a phone, the line over a course's slate can be read.** A long course name was cut at both ends, and Back ran into Next. The
  name now ends in "…", the buttons are whole, also with very large text, and the X stays at the top right.
- Security fixes: update as soon as you can.

#### Changed

- **Move around a big slate smoothly, also on an old computer.** Panning and zooming a slate you edit now moves the
  picture you see and draws it sharp again when you stop, as a slate you only look at already did. On a slate of 500
  notes and a computer slowed to a quarter of its speed, zooming went from about 10 to 30 pictures a second.

### Changed

- **canvas:** panning and zooming a slate you edit moves as one layer ([6cd5319f](https://github.com/Slatebox/slatebox/commit/6cd5319fe7085b36f517b68b309d573b67a0cb0f))

### Fixed

- **slatebox:** install the signed 2.78.0 image ([bc2ccf83](https://github.com/Slatebox/slatebox/commit/bc2ccf83069524a8490619460fda21f4a26e0a1e))
- **for-you:** a board about a connected tool never holds made-up cards ([27409c80](https://github.com/Slatebox/slatebox/commit/27409c80128c7aaa1e38956d79444531205f97f9))
- **design:** a published design plays page by page however its presentation was planned ([7a972f3d](https://github.com/Slatebox/slatebox/commit/7a972f3d28c9b64099a4ed12f2fe84e86802fbd5))
- **suggestions:** a line an agent changes is kept as changed, not deleted ([881ba66a](https://github.com/Slatebox/slatebox/commit/881ba66a6d07b2a0ea6a92d9df18047a09b247e0))
- **suggestions:** a line stays when the one to take its place can't be drawn, and an Undo goes back one change ([067e2ed2](https://github.com/Slatebox/slatebox/commit/067e2ed2a91405d85c6f49d3b6745e752e401f22))
- **suggestions:** both halves of a changed line are decided together, however one of them is ([2227a217](https://github.com/Slatebox/slatebox/commit/2227a21725a9aa8893cb6facf1b75595d1cc90e4))
- **suggestions:** an Undo that can't put a line back says so, and undoes the rest ([8b7c3c0b](https://github.com/Slatebox/slatebox/commit/8b7c3c0b32a74401d43e0e7bee467f348f8a450a))
- **design:** 3D on a step of a published design is somebody's, also in a presentation planned before ([ec9419c3](https://github.com/Slatebox/slatebox/commit/ec9419c36045763fdab922a9709dfcff4ba6f514))
- **courses:** a team exercise shows each person their own vote, and a second press takes it back ([42141bba](https://github.com/Slatebox/slatebox/commit/42141bba570d9edf3c3e6789344651ca461ff267))
- **courses:** the line over a course's slate can be read on a phone ([938fc282](https://github.com/Slatebox/slatebox/commit/938fc28212083724debf64ba8c3136d03f843262))
- **teams:** a question about a right says which team it is about ([ce14f993](https://github.com/Slatebox/slatebox/commit/ce14f99364f863ba7f48fe4938c85f6c782cb1cf))
- **teams:** asked about no team, no right in a team counts ([f8b22769](https://github.com/Slatebox/slatebox/commit/f8b227699c1293b18f8756775c589c877b4db70a))
- **teams:** a team's list of slates is of the team it was asked for ([a330a7f7](https://github.com/Slatebox/slatebox/commit/a330a7f78b8588cbd8b612c53d0695876960a440))

## [2.78.0] - 2026-12-26

### Highlights

#### Fixed

- **A slate keeps its look when Slatebox is updated.** After an update, a slate you had presented could take on a
  presentation style nobody chose: another background, other notes, added title cards. Updates now leave slates alone.
  If one of yours changed, open its Style and press Revert to original.
- **A slate opens without a pause.** With the design studio on, a phone stood still for about half a second as a slate
  opened. The studio's part now loads a little at a time, as the rest of the page does.
- **app.slatebox.com/presentations opens the library.** The address answered "page not found". It now opens the library
  with Presentations chosen, as /infographics opens its infographics.
- **An icon you pick looks on the slate as it does in the list.** Icons already on a slate, and any border you chose,
  stay as they are.
- **Where people let an agent edit directly, it can take back a change to an icon's shape.** Its undo was refused, and an
  icon it had deleted could not be brought back. The icon returns with its own outline and size.
- **An embedded slate shows only the slate.** An embed drew a small map that marked the wrong part and a zoom control
  that did nothing. Both are gone from embeds.
- **A slate no longer works in the background each time a pointer moves.** The page around it was drawn again at every
  move of anyone's pointer, your own too. That made old computers slow.

#### Changed

- **"Presentation", not "talk".** Where the app spoke of a slide presentation as a "talk" (a notice when 3D can't be
  shown, the published presentation, two library presentations, the agent's words), it now says "presentation". A talk
  with the agent stays a talk.
- **Import larger files.** Import a diagram takes photos up to 80 MB and other files up to 20 MB, where it stopped at 5 MB. A large
  photo of a whiteboard is made smaller in your browser before it is sent, and small handwriting stays readable. HEIC photos can be
  chosen where the browser opens them. The window shows how much has been sent, and Cancel stops it. A file that is still too large,
  a PDF with more than 100 pages, or a screenshot too long to read in one piece is refused with its size and what to do, before the
  agent is asked. If you host Slatebox yourself, let your proxy pass 20 MB.

### Added

- **design:** one call of a design step, for the workbench on a test site ([c4e0d4ce](https://github.com/Slatebox/slatebox/commit/c4e0d4ce90266f057f439ae05c339aa0a835a950))
- **import:** photos up to 80 MB and other files up to 20 MB in Import a diagram ([4efadda5](https://github.com/Slatebox/slatebox/commit/4efadda54f84980d32c14121d4df3f8cbbef609c))

### Changed

- **canvas:** the page is not drawn again at every move of a pointer ([b137e0e9](https://github.com/Slatebox/slatebox/commit/b137e0e94de651e07ed7456d728da3eb8c2462e4))
- **design:** the studio's part of a slate's page runs in slices ([5295c6a2](https://github.com/Slatebox/slatebox/commit/5295c6a23759db1e9458723a49ea143542ebb875))

### Fixed

- **slatebox:** install the signed 2.76.3 image ([b7a96d76](https://github.com/Slatebox/slatebox/commit/b7a96d761a738db715f676d1e5dc9d609aabc67a))
- **library:** /presentations opens the library with Presentations chosen ([e9b42261](https://github.com/Slatebox/slatebox/commit/e9b422613943bab5e709ce5009f9a0fac4ec5aa0))
- **words:** say presentation, not talk, for a slide presentation ([3bccb5d2](https://github.com/Slatebox/slatebox/commit/3bccb5d270b297d28df385baca798b723d9b298e))
- **library:** show a presentation by one of its steps, not by its whole slate ([423ba6b2](https://github.com/Slatebox/slatebox/commit/423ba6b2973f874e22f89803219f6309aff11849))
- **library:** room around the drawn step, and its page says it shows one step ([5dc9a1fe](https://github.com/Slatebox/slatebox/commit/5dc9a1fe3a6fd12be4589148e3cf76033e9ebceb))
- **3d:** a slate's 3D settings of a later release outlive a save that does not know them ([7d35cdb1](https://github.com/Slatebox/slatebox/commit/7d35cdb10125908e07af2c38e423b9f626ed5817))
- **shapes:** a new icon looks on the slate as it does in its list ([b044d58d](https://github.com/Slatebox/slatebox/commit/b044d58d282bbdd63d5946a6c7c57d08a7f61f76))
- **undo:** an agent's undo puts an icon's own outline back ([d717e6bf](https://github.com/Slatebox/slatebox/commit/d717e6bfb6995a536d074562c52d02001e3f56cf))
- **shapes:** a kept suggestion saves the look it was shown with ([5a878c2d](https://github.com/Slatebox/slatebox/commit/5a878c2dd8975d3d4f15bd258a692227c60e2d78))
- **embed:** an embedded slate has no small map and no zoom control ([a1ca250a](https://github.com/Slatebox/slatebox/commit/a1ca250aa6e6adffb2f088313e6926962536a82c))
- **undo:** an agent that suggests is told how its kept work is taken back ([9914668c](https://github.com/Slatebox/slatebox/commit/9914668c8019b8966d28f084315561d69aca7b93))
- **import:** a diagram file made of many names takes a quarter less memory to read ([66368b1d](https://github.com/Slatebox/slatebox/commit/66368b1d087e2e3f3f15fb8a9973b83aae9fd2c9))
- **style:** an update never puts a presentation style on a slate by itself ([cd84844a](https://github.com/Slatebox/slatebox/commit/cd84844aac900112fee9df48e90e536e0df1efec))

## [2.77.0] - 2026-12-26

### Highlights

#### Fixed

- **A published design keeps its page.** What runs past the edge of a flyer, card or post is cut there for the people who open the link
  too, and its words break where yours do. The page's name and size are not shown while you present. Publish a design again to give an
  older one its page.
- **A flyer opens as a flyer.** A published design of one page is the page alone: no steps, no counter and no Play. One of several
  pages shows one page at a time and counts them. Publish it again to give an older one this.
- **Round drawings stay round.** A drawing in a design is no longer cut flat at the top of a curve.
- **Publish tells you which photos stay with you.** Where a presentation goes out without the photos on its slate, Publish says how many
  before you press it. A place in a design that still waits for a photo is a plain area for visitors, without its words.

### Added

- **present:** Publish says how many photos stay with their maker ([1b334817](https://github.com/Slatebox/slatebox/commit/1b33481743faa661a1bb0e2039579f0ec0f8c6e2))
- **design:** words on a design are put right where one reading is left, a line speaks to its reader, and lines of one kind are marked ([a7a3549a](https://github.com/Slatebox/slatebox/commit/a7a3549a01f2946bf9f60304c1f4aa1e52e645c1))
- **design:** languages and peoples begin with a capital ([840944e8](https://github.com/Slatebox/slatebox/commit/840944e8bcf62d4564e17cb015729ce3467e1ac8))
- **design:** ideas prefer type, patterns and plain objects, and leave their own cat or house to a photo ([2046669a](https://github.com/Slatebox/slatebox/commit/2046669ae1d96ace1a3b410a3d10497ec2e66b57))
- **design:** corrections by plain sentence, and waiting designs answer to what is said ([7e8b78b9](https://github.com/Slatebox/slatebox/commit/7e8b78b99fe9d06b0db816cc1ee1a32b3ee7af4e))
- **design:** more of what people type, with a question where it may mean two things ([cd8eef72](https://github.com/Slatebox/slatebox/commit/cd8eef72a144b30ca1d5fbe17b071daadac80925))
- **design:** a clause gives only its last word, a weekly night stays weekly, another place is asked about ([e708be74](https://github.com/Slatebox/slatebox/commit/e708be7424a389c1019aed52d1740715664797bd))
- **design:** "change the color to pink" and "the color is wrong" are read too ([d8b16adb](https://github.com/Slatebox/slatebox/commit/d8b16adbb4e89553e764a76b09cf2835d057772c))
- **design:** an empty place for a photo has Add photo in its bar, and its waiting words are in no file ([d495dd90](https://github.com/Slatebox/slatebox/commit/d495dd9019452f1a92e7fd773753ec6a3b4ddcbb))
- **design:** a page uses the room it has, and the way to answer reads across a street ([47e56cd8](https://github.com/Slatebox/slatebox/commit/47e56cd89b7db7094a994f8d9679f4ecaa38ffb9))
- **present:** a published design of one page is the page alone, and several are counted as pages ([8b7fb4f4](https://github.com/Slatebox/slatebox/commit/8b7fb4f416d97c58b6555784258ee17787109e6d))

### Fixed

- **present:** a published design keeps its page ([09788efa](https://github.com/Slatebox/slatebox/commit/09788efa72f16e9ce5113d18ddcfb39a5f79426f))
- **design:** a handle and an address stay letter for letter; what they want of the design is not asked about ([7d6ac5e4](https://github.com/Slatebox/slatebox/commit/7d6ac5e4e0cf542adb419279bcfd6882ce1145b1))
- **design:** three designs whatever happens to a drawing, a place for their photo, and nothing drawn that nobody can read ([a8bc0ef7](https://github.com/Slatebox/slatebox/commit/a8bc0ef7ae7dfc17841650bc68419756f0611162))
- **design:** a few lines are not all small beside a headline; two rows of paper on a story ([ebca4550](https://github.com/Slatebox/slatebox/commit/ebca4550e06c0f5c950d98caf582b02901871b81))
- **design:** with nobody to choose, a page for a photo of theirs has its place ([19319896](https://github.com/Slatebox/slatebox/commit/19319896ee7625893d26d387015329d4f6330241))
- **design:** only a hard edge through small words counts as crossing them out ([a09b329c](https://github.com/Slatebox/slatebox/commit/a09b329c6725d58cbcda2920cf78ee68b0116046))
- **design:** an edge through small words is told to the repairs, and drops nothing ([3b3570d4](https://github.com/Slatebox/slatebox/commit/3b3570d4eb7866b2eb9c440f4a8b3f536fc58e40))
- **design:** a line that grows stays in line with its neighbors ([3411addb](https://github.com/Slatebox/slatebox/commit/3411addbc11c18a048f5859769c4089759d6e8c6))
- **design:** the phone rule for an agent's name comes with the studio's own parts ([29f8264f](https://github.com/Slatebox/slatebox/commit/29f8264fb9f0e7c82486f20facae5f15d08850a1))
- **design:** what people say around a correction is not printed ([0b861371](https://github.com/Slatebox/slatebox/commit/0b86137167171bd6e15b848895725eb41b42cd6b))
- **design:** a correction finds its line on the design that was made ([6ef4a624](https://github.com/Slatebox/slatebox/commit/6ef4a62491014c70394ee7b6503c95a133b7efdf))
- **design:** a small line put first stays inside the page ([71db74af](https://github.com/Slatebox/slatebox/commit/71db74af5c8340d7d2701843599406b30ff139d9))
- **design:** when, where, the price and how to reach somebody are never the smallest words; designs are named by what differs ([dbe52103](https://github.com/Slatebox/slatebox/commit/dbe52103c7cd36bda1811c8fa9d53027a2b6ad4d))
- **present:** a published design looks as it was made, with 3D on or off ([1c38439a](https://github.com/Slatebox/slatebox/commit/1c38439a9b6c25e8e6d59204f8eed71fcde1656b))
- **design:** a note's id is written escaped into the page's style rules ([d7915a32](https://github.com/Slatebox/slatebox/commit/d7915a3260e96d838ccb338e5c611d4d9fff2ef9))
- **design:** a drawing is not cut flat at the crest of a curve ([5f7b0d44](https://github.com/Slatebox/slatebox/commit/5f7b0d44786208e2a09c5d2997b29d8226e11d29))
- **present:** a page of a published design stands alone on the screen ([587e5f32](https://github.com/Slatebox/slatebox/commit/587e5f32612e44fdf6e0c71d4cbbfe986e1a20d0))
- **design:** a published design's pages play in the order they stand in now ([9a8cdd3a](https://github.com/Slatebox/slatebox/commit/9a8cdd3a7e1fe2b8cb47a5fb3e0af218dbd0d3e7))
- **design:** the server loads no ready-made design's kit at boot ([d1e89dd4](https://github.com/Slatebox/slatebox/commit/d1e89dd43144da967ca40723beee73bb320a8525))

## [2.76.3] - 2026-12-26

### Highlights

#### Changed

- **The app's first visit downloads less.** Parts that only some pages use now come with those pages.

#### Security

- Security fixes: update as soon as you can.

### Changed

- **first load:** words nothing in the first load says move out of it ([c17b11f2](https://github.com/Slatebox/slatebox/commit/c17b11f282e5bcd7768f6e82890f6b7256f0ee5a))
- **first load:** the fixed words of four pages come with them, not through a translation package ([934ae755](https://github.com/Slatebox/slatebox/commit/934ae7557d0ba7b639467e3fee47110b6225bcac))
- **first load:** the PDF library comes as its one built file, so its 176 small files leave the list every page loads ([bce764e0](https://github.com/Slatebox/slatebox/commit/bce764e08bc022ab32b6cfc585db18724a646a2c))
- **slate:** each Material UI part is imported by its own name, so a slate no longer runs the whole library ([438b3663](https://github.com/Slatebox/slatebox/commit/438b3663fe73ceac5c9caca2c2b6c02884a3d3a2))
- **first load:** sign-out brings its own few lines, not the board's notices; one pause needs no helper file ([826574e4](https://github.com/Slatebox/slatebox/commit/826574e47151162fd6629ec66f9da63bd3c00c51))
- **first load:** the rule that keeps a slate's lines comes with the canvas, which alone opens and sends what waits ([33636e31](https://github.com/Slatebox/slatebox/commit/33636e31a9491ed0cce332993636f33bc31d9939))

### Fixed

- **lti:** "Is this your first time here?" stands on a page where nobody is signed in ([df3eea42](https://github.com/Slatebox/slatebox/commit/df3eea42cc93adf81da767508878b9cf8995f955))

## [2.76.2] - 2026-12-26

### Highlights

#### Fixed

- **The 3D button answers on every step.** While presenting, pressing 3D on the last step did nothing once other
  steps were in 3D. Now the step on screen rises, the first and the last too, and another press settles it.

### Fixed

- **slatebox:** install the signed 2.76.1 image ([af17ae5d](https://github.com/Slatebox/slatebox/commit/af17ae5d57b378a644ef37d72bca3dbcd00b359e))
- **canvas:** settled note sizes are written only after a change of the person's own in this visit ([0afb7b85](https://github.com/Slatebox/slatebox/commit/0afb7b85214090d3dda3acf2781704d64a1f24af))
- **canvas:** held note sizes wait until the page is back in its live room; a teammate's size wins ([931b572f](https://github.com/Slatebox/slatebox/commit/931b572f98cf1e028b3597e05781bbcdb358f403))
- **canvas:** a held note sized since it was told leaves the save base as it is ([c7b02f5e](https://github.com/Slatebox/slatebox/commit/c7b02f5ed030f2527ff1430d5f8a4b201d5d5ff5))
- **present:** the 3D button raises whichever step is on screen, the last one too ([9ead73f1](https://github.com/Slatebox/slatebox/commit/9ead73f1c7621d1173865e873d4926e3c6a5ad03))

## [2.76.1] - 2026-12-26

### Highlights

#### Security

- Security fixes: update as soon as you can.

### Added

- **lti:** an administrator can say who a launch belongs to ([b3950b3e](https://github.com/Slatebox/slatebox/commit/b3950b3ed05913e37088a93e30badd710d59d73e))
- **classes:** a student's page asks who is here while their school says whose the account is ([a54e7fd9](https://github.com/Slatebox/slatebox/commit/a54e7fd97bd9be1acd648655626349baac739f54))
- **classes:** the same student after all ([dc87ac06](https://github.com/Slatebox/slatebox/commit/dc87ac0670ba4a598698920bc7fbc0429ad4cc45))
- **classes:** a comment not posted yet comes along when two accounts become one ([15274d7b](https://github.com/Slatebox/slatebox/commit/15274d7bf76af7303f236fc1829e4dbe7c97462f))
- **classes:** deleting a student includes every account of theirs ([c6bc8348](https://github.com/Slatebox/slatebox/commit/c6bc8348a31497c5edfd38a4cba317d253693383))
- **classes:** a student with two accounts is listed once ([8b80ed78](https://github.com/Slatebox/slatebox/commit/8b80ed78ed16aca0f2ae8d42b8b6122aef2e2be1))
- **classes:** roster work has a time limit and asks before each write whether it is its turn ([b408a3c0](https://github.com/Slatebox/slatebox/commit/b408a3c0954cf4ba249fc96245e539e5388c0cb0))
- **classes:** the hourly roster job keeps a list of deleted accounts ([4bb9f6c1](https://github.com/Slatebox/slatebox/commit/4bb9f6c130ba7a573c93914c4d074de8f79391d2))
- **classes:** the hourly roster job logs a number ([cbf2cf14](https://github.com/Slatebox/slatebox/commit/cbf2cf14103923fbf521b6f356c9212b0314b2a6))

### Changed

- **lti:** starting with an account of one's own uses the same way in ([a737bc08](https://github.com/Slatebox/slatebox/commit/a737bc082ce4ff06a76b46b8413547d5f4d22206))
- **lti:** the launch pages share one way in ([ca65b26f](https://github.com/Slatebox/slatebox/commit/ca65b26fccee2b5912b4c6f249721c43da54f3e6))
- **library:** copies from the library follow one rule ([1c51e626](https://github.com/Slatebox/slatebox/commit/1c51e6261a53a4bf03a6598edea0dda526370c37))
- **classes:** the sign-in words and checks stay in the shape the older ones have ([d24124a5](https://github.com/Slatebox/slatebox/commit/d24124a5c6c3c07c43c513a3c5990c604083c2e8))
- **classes:** the list's index is declared with the others ([d0a24227](https://github.com/Slatebox/slatebox/commit/d0a24227fa676fe1e8506e83ccd72dd4c67f236c))
- **classes:** which fields the hourly roster job writes ([753d3e2c](https://github.com/Slatebox/slatebox/commit/753d3e2c3a83138c4f25721c3ce630e6e6aab437))
- **first load:** what only a student's page needs comes on its own chunk ([575e9474](https://github.com/Slatebox/slatebox/commit/575e94743f89647859a8d1c8d56bec42962b5b5d))

### Fixed

- **slatebox:** install the signed 2.76.0 image ([2664ff67](https://github.com/Slatebox/slatebox/commit/2664ff67ec60bc14f8f8477b6cbb4d1dd70bd755))
- **classes:** the question on an open page is answered at once, and an ended session says why ([6f82f16d](https://github.com/Slatebox/slatebox/commit/6f82f16dda410f71ae8642cd6747b77574edb8c2))
- **classes:** a slate's page names it once the app has drawn it, for a class account ([887416db](https://github.com/Slatebox/slatebox/commit/887416dbdeae9383404086011b7ae8d33f505d22))

## [2.76.0] - 2026-12-25

### Highlights

#### Changed

- **See signups while billing loads.** Admin opens with daily signups, accounts, plans and the library. Payment
  reports and usage can arrive separately. Choose a week or a month, then tap a bar or use the arrow keys to see
  a day’s count. The other Admin tabs now include charts for the reports available on that server.
- **Try your own slate in 3D.** Members who request personalized tips on Slatebox Cloud can open a slate in 3D
  or try a stage layout, a presentation step and a printable tag with an agent. At signup, see an example before
  deciding about email. In Admin → Email → Campaign, preview a sample member’s mix by role, goal and activity.
  In Growth, compare saved work over seven days for members offered a tip and those in the comparison group.

### Added

- tailor email tips to 3D work and stage Design Studio behind its release switch ([db90c1cc](https://github.com/Slatebox/slatebox/commit/db90c1cc541da5d4eb4aebedbb42f887fa53e88c))
- preview a personalized mix in Admin with sample goals and activity ([c1909f7d](https://github.com/Slatebox/slatebox/commit/c1909f7d2b7fb566e80becb3cc0604ee9dacce73))

### Fixed

- **slatebox:** install the signed 2.75.0 image ([c0691994](https://github.com/Slatebox/slatebox/commit/c0691994bd79aba01f2667a929341cd28c8c3bc9))
- isolate private Studio rendering, keep chart styles static and register the regression tests ([4a2037c1](https://github.com/Slatebox/slatebox/commit/4a2037c1e790e96e4c3dfbf684212f01d5d5b9e1))
- give the admin email preview the full phone width and announce the active format ([235c1682](https://github.com/Slatebox/slatebox/commit/235c16826340ffad82740c5d60c4e62a6a63323d))
- fit every filter on the narrow Studio pages linked from personalized tips ([80d507da](https://github.com/Slatebox/slatebox/commit/80d507da477e03da8c4d62d88e3447c9afa5be1d))

## [2.75.0] - 2026-12-25

### Highlights

#### Changed

- **A cylinder is round in 3D.** Database, Search index, Cache, Persistent volume and Data store from the shape menu stand as real round
  bodies, and Deployment node as a box. So do those on slates you already have, and it is the same in a presentation, a 3D print and a
  CAD file. A note you put on one lies on its lid, and its name makes room for it. Set the height with the arrows or by chat. In the
  3D card, **Shape** makes other notes a **Cylinder** or a **Box**, and **Flat outline** lays them flat again. On a slate that has a
  real size, files stay as they were until you choose, and **Ready to make?** then says first what changes.
- **Turning a note shows guides.** While you turn one by its rotate button, dashed lines show when it is level, upright or at 45 degrees,
  and when it lines up with another turned note. It holds there for a moment; turn slowly for every degree in between.
- **Two clicks on the rotate button set a note straight.** Several notes turned together go back together, and one undo brings the turn
  back.

#### Fixed

- **Undo takes back your own step only.** When a teammate or an agent changed something just before or while you pressed Undo, their
  change could go with yours, or come back on one page and not on another. Undo and Redo now leave what others did in place.
  Bring to front and Send to back are not covered yet: if someone else has changed the slate since, Undo may pass over them.
- **The dots around a note go away while it turns.** They stayed behind until the note was let go. They now come back beside it when it
  rests, also after a resize.
- **A published presentation shows your notes as you made them.** Gradients, shadows, glows and lines in a size or color of their own
  reach the people who open the link. So does the background: its color, gradient, glows and paper grain. With 3D switched off, the
  background comes along too, with its color and gradient. Publish a presentation again to give an older one these looks.
- **A slate of one or two notes presents in 3D too.** Press **3D** while you present it, as on any other slate. The people who follow
  along and everyone with the published link see it as well.
- **Publish waits for your last change.** A change that is still being saved when you press Publish is in what you publish.
- **Copies of a group are a group of their own.** A copied group stayed one with the notes it came from, so moving one moved both. That is
  so whether you copy it, duplicate it or ask for it by chat. A copy of one note of a group is in no group.
- **A browser that keeps nothing still opens Slatebox.** With cookies and site data blocked, a slate or the library stopped at
  "This page stopped working". Every page opens and works now, and keeps things for as long as it is open.
- **A presentation in 3D keeps its notes when you save it.** In a PDF or PowerPoint, a step whose view
  is tilted had its words and none of its notes.

### Added

- **3d:** the card, the check and the docs know a cylinder and a box ([c6b1c49c](https://github.com/Slatebox/slatebox/commit/c6b1c49cf785b3bf379112fdb44b1f2727cc00b6))

### Fixed

- **slatebox:** install the signed 2.74.1 image ([9f935f12](https://github.com/Slatebox/slatebox/commit/9f935f123f7744f8171bbd06d841a46437aa28ad))
- **present:** a published presentation shows a note's gradient, shadow, glow and lines of their own ([03916245](https://github.com/Slatebox/slatebox/commit/039162450e93f596df015cdbd7434aa34fdf0286))
- **present:** a slate of one or two notes presents in 3D too ([d29d5200](https://github.com/Slatebox/slatebox/commit/d29d520058b7ba1825c2ac9d1108e1dc6ae51474))
- **present:** a published talk of one or two notes loses nothing its slate shows ([4980f422](https://github.com/Slatebox/slatebox/commit/4980f422645493946d35ee445a03abfc7f09f67a))
- **present:** a talk of one or two notes can be published beside what Publish again checks ([26eda0d0](https://github.com/Slatebox/slatebox/commit/26eda0d0f950299a01b9ab838733c19089742614))
- **present:** a small talk led live keeps its own look on the live stage ([d04c1ef7](https://github.com/Slatebox/slatebox/commit/d04c1ef75e240d114828e3b7435c2535fe7046fa))
- **present:** a small talk that is published shows what its page showed ([61f482b9](https://github.com/Slatebox/slatebox/commit/61f482b9dbd0acc5d5d8e8b470ade142da3c81fe))
- **present:** Publish waits for a change that is still being saved ([c3e68528](https://github.com/Slatebox/slatebox/commit/c3e68528f7489111c83a971f5c73008963013ca5))
- **present:** a published presentation shows its background's gradient, glows and paper grain ([5fdcde09](https://github.com/Slatebox/slatebox/commit/5fdcde092b668495e02aaff35331fa2fc6cd6a20))
- **storage:** Slatebox opens and works in a browser that refuses it session or local storage ([2cf20f1f](https://github.com/Slatebox/slatebox/commit/2cf20f1f96cd503eb9925ef9e5292bc96036037d))
- **3d:** a hole made over a cylinder goes through it ([d3ac74dd](https://github.com/Slatebox/slatebox/commit/d3ac74dd750301558aa2377f37c22cd3ca140324))
- **3d:** the card chooses Cylinder, an old Drum stays a talk's, and Ready to make? says a chosen body first ([21b1de79](https://github.com/Slatebox/slatebox/commit/21b1de79d17ff8b9d3373f2a04e588e1c5530d0b))
- **3d:** what the card, the docs and the changelog say of a cylinder on a slate without a real size ([733d364e](https://github.com/Slatebox/slatebox/commit/733d364e6fdafbd29d11d9e8363ff0fbad2874d9))
- **present:** a published presentation keeps a note's group in 3D ([a59dd91f](https://github.com/Slatebox/slatebox/commit/a59dd91fe91a082843d7d7de1f5a2f2e5f843697))
- **undo:** undo and redo take back a person's own step only, on the engine that does so ([e9bf0ff6](https://github.com/Slatebox/slatebox/commit/e9bf0ff6197cc16b559477bb86b48832145527d4))
- **present:** a published talk has its slate's background, and a small one its live stage ([1e108d92](https://github.com/Slatebox/slatebox/commit/1e108d92271f0ccc57f19906e2bf7c5a6a64a8f8))
- **presentations:** a step in 3D keeps its notes in a saved PDF or PowerPoint ([734f34ed](https://github.com/Slatebox/slatebox/commit/734f34edec5513a507a92fe256b743f343fc721f))
- **presentations:** a published background without a color of its own is on white, its gradient kept ([f9aff0f6](https://github.com/Slatebox/slatebox/commit/f9aff0f68e1cee88dc51e021245e912e3f540adf))

## [2.74.1] - 2026-12-25

### Highlights

#### Security

- Security fixes: update as soon as you can.

### Changed

- **first load:** the page for an unknown address loads when it is shown ([689087d9](https://github.com/Slatebox/slatebox/commit/689087d9182274bb4a58f9df99f0766cc77cdd4b))

### Fixed

- **slatebox:** install the signed 2.74.0 image ([81e6f82d](https://github.com/Slatebox/slatebox/commit/81e6f82d06ae93990ca12ead1b50e398a3e6f722))
- **sync:** what is open asks again when a read fails, and ends with its person's right ([862f3e8b](https://github.com/Slatebox/slatebox/commit/862f3e8be8ea4ba852e306da57131df732a4ddf4))
- **sign-out:** what this browser keeps for a person goes with them ([36dcf452](https://github.com/Slatebox/slatebox/commit/36dcf452ebdd20577377680377cb1572ea0e146d))
- **sharing:** a link's rows are read for certain, or the answer is no ([074f8a58](https://github.com/Slatebox/slatebox/commit/074f8a58834728c9980c4c2a5ddc5312da674f39))
- **slates:** a new slate starts at an address the server gave the page ([5989c243](https://github.com/Slatebox/slatebox/commit/5989c243b1270fe6d473ddafcc3b858d881f141b))
- **models:** a key is checked the same way in every box it is typed into ([6bae6f9e](https://github.com/Slatebox/slatebox/commit/6bae6f9ea893a91694aba924058b5cea3d9e0f14))
- **canvas:** a page follows its slate's saved edits, and a board off its slate keeps its notes out of sight ([bef60ab1](https://github.com/Slatebox/slatebox/commit/bef60ab11a79e27b28bd5f0c1321cd034327b3d2))
- **accounts:** one person gets one account, also when two sign-ins arrive at once ([59ae5642](https://github.com/Slatebox/slatebox/commit/59ae564297c1f74a84d5038d243543024bd50d04))
- **classes:** a school ID that comes with another name waits for the teacher ([4e99fe66](https://github.com/Slatebox/slatebox/commit/4e99fe66f1f745b36c534a2c4e96fee0a8bb0cc1))
- **courses:** a slate is read for a course with its reader's own rule ([4621731d](https://github.com/Slatebox/slatebox/commit/4621731de5e54f4aef779e99adad6d09f47fa469))
- **models:** every value compared in a key box counts as one try ([cd3a5c5f](https://github.com/Slatebox/slatebox/commit/cd3a5c5febcee26294caa9330bc989367dbfae06))
- **classes:** staff and launches keep the name they came with, and a traded session keeps where it came from ([bb9cd71e](https://github.com/Slatebox/slatebox/commit/bb9cd71e2221b3428a65f2aa91ab4bab051067a2))
- **present:** a published presentation goes by its slate's boards as they are now ([47a37524](https://github.com/Slatebox/slatebox/commit/47a37524103ca69764027b3a26e8bbee96632805))
- **lti:** the school sign-in hands the computer on as a class card does ([60aeeea7](https://github.com/Slatebox/slatebox/commit/60aeeea71d89711abaf4b7644450eeadfd2a2383))
- **live:** Not me hands the computer on as a class card does ([0650aa4f](https://github.com/Slatebox/slatebox/commit/0650aa4f12cd300ec222a7c63f38833910882a69))
- **sign-out:** the menu's Sign out knows whose words it clears ([c270ec00](https://github.com/Slatebox/slatebox/commit/c270ec0074329f9ddecdc39aa9bf49fef1229bf1))
- **present:** a talk published again shows a board that came after its first publishing ([aad24a18](https://github.com/Slatebox/slatebox/commit/aad24a188ed3d9c0a800c58441b6444966f9e776))
- **library:** a library presentation goes by its slate's boards, as somebody starts there ([c0ec674d](https://github.com/Slatebox/slatebox/commit/c0ec674d0f262d494fe55ecac482224326d9d43c))
- **copies:** a copy of a slate holds what its copier may see of it ([64b9b5c4](https://github.com/Slatebox/slatebox/commit/64b9b5c46a3d0c28ae180a37ed26650d58bf01ba))
- **library:** a library course is read without what is said once a check is answered ([212d2705](https://github.com/Slatebox/slatebox/commit/212d27055502ca6e2778e6d86bdfb00a2844e0f6))
- **library:** a guest copies a library item as a reader sees it, and every copier is told what was left out ([9f719c17](https://github.com/Slatebox/slatebox/commit/9f719c177f2b63d243d7c4371d839de8254bb9d6))
- **pictures:** the words of a picture search are read in a few milliseconds ([87f0aded](https://github.com/Slatebox/slatebox/commit/87f0aded3a6233f48b5b85b0b6c5ffe823fdf767))
- **classes:** the activity log keeps who answered about a renamed person, and how ([3aea43cc](https://github.com/Slatebox/slatebox/commit/3aea43ccaa4b61357893d6e8c6629c86f2de2a2b))
- **sync:** a team's list of people refused for want of the right comes once the right is there ([cabf5fda](https://github.com/Slatebox/slatebox/commit/cabf5fda9116412a86c7b04a72401dae0d903787))

## [2.74.0] - 2026-12-25

### Highlights

#### Added

- **Run a live tabletop with your team.** In Courses, choose one of ten scenarios, from a vendor breach
  to an agent sharing a private summary. Bring your team into the same project, collect private responses
  and vote on what to do as each of four updates arrives. The facilitator can record the decision and why
  the team made it.
- **Keep a record of the exercise.** Team admins can review decisions, participation and follow-up actions
  in Compliance evidence. The report distinguishes a completed rehearsal from one that ended early.
  Agents can contribute, and each participant earns credit through their own ideas or votes.
- **Pick up an unfinished course.** On Slatebox Cloud, people who signed up for personalized tips can get
  one reminder after three days away. It shows the badge and what remains, with a link back to the course.
  The reminder takes the place of a regular tip.

### Fixed

- **slatebox:** install the signed 2.73.2 image ([a101273f](https://github.com/Slatebox/slatebox/commit/a101273f2e442aad7e8f3f3d1dc9624677327852))

## [2.73.2] - 2026-12-25

### Highlights

#### Fixed

- **Opening a slate loads less.** The Ask Slatebox panel for somebody who has yet to sign in, with its voice and mentions, now comes after
  the slate, or at once when it is opened. Since 2.72.0 it was part of every slate's first load.

### Changed

- **canvas:** Ask Slatebox's panel comes when it is opened, and an empty picture place is told by code ([05f92e5c](https://github.com/Slatebox/slatebox/commit/05f92e5cd28ca63b527f2934ff5100ba67938251))

### Fixed

- **slatebox:** install the signed 2.73.1 image ([1b941cd4](https://github.com/Slatebox/slatebox/commit/1b941cd42fe55dd2b44408932f1c2bb8934378ad))
- **canvas:** the mark of an empty picture place stays hidden where nobody has looked for words ([5bfe0ac6](https://github.com/Slatebox/slatebox/commit/5bfe0ac6e13726eebc069abbc27cdc955d39ef1f))

## [2.73.1] - 2026-12-25

### Highlights

#### Fixed

- **Opening a slate takes the browser less work.** Since 2.72.0 it spent twice the time on styles while a slate was drawn, for rules only
  a page of a design needs. A slate without one no longer pays for them.
- **Agents paused on a slate stay paused for imports and settings too.** A Mermaid or draw.io diagram, a background or a line color from an
  agent now waits as its other edits do. On a slate where agents suggest, an import is a suggestion you keep or discard. A diagram your
  repository keeps up to date on your own slate still updates by itself.

### Changed

- **canvas:** an ordinary slate no longer pays for the style rules of design pages ([a4f06b62](https://github.com/Slatebox/slatebox/commit/a4f06b624165aad0b4a33ec6844f0530dba1c8dd))

### Fixed

- **note bar:** on a phone the bar stands under a card at the canvas's top, not over its button ([0b1e6a83](https://github.com/Slatebox/slatebox/commit/0b1e6a83bb0a5400ed457c6e22fc3023a2e8f7b1))

## [2.73.0] - 2026-12-25

### Highlights

#### Added

- **The original sticky note is back.** Its lower left corner curls up, and the curl keeps its size however wide or tall you make the note. A new slate's notes are this one, with its shadow and no border, and a note grows as you type.
- **A note can have no border.** Thickness starts with None, and one press on a thickness, a line or a color brings a border back. The note's shadow is chosen in the same place, None included.
- **Say it in the chat.** "No border", "can you remove the border?", "make it borderless" and "take the shadow off" change the notes you selected, or all of them. A line you drew as a shape keeps its own.

#### Changed

- **The slate menu is shorter.** At most nine lines for almost everyone, the rest one step in: Run a session, Versions and
  sign-off, Import and export, Connect, and Make a copy or course. Vote and timer, Private ideas and Present to everyone here
  wait until someone else is on the slate, and say so. The owner's link is in Share; on a private slate, press Private beside
  the name. See it in 3D has left the menu: press **3D** beside the zoom control.
- **One sticky note everywhere.** A pasted list, a mind map's ideas, revealed private ideas, notes from a photo, Miro or tldraw, and the sticky notes your agent adds are all this note. Cards, flowchart steps and boards stay as they were, and so does every note you already have.
- **Pictures match the canvas.** PNG, PDF, PowerPoint and shared previews draw the sticky note's own shape and shadow. A note without a border has none in draw.io and Excalidraw files either.
- **People in a slate's call are circles again, and larger.** Your camera fills a round picture in the canvas's corner, with a ring
  in your color, your name under it and a small badge while your microphone is off. Whoever speaks gets a second ring, and with
  many people in the call the circles get smaller, then "+12" opens the list of everyone.
- **The call's buttons are round and stay where they are.** Microphone, camera, more and leave stand in one bar, the same size with
  the camera off or on, and nothing under your pointer moves when a camera starts.
- **One listen button at a time.** During a slate's own call, Listen to this huddle is a round button beside the call's others, and
  Listen to a call steps aside until the call ends.
- **Huddle settings are tidier,** and open even where no microphone or camera is found.

#### Fixed

- **A presentation leaves out the lines to a note its board still hides, with their words.** The note was left out before, the line to it
  could stay. A published presentation of a course's check never shows more than the check itself, also when it was published earlier.
- **A published presentation has the words on its lines.** Visitors now see them where you put them, with 3D on or off, and a line's
  ends stay at the spot you gave them. A long note is there to its end: up to 10,000 characters, where it stopped at 2,000. If a note or
  a line is longer than a published presentation can hold, you are told when you publish. A presentation you published before changes
  when you publish it again.
- **In the Stage style, a talk's title and "Open the slate" are on the screen of a phone held upright.** Before, the title was
  cut off at the side and the button was off the screen.
- **Reload the page while you present to everyone, and the talk goes on at the same step.** Before, it took everyone following
  you back to the start.
- **A presentation fits again when you change the size of its window.** Before, the step on screen was zoomed twice: its notes
  stood past the edges or too small until you went to another step.
- **Boards name the person who did it.** A card moved anyway and a rule's line now say your first name. Before, they called a
  signed-in person "a guest" or "Someone", and a student by a made-up username. On a class's slates a student is now
  "a student". In a team with classes, first names are only for its teachers, owner and admins. Everyone else there is
  shown by username, or "someone".
- **The bar under a presentation in a light style can be read too:** Editorial, Sketchbook, Journey and Calm. Its white arrows
  and link stand on a darker glass.
- **You know when others can't hear you yet.** If you join a slate's call with your microphone off, one line says so, with a button
  that turns it on. Slatebox never turns it on for you. If you may only read the slate, it says that you are listening.
- **Your microphone stays as you left it when someone turns on the first camera.** The call moves to a video room then, and the
  move could turn a microphone on or off.
- **Your camera goes off the moment you leave a call,** also when you leave while the call is still turning to video.
- **Your camera goes on only for the yes you gave.** After a camera was refused, it could go on by itself when somebody else turned
  on theirs later. And if two people say yes at once, both cameras now go on.
- **A press on the camera counts while the call is turning to video.** It was lost when somebody else had just turned on theirs. Now
  your camera goes on once you are in the video room, and a second press before that takes it back.
- **Your browser blocks the camera? Slatebox says so,** and a call that can't turn to video says why in plain words.
- **On a new slate, a call never covers Add a note.** The start card moves out of the way while the call is on.
- **In a narrow window, the note you write stays clear of the call.** Your first note could open under the call's buttons, so you
  couldn't read what you typed. A note now opens where there is room, and the slate moves a little when the call would cover your
  words. Where there is too little room, the line about your microphone and the people wait until you are done with the note.
- **On a phone, or with Ask Slatebox open, the call is slim and stays that way.** Its buttons stand in one bar with the people small
  in one row, and a dot on the microphone's button says that others can't hear you yet. Nothing comes back over the note you just wrote.
- **Whatever you open lies over the call.** The + menu, a note's own bar and its menus, and every dialog are above it, so each of their
  buttons can be pressed.
- **A note's bar never covers the words you are typing,** with or without a call. Where there is no other place for it, it comes back
  when you are done writing.
- **A call that ended says so.** If everybody left just as you came back to the call, you no longer stand in it alone.
- **"2 people worked on this together" waits for the first note.** It stood over an empty slate's start buttons before anybody had
  made anything.
- **Leaving a call as it turns to video no longer ends it for everybody.** The people on their way to the video room are counted once
  they had time to get there.
- **When video runs out and the call goes back to voice, your camera goes off at once.**
- **The Huddle switch shows people, not a microphone.** It joins and leaves the call; your microphone's own button is in the call's
  corner.
- **A narrow window's bar keeps its buttons apart while a huddle is on.** They ran into each other; Huddle settings are behind More
  in the call's corner there. On the narrowest phones, Add, Ask Slatebox and Huddle stand clear of each other too, with or without a huddle.
- **A line you add from the + menu is visible.** So is a note you change to the Line shape. The line had no thickness and
  no height, so nothing was drawn, also not for the others on the slate or in a PNG or SVG. It is now 3 thick, in a gray
  that reads on a light and on a dark canvas, and it comes without the note's shadow. The note you add after a line looks
  like your last note, not like the line. Pasting the style of a note without a border on a line leaves the line in sight, and so
  does an agent that takes borders off.
- **"Drop shadow" in the chat no longer takes a note's shadow off.** "Drop the shadow" and "remove the drop shadow" still do.
- **Someone who opens a slate through its project's link can follow a live presentation on it.** Before, the
  presentation never showed for them. Once the link is switched off, following it ends.
- **Exports are small enough to email.** On a slate with paper grain, a PNG could be 60 MB and a PowerPoint file 50 MB. They are
  now a small part of that and look the same. A PNG over 15 MB is saved with fewer pixels at 1x and 2x, and Export says so;
  4x keeps every pixel.
- **A photo upload is no longer refused as too slow because the server was busy.** Only the sender's own time counts.
- **Undo this run** on a recipe takes back what that run saved on its slates, and only that. A window first says what
  goes back and what stays: what people changed or stopped updating since, suggestions, boards, new slates and what was
  sent outside Slatebox. It names the day until when you can undo the run. Runs from before this version can't be undone this way.
- An agent can undo a recipe's run for you, where you could undo it yourself. It asks you first, and says what goes back
  and what stays. The run and the slate's history say which agent did it, and for whom.
- If Slatebox can't work out what an agent's undo or redo would remove, it asks before it goes on.
- **A live talk keeps its steps until it ends.** After its presenter reloaded the page, an automatic presentation could have other
  steps than everyone following saw. Steps you set yourself now show as you set them on the presenting screen too, live or not.
- Someone's recipes, and the webhook deliveries they had queued, wait while their account is turned off by their company's directory, and go on when it is turned on again.
- **3D pressed while Slatebox's plan waits to be used is kept.** On a slate's first showing, going on before the plan was ready and
  then pressing 3D said that it could not be saved. The plan now has the step about the same notes in 3D, and where it has none, the page says so.
- A guest who signs in with Google, GitHub or Microsoft from their own slate comes back to that slate, open to edit. It could
  say "This slate is private" although the slate was already theirs.
- The card that offers a guest to save their work now comes every time after Keep changes.
- One card at a time at the bottom of a slate: "Bring a teammate" waits until the save card is closed, and neither comes up while you type.
- A board opens in view for people whose browser hides cookie notices (an ad blocker, an extension). On a wide screen it
  could open with every note off the screen. The page also keeps no empty strip for a notice nobody can see, and what
  waits behind the notice at the foot of the screen shows. Hiding the notice never counts as an answer to it.
- The lower left corner of a board is one tidy stack again. A line such as "Give Pros a limit of 2." lay half hidden under Listen to a call and stayed there; now it stands above it, and it goes away after a moment.
- **A knowledge check opened from a course shows its whole question**, on as many lines as it needs. Before, a phone cut it to a
  few words, and a wide screen cut a long one. The board starts below it, also once the result is there, and the Move button no
  longer lies over the question or the score.
- A guest who signs in keeps their slates when the page is reloaded or closed before they came over: the next page of that
  account brings them. They stayed behind.
- A guest's time on a course is added to their account once, also when the server stopped partway and the account asks again.
- 3D on a slate that holds only boards, words or pictures no longer covers it with a card. The slate stays in sight and
  can be turned, and one quiet line says what stands up in 3D. Close it and it stays away for the visit.
- Pressing Present again keeps your speaker notes.
- When two tabs or two people change the same words of a presentation, the second is told it changed in the meantime and keeps what they typed. Before, the last save won without a word. Changes to different words both stand.
- A link that starts a presentation waits for the boards on the slate.
- **3D that is too slow for the computer just then says so.** In a presentation, pressing 3D while the computer was busy did nothing you
  could see. Now a sentence says that the presentation plays flat, the button is not lit, and pressing 3D again really tries again.
- **3D pressed in the second a new plan arrives is kept.** The page could say that 3D could not be saved. It now reads the new plan and
  puts the step about the same notes in 3D there, and never a step about other notes.
- Without an account you can add a Mermaid diagram to a slate you may edit, as the Mermaid window says. It was refused
  with "Create an account to do this."
- Signing in from an open slate in a window of its own no longer leaves its board empty until the page is reloaded.

#### Security

- Security fixes: update as soon as you can.

### Added

- **canvas:** a new slate's note is the original sticky note ([c378c9bc](https://github.com/Slatebox/slatebox/commit/c378c9bcd1a52cee424b109a92d8c4dccfe85111))
- **style bar:** a border can be None, and the shadow is beside it ([23ed65aa](https://github.com/Slatebox/slatebox/commit/23ed65aa136557d3c319b6b9c4dc8e8624cc7d7b))
- **pictures:** the sticky note in server pictures, SVG, PDF, PowerPoint, covers and the first view ([81888098](https://github.com/Slatebox/slatebox/commit/818880983edb7c4d0abc30b5c999391778394ae2))
- **agents:** a sticky note an agent, a list, a mind map or an import makes is the same note ([2b61aa3f](https://github.com/Slatebox/slatebox/commit/2b61aa3feddb736f675f77ee0f8b9ceaba2f6713))
- **chat:** take the border or the shadow off in plain words ([143d38f4](https://github.com/Slatebox/slatebox/commit/143d38f4164ba0bc9aaa4c7210807ada2beeb9fb))
- **agents:** sticky notes an agent sets close together keep clear of each other; an exercise's notes are stickies ([f8ddba40](https://github.com/Slatebox/slatebox/commit/f8ddba40307196bb921805f3f33883f415b8791c))
- **canvas:** words sent to a sticky note's lower left stand clear of the curl; one hint less in the Border tab ([aea7837b](https://github.com/Slatebox/slatebox/commit/aea7837b3b3e7d8549c0f7d18e210663c318e4e0))
- **style bar:** the border button is faint when there is no border ([1fa7ad06](https://github.com/Slatebox/slatebox/commit/1fa7ad06d89a927d9751bc1072698056f734539c))
- **canvas:** a sticky note grows while its words are typed ([7da4a609](https://github.com/Slatebox/slatebox/commit/7da4a609f12d88ece9c3593614e4249e9a02d599))
- **calls:** the rules of the call's corner: circle sizes, who is in sight, the microphone line ([60b7b9b6](https://github.com/Slatebox/slatebox/commit/60b7b9b6739e2e2f94fcc4630cc755085c16222c))
- **presence:** people in the slate's call carry their id in the room, so the call shows their color ([71ac5473](https://github.com/Slatebox/slatebox/commit/71ac5473329a8f01c007ebc053a07d307bb67f41))
- **calls:** people in a slate's call are circles, over one bar of round buttons that never move ([9d93d6de](https://github.com/Slatebox/slatebox/commit/9d93d6de53d66d19e4aa98929691c2a8ef3ff3ba))
- **live:** one listen button at a time during a slate's own call ([a42709be](https://github.com/Slatebox/slatebox/commit/a42709bec2586681bd095a9e6f75cea0006d3b6d))
- **calls:** tidier Huddle settings, open without devices too; the agent, in the header's words ([b7dba566](https://github.com/Slatebox/slatebox/commit/b7dba56603a35e710b4c0c5f996e03b99d41dd3b))
- **calls:** where little canvas is left the circles are the smallest, then only the buttons ([f65e78d1](https://github.com/Slatebox/slatebox/commit/f65e78d1c0a802f229e857f6b74fbf6c91561caa))
- **recipes:** an agent can undo a recipe's run for its person ([c6d09ac2](https://github.com/Slatebox/slatebox/commit/c6d09ac272a754839f54414b086aa183e6a5c302))
- **slate-menu:** nine short lines with submenus; tools for a group wait for someone else ([346efcdb](https://github.com/Slatebox/slatebox/commit/346efcdb7367e4e622936033586e557ab6501294))

### Changed

- **teams:** one way someone's work in a team goes to who takes over ([20cd338c](https://github.com/Slatebox/slatebox/commit/20cd338cbaa4ae1904029c25a3db3cb55c9546dc))
- **present:** Next on a phone waits for the everyday release ([38a2b646](https://github.com/Slatebox/slatebox/commit/38a2b646cda8e6f27d2757abd8980a79fc20ca2d))

### Fixed

- **present:** a slate opened by its project's link follows a live talk by the rule that opens it ([7e097ea5](https://github.com/Slatebox/slatebox/commit/7e097ea5ac6fc31ed0f2b539f686d168c8733d12))
- **present:** the slate's live state follows its sharing by a field the slate feed knows, and says why it stopped ([2373ef98](https://github.com/Slatebox/slatebox/commit/2373ef98e936068ab9a1ebac883e38907db0b9f6))
- **present:** the live state's comment says what it notices at once, and its log helper has a name of its own ([69878f7c](https://github.com/Slatebox/slatebox/commit/69878f7c33eb0fbca91b2526223b484fe7d765c5))
- **chat:** the plain ways people ask for no border; the outline test measures the curve itself ([60e97b9c](https://github.com/Slatebox/slatebox/commit/60e97b9cb844510781178cf8cac7ec8932436a2f))
- **pictures:** /draw's picture and the PowerPoint builder get the sticky note's outline ([d57f242e](https://github.com/Slatebox/slatebox/commit/d57f242e79f4a00866a335e2925111fbc1c8b330))
- **style bar:** a line shape keeps its border: no None offered, and None leaves it alone among notes ([8531d2e6](https://github.com/Slatebox/slatebox/commit/8531d2e6558d945203dfc5508717e6a19bf041f8))
- **chat:** border requests asked as a question, borderless, border none, the black border; edges and frames are not borders; line shapes keep theirs ([5cdb9552](https://github.com/Slatebox/slatebox/commit/5cdb955297edc4201e76c0ea2bb94a1536703b37))
- **canvas:** a long word at a sticky note's lower left ends inside its right edge ([9661e807](https://github.com/Slatebox/slatebox/commit/9661e807e66edbdacea9df9d9c0c6c4d17d72d97))
- **export:** a note without a border has none in draw.io and Excalidraw files, and comes back without one ([ce13029d](https://github.com/Slatebox/slatebox/commit/ce13029ddac193861554de2d9905b4cb29c74606))
- **canvas:** a line from the + menu is visible ([883a27fd](https://github.com/Slatebox/slatebox/commit/883a27fda211896adcc2eb2e7dea7f6e3a5dbf7e))
- **live:** the huddle's listen button is named by what it says ([4b32b102](https://github.com/Slatebox/slatebox/commit/4b32b102db4131d6b71bc3cb4c55d8470003926a))
- **canvas:** a narrow window's bar keeps its buttons apart while a huddle is on ([085202f1](https://github.com/Slatebox/slatebox/commit/085202f1aa7e339577db94df81865bfea195818a))
- **calls:** the camera goes off with the call, and leaving on the way to the video room is leaving ([ba5c88ae](https://github.com/Slatebox/slatebox/commit/ba5c88ae2ef304101309c3dbacc5311ec665aff1))
- **calls:** a yes to the camera is for one answer, and the call never covers a new slate's buttons ([96ac0a90](https://github.com/Slatebox/slatebox/commit/96ac0a909dad99a6b1eddac4c0b82f433d4ac271))
- **canvas:** "2 people worked on this together" waits for the first note ([33658900](https://github.com/Slatebox/slatebox/commit/33658900d0f25ce5dea98e055f7aca3fe80e4ca3))
- **calls:** leaving as the call turns to video no longer ends it for everybody ([7461af7b](https://github.com/Slatebox/slatebox/commit/7461af7bb914d5d0ac8ad5db88e7b8ebf89036ac))
- **calls:** the page turns the camera off itself when the call goes back to voice ([9959a006](https://github.com/Slatebox/slatebox/commit/9959a006415b497c5dae266c3047c02acba1b713))
- **calls:** a call that can't turn to video says why in the server's log, once ([863871fb](https://github.com/Slatebox/slatebox/commit/863871fb3ddef59751f6a4ea360b5e260ce7c7d8))
- **canvas:** on the narrowest phones Add and Ask Slatebox stay apart while a huddle is on ([a4c28275](https://github.com/Slatebox/slatebox/commit/a4c282753855cd9bf153821bc347ab3680730d9d))
- **canvas:** up to 520 px a huddle that is on shows its icon and switch, so the bar never runs together ([929fdde5](https://github.com/Slatebox/slatebox/commit/929fdde5db033f7c5893562889d52af2e195e8b0))
- **canvas:** Note after a line is still the sticky note it was before the line ([bc2cd885](https://github.com/Slatebox/slatebox/commit/bc2cd885048c1e13b9ffea2ac3eb24ca6c6c7388))
- **huddle:** a note written during a call is never under it ([e279b85e](https://github.com/Slatebox/slatebox/commit/e279b85e5818ceb56e8f0d5aa1480a927c2b6ad5))
- **huddle:** Listen to this huddle is a round icon at every width ([71456367](https://github.com/Slatebox/slatebox/commit/7145636789f3f1ca5b36f87a0ed82b5a945b144a))
- **huddle:** a camera press while the call turns to video is not lost ([c62f9551](https://github.com/Slatebox/slatebox/commit/c62f955165ed266ab727850850a190261b3e6570))
- **chat:** "drop shadow" alone never takes the shadow off ([5ebe5fa7](https://github.com/Slatebox/slatebox/commit/5ebe5fa7f0b747f88da5c92d18be85f8fad084e6))
- **notes:** a line shape keeps a border that shows ([8f4839bc](https://github.com/Slatebox/slatebox/commit/8f4839bce2e7213ce0a463691a8ac1789f17aee2))
- **canvas:** the narrowest phones' bar keeps its three apart without a huddle too ([1e5a72f7](https://github.com/Slatebox/slatebox/commit/1e5a72f752aee5e6aaa349506f1020440fb42a3f))
- **huddle:** a call isn't ended for somebody who has just joined it ([ec0b0f63](https://github.com/Slatebox/slatebox/commit/ec0b0f634528b3b63e284d0fe0ec44dbfc77ed50))
- **huddle:** the call lies under what a person opens, and is slim on a small canvas ([ab8cd634](https://github.com/Slatebox/slatebox/commit/ab8cd63442dca53a1279585fd7b67bc5e27ff6bd))
- **note bar:** it never lies over the words being typed ([b897cc45](https://github.com/Slatebox/slatebox/commit/b897cc45bbaaa9b9cf7bb02c7b3257e610905d25))
- **note bar:** a phone's bar takes a place clear of the call's buttons and the canvas's tools too; no tooltip over a note being written ([d5718ba5](https://github.com/Slatebox/slatebox/commit/d5718ba55b45c51afe2e1b2a9900c1bd3dbd1196))
- **huddle:** Listen's size is a number wherever it comes from ([eb889358](https://github.com/Slatebox/slatebox/commit/eb88935842bbc567ea5f3f155d91df191e376c02))
- **huddle:** who joins as the call ends gets the next one, not an ended call ([499f8c3f](https://github.com/Slatebox/slatebox/commit/499f8c3fd078848970864c1d56e42fd5b940cf26))
- **present:** the bar of a talk in a light style can be read ([0bca6975](https://github.com/Slatebox/slatebox/commit/0bca6975bf54e66f7b1ee1edde1d36cccf1a0c5e))
- **export:** PNG, PowerPoint and presentation PDF files small enough to email ([1caccfef](https://github.com/Slatebox/slatebox/commit/1caccfef075d1794e7c87a54af9aa4b794a3ba80))
- **uploads:** a pause of the server itself does not count against an honest upload ([9a595bf4](https://github.com/Slatebox/slatebox/commit/9a595bf4bc8c78e1467570b8c8a40714a93fbbc9))
- **export:** a large slide is one JPEG, so no lines show around its words ([d85dc895](https://github.com/Slatebox/slatebox/commit/d85dc895c77aee62018597f35fd059e0900ca9c0))
- **export:** a talk with paper grain that comes close to a small note exports as fast in Firefox as before ([b927e3cd](https://github.com/Slatebox/slatebox/commit/b927e3cdb53c604c2c8632cf9b2143bbf2181b6d))
- **recipes:** a run is undone only where it shows what it saved ([8ff2cab7](https://github.com/Slatebox/slatebox/commit/8ff2cab75aa280bf567a0123d412269981015438))
- **recipes:** Undo this run takes back what that run saved, and says what stays ([f9ccb1c8](https://github.com/Slatebox/slatebox/commit/f9ccb1c89ab6c2ff515d87531f6c627b6125bbc1))
- **agents:** ask before an undo or redo whose effect can't be read ([61af781e](https://github.com/Slatebox/slatebox/commit/61af781e6dfc3cd3da8f388eefd008653a7365a5))
- **recipes:** Undo this run leaves a note somebody stopped the updates of ([76e1166d](https://github.com/Slatebox/slatebox/commit/76e1166d97e65b01c6a87e5868687eec13afa014))
- **recipes:** an agent's agreement to undo a run holds for exactly the notes it named ([7f88df79](https://github.com/Slatebox/slatebox/commit/7f88df79758ca8129434fcecfaa95f8f99c05457))
- **boards:** a card moved anyway and a rule's line say the person's first name ([e2341db8](https://github.com/Slatebox/slatebox/commit/e2341db84449a0bccf59e71df2292efa7c783188))
- **boards:** an account a school made is "a student" on a board ([7fb79253](https://github.com/Slatebox/slatebox/commit/7fb79253f5a0e0efe4d833bac57f792338fc9222))
- **boards:** a first name is on a board only when it is known to be fine ([dc83806c](https://github.com/Slatebox/slatebox/commit/dc83806c50139ce616e25873b29d6760690f58e0))
- **present:** a step keeps its frame when the window changes its size ([eacd2efe](https://github.com/Slatebox/slatebox/commit/eacd2efef15dfda88f8eaad80d8310c09952c328))
- **present:** on a phone, Next shows a note the talk has not shown yet ([3e4dd6b5](https://github.com/Slatebox/slatebox/commit/3e4dd6b5d9d071776046340c8f35315233e61a16))
- **present:** a presenter who reloads during a live talk goes on at the step everyone is on ([fd32decc](https://github.com/Slatebox/slatebox/commit/fd32decce22eb8230797764a325e2cfee91405f4))
- **present:** a live talk keeps the steps it was started with, for its presenter and for who follows ([05b5de6a](https://github.com/Slatebox/slatebox/commit/05b5de6a4da90303631938bed1679157cddf54d0))
- **present:** Next stops at every step with words to say, also when two say the same ([89cb8c54](https://github.com/Slatebox/slatebox/commit/89cb8c54644369fbbc91be27440ea047b362c851))
- **recipes:** someone's recipes wait while their account is turned off ([8b28c2ea](https://github.com/Slatebox/slatebox/commit/8b28c2ea1a289d48c102373b82e0cc2a3038175d))
- **recipes:** what a recipe had queued to send waits while its person's account is turned off ([e31138f7](https://github.com/Slatebox/slatebox/commit/e31138f70f5e74d6c69d83ce98c53f6f13907ef5))
- **recipes:** a run its approving webhook holds up says why ([7a48b0e0](https://github.com/Slatebox/slatebox/commit/7a48b0e0709a4779158b61ac9c6805a49420e1ed))
- **present:** 3D pressed while the plan waits to be used is kept in the plan ([1f16b04e](https://github.com/Slatebox/slatebox/commit/1f16b04e67ce5e84f1f24adb97b456af6806274d))
- **present:** a scene the plan has already keeps what was chosen for it ([1988a0bf](https://github.com/Slatebox/slatebox/commit/1988a0bf64d02aac35c85fe9821ae08a8f8745d6))
- **sign-in:** a guest back from Google finds their own slate open, not "This slate is private" ([94e8cfdd](https://github.com/Slatebox/slatebox/commit/94e8cfddaf52f386f153d5a2de05f3f2ca090b9c))
- **growth:** the save card comes each time a guest keeps a change ([69f6a806](https://github.com/Slatebox/slatebox/commit/69f6a806aac75a1b58e182402fc62b7fa53a9ee6))
- **present:** a talk in the Stage style fits a phone held upright ([1b582f2c](https://github.com/Slatebox/slatebox/commit/1b582f2c5c7901a7776e71568c022b5cad8335c6))
- **slate-menu:** the submenu's layer is no tooltip to a screen reader; the walk knows a library copy's credit ([6b9948c5](https://github.com/Slatebox/slatebox/commit/6b9948c5791e63ebdb692deef083704b993a3f44))
- **slate-menu:** opened again before it has faded, the menu starts on its first level ([2201b728](https://github.com/Slatebox/slatebox/commit/2201b728bfecf5fe8d91937c5f5a04693c48d28d))
- **slate-menu:** a submenu opened by quick keys stands beside the menu ([fc73aa37](https://github.com/Slatebox/slatebox/commit/fc73aa3774fdcf24326bf24f8bcaecfb1bdc3ccb))
- **slate-menu:** no line for 3D where its switch is in sight; the private ideas' words; a reason stands beside its line ([c7ac266c](https://github.com/Slatebox/slatebox/commit/c7ac266c9304973cc951a11564686c98e554643b))
- **present:** a step keeps one frame on a phone, flat and in 3D ([43e592ef](https://github.com/Slatebox/slatebox/commit/43e592ef810bb05c49e29c16643b8f73eecd21d1))
- **teams:** what someone published is marked before a directory's deletion ends their names ([be525269](https://github.com/Slatebox/slatebox/commit/be525269871eb10e34df1788933f273073e9099b))
- **canvas:** a board opens in view when the cookie notice is hidden by the browser ([c5c44e8d](https://github.com/Slatebox/slatebox/commit/c5c44e8d29c0a5df7e8d9546f5d1b9ad5adbe002))
- **canvas:** a cookie notice hidden by the browser holds no turn at the foot of the screen ([ac085a5c](https://github.com/Slatebox/slatebox/commit/ac085a5cc51516d5171b09e35e86d07c68f6980b))
- **canvas:** a board's status joins the lower left corner's one stack ([8224d19a](https://github.com/Slatebox/slatebox/commit/8224d19a29e7a28af9be628a7b450703dd35721d))
- **corner:** board line item fits its strip, one left edge over the mark, plain text color, said once ([4f78c9a3](https://github.com/Slatebox/slatebox/commit/4f78c9a363bb3594c4ab408c87707fa92e1bbc24))
- **corner:** the tab keeps only marks of what Ask Slatebox said, and they go at sign-out ([e60f6a8f](https://github.com/Slatebox/slatebox/commit/e60f6a8fc17245816f30a936dd386171ca5ae525))
- **corner:** who's here moves the stack, the dock moves before it measures, storage blocked is no error ([7f5638c8](https://github.com/Slatebox/slatebox/commit/7f5638c834642fb84089ba16253c112a5a595aad))
- **learn:** a check shows its whole question ([1f146511](https://github.com/Slatebox/slatebox/commit/1f14651192fd0973972a886c5fc09fd32ee03f26))
- **sign-in:** a guest's slates come over even when the page is reloaded or closed right after the sign-in ([180e2fcb](https://github.com/Slatebox/slatebox/commit/180e2fcbd5c54865e4b05e7bc62d5dc105bbf179))
- **sign-out:** a guest nobody can say the account of is not kept in this browser past a Sign out ([d1683bf7](https://github.com/Slatebox/slatebox/commit/d1683bf79cbc649420a1e0a2e0e60b5cb0ba73f1))
- **courses:** a guest's course time and answers are added to the account once, also when the hand-over broke off ([55dedcf5](https://github.com/Slatebox/slatebox/commit/55dedcf5c2ba66d392b5ce883e2ff40034b082a2))
- **corner:** the dock names its layer beside its position ([672b9795](https://github.com/Slatebox/slatebox/commit/672b9795557c63173043fcde4c3fbcfce20c6bcc))
- **3d:** a slate of boards, words or pictures stays in sight, with one quiet line instead of a card ([15aac424](https://github.com/Slatebox/slatebox/commit/15aac4247feeaa00384b96c648c5816416bd776c))
- **3d:** nothing is said while a board loads, and the quiet line stands clear of the corner's cards ([35474242](https://github.com/Slatebox/slatebox/commit/354742429722eef2e0a6ca6ded34a45c798b6779))
- **presentations:** pressing Present again keeps your speaker notes ([4606889f](https://github.com/Slatebox/slatebox/commit/4606889f8a38c3c142c4cb8c2948addbd07c3a2b))
- **presentations:** the same words changed in two tabs are refused, not overwritten ([ed710e7e](https://github.com/Slatebox/slatebox/commit/ed710e7e8e0957dc46d742d134353476cb8588ac))
- **presentations:** words typed in the notes box stay with their step until they are saved ([0154daf8](https://github.com/Slatebox/slatebox/commit/0154daf851943fecabb8e1801d3169d5f80f1ab1))
- **presentations:** unsaved notes stay with their presentation and step, also when the presentation changes ([d6612fb4](https://github.com/Slatebox/slatebox/commit/d6612fb4b95f032f3275bfb8b49db4e7aa35c5f9))
- **present:** a presentation's link waits for the boards on the slate ([511899b2](https://github.com/Slatebox/slatebox/commit/511899b2a48f43b3d4552b6092d771ea53b11134))
- **present:** a presentation's link waits until each board has said which notes it hides ([7a2775cc](https://github.com/Slatebox/slatebox/commit/7a2775cc18c09f4977f93611194f89cbcc8b25e7))
- **test:** test:presentation runs its files again ([ec4124a3](https://github.com/Slatebox/slatebox/commit/ec4124a3a09be514c4085e7113d5eae6d27d5bdc))
- **present:** 3D that is too slow for the computer just then says so, and a new press tries again ([72433d03](https://github.com/Slatebox/slatebox/commit/72433d0395ddf1484ad47e473c99c7fe96001e61))
- **present:** 3D pressed while another plan takes the deck's place is kept in that plan ([b22e42f5](https://github.com/Slatebox/slatebox/commit/b22e42f570739472d95d4832ef08fc66596c7323))
- **present:** a step whose notes were all replaced since is never taken for the one that was pressed ([08a200c5](https://github.com/Slatebox/slatebox/commit/08a200c51ee82359a4b0cede1c36555657467a8b))
- **team-move:** a moved person's account stays theirs ([362c558b](https://github.com/Slatebox/slatebox/commit/362c558b0328dbe4cc34f8b352b87585d85c98b8))
- **mermaid:** a guest adds a diagram to a slate they may edit ([5f070338](https://github.com/Slatebox/slatebox/commit/5f07033800af86f105f7bc18a5b4c16604d778f8))
- **presentations:** the plan reads a deck's steps beside its scenes, and its layout after them ([d647e00d](https://github.com/Slatebox/slatebox/commit/d647e00d3a437f522fbfcf076f74bede400fac95))
- **presentations:** what the notes box read is the page's own to send, not part of the public action ([1a48af7f](https://github.com/Slatebox/slatebox/commit/1a48af7f739339ecffbbcdb990a9f61bcb6c0618))
- **sign-in:** the board on an open slate is back right after a guest signs in, with no reload ([89468240](https://github.com/Slatebox/slatebox/commit/89468240166c213d2e42555ee093f4d9f832abb4))
- **first view:** a page slate's phone view leaves out what a board still hides and what quotes it, as the wide one does ([bed58815](https://github.com/Slatebox/slatebox/commit/bed58815a7b47c061cf490ab068ed56264f82d46))
- **slate-menu:** Photos by link stands under Import and export, so the first level stays nine lines ([8d1a5a3e](https://github.com/Slatebox/slatebox/commit/8d1a5a3e5e55411c71721855fd250cd7fe1ad0b1))
- **mermaid:** large mind maps get the same sticky notes as small ones ([6f761cd8](https://github.com/Slatebox/slatebox/commit/6f761cd81b387010956bfe4df31d0166895db866))

## [2.72.0] - 2026-12-25

### Highlights

#### Changed

- **The view stays put.** Keep a drawing or a flow and it stays where you saw it, whether you leave the chat open or close it. A board
  no longer pulls the view away while you look at a preview.
- **Turn your phone during a preview.** Discard the preview and the board is fitted to the screen's new width.
- **The smallest phones.** On a screen 320 pixels wide the buttons under the canvas no longer cover each other, and a
  slate's name is not cut inside a word.
- **When a teammate changes the slate you have open,** the notice says so in plain words, with a Reload button.
- **No needless Reload.** When a teammate keeps a drawing or notes in Ask Slatebox and you already see them, you are not told to
  reload, and what you change next is saved.
- **Undo brings back what an agent took away.** Notes joined by lines come back with their lines, and a removal too large for one save
  can be undone.

#### Fixed

- **What you keep stays in view.** After Keep, the canvas used to jump back to where you were. Now the new note is
  what you see, whole and clear of the panels, on a phone too, and a drawing kept beside a board appears without a reload.
  Move the canvas yourself and it is yours. Undo what you just kept and you are back where you were. On a phone, a small
  drawing is shown at a size you can read, not at the size of the board around it. A drawing that has to wait its turn beside
  a board now starts by itself.
- **Infographics print only what belongs to the topic.** No more "Source: Your words", and no landscape that has nothing to do
  with it.
- **Plain words when a draft fails.** You read what happened and what to try next, not the name of a model you never chose.
- **No more "Did you mean" for a street or a person's name.** Names of people and places in your first message are no longer taken
  for a company's website.
- **A file your agent exports looks like your slate.** PNG, PDF, SVG and PowerPoint files made by an agent left out drawings
  and could end words with "…". Now drawings are in place, words are whole and in their own font, and nothing hidden is
  drawn. A pen stroke is the line you drew, however long, and the slate's background gradient and glows are there. When
  something can't be drawn, the result says so. A slate that takes too long to draw is tried at a smaller size first.
- **A signed-off picture says what it leaves out.** When a slate holds drawings, a line under the picture and a line in the PDF
  tell how many are only in the signed slate file.
- **Locked notes stay where they are.** If someone locks a note or a page after an agent suggested a change to it, Keep and Undo
  say that it is locked. They used to say it was done.
- **A note comes back in the font it had.** Undo used to give some older notes another font, or could not bring them back.

### Added

- **design:** the design studio, the front door and every change by chat, off until it is switched on ([9af78895](https://github.com/Slatebox/slatebox/commit/9af788951a784c8ef2502a7fa3aeb4c8089db2aa))

### Fixed

- **slatebox:** install the signed 2.71.1 image ([c033c48f](https://github.com/Slatebox/slatebox/commit/c033c48f22bd9ebc59b6ce26db5ae37f88e9ced4))
- **design:** a kept turn about a design is still one when Ask Slatebox is opened again ([1f13f335](https://github.com/Slatebox/slatebox/commit/1f13f3350428b3df7cef5f2291183472f4eaf877))
- **design:** a slate opened again draws its room right before it is let in, as on main ([29a8ec51](https://github.com/Slatebox/slatebox/commit/29a8ec5114bac1e6907f30c1d9bbe424909cf50f))
- **design:** a kept design keeps its headline when the names are wider than the page ([3649a4f1](https://github.com/Slatebox/slatebox/commit/3649a4f1718572dd8aca6f32339e97a845510ebf))
- **design:** on a phone who is here no longer covers the zoom buttons, and one card at a time stands at the top ([c56a0096](https://github.com/Slatebox/slatebox/commit/c56a0096308ba62f086d86eb064e636b2509bab3))
- **design:** on the smallest phones who is here and the zoom buttons stand side by side ([aae9bbc2](https://github.com/Slatebox/slatebox/commit/aae9bbc2380ef7558c538dad2d02107b85bb62c3))
- **design:** on a phone the zoom row no longer lies over the design while the cookie notice is up ([a46af21f](https://github.com/Slatebox/slatebox/commit/a46af21fdab1db5ef345a78faf7de46e882acef8))
- **design:** with designs on, an empty slate says that the agent is drawing or that nothing came, and the agent is offered pictures only where a note could get one ([e94da3f5](https://github.com/Slatebox/slatebox/commit/e94da3f5055c554e9e8d97a4adc388374d6e22b3))
- **design:** what a finished design prints is what the person said ([e04a5545](https://github.com/Slatebox/slatebox/commit/e04a55457a461261f10a8090c366b0be350a2de9))
- **design:** Ask Slatebox understands plain sentences about a finished design ([0a32427a](https://github.com/Slatebox/slatebox/commit/0a32427ad8d6d2d46b3776c8524e9f1d22deb661))
- **make:** several days in a list are all days, and a short weekday in small letters is one ([5dd10779](https://github.com/Slatebox/slatebox/commit/5dd1077915f6c0ce04329632d42447693eb869d8))
- **make:** a sentence that names a card, a poster or an invitation gets its designs ([478b7477](https://github.com/Slatebox/slatebox/commit/478b747751fc12088453b966376cfa64161763fe))
- **make:** an address stays whole in every country, "thru" keeps its date, and nothing of ours asks guests for anything ([b2f296ab](https://github.com/Slatebox/slatebox/commit/b2f296ab70987ee513f6536f3a6a23fdbc63bea6))
- **design:** a line more never stands on the stripes of an awning, nor takes another one there ([02bb2daa](https://github.com/Slatebox/slatebox/commit/02bb2daa89ddce23786ba104cdfc60efc185e299))
- **design:** "also" is one more, "X not Y" needs no comma, and a website is no one to reply to ([f22c3c95](https://github.com/Slatebox/slatebox/commit/f22c3c95838fa2e937a3ae1a74d4aa6fd2a9c8aa))
- **design:** a reply names only what is new, and Undo owns up to what a teammate changed since ([e49ac702](https://github.com/Slatebox/slatebox/commit/e49ac702cf290cdd261360b79dc7be231b40fa70))
- **design:** what is said while three designs wait is done on all three, and a card brings all its sides ([8aa45800](https://github.com/Slatebox/slatebox/commit/8aa4580032b2132a81dab5d00f5f35bf20ec6454))
- **design:** "not the rooftop", "instead of the gym" and a line with the hours of several days ([f6ca5e68](https://github.com/Slatebox/slatebox/commit/f6ca5e68388f8c926126c917f509130133826895))
- **design:** what is said while the agent's three wait is kept for the one they choose ([eb0dcf4f](https://github.com/Slatebox/slatebox/commit/eb0dcf4fedfdee7c9f7de0e1d7e9ca52f53335f1))
- **make:** a launch party with a day is a party, and "v2.0" that is printed was not left off ([b23f9a59](https://github.com/Slatebox/slatebox/commit/b23f9a59430aaca62286a2dd95e27af0d6d92903))
- **design:** a place an agent wrote is the place when they say another ([f6568bd2](https://github.com/Slatebox/slatebox/commit/f6568bd2d75efd57f167b6358c2b731677ad49e7))
- **make:** weekdays in a row are all the day, and a street keeps its town after "at" ([063f8881](https://github.com/Slatebox/slatebox/commit/063f8881673e1be8a2cfc95442968d8328833f0f))
- **design:** a list of days is one day of the page, and only what is wrong of an address changes ([04ebcbc7](https://github.com/Slatebox/slatebox/commit/04ebcbc7dfcdaf7aa99aeca6524496523e16464a))
- **design:** "the 4th" is of the month the page says, and "the ceremony starts at 4:30" is the ceremony's line ([9149f753](https://github.com/Slatebox/slatebox/commit/9149f753890bd449b2474b754e336b42c159f8a9))
- **design:** "it's for Bea not Beatriz" finds the word on another side of a card ([6d852341](https://github.com/Slatebox/slatebox/commit/6d852341796124059edaa884ada558a24b992df0))
- **design:** "it's on the 11th" keeps the year the page says ([5c2a1a91](https://github.com/Slatebox/slatebox/commit/5c2a1a915a567127ceb37244ff0c1197d8f8daa1))
- **design:** "it's for Bea not Beatriz" also while the front of the card is selected ([cc821a2b](https://github.com/Slatebox/slatebox/commit/cc821a2b498fff5bc6a5f51b6866982caea26871))
- **design:** "delete the story" never takes the page that is selected ([1c1e5bba](https://github.com/Slatebox/slatebox/commit/1c1e5bbae633ecdb940dd4e308667d12ea41f8ce))
- **design:** a very large page keeps the shares of its lines, and a headline leaves no number alone ([76942700](https://github.com/Slatebox/slatebox/commit/76942700849c27eb4626ab92cbfb4b86c720a0b0))
- **design:** asked while new sizes or colors still wait, printing is about the page they were made from ([29bc78f2](https://github.com/Slatebox/slatebox/commit/29bc78f23c020941a039e38133eb8910fb47b8f4))
- **design:** after undo takes new pages away, the view goes back to the design ([216d0ea9](https://github.com/Slatebox/slatebox/commit/216d0ea9f03f1726162274d33963cbbbc2922d89))
- **design:** a finished design is changed in everyday words, and prints only what was said ([d79e7c89](https://github.com/Slatebox/slatebox/commit/d79e7c896a44ff1d9ca60bd26e7f6955888c55a2))
- **design:** a title that should be another one, a share off said of a thing, and a sale that ends another day ([55726e15](https://github.com/Slatebox/slatebox/commit/55726e15d142e6a49a6f62b613cdd7fe6260c683))
- **design:** what the join left behind on live main ([fde318be](https://github.com/Slatebox/slatebox/commit/fde318beaac56c6f34736e19a63392a11d1e33af))
- **design:** a new name, a phone number and a price take the place of the old one, and leave the words around them ([4f10e0e8](https://github.com/Slatebox/slatebox/commit/4f10e0e8532d11223e2c9925ff533f1dea94dc3a))
- **design:** one line that says it all never gets a second place beside it ([3b4360b7](https://github.com/Slatebox/slatebox/commit/3b4360b782c5a4e4b688f07a03f2d162b93a5889))
- **design:** a growing name takes the space under it first, a logo lands where there is room, and a miss on a design says what can be said ([0ed8dbec](https://github.com/Slatebox/slatebox/commit/0ed8dbec309066802a9a045e0e9622b6c218aec5))
- **design:** a chosen logo lands and is said to have landed, and lines set closer can still be told apart ([f0dd4712](https://github.com/Slatebox/slatebox/commit/f0dd4712c280a0511d1d920d6f9c222ffa4d6e33))

## [2.71.1] - 2026-12-25

### Highlights

#### Added

- **A grid in 3D.** While you work in 3D, quiet lines on the floor and on the two walls behind your notes show where each note stands
  and how high, with numbers in the slate's own unit. From the **Side** and the **Front** the numbers are those of the note you choose or
  hold. Turn it off under **Look from**, **Grid**. Presentations, pictures and files don't have it.

#### Fixed

- **A note you double-click in 3D opens in the middle of the screen in 2D,** close enough to read and clear of the bars, the
  conversation and a phone's keyboard. You can type at once: no letter is lost while the view settles.
- **A double tap in 3D opens the note, wherever its card comes up.** On a phone the second tap could land on the card and change how thick
  the note is.
- **Moving notes in 3D is steady from every side.** The note you drag stays under your hand and is no longer cut open, and it is as high
  as its number, whatever is beside it. Look from the **Side** or the **Front** and drag up to raise it, with the height beside it. Other
  notes stay as high and as thick as they were, unless you push a larger note under them.
- **Notes of the same height no longer flicker where they overlap in 3D,** and a raised note has no shade around it in the air.
- **On a touch screen larger than a phone's, a finger on a note in 3D moves the note.** It could take the arrow beside it and change
  how thick the note is, and so could the first finger of a pinch.
- **Of see-through notes of the same height, the one in front shows whole in 3D,** without the outline and words of the one under it.
- **Look from** has room for all its lines on a phone held sideways.
- **Publish again** keeps a presentation's style and its steps in 3D when a board came onto the slate after the presentation was planned.
- A card you drop in another column of a board is there to see at once. The last card of a column could end up behind
  the columns: it was saved in the right place, but you didn't see it until you opened the slate again.

### Added

- **3d:** Grid in the Look from menu, on by default and remembered in this browser ([9870a803](https://github.com/Slatebox/slatebox/commit/9870a803593251cc48cdd7b7065aa069955bf66f))

### Fixed

- **3d:** a note opened from 3D stands in the middle of the screen, ready to type ([c71e0d0b](https://github.com/Slatebox/slatebox/commit/c71e0d0b9230c5503be392ebf6027099b3c0245a))
- **3d:** the opened note goes to the very middle, whatever small thing is in a corner ([70436cf6](https://github.com/Slatebox/slatebox/commit/70436cf67545ac8ccb1ae155d8cfe516b7a52dfa))
- **3d:** a second tap opens the note wherever its card comes up, and the grid's words ([aa61e484](https://github.com/Slatebox/slatebox/commit/aa61e4841fd090b0bb7c10411afafaf0f44c9901))
- **presentations:** Publish again keeps the talk's look on a slate with a board ([a5ba747e](https://github.com/Slatebox/slatebox/commit/a5ba747ec02e48dc6b42be1c42d3425416ddd70b))
- **3d:** a second tap keeps the note's words open with less motion too, and a press elsewhere on the new card is nobody's ([a041d612](https://github.com/Slatebox/slatebox/commit/a041d612da785153a0b7ee1dbde702230cd385fa))

## [2.71.0] - 2026-12-24

### Highlights

#### Security

- Security fixes: update as soon as you can.

#### Added

- **A 3D view of every slate.** Press **3D** beside the zoom control and the notes with a fill color stand up, with light and shadow.
  Turn the slate, take its layers apart, and press **2D** to go back. Everyone on the slate sees each change in either view, and a link
  with `?view=3d` opens it in 3D, no account needed where the slate is shared. A smart component stands in 3D as a plate with its
  name. You work on it in 2D, and on words and pictures too.
- **Make the part you drew.** Give notes a thickness and holes, say how wide the drawing is in real life, ask **Ready to make?**, and
  download the slate as STEP, DXF, SVG, 3MF, STL, GLB, USDZ or OBJ. Parts are flat, with straight sides, and words are not in the
  files yet.
- **Present in 3D.** Press **3D** while you present: the step on screen rises from the flat slate and settles flat again. The first step,
  titles and boards stay flat. Press it before you start **Present to everyone here** and the people who follow along see it too. It fits
  a phone's screen, and it is calm for anyone who asked for less motion. Where a browser can't show 3D, the talk plays flat, with every
  step and word.
- **Eight presentations in 3D are in the library,** from an ocean trench to a team's roadmap. Present one, or make it yours.
- **The same for agents.** An agent connected to Slatebox can set sizes and holes, check a part, look at it, hand back the file, and put
  steps of a presentation in 3D, through `exec`, the API or the command line.
- **On your own server** 3D is off until its administrator turns it on with `SLATEBOX_SETTINGS='{"solids":{"on":true}}'` and restarts
  it, also after an update. Until then nothing of 3D shows, and the 3D presentations are not in your library.

#### Changed

- **Agents find what Slatebox can do from plain words.** Ask your agent for "a flowchart of our signup", "a slide deck" or
  "what changed since last week", and `describe` gives it the methods that do it, best first. Asked who can open a slate,
  it says which part is yours to change in the Share dialog.
- **One page lists every method an agent can call.** [docs/agent-tools.md](docs/agent-tools.md) has each method of the
  open-source app by area, with its MCP tool and its REST address.
- **Export and Embed sit closer to their title.** The gap under the dialog's title is smaller, so its first row starts higher.

#### Fixed

- **A recipe's Leave out these paths setting now also covers files such as `package.json`.**
- **Someone made an editor of a slate they have open can edit it without a reload.**
- **A plan too tall for one slate is refused with a message that says to split it.**
- **An earlier version put back stays.** Changes made before it, still in the slate's live room, no longer come back for the
  next person who opens the slate, and what a teammate types after it shows for everyone, even when a computer's clock is off.
  A page that was open the whole time adds only what its own person does next, their undo included, never what it had from
  before.
- **A slate stays under its header.** Finding a word in the page or moving through it with the keys could push the slate up behind
  the header and leave an empty strip at the foot.
- **While presenting, Space presses the button you moved to with the keys,** and only that: it no longer starts or stops the talk
  too. The button you are on has a ring around it.
- **Undoing what an agent did to a note takes off what the note did not have before.** A link or a glow the agent added stayed on the
  note after Undo. Now it goes, unless someone has changed it since. And an agent that takes a link or a glow off a note now
  suggests that change like any other.
- **A note saved while it still moves or turns keeps its last place and angle.** Before, with two people on a slate, it could be
  stored half way.

### Added

- **server:** pages, repositories and large diagrams are read in workers and processes of their own ([7a787fd5](https://github.com/Slatebox/slatebox/commit/7a787fd53673aab56602b640447c63b43e900bb3))
- **canvas:** an open page follows a change of role without a reload ([a4ed2d29](https://github.com/Slatebox/slatebox/commit/a4ed2d290898b065d6d92a719f3dea52b67e2243))
- **server:** a large plan is laid out in a process of its own, as a large diagram is ([3e81a28f](https://github.com/Slatebox/slatebox/commit/3e81a28ff56ffe8c3407375e93c98914e60925d8))
- **diagrams:** a plan too tall for a slate is refused in words that say what to do ([c09ed3d4](https://github.com/Slatebox/slatebox/commit/c09ed3d4cd78d5994e71c08d9c03eb4c5d311426))
- **agents:** a method can be in exec, describe and REST before its typed tool is listed ([f745eb0c](https://github.com/Slatebox/slatebox/commit/f745eb0c905290f154a32bbe42e8868b5167be81))
- **agents:** describe finds a method from everyday words, best first ([06a1165f](https://github.com/Slatebox/slatebox/commit/06a1165f64f7876606577ff3aa5c2302558f2e04))
- **exports:** one list of the files a download address may hold, 3D and cutting files included ([76594ab5](https://github.com/Slatebox/slatebox/commit/76594ab582cd4b20d51549f69e7b8ff177b5df31))
- **3d:** 3D is announced, and its eight presentations are in the library where it is on ([ea305892](https://github.com/Slatebox/slatebox/commit/ea30589249cd9fc392daaef8e5829d01e84dd8c6))

### Changed

- **readers:** shared helpers that find tags, marks and lines in long texts ([4177be42](https://github.com/Slatebox/slatebox/commit/4177be42364348ee9fad9276f8e2109359af8e01))
- **slates:** one list of a slate maker's own words ([05af09e3](https://github.com/Slatebox/slatebox/commit/05af09e3f3f2345a19d45e572faae8a1845593c6))
- **diagrams:** the import readers keep the attributes they draw and watch their time in every file ([eeb8f8b5](https://github.com/Slatebox/slatebox/commit/eeb8f8b5dc640e25eb7cd173b14c98c313ea5cff))
- **attestations:** the list of signed-off versions reads no version's content ([0f339ed4](https://github.com/Slatebox/slatebox/commit/0f339ed48007f39b3be216f60bf6d30bd7cb1803))
- **projects:** a person's roles in many projects, and their folders, are read in one go ([55c0d28a](https://github.com/Slatebox/slatebox/commit/55c0d28adf71fd361f26eda0c5405494e3450076))
- **first load:** the bell, the header's team menu and the Help list load for whoever uses them ([d07466b2](https://github.com/Slatebox/slatebox/commit/d07466b23a41fbc2d77379fc16d11504471a2764))

### Fixed

- **slatebox:** install the signed 2.70.20 image ([b0c6ae9c](https://github.com/Slatebox/slatebox/commit/b0c6ae9c73a344325df31b105fa4a6b25a40b51a))
- **presentations:** a board's cards stand in their new places on the stage ([04d0236b](https://github.com/Slatebox/slatebox/commit/04d0236b72b8acabd18a5c6bdab94e130fa4105e))
- **presentations:** a talk's layout is read the same way everywhere ([b0a59d8f](https://github.com/Slatebox/slatebox/commit/b0a59d8f5e57b7fa1c501605950d1028e8604349))
- **presentations:** the stage waits for a board to come to rest, and a deck's layout keeps every word ([6ae056b5](https://github.com/Slatebox/slatebox/commit/6ae056b55145d1aeef193420b2fe01c240ca0978))
- **recipes:** Leave out these paths also covers files such as package.json ([a3a40c6e](https://github.com/Slatebox/slatebox/commit/a3a40c6e967d1fc553391c56bdb257f3f46ce876))
- **diagrams:** a large diagram waits while pictures are made, and begins again if one ended it ([2b7dcfd2](https://github.com/Slatebox/slatebox/commit/2b7dcfd2af7085214b438e842bb2ff42b218a228))
- **agents:** the coverage gate counts what agents may really do, and describe never sends access questions to security.* ([835adffd](https://github.com/Slatebox/slatebox/commit/835adffdf667a52449de6bfaa07398dbdf65a620))
- **agents:** describe keeps its ordinary order, and speaks of the Share dialog only when asked who can open this slate ([a7831695](https://github.com/Slatebox/slatebox/commit/a7831695fb40ef0c780d3efbe770cf99774ca659))
- **agents:** "lock down this board" is about who can open it, "summarize this for people who can't open it" is not ([f3781b1d](https://github.com/Slatebox/slatebox/commit/f3781b1d1cc96fdaf8c14261836fa48ba1c63cd6))
- **agents:** describe keeps a threat model's own methods, and taking a box off a slate is no question of who can open it ([a05b1dac](https://github.com/Slatebox/slatebox/commit/a05b1dac26bd1af1feb023f1d4739b87802359db))
- **agents:** describe answers more ways of asking who can open a slate, and finds four more methods ([5ae5a999](https://github.com/Slatebox/slatebox/commit/5ae5a9998ba8c0c7804b256585c501a2555cd5c8))
- **saves:** a version put back stays, each change stays its own person's, and a slate keeps its lines ([d24a64c2](https://github.com/Slatebox/slatebox/commit/d24a64c283268c7d2e018551f8cecaf78f4e3572))
- **3d:** the smart components on a slate stand in 3D, where the canvas draws them ([7c48ffbf](https://github.com/Slatebox/slatebox/commit/7c48ffbf8b448716ffdacdb684e98eb10d28e11b))
- **3d:** people who follow a live talk without a style see its 3D steps too ([1550961b](https://github.com/Slatebox/slatebox/commit/1550961b12d08c762a32efd1e9d02eb569fab358))
- **3d:** who follows a talk without a style reads its steps' words, and a phone shows each step whole ([d02be44f](https://github.com/Slatebox/slatebox/commit/d02be44f72a91807db340ed416778408f5a41d0b))
- **3d:** in a copy of 47 minutes the floors keep their names ([e9051fea](https://github.com/Slatebox/slatebox/commit/e9051feabb354f4976da842282782eb927381c7e))
- **3d:** "turn 3D off" turns it off ([b28a19ea](https://github.com/Slatebox/slatebox/commit/b28a19eabd6ebac05c523cafe024a10b1dccff00))

## [2.70.20] - 2026-12-24

### Highlights

#### Fixed

- **What you are writing as you are signed out, or as your right to edit ends, is kept whole.** The words on a board's card are
  kept as well, as a note of their own.
- **Speaker notes stay with their step** when a board's cards move, or when you add a note to the slate or take one off it.
- Removing someone from a team no longer deletes their account or the slates they made outside it.
- The Leave team window says that the slates made in the team, private ones too, go to its owner; afterwards it says "You left" and the team's name.
- Someone who isn't in a team can be invited again, also where people can be in one team only.
- The link in an invitation mail asks you to sign in first and then shows your invitation, also after "Forgot password?".

### Fixed

- **presentations:** speaker notes stay with their step when its notes change ([6410a202](https://github.com/Slatebox/slatebox/commit/6410a202dc2cbd6b429b60449abcfb860bd10e4a))
- **teams:** removing someone from a team keeps their account ([995fb48e](https://github.com/Slatebox/slatebox/commit/995fb48e551eb2bb8f1d9dabf4c4bccf70fafd06))
- **teams:** directory accounts count as used once signed in; leave window words ([9a8fb04a](https://github.com/Slatebox/slatebox/commit/9a8fb04a6ece3bf55843b3dfadb903849aba739f))
- **teams:** a removal deletes an account only when nobody ever used it ([aa618c9d](https://github.com/Slatebox/slatebox/commit/aa618c9d967b30d10d2f454a8ea5637492e112bf))
- **teams:** someone in no team can be invited again ([8cf58c43](https://github.com/Slatebox/slatebox/commit/8cf58c439195f09cb9c3ab6dc0c80c317c188234))
- **teams:** plainer words in the invitation mail ([3a92d2bb](https://github.com/Slatebox/slatebox/commit/3a92d2bb47e5700746338e3548981c97ab374892))
- **teams:** a self-hosted server says why a turned-off address can't be invited ([9520d196](https://github.com/Slatebox/slatebox/commit/9520d1968b01195ad37e5877241332ebf7f4dab6))
- **teams:** a turned-off account is refused on a self-hosted server with several teams too ([ed877e2c](https://github.com/Slatebox/slatebox/commit/ed877e2c57c3d9690420cdcfb2ca3ab1762f1da9))
- **teams:** the refusal of a turned-off account names its address ([75c82650](https://github.com/Slatebox/slatebox/commit/75c82650edaeb11390402c71e6897550901ebaf6))
- **teams:** the link in an invitation mail leads to signing in, and back to the invitation ([5f1afa1e](https://github.com/Slatebox/slatebox/commit/5f1afa1e54a1630079ce1e93995b654f7f01c754))
- **sign-in:** the place to return to belongs to the address its mail goes to ([4c7098c2](https://github.com/Slatebox/slatebox/commit/4c7098c24f31cb53f0d5e43a891b2b7f1f8047dd))
- **teams:** opened from an invitation mail, the team page shows the invitation to somebody in a team too ([80445ce2](https://github.com/Slatebox/slatebox/commit/80445ce22a69696c00cfc137a3c3c53dd1c6ab32))
- **teams:** "You left <team>." is said after leaving ([76686c8d](https://github.com/Slatebox/slatebox/commit/76686c8d64bdd2069fda2b805afa509efc59f148))
- **sign-in:** a mailed sign-in link leads back to where the person was going ([854ad47e](https://github.com/Slatebox/slatebox/commit/854ad47e4da41034c369b7c3ccadcd91fe39ba21))
- **teams:** joining a second team from the invitation's link says so, and the header shows both ([7374a999](https://github.com/Slatebox/slatebox/commit/7374a999b14cab17169cbe75e795e9d7b64cc5d8))
- **saves:** what a page keeps as a session or the right to edit ends is always the whole slate ([2a5d3f4e](https://github.com/Slatebox/slatebox/commit/2a5d3f4ed7e2d5985e465658d793bdfb92d2fa41))
- **saves:** the words of a board's card are kept beside the slate, as an entry of their own ([391504b0](https://github.com/Slatebox/slatebox/commit/391504b0c06c9769f117f91d57e4e069bbd3277d))
- **tips:** the welcome mail's name goes through the same rule as every other name ([ea370f5d](https://github.com/Slatebox/slatebox/commit/ea370f5d893fbbf509b5bfc21d248d4510e5e6df))

## [2.70.19] - 2026-12-24

### Highlights

#### Changed

- **Connecting Stripe with a key asks for an agent API key.** From January 11, 2027, Stripe's server for agents no longer takes
  other keys. If you connected with a restricted key, connect again before then.

#### Fixed

- A timeline, presentation or pitch deck asked for on a new slate is drawn more often. Before, the agent sometimes answered with an outline in words that never reached the slate.
- Notes the agent draws no longer have a white corner that hides the ends of words. The Sticky Note shape in a note's shape menu is whole again too.
- Notes the agent draws are in Slatebox's own lettering, or in a font Slatebox has. Before, most browsers showed them in their own default lettering.
- A diagram's first note is a short title. Before, it could hold your whole request in the agent's words.
- When a request doesn't say what to draw, a short question from the agent reaches you, however the agent sends it.
- **Revert to original no longer leaves the step counter past the end** ("7 / 4") when you were on one of the style's last steps.
- **The bar under a published presentation without a style can be read.** Its arrows, its title and its link were white on
  white; the bar is dark green now, as in the presenter.
- **Emptying the trash is quick.** Delete all clears the list at once, says what is being deleted, and goes on when you leave
  the page. If something can't be deleted, the page says why and offers to try again.
- **Ask for a presentation the way you would say it.** An order to make a new one starts it at once in Ask Slatebox, on a
  slate that already has notes too: "Make me a presentation about …", "Create a deck that explains gravity", "Draft a deck in
  Spanish about bees", "Make a presentation for the board", "Turn this slate into a deck". Whatever carries the wish —
  a topic, who it is for, a source, a style — comes along. Changing the one you have ("make the presentation shorter", "make
  my slides blue", "a presentation style like …"), a thing of one ("a presentation checklist", "a deck of cards"), a place or
  time ("a deck on the shopping list", "a presentation for Monday"), an order for several ("a talk for each room"), and
  asking in other words ("I want a presentation", "give me a deck") are left to the model, which still answers and offers to
  make the presentation.
- **Words you are typing in a note are kept when you reload the page or close the tab.** Before, they were lost if the
  note was still open for typing.
- **A project's Share window tells you when a role you picked for the team isn't added yet.**
- **The word beside a slate's name follows its link,** also when the link was made in the chat or on another device.
- **The Share window says that people who can view can also read the comments.**
- **A talk on a slate with a style opens on your notes.** Before, the style's own drawing could leave them tiny. The picture of
  a shared link shows them the same way.
- **Turn your phone during a talk and the light follows.** Before, notes that came into sight stayed pale.

### Changed

- **indexes:** find a deleted slate's parts by an index in all of its collections ([30f56afd](https://github.com/Slatebox/slatebox/commit/30f56afde54acd1dcf9916eff8110de037c5b375))

### Removed

- **trash:** delete slates for good in groups, and finish what a stopped server began ([39a40e7c](https://github.com/Slatebox/slatebox/commit/39a40e7ccbfa387bba753ba1154a6aa18a4316b8))

### Fixed

- **slatebox:** install the signed 2.70.18 image ([72615bca](https://github.com/Slatebox/slatebox/commit/72615bcabf6b02efa4bb191a0c1c5591c8abbdc8))
- **agent:** a new slate's first drawing is asked for by its tool, not told in words ([5cbfd35e](https://github.com/Slatebox/slatebox/commit/5cbfd35e542e5802fccb80e30cbacd1aaa99672d))
- **agent:** drawn notes have no hole over their words ([1e883a0b](https://github.com/Slatebox/slatebox/commit/1e883a0b923f8a2676ee841ff28c59e1bfce7d40))
- **agent:** drawn notes are in a font their readers have ([913cf7c2](https://github.com/Slatebox/slatebox/commit/913cf7c2caf4411577ed3cb24a54e6e4ad72a839))
- **agent:** a diagram's first note is a short title ([f7c6f606](https://github.com/Slatebox/slatebox/commit/f7c6f606b73c1dae7953d1661caa0131c1de2b73))
- **agent:** a first drawing may ask one short question back ([48be5a88](https://github.com/Slatebox/slatebox/commit/48be5a88a072cd79a96bc771fe48598e39ab6ffb))
- **ask:** an order starts a new presentation; a change to the one there does not ([e7bf2e29](https://github.com/Slatebox/slatebox/commit/e7bf2e2991da3d1649d0e0ab6b0eae8891aa0eb5))
- **trash page:** the list empties at once and a plain sentence says how it ended ([1066c0eb](https://github.com/Slatebox/slatebox/commit/1066c0eb284bbac5d4d9f7c3e73181b4a3853c1e))
- **trash page:** too many tries is said in plain words, with the wait ([07a99e02](https://github.com/Slatebox/slatebox/commit/07a99e02fbbf8506201ccd376da094b43fbb41e1))
- **trash:** Delete on one slate answers purged only once the slate is gone ([217e7d75](https://github.com/Slatebox/slatebox/commit/217e7d75e5da030d7219f6f3209f18dd23bb0f4e))
- **trash page:** "Slatebox finishes deleting" only when the server says so ([5cab6c7b](https://github.com/Slatebox/slatebox/commit/5cab6c7b9fe6896648e4060705b7d56d4ed1696e))
- **trash:** "deleted" is said only of slates whose rows are gone and on record ([5e6f0af3](https://github.com/Slatebox/slatebox/commit/5e6f0af35cd45cad7ae5e17c90c711f81ba9d5a9))
- **trash page:** a deletion nobody confirmed is said so, and a waiting slate may be back ([aaa5aeb5](https://github.com/Slatebox/slatebox/commit/aaa5aeb5f99622b571ef4d9d0eb4cc92dfe852b9))
- **saves:** words being typed in a note are kept when the page is loaded again or closed ([b18addaf](https://github.com/Slatebox/slatebox/commit/b18addafba2d5411e7a1c3c8ae382de2bd225951))
- **share:** one button applies a change, a held Enter is one press, and the slate's header follows its link ([f161a130](https://github.com/Slatebox/slatebox/commit/f161a130007fe3d0eab0ee1caa070a0f2d5d9ca2))
- **present:** the opening picture of a slate that wears a style shows the notes large, with the decoration behind them ([767cb89d](https://github.com/Slatebox/slatebox/commit/767cb89d92876596fd31b2b6364b656e9aacc8cb))
- **present:** the opening fills the screen in every style, also one without decoration ([fe1c9bef](https://github.com/Slatebox/slatebox/commit/fe1c9befc9bca1c109a664e1ac0db5b44bad45f8))
- **present:** a talk made before its slate got a style opens on the notes, not on the style's decoration ([fce0b987](https://github.com/Slatebox/slatebox/commit/fce0b9875c736d493a4c84d106ee65f6425416b1))
- **present:** on a phone the note a talk opens on stands in the middle, also the first of a row ([d05c422f](https://github.com/Slatebox/slatebox/commit/d05c422fc23754d39f31b8dbc214cca73f5c9d62))
- **present:** the bar of a published talk without a style can be read ([6aaacbbf](https://github.com/Slatebox/slatebox/commit/6aaacbbf2a6890361593f9a7b062c3ab947c047c))
- **present:** a talk that gets shorter under its last step counts right ([9245682d](https://github.com/Slatebox/slatebox/commit/9245682db4fe617481a1098114a0f5647874c384))
- **present:** a phone turned during a talk lights the notes that come into sight ([c7ceaca3](https://github.com/Slatebox/slatebox/commit/c7ceaca3907086fb83fbe0ea48f410ff0758c1c6))
- **saves:** signing out ends saving in every tab ([bd95406a](https://github.com/Slatebox/slatebox/commit/bd95406a88d986dc4e042da44424880e9d924169))
- **classes:** the sign-in card's question names the person who is signed in ([d81941ee](https://github.com/Slatebox/slatebox/commit/d81941eecb10d27322e8ab2f76b4d6b301441111))
- **classes:** no school-made username in the sign-in card's question ([28e7dd36](https://github.com/Slatebox/slatebox/commit/28e7dd36a05e36bbc6f1eefca75dd85c9a3e0e22))

## [2.70.18] - 2026-12-24

### Highlights

#### Fixed

- Words you send to a new slate end in a drawing, or Slatebox says what went wrong and keeps your words.
- While the agent draws on a new slate, the slate says that it is drawing.
- A very wide drawing opens at its beginning, at a size you can read. Fit to screen shows all of it.
- The agent is told about searched pictures only when your slate can have them.
- Asking a new slate for exact notes and lines gets a drawing again. Before, it ended with one empty note.
- Security fixes: update as soon as you can.

### Fixed

- **slatebox:** install the signed 2.70.17 image ([ba20d72e](https://github.com/Slatebox/slatebox/commit/ba20d72e9c3c2f9f46a62bda40476bca9b086be8))
- **agent:** words on a new slate end in a drawing or in plain words, never in an empty slate ([81b7d9d5](https://github.com/Slatebox/slatebox/commit/81b7d9d592ba9bd0933778863b8dc58247a59d31))
- **agent:** a finished drawing too wide to read whole opens at its beginning ([4bdfa76c](https://github.com/Slatebox/slatebox/commit/4bdfa76c2e7fc965ceb365f3d7b61dc8786cccce))
- **agent:** searched pictures are offered to the agent only where this person can have them ([e02b22e0](https://github.com/Slatebox/slatebox/commit/e02b22e08c547bb4b63125e5a7e6304c0debab0c))
- **agent:** a slate that begins with one note of its own is drawn ([5669a96c](https://github.com/Slatebox/slatebox/commit/5669a96c0a838a1302da095f6337112e4b419bfd))
- **agent:** a drawing that is only late is still drawn on the open slate ([a625e3a3](https://github.com/Slatebox/slatebox/commit/a625e3a317615f9b9e21cf78099867b1320b4817))

## [2.70.17] - 2026-12-24

### Highlights

#### Security

- Security fixes: update as soon as you can.

### Fixed

- **slatebox:** install the signed 2.70.16 image ([27484b32](https://github.com/Slatebox/slatebox/commit/27484b3218ab69358b3d582b9c74a9ebf2f77a91))

## [2.70.16] - 2026-12-24

### Highlights

#### Fixed

- **Leaving a slate while a change is still being saved no longer loses notes.**
- **The Versions panel says when a version is kept.** That's when you undo or redo, for three days. Before, it said versions were
  saved automatically.

### Fixed

- **slatebox:** install the signed 2.70.15 image ([69a920ed](https://github.com/Slatebox/slatebox/commit/69a920ed2885cdac47786b2e3d8bfd37263a3707))
- **ship:** the names check reads only files git has or would take ([694a9088](https://github.com/Slatebox/slatebox/commit/694a9088ad94d30d40c3face38cc025758065e24))
- **versions:** the Versions panel, the chat and the API say when a version is kept ([5db9049d](https://github.com/Slatebox/slatebox/commit/5db9049d60f47205fbbff11d2befbbe05c4043d8))
- **saves:** a slate that was taken down is never read for a save ([f9eaa198](https://github.com/Slatebox/slatebox/commit/f9eaa198223af3314a42d914c351639f129d4b8d))

## [2.70.15] - 2026-12-24

### Highlights

#### Security

- Security fixes: update as soon as you can.

#### Changed

- **My slates, Team slates and projects show changes when you come back to the tab.** A slate saved since you left gets a
  fresh picture. Your page, your filter and your place in the list stay. The pictures no longer keep a live connection each.

#### Fixed

- **People who can comment can open comments and start a new one anywhere on the slate.** One press on a comment bubble
  opens it. You can add comments without a team.
- **When you open a slate online, words an agent changed and notes it moved stay that way.** This holds for changes made
  from this release on.
- **A presentation is saved with the style you ask for.** "Make a presentation in the neon style" in Ask Slatebox saves Neon,
  whatever the agent would have picked. This works for all eight styles. If Slatebox has no such style, the answer says which
  one it used.
- **The older three-container kit now makes an encryption key at `./run init`,** so agent keys and sign-in secrets can be saved
  there. An existing server gets one with a line from [COMPOSE-KIT.md](self-host/COMPOSE-KIT.md). A server without a key still
  starts, and its log says what doesn't work.
- **A presentation's step lights up when the window changes size on the way to it.** Before, its words could stay dim
  until the next step, and in a course the question there took no answers.
- In Firefox, the bar for a selected line on a map opens right above the line.
- Administrators no longer get "This page isn't here" when they open an admin page by its address or reload it.
- **A presentation keeps its style when you open it again.** Present no longer plans it anew because the style added its own
  title cards and captions to the slate.
- **PowerPoint files have their captions** also when a style was chosen for the presentation but the slate doesn't wear it,
  or no longer does.
- **No empty steps after "Remove style".** The steps that showed the style's own cards now show the notes they are about.
- **Done in the Share window applies what you picked,** and the window stays open when it can't. Leave it another way and it
  asks whether to apply or discard. Under Unlisted and Public it says what the link lets people do now. A project's Share
  window tells you when an email address you typed hasn't been invited yet.

### Added

- **self-host:** the three-container kit makes an encryption key at init and hands it to the app ([def9c3b0](https://github.com/Slatebox/slatebox/commit/def9c3b0fab93d79d81b0e3f948b6f39cf0afd01))
- **comments:** start a comment on a new bubble, saved together with its first comment ([b25251f2](https://github.com/Slatebox/slatebox/commit/b25251f2a4e845b50c87d1a7460ddbdec0a1047a))

### Changed

- **slates:** a slate's picture follows no list of edits ([e984697f](https://github.com/Slatebox/slatebox/commit/e984697f9b4582c46f01d56a76b13475dffa36b7))
- **slates:** a slate's picture joins no live room, and goes with its card ([95648f15](https://github.com/Slatebox/slatebox/commit/95648f15ccb4369534d762f677210c235a3780af))
- **present:** the layout older plans were kept by is read where it is compared ([1502da50](https://github.com/Slatebox/slatebox/commit/1502da507da3f74779c9cb480a8a76fe801c4bd3))

### Fixed

- **slatebox:** install the signed 2.70.14 image ([6e900dfa](https://github.com/Slatebox/slatebox/commit/6e900dfa3253f313f3fde5d9531757fca857e0b1))
- **live room:** the page asks for the stored value where the live room holds one an agent has since replaced ([36242d3a](https://github.com/Slatebox/slatebox/commit/36242d3aa952a83d53bd4be267cc7acfe0291cb0))
- **offline:** where neither the person nor the slate is in a team, a student, viewer or commenter keeps no copy of it ([e5451f34](https://github.com/Slatebox/slatebox/commit/e5451f347096be1e55fd0936816975a4cc12b054))
- **canvas:** a page that may no longer open its slate leaves it ([a45fe1db](https://github.com/Slatebox/slatebox/commit/a45fe1dbf89c37671683d40a018a6f75eaef614f))
- **canvas:** what someone wrote is kept before the page leaves its slate ([1ada9bc0](https://github.com/Slatebox/slatebox/commit/1ada9bc094bacf2787579d1b91f3625a4e93931d))
- **present:** a step whose flight a change of size cut short is lit like any other ([025c8f18](https://github.com/Slatebox/slatebox/commit/025c8f1875fe427e7c00467323dd367aca28e517))
- **present:** a saved view shown in a flight ends the flight, and the step does not land ([874549ec](https://github.com/Slatebox/slatebox/commit/874549ec097f91440aadc3492195c8a966f76cc9))
- **slates:** someone on a page of slates that is gone gets the last page there is ([21dfcc38](https://github.com/Slatebox/slatebox/commit/21dfcc38a252368bc5e6dd761a20d155cc5f1004))
- **admin:** administrators get their page, never the 404, while sign-in is still on its way ([8ba25b43](https://github.com/Slatebox/slatebox/commit/8ba25b43180537ce1a38074523b0ae1edb99c18e))
- **present:** in a course too, a saved view shown in a flight ends the flight, and the stop does not land ([ecb87d62](https://github.com/Slatebox/slatebox/commit/ecb87d62458398a41146f5c6cf035a226c3fd3c0))
- **slates:** a card whose boards cannot be drawn shows its slate all the same ([4eb1c7b1](https://github.com/Slatebox/slatebox/commit/4eb1c7b17db92b80a41d26d7252e0b8203b969f4))
- **present:** a presentation keeps its style when opened again, and PowerPoint its captions ([ad5a0d2f](https://github.com/Slatebox/slatebox/commit/ad5a0d2fe54e48e1e3dfc9db09e1503f47a0c490))
- **present:** an agent hears when the style it chose does not show yet ([dcc76a9d](https://github.com/Slatebox/slatebox/commit/dcc76a9d7686a75f760e11ae5dcc7733b707861c))
- **present:** an export writes each caption its picture does not show, also after a style is reverted or removed ([bad44719](https://github.com/Slatebox/slatebox/commit/bad44719a035f2916d226a35df9f7a2cf6a24e13))
- **present:** the answer about an unworn style does not depend on the deck's kind ([962ff101](https://github.com/Slatebox/slatebox/commit/962ff101d3d65de5bdd07dbaa9e99da45f80f72a))
- **present:** the answer about an unworn style names the tool first, and leaves boards out ([7f714840](https://github.com/Slatebox/slatebox/commit/7f71484089ea90c2efaf6a62eeef7c29d831aca5))
- **present:** after "Remove style" no step is empty: it frames the notes it is about ([e949467e](https://github.com/Slatebox/slatebox/commit/e949467e057957984da65485ca555da87e235a34))
- **share:** the Share window says who can open a private slate ([d971b09b](https://github.com/Slatebox/slatebox/commit/d971b09bea8bc44937f5688c2451e12f2c9e22ca))
- **share:** Copy link says who the slate's own address opens for ([343153eb](https://github.com/Slatebox/slatebox/commit/343153eb7e110de910b964c3af484146511f234c))
- **share:** Done applies what is picked in the Share window, and no other way out loses it unsaid ([ddb223c3](https://github.com/Slatebox/slatebox/commit/ddb223c398beb5c0d51d4530f6e8a93552760225))
- **share:** a project's Share window keeps an address that was typed and not sent ([e8604fd0](https://github.com/Slatebox/slatebox/commit/e8604fd0761fe86eb48bdd75b443551ac551edab))
- **live room:** a slate that opens draws what its room says at once, so the page asks about places notes really stand at ([4c47f0ac](https://github.com/Slatebox/slatebox/commit/4c47f0ac6afe1c2c5e93b19ec3e17a548c4a475e))
- **share:** the Share window waits for both answers before it says who can open a private slate ([54e7417d](https://github.com/Slatebox/slatebox/commit/54e7417d18c28425d4dad64c6718a1740a4b39fa))
- **present:** Ask Slatebox passes on the style a person names ([0a537968](https://github.com/Slatebox/slatebox/commit/0a5379689cb7c9811e1c9101c27746baa8098d48))
- **present:** a topic keeps every word, whatever style it mentions ([2e9a3d92](https://github.com/Slatebox/slatebox/commit/2e9a3d925fe4319437c6b74eabfa2ea913343a05))
- **present:** a topic that says how something is done keeps its words ([0afca848](https://github.com/Slatebox/slatebox/commit/0afca8487ec2af716bf823eda9570f3706d73feb))
- **present:** a style at the end of a topic is passed on, and no word of the topic is cut ([3fa4413d](https://github.com/Slatebox/slatebox/commit/3fa4413d46846b07b7b8dd7adef9c3dea1b2eebe))
- **stylebar:** frame a selected map line by getBBox through getScreenCTM ([9d6145be](https://github.com/Slatebox/slatebox/commit/9d6145be43ceedc8f49e6e0d758ecf85a8ec0c92))
- **canvas:** one press opens a comment bubble, and people who can comment start one from + ([a6594eb5](https://github.com/Slatebox/slatebox/commit/a6594eb590acc46d4c5cf0ca7a1d56d69f83bc8b))
- **comments:** a started comment is listed at once, for its writer and for everyone who has the comments open ([0afab84e](https://github.com/Slatebox/slatebox/commit/0afab84eca5fc5da48017bfce3a041b7fbd851c6))
- **comments:** a bubble that went with its last comment goes on every open page, and stays away ([b560060c](https://github.com/Slatebox/slatebox/commit/b560060c448d5daf3841425679903f5d5f4fa49c))
- **share:** while a change is open, the Share window's row is Discard and then the main action ([d05f0726](https://github.com/Slatebox/slatebox/commit/d05f0726f1bbf307234392829961f5b9c7abe6de))
- **share:** on a phone the Share window's two buttons stand side by side at the right ([6183b2f9](https://github.com/Slatebox/slatebox/commit/6183b2f905e5d3c56fcaf17e45ebb3c484f28058))
- **share:** an Enter still held down from Done presses nothing in the Share window, and after Esc the main button answers at once ([eb2c8d8b](https://github.com/Slatebox/slatebox/commit/eb2c8d8b8a1ef3c2d82791ed22c4ec6d37ae8bcb))

## [2.70.14] - 2026-12-24

### Highlights

#### Changed

- **A project's link does on each slate what the same link on a single slate does.** With a link for commenting, people comment,
  chat and join the call. With a link for editing, they also change the slate, lead a talk and make a copy. Once opened, the
  slates stay open at their own addresses, for up to 30 days or until the link is switched off.
- **The "@" list marks people who can't see a slate's comments.** If you mention them anyway, you read that they weren't told.
- **Deleting an account also deletes what only that person had outside their slates:** library drafts, printable pages
  saved as drafts, private shapes and icon packs, scripts their agents ran, notifications and connected clusters, with
  their files, and the same for what they made as a guest before they signed in. Work published in the library and work
  shared with a team stays.
- **When an account goes, more goes with it.** On Slatebox Cloud, the copies of emails sent to the account's addresses are
  deleted too, also those from before the account existed, such as an invitation. What we kept about how its owner found
  Slatebox, and their tips, now goes as well when a team's admin removes the account or when it goes with its team.
- **The unsubscribe link in a tip stops every tip to that address.** It also works after the account the tip was for is
  gone, and stops the tips of a newer account with the same address.
- Restoring or importing a slate now says when some pictures or drawings couldn't be kept.
- **Picture and icon search are off for student accounts, and for students and guests on class slates.**

#### Fixed

- **A project's page fits a phone.** On a narrow screen the folders no longer take up most of the page: one button names
  the folder you are in and opens the list of folders over the page. The title, the buttons and your slates use the full
  width. Back closes the open list first.
- **Renaming a folder starts in its name.** Choosing Rename puts the cursor in the name field, so you can type at once.
- **A slate's menu shows Delete only to people who can delete it:** the slate's owner and, on a project's page, the project's owner.
- **What you type on the start page while it loads arrives whole,** in order, with the cursor where it was. If the page stalls, Try again brings your words back.
- One Undo takes back everything you kept with Keep all, also when an agent added a lot at once.
- **Undo after you keep an agent's change also brings back the slate's name for good.**
- **What you change right after a slate opens is kept more often.** On a slow connection, a change made before the page had its
  live connection could miss your teammates, or be gone after someone's Undo. This is now rarer. A note added that early can
  still go missing on a slate that was changed in a page from before this release. (Ships together with slateboxjs 4.3.1,
  which has the other half.)
- **Work done offline is not replaced by older words** when you change the same note again as soon as you are back.
- Presentations show their notes and words in Firefox.
- The card about the people you worked with no longer opens during a call, a presentation or listening. It shows
  once that ends, with anything you already did on it.

#### Security

- Security fixes: update as soon as you can.

### Added

- **projects:** comment through a project's link ([ecaa4b15](https://github.com/Slatebox/slatebox/commit/ecaa4b15613539ce2a2a9897ef50de23984fac36))
- **projects:** one place that knows by which project link someone came ([91434aa8](https://github.com/Slatebox/slatebox/commit/91434aa8ff917df5a006bdb291fb992335e27b60))
- **projects:** a slate opened by its project's link stays open at its own address ([ab89627d](https://github.com/Slatebox/slatebox/commit/ab89627d3be4a53598b32ad132d015a78156d06b))
- **projects:** voice and calls on a slate opened by its project's link ([7c3ef9b6](https://github.com/Slatebox/slatebox/commit/7c3ef9b6b4ab03bbafa9ef2a11252729c5727314))
- **projects:** votes, private rounds and workshop rooms on a slate opened by its project's link ([87c05d5e](https://github.com/Slatebox/slatebox/commit/87c05d5e54bde5537e3183e50df68f7f28f6c725))
- **projects:** walkthroughs, checks and Make a copy on a slate opened by its project's link ([433552ce](https://github.com/Slatebox/slatebox/commit/433552ced6149af811f13fa8a6d05249e5997307))
- **projects:** imports, brand, security marks and sign-offs on a slate opened by its project's link ([edf22086](https://github.com/Slatebox/slatebox/commit/edf22086bf2821bdbfb461c9678636aeb4bd2290))
- **projects:** Make a copy in a project's list for an edit link, and a slate's settings, icon credits and download notes ([8e0d2c98](https://github.com/Slatebox/slatebox/commit/8e0d2c98f1c09dffb74bdd544e821f82563a7549))
- **projects:** leading a talk and a room for phones on a slate opened by its project's link ([a4017d47](https://github.com/Slatebox/slatebox/commit/a4017d47aaa36333e921604757ed086a0b53071f))
- **projects:** Present and a slate's parent on a slate opened by its project's link; nothing is published by one ([e203b849](https://github.com/Slatebox/slatebox/commit/e203b8493e6df4cf820020b9fb23ff54135f875e))
- **projects:** comments, chat, boards and mentions on a slate opened by its project's link ([1e765659](https://github.com/Slatebox/slatebox/commit/1e765659b8e1fb8cdadaaa5e92b03db953d582d9))
- **accounts:** a deleted account takes what only its person had outside their slates ([4e99deae](https://github.com/Slatebox/slatebox/commit/4e99deaece16a7369d11b522330316a4e8b42f64))
- **slates:** restoring a version or importing says when pictures or drawings could not be kept ([79276beb](https://github.com/Slatebox/slatebox/commit/79276bebbdbb5529c74d12ae9e0ff206dee6c076))

### Changed

- **server:** open pages share the rows they show instead of copying them ([1d0e297b](https://github.com/Slatebox/slatebox/commit/1d0e297be84e2f32a2f594c15feaa650dc776500))
- **projects:** what is open by a project's link is asked by the slate marks and the regular pass ([b817a319](https://github.com/Slatebox/slatebox/commit/b817a319ec3864edf4dbc6f0ce63748a791ae2a8))
- **tests:** the tests a change reaches run several suites at a time ([9660c89a](https://github.com/Slatebox/slatebox/commit/9660c89a58fb9a9d700d5e61ca467f392b8d5f7e))
- **server:** two versions of a slate are compared in short turns, in one small table ([b1bbc14d](https://github.com/Slatebox/slatebox/commit/b1bbc14d5d4a830e90279ecfbcd8c37ef5bc8ead))
- **new:** the start page's code and @mui/system run in slices ([fb1fe0f5](https://github.com/Slatebox/slatebox/commit/fb1fe0f524be051e0b6fb71e21152754eebf426e))

### Fixed

- **slatebox:** install the signed 2.70.13 image ([b48d525c](https://github.com/Slatebox/slatebox/commit/b48d525c7b306d8e67016a5cf314a1b359ae2a7f))
- **projects:** a project's page fits a narrow screen ([d2f243a2](https://github.com/Slatebox/slatebox/commit/d2f243a2d8b1151d105b16fa662a59b28bfa89fc))
- **projects:** Back closes the open folders, and naming a folder keeps its place ([966cf0c6](https://github.com/Slatebox/slatebox/commit/966cf0c6cc97f5522bd9113c1151e7a5027a270e))
- **projects:** people who open a project through a link can open its folders ([2b1007b6](https://github.com/Slatebox/slatebox/commit/2b1007b65f10d79fcde5341c012eb1a6bb57a833))
- **projects:** someone on a project's link sees no button that always fails ([86827bd2](https://github.com/Slatebox/slatebox/commit/86827bd2cea616d804bfdfd291f306934304f2a9))
- **projects:** Escape on Save or Cancel ends only the naming of a folder ([cbfd7b5d](https://github.com/Slatebox/slatebox/commit/cbfd7b5d70ce8d405ee2a69e4a5f806f0a107375))
- **projects:** open a copied link with an expired session, and keep the buttons after a failed request ([43344830](https://github.com/Slatebox/slatebox/commit/43344830d5a632f555a45dff2903bdb1caff2e66))
- **projects:** a slate opened by a project's link waits at most 3 seconds for its guest ([0dd986cf](https://github.com/Slatebox/slatebox/commit/0dd986cf5f207beee7dcb951021898b1b4a7db81))
- **projects:** a slate opened by a project's link stays open for viewing with no account ([6f14cdff](https://github.com/Slatebox/slatebox/commit/6f14cdff368cdc00d1fe83ec9466da42841b89d4))
- **projects:** a slate opened by a project's link shows what an agent saves, with no reload ([d0273a08](https://github.com/Slatebox/slatebox/commit/d0273a08cd709744d8f141df96586499855b9818))
- **projects:** signing out forgets the words typed before anything else ([0910a47f](https://github.com/Slatebox/slatebox/commit/0910a47fb29c08635e5026598e5a57aa6220b5f0))
- **projects:** by a project's link, no button that asks the Slatebox agent and is then refused ([0e4157c9](https://github.com/Slatebox/slatebox/commit/0e4157c9bf4402fe2ac29aea78c0cc5e8a2308b0))
- **comments:** a name marked in the "@" list loses its mark once the slate is shared with them ([58b9ae62](https://github.com/Slatebox/slatebox/commit/58b9ae62c35c1960ca875040a49ae134dd32516d))
- **projects:** a slate's menu offers Delete only to its owner and the owner of its project ([7eaee9a4](https://github.com/Slatebox/slatebox/commit/7eaee9a4cdb217695f59abfc0044a7f31e94c870))
- **comments:** the list of people after "@" can be read again ([04853105](https://github.com/Slatebox/slatebox/commit/04853105405eccee23b2159b5ec498aa4eaee440))
- **comments:** say what is true of someone a mention does not reach, and Delete only where it works ([f1be8c00](https://github.com/Slatebox/slatebox/commit/f1be8c00c3ae2d42be638bad22d1d6813237320f))
- **ship:** a suite that is red beside others runs once more alone before a release stops ([e58c8b92](https://github.com/Slatebox/slatebox/commit/e58c8b92bf2e0566f8526d489fb3aa04059a5a2e))
- **ship:** a test that was red beside others keeps its name in the ship report ([3d531d78](https://github.com/Slatebox/slatebox/commit/3d531d78f62b743d41fd59fd03bce34ce42c3484))
- **server:** colors from agents always draw ([6564452f](https://github.com/Slatebox/slatebox/commit/6564452fb539c938a7db9cf576d0824a439f6f3b))
- **server:** a note is stored the way every canvas draws it ([4d05ff81](https://github.com/Slatebox/slatebox/commit/4d05ff81ee366f9a48e4bf27caaa5445b096e0dc))
- **server:** what keeps a slate from opening is named by the canvas's own rule ([f1c1abc2](https://github.com/Slatebox/slatebox/commit/f1c1abc22d9cfeb78c6716d9e7da323ea593676e))
- **server:** a note without options is stored with its values where every canvas looks for them ([843aa319](https://github.com/Slatebox/slatebox/commit/843aa319655c0a55a11c06137bd69de3fa413751))
- **accounts:** a part of a deleted account whose write failed is finished later ([cdc31225](https://github.com/Slatebox/slatebox/commit/cdc31225279deedb9d09e28f27657b7a24f99961))
- **accounts:** a member removed keeps the chat lines they wrote as a guest ([9f81c96b](https://github.com/Slatebox/slatebox/commit/9f81c96b4e8afbf87cf92370251a29b8d9c7adce))
- **accounts:** a guest not read, or not whole, is finished with the account ([5aa1abeb](https://github.com/Slatebox/slatebox/commit/5aa1abeb704552bc7de480eae8c44b9abc25bddf))
- **accounts:** every step that carries on after a failed write is finished later ([d3b08ae6](https://github.com/Slatebox/slatebox/commit/d3b08ae6dfe9330397974367e931fafb2dfd9f29))
- **accounts:** finishing what is left never touches a living slate ([3b72d72b](https://github.com/Slatebox/slatebox/commit/3b72d72b4f0626804a3f8e6cb29b959dfef56d1e))
- **accounts:** no marker touches what still exists, none holds the others up ([caf2c5ad](https://github.com/Slatebox/slatebox/commit/caf2c5ad13405d8b8244c63afafee008b17bd7a9))
- **roster:** a student a stopped delete locked out is let back in when they return ([42b319fa](https://github.com/Slatebox/slatebox/commit/42b319fa8b6fcba4831c375dfc1ae224601b213e))
- **accounts:** copies of emails and first-visit notes go with the account, however it goes ([2b54d81e](https://github.com/Slatebox/slatebox/commit/2b54d81ea06b725d32394cb0f44a404727adfca2))
- **tips:** an unsubscribe link stops every tip to its address, whichever account has it now ([85923765](https://github.com/Slatebox/slatebox/commit/859237650f0fc6fdc05aa55cd2c9a440a4caae07))
- **new:** words typed while the page loads arrive whole, in order, with the cursor where it was ([e395d6f9](https://github.com/Slatebox/slatebox/commit/e395d6f9ff47454cd152eb2ce0a4212493c5c7ad))
- **new:** while a word is mid-way in an input method, only the box being typed in is read out ([3704d7f6](https://github.com/Slatebox/slatebox/commit/3704d7f6d58307c8bcecb630e07fb6330dc27a24))
- **new:** words kept for Try again arrive in the box after the reload ([b6910e11](https://github.com/Slatebox/slatebox/commit/b6910e1176b8360f54db406e0120fac1825244d6))
- **new:** Try again shows above the served question while someone is in it ([f0ad6c1f](https://github.com/Slatebox/slatebox/commit/f0ad6c1f609edcf12c2cfa466c38a3fd96f64b12))
- **new:** after Try again the person is back in the box, the cursor at the end of their words ([dc759d70](https://github.com/Slatebox/slatebox/commit/dc759d704e9f343dc0ec887f21332f0d64fe7672))
- **offline:** a gone account's waiting edits leave the browser; unclaimed ones after 30 days ([9459813c](https://github.com/Slatebox/slatebox/commit/9459813cdd836de0f84b88da975962046141d9ee))
- **offline:** unclaimed waiting edits go only when another member signs in ([03028f2e](https://github.com/Slatebox/slatebox/commit/03028f2ef7e51c5b0a68ea59fa1a40cf4e5b9cea))
- **offline:** an account still loading is no member for the 30 days ([03d778ac](https://github.com/Slatebox/slatebox/commit/03d778ac22007ead6147f72602ee28d2df6c2a70))
- **offline:** a gone account is asked about while anything of it is kept, after the page's last words ([3d97e75c](https://github.com/Slatebox/slatebox/commit/3d97e75c6471b52d0d40a3a3b41de6b152016eaa))
- **offline:** the page-open ask waits for an idle page; an id the server refuses never blocks the rest ([3f5344f1](https://github.com/Slatebox/slatebox/commit/3f5344f1b65e079499813774da5bdd9d16584b16))
- **suggestions:** one Undo takes back a whole Keep, however large ([7d072aea](https://github.com/Slatebox/slatebox/commit/7d072aead79d8984dd41057c4a494cc0f89dd0ea))
- **drawings:** a picture held in its address is counted as the canvas counts it ([71f3c560](https://github.com/Slatebox/slatebox/commit/71f3c56094dc46ab8136a1cdf63beac04556eebe))
- **drawings:** a picture's own meaning of nbsp is the one that counts ([21e1649e](https://github.com/Slatebox/slatebox/commit/21e1649ee36bd27d778482d6679e6137e5bfe865))
- **drawings:** a picture on a board's card or tile is read as a note's is ([9abb6446](https://github.com/Slatebox/slatebox/commit/9abb6446471abda152f0835d5d93f20b5677c618))
- **presentations:** a deck's cover and step pictures are web addresses ([b0c2c007](https://github.com/Slatebox/slatebox/commit/b0c2c007c7f5a3706eb640e1824c71607f1f4abd))
- **drawings:** a board's item loses only the picture that is not taken ([60345ed7](https://github.com/Slatebox/slatebox/commit/60345ed716cda80fbe81d16e012699acbf2aba97))
- **drawings:** a group's pattern and marker may stand inside the group ([8774a86d](https://github.com/Slatebox/slatebox/commit/8774a86d3e7d12128f810147eafd38b0d00033f3))
- **slates:** how long a drawing's words and lines are counts each time they are drawn again ([ede01be4](https://github.com/Slatebox/slatebox/commit/ede01be41aab0d4363886fb2fec57f0053487aba))
- **agents:** an agent whose drawing is left out is told what to use fewer of ([a124993b](https://github.com/Slatebox/slatebox/commit/a124993bd7a87694aa6c0bb3572b9d7f68802fe2))
- **export:** a large slate's hosted SVG keeps every note ([12b48f3f](https://github.com/Slatebox/slatebox/commit/12b48f3fbef558676fb2064723c5555910bca18c))
- **agents:** a suggestion is refused for its own drawings only, and says why ([b2fa7eba](https://github.com/Slatebox/slatebox/commit/b2fa7eba88ac55b2563caef81dd4b34901d489b4))
- **export:** a hosted SVG leaves out only drawings that are too much by themselves ([fe87d9e1](https://github.com/Slatebox/slatebox/commit/fe87d9e1e14e105b7ce37988f0669ed4f8733d3d))
- **export:** a hosted SVG counts the pictures its notes hold, as a save does ([99954dd6](https://github.com/Slatebox/slatebox/commit/99954dd673c79b7bca304dc7814eab434da0aa73))
- **agents:** a suggestion counts the pictures its notes hold, as a save does ([a2e3e4fb](https://github.com/Slatebox/slatebox/commit/a2e3e4fb2ac12bfd4d0354af322184fe31a74e9f))
- **export:** hosted SVGs are read in turns, one at a time for each person ([08e4a091](https://github.com/Slatebox/slatebox/commit/08e4a091091aa0a21dd1f9943ecef72424d93342))
- **export:** a hosted link that waits says so after two minutes, and a closed page leaves the line ([7400f0c2](https://github.com/Slatebox/slatebox/commit/7400f0c29dc04498c81ddbb28f556289b193e582))
- **export:** the large hosted links on a server hold so many characters together, and one that does not fit is told at once ([e964c627](https://github.com/Slatebox/slatebox/commit/e964c627a6a9ed4c8250f31e41c90b54ccf22639))
- **offline:** the live room's older words no longer replace what a person changed offline and again on their return ([3a6be094](https://github.com/Slatebox/slatebox/commit/3a6be094cfbdfab76c076b990458cd31ba0a098e))
- **offline:** the page tells the engine what the server handed over and what was deleted offline ([e8f96b60](https://github.com/Slatebox/slatebox/commit/e8f96b607f6780b46e7616b14cc294e63323b5de))
- **offline:** every whole slate sent to the room names the notes it takes away ([5f0e8204](https://github.com/Slatebox/slatebox/commit/5f0e8204357944e1d121aa0afeb0e059bdfd6f5a))
- **offline:** an empty entry in the room is passed over ([2155df7e](https://github.com/Slatebox/slatebox/commit/2155df7ec4bee6bebae771aa5ad10bce24a6e600))
- **offline:** a whole slate sent to the room names what a saved run took away too ([cf29b957](https://github.com/Slatebox/slatebox/commit/cf29b957f851240c621d40880dc5f102f6be595e))
- **together-card:** never over a call, a talk or listening; one close; balanced buttons ([82fda96e](https://github.com/Slatebox/slatebox/commit/82fda96ea658f537189a6e440c9f070743a2a4e5))
- **together-card:** never ask while held; a call never brings back the buttons after a save ([b25a28d1](https://github.com/Slatebox/slatebox/commit/b25a28d1ac4eaa475cead7f142610032ec281f43))
- **together-card:** a save's late answer is never shown on another slate ([5c86fbff](https://github.com/Slatebox/slatebox/commit/5c86fbffe361341aea805888af4f20c96bac1d1d))
- **together-card:** on a phone the X is tapped in a 44px square, its look unchanged ([074177b1](https://github.com/Slatebox/slatebox/commit/074177b1ebe1357fca6475e6e5e754a8bd6ec392))
- **ci:** un-corrupt test:pages/offline/sign-out suites + guard against it ([4d33c7a1](https://github.com/Slatebox/slatebox/commit/4d33c7a18a5ae7df22876de53894fb0108174b73))
- **offline:** a note a saved run took away leaves the room too, where a page put it back as it joined ([7a8be386](https://github.com/Slatebox/slatebox/commit/7a8be3867cab395df0ba89fc1671b349cc6ed6e2))
- **canvas:** storedNotes uses React.useRef (useRef is not imported: no slate drew) ([a9377a72](https://github.com/Slatebox/slatebox/commit/a9377a72cf3559fce7896ae5fa02391dafac25d3))
- **saves:** Undo after keeping an agent's change saves the slate's settings back too ([bfd0a158](https://github.com/Slatebox/slatebox/commit/bfd0a1584dd819d7cccfa1774881dcf3fa0f1101))
- **offline:** what counts as stored as a page joins its room follows the runs drawn since ([0a71bc6e](https://github.com/Slatebox/slatebox/commit/0a71bc6e060e98772ff8cef893c4625249b188ce))
- **present:** presentations show their notes and words in Firefox ([ded7ca98](https://github.com/Slatebox/slatebox/commit/ded7ca980995c3a1d5c390ba2c0226f1784a7068))
- **live room:** the words a Keep puts on a note are in the room too ([7250caed](https://github.com/Slatebox/slatebox/commit/7250caedf74dcc605bef0117cf6c123e5ca71eeb))

## [2.70.13] - 2026-12-23

### Highlights

#### Changed

- **Sign-offs say whether the reviewer also changed the slate: yes, no, or could not be confirmed.** "No" appears only
  when the save log leaves no doubt. When it can't be confirmed, the reviewer can add their own statement that they made
  no changes, and the record shows it as their statement, not as something Slatebox checked. The PDF, the check page and
  the evidence bundle say the same.
- On sign-offs made before this release, "Own change" and "Changed by" come from a save log that could miss a change, or
  credit it to the wrong person, when people edited together. If a record doesn't show "Reviewed own change", that doesn't
  prove the reviewer made no changes.
- **Slatebox answers faster when many people have slates open.**

#### Fixed

- **Undo after keeping an agent's removal saves the notes it brings back.** They were on the slate again, but gone the next time
  it was opened. The same goes for a drawn stroke that an agent tidied into a shape.
- **Restoring an earlier version from the Versions panel is saved** and shows for everyone who has the slate open.
- The student privacy page and the draft school agreement now say exactly which data is encrypted and which is not, how
  long regular backups are kept, and who stores them. They no longer say that access on our side is logged: it is limited,
  but there is no log of it.
- Once this version is installed, the name of a student who signed off is no longer shown outside the slate's team, also
  after their account is deleted. The student privacy page and the draft school agreement now also say what stays when a
  student's account is deleted, and who can delete it.
- **The list of people after "@" in a comment can be read again.**

#### Security

- Security fixes: update as soon as you can.

### Changed

- **server:** answers come faster when many people have slates open ([523b8ad3](https://github.com/Slatebox/slatebox/commit/523b8ad3a786d933fc3edabe535f952c86567f4f))

### Fixed

- **slatebox:** install the signed 2.70.12 image ([1dd93106](https://github.com/Slatebox/slatebox/commit/1dd93106a29fd1fde7901bbac71a1e6a357c3b90))
- **versions:** Restore in the Versions panel reaches everyone who has the slate open ([f8f65e63](https://github.com/Slatebox/slatebox/commit/f8f65e631bbe35c34ffcbd98b6f2ffeb147fbd78))
- **versions:** a version put back leaves sharing alone, and says when it can't be put back ([804c0cdc](https://github.com/Slatebox/slatebox/commit/804c0cdc1281f6f410174d2ff5b023ce1913e7bf))
- **versions:** a signed-off version that can't be restored leaves the list open to try again ([e1cbf641](https://github.com/Slatebox/slatebox/commit/e1cbf641463e600ec1dc66212a93d82e642da5ec))
- **saves:** a note a run removed and Undo brought back is saved again ([3b6a5533](https://github.com/Slatebox/slatebox/commit/3b6a55330ea0cd537143c58376fc909f03d4a763))
- **server:** one change stream feeds every open page's slate ([8fe0931f](https://github.com/Slatebox/slatebox/commit/8fe0931fd457183ae6725f922fe5b27759cff17d))
- **server:** open pages are asked a few at a time after the stream reopens ([45cc9598](https://github.com/Slatebox/slatebox/commit/45cc95984aa983e236d9d8bfa9c631407b27609b))
- **server:** the regular pass rechecks every open feed's read access ([c98dd714](https://github.com/Slatebox/slatebox/commit/c98dd71460b9fb2beca73ee24a02e005e3ef3139))
- **comments:** the list of people after "@" can be read again ([3be2e7c9](https://github.com/Slatebox/slatebox/commit/3be2e7c909ce7abee7767e550797153479f61c2b))
- **versions:** a slate opened after an earlier version was put back no longer says so again ([494833e8](https://github.com/Slatebox/slatebox/commit/494833e8369ba85a375c8197c63cd09e57153c14))
- **mail:** never send to reserved, undeliverable test addresses ([0f92bf45](https://github.com/Slatebox/slatebox/commit/0f92bf45d7257a91037f1236f4ddeaa993f8a099))
- **mail:** screen reserved test addresses only when the mail service is Mailgun ([3ffe32ad](https://github.com/Slatebox/slatebox/commit/3ffe32ad6bd733f2395520e4882bf4836469628c))

## [2.70.12] - 2026-12-23

### Highlights

#### Changed

- **The start page (/new) answers sooner.** You can click and type while the rest of it is still loading.
- **A server uses less than half the memory.** It no longer keeps the maps of its own code in memory. A server's log names lines
  of the built files; [docs/releasing.md](docs/releasing.md) says how to read them.

#### Fixed

- **Publishing a presentation again never leaves its link empty.** The new version goes up before the one before comes down, and
  the link plays the version published last.
- **A publish that is refused always says so,** and the version before stays up.
- **Leaving a slate also leaves its call** and turns off the microphone and camera.
- **What teammates write while a slate is still opening isn't lost.** It appears once the slate has loaded.

#### Security

- Security fixes: update as soon as you can.

### Changed

- **new:** the start page's code and @mui/system run in slices ([db22c70c](https://github.com/Slatebox/slatebox/commit/db22c70c0efe37d546fcdbc934e1e400a5f8b0f1))
- **new:** the page's own code runs ahead of the enterprise code ([47cd5abc](https://github.com/Slatebox/slatebox/commit/47cd5abcc9d6a205cc7ec34baa8a5aa6d2e06b9c))
- **new:** only the start page and the enterprise code start in a task of their own ([7e3cfbee](https://github.com/Slatebox/slatebox/commit/7e3cfbee2bc3871f205477ed648545f24fe8fbc3))
- **new:** the enterprise code goes on once the page has drawn ([bc2d28ad](https://github.com/Slatebox/slatebox/commit/bc2d28ad9aedefb63c0b4841c1d88ccb7b1cd09c))

### Fixed

- **present:** publishing again puts the new version up before the one before comes down ([e622de6f](https://github.com/Slatebox/slatebox/commit/e622de6ff95f6b232ceeffab7be5ebb73283d50e))
- **canvas:** what the live room says while a slate opens waits until the slate is loaded ([e0a43629](https://github.com/Slatebox/slatebox/commit/e0a43629500cfeec1d1f0ae360206e4547768bca))
- **present:** a publish that is refused always says so, and that the version before stays ([0cc2ccc2](https://github.com/Slatebox/slatebox/commit/0cc2ccc2e5b9a02829285022007c5f42de613ad4))
- **huddle:** leaving a slate leaves its call and lets go of the microphone and camera ([926197c2](https://github.com/Slatebox/slatebox/commit/926197c2f294e37e274a6bafd74e007c82777cd0))
- **server:** the server runs without its source maps, in under half the memory ([238516cd](https://github.com/Slatebox/slatebox/commit/238516cd282086fa012a880085fb5e57aaad2477))

## [2.70.11] - 2026-12-23

### Highlights

#### Fixed

- **Recipes, integrations and Slatebox Live are back on Slatebox Cloud.** 2.70.10 was put on Slatebox Cloud without them. Self-hosted servers had them all along.

### Fixed

- **slatebox:** install the signed 2.70.10 image ([de0168b0](https://github.com/Slatebox/slatebox/commit/de0168b0a11ae3c632748f4cf60a46ba7646e3d8))
- **build:** the enterprise staging script works when it is started through a link ([0c3f6378](https://github.com/Slatebox/slatebox/commit/0c3f6378f4aa308711e9966bfa4088516d45f284))

## [2.70.10] - 2026-12-23

### Highlights

#### Changed

- **Copy link gives the slate's own address.** When that opens only for invited people, one line says so, and on a slate
  opened through a project's link it offers **Copy the project's link** beside it.

#### Fixed

- **Pictures and files an agent makes of a slate show every note's words.** Text without a box around it was left out, so an
  infographic came out as an empty page. A slate or a course shown in a conversation has it too.
- **A file your agent makes no longer cuts the end off titles that nearly fit.** They are drawn a little smaller instead. When a
  file still leaves something out, such as a drawing, your agent is told and gets the slate's link to pass on.
- Slates open more reliably.

#### Security

- Security fixes: update as soon as you can.

### Fixed

- **slatebox:** install the signed 2.70.9 image ([46a5efa2](https://github.com/Slatebox/slatebox/commit/46a5efa2d549d8fe1113f354eaf517291e31046c))
- **drawings:** slates open more reliably ([f42216aa](https://github.com/Slatebox/slatebox/commit/f42216aa28a830e79bfdbfb6534a06ca9301fb77))
- **present:** a presentation plays reliably, and a publish that is not taken leaves the one before ([d1596f90](https://github.com/Slatebox/slatebox/commit/d1596f909d5989e4cc528bfa602d9d78e3223625))
- **present:** a screen reader reads out what publishing a presentation answers ([1f77596e](https://github.com/Slatebox/slatebox/commit/1f77596e928d004cb0d58eafefb3ce59f8b74b52))
- **export:** pictures and files an agent makes of a slate show every note's words ([a180d304](https://github.com/Slatebox/slatebox/commit/a180d304c8ad3e1a105dff817e071c24e65e0dd8))
- **export:** titles that nearly fit are drawn a little smaller, and an agent is told what a file leaves out ([66d8e9c9](https://github.com/Slatebox/slatebox/commit/66d8e9c91d63d07b7f37ccbdb635bdd93d1e42a6))
- **drawings:** a style sheet with many comments is read once through ([6245f40e](https://github.com/Slatebox/slatebox/commit/6245f40edb7d6c28241b92d9041e3e309c8a19c4))
- **drawings:** a drawing is counted within a set number of parts, and each reading keeps its own place ([8f2f50ae](https://github.com/Slatebox/slatebox/commit/8f2f50aebb1d58cd9430944c6b0f962cf51daecb))
- **drawings:** what a browser draws anew for each element is counted for each, and a style is read with its comments ([4929621a](https://github.com/Slatebox/slatebox/commit/4929621a82d422dd6a9beba26f60e68357bab661))
- **drawings:** what a group hands down is read once for all the parts inside it ([106470fc](https://github.com/Slatebox/slatebox/commit/106470fcfe4b70fc3342f6c0079e71c66c7e7cdc))
- **drawings:** the count reads each paint once and does a set amount of work at most ([0a875126](https://github.com/Slatebox/slatebox/commit/0a8751264e4d4fb894fbf5cdbd9fcf59bae3c637))
- **drawings:** one save's drawings are counted within a total of work together ([fffbbd85](https://github.com/Slatebox/slatebox/commit/fffbbd8576f40fb77bd21edf6811fd126cdc1571))
- **drawings:** what a group hands down counts for every part in it, pictures cost little to count, and large drawings are read one at a time ([ea656661](https://github.com/Slatebox/slatebox/commit/ea656661682049f97c1fc94c38e4b464cce5f8d2))
- **drawings:** a count does half as much work at most ([0259e599](https://github.com/Slatebox/slatebox/commit/0259e5990f5de41eb036363b2d850d8d8c5c9d01))

## [2.70.9] - 2026-12-23

### Highlights

#### Security

- Security fixes: update as soon as you can.

### Changed

- **library:** each check reads a text once ([d5cc4bdd](https://github.com/Slatebox/slatebox/commit/d5cc4bdda59db598fa846f3ff390744219d067aa))

## [2.70.8] - 2026-12-22

### Highlights

#### Changed

- Teams with student accounts, or accounts made by a school's roster, can't be exported or moved yet. Their slates stay where they are. Other class teams move as before.

#### Security

- Security fixes: update as soon as you can.

### Fixed

- **team-move:** teams with student accounts stay where they are for now ([869a6f7b](https://github.com/Slatebox/slatebox/commit/869a6f7b27a504470006b5cd68f3ca69356aa6a6))

## [2.70.7] - 2026-12-22

### Highlights

#### Security

- Security fixes: update as soon as you can.

## [2.70.6] - 2026-12-22

### Highlights

#### Security

- Security fixes: update as soon as you can.

## [2.70.5] - 2026-12-22

### Highlights

#### Fixed

- **Photos are in the picture again.** Download PNG, PDF and PowerPoint, Copy as picture, hosted links, Save to Google Drive,
  a printed grid and a shared slate's preview showed a broken-picture icon where a photo should be. Slates with many
  photos, and very large photos, now come out whole. A picture that can't be read leaves a gray box, and the export says
  how many there were.
- **A canceled print no longer stops a class's sign-in cards.** After printing new cards, the class page asks whether they
  printed. The old cards keep working until you say yes.
- A guest who leaves the cookie notice open is now asked to keep what they made. The card used to wait
  behind the notice and never showed.

### Added

- **classes:** tell a teacher how many slates came from the teacher before ([70fedcc3](https://github.com/Slatebox/slatebox/commit/70fedcc3bc5795d7ccf10359d0b6ce8efe0fdfc5))

### Fixed

- **slatebox:** install the signed 2.70.4 image ([e539211c](https://github.com/Slatebox/slatebox/commit/e539211c0ccb72701c3b035b3aa90e6f78925e58))
- **export:** photos are in Download PNG, Copy as picture and a printed grid again ([4e8673af](https://github.com/Slatebox/slatebox/commit/4e8673afce3975adb152da8614f275ba3d170114))
- **export:** photos kept on another address are in every picture of a slate ([eace72fe](https://github.com/Slatebox/slatebox/commit/eace72fe3948a98337e36b778020db377e327c28))
- **export:** a whole class behind one address can export its photos at once ([50be3c96](https://github.com/Slatebox/slatebox/commit/50be3c9657af32dc2f45a915c4e152372ed822eb))
- **classes:** ask whether new sign-in cards printed before replacing the old ones ([63d83533](https://github.com/Slatebox/slatebox/commit/63d83533c3635265ac8701875fa1651a91de142a))
- **classes:** even class-card actions on a phone, and room above the class line ([70d0972c](https://github.com/Slatebox/slatebox/commit/70d0972cf9b6d7e239ed3b3c718bc393ecaa38e3))
- **classes:** sign-in cards and class notes after review ([beb8aa78](https://github.com/Slatebox/slatebox/commit/beb8aa787a11561cb275c6020e599716fca862b8))
- **classes:** a plain refusal for a second print, and the class read again after it ([8d4fe0e5](https://github.com/Slatebox/slatebox/commit/8d4fe0e5db7e33eb50ad3b932d41e263a1107e92))
- **classes:** the page's own words for a print refused while the last is open ([ae8481ed](https://github.com/Slatebox/slatebox/commit/ae8481ed8ced76cd717328dcfab0142b7e5ae286))
- **classes:** show a refused print's words once the class is read again ([9609157a](https://github.com/Slatebox/slatebox/commit/9609157a084dbdbdb2dbad3d6471c5a4fb4b6f52))
- **guests:** someone who leaves the cookie notice open is still asked to keep what they made ([2e02c161](https://github.com/Slatebox/slatebox/commit/2e02c1612dec8e0ff976db53d9e6aaee0eeb0120))

## [2.70.4] - 2026-12-22

### Highlights

#### Security

- Security fixes: update as soon as you can.

## [2.70.3] - 2026-12-22

### Highlights

#### Fixed

- **The payment window says more clearly what happened when a payment gets no answer.**

### Fixed

- **slatebox:** install the signed 2.70.2 image ([bff0eac2](https://github.com/Slatebox/slatebox/commit/bff0eac2a5246e7372e75a6b4c438bdb966afb3d))

## [2.70.2] - 2026-12-22

### Highlights

#### Changed

- **One small part that breaks no longer takes the page with it.** A tip, a badge or a starter card that fails goes by
  itself and your slate stays. When something you opened stops, or can't be fetched because the connection dropped (Export,
  Slate style, a huddle, Ask Slatebox), a line says so and has a Try again button.
- **If Listen to a call stops because something broke, it says so.** The line tells you that nothing more from the call
  reaches your slate, and Listen again starts over.
- **A page that breaks says so.** You see what happened and a Reload button, in place of a loading screen that never ends.
  Your server's log then names the kind of error and the file, and never who, which slate or any words. Nothing is sent
  with Do Not Track on.
- **Public pages describe themselves better to search engines.** Every public slate, course, library item and
  presentation has one title, one description and one main address. Presentations of private and unlisted slates ask
  search engines to leave them out.

#### Security

- Security fixes: update as soon as you can.

### Added

- **slatebox:** let operators privately share and remove a public hostname ([338999fa](https://github.com/Slatebox/slatebox/commit/338999fa2c0eabd2e3b3b46f0778007e971fcf29))

### Fixed

- **slatebox:** install the signed 2.70.1 image ([a14d51a0](https://github.com/Slatebox/slatebox/commit/a14d51a0aaf8ad82afd930814980a25a7788ce27))
- **installs:** declare the shared-address index with the others, so one server makes it ([b01b5418](https://github.com/Slatebox/slatebox/commit/b01b5418b7607441dc0932ae81d8c60daed593a2))
- **startup:** the lease renewal timer never keeps a finished process open ([0a0a5c28](https://github.com/Slatebox/slatebox/commit/0a0a5c285513b4a7ee304e0e55c13be551153394))
- a part that breaks no longer takes the page, and a broken page says so ([fbcf968c](https://github.com/Slatebox/slatebox/commit/fbcf968c04131912ebf0bea543ce7672088ef49f))
- a library page the server painted hides the stopped card itself ([9a69b39a](https://github.com/Slatebox/slatebox/commit/9a69b39a7c7f75c9ad16608a8aa02c23e27af95c))
- closing and reopening Ask Slatebox gives it another try; a presenter closed mid-load throws nothing ([7752fc50](https://github.com/Slatebox/slatebox/commit/7752fc502d8e024ca018e07879214212236bdd28))
- the stopped card's mark stands in the middle; a report names what broke, never its guard ([29ef00fb](https://github.com/Slatebox/slatebox/commit/29ef00fbfaf669728d31b224ca0337381f7c8b8d))
- **app:** every part that loads later or sits beside the slate has a guard that says so, and a report carries only words from fixed lists ([004f6316](https://github.com/Slatebox/slatebox/commit/004f631651f2069e0503e4d0af2f431daba77e48))
- **app:** the stopped line stands under the header on a phone, over no control ([736b5118](https://github.com/Slatebox/slatebox/commit/736b511827276f16b0425e1c56ab9dbad0482f14))
- **app:** a page that breaks in Safari names the app's file too ([a5a7fd88](https://github.com/Slatebox/slatebox/commit/a5a7fd88adf70747ab839f85abcca8ba47d9e61e))
- **admin:** share of voice counts answers only, web search apart from memory ([851b9b3b](https://github.com/Slatebox/slatebox/commit/851b9b3b8da2e912b2d1976c46a0bfceb1f740e2))
- **admin:** share of voice says the same for a run in the headline and in Last runs, and names a provider switched off mid-run ([e987e7df](https://github.com/Slatebox/slatebox/commit/e987e7dfb810229968a6b547b491ba1b09e821bb))
- **uploads:** tell a picture's type in one pass ([f22a0936](https://github.com/Slatebox/slatebox/commit/f22a0936ebe32731f1c5b86750d741de1d8b01d1))
- **start:** read a robots.txt rule part by part ([09026e5f](https://github.com/Slatebox/slatebox/commit/09026e5f222795b47dabda10b3ef476010c20816))
- **start:** read robots.txt lines and links plainly ([df0cccb6](https://github.com/Slatebox/slatebox/commit/df0cccb612426f305bb94afc709b141492be15cb))
- **recipes:** path patterns are matched piece by piece, and a repository names at most 200 workspaces ([4593534a](https://github.com/Slatebox/slatebox/commit/4593534a04275ff1c69c35dd2d647738b05aaee4))
- **seo:** a page's words are cut to length first, and the first page's address goes when the person moves on ([69208ad4](https://github.com/Slatebox/slatebox/commit/69208ad46131982be2f1b6449a351a426b8d7d05))
- **recipes:** path patterns, long paths and names ([bd61d1a3](https://github.com/Slatebox/slatebox/commit/bd61d1a389061ebc660db9c82f178fb638155dac))
- **diagrams:** read subgraph names and start scripts in one pass ([a5126237](https://github.com/Slatebox/slatebox/commit/a5126237755a743c8982a11a38d3594cfddf4331))
- **server:** read file names, agents' words and imported fields in one pass ([b634d256](https://github.com/Slatebox/slatebox/commit/b634d2564f71fc761ddcdd724f6d72fb3f625bb5))
- **diagrams:** read a card's details in one pass ([ac6688c6](https://github.com/Slatebox/slatebox/commit/ac6688c681dde8dd7bec9f7465bd62a0d410fde0))

## [2.70.1] - 2026-12-22

### Highlights

#### Security

- Security fixes: update as soon as you can.

#### Fixed

- **A roster that arrives incomplete removes nobody.**
- **Self-hosted: a ClassLink district disconnected before this version is kept until someone confirms** on the Classes page.
  Nothing of it is deleted before that. Other rosters disconnected before it are still deleted after 30 days.
- **A team's work stays with the team when someone leaves.** Their team slates in the trash go to the team's owner, except
  in a school's classes, where people keep what they deleted. A presentation they published stays up until someone who can
  edit the slate takes it down (Present, then the version menu).

### Fixed

- **slatebox:** install the signed 2.70.0 image ([79c42a2d](https://github.com/Slatebox/slatebox/commit/79c42a2d64a5095faff01f174746e1625f5e7ca2))

### Security

- **security:** Security fixes: update as soon as you can. ([2a006073](https://github.com/Slatebox/slatebox/commit/2a0060739f8ed266337b17dd750751bac20c1542))
- **security:** Security fixes: update as soon as you can (2/2). ([3c4857d1](https://github.com/Slatebox/slatebox/commit/3c4857d18807b1d521f6605dffad9adf1fed6f8c))
- **security:** Security fixes: update as soon as you can (3/3). ([6b697a60](https://github.com/Slatebox/slatebox/commit/6b697a60b0d90ad65d53d7852d338c1e08d88330))
- **security:** Security fixes: update as soon as you can (4/4). ([bbcfc427](https://github.com/Slatebox/slatebox/commit/bbcfc4276e64059b8a96d9701eda533d5e8d85dd))

## [2.70.0] - 2026-12-21

### Highlights

#### Changed

- **Fast typing in the Integrations search keeps every letter.** Quick typing could drop letters, and a space at the end of a word.
- **More cloud services get their own icons.** Diagrams now know BigQuery, Step Functions, EventBridge, Redshift, Route 53,
  Key Vault, Firestore and 39 more by name.
- **Slatebox Pro works from the moment you pay, and says so.** Credits no longer tells someone who has paid that nothing is
  available until they confirm their email address. Slatebox Live does need a confirmed address, so the welcome and Listen to a
  call say that plainly and can send the email again. In the month you join, Credits says that its amounts are for the days left in it.
- **A shared Slatebox Business link shows the price.** Someone not signed in used to land on the start page without a word.
- **"Turn this into a PowerPoint I can download" downloads one.** Ask Slatebox gives you a PowerPoint, PDF, PNG, SVG, Excalidraw
  or draw.io file when you ask for one to take away. It used to open the import window for some of these.
- **Words typed offline are kept on your device within a couple of seconds.** Before, they could stay in the page
  alone for the first 15 seconds or so of a dropped connection, and were lost if the page ended abruptly.
- **"Build it" always shows what it built.** For some people without an account, the page could fall back to "Opening your
  slate…" as their board arrived, and stay there until they reloaded.
- **Pictures and icons on notes keep their proportions.** A square icon on a square note was squeezed, and some wide
  drawings didn't show at all. A note also keeps its picture when you change its shape.

### Added

- **diagrams:** 46 more cloud services are drawn with their vendor's icon ([c27553d2](https://github.com/Slatebox/slatebox/commit/c27553d274dea89fad8f2379c0604f4f1609447a))

### Fixed

- **slatebox:** install the signed 2.69.0 image ([bb416fe6](https://github.com/Slatebox/slatebox/commit/bb416fe641caf0ba7e66a35e4f59aeab2adde1f5))
- **integrations:** the search box keeps every letter typed fast ([3512b242](https://github.com/Slatebox/slatebox/commit/3512b242c7c8053bf2bd5262a9b9b07124c916cf))
- **chat:** a file of the slate is downloaded when someone asks for one to take away, and only then ([98611829](https://github.com/Slatebox/slatebox/commit/98611829df26f50be9e0f6be6b83640b9839674e))
- **chat:** "save a copy as PDF" downloads again; an image of the slate is the agent's to answer ([d793e593](https://github.com/Slatebox/slatebox/commit/d793e593900d6d792e59d028c726c6cf6400c54e))
- **offline:** changes are kept on the device when the server stops answering, and when the browser closed its database ([bd584f40](https://github.com/Slatebox/slatebox/commit/bd584f404f2908ea264ca2761157aab2bd60ce5f))
- **offline:** a note and a card halfway through trading places are not kept as the page is hidden ([93a6d19d](https://github.com/Slatebox/slatebox/commit/93a6d19d7c14c43ea2f09720eb488c609d3d2a4a))
- **diagrams:** Databricks takes Azure's icon only in an Azure drawing ([04fb4e9a](https://github.com/Slatebox/slatebox/commit/04fb4e9a2596c6722743a4372d11029971cbc1d9))
- **diagrams:** icons on a shared diagram's page keep their proportions, as on the canvas ([15d189ca](https://github.com/Slatebox/slatebox/commit/15d189ca5a943b82316e4b5d6ceef711cf54dad8))
- **start:** "Build it" never takes the app off the page ([af3b077d](https://github.com/Slatebox/slatebox/commit/af3b077df4c4971a9c9f69e9df53b34755336977))

## [2.69.0] - 2026-12-21

### Highlights

#### Changed

- **Buying is open to everyone who can buy.** Credits offers Slatebox Pro to new members before they confirm
  their email, as checkout already did. Slatebox Business says what it costs before it asks you to sign in or name a team.
- **After you pay, start right away.** The welcome lists Slatebox Live with the rest of what you got, and offers a call to
  listen to, a presentation and a course to begin.
- **The agent asks for figures instead of making them up.** When a drawing or a card needs a percentage or an amount you did not
  give, it is told to leave it out and ask you for it.
- **Clearer about free requests and a paused plan.** Credits says that a big request, like an infographic, can use several of
  the day's free requests. While your Slatebox Pro is paused, every screen says why, the agent's messages send you there, and
  nothing offers you Slatebox Pro a second time.
- **Tidier words and cards.** Long names stay inside their card on Integrations, Keep changes no longer covers the message
  box's label, and Credits and team settings talk about the agent and its models in the same words as the rest of the app.
  Billing messages say "Contact us about it" instead of showing a long web address.
- **A free request that fails comes back.** When the agent could not make your board, infographic, picture or presentation
  points, and had nothing to tell you, the attempt no longer uses up one of the day's free requests.
- **A school's classes know their students' ages from the roster.** A synced or uploaded class is 13 and over when every
  student's grade says so, and only then has a class code. Otherwise the Classes page says to use sign-in cards. It is
  worked out again at each sync. Setting a school to under 13 applies at once, and its class codes stop.
- **A class goes to its new teacher when the roster changes them**, with its project and students, once the new teacher
  has linked their school. Until then the teacher before keeps it. If a wrong teacher is put right within 30 days, the
  class's team-wide sharing comes back.
- **Teachers link their school portal once.** The first time, they sign in with their school address and say yes to the
  school by name. After that, ClassLink opens their account by itself. If the roster had their address wrong, the account
  with the right address gets their classes, and the other account is kept with its slates. Any confirmed address of the
  account they already have will do, and someone who deleted their account and signed up again can link the new one.
- **A co-teacher gets their place in the class as soon as they link their account**, with an account made before or after
  the class. Anyone still missing from a class gets their place at the next sync or sign-in.
- **A student whose account is gone is told to ask their teacher for a new sign-in card**, and the new card opens a new
  account in their classes.
- **A sign-in card or class code on a shared computer signs the next student in**, also when someone else is still signed
  in there.
- **"Not you?" in the Zoom panel goes back to the code box**, ready for the next person.
- **Signing in from the school portal never waits for a roster sync.** Only a teacher whose class is about to be made or
  moved may wait a few seconds.
- **A teacher in too many teams is told that a class waits**, and so is the school's admin, on the roster. The class comes
  once the teacher leaves a team.
- **A school's class is always in a team only its teacher runs.** A teacher whose classes team has other admins gets
  another team for the school's classes.
- **A teacher whose class goes to someone else is told so** on the Classes page, with links to their own slates from it.
- **A school's admin can set the ages at each school** on the roster: by grade, under 13, or 13 and over.
- **A past-term class is kept for at least 30 days after it closes**, whatever dates the school's roster gives.
- **Disconnecting a roster is final.** A sync that was running or waiting brings nothing back.
- **An emailed sign-in link works for every address on your account**, not only the first, and confirms the one it went to.
- **Confirming your address on another device asks whether the account is yours.** Open the link in the browser you signed
  up in and nothing changes. On your phone, enter the password you chose, or use your passkey, Google, GitHub or
  Microsoft. If you didn't create the account, or forgot the password, everything that could sign in before stops
  working and you choose a new password. Slates and projects stay.
  - If your address was never confirmed, you see this question the next time you open an emailed link on a device where you
    are not signed in. Nothing is deleted, whichever answer you give.
  - Adding the first address to an account your school opens asks you to confirm that the account is yours.
  - An account your school's learning system opens says so first. If you choose a new password there, sign in once more
    when you next open Slatebox from that system, and it opens the same account again.
- **One page shows what was on the account already.** After that, you see its teams, shared slates and projects, recipes,
  webhooks, integrations and your own agent connections, and keep or remove each, or keep them all. What runs by itself
  waits until you have looked, and what a webhook would have sent goes out afterwards. The page appears only when
  something on the account runs by itself.
- **Changing your email keeps the old address in use until you open the link sent to the new one.** You confirm it's you
  first, and the old address gets a short notice. The link asks whether the account is yours, and an email then lists
  what can sign in and where to remove it. You can send the link again or cancel the change on your profile, and it
  ends by itself after three days. If the new mailbox says the account isn't theirs, nothing changes and we tell you.
- **Only the newest emailed link works.** Asking for another one, or changing your address, stops the earlier ones.
- **A team admin can correct the address of someone who has not confirmed theirs yet.** The team's owner, and anyone who
  confirmed their own address, change it themselves.
- **A server administrator can take an unconfirmed address off an account** in Admin tools, by searching for it. This is
  for servers where people sign in only through their company.

### Added

- **accounts:** an emailed link asks whose account it confirms ([2ffca194](https://github.com/Slatebox/slatebox/commit/2ffca1941dc2d37e5e3db39995f26f1b3abc9f0d))
- **accounts:** confirm a new address over directory sync, docs and changelog ([557e173b](https://github.com/Slatebox/slatebox/commit/557e173b5a92a22a9f4933571285fdcb71a24dae))
- **accounts:** an emailed link to any address of an account asks the same question ([80127e5c](https://github.com/Slatebox/slatebox/commit/80127e5c17b6137239c5f0d4c5ccee25d5ee9087))
- **accounts:** a waiting change of address ends by itself, and its person hears when the other mailbox says no ([250c462b](https://github.com/Slatebox/slatebox/commit/250c462bdead0b882652d4fbec4d1806d2f76805))
- **classes:** a roster class follows its roster, and staff link their school portal once ([854d85e1](https://github.com/Slatebox/slatebox/commit/854d85e14d204b98b6f4725a6b2f1d613b737bb2))

### Fixed

- **slatebox:** install the signed 2.68.1 image ([9934eff7](https://github.com/Slatebox/slatebox/commit/9934eff74e56d2d91aae8384d89543dbff07cbaa))
- **classes:** a school portal opens an account only its person linked, and a class waits for its new teacher ([87619c70](https://github.com/Slatebox/slatebox/commit/87619c70e8d0be27aa4af8ef17b0ce1f323c7fd4))
- **classes:** a co-teacher and a teacher who change places keep the class, and one sync of a roster runs at a time ([8818cc6c](https://github.com/Slatebox/slatebox/commit/8818cc6ca4afca144587711fd404e242bad586a5))
- **classes:** a portal sign-in waits for no sync, and a school's class goes only to a team its teacher runs ([7bab793f](https://github.com/Slatebox/slatebox/commit/7bab793fdfcb79bf5363a6c55051fac39fb18844))
- **classes:** an account set up again for its address keeps its roster row, linked once more by its person ([3c5e8b99](https://github.com/Slatebox/slatebox/commit/3c5e8b998dc4bddcc890345cd7b0c82370fe30a1))
- **ui:** two overlaps, and plainer words in Credits and team settings ([829c45ed](https://github.com/Slatebox/slatebox/commit/829c45eda04009396e3a5325c1165d56ad4c2c21))
- **agent:** asks for figures instead of making them up, promises only what a board holds, US spelling in drawings ([42d7d253](https://github.com/Slatebox/slatebox/commit/42d7d253faf6eec76cca291f963882976c0a0fe3))
- **roster:** a past-term class is kept at least 30 days after it closes ([b64327ec](https://github.com/Slatebox/slatebox/commit/b64327eca7535c38106109dd334f46c2a7d52808))

## [2.68.1] - 2026-12-21

### Highlights

#### Fixed

- **A page no longer stays blank after one lost request.** When a part of the app does not arrive, because the connection
  dropped or a server was busy or restarting, the page asks for it again by itself. The server also keeps idle connections
  open longer than common proxies do, a likely source of these errors.

#### Changed

- **A guest on a shared slate is known only by their own browser.** Joining a board, saving, and keeping the slate they
  edited work for the browser that opened it, and the slate's history names that guest. The others in the slate see a
  name and a color, as before. Guests have nothing to do.

### Fixed

- **server:** an idle connection outlasts the proxy in front, so a page's code is never answered 502 ([cdad3af9](https://github.com/Slatebox/slatebox/commit/cdad3af92b2ef2bc3c5418306f346551c94e112a))
- **app:** a part of the app lost to a 502, 503, 504 or a dropped request is asked for again, on every page ([3d9462d6](https://github.com/Slatebox/slatebox/commit/3d9462d63d3b0bbe4d996bbd00e91f2727557cd5))

## [2.68.0] - 2026-12-21

### Highlights

#### Security

- Security fixes: update as soon as you can.

#### Changed

- **A slate follows your access while it is open.** When a role, a project, a link or an account changes, the page says within
  seconds what you may do now: view only, view and comment, or no access. Words you had not saved can go to a new slate in
  My slates or be downloaded, and editing comes back with no reload when your access does. Self-hosted: update the image,
  nothing to set, and an older `compose.yaml` works as it is. If you run your own collaboration relay, update it too
  ([docs/offline.md](docs/offline.md)).
- **A slate that could not be saved always says so**, with its reason, a way to try again and a download. A new slate its
  project does not take is made in My slates, and the page tells you where it is. A project page offers what your role
  allows as soon as it changes.
- **Only a person can delete a slate for good or empty the trash, on the Trash page.** An agent can move a slate to the
  trash, where you can restore it for 30 days. Every API token is refused (403 `person_required`), whatever its
  permissions.

### Added

- **trash:** only a person deletes a slate for good or empties the trash ([56e785dc](https://github.com/Slatebox/slatebox/commit/56e785dc1ea297f5b25822fb298d5a8c95d53796))
- **classes:** class sign-in cards are made by a person, and a roster's students are listed with Delete ([5f6c52d1](https://github.com/Slatebox/slatebox/commit/5f6c52d1f40c0722a56e743d2b945a2539b1d746))
- **canvas:** a slate follows its person's access while it is open ([e73f4093](https://github.com/Slatebox/slatebox/commit/e73f4093f60899837fd77812a6f5fb21de106e8b))

### Fixed

- **course:** what the full tool list costs, and what holds a big rewrite (Put an agent on your canvas) ([7a965455](https://github.com/Slatebox/slatebox/commit/7a965455f8397fd2903e0aa138d3bef64986fc6f))
- **scripts:** the disposable person's guard always ends ([ab093c75](https://github.com/Slatebox/slatebox/commit/ab093c75226231551e17051c6a81f1b0f2f4b73a))
- **permissions:** each permission says what it allows, and the roster card's row is even ([20532c4b](https://github.com/Slatebox/slatebox/commit/20532c4be13aae78cfa7fbd5046abd9c911dcf5e))
- **roster:** a deleted student's uploaded files go with the account ([674b65ae](https://github.com/Slatebox/slatebox/commit/674b65aea81eab2520dc61187c9911944d6f8540))
- **roster:** deleting an already deleted student changes nothing ([439f9d16](https://github.com/Slatebox/slatebox/commit/439f9d1637687a88552a4fa34d687e7a38e1876c))
- **api:** an address or body that cannot be read answers a 4xx on every route ([d93edd62](https://github.com/Slatebox/slatebox/commit/d93edd62a27e0f6796aa610d97d484ceea42a514))
- **roster:** a deleted student's messages, integrations and visit records go with the account ([69719c69](https://github.com/Slatebox/slatebox/commit/69719c69c266ad22b085ea97c975ed04f2c1ee5e))
- **roster:** only a student account the roster made is deleted; everyone else's is kept ([b6281320](https://github.com/Slatebox/slatebox/commit/b62813201da907ef3efb10164f6b40b74d7c1073))
- **classes:** a sign-in card or class code opens only a student account the roster made ([979fce24](https://github.com/Slatebox/slatebox/commit/979fce249e698365eaab5d511afa9eb5615a30a1))
- **canvas:** access that ends, under load and in trouble ([761cd9d6](https://github.com/Slatebox/slatebox/commit/761cd9d6f418b4f99a71be0dc457acfdca413911))
- **canvas:** a picture's connection ends with access too ([482ff61d](https://github.com/Slatebox/slatebox/commit/482ff61deb4976f0f11d4db84f1da4f90266489d))
- **canvas:** the limit on live passes is for signed-in sessions ([cbb23459](https://github.com/Slatebox/slatebox/commit/cbb23459e5117c77936df2e3a01fb086df6b1ea5))
- **canvas:** a guest's live passes are limited by the asking connection ([3b1ccd2b](https://github.com/Slatebox/slatebox/commit/3b1ccd2b11d99a51d2ea1d95738c2b2007324eeb))

## [2.67.2] - 2026-12-21

### Highlights

#### Changed

- **Maps of public GitHub repositories show the parts their maintainers would name.** (Maps stay off until you turn
  them on.)
  - Folders that the repository's own guide describes come first, and benchmarks, release scripts and tests no longer
    take their place. A workspace that is the whole program is opened, and a small library shows the packages it is
    built on.
  - Fewer wrong lines: browser code in a Meteor app is not said to use MongoDB, a C# property named like a class is not
    a use of the class, and a part "keeps its data in" a database only when its settings or several of its files
    show it.
  - A service that a compose or Kubernetes file runs from an image is shown when its settings name a database on the map.
  - The share picture is easier to read, and each map has a Copy link button.
  - A very large or hostile repository no longer runs a reading out of memory or time in the cases we tried. Where
    something had to be left out, the page says so.

#### Fixed

- **Live editing goes on for as long as a slate is open.** After about 15 minutes it could stop until the page was
  reloaded. After a reload, some later changes to text, colors, positions or deleted notes could go back to an earlier
  version. A page now opens its live connection again each time the relay ends it.
  Reload slates that were open during the update once. Self-hosting: updating the image is all it takes.
- **The sign-in buttons stay put while the page loads.** On the sign-in and sign-up pages, Continue with Google, GitHub
  and Microsoft could vanish for a moment just after the page opened, then come back and push the form down.

### Added

- **maps:** show the parts maintainers would name on maps of public repositories ([4c011630](https://github.com/Slatebox/slatebox/commit/4c01163085082201730f930aff30fda12a791737))
- **repo-maps:** our own map says what its parts are, and shows the relay and the MCP server ([cab85318](https://github.com/Slatebox/slatebox/commit/cab853182b7d7bb3335425154052aaaa3a95d7d8))

### Fixed

- **slatebox:** install the signed 2.67.1 image ([72936d10](https://github.com/Slatebox/slatebox/commit/72936d10707cbc689d0236a1b02b69938c4d104c))
- **sign-in:** the provider buttons stay from the first page to the app's own ([97eba728](https://github.com/Slatebox/slatebox/commit/97eba7285fe73bb7c492200da64cab8b2b2f2860))
- **maps:** name a library's foundations, and call a part a program only when it starts one ([20443920](https://github.com/Slatebox/slatebox/commit/204439208fb0165392dbe62960a8117a915d9f4f))
- **maps:** no false lines or taglines; stronger first examples ([4db6ea86](https://github.com/Slatebox/slatebox/commit/4db6ea8652b30176953873ab7358e4ee4dd62983))
- **maps:** tell boxes of one name apart on the share picture ([611967a3](https://github.com/Slatebox/slatebox/commit/611967a3e8abc8e8227f809c7d1f877639a46bad))
- **maps:** a terminal interface or a client is not a server for needing one ([43688aee](https://github.com/Slatebox/slatebox/commit/43688aee2c7ea5033e6bafc917fd63c3ab207535))
- **maps:** open a workspace that is the program; skip announcements as taglines ([b3bf6d81](https://github.com/Slatebox/slatebox/commit/b3bf6d818fbef3063f7e2edfa10dc06ada633253))
- **repo-maps:** close four slow paths, and say only what the source shows ([c2d11a6a](https://github.com/Slatebox/slatebox/commit/c2d11a6ae32a3ecf9b554d675da19f6d49951a04))
- **repo-maps:** a C# project uses only what it refers to; read past byte order marks ([f9bcdf90](https://github.com/Slatebox/slatebox/commit/f9bcdf901e55b393d7af8b837c47c0410ef5fb3c))
- **repo-maps:** a reading keeps to its memory and its time, whatever a repository lists ([ad9ea4f1](https://github.com/Slatebox/slatebox/commit/ad9ea4f197fc32030acd9f0d39e0d2e5f8d91476))
- **repo-maps:** a service run from an image is said to be that and no more ([bed4ae80](https://github.com/Slatebox/slatebox/commit/bed4ae802ee23594b537c74885ebc6df9c5e04d4))
- **canvas:** the live connection opens again each time its token ends ([637088cd](https://github.com/Slatebox/slatebox/commit/637088cddbdaa7324c12bd79aa1512f23263c291))

## [2.67.1] - 2026-12-21

### Highlights

- **Download works when a slate you changed offline was deleted for good.** The notice that says your changes could
  not be saved now opens on its own, with its Download button ready, instead of behind a dialog that hid it.

### Fixed

- **canvas:** Download works on the address of a slate deleted for good ([d1e32b44](https://github.com/Slatebox/slatebox/commit/d1e32b44298c8efe76cf5deb294df10f7c31790e))

## [2.67.0] - 2026-12-21

### Highlights

- **What you change offline is never dropped without a word.** If the server has a fault or is busy when you come back, your
  changes stay on the slate and in your browser, and Slatebox keeps trying until they are saved. They also stay when your
  session ends, for you alone, and when two tabs were open. A teammate's later work is never undone by your older changes
  arriving late. If you may no longer edit the slate, the page says so and you can download what you wrote.
- **Words you changed offline stay changed.** Opening the slate again could bring back the older words, or a note you had
  deleted.
- **Sign out asks when something is not saved.** Changes that still wait in this browser are saved first. When that does
  not work, Slatebox asks before it deletes them.
- **Sign in and Create an account are there at once, on a slow phone too.** The form comes with the page, and you can type
  in it, or press a button, while the rest loads. Nothing you typed is lost. If the rest does not load, the form says so and
  offers to try again. Closing the sign-up form leads to My slates, as before.
- **Your own recent slates show their name at once.** Opening one again in the same browser shows its name in about a
  second on a slow phone, where it took about ten, while the board loads. The name comes from the copies this browser
  already keeps for working offline: only for the person signed in, at most 12 slates and 30 days, and signing out
  removes it.
- **A shared browser keeps less.** When someone else signs in without a sign-out before, the slates kept there for
  working offline go, and so does one you may no longer open. Changes not saved yet are never dropped for this: they stay for
  the person who made them. Sign out now works with no connection.
- **A server with offline use turned off keeps no slates in browsers.** It removed only the part that opens Slatebox without
  a connection. Now copies made before go on the next visit, and one with changes not saved yet goes once they are saved.
- **Signing in says less, and only when it should.** "This device cannot make a passkey" shows when you press the passkey
  button, not as the page opens. Pressing Sign in twice signs you in once. On a server that signs in only by single sign-on,
  the page you asked for opens after you sign in.
- **A slate deleted for good stays deleted.** A slate emptied from the trash, removed along with a teammate, or deleted
  with a team or an account no longer comes back when a page that was still open on it saves.

### Changed

- **sign-in:** /login and /signup arrive with their form, and the app takes it over ([7b3e44be](https://github.com/Slatebox/slatebox/commit/7b3e44be6b62d27aab8683589ee05bebafd25c79))
- **offline:** name a save where its request is made, and ask before Sign out starts ([2d6201c0](https://github.com/Slatebox/slatebox/commit/2d6201c0086f8b3a427f50c235737737d8679a20))

### Fixed

- **slatebox:** install the signed 2.66.0 image ([a61d82c6](https://github.com/Slatebox/slatebox/commit/a61d82c6a6a18538735a1e9eec1cff894bd3808f))
- **ci:** the README link check reads a diagram link as a diagram, not a missing section ([349b797e](https://github.com/Slatebox/slatebox/commit/349b797e8ba5d12e610b22b462858aaaf2ca5c0e))
- **sign-in:** what review found on the sign-in and sign-up pages the server paints ([ccad6cb2](https://github.com/Slatebox/slatebox/commit/ccad6cb2aa87f944fb8e456a9bd46f7f681c90fc))
- **sign-in:** by invitation only is a self-hosted server's setting, never read on Slatebox Cloud ([73a5d35b](https://github.com/Slatebox/slatebox/commit/73a5d35b1d1d9fa3728e3c269f7cdec838aebc22))
- **sign-in:** the guest's session is read right before the password goes, as it was ([f518149a](https://github.com/Slatebox/slatebox/commit/f518149a334e2de36699cc3339e944b41b3d5b7e))
- **offline:** a browser keeps no slate for the wrong person, and none where offline use is off ([18ffb1ad](https://github.com/Slatebox/slatebox/commit/18ffb1ad065c9c2d47079bc2db36546002839ee7))
- **offline:** keep unsaved changes through faults, ended sessions, two tabs and the room's replay ([8a7aea4a](https://github.com/Slatebox/slatebox/commit/8a7aea4aa731970207a366a5ab9bc57418706a57))
- **offline:** say so when the slate that changes waited for was deleted for good ([823b7f94](https://github.com/Slatebox/slatebox/commit/823b7f949e3b6561a839aa55734525dcca95c753))
- **offline:** a late copy of a save, or an old room, never undoes a teammate's later work ([ba2b5e39](https://github.com/Slatebox/slatebox/commit/ba2b5e39d0a7bf16ee6b8850841139f77997cc36))
- **offline:** keep changes to a slate made in this page load too, from its first save on ([d8505c53](https://github.com/Slatebox/slatebox/commit/d8505c53d31d97bd2fbeaa5d9bc5278aadf7ad79))
- **slates:** a slate deleted for good stays deleted ([9206475e](https://github.com/Slatebox/slatebox/commit/9206475ebcc6b74c151c6a5585de8d99b1932628))
- **slates:** close the last ways a deleted slate's ids come back ([84cf3dbd](https://github.com/Slatebox/slatebox/commit/84cf3dbd7920d978b33df142e353e5306606aa85))

## [2.66.0] - 2026-12-20

### Highlights

- **Security fixes: update as soon as you can.**
- **Setting a new password keeps you signed in.** Now and then the page signed you out again the moment the new password
  was saved. Your other devices are still signed out.
- **If a reset cannot sign out your other devices, the page says so.** Your new password is saved, the devices may still
  be signed in, and a link asks for another reset to finish. It used to say "Internal server error".
- **An email that already has an account is said in plain words.** Saving your work before the form had checked the
  address could end in "Internal server error"; now it offers to sign in or reset the password.
- **The sign-in page, the sign-up page and boards open steadier.** The page no longer jumps as it loads, and a board
  opened by its shared link shows its name at once, on a slow phone too.
- **A slate's name shows only where the slate opens.** For some older unlisted slates with unusual link settings, the page
  could include the slate's name even though it did not open the slate. Its notes were not in the page. Slates set to
  Private were not affected, a team's included.
- **The team page keeps what you opened on it.** On a busy server it could be drawn twice, and a menu or the Remove
  dialog opened right away was lost.
- **Removing someone from a team always ends by saying what happened.** If the connection drops or the answer does not
  come, the dialog checks whether the person is still in the team and tells you. The page never sends
  the removal again by itself.
- **Saving your work as a guest goes straight on.** The sign-up form no longer flashes "Verify your email" over your slate
  or waits on a slow mail server.
- **Shapes with a shadow are whole in Firefox and Safari.** Firefox cut sticky notes and other shapes short, on the canvas
  and in exported pictures, and Safari cut off their shadows.
- **A whole class can open a shared link at once.** Guests who start from a link you shared are counted apart, so a school
  behind one network address gets in.
- **Limits counted per day no longer store a visitor's network address.** New daily counts and course reports keep a hash of it, made
  with the server's own key.
- **Self-hosting: maps of GitHub repositories are now off unless you turn them on.** In 2.65.0 they were on, at `/map`, for
  anyone who could open your server. After you move to this version `/map` says they are turned off and nothing is read
  from GitHub. To keep them, set `SLATEBOX_REPO_MAP=on` (or `repoMap.on: true` in the settings) and restart. Slates people
  copied from a map stay as they are; the link back to the map in them, and any badge or embedded map elsewhere, works
  again only while maps are on.
- **Self-hosting: old network addresses are cleared.** The address kept with a course report goes after 28 days, unless
  you set `metering.deleteExpiredAddresses` to `false`.

### Fixed

- **sign-in:** a password reset waits until the old sessions have ended ([93eb6d54](https://github.com/Slatebox/slatebox/commit/93eb6d54765f247aee05c649e963a6e9e0dcb4f6))
- **maps:** maps of GitHub repositories are off until turned on, on every server ([effc5bc8](https://github.com/Slatebox/slatebox/commit/effc5bc85e1cab50c527f9a3c801a8d88edba4d7))
- **team:** the Remove dialog always ends by saying what happened ([411e9c01](https://github.com/Slatebox/slatebox/commit/411e9c0172e5a6149cad8fae49b4a63e497f11f5))
- **canvas:** Firefox's zoom handle fits its pill; Safari's "Browse" stays off the pictures ([05179a9a](https://github.com/Slatebox/slatebox/commit/05179a9ae0e5c90a5d2a1a59cffe24dbf0524d46))
- **signup:** saving your work never flashes "Verify your email" over the slate ([1a8a8dbd](https://github.com/Slatebox/slatebox/commit/1a8a8dbdbed639bd2025c6863a54513c90aef54c))
- **signup:** a saved guest never waits on the email, or on a lost answer ([462ceca1](https://github.com/Slatebox/slatebox/commit/462ceca183f8895b4ed1cdc2710c8aaef06da217))
- **limits:** network addresses are kept as keyed hashes, and a class behind one address gets in ([901934ce](https://github.com/Slatebox/slatebox/commit/901934ce8e976de21316e7d7a3fdf72782a014a1))
- **draw:** a diagram link's shadows are the size the canvas draws them ([34553cee](https://github.com/Slatebox/slatebox/commit/34553cee698f041d58551415dbe1cd357cdc54a4))
- **team:** the Remove dialog says what to do when a removal never reached the server ([f90f80fc](https://github.com/Slatebox/slatebox/commit/f90f80fc570debf79bc37ffb8df382aaf863a884))
- steadier sign-in, shared boards and team page; plain words for a taken email and an unfinished reset ([5b91ad06](https://github.com/Slatebox/slatebox/commit/5b91ad0685d14427772c156cee16edaa007cf1b8))
- a page names a slate only where the canvas opens it; /signup keeps its side menu's room ([a80c5672](https://github.com/Slatebox/slatebox/commit/a80c56725d44fe1444c574743accf4bbf7eb2389))
- the presence pill waits for Undo and Redo on a phone too; sign-up buttons as wide as the fields ([087e9614](https://github.com/Slatebox/slatebox/commit/087e9614ee379f5bdb3bc61de7ae69876d4c180c))
- a phone's zoom control shows once Ask Slatebox's bar has its place ([39ab3f7e](https://github.com/Slatebox/slatebox/commit/39ab3f7eec1cf1976b4a524174fccbfaadc719df))
- **canvas:** a board on a computer opens without moving its dock or its message box ([575abc90](https://github.com/Slatebox/slatebox/commit/575abc90f1b2259b6c31d38680ede729cde16ca4))
- dialogs show names as plain text ([2f4a5a99](https://github.com/Slatebox/slatebox/commit/2f4a5a99d6d7c8b8b83ec1135a9250919a4f0975))

## [2.65.0] - 2026-12-19

### Highlights

- **A diagram link opens at once, on a phone too.** The page shows its words first and draws the diagram in a moment,
  before the rest of Slatebox loads. The drawing looks the same as it does on the canvas.
- **Edit and Share on a diagram link no longer wait without end.** If the answer goes missing while your diagram is
  saved, the page connects again by itself, and if that does not help it says so and you can press again. You get one
  slate, not two.
- **A diagram link shows whole shapes in Firefox.** Some shapes were cut off at their edges.
- **One busy visitor no longer uses up the limits for everyone.** Sign-in, class codes, room codes and the public API count
  each visitor by their own network, so a school or an office behind one address has room, and others are not held back.

### Changed

- **draw:** a diagram link paints its words from the HTML and its diagram before the app ([23efed77](https://github.com/Slatebox/slatebox/commit/23efed77f2824c8bc2c9abb571073fc13a8f187e))

### Fixed

- **limits:** every per-address limit counts the visitor, through one reader of addresses ([d45862ac](https://github.com/Slatebox/slatebox/commit/d45862acfe3536c909b9f3414a7b2967a650c50c))
- **limits:** self-hosted servers keep their visitors apart; limits hold back the busy, not everyone ([e8da6b35](https://github.com/Slatebox/slatebox/commit/e8da6b3598c3d93f5437c30dca250373a0b68937))

## [2.64.0] - 2026-12-18

### Highlights

- **Open a diagram from a link, with no account.** A diagram your agent draws can arrive as a link that opens on a
  Slatebox canvas, on a phone too. Nothing is saved until you press Edit or Share; then it is a slate you can change and
  share. The diagram itself is in the link, and opening it sends none of it to Slatebox.
- **A new slate no longer waits forever on a lost connection.** If an answer goes missing while your first slate opens,
  the page connects again by itself, and if that does not help it says so and offers Try again.
- **Removing someone from a team says what goes with them.** Before you press Remove, the dialog says how many of their
  slates in the team are deleted and whether their account is kept or deleted. If more would go by the time you press it,
  nothing is removed and it asks you again.

### Fixed

- **slatebox:** install the signed 2.63.1 image ([7a6840d6](https://github.com/Slatebox/slatebox/commit/7a6840d6c3b05435168e8094a0564787b7357193))
- **team:** the Remove dialog says whether the person's account is kept or deleted ([fd327fa1](https://github.com/Slatebox/slatebox/commit/fd327fa1b87ad5225eeb27cc8f858ec96d4452ae))
- **team:** removing a member is refused, with nothing deleted, when more would go than the dialog said ([de4c23e9](https://github.com/Slatebox/slatebox/commit/de4c23e9ec7a46c47f169dc8bbf223fe7176668a))
- **start:** a new guest's start never waits forever ([052fe1ae](https://github.com/Slatebox/slatebox/commit/052fe1ae3faf4c997ccf68cc1148d5abc355abde))
- **start:** connect afresh only when nothing unsafe is asked twice; limits on the start page's own create calls; a refused slate says why ([b7d922d1](https://github.com/Slatebox/slatebox/commit/b7d922d1bfdcb3ea5af05d95f77359fe62220368))
- **start:** a page's code has 90 s before Try again: 39 s of it is a slow 3G download that works ([fb6988d5](https://github.com/Slatebox/slatebox/commit/fb6988d5763875e37a2bf7a247364b2a4df7c359))

## [2.63.1] - 2026-12-18

### Highlights

- **Lines look the same at every zoom.** A right-angled line takes one route on the canvas, in Present and in an
  export, so it no longer shifts to another path as you zoom.
- **Send feedback works before you sign in.** On a shared slate the feedback button now opens the form for a visitor,
  on a phone too.
- **The "Make this slate your own" card goes away when you close it.** Its X works, and a second copy no longer stacks
  on top.
- **Making your first team no longer reloads the page.** What you were doing stays open while the team is set up.

### Fixed

- **slatebox:** install the signed 2.63.0 image ([7097ae75](https://github.com/Slatebox/slatebox/commit/7097ae75258fa6bacb36102258556b129d5a92e6))
- **teams:** the page reads its team only while users.me is ready, so a first team never reloads it ([ff64734b](https://github.com/Slatebox/slatebox/commit/ff64734b90e00f08062c0bb794214c3be8dba8e6))
- **specs:** connect-signin's owner's case waits for signed out in whichever page is there ([52b7be9e](https://github.com/Slatebox/slatebox/commit/52b7be9ee402a2761513bc5ecfee8b56f5045376))
- **teams:** a team that changes before users.me is ready still reloads the page ([effa121b](https://github.com/Slatebox/slatebox/commit/effa121b95787682f90c5e8779a995360f29f1a6))

## [2.63.0] - 2026-12-18

### Highlights

- **Course answers are kept through a reload.** A card you drop on a course stop, even while you are offline, is still
  there after a reload, and an answer you change later is never put back to an earlier one.
- **Undo takes a line's label size and position back off.** When an agent gives a label size or position to a line that
  had none, undo now takes it off again, so the label goes back to where and how it was.
- **The bar on a shared architecture slate stays one tidy row.** On a tablet it no longer wraps onto two lines, and
  "Request to join" a team with a long name ends in "…" with the full name on hover.
- **Pages start lighter.** The single sign-on form, the Connect your agent sheet and a few account screens now load
  when you first open them, so every page downloads about 24 KB less before it starts.

### Changed

- **bundle:** Admin › Messages' audience and sent-list helpers live in their own module, off the eager bundle ([cfc326ff](https://github.com/Slatebox/slatebox/commit/cfc326ffe56a75a085fdc0d3cd87568796179ac2))
- **client:** make eager-bundle headroom by loading the SSO form, account parts, agent sheet and helper rules on use ([bb920bd2](https://github.com/Slatebox/slatebox/commit/bb920bd27d274752d93f580fb7ab9958b3351d1d))

### Fixed

- **slatebox:** install the signed 2.62.0 image ([19583c5e](https://github.com/Slatebox/slatebox/commit/19583c5ec6ad66869116db6b6b3ede7ed8f8f261))
- **learn:** a course drop made while disconnected survives a reload ([513fd203](https://github.com/Slatebox/slatebox/commit/513fd2033e1dccf3861fbd36d1bb4b5f205c7c1f))
- **learn:** a saved course answer is drawn after a reload, every time ([0f16d25e](https://github.com/Slatebox/slatebox/commit/0f16d25e059722a868265cd906d42999feaaa845))
- **learn:** a kept course move is never settled over the learner's later answer ([f839cc17](https://github.com/Slatebox/slatebox/commit/f839cc1743f25d1d1c917d0e5983908df14beb6a))
- **specs:** a disposable account counts as deleted only when it is gone ([5ffcdd85](https://github.com/Slatebox/slatebox/commit/5ffcdd851e3fdf3986f178fce20f304df9c68316))
- **specs:** comment-drawer deletes its owner after a passing run only, so a failure keeps its evidence ([51b8f152](https://github.com/Slatebox/slatebox/commit/51b8f1529dfa6d2a26283602e1ff161e786b8b14))
- **arch-bar:** one balanced row on a tablet (768 px wrapped onto two lines) ([49f31010](https://github.com/Slatebox/slatebox/commit/49f31010f3abe821bf27ab6a9cb50a1a8f0697b9))
- **undo:** undo_my_edit takes a label size or position off a line that had none ([e18ae04b](https://github.com/Slatebox/slatebox/commit/e18ae04b09ea9821927f2cf1eda8e4e99c21a787))
- **arch-bar:** Request to join a long-named team keeps the bar one balanced row ([f1f83e90](https://github.com/Slatebox/slatebox/commit/f1f83e9001f8e6b95cf9d3ec6dad87f3e06ed82b))

## [2.62.0] - 2026-12-18

### Highlights

- **Connecting Slatebox to Claude works for someone new.** When you add Slatebox from Claude's connector directory
  and you are not signed in, the page now says you are connecting Slatebox to Claude and offers Google and GitHub right
  there. If you make an account on the way, you come back to finish connecting, even when the confirmation email could
  not be sent.
- **The phone save card stays out of your way.** It steps aside only when the note you are working on is near it, and
  a swipe that puts it away no longer presses the button under your finger.
- **Admins can send an important message.** Admin › Messages sends a short message to everyone, one team or one
  person. You see a preview and who gets it before it goes, it opens once for each person, and the sent list counts who
  has read it.
- **Mentions in comments work again.** Typing "@" in a comment offers your teammates' names again, and the people you
  name are told about the comment.
- **Line labels have a size.** Agents and the API can give a line's label its own size, from 8 to 72 px, and the
  canvas, exports, Present and the slate view in your agent all draw it at that size. Architecture diagrams label their
  lines a little larger, so they are easier to read.

### Added

- **admin:** Admin › Messages, send a priority message from the admin area ([eb74f35b](https://github.com/Slatebox/slatebox/commit/eb74f35b665890b39fa452813acacad5232f50cf))
- **lines:** every painter draws a line's label at its size; architecture views label at 15 px ([90c1c732](https://github.com/Slatebox/slatebox/commit/90c1c732b8e0903d2744a9656504ae9e3a94f0be))

### Fixed

- **oauth:** the sign-in step of an agent's connection says what is connected and offers Google / GitHub there ([0827eb60](https://github.com/Slatebox/slatebox/commit/0827eb60c52964c3e803df18503585d01d3d3530))
- **signup:** an account saved without its confirmation email goes on as saved, back to the agent's consent ([fe44719a](https://github.com/Slatebox/slatebox/commit/fe44719a5c519ea744a75663735c49f918ee402b))
- **signup:** a passkey save without its confirmation email also goes on as saved; a member's failed send says delivery failed ([212d3a70](https://github.com/Slatebox/slatebox/commit/212d3a707fb00feb5d4e154759d0b7d037764679))
- **growth:** the phone save card steps aside only for a note near it; spec walked locally ([4ebebacc](https://github.com/Slatebox/slatebox/commit/4ebebaccaf5d6290db2dd2518abfc6f1dd0acfce))
- **growth:** a touch's late click after a swipe on the phone save card is still the swipe's ([516c130a](https://github.com/Slatebox/slatebox/commit/516c130a8151a76bd949e400be12adb9fdfc47c8))
- **admin-messages:** a send that stops partway is still audited; paging tested past one page ([d04a08cb](https://github.com/Slatebox/slatebox/commit/d04a08cbe460b9eadf8c17e33e0c5a60e762451b))
- **comments:** the drawer's "@" offers names again, mentions reach people, no tracker returns a promise ([450e5d37](https://github.com/Slatebox/slatebox/commit/450e5d37bab7d2a4899b010bf6f9b6bcc382b05d))
- **architecture:** resize only recipe lines that name no label size ([2fff4263](https://github.com/Slatebox/slatebox/commit/2fff4263b38ef8cadf21052ad85ef97a804a8bcd))

## [2.61.0] - 2026-12-17

### Highlights

- **The first note lands after Join to edit.** When you join a shared slate to edit it, the + button now appears where
  it stays, with Ask Slatebox already beside the slate, so it no longer slides out from under your pointer and the first
  note you add lands.
- **One card at a time at the foot of a shared slate.** The cookie notice comes first, then at most one card or bar.
  On phones the bar is one short line and the save card is one line with Google, More ways and a close button. Words
  about joining a team show only after you ask to join, and the Slatebox Pro note shows only right after you leave a
  checkout. Cards share one size scale, and every dialog puts its main button last.
- **Self-hosted installs say why they stopped.** When an install or an update stops, the `slatebox` installer says what
  to do next and links the matching help entry. The anonymous failure count it sends now names the reason from a fixed
  list, and the Installs admin page counts failures by reason.

### Fixed

- **slatebox:** install the signed 2.60.0 image ([b4ed521e](https://github.com/Slatebox/slatebox/commit/b4ed521e0e693ff6cd21de11ad6617724a8fcc99))
- **join:** the + dock shows where it stays after Join to edit, so the first note always lands ([58a465ee](https://github.com/Slatebox/slatebox/commit/58a465ee6932eb9b8b32ddaceead387ac2952e4a))
- **slatebox:** say why an install stopped, what to do next, and retry a dropped image download ([9aacf5a9](https://github.com/Slatebox/slatebox/commit/9aacf5a940fee08ba9c28daee1933c3e7f11b1a6))
- **growth:** GuestSaveNudge's card imports sat inside the guest-save import list (a syntax error the node suites never parsed) ([0c883635](https://github.com/Slatebox/slatebox/commit/0c88363508f7daec7325e2df2eccebc6d960580d))
- **growth:** a compact save card on phones (one line, Google, More ways, X) ([16d9073a](https://github.com/Slatebox/slatebox/commit/16d9073adfd3dcd406d0b44ebf76051e27309e7c))
- **cards:** the phone save card, dialogs, library, start and connect cards on the shared card scale ([3b64697c](https://github.com/Slatebox/slatebox/commit/3b64697cddf3db77433eff7c04d229fa25f586ab))
- **public-slate:** the bar clears the corner row at every width; the cookie notice takes its turn at the foot ([b314a999](https://github.com/Slatebox/slatebox/commit/b314a999601a9617db73db4a9f20cfc50d43215a))
- **public-slate:** the cookie notice goes first, a compact bar on phones, every dialog's main action last ([d2fb7fe8](https://github.com/Slatebox/slatebox/commit/d2fb7fe8546728e32002d582f972e9ed2da5a5ee))

## [2.60.0] - 2026-12-17

### Highlights

- **A slate answers sooner once it is drawn.** The bars and buttons around a slate now render in small pieces after the
  slate draws, instead of in one long step, and the loading mark goes as soon as the slate is drawn. The canvas page's
  blocking-time budget is lowered from 600 to 450 ms.
- **Important messages open once.** A message Slatebox marks important, such as "Email verified", now opens in a dialog
  the first time you see it and counts as read when you close it, so it does not come back after a reload. Older
  messages (a week or more) and alerts stay in the notifications menu. Before this, the dialog never opened.

### Changed

- **canvas:** the slate's chrome renders in slices after it draws; canvas boot TBT ceiling 600 -> 450 ms ([2c283f68](https://github.com/Slatebox/slatebox/commit/2c283f68ca0b0128c94b733f9c4b3985c970cc88))

### Fixed

- **canvas:** the loading mark goes once the slate is drawn, not after its deferred chrome ([cf612b93](https://github.com/Slatebox/slatebox/commit/cf612b930bc9e6c63853fc257dcd513407353e2c))
- **messages:** a priority message opens its dialog once, read when closed ([782e956a](https://github.com/Slatebox/slatebox/commit/782e956a9c0fa59b870b891355ae82cdb2eda348))

## [2.59.3] - 2026-12-17

### Changed

- **licenses:** remember the signer's public half between gate checks ([725d6707](https://github.com/Slatebox/slatebox/commit/725d6707f04e607ba052eb5ba03b788ae7f54e53))

### Fixed

- **licenses:** TEST Cloud signs with its own key; installs trust production keys only ([1463bffc](https://github.com/Slatebox/slatebox/commit/1463bffc4e7f468993a315d1b57ca0d6c5781c5a))

## [2.59.2] - 2026-12-17

### Fixed

- **selfhost:** a dropped sign-in poll no longer fails the move to Cloud ([baaa2d44](https://github.com/Slatebox/slatebox/commit/baaa2d4422e84bbea295ec06d58caf6cf48fc873))

## [2.59.1] - 2026-12-17

### Fixed

- **slatebox:** install the signed 2.59.0 image ([5ea24ff8](https://github.com/Slatebox/slatebox/commit/5ea24ff8f17d66819b4ee7c56a842337d07fcb5f))
- **connect-hub:** make each hub collection once, so Cloud boots with Connect on ([c6ded66c](https://github.com/Slatebox/slatebox/commit/c6ded66cc6e0101e1c2d3ae638aac901907b7e58))

## [2.59.0] - 2026-12-17

### Highlights

- **The first page loads less code.** About 22 KB (compressed) moved out of the code every page loads first: the LMS
  pages, the confirm dialog, the video guides and the start page's first-slate code now load when they are needed.
- **Cloud can tell which links bring people, and nothing more.** For a new guest or account, Cloud notes the page
  they landed on (IDs hidden), the referring site's name, the ref and utm labels, whether a Google search click ID was
  there (yes or no), the device type and the kind of the first thing they made, never its content. A guest's details
  carry over when they sign up. Do Not Track and Global Privacy Control stop all of it, and deleting an account removes
  it, with the guest rows that became that account.

### Added

- **growth:** first-touch attribution on guests and sign-ups, first thing made, funnel joins at hand-over ([885513ab](https://github.com/Slatebox/slatebox/commit/885513abbedb7012bdeac28aba97909e1db6705e))

### Changed

- **first-load:** 21.8 KB brotli of eager headroom; bundle gate lowered to the new size ([5bf6630f](https://github.com/Slatebox/slatebox/commit/5bf6630f63af9be8c0563ebbda5e1d8f011c1d1f))

### Fixed

- **slatebox:** install the signed 2.58.1 image ([5adf8c0c](https://github.com/Slatebox/slatebox/commit/5adf8c0caec69166756d3786ed4fbb20a4e4e565))
- **growth:** forget also removes the guest funnel rows handed over to the account ([e0620d5f](https://github.com/Slatebox/slatebox/commit/e0620d5f5c73e1906e6d91ba739bae403c2042d9))

## [2.58.1] - 2026-12-17

### Fixed

- **r33:** CI reds on v2.58.0: the Highlights copy rules and the self-host test's express import ([738a071e](https://github.com/Slatebox/slatebox/commit/738a071e140f88110ea1096f63f3150f37b82f04))
- **oauth:** removing a registered agent app is audited with a reason instead of failing after the removal ([bf8e5aaa](https://github.com/Slatebox/slatebox/commit/bf8e5aaaf6fd3791ab1b33b8d6c3290bb321cdca))

## [2.58.0] - 2026-12-17

### Highlights

- **A change is kept when the page goes away.** A reload, a link, a closed tab or a phone putting the browser in the
  background no longer loses the last edit: an edit or a course answer the server has not answered yet is sent once
  more as the page goes away. There is still no unload handler, so the back and forward buttons stay instant.
- **A self-hosted server can add Slatebox Cloud's extras in one step.** The self-hosted Do more sheet now makes one
  offer, paid in the sheet through Slatebox Cloud for the people on the server, at Business prices. Cloud then issues
  a signed on-prem license with a shared agent allowance and Slatebox's registered one-click apps. Live, recipes, SSO
  and the activity log stay free on a self-hosted server. Move your team takes the payment for Business seats first,
  then moves. It opens once Slatebox Cloud switches its side on.
- **Registered agent apps are cleaned up.** An agent app that registered itself over OAuth and is not used for 30 days
  is removed on its own. In Admin, Registered agent apps lists them and removes one that is not in use. An
  app can remove its own registration (RFC 7592).

### Added

- **agent-reach:** count the sign-in challenge on /mcp and /mcp/apps ([fc41d575](https://github.com/Slatebox/slatebox/commit/fc41d575c26f7a00c09f66a55abfd263729c89f8))
- **oauth:** unused registered agent apps expire; Admin lists and removes them; a client removes its own ([38692ef8](https://github.com/Slatebox/slatebox/commit/38692ef8e807e3d97af515cc3c931b59eca559b0))
- **selfhost:** one-click upgrade and a paid-first move, paid inline through Slatebox Cloud ([c2758eae](https://github.com/Slatebox/slatebox/commit/c2758eae081f83f15cad7a4f5b5a110c5bd18cfe))

### Fixed

- **slatebox:** install the signed 2.57.0 image ([da861c4f](https://github.com/Slatebox/slatebox/commit/da861c4f2e8ae338287c1ac4f8bc14dade33ea99))
- **growth:** count how each way to save from the guest save card ended ([a986bac9](https://github.com/Slatebox/slatebox/commit/a986bac9f26966399b0c3d8109f3ccab7f0f1cee))
- **social-signin:** a blocked sign-in popup ends like any other failure ([c6c865c4](https://github.com/Slatebox/slatebox/commit/c6c865c4b7d60832b0fcd15b9bf5fecb4d733a87))
- **agent-reach:** a lapsed token is no sign-in challenge ([55ad32b0](https://github.com/Slatebox/slatebox/commit/55ad32b0d62697809785ea6dd07ff76d9478c4a5))
- **save:** a change is never lost when the page goes away (reload, link, closed tab, phone backgrounded) ([372ce85f](https://github.com/Slatebox/slatebox/commit/372ce85f06a3ecad76ed98d993c08c11c1973912))
- **save:** the leave door does not run a course answer twice ([ab645021](https://github.com/Slatebox/slatebox/commit/ab64502131d678065b0d409115c24dfd541541d0))
- **oauth:** the unused-client sweep walks every client by id instead of re-reading the same first batch ([34ea0def](https://github.com/Slatebox/slatebox/commit/34ea0defcce10ac288b1fbe69189822f605d2072))
- **train r33:** union-suite fixes for the oauth clean-up and the self-host upgrade ([3e27a775](https://github.com/Slatebox/slatebox/commit/3e27a7754f768d98da5831e1f718f9b835f7df5d))

## [2.57.0] - 2026-12-16

### Highlights

- **Scale markers are a rounded card with a small caret.** Every axis or scale marker, your marker and the team's
  placed ones, on team slates, courses, phones, exports and Present, is now a rounded card with the value inside it and
  a small caret at the bottom. The caret points exactly where the old triangle's tip did, so placed values read the same.
- **Slatebox is in Claude's connector directory.** On Slatebox Cloud, the Connect your agent sheet, Profile ›
  Developer access, the /mcp and /mcp/apps pages and /llms.txt link
  [Claude's connector directory](https://claude.ai/directory?q=slatebox) first. Adding the address as a custom
  connector is still there for every tool. A self-hosted Slatebox keeps its own custom connector steps.

### Added

- **connect:** Claude steps lead with Claude's connector directory ([bf7aa62f](https://github.com/Slatebox/slatebox/commit/bf7aa62f890b48caabf7c9e3522c840f876bba64))

### Fixed

- **slatebox:** install the signed 2.56.0 image ([910d2caf](https://github.com/Slatebox/slatebox/commit/910d2cafef30a5df9e4c15fc6ec1fdf361f322bc))
- **mcp:** a self-hosted /mcp/apps page no longer says it is behind Claude's directory listing ([5312cafc](https://github.com/Slatebox/slatebox/commit/5312cafc5ef513246e23c56851fb880f4ebbc50b))

## [2.56.0] - 2026-12-16

### Highlights

- **Agents' canvas edits take the shapes agents write.** `edit_slate` (`slates.applyOperations`) now reads `ids` beside
  an update, `color`, `background`, `fill` and `stroke`, hex colors without `#`, a `nodes` list, and `ops` for
  `operations`. A plan it still cannot read, including an unknown kind, is refused with one line that names the fix and
  gives an example plan that works.
- **Edits from an older revision land on top of newer ones.** When an agent edits from a revision that has since
  changed, its edit is applied on top when it touches other notes or other properties, and the reply says so. Adding
  notes never conflicts. A real clash on the same property is refused with 409, naming the note and asking the agent to
  read the slate again. A person's newer edit is never overwritten.
- **A connection without sharing can be fixed in one step.** When a connected app lacks the `slates:share` permission
  (or deleting), the refusal tells the agent to have the person reconnect, with a link to Profile › Developer. There,
  Update access asks the person to allow just the new permission.
- **Infographics draw explanatory diagrams and connected steps** across all 16 native infographics and the generator,
  and an admin can choose a scoped Astra preset for infographics where each agent feature's model is picked.
- **The style bar reads "Arial"** for notes an agent or the API made in the engine's default font, not "Other: Arial".
- **Open source, in the Help menu.** Its last row is "Open source · Star on GitHub", a link to the repository; the
  self-host Admin page has the same link.
- **Ready for ChatGPT's app review.** On the directory connector (`/mcp/apps`), a plan refusal no longer shows a price
  or a checkout link and points to slatebox.com/plans/ instead, and the slate and course views name their app domain.

### Added

- **agents:** a canvas edit grammar agents can guess, and refusals that teach ([8f074f85](https://github.com/Slatebox/slatebox/commit/8f074f85a68c8bb4d08ada20310f90d93de4f443))
- **agent-reach:** count the directory door (/mcp/apps) apart from /mcp ([7d979a90](https://github.com/Slatebox/slatebox/commit/7d979a90ef0d40f95e9440e6663f6123cdf39454))

### Fixed

- **slatebox:** install the signed 2.55.0 image ([1c4a2254](https://github.com/Slatebox/slatebox/commit/1c4a22545a3ac1b66ca630f61701b0c0418b312e))
- **edit-grammar:** teach unknown kinds and non-list plans; quote the note's real text ([7311814c](https://github.com/Slatebox/slatebox/commit/7311814cb3dc699d098f88ade64820b001cb41af))
- **agents:** agent edits on an older revision rebase onto newer changes; real conflicts name the notes ([1f5d785a](https://github.com/Slatebox/slatebox/commit/1f5d785a9fe62b64fc40074cb99c9a9edcb71ad4))
- **oauth:** connections missing sharing or deleting get a link to update access, with the person's consent ([2ce3dfca](https://github.com/Slatebox/slatebox/commit/2ce3dfca5de6109bc510843e7f2ef9bb84e9fde3))
- **oauth:** update-access link survives a signed-out browser; true refusal copy ([b6ca056c](https://github.com/Slatebox/slatebox/commit/b6ca056cc750e9a27653a305bfc619e7d6dadc99))
- **mcp-apps:** OpenAI app-review fit on the shared directory surface ([794a67da](https://github.com/Slatebox/slatebox/commit/794a67dae7e785f5b749b842c8b5bbd4bd4b8d05))
- **mcp-apps:** plans link is /plans/ (not the /pricing/ 301); test the thrown-refusal path ([740734a5](https://github.com/Slatebox/slatebox/commit/740734a555f37e382456a145af994518845c9e83))
- **style-bar:** a note in the engine default font reads "Arial", not "Other: Arial" ([019e024f](https://github.com/Slatebox/slatebox/commit/019e024f5c0974638de77393f3c9626acaace2e3))

## [2.55.0] - 2026-12-16

### Highlights

- **An agent's link opens for its person, signed in or not.** Opened in a browser that is not signed in to Slatebox
  (a phone, another browser), a private slate now says to sign in if it is yours or shared with you, and signing in
  goes straight to the slate instead of home. A teammate is still told to ask for an invite link.
- **Agents say who can open the slate.** After an agent makes a slate it is handed one plain sentence to pass on:
  the link and "It is private for now", with the offer to bring the team in.
- **Mermaid "Add to this slate" works on slates agents make.** A note made through the API or an agent carries the
  engine's default font stack (Arial, sans-serif), and adding a Mermaid diagram beside it was refused with "fontFamily
  must be one of". New notes now take the offered font that stack names, and reading a slate reports it the same way.
- **A guest who comes back is asked to save.** A guest who returns on a later visit to a slate they made in this browser
  now sees the save card once that day ("Welcome back. This slate still lives in this browser only."). A reload in the
  same visit does not count as coming back.
- **/llms.txt names the eleven core agent tools** instead of "about ten ... and others".

### Added

- **agent-slates:** say who can open an agent's slate, and bring a signed-out person back to it ([6c3b7a04](https://github.com/Slatebox/slatebox/commit/6c3b7a04dadc92d9993917fc377d932ca36911b0))

### Fixed

- **slatebox:** install the signed 2.54.0 image ([e40b6089](https://github.com/Slatebox/slatebox/commit/e40b60892534958ab9d6c403f9194c2f63c03b25))
- **mermaid:** Add to this slate takes after a note made without a font ([b606e93e](https://github.com/Slatebox/slatebox/commit/b606e93e4b4a97ab0cdafa03a0dae5923a16925c))
- **growth:** ask a guest to save when they come back to their slate ([81e46b0d](https://github.com/Slatebox/slatebox/commit/81e46b0da0b247eea9c991cebc12402f933392b8))
- **growth:** "Welcome back" only to a guest who left, not after a reload ([e723246c](https://github.com/Slatebox/slatebox/commit/e723246c3854eb8ab86df3cff8e23e3cf8a26f62))
- **agent-slates:** say a new agent slate is private, not that only the person can open it ([a31d30fe](https://github.com/Slatebox/slatebox/commit/a31d30fe598adb47235c2a964d1c85b0d950a940))
- **agent-discovery:** /llms.txt names the eleven core typed tools, not "about ten ... and others" ([a9251c87](https://github.com/Slatebox/slatebox/commit/a9251c873f90dd1e5b0d4941a4773d27fd5126ab))

## [2.54.0] - 2026-12-16

### Highlights

The script every page runs before it can draw is about 59 KB smaller (brotli; 471 KB to 412 KB on a
production build, 13% less). Meteor wrote a fingerprint for each of the app's 2,332 load-later modules
(the canvas, Ask Slatebox, the course player and the rest) into that first script. The app now carries its
own copy of Meteor's dynamic-import package, which asks the server for that list as the page starts. The
list still downloads, beside the page instead of in front of it, once per release (the browser keeps it),
and no module waits on it for more than 1.5 seconds. The size gate for the first script now sits 2 KB
above the new size instead of 12 bytes above the old one.

On the canvas, the engine's main script is about 4.6 KB (gzip) smaller. The live-collaboration room is now
its own chunk, fetched when the slate joins its room or once the page is idle, and the coordinate readout
loads only when it is turned on.

### Changed

- **first-load:** dynamic module versions arrive with the first import, not in the eager bundle (eager -59,542 B brotli) ([d5b5d6f3](https://github.com/Slatebox/slatebox/commit/d5b5d6f3a25fcf48a0cc4c25fb04c9e083f3103b))

### Fixed

- **slatebox:** install the signed 2.53.1 image ([f8ed7f9e](https://github.com/Slatebox/slatebox/commit/f8ed7f9e95774a1142c11de8e4f549ca46d87fe9))
- **first-load:** ask for the dynamic module versions as the page starts, and never let them hold an import ([8b979557](https://github.com/Slatebox/slatebox/commit/8b9795574ff90164d2dbabb53f37f151cfbe267a))

## [2.53.1] - 2026-12-16

### Highlights

A new note now lands in the same free spot for every collaborator. In 2.53.0 the note went beside the others
only on the screen where Add was pressed; everyone else got it on top of the last note, so their drag picked up
the new note and the one underneath looked stuck. On TEST that happened in 10 of 10 two-screen runs.

### Changed

- **start:** the start page's welcome words live in its own chunk, not in every page's first download ([7cf7c67f](https://github.com/Slatebox/slatebox/commit/7cf7c67fd750b4dcd35eb67b3f3fbfafc5d09ef2))

### Fixed

- **add-note:** a new note copies the last note's look, never its place, so collaborators get the free spot too ([b10c92a2](https://github.com/Slatebox/slatebox/commit/b10c92a27c76af70ce646eb7724c1f9ac4cc3a38))

## [2.53.0] - 2026-12-16

### Highlights

Add note now puts each new note in a free spot: the middle of the view when it is clear, otherwise the
nearest clear place beside it. In this version that held only on the screen of the person who pressed Add;
collaborators still saw the new note on top of the last one (fixed in 2.53.1, which is the version that
reached app.slatebox.com).

Opening a shared slate on a slow phone no longer jumps when the live canvas takes over from the server's
first picture. The architecture viewer bar waits for its font, the header shows the slate's name and
visibility from the start, and the first picture leaves the same room for the cookie notice as the live
canvas. In 15 slow-phone runs before the fix, 14 shifted by more than 0.005 (up to 0.031); after it, 30
of 30 stayed at 0.0006 or less.

Visitors from Show HN and Product Hunt are now asked what they want to make first, greeted by name, instead
of being handed a ready-built example slate. The example is still one click away. The loading line now
reads "Opening Slatebox, no sign-up…" for them.

The count of people opening someone else's shared slate now leaves out crawlers, headless browsers and our
own page checks. Most of last week's count came from our own speed checks of one public slate.

### Changed

- **canvas:** read the shell's header words in the toolbar's own chunk, not in every page's first download ([2e0d7ec1](https://github.com/Slatebox/slatebox/commit/2e0d7ec12246978b9a31ea0bc065cd9a17aa094d))

### Fixed

- **slatebox:** install the signed 2.52.0 image ([43bfbf13](https://github.com/Slatebox/slatebox/commit/43bfbf13a912e0da7ab0e471a229496af11e014d))
- **add-note:** a new note goes beside one already in the middle, never over it ([32227f01](https://github.com/Slatebox/slatebox/commit/32227f01cab3d8eb431e39a06f63a9fa91ea0f24))
- **canvas:** the hand-off from a slate's server picture moves nothing (CLS 0.029 on a slow phone) ([b57c9767](https://github.com/Slatebox/slatebox/commit/b57c9767a1ec9363e945952b0bf8c5d3d96aafbf))
- **canvas:** the server's picture is framed in the live canvas's box while the cookie notice is unanswered ([3902e5b8](https://github.com/Slatebox/slatebox/commit/3902e5b8faff09381f55c270252da1412b0546ca))
- **growth:** opens of others' slates leave out crawlers, headless browsers and our probes ([6ee359ed](https://github.com/Slatebox/slatebox/commit/6ee359ed67c2196d12e3cb633910dba32d8230ab))
- **start:** a Show HN or Product Hunt arrival is asked first; Where Slatebox fits is one click away ([cc93dbc9](https://github.com/Slatebox/slatebox/commit/cc93dbc925d5ba5166673f336b6e270caf54952e))
- **start:** a Show HN or Product Hunt arrival sees the question at first paint, greeted by name ([2c43ad0c](https://github.com/Slatebox/slatebox/commit/2c43ad0cccd621be28ff2b261d831a71caaa58cb))

## [2.52.0] - 2026-12-16

### Highlights

The app's first download is about 40 KB smaller (compressed, about 8% of what a browser fetches before the
first page). The browser now takes only the ten parts of React Router the app uses instead of the whole
library. Links, Back and Forward, redirects, deep links and the sign-in redirect work as before, and the
size check that guards the first download is now tighter, so it cannot quietly grow back.

Lines between notes whose shape was saved by an older version of Slatebox now end in the same place in
every picture of a slate: the server's first paint, exports and Present match the canvas, where they
used to stop at the note's box instead of its outline.

The first drag on a just-selected note's resize or rotate handle always resizes or turns it. On a busy
page that first drag could do nothing.

### Changed

- **first-load:** the browser takes only the React Router it uses (eager 511,406 -> 470,741 B brotli) ([68d453a1](https://github.com/Slatebox/slatebox/commit/68d453a165230ae4c47409a82594c797665bd916))

### Fixed

- **router-vendor:** --write gives the same copy when web/app/node_modules is a link ([bdb553f6](https://github.com/Slatebox/slatebox/commit/bdb553f665606ef1c1bdb7fc01225c84aefd659d))

## [2.51.1] - 2026-12-16

### Fixed

- **slatebox:** install the signed 2.51.0 image ([5d42bf8e](https://github.com/Slatebox/slatebox/commit/5d42bf8e5f16acdf5e846faa6cb41f802ef9da68))
- **architecture:** the router copy is the engine's leaner router again ([323e39fa](https://github.com/Slatebox/slatebox/commit/323e39fabe548a191826eae1101c8a6181e7fb89))

## [2.51.0] - 2026-12-15

### Highlights

When the canvas grows a note to fit its words as a slate opens, an editor's canvas now saves that size once,
with no undo step and nothing sent to anyone else, so the server's picture of the slate, exports and Present
draw that note at the size the canvas shows. A viewer or a signed-out visitor opening the slate never writes
anything. Words drawn before their web font arrived are fitted again once it has. One case is still open: a
line between two notes that overlap can end a few pixels apart on the canvas and in the server's picture.

The comment badge on a commented note was not showing on the canvas. It shows now.

The comments drawer and the corner that shows who's here now load after the canvas is drawn, so they no
longer hold up a slate's first paint. A link to a comment (`?note=`) opens its thread on a computer too, not
only on a phone. A signed-in member opening a slate in a wide window no longer sees the page jump as the
canvas arrives. Ask Slatebox now tells an editor in a phone's view mode to tap Edit instead of asking the
slate's owner, and says so only where Edit is there to tap.

The slateboxjs engine's size checks pass again and are now a blocking step in its CI, with no limit raised.
Most of that came from the engine's built files no longer carrying indentation; the code the app actually
ships after minifying is about the same size as before, so this release does not make the app smaller.

### Changed

- **canvas:** comments drawer and presence corner load after the canvas ([b8066415](https://github.com/Slatebox/slatebox/commit/b806641536bcb2148dce139c397efc755c1a440c))
- **canvas:** one render at the hand-off, and no page shift at mount ([d686cb4d](https://github.com/Slatebox/slatebox/commit/d686cb4df1aac2b940c5b101aeac58fa5bd289c0))
- **canvas:** the frame follows the address, the toolbar still waits for the page ([d5258710](https://github.com/Slatebox/slatebox/commit/d525871021a129e02757bf5ec4dfef6639443695))

### Fixed

- **slatebox:** install the signed 2.50.0 image ([91ae009d](https://github.com/Slatebox/slatebox/commit/91ae009dde4d0bbe88507cf18cf3b91c97656862))
- **canvas:** comment badges show on commented notes again ([ce0158f4](https://github.com/Slatebox/slatebox/commit/ce0158f487a329edaa480152de0bde93a48f9b20))
- **canvas:** a signed-in slate opens in the canvas's frame from the first paint ([98f3aded](https://github.com/Slatebox/slatebox/commit/98f3adede60e85db58ea13ffa8868f4497e43185))
- **canvas:** the corner pill and the + dial no longer shift as later parts arrive ([70da458a](https://github.com/Slatebox/slatebox/commit/70da458aee783eb64564099a0c1b97195e3c3f09))
- **canvas:** a later part that failed to load asks again while on the page ([3ab36919](https://github.com/Slatebox/slatebox/commit/3ab369196293913ae81ed39389cb66eea8260fdb))
- **ask:** an editor on a phone in view mode is told to tap Edit, not to ask the slate's owner ([02d946b8](https://github.com/Slatebox/slatebox/commit/02d946b8d422403360fc77e5231530335cdb3fe0))
- **ask:** "tap Edit" only where the phone offers Edit ([2d1b3b16](https://github.com/Slatebox/slatebox/commit/2d1b3b16e6f8d4ad9e3ae267cf04963f90d26155))
- **canvas:** notes the canvas grows to fit their words are stored at that size ([b2113122](https://github.com/Slatebox/slatebox/commit/b2113122cd2655fbe4763eb47bc2b335e8d1f104))
- **canvas:** the settled note sizes wait for the page's fonts, so a load saves once ([84525d5f](https://github.com/Slatebox/slatebox/commit/84525d5fb522bf9d0b034fc0d369ead6dce737ad))
- **canvas:** the settled sizes are saved once the canvas has settled its fonts ([f4facbc7](https://github.com/Slatebox/slatebox/commit/f4facbc7bfc2b21291584f8f572c7033b2fe3c8e))

## [2.50.0] - 2026-12-15

### Highlights

Lines now meet notes at the same place on the canvas, in Present and in the server's picture of a slate. A
note whose words ran a fraction past its edge used to send the canvas's line around to the note's top while
every other picture brought it in from the side; the canvas now routes off the note's own box. One case is
still open: when the canvas grows a note to fit its words on load, the server's picture still draws that
note's lines from its stored size.

Lines that route around many notes now work out their path several times faster, with the same routes as
before, so a slate's page is busy for less time while it opens. For sites that embed the slateboxjs canvas, a
selected note's resize and rotate handles and the part of live collaboration that joins a room now load when
they are first needed, so that canvas's first load is about 9 KB smaller.

### Changed

- **architecture:** the router copy takes the engine's bounded search ([567c2ac3](https://github.com/Slatebox/slatebox/commit/567c2ac337608ef1e23bf13e972c9930e03447a9))

### Fixed

- **slatebox:** install the signed 2.49.0 image ([d68f172c](https://github.com/Slatebox/slatebox/commit/d68f172cf6e8567742881c139a9015a8711ed003))
- **self-host:** compose.yaml no longer calls 1024 open files Docker's default ([89de1c28](https://github.com/Slatebox/slatebox/commit/89de1c28f0fd425d5e4f7824241d7e8bdf3952d4))

## [2.49.0] - 2026-12-15

### Highlights

The library page shows its opening line as soon as it arrives, so on a phone it paints in about a second
instead of five. Lines in a slate's SVG export, the presenter and published presentations meet each note at
the same points the canvas draws, because both now work out a note's edge from one shared set of points.

For self-hosters on the Compose kit: MongoDB now starts with 64,000 open files and processes. Many Docker
hosts start a container with 1,024 open files, which a Slatebox database outgrows within a minute, so mongod
kept restarting. Run `./run up -d` to pick up the new limits. Your data is kept.

### Changed

- **library:** the server's /library page leads with the app's own line, so it stays the largest paint ([8209d7ba](https://github.com/Slatebox/slatebox/commit/8209d7bafb0dc88609c3727c667c2959b8d2c0d8))

### Fixed

- **self-host:** the Compose kit's mongod gets 64000 open files, so it stops crash-looping ([c9b08cbc](https://github.com/Slatebox/slatebox/commit/c9b08cbcf9e65da886a9ff94d0f2f0d7ca04ce90))

## [2.48.0] - 2026-12-15

### Highlights

Slates with shaped notes and artwork answer sooner after they open. Lines now find a note's edge from
points worked out once, not by measuring the shape again for every note, so the first seconds on a phone are
less busy. On a phone, the bar on a shared architecture slate now sits above the "Made with Slatebox" chip
instead of covering it. Course pages, the search on /courses, the library tabs and the reorg sandbox on a
desktop hold still while they load. A library card you open from inside the app shows its page straight away.

For self-hosters: the app's database user now has the one extra permission that live updates ask for, so the
"not authorized ... getDefaultRWConcern" lines stop. The fix applies on your next start, and your data is kept.
If you use your own MongoDB through `MONGO_URL`, the self-host README says which permission to add.

### Fixed

- **slatebox:** install the signed 2.47.1 image ([c5ca8c54](https://github.com/Slatebox/slatebox/commit/c5ca8c5479a2552e578680009f414cd8d2d1ebea))
- **architecture:** the viewer bar sits above the canvas's corner row, so it never covers Made with Slatebox ([6a700c53](https://github.com/Slatebox/slatebox/commit/6a700c535874081aeb9ba01aeae5ab8007d368cc))
- **library:** course, /courses, /library and item pages hold still once drawn ([8f26df0d](https://github.com/Slatebox/slatebox/commit/8f26df0d79de874158957c66859b56c5e19e8373))
- **library:** hold an item page hidden only under the server's page ([d9226f79](https://github.com/Slatebox/slatebox/commit/d9226f790a48536711ab2689f35a4637dd1143c5))
- **self-host:** grant the app's Mongo user getDefaultRWConcern for change streams ([e0559f02](https://github.com/Slatebox/slatebox/commit/e0559f0291e9e253e808ca78f0b058b407d3dac8))

## [2.47.1] - 2026-12-15

### Highlights

Library pages hold still while they load on a phone. The words that arrive with the page are drawn once and stay
put: they no longer jump when the typeface arrives. On an item page, the picture keeps its size once
it is drawn, and long example phrases wrap inside the page instead of pushing it wider.

### Fixed

- **library:** the server's page paints once in its own face, and an item page keeps its boxes once drawn ([576e2ab0](https://github.com/Slatebox/slatebox/commit/576e2ab0a325a3b5dde81f71c6214c276e662abb))

## [2.47.0] - 2026-12-15

### Highlights

Shared Living architecture slates and more library items show their words on a phone right away. When you open an
architecture slate by its link and are not signed in, the bar with the slate's name and links now arrives with the page
itself, and the app takes it over without drawing it twice. A library item's opening summary is set a little larger, so
it stays the first thing you read while the rest of the page loads. Pictures inside notes no longer hold up that first
paint either.

### Changed

- **canvas:** a Living architecture slate's viewer bar paints from the HTML, so it is never a late LCP ([07065255](https://github.com/Slatebox/slatebox/commit/07065255bd5dcb182f9b48269cfbfc4a6fa07ecd))
- **library:** an item page's lead is set a fifth larger than the app's line of it ([8e894b74](https://github.com/Slatebox/slatebox/commit/8e894b74db74d204b73f3d2fbb8d7c054f3295cd))

### Fixed

- **slatebox:** install the signed 2.46.0 image ([d5b831d3](https://github.com/Slatebox/slatebox/commit/d5b831d3965c86ea1f300ba7a575e5252d8eac66))

## [2.46.0] - 2026-12-15

### Highlights

Library items and shared slates are ready to use sooner on a phone. A library item's live slate now draws in short
slices, stays hidden until it is framed, and stops loading the moment you close it. A shared slate opening cold draws in
smaller pieces, and lines that wait for their end handles redraw a few at a time, each once, instead of all at once.

The version line on a library item ("published 23 Nov 2026") no longer sets up the browser's date formatting, which was
most of that page's first render on a phone.

### Changed

- **library:** an item's live slate draws in slices, hidden until it is framed ([91ecbcdc](https://github.com/Slatebox/slatebox/commit/91ecbcdc2737e66a9e08dc1d00e006165f0f915b))
- **library:** the version line writes its date without Intl ([2540784b](https://github.com/Slatebox/slatebox/commit/2540784bf1e6f9019569a33559a78a1fb0f874d0))
- **canvas:** a load piece draws one line, and a slice runs 15 ms ([529db108](https://github.com/Slatebox/slatebox/commit/529db10865f11b0da20e2f44d34320b6d488dec0))

### Fixed

- **slatebox:** install the signed 2.45.0 image ([06bc589d](https://github.com/Slatebox/slatebox/commit/06bc589ddbe845912822d410d27ca2eb9bde2557))
- **library:** a live slate closed while it draws in slices loads no more pieces ([77614772](https://github.com/Slatebox/slatebox/commit/776147729b27a8205f3a2e8696232c9648ff1d81))
- **canvas:** the cold-load fit reads a note's place with notePos (test:projects red since af932d2fc) ([bf40e8ab](https://github.com/Slatebox/slatebox/commit/bf40e8ab948c99aab22420ef1d3098d2f6905bb7))

## [2.45.0] - 2026-12-14

### Highlights

Library pages paint their words sooner. The server's text for a library item, the library list and the courses page now
opens the page, so a phone shows it in the first frame instead of one frame after the loading line.

Pages no longer log "Permissions policy violation: unload" in Chrome. The real-time connection's library asked for an
unload listener, which Chrome refuses; the page now runs that cleanup on pagehide instead, so a page can still be kept in
the browser's back/forward cache.

### Changed

- **library:** the server's page opens the body, so its words are the first frame painted ([9f049d1c](https://github.com/Slatebox/slatebox/commit/9f049d1c7dd18e4fc67c2137a351b1735e390e7b))

### Fixed

- **first-load:** SockJS's unload listener becomes pagehide, so no page logs an unload violation ([57ce9a80](https://github.com/Slatebox/slatebox/commit/57ce9a80658a51abd9489c3cc93729e6e4600a51))

## [2.44.1] - 2026-12-14

### Fixed

- **slatebox:** install the signed 2.44.0 image ([240a5eae](https://github.com/Slatebox/slatebox/commit/240a5eaee224ee3df8af50e3fdb5d44bd6e31055))

## [2.44.0] - 2026-12-14

### Highlights

A shared slate opens faster on a phone. The server's own page now shows the "Slates open in view mode here." notice right
away, and an unlisted slate's page shows its name while the app loads (never its notes). The camera frames the slate
before it is drawn, and a library item's page replaces the server's page in place, so nothing jumps. A new database index
keeps the unlisted page's link check quick.

SVG exports and icon cleanup use a newer selector parser (css-what 8.1). The old one could be made to recurse until it
crashed on a deeply nested selector; the new one turns that input away. The n8n node gains a check that its built files
load with only n8n's own dependencies, and its README explains the security alerts that stay open until n8n updates the
versions it pins.

### Changed

- **indexes:** slateAccess { slateId } for the unlisted slate page's link lookup ([c31b1dad](https://github.com/Slatebox/slatebox/commit/c31b1dad922167e2307cfa76a8997f9118b06749))

### Fixed

- **deps:** css-what 8.1 in web/app (Dependabot #201-#203); n8n alerts documented ([e79a733a](https://github.com/Slatebox/slatebox/commit/e79a733a89ed344f33b7b22b14b4911f8ad82829))
- **canvas:** a slate's link on a phone keeps the server's paint as its LCP ([3179ff0e](https://github.com/Slatebox/slatebox/commit/3179ff0e90b42ff5e2d10221ec35d15e52e222e4))
- **library:** an item's page comes in place over the server's page (CLS 0.02 on a phone) ([8a1cf694](https://github.com/Slatebox/slatebox/commit/8a1cf6941f9c3fda02bec3d7d94d5c01e593c92e))
- **budget:** a slate's page is held to the canvas's own TBT budget (600 ms) ([34ecd9ff](https://github.com/Slatebox/slatebox/commit/34ecd9ff7069d429895dc5e17037f52dd0d3754c))
- **library:** a deck's or course's page sets the server page's title while it loads too ([6bcfbe29](https://github.com/Slatebox/slatebox/commit/6bcfbe29df5cb8a48fd10622af49edbce14f182b))

## [2.43.0] - 2026-12-14

### Highlights

The start page paints its question right away for visitors who arrive from an ad or a search result. Links tagged by
Google Ads or search (gad_source, gbraid, srsltid and the like) used to wait for the app before the question showed. A
new check keeps that first paint inside its time budget.

In Ask Slatebox, "remove Claude" now finds an agent listed as "<name>'s agent · Claude". Before, it had to be the full
name. Dependencies are up to date: opentype.js 2 for text and icon outlines, lru-cache 11, Playwright 1.66 and the
month's minor and patch updates.

### Fixed

- **slatebox:** install the signed 2.42.0 image ([37a318ef](https://github.com/Slatebox/slatebox/commit/37a318ef8b2822146150e41740de38fd8f94ee32))
- **new:** the start page's question shows for ?probe=1 and ad click ids, so it stays the LCP ([210bd683](https://github.com/Slatebox/slatebox/commit/210bd6831e0529057738c935a76896a5b664c54c))
- **server:** lru-cache 11 (Dependabot #111) takes the named LRUCache ([8178b334](https://github.com/Slatebox/slatebox/commit/8178b3344713c5e0e163ed9bc3e9c665d6434a24))
- **ask:** "remove Claude" names a roster agent "<name>'s agent · Claude" ([0780653d](https://github.com/Slatebox/slatebox/commit/0780653d00b4cbfb3a46d17da47e3669fdd755c2))

## [2.42.0] - 2026-12-14

### Highlights

Slates your agent made are easy to share. After an agent makes or changes a slate, it offers once to invite your team,
or points you to Share. On the slate, "Made by <agent> for you" stays until you share it or put it away, with a big Copy
edit link button and a small cheer when the link is copied. When someone joins, you see "<name> joined your slate" in
your notifications. New agent connections ask for "Invite people to slates I own" on the consent page. The box is
ticked and you can untick it, and each new invite link still waits for your yes.

When you open your own slate on a phone in view mode, Ask Slatebox no longer tells you to ask the slate's owner to pause
an agent. It tells you to tap Edit, then Pause all agents. Visits from crawlers no longer count as views of a Living
architecture slate.

### Added

- **agent-slates:** make sharing the next step after an agent makes a slate ([16afcc69](https://github.com/Slatebox/slatebox/commit/16afcc69eea91a76159b874d10deaaf17d45bd0f))

### Fixed

- **growth:** a crawler or headless browser on a Living architecture slate counts nothing ([b78479a5](https://github.com/Slatebox/slatebox/commit/b78479a5245bf536ce4adf1e850d978820c05885))
- **growth:** agent-slate-share-offered label says made or changed, and whose step it is ([9c356734](https://github.com/Slatebox/slatebox/commit/9c3567343b987ddf46e74be5caec7cfe2261dd8a))
- **ask:** never tell the slate's owner to ask the slate's owner ([16d14e00](https://github.com/Slatebox/slatebox/commit/16d14e00e78ba734d444a4ca4754a455a11f0b32))
- **agent-slates:** declare the share-offer and join-notice indexes, never createIndex at start ([491e9cce](https://github.com/Slatebox/slatebox/commit/491e9ccebecd36d14962d0ce2d0aee70ebf787ec))

## [2.41.1] - 2026-12-14

### Highlights

Selecting a card during a dot vote works again. In 2.41.0, on the test site only, it could blank the page while the
card's bar was being moved clear of the vote bar.

### Fixed

- **style-bar:** keep-clear placement copies the canvas rect's sides (a DOMRect spread lost them) ([e1dd426a](https://github.com/Slatebox/slatebox/commit/e1dd426acf74053e8f7677b5bc1ae8a386fe51c3))
- **learn:** the guest ask keeps the focused choice when it changes layout ([fd11d328](https://github.com/Slatebox/slatebox/commit/fd11d328d486d13a008824631b411f2e5b10601e))

## [2.41.0] - 2026-12-14

### Highlights

Shared slates give the owner more say. A new switch under Share, Anyone can make a copy, lets you turn copying off, and
then people who can only view your slate are no longer offered a copy. Visitors who can only view no longer see Huddle.
When a guest shares a slate, the people who open it now see the name the guest goes by. If someone who can only view
asks the agent to stop, it tells them to ask the slate's owner. A ready-made first slate that you have not touched now
offers Make your own slate after a while.

Courses fit wide, short screens better. On a laptop window under 860 pixels tall, the guest prompt is now one slim strip
with large buttons, so more of the board shows. You can swipe to the next or previous stop when a stop has no board, and
a swipe never skips a question. Keyboard focus stays put when the window crosses that height.

On the canvas, a right-click or a Control-click on a line now selects it and opens its settings. A slate you can only
read keeps the browser's own menu. During a dot vote, a selected card's bar no longer covers Reveal results.

### Added

- **courses:** swipe through course stops that have no board ([c7d06d76](https://github.com/Slatebox/slatebox/commit/c7d06d76cee8f8485c304c5b14ecc748cd566a80))

### Fixed

- **courses:** the quick-run gate counts the run as the player plays it ([d43f8a7c](https://github.com/Slatebox/slatebox/commit/d43f8a7ccce3a75f978774343189d387a1aaa4fa))
- **slates:** every reader takes a note's place through notePos (x first) ([2f147858](https://github.com/Slatebox/slatebox/commit/2f1478589dbb5ef4330c23b47b29484a34b29a4f))
- **courses:** on a short laptop screen the guest's ask is one slim strip ([f335eb7e](https://github.com/Slatebox/slatebox/commit/f335eb7efb1dd66ef6b5ba5b5f35b5b1440cc9ed))
- **courses:** focus follows when the guest's ask turns into the slim strip ([e29c9e41](https://github.com/Slatebox/slatebox/commit/e29c9e41611905f53b07b2ec5ee2856d4a995cbb))
- **shared-link:** leftovers E7/E8/E14 - Huddle for visitors, allowCopy, guest sharer name, dwell step, agent reply, own-slate step ([bcfb55d8](https://github.com/Slatebox/slatebox/commit/bcfb55d853289e1c8116ac3cfee60b5b26c8ab79))
- **own-slate:** a first-run board with a kept agent change is not untouched on a later visit ([352b4299](https://github.com/Slatebox/slatebox/commit/352b429942109f96a40feee8c774637b636398a2))
- **style-bar:** a selected card's bar keeps clear of the vote bar, so Reveal results takes the click ([fd2807e8](https://github.com/Slatebox/slatebox/commit/fd2807e8bf9ea7054cfbf1f8073f6f005b7768a1))

## [2.40.0] - 2026-12-14

### Highlights

Opening /canvas without a slate no longer shows a blank page. The server now sends you straight to the start page, and
any link details you came with are kept. A visit inside the app does the same.

Making new slates and saving pictures to the cloud is lighter on the database. The check that looks up a slate by its
own id now uses an index instead of reading every slate.

The course builder gives tidier advice. It no longer asks for a knowledge check on the course's opening, it names each
change only once, and each item in a build check names its screen in plain words.

### Fixed

- bare /canvas goes to /new (never blank), slates options.id index, builder nits ([b782669e](https://github.com/Slatebox/slatebox/commit/b782669ee4f91227fb2cbc21b97ce01298f95253))

## [2.39.0] - 2026-12-14

### Highlights

The start page is quicker to answer. Parts that only matter later, such as the feedback form, the agent pass-through
and the gallery copy helper, now load when they are needed, and the first piece of start-up work no longer holds up the
page script. In lab runs the time the page spends blocked on a phone dropped from about 270 ms to about 175 ms.

Courses read better on a phone. With the guest sign-up ask showing, "Your answer" and the count chips stay at 12 px or
larger, and the board above them stays readable.

The course builder gives clearer advice. When an Overview guess needs fixing, the fix is made on the Overview,
suggestions name sections by their titles instead of internal ids, and when the model provider fails, the message says
so in plain words.

Rollouts are lighter on the database again. The one-time upload-key check now skips two large collections that never
hold uploads, works in small paced batches and logs its progress. Looking up a slate by its address uses an index, and
servers no longer count a whole collection when they start.

### Changed

- **new:** /new TBT 269 -> 168 ms (start's first slice out of the bundle script's task; 23 KB br less eager) ([1edc1a03](https://github.com/Slatebox/slatebox/commit/1edc1a0349a8ee078edb7a2e3a7d1f538ad0888c))

### Fixed

- **uploads:** the file-keys backfill leaves collaboration and aiContent alone, and paces itself ([980b9a6b](https://github.com/Slatebox/slatebox/commit/980b9a6bb10e91f4842b668656abc72fe28ac5e0))
- **db:** index slates by url name, and no whole-collection counts at start ([c341dc88](https://github.com/Slatebox/slatebox/commit/c341dc88011d95490a3b935920c417d0f7778e8a))
- **course-builder:** Overview guesses fixed on the Overview, plain provider errors, section titles in suggestions ([3bc3ee90](https://github.com/Slatebox/slatebox/commit/3bc3ee90a57b6f389ad353929408e5abf556a293))
- **courses:** readable board under the guest's one-row ask at 390 (answer card and counters 12+ px) ([9124fb1d](https://github.com/Slatebox/slatebox/commit/9124fb1d7136988112adf63d6009535a12e65240))

## [2.38.0] - 2026-12-14

### Highlights

Starting is a conversation. A sentence typed on the start page, such as "Explain how k12.io works, read their site",
now opens Ask Slatebox with your words, while a plain list like "Design, Build, QA, Launch" still becomes a board at
once. On a phone, the start page puts the text field and the jobs first, so there is something to pick on the first
screen, and tapping a job before the page has finished loading builds it straight away.

Decks read well on a phone. A shared presentation opens framed on its title, each step fits the screen's width with
readable text, steps that would show the same view are skipped, and you can swipe between steps. Previous takes you
back to the cover, the buttons are larger, and one "Made with Slatebox" chip appears from the third step instead of
three asks. Links to a deck's play page now unfurl with the deck's own title and picture.

Courses on a phone ask less of the screen. The first screen of a full course shows the quick-run offer in its bar, so
nothing moves when the player takes over, and the guest sign-up ask is a single row with Sign in, Sign up and Continue
as guest.

Agents see the canvas first. The exec tool lists slates, shapes and presentations in full before anything else, and
names trash and exports, so connected agents find the drawing methods without a second lookup. The README's token
figure is now measured and held by a test. Private pages such as recipe installs, settings and sign-in steps tell
search engines not to index them, and an unknown address answers 404.

Rollouts are lighter on the database. Start-up clean-up jobs run once per release instead of on every server, and the
hourly check for unused uploads uses an index instead of reading every slate.

### Changed

- **indexes:** Learn's and the recipes' indexes are declared and made once per build, not by every server at every start ([1c35dd04](https://github.com/Slatebox/slatebox/commit/1c35dd0480020fb69df89bbda60e517824a07d96))
- **connectors:** the hourly credential sweep reads 500 credentials at a time, not the whole collection ([bfd5e3db](https://github.com/Slatebox/slatebox/commit/bfd5e3dbb2823d1ed6de7608df6254879cd58412))
- **startup:** the four start-up migrations run once per build on one server, and a finished one is never read again ([6d015e48](https://github.com/Slatebox/slatebox/commit/6d015e4813648eda0ac1e19c94b3a35bae547e0f))
- **upload-removal:** the reference check is one indexed query per collection, once per sweep, by fileKeys ([cc98e6c7](https://github.com/Slatebox/slatebox/commit/cc98e6c7a66ba858cf6038fa35dcbefa4ed37df6))

### Fixed

- **slatebox:** install the signed 2.37.0 image ([5324adee](https://github.com/Slatebox/slatebox/commit/5324adee2999055a99ef3011a5f6dae40531baaf))
- **indexes:** slateSnapshots' 3-day TTL and compound index are declared, so a database that held a snapshot still gets them ([c50c7808](https://github.com/Slatebox/slatebox/commit/c50c780809e10991264f613582fba6ebfb9aeb7a))
- **startup:** a failed start-up migration runs again at the next build, not on every server of the rollout ([324b9485](https://github.com/Slatebox/slatebox/commit/324b9485a14a639c0f62ee3d5ff5cf7f81e7e81a))
- **mcp:** the exec description keeps slates, shapes and presentations whole and names trash and exports ([f58389c5](https://github.com/Slatebox/slatebox/commit/f58389c59ddf9c7e9653681870c5edf253c35ffa))
- **seo:** noindex on app pages that are not content, 404 for addresses no route serves ([25e1c3cc](https://github.com/Slatebox/slatebox/commit/25e1c3cc0679ccef8fbf57e9cf341b6801b07119))
- **agents:** measured token figures, README counts from the manifest, installer version drift ([c84871f6](https://github.com/Slatebox/slatebox/commit/c84871f666ebc4ee9b2577e014c7992c6d32a7f1))
- **seo:** noindex the sign-in steps, invite and access-key links the route table left listed ([33d19e94](https://github.com/Slatebox/slatebox/commit/33d19e9405f1054be197541e63331699bb08f45c))
- **present:** a phone held upright reads every deck step; a cover lights its title group ([2e91daf1](https://github.com/Slatebox/slatebox/commit/2e91daf166aad9fe8bd8b9655195bb3d78ada9d0))
- **present:** deck controls and swipe on a phone; one growth chip from step 3 ([32418f49](https://github.com/Slatebox/slatebox/commit/32418f497bedb1e151de8c4f18d76af3e892b179))
- **library:** /library/<slug>/play names its item for a share preview ([c54f3c83](https://github.com/Slatebox/slatebox/commit/c54f3c830af055b167efcd12dc1ce7f709aed2bb))
- **present:** Next always reaches a deck's last step, even when the steps left repeat the one on screen ([c6d4e98d](https://github.com/Slatebox/slatebox/commit/c6d4e98dbfc40c57bf6b272802f859b9a9ba7f22))
- **start:** a sentence with commas is talked through; on a phone the jobs come right under their words ([0ad6dcc4](https://github.com/Slatebox/slatebox/commit/0ad6dcc4e6fa3f98f9dfcb7d2668285f1d89a383))
- **start:** column names and numerals still make a list ("To do, Doing, Done", "In review", "Phase I") ([c359d777](https://github.com/Slatebox/slatebox/commit/c359d777718e5441a1106af2c8577d1a60ec02bb))
- **courses:** a still hand-off on full courses, and a readable stop under the guest's ask on a phone ([25724af7](https://github.com/Slatebox/slatebox/commit/25724af721c763380f42a83b7adbc8e44887f143))
- **train:** the route table names /team/branding as the redirect it is; the Meteor stub exposes the driver Collection ([3591e9ff](https://github.com/Slatebox/slatebox/commit/3591e9ffe05295ed636b9210e6e21fd4c2027205))

## [2.37.0] - 2026-12-14

### Highlights

Courses respond sooner. The first stop is drawn before anything else, the boards behind it load in small pieces so
the page stays responsive while you read, and course pages skip tools a course never uses. Moving from the first
screen into the full player no longer shifts the words or the card, and the first screen has a Close button that
takes you back to the course page.

Badge checks are fair. Every question in a badge check waits for an answer before Next moves on, so a badge cannot be
earned with blanks, while opening and opinion screens still move on freely. The address keeps up with the stop you
are on, so a reload or a shared link lands in the same place. On a phone, the finish card holds the Made with Slatebox
link, and the guest sign-up ask sits in a band under the bar instead of over the board.

Building a course is clearer. The builder's advice always teaches before it asks, a refusal names the screen by its
title, the publish area shows why a course is waiting and what to do next, quotes end at whole words, and a
disclaimer is suggested only when the topic needs one. Signed-in members also find My slates in the account menu.

### Changed

- **course:** the course player's first stop in tasks of a few dozen ms; the course slate read ahead, in pieces ([0a2c1900](https://github.com/Slatebox/slatebox/commit/0a2c1900247f42b6a9a50163990b24397f83a333))

### Fixed

- **course:** a move whose boards are still drawing is the current one at once ([0f282a10](https://github.com/Slatebox/slatebox/commit/0f282a102cebffd9bc4f808f295782423e910437))
- **courses:** builder advice puts a guess right after its lesson, never before ([00832467](https://github.com/Slatebox/slatebox/commit/00832467a47cd0cbdc8840c73dfe685089c8e663))
- **courses:** the guest's ask and the quick-run finish line cover nothing ([17450f62](https://github.com/Slatebox/slatebox/commit/17450f62750a58bf37c0e55736bb266ed61ac44a))
- **courses:** the builder passes on a finding that reports a guess before its lesson ([62cf57cf](https://github.com/Slatebox/slatebox/commit/62cf57cf1d339a701cf1180561c903b2e806122d))
- **course-shell:** a still hand-off to the player, and the player's Close ([a640f671](https://github.com/Slatebox/slatebox/commit/a640f671c8ebc63dda96223a847fd4622a46f100))
- **course-player:** every badge check question holds Next until it is answered ([613ae959](https://github.com/Slatebox/slatebox/commit/613ae959ac18880cb7e038a7f648e065c919ac2b))
- **course-player:** the address names the stop as the move to it starts ([b0b3a6e8](https://github.com/Slatebox/slatebox/commit/b0b3a6e804e453cf9e0cf1fab5b4a3757582e886))
- **account-menu:** My slates for a member, wherever they land ([dddd0b31](https://github.com/Slatebox/slatebox/commit/dddd0b31af7d39ac181d7bfcb660da4dd2e7855c))
- **course-builder:** plain refusals, a reason where Publish would be, whole-word quotes, disclaimers only where the topic needs one ([36fc27b4](https://github.com/Slatebox/slatebox/commit/36fc27b4e1730c0bb4959c8f385a92c87c081f6a))
- **course-player:** name the stop as Next is pressed, before its boards are drawn ([967de1d4](https://github.com/Slatebox/slatebox/commit/967de1d47c774828bbc9dde835ef203bce48ae45))

## [2.36.0] - 2026-12-14

### Highlights

Courses open in under a second. The first stop of every library course and quick run is drawn on the server, so you
can start reading right away while the rest of the course loads behind it, and the boards you have not reached yet
load only when you get to them.

Building a course is stricter and kinder. A course whose question cannot be moved after the screen that teaches its
answer is not published, publicly or by link, and the builder says what to fix while your draft stays saved. Checking
a course you published before works again, and the check that a lesson really teaches an answer now reads spelled-out
numbers, fractions and units without mistaking part of a longer number for the answer.

Smaller fixes: signed-in members see their account menu on the start page, asking the agent to remove someone lists
visiting agents too, your own icon packs come first and new packs save, a sign-up from Try free on a shared slate is
credited to that slate, and the course progress bar reads only its stop count to screen readers. The changelog now has
Highlights for every earlier minor release.

### Added

- **start:** an account entry on /new for a signed-in member (My slates, Settings, Sign out) ([c0bffd5c](https://github.com/Slatebox/slatebox/commit/c0bffd5ced8bc784776b19a0d2a037088cf4f8ee))

### Changed

- **course:** a course's first stop comes in the HTML; the course loads in slices, boards on demand ([19acf04e](https://github.com/Slatebox/slatebox/commit/19acf04e1d373d2cfe4f64cbc4b39637ae0a253a))

### Fixed

- **course:** boards drawn on demand keep the keyboard row's tab order; the shell reads a namespaced session token ([be94f720](https://github.com/Slatebox/slatebox/commit/be94f720a36bfa3ca36b3fa9cc3aa24a00d91e19))
- **courses:** refuse publishing a course that asks before it teaches, check again after publish, read numbers as people write them ([026de7ac](https://github.com/Slatebox/slatebox/commit/026de7aca313cb3ae8963cdae78e47e1da95283f))
- **courses:** part of a longer number never teaches the shorter one; a capital letter after a number is a name ([8e52135f](https://github.com/Slatebox/slatebox/commit/8e52135f76e27dbd0be1cf745efdb36a5df9950d))
- **icon-packs:** a new pack (_id null) is made, not refused with 400 Match failed; own packs listed first ([60cb1640](https://github.com/Slatebox/slatebox/commit/60cb1640acb8131d90049573e5e49684affdfdc1))
- **chat:** "X isn't on this slate" lists every agent the corner shows, a visiting MCP agent too ([16c8ab03](https://github.com/Slatebox/slatebox/commit/16c8ab03d9442201f41bc7e799e93e77e0008856))
- **growth:** a sign-up after the shared slate header's Try free counts as joiner-signup header-start ([f5858e79](https://github.com/Slatebox/slatebox/commit/f5858e7939cc778a0c9a17dd23e7ec219dd1f483))
- **course-bar:** the track's aria label names the stop count only ([5717195d](https://github.com/Slatebox/slatebox/commit/5717195d1bc5b3c3327cdc92730da23392de6fb2))
- **chat:** the roster store has its own name (store() was already declared; the Meteor build refused it) ([f61707fb](https://github.com/Slatebox/slatebox/commit/f61707fbce78503050094560210d54928dbab69a))

## [2.35.0] - 2026-12-14

### Highlights

Courses never ask what they have not taught yet. Every guess, estimate, quiz and badge question now comes after the
screen that teaches its answer, in the full course and in the quick run. A permanent check keeps all 19 library courses
that way, and a course you build with the agent follows the same rule: a question placed before its lesson is moved
after it or flagged with a note that says why.

Every course and quick run opens on a screen you can pass, so Next is never locked on the first screen. Quick runs stay
at 15 screens or fewer. On a phone, the "Make your own" chip waits until the finale.

### Fixed

- **courses:** open every run with Next lit, hold the chip on phones, count stops reached before the funnel row ([c0cbc429](https://github.com/Slatebox/slatebox/commit/c0cbc429dc84e822bf88fb8c938e8a15f67be7f8))
- **growth:** course catch-up only for a people row made in the last hour ([76bbe7ea](https://github.com/Slatebox/slatebox/commit/76bbe7ea875ad67edab164c245fc52460d803fba))
- **courses:** never ask what was not covered, in the full course and the quick run ([e4b66883](https://github.com/Slatebox/slatebox/commit/e4b66883013215bc84d9eb71bbba01cb62c55eba))
- **courses:** give e before the badge check that works out a softmax share, and pin the unnamed teaching lines ([34fb708e](https://github.com/Slatebox/slatebox/commit/34fb708e90ac983ad0453eaf7fb828fb78146eec))

## [2.34.0] - 2026-12-13

### Highlights

Open a shared slate and you go straight to it: the "Welcome to Slatebox!" dialog is gone, and the viewer card never
sits under another dialog. Join a slate with an edit link or in a live session without an account, make a change, and
a small card offers to keep what you made. "Not now" means not again on that slate.

On a Mac, Control-click on a note opens the menu and no longer drags the note. The browser console stays quiet unless
you turn debugging on. Sign up and you land in the slate you made as a guest, or on the start page, never in an empty
list.

### Added

- **activation:** count activation honestly; new accounts land in a slate ([dd7e2178](https://github.com/Slatebox/slatebox/commit/dd7e21783260b6865876abcab9ab747e7238bfb3))

### Removed

- **shared-link:** drop the welcome dialog, keep card for joiners, Try free, funnel ([434cb16b](https://github.com/Slatebox/slatebox/commit/434cb16ba451bb88ecb422b289770f3d2e522e14))

### Fixed

- **joiner-keep:** keep the card up through the keep sign-in; watch dialogs only on a guest's slate ([e28bab84](https://github.com/Slatebox/slatebox/commit/e28bab84f7282d570e8dbc1b5eb68786a234c621))
- **activation:** the settling line says "Drawing the board…", true for viewers too ([86c16ed0](https://github.com/Slatebox/slatebox/commit/86c16ed0414389d05ce5fbf597f0f42f14929dc0))

## [2.33.0] - 2026-12-13

### Highlights

Moon Gallery, Listening Room, Focus Darkroom and Offline Handoff slates save again. Hanging a moon or moving a
panel used to stop with "This slate is unavailable"; now every change is kept, and a reload shows it.

In a course, the bar and the player's footer now give the same count, on the quick run and the full course alike.
On a phone, an infographic in the library lists its comparison tables under the picture, as rows you can read.

Ask Slatebox to remove an agent that isn't on the slate, and it says so in plain words and names the agents that
are. Give an agent a one-line topic for a presentation, and it plans the points first, then builds the slides.

When an outside agent makes a slate for you, the slate opens ready for you, with a small card that says which agent
made it and gives you its edit link. An agent that has your permission to share can invite people for you; one that
doesn't tells you to press Share. Opening a private slate now tells you to ask its owner for an invite link.

### Added

- **library:** an infographic's tables in words on a phone (A10) ([7f732a40](https://github.com/Slatebox/slatebox/commit/7f732a403ae1152e8fabf1cf1845c99bf50d80bb))
- **presentations:** a one-line topic has its points planned, not a 422 (A16b) ([bfc08609](https://github.com/Slatebox/slatebox/commit/bfc086092dcd9b392be0c8fd5cb285d5f6da5152))
- **agent-slates:** count the agent door, end the share dead end, land agent slates in front of the person ([14f408a7](https://github.com/Slatebox/slatebox/commit/14f408a7c7ad89c5e77e7004fb889c27049b0eaf))

### Fixed

- **creative:** every creative kind saves, not only workshop boards ([59d8c99c](https://github.com/Slatebox/slatebox/commit/59d8c99c03513ba6c160193adda7780b681259c8))
- **learn:** one place count on the course bar and the player counter ([bf930a88](https://github.com/Slatebox/slatebox/commit/bf930a888fac3cafa55712bb7c4d5cbe9f2f3bc2))
- **chat:** 'remove X' naming no agent here gets a plain reply, not a drawing ([9c459d7d](https://github.com/Slatebox/slatebox/commit/9c459d7d09c6fca8a291aa74fba7cad48d2719ad))
- **chat:** a diagram's own words stay the drawing's in the not-here reply ([1e043793](https://github.com/Slatebox/slatebox/commit/1e04379388c4ea66e74c88c46ce0d6a35f376298))
- **agent-slates:** a Do Not Track or GPC consent never makes a growth row; cover typed-tool outcomes ([85f93261](https://github.com/Slatebox/slatebox/commit/85f932616243769dd8d8d02f276c8bef3d1da98e))

## [2.32.0] - 2026-12-13

### Highlights

Make your own copy of a shared slate, and Slatebox now offers to save it to an account a few seconds later, so the
copy isn't lost when you close the browser. On a phone, the cards in the corner stay clear of the zoom buttons.

On a Mac, a right-click or a Control-click on a note no longer selects it. Pages load faster on a return visit,
because the fonts are now cached for a year. If you leave the Slatebox Pro sign-up to use email instead and then come
back, the sheet is still there with your plan. Course quick runs stay at 15 screens or fewer, color shades now end
on the opposite color instead of black, and your own icon packs always come first.

### Changed

- **confirm:** the Confirm dialog renders inside the app's Emotion cache (edges C9) ([1a9fad70](https://github.com/Slatebox/slatebox/commit/1a9fad708c5f81b31f5f98ba5c19eaa2916730b2))
- **uploads:** read removed slates without recentTouches/searchText, 50 at a time (speed P2-6) ([3db9438b](https://github.com/Slatebox/slatebox/commit/3db9438b8dd1248cb01e1d3bcd3d0851ce02331b))
- **server:** every server timer runs on one server or says why it is per server (speed P2-1) ([f1548d86](https://github.com/Slatebox/slatebox/commit/f1548d86e0156e79d203333dd52b00f0d55e0c5b))
- **first-paint:** the page links fonts.<hash>.css, kept a year, immutable (speed P2-5) ([15116a29](https://github.com/Slatebox/slatebox/commit/15116a29d614db0396a198f836f827cf3eb85cb7))

### Fixed

- **slatebox:** install the signed 2.31.0 image ([d07a8d37](https://github.com/Slatebox/slatebox/commit/d07a8d37c9c2205f080616f9f41012070b6776fb))
- **growth:** save card on a fresh viewer copy; dock clear of a phone's zoom column ([c3e35ed3](https://github.com/Slatebox/slatebox/commit/c3e35ed39bb7334bd6ee29ad4832601ec1ca5f51))
- **colors:** shades end on the base's opposite color, not black; drop the unused svg-text-to-path (edges C11) ([14ba8563](https://github.com/Slatebox/slatebox/commit/14ba85631a28a3826da835a073ccb683d68e3d05))
- **icon-packs:** a person's own packs come first and are never cut by the 500 limit (edges A16) ([ecd4a031](https://github.com/Slatebox/slatebox/commit/ecd4a031225c6f77bb4efd48d9ddff42ac427b82))
- **courses:** the quick run is held to 15 screens as played, each badge check question counted (edges A12) ([112461e7](https://github.com/Slatebox/slatebox/commit/112461e7ad671a43c7738bfcea0a6fea2ff7c9e5))
- **canvas:** on a phone the save card stops short of the zoom column (edges A13) ([a1741406](https://github.com/Slatebox/slatebox/commit/a1741406a1333a4ea6d6e5e5d64560a7a98a22ec))
- **icon-packs:** say why the publication's finds are bounded (publication-bounds) ([52b64b23](https://github.com/Slatebox/slatebox/commit/52b64b23be6d6ea13c79ce6760c372a646856e9d))
- **fonts:** self-host browser test and offline warm list follow the hashed fonts stylesheet ([e9186d85](https://github.com/Slatebox/slatebox/commit/e9186d85f11f5e18eab6e5c1c9a07d0393b69a7a))

## [2.31.0] - 2026-12-13

### Highlights

Someone who opens a slate you shared can make it their own: after a short look, a small card offers to copy it in one
click, or to start a slate of their own. It never shows to you, your team or anyone you invited to edit, and closing it
keeps it closed for that slate.

Every course now leads with its quick run, about 10 minutes on the course slate. Three quick runs sit at the top of the
library and under Learn something on the start page, and an agent that lists courses hands you the quick run first.
When an agent saves a slate for you, it puts the link in its reply and can draw the slate right in the conversation.
In Ask Slatebox, "take DeepWiki off this slate" removes that agent, and "add DeepWiki" invites it.

### Added

- **growth:** Make this slate your own for guests viewing someone else's slate ([c23eb4ff](https://github.com/Slatebox/slatebox/commit/c23eb4ff52bfc579ab7828c987979ba586e2c315))
- **courses:** the quick run leads everywhere a course is offered (MCP, library, start page) ([cab5eba4](https://github.com/Slatebox/slatebox/commit/cab5eba4a7c1db93edad8a91203252be4434be47))
- **mcp,chat:** hand the person the slate; chat removes any agent on the slate ([d388f7ea](https://github.com/Slatebox/slatebox/commit/d388f7eacd25df44386974128d8714e838be14be))

### Fixed

- **growth:** viewer card counts only real sign-ups and real impressions ([bb3de186](https://github.com/Slatebox/slatebox/commit/bb3de186920a6cd5de55bb3a09c8184255eb9bde))
- **courses:** badge checks wording everywhere; /new keeps the quick-run space when the catalog has none ([4817ab61](https://github.com/Slatebox/slatebox/commit/4817ab6101be284624cb516b5a00cda1ab963739))

## [2.30.0] - 2026-12-13

### Highlights

- Workshop boards are framed on the server the way a phone shows them, and a phone's view starts on the board before the slate loads.
- Removing an agent by chat hides its menus card too, even after a reload, just as Remove does.
- Focus goes back where it was when an agent's details close.

### Changed

- **canvas:** frame workshop boards in the server shell the way a phone shows them ([54625725](https://github.com/Slatebox/slatebox/commit/5462572557255048225c0d458ea5b1192216406f))
- **canvas:** put a phone's camera on the workshop board before the slate loads ([73f8164f](https://github.com/Slatebox/slatebox/commit/73f8164f99396025c21bac08d4305813ef2f0cc1))

### Fixed

- **zapier:** the lock records @yeoman/types, so npm ci passes on every Node (roscoe's post-ship suite: test:zapier red) ([1d35ac46](https://github.com/Slatebox/slatebox/commit/1d35ac4637821487c45115ab8f4eb4c38f197b20))
- **agents:** focus after the agent details close; removed agent's menus card stays gone ([bc4eb3ea](https://github.com/Slatebox/slatebox/commit/bc4eb3eab746128300ad2f5a32a64bb36d50544f))
- **agents:** removing an agent by chat hides its menus card too, after a reload, as Remove does ([c28119b8](https://github.com/Slatebox/slatebox/commit/c28119b8b93bada4cc3af0988459a46789ee6fda))

## [2.29.0] - 2026-12-13

### Highlights

- A public slate's first notes come in the page itself, workshop boards too, so a large note shows before the app loads.
- Present opens the latest deck.
- On a phone, the Connecting chip sits above the floating controls, with a Cancel button large enough to tap.
- An agent's Ask in chat keeps the chat box focused, and Escape on an agent's details gives focus back.

### Changed

- **canvas:** a public slate's first-view notes come in the served HTML, so a large note is the server's paint ([cc4fdff8](https://github.com/Slatebox/slatebox/commit/cc4fdff879a241ffe0b4f089a6168a0b5a6eee8e))
- **canvas:** the shell's first view draws a workshop slate's board notes too (slate-preview), as walk G's slate was one ([1fd28a93](https://github.com/Slatebox/slatebox/commit/1fd28a9300b976ca4c7815fd997550baa7feeb5b))

### Fixed

- **readme:** the Compare link names no vendor; Miro stays only in the opening (slatebox-mcp packaging test) ([88ba09d7](https://github.com/Slatebox/slatebox/commit/88ba09d7cca5a38604573a16a949787bc9abc60e))
- **first-load:** only a page load of / is redirected; a fetch of / keeps the page and sets no mark ([841710eb](https://github.com/Slatebox/slatebox/commit/841710eb7e097079769bc199ef9b0efd5a6cb115))
- **phone, agents:** the Connecting chip sits above the floating controls with a 44px Cancel; Ask in chat keeps the box focused ([b7ecf38c](https://github.com/Slatebox/slatebox/commit/b7ecf38c3eb35bc245786ae9de0dbac14726a990))
- **agents, specs:** Ask in chat's refocus is not cancelled by its own state change; phone-create spec brings the added note back on screen before Delete ([d3b555c8](https://github.com/Slatebox/slatebox/commit/d3b555c85ba80da905a4293f6dec743281f0f734))
- **canvas:** the shell's renderer loads the board rules itself and logs a first view that fails ([aa5acdec](https://github.com/Slatebox/slatebox/commit/aa5acdecb8000f2d0939171efa9c4af191051a22))
- **canvas:** the shell draws and frames a note stored without a size at the engine's default (100x60, not the view's 160x80) ([6f848ec6](https://github.com/Slatebox/slatebox/commit/6f848ec627d469aaf449b3d3d264a629dfe33b9e))
- **present, agents:** Present opens the latest deck; Ask in chat keeps focus; a removed agent's menus card goes; board agent turns are the agent's ([6f084203](https://github.com/Slatebox/slatebox/commit/6f0842031d4689f11f00382f3df8b377a3c41c35))
- **agents:** Escape on an agent's details gives focus back after the popover closes ([75d66aed](https://github.com/Slatebox/slatebox/commit/75d66aede70096d901a2793fcadc598af0e17221))
- **deps:** clear the glob and minimatch advisories Dependabot could not (its two failing security runs) ([99146057](https://github.com/Slatebox/slatebox/commit/99146057f72f89ef78e692e2b526807711d8848f))
- **train r2w3-1213:** the canvas shell reads only what it draws; the MCP view reads x before xPos; README compare link; suite lines ([6f27c549](https://github.com/Slatebox/slatebox/commit/6f27c549ce8709b6445c1c7612055147e226cfe2))

## [2.28.0] - 2026-12-12

### Highlights

Shared slates open fast: a public slate shows its name the moment the page arrives and draws its notes in small
pieces, so a cold open on a phone is ready much sooner. app.slatebox.com sends a first visit straight
to the start page, and the start page's question is in the page itself.

On a phone, Connect to… joins two notes with a line (tap one note, then the other, or Cancel). Guests can move their
own slates to the trash and bring them back. An agent's Ask in chat opens Ask Slatebox replying to that agent on every
kind of slate, and an agent you remove leaves at once. The course builder's preview answers its warm-up spectrum, a
course's last stop no longer offers to skip, and a presentation shows the Refine glow when its slate changed after it
was made.

### Added

- **first-load:** app.slatebox.com/ sends a browser with no session to /new on the server ([cac615a2](https://github.com/Slatebox/slatebox/commit/cac615a2279bb3a5cd702f2403d0c5c6eca3eeaa))

### Changed

- **home:** the app goes straight to /new from a mark, not a page-side replaceState; enterprise waits there too ([713aacd4](https://github.com/Slatebox/slatebox/commit/713aacd4f1b28f6ddc8e4356301a57b165c19603))
- **canvas:** cold /canvas paints the slate's name from the HTML; canvas chunk, engine load and live link run in slices ([9f82cb81](https://github.com/Slatebox/slatebox/commit/9f82cb81a0589d51d2c36412c131d252da0cfa57))

### Fixed

- **ci:** self-host job skips the JSX test it cannot install for; a throttled link is not a dead one ([bcaa1471](https://github.com/Slatebox/slatebox/commit/bcaa1471438c3cff615b0a48625c2efda18481cf))
- **zapier:** run its tests by glob (node --test test/*.test.js) ([fbc42e5c](https://github.com/Slatebox/slatebox/commit/fbc42e5ce8495dd194dcdbd1551cfcba395f0057))
- guest trash, phone Connect to…, course finale skip, Refine wand glow ([1517ba35](https://github.com/Slatebox/slatebox/commit/1517ba354ba0b76e06ce6f20b28ceabc144b085c))
- **slatebox:** install the signed 2.27.0 image ([7228930d](https://github.com/Slatebox/slatebox/commit/7228930d6ac6b25dd74aa02fdd3d2a07c318c668))
- **courses:** courses.build.try takes a spectrum's own tagged answer, so the builder preview can answer the warm-up spectrum ([5b782da9](https://github.com/Slatebox/slatebox/commit/5b782da97772abd1a09c804fa6aa5bf7882f6470))
- **agents:** Ask in chat works on board slates; a removed agent's chip goes at once, even during its greeting ([867c837c](https://github.com/Slatebox/slatebox/commit/867c837c1779ac9c6db63597d094183c05cbdeba))

## [2.27.0] - 2026-12-12

### Highlights

- Your first board cheers when it is ready, for its owner only; with reduced motion it glows instead.
- A Make a presentation link from slatebox.com opens Ask Slatebox on that question.
- Previews say what Keep will do ("Adds the column Blocked. Keep it?"), and Discard marks the turn as discarded.
- A quick run's finale names one badge percentage and the next stop.
- The course builder's warm-up names the course's topic.

### Added

- **first-run:** the first board cheers, arrivals land on their goal, course runs are measured ([07d59e9c](https://github.com/Slatebox/slatebox/commit/07d59e9c5ae47cb4ab6bd41ab8a8063fd9acc7c7))
- **agent-reach:** canonicals only to site pages that exist; crawler actions match the app; MCP version and CLI index ([4f68ed40](https://github.com/Slatebox/slatebox/commit/4f68ed407e1a8cbb16c8b246575e94ac1354da74))

### Fixed

- **slatebox:** install the signed 2.26.0 image ([ce266b84](https://github.com/Slatebox/slatebox/commit/ce266b84a55efb1348299633ed8501f969dc4b44))
- **ci:** green CI on Node 22.13 and honest Mac suites ([33a9e839](https://github.com/Slatebox/slatebox/commit/33a9e83990d4c22470130eb3eb4aeaef788f995d))
- the agent, the API and the figures say what is true ([5d8738d3](https://github.com/Slatebox/slatebox/commit/5d8738d3edd97bb749a0868a58c766b941adfca5))
- **preview-words:** never rewrite a quoted name; say -es verbs right ([b8010e52](https://github.com/Slatebox/slatebox/commit/b8010e521f7edbd8044d0a53bad06752e1b1d070))
- **first-run:** the first-board cheer plays only for the board's owner ([537aaf90](https://github.com/Slatebox/slatebox/commit/537aaf90b844229a7ba2b16f3e4017bdfa1584e3))
- **agent-reach:** a failed site manifest read never holds an item page; read it at startup ([f018fac1](https://github.com/Slatebox/slatebox/commit/f018fac1f08535c84178fd2a201cdc37ab93442d))
- **builder:** the overview's warm-up names the course topic ([d2e60840](https://github.com/Slatebox/slatebox/commit/d2e608402e3a9bebc3807b694eecbdb460a1dbac))
- **learn:** quick run finale says one badge %, names the next stop, moves the address ([ec0972e8](https://github.com/Slatebox/slatebox/commit/ec0972e80a18d31745cfd128d24835eef4703045))

## [2.26.1] - 2026-12-12

### Fixed

- **courses:** the quick finale is saved and celebrated when its finish line shows ([7b7a9875](https://github.com/Slatebox/slatebox/commit/7b7a9875debafb341e553aabc4c03aff44753599))

## [2.26.0] - 2026-12-12

### Highlights

Courses now have a clear finish line. The quick run ends on a "You finished" moment with confetti, a one-tap share
of your result, and a way into the full course. Guests can save their progress with an account and lose nothing.
Come back mid-way and the library and course page tell you how many stops are left to the finish. Once you finish the
quick run, Continue takes you straight into the full course at the first stop the badge still needs.

### Added

- **courses:** finish line round 3: a clear finish, a share, saving progress, and stops to the finish on return ([44d6e49d](https://github.com/Slatebox/slatebox/commit/44d6e49dae263590298b123ed04ec993cc046b20))

### Changed

- **courses:** the quick finish line is its own component (QuickFinish.jsx), rendered in tests ([feba52c9](https://github.com/Slatebox/slatebox/commit/feba52c92f603a5995afb0a982a1606f054b6d7e))

### Fixed

- **courses:** a finished quick run is the place; quick runs are 12 stops or fewer ([4627cdcd](https://github.com/Slatebox/slatebox/commit/4627cdcd975a90b06ae901dad90da86ede61c45f))

## [2.25.1] - 2026-12-12

### Fixed

- **new:** the question sits where the heading does on a phone with a finger (44 px tap row) ([3e30dc9d](https://github.com/Slatebox/slatebox/commit/3e30dc9d467cffa5c30a0ed08f50fde68df03cf0))

## [2.25.0] - 2026-12-12

### Highlights

- On a phone, the start page's question is the first and largest thing to show; it no longer waits for the app's heading.
- Courses, the library and course pages respond sooner on phones, with less styling work as they start.
- The self-host installer installs the signed 2.24.0 image.

### Changed

- **new:** /new's question stays the largest paint (Lighthouse mobile LCP 9.9 s -> 1.35 s) ([ceb679b6](https://github.com/Slatebox/slatebox/commit/ceb679b61c3e34566c76b8c9c518dbefe72910df))
- **public-pages:** Emotion's cache runs stylis without live-binding setters; presenter settle keeps a browser's frames (TBT 5) ([df610a1e](https://github.com/Slatebox/slatebox/commit/df610a1ed9e9fe7c27f34c11c4458e5145fa1b00))

### Fixed

- **slatebox:** install the signed 2.24.0 image ([a093340e](https://github.com/Slatebox/slatebox/commit/a093340e080c0db5816da813d5415a69686cc30f))

## [2.24.0] - 2026-12-12

### Highlights

- Every presentation step settles within 1.5 seconds, Back and the finale included.
- The Refine wand is round, like the other icons on the presenter bar.
- The library and the start page respond sooner: library pictures draw two notes at a time, and the start page loads less code.
- My library, the review queue and the publish dialog draw previews the way the gallery does.

### Added

- **courses:** quick run first on the course page, behind learn.quickFirst (off) ([31207c65](https://github.com/Slatebox/slatebox/commit/31207c65efc8ba346ce046664789fa3619322bb2))

### Changed

- **public-pages:** stills draw two notes a task, recipes check schedules without Intl, one phone-view read, no MUI barrel on /new (TBT 4) ([1ff9a620](https://github.com/Slatebox/slatebox/commit/1ff9a620debd48c2bd704ed3890eca926fb07c3e))

### Fixed

- **present:** every step settles within 1.5 s; the Refine wand is round ([bbd92dda](https://github.com/Slatebox/slatebox/commit/bbd92dda18f5e44a9e1a09aad6c61c34ae11a789))

## [2.23.0] - 2026-12-12

### Highlights

- Exports to Mermaid, draw.io and Excalidraw leave out legend cards and decoration, so you get only the diagram.
- A comparison cell that only repeats its row's or column's name shows a dash.
- Library pictures draw a little at a time, so the page stays responsive.
- A self-hosted server with a missing module stops at startup and names it.

### Added

- **export:** exports skip legend cards and style art; content nits B25/B26 ([1317a1ed](https://github.com/Slatebox/slatebox/commit/1317a1edc519747da497ef2d3e1db709596ee32d))

### Changed

- **library:** library pictures draw a slice of 24 notes at a time (engine renderStill slice) ([0bfd9965](https://github.com/Slatebox/slatebox/commit/0bfd99651600e6552819e113c90be4db77e1bcf5))

### Fixed

- **boot:** a module missing under the enterprise code stops the boot by name (the Rspack "Cannot access before initialization" at server/actions/index.mjs) ([b98cf1cc](https://github.com/Slatebox/slatebox/commit/b98cf1cc511996aa953ba8e46219feae3f556046))
- **boot:** the enterprise entry match no longer takes a package that only ends in enterprise/server ([77ee4bbe](https://github.com/Slatebox/slatebox/commit/77ee4bbe85b4c00e8b0c6bacb805ad499ebbceed))
- **slatebox:** install the signed 2.22.0 image ([7b465fdd](https://github.com/Slatebox/slatebox/commit/7b465fddc647fe18f2e977a951100eedb6841803))

## [2.22.0] - 2026-12-12

### Highlights

- Public pages show before the app loads and stay responsive while it does.
- In a presentation, photo notes draw at once, touch icons are round and captions stay clear of the logo.
- A nearby touch target no longer takes the tap meant for an icon you can see.

### Changed

- **public-pages:** chunks run in slices, the enterprise chunk sheds Node's crypto, the page paints before the app (TBT 0.5-1.1 s -> 0.31-0.35 s, LCP 1.35 s every run) ([e81b769f](https://github.com/Slatebox/slatebox/commit/e81b769fcd562855e052decd8aa7f90f23587d5a))

### Fixed

- **present:** kept photo notes draw at once; round touch icons; caption clear of logo; /courses title; SVG tool words ([2a58c287](https://github.com/Slatebox/slatebox/commit/2a58c2878785782a0506b72a0017d0631338b6b6))
- **present:** a neighbor's touch target no longer takes taps on a visible icon ([57934436](https://github.com/Slatebox/slatebox/commit/57934436964046f710c6a9f7988bb721419f2d77))
- **first-load:** the loader drops each inert bundle tag once its real script is in ([05b38acb](https://github.com/Slatebox/slatebox/commit/05b38acb192358dbea388334dac2808314eb5549))

## [2.21.0] - 2026-12-12

### Highlights

- The app starts in smaller pieces, so public pages respond sooner, and the library no longer jumps as it loads.
- On a phone, the presenter bar fits every common screen width, and notes cut off at the edge are dimmed.
- Published board decks keep the presenter's style.
- Review tools names an integration's new tools instead of saying "Nothing changed".
- A guest's question beside a course never covers Next.

### Changed

- **public-pages:** the app starts in slices and the library draws once (TBT 0.79-0.84 s -> 0.43-0.53 s, /library CLS 0.11 -> 0.003) ([bfce446d](https://github.com/Slatebox/slatebox/commit/bfce446d11652581bd2cbfdef07a7adeff1e5cca))

### Fixed

- **present:** on a phone a cut label is not lit with its row (zero-trust 390 walk) ([0113268a](https://github.com/Slatebox/slatebox/commit/0113268ae35e5593a717c9812d406807b24ba08c))
- **copy, courses:** agent words in token permissions; one pinned MCP sentence; guest ask beside the course, never over Next ([fc0b0e53](https://github.com/Slatebox/slatebox/commit/fc0b0e536df44de29743ef963e0dd88e7ff607ee))
- **present:** phone presenter bar fits 360-414; SVG player dims cut notes on a phone; published board decks keep the presenter's style ([cda96905](https://github.com/Slatebox/slatebox/commit/cda96905bbfff7247146a0cee08f320968f9c61e))
- **integrations:** Review tools names new tools instead of 'Nothing changed' ([9be6b1bd](https://github.com/Slatebox/slatebox/commit/9be6b1bddffb9dc39231d5032eb8d345e69f1f62))
- **library:** hold /library still after the hand-off (CLS 0.103) ([6af8288f](https://github.com/Slatebox/slatebox/commit/6af8288fce1e61803ad30bd7368478ba68f32e53))
- **slatebox:** install the signed 2.20.0 image ([963ae993](https://github.com/Slatebox/slatebox/commit/963ae9939bb905420b1dc1cc041b0bd5c24d24d8))

## [2.20.0] - 2026-12-11

### Highlights

- Pictures in an outside agent's answer land on the slate as photo notes, cleaned like phone photos.
- Places a custom MCP agent suggests show on a card for you to keep or skip.
- The library, its item pages and the courses page show their words straight from the page, much sooner than before.
- On a phone, a deck keeps its phone framing and never cuts a note.
- On a phone, a double tap to create opens the canvas, not the welcome card.

### Added

- **agents:** pictures from outside agents land as photo notes ([4624c37d](https://github.com/Slatebox/slatebox/commit/4624c37d9808d886092b1cf2ac08960384079ad8))
- **places:** person-confirm card for a custom MCP agent's suggested places ([674625a6](https://github.com/Slatebox/slatebox/commit/674625a60536130095f919483e5681728fee047b))

### Changed

- **public-pages:** the library, an item page and /courses paint their words from the HTML (LCP 8.7 s -> 1.4 s) ([6c4fe9b3](https://github.com/Slatebox/slatebox/commit/6c4fe9b33d2160bcd0893c41005a2a5fac3636a1))
- **stylebar:** load the color picker on open, not with the app ([aae976ce](https://github.com/Slatebox/slatebox/commit/aae976ceaa86ddb9852b0bdc29f7d5737dc14f4b))

### Fixed

- **slatebox:** install the signed 2.19.0 image; phone-create double-clicks open canvas, not the welcome card ([fd38453e](https://github.com/Slatebox/slatebox/commit/fd38453e0dc7d016ec51188671b8f620488b0066))
- **present:** deck polish from the v2.18.1 walks (styled boards, no repeated steps, phones never cut a note) ([1a08d900](https://github.com/Slatebox/slatebox/commit/1a08d9003ca54b5575fd068769b17c4649f5ed25))
- **agents:** pictures land only from the answers the notes are made from ([2a2c4946](https://github.com/Slatebox/slatebox/commit/2a2c4946bf66eb8866d922104494b3934a6a5bfa))
- **places:** keep custom ask rows out of Save to by name; drop card overclaim ([e67dce29](https://github.com/Slatebox/slatebox/commit/e67dce29e3268b92abd64662a46245e382e3c85c))
- **present:** phones keep a deck's written phone frame; what it cuts is not lit (owner DECISION 12-11) ([2fdf593d](https://github.com/Slatebox/slatebox/commit/2fdf593d9dfe26b33c5ed0a704a207ac2ce2fb1a))

## [2.19.0] - 2026-12-11

### Highlights

- Agents can make a presentation from a topic or an outline.
- Every course starts with a short opening, a quick run offers Continue into the full course, and the security course gains phishing practice.
- The library, courses and sign-in open faster: they load without the canvas.
- The agent changes a slate only for someone who may edit it.
- Two presentation previews at once stay two separate plans.

### Added

- **courses:** the finish line, round 2: an opening beat in every course, Continue past a quick run, phishing practice, a PROD certificate probe ([ea388445](https://github.com/Slatebox/slatebox/commit/ea388445cc886b3a7c4f114549a238976184879f))
- **agent-surface:** create_presentation from a topic or outline; one description; agent, not AI, in tool text ([51172f51](https://github.com/Slatebox/slatebox/commit/51172f51310f30848b2a0e7fe38c3c5796ccda21))

### Changed

- **courses:** keep the quick run's resume out of the public course page's bundle ([f7953ca1](https://github.com/Slatebox/slatebox/commit/f7953ca1f457300a06b5089b259816c2b1ff0039))
- **public-routes:** the library, courses and sign-in load no canvas or engine; /new's question in the HTML ([a5ecdb6a](https://github.com/Slatebox/slatebox/commit/a5ecdb6a3180035677b155fe3144cc0d1bdfddee))

### Fixed

- **agent:** the agent edits a slate only for whoever may edit it ([4eddcabb](https://github.com/Slatebox/slatebox/commit/4eddcabb8c92f2f973f55dc235eaa00ef23026de))
- **server:** bounded publications, declared indexes made once per build, sweeps on one server ([a892743f](https://github.com/Slatebox/slatebox/commit/a892743f4406f7179f23bb6ac8756e0adc8870cd))
- **posture:** readiness without Mongo, Mongo outages alerted, and the Wave 2 rough edges ([4a3efb15](https://github.com/Slatebox/slatebox/commit/4a3efb15462c3311a1b29cf23fc6f2b959f7b027))
- **self-host:** health still wants the database now that /readyz does not ([2e224c7b](https://github.com/Slatebox/slatebox/commit/2e224c7b9feaf40fd8ec0911541df755b00ccae5))
- **presentations:** two draft previews at once are two plans, not one shared answer ([823e93e8](https://github.com/Slatebox/slatebox/commit/823e93e8fb5855cd75133d6d81569ed8e1c15e26))
- **seo:** /login, /signup and /login-link/* say noindex in the served head ([5a5cafc8](https://github.com/Slatebox/slatebox/commit/5a5cafc817db251f82656ee18cd0aa4e537dd499))
- **build:** the bundle check finds the packed engine's .mjs boards and rules ([4ec67e84](https://github.com/Slatebox/slatebox/commit/4ec67e8423c164d965fd3b01e6bc665e24340888))

## [2.18.1] - 2026-12-11

### Added

- **library:** share stills for the 10 recomposed decks, captured from TEST v2.18.0 ([9a2f77c8](https://github.com/Slatebox/slatebox/commit/9a2f77c80f60b13f041ea5969cd42798948637e7))

## [2.18.0] - 2026-12-11

### Highlights

- Twelve common templates join the library as slates you can change, each filled with a worked example: retros, sprint planning, SWOT, lean canvas, user story map, mind map, customer journey map, RACI and more.
- Job cards on the start page open a ready board at once, and Build it and Keep work right on the slate.
- Votes, ideas, polls, ratings, workshop cards and phone answers celebrate each contribution, outside courses too.
- What people share carries a small "Made with Slatebox · Make your own" link; on a self-hosted server the admin can hide it.
- Presentations look more striking: workshop plans get a styled frame, and ten library decks were redone.
- Library items have their own pages that search engines and agents can read, and MCP clients install Slatebox in one click.

### Added

- **seo:** crawlable library: server-rendered item pages, sitemap, robots, index.json, llms.txt, IndexNow ([5287db48](https://github.com/Slatebox/slatebox/commit/5287db483af112e8b171fcbb05602799fd9f8657))
- **growth:** adoption metrics: activated, agent-made slates opened, install_previewed ([f1578afe](https://github.com/Slatebox/slatebox/commit/f1578afe7b1cb7dcf3ee57ad8dc207eb3b66775c))
- **library:** twelve searched-for templates as native library slates ([f8c51e5f](https://github.com/Slatebox/slatebox/commit/f8c51e5f625cee264a8232a9523e149887b1b6ce))
- **agent-onramps:** slate links for the person, one-click MCP installs, MCP Registry publish ([4e5357eb](https://github.com/Slatebox/slatebox/commit/4e5357eb13142f38777c4994c5a7cc856d4d1dc6))
- **delight:** feedback is fun outside Learn (votes, ideas, polls, ratings, workshop cards, phone answers) ([5d390c1b](https://github.com/Slatebox/slatebox/commit/5d390c1be71bd94db8808647622211cd13eb119e))
- **first-run:** instant job boards, keyword fallback boards, Build it and Keep in place ([68f4266c](https://github.com/Slatebox/slatebox/commit/68f4266cb409b1f7aa41754d377c8527e669c074))
- **presentations:** striking decks: workshop plans get a styled wrapper, ten catalog decks recomposed ([a0384265](https://github.com/Slatebox/slatebox/commit/a0384265f319e0792307ee03d56d07d8d386858c))
- **growth:** Made with Slatebox · Make your own on everything people share ([d110271b](https://github.com/Slatebox/slatebox/commit/d110271b55084b5035d50f225a2a8a13efb0dcb7))
- **courses:** step 1 is a board to answer, the wait is the course's poster, and stops reached are counted ([33ca1ea5](https://github.com/Slatebox/slatebox/commit/33ca1ea5fb7803d8fabef5198e293228c658b6e6))

### Fixed

- **public-links:** class links reach ClassJoin, library pages name the item, Cloud email invites need a confirmed address ([4fa93f41](https://github.com/Slatebox/slatebox/commit/4fa93f41f1f9750b84439ca39d0eb6bd303b53f3))
- **seo:** sitemap and IndexNow list only pages whose canonical is here ([4a3a9dae](https://github.com/Slatebox/slatebox/commit/4a3a9daee218253476e240cdf2b94babf0c03b4b))
- **suites:** one engine per test run, a suite guard, and tests for four public promises ([390c72cd](https://github.com/Slatebox/slatebox/commit/390c72cd2e0a01dd0786df3c849e39623ac77221))
- **test:pages:** board-routes' fresh process resolves slateboxjs as the app does ([18ca5ca8](https://github.com/Slatebox/slatebox/commit/18ca5ca82b08688eb89652306ea211e095c8d7c7))
- **growth:** count only outside agents' slates in the agent-made opened read ([777e38d5](https://github.com/Slatebox/slatebox/commit/777e38d5ab2c83e8c3576376827c926eaa52ca47))
- **agent-onramps:** share line names the exec invite call when create_slate_invite is not listed ([44769282](https://github.com/Slatebox/slatebox/commit/44769282e57b377ccbf10509eb3dea424ee205bd))
- **delight:** pulse the ask's question card on a phone answer ([ec156bb9](https://github.com/Slatebox/slatebox/commit/ec156bb93f0be0e12b69b3d87d345fdc4e720866))
- **first-run:** free Ask Slatebox after an in-place Keep; guest fallback never claims a board it did not add ([01f4fe97](https://github.com/Slatebox/slatebox/commit/01f4fe97f988af88e08f62c70bfab87470e08f56))
- **made-with:** a self-hosted server's chip opens Slatebox Cloud's /new ([225b2e01](https://github.com/Slatebox/slatebox/commit/225b2e011895d4c6d9ce19be6ecc1b158afe48dc))
- **course-bar:** the quick run offer wraps with its separator at 390 (no dangling ' · ') ([83c2b24e](https://github.com/Slatebox/slatebox/commit/83c2b24eda6da1d4463fef1121d760c49ed8de80))
- **made-with:** self-hosted servers show the mark until the admin hides it (owner decision 2026-12-11) ([3478d4e1](https://github.com/Slatebox/slatebox/commit/3478d4e1c1fe901396de8690d7309026626c3a63))
- **train:** together signal stays identity-free; no-themes canvas check in its own module graph ([16daee51](https://github.com/Slatebox/slatebox/commit/16daee519d4bf2b3282bfc7d8be700c151c42af5))
- **courses:** guests get Save your work, not the course-from-slate card ([ea350df5](https://github.com/Slatebox/slatebox/commit/ea350df52751956c67a88131a19b112420f9e943))
- **courses:** the quick run's finish line never covers the finale's trophy (1440 and 390) ([6a5e4e6d](https://github.com/Slatebox/slatebox/commit/6a5e4e6d713d6a823a4c45269cb1bf2802532e67))

## [2.17.18] - 2026-12-11

### Fixed

- **teams:** team.fromSlate description says what preview does, not what the assistant should do ([51a73d81](https://github.com/Slatebox/slatebox/commit/51a73d813933773489c6818de68522ba6affa232))

## [2.17.17] - 2026-12-11

### Added

- **guest-save:** save prompt v2: ask at moments of investment, name the slate, measure what happens ([44a2944a](https://github.com/Slatebox/slatebox/commit/44a2944a77beffe4eab9f3ba9d71392c6f61cbe9))
- **learn:** ask guests to sign in just before the first badge check ([3549640c](https://github.com/Slatebox/slatebox/commit/3549640c08b1a709ccf717e9a0ec0ecc027cf280))
- **courses:** quick run, about 10 minutes, and a finish line people reach ([4c42b31d](https://github.com/Slatebox/slatebox/commit/4c42b31d7b13e0ebe3b888bbea3a017927ff92f2))
- **teams:** team from a shared slate: worked-together card, team.fromSlate, Ask Slatebox parity ([5dacafde](https://github.com/Slatebox/slatebox/commit/5dacafdea7af5b2abdfb378eefece94860b90181))
- **presentations:** quality bar for agent-made decks (coach, never refuse) ([39f4efe9](https://github.com/Slatebox/slatebox/commit/39f4efe969dac340617ecc2e653c3dd2b15ae1c5))
- **learn:** make a course from a slate (team training from your own slates) ([5d95a09d](https://github.com/Slatebox/slatebox/commit/5d95a09d232de2303bc9cacaae3c23d098ce20df))
- **places:** agent places slice 3: Import, Make a picture, Note menu, Library recipes ([dbc5bcc5](https://github.com/Slatebox/slatebox/commit/dbc5bcc5594b064e08a0d1d861010f6090b634c2))
- **library:** demand counters per item and honest live numbers ([df8d9eab](https://github.com/Slatebox/slatebox/commit/df8d9eabce9da177df5dca419fd698da012ae368))

### Fixed

- **slatebox:** install the signed 2.17.16 image, with the install-count settings ([11c0b957](https://github.com/Slatebox/slatebox/commit/11c0b95744fbc9fad6d74f524b7c0cecf13fe14f))
- **guest-save:** ask once per slate as the guest leaves, in this browser; unarmed before the card paints ([5b24babe](https://github.com/Slatebox/slatebox/commit/5b24babe7ef1e335a385aba48134621c34ba9741))
- **build:** the committed lock decides every version in the image ([86c81863](https://github.com/Slatebox/slatebox/commit/86c81863f3f08d1ff7e471ec8b432815ac27195d))
- **library:** seed log says what happens; print the courses verdict ([30072620](https://github.com/Slatebox/slatebox/commit/3007262088bd58c72196b1c91d1bf4183155d60c))
- **courses:** teach before you test, from the 2026-12-10 learner replays ([0ca0a3ae](https://github.com/Slatebox/slatebox/commit/0ca0a3aedf60358c5f73ca07ab79e0141227f871))
- **learn:** the published-course teach audit reads courses made before a compiler change ([6c8d3c26](https://github.com/Slatebox/slatebox/commit/6c8d3c265c0661f34acc98ee8724f0f93fa70504))
- **courses:** play and offer only the stored quick run, never an unmeasured pick ([a9a8a9e3](https://github.com/Slatebox/slatebox/commit/a9a8a9e3fb4cc9b7d35869e0426c2cb94d49f441))
- **mobile:** /mobile asks phones without the app to install it ([82d87987](https://github.com/Slatebox/slatebox/commit/82d87987c0db9ba5694b2a8afab98e72b030e79a))
- **mobile:** close a dot-segment open redirect on /mobile ?to=, name the visitor's own store ([46e1dbbd](https://github.com/Slatebox/slatebox/commit/46e1dbbdbc4a40a9481e2b676924a31d28c42d69))
- **teams:** team-from-slate review fixes ([30a733a4](https://github.com/Slatebox/slatebox/commit/30a733a48493bd4daedfdf2b0fed4b59abc7bb5a))
- **teams:** never offer an Add to my team that always fails ([7434e0f3](https://github.com/Slatebox/slatebox/commit/7434e0f3604454015ebd172c75d1cd601ba55bf4))
- **presentations:** trust a stored quality checklist only while the deck is as checked ([6a1c58c4](https://github.com/Slatebox/slatebox/commit/6a1c58c44536dfd92f0a4219a57c13bfcf13dd73))
- **presentations:** never coach a workshop or a one-or-two-note plan to compose ([f26e8225](https://github.com/Slatebox/slatebox/commit/f26e82255a1c8a25e447b2d15397bfbc43115d60))
- **learn:** course from a slate keeps slate addresses off public pages; a drilled-in slate that is not theirs needs attest ([726843c6](https://github.com/Slatebox/slatebox/commit/726843c6e569d413dbcb7106310290d403140e4b))
- **learn:** course from a slate: the talk and the material judge read the slate's words, not its note addresses ([c79fcf19](https://github.com/Slatebox/slatebox/commit/c79fcf19d9e4cb17d5024535c06780c82d2b227b))
- **places:** review of slice 3: note menu says what it sends, no invite before a selection, keep place lists briefly ([8a26d8b8](https://github.com/Slatebox/slatebox/commit/8a26d8b8bc94ec6ea3ce9449864d611ecfa10683))
- **places:** slice 3 skeptical review: a recipe's places.run ignores the slate, import rows need a picker, Library connect skips the slate step ([0371aa06](https://github.com/Slatebox/slatebox/commit/0371aa06247086efa1a3e8ba0378c2204d0fece4))
- **library:** demand plays cannot pump the public popular order ([e36b907d](https://github.com/Slatebox/slatebox/commit/e36b907d4c34623eb2254501287788b56a3a44ba))
- **growth:** live readout reads newest receipts first so a capped read keeps today whole ([150ddcb0](https://github.com/Slatebox/slatebox/commit/150ddcb0f35c80cc3f141456ae4ca663133055d7))
- **train:** round-1210 union fixes: presentations.coach.keep namespace + audit, combined counts ([6f33d344](https://github.com/Slatebox/slatebox/commit/6f33d34479ae407849e4d66fcd73434856399935))

## [2.17.16] - 2026-12-09

### Added

- **install-stats:** anonymous opt-out install count ([8b5cb995](https://github.com/Slatebox/slatebox/commit/8b5cb9954342999db4a5e5aa349bef0b76f15a1f))

### Fixed

- **install-stats:** export plans show the Privacy line; dev-copy installs record the count off ([a8f5ae28](https://github.com/Slatebox/slatebox/commit/a8f5ae2835fcb941ba8435da35063ce385e6ec41))

## [2.17.15] - 2026-12-09

### Added

- **guest-save:** one-click save in the guest save nudge ([f90d4acf](https://github.com/Slatebox/slatebox/commit/f90d4acf5a13792294e634283852de67639c6f63))

### Fixed

- **growth:** count a sign-up once per person; ask "how did you hear" right after sign-up ([00136838](https://github.com/Slatebox/slatebox/commit/00136838160466005eac42cd59bf3795bc33f791))
- **growth:** a deleted account's sign-up identity row goes 30 days later, not 800 ([0829b508](https://github.com/Slatebox/slatebox/commit/0829b508fdd1a9df90711a5d49aa0d4d0e55e9c9))
- **guest-save:** one-click nudge review fixes ([e3dea854](https://github.com/Slatebox/slatebox/commit/e3dea8544b5780b3f1e4417f9edcc6ebd8e73da0))
- **interview:** keep why an interview answer was refused on its audit row ([13bfb0b4](https://github.com/Slatebox/slatebox/commit/13bfb0b47942ba1fabacc6777a4ff6ded3f550ed))
- **interview:** never keep a refused answer that holds something sensitive ([2af00204](https://github.com/Slatebox/slatebox/commit/2af00204ad8a36622a441507aff6deda3b18b8f5))

## [2.17.14] - 2026-12-09

### Fixed

- **slatebox:** install the signed 2.17.12 image, not 2.9.1 ([03d26fd9](https://github.com/Slatebox/slatebox/commit/03d26fd92b1587df4f1db4fee09935539e32ce6c))
- **tests:** ai-control, voting and groups green again (red in the post-ship suite since 40df710ab) ([ce247638](https://github.com/Slatebox/slatebox/commit/ce2476380c69af5b06bd8ac6f784c4258b47a39b))

## [2.17.13] - 2026-12-09

### Fixed

- **startup:** seed the library on one server at a time; repair broken course records ([969fe789](https://github.com/Slatebox/slatebox/commit/969fe789714dddc863f234db2294f267c27cc6f3))
- **startup:** close the seeders' insertOnce guards ([b011799b](https://github.com/Slatebox/slatebox/commit/b011799b1fdd14b539d6993840db38449ad39191))
- **startup:** key the seed lease on the image's build, not the pod ([1ea485a2](https://github.com/Slatebox/slatebox/commit/1ea485a23582eb63aaf4e9f9da6b6540fb40f5a4))

## [2.17.12] - 2026-12-08

### Added

- **library:** share pictures for the three new decks are their own first step ([946c07d9](https://github.com/Slatebox/slatebox/commit/946c07d92b875ab42ebb1ad1820bcc7b2a921ef6))

## [2.17.11] - 2026-12-08

### Added

- **library:** the corpus wave's new items lead to each other ([27db4712](https://github.com/Slatebox/slatebox/commit/27db4712e52e494c7faee8bfbd602b5bdc02f5d2))

### Fixed

- **library:** the play end panel's Open a copy reads light on the dark panel ([eaca3a07](https://github.com/Slatebox/slatebox/commit/eaca3a07cd5db3112370a06148b08ccfbe7290fc))

## [2.17.10] - 2026-12-08

### Fixed

- **library:** one name per module, so the item page finds LibraryNext ([7778f526](https://github.com/Slatebox/slatebox/commit/7778f526026283ed69d5960e7b495e9fbfdd397e))

## [2.17.9] - 2026-12-08

### Added

- **infographics:** two new built-ins for teachers and agents (corpus audit 2026-12-08) ([0d73977f](https://github.com/Slatebox/slatebox/commit/0d73977f391b51354b2d92c5a4a01d1c97c0888a))
- **courses:** three new library courses for teachers, agent teams and new hires ([60603199](https://github.com/Slatebox/slatebox/commit/606031994a9cdcb774641a85db9650365493d061))
- **library:** presentations lead with Play, end with a next step, and share with a picture ([3a209b54](https://github.com/Slatebox/slatebox/commit/3a209b54f7fb26bf45ca72935c5b932ad400a90c))
- **library:** three new presentations for teachers and teams (corpus wave 4) ([326249b0](https://github.com/Slatebox/slatebox/commit/326249b0f9b1989acb8663706dd8a84168963c5e))

### Fixed

- **infographics:** clean source footers, next steps, phone-first actions, per-item fixes (corpus audit 2026-12-08) ([5acf4e23](https://github.com/Slatebox/slatebox/commit/5acf4e23c78921f9fd748623accdbe46c61fdba5))
- **infographics:** review fixes for the two new built-ins ([22c64094](https://github.com/Slatebox/slatebox/commit/22c640945cd5ab27b04030a875c486e68460d565))
- **courses:** teach first, never wall the opening, own hero art, a next step after every course ([5d9f556e](https://github.com/Slatebox/slatebox/commit/5d9f556eefa8efe58ed54a8041cd63fed26b7d52))
- **courses:** agents course review fixes before TEST ([e687fb0c](https://github.com/Slatebox/slatebox/commit/e687fb0cc4940d47ca244d151b7ea76a8bee8ded))
- **library:** wave 4 decks match their sources (review) ([20d42893](https://github.com/Slatebox/slatebox/commit/20d4289383abceb077f4e78789d364562ce11e33))
- **courses:** Back to the question returns the camera even past a gate the bar holds ([f47bd15f](https://github.com/Slatebox/slatebox/commit/f47bd15ff19dd6ec190c6ef4f3cae1fa3f661f42))

## [2.17.8] - 2026-12-08

### Fixed

- **mcp:** improve_course_build is destructive, and the hint guard reads "changed and kept" ([82809903](https://github.com/Slatebox/slatebox/commit/82809903c0e8a34457edb48bbb3a6950f846a8f7))

## [2.17.7] - 2026-12-08

### Added

- **learn:** badges that mean something: practice hints and Review, server-held badge-check attempts, guest sign-in ask ([8ddf72cc](https://github.com/Slatebox/slatebox/commit/8ddf72cce2b73172220c1c1adb19fbf7cbdf2c0a))

### Fixed

- **learn:** a badge-check pass made during a cool-off never counts ([890c87bb](https://github.com/Slatebox/slatebox/commit/890c87bb5f5cadc17288bd4d2cb55d426824f06a))

## [2.17.6] - 2026-12-08

### Fixed

- **learn:** teach before you test - every graded question comes after the stops that teach it ([401244c8](https://github.com/Slatebox/slatebox/commit/401244c8c2a7553ef9d74d2bd73c9ee975589d45))
- **learn:** a scrap of taughtAs words no longer passes teach-before-test ([040269ac](https://github.com/Slatebox/slatebox/commit/040269ace47096dffb6431d356b31f02b3828e94))
- **mcp:** tool-hint guard over the wire, and three more destructive hints ([b948483d](https://github.com/Slatebox/slatebox/commit/b948483d4ba7b5e12ba8acd3010c3eaaf5a694f9))

## [2.17.5] - 2026-12-08

### Highlights

#### Highlights

- On a phone, a double-tap on a note inside a group now opens that note for editing, and one finger pans a course stop from its artwork, not only from bare canvas.
- After a trackpad scroll, a course or presentation stop turns sharp about 0.1 s after the camera lands instead of staying soft for up to 3 s.
- The dashed arrow on trace steps (checkout-postmortem, launch-war-room, first-month, trail-crew) runs between the notes instead of through their words.
- "Create your own" stays on one line in a narrow player.

### Fixed

- **audit:** give infographics.facts.update, infographics.relayout and learn.setCertificateSharing their activity-log specs ([cf66fcd8](https://github.com/Slatebox/slatebox/commit/cf66fcd82f623cc6f83ab5cc2546358be422cea6))
- **present:** Create your own stays on one line in a narrow frame ([83b6c1b0](https://github.com/Slatebox/slatebox/commit/83b6c1b0bc5a71913364e3e86d3bf7b61ed27a18))
- **presentations:** trace ribbon runs between notes, not through their words ([cb67c66c](https://github.com/Slatebox/slatebox/commit/cb67c66cc8584b57bdd4cef8d2675c74ac89e811))

## [2.17.4] - 2026-12-08

### Fixed

- **readme:** serve the badges from the repository, not through GitHub's image proxy ([e8ce24af](https://github.com/Slatebox/slatebox/commit/e8ce24af9d7d1e473e55c01b4da72a6c6db85225))

## [2.17.3] - 2026-12-08

### Highlights

- Alignment guides are back: while you drag a note or a selection, thin dashed lines show when its edges or center line up with another note, and the drag snaps gently into line. They show only to you and never in presentations or read-only views.

### Added

- **my-courses:** count courses in flight in the menu, drop the strip from My slates ([147f7402](https://github.com/Slatebox/slatebox/commit/147f7402c7e9a46d8d169a1c0ae820f7a8e470ff))
- **projects:** pulse beside projects that keep themselves up to date ([f5ecb41b](https://github.com/Slatebox/slatebox/commit/f5ecb41b21be47ed819bf650335a47c3a5f69066))

### Fixed

- **my-courses:** the in-flight count survives a guest saving their account in place ([8fe93fbe](https://github.com/Slatebox/slatebox/commit/8fe93fbee86d6b1b0237712e8cde978536b1f04b))
- **recipes:** API surface slate drawn as a packed diagram, no y 5,000 pin ([410aea51](https://github.com/Slatebox/slatebox/commit/410aea51911b4fa692cf07ac7477b4cff14b6163))
- **projects:** the live dot stops when recipes are paused, without a reload ([5965ebc1](https://github.com/Slatebox/slatebox/commit/5965ebc1f0a02685d569f5139512532b36d3a995))

## [2.17.2] - 2026-12-07

### Changed

- **course-player:** the camera moves on the GPU on slates only looked at (presenter, courses, library, view-only) ([cc31a7f8](https://github.com/Slatebox/slatebox/commit/cc31a7f87e1fe54f5d7693cf6cc6a9fd28dc88ce))

## [2.17.1] - 2026-12-07

### Added

- **library:** three site demo decks as built-in library items (night-shift, trail-crew, self-host) ([205a48ea](https://github.com/Slatebox/slatebox/commit/205a48ea18706d0bf7d82a56882bff14abcc1c2e))

## [2.17.0] - 2026-12-07

### Highlights

- Big courses open sooner and move more smoothly: far-off notes are set aside before the course loads, and Tab no longer walks the whole canvas.
- Video stops show the lecture's picture at once, never a black box.
- The brand kit editor moved to Team settings > Branding, and the old link goes there.
- On a copy of an infographic you can edit inside a group, and the minimap is no longer cropped.

### Changed

- **course-player:** the view cull on before a big course loads, no forced size read per frame, a tab order that does not walk the canvas ([78beb718](https://github.com/Slatebox/slatebox/commit/78beb7186bf58be725d1acf87d9390254f84a3e9))

### Fixed

- **courses:** video stops show the lecture's picture at once and never a black box ([f6068129](https://github.com/Slatebox/slatebox/commit/f60681299ee8fe5d7106c5acf1e4084675947f78))
- **courses:** only library course posters go in the database ([3b6dc4ad](https://github.com/Slatebox/slatebox/commit/3b6dc4ad967ff575335207a1ea0958c4643ff299))
- **canvas:** edit inside a group on an infographic copy; the engine stylesheet hides line ends until hovered ([bc2cf6e5](https://github.com/Slatebox/slatebox/commit/bc2cf6e58324d8693c5c7cc5b00560df2f46411c))
- **canvas:** a slate opened in place starts outside any group; the engine stylesheet no longer crops the minimap ([1b52fce1](https://github.com/Slatebox/slatebox/commit/1b52fce130e452ec4f7d7523581c889e6d55e5b9))
- **team-settings:** brand kit editor lives in Team settings > Branding ([4c4e289c](https://github.com/Slatebox/slatebox/commit/4c4e289cee17f88c5ad071a6c7f7c72fca9bf196))

## [2.16.0] - 2026-12-07

### Highlights

- Sync to GitHub has one name, shows under its recipe and tells you when its pull request is ready to merge.
- Recipe setups and course starts leave no stray projects behind, and removing a starter project never deletes a slate.
- Courses, presentations and infographics in the library show the Slatebox mark while they load, and a first open is faster.
- Styled presentation steps are cleaner: no stray marks, no grids over words and no faint text.

### Added

- **recipes:** one name for the keeper, Sync to GitHub, shown under its recipe ([2b984af7](https://github.com/Slatebox/slatebox/commit/2b984af7fc8ac3c6067bbd6c6101decc19dce4b9))
- **recipes:** tell people when a Sync to GitHub pull request is ready to merge ([1c6d3626](https://github.com/Slatebox/slatebox/commit/1c6d3626934ae91aaf920f5a291adbf0d638bb40))

### Fixed

- **chat:** naming a keeper's parent recipe never picks the keeper ([67836fbb](https://github.com/Slatebox/slatebox/commit/67836fbba6ffca262d5f6d4e9a1e6d1154cd95a3))
- **chat:** Sync to GitHub naming on the cross-project recipe lookup ([c812310e](https://github.com/Slatebox/slatebox/commit/c812310e06dc5b7c0441ffd9a53b835ee4410dd5))
- **projects:** no stray projects from recipe setups or course starts ([688a727c](https://github.com/Slatebox/slatebox/commit/688a727c0012726d36693278a19d9fd319a12d3a))
- **projects:** a starter project goes without ever deleting a slate; a long-open setup recovers at Turn on ([bb1ef496](https://github.com/Slatebox/slatebox/commit/bb1ef49623a7abb2cf059f4d54ee236998eea6f6))
- **library:** the Slatebox mark while a course, presentation or infographic loads; a faster cold load ([223d0017](https://github.com/Slatebox/slatebox/commit/223d0017e206146e5bc586a97937e968553d82b5))
- **library:** a live deck that cannot start drops the loading mark for its alert ([05b1c7aa](https://github.com/Slatebox/slatebox/commit/05b1c7aa916da4ea71075c7df4eaf88a11d615e7))
- **presentations:** clean up styled steps (kicker line, orphan brace, far headlines, grid over text, faint dims) ([901472b0](https://github.com/Slatebox/slatebox/commit/901472b0777901442a7c234017de5b0b8bfff3d2))
- **presentations:** keep starfields dense after the decor cleanup ([ef45d8cd](https://github.com/Slatebox/slatebox/commit/ef45d8cdfa51461b7fd8f77be45dc35851f91f18))
- **recipes:** a keeper grouped under its recipe still shows its pull request ([17d0dec8](https://github.com/Slatebox/slatebox/commit/17d0dec80fa045d968caa2998a462c78861be1a5))

## [2.15.5] - 2026-12-07

### Fixed

- **chat:** "is diagrams as code synced" asks the sync status ([936f086c](https://github.com/Slatebox/slatebox/commit/936f086c497d4c3e204ee0d83271c5487cf14c8e))

## [2.15.4] - 2026-12-07

### Fixed

- **chat:** repo-sync and recipe intents find the recipe that keeps this slate from another project ([b0811300](https://github.com/Slatebox/slatebox/commit/b0811300f39d2ffcbdc129441c83ef7b8afba03b))

## [2.15.3] - 2026-12-07

### Fixed

- **recipes:** retired files cost one folder listing a run, not two GitHub reads each ([5280760e](https://github.com/Slatebox/slatebox/commit/5280760ef0fbb1e78b221836e8f028ab69b2f5c4))

## [2.15.2] - 2026-12-07

### Fixed

- **library:** Play on infographic slates plays the slate's own presentation ([7a7aa1f1](https://github.com/Slatebox/slatebox/commit/7a7aa1f1234d9a05ec9f7e1759f94ae903f01bf4))
- **infographics:** agent build quality (title in the reply, no access line, on-topic hero, every stage kept) ([a15f5e4c](https://github.com/Slatebox/slatebox/commit/a15f5e4cf4f258a757ad8a93b1387a623a9ab9aa))
- **infographics:** a subtitle keeps clear of a hero beside the title ([4e451c90](https://github.com/Slatebox/slatebox/commit/4e451c906b3860127638011b19b3014cb97cab65))

## [2.15.1] - 2026-12-07

### Fixed

- **infographics:** native-slate walk fixes (picture over artwork, relayout past 50 ops, v1 migration conflict) ([817aef68](https://github.com/Slatebox/slatebox/commit/817aef68632670b7374388ad4112c1e4338aa80e))

## [2.15.0] - 2026-12-07

### Highlights

- Infographics are real slates: notes and lines you can copy and change, with linked sources and credit.
- An infographic in the library opens as a live slate you can read, with a full view and a copy button.
- Facts and sources lists each fact of an infographic beside its source.
- An infographic belongs to a project, like any other slate.

### Added

- **infographics:** native-slate interface (v2 provenance, cite, library format, facts and relayout actions) ([0419b121](https://github.com/Slatebox/slatebox/commit/0419b1215390df91d095ce91908efe953745f597))
- **infographics:** compile native slates (v2): unlocked backdrop, real connectors, cite, linked citations and credit, inert provenance ([c1583c82](https://github.com/Slatebox/slatebox/commit/c1583c824a58fffaadc0426e24a354fa9a72254c))
- **infographics:** server for native slates: facts and relayout actions, update as a suggestion, generic export, og from the pin ([0c6ea509](https://github.com/Slatebox/slatebox/commit/0c6ea509dc751d259d158042810d16d3e7f24ca6))
- **library:** infographics are slates in the infographic format; tests and the self-host snapshot to the native contract ([421508f3](https://github.com/Slatebox/slatebox/commit/421508f35d56b32e4fe683ca8f964930eb0efea5))
- **library:** infographics as native slates, browser side (live read-only slate, full view, copy flow, Facts and sources) ([9dc065de](https://github.com/Slatebox/slatebox/commit/9dc065dea2b6da7c2477b2ae1fe8e1b5f6e1e357))
- **ask:** change a fact or its source, and re-lay out from facts, by words (conversational parity) ([6d2cff6c](https://github.com/Slatebox/slatebox/commit/6d2cff6c38b138e4976e33df0f82c341cf70b208))

### Fixed

- **projects:** an infographic is a slate in a project too; tests restated for the three new tools; contract regenerated ([93f4f607](https://github.com/Slatebox/slatebox/commit/93f4f607a7fd90892e4bbbc9bf0be8c14bf1f092))
- **canvas:** read the notes facts from the v2 engine ([430a084b](https://github.com/Slatebox/slatebox/commit/430a084b27f5b211e38c693a9d0cb03984d3f2f5))
- **library:** the full view sits over the app bar; the walk reads v2 note positions ([76120934](https://github.com/Slatebox/slatebox/commit/7612093426874f69d42ad00fe95b823a8fe65d51))
- **infographics:** the native-slate review, applied (facts, connectors, footer, page, versions, hide switch) ([42a10564](https://github.com/Slatebox/slatebox/commit/42a10564b8764f42105c831100c33b6b377597a5))
- **infographics:** the page hold moves to the engine (E1); the copy's address and the course pages keep main's navigation; snapshot rebuilt against E1 ([f04d9ab2](https://github.com/Slatebox/slatebox/commit/f04d9ab26938e0fa32397a1f304784fc5b54f9d9))
- **infographics:** a linked credit is left aligned after the engine's badge room (walk: right-aligned words ran under the badge) ([2ac2a6d4](https://github.com/Slatebox/slatebox/commit/2ac2a6d4505babb47b6fa51b4105742ef3da32fa))
- **canvas:** the Facts panel reads the slate's revision from infographics.facts.get (Save was refused: expectedRevision is required) ([6f18db8b](https://github.com/Slatebox/slatebox/commit/6f18db8bd6823f1af7916e2b4c5c27bfecd89cc0))

## [2.14.3] - 2026-12-07

### Fixed

- **welcome:** pad the line estimate so the engine never re-wraps the welcome page ([498ed7ed](https://github.com/Slatebox/slatebox/commit/498ed7edc5304e99554ba9d231c73b924c57d67c))
- **routes:** a first visit to a private page keeps its ?ref= on the way to /start ([a4a2aebd](https://github.com/Slatebox/slatebox/commit/a4a2aebdbdbe5e6c12fdcbb5ab0321b4c541c6d6))
- **ask, phone:** a long preview no longer squeezes Keep changes behind the bar ([dcbe1107](https://github.com/Slatebox/slatebox/commit/dcbe1107eb2c7b43ecd993c61eddcb5c519ffb29))
- **share:** a shared link's welcome says what you can do, not "by Guest" ([8d6b1d97](https://github.com/Slatebox/slatebox/commit/8d6b1d973f879119b9ba5d1a1cfcfad72025de71))
- **welcome:** the greeting says a starter needs Preview changes ([d57e9362](https://github.com/Slatebox/slatebox/commit/d57e9362431b976410ffbeed65582d48b80bda9e))
- **ask:** land the URL shortener starter draft; say what is happening while a preview drafts ([a6f465d5](https://github.com/Slatebox/slatebox/commit/a6f465d53294cab7ee1b1e90ff02bc64da87e2cc))
- **ask:** HN starters land on a flash model; an ask that made nothing gives its use back ([beb1280e](https://github.com/Slatebox/slatebox/commit/beb1280e8f24331c49a844673dd1ff002b039471))

## [2.14.2] - 2026-12-07

### Changed

- **canvas:** the editor's view cull behind a flag (editorViewCull, default off) ([7c0b39cd](https://github.com/Slatebox/slatebox/commit/7c0b39cd88614743ef5e113175177a05af21a383))

## [2.14.1] - 2026-12-07

### Added

- **slatebox-mcp:** connect, status and disconnect for the coding-agent diagram round trip ([1601492a](https://github.com/Slatebox/slatebox/commit/1601492a7dea2426f9996ab71b3ab37ecd18cfdb))

### Fixed

- **api:** owner-only othersCanEdit on slates.get; diagrams sign-in says what the token can reach ([fa09af6e](https://github.com/Slatebox/slatebox/commit/fa09af6eefd4c1fd89bb89a5ffee50c6a6b98b77))

## [2.14.0] - 2026-12-07

### Highlights

- Earn a course badge and add it to LinkedIn from the certificate message, My courses, Badges earned or the verify page, with every field to copy if LinkedIn leaves one empty.
- A badge's share card wears the course's own cover and the certificate seal; your name is on it only when you turn that on.
- Sync to GitHub checks it may write to a repository the way GitHub grants it.
- Living architecture removes architecture files that were retired.

### Added

- **learn:** make the badge worth showing (Add to LinkedIn everywhere, share card, live README badge, alignment fix) ([a20bdf99](https://github.com/Slatebox/slatebox/commit/a20bdf9981ee7f22a88b4df2af87a86407754ca5))
- **learn:** the badge share card wears the course's own cover and the certificate seal ([d6c4cb40](https://github.com/Slatebox/slatebox/commit/d6c4cb407090d20f4a0583bfcdfc917ce7e68a55))

### Fixed

- **recipes/github:** Sync to GitHub write check reads the installation grant, not repo push ([5869b526](https://github.com/Slatebox/slatebox/commit/5869b526c4de4f5d1b0365eee631994668ef55ca))
- **mermaid:** a retired architecture file whose removal never landed is taken out again (Components, Modules) ([4218726c](https://github.com/Slatebox/slatebox/commit/4218726c7e28d5cdc9179d11bd30b8dde01cbf36))

## [2.13.14] - 2026-12-07

No user-facing changes are recorded in Conventional Commits for this release.

## [2.13.13] - 2026-12-07

### Fixed

- **infographics:** one switch hides them everywhere (public.infographics.visible) ([92e50760](https://github.com/Slatebox/slatebox/commit/92e50760b7f63907b2f37b8b12671404eceb7f14))

## [2.13.12] - 2026-12-07

### Highlights

#### Highlights

- **Your coding agent's diagrams, live on a slate (server side).** A new sign-in for `slatebox-mcp connect`: the `slatebox-cli` device sign-in now offers "Show your coding agent's diagrams on Slatebox" (`slates:read slates:write projects:read projects:write`), on Slatebox Cloud and on self-hosted servers. Its token lasts 90 days and works on `/api/v1` for exactly six actions (`account.get`, `projects.list`, `projects.create`, `slates.importMermaid`, `slates.get`, `comments.list`); anything else is refused with 403, and it never works on `/mcp`. `slates.importMermaid` with `sync` now takes `touched`: notes the person changed on the slate keep their text or shape, and a note they deleted is not drawn again (it is listed in `kept`).

### Added

- **diagrams:** device sign-in purpose diagrams + touched on slates.importMermaid (interface) ([003bab6f](https://github.com/Slatebox/slatebox/commit/003bab6f1f6194c53cc1f51e666f2b4fc891e69a))

## [2.13.11] - 2026-12-07

### Added

- **library:** catalog wave 3: four decks and six infographics (owner-greenlit, no per-item review) ([a436e9b9](https://github.com/Slatebox/slatebox/commit/a436e9b92202cf0f9e998b4abff40c4763989aea))

## [2.13.10] - 2026-12-06

### Fixed

- **recipes:** Sync to GitHub review fixes (security, correctness, UX) and UI folded onto server ([8bbb88db](https://github.com/Slatebox/slatebox/commit/8bbb88db8c6c97497e4a5d10caecc5351de48f96))

## [2.13.9] - 2026-12-06

### Added

- **learn:** training and exercise evidence for compliance tools ([1a3e6122](https://github.com/Slatebox/slatebox/commit/1a3e6122a714bde73b4f8db0a747030cfaa354a2))
- **learn:** Compliance evidence panel, exercise list, docs; facilitation phrasing coverage ([5f533c33](https://github.com/Slatebox/slatebox/commit/5f533c33f4712ef2531a20879f2013225184cfda))
- **recipes:** Sync to GitHub interface: repo-sync model, three actions, sync wizard step ([744c3262](https://github.com/Slatebox/slatebox/commit/744c3262c75225771c4d898adff5f7cd9ee5ff2e))
- **recipes:** Sync to GitHub server: keepers with sources, github.commit, per-file grants, wizard step ([6cc9013a](https://github.com/Slatebox/slatebox/commit/6cc9013a818e0973afdfd56c08875168c22c91f8))
- **recipes:** build your own drafts Sync to GitHub (repoSync), not a spec pull request write ([ee565c2e](https://github.com/Slatebox/slatebox/commit/ee565c2e71e4e93c404a6e59fbfb7abcaef3277e))
- **living-arch:** infrastructure gets "Anyone with the link can view the architecture" ([11e63ad3](https://github.com/Slatebox/slatebox/commit/11e63ad3d8425fa9749bd2dabd30dc4972656ca2))
- **recipes:** Sync to GitHub on every recipe: wizard step, Settings, build your own, Ask Slatebox ([158739d8](https://github.com/Slatebox/slatebox/commit/158739d852bd497f630d684409c68357386633af))
- **learn:** two more deep AI courses, Build a tokenizer from scratch (minbpe) and Bigrams to an MLP (makemore), published ([4c5c01fd](https://github.com/Slatebox/slatebox/commit/4c5c01fd1865fc43a4efbe351bc489523e12c38b))
- **learn:** a third AI course, Evals: how to tell if an LLM app works, in our own words, published ([d6f63676](https://github.com/Slatebox/slatebox/commit/d6f63676bf24571299f682cd8937d7d46b86aa4f))

### Changed

- **chat-cards:** evidence card title without a nested ternary ([0fec27e3](https://github.com/Slatebox/slatebox/commit/0fec27e3fa88ea3c0c316d2539f090810650551e))

### Fixed

- **learn:** training evidence review fixes: access, correctness, once-only sends ([2f42f193](https://github.com/Slatebox/slatebox/commit/2f42f1932473a3ce94069e7bf5b54e59ac6c05c8))
- **learn:** Ask Slatebox makes training evidence only on the Send click; panel takes due dates and a summary ([27b55a35](https://github.com/Slatebox/slatebox/commit/27b55a35d4e403031fdf65c99e731932ab62530b))
- **architecture-look:** give every label its own space below its icon ([4e15a554](https://github.com/Slatebox/slatebox/commit/4e15a5544ce19c0d9531f3cff38ff3b6edec06a2))
- **agent:** never leave "[Name]"-style bracketed blanks in a drawing or board ([cec7d580](https://github.com/Slatebox/slatebox/commit/cec7d5805536faad05278d17ec14802bb1a453f8))
- **learn:** a Next that plays a camera move shows on the counter ([0e2ca10d](https://github.com/Slatebox/slatebox/commit/0e2ca10da150228938b25e369bba56b8e6662686))
- **mermaid:** synced architecture files carry no caption, icon or drill-marker nodes ([8ef77683](https://github.com/Slatebox/slatebox/commit/8ef77683b9813f492a2514d3528e2dc1f65bc866))
- **arch-public:** signed-out viewers see no team name, one welcome, real breadcrumbs ([a7177bc9](https://github.com/Slatebox/slatebox/commit/a7177bc9b1314a074762b023852fcb9f3b0fe801))
- **architecture:** generated labels in US spelling, agents for AI, sentence case ([98f099f5](https://github.com/Slatebox/slatebox/commit/98f099f564e0780d7e60f44f5673980a3aa44956))
- **architecture:** Overview counts child slates, icons show on filled boxes, sync lines go with the sync ([d4fb4929](https://github.com/Slatebox/slatebox/commit/d4fb4929bd4d4a7fd807ce4072e3017ee287e863))
- **recipes:** Sync to GitHub after A's server: Options never asks keepInRepo, Turn on says a sync that did not start ([8ce04657](https://github.com/Slatebox/slatebox/commit/8ce046573f118d83354374a30e7c5804738d94a7))
- **live, rooms, vision:** big live decks, room code by chat, roster read errors, badge corner ([90c7d164](https://github.com/Slatebox/slatebox/commit/90c7d1648d122f7e3e1ba282ffb49caa208cfd79))
- **courses:** read old table-and-font essays whole; mend a broken course draft before asking for it again ([2cf526b8](https://github.com/Slatebox/slatebox/commit/2cf526b89fa18c754821b7e438129a93814eadd5))
- **learn:** an exhibit's artifact card names a page or an article (it said "undefined") ([c3965ac1](https://github.com/Slatebox/slatebox/commit/c3965ac1f48ff7c94eb8dfd122fe152054ca8d38))
- **architecture:** route labels past frame titles and off frame borders (ENGINE-FIRST) ([16a3a81a](https://github.com/Slatebox/slatebox/commit/16a3a81a21e96f1e57c3c159ce88c1df32741f94))
- **architecture:** router copy follows engine f6e256d4 (ENGINE-FIRST) ([427c2c86](https://github.com/Slatebox/slatebox/commit/427c2c868dc768b9435c9e8f6c0f1bde646eef68))

### Security

- **security:** browsers never autofill a saved sign-in into a third-party secret field ([1eb191f0](https://github.com/Slatebox/slatebox/commit/1eb191f054fb0a97d9c2253cda6f6326880a8464))

## [2.13.8] - 2026-12-06

### Fixed

- **library:** the page head reads the listing, so a deck published at once is noindex until indexed ([34293e1d](https://github.com/Slatebox/slatebox/commit/34293e1dc1fa4696dcdc12cfadf38766a823e75f))

## [2.13.7] - 2026-12-06

### Added

- **growth:** the save nudge asks on phones after a Keep or the guest's own first change ([854edbbe](https://github.com/Slatebox/slatebox/commit/854edbbeff5022514c9e6bb48abc4b546407f423))
- **learn:** AI literacy at work gets an everyday lesson in plain words ([57c67acb](https://github.com/Slatebox/slatebox/commit/57c67acbd7f3ddd5b234b41eccfe8b0b23af0716))
- **education:** "For your classroom" strip on My slates for verified educators ([12f134cb](https://github.com/Slatebox/slatebox/commit/12f134cbcf6b308f0bba613f9d43186e852ec29e))
- **library:** presentations and infographics publish like courses ([8f91b3b5](https://github.com/Slatebox/slatebox/commit/8f91b3b527af4f9fb13eeceacedb34b50d9af3fd))

### Changed

- **first-load:** brotli q11 bundles, precompressed in the build ([47c9abd5](https://github.com/Slatebox/slatebox/commit/47c9abd564dbb591aa80a0da18bc686a6156c547))
- **first-load:** course and learn code loads when a course is in play ([5704f55e](https://github.com/Slatebox/slatebox/commit/5704f55e29fe479c297f34114b04450742d06cef))

### Fixed

- **present, classes, boards, courses:** audit nits: one full stop, no wrap-around, clean old-deck replay; Classes card period once; typed board changes drafted; untitled sections named; starter cards spread ([f0fea0c1](https://github.com/Slatebox/slatebox/commit/f0fea0c1a447f51c0737c8dcc279f70f0583c2c3))
- **projects:** a project link opens its slates on the canvas, the tabletop exercise included ([4282c290](https://github.com/Slatebox/slatebox/commit/4282c29082524d54e032c402e69bddfd3ed5ade6))
- **learn:** run a library course's group exercise with your team; bars clear the exercise strip on phones ([8c190e5d](https://github.com/Slatebox/slatebox/commit/8c190e5d39b7e586b1a8fc019e1039c9f32df5f7))
- **projects:** a save names the link's key before the project it files a new slate in ([6cdb1bda](https://github.com/Slatebox/slatebox/commit/6cdb1bda68c572e91922a1d748cd351c95f71855))
- **first-load:** useLearnMode imports quoted (lost in the split); the lazy test checks the hook reaches its course reads ([abd702cc](https://github.com/Slatebox/slatebox/commit/abd702ccfb21185af567d0bd25b9ece8546f19e2))
- **recipes:** recipe cards keep their words inside the card ([2f2a4965](https://github.com/Slatebox/slatebox/commit/2f2a4965879f7f41e31260f238724928ca5e0446))
- **infra-recipe:** name images pushed through the workflow env (How it ships) ([7f84c291](https://github.com/Slatebox/slatebox/commit/7f84c29184fb5b838479510bbe4f20c3db4a4f23))
- **infra-recipe:** keep the drill links on the legend card (overview <-> How it ships) ([6ea8a42b](https://github.com/Slatebox/slatebox/commit/6ea8a42bee7a6317fb38d7d1f7aad6fbcee976d1))
- **audit:** library.review.feature says what the activity log keeps (as courses.feature) ([39f31086](https://github.com/Slatebox/slatebox/commit/39f310863f0f4975acecc8bdba15aa1c85c3e0da))

## [2.13.6] - 2026-12-06

### Fixed

- **new:** "X: a, b, c" is the kind X names; architecture is drawn; retro cards spread ([454ce6c2](https://github.com/Slatebox/slatebox/commit/454ce6c2527d671cfb351a53246b6b22430d6085))
- **courses:** keyboard focus and order on the course player (TEST walk K1-K6) ([92c6ea66](https://github.com/Slatebox/slatebox/commit/92c6ea66c0bf23d29bc8cd123befc2a41e7dacd2))
- **courses:** post-to-course review gaps: a typed byline needs a verified author account; the publish dialog says review ([febfa574](https://github.com/Slatebox/slatebox/commit/febfa5745649e1ead3ba1e33745f33a69b9aa1c0))

## [2.13.5] - 2026-12-06

### Added

- **learn:** the four catalog courses ship on production; nothing is held ([7354ea79](https://github.com/Slatebox/slatebox/commit/7354ea79a266b811b587d287a697f71c6bbb51f1))
- **learn:** catalog wave 2, B1 Secure your startup and G1 Threat modeling as a team (TEST/preview only, held from production) ([dce16026](https://github.com/Slatebox/slatebox/commit/dce160262787092ba49ea1d979102cb9cd13d46a))
- **learn:** catalog wave 2, F1 personal data at work and G2 accessibility for product teams (TEST/preview only, held from production) ([69cbb70c](https://github.com/Slatebox/slatebox/commit/69cbb70cb00f58cc2a819f17a8a37a7ab99e85f8))
- **learn:** deep AI track, Backprop from scratch and Build a GPT from scratch, with code cards (TEST/preview only, held from production) ([6de8cda2](https://github.com/Slatebox/slatebox/commit/6de8cda2ef799a0ba50d30a6e5f08749dc6f7b2d))
- **learn:** deep AI track course 3, Inside a transformer, visually, on llm-viz code cards (TEST/preview only, held from production) ([ef6896a8](https://github.com/Slatebox/slatebox/commit/ef6896a8b42356e118956fcb9464fb72ef3e070d))
- **learn:** badge standards for the seven new library courses; their quoted UK terms pass the spelling guard ([fd2b5a77](https://github.com/Slatebox/slatebox/commit/fd2b5a773a12b9efbd06a339697395fdecd121ba))
- **learn:** catalog wave 2 and the deep AI track ship on production; nothing is held ([55b5dec8](https://github.com/Slatebox/slatebox/commit/55b5dec84a8f3982b9a3484b0cdc7c676a662d23))
- **library:** catalog decks wave 2: web app risks 2025 (CC BY-SA), GOV.UK design principles, Scrum Guide in 10 minutes (CC BY-SA) (TEST preview only) ([e20f3c7b](https://github.com/Slatebox/slatebox/commit/e20f3c7b7b0326ed26c4274c6677829275226e7f))
- **launch:** per-network knobs for the start allowance and the course builder ([3cbcc0c5](https://github.com/Slatebox/slatebox/commit/3cbcc0c5c82e551fc6a3794b3574d08e63a25126))

### Fixed

- **learn:** catalog wave 2 review: B1 drops an unsourced claim and credits NIST in its own words; G1 credits the Capabilities working group (TEST/preview only) ([45ac54d2](https://github.com/Slatebox/slatebox/commit/45ac54d20cdf27066fe54d7d6ac91368aaa3922b))
- **learn:** G2 dates WCAG 2.2 to its first publication and explains criteria in our own words; F1 accuracy (review) ([6cbe1b5b](https://github.com/Slatebox/slatebox/commit/6cbe1b5b7cf6af7148d59ed2f1f2c00b4f4dbe6a))
- **learn:** deep AI review: backprop reveal names the right rule, GPT attention weights are data-dependent, code-card fine print at 22 ([e36e3565](https://github.com/Slatebox/slatebox/commit/e36e3565ee70ebafb36e430c77b1fab058b6bf56))
- **learn:** Inside a transformer frames its second opening question in context (canvas.cuts gate on main) ([e83f7581](https://github.com/Slatebox/slatebox/commit/e83f75814acaf1e3e53c5b05f6973bd37b9152df))
- **learn:** transformer review: a token's own key, the softmax pass starts at 0, no pointer to an unbuilt course ([380c5982](https://github.com/Slatebox/slatebox/commit/380c5982e16dc121f2e8e23da9da01014aebfde0))
- **learn:** the seven new courses meet main's stop rules: headings ask, the board says what to do; trees a phone can read ([300d94eb](https://github.com/Slatebox/slatebox/commit/300d94eb1607758f0932d2eec5e8062f81725f5e))
- **library:** share-alike decks are listed and copied as CC BY-SA 4.0; Scrum and Top 10 wording as the sources say (review) ([80b0943b](https://github.com/Slatebox/slatebox/commit/80b0943bcc1446774e7768e56e5565a9df22f696))
- **living-arch:** link sharing follows the recipe setting on every run; the select shows its default ([401291f1](https://github.com/Slatebox/slatebox/commit/401291f1acd92267b89d054d4ddc79bdbaf6489c))
- **living-arch:** a library's parts drill down and its Containers view is one landscape band ([7cdd4981](https://github.com/Slatebox/slatebox/commit/7cdd49812b7fb03ebe16bef31d2b715dcccb4b51))
- **recipes:** a recipe card follows its run to the end without a refresh ([72bc13b9](https://github.com/Slatebox/slatebox/commit/72bc13b9c0586b7631a699805d0ef59e70df4966))
- **recipes:** the install wizard uses an earlier empty draft project again instead of making another ([9dae0376](https://github.com/Slatebox/slatebox/commit/9dae0376554a5326fbde32423b26884a70846e14))
- **ui:** the confirm dialog's title reads in dark mode (guest "Welcome to Slatebox!") ([ac147765](https://github.com/Slatebox/slatebox/commit/ac1477659245601d84265424b7ffde0b9d0b8793))
- **canvas:** the presence chip starts right of the Made with Slatebox mark ([4100c4f3](https://github.com/Slatebox/slatebox/commit/4100c4f3e1c9e50924418e9b555beee469b4e9fb))
- **canvas:** keep the Made with Slatebox mark's drawn-only-when-on guard as it was ([0ad4813f](https://github.com/Slatebox/slatebox/commit/0ad4813f95a70b59e3f70b40230d85f21e37f947))

## [2.13.4] - 2026-12-06

### Added

- **growth:** together signal when a second person joins a slate live ([4dda93ea](https://github.com/Slatebox/slatebox/commit/4dda93ea480ec150a4819114f01bd51888548806))

### Fixed

- **infographics:** say= prefill keeps its trailing space; an icon-less step stays in line ([48cfdcec](https://github.com/Slatebox/slatebox/commit/48cfdcec59b1284f889eb588432ae411a7ceb36f))
- **phone:** readable slate name in the phone header; course strip says how to answer once ([d537b910](https://github.com/Slatebox/slatebox/commit/d537b910ece9b6038171fdba0aaf9fef568d8c02))
- **lane-chat:** move launch day by a weekday; the lane prompt never renames unasked ([79a96ad5](https://github.com/Slatebox/slatebox/commit/79a96ad5971799b9d05a306f5d020037743fe285))
- **courses:** post-to-course review rules: a post by someone else, or a credit name that is not the publisher's, waits for review before the catalog lists it ([41f0c4ca](https://github.com/Slatebox/slatebox/commit/41f0c4ca8c9845dc59ee1bca736d837011a89777))
- **course-builder:** a phone's short preview stage goes without the preview note ([32d667e1](https://github.com/Slatebox/slatebox/commit/32d667e1194d36ed9df72453c95bd2275b1d6f92))

## [2.13.3] - 2026-12-06

### Fixed

- **courses:** a draft with no title takes the source's title or the topic, never "A short course" ([13756e04](https://github.com/Slatebox/slatebox/commit/13756e046c6a6e71b1dc8706b34e13bcccc0a5e7))
- **course-builder:** the preview note moves under the course bar on a phone, off Back and Next ([29d9fce6](https://github.com/Slatebox/slatebox/commit/29d9fce66e64b61001c4536363e4d17b3b384a02))

## [2.13.2] - 2026-12-06

### Fixed

- **courses:** a drafted choice too long for its board is cut at a word, not the whole course refused ([06d0b274](https://github.com/Slatebox/slatebox/commit/06d0b274896bd30734927b650db59c123a604504))
- **course-builder:** the cite row names a knowledge check once ([9da771fb](https://github.com/Slatebox/slatebox/commit/9da771fb3239f68d07f407ebb69781640b2dbd54))
- **ask:** a phone shows the whole preview, not cut off behind the chat sheet ([6adebe82](https://github.com/Slatebox/slatebox/commit/6adebe820fba71a0ef8f50bd13eacf9e93ea24f8))
- **infographics:** comparison cells never repeat the row's own label ([48e013de](https://github.com/Slatebox/slatebox/commit/48e013deb7ab2c2d56f112dcb8d5cdec5b3ceaae))

## [2.13.1] - 2026-12-06

### Fixed

- **present:** a push-in detail that only says where its note sits is dropped; the note is framed alone ([d3eeb191](https://github.com/Slatebox/slatebox/commit/d3eeb191614581da7cfb66494c865b0c6e9a25ca))
- **ask:** "show my classes" opens the person's Classes, not a drawing ([87d8035f](https://github.com/Slatebox/slatebox/commit/87d8035feb95bd7ea45e13843a5a116492b9d1be))
- **course-builder:** the checklist names a step by its words, never its id ([e6afbeb0](https://github.com/Slatebox/slatebox/commit/e6afbeb0cb89cae543fdb158f538bf33fad3326e))
- **recipes:** Preview draws every slate and captions what it holds ([84d5e569](https://github.com/Slatebox/slatebox/commit/84d5e569dc7cb38f070e2462fc4b2a8fbd4bc81c))
- **present:** positional filler needs a placing verb right before its place ([3c239e85](https://github.com/Slatebox/slatebox/commit/3c239e854a0146888957c081893e7e9e78496ed6))
- **course-builder:** the fix-it-myself form has 44 px targets at phone width ([ce740155](https://github.com/Slatebox/slatebox/commit/ce740155d0f8adf6194547a95fccea5c920f0d0f))
- **courses:** post-to-course from TEST v2.11.0 (combo-b): typed words with a link are judged, declines give the build back, failed drafts say why, labels cut at a word ([0c937f6c](https://github.com/Slatebox/slatebox/commit/0c937f6c967f192ddfba98ae76781a9dacf37ba3))
- **courses:** drafts Muse Ember spells as broken JSON text are read (the "could not draft" half of builds) ([c4b11b12](https://github.com/Slatebox/slatebox/commit/c4b11b12fe32e7d6d76a2847470d061d6932083f))

## [2.13.0] - 2026-12-06

### Highlights

- Ask Slatebox reshapes a board in place: "make this a roadmap" or "redo it as a kanban" gives new columns and keeps every card, and Undo brings the old shape back.
- Eight built-in infographics join the library.
- Course notes sit above Back and Next, never over them.
- The course builder never stops at a problem: it offers a fix, or a way to fix it yourself.
- Keep in Ask Slatebox saves an infographic's notes again.

### Added

- **learn:** PROD course flip: production and self-host serve the versions TEST serves ([86dd744b](https://github.com/Slatebox/slatebox/commit/86dd744b3f9bc5cd51ec4b71269b51ca56b5e387))
- **boards:** reshape a board in place by chat, every card kept ([abd2958a](https://github.com/Slatebox/slatebox/commit/abd2958a258be44e46749f53c9422dac4d7b7e9d))
- **library:** release the 8 built-in infographics ([504f8a89](https://github.com/Slatebox/slatebox/commit/504f8a89f45875caf5a1c968acb35379ff32fda7))

### Changed

- **learn:** keep the 10-minute plan as it was; the depth-first plan lost its A/B ([d65486bd](https://github.com/Slatebox/slatebox/commit/d65486bdef6c69b65fe3938622086af4f3ddf81f))

### Fixed

- **learn:** course notes sit above Back and Next, never over them ([5835835e](https://github.com/Slatebox/slatebox/commit/5835835eb5814d074b59d642d5319af04c939631))
- **boards:** a plain board reshaped "as lanes" keeps its kept columns' rules ([bcf714e4](https://github.com/Slatebox/slatebox/commit/bcf714e43e2ac0b3f30f657fc68c35d73aad8803))
- **boards:** reshape review: advice keeps its words, drawings keep their routing, column ids never a card's ([fec300e3](https://github.com/Slatebox/slatebox/commit/fec300e3a22af481e9a47056f3cb17ed56d46d1e))
- **learn:** course research keeps two pages a site and searches again for what is short; a 10-minute plan spends its overrun on a fourth exhibit ([6a3f816c](https://github.com/Slatebox/slatebox/commit/6a3f816c1a49b55113e4b03138d282bb40943846))
- **learn:** the per-site source cap never turns a course that could build into few_sources ([1d0df3af](https://github.com/Slatebox/slatebox/commit/1d0df3af0a5757322af4c09a83ab9013bcbf5145))
- **infographics:** Keep in Ask Slatebox saves the notes and the record as one edit (every Keep was refused) ([9ef56fc4](https://github.com/Slatebox/slatebox/commit/9ef56fc449d23d75411c917833fda7c0a5c0fb6a))
- **start:** an infographic, one-pager, poster, fact sheet or comparison asked for on /new goes to the infographics agent ([d7fe30e1](https://github.com/Slatebox/slatebox/commit/d7fe30e1e2f0b4c09af912333740d62e3da8d402))
- **infographics:** product claims only from the fact sheet, comparisons from slatebox.com/compare, fuller pages ([2416453b](https://github.com/Slatebox/slatebox/commit/2416453b2bfd079a7b26432ab744b4e1ed33bb0d))
- **infographics:** review fixes: product facts must copy their source words, each named product needs its own fact; /new keeps board and drawing asks whose topic is a poster or fact sheet ([cfda0dab](https://github.com/Slatebox/slatebox/commit/cfda0dab4b98a21b048972f023e940476da0d3fa))
- **infographics:** a fact sheet cut off at its cap is asked again shorter; numbered placeholder steps are sent back to be named ([b70b1b34](https://github.com/Slatebox/slatebox/commit/b70b1b3426b6f8a8f94ad0fd00ead21f8fed1659))
- **course-builder:** a blocker is never a dead end: always offered, with a fix-it-myself path ([b7ef1413](https://github.com/Slatebox/slatebox/commit/b7ef14133052308dc0789ff87ad4a947cef3fad0))
- **course-builder:** review of the fix-it-myself path: leave it out never breaks the course, a fix is never lost ([7a3ff29a](https://github.com/Slatebox/slatebox/commit/7a3ff29af43cdb329cc87d964ff6a2ebe966ab72))
- **drawings:** spread a big drawing within the 50-operation plan cap ([9001344d](https://github.com/Slatebox/slatebox/commit/9001344db01c56846aee2629992c8f34be0fa8c2))

## [2.12.3] - 2026-12-06

### Fixed

- **drawings:** keep every agent drawing clear of all notes, spread self-overlap, protect the welcome page ([65dca589](https://github.com/Slatebox/slatebox/commit/65dca5897feccb11c7cb786c27922327bcadf96c))

## [2.12.2] - 2026-12-06

### Fixed

- **welcome:** move notes a plan places with update_nodes too ([d88dccf5](https://github.com/Slatebox/slatebox/commit/d88dccf546ec4a3d0325e97cf6b6bf38487abe86))
- **course-builder:** no internal ids in coaching; marks never past 5000; plain-words draw refusals (TEST walk 2026-12-06) ([9566cb69](https://github.com/Slatebox/slatebox/commit/9566cb69f314e19f5062791271ef75299fb1d7d5))

## [2.12.1] - 2026-12-06

### Fixed

- **canvas:** an equal set of kept notes no longer tears down a resize in progress ([0926da4d](https://github.com/Slatebox/slatebox/commit/0926da4d72d551d36d53c5086eb2fd020fd25bc5))
- **living-architecture:** Preview answers in seconds for large repositories (DOGFOOD-ARCH-1) ([a27900f5](https://github.com/Slatebox/slatebox/commit/a27900f51e1e7b2106ca854883cbe39705a99cc4))
- **living-architecture:** review of the preview first pass (DOGFOOD-ARCH-1) ([5087019c](https://github.com/Slatebox/slatebox/commit/5087019c3ef305af905a604732e42bdbfc99b784))
- **welcome:** drawings keep clear of the welcome page and its chips ([e46fff6d](https://github.com/Slatebox/slatebox/commit/e46fff6dffacccb9edb73a3d37971e7d3351883f))

## [2.12.0] - 2026-12-06

### Highlights

- Connect your agent (MCP) is in the slate menu and the canvas menu, with this server's address and steps for Claude, ChatGPT and Cursor that you can copy.
- The library has an Infographics tab, public and copyable on Slatebox Cloud and on a self-hosted server.
- An empty slate's start pane offers Make a presentation and Build a course beside the board goals.
- The course builder never refuses a course at its quality bar: it coaches you and improves the course in the conversation.
- Courses, decks and view-only slates open sooner: a splash shows before any script, and far-off notes wait until you get near.
- After Save my Slatebox you stay on the slate you were on.

### Added

- **living-architecture:** library, docs and plugin repos drawn as what they are; organization overview; infrastructure reads as infrastructure ([e674da06](https://github.com/Slatebox/slatebox/commit/e674da067c5f02f7be716eef09d34495ebad84a5))
- **library:** /infographics, public and copyable on Cloud and self-host ([af1898dd](https://github.com/Slatebox/slatebox/commit/af1898dddac8c703b77dcb1d0860a0bc045b4d1e))
- **ask:** make an infographic, a presentation or a course from the start pane ([f531119a](https://github.com/Slatebox/slatebox/commit/f531119a73de84c5f0bc0ea85f4939b71ecd6328))
- **courses:** the quality bar never refuses; Slatebox coaches and improves the course in conversation ([3d7d3c26](https://github.com/Slatebox/slatebox/commit/3d7d3c269a7f679613d75356169bf53084546b28))
- **mcp:** Connect your agent (MCP) in the slate menu and the canvas menu ([4c5e951e](https://github.com/Slatebox/slatebox/commit/4c5e951ef44f9d7a790ae079324a5122e50668f2))

### Changed

- **first-load:** paint a splash before any script, fetch the slate's chunks together, defer enterprise and the presenter ([7d9a1380](https://github.com/Slatebox/slatebox/commit/7d9a1380bdac634a5610cdad05ef503f6c742a62))
- **view:** cull far-off notes on courses, decks and view-only slates (slate.viewCull) ([229c7001](https://github.com/Slatebox/slatebox/commit/229c700185278057c59a2003483e33ae74e49083))

### Fixed

- **first-load:** enterprise card on the start picker, recompile echoes reach the infographic listener ([980e8d9c](https://github.com/Slatebox/slatebox/commit/980e8d9c8d074215a6060d43d087bc7cb1395aa7))
- **learn:** the answer guard lays a set-aside question or reveal out for its measure ([9130486b](https://github.com/Slatebox/slatebox/commit/9130486ba91549f7e2b614fa4b76b057a507189c))
- **living-architecture:** review of the quality pass: a library stays in one frame, dist shims are build files, no Keycloak icon (not CC0) ([cf5c9e01](https://github.com/Slatebox/slatebox/commit/cf5c9e015df244e65eac3e35aaf3d8dbc33fc307))
- **library:** an infographic's share picture is its cover, not a flat server drawing ([fe91a2c8](https://github.com/Slatebox/slatebox/commit/fe91a2c87273a6638ab8f5b5d9794c1d356cc487))
- **library:** an empty Infographics tab on a server that only holds them says where to get them ([b84251ab](https://github.com/Slatebox/slatebox/commit/b84251abe7a053a4dc4bfedecd7b4e0be6070a70))
- **library:** review of /infographics: built-ins fit their frames and topics; the empty tab's button matches its words ([92c04f75](https://github.com/Slatebox/slatebox/commit/92c04f753ce62c6ac251662d3e1b6df4bdddb7ab))
- **ask:** keep start-goal answers whole and routed ([2244a945](https://github.com/Slatebox/slatebox/commit/2244a945cbc8aedeeff92ce533e6152a5656a482))
- **learn:** course builder depth: drafts from fuller pages, checks the compiler can draw, no lost passing drafts ([12d5419b](https://github.com/Slatebox/slatebox/commit/12d5419beebe91f8c56cd05821e31152a64b9fe3))
- **learn:** read a draft whose question Muse Ember closed too early ([47525bb7](https://github.com/Slatebox/slatebox/commit/47525bb76324ff474b866805106cbce1e9a311d1))
- **learn:** one idea per exhibit, no repeated interactions, text cut at a sentence end ([4d9b0fac](https://github.com/Slatebox/slatebox/commit/4d9b0fac8b798c082399df92bd6dc26507a239cd))
- **learn:** rubric in the loop: the draft reads the review's rubric; a weak review polishes the sections it names ([2a329228](https://github.com/Slatebox/slatebox/commit/2a3292281cc08967c8a1cf2beddbb727e084c18c))
- **learn:** read a drafted step Muse Ember wrote without its kind (an exhibit or a chapter, by its shape) ([e6e23ccf](https://github.com/Slatebox/slatebox/commit/e6e23ccf13b8ee8e4a33aac562dc272372d1cc31))
- **learn:** a question asked without its moment in view is asked in context (canvas.question, by code) ([35094009](https://github.com/Slatebox/slatebox/commit/350940099ca70118379df496679417f5bce72cae))
- **learn:** a short section check is mended, not the whole course rewritten; a tree sent as its answer is read ([bfe9fb39](https://github.com/Slatebox/slatebox/commit/bfe9fb39c71cef3ac0405f7df3f758f36cf5d04a))
- **courses:** coaching keeps the better course, targets what the bar still misses, never dead-ends on inferred sensitivity ([59de91eb](https://github.com/Slatebox/slatebox/commit/59de91eb5e5ab12bfbe63c5ab5eeb7e8d36a617b))
- **courses:** a quality review that cannot run never blocks a publish; a reviewer listing survives an unchanged republish ([b2d64f4f](https://github.com/Slatebox/slatebox/commit/b2d64f4fab0917c5d3568f8e1b76c5d7669dba70))
- **courses:** coaching in the person's words, readiness agrees with publish, improve keeps to the build's cap ([afeec91a](https://github.com/Slatebox/slatebox/commit/afeec91ad5f6109daa527a085ce9d1752d8da13a))
- **signup:** stay on the slate after Save my Slatebox; Resend on the toast ([55c0cb5c](https://github.com/Slatebox/slatebox/commit/55c0cb5c01662346c96cb8817603bb3a6e8e9c6d))
- **phone:** launch welcome in sight, 44px taps, your own slate opens editing ([3fb3e460](https://github.com/Slatebox/slatebox/commit/3fb3e46081761617bbaa695e88510ff07b14a1d6))
- **arrival:** found-us knows HN and PH, school line for school emails, share roles, small locked icon credit ([365457f3](https://github.com/Slatebox/slatebox/commit/365457f3959f617372aad0b256fa361aa4bbda00))
- **teams:** an unconfirmed Cloud account's team step never sends leftover invitations ([8b6f5050](https://github.com/Slatebox/slatebox/commit/8b6f505069b3e4654247b3cc7dddf3bd61712049))
- **welcome:** chips draw in a row, flowchart says its steps, chips act as buttons ([23ae8659](https://github.com/Slatebox/slatebox/commit/23ae86594a35271e0a1b981eb70e6838756bf467))
- **welcome:** draft auto-retry stops after 3 waits; a superseded wait says so ([22a38aee](https://github.com/Slatebox/slatebox/commit/22a38aeed4ed801abfefad3446014ab99763f4fc))
- **ask:** the infographic start chips wait for the Keep fix: off unless set, on preview servers ([48604614](https://github.com/Slatebox/slatebox/commit/486046142c384dab32f45bee12cd1c974c6a6602))

## [2.11.0] - 2026-12-06

### Highlights

- My courses, a new page in the sidebar: continue where you left off, see what you finished and its certificate, find the courses you made, find a new one or start building one.
- Presentations move in close to single notes and show their details, instead of only framing groups.
- Mermaid exports leave out presentation staging, and [(db)] imports as a database shape.
- Ask Slatebox answers "how do I connect my agent over MCP", and a pasted list asked for as a drawing is drawn.
- A class from a past term takes no new students by any path.

### Added

- **learn:** My courses page, sidebar row, courses.myCourses on every surface ([f410f1f0](https://github.com/Slatebox/slatebox/commit/f410f1f0174fb6e74a373d036334e90180c7b04f))
- **present:** node push-ins, so decks come close to single notes and show their details ([b9323433](https://github.com/Slatebox/slatebox/commit/b9323433cfd8862b5781187b9a00bebdad5b5426))
- **launch-welcome:** ?ref=hn and ?ref=producthunt open "Where Slatebox fits" ([c3a5c752](https://github.com/Slatebox/slatebox/commit/c3a5c752b5894bd6351adc577d7dd72806317a66))

### Fixed

- **learn:** My courses walk fixes: chat card stays and fits, course-slates empty state, continue wording ([ac39c0cc](https://github.com/Slatebox/slatebox/commit/ac39c0cce683711ace8567ab0600d869a7018d9b))
- **learn:** My courses review: made needs slates:read on a token, "my classes" stays with Classes, search skips my courses ([7a647cfc](https://github.com/Slatebox/slatebox/commit/7a647cfc80edb58b5cca4cb07f7bfb7a33be3be9))
- **education:** staff educator mode ends when the account stops being eligible ([e2683e8b](https://github.com/Slatebox/slatebox/commit/e2683e8b60812a2e658daa2a1c84f72b4c26f7a0))
- **train:** edu train c11: get_my_courses words carry no promotional word ([8881ea09](https://github.com/Slatebox/slatebox/commit/8881ea0926732d666bb94c6c19e3ddc5d8a39ebf))
- **train:** edu train c11: the train groups on the tip ([92eccb84](https://github.com/Slatebox/slatebox/commit/92eccb84f2e817a6a711a1849240558fb46361fb))
- **courses:** a course from your own post is judged on what it can teach ([cbac9679](https://github.com/Slatebox/slatebox/commit/cbac9679a161e94506b6c19b3672119c0ae6fd4a))
- **courses:** review of post-to-course scope: a typed topic is still checked; no credential beside an own-page Slatebox title ([f4da62f6](https://github.com/Slatebox/slatebox/commit/f4da62f62492a8ffe8df1fb63bc313ec47aecae0))
- **recipes:** keep pushes while paused for credits; one credits notice a day ([8b878db2](https://github.com/Slatebox/slatebox/commit/8b878db2112e7a7625360d5be590947ccdfa7c93))
- **recipes:** Living architecture works for a new user: Preview, out of credits, unreadable repos ([341661a4](https://github.com/Slatebox/slatebox/commit/341661a4739865acc784c0f586772df5b3455037))
- **mermaid:** exports leave out presentation staging; [(db)] imports as the database outline ([b4be9deb](https://github.com/Slatebox/slatebox/commit/b4be9deb38c0ff8b037c8af0eef329f5707dfe19))
- **recipes:** default names end at a word; pull request comments start off in the wizard ([b4617765](https://github.com/Slatebox/slatebox/commit/b461776581e8364625817a281d8c5c4ca932146b))
- **classes:** past-term classes take no new students by any path; district rosters need a verified school admin ([0806a5b4](https://github.com/Slatebox/slatebox/commit/0806a5b4b9e7bb359dd9a1f3eccf38dab06ae113))
- **classes:** a teacher's own classes team does not make a school admin; past-term classes never opened stay unopened ([72b332d2](https://github.com/Slatebox/slatebox/commit/72b332d2e5e14de90fcf07f6a12bb971fe56cd19))
- **present:** push-ins never make up a "where it sits" line; a note with nothing more is framed alone ([752a3658](https://github.com/Slatebox/slatebox/commit/752a36580c5c2a7f877524671c41cbdac700e9e7))
- **learn:** every course board answered wrong is answered again by a move; estimates answered once ([c9385924](https://github.com/Slatebox/slatebox/commit/c938592495d0ff26127beded4248a8687371a28f))
- **launch-welcome:** fact-check the landscape against the compare pages ([cd2a785c](https://github.com/Slatebox/slatebox/commit/cd2a785c35254a99efbb4737a72108d73f718df0))
- **launch-slate:** a pasted list for a drawing is drawn, and "how do I connect my agent over MCP" is answered ([3039466d](https://github.com/Slatebox/slatebox/commit/3039466d5eaea1a3c9cbe0fbdb08a51632bd6827))
- **launch-slate:** drawings of an MCP setup and board edits that name MCP are not "how to connect" questions ([a8220b84](https://github.com/Slatebox/slatebox/commit/a8220b8454fcf471df234518f8adcf5838a3f0b7))
- **start-talk:** Product Hunt, Hacker News and other well-known places are not brands to look up ([c23b0a85](https://github.com/Slatebox/slatebox/commit/c23b0a85925ee9de89ab3a09c9107daf9c23dd1d))

## [2.10.12] - 2026-12-06

### Fixed

- **launch-slate:** board reshapes, "plan" as a verb and comparison grids after the routing fix ([17a484e9](https://github.com/Slatebox/slatebox/commit/17a484e9026d5d157513e0f5110ac9593d74a5bb))

## [2.10.11] - 2026-12-06

### Fixed

- **learn:** a learner on a built-in version the server can no longer answer moves to the latest ([706b55d6](https://github.com/Slatebox/slatebox/commit/706b55d619445e64951a55346319aedf6bfd258b))
- **learn:** two 390 course player findings: the claim note wraps across the stage; the certificate toast closes ([ee564bfb](https://github.com/Slatebox/slatebox/commit/ee564bfb0d694f14ef7020d2fb84243e108269cf))
- **learn:** a wrong course answer is answered again by a move, no Try again ([bb522626](https://github.com/Slatebox/slatebox/commit/bb5226261f1bcc4f476291f96dc1f7654393686c))
- **launch-slate:** drawing asks on a board slate go to the canvas, not the board turn ([01739256](https://github.com/Slatebox/slatebox/commit/01739256a4f079cb24b1d5ddd92dcd6054e9adf7))

## [2.10.10] - 2026-12-05

### Added

- **library:** library packages, the public catalog, imports and self-host badge issuer ([5e30e69f](https://github.com/Slatebox/slatebox/commit/5e30e69fd1a2ab75624df9b0ba3eddbbb5d214c2))
- **self-host:** the image carries a snapshot of the Slatebox library ([77794082](https://github.com/Slatebox/slatebox/commit/77794082dfcf75c88ae46dae76e3974bae3cc7dc))
- **library:** Download package, Upload a package, Get more from the Slatebox library ([794a8307](https://github.com/Slatebox/slatebox/commit/794a8307f6fba0c721b8030803abbd7c153aa082))
- **self-host:** SLATEBOX_LIBRARY_SYNC and SLATEBOX_LIBRARY_ORIGIN ([366a1c32](https://github.com/Slatebox/slatebox/commit/366a1c32923bdb2ad74e4f8db2dab20bb8dabe6b))
- **courses:** make a course from your own posts, in conversation with Slatebox ([b83ad94a](https://github.com/Slatebox/slatebox/commit/b83ad94a7ccd6ede734a390269d4a04409aefea9))

### Fixed

- **credentials:** Open Badges 3.0 conformance and badge standards for courses ([4b9b5074](https://github.com/Slatebox/slatebox/commit/4b9b5074be523655d33373a97a1adca327214fec))
- **library:** Get more from the Slatebox library shows past its first 50 items ([f9fd6c56](https://github.com/Slatebox/slatebox/commit/f9fd6c561c3f847c44fcb4a04028f83015262069))
- **library:** review fixes for library packages ([0628a19f](https://github.com/Slatebox/slatebox/commit/0628a19f8667000d84f114d1c8c81ee652230745))
- **library:** answer keys to signed-in accounts, publish an imported draft, one switch, bounded cache ([6782e33c](https://github.com/Slatebox/slatebox/commit/6782e33ce77c64ebecf861c7927871da838bc371))
- **library:** packages.* on train/launch3: catalog category from the fixed set; guards list the new pages and writes ([aa69d29b](https://github.com/Slatebox/slatebox/commit/aa69d29bb9b71fabb0062045f09955069e249c21))
- **copy:** US spelling sweep, builtin version words refresh, guard test ([5a8e8120](https://github.com/Slatebox/slatebox/commit/5a8e8120225ad8539d753aa351a0dc8df327b6bf))
- **courses:** a link that moves to another site says so; a post's words never make a course sensitive ([a90b5ead](https://github.com/Slatebox/slatebox/commit/a90b5ead232402ea572a3bfd9e5d3ba2f182362c))
- **courses:** adversarial review of courses from your own posts ([0cdb11dd](https://github.com/Slatebox/slatebox/commit/0cdb11dd795aeb00a4b6e9da40f18f05781509c0))
- **train:** next train c11: US spelling in the course train's words; course tools within the profile limits ([c22cedb0](https://github.com/Slatebox/slatebox/commit/c22cedb0176924a36b2822a609ab8e5958a33ada))
- **train:** next train c11: the picked branches meet the train's guards ([0be6e46f](https://github.com/Slatebox/slatebox/commit/0be6e46f274b7ffacae9cc98ec0d07100809e4cf))
- **canvas-conversation:** redraft a drawing of placeholder notes once, then fail gracefully ([0870f805](https://github.com/Slatebox/slatebox/commit/0870f805bb9ed499314bfe4921fec36d342cb2df))
- **canvas-conversation:** a title over empty boxes is a placeholder draft too ([4817a1de](https://github.com/Slatebox/slatebox/commit/4817a1ded02fe63ac2407a32108bfd8bf5796e0d))

## [2.10.9] - 2026-12-05

### Added

- **learn:** every course stop readable on a phone; estimate and tree stations framed closer at 1440 ([8f2dcd2c](https://github.com/Slatebox/slatebox/commit/8f2dcd2c4fdedfe4d04595f197c4023f1f0187e5))
- **learn:** course camera journeys: the course map, era rails, paper specimens, threads and beats on the tour ([47c737b2](https://github.com/Slatebox/slatebox/commit/47c737b24493da233799dd8e385eaa7b5b9bbc9d))
- **learn:** the course player plays camera beats: one per press, skip to the question, resume on the beat ([b017c8c7](https://github.com/Slatebox/slatebox/commit/b017c8c77f63ed98015b3536e44f123187cf0703))
- **learn:** the course builder agent chooses camera journeys; tests for beats, resume, keys and the gate ([70069f20](https://github.com/Slatebox/slatebox/commit/70069f20a37e80bc775b2a90db3bab8850607b92))
- **library:** catalog decks P1 Lapsus$, P3 NIST CSF 2.0, P2 Passkeys (TEST preview only) ([f0788e2d](https://github.com/Slatebox/slatebox/commit/f0788e2d5bb248d94396673751bc410447f2348f))
- **learn:** catalog C1 + C2: Incident response for teams and Ransomware tabletop (TEST/preview only) ([dd375576](https://github.com/Slatebox/slatebox/commit/dd3755766665220cb39361410521c6b382c3df32))
- **learn:** first catalog courses, E1 AI literacy at work and C-A1 Git for teams (TEST/preview only, held from production) ([a75b2afc](https://github.com/Slatebox/slatebox/commit/a75b2afc419db475ee1c4064df5f0d308534a03e))
- **mcp:** show_course, a course inline in the conversation; build courses and slates by conversation from any agent ([781394b8](https://github.com/Slatebox/slatebox/commit/781394b8c1ad3414b2403eb6f006b4af0c735787))

### Fixed

- **boards:** a board added after a timeline lands beside it, not on it (r2 TEST walk 2) ([179c91de](https://github.com/Slatebox/slatebox/commit/179c91dea685e6dbf67553d3220ca5da59df8d57))
- **learn:** r3 TEST walk: strip names its question, moments count after a short read, no Next flicker, Tab reaches the stop ([3e2b2f60](https://github.com/Slatebox/slatebox/commit/3e2b2f606ce1e684285373be780d5033e8a7139d))
- **learn:** r3 verify: the bar marks one step per mark, so it counts what the finale counts; "1 person" on the LTI page ([30c44341](https://github.com/Slatebox/slatebox/commit/30c44341a6002b65663978382b783ee4cfa5f24c))
- **learn:** no callout pill or arrow at a course stop; the question leads ([555ee68a](https://github.com/Slatebox/slatebox/commit/555ee68a75938c9a23698a37b44a42fe5ea3a78d))
- **learn:** one instruction per stop; headings ask, the board says what to do ([d7887917](https://github.com/Slatebox/slatebox/commit/d7887917298800c8d5d8de5267dfcaa329673fce))
- **learn:** phone stops reviewed in the real player: nothing under the strip, callouts on one line, rankings side by side ([50b600e0](https://github.com/Slatebox/slatebox/commit/50b600e01218ae73a536095a4732bcb3b54933ba))
- **learn:** a true or false check draws its three columns in one row on a phone ([d928c3d1](https://github.com/Slatebox/slatebox/commit/d928c3d1aae0956dd03963c288029c7a9577d156))
- **learn:** a tree's phone station holds its outline answered, so the tray never slides off the stop ([42b513f6](https://github.com/Slatebox/slatebox/commit/42b513f6eee47a0ae86896d904371be0dcca27e7))
- **learn:** camera journeys review: the walk lights the timeline up to this moment; one-part journeys keep the other part's default ([8a54caf0](https://github.com/Slatebox/slatebox/commit/8a54caf0018d8b3c7e406491a574e7398a59cb1c))
- **learn:** camera polish: the course opens on its framed first stop; a phone frames a check's first question and an era's title; the paper push-in reads the source's own words ([6129748f](https://github.com/Slatebox/slatebox/commit/6129748f51251aebbde58b42a00ee779975b0559))
- **library:** catalog decks review: facts as the sources word them, OGL address on the card, citations a phone can read ([967bb3c6](https://github.com/Slatebox/slatebox/commit/967bb3c65cb30648b6a2a96ff1abb9ed049ef6a5))
- **learn:** catalog IR courses: one label per flow step; the tabletop card says how a team runs it (copy, share, Start, Join) ([3851ef85](https://github.com/Slatebox/slatebox/commit/3851ef85bc2aed4da26b488f7d0ffc31c9ed1edb))
- **learn:** Ransomware tabletop path: each briefing followed by its own check (the course tab order), then the tabletop ([982748dc](https://github.com/Slatebox/slatebox/commit/982748dc2aacc2da60771fa653931414ef763989))
- **credentials:** an author with no name yet issues as "Course author", not refused as "A Slatebox user" ([79bd8d41](https://github.com/Slatebox/slatebox/commit/79bd8d41136024707345defaed848c06fb54e785))
- **learn:** catalog IR review: NIST attribution word for word, real deck pre-reads, sourced step orders ([50b1e8f9](https://github.com/Slatebox/slatebox/commit/50b1e8f98e324bd9d8d1d8735dbcb5172eef5c01))
- **learn:** E1 cites the AI Act as amended in 2026; C-A1 undo tree no longer says revert changes history (review) ([984908bf](https://github.com/Slatebox/slatebox/commit/984908bff0681ef9a494e6110eed1d44be6f2007))
- **learn:** course train c11 integration: phone stations lead with the question; catalog courses meet no-callouts and the camera bar ([ba7f8ee0](https://github.com/Slatebox/slatebox/commit/ba7f8ee049e0f78bceb4fa41681e2b1d442afe39))
- **learn:** every estimate and tree reads at 12.5px at 1440 (course train c11, coordinator's design calls) ([8b783dc4](https://github.com/Slatebox/slatebox/commit/8b783dc432f1d0e89e9d8b23f0ec00e92d51c589))
- **learn:** on a phone a check group's first question rests on its phone frame, not the room its notes left ([f45bdf58](https://github.com/Slatebox/slatebox/commit/f45bdf582b53be94cf0968f39965f73a407b9d91))
- **learn:** the player puts a phone stop on the phone through phoneStep, so a desktop narrow never wins ([8e848488](https://github.com/Slatebox/slatebox/commit/8e84848899f52be4e8a1e92c0c8cd68d7ad81b1f))

## [2.10.8] - 2026-12-05

### Fixed

- **learn:** course research answers a list again (TEST v2.10.6 few_sources regression) ([097fe2ff](https://github.com/Slatebox/slatebox/commit/097fe2ff23e09e0531cbdf83f4998b13f2a73d56))
- **rooms:** chat card draws the join card; Present's plan no longer holds the room's calls ([90270e19](https://github.com/Slatebox/slatebox/commit/90270e190da0c728cfbd48f7f62097aee6d75e98))
- **start:** the start page's talk goes on by itself; Save your work with no tile goes back, not to a blank slate ([d3f317c0](https://github.com/Slatebox/slatebox/commit/d3f317c050c18a98d4840aaa18a8aab51b4f608a))
- **canvas:** "+ Add" waits for the write token after a visitor joins a board ([526e8151](https://github.com/Slatebox/slatebox/commit/526e815180edabc9ab16fd617fe7c86ba2cea62a))
- **chat:** an off-board drawing on a board slate is previewed beside the boards, not on them ([07269e9c](https://github.com/Slatebox/slatebox/commit/07269e9c887e05ccc1f5520ca649012abf9b7e88))
- **train:** learn test-run samples cover the research retry prompt ([06e444d6](https://github.com/Slatebox/slatebox/commit/06e444d60cd3607cfee8bf79fc10cb0654e5da02))

## [2.10.7] - 2026-12-05

### Fixed

- **start:** the start talk writes American English and says agent, not AI ([ad3ab60e](https://github.com/Slatebox/slatebox/commit/ad3ab60ef145da8242074c7c0418b46ad81cee4d))
- **start:** US spelling safety net on the start conversation turns ([0f1c612b](https://github.com/Slatebox/slatebox/commit/0f1c612b8b2c6f9e70dfdefac3b1dae3142f5a5f))

## [2.10.6] - 2026-12-05

### Added

- **learn:** public course drafts built to pass the quality bar (bar unchanged) ([715d02e1](https://github.com/Slatebox/slatebox/commit/715d02e1ea255d77c05c5863cd45b619c81a990b))
- **board-chat:** board and workshop chat use Ask Slatebox's intent router and cards ([f97f90e2](https://github.com/Slatebox/slatebox/commit/f97f90e20fb5c37f7255445cba515ab48bd35284))
- **start:** the start conversation changes the slate within the first exchange ([d71a72ad](https://github.com/Slatebox/slatebox/commit/d71a72adf2ed0b9fe6d15421c7f8a7e268dd323b))

### Fixed

- **board:** a card grabbed before joining joins, never pans the canvas ([7edcadc8](https://github.com/Slatebox/slatebox/commit/7edcadc89d6f1b7f89859d5166b154abcb545f6b))
- **board:** a joined visitor gets a write relay token, so cards move ([abe7be1f](https://github.com/Slatebox/slatebox/commit/abe7be1f1cec545b3af97c841e08bdda73543caf))
- **board:** hold note presses until the joined visitor's write token lands ([31e8b53b](https://github.com/Slatebox/slatebox/commit/31e8b53bafc651170ff7d7ee4c14b89e4d01ff88))
- **board:** a teammate who joins on an edit link edits live, phones included ([139d0e14](https://github.com/Slatebox/slatebox/commit/139d0e14230939172b564ffa00b183e51fdc2bb7))
- **start:** a kind they name wins over the topic's words (mind map, flowchart, org chart, timeline, Gantt, presentation, kanban, retro) ([e5297239](https://github.com/Slatebox/slatebox/commit/e5297239f4d458eb99ea7fa9a7d9a7fe6cc3e844))
- **start:** named kinds in other languages, kinds turned down in other words, and mixes (review) ([c65c3a2c](https://github.com/Slatebox/slatebox/commit/c65c3a2ccdbf2c6fea4fd591762f9fdb3f13a7f8))
- **start:** Save your work on /new goes through /signup and comes back ([d53ff56e](https://github.com/Slatebox/slatebox/commit/d53ff56ef65fdf679bfc1bf841ccbe183d0581f5))
- **chat:** a launch visitor's own ask on a board's slate is drawn, never refused ([e8fe1d5d](https://github.com/Slatebox/slatebox/commit/e8fe1d5d7197b3c5f3bb2a246287f916b43f268d))
- **places:** Send to's Connect more offers every tool not connected (Canva was cut) ([8c498703](https://github.com/Slatebox/slatebox/commit/8c4987030064a69919571c3ac6ed286396c94cfe))
- **courses:** builder layout after a resize, and AA contrast on picked interview chips ([2898baf4](https://github.com/Slatebox/slatebox/commit/2898baf440fca3ce3d42e9759e07e742efa75b83))
- **live:** notes added during a call land on free space, never over a board ([038fe408](https://github.com/Slatebox/slatebox/commit/038fe408e87c9a55379420223ce60b168e605691))
- **rooms:** a room opened before presenting shows its badge and code in Present mode ([9fbdcf12](https://github.com/Slatebox/slatebox/commit/9fbdcf12d53f6c19fc29475652434951d31ac77d))
- **board-chat:** a slate control the board reads itself stays the board's ([74e602b2](https://github.com/Slatebox/slatebox/commit/74e602b2fe9fee4c34101ab70a3c7160101b31b2))
- **board-chat:** import by chat on a board, SharePoint wording, quick reset after closing Microsoft sign-in ([23d4e55f](https://github.com/Slatebox/slatebox/commit/23d4e55fbb58de0555608072d1a5c671a4f4f685))
- **train:** learn test-run samples cover the self-review prompt; room code rotation listed as a chat gap ([a7f80ccb](https://github.com/Slatebox/slatebox/commit/a7f80ccbf72834a19588922f897bf079afc76a63))

## [2.10.5] - 2026-12-05

### Fixed

- **starters:** the agent's own example always ends in a preview ([d42a27c6](https://github.com/Slatebox/slatebox/commit/d42a27c630ec30b2c8d251686ba41f204dbc40a7))
- **boards:** a tree's line refusal says how a card goes under another ([f6399369](https://github.com/Slatebox/slatebox/commit/f63993695f14eb7af4671567b8a9adf3413eae5d))
- **rooms:** a poll revealed again redraws in place; steps find their polls; polls land on free space ([b12ae18b](https://github.com/Slatebox/slatebox/commit/b12ae18bc9175a1dedd017e9c6fd213dc3768b10))
- **present:** a plan that was too slow offers Try again ([79baf34d](https://github.com/Slatebox/slatebox/commit/79baf34d94f98bc1f5c8f4b310d543a0e119bb94))
- **rooms:** every poll a step frames is in the room panel; Try again only for a slow plan ([d4a03228](https://github.com/Slatebox/slatebox/commit/d4a03228450799965e8674491af935eca5066d57))

## [2.10.4] - 2026-12-05

### Added

- **microsoft:** import diagrams from SharePoint and OneDrive ([5fdf9fff](https://github.com/Slatebox/slatebox/commit/5fdf9fffaa668f49049c6630814ed94e3fe594f0))
- **recipes:** microsoft.file_changed and "SharePoint diagram, kept in sync" ([db89037e](https://github.com/Slatebox/slatebox/commit/db89037e1b99b7a45d3295fd35574bfa24d69433))
- **microsoft:** ship SharePoint and OneDrive dark, off until settings.connectors.microsoftImport.enabled ([7614f1ec](https://github.com/Slatebox/slatebox/commit/7614f1ecc50f147e0657daad1b85e9f75a971d8c))
- **microsoft:** SharePoint and OneDrive by chat in Ask Slatebox ([879599e5](https://github.com/Slatebox/slatebox/commit/879599e52bf77fa3f27b242e4a6a7bcc64e47aed))
- **growth:** "Run it with your team" opens a copy with Share at a team step ([606915b7](https://github.com/Slatebox/slatebox/commit/606915b71913f9a456061845c83f0366cb4bcf7a))

### Fixed

- **microsoft:** review fixes for SharePoint and OneDrive import and sync ([7b057a6d](https://github.com/Slatebox/slatebox/commit/7b057a6dc684a229e356b1e5dbc05d0ba51a86a5))
- **mcp:** honest hints for the course tools (OpenAI plugin review rescan) ([ceea57bb](https://github.com/Slatebox/slatebox/commit/ceea57bbfe6a3335ee76aa85b480ae3cb25a7476))
- **team-start:** after-copy line promises only what happens ([d28d87da](https://github.com/Slatebox/slatebox/commit/d28d87da244f2e6e4e3a38b575eaeecb4ed347ce))

## [2.10.3] - 2026-12-05

### Added

- **library:** phones open a copy of every library kind, and the funnel counts it ([d7cd1f07](https://github.com/Slatebox/slatebox/commit/d7cd1f07d06408e49c2cb9721466ef9af296b7f1))

### Fixed

- **growth:** a member's kept result asks 20 s after the build, not a minute after the reload ([2d7e1b70](https://github.com/Slatebox/slatebox/commit/2d7e1b70f5eaad6d13d34aae83a5ce7370d8acb5))
- **library:** keep LibraryItem's lint at base (no new nested ternary or bound function) ([c6a784eb](https://github.com/Slatebox/slatebox/commit/c6a784ebf4575d6c0bd701632995f013326fdf34))
- **mcp:** setup page JSON blocks wrap on phones, so the whole address shows at 390 ([24352281](https://github.com/Slatebox/slatebox/commit/24352281552cdf2b7b9b1ea419918066cd3c8651))
- **rooms:** a running presentation picks up a reveal live ([be6853e6](https://github.com/Slatebox/slatebox/commit/be6853e6c8cead2f6922767c07ccfe483683760f))

## [2.10.2] - 2026-12-05

### Added

- **growth:** Bring a teammate asks after a kept agent result, and counts when it shows ([bdc6bbc0](https://github.com/Slatebox/slatebox/commit/bdc6bbc0f34097bd781f157d963dd97685fb812a))

### Changed

- **growth:** sideLabel without a new nested ternary ([ca48852f](https://github.com/Slatebox/slatebox/commit/ca48852f90adb34bb0501bb3160ad3a37e82d96a))

### Fixed

- **rooms:** a presented poll reads as one finished slide ([1be562c0](https://github.com/Slatebox/slatebox/commit/1be562c04f8f97a34e5977e08a30cc9cfa4a839b))
- **signup:** verify-email step names the new address at once; a compact sheet on phones ([5b129ec3](https://github.com/Slatebox/slatebox/commit/5b129ec384b75b439e1b2f8a743da6f87c4c1799))
- **growth:** Keep on the agent example note, and count the example preview ([2feaf0ec](https://github.com/Slatebox/slatebox/commit/2feaf0ec53907ad312d09be6414c74f68689b5ff))

## [2.10.1] - 2026-12-05

### Added

- **mcp:** a browser opening /mcp or /mcp/apps gets a setup page ([348b2ada](https://github.com/Slatebox/slatebox/commit/348b2ada1957ff09d49cdbef20eeb0f625d44634))

### Fixed

- **start:** a proposed plan leads with Build it; the agent's question follows as optional ([db589d1c](https://github.com/Slatebox/slatebox/commit/db589d1ca31332e935544c73b85b4ded6416bf3d))
- **chat:** a drawing or notes asked on a board's slate is drawn beside it, not refused ([0770dcb1](https://github.com/Slatebox/slatebox/commit/0770dcb1a9490783724df5823c5577b719c1f95a))
- **slatebox:** install the signed 2.9.1 image, not 2.2.1 ([4a0ef646](https://github.com/Slatebox/slatebox/commit/4a0ef646e851b7f0f38ec745f280a78a65d45c7a))

## [2.10.0] - 2026-12-05

### Highlights

- A slate opens with its diagram fitted clear of each docked panel, not squeezed into a corner, and Fit to screen does the same.
- A link can open a new slate with Listen to a call ready, on a wide screen.
- Ask Slatebox understands "take notes on my Zoom call", "transcribe my meeting" and similar asks and opens the Live card; "join the call" still starts a huddle.

### Added

- **growth:** count Live ways in, open Live from a link, more chat words (growth tick 46) ([009fa745](https://github.com/Slatebox/slatebox/commit/009fa74593931ebe891a2002f218df88367b3643))

### Fixed

- **canvas:** fit clear of each docked panel, never one merged box ([1bd6a47b](https://github.com/Slatebox/slatebox/commit/1bd6a47b790dcbb87c8519ba01c9916481a3c306))

## [2.9.1] - 2026-12-04

### Fixed

- **learn:** an era check question is said once, by its heading (r2 walk i) ([0fe2ec7f](https://github.com/Slatebox/slatebox/commit/0fe2ec7fdf3e854194bc9b4f14b98bc58d6df246))
- **learn:** the course player says where the learner really is (TEST walk, round 2) ([e6f10aad](https://github.com/Slatebox/slatebox/commit/e6f10aadb55a24c5efaa2c0044c2728008195b1b))
- **learn:** Next opens the moment an answer is graded; a group question is named once (r2-fix review) ([7c140d5e](https://github.com/Slatebox/slatebox/commit/7c140d5e233114ffd210053add1b4676f211fa28))
- **visibility:** Gemini on gemini-3.6-flash, models read from <data>/.env ([9e168ddf](https://github.com/Slatebox/slatebox/commit/9e168ddf2d9aea360998e3dd5c4bd1a2aeb384ac))

## [2.9.0] - 2026-12-04

### Highlights

- A guest who changes their own slate is offered a way to save it right after that first change, not minutes later.
- After sign-up, Slatebox asks once how you heard about it, and only after the cookie notice is answered.
- A brief in a start link opens Ask Slatebox with the brief already sent.
- Sharing follows one rule everywhere: students cannot invite by email or publish decks.
- A guest can delete their own slate again, and the comments drawer resolves and removes comments.

### Added

- **growth:** save card right after a guest's first own change; count every showing ([2f7a1b60](https://github.com/Slatebox/slatebox/commit/2f7a1b609909169b8c3a8e8df1fb9a5159ff5d0f))
- **growth:** ask once after sign-up how someone heard about Slatebox ([3f1e550d](https://github.com/Slatebox/slatebox/commit/3f1e550d9e5058fe8d332b5dbf41771c736169a8))
- **start:** a #brief in plain words opens Ask Slatebox with the brief already sent ([f51238f7](https://github.com/Slatebox/slatebox/commit/f51238f71d4f781052bb0afb6930d1e9040bb060))

### Fixed

- **sharing:** one sharing rule; students cannot invite by email ([de563e4d](https://github.com/Slatebox/slatebox/commit/de563e4d0671464874a1dba28b66516aacb95e1a))
- **comments:** drawer resolves and removes through the registry actions ([60620128](https://github.com/Slatebox/slatebox/commit/60620128e0fd09ae5f79970c38e95c4139bd7a28))
- **parity:** one delete door, no shared method names, room access by the slate rule ([03bbeaa3](https://github.com/Slatebox/slatebox/commit/03bbeaa34ffcf0aa5d8196953b87ee45b5b4c19b))
- **parity:** wave-1 review: students publish no decks, one published-deck rule everywhere, delete refusals shown ([cb72fa34](https://github.com/Slatebox/slatebox/commit/cb72fa34b8d332c69ba4e1413b63168821e30c45))
- **sharing:** the one sharing rule at the student gaps the wave-1 review found ([a3435dbd](https://github.com/Slatebox/slatebox/commit/a3435dbd1e57b9d27a12d86d4bc5124678fabaeb))
- **slates:** a guest deletes its own slate again (parity wave-1 regression) ([14e2a101](https://github.com/Slatebox/slatebox/commit/14e2a1015dc706e0f1cce51d320f14dbb1ff3366))
- **growth:** our own probes are recorded from automated browsers too ([6b9dc009](https://github.com/Slatebox/slatebox/commit/6b9dc009c7ec5abcab0c600dc3b2bea7abda6ddb))
- **growth:** crawlers that run the page make no guest copy; count a person's first input ([ab74ac34](https://github.com/Slatebox/slatebox/commit/ab74ac34213699008a3a08c4cd737f94d122ab4a))
- **growth:** the found-us card waits for the cookie notice to be answered ([05a395b8](https://github.com/Slatebox/slatebox/commit/05a395b887e1bff43c02b8b467ee6dae92acf91a))
- **growth-train:** integrate t43 + t44 with the side-step and phone-made-slate guards ([4bd864e8](https://github.com/Slatebox/slatebox/commit/4bd864e8272313d881769f69c2b92fec6c72d0ff))

## [2.8.0] - 2026-12-04

### Highlights

- Course boards use the engine's learn mode, sized to read at each stop.
- A tree board is as tall as it needs to be and wide enough for its answer.
- Timelines, estimates and spectrums draw on a plain slate too, not only in a course.
- Each question of a multi-question check is recorded as its own answer.

### Added

- **learn:** course boards in the engine's learn mode, sized to read at the stop ([ca7dfbd3](https://github.com/Slatebox/slatebox/commit/ca7dfbd37ebf33c05184934748fc453f4b92f6fd))

### Fixed

- **learn:** a tree station is as tall as the lesson kit draws it, and wide enough for its answer ([4c18a2c4](https://github.com/Slatebox/slatebox/commit/4c18a2c4a5939512ca585e64fa79ef239712a28f))
- **learn:** learn.respond takes a multi-question check's sub-question id (stepId~q2) exactly as the compiler names it ([11f8c2c6](https://github.com/Slatebox/slatebox/commit/11f8c2c6ce406dae4bfcccf54ebf68b39216c3c9))
- **boards:** a timeline, an estimate or a spectrum draws on a plain slate (the live canvas and the still renderer fetch the axis kit) ([eae72f4e](https://github.com/Slatebox/slatebox/commit/eae72f4edf0d47399d9acb0528b2c150a0f82a51))

## [2.7.0] - 2026-12-04

### Highlights

- Courses gain new boards to answer: put events on a timeline, make an estimate, place an answer on a spectrum, rank items, build a tree, fill a pipeline and answer a group of checks.
- Each course varies its boards by idea, and each board celebrates what it teaches when you get it right.
- Two library courses were rebuilt with the new boards, Security awareness among them.
- Answers are graded on the server, and a class sees its tallies.
- Every new board can be answered by keyboard in the course player, and Try again hides the earlier answer.

### Added

- **learn:** round 2 course scripts and stations: timeline, estimate, spectrum, rank, tree, pipeline, check groups (A2+A3) ([4b438ff5](https://github.com/Slatebox/slatebox/commit/4b438ff5452d823c2a976feb764154da9bb86563))
- **learn:** every course varies its interactions by concept (round 2 A5: variety gate, FIT, prompts) ([47eb23a7](https://github.com/Slatebox/slatebox/commit/47eb23a7e6ef4a0267a8817599194787fcd40aa4))
- **learn:** each round 2 interaction celebrates what it teaches (round 2 A4: delight per kind) ([5bcb683b](https://github.com/Slatebox/slatebox/commit/5bcb683b44c9cf4d48cc6341bdd00b841109972c))
- **learn:** server answers, grading and class tallies for round 2 smart components (A1) ([287e3639](https://github.com/Slatebox/slatebox/commit/287e3639a937c63768c65a109de18bf672aa1e90))
- **learn:** rework the AI course and write Security awareness its first script with round 2 interactions ([bbbf744e](https://github.com/Slatebox/slatebox/commit/bbbf744eff244ed711769bc7e7d330916bbf178a))
- **learn:** the course player answers round 2 boards; TEST and previews seed the reworked courses ([72865487](https://github.com/Slatebox/slatebox/commit/72865487293d944e84e717b27c6531f786301b59))

### Fixed

- **learn:** a pipeline station's tray says nothing of its slots ([3200f4e3](https://github.com/Slatebox/slatebox/commit/3200f4e33468973043b8e769fa80456c1043093c))
- **learn:** round 2 delight review: no class order below three, reveal only a finished ranking, beats stop on move ([5d233bb8](https://github.com/Slatebox/slatebox/commit/5d233bb89ed1b85c58678896d7d9e367ba7c4d82))
- **learn:** hold a check group board's truth until the group passes; mix a graded ranking's tray (A1 review) ([ffdb9cba](https://github.com/Slatebox/slatebox/commit/ffdb9cba2c6d131445712fd46d2ee6d728b52e8a))
- **learn:** write the reworked steps in the compiler's shapes (months as YYYY-MM, tree ids, decoys as pieces with no slot) ([b712cbbb](https://github.com/Slatebox/slatebox/commit/b712cbbb9ff77d877f306f0722586245df7e252d))
- **learn:** month chips as whole months (a number both the compiler and the quality gate read) ([2fca580b](https://github.com/Slatebox/slatebox/commit/2fca580b1e33de013a283b4236e30f4614ddbb29))
- **learn:** the reworked courses play end to end on the server; both stay at their walked versions on production ([3694f44d](https://github.com/Slatebox/slatebox/commit/3694f44d2ea058b72b628960bedb67c37a9afb8b))
- **learn:** course rework review: new ids for changed kinds, trays never in answer order, a real social engineering tree, previews wait for the player ([6e5cd8b3](https://github.com/Slatebox/slatebox/commit/6e5cd8b30a11cf3b3d327855007d610a47d7a38a))
- **learn:** a whole-number estimate can be answered exactly (Security password length) ([e78937e0](https://github.com/Slatebox/slatebox/commit/e78937e07b02663dcde0aaeb610fe58b3d8121c2))
- **boards:** load the rulebook for a ranking without rules on the canvas ([25071e35](https://github.com/Slatebox/slatebox/commit/25071e35b75d4330a625417ad005ee1cdb68bb22))
- **learn:** every round 2 board, and the reflections, answer by keyboard in the course player; Try again hides the old truth ([78274943](https://github.com/Slatebox/slatebox/commit/7827494331f221281718bf52d94838ea7ef356d6))

## [2.6.0] - 2026-12-04

### Highlights

- The Export dialog is cleaner, with Download and Send to in two lists.
- The public course builder reaches Publish.
- An agent that deletes a slate says it goes to the trash for 30 days, and the agent tools for invites and comments describe what they do in plain words.
- A certificate link that does not exist opens a page that says the certificate was not found.

### Added

- **growth:** course funnel steps (course-start, course-finish, certificate-issued) ([fb58bdfd](https://github.com/Slatebox/slatebox/commit/fb58bdfdd9c82d8ca8cde78ff28cea775fe02ed0))
- **visibility:** daily AEO + SEO scoreboard with history ([3330036a](https://github.com/Slatebox/slatebox/commit/3330036aca0afbd22973582792fa8bbc7aca1cb3))
- **export:** a cleaner Export dialog, Download and Send to in two lists ([0b626745](https://github.com/Slatebox/slatebox/commit/0b626745c6d178359a63073a22976a66378c4b4b))

### Changed

- **deps:** svgo 4 is not resolvable in the Meteor server bundle (Cannot find module svgo at boot) ([aa1d09f2](https://github.com/Slatebox/slatebox/commit/aa1d09f25aab6d7531b9c79378f1d9ff5ef94d85))

### Fixed

- **verify:** a missing certificate gets a not-found page that names certificates, not only signed-off versions ([c7d222c8](https://github.com/Slatebox/slatebox/commit/c7d222c8ba039095b9102f2c10b93043394f144a))
- **learn:** keep the enrollments wiring order the publish test pins (funnel before presentations) ([d0901384](https://github.com/Slatebox/slatebox/commit/d0901384edb157bda43de71c7cad39a6a34b5e57))
- **courses:** public course builder can reach Publish ([ef1665b2](https://github.com/Slatebox/slatebox/commit/ef1665b2ac3964213a8ef0656f2a694c6052df48))
- **live:** the free try is off by default (tryMinutes 0) until the owner decides pricing ([61237d35](https://github.com/Slatebox/slatebox/commit/61237d352386e8a699a3384dee502376e94f029b))
- **mcp:** honest hints for create_slate_invite and add_comment (OpenAI plugin review) ([d878d1fc](https://github.com/Slatebox/slatebox/commit/d878d1fcd90bcc3cad5e7e916a1c1411b5b92194))
- **mcp:** delete_slate says it goes to the 30-day trash; protect_slate_invite is destructive (an end date or password takes access away) ([1aeb8f76](https://github.com/Slatebox/slatebox/commit/1aeb8f7666a1c71d71d4ebadc37090e81d6560f2))
- **visibility:** room for direct labels at line ends ([d5a53a46](https://github.com/Slatebox/slatebox/commit/d5a53a464d55a66313b46f1dcb8c27a46e1e4d9f))
- **visibility:** judge whole brand answers, separate cited from retrieved, pin the panel ([61970150](https://github.com/Slatebox/slatebox/commit/61970150a2c87420da9c35156da6508323882a9a))
- **visibility:** --help prints usage and exits; an unknown flag is refused, not run ([e3a28f47](https://github.com/Slatebox/slatebox/commit/e3a28f47d57623ee955872bb6d8f903794705761))

## [2.5.0] - 2026-12-04

### Highlights

- Ask Slatebox does by plain words what the menus do: share, present, export, download, import, open a room, start a huddle and run a workshop's controls, each with the card it needs.
- Ask to connect an app and Ask Slatebox shows a Connect card for it.
- Agents that connect over MCP find Slatebox's server card at /.well-known/mcp, and describe gives a short index of areas, with full detail when asked.
- A course check with several questions turns them one at a time, holds Submit until each is answered and starts over on Try again.

### Added

- **mcp:** describe answers with a short index of areas; area, q or methods give full types ([6a5e450d](https://github.com/Slatebox/slatebox/commit/6a5e450dc3b88fdf75275f45b2805e4bcacd4483))
- **ask:** chat intent router, Connect cards and get_connect_link (conversational parity 1/6) ([9ae5375f](https://github.com/Slatebox/slatebox/commit/9ae5375ff6100697197e2e5806211a844bf20aac))
- **conv-u3:** export, download and Save to in Ask Slatebox ("export to Canva") ([6339e67d](https://github.com/Slatebox/slatebox/commit/6339e67d016b9465324a573843fe35f5a3eb812a))
- **chat:** import pickers in Ask Slatebox (conversational parity U2, integrated) ([0d3a1091](https://github.com/Slatebox/slatebox/commit/0d3a1091eef4dbb1ba45116ba5e63ee0e1598569))
- **ask:** share, present, rooms, Live and huddle by plain words (conversational parity U4, integrated) ([a9456952](https://github.com/Slatebox/slatebox/commit/a9456952b86747ea455c152a759b81dd9fcb2a70))
- **ask:** facilitation and slate controls in Ask Slatebox (conversational parity U5, integrated) ([156631ff](https://github.com/Slatebox/slatebox/commit/156631ff7160cd33f372f0346853111e50c3ede0))
- **agents:** advertise the full agent surface and guard conversational parity (U6, integrated) ([49be6c89](https://github.com/Slatebox/slatebox/commit/49be6c89a4cee9b60f9594a0f9f60a1f423d6073))

### Fixed

- **mcp:** /.well-known/mcp/server-card.json answers (discovery at /.well-known/mcp was 404ing every path below it) ([dc65f87c](https://github.com/Slatebox/slatebox/commit/dc65f87c9f26df9e6ef2dab54b3e4ba9b674a707))
- **learn:** era check of several questions turns, gates Submit, resets on Try again (P0) ([f022a8f9](https://github.com/Slatebox/slatebox/commit/f022a8f92b801b442942ff984d40cd3cc66db448))
- **learn:** the strip names every question left, a one-question check too (no nested ternary) ([223b957e](https://github.com/Slatebox/slatebox/commit/223b957ee01318e55b59e2afe93e187007f6cbc9))
- **oauth:** /mcp?tools= has its own protected resource metadata naming that exact address ([06138162](https://github.com/Slatebox/slatebox/commit/0613816281e19e1c34eca3ed63f902f3d331808d))
- **ci:** npm publish workflows get the engine, can re-run a tag, and alert on failure ([ee4d715a](https://github.com/Slatebox/slatebox/commit/ee4d715a92c92c8b95c34884ef9768fbb59ef828))
- **ask:** review of conversational parity 1/6 (phrasings, Google popup, no dead Invite) ([e33a3c99](https://github.com/Slatebox/slatebox/commit/e33a3c99c6ed3a465736ed89199346749789964a))
- **conv-u3:** Save to words review: tools by name, no stolen drawing asks, more ways to ask ([d3ce7fe0](https://github.com/Slatebox/slatebox/commit/d3ce7fe04616de53cccc8782f315a5e73db6ea53))
- **agents:** conversational parity on describe-by-area: one instruction set each within 1,000 characters, purposes for the brand, evidence, huddle and signoffs areas, describe --area and --served together ([835b1653](https://github.com/Slatebox/slatebox/commit/835b1653eeb644111ed67463c934a228cde8ba1d))

## [2.4.0] - 2026-12-04

### Highlights

- **Agents load Slatebox in a fraction of the context.** The MCP endpoint (`/mcp`) now lists `exec`, `describe` and about ten core tools by default, about 7,000 tokens instead of about 103,000 for every tool. Agents can still do everything: `exec` reaches every method, `describe` lists them, and every tool still answers by name. `/mcp?tools=all` lists every tool for a connection; a self-hosted server picks its default with `SLATEBOX_MCP_TYPED_TOOLS=core|all|off`. The server card says which list it serves. The directory endpoint `/mcp/apps` is unchanged.

### Added

- **learn:** the AI 2010-2026 course ships on production; Security awareness stays held ([a7d3444f](https://github.com/Slatebox/slatebox/commit/a7d3444fcdee5afb11aed929580382579c0971f7))
- **learn:** Security awareness ships too: it passed a full walk to a claimed badge on TEST ([12f1e481](https://github.com/Slatebox/slatebox/commit/12f1e481fed7e10f2c0377d082fec411f45860f3))
- **live:** "Turn a call into a slate" on the start page opens Listen to a call ([23ba90b1](https://github.com/Slatebox/slatebox/commit/23ba90b12c213e2f570b7ab6962877bf01dcb9f0))
- **mcp:** exec-first tool list, core typed tools by default ([0ea6d70f](https://github.com/Slatebox/slatebox/commit/0ea6d70fc6154b0c20fb7c128c90c8be41f1447e))

### Fixed

- **learn:** course polish review: boards centered on their plates, a full-width check band, no stray focus ring ([8b33e1f8](https://github.com/Slatebox/slatebox/commit/8b33e1f83e0a0db7e14e19b9ee064f4a5b4e84fa))
- **learn:** a walked course earns its badge: lesson time adds up on the server, the player keeps the stop open ([1ff9fe23](https://github.com/Slatebox/slatebox/commit/1ff9fe233db1016b769bf4cc04c3a1360710df3b))
- **course-player:** no stale Back pill after reload; each stop frames only itself ([ddce29f1](https://github.com/Slatebox/slatebox/commit/ddce29f16f602435c954592dd9be9a270036555d))
- **course-player:** a saved reflection says so ("Your answer, saved") ([b1eda0a6](https://github.com/Slatebox/slatebox/commit/b1eda0a6aa6fa7465409af6ca9a89d4b2e067f18))
- **course-player:** the learn matte hides neighbor stops instead of dimming them ([e7a43720](https://github.com/Slatebox/slatebox/commit/e7a437209e72ebc8612c1af3fc307fbe07fef5d9))
- **canva:** Save to Canva carries the slate's lines ([240d0def](https://github.com/Slatebox/slatebox/commit/240d0def7e5fb8c459457deade81b769e66b8cdf))
- **courses:** web search on Meta Muse (course research on Ember finds real sources) ([ef21fe15](https://github.com/Slatebox/slatebox/commit/ef21fe1514e2baa0b474ce57fe40b6bdcef0e3c8))
- **mcp:** the registry refuses a tool with a view (ui) that is not core ([998bdb9f](https://github.com/Slatebox/slatebox/commit/998bdb9f12b3b6abbf0782046e958a2e9d832c35))

## [2.3.0] - 2026-12-04

### Highlights

- **No more install offer:** Slatebox no longer asks you to install it. Recent slates open offline and
  the app starts fast in a normal browser tab. Installing stays possible but quiet: **Install app** in
  Help and support, only when your browser can install it.
- **Integrations opens on everything you can connect.** With nothing connected yet, /integrations
  opens on **Browse all**, so every tool's name (Gamma too) is on the page as it opens. **Connected**
  now lists **More to connect** under what you connected, **Agents** lists the agents you have not
  connected yet with **Connect**, and the page opens on the tab you picked last.
- **Notifications:** "Mark all as read" is in the list's header, beside the unread count, so it is
  always in view. Server alerts that repeat (the same problem within a day) update one notification
  with a count instead of adding another. Admin > Unlinked subscriptions lists paid subscriptions
  with no account or team, with Open in Stripe, Cancel and refund, and Mark handled; the alert links
  there and keeps the ids out of its headline.
- **Connection notice tells the truth:** "You are offline" shows only when your browser has no network.
  When the server restarts (every deploy), nothing shows for the first 5 seconds, then a small
  "Reconnecting…" that clears itself. If nothing answers at all, it says "Can't reach Slatebox". After a
  notice, "All changes saved" confirms that your waiting edits went through, and a save that failed says
  so with Retry. The servers now finish a deploy gently: they keep serving until they are out of rotation,
  then hand their connections over a few at a time, so reconnects succeed on the first try. While a
  server is away the page tries every second for the first ten seconds, so a short restart is never seen.
- **Gamma:** turn a slate into a Gamma deck, doc or webpage. Gamma is back in the Integrations
  gallery (Design) on Slatebox Cloud, one click to connect. Ask "@Gamma turn this slate into a deck":
  one card sends the text of the notes Gamma may see (the selected ones when you selected some), and
  once you approve, the link lands on the slate as Gamma's note when Gamma is done. An agent's chip now
  has **It may see**, so its inviter can change what it sees on a slate after inviting it.
- **whiteboard photos come in as sticky notes:** a photo of a whiteboard, wall or flip chart (from
  Ask Slatebox, the + menu's import, a new slate, the phone, or the MCP tool, exec and the API) is
  drawn with every note as the + menu's Sticky Note: one size, as big as the photo drew them (larger
  when their columns have room), words centered and as large as a marker writes them (about a sixth
  of the sticky), the post-it shadow, in the vivid sticky color the
  photo shows (yellow, orange, pink, purple, blue or green; yellow when it is not clear). Arrows stay
  lines with their words, going around a note in their way; the columns and areas drawn around notes
  stay frames with their heading large at the top; the board's title and headings written on it are
  words sized from the stickies, the title the largest. A screenshot of a diagram keeps its shapes.
- **sticky notes by default:** where nothing names a look, Slatebox draws the sticky/card look the
  website shows. A new note on a slate with no house style is a sticky note (Lemon paper, dark words,
  Manrope, the post-it shadow). A smart board's cards, a drawn brief's steps and a Mermaid
  flowchart's steps are cards (their fill, a 2px edge in a deeper shade, a soft shadow); a Mermaid
  mind map's ideas are sticky notes. Your own colours and fonts, your organisation's preset and a
  slate's last note still win, in an import too (its type and shadow as well as its colours). Slates
  made before 1 December 2026 keep their boards' look, their pictures in My slates too; a board added
  to such a slate matches the boards already on it. A card's edge stands at least 3:1 off its paper.
  On a large board the shadows rest while you pan or zoom, so moving stays smooth.
- **sharing safety:** a password and an end date on a slate's unlisted invitation link (Share › Unlisted ›
  Link safety), and a trash: Delete keeps a slate 30 days, restorable with its sharing and comments, then
  deletes it for good. Free for everyone. Agents use the same actions (`protect_slate_invite`, `list_trash`,
  `restore_slate`, `delete_slate_for_good`). See [docs/sharing-safety.md](docs/sharing-safety.md).
- **signed-off versions:** Mark as reviewed (slate menu) signs off the slate as it is saved now: the
  version is frozen and kept for at least 24 months, with the reviewer, the date, a required review
  note, source links and commits, and the SHA-256 of its canonical JSON. Records are chained, written
  to the activity log as `diagram.attested`, and flagged when someone reviews their own change. Each
  has a public check page (`/verify/<id>`) that checks a file in the browser, and an evidence bundle
  (PDF, PNG and JSON drawn by the server, review history, README). Versions lists them for everyone
  who can open the slate; a slate made by Import a diagram can be marked as reviewed as it is made.
  Free for everyone, on Slatebox Cloud and self-hosted. Self-hosters set `SLATEBOX_REVIEW_RETENTION_DAYS` (730 or more, or 0). See
  [docs/signed-off-versions.md](docs/signed-off-versions.md).
- **import a diagram:** bring a diagram from another tool into Slatebox as notes, lines and frames
  you can edit, where its shapes were drawn: draw.io (also compressed, `.drawio.svg` and
  `.drawio.png`), Visio (`.vsdx`), Lucidchart (`.vsdx` or CSV), Excalidraw (a file or a share
  link), tldraw, Graphviz, PlantUML, Mermaid, XMind, FreeMind, OPML and Markdown outlines. Colors,
  labels, arrows, dashes and frames come along; pictures are left out and named. Drop a file on
  **Import a diagram** in the slate menu, the + menu or the start page, onto the open slate or a
  new one; agents call `slates.importDiagram` (the `import_diagram` tool). Import from Miro
  connects in one click wherever the server has the Miro app, which an admin adds once in
  Admin › AI control › Integration apps.

### Added

- **installs:** opt-in install registration (installer, Cloud, Admin › Registration) ([36c4d518](https://github.com/Slatebox/slatebox/commit/36c4d518b12af8774344494e5fcf376bd869a28a))
- **mcp:** show_slate draws the slate inside the conversation (MCP Apps view) ([7707b654](https://github.com/Slatebox/slatebox/commit/7707b654ab19bd1bd1bfbd171343f45de4bd6127))
- **versions:** signed-off diagram versions, free on every plan ([f53ad866](https://github.com/Slatebox/slatebox/commit/f53ad866a20905b97d2e551d9b8f03cb920a4d37))
- **recipes:** recipes built from words: the spec, one engine that runs it, and recipes.draft ([eb02cdfc](https://github.com/Slatebox/slatebox/commit/eb02cdfc092e68d074005f77414a66c7af0e56a2))
- **library:** bank recipes in the library, and who sees any item (just me, my team, everyone) ([674ca1d2](https://github.com/Slatebox/slatebox/commit/674ca1d2d922c04b939497b978a1ecfeef7761b4))
- **recipes:** build your own recipe in the app: describe it, check its card, try it, turn it on, share it ([1be9ed21](https://github.com/Slatebox/slatebox/commit/1be9ed219b9896b29105971f1c7363b574e55664))
- **import:** import diagrams from draw.io, Visio, Lucidchart, Excalidraw, tldraw, Graphviz, PlantUML, XMind, FreeMind, OPML and Miro as native notes ([39c7f1dd](https://github.com/Slatebox/slatebox/commit/39c7f1ddddebb34abd89318ac8a1b87181fa6361))
- **import:** pictures in imported diagrams come in as photo notes ([871dbe14](https://github.com/Slatebox/slatebox/commit/871dbe14f0ecba466ddf87105e1ff15dbe04dfae))
- **vanta:** send signed-off diagram versions into a Vanta document ([1e364010](https://github.com/Slatebox/slatebox/commit/1e364010a084119257e8c284bf13733881e203af))
- **miro:** Import from Miro keeps Miro's Developer Terms ([a5d3f13e](https://github.com/Slatebox/slatebox/commit/a5d3f13e6559a90621878da176a5d6a3e7eb03d5))
- **feedback:** Send feedback in every Slatebox, Admin > Feedback, and Cloud's intake for self-hosted installs ([3b802346](https://github.com/Slatebox/slatebox/commit/3b8023462568dcfa00c82c18db05f146b973e9a1))
- **oauth:** Make signs in to Slatebox as slatebox-make; Make app webhook per recipe ([01eda338](https://github.com/Slatebox/slatebox/commit/01eda338539d6c28f2b4819c938ec0e6d3c3ac98))
- **evidence:** send signed-off versions to every compliance tool with an upload API ([f4d0e357](https://github.com/Slatebox/slatebox/commit/f4d0e3574ce7ba43ecde2160b2bb13b75d8c600a))
- **mcp:** serve ChatGPT's domain check at /.well-known/openai-apps-challenge ([9791a0f3](https://github.com/Slatebox/slatebox/commit/9791a0f39445ce03295afba3b33764b9e312083c))
- **recipes:** living architecture ready for a first customer ([14059c20](https://github.com/Slatebox/slatebox/commit/14059c20557d2a584bcb59b87f9d92c78fd2cfc0))
- **selfhost:** Do more sheet with two paths, lead reasons and contextual hints ([be7c6685](https://github.com/Slatebox/slatebox/commit/be7c66850d3294835f6bacbda6f3be5a81a56542))
- **cloud-connect:** Slatebox Cloud Connect phase 1, dark behind flags ([f3a17ee1](https://github.com/Slatebox/slatebox/commit/f3a17ee182aad12ae8db6ef51e72f02bf0b7e5ee))
- **ask-slatebox:** @ picker lists your agents as you type ([d6309623](https://github.com/Slatebox/slatebox/commit/d63096237e27d31670cf570b8552d0853f864cef))
- **selfhost:** Do more sheet on by default; selfhostDoMore false switches it off ([416f2437](https://github.com/Slatebox/slatebox/commit/416f2437cd13371632c2d46ceb47d79d25bb70bb))
- **mcp:** directory profile at /mcp/apps, honest tool hints, lean results ([f4fb2ce5](https://github.com/Slatebox/slatebox/commit/f4fb2ce527e5e2f86d91198ceb805f9da31963cc))
- **live:** invite Slatebox to a Zoom meeting, sign in inside Zoom, and a pilot before Zoom approves ([6ff95fd4](https://github.com/Slatebox/slatebox/commit/6ff95fd43b499153ac1c2acd8d781ce08f1b14d9))
- **growth:** accounts keep their first touch; our own probes are marked ([3721f7da](https://github.com/Slatebox/slatebox/commit/3721f7da62f014f407f69d12d972f450b8b6012a))
- **recipes:** one install wizard for every recipe (/recipes/install/:key) ([ba922e69](https://github.com/Slatebox/slatebox/commit/ba922e691f33513b01f98c906cc54e249b9c7028))
- **guest:** the keep-this-slate nudge reaches guests who only look ([57ffe2c7](https://github.com/Slatebox/slatebox/commit/57ffe2c7778485c6a6aaa535a49d9ec2c3c0d244))
- **growth:** agent starters on a guest's filled slate, one click to run ([80575207](https://github.com/Slatebox/slatebox/commit/80575207f5edff733d5ecc85ad675a8414ab255d))
- **architecture:** draw each part by its role, with its shape and a Noun Project icon ([a550bf0b](https://github.com/Slatebox/slatebox/commit/a550bf0bc6b83168e63acb96dd48008bad8cdabf))
- **integrations:** a logo or a monogram tile for every vendor Slatebox names ([61a4736d](https://github.com/Slatebox/slatebox/commit/61a4736dbe981337ccc8258ea9b19828f24a6b18))
- **projects:** folders six deep, counts, sorted lists, moving many slates and a person's view, through the action contract ([8fea482b](https://github.com/Slatebox/slatebox/commit/8fea482b6e467ca1ce8f67c4f6e5650f9ff177fc))
- **projects:** the folder tree, crumbs everywhere, Grid/List/Large and sort, selecting and dragging slates, Move to…, and Auto-organize with the agent ([b3a8de8c](https://github.com/Slatebox/slatebox/commit/b3a8de8c94be81c4695f6bed96dbb5148539f234))
- **architecture:** Living architecture keeps its slates in a folder tree that mirrors each repository ([f59c6c84](https://github.com/Slatebox/slatebox/commit/f59c6c84d2aed5b8baa92650ddb8e690df386cd0))
- **agents:** build a custom smart component from plain words (smartComponents.draft) ([d3a2046c](https://github.com/Slatebox/slatebox/commit/d3a2046cf6a8165671be901bfe91d380fc56d2ad))
- **agents:** the npm MCP server and CLI reach everything the server serves ([410b1d72](https://github.com/Slatebox/slatebox/commit/410b1d7224e85f6adbd305fb07ba8d7d28ff72f1))
- **agents:** Miro import and the vendors' status reach agents; no dead agent principal ([f9c0e792](https://github.com/Slatebox/slatebox/commit/f9c0e792fe2e26fa08406beae8bef87648666e0f))
- **agents:** Slatebox Live for agents: status, minutes, calls, transcripts, Zoom meeting import ([04b1d47c](https://github.com/Slatebox/slatebox/commit/04b1d47c801b843b68f115637a513d7223288d33))
- **agents:** agents read signed-off versions (attestations.list, attestations.get) ([7c202aec](https://github.com/Slatebox/slatebox/commit/7c202aecba3f9a27ce25c4b79a7aa334b62ee0a4))
- **agents:** change a smart component in plain words (smartComponents.refine) ([4454a873](https://github.com/Slatebox/slatebox/commit/4454a873031767fbffe1fab0f38e2b48a6c2a2b1))
- **agents:** pause or resume all my recipes, and read my team's recipes switch ([15d9c8d2](https://github.com/Slatebox/slatebox/commit/15d9c8d22e5ee0d66d20beede6cf6a8b2288401a))
- **agents:** the free agent allowance left today on account.get ([e102eb8c](https://github.com/Slatebox/slatebox/commit/e102eb8cf2faa0773be828951c4e9ec56a1d828e))
- **agents:** a slate's recent versions for agents: list, read, restore (versions.*) ([25befa72](https://github.com/Slatebox/slatebox/commit/25befa7260089c598008f16ce4664d7085e53826))
- **agents:** an agent changes a slate's settings (PATCH /slates/{shareId}/settings, update_slate_settings) ([66ba605c](https://github.com/Slatebox/slatebox/commit/66ba605cfca41746b4575078e88233291ca81a0d))
- **agents:** an agent presents a slate live (presentations.live.start, move, end, get) ([f83a985b](https://github.com/Slatebox/slatebox/commit/f83a985bf8a7c99d19a1bfba8545ff6eb5fb1883))
- **projects:** every folder reachable while dragging; no "Move slates here" ([31c22313](https://github.com/Slatebox/slatebox/commit/31c22313ce25c156d7a0749d73c228479d5d9069))
- **projects:** plain where to drag and where to drop; tree is the one folder view; one toolbar row ([d3ce943a](https://github.com/Slatebox/slatebox/commit/d3ce943a6c9ca2321c1ac6af652601d50947c973))
- **mermaid:** read class, state, ER, C4, architecture, kanban and quadrant charts; write class, state and ER ([67084122](https://github.com/Slatebox/slatebox/commit/6708412265ea159d347752788e8b73de6257e52e))
- **embeds:** oEmbed for public and unlisted slates and published presentations ([eb33805e](https://github.com/Slatebox/slatebox/commit/eb33805e0afe573fb1af27fc0cbff96f5c75cd5b))
- **funnel:** one-click next step past the free allowance, for people and their agents; offers counted by door ([692c3b0f](https://github.com/Slatebox/slatebox/commit/692c3b0f3793524648a4a4e2953c86925af2345c))
- **recipes:** a plain "Kept up to date" panel, and Stop updating where the notes are ([7b308e2f](https://github.com/Slatebox/slatebox/commit/7b308e2f6d1c664f9accaf874c8427135fc4dcc0))
- **notes:** the sticky/card look is the default note look (canvas notes, board cards, drawn steps, Mermaid) ([dee56554](https://github.com/Slatebox/slatebox/commit/dee56554d784f1ad36bb08c7d8637103f8f58ef1))
- **import:** picture or document to diagram, with the agent's plan first ([61476991](https://github.com/Slatebox/slatebox/commit/61476991ae4cc39c6a555068f69eb4199cc3be69))
- **governance:** team agent policy — agent switches, allowed outside agents, read-only tokens, providers, blocked phrases ([075147e2](https://github.com/Slatebox/slatebox/commit/075147e2d37aea2e1d4f1aad104575f95d9a65ba))
- **voting:** dot voting and a shared timer on every slate, through the one action contract ([7108ee0c](https://github.com/Slatebox/slatebox/commit/7108ee0c84a0b6e530f3282e095860e9a3c964e2))
- **voting:** the voting bar on the canvas, and Vote and timer in the slate menu ([02a354ac](https://github.com/Slatebox/slatebox/commit/02a354ac4a030294a91dd7c5a8e628af0032c79e))
- **export:** slate PDF (one page or tiled, Letter/A4), PNG 1x/2x/4x, presentation PDF; export_slate and export_presentation for agents ([dd5754e0](https://github.com/Slatebox/slatebox/commit/dd5754e0415077625c0f4f288c4a2b52aab17b3d))
- **sharing:** a password and an end date on a slate's link, and a 30-day trash (free) ([41560c13](https://github.com/Slatebox/slatebox/commit/41560c13851132cb4c0e88eaeb938683581f853f))
- **app:** Share > Link safety, the link gate page and the Trash page ([5545a2e7](https://github.com/Slatebox/slatebox/commit/5545a2e7130ceb7683fb362d693d77ff18c2ae0d))
- **export:** draw.io and Excalidraw files out, and Diagrams as code keeps them in a repo ([05b72894](https://github.com/Slatebox/slatebox/commit/05b72894c950b54a77d00c5ce04ed21aeeaac8f6))
- **presentations:** PowerPoint export with speaker notes, and presenter view ([4ef25eac](https://github.com/Slatebox/slatebox/commit/4ef25eace4bf2e1026e20863e5765a4d3023116b))
- **ideas:** private rounds on every slate, revealed together, through the one action contract ([d113138b](https://github.com/Slatebox/slatebox/commit/d113138b7cdffaba89f92fcdaca505c8806209d7))
- **ideas:** the ideas bar on the canvas, and Private ideas in the slate menu ([e9cd4e7c](https://github.com/Slatebox/slatebox/commit/e9cd4e7c3cda56487d510809ca01e31a69b270c9))
- **live:** action items table, send to an issue tracker, meeting history (gap W2.2) ([c12ec39c](https://github.com/Slatebox/slatebox/commit/c12ec39c7f2125d9c954a7be8bf5dba2a1732ed6))
- **shapes:** technical shape packs (cloud, Kubernetes, UML, ERD, BPMN, sequence) ([10051c7f](https://github.com/Slatebox/slatebox/commit/10051c7f311f4ee9f5ae9d30946c15df0997d70d))
- **recipes:** an agent does with recipes what its person could, outside Slatebox too, behind recipes:grant ([d71ea1a0](https://github.com/Slatebox/slatebox/commit/d71ea1a001bf1d80120d84113ba735f26299f870))
- **growth:** the agent runs a guest's first library board example by itself (growth tick 15) ([33248b27](https://github.com/Slatebox/slatebox/commit/33248b27a519be1af36b9b3e3f2783ef10a6050b))
- **export:** grouped Export dialog; slides are the presenter's settled frames ([b81f161f](https://github.com/Slatebox/slatebox/commit/b81f161f1becf1304c6aae12e2c2d5afd58bb429))
- **shapes:** official Azure and Kubernetes icon packs (vendor icons, owner sign-off 2026-12-01) ([0067b27c](https://github.com/Slatebox/slatebox/commit/0067b27cab384e380228081aa35fb4dd98251f01))
- **shapes:** AWS and Google Cloud icon packs (owner decisions 2026-12-01) ([1066b5d5](https://github.com/Slatebox/slatebox/commit/1066b5d5204b960f0b6d9bdb14d6263dd12c1786))
- **shapes:** icon credit legend for vendor icons placed by hand ([88e41065](https://github.com/Slatebox/slatebox/commit/88e410651b429f49c8ce2a4ae1aa686983a6096c))
- **agent-starters:** auto-run on every board measured to preview (growth tick 18) ([aefaff28](https://github.com/Slatebox/slatebox/commit/aefaff28390feb6edbca3f1e2bed1960610d726f))
- **deps:** React 19.3 and react-meteor-data 4.0.1 (owner-approved React 19 migration) ([9a7b4144](https://github.com/Slatebox/slatebox/commit/9a7b4144addea408940ae749606cc799dddd32ff))
- **agent-starters:** auto-run on the reorg sandbox and discovery tree too (growth tick 18 follow-up) ([9eb10e94](https://github.com/Slatebox/slatebox/commit/9eb10e9412f70806c7b3cab262da13f46c0ce0a9))
- **phone:** slates open in view mode on phones, with Edit and Done ([97635ed6](https://github.com/Slatebox/slatebox/commit/97635ed628257f2d027c36c767f13d2b0a59a792))
- **offline:** Slatebox opens offline and installs as an app (gap 15, PWA first) ([59e714bf](https://github.com/Slatebox/slatebox/commit/59e714bfc5ad0e36043445de0a217b8e4fa44c2f))
- **ink:** the Pen — freehand pen, highlighter and eraser on every slate, tidy ink into shapes, agents draw too ([c557a811](https://github.com/Slatebox/slatebox/commit/c557a811a1f61e4484638d53605dd877d5ea68e2))
- **walkthroughs:** record your voice over a slate's presentation; viewers replay it on their own canvas ([7bf965cd](https://github.com/Slatebox/slatebox/commit/7bf965cd8686a03c5b9f872e14af4cc3974c9b1e))
- **cards:** two-way synced work cards with Linear (gap build W3.1) ([8c5866c5](https://github.com/Slatebox/slatebox/commit/8c5866c53c379c3a794da4ef49e1bf2e83eceaad))
- **architecture:** evidence extractors, names only (arch redesign S1) ([d634fe82](https://github.com/Slatebox/slatebox/commit/d634fe827256be4122f46e47d7ae8cf06cb7290d))
- **architecture:** spec schema, deterministic rules spec and SPEC.md (arch redesign S2) ([13a0ac34](https://github.com/Slatebox/slatebox/commit/13a0ac346dfbdedecb5b68a0bafb09141cf13b63))
- **architecture:** one line per pair per view, labelled, at most 16 a slate, calm across runs (arch redesign S3) ([73622142](https://github.com/Slatebox/slatebox/commit/73622142bf396614e82dce268f04c77710416e44))
- **architecture:** role shapes and icons for every box of the views, vendor pictures for cloud services (arch redesign S4) ([34d115e9](https://github.com/Slatebox/slatebox/commit/34d115e9a10929479b1e5cc6419a8329ed2c7176))
- **architecture:** layout c4 for the views: tier bands, frames as blocks, fewest crossings, orthogonal lines, anchored (arch redesign S5) ([1f2446fe](https://github.com/Slatebox/slatebox/commit/1f2446fe6d11ad88eefbdae5add529bc35f21943))
- **architecture:** linked C4 views drawn from the spec, folders Architecture › product › container, SPEC.md beside the diagrams (arch redesign S6) ([4b869c26](https://github.com/Slatebox/slatebox/commit/4b869c266f2f736cb0b72e5897f613d5e484efeb))
- **architecture:** the architect agent writes the spec's names and parts, checked against the code (arch redesign S7) ([d9dc5368](https://github.com/Slatebox/slatebox/commit/d9dc536832ed05d087745edbe8692389d5e0761e))
- **architecture:** calm pushes, changes read from the spec (arch redesign S8) ([cc1c70d8](https://github.com/Slatebox/slatebox/commit/cc1c70d8a413a8a910414cd77a6eb9c8797579ad))
- **architecture:** one level deeper on request, and pull request impact by part (arch redesign S9) ([02e327e7](https://github.com/Slatebox/slatebox/commit/02e327e771f7c8b1cc5cbff5d09d096be0a83ba9))
- **architecture:** upgrade deletes the old module graph, drill-downs and their files (arch redesign S10) ([19595c26](https://github.com/Slatebox/slatebox/commit/19595c263f9130b9717971787416441ebb646623))
- **architecture:** Containers shows up to 12 parts and ONE "Outside services" box (owner decision, 63a addendum) ([0249bc90](https://github.com/Slatebox/slatebox/commit/0249bc9009e19d2bdb00b46c37b8d9a829dd07f5))
- **agent:** architectures the agent draws get role shapes and vendor icons ([c5fed4ad](https://github.com/Slatebox/slatebox/commit/c5fed4ad6c3ab74cd3d536b16fb423a310495311))
- **growth:** ask a guest to save right after they keep an agent change ([55e8925c](https://github.com/Slatebox/slatebox/commit/55e8925c0d617f5dcc6c387f3f2d09102d42821d))
- **self-host:** phones switch and internet-reach defaults (SLATEBOX_MOBILE, SLATEBOX_SIGNUP) ([77e6a64a](https://github.com/Slatebox/slatebox/commit/77e6a64ab1d5b443c9069f2aa5c33359723ed472))
- **self-host:** harden internet-reachable installs; phone tokens checked at use ([cc42aa81](https://github.com/Slatebox/slatebox/commit/cc42aa8163b64babb5b599cb42104e3fca192808))
- **mobile:** /.well-known/slatebox and /mobile for the phone app ([324c7728](https://github.com/Slatebox/slatebox/commit/324c77283f5f9dc7bb5a1764e749240d1ea21450))
- **phones:** Admin > Phones and Account > Devices ([49e35333](https://github.com/Slatebox/slatebox/commit/49e3533303e707886b96445540eb92b4e3c82a25))
- **team-addresses:** a name is never given to another account; offline addresses pause, not release ([433b03d2](https://github.com/Slatebox/slatebox/commit/433b03d2a4ada1253b8fc21fc99834f917909774))
- **auth:** a guest who signs in brings their slates; no guest is made over a sign-in ([110a21a5](https://github.com/Slatebox/slatebox/commit/110a21a5b9a2d071d08fd376a871696bb3da9217))
- **phone:** banner drops "coming soon" and stays off the app's sign-in pages ([174c82fc](https://github.com/Slatebox/slatebox/commit/174c82fcb771d70c8490ac73fca6fbf493b7c1b3))
- **zoom:** add Slatebox from the Zoom App Marketplace (Direct Install URL and the state-less Add button) ([c1391a26](https://github.com/Slatebox/slatebox/commit/c1391a26b5d72061cd5ea03095055d2e00216c3b))
- **start:** site reader for the start conversation (robots, caps, cache, text extraction; not wired yet) ([78124005](https://github.com/Slatebox/slatebox/commit/7812400525e7325f12f01e380a2544e1a1b24af8))
- **start:** typed words on /new open a conversation with the agent beside the slate ([0efcf387](https://github.com/Slatebox/slatebox/commit/0efcf3878edcb925b3c14cda92367b31f71ce61b))
- **ai-control:** a model's reasoning effort, sent as reasoning_effort ([5c971b74](https://github.com/Slatebox/slatebox/commit/5c971b744b838b410d875b92b2019e93ad61d19a))
- **auth:** Continue with Google, GitHub and Microsoft (owner ask 2026-12-02) ([f3ab8065](https://github.com/Slatebox/slatebox/commit/f3ab806581f5e6c705d50631e39a09c26bcfe543))
- **auth:** connect Google / GitHub / Microsoft to your own account in Profile > Sign-in ([1a718032](https://github.com/Slatebox/slatebox/commit/1a718032351e5e5fbcbfbd9e92062eeb8b344859))
- **library:** category chips show only what each tab holds, with counts ([5bc1f9f8](https://github.com/Slatebox/slatebox/commit/5bc1f9f8f6714987b1fd6341fcfe2edff4be7dcd))
- **library:** Track slates: OKR health check and release readiness tracker ([1cd19b3a](https://github.com/Slatebox/slatebox/commit/1cd19b3a3e4085307bfab8a8130821efc3acfe7d))
- **library:** Decide slates: decision record and RFC review ([dd1caeb1](https://github.com/Slatebox/slatebox/commit/dd1caeb12d51c845339405bafb7359f9e0c8a679))
- **library:** Meetings slates: weekly team sync and 1:1 check-in ([17c25cc4](https://github.com/Slatebox/slatebox/commit/17c25cc41a6f53691033b6468c3d24f265fc5521))
- **library:** Plan slates: quarterly roadmap and project kickoff one-pager ([19388518](https://github.com/Slatebox/slatebox/commit/193885184fa0962a5625ea4d333b837dbebe8ebb))
- **library:** Make & print slates: one-page event poster and workshop handout ([b7369ee2](https://github.com/Slatebox/slatebox/commit/b7369ee2a2c2f2859669c4628d8da384aa402847))
- **library:** Pros and cons is the smart component; Pro/Con Analysis retired ([6e330c3f](https://github.com/Slatebox/slatebox/commit/6e330c3f65cd7c8a6e3a3f0cc5fa0761c2bf4f37))
- **architecture:** deeper levels: the larger parts open their modules, named as code concepts ([1f75a1f4](https://github.com/Slatebox/slatebox/commit/1f75a1f4e42fedd5a1a04a3e916b0255dfa43547))
- **ai-control:** a part can ask its model at its own reasoning effort ([f750e48f](https://github.com/Slatebox/slatebox/commit/f750e48f1671e926140ca62d5f33a5dea5140662))
- **canvas:** nested slates: a link to another slate opens it in place, with a trail back ([8cd9a6e0](https://github.com/Slatebox/slatebox/commit/8cd9a6e0004fe128290166d521132394a094ee33))
- **architecture:** diagrams browsable on GitHub; stale files taken out at once ([55f50f25](https://github.com/Slatebox/slatebox/commit/55f50f25b78dfb921e6277f831f0349fd2a328a7))
- **architecture:** a larger part's Modules go to the repo too, with a page under the part ([38d81d91](https://github.com/Slatebox/slatebox/commit/38d81d91e82c68e70a7311fc8bf2b594873ee208))
- **architecture:** open a public repo's architecture to anyone with the link; request to join a team ([77db179a](https://github.com/Slatebox/slatebox/commit/77db179a1af200800b8e29621c58dadeff45ce99))
- **trash:** Delete all for good up top (trash.purgeAll, empty_trash) ([6ce13f8f](https://github.com/Slatebox/slatebox/commit/6ce13f8fcc5364c6be2917dd87cb63788aaa0580))
- **profile:** clean, professional Models tab (was "AI") ([ffbc6b55](https://github.com/Slatebox/slatebox/commit/ffbc6b551fb5e045b9c266493080d10f1e90e9d8))
- **integrations:** Gamma is a one-click agent again; turn a slate into a Gamma deck, doc or webpage ([768603ac](https://github.com/Slatebox/slatebox/commit/768603ac4e3a39eeca9c051be223ae427aec4860))
- **integrations:** Connect steps link to the vendor page where the key is made, and its docs ([e0068655](https://github.com/Slatebox/slatebox/commit/e0068655adce278c9e2aa53604bc3fab92fd9ea3))
- **integrations:** organize /integrations into tabs, an overview strip and one tile per vendor ([40770119](https://github.com/Slatebox/slatebox/commit/40770119f8c56ae48b028e1583e1922a04ca932d))
- **picture-import:** a whiteboard photo's notes are always sticky notes ([4c6e5896](https://github.com/Slatebox/slatebox/commit/4c6e5896bf152d923f6898b563b6073202fcac00))
- **places:** agent places in the Present menu and Export > Save to (slice 1, client: U3 + U4) ([2dcf5a56](https://github.com/Slatebox/slatebox/commit/2dcf5a56be0e4b07d16e38a84d2df67aaf577c32))
- **places:** agent places, server slice 1 (U1 places + checkPlaces, U2 places.list / places.run) ([d35046f5](https://github.com/Slatebox/slatebox/commit/d35046f5a9ee854671cb9a50abc707b92a3d1b3f))
- **places:** Agent places slice 1 integrated: Gamma and Google entries on the one renderer (U5) ([30c8c39a](https://github.com/Slatebox/slatebox/commit/30c8c39a579ffb0db5dca41cad0130dadf2b85f8))
- **teams:** be in more than one team and switch between them (owner ask 2026-12-02) ([086a3564](https://github.com/Slatebox/slatebox/commit/086a3564c860164e1eb4580290446bda7f8080b3))
- **infographics:** section kinds and the fact model (A1) ([954c2d9e](https://github.com/Slatebox/slatebox/commit/954c2d9e1073b12b7f5f1919bf90d72fd2979a47))
- **infographics:** the compiler, page frames, reflow and recompile (A1) ([f184d21e](https://github.com/Slatebox/slatebox/commit/f184d21ede2b2e7f2b5f7fe415d64a96a8f4d584))
- **infographics:** Present plays an infographic section by section (A6) ([975ef552](https://github.com/Slatebox/slatebox/commit/975ef5526e40fc2230948432c2ffc86ef4d76a96))
- **infographics:** the canvas follows edits to an infographic's notes (A1) ([c474eee8](https://github.com/Slatebox/slatebox/commit/c474eee858100b74ef7290e74f897fc3afbdfb78))
- **infographics:** Inter 500/600/800 and Fraunces 700/800 faces for the themes ([a6d9f589](https://github.com/Slatebox/slatebox/commit/a6d9f589bc1195ca2b5ba4522cd7a98663dd7e44))
- **infographics:** the four MVP themes as data, with the theme check (A2) ([e70daf63](https://github.com/Slatebox/slatebox/commit/e70daf63febf386beae19faef3674a2f101db5c0))
- **infographics:** 75 pinned Noun Project line icons for section data (A3) ([c89c8d6d](https://github.com/Slatebox/slatebox/commit/c89c8d6d6d64c190e146d37c9e7d847a611e36d5))
- **infographics:** illustration kit of 12 scenes and 30 spot items, render-checked (A3) ([4936fe61](https://github.com/Slatebox/slatebox/commit/4936fe613750357658a8f2dcd6d4d0dd36b14860))
- **infographics:** agent surfaces, versioned prompts and the free allowance (AppC) ([44acda96](https://github.com/Slatebox/slatebox/commit/44acda96ef58048496d824ec2608e32d14e14ac2))
- **infographics:** the agent pipeline and the image hero (AppC, A4 and P2-6) ([ef454593](https://github.com/Slatebox/slatebox/commit/ef4545932ee9d4c88d4d5ee7e26e54830a60b1cc))
- **infographics:** plan, create, get, update, themes and hero actions (AppC) ([20db99ef](https://github.com/Slatebox/slatebox/commit/20db99ef47eb3b49161c9cd248f5f7a67c51373d))
- **infographics:** entry points: /new, Ask Slatebox and selected notes (AppC) ([2edff45c](https://github.com/Slatebox/slatebox/commit/2edff45c8714ce2518b117d06ddb985d7f98ae64))
- **infographics:** editable PPTX writer (real shapes, gradients, text runs, SVG pictures) ([ec0fe0f3](https://github.com/Slatebox/slatebox/commit/ec0fe0f38b050fd378f7379ce1bf8c04855f6c09))
- **infographics:** export helpers, font subsets and the server's infographic files ([e96113ba](https://github.com/Slatebox/slatebox/commit/e96113bad8535f7f4ce29ee86be2aff2bb1ebc12))
- **infographics:** Send to Canva through the person's Canva connection (Stage A) ([9e5cba0a](https://github.com/Slatebox/slatebox/commit/9e5cba0a8b0c17da526f842815735c62fab25f42))
- **infographics:** variant picker, fact-sheet card, frame presets and the Export menu card ([47ec0fe3](https://github.com/Slatebox/slatebox/commit/47ec0fe3e5684a298ab65c14bb3ce576873a416f))
- **infographics:** infographics.export and infographics.sendToCanva actions ([734463bc](https://github.com/Slatebox/slatebox/commit/734463bc137e972964a01a8154e02613590a5143))
- **infographics:** visual review: a picture on every page, icons, three structures, readable marks ([2f8d2a09](https://github.com/Slatebox/slatebox/commit/2f8d2a09281b66e5315d7277f21d390366944ad5))
- **infographics:** ship dark behind SLATEBOX_INFOGRAPHICS (off by default) ([6935bdfe](https://github.com/Slatebox/slatebox/commit/6935bdfe2700f052e44aadd138038da9a801af44))
- **ai-control:** a part's own fallback model, asked once when its model fails; presentation plans hedge with it ([6c899038](https://github.com/Slatebox/slatebox/commit/6c8990381d25804f0023892ce4df1828e3f52758))
- **places:** Connect rows resume into the card and are hidden per person on the server (Agent places slice 2, U6) ([964bdf39](https://github.com/Slatebox/slatebox/commit/964bdf397380de45e894d3273b168de3f5304ae8))
- **places:** Save to Canva for every slate (design and graphic) ([173ce697](https://github.com/Slatebox/slatebox/commit/173ce69798730c48594e0da222542ac4de783f05))
- **import:** Import from Canva, and PowerPoint files as native notes ([21d0d162](https://github.com/Slatebox/slatebox/commit/21d0d1625d8f8f4a5f196f8548a88e97253906f3))
- **education:** Share to Classroom, student-safe school sign-in, Education gallery, school docs ([d1e01461](https://github.com/Slatebox/slatebox/commit/d1e014614d298eb577ea6b7bf618d76f55d5cff3))
- **canva:** Save to and Import from Canva on Canva's Connect API ([faa09597](https://github.com/Slatebox/slatebox/commit/faa09597779c057da851d82c52a9102f9b275d60))
- **self-host:** one-click packaging (DigitalOcean image, cloud scripts, app templates) ([43f56edc](https://github.com/Slatebox/slatebox/commit/43f56edc556f422f6f3424dbf7c83a45a05140d4))
- **self-host:** AWS Launch Stack, one-click docs page, sturdier firewall step ([faedbc99](https://github.com/Slatebox/slatebox/commit/faedbc996245cb148425b4b60b156ef2e52d4175))
- **rooms:** Join by phone room server, phone routes and host actions (JP2) ([c3d9f0c0](https://github.com/Slatebox/slatebox/commit/c3d9f0c0f56dc4b0286d7eee94702e960e0a3490))
- **rooms:** Join by phone page at /j (JP3) ([7058fb6c](https://github.com/Slatebox/slatebox/commit/7058fb6cbdcf4f8b851252afaaf444512be32955))
- **rooms:** Join by phone presenter, Ask the room, join card and reveal into notes (JP4) ([1468e8ed](https://github.com/Slatebox/slatebox/commit/1468e8eda8a8b7808b0d3fcd190cebda06daf47a))
- **launch:** first-visit load guards for Show HN and Product Hunt ([e2139bf7](https://github.com/Slatebox/slatebox/commit/e2139bf7b9b59370111357b36cf24fb7ae025960))
- **learn:** answer knowledge checks by keyboard, with screen-reader announcements ([c73fb479](https://github.com/Slatebox/slatebox/commit/c73fb4799b0f2cffa1c2c5ea2c3d07a953a3197d))
- **learn:** one plain email when a course is assigned to an address ([8823fbc2](https://github.com/Slatebox/slatebox/commit/8823fbc26283ee07e74e67d128f9628f96f7f17b))
- **start:** /new?say= fills in the start page's own words from a link ([56848ff0](https://github.com/Slatebox/slatebox/commit/56848ff02f32a0e1cfd0248366203921e35cbad3))
- **lti:** LTI 1.3 tool provider - launch, JWKS, Dynamic Registration, Deep Linking, class lists, grades ([80723f03](https://github.com/Slatebox/slatebox/commit/80723f03a3c941d28118932a095c473c06e27545))
- **classes:** classroom mode - student and co-teacher memberships, one classroom rule ([3a6ab251](https://github.com/Slatebox/slatebox/commit/3a6ab251c4777430824cbf1db527049c62d37e79))
- **classes:** roster core - OneRoster CSV and REST, Clever, ClassLink, roster photo ([dd2b839a](https://github.com/Slatebox/slatebox/commit/dd2b839acfe165296984d0eb5b13af2af084c673))
- **classes:** classes and rosters on every surface; Clever and ClassLink apps ([362ff91a](https://github.com/Slatebox/slatebox/commit/362ff91a922ee53419ba7bdd009c555490fee1ec))
- **classes:** Classes page, class links, sign-in cards, school sign-in buttons ([27eee9f7](https://github.com/Slatebox/slatebox/commit/27eee9f73e62450b28286aa0decf0acd4350ec47))
- **classes:** no upsell for students, school-allowed Google/Microsoft sign-in, copy forward, read-only last term ([96671385](https://github.com/Slatebox/slatebox/commit/96671385d0d036bdc10f0995592b92ea150b452c))
- **classes:** Clever dormant behind settings.roster.clever.enabled (default off) ([1435f41d](https://github.com/Slatebox/slatebox/commit/1435f41d29cdcc2efd2d9007578936d9235c1ae0))
- **growth:** launch-day welcome for Show HN and Product Hunt arrivals ([c94f9150](https://github.com/Slatebox/slatebox/commit/c94f915068523ad42e5305ea5ac610a0685cad10))
- **classroom:** Google Classroom for teachers - classes in, assignments out, scores back ([1cf3e7d3](https://github.com/Slatebox/slatebox/commit/1cf3e7d3c089fa9e9cbde201b9ebb7a01cd54497))
- **learn:** checks are fun - a ripple as a chip lands, results that glow, confetti on a pass ([6eab6175](https://github.com/Slatebox/slatebox/commit/6eab617596634b7e261b3f70ebe6599f50d91e96))
- **learn:** course script schema, the steps the guided course player plays ([5140b1c0](https://github.com/Slatebox/slatebox/commit/5140b1c0689cc614c00b6e3098473099fd8985e5))
- **learn:** guided course player; Start course enrolls, never copies ([60afc609](https://github.com/Slatebox/slatebox/commit/60afc6095cd10dccb1d0226c9e22497f7e47bc36))
- **learn:** course page with Overview, Path and About tabs; Start course enrolls, Copy is separate ([9365176c](https://github.com/Slatebox/slatebox/commit/9365176c173df1261144ad2f5c92bec4b1f5a224))
- **learn:** AI 2010 to 2026 course v2: art-directed exhibits, artifacts, official videos and feedback in the flow ([fd36a37e](https://github.com/Slatebox/slatebox/commit/fd36a37e87e6a2150683144e2238855c37829368))
- **learn:** the guided course player plays the check kit's delight ([ba606c0b](https://github.com/Slatebox/slatebox/commit/ba606c0bccf5c2884a1d3e88da94efa2e572cc50))
- **learn:** course certificates as signed Open Badges 3.0 credentials ([14581541](https://github.com/Slatebox/slatebox/commit/145815410f13e123327020ac41ed2894d83174eb))
- **learn:** unhold AI 2010-2026 now that it plays in the guided course player (TEST only until the owner OKs) ([93143702](https://github.com/Slatebox/slatebox/commit/931437029309cd02e3473ec84405b1fdba2392a3))
- **recipes:** Living architecture in two, code and infrastructure ([2bf3a0c1](https://github.com/Slatebox/slatebox/commit/2bf3a0c17119571e905f3965c91029e470ac7972))
- **infra:** AWS provider for Living architecture, read only ([ac669b21](https://github.com/Slatebox/slatebox/commit/ac669b2148c1ad3fc5d971a2ea517e3ff8c848b5))
- **infra:** Google Cloud provider for Living architecture (read-only) ([37abed71](https://github.com/Slatebox/slatebox/commit/37abed7156b3d6d16d9cdc7c513291e3e172d882))
- **infra:** Azure provider for Living architecture (read only, Resource Graph) ([4325224a](https://github.com/Slatebox/slatebox/commit/4325224af6e9fc0cdae12cf22f178be4ea11c867))
- **infra:** Linode (Akamai Cloud) provider for Living architecture ([3d882882](https://github.com/Slatebox/slatebox/commit/3d8828823ebc4e570ae3d454830407c854d49179))
- **infra:** Scaleway provider for Living architecture (read only) ([558de840](https://github.com/Slatebox/slatebox/commit/558de840e44fbdd40a391220c2780262744e2f66))
- **infra:** Kubernetes provider for Living architecture (read-only reporter) ([bd886c2d](https://github.com/Slatebox/slatebox/commit/bd886c2db8354b230f3f649711bfc55d168eef2d))
- **infra:** one registry for the six live-cloud providers ([ee44996a](https://github.com/Slatebox/slatebox/commit/ee44996a5b98282ff40a1ae8b80e4ecbb434c7e0))
- **recipes/infra:** the six registry clouds in Living architecture: infrastructure ([bc99076f](https://github.com/Slatebox/slatebox/commit/bc99076f511203af8e077eae5ae6e6f89f245576))
- **library:** infographics get their own tab; "Has a presentation" badge and Play ([e954e5b4](https://github.com/Slatebox/slatebox/commit/e954e5b472558f9ca29967f15c41f5a772f0c745))
- **canvas:** stacked slates, a zoom between them, and a breadcrumb that lines up ([c73c95f4](https://github.com/Slatebox/slatebox/commit/c73c95f4ccbe76cd9369729a158204650a5d13de))
- **phone:** phones make slates, with simple editing and Share ([a7e5441b](https://github.com/Slatebox/slatebox/commit/a7e5441b4df632ddf1cc830e0225b73d197e00fb))
- **education:** a teacher first run at /teach: live poll, lesson slate, course ([89013a9f](https://github.com/Slatebox/slatebox/commit/89013a9f43f006ae093b0ed604370493512e68f8))
- **growth:** Bring a teammate card, Send via the share sheet, shares and invites tagged by source ([13436d95](https://github.com/Slatebox/slatebox/commit/13436d9541dd167653117a0441fd7eb9f975c6c4))
- **live:** a free 10-minute try of Listen to a call, offered to guests, tagged by entry ([65c34d4d](https://github.com/Slatebox/slatebox/commit/65c34d4d948c2ed39c3a40ac5d3462b0925e0656))
- **learn:** course compiler: a course IS a slate (course-compile.mjs + course-layout.mjs) ([1cbe9d8d](https://github.com/Slatebox/slatebox/commit/1cbe9d8d966f2a7d72ea9dbcfba7d03d97c09a4b))
- **learn:** course boards take the era palette and E1's rule shapes ([0ad3d346](https://github.com/Slatebox/slatebox/commit/0ad3d346f888a0b18bf3a63411f2949d81c14137))
- **learn:** the learning boards are smart components everywhere (course-slate A1) ([65025d3e](https://github.com/Slatebox/slatebox/commit/65025d3e4862e76cd365a314212c2026a4c7af82))
- **learn:** A3 publish: a compiled course is published as real slates ([4478b79d](https://github.com/Slatebox/slatebox/commit/4478b79d8ad89f6e7aec3c23be71b4922937c023))
- **learn:** A5 per-learner answers on a course slate (learn.respond componentId, learn.tally) ([e2bda1eb](https://github.com/Slatebox/slatebox/commit/e2bda1eb3d35f90f9a97360428e2bb6226cecff5))
- **learn:** CourseBar, the top line over a course slate (course-slate A6) ([e43ba1db](https://github.com/Slatebox/slatebox/commit/e43ba1dbe60f6f998ef6d276858c75cc17785dd6))
- **learn:** learn mode in the presenter (course-slate A4) ([ffc7b2f8](https://github.com/Slatebox/slatebox/commit/ffc7b2f8b36f720a5414e4e046a447bc78e5c6ce))
- **learn:** stop and resume a course slate anywhere; a guest who signs in keeps it all (course-slate A7) ([b7199590](https://github.com/Slatebox/slatebox/commit/b7199590eeed90bec860bc22a1d9d79ba2d3ab23))
- **present:** cross-slate drill stops, no route change (course-slate A8) ([6485b26f](https://github.com/Slatebox/slatebox/commit/6485b26f4b3103fd3e10a0e84e9d36a318d9d882))
- **learn:** A9 switch over: a course IS a slate, and nothing else plays one ([e90cc948](https://github.com/Slatebox/slatebox/commit/e90cc9482e12a398b1f93de0ce616b6ce55faa5f))
- **learn:** course polish: cover and map stops, the question once, docked check strip, roomy reflections ([bcbbe1e3](https://github.com/Slatebox/slatebox/commit/bcbbe1e3098c3ea2981fa0092382725a3d31a18b))
- **learn:** public course policy, quality gate and topics (pure modules) ([16ee453f](https://github.com/Slatebox/slatebox/commit/16ee453f6c2dbe86f93b94abe6708c8efdadbbc1))
- **learn:** one source checker for courses (server/learn/source-verify.mjs) ([54485cee](https://github.com/Slatebox/slatebox/commit/54485cee20794652e65f3a10155d48211a2a3a4d))
- **courses:** caps and a spending ledger for public course builds (u04) ([a47b0c6a](https://github.com/Slatebox/slatebox/commit/a47b0c6a9105848e3d961c6c10e4053b6a399e20))
- **learn:** cites and verified sources for public courses on the course-slate design (u02, kept pieces) ([f4b800d3](https://github.com/Slatebox/slatebox/commit/f4b800d31fa3240532d26f18c6c3fc0e6cb7de4c))
- **courses:** build a public course by talking with the agent (public courses u05) ([bdf742b2](https://github.com/Slatebox/slatebox/commit/bdf742b259f7d2bc46722bfd62f94421f5130fc4))
- **courses:** the public course builder makes slates: compileCourse() is its only output (u05 on the course-slate base) ([9277d506](https://github.com/Slatebox/slatebox/commit/9277d50695d2ba6de78152419f62e22cde08dd4f))
- **courses:** publish, visibility, reports and ratings for public courses on the course-slate design (u06) ([bd87d99e](https://github.com/Slatebox/slatebox/commit/bd87d99e95f6beb2b6cdff1b9d63af5abcf62e23))
- **courses:** coming back on the course slate - quick recalls, the finale rating board, next course, delight (public courses u08) ([8485a5cb](https://github.com/Slatebox/slatebox/commit/8485a5cbbb9ad0d5ab642bc6d3800686b312c4a8))
- **learn:** certificate issuer and badge rules for author courses (public courses u09) ([a7e82581](https://github.com/Slatebox/slatebox/commit/a7e825812264e84c1e056ae0034a1fdf8b79312e))
- **learn:** u09 on the course-slate design: learners hear why no certificate came; published courses name their author ([bbe4209d](https://github.com/Slatebox/slatebox/commit/bbe4209dc0c178addc50f265862372ac74947e88))
- **courses:** public course catalog at /courses on the course-slate design (u10) ([ec0d7741](https://github.com/Slatebox/slatebox/commit/ec0d774191e0fa491433fd3a88c96f85718e5184))
- **courses:** a whole public course by conversation over MCP, the CLI and the API (public courses u11) ([b755e725](https://github.com/Slatebox/slatebox/commit/b755e7258d62c40067f88ff1eeade116ab63829a))
- **courses:** the public course builder page, /courses/new, on the integrated courses branch (u07 with u11) ([1e4e4342](https://github.com/Slatebox/slatebox/commit/1e4e4342fe1efaa42b9299203394e93df8d30812))
- **courses:** the builder shows the course as its live slate ([263820eb](https://github.com/Slatebox/slatebox/commit/263820eb192f38948c0f0d3157febfab630a082b))

### Changed

- **agents:** a gallery agent's known asks are agent plans, so recipe means only project recipes ([a304ac1f](https://github.com/Slatebox/slatebox/commit/a304ac1f61ec8f7b5b79aaa019db63523fc53e60))
- **notes:** note-look.mjs imports nothing, so the Mermaid modules stay copyable ([270d9d3c](https://github.com/Slatebox/slatebox/commit/270d9d3c6f1e2e9eb03ef7afd08470fb3bc1b704))
- **ui:** React 19: defaultProps become default parameters, propTypes go ([18ce87d6](https://github.com/Slatebox/slatebox/commit/18ce87d663dedbd361fb44308c04f1185b742519))
- **places:** the list is the same for any selection, so it is asked once per place and slate ([a0461f0a](https://github.com/Slatebox/slatebox/commit/a0461f0a4dcbcd50a539477260b1016855f2112e))
- **infographics:** contract and schema say styleId and Styles (for the base branch) ([8b0cec87](https://github.com/Slatebox/slatebox/commit/8b0cec870615d3f60257c8427fbf89b09c8b1559))
- **infographics:** styleId, not themeId, in the runtime and Present ([aa7b0eae](https://github.com/Slatebox/slatebox/commit/aa7b0eaea3676f40b52d8eaa28b00645c2ed4bc1))
- **infographics:** contract and schema say styleId and Styles (for the base branch) ([b4e113e7](https://github.com/Slatebox/slatebox/commit/b4e113e7914e4268133de7fe9a10b60b0caa05a8))
- **infographics:** styleId, not themeId, in the agent pipeline and actions (AppC) ([00eb4928](https://github.com/Slatebox/slatebox/commit/00eb4928775fd85fcfdacd83afa84780911eaa1d))
- **infographics:** a variant's look is its style (styleId), not a theme ([65cad45c](https://github.com/Slatebox/slatebox/commit/65cad45ca7ae03960baf01904b0a6c7f3d7616cb))
- **infographics:** contract and schema say styleId and Styles (for the base branch) ([73c809fc](https://github.com/Slatebox/slatebox/commit/73c809fc7f7ea1e04fce921dbfe9f2521bac6d11))

### Fixed

- **tests:** turn test:make-app, test:recipes and test:pages green ([7f4120d4](https://github.com/Slatebox/slatebox/commit/7f4120d4f5ca7f3c0af977c7280f5beae6a8f849))
- **mcp:** the slate view falls back to the system sans-serif for a note's font ([924a9854](https://github.com/Slatebox/slatebox/commit/924a98540db60486989ab5910342be1cc8abdb8a))
- **n8n:** n8n-nodes-slatebox 0.1.2, a lock file the publish workflow's npm ci accepts ([fc54d10a](https://github.com/Slatebox/slatebox/commit/fc54d10a6f998d8975ccc93ad81f35fda589dc29))
- **n8n:** n8n-nodes-slatebox 0.1.3, tests run on the publish workflow's Node 24 ([41d79fd9](https://github.com/Slatebox/slatebox/commit/41d79fd96d78302435a520bbf1cc8efd9ad5ca38))
- **recipes:** a recipe built from words grants posting to the channel its slot picked, and only it is offered library updates ([a3350dae](https://github.com/Slatebox/slatebox/commit/a3350dae68185df7e2b4e7630d79c73351ab77c4))
- **chat:** a recipe request names a tool, a channel, a webhook or a call, never a plain noun a lesson plan holds too ([8820092c](https://github.com/Slatebox/slatebox/commit/8820092cbdb56e9c6a8e1db6f5b76dcfe900c940))
- **recipes:** build your own recipe does what was asked, and what is shared stays safe (review fixes) ([cdd0845f](https://github.com/Slatebox/slatebox/commit/cdd0845ff3012a02a5da2c3817dfc7bf77c391a0))
- **exec:** slates.* keeps its lines in the exec description with library.setAudience named; the prompt golden recorded again ([158f82c6](https://github.com/Slatebox/slatebox/commit/158f82c64c12e5aa568e11847ab625db53a955fd))
- **versions:** the check page's file check runs behind Cloudflare; the picture's footer fits ([d87a9c49](https://github.com/Slatebox/slatebox/commit/d87a9c49fe6eaeee8cff5c75649c8950c1699c91))
- **slatebox-mcp:** README installs from npm, and every link in it is checked ([2ee4c5ce](https://github.com/Slatebox/slatebox/commit/2ee4c5ce2fb28f55e354be3faa43d65c77c31496))
- **app:** page title and description say free, open-source team canvas with agents ([f24a17d2](https://github.com/Slatebox/slatebox/commit/f24a17d2188d6ceaa97137f7db42f6545a9d0d32))
- **recipes:** Cloud's GitHub App is never replaced by a second; no exchange without the vault key ([b8f6a7f5](https://github.com/Slatebox/slatebox/commit/b8f6a7f5e7380c74f26300100ad452d266a95a43))
- **recipes:** Cloud's GitHub App guard counts any known App, holds through the store, says where to clear it ([4473fac3](https://github.com/Slatebox/slatebox/commit/4473fac3839538505cabd87c690c90dd351f30e3))
- **guest:** an honest promise when a guest saves to ask the agent; no "Account already exists" for their own address ([d0710bec](https://github.com/Slatebox/slatebox/commit/d0710becf27944a9cd6c0507bf932a0b6a32a695))
- **recipes:** a run that never asks its agent needs no agent allowance ([f6b8e9f6](https://github.com/Slatebox/slatebox/commit/f6b8e9f6efd6dde7269b2bf2c3b1adf7a36c6fc4))
- **chat:** a cadence over a named slate's notes is a recipe ("every Monday, put the notes on our Planning slate on a board") ([28411745](https://github.com/Slatebox/slatebox/commit/284117453e7c6d50f5f467bb030db31e1680b840))
- **uploads:** only files really removed leave the CDN; deleted slates release their suggestions' files ([983815c4](https://github.com/Slatebox/slatebox/commit/983815c41100b12fc20eb8cdd2056c5d862244b3))
- **recipes:** the install sheet names its fields in words: Time zone, Slates in this project ([27ecdc77](https://github.com/Slatebox/slatebox/commit/27ecdc77f8b8298911ddedd23e90b5590af32378))
- **versions:** signed-off records bind what they show, files match their hash, the chain sees a cut end ([10b24529](https://github.com/Slatebox/slatebox/commit/10b2452943b1c4ed0a4d0360551869cf7b4df96f))
- **mcp:** no view token in exec results, a selected note labeled as data, the real revoke check tested, one refresh limit across servers ([c3a8280b](https://github.com/Slatebox/slatebox/commit/c3a8280bd9cbd145fcb383f6ce0579bcdcf49be9))
- **registration:** --no-register works, an address is confirmed by its owner, removal finishes without the local file, counts are totals ([68b34971](https://github.com/Slatebox/slatebox/commit/68b34971f2d2f220283168d2d7ee59bae05f1a70))
- **slack:** the install cookie lasts the claim window, a failed claim gives the grant back, the sweep counts real revokes, the page asks before it connects ([7fa9e198](https://github.com/Slatebox/slatebox/commit/7fa9e198b08a2000b79b97460f13851ecbcf3aa9))
- **vanta:** sending works end to end, the docs say only what is true, Gov off, the log names what went ([e2c83447](https://github.com/Slatebox/slatebox/commit/e2c83447840a59a27635df801bb831ad00ae4aa3))
- **workshop-chat:** mark agent calls without renaming them (source checks read Meteor.callAsync) ([5f9d303e](https://github.com/Slatebox/slatebox/commit/5f9d303ebd30316cb49dcf4ae15e9c7553fbf179))
- **mcp:** the slate view's comment says upsell, so no-plans reads no upgrade ask in it (suite red since 7707b654) ([8dc85ddd](https://github.com/Slatebox/slatebox/commit/8dc85dddb3812900c99d2c2d31fcb09e7c7f4237))
- **copy:** US spelling in user-visible strings (color, canceled, center, gray, organizations) ([c7a6ef71](https://github.com/Slatebox/slatebox/commit/c7a6ef711659ee47651d88c24a4b3b1b383bd636))
- **copy:** US spelling in the remaining user-visible messages (canceled, catalog, recategorize) ([e37d7272](https://github.com/Slatebox/slatebox/commit/e37d727297fcc34902acd88f179234086f6afdea))
- **feedback:** review findings: intake abuse limits, agent consent on self-host, Ask Slatebox takeovers, one-click button ([b500dca4](https://github.com/Slatebox/slatebox/commit/b500dca431a73817b53a41baf101c325cb2b9d42))
- **feedback:** Attach a picture of this slate draws on a real slate (the engine's png base64 has no data: head) ([898b3293](https://github.com/Slatebox/slatebox/commit/898b329379ea937510415829bf3ee32434e659e4))
- **evidence:** Drata and Oneleet send as their APIs say, every key checked where the tool can, one Vanta path, vendor outages in plain words ([e0af8003](https://github.com/Slatebox/slatebox/commit/e0af800391c8f9352ddfd2fa40a4ab3ddd2e8b7c))
- **allowance:** visible notices, true remaining count, structured welcome refusal ([908b0213](https://github.com/Slatebox/slatebox/commit/908b0213c02fb4ee4e90b56a7d473e90277062fe))
- **recipes:** review fixes for living architecture ([87c05ae5](https://github.com/Slatebox/slatebox/commit/87c05ae54469dadad94ab44e81cda7e731573c06))
- **selfhost:** one sheet host on every page, Cloud lines say a plan, honest Linear/Slack, no workforce hint, dark theme, hash scroll retries ([d01f3e10](https://github.com/Slatebox/slatebox/commit/d01f3e1073df5db3f334401a1a801636fb75ad0e))
- **sign-off:** first sign-off by an editor no longer says "since its last sign-off" ([1866d242](https://github.com/Slatebox/slatebox/commit/1866d242a071bbaf5756b3a93dd42688f2d52dae))
- **cloud-connect:** keep Move to Cloud's words pinned; contract and layout lists ([902e3353](https://github.com/Slatebox/slatebox/commit/902e3353f947cc14ebbf057e30d978b18d246f8a))
- **cloud-connect:** review findings: consent can't be skipped, pairing bound to one key and address, relay billed for what it costs ([553cde25](https://github.com/Slatebox/slatebox/commit/553cde25d4b6971f400ec1d95d8448c9512b1c2e))
- **tests:** exec-hardening's bystander run has CPU headroom and is checked to be running ([b581a6b6](https://github.com/Slatebox/slatebox/commit/b581a6b63ddc016378f29696191036703c97139a))
- **sign-off:** Reviewed own change tooltip on a first record no longer says "since its last sign-off" ([f01bce4b](https://github.com/Slatebox/slatebox/commit/f01bce4bec87523fd5a02dae87576b0f68898f59))
- **deps:** patch web/app critical and high alerts within the same major ([bd22b4d6](https://github.com/Slatebox/slatebox/commit/bd22b4d61325d5663aa97e1430eb6460da966b3e))
- **deps:** web/app @hono/node-server 2.1.11 under the MCP SDK ([1a6f7c43](https://github.com/Slatebox/slatebox/commit/1a6f7c4333f449cbd14b134dd1a5464d07c33b83))
- **deps:** multer 1.4.5-lts.2 -> 2.5.0 for the image upload route ([a564f8fb](https://github.com/Slatebox/slatebox/commit/a564f8fb32825332123ee502910a23f4807214a0))
- **deps:** sharp 0.33.5 -> 0.35.6 (libvips, libheif and librsvg advisories) ([b967965e](https://github.com/Slatebox/slatebox/commit/b967965e7caed14e60cdb01638dc9d36db51b677))
- **deps:** zapier dev tooling: tmp 0.2.7 under zapier-platform-cli ([83df0eca](https://github.com/Slatebox/slatebox/commit/83df0eca018e4b5b8366334b09eee0cd41b13288))
- **evidence:** an evidence item, an internal control (the article before a tool's target) ([237f6895](https://github.com/Slatebox/slatebox/commit/237f6895b0e664483ed22d68956a235f4fd25f6c))
- **recipes:** Living architecture runs on real repositories ([63e81215](https://github.com/Slatebox/slatebox/commit/63e812150dbfecb098e6d978b47ef4e9ed7a3584))
- **selfhost:** Do more sheet behind selfhostDoMore, off by default; Move to Cloud header restored ([d13e146c](https://github.com/Slatebox/slatebox/commit/d13e146c8499910340feb188778f1a703a6df4a6))
- **ci:** package releases are not prereleases because the package name has a hyphen ([8dbba7f0](https://github.com/Slatebox/slatebox/commit/8dbba7f0ad8ab8f5e3e814180c656374034d8029))
- **github:** a return from GitHub's own settings says "updated", not "refused" ([5d404099](https://github.com/Slatebox/slatebox/commit/5d404099d0c6dd56cf7a1387e4a186cd70728b46))
- **library:** Pull request impact writes a comment, not a check ([e313a541](https://github.com/Slatebox/slatebox/commit/e313a5413e01a54342d5438d2561817bdf6a887e))
- **connectors:** the hourly sweep revokes only true orphans, never a connection the person made ([e2e6a4df](https://github.com/Slatebox/slatebox/commit/e2e6a4df8ac527e813073a34a62ecbde898b9c08))
- **login:** /login?to=profile signs in, then opens Profile ([73b2c9fc](https://github.com/Slatebox/slatebox/commit/73b2c9fc5645aa90b2362a0c00dff5d3e490659e))
- **mcp:** directory profile review: honest import hint, side effects named, slate scopes only, leaner results ([31648fc0](https://github.com/Slatebox/slatebox/commit/31648fc0462a8fa586bd44ae89ce35a7b14eeec8))
- **live:** a Zoom sign-in pairing ends with a password reset or a single sign-on revocation ([eea3b4af](https://github.com/Slatebox/slatebox/commit/eea3b4af309ceb4a3fdd2ba682a2239aa7e4f0b4))
- **recipes:** install wizard review fixes (nothing made from a link alone; the pull request seen before it is allowed) ([738a904d](https://github.com/Slatebox/slatebox/commit/738a904dad775805827f4d6bcee814fe5f80c42d))
- **recipes:** the wizard reads GitHub's "updated" return as connected ([4596e0e0](https://github.com/Slatebox/slatebox/commit/4596e0e0c7512a9c0194e0524b99af4f0fc0b875))
- **recipes:** living architecture review, the rest: frames behind kept notes, Maintained by panel, a regression test per finding ([84726289](https://github.com/Slatebox/slatebox/commit/847262897a7cd7df4caf0b492fbf684594a6cb55))
- **recipes:** Keep all on large suggestions, previews past 30 s, one bad agent answer ([576b4dcd](https://github.com/Slatebox/slatebox/commit/576b4dcd2f59014bed55763233bb8b0a2e5c723a))
- **recipes:** schedules are DST-safe in the person's time zone ([f82f034a](https://github.com/Slatebox/slatebox/commit/f82f034ac5f83fac4f9d4972579147d5a4228565))
- **recipes:** setup and recipe cards, from the Living architecture dogfood ([f27a1eda](https://github.com/Slatebox/slatebox/commit/f27a1eda858b49cedcf2b002bcb8df951d1f0c6f))
- **recipes:** Living architecture names unnamed modules even when the code has not changed ([953a814e](https://github.com/Slatebox/slatebox/commit/953a814ea3aa34511cd805ea2e9bf3704e631ead))
- **recipes:** diagram line labels clear of notes; new notes clear of other agents' waiting ones ([439e232b](https://github.com/Slatebox/slatebox/commit/439e232b4f096eb8ba3478fbdc49ad16dfcba281))
- **projects:** slates in a project shared by its link say "Shared by link", not "Private" ([4bd0bb2a](https://github.com/Slatebox/slatebox/commit/4bd0bb2a17c33fd409e883873e2f349fb66f62aa))
- **recipes:** Finish setting up tells the install wizard the person's time zone ([3d73bfc1](https://github.com/Slatebox/slatebox/commit/3d73bfc1c5c7d2bdca21cf62094325bddca2560b))
- **recipes:** an account deleted takes its recipe setups in progress with it ([3fd0873b](https://github.com/Slatebox/slatebox/commit/3fd0873bda8de113d626f50a0e561f4c609ba158))
- **agents:** /llms.txt and /.well-known/mcp answer agents, and the served OpenAPI names its absolute base ([8e9c565c](https://github.com/Slatebox/slatebox/commit/8e9c565c3acf02071415e43e1a135858500ac176))
- **live:** Zoom sign-in after review: confirm the account before pairing, pair only once the sign-in is allowed, every way to end a pairing ([49770dbc](https://github.com/Slatebox/slatebox/commit/49770dbcff5be710431181b939a15f0929b82586))
- **live:** the Zoom sign-in's new writes declare idempotency, so the server starts ([05840767](https://github.com/Slatebox/slatebox/commit/058407671398ccd732525fe7f2be9a4990246b18))
- **recipes:** the status slate reads at fit-to-screen; every recipe layout wraps ([eb110bc6](https://github.com/Slatebox/slatebox/commit/eb110bc6a4ca358d83e0cef8a4d25ec99bd0848f))
- **seo:** marketing addresses on the app host 301 to slatebox.com; not-found page is noindex ([78d7d336](https://github.com/Slatebox/slatebox/commit/78d7d336a287270992c06f52ab78b537c58bb95e))
- **seo:** /plans stays the app's page, noindex with slatebox.com/plans/ as canonical ([8e167949](https://github.com/Slatebox/slatebox/commit/8e16794954a91428229522d75b7566485adf638a))
- **architecture:** role looks after review: tools drawn as tools, icons clear of words, person edits kept ([eff21b8b](https://github.com/Slatebox/slatebox/commit/eff21b8b98c784e53ed60ad81048e71a4fe88987))
- **integrations:** vendor logos after review — real reasons, Lovable and Pitch marks, no bare hexagon on rows ([326a4965](https://github.com/Slatebox/slatebox/commit/326a4965e051181a4f058ce3c63444f413794648))
- **projects:** the folder tree keeps one Tab stop when the open folder is inside a collapsed chain ([f12235f2](https://github.com/Slatebox/slatebox/commit/f12235f25abedea68aec71ab0863cd923570a82c))
- **projects:** M opens Move to… right after Space on a slate's checkbox (the box is not a text field); Ctrl/Cmd+A too ([63575844](https://github.com/Slatebox/slatebox/commit/635758449e88e1d4e52bcc4d1b6729e1cb42d9bd))
- **projects:** Auto-organize's Propose waits while no agent request is left (the cost line already says why) ([d8037ce2](https://github.com/Slatebox/slatebox/commit/d8037ce2affd28c7cb57d2d78174421c5717f2ac))
- **recipes:** repair the module slates too; status slate in fixed slots; moved notes stay put ([73bbca7f](https://github.com/Slatebox/slatebox/commit/73bbca7f966a650f72450ee912fed535ea390b08))
- **agents:** smartComponents.draft is a token's door only, with its own MCP tool counted ([861e0ead](https://github.com/Slatebox/slatebox/commit/861e0ead74f9b1fc590e8464884a3b0511d4f119))
- **agents:** review fixes: no connected app reads calls or Zoom, agents get their person's sign-off files, drafts check the allowance first ([d16a2ac6](https://github.com/Slatebox/slatebox/commit/d16a2ac6d8c94255e0a4ac401d86ebef9e4476f2))
- **exec:** describe's index fits its 40,000 with project folders and parity both bound ([92f61abb](https://github.com/Slatebox/slatebox/commit/92f61abb0c01a15f17f0bde73908e06a2d607ae3))
- **projects:** Auto-organize after review — sized and bounded cost, paid answers kept under their key, safe keeps and undos ([0b0298bf](https://github.com/Slatebox/slatebox/commit/0b0298bfc5da5553c4c9ecec3cde266f47357ae4))
- **projects:** page after review — drag a combined tree row whole, sized cost line, one selection ([9abfcdda](https://github.com/Slatebox/slatebox/commit/9abfcdda316322fa0e755ba2cd5cf3a0c78bc498))
- **architecture:** Living architecture survives a repository folder moved deep, and places a slate put back again ([e93eefa1](https://github.com/Slatebox/slatebox/commit/e93eefa1050a6f3ca9f1490868c200c9d1bd44a7))
- **tokens:** offer and mint only the scopes this server uses ([985ebfce](https://github.com/Slatebox/slatebox/commit/985ebfce2c47ee65e02f4c26ade10133ee618a30))
- **exec:** the exec description says describe has every method, listed or not ([31097f37](https://github.com/Slatebox/slatebox/commit/31097f3738ec6d2963b77e23257ce2aa1fc290f1))
- **versions:** a restore is held as a removal, as slates.delete is, not as widening access ([aac7c1b9](https://github.com/Slatebox/slatebox/commit/aac7c1b96c6bd503ba8632905ebab204ba5037db))
- **exec:** keep exec and describe within their budgets with the new methods ([1b262f73](https://github.com/Slatebox/slatebox/commit/1b262f73aa762f74787d2735e6072e80d5993982))
- **agents:** account.get's allowance words carry no promotional word; the token list check reads its scopes ([3808c15b](https://github.com/Slatebox/slatebox/commit/3808c15b965b790e1c77f3742d64bb04675909ba))
- **agents:** smartComponents.refine removes nothing; its removals come back held for a person ([c487b182](https://github.com/Slatebox/slatebox/commit/c487b182d15920dd6f190869176558f1a8b706db))
- **recipes:** an agent turns on a recipe it built from words when nothing it does leaves Slatebox ([c8d7ecb4](https://github.com/Slatebox/slatebox/commit/c8d7ecb446eddb69c64cf449d7429908d482f473))
- **mermaid:** marks at least 20 high; state oracle reads the top level ([366d42eb](https://github.com/Slatebox/slatebox/commit/366d42eb2d70282e48fd450bdf828532d34e8b91))
- **recipes:** a recipe's class, state, ER, C4 or architecture diagram is drawn as Draw Mermaid draws it ([f7e44a38](https://github.com/Slatebox/slatebox/commit/f7e44a38e614bce6962fbdcb0ccec31707c917b7))
- **mermaid:** names given twice, links, exports Mermaid reads, boards without rules ([de03e632](https://github.com/Slatebox/slatebox/commit/de03e6328493627419f4e0368c1795e376771de3))
- **embeds:** view-only links only, extra reader parameters ignored, drive links as the slate's own address, the right reason, fewer reads ([f4056082](https://github.com/Slatebox/slatebox/commit/f40560828d7a92e851109c0e165ed20df5d4641f))
- **embeds:** a signed-out visitor in a frame on another site is admitted when the browser drops the guest cookie ([c628e85b](https://github.com/Slatebox/slatebox/commit/c628e85b544007464e9ac9506f506f0ccc4e2b10))
- **starters:** a launch plan's agent starters are ones it can do ([aefc05dc](https://github.com/Slatebox/slatebox/commit/aefc05dc2b83d5f5c8e68bc980d6fbe73327d98e))
- **notes:** boards made before the card look keep it, kit cards follow the slate, imports keep the whole look and the team preset ([30c161b9](https://github.com/Slatebox/slatebox/commit/30c161b9fa56cc3e75d62b30eaa209c0bc00b095))
- **recipes:** the kept-notes panel's webhook phrase reads once, and focus moves into the panel ([fa88ba6c](https://github.com/Slatebox/slatebox/commit/fa88ba6c349119490d698bf5eb96a71075c2682e))
- **import:** what to draw goes with the plan request only, so building the plan as planned costs nothing ([512e9147](https://github.com/Slatebox/slatebox/commit/512e91479aed37107f50861da7d7843b07f92c11))
- **import:** a wordless frame that holds nothing is left out of the agent's draft, with its lines ([e8232c64](https://github.com/Slatebox/slatebox/commit/e8232c64c1d9cef67160c0e62a2b843e7fe4fc46))
- **exec:** describe's index fits its 40,000 with dot voting bound ([757f43cb](https://github.com/Slatebox/slatebox/commit/757f43cbd512711a916fe4d83c9f5ec65217307e))
- **voting:** review fixes — starting over asks first, board cards take dots, a cheap feed, one summary per vote ([7d780009](https://github.com/Slatebox/slatebox/commit/7d780009161aba825db1c3fd7fc9169f39924a40))
- **voting:** a too-fast dot answers 429 with retryAfter (and Retry-After) on every surface ([67095a5c](https://github.com/Slatebox/slatebox/commit/67095a5c4e8a7cbe7893a25a3930af727426d647))
- **app:** link safety in its own component; the gate page uses AppPage's title row ([8041559b](https://github.com/Slatebox/slatebox/commit/8041559b201078ce0dde3cd064cf6e898d4a9cd7))
- **trash:** a new slate takes neither the share id nor the id of one in the trash ([12cfeef8](https://github.com/Slatebox/slatebox/commit/12cfeef8daa6306ed59b008c6dce39067707813f))
- **sharing:** review fixes — a trashed slate keeps its address, per-link password cap, one purge, live access ends ([27e4b400](https://github.com/Slatebox/slatebox/commit/27e4b4004a773360651e6d713e54b14fd10a7b28))
- **sharing:** an edit link with an end date keeps a visitor's edits and offers to join until it ends ([99f7d32a](https://github.com/Slatebox/slatebox/commit/99f7d32a02bc94bf4c849550b802d541fba18582))
- **actions:** shorter first sentences for invites.protect and trash.*, so describe's index stays in its budget ([122cf983](https://github.com/Slatebox/slatebox/commit/122cf9831ec0add4a553fa99b3dfdddf8d459b79))
- **actions:** trim the trash and link-protection index lines further (describe budget) ([cff3c97a](https://github.com/Slatebox/slatebox/commit/cff3c97a8424106d1835f6b31e71fde725a490b9))
- **describe:** index summaries cut at 90 characters, so the index of every method stays within 40,000 with sharing safety bound ([3b258ac1](https://github.com/Slatebox/slatebox/commit/3b258ac1dd623b2b6b9ae0a63dc2c0c4e1dc29d4))
- **voting:** the bar's model is voting-bar-model.mjs, so './voting/VotingBar' names one file ([0fb17ada](https://github.com/Slatebox/slatebox/commit/0fb17adaa857974554fcf4414bad67e16be7d2b7))
- **export:** a diagram file's text inline up to 60,000 characters; a Mermaid refusal is plain ([d3edc5ab](https://github.com/Slatebox/slatebox/commit/d3edc5ab59aa200159f53700f1d9807a5f344786))
- **export:** a text-only note keeps its place and size in an Excalidraw file; contract regenerated ([fd5fcd53](https://github.com/Slatebox/slatebox/commit/fd5fcd53307643b3664f1c4576b7c7d220e2e895))
- **import:** a link is fetched within one deadline however its bytes arrive; Markdown is a document the agent reads ([a39d5176](https://github.com/Slatebox/slatebox/commit/a39d51764b21a8fcbc2ba6fbe7beba5a1dd15a94))
- **governance:** the team agent policy fails closed, covers generated pictures and the operator's workshop model, and probes log nothing ([da5edf79](https://github.com/Slatebox/slatebox/commit/da5edf79149da40e5b083b01767563e1be72189c))
- **presentations:** the server builds a PowerPoint file in a worker thread, with a size and a time cap ([aaede3d2](https://github.com/Slatebox/slatebox/commit/aaede3d2f8e1ebc27d3c21e475543697d8447883))
- **describe:** index summaries cut at 80 characters, so the index of every method stays within 40,000 with private ideas bound ([bc3467b3](https://github.com/Slatebox/slatebox/commit/bc3467b39224390ba3850a63b6f4f275fa50aee1))
- **ideas:** the bar's model is ideas-bar-model.mjs, so no two files differ only by case ([b1f5748d](https://github.com/Slatebox/slatebox/commit/b1f5748d438aff954dc8328aaa49a4ef49e6cea6))
- **ideas:** Group ideas arrives as a Keep/Discard draft, never saved by the agent ([0edab901](https://github.com/Slatebox/slatebox/commit/0edab901805147288bb6386eeac6fa6c2f594b85))
- **presentations:** the PowerPoint builder spreads no object, so the worker runs it from a built server bundle ([9bb365c2](https://github.com/Slatebox/slatebox/commit/9bb365c24262db8341bbacbe6f9ccae085954ded))
- **guests:** say why a guest session is refused (per-address cap), and let a shared staging deployment raise the cap ([b15c3e87](https://github.com/Slatebox/slatebox/commit/b15c3e879f16ef6f0723e090e3ef6af0e65c9620))
- the red suite groups (pro, security, self-host) after the projects, architecture and MCP directory ships ([6218499b](https://github.com/Slatebox/slatebox/commit/6218499b4117200df586dfadc079b53df433afb9))
- **self-host image:** mongod gets room for its files; image tests follow the app as it is ([3efdad56](https://github.com/Slatebox/slatebox/commit/3efdad56df73adf34fa235ac15f981804392bd7d))
- **self-host:** the image's SLATEBOX_AI_CONFIG feature list takes vision.diagram ([00a9bbb3](https://github.com/Slatebox/slatebox/commit/00a9bbb34f418988b7433758f2516e832c962f5c))
- **tokens:** recipes:grant's consent words fit the plain-words rule ([8b94c670](https://github.com/Slatebox/slatebox/commit/8b94c670a0f9046afb234ab057ed7adffba88403))
- **deps:** react-mentions takes the same @babel/runtime 7.29.16 as the app ([4ac70d08](https://github.com/Slatebox/slatebox/commit/4ac70d083df4d0f05e7868f11c264c4a32f49263))
- **ai:** DeepInfra requests send pictures as image_url parts ([322b3592](https://github.com/Slatebox/slatebox/commit/322b3592fc15757f21c2125399c170fd907be493))
- **present:** a deck with a look plays again (isBakedDeck import restored) ([0609d5a7](https://github.com/Slatebox/slatebox/commit/0609d5a7dae377887e71e54f8b7536c832bad962))
- **shapes:** settings panel icon credits follow the slate; Azure names with a stray space ([b142110f](https://github.com/Slatebox/slatebox/commit/b142110fa043dc4e4c21f90afcd258c51f5507e3))
- **comments:** mentions keep their markup under React 19; the edit box works again ([66bf5f7b](https://github.com/Slatebox/slatebox/commit/66bf5f7b5f459d481c25f64ddeea0eaa98523734))
- **canvas:** the + dock stays open when a pointer lands on it and clicks at once (React 19) ([fd2c8ab5](https://github.com/Slatebox/slatebox/commit/fd2c8ab53e6a269e098458243c34c4c7e341196b))
- **readme:** plain positioning line first, hero below (fix forward, red main) ([f4a91945](https://github.com/Slatebox/slatebox/commit/f4a919453923405544f0aa43abfd2d02235ebfd8))
- **offline:** a page's lazy code always comes from the page's own build (modern/legacy), whatever the User-Agent ([14803f9b](https://github.com/Slatebox/slatebox/commit/14803f9b69862ed878144d9ef6b4a8210de8675c))
- **present:** a deck with a look plays again; live and walkthrough decks arrive ([8a1a64f2](https://github.com/Slatebox/slatebox/commit/8a1a64f2ddb49e2031e37fe61590eaaca38b887d))
- **offline:** sw1 fix forward: the page's build reaches its import() requests (meteor/fetch hook + cookie) ([3e9f24b3](https://github.com/Slatebox/slatebox/commit/3e9f24b30267661a21f3f267800c221f81de025a))
- **architecture:** no silent drill cut, no single-file boxes, labels clear of icon and link badge (arch redesign S0) ([fc572b88](https://github.com/Slatebox/slatebox/commit/fc572b880d52805c7be7f16d66c08303da259e39))
- **suggestions:** Keep and Undo take notes with custom outlines (architecture views, agent drawings) ([11296586](https://github.com/Slatebox/slatebox/commit/112965867d4fa0f22e3c272c1278faea488aea1e))
- **growth:** say what the agent's own example is and keep its new cards in sight ([d07c7e84](https://github.com/Slatebox/slatebox/commit/d07c7e848203e6c7d5a944ff2e06d6d2ef852944))
- **growth:** the agent's example is its own turn, real goals with owners, and Keep stays on the canvas ([35052e95](https://github.com/Slatebox/slatebox/commit/35052e95e2f4bf7a0fe56b52bd7338a810fab48c))
- **live:** scope Live's "two rows" checks to Live's parts; document walkthrough.listen ([e7eabf84](https://github.com/Slatebox/slatebox/commit/e7eabf84d63534e99e449db6228d7288664de4d9))
- **architecture:** polish the views: icons in their own band, one legend card, labels clear, fewer crossings ([cf78a92b](https://github.com/Slatebox/slatebox/commit/cf78a92bcb7a6cab9957272b4c44fe1116a1d96e))
- **growth:** goals whose names hold "to" are added, and the after-Keep spec finds the message box ([a794083c](https://github.com/Slatebox/slatebox/commit/a794083c85d40c93b6328b5fa1cdf9089972f152))
- **auth:** a guest who signs in becomes the member (the sign-in page no longer sends a guest away) ([c728eb82](https://github.com/Slatebox/slatebox/commit/c728eb82353ac0be8d391452443924424252fcbb))
- **server:** app servers starting together no longer stop on a duplicate settings key ([159e3b88](https://github.com/Slatebox/slatebox/commit/159e3b886a8d9a6ec29131e80b5c4d0a06c6fb37))
- **start:** the start conversation's switch is enforced by the server; the talk is its owner's ([7e6dc275](https://github.com/Slatebox/slatebox/commit/7e6dc275e9cc5612a4a95924f728327d6a8e0c2d))
- **site-reader:** a site that did not answer is kept for ten minutes, so later turns of the talk do not wait on it again ([5f9575c6](https://github.com/Slatebox/slatebox/commit/5f9575c66976eaf979b4a092c612225bd854e437))
- **present:** dim toward the ground, kept decks keep their style and order on slates with boards, no install offer over a presentation, rename a presentation ([368b97be](https://github.com/Slatebox/slatebox/commit/368b97be91a07c7ec2287cbab4e1187028b3cb2e))
- **present:** a kept stage deck plays on its saved background; boards arriving later never reshuffle a kept deck ([5f87c3bc](https://github.com/Slatebox/slatebox/commit/5f87c3bcf32c86df10d3ca074dd9a3d02b7ad8f7))
- **present:** a kept deck opens with its own name in the presenter's bar ([87d85df8](https://github.com/Slatebox/slatebox/commit/87d85df81d74d9b434e48c3f7e13fa7bf072d407))
- **present:** the stage's canvas is painted in the deck's saved background too, so no white shows around a kept stage deck ([a6d51ed7](https://github.com/Slatebox/slatebox/commit/a6d51ed7866e7db224da8cee8c773b80fe8e9eed))
- **start:** the first turn finds the site a brand name means; job tiles open the talk too ([9e81ad20](https://github.com/Slatebox/slatebox/commit/9e81ad204c1f265aaff73fe1e2c4cb9622497270))
- **present:** the live stage plays the notes a board draws, so a kept deck's board steps show the boards ([923842a8](https://github.com/Slatebox/slatebox/commit/923842a8461e38f35bb63a87fba3a1f0c5dccf8f))
- **slack:** answers only the asker sees, kept a day; only the asker approves Slack's cards ([8d79a336](https://github.com/Slatebox/slatebox/commit/8d79a336ebdb7a855f3b1c46cc46424a3a88aa2e))
- **auth:** social sign-in review: Google links only on addresses it still vouches for, no dead buttons, no parked tokens ([07ae8947](https://github.com/Slatebox/slatebox/commit/07ae8947706e1a7bb3d6ed7cc62d944e8c920541))
- **present:** a slate opened straight into Present takes its boards onto the live stage once they are drawn ([878b2640](https://github.com/Slatebox/slatebox/commit/878b26401dec19efb29b1e334cd0956e95364670))
- **recipes:** board words fit the engine's 80 characters, so a long merged title no longer pauses Living architecture ([0ac70e26](https://github.com/Slatebox/slatebox/commit/0ac70e261cd7a17c714fcff5621ba66e8057ac66))
- **architecture:** no empty API surface slate; a library's parts drawn by role ([6fc10b66](https://github.com/Slatebox/slatebox/commit/6fc10b66dfc273d80dd2420f4a4a9cb4c2e364f3))
- **auth:** stand-in provider only ever answers for probe accounts; merged empty account drops its project shares ([5b463b94](https://github.com/Slatebox/slatebox/commit/5b463b94bfdbe2923e901a1491f6c1d7a4ebbba5))
- **architecture:** drill links open their slate on one click or tap; the sync panel is a docked chip the fit keeps clear of ([edce2a30](https://github.com/Slatebox/slatebox/commit/edce2a30b0edbad295de20dfd8d138aa5d1fc9e2))
- **library:** review fixes for the new slates: words off the edge, board cards as stickies, level arrows ([f0e86c66](https://github.com/Slatebox/slatebox/commit/f0e86c665e1130b81f49cc15508c58a8321d6e01))
- **library:** agents read a weighed board as people see it (lean, card weights) ([7e01172c](https://github.com/Slatebox/slatebox/commit/7e01172cca6a3d503388a0adbe1c468b0b1f85f1))
- **architecture:** modules that define collections are drawn as the part's data model; self-host is one word ([fcce3e44](https://github.com/Slatebox/slatebox/commit/fcce3e44368dea19027833b79ce79737976361fa))
- **architecture:** lines go around the boxes, labels keep off line ends, gaps grow with labels ([a4659912](https://github.com/Slatebox/slatebox/commit/a4659912b676200070db0f3f8f52b39bf40056d9))
- **architecture:** the router copy follows the engine's review fixes ([558945c5](https://github.com/Slatebox/slatebox/commit/558945c5c06e4d6f9485b846845e3e8eeaff1eed))
- **canvas:** nested slates review: Enter still types in a note you edit, embeds keep new tabs, drill lines step the trail ([2a573eb4](https://github.com/Slatebox/slatebox/commit/2a573eb41c764cf8aeaf53c7612a08b3adee667b))
- **architecture:** no Architecture wrapper folder; each repository's folder named after it, straight under the project; old layouts move on the next run ([43828e2c](https://github.com/Slatebox/slatebox/commit/43828e2c523f39b15c67f2990613134e8c06ddd2))
- **architecture:** pages read well on GitHub; a person's README.md stays; Run now commits nothing when nothing changed ([64b96d62](https://github.com/Slatebox/slatebox/commit/64b96d628607ac970818917d6f7cf852e2528ff2))
- **architecture:** public view reaches the drawing only; join requests only from the team's own slate ([2106454b](https://github.com/Slatebox/slatebox/commit/2106454b2ab30a567f8a80ebc91986679b9d0d8c))
- **architecture:** placeLabels keeps both rules after the merge: routed line ends as obstacles, port zones as cost ([ef80344f](https://github.com/Slatebox/slatebox/commit/ef80344f67e7a68c418457c083463231cf22c11e))
- **library:** the release readiness slate's check says "migration from 4.1 tested" (no-plans lint: no user-facing "upgrade") ([abd96e06](https://github.com/Slatebox/slatebox/commit/abd96e0676ddd180316bba3a9224d6b0730a6bbb))
- **trash:** empty the trash reports partial failures instead of losing the count ([d4ed94b1](https://github.com/Slatebox/slatebox/commit/d4ed94b19e6c97bb4f5439bb5d3993fd402c8a32))
- **trash:** no shadowed name on the Trash page ([0a284e7a](https://github.com/Slatebox/slatebox/commit/0a284e7a003fed4d8eac905e3583e1922f31cf51))
- **profile:** Models tab review: aligned columns, no false voice hint, connect always reachable ([7dec591e](https://github.com/Slatebox/slatebox/commit/7dec591e9bca88e1bb0b9e5d7c05f614e06dff49))
- **library:** a recipe card says when it repeats, not "Built into Slatebox" ([ceb88381](https://github.com/Slatebox/slatebox/commit/ceb88381c0f5ab648eff483d020ba24740c63716))
- **library:** a recipe's repeat words never claim more than it runs on ([bca963df](https://github.com/Slatebox/slatebox/commit/bca963dfae103a9c2c3057bdcec87ca0e78a0578))
- **gamma:** always ask first, name the credit cost on the card, and end every wait in plain words ([ae1c96cb](https://github.com/Slatebox/slatebox/commit/ae1c96cb402bdd0bcc30adf053d4962b48045ff1))
- **mcp-apps:** show_slate opens readable; mind maps drawn on both sides of the root ([d117379c](https://github.com/Slatebox/slatebox/commit/d117379c8849e2875ed3428a40887736da2179a4))
- **mcp-apps:** show_slate opens large maps on a branch, sizes its inline frame to the slate, draws notes' own outlines ([62187872](https://github.com/Slatebox/slatebox/commit/621878725f258a8fa37f79f854045bd48221bdcc))
- **export:** hosted export links open in the browser; the server sanitizes a hosted SVG first ([687f7db4](https://github.com/Slatebox/slatebox/commit/687f7db493e2debff47a924654ada5e594278461))
- **export:** sandbox every non-PDF file at the CDN; refuse image()/src() loads in a hosted SVG ([afb96f02](https://github.com/Slatebox/slatebox/commit/afb96f02879e530fe76e1a24004d270f15199edb))
- **export:** the export tab shows its steps, pictures keep the slate's faces and leave out cursors ([6d453f01](https://github.com/Slatebox/slatebox/commit/6d453f012c0e1214cb5ef5125a768c1f9d79f7bd))
- **export:** read a style attribute's faces after its entities; nothing in a face rule ends its string or style ([bdb9a932](https://github.com/Slatebox/slatebox/commit/bdb9a932f333a7bbdb30d36846ec30bb6a1b1bf2))
- **export:** the engine's own picture where none can be drawn here; export tests follow slatePng ([9e22900e](https://github.com/Slatebox/slatebox/commit/9e22900e821c9287cebca702273b06598110edae))
- **export:** the export tab says when it is slow, when the slate's page closed, and links the result when it cannot open it ([3bff5ef1](https://github.com/Slatebox/slatebox/commit/3bff5ef1d023a4d88e46a3b652e1304772b222d2))
- **connect-links:** replace a dead Vanta docs link and five redirected vendor URLs with their final pages ([9db98ca9](https://github.com/Slatebox/slatebox/commit/9db98ca9a5ff7d7a604c25639436be50fd7de191))
- **integrations:** review fixes: Set up always works in a sheet, a search survives its sheet, the sheet keeps its title while it closes ([4f243017](https://github.com/Slatebox/slatebox/commit/4f2430174d55ca279e023a72908cab495f558a08))
- **offline:** never offer to install; offline works in a normal tab ([f80de9fa](https://github.com/Slatebox/slatebox/commit/f80de9fa08d0de3c4393724d8f8dbeb83eea0a7d))
- **canvas+drive:** one stack for the canvas corner; Google Drive saves the slate ([a091eaa5](https://github.com/Slatebox/slatebox/commit/a091eaa5bf61fdc4211373eadd5065970718aedc))
- **connectors:** a native integration's known changes come from its built-in card ([0989f1a5](https://github.com/Slatebox/slatebox/commit/0989f1a59db955b91b2b89e0921c20c96e867e85))
- **drive+corner:** review fixes: the Drive save is its inviter's alone; only real sends make a card; the dock clears a huddle's tiles ([8a6ef812](https://github.com/Slatebox/slatebox/commit/8a6ef812618a4425de38549419ac7892f1fd82a8))
- **canvas:** the corner dock tells the camera's fit when its chips move ([7744713b](https://github.com/Slatebox/slatebox/commit/7744713b282953848f9ca3305ecfe266d44d4854))
- **canvas:** the corner dock clears a phone's Undo/Redo column and never squeezes the recipe row ([4d4376de](https://github.com/Slatebox/slatebox/commit/4d4376de1b72e8d9e66ecad849bbfe51986c59ad))
- **connectors:** review of the merged Drive/Gamma planning: reads stay reads, no planner-written decks, no slate saved for a summary, credits named ([f48b0f27](https://github.com/Slatebox/slatebox/commit/f48b0f27df7b991a9f530965c630dadbb5ef0b3c))
- **lines:** every picture of a slate draws the canvas's lines (under the notes, around the boxes) ([1c9b4e2b](https://github.com/Slatebox/slatebox/commit/1c9b4e2b3328d52b055ff761e12bda246c428433))
- **mcp-viewer:** a chip behind each routed line label, so a line through its label stays readable ([5ab011ce](https://github.com/Slatebox/slatebox/commit/5ab011ce73e0a2e350ccfd4e3203201c8cbe88a7))
- **picture-import:** stacked stickies sit side by side; green stickies are Sage ([2439d363](https://github.com/Slatebox/slatebox/commit/2439d363d9afdba807e8ad3fdbf869bd0e86ce08))
- **picture-import:** whiteboard stickies are vivid, the + menu's Sticky Note, board-sized; headings readable; line labels kept ([f4eca674](https://github.com/Slatebox/slatebox/commit/f4eca6740aa1d8c764369f3c114f4294a8e2c0bb))
- **picture-import:** a whiteboard's words sized as the photo shows them ([f86c28bc](https://github.com/Slatebox/slatebox/commit/f86c28bcdc3fca1328d595546fc5d8da54721117))
- **connectors:** sign-in popups end by the server's word, not the window handle ([e143f5e2](https://github.com/Slatebox/slatebox/commit/e143f5e2c9b5ba2c4c5f8fdfdfae64c30d3a9bc6))
- **connectors:** a sign-in canceled while it starts does not send the window on ([43e7c96b](https://github.com/Slatebox/slatebox/commit/43e7c96b6a1233b08b8dd493b35feb6522dd47b3))
- **connectors:** a real popup close is said within seconds again, where the page has no hint ([9dc85e1e](https://github.com/Slatebox/slatebox/commit/9dc85e1ee13a73f59f2be8147d8c05668b11919d))
- **export:** a hosted SVG keeps fills that point at ids beginning with a digit (the engine's pattern and gradient UUIDs) ([9c83c90c](https://github.com/Slatebox/slatebox/commit/9c83c90cafe0f84a311b32d9cdf172f656dcbec4))
- **nested-slates:** arriving leaves the keyboard with the canvas, Alt+Up works, and a phone tap reaches the sheet ([9416fff3](https://github.com/Slatebox/slatebox/commit/9416fff30e5f684aeda169bdbb27e0717eae6794))
- **nested-slates, routed-paths:** review fixes: a curve through a note counts, the reading matches the report, Alt+Up never nudges ([8d3e3c71](https://github.com/Slatebox/slatebox/commit/8d3e3c71783b82d58425d51ccdcb78a6ed146d04))
- **integrations:** open on Browse all when nothing is connected; Connected and Agents list what is left to connect ([81ba84e1](https://github.com/Slatebox/slatebox/commit/81ba84e1e67b59777105c7f81ab712673ee03141))
- **integrations:** pick the opening tab once every status has answered, then hold it; Agents to connect skips tiles already connected ([d8363bcd](https://github.com/Slatebox/slatebox/commit/d8363bcdd3d2a30db7e592a64c2f4ef1c5791112))
- **notifications:** the bell header wraps on a 320px phone instead of clipping Mark all as read ([731ef0ae](https://github.com/Slatebox/slatebox/commit/731ef0ae35bb2417b6d8a4545b1b01b94f263726))
- **gamma:** "Making it in Gamma..." until Gamma says completed; the finished gamma lands shown in place ([3d680376](https://github.com/Slatebox/slatebox/commit/3d6803764706cc6f3a765425b13c58eaffee6f98))
- **gamma:** a slate that refuses the note shown in place still gets the gamma's link note ([caac8e6f](https://github.com/Slatebox/slatebox/commit/caac8e6f53bb6efb1d5647970a14d56dd90d744f))
- **gamma:** fixed values stay plain (a dotted key names an object's field); the gallery line fits ([f96704a8](https://github.com/Slatebox/slatebox/commit/f96704a86c2af10f040f98d573c9d2b94d4c9a2f))
- **uploads:** every multer error is a 4xx, not a 500 ([30443e83](https://github.com/Slatebox/slatebox/commit/30443e83db606487e0eb6b12cd0cdf6ac24396e9))
- **photos:** a damaged PNG is refused on purpose, and a test says so ([65dda877](https://github.com/Slatebox/slatebox/commit/65dda877f7a1ea4a608d4b70df6229bc31cee027))
- **connection:** say "offline" only when offline; quiet reconnects, saved confirmation, gentle rollout drain ([730a0c63](https://github.com/Slatebox/slatebox/commit/730a0c632b03615582f3dd9e963d888671bf4a3c))
- **connection:** lint (no new eslint errors in the changed files) ([ace6c7c1](https://github.com/Slatebox/slatebox/commit/ace6c7c156ecd55ca880d474917e576e7a25480e))
- **connection:** lint: readyz returns, metrics reservoir, probe/recompute cycle ([f7374387](https://github.com/Slatebox/slatebox/commit/f73743877560215a9ed319dbbfbcaad3f6c98cb6))
- **connection:** review: say offline within a second of losing the network; no chip flap on focus ([47b2c2a2](https://github.com/Slatebox/slatebox/commit/47b2c2a2c59f7667031718942ef836f7fe981b3a))
- **canvas:** notes a recipe keeps are not edited until Stop updating; Draw in the + menu; the + menu's row whole and readable ([304696ed](https://github.com/Slatebox/slatebox/commit/304696ed872c0a922d7204284a1cd1a5cb1d5acd))
- **architecture:** the legend card is one note; words centred, an icon and its words as one group; the link badge inside the note ([6fe8d49c](https://github.com/Slatebox/slatebox/commit/6fe8d49c8ede27df9761cf0bacf9cbbdebdba259))
- **canvas:** review: kept notes are not reshaped or deleted by a mixed bar; their bar as wide as its words ([5c503262](https://github.com/Slatebox/slatebox/commit/5c5032625f5c9b414feb5bfffa1a1c8d551393ab))
- **places:** Save to rows keep to their card; Connect rows say Not connected yet; a card's sends line ends its sentence ([0f8c7756](https://github.com/Slatebox/slatebox/commit/0f8c7756a519e7670b991ad8c4ca0e35e952dab7))
- **places:** review: Add as step finds the result note; places.run never invites with the whole slate by default ([2d60444b](https://github.com/Slatebox/slatebox/commit/2d60444b447f3a904b1d3d597bab16b61e8b89d4))
- **create_slate:** draw flowcharts in layers through the Mermaid layout, decisions as labeled diamonds, named by a title row ([86fa9869](https://github.com/Slatebox/slatebox/commit/86fa986978f17de89297e004efdc854b1ddbfa7c))
- **create_slate:** name a flowchart however an agent writes it; numbered rows lose their numbers ([7f0aef7e](https://github.com/Slatebox/slatebox/commit/7f0aef7ed5cca24d1241c49df43bb8cd8d66671c))
- **places:** places.list works when the server wires nativeOn as a plain function ([22838af3](https://github.com/Slatebox/slatebox/commit/22838af3d99ad13ae53d60b44c2b51c359e30c6a))
- **teams:** leaving one team leaves its drives and its export; cap holds on accept ([0c3e4bb1](https://github.com/Slatebox/slatebox/commit/0c3e4bb104e39b812d545eefe2a0c96be8fb7c09))
- **connection:** say "offline" only when offline; quiet reconnects, saved confirmation, gentle rollout drain ([4c50a100](https://github.com/Slatebox/slatebox/commit/4c50a100fc20d6e8b24b285a16558c0a496ea2a8))
- **connection:** lint (no new eslint errors in the changed files) ([680bd146](https://github.com/Slatebox/slatebox/commit/680bd14676d3e228eb47ff0bdb3b6273d69ede18))
- **connection:** lint: readyz returns, metrics reservoir, probe/recompute cycle ([77e2d2ec](https://github.com/Slatebox/slatebox/commit/77e2d2ec9f1d0885efa62985e8dfbc0aa640a4ed))
- **connection:** review: say offline within a second of losing the network; no chip flap on focus ([b4011f3e](https://github.com/Slatebox/slatebox/commit/b4011f3eea437a8d60fb8261d2bcb30400125a72))
- **connection:** quick reconnects are quick; edits held by a starting slate still end in "All changes saved" ([121ff9bb](https://github.com/Slatebox/slatebox/commit/121ff9bb07340a5f765ca306d47624ec327ad134))
- **connection:** review: held edits are counted however long the live document takes to start ([d773be50](https://github.com/Slatebox/slatebox/commit/d773be503a9e08c25fc3a21f272b3c9e9da15804))
- **architecture:** the router copy follows the engine's split (orthoElbows.js -> ortho-elbows.mjs beside ortho-route.mjs) ([d9645b52](https://github.com/Slatebox/slatebox/commit/d9645b5271bbe4001169cae52e529319634eef9a))
- **infographics:** Bold Navy's blurb says what the specimen shows (white headline, teal marks) ([d86045ba](https://github.com/Slatebox/slatebox/commit/d86045ba3fc1795f8dcfb4e497f5ae6c3b533c2a))
- **infographics:** ask the server for subsets of the theme fonts only ([d088f5d0](https://github.com/Slatebox/slatebox/commit/d088f5d01727a5a30b6e0f9ce2c4d04d4028822c))
- **infographics:** integrate sections, styles, agent and export ([1148661d](https://github.com/Slatebox/slatebox/commit/1148661df17b808d89eb7d9f41c6aa3a384079d6))
- **infographics:** PowerPoint keeps the words of transparent text boxes ([824514c0](https://github.com/Slatebox/slatebox/commit/824514c0fc6b674b0dacfff0001be3bbb885974b))
- **infographics:** security review: Keep saves the record, only the person approves, Canva is the person's ([2cd96faa](https://github.com/Slatebox/slatebox/commit/2cd96faa841c0bad58cb45d6899a6b9454a1059b))
- **export:** the Save to host's header names no vendor (places lint), the infographic card's send described by kind ([f309bac6](https://github.com/Slatebox/slatebox/commit/f309bac61318bac46bbaa57865606e22e848dd75))
- **welcome:** the welcome prompt no longer names the removed infographic intention ([de43cc5f](https://github.com/Slatebox/slatebox/commit/de43cc5fd052f4e448c1a7ad7461a2bec5f2d995))
- **actions:** who may call is answered before the infographics flag ([8185aa8a](https://github.com/Slatebox/slatebox/commit/8185aa8ad39291377ba2badfc8949ddd6019e498))
- **welcome:** the welcome kinds build charts from notes, never raw SVG; a picture that still arrives is logged and said ([68249257](https://github.com/Slatebox/slatebox/commit/68249257223a0205a28a233bdf86d7e4bab7e246))
- **ai:** presentation plans get 30 s (was 17 s), and our own deadline says the call took too long, never that the model could not be reached ([11ca21e3](https://github.com/Slatebox/slatebox/commit/11ca21e361b7735efe9017515e486f313a139131))
- **places:** a gamma lands as itself, shown in place: the card says "An embedded Gamma deck on this slate" ([5312aac0](https://github.com/Slatebox/slatebox/commit/5312aac0241b3251b3db1fe274c0a08ece99f23c))
- **welcome:** the slate's first words say up front that setIntention is required (Muse takes only tool_choice auto) ([7f5964ba](https://github.com/Slatebox/slatebox/commit/7f5964ba320d32e366acd6b808716b422395abce))
- **places:** Connect opens the app's steps tab (never a blank one); Save to keeps Show hidden when every row is hidden ([1939fc13](https://github.com/Slatebox/slatebox/commit/1939fc1325f2943212cba46d68a8ae2a4491f491))
- **places:** review of slice 2: Connect opens Integrations on this origin (http too), a blocked tab keeps the slate open, hide is one atomic update, the person's place methods are rate-limited ([d05197c4](https://github.com/Slatebox/slatebox/commit/d05197c49b200b09f4e8d7aba8848d506bcdbff0))
- **infographics:** G1 - price a run whole before its first call, strict plans, mount the picker ([fb549d89](https://github.com/Slatebox/slatebox/commit/fb549d89f335f366e5c9fb2cb667f4e03fa1448d))
- **places:** Hide closes the Present menu so its Undo can be reached; the discover spec waits for the new slate's first save ([2a112f5a](https://github.com/Slatebox/slatebox/commit/2a112f5a43eba4d7a071e1981145cd5ecebd5988))
- **places:** a brand-new slate's places are 'not ready yet' until its first save, asked again, never an error or a kept empty list ([9247e0d5](https://github.com/Slatebox/slatebox/commit/9247e0d57bbc6d805dbb169c75daf37258c14d7f))
- **ask-slatebox:** the message box is named "Message Slatebox" on the input itself, whatever its placeholder says ([04ef8bfc](https://github.com/Slatebox/slatebox/commit/04ef8bfc628f15910979be88a65cf70a86ab43a4))
- **infographics:** G2 - provider-safe plan request, honest cut-off plans, Ask Slatebox makes infographics ([57db1cdc](https://github.com/Slatebox/slatebox/commit/57db1cdc771d1cecba16a2814613f599ec29ab4b))
- **ask:** notes land as the model meant them: line breaks, heights, no overlap ([a5e208c4](https://github.com/Slatebox/slatebox/commit/a5e208c487926b3dcc8c092bc0af9b4f2386eae9))
- **infographics:** the hold no longer adds one unanswered call ([41c93ec5](https://github.com/Slatebox/slatebox/commit/41c93ec5a9f87fc995ab47ec69bc2f01ffe7bc13))
- **ai-control:** retried attempts get their own column, not counted as failures ([e365c7b0](https://github.com/Slatebox/slatebox/commit/e365c7b0abc0399c1c3a04903ccb47f43ec9e10e))
- **admin:** absorbed spend is never a top spender; its own line ([ff664ca9](https://github.com/Slatebox/slatebox/commit/ff664ca9ebecd23c25933eabde2942b57304c7c7))
- **ai:** a reasoning effort keeps the feature answer cap; aiAudit keeps the cap sent and thinking tokens ([02180853](https://github.com/Slatebox/slatebox/commit/02180853e51f2c621a57309d290a73cd57a0ef1b))
- **infographics:** G3 - a page fits one plan, asks stay infographics, readable titles, what the page will use ([e2968b80](https://github.com/Slatebox/slatebox/commit/e2968b80a2cddc04ba6af715c8d0481b6ec01df5))
- **infographics:** G3 - say what fitting the page left out, never silently ([181cf14d](https://github.com/Slatebox/slatebox/commit/181cf14dbaf17f35073c1021cddcef4d785285cc))
- **recipes/github:** a timed-out body read is a retryable GitHub error ([cc277000](https://github.com/Slatebox/slatebox/commit/cc277000e24378d99e60826131c9518fb9235aa8))
- **canva:** cap a slate's notes PowerPoint file at 12 MB before it goes to Canva ([cb2a8b5b](https://github.com/Slatebox/slatebox/commit/cb2a8b5bdba7b2bcce45c844f3aedd9f19df77f4))
- **import:** PowerPoint gets its recorded mark; Canva thumbnails only from Canva ([6a08e876](https://github.com/Slatebox/slatebox/commit/6a08e876352378e2e037fb3af0800edb30f334b6))
- **canva:** Save to and Import share the canva card: the import entry is canva.canva-import ([e23daf57](https://github.com/Slatebox/slatebox/commit/e23daf57afc25f19c913ae4900f13104951c95a4))
- **exec:** declarations name reserved-word methods validly (slates.delete, team.export) ([53a5cc5d](https://github.com/Slatebox/slatebox/commit/53a5cc5d459d5fcdbebce41a320bb47c8da20c22))
- **recipes:** full boards take a run's cards; one refused slate makes a partial run ([c000a151](https://github.com/Slatebox/slatebox/commit/c000a15167d1859f0214ca2046852bbc99606356))
- **conversation:** a look placed as a suggestion comes into view, and Keep/Discard sit in the reply too ([8b0b6076](https://github.com/Slatebox/slatebox/commit/8b0b6076d2e07da88663893e1867b9ce2bdd21d8))
- **suggestions:** Keep lands notes with artwork (every infographic look's Keep was refused) ([a6cdd11d](https://github.com/Slatebox/slatebox/commit/a6cdd11dfa6b07a5f604ca22c9978b8b0b4b6ef6))
- **undo:** slate-wide Undo and Redo put artwork back with its markup ([4d6dbddd](https://github.com/Slatebox/slatebox/commit/4d6dbddd5881dc62a3c0db18a6659dbad987e08f))
- **images:** OpenAI GPT Image models on the images API, a hero at low quality, priced from its tokens ([98b0995f](https://github.com/Slatebox/slatebox/commit/98b0995f21a44eb86d4a098e9c0979756452a087))
- **education:** true privacy claims, admin-consent decline lands on /schools ([5c2cac2b](https://github.com/Slatebox/slatebox/commit/5c2cac2b528328bdc94f99f6524de183e47f0ec7))
- **canva:** review fixes for the Connect API client ([d195d7d1](https://github.com/Slatebox/slatebox/commit/d195d7d1e2748bf6701b3cfb9330ec59d903a8f5))
- **canva:** a Canva client id must start with OC-; Admin-entered app read on the next use, environment stays the fallback ([8b9dbdfd](https://github.com/Slatebox/slatebox/commit/8b9dbdfdbb8dd6f268cf0f0769b377bcc1dc4fde))
- **self-host:** one-click review fixes (OS security updates, digest-pinned compose, quiet login check, docs) ([86e90642](https://github.com/Slatebox/slatebox/commit/86e90642d8851e475b0bfb9c190cb22adb9dc371))
- **rooms:** Join by phone train review fixes (wave 1) ([42dbafeb](https://github.com/Slatebox/slatebox/commit/42dbafeb756d66beaedc440a2ec6d8093bf03c3c))
- **rooms:** a lecture hall shares one network - 300 typed joins and 30 wrong codes a minute per address range ([7375e5bc](https://github.com/Slatebox/slatebox/commit/7375e5bce518a415a87fe9a888431b5990a8a809))
- **account-menu:** every hook before the signed-out early return (React #310 blanked the app on reload) ([26e09ba2](https://github.com/Slatebox/slatebox/commit/26e09ba285a406f1e6d5136017c60d40e2d50061))
- **rooms-load:** a token the server refuses is "could not run", never lost answers ([cb03e110](https://github.com/Slatebox/slatebox/commit/cb03e1105e2dffb6527d03cecc244ec2962ca3a0))
- **learn:** hold the AI 2010-2026 course out of the public library until the course player ships ([c9e0fdaf](https://github.com/Slatebox/slatebox/commit/c9e0fdaf28a73de525b8d71123b18f122d8af663))
- **learn:** hold Security awareness basics too (same old free-canvas Start course flow) ([784e6ea5](https://github.com/Slatebox/slatebox/commit/784e6ea5364079f5eefbab49b6333a547ed09e28))
- **learn:** course email review fixes; team report stays free ([d7a50e0d](https://github.com/Slatebox/slatebox/commit/d7a50e0dd1be3f4e2581efe4ca206a41a066103c))
- **infographics:** a count in the brief is the person's own, replies show no Markdown marks, room under a placed look's Keep all ([d21ecbe0](https://github.com/Slatebox/slatebox/commit/d21ecbe0dee4e499ff8864bb8a4c1577b927ca79))
- **lti:** refuse a student content-picker launch before any account or class is touched ([d258509b](https://github.com/Slatebox/slatebox/commit/d258509b0ccf85309a0b41cd9345d9eba51a43d3))
- **lti:** keep the LMS address off new accounts; no register page for an unmade link ([a822ebdb](https://github.com/Slatebox/slatebox/commit/a822ebdbfe13ed1be1cfcfdaadcddacc196cccb4))
- **classes:** single-use school sign-in codes, a working account link, no silent archive on a partial read ([e8f032ee](https://github.com/Slatebox/slatebox/commit/e8f032eedfcd751b8abe1b3873a2b815895c7f9f))
- **self-host:** SLATEBOX_AI_CONFIG accepts vision.roster ([74b6198b](https://github.com/Slatebox/slatebox/commit/74b6198b8613521104bd7d8fff9e3ce47fde9081))
- **classes:** last term's class shares with nobody new; copy forward copies only teacher and co-teacher slates ([13e6bab2](https://github.com/Slatebox/slatebox/commit/13e6bab2fedb21e2d17ecedf17b741150da92ba1))
- **learn:** a dropped answer chip stays where it was let go (the snapback) ([bc1756d1](https://github.com/Slatebox/slatebox/commit/bc1756d16bcc904b40cec72858dd5da32fad02e5))
- **launch:** first-visit papercuts from the Show HN / Product Hunt sweep ([89f50ebd](https://github.com/Slatebox/slatebox/commit/89f50ebd3850e15bbeabf177b62f0cddf529e9e8))
- **launch:** keep the pay sheet when a new account email already exists ([d27ae1d6](https://github.com/Slatebox/slatebox/commit/d27ae1d6adb5bf7146a201602537ba9e7486fe06))
- **share:** Share to Google Classroom only where it is relevant ([d6aed872](https://github.com/Slatebox/slatebox/commit/d6aed8722f536425f677043d395ca5c506ef1cce))
- **connectors:** a Cancel on the consent page reads as canceled, with Try again ([7c06c9bb](https://github.com/Slatebox/slatebox/commit/7c06c9bb75633799b417606b78e717bb3030d159))
- **classroom:** review - shared Google grant, write scopes, sweep record, honest copy ([96f13948](https://github.com/Slatebox/slatebox/commit/96f13948c07946a6fabc6473936ca42852b6c5d8))
- **classes:** a past-term class takes no new students (typed names, class code, roster sync) ([a107c634](https://github.com/Slatebox/slatebox/commit/a107c6341cf0d30df1e0c16d051c528a5251c9d9))
- **learn:** player actions pass the no-plans and MCP coverage rules ([40e5aac7](https://github.com/Slatebox/slatebox/commit/40e5aac7298c2d14900dbf6164edef43ccde5d2d))
- **learn:** the player's close recaps the road walked; no ghost Previous question ([b8c035e9](https://github.com/Slatebox/slatebox/commit/b8c035e9b9376482f60e3bef917f1172c01450c7))
- **learn:** Explore names the Copy this course to edit it button, not a drive ([95f6decd](https://github.com/Slatebox/slatebox/commit/95f6decd0441fd0ffe96b43e81b9e6924ec639a8))
- **learn:** the video step leaves room for its caption and credit; the close shows its scene on wide screens only ([8ddda54b](https://github.com/Slatebox/slatebox/commit/8ddda54b91078ee6b705287ca53a649b5b62fa4d))
- **learn:** course page reads the player's enrollment (learn.course) and the opening chapter's hero scene ([6c510cb6](https://github.com/Slatebox/slatebox/commit/6c510cb636a7ce8aa34b05f6e230bd85577b883b))
- **learn:** a path check's best score reads score/max when no percent is given ([20d2a633](https://github.com/Slatebox/slatebox/commit/20d2a63351f318fb6359b51596d991baafa63f5e))
- **learn:** About lists each credit once, with the course's own faces and art ([b2507c0a](https://github.com/Slatebox/slatebox/commit/b2507c0ae7ee232d69ab9e3e5591547084bcc0bd))
- **learn:** the AI course plays end to end in the player; video steps get their own headings ([2079a8db](https://github.com/Slatebox/slatebox/commit/2079a8db1d794e6bf142643f5e56220e2bb98f66))
- **learn:** the AI course description says Start course walks you through it (no copy to a drive) ([547ca4db](https://github.com/Slatebox/slatebox/commit/547ca4db1f24e4868cde2ea4d2473ecd6a409a7f))
- **learn:** signed certificates review: no profile DID, no VC for under-13 students, revoke without key or mid-issue ([fe5303d6](https://github.com/Slatebox/slatebox/commit/fe5303d68ee1ab13c73988ea9f2ecf7a02102f7d))
- **learn:** only Slatebox library courses are Slatebox-issued; under-13 learners by initials ([590a60c2](https://github.com/Slatebox/slatebox/commit/590a60c2a5255d217cff1b7f446ea98e9b73a867))
- **learn:** a built-in library course completed in the player is Slatebox-issued (OB3 x course player) ([eda91b08](https://github.com/Slatebox/slatebox/commit/eda91b0859dbb7bff93813ab7dcbaccd4e8b6459))
- **living-architecture:** notes a recipe keeps are locked to people; the API surface stays a tidy grid ([8c9e81ca](https://github.com/Slatebox/slatebox/commit/8c9e81ca1ee406624dc97c160eafda8e27f01a91))
- **recipes/infra:** call nothing missing that a cloud list could not show; fold PR impact only when fully covered ([91301434](https://github.com/Slatebox/slatebox/commit/91301434ba270724a43f38181fff203cb774f26c))
- **recipes/github:** the fold is reversible and narrower; Comment on pull requests off takes its permission back ([f4d6d026](https://github.com/Slatebox/slatebox/commit/f4d6d02681679df3136c189c5950001c62d23b0c))
- **recipes/infra:** drift never guesses names Terraform fills in or what a cloud makes itself; the cloud key keeps no idempotency trace ([a8b08cf6](https://github.com/Slatebox/slatebox/commit/a8b08cf6a7a4fee754292c1cd4f537aae9219e79))
- **recipes/github:** a pull request never replaces the default branch facts; an older commit is read whole; read-only proof ([fe41f041](https://github.com/Slatebox/slatebox/commit/fe41f04130ff9fc923353651c2f11e7ed8e49ab5))
- **infra:** drift never reads a cut-short run as removals; Scaleway key never follows a redirect ([87bfcad2](https://github.com/Slatebox/slatebox/commit/87bfcad2cb93ba89c54eb010c73945e4600bbf3d))
- **infra/k8s:** no snapshot body read before the token checks out; refusals per caller; owner-scoped snapshots; no watch ([4d57de62](https://github.com/Slatebox/slatebox/commit/4d57de621b47c7eb884a51cce1cff3e36515faa2))
- **infra/k8s:** keep no idempotency record of an install code or reporter token ([083db000](https://github.com/Slatebox/slatebox/commit/083db000c69fc88442e5a178dfec3b66c1c51987))
- **recipes/infra:** drift finds AWS, Linode and Scaleway resources by the name their cloud shows; defaults never drift ([5044fec4](https://github.com/Slatebox/slatebox/commit/5044fec421b998f56f3e26ba332cf216777653e7))
- **presentation:** Gemini 4 Neon as a working presentation fallback ([f4f19525](https://github.com/Slatebox/slatebox/commit/f4f19525e8148af94480ad5f98bddc83db967c86))
- **library:** a published infographic drops its slate-source links; the queue hides infographics when off ([4e7f51f6](https://github.com/Slatebox/slatebox/commit/4e7f51f6f3b93d9e23853c64138e22c01d2a45c1))
- **library:** an unpublished presentation never goes to the library by default ([4c6f09dc](https://github.com/Slatebox/slatebox/commit/4c6f09dc0db95adb287d195300f6b1cadf21d901))
- **canvas:** no pile on a note that goes up; an opaque breadcrumb on one line; the fit looks again after the zoom ([73df1efe](https://github.com/Slatebox/slatebox/commit/73df1efe22648464c5b1def51c9d8a074009545e))
- **library:** courses and infographics side by side (Play beside the card link, then Add to project; tabs and listed kinds name both) ([440f127e](https://github.com/Slatebox/slatebox/commit/440f127e98772bb85fedd59bbc71688eeee09620))
- **phone:** review fixes for phone slate making, and its e2e spec ([239c2867](https://github.com/Slatebox/slatebox/commit/239c28677001664c483ec0ee09b562adea0b05d3))
- **phone:** a slate the phone made lands fitted, with room in the bar ([cf65e084](https://github.com/Slatebox/slatebox/commit/cf65e084e00082929fad356ae0a55c70b8673b3e))
- **launch:** a pay link survives Create an account -> already exists -> Sign in ([efc83c6c](https://github.com/Slatebox/slatebox/commit/efc83c6c81c427d3f1b7b57250e6129dc37613a1))
- **routes:** /learn and /courses land on the Library\x27s Courses (no 404) ([68ea63c3](https://github.com/Slatebox/slatebox/commit/68ea63c3f48e17d7c0150d9981df4e07bbc0d6d0))
- **drill-zoom:** the slate trail looks again after a note is added, removed or relinked ([50c1f04c](https://github.com/Slatebox/slatebox/commit/50c1f04c1940ad9d23f5b10051e454211da00920))
- **trail:** an untitled slate is named on the trail, so a drill-in step is announced ([cf502377](https://github.com/Slatebox/slatebox/commit/cf5023775eb4a5d56597611160e18a3814bc51c6))
- **drill-zoom:** Back raises the veil (capture-phase popstate); the spec opens its top slate fresh ([8e4369ff](https://github.com/Slatebox/slatebox/commit/8e4369ff6ebeac02a1b203926a5251d333652786))
- **drill-zoom:** Back's veil comes from a page-life popstate listener in drillVeil, not from the Canvas ([c26dedc8](https://github.com/Slatebox/slatebox/commit/c26dedc86647fc1f0aa7019055d68b0dba718b63))
- **share:** Copy link on a private slate gives a link that opens ([3a95fd1e](https://github.com/Slatebox/slatebox/commit/3a95fd1ece08a4285e5f1ec02eeaaafdd25d6e45))
- **learn:** A2 review: slate lines show on course slates; era-check chips carry no key ([b93e5e08](https://github.com/Slatebox/slatebox/commit/b93e5e08da980302c28a26f0bbcd2d1432cb751f))
- **learn:** A1 review: the add hint names the quiz board; a poll is never taken as a check ([d2826561](https://github.com/Slatebox/slatebox/commit/d2826561a5d517251386692a895ca2ff75a42e52))
- **learn:** A3 review: a course that fails to publish is skipped, a course slate copy is ordinary ([31af0bd8](https://github.com/Slatebox/slatebox/commit/31af0bd8e8c675160c2538fce12708af69514d3a))
- **learn:** A5 review: per-component state resets, live board in the transport, tally index ([db085d4a](https://github.com/Slatebox/slatebox/commit/db085d4a18263de583151d9dbc5646dc8077ca02))
- **learn:** A6 review: the course bar sits under dialogs, resumes when the course loads late, stops the clock on Close ([dfb6a48b](https://github.com/Slatebox/slatebox/commit/dfb6a48b42cc781b4fd30797793207099ed78943))
- **learn:** A4 review: tap zones work over baked-in art; chrome and drags keep their input ([b587a9a2](https://github.com/Slatebox/slatebox/commit/b587a9a20eaa0da5adeb27f192c33ae38d206630))
- **learn:** A7 review: sign-up never scans answers, Continue caption never says Start, no camera kept mid-flight ([4245729e](https://github.com/Slatebox/slatebox/commit/4245729ed019592a438bdd9e31bffd2b4f9bb21a))
- **present:** A8 review: a failed drill flies the slate back out of the door; a course tour roots at its learn record ([d826f788](https://github.com/Slatebox/slatebox/commit/d826f788444f8c825bc4fe7f80fdef31eb1b003b))
- **learn:** Wave 3 integration: a stacked course hands view() and look(box) to the slate on show ([333f9e75](https://github.com/Slatebox/slatebox/commit/333f9e7592139b33d33d60944f75880fd1d59a84))
- **learn:** A9 review: the finale's Claim your badge acts; the check strip reads on dark ([13f07b8c](https://github.com/Slatebox/slatebox/commit/13f07b8c70241e8b1b1fbb0ef3aff100c2080cce))
- **learn:** final sweep reds: audit entry for learn.build.slates, one file per import, present mode reads nothing new ([34ef45a7](https://github.com/Slatebox/slatebox/commit/34ef45a777431c9cb15583c074209d580e04a71e))
- **learn:** a course stop's board title grows only a little as the camera flies out ([e6cca99d](https://github.com/Slatebox/slatebox/commit/e6cca99dca47b42a71dca66e980dfdd0ac851cc5))
- **learn:** close course policy and quality gate bypasses found in review ([da8824d0](https://github.com/Slatebox/slatebox/commit/da8824d08d72d1e23d6e05157dcc5d10eb560c21))
- **learn:** hold the builder's sources to more; read the European Parliament again ([2c2424d2](https://github.com/Slatebox/slatebox/commit/2c2424d23f753bca2c416c8a70f03c2384436359))
- **courses:** u05 review - disclaimer survives discard, angle scope-checked, spam names cut, site reading works ([d876b131](https://github.com/Slatebox/slatebox/commit/d876b131180ed3bb04be9f45bdea89dfbf223421))
- **courses:** u05 review - fail-closed scope check, section titles policed, publishable badge names ([e0d8cafc](https://github.com/Slatebox/slatebox/commit/e0d8cafcc9eec1200d66364c77247f1b3ed42ea9))
- **courses:** u06 review: take-downs close a course's slates, a guest keeps its courses, hidden versions start private ([9aa698c7](https://github.com/Slatebox/slatebox/commit/9aa698c70ff4103343c210f7be5d700421fb7dc0))
- **learn:** u09 review - brand teams prove the registered domain, learners see the badge they get ([4399dd3e](https://github.com/Slatebox/slatebox/commit/4399dd3e559cf0f3c76e9fb1a8d3b726ad5b2642))
- **learn:** u09 review: an agent walking a library course never earns the certificate; guests never told of held rules; look-alike brand domains ([8629f018](https://github.com/Slatebox/slatebox/commit/8629f018f8b63cc310b3f4d1493a655237e0278f))
- **courses:** integration - one certificates import in enrollments (u08 + u09 together) ([815d2ae3](https://github.com/Slatebox/slatebox/commit/815d2ae342f6a1e377ba2729cfb50484d495c7eb))
- **courses:** u10 review: a guest farm cannot lift a course onto Trending ([b0ad3a4a](https://github.com/Slatebox/slatebox/commit/b0ad3a4a68fd39e05bedafdfb1cf661d4e24af84))
- **courses:** integration of u05, u06, u08, u09 and u10 for u11 ([0e04d070](https://github.com/Slatebox/slatebox/commit/0e04d07094cba1dc6afe86724653b63d92b73de7))
- **courses:** u11 review: course tools usable on /mcp/apps, questions cite a source, a changed course is reviewed again ([d15ed75a](https://github.com/Slatebox/slatebox/commit/d15ed75aa48876bf438025271b96282f780e20c3))
- **courses:** a published course's boards answer; an agent tries a component by its step ([c9091142](https://github.com/Slatebox/slatebox/commit/c9091142476a71abd3c09f1a70d64345e90ef3b5))
- **courses:** research says when this server's agent can't search the web ([fdbaef67](https://github.com/Slatebox/slatebox/commit/fdbaef6751c7821caebb47d94391ec960b1c3d92))
- **courses:** get_public_course_allowance works with a new token's scopes ([05cd9ec6](https://github.com/Slatebox/slatebox/commit/05cd9ec675deb7467a8a87d7756356ec7ee5a8fd))

### Security

- **security:** sticky notes in the security templates are tall enough for their text ([03400662](https://github.com/Slatebox/slatebox/commit/03400662b3e7b127db1584cef78799877c4b2080))
- **deps:** React Router 7 in the Meteor client (Dependabot #180 #179 #64 #63) ([6e49e268](https://github.com/Slatebox/slatebox/commit/6e49e2688426e65f1f1ec551d160b63fa11bdf91))

## [2.2.1] - 2026-11-30

### Fixed

- **self-host:** the runtime image carries libatomic1, which Node 26 needs on arm64 ([f218fc26](https://github.com/Slatebox/slatebox/commit/f218fc26d2515bb7f2c7860f2c3c0204cd3511c7))

### Security

- **security:** typed notes and lines, threat model, CRA Annex VII and FDA templates ([2869d2c6](https://github.com/Slatebox/slatebox/commit/2869d2c6daabdb4a0e454822f0c107b7c9454ea0))

## [2.2.0] - 2026-11-30

### Highlights

- **team sign-in and security:** a self-hosted Slatebox now has single sign-on, SCIM 2.0 and an
  activity log for every team, free. In Team settings › Sign-in & security a team owner or admin
  connects the company's identity provider (OpenID Connect or SAML 2.0), verifies the team's email
  domains and can require single sign-on. The identity provider adds, changes and turns off people
  through SCIM 2.0 at `/scim/v2`, with a token made there, so accounts exist before anyone signs in.
  The activity log (in Team settings, and in Admin for the whole server) records what people do in
  the team and on its slates in a tamper-evident chain, and exports it. The bundled Keycloak works as
  before; SCIM is Slatebox's own now, so an update removes the SCIM client earlier images set up in
  Keycloak.
- **integrations:** Slack is built in, on Slack's Web API (Slack lets only Marketplace-listed or
  internal apps use its MCP server). Connect it in one click: Allow on Slack, done. Its agent searches
  the messages you can see first, reads a channel or a thread when you name one (once a minute until
  Slatebox is listed in the Slack Marketplace), and every message or reaction it would post waits on a
  card you approve. In Slack, links to public slates show a preview, Send to slate puts a message on a
  slate, and `/slatebox` finds your slates. Self-hosters create their own Slack app from the manifest
  in Admin › Integration apps and enter its client id, client secret and signing secret there.
- **slate style:** the Background control takes a gradient or a picture again, as part of the slate's
  style. Gradients: one to start from per style, or your own (two or three colors, linear at an angle
  or radial). Pictures: upload your own, or search where the server has picture search; fill, fit or
  tile it, and dim it with a color so notes stay readable. Wearing the style again keeps it, and
  Revert to original brings back the background from before. Agents set the same backgrounds with
  update_slate (an https address or a picture uploaded to Slatebox).
- **accounts:** Meteor 3.6.1. A link to verify an email address now expires after 3 days (before, it
  never did); an expired link offers a resend. Password hashing uses bcrypt 6.

### Added

- **admin:** Integration apps — enter each vendor's OAuth client id and secret in admin ([8e51c87c](https://github.com/Slatebox/slatebox/commit/8e51c87ca7fd8c2120ff7ecd76cfb90ffd38e6d3))
- **help:** What's new in Help and support, with an unread dot per release line ([2da82658](https://github.com/Slatebox/slatebox/commit/2da826581214e36d25824a1dece1ed7c0b83c58e))
- **profile:** learn from a data export in About you (profile.import, S3) ([74dd3f93](https://github.com/Slatebox/slatebox/commit/74dd3f93538ba92f3a118a028954b0d392673e0b))
- **viewer-decks:** presentations.get returns each step's notes and camera frame ([feda9143](https://github.com/Slatebox/slatebox/commit/feda91432f7318c41af79434dd2b189de5860814))
- **viewer-photos:** slates.addPhoto, the phone app's one write ([69548b99](https://github.com/Slatebox/slatebox/commit/69548b9984cbd76f4d52be41aca91deee3d5b17f))
- **phone:** phones view slates; making and changing them waits for a computer or tablet ([0b33221d](https://github.com/Slatebox/slatebox/commit/0b33221df6497c97aeb6465d97670016067b9ade))
- **slate-style:** gradient and picture backgrounds in the style's Background control ([ba3f0046](https://github.com/Slatebox/slatebox/commit/ba3f004631fb361a58ceb608a6dbe1cf6ea52a8f))
- **share:** "Made with Slatebox" mark on every shared surface ([61aecaeb](https://github.com/Slatebox/slatebox/commit/61aecaebd539ca33e13bbbad01a77e9453a6fcba))
- **growth:** first-party growth funnel and Admin > Growth (Slatebox Cloud only) ([8be1d556](https://github.com/Slatebox/slatebox/commit/8be1d556a334ba106280cb9a1a3ec1cc163ccf15))
- **growth:** an automated browser (navigator.webdriver) is never counted ([9709a8af](https://github.com/Slatebox/slatebox/commit/9709a8af6376c6dd6024a849a0c1ea470d7b0fc4))
- **enterprise:** per-team single sign-on, SCIM 2.0 and a tamper-evident activity log ([3e5f7611](https://github.com/Slatebox/slatebox/commit/3e5f7611ef90795c5f0718a009010c618a7b35c0))
- **canvas:** one calm presence pill in the bottom-left corner ([cdbfda52](https://github.com/Slatebox/slatebox/commit/cdbfda522e542808e1911964f5f3b5cb80ab6e9c))
- **integrations:** Slack as a native integration on its Web API, replacing its MCP card ([1269a3d1](https://github.com/Slatebox/slatebox/commit/1269a3d14457da73c0c806e854f330a16b0f9a90))
- **projects:** drives of slates people make, nest folders in and share ([370990e4](https://github.com/Slatebox/slatebox/commit/370990e45db9442047005e43432fe1a7c247cf69))
- **recipes:** the core hooks recipes run through ([55f72e8f](https://github.com/Slatebox/slatebox/commit/55f72e8f0de8ae9c65d39d431c3038425cc7deab))
- **recipes:** the recipes runtime, scheduler, webhooks and developer API (enterprise) ([66c67301](https://github.com/Slatebox/slatebox/commit/66c67301e3fc2c853d25a29505bd34808716e65c))
- **mermaid:** canonical export and sync import, the base for diagrams kept in a repository ([2a85711b](https://github.com/Slatebox/slatebox/commit/2a85711b0e75fc6dcbe545ae88500e8d20a3d5a6))
- **recipes:** GitHub vendor and the living architecture recipe (G1) ([b2804243](https://github.com/Slatebox/slatebox/commit/b28042439c255f2a686a0be389504c2e59056661))
- **recipes:** PR impact (G2) and diagrams as code (G3), GitHub App actions, tests ([ec601d95](https://github.com/Slatebox/slatebox/commit/ec601d95939db7fd404137b51a7eb4ce5fd50d68))
- **recipes:** Slack, Google and webhook recipes, with their vendors (enterprise) ([1ff4e3d8](https://github.com/Slatebox/slatebox/commit/1ff4e3d842c0512d4085275f7ee39f795a6aa746))
- **recipes:** the Slack, Google and webhook recipes run on the recipes runtime ([b2201a88](https://github.com/Slatebox/slatebox/commit/b2201a88ddbca43e669bdf7da84b9d655d2930a0))
- **projects-ui:** projects in the sidebar, the project page, share like a drive, move slates ([d41570e1](https://github.com/Slatebox/slatebox/commit/d41570e11c206e2a63fc573a0e95bd1b8edbae61))
- **recipes-ui:** Recipes tab, add recipe with preview, runs, webhooks, permissions, switches ([e59e53e6](https://github.com/Slatebox/slatebox/commit/e59e53e66a5a968b2351418950fb5e9f04a3086f))
- **recipes:** wire GitHub into the runtime; the switches and pickers the Recipes UI calls ([1d2d175f](https://github.com/Slatebox/slatebox/commit/1d2d175f230917861094f7e84ee31ab1e635f144))
- **recipes:** one public Slatebox GitHub App on Cloud, made from Admin in one click ([e99cde2c](https://github.com/Slatebox/slatebox/commit/e99cde2c6098e971eef689b20271ccc0e5ac608a))
- **recipes:** Diagrams as code is on: edits go to the repository by themselves, Save to repo now ([0b274050](https://github.com/Slatebox/slatebox/commit/0b274050d49edf5083b7da8c8833ce1dd4f62c27))
- **linear:** connect Linear for recipes in one click, its grant sealed and renewed in the vault ([81ea85af](https://github.com/Slatebox/slatebox/commit/81ea85afa00087d5847c59ac5f4b944e419d0819))
- **recipes:** Linear as a recipe vendor: signed webhooks, fixed GraphQL reads, two guarded writes ([3a139710](https://github.com/Slatebox/slatebox/commit/3a139710164057a7146b2dfcea555b4fd3257b38))
- **recipes:** live roadmap from Linear (LIN-L1) ([6b0f58d0](https://github.com/Slatebox/slatebox/commit/6b0f58d0568a4fc35384847de8a65a3f622d6159))
- **recipes:** cycle board from Linear (LIN-L2), with status write-back under a permission ([ce72f22a](https://github.com/Slatebox/slatebox/commit/ce72f22ad1aa162c6fbad1cbfe7393d172da5238))
- **recipes:** release map from Linear and GitHub (XJ-1) ([be2a5e1f](https://github.com/Slatebox/slatebox/commit/be2a5e1fcce6b5fcb5d7c129c28f19e9a810dd6e))
- **recipes:** Connect Linear in one click from Add a recipe ([1b460b3d](https://github.com/Slatebox/slatebox/commit/1b460b3d694850acb8fd7cf6a33a217459ace63d))
- **projects:** project slate lists update live ([ead5d970](https://github.com/Slatebox/slatebox/commit/ead5d97008a60516817b3ab64964185e4f7ce810))
- **ai-control:** recipes' prompts in the AI control catalog ([f5d8eb12](https://github.com/Slatebox/slatebox/commit/f5d8eb12e0b0df09f74ea16c051ad34da7f6fc27))
- **recipes:** email the owner when a recipe pauses itself ([75c0a0df](https://github.com/Slatebox/slatebox/commit/75c0a0df401e40cafb826590cee43ab29663ddef))
- **recipes:** Linear project target-date write, behind an opt-in date grant ([c3fcdc7e](https://github.com/Slatebox/slatebox/commit/c3fcdc7e9ef2f6e3bfff2e030167044feb292820))
- **recipes:** moving a card on the live roadmap changes the project's target date in Linear ([24094d0d](https://github.com/Slatebox/slatebox/commit/24094d0d32b5a85abaf12d524ea9d608a8354151))
- **recipes:** a Linear section in the weekly digest ([97405a47](https://github.com/Slatebox/slatebox/commit/97405a47ea669c80b7bf162a0602759547e91727))
- **integrations:** a Linear section on the Integrations page ([dcb298a5](https://github.com/Slatebox/slatebox/commit/dcb298a54cfef030be947a99d4507f37f6695bae))
- **uploads:** orphan photo sweep for files left before the fix ([afaf3abc](https://github.com/Slatebox/slatebox/commit/afaf3abc371d3af8ad57467fc7efbb2ec7ddd2bd))
- **recipes/slack:** read new messages by search when Slack sends no message events ([889bb471](https://github.com/Slatebox/slatebox/commit/889bb4717443a7b8750aa4200c347946a3db503c))
- **live:** Slatebox Live P2 - plan gating, listening minutes and the Cloud-wide budget switch ([045a1cec](https://github.com/Slatebox/slatebox/commit/045a1cec1e9ccf4ae28f74a8db038386948c9b59))
- **live:** Slatebox Live P3 - CallSession, speech-to-text adapters and the listen-only socket ([3735dd37](https://github.com/Slatebox/slatebox/commit/3735dd375f0c0293cca4cba5b819854ad5c96034))
- **live:** Slatebox Live P4 - window, fold, ledger, desired state, reconcile and save, with per-window undo ([5b633da1](https://github.com/Slatebox/slatebox/commit/5b633da186af45220212342d4898cfbf365fb129))
- **live:** Slatebox Live P5 - smart components, recap, steering, undo everything and opt-out ([e4342cf1](https://github.com/Slatebox/slatebox/commit/e4342cf198c56ac5ceceac09a80257c6d4ce66b3))
- **live:** Slatebox Live P6 - Listen to a call, Tell the room, the Listening bar and the huddle source ([4d95deb1](https://github.com/Slatebox/slatebox/commit/4d95deb1b64a7df1ec81f6b0122c82d42f6776b3))
- **live:** Slatebox Live P7 - privacy and admin controls, audit, transcript retention and deletion ([ba0f2aef](https://github.com/Slatebox/slatebox/commit/ba0f2aef9729c39f6b0f8a8fda04430d706c8636))
- **live:** Slatebox Live P8 - Zoom: RTMS receiver, in-meeting side panel, after-call import, deauthorization ([8ed1e2b3](https://github.com/Slatebox/slatebox/commit/8ed1e2b3951f2a72ede2134719a1b51418fd2656))
- **integrations:** each integration shows its vendor's current logo ([75300422](https://github.com/Slatebox/slatebox/commit/75300422b6802a88965a2dfc326697bb4c6f1d7a))
- **admin:** Installs page from public npm and GitHub counts; share of voice asks with web search too ([e832cdc7](https://github.com/Slatebox/slatebox/commit/e832cdc7d70df3e89ebb8ec90623a2a9e3be255c))
- **oauth:** Zapier signs in to Slatebox Cloud as Slatebox's own client ([2ca966b7](https://github.com/Slatebox/slatebox/commit/2ca966b7efad5a07405b5d5dfdb7092050742f39))
- **api:** slates.list sorts by creation; importMermaid takes an outline ([9a05d66b](https://github.com/Slatebox/slatebox/commit/9a05d66ba6fd9ad1fbad6cecee0586e1fbb1753a))
- **oauth:** Zapier's sign-in may list a project's recipes ([dbf93720](https://github.com/Slatebox/slatebox/commit/dbf9372082e49dd0ac5b5fe6ee4b1584e3fcecfb))
- **zapier:** the Slatebox app for Zapier ([716da4f7](https://github.com/Slatebox/slatebox/commit/716da4f7907972ee47be7faa4a0fb4a1dca0bfb9))
- **guest:** count signups on the server, Save your work instead of a dead end, a nudge to keep the slate ([da85053a](https://github.com/Slatebox/slatebox/commit/da85053ade145adbff7a58ac81d8d9998a6ec135))
- **n8n:** n8n-nodes-slatebox, the Slatebox nodes for n8n (unpublished) ([7a6e81d0](https://github.com/Slatebox/slatebox/commit/7a6e81d004bbc4184d1a71b057444859e8c53628))
- **make:** Slatebox for Make, the custom app's source (not uploaded, not published) ([a5969fd5](https://github.com/Slatebox/slatebox/commit/a5969fd59d66147393a6cc13a5f91515cdfcccf4))
- **gallery:** an n8n card for people who run n8n (their own instance's address) ([d1f9e50a](https://github.com/Slatebox/slatebox/commit/d1f9e50a0becec0b40fbf0cc17c80917d00e2499))
- **architecture:** move the code extractors out of enterprise/ into MIT core ([1a05091a](https://github.com/Slatebox/slatebox/commit/1a05091a7cfd5f7173dd75058fa79ab92a02a16b))
- **live:** pick a past Zoom meeting and build the slate from its transcript or Zoom's summary ([e2facbc5](https://github.com/Slatebox/slatebox/commit/e2facbc5952f3e1b23aa96a245777103fe912d53))
- **slack:** Add to Slack from Slack's side (direct install), its finish page, and /slatebox help ([3bb9b92b](https://github.com/Slatebox/slatebox/commit/3bb9b92bccf9e9611a6165b6b92489720aa5718b))

### Removed

- **uploads:** remove a person's files with their account, and a deleted photo note's file ([1c296278](https://github.com/Slatebox/slatebox/commit/1c29627828e41f815cf6343660b71a080664843a))

### Fixed

- **ai-control:** re-record the exec prompt sites for slates.live; self-host copy names integration secrets ([a639c1ec](https://github.com/Slatebox/slatebox/commit/a639c1ecef55c0dade53f632ab02786ef169c579))
- **oauth:** verified first-party consent for the Slatebox viewer app ([4fe5279d](https://github.com/Slatebox/slatebox/commit/4fe5279d2fe46d89d3ef7bf84509654f34dc8f96))
- **passkeys:** never raise the passkey sheet uninvited on sign-in ([69fbf312](https://github.com/Slatebox/slatebox/commit/69fbf3124488e7c899469cf8e52a347450c6cc35))
- **help:** put the What's new dot on the Help and support icon ([0df9ba6c](https://github.com/Slatebox/slatebox/commit/0df9ba6c9064d283e7d579d61a341e9e9f9ae9da))
- **oauth:** the default-named viewer still shows 'Slatebox for iPhone and Android' ([7a55daba](https://github.com/Slatebox/slatebox/commit/7a55dabab4ff6038290ea93a5815921e385eae97))
- **viewer-photos:** a stored photo keeps none of a PNG's text chunks ([c5ccf1c6](https://github.com/Slatebox/slatebox/commit/c5ccf1c66373103237175e996e444094d92a9d88))
- **phone:** an unknown slate link makes no slate on a phone; slate cards there only open ([db1ecd60](https://github.com/Slatebox/slatebox/commit/db1ecd60f70ef8093213f649f5bf42b57f588bac))
- **slate-style:** an upload on a self-host over http is named by its path (/files/...), as a photo note's is ([b2e627c7](https://github.com/Slatebox/slatebox/commit/b2e627c7154a12143fdc084bf6a60c6504a1e9e1))
- **slate-style:** the picture preview escapes its address as the canvas does ([d96a9cbc](https://github.com/Slatebox/slatebox/commit/d96a9cbcd8f48b0eb6acc306c9c05301b8ad1af6))
- **share:** the mark never shows while someone edits, nor before the viewer's account is known ([c3c86bef](https://github.com/Slatebox/slatebox/commit/c3c86befc538bb1c5ae64d7c06455b65fdcec64c))
- **growth:** raw events keep no account id; made-up labels and many connections cannot fill the database ([913565c5](https://github.com/Slatebox/slatebox/commit/913565c59af1f24b537de2dba23ca8dba9596b29))
- **canvas:** corner pill fits beside the zoom control at 1024px; sentence case; honest empty state ([150dff8d](https://github.com/Slatebox/slatebox/commit/150dff8df6d6ca0160d16579cd04523f10297607))
- **integrations:** say an MCP server refused the app, not "not an MCP server" ([185e3447](https://github.com/Slatebox/slatebox/commit/185e3447c94632ad0b67fcb98d9499801abc2df5))
- **integrations:** account deletion forgets sign-ins; Disconnect revokes at each vendor; Slack asks for 14 scopes ([cdd85b02](https://github.com/Slatebox/slatebox/commit/cdd85b027bbba42bb045f21f07a96ebdb90e6760))
- **integrations:** account deletion removes its agents' suggestions; Slack/GitHub revoke a live access token ([64b8d487](https://github.com/Slatebox/slatebox/commit/64b8d4873384b47236539a9c2e75855743843e9e))
- **uploads:** an account's agent and presentation pictures go too; every removal path removes the same rows ([5ed9dd28](https://github.com/Slatebox/slatebox/commit/5ed9dd287959e70ab3799222198e3b98960446ef))
- **teams:** deleting a team removes every slate of the owner's, as Team settings says ([a8118216](https://github.com/Slatebox/slatebox/commit/a8118216b818bfe0ef25553b840983c6d4f5a64f))
- **teams:** removing a member reads the account once, for the activity log and its uploads ([a9d05e5f](https://github.com/Slatebox/slatebox/commit/a9d05e5f91de9781ec0fb10cfac5f5bf02a66aad))
- **slack:** sign-check the exact bytes Slack sent; US spelling in new comments ([85914720](https://github.com/Slatebox/slatebox/commit/85914720f185ffc33b3999f2710a5fa762aa7e13))
- **tests:** SCIM and Slack wiring checks find their own path in the JSON skip line, whatever sits beside it ([b0c4b1f3](https://github.com/Slatebox/slatebox/commit/b0c4b1f308739f609aaeaca78824d7cf70efbed6))
- **canvas:** slate menu keeps Rename and Slate style on a new workshop board ([76dc5d73](https://github.com/Slatebox/slatebox/commit/76dc5d73f6cb72c6042adeaccf7e03f75ca34d17))
- **presence:** on a phone the corner pill rises above a board's docked "View only" row ([91245f0f](https://github.com/Slatebox/slatebox/commit/91245f0f0e583b3ba8b39d09d1e440ecd93bf518))
- **photos:** a kept photo suggestion keeps its picture; removed files leave the CDN ([93fee7d8](https://github.com/Slatebox/slatebox/commit/93fee7d8a1bb28b1ff1040d56c835f19e9541fcd))
- **uploads:** say once at start whether removed files are dropped from the CDN ([a96618c7](https://github.com/Slatebox/slatebox/commit/a96618c78d6c49602908732c9ce1bc7fb49955f3))
- **invite:** who can add agents moves to the dialog header's corner; headings in sentence case ([f590fe7b](https://github.com/Slatebox/slatebox/commit/f590fe7bac6c9a2f74378441796fd827facf7744))
- **agents:** agent details panel stays on screen as its controls load ([9912e56f](https://github.com/Slatebox/slatebox/commit/9912e56fcf6ca5f861fcd6c8c26da33e10a84b88))
- **recipes:** a closed diagram PR is not reopened for the same files; rewritten history falls back to a full scan ([b6eda3d5](https://github.com/Slatebox/slatebox/commit/b6eda3d52b0c92011c97ed1770638e066718d7fe))
- **slack:** after the rebase onto main, SCIM's path also skips express.json beside Slack's ([5e0f48a3](https://github.com/Slatebox/slatebox/commit/5e0f48a36ed7f27462949e4d01c16402f5bfa7ed))
- **recipes:** what the first local run found; docs for projects, recipes and webhooks ([ed937e37](https://github.com/Slatebox/slatebox/commit/ed937e37680bb516be620793e2e7c4000045593b))
- **recipes:** a prompt given as data reaches the agent as JSON, not "[object Object]" ([cb3cbbc0](https://github.com/Slatebox/slatebox/commit/cb3cbbc0cb2b2a65d5d50df13a6d68fa559c7449))
- **recipes:** architecture modules named alike are told apart; a folder holding most of the code is split ([b99c6981](https://github.com/Slatebox/slatebox/commit/b99c69819c6b162f68b2e95a4d5da386029e7644))
- **recipes:** the Recipes tab is view-only on a phone, Pause kept; US spelling for canceled runs ([f9f3d6c5](https://github.com/Slatebox/slatebox/commit/f9f3d6c50c6b35f180e6e69025d2db187c842340))
- **recipes:** a card says who its recipe runs for, and why it stopped ([7ac42e22](https://github.com/Slatebox/slatebox/commit/7ac42e229b0e7fed2bb1ca889efc61ee5791afdd))
- **recipes:** security review: hooks, replays, write-back and access loss ([df597969](https://github.com/Slatebox/slatebox/commit/df59796982eb719739fa5d6d12db60c676a9382f))
- **recipes:** Diagrams as code never writes over a person, never storms, keeps a file's prose ([9b2381c1](https://github.com/Slatebox/slatebox/commit/9b2381c1059e9b51d4605bc855e31d257a32efac))
- **projects:** New project no longer sends orgId, which projects.create refuses ([6c943ac9](https://github.com/Slatebox/slatebox/commit/6c943ac9b5216e961e629ca97467ec954873c453))
- **projects:** Add a slate files the new slate in the project ([859c7e91](https://github.com/Slatebox/slatebox/commit/859c7e916990c108f696b9d92f749f232cd99734))
- **projects:** the save that makes a new slate carries its project ([fee97dc6](https://github.com/Slatebox/slatebox/commit/fee97dc6e5a0d9db7e0a18f72c0b4f7c804b7e63))
- **invite:** the invite dialog no longer runs off the right edge of a narrow window ([60fbc6d4](https://github.com/Slatebox/slatebox/commit/60fbc6d4f227711514e10c91cd0ee320dbb214e0))
- **projects:** slate cards name the slate's owner, not the viewer ([ccd3e831](https://github.com/Slatebox/slatebox/commit/ccd3e83177ea2ed90cc99bcb07ec3aef8ea0fe76))
- **recipes:** a recipe's board follows its source: no component rules, lanes in order, moved cards reclaimed ([4486dd71](https://github.com/Slatebox/slatebox/commit/4486dd71f28146b6ed1cb113973cdc32e7a233b6))
- **recipes:** the Linear recipes' review findings (write-back, boards, lookups, dates) ([78833da2](https://github.com/Slatebox/slatebox/commit/78833da2af719786a0545b24eb9912bd61658770))
- **ai-control:** re-record the exec prompt sites for slate backgrounds and projects ([c8b7fa5c](https://github.com/Slatebox/slatebox/commit/c8b7fa5c6f6a45ef5f717e47436336688346a16d))
- **projects:** a project link's holder sees the slates the link grants ([0a181e82](https://github.com/Slatebox/slatebox/commit/0a181e824cf19fba4bce7dab637b116b4852273a))
- **recipes:** one-click Connect for Slack and Google recipes ([ed6fd5db](https://github.com/Slatebox/slatebox/commit/ed6fd5db85d58fe39e6788edaa2d8cc1a59481e6))
- **projects:** a watcher who loses access stops hearing about the project's slates ([9f236274](https://github.com/Slatebox/slatebox/commit/9f23627433052ab632189518c6f6c81165112ae7))
- **recipes:** the daily limit's own skips no longer keep a recipe over it; one email per burst ([a7c22ac6](https://github.com/Slatebox/slatebox/commit/a7c22ac64c2fde6b1659bcfa80cc60c4c876dd5c))
- **recipes:** a stop the recipe is already in sends no second pause email ([743c9171](https://github.com/Slatebox/slatebox/commit/743c91719a062a71d9fd06a688f0cf45f5e21ddf))
- **recipes:** Resume after sign-in waits for the new sign-in (Slack, Google) ([bc3910c6](https://github.com/Slatebox/slatebox/commit/bc3910c68db76e650f670fb23e2ed737fc5a158d))
- **linear:** keep the write grant a connect asked for, and keep it on Connect again ([88c4f853](https://github.com/Slatebox/slatebox/commit/88c4f8530d79446e3e7e01ccd152fd25fee1fc5d))
- **recipes:** a waiting Linear change says what it changes, in plain words ([f6955b92](https://github.com/Slatebox/slatebox/commit/f6955b92bfdf9ff484030501708ad09cd5ccf2d8))
- **recipes:** the digest's Linear frame compares only with the week just before ([051d2fbb](https://github.com/Slatebox/slatebox/commit/051d2fbb93a5d294d50d391056b3946bf727ca50))
- **photos:** discarded and expired photo suggestions no longer orphan their files ([45599f68](https://github.com/Slatebox/slatebox/commit/45599f68062ff1da42641f9873dd0298ea86a0fe))
- **photos:** a direct agent edit holds the photos it adds, removes or replaces past its action ([f36a0592](https://github.com/Slatebox/slatebox/commit/f36a0592de6cfb3a9c3919882440500bd86b1170))
- **uploads:** an orphan sweep after one that hit the limit queues the next photos ([64124cc6](https://github.com/Slatebox/slatebox/commit/64124cc6d8d3022e0c81c4b3066fdf510510ab98))
- **recipes:** the digest's Slack post links its slate and goes out once a week ([6f50a336](https://github.com/Slatebox/slatebox/commit/6f50a33639670d391e78c5402764676e0f8c5599))
- **recipes/slack:** decision and timeline cards show who, when and the slip ([9dd4ed67](https://github.com/Slatebox/slatebox/commit/9dd4ed6787910363fd06527c908c433adc5adbdd))
- **recipes/slack:** a look reads newest first, and the digest's setup keeps busy threads ([440441d0](https://github.com/Slatebox/slatebox/commit/440441d0aa4a445dc0bd8e3ee6f270b17ee17295))
- **recipes:** a write made once claims its card before it is made ([372cc1bb](https://github.com/Slatebox/slatebox/commit/372cc1bb0439ca5c291a6e2e0ba0c52a573da0a0))
- **recipes:** the time zone in a recipe's settings sets its schedules ([72a4efab](https://github.com/Slatebox/slatebox/commit/72a4efaba071f29882273c54208e19ddf98972bb))
- **admin:** Integration apps says at a glance which secrets are saved; point to AI control › Integration apps ([67ba8918](https://github.com/Slatebox/slatebox/commit/67ba891826115a68c1902602cf594fad140b2d63))
- **integrations:** a grant wider than asked says to connect again, and the log names the extra scopes ([dac69b02](https://github.com/Slatebox/slatebox/commit/dac69b029c1931682bfee74ceb3e10c25ae380f7))
- **integration-apps:** a client id must have its vendor's shape; a typo fix keeps the saved secrets ([4fd4c450](https://github.com/Slatebox/slatebox/commit/4fd4c450b25e1f1b6b30a614fa1dc3a068d542d8))
- **admin:** Integration apps page crashed: the new-client-id warning sat in the Slack manifest, outside the card that owns its state ([50b28c9c](https://github.com/Slatebox/slatebox/commit/50b28c9c2806ea8113ba38e9b3a27c6c8be0aea0))
- **live:** review fixes - one queue per call, honest opt-outs, moves, Zoom binding, undo after the call ([8e3a5372](https://github.com/Slatebox/slatebox/commit/8e3a537279a125b85ceb39eebc9df72be56038d0))
- **ai-control:** import the settings file's Deepgram key as the Deepgram service key ([6cdd2c94](https://github.com/Slatebox/slatebox/commit/6cdd2c941ccc61a7a65288d6d50f12eb396e3a48))
- **live:** boards the agent adds reach open canvases cleanly; the Listening badge leaves when a call ends ([b7974666](https://github.com/Slatebox/slatebox/commit/b79746666fdfff8350b9abd2d38c213d3ede9f45))
- **integrations:** Salesforce connects for every kind of org (My Domain, sandbox, per-org address) ([1518eac8](https://github.com/Slatebox/slatebox/commit/1518eac8aa77131225d4bee0701ef628e71f61fe))
- **integrations:** vet every gallery server against its live sign-in metadata (2026-11-29) ([052b8088](https://github.com/Slatebox/slatebox/commit/052b8088cc6023f7b87c26b385a2c6ef14715907))
- **recipes:** a 410 Gone turns an outbound webhook off at once ([ee0e688c](https://github.com/Slatebox/slatebox/commit/ee0e688cc176ca5ce2bae43e68ddf7e46b5bfcdd))
- **zapier:** harden the sign-in, scopes and recipe hooks after review ([e3af1975](https://github.com/Slatebox/slatebox/commit/e3af197557ad1e7729365b4b8a4038ccd091f5e5))
- **ai-control:** re-record the exec prompt sites for slates.list sort and importMermaid outline ([e1ce3eb1](https://github.com/Slatebox/slatebox/commit/e1ce3eb1d9793701c471aa053f2a38a596a66a14))
- **admin:** Installs tables align their numbers; changes say which span they compare ([313ad204](https://github.com/Slatebox/slatebox/commit/313ad204dbcfdac1a31a65ee29bf15969915d4db))
- **zapier:** Add Notes sends the slate's revision ([32cb211e](https://github.com/Slatebox/slatebox/commit/32cb211e522d297b278bf634446d9b4b3d56fa89))
- **n8n, make:** a new slate is one made since the trigger started, never an edited old one ([ff8feec3](https://github.com/Slatebox/slatebox/commit/ff8feec3cd86b16004004565c5aa150a4f2e7e63))
- **gallery:** the n8n card shows n8n's logo (rebase onto the vendor-logos rule) ([217e1a6a](https://github.com/Slatebox/slatebox/commit/217e1a6a4dab710d4294367444f35a110b5addbe))
- **make:** ask only for the automation scopes Slatebox offers; say the sign-in's project webhook is refused ([519f7fc1](https://github.com/Slatebox/slatebox/commit/519f7fc139e654c3cec11906d32e9d383f0f8c7a))
- **admin:** Installs ends npm's range on the last day npm has counted ([22288c25](https://github.com/Slatebox/slatebox/commit/22288c25ec1a16b151c9af3dff59d96c9a5ba208))
- **gallery:** retire the Microsoft Entra directory card; Slack keeps the neutral mark ([5fbb49f1](https://github.com/Slatebox/slatebox/commit/5fbb49f1cc43c4f874a7b8970ff6aed613497aca))

## [2.1.4] - 2026-11-27

No user-facing changes are recorded in Conventional Commits for this release.

## [2.1.3] - 2026-11-27

### Added

- **integrations:** free on Slatebox Cloud and on every self-hosted install ([7da53496](https://github.com/Slatebox/slatebox/commit/7da53496b7c7ae6675943a2938eae772aa3d4139))
- **profile:** About you, the profile a person owns that personalization builds on ([6d26caa2](https://github.com/Slatebox/slatebox/commit/6d26caa21431801fe6305a8b2d74444f172c0ef9))
- **interview:** talk with Slatebox about your work; kept facts go to About you ([c0da1786](https://github.com/Slatebox/slatebox/commit/c0da1786d61108fd489583582d1375b8a98a669f))
- **ai:** bring your own AI keys on Slatebox Cloud too ([1dcf4a08](https://github.com/Slatebox/slatebox/commit/1dcf4a08b7158731bff12ccd2aa1d4d432fcf000))
- **personal:** For you, smart components and grid sheets made for the person, built in one click ([cc4b1f69](https://github.com/Slatebox/slatebox/commit/cc4b1f699a567a83eb3c73d12ca15f6982792a4c))
- **voice:** full-duplex voice through a server relay to Gemini Live or OpenAI Realtime, bound in AI control ([06cf89ad](https://github.com/Slatebox/slatebox/commit/06cf89ad63bbe1d5c947a3a993c1fe1a1f546250))
- **integrations:** 73 verified official MCP integrations, grouped, with recipes and personalization reads ([cd690bfa](https://github.com/Slatebox/slatebox/commit/cd690bfa2414506c586b8ad464858598d51dc6b1))
- **start:** talk it through with Slatebox on the start page; each talk becomes a repeatable personal tile ([25b12cc2](https://github.com/Slatebox/slatebox/commit/25b12cc21e9e54ec98f40f6e677cce7053f3cd18))
- **accounts:** passkeys, a first-class way to sign in ([110a5f25](https://github.com/Slatebox/slatebox/commit/110a5f255249950b9d7ca51126f72bec8dd870ed))
- **self-host:** Move to Cloud says what Cloud gives the team; Compare links to the side-by-side on slatebox.com ([954aad44](https://github.com/Slatebox/slatebox/commit/954aad4446cd127eb41a75ec8d902512650e01bb))

### Fixed

- **self-host:** SLATEBOX_AI_CONFIG can choose a model for the interview ([e06267e1](https://github.com/Slatebox/slatebox/commit/e06267e17da72924d463b4104b52a1aa2d491122))
- **profile:** a click on About you while another change saves waits its turn instead of vanishing ([92af2976](https://github.com/Slatebox/slatebox/commit/92af297680d40ef871e5edc68f38487262153e4d))

### Security

- **security:** live collaboration gets room-bound, role-scoped, expiring relay tokens after an access check ([6a5d5094](https://github.com/Slatebox/slatebox/commit/6a5d5094c785a5bb54bb57552f473acbb222e157))
- **security:** the relay room is the slate's options.id, the room the engine joins ([36803d6d](https://github.com/Slatebox/slatebox/commit/36803d6d320949874eb7820bb4b0ceefb3fae63c))

## [2.1.2] - 2026-11-26

### Fixed

- **updates:** the host updater works with Colima, never strands an attempt, and is rewritten by each release ([c47cfded](https://github.com/Slatebox/slatebox/commit/c47cfded526506aa3d99dd10c7f92d3c98bc31b1))

## [2.1.1] - 2026-11-26

### Fixed

- **library:** list the categories there are; a tool description that asks for nothing ([64b82b67](https://github.com/Slatebox/slatebox/commit/64b82b67058efe034a3a4725b91e30e52a266872))
- **boards:** /new/grid opens the printable grid sheet ([1e2fb6e6](https://github.com/Slatebox/slatebox/commit/1e2fb6e64d85a198ed06987b079d0fb287b5c94f))
- **updates:** the Updates page uses the full page width; slatebox upgrade is a command, not an upsell ([029d904d](https://github.com/Slatebox/slatebox/commit/029d904d995165b6fa1abc1e697319ac2c761933))

## [2.1.0] - 2026-11-26

### Added

- **style:** no data loss when a style is worn, switched or removed; Revert to original; modern Slate settings; cog by the slate name ([f4cc9254](https://github.com/Slatebox/slatebox/commit/f4cc925446d007dbaf703e778e9eb68e67500b69))
- **integrations:** Existing and Custom tabs; suggest a custom MCP server for the library ([3ad11f12](https://github.com/Slatebox/slatebox/commit/3ad11f12a139852ff8baee920cad9c8695168358))
- **selfhost:** header Upgrade on self-hosted installs: unlock enterprise here, or move the team to Slatebox Cloud ([ddb971c3](https://github.com/Slatebox/slatebox/commit/ddb971c3b3a601b26081c586ee10bd3f3647163c))
- **agents:** add an already-connected agent to a slate in one click ([3f155ccb](https://github.com/Slatebox/slatebox/commit/3f155ccb82179c7671023825d2c33c4e38af3c7a))
- **builder:** printable pages are grid sheets: drafted, started, printed and saved as a PDF ([86cc5290](https://github.com/Slatebox/slatebox/commit/86cc52905ee689a1f90f06acec414584c7dd36c1))
- **selfhost:** automatic updates from signed GitHub releases ([934281d9](https://github.com/Slatebox/slatebox/commit/934281d97af9cd2e721fe4ed23d64f65dc038d67))
- **updates:** trust the 2026-11 release key ([04a26a00](https://github.com/Slatebox/slatebox/commit/04a26a007f6f028cca31cc9df97e31cf8a403db5))

### Fixed

- **server:** stop on SIGTERM so a rollout's old pod does not linger and drop sessions ([5c6de8dc](https://github.com/Slatebox/slatebox/commit/5c6de8dc494df3b24281c9744bcfa9fd2c738468))
- **my-slates:** draw a card on the background its canvas opens on ([369b11fe](https://github.com/Slatebox/slatebox/commit/369b11fefe44e83b008e442ba102f9a0c96c906e))
- **style:** review fixes: keep lines, pictures and edited decoration; settle style words; settings Revert puts decks back ([121a3c0e](https://github.com/Slatebox/slatebox/commit/121a3c0efa6d5532b24c294f0033da2bdd3eca9c))
- **integrations:** no path secrets in the library, honest consent, Cloud cards age out ([34f67689](https://github.com/Slatebox/slatebox/commit/34f676895d310c5e7f47fe21ad32570acaf81cfa))
- **builder:** a described smart component builds a board; agent plans repair themselves and fail in plain words ([32e1c745](https://github.com/Slatebox/slatebox/commit/32e1c745ce27dede02144f95498a59a99e687ebe))
- **builder:** smart components drafted as working tools, held to a quality gate; agent wording ([d946620d](https://github.com/Slatebox/slatebox/commit/d946620db0026293d387b8872bbedad3a0e5a597))
- **selfhost:** trials need a proven public host, no grace, Cloud-decided offer; clearer Upgrade panel and header ([0c437e37](https://github.com/Slatebox/slatebox/commit/0c437e3789281900f632f90223ec65e114187ccc))
- **builder:** a usefulness judge in the live eval, a harder quality gate, no cap on the finished lane, guest starters with real domain cards ([51f38413](https://github.com/Slatebox/slatebox/commit/51f384133ec4bc743e9862d93304f444b7bf57c7))
- **builder:** starter kits match whole words, finished lanes by name and place, an independent and calibrated eval judge ([7a82b8b2](https://github.com/Slatebox/slatebox/commit/7a82b8b2dcedad07b8e6459d1707cf808b5a5546))
- **style:** Revert to original gives notes made since their own look back ([c2a545a1](https://github.com/Slatebox/slatebox/commit/c2a545a19b3c3c837b92ef44fd80871dfa6c61ab))
- **style:** two lines between the same notes keep their own look and id on Revert ([8f643056](https://github.com/Slatebox/slatebox/commit/8f6430560c6e316f2af90292c000ea5d651163d3))
- **builder:** grid sheets print their own words; honest evals; Print docked on phones, hidden in Present ([315e905e](https://github.com/Slatebox/slatebox/commit/315e905e571f6367fcd1e06312bcb68e9883eadf))
- **updates:** host updater trusts only its own feed, version and sequence; recovers cut-off updates; restores before the older version starts ([e7924769](https://github.com/Slatebox/slatebox/commit/e792476976c8b382090d6222e1273e048a4858d4))

## [2.0.0] - 2026-11-25

### Highlights

#### Added

- Six presentations built by Slatebox in the library (Launch day war room, The 41-minute checkout
  outage, Q3 investor update, Why trials stall, 2027: three bets, Your first month), one in each of
  six presentation styles. Open a copy and it is the same slate, notes, colors and connections, with
  the same presentation: Present in the copy plays it in its style. The marketing site's Make it yours
  opens these copies.

- Integrations (on Slatebox Cloud, and on self-hosted installs with an enterprise license): connect an outside agent or Google
  once on the new Integrations page (`/integrations`) and invite it onto any slate with no new sign-in,
  or let it join every slate you own. A removal from one slate is remembered; the slate's owner
  chooses who may bring outside agents. Google: Save to Google Drive, Export to Google Docs (and
  Update this Doc), Import from Google Drive as a suggestion, and Google Drive as an agent that reads
  the files you pick for a slate, all with the `drive.file` scope only. Actions `integrations.*` and
  `google.*` (Meteor method, `/api/v1`, exec; MCP tools `list_integrations`,
  `invite_integration_to_slate`, `import_google_file`). Connecting, keys, standing rules and
  disconnecting are for people in the app only, never a token. See docs/integrations.md.

- Agents create presentations: `presentations.create` (`POST /api/v1/slates/{shareId}/presentation`,
  the MCP tool `create_presentation`, `slatebox.presentations.create` in exec and so `slatebox exec`)
  plans a presentation of a slate with the Present button's planner (the AI feature `presentation`,
  counted like Present), for someone who may edit the slate. Optional style (voyage, stage, editorial, neon, sketch, blueprint,
  journey, calm), palette and brief; `mode: "preview"` plans without saving. It answers with the
  presentation id, its steps (layout, kicker, caption) and a link, `/canvas/<shareId>?present=1`,
  that opens the slate and plays it.
- Undo and Redo on every slate: a pill at the canvas's bottom-left from a tablet up and a column at the
  left on a phone, with Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z and Ctrl+Y. They take back and redo the person's own
  steps only: a teammate's or an agent's later change is never undone by them, and a step someone else
  has changed since is passed over with "Someone else changed that since, so there was nothing of yours to
  take back there." A drag, resize or rotation is one step. Board changes (a card moved, moved anyway past a
  rule, a lane renamed, a card taken off, a Keep in the board's chat) are steps in the same history, made
  again on the board as it stands (what someone else changed since stays). A Keep in Ask Slatebox is drawn
  in place, without a reload, as one step; so is a Mermaid import into the open slate and an in-app AI plan.
  The board strip's one-step "Undo last change" is replaced by them.
- `slates.undo` and `slates.redo` (`POST /api/v1/slates/{shareId}/undo|redo`, `undo_my_edit`,
  `redo_my_edit`): the caller's own canvas edits (same account, same token), taken back and made again; a
  part someone else changed since stays and is listed in `left`. In exec a call is held for the person, as
  any removal is.

- Agents reach what a person does on the Slates page and in the comment drawer, with the app's own
  rules: list your slates or your team's (`slates.list`, `GET /api/v1/slates`, `list_slates`), copy a
  slate (`slates.copy`, now also `POST /api/v1/slates/{shareId}/copy`, `copy_slate`), delete your own
  slate (`slates.delete`, `delete_slate`; the owner only), and read, add, resolve
  and remove comments (`comments.*`, `/api/v1/slates/{shareId}/comments`, `list_comments`,
  `add_comment`, `resolve_comments`, `remove_comment`; only the author removes). Every surface gets them
  from the registry: OpenAPI, the exec client, the hosted and local MCP typed tools, and
  `slatebox exec`. A delete or a comment removal waits for the person to agree, as any removal does.

- A presentation's words are fitted in the faces they are drawn in (measured, once the styles'
  fonts have loaded): a title too wide for its frame gets a smaller size, and a word is never broken
  across lines. A restyle of a published presentation renders its share card again. A board kept
  during a visit presents with its lanes, live too, and a slate of many boards presents each
  board's lanes in turn.

- A presentation's silhouettes (blobs, chevrons, bubbles, pins, masks) are custom shapes from the
  shapes service (slateboxjs/shapes: checked, normalized, stored with their text box and name), the
  same as any drawn or library shape; only line art (open ribbons, hairline rings) stays a plain
  outline. A searched picture names its source in a small credit line on the steps it shows
  (its license asks for attribution); generated pictures and the style's art need none.

- Presentations look like their slate and their style, not a template. Captions, kickers and the
  closing line are written from the slate's own words in each style's voice (a keynote is terse, a
  magazine reads in chapters, a road trip counts stops); a style switch gives the same steps that
  style's own beats; a quote is always a note's own words. Every styled deck a signed-in person
  makes asks for pictures (licensed for reuse, copied into Slatebox's storage, else generated, else
  the style's art), counted up front, reused across refines and capped per day; the style sheet
  shows each picture, why it is there and where it came from, with Another and Drawn art. While
  presenting, a styled deck is full bleed with one small control pill (publishing, versions and
  settings in More), screen readers hear each step and the notes it shows, a phone frames every
  note a step lights, and labels stay inside their shapes. Publishing builds the published slate
  copy on the server and checks the deck's direction; the share card renders its title in the
  style's kind of type with its cover.

- Three more smart components in Ask Slatebox's library, each with a looping picture, "Say it like this" phrases and
  "What can this do?" on the board: Impact × effort (a 2 by 2; "Do now holds 4", "Move Exports to Later", "Rename
  the axes Reach and Confidence", "Is Exports harder than Search?"), Reorg & hiring sandbox (an org chart; "No manager
  over 3 reports", "Engineers don’t manage", "Every pod needs a designer, just warn me", a pasted name/role/manager
  list) and Goals & owners (key results owned by teams; "When I move a key result, bring its initiatives along",
  "Stop me when a key result is owned outside its objective’s team", "Give X to Platform"). Rule changes are a diff,
  then Keep; the server makes every kept change again through the engine's edits. Under "Stop me when a manager has
  no designer" a new manager is hired before their designer (a pasted pod lands), and only a change that leaves a
  team short is stopped.
- A note's content never refuses its trade to a card. Words are kept as typed, markup included,
  and shown as text everywhere; a picture held in the page is stored with the slate's pictures and
  the card keeps its address; an older note whose id a card cannot have keeps that id when it comes
  back. A full board says it is at its size limit of 24 cards. A teammate's open screen gets a
  note's lines even when the page that took the card off closed before telling the room.
- Any note becomes a workshop card. An empty note dropped on a lane is an empty card (and an empty
  note again off the lanes); a note with long words, a picture or a link becomes a card and gets them
  back as a note. "Add a card to Next" in the workshop conversation adds an empty card. A trade is
  refused only by the board's own rules (a full lane, a board that keeps its own cards) or someone
  else's change.
- Workshop cards keep their lines. A note joined to other notes by lines becomes a card when it is
  dropped on a lane, and keeps its lines; a card dropped on the canvas becomes a note with them.
  Lines are drawn from a card to a note, from a note to a card, and between cards, with the same
  plugs as any note. The server saves a trade's lines with the board and the drawing in one write,
  so a teammate sees them live and a reload keeps them. Agents connect and disconnect cards with
  `connect_workshop_card` and `disconnect_workshop_card`, and the workshop read lists its `lines`;
  the workshop conversation takes "Connect CARD to CARD" and "Disconnect CARD from CARD".
- A card's lines keep their pinned ends: a line end pinned to a spot on a note's edge goes with the
  card and back, and moving a card's line end onto another note or card keeps the line. A card's
  line has no free end: let go on empty canvas, the end goes back and the canvas says why.

#### Changed

- The slate is the presentation. A slate wears a style (`options.style`, one property that replaces the
  old themes): "Wear this style" in Present's style picker, or in Slate settings → Slate style, puts the
  style's background, its notes' outlines, fills and fonts, its lines and its art (title cards, kickers,
  numbers, quotes, captions, bolts, bursts, ribbons, stars, grids) on the canvas as real notes you can
  edit, as one step that Undo takes back. Present is a camera over the slate as saved: it frames, flies,
  dims and reveals notes, and draws nothing of its own (no painted background, caption overlay, step
  dots, phone layout or web-font link). The six presentations Slatebox built are published wearing
  their styles (a new version of each library item), so Make it yours opens a canvas that looks like
  the site's poster. The styles' faces (Anton, Space Grotesk, Fraunces, Inter, IBM Plex Mono, Abril
  Fatface, PT Sans) are served by the app itself under the OFL.
- A presentation saved before styles were worn plays the slate as it is drawn; choose a style in
  Present to wear it.
- **Google Docs export now goes through the Google integration.** The old export, which kept a
  Google token in a browser cookie, is retired: connect Google once on the Integrations page and Slatebox keeps the sign-in encrypted on the server. PNG, SVG and Mermaid
  downloads stay as they are.
- Removing an invited agent from a slate no longer signs you out of its server: the sign-in lives as
  long as the integration, and disconnecting the integration revokes it.
- API and MCP: a workshop read's `livePresentation` is now
  `{ sessionId, step, revision, expiresAt }`, where `step` is an index into the
  presenter's deck (-1 is the whole slate); it no longer has `laneId`. The read
  no longer has `publication`: a workshop slate is published like any slate.
  `set_presentation_order` is unchanged.

#### Removed

- Themes: the Themes panel, the theme library (`/themes`), theme generator slates, the "Create with
  theme?" AI preference, theme approval and the `themeId` creation link parameter. A slate that was
  built on a theme can be deleted like any other. Slates and people that still carry theme fields
  open and draw as before, with their own colors; restyle a slate through chat or a presentation
  style.
- Themes: the Themes panel, the theme library (`/themes`), theme generator slates, the "Create with
  theme?" AI preference, theme approval and the `themeId` creation link parameter. A slate that was
  built on a theme can be deleted like any other. Slates and people that still carry theme fields
  open and draw as before, with their own colors; restyle a slate through chat or a presentation
  style.

#### Fixed

- A copy of a library presentation keeps its look: Present plays the copied deck instead of planning
  the slate again in another style.
- A slate made from a brief of steps is named after its first note, not after a whole row of steps.
- A copy of a library presentation keeps its look: Present plays the copied deck instead of planning
  the slate again in another style.
- A slate made from a brief of steps is named after its first note, not after a whole row of steps.
- A run another page or an agent saved, drawn on this canvas, became this person's undo step (their undo
  took the agent's work away for everyone).

### Added

- **present:** the slate is the presentation: a slate wears a style, Present only plays it ([c30139b4](https://github.com/Slatebox/slatebox/commit/c30139b432834f898f808a9bc28108acd430b3dd))
- **first-run:** the first slate's plans, builder and firstSlate.create ([4540c8cb](https://github.com/Slatebox/slatebox/commit/4540c8cbad0fa864c8ee2c272a31821d1bf3457a))
- **first-run:** Create slate asks what the first slate should do ([9ca5c8b2](https://github.com/Slatebox/slatebox/commit/9ca5c8b20bd9ec0642a061a2e56679a0303a7285))
- **first-run:** Ask Slatebox opens on the board's three starters; Make it yours; Share invites ([b57c2988](https://github.com/Slatebox/slatebox/commit/b57c298892e2a7fb9cd37d54e7f0b441b19e5978))

### Changed

- **slates:** one createWorkshopSlate helper for every made-once private slate ([acc9a78a](https://github.com/Slatebox/slatebox/commit/acc9a78ac600cc0251a25a2dce66d2f6e3dd8ce0))

### Fixed

- **present:** a copy plays its worn deck; the Slate style panel wears on the live engine ([56d02cac](https://github.com/Slatebox/slatebox/commit/56d02cac373af6ceb0913d41f494ed2d5f1d96eb))
- **style:** canvas and player agree, captions sit like the posters, agents and old decks wear styles natively ([ac0168a3](https://github.com/Slatebox/slatebox/commit/ac0168a395757aef09ef0d4de3d67d35a4fee8d3))
- **style:** a worn slate's plain notes are stored as tall as the engine draws their words ([8420c960](https://github.com/Slatebox/slatebox/commit/8420c960fd7d29daf03ff6abb5316cde45e46578))
- **style:** an uppercase caption is stored as tall as the engine wraps it (capitals run wide) ([3c8ad418](https://github.com/Slatebox/slatebox/commit/3c8ad418b05d592a23a8ce006eadc79251cf4ba6))
- **first-run:** useful boards from their words, no slate from Back, live Make it yours ([d1650336](https://github.com/Slatebox/slatebox/commit/d1650336e5d8c12949a8e7703b9756bbccef81a2))

## [0.2.2] - 2026-11-25

Self-host image preview `ghcr.io/slatebox/slatebox:0.2.2` (index `sha256:8a64b09e8e6d53a0fb2b76b60048474eba52a010ddd7f7b834ea898a003e4ec5`), built from [f3ef2946](https://github.com/Slatebox/slatebox/commit/f3ef2946b63651b7a695662aae6cbc474c9a1b91).

### Added

- **help:** Help and support menu replaces the support mailto ([f3ef2946](https://github.com/Slatebox/slatebox/commit/f3ef2946b63651b7a695662aae6cbc474c9a1b91))

### Fixed

- **installer:** 0.2.1 fixes from the published-installer end-to-end run ([08dfa231](https://github.com/Slatebox/slatebox/commit/08dfa2314e2a95e686b5008e4186a85c68fac50f))
- **team-addresses:** mark tunnels and DNS comments per instance so prod and test never reap each other ([d9c22e56](https://github.com/Slatebox/slatebox/commit/d9c22e568779942a56e7458d76c34f4fefb2ba7d))
- **sso:** SSO accounts join the setup team as members (SSO slice 1) ([e0fad6dc](https://github.com/Slatebox/slatebox/commit/e0fad6dc732a77f5f70f65c3377b17a78b46b40f))

## [0.2.1] - 2026-11-25

Self-host image preview `ghcr.io/slatebox/slatebox:0.2.1` (index `sha256:208d4bfc460ed2feedc435ccc22231177929e8885ab5f856933c67e6831ca5b5`), built from [96c0552c](https://github.com/Slatebox/slatebox/commit/96c0552cfd8dd19a57ed59f0dcf372ba4e86bead).

### Added

- **mcp:** tool and server words lead with what people ask for ([3dd8b433](https://github.com/Slatebox/slatebox/commit/3dd8b433c264202582df50ce406ca6a1bdcbb802))
- **mcp:** sharper words for mind maps, whiteboards, retros and slides ([748e1cde](https://github.com/Slatebox/slatebox/commit/748e1cde217490a27a3fba465f3497962983facd))
- **agents:** pick-rate eval of the MCP tool list ([56ba1d7c](https://github.com/Slatebox/slatebox/commit/56ba1d7c0d79dc2e501d97aa4d0763261b0eadac))
- **admin:** agent clients and share of voice on the Overview ([dd93824c](https://github.com/Slatebox/slatebox/commit/dd93824c039978cebd1ef19ed86cd63e8b89e2ec))
- **mcp:** serve the server card at /.well-known/mcp/server-card.json ([4fd120e1](https://github.com/Slatebox/slatebox/commit/4fd120e195ed130b3826079e7f01d018364f56a0))
- **team-export:** a team's owner moves it between servers themselves (teamMove.*) ([e5ccf451](https://github.com/Slatebox/slatebox/commit/e5ccf4510c64adc05ba1caee0b8fdc03b6b35db9))
- **team-move:** browser sign-in for moves, no staff review with a daily limit and audit, library to the review queue, invitations that existing accounts accept ([827c40f4](https://github.com/Slatebox/slatebox/commit/827c40f437fd207a002fff39d9839485910e60b5))

### Fixed

- **mcp:** keep the exec lead and describe_instance words as they were ([86435713](https://github.com/Slatebox/slatebox/commit/86435713730f71b619104bcacd737b693fd84a0a))
- **image:** accept SLATEBOX_LICENSE and SLATEBOX_LICENSE_FILE for an on-prem license ([71d4870d](https://github.com/Slatebox/slatebox/commit/71d4870dbbc9781ab06837194fb86b87b7e769d5))
- **team-export:** a moved slate hashes the same: options.shareId is identity ([ff054fe3](https://github.com/Slatebox/slatebox/commit/ff054fe32180caf382d5295f04d35e57804c18be))
- **team-move:** after joining a moved team, Open Slatebox reloads so the session shows the new team ([96c0552c](https://github.com/Slatebox/slatebox/commit/96c0552cfd8dd19a57ed59f0dcf372ba4e86bead))

## [0.2.0] - 2026-11-25

Self-host image preview `ghcr.io/slatebox/slatebox:0.2.0` (index `sha256:78a96e572b9a714b199af36de4850ff6b88ee733da483954e685cc199da3ef8c`), built from [e4e53f89](https://github.com/Slatebox/slatebox/commit/e4e53f89f2f19204fa154f5c02ede4a1062899de).

### Added

- **integrations:** connect once, invite anywhere; Google as a native integration ([dae536ac](https://github.com/Slatebox/slatebox/commit/dae536ac96beaca6ff956b9be642fdf837822ae6))
- **suggestions:** a host's gate on suggestions.decide; retext a waiting note; undo can skip items ([cb27daea](https://github.com/Slatebox/slatebox/commit/cb27daea4f7dac95fd4dce906a1616309ad73871))
- **agents:** agents read and write: changes elsewhere land as action cards a person approves ([509d6d00](https://github.com/Slatebox/slatebox/commit/509d6d00d6211b5837093f77529276cd573aab10))
- **brand-kit:** one style for every slate; no per-kind presets ([12ce5bbf](https://github.com/Slatebox/slatebox/commit/12ce5bbf5f6a626a5c1ca829c508ade854c6bb66))
- **admin:** server admins need no team; Admin link in the account menu and profile; /admin Overview dashboard ([0fd21834](https://github.com/Slatebox/slatebox/commit/0fd2183448bfb3399238d3e97f2e4ef9e9c508b0))
- **agents:** sixteen more agents in the gallery, with chips and search in the invite dialog ([c4fd022b](https://github.com/Slatebox/slatebox/commit/c4fd022be935fa0fad6811bf8afa5fea797a2561))
- **ai-control:** keys only in the backend, named providers, one model per part ([73f3691c](https://github.com/Slatebox/slatebox/commit/73f3691c8a2f9c1fc41666d4c444c9d681477474))
- **self-host:** the image makes its key-encryption key on first boot and keeps it ([ce5131b9](https://github.com/Slatebox/slatebox/commit/ce5131b9f21cbc697f9d23b034c8bc36c4e93ff7))
- **library:** the six Present-page decks are real library presentations ([11a0999a](https://github.com/Slatebox/slatebox/commit/11a0999aa7c416a1d6df4f1376181863e79e47b2))
- **team-addresses:** Cloud claim service for <name>.slatebox.team + device-code sign-in ([5ec21489](https://github.com/Slatebox/slatebox/commit/5ec21489911c146f5243a9e7949dd3a873d8658d))
- **image:** team-address tunnel (cloudflared) in the one container, 0.2.0 ([e487ed5e](https://github.com/Slatebox/slatebox/commit/e487ed5e9b055ba272d15efed01c6c304acf7e5f))
- **cli:** one slatebox command with team addresses; slatebox-mcp keeps only its own bin ([a311547d](https://github.com/Slatebox/slatebox/commit/a311547d9c073785b8e2daa0f292af8c2fa2e33d))
- **self-host:** nobody signs up until the first admin uses the one-time setup link ([cb85e520](https://github.com/Slatebox/slatebox/commit/cb85e520a81acfb2ed50e284e226a0e1ea31a6fd))
- **image:** slatebox setup-link makes the one-time link for the first admin ([b2f147b3](https://github.com/Slatebox/slatebox/commit/b2f147b3a4eed5f60905fc0e6795ad1c6c5d11d5))
- **cli:** print the one-time setup link at the end of an install; slatebox setup-link ([9acdeb23](https://github.com/Slatebox/slatebox/commit/9acdeb238a76440b688c6214a21e7a6aa70ffbfb))

### Fixed

- **integrations:** review fixes for Google and connect-once ([365d7ccb](https://github.com/Slatebox/slatebox/commit/365d7ccbd3be5af4320fe9aef888b59bf84d2cee))
- **emails:** review follow-ups, proven through a local Meteor and SMTP catcher ([8e9b6583](https://github.com/Slatebox/slatebox/commit/8e9b6583af660043110b2d77700dc8bdaa3180b4))
- **team:** server guards who may remove or re-role a member; invite reviews before sending ([df1b4019](https://github.com/Slatebox/slatebox/commit/df1b40199aef4adc7b10204cdef30d2cef30acf6))
- **team:** wait for the account before choosing the create page (no "Create your team" flash) ([4a9db848](https://github.com/Slatebox/slatebox/commit/4a9db84825fb06c4710894320e9014a963b601a4))
- **team-settings:** review fixes — delete dialog names only what applies ([9a47b25d](https://github.com/Slatebox/slatebox/commit/9a47b25d6c5491388b1c9a3971cf3b7daa86d491))
- **team-settings:** no "Your 0 slates" line in the delete dialog ([d13124c1](https://github.com/Slatebox/slatebox/commit/d13124c1920d4cce70794f7a3f38b24b990ad917))
- **agents:** review fixes for agents read and write ([28bc2774](https://github.com/Slatebox/slatebox/commit/28bc27741076bbe2c01f35c059de3d76249a46e6))
- **agents:** action cards say Approve and Decline on the slate, and the chat says so ([ced1a9ee](https://github.com/Slatebox/slatebox/commit/ced1a9ee745d883e9cc3c562ec308ae58950a5b7))
- **brand-kit:** preview notes never shrink at any allowed font or size; lines chain; title fits its frame ([d9f8d6c3](https://github.com/Slatebox/slatebox/commit/d9f8d6c331ab844ea895be6b99078459f841a2a9))
- **brand-kit:** a person with no permissions sees the read-only note; font select and color names read plainly ([2e0f0a20](https://github.com/Slatebox/slatebox/commit/2e0f0a20d437cbdcfaee73c6937e184a941a4cac))
- **brand-kit:** the preview draws real new notes and the engine autofits them; size-aware AA; guided colors; phone preview folded ([3a64352b](https://github.com/Slatebox/slatebox/commit/3a64352ba1c24f83fb94633d908361f91b5b833c))
- **integrations:** a connected card says Connected; no featured tint; one-line tool summary; let older connections make changes ([df580795](https://github.com/Slatebox/slatebox/commit/df580795988de81781d2e2530f7ff1d2eb22af80))
- **auth:** Sign out always ends on the sign-in page, never a new guest ([8b7ff164](https://github.com/Slatebox/slatebox/commit/8b7ff1641d19330a82dff812f0f779ea72389345))
- **integrations:** Disconnect always forgets the agent; failures say what did not happen ([1c84d894](https://github.com/Slatebox/slatebox/commit/1c84d8944c964fa651d5da69910fd32284a56e3a))
- **integrations:** Let it make changes too says what did not happen on a server failure ([a37bdbb2](https://github.com/Slatebox/slatebox/commit/a37bdbb20d39eb8027aece8535048650ff14a1a7))
- **gallery:** Slack, Asana and HubSpot show only once their vendor app is set up ([b858b4bb](https://github.com/Slatebox/slatebox/commit/b858b4bb809ad184ef153e6a130af001df52572d))
- **ai-control:** a key's last use is a request that is sent, not an availability check ([55d199c3](https://github.com/Slatebox/slatebox/commit/55d199c32956921ee0435ca57801672fa7428cbf))
- **ai-control:** no request fails mid-switch, revoked keys stay dead, self-host upgrades keep their model ([35fe3c95](https://github.com/Slatebox/slatebox/commit/35fe3c959a2c7d420f187b02873356f00107ba41))
- **ai-control:** Add a provider marks providers already added; Bindings pickers fit a phone ([2a18f0a8](https://github.com/Slatebox/slatebox/commit/2a18f0a88ee31ff2aff03bfde4f0beb1ba4d9466))
- **ai-control:** outside agents ask for their model through AI control ([f0804100](https://github.com/Slatebox/slatebox/commit/f0804100e0c50d6a0a4f80068dd9c8191c2c856f))
- **library:** leaving a library page gives the tab its title back ([9ecb5d4a](https://github.com/Slatebox/slatebox/commit/9ecb5d4ad5b64ac4ff51712fd04eaf36b687191c))
- **library:** the six showcase decks draw no line through a note ([09b1ff3d](https://github.com/Slatebox/slatebox/commit/09b1ff3df6670c40302e13c3ffab96be7693fc15))
- **team-addresses:** a released takedown stays held; rename-back keeps its record; replay token limit; blocklist remove ([8c910e51](https://github.com/Slatebox/slatebox/commit/8c910e516f1b564c3c4417b518484e1a6ea80954))
- **team-addresses:** claim attempts share the daily check limit; unsuspend a claim that was never set up ([11dae173](https://github.com/Slatebox/slatebox/commit/11dae17317390889f52e692d08e80cf7d6d92bc3))
- **image:** keep cloudflared beside the other third-party programs; read /self's claim ([28f7ad5c](https://github.com/Slatebox/slatebox/commit/28f7ad5c48866c93a91c56a53ee9e44488345a1d))
- **cli:** no personal-token shortcut for team addresses; MCP exec hint test names the bin it ran ([1aad6f64](https://github.com/Slatebox/slatebox/commit/1aad6f640bf34a37132f7efb86808e8a9b4f7811))
- **e2e:** the team-address run prints no secret and works from an agent shell ([5faf28d5](https://github.com/Slatebox/slatebox/commit/5faf28d5d6ea60c9993cd98a68597e660b388ed5))
- **team-addresses:** closed until the settings say otherwise: missing or paused settings answer 503 and nothing calls Cloudflare ([3bcc549c](https://github.com/Slatebox/slatebox/commit/3bcc549c1a7cef5b3adcbd4a0b196aa4dc2f7bf1))

## [0.1.0] - 2026-11-24

Self-host image preview `ghcr.io/slatebox/slatebox:0.1.0` (index `sha256:94f761bd8153ca9b9d9ef1ecd4af9faddf318427f7495c3af8492bb2a1d22d4f`), built from [a695484d](https://github.com/Slatebox/slatebox/commit/a695484da7f1ff59b78f01f4f56d4b0271db48a6).

### Added

- **presentations:** styled decks on the live canvas, Prezi camera, AI art direction ([3ca1af65](https://github.com/Slatebox/slatebox/commit/3ca1af6536689781999534a97a768873be3acf6b))
- **exec:** presentations.get and presentations.setStyle for agents ([1e1dbba1](https://github.com/Slatebox/slatebox/commit/1e1dbba164603fdcabf8adc2e4a47dc9c9a5baa3))
- **boards:** boards look designed in the app — drafts drawn as boards, Rules chips, focus dims, column copy ([c9809429](https://github.com/Slatebox/slatebox/commit/c9809429dcb42b81363f813ccee45fa020cbb255))
- **agents:** parity with the Slates page and the comment drawer on every surface ([27bc6b19](https://github.com/Slatebox/slatebox/commit/27bc6b192ebb58ba5884538c0a814706131237a0))
- **agents:** agent teammates phase 1: agent tasks, the Slatebox agent, hand-offs between agents ([e8e00e63](https://github.com/Slatebox/slatebox/commit/e8e00e63f06f5ae98b4db5c37c9a6cd64c2576f3))
- **scopes:** slates:delete for deleting; drop the registry's cli field (owner decisions 2026-11-23) ([c429849f](https://github.com/Slatebox/slatebox/commit/c429849f496b8373ae57d1502e4db55e96049053))
- **agents:** create_presentation, a first-class action for Present's planner ([57a1258b](https://github.com/Slatebox/slatebox/commit/57a1258bf92a87ba2e20536c8aeb4ae54f8125e2))
- **boards:** Move anyway on pipelines, budgets, plans and nested boards (server, exec, dialog) ([a9095d73](https://github.com/Slatebox/slatebox/commit/a9095d73e6a58d33fece0b05cefc004c22538ab3))
- **enterprise:** carve out Cloud-only enterprise/ under its own license ([3d1e76e3](https://github.com/Slatebox/slatebox/commit/3d1e76e32024acbe08d91c01a13f2ab712c8f790))
- **agents:** live suggestions on the slate, kept or discarded right on the ghost; per-agent undo, roster, choreography (S1) ([98c39d08](https://github.com/Slatebox/slatebox/commit/98c39d08af0e13b0fb57c934ff87db4150b23cc6))
- **agents:** invite outside agents (open MCP servers) onto a slate, Cloud only (S2a) ([b758db06](https://github.com/Slatebox/slatebox/commit/b758db062bd28d8a5a033bac5bbfb14352ecb295))
- **agents:** invite outside agents that need sign-in (OAuth popup or pasted key), Cloud only (S2b) ([d912b581](https://github.com/Slatebox/slatebox/commit/d912b58169215373cd2b9ef273b403ec2043fa37))
- **media:** video notes — paste a YouTube, Vimeo or Loom link, see its poster, play in place ([b24b5e07](https://github.com/Slatebox/slatebox/commit/b24b5e0788f140f7f9a2bdca1519324e497f2973))
- **enterprise:** invited agents are on wherever enterprise code runs; self-host carries it locked until a license key unlocks it ([3d190af5](https://github.com/Slatebox/slatebox/commit/3d190af5279f61b26b998bb92ae10e92f19905f5))
- **agents:** ask an invited agent by @name in Ask Slatebox; it answers as itself ([197ea8c7](https://github.com/Slatebox/slatebox/commit/197ea8c7382f504361a016574f06e7738849d1e8))
- **undo:** first-class Undo and Redo on every slate, per person, with board steps and slates.undo/redo ([d8be3401](https://github.com/Slatebox/slatebox/commit/d8be3401d2238dc9f3f3e5e697adad37ae2a34d6))
- **agents, undo:** a person's Keep of an agent's suggestion is one step of their own undo history ([d0c982c4](https://github.com/Slatebox/slatebox/commit/d0c982c44fc1ab1b13ed4947a2460179ec3e7538))
- **shapes:** the custom shape pane searches Noun Project icons first, draws one shape with AI ([c76403a2](https://github.com/Slatebox/slatebox/commit/c76403a2a2ccb4766d6263a7d89453bea17e7ee2))
- **library:** the shared library's model and core ([ddee2928](https://github.com/Slatebox/slatebox/commit/ddee2928441bb4d54d145aa9a0f8c5199af04a76))
- **ai:** a use key for library review and refinement, following chat ([ad9e7e88](https://github.com/Slatebox/slatebox/commit/ad9e7e888371f019e9b5494ca1225c1626110535))
- **library:** library.* actions on every surface, with one permission matrix ([c237fa4e](https://github.com/Slatebox/slatebox/commit/c237fa4ebd1ebacba15401d3e293ff7adf4d5f4a))
- **library:** routes, stub pages, the canvas slot and the client wrappers ([476348bf](https://github.com/Slatebox/slatebox/commit/476348bff12a9df56abe84ae0141341892788132))
- **library:** the review queue's server side: refine AI, author notices, the thread, the move ([50e8485e](https://github.com/Slatebox/slatebox/commit/50e8485eacbca1bf8a5f7f04fd9b2f85f2df6a04))
- **library:** review queue, review panel, My library, and Publish to the library ([0211a2b7](https://github.com/Slatebox/slatebox/commit/0211a2b7031adfdc885b170602a7b0a9bc04935f))
- **play:** a rule control's change is saved on every board that takes rules ([0421f893](https://github.com/Slatebox/slatebox/commit/0421f8932e347cbbee2b772c9298f66d65b1b528))
- **canvas:** boards show their rule controls and save them as a drag is saved ([b6972c6a](https://github.com/Slatebox/slatebox/commit/b6972c6aa24f8d7263646615ef3243b757cf0cf8))
- **library:** build a smart component on a new slate ([ffae6a02](https://github.com/Slatebox/slatebox/commit/ffae6a0228fddef6181f75dd72849250f0916c7d))
- **library:** Add to this slate lists Yours and the community's components ([fc87f52b](https://github.com/Slatebox/slatebox/commit/fc87f52b771503617003ef43c9834f49e0903ece))
- **library:** share-preview tags and canonical for /library/<slug> ([0f12e5a5](https://github.com/Slatebox/slatebox/commit/0f12e5a57194d07b4c90ecd6b5adda6c41d35909))
- **library:** the public gallery, /library and /library/<slug> ([27989e6f](https://github.com/Slatebox/slatebox/commit/27989e6f49f8ddd43894a040451fc5204110dc89))
- **ai-control:** S0 surface catalog and one follows table ([9bb337a8](https://github.com/Slatebox/slatebox/commit/9bb337a8df3025d0aacb3ea8f3744e7d5b453cc9))
- **ai-control:** S1 resolver, snapshot, store and audit collection (read path) ([a8e4a13e](https://github.com/Slatebox/slatebox/commit/a8e4a13ed3767867839f45fd4a650ec752015806))
- **ai-control:** S2 admin shell, audit trail for existing writes, reset and surface status ([a79b5de2](https://github.com/Slatebox/slatebox/commit/a79b5de259d0fbcc3481605e6de6f2552ed5baa2))
- **ai-control:** S3 providers, connections, models and prices in the DB ([42efeb30](https://github.com/Slatebox/slatebox/commit/42efeb30896f8b389eb2c00052596cbc03012a9b))
- **ai-control:** S4 bindings: chain, fallbacks, params, tools, limits, kill switches, versions ([171da785](https://github.com/Slatebox/slatebox/commit/171da785845ee80a794e0a26ef31d142b4ac7156))
- **library:** submit asks "How should we credit you?" when the account has no name ([90d3aad0](https://github.com/Slatebox/slatebox/commit/90d3aad0576becf8f932b168aa985ed125e380ef))
- **ai-control:** S5 prompt registry; shapes, boards, exec chat, agent, presentation and library refine prompts move to it ([1678383a](https://github.com/Slatebox/slatebox/commit/1678383a4ec234662b82edae2d2f8f227e6b15b2))
- **ai-control:** S6 prompts tab: drafts, diff, test runs, eval gate, publish and rollback ([4b136ced](https://github.com/Slatebox/slatebox/commit/4b136ced202ed221f47d9c46110c0fc4d00bcb83))
- **boards:** say how a board looks in chat or exec, with no AI call ([aa2dfdc4](https://github.com/Slatebox/slatebox/commit/aa2dfdc43bfa91069b40e727961014ffe551fc3a))
- **install:** npx slatebox, the guided installer, and the install_slatebox prompt ([bde42bfe](https://github.com/Slatebox/slatebox/commit/bde42bfe7d8dc69dd50d8c66500fe6be8f66b5fd))
- **connectors:** one run per ask, one suggestion per answer, capped to what was asked; GitHub recipes ([78a8d035](https://github.com/Slatebox/slatebox/commit/78a8d035b7e8390ebf4c69dcce2077a37df39d2d))
- **ai-control:** the layout turn makes only what was asked, once (new code default, its own golden) ([a8e64896](https://github.com/Slatebox/slatebox/commit/a8e6489633807bdfa9a6017fb5e1f747797cf7b5))
- **agents:** lines kept with both ends, specific failure words, Import from Excalidraw on the server ([38be79ba](https://github.com/Slatebox/slatebox/commit/38be79ba922448f47519d20046aec7c9d7e85db2))
- **agents:** chat with invited agents only in Ask Slatebox; the chip shows a summary; the gallery knows who is here ([4c9f1fdf](https://github.com/Slatebox/slatebox/commit/4c9f1fdf0c8d168a2f3112e22f173a5b7a5fdbaf))
- **ai-control:** Agent gallery in /admin/ai: cards on/off, order, words and recipes, audited, people only ([b937d65e](https://github.com/Slatebox/slatebox/commit/b937d65e4a350e4c4ae374af86173a6b1f4bcd9b))

### Changed

- **client:** heavy tools and pages a first visit never opens load on first use (eager bundle -515 KB gzip) ([f54dabe4](https://github.com/Slatebox/slatebox/commit/f54dabe44acb272bb0e49af02825d872ba5ee8cb))
- **huddle:** Daily loads with this browser's first huddle, never with the page; presence works without it ([20a88809](https://github.com/Slatebox/slatebox/commit/20a8880963a78abcb29ffacc22dcc51e32ffa23e))
- **no dead ends:** a designed 404, a real sign-up, empty lists with a next step, a slim phone cookie strip, Mermaid for guests ([4b3958f4](https://github.com/Slatebox/slatebox/commit/4b3958f4450cf3b9ea1a005120f1790a0a39661f))
- **no dead ends:** review fixes: one-row phone header, a sign-up's own email line, no empty flash, a reader's Mermaid note ([82ffdcd7](https://github.com/Slatebox/slatebox/commit/82ffdcd78626eb5163ea5cf37f9151af988fd40a))
- **dark mode:** the canvas is dark in dark mode, its ink reads, and a chosen background is kept ([92bdc09b](https://github.com/Slatebox/slatebox/commit/92bdc09b0a6d91d82b533de8e898ed80721e89e2))
- **dark mode:** review fixes: copies of the drawing keep the slate's own colors, the minimap's dark frame shows, a plan's bars are dark ([6a43bbeb](https://github.com/Slatebox/slatebox/commit/6a43bbeb4138dea68fb394cd56aeb1d37d82a586))
- **first minute:** a new slate opens on a welcome, the library finds maps and plans, and Ask Slatebox reads as a conversation ([efb747d3](https://github.com/Slatebox/slatebox/commit/efb747d37beddeca39e49f365696d8f29e38bb00))
- **first minute:** review fixes: the welcome sits under what floats over the canvas, and its note is a slate's usual first note ([c2cd514a](https://github.com/Slatebox/slatebox/commit/c2cd514a7ec274a964e89db4e8fcba0fedb76768))
- **first minute:** review fixes: one new note everywhere, the library's words, the phone's conversation, one spacing scale ([92a476ac](https://github.com/Slatebox/slatebox/commit/92a476ac3b43b9045b0ea141fd1a0265ac1b513e))
- **first minute:** a new note's size is a pixel number, so its words wrap and the note grows ([e2b3d69a](https://github.com/Slatebox/slatebox/commit/e2b3d69abcaaa5770bda4e00312af476ece63059))
- **first minute:** Ask Slatebox's first turn follows the slate as it is now ([4ecfc24e](https://github.com/Slatebox/slatebox/commit/4ecfc24e8f0e6199eebba6fcabc3724bb7b27389))
- **agents:** invited agents suggest through the app's live suggestions (S2a adapter replaced by S1) ([34d1d30b](https://github.com/Slatebox/slatebox/commit/34d1d30b351acf8fa0d2602208d03a1d0327ea03))
- **slates.copy:** a copy is an ordinary slate; templates' copy switches go ([50280c2e](https://github.com/Slatebox/slatebox/commit/50280c2e242206c50174609f2a2b45f7bfcf2c83))
- **Breaking:** community slates, the template gallery and featuring are gone (the library replaced them) ([33f3ad7a](https://github.com/Slatebox/slatebox/commit/33f3ad7ac671253654e8595efe7c4d95f4384889))
- **renderer:** draw boards through the engine's slateboxjs/boards/still ([bc18f0eb](https://github.com/Slatebox/slatebox/commit/bc18f0eb2dbaa9d4b14c175a84b584247a5506f5))
- **connectors:** the invited agents' plan and layout prompts move into the prompt registry, byte for byte ([542bd4b8](https://github.com/Slatebox/slatebox/commit/542bd4b8e89d7c5acbc717184e92b8c7202ed893))

### Removed

- remove themes (picker, library, generator slates, AI preference, theme rule in delete) ([06efd145](https://github.com/Slatebox/slatebox/commit/06efd1450f95bb3c18d13f338736815c2266e374))
- **ui:** remove the legacy "Welcome To Slatebox!" dialog and its code ([57de1093](https://github.com/Slatebox/slatebox/commit/57de1093f053eb60aacbdbff7af6246a4919c53c))

### Fixed

- **presentations:** captions from the slate in each style's voice, beats that differ by style, honest quotes, every lit note in frame ([68f692b7](https://github.com/Slatebox/slatebox/commit/68f692b7472826d9a35fb0f78a86f165309001d0))
- **presentations:** pictures for every styled deck, counted up front and kept; publish builds its own slate copy; a share card that renders ([9bf24765](https://github.com/Slatebox/slatebox/commit/9bf247650aa93aa41ad0a107f989f32351fd812f))
- **presenter:** a styled deck is full bleed while authoring too; screen readers hear each step; fewer repaints ([91e3b0a8](https://github.com/Slatebox/slatebox/commit/91e3b0a8d23b90638a408c10772d049502391b38))
- **presenter:** the floating bar has no width cap (the player area stays uncapped); the stage exposes its engine to checks; changelog ([7a13240c](https://github.com/Slatebox/slatebox/commit/7a13240cce008362a42d4b9d71c1c5e17fb6efb9))
- **presentations:** Calm's kicker says 'Part 2 of 6' (never the counter's '2 / 6'); wider font estimates keep headlines in frame; the phone pill hides the planner chip and keeps tooltips off touch ([507b5520](https://github.com/Slatebox/slatebox/commit/507b5520557aa5878c6e580acb4d86d5eaa20d72))
- **presenter:** fit each note's words again once the styles' fonts have loaded, so a wide face never runs past its shape ([82431151](https://github.com/Slatebox/slatebox/commit/82431151fbf295e74ff133eff156e1eb3b811113))
- **presentations:** on a phone a dive's picture is the step's backdrop (its notes stay in frame, the picture stays big); publish falls back to the editor's copy, cut down, when the saved slate lags an edit ([78000158](https://github.com/Slatebox/slatebox/commit/78000158558bb15baaac434a20c6bc40cdd0f068))
- **presenter:** a slate of many boards presents every board's lanes, board by board ([9815ec79](https://github.com/Slatebox/slatebox/commit/9815ec798765d445ad339e837dc1aad4b27183b3))
- **presenter:** a board kept during this visit presents (and presents live) with its lanes ([0c508ba1](https://github.com/Slatebox/slatebox/commit/0c508ba16a0ff14109e756d5d7ef38e6bfbb896f))
- **presenter:** words are fitted in the faces they are drawn in; a word is never broken across lines ([823584fa](https://github.com/Slatebox/slatebox/commit/823584fa30a364292231a7cfcdbb844d49ad91ba))
- **presentations:** a restyle of a published version renders its share card again ([6ccf6bf6](https://github.com/Slatebox/slatebox/commit/6ccf6bf609c0492b7e390f10abeb1e50564828a9))
- **presenter:** the deck never scrolls up and leaves the window half blank ([5a1e6cc2](https://github.com/Slatebox/slatebox/commit/5a1e6cc2cce6690f011722450c007c0232e4d497))
- **canvas:** an agent's saved edit reaches every open canvas, a visitor with no account too ([ec5158b3](https://github.com/Slatebox/slatebox/commit/ec5158b37ae69ffba6c8326281a2bacb3f97d8be))
- **canvas:** no canvas saves an agent's run again; the refusal names the current revision ([e5cf2f46](https://github.com/Slatebox/slatebox/commit/e5cf2f4670de4ead80455db97614296a3e781dd0))
- **collaboration:** a visitor with no account saves their edits when the relay's keys are not set up ([f7488ee6](https://github.com/Slatebox/slatebox/commit/f7488ee6aa937c8753bd404075f1794d88e126e8))
- **boards:** a draft's tag clear of the phone's header; no gear across the focus frame (polish review) ([4ab78ffe](https://github.com/Slatebox/slatebox/commit/4ab78ffece2e3d04bcf8d7118e2c12a11eb2f722))
- **boards:** the board chrome reads on the dark canvas; a second board's columns and bars are dark too ([c5481a71](https://github.com/Slatebox/slatebox/commit/c5481a7113b4bc6fb8608c5e324b932d4c5ef28c))
- **boards:** the zoom pill stays beside the add button from a tablet up, never stretched across the canvas ([cf1be76c](https://github.com/Slatebox/slatebox/commit/cf1be76c1ea345bacb50921cded439638b25e0da))
- **boards:** one renderer for every board on every surface — slate cards draw the real board ([b935e0d0](https://github.com/Slatebox/slatebox/commit/b935e0d03b95bc3e78ccfd352a9daf0b19e1a39c))
- **workshops:** an empty note or a wordless add_card is a card named for the board ([99dd3041](https://github.com/Slatebox/slatebox/commit/99dd3041889539b3533d8156fa09638937e3fa55))
- **new slate:** every /new/<kind> board route loads its rulebook too ([2f2d691a](https://github.com/Slatebox/slatebox/commit/2f2d691af8e16eec732a696d525332bafe0e76d6))
- **ask slatebox:** the button works as soon as it is in sight; a request sent while the chat gets ready is sent ([bc5b8987](https://github.com/Slatebox/slatebox/commit/bc5b8987b2a6ac6307f0f4e1584388110cde9d03))
- **huddle:** the strip of people over the canvas leaves its empty room to the canvas ([cd7d3833](https://github.com/Slatebox/slatebox/commit/cd7d38338a0b868d4dde1ba07a77787d23ddd599))
- **privacy:** keep less: idempotency and replay records 24 hours, run receipts 90 days ([01372ac4](https://github.com/Slatebox/slatebox/commit/01372ac43c8aa27bed8706b2bfee710571de8cd5))
- **oauth:** advertise every scope a tool needs; consent explains each; OAuth step-up says reconnect ([86f354c9](https://github.com/Slatebox/slatebox/commit/86f354c9c566bb8f2e2f18affab97fdbd6705deb))
- **agents:** review findings: exact approvals, quoted notes, comment role, server @Slatebox, caps ([22ae3220](https://github.com/Slatebox/slatebox/commit/22ae3220b4783217d23eebe8962aed98ceb8ca85))
- **plans:** a note let go on a launch or hiring plan's days becomes a task on that day ([8619237c](https://github.com/Slatebox/slatebox/commit/8619237c2e22742ea561edfb7b097dcae34a305d))
- **my slates:** a slate's thumbnail is one picture named after the slate ([540fb413](https://github.com/Slatebox/slatebox/commit/540fb41309cb0e586435230f7d0ec120048f4207))
- **slates:** a board kept on an untitled slate names the slate ([a95ffef7](https://github.com/Slatebox/slatebox/commit/a95ffef733719581904e976ed725fe37b17aa43c))
- **plans:** a launch plan asked for with a date launches on that date ([2d3a7de6](https://github.com/Slatebox/slatebox/commit/2d3a7de6084f36a00306524be3e0e51fb97de0e3))
- **share:** a public slate's link shows a picture of its board ([7be38173](https://github.com/Slatebox/slatebox/commit/7be381732f97766e07019e50037aaec76eb92687))
- **mcp:** every tool has annotations.title, and tool descriptions say only what a tool does ([6b38bfbf](https://github.com/Slatebox/slatebox/commit/6b38bfbf4849fffd120f214f3a1551036a82c66e))
- **save:** a canvas save from a page that is behind changes only what its person changed ([f9a4a3b0](https://github.com/Slatebox/slatebox/commit/f9a4a3b07d6386e2cb76a604b7eae847cdf20701))
- **decision-path:** a refused move is "Move anyway", never "your model cannot call tools" ([c4522f73](https://github.com/Slatebox/slatebox/commit/c4522f73ee53e8c6b7d8ec1e8cb356247407ac4f))
- **mcp:** exec is open world (openWorldHint true) ([87bd4ace](https://github.com/Slatebox/slatebox/commit/87bd4ace0875530a33efcff1375cd19d7d89511f))
- **cookie-notice:** Got it dismisses on a phone for good, and the notice never covers the bar ([7fec1395](https://github.com/Slatebox/slatebox/commit/7fec139574e3da619c84bfd4d75d0a8c62221faf))
- **boards:** move anyway after review: exec holds every move made anyway, the page can't forge marks, a changed board asks again ([d8105c12](https://github.com/Slatebox/slatebox/commit/d8105c120aeadbce12e9194d9c5dd13050bbf4a7))
- **plus-menu:** AA contrast for the + dock, the phone add sheet and the zoom pill ([81402a39](https://github.com/Slatebox/slatebox/commit/81402a3919d8f5b5085e64429ee07fd5837a723d))
- **media:** read a poster by its bytes when the picture server labels it octet-stream ([dee222c4](https://github.com/Slatebox/slatebox/commit/dee222c41992d49e79464cd8a52e7517b8a38120))
- **integrate:** every method stays in the exec index; the shape notice stays first; video notes in the every-method test ([e77d6401](https://github.com/Slatebox/slatebox/commit/e77d6401daf0dfff93c1050fcf620b4f88ccff87))
- **media:** an agent's video note is a live suggestion; keeping it keeps the video ([bd005b05](https://github.com/Slatebox/slatebox/commit/bd005b054ec202ed6a33ef4b06bd1291bd7f3237))
- **connectors:** only a sign-in's owner can start it; provider sign-ins go to that provider's servers only ([548a94e9](https://github.com/Slatebox/slatebox/commit/548a94e9015680d692f10455bafd5388a50ae478))
- **agents:** only people keep suggestions; only an agent's owner lets it edit directly ([99f22cb9](https://github.com/Slatebox/slatebox/commit/99f22cb9434477067fc3ec5e00e759f8e740805a))
- **agents:** invited agents work where people look, with one chip each ([5e9c3f93](https://github.com/Slatebox/slatebox/commit/5e9c3f93b80fcef5a1065aa54bcf658b13214522))
- **media, agents:** posters must be Slatebox's own; pasted videos land on free space; plain gallery copy; new settings in the example ([08ed7bc1](https://github.com/Slatebox/slatebox/commit/08ed7bc1fb18e22181e80bba481a5c40110cbe4b))
- **agents:** one pointer per agent on screen; Cancel on Remove gives focus back ([2b1727a2](https://github.com/Slatebox/slatebox/commit/2b1727a2eec14874287e46d90c9eb0b28da696eb))
- **enterprise:** Cloud unlocks only with its own signed key; a key that ends mid-run locks the publication, the sweep and the browser too ([cfd0b1eb](https://github.com/Slatebox/slatebox/commit/cfd0b1ebc259591970966a3f360dec4a8cf95322))
- **agents:** @name reaches your own agent first; one agent per name on a slate ([fe919efa](https://github.com/Slatebox/slatebox/commit/fe919efad67bb93d450ea1984675ff30b553d331))
- **undo:** a board change is a step from the moment it is made; a drawing Keep in place keeps the page current ([b0090eea](https://github.com/Slatebox/slatebox/commit/b0090eea593408b4d630b3ee6830e65e7702c89b))
- **undo, move-anyway:** every move made anyway is one undo step of its own; the words name the canvas Undo (Ctrl/Cmd+Z) ([33216922](https://github.com/Slatebox/slatebox/commit/33216922de202c7a2e9d083c9d0068325030e5a2))
- **undo, move-anyway:** a board step ends where the server stored it, so undo after redo of a move made anyway works ([7f531f22](https://github.com/Slatebox/slatebox/commit/7f531f2262cfe52b0f93111691f4b6a81aea0ff7))
- **undo api:** an agent's slates.undo and slates.redo meet the rules its edits meet, never take back someone else's line, and a held undo names its edit ([a7f7a179](https://github.com/Slatebox/slatebox/commit/a7f7a179287d7ec468aa0e004ce5a2c8380e4b5f))
- **board undo:** after an undo that left a teammate's change alone, Redo leaves it alone too; a move made anyway is named as the dialog asked it ([0f274d36](https://github.com/Slatebox/slatebox/commit/0f274d3642b284b9e75ca71d49e64c14d82329a5))
- **canvas:** Agent tasks starts right of the canvas Undo and Redo, so it no longer covers them on a desktop ([741fa234](https://github.com/Slatebox/slatebox/commit/741fa234c73a755a51e6f33526f83b02658d11fb))
- **sticky:** + menu Sticky Note is the default rounded note, Lemon, no border, Sticky note effect; tile redrawn ([8ab01f54](https://github.com/Slatebox/slatebox/commit/8ab01f54e214c930fd19025944a539306c095a4a))
- **sticky:** review fixes - sticky height follows the copied font size; the tile fills its box with a folded corner ([146b3a69](https://github.com/Slatebox/slatebox/commit/146b3a69a86a1b8603d8222889c91e73fc506a49))
- **shapes:** icon outlines keep every point; pane trims dead picker, spends fewer searches ([9a6940b6](https://github.com/Slatebox/slatebox/commit/9a6940b6212b794231adccfbe9df870c47e560d5))
- **quick-add:** store a new shape's outline from its own origin, not in canvas coordinates ([8a1abd50](https://github.com/Slatebox/slatebox/commit/8a1abd50bebef0b50fecbca1b7ece6445fe61794))
- **quick-add, ai:** a note quick-added while zoomed lands in the middle of the view; AI notes store outlines from their origin ([4ddb96d3](https://github.com/Slatebox/slatebox/commit/4ddb96d39aa1c9920f83e46381a93f71b7a39cd3))
- **shapes:** custom shape tiles draw only the outline, no dash across the middle ([0374ede7](https://github.com/Slatebox/slatebox/commit/0374ede7eaf841c708178ec24ee601330fe015b8))
- **library:** a refine the AI could not answer says so, in plain words ([4f37d7c7](https://github.com/Slatebox/slatebox/commit/4f37d7c7f4db5a3fea3e2272b16578f8d7326233))
- **library:** the decision dialog keeps its words and its version while it closes ([cde3cb17](https://github.com/Slatebox/slatebox/commit/cde3cb17728b647812f5bf1c2fee59da68ee26a7))
- **renderer:** hand the engine's still renderer its modules (createStillRenderer) ([baf7b8b5](https://github.com/Slatebox/slatebox/commit/baf7b8b507fb2ce38e27e851c52de8a437b198aa))
- **library:** the template the app seeds itself is credited to Slatebox, not "A Slatebox user" ([51c02aa7](https://github.com/Slatebox/slatebox/commit/51c02aa72b89ba9bac7d8544a94f3c1b34fa6eab))
- **library:** the build bar's Save and Submit keep their words when the Ask Slatebox panel is open ([02bdf212](https://github.com/Slatebox/slatebox/commit/02bdf2129b13009696937767f888d313ceedbfe5))
- **library:** the security review's findings, each held by a test ([0a944686](https://github.com/Slatebox/slatebox/commit/0a944686904dd74f0f8922f0559aeb2c961feb35))
- **library:** what is taken out leaves shared caches within a minute ([b7cce0e0](https://github.com/Slatebox/slatebox/commit/b7cce0e0aa463718b4c86582d3e2f56d8324fb6e))
- **library:** the intent and UX review's findings in the app ([965883f4](https://github.com/Slatebox/slatebox/commit/965883f46ddf15ec8ef753bf851dcc33e279270d))
- **library:** the save sheet opens below the two-line build bar; the specs state the new behavior ([b46473d6](https://github.com/Slatebox/slatebox/commit/b46473d6d0766707066e8790108e60f336e9b9ee))
- **describe:** the index gives each method the start of its summary ([eecb9738](https://github.com/Slatebox/slatebox/commit/eecb9738f09717fb0b8ebc3cd5ba93b6ce2b8a4d))
- **library, undo:** a rule control's change is one step of the canvas's Undo ([f42369a8](https://github.com/Slatebox/slatebox/commit/f42369a8dfdb9d1bc8431cdbde752ca0686e9de7))
- **library, agents:** an agent's library.fork onto a slate and a kept refinement meet the agents' pause ([692557e4](https://github.com/Slatebox/slatebox/commit/692557e4ad1c098569c82e61bd04be3c499ba380))
- **library on prod:** every exec method stays named in factual words; no theme fields; prod's copy wording ([1f7e6bfa](https://github.com/Slatebox/slatebox/commit/1f7e6bfa7ae7d77c72043f319ef6816966d0287e))
- **ai-control:** review fixes for S0-S4: person-only rule, kill switches, breaker, prices, UI ([19870e25](https://github.com/Slatebox/slatebox/commit/19870e25cbfe10a49d8dd4946f72842dd90251c6))
- **ai-control:** Off follows the follows chain, Changes tab in words, Off before the rate limit, console warnings ([2c9090d3](https://github.com/Slatebox/slatebox/commit/2c9090d3fda90ed1c5dc7738989ebdea41059fae))
- **conversation:** a board described with no AI gets the real refusal, never a note holding the prompt ([81db7fec](https://github.com/Slatebox/slatebox/commit/81db7fec78204a523cb14459cf835f4b468f7f33))
- **library:** the self-review alert says it in plain words, not the API's selfReview ([1ddb76ab](https://github.com/Slatebox/slatebox/commit/1ddb76ab48145f2d5128357f20ac8a4ed953a63a))
- **library:** the version shown after approval is the stored publishedVersion ([7a4d327a](https://github.com/Slatebox/slatebox/commit/7a4d327a2f754e21b0c3485b43164fc3ced020b1))
- **library:** "Say it like this" never renames a column to a name another column has ([4156906d](https://github.com/Slatebox/slatebox/commit/4156906d4ab46efa5830a6b3300be65428d19b1a))
- **ai-control:** S5/S6 review: rollback eval gate, pins, cache keys, audit, lint, served-now truth ([1af666f2](https://github.com/Slatebox/slatebox/commit/1af666f234312acd6d5623ba9f35fa95c733e380))
- **ai-control:** Changes names a failed test run and a prompt's first draft; values table scrolls at 390 ([471d65ce](https://github.com/Slatebox/slatebox/commit/471d65ce17761eaaa5966f8ab572f7545844b71a))
- **library:** the build bar lives in the canvas header, never over the canvas ([58b84a50](https://github.com/Slatebox/slatebox/commit/58b84a50c569a52950b20ede509a82f7da6f03da))
- **library:** review panel docks beside the canvas; build bar reads in full at 1440, never folds on a desktop ([f0632c45](https://github.com/Slatebox/slatebox/commit/f0632c4565725394bcad24719f1d1ebd20f0941e))
- **library:** the build bar measures the header and gives way in a fixed order; a width x name sweep proves it ([a4023bb8](https://github.com/Slatebox/slatebox/commit/a4023bb853421970846de811f89640dea70e6964))
- **boards:** look sentences leave the wording to the agent, ask about one column, clear colors, and say a look the board has ([4333985b](https://github.com/Slatebox/slatebox/commit/4333985b71e13ce94913801e0b4079884b1bbf73))
- **chat:** on a phone the newest turn's own buttons are in sight; 'make it pop' with a column selected still offers looks ([c3fa1c30](https://github.com/Slatebox/slatebox/commit/c3fa1c30bc04870f1ab008f61687c9c59fe5b952))
- **sso:** keep prod's Suspense and /oauth/consent route beside the SSO gate and /sso/done ([83837cb9](https://github.com/Slatebox/slatebox/commit/83837cb94e3a045000b2a5c559718e3b6ed3fc08))
- **sso:** SSO only closes the embed page; prod has no /api/public-presentations ([d5b649f9](https://github.com/Slatebox/slatebox/commit/d5b649f9d41ebabf4c5667f5c0552fde0002d9ea))
- **self-host:** commit the image's settings module; the build refuses ignored files; README says the image is being published ([231bdee2](https://github.com/Slatebox/slatebox/commit/231bdee29f9abfd4956cf270dbdc61369cccb726))
- **mcp:** install_slatebox links the install guide's troubleshooting section ([70e26117](https://github.com/Slatebox/slatebox/commit/70e261176440691fd0bf2b1c614c6fc97e783a73))
- **install:** commit the settings modules; install_slatebox off until npm publish; publish needs a digest pin ([83605135](https://github.com/Slatebox/slatebox/commit/83605135c5bbe72957088fcd2038387f3aa92239))
- **suggestions:** Keep and Discard at the same moment never undo each other; a line whose end is gone is refused ([ffa41020](https://github.com/Slatebox/slatebox/commit/ffa410209e5c8a6c241788315d5b90e1c959d8f1))
- **connectors:** one ask is one answer; beside earlier answers; counts not replies in history; re-invite a paused agent ([11bd79f0](https://github.com/Slatebox/slatebox/commit/11bd79f06ea3f90df4058da45e753988e932b2bf))
- **agents:** the gallery waits for the live cards; Ask Slatebox keys each ask, cancels cleanly, keeps Slatebox's own starts with Slatebox ([5f8fd041](https://github.com/Slatebox/slatebox/commit/5f8fd041c45149701617e9e207608894957cfeda))
- **agents:** the same ask while its answer waits is said once in Ask Slatebox ([19dc1706](https://github.com/Slatebox/slatebox/commit/19dc1706cffd0fd1bcb65352fc7688cf88eb9589))
- **agents:** load the suggestions' drawing (slateboxjs/suggestions) only when a suggestion waits ([177d57e9](https://github.com/Slatebox/slatebox/commit/177d57e929a7a295b890e0baa8be011b64d20c42))
- **agents:** a pointer whose agent's suggestion waits says "Waiting for you", never "Done" ([a695484d](https://github.com/Slatebox/slatebox/commit/a695484da7f1ff59b78f01f4f56d4b0271db48a6))

### Security

- **security:** actions that reach outside addresses (discovering, signing in to, inviting and asking outside agents, video lookups) are rate-limited per account whoever calls them, a signed-in page included; the MCP 401 challenge asks to read and edit only ([91725513](https://github.com/Slatebox/slatebox/commit/917255132bc3a9f50c40ac4436184f5c63bde86e))

## [1.3.21] - 2026-07-16

### Added

- Added a validated, idempotent slate-operation contract shared by AI chat and
  authenticated HTTP clients, with personal read/write API tokens and audit
  records available from the new Developer profile tab.
- Added the `slatebox-mcp` package with read, add, update, delete, connect, and
  arrange tools over the authenticated Slatebox API.

### Changed

- Routed every existing-slate chat message through a bounded DeepInfra Qwen
  edit classifier before the legacy content generator, preserving unrelated
  nodes and styling for direct manipulation requests.
- Promoted DeepInfra Qwen as the presentation planner after live evaluation cut
  the representative plan from 43 seconds to 8, with DeepSeek Terminus as the
  all-DeepInfra fallback.

### Fixed

- Prevented simple node-edit prompts from becoming new prompt nodes or changing
  the canvas theme, and added visible progress plus verified terminal chat
  responses after mutations finish.
- Applied authenticated external operations to active collaboration sessions
  while persisting the same materialized, idempotent plan server-side.
- Kept directly connected presentation steps in the transition frame so their
  relationship line remains visible, and anchored narrative bars edge to edge.

## [1.3.20] - 2026-07-16

### Fixed

- Expanded full-screen presentations across the complete viewport instead of
  constraining the stage to Material UI's desktop container width.
- Kept SlateboxJS v3 relationship lines and arrow markers visible during
  presentation pan and zoom, while avoiding compounded opacity on node
  descendants and shared connector groups.

## [1.3.19] - 2026-07-15

### Fixed

- Attached orphan top-level AI output to the real prompt node for structured
  graph layouts while preserving intentional standalone nodes in freeform
  diagram recreation.

## [1.3.18] - 2026-07-15

### Fixed

- Consumed anonymous onboarding prompts as one-shot URL inputs before starting
  welcome generation, preventing hard reloads from charging for and appending
  duplicate AI content.

## [1.3.17] - 2026-07-15

### Fixed

- Upgraded to `slateboxjs@3.0.3` so compatibility node wrappers rebind to
  replacement v2 nodes after `loadJSON`, preserving generated root
  relationships across persistence and reload.

## [1.3.16] - 2026-07-15

### Fixed

- Persisted AI graph layout moves through the SlateboxJS v3 collaboration
  contract and automatically fit the completed graph into view.
- Restored generated parent-child and decorative-node relationships without
  relying on removed v1 node-add callbacks.

## [1.3.15] - 2026-07-15

### Fixed

- Restored deterministic server-calculated graph layout for AI-generated
  slates on SlateboxJS v3, with response validation and local overlap removal
  as a bounded fallback.

## [1.3.14] - 2026-07-15

### Fixed

- Mapped all generated `main` parent aliases to the slate's real center-node ID
  before graph layout, preventing expert-generated mind maps from stacking as
  disconnected nodes.

## [1.3.13] - 2026-07-15

### Changed

- Routed the default expert-collaborator mind-map generator through DeepInfra
  DeepSeek V3.1 Terminus with Qwen3-235B Instruct as its bounded fallback.
- Stored provider-normalized assistant tool calls and tool results so DeepInfra
  generation conversations retain usable follow-up history.

### Fixed

- Parsed generation responses from the provider-neutral tool-call contract and
  added bounded validation for malformed `respond` tools, nodes, and ids.

## [1.3.12] - 2026-07-15

### Changed

- Routed welcome chat through DeepInfra Qwen3-235B Instruct with DeepSeek V3.1
  Terminus as an all-DeepInfra fallback.
- Forced the `setIntention` tool only for explicit `!!` requests and added a
  bounded semantic retry for undersized implementation briefs.

### Fixed

- Corrected the welcome tool JSON schemas for array items, object properties,
  and required fields so provider tool contracts are valid.

## [1.3.11] - 2026-07-15

### Fixed

- Accepted provider-normalized plain-text replies for welcome chat while
  retaining strict JSON enforcement for structured presentation, layout, and
  slate-generation requests.
- Prevented valid DeepInfra follow-up replies after welcome tool calls from
  entering the invalid-JSON retry loop and timing out.

## [1.3.10] - 2026-07-15

### Changed

- Promoted welcome chat to DeepInfra DeepSeek V3.2 after three consecutive
  Slatebox-specific routing, tool-shape, instruction-length, and latency gate
  passes; Anthropic remains the bounded fallback.
- Kept automatic layout on Anthropic because both DeepSeek V3 and V3.2 still
  produced collisions in the live layout gate.

### Fixed

- Applied the configured welcome-chat fallback to initial, continuing, and
  post-template provider requests.

## [1.3.9] - 2026-07-15

### Fixed

- Restored active SlateboxJS v3 node groups and their visible descendants to
  full opacity during presentation playback and viewpoint previews.

## [1.3.8] - 2026-07-15

### Fixed

- Preserved the absolute coordinate origin from SlateboxJS v3 fit-to-content
  SVG exports so presentation canvases render their nodes instead of a blank
  viewport.
- Kept the generated presentation name in the client after DeepInfra replaces
  the immediate local sequence.

## [1.3.7] - 2026-07-15

### Added

- Added a provider-neutral AI request contract with normalized tool calls,
  token usage, bounded request timeouts, and privacy-conscious provider
  telemetry.
- Added live DeepInfra quality gates for presentation planning and automatic
  layout generation so feature migrations can be based on Slatebox-specific
  results.
- Added literal-safe deployment rendering coverage for both test and production
  manifests.

### Changed

- Centralized per-feature AI provider selection. Presentations use DeepInfra
  with bounded Anthropic fallback. Welcome chat and automatic layout remain on
  Anthropic, with DeepInfra welcome fallback available, until a DeepInfra model
  passes their Slatebox-specific latency and collision-free layout gates.

## [1.3.6] - 2026-07-14

### Changed

- Moved automatic presentation planning from Anthropic to DeepInfra's
  OpenAI-compatible tool-calling API, using DeepSeek V3 by default.
- Added development support for an env-style `settings.local.json` containing
  `API_KEY_DEEP_INFRA`, while deployed environments use Meteor settings.

## [1.3.5] - 2026-07-14

### Fixed

- Limited presentation background cleanup to direct SVG background elements so
  nested node rectangles cannot abort automatic presentation rendering.

## [1.3.4] - 2026-07-14

### Fixed

- Made the automatic presentation sequence interactive immediately while AI
  planning runs in the background, with a bounded provider timeout so a missing
  or invalid provider key cannot leave presentation controls on "Updating."

## [1.3.3] - 2026-07-14

### Fixed

- Adapted presentation SVG export and layout extraction to the SlateboxJS v3
  engine so automatic presentations render instead of hanging on update.
- Made the start and end arrowhead controls independent, with each button
  reflecting and changing only its own endpoint.
- Added Miro-style custom-shape resizing through `slateboxjs@3.0.2`: drag to
  stretch freely, or hold Shift to preserve proportions.

## [1.3.2] - 2026-07-14

### Changed

- Simplified relationship properties into clearer path, endpoint, stroke, and
  arrowhead controls with icon-based endpoint locking and tooltips.

### Fixed

- Restored text and shape animations through `slateboxjs@3.0.1`.
- Kept presentation mode usable with an automatic local sequence when AI
  presentation planning is unavailable.
- Corrected source arrowheads so both ends have a clean point at the node edge.

## [1.3.1] - 2026-07-14

### Changed

- Reworked anonymous-account claiming so guests can keep using Slatebox without
  registering, while offering a clear email-and-password path to save their
  work across devices.

### Fixed

- Prevented generated guest credentials from appearing in registration forms
  while anonymous-user state is still loading.

## [1.3.0] - 2026-07-14

### Added

- Added two-client collaboration coverage, production-data fixtures, health
  probes, and a registry-backed production-candidate gate.

### Changed

- Ported the canonical application to Meteor 3.5 and the immutable
  `slateboxjs@3.0.0` package.
- Reworked canvas interactions, grouping, presentation, persistence, themes,
  primitive paths, and undo/redo around the SlateboxJS v3 engine.
- Updated the production runtime to Node 24.15.0 and hardened its native and
  generated server dependency boundary.

## [1.2.6] - 2025-05-23

### Fixed

- Adjusted slate background color in present dialogue to fill the entire screen
- Renamed bg color atom with word `Atom` so it is more explicit

## [1.2.5] - 2025-05-20

### Changed

- tweaks to support look & feel for light/dark mode (especially for things like boxShadow / borderColor on initial pages, etc).
- updated chips be contained in onboarding rather than outlined.

## [1.2.4] - 2025-05-20

### Changed

- Refactored `web/app/client/main.jsx` to resolve an invalid hook call error by introducing an `AppWrapper` component to manage global state and routing.
- Updated `PresentSlateDialogue.jsx` to use the `slateBackgroundColor` Jotai atom for its background style, replacing direct DOM access.

## [1.2.3] - 2025-05-20

### Changed

- removed the sb-bg-dark default

- Improved responsive design and mobile usability for the `GetStarted` and `Login` pages.
  - Ensured content is centered and uses available space effectively on smaller screens.
  - Adjusted layout of onboarding choices in `GetStarted` to prevent overflow and improve readability on mobile devices.

### Fixed

- Corrected the summary sentence display in the `GetStarted` onboarding flow to prevent a hanging period on mobile views.

## [1.2.1] - 2025-05-20

### Fixed

- always default to dark mode on getstarted and login

## [1.2] - 2025-05-19

### Added

- `react-transition-group` to project dependencies to support animations in the Get Started flow.
- User profile information (`usageContext`, `schoolRole`, `userRole`) gathered during the "Get Started" questionnaire is now saved to `Meteor.user().profile` when a new slate is created.
- Created a reusable `AnimatedLogo.jsx` component from the animated logo in `GetStarted.jsx`.

### Changed

- Improved performance of color updates in Line Properties by debouncing the `onChange` handler for the `HexColor` component.
- Refined color update propagation from `HexColor` in `LineProperties` by removing redundant debounce, relying on `HexColor`'s internal debounce.
- Restructured the "Get Started" page into a multi-step questionnaire to gather user context (usage purpose, role) before slate creation.
- Refined "Get Started" questionnaire: removed explicit step numbering, enabled auto-advance on selection, added back navigation, and implemented an editable summary view before enabling the main creation input. Removed "Referral Source" step.
- Implemented slide animations between steps in the "Get Started" questionnaire using `react-transition-group`.
- Transformed the summary view in the "Get Started" questionnaire into a single, flowing sentence with inline clickable chips for editing selections.
- Adjusted summary sentence wording for professions to read "in a [PROFESSION] role" and improved spacing of inline chips.
- Corrected slide animation directions in the "Get Started" questionnaire: advancing steps now have new content enter from the right, and regressing steps have new content enter from the left.
- Updated school role selection chip labels from "As a Teacher"/"As a Student" to "Teacher"/"Student" in the "Get Started" questionnaire.
- Refined summary sentence construction in "Get Started" questionnaire, particularly for the student path, to read "...as a [Student Type] [Student]."
- Changed the question for teacher type selection from "What type of educator are you?" to "Where do you teach?".
- Updated labels for specific educator types in the "Get Started" questionnaire (e.g., "Elementary or secondary school", "Specialty Course or MasterClass").
- Adjusted styling of the summary view in "Get Started" questionnaire to remove box shadow and conditionally render the main input field only when the summary is shown, positioning it closely below.
- Updated routing to render `GetStarted.jsx` directly from `App.jsx` for the `/getStarted` route, bypassing `Main.jsx` and its `AppBar` for this specific page.
- Refactored the `/login` route to be a standalone page. This is achieved by adding specific logic in `App.jsx` to render the `Login` component directly, bypassing `Main.jsx` and its `AppBar`, similar to how `/getStarted` is handled.
- Updated `GetStarted.jsx` to use the new `AnimatedLogo.jsx` component.
- Refactored `Login.jsx`:
  - Page content is now centered, similar to `GetStarted.jsx`.
  - The `AnimatedLogo.jsx` component is now displayed at the top of the Login page.
  - The "Start now. No Registration required." button now navigates to the `/getStarted` page instead of creating an anonymous user.
- Updated `Login.jsx` page design:
  - Applied the same dynamic background pattern as the `GetStarted.jsx` page.
  - Replaced the lock icon and "Sign in" text with a new title "Login to slatebox", styled consistently with the `GetStarted.jsx` welcome message.
- Refactored application routing to consolidate route definitions and ensure a single Jotai provider instance. Top-level routes (`/present`, `/start`, `/login`) are now handled in `main.jsx` to provide a lightweight experience, bypassing full app context (Daily.co, sidebars, etc.). The main application routes remain in `SBRoutes.jsx`, loaded via `<App />` which initializes the full application context.

### Fixed

- Resolved client-side routing errors between standalone pages (e.g., /login, /getStarted) by refactoring `App.jsx` to use a single top-level router.
- Defined the missing `examplePromptsToDisplay` variable in `GetStarted.jsx` to correctly show example prompts.

## [1.1.6] - 2025-05-10

### Fixed

- Fixing use theme, using correct sb logomark in published presentations, some process cleanup

## [1.1.5] - 2025-05-10

### Fixed

- fixed issue w/ drawer staying open when users are logged out via Register component (when user already exists).

### Changed

- some more style fixes, specifically to components within NodeDrawer.
- some updates to make yellow more readable in light mode.

## [1.1.4] - 2025-05-09

### Fixed

- fixed appBar issues after logout.

### Changed

- updated styles of Present section to match new theme.

## [1.1.3] - 2025-05-05

- Fix for presentation buttons in the UI (set to #000 or the brand kit control color)

## [1.1.2] - 2025-05-03

### Added

- Ability to delete individual Slate Presets (except the 'Default Preset') via a trash icon in the Brand Kit > Slate Presets dropdown.

### Changed

- Replaced preset deletion mechanism: Instead of delete icons per preset, a 'Clear Preset Configuration' (X) icon now appears next to the _selected_ preset in the Brand Kit dropdown if it has saved settings. Clicking it removes the saved configuration for that preset.

### Fixed

## [1.1.1] - 2025-05-02

### Fixed

- Issue creating stripe billing session

## [1.1] - 2025-04-30

### Added

- **Documentation Process & Structure:**
  - Created `docs/CONTRIBUTING_DOCS.md` defining guidelines for AI-assisted documentation generation.
  - Established documentation directory structure (`docs/features/`, `docs/flows/`, etc.).
  - Created main `docs/README.md` as the documentation entry point.
  - Relocated AI interaction flow document to `docs/flows/ai-slate-generation.md`.
  - Implemented navigation convention with backlinks in documentation and diagram files.
  - Created Cursor rules (`.cursor/rules/*.mdc`) to enforce documentation guidelines.
  - Updated Mermaid diagram (`docs/diagrams/AI_process_flow-mermaid.md`) based on detailed code analysis.

### Changed

- Refined `docs/README.md` for clarity and conciseness.
- Updated `docs/CONTRIBUTING_DOCS.md` with guidelines for README conciseness and diagram linking/embedding.
- Improved readability of selected tab text in light mode across the application via theme update.
- Changed "Brand Kit" menu icon from `BrushIcon` to `PaletteIcon` for better differentiation from "Themes".

## [1.0.85] - 2025-04-15

### Fixed

- Retaining AI chat history on a slate prior to the intention being set (welcomeAid).
- Branding kit layout changes
- AI Usage check (doh) for non paying users

## [1.0.84] - 2025-04-13

### Fixed

- Refined logo upload filename generation in `BrandingGuidelines.jsx` to prevent duplicate file extensions.

## [1.0.80] - 2025-04-13

### Added

- Display hex color code in parentheses next to color name/value in Branding Guidelines Color Palette editor.
- Display hex color code in parentheses on tooltip for color swatches in Color Preset editor.

### Changed

- Refactored `BrandPreviewSlate` to use surgical updates (`invoke`) for example nodes, improving responsiveness to preset changes.
- Updated font handling in Branding Presets and `BrandPreviewSlate`:
  - UI state uses font shorthand names (e.g., 'bangin1').
  - Preview renders nodes using the correct CSS font value (e.g., 'bangers') based on the selected shorthand.
  - Updated font saving logic in Branding Presets.
- Presentation Mode control colors (background and foreground) are now sourced directly from the hex values stored in the `currentPresentation` atom (`presentationMenuBgColorKey`, `presentationControlsColorKey`) within `BasePresent.jsx`, removing the need for props.
- Updated `ColorPresetEditor` to save hex values directly for presentation colors and correctly display selection checkmarks using ID lookups.
- Updated `BrandPreviewSlate` to use saved hex values directly for presentation color previews.
- Removed fallback gradient generation via `Meteor.callAsync` in `createSlate.js` and `BrandPreviewSlate`, relying solely on pre-calculated `gradientColors` stored in presets.
- Stitched in the branding guidelines into the infographic intention prompt as a first pass, using the `{{technicalInstructions}}` placeholder.

### Fixed

- Ensured `BrandPreviewSlate` centers the view on example nodes after updates.
- Ensure default intentionId is used for prezi controls out of the gate

## [1.0.78] - 2025-04-07

### Brand Kit Enhancements

- Brand Kit presets (colors, fonts, background) now apply automatically when creating new slates.
- Default presets use the Organization Setting `default` intention.
- New server method `organizationSettings.getByQuery` added for targeted fetching.
- Added a live preview slate to the Brand Kit settings page.
- Preview slate uses default styles (white radial gradient, specific node colors/fonts) when no preset is selected/saved.
- Preview slate now creates multiple category/note nodes based on selected preset colors.
- Preview slate nodes dynamically resize based on text content and style.
- Added debounced layout overlap removal to preview slate.
- Added informational note below the preview slate.
- Presentation Mode checkbox in Brand Kit settings is auto-selected when Presentation preset tab is clicked.
- Fixed various bugs related to preset application, preview node removal, and logo visibility.

## [1.0.77] - 2025-03-26

- Support for copying a slate and its published presentation from the marketing side

## [1.0.75] - 2025-03-22

- Fixes for org settings and permissions

## [1.0.69] - 2025-03-22

- Mobile fixes for presentations

## [1.0.65] - 2025-03-22

- Updated authManager to ensure awaiting

## [1.0.64] - 2025-03-19

- Adjustments in presentation, better colors, fixes

## [1.0.63] - 2025-03-16

- Better SVG presentation details

## [1.0.54] - 2025-03-15

- CSS SVG transform fixes for angled text

## [1.0.49] - 2025-03-09

- Fixed present to have a better iframe embed - much less bloat, and split the public vs editable presentation into a single backend object
- More work on the dang presentations and autoplay
- resizeobserver on basepresent, better handling of onHover

## [1.0.42] - 2025-03-04

- Mobile fixes

## [1.0.41] - 2025-03-02

- Added featurePresentation for homepage

## [1.0.40] - 2025-03-01

- Enhanced AI diagram generation with improved layout algorithms
- Improved real-time collaboration performance with optimized CRDT operations
- Fixed issue with presentation mode transitions
- Updated Claude integration to use latest API features

## [1.0.39] - 2025-02-26

- Adding playOnHover for embedding

## [1.0.37] - 2025-02-25

- Upping max_tokens for anthropic to 128k
- Upgraded anthropic engine to claude-3-7-sonnet-latest for welcome chat

## [1.0.35] - 2025-02-25

- Added AI layout optimization
- Created new slateboxjs force directed layout algo instead of using graphviz API or AI prompts

## [1.0.34] - 2025-02-07

- Fixed AI category handling

## [1.0.22] - 2025-01-28

- Fixed AI request indicator
- Much better AI handling for presentations

## [1.0.19] - 2025-01-19

- Fixed presentation mode issues (highlighting, panning, zooming, and viewpoint deletion)
- Upgraded slateboxjs to 2.5.3
- Better AI workflow for diagramming

## [1.0.13] - 2025-01-01

- All the work to rebuild the app with meteor 3.1, upgrading node 22, MUI update, and AI simplification

## [0.22.6] - 2024-05-08

- Support for exporting individual node as SVG or PNG or a group of nodes

## [0.21.3] - 2024-05-01

- Support for orthogonal and bezier lines
- New Image Diagram to Slate using ChatGPT4 with vision. Early release.
- Upgraded the Kubernetes cluster tooling

## [0.20.0] - 2024-04-18

- Rendering and template fixes

## [0.19.0] - 2024-04-15

- Collaboration improvements

## [0.18.0] - 2024-04-07

- Education certification

## [0.17.1] - 2024-03-13

- Tweaks for multi-user CRDT feedback
- AI Collab fixes

## [0.16.0] - 2024-03-06

- CRDT updates for full collab

## [0.15.1] - 2024-01-17

- Major shift to Yjs/CRDT for collaboration

## [0.14.5] - 2024-01-17

- More work in adhoc AI

## [0.14.1] - 2024-01-14

- Added AI at the node level

## [0.13.3] - 2024-01-06

- Fix for the conversation

## [0.13.1] - 2023-12-31

- Refining the conversation with puncuation, endpointing, and more stable note-taking and AI conversations

## [0.12.0] - 2023-11-23

- Ability to add/remove/update AI conversations for orgs

## [0.11.0] - 2023-11-20

- Bugfixes, swapping AWS polly for openai TTS, post Altman's crazy ousting

## [0.10.4] - 2023-11-06

- Bugfixes, leveraging openai's latest models

## [0.10.0] - 2023-11-05

- Created real-time API conversations

## [0.90.2] - 2023-08-27

- Added deepgram transcription capabilities to huddling
- Isolated Huddle to its own component

## [0.80.0] - 2023-07-23

- API creation v1, bug fixes

## [0.79.7] - 2023-06-25

- Hotfix for the image saving

## [0.79.6] - 2023-06-24

- Allow embedded slate images to auto-update when the user changes them

## [0.79.5] - 2023-06-05

- Added embeddable img with websockets
- Added richer noun project integration
- Bug fixes on magic links

## [0.78.0] - 2023-05-07

- Added passwordless login

## [0.77.19] - 2023-05-07

- Actual push to test

## [0.77.17] - 2023-05-07

- Last release before go live hopefully
- Fixed welcomeMessage to show after unicorns, reenabled dur during movenodes in collaboration
- Fixed bug where too many AI slates were being created in the passthrough

## [0.77.15] - 2023-04-30

- Added video guides
- Added better mobile handling of screen size
- Added pulsing help icon
- Fixed SVG filters on mobile

## [0.77.13] - 2023-04-30

- Data loss, bug fixes

## [0.77.6] - 2023-04-29

- Rebuilt kubernetes cluster

## [0.77.5] - 2023-04-26

- Implemented URL and template magic links
- Safari filter fix
- Added template and URL magic links
- Added note for mobile browsers

## [0.77.1] - 2023-04-23

- Sped up template genning, bug fix

## [0.76] - 2023-04-23

- Private beta teams, custom prompts in templates, material ui fixes

## [0.74] - 2023-04-22

- Added passthrough auto template populating, URL into diagrams

## [0.73] - 2023-04-20

- Upgraded react-router-dom, added magiclinks, fixed org guestview bugs

## [0.72.6] - 2023-04-09

- Adding easier categorization of template segments

## [0.72.0] - 2023-04-09

- Adding AI Auto population of templates

## [0.71.4] - 2023-04-03

- Adding AI Mindmaps

## [0.70.0] - 2023-02-26

- Loading custom AWS and other icons into iconPacks

## [0.69.0] - 2023-01-25

- Creating iconPacks

## [0.68.0] - 2023-01-25

- Updating quick node actions with more features

## [0.67.6] - 2023-01-25

- Upgrading slateboxjs for individual selection of nodes and style editing

## [0.66.2] - 2023-01-25

- Hotfix for markdown and tagging retention

## [0.66] - 2022-01-20

- Added frame-savable template png generation

## [0.63] - 2022-10-01

- Added markdown and tagging for templates

## [0.61] - 2022-10-01

- Upgrading to recoil

## [0.26] - 2022-10-01

## [0.16] - 2022-07-10

### Added

### Changed

- Added daily api key

## [0.13] - 2022-07-09

### Added

### Changed

- Fix to the user management page
- Huddle toggle cleanup

## [0.12] - 2022-07-07

### Added

### Changed

- Audio only huddles by default

## [0.11] - 2022-07-07

### Added

### Changed

- Added video & audio chat
- Adjusted verbiage for pricing tiers, including video/audio chat and google docs integration

## [0.10.10] - 2022-07-03

### Added

### Changed

- Fix for the licensing language

## [0.10.9] - 2022-07-03

### Added

### Changed

- Fix to snapshots to avoid undefined Slatebox object.
- Added github release.yml file for auto versioning and release notes.

## [0.10.8] - 2022-04-26

### Added

### Changed

- Updated to better collab handling in slateboxjs
- Fix for quicknode add node to be compliant with better collab handling

## [0.10.7] - 2022-04-26

### Added

- Adding gpdr compliance
- Added ToS and Privacy documents

### Changed

## [0.10.6] - 2022-04-26

### Added

### Changed

- Missing cloudLink param

## [0.10.1] - 2022-04-24

### Added

### Changed

- Reorganized cloud link and export options
- Slateboxjs multiselection bug fix

## [0.10.0] - 2022-04-24

### Added

- Google Doc Integration

### Changed

- Fixed bug with node behavior
- Fixed bug with focus during add text only node

## [0.9.11] - 2022-04-14

### Added

### Changed

- Messages cleanup, explicit system v chat checks

## [0.9.10] - 2022-04-14

### Added

### Changed

- Payment changes, message sub changes

## [0.9.9] - 2022-03-16

### Added

### Changed

- Adjusting tweaks for streamy DDP

## [0.9.6] - 2022-03-16

### Added

### Changed

- Tweaks for streamy DDP

## [0.9.5] - 2022-03-16

### Added

### Changed

- Fixed dns name to include port 3000 for streamy

## [0.9.4] - 2022-03-16

### Added

### Changed

- Changed chat so an empty message isn't broadcast
- Updated streamy broadcasts to use dns names instead of IP

## [0.9.3] - 2022-03-16

### Added

- Added chat during collaboration
- Added follow me mode for slate canvas and zoom syncing during collaboration

### Changed

- Fixes for remote cursor position

## [0.9.2] - 2022-03-08

### Added

### Changed

- Migrated to npm installed slateboxjs instead of local

### Renoved

## [0.9.1] - 2022-03-05

### Added

### Changed

- Hotfix for collaboration

### Renoved

## [0.9.0] - 2022-03-02

### Added

- Initial versioning

### Changed

### Removed

### Fixed

- Removed unused imports and fixed import naming conflict in `Main.jsx`.

[Unreleased]: https://github.com/Slatebox/slatebox/compare/v2.101.1...HEAD
[2.101.1]: https://github.com/Slatebox/slatebox/compare/v2.101.0...v2.101.1
[2.101.0]: https://github.com/Slatebox/slatebox/compare/v2.100.0...v2.101.0
[2.100.0]: https://github.com/Slatebox/slatebox/compare/v2.99.0...v2.100.0
[2.99.0]: https://github.com/Slatebox/slatebox/compare/v2.98.1...v2.99.0
[2.98.1]: https://github.com/Slatebox/slatebox/compare/v2.98.0...v2.98.1
[2.98.0]: https://github.com/Slatebox/slatebox/compare/v2.97.0...v2.98.0
[2.97.0]: https://github.com/Slatebox/slatebox/compare/v2.96.0...v2.97.0
[2.96.0]: https://github.com/Slatebox/slatebox/compare/v2.95.0...v2.96.0
[2.95.0]: https://github.com/Slatebox/slatebox/compare/v2.94.0...v2.95.0
[2.94.0]: https://github.com/Slatebox/slatebox/compare/v2.93.0...v2.94.0
[2.93.0]: https://github.com/Slatebox/slatebox/compare/v2.92.0...v2.93.0
[2.92.0]: https://github.com/Slatebox/slatebox/compare/v2.91.0...v2.92.0
[2.91.0]: https://github.com/Slatebox/slatebox/compare/v2.90.0...v2.91.0
[2.90.0]: https://github.com/Slatebox/slatebox/compare/v2.89.0...v2.90.0
[2.89.0]: https://github.com/Slatebox/slatebox/compare/v2.88.1...v2.89.0
[2.88.1]: https://github.com/Slatebox/slatebox/compare/v2.88.0...v2.88.1
[2.88.0]: https://github.com/Slatebox/slatebox/compare/v2.87.3...v2.88.0
[2.87.3]: https://github.com/Slatebox/slatebox/compare/v2.87.2...v2.87.3
[2.87.2]: https://github.com/Slatebox/slatebox/compare/v2.87.1...v2.87.2
[2.87.1]: https://github.com/Slatebox/slatebox/compare/v2.87.0...v2.87.1
[2.87.0]: https://github.com/Slatebox/slatebox/compare/v2.86.1...v2.87.0
[2.86.1]: https://github.com/Slatebox/slatebox/compare/v2.86.0...v2.86.1
[2.86.0]: https://github.com/Slatebox/slatebox/compare/v2.85.1...v2.86.0
[2.85.1]: https://github.com/Slatebox/slatebox/compare/v2.85.0...v2.85.1
[2.85.0]: https://github.com/Slatebox/slatebox/compare/v2.84.1...v2.85.0
[2.84.1]: https://github.com/Slatebox/slatebox/compare/v2.84.0...v2.84.1
[2.84.0]: https://github.com/Slatebox/slatebox/compare/v2.83.2...v2.84.0
[2.83.2]: https://github.com/Slatebox/slatebox/compare/v2.83.1...v2.83.2
[2.83.1]: https://github.com/Slatebox/slatebox/compare/v2.83.0...v2.83.1
[2.83.0]: https://github.com/Slatebox/slatebox/compare/v2.82.0...v2.83.0
[2.82.0]: https://github.com/Slatebox/slatebox/compare/v2.81.0...v2.82.0
[2.81.0]: https://github.com/Slatebox/slatebox/compare/v2.80.2...v2.81.0
[2.80.2]: https://github.com/Slatebox/slatebox/compare/v2.80.1...v2.80.2
[2.80.1]: https://github.com/Slatebox/slatebox/compare/v2.80.0...v2.80.1
[2.80.0]: https://github.com/Slatebox/slatebox/compare/v2.79.2...v2.80.0
[2.79.2]: https://github.com/Slatebox/slatebox/compare/v2.79.1...v2.79.2
[2.79.1]: https://github.com/Slatebox/slatebox/compare/v2.79.0...v2.79.1
[2.79.0]: https://github.com/Slatebox/slatebox/compare/v2.78.0...v2.79.0
[2.78.0]: https://github.com/Slatebox/slatebox/compare/v2.77.0...v2.78.0
[2.77.0]: https://github.com/Slatebox/slatebox/compare/v2.76.3...v2.77.0
[2.76.3]: https://github.com/Slatebox/slatebox/compare/v2.76.2...v2.76.3
[2.76.2]: https://github.com/Slatebox/slatebox/compare/v2.76.1...v2.76.2
[2.76.1]: https://github.com/Slatebox/slatebox/compare/v2.76.0...v2.76.1
[2.76.0]: https://github.com/Slatebox/slatebox/compare/v2.75.0...v2.76.0
[2.75.0]: https://github.com/Slatebox/slatebox/compare/v2.74.1...v2.75.0
[2.74.1]: https://github.com/Slatebox/slatebox/compare/v2.74.0...v2.74.1
[2.74.0]: https://github.com/Slatebox/slatebox/compare/v2.73.2...v2.74.0
[2.73.2]: https://github.com/Slatebox/slatebox/compare/v2.73.1...v2.73.2
[2.73.1]: https://github.com/Slatebox/slatebox/compare/v2.73.0...v2.73.1
[2.73.0]: https://github.com/Slatebox/slatebox/compare/v2.72.0...v2.73.0
[2.72.0]: https://github.com/Slatebox/slatebox/compare/v2.71.1...v2.72.0
[2.71.1]: https://github.com/Slatebox/slatebox/compare/v2.71.0...v2.71.1
[2.71.0]: https://github.com/Slatebox/slatebox/compare/v2.70.20...v2.71.0
[2.70.20]: https://github.com/Slatebox/slatebox/compare/v2.70.19...v2.70.20
[2.70.19]: https://github.com/Slatebox/slatebox/compare/v2.70.18...v2.70.19
[2.70.18]: https://github.com/Slatebox/slatebox/compare/v2.70.17...v2.70.18
[2.70.17]: https://github.com/Slatebox/slatebox/compare/v2.70.16...v2.70.17
[2.70.16]: https://github.com/Slatebox/slatebox/compare/v2.70.15...v2.70.16
[2.70.15]: https://github.com/Slatebox/slatebox/compare/v2.70.14...v2.70.15
[2.70.14]: https://github.com/Slatebox/slatebox/compare/v2.70.13...v2.70.14
[2.70.13]: https://github.com/Slatebox/slatebox/compare/v2.70.12...v2.70.13
[2.70.12]: https://github.com/Slatebox/slatebox/compare/v2.70.11...v2.70.12
[2.70.11]: https://github.com/Slatebox/slatebox/compare/v2.70.10...v2.70.11
[2.70.10]: https://github.com/Slatebox/slatebox/compare/v2.70.9...v2.70.10
[2.70.9]: https://github.com/Slatebox/slatebox/compare/v2.70.8...v2.70.9
[2.70.8]: https://github.com/Slatebox/slatebox/compare/v2.70.7...v2.70.8
[2.70.7]: https://github.com/Slatebox/slatebox/compare/v2.70.6...v2.70.7
[2.70.6]: https://github.com/Slatebox/slatebox/compare/v2.70.5...v2.70.6
[2.70.5]: https://github.com/Slatebox/slatebox/compare/v2.70.4...v2.70.5
[2.70.4]: https://github.com/Slatebox/slatebox/compare/v2.70.3...v2.70.4
[2.70.3]: https://github.com/Slatebox/slatebox/compare/v2.70.2...v2.70.3
[2.70.2]: https://github.com/Slatebox/slatebox/compare/v2.70.1...v2.70.2
[2.70.1]: https://github.com/Slatebox/slatebox/compare/v2.70.0...v2.70.1
[2.70.0]: https://github.com/Slatebox/slatebox/compare/v2.69.0...v2.70.0
[2.69.0]: https://github.com/Slatebox/slatebox/compare/v2.68.1...v2.69.0
[2.68.1]: https://github.com/Slatebox/slatebox/compare/v2.68.0...v2.68.1
[2.68.0]: https://github.com/Slatebox/slatebox/compare/v2.67.2...v2.68.0
[2.67.2]: https://github.com/Slatebox/slatebox/compare/v2.67.1...v2.67.2
[2.67.1]: https://github.com/Slatebox/slatebox/compare/v2.67.0...v2.67.1
[2.67.0]: https://github.com/Slatebox/slatebox/compare/v2.66.0...v2.67.0
[2.66.0]: https://github.com/Slatebox/slatebox/compare/v2.65.0...v2.66.0
[2.65.0]: https://github.com/Slatebox/slatebox/compare/v2.64.0...v2.65.0
[2.64.0]: https://github.com/Slatebox/slatebox/compare/v2.63.1...v2.64.0
[2.63.1]: https://github.com/Slatebox/slatebox/compare/v2.63.0...v2.63.1
[2.63.0]: https://github.com/Slatebox/slatebox/compare/v2.62.0...v2.63.0
[2.62.0]: https://github.com/Slatebox/slatebox/compare/v2.61.0...v2.62.0
[2.61.0]: https://github.com/Slatebox/slatebox/compare/v2.60.0...v2.61.0
[2.60.0]: https://github.com/Slatebox/slatebox/compare/v2.59.3...v2.60.0
[2.59.3]: https://github.com/Slatebox/slatebox/compare/v2.59.2...v2.59.3
[2.59.2]: https://github.com/Slatebox/slatebox/compare/v2.59.1...v2.59.2
[2.59.1]: https://github.com/Slatebox/slatebox/compare/v2.59.0...v2.59.1
[2.59.0]: https://github.com/Slatebox/slatebox/compare/v2.58.1...v2.59.0
[2.58.1]: https://github.com/Slatebox/slatebox/compare/v2.58.0...v2.58.1
[2.58.0]: https://github.com/Slatebox/slatebox/compare/v2.57.0...v2.58.0
[2.57.0]: https://github.com/Slatebox/slatebox/compare/v2.56.0...v2.57.0
[2.56.0]: https://github.com/Slatebox/slatebox/compare/v2.55.0...v2.56.0
[2.55.0]: https://github.com/Slatebox/slatebox/compare/v2.54.0...v2.55.0
[2.54.0]: https://github.com/Slatebox/slatebox/compare/v2.53.1...v2.54.0
[2.53.1]: https://github.com/Slatebox/slatebox/compare/v2.53.0...v2.53.1
[2.53.0]: https://github.com/Slatebox/slatebox/compare/v2.52.0...v2.53.0
[2.52.0]: https://github.com/Slatebox/slatebox/compare/v2.51.1...v2.52.0
[2.51.1]: https://github.com/Slatebox/slatebox/compare/v2.51.0...v2.51.1
[2.51.0]: https://github.com/Slatebox/slatebox/compare/v2.50.0...v2.51.0
[2.50.0]: https://github.com/Slatebox/slatebox/compare/v2.49.0...v2.50.0
[2.49.0]: https://github.com/Slatebox/slatebox/compare/v2.48.0...v2.49.0
[2.48.0]: https://github.com/Slatebox/slatebox/compare/v2.47.1...v2.48.0
[2.47.1]: https://github.com/Slatebox/slatebox/compare/v2.47.0...v2.47.1
[2.47.0]: https://github.com/Slatebox/slatebox/compare/v2.46.0...v2.47.0
[2.46.0]: https://github.com/Slatebox/slatebox/compare/v2.45.0...v2.46.0
[2.45.0]: https://github.com/Slatebox/slatebox/compare/v2.44.1...v2.45.0
[2.44.1]: https://github.com/Slatebox/slatebox/compare/v2.44.0...v2.44.1
[2.44.0]: https://github.com/Slatebox/slatebox/compare/v2.43.0...v2.44.0
[2.43.0]: https://github.com/Slatebox/slatebox/compare/v2.42.0...v2.43.0
[2.42.0]: https://github.com/Slatebox/slatebox/compare/v2.41.1...v2.42.0
[2.41.1]: https://github.com/Slatebox/slatebox/compare/v2.41.0...v2.41.1
[2.41.0]: https://github.com/Slatebox/slatebox/compare/v2.40.0...v2.41.0
[2.40.0]: https://github.com/Slatebox/slatebox/compare/v2.39.0...v2.40.0
[2.39.0]: https://github.com/Slatebox/slatebox/compare/v2.38.0...v2.39.0
[2.38.0]: https://github.com/Slatebox/slatebox/compare/v2.37.0...v2.38.0
[2.37.0]: https://github.com/Slatebox/slatebox/compare/v2.36.0...v2.37.0
[2.36.0]: https://github.com/Slatebox/slatebox/compare/v2.35.0...v2.36.0
[2.35.0]: https://github.com/Slatebox/slatebox/compare/v2.34.0...v2.35.0
[2.34.0]: https://github.com/Slatebox/slatebox/compare/v2.33.0...v2.34.0
[2.33.0]: https://github.com/Slatebox/slatebox/compare/v2.32.0...v2.33.0
[2.32.0]: https://github.com/Slatebox/slatebox/compare/v2.31.0...v2.32.0
[2.31.0]: https://github.com/Slatebox/slatebox/compare/v2.30.0...v2.31.0
[2.30.0]: https://github.com/Slatebox/slatebox/compare/v2.29.0...v2.30.0
[2.29.0]: https://github.com/Slatebox/slatebox/compare/v2.28.0...v2.29.0
[2.28.0]: https://github.com/Slatebox/slatebox/compare/v2.27.0...v2.28.0
[2.27.0]: https://github.com/Slatebox/slatebox/compare/v2.26.1...v2.27.0
[2.26.1]: https://github.com/Slatebox/slatebox/compare/v2.26.0...v2.26.1
[2.26.0]: https://github.com/Slatebox/slatebox/compare/v2.25.1...v2.26.0
[2.25.1]: https://github.com/Slatebox/slatebox/compare/v2.25.0...v2.25.1
[2.25.0]: https://github.com/Slatebox/slatebox/compare/v2.24.0...v2.25.0
[2.24.0]: https://github.com/Slatebox/slatebox/compare/v2.23.0...v2.24.0
[2.23.0]: https://github.com/Slatebox/slatebox/compare/v2.22.0...v2.23.0
[2.22.0]: https://github.com/Slatebox/slatebox/compare/v2.21.0...v2.22.0
[2.21.0]: https://github.com/Slatebox/slatebox/compare/v2.20.0...v2.21.0
[2.20.0]: https://github.com/Slatebox/slatebox/compare/v2.19.0...v2.20.0
[2.19.0]: https://github.com/Slatebox/slatebox/compare/v2.18.1...v2.19.0
[2.18.1]: https://github.com/Slatebox/slatebox/compare/v2.18.0...v2.18.1
[2.18.0]: https://github.com/Slatebox/slatebox/compare/v2.17.18...v2.18.0
[2.17.18]: https://github.com/Slatebox/slatebox/compare/v2.17.17...v2.17.18
[2.17.17]: https://github.com/Slatebox/slatebox/compare/v2.17.16...v2.17.17
[2.17.16]: https://github.com/Slatebox/slatebox/compare/v2.17.15...v2.17.16
[2.17.15]: https://github.com/Slatebox/slatebox/compare/v2.17.14...v2.17.15
[2.17.14]: https://github.com/Slatebox/slatebox/compare/v2.17.13...v2.17.14
[2.17.13]: https://github.com/Slatebox/slatebox/compare/v2.17.12...v2.17.13
[2.17.12]: https://github.com/Slatebox/slatebox/compare/v2.17.11...v2.17.12
[2.17.11]: https://github.com/Slatebox/slatebox/compare/v2.17.10...v2.17.11
[2.17.10]: https://github.com/Slatebox/slatebox/compare/v2.17.9...v2.17.10
[2.17.9]: https://github.com/Slatebox/slatebox/compare/v2.17.8...v2.17.9
[2.17.8]: https://github.com/Slatebox/slatebox/compare/v2.17.7...v2.17.8
[2.17.7]: https://github.com/Slatebox/slatebox/compare/v2.17.6...v2.17.7
[2.17.6]: https://github.com/Slatebox/slatebox/compare/v2.17.5...v2.17.6
[2.17.5]: https://github.com/Slatebox/slatebox/compare/v2.17.4...v2.17.5
[2.17.4]: https://github.com/Slatebox/slatebox/compare/v2.17.3...v2.17.4
[2.17.3]: https://github.com/Slatebox/slatebox/compare/v2.17.2...v2.17.3
[2.17.2]: https://github.com/Slatebox/slatebox/compare/v2.17.1...v2.17.2
[2.17.1]: https://github.com/Slatebox/slatebox/compare/v2.17.0...v2.17.1
[2.17.0]: https://github.com/Slatebox/slatebox/compare/v2.16.0...v2.17.0
[2.16.0]: https://github.com/Slatebox/slatebox/compare/v2.15.5...v2.16.0
[2.15.5]: https://github.com/Slatebox/slatebox/compare/v2.15.4...v2.15.5
[2.15.4]: https://github.com/Slatebox/slatebox/compare/v2.15.3...v2.15.4
[2.15.3]: https://github.com/Slatebox/slatebox/compare/v2.15.2...v2.15.3
[2.15.2]: https://github.com/Slatebox/slatebox/compare/v2.15.1...v2.15.2
[2.15.1]: https://github.com/Slatebox/slatebox/compare/v2.15.0...v2.15.1
[2.15.0]: https://github.com/Slatebox/slatebox/compare/v2.14.3...v2.15.0
[2.14.3]: https://github.com/Slatebox/slatebox/compare/v2.14.2...v2.14.3
[2.14.2]: https://github.com/Slatebox/slatebox/compare/v2.14.1...v2.14.2
[2.14.1]: https://github.com/Slatebox/slatebox/compare/v2.14.0...v2.14.1
[2.14.0]: https://github.com/Slatebox/slatebox/compare/v2.13.14...v2.14.0
[2.13.14]: https://github.com/Slatebox/slatebox/compare/v2.13.13...v2.13.14
[2.13.13]: https://github.com/Slatebox/slatebox/compare/v2.13.12...v2.13.13
[2.13.12]: https://github.com/Slatebox/slatebox/compare/v2.13.11...v2.13.12
[2.13.11]: https://github.com/Slatebox/slatebox/compare/v2.13.10...v2.13.11
[2.13.10]: https://github.com/Slatebox/slatebox/compare/v2.13.9...v2.13.10
[2.13.9]: https://github.com/Slatebox/slatebox/compare/v2.13.8...v2.13.9
[2.13.8]: https://github.com/Slatebox/slatebox/compare/v2.13.7...v2.13.8
[2.13.7]: https://github.com/Slatebox/slatebox/compare/v2.13.6...v2.13.7
[2.13.6]: https://github.com/Slatebox/slatebox/compare/v2.13.5...v2.13.6
[2.13.5]: https://github.com/Slatebox/slatebox/compare/v2.13.4...v2.13.5
[2.13.4]: https://github.com/Slatebox/slatebox/compare/v2.13.3...v2.13.4
[2.13.3]: https://github.com/Slatebox/slatebox/compare/v2.13.2...v2.13.3
[2.13.2]: https://github.com/Slatebox/slatebox/compare/v2.13.1...v2.13.2
[2.13.1]: https://github.com/Slatebox/slatebox/compare/v2.13.0...v2.13.1
[2.13.0]: https://github.com/Slatebox/slatebox/compare/v2.12.3...v2.13.0
[2.12.3]: https://github.com/Slatebox/slatebox/compare/v2.12.2...v2.12.3
[2.12.2]: https://github.com/Slatebox/slatebox/compare/v2.12.1...v2.12.2
[2.12.1]: https://github.com/Slatebox/slatebox/compare/v2.12.0...v2.12.1
[2.12.0]: https://github.com/Slatebox/slatebox/compare/v2.11.0...v2.12.0
[2.11.0]: https://github.com/Slatebox/slatebox/compare/v2.10.12...v2.11.0
[2.10.12]: https://github.com/Slatebox/slatebox/compare/v2.10.11...v2.10.12
[2.10.11]: https://github.com/Slatebox/slatebox/compare/v2.10.10...v2.10.11
[2.10.10]: https://github.com/Slatebox/slatebox/compare/v2.10.9...v2.10.10
[2.10.9]: https://github.com/Slatebox/slatebox/compare/v2.10.8...v2.10.9
[2.10.8]: https://github.com/Slatebox/slatebox/compare/v2.10.7...v2.10.8
[2.10.7]: https://github.com/Slatebox/slatebox/compare/v2.10.6...v2.10.7
[2.10.6]: https://github.com/Slatebox/slatebox/compare/v2.10.5...v2.10.6
[2.10.5]: https://github.com/Slatebox/slatebox/compare/v2.10.4...v2.10.5
[2.10.4]: https://github.com/Slatebox/slatebox/compare/v2.10.3...v2.10.4
[2.10.3]: https://github.com/Slatebox/slatebox/compare/v2.10.2...v2.10.3
[2.10.2]: https://github.com/Slatebox/slatebox/compare/v2.10.1...v2.10.2
[2.10.1]: https://github.com/Slatebox/slatebox/compare/v2.10.0...v2.10.1
[2.10.0]: https://github.com/Slatebox/slatebox/compare/v2.9.1...v2.10.0
[2.9.1]: https://github.com/Slatebox/slatebox/compare/v2.9.0...v2.9.1
[2.9.0]: https://github.com/Slatebox/slatebox/compare/v2.8.0...v2.9.0
[2.8.0]: https://github.com/Slatebox/slatebox/compare/v2.7.0...v2.8.0
[2.7.0]: https://github.com/Slatebox/slatebox/compare/v2.6.0...v2.7.0
[2.6.0]: https://github.com/Slatebox/slatebox/compare/v2.5.0...v2.6.0
[2.5.0]: https://github.com/Slatebox/slatebox/compare/v2.4.0...v2.5.0
[2.4.0]: https://github.com/Slatebox/slatebox/compare/v2.3.0...v2.4.0
[2.3.0]: https://github.com/Slatebox/slatebox/compare/v2.2.1...v2.3.0
[2.2.1]: https://github.com/Slatebox/slatebox/compare/v2.2.0...v2.2.1
[2.2.0]: https://github.com/Slatebox/slatebox/compare/v2.1.4...v2.2.0
[2.1.4]: https://github.com/Slatebox/slatebox/compare/v2.1.3...v2.1.4
[2.1.3]: https://github.com/Slatebox/slatebox/compare/v2.1.2...v2.1.3
[2.1.2]: https://github.com/Slatebox/slatebox/compare/v2.1.1...v2.1.2
[2.1.1]: https://github.com/Slatebox/slatebox/compare/v2.1.0...v2.1.1
[2.1.0]: https://github.com/Slatebox/slatebox/compare/v2.0.0...v2.1.0
[2.0.0]: https://github.com/Slatebox/slatebox/compare/v0.2.2...v2.0.0
[0.2.2]: https://github.com/Slatebox/slatebox/compare/v0.2.1...v0.2.2
[0.2.1]: https://github.com/Slatebox/slatebox/compare/v0.2.0...v0.2.1
[0.2.0]: https://github.com/Slatebox/slatebox/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/Slatebox/slatebox/releases/tag/v0.1.0
