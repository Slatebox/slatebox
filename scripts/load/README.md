# Join by phone load test

`join-by-phone.mjs` is the gate Join by phone must pass before its switch goes on in Cloud (plan R5). It opens one
room and simulates up to 2,000 phones (1,000 by default) in it. Each phone:

1. Joins. Five phones type the code; the rest scan the QR (the code plus the link secret).
2. Follows the room over Server-Sent Events, the way the phone page does, and reconnects if the stream drops.
3. Answers each step the presenter opens: a poll, a rating and a pace check. The answers are spread over a
   10-second burst, and one phone in five changes its answer.
4. Reacts. About half the phones send a reaction at each step.
5. Asks and upvotes. 100 phones ask a question, the host shows 10 of them, and then every phone upvotes one.

At each step the script measures two lags:

- **Follow lag:** the time from the host's action to the moment each phone shows it.
- **View lag:** the time from an answer being accepted to the moment that phone's own stream shows it counted.

When each step closes, the server counts every seat's answer again. The script compares that count, option by
option, with the answers the server accepted. It then ends the room.

The script needs Node 22 or later and has no dependencies.

## Before running on TEST

- The train is deployed on TEST (`https://test.slatebox.com`), and Join by phone is switched on **there only**
  (`SLATEBOX_ROOMS=1` / `settings.rooms.on`). Leave "People without an account may join rooms" (Admin > Phones) on.
  The script checks the switch first and stops if it is off.
- There is a slate on TEST made for load runs, and an API token for an account that may edit it, with **both
  scopes `slates:read` and `slates:write`**. `slates:write` opens the room, opens and closes each step (the recount
  of each step's answers comes back from closing it), shows questions and ends the room. `slates:read` lists the
  room's questions, which is the recount of the questions and their upvotes. A token with only one of them cannot
  check the run: the script probes both scopes before it opens a room and stops with exit 2, naming the missing
  scope. Never use a real person's slate: `--end-existing` ends any room already open on the slate.
- Ending a room is a destructive call, so Cloud holds an API token's `rooms.end` for a yes (409
  `confirmation_required`). Running the script is that yes for the room it opened (and, with `--end-existing`, for
  the room already open on the load slate): it sends the call again once with `Slatebox-Confirm`. If the room still
  could not be ended, the script says so (`THE ROOM IS STILL OPEN`) and `report.room.endError` has the answer.
- On roscoe, raise the open-file limit in the same shell. The default there is 256, and 1,000 phones need about
  2,100. The script refuses to start below that.

## Run it

```sh
ssh roscoe
cd /tmp/join-wave1          # or any checkout of the train
ulimit -n 8192
export SLATEBOX_API_TOKEN=sbx_...   # the load account's token, TEST only
node scripts/load/join-by-phone.mjs \
  --base https://test.slatebox.com --share <load slate shareId> \
  --seats 1000 --label "$(git rev-parse --short HEAD)" \
  --out /tmp/join-by-phone-$(date +%s).json \
  --sample-cmd 'kubectl -n <test namespace> top pods --no-headers'
```

The script prints its progress and a JSON report (`--json` prints only the report). It exits with:

- `0`: passed
- `1`: ran but failed the gate
- `2`: could not run (bad flag, refused host, switch off, room already open, or the server refused the host's
  token: 401, or 403 such as `insufficient_scope`). A refusal mid-run ends the room and puts the reason in
  `report.couldNotRun` with `pass: null`. It is never counted as lost answers: a list the server would not give is
  not an empty list
- `3`: stopped early for safety

A full run takes about 90 seconds.

### Useful flags

