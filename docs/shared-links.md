# Links anyone can open

One slate can have one lasting link that opens without an account: a page with the drawing, picture files (PNG, SVG,
PDF) and, where the slate has a presentation, the presentation and its PowerPoint file. Nobody has one until the slate's
owner, or an owner or manager of its project, says yes: a click in Slatebox, or the confirmation an agent has to pass on.

- **It shows the slate as it was shared.** Later changes stay private until the link is brought up to date, which is
  another yes. The presenter's own notes are never in it, and neither are the narratives of a presentation that has **Show
  narratives in scenes** off. What the server draws leaves out photos somebody added and effects such as shadows and glows,
  and the answer says so.
- **What somebody changes while the link is made is not in it.** The link keeps what was agreed to, and the window asks whether
  to publish the slate as it is now.
- **Notes that a board shows only once it is answered stay out**, with their lines, in every form. If a board starts to hide a
  note that a link already shows, the whole link stops opening until somebody answers the board or the owner updates the link.
- **A quiz is shown unanswered**, in every form and in a copy: its answer chips lie where somebody who starts it finds them,
  wherever its author left them, and the question an agent has to pass on says so. A slate with a quiz keeps the server's own
  pictures, without photos. A board without a right answer (a ranking of the team's, a poll) is shown as it is, unless it
  keeps notes back until it is answered: then it counts as a quiz too.
- **What was made around a quiz gives no answer away either.** In the presentation, steps over a part of the quiz become one step
  over all of it, with the quiz's own words. A line elsewhere that names an answer is left out, and so are the titles, captions
  and decoration a style put on the slate. The question an agent has to pass on says so, and nothing changes on the slate itself.
- **Turning it off ends every form at once.** The page, its files and the presentation answer "This link was turned off"
  at the next request. Sharing again makes a new address.
- **A link holds up to 2,000 notes.** A larger slate, or one with more than 200 lines on a single note, is refused in words
  that say what to do. The presentation and a copy have every note. What the server draws shows up to 1,500 notes and 3,000
  lines: past that, the question an agent has to pass on and the Share window say what is not drawn. The PDF, the PowerPoint
  file and a large slate's SVG are made the first time somebody asks for them, which takes a few seconds.
  One that turns out too large is no longer offered.
- **Copies are the owner's choice**, on Slatebox Cloud. A self-hosted server's links offer none. A visitor's copy is what the link shows, never the slate as it is now.
- **Classes and schools come first.** Whatever stops a slate from being public today stops a shared link too, also one
  that was made before. When a teacher leaves the school's roster, the links to their class slates end with the
  invitations; whoever has the class can share again.

## In Slatebox

- **Share > Link for anyone** makes the link, says what it opens, brings it up to date, copies it or one part of it, and
  turns it off. **Make private**, here and in a slate's menu, offers to turn it off too, and says when it stays on.
- **Export > More > Copy link** opens the same for a PNG or an SVG.
- **Shared links**, in the account menu (`/shared-links`), lists every link and published presentation of yours, each with
  **Turn off**.
- **Ask Slatebox**: "give me a picture link", "give me a presentation link", "turn that link off", "what have I shared".
- **What is on this account**, shown after an address is confirmed, lists them as well: each is kept or removed.
- `/canvas/<slate>?download=png` (or `svg`, `pdf`, `pptx`) opens Export with that file chosen, for people who can open the
  slate.

When the person who makes the link has the slate open and the server's drawing would leave something out, their browser sends its
own PNG and SVG of it, photos and effects with them. A PDF and a PowerPoint file are always drawn on the server; the window says
what they leave out.

| Address | What it is |
|---|---|
| `/s/<id>` | The page |
| `/s/<id>/present` | The presentation, in the player |
| `/s/<id>/copy` | A visitor's own copy, where the link offers one. Someone without an account gets it as a guest and can save it to an account later |
| `/s/<id>/diagram.png`, `.svg`, `.pdf` | The files, shown; add `?dl=1` to save them |
| `/s/<id>/slides.pptx` | The PowerPoint file |
| `/s/<id>/card.png` | The small picture shown where the link is pasted |

## For agents and scripts

| Method | What it does |
|---|---|
| `links.get` | Every link to a slate that still works, who can open each one, and one ready sentence (`say`) |
| `links.share` | Makes the link, or brings it up to date. Always held for the person to agree |
| `links.turnOff` | Ends it in every form. Held when an agent asks: the question names the slate and says what stops |
| `links.list` | All of a person's links, their published presentations with them |
| `places.result` | What became of a save into Canva, Google or Gamma that waited for the person, with its address |

Each answer carries that sentence, and it is the one line for the person at the top of what an agent reads.

They are in exec, describe, the REST API and the CLI, and answer by tool name on `/mcp`. On `/mcp/apps` no tool makes or ends a
link. Once a slate's link is on, the tools that are listed (`create_slate`, `get_slate`, `edit_slate` and the others that answer
with a slate) carry it in their answers, on `/mcp` and `/mcp/apps` alike.

## Settings

| Setting | Default | What it does |
|---|---|---|
| `settings.sharedLinks.enabled: false` | on | No link can be made and none opens. One can still be turned off for good |
| `settings.mcp.linkTools: true`, or `SLATEBOX_LINK_TOOLS=1` | off | Lists the link tools and the exports for connected agents, and puts every link of a slate in what the listed tools answer, one that is not made yet too |
| `settings.sharedLinks.reportUrl` | Slatebox's contact page on Cloud, none elsewhere | Where **Report** on a shared page goes: an `https:` or `mailto:` address |

A self-hosted server keeps the files in its own database, or in the bucket it is set up with, and calls nobody for them.

## What is counted

On Slatebox Cloud only, totals by day: files made, links made and turned off, pages opened, files saved, pictures shown
somewhere else (a chat, somebody's own page) and copies made, apart for what an agent made. No slate, link, name or address is kept, and nobody who asked not to be counted (Do
Not Track, Global Privacy Control) is. A link's owner sees how many times it was opened, never by whom.
