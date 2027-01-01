# First light

A presentation of 77.5 seconds with [a timetable](../../presentation-timetable.md): one slate, 35 steps, its own music and sounds. A lighthouse loses its light, and a team brings it back on one canvas.

`first-light.json` holds everything it needs: `name`, `slateJSON` (the slate), `deck` (the steps, with a frame of their own for a phone) and `timetable` (every second of it). It uses no pictures, only notes.

Save it as a fresh slate and publish it for anyone with the link:

```
ACCOUNT=/path/account.json node scripts/save-timed-presentation.mjs docs/examples/first-light/first-light.json https://test.slatebox.com
```

`account.json` is `{ "email", "password" }` of an account on that server. A live server needs `LIVE=yes` as well. The script stops, and says why, when the steps kept are not the steps sent, when the app has made a version of its own, or when the public page shows something else. It never changes a slate that is there already: to put a new version out, run it again and use the new address.

Three limits:

- People can't make a timetable in Slatebox themselves yet. Don't say they can.
- In a browser without 3D graphics it plays flat, and some titles of the 3D steps are then out of sight or tiny.
- It was tried in Chromium only.
