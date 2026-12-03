# IT guide: sites to allow and approving Slatebox

For school IT teams and Google Workspace or Microsoft 365 admins. The same steps are in the app at
**app.slatebox.com/schools**, which needs no sign-in and has a message students and teachers can copy
and send you.

## Sites to allow

Allow these on your web filter, firewall or proxy, on port 443 (HTTPS and secure WebSocket):

| Host | What it is for |
| --- | --- |
| `app.slatebox.com` | Slatebox itself: pages, sign-in and live updates (HTTPS and WebSocket) |
| `collab.slatebox.com` | Live editing together (secure WebSocket, `wss://`) |
| `files.slatebox.com` | Pictures and files on slates |
| `slatebox.daily.co` | Video calls (huddles), only when someone starts one |
| `accounts.google.com` | Continue with Google |
| `login.microsoftonline.com` | Continue with Microsoft |
| `classroom.google.com` | Share to Classroom |
| `unpkg.com` | A stylesheet for the file upload area |

If your filter inspects TLS, exempt `app.slatebox.com` and `collab.slatebox.com` so WebSocket
connections are not cut. A self-hosted Slatebox needs only its own address (its relay runs on the same
host) plus the sign-in hosts you use; its /schools page lists them.

## Google Workspace for Education: mark Slatebox Trusted

Google blocks third-party apps for accounts designated as under 18 until an admin configures them.
Students then see Google's "Access blocked" page with `Error 400: access_not_configured`.

1. Sign in to the Google Admin console (admin.google.com) as a super admin.
2. Go to **Security > Access and data control > API controls**.
3. Click **Manage Third-Party App Access**, then **Configure new app**.
4. Search for Slatebox's OAuth client ID:
   `1021091009743-bod0bc82s0o6rs50l93j3in3io3r7fmp.apps.googleusercontent.com`
   (or search "Slatebox"), and select it.
5. Choose the organizational units or groups for teachers and students.
6. Choose **Trusted** (or **Specific Google data**), then **Finish**.

Changes can take up to 24 hours to apply. Slatebox asks Google for name, email address and profile
picture only (`openid`, `email`, `profile`) at sign-in. A teacher who connects Google Drive on the
Integrations page is asked separately for `drive.file` (only files Slatebox made or the teacher
picked).

## Microsoft 365: grant admin consent

If your tenant does not let users consent to apps, people see Microsoft's "Need admin approval" page
(AADSTS65001, 90094 or 90095).

- **One link:** open app.slatebox.com/schools, and as a Global Administrator, Cloud Application
  Administrator or Application Administrator, choose **approve Slatebox for your whole school**. It
  opens Microsoft's admin-consent page
  (`https://login.microsoftonline.com/organizations/adminconsent?client_id=<Slatebox's client ID>`).
  Choose **Accept**; you come back to Slatebox with a confirmation.
- **Or in Entra:** after anyone in your tenant has tried to sign in, go to the Microsoft Entra admin
  center, **Enterprise applications > Slatebox > Permissions**, and choose **Grant admin consent**.
- **Or at sign-in:** sign in to Slatebox with Continue with Microsoft as an admin and tick
  **Consent on behalf of your organization**.

Slatebox asks Microsoft for `openid`, `email` and `profile` only.

## Ages

Slatebox is for teachers and students 13 and over today. Classroom accounts for younger students, with
agent features off for students by default, are coming.

## Privacy

See [Student privacy](student-privacy.md) and the [data processing agreement draft](dpa-template.md).
