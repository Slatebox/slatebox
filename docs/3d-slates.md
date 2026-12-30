# A slate in 3D

[< Back to Documentation Home](./README.md) · [Presenting in 3D](3d.md)

Every slate has two views, 2D and 3D. They are the same notes, so a change in one view is there in the other, for everyone on the slate. 3D is on. To turn it off on your own server, start Slatebox with `SLATEBOX_SETTINGS='{"solids":{"on":false}}'` (an app started from source also takes `SLATEBOX_3D=0`: `web/app/imports/api/common/solids/flag.mjs`).

## For people

- **Go 3D:** press **3D** beside the zoom control, or Shift+3. **2D**, or Shift+2, goes back. `?view=3d` on a slate's address opens it in 3D.
- **Turn it:** drag the background. Scroll or pinch to come closer. **Look from** has **Corner**, **Top**, **Front** and **Side**, and **Grid**: lines on the floor and on the two walls behind, with heights in the slate's own unit. From **Front** and **Side** the heights are those of the note you choose or hold; with none chosen there are lines only. It is on until you turn it off, in your browser only. **Layers apart** is there when the drawing has more than one layer. Turning and taking the layers apart change nothing on the slate.
- **Move it:** drag a note over the floor; its height stays. From **Front** or **Side**, where the floor is a line, dragging up or down raises or lowers it. The other notes keep their height and thickness, except that a larger note pushed under small ones carries them.
- **Thickness and holes:** choose a note. **In 3D it is** a **Solid**, a **Hole** or **Flat**; a solid has a **Thickness** and may be **Raised by**; a hole goes **All the way through** or has a **Depth**. **Make one part** joins notes that touch at one height. In 2D the same card is under **More**, **Thickness and holes**.
- **Real size:** the chip above the slate asks "How wide is this in real life?". Every other size follows from that one answer.
- **Ready to make?** looks the slate over and says what would stop or spoil a file, with **Show me** and often the change that puts it right.
- **Download files** (also **Export**, **3D and fabrication**): the table below.

Anyone who can open the slate can turn it, a signed-out reader too. People who can edit it change it. The files are for people who can edit the slate; someone who can only look makes a copy first, where the owner allows copies.

## What a note is in 3D

A note with a fill color stands up as a flat part with a thickness: its outline, straight up. Pictures, comments, ink and notes with no fill lie flat, and so does a smart component's board, under its name; what is on the board is there in 2D. A note stands on the smallest larger solid that goes all the way round it, and frames that hold a drawing's parts are its layers. What lies wholly in a hole that has a depth stands on the hole's floor. `solidKind`, `solidThickness`, `solidDepth` and `solidBase` on the note say otherwise; `space3d` on the slate holds the real size (`{ v, mmPerUnit, unit, thickness }`). The rules are at the top of the engine's `src/solid/resolve.ts`.

A note that is drawn as a cylinder (Database, Search index, Cache, Persistent volume, Data store) or as a box (Deployment node) stands as one, in the view and in every file: a cylinder is as wide as the short side of its drawing, and as high as the drawing shows it. Its diameter and its height are in the 3D card. A note you let go on it lies on its lid, and its name takes the room that is left there; with no room to read it, the name stands over it. On a slate that already has a real size it keeps its flat outline, and so does one with a hole or notes that go past its round foot, or one that lies as an icon on its own group. **Shape: Cylinder** or **Box** in the 3D card stands it up, and any other note can have them too. **Flat outline** lays it flat again. What stands when a slate gets its real size goes on standing: it is written down as chosen.

An SVG drawing is flat art with a thickness, from every side: it does not become a round model. In a file, a circle is a disc. The other choices under **Shape** (a ball, a gem, rounded, pillow) are a look for [presenting](3d.md#bodies): the list keeps them apart, and in 3D and in files the note stays flat. A **Surface** (glossy, glass, metal, glowing) is seen in 3D as soon as it is chosen. It changes no shape: GLB and USDZ files carry it as how metallic, how rough, how clear and how bright the part is, and every other file is byte for byte the same without it.

## Files

| Row | Format | Needs the real size | Checked with |
| --- | --- | --- | --- |
| CAD solid | STEP | Yes | Read back by OpenCascade as valid solids with the right volume |
| Cut a flat part | DXF, one layer | Yes | Read back entity by entity; by ezdxf where the test machine has it (`SLATEBOX_EZDXF`) |
| Flat part with pockets | DXF, a layer for each depth | Yes | The same |
| True-size drawing | SVG in millimeters | Yes | Its size and outlines read back |
| Color 3D print | 3MF | Yes | Read back by three's 3MF reader |
| 3D print, one color | STL | Yes | Read back, closed and with the right volume |
| Web or game | GLB, keeps the surface | No | Khronos glTF validator |
| iPhone and Mac | USDZ, keeps the surface | No | Apple's usdchecker, with its AR rules |
| Older 3D tools | OBJ, a zip | No | Read back with its colors |

Only what is in the last column has been done. When a file has been opened by hand in a named program, add the program, its version and the date to this table; until then no page names a program that opens it.

Not in any file: words, and the lines between notes (GLB has the lines, as thin strokes). Nothing bends, and there are no toolpaths. A file that would come out wrong is refused, and the refusal names the note.

## For agents

`solids.check`, `solids.picture` and `solids.export` (exec, `GET /api/v1/slates/{shareId}/solids`, `/solids/picture`, `/solids/export`), and `solid` and `space3d` in `slates.applyOperations`. They are not in the served tool lists: `describe` finds them. They need `slates:read`, or `slates:write` for a change.

- 240 checks an hour for each person. Files and pictures share the 60 exports an hour.
- A question may take 20 seconds of the server's 3D worker. A file may be 12 MB. Its address works for 15 minutes.
- An agent's own waiting suggestions count (`includesWaiting`), and such a file's name ends in `-draft`. `saved: true` leaves them out.
- `solids.check` says of each part what it is (`shape`: `outline`, `cylinder` or `box`), and of a drawn cylinder that is flat why, with the operations that stand it up (`stands`). `solid: { form: 'cylinder' }`, `'box'` and `'slab'` choose, and an issue `shape_chosen` says first what a file holds in place of a note's flat outline. `'drum'`, the older word, is a look for presenting: files keep the outline under it.
- Words are not in the picture an agent gets.
- The server does this work, and needs about 700 MB of memory free for it: give a server of your own 2 GB. One too small for it answers an agent with 501 `solids_off` and its size, and trying again changes nothing; one that is only full for now answers 503 `busy` and when to try again. People need none of that: what they check and download is made in their browser.

## Limits of the view

Without WebGL2 the slate is shown as a picture from four sides, without its words, with the same cards and files. Thumbnails, share pictures and the slate shown inside a chat stay flat.
