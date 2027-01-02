# A presentation as a video

**Save as video (MP4)** is in the menu beside **Present**, in **Export**, in the presenter behind **More presenter options**, and in
the presentation's settings where you publish it. "Make a TikTok of this" in Ask Slatebox opens it too.

It makes an MP4 of a slate's presentation: wide (16:9), tall (9:16) or square, 1080 lines, 30 pictures a second, H.264 and AAC. It is
made in the person's own browser. Nothing is uploaded, no server works for it, and it costs nothing.

## How it is made

`web/app/imports/ui/components/presentations/video/`, fetched when somebody asks for a video and never before.

| File | What it does |
| --- | --- |
| `source.mjs` | Finds the presentation Present would play, its words, and the music it may take along. |
| `compose.mjs` | Tall and square: a step too wide to be read there becomes up to four stops, each with whole notes. What is lit and in full view on a wide screen is lit there too, a card is lit whole, and a source stays with its words. Where the first step is a map nobody could read, the film begins with the slate's title. The slate is not changed. |
| `plan.mjs` | When each step moves. Every landing is on a stroke of the music, and nothing is on for less time than it takes to read. Out comes a timetable (`presentation-timetable.md`). |
| `room.mjs` | How the presentation is laid out for a shape: its steps, and what of the page is kept clear. The scene editor asks here too. |
| `make.mjs` | Mounts the presenter out of sight at the film's shape, puts it at each picture's second, paints it, and gives it to the browser's encoder. |
| `paint.mjs`, `ground.mjs`, `closing.mjs` | The picture: the slate's own drawing, the 3D, the words over it, the closing picture. |
| `credit.mjs` | Whose pictures a step shows, and all of it to put under the post. |
| `sound.mjs` | Works out the music and the transition sounds, and measures how early the browser's AAC encoder begins, so sound and picture are in step. |
| `mp4.mjs` | Writes the file. |
| `job.mjs`, `VideoChip.jsx` | The video being made: it goes on when the dialog is closed or the tab is in the background, and it can be stopped. |

It goes as fast as the computer can. A slow one takes longer and leaves nothing out, because no picture is filmed off the screen.

## The dialog

The shape is chosen first, and everything below it is shown in that shape: the preview (the film itself, on the canvas the file is
made from), and a small picture of each step to go to. The whole length, the file's name and about how large it gets are said before
anything is made.

A tall video is **made for** one of two things. **TikTok, Reels, Shorts** keeps words clear of the buttons those apps lay over it. **A
phone, full screen** is for a video sent to somebody: nothing is kept clear, and it is framed as Present frames a phone, so everything
is larger (`PHONE` in `plan.mjs`, `framed` in `room.mjs`). Both take what a presentation's own timetable says of an upright screen
(`tall` in `presentation-timetable.md`): its words, its things and its camera.

**What apps cover**, in the first of them, shades what TikTok and YouTube Shorts lay their own buttons and words over, by
what each of them publishes for 1080 x 1920 (the larger of the two at each edge: 288 at the top, 672 at the foot, 192 at the right
in the middle). `SHAPES.tall.clear` in `plan.mjs` keeps words out of the top and the foot of it: a step in 3D and a step the video
lays out itself end above it. A flat step with a tall layout of its own (`phone.place`) keeps that, without the air at its sides.

- **Words.** What is said of a step has one place through the whole film: at the top in a tall one, right under what the apps cover, and
  at the foot in a wide or a square one. The person can choose the other place, and large words without a panel. With its words at
  the top, an upright flat step fills 90 % of the width of a phone and goes on down behind the apps' own words. They fade in and out
  as a whole, so that a still of any second shows a whole sentence or none.
- **Length.** Nothing is on for less time than it takes to read, so a film can be longer than its steps ask for. The dialog says so, and
  offers **Shorter**: read more quickly, with quicker moves. Where a presentation is too long for a video, both stay there to choose.
  Words that are too small to read in the shape chosen take no time (`reads` in `room.mjs`). In a tall or a square video such a step, most
  often a whole board, is on for 2.5 seconds at most and for 2 at the end (`GLANCE` in `plan.mjs`), and the camera still lands on a beat.
  The same board twice in a row is shown once. Where a step lights a few notes on a board, the film goes to those at once, as large as they
  can be read (`litStops` in `compose.mjs`). A heading or a line it leaves out there has a look of its own, unless another step of the film shows it. In a wide video such a step is looked at for 3 to 6 seconds (`LOOK`).
  A time a person chose is for the whole step, however many looks it has here. It is on for longer only where its words can't be read in that time.
  If laying the steps out together ever fails, each is laid out by itself (`plain`), and the browser's console says why.
- **Ends.** On the last step, with the closing picture (2 seconds) or without it. Or **where it begins**: the first step comes once
  more, and the film ends as the camera gets there, so that it can play round and round. The mark is then small, in a corner.
- In a tall or a square video the dialog says how many steps have words too small to read on a phone. It names the steps in 3D where
  something is cut, and every such thing by its words (`missing` of a film, `calledBy` in `plan.mjs`): words of a note outside the
  picture (`missedAt` in `sceneFrame.mjs`: gone, or more than a quarter of them), and things the step is about that are not whole. Words beside what the step names are named as
  well when an edge takes them: those written on what it is about, and those it lights that are in its wide picture.

## How large a file is

Where the browser lets a page say how good each picture is, every picture is as good as the next (`QUALITY` in `support.mjs`, H.264's
quantizer 26). A picture that stands still takes next to nothing, and a flight takes what it needs. 77 seconds are about 23 MB. At the
steady 10 million bits a second used before, they were 85 MB. Where a browser does not, it is 4 million bits a second.

