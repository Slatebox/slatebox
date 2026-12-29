# Student privacy

What Slatebox promises schools, teachers, students and families. This page applies to Slatebox Cloud
(app.slatebox.com). A school that runs Slatebox on its own servers keeps its data there; we receive
none of it.

Slatebox today is for teachers and students 13 and over, through their school Google or Microsoft
account or an account the school makes. Classroom accounts for younger students are coming; until
then, please do not invite students under 13.

## Our promises

- **No ads.** No advertising anywhere a student can see, and no targeted ads to anyone using a school
  account.
- **No sale of data.** We never sell student data, rent it, or share it for advertising.
- **No profiling.** We do not build behavioral profiles of students, and we do not track students
  across other sites.
- **No training on student data.** Student content and data are never used to train AI models, ours
  or anyone else's. Agent providers receive only the request a feature needs, and we use only
  providers whose terms do not let them train on what we send. Where a provider offers zero data
  retention, we ask for it.
- **No purchases for students.** Students are never asked to buy anything. Paid features are offered
  to teachers and schools only.
- **The school is in charge.** For school accounts, the school decides how student data is used, and
  we use it only to run Slatebox for the school (the "school official" role under FERPA).
- **Least access at sign-in.** Sign-in asks Google and Microsoft for name, email address and profile
  only (`openid`, `email`, `profile`). Slatebox never asks for guardian or contact data.

## What we keep

The account (name, email address), the slates and notes students make, who each slate is shared with,
and the technical data every web service needs (IP address, browser, times).

