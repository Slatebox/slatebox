# Slatebox for schools

Slatebox works for classes today with school Google and Microsoft accounts, for teachers and students
13 and over. Classroom accounts for younger students are coming.

- [Student privacy](student-privacy.md): what we promise schools, the companies that help run
  Slatebox (agent providers included), and how a school gets data deleted.
- [Data processing agreement (draft)](dpa-template.md): a template for districts, under legal review.
- [IT guide: sites to allow and approving Slatebox](school-it-allowlist.md): the domains to allow,
  the Google Admin steps to mark Slatebox Trusted for students under 18, and Microsoft admin consent.
- [Google Classroom for teachers](google-classroom.md): bring classes in, post slates and Learn courses as
  assignments, send scores back as draft grades; one Google consent per job, and how to turn it on.

## Free for teachers and staff

On Slatebox Cloud, teachers and school staff with a school email address get everything in Slatebox
Pro at no cost, with no card. It covers K-12 and higher ed alike. A self-hosted server has no plans,
so there is nothing to verify there.

- **What it includes:** the same month of agent use and listening to calls that Slatebox Pro has. The
  education settings (`metering.education` and `live.allowances.educationMinutesPerMonth`) are `null`
  by default, which means Pro's current amounts, so a change to Pro carries over.
- **Past the month's amount:** only the person's own key. They are never asked to pay, and they never
  see a top-up, a card form or an upgrade prompt.
- **Paid Pro wins:** someone who already pays for Slatebox Pro keeps it, and the two never add up. A
  verified teacher is never a Slatebox Business seat.
- **Students** use Slatebox for free in their teacher's class (classroom mode). Until class rosters
  arrive, students 13 and over sign in with their school Google or Microsoft account where the school
  allows it.

### How verification works

Every way asks the person to confirm: "I teach or work at this school. I am not a student."

1. **A link to the school email address.** In Profile › Education (or at
   `app.slatebox.com/education/verify`), the person enters their school address. If Slatebox
   recognizes the school, it sends a link that works once, for 24 hours, and only for the account that
   asked. Opening it while signed in, and confirming, verifies the account. Only a hash of the address
   is kept, and one school address verifies one account.
2. **School sign-in.** A connected school Google account counts when Google says the address is
   verified and it is in the school's own Google Workspace domain. A school Microsoft account counts
   when the school's Microsoft tenant has verified the address's domain (`xms_edov`), never a
   personal Microsoft account. Either way the address must be at a school Slatebox recognizes, and
   school sign-ins count toward the same day limits as links. Anything else uses the email link.
3. **"My school isn't recognized."** The person gives the school's name, website, country, type and
   their role. A person at Slatebox checks it, usually within two working days, and sends the link.

Which schools are recognized: the college and university lists from JetBrains swot, every US public
school district's own website domain from the NCES Common Core of Data, any `<name>.k12.<state>.us`
address, and the allow list in Admin › Education. Personal mail providers (Gmail, Outlook and the
like) never count. Addresses under a student subdomain (`students.`, `pupils.`, `alumni.` and the like)
are refused; an address that is only numbers or starts with a class year goes to review. A school
with many sign-ups in one day sends the rest to review.

### Once a year

Access renews once a year. A reminder goes out 30 days before the renewal date; renewing is the
same check again. After the renewal date it stays on for 14 more days, then lapses until renewed.
Slatebox can turn it off for misuse, with a reason kept in the activity log. Once turned off, only
Slatebox can turn it back on, and the address cannot verify another account.

### For administrators and agents

- **Admin › Education** (Slatebox Cloud, server administrators): the review queue, verified people
  (grant a year by hand, revoke with a reason), and the allow and deny lists of school domains. Every
  change is in the activity log under Education (`education.verified`, `.granted`, `.revoked`,
  `.lapsed`, `.review.approved`, `.review.denied`, `.domain.added`, `.domain.blocked`).
- **API, exec and MCP:** `GET /api/v1/education` (`get_education`), `POST /api/v1/education/verify`
  (`verify_education`: sends the link, never returns it) and `POST /api/v1/education/requests`
  (`request_education_review`). `GET /api/v1/me` keeps `education` (`none`, `requested`, `certified`)
  for older clients and adds the `educator` object. The public `GET /api/v1/instance` says
  `education.verify`: whether this server verifies teachers and staff now.

Code: `web/app/server/education/` (domains, rules, Meteor methods, mail),
`web/app/imports/api/education/entitlement.mjs` (the plan), `web/app/server/metering/education.mjs`.
Tests: `npm run test:education`.

## In the app

- **/schools** (no sign-in needed): the plain page a school sign-in lands on when the school has not
  approved Slatebox yet, with a message to copy for IT; the sites to allow; Share to Classroom; and
  student privacy in short. The sign-in screen links to it ("School account blocked?").
- **Share to Google Classroom**, in a slate's Share dialog: once the slate has a link students can
  open (Unlisted or Public), **Share to Classroom** opens Google Classroom with the slate's link and
  name, to post as an announcement, assignment or material. It is a plain link to
  `https://classroom.google.com/share?url=…&title=…`: no Google script loads on the page, nothing
  waits on Google's "share finished" callback, and nothing about the person sharing goes with it.
  A private slate shows how to make a link instead.
- **Integrations › Browse all › Education**: cards only for what works on that server today: Google
  sign-in and Microsoft sign-in (where set up), Share to Classroom, and Google Drive, Docs and Slides
  (where the Google integration is set up). Each card opens /schools or the Google card.

## Sign-in asks for the least

Continue with Google and Continue with Microsoft ask for `openid`, `email` and `profile` only: name,
email address and profile picture. Nothing else is asked at sign-in, for students or anyone.

Wider Google access is asked for only when a person connects Google on the Integrations page, on its
own Google consent: `drive.file`, which reaches only files Slatebox made or the person picked. Students
never see that consent unless they connect Google themselves.

## When the school has not approved Slatebox

- **Google** (`access_not_configured`, or `admin_policy_enforced`): Google Workspace for Education
  blocks apps for accounts marked under 18 until an admin configures them. Google shows its own
  error; if it sends the person back to Slatebox, they land on `/schools?problem=google`.
- **Microsoft** ("Need admin approval", AADSTS65001, 90094 or 90095): the school lets only approved
  apps use school accounts. A person sent back lands on `/schools?problem=microsoft`. A Microsoft 365
  admin who approves Slatebox with the admin-consent link lands on `/schools?approved=microsoft`.

Either way the page explains it in plain words and has **Copy message for IT** with the admin steps.
The provider's own error text is never shown or stored.

Code: `web/app/imports/api/common/education.mjs` (rules and words),
`web/app/server/social-signin/school-answers.js` (the redirect),
`web/app/imports/ui/pages/Schools.jsx`. Tests: `scripts/education.test.mjs` (`npm run test:education`).
