# Slatebox Classes: rosters into teacher teams

Slatebox Classes brings a teacher's classes into Slatebox. Each teacher has their own team. Each class is a project in that team, named like "Biology 1 · P3 · Spring 2027". Students are members of the teacher's team with a student role and see only their own classes. The code is in `web/app/server/roster/` (MIT) and the tests are `scripts/roster-*.test.mjs`.

## Ways in

| Way in | Who | Needs |
|---|---|---|
| A picture of the roster | A teacher | Nothing. The agent reads the names once; the picture is not kept. The teacher reviews the list before anything is saved. |
| Typed or pasted names | A teacher | Nothing |
| OneRoster CSV zip (1.1 or 1.2) | A teacher (their own classes) or a verified school admin (the whole district) | An export from the student information system |
| OneRoster REST feed | A verified school admin | The feed's address, client ID and secret (PowerSchool, Infinite Campus, Skyward, Aeries, Ed-Fi) |
| ClassLink | The district adds Slatebox in ClassLink | The ClassLink app in Admin › AI control › Integration apps |

**Who may connect a whole school or district** (`rosters.connectOneRoster`, `rosters.importCsv` with scope `district`, a later upload or Sync now of that roster): a verified school admin. That is a person who owns a team or holds its admin claim (not counting the classes team Slatebox makes for a teacher's own classes) AND has a verified school address (Settings › Education: a school email link, or school Google or Microsoft sign-in) or is a school admin that ClassLink names; or this server's administrator (on a self-hosted server, where school address checks are off, the administrator). Everyone else is refused with 403 `school_admin_only`, on every surface (the Classes page, API, MCP and CLI tokens), because a district roster makes staff accounts for the addresses it lists. A teacher's own roster (scope `teacher`, typed names, a picture) never needs it: it keeps only the students of the teacher's own classes. A ClassLink district is connected by the district in ClassLink itself.

Until the ClassLink app is entered, no ClassLink button shows anywhere and its sign-in address says "not set up yet".

## How students sign in

- **Under 13 (or grade unknown):** a printed sign-in card with a QR code, one per student. No email. Printing again makes new cards and the old ones stop working. A student whose account is gone gets a new account with the new card.
- **Which classes have a class code:** only a class of 13 and over. A class from a roster (ClassLink, a OneRoster feed or file) takes its age band from the grades of every student in it, worked out again at each sync: one student under 13, or with a missing or unclear grade, and the whole class signs in with cards. The Classes page then shows no class code button and says why, and says so for a class with no students yet (`classes.rotateCode` answers 409 `cards_only`). When a sync makes a class under 13, its code stops for good; if it is 13 and over again later, its teacher makes a new one. A class a teacher typed has the age they chose. Setting a school to under 13 (`rosters.setSchoolBand`) applies at once to its students and classes, and their class codes stop; it wins over a student's other schools. Setting it to 13 and over, or back to grade levels, applies at the next sync.
- **13 and over:** the class code or QR link, then they pick their name (once). After that, their card. Where the district allows it (Classes › School rosters › "Students 13 and over may link Google or Microsoft sign-in", or `rosters.setPolicy` `studentSignIn`), a student 13 and over may link their Google or Microsoft sign-in to their class account in Profile › Sign-in. Never under 13 (or grade unknown), never another provider, and never from a teacher's own roster (typed names, their own file): only a district roster turns it on. When the district turns it off again, the linked sign-in stops working at once.
- **ClassLink districts:** "Log in with ClassLink" or a ClassLink LaunchPad tile. A new launch replaces whoever was signed in on the device.
- **Teachers and other staff from ClassLink, the first time:** they sign in once with their school address, with the link Slatebox emails them, then open Classes and answer "Link (their school) to this account?". From then on ClassLink opens their account by itself. The link belongs to the browser that started the sign-in and lasts ten minutes. An account with no address, or one on a server that sends no mail (while its address is not confirmed), opens from ClassLink without this step. The emailed link confirms the address it went to, also when it is a second address of the account.
- **What a school portal opens:** a student account the roster made, or an account its person linked. The account decides, not the role the roster gives: someone listed as a student who has their own account links it first, in the same way.
- **The account a row already has** links with any confirmed address of its own, whatever address the roster gives. When that account was deleted, its person links another, and their classes are made again.
- **A corrected address:** until someone has linked the row, the account that holds the roster's address, confirmed, takes over from the account the roster made. It gets their classes, past terms too. The other account is kept with its slates: nothing is deleted or merged. The activity log says so. After that, no other account can take the row.

A teacher adding students under 13 without a district ticks "My school has authorized using Slatebox for my class." The tick is kept with the teacher, the time and the wording's version.

## What a student account cannot do

Checked on the server: agents (unless the school switches chosen ones on), publishing a slate or making a link to it, sharing a project or inviting people to it, API, MCP and CLI tokens (a student's token never acts), and making teams. In the teacher's team a student holds no team claims, so the teammates list and team admin rights never reach them, and the team's team-wide project grants are left out for them. The rule is `imports/api/common/classroom.mjs`.

No payments, upgrades, Slatebox Live or pricing, anywhere:

- The app never draws a pay sheet, Get Pro, Business, top-up, upgrade note or Credits tab for a student account (`paymentsHere()` is false for it; its flag comes with the account on every page). A refusal's words show without a pay button.
- The server refuses every checkout, card and top-up for a student account (`classroom_blocked`).
- Slatebox Live is off for student accounts on every server (`liveAccess` code `student`): the Listen button and the profile switch are hidden, and nothing offers a plan.
- A student account is never a Business seat (`billableMember`), and is left out of the growth counts (no visit, step or prompt is recorded for it).

## What is kept

- Students: first name, last initial, grade and age band. No email, no birth date, no photo, no password.
- Never read: demographics (birth date, sex, race, ELL, IEP), parents, guardians and contacts. `demographics.csv` is never opened.
- Class codes and sign-in cards: only a fingerprint (an HMAC).
- OneRoster secrets: encrypted with the server's key (`SLATEBOX_KEY_ENCRYPTION_KEY`).

## Syncs

A full sync when a roster connects, then daily, plus Sync now. The same roster twice changes nothing. One sync of a roster runs at a time: the next one waits for it, and answers 409 `syncing` after a minute and a half. A sync that cannot read the roster archives nothing, and neither does one whose lists do not come whole: it adds people and classes and removes nobody. A student who leaves loses access at once; their work waits 30 days and comes back if they return. Whoever oversees the roster may delete one student now (Classes › School rosters › Students › Delete), and the next sync never makes them again. Only a student account the roster made is deleted: someone the roster lists as a student who has their own account, such as a teacher whose role changed, is not on that list, and their account and everything in it are kept, by the 30-day delete too. A sign-in card or class code opens only a student account the roster made: that person gets no card (the rest of the class still prints), signs in to their own account, and opens the class with view access, with no student limits. A deleted student's account, slates, answers and uploaded files go (a file someone else's slate still shows is kept); certificates they earned stay. When a term ends, the class turns into a read-only archive with a "Last term" badge: nobody edits, comments on, adds to, renames or shares it, its teacher included, on any surface (the canvas, the save, the live room, API and MCP tokens). Its teacher may still open it, copy their own slates out of it, and delete it. It takes no new students by any path: typed names (`classes.addStudents`), the class code, a roster sync or file upload, and an archived class a sync does not bring back. Adding names is refused with 403 `read_only`: "This class is from a past term. Copy it forward to add students." A sync still takes people out of it.

**When many people would leave at once:** a sync removes nobody by itself when more than 3 people, and more than a quarter, of a teacher's classes, a school or the whole roster would be out of every class there, when a school that had people would have none, or when the roster's last school admin would go. This is normal at the end of a term. New people and classes still come in. The roster card on the Classes page says how many people and which classes, and whoever oversees the roster confirms: exactly that change is made. Left alone, nothing is removed, and it clears when the roster lists the people again. The sync answers `ok: false` with `roster_stopped`, and only a person can confirm, in the app.

A class that had students and would have none waits too, whatever the numbers, unless its term is over. A confirmation makes exactly the change that was shown: when the roster has changed since, the card shows the new numbers and asks again. One that is cut off is finished by the next try, sync or daily check.

**Before anything is deleted:** what a sync of a connected system removed is deleted 30 days later, once a later complete sync has said the same. A sync that lists no student in any class says nothing about who left. While the last sync failed, or a change waits for its confirmation, nothing is deleted. For an uploaded file, and for anyone taken out with no record of who said so, nothing is deleted until someone confirms on the roster card; the 30 days start then. Teachers keep their accounts. Those who went at different times are asked about separately. The card also puts them back: their sign-in, places, roles and work, at once. A place someone's teacher took away in the project's sharing stays taken away; where nothing recorded who had a place in a class, everyone on its list gets one. What they had in the class's team beside that comes back too, with "Put them back" or when the roster lists them again within 30 days: shares made by hand and names on slates. Projects they made are theirs throughout, and never go to the teacher. The 30 days start again when someone confirms that they left. After that, only the place, role and class work come back. Recipes that stopped when they lost access stay off until someone turns them on again. Nothing comes back for someone who left the team themselves or was removed by a person or a company directory. When nothing says which class a student was in, the card names them, and they have their place again when the roster lists them. It also names students whose work shows one class but who may have been in others. A past-term class is deleted no sooner than 30 days after its dates first made it due. A class whose term is current again opens again.

**Who answers:** whoever oversees the roster. When nobody with an account does, this server's administrator sees the same card on their Classes page.

**A roster that never comes whole:** when a list ends early or is missing at every sync, nobody is removed, and the roster card says so and since when.

**Coming back:** someone the roster lists again has their place, their role and their work in the class as before.

**A district missing from the ClassLink list** is disconnected after three days without it, and connected again when it is listed again, unless its own admin disconnected it. When many are missing at once, or all of them, this server's administrator confirms on the Classes page first.

**A co-teacher** has their place in every open class that lists them as soon as they have linked their account. The next sync or sign-in gives it to anyone still missing, once: a place the teacher takes away by hand afterwards stays away.

**A new teacher:** when a sync names another primary teacher for a class, the class goes to them once they have linked their account, or signed in from the school portal where no link is needed. Until then the teacher before keeps the class, and its class code works. A co-teacher who becomes the teacher keeps their place in the class until it is theirs, and a teacher who becomes a co-teacher can edit it all the way through. Then its project, students and co-teachers go to the new teacher's own team. A co-teacher of the class may edit it; the teacher before otherwise has no access, and the slates they made stay theirs, in the class. The class code stops, and the new teacher makes one; sign-in cards go on working. Sharing with the whole team of the teacher before stops, and comes back if the class returns to them within 30 days. A hand-over that stops half way is finished by the next sync, or put back if the roster names the teacher before again. A past-term class stays with the teacher who had it.

**One at a time:** a sync, a link, Disconnect, and a sign-in that makes or moves a class each take the connection's claim (`syncing`) and read the connection again once they have it. A student's sign-in, and one of a teacher with nothing waiting, takes none. A step that stops half way is finished by the next sync: a class is marked `seating` until its people are in, and a teacher is put back as owner of their classes team unless someone else owns or administers it.

**A large roster:** a sync writes people in groups of 16, class by class. `scripts/measure-roster-sync.mjs` times 20,000 students and 2,000 classes on a MongoDB of its own, with people signing in meanwhile.

**Told when a class moves:** the teacher before sees a line on the Classes page, with links to their own slates from it, until they close it (`movedFrom` on the class). A person who only changed account is not told.

**Ages at a school:** whoever oversees a district's roster sets each school to By grade, Under 13 or 13 and over on the roster card (`rosters.setSchoolBand`). Under 13 applies at once; the others apply at the next sync.

**Which team:** a school's class goes only to a classes team nobody but its teacher owns or administers; another is made when theirs has other admins. Classes a teacher types or uploads stay in the team they have. A teacher in 25 teams is marked `teamsFull` on their roster row: the Classes page tells them, and the roster tells the school's admin.

**Copy forward:** on Classes, a past term's class shows Copy forward when the teacher has a current class to copy into. It copies the teacher's and co-teachers' slates, with their folders, into the class they pick (`classes.copyForward`, tool `copy_class_forward`). Students' work and the hidden "Left the class" folder are never copied, and last term's class stays as it was. Only the class's teacher copies it, and a class is copied into the same class once.

Disconnecting a roster ends its students' access at once. 30 days later the sweep deletes every student account, class, slate and attempt it made, with their uploaded files, and the district admin can download a deletion confirmation. Teacher accounts and earned certificates are kept.

## Actions (UI, API, CLI and MCP)

`classes.list`, `classes.get`, `classes.create`, `classes.readPhoto`, `classes.addStudents`, `classes.removeStudent`, `classes.rotateCode`, `classes.cards`, `classes.setGroupWork`, `classes.copyForward`, `rosters.status`, `rosters.sync`, `rosters.disconnect`, `rosters.importCsv`, `rosters.setPolicy`, `rosters.setSchoolBand`, `rosters.deleteStudent`, `rosters.export`. Token scopes: `classes:read`, `classes:write`. No token or connected app has either unless it is asked for: a person ticks it when they make the token, or the app asks for it and the person allows it.

A person does these, on the Classes page: sign-in cards (`classes.cards`), a class code (`classes.rotateCode`) and deleting a student for good (`rosters.deleteStudent`). They are listed for agents, and every token gets 403 `person_required`. An agent may add a class (`classes.create`); its answer has no class code, and the teacher makes one on the page. `rosters.connectOneRoster` (a person pastes the feed's secret) and `rosters.students` (the page's list) are in the app only.

## Setting up ClassLink (operator)

1. In the ClassLink Partner Portal, add an OAuth2 app and a roster connection. Redirect URI: `https://<your server>/oauth/classlink`. Enter its client ID and secret in Admin › AI control › Integration apps › ClassLink. The secret is also the key Slatebox lists districts with through ClassLink's OneRoster proxy; confirm that in the Partner Portal.
2. ClassLink's addresses can be changed without code in `settings.roster.classlink` (keys `authorize`, `token`, `info`, `proxy`).