| flag | default | what it does |
| --- | --- | --- |
| `--seats` | 1000 | phones (1 to 2000) |
| `--bases` | `--base` | comma-separated pod URLs. Phones are spread over them (for example, two `kubectl port-forward`s to test two pods without the load balancer) |
| `--typed` | 5 | phones that type the code (0 to 8). Typed codes are limited to 300 a minute per address range, and every phone here shares roscoe's address |
| `--join-rate` | 100 | joins a second (1,000 phones join in about 10 s) |
| `--burst-seconds` | 10 | the window each step's answers are spread over (0 sends them all at once) |
| `--change-share` / `--react-share` | 0.2 / 0.5 | the share of phones that change an answer or react at each step |
| `--askers` / `--show` | 100 / 10 | how many phones ask a question / how many questions the host shows |
| `--reveal` | off | reveal the last result at the end. **This draws notes on the load slate** |
| `--gate-ms` | 1500 | the p95 lag limit |
| `--wait` | 30 | seconds to wait for every phone to show a change |
| `--max-minutes` | 10 | hard stop (15 at most). The room is ended, and the script leaves a minute later even if a call is still hanging |
| `--max-errors` | 200 | stop early after this many 5xx or network errors |
| `--sample-cmd` / `--sample-every` | none / 15 | a command run every N seconds whose output goes in the report (pod memory) |
| `--allow-host` | none | a test server other than test.slatebox.com or localhost (a self-host image under test) |
| `--end-existing` | off | end a room already open on the load slate |
| `--out` / `--json` / `--label` | | save the report / print only JSON / tag the report (the train sha) |

## Pass criteria

The run passes, and exits 0, only when every check in `report.gate.checks` is true:

| check | meaning |
| --- | --- |
| `everyoneJoined` | every phone got a seat (typed and QR) |
| `everyoneFollowing` | every phone's stream showed the room |
| `everyoneAnswered` | every phone's answer was accepted at all three steps |
| `noLostAnswers` | **no lost answers.** Each step's count matches the accepted answers option by option. The host sees every accepted question. Each question's upvotes match the accepted upvotes |
| `nothingUncheckable` | no answer had an unknown outcome (a network error with no later success) |
| `everyPhoneSawEveryChange` | every phone showed every step, its own counted answer and the shown questions |
| `viewLagP95` | **p95 view lag under 1.5 s** over every first answer at every step |
| `followLagP95` | p95 follow lag under 1.5 s (steps and shown questions) |
| `no5xx` | no 5xx responses |

Two more things are judged by a person from the report:

- **Pod memory stays steady.** The `samples` (from `--sample-cmd`) should return near where they started after the
  room ends.
- **The answer burst keeps up.** Each activity's `burstSeconds` should be close to `--burst-seconds` (plus about
  3 s for answer changes), and `postLatency.p95` should stay well under a second.

The plan's gate is 1,000 seats with 2 pods. Run it once through `https://test.slatebox.com` (Cloudflare and the
load balancer) and, if you can, once with `--bases` pointed straight at the two pods. Repeat it against the
one-container self-host image (`--allow-host`).

## Safety

- It **never runs against production**. app.slatebox.com, slatebox.com, every other \*.slatebox.com host except
  test, and \*.slatebox.team are refused whatever the flags. Any host other than test.slatebox.com or localhost
  needs `--allow-host`.
- The hard stop (`--max-minutes`), the error budget (`--max-errors`) and Ctrl-C all end the room and close every
  connection.
- Retries honor `Retry-After` and give up after three. Joins are paced.
- It changes no slate unless `--reveal`. The room's answers and questions are deleted a day after it ends.
- It runs at most one room, with 2,000 seats at most.

## Known limits of the measurement

- **TEST runs on roscoe too.** Running the script there takes CPU from the pods and adds to the lags it measures,
  so a pass there is conservative. Run it from another machine for a second opinion.
- **One address for every phone.** Cloudflare sees all the phones as one client. If it throttles or challenges the
  run (403s or 429s from Cloudflare), use `--bases` with port-forwards.
- **Typed codes.** Only `--typed` phones type the code, because of the per-address limit. The 1,000-a-minute
  per-pod limit on typed joins is covered by the unit tests, not here.
- **Reactions are counted per pod, in memory.** `reactions.seenPerStream` is information only, not a check.

## Local smoke run

The rooms integration tests run a 60-phone version of this script on two local pods (`npm run test:rooms`). To
run it by hand against the local server:

```sh
SLATEBOX_TEST_MONGO_PORT=<a mongod> node scripts/rooms-local-server.mjs --pods 2   # prints base, bases, token, shareId
ulimit -n 8192
node scripts/load/join-by-phone.mjs --base http://127.0.0.1:7311 \
  --bases http://127.0.0.1:7311,http://127.0.0.1:7312 \
  --token sbx_local_rooms_host --share load --seats 1000
```

`--reveal` needs the real app, because the local server has no slate to draw on.