A picture that stands by itself comes every two seconds and as the camera lands. It is made better than the rest (quantizer 16), for
what stands still after it is taken from it: with 26 a light ground had patches of green and pink that no average shows. Look at a
light ground with its contrast raised before you change these numbers.

Measured in Chrome on a Mac (VMAF against the same film at 60 million bits a second, 100 is the same):

| First light, 77 s, wide | Size | On average | The worst 1 % |
| --- | --- | --- | --- |
| 10 million bits a second | 83 MB | 98.3 | 95.7 |
| Quantizer 26, and 16 for what stands by itself | 23 MB | 97.4 | 94.4 |
| 4 million bits a second | 36 MB | 97.3 | 89.8 |
| 2 million bits a second | 19 MB | 95.3 | 79.6 |

To say the size before, the dialog gives the encoder three pictures of a move and three of the step after it, for seven steps at the
most (`weighed` in `make.mjs`): under a second on a quick computer. The file came within a third of what was said. An encoder that
fails there is used at the steady rate instead, and then the dialog says the most the file can be. Music and sounds are as before.

## Steps in 3D, in each shape

`sceneFrame.mjs` (beside `liftStage.mjs`) frames every step in 3D, for the video and for the scene editor's own preview of a shape.
Nobody else does it, so the two show the same.

- **A scene somebody set** is one place to stand. The eye stays there and looks at the same middle in every shape. A tall or a square
  picture is the wide one with more above it and below it, drawn in from the sides only until about a third of it is bare ground, and
  so that no words are lost which are whole in the wide one. What is bare is worked out from the true heights of what stands there. The lens is that much
  higher (up to 4 in the engine, where 1 is the strongest in the editor), so the drawing keeps its look.
- **A camera of Slatebox's own** fits what the step is about into the shape. While more than a third of the picture is bare ground it
  comes closer, up to 2.2 times. The drawing then grows downward, never up under the words over it, and no label of the step is cut.
- **What a step names stays whole**, from the moment the camera lands until it leaves, in both kinds: that comes before a full
  picture. Where the camera, going round a step, would lose something at an edge, it goes round the other way, less far, or only back
  (`steadied` in `plan.mjs`). A card with its words, or a board with what is on it, is such a thing in a scene somebody set with all of
  it in view, and so is a floor in a scene of Slatebox's own when it is all the step names.
  A room somebody set is not (`isPlace`: a high wall stands along a side of its floor): a tall picture ends
  inside it and is fuller for it, and the dialog names it. Any other floor or plate under what the step names is
  whole only where what stands on it keeps 85 % of its size for it (`FLOOR_BACK` in `liftStage.mjs`), and else it runs off the picture (`thingsOf`). `scripts/film-whole.test.mjs`
  goes through every presentation Slatebox has, in all three shapes, a quarter of a second at a time: what is whole in the wide one as
  it lands is whole all the while in every shape.
- **Words the step shows beside what it names.** Half a word is worse than none, so a word the edge would cut is taken out of the
  picture, by where the word itself stands and not the box round it. Before that the camera tries to keep it: a floor with words on it
  is whole from as far back as half the size (`WORDS_BACK` in `liftStage.mjs`), and for a word at the edge the camera goes back by 15 %
  at most, each only while every word that could be read on a phone still can (`READS`), and where no other word is lost for it.
  A neighbor's word in the dark is no reason for such a step back. In a scene set by hand nothing of this moves the camera.
- **On a phone, full screen**, a video is framed as Present frames it on a phone, and not by this: there more may run off the sides.
- Words at the foot of a square picture that would stand on something move the picture up, where there is room over it.

**In the scene editor**, Wide, Tall and Square stand over the stage. Wide is the presentation as it is shown. Tall and Square are the
video's own picture: laid out by `room.mjs`, framed by `sceneFrame.mjs`, with the words and, in Tall, what the apps cover
(`ShapedStage.jsx`, fetched when one is pressed). A scene has one set of numbers for every shape. A hand on a tall picture changes
those, and each of its moves is framed as the video will be, so nothing jumps when it lets go. `scripts/scene-film.test.mjs` lays the
editor's picture over the film's, step by step, and fails when their middles are more than 3 % of the frame apart.

## Music

Only sound that Slatebox's own code computes goes into a file (the fourteen pieces marked `ours` in `api/common/bank-pieces.mjs`, and
the transition sounds). Pieces made with a model are heard in Slatebox and never put into a file: the piece of ours that stands in
for one goes along. The dialog says so before anything is made, plays it in the preview, and lets the person choose another of ours.

## Where it works

The dialog asks the browser itself. A browser that can't write H.264 is told so. A browser lets a page do it at an `https://` address or on
`http://localhost` only, so a server of your own at a plain `http://` address says that instead (`whyNoVideo` in `support.mjs`). One that writes no AAC (Firefox, and browsers on
Linux) makes the picture without sound, and says so. Steps in 3D need a graphics card, as in Present; without one they are flat,
and the dialog says so. A browser draws no 3D in a tab nobody sees: the dialog waits until it is seen again. A presentation that goes through more than one slate can't be a video yet. Five minutes is the most.

## Words on what the step shows

In a tall or a square picture a step's words often stand on its things. Where a side of one runs through them (`busyBehind` in
`sceneFrame.mjs`), they get a soft ground of the slate's own color under the letters, in the editor's shapes and in the video alike.
Words too small for a phone are named in the dialog, each step to press, and in the scene editor on the step itself.

## Whose pictures

A step with found pictures says whose they are: title, maker, collection and license, over everything in a tall or square picture, in at most
three lines at the foot of a wide one. A long title is made shorter; the maker and the license never are. Addresses can't be pressed
in a video, so they are not in it: the dialog has the full credits to copy, for the text of the post.
