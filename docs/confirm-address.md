# Confirming an email address

How an account's address gets confirmed, and what happens to what the account already had. The rules are in
`web/app/server/confirm-address/core.mjs`; `meteor.js` beside it wires them, and `server/account-review` is the one look
at what was there.

## The rule

An emailed link shows that the person reads that mailbox. It does not show who made the account. Opening a link changes
nothing. Then:

| Who opens it | What happens |
| --- | --- |
| The browser that is signed in to the account | The address is confirmed. Everything stays. |
| Someone who proves the account is theirs: its password, or a passkey or provider that is already on it | The address is confirmed. Everything stays. An email lists what can sign in. |
| Someone who didn't create it, or can't prove it | Every way in ends, then the address is confirmed and they choose a new password. Slates and projects stay. |

A session made by an emailed link to that same address is not proof. The server's methods apply the rule, so Meteor's own
`verifyEmail` and `resetPassword` answer the same way as the page.

## Every way an address is confirmed

| Route | What it does |
| --- | --- |
| Confirmation email, emailed sign-in link, Pro purchase link | The rule above. A sign-in link to a confirmed address signs in with no extra page. |
| Password reset, an invitation's first password | Every other way in ends first when the address was not confirmed. |
| Google, GitHub, Microsoft, single sign-on | When the provider vouches for an address nobody confirmed, every earlier way in ends before it is linked. |
| Directory sync (SCIM) | The same, when it adds or confirms someone whose address nobody confirmed. |

## What ends, waits and stays

- **Ends:** password, sessions, passkeys, connected providers, single sign-on and LMS links, API tokens, connected agents
  and phones, emailed links, API links, Zoom pairings, and a school portal row for another address.
- **Waits until the person has looked:** recipes, webhooks, integrations, own agent connections. What a webhook would have
  sent is kept and sent afterwards. A call to one is answered "try later" (503).
- **Stays, and is listed to keep or remove:** teams, the people who run them, invitations, shared projects and slates.
- **Stays:** every slate and project.

Only an account with something that acts by itself waits, and only there does the review page open. Being in a team never
holds an account, and a team's own connection waits only for the owner who set it up. A server that sends no mail holds
nobody.

`accountHold` on the account marks the wait. `addressClearing` marks a clearing under way: nobody signs in and no proof is
accepted until it is finished. Opening the link again finishes it, and so does the next try of a password reset or of
directory sync. A reset that stopped after its new password was saved is finished by the next sign-in.

## Changing an address

The current address stays in use until the new one is confirmed (`pendingEmail`). The person confirms it's them first, and
a confirmed current address gets a notice. The link to the new address always asks "Is this your account?", and shows the
address the account has now, never its name:

| Browser | What confirms the change |
| --- | --- |
| Where the change was asked for (`pendingEmail.askedBy`) | A plain yes. Never a password. |
| Another browser that is signed in | A password, passkey or provider of the account. A plain yes when it has none of them. |
| Not signed in | A password, passkey or provider. Without one, the page says to sign in to the account first. |

The server holds to this too: `{ mine: true }` is the plain yes, and `verifyEmail` alone confirms no change. "This isn't my
account" ends the change, signs that browser out and says nothing about the account to someone who is not signed in to it.
The person is then told on their profile (`addressNotice`) and at their confirmed address, and can ask again. After every
confirmed change an email lists what can sign in and where to remove each one.

A waiting change ends by itself after three days; sending the email again starts them again. Someone who types the address
on the sign-in or "forgot password" form leaves a waiting change alone. A server that sends no mail changes the address at
once and leaves it unconfirmed.

A team's admin may change only the address of someone who has not confirmed theirs, and never the owner's. Directory sync
may change the address of someone who is not the owner, from one of the team's verified domains to another that has single
sign-on connected.

## A second address

An account may have more than one address, and an emailed sign-in link works for each. Beside an address its person
confirmed, the link to an unconfirmed one asks the same question as a change, or takes the address off the account. A
provider, a password reset or directory sync for such an address is refused. On a server that allows only the company's
sign-on, a server administrator takes it off that account in Admin tools, by searching for it. When nobody confirmed any address, clearing the
account leaves only the one that was confirmed.

## An account a school's LMS opens

Its first address asks "Is this your account?" too, in the browser where it was typed, because that browser may be signed
in to someone else's account. The page names the school, since there is no address yet. "This isn't my account" takes the
address off again and signs the browser out. An email lists what can sign in, the school included. A staff account that a
school portal opens follows the same rule, unless the roster has that same address for it.

The page names the school's system before anything is pressed, and says to open the link where the person is signed in.
When its ways in end anyway, the account keeps the ids it had there (`launchesEnded`). The next launch asks the person to
sign in to that account once (`/lti/rejoin`), then opens it again. The sign-in must be from the last 15 minutes, as for
connecting Google, and an email tells the account's confirmed address. They can choose a new account instead.

## Limits

Ten tries of a proof per link in 15 minutes, and 20 per account in an hour. A wrong try uses up nothing.

## Left for a later release

- A "This wasn't me" link in the email after a change of address. To decide: whether it ends every way in to the account,
  or only takes the new address off it. It would work once, for a limited time, and ask before it acts.
- For people whose only sign-in is an emailed link: one quiet line on the profile and in the address change, saying to add a
  password or a passkey. Without one, someone who loses the old mailbox and signed in more than 15 minutes ago cannot
  change the address themselves.
