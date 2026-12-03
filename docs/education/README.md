# Slatebox for schools

Slatebox works for classes today with school Google and Microsoft accounts, for teachers and students
13 and over. Classroom accounts for younger students are coming.

- [Student privacy](student-privacy.md): what we promise schools, the companies that help run
  Slatebox (agent providers included), and how a school gets data deleted.
- [Data processing agreement (draft)](dpa-template.md): a template for districts, under legal review.
- [IT guide: sites to allow and approving Slatebox](school-it-allowlist.md): the domains to allow,
  the Google Admin steps to mark Slatebox Trusted for students under 18, and Microsoft admin consent.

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

Wider Google access is asked for only when a person connects an integration, on that integration's
own Google consent: `drive.file` for Google Drive, Docs and Slides (only files Slatebox made or the
person picked), and a Google agent's or recipe's own scopes when someone connects one. Students never
see those consents unless they connect an integration themselves.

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
