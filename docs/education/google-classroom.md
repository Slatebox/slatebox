# Google Classroom for teachers

Builds on Share to Classroom (a plain link, nothing to connect). A teacher connects Google Classroom and can:

- see the classes they teach;
- bring a class in as a Slatebox class: its students become classroom-mode student accounts, matched by their Google account id (the same id Google sign-in gives), never by email. Classroom gives no age, so every student counts as age unknown, which Slatebox treats as under 13 until the school says otherwise. This needs Slatebox Classes (the roster core) on the server; until then it is not offered;
- post a slate or a Learn course as an assignment with a link students open in Slatebox (the slate's unlisted or public link, or the course project's link);
- send a posted course's knowledge-check scores back as draft grades (the share of check points earned, times the assignment's points). The teacher reviews and returns grades in Classroom. Only on assignments Slatebox posted. Off until the server turns it on.

Students never connect Classroom, and sign-in still asks only for openid, email and profile.

## One consent per job

Google asks once per job, only when the job is first used:

| Job | Scope |
| --- | --- |
| See your classes | `classroom.courses.readonly` |
| Bring a class in | `classroom.rosters.readonly` |
| Post assignments, set draft grades | `classroom.coursework.students` |

Slatebox never asks for `classroom.profile.emails`, guardians, or anything in Drive for Classroom. The grant is kept encrypted for the teacher alone (vault address `google://classroom`), apart from Google Drive's. Google ends the whole grant to the app when any token is revoked, so disconnecting Classroom revokes at Google only when Google Drive is not connected too, and disconnecting Google Drive (or the hourly clean-up of a sign-in left behind) leaves the grant at Google while Classroom is still connected.

## Turning it on

1. Google Cloud console, the project of the `googleDocs.web` client: turn on the Google Classroom API.
2. OAuth consent screen: add the three scopes above. They are sensitive scopes, so Google verifies the app before anyone outside its test users can connect (no security assessment is needed: none is restricted).
3. Settings: `classroom.enabled: true`. For grades, also `classroom.gradePassback: true`.

Admin › AI control › Integration apps shows whether it is on, under Google.

## On every surface

| Action | Route | Tool |
| --- | --- | --- |
| `classroom.status` | `GET /api/v1/classroom` | `get_classroom_status` |
| `classroom.connect` | the app's own page only | none |
| `classroom.courses` | `GET /api/v1/classroom/courses` | `list_classroom_classes` |
| `classroom.importClass` | `POST /api/v1/classroom/courses/{courseId}/import` | `import_classroom_class` |
| `classroom.post` | `POST /api/v1/classroom/courses/{courseId}/posts` | `post_to_classroom` |
| `classroom.posts` | `GET /api/v1/classroom/posts` | `list_classroom_posts` |
| `classroom.sendGrades` | `POST /api/v1/classroom/posts/{postId}/grades` | `send_classroom_grades` |
| `classroom.disconnect` | `POST /api/v1/classroom/disconnect` | `disconnect_classroom` |

When an agent posts, sends grades or disconnects, the call is held until it is confirmed, and the agent is told to ask the person first. A token needs `slates:write` to post (a read-only token cannot put work in front of a class) and `projects:write` to send grades.

## Disconnecting

Slatebox forgets the grant, the classes brought in (Slatebox Classes deletes their students on its usual schedule) and its record of the assignments it posted. Assignments already in Classroom stay there. Deleting the account does the same.
