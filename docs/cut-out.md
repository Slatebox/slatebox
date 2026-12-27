# Cut out a photo

**Cut out** takes a photo's background away and leaves the subject on a transparent picture, on the same note. It is in the
bar above a photo on a page of a design, and in **More > Cut out** of any other photo. It runs in the person's own browser.
The photo is sent nowhere to be cut out, there is no charge, and no agent request is used.

It is part of the design studio. It needs files that are too large for the app's image, so it shows only where the server
has them. Without them nothing of it shows, and in the chat Ask Slatebox says it is not on this Slatebox yet.

## Turn it on

1. Get the files the browser needs once (about 160 MB on the server, 2026-12-27, checked against the checksums in
   `web/app/imports/api/common/design/cutout-files.mjs`), on any computer with the Slatebox source:

   ```
   node scripts/cutout-files.mjs /srv/slatebox/cutout --models <folder or https address holding gpu-1024.bin and cpu-512.bin>
   ```

2. Turn the design studio on and name the folder. Every copy of the app needs the folder, read only.
   - In the container: mount the folder read only and set `SLATEBOX_CUTOUT_DIR` to where it is inside, with
     `SLATEBOX_SETTINGS='{"design":{"on":true}}'`. The self-host guide's
     [Cutting out photos](../self-host/README.md#cutting-out-photos) shows the whole command.
   - For an app started from source: `SLATEBOX_DESIGN=1` (or `design.on` in the settings) and
     `SLATEBOX_CUTOUT_DIR=/srv/slatebox/cutout` (or `design.cutout.dir`).

Without the folder, nothing of cut out is offered, and nothing is downloaded for it by itself.

`design.cutout.on: false` leaves it out of a studio that is on.

The server hands the files to browsers itself, at `/cutout/files/`. A browser never asks another site for anything, so it
works on a server with no way out. When a file is missing or not whole, the card says so before anything is downloaded.
`--check` says whether a folder is whole.

The two model files are not on npm and not in git. `scripts/cutout-model/export.py` makes them from the published
weights. Keep them where the computer that fetches the files can reach them, and name that place with `--models` or
`SLATEBOX_CUTOUT_MODELS` there. The container does not read that name.

## What a person gets

- The size of the download, before it starts. It happens once: the browser keeps the files until the person clears
  this site's data, and drops an earlier version's when a new one comes. A graphics card that gave out is tried again
  after two weeks.
- **Original** and **Cut-out**, to compare.
- A brush that removes or keeps an area, with undo, redo and start over. Arrow keys move it; Space presses it.
- One button for each separate thing in the photo, when there are several.
- **Use the cut-out** changes the picture on the note: one undo step. The photo's crop, its words for a screen reader and
  its credit stay. **Put the original back**, in the same card, puts the photo back at any time.

In Ask Slatebox: "cut out the dog", "remove the background from this photo". The card opens on the photo that is meant.
When more than one could be, the chat shows them to choose from. It cuts out what stands out in the photo. It cannot find a
thing by name, and says so.

## For agents

`pictures.cutOut` is on exec, `/api/v1` and the clients, and answers by its name, `cut_out_picture`. An agent has no page to
make the cut-out in, so it gets `done: false`, the reason, and a link for each photo that opens the slate with that photo's
card. The person looks at the edge and keeps it.

## Where things are kept

The cut-out is stored like any picture put on a slate, as a PNG of up to 2560 pixels and 8 MB (an export leaves larger
pictures out, so a larger one is made smaller). A picture written into the note itself, with no address to go back to,
is not offered. The original stays stored too, and
its address is kept in the cut-out's own, after `#cut-from=`. **Anyone who can open the slate can therefore still find
the original photo.** The card says so. An SVG file, **Copy as SVG** and a published presentation do not name it. To share a
cut-out without its original, choose **Copy as picture** on the note and paste that where others will see it.

## What it is good and bad at

Twenty freely licensed photos, chosen to be hard, judged by eye (2026-12-22): 13 good, 5 fair, 2 poor.

- **Good:** hair and long fur, pale fur on dark, dark fur on dark, whiskers, two subjects together, a group of dancers,
  shoes and toys, a plant's thin leaves, a chair's slats.
- **Fair, a minute with the brush:** things close to the subject come along (twigs by a boot, a piece of fence under a
  horse, the second bicycle), many wheel spokes break or go, a dark sliver stays under a rim on black.
- **Poor:** clear glass. Its outline is right, but glass stays solid and keeps the old background's gray. And a crowd with
  no one subject: some people are kept, some are dropped, and what they sit at is gone.

| How it runs | Downloads once | A photo of 1920 pixels |
| --- | --- | --- |
| On a graphics card, in a browser with WebGPU | 61 MB | about 0.5 s; the first 1.7 s |
| Without one | 54 MB | about 4.3 s |
| Without one, held to slow cores to stand in for a phone | 54 MB | 18 to 99 s, most near 27 s |

The downloads are what travels, with the runtime packed as the fetch script leaves it (2026-12-27). Where Slatebox is on a
plain http address a browser takes the files unpacked, and without WebGPU (browsers offer it only on https or localhost): 66 MB. Measured in Chromium on an M3 Ultra that was busy with other work, so the last row is a range and no real phone was
timed. Without a graphics card the photo is looked at in less detail (512 instead of 1024 pixels a side): edges are softer,
fewer spokes and hairs stay, and the crowd is much worse. A phone's photo is cut out at up to 2560 pixels.

## The model

[BiRefNet lite](https://huggingface.co/ZhengPeng7/BiRefNet_lite) by Peng Zheng and others, MIT. It runs with
[ONNX Runtime Web](https://github.com/microsoft/onnxruntime), MIT. Both licenses are beside the files. Sources and
checksums are in `THIRD_PARTY.md`.
