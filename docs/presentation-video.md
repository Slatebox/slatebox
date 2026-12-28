# A presentation as a video

**Export > Video** (or "make a TikTok of this" in Ask Slatebox) makes an MP4 of a slate's presentation: wide (16:9), tall (9:16) or
square, 1080 lines, 30 pictures a second, H.264 and AAC. It is made in the person's own browser. Nothing is uploaded, no server
works for it, and it costs nothing.

## How it is made

`web/app/imports/ui/components/presentations/video/`, fetched when somebody asks for a video and never before.

| File | What it does |
| --- | --- |
| `source.mjs` | Finds the presentation Present would play, its words, and the music it may take along. |
| `compose.mjs` | Tall and square: a step too wide to be read there becomes up to four stops, each with whole notes. The slate is not changed. |
| `plan.mjs` | When each step moves. Every landing is on a stroke of the music, and nothing is on for less time than it takes to read. Out comes a timetable (`presentation-timetable.md`). |
| `make.mjs` | Mounts the presenter out of sight at the film's shape, puts it at each picture's second, paints it, and gives it to the browser's encoder. |
| `paint.mjs`, `ground.mjs`, `closing.mjs` | The picture: the slate's own drawing, the 3D, the words over it, photo credits, the closing picture. |
| `sound.mjs` | Works out the music and the transition sounds, and measures how early the browser's AAC encoder begins, so sound and picture are in step. |
| `mp4.mjs` | Writes the file. |
| `job.mjs`, `VideoChip.jsx` | The video being made: it goes on when the dialog is closed or the tab is in the background, and it can be stopped. |

It goes as fast as the computer can. A slow one takes longer and leaves nothing out, because no picture is filmed off the screen.

## The dialog

The shape is chosen first, and everything below it is shown in that shape: the preview (the film itself, on the canvas the file is
made from), and a small picture of each step to go to. The whole length, the file's name and the most it can weigh are said before
anything is made. **What apps cover**, in a tall one, shades what TikTok and YouTube Shorts lay their own buttons and words over, by
what each of them publishes for 1080 x 1920 (the larger of the two at each edge: 288 at the top, 672 at the foot, 192 at the right
in the middle). `SHAPES.tall.clear` in `plan.mjs` keeps words out of the top and the foot of it: a step in 3D and a step the video
lays out itself end above it. A flat step with a tall layout of its own (`phone.place`) keeps that, without the air at its sides.

## Steps in 3D, in each shape

`sceneFrame.mjs` (beside `liftStage.mjs`) frames every step in 3D, for the video and for the scene editor's own preview of a shape.
Nobody else does it, so the two show the same.

- **A scene somebody set** is one place to stand. The eye stays there and looks at the same middle in every shape. A tall or a square
  picture is the wide one with more above it and below it, drawn in from the sides only until it is full. The lens is that much
  higher (up to 4 in the engine, where 1 is the strongest in the editor), so the drawing keeps its look.
- **A camera of Slatebox's own** fits what the step is about into the shape. While more than a third of the picture is bare ground it
  comes closer, up to 2.2 times. The drawing then grows downward, never up under the words over it, and no label of the step is cut.

## Music

Only sound that Slatebox's own code computes goes into a file (the four pieces marked `ours` in `api/common/bank-pieces.mjs`, and
the transition sounds). Pieces made with a model are heard in Slatebox and never put into a file: the piece of ours that stands in
for one goes along. The dialog says so before anything is made, plays it in the preview, and lets the person choose another of ours.

## Where it works

The dialog asks the browser itself. A browser that can't write H.264 is told so. One that writes no AAC (Firefox, and browsers on
Linux) makes the picture without sound, and says so. Steps in 3D need a graphics card, as in Present; without one they are flat,
and the dialog says so. A presentation that goes through more than one slate can't be a video yet. Five minutes is the most.
