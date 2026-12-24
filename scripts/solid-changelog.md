<!-- What CHANGELOG.md says on the day 3D is switched on, and not before: move these lines under [Unreleased], "Added", and
     scripts/solid-words.test.mjs with them (it holds these words to the code, and the changelog to silence while they wait). -->

### Added

- **A 3D view of every slate.** Press **3D** beside the zoom control and the same notes stand up, with light and shadow. Turn it, take
  the layers apart, and press **2D** to go back. Everyone on the slate sees each change in either view, and a link with `?view=3d` opens
  it in 3D, no account needed where the slate is shared.
- **Make the part you drew.** Give notes a thickness, holes and one real width, ask **Ready to make?**, and download the slate as STEP,
  DXF, SVG, 3MF, STL, GLB, USDZ or OBJ. Parts are flat, with straight sides, and words are not in the files yet.
- **Present in 3D.** Press **3D** while you present: the step on screen rises from the flat slate and settles flat again. It works on
  phones, for people who follow along, and calmly for anyone who asked for less motion.
- **The same for agents.** An agent connected to Slatebox can set sizes and holes, check a part, look at it, hand back the file, and put
  steps of a presentation in 3D, through `exec`, the API or the command line.
- **On your own server** 3D is off until you turn it on with `SLATEBOX_SETTINGS='{"solids":{"on":true}}'`.