We use an IP address to limit how often one network can do a thing. Those counts are kept under a keyed
hash of the address, not the address itself. Counts from before December 2026 hold the address itself
until we delete them. A team's activity log keeps a keyed hash of the address each action came from, for
a year.
Details for every kind of data are in the [privacy policy](https://slatebox.com/privacy/).

## Deletion

- A school, a teacher or a parent (through the school) can ask us to delete a student's data:
  email tim@slatebox.com from the school's domain. We confirm the request with the school and delete
  from the live service within 30 days. Our regular backups roll off within a further 30 days. Copies
  of the database that we made by hand, such as those from our server move in October 2026, are not on
  that schedule and do not roll off on their own. We confirm the deletion in writing on request.
- A slate that belongs to the student is deleted for everyone, also when classmates worked on it and with what they
  added. The presentations anybody made from it are deleted with it. A slate that belongs to a teacher or a
  classmate stays.
- Some things stay after a student's account is deleted, because they are part of other people's work or of a
  record:
  - what the student added to slates that belong to someone else, their comments with their name included;
  - the record of a version the student signed off, or changed before someone signed it off. It keeps their
    name, for the slate's team only, for 24 months after the sign-off. Everyone else reads "A student", or
    only how many people made changes. On a version signed off by a student whose account was deleted before
    we added this, in December 2026, others may still see the name;
  - a signed-off version of someone else's slate. It holds what was on the slate at that moment, including what the
    student wrote, for 24 months after the sign-off, or until the slate is deleted for good if that is sooner;
  - training reports made for a course, which name everyone in the team, also those who did not take it, and
    reports on a group exercise, which name who took part;
  - notices to other people that name the student, such as "Sam P joined your slate";
  - copies of emails we sent to other people that name the student, for 90 days. The address, subject and text
    are stored encrypted;
  - the team's activity log, which names who did what, for a year.
- The course certificates and badges a student earned are deleted with their account. A certificate's check link
  then says only that it no longer exists, with no name, and anyone who checks a downloaded badge is told that it
  was revoked. Certificates of students whose accounts were deleted before we added this, in December 2026, stay,
  with the name on them. A school can let students aged 13 or older move their certificates to their own personal
  account while they can still sign in to the class account. This is off unless the school turns it on. A moved
  certificate shows the personal account's name, the course, the score and the dates, and says that it was earned
  in a school account. Slatebox doesn't show the school which account it went to. A certificate you moved belongs
  to your own account and is deleted when you delete that account. The school can't revoke it once the class
  account is gone. Certificates that were not moved are deleted with the class account.
- Anyone can delete their own slates in the app, except in a class from a past term, which is read-only.
- Earlier versions of a slate can hold deleted content for up to three days.
- Someone who is in no team and no class can delete their whole account in the app. For a student in
  a class, the teacher or the school does it, or we do when the school asks.
- When a school ends its use of Slatebox, we delete its students' accounts and data from the live
  service within 30 days, unless the school asks for an export first. The rules above on what stays,
  and on backups and copies, hold then too.

## Security

Traffic is encrypted in transit (HTTPS and secure WebSocket). Passwords are stored only as hashes and
saved keys are encrypted. Our regular backups are encrypted by the company that stores them, Cloudflare.
The disk that holds our live database is not encrypted, and some copies of the database that we made by
hand are not encrypted either. Access on our side is limited. If a breach affects student data, we tell
the school without undue delay and within the time the law where the school is requires.

## Finding pictures

When a teacher searches for a picture, in the search box or by asking in the chat, our server sends
those words to the Art Institute of Chicago, the Cleveland Museum of Art and The Metropolitan Museum of
Art. They go as the teacher typed them, or in the plural ("dogs" for "dog"), up to three words. We do not
add the teacher's name or account.

When a teacher asks the Slatebox agent for a drawing or a presentation with pictures, the words for the
things in it, or their plural, up to three for each, go to the Art Institute of Chicago and The
Metropolitan Museum of Art. We do not add the teacher's name or account.

Until January 1, 2027, the words may go to Google's picture search as well. Student accounts have no
picture search, and their drawings get no found pictures, so no words of theirs go to these museums.

## Subprocessors

Slatebox Cloud runs on Slatebox's own servers, in the United States; there is no separate hosting company.

Companies that help run Slatebox Cloud. Each receives only what its job needs and is bound by written
terms to protect it. The companies that search for icons and pictures, or make pictures, are the
exception: they receive only the words searched for or the description, and handle them under their own
public terms.

Agent features are off for student accounts unless the school or a teacher turns chosen ones on. When a
teacher uses an agent on a class slate, what students wrote on that slate — their notes, answers and
names — can be part of the request. We do not remove or replace student names before the request is sent.
So the model and picture companies below are, by default, reached by teachers rather than by students; a
student reaches them only after the school enables an agent feature for students.

| Company | What it does | What it receives | When |
| --- | --- | --- | --- |
| Cloudflare | Network, security and delivery for app.slatebox.com | All traffic, in transit | Always |
| Cloudflare (R2) | Stores our regular database backups, encrypted | A full copy of the database, kept 30 days | Always |
| Amazon Web Services (S3 and CloudFront) (files.slatebox.com) | Stores and delivers pictures and files on slates | The files people add | When a file is added |
| Meta (AI models, through Meta's own model API) | The Slatebox agent and presentations: drawing, editing and presenting slates from requests, and reviewing a picture it made | The request; the parts of the slate it needs, which on a class slate can include what students wrote; any photo (such as a whiteboard) or PDF the person adds to build from, as the file itself, and other documents as their words; and a picture it made, for review | Only when someone uses an agent feature |
| OpenAI | Plans the parts of an infographic | The topic and the text of the documents and linked pages given for it (not the files themselves) | Only when someone makes an infographic |
| DeepInfra | Runs the fallback model (a Google Gemini model) for the agent, presentations and infographic planning | The same request, including any slate content, photo, PDF or document in it | Only when the first provider does not answer |
| Other agent providers a school's admin turns on | The same agent features on another model | The same | Only when turned on and used |
| Deepgram | Speech to text for meeting listening | Call audio, turned into text | Only when someone has the agent listen to a call |
| Daily | Video calls (huddles) | Call audio and video, display names | Only on a call |
| Mailgun | Sign-in, invitation and account emails | Email address and the message | When an email is sent |
| Chatwoot | In-app support chat | What is written in the chat | Only when someone opens the chat |
| The Noun Project | Icon search | The words searched for | Only when a teacher, or an agent for a teacher, searches for an icon; never for student accounts |
| Google (picture search, until December 31, 2026) | Picture search | The words searched for, and the IP address of the browser that loads the small previews | Only when a teacher, or an agent for a teacher, searches for a picture; never for student accounts |
| Art Institute of Chicago, The Metropolitan Museum of Art | Picture search: art and older photographs | The words searched for, three at most | Only when a teacher, or an agent for a teacher, searches for a picture, or a teacher asks for a drawing or presentation with pictures; never for student accounts |
| Cleveland Museum of Art | Picture search: art and older photographs | The words of the search, three at most | Only when a teacher searches for a picture; never for student accounts |
| Stability AI | Makes a picture from a description, where that is set up | The description | Only when a teacher has a picture made; never for student accounts |
| Stripe | Payments | Payment details | Only when a teacher or school pays; never for students |

A picture found with Google's search loads from the website it was found on whenever someone opens the
slate, a student too. That website then receives the IP address of the browser.

We update this list before adding a new subprocessor, and tell schools that signed a data processing
agreement with us.

## Contact

tim@slatebox.com, or Slatebox LLC, Minnesota, USA. Our [data processing agreement template](dpa-template.md)
is available for districts.
